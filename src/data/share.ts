/**
 * Hands a file to the user: iOS/mobile share sheet when supported, otherwise a
 * clean browser download (modeled on next5's src/data/share.ts).
 */
export type ShareOutcome = 'shared' | 'downloaded' | 'cancelled';

export async function shareFile(
  name: string,
  content: string | Blob,
  type = 'application/json',
  shareTitle = name,
): Promise<ShareOutcome> {
  const file = new File([content], name, { type });
  if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: shareTitle });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

export async function shareCsv(name: string, csv: string): Promise<string> {
  const outcome = await shareFile(name, csv, 'text/csv');
  if (outcome === 'cancelled') return 'Export cancelled.';
  return outcome === 'shared' ? 'CSV exported.' : 'CSV file downloaded.';
}
