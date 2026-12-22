import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  Keyboard,
  Lightbulb,
  Loader2,
  LogOut,
  Mic,
  MicOff,
  PhoneOff,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  DEFAULT_CATEGORIES,
  type AdaWorkspaceData,
  type ClarificationQuestion,
  type ComparisonRow,
  type ConversationMessage,
  type InventoryItem,
  type MemoryCategory,
  type MemoryNote,
  type ProjectIdea,
  type ProjectRecord,
  type ProjectVersionSnapshot,
  type AdaEmotion,
  type AdaFaceReference,
  type AdaIdentitySettings,
  type UserProfile,
  type CivilityStyle,
} from './types/ada';
import {
  apiAssimilateAdaFace,
  apiClarifyProject,
  apiGenerateProjectPlan,
  apiGetAuthStatus,
  apiLogout,
  apiReviseProjectPlan,
  ClientApiError,
  setOnUnauthorizedHandler,
  type QuotaStatus,
} from './lib/api';
import {
  extractDominantPaletteFromDataUrl,
  formatAdaFaceForPrompt,
  getActiveAdaFaceReference,
  getBuiltinFaceUrl,
  isBuiltinFaceId,
  loadAdaIdentity,
  MBIGOU_ADA_FACE_ID,
  MBIGOU_ADA_FACE_URL,
  saveAdaIdentity,
} from './lib/adaFace';
import { useAdaLive, type AdaLiveToolCall } from './lib/useAdaLive';
import {
  buildComparisonRows,
  projectToMarkdown,
  slugifyFilename,
  triggerFileDownload,
} from './lib/matching';
import {
  buildBackupZipBlob,
  restoreBackupFile,
  triggerBlobDownload,
} from './lib/backup';
import {
  clearConversationHistory,
  clearHudOffsets,
  clearMemoryNotes,
  clearWorkspaceStorage,
  createEmptyWorkspace,
  createId,
  formatConversationMemoryForPrompt,
  formatStructuredMemoryForPrompt,
  formatUserProfileForPrompt,
  getFrenchGreeting,
  loadConversationHistory,
  loadHudOffsets,
  loadMemoryNotes,
  loadProjectDraft,
  loadUserProfile,
  loadWorkspace,
  saveConversationHistory,
  saveHudOffsets,
  saveMemoryNotes,
  saveProjectDraft,
  saveUserProfile,
  saveWorkspace,
  type HudNodeId,
  type HudNodeOffsets,
} from './lib/storage';
import {
  clearAllPhotos,
  compressImageToDataUrl,
  deletePhoto,
  getPhoto,
  savePhoto,
} from './lib/photoDb';
import { HexBackground } from './components/HexBackground';
import { AuthGate } from './components/AuthGate';
import { HudTerminal, type HudLogEntry, type HudLogTone } from './components/HudTerminal';
import { HolographicSphere, type HologramState } from './components/HolographicSphere';
import { HudPanel } from './components/HudPanel';
import { SpatialConnectors } from './components/SpatialConnectors';
import { LiveCameraPreview } from './components/LiveCameraPreview';
import {
  FilesOverlay,
  IdeasOverlay,
  InventoryOverlay,
  PlanOverlay,
  PartsOverlay,
  SettingsOverlay,
} from './components/HudOverlayViews';
import {
  AdaValidationPopup,
  type PendingValidation,
  type ValidationConfirmPayload,
} from './components/AdaValidationPopup';
import { PhotoScanModal } from './components/PhotoScanModal';
import { Toast, type ToastMessage } from './components/Toast';

type TimelineNode = 'apercu' | 'plan' | 'pieces' | 'fichiers' | 'idees';
type OverlayMode = 'none' | 'plan' | 'pieces' | 'fichiers' | 'idees' | 'inventaire' | 'parametres';

const TIMELINE_NODES: Array<{ id: TimelineNode; label: string }> = [
  { id: 'apercu', label: 'Aperçu' },
  { id: 'plan', label: 'Plan' },
  { id: 'pieces', label: 'Pièces' },
  { id: 'fichiers', label: 'Fichiers' },
  { id: 'idees', label: 'Idées' },
];

export default function App() {
  const [workspace, setWorkspace] = useState<AdaWorkspaceData>(() => loadWorkspace());
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => {
    const initial = loadWorkspace();
    return initial.projects[0]?.id ?? null;
  });
  const [overlay, setOverlay] = useState<OverlayMode>('none');
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [showScanModal, setShowScanModal] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Mode texte discret en repli (la voix en direct est le mode principal)
  const [typingMode, setTypingMode] = useState(false);
  const [command, setCommand] = useState('');
  const [aiStage, setAiStage] = useState<'idle' | 'clarifying' | 'generating'>('idle');
  const [pendingIdea, setPendingIdea] = useState('');
  const [clarifyReason, setClarifyReason] = useState('');
  const [questions, setQuestions] = useState<ClarificationQuestion[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] = useState<'clarify' | 'plan' | null>(null);
  const [pendingValidation, setPendingValidation] = useState<PendingValidation | null>(null);
  const [authState, setAuthState] = useState<'checking' | 'setup' | 'login' | 'authenticated'>('checking');
  const [authEnvManaged, setAuthEnvManaged] = useState(false);
  const [authCheckError, setAuthCheckError] = useState<string | null>(null);
  const [quota, setQuota] = useState<QuotaStatus | null>(null);
  const [conversation, setConversation] = useState<ConversationMessage[]>(() => loadConversationHistory());
  const conversationRef = useRef<ConversationMessage[]>(conversation);
  const [memoryNotes, setMemoryNotes] = useState<MemoryNote[]>(() => loadMemoryNotes());
  const memoryNotesRef = useRef<MemoryNote[]>(memoryNotes);
  const [userProfile, setUserProfile] = useState<UserProfile>(() => loadUserProfile());
  const userProfileRef = useRef<UserProfile>(userProfile);
  const [adaIdentity, setAdaIdentity] = useState<AdaIdentitySettings>(() => loadAdaIdentity());
  const adaIdentityRef = useRef<AdaIdentitySettings>(adaIdentity);
  const [activeFaceUrl, setActiveFaceUrl] = useState<string>(MBIGOU_ADA_FACE_URL);
  const [astraEmotion, setAstraEmotion] = useState<AdaEmotion>('neutre');
  const emotionResetTimerRef = useRef<number | null>(null);
  const [hudLogs, setHudLogs] = useState<HudLogEntry[]>([]);
  const lastLoggedLiveStatusRef = useRef<string>('');
  const [hudOffsets, setHudOffsets] = useState<HudNodeOffsets>(() => loadHudOffsets());
  const [draggingNodeId, setDraggingNodeId] = useState<HudNodeId | null>(null);
  const hudOffsetsRef = useRef<HudNodeOffsets>(hudOffsets);
  const draggingCleanupRef = useRef<(() => void) | null>(null);

  const pushHudLog = useCallback((tag: string, message: string, tone: HudLogTone = 'info') => {
    const clean = message.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const now = new Date().toISOString();
    setHudLogs((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.tag === tag && last.message === clean) return prev;
      return [
        ...prev,
        { id: createId('log'), timestamp: now, tag: tag.toUpperCase().slice(0, 10), message: clean, tone },
      ].slice(-24);
    });
  }, []);

  useEffect(() => {
    conversationRef.current = conversation;
    saveConversationHistory(conversation);
  }, [conversation]);

  useEffect(() => {
    memoryNotesRef.current = memoryNotes;
    saveMemoryNotes(memoryNotes);
  }, [memoryNotes]);

  useEffect(() => {
    userProfileRef.current = userProfile;
    saveUserProfile(userProfile);
  }, [userProfile]);

  useEffect(() => {
    adaIdentityRef.current = adaIdentity;
    saveAdaIdentity(adaIdentity);
  }, [adaIdentity]);

  useEffect(() => {
    let cancelled = false;
    const activeRef = getActiveAdaFaceReference(adaIdentity);
    if (isBuiltinFaceId(activeRef.id)) {
      setActiveFaceUrl(getBuiltinFaceUrl(activeRef.id));
      return;
    }
    void getPhoto(activeRef.photoId).then((url) => {
      if (cancelled) return;
      setActiveFaceUrl(url ?? MBIGOU_ADA_FACE_URL);
    });
    return () => {
      cancelled = true;
    };
  }, [adaIdentity.activeFaceId, adaIdentity.references]);

  const handleUpdateAdaIdentity = useCallback((patch: Partial<AdaIdentitySettings>) => {
    setAdaIdentity((prev) => {
      const next: AdaIdentitySettings = { ...prev, ...patch };
      adaIdentityRef.current = next;
      return next;
    });
  }, []);

  const handleUpdateUserProfile = useCallback((patch: Partial<UserProfile>) => {
    setUserProfile((prev) => {
      const next: UserProfile = {
        displayName:
          typeof patch.displayName === 'string'
            ? patch.displayName.slice(0, 60)
            : prev.displayName,
        salutation:
          typeof patch.salutation === 'string'
            ? patch.salutation.slice(0, 40)
            : prev.salutation,
        civilityStyle: patch.civilityStyle ?? prev.civilityStyle,
      };
      userProfileRef.current = next;
      return next;
    });
  }, []);

  const checkAuthStatus = useCallback(async () => {
    setAuthCheckError(null);
    setAuthState('checking');
    try {
      const status = await apiGetAuthStatus();
      setAuthEnvManaged(Boolean(status.envManaged));
      if (status.quota) setQuota(status.quota);
      setAuthState(status.needsSetup ? 'setup' : 'login');
    } catch (err) {
      setAuthCheckError(
        err instanceof ClientApiError
          ? err.message
          : 'Impossible de joindre le serveur Astra pour le moment.',
      );
    }
  }, []);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  const handleAddMemoryNote = useCallback((category: MemoryCategory, text: string) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length < 2) return;
    const now = new Date().toISOString();
    const note: MemoryNote = {
      id: createId('mem'),
      category,
      text: clean.slice(0, 320),
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    setMemoryNotes((prev) => {
      const next = [note, ...prev].slice(0, 80);
      memoryNotesRef.current = next;
      return next;
    });
  }, []);

  const handleUpdateMemoryNote = useCallback(
    (id: string, patch: Partial<Pick<MemoryNote, 'text' | 'category' | 'active'>>) => {
      const now = new Date().toISOString();
      setMemoryNotes((prev) => {
        const next = prev.map((n) =>
          n.id === id
            ? {
                ...n,
                ...patch,
                text: typeof patch.text === 'string' ? patch.text.slice(0, 320) : n.text,
                updatedAt: now,
              }
            : n,
        );
        memoryNotesRef.current = next;
        return next;
      });
    },
    [],
  );

  const handleDeleteMemoryNote = useCallback((id: string) => {
    setMemoryNotes((prev) => {
      const next = prev.filter((n) => n.id !== id);
      memoryNotesRef.current = next;
      return next;
    });
  }, []);

  const appendConversationMessage = useCallback((role: 'user' | 'ada', text: string) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const now = new Date().toISOString();
    setConversation((prev) => {
      const last = prev[prev.length - 1];
      if (
        last &&
        last.role === role &&
        last.text === clean &&
        Math.abs(new Date(now).getTime() - new Date(last.timestamp).getTime()) < 2500
      ) {
        return prev;
      }
      const next = [...prev, { id: createId('msg'), role, text: clean, timestamp: now }].slice(-60);
      conversationRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    hudOffsetsRef.current = hudOffsets;
  }, [hudOffsets]);

  useEffect(() => {
    return () => {
      draggingCleanupRef.current?.();
    };
  }, []);

  const hasCustomLayout = useMemo(
    () => Object.values(hudOffsets).some((o) => o && (Math.abs(o.x) > 1 || Math.abs(o.y) > 1)),
    [hudOffsets],
  );

  const getNodeStyle = useCallback(
    (id: HudNodeId): React.CSSProperties => {
      const off = hudOffsets[id] ?? { x: 0, y: 0 };
      const isDragged = draggingNodeId === id;
      return {
        ['--hud-x' as string]: `${off.x}px`,
        ['--hud-y' as string]: `${off.y}px`,
        zIndex: isDragged ? (id === 'terminal' ? 45 : 32) : undefined,
        transition: isDragged ? 'none' : 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)',
      };
    },
    [hudOffsets, draggingNodeId],
  );

  const startHudDrag = useCallback((id: HudNodeId, event: ReactPointerEvent<HTMLDivElement>) => {
    if (typeof window === 'undefined') return;
    if (id !== 'terminal' && window.innerWidth < 1024) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;

    const el = document.querySelector<HTMLElement>(`[data-hud-node="${id}"]`);
    if (!el) return;

    event.preventDefault();
    draggingCleanupRef.current?.();

    const startPointerX = event.clientX;
    const startPointerY = event.clientY;
    const startOff = hudOffsetsRef.current[id] ?? { x: 0, y: 0 };
    const startRect = el.getBoundingClientRect();

    // Limites calculées pour garder chaque carte entièrement visible à l'écran
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const sideMargin = id === 'terminal' ? 10 : 16;
    const topMargin = id === 'terminal' ? 12 : 108;
    const bottomMargin = id === 'terminal' ? 16 : 88;
    const minX = startOff.x + (sideMargin - startRect.left);
    const maxX = startOff.x + (vw - sideMargin - startRect.right);
    const minY = startOff.y + (topMargin - startRect.top);
    const maxY = startOff.y + (vh - bottomMargin - startRect.bottom);

    let liveX = startOff.x;
    let liveY = startOff.y;
    let moved = false;

    setDraggingNodeId(id);
    window.dispatchEvent(new CustomEvent('ada-hud-drag', { detail: { id } }));

    const handleMove = (e: PointerEvent) => {
      const dx = e.clientX - startPointerX;
      const dy = e.clientY - startPointerY;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      liveX = Math.max(minX, Math.min(maxX, startOff.x + dx));
      liveY = Math.max(minY, Math.min(maxY, startOff.y + dy));
      el.style.setProperty('--hud-x', `${liveX}px`);
      el.style.setProperty('--hud-y', `${liveY}px`);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
      draggingCleanupRef.current = null;
    };

    const handleEnd = () => {
      cleanup();
      setDraggingNodeId(null);
      window.dispatchEvent(new CustomEvent('ada-hud-drag', { detail: { id: null } }));
      if (moved) {
        const next: HudNodeOffsets = {
          ...hudOffsetsRef.current,
          [id]: { x: Math.round(liveX), y: Math.round(liveY) },
        };
        hudOffsetsRef.current = next;
        setHudOffsets(next);
        saveHudOffsets(next);
      }
    };

    draggingCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);
  }, []);

  useEffect(() => {
    saveWorkspace(workspace);
  }, [workspace]);

  useEffect(() => {
    const draft = loadProjectDraft();
    if (draft?.idea && workspace.projects.length === 0) {
      setCommand(draft.idea);
      if (draft.step === 'clarify' && draft.clarifications.length > 0) {
        setPendingIdea(draft.idea);
        setQuestions(draft.clarifications);
        setAiStage('clarifying');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showToast = useCallback(
    (
      text: string,
      options?: { tone?: ToastMessage['tone']; onUndo?: () => void; undoLabel?: string },
    ) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      setToast({
        id: createId('toast'),
        text,
        tone: options?.tone ?? 'success',
        onUndo: options?.onUndo,
        undoLabel: options?.undoLabel,
      });
      toastTimerRef.current = window.setTimeout(
        () => setToast(null),
        options?.onUndo ? 6500 : 3500,
      );
    },
    [],
  );

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const handleAssimilateAdaFace = useCallback(
    async (file: File): Promise<{ ok: boolean; message: string }> => {
      pushHudLog('NEURAL', `Lecture du portrait « ${file.name} »…`, 'active');
      const { dataUrl, mimeType } = await compressImageToDataUrl(file, 768, 0.88);
      const [palette, analysis] = await Promise.all([
        extractDominantPaletteFromDataUrl(dataUrl),
        apiAssimilateAdaFace(dataUrl, mimeType),
      ]);

      if (!analysis.containsFace) {
        pushHudLog('NEURAL', 'Aucun visage clairement détecté sur cette image', 'warn');
        return {
          ok: false,
          message:
            analysis.description ||
            'Aucun visage clairement identifiable sur cette image. Choisissez un portrait plus net.',
        };
      }

      const id = createId('face');
      const photoId = `adaface_${id}`;
      await savePhoto(photoId, dataUrl);

      const newRef: AdaFaceReference = {
        id,
        label: analysis.label || file.name.replace(/\.[^.]+$/, '').slice(0, 48),
        photoId,
        addedAt: new Date().toISOString(),
        palette,
        description: analysis.description,
        traits: analysis.traits,
        confidence: analysis.confidence,
      };

      setAdaIdentity((prev) => {
        const next: AdaIdentitySettings = {
          ...prev,
          activeFaceId: id,
          showFaceInCore: true,
          references: [newRef, ...prev.references].slice(0, 10),
        };
        adaIdentityRef.current = next;
        return next;
      });
      lastSentContextRef.current = '';
      pushHudLog('NEURAL', `Visage assimilé : « ${newRef.label} » (${analysis.confidence}%)`, 'ok');
      showToast(`Nouveau visage assimilé : « ${newRef.label} ».`);
      return {
        ok: true,
        message: `Visage reconnu (${analysis.confidence}%) et intégré au noyau : « ${newRef.label} ». ${analysis.description}`,
      };
    },
    [pushHudLog, showToast],
  );

  const handleDeleteAdaFace = useCallback(
    (id: string) => {
      if (isBuiltinFaceId(id)) return;
      const target = adaIdentityRef.current.references.find((r) => r.id === id);
      if (target) void deletePhoto(target.photoId);
      setAdaIdentity((prev) => {
        const remaining = prev.references.filter((r) => r.id !== id);
        const next: AdaIdentitySettings = {
          ...prev,
          references: remaining,
          activeFaceId: prev.activeFaceId === id ? MBIGOU_ADA_FACE_ID : prev.activeFaceId,
        };
        adaIdentityRef.current = next;
        return next;
      });
      pushHudLog('NEURAL', 'Portrait retiré de la bibliothèque visuelle', 'info');
      showToast('Portrait retiré.', { tone: 'info' });
    },
    [pushHudLog, showToast],
  );

  const resetSingleHudNode = useCallback(
    (id: HudNodeId) => {
      const next: HudNodeOffsets = { ...hudOffsetsRef.current };
      delete next[id];
      hudOffsetsRef.current = next;
      setHudOffsets(next);
      saveHudOffsets(next);
      window.dispatchEvent(new Event('ada-hud-moved'));
      showToast('Carte replacée à sa position d’origine.', { tone: 'info' });
    },
    [showToast],
  );

  const resetAllHudNodes = useCallback(() => {
    hudOffsetsRef.current = {};
    setHudOffsets({});
    clearHudOffsets();
    window.dispatchEvent(new Event('ada-hud-moved'));
    showToast('Disposition des cartes réinitialisée.', { tone: 'info' });
  }, [showToast]);

  const commitWithUndo = (
    updater: (prev: AdaWorkspaceData) => AdaWorkspaceData,
    message: string,
  ) => {
    const snapshot = workspace;
    setWorkspace(updater);
    showToast(message, {
      tone: 'success',
      onUndo: () => setWorkspace(snapshot),
    });
  };

  const activeProject = useMemo(() => {
    if (workspace.projects.length === 0) return null;
    return workspace.projects.find((p) => p.id === activeProjectId) ?? workspace.projects[0];
  }, [workspace.projects, activeProjectId]);

  const allCategories = useMemo(() => {
    const set = new Set<string>([...DEFAULT_CATEGORIES, ...workspace.customCategories]);
    for (const item of workspace.inventory) {
      if (item.category?.trim()) set.add(item.category.trim());
    }
    return Array.from(set);
  }, [workspace.customCategories, workspace.inventory]);

  const nextTask = useMemo(() => {
    if (!activeProject) return null;
    for (const phase of activeProject.phases) {
      const pending = phase.tasks.find((t) => !t.done);
      if (pending) return { phaseId: phase.id, task: pending, phaseTitle: phase.title };
    }
    return null;
  }, [activeProject]);

  const projectProgress = useMemo(() => {
    if (!activeProject) return { done: 0, total: 0, pct: 0 };
    const total = activeProject.phases.reduce((s, p) => s + p.tasks.length, 0);
    const done = activeProject.phases.reduce(
      (s, p) => s + p.tasks.filter((t) => t.done).length,
      0,
    );
    return { done, total, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
  }, [activeProject]);

  const stockSummary = useMemo(() => {
    if (!activeProject) return { ok: 0, low: 0, missing: 0 };
    const rows = buildComparisonRows(
      activeProject,
      workspace.inventory,
      workspace.shoppingState,
    );
    return {
      ok: rows.filter((r) => r.status === 'available').length,
      low: rows.filter((r) => r.status === 'insufficient').length,
      missing: rows.filter((r) => r.status === 'missing').length,
    };
  }, [activeProject, workspace.inventory, workspace.shoppingState]);

  const activeNode: TimelineNode =
    overlay === 'plan' ||
    overlay === 'pieces' ||
    overlay === 'fichiers' ||
    overlay === 'idees'
      ? overlay
      : 'apercu';

  const workspaceRef = useRef(workspace);
  const activeProjectRef = useRef(activeProject);
  const nextTaskRef = useRef(nextTask);
  const stockSummaryRef = useRef(stockSummary);
  const lastSentContextRef = useRef('');

  useEffect(() => {
    workspaceRef.current = workspace;
  }, [workspace]);

  useEffect(() => {
    activeProjectRef.current = activeProject;
  }, [activeProject]);

  useEffect(() => {
    nextTaskRef.current = nextTask;
  }, [nextTask]);

  useEffect(() => {
    stockSummaryRef.current = stockSummary;
  }, [stockSummary]);

  const buildContextSummary = useCallback(() => {
    const proj = activeProjectRef.current;
    const ws = workspaceRef.current;
    const stock = stockSummaryRef.current;
    const invSample = ws.inventory
      .slice(0, 12)
      .map((item) => `${item.name} (${item.quantity})`)
      .join(', ');
    const profileBlock = formatUserProfileForPrompt(userProfileRef.current);
    const faceBlock = formatAdaFaceForPrompt(adaIdentityRef.current);
    const structuredMemoryBlock = formatStructuredMemoryForPrompt(memoryNotesRef.current);
    const memoryBlock = formatConversationMemoryForPrompt(conversationRef.current);

    if (!proj) {
      return [
        profileBlock,
        faceBlock,
        `Aucun projet actif. ${ws.projects.length} projet(s) enregistré(s). Inventaire local : ${ws.inventory.length} référence(s)${invSample ? ` (${invSample})` : ''}.`,
        structuredMemoryBlock,
        memoryBlock,
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    const phases = proj.phases
      .map((ph, idx) => `Phase ${idx + 1}: ${ph.title}`)
      .join(' | ');
    const pendingTask = nextTaskRef.current?.task.text ?? 'Toutes les étapes sont terminées';
    const ideas = (proj.ideas ?? []).slice(0, 5).map((i) => i.title).join(', ');

    return [
      profileBlock,
      faceBlock,
      `Projet actif : « ${proj.title} » (version v${proj.currentVersion}).`,
      proj.summary ? `Résumé : ${proj.summary}` : '',
      `Phases : ${phases || 'aucune'}.`,
      `Prochaine tâche : ${pendingTask}.`,
      `Nomenclature : ${proj.parts.length} pièce(s) — Stock : ${stock.ok} disponible(s), ${stock.low} insuffisante(s), ${stock.missing} manquante(s).`,
      ideas ? `Idées notées : ${ideas}.` : '',
      `Inventaire global : ${ws.inventory.length} référence(s)${invSample ? ` (${invSample})` : ''}.`,
      pendingValidationRef.current
        ? `VALIDATION EN ATTENTE À L’ÉCRAN (${pendingValidationRef.current.kind}) : l’utilisateur peut confirmer en disant « oui » / « valide » ou annuler en disant « non » / « annule » (utilise l’outil repondre_validation).`
        : '',
      structuredMemoryBlock,
      memoryBlock,
    ]
      .filter(Boolean)
      .join('\n');
  }, []);

  const generateNewProjectRef = useRef<
    ((ideaText: string, qa: ClarificationQuestion[]) => Promise<ProjectRecord | null>) | null
  >(null);
  const toggleVideoRef = useRef<((force?: boolean) => Promise<boolean>) | null>(null);
  const requestGracefulStopRef = useRef<((fromVoice?: boolean) => void) | null>(null);
  const pendingValidationRef = useRef<PendingValidation | null>(null);
  const executeValidationRef = useRef<((payload: ValidationConfirmPayload) => Promise<void>) | null>(null);
  const autoStartedRef = useRef(false);

  useEffect(() => {
    pendingValidationRef.current = pendingValidation;
  }, [pendingValidation]);

  const handleLiveToolCall = useCallback(
    async (call: AdaLiveToolCall): Promise<Record<string, unknown>> => {
      const proj = activeProjectRef.current;
      const toolHudLabels: Record<string, string> = {
        ouvrir_panneau: `Ouverture du panneau « ${String(call.args.panneau ?? '')} »`,
        scanner_inventaire: 'Ouverture du scanner photo d’inventaire',
        creer_projet: 'Préparation d’un nouveau projet (validation requise)',
        reviser_projet: 'Proposition de révision du plan (validation requise)',
        ajouter_idee: 'Ajout d’une idée au projet (validation requise)',
        cocher_prochaine_etape: 'Validation de la prochaine étape demandée',
        proposer_ajout_inventaire: `Ajout proposé : ${String(call.args.nom ?? 'pièce')}`,
        memoriser_info: 'Demande de mémorisation durable',
        repondre_validation: `Réponse vocale à la validation : ${String(call.args.decision ?? '')}`,
        basculer_camera_direct:
          call.args.actif === false ? 'Arrêt de la caméra en direct' : 'Activation de la caméra en direct',
      };
      if (toolHudLabels[call.name]) {
        pushHudLog('ACTION', toolHudLabels[call.name], 'active');
      }

      if (call.name === 'ouvrir_panneau') {
        const raw = typeof call.args.panneau === 'string' ? call.args.panneau.toLowerCase().trim() : '';
        const allowed: Record<string, OverlayMode> = {
          apercu: 'none',
          aperçu: 'none',
          plan: 'plan',
          pieces: 'pieces',
          pièces: 'pieces',
          fichiers: 'fichiers',
          idees: 'idees',
          idées: 'idees',
          inventaire: 'inventaire',
          parametres: 'parametres',
          paramètres: 'parametres',
        };
        const target = allowed[raw];
        if (!target) {
          return { ok: false, error: `Panneau inconnu : ${raw}` };
        }
        if (
          target !== 'none' &&
          target !== 'inventaire' &&
          target !== 'parametres' &&
          !proj
        ) {
          return { ok: false, error: 'Aucun projet actif à afficher pour le moment.' };
        }
        setOverlay(target);
        return { ok: true, panneau: raw };
      }

      if (call.name === 'scanner_inventaire') {
        setShowScanModal(true);
        return {
          ok: true,
          message:
            'Fenêtre de capture photo ouverte. Les pièces devront être validées par l’utilisateur avant d’être enregistrées.',
        };
      }

      if (call.name === 'creer_projet') {
        const idea = typeof call.args.idee === 'string' ? call.args.idee.trim() : '';
        if (idea.length < 4) {
          return { ok: false, error: 'Description de projet trop courte.' };
        }
        setPendingValidation({
          id: createId('val'),
          kind: 'create_project',
          source: 'voice',
          idea,
        });
        return {
          ok: true,
          enAttenteValidation: true,
          message:
            'Fiche holographique de validation affichée pour créer le projet. Demande brièvement à l’utilisateur s’il confirme.',
        };
      }

      if (call.name === 'reviser_projet') {
        if (!proj) {
          return { ok: false, error: 'Aucun projet actif à réviser.' };
        }
        const instruction =
          typeof call.args.instruction === 'string' ? call.args.instruction.trim() : '';
        if (instruction.length < 3) {
          return { ok: false, error: 'Instruction de révision trop courte.' };
        }
        setPendingValidation({
          id: createId('val'),
          kind: 'revise_project',
          source: 'voice',
          projectTitle: proj.title,
          currentVersion: proj.currentVersion,
          instruction,
        });
        return {
          ok: true,
          enAttenteValidation: true,
          message:
            'Pop-up de validation de révision affichée. Demande brièvement à l’utilisateur s’il souhaite appliquer la modification.',
        };
      }

      if (call.name === 'ajouter_idee') {
        if (!proj) {
          return { ok: false, error: 'Aucun projet actif pour noter une idée.' };
        }
        const titre = typeof call.args.titre === 'string' ? call.args.titre.trim() : '';
        const note = typeof call.args.note === 'string' ? call.args.note.trim() : '';
        if (!titre) {
          return { ok: false, error: 'Titre de l’idée manquant.' };
        }
        setPendingValidation({
          id: createId('val'),
          kind: 'add_idea',
          source: 'voice',
          projectTitle: proj.title,
          title: titre,
          note,
        });
        return {
          ok: true,
          enAttenteValidation: true,
          message:
            'Carte de validation ouverte pour ajouter cette idée. Demande à l’utilisateur s’il valide.',
        };
      }

      if (call.name === 'cocher_prochaine_etape') {
        const nt = nextTaskRef.current;
        if (!proj || !nt) {
          return { ok: false, error: 'Aucune étape restante à cocher.' };
        }
        const totalCount = proj.phases.reduce((s, p) => s + p.tasks.length, 0);
        const doneCount = proj.phases.reduce(
          (s, p) => s + p.tasks.filter((t) => t.done).length,
          0,
        );
        setPendingValidation({
          id: createId('val'),
          kind: 'complete_task',
          source: 'voice',
          projectTitle: proj.title,
          phaseId: nt.phaseId,
          phaseTitle: nt.phaseTitle,
          taskId: nt.task.id,
          taskText: nt.task.text,
          doneCount,
          totalCount,
        });
        return {
          ok: true,
          enAttenteValidation: true,
          tache: nt.task.text,
          message:
            'Pop-up de confirmation ouverte pour marquer cette étape comme terminée. Demande confirmation.',
        };
      }

      if (call.name === 'proposer_ajout_inventaire') {
        const nom = typeof call.args.nom === 'string' ? call.args.nom.trim() : '';
        const categorie =
          typeof call.args.categorie === 'string' && call.args.categorie.trim()
            ? call.args.categorie.trim()
            : 'Autre';
        const quantite = Math.max(1, Math.round(Number(call.args.quantite) || 1));
        const emplacement =
          typeof call.args.emplacement === 'string' ? call.args.emplacement.trim() : '';
        const note = typeof call.args.note === 'string' ? call.args.note.trim() : '';
        if (!nom) {
          return { ok: false, error: 'Nom de la pièce manquant.' };
        }
        setPendingValidation({
          id: createId('val'),
          kind: 'inventory_add',
          source: 'voice',
          name: nom,
          category: categorie,
          quantity: quantite,
          location: emplacement,
          note,
        });
        return {
          ok: true,
          enAttenteValidation: true,
          message:
            'Pop-up de validation humaine ouverte pour cette pièce. N’affirme pas qu’elle est enregistrée tant que l’utilisateur n’a pas validé.',
        };
      }

      if (call.name === 'repondre_validation') {
        const current = pendingValidationRef.current;
        if (!current) {
          return { ok: false, error: 'Aucune pop-up de validation en attente.' };
        }
        const raw = typeof call.args.decision === 'string' ? call.args.decision.toLowerCase() : '';
        if (raw.includes('annul') || raw.includes('non') || raw.includes('refus')) {
          setPendingValidation(null);
          appendConversationMessage('ada', `Action annulée par l’utilisateur (${current.kind}).`);
          showToast('Action annulée.', { tone: 'info' });
          return { ok: true, decision: 'annuler' };
        }
        await executeValidationRef.current?.(current);
        return { ok: true, decision: 'valider', action: current.kind };
      }

      if (call.name === 'basculer_camera_direct') {
        const actif = call.args.actif !== false;
        const result = (await toggleVideoRef.current?.(actif)) ?? false;
        return {
          ok: true,
          cameraActive: result,
          message: result
            ? 'La caméra en direct est maintenant activée : tu reçois les images de l’utilisateur.'
            : 'La caméra en direct est coupée.',
        };
      }

      if (call.name === 'memoriser_info') {
        const rawCat = typeof call.args.categorie === 'string' ? call.args.categorie.toLowerCase().trim() : '';
        const allowedCats: MemoryCategory[] = [
          'decision',
          'preference',
          'contrainte',
          'priorite',
          'rappel',
        ];
        const category: MemoryCategory = allowedCats.includes(rawCat as MemoryCategory)
          ? (rawCat as MemoryCategory)
          : 'decision';
        const texte = typeof call.args.texte === 'string' ? call.args.texte.trim() : '';
        if (texte.length < 3) {
          return { ok: false, error: 'Texte à mémoriser trop court.' };
        }
        setPendingValidation({
          id: createId('val'),
          kind: 'save_memory',
          source: 'voice',
          category,
          text: texte.slice(0, 320),
        });
        return {
          ok: true,
          enAttenteValidation: true,
          message:
            'Fiche de validation affichée pour enregistrer cette information en mémoire durable. Demande brièvement confirmation à l’utilisateur.',
        };
      }

      if (call.name === 'mettre_a_jour_profil') {
        const nom = typeof call.args.nom === 'string' ? call.args.nom.trim() : '';
        const appelation =
          typeof call.args.appelation === 'string' ? call.args.appelation.trim() : '';
        const rawStyle =
          typeof call.args.style === 'string' ? call.args.style.trim().toLowerCase() : '';
        const allowedStyles: CivilityStyle[] = [
          'vouvoiement_majestueux',
          'vouvoiement_chaleureux',
          'tutoiement_complice',
        ];
        const patch: Partial<UserProfile> = {};
        if (nom) patch.displayName = nom;
        if (appelation) patch.salutation = appelation;
        if (allowedStyles.includes(rawStyle as CivilityStyle)) {
          patch.civilityStyle = rawStyle as CivilityStyle;
        }
        handleUpdateUserProfile(patch);
        const merged = { ...userProfileRef.current, ...patch };
        pushHudLog(
          'PROFIL',
          `Identité mémorisée : ${merged.salutation ? `${merged.salutation} ` : ''}${merged.displayName || 'utilisateur'}`,
          'ok',
        );
        showToast(
          `Enchantée${merged.displayName ? `, ${merged.displayName}` : ''} — profil enregistré.`,
        );
        return {
          ok: true,
          profil: merged,
          message:
            'Profil enregistré durablement. Accuse réception avec élégance et naturel en utilisant son nom ou sa formule préférée.',
        };
      }

      if (call.name === 'exprimer_emotion') {
        const raw = typeof call.args.emotion === 'string' ? call.args.emotion.trim().toLowerCase() : '';
        const allowedEmotions: AdaEmotion[] = [
          'neutre',
          'sourire',
          'curieuse',
          'concentree',
          'empathique',
          'enthousiaste',
          'apaisante',
        ];
        const nextEmotion: AdaEmotion = allowedEmotions.includes(raw as AdaEmotion)
          ? (raw as AdaEmotion)
          : 'neutre';
        setAstraEmotion(nextEmotion);
        if (emotionResetTimerRef.current) {
          window.clearTimeout(emotionResetTimerRef.current);
        }
        if (nextEmotion !== 'neutre') {
          emotionResetTimerRef.current = window.setTimeout(() => {
            setAstraEmotion('neutre');
          }, 9500);
          pushHudLog('ÉMOTION', `Expression active : ${nextEmotion}`, 'info');
        }
        return { ok: true, emotion: nextEmotion };
      }

      if (call.name === 'se_deconnecter') {
        pushHudLog('SYS', 'Mise en veille demandée par la voix', 'info');
        requestGracefulStopRef.current?.(true);
        return {
          ok: true,
          message:
            'Déconnexion en attente : réponds maintenant à l’oral par une courte formule de congé élégante et chaleureuse adaptée à l’heure. La connexion se coupera juste après que tu auras fini de parler.',
        };
      }

      return { ok: false, error: `Outil inconnu : ${call.name}` };
    },
    [appendConversationMessage, handleUpdateUserProfile, pushHudLog, showToast],
  );

  const live = useAdaLive({
    getContextSummary: buildContextSummary,
    onToolCall: handleLiveToolCall,
    onTurnMessage: appendConversationMessage,
    onQuotaUpdate: setQuota,
  });

  const liveStopRef = useRef(live.stop);
  useEffect(() => {
    liveStopRef.current = live.stop;
  }, [live.stop]);

  const handleLockSession = useCallback(async () => {
    liveStopRef.current();
    lastSentContextRef.current = '';
    autoStartedRef.current = false;
    setOverlay('none');
    await apiLogout();
    setAuthState('login');
    showToast('Session verrouillée. Vos données locales restent conservées.', { tone: 'info' });
  }, [showToast]);

  useEffect(() => {
    setOnUnauthorizedHandler(() => {
      liveStopRef.current();
      lastSentContextRef.current = '';
      autoStartedRef.current = false;
      setOverlay('none');
      setAuthState('login');
      showToast('Session expirée : saisissez à nouveau votre code d’accès.', { tone: 'info' });
    });
    return () => {
      setOnUnauthorizedHandler(null);
    };
  }, [showToast]);

  useEffect(() => {
    toggleVideoRef.current = live.toggleVideo;
  }, [live.toggleVideo]);

  useEffect(() => {
    requestGracefulStopRef.current = live.requestGracefulStop;
  }, [live.requestGracefulStop]);

  // Démarrage automatique après authentification (voix seule sur mobile / données mobiles)
  useEffect(() => {
    if (authState !== 'authenticated') return;
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    const isMobile =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(max-width: 1023px)').matches;
    const conn = (
      navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }
    ).connection;
    const isCellular = conn?.type === 'cellular' || Boolean(conn?.saveData);
    void live.start({ withVideo: !isMobile && !isCellular });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authState]);

  useEffect(() => {
    if (live.disconnectedByVoice) {
      pushHudLog('VOIX', 'Session clôturée — Astra en veille', 'info');
      showToast('Astra s’est déconnectée.', { tone: 'info' });
    }
  }, [live.disconnectedByVoice, pushHudLog, showToast]);

  useEffect(() => {
    if (live.error) {
      pushHudLog('ERR', live.error, 'error');
      showToast(live.error, { tone: 'error' });
    }
  }, [live.error, pushHudLog, showToast]);

  useEffect(() => {
    if (live.videoError) {
      pushHudLog('CAM', live.videoError, 'warn');
      showToast(live.videoError, { tone: 'error' });
    }
  }, [live.videoError, pushHudLog, showToast]);

  useEffect(() => {
    if (live.reconnectingAttempt > 0) {
      pushHudLog('RÉSEAU', `Reconnexion automatique (${live.reconnectingAttempt}/2)…`, 'warn');
    }
  }, [live.reconnectingAttempt, pushHudLog]);

  useEffect(() => {
    if (lastLoggedLiveStatusRef.current === live.status) return;
    lastLoggedLiveStatusRef.current = live.status;
    if (live.status === 'connecting') {
      pushHudLog('VOIX', 'Acquisition du billet sécurisé & liaison…', 'active');
    } else if (live.status === 'listening') {
      pushHudLog('AUDIO', 'Canal vocal ouvert — à l’écoute', 'ok');
    } else if (live.status === 'thinking') {
      pushHudLog('IA', 'Traitement de la demande…', 'active');
    } else if (live.status === 'speaking') {
      pushHudLog('ASTRA', 'Réponse vocale en cours', 'info');
    } else if (live.status === 'error') {
      pushHudLog('ERR', 'Interruption du canal vocal', 'error');
    }
  }, [live.status, pushHudLog]);

  useEffect(() => {
    if (!live.isActive || live.status === 'connecting') return;
    const summary = buildContextSummary();
    if (summary !== lastSentContextRef.current) {
      lastSentContextRef.current = summary;
      live.sendContext(summary);
    }
  }, [
    activeProject,
    workspace.inventory,
    stockSummary,
    pendingValidation,
    memoryNotes,
    userProfile,
    adaIdentity,
    live.isActive,
    live.status,
    buildContextSummary,
    live.sendContext,
  ]);

  const hologramState: HologramState = useMemo(() => {
    if (aiError || live.status === 'error') return 'error';
    if (aiStage === 'generating' || live.status === 'thinking') return 'thinking';
    if (pendingValidation) return 'confirming';
    if (live.status === 'speaking') return 'speaking';
    if (live.status === 'listening' || live.status === 'connecting') return 'listening';
    return 'idle';
  }, [aiError, aiStage, pendingValidation, live.status]);

  const handleToggleLiveVoice = () => {
    if (live.isActive) {
      live.stop();
      lastSentContextRef.current = '';
    } else {
      setTypingMode(false);
      lastSentContextRef.current = '';
      const isMobile =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(max-width: 1023px)').matches;
      const conn = (
        navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }
      ).connection;
      const isCellular = conn?.type === 'cellular' || Boolean(conn?.saveData);
      void live.start({ withVideo: !isMobile && !isCellular });
    }
  };

  const generateNewProject = useCallback(
    async (
      ideaText: string,
      qa: ClarificationQuestion[],
    ): Promise<ProjectRecord | null> => {
      setAiStage('generating');
      setAiError(null);
      setLastFailedAction(null);
      try {
        const plan = await apiGenerateProjectPlan(
          ideaText,
          qa.map((q) => ({ question: q.question, answer: q.answer })),
        );
        const now = new Date().toISOString();
        const phases = plan.phases.map((ph, idx) => ({
          id: createId('phase'),
          order: idx + 1,
          title: ph.title,
          objective: ph.objective,
          estimatedDuration: ph.estimatedDuration || 'À estimer',
          tasks: (ph.tasks ?? []).map((t) => ({ id: createId('task'), text: t, done: false })),
        }));
        const parts = plan.parts.map((p) => ({
          id: createId('part'),
          name: p.name,
          quantity: Math.max(1, Math.round(Number(p.quantity) || 1)),
          role: p.role,
          category: p.category || 'Autre',
          linkedInventoryId: null,
        }));
        const created: ProjectRecord = {
          id: createId('proj'),
          title: plan.title || ideaText.slice(0, 42),
          description: ideaText,
          status: 'brouillon',
          createdAt: now,
          updatedAt: now,
          clarifications: qa,
          currentVersion: 1,
          summary: plan.summary || '',
          assumptions: Array.isArray(plan.assumptions) ? plan.assumptions : [],
          phases,
          parts,
          ideas: [],
          versions: [
            {
              version: 1,
              createdAt: now,
              note: 'Plan initial généré par Astra',
              source: 'ia',
              summary: plan.summary || '',
              assumptions: Array.isArray(plan.assumptions) ? plan.assumptions : [],
              phases,
              parts,
            },
          ],
        };

        setWorkspace((prev) => ({ ...prev, projects: [created, ...prev.projects] }));
        setActiveProjectId(created.id);
        setOverlay('none');
        setCommand('');
        setPendingIdea('');
        setQuestions([]);
        setClarifyReason('');
        setAiStage('idle');
        saveProjectDraft(null);
        pushHudLog('PLAN', `Projet « ${created.title} » initialisé (v1)`, 'ok');
        showToast(`Projet « ${created.title} » initialisé.`);
        return created;
      } catch (err) {
        const msg =
          err instanceof ClientApiError
            ? err.message
            : 'Impossible de créer le plan. Votre saisie est conservée.';
        pushHudLog('ERR', msg, 'error');
        setAiError(msg);
        setLastFailedAction('plan');
        setAiStage(qa.length > 0 ? 'clarifying' : 'idle');
        return null;
      }
    },
    [pushHudLog, showToast],
  );

  useEffect(() => {
    generateNewProjectRef.current = generateNewProject;
  }, [generateNewProject]);

  const handleSendCommand = async (overrideText?: string) => {
    const idea = (overrideText ?? command).trim();
    if (!idea) return;
    if (live.isActive && !overrideText && live.sendText(idea)) {
      setCommand('');
      setTypingMode(false);
      return;
    }
    if (idea.length < 4) return;
    appendConversationMessage('user', idea);
    setPendingIdea(idea);
    setAiError(null);
    setLastFailedAction(null);
    setAiStage('generating');
    pushHudLog('BRIEF', 'Analyse du besoin en cours…', 'active');
    saveProjectDraft({
      idea,
      clarifications: [],
      step: 'idea',
      updatedAt: new Date().toISOString(),
    });
    try {
      const result = await apiClarifyProject(idea);
      if (result.needsClarification && result.questions.length > 0) {
        const qs = result.questions.slice(0, 4).map((q) => ({
          id: createId('q'),
          question: q.question,
          suggestion: q.suggestion,
          answer: '',
        }));
        setClarifyReason(result.reason);
        setQuestions(qs);
        setAiStage('clarifying');
        pushHudLog('BRIEF', `${qs.length} précision(s) requise(s)`, 'warn');
        saveProjectDraft({
          idea,
          clarifications: qs,
          step: 'clarify',
          updatedAt: new Date().toISOString(),
        });
      } else {
        pushHudLog('PLAN', 'Génération du plan et des pièces…', 'active');
        await generateNewProject(idea, []);
      }
    } catch (err) {
      const msg =
        err instanceof ClientApiError
          ? err.message
          : 'Connexion instable. Votre idée est conservée.';
      pushHudLog('ERR', msg, 'error');
      setAiError(msg);
      setLastFailedAction('clarify');
      setAiStage('idle');
    }
  };

  const handleUpdateProject = (updated: ProjectRecord, message?: string) => {
    setWorkspace((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === updated.id ? updated : p)),
    }));
    if (message) showToast(message);
  };

  const handleDeleteProject = (projectId: string) => {
    const target = workspace.projects.find((p) => p.id === projectId);
    if (!target) return;
    setProjectMenuOpen(false);
    setPendingValidation({
      id: createId('val'),
      kind: 'delete_project',
      source: 'ui',
      projectId: target.id,
      projectTitle: target.title,
    });
  };

  const handleRestoreVersion = (snap: ProjectVersionSnapshot) => {
    if (!activeProject) return;
    const nextVersion = activeProject.currentVersion + 1;
    const now = new Date().toISOString();
    const restored: ProjectVersionSnapshot = {
      ...snap,
      version: nextVersion,
      createdAt: now,
      note: `Restauration de v${snap.version}`,
      source: 'restauration',
    };
    handleUpdateProject(
      {
        ...activeProject,
        summary: snap.summary,
        assumptions: snap.assumptions,
        phases: snap.phases,
        parts: snap.parts,
        currentVersion: nextVersion,
        updatedAt: now,
        versions: [restored, ...activeProject.versions],
      },
      `Version v${snap.version} restaurée (en v${nextVersion}).`,
    );
  };

  const handleAddIdea = (title: string, note: string) => {
    if (!activeProject) return;
    const idea: ProjectIdea = {
      id: createId('idea'),
      title,
      note: note || undefined,
      createdAt: new Date().toISOString(),
    };
    handleUpdateProject(
      {
        ...activeProject,
        ideas: [idea, ...(activeProject.ideas ?? [])],
        updatedAt: new Date().toISOString(),
      },
      'Idée ajoutée.',
    );
  };

  const handleDeleteIdea = (ideaId: string) => {
    if (!activeProject) return;
    handleUpdateProject({
      ...activeProject,
      ideas: (activeProject.ideas ?? []).filter((i) => i.id !== ideaId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCompleteNextTask = () => {
    if (!activeProject || !nextTask) return;
    setPendingValidation({
      id: createId('val'),
      kind: 'complete_task',
      source: 'ui',
      projectTitle: activeProject.title,
      phaseId: nextTask.phaseId,
      phaseTitle: nextTask.phaseTitle,
      taskId: nextTask.task.id,
      taskText: nextTask.task.text,
      doneCount: projectProgress.done,
      totalCount: projectProgress.total,
    });
  };

  const executeConfirmedValidation = useCallback(
    async (payload: ValidationConfirmPayload) => {
      setPendingValidation(null);
      const proj = activeProjectRef.current;

      if (payload.kind === 'create_project') {
        const created = await generateNewProjectRef.current?.(payload.idea, []);
        if (created) {
          appendConversationMessage('ada', `Action validée : projet « ${created.title} » créé (v1).`);
        }
        return;
      }

      if (payload.kind === 'revise_project') {
        if (!proj) return;
        setAiStage('generating');
        try {
          const revised = await apiReviseProjectPlan(
            {
              title: proj.title,
              description: proj.description,
              summary: proj.summary,
              assumptions: proj.assumptions,
              phases: proj.phases.map((ph) => ({
                title: ph.title,
                objective: ph.objective,
                estimatedDuration: ph.estimatedDuration,
                tasks: ph.tasks.map((t) => t.text),
              })),
              parts: proj.parts.map((p) => ({
                name: p.name,
                quantity: p.quantity,
                role: p.role,
                category: p.category,
              })),
            },
            payload.instruction,
          );
          const now = new Date().toISOString();
          const nextVersion = proj.currentVersion + 1;
          const nextPhases = revised.phases.map((ph, idx) => ({
            id: createId('phase'),
            order: idx + 1,
            title: ph.title,
            objective: ph.objective,
            estimatedDuration: ph.estimatedDuration || 'À estimer',
            tasks: (ph.tasks ?? []).map((t) => ({ id: createId('task'), text: t, done: false })),
          }));
          const nextParts = revised.parts.map((p) => ({
            id: createId('part'),
            name: p.name,
            quantity: Math.max(1, Math.round(Number(p.quantity) || 1)),
            role: p.role,
            category: p.category || 'Autre',
            linkedInventoryId: null,
          }));
          const snapshot: ProjectVersionSnapshot = {
            version: nextVersion,
            createdAt: now,
            note: revised.changeNote || payload.instruction,
            source: 'ia',
            summary: revised.summary || proj.summary,
            assumptions: Array.isArray(revised.assumptions) ? revised.assumptions : proj.assumptions,
            phases: nextPhases,
            parts: nextParts,
          };
          const updated: ProjectRecord = {
            ...proj,
            title: revised.title || proj.title,
            summary: snapshot.summary,
            assumptions: snapshot.assumptions,
            phases: nextPhases,
            parts: nextParts,
            currentVersion: nextVersion,
            updatedAt: now,
            versions: [snapshot, ...proj.versions],
          };
          setWorkspace((prev) => ({
            ...prev,
            projects: prev.projects.map((p) => (p.id === updated.id ? updated : p)),
          }));
          appendConversationMessage('ada', `Action validée : plan « ${updated.title} » révisé en v${nextVersion} (${snapshot.note}).`);
          showToast(`Plan mis à jour en v${nextVersion}.`);
        } catch (err) {
          showToast(
            err instanceof ClientApiError
              ? err.message
              : 'Impossible de réviser le plan pour le moment.',
            { tone: 'error' },
          );
        } finally {
          setAiStage('idle');
        }
        return;
      }

      if (payload.kind === 'add_idea') {
        if (!proj) return;
        const idea: ProjectIdea = {
          id: createId('idea'),
          title: payload.title,
          note: payload.note || undefined,
          createdAt: new Date().toISOString(),
        };
        setWorkspace((prev) => ({
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === proj.id
              ? { ...p, ideas: [idea, ...(p.ideas ?? [])], updatedAt: new Date().toISOString() }
              : p,
          ),
        }));
        appendConversationMessage('ada', `Action validée : idée « ${payload.title} » ajoutée au projet « ${proj.title} ».`);
        showToast(`Idée « ${payload.title} » enregistrée.`);
        return;
      }

      if (payload.kind === 'complete_task') {
        if (!proj) return;
        setWorkspace((prev) => ({
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === proj.id
              ? {
                  ...p,
                  updatedAt: new Date().toISOString(),
                  phases: p.phases.map((ph) =>
                    ph.id === payload.phaseId
                      ? {
                          ...ph,
                          tasks: ph.tasks.map((t) =>
                            t.id === payload.taskId ? { ...t, done: true } : t,
                          ),
                        }
                      : ph,
                  ),
                }
              : p,
          ),
        }));
        appendConversationMessage('ada', `Action validée : étape « ${payload.taskText} » marquée comme terminée.`);
        showToast('Étape marquée comme terminée.');
        return;
      }

      if (payload.kind === 'inventory_add') {
        const now = new Date().toISOString();
        const created: InventoryItem = {
          id: createId('inv'),
          name: payload.name,
          category: payload.category || 'Autre',
          quantity: Math.max(1, Math.round(payload.quantity) || 1),
          location: payload.location || undefined,
          notes: payload.note || undefined,
          addedAt: now,
          updatedAt: now,
        };
        const snapshot = workspaceRef.current;
        setWorkspace((prev) => ({
          ...prev,
          inventory: [created, ...prev.inventory],
        }));
        appendConversationMessage('ada', `Action validée : ${created.name} (x${created.quantity}) ajouté à l’inventaire.`);
        showToast(`« ${created.name} » (x${created.quantity}) ajouté au stock.`, {
          tone: 'success',
          onUndo: () => setWorkspace(snapshot),
        });
        return;
      }

      if (payload.kind === 'delete_project') {
        const snapshot = workspaceRef.current;
        setWorkspace((prev) => ({
          ...prev,
          projects: prev.projects.filter((p) => p.id !== payload.projectId),
        }));
        if (activeProjectRef.current?.id === payload.projectId) {
          const next = snapshot.projects.find((p) => p.id !== payload.projectId);
          setActiveProjectId(next?.id ?? null);
        }
        appendConversationMessage('ada', `Action validée : projet « ${payload.projectTitle} » supprimé.`);
        showToast(`Projet « ${payload.projectTitle} » supprimé.`, {
          tone: 'info',
          onUndo: () => {
            setWorkspace(snapshot);
            setActiveProjectId(payload.projectId);
          },
        });
        return;
      }

      if (payload.kind === 'delete_inventory') {
        const snapshot = workspaceRef.current;
        setWorkspace((prev) => ({
          ...prev,
          inventory: prev.inventory.filter((i) => i.id !== payload.itemId),
        }));
        appendConversationMessage('ada', `Action validée : « ${payload.itemName} » retiré de l’inventaire.`);
        showToast(`« ${payload.itemName} » retiré de l’inventaire.`, {
          tone: 'info',
          onUndo: () => setWorkspace(snapshot),
        });
        return;
      }

      if (payload.kind === 'save_memory') {
        handleAddMemoryNote(payload.category, payload.text);
        appendConversationMessage('ada', `Mémoire durable enregistrée (${payload.category}) : ${payload.text}`);
        showToast('Élément ajouté à la mémoire durable d’Astra.');
      }
    },
    [appendConversationMessage, handleAddMemoryNote, showToast],
  );

  useEffect(() => {
    executeValidationRef.current = executeConfirmedValidation;
  }, [executeConfirmedValidation]);

  const handleAddInventoryItems = (newItems: InventoryItem[], customCategory?: string) => {
    commitWithUndo(
      (prev) => ({
        ...prev,
        inventory: [...newItems, ...prev.inventory],
        customCategories:
          customCategory && !prev.customCategories.includes(customCategory)
            ? [...prev.customCategories, customCategory]
            : prev.customCategories,
      }),
      newItems.length === 1
        ? `« ${newItems[0].name} » ajouté.`
        : `${newItems.length} pièces ajoutées à l’inventaire.`,
    );
  };

  const handlePurchaseToStock = (row: ComparisonRow) => {
    const now = new Date().toISOString();
    const qtyToAdd = row.missingQty;
    if (qtyToAdd <= 0) return;

    if (row.matchedItem) {
      const targetId = row.matchedItem.id;
      commitWithUndo(
        (prev) => ({
          ...prev,
          inventory: prev.inventory.map((i) =>
            i.id === targetId ? { ...i, quantity: i.quantity + qtyToAdd, updatedAt: now } : i,
          ),
          shoppingState: {
            ...prev.shoppingState,
            [row.shoppingKey]: { checked: true, addedToStock: true },
          },
        }),
        `+${qtyToAdd} ajouté à « ${row.matchedItem.name} ».`,
      );
    } else {
      const created: InventoryItem = {
        id: createId('inv'),
        name: row.part.name,
        category: row.part.category || 'Autre',
        quantity: qtyToAdd,
        addedAt: now,
        updatedAt: now,
      };
      commitWithUndo(
        (prev) => ({
          ...prev,
          inventory: [created, ...prev.inventory],
          projects: prev.projects.map((p) =>
            p.id === activeProject?.id
              ? {
                  ...p,
                  parts: p.parts.map((part) =>
                    part.id === row.part.id ? { ...part, linkedInventoryId: created.id } : part,
                  ),
                }
              : p,
          ),
          shoppingState: {
            ...prev.shoppingState,
            [row.shoppingKey]: { checked: true, addedToStock: true },
          },
        }),
        `« ${created.name} » ajouté au stock.`,
      );
    }
  };

  const ideasPreview = useMemo(() => {
    if (!activeProject) return [];
    const custom = (activeProject.ideas ?? []).map((i) => i.title);
    if (custom.length > 0) return custom.slice(0, 3);
    return activeProject.assumptions.slice(0, 3);
  }, [activeProject]);

  const contextPreviewText = useMemo(() => {
    if (overlay !== 'parametres') return '';
    return buildContextSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay, activeProject, workspace, memoryNotes, conversation, userProfile, stockSummary, buildContextSummary]);

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#03090E] text-[#ECFEFF]">
      {/* Fond nid d'abeilles hexagonal lumineux */}
      <HexBackground />

      {/* Sphère holographique centrale + halo de particules (cliquable pour parler à Ada) */}
      <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
        <div
          data-hud-core="sphere"
          className="relative h-[min(60dvh,420px)] w-[min(92vw,420px)] lg:h-[min(90vh,860px)] lg:w-[min(90vw,920px)]"
        >
          <HolographicSphere
            state={hologramState}
            emotion={astraEmotion}
            energyRef={live.energyRef}
            faceImageUrl={activeFaceUrl}
            faceCrop={getActiveAdaFaceReference(adaIdentity).crop ?? null}
            showFaceInCore={adaIdentity.showFaceInCore}
            faceOpacity={adaIdentity.blendOpacity}
            paused={overlay !== 'none'}
            assimilatedPalette={
              adaIdentity.assimilateColors
                ? getActiveAdaFaceReference(adaIdentity).palette
                : null
            }
          />
          {overlay === 'none' ? (
            <button
              type="button"
              onClick={handleToggleLiveVoice}
              aria-label={
                live.isActive
                  ? 'Arrêter la discussion vocale avec Astra'
                  : 'Commencer à discuter avec Astra'
              }
              title={
                live.isActive
                  ? 'Cliquer pour terminer la discussion vocale'
                  : 'Cliquer pour parler à Astra'
              }
              className="pointer-events-auto absolute left-1/2 top-[49%] h-44 w-44 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-[#5EEAD4]/70 lg:h-52 lg:w-52"
            />
          ) : null}
        </div>
      </div>

      {/* Fibres optiques Bezier alignées dynamiquement sur les bords exacts des cartes */}
      <SpatialConnectors
        active={overlay === 'none'}
        refreshKey={`${activeProject?.id ?? 'none'}-${activeProject?.phases.length ?? 0}-${activeProject?.currentVersion ?? 0}-${ideasPreview.length}`}
      />

      {/* Terminal visuel universel ADA.SYS (remplace l'ancien indicateur texte haut-gauche) */}
      {overlay === 'none' && authState === 'authenticated' ? (
        <HudTerminal
          entries={hudLogs}
          busy={aiStage === 'generating' || live.status === 'thinking' || live.status === 'connecting'}
          statusLabel={
            live.reconnectingAttempt > 0
              ? `RECONNEXION ${live.reconnectingAttempt}/2`
              : aiStage === 'generating' || live.status === 'thinking'
                ? 'ANALYSE'
                : live.status === 'connecting'
                  ? 'LIAISON'
                  : live.muted
                    ? live.videoEnabled
                      ? 'MUET · VISION'
                      : 'MICRO COUPÉ'
                    : live.status === 'speaking'
                      ? live.videoEnabled
                        ? 'PAROLE · VISION'
                        : 'PAROLE'
                      : live.isActive
                        ? live.videoEnabled
                          ? 'ÉCOUTE · VISION'
                          : 'ÉCOUTE'
                        : 'VEILLE'
          }
          mobileTopOffsetClass={
            activeProject
              ? 'top-[calc(6.3rem+env(safe-area-inset-top))] sm:top-[6.6rem] lg:top-4'
              : 'top-[calc(3.85rem+env(safe-area-inset-top))] sm:top-[4.4rem] lg:top-4'
          }
          style={getNodeStyle('terminal')}
          isDragging={draggingNodeId === 'terminal'}
          hasCustomPosition={Boolean(hudOffsets.terminal)}
          onHeaderPointerDown={(e) => startHudDrag('terminal', e)}
          onHeaderDoubleClick={() => resetSingleHudNode('terminal')}
          onClear={() => setHudLogs([])}
        />
      ) : null}

      {/* Titre projet orbital centré + timeline 5 nœuds (sans barre de navigation web) */}
      <div className="fixed inset-x-0 top-0 z-30 flex flex-col items-center px-13 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-20 sm:pt-4">
        <div className="flex w-full max-w-[680px] flex-nowrap items-center justify-center gap-1.5 sm:gap-2.5">
          <div className="relative min-w-0">
            <button
              type="button"
              onClick={() => setProjectMenuOpen((p) => !p)}
              className="inline-flex max-w-full items-center gap-1 text-sm tracking-tight sm:gap-1.5 sm:text-2xl"
            >
              <span className="hidden font-normal text-[#CCFBF1]/70 sm:inline">Projets /</span>
              <span className="max-w-[34vw] truncate font-display font-bold text-[#F0FDFA] sm:max-w-[380px]">
                {activeProject ? activeProject.title : 'Nouveau projet'}
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-[#99F6E4]/80" aria-hidden="true" />
            </button>

            {projectMenuOpen ? (
              <>
                <button
                  type="button"
                  aria-label="Fermer la liste"
                  onClick={() => setProjectMenuOpen(false)}
                  className="fixed inset-0 z-10"
                />
                <div className="absolute left-1/2 top-full z-20 mt-2 w-[min(calc(100vw-2rem),18rem)] -translate-x-1/2 overflow-hidden rounded-xl border border-[#2DD4BF]/40 bg-[#051820]/95 shadow-2xl backdrop-blur-md">
                  <div className="max-h-64 divide-y divide-white/10 overflow-y-auto">
                    {workspace.projects.length === 0 ? (
                      <p className="px-4 py-3 text-xs text-[#99F6E4]/70">
                        Aucun projet encore créé.
                      </p>
                    ) : (
                      workspace.projects.map((p) => (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs ${
                            p.id === activeProject?.id ? 'bg-[#2DD4BF]/15' : 'hover:bg-white/5'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setActiveProjectId(p.id);
                              setProjectMenuOpen(false);
                              setOverlay('none');
                            }}
                            className="min-w-0 flex-1 truncate text-left font-medium text-[#ECFEFF]"
                          >
                            {p.title}{' '}
                            <span className="font-mono text-[#5EEAD4]/80">v{p.currentVersion}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProject(p.id)}
                            aria-label={`Supprimer ${p.title}`}
                            className="text-[#94A3B8] hover:text-[#F87171]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      setActiveProjectId(null);
                      setOverlay('none');
                      setAiStage('idle');
                    }}
                    className="flex w-full items-center justify-center gap-1.5 border-t border-[#2DD4BF]/25 bg-[#0A2B33]/80 px-4 py-2.5 text-xs font-semibold text-[#5EEAD4] hover:bg-[#115E59]/70"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Nouveau projet
                  </button>
                </div>
              </>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => setOverlay(overlay === 'inventaire' ? 'none' : 'inventaire')}
            className={`whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold tracking-wide transition-colors sm:px-3.5 sm:text-xs lg:backdrop-blur-md ${
              overlay === 'inventaire'
                ? 'border-[#5EEAD4] bg-[#0D9488]/80 text-white shadow-[0_0_20px_rgba(45,212,191,0.4)]'
                : 'border-[#5EEAD4]/50 bg-[#05232F]/92 text-[#CCFBF1] hover:border-[#5EEAD4] hover:bg-[#0B3D4D] lg:bg-[#05232F]/75 lg:shadow-[0_0_16px_rgba(14,165,233,0.18)]'
            }`}
          >
            Inventaire
          </button>
        </div>

        {/* Timeline orbitale connectée : toujours visible sur desktop, masquée sur mobile tant qu'aucun projet n'est ouvert */}
        <div
          className={`no-scrollbar mt-2.5 max-w-[calc(100vw-1.5rem)] items-center overflow-x-auto rounded-full border border-[#5EEAD4]/15 bg-[#03131A]/90 px-2.5 py-1.5 lg:bg-[#03131A]/55 lg:backdrop-blur-md sm:mt-3 sm:px-3 ${
            activeProject ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {TIMELINE_NODES.map((node, idx) => {
            const isSelected =
              activeNode === node.id &&
              overlay !== 'inventaire' &&
              overlay !== 'parametres';
            const selectedIdx = TIMELINE_NODES.findIndex((n) => n.id === activeNode);
            const litBridge =
              idx < selectedIdx &&
              overlay !== 'inventaire' &&
              overlay !== 'parametres';
            return (
              <div key={node.id} className="flex shrink-0 items-center">
                <button
                  type="button"
                  onClick={() => {
                    if (node.id === 'apercu') {
                      setOverlay('none');
                    } else if (!activeProject) {
                      showToast('Décrivez d’abord une idée en bas pour créer un projet.', { tone: 'info' });
                    } else {
                      setOverlay(node.id);
                    }
                  }}
                  className="group flex flex-col items-center gap-0.5 px-1.5 sm:gap-1 sm:px-3.5"
                >
                  <span className="relative flex h-4 w-4 items-center justify-center">
                    {isSelected ? (
                      <span
                        className="absolute inset-0 rounded-full border border-[#5EEAD4]/75 shadow-[0_0_12px_rgba(45,212,191,0.6)]"
                        aria-hidden="true"
                      />
                    ) : null}
                    <span
                      className={`h-2 w-2 rounded-full transition-all duration-200 ${
                        isSelected
                          ? 'bg-[#CCFBF1] shadow-[0_0_10px_#5EEAD4]'
                          : 'bg-[#0E3942] ring-1 ring-[#5EEAD4]/45 group-hover:bg-[#2DD4BF]/70'
                      }`}
                    />
                  </span>
                  <span
                    className={`whitespace-nowrap text-[10px] font-medium tracking-wide transition-colors sm:text-xs ${
                      isSelected ? 'text-[#F0FDFA]' : 'text-[#99F6E4]/60 group-hover:text-[#CCFBF1]'
                    }`}
                  >
                    {node.label}
                  </span>
                </button>
                {idx < TIMELINE_NODES.length - 1 ? (
                  <span
                    className={`mb-3.5 h-px w-3 shrink-0 transition-colors sm:mb-4 sm:w-12 ${
                      litBridge
                        ? 'bg-gradient-to-r from-[#5EEAD4] to-[#2DD4BF] shadow-[0_0_8px_rgba(45,212,191,0.7)]'
                        : 'bg-[#5EEAD4]/28'
                    }`}
                    aria-hidden="true"
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bouton circulaire concentrique Quitter / Menu en haut à droite */}
      <button
        type="button"
        onClick={() => {
          if (overlay !== 'none') {
            setOverlay('none');
          } else {
            setProjectMenuOpen((p) => !p);
          }
        }}
        className="group fixed right-3 top-[max(0.7rem,env(safe-area-inset-top))] z-40 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#2DD4BF]/50 bg-[#051F28]/92 text-[#CCFBF1] transition-colors duration-200 hover:border-[#5EEAD4] hover:bg-[#0B3946] hover:text-white sm:right-5 sm:top-5 sm:h-12 sm:w-12 lg:bg-[#051F28]/78 lg:shadow-[0_0_24px_rgba(20,184,166,0.22)] lg:backdrop-blur-xl"
        aria-label={overlay !== 'none' ? 'Revenir à l’aperçu' : 'Changer de projet'}
        title={overlay !== 'none' ? 'Fermer le panneau' : 'Projets'}
      >
        <span
          className="pointer-events-none absolute -inset-1 rounded-full border border-dashed border-[#5EEAD4]/35 opacity-75 transition-opacity group-hover:opacity-100 sm:-inset-1.5 lg:ada-spin-slow"
          aria-hidden="true"
        />
        {overlay !== 'none' ? (
          <X className="h-4 w-4 transition-transform duration-200 group-hover:rotate-90" aria-hidden="true" />
        ) : (
          <LogOut className="h-4 w-4" aria-hidden="true" />
        )}
      </button>

      {/* Bouton Paramètres / Sauvegarde : en haut à gauche sur téléphone (évite la capsule vocale), en bas à droite sur desktop */}
      <button
        type="button"
        onClick={() => setOverlay(overlay === 'parametres' ? 'none' : 'parametres')}
        aria-label="Paramètres et sauvegarde locale"
        className={`group fixed left-3 top-[max(0.7rem,env(safe-area-inset-top))] z-40 inline-flex h-10 w-10 items-center justify-center rounded-full border transition-colors duration-200 sm:left-5 sm:top-5 sm:h-12 sm:w-12 lg:bottom-5 lg:left-auto lg:right-5 lg:top-auto lg:shadow-[0_0_24px_rgba(20,184,166,0.2)] lg:backdrop-blur-xl ${
          overlay === 'parametres'
            ? 'border-[#5EEAD4] bg-[#0D9488]/80 text-white shadow-[0_0_28px_rgba(45,212,191,0.45)]'
            : 'border-[#2DD4BF]/50 bg-[#051F28]/92 text-[#99F6E4] hover:border-[#5EEAD4] hover:bg-[#0B3946] hover:text-white lg:bg-[#051F28]/78'
        }`}
      >
        <span
          className="pointer-events-none absolute -inset-1 rounded-full border border-dashed border-[#5EEAD4]/35 opacity-75 transition-opacity group-hover:opacity-100 sm:-inset-1.5 lg:ada-spin-slow"
          aria-hidden="true"
        />
        <Settings className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45 sm:h-5 sm:w-5" aria-hidden="true" />
      </button>

      {/* Bouton discret en bas à gauche uniquement quand au moins une carte a été déplacée */}
      {overlay === 'none' && hasCustomLayout ? (
        <button
          type="button"
          onClick={resetAllHudNodes}
          aria-label="Replacer toutes les cartes à leur position d’origine"
          className="fixed bottom-6 left-5 z-40 hidden items-center gap-1.5 rounded-full border border-[#5EEAD4]/35 bg-[#041A23]/80 px-3 py-1.5 text-[11px] font-medium text-[#CCFBF1]/90 backdrop-blur-xl transition-colors hover:border-[#5EEAD4] hover:bg-[#0B3946] hover:text-white lg:inline-flex"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Replacer les cartes
        </button>
      ) : null}

      {/* ─── VUE MOBILE ÉPURÉE : SPHÈRE CENTRALE SANS CARTES ───────────── */}
      {overlay === 'none' ? (
        <div
          className={`pointer-events-none fixed inset-x-0 bottom-[calc(5.8rem+env(safe-area-inset-bottom))] z-20 flex flex-col gap-1.5 lg:hidden ${
            live.videoEnabled && live.videoStream
              ? 'items-start pl-4 pr-36 text-left sm:items-center sm:px-6 sm:text-center'
              : 'items-center px-6 text-center'
          }`}
        >
          <p className="text-xs font-medium tracking-[0.14em] uppercase text-[#99F6E4]/80">
            {live.reconnectingAttempt > 0
              ? `Reconnexion (${live.reconnectingAttempt}/2)`
              : aiStage === 'generating' || live.status === 'thinking'
                ? 'Analyse en cours'
                : live.status === 'connecting'
                  ? 'Connexion vocale'
                  : pendingValidation
                    ? 'Validation requise'
                    : live.isActive
                      ? live.muted
                        ? 'Micro coupé'
                        : live.status === 'speaking'
                          ? 'Astra parle'
                          : 'À l’écoute'
                      : live.disconnectedByVoice
                        ? 'En veille'
                        : getFrenchGreeting(userProfile)}
          </p>
          <p className="line-clamp-3 max-w-[300px] text-sm leading-relaxed text-[#ECFEFF]/90">
            {pendingValidation
              ? 'Dites oui ou confirmez la fiche affichée à l’écran.'
              : live.outputTranscript.trim()
                ? live.outputTranscript.trim().slice(-160)
                : live.inputTranscript.trim()
                  ? `« ${live.inputTranscript.trim().slice(-120)} »`
                  : live.isActive
                    ? live.muted
                      ? 'Réactivez le micro pour continuer la discussion.'
                      : 'Parlez librement, je garde le fil de nos échanges.'
                    : 'Touchez la sphère pour reprendre la conversation.'}
          </p>
        </div>
      ) : null}

      {/* ─── CONSTELLATION HOLOGRAPHIQUE (DESKTOP UNIQUEMENT) ──────────── */}
      {overlay === 'none' ? (
        <div className="relative z-20 mx-auto hidden h-full w-full max-w-[1440px] lg:block">
          <div className="h-full w-full">
            {/* Carte Haut-Gauche : Fichiers */}
            <div
              data-hud-node="fichiers"
              style={getNodeStyle('fichiers')}
              className="lg:absolute lg:left-[5%] lg:top-[16.5%] lg:w-[274px] lg:[transform:translate3d(var(--hud-x,0px),var(--hud-y,0px),0)]"
            >
              <HudPanel
                title="Fichiers"
                index="01"
                tone="slate"
                icon={<FolderOpen className="h-4 w-4" />}
                onExpand={activeProject ? () => setOverlay('fichiers') : undefined}
                expandLabel="Ouvrir les fichiers"
                draggable
                isDragging={draggingNodeId === 'fichiers'}
                hasCustomPosition={Boolean(hudOffsets.fichiers)}
                onHeaderPointerDown={(e) => startHudDrag('fichiers', e)}
                onHeaderDoubleClick={() => resetSingleHudNode('fichiers')}
              >
                {activeProject ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileDownload(
                          projectToMarkdown(activeProject),
                          `${slugifyFilename(activeProject.title)}.md`,
                          'text/markdown;charset=utf-8',
                        )
                      }
                      className="flex w-full items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-left text-xs text-[#E2E8F0] transition-colors hover:border-[#5EEAD4]/55 hover:bg-white/10"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0 text-[#7DD3FC]" />
                      <span className="truncate">Plan.md</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOverlay('fichiers')}
                      className="flex w-full items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-left text-xs text-[#E2E8F0] transition-colors hover:border-[#5EEAD4]/55 hover:bg-white/10"
                    >
                      <Folder className="h-3.5 w-3.5 shrink-0 text-[#7DD3FC]" />
                      <span className="truncate tabular-nums">
                        versions ({activeProject.versions.length})
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerFileDownload(
                          JSON.stringify(activeProject.parts, null, 2),
                          `pieces-${slugifyFilename(activeProject.title)}.json`,
                          'application/json;charset=utf-8',
                        )
                      }
                      className="flex w-full items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-left text-xs text-[#E2E8F0] transition-colors hover:border-[#5EEAD4]/55 hover:bg-white/10"
                    >
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#7DD3FC]" />
                      <span className="truncate">Pieces.json</span>
                    </button>
                  </div>
                ) : (
                  <p className="py-1.5 text-xs text-[#94A3B8]">
                    Les fichiers Markdown et JSON apparaîtront dès la création d’un projet.
                  </p>
                )}
              </HudPanel>
            </div>

            {/* Carte Bas-Gauche : Idées (accent bleu-indigo lumineux) */}
            <div
              data-hud-node="idees"
              style={getNodeStyle('idees')}
              className="lg:absolute lg:left-[5%] lg:bottom-[15.5%] lg:w-[274px] lg:[transform:translate3d(var(--hud-x,0px),var(--hud-y,0px),0)]"
            >
              <HudPanel
                title="Idées"
                index="02"
                tone="indigo"
                icon={<Lightbulb className="h-4 w-4" />}
                onExpand={activeProject ? () => setOverlay('idees') : undefined}
                expandLabel="Ouvrir les idées"
                draggable
                isDragging={draggingNodeId === 'idees'}
                hasCustomPosition={Boolean(hudOffsets.idees)}
                onHeaderPointerDown={(e) => startHudDrag('idees', e)}
                onHeaderDoubleClick={() => resetSingleHudNode('idees')}
                footer={
                  activeProject ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setOverlay('pieces')}
                        className="text-[11px] font-medium text-[#C7D2FE] hover:text-white"
                      >
                        Comparer stock
                      </button>
                      <button
                        type="button"
                        onClick={() => setOverlay('idees')}
                        className="text-[11px] font-medium text-[#A5B4FC] hover:text-white"
                      >
                        + Ajouter
                      </button>
                    </>
                  ) : null
                }
              >
                {activeProject ? (
                  <ul className="space-y-1.5 text-xs text-[#E0E7FF]">
                    {ideasPreview.length > 0 ? (
                      ideasPreview.map((text, idx) => (
                        <li key={idx} className="line-clamp-2 flex gap-2">
                          <span className="text-[#818CF8]">·</span>
                          <span>{text}</span>
                        </li>
                      ))
                    ) : (
                      <li className="text-[#A5B4FC]/75">
                        Ajoutez vos variantes, choix moteur ou notes techniques.
                      </li>
                    )}
                    <li className="pt-2 text-[11px] text-[#C7D2FE]/80 tabular-nums">
                      Stock : {stockSummary.ok} ok · {stockSummary.low} insuff. · {stockSummary.missing} manq.
                    </li>
                  </ul>
                ) : (
                  <p className="py-1.5 text-xs text-[#C7D2FE]/78">
                    Gardez une trace de vos choix techniques, variantes et questions.
                  </p>
                )}
              </HudPanel>
            </div>

            {/* Carte Haut-Droit : Brief du projet */}
            <div
              data-hud-node="brief"
              style={getNodeStyle('brief')}
              className="lg:absolute lg:right-[5%] lg:top-[16.5%] lg:w-[288px] lg:[transform:translate3d(var(--hud-x,0px),var(--hud-y,0px),0)]"
            >
              <HudPanel
                title="Brief du projet"
                index="03"
                tone="slate"
                icon={<FileText className="h-4 w-4" />}
                onExpand={activeProject ? () => setOverlay('plan') : undefined}
                draggable
                isDragging={draggingNodeId === 'brief'}
                hasCustomPosition={Boolean(hudOffsets.brief)}
                onHeaderPointerDown={(e) => startHudDrag('brief', e)}
                onHeaderDoubleClick={() => resetSingleHudNode('brief')}
              >
                <p className="line-clamp-3 py-1 text-xs leading-relaxed text-[#E2E8F0]">
                  {activeProject
                    ? activeProject.summary || activeProject.description
                    : 'Décrivez votre idée dans la barre ci-dessous : Astra pose des questions si besoin puis structure votre projet.'}
                </p>
              </HudPanel>
            </div>

            {/* Carte Bas-Droit : Plan du projet */}
            <div
              data-hud-node="plan"
              style={getNodeStyle('plan')}
              className="lg:absolute lg:right-[5%] lg:bottom-[15.5%] lg:w-[292px] lg:[transform:translate3d(var(--hud-x,0px),var(--hud-y,0px),0)]"
            >
              <HudPanel
                title="Plan du projet"
                index="04"
                tone="teal"
                icon={<FileText className="h-4 w-4" />}
                onExpand={activeProject ? () => setOverlay('plan') : undefined}
                expandLabel="Ouvrir le plan complet"
                draggable
                isDragging={draggingNodeId === 'plan'}
                hasCustomPosition={Boolean(hudOffsets.plan)}
                onHeaderPointerDown={(e) => startHudDrag('plan', e)}
                onHeaderDoubleClick={() => resetSingleHudNode('plan')}
              >
                {activeProject ? (
                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center justify-between text-[11px] text-[#99F6E4]/85">
                        <span>Avancement global</span>
                        <span className="font-mono tabular-nums">{projectProgress.pct}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#2DD4BF] to-[#7DD3FC] transition-all duration-300"
                          style={{ width: `${projectProgress.pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      {activeProject.phases.slice(0, 3).map((ph, idx) => (
                        <button
                          key={ph.id}
                          type="button"
                          onClick={() => setOverlay('plan')}
                          className="w-full rounded-lg border border-[#2DD4BF]/35 bg-[#05232B]/75 px-3 py-2 text-left transition-colors hover:border-[#5EEAD4]"
                        >
                          <p className="text-[11px] text-[#5EEAD4]/85">
                            Phase {idx + 1} · {ph.estimatedDuration}
                          </p>
                          <p className="truncate text-xs font-semibold text-[#F0FDFA]">
                            {ph.title}
                          </p>
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setOverlay('pieces')}
                      className="w-full rounded-lg border border-[#2DD4BF] bg-[#0D9488]/65 px-3 py-2 text-xs font-semibold text-[#CCFBF1] transition-colors hover:bg-[#0D9488]"
                    >
                      Comparer au stock ({activeProject.parts.length} pièces)
                    </button>
                  </div>
                ) : (
                  <p className="py-1.5 text-xs leading-relaxed text-[#99F6E4]/85">
                    Aucun plan actif. Parlez ou écrivez votre idée à Astra pour générer un plan structuré.
                  </p>
                )}
              </HudPanel>
            </div>

            {/* Carte Bas-Centre : Prochaines étapes */}
            <div
              data-hud-node="etapes"
              style={getNodeStyle('etapes')}
              className="sm:col-span-2 lg:absolute lg:bottom-[12.5%] lg:left-1/2 lg:w-[300px] lg:-translate-x-1/2 lg:[transform:translate3d(var(--hud-x,0px),var(--hud-y,0px),0)]"
            >
              <HudPanel
                title="Prochaines étapes"
                index="05"
                tone="slate"
                icon={<CheckCircle2 className="h-4 w-4 text-[#5EEAD4]" />}
                onExpand={activeProject ? () => setOverlay('plan') : undefined}
                draggable
                isDragging={draggingNodeId === 'etapes'}
                hasCustomPosition={Boolean(hudOffsets.etapes)}
                onHeaderPointerDown={(e) => startHudDrag('etapes', e)}
                onHeaderDoubleClick={() => resetSingleHudNode('etapes')}
              >
                {activeProject ? (
                  nextTask ? (
                    <button
                      type="button"
                      onClick={handleCompleteNextTask}
                      className="flex w-full items-start gap-2 text-left text-xs text-[#E2E8F0] hover:text-white"
                      title="Cliquer pour marquer comme terminée"
                    >
                      <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border border-[#5EEAD4]/60" />
                      <span className="line-clamp-2">{nextTask.task.text}</span>
                    </button>
                  ) : (
                    <p className="text-xs text-[#34D399]">Toutes les étapes sont terminées.</p>
                  )
                ) : (
                  <p className="text-xs text-[#94A3B8]">
                    Partagez votre idée ci-dessous pour démarrer.
                  </p>
                )}
              </HudPanel>
            </div>
          </div>
        </div>
      ) : null}

      {/* ─── PANNEAU MODAL HOLOGRAPHIQUE (Plan / Pièces / Fichiers / Idées / Inventaire / Sauvegarde) */}
      {overlay !== 'none' ? (
        <div
          className={`fixed inset-x-0 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] z-30 flex items-start justify-center px-2.5 sm:bottom-20 sm:px-6 lg:top-28 ${
            activeProject
              ? 'top-[calc(6.5rem+env(safe-area-inset-top))] sm:top-28'
              : 'top-[calc(4.3rem+env(safe-area-inset-top))] sm:top-20'
          }`}
        >
          <div className="ada-overlay-in hud-panel relative max-h-full w-full max-w-5xl overflow-hidden bg-gradient-to-br from-[#06212C]/96 via-[#04141C]/96 to-[#031018]/97 shadow-[0_20px_70px_rgba(0,0,0,0.65),0_0_50px_rgba(20,184,166,0.22)] lg:backdrop-blur-2xl">
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polygon
                points="2,0 98,0 100,2 100,98 98,100 2,100 0,98 0,2"
                fill="none"
                stroke="rgba(45, 212, 191, 0.78)"
                strokeWidth="1.2"
                vectorEffect="non-scaling-stroke"
              />
              <polygon
                points="2.8,1.4 97.2,1.4 98.8,3 98.8,97 97.2,98.6 2.8,98.6 1.2,97 1.2,3"
                fill="none"
                stroke="rgba(153, 246, 228, 0.18)"
                strokeWidth="0.7"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div className="relative z-10 max-h-[calc(100dvh-12rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain p-4 sm:p-6">
              {overlay === 'plan' && activeProject ? (
                <PlanOverlay
                  project={activeProject}
                  onUpdateProject={handleUpdateProject}
                />
              ) : null}
              {overlay === 'pieces' && activeProject ? (
                <PartsOverlay
                  project={activeProject}
                  inventory={workspace.inventory}
                  shoppingState={workspace.shoppingState}
                  onLinkPart={(partId, invId) =>
                    handleUpdateProject({
                      ...activeProject,
                      parts: activeProject.parts.map((part) =>
                        part.id === partId ? { ...part, linkedInventoryId: invId } : part,
                      ),
                    })
                  }
                  onToggleShopping={(key) =>
                    setWorkspace((prev) => {
                      const cur = prev.shoppingState[key] ?? {
                        checked: false,
                        addedToStock: false,
                      };
                      return {
                        ...prev,
                        shoppingState: {
                          ...prev.shoppingState,
                          [key]: { ...cur, checked: !cur.checked },
                        },
                      };
                    })
                  }
                  onPurchaseToStock={handlePurchaseToStock}
                  onOpenInventory={() => setOverlay('inventaire')}
                />
              ) : null}
              {overlay === 'fichiers' && activeProject ? (
                <FilesOverlay
                  project={activeProject}
                  onRestoreVersion={handleRestoreVersion}
                />
              ) : null}
              {overlay === 'idees' && activeProject ? (
                <IdeasOverlay
                  project={activeProject}
                  onAddIdea={handleAddIdea}
                  onDeleteIdea={handleDeleteIdea}
                />
              ) : null}
              {overlay === 'inventaire' ? (
                <InventoryOverlay
                  items={workspace.inventory}
                  categories={allCategories}
                  onOpenScan={() => setShowScanModal(true)}
                  onAddManual={(item, customCat) => handleAddInventoryItems([item], customCat)}
                  onUpdateItem={(updated) =>
                    commitWithUndo(
                      (prev) => ({
                        ...prev,
                        inventory: prev.inventory.map((i) => (i.id === updated.id ? updated : i)),
                      }),
                      `« ${updated.name} » mis à jour.`,
                    )
                  }
                  onAdjustQty={(id, delta) => {
                    const target = workspace.inventory.find((i) => i.id === id);
                    if (!target) return;
                    const nextQty = Math.max(0, target.quantity + delta);
                    commitWithUndo(
                      (prev) => ({
                        ...prev,
                        inventory: prev.inventory.map((i) =>
                          i.id === id ? { ...i, quantity: nextQty, updatedAt: new Date().toISOString() } : i,
                        ),
                      }),
                      `${target.name} : ${nextQty}`,
                    );
                  }}
                  onDeleteItem={(id) => {
                    const target = workspace.inventory.find((i) => i.id === id);
                    if (!target) return;
                    setPendingValidation({
                      id: createId('val'),
                      kind: 'delete_inventory',
                      source: 'ui',
                      itemId: target.id,
                      itemName: target.name,
                    });
                  }}
                />
              ) : null}
              {overlay === 'parametres' ? (
                <SettingsOverlay
                  workspace={workspace}
                  videoDevices={live.videoDevices}
                  selectedCameraId={live.selectedCameraId}
                  activeCameraLabel={live.activeCameraLabel}
                  videoEnabled={live.videoEnabled}
                  onSelectCamera={(deviceId) => {
                    void live.selectCamera(deviceId);
                    const found = live.videoDevices.find((d) => d.deviceId === deviceId);
                    showToast(
                      deviceId && found
                        ? `Caméra mémorisée : ${found.label}`
                        : 'Caméra définie sur automatique.',
                    );
                  }}
                  onRefreshCameras={live.refreshVideoDevices}
                  audioDevices={live.audioDevices}
                  selectedMicId={live.selectedMicId}
                  activeMicLabel={live.activeMicLabel}
                  audioSettings={live.audioSettings}
                  onSelectMic={(deviceId) => {
                    void live.selectMic(deviceId);
                    const found = live.audioDevices.find((d) => d.deviceId === deviceId);
                    showToast(
                      deviceId && found
                        ? `Micro mémorisé : ${found.label}`
                        : 'Micro défini sur automatique.',
                    );
                  }}
                  onRefreshMics={live.refreshAudioDevices}
                  onUpdateAudioSettings={(patch) => {
                    live.updateAudioSettings(patch);
                    showToast('Réglages audio mis à jour.', { tone: 'info' });
                  }}
                  quota={quota}
                  authEnvManaged={authEnvManaged}
                  onLockSession={() => void handleLockSession()}
                  hasCustomLayout={hasCustomLayout}
                  onResetLayout={resetAllHudNodes}
                  conversation={conversation}
                  onClearConversation={() => {
                    const snapshot = conversationRef.current;
                    clearConversationHistory();
                    conversationRef.current = [];
                    setConversation([]);
                    lastSentContextRef.current = '';
                    showToast('Historique de conversation effacé.', {
                      tone: 'info',
                      onUndo: () => {
                        conversationRef.current = snapshot;
                        setConversation(snapshot);
                        saveConversationHistory(snapshot);
                        lastSentContextRef.current = '';
                      },
                    });
                  }}
                  memoryNotes={memoryNotes}
                  onAddMemoryNote={(category, text) => {
                    handleAddMemoryNote(category, text);
                    showToast('Note ajoutée à la mémoire durable.');
                  }}
                  onUpdateMemoryNote={handleUpdateMemoryNote}
                  onDeleteMemoryNote={(id) => {
                    const snapshot = memoryNotesRef.current;
                    handleDeleteMemoryNote(id);
                    showToast('Note retirée de la mémoire durable.', {
                      tone: 'info',
                      onUndo: () => {
                        memoryNotesRef.current = snapshot;
                        setMemoryNotes(snapshot);
                        saveMemoryNotes(snapshot);
                      },
                    });
                  }}
                  contextPreview={contextPreviewText}
                  userProfile={userProfile}
                  onUpdateUserProfile={(patch) => {
                    handleUpdateUserProfile(patch);
                    pushHudLog('PROFIL', 'Préférences de civilité mises à jour', 'ok');
                  }}
                  adaIdentity={adaIdentity}
                  activeFaceUrl={activeFaceUrl}
                  onUpdateAdaIdentity={(patch) => {
                    handleUpdateAdaIdentity(patch);
                    if (patch.activeFaceId) {
                      lastSentContextRef.current = '';
                      pushHudLog('NEURAL', 'Changement de visage actif dans le noyau', 'ok');
                    }
                  }}
                  onAssimilateAdaFace={handleAssimilateAdaFace}
                  onDeleteAdaFace={handleDeleteAdaFace}
                  onExportZip={async () => {
                    pushHudLog('BACKUP', 'Création de l’archive ZIP…', 'active');
                    const { blob, filename, manifest } = await buildBackupZipBlob({
                      workspace: workspaceRef.current,
                      conversation: conversationRef.current,
                      memory: memoryNotesRef.current,
                    });
                    triggerBlobDownload(blob, filename);
                    pushHudLog('BACKUP', `${filename} (${manifest.counts.photos} photos)`, 'ok');
                    showToast('Sauvegarde ZIP générée.');
                    return `Archive ${filename} téléchargée : ${manifest.counts.projects} projet(s), ${manifest.counts.inventory} article(s), ${manifest.counts.photos} photo(s), ${manifest.counts.conversation} échange(s), ${manifest.counts.memory} note(s) mémoire.`;
                  }}
                  onImportBackupFile={async (file) => {
                    pushHudLog('BACKUP', `Vérification de ${file.name}…`, 'active');
                    const result = await restoreBackupFile(file);
                    setWorkspace(result.workspace);
                    setActiveProjectId(result.workspace.projects[0]?.id ?? null);
                    if (result.format === 'zip') {
                      conversationRef.current = result.conversation;
                      setConversation(result.conversation);
                      memoryNotesRef.current = result.memory;
                      setMemoryNotes(result.memory);
                      if (result.preferences?.hudOffsets) {
                        hudOffsetsRef.current = result.preferences.hudOffsets;
                        setHudOffsets(result.preferences.hudOffsets);
                        window.dispatchEvent(new Event('ada-hud-moved'));
                      }
                      if (result.preferences?.userProfile) {
                        userProfileRef.current = result.preferences.userProfile;
                        setUserProfile(result.preferences.userProfile);
                      }
                    }
                    lastSentContextRef.current = '';
                    const missingNote =
                      result.missingPhotoIds.length > 0
                        ? ` Attention : ${result.missingPhotoIds.length} référence(s) photo manquante(s).`
                        : '';
                    const integrityNote =
                      result.failedChecksums.length > 0
                        ? ` (${result.failedChecksums.length} empreinte(s) non concordante(s)).`
                        : result.verifiedChecksums > 0
                          ? ` Intégrité vérifiée (${result.verifiedChecksums} fichiers).`
                          : '';
                    const report =
                      result.format === 'zip'
                        ? `Restauration ZIP terminée : ${result.workspace.projects.length} projet(s), ${result.workspace.inventory.length} article(s), ${result.restoredPhotosCount} photo(s), ${result.conversation.length} échange(s), ${result.memory.length} note(s) mémoire.${integrityNote}${missingNote}`
                        : `Ancien export JSON restauré : ${result.workspace.projects.length} projet(s), ${result.workspace.inventory.length} article(s).${missingNote}`;
                    pushHudLog('BACKUP', 'Restauration intégrale vérifiée', 'ok');
                    showToast('Sauvegarde restaurée.', {
                      tone: result.missingPhotoIds.length > 0 ? 'info' : 'success',
                    });
                    return report;
                  }}
                  onReset={async () => {
                    clearWorkspaceStorage();
                    clearMemoryNotes();
                    await clearAllPhotos();
                    conversationRef.current = [];
                    setConversation([]);
                    memoryNotesRef.current = [];
                    setMemoryNotes([]);
                    setWorkspace(createEmptyWorkspace());
                    setActiveProjectId(null);
                    setOverlay('none');
                    lastSentContextRef.current = '';
                    pushHudLog('SYS', 'Espace local réinitialisé', 'warn');
                    showToast('Données locales effacées.', { tone: 'info' });
                  }}
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Panneau de clarification flottant au-dessus de la barre de commande */}
      {aiStage === 'clarifying' && questions.length > 0 ? (
        <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-40 max-h-[calc(100dvh-10rem)] w-[calc(100vw-1.5rem)] max-w-[640px] -translate-x-1/2 overflow-y-auto rounded-2xl border border-[#2DD4BF]/55 bg-[#051820]/95 p-4 shadow-[0_0_40px_rgba(20,184,166,0.28)] backdrop-blur-xl sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#CCFBF1]">
                Quelques précisions avant de générer le plan
              </h3>
              {clarifyReason ? (
                <p className="mt-0.5 text-xs text-[#99F6E4]/70">{clarifyReason}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => {
                setAiStage('idle');
                setQuestions([]);
              }}
              className="text-[#94A3B8] hover:text-white"
              aria-label="Fermer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 space-y-2.5 max-h-56 overflow-y-auto pr-1">
            {questions.map((q, idx) => (
              <div key={q.id}>
                <label className="mb-1 block text-xs font-medium text-[#E2E8F0]">
                  {idx + 1}. {q.question}
                </label>
                <input
                  type="text"
                  value={q.answer}
                  onChange={(e) => {
                    const val = e.target.value;
                    setQuestions((prev) =>
                      prev.map((item) => (item.id === q.id ? { ...item, answer: val } : item)),
                    );
                  }}
                  placeholder={`Ex. : ${q.suggestion}`}
                  className="h-8 w-full rounded border border-[#2DD4BF]/30 bg-[#020B0F] px-2.5 text-xs text-[#ECFEFF] placeholder:text-[#5EEAD4]/40 focus:border-[#2DD4BF] focus:outline-none"
                />
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void generateNewProject(pendingIdea, [])}
              className="h-8 rounded border border-white/15 bg-white/5 px-3 text-xs text-[#CBD5E1] hover:bg-white/10"
            >
              Passer
            </button>
            <button
              type="button"
              onClick={() => void generateNewProject(pendingIdea, questions)}
              className="h-8 rounded border border-[#2DD4BF] bg-[#0D9488]/75 px-4 text-xs font-semibold text-[#CCFBF1] hover:bg-[#0D9488]"
            >
              Générer le plan
            </button>
          </div>
        </div>
      ) : null}

      {/* Alerte d'erreur réseau compacte */}
      {aiError ? (
        <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100vw-1.5rem)] max-w-[580px] -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-[#F87171]/50 bg-[#2C0B0E]/95 px-4 py-2.5 text-xs text-[#FECACA] backdrop-blur-md">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#F87171]" />
            {aiError}
          </span>
          {lastFailedAction ? (
            <button
              type="button"
              onClick={() =>
                lastFailedAction === 'plan'
                  ? void generateNewProject(pendingIdea, questions)
                  : void handleSendCommand(pendingIdea || command)
              }
              className="inline-flex shrink-0 items-center gap-1 rounded border border-[#F87171]/40 bg-white/10 px-2 py-1 text-[11px] font-medium text-white"
            >
              <RotateCcw className="h-3 w-3" /> Réessayer
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Transcription discrète de votre voix sur desktop (sur mobile, déjà affichée sous la sphère) */}
      {live.isActive && live.inputTranscript.trim() && !typingMode ? (
        <div className="pointer-events-none fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-1/2 z-40 hidden max-w-[560px] -translate-x-1/2 truncate rounded-full bg-[#031218]/75 px-3 py-1 text-[11px] text-[#99F6E4]/85 backdrop-blur-sm lg:block">
          « {live.inputTranscript.trim().slice(-95)} »
        </div>
      ) : null}

      {/* Capsule vocale / sous-titre flottante en bas (discussion directe avec repli texte discret) */}
      {typingMode ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendCommand();
          }}
          className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100vw-1.25rem)] max-w-[600px] -translate-x-1/2 items-center gap-2 rounded-full border border-[#38BDF8]/45 bg-[#0A2533]/96 px-2 py-1.5 shadow-[0_0_24px_rgba(14,165,233,0.2)] lg:bg-[#0A2533]/88 lg:backdrop-blur-xl focus-within:border-[#5EEAD4]"
        >
          <button
            type="button"
            onClick={() => setTypingMode(false)}
            title="Revenir au mode vocal"
            aria-label="Revenir au mode vocal"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#99F6E4]/85 transition-colors hover:bg-white/10 hover:text-white sm:h-9 sm:w-9"
          >
            <Mic className="h-4 w-4" aria-hidden="true" />
          </button>

          <input
            type="text"
            autoFocus
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            disabled={aiStage === 'generating'}
            placeholder={
              live.isActive
                ? 'Écrivez un message à Astra…'
                : 'Décrivez une idée ou une modification…'
            }
            className="h-10 min-w-0 flex-1 bg-transparent px-1 text-left text-base text-[#ECFEFF] placeholder:text-[#BAE6FD]/70 focus:outline-none sm:h-9 sm:text-[13px]"
          />

          <button
            type="submit"
            disabled={
              aiStage === 'generating' ||
              (live.isActive ? command.trim().length < 1 : command.trim().length < 4)
            }
            aria-label="Envoyer à Astra"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#2DD4BF]/85 text-[#031015] transition-colors hover:bg-[#5EEAD4] disabled:bg-white/10 disabled:text-[#94A3B8] sm:h-9 sm:w-9"
          >
            {aiStage === 'generating' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </form>
      ) : (
        <div
          className={`fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100vw-1.25rem)] max-w-[640px] -translate-x-1/2 items-center gap-1 rounded-full border px-2 py-1.5 transition-colors duration-200 sm:gap-2 sm:px-2.5 sm:py-2 lg:backdrop-blur-2xl ${
            live.status === 'speaking'
              ? 'border-[#5EEAD4]/80 bg-gradient-to-r from-[#062430]/96 via-[#0A3240]/96 to-[#062430]/96 shadow-[0_8px_36px_rgba(0,0,0,0.45),0_0_34px_rgba(45,212,191,0.34),inset_0_1px_0_rgba(204,251,241,0.24)]'
              : live.isActive
                ? 'border-[#38BDF8]/65 bg-gradient-to-r from-[#051C28]/96 via-[#092A3A]/96 to-[#051C28]/96 shadow-[0_8px_34px_rgba(0,0,0,0.45),0_0_28px_rgba(56,189,248,0.26),inset_0_1px_0_rgba(186,230,253,0.18)]'
                : 'border-[#5EEAD4]/38 bg-gradient-to-r from-[#041720]/96 via-[#072430]/96 to-[#041720]/96 shadow-[0_8px_32px_rgba(0,0,0,0.45),0_0_24px_rgba(20,184,166,0.18),inset_0_1px_0_rgba(153,246,228,0.14)]'
          }`}
        >
          <button
            type="button"
            onClick={() => void live.toggleVideo()}
            title={
              live.videoEnabled
                ? 'Couper la caméra en direct'
                : 'Activer la caméra pour qu’Astra vous voie'
            }
            aria-label={
              live.videoEnabled
                ? 'Couper la caméra en direct'
                : 'Activer la caméra en direct'
            }
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors sm:h-9 sm:w-9 ${
              live.videoEnabled
                ? 'bg-[#2DD4BF]/25 text-[#5EEAD4] shadow-[0_0_12px_rgba(45,212,191,0.45)]'
                : 'text-[#99F6E4]/80 hover:bg-white/10 hover:text-white'
            }`}
          >
            {live.videoEnabled ? (
              <VideoOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Video className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowScanModal(true)}
            title="Analyser une photo d’atelier"
            aria-label="Analyser une photo"
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#99F6E4]/80 transition-colors hover:bg-white/10 hover:text-white sm:inline-flex"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
          </button>

          {live.isActive && !live.muted && (live.status === 'speaking' || live.status === 'listening') ? (
            <span
              className="flex h-4 shrink-0 items-center gap-[3px] px-0.5 sm:px-1"
              aria-hidden="true"
            >
              {[0, 0.14, 0.28, 0.18, 0.08].map((delay, i) => (
                <span
                  key={i}
                  className={`ada-wave-bar w-[2.5px] rounded-full ${
                    live.status === 'speaking' ? 'bg-[#5EEAD4]' : 'bg-[#38BDF8]'
                  }`}
                  style={{
                    height: i === 2 ? '14px' : i === 1 || i === 3 ? '10px' : '7px',
                    animationDelay: `${delay}s`,
                  }}
                />
              ))}
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => {
              if (!live.isActive) {
                handleToggleLiveVoice();
              }
            }}
            className="min-w-0 flex-1 truncate px-1 text-center text-xs leading-snug text-[#ECFEFF]/95 sm:px-1.5 sm:text-[13px]"
          >
            {live.reconnectingAttempt > 0
              ? `Reconnexion en cours (${live.reconnectingAttempt}/2)…`
              : live.status === 'connecting'
                ? live.connectionPhase === 'mic'
                  ? 'Ouverture du micro…'
                  : live.connectionPhase === 'ticket'
                    ? 'Vérification sécurisée…'
                    : live.connectionPhase === 'websocket'
                      ? 'Ouverture du canal vocal…'
                      : 'Connexion à Astra…'
                : live.status === 'error' && live.error
                  ? live.error
                  : live.status === 'thinking' || aiStage === 'generating'
                    ? 'Je prépare cela…'
                    : pendingValidation
                      ? 'Dites oui ou validez à l’écran.'
                      : live.outputTranscript.trim()
                        ? live.outputTranscript.trim().slice(-115)
                        : live.isActive
                          ? live.muted
                            ? 'Micro coupé.'
                            : 'Je vous écoute…'
                          : live.disconnectedByVoice
                            ? 'Déconnectée — touchez pour reprendre.'
                            : 'Touchez pour réactiver Astra.'}
          </button>

          <button
            type="button"
            onClick={() => setTypingMode(true)}
            title="Écrire à la place"
            aria-label="Écrire à la place"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#99F6E4]/65 transition-colors hover:bg-white/10 hover:text-white sm:h-9 sm:w-9"
          >
            <Keyboard className="h-4 w-4" aria-hidden="true" />
          </button>

          {live.isActive ? (
            <>
              <button
                type="button"
                onClick={live.toggleMute}
                title={live.muted ? 'Réactiver le micro' : 'Couper le micro'}
                aria-label={live.muted ? 'Réactiver le micro' : 'Couper le micro'}
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors sm:h-9 sm:w-9 ${
                  live.muted
                    ? 'bg-[#F59E0B]/25 text-[#FDE68A]'
                    : 'bg-white/10 text-[#CCFBF1] hover:bg-white/20'
                }`}
              >
                {live.muted ? (
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Mic className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={handleToggleLiveVoice}
                title="Terminer la discussion"
                aria-label="Terminer la discussion"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EF4444]/85 text-white transition-colors hover:bg-[#F87171] sm:h-9 sm:w-9"
              >
                <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleToggleLiveVoice}
              title="Discuter avec Astra"
              aria-label="Discuter avec Astra"
              className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#5EEAD4] to-[#0D9488] text-[#031015] shadow-[0_0_18px_rgba(45,212,191,0.65)] transition-transform duration-200 hover:scale-105 hover:from-[#99F6E4] hover:to-[#14B8A6] sm:h-9 sm:w-9"
            >
              <span
                className="ada-ring-ping pointer-events-none absolute inset-0 rounded-full border border-[#5EEAD4]/75"
                aria-hidden="true"
              />
              <Mic className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {live.videoEnabled && live.videoStream ? (
        <LiveCameraPreview
          stream={live.videoStream}
          facingMode={live.facingMode}
          cameraLabel={live.activeCameraLabel}
          onSwitchCamera={() => void live.switchCamera()}
          onClose={() => void live.toggleVideo(false)}
        />
      ) : null}

      {showScanModal ? (
        <PhotoScanModal
          categories={allCategories}
          preferredCameraId={live.selectedCameraId}
          onClose={() => setShowScanModal(false)}
          onCommitItems={handleAddInventoryItems}
        />
      ) : null}

      {pendingValidation ? (
        <AdaValidationPopup
          validation={pendingValidation}
          categories={allCategories}
          busy={aiStage === 'generating'}
          onConfirm={(payload) => void executeConfirmedValidation(payload)}
          onCancel={() => {
            const cancelledKind = pendingValidation.kind;
            setPendingValidation(null);
            appendConversationMessage('ada', `Action annulée par l’utilisateur (${cancelledKind}).`);
            showToast('Action annulée.', { tone: 'info' });
          }}
        />
      ) : null}

      {authState === 'checking' ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#03090E]/94 p-6 backdrop-blur-xl">
          <div className="hud-panel max-w-sm rounded-2xl border border-[#2DD4BF]/35 bg-[#04161F]/95 px-6 py-5 text-center shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
            {authCheckError ? (
              <div className="space-y-3">
                <p className="text-sm font-medium text-[#FECACA]">{authCheckError}</p>
                <button
                  type="button"
                  onClick={() => void checkAuthStatus()}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-[#5EEAD4] bg-[#0D9488]/80 px-4 text-xs font-semibold text-[#F0FDFA] hover:bg-[#14B8A6]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Réessayer
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2.5 text-sm text-[#CCFBF1]">
                <Loader2 className="h-4 w-4 animate-spin text-[#5EEAD4]" aria-hidden="true" />
                <span>Initialisation sécurisée…</span>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {authState === 'setup' || authState === 'login' ? (
        <AuthGate
          mode={authState}
          envManaged={authEnvManaged}
          onAuthenticated={(nextQuota, envManagedFlag) => {
            if (nextQuota) setQuota(nextQuota);
            if (typeof envManagedFlag === 'boolean') setAuthEnvManaged(envManagedFlag);
            pushHudLog('AUTH', `${getFrenchGreeting(userProfileRef.current)} — session ouverte`, 'ok');
            setAuthState('authenticated');
          }}
        />
      ) : null}

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
