import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ClipboardCheck,
  Download,
  History,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Wand2,
} from 'lucide-react';
import type {
  ProjectPart,
  ProjectPhase,
  ProjectRecord,
  ProjectStatus,
  ProjectVersionSnapshot,
} from '../types/ada';
import { apiReviseProjectPlan, ClientApiError } from '../lib/api';
import {
  projectToMarkdown,
  slugifyFilename,
  triggerFileDownload,
} from '../lib/matching';
import { createId, formatDateTimeFr } from '../lib/storage';

interface ProjectDetailProps {
  project: ProjectRecord;
  categories: string[];
  onBack: () => void;
  onUpdateProject: (updated: ProjectRecord, toastMessage?: string) => void;
  onCompareProject: (projectId: string) => void;
}

type DetailTab = 'plan' | 'pieces' | 'historique';

export function ProjectDetail({
  project,
  categories,
  onBack,
  onUpdateProject,
  onCompareProject,
}: ProjectDetailProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('plan');
  const [editing, setEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(project.title);
  const [draftSummary, setDraftSummary] = useState(project.summary);
  const [draftPhases, setDraftPhases] = useState<ProjectPhase[]>(project.phases);
  const [draftParts, setDraftParts] = useState<ProjectPart[]>(project.parts);
  const [manualNote, setManualNote] = useState('');

  const [revisionText, setRevisionText] = useState('');
  const [revising, setRevising] = useState(false);
  const [revisionError, setRevisionError] = useState<string | null>(null);
  const [previewVersion, setPreviewVersion] = useState<ProjectVersionSnapshot | null>(null);

  useEffect(() => {
    setDraftTitle(project.title);
    setDraftSummary(project.summary);
    setDraftPhases(project.phases);
    setDraftParts(project.parts);
    setEditing(false);
    setPreviewVersion(null);
  }, [project]);

  const handleToggleTask = (phaseId: string, taskId: string) => {
    const nextPhases = project.phases.map((ph) =>
      ph.id === phaseId
        ? {
            ...ph,
            tasks: ph.tasks.map((t) =>
              t.id === taskId ? { ...t, done: !t.done } : t,
            ),
          }
        : ph,
    );
    onUpdateProject({
      ...project,
      phases: nextPhases,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleStatusChange = (status: ProjectStatus) => {
    onUpdateProject(
      { ...project, status, updatedAt: new Date().toISOString() },
      'Statut du projet mis à jour.',
    );
  };

  const handleSaveManualVersion = () => {
    const nextVersion = project.currentVersion + 1;
    const now = new Date().toISOString();
    const cleanedPhases = draftPhases.map((ph, idx) => ({
      ...ph,
      order: idx + 1,
      tasks: ph.tasks.filter((t) => t.text.trim() !== ''),
    }));
    const cleanedParts = draftParts.filter((p) => p.name.trim() !== '');
    const snapshot: ProjectVersionSnapshot = {
      version: nextVersion,
      createdAt: now,
      note: manualNote.trim() || 'Modification manuelle',
      source: 'manuel',
      summary: draftSummary.trim(),
      assumptions: project.assumptions,
      phases: cleanedPhases,
      parts: cleanedParts,
    };

    onUpdateProject(
      {
        ...project,
        title: draftTitle.trim() || project.title,
        summary: draftSummary.trim(),
        phases: cleanedPhases,
        parts: cleanedParts,
        currentVersion: nextVersion,
        updatedAt: now,
        versions: [snapshot, ...project.versions],
      },
      `Version v${nextVersion} enregistrée.`,
    );
    setManualNote('');
    setEditing(false);
  };

  const handleReviseWithAda = async () => {
    const instruction = revisionText.trim();
    if (instruction.length < 3) {
      setRevisionError('Précisez la modification souhaitée avant d’envoyer.');
      return;
    }
    setRevising(true);
    setRevisionError(null);
    try {
      const revised = await apiReviseProjectPlan(
        {
          title: project.title,
          description: project.description,
          summary: project.summary,
          assumptions: project.assumptions,
          phases: project.phases.map((ph) => ({
            title: ph.title,
            objective: ph.objective,
            estimatedDuration: ph.estimatedDuration,
            tasks: ph.tasks.map((t) => t.text),
          })),
          parts: project.parts.map((p) => ({
            name: p.name,
            quantity: p.quantity,
            role: p.role,
            category: p.category,
          })),
        },
        instruction,
      );

      const nextVersion = project.currentVersion + 1;
      const now = new Date().toISOString();
      const nextPhases: ProjectPhase[] = revised.phases.map((ph, idx) => ({
        id: createId('phase'),
        order: idx + 1,
        title: ph.title,
        objective: ph.objective,
        estimatedDuration: ph.estimatedDuration || 'À estimer',
        tasks: (ph.tasks ?? []).map((t) => ({
          id: createId('task'),
          text: t,
          done: false,
        })),
      }));
      const nextParts: ProjectPart[] = revised.parts.map((p) => ({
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
        note: revised.changeNote || instruction.slice(0, 120),
        source: 'ia',
        summary: revised.summary || project.summary,
        assumptions: Array.isArray(revised.assumptions)
          ? revised.assumptions
          : project.assumptions,
        phases: nextPhases,
        parts: nextParts,
      };

      onUpdateProject(
        {
          ...project,
          title: revised.title || project.title,
          summary: revised.summary || project.summary,
          assumptions: Array.isArray(revised.assumptions)
            ? revised.assumptions
            : project.assumptions,
          phases: nextPhases,
          parts: nextParts,
          currentVersion: nextVersion,
          updatedAt: now,
          versions: [snapshot, ...project.versions],
        },
        `Plan mis à jour (v${nextVersion}).`,
      );
      setRevisionText('');
    } catch (err) {
      setRevisionError(
        err instanceof ClientApiError
          ? err.message
          : 'Impossible de réviser le plan. Votre demande est conservée.',
      );
    } finally {
      setRevising(false);
    }
  };

  const handleRestoreVersion = (snapshot: ProjectVersionSnapshot) => {
    const nextVersion = project.currentVersion + 1;
    const now = new Date().toISOString();
    const restoredSnapshot: ProjectVersionSnapshot = {
      version: nextVersion,
      createdAt: now,
      note: `Restauration de la version v${snapshot.version}`,
      source: 'restauration',
      summary: snapshot.summary,
      assumptions: snapshot.assumptions,
      phases: snapshot.phases,
      parts: snapshot.parts,
    };
    onUpdateProject(
      {
        ...project,
        summary: snapshot.summary,
        assumptions: snapshot.assumptions,
        phases: snapshot.phases,
        parts: snapshot.parts,
        currentVersion: nextVersion,
        updatedAt: now,
        versions: [restoredSnapshot, ...project.versions],
      },
      `Version v${snapshot.version} restaurée (enregistrée en v${nextVersion}).`,
    );
    setPreviewVersion(null);
    setActiveTab('plan');
  };

  const handleExportMarkdown = () => {
    triggerFileDownload(
      projectToMarkdown(project),
      `${slugifyFilename(project.title)}-v${project.currentVersion}.md`,
      'text/markdown;charset=utf-8',
    );
  };

  const handleExportJson = () => {
    triggerFileDownload(
      JSON.stringify(project, null, 2),
      `${slugifyFilename(project.title)}-v${project.currentVersion}.json`,
      'application/json;charset=utf-8',
    );
  };

  const phasesToDisplay = editing ? draftPhases : project.phases;
  const partsToDisplay = editing ? draftParts : project.parts;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#94A3B8] transition-colors hover:text-[#F8FAFC]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Retour aux projets
        </button>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            {editing ? (
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                aria-label="Titre du projet"
                className="w-full max-w-xl rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 py-1.5 text-xl font-bold text-[#F8FAFC] focus:border-[#38BDF8] focus:outline-none"
              />
            ) : (
              <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
                {project.title}
              </h1>
            )}

            {editing ? (
              <textarea
                rows={2}
                value={draftSummary}
                onChange={(e) => setDraftSummary(e.target.value)}
                aria-label="Résumé technique"
                className="w-full max-w-2xl rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 py-2 text-sm text-[#CBD5E1] focus:border-[#38BDF8] focus:outline-none"
              />
            ) : (
              <p className="max-w-3xl text-sm leading-relaxed text-[#94A3B8]">
                {project.summary || project.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64748B]">
              <span className="font-mono text-[#38BDF8] tabular-nums">
                v{project.currentVersion}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {project.phases.length} {project.phases.length > 1 ? 'phases' : 'phase'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {project.parts.length} {project.parts.length > 1 ? 'pièces' : 'pièce'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Modifié le {formatDateTimeFr(project.updatedAt)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Statut du projet"
              value={project.status}
              onChange={(e) => handleStatusChange(e.target.value as ProjectStatus)}
              className="min-h-[38px] rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
            >
              <option value="brouillon">Brouillon</option>
              <option value="en_cours">En cours</option>
              <option value="termine">Terminé</option>
            </select>

            <button
              type="button"
              onClick={() => onCompareProject(project.id)}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3 py-1.5 text-xs font-medium text-[#38BDF8] hover:bg-[#38BDF8]/20"
            >
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Comparer au stock
            </button>

            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#334155] hover:text-white"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Markdown
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#334155] hover:text-white"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              JSON
            </button>
          </div>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B]">
        <div className="flex items-center gap-6">
          {(
            [
              { id: 'plan', label: 'Plan en phases' },
              { id: 'pieces', label: `Liste de pièces (${project.parts.length})` },
              { id: 'historique', label: `Historique (${project.versions.length})` },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`-mb-px border-b-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-[#38BDF8] text-[#38BDF8]'
                    : 'border-transparent text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab !== 'historique' ? (
          <div className="flex items-center gap-2 pb-2">
            {editing ? (
              <>
                <input
                  type="text"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Note de version (optionnel)"
                  className="hidden h-9 w-52 rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 text-xs text-[#F1F5F9] placeholder:text-[#64748B] sm:block"
                />
                <button
                  type="button"
                  onClick={() => {
                    setDraftTitle(project.title);
                    setDraftSummary(project.summary);
                    setDraftPhases(project.phases);
                    setDraftParts(project.parts);
                    setEditing(false);
                  }}
                  className="min-h-[36px] whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleSaveManualVersion}
                  className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#38BDF8] px-3 py-1.5 text-xs font-semibold text-[#060B14] hover:bg-[#7DD3FC]"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  Enregistrer v{project.currentVersion + 1}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#334155] hover:text-white"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Modifier manuellement
              </button>
            )}
          </div>
        ) : null}
      </div>

      {/* Contenu + Panneau de révision */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {activeTab === 'plan' ? (
            <>
              {project.assumptions.length > 0 && !editing ? (
                <div className="rounded-xl border border-[#1E293B] bg-[#0B1220]/70 px-5 py-4">
                  <p className="text-xs font-semibold text-[#CBD5E1]">
                    Hypothèses retenues
                  </p>
                  <ul className="mt-2 space-y-1 text-sm text-[#94A3B8]">
                    {project.assumptions.map((item, idx) => (
                      <li key={idx} className="flex gap-2">
                        <span className="text-[#38BDF8]" aria-hidden="true">
                          ·
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {phasesToDisplay.map((phase, pIdx) => (
                <section
                  key={phase.id}
                  className="rounded-2xl border border-[#1E293B] bg-[#0B1220]/85 px-5 py-5"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      {editing ? (
                        <input
                          type="text"
                          value={phase.title}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftPhases((prev) =>
                              prev.map((ph) =>
                                ph.id === phase.id ? { ...ph, title: val } : ph,
                              ),
                            );
                          }}
                          className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-2.5 py-1 text-base font-semibold text-[#F8FAFC]"
                        />
                      ) : (
                        <h2 className="text-base font-semibold text-[#F8FAFC]">
                          {String(pIdx + 1).padStart(2, '0')}. {phase.title}
                        </h2>
                      )}
                      {editing ? (
                        <input
                          type="text"
                          value={phase.objective}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftPhases((prev) =>
                              prev.map((ph) =>
                                ph.id === phase.id ? { ...ph, objective: val } : ph,
                              ),
                            );
                          }}
                          className="w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-2.5 py-1 text-sm text-[#CBD5E1]"
                        />
                      ) : (
                        <p className="text-sm text-[#94A3B8]">{phase.objective}</p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {editing ? (
                        <>
                          <input
                            type="text"
                            value={phase.estimatedDuration}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftPhases((prev) =>
                                prev.map((ph) =>
                                  ph.id === phase.id
                                    ? { ...ph, estimatedDuration: val }
                                    : ph,
                                ),
                              );
                            }}
                            className="w-24 rounded-lg border border-[#1E293B] bg-[#060B14] px-2 py-1 font-mono text-xs text-[#CBD5E1]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDraftPhases((prev) =>
                                prev.filter((ph) => ph.id !== phase.id),
                              )
                            }
                            aria-label="Supprimer cette phase"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#450A0A]/60 hover:text-[#F87171]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </>
                      ) : (
                        <span className="font-mono text-xs text-[#64748B] tabular-nums">
                          {phase.estimatedDuration}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 divide-y divide-[#1E293B]/70 border-t border-[#1E293B]/70">
                    {phase.tasks.map((task) => (
                      <div key={task.id} className="flex items-start gap-3 py-2.5">
                        {editing ? (
                          <>
                            <input
                              type="text"
                              value={task.text}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftPhases((prev) =>
                                  prev.map((ph) =>
                                    ph.id === phase.id
                                      ? {
                                          ...ph,
                                          tasks: ph.tasks.map((t) =>
                                            t.id === task.id ? { ...t, text: val } : t,
                                          ),
                                        }
                                      : ph,
                                  ),
                                );
                              }}
                              className="flex-1 rounded-md border border-[#1E293B] bg-[#060B14] px-2.5 py-1 text-sm text-[#F8FAFC]"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setDraftPhases((prev) =>
                                  prev.map((ph) =>
                                    ph.id === phase.id
                                      ? {
                                          ...ph,
                                          tasks: ph.tasks.filter((t) => t.id !== task.id),
                                        }
                                      : ph,
                                  ),
                                )
                              }
                              aria-label="Retirer la tâche"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] hover:bg-[#450A0A]/60 hover:text-[#F87171]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleTask(phase.id, task.id)}
                            className="flex w-full items-start gap-3 text-left"
                          >
                            <span
                              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                task.done
                                  ? 'border-[#38BDF8] bg-[#38BDF8] text-[#060B14]'
                                  : 'border-[#334155] bg-[#060B14]'
                              }`}
                            >
                              {task.done ? (
                                <Check className="h-3 w-3" aria-hidden="true" />
                              ) : null}
                            </span>
                            <span
                              className={`text-sm leading-relaxed ${
                                task.done
                                  ? 'text-[#64748B] line-through'
                                  : 'text-[#E2E8F0]'
                              }`}
                            >
                              {task.text}
                            </span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {editing ? (
                    <button
                      type="button"
                      onClick={() =>
                        setDraftPhases((prev) =>
                          prev.map((ph) =>
                            ph.id === phase.id
                              ? {
                                  ...ph,
                                  tasks: [
                                    ...ph.tasks,
                                    { id: createId('task'), text: '', done: false },
                                  ],
                                }
                              : ph,
                          ),
                        )
                      }
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#38BDF8] hover:underline"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Ajouter une tâche
                    </button>
                  ) : null}
                </section>
              ))}

              {editing ? (
                <button
                  type="button"
                  onClick={() =>
                    setDraftPhases((prev) => [
                      ...prev,
                      {
                        id: createId('phase'),
                        order: prev.length + 1,
                        title: 'Nouvelle phase',
                        objective: 'Précisez l’objectif de cette phase.',
                        estimatedDuration: '30 min',
                        tasks: [{ id: createId('task'), text: 'Première étape', done: false }],
                      },
                    ])
                  }
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-dashed border-[#334155] bg-[#0B1220] px-4 py-2 text-sm font-medium text-[#CBD5E1] hover:border-[#38BDF8]/50 hover:text-white"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Ajouter une phase
                </button>
              ) : null}
            </>
          ) : null}

          {activeTab === 'pieces' ? (
            <div className="overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B1220]/85">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#1E293B] bg-[#0F172A]/70 text-xs font-medium text-[#94A3B8]">
                      <th className="px-4 py-3">Pièce</th>
                      <th className="w-24 px-4 py-3 text-right">Quantité</th>
                      <th className="w-40 px-4 py-3">Catégorie</th>
                      <th className="px-4 py-3">Rôle dans le montage</th>
                      {editing ? <th className="w-12 px-2 py-3" /> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E293B]">
                    {partsToDisplay.map((part) => (
                      <tr key={part.id} className="hover:bg-[#0F172A]/60">
                        <td className="px-4 py-3 font-medium text-[#F8FAFC]">
                          {editing ? (
                            <input
                              type="text"
                              value={part.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftParts((prev) =>
                                  prev.map((p) =>
                                    p.id === part.id ? { ...p, name: val } : p,
                                  ),
                                );
                              }}
                              className="w-full rounded-md border border-[#1E293B] bg-[#060B14] px-2 py-1 text-sm text-[#F8FAFC]"
                            />
                          ) : (
                            part.name
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-[#E2E8F0]">
                          {editing ? (
                            <input
                              type="number"
                              min={1}
                              value={part.quantity}
                              onChange={(e) => {
                                const val = Math.max(1, Number(e.target.value) || 1);
                                setDraftParts((prev) =>
                                  prev.map((p) =>
                                    p.id === part.id ? { ...p, quantity: val } : p,
                                  ),
                                );
                              }}
                              className="w-16 rounded-md border border-[#1E293B] bg-[#060B14] px-2 py-1 text-right font-mono text-sm tabular-nums text-[#F8FAFC]"
                            />
                          ) : (
                            part.quantity
                          )}
                        </td>
                        <td className="px-4 py-3 text-[#94A3B8]">
                          {editing ? (
                            <select
                              value={part.category}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftParts((prev) =>
                                  prev.map((p) =>
                                    p.id === part.id ? { ...p, category: val } : p,
                                  ),
                                );
                              }}
                              className="w-full rounded-md border border-[#1E293B] bg-[#060B14] px-2 py-1 text-xs text-[#E2E8F0]"
                            >
                              {categories.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          ) : (
                            part.category
                          )}
                        </td>
                        <td className="px-4 py-3 text-[#94A3B8]">
                          {editing ? (
                            <input
                              type="text"
                              value={part.role}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftParts((prev) =>
                                  prev.map((p) =>
                                    p.id === part.id ? { ...p, role: val } : p,
                                  ),
                                );
                              }}
                              className="w-full rounded-md border border-[#1E293B] bg-[#060B14] px-2 py-1 text-sm text-[#F8FAFC]"
                            />
                          ) : (
                            part.role
                          )}
                        </td>
                        {editing ? (
                          <td className="px-2 py-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setDraftParts((prev) =>
                                  prev.filter((p) => p.id !== part.id),
                                )
                              }
                              aria-label={`Supprimer ${part.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#64748B] hover:bg-[#450A0A]/60 hover:text-[#F87171]"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {editing ? (
                <div className="border-t border-[#1E293B] px-4 py-3">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftParts((prev) => [
                        ...prev,
                        {
                          id: createId('part'),
                          name: '',
                          quantity: 1,
                          category: categories[0] ?? 'Électronique',
                          role: '',
                          linkedInventoryId: null,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#38BDF8] hover:underline"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Ajouter une pièce
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {activeTab === 'historique' ? (
            <div className="space-y-4">
              {project.versions.map((snapshot) => {
                const isCurrent = snapshot.version === project.currentVersion;
                const isPreviewing = previewVersion?.version === snapshot.version;
                const sourceLabel =
                  snapshot.source === 'ia'
                    ? 'Ada'
                    : snapshot.source === 'restauration'
                      ? 'Restauration'
                      : 'Édition manuelle';

                return (
                  <div
                    key={`${snapshot.version}-${snapshot.createdAt}`}
                    className="rounded-2xl border border-[#1E293B] bg-[#0B1220]/85 px-5 py-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-x-2 text-sm">
                          <span className="font-mono font-semibold text-[#F8FAFC] tabular-nums">
                            v{snapshot.version}
                          </span>
                          <span className="text-[#334155]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[#CBD5E1]">{sourceLabel}</span>
                          <span className="text-[#334155]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs text-[#64748B] tabular-nums">
                            {formatDateTimeFr(snapshot.createdAt)}
                          </span>
                          {isCurrent ? (
                            <>
                              <span className="text-[#334155]" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-xs font-medium text-[#38BDF8]">
                                Version active
                              </span>
                            </>
                          ) : null}
                        </div>
                        <p className="mt-1 text-sm text-[#94A3B8]">{snapshot.note}</p>
                        <p className="mt-1 text-xs text-[#64748B] tabular-nums">
                          {snapshot.phases.length} phases · {snapshot.parts.length} pièces
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewVersion(isPreviewing ? null : snapshot)
                          }
                          className="min-h-[34px] whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#0F172A] px-3 py-1 text-xs font-medium text-[#CBD5E1] hover:text-white"
                        >
                          {isPreviewing ? 'Masquer' : 'Aperçu'}
                        </button>
                        {!isCurrent ? (
                          <button
                            type="button"
                            onClick={() => handleRestoreVersion(snapshot)}
                            className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3 py-1 text-xs font-medium text-[#38BDF8] hover:bg-[#38BDF8]/20"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Restaurer
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {isPreviewing ? (
                      <div className="mt-4 space-y-3 border-t border-[#1E293B] pt-4 text-sm text-[#94A3B8]">
                        <p>{snapshot.summary}</p>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                          <div>
                            <p className="text-xs font-semibold text-[#F1F5F9]">Phases</p>
                            <ul className="mt-1.5 space-y-1 text-xs">
                              {snapshot.phases.map((ph, i) => (
                                <li key={ph.id}>
                                  {i + 1}. {ph.title} ({ph.tasks.length} tâches)
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-[#F1F5F9]">Pièces</p>
                            <ul className="mt-1.5 space-y-1 text-xs">
                              {snapshot.parts.map((p) => (
                                <li key={p.id} className="tabular-nums">
                                  {p.quantity}× {p.name}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Panneau latéral de révision IA */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-[#1E293B] bg-[#0B1220]/85 p-5">
            <div className="flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Faire évoluer le plan
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">
              Demandez un ajustement en français (ex. « remplace la pile 9 V par une alimentation USB »). Une nouvelle version sera créée.
            </p>

            {revisionError ? (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#F87171]/35 bg-[#450A0A]/50 px-3 py-2 text-xs text-[#FECACA]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F87171]" aria-hidden="true" />
                <span>{revisionError}</span>
              </div>
            ) : null}

            <textarea
              rows={4}
              value={revisionText}
              onChange={(e) => setRevisionText(e.target.value)}
              placeholder="Décrivez la modification à apporter…"
              className="mt-3 w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#475569] focus:border-[#38BDF8] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleReviseWithAda()}
              disabled={revising || revisionText.trim().length < 3}
              className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] transition-colors hover:bg-[#7DD3FC] disabled:opacity-50"
            >
              {revising ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Mise à jour…
                </>
              ) : (
                'Mettre à jour avec Ada'
              )}
            </button>
          </div>

          <div className="rounded-2xl border border-[#1E293B] bg-[#0B1220]/85 p-5">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#94A3B8]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Dernières versions
              </h2>
            </div>
            <ul className="mt-3 space-y-2.5 text-xs">
              {project.versions.slice(0, 4).map((v) => (
                <li key={`${v.version}-${v.createdAt}`} className="min-w-0">
                  <span className="font-mono font-semibold text-[#38BDF8] tabular-nums">
                    v{v.version}
                  </span>
                  <span className="mx-1.5 text-[#334155]">·</span>
                  <span className="text-[#94A3B8]">{v.note}</span>
                </li>
              ))}
            </ul>
            {project.versions.length > 0 ? (
              <button
                type="button"
                onClick={() => setActiveTab('historique')}
                className="mt-3 text-xs font-medium text-[#38BDF8] hover:underline"
              >
                Voir tout l’historique ({project.versions.length})
              </button>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
