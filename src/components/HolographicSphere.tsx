import { useEffect, useRef, type MutableRefObject } from 'react';

export type HologramState =
  | 'idle'
  | 'listening'
  | 'speaking'
  | 'thinking'
  | 'confirming'
  | 'ready'
  | 'error';

interface HolographicSphereProps {
  state: HologramState;
  energyRef?: MutableRefObject<number>;
}

interface SpherePoint {
  x: number;
  y: number;
  z: number;
}

interface HaloParticle {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  alpha: number;
  zOffset: number;
  hueShift: number;
}

/**
 * Cœur holographique 2027 en 60fps :
 * - sphère géodésique filaire 3D avec parallaxe curseur
 * - orbites inclinées de précision + cadran optique à 120 graduations
 * - anneaux techniques concentriques avec comètes lumineuses
 * - couronne dense de particules turquoise / bleu glacier
 */
export function HolographicSphere({ state, energyRef }: HolographicSphereProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<HologramState>(state);
  const externalEnergyRef = useRef<MutableRefObject<number> | undefined>(energyRef);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    externalEnergyRef.current = energyRef;
  }, [energyRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // Parallaxe douce suivie au curseur
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointer.ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    // Maillage Fibonacci dense pour la sphère centrale
    const nodes: SpherePoint[] = [];
    const nodeCount = 108;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < nodeCount; i += 1) {
      const y = 1 - (i / (nodeCount - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      nodes.push({
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
      });
    }

    const edges: Array<[number, number]> = [];
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const dx = nodes[i].x - nodes[j].x;
        const dy = nodes[i].y - nodes[j].y;
        const dz = nodes[i].z - nodes[j].z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < 0.25) {
          edges.push([i, j]);
        }
      }
    }

    // Nuage dense de particules orbitales
    const particles: HaloParticle[] = [];
    const particleCount = 1500;
    for (let i = 0; i < particleCount; i += 1) {
      const band = i < 1050 ? 0.87 + Math.random() * 0.24 : 0.6 + Math.random() * 0.62;
      particles.push({
        angle: Math.random() * Math.PI * 2,
        radius: band,
        speed: (0.001 + Math.random() * 0.0026) * (Math.random() < 0.82 ? 1 : -0.65),
        size: Math.random() < 0.8 ? 0.95 + Math.random() * 1.1 : 2 + Math.random() * 1.5,
        alpha: 0.25 + Math.random() * 0.72,
        zOffset: (Math.random() - 0.5) * 0.24,
        hueShift: Math.random(),
      });
    }

    let width = 0;
    let height = 0;
    let rafId = 0;
    let t = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(300, rect.width);
      height = Math.max(300, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    let smoothEnergy = 0;

    const drawFrame = () => {
      const currentState = stateRef.current;
      const targetEnergy = externalEnergyRef.current?.current ?? 0;
      smoothEnergy += (targetEnergy - smoothEnergy) * 0.18;
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;

      const speedMult =
        currentState === 'thinking'
          ? 2.85
          : currentState === 'confirming'
            ? 1.55
            : currentState === 'speaking'
              ? 2.15 + smoothEnergy * 1.45
              : currentState === 'listening'
                ? 1.7 + smoothEnergy * 1.25
                : 1;

      const palette =
        currentState === 'error'
          ? { core: '248, 113, 113', rim: '251, 146, 60', bright: '254, 226, 226', alt: '251, 113, 133' }
          : currentState === 'confirming'
            ? { core: '52, 211, 153', rim: '251, 191, 36', bright: '236, 253, 245', alt: '110, 231, 183' }
            : currentState === 'speaking'
              ? { core: '94, 234, 212', rim: '56, 189, 248', bright: '236, 254, 255', alt: '125, 211, 252' }
              : currentState === 'listening'
                ? { core: '56, 189, 248', rim: '45, 212, 191', bright: '224, 242, 254', alt: '129, 140, 248' }
                : { core: '45, 212, 191', rim: '14, 165, 233', bright: '204, 251, 241', alt: '103, 232, 249' };

      if (!prefersReduced) {
        t += 0.0085 * speedMult;
      }

      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5 + pointer.x * 10;
      const cy = height * 0.49 + pointer.y * 8;
      const baseR = Math.min(width, height) * 0.345;
      const breatheAmp =
        currentState === 'speaking'
          ? 0.032 + smoothEnergy * 0.095
          : currentState === 'listening'
            ? 0.024 + smoothEnergy * 0.075
            : 0.016;
      const breathe = 1 + Math.sin(t * 2.1) * breatheAmp + smoothEnergy * 0.03;
      const R = baseR * breathe;

      // Halo radial volumétrique multicouche
      const glow = ctx.createRadialGradient(cx, cy, R * 0.06, cx, cy, R * 1.32);
      glow.addColorStop(0, `rgba(${palette.bright}, 0.44)`);
      glow.addColorStop(0.24, `rgba(${palette.core}, 0.28)`);
      glow.addColorStop(0.56, `rgba(${palette.rim}, 0.14)`);
      glow.addColorStop(0.82, `rgba(${palette.alt}, 0.055)`);
      glow.addColorStop(1, 'rgba(3, 9, 14, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.32, 0, Math.PI * 2);
      ctx.fill();

      // Nuage de particules orbitales
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (!prefersReduced) {
          p.angle += p.speed * speedMult;
        }
        const wave = Math.sin(p.angle * 6 + t * 2.3) * 0.024;
        const rad = R * (p.radius + wave);
        const px = cx + Math.cos(p.angle) * rad;
        const py = cy + Math.sin(p.angle) * rad * (1 + p.zOffset * 0.22);

        const twinkle = 0.62 + 0.38 * Math.sin(t * 3.4 + i * 0.37);
        const alpha = p.alpha * twinkle;
        ctx.fillStyle =
          p.hueShift > 0.78
            ? `rgba(${palette.bright}, ${alpha.toFixed(3)})`
            : p.hueShift < 0.18
              ? `rgba(${palette.alt}, ${(alpha * 0.9).toFixed(3)})`
              : `rgba(${palette.core}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cadran optique de précision à 120 graduations fines (purement géométrique)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-t * 0.14);
      const tickCount = 120;
      const tickInner = R * 0.84;
      for (let i = 0; i < tickCount; i += 1) {
        const ang = (i / tickCount) * Math.PI * 2;
        const major = i % 10 === 0;
        const mid = i % 5 === 0;
        const len = major ? 9 : mid ? 5.5 : 3;
        ctx.strokeStyle = major
          ? `rgba(${palette.bright}, 0.58)`
          : mid
            ? `rgba(${palette.core}, 0.34)`
            : `rgba(${palette.core}, 0.16)`;
        ctx.lineWidth = major ? 1.4 : 0.85;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * tickInner, Math.sin(ang) * tickInner);
        ctx.lineTo(Math.cos(ang) * (tickInner + len), Math.sin(ang) * (tickInner + len));
        ctx.stroke();
      }
      ctx.restore();

      // Anneaux techniques concentriques à segments
      const arcSpecs = [
        { r: R * 0.77, width: 1.4, speed: 0.42, segs: [[0, 1.35], [1.65, 2.55], [3.05, 4.45], [4.95, 5.85]], alpha: 0.68, alt: false },
        { r: R * 0.675, width: 5.5, speed: -0.56, segs: [[0.2, 1.1], [1.85, 2.85], [3.5, 4.65], [5.15, 5.95]], alpha: 0.28, alt: true },
        { r: R * 0.585, width: 2.0, speed: 0.76, segs: [[0.35, 2.25], [2.7, 4.15], [4.6, 5.95]], alpha: 0.82, alt: false },
        { r: R * 0.495, width: 4.5, speed: -0.4, segs: [[0.1, 0.88], [1.32, 2.38], [2.9, 3.82], [4.32, 5.45]], alpha: 0.36, alt: true },
      ];

      for (const spec of arcSpecs) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * spec.speed);
        ctx.strokeStyle = spec.alt
          ? `rgba(${palette.alt}, ${spec.alpha})`
          : `rgba(${palette.bright}, ${spec.alpha})`;
        ctx.lineWidth = spec.width;
        ctx.lineCap = 'butt';
        for (const [start, end] of spec.segs) {
          ctx.beginPath();
          ctx.arc(0, 0, spec.r, start, end);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Deux comètes lumineuses qui orbitent proprement autour du cœur
      const comets = [
        { r: R * 0.77, angle: t * 1.15, len: 0.46, color: palette.bright },
        { r: R * 0.585, angle: -t * 1.55 + Math.PI * 0.7, len: 0.58, color: palette.core },
      ];
      for (const comet of comets) {
        const steps = 10;
        for (let s = 0; s < steps; s += 1) {
          const frac = s / steps;
          const a0 = comet.angle - comet.len * (1 - frac);
          const a1 = comet.angle - comet.len * (1 - (s + 1) / steps);
          ctx.strokeStyle = `rgba(${comet.color}, ${(frac * frac * 0.92).toFixed(3)})`;
          ctx.lineWidth = 1.6 + frac * 1.8;
          ctx.beginPath();
          ctx.arc(cx, cy, comet.r, a0, a1);
          ctx.stroke();
        }
        const hx = cx + Math.cos(comet.angle) * comet.r;
        const hy = cy + Math.sin(comet.angle) * comet.r;
        ctx.fillStyle = `rgba(${palette.bright}, 0.95)`;
        ctx.beginPath();
        ctx.arc(hx, hy, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Deux ellipses orbitales gyroscopiques fines
      const drawGyro = (tilt: number, rx: number, ry: number, alpha: number, phase: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.strokeStyle = `rgba(${palette.bright}, ${alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Satellite ponctuel glissant le long de l'orbite
        const sx = Math.cos(phase) * rx;
        const sy = Math.sin(phase) * ry;
        ctx.fillStyle = `rgba(${palette.bright}, 0.9)`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      drawGyro(0.38 + pointer.x * 0.08, R * 0.43, R * 0.14, 0.34, t * 1.9);
      drawGyro(-0.62 - pointer.y * 0.08, R * 0.41, R * 0.11, 0.24, -t * 1.45 + 1.8);

      // Sphère géodésique filaire 3D au centre
      const sphereR = R * 0.34;
      const rotY = t * 0.72 + pointer.x * 0.45;
      const rotX = t * 0.28 + 0.35 + pointer.y * 0.3;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      const projected = nodes.map((pt) => {
        const x1 = pt.x * cosY - pt.z * sinY;
        const z1 = pt.x * sinY + pt.z * cosY;
        const y2 = pt.y * cosX - z1 * sinX;
        const z2 = pt.y * sinX + z1 * cosX;
        const persp = 1.92 / (2.5 - z2);
        return {
          x: cx + x1 * sphereR * persp,
          y: cy + y2 * sphereR * persp,
          z: z2,
        };
      });

      // Cœur lumineux interne volumétrique
      const coreGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, sphereR * 1.24);
      coreGlow.addColorStop(0, `rgba(255, 255, 255, 0.56)`);
      coreGlow.addColorStop(0.26, `rgba(${palette.bright}, 0.42)`);
      coreGlow.addColorStop(0.62, `rgba(${palette.core}, 0.16)`);
      coreGlow.addColorStop(1, 'rgba(3, 9, 14, 0)');
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, sphereR * 1.24, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = 0.85;
      for (const [a, b] of edges) {
        const pa = projected[a];
        const pb = projected[b];
        const avgZ = (pa.z + pb.z) * 0.5;
        const edgeAlpha = Math.max(0.08, Math.min(0.88, 0.36 + avgZ * 0.46));
        ctx.strokeStyle = `rgba(${palette.bright}, ${edgeAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }

      // Sommets lumineux avant-plan
      for (const p of projected) {
        if (p.z < -0.25) continue;
        const nodeAlpha = Math.min(0.98, 0.4 + p.z * 0.58);
        const rNode = p.z > 0.55 ? 1.8 : 1.25;
        ctx.fillStyle = `rgba(${palette.bright}, ${nodeAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rNode, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none h-full w-full"
      aria-label="Cœur holographique d’Ada"
    />
  );
}
