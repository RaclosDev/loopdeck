import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { DEMO } from '../demo/mode';
import { loadDraft, saveDraft, type CardDraft } from '../lib/cardDraft';
import { TOKEN_KEY } from '../lib/session';

const SAVE_AFTER_MS = 400;
const TOO_BIG =
  'Lo que llevas escrito ocupa demasiado para guardarlo como borrador. Añádelo antes de salir.';

/** Lo que ha escrito la persona, sin lo que la pantalla elige sola (el mazo, el modo…). */
const written = ({ front, back, tags, tagInput, massInput, importJob, attempt }: CardDraft) =>
  // También el intento de guardar: sin su clave, repetirlo tras perder la respuesta duplicaría la tarjeta.
  JSON.stringify([front, back, tags, tagInput, massInput, importJob?.saved, attempt?.key]);

/** El borrador que dejó esta cuenta en Añadir. En la demo no hay: comparte navegador con la app real. */
export function useSavedDraft(account: string | undefined): CardDraft | null {
  const [saved] = useState(() => (account && !DEMO ? loadDraft(account) : null));
  return saved;
}

/**
 * Guarda en el dispositivo lo que hay escrito: poco después de cada cambio, al salir de la pantalla y
 * cuando el sistema congela la app. Devuelve cómo olvidarlo cuando ya está en el servidor.
 */
export function useDraftSaving(account: string | undefined, draft: CardDraft) {
  const latest = useRef<CardDraft | null>(draft);
  // Una pestaña en la que no se ha tocado nada no guarda: borraría el borrador que está escribiendo otra.
  const opened = useRef(written(draft));
  const touched = useRef(false);
  const warned = useRef(false);

  const save = useCallback(() => {
    // Sin sesión no se guarda: «Cerrar sesión» ya lo ha borrado y esto lo dejaría para el siguiente.
    if (!account || DEMO || !latest.current || !localStorage.getItem(TOKEN_KEY)) return;
    touched.current ||= written(latest.current) !== opened.current;
    if (!touched.current || saveDraft(account, latest.current) || warned.current) return;
    warned.current = true;
    toast(TOO_BIG, { duration: 6000 });
  }, [account]);

  useEffect(() => {
    latest.current = draft;
    const timer = setTimeout(save, SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  });

  useEffect(() => {
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', save);
    return () => {
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', save);
      save();
    };
  }, [save]);

  return useCallback(() => {
    if (account && !DEMO && latest.current)
      saveDraft(account, {
        ...latest.current,
        front: '',
        back: '',
        massInput: '',
        tagInput: '',
        importJob: null,
      });
    latest.current = null;
  }, [account]);
}
