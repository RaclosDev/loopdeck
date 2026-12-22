import { readFileSync } from 'node:fs';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NotFoundPage from '../pages/NotFoundPage';
import ScreenChange from '../components/ScreenChange';
import PrivacyPage from '../pages/PrivacyPage';
import TermsPage from '../pages/TermsPage';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ token: null, login: vi.fn() }) }));

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ScreenChange />
      <Routes>
        <Route path="/privacidad" element={<PrivacyPage />} />
        <Route path="/condiciones" element={<TermsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </MemoryRouter>,
  );
const canonical = () => document.querySelector('link[rel="canonical"]')?.getAttribute('href');
const description = () =>
  document.querySelector('meta[name="description"]')?.getAttribute('content');
const robots = () => document.querySelector('meta[name="robots"]')?.getAttribute('content');

beforeEach(() => {
  document.title = 'LoopDeck';
  document.head.innerHTML +=
    '<meta name="description" content="Portada"><link rel="canonical" href="https://loopdeck.raclos.es/">';
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
  return () => (document.head.innerHTML = '');
});

describe('public pages', () => {
  it('declare their own title, description and address, and leave none behind', () => {
    const { unmount } = open('/privacidad');
    expect(document.title).toBe('Política de privacidad · LoopDeck');
    expect(canonical()).toBe('https://loopdeck.raclos.es/privacidad');
    expect(description()).toContain('datos');
    unmount();
    expect([canonical(), description()]).toEqual(['https://loopdeck.raclos.es/', 'Portada']);
    open('/condiciones');
    expect(document.title).toBe('Condiciones de uso · LoopDeck');
    expect(canonical()).toBe('https://loopdeck.raclos.es/condiciones');
  });

  it('go to the section of the address', () => {
    open('/privacidad#borrar-cuenta');
    const [target] = vi.mocked(Element.prototype.scrollIntoView).mock.contexts;
    expect((target as Element).id).toBe('borrar-cuenta');
  });

  it('say when an address does not exist, without being indexed', () => {
    const { unmount } = open('/no-existe');
    expect(document.title).toBe('Página no encontrada · LoopDeck');
    expect(canonical()).toBeUndefined();
    expect(screen.getByRole('heading', { name: 'Página no encontrada' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ir al inicio' }).getAttribute('href')).toBe('/');
    expect(robots()).toBe('noindex');
    unmount();
    expect([canonical(), robots()]).toEqual(['https://loopdeck.raclos.es/', undefined]);
  });
});

describe('index.html', () => {
  it('keeps the tags the server rewrites for the legal pages', () => {
    // WebConfig.java los cambia por sustitución de texto: con otro formato se quedarían los de la portada.
    const html = readFileSync('index.html', 'utf8');
    for (const tag of [
      /<link rel="canonical" href="https:\/\/[^/"]+\/"/,
      /<meta property="og:url" content="https:\/\/[^/"]+\/"/,
      /<meta property="og:title" content="[^"]*"/,
      /<title>[^<]*<\/title>/,
    ])
      expect(html).toMatch(tag);
  });
});

describe('web manifest', () => {
  it('keeps the identity of the apps already installed', () => {
    // Sin `id`, el navegador usaba `start_url`: otro valor sería otra app para quien ya la tiene.
    const manifest = JSON.parse(readFileSync('public/manifest.json', 'utf8'));
    expect(manifest.id).toBe('/?v=3');
    // La app instalada puede girar: el repaso cabe entero en horizontal.
    expect(manifest.orientation).toBeUndefined();
  });
});
