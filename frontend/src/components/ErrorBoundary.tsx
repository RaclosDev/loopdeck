import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCcw } from 'lucide-react';
import { isChunkError, takeAutoReload } from '../lib/chunkError';
import { reportClientError } from '../lib/clientErrors';

interface Props {
  children?: ReactNode;
}

type Failure = 'crash' | 'version' | 'offline';

const TEXTS: Record<Failure, { title: string; body: string }> = {
  crash: {
    title: 'Algo ha salido mal',
    body: 'Ha ocurrido un error inesperado. Recarga la aplicación para volver a intentarlo.',
  },
  version: {
    title: 'Hay una versión nueva',
    body: 'Recarga la aplicación para seguir con ella.',
  },
  offline: {
    title: 'Sin conexión',
    body: 'Esta pantalla no está guardada en el dispositivo. Recarga la aplicación cuando tengas red.',
  },
};

/**
 * Último recurso si falla el pintado. Distingue un fallo de verdad, que se notifica, de un fragmento que
 * no se ha podido descargar: con red es una versión nueva (se recarga sola una vez) y sin ella, la red.
 */
export class ErrorBoundary extends Component<Props, { failure: Failure | null }> {
  public state: { failure: Failure | null } = { failure: null };

  public static getDerivedStateFromError(error: unknown): { failure: Failure } {
    if (!isChunkError(error)) return { failure: 'crash' };
    return { failure: navigator.onLine === false ? 'offline' : 'version' };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
    if (isChunkError(error) && navigator.onLine !== false && takeAutoReload())
      window.location.reload();
    else reportClientError('render', error);
  }

  public render() {
    if (!this.state.failure) return this.props.children;
    const { title, body } = TEXTS[this.state.failure];
    return (
      <main className="auth-stage">
        <section className="auth-paper paper-panel text-center" role="alert">
          <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mb-6">
            <AlertTriangle className="w-8 h-8 text-red-500" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold mb-2">{title}</h1>
          <p className="text-muted-foreground max-w-md mb-8">{body}</p>
          <button onClick={() => window.location.reload()} className="btn btn-primary">
            <RefreshCcw className="w-5 h-5" aria-hidden="true" />
            <span>Recargar la aplicación</span>
          </button>
        </section>
      </main>
    );
  }
}
