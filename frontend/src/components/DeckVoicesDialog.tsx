import { useState } from 'react';
import type { Deck } from '../types';
import { deckVoices, saveDeckVoices, type DeckVoices } from '../lib/speech';
import { SelectMenu } from './ui/select-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';

const names = new Intl.DisplayNames('es', { type: 'language' });
const languageName = (language: string) => {
  let name: string | undefined;
  try {
    name = names.of(language);
  } catch {
    // Un código que el navegador admite como idioma pero no sabe nombrar.
  }
  name ??= language;
  return name.charAt(0).toLocaleUpperCase('es') + name.slice(1);
};
const SIDES = [
  ['front', 'Frente'],
  ['back', 'Dorso'],
] as const;

/** En qué idioma se lee cada cara de un mazo. Se guarda al elegir, en este dispositivo, que es quien tiene las voces. */
export default function DeckVoicesDialog({
  deck,
  languages,
  open,
  onClose,
  onCloseAutoFocus,
}: {
  deck: Deck;
  languages: string[];
  open: boolean;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const [voices, setVoices] = useState(() => deckVoices(deck.id));
  const choose = (side: keyof DeckVoices, language: string) => {
    const next = { ...voices, [side]: language };
    setVoices(next);
    saveDeckVoices(deck.id, next);
  };
  const sorted = (open ? languages : [])
    .map((value) => ({ value, label: languageName(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>Escuchar las tarjetas</DialogTitle>
          <DialogDescription>
            Al repasar, un botón leerá la cara que tengas delante con las voces de este dispositivo.
          </DialogDescription>
        </DialogHeader>
        <div className="deck-voices">
          {SIDES.map(([side, label]) => (
            <div key={side} className="deck-voices__side">
              <label htmlFor={`voice-${side}`}>{label}</label>
              <SelectMenu
                id={`voice-${side}`}
                aria-label={label}
                value={voices[side]}
                onChange={(language) => choose(side, language)}
                options={[
                  { value: '', label: 'Sin voz' },
                  // Elegido antes y ya no instalado: se enseña para que se pueda cambiar.
                  ...(voices[side] && !languages.includes(voices[side])
                    ? [
                        {
                          value: voices[side],
                          label: `${languageName(voices[side])} (no disponible)`,
                        },
                      ]
                    : []),
                  ...sorted,
                ]}
              />
            </div>
          ))}
        </div>
        <DialogFooter>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Listo
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
