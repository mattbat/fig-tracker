import { afterEach, describe, expect, it, vi } from 'vitest';
import { compressImageFile, estimatePhotoBytes, formatByteSize } from './photos';

describe('local photo helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('estimates bytes and formats human-readable sizes', () => {
    expect(estimatePhotoBytes([{ dataUrl: '12345' }, { dataUrl: '67890' }])).toBe(10);
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(24 * 1024)).toBe('24 KB');
    expect(formatByteSize(1.5 * 1024 * 1024)).toBe('1.5 MB');
  });

  it('rejects non-image files and oversized files', async () => {
    const txt = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    await expect(compressImageFile(txt)).rejects.toThrow(/photo image file/i);

    const big = new File(['x'], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(big, 'size', { value: 25 * 1024 * 1024 });
    await expect(compressImageFile(big)).rejects.toThrow(/too large/i);
  });

  it('compresses an image file onto a resized canvas', async () => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,SMALL');

    const OrigImage = globalThis.Image;
    class FakeImage {
      naturalWidth = 1920;
      naturalHeight = 1080;
      width = 1920;
      height = 1080;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    globalThis.Image = FakeImage as unknown as typeof Image;

    try {
      const imgFile = new File(['a'.repeat(400)], 'fig.png', { type: 'image/png' });
      const dataUrl = await compressImageFile(imgFile);
      expect(dataUrl).toBe('data:image/jpeg;base64,SMALL');
      expect(drawImage).toHaveBeenCalledWith(expect.any(FakeImage), 0, 0, 960, 540);
    } finally {
      globalThis.Image = OrigImage;
    }
  });
});
