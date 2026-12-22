import { filledCloze, parseNoteFields } from '../lib/noteFields';
import { useAuth } from '../context/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateStudyData } from '../lib/queryInvalidation';
import toast from 'react-hot-toast';
import { useState, useEffect, useMemo, useRef } from 'react';
import { errorMessage } from '../lib/errorMessage';
import { useUnsavedWork } from '../lib/reloadGuard';
import { cardExcerpt } from '../lib/cardHtml';
import { hasCardContent, sanitizeHtml } from '../lib/utils';
import { readableText } from '../utils/quizOptions';
import { insertAtCursor } from '../utils/insertAtCursor';
import { imageQuery, searchedImage } from '../utils/imageSearch';
import ImageTools from '../components/ImageTools';
import ImageSearchModal from '../components/ImageSearchModal';
import { handleCardPaste } from '../utils/imageUtils';
import { editedTags, tagList } from '../lib/tags';
import { isAxiosError } from 'axios';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { notesApi } from '../services/api';
import { Note } from '../types';
import { useDecks } from '../hooks/useDecks';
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
import { Trash2, Search, Loader2, X } from 'lucide-react';

type BrowserNote = Note & { parsedFields: Record<string, string>; state: string };

const phaseOf = (state: string) => {
  if (state === 'new') return { tone: 'new', label: 'Nueva' };
  if (state.includes('learn')) return { tone: 'learning', label: 'Aprendiendo' };
  return { tone: 'review', label: 'Revisión' };
};
const frontOf = (note: BrowserNote) =>
  note.parsedFields.front || filledCloze(note.parsedFields.text || '');
const readableTags = (tags?: string) => tagList(tags).join(', ');

/** Se borró en otro dispositivo o pestaña con esta lista abierta. */
const isGone = (error: unknown) => isAxiosError(error) && error.response?.status === 404;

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
  const search = searchParams.get('q') || '';
  const page = Math.min(100_000, Math.max(0, Math.floor(Number(searchParams.get('page')) || 0)));
  const [searchQuery, setSearchQuery] = useState(search);
  const [editingNote, setEditingNote] = useState<BrowserNote | null>(null);
  const [editTags, setEditTags] = useState('');
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const dialogOpen = editingNote !== null || deletingNoteId !== null;
  useEffect(() => setSearchQuery(search), [search]);
  useEffect(() => {
    // Con un diálogo abierto la búsqueda espera: cambiaría la dirección de la entrada del diálogo.
    if (searchQuery === search || dialogOpen) return;
    const timer = setTimeout(() => {
      const params = new URLSearchParams(searchParams);
      params.set('q', searchQuery);
      params.delete('page');
      setSearchParams(params, { replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, search, dialogOpen, searchParams, setSearchParams]);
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
  const goToPage = (next: number) => {
    changeFilter('page', String(next));
    listRef.current?.focus({ preventScroll: true });
  };
  const clearFilters = () => {
    setSearchQuery('');
    setSearchParams({}, { replace: true });
  };

  const [editFront, setEditFront] = useState('');
  const [editBack, setEditBack] = useState('');
  /** Cara que falta por escribir al intentar guardar. */
  const [missing, setMissing] = useState<'front' | 'back' | null>(null);
  const editFrontRef = useRef<HTMLDivElement>(null);
  const editBackRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const {
    data: browserData,
    isLoading: loadingNotes,
    isLoadingError: isErrorNotes,
    isPlaceholderData: updatingNotes,
    refetch: refetchNotes,
  } = useQuery({
    queryKey: ['notePage', selectedDeckId, user?.id, page, search, selectedTag],
    queryFn: ({ signal }) => notesApi.getPage(selectedDeckId, page, search, selectedTag, signal),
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
  const filteredNotes: BrowserNote[] = (browserData?.items || []).map(({ note, state }) => ({
    ...note,
    state,
    parsedFields: parseNoteFields(note.fieldsJson),
  }));
  // Escribir en el buscador o en el editor no vuelve a leer todas las tarjetas.
  const excerpts = useMemo(
    () =>
      filteredNotes.map((note) => {
        const front = cardExcerpt(frontOf(note));
        return {
          front: front || '(Vacío)',
          back: cardExcerpt(note.parsedFields.back || '') || '(Vacío)',
          name: readableText(front).slice(0, 60),
        };
      }),
    [browserData],
  );
  const total = browserData?.total || 0;
  const loading = loadingDecks || loadingNotes;
  const filtered = !!search || !!selectedTag;
  useEffect(() => {
    if (browserData && !updatingNotes && !browserData.items.length && page > 0)
      changeFilter('page', String(Math.max(0, Math.ceil(browserData.total / 25) - 1)));
  }, [browserData, updatingNotes, page]);

  const originalFront = (note: BrowserNote) =>
    note.parsedFields[note.noteType === 'cloze' ? 'text' : 'front'] || '';
  const handleEditClick = (note: BrowserNote) => {
    setEditingNote(note);
    setMissing(null);
    setEditFront(originalFront(note));
    setEditBack(note.parsedFields.back || '');
    setEditTags(readableTags(note.tags));
  };

  const editChanged =
    !!editingNote &&
    (editFront !== originalFront(editingNote) ||
      editBack !== (editingNote.parsedFields.back || '') ||
      editTags !== readableTags(editingNote.tags));
  useUnsavedWork(editChanged);
  const [discarding, setDiscarding] = useState(false);
  /** Cierra la edición; si hay cambios, antes pregunta (tocar fuera o «atrás» es fácil sin querer). */
  const closeEdit = () => {
    if (saving) return;
    if (editChanged) setDiscarding(true);
    else setEditingNote(null);
  };

  const [searchingImage, setSearchingImage] = useState<'front' | 'back' | null>(null);
  const insertImage = (side: 'front' | 'back', html: string) => {
    const editor = (side === 'front' ? editFrontRef : editBackRef).current;
    insertAtCursor(editor, html);
    if (!editor) return;
    (side === 'front' ? setEditFront : setEditBack)(editor.innerHTML);
    if (missing === side) setMissing(null);
  };
  const sideHeading = (side: 'front' | 'back', name: string) => (
    <div className="note-edit-heading">
      <span className="form-label text-sm">{name}</span>
      <ImageTools
        side={side === 'front' ? 'frente' : 'dorso'}
        onUpload={(html) => insertImage(side, html)}
        onSearch={() => setSearchingImage(side)}
      />
    </div>
  );

  const forgetGoneNote = () => {
    setEditingNote(null);
    toast.error('Esa tarjeta ya no existe: se ha borrado en otro sitio.');
    void invalidateStudyData(queryClient);
  };

  const handleSaveEdit = async () => {
    if (!editingNote) return;
    const cloze = editingNote.noteType === 'cloze';
    const empty = !hasCardContent(editFront)
      ? 'front'
      : !cloze && !hasCardContent(editBack)
        ? 'back'
        : null;
    setMissing(empty);
    if (empty) return (empty === 'front' ? editFrontRef : editBackRef).current?.focus();
    setSaving(true);
    try {
      const fields = { ...editingNote.parsedFields };
      if (editingNote.noteType === 'cloze') fields.text = editFront;
      else {
        fields.front = editFront;
        fields.back = editBack;
      }
      const newFieldsJson = JSON.stringify(fields);
      await notesApi.update(editingNote.id, {
        fieldsJson: newFieldsJson,
        tags: editedTags(editingNote.tags, editTags),
      });
      await invalidateStudyData(queryClient);
      setEditingNote(null);
      toast.success('Tarjeta guardada');
    } catch (error) {
      if (isGone(error)) return forgetGoneNote();
      toast.error(errorMessage(error, 'No se ha podido guardar la tarjeta.'));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deletingNoteId || deleting) return;
    setDeleting(true);
    try {
      await notesApi.delete(deletingNoteId);
      setEditingNote(null);
      await invalidateStudyData(queryClient);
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
      <div className="browser-filters" role="search">
        <span className="browser-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar tarjetas"
            className="form-input browser-search-input"
            placeholder="Buscar"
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
              ...tags.map((tag) => ({ value: tag, label: tag })),
            ]}
          />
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
                  aria-label={`Editar «${excerpts[index].name}»`}
                  onClick={() => handleEditClick(note)}
                />
              </li>
            );
          })}
        </ul>
      )}

      {total > 25 && (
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
            Página {page + 1} de {Math.ceil(total / 25)}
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
      <Dialog open={!!editingNote} onOpenChange={(open) => !open && closeEdit()}>
        <DialogContent
          className="max-w-[500px]"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const editor = editFrontRef.current;
            if (!editor) return;
            // Se sigue por el final del texto.
            editor.focus();
            const cursor = window.getSelection();
            cursor?.selectAllChildren(editor);
            cursor?.collapseToEnd();
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || saving) return;
            event.preventDefault();
            void handleSaveEdit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Editar tarjeta</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4 my-4">
            <div>
              {sideHeading(
                'front',
                editingNote?.noteType === 'cloze' ? 'Texto con huecos' : 'Frente',
              )}
              <div
                ref={editFrontRef}
                className={`form-input min-h-[80px] p-3${missing === 'front' ? ' is-missing' : ''}`}
                contentEditable
                role="textbox"
                aria-multiline="true"
                aria-label="Frente de la tarjeta"
                aria-invalid={missing === 'front'}
                aria-describedby={missing === 'front' ? 'edit-front-missing' : undefined}
                tabIndex={0}
                dangerouslySetInnerHTML={{
                  __html: sanitizeHtml(
                    editingNote?.parsedFields[
                      editingNote.noteType === 'cloze' ? 'text' : 'front'
                    ] || '',
                  ),
                }}
                onPaste={(e) => void handleCardPaste(e)}
                onInput={(e) => {
                  setEditFront(e.currentTarget.innerHTML);
                  if (missing === 'front') setMissing(null);
                }}
              />
              {missing === 'front' && (
                <p className="field-missing" id="edit-front-missing" role="alert">
                  {editingNote?.noteType === 'cloze' ? 'Escribe el texto' : 'Escribe el frente'}
                </p>
              )}
            </div>
            {editingNote?.noteType !== 'cloze' && (
              <div>
                {sideHeading('back', 'Dorso')}
                <div
                  ref={editBackRef}
                  className={`form-input min-h-[80px] p-3${missing === 'back' ? ' is-missing' : ''}`}
                  contentEditable
                  role="textbox"
                  aria-multiline="true"
                  aria-label="Dorso de la tarjeta"
                  aria-invalid={missing === 'back'}
                  aria-describedby={missing === 'back' ? 'edit-back-missing' : undefined}
                  tabIndex={0}
                  dangerouslySetInnerHTML={{
                    __html: sanitizeHtml(editingNote?.parsedFields.back || ''),
                  }}
                  onPaste={(e) => void handleCardPaste(e)}
                  onInput={(e) => {
                    setEditBack(e.currentTarget.innerHTML);
                    if (missing === 'back') setMissing(null);
                  }}
                />
                {missing === 'back' && (
                  <p className="field-missing" id="edit-back-missing" role="alert">
                    Escribe el dorso
                  </p>
                )}
              </div>
            )}
            <div>
              <label htmlFor="edit-tags" className="form-label mb-1 block text-sm">
                Etiquetas
              </label>
              <input
                id="edit-tags"
                className="form-input w-full"
                autoComplete="off"
                placeholder="Separadas por comas"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="note-edit-actions gap-3">
            <Button
              variant="ghost"
              className="note-delete"
              disabled={saving}
              onClick={() => editingNote && setDeletingNoteId(editingNote.id)}
            >
              <Trash2 aria-hidden="true" /> Eliminar
            </Button>
            <Button className="flex-1" onClick={handleSaveEdit} disabled={saving}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {searchingImage && (
        <ImageSearchModal
          isOpen
          initialQuery={imageQuery(
            ...(searchingImage === 'front' ? [editFront, editBack] : [editBack, editFront]).map(
              readableText,
            ),
          )}
          onSelect={(image) => {
            setSearchingImage(null);
            insertImage(searchingImage, searchedImage(image));
          }}
          onClose={() => setSearchingImage(null)}
        />
      )}

      <Dialog open={discarding} onOpenChange={setDiscarding}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Descartar los cambios?</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">No se han guardado.</p>
          <DialogFooter className="mt-4 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setDiscarding(false)}>
              Seguir editando
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={() => {
                setDiscarding(false);
                setEditingNote(null);
              }}
            >
              Descartar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deletingNoteId} onOpenChange={(open) => !open && setDeletingNoteId(null)}>
        <DialogContent>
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
