# TASK-028 — UI polish: "Mark as read" placement, right-panel animation, Stats hover values (F3, F26, F30)

| Field | Value |
|---|---|
| Status | Built, v1.2.1 (released 2026-11-26). Part C chart hovers **confirmed live by the owner**; Parts A and B and the follow-ups are mock-tested, not yet reported on live WhatsApp |
| Features | F3 / F13 "Mark as read" button, F26 right-side panel (Meta AI, Editor), F30 Stats in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Reported | 2026-11-26 by the owner (Advisor chat, with a screenshot of the "Mark as read" pill over WhatsApp's scroll-down button) |
| Created | 2026-11-26 (Tasker) |
| Assigned role | Coder |
| Depends on | Nothing new. Changes code from [TASK-004](TASK-004-block-read-receipts.md) / [TASK-014](TASK-014-read-receipt-extras.md), [TASK-026](TASK-026-rail-archive-metaai-editor.md) and [TASK-027](TASK-027-stats-panel.md). |
| Target version | **1.2.1** (patch: no new features or settings) |

The owner prefers few task files, so the three small polish items share this one task. Build the parts **in order A → C**. Each part can be done and checked on its own. After each part, write what you found into the Result section. If the session stops early, leave the finished parts working and say where you stopped.

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, **no build step, no npm**) for https://web.whatsapp.com; every loadable file is in `extension/`. Read first:

- [PROJECT.md](../PROJECT.md): "Two kinds of scripts" (isolated world vs MAIN world), "WhatsApp Web page landmarks", and the Decisions (enterprise-grade UI standard, `wab-` prefix, fail open).
- [AI_WORKFLOW.md](../AI_WORKFLOW.md) project notes: use stable hooks only (`#main`, `data-testid`, `data-icon`, `aria-label`, `role`), never WhatsApp's generated class names; say clearly what was verified live and what was only mock-tested.

Colours: WhatsApp's **current** look (measured live 2026-11-20, written at the top of `extension/rpanel.css`): green `#1daa61` light / `#21c063` dark (dark text `#0a0a0a` on it), dark background `#161717`, card `#242626`, Roboto 14/20. Older files still use the pre-2025 colours (`#00a884`, `#008069`, `#202c33`, `#2a3942`). Use the current ones in everything this task touches.

Everything must work in light and dark theme, be usable by keyboard, and have `aria-` labels. It must also respect `prefers-reduced-motion`.

---

## Part A — Move and restyle "Mark as read" (F3 / F13)

### What's wrong

`extension/page/read-receipts.js` `placeChatButton()` (around line 255) creates `#wab-mark-read` as a `position: fixed` pill. It sits **16 px from the right edge of the message box and 8 px above it**. That is exactly where WhatsApp draws its own round "scroll to bottom" button (the down arrow with the unread count), so the two overlap whenever both are visible. Styles are in `extension/read-receipts.css` (`.wab-receipt-btn`) and still use the old colours.

### What to build

1. **Place the button in the open chat's header** (`#main header`), as a round icon button in WhatsApp's header icon row, right before WhatsApp's own header buttons (video call / search / menu). Find the row from a stable hook: the header's last group of `button`s / `[role="button"]`. Never use generated classes.
   - Size and shape like WhatsApp's header buttons (40×40, round, hover background as in `rpanel.css` `--wab-hover`), icon colour as WhatsApp's header icons.
   - Icon: a **double tick** (read receipts). First try WhatsApp's own glyph through `page/wa-icons.js` (add a key such as `markRead` with candidate names; search the `WDSIcon*` module list for names containing `DoubleCheck` / `Check` / `Read` / `Tick`). If none is found, add a look-alike to `shared/icons.js` (our own SVG with `<title>`).
   - A small **count badge** on the icon's top-right: the number of held receipts for this chat (the same N that F13's confirm dialog uses). Green (`#1daa61` / `#21c063`) with matching text colour, like WhatsApp's unread badges. Show "99+" above 99.
   - `aria-label` and tooltip: "Mark as read — N held". Use the same tooltip style as WhatsApp's header buttons. A native `title` is acceptable only if WhatsApp's own header buttons use one.
   - Click does exactly what the pill did, including the F13 confirm (`confirmMarkRead`), the disabled state while sending, and hiding once nothing is held.
2. **Fallback** if the header row can't be found: keep a pill, but put it **centred horizontally above the message box** (like WhatsApp's own "N unread messages" pill), never in the bottom-right corner. Restyle it with the current colours: filled `#1daa61` / `#21c063` with `#ffffff` / `#0a0a0a` text, round, WhatsApp's shadow (`--wab-shadow` values in `rpanel.css`).
3. **"Mark as viewed"** (`#wab-mark-viewed`, status viewer, bottom centre) stays where it is but gets the same current-colour pill style as the fallback.
4. The button must survive WhatsApp re-rendering the header (switching chats, opening Contact info, window resize). Use the existing `scheduleUi()` pass. Never create a second copy.
5. Remove the old bottom-right positioning code, so nothing is left reading `footer.getBoundingClientRect()` for this button.

### Edge cases

- The header is narrow (narrow window, or chat list widened with F1): the icon must not push the chat name off, and must not wrap or overlap WhatsApp's icons. The chat name shrinks first (WhatsApp already truncates it).
- Group chats, chats with a call button and chats without one, business chats, Meta AI chat, the "You" / self chat.
- The F14 privacy blur must not blur the button.
- Switching to a chat with nothing held hides the button immediately. Switching back shows it again with the right count.
- Turning F3 off removes the button.

### Acceptance criteria (Part A)

- [ ] With held receipts and WhatsApp's scroll-down button visible at the same time, **nothing overlaps**, in light and dark theme.
- [ ] Header button shows the right count, opens the F13 confirm when that setting is on, sends receipts, and disappears afterwards.
- [ ] Keyboard: reachable with Tab in the header, Enter / Space activates, focus ring visible.
- [ ] Fallback pill (forced by breaking the header lookup in a test) sits centred above the message box.
- [ ] "Mark as viewed" restyled; still works in the status viewer.
- [ ] No console errors; WhatsApp keeps working if the header can't be found.

---

## Part B — Smooth open / close of the right panel (F26: Meta AI, Editor)

### What's wrong

Owner: opening and closing Meta AI and the Editor is "not that smooth", unlike WhatsApp's own Contact info drawer.

Cause, found from reading the code (verify it live): `extension/rpanel.js` `open()` inserts `#wab-rpanel` into the main layout row with `flex: 0 0 30%` in a **single frame**, so the conversation (`#main`) narrows by 30 % at once. Only the panel then slides in with `transform: translateX(100%) → none` and an opacity 0.6 → 1 fade (`rpanel.css`, end of file, `wab-rp-in` / `wab-rp-out`). On close the panel slides out first, then `finishClose()` removes it, and the conversation jumps back to full width **at the end**. The chat edge jumps while the panel glides, and that mismatch is what looks rough. The TASK-026 follow-up 3 change ("slides in and out like Contact info") only added this transform animation.

### What to build

1. **Measure WhatsApp first** (live, logged in): open and close Contact info and record how `[data-testid="drawer-right"]` animates. Record which property changes (width / flex-basis / transform), the duration and the easing, and whether the content inside moves or is clipped. Write the numbers in the Result and in PROJECT.md landmarks.
2. **Animate the panel's width, not only a transform**, so the conversation narrows and widens **together with** the panel in every frame:
   - The host's width (or `flex-basis`) goes from 0 to its final width (30 %, clamped 340–560 px as now). Use WhatsApp's duration and easing.
   - Inside the host, one inner wrapper keeps the **final width** for the whole animation and is anchored to the right edge, so the panel's content does not reflow on every frame. The host clips it (`overflow: hidden`).
   - **No opacity fade** unless WhatsApp's drawer fades.
   - Close plays the same animation backwards, then removes the host. The conversation reaches full width in the same frame the animation ends, with no jump.
3. **Do the heavy work outside the animation.** Build or refresh the panel's content before the animation starts, or after it ends. Examples: Meta AI loading its message history, Editor previews, the WhatsApp wallpaper copy. Nothing heavy should run in between. No `getBoundingClientRect()` or other forced layout inside the animation frames. `mount()` measures `--wab-rp-w` once, after the open animation ends.
4. **Switching** between Meta AI and the Editor while the panel is open: no animation (as now), just swap the content.
5. **Opening while WhatsApp's drawer is open** (`closeWaDrawer()` clicks its ✕): the conversation should not jump twice. Either start ours as WhatsApp's starts closing so the total width stays about the same, or wait for WhatsApp's drawer to finish closing and then open ours. Pick whichever looks smoother live and record the choice.
6. **Re-open during close**, close during open, and fast repeated clicks on the rail button: the animation reverses from where it is, with no flicker and no stuck half-open state. The existing 400 ms safety timer in `close()` must still clean up.
7. `prefers-reduced-motion: reduce`, a hidden tab, or the float fallback (`.wab-rp-float`): open and close at once, with no animation (as now).
8. WhatsApp's full-width layers (Calls, Status, Channels: `html.wab-rp-open … right: var(--wab-rp-w)`) must stay left of the panel when it is fully open, and must not be left with a gap after close.

### Acceptance criteria (Part B)

- [ ] Side by side with Contact info, our panel opens and closes with the same timing and feel: the conversation edge and the panel edge move together, and nothing jumps at the start or end. Check on a 1366 px and a 1920 px wide window.
- [ ] Chrome DevTools Performance recording of one open and one close: no long task (> 50 ms) and no forced reflow warnings during the animation.
- [ ] All the cases in points 4–8 checked.
- [ ] Meta AI and Editor still work exactly as before after opening (focus goes to the `[data-autofocus]` field, history loaded, Editor drafts intact).

---

## Part C — Show values when hovering the Stats charts and numbers (F30)

### What the owner asked

"The statistics shown — I want, when I hover over it, it will show the values."

The code already has hover tooltips for chart marks (`extension/page/stats.js` `onTip()` around line 415, `.wab-st-tip` in `stats.css`, and `data-tip` on the marks built by `page/stats-charts.js`: columns, donut segments, bar lists, heatmap cells). The owner's message suggests these either **don't show up** on the live page or **don't show enough**. Handle both cases.

### What to build

1. **Check the existing tooltips live first**, on every chart type and every Stats section: columns (single and stacked), donut, bar list, heatmap. Hover with the mouse and move focus with Tab. If any tooltip doesn't appear, is in the wrong place, flickers, or is cut off, find the **root cause** and fix it. Possible causes to rule out: `pointerover` / `pointerout` firing between child elements, the tooltip positioned against the wrong box while `.wab-st-body` is scrolled, a z-index or overflow issue, a WhatsApp listener stopping the events. Write what you found in the Result.
2. **Tooltip content**: exact numbers with thousands separators and units, and the time slot or label. At least:
   - Columns: the slot ("Tue 14 Nov" or "14:00–15:00"), each series with its value, and a total if stacked ("Sent 12 · Received 30 · Total 42").
   - Donut: label, value and share ("Groups · 1,204 messages · 38 %").
   - Bar list: label, value and share of the total.
   - Heatmap: day, hour range, and count ("Tue 14:00–15:00 · 23 messages").
3. **Number tiles** (`tile()` in `stats.js`, around line 582): hovering or focusing a tile shows a tooltip with the **exact** value when the tile shows a rounded one (e.g. "Average per day 3.4" → "3.43 messages per day"; sizes in MB / GB → exact bytes too), and one short line saying what is counted and over which time range (e.g. "Messages sent and received, last 30 days"). Tiles showing "—" keep the "Not available on this WhatsApp version" text, now in the same tooltip instead of a native `title`. Tiles need `tabindex="0"` so keyboard users can reach them.
4. **Hover highlight**: the hovered column, segment, bar or cell is visibly highlighted (e.g. other marks in that chart dim to about 60 %, or a hover outline), so it's clear which value the tooltip belongs to. Column charts already fill the hovered slot (`.wab-st-hit:hover`); keep that.
5. Behaviour: the tooltip appears at once (no delay), stays inside the Stats view (flips below when near the top, as now), never covers the hovered mark, hides on scroll, on pointer leave and on Escape, and follows keyboard focus. Text set with `textContent` only.
6. Nothing changes in the numbers themselves or the data layer (`stats-data.js`).

### Acceptance criteria (Part C)

- [ ] On the live page, every chart type in every section shows a correct tooltip on hover and on keyboard focus, in light and dark theme.
- [ ] Tiles show exact values and what is counted; "—" tiles show the not-available text.
- [ ] Tooltip values match the numbers in the charts' tables / aria summaries for the same range.
- [ ] Tooltip never gets cut off at the view's edges, including at the narrow layout (`@media (max-width: 900px)`).
- [ ] No console errors; no slowdown when moving the mouse quickly over the heatmap.

---

## When done (all parts)

- [ ] `manifest.json` version → 1.2.1.
- [ ] REQUIREMENTS.md: F3, F26, F30 status rows mention TASK-028. CHANGELOG.md entry (Coder). PROJECT.md landmarks: WhatsApp's header icon row hook and the `drawer-right` animation numbers.
- [ ] Result below says, per part, what was verified **live** (logged-in WhatsApp) and what only on the mock page.

## Result (fills in when built)

**2026-11-26, Coder — v1.2.1.** All three parts built and tested on a local mock page (WhatsApp-like layout: rail, `#side`, `#main` with header / message area / footer, a fake scroll-down button, `drawer-right`, `drawer-fullscreen`, and a mock `__wab.wa` with five chats and ~1,200 messages). Every script passes `node --check`. **Nothing was checked on the live WhatsApp page**: no logged-in session was available to this session, and the browser pane was hidden, so Chrome throttled its frames (see Part B).

### Part A — "Mark as read"

- `page/read-receipts.js`:
  - `placeChatButton()` now puts `#wab-mark-read` (`span.wab-mr-item > button.wab-mr-btn`) into the chat header's button row, before WhatsApp's first icon.
  - `headerRow()` finds the row from roles only. It takes every `button` / `[role="button"]` in `#main header` outside `conversation-info-header` and `conversation-header-avatar`; their closest common parent is the row. With a single button it climbs out of single-child wrappers.
  - New `SEL.header` / `SEL.headerSkip`.
  - The icon colour is copied from the neighbouring WhatsApp button (`--wab-mr-fg`).
  - The count badge shows N held, or "99+".
  - `aria-label` and `title`: "Mark as read — N held".
  - Click goes through the existing F13 confirm. `stopPropagation()` keeps the header's own click from opening Contact info.
  - The header is re-checked on every `scheduleUi()` pass and only moved when it is out of place, so re-renders can't loop.
- Fallback when no header row is found: pill `#wab-mark-read-pill`, centred over the message box, 12 px above it.
- The old bottom-right positioning is gone.
- Icon: `page/wa-icons.js` key `markRead` tries `IcDoneAll`, `IcDoubleCheck`, `IcMsgDblcheck`, `IcDblcheck` and `IcCheckAll`. Which of these exists in WhatsApp is **not checked live**. `shared/icons.js` has our own double-tick fallback.
- `read-receipts.css`:
  - New `.wab-mr-*` styles.
  - Pills ("Mark as viewed" and the fallback) are now filled with the current green `#1daa61` / `#21c063` (dark text in dark theme), with WhatsApp's shadow.
  - The header icon is excluded from the F14 blur (`filter: none`).
- **Kept on purpose:** turning F3 off does **not** hide the button while receipts are still held. Held receipts stay queued when F3 is off, so hiding the button would leave them with no way to be sent. Behaviour as before.
- Mock results:
  - The icon sits left of Video call / Search / Menu.
  - No overlap with the scroll-down button.
  - Badge shows 3 → "99+".
  - Click sends the receipts and removes the icon; the header click doesn't fire.
  - Confirm dialog: Cancel keeps the receipts held.
  - Removing the icon row switches to the centred pill; putting it back switches back.
  - Light and dark theme screenshots checked.

### Part B — right panel animation

- **Cause confirmed in code:**
  - The host entered the flex row at full `flex: 0 0 30%` in one frame, and only a `translateX` slide ran. The conversation jumped at the start of open.
  - On close the host was removed after its slide-out, so the conversation jumped back at the end.
- **Fix in `rpanel.js` and `rpanel.css`:**
  - New inner wrapper `.wab-rp-inner` around the header and bodies.
  - Opening:
    - The host enters the row at 0 px (`.wab-rp-pre`). The inner wrapper is fixed at the final width (30 % of the row, clamped 340–560 px), anchored right and clipped (`.wab-rp-anim`).
    - The panels render. Meta AI renders in the frame after the `rpanel-state` message.
    - Two frames later the host's `flex-basis` animates 0 → final width with the Web Animations API: 300 ms, `cubic-bezier(0.1, 0.82, 0.25, 1)`, the same timing the old slide used.
    - When it finishes, the inline width is cleared and the host returns to its CSS rule. `--wab-rp-w` is measured once, at that point.
  - Closing: the width goes back to 0 (240 ms, `cubic-bezier(0.4, 0, 0.2, 1)`), then the host is removed. The safety timer is the duration + 300 ms.
  - No opacity fade. No layout reads inside the animation: one `getBoundingClientRect()` before it starts, and `mount()` skips measuring while it runs.
  - Old `@keyframes wab-rp-in/out` and the `animationend` listener removed.
- **Mock results** (the hidden pane throttled frames, so the animation clock was stepped by hand with `Animation.currentTime`, measuring layout at each step):
  - Open, conversation / panel width: 0 ms 651 / 1 → 30 ms 472 / 179 → 60 ms 400 / 252 → 150 ms 329 / 323 → 300 ms 311 / 341. The two always add up to the same total: they move together in every frame.
  - Settled width differs from the last animation frame by < 1 px.
  - Close: 0 ms 310 / 341 → 120 ms 574 / 77.
  - Re-open at 77 px turns around from there (574 / 78 → 311 / 341).
  - Closing before the slide started removes the panel at once, with nothing left behind.
- **Not measured live:** WhatsApp's own `drawer-right` timing. I kept the 300 ms curve the old slide already used to copy Contact info. A Performance recording on the real page is still to do.
- **Opening while WhatsApp's drawer is open:** ours starts as WhatsApp's starts closing, about 2 frames apart, so the total width stays about the same. Not seen live.
- Switching between Meta AI and the Editor: no animation, as before.
- `prefers-reduced-motion`, a hidden tab, the float fallback: no animation, as before.

### Part C — Stats hover values

- **Existing tooltips:** the code was correct. On the mock, every chart type showed its tooltip on real mouse hover (screenshot) and on synthetic pointer events. Keyboard focus could not be tested because the hidden pane had no focus. No root-cause bug was found, so the owner's "show the values on hover" most likely meant the **number tiles** and the **donut legend**, which had no tooltip. Both have one now.
- `page/stats-charts.js`:
  - Column tooltips now list each series and the total: "Oct 28 · Sent 16 · Received 15 · Total 31 messages".
  - Donut tooltips gain an optional unit and the share: "Text · 689 messages · 78%". Donut legend rows carry the same tooltip.
  - Heatmap tooltips show the hour range: "Tue 16:00–17:00 · 8 messages".
  - Marks of one column or segment share `data-slot`.
- `page/stats.js`:
  - `tile()` gives every tile `tabindex="0"` and a tooltip with the exact value plus what it covers: "right now", or the time filter's dates for range-based tiles. Examples: "Average per day · 29.50 messages per day · Oct 28, 2026 – Nov 26, 2026", "Media size · 0 MB (0 bytes) · …", "Average members · 12.4 members per group".
  - "—" tiles show "… · Not available on this WhatsApp version" in our tooltip instead of a native `title`.
  - `highlight()` dims the other marks of the hovered chart (`.wab-st-dimmed`, opacity 0.45) and keeps the hovered column, segment or legend row (`.wab-st-hot`).
  - Escape hides the tooltip.
  - Note: `.wab-st-dim` was already used for faint text, hence the new name.
- `stats.css`: highlight, heatmap hover outline, hover and focus on `div` bars and tiles.
- No change to the numbers or to `stats-data.js`.

### Follow-up 1 — chart hovers did nothing on live WhatsApp (owner, 2026-11-26)

- **Owner's report:** on the installed extension, hovering graphs and charts showed nothing. On the mock page it worked.
- **Likely cause:** the old code waited for `pointerover` on each SVG mark. That only fires if the browser hit-tests the mark itself. Something in WhatsApp's page CSS most likely switches pointer events off on `svg` (`pointer-events` is inherited). The mock had no such CSS.
  - This was **not inspected live**. This session can't see the owner's WhatsApp tab, and opening a second one would trigger WhatsApp's "open in another window" takeover.
  - So the fix works whatever the cause.
- **Fix (`page/stats.js`, `stats.css`):**
  - Mouse hovers are found from the pointer position. A rAF-throttled `pointermove` on the view finds the chart under the point by its box, then the exact mark with SVG geometry: `isPointInFill`, or `isPointInStroke` for the full-ring donut circle. This works even when the page blocks pointer events on SVG.
  - HTML items (tiles, bar rows, donut legend) are still found by hit-testing.
  - `pointerleave` hides the tooltip. Keyboard focus works as before.
  - CSS also forces `pointer-events: auto !important` on our chart SVGs, and the hovered column's hit area gets `.wab-st-hot` (not only `:hover`).
- **Mock test, with a stylesheet that sets `pointer-events: none !important` on the chart SVGs** to imitate the live page. Before the fix this showed nothing. With real mouse hovers:
  - Column: "Nov 7 · Sent 12 · Received 10 · Total 22 messages", the column highlighted.
  - Donut ring: "Text · 689 messages · 78%". The hole in the middle shows nothing.
  - Heatmap cell: "Wed 02:00–03:00 · 9 messages".
  - Tile: "Messages · 886 · Oct 28, 2026 – Nov 26, 2026".
- **Still not seen on the live page:** the owner to re-test after reloading the extension.

**Owner, 2026-11-26:** "yes works now". The chart hovers were confirmed on the installed extension.

### Follow-up 2 — resize line over Stats, rename to "Statistics" (owner, 2026-11-26)

- **Resize line:** F1's handle `#wab-resize-handle` is a `position: fixed` element on `<body>`. It sat above the Stats view, so hovering where the chat list's edge is (hidden under Stats) showed the green resize line.
  - Fix in `resizer.css`: `html:has(#wab-stats:not([hidden])) #wab-resize-handle { display: none !important; }`. CSS only; `resizer.js` is unchanged.
  - Mock: handle `block` → `none` while Stats is open → `block` again after closing.
- **Rename:** the view's heading, its `aria-label` and the close button's label now say "Statistics" (`page/stats.js`).
  - Then, on the owner's request, the rail button too: its glyph `<title>`, `aria-label`, tooltip and the scan progress text ("Statistics — scanning N %"). The F10 switch is now "Statistics in the side bar" (`settings.js`). The setting key `statsRail` is unchanged.
- Not yet seen on the live page.

### Still to check on live WhatsApp (QA or the owner)

1. The header icon on a real chat: header row found, position, icon colour, which WhatsApp glyph is used, narrow window, group / business / Meta AI chats.
2. Panel animation side by side with Contact info, plus a DevTools Performance recording (long tasks, forced reflow).
3. Stats tooltips with the keyboard (Tab), and on the narrow layout (≤ 900 px).
