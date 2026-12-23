import type { ReactNode } from 'react';
import type { DeckStats } from '../types';
import PhaseInfo from './PhaseInfo';

const STATES = [
  { label: 'Nuevas', key: 'newCount', tone: 'new' },
  { label: 'Aprendiendo', key: 'learningCount', tone: 'learning' },
  { label: 'Revisión', key: 'reviewCount', tone: 'review' },
] as const;

/** Lo pendiente de hoy entre todos los mazos, con la acción para empezar a repasar. */
export default function StudySummary({
  stats,
  action,
  returning,
  note,
  held = false,
}: {
  stats: DeckStats[];
  /** «1 tarjeta vuelve a las 14:32»: aún no está pendiente, pero hoy no se ha terminado. */
  returning?: string;
  action?: ReactNode;
  /** De cuándo son los recuentos, si aún no son los del servidor. */
  note?: string;
  /** Conserva el alto que ocupaba mientras cargaba. */
  held?: boolean;
}) {
  const counts = STATES.map((state) => ({
    ...state,
    count: stats.reduce((sum, deck) => sum + deck[state.key], 0),
  }));
  const total = counts.reduce((sum, state) => sum + state.count, 0);
  return (
    <section
      className={`paper-sheet today-sheet${held ? ' is-held' : ''}`}
      aria-labelledby="study-summary-title"
    >
      <h2 id="study-summary-title" className="sheet-eyebrow">
        Para hoy
        {note && <span className="sheet-eyebrow__note"> · {note}</span>}
      </h2>
      <p className="today-total">
        {total === 0 ? (
          returning ? (
            'Nada pendiente ahora'
          ) : (
            'Todo al día'
          )
        ) : (
          <>
            <strong>{total.toLocaleString('es-ES')}</strong>{' '}
            {total === 1 ? 'tarjeta pendiente' : 'tarjetas pendientes'}
          </>
        )}
      </p>
      {returning && <p className="today-returning">{returning}</p>}
      {total > 0 && (
        <div className="today-bar" aria-hidden="true">
          {counts.map(
            ({ key, tone, count }) =>
              count > 0 && (
                <span key={key} className={`study-count--${tone}`} style={{ flexGrow: count }} />
              ),
          )}
        </div>
      )}
      <div className="today-legend-row">
        <dl className="today-legend">
          {counts.map(({ key, label, tone, count }) => (
            <div className={`study-count--${tone}`} key={key}>
              <dd>{count.toLocaleString('es-ES')}</dd>
              <dt>{label}</dt>
            </div>
          ))}
        </dl>
        <PhaseInfo />
      </div>
      {action}
    </section>
  );
}
