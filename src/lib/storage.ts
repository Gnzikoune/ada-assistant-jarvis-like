import {
  AdaWorkspaceData,
  AudioProcessingSettings,
  CivilityStyle,
  ConversationMessage,
  MemoryCategory,
  MemoryNote,
  ProjectDraft,
  ProjectRecord,
  InventoryItem,
  UserProfile,
} from '../types/ada';

const WORKSPACE_STORAGE_KEY = 'ada_atelier_workspace_v1';
const DRAFT_STORAGE_KEY = 'ada_atelier_project_draft_v1';
const CAMERA_DEVICE_KEY = 'ada_atelier_preferred_camera_v1';
const MIC_DEVICE_KEY = 'ada_atelier_preferred_mic_v1';
const AUDIO_SETTINGS_KEY = 'ada_atelier_audio_settings_v1';
const CONVERSATION_STORAGE_KEY = 'ada_atelier_conversation_v1';
const MEMORY_STORAGE_KEY = 'ada_atelier_memory_v1';
const USER_PROFILE_KEY = 'ada_atelier_user_profile_v1';
const MAX_CONVERSATION_MESSAGES = 60;
const MAX_MEMORY_NOTES = 80;
const HUD_POSITIONS_KEY = 'ada_atelier_hud_positions_v1';

export type HudNodeId = 'fichiers' | 'idees' | 'brief' | 'plan' | 'etapes' | 'terminal';
export type HudNodeOffset = { x: number; y: number };
export type HudNodeOffsets = Partial<Record<HudNodeId, HudNodeOffset>>;

export function loadHudOffsets(): HudNodeOffsets {
  try {
    const raw = localStorage.getItem(HUD_POSITIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const validIds: HudNodeId[] = ['fichiers', 'idees', 'brief', 'plan', 'etapes', 'terminal'];
    const out: HudNodeOffsets = {};
    for (const id of validIds) {
      const val = parsed[id];
      if (
        val &&
        typeof val === 'object' &&
        typeof (val as HudNodeOffset).x === 'number' &&
        typeof (val as HudNodeOffset).y === 'number' &&
        Number.isFinite((val as HudNodeOffset).x) &&
        Number.isFinite((val as HudNodeOffset).y)
      ) {
        out[id] = { x: (val as HudNodeOffset).x, y: (val as HudNodeOffset).y };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveHudOffsets(offsets: HudNodeOffsets): void {
  try {
    if (Object.keys(offsets).length === 0) {
      localStorage.removeItem(HUD_POSITIONS_KEY);
      return;
    }
    localStorage.setItem(HUD_POSITIONS_KEY, JSON.stringify(offsets));
  } catch {
    // Stockage indisponible : ignorer silencieusement
  }
}

export function clearHudOffsets(): void {
  try {
    localStorage.removeItem(HUD_POSITIONS_KEY);
  } catch {
    // Ignore
  }
}

export function loadPreferredCameraId(): string {
  try {
    return localStorage.getItem(CAMERA_DEVICE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function savePreferredCameraId(deviceId: string): void {
  try {
    if (deviceId) {
      localStorage.setItem(CAMERA_DEVICE_KEY, deviceId);
    } else {
      localStorage.removeItem(CAMERA_DEVICE_KEY);
    }
  } catch {
    // Stockage indisponible : ignorer silencieusement
  }
}

export function loadConversationHistory(): ConversationMessage[] {
  try {
    const raw = localStorage.getItem(CONVERSATION_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is ConversationMessage =>
          typeof m === 'object' &&
          m !== null &&
          ((m as ConversationMessage).role === 'user' || (m as ConversationMessage).role === 'ada') &&
          typeof (m as ConversationMessage).text === 'string' &&
          (m as ConversationMessage).text.trim().length > 0 &&
          typeof (m as ConversationMessage).timestamp === 'string',
      )
      .slice(-MAX_CONVERSATION_MESSAGES);
  } catch {
    return [];
  }
}

export function saveConversationHistory(messages: ConversationMessage[]): void {
  try {
    if (messages.length === 0) {
      localStorage.removeItem(CONVERSATION_STORAGE_KEY);
      return;
    }
    const trimmed = messages.slice(-MAX_CONVERSATION_MESSAGES);
    localStorage.setItem(CONVERSATION_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Stockage indisponible : ignorer silencieusement
  }
}

export function clearConversationHistory(): void {
  try {
    localStorage.removeItem(CONVERSATION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function formatConversationMemoryForPrompt(
  messages: ConversationMessage[],
  maxMessages = 28,
  maxChars = 4800,
): string {
  if (messages.length === 0) return '';
  const recent = messages.slice(-maxMessages);
  const lines: string[] = [];
  let totalChars = 0;

  // Parcourt de la fin vers le début pour garder en priorité les échanges les plus récents.
  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const msg = recent[i];
    const cleanText = msg.text.replace(/\s+/g, ' ').trim().slice(0, 420);
    if (!cleanText) continue;
    let timeLabel = '';
    try {
      timeLabel = new Intl.DateTimeFormat('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(msg.timestamp));
    } catch {
      timeLabel = '';
    }
    const speaker = msg.role === 'user' ? 'Utilisateur' : 'Astra';
    const line = timeLabel ? `- [${timeLabel}] ${speaker} : ${cleanText}` : `- ${speaker} : ${cleanText}`;
    if (totalChars + line.length > maxChars && lines.length > 0) break;
    lines.unshift(line);
    totalChars += line.length + 1;
  }

  if (lines.length === 0) return '';
  const omitted = messages.length - lines.length;
  const header =
    omitted > 0
      ? `Échanges récents transmis (seuls les ${lines.length} derniers messages sont inclus ; ${omitted} échange(s) plus ancien(s) conservé(s) localement mais non transmis) :`
      : 'Échanges récents transmis (historique local) :';
  return `${header}\n${lines.join('\n')}`;
}

export const MEMORY_CATEGORY_LABELS: Record<MemoryCategory, string> = {
  decision: 'Décision',
  preference: 'Préférence',
  contrainte: 'Contrainte',
  priorite: 'Priorité',
  rappel: 'À ne pas oublier',
};

const VALID_MEMORY_CATEGORIES: MemoryCategory[] = [
  'decision',
  'preference',
  'contrainte',
  'priorite',
  'rappel',
];

export function loadMemoryNotes(): MemoryNote[] {
  try {
    const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is MemoryNote =>
          typeof m === 'object' &&
          m !== null &&
          typeof (m as MemoryNote).id === 'string' &&
          typeof (m as MemoryNote).text === 'string' &&
          (m as MemoryNote).text.trim().length > 0 &&
          VALID_MEMORY_CATEGORIES.includes((m as MemoryNote).category),
      )
      .map((m) => ({
        ...m,
        active: m.active !== false,
      }))
      .slice(0, MAX_MEMORY_NOTES);
  } catch {
    return [];
  }
}

export function saveMemoryNotes(notes: MemoryNote[]): void {
  try {
    if (notes.length === 0) {
      localStorage.removeItem(MEMORY_STORAGE_KEY);
      return;
    }
    localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(notes.slice(0, MAX_MEMORY_NOTES)));
  } catch {
    // Stockage indisponible : ignorer silencieusement
  }
}

export function clearMemoryNotes(): void {
  try {
    localStorage.removeItem(MEMORY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function formatStructuredMemoryForPrompt(notes: MemoryNote[]): string {
  const active = notes.filter((n) => n.active && n.text.trim().length > 0);
  if (active.length === 0) return '';
  const lines = active.slice(0, 40).map((n) => {
    const label = MEMORY_CATEGORY_LABELS[n.category] || 'Note';
    return `- [${label}] ${n.text.replace(/\s+/g, ' ').trim().slice(0, 260)}`;
  });
  return `Mémoire structurée validée par l’utilisateur (${active.length} élément(s) actif(s)) :\n${lines.join('\n')}`;
}

export const CIVILITY_STYLE_LABELS: Record<
  CivilityStyle,
  { label: string; description: string }
> = {
  vouvoiement_majestueux: {
    label: 'Majordome distingué (vous)',
    description: 'Ton posé, élégant et réactif façon assistant personnel haut de gamme.',
  },
  vouvoiement_chaleureux: {
    label: 'Chaleureux & poli (vous)',
    description: 'Ton naturel, courtois et attentif avec des civilités variées.',
  },
  tutoiement_complice: {
    label: 'Complice & proactif (tu)',
    description: 'Ton proche et fluide tout en restant poli et professionnel.',
  },
};

export const DEFAULT_USER_PROFILE: UserProfile = {
  displayName: '',
  salutation: 'Monsieur',
  civilityStyle: 'vouvoiement_majestueux',
};

const VALID_CIVILITY_STYLES: CivilityStyle[] = [
  'vouvoiement_majestueux',
  'vouvoiement_chaleureux',
  'tutoiement_complice',
];

export function loadUserProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(USER_PROFILE_KEY);
    if (!raw) return { ...DEFAULT_USER_PROFILE };
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName.trim().slice(0, 60) : '',
      salutation:
        typeof parsed.salutation === 'string' ? parsed.salutation.trim().slice(0, 40) : 'Monsieur',
      civilityStyle: VALID_CIVILITY_STYLES.includes(parsed.civilityStyle as CivilityStyle)
        ? (parsed.civilityStyle as CivilityStyle)
        : 'vouvoiement_majestueux',
    };
  } catch {
    return { ...DEFAULT_USER_PROFILE };
  }
}

export function saveUserProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(
      USER_PROFILE_KEY,
      JSON.stringify({
        displayName: profile.displayName.trim().slice(0, 60),
        salutation: profile.salutation.trim().slice(0, 40),
        civilityStyle: profile.civilityStyle,
      }),
    );
  } catch {
    // Stockage indisponible : ignorer silencieusement
  }
}

export function getFrenchGreeting(profile: UserProfile, now = new Date()): string {
  const hour = now.getHours();
  const base =
    hour >= 5 && hour < 12
      ? 'Bonjour'
      : hour >= 12 && hour < 18
        ? 'Bon après-midi'
        : 'Bonsoir';
  const name = profile.displayName.trim();
  const sal = profile.salutation.trim();
  if (sal && sal.toLowerCase() !== 'aucune' && sal.toLowerCase() !== 'prénom seul') {
    return name ? `${base}, ${sal} ${name}` : `${base}, ${sal}`;
  }
  return name ? `${base}, ${name}` : base;
}

export function formatUserProfileForPrompt(profile: UserProfile, now = new Date()): string {
  const timeStr = (() => {
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      }).format(now);
    } catch {
      return now.toISOString();
    }
  })();
  const hour = now.getHours();
  const moment =
    hour >= 5 && hour < 12
      ? 'matin'
      : hour >= 12 && hour < 18
        ? 'après-midi'
        : hour >= 18 && hour < 22
          ? 'soirée'
          : 'nuit';
  const name = profile.displayName.trim();
  const sal = profile.salutation.trim();
  const styleNote =
    profile.civilityStyle === 'vouvoiement_majestueux'
      ? 'Vouvoiement élégant, raffiné et réactif (façon majordome personnel / J.A.R.V.I.S. : « Tout de suite », « Bien entendu », « À votre service », « Considérez que c’est fait », « Permettez-moi »).'
      : profile.civilityStyle === 'vouvoiement_chaleureux'
        ? 'Vouvoiement chaleureux, naturel et poli (« Avec plaisir », « Très bien », « Je m’en occupe tout de suite », « Excellente initiative »).'
        : 'Tutoiement complice, respectueux et attentif (« Avec plaisir », « C’est parti », « Bien noté », « Je m’en occupe »).';

  const identityLine = name
    ? `Tu connais personnellement ton interlocuteur : il s’appelle ${name}${sal && sal.toLowerCase() !== 'aucune' ? ` et préfère que tu l’appelles « ${sal} » ou « ${sal} ${name} »` : ''}. Reconnais-le naturellement sans réciter sa fiche.`
    : `L’utilisateur n’a pas encore indiqué son prénom${sal && sal.toLowerCase() !== 'aucune' ? ` (formule provisoire : « ${sal} »)` : ''}. Si l’occasion s’y prête au début de la discussion, demande-lui poliment comment il souhaite que tu l’appelles ; dès qu’il te le dit, appelle immédiatement l’outil mettre_a_jour_profil.`;

  return [
    `Date et heure locales : ${timeStr} (${moment}).`,
    identityLine,
    `Registre et civilités : ${styleNote}`,
  ].join('\n');
}

export function loadPreferredMicId(): string {
  try {
    return localStorage.getItem(MIC_DEVICE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function savePreferredMicId(deviceId: string): void {
  try {
    if (deviceId) {
      localStorage.setItem(MIC_DEVICE_KEY, deviceId);
    } else {
      localStorage.removeItem(MIC_DEVICE_KEY);
    }
  } catch {
    // Ignore
  }
}

export const DEFAULT_AUDIO_SETTINGS: AudioProcessingSettings = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export function loadAudioSettings(): AudioProcessingSettings {
  try {
    const raw = localStorage.getItem(AUDIO_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AudioProcessingSettings>;
    return {
      echoCancellation: parsed.echoCancellation !== false,
      noiseSuppression: parsed.noiseSuppression !== false,
      autoGainControl: parsed.autoGainControl !== false,
    };
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

export function saveAudioSettings(settings: AudioProcessingSettings): void {
  try {
    localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyWorkspace(): AdaWorkspaceData {
  return {
    schemaVersion: 1,
    projects: [],
    inventory: [],
    shoppingState: {},
    customCategories: [],
  };
}

export function loadWorkspace(): AdaWorkspaceData {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) {
      return createEmptyWorkspace();
    }
    const parsed = JSON.parse(raw) as Partial<AdaWorkspaceData>;
    return {
      schemaVersion: 1,
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      inventory: Array.isArray(parsed.inventory) ? parsed.inventory : [],
      shoppingState:
        parsed.shoppingState && typeof parsed.shoppingState === 'object'
          ? parsed.shoppingState
          : {},
      customCategories: Array.isArray(parsed.customCategories)
        ? parsed.customCategories
        : [],
    };
  } catch {
    return createEmptyWorkspace();
  }
}

export function saveWorkspace(data: AdaWorkspaceData): boolean {
  try {
    const payload: AdaWorkspaceData = {
      ...data,
      schemaVersion: 1,
    };
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch (err) {
    console.warn('Impossible de sauvegarder localement:', err);
    return false;
  }
}

export function clearWorkspaceStorage(): void {
  try {
    localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    localStorage.removeItem(CONVERSATION_STORAGE_KEY);
    localStorage.removeItem(MEMORY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function loadProjectDraft(): ProjectDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ProjectDraft;
    if (!parsed || typeof parsed.idea !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveProjectDraft(draft: ProjectDraft | null): void {
  try {
    if (!draft) {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
      return;
    }
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore
  }
}

export function estimateLocalStorageBytes(): number {
  try {
    let total = 0;
    const keys = [
      WORKSPACE_STORAGE_KEY,
      DRAFT_STORAGE_KEY,
      CONVERSATION_STORAGE_KEY,
      MEMORY_STORAGE_KEY,
      USER_PROFILE_KEY,
    ];
    for (const key of keys) {
      const val = localStorage.getItem(key);
      if (val) {
        total += val.length * 2; // UTF-16 approximation
      }
    }
    return total;
  } catch {
    return 0;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} Mo`;
}

export function formatDateFr(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

export function formatDateTimeFr(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

export function validateImportedWorkspace(raw: unknown): AdaWorkspaceData {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Le fichier JSON ne contient pas un objet de sauvegarde valide.');
  }
  const obj = raw as Partial<AdaWorkspaceData>;
  if (!Array.isArray(obj.projects) || !Array.isArray(obj.inventory)) {
    throw new Error(
      'Structure invalide : les listes « projects » et « inventory » sont requises.',
    );
  }
  const cleanProjects: ProjectRecord[] = obj.projects.filter(
    (p): p is ProjectRecord =>
      typeof p === 'object' && p !== null && typeof p.id === 'string' && typeof p.title === 'string',
  );
  const cleanInventory: InventoryItem[] = obj.inventory.filter(
    (i): i is InventoryItem =>
      typeof i === 'object' && i !== null && typeof i.id === 'string' && typeof i.name === 'string',
  );
  return {
    schemaVersion: 1,
    projects: cleanProjects,
    inventory: cleanInventory,
    shoppingState:
      obj.shoppingState && typeof obj.shoppingState === 'object' ? obj.shoppingState : {},
    customCategories: Array.isArray(obj.customCategories) ? obj.customCategories : [],
  };
}
