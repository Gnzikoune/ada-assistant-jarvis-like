import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUp,
  Camera,
  FolderKanban,
  Loader2,
  Mic,
  MicOff,
  Package,
  RotateCcw,
} from 'lucide-react';
import type {
  ClarificationQuestion,
  InventoryItem,
  ProjectRecord,
  ShoppingListEntryState,
  WorkspaceView,
} from '../types/ada';
import { apiClarifyProject, apiGenerateProjectPlan, ClientApiError } from '../lib/api';
import { buildComparisonRows } from '../lib/matching';
import { createId, loadProjectDraft, saveProjectDraft } from '../lib/storage';
import { AdaCore, type AdaCoreState } from './AdaCore';

interface AssistantHomeProps {
  projects: ProjectRecord[];
  inventory: InventoryItem[];
  shoppingState: Record<string, ShoppingListEntryState>;
  onCreateProject: (project: ProjectRecord) => void;
  onSelectProject: (projectId: string) => void;
  onCompareProject: (projectId: string) => void;
  onOpenScanModal: () => void;
  onNavigate: (view: WorkspaceView) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

const QUICK_PROMPTS = [
  'Je veux un petit moteur avec une hélice et un bouton',
  'Lampe de bureau LED réglable en USB',
  'Station météo avec écran température',
];

export function AssistantHome({
  projects,
  inventory,
  shoppingState,
  onCreateProject,
  onSelectProject,
  onCompareProject,
  onOpenScanModal,
  onNavigate,
}: AssistantHomeProps) {
  const [input, setInput] = useState('');
  const [stage, setStage] = useState<'idle' | 'clarifying' | 'generating' | 'done'>('idle');
  const [activeIdea, setActiveIdea] = useState('');
  const [clarifyReason, setClarifyReason] = useState('');
  const [questions, setQuestions] = useState<ClarificationQuestion[]>([]);
  const [createdProject, setCreatedProject] = useState<ProjectRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] = useState<'clarify' | 'plan' | null>(null);
  const [listening, setListening] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechCtor = useMemo<SpeechRecognitionCtor | null>(() => {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
  }, []);

  // Restauration éventuelle d'un brouillon interrompu
  useEffect(() => {
    const draft = loadProjectDraft();
    if (draft?.idea && !input) {
      setInput(draft.idea);
      if (draft.step === 'clarify' && draft.clarifications.length > 0) {
        setActiveIdea(draft.idea);
        setQuestions(draft.clarifications);
        setStage('clarifying');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const totalMissingAcrossLatest = useMemo(() => {
    const latest = projects[0];
    if (!latest) return 0;
    return buildComparisonRows(latest, inventory, shoppingState).filter(
      (r) => r.missingQty > 0,
    ).length;
  }, [projects, inventory, shoppingState]);

  const totalStockUnits = useMemo(
    () => inventory.reduce((sum, item) => sum + Math.max(0, item.quantity), 0),
    [inventory],
  );

  const coreState: AdaCoreState = useMemo(() => {
    if (error) return 'error';
    if (listening) return 'listening';
    if (stage === 'generating') return 'thinking';
    if (stage === 'done') return 'ready';
    return 'idle';
  }, [error, listening, stage]);

  const toggleVoiceInput = () => {
    if (!speechCtor) {
      setError('La dictée vocale n’est pas disponible dans ce navigateur.');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    try {
      const recognition = new speechCtor();
      recognition.lang = 'fr-FR';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
          setError(null);
        }
      };
      recognition.onerror = () => {
        setListening(false);
      };
      recognition.onend = () => {
        setListening(false);
      };
      recognitionRef.current = recognition;
      setListening(true);
      setError(null);
      recognition.start();
    } catch {
      setListening(false);
      setError('Impossible d’activer le microphone pour la dictée.');
    }
  };

  const generatePlanNow = async (
    ideaText: string,
    qa: ClarificationQuestion[],
  ) => {
    setStage('generating');
    setError(null);
    setLastFailedAction(null);
    saveProjectDraft({
      idea: ideaText,
      clarifications: qa,
      step: 'clarify',
      updatedAt: new Date().toISOString(),
    });

    try {
      const plan = await apiGenerateProjectPlan(
        ideaText,
        qa.map((q) => ({ question: q.question, answer: q.answer })),
      );
      const now = new Date().toISOString();
      const phases = plan.phases.map((phase, idx) => ({
        id: createId('phase'),
        order: idx + 1,
        title: phase.title,
        objective: phase.objective,
        estimatedDuration: phase.estimatedDuration || 'À estimer',
        tasks: (phase.tasks ?? []).map((t) => ({
          id: createId('task'),
          text: t,
          done: false,
        })),
      }));
      const parts = plan.parts.map((part) => ({
        id: createId('part'),
        name: part.name,
        quantity: Math.max(1, Math.round(Number(part.quantity) || 1)),
        role: part.role,
        category: part.category || 'Autre',
        linkedInventoryId: null,
      }));
      const project: ProjectRecord = {
        id: createId('proj'),
        title: plan.title || ideaText.slice(0, 48),
        description: ideaText.trim(),
        status: 'brouillon',
        createdAt: now,
        updatedAt: now,
        clarifications: qa,
        currentVersion: 1,
        summary: plan.summary || '',
        assumptions: Array.isArray(plan.assumptions) ? plan.assumptions : [],
        phases,
        parts,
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

      onCreateProject(project);
      setCreatedProject(project);
      setQuestions([]);
      setInput('');
      setClarifyReason('');
      saveProjectDraft(null);
      setStage('done');
    } catch (err) {
      setError(
        err instanceof ClientApiError
          ? err.message
          : 'Impossible de générer le plan. Votre idée est conservée.',
      );
      setLastFailedAction('plan');
      setStage(qa.length > 0 ? 'clarifying' : 'idle');
    }
  };

  const handleSubmitIdea = async (customText?: string) => {
    const ideaText = (customText ?? input).trim();
    if (ideaText.length < 4) {
      setError('Décrivez votre idée en quelques mots avant de l’envoyer à Ada.');
      return;
    }

    setActiveIdea(ideaText);
    setCreatedProject(null);
    setError(null);
    setLastFailedAction(null);
    setStage('generating');

    saveProjectDraft({
      idea: ideaText,
      clarifications: [],
      step: 'idea',
      updatedAt: new Date().toISOString(),
    });

    try {
      const result = await apiClarifyProject(ideaText);
      if (result.needsClarification && result.questions.length > 0) {
        const nextQuestions = result.questions.slice(0, 4).map((q) => ({
          id: createId('q'),
          question: q.question,
          suggestion: q.suggestion,
          answer: '',
        }));
        setClarifyReason(result.reason);
        setQuestions(nextQuestions);
        setStage('clarifying');
        saveProjectDraft({
          idea: ideaText,
          clarifications: nextQuestions,
          step: 'clarify',
          updatedAt: new Date().toISOString(),
        });
      } else {
        await generatePlanNow(ideaText, []);
      }
    } catch (err) {
      setError(
        err instanceof ClientApiError
          ? err.message
          : 'Connexion instable. Votre saisie est conservée.',
      );
      setLastFailedAction('clarify');
      setStage('idle');
    }
  };

  const handleRetry = () => {
    if (lastFailedAction === 'plan') {
      void generatePlanNow(activeIdea || input.trim(), questions);
    } else {
      void handleSubmitIdea(activeIdea || input.trim());
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-4xl flex-col items-center justify-center py-4 sm:py-8">
      {/* Présence centrale d'Ada */}
      <div className="flex flex-col items-center text-center">
        <AdaCore state={coreState} size="lg" />

        <h1 className="mt-5 font-display text-3xl font-semibold tracking-tight text-[#F8FAFC] sm:text-4xl text-balance">
          {stage === 'generating'
            ? 'Je structure votre projet…'
            : stage === 'clarifying'
              ? 'Quelques précisions avant de commencer'
              : stage === 'done' && createdProject
                ? 'Votre plan est prêt'
                : 'Que construisons-nous aujourd’hui ?'}
        </h1>

        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#94A3B8] sm:text-[15px]">
          {stage === 'generating'
            ? 'Analyse des besoins, découpage en phases et préparation de la liste de pièces.'
            : stage === 'clarifying'
              ? clarifyReason || 'Répondez brièvement pour éviter toute approximation.'
              : stage === 'done' && createdProject
                ? `${createdProject.title} · ${createdProject.phases.length} phases · ${createdProject.parts.length} pièces`
                : 'Décrivez une idée de projet en français ou analysez une photo de vos pièces pour mettre votre inventaire à jour.'}
        </p>
      </div>

      {/* Message d'erreur clair avec conservation du brouillon */}
      {error ? (
        <div className="mt-6 flex w-full max-w-2xl items-start justify-between gap-3 rounded-xl border border-[#F87171]/35 bg-[#450A0A]/50 px-4 py-3 text-sm text-[#FECACA]">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" aria-hidden="true" />
            <span>{error}</span>
          </div>
          {lastFailedAction ? (
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#F87171]/40 bg-[#7F1D1D]/40 px-2.5 py-1 text-xs font-medium text-[#FEE2E2] hover:bg-[#7F1D1D]/70"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Réessayer
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Barre de commande centrale (mode veille / après création) */}
      {(stage === 'idle' || stage === 'done') ? (
        <div className="mt-7 w-full max-w-2xl space-y-4">
          {stage === 'done' && createdProject ? (
            <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-[#34D399]/30 bg-[#0B1726]/90 px-5 py-4 backdrop-blur-md">
              <button
                type="button"
                onClick={() => onSelectProject(createdProject.id)}
                className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] transition-colors hover:bg-[#7DD3FC]"
              >
                Ouvrir le plan
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onCompareProject(createdProject.id)}
                className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg border border-[#38BDF8]/30 bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#E2E8F0] transition-colors hover:border-[#38BDF8]/60 hover:text-white"
              >
                Comparer au stock
              </button>
              <button
                type="button"
                onClick={() => {
                  setStage('idle');
                  setCreatedProject(null);
                  setActiveIdea('');
                }}
                className="whitespace-nowrap px-3 py-2 text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                Nouvelle idée
              </button>
            </div>
          ) : null}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSubmitIdea();
            }}
            className="flex items-center gap-2 rounded-2xl border border-[#38BDF8]/25 bg-[#0B1322]/90 p-2 shadow-[0_0_40px_rgba(14,165,233,0.08)] backdrop-blur-md transition-colors focus-within:border-[#38BDF8]/65"
          >
            <button
              type="button"
              onClick={onOpenScanModal}
              title="Analyser une photo ou ouvrir la webcam"
              aria-label="Analyser une photo de pièces"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[#94A3B8] transition-colors hover:bg-[#1E293B] hover:text-[#38BDF8]"
            >
              <Camera className="h-5 w-5" aria-hidden="true" />
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Décrivez votre projet à Ada…"
              className="h-11 min-w-0 flex-1 bg-transparent px-1 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none sm:text-[15px]"
            />

            {speechCtor ? (
              <button
                type="button"
                onClick={toggleVoiceInput}
                title={listening ? 'Arrêter la dictée' : 'Dicter en français'}
                aria-label={listening ? 'Arrêter la dictée' : 'Dicter en français'}
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors ${
                  listening
                    ? 'bg-[#38BDF8]/20 text-[#7DD3FC]'
                    : 'text-[#94A3B8] hover:bg-[#1E293B] hover:text-[#F1F5F9]'
                }`}
              >
                {listening ? (
                  <MicOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Mic className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            ) : null}

            <button
              type="submit"
              disabled={input.trim().length < 4}
              aria-label="Envoyer à Ada"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#38BDF8] text-[#060B14] transition-colors hover:bg-[#7DD3FC] disabled:bg-[#1E293B] disabled:text-[#475569]"
            >
              <ArrowUp className="h-5 w-5" aria-hidden="true" />
            </button>
          </form>

          {/* Suggestions discrètes */}
          {stage === 'idle' ? (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setInput(prompt)}
                  className="rounded-lg border border-[#1E293B] bg-[#0B1220]/70 px-3 py-1.5 text-xs text-[#94A3B8] transition-colors hover:border-[#38BDF8]/40 hover:text-[#E2E8F0]"
                >
                  {prompt}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Questions de clarification intégrées */}
      {stage === 'clarifying' ? (
        <div className="mt-7 w-full max-w-2xl rounded-2xl border border-[#38BDF8]/25 bg-[#0B1322]/90 p-5 backdrop-blur-md sm:p-6">
          <div className="mb-4 border-b border-[#1E293B] pb-3">
            <p className="text-xs text-[#64748B]">Idée reçue</p>
            <p className="mt-1 text-sm font-medium text-[#E2E8F0]">{activeIdea}</p>
          </div>

          <div className="space-y-4">
            {questions.map((q, index) => (
              <div key={q.id} className="space-y-1.5">
                <label
                  htmlFor={`home-q-${q.id}`}
                  className="block text-sm font-medium text-[#F1F5F9]"
                >
                  {index + 1}. {q.question}
                </label>
                <input
                  id={`home-q-${q.id}`}
                  type="text"
                  value={q.answer}
                  onChange={(e) => {
                    const val = e.target.value;
                    setQuestions((prev) => {
                      const next = prev.map((item) =>
                        item.id === q.id ? { ...item, answer: val } : item,
                      );
                      saveProjectDraft({
                        idea: activeIdea,
                        clarifications: next,
                        step: 'clarify',
                        updatedAt: new Date().toISOString(),
                      });
                      return next;
                    });
                  }}
                  placeholder={`Ex. : ${q.suggestion}`}
                  className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
                />
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setStage('idle');
                setQuestions([]);
                setError(null);
              }}
              className="text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9]"
            >
              Modifier l’idée
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void generatePlanNow(activeIdea, [])}
                className="min-h-[40px] whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0F172A] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#334155] hover:text-white"
              >
                Passer les questions
              </button>
              <button
                type="button"
                onClick={() => void generatePlanNow(activeIdea, questions)}
                className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] hover:bg-[#7DD3FC]"
              >
                Générer le plan
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Indicateur sobre de génération */}
      {stage === 'generating' ? (
        <div className="mt-7 flex items-center gap-2.5 text-sm text-[#7DD3FC]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Communication avec Ada…</span>
        </div>
      ) : null}

      {/* Résumé discret des vraies données locales */}
      <div className="mt-12 grid w-full max-w-2xl grid-cols-1 gap-3 border-t border-[#1E293B]/80 pt-6 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('projets')}
          className="group flex items-center justify-between rounded-xl border border-[#1E293B] bg-[#0B1220]/70 px-4 py-3 text-left transition-colors hover:border-[#38BDF8]/40"
        >
          <div>
            <p className="text-xs text-[#64748B]">Projets</p>
            <p className="mt-0.5 font-mono text-lg font-semibold text-[#F1F5F9] tabular-nums">
              {projects.length}
            </p>
          </div>
          <FolderKanban
            className="h-4 w-4 text-[#475569] transition-colors group-hover:text-[#38BDF8]"
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventaire')}
          className="group flex items-center justify-between rounded-xl border border-[#1E293B] bg-[#0B1220]/70 px-4 py-3 text-left transition-colors hover:border-[#38BDF8]/40"
        >
          <div>
            <p className="text-xs text-[#64748B]">Unités en stock</p>
            <p className="mt-0.5 font-mono text-lg font-semibold text-[#F1F5F9] tabular-nums">
              {totalStockUnits}
            </p>
          </div>
          <Package
            className="h-4 w-4 text-[#475569] transition-colors group-hover:text-[#38BDF8]"
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('comparaison')}
          className="group flex items-center justify-between rounded-xl border border-[#1E293B] bg-[#0B1220]/70 px-4 py-3 text-left transition-colors hover:border-[#38BDF8]/40"
        >
          <div>
            <p className="text-xs text-[#64748B]">À acheter (dernier projet)</p>
            <p
              className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                totalMissingAcrossLatest > 0 ? 'text-[#FBBF24]' : 'text-[#34D399]'
              }`}
            >
              {projects.length === 0 ? '—' : totalMissingAcrossLatest}
            </p>
          </div>
          <ArrowRight
            className="h-4 w-4 text-[#475569] transition-colors group-hover:text-[#38BDF8]"
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  );
}
