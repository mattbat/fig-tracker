// Beta builds for preview deployments (REL5). Cloudflare Pages builds
// every pushed branch with CF_PAGES=1; `BETA=1` does the same locally.
import { readdirSync, readFileSync } from 'node:fs';
import { groupNotes, parseNote } from './release-lib.mjs';

export function isBetaBuild(env) {
  return env.CF_PAGES === '1' || env.BETA === '1';
}

export function readPendingNotes(dir = 'changes') {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md') && f !== 'README.md')
    .sort()
    .map((f) => parseNote(readFileSync(`${dir}/${f}`, 'utf8'), `${dir}/${f}`));
}

export function betaInfo(env, notes = []) {
  if (!isBetaBuild(env)) return null;
  return { branch: env.CF_PAGES_BRANCH || 'local', next: groupNotes(notes) };
}
