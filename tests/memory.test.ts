import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatConversationMemoryForPrompt,
  formatStructuredMemoryForPrompt,
  formatUserProfileForPrompt,
  getFrenchGreeting,
} from '../src/lib/storage';
import type { ConversationMessage, MemoryNote, UserProfile } from '../src/types/ada';

describe('memory — transparence de la fenêtre et mémoire structurée', () => {
  it('signale honnêtement les échanges omis sans prétendre à un résumé', () => {
    const messages: ConversationMessage[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `m_${idx}`,
      role: idx % 2 === 0 ? 'user' : 'ada',
      text: `Message numéro ${idx + 1}`,
      timestamp: `2026-12-20T10:${String(idx).padStart(2, '0')}:00.000Z`,
    }));

    const out = formatConversationMemoryForPrompt(messages, 4, 4000);
    assert.match(out, /seuls les 4 derniers messages sont inclus/i);
    assert.match(out, /6 échange\(s\) plus ancien\(s\) conservé\(s\) localement mais non transmis/i);
    assert.doesNotMatch(out, /résumés/i);
    assert.match(out, /Message numéro 10/);
    assert.doesNotMatch(out, /Message numéro 1\b/);
  });

  it('tronque les messages longs et respecte le plafond de caractères', () => {
    const longText = 'A'.repeat(700);
    const messages: ConversationMessage[] = [
      {
        id: 'm_1',
        role: 'user',
        text: longText,
        timestamp: '2026-12-20T10:00:00.000Z',
      },
      {
        id: 'm_2',
        role: 'ada',
        text: 'Réponse courte',
        timestamp: '2026-12-20T10:01:00.000Z',
      },
    ];

    const out = formatConversationMemoryForPrompt(messages, 10, 200);
    assert.match(out, /Réponse courte/);
    assert.match(out, /1 échange\(s\) plus ancien\(s\)/);
  });

  it('retourne une chaîne vide sans message', () => {
    assert.equal(formatConversationMemoryForPrompt([]), '');
  });

  it('inclut uniquement les notes de mémoire structurée actives avec leurs libellés', () => {
    const notes: MemoryNote[] = [
      {
        id: 'n_1',
        category: 'decision',
        text: 'Utiliser une alimentation 5V 3A régulée.',
        active: true,
        createdAt: '2026-12-20T09:00:00.000Z',
        updatedAt: '2026-12-20T09:00:00.000Z',
      },
      {
        id: 'n_2',
        category: 'contrainte',
        text: 'Ancienne contrainte désactivée.',
        active: false,
        createdAt: '2026-12-20T09:05:00.000Z',
        updatedAt: '2026-12-20T09:05:00.000Z',
      },
      {
        id: 'n_3',
        category: 'rappel',
        text: 'Commander les connecteurs XT60.',
        active: true,
        createdAt: '2026-12-20T09:10:00.000Z',
        updatedAt: '2026-12-20T09:10:00.000Z',
      },
    ];

    const out = formatStructuredMemoryForPrompt(notes);
    assert.match(out, /2 élément\(s\) actif\(s\)/);
    assert.match(out, /\[Décision\] Utiliser une alimentation 5V 3A régulée\./);
    assert.match(out, /\[À ne pas oublier\] Commander les connecteurs XT60\./);
    assert.doesNotMatch(out, /Ancienne contrainte désactivée/);
  });

  it('adapte les salutations selon l’heure et la formule d’adresse choisie', () => {
    const profile: UserProfile = {
      displayName: 'Gabriel',
      salutation: 'Monsieur',
      civilityStyle: 'vouvoiement_majestueux',
    };
    assert.equal(getFrenchGreeting(profile, new Date('2026-12-20T09:00:00')), 'Bonjour, Monsieur Gabriel');
    assert.equal(getFrenchGreeting(profile, new Date('2026-12-20T15:00:00')), 'Bon après-midi, Monsieur Gabriel');
    assert.equal(getFrenchGreeting(profile, new Date('2026-12-20T20:00:00')), 'Bonsoir, Monsieur Gabriel');

    const firstNameOnly: UserProfile = {
      displayName: 'Gabriel',
      salutation: 'Prénom seul',
      civilityStyle: 'tutoiement_complice',
    };
    assert.equal(getFrenchGreeting(firstNameOnly, new Date('2026-12-20T09:00:00')), 'Bonjour, Gabriel');
  });

  it('injecte le profil utilisateur et invite Ada à demander le prénom s’il est vide', () => {
    const emptyProfile: UserProfile = {
      displayName: '',
      salutation: 'Monsieur',
      civilityStyle: 'vouvoiement_majestueux',
    };
    const promptEmpty = formatUserProfileForPrompt(emptyProfile, new Date('2026-12-20T19:30:00'));
    assert.match(promptEmpty, /mettre_a_jour_profil/);
    assert.match(promptEmpty, /soirée/);

    const filledProfile: UserProfile = {
      displayName: 'Gabriel',
      salutation: 'Chef',
      civilityStyle: 'vouvoiement_chaleureux',
    };
    const promptFilled = formatUserProfileForPrompt(filledProfile, new Date('2026-12-20T10:15:00'));
    assert.match(promptFilled, /Gabriel/);
    assert.match(promptFilled, /Chef/);
    assert.match(promptFilled, /matin/);
  });
});
