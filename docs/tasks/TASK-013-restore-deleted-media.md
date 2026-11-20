# TASK-013 — Restore deleted media (F12)

| Field | Value |
|---|---|
| Status | Built — v0.12.0, mock-tested; download call fixed in [BUG-008](BUG-008-deleted-media-download-fails.md) (v0.19.1, verified live); full flow with a second phone pending (owner) |
| Feature | F12 in [REQUIREMENTS.md](../REQUIREMENTS.md) (extends F6) |
| Settings key | `restoreDeletedMedia` — bool, default **true**, shown indented under "Restore deleted messages" (`parent: 'restoreDeleted'`) in the Messages section |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-011 (panel schema), TASK-007 + BUG-003 (`page/deleted.js`) |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) (Decisions, Risks — kept media is sensitive) and **[WA_INTERNALS.md](../WA_INTERNALS.md)**. Page scripts (MAIN world) use `window.__wab.settings / onSettings / reportStatus` and `window.__wab.wa` (`ready`, `get`, `hook`, `onNewMessage`).

F6 (`extension/page/deleted.js`, see [TASK-007](TASK-007-restore-deleted.md) and [BUG-003](BUG-003-restore-deleted-not-working.md)) keeps an in-memory copy of each incoming message (text/caption/small thumbnail) and, when it turns `revoked`, shows a red block with the original text. Records are keyed by the **bare message id** (`msg.id.id`), which is also what message rows carry in `data-id`. Media itself is **not** kept today: a deleted photo shows only its thumbnail (if any) and "(media deleted)".

Reference: WAIncognito (`ref/WAIncognito - Incognito for WhatsApp™/core/interception.js` → `saveDeletedMessage`) downloads the deleted media with WhatsApp's own download manager (`downloadAndMaybeDecrypt({ directPath, encFilehash, filehash, mediaKey, type, signal })`) and stores it in IndexedDB. Study, don't copy.

## What

When a message with media (image, video, gif, ptt/voice, audio, sticker, document) is deleted for everyone while F6 + `restoreDeletedMedia` are on, keep the media itself and show it in our red block: image/sticker/gif shown, video and audio playable, document as a file chip — each with a **Download** action.

## Expected behaviour

1. Media that WhatsApp Web had already received is restorable even if the user never opened it (download it when the revoke is noticed, using the message's own media fields, which are still on our in-memory copy).
2. Our block shows the media at a sensible size (max 320px wide), plus the caption and the red "Deleted · <type> at HH:MM" note. Download saves `deleted_<sender>_<YYYY-MM-DD_HH-mm>.<ext>`.
3. After a reload the restored media still shows (stored locally).
4. Storage cap: keep at most **200 MB or 300 items** of deleted media (oldest removed first); show the current usage and a **"Clear deleted-message storage"** action in the panel under F6.
5. If the media can't be fetched (expired on the server, too large > 100 MB, error) → behave like today (thumbnail / "(media deleted)") and say "Media no longer available".
6. View-once messages are out of scope here (TASK-021).

## Implementation requirements

- Find WhatsApp's media download function (WA_INTERNALS has none yet). Look for modules like `WAWebDownloadManager`, `WAWebMediaDownload…`, `downloadAndMaybeDecrypt` in the module list (`require('__debug').modulesMap`); add the hook point to `HOOK_POINTS` in `page/wa.js` and document it in WA_INTERNALS.md.
- Capture the needed fields (`directPath`, `mediaKey`, `encFilehash`, `filehash`, `type`, `mimetype`, `size`, `filename`, `duration`) when copying the message — before the revoke clears them.
- Store blobs in the existing IndexedDB database `wab` (new object store, e.g. `deletedMedia`, keyed by bare message id; bump the DB version with an upgrade step). Never put media in `chrome.storage`.
- Use object URLs for display; revoke them when blocks are removed.
- If the download function isn't found → `reportStatus('restoreDeletedMedia', false, reason)`; text restore (F6) keeps working.
- Fail open everywhere.

## Edge cases

- Several media in an album, one deleted → only that one.
- Sticker (webp), GIF (mp4), voice note (ogg/opus) — correct mime and extension.
- Group chats; the deleter is an admin (admin_revoke) → still restore (not our own deletes).
- Storage full / quota error → keep text restore, show "Storage full" in the panel.

## Acceptance criteria (second phone needed)

- [ ] Image, video, voice note and document each: sent, then deleted for everyone → visible/playable in the red block and downloadable.
- [ ] Still there after reload; panel shows usage; Clear removes it.
- [ ] Media not fetchable → falls back cleanly with "Media no longer available".
- [ ] Switch off → no new media kept (text restore unaffected).
- [ ] No console errors. WA_INTERNALS.md (download hook), PROJECT.md (storage + risk), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump. Result states what was verified live.

## Result (Coder fills in)

**2026-11-18 — Coder. Version 0.12.0.**

### What was built
- `page/deleted.js`: copies the media fields (`directPath`, `mediaKey`, `encFilehash`, `filehash`, `mimetype`, `size`, `filename`, `duration`, `isGif`) from each incoming media message, and keeps earlier values if a later change event clears them. On revoke (with F6 and `restoreDeletedMedia` on) it calls `WAWebDownloadManager.downloadManager.downloadAndMaybeDecrypt({ directPath, encFilehash, filehash, mediaKey, type, signal })` (2-minute timeout), wraps the bytes in a Blob with the message's mime type and stores it in IndexedDB `wab` → `deletedMedia` (DB version 2, upgrade keeps `deleted`). Media keys are held in memory only; the `deleted` store gets only display info (`mediaInfo`, `mediaState`, `sender`, `mediaBytes`).
- Block: image/sticker as `<img>` (max 320px), video/GIF as `<video controls>` (GIF muted/looping), ptt/audio as `<audio controls>`, document as a file chip (name + size), plus a **Download** link `deleted_<sender>_<YYYY-MM-DD_HH-mm>.<ext>` (sender = contact name, else number; date = message time; extension from the document's own name, else from the mime type). Clicks inside our media don't reach WhatsApp's row handlers. Object URLs are made when a block shows and revoked when it leaves the page or F6 is switched off.
- Fallbacks: no media fields, file > 100 MB, download error or no downloader → "Media no longer available" under the old thumbnail/caption. A download interrupted by a reload, or a blob removed by the cap, shows the same text.
- Cap: 200 MB or 300 items, oldest removed first. Writes, cap checks and clearing go through one serial queue, so the cap holds when many deletes arrive at once. A quota error keeps the media for this page only and the panel says "Storage full".
- Panel (`settings.js`): `restoreDeletedMedia` (bool, default on, child of F6); `clearDeletedStorage` action row "Deleted-message storage" placed right under F6 (top-level, so it works while F6 is off), with a live usage line ("N deleted messages · media: X items, Y MB of 200 MB") and a **Clear** button that asks first. Clear removes both stores; messages cleared in this page are not restored again by the visible-rows fallback.
- Generic additions: `__wab.reportInfo(key, text)` in `page/bridge.js` (info line under a panel row, replayed on `hello`), `confirm` on action entries, `.wab-row-info` style. `HOOK_POINTS.mediaDownload` in `page/wa.js`. `restoreDeletedMedia` is reported unavailable if the downloader isn't found; text restore keeps working.
- View-once is still skipped (TASK-021). Album items are separate messages, so only the deleted one is kept. Admin revokes aren't `fromMe`, so they are restored.

### Verified (mock page in the built-in browser, real IndexedDB/DOM, real `bridge.js` + `wa.js` + `deleted.js`, fake module system)
- Revoke flow as seen live in BUG-006 (id changes, media fields cleared, then `type` → `revoked`): image, document, voice note (`audio/ogg; codecs=opus` → `.ogg`), video, sticker (`.webp`) downloaded once each and shown/playable; 150 MB video skipped → "Media no longer available"; text message unchanged; filenames correct.
- Reload: records and blobs come back and show; `deleted` store holds no media keys or thumbnails.
- Download error → fallback text. Media switch off → no download, old display. Downloader missing → `restoreDeletedMedia` unavailable with a reason, text restore works.
- Cap: 305 deletes in a burst → exactly 300 kept, the 5 oldest show "Media no longer available", usage line correct. Clear → both stores empty, blocks removed, nothing comes back, result "Cleared 307 messages and 300 media files (600 KB)".
- v1 database (TASK-007) upgraded to v2 with its record intact.
- Panel mock (real `settings.js`, `chrome.storage` shim): sub-option under F6 (disabled while F6 off), storage row right after it, usage line shown, Clear declined → nothing sent, accepted → action runs and shows its result. No console errors.

### Not verified (needs the owner, logged in, with a second phone)
- That this WhatsApp build has `WAWebDownloadManager.downloadManager.downloadAndMaybeDecrypt` with that call shape, and that media models carry these field names. Quick check in WhatsApp's console: `await __wab.wa.ready; __wab.wa.check().mediaDownload` → should be `true`.
- That the CDN still serves media after a delete-for-everyone, and every acceptance item below with real messages.

### Acceptance (live) — pending
- [ ] Image, video, voice note and document each: sent, then deleted for everyone → visible/playable in the red block and downloadable.
- [ ] Still there after reload; panel shows usage; Clear removes it.
- [ ] Media not fetchable → falls back cleanly with "Media no longer available".
- [ ] Switch off → no new media kept (text restore unaffected).
- [ ] No console errors.
