import changelog from '../changelog.json';

export interface Release {
  version: string;
  date: string;
  new?: string[];
  improved?: string[];
  fixed?: string[];
}

export const RELEASES: Release[] = changelog;
export const SEEN_KEY = 'fig-tracker.seenVersion';

export function seenVersion(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return __APP_VERSION__;
  }
}

export function markVersionSeen(version = __APP_VERSION__): void {
  try {
    localStorage.setItem(SEEN_KEY, version);
  } catch {
    // Private browsing
  }
}

export function releaseToShow(hasData: boolean, current = __APP_VERSION__): Release | null {
  const seen = seenVersion();
  if (seen === current) return null;
  if (seen === null && !hasData) {
    markVersionSeen(current);
    return null;
  }
  return RELEASES.find((r) => r.version === current) ?? null;
}
