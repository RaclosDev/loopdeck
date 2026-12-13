import { useNavigate } from 'react-router-dom';
import { StudyBar } from './StudyBar';
import { Skeleton } from './ui/skeleton';

/**
 * Carga de un modo de estudio: la cabecera ya está en su sitio y, debajo, la forma de lo que va a llegar
 * (una tarjeta o una lista), en lugar de un spinner en una pantalla vacía.
 */
export function StudyLoading({
  deckId,
  title,
  shape = 'card',
}: {
  deckId?: string;
  title: string;
  shape?: 'card' | 'list' | 'chat';
}) {
  const navigate = useNavigate();
  return (
    <div
      className="study-container"
      aria-busy="true"
      aria-label={`Cargando ${title.toLowerCase()}`}
    >
      <StudyBar
        deckId={deckId}
        title={title}
        onBack={() => navigate(deckId ? `/hub/${deckId}` : '/')}
      />
      {shape === 'card' && <Skeleton className="study-skeleton study-skeleton--card" />}
      {shape === 'list' &&
        [0, 1, 2].map((i) => <Skeleton key={i} className="study-skeleton study-skeleton--row" />)}
      {shape === 'chat' && <Skeleton className="study-skeleton study-skeleton--bubble" />}
    </div>
  );
}
