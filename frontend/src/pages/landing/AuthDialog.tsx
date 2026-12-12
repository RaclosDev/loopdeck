import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/**
 * Ventana del acceso sobre la portada: diálogo nativo (atrapa el foco y Esc cierra), fondo velado y
 * la página quieta debajo mientras está abierto.
 */
export default function AuthDialog({
  children,
  onClose,
  labelledBy,
}: {
  children: ReactNode;
  onClose: () => void;
  labelledBy: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    // Un clic fuera de la tarjeta cae en el propio <dialog> (el fondo velado): cierra. Es un atajo
    // con ratón o dedo; con teclado se cierra con Esc o con el botón de cerrar.
    const onBackdrop = (event: MouseEvent) => {
      if (event.target === dialog) close.current();
    };
    dialog?.addEventListener('click', onBackdrop);
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
      dialog?.removeEventListener('click', onBackdrop);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="ld-auth-dialog"
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {/* Dentro, los colores y botones de la portada (claro u oscuro según el sistema). */}
      <div className="ld-page fam ld-auth-dialog__body">
        <button
          type="button"
          className="ld-auth-dialog__close"
          aria-label="Cerrar"
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
        {children}
      </div>
    </dialog>
  );
}
