import type { QueryClient } from '@tanstack/react-query';

/** `quiet`: solo se marcan como antiguos, y se piden al volver a una pantalla que los enseñe. */
export async function invalidateStudyData(
  client: QueryClient,
  deckId?: string,
  { quiet = false } = {},
) {
  const refetchType = quiet ? 'none' : 'active';
  await Promise.all([
    client.cancelQueries({ queryKey: ['studyBatch', ...(deckId ? [deckId] : [])] }),
    client.cancelQueries({ queryKey: ['studyPreparation'] }),
  ]);
  return Promise.all([
    client.invalidateQueries({ queryKey: ['deckStats'], refetchType }),
    client.invalidateQueries({
      queryKey: ['studyPreview', ...(deckId ? [deckId] : [])],
      refetchType,
    }),
    client.invalidateQueries({
      queryKey: ['studyBatch', ...(deckId ? [deckId] : [])],
      refetchType,
    }),
    client.invalidateQueries({ queryKey: ['deckNotes', ...(deckId ? [deckId] : [])], refetchType }),
    // Sin mazo: Explorar también enseña las tarjetas de todos juntos.
    client.invalidateQueries({ queryKey: ['noteTags'], refetchType }),
    client.invalidateQueries({ queryKey: ['notePage'], refetchType }),
    client.invalidateQueries({ queryKey: ['activity'], refetchType }),
  ]);
}
