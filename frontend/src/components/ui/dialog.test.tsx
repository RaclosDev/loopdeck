import { useState } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Dialog, DialogContent, DialogTitle } from './dialog';

function Example({ busy }: { busy: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Borrar</DialogTitle>
      </DialogContent>
    </Dialog>
  );
}
const opened = () => waitFor(() => expect(window.history.state).toMatchObject({ layer: 1 }));

it('closes with the back gesture, unless it is busy', async () => {
  const { rerender } = render(<Example busy />);
  await opened();
  const wentBack = new Promise((resolve) =>
    window.addEventListener('popstate', resolve, { once: true }),
  );
  act(() => window.history.back());
  await wentBack;
  await opened(); // Sigue abierto y recupera su entrada.
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  rerender(<Example busy={false} />);
  act(() => window.history.back());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
