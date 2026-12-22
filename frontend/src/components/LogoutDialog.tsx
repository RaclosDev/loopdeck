import { useState } from 'react';
import { DEMO } from '../demo/mode';
import { useAuth } from '../context/AuthContext';
import { flushPendingReviews } from '../services/reviewSync';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

interface LogoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Confirmación de «Cerrar sesión», la misma en el menú y en los ajustes. Antes de salir intenta enviar los
 * repasos pendientes; si alguno no sale, lo dice y hay que confirmarlo.
 */
export default function LogoutDialog({ open, onOpenChange }: LogoutDialogProps) {
  const { user, logout } = useAuth();
  const [closing, setClosing] = useState(false);
  const [unsent, setUnsent] = useState(0);

  const change = (next: boolean) => {
    if (closing) return;
    if (!next) setUnsent(0);
    onOpenChange(next);
  };

  // logout() borra lo local y espera a que el servidor anule la cookie; navegar antes la cortaría.
  const confirm = async () => {
    setClosing(true);
    if (!DEMO && user && unsent === 0) {
      const left = await flushPendingReviews(user.id);
      if (left > 0) {
        setUnsent(left);
        setClosing(false);
        return;
      }
    }
    await logout();
    if (DEMO) return; // logout() ya ha salido de la demo
    window.location.href = '/';
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cerrar sesión</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground text-sm my-2">
          ¿Seguro que quieres cerrar la sesión en este dispositivo?
        </p>
        {unsent > 0 && (
          <p role="alert" className="text-sm font-semibold text-destructive">
            {unsent === 1
              ? 'Queda 1 repaso sin enviar. Se enviará cuando vuelvas a entrar aquí con esta cuenta; si entra otra antes, se perderá.'
              : `Quedan ${unsent} repasos sin enviar. Se enviarán cuando vuelvas a entrar aquí con esta cuenta; si entra otra antes, se perderán.`}
          </p>
        )}
        <DialogFooter className="mt-4 flex gap-3">
          <Button
            variant="secondary"
            className="flex-1"
            disabled={closing}
            onClick={() => change(false)}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            className="flex-1"
            disabled={closing}
            onClick={() => void confirm()}
          >
            {closing ? 'Un momento…' : unsent > 0 ? 'Cerrar igualmente' : 'Cerrar sesión'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
