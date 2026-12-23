import { useCallback, useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import { KeyRound, Trash2, Plus } from 'lucide-react';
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
      toast.success('Llave de acceso añadida');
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
      toast.success('Llave borrada');
    } catch (error) {
      // Ya se había borrado desde otro dispositivo.
      if (isAxiosError(error) && error.response?.status === 404)
        setPasskeys((list) => list?.filter((item) => item.id !== passkey.id) ?? null);
      else toast.error('No se ha podido borrar la llave de acceso.');
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  };

  return (
    <section aria-labelledby="passkeys-title">
      <h2 id="passkeys-title" className="row-list-title">
        Llaves de acceso
      </h2>
      <ul className="paper-sheet row-list">
        {loadError && (
          <li role="alert" className="row-item">
            <span>No se han podido cargar</span>
            <Button variant="outline" size="sm" onClick={load}>
              Reintentar
            </Button>
          </li>
        )}
        {passkeys?.map((passkey) => (
          <li key={passkey.id} className="row-item">
            <KeyRound size={18} aria-hidden="true" />
            <div>
              {passkey.name}
              <small>
                {passkey.lastUsedAt
                  ? `Usada el ${dateFormat.format(new Date(passkey.lastUsedAt))}`
                  : `Añadida el ${dateFormat.format(new Date(passkey.createdAt))}`}
              </small>
            </div>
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
        <li>
          <button
            type="button"
            className="row-item"
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            <span>Añadir llave en este dispositivo</span>
            <Plus size={18} aria-hidden="true" />
          </button>
        </li>
      </ul>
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
