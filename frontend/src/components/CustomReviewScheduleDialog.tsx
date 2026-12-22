import { useEffect, useState, type FormEvent } from 'react';
import { Minus, Plus } from 'lucide-react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

const QUICK_INTERVALS = [
  ['10 min', 10],
  ['1 hora', 60],
  ['Mañana', 1440],
  ['3 días', 4320],
  ['1 semana', 10080],
  ['1 mes', 43200],
] as const;

const UNITS = {
  minutes: { label: 'min', minutes: 1, max: 1440 },
  hours: { label: 'horas', minutes: 60, max: 720 },
  days: { label: 'días', minutes: 1440, max: 3650 },
  weeks: { label: 'semanas', minutes: 10080, max: 520 },
} as const;
type Unit = keyof typeof UNITS;

const DAY = 24 * 60 * 60 * 1000;
const time = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });
const shortDay = new Intl.DateTimeFormat('es-ES', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const longDay = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const longDayYear = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

function dayOffset(from: Date, to: Date) {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime();
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime();
  return Math.round((end - start) / DAY);
}

/** Cuándo vuelve, en corto, para debajo de cada atajo: «hoy, 14:20», «lun, 14 dic». */
function shortWhen(now: Date, minutes: number) {
  const at = new Date(now.getTime() + minutes * 60_000);
  const days = dayOffset(now, at);
  if (minutes < 1440 && days === 0) return `hoy, ${time.format(at)}`;
  if (minutes < 1440 && days === 1) return `mañana, ${time.format(at)}`;
  return shortDay.format(at).replace(/\./g, '');
}

/** Cuándo vuelve, en una frase: «hoy a las 14:20», «el jueves 17 de diciembre». */
function longWhen(now: Date, minutes: number) {
  const at = new Date(now.getTime() + minutes * 60_000);
  const days = dayOffset(now, at);
  if (minutes < 1440) return `${days === 0 ? 'hoy' : 'mañana'} a las ${time.format(at)}`;
  if (days === 1) return 'mañana';
  const format = at.getFullYear() === now.getFullYear() ? longDay : longDayYear;
  return `el ${format.format(at).replace(',', '')}`;
}

interface CustomReviewScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSchedule: (minutes: number) => void;
}

/**
 * Elegir a mano cuándo vuelve la tarjeta. Cuenta como un repaso «Bien» (FSRS aprende de él igual) y solo
 * cambia la fecha. Los atajos programan con un toque; abajo, una cantidad y su unidad, con la fecha a la vista.
 */
export default function CustomReviewScheduleDialog({
  open,
  onOpenChange,
  onSchedule,
}: CustomReviewScheduleDialogProps) {
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState<Unit>('days');
  const [now, setNow] = useState(() => new Date());
  // La hora de referencia es la de cuando se abre: así las fechas de los atajos están al día.
  useEffect(() => {
    if (open) setNow(new Date());
  }, [open]);

  const { minutes: perUnit, max } = UNITS[unit];
  const count = Number(amount);
  const isValid = Number.isInteger(count) && count >= 1 && count <= max;
  const minutes = isValid ? count * perUnit : 0;

  const step = (delta: number) => {
    const base = Number.isInteger(count) ? count : 1;
    setAmount(String(Math.min(max, Math.max(1, base + delta))));
  };
  const schedule = (selectedMinutes: number) => {
    onOpenChange(false);
    onSchedule(selectedMinutes);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (isValid) schedule(minutes);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="crs">
        <DialogHeader>
          <DialogTitle>Elegir próximo repaso</DialogTitle>
          <DialogDescription>
            Cuenta como un repaso «Bien»: el algoritmo aprende igual. Solo cambia la fecha.
          </DialogDescription>
        </DialogHeader>

        <section aria-labelledby="crs-quick">
          <h3 id="crs-quick" className="crs__label">
            Atajos
          </h3>
          <div className="crs__quick">
            {QUICK_INTERVALS.map(([label, quickMinutes]) => (
              <button
                key={quickMinutes}
                type="button"
                className="crs__chip"
                onClick={() => schedule(quickMinutes)}
              >
                <span className="crs__chip-label">{label}</span>
                <span className="crs__chip-when">{shortWhen(now, quickMinutes)}</span>
              </button>
            ))}
          </div>
        </section>

        <form className="crs__custom" onSubmit={submit} aria-labelledby="crs-own">
          <h3 id="crs-own" className="crs__label">
            O elige tú
          </h3>
          <div className="crs__row">
            <div className="crs__stepper">
              <button
                type="button"
                className="crs__step"
                aria-label="Uno menos"
                disabled={!Number.isInteger(count) || count <= 1}
                onClick={() => step(-1)}
              >
                <Minus size={16} aria-hidden="true" />
              </button>
              <label className="sr-only" htmlFor="custom-review-amount">
                Cantidad
              </label>
              <input
                id="custom-review-amount"
                className="crs__amount"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-invalid={!isValid}
                value={amount}
                onChange={(event) => setAmount(event.target.value.replace(/\D/g, '').slice(0, 4))}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    step(1);
                  } else if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    step(-1);
                  }
                }}
              />
              <button
                type="button"
                className="crs__step"
                aria-label="Uno más"
                disabled={Number.isInteger(count) && count >= max}
                onClick={() => step(1)}
              >
                <Plus size={16} aria-hidden="true" />
              </button>
            </div>
            <div role="group" aria-label="Unidad" className="crs__units">
              <SegmentedControl
                options={Object.entries(UNITS).map(([value, u]) => ({ value, label: u.label }))}
                value={unit}
                onChange={(value) => {
                  const next = value as Unit;
                  setUnit(next);
                  if (count > UNITS[next].max) setAmount(String(UNITS[next].max));
                }}
              />
            </div>
          </div>
          <p className={`crs__when${isValid ? '' : ' is-invalid'}`} aria-live="polite">
            {isValid ? (
              <>
                Vuelve <strong>{longWhen(now, minutes)}</strong>
              </>
            ) : (
              `Escribe un número entre 1 y ${max}.`
            )}
          </p>

          <DialogFooter>
            <button type="button" className="sheet-action" onClick={() => onOpenChange(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={!isValid}>
              Programar repaso
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
