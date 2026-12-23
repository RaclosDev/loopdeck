import type { DeckStats } from '../types';

/** «1 tarjeta», «1.200 tarjetas». */
export const cardsText = (count: number) =>
  `${count.toLocaleString('es-ES')} ${count === 1 ? 'tarjeta' : 'tarjetas'}`;

/**
 * Lo pendiente de un mazo. Con reversa puede haber más repasos que tarjetas: «Repasar 24 tarjetas» al lado
 * de «12 tarjetas» parecería un error.
 */
export const reviewText = (pending: number, stats: DeckStats) =>
  pending > deckSize(stats)
    ? `Hacer ${pending.toLocaleString('es-ES')} repasos`
    : `Repasar ${cardsText(pending)}`;

/** «Repetir las 3 falladas»: otra vuelta de un test solo con ellas. */
export const missedText = (count: number) =>
  count === 1 ? 'Repetir la fallada' : `Repetir las ${count.toLocaleString('es-ES')} falladas`;

/**
 * Cuántas tarjetas tiene un mazo, tal como se escribieron y se ven en «Tarjetas». Una con reversa se
 * repasa por las dos caras, pero sigue siendo una.
 */
export const deckSize = (stats: DeckStats): number => stats.noteCount ?? stats.totalCount;
