import type { DeckStats } from '../types';

export function pendingCards(stats: DeckStats) {
  return stats.newCount + stats.learningCount + stats.reviewCount;
}

/** Los tres estados en pequeño: el punto de su color y la cifra. La leyenda está en «Para hoy». */
export function StudyTally({
  counts,
}: {
  counts: Pick<DeckStats, 'newCount' | 'learningCount' | 'reviewCount'>;
}) {
  return (
    <span className="study-tally">
      {[
        { label: 'Nuevas', count: counts.newCount, tone: 'new' },
        { label: 'Aprendiendo', count: counts.learningCount, tone: 'learning' },
        { label: 'Revisión', count: counts.reviewCount, tone: 'review' },
      ].map(({ label, count, tone }) => (
        <span className={`study-tally__item study-tally__item--${tone}`} key={tone} title={label}>
          <span className="sr-only">{label}: </span>
          {count.toLocaleString('es-ES')}
        </span>
      ))}
    </span>
  );
}

export default function StudyCounts({
  stats,
  compact = false,
}: {
  stats?: DeckStats;
  compact?: boolean;
}) {
  const states = [
    { label: 'Nuevas', count: stats?.newCount, tone: 'new' },
    { label: 'Aprendiendo', count: stats?.learningCount, tone: 'learning' },
    { label: 'Revisión', count: stats?.reviewCount, tone: 'review' },
  ];
  return (
    <dl
      className={`study-counts ${compact ? 'study-counts--compact' : ''}`}
      aria-label="Tarjetas disponibles para repasar"
    >
      {states.map(({ label, count, tone }) => (
        <div className={`study-count study-count--${tone}`} key={tone}>
          <dt>
            <span className="study-count-mark" aria-hidden="true" />
            {label}
          </dt>
          <dd>
            {count === undefined ? (
              <span aria-label="Recuento no disponible">—</span>
            ) : (
              count.toLocaleString('es-ES')
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function CountsNotice({
  loading,
  error,
  onRetry,
}: {
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  if (error)
    return (
      <div className="counts-notice" role="alert">
        <span>No se han podido cargar los recuentos.</span>
        <button type="button" onClick={onRetry}>
          Reintentar recuentos
        </button>
      </div>
    );
  if (loading)
    return (
      <p className="counts-notice" role="status">
        Cargando recuentos…
      </p>
    );
  return null;
}
