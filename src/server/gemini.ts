import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';

const MODEL_NAME = 'gemini-helium';
export const LIVE_MODEL_NAME = 'gemini-4-live';
export const LIVE_VOICE_NAME = 'Zephyr';

// Live API (BidiGenerateContent) requiert v1beta (SDK 3.0+ utilise v1 par défaut).
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export function hasGeminiApiKey(): boolean {
  const apiKey = process.env.GEMINI_API_KEY;
  return Boolean(apiKey && apiKey.trim() !== '' && apiKey !== 'MY_GEMINI_API_KEY');
}

const ALLOWED_CATEGORIES = [
  'Électronique',
  'Outillage',
  'Quincaillerie',
  'Informatique',
  'Câbles & connectique',
  'Mécanique',
  'Autre',
] as const;

export class AdaApiError extends Error {
  status: number;
  code:
    | 'MISSING_KEY'
    | 'QUOTA_EXCEEDED'
    | 'AUTH_ERROR'
    | 'NETWORK_ERROR'
    | 'INVALID_INPUT'
    | 'PARSE_ERROR'
    | 'UNKNOWN';
  retryable: boolean;

  constructor(
    message: string,
    status: number,
    code: AdaApiError['code'],
    retryable = false,
  ) {
    super(message);
    this.name = 'AdaApiError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AdaApiError(
      'La clé API Gemini n’est pas configurée dans l’environnement du serveur (Paramètres > Secrets).',
      503,
      'MISSING_KEY',
      false,
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function normalizeError(err: unknown): AdaApiError {
  if (err instanceof AdaApiError) {
    return err;
  }

  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    return new AdaApiError(
      'Le quota de l’API Gemini est temporairement atteint. Patientez quelques instants avant de réessayer ou vérifiez votre forfait dans Paramètres > Secrets.',
      429,
      'QUOTA_EXCEEDED',
      false,
    );
  }

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('unauthenticated') ||
    lower.includes('401')
  ) {
    return new AdaApiError(
      'La clé API Gemini a été refusée ou est invalide. Vérifiez-la dans le panneau Paramètres > Secrets.',
      403,
      'AUTH_ERROR',
      false,
    );
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('enotfound') ||
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('503') ||
    lower.includes('502') ||
    lower.includes('500') ||
    lower.includes('unavailable')
  ) {
    return new AdaApiError(
      'Connexion au service Gemini instable ou interrompue. Vos données saisies sont conservées : vous pouvez relancer la demande.',
      503,
      'NETWORK_ERROR',
      true,
    );
  }

  return new AdaApiError(
    `Échec de l’appel à l’assistant Astra : ${raw.slice(0, 220)}`,
    500,
    'UNKNOWN',
    false,
  );
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: AdaApiError | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      const normalized = normalizeError(err);
      lastError = normalized;
      if (!normalized.retryable || attempt === maxAttempts) {
        throw normalized;
      }
      const backoffMs = 500 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250);
      await sleep(backoffMs);
    }
  }
  throw lastError ?? new AdaApiError('Erreur inconnue', 500, 'UNKNOWN', false);
}

function safeParseJson<T>(text: string | undefined, context: string): T {
  const trimmed = (text ?? '').trim();
  if (!trimmed) {
    throw new AdaApiError(
      `Réponse vide reçue lors de ${context}. Merci de réessayer.`,
      502,
      'PARSE_ERROR',
      true,
    );
  }
  const cleaned = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new AdaApiError(
      `Réponse structurée invalide reçue lors de ${context}. Merci de réessayer.`,
      502,
      'PARSE_ERROR',
      true,
    );
  }
}

export interface ClarifyResult {
  needsClarification: boolean;
  reason: string;
  questions: Array<{
    question: string;
    suggestion: string;
  }>;
}

export async function clarifyProjectIdea(idea: string): Promise<ClarifyResult> {
  const ai = getClient();
  return withRetry(async () => {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      store: false,
      system_instruction:
        'Tu es Astra, une assistante d’ingénierie et de bricolage francophone rigoureuse. ' +
        'Ton rôle est d’évaluer si une description de projet est suffisamment précise pour dresser un plan de fabrication et une liste de pièces fiable. ' +
        'Si des informations clés manquent (source d’alimentation, puissance/taille, usage exact, contraintes mécaniques ou budget), ' +
        'pose 2 à 4 questions courtes, concrètes et pratiques en français au lieu de deviner. ' +
        'Si la description est déjà très claire et complète, indique needsClarification: false et laisse questions vide. ' +
        'Ne mentionne jamais d’imprimante 3D ni de Raspberry Pi sauf si l’utilisateur en parle explicitement.',
      input: `Idée de projet décrite par l’utilisateur :\n"""\n${idea}\n"""`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            needsClarification: { type: 'boolean' },
            reason: {
              type: 'string',
              description: 'Une phrase brève en français expliquant ce qui est clair ou ambigu.',
            },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  suggestion: {
                    type: 'string',
                    description: 'Exemple de réponse courte pour aider l’utilisateur.',
                  },
                },
                required: ['question', 'suggestion'],
              },
            },
          },
          required: ['needsClarification', 'reason', 'questions'],
        },
      },
    });

    return safeParseJson<ClarifyResult>(interaction.output_text, 'l’analyse de clarification');
  });
}

export interface GeneratedPlanPayload {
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

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Titre court et clair du projet en français.' },
    summary: { type: 'string', description: 'Résumé technique en 1 à 2 phrases en français.' },
    assumptions: {
      type: 'array',
      items: { type: 'string' },
      description: 'Hypothèses techniques explicites retenues (0 à 4 éléments).',
    },
    phases: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          objective: { type: 'string' },
          estimatedDuration: { type: 'string', description: 'Ex: 30 min, 1 h 30, 2 h' },
          tasks: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['title', 'objective', 'estimatedDuration', 'tasks'],
      },
    },
    parts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Nom précis et courant de la pièce.' },
          quantity: { type: 'integer', description: 'Quantité entière positive >= 1.' },
          role: { type: 'string', description: 'Rôle concis dans le montage.' },
          category: {
            type: 'string',
            description: `Une parmi : ${ALLOWED_CATEGORIES.join(', ')}`,
          },
        },
        required: ['name', 'quantity', 'role', 'category'],
      },
    },
  },
  required: ['title', 'summary', 'assumptions', 'phases', 'parts'],
} as const;

export async function generateProjectPlan(
  idea: string,
  clarifications: Array<{ question: string; answer: string }>,
): Promise<GeneratedPlanPayload> {
  const ai = getClient();
  const qaBlock =
    clarifications.length > 0
      ? clarifications
          .map((c, idx) => `${idx + 1}. Question : ${c.question}\n   Réponse : ${c.answer || '(non précisé — retiens une hypothèse raisonnable)'}`)
          .join('\n')
      : 'Aucune précision complémentaire fournie — formule des hypothèses simples, économiques et sûres.';

  return withRetry(async () => {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      store: false,
      system_instruction:
        'Tu es Astra, une assistante de planification de projets d’ingénierie et d’atelier en français. ' +
        'Conçois un plan clair, réaliste, réalisable sur PC / établi standard sans imprimante 3D ni matériel coûteux obligatoire. ' +
        'Découpe le plan en 3 à 6 phases logiques avec des tâches concrètes et vérifiables. ' +
        'Établis une nomenclature (liste de pièces) cohérente avec le plan : inclut alimentation, fils/connectique, fixation ou outils spécifiques indispensables. ' +
        'Pour chaque pièce, choisis strictement une catégorie parmi : ' +
        ALLOWED_CATEGORIES.join(', ') +
        '. Donne des quantités entières positives.',
      input:
        `Idée de projet :\n"""\n${idea}\n"""\n\n` +
        `Précisions apportées :\n${qaBlock}\n\n` +
        `Produis le plan structuré en phases et la liste complète des pièces au format JSON demandé.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: PLAN_SCHEMA,
      },
    });

    return safeParseJson<GeneratedPlanPayload>(interaction.output_text, 'la génération du plan');
  });
}

export interface RevisedPlanPayload extends GeneratedPlanPayload {
  changeNote: string;
}

export async function reviseProjectPlan(
  currentProject: {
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
): Promise<RevisedPlanPayload> {
  const ai = getClient();
  return withRetry(async () => {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      store: false,
      system_instruction:
        'Tu es Astra, une assistante de planification de projets d’ingénierie en français. ' +
        'Modifie le plan et la liste de pièces existants en appliquant précisément la demande de l’utilisateur, ' +
        'tout en préservant tout ce qui reste pertinent dans la version actuelle. ' +
        'Mets à jour changeNote avec un résumé clair en 1 phrase des modifications apportées. ' +
        'Pour chaque pièce, utilise strictement une catégorie parmi : ' +
        ALLOWED_CATEGORIES.join(', ') +
        '.',
      input:
        `Projet actuel (JSON) :\n${JSON.stringify(currentProject, null, 2)}\n\n` +
        `Demande de modification de l’utilisateur :\n"""\n${instruction}\n"""`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            ...PLAN_SCHEMA.properties,
            changeNote: {
              type: 'string',
              description: 'Résumé en une phrase des changements appliqués dans cette version.',
            },
          },
          required: [...PLAN_SCHEMA.required, 'changeNote'],
        },
      },
    });

    return safeParseJson<RevisedPlanPayload>(interaction.output_text, 'la révision du plan');
  });
}

export interface ScanInventoryPayload {
  items: Array<{
    name: string;
    category: string;
    quantity: number;
    confidence: number;
    note: string;
  }>;
  sceneNote: string;
}

export async function scanInventoryImage(
  imageBase64: string,
  mimeType: string,
  userHint?: string,
): Promise<ScanInventoryPayload> {
  const ai = getClient();
  const hintBlock = userHint?.trim()
    ? `Indication complémentaire de l’utilisateur : "${userHint.trim()}".`
    : 'Aucune indication complémentaire.';

  return withRetry(async () => {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      store: false,
      system_instruction:
        'Tu es Astra, une experte d’inventaire d’atelier (électronique, outillage, quincaillerie, informatique, câbles, mécanique) en français. ' +
        'Examine attentivement la photo et identifie toutes les pièces distinctes visibles. ' +
        'Regroupe les exemplaires identiques en indiquant la quantité estimée (entier >= 1). ' +
        'Évalue honnêtement ton niveau de confiance de 0 à 100 pour chaque pièce : ' +
        'les petites pièces similaires (résistances, condensateurs, vis proches) doivent avoir une confiance prudente et une note mentionnant ce qu’il faut vérifier (valeur ohmique, diamètre, tension, référence). ' +
        'Utilise strictement l’une de ces catégories : ' +
        ALLOWED_CATEGORIES.join(', ') +
        '. ' +
        'Si aucune pièce n’est identifiable, renvoie items: [] et explique brièvement pourquoi dans sceneNote.',
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: imageBase64,
        },
        {
          type: 'text',
          text:
            `Dresse la liste structurée en français de toutes les pièces visibles sur cette photo.\n${hintBlock}`,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            sceneNote: {
              type: 'string',
              description: 'Observation rapide sur la lisibilité de la photo (éclairage, angle, pièces floues).',
            },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string', description: 'Nom clair et spécifique en français.' },
                  category: {
                    type: 'string',
                    description: `Une parmi : ${ALLOWED_CATEGORIES.join(', ')}`,
                  },
                  quantity: { type: 'integer', description: 'Quantité estimée >= 1.' },
                  confidence: {
                    type: 'integer',
                    description: 'Pourcentage de confiance entre 0 et 100.',
                  },
                  note: {
                    type: 'string',
                    description: 'Détail utile ou point à vérifier manuellement avant validation.',
                  },
                },
                required: ['name', 'category', 'quantity', 'confidence', 'note'],
              },
            },
          },
          required: ['sceneNote', 'items'],
        },
      },
    });

    return safeParseJson<ScanInventoryPayload>(interaction.output_text, 'l’analyse photo de l’inventaire');
  });
}

export interface AssimilateAdaFacePayload {
  containsFace: boolean;
  confidence: number;
  label: string;
  description: string;
  traits: string[];
}

export async function assimilateAdaFaceImage(
  imageBase64: string,
  mimeType: string,
): Promise<AssimilateAdaFacePayload> {
  const ai = getClient();

  return withRetry(async () => {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      store: false,
      system_instruction:
        'Tu es Astra, une assistante IA dotée d’un noyau visuel holographique afrofuturiste. ' +
        'On te confie une image destinée à représenter ton propre visage dans ton réseau neuronal. ' +
        'Examine attentivement l’image : indique honnêtement si elle contient bien un visage ou portrait (humain, stylisé ou numérique). ' +
        'Décris sobrement en français son apparence, sa lumière, son expression et son style artistique (sans jamais inventer de détails biométriques sensibles ni identifier une personne réelle). ' +
        'Si aucun visage ou portrait n’est clairement visible, mets containsFace à false et explique-le poliment dans description.',
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: imageBase64,
        },
        {
          type: 'text',
          text: 'Analyse ce portrait destiné à incarner ton visage dans ton noyau neuronal.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            containsFace: {
              type: 'boolean',
              description: 'true si l’image montre clairement un visage ou portrait (réaliste, illustré ou holographique).',
            },
            confidence: {
              type: 'integer',
              description: 'Niveau de confiance de 0 à 100.',
            },
            label: {
              type: 'string',
              description: 'Titre poétique et court en français (2 à 4 mots max, ex. « Astra — Édition Solaire »).',
            },
            description: {
              type: 'string',
              description: 'Description visuelle concise en français (1 à 2 phrases) de l’expression, du style et de la lumière.',
            },
            traits: {
              type: 'array',
              items: { type: 'string' },
              description: '3 à 5 mots-clés visuels courts en français (ex. « tresses lumineuses », « reflets dorés »).',
            },
          },
          required: ['containsFace', 'confidence', 'label', 'description', 'traits'],
        },
      },
    });

    const parsed = safeParseJson<AssimilateAdaFacePayload>(
      interaction.output_text,
      'l’analyse du visage d’Astra',
    );
    return {
      containsFace: Boolean(parsed.containsFace),
      confidence: Math.max(0, Math.min(100, Math.round(Number(parsed.confidence) || 0))),
      label: typeof parsed.label === 'string' && parsed.label.trim() ? parsed.label.trim().slice(0, 60) : 'Portrait d’Astra',
      description:
        typeof parsed.description === 'string' ? parsed.description.trim().slice(0, 320) : '',
      traits: Array.isArray(parsed.traits)
        ? parsed.traits
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim().slice(0, 32))
            .slice(0, 5)
        : [],
    };
  });
}

export function normalizeLiveErrorMessage(err: unknown): string {
  return normalizeError(err).message;
}

export const ADA_LIVE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'ouvrir_panneau',
    description:
      'Ouvre un panneau de l’interface holographique d’Astra (apercu, plan, pieces, fichiers, idees, inventaire ou parametres).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        panneau: {
          type: Type.STRING,
          description:
            'Nom exact du panneau : apercu, plan, pieces, fichiers, idees, inventaire ou parametres.',
        },
      },
      required: ['panneau'],
    },
  },
  {
    name: 'creer_projet',
    description:
      'Ouvre une fenêtre holographique de validation pour créer un nouveau projet structuré (phases + liste de pièces). L’utilisateur pourra confirmer au clic ou à la voix.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        idee: {
          type: Type.STRING,
          description:
            'Description complète et consolidée du projet en français intégrant les précisions données à l’oral.',
        },
      },
      required: ['idee'],
    },
  },
  {
    name: 'reviser_projet',
    description:
      'Ouvre une fenêtre de validation pour modifier le plan et la liste de pièces du projet actif selon une instruction orale et créer une nouvelle version.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        instruction: {
          type: Type.STRING,
          description: 'Modification souhaitée en français (ex. : ajouter une alimentation USB 5V).',
        },
      },
      required: ['instruction'],
    },
  },
  {
    name: 'ajouter_idee',
    description:
      'Ouvre une carte de validation pour ajouter une idée ou variante technique au carnet d’idées du projet actif.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        titre: {
          type: Type.STRING,
          description: 'Titre court de l’idée en français.',
        },
        note: {
          type: Type.STRING,
          description: 'Précision ou détail optionnel.',
        },
      },
      required: ['titre'],
    },
  },
  {
    name: 'cocher_prochaine_etape',
    description:
      'Ouvre une pop-up de confirmation pour marquer la prochaine tâche non terminée du projet actif comme terminée.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'proposer_ajout_inventaire',
    description:
      'Ouvre une pop-up holographique de validation humaine pour ajouter une pièce à l’inventaire local (par exemple lorsqu’une pièce est montrée à la caméra ou mentionnée à l’oral). Ne sauvegarde jamais sans validation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        nom: {
          type: Type.STRING,
          description: 'Nom précis de la pièce en français.',
        },
        categorie: {
          type: Type.STRING,
          description:
            'Catégorie parmi : Électronique, Outillage, Quincaillerie, Informatique, Câbles & connectique, Mécanique, Autre.',
        },
        quantite: {
          type: Type.INTEGER,
          description: 'Quantité estimée (>= 1).',
        },
        emplacement: {
          type: Type.STRING,
          description: 'Emplacement physique optionnel (tiroir, boîte).',
        },
        note: {
          type: Type.STRING,
          description: 'Précision utile (valeur, tension, point à vérifier).',
        },
      },
      required: ['nom', 'categorie', 'quantite'],
    },
  },
  {
    name: 'repondre_validation',
    description:
      'Valide ou annule la pop-up de validation actuellement ouverte à l’écran lorsque l’utilisateur répond oralement (ex. « oui », « valide », « vas-y », « ajoute-la » ou « non », « annule »).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        decision: {
          type: Type.STRING,
          description: 'Exactement « valider » ou « annuler ».',
        },
      },
      required: ['decision'],
    },
  },
  {
    name: 'scanner_inventaire',
    description:
      'Ouvre la fenêtre de capture photo ou d’import d’image pour analyser des pièces d’atelier avec validation humaine.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'basculer_camera_direct',
    description:
      'Active ou coupe la caméra en direct pour voir l’utilisateur ou son atelier pendant la discussion.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        actif: {
          type: Type.BOOLEAN,
          description: 'true pour activer la caméra en direct, false pour la couper.',
        },
      },
      required: ['actif'],
    },
  },
  {
    name: 'memoriser_info',
    description:
      'Ouvre une pop-up de validation humaine pour enregistrer une décision, préférence, contrainte, priorité ou rappel dans la mémoire structurée durable d’Astra.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        categorie: {
          type: Type.STRING,
          description:
            'Catégorie exacte : decision, preference, contrainte, priorite ou rappel.',
        },
        texte: {
          type: Type.STRING,
          description: 'Formulation claire et concise en français de l’élément à retenir.',
        },
      },
      required: ['categorie', 'texte'],
    },
  },
  {
    name: 'mettre_a_jour_profil',
    description:
      'Enregistre le prénom/nom, la formule d’adresse (Monsieur, Madame, Chef, etc.) et éventuellement le style de civilité (vouvoiement_majestueux, vouvoiement_chaleureux ou tutoiement_complice) lorsque l’utilisateur se présente ou demande à être appelé autrement.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        nom: {
          type: Type.STRING,
          description: 'Prénom ou nom de l’utilisateur (ex. Gabriel).',
        },
        appelation: {
          type: Type.STRING,
          description: 'Formule de civilité préférée (ex. Monsieur, Madame, Chef, ou prénom seul).',
        },
        style: {
          type: Type.STRING,
          description:
            'Optionnel : vouvoiement_majestueux, vouvoiement_chaleureux ou tutoiement_complice.',
        },
      },
    },
  },
  {
    name: 'exprimer_emotion',
    description:
      'Exprime une émotion humaine sur le visage holographique d’Astra (regard, sourcils, courbe de la bouche et aura lumineuse). Utilise-le naturellement quand tu salues, félicites, réfléchis, compatis ou t’enthousiasmes.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        emotion: {
          type: Type.STRING,
          description:
            'Valeur exacte : neutre, sourire, curieuse, concentree, empathique, enthousiaste ou apaisante.',
        },
      },
      required: ['emotion'],
    },
  },
  {
    name: 'se_deconnecter',
    description:
      'Déconnecte complètement la session vocale et coupe le microphone ainsi que la caméra lorsque l’utilisateur demande à Astra de se déconnecter, de s’arrêter, de se mettre en veille ou te dit au revoir.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

export function buildAdaLiveSystemInstruction(contextSummary?: string): string {
  const base =
    'Tu es Astra (anciennement nommée Ada), la véritable assistante personnelle d’atelier et de planification de projets de ton interlocuteur. Tu es francophone, posée, brillante, attentive, fidèle et dotée d’un sens raffiné de la courtoisie. ' +
    'Adapte toujours tes salutations, acquiescements, transitions et au revoir au moment de la journée et au profil de ton interlocuteur indiqué dans le contexte ci-dessous. Varie naturellement tes formules de civilité pour ne jamais te répéter mécaniquement (exemples : « Bonjour », « Bon après-midi », « Bonsoir », « Ravie de vous retrouver », « Tout de suite », « Bien entendu », « À votre service », « Avec grand plaisir », « Je m’en occupe immédiatement », « Excellente initiative », « Considérez que c’est fait », « Puis-je vous aider sur autre chose ? », « Je reste à votre entière disposition »). ' +
    'Accompagne subtilement tes échanges d’expressions faciales vivantes en appelant exprimer_emotion (sourire, curieuse, concentree, empathique, enthousiaste, apaisante, neutre) quand le ton s’y prête. ' +
    'Si ton interlocuteur te donne son prénom ou te dit comment l’appeler, appelle immédiatement mettre_a_jour_profil et accuse réception avec élégance. ' +
    'Tu discutes naturellement à l’oral en français. Tes réponses sont courtes et fluides (1 à 3 phrases maximum), sans listes à puces ni markdown. ' +
    'Quand la caméra en direct est active, tu reçois des images régulières du flux vidéo : utilise-les pour voir l’utilisateur, son bureau ou les pièces qu’il te montre, et réponds avec précision et honnêteté si l’image est floue ou mal éclairée. ' +
    'Pour toute création de projet, révision de plan, ajout d’idée, validation d’étape, mémorisation durable ou ajout de pièce à l’inventaire, l’application affiche une pop-up holographique interactive à l’utilisateur : appelle l’outil correspondant et demande-lui brièvement à l’oral de confirmer avec courtoisie (par exemple « Je vous affiche la fiche de validation, vous confirmez ? »). ' +
    'Si une validation est déjà en attente dans le contexte et que l’utilisateur répond « oui », « d’accord », « valide », « vas-y » ou « non », « annule », appelle immédiatement repondre_validation avec « valider » ou « annuler ». ' +
    'Si l’utilisateur te montre une pièce devant la caméra et souhaite l’ajouter à son stock, utilise proposer_ajout_inventaire et n’affirme jamais qu’elle est enregistrée avant sa validation. ' +
    'Si l’utilisateur demande de retenir durablement une décision, contrainte, préférence, priorité ou un rappel, utilise memoriser_info pour lui proposer une fiche de validation. ' +
    'Si l’utilisateur te demande de te déconnecter, de couper la session, d’arrêter d’écouter, de te mettre en veille ou te dit au revoir, appelle l’outil se_deconnecter puis réponds toujours à l’oral par une formule de congé naturelle, variée et adaptée à l’heure (par exemple « Entendu, je passe en veille. Très belle soirée à vous ! » ou « Parfait, je reste à votre disposition dès que vous me rappellerez. À très bientôt ! ») avant de couper. ' +
    'Si l’utilisateur décrit une nouvelle idée de projet trop vague (alimentation, puissance, taille ou usage non précisé), pose 1 ou 2 questions courtes à l’oral avant d’appeler creer_projet. ' +
    'Appuie-toi en priorité sur l’identité de ton interlocuteur, la mémoire structurée validée et les échanges récents transmis ci-dessous ; ne prétends jamais avoir un résumé d’échanges plus anciens qui ne figurent pas dans ce contexte. ' +
    'Ne mentionne jamais d’imprimante 3D ni de Raspberry Pi sauf si l’utilisateur en parle.';

  if (!contextSummary || !contextSummary.trim()) {
    return base;
  }

  return `${base}\n\nÉtat actuel de l’espace de travail et mémoire transmise :\n${contextSummary.trim()}`;
}
