# TASK-012 — Review F3–F9 against WAIncognito and fix gaps

| Field | Value |
|---|---|
| Status | Done (verified live with a second phone) — v0.11.3 |
| Feature | "Review of F3–F9 against WAIncognito" in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder (QA discipline: file a BUG-NNN for each real defect found, then fix it) |
| Depends on | TASK-011 (panel). Read BUG-002 and BUG-003 first — two gaps are already fixed. |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md), **[WA_INTERNALS.md](../WA_INTERNALS.md)** and the Result sections of TASK-004 … TASK-010.

Our features F3–F9 copy the toggles of the Chrome extension **WAIncognito**, whose unpacked source is in `ref/WAIncognito - Incognito for WhatsApp™/` (study it, **don't copy code** — PROJECT.md Decisions). It works at a lower level than we do: it hooks WhatsApp's WebSocket, decrypts stanzas (`core/node_handler.js`, `core/interception.js`, `core/multi_device.js`) and blocks or edits them. We hook WhatsApp's own JS functions instead (`page/wa.js` → `__wab.wa.hook`). The owner asked to "go through it again to improve our extension and remove any issues".

Our files: `page/read-receipts.js` (F3), `page/presence.js` (F4), `page/typing.js` (F5), `page/deleted.js` (F6), `page/device.js` (F7), `page/auto-receipts.js` (F8), `status-download.js` (F9).

## What

For each of F3–F9: compare what WAIncognito covers with what ours covers, test ours live where possible, and fix real gaps. Known starting points:

1. **F3 read receipts** — WAIncognito also blocks receipts sent on reconnect / history sync and handles status "viewed" separately; it shows a per-chat "Mark as read?" flow and blinks the unread counter (UI parts are TASK-014, not here). Check: are `read` receipts ever sent through a path other than `sendAggregateReceipts` (e.g. `WAWebSendReadReceiptJob.markChatRead` direct sends, `sendConversationSeen`)? Does a held receipt get retried by WhatsApp later? Are `played` receipts for voice notes held? Is the chat id used for the queue (`e.to`) the same form (`@lid` vs `@c.us`) as `msg.id.remote` used by F8?
2. **F4 presence** — WAIncognito blocks `available` presence nodes at the socket. Check whether WhatsApp sends `available` through any path besides `sendPresenceAvailable` (on reconnect, on sending a message, periodically).
3. **F5 typing** — check edge paths (reply, edit, media caption, voice recording start).
4. **F6 deleted** — re-test after BUG-003 with a real delete; compare with WAIncognito, which blocks the revoke stanza entirely and saves the original in IndexedDB.
5. **F7 device** — re-test after BUG-002; WAIncognito's rule is "participant JID has `:0@` or no `:` → phone, else computer" — ours uses `senderWithDevice.device`; confirm on group messages.
6. **F8 auto receipts** — confirm the chat-id form risk from TASK-009 Result.
7. **F9 status download** — compare with WAIncognito `core/status_download.js` (how it finds the media and names the file); confirm video statuses save.

## Implementation requirements

- Read-only research in the owner's live WhatsApp is fine; anything that sends (opening chats with unread messages, playing voice notes) needs the owner's test chat with a second phone — ask first.
- File each confirmed defect as `docs/tasks/BUG-NNN-<slug>.md` (what, repro, expected vs actual, severity), then fix with the smallest correct change. Don't add features that belong to TASK-013/014.
- Record every finding (gap or "already equivalent") in a table in this task's Result and update WA_INTERNALS.md where hook knowledge changes.

## Acceptance criteria

- [x] A comparison table (feature × what WAIncognito does × what we do × verdict) in the Result.
- [x] Each real gap has a BUG file and a fix, or a written reason why not.
- [x] Every fix states what was verified live vs mock-tested.
- [x] WA_INTERNALS.md, REQUIREMENTS.md statuses, CHANGELOG updated; manifest patch version bump if code changed.

## Result (Coder fills in)

**Done 2026-11-18, version 0.11.1.** Method: read WAIncognito 2.6.1 (`core/node_handler.js`, `interception.js`, `status_download.js`), then in the owner's live WhatsApp Web (read-only, nothing sent, no chat opened) fetched WhatsApp's 57 loaded scripts, split them into ~13,400 modules and listed **every module that builds or calls** the receipt, presence and chat-state senders. Caveat: lazily loaded bundles that weren't loaded at the time are not covered.

| Feature | WAIncognito | Ours (before) | Verdict |
|---|---|---|---|
| F3 read receipts | Blocks outgoing `read`, `receipt type=read/read-self`, and `played` in "blocked" chats at the socket; clears WhatsApp's pending acks. | Holds `read`/`played` in `sendAggregateReceipts`; lets `read-self` through (syncs own phone). | **Gap → [BUG-004](BUG-004-voice-note-played-receipt-leaks.md):** voice notes / view-once send `played` via `WAWebMarkPlayedMsgAction.markPlayed` → `WAWebSendPlayedReceiptJob`, which builds its own stanza. **Fixed.** All other read paths (`WAWebSendReadReceiptJob` chat + status, `WAWebOnlineDanglingReceipts`, `WAWebClearDanglingReceipts`, `WAWebCoexV2SendReceipt`, history sync) call `sendAggregateReceipts` → covered. Not blocking `read-self` is deliberate (it only syncs your own devices). |
| F3 retry / chat id | — | Queue key `e.to`; button matches `chat.id`. | Live: 1,100/1,100 cached messages have `id.remote` equal to their chat's id; 474 of 475 1:1 chats are `@lid`. Same form on both sides → **likely equivalent**. Held receipts live in memory only: after a page reload they are gone (the messages are already marked read locally, so WhatsApp won't resend). Known limit; belongs with TASK-014. |
| F4 online | Blocks `presence type=available` at the socket. | Blocks `WAWebPresenceChatAction.sendPresenceAvailable`. | **Gap → [BUG-005](BUG-005-pushname-presence-leaks-online.md):** `WAWebPushNameSync` sends a name-only presence (no type = available) through `WASendPresenceStatusProtocol`; WAIncognito misses it too. **Fixed** by hooking that single sender. `WAWebStreamModel` (reconnect) uses `sendPresenceAvailable` → already covered. |
| F5 typing | Blocks `presence composing` and `chatstate composing` (recording = composing with audio). | Hooks `WAWebChatStateBridge.sendChatStateComposing/Recording`. | **Equivalent.** `WASendChatStateProtocol` is used only by `WAWebChatStateBridge`; `markComposing`/`markRecording` (compose box, reply, caption, voice) all end there. |
| F6 deleted | Drops the incoming revoke stanza and stores the original in IndexedDB. | Keeps copies of incoming messages, shows the deleted one in red (BUG-003 fix). | **Different by design** (PROJECT.md decision: don't block revokes). Live test found it **broken → [BUG-006](BUG-006-deleted-message-id-changes.md)**: WhatsApp changes the message id on revoke. Fixed and re-tested live. |
| F7 device | Participant JID has `:0@` or no `:` → phone, else computer. | `senderWithDevice.device` (> 0 = Web/Desktop), then id format for Android/iPhone. | **Equivalent, more detail.** Live, 234 group messages: all 48 with device > 0 have Web ids; 5 Web-style ids without a device number show "Phone", the same verdict as WAIncognito's rule. Group `author` ids are `@lid` without a device part, so the JID rule alone would say "phone" for everyone. |
| F8 auto receipts | On an outgoing message to a blocked chat, sends the read receipt for the chat's last received message. | On a new `fromMe` message, releases F3's queue for `msg.id.remote`. | **Equivalent;** chat-id form is the same (see F3). Now also releases held voice-note `played` (BUG-004). |
| F9 status download | Button on `blob:` image/video; for `https://web.whatsapp.com/stream/video…` sources shows "Please re-open the status to download". | Button only for `blob:` sources. | **Gap confirmed live → [BUG-007](BUG-007-streamed-video-status-no-download.md):** first view streams, button stuck on "Loading…". Now says to open the status again. |

### Fixes
- [BUG-004](BUG-004-voice-note-played-receipt-leaks.md) — `page/read-receipts.js` hooks `markPlayed` (incoming only, not channels/status; one entry per message), replayed by "Mark as read" / F8.
- [BUG-005](BUG-005-pushname-presence-leaks-online.md) — `page/presence.js` hooks `WASendPresenceStatusProtocol.sendPresenceStatusProtocol`: while on, `available` is dropped and name-only is sent as `unavailable`.
- [BUG-006](BUG-006-deleted-message-id-changes.md) — `page/deleted.js` finds the copy via `protocolMessageKey.id` (v0.11.2).
- [BUG-007](BUG-007-streamed-video-status-no-download.md) — `status-download.js` explains streamed videos (v0.11.3).
- `page/wa.js` `HOOK_POINTS.presenceProtocol` added. Manifest 0.11.1 → 0.11.3.

### Verified
- Live (read-only): all code paths above; the hook points exist and are looked up at call time.
- Mock (Node, stubbed modules): F4 on → `available` dropped, name-only → `unavailable`, `unavailable` passes; F3 on → incoming voice note held once, own/channel messages pass, `sendPending` replays once; both off → untouched; `wa.check()` reports the new hook points.
- See the live tests below.

### Live tests with the owner's second phone (2026-11-18, v0.11.1 → v0.11.3)

A temporary logger in the page recorded only the *kind* of each outgoing receipt / presence / chat state (never content); removed afterwards.

| Test | Result |
|---|---|
| F3 voice note: open chat, play the note (F3 on) | **Pass.** 2 receipts held (read + played), no `played` stanza sent, note stays unplayed locally; phone: grey ticks, microphone not blue. BUG-004 fix confirmed. |
| F3 "Mark as read" | **Pass.** `receipt:played` sent, note marked played (ack 4); phone: blue ticks + played. |
| F4 switch on, then focus/blur the tab several times | **Pass.** One `unavailable` on switch-on, never `available`; phone never showed "online". |
| F4 reload WhatsApp Web with F4 on (startup + name sync) | **Pass.** Phone never showed "online" during loading (BUG-005 path; whether the name sync fired that time can't be seen from the phone). |
| F5 type in the test chat with F5 on | **Pass.** Only `paused` sent, no `composing`; phone showed no "typing…". Draft cleared afterwards. |
| F6 sender deletes for everyone | **Fail → [BUG-006](BUG-006-deleted-message-id-changes.md)** (WhatsApp changes the message id on revoke). After the fix (v0.11.2): **Pass**, 3 deletes restored in red with the original text, saved in IndexedDB. Limit: messages sent and deleted while no tab is open can't be restored. |
| F3 status view | **Pass.** WhatsApp sends the status "viewed" receipt when you **leave** the status; it was held (no receipt stanza sent). Auto-advancing through other contacts' statuses was held too (7 held). |
| F9 video status | First view is streamed (`/stream/video…`), button stuck on "Loading…" → **[BUG-007](BUG-007-streamed-video-status-no-download.md)**, tooltip fix in v0.11.3. Second view: button enabled, saved a valid `.mp4` (it saved the status on screen at the click, which by then was the next contact's). |
