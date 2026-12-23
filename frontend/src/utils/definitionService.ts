/**
 * LoopDeck - Definition Lookup Service
 * Uses Google Gemini AI via Backend with fallback to Wikipedia API.
 */

import { aiApi } from '../services/api';
import { DEMO } from '../demo/mode';
import { maskTerm } from './termGuard';

/**
 * Fetch a short definition for a word.
 * @param {string} word - The word to look up
 * @returns {Promise<{definition: string, language: string} | null>} `null` si no hay ninguna
 * @throws el fallo de la IA o de la red, si por eso no se ha podido buscar
 */
export async function lookupDefinition(word: string) {
  if (!word || !word.trim()) return null;
  const clean = word.trim().toLowerCase();

  let resultDefinition = null;
  let failure: unknown = null;

  try {
    const data = DEMO ? null : await aiApi.definition(clean);
    if (data && data.definition && !data.definition.startsWith('Error:')) {
      resultDefinition = data.definition;
    }
  } catch (error) {
    failure = error;
    console.warn('Backend AI no disponible, usando Wikipedia como plan B...');
  }

  if (!resultDefinition) {
    try {
      const url = `https://es.wikipedia.org/w/api.php?action=query&prop=extracts&exsentences=1&exlimit=1&redirects=1&titles=${encodeURIComponent(clean)}&explaintext=1&formatversion=2&format=json&origin=*`;
      // Wikipedia contesta en décimas de segundo; si no, se deja de esperar.
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) failure ??= new Error(`Wikipedia: ${res.status}`);
      else {
        const data = await res.json();
        const pages = data.query?.pages || [];
        if (pages.length > 0 && !pages[0].missing && pages[0].extract) {
          resultDefinition = maskTerm(pages[0].extract, clean);
          if (resultDefinition.length > 150) {
            resultDefinition = resultDefinition.substring(0, 147) + '...';
          }
        }
      }
    } catch (error) {
      failure ??= error;
      console.error('Error fetching Wikipedia definition:', error);
    }
  }

  if (!resultDefinition) {
    if (failure) throw failure;
    return null;
  }

  return {
    definition: resultDefinition,
    language: 'es',
  };
}
