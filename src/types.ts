export interface Episode {
  id: number;
  season: number;
  number: number;
  name: string;
  airdate: string | null;
  runtime: number | null;
  summary: string | null;
  image: string | null;
}

export type ShowSource = 'tvmaze' | 'tmdb';

export interface ShowSummary {
  id: number;
  name: string;
  image: string | null;
  premiered: string | null;
  status: string | null;
  genres: string[];
  rating: number | null;
  summary: string | null;
  network: string | null;
  source?: ShowSource;
  tmdbId?: number;
}

export type ShowListStatus = 'active' | 'dropped' | 'watchlist';

export interface TrackedShow extends ShowSummary {
  episodes: Episode[];
  /** Array of watched episode IDs */
  watchedIds: number[];
  /** Independent favorite flag */
  isFavorite?: boolean;
  /** Tracking bucket: active (default), dropped (Abandonadas), watchlist (Interés) */
  listStatus?: ShowListStatus;
  addedAt: number;
  updatedAt: number;
}

export interface SeasonGroup {
  season: number;
  episodes: Episode[];
  watchedCount: number;
  totalCount: number;
}

export type AppTab = 'shows' | 'upcoming' | 'search' | 'progress' | 'settings';

export interface AppBackup {
  version: 1;
  exportedAt: string;
  shows: TrackedShow[];
  recentSearches: string[];
  settings?: {
    tmdbApiKey?: string;
  };
}
