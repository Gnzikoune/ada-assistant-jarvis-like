import { useEffect, useRef, type MutableRefObject } from 'react';
import type { AdaEmotion, AdaFaceCrop, AdaFacePalette } from '../types/ada';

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
  emotion?: AdaEmotion;
  energyRef?: MutableRefObject<number>;
  /** Image du visage d'Astra intégrée dans la lentille optique */
  faceImageUrl?: string | null;
  /** Recadrage optionnel normalisé (0..1) centré sur le visage/la coiffe */
  faceCrop?: AdaFaceCrop | null;
  /** Afficher le visage d'Astra dans le noyau */
  showFaceInCore?: boolean;
  /** Opacité de fusion du visage (0.25 à 0.95) */
  faceOpacity?: number;
  /** Palette extraite du visage actif pour imprégner le noyau */
  assimilatedPalette?: AdaFacePalette | null;
  /** Suspend l'animation canvas lorsque la sphère est masquée par un panneau modal */
  paused?: boolean;
}

interface SpherePoint {
  x: number;
  y: number;
  z: number;
  gold: boolean;
}

interface MicroSpark {
  angle: number;
  radius: number;
  speed: number;
  size: number;
  alpha: number;
  tilt: number;
  gold: boolean;
}

interface CorePalette {
  primary: string;
  secondary: string;
  accent: string;
  gold: string;
  bright: string;
  deep: string;
}

interface EmotionTargets {
  smile: number;       // -0.4 à 1.0 (courbe des lèvres)
  browLift: number;    // -0.6 à 1.0 (hauteur des sourcils)
  browTilt: number;    // -0.6 à 0.6 (inclinaison intérieure)
  eyeOpen: number;     // 0.65 à 1.18 (ouverture du regard)
  cheekGlow: number;   // 0 à 1.0 (chaleur lumineuse)
  mouthBaseOpen: number; // 0 à 0.25 (bouche légèrement entrouverte)
}

function getEmotionTargets(emotion: AdaEmotion, state: HologramState): EmotionTargets {
  if (state === 'error') {
    return { smile: -0.32, browLift: -0.18, browTilt: 0.42, eyeOpen: 0.92, cheekGlow: 0.15, mouthBaseOpen: 0.04 };
  }
  if (state === 'confirming') {
    return { smile: 0.48, browLift: 0.35, browTilt: -0.08, eyeOpen: 1.06, cheekGlow: 0.52, mouthBaseOpen: 0.06 };
  }
  switch (emotion) {
    case 'sourire':
      return { smile: 0.78, browLift: 0.22, browTilt: -0.06, eyeOpen: 0.96, cheekGlow: 0.72, mouthBaseOpen: 0.06 };
    case 'enthousiaste':
      return { smile: 0.95, browLift: 0.55, browTilt: -0.1, eyeOpen: 1.14, cheekGlow: 0.92, mouthBaseOpen: 0.14 };
    case 'curieuse':
      return { smile: 0.22, browLift: 0.48, browTilt: 0.12, eyeOpen: 1.12, cheekGlow: 0.38, mouthBaseOpen: 0.05 };
    case 'concentree':
      return { smile: -0.04, browLift: -0.25, browTilt: 0.34, eyeOpen: 0.9, cheekGlow: 0.22, mouthBaseOpen: 0.0 };
    case 'empathique':
      return { smile: 0.34, browLift: 0.18, browTilt: -0.22, eyeOpen: 0.94, cheekGlow: 0.65, mouthBaseOpen: 0.02 };
    case 'apaisante':
      return { smile: 0.42, browLift: 0.06, browTilt: -0.1, eyeOpen: 0.86, cheekGlow: 0.58, mouthBaseOpen: 0.0 };
    default:
      if (state === 'thinking') {
        return { smile: 0.02, browLift: -0.12, browTilt: 0.26, eyeOpen: 0.92, cheekGlow: 0.25, mouthBaseOpen: 0.0 };
      }
      if (state === 'listening') {
        return { smile: 0.28, browLift: 0.28, browTilt: -0.05, eyeOpen: 1.06, cheekGlow: 0.45, mouthBaseOpen: 0.02 };
      }
      if (state === 'speaking') {
        return { smile: 0.38, browLift: 0.18, browTilt: -0.04, eyeOpen: 1.02, cheekGlow: 0.55, mouthBaseOpen: 0.08 };
      }
      return { smile: 0.18, browLift: 0.02, browTilt: 0.0, eyeOpen: 0.98, cheekGlow: 0.32, mouthBaseOpen: 0.0 };
  }
}

function getPalette(
  state: HologramState,
  emotion: AdaEmotion,
  assimilated?: AdaFacePalette | null,
): CorePalette {
  if (state === 'error') {
    return {
      primary: '248, 113, 113',
      secondary: '251, 146, 60',
      accent: '251, 113, 133',
      gold: '251, 191, 36',
      bright: '255, 237, 237',
      deep: '45, 10, 14',
    };
  }
  if (state === 'confirming') {
    return {
      primary: '52, 211, 153',
      secondary: assimilated?.gold ?? '245, 190, 90',
      accent: '110, 231, 183',
      gold: assimilated?.gold ?? '251, 208, 112',
      bright: '240, 253, 244',
      deep: '6, 32, 24',
    };
  }

  const p = assimilated?.primary;
  const s = assimilated?.secondary;
  const g = assimilated?.gold;

  // Légère coloration émotionnelle harmonieuse
  if (emotion === 'enthousiaste') {
    return {
      primary: g ?? '245, 190, 90',
      secondary: p ?? '94, 234, 212',
      accent: '251, 191, 36',
      gold: '253, 224, 130',
      bright: '255, 251, 235',
      deep: '18, 16, 12',
    };
  }
  if (emotion === 'empathique' || emotion === 'apaisante') {
    return {
      primary: p ?? '94, 234, 212',
      secondary: '167, 139, 250',
      accent: g ?? '245, 190, 90',
      gold: g ?? '245, 198, 106',
      bright: '240, 253, 255',
      deep: '10, 16, 28',
    };
  }

  switch (state) {
    case 'speaking':
      return {
        primary: p ?? '94, 234, 212',
        secondary: s ?? '56, 189, 248',
        accent: g ?? '245, 190, 90',
        gold: g ?? '245, 198, 106',
        bright: '240, 253, 255',
        deep: '4, 18, 28',
      };
    case 'listening':
      return {
        primary: s ?? '56, 189, 248',
        secondary: p ?? '45, 212, 191',
        accent: '129, 140, 248',
        gold: g ?? '234, 179, 80',
        bright: '232, 246, 255',
        deep: '5, 18, 32',
      };
    case 'thinking':
      return {
        primary: p ?? '45, 212, 191',
        secondary: g ?? '245, 190, 90',
        accent: s ?? '56, 189, 248',
        gold: g ?? '251, 204, 104',
        bright: '236, 254, 255',
        deep: '6, 18, 26',
      };
    case 'ready':
      return {
        primary: '52, 211, 153',
        secondary: p ?? '45, 212, 191',
        accent: g ?? '234, 179, 80',
        gold: g ?? '245, 190, 90',
        bright: '236, 253, 245',
        deep: '4, 22, 20',
      };
    default:
      return {
        primary: p ?? '45, 212, 191',
        secondary: s ?? '14, 165, 233',
        accent: g ?? '234, 179, 80',
        gold: g ?? '242, 188, 92',
        bright: '220, 252, 247',
        deep: '3, 12, 20',
      };
  }
}

/**
 * Trace une membrane fluide organique fermée (harmoniques de Fourier).
 */
function traceOrganicRing(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  baseR: number,
  amp: number,
  t: number,
  phase: number,
  lobesA: number,
  lobesB: number,
  segments = 96,
) {
  ctx.beginPath();
  for (let i = 0; i <= segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2;
    const wave =
      Math.sin(theta * lobesA + t * 2.1 + phase) * 0.55 +
      Math.cos(theta * lobesB - t * 1.6 + phase * 1.4) * 0.3 +
      Math.sin(theta * 2 + t * 1.1 - phase) * 0.15;
    const r = baseR + wave * amp;
    const x = cx + Math.cos(theta) * r;
    const y = cy + Math.sin(theta) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Pré-génère un portrait circulaire adouci sur les bords (512x512).
 */
function buildFeatheredFaceCanvas(
  img: HTMLImageElement,
  crop?: AdaFaceCrop | null,
): HTMLCanvasElement {
  const size = 512;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return off;

  const iw = img.naturalWidth || img.width || size;
  const ih = img.naturalHeight || img.height || size;

  if (crop && crop.w > 0.05 && crop.h > 0.05) {
    const sx = Math.max(0, iw * crop.x);
    const sy = Math.max(0, ih * crop.y);
    const sw = Math.min(iw - sx, iw * crop.w);
    const sh = Math.min(ih - sy, ih * crop.h);
    const scale = Math.max(size / sw, size / sh) * 1.02;
    const dw = sw * scale;
    const dh = sh * scale;
    const dx = (size - dw) * 0.5;
    const dy = (size - dh) * 0.5;
    octx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  } else {
    const scale = Math.max(size / iw, size / ih) * 1.04;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (size - dw) * 0.5;
    const dy = (size - dh) * 0.34;
    octx.drawImage(img, dx, dy, dw, dh);
  }

  octx.globalCompositeOperation = 'destination-in';
  const mask = octx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.24,
    size * 0.5,
    size * 0.5,
    size * 0.495,
  );
  mask.addColorStop(0, 'rgba(255, 255, 255, 1)');
  mask.addColorStop(0.68, 'rgba(255, 255, 255, 0.92)');
  mask.addColorStop(0.88, 'rgba(255, 255, 255, 0.38)');
  mask.addColorStop(1, 'rgba(255, 255, 255, 0)');
  octx.fillStyle = mask;
  octx.fillRect(0, 0, size, size);
  octx.globalCompositeOperation = 'source-over';

  return off;
}

/**
 * Noyau central optique haute précision d'Astra (60 fps) :
 * - visage holographique d'Astra animé (regard suivi, clignements naturels,
 *   sourcils expressifs, bouche synchronisée à la voix et aura émotionnelle)
 * - membranes aurora fluides réactives à la voix en temps réel
 * - maillage neuronal géodésique 3D ponctué de nœuds or royal
 * - couronne vernier 144 graduations et anneaux contre-rotatifs à comètes
 */
export function HolographicSphere({
  state,
  emotion = 'neutre',
  energyRef,
  faceImageUrl = null,
  faceCrop = null,
  showFaceInCore = true,
  faceOpacity = 0.72,
  assimilatedPalette = null,
  paused = false,
}: HolographicSphereProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<HologramState>(state);
  const emotionRef = useRef<AdaEmotion>(emotion);
  const externalEnergyRef = useRef<MutableRefObject<number> | undefined>(energyRef);
  const faceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const faceCropRef = useRef<AdaFaceCrop | null>(faceCrop);
  const showFaceRef = useRef<boolean>(showFaceInCore);
  const faceOpacityRef = useRef<number>(faceOpacity);
  const paletteRef = useRef<AdaFacePalette | null>(assimilatedPalette);
  const pausedRef = useRef<boolean>(paused);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    emotionRef.current = emotion;
  }, [emotion]);

  useEffect(() => {
    externalEnergyRef.current = energyRef;
  }, [energyRef]);

  useEffect(() => {
    showFaceRef.current = showFaceInCore;
  }, [showFaceInCore]);

  useEffect(() => {
    faceOpacityRef.current = faceOpacity;
  }, [faceOpacity]);

  useEffect(() => {
    paletteRef.current = assimilatedPalette;
  }, [assimilatedPalette]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    faceCropRef.current = faceCrop;
  }, [faceCrop]);

  const cropKey = faceCrop ? `${faceCrop.x},${faceCrop.y},${faceCrop.w},${faceCrop.h}` : '';

  useEffect(() => {
    if (!faceImageUrl) {
      faceCanvasRef.current = null;
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      faceCanvasRef.current = buildFeatheredFaceCanvas(img, faceCropRef.current);
    };
    img.onerror = () => {
      if (cancelled) return;
      faceCanvasRef.current = null;
    };
    img.src = faceImageUrl;
    return () => {
      cancelled = true;
    };
  }, [faceImageUrl, cropKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointer.tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      pointer.ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 1024;
    const nodes: SpherePoint[] = [];
    const nodeCount = isMobileViewport ? 42 : 68;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < nodeCount; i += 1) {
      const y = 1 - (i / (nodeCount - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      nodes.push({
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
        gold: i % 6 === 0,
      });
    }

    const edges: Array<[number, number]> = [];
    const edgeThreshold = isMobileViewport ? 0.44 : 0.36;
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const dx = nodes[i].x - nodes[j].x;
        const dy = nodes[i].y - nodes[j].y;
        const dz = nodes[i].z - nodes[j].z;
        if (dx * dx + dy * dy + dz * dz < edgeThreshold) {
          edges.push([i, j]);
        }
      }
    }

    const sparks: MicroSpark[] = [];
    const sparkCount = isMobileViewport ? 72 : 210;
    for (let i = 0; i < sparkCount; i += 1) {
      const outer = i < Math.round(sparkCount * 0.68);
      sparks.push({
        angle: Math.random() * Math.PI * 2,
        radius: outer ? 0.74 + Math.random() * 0.34 : 0.45 + Math.random() * 0.23,
        speed: (0.0008 + Math.random() * 0.0022) * (Math.random() < 0.78 ? 1 : -0.7),
        size: Math.random() < 0.76 ? 0.8 + Math.random() * 0.9 : 1.7 + Math.random() * 1.05,
        alpha: 0.18 + Math.random() * 0.62,
        tilt: (Math.random() - 0.5) * 0.22,
        gold: i % 5 === 0,
      });
    }

    // États interpolés en douceur pour des expressions humaines fluides
    const expr = {
      smile: 0.18,
      browLift: 0.02,
      browTilt: 0,
      eyeOpen: 0.98,
      cheekGlow: 0.32,
      mouthOpen: 0,
      gazeX: 0,
      gazeY: 0,
    };
    let nextBlinkAt = performance.now() + 2600 + Math.random() * 2400;
    let blinkStart = -1;
    const blinkDuration = 190;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let t = 0;
    let smoothEnergy = 0;
    let lastDrawMs = 0;
    let docHidden = typeof document !== 'undefined' && document.hidden;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      isMobileViewport = window.innerWidth < 1024;
      const rect = parent.getBoundingClientRect();
      // Sur mobile, limiter le DPR à 1.5 évite la saturation GPU sans perte visible
      const maxDpr = isMobileViewport ? 1.5 : 2;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      width = Math.max(280, rect.width);
      height = Math.max(280, rect.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onVisibilityChange = () => {
      docHidden = document.hidden;
    };

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibilityChange);

    const drawFrame = (nowArg?: number) => {
      const nowMs = nowArg ?? performance.now();
      if (pausedRef.current || docHidden) {
        if (!prefersReduced) {
          rafId = window.requestAnimationFrame(drawFrame);
        }
        return;
      }
      // Sur mobile en veille, cadencer légèrement (~30 fps) pour libérer le thread tactile
      const currentState = stateRef.current;
      const isIdleMobile = isMobileViewport && currentState === 'idle';
      if (isIdleMobile && nowMs - lastDrawMs < 31) {
        if (!prefersReduced) {
          rafId = window.requestAnimationFrame(drawFrame);
        }
        return;
      }
      lastDrawMs = nowMs;

      const currentEmotion = emotionRef.current;
      const palette = getPalette(currentState, currentEmotion, paletteRef.current);
      const targetEnergy = externalEnergyRef.current?.current ?? 0;
      smoothEnergy += (targetEnergy - smoothEnergy) * 0.2;
      pointer.x += (pointer.tx - pointer.x) * 0.055;
      pointer.y += (pointer.ty - pointer.y) * 0.055;

      // Interpolation douce des paramètres émotionnels
      const targets = getEmotionTargets(currentEmotion, currentState);
      expr.smile += (targets.smile - expr.smile) * 0.08;
      expr.browLift += (targets.browLift - expr.browLift) * 0.08;
      expr.browTilt += (targets.browTilt - expr.browTilt) * 0.08;
      expr.eyeOpen += (targets.eyeOpen - expr.eyeOpen) * 0.09;
      expr.cheekGlow += (targets.cheekGlow - expr.cheekGlow) * 0.07;

      const speakMod =
        currentState === 'speaking'
          ? Math.min(
              1,
              targets.mouthBaseOpen +
                smoothEnergy * 0.92 +
                Math.abs(Math.sin(t * 14.5)) * (0.1 + smoothEnergy * 0.28),
            )
          : targets.mouthBaseOpen + smoothEnergy * 0.14;
      expr.mouthOpen += (speakMod - expr.mouthOpen) * 0.28;

      // Direction du regard (suivi fluide du curseur, pensée vers le haut, parole directe)
      const targetGazeX =
        currentState === 'thinking'
          ? Math.sin(t * 0.85) * 0.55
          : currentState === 'speaking'
            ? pointer.x * 0.35
            : pointer.x * 0.85;
      const targetGazeY =
        currentState === 'thinking'
          ? -0.42
          : currentState === 'speaking'
            ? pointer.y * 0.25
            : pointer.y * 0.7;
      expr.gazeX += (targetGazeX - expr.gazeX) * 0.08;
      expr.gazeY += (targetGazeY - expr.gazeY) * 0.08;

      // Clignement organique naturel des yeux
      let blinkFactor = 0; // 0 = ouvert, 1 = fermé
      if (!prefersReduced) {
        if (blinkStart < 0 && nowMs >= nextBlinkAt) {
          blinkStart = nowMs;
        }
        if (blinkStart >= 0) {
          const elapsed = nowMs - blinkStart;
          if (elapsed >= blinkDuration) {
            blinkStart = -1;
            const interval =
              currentEmotion === 'enthousiaste' || currentEmotion === 'curieuse'
                ? 2400 + Math.random() * 2000
                : 3400 + Math.random() * 2800;
            nextBlinkAt = nowMs + interval;
          } else {
            const p = elapsed / blinkDuration;
            blinkFactor = Math.sin(p * Math.PI);
          }
        }
      }

      const isActiveVoice = currentState === 'speaking' || currentState === 'listening';
      const hasFace = showFaceRef.current && Boolean(faceCanvasRef.current);
      const speedMult =
        currentState === 'thinking'
          ? 2.4
          : currentState === 'confirming'
            ? 1.4
            : currentState === 'speaking'
              ? 1.9 + smoothEnergy * 1.45
              : currentState === 'listening'
                ? 1.45 + smoothEnergy * 1.2
                : 0.9;

      if (!prefersReduced) {
        t += 0.0085 * speedMult;
      }

      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5 + pointer.x * 8;
      const cy = height * 0.49 + pointer.y * 6;
      const baseR = Math.min(width, height) * 0.345;
      const breatheAmp =
        currentState === 'speaking'
          ? 0.025 + smoothEnergy * 0.08
          : currentState === 'listening'
            ? 0.018 + smoothEnergy * 0.06
            : 0.013;
      const breathe = 1 + Math.sin(t * 2.0) * breatheAmp + smoothEnergy * 0.026;
      const R = baseR * breathe;
      const lensR = R * 0.46;

      // 1. Halo atmosphérique volumétrique
      const aura = ctx.createRadialGradient(cx, cy, lensR * 0.25, cx, cy, R * 1.3);
      aura.addColorStop(0, `rgba(${palette.bright}, 0.26)`);
      aura.addColorStop(0.28, `rgba(${palette.primary}, 0.22)`);
      aura.addColorStop(0.55, `rgba(${palette.secondary}, 0.1)`);
      aura.addColorStop(0.78, `rgba(${palette.gold}, 0.055)`);
      aura.addColorStop(1, 'rgba(3, 7, 11, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.3, 0, Math.PI * 2);
      ctx.fill();

      // 2. Lobes aurora doux en mode additif
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const lobes = [
        { angle: t * 0.55, dist: lensR * 0.72, r: R * 0.45, color: palette.primary, alpha: 0.13 + smoothEnergy * 0.1 },
        { angle: -t * 0.42 + 2.1, dist: lensR * 0.68, r: R * 0.42, color: palette.secondary, alpha: 0.12 + smoothEnergy * 0.08 },
        { angle: t * 0.31 + 4.2, dist: lensR * 0.62, r: R * 0.36, color: palette.gold, alpha: 0.09 + expr.cheekGlow * 0.08 + smoothEnergy * 0.06 },
      ];
      for (const lobe of lobes) {
        const lx = cx + Math.cos(lobe.angle) * lobe.dist;
        const ly = cy + Math.sin(lobe.angle) * lobe.dist;
        const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, lobe.r);
        lg.addColorStop(0, `rgba(${lobe.color}, ${lobe.alpha.toFixed(3)})`);
        lg.addColorStop(0.55, `rgba(${lobe.color}, ${(lobe.alpha * 0.35).toFixed(3)})`);
        lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, ly, lobe.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 3. Couronne vernier de précision (adaptative mobile / desktop)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-t * 0.09);
      const ticks = isMobileViewport ? 72 : 144;
      const tickR = R * 0.855;
      for (let i = 0; i < ticks; i += 1) {
        const ang = (i / ticks) * Math.PI * 2;
        const isMajor = i % (isMobileViewport ? 6 : 12) === 0;
        const isMid = i % (isMobileViewport ? 3 : 6) === 0;
        const len = isMajor ? 10 : isMid ? 5.5 : 2.6;
        ctx.strokeStyle = isMajor
          ? `rgba(${palette.gold}, 0.68)`
          : isMid
            ? `rgba(${palette.bright}, 0.36)`
            : `rgba(${palette.primary}, 0.16)`;
        ctx.lineWidth = isMajor ? 1.35 : 0.8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * tickR, Math.sin(ang) * tickR);
        ctx.lineTo(Math.cos(ang) * (tickR + len), Math.sin(ang) * (tickR + len));
        ctx.stroke();
      }
      ctx.restore();

      // 4. Anneaux optiques contre-rotatifs
      const ringSpecs = [
        { r: R * 0.785, lw: 1.0, speed: 0.24, segs: [[0, 1.85], [2.15, 3.65], [4.0, 5.8]], color: palette.primary, alpha: 0.56 },
        { r: R * 0.72, lw: 0.75, speed: -0.32, segs: [[0.3, 1.4], [1.95, 3.1], [3.5, 4.95], [5.35, 6.08]], color: palette.gold, alpha: 0.42 },
        { r: R * 0.645, lw: 1.35, speed: 0.48, segs: [[0.15, 2.05], [2.55, 4.35], [4.75, 5.95]], color: palette.bright, alpha: 0.5 },
      ];
      for (const spec of ringSpecs) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * spec.speed);
        ctx.strokeStyle = `rgba(${spec.color}, ${spec.alpha})`;
        ctx.lineWidth = spec.lw;
        ctx.lineCap = 'round';
        for (const [start, end] of spec.segs) {
          ctx.beginPath();
          ctx.arc(0, 0, spec.r, start, end);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Comètes lumineuses
      const comets = [
        { r: R * 0.785, angle: t * 0.95, len: 0.42, color: palette.bright },
        { r: R * 0.645, angle: -t * 1.25 + 2.4, len: 0.5, color: palette.gold },
      ];
      const cometSteps = isMobileViewport ? 7 : 12;
      for (const comet of comets) {
        for (let s = 0; s < cometSteps; s += 1) {
          const f = s / cometSteps;
          const a0 = comet.angle - comet.len * (1 - f);
          const a1 = comet.angle - comet.len * (1 - (s + 1) / cometSteps);
          ctx.strokeStyle = `rgba(${comet.color}, ${(f * f * 0.85).toFixed(3)})`;
          ctx.lineWidth = 0.9 + f * 1.9;
          ctx.beginPath();
          ctx.arc(cx, cy, comet.r, a0, a1);
          ctx.stroke();
        }
        const hx = cx + Math.cos(comet.angle) * comet.r;
        const hy = cy + Math.sin(comet.angle) * comet.r;
        ctx.fillStyle = `rgba(${palette.bright}, 0.96)`;
        ctx.beginPath();
        ctx.arc(hx, hy, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Micro-étincelles orbitales
      for (let i = 0; i < sparks.length; i += 1) {
        const s = sparks[i];
        if (!prefersReduced) {
          s.angle += s.speed * speedMult;
        }
        const wave = Math.sin(s.angle * 4 + t * 1.9) * 0.018;
        const rad = R * (s.radius + wave);
        const px = cx + Math.cos(s.angle) * rad;
        const py = cy + Math.sin(s.angle) * rad * (1 + s.tilt * 0.25);
        const twinkle = 0.55 + 0.45 * Math.sin(t * 2.8 + i * 0.71);
        const a = s.alpha * twinkle;
        ctx.fillStyle = s.gold
          ? `rgba(${palette.gold}, ${(a * 0.95).toFixed(3)})`
          : `rgba(${palette.bright}, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, s.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // 6. Égaliseur radial ultra-fin (adaptatif mobile / desktop)
      const barCount = isMobileViewport ? 36 : 64;
      const barInner = lensR * 1.12;
      const barAmpBase = isActiveVoice ? 4 + smoothEnergy * 24 : 2.5;
      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < barCount; i += 1) {
        const ang = (i / barCount) * Math.PI * 2 - Math.PI * 0.5;
        const mod =
          0.35 +
          0.65 * Math.abs(Math.sin(i * 0.42 + t * 3.8) * Math.cos(i * 0.19 - t * 2.1));
        const len = Math.max(1.5, barAmpBase * mod);
        const goldBar = i % (isMobileViewport ? 6 : 8) === 0;
        ctx.strokeStyle = goldBar
          ? `rgba(${palette.gold}, ${(isActiveVoice ? 0.65 : 0.34).toFixed(3)})`
          : `rgba(${palette.primary}, ${(isActiveVoice ? 0.52 : 0.2).toFixed(3)})`;
        ctx.lineWidth = goldBar ? 1.5 : 1.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * barInner, Math.sin(ang) * barInner);
        ctx.lineTo(Math.cos(ang) * (barInner + len), Math.sin(ang) * (barInner + len));
        ctx.stroke();
      }
      ctx.restore();

      // 7. Membranes liquides aurora autour de la lentille
      const waveAmp =
        R *
        (currentState === 'speaking'
          ? 0.026 + smoothEnergy * 0.064
          : currentState === 'listening'
            ? 0.02 + smoothEnergy * 0.048
            : currentState === 'thinking'
              ? 0.028
              : 0.013);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const membranes = [
        { r: lensR * 1.045, amp: waveAmp * 1.0, phase: 0, a: 3, b: 5, stroke: palette.primary, lw: 2.0, alpha: 0.62, fillAlpha: 0.08 },
        { r: lensR * 1.015, amp: waveAmp * 0.85, phase: 1.9, a: 4, b: 3, stroke: palette.secondary, lw: 1.6, alpha: 0.54, fillAlpha: 0.07 },
        { r: lensR * 0.99, amp: waveAmp * 0.72, phase: 3.7, a: 5, b: 2, stroke: palette.gold, lw: 1.25, alpha: 0.48, fillAlpha: 0.05 },
      ];
      const membraneSegs = isMobileViewport ? 56 : 96;
      for (const m of membranes) {
        traceOrganicRing(ctx, cx, cy, m.r, m.amp, t, m.phase, m.a, m.b, membraneSegs);
        const mg = ctx.createRadialGradient(cx, cy, lensR * 0.35, cx, cy, m.r + m.amp + 4);
        mg.addColorStop(0, 'rgba(0, 0, 0, 0)');
        mg.addColorStop(0.76, `rgba(${m.stroke}, ${m.fillAlpha})`);
        mg.addColorStop(1, `rgba(${m.stroke}, ${(m.fillAlpha * 1.8).toFixed(3)})`);
        ctx.fillStyle = mg;
        ctx.fill();
        ctx.strokeStyle = `rgba(${m.stroke}, ${m.alpha})`;
        ctx.lineWidth = m.lw;
        ctx.stroke();
      }
      ctx.restore();

      // 8. Lentille optique saphir / obsidienne
      const lensGrad = ctx.createRadialGradient(
        cx - lensR * 0.25,
        cy - lensR * 0.3,
        lensR * 0.05,
        cx,
        cy,
        lensR,
      );
      lensGrad.addColorStop(0, `rgba(${palette.primary}, ${hasFace ? '0.18' : '0.28'})`);
      lensGrad.addColorStop(0.45, `rgba(${palette.deep}, ${hasFace ? '0.88' : '0.78'})`);
      lensGrad.addColorStop(0.86, `rgba(2, 6, 10, ${hasFace ? '0.96' : '0.92'})`);
      lensGrad.addColorStop(1, `rgba(${palette.secondary}, 0.34)`);
      ctx.fillStyle = lensGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, lensR, 0, Math.PI * 2);
      ctx.fill();

      // Clip intérieur de la lentille
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, lensR * 0.975, 0, Math.PI * 2);
      ctx.clip();

      // 9. Visage holographique d'Astra + couche d'expression vivante (yeux, sourcils, bouche)
      if (hasFace && faceCanvasRef.current) {
        const faceScale = 1.0 + Math.sin(t * 1.8) * 0.015 + smoothEnergy * 0.04;
        const drawSize = lensR * 2.02 * faceScale;
        const fx = cx - drawSize * 0.5 + pointer.x * 4;
        const fy = cy - drawSize * 0.49 + pointer.y * 3;
        const baseAlpha = Math.min(0.95, Math.max(0.2, faceOpacityRef.current));
        const reactiveAlpha = Math.min(
          0.98,
          baseAlpha *
            (currentState === 'speaking'
              ? 0.96 + smoothEnergy * 0.14
              : 0.92 + Math.sin(t * 1.6) * 0.04),
        );

        ctx.save();
        ctx.globalAlpha = reactiveAlpha;
        ctx.globalCompositeOperation = 'screen';
        ctx.drawImage(faceCanvasRef.current, fx, fy, drawSize, drawSize);
        ctx.restore();

        // Coordonnées faciales normalisées dans le portrait d'origine
        const leftEyeX = fx + drawSize * 0.412;
        const rightEyeX = fx + drawSize * 0.588;
        const eyesY = fy + drawSize * 0.47;
        const eyeW = drawSize * 0.056;
        const eyeH = drawSize * 0.025 * expr.eyeOpen;
        const gx = expr.gazeX * drawSize * 0.014;
        const gy = expr.gazeY * drawSize * 0.008;

        // Lueurs émotionnelles subtiles sur les pommettes (or chaud / vibranium)
        if (expr.cheekGlow > 0.05) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          const cheekY = fy + drawSize * 0.56;
          for (const chX of [fx + drawSize * 0.355, fx + drawSize * 0.645]) {
            const cg = ctx.createRadialGradient(chX, cheekY, 0, chX, cheekY, drawSize * 0.085);
            cg.addColorStop(0, `rgba(${palette.gold}, ${(expr.cheekGlow * 0.15).toFixed(3)})`);
            cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = cg;
            ctx.beginPath();
            ctx.arc(chX, cheekY, drawSize * 0.085, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        // Regard lumineux suivi (iris + reflet) et clignement doux
        const eyeVisibility = Math.max(0, 1 - blinkFactor);
        for (const [idx, ex] of [leftEyeX, rightEyeX].entries()) {
          if (eyeVisibility > 0.18) {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const ix = ex + gx;
            const iy = eyesY + gy;
            const irisR = drawSize * 0.0165;
            const eg = ctx.createRadialGradient(ix, iy, 0, ix, iy, irisR * 1.9);
            eg.addColorStop(0, `rgba(${palette.bright}, ${(0.72 * eyeVisibility).toFixed(3)})`);
            eg.addColorStop(0.45, `rgba(${palette.primary}, ${(0.34 * eyeVisibility).toFixed(3)})`);
            eg.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = eg;
            ctx.beginPath();
            ctx.arc(ix, iy, irisR * 1.9, 0, Math.PI * 2);
            ctx.fill();

            // Micro-reflet spéculaire vif dans l'œil
            ctx.fillStyle = `rgba(255, 255, 255, ${(0.88 * eyeVisibility).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(ix - irisR * 0.32, iy - irisR * 0.32, Math.max(0.9, irisR * 0.3), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Voile de paupière holographique lors du clignement
          if (blinkFactor > 0.04) {
            ctx.save();
            ctx.fillStyle = `rgba(${palette.deep}, ${(0.92 * blinkFactor).toFixed(3)})`;
            ctx.beginPath();
            ctx.ellipse(ex, eyesY, eyeW * 1.1, Math.max(1.5, eyeH * 1.18 * blinkFactor), 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = `rgba(${palette.gold}, ${(0.55 * blinkFactor).toFixed(3)})`;
            ctx.lineWidth = Math.max(0.8, drawSize * 0.003);
            ctx.beginPath();
            ctx.moveTo(ex - eyeW * 0.9, eyesY + drawSize * 0.002);
            ctx.quadraticCurveTo(ex, eyesY + eyeH * 0.55 * blinkFactor, ex + eyeW * 0.9, eyesY + drawSize * 0.002);
            ctx.stroke();
            ctx.restore();
          }

          // Arcs de sourcils holographiques expressifs
          const dir = idx === 0 ? 1 : -1;
          const browBaseY = fy + drawSize * 0.402 - expr.browLift * drawSize * 0.018;
          const innerLift = expr.browTilt * drawSize * 0.016;
          ctx.save();
          ctx.strokeStyle = `rgba(${palette.gold}, ${(0.3 + Math.abs(expr.browLift) * 0.25).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.8, drawSize * 0.0032);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(ex - eyeW * 1.05 * dir, browBaseY + drawSize * 0.006);
          ctx.quadraticCurveTo(
            ex,
            browBaseY - drawSize * 0.012,
            ex + eyeW * 0.95 * dir,
            browBaseY + innerLift,
          );
          ctx.stroke();
          ctx.restore();
        }

        // Articulation lumineuse de la bouche & sourire synchronisé à la voix
        const mouthX = fx + drawSize * 0.5;
        const mouthY = fy + drawSize * 0.668;
        const mouthW = drawSize * (0.072 + Math.max(0, expr.smile) * 0.016 - expr.mouthOpen * 0.008);
        const smileCurve = expr.smile * drawSize * 0.018;
        const openH = Math.max(0.8, expr.mouthOpen * drawSize * 0.036);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Lèvre / onde vocale lumineuse interne lors de la parole
        if (openH > 1.8) {
          const mg = ctx.createRadialGradient(mouthX, mouthY + openH * 0.12, 0, mouthX, mouthY, mouthW * 0.85);
          mg.addColorStop(0, `rgba(${palette.bright}, ${(0.55 * Math.min(1, expr.mouthOpen + 0.2)).toFixed(3)})`);
          mg.addColorStop(0.55, `rgba(${palette.primary}, ${(0.32 * Math.min(1, expr.mouthOpen + 0.2)).toFixed(3)})`);
          mg.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = mg;
          ctx.beginPath();
          ctx.ellipse(mouthX, mouthY + openH * 0.1, mouthW * 0.78, openH * 0.85, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Contour supérieur et inférieur délicat
        const lipAlpha = currentState === 'speaking' ? 0.68 + smoothEnergy * 0.26 : 0.34 + Math.abs(expr.smile) * 0.22;
        ctx.strokeStyle = `rgba(${palette.bright}, ${lipAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.9, drawSize * 0.0038);
        ctx.lineCap = 'round';

        // Lèvre supérieure
        ctx.beginPath();
        ctx.moveTo(mouthX - mouthW, mouthY - smileCurve * 0.55);
        ctx.quadraticCurveTo(mouthX, mouthY - openH * 0.58 + smileCurve * 0.18, mouthX + mouthW, mouthY - smileCurve * 0.55);
        ctx.stroke();

        // Lèvre inférieure
        ctx.strokeStyle = `rgba(${palette.gold}, ${(lipAlpha * 0.85).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(mouthX - mouthW, mouthY - smileCurve * 0.55);
        ctx.quadraticCurveTo(mouthX, mouthY + openH * 0.85 + smileCurve * 0.65, mouthX + mouthW, mouthY - smileCurve * 0.55);
        ctx.stroke();
        ctx.restore();

        // Voile coloré d'état
        ctx.save();
        const tintGrad = ctx.createRadialGradient(cx, cy, lensR * 0.18, cx, cy, lensR);
        tintGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
        tintGrad.addColorStop(
          0.72,
          `rgba(${palette.primary}, ${(currentState === 'speaking' ? 0.14 + smoothEnergy * 0.14 : 0.09).toFixed(3)})`,
        );
        tintGrad.addColorStop(1, `rgba(${palette.deep}, 0.72)`);
        ctx.fillStyle = tintGrad;
        ctx.fillRect(cx - lensR, cy - lensR, lensR * 2, lensR * 2);
        ctx.restore();

        // Faisceau d'analyse neuronal doux quand Astra réfléchit
        if (currentState === 'thinking' && !prefersReduced) {
          const scanY = cy + Math.sin(t * 2.6) * lensR * 0.85;
          const scanGrad = ctx.createLinearGradient(cx, scanY - 18, cx, scanY + 18);
          scanGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
          scanGrad.addColorStop(0.5, `rgba(${palette.gold}, 0.34)`);
          scanGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = scanGrad;
          ctx.fillRect(cx - lensR, scanY - 18, lensR * 2, 36);
        }
      }

      // 10. Maillage neural géodésique 3D
      const sphereR = lensR * (hasFace ? 0.94 : 0.82);
      const rotY = t * 0.52 + pointer.x * 0.42;
      const rotX = t * 0.22 + 0.34 + pointer.y * 0.28;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      const projected = nodes.map((pt) => {
        const x1 = pt.x * cosY - pt.z * sinY;
        const z1 = pt.x * sinY + pt.z * cosY;
        const y2 = pt.y * cosX - z1 * sinX;
        const z2 = pt.y * sinX + z1 * cosX;
        const persp = 1.9 / (2.55 - z2);
        return {
          x: cx + x1 * sphereR * persp,
          y: cy + y2 * sphereR * persp,
          z: z2,
          gold: pt.gold,
        };
      });

      const latticeScale = hasFace ? 0.32 : 1.0;
      ctx.lineWidth = hasFace ? 0.6 : 0.75;
      for (const [a, b] of edges) {
        const pa = projected[a];
        const pb = projected[b];
        const avgZ = (pa.z + pb.z) * 0.5;
        const edgeAlpha = Math.max(0.03, Math.min(0.62, 0.22 + avgZ * 0.34)) * latticeScale;
        const isGoldEdge = pa.gold && pb.gold;
        ctx.strokeStyle = isGoldEdge
          ? `rgba(${palette.gold}, ${(edgeAlpha * 1.15).toFixed(3)})`
          : `rgba(${palette.bright}, ${edgeAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }

      for (const p of projected) {
        if (p.z < (hasFace ? 0.05 : -0.3)) continue;
        const nodeAlpha = Math.min(0.95, 0.32 + p.z * 0.55) * (hasFace ? 0.55 : 1);
        const rNode = p.gold ? 1.85 : p.z > 0.5 ? 1.35 : 0.95;
        ctx.fillStyle = p.gold
          ? `rgba(${palette.gold}, ${nodeAlpha.toFixed(3)})`
          : `rgba(${palette.bright}, ${nodeAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rNode, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!hasFace) {
        const corePulse = 0.92 + Math.sin(t * 2.6) * 0.08 + smoothEnergy * 0.22;
        const innerCore = ctx.createRadialGradient(cx, cy, 0, cx, cy, lensR * 0.56 * corePulse);
        innerCore.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
        innerCore.addColorStop(0.22, `rgba(${palette.bright}, 0.62)`);
        innerCore.addColorStop(0.5, `rgba(${palette.primary}, 0.26)`);
        innerCore.addColorStop(0.78, `rgba(${palette.gold}, 0.08)`);
        innerCore.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = innerCore;
        ctx.beginPath();
        ctx.arc(cx, cy, lensR * 0.56 * corePulse, 0, Math.PI * 2);
        ctx.fill();
      }

      // Reflet spéculaire verre optique
      const specGrad = ctx.createLinearGradient(
        cx - lensR * 0.65,
        cy - lensR * 0.85,
        cx + lensR * 0.1,
        cy - lensR * 0.05,
      );
      specGrad.addColorStop(0, `rgba(255, 255, 255, ${hasFace ? '0.18' : '0.32'})`);
      specGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.05)');
      specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = specGrad;
      ctx.beginPath();
      ctx.ellipse(
        cx - lensR * 0.22,
        cy - lensR * 0.45,
        lensR * 0.52,
        lensR * 0.25,
        -0.42,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      ctx.restore();

      // 11. Lunette bicolore haute précision
      const bezelGrad = ctx.createLinearGradient(cx - lensR, cy - lensR, cx + lensR, cy + lensR);
      bezelGrad.addColorStop(0, `rgba(${palette.bright}, 0.85)`);
      bezelGrad.addColorStop(0.32, `rgba(${palette.primary}, 0.62)`);
      bezelGrad.addColorStop(0.68, `rgba(${palette.gold}, 0.74)`);
      bezelGrad.addColorStop(1, `rgba(${palette.secondary}, 0.5)`);
      ctx.strokeStyle = bezelGrad;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.arc(cx, cy, lensR, 0, Math.PI * 2);
      ctx.stroke();

      // Deux fins arcs de visée gyroscopiques inclinés
      const drawHairlineGyro = (
        tilt: number,
        rx: number,
        ry: number,
        color: string,
        alpha: number,
        phase: number,
      ) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.strokeStyle = `rgba(${color}, ${alpha})`;
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        const sx = Math.cos(phase) * rx;
        const sy = Math.sin(phase) * ry;
        ctx.fillStyle = `rgba(${palette.bright}, 0.95)`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      drawHairlineGyro(
        0.34 + pointer.x * 0.08,
        lensR * 1.22,
        lensR * 0.34,
        palette.bright,
        0.28,
        t * 1.45,
      );
      drawHairlineGyro(
        -0.52 - pointer.y * 0.08,
        lensR * 1.16,
        lensR * 0.27,
        palette.gold,
        0.26,
        -t * 1.15 + 1.9,
      );

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none h-full w-full"
      aria-label="Noyau optique holographique et visage expressif d’Astra"
    />
  );
}
