import { useEffect, useSyncExternalStore } from 'react';

/**
 * Tarjetas en aprendizaje respondidas en este dispositivo que vuelven dentro de un rato. Los recuentos del
 * servidor solo traen las que ya han vencido: sin esto, tras fallar la última la app diría que no queda
 * nada. Vive en memoria; al recargar, la tarjeta se cuenta cuando vence.
 */
export interface ReturningCard {
  account: string | undefined;
  deckId: string;
  due: number;
}

let cards: ReadonlyMap<string, ReturningCard> = new Map();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Apunta cuándo vuelve una tarjeta; `null` la olvida (se ha repasado, deshecho o ya no vuelve hoy). */
export function setReturningCard(cardId: string, card: ReturningCard | null) {
  if (!card && !cards.has(cardId)) return;
  const next = new Map(cards);
  if (card) next.set(cardId, card);
  else next.delete(cardId);
  cards = next;
  listeners.forEach((listener) => listener());
}

/** Las que aún no han vencido de esta cuenta, de la primera a la última en volver. */
export function useReturningCards(account: string | undefined, onDue: () => void): ReturningCard[] {
  const all = useSyncExternalStore(subscribe, () => cards);
  const waiting = [...all.values()]
    .filter((card) => card.account === account && card.due > Date.now())
    .sort((a, b) => a.due - b.due);
  const next = waiting[0]?.due;
  useEffect(() => {
    if (next === undefined) return;
    const timer = setTimeout(onDue, next - Date.now() + 500);
    return () => clearTimeout(timer);
  }, [next, onDue]);
  return waiting;
}

const HOUR = new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit' });

/** «1 tarjeta vuelve a las 14:32». La hora, y no «en 1 min», para que no se quede antigua en pantalla. */
export function returningText(count: number, due: number): string {
  // Se redondea hacia arriba: a la hora que se dice, la tarjeta ya está.
  const at = HOUR.format(Math.ceil(due / 60_000) * 60_000);
  return count === 1
    ? `1 tarjeta vuelve a las ${at}.`
    : `${count} tarjetas vuelven a partir de las ${at}.`;
}
