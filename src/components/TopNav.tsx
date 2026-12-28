import { Plus } from 'lucide-react';
import type { AppSection } from '../types/vault';

interface TopNavProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  onTriggerImport: () => void;
}

const NAV_ITEMS: { id: AppSection; label: string }[] = [
  { id: 'gallery', label: 'Galería' },
  { id: 'archives', label: 'Archiveros' },
  { id: 'passwords', label: 'Claves' },
  { id: 'music', label: 'Música' },
  { id: 'settings', label: 'Ajustes' },
];

export function TopNav({
  activeSection,
  onSelectSection,
  onTriggerImport,
}: TopNavProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-900/[0.08] dark:border-white/[0.1] bg-white/75 dark:bg-slate-950/75 backdrop-blur-2xl shadow-[0_4px_24px_rgba(15,23,42,0.08)] dark:shadow-[0_4px_24px_rgba(2,6,23,0.45)] transition-colors duration-300">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:gap-8 sm:px-8 sm:py-3.5">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectSection('gallery')}
          className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-md px-1 cursor-pointer"
        >
          Prometheus
        </button>

        {/* Zone 2: Desktop single-line navigation */}
        <nav
          aria-label="Navegación principal"
          className="hidden sm:flex items-center gap-6 lg:gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-md px-1 cursor-pointer ${
                  active
                    ? 'text-slate-950 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300/80 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="accent-bg absolute inset-x-1 -bottom-0.5 h-[2px] rounded-full"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary CTA */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onTriggerImport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-3.5 py-2 sm:px-4 text-xs sm:text-sm font-medium text-white dark:text-slate-950 shadow-sm transition-all hover:opacity-90 active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="sm:hidden">Importar</span>
            <span className="hidden sm:inline">Importar archivos</span>
          </button>
        </div>
      </div>

      {/* Compact mobile navigation strip fitting all 5 sections cleanly without horizontal overflow */}
      <nav
        aria-label="Navegación móvil"
        className="flex sm:hidden items-center justify-between border-t border-slate-900/[0.06] dark:border-white/[0.08] px-1.5 py-1.5"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`rounded-lg px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-slate-900/10 dark:bg-white/10 text-slate-950 dark:text-white font-semibold'
                  : 'text-slate-600 dark:text-slate-300/80 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
