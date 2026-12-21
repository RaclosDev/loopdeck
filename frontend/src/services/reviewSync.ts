import { studyApi } from './api';
import { replayReviews, storedReviews, type ReplayResult } from '../lib/reviewOutbox';

/** Envía los repasos guardados en el dispositivo de esta cuenta. No falla: dice qué ha pasado. */
export const sendPendingReviews = (account: string): Promise<ReplayResult> =>
  replayReviews(account, (review) => studyApi.reviewCard(review.cardId, review.body));

/**
 * Antes de borrar lo local o cerrar la sesión: intenta enviar los repasos pendientes y devuelve
 * cuántos quedan sin enviar. No espera más de `waitMs`: sin red no se puede dejar al usuario colgado.
 */
export async function flushPendingReviews(account: string, waitMs = 5_000): Promise<number> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, waitMs);
  });
  await Promise.race([sendPendingReviews(account), limit]);
  clearTimeout(timer);
  return (await storedReviews(account)).length;
}
