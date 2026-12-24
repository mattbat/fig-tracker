# Changelog notes

Every pull request that changes the app adds a note here: one file per change, named for it (for example `weather-sync.md`). CI fails a pull request that changes `src/`, `public/`, or `index.html` without one, unless it has the `no-changelog` label.

```markdown
---
type: new
---
Automatically log daily high/low temperatures and rainfall alongside harvests.
```

- `type` is `new`, `improved`, or `fixed`.
- Write one or two lines in plain words. They appear in the app under **What's new**.

`npm run release` lists waiting notes and suggests a version. `npm run release -- minor` moves them into `CHANGELOG.md` and `src/changelog.json` and deletes the note files.
