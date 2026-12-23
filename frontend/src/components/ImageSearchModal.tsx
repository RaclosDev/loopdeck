import { useState, useRef, useEffect, useCallback } from 'react';
import { Dialog, DialogContent, DialogTitle } from './ui/dialog';
import { findImages, type ImageResult } from '../utils/imageSearch';

interface ImageSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (image: ImageResult) => void;
  initialQuery?: string;
  /** Título del diálogo; por defecto «Buscar imagen». */
  title?: string;
}

export default function ImageSearchModal({
  isOpen,
  onClose,
  onSelect,
  initialQuery = '',
  title = 'Buscar imagen',
}: ImageSearchModalProps) {
  const [query, setQuery] = useState<string>('');
  const [results, setResults] = useState<ImageResult[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<AbortController | null>(null);

  /** Pueden fallar varias antes de que se repinte la lista. */
  const broken = useRef(new Set<string>());

  const handleSearch = useCallback(async (searchQuery: string) => {
    if (!searchQuery.trim()) return;

    searchRef.current?.abort();
    const controller = new AbortController();
    searchRef.current = controller;
    setLoading(true);
    setError(null);
    setNotFound(false);
    setResults([]);
    broken.current.clear();
    try {
      const images = await findImages(searchQuery, controller.signal);
      if (controller.signal.aborted) return;
      setResults(images);
      if (images.length === 0) {
        setNotFound(true);
      }
    } catch {
      if (controller.signal.aborted) return;
      setError('No se han podido buscar imágenes. Comprueba tu conexión y vuelve a intentarlo.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  const dropBroken = (url: string) => {
    broken.current.add(url);
    setResults((now) => now.filter((image) => image.url !== url));
    if (results.every((image) => broken.current.has(image.url)))
      setError('Las imágenes no se han podido cargar. Vuelve a buscar.');
  };

  useEffect(() => () => searchRef.current?.abort(), []);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      if (initialQuery) {
        setQuery(initialQuery);
        handleSearch(initialQuery);
      } else {
        setTimeout(() => inputRef.current?.focus(), 100);
      }
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          onClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = '';
        window.removeEventListener('keydown', handleKeyDown);
      };
    } else {
      document.body.style.overflow = '';
      searchRef.current?.abort();
      setLoading(false);
      setQuery('');
      setResults([]);
      setError(null);
      setNotFound(false);
    }
  }, [isOpen, initialQuery, handleSearch, onClose]);

  const searchImages = (e: React.FormEvent) => {
    e.preventDefault();
    handleSearch(query);
  };

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="p-0 max-w-[700px]"
        // Con la búsqueda ya hecha no se enfoca el campo: el teclado del móvil taparía las fotos.
        onOpenAutoFocus={(event) => {
          if (!initialQuery) return;
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
        }}
      >
        <div
          className="animate-slide-up"
          style={{
            maxWidth: 700,
            width: '100%',
            padding: 0,
            maxHeight: 'min(90vh, 90dvh)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div className="modal-header" style={{ padding: '16px 56px 16px 20px', flexShrink: 0 }}>
            <DialogTitle className="modal-title">{title}</DialogTitle>
          </div>

          <div
            className="modal-body"
            style={{ padding: '0 20px 20px', overflowY: 'auto', flex: 1 }}
          >
            <form
              onSubmit={searchImages}
              style={{
                display: 'flex',
                gap: 10,
                marginBottom: 20,
                flexWrap: 'wrap',
                paddingTop: 16,
              }}
            >
              <input
                ref={inputRef}
                aria-label="Buscar imágenes"
                className="glass-input"
                type="text"
                placeholder="Buscar"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ flex: 1, minWidth: '150px' }}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading}
                style={{ whiteSpace: 'nowrap' }}
              >
                {loading ? <span className="spinner-sm" /> : 'Buscar'}
              </button>
            </form>

            {error && (
              <div
                role="alert"
                style={{
                  color: 'var(--color-danger)',
                  marginBottom: 16,
                  fontSize: '0.9rem',
                  padding: '10px 14px',
                  background: 'rgba(239,68,68,0.1)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid rgba(239,68,68,0.2)',
                }}
              >
                {error}
              </div>
            )}

            {notFound && !loading && (
              <p role="status" className="docx-notice">
                No hay imágenes con ese nombre. Prueba con otra palabra.
              </p>
            )}

            {loading && results.length === 0 && (
              <div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                <div
                  className="spinner-sm"
                  style={{ width: 32, height: 32, margin: '0 auto 12px', borderWidth: 3 }}
                />
                <p>Buscando imágenes…</p>
              </div>
            )}

            {results.length > 0 && (
              <>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: 12 }}>
                  {results.length} {results.length === 1 ? 'imagen' : 'imágenes'} · Toca la que
                  quieras usar. Fotos de Wikimedia Commons, con su autor y licencia.
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
                    gap: 10,
                  }}
                >
                  {results.map((img) => (
                    <div key={img.url} className="image-option">
                      <button
                        type="button"
                        className="image-candidate"
                        aria-label={`Seleccionar imagen: ${img.title}`}
                        title={img.title}
                        onClick={() => onSelect(img)}
                      >
                        <img
                          src={img.url}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          // Una que no carga aquí tampoco se vería en la tarjeta.
                          onError={() => dropBroken(img.url)}
                        />
                        <span className="image-candidate-title">{img.title}</span>
                      </button>
                      {img.credit && <p className="image-credit">{img.credit}</p>}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
