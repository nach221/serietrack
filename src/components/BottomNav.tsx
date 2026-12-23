import { BarChart3, Calendar, Search, Settings, Tv } from 'lucide-react';
import type { AppTab } from '../types';

interface BottomNavProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
  showsCount: number;
  upcomingSoonCount: number;
}

export function BottomNav({
  activeTab,
  onChange,
  showsCount,
  upcomingSoonCount,
}: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="Navegación principal">
      <div className="bottom-nav-inner">
        <button
          type="button"
          className={`nav-item ${activeTab === 'shows' ? 'active' : ''}`}
          onClick={() => onChange('shows')}
        >
          <Tv size={19} />
          <span>Series{showsCount > 0 ? ` (${showsCount})` : ''}</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === 'upcoming' ? 'active' : ''}`}
          onClick={() => onChange('upcoming')}
        >
          <div className="nav-icon-wrap">
            <Calendar size={19} />
            {upcomingSoonCount > 0 && (
              <span className="nav-badge">{upcomingSoonCount > 9 ? '9+' : upcomingSoonCount}</span>
            )}
          </div>
          <span>Próximos</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === 'search' ? 'active' : ''}`}
          onClick={() => onChange('search')}
        >
          <Search size={19} />
          <span>Buscar</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === 'progress' ? 'active' : ''}`}
          onClick={() => onChange('progress')}
        >
          <BarChart3 size={19} />
          <span>Progreso</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => onChange('settings')}
        >
          <Settings size={19} />
          <span>Ajustes</span>
        </button>
      </div>
    </nav>
  );
}
