import { render, waitFor } from '@testing-library/react';
import * as docx from 'docx-preview';
import { expect, it, vi } from 'vitest';
import DocxViewerModal from './DocxViewerModal';

vi.mock('../services/api', () => ({
  decksApi: { downloadDocument: vi.fn().mockResolvedValue(new Blob()) },
}));
vi.mock('docx-preview', () => ({
  renderAsync: vi.fn(async (_blob: Blob, container: HTMLElement) => {
    container.innerHTML = [
      'https://x.test',
      'mailto:a@x.test',
      '#nota',
      'javascript:x()',
      'data:text/html,x',
    ]
      .map((href) => `<a href="${href}">enlace</a>`)
      .join('');
  }),
}));

it('leaves no link that runs code, nor the HTML embedded in the document', async () => {
  render(<DocxViewerModal isOpen onClose={() => undefined} deckId="deck" />);
  await waitFor(() => expect(document.querySelectorAll('.docx-modal-content a')).toHaveLength(5));
  await waitFor(() =>
    expect([...document.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      'https://x.test',
      'mailto:a@x.test',
      '#nota',
      null,
      null,
    ]),
  );
  expect(vi.mocked(docx.renderAsync).mock.calls[0][3]).toMatchObject({ renderAltChunks: false });
});
