import { useMemo, useRef, useState } from 'react';
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import type { TrackedShow } from '../types';
import { getLocalTodayKey, isEpisodeAired } from '../utils/episodes';

interface ProgressScreenProps {
  shows: TrackedShow[];
  hasTmdbKey: boolean;
  onExport: (includeTmdbKey: boolean) => Promise<void>;
  onImport: (file: File) => Promise<void>;
  onOpenImportList: () => void;
  onClearAll: () => Promise<void>;
}

export function ProgressScreen({
  shows,
  hasTmdbKey,
  onExport,
  onImport,
  onOpenImportList,
  onClearAll,
}: ProgressScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [includeTmdbKey, setIncludeTmdbKey] = useState(false);

  const stats = useMemo(() => {
    const todayKey = getLocalTodayKey();
    let watchedEpisodes = 0;
    let totalMinutes = 0;
    let completedShows = 0;

    for (const show of shows) {
      const watchedSet = new Set(show.watchedIds);
      const airedEpisodes = show.episodes.filter((ep) => isEpisodeAired(ep, todayKey));
      const watchedInShow = show.episodes.filter((ep) => watchedSet.has(ep.id));
      const watchedAiredCount = airedEpisodes.filter((ep) => watchedSet.has(ep.id)).length;
      watchedEpisodes += watchedInShow.length;
      for (const ep of watchedInShow) {
        totalMinutes += ep.runtime ?? 42;
      }
      if (airedEpisodes.length > 0 && watchedAiredCount === airedEpisodes.length) {
        completedShows += 1;
      }
    }

    return {
      totalShows: shows.length,
      completedShows,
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
          <p className="subtitle">Resumen y copia de seguridad de tu base de datos local</p>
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
        <h2 className="panel-title">Base de datos local (IndexedDB)</h2>
        <p className="panel-desc">
          Tus series, temporadas y capítulos vistos se guardan directamente en tu dispositivo (funciona en web y Android sin servidor ni cuenta). Exporta un JSON si quieres pasarlo de un móvil a otro.
        </p>

        {hasTmdbKey && (
          <label className="settings-checkbox">
            <input
              type="checkbox"
              checked={includeTmdbKey}
              onChange={(e) => setIncludeTmdbKey(e.target.checked)}
            />
            <span>Incluir mi clave de TMDB en la copia JSON (útil para restaurar en otro móvil)</span>
          </label>
        )}

        <div className="actions-row">
          <button
            type="button"
            className="btn-primary"
            onClick={() => void onExport(includeTmdbKey)}
          >
            <Download size={16} /> Exportar copia
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} /> Importar copia
          </button>

          <button type="button" className="btn-secondary" onClick={onOpenImportList}>
            <FileText size={16} /> Añadir lista .txt
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImport(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="panel-card">
        <h2 className="panel-title">Zona de mantenimiento</h2>
        <p className="panel-desc">
          Series completadas: <strong style={{ color: '#38bdf8' }}>{stats.completedShows}</strong>.
        </p>
        <div className="actions-row">
          <button
            type="button"
            className="btn-danger"
            onClick={() => {
              if (window.confirm('¿Seguro que quieres borrar todas tus series y capítulos guardados?')) {
                void onClearAll();
              }
            }}
          >
            <Trash2 size={16} /> Borrar todos los datos
          </button>
        </div>
      </div>
    </section>
  );
}
