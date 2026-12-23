import { useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Cloud,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { migrateTvMazeShowToTmdb, validateTmdbKey } from '../api/tmdb';
import type { TrackedShow } from '../types';

interface SettingsScreenProps {
  shows: TrackedShow[];
  tmdbKey: string;
  onSaveTmdbKey: (key: string) => Promise<void>;
  onReplaceShow: (oldShowId: number, newShow: TrackedShow) => Promise<void>;
}

interface MigrationProgress {
  done: number;
  total: number;
  migrated: number;
  failed: string[];
  currentName: string;
}

export function SettingsScreen({
  shows,
  tmdbKey,
  onSaveTmdbKey,
  onReplaceShow,
}: SettingsScreenProps) {
  const [inputKey, setInputKey] = useState(tmdbKey);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [migrating, setMigrating] = useState(false);
  const [progress, setProgress] = useState<MigrationProgress | null>(null);
  const cancelRef = useRef(false);

  const isConnected = tmdbKey.trim().length > 0;
  const legacyShows = shows.filter((s) => s.source !== 'tmdb');

  async function handleSave() {
    const trimmed = inputKey.trim();
    if (!trimmed) {
      setStatusMsg({ kind: 'err', text: 'Pega una API Key o Read Access Token de TMDB.' });
      return;
    }

    setTesting(true);
    setStatusMsg(null);
    try {
      await validateTmdbKey(trimmed);
      await onSaveTmdbKey(trimmed);
      setStatusMsg({
        kind: 'ok',
        text: 'Conectado a TMDB en español (tendencias y recomendaciones activadas).',
      });
    } catch {
      setStatusMsg({
        kind: 'err',
        text: 'La clave no es válida o no hay conexión. Revisa que sea de TMDB (v3 o v4).',
      });
    } finally {
      setTesting(false);
    }
  }

  async function handleRemove() {
    await onSaveTmdbKey('');
    setInputKey('');
    setStatusMsg({ kind: 'ok', text: 'Clave eliminada. La búsqueda vuelve a usar TVMaze.' });
  }

  async function handleMigrate() {
    if (!isConnected || legacyShows.length === 0) return;

    const ok = window.confirm(
      `Se migrarán ${legacyShows.length} series de TVMaze a TMDB en español, conservando tus capítulos vistos, favoritas, abandonadas e interés. ¿Continuar?`
    );
    if (!ok) return;

    cancelRef.current = false;
    setMigrating(true);

    const targets = [...legacyShows];
    let migrated = 0;
    const failed: string[] = [];

    setProgress({
      done: 0,
      total: targets.length,
      migrated: 0,
      failed: [],
      currentName: targets[0]?.name ?? '',
    });

    for (let i = 0; i < targets.length; i += 1) {
      if (cancelRef.current) break;
      const show = targets[i];

      setProgress({
        done: i,
        total: targets.length,
        migrated,
        failed: [...failed],
        currentName: show.name,
      });

      try {
        const result = await migrateTvMazeShowToTmdb(show, tmdbKey);
        if (result) {
          await onReplaceShow(result.oldId, result.newShow);
          migrated += 1;
        } else {
          failed.push(show.name);
        }
      } catch {
        failed.push(show.name);
      }

      // Small pause to stay gentle with APIs
      await new Promise((r) => window.setTimeout(r, 120));
    }

    setProgress({
      done: cancelRef.current ? migrated + failed.length : targets.length,
      total: targets.length,
      migrated,
      failed,
      currentName: '',
    });
    setMigrating(false);
  }

  const progressPct =
    progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <section className="screen">
      <div className="top-header">
        <div>
          <h1 className="brand-title">
            Ajustes<span className="brand-dot">.</span>
          </h1>
          <p className="subtitle">Configuración de TMDB y migración de tu biblioteca</p>
        </div>
      </div>

      <div className="panel-card">
        <div className="settings-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <KeyRound size={19} color="#38bdf8" />
            <h2 className="panel-title">TMDB (español)</h2>
          </div>
          <span className={`badge-status ${isConnected ? 'connected' : 'watchlist'}`}>
            {isConnected ? 'Conectado' : 'Sin clave'}
          </span>
        </div>

        <p className="panel-desc">
          Con tu clave gratuita de TMDB tendrás <strong>sinopsis en español</strong>,{' '}
          <strong>tendencias semanales</strong> y <strong>recomendaciones personalizadas</strong>{' '}
          según tus favoritas. La clave se guarda únicamente en este dispositivo.
        </p>

        <ol className="settings-steps">
          <li>Crea una cuenta gratuita en TMDB.</li>
          <li>
            Ve a <em>Configuración → API</em> y copia tu <strong>API Key (v3)</strong> o{' '}
            <strong>Read Access Token (v4)</strong>.
          </li>
          <li>
            Pégala aquí abajo y pulsa <strong>Probar y guardar</strong>.
          </li>
        </ol>

        <a
          href="https://www.themoviedb.org/settings/api"
          target="_blank"
          rel="noreferrer"
          className="btn-secondary"
          style={{ width: 'fit-content', textDecoration: 'none' }}
        >
          <ExternalLink size={15} /> Abrir TMDB API
        </a>

        <input
          type="password"
          className="settings-input"
          value={inputKey}
          onChange={(e) => setInputKey(e.target.value)}
          placeholder="Pega tu API Key o Read Access Token..."
          autoComplete="off"
          aria-label="Clave API de TMDB"
        />

        {statusMsg && (
          <p
            style={{
              fontSize: '0.84rem',
              color: statusMsg.kind === 'ok' ? '#22d3ee' : '#f87171',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {statusMsg.kind === 'ok' && <CheckCircle2 size={15} />}
            {statusMsg.text}
          </p>
        )}

        <div className="actions-row">
          <button
            type="button"
            className="btn-primary"
            disabled={testing || migrating}
            onClick={() => void handleSave()}
          >
            {testing ? <Loader2 size={15} className="spin" /> : <ShieldCheck size={15} />}
            {testing ? 'Comprobando...' : 'Probar y guardar'}
          </button>

          {isConnected && (
            <button
              type="button"
              className="btn-danger"
              disabled={migrating}
              onClick={() => void handleRemove()}
            >
              <Trash2 size={15} /> Quitar clave
            </button>
          )}
        </div>
      </div>

      {isConnected && shows.length > 0 && (
        <div className="panel-card">
          <div className="settings-header-row">
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <ArrowRightLeft size={19} color="#38bdf8" />
              <h2 className="panel-title">Migrar series a TMDB</h2>
            </div>
            <span className={`badge-status ${legacyShows.length === 0 ? 'connected' : 'watchlist'}`}>
              {legacyShows.length === 0 ? 'Todo migrado' : `${legacyShows.length} TVMaze`}
            </span>
          </div>

          <p className="panel-desc">
            {legacyShows.length === 0
              ? 'Todas tus series ya están conectadas a TMDB con descripciones y capítulos en español.'
              : `Tienes ${legacyShows.length} ${legacyShows.length === 1 ? 'serie' : 'series'} de TVMaze. La migración cruza cada serie por IMDb/TVDB (o título + año) y conserva todos tus capítulos vistos, favoritas, abandonadas e interés.`}
          </p>

          {progress && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="progress-row">
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progressPct}%` }} />
                </div>
                <span className="progress-text">
                  {progress.done}/{progress.total} ({progressPct}%)
                </span>
              </div>
              <p className="ep-meta">
                {migrating
                  ? `Migrando: ${progress.currentName}...`
                  : `Completado: ${progress.migrated} migradas · ${progress.failed.length} sin coincidencia`}
              </p>
              {!migrating && progress.failed.length > 0 && (
                <p className="ep-meta" style={{ color: '#f87171' }}>
                  No encontradas: {progress.failed.slice(0, 8).join(', ')}
                  {progress.failed.length > 8 ? ` y ${progress.failed.length - 8} más` : ''}
                </p>
              )}
            </div>
          )}

          {legacyShows.length > 0 && (
            <div className="actions-row">
              {!migrating ? (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => void handleMigrate()}
                >
                  <ArrowRightLeft size={15} /> Migrar {legacyShows.length} series
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-danger"
                  onClick={() => {
                    cancelRef.current = true;
                  }}
                >
                  <X size={15} /> Detener (se guarda lo migrado)
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="panel-card" style={{ opacity: 0.85 }}>
        <div className="settings-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Cloud size={19} color="#64748b" />
            <h2 className="panel-title">Cuenta de Google</h2>
          </div>
          <span className="badge-status watchlist">Fase 3</span>
        </div>
        <p className="panel-desc">
          Próximamente podrás iniciar sesión con Google para guardar y restaurar tu copia de series
          (y tu clave de TMDB) automáticamente entre web y Android usando tu Google Drive privado.
        </p>
      </div>
    </section>
  );
}
