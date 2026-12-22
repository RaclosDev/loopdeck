import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import AndroidUpdatePrompt from './AndroidUpdatePrompt';

vi.mock('../services/androidApp', () => ({
  androidAppOutdated: () => true,
  openAndroidStoreListing: vi.fn(),
}));

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

it('once dismissed, does not come back until the next day', () => {
  vi.useFakeTimers();
  const visible = () => {
    cleanup();
    render(<AndroidUpdatePrompt />);
    return screen.queryByRole('region') !== null;
  };
  expect(visible()).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }));
  expect(screen.queryByRole('region')).toBeNull();
  vi.advanceTimersByTime(23 * 3_600_000);
  expect(visible()).toBe(false);
  vi.advanceTimersByTime(2 * 3_600_000);
  expect(visible()).toBe(true);
});
