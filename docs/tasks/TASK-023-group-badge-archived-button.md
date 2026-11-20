# TASK-023 — Group badge (F21) + Archived button (F22)

| Field | Value |
|---|---|
| Status | Done — v0.21.0; Archived button and group badges seen in the owner's installed extension (2026-11-19); BUG-010 fixed the Calls/Channels placement |
| Feature | F21 and F22 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings keys | `groupBadge` — bool, default **true**, section `chatlist` (Chats tab). Title "Group badge on photos", description "Adds a small group icon to the corner of every group's photo". · `archivedButton` — bool, default **true**, section `chatlist`. Title "Archived button in header", description "Moves Archived next to the New chat button and hides it from the chat list" |
| Created | 2026-11-19 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-022 (Chats tab, `chatlist` section). Uses findings from TASK-014/015 (chat-list rows, React fiber chat id, `data-testid` hooks). |

Two small, independent chat-list features in one task because they share the Chats tab and the same chat-list DOM work. Build and verify each on its own; each has its own switch and fails open on its own.

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) first: "WhatsApp Web page landmarks" (chat-list rows, React fiber chat id, `data-testid` list, `body.dark`), "One script pair per feature", and the rule to **never use WhatsApp's generated class names** — only `#side`, `#pane-side`, `#main`, `data-testid`, `data-icon`, `aria-label`, `role`. Keep every WhatsApp selector in one `SEL` object at the top of each script. Prefix everything injected with `wab-`.

Known facts (verified live 2026-11-18):
- Chat-list rows are `#pane-side [role="row"]`; the avatar is inside the first child of `[data-testid="cell-frame-container"]`.
- Each row's React fiber (`__reactFiber$…`, one level up) has `memoizedProps.data.data.id`: people `…@lid` / `…@c.us`, **groups `…@g.us`**.
- `WAWebCollections.Chat` (via `window.__wab.wa`, see [WA_INTERNALS.md](../WA_INTERNALS.md)) has models with `id`, `archive`, `unreadCount` (−1 = marked unread), `groupMetadata`.
- Chat header avatar: `[data-testid="conversation-header-avatar"]`; the open chat from `__wab.wa.getActiveChat()`.
- F14 blur (`blur.css`) blurs avatars in the chat list, drawers and header.

Suggested files: `chatlist.js` + `chatlist.css` (isolated world, DOM), plus a small MAIN-world helper in `page/` only if chat ids/counts can't be read from the isolated world (React fibers and `WAWebCollections` live in the page's JS — the isolated world can't read them). A reasonable split: `page/chatlist.js` (MAIN) marks group avatars with `data-wab-group` and reports the archived-unread count; `chatlist.css` styles. Decide after inspecting; record the choice in PROJECT.md.

---

## Part A — F21 Group badge

### What

While `groupBadge` is on, every **group** avatar gets a small round badge at its bottom-right corner containing WhatsApp's group icon. Communities and community groups count as groups (same badge). People, channels, broadcasts and Meta AI get nothing.

**Everywhere** a group avatar appears — at minimum:
1. chat list (incl. pinned, archived view, unread/groups filters),
2. search results in the chat list,
3. forward-message dialog list,
4. "New chat" drawer list (and community lists),
5. open chat header,
6. group info drawer (big photo).

Not in scope: the small sender photos next to messages inside a group chat (those are people).

### Implementation requirements

- **Detect groups by id, not by look:** `@g.us` from the React fiber chat id (as in TASK-014). For the header and group info, use the active chat (`isGroup` / `@g.us`). Never guess from the default-avatar icon or the name.
- **Icon:** WhatsApp's own group icon, taken at run time from the page (e.g. the `data-icon` glyph WhatsApp uses for default group avatars / "New group"; find the exact `data-icon` name live and record it in PROJECT.md landmarks). If not found, fall back to our own simple two-person glyph — the feature must still work.
- **Size & place:** ~35–40% of the avatar's size (≈ 16px on a 49px list avatar, scales up on the header/info photo), circle, bottom-right, overlapping the avatar edge slightly, with a 2px ring in the surrounding background colour so it reads as a separate badge.
- **Theme:** follows light and dark (`body.dark`): badge background and ring match the list background, icon in WhatsApp's secondary icon colour. Check selected/hovered rows (their background differs).
- **Stays sharp under F14:** the badge must not be inside the element F14 blurs, or must be excluded from the blur rule. Verify with `blurAvatars` on.
- **Performance:** one `MutationObserver` on the relevant roots, work batched in `requestAnimationFrame`; never re-badge an avatar that already has one (WhatsApp recycles rows while scrolling — re-check the id when a row is reused, remove a stale badge if the row now shows a person).
- Badge is decorative: `aria-hidden="true"`, `pointer-events: none` (clicks still open the chat).
- Switch off → remove all badges at once. Hook/landmark missing → `reportStatus('groupBadge', false, reason)`, nothing else breaks.

### Edge cases

- Group without a photo (WhatsApp's grey default group avatar) → still badged (consistent).
- Group you left / were removed from → still a group, badged.
- Very long lists (500+ chats) while scrolling fast.
- Chat list narrowed to 260px with F1.

---

## Part B — F22 Archived button

### What

While `archivedButton` is on:
- An icon button sits in the chat-list header **immediately left of WhatsApp's "New chat" button**, same size, shape, hover and focus style as WhatsApp's own header buttons. Icon: WhatsApp's own archive glyph (from the page's `data-icon`, fallback our own). `aria-label` and tooltip "Archived".
- It shows a **count badge** with the number of archived chats that have unread messages — the same number WhatsApp's own Archived row shows. No badge when 0. Counts above 99 → "99+".
- Clicking it opens WhatsApp's own Archived view (same as clicking the original row). The way back is WhatsApp's own back arrow.
- WhatsApp's **own Archived row** at the top of the chat list is **hidden**.

Switch off → button removed, WhatsApp's row shown again.

### Implementation requirements

- Find the "New chat" button by `aria-label` / `data-icon` (inspect live; record in PROJECT.md landmarks). Find the Archived row by its `data-icon` / text / `aria-label` (inspect live).
- **Open Archived by clicking WhatsApp's own (hidden) row** with `.click()` — no reimplementing navigation. If the row can't be found, fall back to WhatsApp's internal command for opening the archive if one exists (record in WA_INTERNALS.md); if neither works, leave WhatsApp's row visible and `reportStatus('archivedButton', false, reason)`.
- Hide the row with our own class/CSS (`display: none`), not by removing it — WhatsApp must keep owning it.
- **Count:** read from WhatsApp's row if it shows a number; otherwise compute from `WAWebCollections.Chat` (`archive === true` and `unreadCount !== 0`). Update live when chats are archived/unarchived or messages arrive. Pick one source, document which.
- If there are **no archived chats** at all, hide the button (WhatsApp hides its row in that case too).
- Keyboard reachable in WhatsApp's header tab order; Enter/Space open it.
- Must survive WhatsApp re-rendering the header (observer re-inserts the button once, never twice).
- Header must not overflow when the column is at its 260px minimum.

### Edge cases

- WhatsApp's "Keep chats archived" setting on/off (row position may differ).
- Archived view already open → clicking again does nothing harmful.
- The Communities / Status / Channels pages (other headers) → no button there.
- Both F22 and the F13 held-receipts marker in the archived list.

---

## Acceptance criteria

- [ ] Chats tab → "Chat list" section shows both switches (default on), each saves and applies instantly.
- [ ] F21: badge on group avatars in all six places listed; never on people/channels; correct after fast scrolling and in search.
- [ ] F21: light and dark theme checked; badge sharp with privacy blur on; clicks on avatars unaffected.
- [ ] F22: button left of New chat, matches WhatsApp's header buttons; opens Archived; WhatsApp's row hidden.
- [ ] F22: unread archived count matches WhatsApp's own row (compare by switching off); updates when a new message arrives in an archived chat and when you archive/unarchive.
- [ ] Each switch off restores WhatsApp exactly as before.
- [ ] Missing landmarks → that feature shows "not available" in the panel; WhatsApp keeps working.
- [ ] No console errors. PROJECT.md (files, landmarks, decision on MAIN vs isolated split), WA_INTERNALS.md if used, REQUIREMENTS.md, CHANGELOG updated; manifest minor bump. Result states what was verified in a live WhatsApp session and what only on a mock.

## Result (Coder fills in)

**2026-11-19, Coder — v0.21.0.** New `extension/page/chatlist.js` (MAIN world) + `extension/chatlist.css`; `settings.js` gets `groupBadge` and `archivedButton` (section `chatlist`, both on); manifest lists both files.

Decision: one MAIN-world script for both features — the chat behind an avatar is only in WhatsApp's React props, which the isolated world can't read. Live inspection found that WhatsApp no longer uses `data-icon`; icons are svgs with a `<title>` (recorded in PROJECT.md landmarks).

- **F21:** avatar pictures = profile `img` from WhatsApp's media CDN, the default group avatar (outer svg around the `ic-group-filled` glyph), community photos (`<svg><image>`). Box = outermost square around the picture (a community's two stacked 31px photos share one 48px box). Group = chat id `…@g.us` from React props (picture first, then box). Never inside message rows (`#main` except its header) or our panel. Badge `span.wab-gb` uses WhatsApp's own `ic-group-filled` glyph taken from the page (own fallback glyph), 36% of the box, ring in the list background, light/dark, `filter:none` and outside the blurred `img` (F14 keeps it sharp), `pointer-events:none`. Stale badges are removed when a recycled row now shows a person. A pass takes ~2.5 ms; at most 4 passes a second.
- **F22:** copies the header's Menu button wrapper (so size, hover and focus match WhatsApp's) as `#wab-arch-item`, placed between Menu and New chat, with WhatsApp's `ic-archive` icon and a green count badge (`99+` cap). Click → `.click()` on WhatsApp's own (hidden) Archived row. Count = `WAWebCollections.Chat` chats with `archive` and `unreadCount !== 0` (row number as fallback). `html.wab-arch-on` hides the row; no archived chats → no row → no button. Switch off → button removed, row back.

**Verified live** (owner's WhatsApp, dark theme, script and CSS injected into the page; installed extension not reloaded): button left of New chat, count 2 = WhatsApp's own row and the `Chat` store; row hidden with no gap; clicking opens WhatsApp's Archived view; badges on groups with photos, groups without photos, communities and community sub-groups, none on people; nothing sent, no console errors. The community-photo case was found and fixed during the live check (re-checked with the fixed logic).

**Not verified live yet:** chat header and group info photo (would need opening a chat), search results, forward dialog, new-chat drawer, light theme, privacy blur on together with badges, F1 at 260px, switches toggled from the panel (installed extension is still the old version). Owner to check after reloading the extension.
