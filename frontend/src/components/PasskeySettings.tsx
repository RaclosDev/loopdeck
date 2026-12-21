import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';
import ReauthDialog from './ReauthDialog';
import { passkeysApi, type PasskeySummary, type Reauth } from '../services/api';
import { isPasskeyCancel, passkeysSupported } from '../lib/webauthn';
import { reauthMessage } from '../lib/reauth';

const dateFormat = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** Llaves de acceso de la cuenta: entrar con huella, cara o el PIN del dispositivo. */
export default function PasskeySettings() {
  const supported = passkeysSupported();
  const [passkeys, setPasskeys] = useState<PasskeySummary[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const [loadError, setLoadError] = useState(false);
  const [removing, setRemoving] = useState<PasskeySummary | null>(null);

  const load = useCallback(() => {
    setLoadError(false);
    passkeysApi
      .list()
      .then(setPasskeys)
      .catch(() => setLoadError(true));
  }, []);
  useEffect(() => {
    if (supported) load();
  }, [supported, load]);

  if (!supported) return null;

  /** Devuelve el mensaje si no se ha podido confirmar la identidad; `null` si ya no hay nada que pedir. */
  const add = async (proof: Reauth): Promise<string | null> => {
    setBusy(true);
    try {
      const saved = await passkeysApi.addOnThisDevice(proof);
      setPasskeys((list) => [...(list ?? []), saved]);
      if (loadError) load();
      toast.success('Llave de acceso añadida. La próxima vez entra con ella.');
    } catch (err) {
      const message = reauthMessage(err);
      if (message) return message;
      if (err instanceof DOMException && err.name === 'InvalidStateError') {
        toast('Este dispositivo ya tiene una llave de acceso de tu cuenta.');
      } else if (!isPasskeyCancel(err)) {
        toast.error('No se ha podido añadir la llave de acceso.');
      }
    } finally {
      setBusy(false);
    }
    return null;
  };

  const remove = async (passkey: PasskeySummary) => {
    setBusy(true);
    try {
      setPasskeys(await passkeysApi.remove(passkey.id));
      toast.success(`Llave «${passkey.name}» borrada.`);
    } catch {
      toast.error('No se ha podido borrar la llave de acceso.');
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  };

  return (
    <section
      className="mt-8 pt-6 border-t border-[var(--border-subtle)]"
      aria-labelledby="passkeys-title"
    >
      <h3 id="passkeys-title" className="font-semibold text-foreground">
        Llaves de acceso
      </h3>
      <p className="text-sm text-muted-foreground mt-1 mb-4">
        Entra con tu huella, tu cara o el PIN del dispositivo, sin escribir la contraseña.
      </p>
      {loadError && (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-destructive">No se han podido cargar tus llaves de acceso.</span>
          <Button variant="outline" size="sm" onClick={load}>
            Reintentar
          </Button>
        </div>
      )}
      {passkeys && passkeys.length > 0 && (
        <ul className="mb-4 flex list-none flex-col gap-2 p-0">
          {passkeys.map((passkey) => (
            <li
              key={passkey.id}
              className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] px-4 py-3"
            >
              <KeyRound size={18} aria-hidden="true" className="shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-foreground">{passkey.name}</span>
                <span className="block text-xs text-muted-foreground">
                  Añadida el {dateFormat.format(new Date(passkey.createdAt))}
                  {passkey.lastUsedAt &&
                    ` · usada el ${dateFormat.format(new Date(passkey.lastUsedAt))}`}
                </span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Borrar la llave ${passkey.name}`}
                title="Borrar"
                disabled={busy}
                onClick={() => setRemoving(passkey)}
              >
                <Trash2 size={16} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button
        variant="secondary"
        className="w-full"
        disabled={busy}
        onClick={() => setConfirming(true)}
      >
        <KeyRound size={16} aria-hidden="true" />
        Añadir llave en este dispositivo
      </Button>
      <ReauthDialog
        open={confirming}
        title="Confirma que eres tú"
        description="Para añadir una llave de acceso, vuelve a confirmar tu identidad."
        confirmLabel="Continuar"
        onConfirm={add}
        onClose={() => setConfirming(false)}
      />
      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Borrar llave de acceso</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">
            Ya no podrás entrar con «{removing?.name}». Seguirás entrando con tu contraseña, con
            Google o con otra llave.
          </p>
          <DialogFooter className="mt-4 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setRemoving(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              disabled={busy}
              onClick={() => removing && void remove(removing)}
            >
              Borrar llave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
