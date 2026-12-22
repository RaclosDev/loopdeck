import type { QueryClient } from '@tanstack/react-query';

export async function invalidateStudyData(client: QueryClient, deckId?: string) {
  await Promise.all([
    client.cancelQueries({ queryKey: ['studyBatch', ...(deckId ? [deckId] : [])] }),
    client.cancelQueries({ queryKey: ['studyPreparation'] }),
  ]);
  return Promise.all([
    client.invalidateQueries({ queryKey: ['deckStats'] }),
    client.invalidateQueries({ queryKey: ['studyPreview', ...(deckId ? [deckId] : [])] }),
    client.invalidateQueries({ queryKey: ['studyBatch', ...(deckId ? [deckId] : [])] }),
    client.invalidateQueries({ queryKey: ['deckNotes', ...(deckId ? [deckId] : [])] }),
    // Sin mazo: Explorar también enseña las tarjetas de todos juntos.
    client.invalidateQueries({ queryKey: ['noteTags'] }),
    client.invalidateQueries({ queryKey: ['notePage'] }),
    client.invalidateQueries({ queryKey: ['activity'] }),
  ]);
}
