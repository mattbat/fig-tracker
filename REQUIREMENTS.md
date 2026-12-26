# Fig Tracker Requirements

## Harvest Logging (H)
- **H1** Default view is a one-handed Garden Walk screen defaulting to today's date.
- **H2** One daily total per `(tree, date)` with quick `+1`, `+5`, `−1`, custom count, and optional note.
- **H3** Live "Today's Basket" running total with instant auto-save, Undo, and Live Season Pace (current season total vs. prior year pace + "On This Day" lookback).
- **H4** Custom garden-walk ordering for active trees plus quick search/filter (In-Ground, Container, Variety).
- **H5** Full support for logging and modifying harvests on any past date, including an inline Mini Harvest Calendar Picker on Garden Walk shaded by daily harvest intensity.

## Orchard & Tree History (O)
- **O1** Add/edit trees with Name, Variety (multiples of same variety allowed), Placement (In-Ground / Container), Fig Art Type, Date Planted, Origin & Cutting Giver, Location Note, and Notes.
- **O2** Support Active and Archived/Retired trees so retired trees stay out of daily logging while preserving historical stats.
- **O3** Chronological Tree History log per tree (Planted, Transplanted to Ground, Potted Up, Moved, Fertilized, Pruned, Winterized, Cutting Given, Cutting Received, Pest/Issue, Note) stored by date, plus multi-tree Bulk Event Logging on the Orchard screen for group-appropriate care events.
- **O4** Placement-at-harvest-time resolution: charts slice past harvests by whether the tree was in-ground or in-container on the harvest date.
- **O5** Lifetime stats per tree (total figs, best year, best single day, active seasons, ripening window) and dedicated Cuttings Ledger.
- **O6** Standalone Fig Spots (points of interest) on the Orchard Network Map with custom pins, field notes, GPS/map-pin entry, Google Maps navigation links, and full JSON backup/restore support.
- **O7** Optional compressed local photos for trees and Fig Spots stored in IndexedDB, with opt-in inclusion in JSON backups so plain-text backups stay lightweight by default.

## Visualizations & Weather (V)
- **V1** Interactive charts for every individual tree and for the entire orchard combined.
- **V2** Slice and dice by Year / All-Time, Variety, Tree, and In-Ground vs. Container (at harvest time).
- **V3** Season harvest calendar heatmap, cumulative yield & Year-over-Year overlay, ripening window calendar (first → peak → last pick per variety), and Personal Records / Milestones.
- **V4** Editable per-year Season Notes.
- **V5** Garden Location picker (GPS, Open-Meteo place search, or manual coordinates) powering automatic daily weather logging (high/low °F, precipitation, condition), full-season weather sync, and cached 7-day orchard forecast with Frost, Freeze, and Rain-Split alerts.
- **V6** Climate & Weather-to-Yield Insights: Growing Degree Days (Base 50°F with YoY heat pace), estimated winter chill hours (32–45°F), days and GDD from last spring freeze to first ripe fig per variety, temperature sweet spot bands, and dry vs. rainy harvest impact.

## Shareable Harvest Cards (S)
- **S1** Polished 2x PNG illustrated cards (Today's Haul, Season Summary, End-of-Season Fig Wrapped, Cuttings Exchange, and Single-Tree Spotlight with optional cutting-giver attribution and local tree photo).
- **S2** Share via Web Share API (`navigator.share` with PNG `File`) with download fallback.

## Storage, Backup & PWA (B / T / REL / Q)
- **B1** Offline IndexedDB (Dexie) storage with plain-text versioned JSON backup/restore via share sheet and CSV export.
- **B2** Merge or replace restore with strict validation before mutating data.
- **B3** 30-day backup reminder with snooze.
- **T1–T8** Offline service worker, iPhone-safe `UpdateBanner` + `pwaUpdate`, `WhatsNew`, `InstallHint`, `DiagnosticsScreen`, `HelpScreen`.
- **REL1–REL5** `changes/` changelog gate, `npm run release`, GitHub Pages deploy, and Cloudflare beta preview builds (`fig-tracker β`).
- **Q1–Q7** `npm run check` passes lint, typecheck, Vitest (≥80% overall, ≥95% `src/engine`), build, and Playwright WebKit + Chromium E2E before every commit.
