export interface Note {
  type: 'new' | 'improved' | 'fixed';
  text: string;
}

export interface BetaInfo {
  branch: string;
  next: { new?: string[]; improved?: string[]; fixed?: string[] };
}

export function isBetaBuild(env: Record<string, string | undefined>): boolean;
export function readPendingNotes(dir?: string): Note[];
export function betaInfo(env: Record<string, string | undefined>, notes?: Note[]): BetaInfo | null;
