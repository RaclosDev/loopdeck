import { useEffect, useRef, useState } from 'react';
import * as docx from 'docx-preview';
import { FileUp, Maximize2, Minimize2, Trash2 } from 'lucide-react';
import { decksApi } from '../services/api';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

/** Un documento ajeno puede traer enlaces que ejecutan código: solo quedan los de la web, correo y notas. */
function keepSafeLinks(container: HTMLElement) {
  container.querySelectorAll('a[href]').forEach((link) => {
    if (!/^(https?:|mailto:|#)/i.test(link.getAttribute('href') ?? ''))
      link.removeAttribute('href');
  });
}

interface DocxViewerModalProps {
  deckId: string;
  /** Cambia al sustituir los apuntes: se vuelven a cargar. */
  version: number;
  /** Se está subiendo o quitando el archivo. */
  busy: boolean;
  onClose: () => void;
  onReplace: () => void;
  onRemove: () => void;
}

/** Los apuntes del mazo. En el móvil ocupan la pantalla; en el ordenador se pueden ampliar. */
export default function DocxViewerModal({
  deckId,
  version,
  busy,
  onClose,
  onReplace,
  onRemove,
}: DocxViewerModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    let current = true;
    setState('loading');
    const load = async () => {
      try {
        const blob = await decksApi.downloadDocument(deckId);
        if (!current || !container) return;
        await docx.renderAsync(blob, container, undefined, {
          className: 'docx-viewer',
          inWrapper: false,
          ignoreWidth: true,
          ignoreHeight: true,
          ignoreFonts: false,
          breakPages: true,
          useBase64URL: true,
          // HTML incrustado en el documento: iría a un marco con los permisos de la app.
          renderAltChunks: false,
        });
        keepSafeLinks(container);
        if (current) setState('ready');
      } catch {
        if (current) setState('error');
      }
    };
    void load();
    return () => {
      current = false;
      container?.replaceChildren();
    };
  }, [deckId, version, attempt]);

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className={`docx-dialog${isFullscreen ? ' is-fullscreen' : ''}`}>
          <div className="docx-header">
            <DialogTitle>Apuntes</DialogTitle>
            <Button variant="ghost" className="docx-replace" disabled={busy} onClick={onReplace}>
              <FileUp aria-hidden="true" /> {busy ? 'Guardando…' : 'Cambiar'}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              disabled={busy}
              title="Quitar los apuntes"
              aria-label="Quitar los apuntes"
              onClick={() => setRemoving(true)}
            >
              <Trash2 aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="docx-expand"
              title={isFullscreen ? 'Contraer' : 'Pantalla completa'}
              aria-label={isFullscreen ? 'Contraer' : 'Pantalla completa'}
              onClick={() => setIsFullscreen(!isFullscreen)}
            >
              {isFullscreen ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
            </Button>
          </div>
          <div className="docx-body" aria-busy={state === 'loading'}>
            {state === 'loading' && (
              <p className="docx-notice" role="status">
                Cargando…
              </p>
            )}
            {state === 'error' && (
              <div className="docx-notice" role="alert">
                <p>No se han podido cargar los apuntes</p>
                <button
                  className="sheet-action sheet-action--primary"
                  onClick={() => setAttempt((n) => n + 1)}
                >
                  Reintentar
                </button>
              </div>
            )}
            <div ref={containerRef} className="docx-page" hidden={state !== 'ready'} />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={removing} onOpenChange={setRemoving}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Quitar los apuntes?</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">
            Se borra el archivo de este mazo. Las tarjetas se quedan.
          </p>
          <DialogFooter className="mt-4 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setRemoving(false)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={() => {
                setRemoving(false);
                onRemove();
              }}
            >
              Quitar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
