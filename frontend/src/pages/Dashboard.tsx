import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Play, Plus } from 'lucide-react';
import DeckSheet, { DeckSheetsLoading } from '../components/DeckSheet';
import { NoDecks, useNewDeck } from '../components/NewDeck';
import { CountsNotice } from '../components/StudyCounts';
import StudySummary from '../components/StudySummary';
import { Button } from '../components/ui/button';
import { useAuth } from '../context/AuthContext';
import { useDecks, useDeckStats } from '../hooks/useDecks';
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
    refetch: retryStats,
  } = useDeckStats();

  const { user } = useAuth();
  // Al vencer la primera, el servidor ya la cuenta como pendiente.
  const refreshCounts = useCallback(() => void retryStats(), [retryStats]);
  const returning = useReturningCards(user?.id, refreshCounts).filter((card) =>
    decks.some((deck) => deck.id === card.deckId),
  );

  const newDeck = useNewDeck();
  const nextDeck = errorStats ? undefined : nextDeckToReview(decks, deckCounts);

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
      ) : loadingDecks || loadingStats ? (
        // Mazos y recuentos se piden a la vez y se enseñan juntos: las tarjetas no cambian de texto ni
        // de botón un instante después.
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
          <CountsNotice loading={false} error={errorStats} onRetry={() => void retryStats()} />
          {!errorStats && Object.values(deckCounts).some((counts) => counts.totalCount > 0) && (
            <StudySummary
              stats={decks.flatMap((deck) => (deckCounts[deck.id] ? [deckCounts[deck.id]] : []))}
              returning={
                returning.length > 0 ? returningText(returning.length, returning[0].due) : undefined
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
              />
            ))}
          </div>
        </>
      )}

      {newDeck.dialog}
    </div>
  );
}
