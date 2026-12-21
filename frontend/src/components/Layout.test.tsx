import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Layout from './Layout';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u', name: 'Ana' }, logout: vi.fn() }),
}));
vi.mock('./StudyPreparation', () => ({ default: () => null }));
vi.mock('../services/api', () => ({ accountApi: {} }));

function open(path = '/') {
  const router = createMemoryRouter(
    [{ path: '/', element: <Layout />, children: [{ path: '*', element: <p>Contenido</p> }] }],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return (to: string | number) =>
    act(async () => {
      await (typeof to === 'number' ? router.navigate(to) : router.navigate(to));
    });
}
const scrollBy = (y: number) => {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true, writable: true });
  fireEvent.scroll(window);
};

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as never;
  window.scrollTo = vi.fn((options: ScrollToOptions) => {
    Object.defineProperty(window, 'scrollY', {
      value: options.top,
      configurable: true,
      writable: true,
    });
  }) as never;
});

describe('scroll position', () => {
  it('comes back to where the decks were, by going back or through a link', async () => {
    const go = open();
    scrollBy(640);
    await go('/hub/x');
    expect(window.scrollY).toBe(0);
    await go(-1);
    expect(window.scrollY).toBe(640);
    await go('/stats');
    await go('/');
    expect(window.scrollY).toBe(640);
  });

  it('starts other screens at the top, unless going back to them', async () => {
    const go = open('/stats');
    scrollBy(300);
    await go('/settings');
    await go('/stats');
    expect(window.scrollY).toBe(0);
    await go(-2);
    expect(window.scrollY).toBe(300);
  });
});

describe('account menu', () => {
  it('opens on its first option, moves with the arrows and returns the focus', () => {
    open();
    const avatar = screen.getByRole('button', { name: 'Cuenta y ajustes' });
    fireEvent.click(avatar);
    const items = screen.getAllByRole('menuitem');
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(items[0], { key: 'ArrowUp' });
    expect(items.at(-1)).toHaveFocus();
    fireEvent.keyDown(items.at(-1)!, { key: 'Home' });
    expect(items[0]).toHaveFocus();
    fireEvent.keyDown(items[0], { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(avatar).toHaveFocus();
  });

  it('closes with the back gesture, without leaving the screen', async () => {
    window.history.replaceState({ idx: 0 }, '', '/');
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Cuenta y ajustes' }));
    await waitFor(() => expect(window.history.state).toMatchObject({ layer: 1 }));
    act(() => window.history.back());
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(window.location.pathname).toBe('/');
  });
});
