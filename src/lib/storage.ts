import {
  AdaWorkspaceData,
  ConversationMessage,
  ProjectDraft,
  ProjectRecord,
  InventoryItem,
} from '../types/ada';

const WORKSPACE_STORAGE_KEY = 'ada_atelier_workspace_v1';
const DRAFT_STORAGE_KEY = 'ada_atelier_project_draft_v1';
const CAMERA_DEVICE_KEY = 'ada_atelier_preferred_camera_v1';
const CONVERSATION_STORAGE_KEY = 'ada_atelier_conversation_v1';
const MAX_CONVERSATION_MESSAGES = 60;
const HUD_POSITIONS_KEY = 'ada_atelier_hud_positions_v1';

export type HudNodeId = 'fichiers' | 'idees' | 'brief' | 'plan' | 'etapes';
export type HudNodeOffset = { x: number; y: number };
export type HudNodeOffsets = Partial<Record<HudNodeId, HudNodeOffset>>;

export function loadHudOffsets(): HudNodeOffsets {
  try {
    const raw = localStorage.getItem(HUD_POSITIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const validIds: HudNodeId[] = ['fichiers', 'idees', 'brief', 'plan', 'etapes'];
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
    const speaker = msg.role === 'user' ? 'Utilisateur' : 'Ada';
    const line = timeLabel ? `- [${timeLabel}] ${speaker} : ${cleanText}` : `- ${speaker} : ${cleanText}`;
    if (totalChars + line.length > maxChars && lines.length > 0) break;
    lines.unshift(line);
    totalChars += line.length + 1;
  }

  if (lines.length === 0) return '';
  const omitted = messages.length - lines.length;
  const header =
    omitted > 0
      ? `Mémoire de conversation (${omitted} échange(s) plus ancien(s) résumé(s) hors fenêtre) — derniers échanges :`
      : 'Mémoire de conversation (échanges précédents à garder en contexte) :';
  return `${header}\n${lines.join('\n')}`;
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
    const keys = [WORKSPACE_STORAGE_KEY, DRAFT_STORAGE_KEY, CONVERSATION_STORAGE_KEY];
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
