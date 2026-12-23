import { Link } from 'react-router-dom';
import { Check, Play, Plus } from 'lucide-react';
import type { Deck, DeckStats } from '../types';
import { cardsText, deckSize } from '../lib/countText';
import DeckMenu from './DeckMenu';
import { StudyTally, pendingCards } from './StudyCounts';

/** Un mazo de la lista: tocar la hoja lo abre y el botón empieza el repaso. */
export default function DeckSheet({
  deck,
  stats,
  loading = false,
}: {
  deck: Deck;
  stats?: DeckStats;
  /** Los recuentos están en camino: su hueco queda reservado. */
  loading?: boolean;
}) {
  const due = stats ? pendingCards(stats) : 0;
  return (
    <article
      className="paper-sheet deck-sheet"
      aria-labelledby={`deck-${deck.id}`}
      data-deck-id={deck.id}
    >
      <div className="deck-sheet-main">
        <h2 id={`deck-${deck.id}`}>
          <Link className="deck-sheet-link" to={`/hub/${deck.id}`}>
            {deck.name}
          </Link>
        </h2>
        <div className="deck-sheet-meta">
          {loading ? (
            <span className="animate-pulse deck-sheet-wait" aria-hidden="true" />
          ) : (
            <span>{stats ? cardsText(deckSize(stats)) : 'Recuento no disponible'}</span>
          )}
          {stats && due > 0 && <StudyTally counts={stats} />}
          {stats && stats.totalCount > 0 && due === 0 && (
            <span className="deck-up-to-date">
              <Check size={14} aria-hidden="true" /> Al día
            </span>
          )}
        </div>
      </div>
      {stats?.totalCount === 0 && (
        <Link className="deck-sheet-go" to={`/add/${deck.id}`}>
          <Plus size={18} aria-hidden="true" /> Añadir
          <span className="sr-only"> tarjetas a {deck.name}</span>
        </Link>
      )}
      {due > 0 && (
        <Link className="deck-sheet-go" to={`/study/${deck.id}`} state={{ returnTo: '/' }}>
          <Play size={14} fill="currentColor" aria-hidden="true" />
          <span className="sr-only">Repasar </span>
          {due.toLocaleString('es-ES')}
          <span className="sr-only"> de {deck.name}</span>
        </Link>
      )}
      {loading && <span className="animate-pulse deck-sheet-go is-waiting" aria-hidden="true" />}
      <DeckMenu deck={deck} />
    </article>
  );
}

export function DeckSheetsLoading() {
  return (
    <div className="deck-grid" role="status" aria-label="Cargando mazos">
      {[1, 2, 3, 4].map((n) => (
        <div className="paper-sheet deck-sheet sheet-loading" key={n}>
          <div className="animate-pulse sheet-placeholder" />
          <div className="animate-pulse sheet-placeholder" />
        </div>
      ))}
    </div>
  );
}
