import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as docx from 'docx-preview';
import { expect, it, vi } from 'vitest';
import { decksApi } from '../services/api';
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

const props = {
  deckId: 'deck',
  version: 0,
  busy: false,
  onClose: vi.fn(),
  onReplace: vi.fn(),
  onRemove: vi.fn(),
};

it('leaves no link that runs code, nor the HTML embedded in the document', async () => {
  render(<DocxViewerModal {...props} />);
  await waitFor(() => expect(document.querySelectorAll('.docx-page a')).toHaveLength(5));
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

it('loads the file again when it is replaced, and asks before removing it', async () => {
  const { rerender } = render(<DocxViewerModal {...props} />);
  await waitFor(() => expect(document.querySelectorAll('.docx-page a')).toHaveLength(5));
  const loads = vi.mocked(decksApi.downloadDocument).mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }));
  expect(props.onReplace).toHaveBeenCalledOnce();
  rerender(<DocxViewerModal {...props} version={1} />);
  await waitFor(() => expect(decksApi.downloadDocument).toHaveBeenCalledTimes(loads + 1));
  await waitFor(() => expect(document.querySelectorAll('.docx-page a')).toHaveLength(5));

  fireEvent.click(screen.getByRole('button', { name: 'Quitar los apuntes' }));
  expect(props.onRemove).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: 'Quitar' }));
  expect(props.onRemove).toHaveBeenCalledOnce();
});
