import { useEffect, useRef } from 'react';
import type { HudNodeId } from '../lib/storage';

interface SpatialConnectorsProps {
  active: boolean;
  /** Déclenche une re-mesure quand le contenu des cartes change */
  refreshKey: string;
}

type ConnectorNodeId = Exclude<HudNodeId, 'terminal'>;

interface NodeStyleConfig {
  id: ConnectorNodeId;
  stroke: string;
  activeStroke: string;
  pulse: string;
  dotStart: string;
  dotEnd: string;
  slow: boolean;
}

const NODE_CONFIGS: NodeStyleConfig[] = [
  {
    id: 'fichiers',
    stroke: 'rgba(125, 211, 252, 0.44)',
    activeStroke: 'rgba(186, 230, 253, 0.92)',
    pulse: '#E0F2FE',
    dotStart: '#E0F2FE',
    dotEnd: '#5EEAD4',
    slow: false,
  },
  {
    id: 'idees',
    stroke: 'rgba(165, 180, 252, 0.5)',
    activeStroke: 'rgba(199, 210, 254, 0.96)',
    pulse: '#C7D2FE',
    dotStart: '#E0E7FF',
    dotEnd: '#818CF8',
    slow: true,
  },
  {
    id: 'brief',
    stroke: 'rgba(125, 211, 252, 0.44)',
    activeStroke: 'rgba(186, 230, 253, 0.92)',
    pulse: '#E0F2FE',
    dotStart: '#F0F9FF',
    dotEnd: '#5EEAD4',
    slow: true,
  },
  {
    id: 'plan',
    stroke: 'rgba(45, 212, 191, 0.58)',
    activeStroke: 'rgba(153, 246, 228, 0.98)',
    pulse: '#99F6E4',
    dotStart: '#CCFBF1',
    dotEnd: '#2DD4BF',
    slow: false,
  },
  {
    id: 'etapes',
    stroke: 'rgba(94, 234, 212, 0.46)',
    activeStroke: 'rgba(204, 251, 241, 0.95)',
    pulse: '#CCFBF1',
    dotStart: '#ECFEFF',
    dotEnd: '#5EEAD4',
    slow: true,
  },
];

interface NodeDomRefs {
  group: SVGGElement | null;
  halo: SVGPathElement | null;
  line: SVGPathElement | null;
  pulse: SVGPathElement | null;
  ringStart: SVGCircleElement | null;
  dotStart: SVGCircleElement | null;
  ringEnd: SVGCircleElement | null;
  dotEnd: SVGCircleElement | null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Calcule le point d'ancrage magnétique sur la face la plus proche d'une carte
 * par rapport au cœur holographique, puis trace une courbe cubique organique.
 */
function computeSmartBezier(
  rect: DOMRect,
  cx: number,
  cy: number,
  coreRingR: number,
): { d: string; sx: number; sy: number; ex: number; ey: number } {
  const rcx = rect.left + rect.width * 0.5;
  const rcy = rect.top + rect.height * 0.5;
  const dx = cx - rcx;
  const dy = cy - rcy;

  // Compare les distances normalisées aux faces horizontales vs verticales
  const nx = Math.abs(dx) / Math.max(1, rect.width * 0.5);
  const ny = Math.abs(dy) / Math.max(1, rect.height * 0.5);

  let sx = rcx;
  let sy = rcy;
  let orientation: 'left' | 'right' | 'top' | 'bottom';

  if (nx >= ny * 0.88) {
    // Face droite ou gauche
    if (dx >= 0) {
      orientation = 'right';
      sx = rect.right;
    } else {
      orientation = 'left';
      sx = rect.left;
    }
    const yRatio = clamp(0.5 + (cy - rcy) / Math.max(140, rect.height * 2.2), 0.24, 0.76);
    sy = rect.top + rect.height * yRatio;
  } else {
    // Face haute ou basse
    if (dy >= 0) {
      orientation = 'bottom';
      sy = rect.bottom;
    } else {
      orientation = 'top';
      sy = rect.top;
    }
    const xRatio = clamp(0.5 + (cx - rcx) / Math.max(180, rect.width * 2.4), 0.24, 0.76);
    sx = rect.left + rect.width * xRatio;
  }

  // Point d'ancrage exactement sur l'anneau orbital du cœur
  const toCardX = sx - cx;
  const toCardY = sy - cy;
  const dist = Math.hypot(toCardX, toCardY);
  const angle = Math.atan2(toCardY, toCardX);
  // Si la carte est glissée tout près du centre, rapproche le point de l'ancrage
  const targetR = dist < coreRingR ? Math.max(46, dist * 0.7) : coreRingR;
  const ex = cx + Math.cos(angle) * targetR;
  const ey = cy + Math.sin(angle) * targetR;

  let d = '';
  if (orientation === 'right' || orientation === 'left') {
    const dir = orientation === 'right' ? 1 : -1;
    const span = Math.abs(ex - sx);
    const ctrl = clamp(span * 0.48, 36, 165);
    const c1x = sx + dir * ctrl;
    const c2x = ex - dir * ctrl * 0.62;
    d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${sy.toFixed(1)}, ${c2x.toFixed(1)} ${ey.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  } else {
    const dir = orientation === 'bottom' ? 1 : -1;
    const span = Math.abs(ey - sy);
    const ctrl = clamp(span * 0.5, 32, 140);
    const c1y = sy + dir * ctrl;
    const c2y = ey - dir * ctrl * 0.62;
    d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${sx.toFixed(1)} ${c1y.toFixed(1)}, ${ex.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  }

  return { d, sx, sy, ex, ey };
}

/**
 * Fibres optiques Bezier pilotées en direct à 60fps via le DOM SVG :
 * suivent instantanément chaque carte déplacée, changent automatiquement de face
 * d'ancrage autour du cœur et s'illuminent pendant le glisser-déposer.
 */
export function SpatialConnectors({ active, refreshKey }: SpatialConnectorsProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const refsMap = useRef<Record<ConnectorNodeId, NodeDomRefs>>({
    fichiers: { group: null, halo: null, line: null, pulse: null, ringStart: null, dotStart: null, ringEnd: null, dotEnd: null },
    idees: { group: null, halo: null, line: null, pulse: null, ringStart: null, dotStart: null, ringEnd: null, dotEnd: null },
    brief: { group: null, halo: null, line: null, pulse: null, ringStart: null, dotStart: null, ringEnd: null, dotEnd: null },
    plan: { group: null, halo: null, line: null, pulse: null, ringStart: null, dotStart: null, ringEnd: null, dotEnd: null },
    etapes: { group: null, halo: null, line: null, pulse: null, ringStart: null, dotStart: null, ringEnd: null, dotEnd: null },
  });
  const draggingIdRef = useRef<HudNodeId | null>(null);

  useEffect(() => {
    if (!active) return;

    let rafId = 0;

    const updateGeometry = () => {
      const svg = svgRef.current;
      if (!svg) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (vw < 1024) {
        svg.style.opacity = '0';
        return;
      }

      svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
      svg.style.opacity = '1';

      const coreEl = document.querySelector<HTMLElement>('[data-hud-core="sphere"]');
      const coreRect = coreEl?.getBoundingClientRect();
      const cx = coreRect ? coreRect.left + coreRect.width * 0.5 : vw * 0.5;
      const cy = coreRect ? coreRect.top + coreRect.height * 0.49 : vh * 0.49;
      const coreRingR = coreRect
        ? Math.min(coreRect.width, coreRect.height) * 0.345 * 0.77
        : Math.min(vw, vh) * 0.22;

      for (const cfg of NODE_CONFIGS) {
        const dom = refsMap.current[cfg.id];
        if (!dom.group) continue;
        const el = document.querySelector<HTMLElement>(`[data-hud-node="${cfg.id}"]`);
        if (!el) {
          dom.group.style.opacity = '0';
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) {
          dom.group.style.opacity = '0';
          continue;
        }

        dom.group.style.opacity = '1';
        const isDragged = draggingIdRef.current === cfg.id;
        const { d, sx, sy, ex, ey } = computeSmartBezier(rect, cx, cy, coreRingR);

        dom.halo?.setAttribute('d', d);
        dom.halo?.setAttribute('stroke', isDragged ? cfg.activeStroke : cfg.stroke);
        dom.halo?.setAttribute('stroke-width', isDragged ? '6.5' : '3.5');
        dom.halo?.setAttribute('opacity', isDragged ? '0.45' : '0.26');

        dom.line?.setAttribute('d', d);
        dom.line?.setAttribute('stroke', isDragged ? cfg.activeStroke : cfg.stroke);
        dom.line?.setAttribute('stroke-width', isDragged ? '1.8' : '1.2');

        dom.pulse?.setAttribute('d', d);
        dom.pulse?.setAttribute('stroke-width', isDragged ? '2.8' : '2.1');

        const sxs = sx.toFixed(1);
        const sys = sy.toFixed(1);
        const exs = ex.toFixed(1);
        const eys = ey.toFixed(1);

        dom.ringStart?.setAttribute('cx', sxs);
        dom.ringStart?.setAttribute('cy', sys);
        dom.ringStart?.setAttribute('r', isDragged ? '9' : '6');
        dom.ringStart?.setAttribute('opacity', isDragged ? '0.9' : '0.45');

        dom.dotStart?.setAttribute('cx', sxs);
        dom.dotStart?.setAttribute('cy', sys);
        dom.dotStart?.setAttribute('r', isDragged ? '3.8' : '2.8');

        dom.ringEnd?.setAttribute('cx', exs);
        dom.ringEnd?.setAttribute('cy', eys);
        dom.ringEnd?.setAttribute('r', isDragged ? '8.5' : '5');
        dom.ringEnd?.setAttribute('opacity', isDragged ? '0.88' : '0.4');

        dom.dotEnd?.setAttribute('cx', exs);
        dom.dotEnd?.setAttribute('cy', eys);
        dom.dotEnd?.setAttribute('r', isDragged ? '3.4' : '2.4');
      }
    };

    const schedule = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(updateGeometry);
    };

    // Suivi 60fps pendant un déplacement ou un retour animé
    let dragLoopId = 0;
    const startDragLoop = (id: HudNodeId | null) => {
      draggingIdRef.current = id;
      if (dragLoopId) {
        window.cancelAnimationFrame(dragLoopId);
        dragLoopId = 0;
      }
      if (id !== null) {
        const tick = () => {
          updateGeometry();
          dragLoopId = window.requestAnimationFrame(tick);
        };
        dragLoopId = window.requestAnimationFrame(tick);
      } else {
        // Quelques frames de suivi pour accompagner le relâchement / transition CSS
        let extra = 20;
        const tail = () => {
          updateGeometry();
          extra -= 1;
          if (extra > 0) dragLoopId = window.requestAnimationFrame(tail);
          else dragLoopId = 0;
        };
        dragLoopId = window.requestAnimationFrame(tail);
      }
    };

    const onDragState = (e: Event) => {
      const detail = (e as CustomEvent<{ id: HudNodeId | null }>).detail;
      startDragLoop(detail?.id ?? null);
    };

    const onMoved = () => {
      schedule();
      // Accompagne une courte transition CSS de retour à l'origine (320ms)
      let extra = 24;
      const follow = () => {
        updateGeometry();
        extra -= 1;
        if (extra > 0 && !draggingIdRef.current) {
          window.requestAnimationFrame(follow);
        }
      };
      window.requestAnimationFrame(follow);
    };

    schedule();
    const initTimer = window.setTimeout(schedule, 150);

    const ro = new ResizeObserver(schedule);
    document
      .querySelectorAll<HTMLElement>('[data-hud-node], [data-hud-core="sphere"]')
      .forEach((node) => ro.observe(node));

    window.addEventListener('resize', schedule);
    window.addEventListener('ada-hud-drag', onDragState);
    window.addEventListener('ada-hud-moved', onMoved);

    return () => {
      window.clearTimeout(initTimer);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (dragLoopId) window.cancelAnimationFrame(dragLoopId);
      ro.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('ada-hud-drag', onDragState);
      window.removeEventListener('ada-hud-moved', onMoved);
    };
  }, [active, refreshKey]);

  if (!active) return null;

  return (
    <svg
      ref={svgRef}
      className="pointer-events-none fixed inset-0 z-15 hidden h-full w-full lg:block"
      style={{ opacity: 0, transition: 'opacity 180ms ease' }}
      aria-hidden="true"
    >
      <defs>
        <filter id="ada-fiber-glow" x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="2.8" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {NODE_CONFIGS.map((cfg) => (
        <g
          key={cfg.id}
          ref={(el) => {
            refsMap.current[cfg.id].group = el;
          }}
        >
          <path
            ref={(el) => {
              refsMap.current[cfg.id].halo = el;
            }}
            fill="none"
            stroke={cfg.stroke}
            strokeWidth="3.5"
            opacity="0.26"
          />
          <path
            ref={(el) => {
              refsMap.current[cfg.id].line = el;
            }}
            fill="none"
            stroke={cfg.stroke}
            strokeWidth="1.2"
          />
          <path
            ref={(el) => {
              refsMap.current[cfg.id].pulse = el;
            }}
            fill="none"
            stroke={cfg.pulse}
            strokeWidth="2.1"
            strokeLinecap="round"
            filter="url(#ada-fiber-glow)"
            className={cfg.slow ? 'ada-energy-flow-slow' : 'ada-energy-flow'}
          />
          <circle
            ref={(el) => {
              refsMap.current[cfg.id].ringStart = el;
            }}
            r="6"
            fill="none"
            stroke={cfg.dotStart}
            strokeWidth="0.95"
            opacity="0.45"
          />
          <circle
            ref={(el) => {
              refsMap.current[cfg.id].dotStart = el;
            }}
            r="2.8"
            fill={cfg.dotStart}
          />
          <circle
            ref={(el) => {
              refsMap.current[cfg.id].ringEnd = el;
            }}
            r="5"
            fill="none"
            stroke={cfg.dotEnd}
            strokeWidth="0.9"
            opacity="0.4"
          />
          <circle
            ref={(el) => {
              refsMap.current[cfg.id].dotEnd = el;
            }}
            r="2.4"
            fill={cfg.dotEnd}
          />
        </g>
      ))}
    </svg>
  );
}
