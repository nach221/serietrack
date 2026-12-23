import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Plus, Search, Star, X } from 'lucide-react';
import { searchShows } from '../api/tvmaze';
import type { ShowSummary } from '../types';

interface SearchScreenProps {
  trackedIds: Set<number>;
  recentSearches: string[];
  onAddShow: (showId: number) => Promise<void>;
  onOpenShow: (showId: number) => void;
  onSaveRecent: (query: string) => void;
}

const DEBOUNCE_MS = 380;

export function SearchScreen({
  trackedIds,
  recentSearches,
  onAddShow,
  onOpenShow,
  onSaveRecent,
}: SearchScreenProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ShowSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const items = await searchShows(trimmed, controller.signal);
        setResults(items);
        if (items.length > 0 && trimmed.length >= 2) {
          onSaveRecent(trimmed);
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError('No se pudo conectar con la búsqueda. Revisa tu conexión.');
        }
      } finally {
        setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  async function handleFollow(e: React.MouseEvent, showId: number) {
    e.stopPropagation();
    if (trackedIds.has(showId)) {
      onOpenShow(showId);
      return;
    }
    setAddingId(showId);
    try {
      await onAddShow(showId);
    } finally {
      setAddingId(null);
    }
  }

  return (
    <section className="screen">
      <div className="top-header">
        <div>
          <h1 className="brand-title">
            Buscar series<span className="brand-dot">.</span>
          </h1>
          <p className="subtitle">Encuentra series y añádelas a tu seguimiento local</p>
        </div>
      </div>

      <div className="search-bar-wrap">
        <div className="search-bar">
          <Search size={18} color="#38bdf8" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Breaking Bad, Severance, Dark..."
            aria-label="Buscar series"
          />
          {loading && <Loader2 size={17} color="#38bdf8" className="spin" />}
          {query && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Limpiar búsqueda"
            >
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      {!query.trim() && recentSearches.length > 0 && (
        <div className="recent-row">
          <span className="recent-label">Búsquedas recientes</span>
          <div className="chips-row">
            {recentSearches.map((item) => (
              <button
                key={item}
                type="button"
                className="chip"
                onClick={() => setQuery(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      )}

      {!query.trim() && (
        <div className="empty-state">
          <div className="empty-icon">
            <Search size={24} />
          </div>
          <div className="empty-title">Explora tu próxima serie</div>
          <p className="empty-desc">
            La búsqueda es automática al escribir (con pausa de {DEBOUNCE_MS} ms para ahorrar peticiones).
          </p>
        </div>
      )}

      {error && (
        <div className="panel-card" style={{ borderColor: 'rgba(248, 113, 113, 0.4)' }}>
          <p style={{ color: '#f87171', fontSize: '0.88rem' }}>{error}</p>
        </div>
      )}

      {loading && results.length === 0 && query.trim() && (
        <div className="cards-list">
          <div className="skeleton-card" />
          <div className="skeleton-card" />
          <div className="skeleton-card" />
        </div>
      )}

      {!loading && query.trim() && !error && results.length === 0 && (
        <div className="empty-state">
          <div className="empty-title">Sin resultados para “{query.trim()}”</div>
          <p className="empty-desc">Prueba con el título original en inglés o un nombre más corto.</p>
        </div>
      )}

      {results.length > 0 && (
        <div className="cards-list">
          {results.map((show) => {
            const isFollowing = trackedIds.has(show.id);
            const isAdding = addingId === show.id;
            const year = show.premiered ? show.premiered.slice(0, 4) : null;

            return (
              <div
                key={show.id}
                role="button"
                tabIndex={0}
                className="show-card"
                onClick={() => (isFollowing ? onOpenShow(show.id) : void handleFollow({ stopPropagation: () => {} } as React.MouseEvent, show.id))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (isFollowing) onOpenShow(show.id);
                    else void handleFollow({ stopPropagation: () => {} } as React.MouseEvent, show.id);
                  }
                }}
              >
                {show.image ? (
                  <img src={show.image} alt={show.name} className="poster" loading="lazy" />
                ) : (
                  <div className="poster-placeholder">{show.name.slice(0, 1).toUpperCase()}</div>
                )}

                <div className="card-body">
                  <div className="card-title-row">
                    <span className="card-title">{show.name}</span>
                    {isFollowing ? (
                      <span className="badge-following">
                        <Check size={13} /> Siguiendo
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn-primary"
                        style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                        disabled={isAdding}
                        onClick={(e) => void handleFollow(e, show.id)}
                      >
                        <Plus size={14} />
                        {isAdding ? 'Añadiendo…' : 'Seguir'}
                      </button>
                    )}
                  </div>

                  <div className="card-meta">
                    {year && <span>{year}</span>}
                    {show.network && <span>• {show.network}</span>}
                    {show.rating !== null && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#38bdf8' }}>
                        <Star size={12} fill="#38bdf8" /> {show.rating.toFixed(1)}
                      </span>
                    )}
                  </div>

                  {show.summary && <p className="card-summary">{show.summary}</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
