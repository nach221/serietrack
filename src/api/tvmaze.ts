import type { Episode, ShowSummary, TrackedShow } from '../types';

const BASE_URL = 'https://api.tvmaze.com';

interface TvMazeImage {
  medium?: string;
  original?: string;
}

interface TvMazeShow {
  id: number;
  name: string;
  image?: TvMazeImage | null;
  premiered?: string | null;
  status?: string | null;
  genres?: string[];
  rating?: { average?: number | null };
  summary?: string | null;
  network?: { name?: string | null } | null;
  webChannel?: { name?: string | null } | null;
  externals?: {
    imdb?: string | null;
    thetvdb?: number | null;
  };
  _embedded?: {
    episodes?: TvMazeEpisode[];
  };
}

export interface TvMazeExternalIds {
  imdb: string | null;
  thetvdb: number | null;
}

export async function fetchTvMazeExternalIds(showId: number): Promise<TvMazeExternalIds> {
  try {
    const res = await fetch(`${BASE_URL}/shows/${showId}`);
    if (!res.ok) return { imdb: null, thetvdb: null };
    const raw = (await res.json()) as TvMazeShow;
    return {
      imdb: raw.externals?.imdb ?? null,
      thetvdb: typeof raw.externals?.thetvdb === 'number' ? raw.externals.thetvdb : null,
    };
  } catch {
    return { imdb: null, thetvdb: null };
  }
}

interface TvMazeEpisode {
  id: number;
  season: number;
  number: number | null;
  name: string;
  airdate?: string | null;
  runtime?: number | null;
  summary?: string | null;
  image?: TvMazeImage | null;
}

function stripHtml(html: string | null | undefined): string | null {
  if (!html) return null;
  return html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim() || null;
}

function mapShow(raw: TvMazeShow): ShowSummary {
  return {
    id: raw.id,
    name: raw.name,
    image: raw.image?.original ?? raw.image?.medium ?? null,
    premiered: raw.premiered ?? null,
    status: raw.status ?? null,
    genres: raw.genres ?? [],
    rating: raw.rating?.average ?? null,
    summary: stripHtml(raw.summary),
    network: raw.network?.name ?? raw.webChannel?.name ?? null,
  };
}

function mapEpisode(raw: TvMazeEpisode): Episode {
  return {
    id: raw.id,
    season: raw.season,
    number: raw.number ?? 0,
    name: raw.name,
    airdate: raw.airdate ?? null,
    runtime: raw.runtime ?? null,
    summary: stripHtml(raw.summary),
    image: raw.image?.medium ?? raw.image?.original ?? null,
  };
}

export async function searchShows(query: string, signal?: AbortSignal): Promise<ShowSummary[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const res = await fetch(`${BASE_URL}/search/shows?q=${encodeURIComponent(trimmed)}`, {
    signal,
  });

  if (!res.ok) {
    throw new Error(`Error al buscar (${res.status})`);
  }

  const data = (await res.json()) as Array<{ show: TvMazeShow }>;
  return data.map((entry) => mapShow(entry.show));
}

export async function fetchShowWithEpisodes(showId: number): Promise<TrackedShow> {
  const res = await fetch(`${BASE_URL}/shows/${showId}?embed=episodes`);
  if (!res.ok) {
    throw new Error(`No se pudo cargar la serie (${res.status})`);
  }

  const raw = (await res.json()) as TvMazeShow;
  const episodes = (raw._embedded?.episodes ?? [])
    .filter((ep) => ep.season > 0)
    .map(mapEpisode)
    .sort((a, b) => (a.season !== b.season ? a.season - b.season : a.number - b.number));

  const now = Date.now();
  return {
    ...mapShow(raw),
    episodes,
    watchedIds: [],
    addedAt: now,
    updatedAt: now,
  };
}
