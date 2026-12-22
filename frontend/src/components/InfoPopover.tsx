import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { cn } from '../lib/cn';

/** Hueco que ocupa la barra inferior del móvil. */
const BOTTOM_BAR = 90;

/** La «i» que explica unos términos al pasar el ratón, enfocar o tocar; otro toque la cierra. */
export default function InfoPopover({
  label,
  items,
  className,
}: {
  label: string;
  items: readonly { name: string; text: string }[];
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const pop = useRef<HTMLSpanElement>(null);
  /** Con el dedo, el foco lo abre antes de que llegue el clic: cuenta cómo estaba al empezar a tocar. */
  const touchedOpen = useRef(false);

  useLayoutEffect(() => {
    if (!open) setAbove(false);
    else if (pop.current) {
      const { top, bottom, height } = pop.current.getBoundingClientRect();
      // Encima solo si cabe entero: el botón mide 44 px y queda entre medias.
      setAbove(bottom > window.innerHeight - BOTTOM_BAR && top - 60 - height >= 0);
    }
  }, [open]);

  return (
    <span
      className={cn('add-card-info', className)}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setOpen(false)}
    >
      <button
        type="button"
        className="add-card-info-btn"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onPointerDown={(e) => (touchedOpen.current = open && e.pointerType !== 'mouse')}
        onClick={(e) => {
          // Safari no enfoca los botones al tocarlos, y sin foco nada lo cerraría al tocar fuera.
          e.currentTarget.focus();
          setOpen(!touchedOpen.current);
          touchedOpen.current = false;
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        <Info size={16} aria-hidden="true" />
      </button>
      {open && (
        <span
          ref={pop}
          className={cn('add-card-info-pop', above && 'is-above')}
          role="tooltip"
          id={id}
        >
          {items.map(({ name, text }) => (
            <span key={name}>
              <strong>{name}</strong>
              {text}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
