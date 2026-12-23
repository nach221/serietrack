import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchShowWithEpisodes } from './api/tvmaze';
import { BottomNav } from './components/BottomNav';
import { ImportListWizard } from './components/ImportListWizard';
import { MyShowsScreen } from './components/MyShowsScreen';
import { ProgressScreen } from './components/ProgressScreen';
import { SearchScreen } from './components/SearchScreen';
import { ShowDetailScreen } from './components/ShowDetailScreen';
import { UpcomingScreen } from './components/UpcomingScreen';
import {
  clearAllData,
  deleteShow,
  exportBackup,
  getAllShows,
  getRecentSearches,
  importBackup,
  saveRecentSearches,
  saveShow,
} from './db';
import type { AppBackup, AppTab, ShowListStatus, TrackedShow } from './types';

export function App() {
  const [shows, setShows] = useState<TrackedShow[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<AppTab>('shows');
  const [selectedShowId, setSelectedShowId] = useState<number | null>(null);
  const [showImportWizard, setShowImportWizard] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 2400);
  }, []);

  useEffect(() => {
    Promise.all([getAllShows(), getRecentSearches()])
      .then(([savedShows, savedRecent]) => {
        setShows(savedShows);
        setRecentSearches(savedRecent);
      })
      .catch(() => showToast('Error leyendo la base de datos local'));
  }, [showToast]);

  const trackedIds = useMemo(() => new Set(shows.map((s) => s.id)), [shows]);
  const selectedShow = useMemo(
    () => shows.find((s) => s.id === selectedShowId) ?? null,
    [shows, selectedShowId]
  );

  const upcomingSoonCount = useMemo(() => {
    const now = new Date();
    const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    let count = 0;
    for (const show of shows) {
      if (show.listStatus === 'dropped') continue;
      const watchedSet = new Set(show.watchedIds);
      for (const ep of show.episodes) {
        if (!ep.airdate || watchedSet.has(ep.id)) continue;
        const [y, m, d] = ep.airdate.split('-').map(Number);
        const epMs = new Date(y, (m || 1) - 1, d || 1).getTime();
        const diffDays = Math.round((epMs - todayMs) / 86_400_000);
        if (diffDays >= 0 && diffDays <= 7) count += 1;
      }
    }
    return count;
  }, [shows]);

  const updateShowState = useCallback(async (updated: TrackedShow) => {
    await saveShow(updated);
    setShows((prev) => {
      const others = prev.filter((s) => s.id !== updated.id);
      return [updated, ...others];
    });
  }, []);

  const handleAddShow = useCallback(
    async (showId: number) => {
      try {
        const fetched = await fetchShowWithEpisodes(showId);
        await updateShowState(fetched);
        showToast(`"${fetched.name}" añadida`);
        setSelectedShowId(fetched.id);
      } catch {
        showToast('No se pudieron cargar los capítulos');
      }
    },
    [updateShowState, showToast]
  );

  const handleToggleEpisode = useCallback(
    (showId: number, episodeId: number) => {
      const current = shows.find((s) => s.id === showId);
      if (!current) return;

      const set = new Set(current.watchedIds);
      if (set.has(episodeId)) set.delete(episodeId);
      else set.add(episodeId);

      void updateShowState({
        ...current,
        watchedIds: Array.from(set),
        updatedAt: Date.now(),
      });
    },
    [shows, updateShowState]
  );

  const handleQuickWatchNext = useCallback(
    (showId: number, episodeId: number) => {
      const current = shows.find((s) => s.id === showId);
      if (!current) return;
      if (current.watchedIds.includes(episodeId)) return;

      void updateShowState({
        ...current,
        watchedIds: [...current.watchedIds, episodeId],
        updatedAt: Date.now(),
      });
      showToast('Capítulo marcado como visto');
    },
    [shows, updateShowState, showToast]
  );

  const handleToggleSeason = useCallback(
    (showId: number, episodeIds: number[], markWatched: boolean) => {
      const current = shows.find((s) => s.id === showId);
      if (!current) return;

      const set = new Set(current.watchedIds);
      for (const id of episodeIds) {
        if (markWatched) set.add(id);
        else set.delete(id);
      }

      void updateShowState({
        ...current,
        watchedIds: Array.from(set),
        updatedAt: Date.now(),
      });
      showToast(markWatched ? 'Temporada marcada' : 'Temporada desmarcada');
    },
    [shows, updateShowState, showToast]
  );

  const handleMarkUpToEpisode = useCallback(
    (showId: number, targetEpisodeId: number) => {
      const current = shows.find((s) => s.id === showId);
      if (!current) return;

      const set = new Set(current.watchedIds);
      for (const ep of current.episodes) {
        set.add(ep.id);
        if (ep.id === targetEpisodeId) break;
      }

      void updateShowState({
        ...current,
        watchedIds: Array.from(set),
        updatedAt: Date.now(),
      });
      showToast('Marcado hasta ese capítulo');
    },
    [shows, updateShowState, showToast]
  );

  const handleRefreshShow = useCallback(
    async (showId: number) => {
      const current = shows.find((s) => s.id === showId);
      if (!current) return;

      try {
        const fresh = await fetchShowWithEpisodes(showId);
        await updateShowState({
          ...fresh,
          watchedIds: current.watchedIds,
          addedAt: current.addedAt,
          updatedAt: Date.now(),
        });
        showToast('Lista de capítulos actualizada');
      } catch {
        showToast('No se pudo actualizar la serie');
      }
    },
    [shows, updateShowState, showToast]
  );

  const handleRefreshAllShows = useCallback(async () => {
    if (shows.length === 0) return;
    let updatedCount = 0;
    const nextShows: TrackedShow[] = [];

    for (const current of shows) {
      try {
        const fresh = await fetchShowWithEpisodes(current.id);
        const merged: TrackedShow = {
          ...fresh,
          watchedIds: current.watchedIds,
          addedAt: current.addedAt,
          updatedAt: current.updatedAt,
        };
        await saveShow(merged);
        nextShows.push(merged);
        updatedCount += 1;
      } catch {
        nextShows.push(current);
      }
    }

    setShows(nextShows.sort((a, b) => b.updatedAt - a.updatedAt));
    showToast(`Actualizadas ${updatedCount} de ${shows.length} series`);
  }, [shows, showToast]);

  const handleDeleteShow = useCallback(
    (showId: number) => {
      void deleteShow(showId).then(() => {
        setShows((prev) => prev.filter((s) => s.id !== showId));
        setSelectedShowId(null);
        showToast('Serie eliminada');
      });
    },
    [showToast]
  );

  const handleToggleFavorite = useCallback(
    (showId: number) => {
      const current = shows.find((s) => s.id === showId);
      if (!current) return;
      const nextFav = !current.isFavorite;
      void updateShowState({
        ...current,
        isFavorite: nextFav,
        updatedAt: current.updatedAt,
      });
      showToast(nextFav ? 'Añadida a Favoritas' : 'Quitada de Favoritas');
    },
    [shows, updateShowState, showToast]
  );

  const handleSetListStatus = useCallback(
    (showId: number, status: ShowListStatus) => {
      const current = shows.find((s) => s.id === showId);
      if (!current) return;
      void updateShowState({
        ...current,
        listStatus: status,
        updatedAt: current.updatedAt,
      });
      const label =
        status === 'dropped'
          ? 'Movida a Abandonadas'
          : status === 'watchlist'
            ? 'Movida a Interés'
            : 'Movida a seguimiento activo';
      showToast(label);
    },
    [shows, updateShowState, showToast]
  );

  const handleSaveRecent = useCallback((query: string) => {
    setRecentSearches((prev) => {
      const next = [query, ...prev.filter((q) => q.toLowerCase() !== query.toLowerCase())].slice(
        0,
        8
      );
      void saveRecentSearches(next);
      return next;
    });
  }, []);

  const handleExport = useCallback(async () => {
    const backup = await exportBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `serietrack-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Copia exportada');
  }, [showToast]);

  const handleImport = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const data = JSON.parse(text) as AppBackup;
        const summary = await importBackup(data);
        const [savedShows, savedRecent] = await Promise.all([getAllShows(), getRecentSearches()]);
        setShows(savedShows);
        setRecentSearches(savedRecent);
        showToast(
          `Importadas ${summary.total} (${summary.favorites} fav · ${summary.dropped} aban · ${summary.watchlist} interés)`
        );
      } catch {
        showToast('No se pudo importar el archivo');
      }
    },
    [showToast]
  );

  const handleClearAll = useCallback(async () => {
    await clearAllData();
    setShows([]);
    setRecentSearches([]);
    setSelectedShowId(null);
    showToast('Datos locales borrados');
  }, [showToast]);

  return (
    <div className="app-shell">
      {selectedShow ? (
        <ShowDetailScreen
          show={selectedShow}
          onBack={() => setSelectedShowId(null)}
          onToggleEpisode={handleToggleEpisode}
          onToggleSeason={handleToggleSeason}
          onMarkUpToEpisode={handleMarkUpToEpisode}
          onRefreshShow={handleRefreshShow}
          onDeleteShow={handleDeleteShow}
          onToggleFavorite={handleToggleFavorite}
          onSetListStatus={handleSetListStatus}
        />
      ) : activeTab === 'upcoming' ? (
        <UpcomingScreen
          shows={shows}
          onOpenShow={(id) => setSelectedShowId(id)}
          onRefreshAll={handleRefreshAllShows}
          onGoToSearch={() => setActiveTab('search')}
        />
      ) : activeTab === 'search' ? (
        <SearchScreen
          trackedIds={trackedIds}
          recentSearches={recentSearches}
          onAddShow={handleAddShow}
          onOpenShow={(id) => setSelectedShowId(id)}
          onSaveRecent={handleSaveRecent}
        />
      ) : activeTab === 'progress' ? (
        <ProgressScreen
          shows={shows}
          onExport={handleExport}
          onImport={handleImport}
          onOpenImportList={() => setShowImportWizard(true)}
          onClearAll={handleClearAll}
        />
      ) : (
        <MyShowsScreen
          shows={shows}
          onOpenShow={(id) => setSelectedShowId(id)}
          onQuickWatchNext={handleQuickWatchNext}
          onToggleFavorite={handleToggleFavorite}
          onGoToSearch={() => setActiveTab('search')}
          onOpenImportList={() => setShowImportWizard(true)}
        />
      )}

      {showImportWizard && (
        <ImportListWizard
          trackedIds={trackedIds}
          onSaveImportedShow={updateShowState}
          onClose={() => setShowImportWizard(false)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}

      <BottomNav
        activeTab={activeTab}
        onChange={(tab) => {
          setSelectedShowId(null);
          setActiveTab(tab);
        }}
        showsCount={shows.length}
        upcomingSoonCount={upcomingSoonCount}
      />
    </div>
  );
}

export default App;
