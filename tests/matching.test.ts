import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildComparisonRows,
  findBestInventoryMatch,
  normalizeText,
  projectToMarkdown,
  shoppingListToMarkdown,
  slugifyFilename,
} from '../src/lib/matching';
import type { InventoryItem, ProjectPart, ProjectRecord } from '../src/types/ada';

const sampleInventory: InventoryItem[] = [
  {
    id: 'inv_1',
    name: 'Résistance 10kΩ',
    category: 'Électronique',
    quantity: 20,
    addedAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'inv_2',
    name: 'Capteur ultrason HC-SR04',
    category: 'Capteurs',
    quantity: 1,
    addedAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'inv_3',
    name: 'ESP32 DevKit V1',
    category: 'Microcontrôleurs',
    quantity: 2,
    addedAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
];

const baseProject: ProjectRecord = {
  id: 'proj_1',
  title: 'Station météo solaire',
  description: 'Station autonome extérieure.',
  status: 'en_cours',
  createdAt: '2026-12-10T10:00:00.000Z',
  updatedAt: '2026-12-10T12:00:00.000Z',
  clarifications: [],
  currentVersion: 2,
  summary: 'Mesure température et distance.',
  assumptions: ['Alimentation 5V'],
  phases: [
    {
      id: 'ph_1',
      order: 1,
      title: 'Câblage',
      objective: 'Assembler les capteurs',
      estimatedDuration: '2h',
      tasks: [
        { id: 't_1', text: 'Souder les résistances', done: true },
        { id: 't_2', text: 'Tester le capteur', done: false },
      ],
    },
  ],
  parts: [
    {
      id: 'p_1',
      name: 'resistance 10k ohm',
      quantity: 4,
      role: 'Pull-up',
      category: 'Électronique',
      linkedInventoryId: null,
    },
    {
      id: 'p_2',
      name: 'Capteur ultrason HC-SR04',
      quantity: 3,
      role: 'Mesure niveau',
      category: 'Capteurs',
      linkedInventoryId: null,
    },
    {
      id: 'p_3',
      name: 'Panneau solaire 6V',
      quantity: 1,
      role: 'Recharge',
      category: 'Énergie',
      linkedInventoryId: null,
    },
  ],
  versions: [],
};

describe('matching — normalisation et correspondance de stock', () => {
  it('normalise les accents, la casse et le symbole ohm', () => {
    assert.equal(normalizeText('Résistance 10kΩ'), 'resistance 10k ohm');
    assert.equal(normalizeText('10 ohms'), '10 ohm');
  });

  it('retrouve la meilleure correspondance dans l’inventaire sans faux positif', () => {
    const partMatch: ProjectPart = {
      id: 'x',
      name: 'ESP32 DevKit',
      quantity: 1,
      role: 'MCU',
      category: 'Microcontrôleurs',
      linkedInventoryId: null,
    };
    const found = findBestInventoryMatch(partMatch, sampleInventory);
    assert.equal(found?.id, 'inv_3');

    const partUnknown: ProjectPart = {
      id: 'y',
      name: 'Moteur brushless 2204',
      quantity: 1,
      role: 'Propulsion',
      category: 'Mécanique',
      linkedInventoryId: null,
    };
    assert.equal(findBestInventoryMatch(partUnknown, sampleInventory), null);
  });

  it('calcule correctement les statuts available, insufficient et missing', () => {
    const rows = buildComparisonRows(baseProject, sampleInventory, {
      'proj_1::p_2': { checked: true, addedToStock: false },
    });

    assert.equal(rows[0].status, 'available');
    assert.equal(rows[0].missingQty, 0);

    assert.equal(rows[1].status, 'insufficient');
    assert.equal(rows[1].availableQty, 1);
    assert.equal(rows[1].missingQty, 2);
    assert.equal(rows[1].shoppingChecked, true);

    assert.equal(rows[2].status, 'missing');
    assert.equal(rows[2].missingQty, 1);
  });

  it('respecte le déliage manuel __NONE__', () => {
    const unlinked: ProjectRecord = {
      ...baseProject,
      parts: [
        {
          id: 'p_1',
          name: 'ESP32 DevKit V1',
          quantity: 1,
          role: 'MCU',
          category: 'Microcontrôleurs',
          linkedInventoryId: '__NONE__',
        },
      ],
    };
    const rows = buildComparisonRows(unlinked, sampleInventory, {});
    assert.equal(rows[0].matchedItem, null);
    assert.equal(rows[0].status, 'missing');
    assert.equal(rows[0].matchType, 'manual');
  });

  it('exporte un markdown complet et un nom de fichier sûr', () => {
    const md = projectToMarkdown(baseProject);
    assert.match(md, /# Station météo solaire/);
    assert.match(md, /- \[x\] Souder les résistances/);
    assert.match(md, /- \[ \] Tester le capteur/);

    const rows = buildComparisonRows(baseProject, sampleInventory, {});
    const shoppingMd = shoppingListToMarkdown(baseProject, rows);
    assert.match(shoppingMd, /Capteur ultrason HC-SR04/);
    assert.match(shoppingMd, /Panneau solaire 6V/);
    assert.doesNotMatch(shoppingMd, /resistance 10k ohm/);

    assert.equal(slugifyFilename('Station météo / Été 2027!'), 'station-meteo-ete-2027');
  });
});
