import { useEffect, useRef, type ReactNode } from 'react';
import { CheckCircle2, Flag } from 'lucide-react';

/** Final de un repaso, un test o un bloque. Recibe el foco: el botón que se pulsó ya no está. */
export default function SessionResult({
  title,
  note,
  figures = [],
  poor = false,
  actions,
}: {
  title: string;
  note?: ReactNode;
  figures?: { label: string; value: string }[];
  /** Con más fallos que aciertos no hay visto bueno que dar. */
  poor?: boolean;
  actions: ReactNode;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    titleRef.current?.focus({ preventScroll: true });
  }, []);
  const Icon = poor ? Flag : CheckCircle2;
  return (
    <div className="fade-in session-result">
      <Icon
        className={`session-result__icon${poor ? ' is-poor' : ''}`}
        size={44}
        aria-hidden="true"
      />
      <h1 ref={titleRef} tabIndex={-1}>
        {title}
      </h1>
      {note && <p className="session-result__note">{note}</p>}
      {figures.length > 0 && (
        <dl className="session-result__figures">
          {figures.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="session-result__actions">{actions}</div>
    </div>
  );
}
