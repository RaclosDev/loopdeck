import { useEffect, useRef } from 'react';
import useStore from '../store/useStore';
import { sanitizeHtml } from '../lib/utils';
import { isLongCardContent } from '../lib/noteFields';

interface FlashCardProps {
  front: string;
  back: string;
  isFlipped: boolean;
  onFlip: () => void;
  cardState: string;
  /** Tarjeta con mucho texto: ocupa todo el ancho y usa letra de lectura. */
  reading?: boolean;
}

export default function FlashCard({
  front,
  back,
  isFlipped,
  onFlip,
  cardState,
  reading = false,
}: FlashCardProps) {
  const animated = useStore((s) => s.settings.animationsEnabled !== false);
  const frameRef = useRef<HTMLDivElement>(null);
  // Cada tarjeta estrena sus dos caras: si reutilizara las de la anterior, al pasar de tarjeta
  // terminarían de girar con el texto ya cambiado y asomaría la respuesta siguiente.
  const cardKey = `${front}\u0000${back}`;
  const shown = useRef({ cardKey, isFlipped });

  // Al girar o cambiar de tarjeta desaparece el botón que se ha pulsado y el foco se queda en
  // ninguna parte. Se lleva a la cara visible, y así el lector de pantalla la lee. Si el foco sigue
  // en otro control (las flechas del Modo paseo), no se toca.
  useEffect(() => {
    if (shown.current.cardKey === cardKey && shown.current.isFlipped === isFlipped) return;
    shown.current = { cardKey, isFlipped };
    const frame = frameRef.current;
    const active = document.activeElement;
    if (!frame || (active && active !== document.body && !frame.contains(active))) return;
    frame
      .querySelector<HTMLElement>('.flashcard-face[aria-hidden="false"]')
      ?.focus({ preventScroll: true });
  }, [cardKey, isFlipped]);

  const stateColor = () => {
    if (cardState === 'new') return 'var(--srs-new)';
    if (cardState === 'learning' || cardState === 'relearning') return 'var(--srs-learning)';
    if (cardState === 'review') return 'var(--srs-review)';
    return 'var(--ink)';
  };

  const face = (side: 'front' | 'back', html: string) => {
    const visible = (side === 'back') === isFlipped;
    // Solo la cara que de verdad es larga lleva tipografía de lectura; una pregunta corta sigue
    // centrada y grande.
    const prose = reading && (side === 'back' || isLongCardContent(html));
    const angle = visible ? 0 : side === 'front' ? 180 : -180;
    return (
      <div
        key={`${side}\u0000${cardKey}`}
        className={`card flashcard-face flashcard-face--${side}${reading ? ' is-reading' : ''}${
          animated ? '' : ' is-still'
        }`}
        aria-hidden={!visible}
        tabIndex={-1}
        style={{
          padding: reading ? '1.25rem 1.5rem' : '2rem',
          borderTop: `5px solid ${stateColor()}`,
          transform: `rotateY(${angle}deg)`,
          visibility: visible ? 'visible' : 'hidden',
          zIndex: visible ? 1 : 0,
        }}
      >
        <div className="flashcard-scroll">
          <div
            className={`flashcard-text${prose ? ' card-reading' : ''}`}
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(html || '') }}
          />
        </div>
      </div>
    );
  };

  return (
    <div
      ref={frameRef}
      className="flashcard-frame"
      style={{
        perspective: '1200px',
        maxWidth: reading ? 'none' : '32rem',
        cursor: !isFlipped ? 'pointer' : 'default',
      }}
      // Un `role="button"` aquí volvería el contenido «presentacional» y los lectores de pantalla
      // solo dirían «Voltear tarjeta». El marco es neutro, las caras son texto normal y el botón
      // de abajo es el único control (también para teclado: Intro y Espacio).
      role="presentation"
      onClick={() => !isFlipped && onFlip()}
    >
      {face('front', front)}
      {face('back', back)}

      <button
        type="button"
        className="flashcard-flip"
        aria-label={isFlipped ? 'Tarjeta volteada' : 'Voltear tarjeta'}
        aria-disabled={isFlipped}
      />
    </div>
  );
}
