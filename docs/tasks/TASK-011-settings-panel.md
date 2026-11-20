# TASK-011 — Professional settings panel in WhatsApp's left column (F10)

| Field | Value |
|---|---|
| Status | Done (verified live) — v0.11.0 |
| Feature | F10 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | Nothing new (builds on TASK-002's `settings.js` / `page/bridge.js`). **TASK-012 … TASK-021 depend on this** — they add their settings and actions to this panel. |

## Context (read this first — assume no other knowledge)

Chrome extension (Manifest V3, plain JS/CSS, no build step) for https://web.whatsapp.com. Everything Chrome loads is in `extension/`. Read [PROJECT.md](../PROJECT.md) (architecture, "Two kinds of scripts", page landmarks, Decisions — especially the 2026-11-18 rows on *no extension popup* and the *enterprise UI standard*) and [AI_WORKFLOW.md](../AI_WORKFLOW.md) → Project-specific notes.

Today (TASK-002, F2): `extension/settings.js` (isolated world) puts a button in WhatsApp's left **nav rail** and opens a small floating **popup** with 7 checkboxes (F3–F9). It owns `chrome.storage.local` → `wabSettings` (an object of booleans; `merge()` drops anything that isn't a boolean) and sends it to MAIN-world page scripts through `window.postMessage` (contract in [TASK-002](TASK-002-settings-menu.md) → "Bridge to page scripts"; page side is `extension/page/bridge.js` → `window.__wab.settings / onSettings / reportStatus`). Page scripts report "not available" per feature; the popup greys those rows out.

The owner wants **no popup and no extension icon**: every setting and action must live in a full panel inside WhatsApp, and it must look **professional and enterprise-grade**. The owner confirmed the panel opens in the **left side column**, like WhatsApp's own Settings drawer.

Rules: find WhatsApp elements only by stable hooks (`#app`, `#side`, `#main`, `role`, `aria-label`, `data-icon`, `button[data-navbar-item]`), never generated class names; prefix ids/classes/keys with `wab-`/`wab`; keep WhatsApp selectors in one constant; plain JS/CSS.

## What

Replace the F2 popup with a **side panel** opened from the existing rail button, plus a settings model that later tasks extend without touching the panel's code.

## Expected behaviour

1. Clicking the rail button opens the panel **in the left column**, covering the chat list (same position/size as WhatsApp's own Settings drawer, including when the column was resized by F1). Header: back arrow + "WhatsApp Web Tools" + version. Back arrow, Escape, or clicking the rail button again closes it and shows the chat list unchanged. Opening a WhatsApp drawer (Settings, Profile…) or a chat closes ours.
2. **Overview strip** at the top: "N of M features active", plus a warning line if any feature is "Not available in this WhatsApp version".
3. **Sections** (titled, in this order): **Privacy** (F3, F4, F5, later F13), **Messages** (F6, F7, later F11, F12), **Blur** (F14–F16, later), **Status** (F9), **Export** (F17–F19, later). A section with no items yet is hidden.
4. Each setting row: title, one-line plain description, a **switch** (not a checkbox) on the right, and a **status badge** when relevant: "Not available" (with the reason as tooltip/secondary text). Sub-options (e.g. a blur amount) appear indented under their parent and are disabled while the parent is off.
5. Control types needed now so later tasks only add schema entries: **switch** (boolean), **slider with value** (number, min/max/step/unit), **select** (enum), and **action** (a button that starts something in a page script, e.g. "Export contacts", shows progress, can be cancelled — see Actions below).
6. Changes apply instantly and persist; current `wabSettings` values (the 7 booleans) carry over unchanged.
7. **Look:** matches WhatsApp's own light and dark theme (`body.dark`), typography and spacing; WhatsApp green (#00a884 / #21c063 dark) for active switches; calm neutral surfaces; 8px spacing grid; section headers in small caps-style secondary text; no emoji. Keyboard: Tab order follows the visual order, visible focus ring, switches toggle with Space/Enter, Escape closes. Screen-reader names on every control (`role="switch"` + `aria-checked`, labelled by the title). No layout jumps when badges or sub-options appear.
8. Narrow window (WhatsApp single-column layout): panel still opens over the visible column and stays usable; nothing overflows horizontally.
9. QR / login screen: no rail → no button, no panel, no errors.

## Implementation requirements

- **Settings schema in one place** (`settings.js` top): an array of entries `{ key, section, type: 'bool'|'number'|'enum'|'action', default, title, desc, parent?, min?, max?, step?, unit?, options? }`. Rendering, defaults and `merge()` validation all come from it. Extend `merge()` so numbers (clamped to min/max) and enums (must be one of `options`) are kept; unknown keys dropped; booleans unchanged. Later tasks add entries here only.
- Keep the bridge contract of TASK-002 working exactly (page scripts must not change). The `settings` message now simply contains more keys.
- **Actions bridge** (new, for exports and similar):
  ```js
  // panel (isolated) → page
  { source:'wab', dir:'to-page', type:'action', action:'export-contacts', requestId, options }
  { source:'wab', dir:'to-page', type:'action-cancel', requestId }
  // page → panel
  { source:'wab', dir:'to-ext', type:'action-progress', requestId, done, total, text }
  { source:'wab', dir:'to-ext', type:'action-result', requestId, ok, text }   // final
  ```
  Add to `page/bridge.js`: `window.__wab.onAction(name, handler)` where `handler(options, { progress(done,total,text), signal /*AbortSignal*/ })` returns a Promise; the bridge sends progress/result and handles cancel. An `action` schema entry renders a button (+ its option controls), a progress bar with text, and a Cancel button while running; the result text stays visible.
- **Placement:** WhatsApp's left drawers open in an overlay layer whose first child slot mirrors the chat-list column width (PROJECT.md → "Live layout around the chat list"; F1's `resizer.js` keeps that slot's width in sync). Mount the panel so it exactly covers the chat list column (e.g. `position: fixed` with the column's bounding rect, updated on resize/F1 drag/re-render via `ResizeObserver` + MutationObserver, rAF-throttled), with a z-index above the chat list but below WhatsApp's modals. Record the hook you used in PROJECT.md landmarks.
- Remove the old popup code/CSS (`#wab-menu`) once the panel replaces it; keep the rail button (`#wab-nav-btn`) and its active state (pressed while the panel is open).
- Fail safe: if the column can't be found, open the panel as a fixed full-height sheet at the left edge (next to the rail).

## Edge cases

- F1 resizing while the panel is open → panel follows the new width.
- Chat open on the right while the panel is open → conversation stays usable.
- Settings changed in another WhatsApp tab → panel updates (`storage.onChanged`).
- "Extension context invalidated" after an extension reload → panel keeps working for the current page without errors (same guard as today).
- Very long descriptions / reasons → wrap, never overflow.

## Acceptance criteria

- [x] Rail button opens/closes the panel in the left column; back arrow / Escape / rail button close it; chat list returns unchanged.
- [x] Sections, switches, badges and overview strip render for F3–F9 with current values; toggling works instantly and survives reload.
- [x] A feature reporting `available:false` shows "Not available" + reason and its switch is disabled.
- [x] A test `number` entry and a test `action` entry (temporary, removed before finishing, or kept behind a debug flag) prove slider and action-with-progress/cancel work end to end through the bridge.
- [ ] Light and dark theme look native; keyboard and screen-reader checks pass; no horizontal overflow at 900px window width. — *Partly:* dark theme checked live, light on the mock; Escape/focus return and ARIA roles checked; no overflow at 408px column. Not yet done: a real screen-reader pass and a live 900px / light-theme check (QA).
- [x] F1 and all F3–F9 page scripts keep working (they only read `__wab.settings`).
- [x] No console errors on the login screen and after login.
- [x] PROJECT.md (files, landmarks, bridge contract incl. actions), REQUIREMENTS.md (F2 superseded by F10; F10 status), README features, CHANGELOG updated; manifest minor version bump.
- [x] Result section says what was verified live in WhatsApp vs only syntax/mock-checked.

## Result (Coder fills in)

**Done 2026-11-18, version 0.11.0.**

### What changed
- `extension/settings.js` rewritten: `SECTIONS` + `SCHEMA` at the top drive rendering, defaults and `merge()` (bools; numbers clamped to min/max; enums limited to `options`; unknown keys dropped). Control types: `bool` (switch), `number` (slider + value), `enum` (select), `action` (button, options, progress bar, Cancel, result text). An action's option entries (`parent` = action key) render above its button and are sent as `options`; a child of a bool is disabled while the parent is off.
- F8 "Auto-Send receipts on reply" is shown as a sub-option of F3 (it only works while F3 is on). Stored values are unchanged.
- Panel: header (back arrow, "WhatsApp Web Tools", version), overview strip ("N of M features active" + meter, warning when any feature is not available), sections Privacy / Messages / Status (Blur and Export appear when later tasks add entries), "Not available" badge with the reason as tooltip and screen-reader label, footer note. Light/dark tokens from WhatsApp (`#00a884` / `#21c063`, dark surface `#161717`), WhatsApp's own font, 8px grid, `prefers-reduced-motion` respected.
- Placement: mounted inside the chat list column (`#side.parentElement`, live: `position:relative; z-index:200`), so it covers the column exactly, follows F1 resizing, and WhatsApp's drawers (`z-index:300`) and modals stay above it. Fallback: fixed sheet next to the rail if the column is missing or narrower than 200px. Re-attached on WhatsApp re-renders (MutationObserver + resize, rAF-throttled).
- Closing: back arrow, Escape (when focus is in the panel / on the rail button / on the page body), rail button again, any other rail button (Chats, Status, You…), or opening a different chat (`#main header [title]` changes). Focus returns to the rail button. Rail button has `aria-pressed`/`aria-expanded`.
- Old popup (`#wab-menu`) code and CSS removed; rail button kept.
- `extension/page/bridge.js`: actions bridge — `window.__wab.onAction(name, handler)`, progress throttled to ~10/s, cancel via `AbortController`, "Not available" result when no handler. Settings contract unchanged (page scripts untouched).
- Debug flag: `localStorage.wabDebug = '1'` on web.whatsapp.com adds a "Developer test" section (slider, select, test action `debug-count` registered in `bridge.js`). Off by default.
- Manifest 0.11.0, description updated.

### Verified
- **Live WhatsApp (owner's Chrome, extension reloaded, dark theme, 1361px window):** panel opens over the chat list column at exactly its rect (64,0,408×693), inside the column; version shown; all 7 stored values carried over; toggling a switch reaches page scripts instantly (`__wab.settings`) and updates the overview (then restored); Escape closes and returns focus to the rail button; clicking the Chats rail button closes it; panel is the top element over the column; no horizontal overflow; no console errors from our scripts.
- **Mock page** (WhatsApp-like layout + chrome.storage shim, in Chrome): row click toggles; parent off disables child; slider saves and clamps; `storage.onChanged` with bad values (999, unknown enum, non-boolean, unknown key) is cleaned by `merge()`; test action runs end to end with progress, result and Cancel ("Cancelled"); opening a chat closes the panel, re-rendering the same chat doesn't; narrow column → sheet next to the rail, back to the column when wide again; light theme; no focus ring on mouse open.
- **Live re-check after the polish (second extension reload, `wabDebug` on, then removed):** opening focuses the panel (no focus ring on the back arrow); test section shows; the action's "Steps" option sits above its button and is disabled while running; the value reaches page scripts; the test action runs end to end in WhatsApp (progress "Step 2 of 5", bar 40% → 80% → "Counted 5 steps"); Cancel gives a red "Cancelled" and brings the button back; with the flag removed the test section is gone; back arrow closes and returns focus to the rail button; no console errors.
- **Bug found live and fixed:** WhatsApp's own CSS makes a bare `<select>` full-width and removes its arrow, so the select row squeezed its title into a one-letter column. `.wab-select` now has `width:auto`, `min-width:88px`, `max-width:50%`, the native arrow and a matching `color-scheme`; the text column of switch/select rows keeps `min-width:96px`. Checked live by injecting the same rules (the file change itself takes effect after the next extension reload).
- **Not verified live:** the sheet fallback width (mock only); WhatsApp's single-column narrow layout; F1 drag while open; settings change from another tab; light theme on real WhatsApp; a real screen reader; "Extension context invalidated" after a reload (same guards as before).
