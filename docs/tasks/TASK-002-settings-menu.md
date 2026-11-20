# TASK-002 — Sidebar settings button + popup menu with toggles

| Field | Value |
|---|---|
| Status | Done — verified live by the owner as the installed extension (2026-11-18) |
| Feature | F2 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | Nothing. TASK-004…010 depend on this. |

## Context (read this first — assume no other knowledge)

Chrome extension (Manifest V3, plain JS/CSS, no build step) for https://web.whatsapp.com. Everything Chrome loads is in `extension/`. Read [PROJECT.md](../PROJECT.md) (architecture, "Two kinds of scripts", page landmarks, decisions, risks) and [AI_WORKFLOW.md](../AI_WORKFLOW.md) → Project-specific notes. Rules that matter here:

- Find WhatsApp elements only by stable hooks (`#app`, `#side`, `#main`, `role`, `aria-label`, `data-icon`), never by generated class names.
- Prefix every id/class/storage key with `wab-` / `wab`.
- One script pair per feature: this one is `extension/settings.js` + `extension/settings.css`.
- The existing feature `resizer.js` (F1) must keep working; don't change it.

## What

1. A new icon button in WhatsApp Web's **left navigation rail** (the 64px-wide vertical icon bar: Chats, Calls, Status, Channels, Communities, then Settings and profile photo at the bottom).
2. Clicking it opens a **popup menu** listing the feature toggles F3–F9, each a checkbox + title + one-line description.
3. The settings are saved and sent to the page scripts that implement the features (those come in later tasks).

## Why

The owner wants all extra features switchable from one place inside WhatsApp, like the reference screenshots they supplied. This menu is also the home for future toggles.

## Expected behaviour

**Button**
- Same size/shape/hover style as WhatsApp's own rail buttons (40px round hover background), icon in WhatsApp's icon grey, tooltip "WhatsApp Web Tools".
- Placed in the rail's **lower group**, directly above WhatsApp's own Settings button (gear). If that group can't be found, place it at the end of the top group. Only if the rail can't be found at all: fixed round button bottom-left (16px from edges).
- Icon: inline SVG (e.g. a shield or sliders icon), 24px, `currentColor`.
- While the popup is open the button shows an "active" state (like WhatsApp's selected tab).

**Popup**
- Opens next to the button (to its right, bottom-aligned with the button, kept inside the viewport). Width ~320px, max-height ~80vh, scrolls inside if needed.
- Header: "WhatsApp Web Tools" + extension version (read from `chrome.runtime.getManifest().version`).
- One row per toggle, in this order, with exactly these texts (from the owner's screenshots):

| key | Title | Description | Default |
|---|---|---|---|
| `blockReadReceipts` | Don't send read confirmations | Blocked messages will be marked with a button. Also works for stories and audio messages. | true |
| `hideOnline` | Hide "online" status | Stops sending presence updates. Will prevent you from seeing others' online status. | false |
| `hideTyping` | Hide "typing..." status | Stops sending typing updates. | false |
| `restoreDeleted` | Restore deleted messages | Marks deleted messages in red | false |
| `showDevice` | Show device of messages | Shows whether each new message was sent from a phone or a computer | true |
| `autoReceiptOnReply` | Auto-Send receipts on reply | Automatically mark messages as read when replying in a chat | true |
| `statusDownload` | Allow status downloading | Adds a button to download statuses | true |

- Row look (match the screenshots): square checkbox, checked = WhatsApp green `#00a884` fill with white check; title 15–16px in the primary text colour; description 13px in the secondary grey below it; ~16px spacing between rows. Clicking anywhere on the title row toggles it.
- Light and dark theme: follow WhatsApp (dark theme puts a `dark` class on `<body>` or `<html>` — check which in the live DOM and record it in PROJECT.md landmarks). Use WhatsApp-like colours: dark bg `#233138`/`#111b21`, light bg `#ffffff`, text `#e9edef`/`#111b21`, grey `#8696a0`/`#667781`.
- Closes on: clicking the button again, clicking outside, pressing Escape. Keyboard: Tab moves through checkboxes, Space toggles. `role="dialog"`, `aria-label`, checkboxes are real `<input type="checkbox">` (styled) with `<label>`.
- A toggle can be shown as **unavailable** (disabled, greyed, small "Not available in this WhatsApp version" note) when the page script reports it couldn't hook that feature (see Bridge). Until a feature's task is built, it's simply a normal toggle that saves its value.
- Changes save immediately (no Save button).

**Storage**
- Key `wabSettings` in `chrome.storage.local`: an object with the keys above. Missing keys fall back to the defaults (so new toggles added later get their default).
- Settings survive reloads and browser restarts.
- Handle "Extension context invalidated" (extension reloaded while the tab is open) without uncaught errors.

## Bridge to page scripts (contract — later tasks rely on it exactly)

MAIN-world scripts can't use `chrome.storage`, so `settings.js` (isolated world) sends settings to the page:

```js
// isolated → page: on load, on every change, and in reply to get-settings
window.postMessage({ source: 'wab', dir: 'to-page', type: 'settings', settings: { ...all keys } }, location.origin);

// page → isolated: a page script that loads first asks for the current settings
window.postMessage({ source: 'wab', dir: 'to-ext', type: 'get-settings' }, location.origin);

// page → isolated: a page script reports which features it could / couldn't hook
window.postMessage({ source: 'wab', dir: 'to-ext', type: 'feature-status', key: 'blockReadReceipts', available: false, reason: 'module not found' }, location.origin);
```

- Always check `event.source === window`, `event.origin === location.origin`, `data.source === 'wab'` and the `dir` field (so a script doesn't react to its own messages).
- Write a tiny shared helper for page scripts too: `extension/page/bridge.js` (MAIN world, `run_at: document_start`) that exposes `window.__wab = { settings, onSettings(cb), reportStatus(key, available, reason) }`, requests settings at startup, and keeps `settings` current. Later tasks' page scripts use `window.__wab` instead of writing their own listeners. Make it safe if loaded twice.
- Add both to `manifest.json`: `settings.js`/`settings.css` as an isolated content script (`document_idle`), and `page/bridge.js` as a separate entry with `"world": "MAIN"`, `"run_at": "document_start"`. Keep `resizer.*` as is.

## Implementation notes

- Find the rail: it is the `<header>` that is a sibling of the chat list column (see PROJECT.md "Live layout around the chat list"), or locate WhatsApp's rail buttons by `aria-label` (Chats, Status, Channels, Communities, Settings) / `data-icon` and walk up to their common container. Inspect the live DOM first and record the hook you used in PROJECT.md landmarks.
- Re-insert the button if WhatsApp re-renders the rail (`MutationObserver`, rAF-throttled like `resizer.js`).
- Put the popup on `<body>` with `position: fixed` and a high `z-index` so WhatsApp's containers can't clip it.
- Keep all WhatsApp selectors in one constant at the top of `settings.js`.
- Guard against double injection.

## Edge cases

- QR/login screen: no rail → no button, no errors. Button appears after login without reload.
- Narrow window / single-column layout: rail still exists → button still works; popup stays inside the viewport.
- Popup open while WhatsApp re-renders → popup stays open and usable.
- Extension updated with a new toggle key → old saved `wabSettings` merges with defaults.
- Two WhatsApp tabs → each reads the same storage; a change in one updates the other (`chrome.storage.onChanged`).

## Acceptance criteria

- [ ] Button appears in the rail above WhatsApp's Settings gear, looks native in light and dark theme, has a tooltip.
- [ ] Clicking opens the popup with the 7 toggles, exact texts and defaults as in the table.
- [ ] Toggling saves instantly; reload shows the same state.
- [ ] Popup closes on outside click, Escape, and button click; keyboard works.
- [ ] `page/bridge.js` receives settings: in DevTools console (top frame, page context) `window.__wab.settings` shows the current values and updates when toggling.
- [ ] A test `feature-status` message with `available: false` greys out that toggle with the note.
- [ ] F1 resizer still works. No console errors on the login screen, on load or during use.
- [ ] `manifest.json` version → 0.3.0; README features table, PROJECT.md (files, landmarks, storage key), REQUIREMENTS.md F2 status and CHANGELOG updated.

## Result (Coder fills in)

**2026-11-18 — Coder.** Version 0.3.0.

**Files:** [settings.js](../../extension/settings.js), [settings.css](../../extension/settings.css), [page/bridge.js](../../extension/page/bridge.js); [manifest.json](../../extension/manifest.json) now has three `content_scripts` entries (MAIN-world `page/bridge.js` at `document_start`; `resizer.*`; `settings.*`) and `minimum_chrome_version: 111` (needed for `"world": "MAIN"`).

**Live DOM findings (recorded in PROJECT.md landmarks):**
- Rail buttons are `<button data-navbar-item aria-label="…">`, each wrapped in `div > span > div`. Two groups: top (Chats, Calls, Status, Channels, Communities, Meta AI) and bottom (Send feedback, Media, Beta, You).
- **There is no Settings gear in the rail** in this WhatsApp version, so the button goes at the **top of the bottom group, above "Send feedback"** (found by walking up from the last rail button until the container holds ≥2 rail buttons).
- Rail buttons are 40×40px circles; icon colour `rgba(255,255,255,0.6)` in dark theme. Dark theme = `dark` class on `<body>` (not `<html>`).

**Deviations from the task text:**
- Placement: above "Send feedback" instead of "above the Settings gear" (no gear exists).
- Popup max height: `calc(100vh - 16px)` instead of ~80vh, so all 7 toggles fit without scrolling on a ~700px-tall window; it still scrolls inside on smaller windows.
- Bridge: `settings.js` sends its first settings message with `hello: true`; `page/bridge.js` then re-sends any `feature-status` it reported earlier. This fixes an ordering gap: page scripts load at `document_start`, before `settings.js`, so their status reports would otherwise be lost. Later tasks just call `__wab.reportStatus(...)` whenever they like.

**How it was tested:** the code was injected into the owner's live, logged-in WhatsApp Web tab (Claude in Chrome), with an in-memory stand-in for `chrome.storage`, and the tab was closed afterwards (nothing persisted). Results:

| Check | Result |
|---|---|
| Button appears in the rail, top of bottom group, above "Send feedback", native look (dark theme) | Pass |
| Click opens the popup to the right of the rail; header shows "WhatsApp Web Tools v0.3.0" | Pass |
| 7 toggles with exact texts and defaults (read receipts, device, auto-receipts, status download on) | Pass |
| A `feature-status available:false` reported **before** settings.js loaded greys the toggle with "Not available in this WhatsApp version" | Pass |
| Clicking a row toggles, saves the full settings object, and `window.__wab.settings` updates (async, next tick) | Pass |
| Escape closes; outside click closes; reopening keeps the state; first checkbox gets focus | Pass |
| Switching WhatsApp to Status and back to Chats: WhatsApp's rail still works, our button stays in place | Pass |
| Console errors | None |

**Not verified yet (needs the owner):**
- The real installed extension (real `chrome.storage`, persistence across reload/restart, `chrome.storage.onChanged` sync between two tabs, the MAIN-world entry loading at `document_start`).
- Light theme look; QR/login screen; narrow window; fallback floating button (rail not found).
