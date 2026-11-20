# TASK-025 — Lists as one-click chips in the forward dialog (F24)

| Field | Value |
|---|---|
| Status | Built, v0.24.0 — verified live by injection; owner reported the remaining checks done (chat, 2026-11-20; not observed by an AI session) |
| Feature | F24 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings keys | `forwardListChips` — bool, default **true**, section `forward` (Chats tab, created by TASK-024). Title "Lists in the forward dialog", description "Shows your Lists under the search box. Click one to tick all its chats." |
| Created | 2026-11-19 (Tasker) |
| Assigned role | Coder |
| Depends on | **TASK-024** (Forward section, `window.__wab.forward.limit()`, `page/forward.js`). |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) first: "Two kinds of scripts", the settings bridge, "WhatsApp Web page landmarks" (React fiber chat ids, `data-testid` hooks, `body.dark`), the rule to **never use WhatsApp's generated class names**, and the F23 decision (forward cap). Read [WA_INTERNALS.md](../WA_INTERNALS.md) (`WAWebCollections.Chat`, `Label`, how to find modules) and TASK-024's Result (forward dialog, limit, send hook). Every hook must **fail open**. Prefix everything injected with `wab-`.

**WhatsApp Lists:** above the chat list WhatsApp shows filter chips: built-in All · Unread · Favourites · Groups, then **custom Lists the user created** (e.g. "Family", "Work"), each holding chosen people and groups. The owner's account is **WhatsApp Business** (9 labels, see WA_INTERNALS.md `WAWebCollections.Label`); on Business accounts labels and Lists may be the same thing — find out live.

**Forward dialog:** "Forward message to" → search box, "My status", "Recent chats" with a checkbox per row. The list is virtualised: chats not on screen (or not recent) are not in the DOM until you scroll or search.

## What

While `forwardListChips` is on, a row of chips appears **directly under the search box** of "Forward message to": one chip per custom List, in WhatsApp's own order, each showing the list name and its chat count ("Family · 8"). Style matches WhatsApp's own filter chips (light/dark, hover, focus ring), scrolls sideways if there are many. No row when there are no custom Lists.

Behaviour (owner's answers, 2026-11-19):

- **Click a chip → add.** Every chat in that list is ticked, on top of what is already ticked. The chip shows as active.
- **Click it again → untick.** Its chats are unticked, **except** a chat you ticked yourself and a chat another active chip also covers.
- **Several chips** can be active. A chat in two lists is ticked once.
- **Source chat skipped.** The chat the message is being forwarded *from* is never ticked by a chip. If you tick it yourself, it stays ticked (and a chip's untick leaves it alone).
- **"My status" is never ticked** by a chip.
- **Cap.** Ticking stops at `window.__wab.forward.limit()` (F23 cap, or WhatsApp's 5 when F23 is off). If a chip couldn't add everything, show "Added 15 of 22 from Family — limit is 20 chats." Chats are added in the list's own order.
- Chats you can't send to are skipped and counted in the same note: groups you left or where only admins can send (`chat.isReadOnly` / announce groups where you're not admin), blocked contacts.

Built-in filters (All, Unread, Favourites, Groups) are **not** shown — Tasker default; the owner can ask to add Favourites later.

## Spike first (record findings in WA_INTERNALS.md)

1. **Where Lists are stored.** Find the store/module for custom Lists (search loaded modules for list/filter/label names; check whether Lists are `WAWebCollections.Label` entries with a type, or a separate collection). Record: list id, name, order, and how to get its member chat ids. Check on the owner's Business account and note what a personal account would show if known.
2. **How the dialog keeps its ticked chats.** Find the dialog's selection state (React state / a selection model reachable from the dialog's fiber, or the functions its row checkbox calls). The chips must **change WhatsApp's own selection**, so WhatsApp's Send, counter and "selected chats" bar stay correct. Preferred: call the same function a row's checkbox calls, with the chat model. **Not acceptable:** drawing fake checkboxes, or only clicking rows that happen to be on screen (members off screen would be missed).
3. **Source chat:** how the dialog knows the messages being forwarded (their `id.remote` / chat), so it can be skipped.
4. **Manual vs chip ticks:** a way to tell when the user ticks/unticks a row themselves (to keep "you ticked it yourself" correct).

If step 2 finds no safe way to change WhatsApp's selection, stop and report in the Result — don't ship a DOM-click workaround without owner approval.

## Implementation requirements

- Put the code in `page/forward.js` (from TASK-024) or a new `page/forward-lists.js` + CSS — Coder's choice, recorded in PROJECT.md. One `SEL` / `HOOKS` block at the top.
- Find the dialog by stable hooks (role `dialog`, `aria-label`, `data-testid`, the search box's `aria-label`/placeholder) — record them in PROJECT.md landmarks. Insert the chips row once per dialog; re-insert if WhatsApp re-renders it; remove on close.
- Track per open dialog: `chipActive` set, `manual` set (chats the user ticked themselves), and which chips cover each chat. Untick = chats covered only by that chip and not in `manual`.
- Chips are buttons (`aria-pressed`), keyboard reachable after the search box, Enter/Space toggle. The note uses `aria-live="polite"`.
- Typing in the search box must still work; chips stay visible while searching.
- Switch off → no chips; dialog exactly as WhatsApp's. Missing hooks → `reportStatus('forwardListChips', false, reason)`.
- Works with F21 group badges in the dialog and F14 blur (chips are not blurred).

## Edge cases

- List with 0 chats, 1 chat, more chats than the cap.
- List containing only the source chat.
- Two lists sharing chats; activate A, B, then deactivate A.
- User manually unticks a chat a chip added, then clicks the chip again (stays unticked; chip turns off).
- Forwarding several messages from the same chat; forwarding from a chat that's in the list.
- Lists renamed / edited in WhatsApp while the dialog is closed (next open shows the change).
- Long list names, 10+ lists, narrow column (F1 at 260px), light and dark theme.

## Acceptance criteria

- [ ] Chats tab → Forward shows "Lists in the forward dialog" (on).
- [ ] Forward dialog shows one chip per custom List under the search box; no row without Lists.
- [ ] Clicking a chip ticks all its chats in WhatsApp's own selection (Send button, counter and selected bar agree), including chats not on screen.
- [ ] Second click unticks them, keeping manual ticks and chats of other active chips.
- [ ] Source chat and "My status" are never ticked by a chip; a manual tick of the source chat stays.
- [ ] Cap respected with the "Added X of Y" note; read-only/blocked chats skipped and counted.
- [ ] Sending works with TASK-024's batching (e.g. a 15-chat list with F23 on).
- [ ] Off / missing hooks → WhatsApp's dialog unchanged.
- [ ] No console errors. PROJECT.md (files, dialog landmarks), WA_INTERNALS.md (Lists store, selection), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump. Result states what was verified in a live WhatsApp session and what only on a mock.

## Result (Coder fills in)

**2026-11-19, Coder — v0.24.0.** New `extension/page/forward-lists.js` (MAIN world, after `page/forward.js`); chip styles appended to `extension/forward.css`; `settings.js` gets `forwardListChips` (Chats → Forward, on). Spike findings in [WA_INTERNALS.md](../WA_INTERNALS.md) "F24".

How it works:
- **Lists** are `WAWebCollections.Label` models of type 5 (CUSTOM). Type 4 (Business labels) is included too, which is a Tasker-style default; the owner has none. A list's chats are the Chat models whose `labels` contain its id, most recent first.
- **Selection:** WhatsApp's own selection object (`selections`, from the dialog's chat list props) — `setVal(chat, true/false)`. It works for chats that are not on screen, and WhatsApp's checkboxes, names bar and Send follow it. No DOM clicks, no fake checkboxes.
- **WhatsApp's rules repeated:** `setVal` bypasses the list's own click checks, so the chips repeat them:
  - the `maxChats` limit (F23's cap when it is on, otherwise 5);
  - an already-forwarded message (`hasForwarded`) can go to only one group;
  - `canSend`, `isDisabled`, `chatFilter` and `excludeChat`;
  - no broadcast lists or channels.
- **Your own ticks** are tracked from the selection's per-chat events (`on('all')`), ignoring the chips' own changes. A chat you tick yourself is never unticked by a chip. A chat you untick yourself loses its chip coverage, so turning the chip off later leaves it alone.
- **Source chat:** the forwarded messages' `id.remote` is never ticked by a chip.
- **Notes:** a short line under the chips, e.g. "Added 16 of 30 from “List B”. Limit is 20 chats. 1 can't be sent to." / "Removed 0 from “List C”. 4 stay ticked: also in another list."

Verified **live** (owner's WhatsApp, script injected, dark theme; nothing sent):
- 5 chips under the search box: List A 4, List B 30, List C 4, List D 7, List E 4. A real mouse click on "List A" ticked its 4 groups, and WhatsApp's names bar showed them.
- Limit 5: List B added 1 (4 already ticked); the note gives the limit and 1 broadcast list that can't be sent to. Clicking again removed exactly 1.
- A manual tick survives List E on/off. A List E chat unticked by hand stays unticked.
- Cap 20 (F23 on): List C 4, then List B added 16 (overlap of 4 shared). Turning List C off kept the 4 shared chats; turning List B off cleared all 20. List D 7 on and off.
- An already-forwarded message: List A added only 1 group, with the one-group note.
- Source chat (a person in List B + List C): skipped with a note. When ticked by hand, it stays ticked after the chip is turned off.

Found and fixed during the test:
- `Label.stale` is `true` on every label, so filtering on it hid all lists.
- A closed dialog stays on the page for about 1 s. State is now dropped when the dialog loses its chat list or its `selections` object changes.

**Not verified:**
- The panel switch (needs the extension reloaded) and switching it off live.
- The light theme.
- Keyboard use of the chips.
- An actual send to list chats (that is F23's pending test).
- A personal (non-Business) account.
