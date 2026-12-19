import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { GripHorizontal, Maximize2 } from 'lucide-react';

interface HudPanelProps {
  title: string;
  index?: string;
  icon?: ReactNode;
  tone?: 'teal' | 'slate' | 'indigo';
  onExpand?: () => void;
  expandLabel?: string;
  /** Active le déplacement libre par glisser-déposer depuis l'en-tête */
  draggable?: boolean;
  isDragging?: boolean;
  hasCustomPosition?: boolean;
  onHeaderPointerDown?: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onHeaderDoubleClick?: () => void;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * Module holographique en verre optique biseauté (double liseré, reflets
 * spéculaires discrets, balayage lumineux au survol, équerres de précision
 * et poignée magnétique de déplacement libre).
 */
export function HudPanel({
  title,
  index,
  icon,
  tone = 'teal',
  onExpand,
  expandLabel,
  draggable = false,
  isDragging = false,
  hasCustomPosition = false,
  onHeaderPointerDown,
  onHeaderDoubleClick,
  footer,
  className = '',
  children,
}: HudPanelProps) {
  const toneStyles =
    tone === 'indigo'
      ? {
          bg: 'linear-gradient(155deg, rgba(24, 28, 78, 0.72) 0%, rgba(10, 14, 42, 0.62) 100%)',
          border: isDragging ? 'rgba(199, 210, 254, 0.96)' : 'rgba(129, 140, 248, 0.72)',
          innerBorder: 'rgba(199, 210, 254, 0.2)',
          accentStroke: '#E0E7FF',
          glow: isDragging
            ? '0 22px 54px rgba(2, 6, 20, 0.68), 0 0 44px rgba(129, 140, 248, 0.48), inset 0 1px 0 rgba(224, 231, 255, 0.34)'
            : '0 12px 34px rgba(2, 6, 20, 0.52), 0 0 28px rgba(99, 102, 241, 0.24), inset 0 1px 0 rgba(224, 231, 255, 0.2)',
          titleColor: 'text-[#EEF2FF]',
          iconColor: 'text-[#A5B4FC]',
          iconBox: 'border-[#818CF8]/40 bg-[#4F46E5]/20',
          indexColor: 'text-[#A5B4FC]/70',
          divider: 'border-[#818CF8]/20',
        }
      : tone === 'slate'
        ? {
            bg: 'linear-gradient(155deg, rgba(16, 30, 42, 0.72) 0%, rgba(6, 15, 24, 0.64) 100%)',
            border: isDragging ? 'rgba(186, 230, 253, 0.92)' : 'rgba(125, 211, 252, 0.42)',
            innerBorder: 'rgba(204, 251, 241, 0.14)',
            accentStroke: '#E0F2FE',
            glow: isDragging
              ? '0 22px 52px rgba(2, 6, 14, 0.7), 0 0 42px rgba(56, 189, 248, 0.36), inset 0 1px 0 rgba(224, 242, 254, 0.3)'
              : '0 12px 32px rgba(2, 6, 14, 0.54), 0 0 24px rgba(56, 189, 248, 0.12), inset 0 1px 0 rgba(224, 242, 254, 0.14)',
            titleColor: 'text-[#F0F9FF]',
            iconColor: 'text-[#7DD3FC]',
            iconBox: 'border-[#7DD3FC]/30 bg-[#0C4A6E]/28',
            indexColor: 'text-[#7DD3FC]/60',
            divider: 'border-white/10',
          }
        : {
            bg: 'linear-gradient(155deg, rgba(6, 52, 62, 0.72) 0%, rgba(3, 24, 32, 0.66) 100%)',
            border: isDragging ? 'rgba(153, 246, 228, 1)' : 'rgba(45, 212, 191, 0.82)',
            innerBorder: 'rgba(153, 246, 228, 0.24)',
            accentStroke: '#ECFEFF',
            glow: isDragging
              ? '0 22px 56px rgba(2, 8, 14, 0.72), 0 0 48px rgba(45, 212, 191, 0.5), inset 0 1px 0 rgba(204, 251, 241, 0.38)'
              : '0 14px 36px rgba(2, 8, 14, 0.56), 0 0 32px rgba(20, 184, 166, 0.26), inset 0 1px 0 rgba(204, 251, 241, 0.22)',
            titleColor: 'text-[#ECFEFF]',
            iconColor: 'text-[#5EEAD4]',
            iconBox: 'border-[#2DD4BF]/45 bg-[#0D9488]/25',
            indexColor: 'text-[#5EEAD4]/75',
            divider: 'border-[#2DD4BF]/25',
          };

  return (
    <div
      className={`hud-panel group relative backdrop-blur-xl transition-transform duration-200 ${
        isDragging ? 'scale-[1.03]' : 'hover:-translate-y-0.5'
      } ${className}`}
      style={{
        background: toneStyles.bg,
        boxShadow: toneStyles.glow,
      }}
    >
      {/* Texture micro-trame subtile interne */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.26]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to bottom, rgba(255,255,255,0.05) 0px, rgba(255,255,255,0.05) 1px, transparent 1px, transparent 5px)',
        }}
        aria-hidden="true"
      />

      {/* Reflet diagonal holographique au survol */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        aria-hidden="true"
      >
        <div
          className="ada-panel-glint absolute -inset-y-4 w-1/3 bg-gradient-to-r from-transparent via-white/[0.12] to-transparent opacity-0"
        />
      </div>

      {/* Contour double-biseau SVG net avec équerres optiques */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <polygon
          points="5,0 95,0 100,5 100,95 95,100 5,100 0,95 0,5"
          fill="none"
          stroke={toneStyles.border}
          strokeWidth={isDragging ? '1.8' : '1.2'}
          vectorEffect="non-scaling-stroke"
        />
        <polygon
          points="6.5,2.5 93.5,2.5 97.5,6.5 97.5,93.5 93.5,97.5 6.5,97.5 2.5,93.5 2.5,6.5"
          fill="none"
          stroke={toneStyles.innerBorder}
          strokeWidth="0.7"
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          points="5,0 24,0"
          fill="none"
          stroke={toneStyles.accentStroke}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          className={isDragging ? 'opacity-100' : 'opacity-70 transition-opacity duration-200 group-hover:opacity-100'}
        />
        <polyline
          points="76,100 95,100"
          fill="none"
          stroke={toneStyles.accentStroke}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          className={isDragging ? 'opacity-100' : 'opacity-55 transition-opacity duration-200 group-hover:opacity-100'}
        />
        <polyline
          points="100,5 100,20"
          fill="none"
          stroke={toneStyles.accentStroke}
          strokeWidth="1.6"
          vectorEffect="non-scaling-stroke"
          className={isDragging ? 'opacity-100' : 'opacity-45 transition-opacity duration-200 group-hover:opacity-90'}
        />
        <polyline
          points="0,80 0,95"
          fill="none"
          stroke={toneStyles.accentStroke}
          strokeWidth="1.6"
          vectorEffect="non-scaling-stroke"
          className={isDragging ? 'opacity-100' : 'opacity-45 transition-opacity duration-200 group-hover:opacity-90'}
        />
      </svg>

      <div className="relative z-10 flex h-full flex-col p-4">
        <div
          onPointerDown={draggable ? onHeaderPointerDown : undefined}
          onDoubleClick={draggable && hasCustomPosition ? onHeaderDoubleClick : undefined}
          title={
            draggable
              ? hasCustomPosition
                ? 'Glisser pour déplacer · Double-cliquer pour replacer'
                : 'Glisser pour déplacer la carte'
              : undefined
          }
          className={`flex items-center justify-between gap-2 border-b pb-2.5 ${toneStyles.divider} ${
            draggable ? 'lg:cursor-grab lg:select-none lg:touch-none lg:active:cursor-grabbing' : ''
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {icon ? (
              <span
                className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${toneStyles.iconBox} ${toneStyles.iconColor}`}
                aria-hidden="true"
              >
                {icon}
              </span>
            ) : null}
            <div className="min-w-0">
              <h3
                className={`truncate font-display text-[15px] font-semibold tracking-tight ${toneStyles.titleColor}`}
              >
                {title}
              </h3>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {draggable ? (
              <GripHorizontal
                className={`hidden h-3.5 w-3.5 transition-opacity duration-200 lg:block ${
                  isDragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-65'
                } ${toneStyles.iconColor}`}
                aria-hidden="true"
              />
            ) : null}
            {index ? (
              <span className={`font-mono text-[10px] tabular-nums tracking-widest ${toneStyles.indexColor}`}>
                {index}
              </span>
            ) : null}
            {onExpand ? (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onExpand();
                }}
                aria-label={expandLabel ?? `Ouvrir ${title}`}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-transparent text-[#99F6E4]/80 transition-colors hover:border-[#5EEAD4]/40 hover:bg-white/10 hover:text-white"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-3 flex-1 text-xs leading-relaxed text-[#E2E8F0]">
          {children}
        </div>

        {footer ? (
          <div className={`mt-3 flex items-center justify-between gap-2 border-t pt-2.5 ${toneStyles.divider}`}>
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
