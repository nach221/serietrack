import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Flame,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  fetchTmdbRecommendationsForLibrary,
  fetchTmdbTrending,
  searchTmdbShows,
} from '../api/tmdb';
import { searchShows } from '../api/tvmaze';
import type { ShowSummary, TrackedShow } from '../types';

interface SearchScreenProps {
  shows: TrackedShow[];
  trackedIds: Set<number>;
  recentSearches: string[];
  tmdbKey: string;
  onAddShow: (show: ShowSummary) => Promise<void>;
  onOpenShow: (showId: number) => void;
  onSaveRecent: (query: string) => void;
  onGoToSettings: () => void;
}

const DEBOUNCE_MS = 380;
type DiscoverMode = 'trending' | 'recommended';

export function SearchScreen({
  shows,
  trackedIds,
  recentSearches,
  tmdbKey,
  onAddShow,
  onOpenShow,
  onSaveRecent,
  onGoToSettings,
}: SearchScreenProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ShowSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<number | null>(null);

  const [discoverMode, setDiscoverMode] = useState<DiscoverMode | null>(null);
  const [trending, setTrending] = useState<ShowSummary[]>([]);
  const [recommended, setRecommended] = useState<ShowSummary[]>([]);
  const [discoverLoading, setDiscoverLoading] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const useTmdb = tmdbKey.trim().length > 0;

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
        const items = useTmdb
          ? await searchTmdbShows(trimmed, tmdbKey, controller.signal)
          : await searchShows(trimmed, controller.signal);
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
  }, [query, tmdbKey, useTmdb]);

  useEffect(() => {
    if (!useTmdb || !discoverMode) {
      return;
    }
    if (discoverMode === 'trending' && trending.length > 0) return;
    if (discoverMode === 'recommended' && recommended.length > 0) return;

    let cancelled = false;
    setDiscoverLoading(true);

    const request =
      discoverMode === 'trending'
        ? fetchTmdbTrending(tmdbKey)
        : fetchTmdbRecommendationsForLibrary(shows, tmdbKey);

    request
      .then((list) => {
        if (cancelled) return;
        if (discoverMode === 'trending') setTrending(list);
        else setRecommended(list);
      })
      .catch(() => {
        if (cancelled) return;
        if (discoverMode === 'trending') setTrending([]);
        else setRecommended([]);
      })
      .finally(() => {
        if (!cancelled) setDiscoverLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [useTmdb, tmdbKey, discoverMode, shows.length, trending.length, recommended.length]);

  async function handleFollow(e: React.MouseEvent, show: ShowSummary) {
    e.stopPropagation();
    if (trackedIds.has(show.id)) {
      onOpenShow(show.id);
      return;
    }
    setAddingId(show.id);
    try {
      await onAddShow(show);
    } finally {
      setAddingId(null);
    }
  }

  function renderShowCard(show: ShowSummary) {
    const isFollowing = trackedIds.has(show.id);
    const isAdding = addingId === show.id;
    const year = show.premiered ? show.premiered.slice(0, 4) : null;

    return (
      <div
        key={`${show.source ?? 'tvmaze'}-${show.id}`}
        role="button"
        tabIndex={0}
        className="show-card"
        onClick={() =>
          isFollowing
            ? onOpenShow(show.id)
            : void handleFollow({ stopPropagation: () => {} } as React.MouseEvent, show)
        }
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            if (isFollowing) onOpenShow(show.id);
            else void handleFollow({ stopPropagation: () => {} } as React.MouseEvent, show);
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
                onClick={(e) => void handleFollow(e, show)}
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
  }

  const activeDiscoverList = discoverMode === 'trending' ? trending : recommended;

  return (
    <section className="screen">
      <div className="top-header">
        <div>
          <h1 className="brand-title">
            Buscar series<span className="brand-dot">.</span>
          </h1>
          <p className="subtitle">
            {useTmdb
              ? 'Conectado a TMDB en español'
              : 'Usando TVMaze (configura TMDB en Ajustes para español)'}
          </p>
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

      {!query.trim() && useTmdb && (
        <>
          <div className="chips-row">
            <button
              type="button"
              className={`chip ${discoverMode === 'trending' ? 'active' : ''}`}
              onClick={() =>
                setDiscoverMode((prev) => (prev === 'trending' ? null : 'trending'))
              }
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Flame size={14} /> Tendencias
            </button>
            <button
              type="button"
              className={`chip ${discoverMode === 'recommended' ? 'active' : ''}`}
              onClick={() =>
                setDiscoverMode((prev) => (prev === 'recommended' ? null : 'recommended'))
              }
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Sparkles size={14} /> Para ti
            </button>
          </div>

          {!discoverMode ? (
            <div className="empty-state">
              <div className="empty-icon">
                <Search size={24} />
              </div>
              <div className="empty-title">Busca nuevas series</div>
              <p className="empty-desc">
                Escribe un título arriba o pulsa <strong>Tendencias</strong> /{' '}
                <strong>Para ti</strong> cuando quieras descubrir recomendaciones.
              </p>
            </div>
          ) : discoverLoading ? (
            <div className="cards-list">
              <div className="skeleton-card" />
              <div className="skeleton-card" />
              <div className="skeleton-card" />
            </div>
          ) : activeDiscoverList.length === 0 ? (
            <div className="empty-state">
              <div className="empty-title">
                {discoverMode === 'recommended'
                  ? 'Sin recomendaciones todavía'
                  : 'No se pudieron cargar tendencias'}
              </div>
              <p className="empty-desc">
                {discoverMode === 'recommended'
                  ? 'Marca alguna serie como favorita para afinar tus recomendaciones.'
                  : 'Revisa tu conexión o la clave de TMDB en Ajustes.'}
              </p>
            </div>
          ) : (
            <div className="cards-list">{activeDiscoverList.map(renderShowCard)}</div>
          )}
        </>
      )}

      {!query.trim() && !useTmdb && (
        <div className="empty-state">
          <div className="empty-icon">
            <Sparkles size={24} />
          </div>
          <div className="empty-title">Activa español, tendencias y recomendaciones</div>
          <p className="empty-desc">
            Añade tu clave gratuita de TMDB en Ajustes para desbloquear sinopsis en español, tendencias semanales y recomendaciones según tus favoritas.
          </p>
          <button type="button" className="btn-primary" onClick={onGoToSettings}>
            Configurar TMDB
          </button>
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

      {results.length > 0 && <div className="cards-list">{results.map(renderShowCard)}</div>}
    </section>
  );
}
