import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createAuthManager,
  createQuotaTracker,
  createRateLimiter,
  createTicketStore,
  hashPasscode,
  isAllowedOrigin,
  verifyPasscodeHash,
} from '../src/server/security';

describe('security — hachage, origine, tickets, quota et sessions', () => {
  it('hache et vérifie un code d’accès avec scrypt', () => {
    const hash = hashPasscode('atelier-2027');
    assert.ok(hash.startsWith('scrypt:'));
    assert.equal(verifyPasscodeHash('atelier-2027', hash), true);
    assert.equal(verifyPasscodeHash('mauvais-code', hash), false);
    assert.equal(verifyPasscodeHash('atelier-2027', 'invalid'), false);
  });

  it('valide l’en-tête Origin selon l’hôte ou ADA_ALLOWED_ORIGINS', () => {
    assert.equal(isAllowedOrigin('https://ada.example.com', 'ada.example.com', undefined), true);
    assert.equal(isAllowedOrigin('https://evil.example.com', 'ada.example.com', undefined), false);
    assert.equal(
      isAllowedOrigin(
        'https://preview.example.com',
        'ada.example.com',
        undefined,
        'https://preview.example.com',
      ),
      true,
    );
    assert.equal(isAllowedOrigin(undefined, 'ada.example.com', undefined, undefined, false), true);
    assert.equal(isAllowedOrigin(undefined, 'ada.example.com', undefined, undefined, true), false);
    assert.equal(isAllowedOrigin('javascript:alert(1)', 'ada.example.com', undefined), false);
  });

  it('applique la limitation de débit par fenêtre glissante', () => {
    const limiter = createRateLimiter({ windowMs: 10_000, maxRequests: 2 });
    assert.equal(limiter.check('ip1', 1000).allowed, true);
    assert.equal(limiter.check('ip1', 2000).allowed, true);
    const blocked = limiter.check('ip1', 3000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);
    // Un autre client n'est pas bloqué
    assert.equal(limiter.check('ip2', 3000).allowed, true);
    // Après expiration de la fenêtre, autorisé de nouveau
    assert.equal(limiter.check('ip1', 12_000).allowed, true);
  });

  it('émet des tickets WebSocket à usage unique et à expiration courte', () => {
    const store = createTicketStore(5_000);
    const t1 = store.issue('sid_a', 1_000);
    assert.deepEqual(store.consume(t1.token, 2_000), { valid: true, sid: 'sid_a' });
    // Réutilisation impossible
    assert.deepEqual(store.consume(t1.token, 2_500), { valid: false });

    const t2 = store.issue('sid_b', 1_000);
    assert.deepEqual(store.consume(t2.token, 7_000), { valid: false });
  });

  it('plafonne le quota journalier et signale le seuil d’alerte à 80%', () => {
    const tracker = createQuotaTracker('10');
    for (let i = 0; i < 8; i += 1) {
      assert.equal(tracker.tryConsumeHttpRequest().allowed, true);
    }
    assert.equal(tracker.snapshot().warning, true);
    assert.equal(tracker.tryConsumeLiveSession().allowed, true);
    assert.equal(tracker.tryConsumeHttpRequest().allowed, true);
    assert.equal(tracker.tryConsumeHttpRequest().allowed, false);
    assert.equal(tracker.snapshot().remaining, 0);
    assert.equal(tracker.snapshot().liveSessionsToday, 1);
  });

  it('gère le cycle setup unique, login, vérification Bearer et révocation', () => {
    const auth = createAuthManager({ envPasscode: '', sessionSecret: 'test-secret-key-1234', ttlMs: 10_000 });
    assert.equal(auth.needsFirstRunSetup(), true);
    assert.equal(auth.setupFirstRunPasscode('123').ok, false);
    assert.equal(auth.setupFirstRunPasscode('secret123').ok, true);
    assert.equal(auth.needsFirstRunSetup(), false);
    assert.equal(auth.setupFirstRunPasscode('autre-code').ok, false);

    assert.equal(auth.verifyPasscode('secret123'), true);
    assert.equal(auth.verifyPasscode('wrong'), false);

    const session = auth.issueSession(1_000);
    const verified = auth.verifyBearerHeader(`Bearer ${session.token}`, 2_000);
    assert.equal(verified?.sid, session.sid);
    assert.equal(auth.verifyBearerHeader(`Bearer ${session.token}`, 12_000), null);

    auth.revokeSession(verified!);
    assert.equal(auth.verifyBearerHeader(`Bearer ${session.token}`, 2_500), null);
  });
});
