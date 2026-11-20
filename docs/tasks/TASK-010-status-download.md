# TASK-010 — Allow status downloading (F9)

| Field | Value |
|---|---|
| Status | Done — verified live in TASK-012 (2026-11-18: video status saved; streamed first view → BUG-007 hint) |
| Feature | F9 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings key | `statusDownload` (default **true**) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-002 only (DOM-based; TASK-003 not needed unless the DOM approach fails) |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, no build step) for https://web.whatsapp.com; loadable files are in `extension/`. Read [PROJECT.md](../PROJECT.md) and [AI_WORKFLOW.md](../AI_WORKFLOW.md) → Project-specific notes (stable selectors only, `wab-` prefix, one script pair per feature). Settings are in `chrome.storage.local` → `wabSettings` (owned by `settings.js`, TASK-002); an isolated-world script can read them directly and listen to `chrome.storage.onChanged`.

New files: `extension/status-download.js` + `extension/status-download.css` (isolated world, `document_idle`).

## What

While on, the status viewer (when you open a contact's status) shows a **download button** that saves the current photo or video to your computer. Owner's description: "Adds a button to download statuses".

## Why

Owner request.

## Expected behaviour

1. Open Status → click a contact → the viewer shows the status full screen. A download icon button appears in the viewer's top bar next to WhatsApp's own controls (pause, mute, menu), same size/colour as those icons, tooltip "Download".
2. Click → downloads the status currently shown:
   - Image → `.jpg`/`.png` (keep original format).
   - Video → `.mp4` (or the original container).
   - Text-only status → button hidden or disabled (nothing to download) — or optionally save a PNG screenshot of it; record the choice.
   - File name: `status_<contact name>_<YYYY-MM-DD_HH-mm>.<ext>`, sanitised (no `/\:*?"<>|`).
3. Downloading doesn't mark anything extra as viewed and doesn't pause/skip the status unexpectedly (pausing while the download runs is OK; resume after).
4. Toggle off → button removed immediately; on → appears in an open viewer immediately.

## Implementation requirements

- The viewer's media is in the DOM as `<img src="blob:…">` / `<video src="blob:…">`. Fetch the blob URL from the content script (`fetch(blobUrl)` works in the same origin page — verify from the isolated world; if not, do the fetch via a tiny MAIN-world helper and pass back an object URL or data via `postMessage`) and trigger download with a temporary `<a download>`.
- Prefer the full-resolution media element, not a thumbnail/blurred preview — verify in the live DOM and record which element is used.
- Find the viewer and its top bar via stable hooks (`role`, `aria-label` of WhatsApp's own pause/mute/close buttons, `data-icon`); keep selectors in one constant; re-insert on re-render (MutationObserver).
- No new manifest permissions if `<a download>` is enough (it should be). If the `downloads` permission becomes necessary, ask the owner first (it shows a new permission prompt).

## Edge cases

- Video status still loading → disable the button until the `<video>` has a `blob:` src.
- Multiple statuses from one contact → downloads the one currently shown.
- Your own statuses (My status) → also downloadable.
- Status with music/sticker overlays → only the base media is saved; record.

## Acceptance criteria

- [ ] Image status downloads with correct file name and opens correctly.
- [ ] Video status downloads, plays with sound.
- [ ] Text-only status: behaviour as chosen and recorded.
- [ ] Toggle on/off applies instantly; looks native in light and dark theme.
- [ ] No console errors. PROJECT.md (files, landmarks for the status viewer), REQUIREMENTS.md status, CHANGELOG updated; manifest version bumped.

## Result (Coder fills in)

**2026-11-18 — Coder.** Version 0.10.0. No new permissions (`<a download>` is enough).

**Built:** [`extension/status-download.js`](../../extension/status-download.js) + [`extension/status-download.css`](../../extension/status-download.css), isolated world, `document_idle`. Settings are read from `chrome.storage.local` (`wabSettings.statusDownload`, default on) + `onChanged`.

**How it finds the viewer** (selectors in `SEL` at the top of the file):
- **Viewer open:** the Status rail button is selected (`aria-pressed="true"`), and there is a visible `<img src="blob:…">` or `<video>` outside `#main`/`#side`, at least 40% of the window height. The largest one is used, so small thumbnails and blurred previews are skipped. If the rail button isn't found, only the media check applies.
- **Top bar:** walking up from the media, the first WhatsApp control whose `data-icon` matches `pause|play|mute|volume|menu`, in the top quarter of the window. Our button goes just before it; same 40 px round size, white icon, tooltip "Download". If no control is found, the button floats at the top right (`wab-floating`).
- **Re-checking:** a MutationObserver watches structure plus `src` / `aria-pressed` changes. When the next status loads, the button follows the new media.

**Saving:** `fetch(blob:)` from the isolated world → new object URL → temporary `<a download>`. If the fetch fails, the page's blob URL is saved directly.
- Extension comes from the blob's MIME type (jpg/png/webp/gif/mp4/webm/mov/3gp), else `jpg` for images and `mp4` for videos.
- Name: `status_<contact>_<YYYY-MM-DD_HH-mm>.<ext>`, with `/\:*?"<>|` and control characters replaced by `_`.
- Contact = the first short non-time text (`span[dir=auto]` / `span[title]`) near the top bar, else `contact`.
- Clicks on the button don't reach WhatsApp, so it shouldn't pause or skip the status.

**Choices:**
- **Text-only status → no button** (no media; a screenshot was not built).
- **Video still loading** (no `blob:` src) → button shown but disabled ("Loading…").
- **Your own statuses:** the same viewer, so it should work.
- **Music/sticker overlays:** not saved; only the base media is.

**Tested (built-in browser, mock page on localhost** with a fake rail, chat list "menu" icon, viewer top bar and a real `blob:` PNG):
- Closed viewer → no button. Image → button in the top bar just before pause, not next to the chat list's menu icon.
- Click → saved `status_Ravi_ Kumar__2026-11-18_15-35.png` from a fetched blob URL.
- Toggle off → removed; on → back. Loading video → disabled. Text-only → none. Closed → removed. No console errors.

**Not verified live.** Please check, and record here:
1. The button appears in the real viewer and in the right place. If not: fix `SEL.media`, `CONTROL_ICON_RE`, or the 40% size rule.
2. The image saves full resolution with the right extension, and video plays with sound. Risk: if WhatsApp streams status video through MediaSource, the `blob:` URL can't be fetched or saved; record if so.
3. The contact name in the file name is right.
4. Clicking doesn't pause or skip the status.
5. Looks native in light and dark theme.
