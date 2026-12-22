import toast from 'react-hot-toast';
import { useState, useRef, ChangeEvent, useEffect, lazy, Suspense } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { decksApi } from '../services/api';
const DocxViewerModal = lazy(() => import('../components/DocxViewerModal'));
import StudyCounts, { CountsNotice, pendingCards } from '../components/StudyCounts';
import { Skeleton } from '../components/ui/skeleton';
import {
  ArrowLeft,
  ArrowUpRight,
  Repeat,
  BookOpen,
  Compass,
  Layers,
  ListChecks,
  Bot,
  FileText,
} from 'lucide-react';
import { useDecks, useDeckStats } from '../hooks/useDecks';
import { useReturnTo } from '../hooks/useReturnTo';
import { errorMessage } from '../lib/errorMessage';
import { useUnsavedWork } from '../lib/reloadGuard';

/** «1 tarjeta», «1.200 tarjetas». */
const countOf = (count: number, noun: string) =>
  `${count.toLocaleString('es-ES')} ${noun}${count === 1 ? '' : 's'}`;

function StudyHub() {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const returnTo = useReturnTo();

  const {
    data: decks = [],
    isLoading: loadingDecks,
    isError: errorDecks,
    refetch: retryDecks,
  } = useDecks();
  const deck = decks.find((d) => d.id === deckId);
  const {
    data: allStats = {},
    isLoading: loadingStats,
    isError: errorStats,
    refetch: retryStats,
  } = useDeckStats();

  const { data: docInfo } = useQuery({
    queryKey: ['deckDoc', deckId],
    queryFn: () => decksApi.hasDocument(deckId!),
    enabled: !!deckId,
    staleTime: 5 * 60 * 1000,
  });

  const [showDocModal, setShowDocModal] = useState<boolean>(false);
  const [uploadingDoc, setUploadingDoc] = useState<boolean>(false);
  useUnsavedWork(uploadingDoc);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stats = !errorStats ? allStats[deckId || ''] : undefined;
  const pending = stats ? pendingCards(stats) : 0;
  const hasDocument = docInfo?.hasDocument || false;

  useEffect(() => {
    if (!loadingDecks && !errorDecks && !deck) {
      toast.error('Mazo no encontrado');
      navigate('/', { replace: true });
    }
  }, [loadingDecks, errorDecks, deck, navigate]);

  const queryClient = useQueryClient();
  const handleUploadDocument = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.docx')) {
      toast.error('Solo se permiten archivos .docx');
      return;
    }

    setUploadingDoc(true);
    try {
      toast('Subiendo documento…');
      await decksApi.uploadDocument(deckId!, file);
      queryClient.setQueryData(['deckDoc', deckId], { hasDocument: true });
      toast.success('Documento vinculado correctamente');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'No se ha podido subir el documento.'));
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (errorDecks)
    return (
      <div className="paper-sheet sheet-empty" role="alert">
        <h1>El mazo no se ha podido cargar</h1>
        <button className="sheet-action" onClick={() => void retryDecks()}>
          Reintentar
        </button>
      </div>
    );
  // Mientras llega el mazo se pinta ya la página real (resumen y métodos no dependen de su nombre):
  // solo el título espera.
  if (!deck && !loadingDecks) return null;

  const methods = [
    {
      title: 'Guía de estudio',
      description: 'Lee las preguntas y sus respuestas antes de ponerte a prueba.',
      path: 'guide',
      icon: BookOpen,
    },
    {
      title: 'Modo paseo',
      description: 'Recorre las tarjetas a tu ritmo, sin calificaciones.',
      path: 'explore',
      icon: Compass,
    },
    {
      title: 'Test por bloques',
      description: 'Divide el temario en grupos y avanza paso a paso.',
      path: 'chunked',
      icon: Layers,
    },
    {
      title: 'Test de opciones',
      description: 'Elige la respuesta correcta entre cuatro opciones.',
      path: 'quiz',
      icon: ListChecks,
    },
    {
      title: 'Tutor IA',
      description: 'Pregunta sobre el temario y resuelve tus dudas.',
      path: 'tutor',
      icon: Bot,
    },
  ];

  return (
    <div className="fade-in study-canvas-page">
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
      <header className="canvas-heading">
        <div>
          {deck ? (
            <h1>{deck.name}</h1>
          ) : (
            <Skeleton className="h-9 w-56" role="status" aria-label="Cargando mazo" />
          )}
        </div>
      </header>
      <CountsNotice loading={false} error={errorStats} onRetry={() => void retryStats()} />
      <section className="paper-sheet deck-study-summary" aria-label="Estado del mazo">
        <div className="deck-study-summary-heading">
          <div>
            <h2>
              {!stats
                ? 'Estado del mazo'
                : stats.totalCount === 0
                  ? 'Tu mazo está vacío'
                  : pending === 0
                    ? 'Nada pendiente ahora'
                    : 'Listo para repasar'}
            </h2>
            <p>
              {stats
                ? `${countOf(stats.totalCount, 'tarjeta')} en este mazo`
                : loadingStats || loadingDecks
                  ? 'Cargando recuentos…'
                  : 'Recuentos no disponibles'}
            </p>
          </div>
          {stats && (
            <span className="ink-status">
              {stats.totalCount === 0
                ? 'Sin tarjetas'
                : pending === 0
                  ? 'Al día'
                  : countOf(pending, 'pendiente')}
            </span>
          )}
        </div>
        <StudyCounts stats={stats} />
        <div className="deck-document-action">
          <FileText size={18} aria-hidden="true" />
          <span>Apuntes del mazo</span>
          {hasDocument ? (
            <button className="sheet-action" onClick={() => setShowDocModal(true)}>
              Ver documento original
            </button>
          ) : (
            <button
              className="sheet-action"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingDoc}
            >
              {uploadingDoc ? 'Subiendo…' : 'Vincular apuntes (DOCX)'}
            </button>
          )}
          <input
            type="file"
            accept=".docx"
            ref={fileInputRef}
            hidden
            onChange={handleUploadDocument}
          />
        </div>
      </section>
      {stats?.totalCount === 0 ? (
        <section className="paper-sheet page-state">
          <h2>Añade tus primeras tarjetas</h2>
          <p>Después podrás elegir cómo estudiarlas.</p>
          <Link className="sheet-action sheet-action--primary" to={`/add/${deckId}`}>
            Añadir tarjetas
          </Link>
        </section>
      ) : (
        <section aria-labelledby="study-methods-title">
          <div className="canvas-section-heading">
            <h2 id="study-methods-title">Cómo quieres estudiar</h2>
          </div>
          <div className="study-method-grid">
            <Link
              className="paper-sheet study-method study-method--primary"
              to={`/study/${deckId}`}
            >
              <Repeat size={25} aria-hidden="true" />
              <div>
                <p className="sheet-eyebrow">Tu repaso de hoy</p>
                <h3>Repaso espaciado</h3>
                <p>Responde las tarjetas pendientes y programa tu siguiente repaso.</p>
              </div>
              <span className="method-link-label">
                {pending > 0 ? `Repasar ${countOf(pending, 'tarjeta')}` : 'Abrir repaso'}
                <ArrowUpRight size={20} aria-hidden="true" />
              </span>
            </Link>
            {methods.map(({ title, description, path, icon: Icon }) => (
              <Link className="paper-sheet study-method" key={path} to={`/hub/${deckId}/${path}`}>
                <Icon size={24} aria-hidden="true" />
                <div>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
                <ArrowUpRight className="method-arrow" size={19} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}
      {showDocModal && (
        <Suspense fallback={<p role="status">Cargando documento…</p>}>
          <DocxViewerModal
            isOpen={showDocModal}
            onClose={() => setShowDocModal(false)}
            deckId={deckId || null}
          />
        </Suspense>
      )}
    </div>
  );
}

export default StudyHub;
