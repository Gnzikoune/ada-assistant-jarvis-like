export type WorkspaceView = 'assistant' | 'projets' | 'inventaire' | 'comparaison' | 'sauvegarde';

export const DEFAULT_CATEGORIES = [
  'Électronique',
  'Outillage',
  'Quincaillerie',
  'Informatique',
  'Câbles & connectique',
  'Mécanique',
  'Autre',
] as const;

export type DefaultCategory = (typeof DEFAULT_CATEGORIES)[number];

export type ProjectStatus = 'brouillon' | 'en_cours' | 'termine';

export interface ClarificationQuestion {
  id: string;
  question: string;
  suggestion: string;
  answer: string;
}

export interface ProjectTask {
  id: string;
  text: string;
  done: boolean;
}

export interface ProjectPhase {
  id: string;
  order: number;
  title: string;
  objective: string;
  estimatedDuration: string;
  tasks: ProjectTask[];
}

export interface ProjectPart {
  id: string;
  name: string;
  quantity: number;
  role: string;
  category: string;
  /** Lien manuel optionnel vers un article précis de l'inventaire */
  linkedInventoryId?: string | null;
}

export interface ProjectVersionSnapshot {
  version: number;
  createdAt: string;
  note: string;
  source: 'ia' | 'manuel' | 'restauration';
  summary: string;
  assumptions: string[];
  phases: ProjectPhase[];
  parts: ProjectPart[];
}

export interface ProjectIdea {
  id: string;
  title: string;
  note?: string;
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  title: string;
  description: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
  clarifications: ClarificationQuestion[];
  currentVersion: number;
  summary: string;
  assumptions: string[];
  phases: ProjectPhase[];
  parts: ProjectPart[];
  versions: ProjectVersionSnapshot[];
  ideas?: ProjectIdea[];
}

export interface InventoryItem {
  id: string;
  name: string;
  category: string;
  quantity: number;
  location?: string;
  notes?: string;
  /** Niveau de confiance 0-100 lorsqu'ajouté depuis une analyse photo */
  confidence?: number;
  /** Identifiant de la miniature photo stockée dans IndexedDB */
  photoId?: string;
  photoLabel?: string;
  addedAt: string;
  updatedAt: string;
}

export interface ScannedPartCandidate {
  id: string;
  name: string;
  category: string;
  quantity: number;
  confidence: number;
  location: string;
  note: string;
  selected: boolean;
}

export interface ShoppingListEntryState {
  checked: boolean;
  addedToStock: boolean;
}

export interface AdaWorkspaceData {
  schemaVersion: number;
  exportedAt?: string;
  projects: ProjectRecord[];
  inventory: InventoryItem[];
  /** Clé: `${projectId}::${partId}` */
  shoppingState: Record<string, ShoppingListEntryState>;
  customCategories: string[];
}

export interface ProjectDraft {
  idea: string;
  clarifications: ClarificationQuestion[];
  step: 'idea' | 'clarify';
  updatedAt: string;
}

export interface ApiErrorPayload {
  error: string;
  code?: 'MISSING_KEY' | 'QUOTA_EXCEEDED' | 'AUTH_ERROR' | 'NETWORK_ERROR' | 'INVALID_INPUT' | 'PARSE_ERROR' | 'UNKNOWN';
  retryable?: boolean;
}

export type StockMatchStatus = 'available' | 'insufficient' | 'missing';

export interface ComparisonRow {
  part: ProjectPart;
  matchedItem: InventoryItem | null;
  matchType: 'manual' | 'auto' | 'none';
  availableQty: number;
  requiredQty: number;
  missingQty: number;
  status: StockMatchStatus;
  shoppingKey: string;
  shoppingChecked: boolean;
  addedToStock: boolean;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'ada';
  text: string;
  timestamp: string;
}

