import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronRight,
  FolderKanban,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ClarificationQuestion,
  ProjectDraft,
  ProjectRecord,
  ProjectStatus,
} from '../types/ada';
import { apiClarifyProject, apiGenerateProjectPlan, ClientApiError } from '../lib/api';
import {
  createId,
  formatDateFr,
  loadProjectDraft,
  saveProjectDraft,
} from '../lib/storage';
import { EmptyState } from './EmptyState';

interface ProjectsViewProps {
  projects: ProjectRecord[];
  showCreateModal: boolean;
  onCloseCreateModal: () => void;
  onOpenCreateModal: () => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (project: ProjectRecord) => void;
  onDeleteProject: (projectId: string) => void;
  onCompareProject: (projectId: string) => void;
}

const STATUS_LABEL: Record<ProjectStatus, string> = {
  brouillon: 'Brouillon',
  en_cours: 'En cours',
  termine: 'Terminé',
};

const EXAMPLE_IDEAS = [
  'Je veux un petit moteur avec une hélice et un bouton',
  'Lampe de bureau LED réglable alimentée en USB',
  'Station météo d’intérieur avec écran température et humidité',
];

export function ProjectsView({
  projects,
  showCreateModal,
  onCloseCreateModal,
  onOpenCreateModal,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onCompareProject,
}: ProjectsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [idea, setIdea] = useState('');
  const [step, setStep] = useState<'idea' | 'clarify'>('idea');
  const [clarifyReason, setClarifyReason] = useState('');
  const [questions, setQuestions] = useState<ClarificationQuestion[]>([]);
  const [loadingMode, setLoadingMode] = useState<'clarify' | 'plan' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] = useState<'clarify' | 'plan' | null>(null);

  useEffect(() => {
    if (!showCreateModal) return;
    const draft = loadProjectDraft();
    if (draft) {
      setIdea(draft.idea);
      setQuestions(draft.clarifications ?? []);
      setStep(draft.step ?? 'idea');
    }
  }, [showCreateModal]);

  useEffect(() => {
    if (!showCreateModal) return;
    if (!idea.trim() && questions.length === 0) return;
    const draft: ProjectDraft = {
      idea,
      clarifications: questions,
      step,
      updatedAt: new Date().toISOString(),
    };
    saveProjectDraft(draft);
  }, [idea, questions, step, showCreateModal]);

  const filteredProjects =
    statusFilter === 'all'
      ? projects
      : projects.filter((p) => p.status === statusFilter);

  const resetForm = () => {
    setIdea('');
    setStep('idea');
    setClarifyReason('');
    setQuestions([]);
    setError(null);
    setLastFailedAction(null);
    saveProjectDraft(null);
  };

  const buildAndSaveProject = async (
    currentIdea: string,
    currentQuestions: ClarificationQuestion[],
  ) => {
    setLoadingMode('plan');
    setError(null);
    setLastFailedAction(null);
    try {
      const plan = await apiGenerateProjectPlan(
        currentIdea,
        currentQuestions.map((q) => ({ question: q.question, answer: q.answer })),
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
      const newProject: ProjectRecord = {
        id: createId('proj'),
        title: plan.title || currentIdea.slice(0, 48),
        description: currentIdea.trim(),
        status: 'brouillon',
        createdAt: now,
        updatedAt: now,
        clarifications: currentQuestions,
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

      onCreateProject(newProject);
      resetForm();
      onCloseCreateModal();
      onSelectProject(newProject.id);
    } catch (err) {
      const msg =
        err instanceof ClientApiError
          ? err.message
          : 'Impossible de générer le plan pour le moment. Votre saisie est conservée.';
      setError(msg);
      setLastFailedAction('plan');
    } finally {
      setLoadingMode(null);
    }
  };

  const handleAnalyzeIdea = async () => {
    const trimmed = idea.trim();
    if (trimmed.length < 4) {
      setError('Décrivez votre idée en quelques mots (ex. « ventilateur USB avec interrupteur »).');
      return;
    }
    setLoadingMode('clarify');
    setError(null);
    setLastFailedAction(null);
    try {
      const result = await apiClarifyProject(trimmed);
      if (result.needsClarification && result.questions.length > 0) {
        setClarifyReason(result.reason);
        setQuestions(
          result.questions.slice(0, 4).map((q) => ({
            id: createId('q'),
            question: q.question,
            suggestion: q.suggestion,
            answer: '',
          })),
        );
        setStep('clarify');
      } else {
        await buildAndSaveProject(trimmed, []);
      }
    } catch (err) {
      const msg =
        err instanceof ClientApiError
          ? err.message
          : 'Erreur réseau lors de l’analyse. Votre idée est conservée.';
      setError(msg);
      setLastFailedAction('clarify');
    } finally {
      setLoadingMode(null);
    }
  };

  const handleRetry = () => {
    if (lastFailedAction === 'plan') {
      void buildAndSaveProject(idea.trim(), questions);
    } else {
      void handleAnalyzeIdea();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">Projets</h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Plans structurés en phases, listes de pièces et historique des versions.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#1E293B] bg-[#0B1220] p-1 self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'Tous' },
              { id: 'brouillon', label: 'Brouillons' },
              { id: 'en_cours', label: 'En cours' },
              { id: 'termine', label: 'Terminés' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#1E293B] text-[#F8FAFC]'
                  : 'text-[#94A3B8] hover:text-[#E2E8F0]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {filteredProjects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-6 w-6" aria-hidden="true" />}
          title={
            projects.length === 0
              ? 'Aucun projet enregistré'
              : 'Aucun projet dans ce filtre'
          }
          description={
            projects.length === 0
              ? 'Décrivez un montage ou un prototype en français. Ada posera des questions si besoin puis créera le dossier complet.'
              : 'Modifiez le filtre de statut ou créez un nouveau projet.'
          }
          action={
            projects.length === 0 ? (
              <button
                type="button"
                onClick={onOpenCreateModal}
                className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] transition-colors hover:bg-[#7DD3FC]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nouveau projet
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B1220]/85 backdrop-blur-sm">
          <div className="divide-y divide-[#1E293B]">
            {filteredProjects.map((project) => {
              const totalTasks = project.phases.reduce(
                (sum, ph) => sum + ph.tasks.length,
                0,
              );
              const doneTasks = project.phases.reduce(
                (sum, ph) => sum + ph.tasks.filter((t) => t.done).length,
                0,
              );

              return (
                <div
                  key={project.id}
                  className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-[#0F172A]/80 sm:flex-row sm:items-center sm:justify-between"
                >
                  <button
                    type="button"
                    onClick={() => onSelectProject(project.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <h2 className="text-base font-semibold text-[#F8FAFC]">
                        {project.title}
                      </h2>
                      <span className="font-mono text-xs text-[#38BDF8] tabular-nums">
                        v{project.currentVersion}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-sm text-[#94A3B8]">
                      {project.summary || project.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64748B]">
                      <span>{STATUS_LABEL[project.status]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {project.phases.length}{' '}
                        {project.phases.length > 1 ? 'phases' : 'phase'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {project.parts.length}{' '}
                        {project.parts.length > 1 ? 'pièces' : 'pièce'}
                      </span>
                      {totalTasks > 0 ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {doneTasks}/{totalTasks} tâches
                          </span>
                        </>
                      ) : null}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Mis à jour le {formatDateFr(project.updatedAt)}
                      </span>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onCompareProject(project.id)}
                      className="inline-flex min-h-[36px] items-center whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0F172A] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-[#38BDF8]/40 hover:text-white"
                    >
                      Comparer au stock
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectProject(project.id)}
                      className="inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3 py-1.5 text-xs font-medium text-[#38BDF8] transition-colors hover:bg-[#38BDF8]/20"
                    >
                      Ouvrir
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(project.id)}
                      aria-label={`Supprimer le projet ${project.title}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-[#450A0A]/60 hover:text-[#F87171]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modale de création */}
      {showCreateModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020617]/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-project-title"
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B1220] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#1E293B] px-6 py-4">
              <div>
                <h2
                  id="create-project-title"
                  className="text-lg font-semibold text-[#F8FAFC]"
                >
                  {step === 'idea'
                    ? 'Nouveau projet'
                    : 'Précisions avant de générer le plan'}
                </h2>
                <p className="mt-0.5 text-xs text-[#94A3B8]">
                  {step === 'idea'
                    ? 'Décrivez votre besoin en français. Votre brouillon est conservé localement.'
                    : 'Répondez aux points utiles ou lancez directement la génération.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseCreateModal}
                aria-label="Fermer la fenêtre"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:bg-[#1E293B] hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
              {error ? (
                <div className="flex items-start justify-between gap-3 rounded-lg border border-[#F87171]/35 bg-[#450A0A]/50 px-4 py-3 text-sm text-[#FECACA]">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" aria-hidden="true" />
                    <p>{error}</p>
                  </div>
                  {lastFailedAction ? (
                    <button
                      type="button"
                      onClick={handleRetry}
                      disabled={loadingMode !== null}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[#F87171]/40 bg-[#7F1D1D]/40 px-2.5 py-1 text-xs font-medium text-[#FEE2E2]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Réessayer
                    </button>
                  ) : null}
                </div>
              ) : null}

              {step === 'idea' ? (
                <>
                  <div>
                    <label
                      htmlFor="project-idea-input"
                      className="mb-1.5 block text-sm font-medium text-[#F1F5F9]"
                    >
                      Quelle est votre idée de projet ?
                    </label>
                    <textarea
                      id="project-idea-input"
                      rows={4}
                      value={idea}
                      onChange={(e) => setIdea(e.target.value)}
                      placeholder="Ex. : je veux un petit moteur avec une hélice et un bouton"
                      className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3.5 py-2.5 text-sm leading-relaxed text-[#F8FAFC] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
                    />
                  </div>

                  <div>
                    <p className="mb-2 text-xs font-medium text-[#64748B]">
                      Exemples rapides
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {EXAMPLE_IDEAS.map((example) => (
                        <button
                          key={example}
                          type="button"
                          onClick={() => setIdea(example)}
                          className="rounded-lg border border-[#1E293B] bg-[#0F172A] px-3 py-1.5 text-left text-xs text-[#CBD5E1] transition-colors hover:border-[#38BDF8]/40 hover:text-white"
                        >
                          {example}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-lg border border-[#1E293B] bg-[#060B14] px-4 py-3 text-sm text-[#CBD5E1]">
                    <p className="font-medium text-[#F8FAFC]">Idée initiale</p>
                    <p className="mt-1">{idea}</p>
                    {clarifyReason ? (
                      <p className="mt-2 text-xs text-[#94A3B8]">{clarifyReason}</p>
                    ) : null}
                  </div>

                  {questions.map((q, index) => (
                    <div key={q.id} className="space-y-1.5">
                      <label
                        htmlFor={`clarify-${q.id}`}
                        className="block text-sm font-medium text-[#F1F5F9]"
                      >
                        {index + 1}. {q.question}
                      </label>
                      <input
                        id={`clarify-${q.id}`}
                        type="text"
                        value={q.answer}
                        onChange={(e) => {
                          const val = e.target.value;
                          setQuestions((prev) =>
                            prev.map((item) =>
                              item.id === q.id ? { ...item, answer: val } : item,
                            ),
                          );
                        }}
                        placeholder={`Ex. : ${q.suggestion}`}
                        className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3.5 py-2 text-sm text-[#F8FAFC] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1E293B] bg-[#060B14]/70 px-6 py-4">
              {step === 'idea' ? (
                <>
                  <button
                    type="button"
                    onClick={() => void buildAndSaveProject(idea.trim(), [])}
                    disabled={loadingMode !== null || idea.trim().length < 4}
                    className="whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium text-[#94A3B8] transition-colors hover:text-[#F1F5F9] disabled:opacity-50"
                  >
                    Générer directement sans questions
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onCloseCreateModal}
                      disabled={loadingMode !== null}
                      className="min-h-[40px] whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#CBD5E1] hover:text-white"
                    >
                      Annuler
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleAnalyzeIdea()}
                      disabled={loadingMode !== null || idea.trim().length < 4}
                      className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] transition-colors hover:bg-[#7DD3FC] disabled:opacity-50"
                    >
                      {loadingMode === 'clarify' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          Analyse…
                        </>
                      ) : loadingMode === 'plan' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          Création…
                        </>
                      ) : (
                        <>
                          Analyser l’idée
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </>
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('idea');
                      setError(null);
                    }}
                    disabled={loadingMode !== null}
                    className="whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9]"
                  >
                    Modifier l’idée
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void buildAndSaveProject(idea.trim(), [])}
                      disabled={loadingMode !== null}
                      className="min-h-[40px] whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0F172A] px-4 py-2 text-sm font-medium text-[#CBD5E1] hover:text-white disabled:opacity-50"
                    >
                      Ignorer
                    </button>
                    <button
                      type="button"
                      onClick={() => void buildAndSaveProject(idea.trim(), questions)}
                      disabled={loadingMode !== null}
                      className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] hover:bg-[#7DD3FC] disabled:opacity-50"
                    >
                      {loadingMode === 'plan' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          Génération…
                        </>
                      ) : (
                        'Créer le plan'
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
