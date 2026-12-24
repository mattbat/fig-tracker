# fig-tracker: notes for coding agents

Offline-first iPhone & desktop PWA for tracking fig harvests, tree history, weather, charts, and shareable harvest cards. The spec is in `REQUIREMENTS.md`; progress is tracked in `docs/STATUS.md`.

## Rules for every change

- Run `npm run check` (lint, typecheck, build, unit tests with coverage, Playwright E2E) and make sure it passes before committing.
- Update `docs/STATUS.md` in the same change that implements or alters a requirement.
- Every change to the app adds a changelog note in `changes/` (see `changes/README.md`), written in plain words for growers.
- Keep `src/engine/` pure: no React, Dexie, or DOM imports in `src/engine/`. Add unit tests and, where invariants exist, `fast-check` property tests.
- Screens write data only through `src/data/repo.ts`.
- Never edit an existing Dexie `version(n)`. Add a new version with a migration and a test.
- Never commit personal spreadsheets (`*.xlsx`) or generated private import files (`*-import.json`, `personal-data/`). The repo is public.
- On Windows, edit files with Edit/Write tools, not PowerShell `Set-Content` (it mangles UTF-8 characters like `·`, `—`, `β`).
