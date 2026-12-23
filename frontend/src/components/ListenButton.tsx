import { useCallback, useEffect, useRef, useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import { useSpokenLanguages } from '../hooks/useSpokenLanguages';
import { deckVoices, speak, stopSpeaking } from '../lib/speech';
import { spokenText } from '../lib/spokenText';

/** Lee en voz alta la cara que se ve, si el mazo tiene un idioma para ella. También con la tecla R. */
export default function ListenButton({
  deckId,
  html,
  side,
  face,
}: {
  deckId: string | undefined;
  /** Solo lo que está a la vista: la otra cara daría la respuesta. */
  html: string;
  side: 'front' | 'back';
  /** Qué cara de qué tarjeta es: dos con el mismo texto también son distintas. */
  face: string;
}) {
  const languages = useSpokenLanguages();
  const [voices] = useState(() => deckVoices(deckId));
  const [speaking, setSpeaking] = useState(false);
  const language = voices[side];
  const text = language && languages.includes(language) ? spokenText(html) : '';
  /** La lectura en curso: el aviso de que ha terminado una anterior no cuenta. */
  const turn = useRef(0);

  const toggle = useCallback(() => {
    const mine = ++turn.current;
    if (speaking) {
      setSpeaking(false);
      return stopSpeaking();
    }
    setSpeaking(true);
    speak(text, language, () => turn.current === mine && setSpeaking(false));
  }, [speaking, text, language]);

  // Al girar, pasar de tarjeta o salir se calla.
  useEffect(
    () => () => {
      turn.current++;
      setSpeaking(false);
      stopSpeaking();
    },
    [text, face],
  );

  useEffect(() => {
    if (!text) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'r' || event.repeat || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]'))
        return;
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [text, toggle]);

  if (!text) return null;
  return (
    <button
      type="button"
      className="btn-quiet listen-button"
      aria-label={speaking ? 'Dejar de escuchar' : 'Escuchar la tarjeta'}
      title={speaking ? 'Dejar de escuchar (R)' : 'Escuchar (R)'}
      onClick={toggle}
    >
      {speaking ? (
        <Square size={14} fill="currentColor" aria-hidden="true" />
      ) : (
        <Volume2 size={18} aria-hidden="true" />
      )}
    </button>
  );
}
