# BUG-006 — Restore deleted messages never finds the original (message id changes on revoke)

| Field | Value |
|---|---|
| Status | Fixed — v0.11.2, verified live |
| Severity | High (F6 does nothing at all) |
| Feature | F6 Restore deleted messages ([TASK-007](TASK-007-restore-deleted.md), follows [BUG-003](BUG-003-restore-deleted-not-working.md)) |
| Found by | Coder, live test during [TASK-012](TASK-012-waincognito-review.md) with the owner's second phone, 2026-11-18 |

## What

F6 keeps a copy of each incoming message keyed by its id, and when a message turns `revoked` looks the copy up by the message's id. Live (WhatsApp Web 2.3000.x, 2026-11-18), "Delete for everyone" fires these store events on the **same model**, in this order:

1. `change:id` — the id changes from the original (e.g. `AC0656…`) to the id of the revoke notice (e.g. `ACAA33…`);
2. `change:isOverwrittenByRevoke`, `change:type` → `revoked`, subtype `sender`.

So at step 2 the id is no longer the one we saved, and the copy is never found. The revoked model keeps the original id in **`protocolMessageKey.id`**. The chat row's `data-id` shows the new id.

## Reproduce

F6 on, chat open on WhatsApp Web. Second phone sends a text, then deletes it for everyone.
**Expected:** red block with the original text. **Actual:** WhatsApp's "This message was deleted" only; nothing saved in IndexedDB `wab/deleted`. Seen 3 times live.

## Fix

`page/deleted.js` `onRevoked()`: look up the copy by the current id, then by `msg.protocolMessageKey.id`. Save the record under the current id (that's the row's `data-id`, used to place the red block) and keep `originalId`.

## Known limit (not a bug in this fix)

A message sent and deleted while no WhatsApp Web tab is open (or while it is still loading) arrives already revoked: there is no original to copy. WAIncognito has the same limit for messages it never saw.

## Verified

- Live: event order, `protocolMessageKey.id` = original id, row `data-id` = new id (store watcher; ids only, no content).
- **Fix verified live (v0.11.2):** 3 messages deleted for everyone from the second phone were shown in red with their original text and saved in IndexedDB under the new id with `originalId`.
