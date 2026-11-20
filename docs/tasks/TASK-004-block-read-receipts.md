# TASK-004 — Don't send read confirmations (F3)

| Field | Value |
|---|---|
| Status | Done — verified live with a second phone in TASK-012 (2026-11-18: chats, voice notes after BUG-004, statuses) |
| Feature | F3 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings key | `blockReadReceipts` (default **true**) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-002 (settings + bridge), TASK-003 (`page/wa.js`, `docs/WA_INTERNALS.md`). TASK-009 depends on this. |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files are in `extension/`. Read [PROJECT.md](../PROJECT.md) ("Two kinds of scripts", Decisions, Risks) and **[WA_INTERNALS.md](../WA_INTERNALS.md)** (hook points found in TASK-003). Page scripts run in the MAIN world and use:
- `window.__wab.settings` / `window.__wab.onSettings(cb)` / `window.__wab.reportStatus(key, available, reason)` (from `page/bridge.js`, TASK-002)
- `window.__wab.wa.ready`, `.get()`, `.hook()`, `.onNewMessage()`, `.getActiveChat()` (from `page/wa.js`, TASK-003)

New file: `extension/page/read-receipts.js` (+ `extension/read-receipts.css` in the isolated world if the button needs styles), added to the manifest's MAIN-world entry after `page/wa.js`.

## What

While the toggle is on, WhatsApp Web must not send **read** receipts (blue ticks) when you open a chat, **played** receipts when you play a voice message, or **viewed** receipts when you view a status. Chats whose read receipt was held back show a button to send it on demand.

## Why

Owner wants to read messages without the sender seeing blue ticks — "Don't send read confirmations: Blocked messages will be marked with a button. Also works for stories and audio messages."

## Expected behaviour

1. Toggle on + open a chat with unread messages → messages display normally, sender's ticks stay grey (delivered), not blue.
2. Same for playing a received voice message (mic icon doesn't turn blue for the sender) and viewing a contact's status (you don't appear in their viewer list).
3. **Delivery receipts still go out** (sender sees grey double tick). Nothing else is blocked.
4. The chat list unread badge: WhatsApp normally clears it when you open the chat. Acceptable either way, but record what happens.
5. **Button:** when a chat has held-back read receipts, show a small button at the bottom of the open conversation (above the compose box, right-aligned, WhatsApp green outline, text "Mark as read") — or per blocked message if WA_INTERNALS shows that is simpler; record the choice. Clicking it sends the held receipts for that chat (using the original function, as WhatsApp would) and the button disappears.
6. Status viewer: a similar "Mark as viewed" button inside the status viewer for a status you viewed without sending.
7. Toggle off → behaviour is plain WhatsApp from then on. Held receipts are **not** sent automatically when turning off (they go out the next time WhatsApp naturally sends them, e.g. when you reopen the chat — verify and record).
8. Toggle changes take effect immediately, no reload.
9. If the hook point isn't found → `reportStatus('blockReadReceipts', false, reason)` so the menu greys it out; WhatsApp works normally.

## Implementation requirements

- Use the hook points in WA_INTERNALS.md; wrap with `__wab.wa.hook`, check `__wab.settings.blockReadReceipts` **at call time** (not at load).
- Keep a per-chat queue of held receipts (whatever arguments the original needed) so the button / TASK-009 can send them. Expose `window.__wab.receipts = { pendingFor(chatId), sendPending(chatId) }` for TASK-009.
- Inject the button from the page script (DOM is shared) or via an isolated script; keep WhatsApp selectors in one constant.
- Fail open everywhere.

## Edge cases

- Group chats (receipts go to many senders) — same behaviour.
- Chat opened, new messages arrive while it's open → also held.
- Multiple chats with pending receipts → each has its own pending queue; the button only affects the open chat.
- Page reload with pending receipts → queue is lost; WhatsApp will mark them read the next time the chat is opened with the toggle off. Acceptable; record.
- Muted / archived chats, channels (channels don't have receipts — no button).

## Acceptance criteria (test with a second phone/account the owner controls)

- [ ] Toggle on: open a chat with a new message → sender sees grey ticks, not blue, after 1 minute.
- [ ] Voice note played → sender doesn't see "played"; status viewed → you're not in the viewers list.
- [ ] Delivery (grey double tick) still arrives for the sender.
- [ ] "Mark as read" appears, and after clicking it the sender sees blue ticks; button disappears.
- [ ] Toggle off: opening a new chat sends blue ticks as normal.
- [ ] No console errors; with the hook point missing (simulate by renaming the lookup), the toggle shows unavailable and WhatsApp works.
- [ ] WA_INTERNALS.md, PROJECT.md (files), REQUIREMENTS.md status, CHANGELOG updated; manifest version bumped (minor).

## Result (Coder fills in)

**2026-11-18 — Coder.** Version 0.4.0.

**Built:**
- [`extension/page/read-receipts.js`](../../extension/page/read-receipts.js) (MAIN world, after `page/wa.js`). Hooks `WAWebSendReceiptJobCommon.sendAggregateReceipts` via `__wab.wa.hook`. At call time, if `blockReadReceipts` is on and `e.type` is `read` or `played`, the call is queued per chat and `Promise.resolve()` is returned. Everything else passes (delivery, read-self, played-self, sender, …). Also passed: channel ids (`@newsletter`) and calls with no recognisable target.
- Queue key: serialized `e.to` (chat id, e.g. `…@c.us`, `…@g.us`). Status views (`isStatusReceipt: true`) go to the queue `status@broadcast`, tagged with the author (`e.recipient`, else the first key of `groupedReceipt`).
- `window.__wab.receipts = { pendingFor(chatId) → number, sendPending(chatId) → Promise<number sent>, STATUS_ID }` for TASK-009. Sending uses WhatsApp's original function with the stored argument objects.
- [`extension/read-receipts.css`](../../extension/read-receipts.css) (isolated, CSS-only manifest entry): button styles, light + dark.
- **Button choice: one per chat**, not per message: "Mark as read", fixed above the right end of the compose box (`#main footer`), shown while the open chat (`wa.getActiveChat()`) has held receipts. Click → sends that chat's held read + played receipts; button hides.
- **Status:** "Mark as viewed" at the bottom centre of the screen, shown while held status receipts exist and the Status rail button is selected (`aria-pressed="true"`). If that rail button isn't found, it shows for 60 s after the last held view. Click → sends the held receipts for the author viewed most recently (the status on screen).
- Unavailable states: `ready` rejected, hook point missing, or hook refused → `reportStatus('blockReadReceipts', false, reason)`.
- Toggle off: nothing is sent automatically; the button stays while a chat still has held receipts, so they can still be sent by hand.

**Tested (Node, mocked WhatsApp module + DOM):** delivery, read-self and channel receipts pass; read + played are held per chat; group chats queue separately; the status view is queued under `status@broadcast`; button placed above the footer; `sendPending` sends both held calls with the original and empties the queue; toggle off → read passes immediately; status reported available. `node --check` OK.

**Not verified live** (needs the owner's second phone; the AI must not hold real receipts on the owner's contacts). Please check, and record here:
1. All acceptance criteria above (grey vs blue ticks after 1 min, played, status viewer list, delivery still arrives, button sends blue ticks).
2. That the real `e.type` / `e.to` / `isStatusReceipt` match WA_INTERNALS (if the button never appears on a chat you opened, the argument shape is different).
3. Whether WhatsApp retries a held receipt by itself, and whether reopening the chat with the toggle off sends the old ones (expected behaviour 7).
4. Unread badge behaviour (expected behaviour 4).
5. Whether the Status rail button stays pressed while the status viewer is open (the "Mark as viewed" button depends on it).
6. Reload with held receipts → queue lost (by design, in memory only).
