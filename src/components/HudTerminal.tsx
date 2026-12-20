import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, ChevronUp, GripVertical, Terminal, Trash2 } from 'lucide-react';

export type HudLogTone = 'info' | 'active' | 'ok' | 'warn' | 'error';

export interface HudLogEntry {
  id: string;
  timestamp: string;
  tag: string;
  message: string;
  tone: HudLogTone;
}

interface HudTerminalProps {
  entries: HudLogEntry[];
  mobileTopOffsetClass: string;
  busy?: boolean;
  statusLabel?: string;
  onClear?: () => void;
  style?: CSSProperties;
  isDragging?: boolean;
  hasCustomPosition?: boolean;
  onHeaderPointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onHeaderDoubleClick?: () => void;
}

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '--:--:--';
  }
}

function getToneClasses(tone: HudLogTone): {
  dot: string;
  tag: string;
  text: string;
} {
  switch (tone) {
    case 'active':
      return {
        dot: 'bg-[#38BDF8] shadow-[0_0_8px_#38BDF8] animate-pulse',
        tag: 'text-[#7DD3FC]',
        text: 'text-[#E0F2FE]',
      };
    case 'ok':
      return {
        dot: 'bg-[#34D399] shadow-[0_0_8px_#34D399]',
        tag: 'text-[#6EE7B7]',
        text: 'text-[#ECFDF5]',
      };
    case 'warn':
      return {
        dot: 'bg-[#FBBF24] shadow-[0_0_8px_#FBBF24]',
        tag: 'text-[#FDE68A]',
        text: 'text-[#FEF3C7]',
      };
    case 'error':
      return {
        dot: 'bg-[#F87171] shadow-[0_0_8px_#F87171]',
        tag: 'text-[#FCA5A5]',
        text: 'text-[#FEE2E2]',
      };
    default:
      return {
        dot: 'bg-[#5EEAD4]/85 shadow-[0_0_6px_rgba(94,234,212,0.7)]',
        tag: 'text-[#5EEAD4]',
        text: 'text-[#CCFBF1]/90',
      };
  }
}

/**
 * Terminal visuel holographique universel (mobile, tablette, moniteur et TV) :
 * - Librement déplaçable par glisser-déposer sur l'en-tête (souris et tactile).
 * - Position sauvegardée automatiquement (double-clic sur l'en-tête pour replacer).
 * - Replié par défaut (3 dernières lignes en cascade) et dépliable au clic ou au toucher.
 */
export function HudTerminal({
  entries,
  mobileTopOffsetClass,
  busy = false,
  statusLabel,
  onClear,
  style,
  isDragging = false,
  hasCustomPosition = false,
  onHeaderPointerDown,
  onHeaderDoubleClick,
}: HudTerminalProps) {
  const [expanded, setExpanded] = useState(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const didDragRef = useRef(false);

  const recentCompact = entries.slice(-3);
  const fullList = [...entries].reverse();
  const headerStatus = statusLabel || (busy ? 'EXÉCUTION' : entries.length > 0 ? 'ACTIF' : 'VEILLE');

  const handleHeaderPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    didDragRef.current = false;
    onHeaderPointerDown?.(e);
  };

  const handleHeaderPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointerStartRef.current) return;
    if (
      Math.hypot(
        e.clientX - pointerStartRef.current.x,
        e.clientY - pointerStartRef.current.y,
      ) >= 4
    ) {
      didDragRef.current = true;
    }
  };

  const handleHeaderClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button')) return;
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    pointerStartRef.current = null;
  };

  return (
    <div
      data-hud-node="terminal"
      style={style}
      className={`fixed inset-x-3 mx-auto max-w-[440px] [transform:translate3d(var(--hud-x,0px),var(--hud-y,0px),0)] lg:inset-x-auto lg:left-5 lg:top-4 lg:mx-0 lg:w-[290px] lg:max-w-none xl:w-[332px] 2xl:left-7 2xl:top-6 2xl:w-[420px] ${
        isDragging ? 'z-45 select-none' : expanded ? 'z-40' : 'z-25 lg:z-35'
      } ${mobileTopOffsetClass} lg:bottom-auto`}
      aria-live="polite"
      aria-label="Terminal visuel des opérations d’Astra"
    >
      <div
        className={`ada-scanlines relative overflow-hidden rounded-lg border bg-[#021017]/92 lg:bg-[#021017]/80 lg:backdrop-blur-md transition-shadow duration-200 ${
          isDragging
            ? 'border-[#5EEAD4]/85 shadow-[0_14px_40px_rgba(0,0,0,0.6),0_0_32px_rgba(45,212,191,0.3)]'
            : hasCustomPosition
              ? 'border-[#5EEAD4]/48 shadow-[0_8px_32px_rgba(0,0,0,0.5),0_0_24px_rgba(45,212,191,0.18)]'
              : 'border-[#2DD4BF]/34 shadow-[0_8px_32px_rgba(0,0,0,0.5),0_0_24px_rgba(45,212,191,0.14)]'
        }`}
      >
        {/* Crochets d'angle HUD */}
        <span
          className="pointer-events-none absolute left-0 top-0 h-2 w-2 border-l border-t border-[#5EEAD4]/85 2xl:h-2.5 2xl:w-2.5"
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute right-0 top-0 h-2 w-2 border-r border-t border-[#5EEAD4]/85 2xl:h-2.5 2xl:w-2.5"
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute bottom-0 left-0 h-2 w-2 border-b border-l border-[#5EEAD4]/60 2xl:h-2.5 2xl:w-2.5"
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute bottom-0 right-0 h-2 w-2 border-b border-r border-[#5EEAD4]/60 2xl:h-2.5 2xl:w-2.5"
          aria-hidden="true"
        />

        {/* En-tête déplaçable (glisser pour déplacer, double-clic pour replacer) */}
        <div
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onClick={handleHeaderClick}
          onDoubleClick={onHeaderDoubleClick}
          title="Glisser pour déplacer · Double-clic pour replacer"
          className={`flex touch-none select-none items-center justify-between gap-2 border-b border-[#2DD4BF]/18 px-2 py-1.5 2xl:px-3 2xl:py-2 ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5 text-left 2xl:gap-2">
            <GripVertical
              className="h-3 w-3 shrink-0 text-[#5EEAD4]/45 transition-colors group-hover:text-[#5EEAD4] 2xl:h-3.5 2xl:w-3.5"
              aria-hidden="true"
            />
            <Terminal
              className={`h-3 w-3 shrink-0 2xl:h-3.5 2xl:w-3.5 ${
                busy ? 'animate-pulse text-[#38BDF8]' : 'text-[#5EEAD4]'
              }`}
              aria-hidden="true"
            />
            <span className="truncate font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#99F6E4] 2xl:text-[11px]">
              ASTRA.SYS // {headerStatus}
            </span>
            {entries.length > 0 ? (
              <span className="font-mono text-[10px] text-[#5EEAD4]/60 tabular-nums 2xl:text-[11px]">
                [{entries.length}]
              </span>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {expanded && onClear && entries.length > 0 ? (
              <button
                type="button"
                onClick={onClear}
                aria-label="Effacer le journal"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[#99F6E4]/65 hover:bg-white/10 hover:text-white 2xl:h-7 2xl:w-7"
              >
                <Trash2 className="h-3 w-3 2xl:h-3.5 2xl:w-3.5" aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? 'Réduire le terminal' : 'Déplier le terminal'}
              className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-[#99F6E4]/75 hover:bg-white/10 hover:text-white 2xl:h-7 2xl:w-7"
            >
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5 2xl:h-4 2xl:w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 2xl:h-4 2xl:w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Contenu : mode attente, cascade compacte ou journal complet */}
        {entries.length === 0 ? (
          <div className="flex items-center gap-2 px-2.5 py-1.5 font-mono text-[10px] text-[#99F6E4]/65 2xl:px-3.5 2xl:py-2 2xl:text-[11px]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#5EEAD4]/60" aria-hidden="true" />
            <span className="truncate">Système prêt — en attente d’instructions.</span>
          </div>
        ) : expanded ? (
          <ul className="max-h-52 divide-y divide-[#2DD4BF]/10 overflow-y-auto overscroll-contain px-2.5 py-1.5 font-mono text-[10px] leading-relaxed lg:max-h-72 2xl:max-h-96 2xl:px-3.5 2xl:py-2 2xl:text-[11px]">
            {fullList.map((entry) => {
              const cls = getToneClasses(entry.tone);
              return (
                <li key={entry.id} className="flex items-start gap-2 py-1.5">
                  <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${cls.dot}`} />
                  <span className="shrink-0 text-[#5EEAD4]/55 tabular-nums">
                    {formatTime(entry.timestamp)}
                  </span>
                  <span className={`shrink-0 font-semibold uppercase tracking-wide ${cls.tag}`}>
                    [{entry.tag}]
                  </span>
                  <span className={`min-w-0 flex-1 break-words ${cls.text}`}>{entry.message}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="block w-full cursor-pointer space-y-1 px-2.5 py-1.5 text-left font-mono text-[10px] leading-snug 2xl:space-y-1.5 2xl:px-3.5 2xl:py-2 2xl:text-[11px]"
          >
            {recentCompact.map((entry, idx) => {
              const cls = getToneClasses(entry.tone);
              const fromBottom = recentCompact.length - 1 - idx;
              const opacityClass =
                fromBottom === 0 ? 'opacity-100' : fromBottom === 1 ? 'opacity-72' : 'opacity-48';
              return (
                <div
                  key={entry.id}
                  className={`flex items-center gap-1.5 transition-opacity duration-300 2xl:gap-2 ${opacityClass}`}
                >
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${cls.dot}`} />
                  <span className="shrink-0 text-[#5EEAD4]/50 tabular-nums">
                    {formatTime(entry.timestamp)}
                  </span>
                  <span className={`shrink-0 font-semibold uppercase ${cls.tag}`}>
                    {entry.tag}
                  </span>
                  <span className={`min-w-0 flex-1 truncate ${cls.text}`}>{entry.message}</span>
                </div>
              );
            })}
          </button>
        )}
      </div>
    </div>
  );
}
