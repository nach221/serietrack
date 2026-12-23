import { useState } from 'react';
import { Cloud, ExternalLink, Loader2, ShieldCheck } from 'lucide-react';
import { validateTmdbKey } from '../api/tmdb';

interface SetupScreenProps {
  onSaveKey: (key: string) => Promise<void>;
  onOpenGoogleRestore: () => Promise<void>;
  onSkip: () => Promise<void>;
}

export function SetupScreen({ onSaveKey, onOpenGoogleRestore, onSkip }: SetupScreenProps) {
  const [key, setKey] = useState('');
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConnect() {
    const trimmed = key.trim();
    if (!trimmed) {
      setError('Pega tu API Key o Read Access Token de TMDB.');
      return;
    }
    setTesting(true);
    setError(null);
    try {
      await validateTmdbKey(trimmed);
      await onSaveKey(trimmed);
    } catch {
      setError('No se pudo validar la clave. Comprueba que esté bien copiada.');
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="setup-shell">
      <div className="setup-card">
        <img src="/opossum-logo.png" alt="SerieTrack" className="setup-logo" />
        <h1 className="brand-title" style={{ justifyContent: 'center' }}>
          Serie<span className="brand-dot">Track</span>
        </h1>
        <p className="modal-desc" style={{ textAlign: 'center' }}>
          Configura <strong>TMDB</strong> una sola vez para tener sinopsis en español, tendencias y recomendaciones según tus series.
        </p>

        <a
          href="https://www.themoviedb.org/settings/api"
          target="_blank"
          rel="noreferrer"
          className="btn-secondary"
          style={{ width: '100%', textDecoration: 'none' }}
        >
          <ExternalLink size={15} /> Conseguir clave gratis en TMDB
        </a>

        <input
          type="password"
          className="settings-input"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="Pega aquí tu API Key o Token de TMDB..."
          autoComplete="off"
        />

        {error && <p style={{ color: '#f87171', fontSize: '0.84rem', textAlign: 'center' }}>{error}</p>}

        <button
          type="button"
          className="btn-primary"
          style={{ width: '100%' }}
          disabled={testing}
          onClick={() => void handleConnect()}
        >
          {testing ? <Loader2 size={16} className="spin" /> : <ShieldCheck size={16} />}
          {testing ? 'Verificando...' : 'Verificar y empezar'}
        </button>

        <button
          type="button"
          className="btn-secondary"
          style={{ width: '100%' }}
          onClick={() => void onOpenGoogleRestore()}
        >
          <Cloud size={16} /> Restaurar desde Google Drive
        </button>

        <button type="button" className="modal-cancel" onClick={() => void onSkip()}>
          Continuar solo con TVMaze por ahora
        </button>
      </div>
    </div>
  );
}
