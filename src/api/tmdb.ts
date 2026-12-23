import type { Episode, ShowSummary, TrackedShow } from '../types';
import { fetchTvMazeExternalIds } from './tvmaze';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const IMG_POSTER = 'https://image.tmdb.org/t/p/w500';
const IMG_STILL = 'https://image.tmdb.org/t/p/w300';
const TMDB_ID_OFFSET = 1_000_000_000;

interface TmdbShowItem {
  id: number;
  name?: string;
  original_name?: string;
  overview?: string | null;
  poster_path?: string | null;
  first_air_date?: string | null;
  vote_average?: number | null;
  status?: string | null;
  genres?: Array<{ id: number; name: string }>;
  networks?: Array<{ id: number; name: string }>;
  seasons?: Array<{ season_number: number; episode_count?: number }>;
}

interface TmdbEpisodeItem {
  id: number;
  season_number: number;
  episode_number: number;
  name?: string;
  overview?: string | null;
  air_date?: string | null;
  runtime?: number | null;
  still_path?: string | null;
}

export function toLocalTmdbId(tmdbId: number): number {
  return TMDB_ID_OFFSET + tmdbId;
}

function buildAuth(key: string): { headers: Record<string, string>; queryParam: string } {
  const trimmed = key.trim();
  // v4 Read Access Tokens are JWTs (start with "eyJ" and are longer than v3 32-char keys)
  if (trimmed.length > 45 || trimmed.startsWith('eyJ')) {
    return {
      headers: { Authorization: `Bearer ${trimmed}` },
      queryParam: '',
    };
  }
  return {
    headers: {},
    queryParam: `api_key=${encodeURIComponent(trimmed)}`,
  };
}

async function tmdbFetch<T>(
  path: string,
  key: string,
  params: Record<string, string> = {},
  signal?: AbortSignal
): Promise<T> {
  const { headers, queryParam } = buildAuth(key);
  const search = new URLSearchParams({ language: 'es-ES', ...params });
  const url = `${TMDB_BASE}${path}?${queryParam ? `${queryParam}&` : ''}${search.toString()}`;
  const res = await fetch(url, { headers, signal });
  if (!res.ok) {
    throw new Error(`TMDB error (${res.status})`);
  }
  return (await res.json()) as T;
}

function mapStatus(tmdbStatus?: string | null): string | null {
  if (!tmdbStatus) return null;
  const s = tmdbStatus.toLowerCase();
  if (s === 'ended' || s === 'canceled' || s === 'cancelled') return 'Ended';
  if (s === 'returning series' || s === 'in production' || s === 'planned') return 'Running';
  return tmdbStatus;
}

function mapTmdbShow(raw: TmdbShowItem): ShowSummary {
  return {
    id: toLocalTmdbId(raw.id),
    tmdbId: raw.id,
    source: 'tmdb',
    name: raw.name || raw.original_name || 'Sin título',
    image: raw.poster_path ? `${IMG_POSTER}${raw.poster_path}` : null,
    premiered: raw.first_air_date || null,
    status: mapStatus(raw.status),
    genres: (raw.genres ?? []).map((g) => g.name),
    rating: typeof raw.vote_average === 'number' && raw.vote_average > 0 ? raw.vote_average : null,
    summary: raw.overview?.trim() || null,
    network: raw.networks?.[0]?.name ?? null,
  };
}

export async function validateTmdbKey(key: string): Promise<boolean> {
  const trimmed = key.trim();
  if (!trimmed) return false;
  await tmdbFetch<{ genres: Array<{ id: number; name: string }> }>('/genre/tv/list', trimmed);
  return true;
}

export async function searchTmdbShows(
  query: string,
  key: string,
  signal?: AbortSignal
): Promise<ShowSummary[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const data = await tmdbFetch<{ results: TmdbShowItem[] }>(
    '/search/tv',
    key,
    { query: trimmed, include_adult: 'false' },
    signal
  );
  return (data.results ?? []).map(mapTmdbShow);
}

export async function fetchTmdbTrending(key: string): Promise<ShowSummary[]> {
  const data = await tmdbFetch<{ results: TmdbShowItem[] }>('/trending/tv/week', key);
  return (data.results ?? []).slice(0, 16).map(mapTmdbShow);
}

export async function fetchTmdbShowWithEpisodes(
  tmdbId: number,
  key: string
): Promise<TrackedShow> {
  const detail = await tmdbFetch<TmdbShowItem>(`/tv/${tmdbId}`, key);
  const seasonNumbers = (detail.seasons ?? [])
    .map((s) => s.season_number)
    .filter((num) => num > 0)
    .sort((a, b) => a - b);

  // If overview is empty in es-ES, fall back to en-US for the show description only
  let summary = detail.overview?.trim() || null;
  if (!summary) {
    try {
      const en = await tmdbFetch<TmdbShowItem>(`/tv/${tmdbId}`, key, { language: 'en-US' });
      summary = en.overview?.trim() || null;
    } catch {
      // ignore fallback error
    }
  }

  const seasonResponses = await Promise.all(
    seasonNumbers.map((sNum) =>
      tmdbFetch<{ episodes?: TmdbEpisodeItem[] }>(`/tv/${tmdbId}/season/${sNum}`, key).catch(
        () => ({ episodes: [] })
      )
    )
  );

  const episodes: Episode[] = [];
  for (const sData of seasonResponses) {
    for (const ep of sData.episodes ?? []) {
      episodes.push({
        id: toLocalTmdbId(ep.id),
        season: ep.season_number,
        number: ep.episode_number,
        name: ep.name?.trim() || `Capítulo ${ep.episode_number}`,
        airdate: ep.air_date || null,
        runtime: typeof ep.runtime === 'number' ? ep.runtime : null,
        summary: ep.overview?.trim() || null,
        image: ep.still_path ? `${IMG_STILL}${ep.still_path}` : null,
      });
    }
  }

  episodes.sort((a, b) => (a.season !== b.season ? a.season - b.season : a.number - b.number));

  const now = Date.now();
  return {
    ...mapTmdbShow(detail),
    summary,
    episodes,
    watchedIds: [],
    addedAt: now,
    updatedAt: now,
  };
}

export async function fetchTmdbRecommendationsForLibrary(
  trackedShows: TrackedShow[],
  key: string
): Promise<ShowSummary[]> {
  if (trackedShows.length === 0) return [];

  // Prioritize favorites, then active completed/high-rated shows
  const seeds = [...trackedShows]
    .filter((s) => s.listStatus !== 'dropped')
    .sort((a, b) => {
      const favDiff = Number(Boolean(b.isFavorite)) - Number(Boolean(a.isFavorite));
      if (favDiff !== 0) return favDiff;
      return (b.rating ?? 0) - (a.rating ?? 0);
    })
    .slice(0, 3);

  const seedTmdbIds: number[] = [];
  for (const seed of seeds) {
    if (seed.tmdbId) {
      seedTmdbIds.push(seed.tmdbId);
    } else {
      try {
        const matches = await searchTmdbShows(seed.name, key);
        if (matches[0]?.tmdbId) seedTmdbIds.push(matches[0].tmdbId);
      } catch {
        // ignore lookup failures
      }
    }
  }

  if (seedTmdbIds.length === 0) return [];

  const existingTmdbIds = new Set(trackedShows.map((s) => s.tmdbId).filter(Boolean));
  const existingNames = new Set(trackedShows.map((s) => s.name.trim().toLowerCase()));

  const recLists = await Promise.all(
    seedTmdbIds.map((id) =>
      tmdbFetch<{ results: TmdbShowItem[] }>(`/tv/${id}/recommendations`, key).catch(() => ({
        results: [],
      }))
    )
  );

  const seen = new Set<number>();
  const combined: ShowSummary[] = [];

  for (const list of recLists) {
    for (const raw of list.results ?? []) {
      if (existingTmdbIds.has(raw.id) || seen.has(raw.id)) continue;
      const mapped = mapTmdbShow(raw);
      if (existingNames.has(mapped.name.trim().toLowerCase())) continue;
      seen.add(raw.id);
      combined.push(mapped);
    }
  }

  return combined.slice(0, 14);
}

async function findTmdbByExternalId(
  externalId: string | number,
  source: 'imdb_id' | 'tvdb_id',
  key: string
): Promise<ShowSummary | null> {
  try {
    const data = await tmdbFetch<{ tv_results?: TmdbShowItem[] }>(
      `/find/${encodeURIComponent(String(externalId))}`,
      key,
      { external_source: source }
    );
    const first = data.tv_results?.[0];
    return first ? mapTmdbShow(first) : null;
  } catch {
    return null;
  }
}

export interface MigrationResult {
  oldId: number;
  newShow: TrackedShow;
  matchedBy: 'imdb' | 'tvdb' | 'search';
  watchedPreserved: number;
  watchedOriginal: number;
}

export async function migrateTvMazeShowToTmdb(
  oldShow: TrackedShow,
  key: string
): Promise<MigrationResult | null> {
  let match: ShowSummary | null = null;
  let matchedBy: 'imdb' | 'tvdb' | 'search' = 'search';

  // 1. Try external IDs from TVMaze (highest accuracy)
  const externals = await fetchTvMazeExternalIds(oldShow.id);
  if (externals.imdb) {
    match = await findTmdbByExternalId(externals.imdb, 'imdb_id', key);
    if (match) matchedBy = 'imdb';
  }
  if (!match && externals.thetvdb) {
    match = await findTmdbByExternalId(externals.thetvdb, 'tvdb_id', key);
    if (match) matchedBy = 'tvdb';
  }

  // 2. Fallback: search by title + premiere year
  if (!match) {
    const candidates = await searchTmdbShows(oldShow.name, key);
    if (candidates.length === 0) return null;

    const oldYear = oldShow.premiered?.slice(0, 4) ?? null;
    const oldNameLower = oldShow.name.trim().toLowerCase();

    match =
      candidates.find(
        (c) =>
          oldYear &&
          c.premiered?.slice(0, 4) === oldYear &&
          c.name.trim().toLowerCase() === oldNameLower
      ) ??
      candidates.find((c) => oldYear && c.premiered?.slice(0, 4) === oldYear) ??
      candidates.find((c) => c.name.trim().toLowerCase() === oldNameLower) ??
      candidates[0];
    matchedBy = 'search';
  }

  if (!match?.tmdbId) return null;

  const tmdbShow = await fetchTmdbShowWithEpisodes(match.tmdbId, key);

  // Map watched episodes by (season, number)
  const oldWatchedSet = new Set(oldShow.watchedIds);
  const watchedKeys = new Set<string>();
  for (const ep of oldShow.episodes) {
    if (oldWatchedSet.has(ep.id)) {
      watchedKeys.add(`${ep.season}:${ep.number}`);
    }
  }

  const newWatchedIds = tmdbShow.episodes
    .filter((ep) => watchedKeys.has(`${ep.season}:${ep.number}`))
    .map((ep) => ep.id);

  const merged: TrackedShow = {
    ...tmdbShow,
    watchedIds: newWatchedIds,
    isFavorite: Boolean(oldShow.isFavorite),
    listStatus: oldShow.listStatus ?? 'active',
    addedAt: oldShow.addedAt,
    updatedAt: oldShow.updatedAt,
  };

  return {
    oldId: oldShow.id,
    newShow: merged,
    matchedBy,
    watchedPreserved: newWatchedIds.length,
    watchedOriginal: oldShow.watchedIds.length,
  };
}
