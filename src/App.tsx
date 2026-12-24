import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchTmdbShowWithEpisodes } from './api/tmdb';
import { fetchShowWithEpisodes } from './api/tvmaze';
import type { GoogleAuthSession } from './cloud/googleDrive';
import { BottomNav } from './components/BottomNav';
import { ImportListWizard } from './components/ImportListWizard';
import { MyShowsScreen, type ShowsCategory } from './components/MyShowsScreen';
import { ProgressScreen } from './components/ProgressScreen';
import {
  INITIAL_SEARCH_VIEW_STATE,
  SearchScreen,
  type SearchViewState,
} from './components/SearchScreen';
import { SettingsScreen } from './components/SettingsScreen';
import { SetupScreen } from './components/SetupScreen';
import { ShowDetailScreen } from './components/ShowDetailScreen';
import { UpcomingScreen } from './components/UpcomingScreen';
import {
  clearAllData,
  deleteShow,
  exportBackup,
  getAllShows,
  getGoogleClientId,
  getLastSyncAt,
  getRecentSearches,
  getSetupDismissed,
  getSyncPassphrase,
  getTmdbApiKey,
  importBackup,
  replaceShow,
  saveGoogleClientId,
  saveLastSyncAt,
  saveRecentSearches,
  saveSetupDismissed,
  saveShow,
  saveShowsBatch,
  saveSyncPassphrase,
  saveTmdbApiKey,
} from './db';
import type { AppBackup, AppTab, ShowListStatus, ShowSummary, TrackedShow } from './types';

export function App() {
  const [ready, setReady] = useState(false);
  const [shows, setShows] = useState<TrackedShow[]>([]);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [tmdbKey, setTmdbKey] = useState('');
  const [setupDismissed, setSetupDismissed] = useState(false);
  const [googleClientId, setGoogleClientId] = useState('');
  const [syncPassphrase, setSyncPassphrase] = useState('');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [googleSession, setGoogleSession] = useState<GoogleAuthSession | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('shows');
  const [expandedCategory, setExpandedCategory] = useState<ShowsCategory | null>(null);
  const [searchViewState, setSearchViewState] = useState<SearchViewState>(
    INITIAL_SEARCH_VIEW_STATE
  );
  const [selectedShowId, setSelectedShowId] = useState<number | null>(null);
  const [previewShow, setPreviewShow] = useState<TrackedShow | null>(null);
  const [showImportWizard, setShowImportWizard] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const savedScrollYRef = useRef<number>(0);

  const openShowDetail = useCallback((showId: number) => {
    savedScrollYRef.current = window.scrollY;
    setSelectedShowId(showId);
  }, []);

  const closeShowDetail = useCallback(() => {
    setSelectedShowId(null);
    const y = savedScrollYRef.current;
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    });
  }, []);

  const closePreviewShow = useCallback(() => {
    setPreviewShow(null);
    const y = savedScrollYRef.current;
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    });
  }, []);

  const handleCategoryChange = useCallback((cat: ShowsCategory | null) => {
    setExpandedCategory(cat);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 2600);
  }, []);

  useEffect(() => {
    Promise.all([
      getAllShows(),
      getRecentSearches(),
      getTmdbApiKey(),
      getSetupDismissed(),
      getGoogleClientId(),
      getSyncPassphrase(),
      getLastSyncAt(),
    ])
      .then(([savedShows, savedRecent, savedKey, dismissed, clientId, pass, lastSync]) => {
        setShows(savedShows);
        setRecentSearches(savedRecent);
        setTmdbKey(savedKey);
        setSetupDismissed(dismissed);
        setGoogleClientId(clientId || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) || '');
        setSyncPassphrase(pass);
        setLastSyncAt(lastSync);
      })
      .catch(() => showToast('Error leyendo la base de datos local'))
      .finally(() => setReady(true));
  }, [showToast]);

  // Android hardware/gesture back handler
  useEffect(() => {
    const win = window as Window & {
      __serietrackHandleBack?: () => boolean;
      SerieTrackNative?: { exitApp: () => void };
    };

    win.__serietrackHandleBack = () => {
      if (showExitConfirm) {
        setShowExitConfirm(false);
        return true;
      }
      if (showImportWizard) {
        setShowImportWizard(false);
        return true;
      }
      if (previewShow !== null) {
        closePreviewShow();
        return true;
      }
      if (selectedShowId !== null) {
        closeShowDetail();
        return true;
      }
      if (activeTab === 'shows' && expandedCategory !== null) {
        handleCategoryChange(null);
        return true;
      }
      if (activeTab !== 'shows') {
        setActiveTab('shows');
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        return true;
      }
      setShowExitConfirm(true);
      return true;
    };

    return () => {
      delete win.__serietrackHandleBack;
    };
  }, [
    showExitConfirm,
    showImportWizard,
    previewShow,
    selectedShowId,
    expandedCategory,
    activeTab,
    closePreviewShow,
    closeShowDetail,
    handleCategoryChange,
  ]);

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

  const handleSaveTmdbKey = useCallback(
    async (key: string) => {
      const trimmed = key.trim();
      await saveTmdbApiKey(trimmed);
      setTmdbKey(trimmed);
      if (trimmed) {
        await saveSetupDismissed(true);
        setSetupDismissed(true);
        showToast('TMDB activado en español');
      }
    },
    [showToast]
  );

  const handleSkipSetup = useCallback(async () => {
    await saveSetupDismissed(true);
    setSetupDismissed(true);
  }, []);

  const handleOpenGoogleRestore = useCallback(async () => {
    await saveSetupDismissed(true);
    setSetupDismissed(true);
    setActiveTab('settings');
  }, []);

  const handleSaveGoogleClientId = useCallback(async (clientId: string) => {
    const trimmed = clientId.trim();
    await saveGoogleClientId(trimmed);
    setGoogleClientId(trimmed);
  }, []);

  const handleSaveSyncPassphrase = useCallback(async (pass: string) => {
    await saveSyncPassphrase(pass);
    setSyncPassphrase(pass);
  }, []);

  const handleMarkSyncedNow = useCallback(async () => {
    const iso = new Date().toISOString();
    await saveLastSyncAt(iso);
    setLastSyncAt(iso);
  }, []);

  const handleApplyCloudRestore = useCallback(
    async (restoredKey: string | null, backup: AppBackup | null) => {
      if (restoredKey) {
        await saveTmdbApiKey(restoredKey);
        setTmdbKey(restoredKey);
        await saveSetupDismissed(true);
        setSetupDismissed(true);
      }
      if (backup) {
        const summary = await importBackup(backup);
        const [savedShows, savedRecent] = await Promise.all([getAllShows(), getRecentSearches()]);
        setShows(savedShows);
        setRecentSearches(savedRecent);
        return summary;
      }
      return { total: 0, favorites: 0, dropped: 0, watchlist: 0 };
    },
    []
  );

  const fetchFullShow = useCallback(
    async (target: { id: number; source?: 'tvmaze' | 'tmdb'; tmdbId?: number }) => {
      if (target.source === 'tmdb' && target.tmdbId && tmdbKey) {
        return fetchTmdbShowWithEpisodes(target.tmdbId, tmdbKey);
      }
      return fetchShowWithEpisodes(target.id);
    },
    [tmdbKey]
  );

  const handleAddShow = useCallback(
    async (show: ShowSummary) => {
      try {
        const fetched = await fetchFullShow(show);
        await updateShowState(fetched);
        setPreviewShow(null);
        showToast(`"${fetched.name}" añadida`);
        setSelectedShowId(fetched.id);
      } catch {
        showToast('No se pudieron cargar los capítulos');
      }
    },
    [fetchFullShow, updateShowState, showToast]
  );

  const handlePreviewShow = useCallback(
    async (show: ShowSummary) => {
      if (trackedIds.has(show.id)) {
        openShowDetail(show.id);
        return;
      }
      savedScrollYRef.current = window.scrollY;
      try {
        const fetched = await fetchFullShow(show);
        setPreviewShow(fetched);
      } catch {
        showToast('No se pudo cargar la ficha de la serie');
      }
    },
    [trackedIds, openShowDetail, fetchFullShow, showToast]
  );

  const handleFollowFromPreview = useCallback(
    async (status: ShowListStatus) => {
      if (!previewShow) return;
      const toSave: TrackedShow = {
        ...previewShow,
        listStatus: status,
        updatedAt: Date.now(),
      };
      await updateShowState(toSave);
      setPreviewShow(null);
      setSelectedShowId(toSave.id);
      showToast(status === 'watchlist' ? `"${toSave.name}" añadida a Interés` : `"${toSave.name}" añadida`);
    },
    [previewShow, updateShowState, showToast]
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
        const fresh = await fetchFullShow(current);
        await updateShowState({
          ...fresh,
          watchedIds: current.watchedIds,
          isFavorite: current.isFavorite,
          listStatus: current.listStatus,
          addedAt: current.addedAt,
          updatedAt: Date.now(),
        });
        showToast('Lista de capítulos actualizada');
      } catch {
        showToast('No se pudo actualizar la serie');
      }
    },
    [shows, fetchFullShow, updateShowState, showToast]
  );

  const handleRefreshAllShows = useCallback(async () => {
    if (shows.length === 0) return;
    let updatedCount = 0;
    const nextShows: TrackedShow[] = [];
    const batchSize = 4;

    for (let i = 0; i < shows.length; i += batchSize) {
      const slice = shows.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        slice.map(async (current) => {
          try {
            const fresh = await fetchFullShow(current);
            updatedCount += 1;
            return {
              ...fresh,
              watchedIds: current.watchedIds,
              isFavorite: current.isFavorite,
              listStatus: current.listStatus,
              addedAt: current.addedAt,
              updatedAt: current.updatedAt,
            } as TrackedShow;
          } catch {
            return current;
          }
        })
      );
      nextShows.push(...batchResults);
    }

    await saveShowsBatch(nextShows);
    setShows(nextShows.sort((a, b) => b.updatedAt - a.updatedAt));
    showToast(`Actualizadas ${updatedCount} de ${shows.length} series`);
  }, [shows, fetchFullShow, showToast]);

  const handleReplaceShow = useCallback(async (oldShowId: number, newShow: TrackedShow) => {
    await replaceShow(oldShowId, newShow);
    setShows((prev) => {
      const others = prev.filter((s) => s.id !== oldShowId && s.id !== newShow.id);
      return [newShow, ...others];
    });
  }, []);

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

  const handleExport = useCallback(
    async (includeTmdbKey: boolean) => {
      const backup = await exportBackup(includeTmdbKey);
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `serietrack-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Copia exportada');
    },
    [showToast]
  );

  const handleImport = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const data = JSON.parse(text) as AppBackup;
        const summary = await importBackup(data);
        const [savedShows, savedRecent, savedKey] = await Promise.all([
          getAllShows(),
          getRecentSearches(),
          getTmdbApiKey(),
        ]);
        setShows(savedShows);
        setRecentSearches(savedRecent);
        if (savedKey) setTmdbKey(savedKey);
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
    setTmdbKey('');
    setSetupDismissed(false);
    setSelectedShowId(null);
    showToast('Datos locales borrados');
  }, [showToast]);

  if (!ready) {
    return null;
  }

  if (!tmdbKey && !setupDismissed && shows.length === 0) {
    return (
      <SetupScreen
        onSaveKey={handleSaveTmdbKey}
        onOpenGoogleRestore={handleOpenGoogleRestore}
        onSkip={handleSkipSetup}
      />
    );
  }

  return (
    <div className="app-shell">
      {previewShow ? (
        <ShowDetailScreen
          show={previewShow}
          isPreview
          onFollowFromPreview={handleFollowFromPreview}
          onBack={closePreviewShow}
          onToggleEpisode={handleToggleEpisode}
          onToggleSeason={handleToggleSeason}
          onMarkUpToEpisode={handleMarkUpToEpisode}
          onRefreshShow={handleRefreshShow}
          onDeleteShow={handleDeleteShow}
          onToggleFavorite={handleToggleFavorite}
          onSetListStatus={handleSetListStatus}
        />
      ) : selectedShow ? (
        <ShowDetailScreen
          show={selectedShow}
          onBack={closeShowDetail}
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
          onOpenShow={openShowDetail}
          onRefreshAll={handleRefreshAllShows}
          onGoToSearch={() => {
            setActiveTab('search');
            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          }}
        />
      ) : activeTab === 'search' ? (
        <SearchScreen
          shows={shows}
          trackedIds={trackedIds}
          recentSearches={recentSearches}
          tmdbKey={tmdbKey}
          viewState={searchViewState}
          onViewStateChange={setSearchViewState}
          onAddShow={handleAddShow}
          onPreviewShow={handlePreviewShow}
          onOpenShow={openShowDetail}
          onSaveRecent={handleSaveRecent}
          onGoToSettings={() => {
            setActiveTab('settings');
            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          }}
        />
      ) : activeTab === 'progress' ? (
        <ProgressScreen shows={shows} />
      ) : activeTab === 'settings' ? (
        <SettingsScreen
          shows={shows}
          tmdbKey={tmdbKey}
          googleClientId={googleClientId}
          syncPassphrase={syncPassphrase}
          lastSyncAt={lastSyncAt}
          googleSession={googleSession}
          onSaveTmdbKey={handleSaveTmdbKey}
          onSaveGoogleClientId={handleSaveGoogleClientId}
          onSaveSyncPassphrase={handleSaveSyncPassphrase}
          onGoogleSessionChange={setGoogleSession}
          onBuildBackup={() => exportBackup(false)}
          onApplyCloudRestore={handleApplyCloudRestore}
          onMarkSyncedNow={handleMarkSyncedNow}
          onReplaceShow={handleReplaceShow}
          onExportBackup={handleExport}
          onImportBackup={handleImport}
          onOpenImportList={() => setShowImportWizard(true)}
          onClearAll={handleClearAll}
        />
      ) : (
        <MyShowsScreen
          shows={shows}
          expandedCategory={expandedCategory}
          onCategoryChange={handleCategoryChange}
          onOpenShow={openShowDetail}
          onQuickWatchNext={handleQuickWatchNext}
          onToggleFavorite={handleToggleFavorite}
          onGoToSearch={() => {
            setActiveTab('search');
            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          }}
        />
      )}

      {showImportWizard && (
        <ImportListWizard
          trackedIds={trackedIds}
          onSaveImportedShow={updateShowState}
          onClose={() => setShowImportWizard(false)}
        />
      )}

      {showExitConfirm && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-app-title"
          onClick={() => setShowExitConfirm(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 id="exit-app-title" className="modal-title">
              ¿Salir de SerieTrack?
            </h2>
            <p className="modal-desc">
              Estás en la pantalla principal. ¿Quieres cerrar la aplicación?
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-danger"
                onClick={() => {
                  setShowExitConfirm(false);
                  const native = (
                    window as Window & { SerieTrackNative?: { exitApp: () => void } }
                  ).SerieTrackNative;
                  native?.exitApp();
                }}
              >
                Sí, salir
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowExitConfirm(false)}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}

      <BottomNav
        activeTab={activeTab}
        onChange={(tab) => {
          setSelectedShowId(null);
          setPreviewShow(null);
          if (tab === 'shows' && activeTab === 'shows') {
            setExpandedCategory(null);
          }
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }}
        showsCount={shows.length}
        upcomingSoonCount={upcomingSoonCount}
      />
    </div>
  );
}

export default App;
