import defaultAdaVisageUrl from '../assets/images/ada_neural_visage_1797792458260.jpg';
import type { AdaFacePalette, AdaFaceReference, AdaIdentitySettings } from '../types/ada';

export const BUILTIN_ADA_FACE_ID = 'builtin';
export const MBIGOU_ADA_FACE_ID = 'builtin-mbigou';
export const DEFAULT_ADA_VISAGE_URL = defaultAdaVisageUrl;
export const MBIGOU_ADA_FACE_URL = '/assets/aistudio/elle-m_me_d6e00f5b.jpeg';

const ADA_IDENTITY_STORAGE_KEY = 'ada_atelier_face_identity_v1';
const MAX_FACE_REFERENCES = 10;

export const DEFAULT_ADA_FACE_PALETTE: AdaFacePalette = {
  primary: '45, 212, 191',
  secondary: '14, 165, 233',
  gold: '242, 188, 92',
};

export const MBIGOU_ADA_FACE_PALETTE: AdaFacePalette = {
  primary: '126, 178, 152',
  secondary: '56, 192, 176',
  gold: '220, 186, 118',
};

export const MBIGOU_ADA_FACE_REFERENCE: AdaFaceReference = {
  id: MBIGOU_ADA_FACE_ID,
  label: 'Astra — Mbigou (Référence)',
  photoId: MBIGOU_ADA_FACE_ID,
  addedAt: '2026-12-20T11:00:00.000Z',
  palette: MBIGOU_ADA_FACE_PALETTE,
  description:
    'Sculpture de référence en pierre de Mbigou (stéatite vert-gris du Gabon) : coiffe tressée à lobes rayonnants, front bombé avec triple scarification verticale, regard serein en amande et traits horizontaux aux tempes.',
  traits: ['pierre de Mbigou', 'coiffe tressée', 'triple scarification', 'regard serein'],
  confidence: 100,
  crop: { x: 0.28, y: 0.05, w: 0.4, h: 0.3 },
};

export const BUILTIN_ADA_FACE_REFERENCE: AdaFaceReference = {
  id: BUILTIN_ADA_FACE_ID,
  label: 'Astra — Origine',
  photoId: BUILTIN_ADA_FACE_ID,
  addedAt: '2026-12-20T00:00:00.000Z',
  palette: DEFAULT_ADA_FACE_PALETTE,
  description:
    'Portrait holographique afrofuturiste d’Astra : couronne tressée en fibres lumineuses, maillage facial sarcelle vibranium et géométrie sacrée en or royal.',
  traits: ['tresses lumineuses', 'sarcelle vibranium', 'or royal', 'regard serein'],
  confidence: 100,
};

export const BUILTIN_FACE_REFERENCES: AdaFaceReference[] = [
  MBIGOU_ADA_FACE_REFERENCE,
  BUILTIN_ADA_FACE_REFERENCE,
];

export function isBuiltinFaceId(id: string): boolean {
  return id === BUILTIN_ADA_FACE_ID || id === MBIGOU_ADA_FACE_ID;
}

export function getBuiltinFaceUrl(id: string): string {
  return id === MBIGOU_ADA_FACE_ID ? MBIGOU_ADA_FACE_URL : DEFAULT_ADA_VISAGE_URL;
}

export const DEFAULT_ADA_IDENTITY: AdaIdentitySettings = {
  showFaceInCore: true,
  blendOpacity: 0.72,
  assimilateColors: true,
  activeFaceId: MBIGOU_ADA_FACE_ID,
  references: [],
};

function isValidRgbTriplet(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const parts = value.split(',').map((p) => Number(p.trim()));
  return (
    parts.length === 3 &&
    parts.every((n) => Number.isFinite(n) && n >= 0 && n <= 255)
  );
}

function normalizePalette(raw: unknown): AdaFacePalette {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_ADA_FACE_PALETTE };
  const obj = raw as Partial<AdaFacePalette>;
  return {
    primary: isValidRgbTriplet(obj.primary) ? obj.primary : DEFAULT_ADA_FACE_PALETTE.primary,
    secondary: isValidRgbTriplet(obj.secondary)
      ? obj.secondary
      : DEFAULT_ADA_FACE_PALETTE.secondary,
    gold: isValidRgbTriplet(obj.gold) ? obj.gold : DEFAULT_ADA_FACE_PALETTE.gold,
  };
}

export function loadAdaIdentity(): AdaIdentitySettings {
  try {
    const raw = localStorage.getItem(ADA_IDENTITY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ADA_IDENTITY };
    const parsed = JSON.parse(raw) as Partial<AdaIdentitySettings>;
    const refs: AdaFaceReference[] = Array.isArray(parsed.references)
      ? parsed.references
          .filter(
            (r): r is AdaFaceReference =>
              typeof r === 'object' &&
              r !== null &&
              typeof r.id === 'string' &&
              typeof r.photoId === 'string' &&
              typeof r.label === 'string' &&
              !isBuiltinFaceId(r.id),
          )
          .slice(0, MAX_FACE_REFERENCES)
          .map((r) => ({
            ...r,
            label: r.label.trim().slice(0, 60) || 'Portrait d’Astra',
            palette: normalizePalette(r.palette),
            traits: Array.isArray(r.traits)
              ? r.traits
                  .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
                  .slice(0, 6)
              : undefined,
            description:
              typeof r.description === 'string' ? r.description.trim().slice(0, 320) : undefined,
          }))
      : [];

    const requestedActive =
      typeof parsed.activeFaceId === 'string' ? parsed.activeFaceId : MBIGOU_ADA_FACE_ID;
    const validActive =
      isBuiltinFaceId(requestedActive) || refs.some((r) => r.id === requestedActive)
        ? requestedActive
        : MBIGOU_ADA_FACE_ID;

    const blendOpacity =
      typeof parsed.blendOpacity === 'number' && Number.isFinite(parsed.blendOpacity)
        ? Math.min(0.95, Math.max(0.25, parsed.blendOpacity))
        : DEFAULT_ADA_IDENTITY.blendOpacity;

    return {
      showFaceInCore: parsed.showFaceInCore !== false,
      blendOpacity,
      assimilateColors: parsed.assimilateColors !== false,
      activeFaceId: validActive,
      references: refs,
    };
  } catch {
    return { ...DEFAULT_ADA_IDENTITY };
  }
}

export function saveAdaIdentity(settings: AdaIdentitySettings): void {
  try {
    localStorage.setItem(
      ADA_IDENTITY_STORAGE_KEY,
      JSON.stringify({
        ...settings,
        references: settings.references.slice(0, MAX_FACE_REFERENCES),
      }),
    );
  } catch {
    // Stockage indisponible : ignorer silencieusement
  }
}

export function getActiveAdaFaceReference(settings: AdaIdentitySettings): AdaFaceReference {
  if (settings.activeFaceId === MBIGOU_ADA_FACE_ID) return MBIGOU_ADA_FACE_REFERENCE;
  if (settings.activeFaceId === BUILTIN_ADA_FACE_ID) return BUILTIN_ADA_FACE_REFERENCE;
  return (
    settings.references.find((r) => r.id === settings.activeFaceId) ?? MBIGOU_ADA_FACE_REFERENCE
  );
}

/**
 * Extrait une palette lumineuse (dominante froide/principale, secondaire, accent chaud)
 * à partir d'une image de visage afin que le noyau neuronal s'en imprègne visuellement.
 */
export function extractDominantPaletteFromDataUrl(dataUrl: string): Promise<AdaFacePalette> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve({ ...DEFAULT_ADA_FACE_PALETTE });
    img.onload = () => {
      try {
        const size = 48;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ ...DEFAULT_ADA_FACE_PALETTE });
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let coolR = 0, coolG = 0, coolB = 0, coolW = 0;
        let warmR = 0, warmG = 0, warmB = 0, warmW = 0;
        let midR = 0, midG = 0, midB = 0, midW = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (r + g + b) / 3;
          const sat = max > 0 ? (max - min) / max : 0;

          // Ignorer le noir profond et le blanc pur pour préserver les vraies teintes
          if (lum < 38 || lum > 242) continue;

          const weight = (0.35 + sat * 2.2) * (lum / 255);
          midR += r * weight;
          midG += g * weight;
          midB += b * weight;
          midW += weight;

          if (r >= b && r >= g * 0.88 && sat > 0.16) {
            warmR += r * weight;
            warmG += g * weight;
            warmB += b * weight;
            warmW += weight;
          } else if (g >= r * 0.85 || b >= r * 0.85) {
            coolR += r * weight;
            coolG += g * weight;
            coolB += b * weight;
            coolW += weight;
          }
        }

        const brighten = (r: number, g: number, b: number) => {
          const max = Math.max(r, g, b, 1);
          const boost = max < 185 ? 205 / max : 1;
          return `${Math.min(255, Math.round(r * boost))}, ${Math.min(
            255,
            Math.round(g * boost),
          )}, ${Math.min(255, Math.round(b * boost))}`;
        };

        const primary =
          coolW > 1
            ? brighten(coolR / coolW, coolG / coolW, coolB / coolW)
            : midW > 1
              ? brighten(midR / midW, midG / midW, midB / midW)
              : DEFAULT_ADA_FACE_PALETTE.primary;

        const gold =
          warmW > 1
            ? brighten(warmR / warmW, warmG / warmW, warmB / warmW)
            : DEFAULT_ADA_FACE_PALETTE.gold;

        const secondary =
          midW > 1
            ? brighten(
                (midR / midW) * 0.72 + (coolW > 1 ? (coolR / coolW) * 0.28 : 20),
                (midG / midW) * 0.72 + (coolW > 1 ? (coolG / coolW) * 0.28 : 120),
                (midB / midW) * 0.72 + (coolW > 1 ? (coolB / coolW) * 0.28 : 180),
              )
            : DEFAULT_ADA_FACE_PALETTE.secondary;

        resolve({ primary, secondary, gold });
      } catch {
        resolve({ ...DEFAULT_ADA_FACE_PALETTE });
      }
    };
    img.src = dataUrl;
  });
}

export function formatAdaFaceForPrompt(settings: AdaIdentitySettings): string {
  const active = getActiveAdaFaceReference(settings);
  const parts: string[] = [
    `Identité visuelle active d’Astra : « ${active.label} ».`,
  ];
  if (active.description) {
    parts.push(`Apparence assimilée : ${active.description}`);
  }
  if (active.traits && active.traits.length > 0) {
    parts.push(`Traits visuels : ${active.traits.join(', ')}.`);
  }
  if (settings.references.length > 0) {
    parts.push(
      `Bibliothèque visuelle personnelle : ${settings.references.length + 1} portrait(s) d’Astra enregistré(s) localement.`,
    );
  }
  parts.push(
    'Si l’utilisateur mentionne ton visage, ton apparence ou une image qu’il t’a confiée, tu peux y faire référence sobrement et avec naturel.',
  );
  return parts.join(' ');
}
