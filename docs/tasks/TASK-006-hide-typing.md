# TASK-006 — Hide "typing…" status (F5)

| Field | Value |
|---|---|
| Status | Done — verified live with a second phone in TASK-012 (2026-11-18) |
| Feature | F5 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings key | `hideTyping` (default false) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-002, TASK-003 |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files are in `extension/`. Read [PROJECT.md](../PROJECT.md) ("Two kinds of scripts", Decisions, Risks) and **[WA_INTERNALS.md](../WA_INTERNALS.md)** (hook points from TASK-003). Page scripts run in the MAIN world and use `window.__wab.settings`, `onSettings`, `reportStatus` (TASK-002 bridge) and `window.__wab.wa` (`ready`, `get`, `hook` — TASK-003).

New file: `extension/page/typing.js` (MAIN-world entry, after `page/wa.js`).

## What

While on, contacts don't see "typing…" or "recording audio…" when you type or record a voice note in WhatsApp Web. Owner's description: "Stops sending typing updates."

## Why

Owner privacy request.

## Expected behaviour

1. Toggle on → typing in a chat (1:1 or group) sends no `composing` chat state; holding the mic sends no `recording` state.
2. Sending the message itself works normally.
3. Switching on while a `composing` was just sent: send a `paused` once so the other side's "typing…" clears (if WhatsApp doesn't already).
4. Toggle off → normal behaviour. Takes effect immediately. Hook not found → `reportStatus('hideTyping', false, reason)`.

## Implementation requirements

- Block only chat-state `composing` / `recording`; allow `paused`.
- Check `__wab.settings.hideTyping` at call time. Fail open.

## Edge cases

- Group chats, replies, editing a message, pasting text, emoji picker, attaching media with a caption.

## Acceptance criteria (second phone/account needed)

- [ ] Toggle on: the second account never sees "typing…" or "recording audio…" from you in a 1:1 and a group chat.
- [ ] Messages and voice notes still send.
- [ ] Toggle off: "typing…" shows again.
- [ ] No console errors. WA_INTERNALS.md, PROJECT.md, REQUIREMENTS.md status, CHANGELOG updated; manifest version bumped.

## Result (Coder fills in)

**2026-11-18 — Coder.** Version 0.6.0.

**Built:** [`extension/page/typing.js`](../../extension/page/typing.js) (MAIN world, after `page/presence.js`; no CSS needed).
- Hooks `WAWebChatStateBridge.sendChatStateComposing` and `sendChatStateRecording` with `__wab.wa.hook`. At call time, while `hideTyping` is on, the call is skipped and `Promise.resolve()` is returned.
- `sendChatStatePaused` is never blocked. It is hooked only to note that "typing…" was already cleared for that chat.
- **Switching on:** if a composing/recording state actually went out in the last 30 s and no paused followed, WhatsApp's own `sendChatStatePaused(chat)` is called once for that chat.
- If either hook point is missing, both are undone and `reportStatus('hideTyping', false, reason)` is sent. A rejected `ready` reports the same.

**Tested (Node, mocked module):** off → composing passes; switching on right after typing → one paused for that chat; while on, composing and recording are blocked and paused passes; switching on when paused was already sent → nothing extra; off → recording passes; status reported available. `node --check` OK.

**Not verified live** (needs the second phone). Please check, and record here:
1. Acceptance criteria above, in a 1:1 and a group chat.
2. Edge cases: replying, editing a message, pasting text, the emoji picker, a media caption. They should all go through the same bridge functions; check that none still shows "typing…".
3. Messages and voice notes still send.
