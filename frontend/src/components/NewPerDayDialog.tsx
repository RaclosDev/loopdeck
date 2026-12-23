import { Check } from 'lucide-react';
import toast from 'react-hot-toast';
import { useLimitNewCards } from '../hooks/useDecks';
import { errorMessage } from '../lib/errorMessage';
import type { Deck } from '../types';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './ui/dialog';

const LIMITS = [null, 10, 20, 50];
export const limitText = (limit: number | null | undefined) =>
  limit ? limit.toLocaleString('es-ES') : 'Sin límite';

/** Cuántas tarjetas nuevas salen al día en un mazo. Se guarda al tocar una. */
export default function NewPerDayDialog({
  deck,
  open,
  onClose,
  onCloseAutoFocus,
}: {
  deck: Deck;
  open: boolean;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const limitNewCards = useLimitNewCards();
  const current = deck.newPerDay ?? null;
  const choose = async (limit: number | null) => {
    onClose();
    if (limit === current) return;
    try {
      await limitNewCards.mutateAsync({ id: deck.id, limit });
    } catch (error) {
      toast.error(errorMessage(error, 'No se ha podido cambiar el límite.'));
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Nuevas por día</DialogTitle>
          <DialogDescription>
            Las demás esperan a los días siguientes. Las que ya toca repasar salen siempre.
          </DialogDescription>
        </DialogHeader>
        <ul className="paper-sheet row-list new-per-day">
          {[...new Set([...LIMITS, current])].map((limit) => (
            <li key={limit}>
              <button
                type="button"
                className="row-item"
                aria-current={limit === current}
                onClick={() => void choose(limit)}
              >
                <span>{limitText(limit)}</span>
                {limit === current && <Check size={18} aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
