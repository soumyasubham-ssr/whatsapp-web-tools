# BUG-003 — "Restore deleted messages" doesn't restore anything

| Field | Value |
|---|---|
| Status | Fixed in v0.10.1 — cause verified on the live page; owner to confirm with a real delete-for-everyone |
| Severity | High — the feature did nothing |
| Feature / task | F6, [TASK-007](TASK-007-restore-deleted.md) |
| Reported | 2026-11-18 by the owner ("restore deleted message is not working") |
| Found in | v0.7.0–v0.10.0 |

## What's broken

With the toggle on, a message the sender deletes for everyone shows only WhatsApp's "This message was deleted"; our red block never appears.

## Reproduction

1. Load v0.10.0, switch "Restore deleted messages" on.
2. From a second phone, send a message and delete it for everyone.
3. Only "This message was deleted" shows.

## Cause

- Same `data-id` change as [BUG-002](BUG-002-device-label-missing.md). Deleted records were keyed by the full serialized id (`false_<chat>_<id>`) and matched against `data-id`, which is now just `<id>`. Nothing ever matched.
- Also a risk: the code relied only on the `change:type` store event. In this build the message model also has `isOverwrittenByRevoke` and `revokeTimestamp`, so the revoke may arrive through a different change.

## Fix

- Copies, deleted records and the DOM lookup are all keyed by the **bare message id**. Both `data-id` forms are accepted.
- It listens to `change:type`, `change:isOverwrittenByRevoke` and `change:revokeTimestamp`.
- Fallback while rendering: if a visible row's model is now `revoked` and we hold a copy of it, it is recorded as deleted. This works even if no store event fired.
- Note: the toggle is **off by default**. It must be on when the message arrives, so a copy exists.

## Not yet confirmed

- A real delete-for-everyone from a second phone (not possible without a second account).
