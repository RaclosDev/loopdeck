import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  CalendarPlus,
  Download,
  GraduationCap,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { Deck } from '../types';
import { useDeleteDeck, useUpdateDeck } from '../hooks/useDecks';
import { useSpokenLanguages } from '../hooks/useSpokenLanguages';
import { cardsText } from '../lib/countText';
import { errorMessage } from '../lib/errorMessage';
import BottomSheet from './BottomSheet';
import DeckNameDialog from './DeckNameDialog';
import DeckVoicesDialog from './DeckVoicesDialog';
import NewPerDayDialog, { limitText } from './NewPerDayDialog';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

/** Los tres puntos de un mazo: lo mismo en la lista y dentro del mazo. */
export default function DeckMenu({
  deck,
  inDeck = false,
  onDelete,
}: {
  deck: Deck;
  /** Ya se está dentro del mazo: no hace falta la entrada para abrirlo. */
  inDeck?: boolean;
  /** Al confirmar el borrado, antes de que el mazo desaparezca. */
  onDelete?: () => void;
}) {
  const deleteDeck = useDeleteDeck();
  const updateDeck = useUpdateDeck();
  const [open, setOpen] = useState<'menu' | 'rename' | 'limit' | 'voices' | 'delete' | null>(null);
  const languages = useSpokenLanguages();
  const close = () => setOpen(null);
  /** Un doble clic llega antes de que el diálogo se cierre. */
  const working = useRef(false);

  // «Eliminar» y «Cambiar nombre» se abren desde el menú, que ya se ha cerrado: al terminar, el foco
  // vuelve a los tres puntos con los que se abrió.
  const button = useRef<HTMLButtonElement>(null);
  const focusButton = (event: Event) => {
    if (!button.current?.isConnected) return;
    event.preventDefault();
    button.current.focus();
  };

  // El cambio ya se ve en cuanto se confirma (la mutación es optimista); si el servidor lo rechaza,
  // vuelve atrás y se avisa.
  const rename = async (name: string) => {
    close();
    if (name === deck.name || working.current) return;
    working.current = true;
    try {
      await updateDeck.mutateAsync({ id: deck.id, data: { name } });
    } catch (error) {
      toast.error(errorMessage(error, 'No se ha podido cambiar el nombre.'));
    } finally {
      working.current = false;
    }
  };
  const remove = async () => {
    if (working.current) return;
    working.current = true;
    close();
    onDelete?.();
    try {
      await deleteDeck.mutateAsync(deck.id);
      toast.success('Mazo eliminado');
    } catch (error) {
      toast.error(errorMessage(error, 'No se ha podido eliminar el mazo.'));
    } finally {
      working.current = false;
    }
  };

  const download = async () => {
    close();
    if (working.current) return;
    working.current = true;
    const notice = toast.loading('Preparando el archivo…');
    try {
      const { exportDeck } = await import('../services/deckExport');
      const count = await exportDeck(deck);
      toast.success(`${cardsText(count)} en un CSV, sin fotos ni formato`, { id: notice });
    } catch (error) {
      toast.error(errorMessage(error, 'No se ha podido descargar el mazo.'), { id: notice });
    } finally {
      working.current = false;
    }
  };

  return (
    <>
      <Button
        ref={button}
        variant="ghost"
        size="icon"
        className="deck-menu-btn"
        aria-label={`Opciones del mazo ${deck.name}`}
        onClick={() => setOpen('menu')}
      >
        <MoreVertical size={20} aria-hidden="true" />
      </Button>
      <BottomSheet isOpen={open === 'menu'} onClose={close} title={deck.name} anchor={button}>
        <div className="bottom-sheet-grid">
          {!inDeck && (
            <Link className="bottom-sheet-item" to={`/hub/${deck.id}`} onClick={close}>
              <GraduationCap className="bottom-sheet-item-icon" aria-hidden="true" />
              <span>Modos de estudio</span>
            </Link>
          )}
          <Link className="bottom-sheet-item" to={`/add/${deck.id}`} onClick={close}>
            <Plus className="bottom-sheet-item-icon" aria-hidden="true" />
            <span>Añadir tarjeta</span>
          </Link>
          <Link className="bottom-sheet-item" to={`/browser?deck=${deck.id}`} onClick={close}>
            <Search className="bottom-sheet-item-icon" aria-hidden="true" />
            <span>Ver tarjetas</span>
          </Link>
          <button type="button" className="bottom-sheet-item" onClick={() => setOpen('rename')}>
            <Pencil className="bottom-sheet-item-icon" aria-hidden="true" />
            <span>Cambiar nombre</span>
          </button>
          <button type="button" className="bottom-sheet-item" onClick={() => setOpen('limit')}>
            <CalendarPlus className="bottom-sheet-item-icon" aria-hidden="true" />
            <span>Nuevas por día</span>
            <span className="bottom-sheet-item-value">{limitText(deck.newPerDay)}</span>
          </button>
          {languages.length > 0 && (
            <button type="button" className="bottom-sheet-item" onClick={() => setOpen('voices')}>
              <Volume2 className="bottom-sheet-item-icon" aria-hidden="true" />
              <span>Escuchar las tarjetas</span>
            </button>
          )}
          <button type="button" className="bottom-sheet-item" onClick={() => void download()}>
            <Download className="bottom-sheet-item-icon" aria-hidden="true" />
            <span>Descargar tarjetas</span>
          </button>
          <button
            type="button"
            className="bottom-sheet-item is-danger"
            onClick={() => setOpen('delete')}
          >
            <Trash2 className="bottom-sheet-item-icon" aria-hidden="true" />
            <span>Eliminar mazo</span>
          </button>
        </div>
      </BottomSheet>

      <DeckNameDialog
        open={open === 'rename'}
        title="Cambiar nombre"
        action="Guardar"
        initialName={deck.name}
        onClose={close}
        onConfirm={(name) => void rename(name)}
        onCloseAutoFocus={focusButton}
      />

      <NewPerDayDialog
        deck={deck}
        open={open === 'limit'}
        onClose={close}
        onCloseAutoFocus={focusButton}
      />

      <DeckVoicesDialog
        deck={deck}
        languages={languages}
        open={open === 'voices'}
        onClose={close}
        onCloseAutoFocus={focusButton}
      />

      <Dialog open={open === 'delete'} onOpenChange={(next) => !next && close()}>
        <DialogContent onCloseAutoFocus={focusButton}>
          <DialogHeader>
            <DialogTitle>Eliminar mazo</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">
            Se borrarán «{deck.name}» y todas sus tarjetas. No se puede deshacer.
          </p>
          <DialogFooter className="mt-4 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={close}>
              Cancelar
            </Button>
            <Button variant="destructive" className="flex-1" onClick={() => void remove()}>
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
