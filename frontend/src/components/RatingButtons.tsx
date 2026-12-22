import { Pencil } from 'lucide-react';

const UNITS: Record<string, string> = { m: 'min', h: 'h', d: 'd' };
/** El servidor manda «10m»; se enseña «10 min», como en el resto de la app. */
const readable = (interval: string | undefined) =>
  interval?.replace(
    /^(\d+)([mhd])$/,
    (_, amount: string, unit: string) => `${amount} ${UNITS[unit]}`,
  );

interface RatingButtonsProps {
  intervals: Record<number, string> | null;
  onRate: (rating: number) => void;
  onCustomSchedule?: () => void;
  disabled?: boolean;
  /** Una sola fila de botones pequeños, para dejar sitio a tarjetas largas. */
  compact?: boolean;
}

function RatingButtons({
  intervals,
  onRate,
  onCustomSchedule,
  disabled,
  compact = false,
}: RatingButtonsProps) {
  if (!intervals) return null;

  const buttons = [
    { key: 'again', label: 'Olvidada', rating: 1, interval: intervals?.[1] },
    { key: 'hard', label: 'Difícil', rating: 2, interval: intervals?.[2] },
    { key: 'good', label: 'Bien', rating: 3, interval: intervals?.[3] },
    { key: 'easy', label: 'Fácil', rating: 4, interval: intervals?.[4] },
  ];

  if (compact) {
    return (
      <div className="rating-row">
        {buttons.map((btn) => {
          return (
            <button
              key={btn.key}
              disabled={disabled}
              onClick={(e) => {
                e.stopPropagation();
                onRate(btn.rating);
              }}
              className={`rating-btn rating-btn--compact rating-btn--${btn.key}`}
            >
              <span className="rating-btn__label">{btn.label}</span>
              <span className="rating-btn__interval">{readable(btn.interval) || '…'}</span>
            </button>
          );
        })}
        {onCustomSchedule && (
          <button
            type="button"
            disabled={disabled}
            onClick={(event) => {
              event.stopPropagation();
              onCustomSchedule();
            }}
            aria-label="Elegir otro momento para repasar esta tarjeta"
            title="Elegir otro momento"
            className="rating-later flex h-11 w-9 shrink-0 items-center justify-center rounded-md border border-dashed sm:w-11 border-[var(--border-medium)] bg-card text-muted-foreground transition-colors hover:bg-[var(--bg-card-hover)] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Pencil size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="rating-grid grid grid-cols-2 gap-3 sm:gap-4 w-full mt-4">
      {buttons.map((btn) => {
        return (
          <button
            key={btn.key}
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onRate(btn.rating);
            }}
            className={`rating-btn rating-btn--${btn.key}`}
          >
            <span className="rating-btn__label">{btn.label}</span>
            <span className="rating-btn__interval">{readable(btn.interval) || '…'}</span>
            <kbd className="rating-btn__key" aria-hidden="true">
              {btn.rating}
            </kbd>
          </button>
        );
      })}
      {onCustomSchedule && (
        <button
          type="button"
          disabled={disabled}
          onClick={(event) => {
            event.stopPropagation();
            onCustomSchedule();
          }}
          aria-label="Elegir otro momento para repasar esta tarjeta"
          className="col-span-2 flex min-h-12 items-center justify-center gap-2 rounded-md border border-dashed border-[var(--border-medium)] bg-card px-4 py-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-[var(--bg-card-hover)] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Pencil size={16} aria-hidden="true" />
          Elegir otro momento
        </button>
      )}
    </div>
  );
}

export default RatingButtons;
