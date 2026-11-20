# TASK-014 — Read-receipt extras: confirm + chat-list marker (F13)

| Field | Value |
|---|---|
| Status | Built — v0.13.0, mock-tested; live test with a second phone pending (owner) |
| Feature | F13 in [REQUIREMENTS.md](../REQUIREMENTS.md) (extends F3) |
| Settings keys | `confirmMarkRead` — bool, default **false**; `markHeldChats` — bool, default **true**. Both in the Privacy section, indented under "Don't send read confirmations" (`parent: 'blockReadReceipts'`). |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-011 (panel), TASK-004 (`page/read-receipts.js`) |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) and [WA_INTERNALS.md](../WA_INTERNALS.md).

F3 (`extension/page/read-receipts.js`, [TASK-004](TASK-004-block-read-receipts.md)) holds back read/played receipts per chat while `blockReadReceipts` is on. It shows a **"Mark as read"** button above the compose box of the open chat and exposes `window.__wab.receipts = { pendingFor(chatId) → number, sendPending(chatId) → Promise<number>, STATUS_ID }`. Queue keys are the serialized receipt target (`e.to`, e.g. `…@c.us`, `…@g.us`, possibly `…@lid`). F8 (`page/auto-receipts.js`) calls `sendPending` when you reply.

Reference: WAIncognito (`ref/WAIncognito - Incognito for WhatsApp™/core/ui.js`, `injected_ui.js`) asks "Mark as read?" in a dialog and makes the chat's unread counter blink while receipts are held. Study, don't copy; our UI must follow the enterprise UI standard in PROJECT.md Decisions (no third-party dialog library).

## What

1. **Confirm before sending** (`confirmMarkRead`): clicking "Mark as read" opens a small confirmation (our own modal, WhatsApp-styled): "Send read receipts for N held messages in <chat name>?" with **Send** / **Cancel**. F8's automatic sending never asks.
2. **Held-chat marker** (`markHeldChats`): in the chat list, each chat with held receipts shows a small, clear marker (e.g. an eye-slash icon with tooltip "Read receipts held — the sender still sees grey ticks"). It disappears when the receipts are sent.

## Implementation requirements

- Add `onChange(cb)` to `window.__wab.receipts` (called when any queue changes) so the marker updates without polling; keep the existing API unchanged.
- Chat list rows have no message ids. Find a stable link between a chat-list row and a chat id — check the live DOM first (e.g. a `data-id`/`data-testid` on the row, or match the row's title span against `WAWebCollections.Chat` models' `formattedTitle`); record the hook in PROJECT.md landmarks. Re-apply on re-render (MutationObserver, rAF-throttled); never add twice.
- Make sure queue keys match the chat ids used for lookup (`@lid` vs `@c.us` — see TASK-009 Result risk); normalise in one helper.
- The modal: focus-trapped, Escape = Cancel, Enter = Send, accessible names, light/dark.

## Edge cases

- Status receipts (`STATUS_ID`) have no chat row → no marker.
- Archived chats, pinned chats, search results list.
- Toggle F3 off → markers stay while receipts are still held (consistent with the button) — record.

## Acceptance criteria (second phone needed)

- [ ] With `confirmMarkRead` on, the button asks first; Cancel keeps receipts held; Send sends them (sender sees blue ticks).
- [ ] Chats with held receipts show the marker; it disappears after sending (button, F8 reply).
- [ ] Switches work instantly; no console errors; light/dark OK.
- [ ] PROJECT.md (chat-row hook), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump. Result states what was verified live.

## Result (Coder fills in)

**2026-11-18 — Coder. Version 0.13.0.**

### What was built (all in `page/read-receipts.js`, `read-receipts.css`, `settings.js`)
- **Ids:** one helper, `sameChat(a, b)`. It drops device parts (`123:4@c.us` → `123@c.us`) and treats a chat's id, its contact's `lid` / `accountLid` / `phoneNumber` and what `Chat.get(id)` resolves to as the same chat. `pendingFor` and `sendPending` now take any id form and cover every matching queue (this also closes the TASK-009 `@lid` risk). Status receipts (`STATUS_ID`) never match a chat.
- **API (unchanged calls, new ones added):** `receipts.onChange(cb)` (fires on every queue change), `heldChats()`, `sameChat()`.
- **Confirm (`confirmMarkRead`, default off):** "Mark as read" opens our own `alertdialog`: "Send read receipts for N held messages in <chat name>?" with **Cancel** / **Send**. Send has focus first, Tab cycles between the two buttons, focus that leaves the dialog is pulled back, Escape or a backdrop click = Cancel, Enter = Send (Cancel if Cancel has focus). Keys don't reach WhatsApp's shortcuts. Focus goes back where it was. Light and dark. The chat name is set as text, never HTML. F8 (reply) and "Mark as viewed" never ask. N = the number of held receipt calls for the chat; WhatsApp may batch several messages in one call, so N can be lower than the messages read.
- **Marker (`markHeldChats`, default on):** an eye-slash icon (WhatsApp green) after the chat name, with tooltip and `aria-label` "Read receipts held — the sender still sees grey ticks". It updates on queue changes, settings changes and DOM re-renders (rAF-throttled) and is never added twice. Chat id per row: React props on the row first (`data.chat` / `data.data` / `chat` → `.id`, walking up the fiber); otherwise, inside `#pane-side`, the row's title matched against `Chat` models' `formattedTitle`, **only if that title is unique** (two chats called "Sam" → no marker rather than a wrong one). Rows inside `#main`, our panel and our dialog are skipped. Rows elsewhere (archived list, search results) are covered if they carry the chat in their props.
- Switching F3 off leaves markers on chats that still have held receipts, the same as the "Mark as read" button. Switching `markHeldChats` off removes them at once.

### Verified (mock page in the built-in browser: real `bridge.js`, `wa.js`, `read-receipts.js`, `auto-receipts.js`; fake receipt module, `Chat` store, rows with fake React fibers)
- A receipt held under `999@lid` → the marker shows on the row whose props say `111@c.us` (contact lid `999@lid`), and `pendingFor('111@c.us')` = 1. Group row with no props → marked by title. Two "Sam" rows → no marker. Status receipt → no marker. Delivery passes through. No duplicate marker after re-render.
- Confirm on: the dialog shows the right text and focus (Send). Escape and a backdrop click both cancel (still held, nothing sent, key not seen by the page). Enter sends (`read:999@lid` sent), and the marker and the button go away. F8 reply in the group → sent with no dialog, and its marker goes away. Confirm off → sends straight away.
- `markHeldChats` off → all markers removed. F3 off with receipts held → the marker stays.
- Focus trap: the hidden test pane has no window focus, so the browser didn't fire `focusin` on its own. With a dispatched `focusin`, focus returns to Send.
- Dark theme screenshot: dialog and markers readable.

### Not verified (needs the owner, logged in, with a second phone)
- ~~That live chat-list rows carry the chat in their React props~~ — **confirmed live 2026-11-18** (TASK-015 session): rows are `#pane-side [role="row"]`, the fiber one level up has `memoizedProps.data.data.id` (`…@lid` for people, `…@g.us` for groups), and the first `span[title]` is the name inside `cell-frame-title`. Still to see: where the marker sits in the real row layout.
- The real `@lid` / `@c.us` forms of `e.to` vs chat ids.
- All acceptance items below.

### Acceptance (live) — pending
- [ ] With `confirmMarkRead` on, the button asks first; Cancel keeps receipts held; Send sends them (sender sees blue ticks).
- [ ] Chats with held receipts show the marker; it disappears after sending (button, F8 reply).
- [ ] Switches work instantly; no console errors; light/dark OK.
