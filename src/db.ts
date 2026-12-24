import type { AppBackup, ShowListStatus, TrackedShow } from './types';

function normalizeListStatus(value: unknown): ShowListStatus {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (
      normalized === 'dropped' ||
      normalized === 'abandonada' ||
      normalized === 'abandonadas' ||
      normalized === 'abandoned'
    ) {
      return 'dropped';
    }
    if (
      normalized === 'watchlist' ||
      normalized === 'interes' ||
      normalized === 'interés' ||
      normalized === 'en espera' ||
      normalized === 'waiting'
    ) {
      return 'watchlist';
    }
    if (normalized === 'active' || normalized === 'siguiendo') {
      return 'active';
    }
  }
  return 'active';
}

function normalizeShowForBackup(show: TrackedShow): TrackedShow {
  const raw = show as TrackedShow & {
    favorite?: boolean;
    statusList?: unknown;
    category?: unknown;
  };
  return {
    ...show,
    watchedIds: Array.isArray(show.watchedIds) ? show.watchedIds : [],
    isFavorite: Boolean(show.isFavorite ?? raw.favorite),
    listStatus: normalizeListStatus(show.listStatus ?? raw.statusList ?? raw.category),
  };
}

const DB_NAME = 'serietrack_db';
const DB_VERSION = 1;
const STORE_SHOWS = 'shows';
const STORE_META = 'meta';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SHOWS)) {
        db.createObjectStore(STORE_SHOWS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir IndexedDB'));
  });

  return dbPromise;
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Error de base de datos'));
  });
}

export async function getAllShows(): Promise<TrackedShow[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_SHOWS, 'readonly');
  const rows = await reqToPromise(tx.objectStore(STORE_SHOWS).getAll());
  return (rows as TrackedShow[]).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveShow(show: TrackedShow): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_SHOWS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_SHOWS).put(show));
}

export async function saveShowsBatch(shows: TrackedShow[]): Promise<void> {
  if (shows.length === 0) return;
  const db = await openDb();
  const tx = db.transaction(STORE_SHOWS, 'readwrite');
  const store = tx.objectStore(STORE_SHOWS);
  for (const show of shows) {
    store.put(show);
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error guardando series'));
    tx.onabort = () => reject(tx.error ?? new Error('Operación cancelada'));
  });
}

export async function deleteShow(showId: number): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_SHOWS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_SHOWS).delete(showId));
}

export async function replaceShow(oldShowId: number, newShow: TrackedShow): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_SHOWS, 'readwrite');
  const store = tx.objectStore(STORE_SHOWS);
  store.put(newShow);
  if (oldShowId !== newShow.id) {
    store.delete(oldShowId);
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error al reemplazar la serie'));
    tx.onabort = () => reject(tx.error ?? new Error('Operación cancelada'));
  });
}

export async function clearAllData(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_SHOWS, STORE_META], 'readwrite');
  await reqToPromise(tx.objectStore(STORE_SHOWS).clear());
  await reqToPromise(tx.objectStore(STORE_META).clear());
}

export async function getRecentSearches(): Promise<string[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  const row = await reqToPromise(tx.objectStore(STORE_META).get('recent_searches'));
  return row && Array.isArray(row.value) ? (row.value as string[]) : [];
}

export async function saveRecentSearches(queries: string[]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  await reqToPromise(
    tx.objectStore(STORE_META).put({ key: 'recent_searches', value: queries.slice(0, 8) })
  );
}

export async function getMetaValue<T>(key: string): Promise<T | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readonly');
  const row = await reqToPromise(tx.objectStore(STORE_META).get(key));
  return row && 'value' in row ? (row.value as T) : null;
}

export async function setMetaValue<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_META).put({ key, value }));
}

export async function deleteMetaValue(key: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_META, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_META).delete(key));
}

export async function getTmdbApiKey(): Promise<string> {
  const val = await getMetaValue<string>('tmdb_api_key');
  return typeof val === 'string' ? val.trim() : '';
}

export async function saveTmdbApiKey(key: string): Promise<void> {
  const trimmed = key.trim();
  if (!trimmed) {
    await deleteMetaValue('tmdb_api_key');
    return;
  }
  await setMetaValue('tmdb_api_key', trimmed);
}

export async function getSetupDismissed(): Promise<boolean> {
  const val = await getMetaValue<boolean>('tmdb_setup_dismissed');
  return Boolean(val);
}

export async function saveSetupDismissed(dismissed: boolean): Promise<void> {
  await setMetaValue('tmdb_setup_dismissed', dismissed);
}

export async function getGoogleClientId(): Promise<string> {
  const val = await getMetaValue<string>('google_client_id');
  return typeof val === 'string' ? val.trim() : '';
}

export async function saveGoogleClientId(clientId: string): Promise<void> {
  const trimmed = clientId.trim();
  if (!trimmed) {
    await deleteMetaValue('google_client_id');
    return;
  }
  await setMetaValue('google_client_id', trimmed);
}

export async function getSyncPassphrase(): Promise<string> {
  const val = await getMetaValue<string>('sync_passphrase');
  return typeof val === 'string' ? val : '';
}

export async function saveSyncPassphrase(passphrase: string): Promise<void> {
  if (!passphrase) {
    await deleteMetaValue('sync_passphrase');
    return;
  }
  await setMetaValue('sync_passphrase', passphrase);
}

export async function getLastSyncAt(): Promise<string | null> {
  const val = await getMetaValue<string>('last_sync_at');
  return typeof val === 'string' ? val : null;
}

export async function saveLastSyncAt(iso: string): Promise<void> {
  await setMetaValue('last_sync_at', iso);
}

export async function exportBackup(includeTmdbKey = false): Promise<AppBackup> {
  const [shows, recentSearches, tmdbApiKey] = await Promise.all([
    getAllShows(),
    getRecentSearches(),
    includeTmdbKey ? getTmdbApiKey() : Promise.resolve(''),
  ]);
  const backup: AppBackup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    shows: shows.map(normalizeShowForBackup),
    recentSearches,
  };
  if (includeTmdbKey && tmdbApiKey) {
    backup.settings = { tmdbApiKey };
  }
  return backup;
}

export interface ImportResult {
  total: number;
  favorites: number;
  dropped: number;
  watchlist: number;
}

export async function importBackup(backup: AppBackup): Promise<ImportResult> {
  if (!backup || !Array.isArray(backup.shows)) {
    throw new Error('Archivo de copia de seguridad no válido');
  }
  const db = await openDb();
  const tx = db.transaction([STORE_SHOWS, STORE_META], 'readwrite');
  const store = tx.objectStore(STORE_SHOWS);

  const result: ImportResult = { total: 0, favorites: 0, dropped: 0, watchlist: 0 };

  for (const rawShow of backup.shows) {
    if (rawShow && typeof rawShow.id === 'number' && Array.isArray(rawShow.episodes)) {
      const normalized = normalizeShowForBackup(rawShow);
      store.put(normalized);
      result.total += 1;
      if (normalized.isFavorite) result.favorites += 1;
      if (normalized.listStatus === 'dropped') result.dropped += 1;
      if (normalized.listStatus === 'watchlist') result.watchlist += 1;
    }
  }

  if (Array.isArray(backup.recentSearches)) {
    tx.objectStore(STORE_META).put({
      key: 'recent_searches',
      value: backup.recentSearches.slice(0, 8),
    });
  }

  if (backup.settings?.tmdbApiKey && typeof backup.settings.tmdbApiKey === 'string') {
    const trimmed = backup.settings.tmdbApiKey.trim();
    if (trimmed) {
      tx.objectStore(STORE_META).put({
        key: 'tmdb_api_key',
        value: trimmed,
      });
    }
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error al importar la copia de seguridad'));
    tx.onabort = () => reject(tx.error ?? new Error('Importación cancelada'));
  });

  return result;
}
