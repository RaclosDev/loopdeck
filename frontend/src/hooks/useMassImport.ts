import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { errorMessage } from '../lib/errorMessage';
import { invalidateStudyData } from '../lib/queryInvalidation';
import { saveImportJob, type ImportJob } from '../services/noteImport';

/**
 * Importación por tandas que se puede retomar donde se quedó: cada tanda lleva su clave, así que
 * repetir una que ya llegó al servidor no duplica tarjetas.
 *
 * @param resumed la que quedó a medias la última vez
 */
export function useMassImport(resumed: ImportJob | null) {
  const client = useQueryClient();
  const pending = useRef(resumed);
  const inFlight = useRef(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(
    resumed && { saved: resumed.saved, total: resumed.notes.length },
  );

  /** Continúa la pendiente o empieza la que devuelva `prepare`. Dice si se ha guardado entera. */
  const run = async (prepare: () => Promise<ImportJob>): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setRunning(true);
    try {
      const job = (pending.current ??= await prepare());
      await saveImportJob(job, (saved, total) => setProgress({ saved, total }));
      await invalidateStudyData(client, job.deckId);
      toast.success(`Guardadas ${job.notes.length} tarjetas`);
      pending.current = null;
      setProgress(null);
      return true;
    } catch (error) {
      if (pending.current?.saved) await invalidateStudyData(client, pending.current.deckId);
      toast.error(errorMessage(error, 'No se han podido guardar todas las tarjetas.'));
      return false;
    } finally {
      inFlight.current = false;
      setRunning(false);
    }
  };

  const discard = () => {
    pending.current = null;
    setProgress(null);
  };

  return { pending: pending.current, running, progress, run, discard };
}
