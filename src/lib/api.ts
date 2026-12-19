import type { ApiErrorPayload } from '../types/ada';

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

async function postJson<T>(
  url: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ClientApiError('Requête annulée.', 'NETWORK_ERROR', true);
    }
    throw new ClientApiError(
      'Impossible de joindre le serveur local. Vérifiez votre connexion puis réessayez ; vos saisies sont conservées.',
      'NETWORK_ERROR',
      true,
    );
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const payload = (data ?? {}) as Partial<ApiErrorPayload>;
    throw new ClientApiError(
      payload.error || 'Une erreur est survenue lors de la communication avec Ada.',
      payload.code || 'UNKNOWN',
      Boolean(payload.retryable),
    );
  }

  return data as T;
}

export function apiClarifyProject(
  idea: string,
  signal?: AbortSignal,
): Promise<ClarifyApiResponse> {
  return postJson<ClarifyApiResponse>('/api/project/clarify', { idea }, signal);
}

export function apiGenerateProjectPlan(
  idea: string,
  clarifications: Array<{ question: string; answer: string }>,
  signal?: AbortSignal,
): Promise<GeneratedPlanApiResponse> {
  return postJson<GeneratedPlanApiResponse>(
    '/api/project/plan',
    { idea, clarifications },
    signal,
  );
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
  return postJson<RevisedPlanApiResponse>(
    '/api/project/revise',
    { project, instruction },
    signal,
  );
}

export function apiScanInventory(
  imageBase64: string,
  mimeType: string,
  userHint?: string,
  signal?: AbortSignal,
): Promise<ScanInventoryApiResponse> {
  return postJson<ScanInventoryApiResponse>(
    '/api/inventory/scan',
    { imageBase64, mimeType, userHint },
    signal,
  );
}
