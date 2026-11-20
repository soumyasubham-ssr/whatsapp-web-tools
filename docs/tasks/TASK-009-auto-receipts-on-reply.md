# TASK-009 — Auto-send receipts on reply (F8)

| Field | Value |
|---|---|
| Status | Built — mock-tested with F3; no live test with a second phone recorded |
| Feature | F8 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings key | `autoReceiptOnReply` (default **true**) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-002, TASK-003, **TASK-004** (uses its pending-receipts queue) |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files are in `extension/`. Read [PROJECT.md](../PROJECT.md) and **[WA_INTERNALS.md](../WA_INTERNALS.md)**. F3 ([TASK-004](TASK-004-block-read-receipts.md)) holds back read receipts while `blockReadReceipts` is on and exposes `window.__wab.receipts = { pendingFor(chatId), sendPending(chatId) }`. Page scripts use `window.__wab.settings` / `onSettings` / `reportStatus` (TASK-002) and `window.__wab.wa` (TASK-003).

New file: `extension/page/auto-receipts.js` (MAIN world, after `page/read-receipts.js`), or add to `page/read-receipts.js` if that's clearly simpler — record the choice.

## What

While on, when you **send** a message in a chat, the read receipts F3 held back for that chat are sent automatically — replying means you've read it. Owner's description: "Automatically mark messages as read when replying in a chat".

## Why

Avoids the odd situation where you reply but the other person still sees grey ticks on their messages.

## Expected behaviour

1. Only matters when `blockReadReceipts` is on. If F3 is off, this does nothing.
2. `autoReceiptOnReply` on + you send a message (text, media, voice note, sticker, reaction? — decide and record; at minimum text/media/voice) in chat X → `__wab.receipts.sendPending(X)` → the other side sees blue ticks on the messages you'd opened; F3's "Mark as read" button for chat X disappears.
3. Off → sending does not release held receipts.
4. Hook not found (no "message sent" event) → `reportStatus('autoReceiptOnReply', false, reason)`.

## Implementation requirements

- Detect "user sent a message in chat X" via a hook/event from WA_INTERNALS.md (preferred) — not by watching the DOM send button, which misses Enter-to-send and media sends.
- Check both settings at the moment of sending. Fail open.

## Edge cases

- Forwarding a message to several chats → release receipts only for chats you actually had opened (pending queue already handles this).
- Reply sent from the phone, not WhatsApp Web → out of scope (record).
- Group chats.

## Acceptance criteria (second phone/account needed)

- [ ] F3 on, F8 on: open a chat with new messages (grey ticks), reply → sender sees blue ticks within a few seconds.
- [ ] F3 on, F8 off: reply → ticks stay grey.
- [ ] F3 off: no change in behaviour.
- [ ] No console errors. WA_INTERNALS.md, PROJECT.md, REQUIREMENTS.md status, CHANGELOG updated; manifest version bumped.

## Result (Coder fills in)

**2026-11-18 — Coder.** Version 0.9.0.

**Choice: separate file**, [`extension/page/auto-receipts.js`](../../extension/page/auto-receipts.js) (MAIN world, right after `page/read-receipts.js`). It only uses F3's public `window.__wab.receipts`, so the two features stay apart.

**How it works:**
- "You sent a message" = `wa.onNewMessage` (new model in `WAWebCollections.Msg`) with `id.fromMe === true`. Not the DOM send button, so Enter, the button, media, voice notes and stickers are all caught.
- **Counts as a reply:** types `chat`, `image`, `video`, `gif`, `ptt`, `audio`, `document`, `sticker`, `location`, `vcard`, `multi_vcard`, `poll_creation`.
- **Doesn't count:** reactions (not added to the message store as messages) and system/protocol types.
- At that moment both `blockReadReceipts` and `autoReceiptOnReply` are checked. If both are on and F3 holds receipts for `id.remote`, it calls `__wab.receipts.sendPending(chatId)`. F3's "Mark as read" button then hides by itself.
- **Forwarding** to several chats releases receipts only for chats with held receipts (the queue decides).
- **Phone replies:** messages you send from your phone also arrive as `fromMe` and release that chat's held receipts. Accepted: you replied, so you've read it; the task lists phone replies as out of scope.
- **Unavailable:** no message events / store, or no F3 queue → `reportStatus('autoReceiptOnReply', false, reason)`.

**Tested (Node, mocked module, running together with the real `read-receipts.js`):**
- An incoming message and a system message release nothing. Your reply in chat X sends X's held read receipt only; the group's stays held.
- F8 off → nothing sent. F3 off → nothing sent. Back on, a sticker in the group → the group's receipt is sent. Both features reported available. `node --check` OK.

**Not verified live.** Please check, and record here:
1. Acceptance criteria above.
2. Risk: F3 keys its queue by the receipt's `e.to`, and F8 looks it up by the sent message's `id.remote`. If WhatsApp uses different id forms for the two (e.g. a `@lid` id vs a `@c.us` phone id), nothing is released. Symptom: you reply and the "Mark as read" button stays. Fix: key both by the chat model's id.
