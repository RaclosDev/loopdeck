import { useEffect } from 'react';
import toast, { ToastBar, Toaster, useToasterStore, type ToastType } from 'react-hot-toast';
import { CircleAlert, CircleCheck, Info, LoaderCircle, type LucideIcon } from 'lucide-react';
import './app-toaster.css';

const ICONS: Record<ToastType, LucideIcon> = {
  success: CircleCheck,
  error: CircleAlert,
  loading: LoaderCircle,
  blank: Info,
  custom: Info,
};

/**
 * Avisos flotantes de la app, los mismos que en las otras apps de la familia: tarjeta plana con
 * borde fino y sombra suave, y el icono del color del tipo.
 */
export default function AppToaster() {
  // Solo el último: apilados tapan la pantalla, y un error ya resuelto no debe seguir ahí. El que pide
  // algo («Reintentar», que no caduca solo) se queda.
  const { toasts } = useToasterStore();
  useEffect(() => {
    toasts
      .filter((item) => item.visible && item.duration !== Infinity)
      .slice(1)
      .forEach((item) => toast.dismiss(item.id));
  }, [toasts]);
  return (
    // `aria-live="off"`: Radix oculta a los lectores todo lo que queda fuera de un diálogo menos lo
    // que lleva aria-live. Así los avisos se siguen anunciando con un diálogo abierto.
    <div aria-live="off">
      <Toaster
        position="top-center"
        gutter={8}
        // Por encima de los diálogos (z-index 99999 en ui/dialog.tsx).
        containerStyle={{
          top: 'calc(env(safe-area-inset-top, 0px) + 10px)',
          left: 12,
          right: 12,
          zIndex: 100000,
        }}
        toastOptions={{
          duration: 3000,
          // Una confirmación se lee de un vistazo y tapa la cabecera.
          success: { duration: 1800 },
          className: 'app-toast',
          // ToastBar pone sus estilos en línea: solo así se sustituyen.
          style: {
            background: 'var(--toast-bg)',
            color: 'var(--toast-ink)',
            border: '1px solid var(--toast-rule)',
            borderRadius: '12px',
            padding: '12px 16px',
            maxWidth: 'min(400px, 100%)',
            boxShadow: 'var(--toast-shadow)',
            fontSize: '14px',
            fontWeight: 500,
            lineHeight: 1.45,
          },
        }}
      >
        {(t) => (
          <ToastBar toast={t}>
            {({ message }) => {
              const Icon = ICONS[t.type];
              return (
                <>
                  <span className={`app-toast-icon is-${t.type}`} aria-hidden="true">
                    {typeof t.icon === 'string' ? t.icon : <Icon size={18} strokeWidth={2} />}
                  </span>
                  {message}
                </>
              );
            }}
          </ToastBar>
        )}
      </Toaster>
    </div>
  );
}
