# BUG-008 — Deleted media is never restored: WhatsApp's downloader rejects our call

| Field | Value |
|---|---|
| Status | Fixed — v0.19.1; download call verified live; full delete-for-everyone flow still needs the owner's second phone |
| Severity | High (F12 does nothing useful: every deleted photo/video/voice note shows "Media no longer available") |
| Feature | F12 Restore deleted media ([TASK-013](TASK-013-restore-deleted-media.md)) |
| Found by | Coder, live probe during [TASK-020](TASK-020-export-chat-history.md), 2026-11-19 |

## What

`page/deleted.js` downloads a deleted message's media with
`WAWebDownloadManager.downloadManager.downloadAndMaybeDecrypt({ directPath, mediaKey, encFilehash, filehash, type, signal })`.
In WhatsApp Web 2.3000.x this function also needs:

- `downloadQpl` — a performance-logger object. Without it the call throws `Cannot read properties of undefined (reading 'addAnnotations')` before any download.
- `mimetype` — without it the call throws `Unexpected mimetype application/octet-stream for media type image`.

WhatsApp's own call passes both (plus `mediaKeyTimestamp`). TASK-013 took the call shape from the WAIncognito reference and only mock-tested it, so this never showed.

## Reproduce

On the live page, for any recent photo message `m`:
`downloadManager.downloadAndMaybeDecrypt({ directPath: m.directPath, mediaKey: m.mediaKey, encFilehash: m.encFilehash, filehash: m.filehash, type: m.type, signal })`
→ rejects ("addAnnotations"). Add `downloadQpl` (a no-op object) → rejects ("Unexpected mimetype…"). Add `mimetype: m.mimetype` → resolves with the full file (150 KB image in 14 ms, live).

Expected: F12 keeps the deleted media. Actual: the download always fails, so `deleted.js` marks it "gone".

## Fix

`page/deleted.js` (2026-11-19, Coder):
- `mediaOf()` now also copies `mimetype`, `mediaKeyTimestamp` and WhatsApp's own `msg.type` (`'video'` for GIFs, not our `'gif'`) into the in-memory download keys.
- `fetchMedia()` passes `mimetype` (falling back to the stored media info / type default) and `downloadQpl: NOOP_QPL`, a Proxy whose every method is a no-op.
- Version 0.19.1.

## Verified

- Live (owner's WhatsApp, read-only, downloads kept in memory): the fixed key building and call, copied into the page, downloaded real recent media byte-exact — image 100,826 B, video 2,348,419 B, document 3,553,113 B. The old call shape on the same message still rejects ("addAnnotations"), confirming the cause.
- Not verified: the whole F12 flow (a contact deletes a photo/voice note for everyone → red block shows it). Needs the owner's second phone. Voice notes, stickers and audio had no recent sample to download.
