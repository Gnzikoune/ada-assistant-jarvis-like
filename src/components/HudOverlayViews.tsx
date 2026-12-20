import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Brain,
  Camera,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileText,
  History,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  Lock,
  Mic,
  Minus,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import type {
  AdaWorkspaceData,
  AudioProcessingSettings,
  CivilityStyle,
  ComparisonRow,
  ConversationMessage,
  InventoryItem,
  MemoryCategory,
  MemoryNote,
  ProjectIdea,
  ProjectPart,
  ProjectPhase,
  ProjectRecord,
  ProjectVersionSnapshot,
  ShoppingListEntryState,
  UserProfile,
  AdaFaceReference,
  AdaIdentitySettings,
} from '../types/ada';
import {
  BUILTIN_FACE_REFERENCES,
  getBuiltinFaceUrl,
  isBuiltinFaceId,
  MBIGOU_ADA_FACE_REFERENCE,
} from '../lib/adaFace';
import { apiReviseProjectPlan, ClientApiError } from '../lib/api';
import {
  buildComparisonRows,
  normalizeText,
  projectToMarkdown,
  shoppingListToMarkdown,
  slugifyFilename,
  triggerFileDownload,
} from '../lib/matching';
import { getPhoto, getPhotoStats } from '../lib/photoDb';
import {
  CIVILITY_STYLE_LABELS,
  createId,
  estimateLocalStorageBytes,
  formatBytes,
  formatDateFr,
  formatDateTimeFr,
  getFrenchGreeting,
  validateImportedWorkspace,
} from '../lib/storage';

/* ─── PANNEAU PLAN ──────────────────────────────────────────────────────── */

interface PlanOverlayProps {
  project: ProjectRecord;
  onUpdateProject: (updated: ProjectRecord, message?: string) => void;
}

export function PlanOverlay({ project, onUpdateProject }: PlanOverlayProps) {
  const [editing, setEditing] = useState(false);
  const [draftPhases, setDraftPhases] = useState<ProjectPhase[]>(project.phases);
  const [draftSummary, setDraftSummary] = useState(project.summary);
  const [manualNote, setManualNote] = useState('');
  const [revisionInput, setRevisionInput] = useState('');
  const [revising, setRevising] = useState(false);
  const [revError, setRevError] = useState<string | null>(null);

  useEffect(() => {
    setDraftPhases(project.phases);
    setDraftSummary(project.summary);
    setEditing(false);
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
    onUpdateProject({ ...project, phases: nextPhases, updatedAt: new Date().toISOString() });
  };

  const handleSaveManual = () => {
    const nextVersion = project.currentVersion + 1;
    const now = new Date().toISOString();
    const cleaned = draftPhases.map((ph, idx) => ({
      ...ph,
      order: idx + 1,
      tasks: ph.tasks.filter((t) => t.text.trim() !== ''),
    }));
    const snap: ProjectVersionSnapshot = {
      version: nextVersion,
      createdAt: now,
      note: manualNote.trim() || 'Édition manuelle du plan',
      source: 'manuel',
      summary: draftSummary.trim(),
      assumptions: project.assumptions,
      phases: cleaned,
      parts: project.parts,
    };
    onUpdateProject(
      {
        ...project,
        summary: draftSummary.trim(),
        phases: cleaned,
        currentVersion: nextVersion,
        updatedAt: now,
        versions: [snap, ...project.versions],
      },
      `Version v${nextVersion} enregistrée.`,
    );
    setManualNote('');
    setEditing(false);
  };

  const handleRevise = async () => {
    const instruction = revisionInput.trim();
    if (instruction.length < 3) return;
    setRevising(true);
    setRevError(null);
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
        tasks: (ph.tasks ?? []).map((t) => ({ id: createId('task'), text: t, done: false })),
      }));
      const nextParts: ProjectPart[] = revised.parts.map((p) => ({
        id: createId('part'),
        name: p.name,
        quantity: Math.max(1, Math.round(Number(p.quantity) || 1)),
        role: p.role,
        category: p.category || 'Autre',
        linkedInventoryId: null,
      }));
      const snap: ProjectVersionSnapshot = {
        version: nextVersion,
        createdAt: now,
        note: revised.changeNote || instruction.slice(0, 120),
        source: 'ia',
        summary: revised.summary || project.summary,
        assumptions: Array.isArray(revised.assumptions) ? revised.assumptions : project.assumptions,
        phases: nextPhases,
        parts: nextParts,
      };
      onUpdateProject(
        {
          ...project,
          title: revised.title || project.title,
          summary: revised.summary || project.summary,
          assumptions: snap.assumptions,
          phases: nextPhases,
          parts: nextParts,
          currentVersion: nextVersion,
          updatedAt: now,
          versions: [snap, ...project.versions],
        },
        `Plan mis à jour (v${nextVersion}).`,
      );
      setRevisionInput('');
    } catch (err) {
      setRevError(
        err instanceof ClientApiError
          ? err.message
          : 'Impossible de mettre à jour le plan. Votre demande est conservée.',
      );
    } finally {
      setRevising(false);
    }
  };

  const phases = editing ? draftPhases : project.phases;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2DD4BF]/20 pb-3">
        <div>
          <h2 className="text-lg font-semibold text-[#CCFBF1]">Plan du projet</h2>
          <p className="text-xs text-[#99F6E4]/70 tabular-nums">
            Version v{project.currentVersion} · {project.phases.length} phases · Mis à jour le {formatDateFr(project.updatedAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <input
                type="text"
                value={manualNote}
                onChange={(e) => setManualNote(e.target.value)}
                placeholder="Note de version"
                className="h-8 w-40 rounded border border-[#2DD4BF]/30 bg-[#031015] px-2.5 text-xs text-[#ECFEFF] placeholder:text-[#5EEAD4]/40"
              />
              <button
                type="button"
                onClick={() => {
                  setDraftPhases(project.phases);
                  setDraftSummary(project.summary);
                  setEditing(false);
                }}
                className="h-8 rounded border border-white/15 bg-white/5 px-3 text-xs text-[#CBD5E1] hover:bg-white/10"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleSaveManual}
                className="inline-flex h-8 items-center gap-1 rounded border border-[#2DD4BF] bg-[#0D9488]/60 px-3 text-xs font-medium text-[#CCFBF1] hover:bg-[#0D9488]"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                Sauvegarder v{project.currentVersion + 1}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded border border-[#2DD4BF]/35 bg-[#06242C] px-3 text-xs font-medium text-[#5EEAD4] hover:bg-[#0D3B46]"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                Modifier
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    projectToMarkdown(project),
                    `${slugifyFilename(project.title)}-v${project.currentVersion}.md`,
                    'text/markdown;charset=utf-8',
                  )
                }
                className="inline-flex h-8 items-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 text-xs text-[#CBD5E1] hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Plan.md
              </button>
            </>
          )}
        </div>
      </div>

      {/* Révision rapide via Ada */}
      <div className="rounded-lg border border-[#2DD4BF]/25 bg-[#041820]/80 p-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={revisionInput}
            onChange={(e) => setRevisionInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleRevise();
              }
            }}
            placeholder="Demander une modification à Astra (ex. « passe en alimentation USB »)…"
            className="h-9 flex-1 rounded border border-[#2DD4BF]/25 bg-[#020B0F] px-3 text-sm text-[#ECFEFF] placeholder:text-[#5EEAD4]/40 focus:border-[#2DD4BF] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void handleRevise()}
            disabled={revising || revisionInput.trim().length < 3}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded border border-[#2DD4BF] bg-[#0D9488]/65 px-4 text-xs font-semibold text-[#CCFBF1] hover:bg-[#0D9488] disabled:opacity-45"
          >
            {revising ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Mise à jour…
              </>
            ) : (
              <>
                <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                Adapter le plan
              </>
            )}
          </button>
        </div>
        {revError ? (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-[#FCA5A5]">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {revError}
          </p>
        ) : null}
      </div>

      {/* Phases */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {phases.map((phase, idx) => (
          <div
            key={phase.id}
            className="rounded-lg border border-[#2DD4BF]/25 bg-[#041820]/75 p-4"
          >
            <div className="flex items-start justify-between gap-2">
              {editing ? (
                <input
                  type="text"
                  value={phase.title}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftPhases((prev) =>
                      prev.map((ph) => (ph.id === phase.id ? { ...ph, title: val } : ph)),
                    );
                  }}
                  className="flex-1 rounded border border-[#2DD4BF]/30 bg-[#020B0F] px-2 py-1 text-sm font-semibold text-[#ECFEFF]"
                />
              ) : (
                <h3 className="text-sm font-semibold text-[#CCFBF1]">
                  Phase {idx + 1} · {phase.title}
                </h3>
              )}
              <span className="shrink-0 font-mono text-[11px] text-[#5EEAD4]/80 tabular-nums">
                {phase.estimatedDuration}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#99F6E4]/75">{phase.objective}</p>

            <div className="mt-3 space-y-1.5 border-t border-white/10 pt-2.5">
              {phase.tasks.map((task) => (
                <div key={task.id} className="flex items-start gap-2">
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
                        className="flex-1 rounded border border-[#2DD4BF]/25 bg-[#020B0F] px-2 py-0.5 text-xs text-[#ECFEFF]"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraftPhases((prev) =>
                            prev.map((ph) =>
                              ph.id === phase.id
                                ? { ...ph, tasks: ph.tasks.filter((t) => t.id !== task.id) }
                                : ph,
                            ),
                          )
                        }
                        className="text-[#94A3B8] hover:text-[#F87171]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleTask(phase.id, task.id)}
                      className="flex w-full items-start gap-2 text-left text-xs"
                    >
                      <span
                        className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                          task.done
                            ? 'border-[#2DD4BF] bg-[#2DD4BF] text-[#031015]'
                            : 'border-[#5EEAD4]/40'
                        }`}
                      >
                        {task.done ? <Check className="h-2.5 w-2.5" aria-hidden="true" /> : null}
                      </span>
                      <span className={task.done ? 'text-[#5EEAD4]/40 line-through' : 'text-[#E2E8F0]'}>
                        {task.text}
                      </span>
                    </button>
                  )}
                </div>
              ))}
              {editing ? (
                <button
                  type="button"
                  onClick={() =>
                    setDraftPhases((prev) =>
                      prev.map((ph) =>
                        ph.id === phase.id
                          ? { ...ph, tasks: [...ph.tasks, { id: createId('t'), text: '', done: false }] }
                          : ph,
                      ),
                    )
                  }
                  className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#5EEAD4] hover:underline"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" /> Ajouter une tâche
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ─── PANNEAU PIÈCES & COMPARAISON STOCK ───────────────────────────────── */

interface PartsOverlayProps {
  project: ProjectRecord;
  inventory: InventoryItem[];
  shoppingState: Record<string, ShoppingListEntryState>;
  onLinkPart: (partId: string, invId: string | null) => void;
  onToggleShopping: (key: string) => void;
  onPurchaseToStock: (row: ComparisonRow) => void;
  onOpenInventory: () => void;
}

export function PartsOverlay({
  project,
  inventory,
  shoppingState,
  onLinkPart,
  onToggleShopping,
  onPurchaseToStock,
  onOpenInventory,
}: PartsOverlayProps) {
  const [copied, setCopied] = useState(false);

  const rows = useMemo(
    () => buildComparisonRows(project, inventory, shoppingState),
    [project, inventory, shoppingState],
  );

  const available = rows.filter((r) => r.status === 'available');
  const insufficient = rows.filter((r) => r.status === 'insufficient');
  const missing = rows.filter((r) => r.status === 'missing');
  const needed = rows.filter((r) => r.missingQty > 0);

  const handleCopy = async () => {
    const text = needed
      .map(
        (r) =>
          `${r.shoppingChecked ? '[x]' : '[ ]'} ${r.part.name} — à acheter : ${r.missingQty}`,
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(`Liste d’achats — ${project.title}\n\n${text}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const renderSection = (
    title: string,
    list: ComparisonRow[],
    toneClass: string,
  ) => (
    <div className="rounded-lg border border-white/10 bg-[#041820]/70 overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2 text-xs font-semibold">
        <span className={toneClass}>{title} ({list.length})</span>
      </div>
      {list.length === 0 ? (
        <p className="px-4 py-3 text-xs text-[#64748B]">Aucune pièce dans ce groupe.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <tbody className="divide-y divide-white/10">
              {list.map((row) => {
                const diag =
                  row.status === 'available'
                    ? 'Disponible'
                    : row.status === 'insufficient'
                      ? `Insuffisant : ${row.missingQty} manquante${row.missingQty > 1 ? 's' : ''}`
                      : `Manquant : ${row.missingQty}`;
                const val =
                  row.part.linkedInventoryId === '__NONE__'
                    ? '__NONE__'
                    : row.part.linkedInventoryId || row.matchedItem?.id || '__NONE__';
                return (
                  <tr key={row.part.id} className="hover:bg-white/[0.03]">
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-[#ECFEFF]">{row.part.name}</p>
                      <p className="text-[11px] text-[#99F6E4]/60">
                        {row.part.category} · {row.part.role}
                      </p>
                    </td>
                    <td className="w-24 px-2 py-2.5 text-right font-mono tabular-nums text-[#E2E8F0]">
                      {row.availableQty} / {row.requiredQty}
                    </td>
                    <td className={`w-40 px-2 py-2.5 font-medium ${toneClass}`}>
                      {diag}
                    </td>
                    <td className="w-52 px-4 py-2.5">
                      <select
                        value={val}
                        onChange={(e) => onLinkPart(row.part.id, e.target.value)}
                        className="h-7 w-full rounded border border-[#2DD4BF]/25 bg-[#020B0F] px-2 text-[11px] text-[#E2E8F0]"
                      >
                        <option value="__NONE__">Non associée</option>
                        {inventory.map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {inv.name} ({inv.quantity})
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2DD4BF]/20 pb-3">
        <div>
          <h2 className="text-lg font-semibold text-[#CCFBF1]">Pièces & stock</h2>
          <p className="text-xs text-[#99F6E4]/70 tabular-nums">
            <span className="text-[#34D399]">{available.length} disponibles</span> ·{' '}
            <span className="text-[#FBBF24]">{insufficient.length} insuffisantes</span> ·{' '}
            <span className="text-[#F87171]">{missing.length} manquantes</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenInventory}
          className="h-8 rounded border border-[#2DD4BF]/40 bg-[#06242C] px-3 text-xs font-medium text-[#5EEAD4] hover:bg-[#0D3B46]"
        >
          Ouvrir l’inventaire
        </button>
      </div>

      <div className="space-y-3">
        {renderSection('Disponibles', available, 'text-[#34D399]')}
        {renderSection('Insuffisantes', insufficient, 'text-[#FBBF24]')}
        {renderSection('Manquantes', missing, 'text-[#F87171]')}
      </div>

      {/* Liste d'achats intégrée */}
      <div className="rounded-lg border border-[#2DD4BF]/30 bg-[#041D25]/85 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <h3 className="text-sm font-semibold text-[#CCFBF1]">
            Liste d’achats ({needed.length})
          </h3>
          {needed.length > 0 ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 text-[11px] text-[#E2E8F0] hover:bg-white/10"
              >
                {copied ? <Check className="h-3 w-3 text-[#34D399]" /> : <Copy className="h-3 w-3" />}
                {copied ? 'Copiée' : 'Copier'}
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerFileDownload(
                    shoppingListToMarkdown(project, rows),
                    `achats-${slugifyFilename(project.title)}.md`,
                    'text/markdown;charset=utf-8',
                  )
                }
                className="inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 text-[11px] text-[#E2E8F0] hover:bg-white/10"
              >
                <Download className="h-3 w-3" /> Markdown
              </button>
            </div>
          ) : null}
        </div>

        {needed.length === 0 ? (
          <p className="pt-3 text-xs text-[#34D399]">
            Toutes les pièces nécessaires sont déjà en stock.
          </p>
        ) : (
          <div className="mt-2 divide-y divide-white/10">
            {needed.map((row) => (
              <div key={row.shoppingKey} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <button
                  type="button"
                  onClick={() => onToggleShopping(row.shoppingKey)}
                  className="flex items-center gap-2.5 text-left text-xs"
                >
                  <span
                    className={`flex h-3.5 w-3.5 items-center justify-center rounded border ${
                      row.shoppingChecked
                        ? 'border-[#2DD4BF] bg-[#2DD4BF] text-[#031015]'
                        : 'border-[#5EEAD4]/45'
                    }`}
                  >
                    {row.shoppingChecked ? <Check className="h-2.5 w-2.5" /> : null}
                  </span>
                  <span className={row.shoppingChecked ? 'text-[#64748B] line-through' : 'text-[#ECFEFF]'}>
                    {row.part.name}{' '}
                    <span className="font-mono text-[#5EEAD4]">×{row.missingQty}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onPurchaseToStock(row)}
                  className="inline-flex h-7 items-center gap-1 rounded border border-[#2DD4BF]/35 bg-[#06242C] px-2.5 text-[11px] text-[#5EEAD4] hover:bg-[#0D3B46]"
                >
                  <PackagePlus className="h-3 w-3" />
                  +{row.missingQty} au stock
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── PANNEAU FICHIERS & HISTORIQUE DES VERSIONS ───────────────────────── */

interface FilesOverlayProps {
  project: ProjectRecord;
  onRestoreVersion: (snap: ProjectVersionSnapshot) => void;
}

export function FilesOverlay({ project, onRestoreVersion }: FilesOverlayProps) {
  const [previewSnap, setPreviewSnap] = useState<ProjectVersionSnapshot | null>(null);

  return (
    <div className="space-y-5">
      <div className="border-b border-[#2DD4BF]/20 pb-3">
        <h2 className="text-lg font-semibold text-[#CCFBF1]">Fichiers & versions</h2>
        <p className="text-xs text-[#99F6E4]/70">
          Exports lisibles du projet et historique complet des versions enregistrées.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() =>
            triggerFileDownload(
              projectToMarkdown(project),
              `${slugifyFilename(project.title)}-v${project.currentVersion}.md`,
              'text/markdown;charset=utf-8',
            )
          }
          className="flex items-center gap-3 rounded-lg border border-[#2DD4BF]/30 bg-[#041820]/80 p-3.5 text-left transition-colors hover:border-[#2DD4BF]"
        >
          <FileText className="h-5 w-5 shrink-0 text-[#5EEAD4]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-[#ECFEFF]">Plan.md</p>
            <p className="text-[11px] text-[#99F6E4]/65">Télécharger en Markdown</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            triggerFileDownload(
              JSON.stringify(project.parts, null, 2),
              `pieces-${slugifyFilename(project.title)}.json`,
              'application/json;charset=utf-8',
            )
          }
          className="flex items-center gap-3 rounded-lg border border-[#2DD4BF]/30 bg-[#041820]/80 p-3.5 text-left transition-colors hover:border-[#2DD4BF]"
        >
          <FileCode2 className="h-5 w-5 shrink-0 text-[#5EEAD4]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-[#ECFEFF]">Pieces.json</p>
            <p className="text-[11px] text-[#99F6E4]/65">{project.parts.length} références</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            triggerFileDownload(
              JSON.stringify(project, null, 2),
              `${slugifyFilename(project.title)}-complet.json`,
              'application/json;charset=utf-8',
            )
          }
          className="flex items-center gap-3 rounded-lg border border-[#2DD4BF]/30 bg-[#041820]/80 p-3.5 text-left transition-colors hover:border-[#2DD4BF]"
        >
          <Download className="h-5 w-5 shrink-0 text-[#5EEAD4]" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-[#ECFEFF]">Projet.json</p>
            <p className="text-[11px] text-[#99F6E4]/65">Archive avec historique</p>
          </div>
        </button>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#99F6E4]">
          <History className="h-4 w-4 text-[#5EEAD4]" aria-hidden="true" />
          <span>Historique des versions ({project.versions.length})</span>
        </div>

        <div className="space-y-2">
          {project.versions.map((snap) => {
            const isCurrent = snap.version === project.currentVersion;
            const isPreview = previewSnap?.version === snap.version;
            return (
              <div
                key={`${snap.version}-${snap.createdAt}`}
                className="rounded-lg border border-white/10 bg-[#041820]/70 px-4 py-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs">
                    <span className="font-mono font-semibold text-[#5EEAD4] tabular-nums">
                      v{snap.version}
                    </span>
                    <span className="mx-1.5 text-white/25">·</span>
                    <span className="text-[#ECFEFF]">{snap.note}</span>
                    <span className="mx-1.5 text-white/25">·</span>
                    <span className="text-[#94A3B8] tabular-nums">
                      {formatDateTimeFr(snap.createdAt)}
                    </span>
                    {isCurrent ? (
                      <span className="ml-2 text-[#34D399]">Active</span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewSnap(isPreview ? null : snap)}
                      className="rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-[#E2E8F0] hover:bg-white/10"
                    >
                      {isPreview ? 'Masquer' : 'Aperçu'}
                    </button>
                    {!isCurrent ? (
                      <button
                        type="button"
                        onClick={() => onRestoreVersion(snap)}
                        className="inline-flex items-center gap-1 rounded border border-[#2DD4BF]/40 bg-[#06242C] px-2.5 py-1 text-[11px] text-[#5EEAD4] hover:bg-[#0D3B46]"
                      >
                        <RotateCcw className="h-3 w-3" /> Restaurer
                      </button>
                    ) : null}
                  </div>
                </div>
                {isPreview ? (
                  <p className="mt-2 border-t border-white/10 pt-2 text-xs text-[#99F6E4]/75">
                    {snap.summary} ({snap.phases.length} phases · {snap.parts.length} pièces)
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ─── PANNEAU IDÉES & CLARIFICATIONS ────────────────────────────────────── */

interface IdeasOverlayProps {
  project: ProjectRecord;
  onAddIdea: (title: string, note: string) => void;
  onDeleteIdea: (ideaId: string) => void;
}

export function IdeasOverlay({ project, onAddIdea, onDeleteIdea }: IdeasOverlayProps) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const ideas: ProjectIdea[] = project.ideas ?? [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddIdea(title.trim(), note.trim());
    setTitle('');
    setNote('');
  };

  return (
    <div className="space-y-5">
      <div className="border-b border-[#818CF8]/30 pb-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-[#E0E7FF]">
          <Lightbulb className="h-4 w-4 text-[#A5B4FC]" aria-hidden="true" />
          Idées, hypothèses et précisions
        </h2>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Nouvelle idée ou variante…"
          className="h-9 rounded border border-[#818CF8]/30 bg-[#070B22] px-3 text-xs text-[#EEF2FF] placeholder:text-[#A5B4FC]/45 focus:border-[#818CF8] focus:outline-none"
        />
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note courte (optionnel)"
          className="h-9 rounded border border-[#818CF8]/30 bg-[#070B22] px-3 text-xs text-[#EEF2FF] placeholder:text-[#A5B4FC]/45 focus:border-[#818CF8] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!title.trim()}
          className="h-9 rounded border border-[#818CF8] bg-[#4F46E5]/50 px-4 text-xs font-medium text-[#EEF2FF] hover:bg-[#4F46E5]/80 disabled:opacity-45"
        >
          Ajouter
        </button>
      </form>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-white/10 bg-[#0C1028]/70 p-4">
          <h3 className="text-xs font-semibold text-[#C7D2FE]">Idées ajoutées ({ideas.length})</h3>
          {ideas.length === 0 ? (
            <p className="mt-2 text-xs text-[#94A3B8]">
              Aucune variante enregistrée pour l’instant.
            </p>
          ) : (
            <ul className="mt-2.5 space-y-2">
              {ideas.map((idea) => (
                <li
                  key={idea.id}
                  className="flex items-start justify-between gap-2 rounded border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-[#EEF2FF]">{idea.title}</p>
                    {idea.note ? <p className="mt-0.5 text-[#94A3B8]">{idea.note}</p> : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteIdea(idea.id)}
                    className="text-[#94A3B8] hover:text-[#F87171]"
                    aria-label="Supprimer l’idée"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-white/10 bg-[#0C1028]/70 p-4 space-y-3">
          <div>
            <h3 className="text-xs font-semibold text-[#C7D2FE]">Hypothèses retenues</h3>
            {project.assumptions.length === 0 ? (
              <p className="mt-1.5 text-xs text-[#94A3B8]">Aucune hypothèse spécifique.</p>
            ) : (
              <ul className="mt-1.5 space-y-1 text-xs text-[#CBD5E1]">
                {project.assumptions.map((a, i) => (
                  <li key={i}>· {a}</li>
                ))}
              </ul>
            )}
          </div>

          {project.clarifications.length > 0 ? (
            <div className="border-t border-white/10 pt-3">
              <h3 className="text-xs font-semibold text-[#C7D2FE]">Questions de clarification</h3>
              <ul className="mt-1.5 space-y-1.5 text-xs text-[#CBD5E1]">
                {project.clarifications.map((c) => (
                  <li key={c.id}>
                    <p className="text-[#A5B4FC]">{c.question}</p>
                    <p className="text-[#E2E8F0]">{c.answer || '(non précisé)'}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ─── PANNEAU INVENTAIRE ────────────────────────────────────────────────── */

interface InventoryOverlayProps {
  items: InventoryItem[];
  categories: string[];
  onOpenScan: () => void;
  onAddManual: (item: InventoryItem, customCategory?: string) => void;
  onUpdateItem: (item: InventoryItem, customCategory?: string) => void;
  onAdjustQty: (id: string, delta: number) => void;
  onDeleteItem: (id: string) => void;
}

export function InventoryOverlay({
  items,
  categories,
  onOpenScan,
  onAddManual,
  onUpdateItem,
  onAdjustQty,
  onDeleteItem,
}: InventoryOverlayProps) {
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [name, setName] = useState('');
  const [cat, setCat] = useState(categories[0] ?? 'Électronique');
  const [qty, setQty] = useState(1);
  const [loc, setLoc] = useState('');
  const [photoView, setPhotoView] = useState<{ title: string; url: string | null } | null>(null);

  const filtered = useMemo(() => {
    const q = normalizeText(query);
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return normalizeText(`${item.name} ${item.category} ${item.location ?? ''}`).includes(q);
    });
  }, [items, query, categoryFilter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const now = new Date().toISOString();
    if (editing) {
      onUpdateItem({
        ...editing,
        name: name.trim(),
        category: cat,
        quantity: Math.max(0, Math.round(qty) || 0),
        location: loc.trim() || undefined,
        updatedAt: now,
      });
    } else {
      onAddManual({
        id: createId('inv'),
        name: name.trim(),
        category: cat,
        quantity: Math.max(0, Math.round(qty) || 0),
        location: loc.trim() || undefined,
        addedAt: now,
        updatedAt: now,
      });
    }
    setShowAdd(false);
    setEditing(null);
    setName('');
    setQty(1);
    setLoc('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2DD4BF]/20 pb-3">
        <div>
          <h2 className="text-lg font-semibold text-[#CCFBF1]">Inventaire d’atelier</h2>
          <p className="text-xs text-[#99F6E4]/70 tabular-nums">
            {items.length} références · stockage local privé
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenScan}
            className="inline-flex h-9 items-center gap-1.5 rounded border border-[#2DD4BF] bg-[#0D9488]/65 px-3.5 text-xs font-semibold text-[#CCFBF1] hover:bg-[#0D9488]"
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            Analyser une photo
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setName('');
              setQty(1);
              setLoc('');
              setShowAdd((p) => !p);
            }}
            className="inline-flex h-9 items-center gap-1 rounded border border-white/15 bg-white/5 px-3 text-xs text-[#E2E8F0] hover:bg-white/10"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Ajout manuel
          </button>
        </div>
      </div>

      {showAdd ? (
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-2 rounded-lg border border-[#2DD4BF]/25 bg-[#041820]/85 p-3 sm:grid-cols-[1.5fr_1fr_90px_1fr_auto]"
        >
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom de la pièce"
            className="h-8 rounded border border-[#2DD4BF]/25 bg-[#020B0F] px-2.5 text-xs text-[#ECFEFF]"
          />
          <select
            value={cat}
            onChange={(e) => setCat(e.target.value)}
            className="h-8 rounded border border-[#2DD4BF]/25 bg-[#020B0F] px-2 text-xs text-[#ECFEFF]"
          >
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            value={qty}
            onChange={(e) => setQty(Number(e.target.value) || 0)}
            className="h-8 rounded border border-[#2DD4BF]/25 bg-[#020B0F] px-2 text-right font-mono text-xs text-[#ECFEFF]"
          />
          <input
            type="text"
            value={loc}
            onChange={(e) => setLoc(e.target.value)}
            placeholder="Emplacement (optionnel)"
            className="h-8 rounded border border-[#2DD4BF]/25 bg-[#020B0F] px-2.5 text-xs text-[#ECFEFF]"
          />
          <button
            type="submit"
            className="h-8 rounded border border-[#2DD4BF] bg-[#0D9488]/65 px-3 text-xs font-medium text-[#CCFBF1]"
          >
            {editing ? 'Sauver' : 'Ajouter'}
          </button>
        </form>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5EEAD4]/60" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher une pièce, catégorie ou boîte…"
            className="h-8 w-full rounded border border-[#2DD4BF]/25 bg-[#020B0F] pl-8 pr-3 text-xs text-[#ECFEFF] placeholder:text-[#5EEAD4]/40 focus:border-[#2DD4BF] focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-8 rounded border border-[#2DD4BF]/25 bg-[#020B0F] px-2.5 text-xs text-[#E2E8F0]"
        >
          <option value="all">Toutes catégories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#2DD4BF]/25 py-10 text-center text-xs text-[#99F6E4]/70">
          {items.length === 0
            ? 'Aucune pièce en stock. Lancez une analyse photo ou ajoutez une pièce manuellement.'
            : 'Aucun résultat pour ce filtre.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-white/10 bg-[#041820]/70">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[#99F6E4]/70">
                <th className="px-3.5 py-2.5">Pièce</th>
                <th className="w-36 px-3 py-2.5">Catégorie</th>
                <th className="w-32 px-3 py-2.5">Emplacement</th>
                <th className="w-28 px-3 py-2.5 text-right">Quantité</th>
                <th className="w-24 px-3 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-white/[0.03]">
                  <td className="px-3.5 py-2.5">
                    <p className="font-medium text-[#ECFEFF]">{item.name}</p>
                    {item.confidence !== undefined ? (
                      <p className="text-[11px] text-[#5EEAD4]/60 font-mono tabular-nums">
                        Confiance {item.confidence}%
                      </p>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 text-[#CBD5E1]">{item.category}</td>
                  <td className="px-3 py-2.5 text-[#94A3B8]">{item.location || '—'}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onAdjustQty(item.id, -1)}
                        disabled={item.quantity <= 0}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-black/30 text-[#E2E8F0] disabled:opacity-35"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="min-w-[2rem] text-right font-mono tabular-nums text-[#ECFEFF]">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAdjustQty(item.id, 1)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-white/15 bg-black/30 text-[#E2E8F0]"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      {item.photoId ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const url = await getPhoto(item.photoId!);
                            setPhotoView({ title: item.name, url });
                          }}
                          className="p-1 text-[#5EEAD4] hover:text-white"
                          aria-label="Voir photo"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(item);
                          setName(item.name);
                          setCat(item.category);
                          setQty(item.quantity);
                          setLoc(item.location ?? '');
                          setShowAdd(true);
                        }}
                        className="p-1 text-[#94A3B8] hover:text-white"
                        aria-label="Modifier"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        className="p-1 text-[#94A3B8] hover:text-[#F87171]"
                        aria-label="Supprimer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {photoView ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setPhotoView(null)}
        >
          <div
            className="max-w-xl rounded-xl border border-[#2DD4BF]/40 bg-[#041820] p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-4">
              <span className="text-sm font-medium text-[#CCFBF1]">{photoView.title}</span>
              <button type="button" onClick={() => setPhotoView(null)} className="text-[#94A3B8] hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            {photoView.url ? (
              <img src={photoView.url} alt={photoView.title} className="max-h-[65vh] rounded" referrerPolicy="no-referrer" />
            ) : (
              <p className="text-xs text-[#94A3B8]">Photo introuvable.</p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ─── PANNEAU SAUVEGARDE / PARAMÈTRES ───────────────────────────────────── */

interface SettingsOverlayProps {
  workspace: AdaWorkspaceData;
  videoDevices: Array<{ deviceId: string; label: string }>;
  selectedCameraId: string;
  activeCameraLabel: string;
  videoEnabled: boolean;
  onSelectCamera: (deviceId: string) => void;
  onRefreshCameras: () => void;
  audioDevices: Array<{ deviceId: string; label: string }>;
  selectedMicId: string;
  activeMicLabel: string;
  audioSettings: AudioProcessingSettings;
  onSelectMic: (deviceId: string) => void;
  onRefreshMics: () => void;
  onUpdateAudioSettings: (patch: Partial<AudioProcessingSettings>) => void;
  quota?: {
    date: string;
    dailyUsed: number;
    dailyLimit: number;
    remaining: number;
    liveSessionsToday: number;
    errorsToday: number;
    warning: boolean;
  } | null;
  authEnvManaged?: boolean;
  onLockSession?: () => void;
  hasCustomLayout?: boolean;
  onResetLayout?: () => void;
  conversation: ConversationMessage[];
  onClearConversation?: () => void;
  memoryNotes: MemoryNote[];
  onAddMemoryNote: (category: MemoryCategory, text: string) => void;
  onUpdateMemoryNote: (id: string, patch: Partial<Pick<MemoryNote, 'text' | 'category' | 'active'>>) => void;
  onDeleteMemoryNote: (id: string) => void;
  contextPreview?: string;
  userProfile: UserProfile;
  onUpdateUserProfile: (patch: Partial<UserProfile>) => void;
  adaIdentity: AdaIdentitySettings;
  activeFaceUrl: string;
  onUpdateAdaIdentity: (patch: Partial<AdaIdentitySettings>) => void;
  onAssimilateAdaFace: (file: File) => Promise<{ ok: boolean; message: string }>;
  onDeleteAdaFace: (id: string) => void;
  onExportZip: () => Promise<string>;
  onImportBackupFile: (file: File) => Promise<string>;
  onReset: () => Promise<void>;
}

export function SettingsOverlay({
  workspace,
  videoDevices,
  selectedCameraId,
  activeCameraLabel,
  videoEnabled,
  onSelectCamera,
  onRefreshCameras,
  audioDevices,
  selectedMicId,
  activeMicLabel,
  audioSettings,
  onSelectMic,
  onRefreshMics,
  onUpdateAudioSettings,
  quota,
  authEnvManaged = false,
  onLockSession,
  hasCustomLayout = false,
  onResetLayout,
  conversation,
  onClearConversation,
  memoryNotes,
  onAddMemoryNote,
  onUpdateMemoryNote,
  onDeleteMemoryNote,
  contextPreview = '',
  userProfile,
  onUpdateUserProfile,
  adaIdentity,
  activeFaceUrl,
  onUpdateAdaIdentity,
  onAssimilateAdaFace,
  onDeleteAdaFace,
  onExportZip,
  onImportBackupFile,
  onReset,
}: SettingsOverlayProps) {
  const [photoStats, setPhotoStats] = useState({ count: 0, estimatedBytes: 0 });
  const [structBytes, setStructBytes] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [backupReport, setBackupReport] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showContextPreview, setShowContextPreview] = useState(false);
  const [newMemCat, setNewMemCat] = useState<MemoryCategory>('decision');
  const [newMemText, setNewMemText] = useState('');
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState('');
  const [testingMic, setTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micTestError, setMicTestError] = useState<string | null>(null);
  const micTestCleanupRef = useRef<(() => void) | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const faceFileRef = useRef<HTMLInputElement | null>(null);
  const [faceBusy, setFaceBusy] = useState(false);
  const [faceFeedback, setFaceFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [faceThumbs, setFaceThumbs] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    const loadThumbs = async () => {
      const next: Record<string, string> = {};
      for (const ref of adaIdentity.references) {
        const url = await getPhoto(ref.photoId);
        if (url && active) next[ref.id] = url;
      }
      if (active) setFaceThumbs(next);
    };
    void loadThumbs();
    return () => {
      active = false;
    };
  }, [adaIdentity.references]);

  const handleFaceUpload = async (file: File | undefined) => {
    if (!file) return;
    setFaceBusy(true);
    setFaceFeedback(null);
    try {
      const res = await onAssimilateAdaFace(file);
      setFaceFeedback({ ok: res.ok, text: res.message });
    } catch (err) {
      setFaceFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Impossible d’analyser ce portrait.',
      });
    } finally {
      setFaceBusy(false);
      if (faceFileRef.current) faceFileRef.current.value = '';
    }
  };

  const allFaceRefs: AdaFaceReference[] = [
    ...BUILTIN_FACE_REFERENCES,
    ...adaIdentity.references,
  ];
  const activeFaceRef =
    allFaceRefs.find((r) => r.id === adaIdentity.activeFaceId) ?? MBIGOU_ADA_FACE_REFERENCE;

  useEffect(() => {
    setStructBytes(estimateLocalStorageBytes());
    void getPhotoStats().then(setPhotoStats);
  }, [workspace, conversation, memoryNotes]);

  useEffect(() => {
    onRefreshCameras();
    onRefreshMics();
  }, [onRefreshCameras, onRefreshMics]);

  useEffect(() => {
    return () => {
      micTestCleanupRef.current?.();
    };
  }, []);

  const stopMicTest = () => {
    micTestCleanupRef.current?.();
    micTestCleanupRef.current = null;
    setTestingMic(false);
    setMicLevel(0);
  };

  const toggleMicTest = async () => {
    if (testingMic) {
      stopMicTest();
      return;
    }
    setMicTestError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicTestError('Test micro indisponible dans ce navigateur.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(selectedMicId ? { deviceId: { exact: selectedMicId } } : {}),
          echoCancellation: audioSettings.echoCancellation,
          noiseSuppression: audioSettings.noiseSuppression,
          autoGainControl: audioSettings.autoGainControl,
        },
      });
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtxCtor();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      let raf = 0;

      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.min(100, Math.round(Math.sqrt(sum / buf.length) * 320));
        setMicLevel(rms);
        raf = window.requestAnimationFrame(tick);
      };
      raf = window.requestAnimationFrame(tick);
      setTestingMic(true);
      onRefreshMics();

      micTestCleanupRef.current = () => {
        window.cancelAnimationFrame(raf);
        src.disconnect();
        void ctx.close().catch(() => {});
        for (const t of stream.getTracks()) t.stop();
      };
    } catch {
      setMicTestError('Impossible d’accéder au microphone sélectionné. Vérifiez les permissions.');
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBackupReport(null);
    setBackupBusy(true);
    try {
      const report = await onImportBackupFile(file);
      setBackupReport(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Archive de sauvegarde invalide.');
    } finally {
      setBackupBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleExportZipClick = async () => {
    setError(null);
    setBackupReport(null);
    setBackupBusy(true);
    try {
      const report = await onExportZip();
      setBackupReport(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de création de l’archive ZIP.');
    } finally {
      setBackupBusy(false);
    }
  };

  const memoryCategories: Array<{ id: MemoryCategory; label: string }> = [
    { id: 'decision', label: 'Décision' },
    { id: 'preference', label: 'Préférence' },
    { id: 'contrainte', label: 'Contrainte' },
    { id: 'priorite', label: 'Priorité' },
    { id: 'rappel', label: 'À ne pas oublier' },
  ];

  const getMemoryLabel = (cat: MemoryCategory) =>
    memoryCategories.find((c) => c.id === cat)?.label ?? cat;

  const activeMemoryCount = memoryNotes.filter((n) => n.active).length;

  return (
    <div className="space-y-6">
      {/* Identité & civilités d'Ada */}
      <section className="space-y-3 rounded-lg border border-[#5EEAD4]/30 bg-[#05202A]/75 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#CCFBF1]">
              <UserRound className="h-4 w-4 text-[#5EEAD4]" aria-hidden="true" />
              Votre identité &amp; civilités
            </h2>
            <p className="mt-0.5 text-xs text-[#99F6E4]/75">
              Astra utilise ces informations pour vous reconnaître et adapter naturellement ses salutations et son ton.
            </p>
          </div>
          <span className="rounded border border-[#5EEAD4]/30 bg-[#021218]/80 px-2.5 py-1 font-mono text-[11px] text-[#99F6E4]">
            « {getFrenchGreeting(userProfile)} »
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="ada-profile-name"
              className="mb-1 block text-[11px] font-medium text-[#99F6E4]/85"
            >
              Prénom ou nom
            </label>
            <input
              id="ada-profile-name"
              type="text"
              value={userProfile.displayName}
              onChange={(e) => onUpdateUserProfile({ displayName: e.target.value })}
              placeholder="Ex. : Gabriel"
              maxLength={60}
              className="h-10 w-full rounded border border-[#2DD4BF]/35 bg-[#020C10]/85 px-3 text-base text-[#ECFEFF] placeholder:text-[#5EEAD4]/35 focus:border-[#5EEAD4] focus:outline-none sm:h-9 sm:text-xs"
            />
          </div>

          <div>
            <label
              htmlFor="ada-profile-salutation"
              className="mb-1 block text-[11px] font-medium text-[#99F6E4]/85"
            >
              Formule d’adresse
            </label>
            <input
              id="ada-profile-salutation"
              type="text"
              value={userProfile.salutation}
              onChange={(e) => onUpdateUserProfile({ salutation: e.target.value })}
              placeholder="Ex. : Monsieur, Madame, Chef…"
              maxLength={40}
              className="h-10 w-full rounded border border-[#2DD4BF]/35 bg-[#020C10]/85 px-3 text-base text-[#ECFEFF] placeholder:text-[#5EEAD4]/35 focus:border-[#5EEAD4] focus:outline-none sm:h-9 sm:text-xs"
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {['Monsieur', 'Madame', 'Chef', 'Prénom seul'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onUpdateUserProfile({ salutation: preset })}
                  className={`rounded border px-2 py-0.5 text-[11px] transition-colors ${
                    userProfile.salutation.toLowerCase() === preset.toLowerCase()
                      ? 'border-[#5EEAD4] bg-[#0D9488]/60 text-white'
                      : 'border-white/12 bg-white/5 text-[#CCFBF1]/80 hover:border-[#5EEAD4]/50'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-[#99F6E4]/85">Registre relationnel</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {(Object.keys(CIVILITY_STYLE_LABELS) as CivilityStyle[]).map((styleKey) => {
              const info = CIVILITY_STYLE_LABELS[styleKey];
              const selected = userProfile.civilityStyle === styleKey;
              return (
                <button
                  key={styleKey}
                  type="button"
                  onClick={() => onUpdateUserProfile({ civilityStyle: styleKey })}
                  className={`rounded-lg border p-2.5 text-left transition-colors ${
                    selected
                      ? 'border-[#5EEAD4] bg-[#0D9488]/40 text-[#F0FDFA]'
                      : 'border-white/12 bg-[#020C10]/60 text-[#CCFBF1]/80 hover:border-[#5EEAD4]/45'
                  }`}
                >
                  <p className="text-xs font-semibold">{info.label}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#99F6E4]/70">
                    {info.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Visage & réseau neuronal d'Ada */}
      <section className="space-y-4 rounded-lg border border-[#EAB350]/30 bg-[#051B22]/80 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border border-[#EAB350]/60 bg-[#02060A] shadow-[0_0_24px_rgba(45,212,191,0.22)]">
              <img
                src={activeFaceUrl}
                alt={activeFaceRef.label}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-top"
              />
            </div>
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-[#FDE68A]">
                <Wand2 className="h-4 w-4 text-[#EAB350]" aria-hidden="true" />
                Visage &amp; réseau neuronal d’Astra
              </h2>
              <p className="mt-0.5 text-xs text-[#99F6E4]/75">
                Confiez des images du visage d’Astra : elle les identifie, en extrait la lumière et s’en imprègne dans son noyau central.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={faceFileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleFaceUpload(e.target.files?.[0])}
            />
            <button
              type="button"
              disabled={faceBusy}
              onClick={() => faceFileRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded border border-[#EAB350]/55 bg-[#EAB350]/15 px-3 text-xs font-medium text-[#FEF3C7] transition-colors hover:bg-[#EAB350]/25 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {faceBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {faceBusy ? 'Assimilation…' : 'Importer un visage'}
            </button>
          </div>
        </div>

        {faceFeedback ? (
          <div
            className={`rounded border px-3 py-2 text-xs ${
              faceFeedback.ok
                ? 'border-[#34D399]/40 bg-[#064E3B]/35 text-[#D1FAE5]'
                : 'border-[#FBBF24]/45 bg-[#78350F]/35 text-[#FEF3C7]'
            }`}
          >
            {faceFeedback.text}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() =>
              onUpdateAdaIdentity({ showFaceInCore: !adaIdentity.showFaceInCore })
            }
            className={`flex items-center justify-between rounded border px-3 py-2 text-left text-xs transition-colors ${
              adaIdentity.showFaceInCore
                ? 'border-[#5EEAD4]/60 bg-[#0D9488]/30 text-[#ECFEFF]'
                : 'border-white/12 bg-[#020C10]/60 text-[#99F6E4]/70'
            }`}
          >
            <span>Afficher dans le noyau</span>
            <span className="font-mono text-[10px] uppercase">
              {adaIdentity.showFaceInCore ? 'ACTIF' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateAdaIdentity({ assimilateColors: !adaIdentity.assimilateColors })
            }
            className={`flex items-center justify-between rounded border px-3 py-2 text-left text-xs transition-colors ${
              adaIdentity.assimilateColors
                ? 'border-[#EAB350]/60 bg-[#EAB350]/18 text-[#FEF3C7]'
                : 'border-white/12 bg-[#020C10]/60 text-[#99F6E4]/70'
            }`}
          >
            <span>Imprégner les couleurs</span>
            <span className="font-mono text-[10px] uppercase">
              {adaIdentity.assimilateColors ? 'ACTIF' : 'OFF'}
            </span>
          </button>

          <label className="flex flex-col justify-center rounded border border-white/12 bg-[#020C10]/60 px-3 py-2 text-[11px] text-[#99F6E4]/85">
            <span className="flex items-center justify-between">
              <span>Intensité de présence</span>
              <span className="font-mono text-[#FDE68A]">
                {Math.round(adaIdentity.blendOpacity * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0.25}
              max={0.95}
              step={0.05}
              value={adaIdentity.blendOpacity}
              onChange={(e) =>
                onUpdateAdaIdentity({ blendOpacity: Number(e.target.value) })
              }
              className="mt-1.5 h-1.5 w-full cursor-pointer accent-[#EAB350]"
            />
          </label>
        </div>

        {/* Bibliothèque des visages enregistrés */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {allFaceRefs.map((ref) => {
            const isSelected = ref.id === activeFaceRef.id;
            const isBuiltin = isBuiltinFaceId(ref.id);
            const thumbUrl = isBuiltin ? getBuiltinFaceUrl(ref.id) : faceThumbs[ref.id];
            const crop = ref.crop;
            return (
              <div
                key={ref.id}
                className={`group flex items-start gap-2.5 rounded-lg border p-2.5 transition-colors ${
                  isSelected
                    ? 'border-[#EAB350]/75 bg-[#0A252E]/90'
                    : 'border-white/12 bg-[#020C10]/65 hover:border-[#5EEAD4]/40'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onUpdateAdaIdentity({ activeFaceId: ref.id })}
                  className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                >
                  <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border border-white/20 bg-[#02060A]">
                    {thumbUrl ? (
                      crop ? (
                        <img
                          src={thumbUrl}
                          alt={ref.label}
                          referrerPolicy="no-referrer"
                          className="absolute max-w-none"
                          style={{
                            width: `${(1 / crop.w) * 100}%`,
                            height: `${(1 / crop.h) * 100}%`,
                            left: `${-(crop.x / crop.w) * 100}%`,
                            top: `${-(crop.y / crop.h) * 100}%`,
                          }}
                        />
                      ) : (
                        <img
                          src={thumbUrl}
                          alt={ref.label}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover object-top"
                        />
                      )
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#5EEAD4]/50">
                        <ImageIcon className="h-4 w-4" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-xs font-semibold text-[#ECFEFF]">
                        {ref.label}
                      </p>
                      {isSelected ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[#EAB350]" aria-hidden="true" />
                      ) : null}
                    </div>
                    {ref.description ? (
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#99F6E4]/70">
                        {ref.description}
                      </p>
                    ) : null}
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-white/20"
                        style={{ backgroundColor: `rgb(${ref.palette.primary})` }}
                        title="Couleur principale assimilée"
                      />
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-white/20"
                        style={{ backgroundColor: `rgb(${ref.palette.secondary})` }}
                        title="Couleur secondaire assimilée"
                      />
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-white/20"
                        style={{ backgroundColor: `rgb(${ref.palette.gold})` }}
                        title="Accent lumineux assimilé"
                      />
                      {ref.traits && ref.traits.length > 0 ? (
                        <span className="truncate text-[10px] text-[#FDE68A]/75">
                          {ref.traits.slice(0, 2).join(' · ')}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </button>
                {!isBuiltin ? (
                  <button
                    type="button"
                    onClick={() => onDeleteAdaFace(ref.id)}
                    aria-label={`Supprimer ${ref.label}`}
                    title="Retirer ce portrait"
                    className="rounded p-1 text-[#94A3B8] transition-colors hover:bg-red-500/20 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* Sécurité & Quota d'usage */}
      <section className="space-y-3 rounded-lg border border-[#2DD4BF]/25 bg-[#041820]/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#CCFBF1]">
              <ShieldCheck className="h-4 w-4 text-[#5EEAD4]" aria-hidden="true" />
              Sécurité et usage quotidien
            </h2>
            <p className="mt-0.5 text-xs text-[#99F6E4]/70">
              {authEnvManaged
                ? 'Accès protégé par ADA_ACCESS_PASSCODE (configuré côté serveur).'
                : 'Accès protégé par votre code d’initialisation (définissez ADA_ACCESS_PASSCODE sur Render pour le conserver après redémarrage).'}
            </p>
          </div>
          {onLockSession ? (
            <button
              type="button"
              onClick={onLockSession}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-[#2DD4BF]/40 bg-white/5 px-3 text-xs font-medium text-[#CCFBF1] hover:bg-white/10"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Verrouiller
            </button>
          ) : null}
        </div>

        {quota ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded border border-white/10 bg-[#020C10]/70 p-2.5">
              <p className="text-[11px] text-[#99F6E4]/65">Appels du jour</p>
              <p
                className={`mt-0.5 font-mono text-base font-semibold tabular-nums ${
                  quota.warning ? 'text-[#FDE68A]' : 'text-[#ECFEFF]'
                }`}
              >
                {quota.dailyUsed} / {quota.dailyLimit}
              </p>
            </div>
            <div className="rounded border border-white/10 bg-[#020C10]/70 p-2.5">
              <p className="text-[11px] text-[#99F6E4]/65">Restants</p>
              <p className="mt-0.5 font-mono text-base font-semibold text-[#5EEAD4] tabular-nums">
                {quota.remaining}
              </p>
            </div>
            <div className="rounded border border-white/10 bg-[#020C10]/70 p-2.5">
              <p className="text-[11px] text-[#99F6E4]/65">Sessions Live</p>
              <p className="mt-0.5 font-mono text-base font-semibold text-[#ECFEFF] tabular-nums">
                {quota.liveSessionsToday}
              </p>
            </div>
            <div className="rounded border border-white/10 bg-[#020C10]/70 p-2.5">
              <p className="text-[11px] text-[#99F6E4]/65">Erreurs API</p>
              <p className="mt-0.5 font-mono text-base font-semibold text-[#ECFEFF] tabular-nums">
                {quota.errorsToday}
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {/* Sélection du microphone & traitement audio (ex. BM-800 / carte V8) */}
      <section className="space-y-3 rounded-lg border border-[#2DD4BF]/25 bg-[#041820]/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#CCFBF1]">
              <Mic className="h-4 w-4 text-[#5EEAD4]" aria-hidden="true" />
              Microphone et traitement audio
            </h2>
            <p className="mt-0.5 text-xs text-[#99F6E4]/70">
              Choisissez votre micro externe (ex. BM-800 / carte V8) et ajustez les filtres navigateur.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefreshMics}
              className="inline-flex h-8 items-center gap-1.5 rounded border border-[#2DD4BF]/35 bg-white/5 px-2.5 text-xs text-[#CCFBF1] hover:bg-white/10"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Actualiser
            </button>
            <button
              type="button"
              onClick={() => void toggleMicTest()}
              className={`inline-flex h-8 items-center gap-1.5 rounded border px-3 text-xs font-medium ${
                testingMic
                  ? 'border-[#F59E0B]/60 bg-[#F59E0B]/20 text-[#FDE68A]'
                  : 'border-[#2DD4BF]/45 bg-[#0D9488]/35 text-[#CCFBF1] hover:bg-[#0D9488]/55'
              }`}
            >
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              {testingMic ? 'Arrêter le test' : 'Tester le signal'}
            </button>
          </div>
        </div>

        <select
          value={selectedMicId}
          onChange={(e) => {
            if (testingMic) stopMicTest();
            onSelectMic(e.target.value);
          }}
          aria-label="Sélectionner le microphone par défaut"
          className="h-10 w-full rounded border border-[#2DD4BF]/35 bg-[#020B0F] px-3 text-xs text-[#ECFEFF] focus:border-[#5EEAD4] focus:outline-none sm:text-sm"
        >
          <option value="">Automatique (micro par défaut du système)</option>
          {audioDevices.map((dev) => (
            <option key={dev.deviceId} value={dev.deviceId}>
              {dev.label}
            </option>
          ))}
        </select>

        {testingMic ? (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#99F6E4]/80">
              <span>Niveau d’entrée en direct</span>
              <span className="font-mono tabular-nums">{micLevel}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full transition-all duration-75 ${
                  micLevel > 82 ? 'bg-[#F87171]' : micLevel > 45 ? 'bg-[#34D399]' : 'bg-[#38BDF8]'
                }`}
                style={{ width: `${micLevel}%` }}
              />
            </div>
          </div>
        ) : null}

        {micTestError ? (
          <p className="text-xs text-[#FCA5A5]">{micTestError}</p>
        ) : (
          <p className="text-[11px] text-[#99F6E4]/70">
            {activeMicLabel
              ? `Entrée active : ${activeMicLabel}`
              : `${audioDevices.length} microphone${audioDevices.length > 1 ? 's' : ''} détecté${audioDevices.length > 1 ? 's' : ''}.`}
          </p>
        )}

        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
          {(
            [
              { key: 'echoCancellation', label: 'Annulation d’écho' },
              { key: 'noiseSuppression', label: 'Réduction du bruit' },
              { key: 'autoGainControl', label: 'Gain automatique' },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="flex cursor-pointer items-center justify-between rounded border border-white/10 bg-[#020C10]/65 px-3 py-2 text-xs text-[#CCFBF1]"
            >
              <span>{item.label}</span>
              <input
                type="checkbox"
                checked={audioSettings[item.key]}
                onChange={(e) => onUpdateAudioSettings({ [item.key]: e.target.checked })}
                className="h-4 w-4 accent-[#2DD4BF]"
              />
            </label>
          ))}
        </div>
        <p className="text-[11px] text-[#99F6E4]/60">
          Astuce carte son externe (V8 / BM-800) : désactivez la réduction de bruit ou le gain automatique si le son paraît compressé.
        </p>
      </section>

      {/* Sélection de la caméra (PC / externe) */}
      <section className="space-y-3 rounded-lg border border-[#2DD4BF]/25 bg-[#041820]/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#CCFBF1]">
              <Video className="h-4 w-4 text-[#5EEAD4]" aria-hidden="true" />
              Caméra par défaut
            </h2>
            <p className="mt-0.5 text-xs text-[#99F6E4]/70">
              Choisissez la webcam utilisée automatiquement au démarrage d’Astra et pour le scan photo.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshCameras}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[#2DD4BF]/35 bg-white/5 px-2.5 text-xs text-[#CCFBF1] hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Actualiser
          </button>
        </div>

        <div className="space-y-2">
          <select
            value={selectedCameraId}
            onChange={(e) => onSelectCamera(e.target.value)}
            aria-label="Sélectionner la caméra par défaut"
            className="h-10 w-full rounded border border-[#2DD4BF]/35 bg-[#020B0F] px-3 text-xs text-[#ECFEFF] focus:border-[#5EEAD4] focus:outline-none sm:text-sm"
          >
            <option value="">Automatique (caméra par défaut du PC)</option>
            {videoDevices.map((dev) => (
              <option key={dev.deviceId} value={dev.deviceId}>
                {dev.label}
              </option>
            ))}
          </select>

          <p className="text-[11px] text-[#99F6E4]/75">
            {videoDevices.length === 0
              ? 'Aucune caméra listée pour le moment. Branchez votre caméra externe puis cliquez sur Actualiser.'
              : videoEnabled && activeCameraLabel
                ? `Active actuellement : ${activeCameraLabel}`
                : `${videoDevices.length} caméra${videoDevices.length > 1 ? 's' : ''} détectée${videoDevices.length > 1 ? 's' : ''}. Le choix est mémorisé sur cet appareil.`}
          </p>
        </div>
      </section>

      {/* Disposition des cartes holographiques */}
      {onResetLayout ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2DD4BF]/25 bg-[#041820]/75 p-4">
          <div>
            <h2 className="text-sm font-semibold text-[#CCFBF1]">Disposition des cartes</h2>
            <p className="mt-0.5 text-xs text-[#99F6E4]/70">
              Glissez l’en-tête d’une carte pour la déplacer autour du cœur ; double-cliquez dessus pour la replacer.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetLayout}
            disabled={!hasCustomLayout}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[#2DD4BF]/40 bg-white/5 px-3 text-xs font-medium text-[#CCFBF1] transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Réinitialiser la disposition
          </button>
        </section>
      ) : null}

      {/* Mémoire structurée éditable */}
      <section className="space-y-3 rounded-lg border border-[#2DD4BF]/25 bg-[#041820]/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#CCFBF1]">
              <Brain className="h-4 w-4 text-[#5EEAD4]" aria-hidden="true" />
              Mémoire structurée validée
            </h2>
            <p className="mt-0.5 text-xs text-[#99F6E4]/70">
              {activeMemoryCount} élément{activeMemoryCount > 1 ? 's' : ''} actif{activeMemoryCount > 1 ? 's' : ''} transmis à chaque session. Vous contrôlez exactement ce qu’Astra retient.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowContextPreview((v) => !v)}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[#2DD4BF]/35 bg-white/5 px-2.5 text-xs text-[#CCFBF1] hover:bg-white/10"
          >
            {showContextPreview ? (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {showContextPreview ? 'Masquer le contexte' : 'Voir le contexte transmis'}
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const cleaned = newMemText.trim();
            if (cleaned.length < 3) return;
            onAddMemoryNote(newMemCat, cleaned);
            setNewMemText('');
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <select
            value={newMemCat}
            onChange={(e) => setNewMemCat(e.target.value as MemoryCategory)}
            aria-label="Catégorie de note mémoire"
            className="h-9 rounded border border-[#2DD4BF]/35 bg-[#020B0F] px-2.5 text-xs text-[#ECFEFF] focus:border-[#5EEAD4] focus:outline-none sm:w-40"
          >
            {memoryCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newMemText}
            onChange={(e) => setNewMemText(e.target.value)}
            placeholder="Ex. : Budget max 60 €, alimentation USB 5V uniquement…"
            className="h-9 flex-1 rounded border border-[#2DD4BF]/35 bg-[#020B0F] px-3 text-xs text-[#ECFEFF] placeholder:text-[#5EEAD4]/40 focus:border-[#5EEAD4] focus:outline-none"
          />
          <button
            type="submit"
            disabled={newMemText.trim().length < 3}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded border border-[#2DD4BF] bg-[#0D9488]/65 px-3 text-xs font-semibold text-[#CCFBF1] hover:bg-[#0D9488] disabled:opacity-45"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Ajouter
          </button>
        </form>

        {memoryNotes.length === 0 ? (
          <p className="py-1 text-xs text-[#99F6E4]/60">
            Aucune note durable pour le moment. Ajoutez vos décisions, contraintes, préférences ou priorités.
          </p>
        ) : (
          <ul className="max-h-52 space-y-2 overflow-y-auto pr-1">
            {memoryNotes.map((note) => (
              <li
                key={note.id}
                className={`flex items-start justify-between gap-2 rounded border px-3 py-2 text-xs ${
                  note.active
                    ? 'border-[#2DD4BF]/30 bg-[#020C10]/70 text-[#ECFEFF]'
                    : 'border-white/10 bg-[#020C10]/35 text-[#94A3B8]'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={note.active}
                      onChange={(e) => onUpdateMemoryNote(note.id, { active: e.target.checked })}
                      aria-label={`Activer la note ${note.text}`}
                      className="h-3.5 w-3.5 accent-[#2DD4BF]"
                    />
                    <span className="font-medium text-[#5EEAD4]">{getMemoryLabel(note.category)}</span>
                  </div>
                  {editingMemId === note.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editingMemText}
                        onChange={(e) => setEditingMemText(e.target.value)}
                        className="h-7 flex-1 rounded border border-[#2DD4BF]/40 bg-[#020B0F] px-2 text-xs text-[#ECFEFF] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (editingMemText.trim().length >= 3) {
                            onUpdateMemoryNote(note.id, { text: editingMemText.trim() });
                          }
                          setEditingMemId(null);
                        }}
                        className="rounded border border-[#2DD4BF]/50 bg-[#0D9488]/60 p-1 text-white"
                        aria-label="Enregistrer"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <p className="leading-relaxed">{note.text}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMemId(note.id);
                      setEditingMemText(note.text);
                    }}
                    aria-label="Modifier la note"
                    className="rounded p-1 text-[#99F6E4]/70 hover:bg-white/10 hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteMemoryNote(note.id)}
                    aria-label="Supprimer la note"
                    className="rounded p-1 text-[#94A3B8] hover:bg-white/10 hover:text-[#FCA5A5]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {showContextPreview ? (
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded border border-[#2DD4BF]/25 bg-[#02090D] p-3 font-mono text-[11px] leading-relaxed text-[#CCFBF1]/85">
            {contextPreview || 'Contexte vide.'}
          </pre>
        ) : null}
      </section>

      {/* Historique récent (libellé transparent et honnête) */}
      {onClearConversation ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2DD4BF]/25 bg-[#041820]/75 p-4">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#CCFBF1]">
              <History className="h-4 w-4 text-[#5EEAD4]" aria-hidden="true" />
              Historique brut des échanges
            </h2>
            <p className="mt-0.5 text-xs text-[#99F6E4]/70">
              {conversation.length === 0
                ? 'Aucun message stocké. Seuls les échanges récents (jusqu’à 28 messages / 4 800 caractères) sont transmis à chaque session.'
                : `${conversation.length} message${conversation.length > 1 ? 's' : ''} localement (max 60). Seuls les échanges récents sont transmis à Astra, sans résumé automatique des messages plus anciens.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClearConversation}
            disabled={conversation.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded border border-[#F87171]/35 bg-white/5 px-3 text-xs font-medium text-[#FECACA] transition-colors hover:bg-[#2C0B0E]/60 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Effacer l’historique
          </button>
        </section>
      ) : null}

      {/* Sauvegarde complète ZIP (workspace + photos + conversation + mémoire + préférences) */}
      <div className="space-y-4">
        <div className="border-b border-[#2DD4BF]/20 pb-3">
          <h2 className="text-lg font-semibold text-[#CCFBF1]">Sauvegarde complète vérifiée</h2>
          <p className="text-xs text-[#99F6E4]/70">
            L’archive ZIP inclut vos projets, l’inventaire, toutes les photos IndexedDB, la conversation, la mémoire structurée et vos préférences avec contrôle d’intégrité SHA-256.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-white/10 bg-[#041820]/75 p-3">
            <p className="text-[11px] text-[#99F6E4]/65">Projets</p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#ECFEFF] tabular-nums">
              {workspace.projects.length}
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#041820]/75 p-3">
            <p className="text-[11px] text-[#99F6E4]/65">Inventaire</p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#ECFEFF] tabular-nums">
              {workspace.inventory.length}
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#041820]/75 p-3">
            <p className="text-[11px] text-[#99F6E4]/65">Photos locales</p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#ECFEFF] tabular-nums">
              {photoStats.count}
            </p>
          </div>
          <div className="rounded-lg border border-white/10 bg-[#041820]/75 p-3">
            <p className="text-[11px] text-[#99F6E4]/65">Stockage</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#ECFEFF] tabular-nums">
              {formatBytes(structBytes + photoStats.estimatedBytes)}
            </p>
          </div>
        </div>

        {error ? (
          <p className="rounded border border-[#F87171]/40 bg-[#2C0B0E]/70 px-3 py-2 text-xs text-[#FECACA]">
            {error}
          </p>
        ) : null}

        {backupReport ? (
          <p className="rounded border border-[#34D399]/40 bg-[#062C22]/75 px-3 py-2 text-xs text-[#A7F3D0]">
            {backupReport}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => void handleExportZipClick()}
            className="inline-flex h-9 items-center gap-1.5 rounded border border-[#2DD4BF] bg-[#0D9488]/65 px-4 text-xs font-semibold text-[#CCFBF1] hover:bg-[#0D9488] disabled:opacity-50"
          >
            {backupBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Exporter sauvegarde complète (.zip)
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".zip,application/zip,application/json,.json"
            className="sr-only"
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
          <button
            type="button"
            disabled={backupBusy}
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded border border-white/15 bg-white/5 px-4 text-xs text-[#E2E8F0] hover:bg-white/10 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Importer (.zip ou .json)
          </button>

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onReset();
                  setConfirmReset(false);
                }}
                className="h-9 rounded bg-[#DC2626] px-3 text-xs font-medium text-white hover:bg-[#B91C1C]"
              >
                Confirmer la suppression
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="h-9 rounded border border-white/15 px-3 text-xs text-[#CBD5E1]"
              >
                Annuler
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded border border-[#F87171]/35 px-3 text-xs text-[#FCA5A5] hover:bg-[#2C0B0E]/60"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Réinitialiser
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
