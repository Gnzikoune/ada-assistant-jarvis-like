import { useEffect, useState } from 'react';
import {
  Brain,
  Check,
  CheckCircle2,
  Lightbulb,
  Minus,
  PackagePlus,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { MemoryCategory } from '../types/ada';
import { MEMORY_CATEGORY_LABELS } from '../lib/storage';

export type PendingValidation =
  | {
      id: string;
      kind: 'create_project';
      source: 'voice' | 'ui';
      idea: string;
    }
  | {
      id: string;
      kind: 'revise_project';
      source: 'voice' | 'ui';
      projectTitle: string;
      currentVersion: number;
      instruction: string;
    }
  | {
      id: string;
      kind: 'add_idea';
      source: 'voice' | 'ui';
      projectTitle: string;
      title: string;
      note: string;
    }
  | {
      id: string;
      kind: 'complete_task';
      source: 'voice' | 'ui';
      projectTitle: string;
      phaseId: string;
      phaseTitle: string;
      taskId: string;
      taskText: string;
      doneCount: number;
      totalCount: number;
    }
  | {
      id: string;
      kind: 'inventory_add';
      source: 'voice' | 'ui';
      name: string;
      category: string;
      quantity: number;
      location: string;
      note: string;
    }
  | {
      id: string;
      kind: 'delete_project';
      source: 'voice' | 'ui';
      projectId: string;
      projectTitle: string;
    }
  | {
      id: string;
      kind: 'delete_inventory';
      source: 'voice' | 'ui';
      itemId: string;
      itemName: string;
    }
  | {
      id: string;
      kind: 'save_memory';
      source: 'voice' | 'ui';
      category: MemoryCategory;
      text: string;
    };

export type ValidationConfirmPayload = PendingValidation;

interface AdaValidationPopupProps {
  validation: PendingValidation;
  categories: string[];
  busy?: boolean;
  onConfirm: (updated: ValidationConfirmPayload) => void;
  onCancel: () => void;
}

/**
 * Pop-up holographique de validation interactive (style HUD 2027).
 * Permet d'ajuster les champs et de confirmer/annuler au clic, au clavier (Entrée/Échap)
 * ou directement à la voix avec Ada.
 */
export function AdaValidationPopup({
  validation,
  categories,
  busy = false,
  onConfirm,
  onCancel,
}: AdaValidationPopupProps) {
  const [draftIdea, setDraftIdea] = useState(
    validation.kind === 'create_project' ? validation.idea : '',
  );
  const [draftInstruction, setDraftInstruction] = useState(
    validation.kind === 'revise_project' ? validation.instruction : '',
  );
  const [draftTitle, setDraftTitle] = useState(
    validation.kind === 'add_idea' ? validation.title : '',
  );
  const [draftNote, setDraftNote] = useState(
    validation.kind === 'add_idea' || validation.kind === 'inventory_add' ? validation.note : '',
  );
  const [draftName, setDraftName] = useState(
    validation.kind === 'inventory_add' ? validation.name : '',
  );
  const [draftCategory, setDraftCategory] = useState(
    validation.kind === 'inventory_add' ? validation.category : categories[0] ?? 'Électronique',
  );
  const [draftQty, setDraftQty] = useState(
    validation.kind === 'inventory_add' ? Math.max(1, validation.quantity) : 1,
  );
  const [draftLocation, setDraftLocation] = useState(
    validation.kind === 'inventory_add' ? validation.location : '',
  );
  const [draftMemoryText, setDraftMemoryText] = useState(
    validation.kind === 'save_memory' ? validation.text : '',
  );
  const [draftMemoryCategory, setDraftMemoryCategory] = useState<MemoryCategory>(
    validation.kind === 'save_memory' ? validation.category : 'decision',
  );
  const [lockState, setLockState] = useState<'pending' | 'confirmed'>('pending');

  useEffect(() => {
    setLockState('pending');
    if (validation.kind === 'create_project') setDraftIdea(validation.idea);
    if (validation.kind === 'revise_project') setDraftInstruction(validation.instruction);
    if (validation.kind === 'add_idea') {
      setDraftTitle(validation.title);
      setDraftNote(validation.note);
    }
    if (validation.kind === 'inventory_add') {
      setDraftName(validation.name);
      setDraftCategory(validation.category || categories[0] || 'Autre');
      setDraftQty(Math.max(1, validation.quantity));
      setDraftLocation(validation.location);
      setDraftNote(validation.note);
    }
    if (validation.kind === 'save_memory') {
      setDraftMemoryText(validation.text);
      setDraftMemoryCategory(validation.category);
    }
  }, [validation, categories]);

  const isDanger =
    validation.kind === 'delete_project' || validation.kind === 'delete_inventory';
  const isIndigo = validation.kind === 'add_idea';
  const isAmber = validation.kind === 'revise_project';

  const palette = isDanger
    ? {
        bg: 'rgba(34, 10, 14, 0.92)',
        stroke: 'rgba(248, 113, 113, 0.82)',
        glow: '0 0 55px rgba(248, 113, 113, 0.28)',
        accent: 'text-[#FCA5A5]',
        btn: 'border-[#F87171] bg-[#DC2626]/85 text-white hover:bg-[#EF4444]',
      }
    : isIndigo
      ? {
          bg: 'rgba(14, 18, 52, 0.92)',
          stroke: 'rgba(129, 140, 248, 0.85)',
          glow: '0 0 55px rgba(99, 102, 241, 0.3)',
          accent: 'text-[#C7D2FE]',
          btn: 'border-[#818CF8] bg-[#4F46E5]/85 text-white hover:bg-[#6366F1]',
        }
      : isAmber
        ? {
            bg: 'rgba(12, 27, 34, 0.92)',
            stroke: 'rgba(251, 191, 36, 0.78)',
            glow: '0 0 55px rgba(251, 191, 36, 0.22)',
            accent: 'text-[#FDE68A]',
            btn: 'border-[#FBBF24] bg-[#D97706]/85 text-[#090D0F] hover:bg-[#F59E0B]',
          }
        : {
            bg: 'rgba(5, 24, 32, 0.93)',
            stroke: 'rgba(52, 211, 153, 0.86)',
            glow: '0 0 60px rgba(45, 212, 191, 0.32)',
            accent: 'text-[#6EE7B7]',
            btn: 'border-[#5EEAD4] bg-[#0D9488]/90 text-[#F0FDFA] hover:bg-[#14B8A6]',
          };

  const canConfirm = (() => {
    if (busy || lockState === 'confirmed') return false;
    if (validation.kind === 'create_project') return draftIdea.trim().length >= 4;
    if (validation.kind === 'revise_project') return draftInstruction.trim().length >= 3;
    if (validation.kind === 'add_idea') return draftTitle.trim().length >= 1;
    if (validation.kind === 'inventory_add') return draftName.trim().length >= 1 && draftQty >= 1;
    if (validation.kind === 'save_memory') return draftMemoryText.trim().length >= 3;
    return true;
  })();

  const handleConfirmClick = () => {
    if (!canConfirm) return;
    setLockState('confirmed');

    let payload: ValidationConfirmPayload = validation;
    if (validation.kind === 'create_project') {
      payload = { ...validation, idea: draftIdea.trim() };
    } else if (validation.kind === 'revise_project') {
      payload = { ...validation, instruction: draftInstruction.trim() };
    } else if (validation.kind === 'add_idea') {
      payload = { ...validation, title: draftTitle.trim(), note: draftNote.trim() };
    } else if (validation.kind === 'inventory_add') {
      payload = {
        ...validation,
        name: draftName.trim(),
        category: draftCategory,
        quantity: Math.max(1, Math.round(draftQty) || 1),
        location: draftLocation.trim(),
        note: draftNote.trim(),
      };
    } else if (validation.kind === 'save_memory') {
      payload = {
        ...validation,
        category: draftMemoryCategory,
        text: draftMemoryText.trim(),
      };
    }

    window.setTimeout(() => {
      onConfirm(payload);
    }, 180);
  };

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onCancel();
      } else if (
        ev.key === 'Enter' &&
        (ev.target instanceof HTMLElement ? ev.target.tagName !== 'TEXTAREA' : true)
      ) {
        ev.preventDefault();
        handleConfirmClick();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canConfirm, draftIdea, draftInstruction, draftTitle, draftNote, draftName, draftCategory, draftQty, draftLocation, draftMemoryText, draftMemoryCategory]);

  const headerInfo = (() => {
    switch (validation.kind) {
      case 'create_project':
        return {
          title: 'Nouveau projet détecté',
          subtitle: 'Validez le brief avant la génération du plan et des pièces.',
          icon: <Sparkles className="h-4 w-4" aria-hidden="true" />,
          cta: 'Valider et générer',
        };
      case 'revise_project':
        return {
          title: `Révision proposée · v${validation.currentVersion} → v${validation.currentVersion + 1}`,
          subtitle: validation.projectTitle,
          icon: <Wand2 className="h-4 w-4" aria-hidden="true" />,
          cta: 'Appliquer la révision',
        };
      case 'add_idea':
        return {
          title: 'Ajouter au carnet d’idées',
          subtitle: validation.projectTitle,
          icon: <Lightbulb className="h-4 w-4" aria-hidden="true" />,
          cta: 'Enregistrer l’idée',
        };
      case 'complete_task':
        return {
          title: 'Valider l’étape terminée',
          subtitle: validation.phaseTitle,
          icon: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
          cta: 'Marquer terminée',
        };
      case 'inventory_add':
        return {
          title: 'Validation d’inventaire',
          subtitle: 'Confirmez les détails avant d’ajouter cette pièce au stock local.',
          icon: <PackagePlus className="h-4 w-4" aria-hidden="true" />,
          cta: 'Ajouter au stock',
        };
      case 'delete_project':
        return {
          title: 'Supprimer ce projet ?',
          subtitle: 'Vous pourrez toujours annuler immédiatement après.',
          icon: <Trash2 className="h-4 w-4" aria-hidden="true" />,
          cta: 'Supprimer',
        };
      case 'delete_inventory':
        return {
          title: 'Retirer de l’inventaire ?',
          subtitle: 'Vous pourrez toujours annuler immédiatement après.',
          icon: <Trash2 className="h-4 w-4" aria-hidden="true" />,
          cta: 'Retirer',
        };
      case 'save_memory':
        return {
          title: 'Mémoriser durablement',
          subtitle: 'Cet élément sera transmis à Astra à chaque nouvelle session.',
          icon: <Brain className="h-4 w-4" aria-hidden="true" />,
          cta: 'Enregistrer',
        };
    }
  })();

  // Calcul pour l'anneau SVG d'avancement sur complete_task
  const taskNextDone =
    validation.kind === 'complete_task'
      ? Math.min(validation.totalCount, validation.doneCount + 1)
      : 0;
  const taskPct =
    validation.kind === 'complete_task' && validation.totalCount > 0
      ? Math.round((taskNextDone / validation.totalCount) * 100)
      : 0;
  const ringCircumference = 2 * Math.PI * 22;
  const ringOffset = ringCircumference * (1 - taskPct / 100);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#02070A]/55 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-label={headerInfo.title}
    >
      <button
        type="button"
        aria-label="Fermer la validation"
        onClick={onCancel}
        className="absolute inset-0 cursor-default"
      />

      <div
        className={`ada-pop-in hud-panel fixed left-1/2 top-1/2 z-10 max-h-[calc(100dvh-2rem)] w-[min(94vw,470px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain backdrop-blur-2xl transition-transform duration-150 ${
          lockState === 'confirmed' ? 'scale-[0.985]' : ''
        }`}
        style={{ backgroundColor: palette.bg, boxShadow: palette.glow }}
      >
        {/* Balayage lumineux discret */}
        <div
          className="ada-scan-sweep pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-[#5EEAD4]/10 to-transparent"
          aria-hidden="true"
        />

        {/* Bordure polygonale chanfreinée + crochets d'angle futuristes */}
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polygon
            points="4,0 96,0 100,5 100,95 96,100 4,100 0,95 0,5"
            fill="none"
            stroke={palette.stroke}
            strokeWidth="1.35"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points="4,0 22,0"
            fill="none"
            stroke="#ECFEFF"
            strokeWidth="2.2"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points="78,100 96,100"
            fill="none"
            stroke="#ECFEFF"
            strokeWidth="2.2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        <div className="relative z-10 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] ${palette.accent}`}
              >
                {lockState === 'confirmed' ? (
                  <Check className="h-4.5 w-4.5 text-[#34D399]" aria-hidden="true" />
                ) : (
                  headerInfo.icon
                )}
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base font-semibold tracking-tight text-[#F0FDFA]">
                  {headerInfo.title}
                </h3>
                <p className="mt-0.5 text-xs text-[#CCFBF1]/70">{headerInfo.subtitle}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Annuler"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#94A3B8] transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {validation.kind === 'create_project' ? (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#99F6E4]/80">
                  Idée consolidée
                </label>
                <textarea
                  rows={3}
                  autoFocus
                  value={draftIdea}
                  onChange={(e) => setDraftIdea(e.target.value)}
                  className="w-full resize-none rounded-lg border border-[#2DD4BF]/35 bg-[#020C10]/85 px-3 py-2 text-base text-[#ECFEFF] focus:border-[#5EEAD4] focus:outline-none sm:text-sm"
                />
              </div>
            ) : null}

            {validation.kind === 'revise_project' ? (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#FDE68A]/85">
                  Modification à appliquer au plan
                </label>
                <textarea
                  rows={3}
                  autoFocus
                  value={draftInstruction}
                  onChange={(e) => setDraftInstruction(e.target.value)}
                  className="w-full resize-none rounded-lg border border-[#FBBF24]/40 bg-[#0B0F12]/85 px-3 py-2 text-base text-[#FEF3C7] focus:border-[#FBBF24] focus:outline-none sm:text-sm"
                />
              </div>
            ) : null}

            {validation.kind === 'add_idea' ? (
              <div className="space-y-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#C7D2FE]/85">
                    Titre de l’idée
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#818CF8]/40 bg-[#070B22]/85 px-3 text-base text-[#EEF2FF] focus:border-[#818CF8] focus:outline-none sm:h-9 sm:text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#C7D2FE]/70">
                    Note (optionnel)
                  </label>
                  <input
                    type="text"
                    value={draftNote}
                    onChange={(e) => setDraftNote(e.target.value)}
                    placeholder="Détail technique, variante, lien…"
                    className="h-10 w-full rounded-lg border border-[#818CF8]/30 bg-[#070B22]/85 px-3 text-base text-[#E0E7FF] placeholder:text-[#A5B4FC]/40 focus:border-[#818CF8] focus:outline-none sm:h-9 sm:text-xs"
                  />
                </div>
              </div>
            ) : null}

            {validation.kind === 'complete_task' ? (
              <div className="flex items-center gap-4 rounded-xl border border-[#2DD4BF]/25 bg-[#03131A]/80 p-3.5">
                <div className="relative h-14 w-14 shrink-0">
                  <svg viewBox="0 0 56 56" className="h-full w-full -rotate-90">
                    <circle
                      cx="28"
                      cy="28"
                      r="22"
                      fill="none"
                      stroke="rgba(255,255,255,0.1)"
                      strokeWidth="4"
                    />
                    <circle
                      cx="28"
                      cy="28"
                      r="22"
                      fill="none"
                      stroke="#34D399"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      className="transition-all duration-300"
                    />
                  </svg>
                  <span className="absolute inset-0 flex items-center justify-center font-mono text-xs font-semibold text-[#ECFDF5] tabular-nums">
                    {taskPct}%
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#F0FDFA]">{validation.taskText}</p>
                  <p className="mt-1 font-mono text-[11px] text-[#6EE7B7]/85 tabular-nums">
                    {validation.doneCount}/{validation.totalCount} → {taskNextDone}/{validation.totalCount} étapes
                  </p>
                </div>
              </div>
            ) : null}

            {validation.kind === 'inventory_add' ? (
              <div className="space-y-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#99F6E4]/80">
                    Nom de la pièce
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#2DD4BF]/35 bg-[#020C10]/85 px-3 text-base text-[#ECFEFF] focus:border-[#5EEAD4] focus:outline-none sm:h-9 sm:text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_auto]">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#99F6E4]/80">
                      Catégorie
                    </label>
                    <select
                      value={draftCategory}
                      onChange={(e) => setDraftCategory(e.target.value)}
                      className="h-10 w-full rounded-lg border border-[#2DD4BF]/35 bg-[#020C10]/85 px-2.5 text-base text-[#ECFEFF] focus:border-[#5EEAD4] focus:outline-none sm:h-9 sm:text-xs"
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#99F6E4]/80">
                      Quantité
                    </label>
                    <div className="flex h-10 items-center rounded-lg border border-[#2DD4BF]/35 bg-[#020C10]/85 sm:h-9">
                      <button
                        type="button"
                        onClick={() => setDraftQty((q) => Math.max(1, q - 1))}
                        aria-label="Diminuer la quantité"
                        className="inline-flex h-full w-10 items-center justify-center text-[#99F6E4] hover:bg-white/10 sm:w-8"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={draftQty}
                        onChange={(e) => setDraftQty(Math.max(1, Number(e.target.value) || 1))}
                        className="w-12 flex-1 bg-transparent text-center font-mono text-base font-semibold text-[#ECFEFF] tabular-nums focus:outline-none sm:flex-none sm:text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setDraftQty((q) => q + 1)}
                        aria-label="Augmenter la quantité"
                        className="inline-flex h-full w-10 items-center justify-center text-[#99F6E4] hover:bg-white/10 sm:w-8"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#99F6E4]/75">
                      Emplacement (optionnel)
                    </label>
                    <input
                      type="text"
                      value={draftLocation}
                      onChange={(e) => setDraftLocation(e.target.value)}
                      placeholder="Ex. : Tiroir B2"
                      className="h-10 w-full rounded-lg border border-[#2DD4BF]/25 bg-[#020C10]/85 px-3 text-base text-[#ECFEFF] placeholder:text-[#5EEAD4]/35 focus:border-[#5EEAD4] focus:outline-none sm:h-9 sm:text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#99F6E4]/75">
                      Note (optionnel)
                    </label>
                    <input
                      type="text"
                      value={draftNote}
                      onChange={(e) => setDraftNote(e.target.value)}
                      placeholder="Ex. : 10kΩ, 5V…"
                      className="h-10 w-full rounded-lg border border-[#2DD4BF]/25 bg-[#020C10]/85 px-3 text-base text-[#ECFEFF] placeholder:text-[#5EEAD4]/35 focus:border-[#5EEAD4] focus:outline-none sm:h-9 sm:text-xs"
                    />
                  </div>
                </div>
              </div>
            ) : null}

            {validation.kind === 'delete_project' ? (
              <div className="rounded-xl border border-[#F87171]/35 bg-[#2C0B0E]/65 px-3.5 py-3 text-sm text-[#FEE2E2]">
                Le projet <span className="font-semibold text-white">« {validation.projectTitle} »</span> et son historique de versions seront retirés de la liste active.
              </div>
            ) : null}

            {validation.kind === 'delete_inventory' ? (
              <div className="rounded-xl border border-[#F87171]/35 bg-[#2C0B0E]/65 px-3.5 py-3 text-sm text-[#FEE2E2]">
                La pièce <span className="font-semibold text-white">« {validation.itemName} »</span> sera retirée de votre inventaire local.
              </div>
            ) : null}

            {validation.kind === 'save_memory' ? (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#99F6E4]/80">
                    Catégorie
                  </label>
                  <select
                    value={draftMemoryCategory}
                    onChange={(e) => setDraftMemoryCategory(e.target.value as MemoryCategory)}
                    className="h-10 w-full rounded-lg border border-[#2DD4BF]/35 bg-[#020C10]/85 px-2.5 text-base text-[#ECFEFF] focus:border-[#5EEAD4] focus:outline-none sm:h-9 sm:text-xs"
                  >
                    {(Object.keys(MEMORY_CATEGORY_LABELS) as MemoryCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {MEMORY_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#99F6E4]/80">
                    Information à retenir
                  </label>
                  <textarea
                    rows={3}
                    value={draftMemoryText}
                    onChange={(e) => setDraftMemoryText(e.target.value)}
                    className="w-full rounded-lg border border-[#2DD4BF]/35 bg-[#020C10]/85 px-3 py-2 text-base text-[#ECFEFF] focus:border-[#5EEAD4] focus:outline-none sm:text-sm"
                  />
                </div>
              </div>
            ) : null}
          </div>

          <div className="mt-5 flex flex-col gap-3 border-t border-white/10 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-center text-[11px] text-[#CCFBF1]/60 sm:text-left">
              {validation.source === 'voice'
                ? 'Dites « Oui, valide » ou « Annule »'
                : 'Entrée pour valider · Échap pour annuler'}
            </span>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="h-11 rounded-lg border border-white/15 bg-white/5 px-3.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:bg-white/10 hover:text-white disabled:opacity-45 sm:h-9"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmClick}
                disabled={!canConfirm}
                className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border px-4 text-xs font-semibold transition-all disabled:opacity-45 sm:h-9 ${palette.btn}`}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {headerInfo.cta}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
