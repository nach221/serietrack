import type { Episode } from '../types';

export function getLocalTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isEpisodeTba(ep: Episode): boolean {
  return !ep.airdate;
}

export function isEpisodeAired(ep: Episode, todayKey: string = getLocalTodayKey()): boolean {
  if (!ep.airdate) return false;
  return ep.airdate <= todayKey;
}

export function isEpisodeUnaired(ep: Episode, todayKey: string = getLocalTodayKey()): boolean {
  return Boolean(ep.airdate && ep.airdate > todayKey);
}

export function isEpisodeNotYetAired(ep: Episode, todayKey: string = getLocalTodayKey()): boolean {
  return !isEpisodeAired(ep, todayKey);
}

export function formatEpisodeCode(ep: Episode): string {
  return `T${String(ep.season).padStart(2, '0')}E${String(ep.number).padStart(2, '0')}`;
}
