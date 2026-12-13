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
      className="ld-page fam fam-access-dialog"
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {/* La ventana común (family.css, «Acceso único»): la X, la tarjeta y, debajo, la demo. */}
      <div className="fam-access-dialog__body">
        <button type="button" className="fam-access__close" aria-label="Cerrar" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
        <div className="fam-access">{children}</div>
        <a href="/demo" className="fam-access__btn fam-access-demo">
          Probar la demo sin registrarte
        </a>
      </div>
    </dialog>
  );
}
