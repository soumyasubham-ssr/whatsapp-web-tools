# BUG-004 — Voice-note "played" receipts are sent although F3 is on

| Field | Value |
|---|---|
| Status | Fixed — v0.11.1, **verified live** with the owner's second phone (2026-11-18) |
| Severity | High (privacy leak: the sender sees the blue microphone) |
| Feature | F3 Don't send read confirmations ([TASK-004](TASK-004-block-read-receipts.md)) |
| Found by | Coder, [TASK-012](TASK-012-waincognito-review.md) review against WAIncognito, 2026-11-18 |

## What

F3 holds `read` and `played` receipts inside `WAWebSendReceiptJobCommon.sendAggregateReceipts`. Voice notes (and view-once media) don't use that function. Playing one runs `WAWebMarkPlayedMsgAction.markPlayed(msg)` → `WAWebSendPlayedReceiptJob(msg, chatId)`, which builds its own `<receipt type="played">` stanza and sends it straight to the server.

Found by reading WhatsApp's loaded code in the owner's live WhatsApp Web (2026-11-18): the only modules that call `sendAggregateReceipts` are the read/delivery/dangling/history jobs; `WAWebSendPlayedReceiptJob` builds `wap("receipt", {type: PLAYED…})` itself and is used only by `WAWebMarkPlayedMsgAction`.

## Reproduce

1. F3 on. From a second phone, send a voice note to this account.
2. Open the chat on WhatsApp Web and play the voice note.

**Expected:** the sender's microphone stays grey/green (not played) until "Mark as read".
**Actual (inferred from the code path; not observed with a second phone):** the sender sees it as played.

## Fix

`page/read-receipts.js` also hooks `WAWebMarkPlayedMsgAction.markPlayed(msg)` (HOOK_POINTS `markPlayed`). While F3 is on, an incoming (not `fromMe`, not channel) message's `markPlayed` call is queued under its chat id (`msg.id.remote`, same form as `chat.id`, checked live on 1,100 messages) instead of running. "Mark as read" (and F8 on reply) runs the held calls with WhatsApp's original function, which sends the receipt and marks the note played locally. The voice note itself plays normally. View-once media goes through the same function, so its "opened" receipt is held too.

If the hook point is missing, only voice-note holding is skipped (logged once); text read receipts keep working.

## Verified

- Live (read-only): hook point exists (`markPlayed`, `canMarkPlayed`, `canMarkPlayedFor` exports) and is looked up at call time (`o("WAWebMarkPlayedMsgAction")`).
- Mock: wrapper queues the call, `pendingFor()` counts it, `sendPending()` runs WhatsApp's original once.
- **Live (second phone, 2026-11-18):** played the note on Web → phone showed grey ticks and an unplayed microphone; no `played` stanza left the browser. "Mark as read" → `played` sent, phone showed blue + played.
