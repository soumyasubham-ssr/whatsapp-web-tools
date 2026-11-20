# TASK-008 — Show device of messages (F7)

| Field | Value |
|---|---|
| Status | Owner reported it not working; fixed in [BUG-002](BUG-002-device-label-missing.md) (v0.10.1) |
| Feature | F7 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings key | `showDevice` (default **true**) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-002, TASK-003 |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files are in `extension/`. Read [PROJECT.md](../PROJECT.md) ("Two kinds of scripts", Decisions, Risks) and **[WA_INTERNALS.md](../WA_INTERNALS.md)** (TASK-003 findings, incl. how to tell a message's sending device). Page scripts run in the MAIN world and use `window.__wab.settings`, `onSettings`, `reportStatus` (TASK-002 bridge) and `window.__wab.wa` (TASK-003).

New files: `extension/page/device.js` (MAIN world) and `extension/device.css` (isolated world). If the label can be derived from the DOM alone (see below), an isolated-world script is fine instead — record the choice.

## What

While on, each message shows a small label telling whether the sender sent it from a **phone** (Android / iPhone) or a **computer** (WhatsApp Web / Desktop). Owner's description: "Shows whether each new message was sent from a phone or a computer".

## Why

Owner request.

## Expected behaviour

1. A small icon + text next to the message time inside the bubble: 📱 "Android", 📱 "iPhone", 💻 "Web/Desktop", or nothing if unknown. Use small inline SVG icons (not emoji) in the bubble's secondary text colour; keep the bubble layout intact (no overlap with time/ticks).
2. Applies to received messages in 1:1 and group chats; also your own sent messages (shows which of your devices sent it) — optional, record the choice.
3. "New" messages per the description, but if the device can be derived for already loaded messages too, show it for all visible messages.
4. Toggle off → labels removed immediately. On → added to visible messages immediately.

## Implementation requirements

- Device detection per WA_INTERNALS.md. Heuristic to verify there (don't trust it blindly): message id `3EB0…` → Web/Desktop; 32 hex chars → Android; ~20 chars starting `3A` → iPhone; or the device number in the sender JID (`user:N@…`, 0 = primary phone). Use whichever TASK-003 verified; document the rule in one function with comments.
- Message ids are usually present in the DOM (e.g. a `data-id` attribute containing `true_/false_<chat>_<id>`) — verify in the live DOM. If so, this feature can be mostly DOM-based.
- Re-apply labels as WhatsApp re-renders the virtualised message list (MutationObserver on `#main`, rAF-throttled). Never add a label twice.
- Fail open; unknown format → no label.

## Edge cases

- System messages, deleted messages, stickers, media-only bubbles, forwarded messages, very short bubbles (label must not break layout), right-to-left text, channels (no device info — skip).

## Acceptance criteria

- [ ] Messages sent from an Android phone, an iPhone (if available) and WhatsApp Web show the right label (test with the owner's devices).
- [ ] Layout of bubbles unchanged apart from the label; light and dark theme.
- [ ] Toggle on/off applies instantly. Scrolling up to older messages doesn't duplicate labels.
- [ ] No console errors. WA_INTERNALS.md (detection rule + confidence), PROJECT.md, REQUIREMENTS.md status, CHANGELOG updated; manifest version bumped.

## Result (Coder fills in)

**2026-11-18 — Coder.** Version 0.8.0.

**Choice: DOM-only, isolated world.** [`extension/device.js`](../../extension/device.js) + [`extension/device.css`](../../extension/device.css) are a normal content script (`document_idle`), not a MAIN-world page script. The message id is in each row's `data-id`, so WhatsApp's internals aren't needed. Settings come straight from `chrome.storage.local` (`wabSettings.showDevice`, default on) plus `storage.onChanged`; `settings.js` remains the only writer. Nothing is hooked, so there is no "unavailable" state.

**How it works:**
- For each `#main [data-id]` row it parses `data-id` = `<true|false>_<chatId>_<msgId>[_<participant>]`. Channels (`@newsletter`) and status (`@broadcast`) are skipped.
- `deviceFromId(msgId)` is the single detection rule:
  - starts with `3EB0` → Web/Desktop
  - `3A` + 18 hex (20 chars) → iPhone
  - 32 hex → Android
  - anything else → no label
- The label is a small phone or computer SVG plus "Android" / "iPhone" / "Web/Desktop", in the time's own colour. It is inserted just before the bubble's time: the last leaf `<span>` whose text looks like `14:05` / `2:05 pm`. No time found (system messages, …) → no label.
- **Shown for all visible messages, received and your own.** For your own messages it shows which of your devices sent it.
- A MutationObserver re-runs it, throttled with rAF. A row that already has `.wab-device` is skipped, so labels are never added twice. Toggle off → every label removed at once; on → added at once.

**Tested (Node, fake DOM):**
- iPhone, Android, Web (own) and a group message (with the participant part) → correct labels. A 20-digit system id and a channel → no label.
- Re-running adds no duplicates. Off → 0 labels; on → back. `node --check` OK.

**Not verified live.** Please check, and record here:
1. That rows really carry `data-id` in this format, and that the time span is found. If no label ever appears, fix `SEL` / `TIME_RE` at the top of `device.js`. Time formats with other digits (e.g. Hindi numerals) won't match.
2. Send from your Android, an iPhone (if available) and WhatsApp Web: is the label right?
3. Bubble layout in light and dark theme: no overlap with the time/ticks, and short bubbles aren't broken.
4. Stickers, media-only, forwarded and deleted messages, and right-to-left text.
