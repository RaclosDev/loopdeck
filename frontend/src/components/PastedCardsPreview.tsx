import { cardExcerpt } from '../lib/cardHtml';
import { MAX_PASTED, type PastedCards } from '../lib/cardsCsv';
import { noteSides } from '../lib/noteFields';

const SHOWN = 3;

/** Cómo quedan las primeras tarjetas de lo pegado, y lo que se queda fuera. */
export default function PastedCardsPreview({ notes, skipped }: PastedCards) {
  return (
    <div className="pasted-cards">
      <ul className="row-list" aria-label="Así quedan">
        {notes.slice(0, SHOWN).map((note, index) => {
          const { front, back } = noteSides({
            noteType: note.noteType ?? 'basic',
            fieldsJson: note.fieldsJson,
          });
          return (
            <li key={index}>
              <strong dangerouslySetInnerHTML={{ __html: cardExcerpt(front) }} />
              <span dangerouslySetInnerHTML={{ __html: cardExcerpt(back) }} />
            </li>
          );
        })}
      </ul>
      {notes.length > SHOWN && notes.length <= MAX_PASTED && (
        <p>Y {(notes.length - SHOWN).toLocaleString('es')} más</p>
      )}
      {skipped > 0 && (
        <p role="status">
          {skipped === 1
            ? '1 línea no se añadirá: le falta el frente o el dorso.'
            : `${skipped.toLocaleString('es')} líneas no se añadirán: les falta el frente o el dorso.`}
        </p>
      )}
      {notes.length > MAX_PASTED && (
        <p className="add-card-missing" role="alert">
          Son demasiadas de una vez: como máximo {MAX_PASTED.toLocaleString('es')}. Repártelas en
          varias tandas.
        </p>
      )}
    </div>
  );
}
