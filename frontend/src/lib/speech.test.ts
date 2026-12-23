import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NO_VOICES, deckVoices, saveDeckVoices, speak, spokenLanguages } from './speech';
import { spokenText } from './spokenText';

const voice = (lang: string, localService = true, isDefault = false) => ({
  lang,
  localService,
  default: isDefault,
});
const synth = { getVoices: vi.fn(), speak: vi.fn(), cancel: vi.fn() };
class Utterance {
  voice?: object;
  lang = '';
  onend?: () => void;
  onerror?: () => void;
  text: string;
  constructor(text: string) {
    this.text = text;
  }
}
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
});
afterEach(() => vi.unstubAllGlobals());

it('only offers and uses the voices installed on the device', () => {
  synth.getVoices.mockReturnValue([voice('es_ES'), voice('fr-FR', false), voice('en-GB')]);
  expect(spokenLanguages()).toBe('en-GB,es-ES');
  const end = vi.fn();
  speak('bonjour', 'fr-FR', end);
  expect(synth.speak).not.toHaveBeenCalled();
  expect(end).toHaveBeenCalledOnce();
});

it('cuts the previous reading and prefers the usual voice of the device', () => {
  const usual = voice('es-ES', true, true);
  synth.getVoices.mockReturnValue([voice('es-ES'), usual]);
  const end = vi.fn();
  speak('hola', 'es-ES', end);
  expect(synth.cancel).toHaveBeenCalledBefore(synth.speak);
  const said = synth.speak.mock.calls[0][0] as Utterance;
  expect(said).toMatchObject({ text: 'hola', lang: 'es-ES', voice: usual });
  said.onerror?.();
  expect(end).toHaveBeenCalledOnce();
});

it('reads what is seen, without marks nor the answer of the gap', () => {
  expect(spokenText('<p>Uno &amp; <b>dos</b></p><p>tres</p><img src="/x.png">')).toBe(
    'Uno & dos tres',
  );
  expect(spokenText('París es <span class="cloze">[…]</span> de Francia')).toBe(
    'París es … de Francia',
  );
  expect(spokenText('Es la <span class="cloze">[ciudad]</span>')).toBe('Es la ciudad');
  expect(spokenText('<img src="/x.png">')).toBe('');
});

it('remembers the languages of each deck, and nothing of the ones without voice', () => {
  expect(deckVoices('a')).toEqual(NO_VOICES);
  saveDeckVoices('a', { front: 'en-GB', back: '' });
  saveDeckVoices('b', { front: '', back: 'es-ES' });
  expect(deckVoices('a')).toEqual({ front: 'en-GB', back: '' });
  saveDeckVoices('a', NO_VOICES);
  expect(localStorage.getItem('loopdeck_deck_voices')).toBe('{"b":{"front":"","back":"es-ES"}}');
  localStorage.setItem('loopdeck_deck_voices', '{roto');
  expect(deckVoices('b')).toEqual(NO_VOICES);
});

it('understands how Android writes the languages and leaves out the ones that are not', () => {
  synth.getVoices.mockReturnValue(
    ['zh_CN_#Hans', 'sr_RS_#Latn', 'es_ES', '', '??', 'voz de prueba'].map((lang) => voice(lang)),
  );
  expect(spokenLanguages()).toBe('es-ES,sr-RS,zh-CN');
  speak('你好', 'zh-CN', vi.fn());
  expect(synth.speak).toHaveBeenCalledOnce();
});
