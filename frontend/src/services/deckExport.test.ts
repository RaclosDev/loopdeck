import { beforeEach, expect, it, vi } from 'vitest';
import { downloadFile } from '../lib/downloadFile';
import { notesApi } from './api';
import { exportDeck } from './deckExport';

vi.mock('./api', () => ({ notesApi: { getStudyChunk: vi.fn() } }));
vi.mock('../lib/downloadFile', () => ({ downloadFile: vi.fn() }));
beforeEach(() => vi.resetAllMocks());

const note = (id: string) => ({
  id,
  noteType: 'basic',
  fieldsJson: JSON.stringify({ front: id, back: 'b' }),
  tags: '',
});
const deck = { id: 'd', name: 'Vocabulario: 1/2' } as never;

it('puts every part of the deck in one file with a valid name', async () => {
  vi.mocked(notesApi.getStudyChunk)
    .mockResolvedValueOnce({ notes: [note('uno')], total: 2, next: 1 } as never)
    .mockResolvedValueOnce({ notes: [note('dos')], total: 2, next: null } as never);
  expect(await exportDeck(deck)).toBe(2);
  const [file, name] = vi.mocked(downloadFile).mock.calls[0];
  expect(name).toBe('Vocabulario  1 2.csv');
  expect(file.size).toBeGreaterThan(40);
});

it('downloads nothing when a part fails or is missing', async () => {
  vi.mocked(notesApi.getStudyChunk)
    .mockResolvedValueOnce({ notes: [note('uno')], total: 2, next: 1 } as never)
    .mockRejectedValueOnce(new Error('red'));
  await expect(exportDeck(deck)).rejects.toThrow();
  vi.mocked(notesApi.getStudyChunk).mockResolvedValue({
    notes: [note('uno')],
    total: 2,
    next: null,
  } as never);
  await expect(exportDeck(deck)).rejects.toThrow();
  expect(downloadFile).not.toHaveBeenCalled();
});
