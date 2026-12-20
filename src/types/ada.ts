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
  code?:
    | 'MISSING_KEY'
    | 'QUOTA_EXCEEDED'
    | 'AUTH_ERROR'
    | 'UNAUTHORIZED'
    | 'FORBIDDEN'
    | 'RATE_LIMITED'
    | 'NETWORK_ERROR'
    | 'INVALID_INPUT'
    | 'PARSE_ERROR'
    | 'UNKNOWN';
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

export type MemoryCategory = 'decision' | 'preference' | 'contrainte' | 'priorite' | 'rappel';

export interface MemoryNote {
  id: string;
  category: MemoryCategory;
  text: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AudioProcessingSettings {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
}

export type CivilityStyle =
  | 'vouvoiement_majestueux'
  | 'vouvoiement_chaleureux'
  | 'tutoiement_complice';

export interface UserProfile {
  displayName: string;
  salutation: string;
  civilityStyle: CivilityStyle;
}

export interface AdaFacePalette {
  /** Couleur dominante en triplet RGB "r, g, b" */
  primary: string;
  /** Couleur secondaire en triplet RGB "r, g, b" */
  secondary: string;
  /** Accent chaud / or royal en triplet RGB "r, g, b" */
  gold: string;
}

export interface AdaFaceCrop {
  /** Rectangle normalisé (0..1) centré sur le visage/la coiffure */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AdaFaceReference {
  id: string;
  label: string;
  /** Clé stockée dans IndexedDB (ou 'builtin' pour le visage holographique d'origine) */
  photoId: string;
  addedAt: string;
  palette: AdaFacePalette;
  description?: string;
  traits?: string[];
  confidence?: number;
  crop?: AdaFaceCrop;
}

export interface AdaIdentitySettings {
  showFaceInCore: boolean;
  /** Intensité de fusion du visage dans la lentille optique (0.25 à 0.95) */
  blendOpacity: number;
  assimilateColors: boolean;
  activeFaceId: string;
  references: AdaFaceReference[];
}

export type AdaEmotion =
  | 'neutre'
  | 'sourire'
  | 'curieuse'
  | 'concentree'
  | 'empathique'
  | 'enthousiaste'
  | 'apaisante';


