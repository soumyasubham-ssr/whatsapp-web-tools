# TASK-007 — Restore deleted messages (F6)

| Field | Value |
|---|---|
| Status | Owner reported it not working; fixed in [BUG-003](BUG-003-restore-deleted-not-working.md) (v0.10.1) |
| Feature | F6 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings key | `restoreDeleted` (default false) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-002, TASK-003 |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files are in `extension/`. Read [PROJECT.md](../PROJECT.md) ("Two kinds of scripts", Decisions, Risks) and **[WA_INTERNALS.md](../WA_INTERNALS.md)** (hook points from TASK-003). Page scripts run in the MAIN world and use `window.__wab.settings`, `onSettings`, `reportStatus` (TASK-002 bridge) and `window.__wab.wa` (`ready`, `get`, `hook`, `onNewMessage` — TASK-003).

New files: `extension/page/deleted.js` (MAIN world, after `page/wa.js`) and `extension/deleted.css` (isolated world, for the red styling).

## What

While on, when someone deletes a message "for everyone", you keep seeing the original message, marked in red, instead of "This message was deleted". Owner's description: "Marks deleted messages in red".

## Why

Owner request.

## Expected behaviour

1. Toggle on, chat open or not → a contact deletes a message for everyone → the message stays with its original text (and media thumbnail if still available), shown with a red tint/left border and a small red note "Deleted" (with the deletion time if available).
2. Works for text; for media, keep what WhatsApp had already loaded (thumbnail/caption). If full media can't be kept, show the caption + "media deleted" note. Record what works.
3. Also covers messages deleted while WhatsApp Web was open in the background; after a page reload, restored messages should still show if WhatsApp's local store still has the original (verify) — otherwise keep a local copy (see below).
4. Your own "delete for everyone" behaves normally (don't restore your own deletes).
5. Toggle off → newly deleted messages behave normally. Already restored ones may stay as they are until reload; record.
6. Hook not found → `reportStatus('restoreDeleted', false, reason)`; WhatsApp works normally.

## Implementation requirements

- Use the revoke hook point from WA_INTERNALS.md: either skip applying the revoke while keeping a marker, or keep a copy of the message body before it's replaced.
- If a local copy is needed for reloads: page scripts can't use `chrome.storage`; use IndexedDB in the page origin under a `wab` database name, store only id + chat id + text/caption + time + sender, cap at the last 1,000 deleted messages, and document this in PROJECT.md (it's user message content stored locally — note it in the Risks/Decisions).
- The red marking: add a `wab-deleted` class/attribute to the message bubble in the DOM (find bubbles via stable attributes like `data-id` that contain the message id — verify in the live DOM and record), style in `deleted.css`. Re-apply after WhatsApp re-renders (virtualised list).
- Fail open.

## Edge cases

- Group chats (many senders), replies quoting a deleted message, deleted message that was edited before, "delete for me" (not a revoke — ignore), view-once messages (don't restore; record), status updates deleted (out of scope).
- A deleted message arriving before the original was ever loaded (WhatsApp Web closed) → nothing to restore; normal behaviour.

## Acceptance criteria (second phone/account needed)

- [ ] Toggle on: second account sends text, then deletes for everyone → you still see the text in red with "Deleted".
- [ ] Same for an image with caption (record what's kept).
- [ ] Your own delete-for-everyone works normally.
- [ ] After reload, the restored message still shows (or the Result explains why not).
- [ ] Toggle off: new deletes show "This message was deleted".
- [ ] No console errors. WA_INTERNALS.md, PROJECT.md (incl. local storage of deleted messages), REQUIREMENTS.md status, CHANGELOG updated; manifest version bumped.

## Result (Coder fills in)

**2026-11-18 — Coder.** Version 0.7.0.

**Built:** [`extension/page/deleted.js`](../../extension/page/deleted.js) (MAIN world, after `page/typing.js`) and [`extension/deleted.css`](../../extension/deleted.css) (isolated, CSS-only manifest entry; light + dark).

**Approach: keep a copy, don't block the revoke** (WA_INTERNALS F6). WhatsApp still applies "delete for everyone" normally; we only add our own block next to it.
- **Copying messages:** on install, every message already in `WAWebCollections.Msg` is copied into memory, then each message the store adds. Copies are refreshed on `change:body` / `change:caption`.
  - A copy holds: id, chat id, type, text (`chat` type) or caption, author, time. For media, the base64 thumbnail held in `body` is also kept, if any, under 60 k chars.
  - At most the last 5,000 copies are kept, in memory only.
  - Never copied: your own messages (`id.fromMe`) and view-once messages.
- **Spotting a delete:** a message changes to `type === 'revoked'` (`change:type` event), or a revoked model is added. If a copy exists and the toggle is on, the copy is recorded as deleted. The delete time is `revokeTimestamp`, else the time it was noticed.
- **Showing it:** every `#main [data-id]` row whose `data-id` equals a deleted message id gets the `wab-deleted` class. It also gets our own block: thumbnail (if kept), original text/caption (plain text, never HTML) and a red note "Deleted · Photo at 14:05". Media without a thumbnail says "(media deleted)". It is re-applied by a MutationObserver after WhatsApp re-renders.
- **After reload:** deleted records (without thumbnails) are kept in IndexedDB, database `wab`, store `deleted`, last 1,000 by delete time, and are shown again.
- **Toggle off:** nothing new is recorded and our blocks/classes are removed at once. Saved records stay and show again when switched back on.
- **Unavailable:** message store missing or `ready` rejected → `reportStatus('restoreDeleted', false, reason)`.

**Tested (Node, mocked store + DOM):**
- An incoming text deleted → its row is marked with the text and "Deleted at …". A message loaded before install and then deleted → also restored. Your own delete → untouched.
- Toggle off → markings removed. A delete while off → not restored later. Back on → earlier ones show again. Status reported available. `node --check` OK.
- IndexedDB not exercised (not available in Node).

**Not verified live** (needs the second phone). Please check, and record here:
1. That message rows really carry `data-id` = `id._serialized` in the current DOM. If no red block ever appears, this selector is the first thing to fix (`SEL` at the top of `deleted.js`).
2. That a delete fires `change:type` → `revoked` on the same model, rather than replacing it with a model we don't catch.
3. Text, and image with caption: what is kept (thumbnail?), and where our block sits in the bubble.
4. Restored after reload (IndexedDB); group chats; a reply quoting a deleted message; a message edited before it was deleted (the copy follows `change:body`, so it should show the edited text).
5. Toggle off → new deletes show "This message was deleted" only.
