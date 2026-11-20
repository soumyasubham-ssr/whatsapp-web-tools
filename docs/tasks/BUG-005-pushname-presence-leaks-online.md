# BUG-005 — Profile-name sync can show you "online" although F4 is on

| Field | Value |
|---|---|
| Status | Fixed — v0.11.1, verified live (no "online" seen) |
| Severity | Medium (privacy leak, occasional: startup / name change) |
| Feature | F4 Hide "online" status ([TASK-005](TASK-005-hide-online.md)) |
| Found by | Coder, [TASK-012](TASK-012-waincognito-review.md) review against WAIncognito, 2026-11-18 |

## What

F4 hooks `WAWebPresenceChatAction.sendPresenceAvailable()`. But every presence stanza is really sent by `WASendPresenceStatusProtocol.sendPresenceStatusProtocol({ status, name })`, and it has a second caller: `WAWebPushNameSync`. When WhatsApp's app-state sync applies your profile name (during startup sync, or when you change the name), it calls `sendPresenceStatusProtocol({ name })` **without a status**. A presence stanza with no type counts as "available", so contacts can see you online.

Found by reading WhatsApp's loaded code in the owner's live WhatsApp Web (2026-11-18). Callers of `sendPresenceStatusProtocol`: `WAWebContactPresenceBridge` (`setPresenceAvailable` / `setPresenceUnavailable`) and `WAWebPushNameSync`. Nothing else calls the lower `WASmaxPresenceAvailabilityRPC`. WAIncognito only blocks presence nodes with `type="available"`, so it misses this case too.

## Reproduce

1. F4 on, reload WhatsApp Web (or change your profile name on the phone).
2. Watch your "online" status from a second phone during the app-state sync.

**Expected:** never shown online.
**Actual (inferred from the code path; not observed with a second phone):** briefly shown online until the next "unavailable".

## Fix

`page/presence.js` additionally hooks `WASendPresenceStatusProtocol.sendPresenceStatusProtocol` (HOOK_POINTS `presenceProtocol`), the single function every presence goes through. While F4 is on:
- `status: 'available'` → not sent;
- no status (name-only, from the name sync) → sent with `status: 'unavailable'`, so the name still syncs and you stay offline;
- `status: 'unavailable'` → sent unchanged.

The existing `sendPresenceAvailable` hook stays. If the new hook point is missing, F4 keeps working as before (logged once).

## Verified

- Live (read-only): module and export exist; both callers look it up at call time.
- Mock: available dropped, name-only rewritten to unavailable, unavailable passed through; off → all unchanged.
- **Live (second phone, 2026-11-18):** with F4 on, focus/blur and a full reload never showed "online"; the page sent only `unavailable`. Whether the name sync fired during that reload can't be seen from outside.
