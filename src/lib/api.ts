import type { ApiErrorPayload } from '../types/ada';

export interface QuotaStatus {
  date: string;
  dailyUsed: number;
  dailyLimit: number;
  remaining: number;
  liveSessionsToday: number;
  errorsToday: number;
  warning: boolean;
}

export interface AuthStatusResponse {
  needsSetup: boolean;
  envManaged: boolean;
  authenticated: boolean;
  quota?: QuotaStatus;
}

export interface AuthSessionResponse {
  token: string;
  expiresAt: string;
  envManaged: boolean;
  quota?: QuotaStatus;
}

export interface LiveTokenResponse {
  token: string;
  expiresInMs: number;
  quota?: QuotaStatus;
}

export interface ClarifyApiResponse {
  needsClarification: boolean;
  reason: string;
  questions: Array<{
    question: string;
    suggestion: string;
  }>;
}

export interface GeneratedPlanApiResponse {
  title: string;
  summary: string;
  assumptions: string[];
  phases: Array<{
    title: string;
    objective: string;
    estimatedDuration: string;
    tasks: string[];
  }>;
  parts: Array<{
    name: string;
    quantity: number;
    role: string;
    category: string;
  }>;
}

export interface RevisedPlanApiResponse extends GeneratedPlanApiResponse {
  changeNote: string;
}

export interface ScanInventoryApiResponse {
  sceneNote: string;
  items: Array<{
    name: string;
    category: string;
    quantity: number;
    confidence: number;
    note: string;
  }>;
}

export class ClientApiError extends Error {
  code: ApiErrorPayload['code'];
  retryable: boolean;

  constructor(
    message: string,
    code: ApiErrorPayload['code'] = 'UNKNOWN',
    retryable = false,
  ) {
    super(message);
    this.name = 'ClientApiError';
    this.code = code;
    this.retryable = retryable;
  }
}

// Jeton de session conservé uniquement en mémoire JS (jamais en localStorage/sessionStorage).
let sessionBearerToken = '';
let onUnauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string): void {
  sessionBearerToken = token.trim();
}

export function clearAuthToken(): void {
  sessionBearerToken = '';
}

export function hasAuthToken(): boolean {
  return Boolean(sessionBearerToken);
}

export function setOnUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorizedHandler = handler;
}

function buildAuthHeaders(includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (sessionBearerToken) {
    headers.Authorization = `Bearer ${sessionBearerToken}`;
  }
  return headers;
}

async function requestJson<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
    timeoutMs?: number;
    notifyUnauthorized?: boolean;
  },
): Promise<T> {
  let response: Response;
  let timedOut = false;
  const controller = options.timeoutMs ? new AbortController() : null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let onExternalAbort: (() => void) | null = null;

  if (controller && options.timeoutMs) {
    timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, options.timeoutMs);

    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort();
      } else {
        onExternalAbort = () => controller.abort();
        options.signal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }
  }

  try {
    response = await fetch(url, {
      method: options.method ?? 'POST',
      headers: buildAuthHeaders(options.method !== 'GET'),
      body: options.method === 'GET' ? undefined : JSON.stringify(options.body ?? {}),
      signal: controller ? controller.signal : options.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new ClientApiError(
        'Le serveur a mis trop de temps à répondre sur le réseau mobile. Vérifiez votre signal et réessayez.',
        'NETWORK_ERROR',
        true,
      );
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ClientApiError('Requête annulée.', 'NETWORK_ERROR', true);
    }
    throw new ClientApiError(
      'Impossible de joindre le serveur. S’il est hébergé sur l’offre gratuite Render, il peut prendre jusqu’à 45 s à se réveiller ; vos données locales restent intactes.',
      'NETWORK_ERROR',
      true,
    );
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    if (onExternalAbort && options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const payload = (data ?? {}) as Partial<ApiErrorPayload>;
    if (response.status === 401 && options.notifyUnauthorized !== false) {
      sessionBearerToken = '';
      onUnauthorizedHandler?.();
    }
    throw new ClientApiError(
      payload.error || 'Une erreur est survenue lors de la communication avec Astra.',
      payload.code || (response.status === 401 ? 'UNAUTHORIZED' : response.status === 429 ? 'RATE_LIMITED' : 'UNKNOWN'),
      Boolean(payload.retryable),
    );
  }

  return data as T;
}

export function apiGetAuthStatus(signal?: AbortSignal): Promise<AuthStatusResponse> {
  return requestJson<AuthStatusResponse>('/api/auth/status', {
    method: 'GET',
    signal,
    notifyUnauthorized: false,
  });
}

export async function apiSetupPasscode(passcode: string): Promise<AuthSessionResponse> {
  const res = await requestJson<AuthSessionResponse>('/api/auth/setup', {
    body: { passcode },
    notifyUnauthorized: false,
  });
  setAuthToken(res.token);
  return res;
}

export async function apiLoginPasscode(passcode: string): Promise<AuthSessionResponse> {
  const res = await requestJson<AuthSessionResponse>('/api/auth/login', {
    body: { passcode },
    notifyUnauthorized: false,
  });
  setAuthToken(res.token);
  return res;
}

export async function apiLogout(): Promise<void> {
  try {
    await requestJson<{ ok: boolean }>('/api/auth/logout', {
      body: {},
      notifyUnauthorized: false,
    });
  } catch {
    // Nettoyage local même si le serveur ne répond plus
  } finally {
    clearAuthToken();
  }
}

export function apiRequestLiveToken(signal?: AbortSignal): Promise<LiveTokenResponse> {
  return requestJson<LiveTokenResponse>('/api/live/token', {
    body: {},
    signal,
    timeoutMs: 25_000,
  });
}

export function apiClarifyProject(
  idea: string,
  signal?: AbortSignal,
): Promise<ClarifyApiResponse> {
  return requestJson<ClarifyApiResponse>('/api/project/clarify', {
    body: { idea },
    signal,
  });
}

export function apiGenerateProjectPlan(
  idea: string,
  clarifications: Array<{ question: string; answer: string }>,
  signal?: AbortSignal,
): Promise<GeneratedPlanApiResponse> {
  return requestJson<GeneratedPlanApiResponse>('/api/project/plan', {
    body: { idea, clarifications },
    signal,
  });
}

export function apiReviseProjectPlan(
  project: {
    title: string;
    description: string;
    summary: string;
    assumptions: string[];
    phases: Array<{
      title: string;
      objective: string;
      estimatedDuration: string;
      tasks: string[];
    }>;
    parts: Array<{
      name: string;
      quantity: number;
      role: string;
      category: string;
    }>;
  },
  instruction: string,
  signal?: AbortSignal,
): Promise<RevisedPlanApiResponse> {
  return requestJson<RevisedPlanApiResponse>('/api/project/revise', {
    body: { project, instruction },
    signal,
  });
}

export function apiScanInventory(
  imageBase64: string,
  mimeType: string,
  userHint?: string,
  signal?: AbortSignal,
): Promise<ScanInventoryApiResponse> {
  return requestJson<ScanInventoryApiResponse>('/api/inventory/scan', {
    body: { imageBase64, mimeType, userHint },
    signal,
  });
}

export interface AssimilateAdaFaceApiResponse {
  containsFace: boolean;
  confidence: number;
  label: string;
  description: string;
  traits: string[];
}

export function apiAssimilateAdaFace(
  imageBase64: string,
  mimeType: string,
  signal?: AbortSignal,
): Promise<AssimilateAdaFaceApiResponse> {
  return requestJson<AssimilateAdaFaceApiResponse>('/api/ada/assimilate-face', {
    body: { imageBase64, mimeType },
    signal,
  });
}

