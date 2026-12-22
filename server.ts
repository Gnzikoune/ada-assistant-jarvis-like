import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Modality, type LiveServerMessage } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ADA_LIVE_TOOLS,
  AdaApiError,
  LIVE_MODEL_NAME,
  LIVE_VOICE_NAME,
  buildAdaLiveSystemInstruction,
  clarifyProjectIdea,
  generateProjectPlan,
  hasGeminiApiKey,
  liveAi,
  normalizeLiveErrorMessage,
  reviseProjectPlan,
  scanInventoryImage,
  assimilateAdaFaceImage,
} from './src/server/gemini.ts';
import {
  createAuthManager,
  createQuotaTracker,
  createRateLimiter,
  createTicketStore,
  extractClientIp,
  isAllowedOrigin,
} from './src/server/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const ALLOWED_ORIGINS_ENV = process.env.ADA_ALLOWED_ORIGINS;
const MAX_CONCURRENT_LIVE_SESSIONS = 3;

const auth = createAuthManager();
const wsTickets = createTicketStore(90_000, 128);
const quota = createQuotaTracker(process.env.ADA_DAILY_REQUEST_LIMIT);
const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, maxRequests: 12 });
const apiLimiter = createRateLimiter({ windowMs: 60 * 1000, maxRequests: 24 });
const wsTokenLimiter = createRateLimiter({ windowMs: 60 * 1000, maxRequests: 8 });

let activeLiveSessionsCount = 0;

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '8mb' }));

// En-têtes de sécurité de base (sans X-Frame-Options pour rester compatible iframe AI Studio)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function sendApiError(res: express.Response, err: unknown): void {
  if (err instanceof AdaApiError) {
    if (err.status >= 500 || err.code === 'QUOTA_EXCEEDED') {
      quota.recordError();
    }
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      retryable: err.retryable,
    });
    return;
  }
  quota.recordError();
  const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
  console.error('[ada-api-error]', message.slice(0, 180));
  res.status(500).json({
    error: 'Erreur interne du serveur.',
    code: 'UNKNOWN',
    retryable: false,
  });
}

// Vérifie l'origine sur toutes les requêtes API mutantes
const checkApiOrigin: express.RequestHandler = (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    next();
    return;
  }
  if (
    !isAllowedOrigin(
      req.headers.origin,
      req.headers.host,
      req.headers['x-forwarded-host'],
      ALLOWED_ORIGINS_ENV,
      false,
    )
  ) {
    res.status(403).json({
      error: 'Origine de la requête non autorisée.',
      code: 'FORBIDDEN',
      retryable: false,
    });
    return;
  }
  next();
};

const requireAuth: express.RequestHandler = (req, res, next) => {
  const session = auth.verifyBearerHeader(req.headers.authorization);
  if (!session) {
    res.status(401).json({
      error: auth.needsFirstRunSetup()
        ? 'Initialisez d’abord votre code d’accès personnel pour utiliser Ada.'
        : 'Session verrouillée ou expirée. Saisissez votre code d’accès.',
      code: 'UNAUTHORIZED',
      retryable: false,
    });
    return;
  }
  (req as express.Request & { adaSid?: string }).adaSid = session.sid;
  next();
};

const enforceApiRateAndQuota: express.RequestHandler = (req, res, next) => {
  const ip = extractClientIp(req.headers['x-forwarded-for'], req.socket.remoteAddress);
  const rate = apiLimiter.check(ip);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    res.status(429).json({
      error: `Trop de requêtes rapprochées. Patientez ${rate.retryAfterSec} s avant de réessayer.`,
      code: 'RATE_LIMITED',
      retryable: true,
    });
    return;
  }
  const usage = quota.tryConsumeHttpRequest();
  if (!usage.allowed) {
    console.warn(`[ada-quota] Plafond quotidien atteint (${usage.snapshot.dailyUsed}/${usage.snapshot.dailyLimit})`);
    res.status(429).json({
      error: `Plafond quotidien atteint (${usage.snapshot.dailyLimit} requêtes). Il se réinitialise automatiquement demain (UTC).`,
      code: 'QUOTA_EXCEEDED',
      retryable: false,
    });
    return;
  }
  if (usage.snapshot.warning) {
    console.warn(`[ada-quota] Alerte : ${usage.snapshot.dailyUsed}/${usage.snapshot.dailyLimit} requêtes utilisées aujourd’hui.`);
  }
  next();
};

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api', checkApiOrigin);

// ─── AUTHENTIFICATION PERSONNELLE ────────────────────────────────────────────
app.get('/api/auth/status', (req, res) => {
  const session = auth.verifyBearerHeader(req.headers.authorization);
  res.json({
    needsSetup: auth.needsFirstRunSetup(),
    envManaged: auth.isEnvManaged(),
    authenticated: Boolean(session),
    quota: session ? quota.snapshot() : undefined,
  });
});

app.post('/api/auth/setup', (req, res) => {
  const ip = extractClientIp(req.headers['x-forwarded-for'], req.socket.remoteAddress);
  const rate = authLimiter.check(ip);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    res.status(429).json({
      error: `Trop de tentatives. Patientez ${rate.retryAfterSec} s.`,
      code: 'RATE_LIMITED',
      retryable: true,
    });
    return;
  }

  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
  const result = auth.setupFirstRunPasscode(passcode);
  if (!result.ok) {
    res.status(409).json({
      error: result.error || 'Initialisation impossible.',
      code: 'FORBIDDEN',
      retryable: false,
    });
    return;
  }

  const session = auth.issueSession();
  res.status(201).json({
    token: session.token,
    expiresAt: session.expiresAt,
    envManaged: false,
    quota: quota.snapshot(),
  });
});

app.post('/api/auth/login', (req, res) => {
  const ip = extractClientIp(req.headers['x-forwarded-for'], req.socket.remoteAddress);
  const rate = authLimiter.check(ip);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    res.status(429).json({
      error: `Trop de tentatives. Patientez ${rate.retryAfterSec} s.`,
      code: 'RATE_LIMITED',
      retryable: true,
    });
    return;
  }

  if (auth.needsFirstRunSetup()) {
    res.status(409).json({
      error: 'Aucun code d’accès n’est encore configuré. Créez-le d’abord.',
      code: 'FORBIDDEN',
      retryable: false,
    });
    return;
  }

  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
  if (!auth.verifyPasscode(passcode)) {
    res.status(401).json({
      error: 'Code d’accès incorrect.',
      code: 'UNAUTHORIZED',
      retryable: false,
    });
    return;
  }

  const session = auth.issueSession();
  res.json({
    token: session.token,
    expiresAt: session.expiresAt,
    envManaged: auth.isEnvManaged(),
    quota: quota.snapshot(),
  });
});

app.post('/api/auth/logout', (req, res) => {
  const session = auth.verifyBearerHeader(req.headers.authorization);
  if (session) {
    auth.revokeSession(session);
  }
  res.json({ ok: true });
});

// ─── JETON WEBSOCKET À USAGE UNIQUE ET COURTE DURÉE ─────────────────────────
app.post('/api/live/token', requireAuth, (req, res) => {
  const ip = extractClientIp(req.headers['x-forwarded-for'], req.socket.remoteAddress);
  const rate = wsTokenLimiter.check(ip);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    res.status(429).json({
      error: `Trop d’ouvertures de session vocale. Patientez ${rate.retryAfterSec} s.`,
      code: 'RATE_LIMITED',
      retryable: true,
    });
    return;
  }
  if (activeLiveSessionsCount >= MAX_CONCURRENT_LIVE_SESSIONS) {
    res.status(429).json({
      error: 'Nombre maximal de sessions vocales simultanées atteint. Fermez un autre onglet Ada.',
      code: 'RATE_LIMITED',
      retryable: true,
    });
    return;
  }
  const usage = quota.tryConsumeLiveSession();
  if (!usage.allowed) {
    res.status(429).json({
      error: `Plafond quotidien atteint (${usage.snapshot.dailyLimit} requêtes).`,
      code: 'QUOTA_EXCEEDED',
      retryable: false,
    });
    return;
  }
  const sid = (req as express.Request & { adaSid?: string }).adaSid || 'owner';
  const issued = wsTickets.issue(sid);
  res.json({
    token: issued.token,
    expiresInMs: issued.expiresInMs,
    quota: usage.snapshot,
  });
});

// ─── ROUTES GEMINI PROTÉGÉES ─────────────────────────────────────────────────
app.post('/api/project/clarify', requireAuth, enforceApiRateAndQuota, async (req, res) => {
  try {
    const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim() : '';
    if (idea.length < 4 || idea.length > 2000) {
      throw new AdaApiError(
        'Décrivez votre idée entre 4 et 2 000 caractères avant de lancer l’analyse.',
        400,
        'INVALID_INPUT',
        false,
      );
    }
    const result = await clarifyProjectIdea(idea);
    res.json(result);
  } catch (err) {
    sendApiError(res, err);
  }
});

app.post('/api/project/plan', requireAuth, enforceApiRateAndQuota, async (req, res) => {
  try {
    const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim() : '';
    if (idea.length < 4 || idea.length > 2000) {
      throw new AdaApiError(
        'La description du projet doit contenir entre 4 et 2 000 caractères.',
        400,
        'INVALID_INPUT',
        false,
      );
    }
    const rawClarifications = Array.isArray(req.body?.clarifications)
      ? req.body.clarifications.slice(0, 8)
      : [];
    const clarifications = rawClarifications
      .filter(
        (c: unknown): c is { question: string; answer?: string } =>
          typeof c === 'object' &&
          c !== null &&
          typeof (c as { question?: unknown }).question === 'string',
      )
      .map((c: { question: string; answer?: string }) => ({
        question: c.question.trim().slice(0, 400),
        answer: typeof c.answer === 'string' ? c.answer.trim().slice(0, 600) : '',
      }));

    const result = await generateProjectPlan(idea, clarifications);
    res.json(result);
  } catch (err) {
    sendApiError(res, err);
  }
});

app.post('/api/project/revise', requireAuth, enforceApiRateAndQuota, async (req, res) => {
  try {
    const instruction =
      typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
    const project = req.body?.project;
    if (instruction.length < 3 || instruction.length > 1200) {
      throw new AdaApiError(
        'Indiquez une modification entre 3 et 1 200 caractères.',
        400,
        'INVALID_INPUT',
        false,
      );
    }
    if (!project || typeof project !== 'object' || !Array.isArray(project.phases)) {
      throw new AdaApiError(
        'Données du projet actuel invalides ou incomplètes.',
        400,
        'INVALID_INPUT',
        false,
      );
    }
    if (project.phases.length > 16 || (Array.isArray(project.parts) && project.parts.length > 120)) {
      throw new AdaApiError(
        'Le projet dépasse la taille maximale prise en charge pour une révision.',
        400,
        'INVALID_INPUT',
        false,
      );
    }
    const result = await reviseProjectPlan(project, instruction);
    res.json(result);
  } catch (err) {
    sendApiError(res, err);
  }
});

app.post('/api/inventory/scan', requireAuth, enforceApiRateAndQuota, async (req, res) => {
  try {
    const rawImage = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
    const userHint =
      typeof req.body?.userHint === 'string' ? req.body.userHint.trim().slice(0, 400) : undefined;

    if (!rawImage || rawImage.length < 100) {
      throw new AdaApiError(
        'Aucune photo valide reçue. Prenez une photo ou importez une image JPG/PNG/WebP.',
        400,
        'INVALID_INPUT',
        false,
      );
    }
    if (rawImage.length > 6_500_000) {
      throw new AdaApiError(
        'Image trop volumineuse (max ~4,5 Mo après compression).',
        400,
        'INVALID_INPUT',
        false,
      );
    }

    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const safeMime = allowedMimes.includes(mimeType) ? mimeType : 'image/jpeg';
    const base64Only = rawImage.includes(',') ? rawImage.split(',')[1] : rawImage;

    const result = await scanInventoryImage(base64Only, safeMime, userHint);
    res.json(result);
  } catch (err) {
    sendApiError(res, err);
  }
});

app.post('/api/ada/assimilate-face', requireAuth, enforceApiRateAndQuota, async (req, res) => {
  try {
    const rawImage = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';

    if (!rawImage || rawImage.length < 100) {
      throw new AdaApiError(
        'Aucune image valide reçue. Choisissez un portrait JPG, PNG ou WebP.',
        400,
        'INVALID_INPUT',
        false,
      );
    }
    if (rawImage.length > 6_500_000) {
      throw new AdaApiError(
        'Image trop volumineuse (max ~4,5 Mo après compression).',
        400,
        'INVALID_INPUT',
        false,
      );
    }

    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    const safeMime = allowedMimes.includes(mimeType) ? mimeType : 'image/jpeg';
    const base64Only = rawImage.includes(',') ? rawImage.split(',')[1] : rawImage;

    const result = await assimilateAdaFaceImage(base64Only, safeMime);
    res.json(result);
  } catch (err) {
    sendApiError(res, err);
  }
});

async function startServer(): Promise<void> {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const server = http.createServer(app);
  // Évite les coupures keep-alive derrière Render / Cloud Run / passerelles opérateur mobile.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const wss = new WebSocketServer({
    server,
    path: '/api/live',
    maxPayload: 2 * 1024 * 1024,
    // Désactive la compression WS qui bloque fréquemment les proxys 4G/5G des opérateurs.
    perMessageDeflate: false,
    clientTracking: true,
    verifyClient: (info, callback) => {
      const originOk = isAllowedOrigin(
        info.req.headers.origin,
        info.req.headers.host,
        info.req.headers['x-forwarded-host'],
        ALLOWED_ORIGINS_ENV,
        IS_PROD,
      );
      if (!originOk) {
        console.warn(
          `[WS /api/live] rejected 403 origin=${String(info.req.headers.origin || 'none')} host=${String(info.req.headers.host || 'none')} fwd=${String(info.req.headers['x-forwarded-host'] || 'none')}`,
        );
        callback(false, 403, 'Origine non autorisée');
        return;
      }

      if (activeLiveSessionsCount >= MAX_CONCURRENT_LIVE_SESSIONS) {
        console.warn('[WS /api/live] rejected 429 max concurrent sessions');
        callback(false, 429, 'Trop de sessions simultanées');
        return;
      }

      let token = '';
      try {
        const parsed = new URL(info.req.url || '/', 'http://localhost');
        token = parsed.searchParams.get('token') || '';
      } catch {
        token = '';
      }

      const check = wsTickets.consume(token);
      if (!check.valid) {
        console.warn('[WS /api/live] rejected 401 invalid/expired ticket');
        callback(false, 401, 'Jeton WebSocket invalide ou expiré');
        return;
      }

      callback(true);
    },
  });

  wss.on('connection', (clientWs: WebSocket) => {
    type LiveSession = Awaited<ReturnType<typeof liveAi.live.connect>>;
    let sessionPromise: Promise<LiveSession> | null = null;
    let activeSession: LiveSession | null = null;
    let closedByClient = false;
    let upstreamOpened = false;
    let upstreamTimeout: ReturnType<typeof setTimeout> | null = null;
    let isAlive = true;
    activeLiveSessionsCount += 1;

    const clearUpstreamTimeout = () => {
      if (upstreamTimeout !== null) {
        clearTimeout(upstreamTimeout);
        upstreamTimeout = null;
      }
    };

    // Heartbeat WebSocket pour éviter les coupures silencieuses NAT mobile / proxy Render.
    clientWs.on('pong', () => {
      isAlive = true;
    });
    const heartbeatInterval = setInterval(() => {
      if (closedByClient || clientWs.readyState !== WebSocket.OPEN) return;
      if (!isAlive) {
        clientWs.terminate();
        return;
      }
      isAlive = false;
      try {
        clientWs.ping();
      } catch {
        // Connexion déjà fermée
      }
    }, 25_000);

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    // Confirme immédiatement que le tunnel WebSocket a franchi le réseau mobile / proxy.
    sendJson({ type: 'ws_ack' });

    const startLiveSession = (initialContext?: string) => {
      if (sessionPromise) return;
      if (!hasGeminiApiKey()) {
        sendJson({
          type: 'error',
          message:
            'La clé API Gemini n’est pas configurée sur le serveur (Paramètres > Secrets).',
        });
        clientWs.close(1011, 'Missing API key');
        return;
      }

      const safeContext =
        typeof initialContext === 'string' ? initialContext.slice(0, 16000) : undefined;

      upstreamTimeout = setTimeout(() => {
        if (closedByClient || upstreamOpened) return;
        quota.recordError();
        sendJson({
          type: 'error',
          message:
            'La connexion au service vocal a expiré. Vérifiez votre réseau et réessayez.',
        });
        try {
          clientWs.close(1011, 'Upstream timeout');
        } catch {
          // Déjà fermé
        }
      }, 25_000);

      sessionPromise = liveAi.live
        .connect({
          model: LIVE_MODEL_NAME,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: LIVE_VOICE_NAME },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: ADA_LIVE_TOOLS }],
            systemInstruction: buildAdaLiveSystemInstruction(safeContext),
          },
          callbacks: {
            onopen: () => {
              upstreamOpened = true;
              clearUpstreamTimeout();
              if (!closedByClient) {
                sendJson({ type: 'ready' });
              }
            },
            onmessage: (message: LiveServerMessage) => {
              if (closedByClient) return;
              const content = message.serverContent;

              if (content?.inputTranscription?.text) {
                sendJson({
                  type: 'input_transcript',
                  text: content.inputTranscription.text,
                });
              }

              if (content?.outputTranscription?.text) {
                sendJson({
                  type: 'output_transcript',
                  text: content.outputTranscription.text,
                });
              }

              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson({
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }

              if (content?.interrupted) {
                sendJson({ type: 'interrupted' });
              }

              if (content?.turnComplete) {
                sendJson({ type: 'turn_complete' });
              }

              for (const call of message.toolCall?.functionCalls ?? []) {
                sendJson({
                  type: 'tool_call',
                  id: call.id,
                  name: call.name,
                  args: call.args ?? {},
                });
              }
            },
            onerror: (ev: { message?: string }) => {
              clearUpstreamTimeout();
              if (closedByClient) return;
              quota.recordError();
              sendJson({
                type: 'error',
                message: normalizeLiveErrorMessage(
                  ev?.message || 'Connexion vocale Gemini Live interrompue.',
                ),
              });
            },
            onclose: () => {
              clearUpstreamTimeout();
              if (!closedByClient) {
                sendJson({ type: 'closed' });
              }
            },
          },
        })
        .then((sess) => {
          if (closedByClient) {
            sess.close();
            return sess;
          }
          activeSession = sess;
          return sess;
        })
        .catch((err) => {
          clearUpstreamTimeout();
          quota.recordError();
          if (!closedByClient) {
            sendJson({
              type: 'error',
              message: normalizeLiveErrorMessage(err),
            });
            clientWs.close(1011, 'Upstream error');
          }
          throw err;
        });
    };

    clientWs.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'start') {
        startLiveSession(typeof msg.context === 'string' ? msg.context : undefined);
        return;
      }

      if (!sessionPromise) {
        startLiveSession();
      }

      if (
        msg.type === 'audio' &&
        typeof msg.data === 'string' &&
        msg.data.length > 0 &&
        msg.data.length <= 220_000
      ) {
        void sessionPromise
          ?.then((sess) => {
            if (closedByClient) return;
            sess.sendRealtimeInput({
              audio: {
                data: msg.data as string,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          })
          .catch(() => {});
        return;
      }

      if (
        msg.type === 'video' &&
        typeof msg.data === 'string' &&
        msg.data.length > 0 &&
        msg.data.length <= 1_400_000
      ) {
        const mimeType =
          msg.mimeType === 'image/png' || msg.mimeType === 'image/webp'
            ? (msg.mimeType as string)
            : 'image/jpeg';
        void sessionPromise
          ?.then((sess) => {
            if (closedByClient) return;
            sess.sendRealtimeInput({
              video: {
                data: msg.data as string,
                mimeType,
              },
            });
          })
          .catch(() => {});
        return;
      }

      if (
        msg.type === 'text' &&
        typeof msg.text === 'string' &&
        msg.text.trim().length > 0 &&
        msg.text.trim().length <= 1500
      ) {
        void sessionPromise
          ?.then((sess) => {
            if (closedByClient) return;
            sess.sendRealtimeInput({ text: (msg.text as string).trim() });
          })
          .catch(() => {});
        return;
      }

      if (msg.type === 'context' && typeof msg.summary === 'string') {
        const safeSummary = msg.summary.slice(0, 16000);
        void sessionPromise
          ?.then((sess) => {
            if (closedByClient) return;
            try {
              sess.sendContextUpdate({
                systemInstruction: buildAdaLiveSystemInstruction(safeSummary),
              });
            } catch {
              // Certaines versions de session peuvent ignorer les mises à jour à chaud.
            }
          })
          .catch(() => {});
        return;
      }

      if (
        msg.type === 'tool_response' &&
        typeof msg.id === 'string' &&
        typeof msg.name === 'string'
      ) {
        void sessionPromise
          ?.then((sess) => {
            if (closedByClient) return;
            sess.sendToolResponse({
              functionResponses: [
                {
                  id: msg.id as string,
                  name: msg.name as string,
                  response:
                    typeof msg.response === 'object' && msg.response !== null
                      ? (msg.response as Record<string, unknown>)
                      : { ok: true },
                },
              ],
            });
          })
          .catch(() => {});
      }
    });

    const cleanup = () => {
      if (closedByClient) return;
      closedByClient = true;
      clearUpstreamTimeout();
      clearInterval(heartbeatInterval);
      activeLiveSessionsCount = Math.max(0, activeLiveSessionsCount - 1);
      try {
        activeSession?.close();
      } catch {
        // Fermeture silencieuse
      }
      activeSession = null;
    };

    clientWs.on('close', cleanup);
    clientWs.on('error', cleanup);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Ada server listening on http://0.0.0.0:${PORT} (auth: ${auth.isEnvManaged() ? 'env' : 'first-run setup'})`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Ada server:', err);
  process.exit(1);
});
