import type { OrchardPhoto } from '../engine/types';

const MAX_DIMENSION = 960;
const JPEG_QUALITY = 0.78;
const MAX_RAW_FILE_BYTES = 20 * 1024 * 1024; // 20 MB safety guard

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read photo file.'));
    };
    reader.onerror = () => reject(new Error('Could not read photo file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

/**
 * Compresses an uploaded image File into a lightweight JPEG data URL
 * (max 960px on the longest edge) suitable for offline IndexedDB storage.
 */
export async function compressImageFile(file: File): Promise<string> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('Choose a photo image file (JPEG, PNG, HEIC, or WebP).');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Photo file is too large (over 20 MB).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);

  // In headless/test environments where canvas 2D may be unavailable, fall back gracefully.
  if (typeof document === 'undefined') return rawDataUrl;
  try {
    const img = await loadImageElement(rawDataUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return rawDataUrl;

    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    const outW = Math.max(1, Math.round(width * scale));
    const outH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;

    ctx.drawImage(img, 0, 0, outW, outH);
    const compressed = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    // Keep whichever is smaller (e.g., tiny PNGs or test stubs)
    if (compressed.startsWith('data:image/') && compressed.length < rawDataUrl.length) {
      return compressed;
    }
    return compressed.startsWith('data:image/') ? compressed : rawDataUrl;
  } catch {
    return rawDataUrl;
  }
}

/** Estimates total storage size in bytes for a list of local photos. */
export function estimatePhotoBytes(photos: readonly Pick<OrchardPhoto, 'dataUrl'>[]): number {
  let bytes = 0;
  for (const p of photos) {
    bytes += p.dataUrl.length;
  }
  return bytes;
}

/** Formats a byte size cleanly for UI display, e.g. "148 KB" or "1.4 MB". */
export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
