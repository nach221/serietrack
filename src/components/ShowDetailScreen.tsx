import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Plus,
  RefreshCw,
  Star,
  Trash2,
} from 'lucide-react';
import type { Episode, SeasonGroup, ShowListStatus, TrackedShow } from '../types';
import {
  formatEpisodeCode,
  getLocalTodayKey,
  isEpisodeAired,
  isEpisodeNotYetAired,
  isEpisodeTba,
} from '../utils/episodes';

interface PendingPrompt {
  target: Episode;
  firstUnwatched: Episode;
  unwatchedCount: number;
}

interface ShowDetailScreenProps {
  show: TrackedShow;
  isPreview?: boolean;
  onFollowFromPreview?: (status: ShowListStatus) => Promise<void>;
  onBack: () => void;
  onToggleEpisode: (showId: number, episodeId: number) => void;
  onToggleSeason: (showId: number, episodeIds: number[], markWatched: boolean) => void;
  onMarkUpToEpisode: (showId: number, targetEpisodeId: number) => void;
  onRefreshShow: (showId: number) => Promise<void>;
  onDeleteShow: (showId: number) => void;
  onToggleFavorite: (showId: number) => void;
  onSetListStatus: (showId: number, status: ShowListStatus) => void;
}

export function ShowDetailScreen({
  show,
  isPreview = false,
  onFollowFromPreview,
  onBack,
  onToggleEpisode,
  onToggleSeason,
  onMarkUpToEpisode,
  onRefreshShow,
  onDeleteShow,
  onToggleFavorite,
  onSetListStatus,
}: ShowDetailScreenProps) {
  const listStatus: ShowListStatus = show.listStatus ?? 'active';
  const [refreshing, setRefreshing] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<PendingPrompt | null>(null);

  const todayKey = useMemo(() => getLocalTodayKey(), []);
  const watchedSet = useMemo(() => new Set(show.watchedIds), [show.watchedIds]);

  const seasons = useMemo<SeasonGroup[]>(() => {
    const map = new Map<number, SeasonGroup>();
    for (const ep of show.episodes) {
      let group = map.get(ep.season);
      if (!group) {
        group = { season: ep.season, episodes: [], watchedCount: 0, totalCount: 0 };
        map.set(ep.season, group);
      }
      group.episodes.push(ep);
      if (isEpisodeAired(ep, todayKey)) {
        group.totalCount += 1;
        if (watchedSet.has(ep.id)) group.watchedCount += 1;
      }
    }
    return Array.from(map.values()).sort((a, b) => a.season - b.season);
  }, [show.episodes, watchedSet, todayKey]);

  const firstUnwatchedSeason = useMemo(() => {
    const pending = seasons.find((s) => s.watchedCount < s.totalCount);
    return pending?.season ?? seasons[0]?.season ?? 1;
  }, [seasons]);

  const [openSeasons, setOpenSeasons] = useState<Set<number>>(
    () => new Set([firstUnwatchedSeason])
  );

  const airedEpisodes = useMemo(
    () => show.episodes.filter((ep) => isEpisodeAired(ep, todayKey)),
    [show.episodes, todayKey]
  );
  const totalEpisodes = airedEpisodes.length;
  const totalWatched = airedEpisodes.filter((ep) => watchedSet.has(ep.id)).length;
  const percent = totalEpisodes > 0 ? Math.round((totalWatched / totalEpisodes) * 100) : 0;

  const nextPendingEpisode = useMemo(
    () => airedEpisodes.find((ep) => !watchedSet.has(ep.id)) ?? null,
    [airedEpisodes, watchedSet]
  );

  const nextEpisodeRowRef = useRef<HTMLDivElement | null>(null);
  const hasAutoScrolledForShowRef = useRef<number | null>(null);

  useEffect(() => {
    // Only run initial scroll logic once per opened show
    if (hasAutoScrolledForShowRef.current === show.id) return;
    hasAutoScrolledForShowRef.current = show.id;

    // Reset open season when switching shows
    setOpenSeasons(new Set([firstUnwatchedSeason]));

    const shouldJumpToPending = !isPreview && totalWatched > 0 && nextPendingEpisode !== null;

    if (!shouldJumpToPending) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }

    // Wait a frame so the accordion season is rendered before scrolling to the next pending episode
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    const frameId = window.requestAnimationFrame(() => {
      nextEpisodeRowRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [show.id, isPreview, totalWatched, nextPendingEpisode, firstUnwatchedSeason]);

  function toggleAccordion(seasonNum: number) {
    setOpenSeasons((prev) => {
      const next = new Set(prev);
      if (next.has(seasonNum)) next.delete(seasonNum);
      else next.add(seasonNum);
      return next;
    });
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefreshShow(show.id);
    } finally {
      setRefreshing(false);
    }
  }

  function handleEpisodeClick(ep: Episode) {
    if (isPreview) return;
    if (watchedSet.has(ep.id)) {
      onToggleEpisode(show.id, ep.id);
      return;
    }

    const targetIndex = show.episodes.findIndex((item) => item.id === ep.id);
    if (targetIndex <= 0) {
      onToggleEpisode(show.id, ep.id);
      return;
    }

    const previousUnwatched = show.episodes
      .slice(0, targetIndex)
      .filter((item) => isEpisodeAired(item, todayKey) && !watchedSet.has(item.id));

    if (previousUnwatched.length > 0) {
      setPendingPrompt({
        target: ep,
        firstUnwatched: previousUnwatched[0],
        unwatchedCount: previousUnwatched.length,
      });
      return;
    }

    onToggleEpisode(show.id, ep.id);
  }

  function formatEpCode(ep: Episode) {
    return formatEpisodeCode(ep);
  }

  return (
    <section className="screen">
      <div className="top-header" style={{ paddingTop: 2 }}>
        <button type="button" className="btn-secondary" onClick={onBack}>
          <ArrowLeft size={16} /> Volver
        </button>

        {!isPreview && (
          <div className="actions-row" style={{ gap: 8 }}>
            <button
              type="button"
              className={`icon-btn ${show.isFavorite ? 'fav-icon-active' : ''}`}
              onClick={() => onToggleFavorite(show.id)}
              title={show.isFavorite ? 'Quitar de favoritas' : 'Marcar como favorita'}
              aria-label={show.isFavorite ? 'Quitar de favoritas' : 'Marcar como favorita'}
            >
              <Star size={19} fill={show.isFavorite ? '#38bdf8' : 'none'} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              title="Actualizar capítulos"
              aria-label="Actualizar capítulos"
            >
              <RefreshCw size={18} />
            </button>
            <button
              type="button"
              className="icon-btn"
              style={{ color: '#f87171' }}
              onClick={() => {
                if (window.confirm(`¿Dejar de seguir "${show.name}" y borrar tu progreso?`)) {
                  onDeleteShow(show.id);
                }
              }}
              title="Eliminar serie"
              aria-label="Eliminar serie"
            >
              <Trash2 size={18} />
            </button>
          </div>
        )}
      </div>

      <div className="detail-hero">
        {show.image && <img src={show.image} alt="" className="detail-hero-bg" />}
        <div className="detail-hero-content">
          <div className="detail-main-row">
            {show.image ? (
              <img src={show.image} alt={show.name} className="detail-poster" />
            ) : (
              <div className="poster-placeholder" style={{ width: 92, height: 136 }}>
                {show.name.slice(0, 1).toUpperCase()}
              </div>
            )}

            <div className="detail-info">
              <h1 className="detail-title">{show.name}</h1>
              <div className="card-meta">
                {show.premiered && <span>{show.premiered.slice(0, 4)}</span>}
                {show.status && <span>• {show.status}</span>}
                {show.rating !== null && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#38bdf8' }}>
                    <Star size={12} fill="#38bdf8" /> {show.rating.toFixed(1)}
                  </span>
                )}
              </div>

              {show.genres.length > 0 && (
                <div className="detail-genres">
                  {show.genres.slice(0, 4).map((g) => (
                    <span key={g} className="genre-pill">
                      {g}
                    </span>
                  ))}
                </div>
              )}

              <div className="progress-row" style={{ marginTop: 'auto' }}>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${percent}%` }} />
                </div>
                <span className="progress-text">
                  {totalWatched}/{totalEpisodes} ({percent}%)
                </span>
              </div>
            </div>
          </div>

          {show.summary && <p className="detail-summary">{show.summary}</p>}

          {isPreview ? (
            <div className="actions-row" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn-primary"
                style={{ flex: 1 }}
                onClick={() => void onFollowFromPreview?.('active')}
              >
                <Plus size={16} /> Seguir serie
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void onFollowFromPreview?.('watchlist')}
              >
                A Interés
              </button>
            </div>
          ) : (
            <div className="status-selector" role="group" aria-label="Categoría de la serie">
              <button
                type="button"
                className={`status-pill ${listStatus === 'active' ? 'active' : ''}`}
                onClick={() => onSetListStatus(show.id, 'active')}
              >
                Siguiendo
              </button>
              <button
                type="button"
                className={`status-pill ${listStatus === 'watchlist' ? 'active' : ''}`}
                onClick={() => onSetListStatus(show.id, 'watchlist')}
              >
                Interés
              </button>
              <button
                type="button"
                className={`status-pill dropped ${listStatus === 'dropped' ? 'active' : ''}`}
                onClick={() => onSetListStatus(show.id, 'dropped')}
              >
                Abandonada
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="cards-list">
        {seasons.map((season) => {
          const isOpen = openSeasons.has(season.season);
          const airedInSeason = season.episodes.filter((ep) => isEpisodeAired(ep, todayKey));
          const unairedCount = season.episodes.length - airedInSeason.length;
          const allWatched = season.totalCount > 0 && season.watchedCount === season.totalCount;
          const seasonPercent =
            season.totalCount > 0 ? Math.round((season.watchedCount / season.totalCount) * 100) : 0;

          return (
            <div key={season.season} className="season-card">
              <div className="season-header" onClick={() => toggleAccordion(season.season)}>
                <div className="season-title-wrap">
                  {isOpen ? <ChevronDown size={18} color="#38bdf8" /> : <ChevronRight size={18} color="#64748b" />}
                  <div>
                    <div className="season-title">Temporada {season.season}</div>
                    <div className="season-count">
                      {season.watchedCount} / {season.totalCount} emitidos vistos ({seasonPercent}%)
                      {unairedCount > 0 ? ` · ${unairedCount} sin emitir` : ''}
                    </div>
                  </div>
                </div>

                <div className="season-actions">
                  {!isPreview && airedInSeason.length > 0 && (
                    <button
                      type="button"
                      className={`season-check-btn ${allWatched ? 'complete' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSeason(
                          show.id,
                          airedInSeason.map((ep) => ep.id),
                          !allWatched
                        );
                      }}
                    >
                      <CheckCheck size={14} />
                      {allWatched ? 'Desmarcar' : 'Toda'}
                    </button>
                  )}
                </div>
              </div>

              {isOpen && (
                <div className="episodes-list">
                  {season.episodes.map((ep) => {
                    const isWatched = watchedSet.has(ep.id);
                    const isTba = isEpisodeTba(ep);
                    const isUnaired = isEpisodeNotYetAired(ep, todayKey);
                    const isNextPending =
                      !isPreview && totalWatched > 0 && nextPendingEpisode?.id === ep.id;
                    return (
                      <div
                        key={ep.id}
                        ref={isNextPending ? nextEpisodeRowRef : undefined}
                        className={`episode-row ${isWatched ? 'watched' : ''} ${isUnaired ? 'unaired' : ''} ${isNextPending ? 'next-pending' : ''}`}
                      >
                        <button
                          type="button"
                          className={`ep-checkbox ${isWatched ? 'watched' : ''}`}
                          onClick={() => handleEpisodeClick(ep)}
                          disabled={isUnaired || isPreview}
                          title={isTba ? 'Fecha por anunciar' : isUnaired ? 'Aún no emitido' : undefined}
                          aria-label={
                            isTba
                              ? `Capítulo ${ep.number} sin fecha`
                              : isUnaired
                                ? `Capítulo ${ep.number} aún no emitido`
                                : isWatched
                                  ? `Desmarcar capítulo ${ep.number}`
                                  : `Marcar capítulo ${ep.number}`
                          }
                        >
                          {isUnaired ? <Calendar size={12} color="#64748b" /> : <Check size={15} strokeWidth={3} />}
                        </button>

                        <div
                          className="ep-thumb-wrap"
                          onClick={() => !isUnaired && handleEpisodeClick(ep)}
                        >
                          {ep.image ? (
                            <img
                              src={ep.image}
                              alt={`T${ep.season}E${ep.number} - ${ep.name}`}
                              className="ep-thumb"
                              loading="lazy"
                            />
                          ) : (
                            <div className="ep-thumb ep-thumb-placeholder">
                              E{String(ep.number).padStart(2, '0')}
                            </div>
                          )}
                        </div>

                        <div
                          className="ep-info"
                          onClick={() => !isUnaired && handleEpisodeClick(ep)}
                        >
                          <div className="ep-title">
                            <span className="ep-num">E{String(ep.number).padStart(2, '0')}</span>
                            <span>{ep.name}</span>
                          </div>
                          <div className="ep-meta">
                            {isTba ? (
                              <span style={{ color: '#94a3b8', fontWeight: 600 }}>
                                Fecha por anunciar
                              </span>
                            ) : isUnaired ? (
                              <span style={{ color: '#38bdf8', fontWeight: 600 }}>
                                Próximamente · {ep.airdate}
                              </span>
                            ) : (
                              <>
                                {ep.airdate}
                                {ep.runtime ? ` · ${ep.runtime} min` : ''}
                              </>
                            )}
                          </div>
                        </div>

                        {!isWatched && !isUnaired && (
                          <button
                            type="button"
                            className="ep-upto-btn"
                            onClick={() => onMarkUpToEpisode(show.id, ep.id)}
                            title="Marcar este capítulo y todos los anteriores como vistos"
                          >
                            Hasta aquí
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {pendingPrompt && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mark-previous-title"
          onClick={() => setPendingPrompt(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="mark-previous-title" className="modal-title">
              ¿Marcar capítulos anteriores?
            </h2>
            <p className="modal-desc">
              Has elegido <strong>{formatEpCode(pendingPrompt.target)}</strong>, pero hay{' '}
              <strong>
                {pendingPrompt.unwatchedCount}{' '}
                {pendingPrompt.unwatchedCount === 1 ? 'capítulo anterior' : 'capítulos anteriores'}
              </strong>{' '}
              sin marcar (desde <strong>{formatEpCode(pendingPrompt.firstUnwatched)}</strong> hasta{' '}
              <strong>{formatEpCode(pendingPrompt.target)}</strong>).
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  onMarkUpToEpisode(show.id, pendingPrompt.target.id);
                  setPendingPrompt(null);
                }}
              >
                <CheckCheck size={16} /> Sí, marcar hasta {formatEpCode(pendingPrompt.target)}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  onToggleEpisode(show.id, pendingPrompt.target.id);
                  setPendingPrompt(null);
                }}
              >
                No, solo {formatEpCode(pendingPrompt.target)}
              </button>
              <button
                type="button"
                className="modal-cancel"
                onClick={() => setPendingPrompt(null)}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
