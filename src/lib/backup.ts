import JSZip from 'jszip';
import type {
  AdaWorkspaceData,
  AudioProcessingSettings,
  ConversationMessage,
  MemoryNote,
  UserProfile,
} from '../types/ada';
import { getAllPhotosMap, replaceAllPhotos } from './photoDb';
import {
  loadAudioSettings,
  loadHudOffsets,
  loadPreferredCameraId,
  loadPreferredMicId,
  loadUserProfile,
  saveAudioSettings,
  saveHudOffsets,
  savePreferredCameraId,
  savePreferredMicId,
  saveUserProfile,
  validateImportedWorkspace,
  type HudNodeOffsets,
} from './storage';

export interface BackupManifest {
  format: 'ada-backup';
  formatVersion: 2;
  exportedAt: string;
  counts: {
    projects: number;
    inventory: number;
    photos: number;
    conversation: number;
    memory: number;
  };
  checksums: Record<string, string>;
}

export interface BackupPreferences {
  hudOffsets: HudNodeOffsets;
  preferredCameraId: string;
  preferredMicId: string;
  audioSettings: AudioProcessingSettings;
  userProfile?: UserProfile;
}

export interface BackupPhotoEntry {
  path: string;
  mimeType: string;
  sha256: string;
}

export interface BackupRestoreResult {
  format: 'zip' | 'json-legacy';
  workspace: AdaWorkspaceData;
  conversation: ConversationMessage[];
  memory: MemoryNote[];
  preferences?: Partial<BackupPreferences>;
  restoredPhotosCount: number;
  missingPhotoIds: string[];
  verifiedChecksums: number;
  failedChecksums: string[];
  exportedAt?: string;
}

async function sha256Hex(data: Uint8Array | string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return '';
  }
  const bytes =
    typeof data === 'string'
      ? new TextEncoder().encode(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function dataUrlToBinary(dataUrl: string): { bytes: Uint8Array; mimeType: string; ext: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const base64 = match[2];
  try {
    const binStr = window.atob(base64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i += 1) {
      bytes[i] = binStr.charCodeAt(i);
    }
    const ext =
      mimeType === 'image/png'
        ? 'png'
        : mimeType === 'image/webp'
          ? 'webp'
          : mimeType === 'image/gif'
            ? 'gif'
            : 'jpg';
    return { bytes, mimeType, ext };
  } catch {
    return null;
  }
}

function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return `data:${mimeType};base64,${window.btoa(binary)}`;
}

function sanitizePhotoFilename(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'photo';
}

export async function buildBackupZipBlob(params: {
  workspace: AdaWorkspaceData;
  conversation: ConversationMessage[];
  memory: MemoryNote[];
}): Promise<{ blob: Blob; filename: string; manifest: BackupManifest }> {
  const zip = new JSZip();
  const exportedAt = new Date().toISOString();
  const checksums: Record<string, string> = {};

  const workspacePayload = JSON.stringify(
    { ...params.workspace, exportedAt },
    null,
    2,
  );
  zip.file('workspace.json', workspacePayload);
  checksums['workspace.json'] = await sha256Hex(workspacePayload);

  const conversationPayload = JSON.stringify(params.conversation, null, 2);
  zip.file('conversation.json', conversationPayload);
  checksums['conversation.json'] = await sha256Hex(conversationPayload);

  const memoryPayload = JSON.stringify(params.memory, null, 2);
  zip.file('memory.json', memoryPayload);
  checksums['memory.json'] = await sha256Hex(memoryPayload);

  const preferencesPayload = JSON.stringify(
    {
      hudOffsets: loadHudOffsets(),
      preferredCameraId: loadPreferredCameraId(),
      preferredMicId: loadPreferredMicId(),
      audioSettings: loadAudioSettings(),
      userProfile: loadUserProfile(),
    } satisfies BackupPreferences,
    null,
    2,
  );
  zip.file('preferences.json', preferencesPayload);
  checksums['preferences.json'] = await sha256Hex(preferencesPayload);

  const photosMap = await getAllPhotosMap().catch(() => ({} as Record<string, string>));
  const photosIndex: Record<string, BackupPhotoEntry> = {};
  let photoCount = 0;

  for (const [photoId, dataUrl] of Object.entries(photosMap)) {
    const parsed = dataUrlToBinary(dataUrl);
    if (!parsed) continue;
    const entryPath = `photos/${sanitizePhotoFilename(photoId)}.${parsed.ext}`;
    const hash = await sha256Hex(parsed.bytes);
    zip.file(entryPath, parsed.bytes);
    photosIndex[photoId] = {
      path: entryPath,
      mimeType: parsed.mimeType,
      sha256: hash,
    };
    checksums[entryPath] = hash;
    photoCount += 1;
  }

  const photosIndexPayload = JSON.stringify(photosIndex, null, 2);
  zip.file('photos-index.json', photosIndexPayload);
  checksums['photos-index.json'] = await sha256Hex(photosIndexPayload);

  const manifest: BackupManifest = {
    format: 'ada-backup',
    formatVersion: 2,
    exportedAt,
    counts: {
      projects: params.workspace.projects.length,
      inventory: params.workspace.inventory.length,
      photos: photoCount,
      conversation: params.conversation.length,
      memory: params.memory.length,
    },
    checksums,
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const filename = `ada-sauvegarde-${exportedAt.slice(0, 10)}.zip`;
  return { blob, filename, manifest };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function findMissingPhotoIds(workspace: AdaWorkspaceData, availableIds: Set<string>): string[] {
  const missing: string[] = [];
  for (const item of workspace.inventory) {
    if (item.photoId && !availableIds.has(item.photoId)) {
      missing.push(item.photoId);
    }
  }
  return Array.from(new Set(missing));
}

export async function restoreBackupFile(file: File): Promise<BackupRestoreResult> {
  const isZip =
    file.name.toLowerCase().endsWith('.zip') ||
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed';

  if (!isZip) {
    // Compatibilité ascendante avec les anciens exports JSON simples.
    const text = await file.text();
    const raw = JSON.parse(text) as unknown;
    const workspace = validateImportedWorkspace(raw);
    const existingPhotos = await getAllPhotosMap().catch(() => ({} as Record<string, string>));
    const missingPhotoIds = findMissingPhotoIds(workspace, new Set(Object.keys(existingPhotos)));
    return {
      format: 'json-legacy',
      workspace,
      conversation: [],
      memory: [],
      restoredPhotosCount: 0,
      missingPhotoIds,
      verifiedChecksums: 0,
      failedChecksums: [],
      exportedAt:
        typeof raw === 'object' && raw !== null && typeof (raw as { exportedAt?: unknown }).exportedAt === 'string'
          ? (raw as { exportedAt: string }).exportedAt
          : undefined,
    };
  }

  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile) {
    throw new Error('Archive ZIP invalide : fichier manifest.json manquant.');
  }

  const manifestRaw = JSON.parse(await manifestFile.async('string')) as Partial<BackupManifest>;
  if (manifestRaw.format !== 'ada-backup' || manifestRaw.formatVersion !== 2) {
    throw new Error('Format d’archive Astra non reconnu ou version incompatible.');
  }

  const checksums = manifestRaw.checksums && typeof manifestRaw.checksums === 'object'
    ? manifestRaw.checksums
    : {};
  let verifiedChecksums = 0;
  const failedChecksums: string[] = [];

  const verifyEntry = async (entryPath: string, content: string | Uint8Array) => {
    const expected = checksums[entryPath];
    if (!expected) return;
    const actual = await sha256Hex(content);
    if (!actual) return;
    if (actual === expected) {
      verifiedChecksums += 1;
    } else {
      failedChecksums.push(entryPath);
    }
  };

  const wsFile = zip.file('workspace.json');
  if (!wsFile) {
    throw new Error('Archive ZIP incomplète : workspace.json manquant.');
  }
  const wsText = await wsFile.async('string');
  await verifyEntry('workspace.json', wsText);
  const workspace = validateImportedWorkspace(JSON.parse(wsText));

  let conversation: ConversationMessage[] = [];
  const convFile = zip.file('conversation.json');
  if (convFile) {
    const convText = await convFile.async('string');
    await verifyEntry('conversation.json', convText);
    const parsedConv = JSON.parse(convText) as unknown;
    if (Array.isArray(parsedConv)) {
      conversation = parsedConv.filter(
        (m): m is ConversationMessage =>
          typeof m === 'object' &&
          m !== null &&
          ((m as ConversationMessage).role === 'user' || (m as ConversationMessage).role === 'ada') &&
          typeof (m as ConversationMessage).text === 'string' &&
          typeof (m as ConversationMessage).timestamp === 'string',
      );
    }
  }

  let memory: MemoryNote[] = [];
  const memFile = zip.file('memory.json');
  if (memFile) {
    const memText = await memFile.async('string');
    await verifyEntry('memory.json', memText);
    const parsedMem = JSON.parse(memText) as unknown;
    if (Array.isArray(parsedMem)) {
      memory = parsedMem.filter(
        (m): m is MemoryNote =>
          typeof m === 'object' &&
          m !== null &&
          typeof (m as MemoryNote).id === 'string' &&
          typeof (m as MemoryNote).text === 'string' &&
          typeof (m as MemoryNote).category === 'string',
      );
    }
  }

  let preferences: Partial<BackupPreferences> | undefined;
  const prefFile = zip.file('preferences.json');
  if (prefFile) {
    const prefText = await prefFile.async('string');
    await verifyEntry('preferences.json', prefText);
    preferences = JSON.parse(prefText) as Partial<BackupPreferences>;
  }

  // Lecture et vérification de toutes les photos avant écriture transactionnelle.
  const photosToRestore: Record<string, string> = {};
  const indexFile = zip.file('photos-index.json');
  if (indexFile) {
    const indexText = await indexFile.async('string');
    await verifyEntry('photos-index.json', indexText);
    const indexObj = JSON.parse(indexText) as Record<string, BackupPhotoEntry>;
    for (const [photoId, entry] of Object.entries(indexObj)) {
      if (!entry?.path || !entry.path.startsWith('photos/')) continue;
      const photoEntry = zip.file(entry.path);
      if (!photoEntry) continue;
      const bytes = await photoEntry.async('uint8array');
      await verifyEntry(entry.path, bytes);
      const safeMime = /^image\/(jpeg|png|webp|gif)$/.test(entry.mimeType)
        ? entry.mimeType
        : 'image/jpeg';
      photosToRestore[photoId] = bytesToDataUrl(bytes, safeMime);
    }
  }

  if (failedChecksums.length > 0) {
    throw new Error(
      `Intégrité de l’archive compromise (${failedChecksums.length} fichier(s) modifié(s) ou corrompu(s) : ${failedChecksums.slice(0, 3).join(', ')}). Restauration annulée.`,
    );
  }

  // Snapshot avant remplacement pour permettre un rollback en cas d'erreur IndexedDB.
  const previousPhotos = await getAllPhotosMap().catch(() => ({} as Record<string, string>));
  try {
    await replaceAllPhotos(photosToRestore);
  } catch (err) {
    await replaceAllPhotos(previousPhotos).catch(() => {});
    throw err instanceof Error
      ? err
      : new Error('Impossible de restaurer les photos dans IndexedDB.');
  }

  if (preferences) {
    if (preferences.hudOffsets && typeof preferences.hudOffsets === 'object') {
      saveHudOffsets(preferences.hudOffsets);
    }
    if (typeof preferences.preferredCameraId === 'string') {
      savePreferredCameraId(preferences.preferredCameraId);
    }
    if (typeof preferences.preferredMicId === 'string') {
      savePreferredMicId(preferences.preferredMicId);
    }
    if (preferences.audioSettings && typeof preferences.audioSettings === 'object') {
      saveAudioSettings(preferences.audioSettings);
    }
    if (preferences.userProfile && typeof preferences.userProfile === 'object') {
      saveUserProfile(preferences.userProfile);
    }
  }

  const missingPhotoIds = findMissingPhotoIds(workspace, new Set(Object.keys(photosToRestore)));

  return {
    format: 'zip',
    workspace,
    conversation,
    memory,
    preferences,
    restoredPhotosCount: Object.keys(photosToRestore).length,
    missingPhotoIds,
    verifiedChecksums,
    failedChecksums,
    exportedAt: manifestRaw.exportedAt,
  };
}
