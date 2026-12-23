import { useMemo, useState } from 'react';
import { Calendar, Check, ChevronDown, Search, Star, Tv, X } from 'lucide-react';
import type { ShowListStatus, TrackedShow } from '../types';
import {
  formatEpisodeCode,
  getLocalTodayKey,
  isEpisodeAired,
  isEpisodeTba,
  isEpisodeUnaired,
} from '../utils/episodes';

export type ShowsFilterMode =
  | 'all'
  | 'watching'
  | 'completed'
  | 'tba'
  | 'dropped'
  | 'watchlist'
  | 'favorites';

interface MyShowsScreenProps {
  shows: TrackedShow[];
  activeFilter: ShowsFilterMode;
  onFilterChange: (filter: ShowsFilterMode) => void;
  onOpenShow: (showId: number) => void;
  onQuickWatchNext: (showId: number, episodeId: number) => void;
  onToggleFavorite: (showId: number) => void;
  onGoToSearch: () => void;
}

function formatShortDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(y, (m || 1) - 1, d || 1));
}

export function MyShowsScreen({
  shows,
  activeFilter,
  onFilterChange,
  onOpenShow,
  onQuickWatchNext,
  onToggleFavorite,
  onGoToSearch,
}: MyShowsScreenProps) {
  const [localQuery, setLocalQuery] = useState('');

  const enriched = useMemo(() => {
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
      const rank = (item: typeof a) => {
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

  const counts = useMemo(() => {
    return {
      all: enriched.filter((e) => e.listStatus !== 'watchlist').length,
      watching: enriched.filter((e) => e.listStatus === 'active' && e.total > 0 && !e.isComplete)
        .length,
      completed: enriched.filter((e) => e.listStatus === 'active' && e.isComplete).length,
      tba: enriched.filter((e) => e.listStatus === 'active' && (e.tbaCount > 0 || e.total === 0))
        .length,
      dropped: enriched.filter((e) => e.listStatus === 'dropped').length,
      watchlist: enriched.filter((e) => e.listStatus === 'watchlist').length,
      favorites: enriched.filter((e) => e.isFavorite).length,
    };
  }, [enriched]);

  const visible = useMemo(() => {
    let base = enriched;
    switch (activeFilter) {
      case 'watching':
        base = enriched.filter((e) => e.listStatus === 'active' && e.total > 0 && !e.isComplete);
        break;
      case 'completed':
        base = enriched.filter((e) => e.listStatus === 'active' && e.isComplete);
        break;
      case 'tba':
        base = enriched.filter(
          (e) => e.listStatus === 'active' && (e.tbaCount > 0 || e.total === 0)
        );
        break;
      case 'dropped':
        base = enriched.filter((e) => e.listStatus === 'dropped');
        break;
      case 'watchlist':
        base = enriched.filter((e) => e.listStatus === 'watchlist');
        break;
      case 'favorites':
        base = enriched.filter((e) => e.isFavorite);
        break;
      default:
        base = enriched.filter((e) => e.listStatus !== 'watchlist');
        break;
    }

    const q = localQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (e) =>
        e.show.name.toLowerCase().includes(q) ||
        (e.show.network?.toLowerCase().includes(q) ?? false) ||
        e.show.genres.some((g) => g.toLowerCase().includes(q))
    );
  }, [enriched, activeFilter, localQuery]);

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
        <div className="home-controls">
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

          <div className="tabs-bar">
            <div className="filter-select-wrap">
              <select
                className="filter-select"
                value={activeFilter}
                onChange={(e) => onFilterChange(e.target.value as ShowsFilterMode)}
                aria-label="Categoría de series"
              >
                <option value="all">Todas ({counts.all})</option>
                <option value="watching">Pendientes ({counts.watching})</option>
                <option value="completed">Al día ({counts.completed})</option>
                <option value="tba">Sin fecha ({counts.tba})</option>
                <option value="dropped">Abandonadas ({counts.dropped})</option>
                <option value="watchlist">Interés ({counts.watchlist})</option>
                <option value="favorites">Favoritas ({counts.favorites})</option>
              </select>
              <ChevronDown size={17} className="filter-select-icon" />
            </div>

            <button
              type="button"
              className={`fav-tab-btn ${activeFilter === 'favorites' ? 'active' : ''}`}
              onClick={() => onFilterChange(activeFilter === 'favorites' ? 'all' : 'favorites')}
              title="Favoritas"
              aria-label={`Favoritas (${counts.favorites})`}
            >
              <Star
                size={18}
                fill={
                  activeFilter === 'favorites'
                    ? '#38bdf8'
                    : counts.favorites > 0
                      ? 'rgba(56, 189, 248, 0.35)'
                      : 'none'
                }
              />
            </button>
          </div>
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
      ) : visible.length === 0 ? (
        <div className="empty-state">
          <div className="empty-title">
            {localQuery.trim()
              ? `Sin coincidencias para “${localQuery.trim()}”`
              : 'No hay series en esta categoría'}
          </div>
          <p className="empty-desc">
            {localQuery.trim()
              ? 'Prueba otro término o borra el filtro.'
              : 'Cambia la categoría en el desplegable o añade nuevas series desde Buscar.'}
          </p>
        </div>
      ) : (
        <div className="cards-list">
          {visible.map(
            ({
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
            }) => (
              <div
                key={show.id}
                role="button"
                tabIndex={0}
                className="show-card"
                onClick={() => onOpenShow(show.id)}
                onKeyDown={(e) => e.key === 'Enter' && onOpenShow(show.id)}
              >
                {show.image ? (
                  <img src={show.image} alt={show.name} className="poster" loading="lazy" />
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
            )
          )}
        </div>
      )}
    </section>
  );
}
