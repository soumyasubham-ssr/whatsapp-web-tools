# TASK-005 — Hide "online" status (F4)

| Field | Value |
|---|---|
| Status | Done — verified live with a second phone in TASK-012 (2026-11-18, after BUG-005) |
| Feature | F4 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings key | `hideOnline` (default false) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-002, TASK-003 |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files are in `extension/`. Read [PROJECT.md](../PROJECT.md) ("Two kinds of scripts", Decisions, Risks) and **[WA_INTERNALS.md](../WA_INTERNALS.md)** (hook points from TASK-003). Page scripts run in the MAIN world and use `window.__wab.settings`, `onSettings`, `reportStatus` (TASK-002 bridge) and `window.__wab.wa` (`ready`, `get`, `hook` — TASK-003).

New file: `extension/page/presence.js` (MAIN-world entry, after `page/wa.js`).

## What

While on, WhatsApp Web doesn't announce you as "online": the presence updates it normally sends (`available` when the tab is focused / you're active) are not sent. Owner's description: "Stops sending presence updates. Will prevent you from seeing others' online status."

## Why

Owner wants to use WhatsApp Web without contacts seeing "online".

## Expected behaviour

1. Toggle on → a contact watching your chat header doesn't see "online" while you use WhatsApp Web (your phone app, if open, still shows online — that's outside our control; record this in the Result).
2. If WhatsApp already announced you online before the toggle was switched on, send one `unavailable` presence when switching on (using WhatsApp's own function), so you drop to "last seen" quickly. Verify this is how WhatsApp itself goes offline (e.g. on tab blur).
3. Messages, receipts and typing (F5 is separate) are unaffected.
4. Side effect accepted: you may stop seeing others' "online". Don't try to work around it.
5. Toggle off → normal presence resumes (WhatsApp will send `available` on its next natural trigger, e.g. focus; optionally trigger it once).
6. Takes effect immediately, no reload. Hook not found → `reportStatus('hideOnline', false, reason)`.

## Implementation requirements

- Block only presence **available** updates (and their periodic refresh); allow `unavailable`.
- Check `__wab.settings.hideOnline` at call time. Fail open.

## Edge cases

- Tab focus/blur, window minimise, computer sleep/wake, reconnect after network loss → still no `available` while on.
- WhatsApp may require presence `available` for some features (e.g. receiving typing indicators of others); record what stops working.

## Acceptance criteria (second phone/account needed)

- [ ] Toggle on: from the second account, your status never shows "online" over 5 minutes of active use of WhatsApp Web (phone app closed).
- [ ] Switching on while shown online drops to "last seen…" within ~30s.
- [ ] Toggle off: "online" shows again after focusing the tab.
- [ ] Messages send/receive normally. No console errors.
- [ ] WA_INTERNALS.md, PROJECT.md, REQUIREMENTS.md status, CHANGELOG updated; manifest version bumped.

## Result (Coder fills in)

**2026-11-18 — Coder.** Version 0.5.0.

**Built:** [`extension/page/presence.js`](../../extension/page/presence.js) (MAIN world, after `page/read-receipts.js`; no CSS needed).
- Hooks `WAWebPresenceChatAction.sendPresenceAvailable` with `__wab.wa.hook`. At call time, while `hideOnline` is on, the call is skipped and `Promise.resolve()` is returned. `sendPresenceUnavailable` is never blocked.
- When the toggle becomes on, including when the hook is installed with the toggle already on, WhatsApp's own `sendPresenceUnavailable()` is called once. This covers the "available" WhatsApp sends at startup before our hook (WA_INTERNALS §3). It is the same function WhatsApp calls on tab blur (verified live in TASK-003).
- When the toggle is switched off while the tab has focus, `sendPresenceAvailable()` is called once. If the tab isn't focused, WhatsApp sends it on the next focus.
- Hook point missing, or `ready` rejected → `reportStatus('hideOnline', false, reason)`.

**Tested (Node, mocked module):** off → available passes; switching on → one unavailable; while on, focus is blocked and blur still passes; repeated settings with the same value send nothing; switching off while focused → one available; switching off while blurred → nothing; status reported available. `node --check` OK.

**Not verified live** (needs the second phone). Please check, and record here:
1. Acceptance criteria above: no "online" for 5 minutes of active use; switching on drops to "last seen" within ~30 s; switching off shows "online" again on focus.
2. Sleep/wake and reconnect after a network loss: whether WhatsApp re-announces presence through another path that bypasses `sendPresenceAvailable`.
3. What stops working as a side effect (others' "online" / typing indicators).
4. Your phone app, if open, still shows you online. That is outside the extension's control.
