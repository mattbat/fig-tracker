# Fig Tracker

Offline-first web app (PWA) for tracking fig tree harvests, orchard history, cutting exchanges, daily weather, interactive charts, and shareable illustrated harvest cards.

Live at [mattbat.com/fig-tracker](https://mattbat.com/fig-tracker/) — works offline on iPhone Home Screen and desktop.

## Features

- **Garden Walk Logging:** One-tap `+1` / `+5` / custom harvest logging with custom tree walk order, today's basket summary, undo, and easy back-dating.
- **Orchard Collection & History:** Manage unlimited active and archived trees (including multiple trees of the same variety), log transplants, pot-ups, moves, fertilizing, pruning, and cuttings given/received.
- **Rich Visualizations:** Slice and dice harvests by year, variety, individual tree, and historical in-ground vs. container status, plus season heatmaps, ripening windows, YoY overlays, and automatic daily weather correlation.
- **Shareable Illustrated Cards:** Generate polished PNG harvest cards (Today's Haul, Season Summary, Single-Tree Spotlight) ready to text via the iOS share sheet.
- **Plain-Text Backups & Offline Updates:** Versioned JSON backup/restore with reminders, CSV export, and safe offline PWA updates.

## Development

```bash
npm ci
npm run dev       # local dev server
npm run check     # lint, typecheck, build, unit tests with coverage, Playwright E2E
npm run release   # view pending changelog notes and suggested version bump
```
