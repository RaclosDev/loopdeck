import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useCreateDeck } from '../hooks/useDecks';
import { errorMessage } from '../lib/errorMessage';
import DeckNameDialog from './DeckNameDialog';

/** Crear un mazo: abre el diálogo y, al terminar, lleva a escribir su primera tarjeta. */
export function useNewDeck() {
  const navigate = useNavigate();
  const createDeck = useCreateDeck();
  const [open, setOpen] = useState(false);
  /** Si se ha cerrado el diálogo mientras se guardaba, el mazo queda en la lista y no se cambia de pantalla. */
  const waiting = useRef(false);
  /** Un doble clic llega antes de que el botón se deshabilite. */
  const saving = useRef(false);

  // Si falla, el diálogo sigue abierto con el nombre puesto; repetirlo no lo duplica aunque ya se
  // hubiera guardado.
  const create = async (name: string) => {
    if (saving.current) return;
    saving.current = true;
    waiting.current = true;
    try {
      const deck = await createDeck.mutateAsync({ name });
      if (!waiting.current) return;
      setOpen(false);
      navigate(`/add/${deck.id}`);
    } catch (error) {
      toast.error(errorMessage(error, 'No se ha podido crear el mazo.'));
    } finally {
      saving.current = false;
    }
  };

  return {
    start: () => setOpen(true),
    dialog: (
      <DeckNameDialog
        open={open}
        title="Nuevo mazo"
        action="Crear"
        busy={createDeck.isPending}
        onClose={() => {
          waiting.current = false;
          setOpen(false);
        }}
        onConfirm={(name) => void create(name)}
      />
    ),
  };
}

/** Sin ningún mazo: lo mismo en Mazos, Añadir, Progreso y Tarjetas. */
export function NoDecks() {
  const { start, dialog } = useNewDeck();
  return (
    <div className="paper-sheet sheet-empty">
      <h2>Crea tu primer mazo</h2>
      <div className="sheet-empty-actions">
        <button type="button" className="sheet-action sheet-action--primary" onClick={start}>
          Crear mazo
        </button>
        <Link className="sheet-action" to="/templates">
          Ver plantillas
        </Link>
      </div>
      {dialog}
    </div>
  );
}
