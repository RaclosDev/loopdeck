import { useEffect, useState } from 'react';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

/** Lo mismo que admite el servidor. */
const MAX_NAME_LENGTH = 255;

/** Nombre de un mazo: al crearlo y al cambiarlo. */
export default function DeckNameDialog({
  open,
  title,
  action,
  initialName = '',
  busy = false,
  onClose,
  onConfirm,
  onCloseAutoFocus,
}: {
  open: boolean;
  title: string;
  action: string;
  initialName?: string;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (name: string) => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const [name, setName] = useState(initialName);
  useEffect(() => {
    if (open) setName(initialName);
  }, [open, initialName]);
  const ready = name.trim() !== '' && !busy;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) onConfirm(name.trim());
          }}
        >
          <input
            aria-label="Nombre del mazo"
            placeholder="Nombre"
            maxLength={MAX_NAME_LENGTH}
            autoComplete="off"
            className="form-input w-full my-4"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <DialogFooter className="flex gap-3">
            <Button type="button" variant="secondary" className="flex-1" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" className="flex-1" disabled={!ready}>
              {busy ? 'Un momento…' : action}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
