import toast from 'react-hot-toast';
import { useCallback, useState, useRef, ChangeEvent, useEffect, lazy, Suspense } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { decksApi } from '../services/api';
const DocxViewerModal = lazy(() => import('../components/DocxViewerModal'));
import StudyCounts, { CountsNotice, pendingCards } from '../components/StudyCounts';
import { Skeleton } from '../components/ui/skeleton';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Play,
  Plus,
  Search,
  BookOpen,
  Compass,
  Layers,
  ListChecks,
  Bot,
  FileText,
} from 'lucide-react';
import { useDecks, useDeckStats } from '../hooks/useDecks';
import { isSavedCopy } from '../lib/savedDecks';
import { useReturnTo } from '../hooks/useReturnTo';
import { useAuth } from '../context/AuthContext';
import DeckMenu from '../components/DeckMenu';
import { cardsText, deckSize, reviewText } from '../lib/countText';
import { returningText, useReturningCards } from '../lib/returningCards';
import { DEMO } from '../demo/mode';
import { errorMessage } from '../lib/errorMessage';
import { useUnsavedWork } from '../lib/reloadGuard';
import { wordFileProblem } from '../lib/wordFile';

const METHODS = [
  { title: 'Guía', path: 'guide', icon: BookOpen },
  { title: 'Paseo', path: 'explore', icon: Compass },
  { title: 'Test', path: 'quiz', icon: ListChecks, needsTwo: true },
  { title: 'Test por bloques', path: 'chunked', icon: Layers, needsTwo: true },
  { title: 'Tutor IA', path: 'tutor', icon: Bot },
];

function StudyHub() {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const returnTo = useReturnTo();

  const {
    data: decks = [],
    isLoading: loadingDecks,
    isError: failedDecks,
    isFetching: fetchingDecks,
    dataUpdatedAt: decksAt,
    refetch: retryDecks,
  } = useDecks();
  const deck = decks.find((d) => d.id === deckId);
  // Que falte en la copia del dispositivo no quiere decir que no exista: solo que no se ha podido mirar.
  // El aviso se queda mientras se reintenta: «Reintentar» no desaparece bajo el dedo.
  const unchecked = useRef(false);
  if (deck || !isSavedCopy(decksAt)) unchecked.current = false;
  else if (!fetchingDecks) unchecked.current = true;
  const errorDecks = failedDecks || unchecked.current;
  const {
    data: allStats = {},
    isLoading: loadingStats,
    isError: errorStats,
    refetch: retryStats,
  } = useDeckStats();

  const {
    data: docInfo,
    isFetching: checkingDoc,
    refetch: checkDoc,
  } = useQuery({
    queryKey: ['deckDoc', deckId],
    queryFn: () => decksApi.hasDocument(deckId!),
    enabled: !!deckId,
    staleTime: 5 * 60 * 1000,
  });

  /** Sube al cambiar el archivo, para que el visor lo vuelva a cargar. */
  const [docVersion, setDocVersion] = useState(0);
  const [showDocModal, setShowDocModal] = useState<boolean>(false);
  const [uploadingDoc, setUploadingDoc] = useState<boolean>(false);
  useUnsavedWork(uploadingDoc);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stats = !errorStats ? allStats[deckId || ''] : undefined;
  const pending = stats ? pendingCards(stats) : 0;
  const hasDocument = docInfo?.hasDocument || false;
  // Sin saber si ya tiene apuntes no se ofrece subirlos: se cambiarían los que hay sin avisar.
  const openDocument = () => {
    if (!docInfo) void checkDoc();
    else if (hasDocument) setShowDocModal(true);
    else fileInputRef.current?.click();
  };

  const { user } = useAuth();
  const refreshCounts = useCallback(() => void retryStats(), [retryStats]);
  const returning = useReturningCards(user?.id, refreshCounts).filter(
    (card) => card.deckId === deckId,
  );

  // Al borrarlo desde aquí, que falte es lo esperado.
  const deleted = useRef(false);
  const leaveDeleted = () => {
    deleted.current = true;
    navigate('/', { replace: true });
  };

  useEffect(() => {
    if (!fetchingDecks && !errorDecks && !deck && !deleted.current) {
      toast.error('Mazo no encontrado');
      navigate('/', { replace: true });
    }
  }, [fetchingDecks, errorDecks, deck, navigate]);

  const queryClient = useQueryClient();
  const handleUploadDocument = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.docx')) {
      toast.error('Solo se permiten archivos .docx');
      e.target.value = '';
      return;
    }

    setUploadingDoc(true);
    try {
      const problem = await wordFileProblem(file);
      if (problem) {
        toast.error(problem);
        return;
      }
      await decksApi.uploadDocument(deckId!, file);
      queryClient.setQueryData(['deckDoc', deckId], { hasDocument: true });
      setDocVersion((n) => n + 1);
      toast.success(hasDocument ? 'Apuntes cambiados' : 'Apuntes añadidos');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'No se han podido subir los apuntes.'));
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeDocument = async () => {
    setUploadingDoc(true);
    try {
      await decksApi.deleteDocument(deckId!);
      queryClient.setQueryData(['deckDoc', deckId], { hasDocument: false });
      setShowDocModal(false);
      toast.success('Apuntes quitados');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'No se han podido quitar los apuntes.'));
    } finally {
      setUploadingDoc(false);
    }
  };

  if (errorDecks)
    return (
      <div className="study-canvas-page hub-page">
        <Link className="canvas-back" to="/">
          <ArrowLeft size={17} aria-hidden="true" /> Mis mazos
        </Link>
        <div className="paper-sheet sheet-empty" role="alert">
          <h1>El mazo no se ha podido cargar</h1>
          <button className="sheet-action sheet-action--primary" onClick={() => void retryDecks()}>
            Reintentar
          </button>
        </div>
      </div>
    );
  // Mientras llega el mazo se pinta ya la página real (resumen y métodos no dependen de su nombre):
  // solo el título espera.
  if (!deck && !fetchingDecks) return null;

  const loadingCounts = loadingStats || loadingDecks;

  return (
    <div className="fade-in study-canvas-page hub-page">
      <div className="hub-top">
        <Link
          className="canvas-back"
          to="/"
          onClick={(event) => {
            // Un clic normal retrocede; abrir en otra pestaña sigue siendo un enlace.
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            returnTo('/');
          }}
        >
          <ArrowLeft size={17} aria-hidden="true" /> Mis mazos
        </Link>
        {deck && <DeckMenu deck={deck} inDeck onDelete={leaveDeleted} />}
      </div>
      <header className="canvas-heading">
        {deck ? (
          <h1 className={deck.name.length > 60 ? 'is-long' : undefined}>{deck.name}</h1>
        ) : (
          <Skeleton className="h-9 w-56" role="status" aria-label="Cargando mazo" />
        )}
      </header>
      <CountsNotice loading={false} error={errorStats} onRetry={() => void retryStats()} />
      {stats?.totalCount !== 0 && (
        <section className="paper-sheet deck-study-summary" aria-label="Estado del mazo">
          <StudyCounts stats={stats} />
          {!stats && loadingCounts ? (
            <Skeleton className="hub-review" role="status" aria-label="Cargando recuentos" />
          ) : pending > 0 || !stats ? (
            <Link className="sheet-action sheet-action--primary hub-review" to={`/study/${deckId}`}>
              <Play size={16} fill="currentColor" aria-hidden="true" />
              {stats && pending > 0 ? reviewText(pending, stats) : 'Repasar'}
            </Link>
          ) : (
            <p className="hub-clear">
              <Check size={18} aria-hidden="true" />
              {returning.length > 0 ? returningText(returning.length, returning[0].due) : 'Al día'}
            </p>
          )}
          <div className="hub-cards">
            <Link className="sheet-action" to={`/add/${deckId}`}>
              <Plus size={17} aria-hidden="true" /> Añadir
            </Link>
            <Link className="sheet-action" to={`/browser?deck=${deckId}`}>
              <Search size={16} aria-hidden="true" />
              {stats ? cardsText(deckSize(stats)) : 'Ver tarjetas'}
            </Link>
          </div>
        </section>
      )}
      {stats?.totalCount === 0 && (
        <section className="paper-sheet sheet-empty">
          <h2>Añade tus primeras tarjetas</h2>
          <Link className="sheet-action sheet-action--primary" to={`/add/${deckId}`}>
            Añadir tarjetas
          </Link>
        </section>
      )}
      <nav className="paper-sheet row-list" aria-label="Más formas de estudiar">
        {stats?.totalCount !== 0 &&
          METHODS.map(({ title, path, icon: Icon, needsTwo }) =>
            needsTwo && (stats?.noteCount ?? 2) < 2 ? (
              <button type="button" className="row-item" key={path} disabled>
                <Icon size={20} aria-hidden="true" />
                <span>{title}</span> <small>Desde 2 tarjetas</small>
              </button>
            ) : (
              <Link className="row-item" key={path} to={`/hub/${deckId}/${path}`}>
                <Icon size={20} aria-hidden="true" />
                <span>{title}</span>
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
            ),
          )}
        <button
          type="button"
          className="row-item"
          disabled={uploadingDoc || DEMO || (!docInfo && checkingDoc)}
          onClick={openDocument}
        >
          <FileText size={20} aria-hidden="true" />
          <span>
            {uploadingDoc
              ? 'Subiendo…'
              : hasDocument || (!docInfo && !DEMO)
                ? 'Apuntes'
                : 'Añadir apuntes'}
          </span>{' '}
          {hasDocument ? (
            <ChevronRight size={18} aria-hidden="true" />
          ) : !docInfo && !DEMO ? (
            <small>{checkingDoc ? 'Comprobando…' : 'No cargan. Reintentar'}</small>
          ) : (
            <small>{DEMO ? 'Con tu cuenta' : 'Word (.docx)'}</small>
          )}
        </button>
      </nav>
      <input type="file" accept=".docx" ref={fileInputRef} hidden onChange={handleUploadDocument} />
      {showDocModal && (
        <Suspense>
          <DocxViewerModal
            deckId={deckId!}
            version={docVersion}
            busy={uploadingDoc}
            onClose={() => setShowDocModal(false)}
            onReplace={() => fileInputRef.current?.click()}
            onRemove={() => void removeDocument()}
          />
        </Suspense>
      )}
    </div>
  );
}

export default StudyHub;
