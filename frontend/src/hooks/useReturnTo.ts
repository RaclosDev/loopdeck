import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { cameFrom } from '../lib/routeTrail';

/**
 * Volver de una pantalla de estudio (o de un formulario terminado) a `path`. Si se venía de ahí,
 * retrocede; si no, la sustituye. En los dos casos «atrás» ya no vuelve a abrir la que se deja.
 */
export function useReturnTo() {
  const navigate = useNavigate();
  return useCallback(
    (path: string) => {
      if (cameFrom(path)) navigate(-1);
      else navigate(path, { replace: true });
    },
    [navigate],
  );
}
