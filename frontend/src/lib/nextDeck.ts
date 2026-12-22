import type { Deck, DeckStats } from '../types';
import { pendingCards } from '../components/StudyCounts';

/** El mazo con más tarjetas pendientes, sin contar `except`: por él empieza o sigue el repaso. */
export function nextDeckToReview(decks: Deck[], stats: Record<string, DeckStats>, except?: string) {
  const pending = (deck: Deck) => (stats[deck.id] ? pendingCards(stats[deck.id]) : 0);
  return decks
    .filter((deck) => deck.id !== except && pending(deck) > 0)
    .sort((a, b) => pending(b) - pending(a))[0];
}
