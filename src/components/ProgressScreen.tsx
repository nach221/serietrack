import { useMemo } from 'react';
import type { TrackedShow } from '../types';
import { getLocalTodayKey, isEpisodeAired, isEpisodeTba } from '../utils/episodes';

interface ProgressScreenProps {
  shows: TrackedShow[];
}

export function ProgressScreen({ shows }: ProgressScreenProps) {
  const stats = useMemo(() => {
    const todayKey = getLocalTodayKey();
    let watchedEpisodes = 0;
    let totalMinutes = 0;
    let completedShows = 0;
    let pendingShows = 0;
    let tbaShows = 0;
    let favoritesCount = 0;
    let droppedCount = 0;
    let watchlistCount = 0;

    for (const show of shows) {
      const status = show.listStatus ?? 'active';
      if (show.isFavorite) favoritesCount += 1;
      if (status === 'dropped') droppedCount += 1;
      if (status === 'watchlist') watchlistCount += 1;

      const watchedSet = new Set(show.watchedIds);
      const airedEpisodes = show.episodes.filter((ep) => isEpisodeAired(ep, todayKey));
      const hasTba = show.episodes.some((ep) => isEpisodeTba(ep));
      const watchedInShow = show.episodes.filter((ep) => watchedSet.has(ep.id));
      const watchedAiredCount = airedEpisodes.filter((ep) => watchedSet.has(ep.id)).length;
      watchedEpisodes += watchedInShow.length;

      for (const ep of watchedInShow) {
        totalMinutes += ep.runtime ?? 42;
      }

      if (status === 'active') {
        if (airedEpisodes.length > 0 && watchedAiredCount === airedEpisodes.length) {
          completedShows += 1;
        } else if (airedEpisodes.length > 0 && watchedAiredCount < airedEpisodes.length) {
          pendingShows += 1;
        }
        if (hasTba || airedEpisodes.length === 0) {
          tbaShows += 1;
        }
      }
    }

    return {
      totalShows: shows.filter((s) => s.listStatus !== 'watchlist').length,
      completedShows,
      pendingShows,
      tbaShows,
      favoritesCount,
      droppedCount,
      watchlistCount,
      watchedEpisodes,
      totalHours: Math.round(totalMinutes / 60),
    };
  }, [shows]);

  return (
    <section className="screen">
      <div className="top-header">
        <div>
          <h1 className="brand-title">
            Tu progreso<span className="brand-dot">.</span>
          </h1>
          <p className="subtitle">Estadísticas de tu seguimiento de series</p>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <span className="stat-value">{stats.totalShows}</span>
          <span className="stat-label">Series seguidas</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{stats.watchedEpisodes}</span>
          <span className="stat-label">Capítulos vistos</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{stats.totalHours}h</span>
          <span className="stat-label">Tiempo estimado</span>
        </div>
      </div>

      <div className="panel-card">
        <h2 className="panel-title">Resumen por categorías</h2>
        <div className="stats-grid">
          <div className="stat-card">
            <span className="stat-value">{stats.completedShows}</span>
            <span className="stat-label">Al día</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.pendingShows}</span>
            <span className="stat-label">Pendientes</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.tbaShows}</span>
            <span className="stat-label">Sin fecha</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.favoritesCount}</span>
            <span className="stat-label">Favoritas</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.watchlistCount}</span>
            <span className="stat-label">Interés</span>
          </div>
          <div className="stat-card">
            <span className="stat-value">{stats.droppedCount}</span>
            <span className="stat-label">Abandonadas</span>
          </div>
        </div>
      </div>
    </section>
  );
}
