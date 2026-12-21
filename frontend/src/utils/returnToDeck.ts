import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Salir de un modo de estudio a la pantalla del mazo. A los modos se entra desde ella, así que se
 * retrocede en el historial: con una entrada nueva, el gesto de atrás volvería a meter en el modo.
 * Quien abrió la dirección directamente no tiene adónde retroceder y va al mazo.
 */
export function useReturnToDeck(deckId?: string) {
  const navigate = useNavigate();
  return useCallback(() => {
    const index = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (index > 0) void navigate(-1);
    else void navigate(`/hub/${deckId}`, { replace: true });
  }, [navigate, deckId]);
}
