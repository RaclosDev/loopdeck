/** Idioma en que se lee cada cara de un mazo; vacío, no se lee. */
export type DeckVoices = { front: string; back: string };
export const NO_VOICES: DeckVoices = { front: '', back: '' };

const KEY = 'loopdeck_deck_voices';
const synth = () => (typeof speechSynthesis === 'undefined' ? null : speechSynthesis);

/** Android escribe `es_ES` o `zh_CN_#Hans`. Vacío si ni así es un idioma: con uno no válido, `Intl` falla. */
function tag(voice: SpeechSynthesisVoice): string {
  try {
    const written = voice.lang.replace(/_/g, '-').replace(/-?#.*$/, '');
    return new Intl.Locale(written).baseName;
  } catch {
    return '';
  }
}

/** Solo las voces instaladas en el dispositivo: las demás mandarían el texto de la tarjeta a otra empresa. */
const localVoices = () =>
  (synth()?.getVoices() ?? []).filter((voice) => voice.localService && tag(voice));

/** Los idiomas que este dispositivo sabe leer, separados por comas: un texto se compara sin guardar copias. */
export const spokenLanguages = () => [...new Set(localVoices().map(tag))].sort().join(',');

/** Las voces llegan después que la página. */
export function onVoicesChange(listener: () => void) {
  const target = synth();
  target?.addEventListener?.('voiceschanged', listener);
  return () => target?.removeEventListener?.('voiceschanged', listener);
}

function savedVoices(): Record<string, DeckVoices> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return saved && typeof saved === 'object' ? (saved as Record<string, DeckVoices>) : {};
  } catch {
    return {};
  }
}
export const deckVoices = (deckId: string | undefined): DeckVoices => ({
  ...NO_VOICES,
  ...(deckId ? savedVoices()[deckId] : undefined),
});
export function saveDeckVoices(deckId: string, voices: DeckVoices) {
  const all = savedVoices();
  if (voices.front || voices.back) all[deckId] = voices;
  else delete all[deckId];
  localStorage.setItem(KEY, JSON.stringify(all));
}

export const stopSpeaking = () => synth()?.cancel();

/** Lee `text` y avisa al terminar, también si no se ha podido. */
export function speak(text: string, language: string, onEnd: () => void) {
  const target = synth();
  const voices = localVoices().filter((voice) => tag(voice) === language);
  const voice = voices.find((candidate) => candidate.default) ?? voices[0];
  if (!target || !voice) return onEnd();
  target.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = language;
  utterance.onend = onEnd;
  utterance.onerror = onEnd;
  target.speak(utterance);
}
