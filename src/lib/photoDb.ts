const DB_NAME = 'ada_atelier_photos';
const DB_VERSION = 1;
const STORE_NAME = 'photos';

function openPhotoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponible dans ce navigateur.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Erreur d’ouverture IndexedDB'));
  });
}

export async function savePhoto(photoId: string, dataUrl: string): Promise<void> {
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(dataUrl, photoId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Impossible d’enregistrer la photo.'));
    });
    db.close();
  } catch (err) {
    console.warn('savePhoto warning:', err);
  }
}

export async function getPhoto(photoId: string): Promise<string | null> {
  try {
    const db = await openPhotoDb();
    const result = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(photoId);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deletePhoto(photoId: string): Promise<void> {
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(photoId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors
  }
}

export async function getPhotoStats(): Promise<{ count: number; estimatedBytes: number }> {
  try {
    const db = await openPhotoDb();
    const result = await new Promise<{ count: number; estimatedBytes: number }>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? req.result : [];
        const bytes = items.reduce(
          (sum, val) => sum + (typeof val === 'string' ? val.length : 0),
          0,
        );
        resolve({ count: items.length, estimatedBytes: bytes });
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return { count: 0, estimatedBytes: 0 };
  }
}

export async function clearAllPhotos(): Promise<void> {
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function getAllPhotosMap(): Promise<Record<string, string>> {
  const db = await openPhotoDb();
  try {
    const result = await new Promise<Record<string, string>>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const map: Record<string, string> = {};
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
            map[cursor.key] = cursor.value;
          }
          cursor.continue();
        } else {
          resolve(map);
        }
      };
      req.onerror = () => reject(req.error ?? new Error('Erreur de lecture des photos locales.'));
    });
    return result;
  } finally {
    db.close();
  }
}

export async function replaceAllPhotos(photos: Record<string, string>): Promise<void> {
  const db = await openPhotoDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const [id, dataUrl] of Object.entries(photos)) {
        if (id && typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
          store.put(dataUrl, id);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Erreur de restauration des photos.'));
      tx.onabort = () => reject(tx.error ?? new Error('Restauration des photos interrompue.'));
    });
  } finally {
    db.close();
  }
}

/**
 * Redimensionne et compresse une image côté client (max 1280px, JPEG 0.82)
 * afin d'économiser la bande passante, les quotas API et le stockage local.
 */
export function compressImageToDataUrl(
  source: File | Blob | HTMLCanvasElement,
  maxDimension = 1280,
  quality = 0.82,
): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const renderCanvas = (canvas: HTMLCanvasElement) => {
      try {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({ dataUrl, mimeType: 'image/jpeg' });
      } catch (err) {
        reject(err);
      }
    };

    if (source instanceof HTMLCanvasElement) {
      const ratio = Math.min(1, maxDimension / Math.max(source.width, source.height));
      if (ratio >= 1) {
        renderCanvas(source);
        return;
      }
      const scaled = document.createElement('canvas');
      scaled.width = Math.round(source.width * ratio);
      scaled.height = Math.round(source.height * ratio);
      const ctx = scaled.getContext('2d');
      if (!ctx) {
        reject(new Error('Contexte graphique indisponible.'));
        return;
      }
      ctx.drawImage(source, 0, 0, scaled.width, scaled.height);
      renderCanvas(scaled);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format d’image non pris en charge.'));
      img.onload = () => {
        const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * ratio));
        canvas.height = Math.max(1, Math.round(img.height * ratio));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Contexte graphique indisponible.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        renderCanvas(canvas);
      };
      img.src = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.readAsDataURL(source);
  });
}
