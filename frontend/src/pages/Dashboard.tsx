import { useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Play, Plus } from 'lucide-react';
import DeckSheet, { DeckSheetsLoading } from '../components/DeckSheet';
import { NoDecks, useNewDeck } from '../components/NewDeck';
import { CountsNotice, pendingCards } from '../components/StudyCounts';
import StudySummary from '../components/StudySummary';
import { Button } from '../components/ui/button';
import { useAuth } from '../context/AuthContext';
import { useDecks, useDeckStats } from '../hooks/useDecks';
import { isSavedCopy } from '../lib/savedDecks';
import { nextDeckToReview } from '../lib/nextDeck';
import { returningText, useReturningCards } from '../lib/returningCards';

export default function Dashboard() {
  const {
    data: decks = [],
    isLoading: loadingDecks,
    isError: isErrorDecks,
    refetch: retryDecks,
  } = useDecks();
  const {
    data: deckCounts = {},
    isLoading: loadingStats,
    isError: errorStats,
    isFetching: fetchingStats,
    dataUpdatedAt: statsAt,
    refetch: retryStats,
  } = useDeckStats();

  const { user } = useAuth();
  // Al vencer la primera, el servidor ya la cuenta como pendiente.
  const refreshCounts = useCallback(() => void retryStats(), [retryStats]);
  const returning = useReturningCards(user?.id, refreshCounts).filter((card) =>
    decks.some((deck) => deck.id === card.deckId),
  );

  // Si se ha visto el hueco, «Para hoy» no lo encoge al llegar: los mazos ya se pueden tocar.
  const held = useRef(false);
  if (loadingStats && decks.length > 0) held.current = true;

  const newDeck = useNewDeck();
  // El mazo que propone el botón no cambia bajo el dedo al renovarse los recuentos, mientras le quede algo.
  const offered = useRef<string | undefined>(undefined);
  const best = errorStats ? undefined : nextDeckToReview(decks, deckCounts);
  const kept = best && decks.find((deck) => deck.id === offered.current);
  const nextDeck =
    kept && deckCounts[kept.id] && pendingCards(deckCounts[kept.id]) > 0 ? kept : best;
  offered.current = nextDeck?.id;

  return (
    <div className="fade-in study-canvas-page">
      <header className="canvas-heading">
        <h1>Mis mazos</h1>
        <Button variant="outline" aria-label="Nuevo mazo" onClick={newDeck.start}>
          <Plus size={18} aria-hidden="true" /> Nuevo
        </Button>
      </header>

      {isErrorDecks ? (
        <div className="paper-sheet sheet-empty" role="alert">
          <h2>No se han podido cargar tus mazos</h2>
          <button className="sheet-action sheet-action--primary" onClick={() => void retryDecks()}>
            Reintentar
          </button>
        </div>
      ) : loadingDecks ? (
        <>
          <section className="paper-sheet today-sheet today-sheet--loading" aria-busy="true">
            <CountsNotice loading error={false} onRetry={() => void retryStats()} />
          </section>
          <DeckSheetsLoading />
        </>
      ) : decks.length === 0 ? (
        <NoDecks />
      ) : (
        <>
          {/* Los mazos guardados se ven y se abren ya, con el hueco de sus recuentos. Las hojas son las mismas
              al llegar: si se volvieran a montar, se cerraría el diálogo que hubiera abierto. */}
          {loadingStats ? (
            <section className="paper-sheet today-sheet today-sheet--loading" aria-busy="true">
              <CountsNotice loading error={false} onRetry={() => void retryStats()} />
            </section>
          ) : (
            <CountsNotice loading={false} error={errorStats} onRetry={() => void retryStats()} />
          )}
          {!errorStats && Object.values(deckCounts).some((counts) => counts.totalCount > 0) && (
            <StudySummary
              held={held.current}
              stats={decks.flatMap((deck) => (deckCounts[deck.id] ? [deckCounts[deck.id]] : []))}
              returning={
                returning.length > 0 ? returningText(returning.length, returning[0].due) : undefined
              }
              note={
                isSavedCopy(statsAt)
                  ? fetchingStats
                    ? 'Actualizando…'
                    : 'Sin actualizar'
                  : undefined
              }
              action={
                nextDeck && (
                  <Link
                    className="sheet-action sheet-action--primary today-action"
                    to={`/study/${nextDeck.id}`}
                    state={{ returnTo: '/' }}
                  >
                    <Play size={16} fill="currentColor" aria-hidden="true" />
                    <span className="today-action__deck">Repasar {nextDeck.name}</span>
                  </Link>
                )
              }
            />
          )}
          <div className="deck-grid">
            {decks.map((deck) => (
              <DeckSheet
                key={deck.id}
                deck={deck}
                stats={errorStats ? undefined : deckCounts[deck.id]}
                loading={!errorStats && !deckCounts[deck.id] && (loadingStats || fetchingStats)}
              />
            ))}
          </div>
        </>
      )}

      {newDeck.dialog}
    </div>
  );
}
