import { useEffect, useRef, useState } from 'react';

const RATINGS = [
  {
    key: 'again',
    label: 'Olvidada',
    short: 'en 1 min',
    bar: '1 min',
    when: 'en 1 minuto',
    width: 6,
  },
  {
    key: 'hard',
    label: 'Difícil',
    short: 'en 10 min',
    bar: '10 min',
    when: 'en 10 minutos',
    width: 22,
  },
  { key: 'good', label: 'Bien', short: 'en 1 día', bar: '1 día', when: 'mañana', width: 62 },
  { key: 'easy', label: 'Fácil', short: 'en 4 días', bar: '4 días', when: 'en 4 días', width: 100 },
];

/**
 * Tarjeta de ejemplo con los cuatro botones del repaso: cada uno manda la tarjeta a otra fecha.
 * Mientras está a la vista, las teclas 1 a 4 la pulsan, como en la app.
 */
export default function RateDemo() {
  const [picked, setPicked] = useState(2);
  const [tick, setTick] = useState(0);
  const panel = useRef<HTMLDivElement>(null);

  const pick = (i: number) => {
    setPicked(i);
    setTick((t) => t + 1);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!/^[1-4]$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const rect = panel.current?.getBoundingClientRect();
      if (!rect || rect.bottom <= 0 || rect.top >= window.innerHeight) return;
      pick(Number(e.key) - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div ref={panel} className="ld-panel">
      <p className="ld-panel__deck">Capitales del mundo</p>
      <article className="ld-rc ld-panel__card">
        <h3>¿Capital de Australia?</h3>
        <p>Canberra.</p>
      </article>
      <div className="ld-tiles" role="group" aria-label="Cómo te ha ido">
        {RATINGS.map((r, i) => (
          <button
            key={r.label}
            type="button"
            className="ld-tile"
            aria-pressed={picked === i}
            onClick={() => pick(i)}
          >
            <span className="ld-tile__label">{r.label}</span>
            <span className="ld-tile__when">{r.short}</span>
            <kbd aria-hidden="true">{i + 1}</kbd>
          </button>
        ))}
      </div>
      <div className="ld-track" aria-hidden="true">
        {RATINGS.map((r, i) => (
          <div
            key={r.label}
            className={`ld-bar${picked === i ? ' is-on' : ''}`}
            style={{ ['--w' as string]: `${r.width}%` }}
          >
            <span>{r.label}</span>
            <i />
            <b>{r.bar}</b>
          </div>
        ))}
      </div>
      <p className="ld-verdict" aria-live="polite">
        Esta tarjeta vuelve{' '}
        <b
          key={tick}
          className={tick ? 'is-pop' : undefined}
          style={{ ['--rate' as string]: `var(--ld-${RATINGS[picked]!.key}-ink)` }}
        >
          {RATINGS[picked]!.when}
        </b>
      </p>
      <p className="ld-fine">
        Ejemplo para una tarjeta nueva, en escala logarítmica. FSRS ajusta cada intervalo a tu
        memoria.
      </p>
      <p className="ld-caption">Tarjeta de ejemplo: pulsa un botón o las teclas 1 a 4</p>
    </div>
  );
}
