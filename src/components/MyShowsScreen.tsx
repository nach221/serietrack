import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Search,
  Star,
  Tv,
  X,
  XCircle,
} from 'lucide-react';
import type { ShowListStatus, TrackedShow } from '../types';
import {
  formatEpisodeCode,
  getLocalTodayKey,
  isEpisodeAired,
  isEpisodeTba,
  isEpisodeUnaired,
} from '../utils/episodes';

export type ShowsCategory =
  | 'watching'
  | 'tba'
  | 'watchlist'
  | 'all'
  | 'completed'
  | 'favorites'
  | 'dropped';

interface MyShowsScreenProps {
  shows: TrackedShow[];
  expandedCategory: ShowsCategory | null;
  onCategoryChange: (category: ShowsCategory | null) => void;
  onOpenShow: (showId: number) => void;
  onQuickWatchNext: (showId: number, episodeId: number) => void;
  onToggleFavorite: (showId: number) => void;
  onGoToSearch: () => void;
}

interface EnrichedShow {
  show: TrackedShow;
  total: number;
  watched: number;
  tbaCount: number;
  nextEpisode: TrackedShow['episodes'][number] | null;
  nextUpcoming: TrackedShow['episodes'][number] | null;
  isComplete: boolean;
  percent: number;
  isEnded: boolean;
  listStatus: ShowListStatus;
  isFavorite: boolean;
  latestAiredDate: string;
}

const CATEGORY_LABELS: Record<ShowsCategory, string> = {
  watching: 'Pendientes',
  tba: 'Sin fecha',
  watchlist: 'Interés',
  all: 'Todas',
  completed: 'Al día',
  favorites: 'Favoritas',
  dropped: 'Abandonadas',
};

const CAROUSEL_LIMIT = 6;

function formatShortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(y, (m || 1) - 1, d || 1));
}

export function MyShowsScreen({
  shows,
  expandedCategory,
  onCategoryChange,
  onOpenShow,
  onQuickWatchNext,
  onToggleFavorite,
  onGoToSearch,
}: MyShowsScreenProps) {
  const [localQuery, setLocalQuery] = useState('');

  const enriched = useMemo<EnrichedShow[]>(() => {
    const todayKey = getLocalTodayKey();
    const list = shows.map((show) => {
      const watchedSet = new Set(show.watchedIds);
      const airedEpisodes = show.episodes.filter((ep) => isEpisodeAired(ep, todayKey));
      const tbaCount = show.episodes.filter((ep) => isEpisodeTba(ep)).length;
      const total = airedEpisodes.length;
      const watched = airedEpisodes.filter((ep) => watchedSet.has(ep.id)).length;
      const nextEpisode = airedEpisodes.find((ep) => !watchedSet.has(ep.id)) ?? null;
      const nextUpcoming = show.episodes.find((ep) => isEpisodeUnaired(ep, todayKey)) ?? null;
      const isComplete = total > 0 && watched >= total;
      const percent = total > 0 ? Math.round((watched / total) * 100) : 0;
      const isEnded = show.status?.toLowerCase() === 'ended';
      const listStatus: ShowListStatus = show.listStatus ?? 'active';
      const isFavorite = Boolean(show.isFavorite);
      let latestAiredDate = '';
      for (const ep of airedEpisodes) {
        if (ep.airdate && ep.airdate > latestAiredDate) {
          latestAiredDate = ep.airdate;
        }
      }
      return {
        show,
        total,
        watched,
        tbaCount,
        nextEpisode,
        nextUpcoming,
        isComplete,
        percent,
        isEnded,
        listStatus,
        isFavorite,
        latestAiredDate,
      };
    });

    return list.sort((a, b) => {
      const rank = (item: EnrichedShow) => {
        if (item.listStatus === 'dropped') return 2;
        if (item.total > 0 && !item.isComplete) return 1;
        return 0;
      };
      const rankDiff = rank(a) - rank(b);
      if (rankDiff !== 0) return rankDiff;
      if (a.isEnded !== b.isEnded) return a.isEnded ? 1 : -1;
      if (a.latestAiredDate !== b.latestAiredDate) {
        return b.latestAiredDate.localeCompare(a.latestAiredDate);
      }
      return a.show.name.localeCompare(b.show.name);
    });
  }, [shows]);

  const buckets = useMemo(() => {
    return {
      watching: enriched.filter((e) => e.listStatus === 'active' && e.total > 0 && !e.isComplete),
      tba: enriched.filter(
        (e) => e.listStatus === 'active' && (e.tbaCount > 0 || e.total === 0)
      ),
      watchlist: enriched.filter((e) => e.listStatus === 'watchlist'),
      all: enriched.filter((e) => e.listStatus !== 'watchlist'),
      completed: enriched.filter((e) => e.listStatus === 'active' && e.isComplete),
      favorites: enriched.filter((e) => e.isFavorite),
      dropped: enriched.filter((e) => e.listStatus === 'dropped'),
    };
  }, [enriched]);

  const searchMatches = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    if (!q) return [];
    const pool = expandedCategory ? buckets[expandedCategory] : enriched;
    return pool.filter(
      (e) =>
        e.show.name.toLowerCase().includes(q) ||
        (e.show.network?.toLowerCase().includes(q) ?? false) ||
        e.show.genres.some((g) => g.toLowerCase().includes(q))
    );
  }, [enriched, buckets, expandedCategory, localQuery]);

  function renderFullCard(item: EnrichedShow) {
    const {
      show,
      total,
      watched,
      tbaCount,
      nextEpisode,
      nextUpcoming,
      isComplete,
      percent,
      isEnded,
      listStatus,
      isFavorite,
      latestAiredDate,
    } = item;

    return (
      <div
        key={show.id}
        role="button"
        tabIndex={0}
        className="show-card"
        onClick={() => onOpenShow(show.id)}
        onKeyDown={(e) => e.key === 'Enter' && onOpenShow(show.id)}
      >
        {show.image ? (
          <img
            src={show.image}
            alt={show.name}
            className="poster"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="poster-placeholder">{show.name.slice(0, 1).toUpperCase()}</div>
        )}

        <div className="card-body">
          <div className="card-title-row">
            <div className="card-title-wrap">
              <span className="card-title">{show.name}</span>
              <button
                type="button"
                className={`card-fav-btn ${isFavorite ? 'active' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(show.id);
                }}
                title={isFavorite ? 'Quitar de favoritas' : 'Marcar como favorita'}
                aria-label={isFavorite ? 'Quitar de favoritas' : 'Marcar como favorita'}
              >
                <Star size={14} fill={isFavorite ? '#38bdf8' : 'none'} />
              </button>
            </div>
            {listStatus === 'dropped' ? (
              <span className="badge-status dropped">Abandonada</span>
            ) : listStatus === 'watchlist' ? (
              <span className="badge-status watchlist">Interés</span>
            ) : nextEpisode ? (
              <button
                type="button"
                className="quick-add-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickWatchNext(show.id, nextEpisode.id);
                }}
                title="Marcar siguiente capítulo como visto"
              >
                <Check size={14} /> {formatEpisodeCode(nextEpisode)}
              </button>
            ) : total === 0 && tbaCount > 0 ? (
              <span className="badge-status watchlist">Sin fecha</span>
            ) : (
              <span className="badge-following">
                <Check size={13} /> Al día
              </span>
            )}
          </div>

          <div className="card-meta" style={{ fontSize: '0.73rem' }}>
            <span style={{ color: isEnded ? '#64748b' : '#38bdf8', fontWeight: 600 }}>
              {isEnded ? 'Finalizada' : 'En emisión'}
            </span>
            {latestAiredDate && (
              <span>
                • Último: {formatShortDate(latestAiredDate)} {latestAiredDate.slice(0, 4)}
              </span>
            )}
            {tbaCount > 0 && <span>• {tbaCount} sin fecha</span>}
          </div>

          {nextEpisode ? (
            <p className="next-ep-label">
              Siguiente: {formatEpisodeCode(nextEpisode)} · {nextEpisode.name}
            </p>
          ) : nextUpcoming && nextUpcoming.airdate ? (
            <p
              className="next-ep-label"
              style={{
                color: '#22d3ee',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Calendar size={12} /> Próximo estreno: {formatEpisodeCode(nextUpcoming)} (
              {formatShortDate(nextUpcoming.airdate)})
            </p>
          ) : (
            <p className="next-ep-label" style={{ color: '#22d3ee' }}>
              {isComplete ? '¡Capítulos emitidos al día!' : 'Sin capítulos emitidos aún'}
            </p>
          )}

          <div className="progress-row">
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${percent}%` }} />
            </div>
            <span className="progress-text">
              {watched}/{total} ({percent}%)
            </span>
          </div>
        </div>
      </div>
    );
  }

  function renderCarouselSection(
    category: ShowsCategory,
    title: string,
    items: EnrichedShow[],
    badgeMode: 'episode' | 'tba' | 'watchlist' | 'status'
  ) {
    if (items.length === 0) return null;
    const previewItems = items.slice(0, CAROUSEL_LIMIT);

    return (
      <div key={category} className="carousel-section">
        <div className="section-header">
          <div className="section-title-group">
            <h2 className="section-title">{title}</h2>
            <span className="section-count-pill">{items.length}</span>
          </div>
          <button
            type="button"
            className="section-see-all"
            onClick={() => {
              setLocalQuery('');
              onCategoryChange(category);
            }}
          >
            Ver todo <ChevronRight size={16} />
          </button>
        </div>

        <div className="carousel-track">
          {previewItems.map((item) => {
            const { show, nextEpisode, tbaCount, percent, listStatus, isFavorite } = item;
            let badgeText = '';
            if (badgeMode === 'episode' && nextEpisode) {
              badgeText = `E${String(nextEpisode.number).padStart(2, '0')}`;
            } else if (badgeMode === 'tba') {
              badgeText = tbaCount > 0 ? `${tbaCount} TBA` : 'TBA';
            } else if (badgeMode === 'watchlist') {
              badgeText = show.premiered ? show.premiered.slice(0, 4) : 'Interés';
            } else if (listStatus === 'dropped') {
              badgeText = 'Aband.';
            } else if (nextEpisode) {
              badgeText = `E${String(nextEpisode.number).padStart(2, '0')}`;
            } else {
              badgeText = 'Al día';
            }

            const subLabel =
              badgeMode === 'episode' && nextEpisode
                ? formatEpisodeCode(nextEpisode)
                : badgeMode === 'tba'
                  ? `${tbaCount} sin fecha`
                  : show.network || (show.premiered ? show.premiered.slice(0, 4) : 'Serie');

            return (
              <button
                key={show.id}
                type="button"
                className="carousel-card"
                onClick={() => onOpenShow(show.id)}
              >
                <div className="carousel-poster-wrap">
                  {show.image ? (
                    <img
                      src={show.image}
                      alt={show.name}
                      className="carousel-poster"
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <div className="carousel-poster carousel-poster-fallback">
                      {show.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}

                  <div className="carousel-poster-gradient" />

                  {isFavorite && (
                    <span className="carousel-fav-dot" aria-label="Favorita">
                      <Star size={11} fill="#38bdf8" color="#38bdf8" />
                    </span>
                  )}

                  <span
                    className={`carousel-badge ${
                      listStatus === 'dropped' ? 'dropped' : ''
                    }`}
                  >
                    {badgeText}
                  </span>

                  {percent > 0 && (
                    <div className="carousel-progress-bar">
                      <div
                        className="carousel-progress-fill"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  )}
                </div>

                <span className="carousel-title">{show.name}</span>
                <span className="carousel-sub">{subLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Expanded "Ver todo" view for a single category
  if (expandedCategory) {
    const categoryItems = localQuery.trim() ? searchMatches : buckets[expandedCategory];
    return (
      <section className="screen">
        <div className="top-header">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setLocalQuery('');
              onCategoryChange(null);
            }}
          >
            <ArrowLeft size={16} /> Volver
          </button>
          <span className="section-count-pill">{buckets[expandedCategory].length} series</span>
        </div>

        <div>
          <h1 className="brand-title">
            {CATEGORY_LABELS[expandedCategory]}
            <span className="brand-dot">.</span>
          </h1>
        </div>

        <div className="search-bar" style={{ padding: '10px 13px' }}>
          <Search size={17} color="#38bdf8" />
          <input
            type="search"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder={`Filtrar en ${CATEGORY_LABELS[expandedCategory].toLowerCase()}...`}
            aria-label="Filtrar categoría"
          />
          {localQuery && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setLocalQuery('')}
              aria-label="Limpiar filtro"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {categoryItems.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">
              {localQuery.trim()
                ? `Sin coincidencias para “${localQuery.trim()}”`
                : 'No hay series en esta categoría'}
            </div>
            <p className="empty-desc">
              {localQuery.trim()
                ? 'Prueba con otro título o limpia el filtro.'
                : 'Cuando marques series en esta categoría aparecerán aquí.'}
            </p>
          </div>
        ) : (
          <div className="cards-list">{categoryItems.map(renderFullCard)}</div>
        )}
      </section>
    );
  }

  // Main Home screen
  return (
    <section className="screen">
      <div className="brand-banner">
        <div className="brand-banner-glow" />
        <div className="brand-banner-top">
          <img src="/opossum-logo.png" alt="SerieTrack logo" className="brand-logo" />
          <div className="brand-banner-text">
            <h1 className="brand-title">
              Serie<span className="brand-dot">Track</span>
            </h1>
            <p className="subtitle">Tu seguimiento rápido de series por capítulos</p>
          </div>
        </div>
      </div>

      {shows.length > 0 && (
        <div className="search-bar" style={{ padding: '10px 13px' }}>
          <Search size={17} color="#38bdf8" />
          <input
            type="search"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="Filtrar en mis series..."
            aria-label="Filtrar en mis series"
          />
          {localQuery && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setLocalQuery('')}
              aria-label="Limpiar filtro"
            >
              <X size={16} />
            </button>
          )}
        </div>
      )}

      {shows.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Tv size={26} />
          </div>
          <div className="empty-title">Aún no sigues ninguna serie</div>
          <p className="empty-desc">
            Busca tus series favoritas o importa una lista `.txt` desde Ajustes.
          </p>
          <button type="button" className="btn-primary" onClick={onGoToSearch}>
            <Search size={16} /> Buscar primera serie
          </button>
        </div>
      ) : localQuery.trim() ? (
        searchMatches.length === 0 ? (
          <div className="empty-state">
            <div className="empty-title">Sin coincidencias para “{localQuery.trim()}”</div>
            <p className="empty-desc">Prueba con otro título, género o cadena.</p>
          </div>
        ) : (
          <div className="cards-list">{searchMatches.map(renderFullCard)}</div>
        )
      ) : (
        <>
          {renderCarouselSection('watching', 'Pendientes', buckets.watching, 'episode')}
          {renderCarouselSection('tba', 'Sin fecha', buckets.tba, 'tba')}
          {renderCarouselSection('watchlist', 'Interés', buckets.watchlist, 'watchlist')}
          {renderCarouselSection('all', 'Todas', buckets.all, 'status')}

          <div className="compact-sections-list">
            <button
              type="button"
              className="compact-section-row"
              onClick={() => onCategoryChange('completed')}
            >
              <div className="compact-section-left">
                <span className="compact-section-icon">
                  <CheckCircle2 size={18} color="#22d3ee" />
                </span>
                <div>
                  <div className="compact-section-title">Al día</div>
                  <div className="compact-section-sub">
                    {buckets.completed.length}{' '}
                    {buckets.completed.length === 1 ? 'serie completada' : 'series completadas'}
                  </div>
                </div>
              </div>
              <span className="section-see-all">
                Ver todo <ChevronRight size={16} />
              </span>
            </button>

            <button
              type="button"
              className="compact-section-row"
              onClick={() => onCategoryChange('favorites')}
            >
              <div className="compact-section-left">
                <span className="compact-section-icon">
                  <Star size={18} color="#38bdf8" fill="rgba(56, 189, 248, 0.3)" />
                </span>
                <div>
                  <div className="compact-section-title">Favoritas</div>
                  <div className="compact-section-sub">
                    {buckets.favorites.length}{' '}
                    {buckets.favorites.length === 1 ? 'serie marcada' : 'series marcadas'}
                  </div>
                </div>
              </div>
              <span className="section-see-all">
                Ver todo <ChevronRight size={16} />
              </span>
            </button>

            <button
              type="button"
              className="compact-section-row"
              onClick={() => onCategoryChange('dropped')}
            >
              <div className="compact-section-left">
                <span className="compact-section-icon dropped">
                  <XCircle size={18} color="#f87171" />
                </span>
                <div>
                  <div className="compact-section-title">Abandonadas</div>
                  <div className="compact-section-sub">
                    {buckets.dropped.length}{' '}
                    {buckets.dropped.length === 1 ? 'serie abandonada' : 'series abandonadas'}
                  </div>
                </div>
              </div>
              <span className="section-see-all">
                Ver todo <ChevronRight size={16} />
              </span>
            </button>
          </div>
        </>
      )}
    </section>
  );
}
