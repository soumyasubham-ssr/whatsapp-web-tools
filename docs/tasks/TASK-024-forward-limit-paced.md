# TASK-024 — Higher forward limit, sent in paced batches (F23)

| Field | Value |
|---|---|
| Status | Built, v0.23.0 — limit verified live (injected); owner reported the remaining checks done (chat, 2026-11-20; not observed by an AI session) |
| Feature | F23 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings keys | `forwardBoost` — bool, default **false**, new section `forward` (title "Forward", Chats tab, after "Messages"). Title "Forward to more chats", description "Lets you pick more than 5 chats when forwarding. Sends 5 at a time with a short pause." · `forwardMax` — number, child of `forwardBoost`, slider 5–50, step 5, default **20**, unit "chats", title "Most chats per forward" |
| Created | 2026-11-19 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-022 (Chats tab), TASK-003 access layer (`page/wa.js`). Needed by TASK-025. |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) first: "Two kinds of scripts" (isolated vs MAIN world), the settings bridge (`window.__wab.settings / onSettings / reportStatus`), "WhatsApp Web page landmarks", the rule to **never use WhatsApp's generated class names**, and the 2026-11-19 decision on F23. Read [WA_INTERNALS.md](../WA_INTERNALS.md) for how to find WhatsApp's modules (`window.require`, `__wab.wa.hook()`, `HOOK_POINTS`, the "find every caller" method). Every hook must **fail open**. Prefix everything injected with `wab-`.

When you forward a message in WhatsApp Web (message menu → Forward), the **"Forward message to"** dialog opens: a search box, "My status", then recent chats with checkboxes. WhatsApp lets you tick **at most 5 chats** (a toast says so when you try a 6th). A message marked **"Forwarded many times"** can go to only **1 chat**. Then a Send button forwards to all ticked chats at once.

The owner chose (2026-11-19) to **raise the limit to a cap and send a little at a time**, not remove it, to lower the risk of WhatsApp's spam detection (see PROJECT.md Risks).

## What

While `forwardBoost` is on:

1. **Higher limit.** In "Forward message to" you can tick up to `forwardMax` chats (default 20). "My status" counts as WhatsApp counts it today. Trying to tick one more shows a short note (our own toast, or WhatsApp's own with the number changed): "You can forward to up to 20 chats. Change this in Chats → Forward."
2. **Paced sending.** On Send:
   - Up to 5 chats: WhatsApp sends as it always does (no change, no progress line).
   - More than 5: the first 5 go at once; then each next group of 5 after a **random 2–4 s** pause, until all are sent.
   - A small progress line (bottom of the page, `#wab-forward-progress`, WhatsApp-like look, light/dark): "Forwarding… 10 of 20" with a **Cancel** button. Cancel stops the groups not yet sent and shows "Forwarded to 10 of 20 chats. Cancelled." Ends with "Forwarded to 20 chats" and hides after a few seconds.
   - The dialog closes as usual when Send is pressed; you can keep using WhatsApp while batches go out.
   - Several messages forwarded together (multi-select → Forward) count as one forward: each batch sends all of them to its 5 chats.
3. **"Forwarded many times"** messages get the same cap and pacing **only if WhatsApp's own code and server accept it** — check live (see Spike). If the server refuses or WhatsApp blocks it elsewhere, leave WhatsApp's limit of 1 for those messages and say so in the Result.

Switch off → WhatsApp's own limits and sending, exactly as before. Changing `forwardMax` applies the next time the dialog opens.

## Spike first (record findings in WA_INTERNALS.md)

Inspect WhatsApp's loaded code live before writing the feature (method in WA_INTERNALS.md "find every caller"):

- **Where the 5 / 1 limits live.** Likely a constant or an AB-prop / server config value read by the forward dialog (search loaded modules for the "up to 5 chats" toast text, `forward`, `MAX`, `frequentlyForwarded`). Prefer changing the value WhatsApp reads (hook the getter) over patching the dialog's DOM. If the limit is checked in several places (dialog, send action), all of them must agree.
- **Which function sends the forward** (something like a forward-messages-to-chats action taking messages + chats). This is where batching happens: hook it, and when it gets more than 5 chats, call the original with 5 chats at a time, pausing between calls. Keep the original's return value / promise for the first batch so the dialog closes normally.
- **Whether the server enforces the limit.** Test once with 6 chats you own (e.g. your own number + 5 test groups/chats the owner agrees to). Record what happens.

Add the hook names to `HOOK_POINTS` in `page/wa.js`.

## Implementation requirements

- New MAIN-world script `page/forward.js` (+ `forward.css` for the progress line and toast), listed in `manifest.json` after `page/wa.js`. Keep all selectors and hook names in one `SEL` / `HOOKS` block at the top.
- Settings in `settings.js` `SCHEMA`: new section `{ id: 'forward', tab: 'chats', title: 'Forward' }` after `messages`; entries as in the table above.
- Pacing constants in one place: `BATCH = 5`, `GAP_MIN = 2000`, `GAP_MAX = 4000` ms. Not user settings.
- One forward job at a time. If a second forward starts while one is running, queue it after the first (progress line shows both totals), never run two in parallel.
- **Never retry** a failed batch automatically. If a batch fails (error, server refusal), stop, keep what was sent, show "Forwarded to N of M chats. Stopped: <short reason>." Fail open: if a hook is missing, `reportStatus('forwardBoost', false, reason)` and WhatsApp keeps its own behaviour.
- Never send anything WhatsApp's own forward wouldn't (same message, same "Forwarded" flag, same chats the user ticked) — only spread the sending out over time.
- If the page is closed or reloaded mid-job, unsent batches are simply not sent (nothing stored, nothing resumed).
- Expose a tiny API for TASK-025 on `window.__wab.forward`: `limit()` → the current maximum number of chats in the dialog (`forwardMax` when on, WhatsApp's own value when off; 1 for "forwarded many times" if that stays limited).

## Edge cases

- Exactly 5, 6, 20 and 50 chats.
- Forwarding to "My status" plus chats.
- Forwarding several messages at once, media (photo, video, document), and a message already marked "Forwarded many times".
- Cancel during the pause and during a batch.
- Switch turned off while a job runs → the job finishes (or Cancel); new forwards use WhatsApp's limits.
- Chat list narrowed with F1; light and dark theme.
- F3 held read receipts: forwarding must not release or send any held receipts (TASK-009 behaviour unchanged).

## Acceptance criteria

- [ ] Chats tab → Forward section shows "Forward to more chats" (off) with the "Most chats per forward" slider (5–50, default 20) under it.
- [ ] On: up to `forwardMax` chats can be ticked; one more shows the note with the number.
- [ ] More than 5 chats: sent 5 at a time with a 2–4 s gap (check timestamps), progress line counts up, Cancel stops the rest.
- [ ] Every ticked chat receives the message exactly once, marked "Forwarded" as WhatsApp would; no extra chats.
- [ ] Off: WhatsApp's own 5 / 1 limits and one-shot sending, exactly as before.
- [ ] Missing hooks → "not available" in the panel; forwarding still works the WhatsApp way.
- [ ] "Forwarded many times" result recorded (works with the cap, or stays at 1 and why).
- [ ] No console errors. PROJECT.md (files), WA_INTERNALS.md (limit + send function), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump. Result states what was verified in a live WhatsApp session and what only on a mock.

## Result (Coder fills in)

**2026-11-19, Coder — v0.23.0.** New `extension/page/forward.js` (MAIN world, after `page/wa.js`) + `extension/forward.css`; `settings.js` gets section `forward` (Chats tab, after Messages) with `forwardBoost` (off) and `forwardMax` (5–50, step 5, default 20); `page/wa.js` `HOOK_POINTS` gets `forwardLimit`, `forwardSend`, `sendTextToChat`, `isFrequentlyForwarded`. Spike findings in [WA_INTERNALS.md](../WA_INTERNALS.md) "F23".

How it works:
- **Limit.** `WAWebServerPropConstants.MULTICAST_LIMIT_GLOBAL` becomes a getter/setter. It returns `forwardMax` only while a forward dialog is mounted, otherwise WhatsApp's own value (the setter keeps server updates). The dialog's chat list keeps the limit from its **first render**, so looking for the dialog in the page doesn't work (tried first: still 5). Instead we wrap `WAWebForwardMessageFlowLoadable.ForwardMessageFlowLoadable` in a small component that counts mounted dialogs. When over the cap, WhatsApp's own toast shows the new number, so no toast of our own was needed.
- **Sending.** `forwardMessagesToChats` is hooked. With more than 5 chats, the first 5 go at once and the dialog gets that call's promise (WhatsApp's own success/error handling still runs). The rest go 5 at a time after a random 2–4 s pause. The "Add a message…" text (`sendTextMsgToChat`, sent by the dialog afterwards) waits for each chat's batch, and is dropped for chats that were cancelled. Jobs queue one at a time; a queued job also pauses 2–4 s before its first batch. A failed batch stops the job, with no retry. A failure in the first batch reaches WhatsApp's own error handling. Progress line: "Forwarding… N of M chats" + Cancel → "Forwarded to M chats" / "… Cancelled." / "… Stopped: …". A failure stays visible while a queued forward runs.
- **"Forwarded many times"** stays at **1** chat: the dialog uses a local constant (`R = 1`), not the server value. Not changed (it would mean patching WhatsApp's code). `__wab.forward.limit(msgs)` returns 1 for such messages.
- The intro screen's "Send document" picker (the other reader of the limit) keeps 5.

Verified **live** (owner's WhatsApp, script injected; nothing sent):
- Status reported available. The limit is 5 outside the dialog, 20 inside, and back to 5 after closing.
- Cap 20: 8 chats ticked, no warning. Cap 10: the 11th tick is refused with WhatsApp's "You can only share with up to 10 chats".

Tested with a **fake send function** in the live page (no WhatsApp call):
- 12 chats → 5 / 5 / 2 at 0 s, 2.1 s and 4.9 s.
- 25 chats → cut to the cap of 20; Cancel after batch 2 → "Forwarded to 10 of 20 chats. Cancelled."
- A failing second batch stops that forward, and the queued one runs after it.
- A first-batch error reaches the caller.
- All waiting typed-message holds were released every time.

**Node harness** with the final file: switch off → 5, a server update to the constant is kept, the queued job's pause, the failure note kept, text held until its batch went out.

**Not verified:**
- A real forward to 6+ chats, and whether WhatsApp's server accepts it. This needs the owner's OK and chosen chats.
- The settings rows in the panel, which need the extension reloaded.
- The multi-select-bar forward path (it should use the same flow component).
- Light theme of the progress line.
