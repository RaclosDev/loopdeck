import { useState } from 'react';
import toast from 'react-hot-toast';
import { errorMessage } from '../lib/errorMessage';
import { aiApi } from '../services/api';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

const MAX_REASON = 500;

interface AiReportDialogProps {
  /** La respuesta que se denuncia; nulo con el diálogo cerrado. */
  message: string | null;
  onClose: () => void;
  onReported: () => void;
}

/** Denunciar una respuesta de la IA sin salir de la app, como pide Google Play. */
export default function AiReportDialog({ message, onClose, onReported }: AiReportDialogProps) {
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  const send = async () => {
    if (!message) return;
    setSending(true);
    try {
      await aiApi.report(message, reason);
      toast.success('Denuncia enviada. Gracias por avisar.');
      setReason('');
      onReported();
    } catch (error) {
      toast.error(errorMessage(error, 'No se ha podido enviar la denuncia.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={message !== null} onOpenChange={(open) => !open && !sending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Denunciar respuesta</DialogTitle>
        </DialogHeader>
        <p className="text-muted-foreground text-sm">
          Nos llegará esta respuesta de la IA para revisarla. Tus tarjetas no se envían.
        </p>
        <label htmlFor="ai-report-reason" className="form-label">
          ¿Qué le pasa? (opcional)
        </label>
        <textarea
          id="ai-report-reason"
          className="form-input"
          style={{ minHeight: '96px', padding: '12px', resize: 'vertical' }}
          maxLength={MAX_REASON}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Es ofensiva, es falsa, da un consejo peligroso…"
        />
        <DialogFooter className="mt-2 flex gap-3">
          <Button variant="secondary" className="flex-1" disabled={sending} onClick={onClose}>
            Cancelar
          </Button>
          <Button className="flex-1" disabled={sending} onClick={() => void send()}>
            {sending ? 'Enviando…' : 'Denunciar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
