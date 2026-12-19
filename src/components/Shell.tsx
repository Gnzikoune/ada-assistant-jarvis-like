import { useState, type ReactNode } from 'react';
import { Menu, X } from 'lucide-react';
import type { WorkspaceView } from '../types/ada';

interface ShellProps {
  activeView: WorkspaceView;
  onNavigate: (view: WorkspaceView) => void;
  primaryAction?: ReactNode;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: WorkspaceView;
  label: string;
}> = [
  { id: 'assistant', label: 'Assistant' },
  { id: 'projets', label: 'Projets' },
  { id: 'inventaire', label: 'Inventaire' },
  { id: 'comparaison', label: 'Comparaison' },
  { id: 'sauvegarde', label: 'Sauvegarde' },
];

export function Shell({
  activeView,
  onNavigate,
  primaryAction,
  children,
}: ShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="ada-grid-bg flex min-h-screen w-full flex-col text-[#F1F5F9]">
      {/* Barre supérieure épurée en 3 zones */}
      <header className="sticky top-0 z-30 border-b border-[#1E293B]/80 bg-[#060B14]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1 : Marque seule */}
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="font-display text-lg font-semibold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            Ada
          </button>

          {/* Zone 2 : Navigation textuelle simple */}
          <nav
            className="hidden items-center gap-7 md:flex"
            aria-label="Navigation principale"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative whitespace-nowrap shrink-0 py-1 text-sm font-medium transition-colors ${
                    isActive
                      ? 'text-[#38BDF8]'
                      : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                >
                  {item.label}
                  {isActive ? (
                    <span className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-[#38BDF8]" />
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Zone 3 : Une action principale + bouton menu mobile */}
          <div className="flex items-center gap-3 shrink-0">
            {primaryAction ? <div className="hidden sm:block">{primaryAction}</div> : null}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label={mobileOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#1E293B] text-[#CBD5E1] hover:bg-[#0F172A] md:hidden"
            >
              {mobileOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Navigation mobile déroulante */}
        {mobileOpen ? (
          <nav
            className="border-t border-[#1E293B] bg-[#0B1220] px-4 py-3 md:hidden"
            aria-label="Navigation mobile"
          >
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileOpen(false);
                    }}
                    className={`min-h-[42px] rounded-lg px-3 py-2 text-left text-sm font-medium ${
                      isActive
                        ? 'bg-[#38BDF8]/10 text-[#38BDF8]'
                        : 'text-[#CBD5E1] hover:bg-[#1E293B]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
              {primaryAction ? <div className="mt-2 pt-2 border-t border-[#1E293B] sm:hidden">{primaryAction}</div> : null}
            </div>
          </nav>
        ) : null}
      </header>

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {children}
      </main>
    </div>
  );
}
