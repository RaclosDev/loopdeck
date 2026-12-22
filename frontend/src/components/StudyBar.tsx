import { useContext, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { QueryClientContext } from '@tanstack/react-query';
import type { Deck } from '../types';
import { useEscape } from '../hooks/useEscape';

interface StudyBarProps {
  /** Mazo del que se muestra el nombre encima del título. */
  deckId?: string;
  /** Nombre del mazo si la página ya lo tiene; si no, se toma de la lista de mazos ya cargada. */
  deckName?: string;
  /** Nombre del modo (Repaso, Paseo…), o el del mazo si no hay modo. */
  title: ReactNode;
  onBack: () => void;
  backLabel?: string;
  /** Progreso u otros datos a la derecha. */
  end?: ReactNode;
  /** Más baja, para la lectura de tarjetas largas. */
  compact?: boolean;
}

/**
 * Cabecera común de todas las pantallas de estudio: atrás a la izquierda (44 px), el mazo en pequeño,
 * el modo como título y el progreso a la derecha. Antes cada modo traía la suya («Salir», «Volver»,
 * una flecha suelta…), y en el móvil no parecía la misma app.
 */
export function StudyBar({
  deckId,
  deckName,
  title,
  onBack,
  backLabel = 'Volver al mazo',
  end,
  compact,
}: StudyBarProps) {
  useEscape(onBack);
  const client = useContext(QueryClientContext);
  const name =
    deckName ??
    (deckId
      ? client
          ?.getQueriesData<Deck[]>({ queryKey: ['decks'] })
          .flatMap(([, decks]) => decks ?? [])
          .find((d) => d.id === deckId)?.name
      : undefined);
  return (
    <header className={`study-bar${compact ? ' study-bar--compact' : ''}`}>
      <button
        type="button"
        className="study-bar__back"
        onClick={onBack}
        aria-label={backLabel}
        title={backLabel}
      >
        <ChevronLeft size={24} aria-hidden="true" />
      </button>
      <div className="study-bar__titles">
        {name && <p className="study-bar__eyebrow">{name}</p>}
        <h1 className="study-title study-bar__title">{title}</h1>
      </div>
      {end && <div className="study-bar__end">{end}</div>}
    </header>
  );
}

/** «3 / 16» con cifras de ancho fijo. */
export function StudyCount({
  current,
  total,
  label = 'Tarjeta',
}: {
  current: number;
  total: number;
  label?: string;
}) {
  return (
    <span className="study-bar__count" aria-label={`${label} ${current} de ${total}`}>
      {current}
      <span aria-hidden="true"> / {total}</span>
    </span>
  );
}
