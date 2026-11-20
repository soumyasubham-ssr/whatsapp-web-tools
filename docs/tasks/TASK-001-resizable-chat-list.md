# TASK-001 — Resizable chat list column

| Field | Value |
|---|---|
| Status | Done — verified live by the owner (2026-11-18) |
| Feature | F1 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | Nothing |

## Context (read this first — assume no other knowledge)

This repo is a Chrome extension (Manifest V3, plain JS/CSS, no build step) that runs content scripts on https://web.whatsapp.com. Project rules are in [docs/AI_WORKFLOW.md](../AI_WORKFLOW.md) → Project-specific notes, and the architecture in [docs/PROJECT.md](../PROJECT.md). Key rules:

- Find WhatsApp elements only by stable hooks (`#app`, `#side`, `#pane-side`, `#main`, `role`, `aria-label`, `data-icon`) — never by WhatsApp's generated class names.
- Prefix every id/class/storage key you add with `wab-` / `wab`.
- One script pair per feature; this feature lives in new files `resizer.js` + `resizer.css`.
- This is the extension's first feature: `manifest.json` has no `content_scripts` entry yet.

## What

Let the user drag the right edge of WhatsApp Web's left **chat list column** (the column that contains `#side`: the search box and the list of chats) to make it wider or narrower.

## Why

WhatsApp Web's chat list has a fixed width. Long group/chat names and message previews are cut off, and on wide screens the user wants more (or less) room for the list. The owner asked for this as the first feature of the extension.

## Expected behaviour

1. A thin vertical **drag handle** sits on the boundary between the chat list column and the conversation area (`#main`, or the empty "WhatsApp Web" intro screen when no chat is open).
   - Invisible until hovered; on hover it shows a subtle highlight line (WhatsApp green `#00a884`) and the cursor becomes `col-resize`.
   - Hit area about 6–8px wide so it is easy to grab, without covering chat list scrollbars or clickable content.
2. **Dragging** changes the column width live, following the pointer. The conversation area shrinks/grows to fill the rest. No text gets selected while dragging, and the drag keeps working if the pointer moves fast or leaves the handle (use pointer capture).
3. **Limits:** width never goes below **260px**, and never so wide that the conversation area is under **400px**. If the window is too small for both, the minimum width wins.
4. **Remember:** on release, save the width in `chrome.storage.local` under `wabChatListWidth` (number, px). On page load, re-apply it as soon as the column appears.
5. **Reset:** double-clicking the handle removes the custom width, restores WhatsApp's own default layout, and clears `wabChatListWidth`.
6. **Survives re-renders:** WhatsApp replaces parts of the DOM when you open a chat, switch between Chats/Status/Channels/Communities, open settings, or log out and in. The handle and saved width must come back automatically (use a `MutationObserver` on `#app`, throttled — e.g. with `requestAnimationFrame` — so it doesn't run on every message).
7. **Browser window resize:** re-clamp the width to the limits in point 3 (the saved value stays as the user's preference; only the applied width is clamped).
8. Works the same in WhatsApp's light and dark themes.

## Implementation requirements

- **Files:** create `resizer.js` and `resizer.css` at the repo root. Add a `content_scripts` entry to `manifest.json` for them with `matches: ["https://web.whatsapp.com/*"]`, `run_at: "document_idle"`. No new permissions are needed (`storage` already exists).
- **Finding the column:** start from `#side` and walk up to the ancestor that is a **direct flex/grid child of the container that also holds the conversation area** (the element whose sibling contains `#main` or the intro screen). That ancestor is the one to size. Inspect the live DOM to confirm; record what you found (structure, which element you size) in [PROJECT.md](../PROJECT.md) → "WhatsApp Web page landmarks".
- **Applying the width:** WhatsApp sets the column size with flex and/or max-width rules that change at different window widths. Override with inline styles on that column element: `flex: 0 0 <w>px`, `width: <w>px`, `max-width: <w>px`, `min-width: <w>px` (all `!important` via `style.setProperty(..., 'important')`). Reset = remove exactly those properties.
- **The handle:** one absolutely/fixed-positioned element with id `wab-resize-handle`, appended inside the column (column needs `position: relative` if it isn't already) or positioned over the boundary — whichever doesn't get clipped by `overflow: hidden`. Don't insert it as a flex sibling, which would shift WhatsApp's layout.
- **Dragging:** `pointerdown` → `setPointerCapture`, record start x and start width; `pointermove` → compute and apply clamped width; `pointerup`/`pointercancel` → release, save. During a drag add a class to `<html>` (e.g. `wab-resizing`) that sets `user-select: none` and `cursor: col-resize` on everything.
- Keep all WhatsApp selectors at the top of `resizer.js` in one constant object so they're easy to update when WhatsApp changes.
- Guard against double injection (`window.__wabResizerLoaded`).
- No external libraries.

## Edge cases

- Page loads on the QR-code login screen (no `#side` yet) → do nothing until `#side` appears; no errors in the console.
- User logs out → handle disappears with the column; no errors.
- Saved width larger than the current window allows → apply the clamped width, keep the saved preference.
- Narrow window where WhatsApp switches to a single-column layout (only the list or only the chat visible) → if the column and conversation are not side by side, hide the handle and don't apply the custom width.
- Rapid repeated re-renders → observer is throttled; no visible flicker of the width.
- `chrome.storage` unavailable (extension reloaded while the tab is open: "Extension context invalidated") → catch the error, keep working for the current page, no uncaught exceptions.

## Acceptance criteria

- [ ] With the extension loaded unpacked and logged in to WhatsApp Web, hovering the chat list's right edge shows the highlight and `col-resize` cursor.
- [ ] Dragging resizes the chat list smoothly; the conversation area fills the rest; no text is selected.
- [ ] Width can't go below 260px or leave the conversation narrower than 400px.
- [ ] Reloading the page restores the last width.
- [ ] Double-click on the handle restores WhatsApp's default width, and a reload keeps the default.
- [ ] Opening different chats and switching to Status/Channels and back keeps the width and the handle.
- [ ] Resizing the browser window re-clamps correctly.
- [ ] No console errors on the login (QR) screen, on load, or during use.
- [ ] Bump `manifest.json` version to `0.2.0` and update the Features table in `README.md`.
- [ ] `PROJECT.md` landmarks updated with what was found in the live DOM; `REQUIREMENTS.md` F1 status and `CHANGELOG.md` updated.

## Result (Coder fills in)

**2026-11-18 — Coder**

**Owner change to the task:** the owner asked for the extension to live in **one folder** that loads straight into Chrome. So everything Chrome needs is in [`extension/`](../../extension/) (not the repo root as written above): `manifest.json`, `resizer.js`, `resizer.css`, `icons/` (16/48/128 px, generated). Docs stay outside that folder. Load it with chrome://extensions → Load unpacked → select `extension`.

**What was built** ([resizer.js](../../extension/resizer.js), [resizer.css](../../extension/resizer.css)):
- Finds the column by walking up from `#side` to the first ancestor that has a sibling sitting directly to its right (the conversation area). Drawers that overlap the column are ignored because they aren't side by side.
- Handle is a `position: fixed` element (`#wab-resize-handle`) on `<body>`, placed over the column's right edge, so `overflow: hidden` on WhatsApp's containers can't clip it. Kept in place by a `ResizeObserver` on the column plus a rAF-throttled `MutationObserver` on `<body>`.
- Width is applied with `flex`, `width`, `min-width`, `max-width` set `!important` inline on the column; reset removes exactly those four.
- A click without movement (under 2px) doesn't save anything, so double-click reset isn't undone by its own clicks.
- If the column has no conversation next to it (single-column layout), the custom width is removed and the handle hidden.
- Storage calls are wrapped so "Extension context invalidated" doesn't throw.
- The first sync runs immediately on load, not only on the next animation frame (found in testing: rAF is paused in background tabs, so the handle didn't appear until the page changed).

**Tested on a mock page** (a flex layout copying WhatsApp's: nav rail, column with `#side` at 30%, conversation), with real mouse drags in the browser pane:

| Check | Result |
|---|---|
| Handle appears on load at the column edge | Pass |
| Drag right 200px → column 308 → 509px, saved, no text selected, `wab-resizing` class removed after | Pass |
| Drag far right → stops with conversation at 400px | Pass (fixed a 0.7px rounding overshoot afterwards with `Math.floor`) |
| Drag far left → stops at 260px | Pass |
| Reload → width restored (450px) | Pass |
| Double-click → default width back, inline styles and storage cleared | Pass |
| Column element replaced (simulated re-render) → width and handle come back | Pass |
| Window narrowed to 800px → clamped to 336px, saved 509 kept; narrower still → 260px min | Pass |

**Not verified (needs the owner, logged in to WhatsApp Web):**
- That the column-finding logic picks the right element in the real WhatsApp DOM. The real structure was not inspected, so [PROJECT.md](../PROJECT.md) landmarks are not yet updated with it.
- Switching to Status/Channels/Communities/Settings, the login (QR) screen, logout, dark theme, and that the handle doesn't sit above WhatsApp's pop-up menus/dialogs (`z-index: 100`).

**2026-11-18, later — owner test on live WhatsApp:** resizing works. One defect found and fixed: [BUG-001](BUG-001-grey-line-after-resize.md) (stray grey line). Column detection confirmed correct on the live DOM (it picks the parent of `#side`).

If something is off on real WhatsApp, file it as a BUG with what you see, and the column-finding code (`findColumn`/`rightNeighbour` in `resizer.js`) is the first place to look.
