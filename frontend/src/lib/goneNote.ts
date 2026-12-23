import { isAxiosError } from 'axios';

/** Se borró en otro dispositivo o pestaña con esta pantalla abierta. */
export const isGone = (error: unknown) => isAxiosError(error) && error.response?.status === 404;
export const GONE_NOTE = 'Esa tarjeta ya no existe: se ha borrado en otro sitio.';
