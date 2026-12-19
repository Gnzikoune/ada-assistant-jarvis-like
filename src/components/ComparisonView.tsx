import { useMemo, useState } from 'react';
import {
  Check,
  ClipboardCheck,
  Copy,
  Download,
  FolderKanban,
  PackagePlus,
} from 'lucide-react';
import type {
  ComparisonRow,
  InventoryItem,
  ProjectRecord,
  ShoppingListEntryState,
} from '../types/ada';
import {
  buildComparisonRows,
  shoppingListToMarkdown,
  slugifyFilename,
  triggerFileDownload,
} from '../lib/matching';
import { EmptyState } from './EmptyState';

interface ComparisonViewProps {
  projects: ProjectRecord[];
  selectedProjectId: string | null;
  onSelectProjectId: (projectId: string) => void;
  inventory: InventoryItem[];
  shoppingState: Record<string, ShoppingListEntryState>;
  onLinkPartToInventory: (
    projectId: string,
    partId: string,
    inventoryId: string | null,
  ) => void;
  onToggleShoppingChecked: (shoppingKey: string) => void;
  onPurchaseToStock: (row: ComparisonRow) => void;
  onGoToProjects: () => void;
}

export function ComparisonView({
  projects,
  selectedProjectId,
  onSelectProjectId,
  inventory,
  shoppingState,
  onLinkPartToInventory,
  onToggleShoppingChecked,
  onPurchaseToStock,
  onGoToProjects,
}: ComparisonViewProps) {
  const [copied, setCopied] = useState(false);

  const activeProject = useMemo(() => {
    if (projects.length === 0) return null;
    return projects.find((p) => p.id === selectedProjectId) ?? projects[0];
  }, [projects, selectedProjectId]);

  const rows = useMemo(() => {
    if (!activeProject) return [];
    return buildComparisonRows(activeProject, inventory, shoppingState);
  }, [activeProject, inventory, shoppingState]);

  const available = rows.filter((r) => r.status === 'available');
  const insufficient = rows.filter((r) => r.status === 'insufficient');
  const missing = rows.filter((r) => r.status === 'missing');
  const shoppingItems = rows.filter((r) => r.missingQty > 0);
  const totalMissingUnits = shoppingItems.reduce((sum, r) => sum + r.missingQty, 0);

  const handleCopyShoppingList = async () => {
    if (!activeProject || shoppingItems.length === 0) return;
    const text = shoppingItems
      .map(
        (r) =>
          `${r.shoppingChecked ? '[x]' : '[ ]'} ${r.part.name} — à acheter : ${r.missingQty} (${r.status === 'insufficient' ? `${r.availableQty} en stock / ${r.requiredQty} requises` : `${r.requiredQty} requises`})`,
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(
        `Liste d’achats — ${activeProject.title}\n\n${text}`,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignored cleanly
    }
  };

  const handleExportMarkdown = () => {
    if (!activeProject) return;
    triggerFileDownload(
      shoppingListToMarkdown(activeProject, rows),
      `achats-${slugifyFilename(activeProject.title)}.md`,
      'text/markdown;charset=utf-8',
    );
  };

  const handleExportJson = () => {
    if (!activeProject) return;
    const payload = {
      project: activeProject.title,
      exportedAt: new Date().toISOString(),
      items: shoppingItems.map((r) => ({
        name: r.part.name,
        category: r.part.category,
        requiredQty: r.requiredQty,
        availableQty: r.availableQty,
        toBuyQty: r.missingQty,
        checked: r.shoppingChecked,
      })),
    };
    triggerFileDownload(
      JSON.stringify(payload, null, 2),
      `achats-${slugifyFilename(activeProject.title)}.json`,
      'application/json;charset=utf-8',
    );
  };

  if (projects.length === 0 || !activeProject) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Comparaison projet et stock
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Vérifiez ce que vous possédez déjà et préparez votre liste d’achats.
          </p>
        </div>
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" aria-hidden="true" />}
          title="Aucun projet à comparer"
          description="Créez d’abord un projet avec sa liste de pièces pour lancer la comparaison avec votre inventaire local."
          action={
            <button
              type="button"
              onClick={onGoToProjects}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#38BDF8] px-4 py-2 text-sm font-semibold text-[#060B14] hover:bg-[#7DD3FC]"
            >
              <FolderKanban className="h-4 w-4" aria-hidden="true" />
              Aller aux projets
            </button>
          }
        />
      </div>
    );
  }

  const renderGroupTable = (
    title: string,
    subtitle: string,
    groupRows: ComparisonRow[],
    statusTone: 'available' | 'insufficient' | 'missing',
  ) => {
    const titleColor =
      statusTone === 'available'
        ? 'text-[#34D399]'
        : statusTone === 'insufficient'
          ? 'text-[#FBBF24]'
          : 'text-[#F87171]';

    return (
      <section className="overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B1220]/85">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#1E293B] bg-[#0F172A]/70 px-5 py-3.5">
          <h2 className={`text-sm font-semibold ${titleColor}`}>
            {title} ({groupRows.length})
          </h2>
          <span className="text-xs text-[#64748B]">{subtitle}</span>
        </div>

        {groupRows.length === 0 ? (
          <div className="px-5 py-6 text-sm text-[#64748B]">
            Aucune pièce dans cette catégorie pour ce projet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#1E293B]/60 text-xs font-medium text-[#94A3B8]">
                  <th className="px-5 py-2.5">Pièce requise</th>
                  <th className="w-24 px-3 py-2.5 text-right">Requis</th>
                  <th className="w-24 px-3 py-2.5 text-right">En stock</th>
                  <th className="w-48 px-3 py-2.5">Diagnostic</th>
                  <th className="w-64 px-5 py-2.5">Correspondance inventaire</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B]/60">
                {groupRows.map((row) => {
                  const diagnosticText =
                    row.status === 'available'
                      ? 'Disponible'
                      : row.status === 'insufficient'
                        ? `Insuffisant : ${row.missingQty} ${row.missingQty > 1 ? 'manquantes' : 'manquante'}`
                        : `Manquant : ${row.missingQty} à acheter`;

                  const selectValue =
                    row.part.linkedInventoryId === '__NONE__'
                      ? '__NONE__'
                      : row.part.linkedInventoryId
                        ? row.part.linkedInventoryId
                        : row.matchedItem
                          ? row.matchedItem.id
                          : '__NONE__';

                  return (
                    <tr key={row.part.id} className="hover:bg-[#0F172A]/60">
                      <td className="px-5 py-3">
                        <p className="font-medium text-[#F8FAFC]">{row.part.name}</p>
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          {row.part.category}
                          {row.part.role ? ` · ${row.part.role}` : ''}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-[#E2E8F0]">
                        {row.requiredQty}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-[#94A3B8]">
                        {row.availableQty}
                      </td>
                      <td className={`px-3 py-3 text-xs font-medium ${titleColor}`}>
                        {diagnosticText}
                      </td>
                      <td className="px-5 py-3">
                        <select
                          aria-label={`Associer ${row.part.name} à un article d’inventaire`}
                          value={selectValue}
                          onChange={(e) =>
                            onLinkPartToInventory(activeProject.id, row.part.id, e.target.value)
                          }
                          className="h-9 w-full rounded-lg border border-[#1E293B] bg-[#060B14] px-2.5 text-xs text-[#E2E8F0] focus:border-[#38BDF8] focus:outline-none"
                        >
                          <option value="__NONE__">Non associée</option>
                          {inventory.map((inv) => (
                            <option key={inv.id} value={inv.id}>
                              {inv.name} (stock : {inv.quantity}
                              {inv.location ? ` · ${inv.location}` : ''})
                            </option>
                          ))}
                        </select>
                        {row.matchType === 'auto' && row.matchedItem ? (
                          <p className="mt-1 text-[11px] text-[#64748B]">
                            Rapprochement automatique
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F8FAFC]">
            Comparaison projet et stock
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Ajustez librement l’association de chaque pièce pour un calcul d’achats exact.
          </p>
        </div>

        <div className="w-full sm:w-72">
          <label
            htmlFor="comparison-project-select"
            className="mb-1 block text-xs font-medium text-[#94A3B8]"
          >
            Projet analysé
          </label>
          <select
            id="comparison-project-select"
            value={activeProject.id}
            onChange={(e) => onSelectProjectId(e.target.value)}
            className="h-10 w-full rounded-lg border border-[#1E293B] bg-[#0B1220] px-3 text-sm font-medium text-[#F8FAFC] focus:border-[#38BDF8] focus:outline-none"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} (v{p.currentVersion})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220]/85 px-5 py-4">
          <p className="text-xs font-medium text-[#94A3B8]">Disponibles</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#34D399] tabular-nums">
            {available.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220]/85 px-5 py-4">
          <p className="text-xs font-medium text-[#94A3B8]">Insuffisantes</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#FBBF24] tabular-nums">
            {insufficient.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220]/85 px-5 py-4">
          <p className="text-xs font-medium text-[#94A3B8]">Manquantes</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#F87171] tabular-nums">
            {missing.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#1E293B] bg-[#0B1220]/85 px-5 py-4">
          <p className="text-xs font-medium text-[#94A3B8]">Unités à acheter</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {totalMissingUnits}
          </p>
        </div>
      </div>

      <div className="space-y-5">
        {renderGroupTable(
          'Pièces disponibles',
          'Quantité suffisante dans votre inventaire',
          available,
          'available',
        )}
        {renderGroupTable(
          'Pièces insuffisantes',
          'Présentes en stock mais en quantité inférieure au besoin',
          insufficient,
          'insufficient',
        )}
        {renderGroupTable(
          'Pièces manquantes',
          'Absentes de l’inventaire ou quantité à zéro',
          missing,
          'missing',
        )}
      </div>

      <section className="overflow-hidden rounded-2xl border border-[#1E293B] bg-[#0B1220]/85">
        <div className="flex flex-col gap-3 border-b border-[#1E293B] bg-[#0F172A]/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">
              Liste d’achats ({shoppingItems.length})
            </h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">
              Regroupe les pièces insuffisantes et manquantes avec la quantité exacte à commander.
            </p>
          </div>
          {shoppingItems.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyShoppingList()}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                    Copiée
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copier
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Markdown
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#1E293B] bg-[#060B14] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-white"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                JSON
              </button>
            </div>
          ) : null}
        </div>

        {shoppingItems.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-[#34D399]">
            Tout est en stock pour ce projet : aucun achat nécessaire.
          </div>
        ) : (
          <div className="divide-y divide-[#1E293B]/60">
            {shoppingItems.map((row) => (
              <div
                key={row.shoppingKey}
                className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <button
                  type="button"
                  onClick={() => onToggleShoppingChecked(row.shoppingKey)}
                  className="flex items-start gap-3 text-left"
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      row.shoppingChecked
                        ? 'border-[#38BDF8] bg-[#38BDF8] text-[#060B14]'
                        : 'border-[#334155] bg-[#060B14]'
                    }`}
                  >
                    {row.shoppingChecked ? (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    ) : null}
                  </span>
                  <div>
                    <p
                      className={`text-sm font-medium ${
                        row.shoppingChecked
                          ? 'text-[#64748B] line-through'
                          : 'text-[#F8FAFC]'
                      }`}
                    >
                      {row.part.name}
                    </p>
                    <p className="mt-0.5 text-xs text-[#94A3B8] tabular-nums">
                      À acheter :{' '}
                      <strong className="font-mono text-[#F8FAFC]">{row.missingQty}</strong>
                      {' · '}
                      {row.status === 'insufficient'
                        ? `Insuffisant (${row.availableQty} en stock sur ${row.requiredQty} requises)`
                        : `Manquant (0 sur ${row.requiredQty} requises)`}
                      {' · '}
                      {row.part.category}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onPurchaseToStock(row)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-3 py-1.5 text-xs font-medium text-[#38BDF8] transition-colors hover:bg-[#38BDF8]/20"
                >
                  <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Ajouter +{row.missingQty} au stock
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
