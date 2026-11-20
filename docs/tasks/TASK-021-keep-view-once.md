# TASK-021 — Keep view-once messages (F11)

| Field | Value |
|---|---|
| Status | Built, v0.22.0 — mock-tested, download path verified live; real view-once test with a second phone pending (owner) |
| Feature | F11 in [REQUIREMENTS.md](../REQUIREMENTS.md) — owner approved building it on 2026-11-18, aware of the risk |
| Settings key | `keepViewOnce` — bool, default **false**, Messages section. Description: "Lets you open view-once photos, videos and voice messages again and save them. The sender is not told." |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-011 (panel), TASK-013 (media download hook + `wab` IndexedDB media store), TASK-007/BUG-003 (`page/deleted.js` message copies) |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) (Risks: view-once goes against the sender's choice and WhatsApp's Terms — owner accepted; Decisions: study-don't-copy) and [WA_INTERNALS.md](../WA_INTERNALS.md). Page scripts use `window.__wab.wa` and the TASK-013 media download helper.

A "view once" message can be opened a single time; after that WhatsApp shows "Opened" and drops the media. WhatsApp Web sometimes refuses to show view-once media at all ("open it on your phone").

Reference: WAIncognito (`ref/WAIncognito - Incognito for WhatsApp™/core/interception.js` → `interceptViewOnceMessages`) catches `viewOnceMessageV2` / `viewOnceMessageV2Extension` (image, video, audio) at the protocol level and keeps the media. We work with WhatsApp's message models instead (`isViewOnce`, media fields such as `directPath`, `mediaKey`, `mimetype`). Study, don't copy.

## What

While `keepViewOnce` is on, when a view-once photo/video/voice message arrives in WhatsApp Web, download and keep its media immediately (before it is opened). In the chat, the view-once bubble gets a small extra line "View-once · kept" with **View** (opens our own viewer: image, video or audio player) and **Download**. This works even after the message was opened (on phone or web) and after a reload.

## Implementation requirements

- Detect view-once on new incoming messages (`wa.onNewMessage`, `msg.isViewOnce` or the type the live page shows — verify and record in WA_INTERNALS.md).
- Download with the TASK-013 helper while the media fields are still present; store in the `wab` IndexedDB media store with a `kind: 'view-once'` marker, counted in the same storage cap and cleared by the same "Clear storage" action (TASK-013) — update its label to "Clear kept media".
- Must **not** mark the message as opened or send any receipt (check with a second phone: the sender still sees it unopened).
- Viewer: our own modal (focus trap, Escape closes, light/dark), no third-party library.
- If the hook/fields aren't found → `reportStatus('keepViewOnce', false, reason)`.

## Edge cases

- View-once arriving while WhatsApp Web is closed → can't be kept (record); media expired on the server → "No longer available".
- Your own sent view-once → ignore.
- Group view-once.

## Acceptance criteria (second phone needed)

- [ ] Photo, video and voice view-once: kept on arrival; View/Download work; still there after reload and after opening it on the phone.
- [ ] Sender still sees the message as unopened until you open it the normal way.
- [ ] Switch off → nothing new kept.
- [ ] No console errors. WA_INTERNALS.md, PROJECT.md (storage), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump. Result states what was verified live.

## Result (Coder fills in)

**2026-11-19, Coder — v0.22.0.** New `extension/page/view-once.js` (MAIN world) + `extension/view-once.css`; `settings.js`: `keepViewOnce` (off) in Chats → Messages, and the shared storage row is now "Saved messages and media" with the button **Clear kept media** (its confirm mentions view-once); manifest lists both files after `page/deleted.js`.

- **Detect:** message store `add` + `change:directPath` / `change:mediaKey` (media fields can arrive after `add`), and a scan of already-loaded messages when the page starts or the switch is turned on. View-once = `msg.isViewOnce` (field present in this WhatsApp build, WA_INTERNALS) or a `view_once…` type; incoming only; types image, video, ptt, audio.
- **Keep:** WhatsApp's `downloadAndMaybeDecrypt` with the same arguments F12 uses (mimetype, `downloadQpl` no-op, BUG-008), stored in IndexedDB `wab` → `deletedMedia` as `{ id: 'vo_<msgId>', kind: 'view-once', blob, mime, bytes, savedAt, type, chatId, sender, t }`. Same 200 MB / 300 item cap (oldest of either kind removed first; this script enforces it after its own writes, F12 after its own) and cleared by the same panel action. Files over 100 MB are not kept. Storage full → kept for this page only.
- **No receipt:** we never call WhatsApp's open/`markPlayed` path. WhatsApp counts a view-once as opened when its ack becomes PLAYED (`WAWebViewOnceState.isViewedFor`, read live); only the download is called.
- **UI:** a green line under the bubble, "View-once · kept" with **View** (own modal on the F13 modal styles: photo / video / audio player, Download, Close; focus trap, Escape and backdrop close, focus returns) and **Download** (`view-once_<sender>_<date>.<ext>`). Other states: "keeping…", "WhatsApp Web did not receive this media" (no media keys; updates if they arrive later), "could not be kept" (reason as tooltip), "no longer available" (cleared or pushed out by the cap). Switch off → lines removed, nothing new kept; kept media stays until cleared.

**Verified live (owner's WhatsApp, read-only):** no view-once message was loaded, so the download path was checked on a normal incoming photo: same call → 133 KB JPEG in 125 ms, written to and read back from `deletedMedia` (then deleted), message ack unchanged (3 before and after). `WAWebViewOnceState` exports read (expire after 14 days, viewed = PLAYED).

**Verified on a mock page** (fake message store + downloader, the real script): view-once photo kept → line + View/Download; voice without keys → "did not receive" → keys arrive → kept; normal and own messages ignored; viewer opens (dialog role, label, 320 px image, file name), Escape closes and focus returns to View; switch off removes lines; after reload both items show from IndexedDB; after clearing the store, View → "no longer available"; viewer fits the window; no console errors.

**Not verified (second phone needed):** whether WhatsApp Web receives view-once media keys at all in this build (if not, the line says so and nothing can be kept); that the sender still sees "unopened"; video and voice view-once; group view-once; F3 interplay.
