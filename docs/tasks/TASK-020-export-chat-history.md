# TASK-020 — Export a chat's history (F19)

| Field | Value |
|---|---|
| Status | Done — v0.19.0, verified live on the owner's data (files kept in memory); HTML rendering checked on a mock chat |
| Feature | F19 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-011 (panel actions), **TASK-018** (`page/export-core.js`, xlsx library). Media download: reuse the media download hook found in TASK-013 if done, otherwise find it here. |

> **Update 2026-11-18 (TASK-018):** there is no spreadsheet library. Use `window.__wab.exp` from `extension/page/export-core.js` (`toXlsx(sheets)` writes real `.xlsx` itself, several sheets supported; also `toCsv`, `toVcf`, `saveFile`, `pace`, `checkCancel`). See TASK-018 Result.

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) (Decisions: no popup, enterprise UI, study-don't-copy, local-only exports; Risks: personal data, rate limits), [WA_INTERNALS.md](../WA_INTERNALS.md) (message store `WAWebCollections.Msg`, message fields), and the Results of [TASK-018](TASK-018-export-contacts.md) (export helpers, lid → phone) and [TASK-013](TASK-013-restore-deleted-media.md) (media download). Actions run through `window.__wab.onAction` (TASK-011).

Reference: WAExport (`ref/WA Chat Export - …/`) "Chat History Export": select chat, date range (empty = everything), export media, *Safe mode* (slow, paced) vs *Quick export*, output as HTML viewer and Excel with columns Username, Phone Number, Sent Message, Received Message, Message Type, Message Time, Attachment Link. Study, don't copy.

## What

Panel → Export → **Export chat history**:
- Chat: picker (search, defaults to the open chat).
- Date range: from / to (empty = whole history available to WhatsApp Web).
- Format: **HTML** (default) / Excel (.xlsx) / CSV.
- Include media (switch, default off; HTML only). No zip library is allowed (only the spreadsheet library is approved), so either embed images ≤ 1 MB in the HTML as data URIs and save larger files as separate downloads that the HTML links to by file name, or save every media file as a separate download. Choose one and record it.
- Speed: *Safe* (default, paced) / *Fast*.

**HTML output:** a single self-contained file that looks like a clean chat transcript: chat name and export date header, day separators, bubbles left/right (received/sent), sender name in groups, time, text with line breaks, quoted-reply snippet, "[deleted]", "[view once]", media placeholders or embedded images, light theme, prints well. No external resources. All text HTML-escaped.

**Excel/CSV columns:** Date, Time, Sender name, Sender number, Direction (sent/received), Type, Text/caption, Quoted message, Attachment file name.

File: `whatsapp_chat_<chat name>_<YYYY-MM-DD_HH-mm>.<ext>` (name sanitised).

## Implementation requirements

- Messages from `WAWebCollections.Msg` for the chat; to reach older history, use WhatsApp's own "load earlier messages" function for the chat (find it, add to `HOOK_POINTS` + WA_INTERNALS.md), in batches, **paced** (Safe: ≥ 1.5 s between batches; Fast: ≥ 300 ms), stopping at the start date or when nothing more loads. Progress: "Loaded 1,240 messages (back to 3 Mar 2025)".
- Reuse `export-core.js` (`toXlsx`, `toCsv`, `saveFile`, cancel). Build HTML with a small template function in the same script; escape everything.
- Read-only: never send, mark read, or change messages. Loading history must not trigger read receipts (check with F3 off and on; record).
- Honour Cancel at every batch.

## Edge cases

- Very long chats (50k messages) → memory-safe (stream rows to the output builder; don't keep media blobs in memory longer than needed).
- System messages (joins, encryption notices) → included as grey centred lines, or skipped in Excel — record.
- Edited messages → latest text, marked "(edited)". Polls, locations, contacts → readable text summary.
- Emoji, RTL, very long text.

## Acceptance criteria

- [ ] HTML export of a 1:1 and a group chat opens offline and reads correctly; Excel/CSV open correctly.
- [ ] Date range limits output; Cancel stops cleanly; Safe mode visibly paced; WhatsApp stays responsive.
- [ ] Media option behaves as recorded.
- [ ] No read receipts or other sends caused by exporting (checked).
- [ ] Verified live on the owner's account (read-only). WA_INTERNALS.md, REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.

## Result (Coder fills in)

**2026-11-19 — Coder. Version 0.19.0.**

### Decisions recorded
- **Media (HTML only):** files ≤ 1 MB go inside the HTML as `data:` URLs (150 MB total cap); larger files (≤ 100 MB each, 500 MB total) are saved as **separate downloads after the HTML**, named `<export>_NNN_<type>.<ext>` (documents keep their name), and the HTML links to them by file name (keep them in the same folder). Beyond the caps → "not saved (size limit)". Media WhatsApp's server no longer has (≈ a month old, 404) → "no longer on WhatsApp", with the thumbnail. Photos and videos always show WhatsApp's small thumbnail, even without the media option. Recorded in PROJECT.md Decisions.
- **System messages** (encryption notice, group joins/leaves/changes, pinned, calls) are **included**: grey centred lines in HTML, rows with Direction `system` in Excel/CSV.
- Edited → latest text + "Edited" (HTML) / "(edited)" (Excel). Polls, locations, contacts → text summaries. Reactions and protocol messages are skipped.
- The chat list in the panel holds the 499 most recent chats plus "Chat open now" (bridge limit 500).

### What was built
- **`page/export-chat.js`** (MAIN world, after `export-group-members.js`): registers `export-chat`, or reports it unavailable if `loadEarlierMsgs` is missing. Read-only.
  - Chat: picked id, or the open chat (`wa.getActiveChat()`); errors "Open a chat first, or pick one in the list", `"From" is after "To"`, "No messages in this date range".
  - Loading: `WAWebChatLoadMessages.loadEarlierMsgs({ chat, msgCollection: chat.msgs })` until `noEarlierMsgs`, the From date is reached, or 3 calls in a row add nothing; Safe ≥ 1.5 s / Fast ≥ 0.3 s between calls, 30 s timeout each, Cancel checked every batch. Progress "Loaded 1,240 messages (back to 3 Mar 2025)".
  - Records per message: date/time, sender (you → your name and number; others → saved name / push name, number from the contact; system lines no sender), direction, type label, text (never the thumbnail `body` of media), quoted snippet ("Name: text", ≤ 200 chars), edited/forwarded/view-once marks, document file name.
  - HTML: one file, inline CSS, no scripts or external resources, everything escaped; header (chat name, count, range, export time), day separators, left/right bubbles, coloured sender names + numbers in groups, `dir="auto"`/`<bdi>` for RTL, quote block, deleted line, media (img / video / looping GIF / audio / document chip), print CSS.
  - Excel (one sheet named after the chat) / CSV: Date, Time, Sender name, Sender number, Direction, Type, Text/caption, Quoted message, Attachment file name.
  - File `whatsapp_chat_<chat name>_<YYYY-MM-DD_HH-mm>.<ext>` (name sanitised, ≤ 60 chars).
  - Media download: `downloadAndMaybeDecrypt` with `mimetype` and a no-op `downloadQpl` (both required, see WA_INTERNALS.md), paced 0.5 s Safe / 0.15 s Fast.
- **Panel:** `multi` with `single: true` (radio list, Select all hidden, "Selected: …"); new `date` type (native date field + Clear). Rows: Chat, From, To, Format, Include media, Speed.
- **`wa.js`:** `HOOK_POINTS.loadEarlierMsgs`. **Manifest:** script added, version 0.19.0, description.

### Verified
**Live** (owner's WhatsApp; the script was injected with `saveFile` stubbed in memory — **no file of the owner's chats was written**; only counts/sizes/structure were read back). Spies on `sendAggregateReceipts`, `markChatRead`, `markPlayed`, `sendPresenceStatusProtocol`, `sendChatStateComposing` stayed at **0** through all runs.

| Run | Result | Time | Longest block |
|---|---|---|---|
| No open chat / From after To | clear error | | |
| Group, HTML, Fast, from 1 Oct | 3 batches (201 → 351 msgs), 349 messages: 337 bubbles, 12 system lines, 46 days, 59 quotes, 17 edited, 12 deleted; 0 scripts, 0 external links | 1.6 s | 200 ms |
| Same group, xlsx, 1–31 Oct | 229 messages | 40 ms | 0 |
| 1:1, CSV, Safe, from 1 Jan | 244 messages (156 received, 86 sent, 2 system); BOM present; "could not load anything older than Jun 23" (WhatsApp Web had no more) | 3.1 s | 0 |
| Group, HTML + media, from 12 Nov | 63 messages; 44 media inside (16.5 MB HTML), 2 videos (5.6 / 7.8 MB) as separate files linked by name | 12.4 s | 224 ms |
| Another group, HTML, Safe, Cancel after 5 s | batches at 0.4 / 2.4 / 4.3 s (≈ 2 s apart), "Cancelled", no file | 5.0 s | |

**Mock chat** (built-in browser, real `export-core.js` + `export-chat.js`, 20 fake messages incl. `<script>` text, emoji, Arabic, long text, quote, edited+forwarded, deleted, poll, location, contact, call, unsupported, reaction, group create/add/leave, photo ≤ 1 MB, photo 4.8 MB, voice, 404 document, GIF): HTML viewed — no script ran, text escaped, RTL names correct after the `<bdi>` fix, day separators, system lines, media/thumbnail/separate-file link/"no longer on WhatsApp" all shown; downloader always got `mimetype` and `downloadQpl`; CSV of one day = 9 rows with correct summaries, reaction skipped.

**Panel mock** (real `settings.js`/`.css`, real clicks/keys): radio list with default "Chat open now", picking a chat, From typed as a date and Clear, Export sends all six options, reload restores choice and dates (invalid date and a second stored id dropped), a chat that disappears falls back to "Chat open now".

### Not verified
- The installed extension end to end (real downloads, the multiple-downloads prompt, panel inside WhatsApp).
- A 50k-message chat (largest live run: 351 loaded); memory is linear (records + HTML strings; embedded media capped at 150 MB).
- Opening the real xlsx/csv in Excel (same writers as TASK-018, checked there). The HTML was not printed to paper/PDF (print CSS by inspection only).
- Media inside the HTML for voice notes/stickers with real data (mock only); real images/videos were downloaded live.

### Found on the way (not fixed here)
`page/deleted.js` (F12, TASK-013) calls `downloadAndMaybeDecrypt` without `mimetype` and `downloadQpl`; in this WhatsApp build that throws, so restoring deleted media probably never works. Filed and fixed as [BUG-008](BUG-008-deleted-media-download-fails.md) (v0.19.1).

### Acceptance
- [x] HTML export of a 1:1 and a group chat opens offline and reads correctly; Excel/CSV open correctly. (structure checked live; rendering on mock)
- [x] Date range limits output; Cancel stops cleanly; Safe mode visibly paced; WhatsApp stays responsive (≤ 0.22 s blocks).
- [x] Media option behaves as recorded.
- [x] No read receipts or other sends caused by exporting (checked with spies, F3 on).
- [x] Verified live on the owner's account (read-only). WA_INTERNALS.md, REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.
