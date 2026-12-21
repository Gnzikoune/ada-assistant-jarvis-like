import crypto from 'node:crypto';

export interface SessionPayload {
  sub: string;
  sid: string;
  iat: number;
  exp: number;
}

export interface QuotaSnapshot {
  date: string;
  dailyUsed: number;
  dailyLimit: number;
  remaining: number;
  liveSessionsToday: number;
  errorsToday: number;
  warning: boolean;
}

const SCRYPT_KEYLEN = 64;
const DEFAULT_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 h
const DEFAULT_WS_TICKET_TTL_MS = 90 * 1000; // 90 s (marge mobile 4G/5G)

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(passcode, salt, SCRYPT_KEYLEN);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function safeCompareStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function base64UrlEncode(value: Buffer | string): string {
  return Buffer.from(value)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(value: string): Buffer {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

export function getHostFromHeader(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return '';
  return raw.split(',')[0].trim().toLowerCase();
}

function normalizeHostPort(host: string): string {
  return host.replace(/:(80|443)$/, '');
}

export function isAllowedOrigin(
  originHeader: string | string[] | undefined,
  hostHeader: string | string[] | undefined,
  forwardedHostHeader: string | string[] | undefined,
  allowedOriginsEnv?: string,
  requireOrigin = false,
): boolean {
  const rawOrigin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  if (!rawOrigin || !rawOrigin.trim()) {
    return !requireOrigin;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(rawOrigin.trim());
  } catch {
    return false;
  }

  if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
    return false;
  }

  const originHost = normalizeHostPort(parsedOrigin.host.toLowerCase());
  const originFull = `${parsedOrigin.protocol}//${originHost}`;

  // Liste explicite éventuelle via ADA_ALLOWED_ORIGINS (séparée par des virgules).
  if (allowedOriginsEnv && allowedOriginsEnv.trim()) {
    const allowedList = allowedOriginsEnv
      .split(',')
      .map((s) => s.trim().toLowerCase().replace(/\/+$/g, ''))
      .filter(Boolean);
    if (allowedList.includes(originFull) || allowedList.includes(originHost)) {
      return true;
    }
  }

  const forwardedHost = normalizeHostPort(getHostFromHeader(forwardedHostHeader));
  const directHost = normalizeHostPort(getHostFromHeader(hostHeader));
  if (!forwardedHost && !directHost) {
    return false;
  }
  return originHost === forwardedHost || originHost === directHost;
}

export function extractClientIp(
  forwardedFor: string | string[] | undefined,
  remoteAddress?: string,
): string {
  const raw = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
  if (raw && raw.trim()) {
    return raw.split(',')[0].trim().slice(0, 80);
  }
  return (remoteAddress || 'unknown').slice(0, 80);
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
}) {
  const buckets = new Map<string, number[]>();
  const maxBuckets = options.maxBuckets ?? 2000;

  return {
    check(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
      const cutoff = now - options.windowMs;
      const existing = buckets.get(key) ?? [];
      const active = existing.filter((t) => t > cutoff);

      if (active.length >= options.maxRequests) {
        const oldest = active[0] ?? now;
        const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
        buckets.set(key, active);
        return { allowed: false, retryAfterSec };
      }

      active.push(now);
      buckets.set(key, active);

      if (buckets.size > maxBuckets) {
        for (const [bucketKey, times] of buckets.entries()) {
          if (times.length === 0 || times[times.length - 1] <= cutoff) {
            buckets.delete(bucketKey);
          }
          if (buckets.size <= maxBuckets * 0.8) break;
        }
      }

      return { allowed: true, retryAfterSec: 0 };
    },
  };
}

export function createTicketStore(ttlMs = DEFAULT_WS_TICKET_TTL_MS, maxTickets = 128) {
  const tickets = new Map<string, { sid: string; exp: number }>();

  const prune = (now: number) => {
    for (const [token, entry] of tickets.entries()) {
      if (entry.exp <= now) tickets.delete(token);
    }
  };

  return {
    issue(sid: string, now = Date.now()): { token: string; expiresInMs: number } {
      prune(now);
      if (tickets.size >= maxTickets) {
        const firstKey = tickets.keys().next().value;
        if (firstKey) tickets.delete(firstKey);
      }
      const token = crypto.randomBytes(24).toString('base64url');
      tickets.set(token, { sid, exp: now + ttlMs });
      return { token, expiresInMs: ttlMs };
    },
    consume(token: string, now = Date.now()): { valid: boolean; sid?: string } {
      if (!token || typeof token !== 'string') return { valid: false };
      prune(now);
      const entry = tickets.get(token);
      if (!entry) return { valid: false };
      // Usage unique : supprimé immédiatement dès la vérification.
      tickets.delete(token);
      if (entry.exp <= now) return { valid: false };
      return { valid: true, sid: entry.sid };
    },
  };
}

export function createQuotaTracker(rawLimit?: string) {
  const parsed = Number.parseInt(rawLimit ?? '', 10);
  const dailyLimit = Number.isFinite(parsed) ? Math.min(10000, Math.max(10, parsed)) : 150;

  let currentDate = new Date().toISOString().slice(0, 10);
  let dailyUsed = 0;
  let liveSessionsToday = 0;
  let errorsToday = 0;

  const ensureDate = () => {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== currentDate) {
      currentDate = today;
      dailyUsed = 0;
      liveSessionsToday = 0;
      errorsToday = 0;
    }
  };

  return {
    tryConsumeHttpRequest(): { allowed: boolean; snapshot: QuotaSnapshot } {
      ensureDate();
      if (dailyUsed >= dailyLimit) {
        return { allowed: false, snapshot: this.snapshot() };
      }
      dailyUsed += 1;
      return { allowed: true, snapshot: this.snapshot() };
    },
    tryConsumeLiveSession(): { allowed: boolean; snapshot: QuotaSnapshot } {
      ensureDate();
      if (dailyUsed >= dailyLimit) {
        return { allowed: false, snapshot: this.snapshot() };
      }
      dailyUsed += 1;
      liveSessionsToday += 1;
      return { allowed: true, snapshot: this.snapshot() };
    },
    recordError(): void {
      ensureDate();
      errorsToday += 1;
    },
    snapshot(): QuotaSnapshot {
      ensureDate();
      const remaining = Math.max(0, dailyLimit - dailyUsed);
      return {
        date: currentDate,
        dailyUsed,
        dailyLimit,
        remaining,
        liveSessionsToday,
        errorsToday,
        warning: dailyUsed >= Math.floor(dailyLimit * 0.8),
      };
    },
  };
}

export function createAuthManager(options?: {
  envPasscode?: string;
  sessionSecret?: string;
  ttlMs?: number;
}) {
  const envPasscode = (options?.envPasscode ?? process.env.ADA_ACCESS_PASSCODE ?? '').trim();
  const signingKey =
    (options?.sessionSecret ?? process.env.ADA_SESSION_SECRET ?? '').trim() ||
    crypto.randomBytes(32).toString('hex');
  const ttlMs = options?.ttlMs ?? DEFAULT_SESSION_TTL_MS;

  let claimedHash: string | null = null;
  const revokedSids = new Map<string, number>();

  const pruneRevoked = (now: number) => {
    for (const [sid, exp] of revokedSids.entries()) {
      if (exp <= now) revokedSids.delete(sid);
    }
  };

  const signToken = (payload: SessionPayload): string => {
    const encoded = base64UrlEncode(JSON.stringify(payload));
    const sig = base64UrlEncode(
      crypto.createHmac('sha256', signingKey).update(encoded).digest(),
    );
    return `${encoded}.${sig}`;
  };

  return {
    isConfigured(): boolean {
      return Boolean(envPasscode || claimedHash);
    },
    isEnvManaged(): boolean {
      return Boolean(envPasscode);
    },
    needsFirstRunSetup(): boolean {
      return !envPasscode && !claimedHash;
    },
    setupFirstRunPasscode(passcode: string): { ok: boolean; error?: string } {
      if (envPasscode) {
        return {
          ok: false,
          error: 'Un code d’accès est déjà défini côté serveur.',
        };
      }
      if (claimedHash) {
        return {
          ok: false,
          error: 'Le code d’accès a déjà été initialisé.',
        };
      }
      const trimmed = passcode.trim();
      if (trimmed.length < 6) {
        return {
          ok: false,
          error: 'Choisissez un code d’accès d’au moins 6 caractères.',
        };
      }
      if (trimmed.length > 128) {
        return {
          ok: false,
          error: 'Le code d’accès ne doit pas dépasser 128 caractères.',
        };
      }
      claimedHash = hashPasscode(trimmed);
      return { ok: true };
    },
    verifyPasscode(passcode: string): boolean {
      const trimmed = passcode.trim();
      if (!trimmed) return false;
      if (envPasscode) {
        return safeCompareStrings(trimmed, envPasscode);
      }
      if (!claimedHash) return false;
      return verifyPasscodeHash(trimmed, claimedHash);
    },
    issueSession(now = Date.now()): { token: string; expiresAt: string; sid: string } {
      const sid = crypto.randomBytes(12).toString('hex');
      const exp = now + ttlMs;
      const token = signToken({
        sub: 'owner',
        sid,
        iat: now,
        exp,
      });
      return {
        token,
        sid,
        expiresAt: new Date(exp).toISOString(),
      };
    },
    verifyBearerHeader(authHeader: string | string[] | undefined, now = Date.now()): SessionPayload | null {
      const raw = Array.isArray(authHeader) ? authHeader[0] : authHeader;
      if (!raw || !raw.startsWith('Bearer ')) return null;
      const token = raw.slice('Bearer '.length).trim();
      return this.verifyToken(token, now);
    },
    verifyToken(token: string, now = Date.now()): SessionPayload | null {
      if (!token) return null;
      const parts = token.split('.');
      if (parts.length !== 2) return null;
      const [encoded, providedSig] = parts;
      if (!encoded || !providedSig) return null;

      const expectedSig = base64UrlEncode(
        crypto.createHmac('sha256', signingKey).update(encoded).digest(),
      );
      if (!safeCompareStrings(providedSig, expectedSig)) return null;

      try {
        const payload = JSON.parse(base64UrlDecode(encoded).toString('utf8')) as SessionPayload;
        if (!payload || typeof payload.sid !== 'string' || typeof payload.exp !== 'number') {
          return null;
        }
        if (payload.exp <= now) return null;
        pruneRevoked(now);
        if (revokedSids.has(payload.sid)) return null;
        return payload;
      } catch {
        return null;
      }
    },
    revokeSession(payload: SessionPayload): void {
      revokedSids.set(payload.sid, payload.exp);
    },
  };
}
