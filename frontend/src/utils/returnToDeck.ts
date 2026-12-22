import { useCallback } from 'react';
import { useReturnTo } from '../hooks/useReturnTo';

/** Salir de un modo de estudio a la pantalla del mazo, retrocediendo solo si se venía de ella. */
export function useReturnToDeck(deckId?: string) {
  const returnTo = useReturnTo();
  return useCallback(() => returnTo(`/hub/${deckId}`), [returnTo, deckId]);
}
