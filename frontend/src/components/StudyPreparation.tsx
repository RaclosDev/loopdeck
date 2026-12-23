import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useDecks, useDeckStats } from '../hooks/useDecks';
import useStore from '../store/useStore';
import { isSavedCopy } from '../lib/savedDecks';
import { loadStudy } from '../lib/studyQuery';
import { isPreparing, preparedStudy, prepareStudyGroup } from '../lib/studyPreparation';

export default function StudyPreparation() {
  const client = useQueryClient();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { data: decks = [], dataUpdatedAt: decksAt } = useDecks();
  const { data: stats, isLoading, isError, dataUpdatedAt: statsAt } = useDeckStats();
  // Con la copia guardada no se prepara nada: habría que repetirlo al llegar los datos del servidor.
  const saved = isSavedCopy(decksAt) || isSavedCopy(statsAt);
  const order = useStore((state) => state.settings?.studyOrder || 'new_first');
  useEffect(() => {
    if (!user?.id || !stats || isLoading || isError || saved || !decks.length) return;
    let stopped = false;
    let running = false;
    const account = user.id;
    const run = async () => {
      if (stopped || running || document.hidden) return;
      running = true;
      const visible = new Set(
        Array.from(document.querySelectorAll<HTMLElement>('[data-deck-id]'))
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            return rect.bottom > 0 && rect.top < innerHeight;
          })
          .map((element) => element.dataset.deckId),
      );
      const ids = decks
        .filter((deck) => (stats[deck.id]?.totalCount || 0) > 0)
        .sort(
          (a, b) =>
            Number(visible.has(b.id) || pathname === `/hub/${b.id}`) -
            Number(visible.has(a.id) || pathname === `/hub/${a.id}`),
        )
        .map((deck) => deck.id)
        .filter(
          (id) =>
            !preparedStudy(client, id, account, order) && !isPreparing(client, id, account, order),
        );
      if (ids.length) {
        // Failed speculative imports are retried by the normal study route on entry.
        void loadStudy().catch(() => undefined);
        try {
          for (let i = 0; i < ids.length && !stopped && !document.hidden; i += 12) {
            await prepareStudyGroup(client, ids.slice(i, i + 12), account, order);
          }
        } catch {
          // A cancelled or failed warm-up leaves normal study entry available.
        }
      }
      running = false;
    };
    // Al entrar (con la colección ya pintada) y al volver a la app. Renovarlo cada poco con la pantalla
    // quieta gastaría datos y batería y mantendría despierto el servidor: si caduca, el repaso pide lo
    // suyo al abrirse.
    const timer = setTimeout(run, 300);
    document.addEventListener('visibilitychange', run);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', run);
      // Lo que ya está en marcha no se cancela al cambiar de pantalla: el servidor lo terminaría igual
      // y la pantalla siguiente volvería a pedirlo. Lo anulan un repaso, una edición o el fin de la sesión.
    };
  }, [client, user?.id, decks, stats, isLoading, isError, saved, order, pathname]);
  return null;
}
