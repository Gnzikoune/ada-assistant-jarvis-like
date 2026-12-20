import type {
  ComparisonRow,
  InventoryItem,
  ProjectPart,
  ProjectRecord,
  ShoppingListEntryState,
} from '../types/ada';

const STOP_WORDS = new Set([
  'de',
  'du',
  'des',
  'la',
  'le',
  'les',
  'un',
  'une',
  'et',
  'ou',
  'pour',
  'avec',
  'sans',
  'en',
  'a',
  'au',
  'aux',
  'sur',
  'par',
  'type',
  'petit',
  'petite',
  'grand',
  'grande',
  'piece',
  'pieces',
  'kit',
  'lot',
]);

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ωΩ]+/g, ' ')
    .replace(/ω/g, ' ohm ')
    .replace(/\bohms\b/g, 'ohm')
    .replace(/(\d[kmg]?)ohm\b/g, '$1 ohm')
    .replace(/\s+/g, ' ')
    .trim();
}

function stemToken(token: string): string {
  if (token.length > 4 && token.endsWith('s')) {
    return token.slice(0, -1);
  }
  if (token.length > 5 && token.endsWith('x')) {
    return token.slice(0, -1);
  }
  return token;
}

function extractTokens(input: string): string[] {
  return normalizeText(input)
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t))
    .map(stemToken);
}

/**
 * Retourne la meilleure correspondance automatique entre une pièce de projet
 * et l'inventaire local. Privilégie d'abord la correspondance exacte normalisée,
 * puis le recouvrement lexical significatif.
 */
export function findBestInventoryMatch(
  part: ProjectPart,
  inventory: InventoryItem[],
): InventoryItem | null {
  if (inventory.length === 0) return null;

  const targetNorm = normalizeText(part.name);
  const targetTokens = extractTokens(part.name);

  if (!targetNorm) return null;

  // 1. Correspondance exacte normalisée
  const exact = inventory.find((item) => normalizeText(item.name) === targetNorm);
  if (exact) return exact;

  // 2. Correspondance par tokens (sans mots vides, pluriels normalisés)
  let bestItem: InventoryItem | null = null;
  let bestScore = 0;

  for (const item of inventory) {
    const itemNorm = normalizeText(item.name);
    if (!itemNorm) continue;

    // Inclusion directe d'un libellé significatif
    if (
      (targetNorm.length >= 4 && itemNorm.includes(targetNorm)) ||
      (itemNorm.length >= 4 && targetNorm.includes(itemNorm))
    ) {
      const lengthRatio =
        Math.min(targetNorm.length, itemNorm.length) /
        Math.max(targetNorm.length, itemNorm.length);
      const score = 0.65 + lengthRatio * 0.3;
      if (score > bestScore) {
        bestScore = score;
        bestItem = item;
      }
      continue;
    }

    const itemTokens = extractTokens(item.name);
    if (targetTokens.length === 0 || itemTokens.length === 0) continue;

    const itemSet = new Set(itemTokens);
    let overlap = 0;
    for (const token of targetTokens) {
      if (itemSet.has(token)) overlap += 1;
    }

    if (overlap === 0) continue;

    const precision = overlap / itemTokens.length;
    const recall = overlap / targetTokens.length;
    const f1 = (2 * precision * recall) / (precision + recall);

    // Bonus léger si même catégorie
    const categoryBonus =
      normalizeText(item.category) === normalizeText(part.category) ? 0.08 : 0;
    const score = f1 + categoryBonus;

    // Seuil suffisant pour éviter les faux positifs grossiers
    if (score >= 0.56 && score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  return bestItem;
}

export function buildComparisonRows(
  project: ProjectRecord,
  inventory: InventoryItem[],
  shoppingState: Record<string, ShoppingListEntryState>,
): ComparisonRow[] {
  return project.parts.map((part) => {
    let matchedItem: InventoryItem | null = null;
    let matchType: ComparisonRow['matchType'] = 'none';

    if (part.linkedInventoryId === '__NONE__') {
      matchedItem = null;
      matchType = 'manual';
    } else if (part.linkedInventoryId) {
      const manual = inventory.find((i) => i.id === part.linkedInventoryId) ?? null;
      if (manual) {
        matchedItem = manual;
        matchType = 'manual';
      }
    } else {
      const auto = findBestInventoryMatch(part, inventory);
      if (auto) {
        matchedItem = auto;
        matchType = 'auto';
      }
    }

    const availableQty = matchedItem ? Math.max(0, matchedItem.quantity) : 0;
    const requiredQty = Math.max(1, part.quantity);
    const missingQty = Math.max(0, requiredQty - availableQty);

    let status: ComparisonRow['status'];
    if (availableQty >= requiredQty) {
      status = 'available';
    } else if (availableQty > 0) {
      status = 'insufficient';
    } else {
      status = 'missing';
    }

    const shoppingKey = `${project.id}::${part.id}`;
    const state = shoppingState[shoppingKey] ?? { checked: false, addedToStock: false };

    return {
      part,
      matchedItem,
      matchType,
      availableQty,
      requiredQty,
      missingQty,
      status,
      shoppingKey,
      shoppingChecked: state.checked,
      addedToStock: state.addedToStock,
    };
  });
}

export function projectToMarkdown(project: ProjectRecord): string {
  const lines: string[] = [];
  lines.push(`# ${project.title}`);
  lines.push('');
  lines.push(`- **Version :** v${project.currentVersion}`);
  lines.push(`- **Statut :** ${project.status === 'termine' ? 'Terminé' : project.status === 'en_cours' ? 'En cours' : 'Brouillon'}`);
  lines.push(`- **Dernière mise à jour :** ${project.updatedAt}`);
  lines.push('');
  lines.push('## Description');
  lines.push('');
  lines.push(project.description);
  lines.push('');

  if (project.summary) {
    lines.push('## Résumé technique');
    lines.push('');
    lines.push(project.summary);
    lines.push('');
  }

  if (project.assumptions.length > 0) {
    lines.push('## Hypothèses retenues');
    lines.push('');
    for (const a of project.assumptions) {
      lines.push(`- ${a}`);
    }
    lines.push('');
  }

  lines.push('## Plan par phases');
  lines.push('');
  for (const phase of project.phases) {
    lines.push(`### Phase ${phase.order} — ${phase.title} (${phase.estimatedDuration})`);
    lines.push('');
    lines.push(phase.objective);
    lines.push('');
    for (const task of phase.tasks) {
      lines.push(`- [${task.done ? 'x' : ' '}] ${task.text}`);
    }
    lines.push('');
  }

  lines.push('## Liste des pièces');
  lines.push('');
  lines.push('| Pièce | Quantité | Catégorie | Rôle |');
  lines.push('| --- | ---: | --- | --- |');
  for (const part of project.parts) {
    lines.push(`| ${part.name} | ${part.quantity} | ${part.category} | ${part.role} |`);
  }
  lines.push('');

  return lines.join('\n');
}

export function shoppingListToMarkdown(
  project: ProjectRecord,
  rows: ComparisonRow[],
): string {
  const needed = rows.filter((r) => r.missingQty > 0);
  const lines: string[] = [];
  lines.push(`# Liste d’achats — ${project.title}`);
  lines.push('');
  if (needed.length === 0) {
    lines.push('Toutes les pièces nécessaires sont disponibles en stock.');
    return lines.join('\n');
  }
  lines.push('| Acheté | Pièce | À acheter | Détail stock | Catégorie |');
  lines.push('| :---: | --- | ---: | --- | --- |');
  for (const row of needed) {
    const check = row.shoppingChecked ? 'x' : ' ';
    const detail =
      row.status === 'insufficient'
        ? `Insuffisant (${row.availableQty} en stock / ${row.requiredQty} requises)`
        : `Manquant (0 / ${row.requiredQty} requises)`;
    lines.push(
      `| [${check}] | ${row.part.name} | ${row.missingQty} | ${detail} | ${row.part.category} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function slugifyFilename(title: string): string {
  return normalizeText(title).replace(/\s+/g, '-').slice(0, 48) || 'projet-ada';
}
