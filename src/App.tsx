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
  type ProjectIdea,
  type ProjectRecord,
  type ProjectVersionSnapshot,
} from './types/ada';
import {
  apiClarifyProject,
  apiGenerateProjectPlan,
  apiReviseProjectPlan,
  ClientApiError,
} from './lib/api';
import { useAdaLive, type AdaLiveToolCall } from './lib/useAdaLive';
import {
  buildComparisonRows,
  projectToMarkdown,
  slugifyFilename,
  triggerFileDownload,
} from './lib/matching';
import {
  clearConversationHistory,
  clearHudOffsets,
  clearWorkspaceStorage,
  createEmptyWorkspace,
  createId,
  formatConversationMemoryForPrompt,
  loadConversationHistory,
  loadHudOffsets,
  loadProjectDraft,
  loadWorkspace,
  saveConversationHistory,
  saveHudOffsets,
  saveProjectDraft,
  saveWorkspace,
  type HudNodeId,
  type HudNodeOffsets,
} from './lib/storage';
import { clearAllPhotos } from './lib/photoDb';
import { HexBackground } from './components/HexBackground';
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
  const [conversation, setConversation] = useState<ConversationMessage[]>(() => loadConversationHistory());
  const conversationRef = useRef<ConversationMessage[]>(conversation);
  const [hudOffsets, setHudOffsets] = useState<HudNodeOffsets>(() => loadHudOffsets());
  const [draggingNodeId, setDraggingNodeId] = useState<HudNodeId | null>(null);
  const hudOffsetsRef = useRef<HudNodeOffsets>(hudOffsets);
  const draggingCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    conversationRef.current = conversation;
    saveConversationHistory(conversation);
  }, [conversation]);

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
        zIndex: isDragged ? 32 : undefined,
        transition: isDragged ? 'none' : 'transform 320ms cubic-bezier(0.16, 1, 0.3, 1)',
      };
    },
    [hudOffsets, draggingNodeId],
  );

  const startHudDrag = useCallback((id: HudNodeId, event: ReactPointerEvent<HTMLDivElement>) => {
    if (typeof window === 'undefined' || window.innerWidth < 1024) return;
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
    const minX = startOff.x + (16 - startRect.left);
    const maxX = startOff.x + (vw - 16 - startRect.right);
    const minY = startOff.y + (108 - startRect.top);
    const maxY = startOff.y + (vh - 88 - startRect.bottom);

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
    const memoryBlock = formatConversationMemoryForPrompt(conversationRef.current);

    if (!proj) {
      return [
        `Aucun projet actif. ${ws.projects.length} projet(s) enregistré(s). Inventaire local : ${ws.inventory.length} référence(s)${invSample ? ` (${invSample})` : ''}.`,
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

      if (call.name === 'se_deconnecter') {
        requestGracefulStopRef.current?.(true);
        return {
          ok: true,
          message:
            'Déconnexion en attente : réponds maintenant à l’oral par une courte phrase naturelle comme « Ok, d’accord, pas de souci, à bientôt ! ». La connexion se coupera juste après que tu auras fini de parler.',
        };
      }

      return { ok: false, error: `Outil inconnu : ${call.name}` };
    },
    [appendConversationMessage, showToast],
  );

  const live = useAdaLive({
    getContextSummary: buildContextSummary,
    onToolCall: handleLiveToolCall,
    onTurnMessage: appendConversationMessage,
  });

  useEffect(() => {
    toggleVideoRef.current = live.toggleVideo;
  }, [live.toggleVideo]);

  useEffect(() => {
    requestGracefulStopRef.current = live.requestGracefulStop;
  }, [live.requestGracefulStop]);

  // Démarrage automatique du micro et de la caméra dès l'ouverture (sans clic requis)
  useEffect(() => {
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    void live.start({ withVideo: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (live.disconnectedByVoice) {
      showToast('Ada s’est déconnectée.', { tone: 'info' });
    }
  }, [live.disconnectedByVoice, showToast]);

  useEffect(() => {
    if (live.error) {
      showToast(live.error, { tone: 'error' });
    }
  }, [live.error, showToast]);

  useEffect(() => {
    if (live.videoError) {
      showToast(live.videoError, { tone: 'error' });
    }
  }, [live.videoError, showToast]);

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
      void live.start({ withVideo: true });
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
              note: 'Plan initial généré par Ada',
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
        showToast(`Projet « ${created.title} » initialisé.`);
        return created;
      } catch (err) {
        setAiError(
          err instanceof ClientApiError
            ? err.message
            : 'Impossible de créer le plan. Votre saisie est conservée.',
        );
        setLastFailedAction('plan');
        setAiStage(qa.length > 0 ? 'clarifying' : 'idle');
        return null;
      }
    },
    [showToast],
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
        saveProjectDraft({
          idea,
          clarifications: qs,
          step: 'clarify',
          updatedAt: new Date().toISOString(),
        });
      } else {
        await generateNewProject(idea, []);
      }
    } catch (err) {
      setAiError(
        err instanceof ClientApiError
          ? err.message
          : 'Connexion instable. Votre idée est conservée.',
      );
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
      }
    },
    [appendConversationMessage, showToast],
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
          <HolographicSphere state={hologramState} energyRef={live.energyRef} />
          {overlay === 'none' ? (
            <button
              type="button"
              onClick={handleToggleLiveVoice}
              aria-label={
                live.isActive
                  ? 'Arrêter la discussion vocale avec Ada'
                  : 'Commencer à discuter avec Ada'
              }
              title={
                live.isActive
                  ? 'Cliquer pour terminer la discussion vocale'
                  : 'Cliquer pour parler à Ada'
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

      {/* Indicateur discret en haut à gauche sur grand écran (sur mobile, l'état est affiché dans la capsule du bas) */}
      {(live.isActive || aiStage === 'generating') ? (
        <div className="fixed left-5 top-4 z-40 hidden text-xs font-medium tracking-wide text-[#CCFBF1]/90 lg:block">
          {aiStage === 'generating' || live.status === 'thinking'
            ? 'Analyse en cours…'
            : live.status === 'connecting'
              ? 'Connexion vocale…'
              : live.muted
                ? live.videoEnabled
                  ? 'Micro coupé · Vision active'
                  : 'Micro coupé'
                : live.status === 'speaking'
                  ? live.videoEnabled
                    ? 'Ada parle · Vision active'
                    : 'Ada parle…'
                  : live.videoEnabled
                    ? 'À l’écoute · Vision active'
                    : 'Voix détectée…'}
        </div>
      ) : null}

      {/* Titre projet orbital centré + timeline 5 nœuds (sans barre de navigation web) */}
      <div className="fixed inset-x-0 top-0 z-30 flex flex-col items-center px-14 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-20 sm:pt-4">
        <div className="flex w-full max-w-[680px] flex-nowrap items-center justify-center gap-2 sm:gap-2.5">
          <div className="relative min-w-0">
            <button
              type="button"
              onClick={() => setProjectMenuOpen((p) => !p)}
              className="inline-flex max-w-full items-center gap-1 text-sm tracking-tight sm:gap-1.5 sm:text-2xl"
            >
              <span className="hidden font-normal text-[#CCFBF1]/70 sm:inline">Projets /</span>
              <span className="max-w-[40vw] truncate font-display font-bold text-[#F0FDFA] sm:max-w-[380px]">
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
            className={`whitespace-nowrap rounded-lg border px-3.5 py-1.5 text-xs font-semibold tracking-wide backdrop-blur-md transition-all duration-200 ${
              overlay === 'inventaire'
                ? 'border-[#5EEAD4] bg-[#0D9488]/70 text-white shadow-[0_0_20px_rgba(45,212,191,0.4)]'
                : 'border-[#5EEAD4]/50 bg-[#05232F]/75 text-[#CCFBF1] shadow-[0_0_16px_rgba(14,165,233,0.18)] hover:border-[#5EEAD4] hover:bg-[#0B3D4D]/90'
            }`}
          >
            Inventaire
          </button>
        </div>

        {/* Timeline orbitale connectée : toujours visible sur desktop, masquée sur mobile tant qu'aucun projet n'est ouvert */}
        <div
          className={`no-scrollbar mt-2.5 max-w-[calc(100vw-1.5rem)] items-center overflow-x-auto rounded-full border border-[#5EEAD4]/15 bg-[#03131A]/55 px-2.5 py-1.5 backdrop-blur-md sm:mt-3 sm:px-3 ${
            activeProject ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {TIMELINE_NODES.map((node, idx) => {
            const isSelected = activeNode === node.id && overlay !== 'inventaire' && overlay !== 'parametres';
            const selectedIdx = TIMELINE_NODES.findIndex((n) => n.id === activeNode);
            const litBridge = idx < selectedIdx && overlay !== 'inventaire' && overlay !== 'parametres';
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
        className="group fixed right-3 top-[max(0.7rem,env(safe-area-inset-top))] z-40 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#2DD4BF]/50 bg-[#051F28]/78 text-[#CCFBF1] shadow-[0_0_24px_rgba(20,184,166,0.22)] backdrop-blur-xl transition-all duration-200 hover:border-[#5EEAD4] hover:bg-[#0B3946] hover:text-white sm:right-5 sm:top-5 sm:h-12 sm:w-12"
        aria-label={overlay !== 'none' ? 'Revenir à l’aperçu' : 'Changer de projet'}
        title={overlay !== 'none' ? 'Fermer le panneau' : 'Projets'}
      >
        <span
          className="ada-spin-slow pointer-events-none absolute -inset-1 rounded-full border border-dashed border-[#5EEAD4]/35 opacity-75 transition-opacity group-hover:opacity-100 sm:-inset-1.5"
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
        className={`group fixed left-3 top-[max(0.7rem,env(safe-area-inset-top))] z-40 inline-flex h-10 w-10 items-center justify-center rounded-full border shadow-[0_0_24px_rgba(20,184,166,0.2)] backdrop-blur-xl transition-all duration-200 sm:left-5 sm:top-5 sm:h-12 sm:w-12 lg:bottom-5 lg:left-auto lg:right-5 lg:top-auto ${
          overlay === 'parametres'
            ? 'border-[#5EEAD4] bg-[#0D9488]/65 text-white shadow-[0_0_28px_rgba(45,212,191,0.45)]'
            : 'border-[#2DD4BF]/50 bg-[#051F28]/78 text-[#99F6E4] hover:border-[#5EEAD4] hover:bg-[#0B3946] hover:text-white'
        }`}
      >
        <span
          className="ada-spin-slow pointer-events-none absolute -inset-1 rounded-full border border-dashed border-[#5EEAD4]/35 opacity-75 transition-opacity group-hover:opacity-100 sm:-inset-1.5"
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
            {aiStage === 'generating' || live.status === 'thinking'
              ? 'Analyse en cours'
              : live.status === 'connecting'
                ? 'Connexion vocale'
                : pendingValidation
                  ? 'Validation requise'
                  : live.isActive
                    ? live.muted
                      ? 'Micro coupé'
                      : live.status === 'speaking'
                        ? 'Ada parle'
                        : 'À l’écoute'
                    : live.disconnectedByVoice
                      ? 'En veille'
                      : 'Prête'}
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
                    : 'Décrivez votre idée dans la barre ci-dessous : Ada pose des questions si besoin puis structure votre projet.'}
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
                    Aucun plan actif. Parlez ou écrivez votre idée à Ada pour générer un plan structuré.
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
          <div className="ada-overlay-in hud-panel relative max-h-full w-full max-w-5xl overflow-hidden bg-gradient-to-br from-[#06212C]/92 via-[#04141C]/92 to-[#031018]/94 shadow-[0_20px_70px_rgba(0,0,0,0.65),0_0_50px_rgba(20,184,166,0.22)] backdrop-blur-2xl">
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
                  hasCustomLayout={hasCustomLayout}
                  onResetLayout={resetAllHudNodes}
                  conversationCount={conversation.length}
                  onClearConversation={() => {
                    const snapshot = conversationRef.current;
                    clearConversationHistory();
                    conversationRef.current = [];
                    setConversation([]);
                    lastSentContextRef.current = '';
                    showToast('Mémoire de conversation effacée.', {
                      tone: 'info',
                      onUndo: () => {
                        conversationRef.current = snapshot;
                        setConversation(snapshot);
                        saveConversationHistory(snapshot);
                        lastSentContextRef.current = '';
                      },
                    });
                  }}
                  onImport={(data) => {
                    setWorkspace(data);
                    setActiveProjectId(data.projects[0]?.id ?? null);
                    showToast('Sauvegarde JSON importée.');
                  }}
                  onReset={async () => {
                    clearWorkspaceStorage();
                    await clearAllPhotos();
                    conversationRef.current = [];
                    setConversation([]);
                    setWorkspace(createEmptyWorkspace());
                    setActiveProjectId(null);
                    setOverlay('none');
                    lastSentContextRef.current = '';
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
          className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100vw-1.25rem)] max-w-[600px] -translate-x-1/2 items-center gap-2 rounded-full border border-[#38BDF8]/40 bg-[#0A2533]/88 px-2 py-1.5 shadow-[0_0_24px_rgba(14,165,233,0.2)] backdrop-blur-xl focus-within:border-[#5EEAD4]"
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
                ? 'Écrivez un message à Ada…'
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
            aria-label="Envoyer à Ada"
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
          className={`fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100vw-1.25rem)] max-w-[640px] -translate-x-1/2 items-center gap-1 rounded-full border px-2 py-1.5 backdrop-blur-2xl transition-all duration-200 sm:gap-2 sm:px-2.5 sm:py-2 ${
            live.status === 'speaking'
              ? 'border-[#5EEAD4]/80 bg-gradient-to-r from-[#062430]/92 via-[#0A3240]/94 to-[#062430]/92 shadow-[0_8px_36px_rgba(0,0,0,0.45),0_0_34px_rgba(45,212,191,0.34),inset_0_1px_0_rgba(204,251,241,0.24)]'
              : live.isActive
                ? 'border-[#38BDF8]/65 bg-gradient-to-r from-[#051C28]/92 via-[#092A3A]/92 to-[#051C28]/92 shadow-[0_8px_34px_rgba(0,0,0,0.45),0_0_28px_rgba(56,189,248,0.26),inset_0_1px_0_rgba(186,230,253,0.18)]'
                : 'border-[#5EEAD4]/38 bg-gradient-to-r from-[#041720]/90 via-[#072430]/92 to-[#041720]/90 shadow-[0_8px_32px_rgba(0,0,0,0.45),0_0_24px_rgba(20,184,166,0.18),inset_0_1px_0_rgba(153,246,228,0.14)]'
          }`}
        >
          <button
            type="button"
            onClick={() => void live.toggleVideo()}
            title={
              live.videoEnabled
                ? 'Couper la caméra en direct'
                : 'Activer la caméra pour qu’Ada vous voie'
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
            {live.status === 'connecting'
              ? 'Connexion avec Ada…'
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
                        : 'Touchez pour réactiver Ada.'}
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
              title="Discuter avec Ada"
              aria-label="Discuter avec Ada"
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

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
