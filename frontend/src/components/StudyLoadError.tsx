import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useOnline } from '../hooks/useOnline';
import { useReturnTo } from '../hooks/useReturnTo';
import { savedNoteCount } from '../lib/savedNotes';
import { storedReviews } from '../lib/reviewOutbox';
import { StudyBar } from './StudyBar';

/** Un modo de estudio que no ha cargado: la misma cabecera, con su salida, y la acción de reintentar. */
export default function StudyLoadError({
  deckId,
  title,
  onRetry,
  returnTo = deckId ? `/hub/${deckId}` : '/',
  needsNetwork = false,
  account,
}: {
  deckId?: string;
  /** El modo: «Repaso», «Guía»… */
  title: string;
  onRetry: () => void;
  returnTo?: string;
  /** El repaso lo prepara el servidor: sin red se ofrecen los modos que sí funcionan. */
  needsNetwork?: boolean;
  /** Para decir si hay respuestas suyas esperando la conexión. */
  account?: string;
}) {
  const goTo = useReturnTo();
  const online = useOnline();
  const offline = needsNetwork && !online;
  // Solo se ofrece lo que está guardado: mandar a otra pantalla de error no ayuda.
  const [saved, setSaved] = useState(0);
  useEffect(() => {
    let current = true;
    if (offline && deckId)
      void savedNoteCount(deckId).then((count) => {
        if (current) setSaved(count);
      });
    return () => {
      current = false;
    };
  }, [offline, deckId]);

  const [unsent, setUnsent] = useState(false);
  useEffect(() => {
    let current = true;
    if (offline && account)
      void storedReviews(account).then((reviews) => {
        if (current) setUnsent(reviews.some((review) => review.deckId === deckId));
      });
    return () => {
      current = false;
    };
  }, [offline, account, deckId]);

  const retry = useRef(onRetry);
  useEffect(() => {
    retry.current = onRetry;
  });
  useEffect(() => {
    const back = () => retry.current();
    window.addEventListener('online', back);
    // El fallo puede llegar antes que el aviso de que no hay red: entonces sí se usa lo guardado.
    if (needsNetwork) window.addEventListener('offline', back);
    return () => {
      window.removeEventListener('online', back);
      window.removeEventListener('offline', back);
    };
  }, [needsNetwork]);

  return (
    <div className="study-container">
      <StudyBar
        deckId={deckId}
        title={title}
        onBack={() => goTo(returnTo)}
        backLabel={returnTo === '/' ? 'Volver a mis mazos' : 'Volver al mazo'}
      />
      <div className="paper-sheet sheet-empty" role="alert">
        <h2>{offline ? 'El repaso necesita conexión' : 'No se han podido cargar las tarjetas'}</h2>
        {offline && unsent && (
          <p>Tus respuestas están guardadas y se enviarán solas cuando haya conexión.</p>
        )}
        {offline && saved > 0 && (
          <div className="study-offline">
            <p>Mientras tanto puedes estudiar así:</p>
            <Link className="sheet-action sheet-action--primary" to={`/hub/${deckId}/guide`}>
              Guía
            </Link>
            {saved > 1 && (
              <Link className="sheet-action" to={`/hub/${deckId}/quiz`}>
                Test
              </Link>
            )}
          </div>
        )}
        {!offline && (
          <button className="sheet-action sheet-action--primary" onClick={onRetry}>
            Reintentar
          </button>
        )}
      </div>
    </div>
  );
}
