import { filledCloze, parseNoteFields } from '../lib/noteFields';
import { useAuth } from '../context/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateStudyData } from '../lib/queryInvalidation';
import toast from 'react-hot-toast';
import { useState, useEffect, useMemo, useRef } from 'react';
import { errorMessage } from '../lib/errorMessage';
import { cardExcerpt } from '../lib/cardHtml';
import { readableText } from '../utils/quizOptions';
import NoteEditor from '../components/NoteEditor';
import { GONE_NOTE, isGone } from '../lib/goneNote';
import { forgetNoteDraft } from '../lib/noteDraft';
import { tagList } from '../lib/tags';
import type { NotePage } from '../types';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { notesApi } from '../services/api';
import { Note } from '../types';
import { useDecks } from '../hooks/useDecks';
import { afterLayerCloses } from '../hooks/useBackToClose';
import { NoDecks } from '../components/NewDeck';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '../components/ui/dialog';
import { Skeleton } from '../components/ui/skeleton';
import { SelectMenu } from '@/components/ui/select-menu';
import { Search, X } from 'lucide-react';

type BrowserNote = Note & {
  parsedFields: Record<string, string>;
  state: string;
  lapses?: number;
};

const phaseOf = (state: string) => {
  if (state === 'new') return { tone: 'new', label: 'Nueva' };
  if (state.includes('learn')) return { tone: 'learning', label: 'Aprendiendo' };
  return { tone: 'review', label: 'Revisión' };
};
const frontOf = (note: BrowserNote) =>
  note.parsedFields.front || filledCloze(note.parsedFields.text || '');

/** Lo que admite el servidor. */
const MAX_SEARCH = 500;

export default function Browser() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialDeck = searchParams.get('deck');

  const {
    data: decks = [],
    isLoading: loadingDecks,
    isError: errorDecks,
    refetch: retryDecks,
  } = useDecks();
  /** Vacío: todos los mazos. */
  const selectedDeckId = decks.find((deck) => deck.id === initialDeck)?.id || '';
  const selectedTag = searchParams.get('tag') || '';
  /** Se llega desde Progreso: solo las falladas, de más a menos. */
  const failed = searchParams.get('order') === 'failed';
  const search = (searchParams.get('q') || '').trim().slice(0, MAX_SEARCH);
  const page = Math.min(100_000, Math.max(0, Math.floor(Number(searchParams.get('page')) || 0)));
  const [searchQuery, setSearchQuery] = useState(search);
  const [editingNote, setEditingNote] = useState<BrowserNote | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const dialogOpen = editingNote !== null || deletingNoteId !== null;
  const typed = searchQuery.trim();
  // Si la dirección cambia por otra vía (atrás, un enlace). El espacio final, que ponen muchos teclados, se queda.
  useEffect(
    () => setSearchQuery((current) => (current.trim() === search ? current : search)),
    [search],
  );
  useEffect(() => {
    // Con un diálogo abierto la búsqueda espera: cambiaría la dirección de la entrada del diálogo.
    if (typed === search || dialogOpen) return;
    const timer = setTimeout(() => {
      const params = new URLSearchParams(searchParams);
      params.set('q', typed);
      params.delete('page');
      setSearchParams(params, { replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [typed, search, dialogOpen, searchParams, setSearchParams]);
  const changeFilter = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams);
    value ? params.set(key, value) : params.delete(key);
    if (key !== 'page') params.delete('page');
    if (key === 'deck') params.delete('tag');
    setSearchParams(params, { replace: true });
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };
  /** La página nueva empieza por su primera tarjeta, también para el teclado. */
  const listRef = useRef<HTMLUListElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  /** Lo que se ha tocado ya no está: el foco sigue en la lista o, si no hay, en los filtros. */
  const keepFocus = () => (listRef.current ?? filtersRef.current)?.focus({ preventScroll: true });
  const goToPage = (next: number) => {
    changeFilter('page', String(next));
    listRef.current?.focus({ preventScroll: true });
  };
  const clearFilters = () => {
    setSearchQuery('');
    setSearchParams({}, { replace: true });
    keepFocus();
  };

  const [deleting, setDeleting] = useState(false);

  const {
    data: browserData,
    isLoading: loadingNotes,
    isLoadingError: isErrorNotes,
    isPlaceholderData: updatingNotes,
    refetch: refetchNotes,
  } = useQuery({
    queryKey: ['notePage', selectedDeckId, user?.id, page, search, selectedTag, failed],
    queryFn: ({ signal }) =>
      notesApi.getPage(selectedDeckId, page, search, selectedTag, failed, signal),
    enabled: decks.length > 0,
    staleTime: 60_000,
    // Al buscar, filtrar o pasar de página se deja la lista anterior hasta que llega la nueva, en
    // vez de vaciar la pantalla. Al cambiar de mazo no: serían notas de otro mazo.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === selectedDeckId ? keepPreviousData(previous) : undefined,
  });
  const { data: tags = [] } = useQuery({
    queryKey: ['noteTags', selectedDeckId, user?.id],
    queryFn: ({ signal }) => notesApi.getTags(selectedDeckId, signal),
    enabled: decks.length > 0,
    staleTime: 300_000,
  });
  const filteredNotes: BrowserNote[] = (browserData?.items || []).map(
    ({ note, state, lapses }) => ({
      ...note,
      state,
      lapses,
      parsedFields: parseNoteFields(note.fieldsJson),
    }),
  );
  // Escribir en el buscador o en el editor no vuelve a leer todas las tarjetas.
  const excerpts = useMemo(
    () =>
      filteredNotes.map((note) => {
        const front = cardExcerpt(frontOf(note));
        return {
          front: front || '(Vacío)',
          back: cardExcerpt(note.parsedFields.back || '') || '(Vacío)',
          // Con solo una foto delante, se la llama por el dorso.
          name: (readableText(front) || readableText(note.parsedFields.back || '')).slice(0, 60),
        };
      }),
    [browserData],
  );
  const total = browserData?.total || 0;
  const loading = loadingDecks || loadingNotes;
  const filtered = !!search || !!selectedTag || failed;
  useEffect(() => {
    if (browserData && !updatingNotes && !browserData.items.length && page > 0)
      // Con el diálogo de borrar cerrándose cambiaría la dirección de su entrada, no la de la lista.
      afterLayerCloses(() =>
        changeFilter('page', String(Math.max(0, Math.ceil(browserData.total / 25) - 1))),
      );
  }, [browserData, updatingNotes, page]);

  const forgetGoneNote = () => {
    setEditingNote(null);
    toast.error(GONE_NOTE);
    void invalidateStudyData(queryClient);
  };

  /** Lo que el servidor ya ha confirmado se ve en la lista al momento; el resto se renueva detrás. */
  const showInList = async (change: (page: NotePage) => NotePage) => {
    await queryClient.cancelQueries({ queryKey: ['notePage'] });
    queryClient.setQueriesData<NotePage>(
      { queryKey: ['notePage'] },
      (page) => page && change(page),
    );
    void invalidateStudyData(queryClient);
  };

  const confirmDelete = async () => {
    if (!deletingNoteId || deleting) return;
    setDeleting(true);
    try {
      await notesApi.delete(deletingNoteId);
      if (editingNote) forgetNoteDraft(editingNote);
      setEditingNote(null);
      await showInList((shown) => {
        const items = shown.items.filter((item) => item.note.id !== deletingNoteId);
        return { ...shown, items, total: shown.total - (shown.items.length - items.length) };
      });
      toast.success('Tarjeta eliminada');
    } catch (error) {
      if (isGone(error)) return forgetGoneNote();
      toast.error(errorMessage(error, 'No se ha podido eliminar la tarjeta.'));
    } finally {
      setDeleting(false);
      setDeletingNoteId(null);
    }
  };

  if (errorDecks)
    return (
      <div className="card page-state" role="alert">
        <h2>No se han podido cargar tus mazos</h2>
        <button className="sheet-action sheet-action--primary" onClick={() => void retryDecks()}>
          Reintentar
        </button>
      </div>
    );
  if (!loadingDecks && decks.length === 0) return <NoDecks />;

  return (
    <div className="fade-in browser-page">
      <div className="browser-filters" role="search" ref={filtersRef} tabIndex={-1}>
        <span className="browser-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar tarjetas"
            className="form-input browser-search-input"
            placeholder="Buscar"
            maxLength={MAX_SEARCH}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="browser-search-clear"
              aria-label="Borrar la búsqueda"
              onClick={(e) => {
                setSearchQuery('');
                e.currentTarget.parentElement?.querySelector('input')?.focus();
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </span>
        <SelectMenu
          variant="pill"
          aria-label="Mazo"
          className={selectedDeckId ? 'is-active' : undefined}
          value={selectedDeckId}
          onChange={(value) => changeFilter('deck', value)}
          options={[
            { value: '', label: 'Todos los mazos' },
            ...decks.map((deck) => ({ value: deck.id, label: deck.name })),
          ]}
        />
        {(tags.length > 0 || selectedTag) && (
          <SelectMenu
            variant="pill"
            aria-label="Etiqueta"
            className={selectedTag ? 'is-active' : undefined}
            value={selectedTag}
            onChange={(value) => changeFilter('tag', value)}
            options={[
              { value: '', label: 'Todas las etiquetas' },
              { separator: true as const },
              // La elegida sigue ahí aunque ya no la lleve ninguna.
              ...(selectedTag && !tags.includes(selectedTag) ? [selectedTag, ...tags] : tags).map(
                (tag) => ({ value: tag, label: tag }),
              ),
            ]}
          />
        )}
        {failed && (
          <button
            type="button"
            className="select-menu-btn select-menu-btn--pill is-active"
            aria-label="Quitar «Las que más fallas»"
            onClick={() => {
              changeFilter('order', '');
              keepFocus();
            }}
          >
            Las que más fallas <X size={16} aria-hidden="true" />
          </button>
        )}
      </div>
      <p className={filtered && total > 0 ? 'browser-count' : 'sr-only'} role="status">
        {!loading && !isErrorNotes && `${total} ${total === 1 ? 'resultado' : 'resultados'}`}
      </p>

      {isErrorNotes ? (
        <div role="alert" className="card page-state">
          <h2>No se han podido cargar las tarjetas</h2>
          <button className="sheet-action sheet-action--primary" onClick={() => refetchNotes()}>
            Reintentar
          </button>
        </div>
      ) : loading ? (
        <div className="paper-sheet note-list">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="note-row">
              <div className="note-row-main">
                <Skeleton className="h-5 w-1/2 mb-2" />
                <Skeleton className="h-4 w-3/4" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="card page-state">
          <h2>{filtered ? 'Sin resultados' : 'Aún no hay tarjetas'}</h2>
          {filtered && (
            <button type="button" className="sheet-action" onClick={clearFilters}>
              Quitar filtros
            </button>
          )}
          {!filtered && (
            <Link className="sheet-action" to={selectedDeckId ? `/add/${selectedDeckId}` : '/add'}>
              Añadir tarjetas
            </Link>
          )}
        </div>
      ) : (
        <ul
          ref={listRef}
          tabIndex={-1}
          className={`paper-sheet note-list ${updatingNotes ? 'is-updating' : ''}`}
          aria-busy={updatingNotes}
        >
          {filteredNotes.map((note, index) => {
            const phase = phaseOf(note.state);
            const where = [
              // Lo primero, para que un mazo o unas etiquetas largas no lo corten.
              note.lapses && `${note.lapses} ${note.lapses === 1 ? 'fallo' : 'fallos'}`,
              !selectedDeckId && decks.find((deck) => deck.id === note.deckId)?.name,
              ...tagList(note.tags),
            ].filter(Boolean);
            return (
              <li key={note.id} className="note-row">
                <span
                  className={`note-phase note-phase--${phase.tone}`}
                  role="img"
                  aria-label={phase.label}
                  title={phase.label}
                />
                <div className="note-row-main">
                  <div
                    className="note-content note-row-front"
                    dangerouslySetInnerHTML={{ __html: excerpts[index].front }}
                  />
                  {note.noteType !== 'cloze' && (
                    <div
                      className="note-content note-row-back"
                      dangerouslySetInnerHTML={{ __html: excerpts[index].back }}
                    />
                  )}
                  {where.length > 0 && <p className="note-row-where">{where.join(' · ')}</p>}
                </div>
                {/* Ocupa toda la fila: se toca en cualquier parte. */}
                <button
                  type="button"
                  className="note-row-open"
                  aria-label={
                    excerpts[index].name ? `Editar «${excerpts[index].name}»` : 'Editar tarjeta'
                  }
                  onClick={() => setEditingNote(note)}
                />
              </li>
            );
          })}
        </ul>
      )}

      {/* Si una página no ha llegado, se puede volver a la anterior. */}
      {(total > 25 || (isErrorNotes && page > 0)) && (
        <nav
          className="flex flex-wrap items-center justify-between gap-3 my-6"
          aria-label="Páginas de notas"
        >
          <Button
            variant="secondary"
            disabled={page === 0 || loading}
            onClick={() => goToPage(page - 1)}
          >
            Anterior
          </Button>
          <span
            role="status"
            className="order-first w-full text-center whitespace-nowrap sm:order-none sm:w-auto"
          >
            Página {page + 1}
            {total > 0 && ` de ${Math.ceil(total / 25)}`}
          </span>
          <Button
            variant="secondary"
            disabled={(page + 1) * 25 >= total || loading}
            onClick={() => goToPage(page + 1)}
          >
            Siguiente
          </Button>
        </nav>
      )}
      <NoteEditor
        note={editingNote}
        onClose={() => setEditingNote(null)}
        onSaved={(saved) =>
          void showInList((shown) => ({
            ...shown,
            items: shown.items.map((item) =>
              item.note.id === saved.id ? { ...item, note: saved } : item,
            ),
          }))
        }
        onOutdated={() => void invalidateStudyData(queryClient)}
        onGone={forgetGoneNote}
        onDelete={(note) => setDeletingNoteId(note.id)}
      />

      <Dialog open={!!deletingNoteId} onOpenChange={(open) => !open && setDeletingNoteId(null)}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            if (editingNote) return;
            event.preventDefault();
            keepFocus();
          }}
        >
          <DialogHeader>
            <DialogTitle>Eliminar tarjeta</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">
            Se perderá también su historial de repasos.
          </p>
          <DialogFooter className="mt-4 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setDeletingNoteId(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={confirmDelete}
              disabled={deleting}
            >
              {deleting ? 'Eliminando…' : 'Eliminar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
