// Pure helpers for releases and the changelog (REL1–REL4).
export const NOTE_TYPES = ['new', 'improved', 'fixed'];
export const TYPE_HEADINGS = { new: 'New', improved: 'Improved', fixed: 'Fixed' };
export const BUMPS = ['patch', 'minor', 'major'];

export function parseNote(source, file = 'note') {
  const match = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n([\s\S]*)$/.exec(source.trim() + '\n');
  if (!match) throw new Error(`${file}: start with a --- block holding "type: new", "type: improved" or "type: fixed".`);
  const type = /^type:\s*(\w+)/m.exec(match[1])?.[1];
  if (!NOTE_TYPES.includes(type)) throw new Error(`${file}: type must be one of ${NOTE_TYPES.join(', ')}.`);
  const text = match[2].trim().replace(/\s*\r?\n\s*/g, ' ');
  if (!text) throw new Error(`${file}: add a line saying what changed, in plain words.`);
  return { type, text };
}

export function parseVersion(version) {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!parts) throw new Error(`Not a version: ${version}`);
  return parts.slice(1).map(Number);
}

export function nextVersion(current, bump) {
  const [major, minor, patch] = parseVersion(current);
  if (bump === 'major') return `${major + 1}.0.0`;
  if (bump === 'minor') return `${major}.${minor + 1}.0`;
  if (bump === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error(`Bump must be one of ${BUMPS.join(', ')}.`);
}

export function compareVersions(a, b) {
  const [x, y] = [parseVersion(a), parseVersion(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

export function suggestBump(notes) {
  return notes.some((n) => n.type === 'new') ? 'minor' : 'patch';
}

export function groupNotes(notes) {
  const groups = {};
  for (const type of NOTE_TYPES) {
    const items = notes.filter((n) => n.type === type).map((n) => n.text);
    if (items.length > 0) groups[type] = items;
  }
  return groups;
}

export function renderSection(version, date, notes) {
  const groups = groupNotes(notes);
  const lines = [`## ${version} (${date})`, ''];
  for (const [type, items] of Object.entries(groups)) {
    lines.push(`### ${TYPE_HEADINGS[type]}`, '', ...items.map((t) => `- ${t}`), '');
  }
  return lines.join('\n');
}

export function addToChangelog(changelog, section) {
  const at = changelog.search(/^## /m);
  if (at === -1) return `${changelog.trimEnd()}\n\n${section}`;
  return `${changelog.slice(0, at)}${section}\n${changelog.slice(at)}`;
}

export function sectionFor(changelog, version) {
  const start = changelog.search(new RegExp(`^## ${version.replace(/\./g, '\\.')}\\b`, 'm'));
  if (start === -1) return null;
  const rest = changelog.slice(start);
  const end = rest.slice(3).search(/^## /m);
  return (end === -1 ? rest : rest.slice(0, end + 3)).trim();
}

export function releaseEntry(version, date, notes) {
  return { version, date, ...groupNotes(notes) };
}

export function checkPullRequest({ baseVersion, version, changed, changelog, entries, notesLeft, skip }) {
  const problems = [];
  const order = compareVersions(version, baseVersion);
  if (order < 0) problems.push(`The version went down, from ${baseVersion} to ${version}.`);
  if (order > 0) {
    if (!sectionFor(changelog, version)) problems.push(`CHANGELOG.md has no "## ${version}" section.`);
    if (entries[0]?.version !== version) problems.push(`src/changelog.json doesn't start with ${version}.`);
    if (notesLeft > 0) problems.push(`${notesLeft} changelog note(s) in changes/ weren't included in the release.`);
    return problems;
  }
  const appChanged = changed.some((f) => /^(src|public|index\.html)/.test(f) && !/\.test\.tsx?$/.test(f));
  const noteAdded = changed.some((f) => /^changes\/(?!README).+\.md$/.test(f));
  if (appChanged && !noteAdded && !skip) {
    problems.push('This changes the app but adds no changelog note. Add one in changes/ (see changes/README.md), or label the PR no-changelog.');
  }
  return problems;
}
