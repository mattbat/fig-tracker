# Changelog

All notable changes to Fig Tracker are recorded here.

## 0.6.0 (2026-12-26)

### New

- Added multi-tree Bulk Event Logging on the Orchard tab (with quick All/Container/In-Ground presets and recent care age hints) and an inline Mini Harvest Calendar Picker on Garden Walk shaded by daily harvest activity.

## 0.5.1 (2026-12-26)

### Improved

- Added 1,500 and 2,000 fig milestones to Personal Records and kept milestones growing automatically every 500 figs beyond 2,500 so there’s always a next goal to chase.
- Clarified Tempest setup instructions to note that tokens are created on the Tempest website (not the mobile app), replaced technical "JSON" wording with plain backup language, removed the duplicate Sync Weather button from Stats, and simplified the Personal Records card on Stats to clearly show its season scope without the duplicate milestone/history row.

### Fixed

- Opening Past Records, Tree Profiles, or switching tabs now starts cleanly at the top of the screen, and tapping Back restores your previous scroll position and Stats filters (such as All Time).

## 0.5.0 (2026-12-26)

### New

- Optionally connect a personal WeatherFlow Tempest weather station in Settings (with guided token setup, automatic Open-Meteo fallback for older dates, one-tap refresh of existing weather days, subtle live yard conditions, daily humidity, and high-wind alerts for potted figs). Daily and seasonal weather now also auto-syncs quietly in the background, with a single Sync Weather button when you want to refresh manually.

## 0.4.0 (2026-12-25)

### New

- Added 7-day Frost, Freeze, and Rain-Split orchard alerts, Live Season Pace on Garden Walk, Growing Degree Days (GDD), winter chill hours, Weather-to-Yield insights, an End-of-Season Fig Wrapped share card, and optional compressed local photos for trees and Fig Spots.

## 0.3.0 (2026-12-25)

### New

- Pin Fig Spots (places where you’ve seen fig trees growing) right on your Orchard Network Map with field notes, search, one-tap Google Maps directions, and full JSON backup/import support.

## 0.2.1 (2026-12-24)

### Improved

- Moved Cuttings into its own bottom tab next to Orchard with a fig cutting stick icon, redesigned the cuttings share card to highlight shared varieties and totals, standardized button sizes and cleaner tab headers across the app, and added a Check for Updates button in Settings Diagnostics.

## 0.2.0 (2026-12-24)

### New

- Added geographic Cuttings Map & States Covered tracker: enter an address (or privacy-safe City/State) or drop a pin on a map for cuttings given away and received, explore all cuttings on an interactive Leaflet map with Roots & Branches arcs from your Home Orchard, tap any cutting in the list to fly straight to its pin, filter by direction/variety/state, track U.S. states covered and farthest cutting distances, and share a stylized 50-state Cuttings Network PNG card.

## 0.1.0 (2026-12-24)

### New

- Initial Fig Tracker MVP: Garden Walk daily harvest logging with custom walk order and undo, Orchard profiles with tree history and cuttings ledger, interactive charts with heatmaps, ripening windows and automatic Open-Meteo daily weather sync, Rustic Gouache fig artwork, shareable PNG harvest cards, and plain-text JSON backup/restore.

### Improved

- Added multi-level per-day undo showing the exact last action, drag-and-drop Walk Order reordering, By Tree breakdown across all orchard charts (Monthly, Daily, Cumulative, and Ripening Windows), PNG chart export & sharing for every chart, month and weekday labels on the Harvest Heatmap, icon-only full-screen buttons, and a cleaner Fig Tracker footer on share cards.
- Polished mobile app feel: disabled pinch-to-zoom, locked background scroll behind sheets, fixed Add Tree horizontal overflow, replaced header Done on forms with Cancel/Save buttons, removed duplicate bottom Undo banner, added Daily by Tree stacked bar chart, added full-screen landscape-ready chart viewer with Fit/Wide toggle and tap-a-bar details, moved full milestone & record logs to a dedicated Past Records page, and stacked top 3 trees vertically on Season Share Cards.
- Replaced emoji tab bar icons with custom flat botanical SVG icons (figs, fig tree, orchard chart, and minimalist sliders), redesigned Settings Backup & Import button layout, redesigned the update banner with Later on the left and Update on the right, and added iOS visualViewport keyboard handling so Notes fields stay visible above the on-screen keyboard.
- Refined the update banner into a sleek single-line bar with proper iOS safe-area spacing and side-by-side Update and Later buttons.
