import { useRef, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { migrateTvMazeShowToTmdb, validateTmdbKey } from '../api/tmdb';
import {
  pullEncryptedSyncFromDrive,
  pushEncryptedSyncToDrive,
  signInWithGoogle,
  type GoogleAuthSession,
} from '../cloud/googleDrive';
import type { AppBackup, TrackedShow } from '../types';

interface SettingsScreenProps {
  shows: TrackedShow[];
  tmdbKey: string;
  googleClientId: string;
  syncPassphrase: string;
  lastSyncAt: string | null;
  googleSession: GoogleAuthSession | null;
  onSaveTmdbKey: (key: string) => Promise<void>;
  onSaveGoogleClientId: (clientId: string) => Promise<void>;
  onSaveSyncPassphrase: (pass: string) => Promise<void>;
  onGoogleSessionChange: (session: GoogleAuthSession | null) => void;
  onBuildBackup: () => Promise<AppBackup>;
  onApplyCloudRestore: (tmdbKey: string | null, backup: AppBackup | null) => Promise<{
    total: number;
    favorites: number;
    dropped: number;
    watchlist: number;
  }>;
  onMarkSyncedNow: () => Promise<void>;
  onReplaceShow: (oldShowId: number, newShow: TrackedShow) => Promise<void>;
  onExportBackup: (includeTmdbKey: boolean) => Promise<void>;
  onImportBackup: (file: File) => Promise<void>;
  onOpenImportList: () => void;
  onClearAll: () => Promise<void>;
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
  googleClientId,
  syncPassphrase,
  lastSyncAt,
  googleSession,
  onSaveTmdbKey,
  onSaveGoogleClientId,
  onSaveSyncPassphrase,
  onGoogleSessionChange,
  onBuildBackup,
  onApplyCloudRestore,
  onMarkSyncedNow,
  onReplaceShow,
  onExportBackup,
  onImportBackup,
  onOpenImportList,
  onClearAll,
}: SettingsScreenProps) {
  const backupFileRef = useRef<HTMLInputElement>(null);
  const [includeTmdbKey, setIncludeTmdbKey] = useState(false);
  const [inputKey, setInputKey] = useState(tmdbKey);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [clientIdInput, setClientIdInput] = useState(googleClientId);
  const [passInput, setPassInput] = useState(syncPassphrase);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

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

  async function handleGoogleSignIn() {
    const trimmedClient = clientIdInput.trim();
    if (!trimmedClient) {
      setCloudMsg({ kind: 'err', text: 'Pega primero tu Google OAuth Web Client ID.' });
      return;
    }

    setCloudBusy(true);
    setCloudMsg(null);
    try {
      await onSaveGoogleClientId(trimmedClient);
      await onSaveSyncPassphrase(passInput);

      const session = await signInWithGoogle(trimmedClient);
      onGoogleSessionChange(session);

      // Only auto-restore on a clean install (no local shows) so we never overwrite local progress
      if (shows.length === 0) {
        const restored = await pullEncryptedSyncFromDrive(session, passInput);
        if (restored.foundConfigFile || restored.foundBackupFile) {
          const summary = await onApplyCloudRestore(restored.tmdbKey, restored.backup);
          if (restored.tmdbKey) setInputKey(restored.tmdbKey);
          await onMarkSyncedNow();
          setCloudMsg({
            kind: 'ok',
            text: `Conectado como ${session.user.email}. Restauradas ${summary.total} series (${summary.favorites} fav · ${summary.dropped} aban · ${summary.watchlist} interés)${restored.tmdbKey ? ' y clave TMDB descifrada.' : '.'}`,
          });
        } else {
          setCloudMsg({
            kind: 'ok',
            text: `Conectado como ${session.user.email}. No hay copia previa en Drive: pulsa "Subir copia" para crearla.`,
          });
        }
      } else {
        setCloudMsg({
          kind: 'ok',
          text: `Conectado como ${session.user.email}. Tus datos locales no se han sobrescrito (usa "Subir copia" o "Restaurar" cuando quieras).`,
        });
      }
    } catch (err) {
      setCloudMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudo conectar con Google Drive.',
      });
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleCloudPush() {
    if (!googleSession) return;
    setCloudBusy(true);
    setCloudMsg(null);
    try {
      await onSaveSyncPassphrase(passInput);
      const backup = await onBuildBackup();
      await pushEncryptedSyncToDrive(googleSession, passInput, backup, tmdbKey);
      await onMarkSyncedNow();
      setCloudMsg({
        kind: 'ok',
        text: `Copia cifrada subida a tu Drive privado (${backup.shows.length} series${tmdbKey ? ' + clave TMDB cifrada' : ''}).`,
      });
    } catch (err) {
      setCloudMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Error al subir la copia a Drive.',
      });
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleCloudPull() {
    if (!googleSession) return;
    setCloudBusy(true);
    setCloudMsg(null);
    try {
      await onSaveSyncPassphrase(passInput);
      const restored = await pullEncryptedSyncFromDrive(googleSession, passInput);
      if (!restored.foundConfigFile && !restored.foundBackupFile) {
        setCloudMsg({ kind: 'err', text: 'No se encontró ninguna copia en tu Drive privado.' });
        return;
      }
      const summary = await onApplyCloudRestore(restored.tmdbKey, restored.backup);
      if (restored.tmdbKey) setInputKey(restored.tmdbKey);
      await onMarkSyncedNow();
      setCloudMsg({
        kind: 'ok',
        text: `Restauradas ${summary.total} series (${summary.favorites} fav · ${summary.dropped} aban · ${summary.watchlist} interés)${restored.tmdbKey ? ' y clave TMDB descifrada.' : '.'}`,
      });
    } catch {
      setCloudMsg({
        kind: 'err',
        text: 'No se pudo descifrar la copia. Revisa la frase de cifrado.',
      });
    } finally {
      setCloudBusy(false);
    }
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
          <p className="subtitle">TMDB, respaldo cifrado en Google Drive y migración</p>
        </div>
      </div>

      {/* Google Drive encrypted sync */}
      <div className="panel-card">
        <div className="settings-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Cloud size={19} color="#38bdf8" />
            <h2 className="panel-title">Google Drive cifrado</h2>
          </div>
          <span className={`badge-status ${googleSession ? 'connected' : 'watchlist'}`}>
            {googleSession ? 'Conectado' : 'Sin sesión'}
          </span>
        </div>

        <p className="panel-desc">
          Guarda tus series y tu clave de TMDB en la carpeta privada oculta de tu Google Drive (
          <code>appDataFolder</code>), cifradas con <strong>AES-256-GCM</strong> y nombres opacos (
          <code>st_cfg_9f3a.dat</code> / <code>st_lib_7c2e.dat</code>). Al entrar en un dispositivo
          limpio e iniciar sesión, se detecta, descifra y restaura todo automáticamente.
        </p>

        {!googleSession ? (
          <>
            <ol className="settings-steps">
              <li>
                En Google Cloud Console crea un <strong>OAuth Client ID (Web)</strong> y habilita{' '}
                <em>Google Drive API</em>.
              </li>
              <li>
                Añade tu dominio web (o <code>http://localhost:5173</code>) en{' '}
                <em>Orígenes autorizados de JavaScript</em>.
              </li>
            </ol>

            <input
              type="text"
              className="settings-input"
              value={clientIdInput}
              onChange={(e) => setClientIdInput(e.target.value)}
              placeholder="123456-abc.apps.googleusercontent.com"
              autoComplete="off"
              aria-label="Google OAuth Client ID"
            />
          </>
        ) : (
          <p className="panel-desc" style={{ color: '#f1f5f9' }}>
            Cuenta: <strong style={{ color: '#38bdf8' }}>{googleSession.user.email}</strong>
            {lastSyncAt && (
              <>
                <br />
                <span className="ep-meta">
                  Última sincronización:{' '}
                  {new Intl.DateTimeFormat('es-ES', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  }).format(new Date(lastSyncAt))}
                </span>
              </>
            )}
          </p>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label
            className="ep-meta"
            style={{ display: 'flex', alignItems: 'center', gap: 5, color: '#94a3b8' }}
          >
            <Lock size={13} /> Frase de cifrado extra (opcional, recomendada)
          </label>
          <input
            type="password"
            className="settings-input"
            value={passInput}
            onChange={(e) => setPassInput(e.target.value)}
            placeholder="Déjala vacía para descifrado automático con tu cuenta"
            autoComplete="off"
            aria-label="Frase de cifrado extra"
          />
        </div>

        {cloudMsg && (
          <p
            style={{
              fontSize: '0.84rem',
              color: cloudMsg.kind === 'ok' ? '#22d3ee' : '#f87171',
              lineHeight: 1.4,
            }}
          >
            {cloudMsg.text}
          </p>
        )}

        <div className="actions-row">
          {!googleSession ? (
            <button
              type="button"
              className="btn-primary"
              disabled={cloudBusy}
              onClick={() => void handleGoogleSignIn()}
            >
              {cloudBusy ? <Loader2 size={15} className="spin" /> : <Cloud size={15} />}
              {cloudBusy ? 'Conectando...' : 'Iniciar sesión con Google'}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn-primary"
                disabled={cloudBusy}
                onClick={() => void handleCloudPush()}
              >
                {cloudBusy ? <Loader2 size={15} className="spin" /> : <CloudUpload size={15} />}
                Subir copia
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={cloudBusy}
                onClick={() => void handleCloudPull()}
              >
                <CloudDownload size={15} /> Restaurar
              </button>
              <button
                type="button"
                className="btn-danger"
                disabled={cloudBusy}
                onClick={() => {
                  onGoogleSessionChange(null);
                  setCloudMsg({ kind: 'ok', text: 'Sesión de Google cerrada.' });
                }}
              >
                <LogOut size={15} /> Salir
              </button>
            </>
          )}
        </div>
      </div>

      {/* TMDB */}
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
          según tus favoritas.
        </p>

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

      {/* Migration */}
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

      {/* Import TXT list wizard */}
      <div className="panel-card">
        <div className="settings-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <FileText size={19} color="#38bdf8" />
            <h2 className="panel-title">Importar listado (.txt)</h2>
          </div>
        </div>
        <p className="panel-desc">
          Sirve para cargar varias series de golpe desde un archivo de texto (una serie por línea) o pegando los títulos. El asistente las busca una a una para que confirmes cuál es la correcta y elijas si la has visto entera, sin empezar, o enviarla a <strong>Interés</strong> o <strong>Abandonadas</strong>.
        </p>
        <div className="actions-row">
          <button type="button" className="btn-secondary" onClick={onOpenImportList}>
            <FileText size={16} /> Abrir asistente .txt
          </button>
        </div>
      </div>

      {/* Local database (moved from Progress) */}
      <div className="panel-card">
        <h2 className="panel-title">Base de datos local (IndexedDB)</h2>
        <p className="panel-desc">
          Tus series, temporadas, capítulos vistos y categorías se guardan en este dispositivo sin necesidad de cuenta. Exporta un archivo JSON si quieres una copia manual o pasar tus datos a otro equipo.
        </p>

        {isConnected && (
          <label className="settings-checkbox">
            <input
              type="checkbox"
              checked={includeTmdbKey}
              onChange={(e) => setIncludeTmdbKey(e.target.checked)}
            />
            <span>Incluir mi clave de TMDB en la copia JSON</span>
          </label>
        )}

        <div className="actions-row">
          <button
            type="button"
            className="btn-primary"
            onClick={() => void onExportBackup(includeTmdbKey)}
          >
            <Download size={16} /> Exportar copia
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => backupFileRef.current?.click()}
          >
            <Upload size={16} /> Importar copia
          </button>

          <input
            ref={backupFileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImportBackup(file);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Maintenance zone (moved from Progress) */}
      <div className="panel-card">
        <h2 className="panel-title">Zona de mantenimiento</h2>
        <p className="panel-desc">
          Borra todas las series, capítulos marcados, búsquedas recientes y configuración local de este dispositivo.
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
