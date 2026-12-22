import toast from 'react-hot-toast';
import { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import DeckSheet, { DeckSheetsLoading } from '../components/DeckSheet';
import { CountsNotice, pendingCards } from '../components/StudyCounts';
import StudySummary from '../components/StudySummary';

import {
  useDecks,
  useDeckStats,
  useCreateDeck,
  useDeleteDeck,
  useUpdateDeck,
} from '../hooks/useDecks';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../lib/errorMessage';
import { returningText, useReturningCards } from '../lib/returningCards';
import BottomSheet from '../components/BottomSheet';
import { Button } from '../components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '../components/ui/dialog';
import { Play, Plus, Search, MoreVertical, Trash2, Edit3, GraduationCap } from 'lucide-react';

/** Lo mismo que admite el servidor. */
const MAX_NAME_LENGTH = 255;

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

  const createMutation = useCreateDeck();
  const deleteMutation = useDeleteDeck();
  const updateMutation = useUpdateDeck();

  const [deleteModalDeck, setDeleteModalDeck] = useState<{ id: string; name: string } | null>(null);
  const [activeMoreMenu, setActiveMoreMenu] = useState<string | null>(null);
  const [editModalDeck, setEditModalDeck] = useState<{ id: string; name: string } | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [modalInputValue, setModalInputValue] = useState('');

  const openCreate = () => {
    setModalInputValue('');
    setCreateModalOpen(true);
  };
  // «Eliminar» y «Editar nombre» se abren desde la hoja del mazo, que ya se ha cerrado: al terminar, el
  // foco vuelve a los tres puntos con los que se abrió.
  const menuButton = useRef<HTMLButtonElement | null>(null);
  const focusMenuButton = (event: Event) => {
    if (!menuButton.current?.isConnected) return;
    event.preventDefault();
    menuButton.current.focus();
  };

  // Un doble clic o un Intro repetido no debe lanzar la misma operación dos veces: el botón se
  // deshabilita al renderizar, pero antes de eso la segunda llamada ya está en marcha.
  const working = useRef(false);
  const busy = createMutation.isPending || deleteMutation.isPending || updateMutation.isPending;
  const once = (action: () => Promise<void>) => async () => {
    if (working.current) return;
    working.current = true;
    try {
      await action();
    } finally {
      working.current = false;
    }
  };

  // El cambio ya se ve en la lista en cuanto se confirma (la mutación es optimista), así que el
  // diálogo se cierra al momento; si el servidor lo rechaza, la lista vuelve atrás y se avisa.
  const confirmDelete = once(async () => {
    if (!deleteModalDeck) return;
    const { id } = deleteModalDeck;
    setDeleteModalDeck(null);
    try {
      await deleteMutation.mutateAsync(id);
      toast.success('Mazo eliminado');
    } catch (error) {
      toast.error(errorMessage(error, 'No se ha podido eliminar el mazo.'));
    }
  });

  const confirmEdit = once(async () => {
    if (
      !editModalDeck ||
      !modalInputValue.trim() ||
      modalInputValue.trim() === editModalDeck.name
    ) {
      setEditModalDeck(null);
      return;
    }
    const change = { id: editModalDeck.id, data: { name: modalInputValue.trim() } };
    setEditModalDeck(null);
    try {
      await updateMutation.mutateAsync(change);
      toast.success('Nombre actualizado');
    } catch (error) {
      toast.error(errorMessage(error, 'No se ha podido cambiar el nombre.'));
    }
  });

  const confirmCreate = once(async () => {
    if (!modalInputValue.trim()) {
      setCreateModalOpen(false);
      return;
    }
    const name = modalInputValue.trim();
    setCreateModalOpen(false);
    setModalInputValue('');
    try {
      await createMutation.mutateAsync({ name });
      toast.success('Mazo creado');
    } catch (error) {
      toast.error(errorMessage(error, 'No se ha podido crear el mazo.'));
      // Se vuelve a abrir con el nombre puesto: repetirlo no lo duplica aunque ya se hubiera guardado.
      setModalInputValue(name);
      setCreateModalOpen(true);
    }
  });

  // El repaso empieza por el mazo con más tarjetas pendientes.
  const nextDeck = errorStats
    ? undefined
    : decks
        .filter((deck) => deckCounts[deck.id] && pendingCards(deckCounts[deck.id]) > 0)
        .sort((a, b) => pendingCards(deckCounts[b.id]) - pendingCards(deckCounts[a.id]))[0];

  return (
    <div className="fade-in study-canvas-page">
      <header className="canvas-heading">
        <div>
          <h1>Mis mazos</h1>
        </div>
        <Button
          variant="outline"
          className="canvas-create"
          aria-label="Nuevo mazo"
          onClick={openCreate}
        >
          <Plus size={18} aria-hidden="true" />{' '}
          <span className="create-label-wide">Nuevo mazo</span>
          <span className="create-label-narrow">Nuevo</span>
        </Button>
      </header>

      {isErrorDecks ? (
        <div className="paper-sheet sheet-empty" role="alert">
          <h2>Error cargando mazos.</h2>
          <p>No se ha podido abrir tu colección.</p>
          <button className="sheet-action" onClick={() => void retryDecks()}>
            Reintentar
          </button>
        </div>
      ) : loadingDecks || loadingStats ? (
        // Mazos y recuentos se piden a la vez y se enseñan juntos: «Para hoy» y el título ya ocupan
        // su sitio, y las tarjetas no cambian de texto ni de botón un instante después.
        <>
          <section className="paper-sheet today-sheet today-sheet--loading" aria-busy="true">
            <CountsNotice loading error={false} onRetry={() => void retryStats()} />
          </section>
          <div className="canvas-section-heading">
            <h2>Tus mazos</h2>
          </div>
          <DeckSheetsLoading />
        </>
      ) : (
        <>
          <CountsNotice
            loading={false}
            error={errorStats && decks.length > 0}
            onRetry={() => void retryStats()}
          />
          {decks.length > 0 && !errorStats && (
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
                    <Play size={16} aria-hidden="true" />
                    <span>Repasar {nextDeck.name}</span>
                  </Link>
                )
              }
            />
          )}
          <div className="canvas-section-heading">
            <h2>Tus mazos</h2>
            <span>
              {decks.length} {decks.length === 1 ? 'mazo' : 'mazos'}
            </span>
          </div>
          <div className="deck-grid">
            {decks.map((deck) => {
              const counts = !errorStats ? deckCounts[deck.id] : undefined;
              const due = counts && pendingCards(counts);
              return (
                <DeckSheet
                  key={deck.id}
                  deck={deck}
                  stats={counts}
                  menu={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Opciones del mazo ${deck.name}`}
                      onClick={(event) => {
                        menuButton.current = event.currentTarget;
                        setActiveMoreMenu(deck.id);
                      }}
                    >
                      <MoreVertical size={20} aria-hidden="true" />
                    </Button>
                  }
                >
                  {counts && counts.totalCount === 0 ? (
                    <Link className="sheet-action sheet-action--primary" to={`/add/${deck.id}`}>
                      <Plus size={18} aria-hidden="true" /> Añadir tarjetas
                    </Link>
                  ) : (
                    <Link
                      className="sheet-action sheet-action--primary"
                      to={due ? `/study/${deck.id}` : `/hub/${deck.id}`}
                      state={{ returnTo: '/' }}
                    >
                      <Play size={16} aria-hidden="true" />{' '}
                      {due ? `Repasar (${due.toLocaleString('es-ES')})` : 'Abrir mazo'}
                    </Link>
                  )}
                  {counts?.totalCount !== 0 && (
                    <Link
                      className="sheet-action sheet-action--icon"
                      aria-label={`Elegir método de estudio para ${deck.name}`}
                      title="Elegir método de estudio"
                      to={`/hub/${deck.id}`}
                    >
                      <GraduationCap size={20} aria-hidden="true" />
                    </Link>
                  )}
                  {counts?.totalCount !== 0 && (
                    <Link
                      className="sheet-action sheet-action--icon"
                      aria-label={`Añadir tarjeta a ${deck.name}`}
                      title="Añadir tarjeta"
                      to={`/add/${deck.id}`}
                    >
                      <Plus size={20} aria-hidden="true" />
                    </Link>
                  )}
                  <Link
                    className="sheet-action sheet-action--icon"
                    aria-label={`Explorar tarjetas de ${deck.name}`}
                    title="Explorar tarjetas"
                    to={`/browser?deck=${deck.id}`}
                  >
                    <Search size={19} aria-hidden="true" />
                  </Link>
                </DeckSheet>
              );
            })}
            {decks.length === 0 && (
              <div className="paper-sheet sheet-empty">
                <h2>Crea tu primer mazo</h2>
                <p>Reúne las tarjetas de una materia o empieza con una plantilla.</p>
                <button
                  type="button"
                  className="sheet-action sheet-action--primary"
                  onClick={openCreate}
                >
                  Crear mazo
                </button>
                <Link className="sheet-action" to="/templates">
                  Ver plantillas
                </Link>
              </div>
            )}
          </div>
        </>
      )}
      {decks.map((deck) => (
        <BottomSheet
          key={deck.id}
          isOpen={activeMoreMenu === deck.id}
          onClose={() => setActiveMoreMenu(null)}
          title="Opciones de mazo"
        >
          <div className="bottom-sheet-grid">
            {/* Lo mismo que los iconos de la hoja del mazo, con su nombre a la vista. */}
            <Link
              className="bottom-sheet-item"
              to={`/hub/${deck.id}`}
              onClick={() => setActiveMoreMenu(null)}
            >
              <GraduationCap className="bottom-sheet-item-icon" aria-hidden="true" />
              <span>Métodos de estudio</span>
            </Link>
            <Link
              className="bottom-sheet-item"
              to={`/add/${deck.id}`}
              onClick={() => setActiveMoreMenu(null)}
            >
              <Plus className="bottom-sheet-item-icon" aria-hidden="true" />
              <span>Añadir tarjeta</span>
            </Link>
            <Link
              className="bottom-sheet-item"
              to={`/browser?deck=${deck.id}`}
              onClick={() => setActiveMoreMenu(null)}
            >
              <Search className="bottom-sheet-item-icon" aria-hidden="true" />
              <span>Explorar tarjetas</span>
            </Link>
            <button
              className="bottom-sheet-item"
              onClick={() => {
                setActiveMoreMenu(null);
                setModalInputValue(deck.name);
                setEditModalDeck(deck);
              }}
            >
              <Edit3 className="bottom-sheet-item-icon" />
              <span>Editar nombre</span>
            </button>
            <button
              className="bottom-sheet-item text-destructive"
              onClick={() => {
                setActiveMoreMenu(null);
                setDeleteModalDeck(deck);
              }}
            >
              <Trash2 className="bottom-sheet-item-icon bg-destructive/10 text-destructive" />
              <span>Eliminar mazo</span>
            </button>
          </div>
        </BottomSheet>
      ))}

      <Dialog open={!!deleteModalDeck} onOpenChange={(open) => !open && setDeleteModalDeck(null)}>
        <DialogContent onCloseAutoFocus={focusMenuButton}>
          <DialogHeader>
            <DialogTitle>Eliminar mazo</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm my-2">
            ¿Seguro que quieres eliminar el mazo «{deleteModalDeck?.name}» y todas sus tarjetas?
          </p>
          <DialogFooter className="mt-4 flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setDeleteModalDeck(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={confirmDelete}
              disabled={busy}
            >
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editModalDeck} onOpenChange={(open) => !open && setEditModalDeck(null)}>
        <DialogContent onCloseAutoFocus={focusMenuButton}>
          <DialogHeader>
            <DialogTitle>Renombrar mazo</DialogTitle>
          </DialogHeader>
          <div className="my-4">
            <input
              aria-label="Nombre del mazo"
              maxLength={MAX_NAME_LENGTH}
              className="form-input w-full"
              value={modalInputValue}
              onChange={(e) => setModalInputValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && confirmEdit()}
            />
          </div>
          <DialogFooter className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setEditModalDeck(null)}>
              Cancelar
            </Button>
            <Button className="flex-1" onClick={confirmEdit} disabled={busy}>
              Guardar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={createModalOpen} onOpenChange={setCreateModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo mazo</DialogTitle>
          </DialogHeader>
          <div className="my-4">
            <input
              aria-label="Nombre del mazo"
              maxLength={MAX_NAME_LENGTH}
              className="form-input w-full"
              value={modalInputValue}
              onChange={(e) => setModalInputValue(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && confirmCreate()}
              placeholder="Nombre del mazo…"
            />
          </div>
          <DialogFooter className="flex gap-3">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setCreateModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button className="flex-1" onClick={confirmCreate} disabled={busy}>
              Crear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
