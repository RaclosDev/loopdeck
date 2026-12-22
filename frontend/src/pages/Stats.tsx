import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Flame } from 'lucide-react';
import { useActivity, useDecks, useDeckStats } from '../hooks/useDecks';
import { NoDecks } from '../components/NewDeck';
import { Skeleton } from '../components/ui/skeleton';
import StudyCounts, { CountsNotice } from '../components/StudyCounts';
import { cardsText, deckSize } from '../lib/countText';
import type { StudyActivity } from '../types';

const WEEKDAY = new Intl.DateTimeFormat('es-ES', { weekday: 'narrow' });
const FULL_DAY = new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric' });
/** «2026-03-10» es una fecha local, no la medianoche UTC. */
const localDate = (date: string) => new Date(`${date}T12:00:00`);
const number = (value: number) => value.toLocaleString('es-ES');

function Week({ days }: { days: StudyActivity['days'] }) {
  const today = days.length - 1;
  const [chosen, setChosen] = useState(today);
  const day = days[chosen] ?? days[today];
  const most = Math.max(1, ...days.map(({ reviews }) => reviews));
  return (
    <section className="card week" aria-labelledby="week-title">
      <div className="week-head">
        <h2 id="week-title">Repasos</h2>
        <p role="status">
          <strong>{number(day.reviews)}</strong>{' '}
          {chosen === today ? 'hoy' : `el ${FULL_DAY.format(localDate(day.date))}`}
        </p>
      </div>
      <ul className="week-bars">
        {days.map(({ date, reviews }, index) => (
          <li key={date}>
            <button
              type="button"
              aria-pressed={index === chosen}
              aria-label={`${FULL_DAY.format(localDate(date))}: ${number(reviews)} ${reviews === 1 ? 'repaso' : 'repasos'}`}
              onClick={() => setChosen(index)}
            >
              <span className="week-track" aria-hidden="true">
                <span style={{ height: `${Math.round((reviews / most) * 100)}%` }} />
              </span>
              <span aria-hidden="true">{WEEKDAY.format(localDate(date)).toUpperCase()}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Stats() {
  const {
    data: decks = [],
    isLoading: loadingDecks,
    isError: errorDecks,
    refetch: retryDecks,
  } = useDecks();
  const {
    data: deckStats = {},
    isLoading: loadingStats,
    isError: errorStats,
    refetch: retryStats,
  } = useDeckStats();
  const { data: activity, isLoading: loadingActivity, refetch: retryActivity } = useActivity();

  if (errorDecks)
    return (
      <div className="card page-state" role="alert">
        <h2>No se han podido cargar tus mazos</h2>
        <button className="sheet-action sheet-action--primary" onClick={() => void retryDecks()}>
          Reintentar
        </button>
      </div>
    );
  if (loadingDecks || loadingStats || loadingActivity)
    return (
      <div className="stats-page" role="status" aria-label="Cargando estadísticas">
        <div className="kpi-grid">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  if (decks.length === 0) return <NoDecks />;
  const total = decks.reduce(
    (sum, deck) => sum + (deckStats[deck.id] ? deckSize(deckStats[deck.id]) : 0),
    0,
  );
  if (total === 0 && !errorStats)
    return (
      <div className="card page-state">
        <h2>Sin datos aún</h2>
        <Link className="sheet-action" to="/add">
          Añadir tarjetas
        </Link>
      </div>
    );
  return (
    <div className="fade-in stats-page">
      {activity ? (
        <>
          <dl className="kpi-grid">
            <div className="kpi-card">
              <dt className="kpi-label">Racha</dt>
              <dd className="kpi-value">
                <Flame
                  size={24}
                  aria-hidden="true"
                  className={activity.streak ? 'kpi-flame' : 'kpi-flame is-out'}
                />
                {number(activity.streak)} <small>{activity.streak === 1 ? 'día' : 'días'}</small>
              </dd>
            </div>
            <div className="kpi-card">
              <dt className="kpi-label">Aciertos, 30 días</dt>
              <dd className="kpi-value">
                {activity.accuracy === null ? (
                  '—'
                ) : (
                  <>
                    {activity.accuracy} <small>%</small>
                  </>
                )}
              </dd>
            </div>
          </dl>
          <Week days={activity.days} />
        </>
      ) : (
        <div className="counts-notice" role="alert">
          <span>No se ha podido cargar tu actividad.</span>
          <button type="button" onClick={() => void retryActivity()}>
            Reintentar
          </button>
        </div>
      )}
      {errorStats ? (
        <CountsNotice loading={false} error onRetry={() => void retryStats()} />
      ) : (
        <section className="card stats-decks" aria-labelledby="stats-decks">
          <div className="week-head">
            <h2 id="stats-decks">Mazos</h2>
            <p>{cardsText(total)}</p>
          </div>
          <ul className="stats-deck-list">
            {decks.map((deck) => {
              const stats = deckStats[deck.id];
              if (!stats) return null;
              return (
                <li key={deck.id}>
                  <Link className="stats-deck-name" to={`/hub/${deck.id}`}>
                    {deck.name}
                  </Link>
                  <span className="stats-deck-total">{cardsText(deckSize(stats))}</span>
                  <StudyCounts stats={stats} compact />
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
