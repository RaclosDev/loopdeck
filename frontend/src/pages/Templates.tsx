import toast from 'react-hot-toast';
import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { templatesApi } from '../services/api';
import { errorMessage } from '../lib/errorMessage';
import { createRequestKey } from '../lib/requestKey';
import type { Deck, TemplateDeck } from '../types';
import { useDecks } from '../hooks/useDecks';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui/button';
import { cardsText } from '../lib/countText';
import { Skeleton } from '../components/ui/skeleton';
import { Map, Globe, Flag, BookOpen, Loader2 } from 'lucide-react';

function getCategoryIcon(icon?: string, category?: string) {
  switch ((icon || category)?.toLowerCase()) {
    case 'map':
      return <Map className="w-5 h-5 text-[var(--accent-primary)]" />;
    case 'globe':
      return <Globe className="w-5 h-5 text-[var(--accent-primary)]" />;
    case 'flag':
      return <Flag className="w-5 h-5 text-[var(--accent-primary)]" />;
    default:
      return <BookOpen className="w-5 h-5 text-[var(--accent-primary)]" />;
  }
}

export default function Templates() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const { user } = useAuth();
  const { data: decks = [] } = useDecks();
  const [importingId, setImportingId] = useState<string | null>(null);
  const requestKey = useRef(createRequestKey());

  const {
    data: templates = [],
    isLoading: loading,
    // Que falle una actualización no quita las que ya se ven.
    isLoadingError: isError,
    refetch,
  } = useQuery<TemplateDeck[]>({
    queryKey: ['templates'],
    queryFn: () => templatesApi.getAll(),
    staleTime: 10 * 60 * 1000,
  });

  const handleImportTemplate = async (templateId: string) => {
    if (importingId) return;
    setImportingId(templateId);
    try {
      const newDeck = await templatesApi.import(templateId, requestKey.current.for(templateId));
      requestKey.current.done();
      // Sin añadirlo ya a la lista, el mazo recién creado se abriría como si no existiera.
      client.setQueryData<Deck[]>(['decks', user?.id], (decks) =>
        decks?.some((deck) => deck.id === newDeck.id) ? decks : decks && [...decks, newDeck],
      );
      void client.invalidateQueries({ queryKey: ['decks'] });
      void client.invalidateQueries({ queryKey: ['deckStats'] });
      navigate(`/hub/${newDeck.id}`);
    } catch (error) {
      requestKey.current.failed(error);
      toast.error(errorMessage(error, 'No se ha podido añadir la plantilla.'));
    } finally {
      setImportingId(null);
    }
  };

  /** El mazo que ya salió de esta plantilla, mientras conserve su nombre. */
  const owned = (template: TemplateDeck) => decks.find((deck) => deck.name === template.name);
  const categories = [...new Set(templates.map((template) => template.category ?? ''))];

  return (
    <div className="fade-in templates-page">
      {isError ? (
        <div role="alert" className="card page-state">
          <h2>No se han podido cargar las plantillas</h2>
          <button className="sheet-action sheet-action--primary" onClick={() => refetch()}>
            Reintentar
          </button>
        </div>
      ) : loading ? (
        <div className="paper-sheet row-list" role="status" aria-label="Cargando plantillas">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="row-item">
              <Skeleton className="h-5 w-3/4" />
            </div>
          ))}
        </div>
      ) : templates.length === 0 ? (
        <div className="card page-state">
          <h2>No hay plantillas disponibles</h2>
        </div>
      ) : (
        categories.map((category) => (
          <section key={category}>
            {category && <h2 className="row-list-title">{category}</h2>}
            <ul className="paper-sheet row-list">
              {templates
                .filter((template) => (template.category ?? '') === category)
                .map((template) => (
                  <li key={template.id} className="row-item">
                    {getCategoryIcon(template.icon, template.category)}
                    <div>
                      <h3>{template.name}</h3>
                      {template.cardCount !== undefined && (
                        <small>{cardsText(template.cardCount)}</small>
                      )}
                    </div>
                    {owned(template) ? (
                      <Button variant="outline" asChild>
                        <Link
                          to={`/hub/${owned(template)!.id}`}
                          aria-label={`Abrir ${template.name}`}
                        >
                          Abrir
                        </Link>
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        onClick={() => handleImportTemplate(template.id)}
                        disabled={importingId !== null}
                        aria-label={`${importingId === template.id ? 'Añadiendo' : 'Añadir'} ${template.name}`}
                      >
                        {/* El botón no cambia de ancho: movería el nombre y la lista. */}
                        <span className={importingId === template.id ? 'invisible' : undefined}>
                          Añadir
                        </span>
                        {importingId === template.id && (
                          <Loader2 className="absolute animate-spin" aria-hidden="true" />
                        )}
                      </Button>
                    )}
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
