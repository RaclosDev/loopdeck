import { useReturnTo } from '../hooks/useReturnTo';
import { StudyBar } from './StudyBar';

/** Un modo de estudio que no ha cargado: la misma cabecera, con su salida, y la acción de reintentar. */
export default function StudyLoadError({
  deckId,
  title,
  onRetry,
  returnTo = deckId ? `/hub/${deckId}` : '/',
}: {
  deckId?: string;
  /** El modo: «Repaso», «Guía»… */
  title: string;
  onRetry: () => void;
  returnTo?: string;
}) {
  const goTo = useReturnTo();
  return (
    <div className="study-container">
      <StudyBar
        deckId={deckId}
        title={title}
        onBack={() => goTo(returnTo)}
        backLabel={returnTo === '/' ? 'Volver a mis mazos' : 'Volver al mazo'}
      />
      <div className="paper-sheet sheet-empty" role="alert">
        <h2>No se han podido cargar las tarjetas</h2>
        <button className="sheet-action sheet-action--primary" onClick={onRetry}>
          Reintentar
        </button>
      </div>
    </div>
  );
}
