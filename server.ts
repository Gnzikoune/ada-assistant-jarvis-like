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
} from './src/server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const app = express();
app.use(express.json({ limit: '12mb' }));

function sendApiError(res: express.Response, err: unknown): void {
  if (err instanceof AdaApiError) {
    res.status(err.status).json({
      error: err.message,
      code: err.code,
      retryable: err.retryable,
    });
    return;
  }
  const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
  res.status(500).json({
    error: message,
    code: 'UNKNOWN',
    retryable: false,
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/project/clarify', async (req, res) => {
  try {
    const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim() : '';
    if (idea.length < 4) {
      throw new AdaApiError(
        'Décrivez votre idée en quelques mots avant de lancer l’analyse.',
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

app.post('/api/project/plan', async (req, res) => {
  try {
    const idea = typeof req.body?.idea === 'string' ? req.body.idea.trim() : '';
    if (idea.length < 4) {
      throw new AdaApiError(
        'La description du projet est trop courte pour générer un plan.',
        400,
        'INVALID_INPUT',
        false,
      );
    }
    const rawClarifications = Array.isArray(req.body?.clarifications)
      ? req.body.clarifications
      : [];
    const clarifications = rawClarifications
      .filter(
        (c: unknown): c is { question: string; answer?: string } =>
          typeof c === 'object' &&
          c !== null &&
          typeof (c as { question?: unknown }).question === 'string',
      )
      .map((c: { question: string; answer?: string }) => ({
        question: c.question.trim(),
        answer: typeof c.answer === 'string' ? c.answer.trim() : '',
      }));

    const result = await generateProjectPlan(idea, clarifications);
    res.json(result);
  } catch (err) {
    sendApiError(res, err);
  }
});

app.post('/api/project/revise', async (req, res) => {
  try {
    const instruction =
      typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
    const project = req.body?.project;
    if (instruction.length < 3) {
      throw new AdaApiError(
        'Indiquez la modification souhaitée pour mettre à jour le plan.',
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
    const result = await reviseProjectPlan(project, instruction);
    res.json(result);
  } catch (err) {
    sendApiError(res, err);
  }
});

app.post('/api/inventory/scan', async (req, res) => {
  try {
    const rawImage = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : '';
    const userHint = typeof req.body?.userHint === 'string' ? req.body.userHint : undefined;

    if (!rawImage || rawImage.length < 100) {
      throw new AdaApiError(
        'Aucune photo valide reçue. Prenez une photo ou importez une image JPG/PNG/WebP.',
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
  const wss = new WebSocketServer({ server, path: '/api/live' });

  wss.on('connection', (clientWs: WebSocket) => {
    type LiveSession = Awaited<ReturnType<typeof liveAi.live.connect>>;
    let sessionPromise: Promise<LiveSession> | null = null;
    let activeSession: LiveSession | null = null;
    let closedByClient = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const startLiveSession = (initialContext?: string) => {
      if (sessionPromise) return;
      if (!hasGeminiApiKey()) {
        sendJson({
          type: 'error',
          message:
            'La clé API Gemini n’est pas configurée sur le serveur (Paramètres > Secrets).',
        });
        clientWs.close();
        return;
      }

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
            systemInstruction: buildAdaLiveSystemInstruction(initialContext),
          },
          callbacks: {
            onopen: () => {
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
              if (closedByClient) return;
              sendJson({
                type: 'error',
                message: normalizeLiveErrorMessage(
                  ev?.message || 'Connexion vocale Gemini Live interrompue.',
                ),
              });
            },
            onclose: () => {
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
          if (!closedByClient) {
            sendJson({
              type: 'error',
              message: normalizeLiveErrorMessage(err),
            });
            clientWs.close();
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

      if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
        void sessionPromise?.then((sess) => {
          if (closedByClient) return;
          sess.sendRealtimeInput({
            audio: {
              data: msg.data as string,
              mimeType: 'audio/pcm;rate=16000',
            },
          });
        }).catch(() => {});
        return;
      }

      if (msg.type === 'video' && typeof msg.data === 'string' && msg.data.length > 0) {
        const mimeType =
          msg.mimeType === 'image/png' || msg.mimeType === 'image/webp'
            ? (msg.mimeType as string)
            : 'image/jpeg';
        void sessionPromise?.then((sess) => {
          if (closedByClient) return;
          sess.sendRealtimeInput({
            video: {
              data: msg.data as string,
              mimeType,
            },
          });
        }).catch(() => {});
        return;
      }

      if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        void sessionPromise?.then((sess) => {
          if (closedByClient) return;
          sess.sendRealtimeInput({ text: (msg.text as string).trim() });
        }).catch(() => {});
        return;
      }

      if (msg.type === 'context' && typeof msg.summary === 'string') {
        void sessionPromise?.then((sess) => {
          if (closedByClient) return;
          try {
            sess.sendContextUpdate({
              systemInstruction: buildAdaLiveSystemInstruction(msg.summary as string),
            });
          } catch {
            // Certaines versions de session peuvent ignorer les mises à jour à chaud.
          }
        }).catch(() => {});
        return;
      }

      if (
        msg.type === 'tool_response' &&
        typeof msg.id === 'string' &&
        typeof msg.name === 'string'
      ) {
        void sessionPromise?.then((sess) => {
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
        }).catch(() => {});
      }
    });

    const cleanup = () => {
      if (closedByClient) return;
      closedByClient = true;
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
    console.log(`Ada server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Ada server:', err);
  process.exit(1);
});
