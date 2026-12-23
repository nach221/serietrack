import type { AppBackup, ShowListStatus, TrackedShow } from './types';

function normalizeListStatus(value: unknown): ShowListStatus {
  if (value === 'dropped' || value === 'watchlist' || value === 'active') {
    return value;
  }
  return 'active';
}

function normalizeShowForBackup(show: TrackedShow): TrackedShow {
  return {
    ...show,
    watchedIds: Array.isArray(show.watchedIds) ? show.watchedIds : [],
    isFavorite: Boolean(show.isFavorite),
    listStatus: normalizeListStatus(show.listStatus),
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

export async function deleteShow(showId: number): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_SHOWS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_SHOWS).delete(showId));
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

export async function exportBackup(): Promise<AppBackup> {
  const [shows, recentSearches] = await Promise.all([getAllShows(), getRecentSearches()]);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    shows: shows.map(normalizeShowForBackup),
    recentSearches,
  };
}

export async function importBackup(backup: AppBackup): Promise<number> {
  if (!backup || !Array.isArray(backup.shows)) {
    throw new Error('Archivo de copia de seguridad no válido');
  }
  const db = await openDb();
  const tx = db.transaction([STORE_SHOWS, STORE_META], 'readwrite');
  const store = tx.objectStore(STORE_SHOWS);

  let imported = 0;
  for (const show of backup.shows) {
    if (show && typeof show.id === 'number' && Array.isArray(show.episodes)) {
      await reqToPromise(store.put(normalizeShowForBackup(show)));
      imported += 1;
    }
  }

  if (Array.isArray(backup.recentSearches)) {
    await reqToPromise(
      tx.objectStore(STORE_META).put({
        key: 'recent_searches',
        value: backup.recentSearches.slice(0, 8),
      })
    );
  }

  return imported;
}
