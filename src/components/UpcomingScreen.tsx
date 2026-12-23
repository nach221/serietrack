import { useMemo, useState } from 'react';
import { Calendar, RefreshCw, Search, Tv } from 'lucide-react';
import type { Episode, TrackedShow } from '../types';

interface UpcomingScreenProps {
  shows: TrackedShow[];
  onOpenShow: (showId: number) => void;
  onRefreshAll: () => Promise<void>;
  onGoToSearch: () => void;
}

interface UpcomingEntry {
  show: TrackedShow;
  episode: Episode;
  airdate: string;
  diffDays: number;
}

type RangeFilter = '1y' | '6m' | '30d' | '7d' | 'today';

const SIX_MONTHS_DAYS = 183;
const ONE_YEAR_DAYS = 365;

function getLocalTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateMs(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getTime();
}

function formatCountdown(diffDays: number): string {
  if (diffDays === 0) return 'Hoy';
  if (diffDays === 1) return 'Mañana';
  if (diffDays < 7) return `En ${diffDays} días`;
  const weeks = Math.round(diffDays / 7);
  if (diffDays < 30) return weeks === 1 ? 'En 1 sem.' : `En ${weeks} sem.`;
  const months = Math.round(diffDays / 30);
  return months === 1 ? 'En 1 mes' : `En ${months} meses`;
}

function formatDateLabel(dateStr: string): string {
  const ms = parseDateMs(dateStr);
  return new Intl.DateTimeFormat('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(ms));
}

function formatCode(ep: Episode): string {
  return `T${String(ep.season).padStart(2, '0')}E${String(ep.number).padStart(2, '0')}`;
}

export function UpcomingScreen({
  shows,
  onOpenShow,
  onRefreshAll,
  onGoToSearch,
}: UpcomingScreenProps) {
  const [range, setRange] = useState<RangeFilter>('6m');
  const [refreshing, setRefreshing] = useState(false);

  const entries = useMemo<UpcomingEntry[]>(() => {
    const todayKey = getLocalTodayKey();
    const todayMs = parseDateMs(todayKey);
    const list: UpcomingEntry[] = [];

    for (const show of shows) {
      if (show.listStatus === 'dropped') continue;
      const watchedSet = new Set(show.watchedIds);
      for (const ep of show.episodes) {
        if (!ep.airdate || ep.airdate < todayKey) continue;
        if (watchedSet.has(ep.id)) continue;
        const diffDays = Math.round((parseDateMs(ep.airdate) - todayMs) / 86_400_000);
        if (diffDays > ONE_YEAR_DAYS) continue;
        list.push({ show, episode: ep, airdate: ep.airdate, diffDays });
      }
    }

    return list.sort((a, b) => {
      if (a.airdate !== b.airdate) return a.airdate.localeCompare(b.airdate);
      if (a.show.name !== b.show.name) return a.show.name.localeCompare(b.show.name);
      return a.episode.number - b.episode.number;
    });
  }, [shows]);

  const counts = useMemo(
    () => ({
      oneYear: entries.length,
      sixMonths: entries.filter((e) => e.diffDays <= SIX_MONTHS_DAYS).length,
      month: entries.filter((e) => e.diffDays <= 30).length,
      week: entries.filter((e) => e.diffDays <= 7).length,
      today: entries.filter((e) => e.diffDays === 0).length,
    }),
    [entries]
  );

  const filtered = useMemo(() => {
    if (range === 'today') return entries.filter((e) => e.diffDays === 0);
    if (range === '7d') return entries.filter((e) => e.diffDays <= 7);
    if (range === '30d') return entries.filter((e) => e.diffDays <= 30);
    if (range === '6m') return entries.filter((e) => e.diffDays <= SIX_MONTHS_DAYS);
    return entries;
  }, [entries, range]);

  const groups = useMemo(() => {
    const buckets: Array<{ key: string; title: string; items: UpcomingEntry[] }> = [
      { key: 'today', title: 'Hoy', items: [] },
      { key: 'week', title: 'Próximos 7 días', items: [] },
      { key: 'month', title: 'Este mes', items: [] },
      { key: 'sixMonths', title: 'Próximos 6 meses', items: [] },
      { key: 'year', title: 'Próximo año (6-12 meses)', items: [] },
    ];

    for (const item of filtered) {
      if (item.diffDays === 0) buckets[0].items.push(item);
      else if (item.diffDays <= 7) buckets[1].items.push(item);
      else if (item.diffDays <= 30) buckets[2].items.push(item);
      else if (item.diffDays <= SIX_MONTHS_DAYS) buckets[3].items.push(item);
      else buckets[4].items.push(item);
    }

    return buckets.filter((b) => b.items.length > 0);
  }, [filtered]);

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await onRefreshAll();
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <section className="screen">
      <div className="top-header">
        <div>
          <h1 className="brand-title">
            Próximos<span className="brand-dot">.</span>
          </h1>
          <p className="subtitle">
            {range === '1y'
              ? 'Capítulos de tus series en el próximo año'
              : 'Capítulos de tus series en los próximos 6 meses'}
          </p>
        </div>
        {shows.length > 0 && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
          >
            <RefreshCw size={15} className={refreshing ? 'spin' : undefined} />
            {refreshing ? 'Actualizando' : 'Actualizar'}
          </button>
        )}
      </div>

      {entries.length > 0 && (
        <div className="chips-row">
          <button
            type="button"
            className={`chip ${range === '1y' ? 'active' : ''}`}
            onClick={() => setRange('1y')}
          >
            1 año <span className="chip-count">{counts.oneYear}</span>
          </button>
          <button
            type="button"
            className={`chip ${range === '6m' ? 'active' : ''}`}
            onClick={() => setRange('6m')}
          >
            6 meses <span className="chip-count">{counts.sixMonths}</span>
          </button>
          <button
            type="button"
            className={`chip ${range === '30d' ? 'active' : ''}`}
            onClick={() => setRange('30d')}
          >
            30 días <span className="chip-count">{counts.month}</span>
          </button>
          <button
            type="button"
            className={`chip ${range === '7d' ? 'active' : ''}`}
            onClick={() => setRange('7d')}
          >
            7 días <span className="chip-count">{counts.week}</span>
          </button>
          <button
            type="button"
            className={`chip ${range === 'today' ? 'active' : ''}`}
            onClick={() => setRange('today')}
          >
            Hoy <span className="chip-count">{counts.today}</span>
          </button>
        </div>
      )}

      {shows.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Tv size={26} />
          </div>
          <div className="empty-title">Sin series seguidas todavía</div>
          <p className="empty-desc">
            Sigue algunas series desde Buscar para ver aquí su calendario de próximos estrenos.
          </p>
          <button type="button" className="btn-primary" onClick={onGoToSearch}>
            <Search size={16} /> Buscar series
          </button>
        </div>
      ) : groups.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">
            <Calendar size={24} />
          </div>
          <div className="empty-title">No hay estrenos próximos</div>
          <p className="empty-desc">
            Ninguna de tus series seguidas tiene capítulos pendientes con fecha futura en este filtro. Pulsa actualizar para comprobar novedades en TVMaze.
          </p>
        </div>
      ) : (
        groups.map((group) => (
          <div key={group.key} className="upcoming-group">
            <div className="upcoming-group-title">{group.title}</div>
            <div className="cards-list">
              {group.items.map(({ show, episode, airdate, diffDays }) => {
                const thumb = episode.image ?? show.image;
                return (
                  <button
                    key={`${show.id}-${episode.id}`}
                    type="button"
                    className="show-card upcoming-card"
                    onClick={() => onOpenShow(show.id)}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={`${show.name} ${formatCode(episode)}`}
                        className="upcoming-thumb"
                        loading="lazy"
                      />
                    ) : (
                      <div className="upcoming-thumb ep-thumb-placeholder">
                        {formatCode(episode)}
                      </div>
                    )}

                    <div className="card-body">
                      <div className="card-title-row">
                        <span className="card-title">{show.name}</span>
                        <span className={`countdown-badge ${diffDays <= 1 ? 'soon' : ''}`}>
                          {formatCountdown(diffDays)}
                        </span>
                      </div>

                      <p className="next-ep-label">
                        {formatCode(episode)} · {episode.name}
                      </p>

                      <div className="card-meta">
                        <span>{formatDateLabel(airdate)}</span>
                        {show.network && <span>• {show.network}</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ))
      )}
    </section>
  );
}
