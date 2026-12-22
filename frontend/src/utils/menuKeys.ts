import type { KeyboardEvent } from 'react';

/** Flechas, Inicio y Fin entre los elementos de un menú, dando la vuelta en los extremos. */
export function moveMenuFocus(event: KeyboardEvent, items: HTMLElement[]) {
  if (!items.length) return;
  const current = items.indexOf(document.activeElement as HTMLElement);
  let next: number;
  if (event.key === 'ArrowDown') next = current + 1;
  else if (event.key === 'ArrowUp') next = current < 0 ? items.length - 1 : current - 1;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = items.length - 1;
  else return;
  event.preventDefault();
  items[(next + items.length) % items.length].focus();
}
