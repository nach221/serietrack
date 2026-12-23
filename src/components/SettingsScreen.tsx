import { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { validateTmdbKey } from '../api/tmdb';

interface SettingsScreenProps {
  tmdbKey: string;
  onSaveTmdbKey: (key: string) => Promise<void>;
}

export function SettingsScreen({ tmdbKey, onSaveTmdbKey }: SettingsScreenProps) {
  const [inputKey, setInputKey] = useState(tmdbKey);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const isConnected = tmdbKey.trim().length > 0;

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

  return (
    <section className="screen">
      <div className="top-header">
        <div>
          <h1 className="brand-title">
            Ajustes<span className="brand-dot">.</span>
          </h1>
          <p className="subtitle">Configuración de TMDB y sincronización futura</p>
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
          Con tu clave gratuita de TMDB tendrás <strong>sinopsis en español</strong>, <strong>tendencias semanales</strong> y <strong>recomendaciones personalizadas</strong> según tus favoritas. La clave se guarda únicamente en este dispositivo.
        </p>

        <ol className="settings-steps">
          <li>Crea una cuenta gratuita en TMDB.</li>
          <li>Ve a <em>Configuración → API</em> y copia tu <strong>API Key (v3)</strong> o <strong>Read Access Token (v4)</strong>.</li>
          <li>Pégala aquí abajo y pulsa <strong>Probar y guardar</strong>.</li>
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
            disabled={testing}
            onClick={() => void handleSave()}
          >
            {testing ? <Loader2 size={15} className="spin" /> : <ShieldCheck size={15} />}
            {testing ? 'Comprobando...' : 'Probar y guardar'}
          </button>

          {isConnected && (
            <button type="button" className="btn-danger" onClick={() => void handleRemove()}>
              <Trash2 size={15} /> Quitar clave
            </button>
          )}
        </div>
      </div>

      <div className="panel-card" style={{ opacity: 0.85 }}>
        <div className="settings-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <Cloud size={19} color="#64748b" />
            <h2 className="panel-title">Cuenta de Google</h2>
          </div>
          <span className="badge-status watchlist">Fase 3</span>
        </div>
        <p className="panel-desc">
          Próximamente podrás iniciar sesión con Google para guardar y restaurar tu copia de series (y tu clave de TMDB) automáticamente entre web y Android usando tu Google Drive privado.
        </p>
      </div>
    </section>
  );
}
