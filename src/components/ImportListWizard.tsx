import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  FileText,
  Loader2,
  Search,
  SkipForward,
  Star,
  Upload,
  X,
} from 'lucide-react';
import { fetchShowWithEpisodes, searchShows } from '../api/tvmaze';
import type { ShowListStatus, ShowSummary, TrackedShow } from '../types';
import { getLocalTodayKey, isEpisodeAired } from '../utils/episodes';

interface ImportListWizardProps {
  trackedIds: Set<number>;
  onSaveImportedShow: (show: TrackedShow) => Promise<void>;
  onClose: () => void;
}

type WizardStep = 'upload' | 'search' | 'watched' | 'done';

function parseLines(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const cleaned = line.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

export function ImportListWizard({
  trackedIds,
  onSaveImportedShow,
  onClose,
}: ImportListWizardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<WizardStep>('upload');
  const [rawText, setRawText] = useState('');
  const [queue, setQueue] = useState<string[]>([]);
  const [index, setIndex] = useState(0);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ShowSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [selectedShow, setSelectedShow] = useState<ShowSummary | null>(null);
  const [saving, setSaving] = useState(false);

  const [addedCount, setAddedCount] = useState(0);
  const [skippedCount, setSkippedCount] = useState(0);

  const parsedPreview = parseLines(rawText);
  const currentTitle = queue[index] ?? '';

  async function runSearch(term: string) {
    const trimmed = term.trim();
    if (!trimmed) {
      setResults([]);
      setSearchError(null);
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const items = await searchShows(trimmed);
      setResults(items.slice(0, 8));
    } catch {
      setSearchError('No se pudo conectar con TVMaze.');
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    if (step !== 'search' || !currentTitle) return;
    setQuery(currentTitle);
    setSelectedShow(null);
    void runSearch(currentTitle);
  }, [step, index, currentTitle]);

  async function handleFileChange(file: File) {
    const text = await file.text();
    setRawText(text);
  }

  function startWizard() {
    const list = parseLines(rawText);
    if (list.length === 0) return;
    setQueue(list);
    setIndex(0);
    setAddedCount(0);
    setSkippedCount(0);
    setStep('search');
  }

  function advance(wasSkipped: boolean) {
    if (wasSkipped) setSkippedCount((c) => c + 1);
    if (index + 1 >= queue.length) {
      setStep('done');
    } else {
      setIndex((i) => i + 1);
      setSelectedShow(null);
      setStep('search');
    }
  }

  async function handleConfirmShow(watchedAll: boolean, listStatus: ShowListStatus = 'active') {
    if (!selectedShow) return;
    setSaving(true);
    try {
      const fetched = await fetchShowWithEpisodes(selectedShow.id);
      const todayKey = getLocalTodayKey();
      const watchedIds = watchedAll
        ? fetched.episodes.filter((ep) => isEpisodeAired(ep, todayKey)).map((ep) => ep.id)
        : [];
      await onSaveImportedShow({
        ...fetched,
        watchedIds,
        listStatus,
        isFavorite: false,
        updatedAt: Date.now(),
      });
      setAddedCount((c) => c + 1);
      advance(false);
    } catch {
      setSearchError('No se pudieron descargar los capítulos de esta serie.');
      setStep('search');
    } finally {
      setSaving(false);
    }
  }

  const progressPercent =
    queue.length > 0
      ? Math.round(((step === 'done' ? queue.length : index) / queue.length) * 100)
      : 0;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-wizard-title"
      onClick={() => !saving && onClose()}
    >
      <div className="modal-card wizard-card" onClick={(e) => e.stopPropagation()}>
        <div className="wizard-header">
          <div>
            <h2 id="import-wizard-title" className="modal-title">
              Asistente de importación
            </h2>
            {queue.length > 0 && step !== 'upload' && step !== 'done' && (
              <p className="wizard-subtitle">
                Serie {index + 1} de {queue.length}: <strong>{currentTitle}</strong>
              </p>
            )}
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar asistente"
          >
            <X size={20} />
          </button>
        </div>

        {step !== 'upload' && queue.length > 0 && (
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
          </div>
        )}

        {step === 'upload' && (
          <div className="wizard-body">
            <p className="modal-desc">
              Sube un archivo <strong>.txt</strong> (una serie por línea) o pega el listado abajo. El asistente las buscará una por una.
            </p>

            <button
              type="button"
              className="btn-secondary"
              style={{ width: '100%' }}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={16} /> Seleccionar archivo .txt
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,text/plain"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFileChange(file);
                e.target.value = '';
              }}
            />

            <textarea
              className="wizard-textarea"
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={'Breaking Bad\nDark\nSeverance'}
              aria-label="Listado de series"
            />

            <div className="wizard-footer-row">
              <span className="ep-meta">
                {parsedPreview.length === 0
                  ? 'Ninguna serie detectada'
                  : `${parsedPreview.length} ${parsedPreview.length === 1 ? 'serie lista' : 'series listas'}`}
              </span>
              <button
                type="button"
                className="btn-primary"
                disabled={parsedPreview.length === 0}
                onClick={startWizard}
              >
                <FileText size={16} /> Empezar asistente
              </button>
            </div>
          </div>
        )}

        {step === 'search' && (
          <div className="wizard-body">
            <form
              className="search-bar"
              style={{ padding: '8px 12px' }}
              onSubmit={(e) => {
                e.preventDefault();
                void runSearch(query);
              }}
            >
              <Search size={16} color="#38bdf8" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ajustar búsqueda..."
                aria-label="Ajustar búsqueda"
              />
              <button
                type="submit"
                className="btn-secondary"
                style={{ padding: '5px 10px', fontSize: '0.76rem' }}
                disabled={searching}
              >
                Buscar
              </button>
            </form>

            {searchError && (
              <p style={{ color: '#f87171', fontSize: '0.84rem' }}>{searchError}</p>
            )}

            <div className="wizard-results">
              {searching ? (
                <div className="wizard-loading">
                  <Loader2 size={22} color="#38bdf8" className="spin" />
                  <span>Buscando “{query}”...</span>
                </div>
              ) : results.length === 0 ? (
                <p className="modal-desc" style={{ textAlign: 'center', padding: '18px 0' }}>
                  No se encontraron resultados. Edita el nombre arriba o omite esta serie.
                </p>
              ) : (
                results.map((show) => {
                  const alreadyFollowing = trackedIds.has(show.id);
                  const year = show.premiered ? show.premiered.slice(0, 4) : null;
                  return (
                    <button
                      key={show.id}
                      type="button"
                      className="show-card wizard-result-item"
                      onClick={() => {
                        setSelectedShow(show);
                        setStep('watched');
                      }}
                    >
                      {show.image ? (
                        <img src={show.image} alt={show.name} className="wizard-poster" />
                      ) : (
                        <div className="wizard-poster ep-thumb-placeholder">
                          {show.name.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="card-body" style={{ gap: 4 }}>
                        <div className="card-title-row">
                          <span className="card-title" style={{ fontSize: '0.94rem' }}>
                            {show.name}
                          </span>
                          {alreadyFollowing && (
                            <span className="badge-following" style={{ fontSize: '0.7rem', padding: '3px 7px' }}>
                              <Check size={11} /> Seguida
                            </span>
                          )}
                        </div>
                        <div className="card-meta">
                          {year && <span>{year}</span>}
                          {show.network && <span>• {show.network}</span>}
                          {show.rating !== null && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#38bdf8' }}>
                              <Star size={11} fill="#38bdf8" /> {show.rating.toFixed(1)}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="wizard-footer-row">
              <button type="button" className="btn-secondary" onClick={() => advance(true)}>
                <SkipForward size={15} /> Omitir esta serie
              </button>
              <button type="button" className="modal-cancel" onClick={onClose}>
                Salir
              </button>
            </div>
          </div>
        )}

        {step === 'watched' && selectedShow && (
          <div className="wizard-body">
            <div className="wizard-selected">
              {selectedShow.image ? (
                <img src={selectedShow.image} alt={selectedShow.name} className="detail-poster" />
              ) : (
                <div className="poster-placeholder" style={{ width: 92, height: 136 }}>
                  {selectedShow.name.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="detail-info">
                <span className="card-title" style={{ fontSize: '1.1rem' }}>
                  {selectedShow.name}
                </span>
                <div className="card-meta">
                  {selectedShow.premiered && <span>{selectedShow.premiered.slice(0, 4)}</span>}
                  {selectedShow.network && <span>• {selectedShow.network}</span>}
                </div>
                {selectedShow.summary && (
                  <p className="card-summary" style={{ WebkitLineClamp: 3 }}>
                    {selectedShow.summary}
                  </p>
                )}
              </div>
            </div>

            <p className="modal-desc" style={{ textAlign: 'center' }}>
              ¿Has visto <strong>{selectedShow.name}</strong> entera?
            </p>

            <div className="modal-actions">
              <button
                type="button"
                className="btn-primary"
                disabled={saving}
                onClick={() => void handleConfirmShow(true, 'active')}
              >
                {saving ? <Loader2 size={16} className="spin" /> : <CheckCheck size={16} />}
                Sí, marcar todas las temporadas y capítulos
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={saving}
                onClick={() => void handleConfirmShow(false, 'active')}
              >
                No, añadir sin nada visto
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ flex: 1 }}
                  disabled={saving}
                  onClick={() => void handleConfirmShow(false, 'watchlist')}
                >
                  A Interés
                </button>
                <button
                  type="button"
                  className="btn-danger"
                  style={{ flex: 1 }}
                  disabled={saving}
                  onClick={() => void handleConfirmShow(false, 'dropped')}
                >
                  A Abandonadas
                </button>
              </div>
              <button
                type="button"
                className="modal-cancel"
                disabled={saving}
                onClick={() => setStep('search')}
              >
                <ArrowLeft size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Elegir otra serie
              </button>
            </div>
          </div>
        )}

        {step === 'done' && (
          <div className="wizard-body" style={{ alignItems: 'center', textAlign: 'center' }}>
            <div className="empty-icon">
              <CheckCheck size={26} />
            </div>
            <h3 className="empty-title">Importación completada</h3>
            <p className="modal-desc">
              Añadidas: <strong>{addedCount}</strong> · Omitidas: <strong>{skippedCount}</strong>
            </p>
            <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={onClose}>
              Ver mis series
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
