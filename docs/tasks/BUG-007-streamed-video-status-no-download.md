# BUG-007 — Video status on first view: Download button stuck on "Loading…"

| Field | Value |
|---|---|
| Status | Fixed (hint only) — v0.11.3; fix not yet seen live |
| Severity | Low (button unusable, no explanation) |
| Feature | F9 Allow status downloading ([TASK-010](TASK-010-status-download.md)) |
| Found by | Coder, live test during [TASK-012](TASK-012-waincognito-review.md) with the owner's second phone, 2026-11-18 |

## What

The first time a video status is opened, WhatsApp plays it from `https://web.whatsapp.com/stream/video?…` (served by its service worker), not from a `blob:` URL. F9 only downloads `blob:` sources, so the button stayed disabled with the tooltip "Loading…" for the whole video. Opening the same status a second time gives a complete `blob:` (live: 2.2 MB `video/mp4`, valid `ftyp` header), and the button then works. WAIncognito handles this the same way ("Please re-open the status to download").

## Reproduce

Second phone posts a video status. On WhatsApp Web open it once → button disabled "Loading…" throughout. Open it again → button enabled, saves a valid `.mp4`.

## Fix

`status-download.js`: when the video's source is a `/stream/` URL, the disabled button's tooltip and accessible name say "Streaming video: open this status again to download it" (cursor: help). Downloading the stream URL directly was not tried: unverified, and the second view already gives the complete file.

## Verified

- Live: stream source on the first view; `blob:` on the second; download from the second view saved a valid `.mp4` to the Downloads folder.
- The new tooltip: syntax-checked only (needs the next extension reload and a fresh video status).
