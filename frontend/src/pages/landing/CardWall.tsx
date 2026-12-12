import { WALL_ROWS, type WallCard } from './cardWallData';

function Card({ card }: { card: WallCard }) {
  return (
    <article className="ld-fc">
      <header>
        <span>{card.deck}</span>
        <b>{card.state}</b>
      </header>
      <h3>{card.term}</h3>
      <p>{card.def}</p>
      <footer>
        {card.answer ? (
          <>
            <span>
              Tu respuesta: <b>{card.answer}</b>
            </span>
            <span className="ld-chip">vuelve en {card.next}</span>
          </>
        ) : (
          <>
            <span>Sin repasar</span>
            <span className="ld-chip ld-chip--new">toca hoy</span>
          </>
        )}
      </footer>
    </article>
  );
}

/**
 * Muro de tarjetas detrás del titular: cuatro filas que pasan despacio en sentidos alternos. Es
 * decorado, así que queda fuera del árbol de accesibilidad. Cada fila va cuatro veces seguida
 * para que el bucle (que recorre la mitad) no deje huecos.
 */
export default function CardWall() {
  return (
    <div className="ld-wall" aria-hidden="true">
      {WALL_ROWS.map((row, r) => (
        <div
          key={r}
          className={`ld-wall__row${row.reverse ? ' ld-wall__row--reverse' : ''}`}
          style={{ animationDuration: `700ms, ${row.seconds}s` }}
        >
          {[0, 1, 2, 3].map((copy) =>
            row.cards.map((card) => <Card key={`${copy}-${card.term}`} card={card} />),
          )}
        </div>
      ))}
    </div>
  );
}
