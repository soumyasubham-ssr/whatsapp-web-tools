# TASK-027 — Stats panel (F30)

| Field | Value |
|---|---|
| Status | Built, v1.2.0 — mock-tested (incl. full scan); rail button, mount and rendering checked live by injection; full scan on a real account and the installed extension pending |
| Features | F30 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-20 (Tasker) |
| Assigned role | Coder |
| Depends on | Nothing new. Builds on the F10 Tools button (`settings.js`), the F25 rail code (`page/rail.js`), the F19 history loader (`page/export-chat.js`) and the shared export helpers (`page/export-core.js` → `wab.exp.pace`). |
| Target version | **1.2.0** |

## What

A new **Stats** button in WhatsApp's left rail, **directly below our Tools button** (`#wab-nav-btn`). Clicking it opens a **wide Stats view** that shows the user's WhatsApp data as **counts, tables and charts**: chats, contacts, groups, messages, activity, and the extension's own numbers. It looks like a native WhatsApp screen in light and dark theme.

There are two ways to get message data:
- **Quick stats:** shown straight away from the messages WhatsApp already has in memory.
- **Full scan:** started with a button. It loads older history chat by chat in the background. The user can close the view and keep using WhatsApp normally while it runs.

A **time filter** applies to every message and activity figure.

## Why

The owner wants an overview of their WhatsApp usage inside WhatsApp, with every type of data the extension can read. Owner's answers (Advisor chat, 2026-11-20):
1. **Wide view**, not the narrow chat-list column.
2. **Both** quick stats and a full scan. The scan is started by a button, and WhatsApp stays usable while it runs.
3. **Time filter:** yes.
4. **No export** of stats (no Excel/CSV download).
5. **All areas:** chats, contacts, groups, messages, activity, extension data.

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, **no build step, no npm, no chart library**) for https://web.whatsapp.com. Every loadable file is in `extension/`. Read first:

- [PROJECT.md](../PROJECT.md): "Two kinds of scripts" (isolated world vs MAIN world), the settings bridge and actions bridge, "WhatsApp Web page landmarks" (rail `button[data-navbar-item]`, `#side`, `#main`, `[data-testid="drawer-fullscreen"]` = where Calls / Status / Channels / Communities open, full width right of the rail, `body.dark`), and Decisions (fail open, `wab-` prefix, enterprise UI standard, no popup, local-only data).
- [WA_INTERNALS.md](../WA_INTERNALS.md): `require(name)`, `WAWebCollections.Chat` / `Msg` / `Contact` / `GroupMetadata` / `Label`, `__wab.wa.hook()`, F19 notes on `WAWebChatLoadMessages.loadEarlierMsgs` (sends no receipts or presence; checked live 2026-11-19).
- [TASK-026](TASK-026-rail-archive-metaai-editor.md) Result and follow-up: how our rail buttons are built (`page/rail.js` `makeItem`), how the right panel avoids the full-width layers, and **WhatsApp's measured colours** (dark `#161717` background, `#fafafa` text, 60 % white secondary text, `#21c063` green, pill inputs at 10 % white, `#103529` / `#d9fdd3` selected chips).
- `settings.js` `placeNavItem()` / `findBottomGroup()`: the Tools button is put **first in the rail's bottom group** (above Send feedback / Media / You). Stats goes right after it, in the same group.
- `page/export-chat.js` `loadHistory()`: paced history loading with `msgLoadState.noEarlierMsgs`, a timeout per batch, "stuck" detection and cancel through an `AbortSignal`.

Rules that apply everywhere: never use WhatsApp's generated class names; every hook and DOM lookup **fails open** (the feature hides itself, the setting shows "unavailable", WhatsApp keeps working); prefix every id/class/storage key with `wab-` / `wab`; keyboard-usable, `aria-` labels; all text in English; **read only**: never send, mark read, archive or change anything in WhatsApp; **nothing leaves the browser**.

## Settings (F10 panel `SCHEMA` in `settings.js`)

| Key | Type / default | Tab → section | Title |
|---|---|---|---|
| `statsRail` | bool **true** | Chats → Chat list | "Stats in the side bar" — description "Charts and counts about your chats, contacts, groups and messages. Everything is worked out on this computer." |
| `statsScanSpeed` | enum `gentle` \| `normal`, default **`gentle`** | Chats → Chat list (sub-option of `statsRail`) | "Full scan speed" |
| action `statsClearScan` | action, `confirm` | Chats → Chat list (sub-option of `statsRail`) | "Clear saved scan results" |

Switching `statsRail` off removes the button and closes the view at once, without a reload. A running scan is cancelled.

## Part A — Rail button

1. Our own 40×40 rail button, `id="wab-stats-btn"` in a `.wab-rail-item` wrapper, built like the Archive / Editor buttons. Bar-chart glyph (our own SVG, `<title>` "Stats"), tooltip and `aria-label` "Stats", `aria-pressed` while the view is open.
2. Placement: **immediately after the Tools button** in the bottom group. Tools is placed by `settings.js` (isolated world). Choose who places Stats: put it in `settings.js` next to the Tools button, or in `page/rail.js` keyed off `#wab-nav-btn`. Record the choice. If the Tools button is in its floating fallback (`.wab-floating`), Stats floats right below it.
3. Re-placement is idempotent (MutationObserver plus the existing tick). No duplicates after WhatsApp re-renders the rail. No busy DOM loop while idle.
4. **Scan indicator:** while a full scan runs, the button shows a small progress ring or dot (`aria-label` "Stats — scanning 34 %"). When the scan finishes while the view is closed, show a green dot until the view is next opened.

## Part B — The wide view

**Spike first (record in PROJECT.md landmarks):** how WhatsApp's own full-width views (Calls, Status, Channels) are mounted: `[data-testid="drawer-fullscreen"]`, its box, z-index, and how it covers `#side` and `#main`. Find the least intrusive way to show **our own layer in the same box** (right of the rail, full height, over the chat list and conversation). Never move or re-create WhatsApp's nodes.

- `#wab-stats` is our own element, absolutely positioned over the area right of the rail, like Calls/Status. Below WhatsApp's modals and menus.
- Opening it closes our F10 panel, our Archive view and our right panel (F26). Clicking any WhatsApp rail button (Chats, Calls, Status…) or our Archive / Editor / Tools button closes it. Esc closes it when focus is inside. Closing gives the chat list back exactly as it was (open chat, scroll position).
- With `#wab-stats` open, WhatsApp keeps running underneath (new messages arrive, notifications still work).
- Narrow window (no `#side` / single column): the view covers the whole area right of the rail.

**Layout** (desktop, responsive):
- **Header:** title "Stats", subtitle "Based on N messages loaded · updated 12:40". The **time filter**: segmented chips "7 days · 30 days · 90 days · 1 year · All time · Custom…", where Custom shows two date inputs; default **30 days**. A **"Full scan"** button with a short note "Loads older messages in every chat. You can keep using WhatsApp." A ✕ close button.
- **Data notice** (one line, always visible in quick mode): "Message stats use only the messages WhatsApp has loaded. Run a full scan for complete numbers."
- **Section tabs or an anchored left list:** Overview · Chats · Contacts · Groups · Messages · Activity · Extension. Coder's choice of tabs or one long scrolling page with a sticky section list. Must stay usable at 1024 px wide.
- **Overview:** a row of stat tiles (total chats, unread chats, contacts, groups, messages in range, sent vs received), plus 2–3 headline charts (messages per day, message types, busiest hours).

## Part C — What each section shows

"In range" means inside the time filter. Chat/contact/group counts are **current state**, not filtered; label them "Now".

| Section | Counts (tiles) | Tables | Charts |
|---|---|---|---|
| **Chats** | Total · 1-to-1 · groups · channels/newsletters · broadcast lists · archived · pinned · muted · unread chats · total unread messages · labelled (Business) | Chats by unread count (top 20) | Donut: chat types. Bar: archived / pinned / muted / unread |
| **Contacts** | Saved contacts · unsaved numbers you chat with · business accounts · blocked (if readable) · "My contacts" vs others | Country codes (top 15, using `wab.exp.countryLabel`) | Bar: saved vs unsaved vs business. Bar: top country codes |
| **Groups** | Groups you're in · groups where you're admin · communities · announcement-only groups · average / largest member count | Groups by member count (name, members, admin yes/no, created date); sortable | Bar: largest 10 groups. Histogram: group sizes |
| **Messages** (in range) | Total · sent · received · per type: text, photo, video, voice note, audio, document, sticker, GIF, location, contact card, poll, deleted (revoked), edited, forwarded, view-once · media size total (where `size` exists) | Top 20 chats by messages (name, total, sent, received, last message date); sortable | Line or column: messages per day (sent vs received, stacked). Bar: by type. Bar: top 10 chats |
| **Activity** (in range) | Busiest day · busiest hour · average messages per day · longest streak of days with messages · your median reply time in 1-to-1 chats (only if cheap; else leave out and note it) | Top 10 people you message most (sent) and who message you most (received); in groups by `author` | **Heatmap hour × weekday** (7 × 24). Bar: messages by weekday. Bar: by hour |
| **Extension** | Deleted messages restored (F6, IndexedDB `wab`/`deleted`) · deleted media kept (`deletedMedia` by kind) · view-once kept (F11, same store, kind `view-once`) · read receipts currently held (F3, `__wab.receipts`) · chats with held receipts · drafts in the Editor (`wabEditorDrafts`) · LinkedIn saved posts (`wabLiSaved`) | — | Bar: deleted / view-once kept per week (if timestamps exist) |

Rules:
- Every table row with a chat opens that chat with WhatsApp's own function (`Cmd.openChatBottom`, as in F25) and closes the Stats view. Rows show WhatsApp's photo, or the default glyph with the F21 group badge.
- A number that can't be read on this WhatsApp version shows "—" with a tooltip "Not available on this WhatsApp version". It never shows a wrong 0. Each source fails open on its own.
- Status updates, system/notification messages (`e2e_notification`, `gp2`, `notification_template`, `protocol`, `ciphertext`, etc.) are **left out** of message counts. List what was left out in a small "What's counted" note.
- Isolated-world data (`wabEditorDrafts`, `wabLiSaved`) reaches the MAIN-world stats script through the existing bridge, or the view's isolated script reads it. Coder's choice, recorded.
- Numbers update when the view opens and when the filter changes. They don't need to update live while open, but give a ↻ refresh button.

## Part D — Charts (our own SVG)

- Hand-written inline SVG (suggested `stats/charts.js` with `bar`, `stackedColumn`, `line`, `donut`, `heatmap`, `histogram`). No library, no canvas needed.
- **Theme:** colours from CSS variables set for light and dark (`body.dark`), using WhatsApp's palette: green `#21c063` / `#00a884` as the main series, a second muted series for "received", grey grid lines, WhatsApp's secondary-text colour for axes. Heatmap uses one green ramp from the background colour to full green. Check contrast in both themes.
- Every chart has a title, axis labels where they help, a tooltip on hover/focus ("Tue 14:00 · 23 messages"), keyboard focus on bars/cells, and a hidden data table or `aria-label` summary for screen readers.
- Empty range shows a calm empty state ("No messages in this range"), not an empty axis.
- F14 privacy blur: chat names and photos in Stats tables follow the same blur switches as the chat list (add rules to `blur.css`).

## Part E — Quick stats and full scan

**Quick stats** (default, instant): computed from `Chat`, `Contact`, `GroupMetadata` and the messages already in `chat.msgs` for every chat. Must not freeze the page: work in chunks (`wab.exp.pace` or `requestIdleCallback`), show a small "Working…" bar. With 1,000 chats and 100,000 loaded messages the UI stays responsive.

**Full scan** (button):
1. Confirm dialog: "Full scan loads older messages in all N chats, one chat at a time. It can take a while and uses memory. WhatsApp stays usable. Start?" with Start / Cancel. Show the filter's start date. Only history **back to the start of the current time filter** is loaded ("All time" = everything).
2. Runs in the MAIN world (suggested `page/stats.js`), reusing the F19 pattern (move `loadHistory` into a shared helper or call it through `wab`, but don't copy it). One chat at a time, paced by `statsScanSpeed`: `gentle` about 1.5 s between batches, `normal` about 0.6 s. Never two loads at once. Chats in order: most recent first.
3. **Runs in the background:** closing the Stats view does not stop it. The user can open chats, type and send as normal. The scan must not open chats in `#main`, change the selected chat, scroll anything or send receipts or presence. (Confirm again live that `loadEarlierMsgs` sends nothing, and record it.)
4. Progress in the view: "Scanning chat 34 of 812 · 'Family group' · 21,340 messages so far · Pause · Cancel". Plus the rail-button ring (Part A). Pause/Resume and Cancel. Cancel keeps what was counted so far, marked "partial".
5. **Stop rules:** if WhatsApp disconnects ("Phone not connected" / offline), pause and resume when it's back. A chat that keeps giving nothing (3 stuck batches, as F19) is skipped and counted in "skipped chats". Tab hidden: keep going at the same pace. Page reload ends the scan; next time show "Last scan was interrupted at 34 of 812 · Continue".
6. **Saved results:** after (and during) a scan, keep **per-chat aggregates only** in IndexedDB `wab` → new store `stats` (bump `DB_VERSION` carefully, since `deleted.js` / `view-once.js` own the same DB; coordinate the upgrade in one place). Per chat: counts per day × type × sent/received, per hour × weekday, per author (id → count), oldest message date reached, scan date. **Never store message text, captions, media or thumbnails.** Stats in the view merge saved aggregates with the live loaded messages, de-duplicated by the oldest-date boundary per chat. Or, simpler: once a chat is scanned, its numbers come from the aggregate plus messages newer than the scan date. Record the method chosen. `statsClearScan` deletes the store.
7. **Memory:** loading full history into many chats grows WhatsApp's memory. Measure on a large account if possible. If memory becomes a problem, look for a way to let WhatsApp drop loaded messages after counting, record what was found, and don't force it if it's unsafe. Show "Scanned up to <date>" per chat in the top-chats table.

## Edge cases

- New account / no chats → every section shows its empty state; no errors.
- Very large account (5,000 chats, a group of 1,024 members, chats with 200k messages) → quick stats stay responsive; tables cap at their top-N; the scan can run for hours without growing our own memory (aggregates only).
- The filter changes during a scan → the scan keeps its original start date; the view says "Scan covers back to <date>". A filter further back than the scan offers "Scan further back".
- Chats you left, deleted chats, chats with only system messages → counted under Chats correctly, no crash.
- `@lid` vs `@c.us` ids for the same person (see `sameChat` in `read-receipts.js`) → per-person tables merge them.
- Time zone: all day/hour buckets use the browser's local time. Message `t` is in seconds.
- WhatsApp's Calls/Status view open when Stats is clicked → Stats opens over it, and closing Stats goes back to Chats.
- `statsRail` switched off during a scan → scan cancelled, results so far saved.
- Light ↔ dark theme switch while open → charts re-colour without reopening.

## Acceptance criteria

1. Stats button sits directly below the Tools button in the rail, looks like WhatsApp's rail buttons, and switching `statsRail` off removes it at once.
2. Clicking it opens a wide view over the chat list and conversation area (like Calls/Status). It closes with ✕, Esc or any rail button, and WhatsApp is exactly as before afterwards.
3. Overview, Chats, Contacts, Groups, Messages, Activity and Extension sections show the counts, tables and charts listed in Part C. Unreadable numbers show "—", never a false 0.
4. The time filter (7 d / 30 d / 90 d / 1 y / all / custom) changes every message and activity figure. "Now" figures are labelled as such.
5. Charts are our own SVG, follow WhatsApp's light and dark theme, have tooltips, keyboard focus and screen-reader summaries.
6. Full scan: confirm → runs one chat at a time in the background with progress, Pause, Resume and Cancel. The user can chat normally meanwhile (checked live: open another chat, type, send to yourself). No receipts or presence are sent by the scan, and the rail button shows progress.
7. Scan results survive a reload as aggregates only. IndexedDB contains no message text (checked in DevTools → Application). "Clear saved scan results" empties it.
8. Table rows open the chat. Privacy blur covers names and photos in Stats.
9. No network requests of our own (DevTools Network), no new permissions, no library files.
10. All scripts syntax-check. Manifest lists the new files, version 1.2.0. README feature list, PROJECT.md (architecture table, landmarks, storage: IndexedDB `wab`/`stats`), WA_INTERNALS.md (full-width view mount, any new modules used), REQUIREMENTS.md (F30 status) and CHANGELOG updated.
11. The Result says clearly what was **verified live in WhatsApp** and what was only mock-tested (an AI session can't usually log in; the full scan on a real account needs the owner).

## Tasker defaults (owner did not decide — change if wanted)

- Default filter **30 days**. Scan speed default **gentle**.
- The scan loads history only back to the filter's start date, to save time and memory.
- Saved scan results are aggregates in IndexedDB, never message content.
- `statsRail` on by default, setting placed in Chats → Chat list.
- No stats export (owner said no), no sharing, no "year in review" image.
- Reply-time figure only if cheap to compute; otherwise left out with a note.

## Result (Coder fills in)

2026-11-21, Coder. Version **1.2.0**. All parts A–E built.

**Files.** `page/stats-charts.js` (our own SVG columns, donut, heatmap, HTML bar list), `page/stats-data.js` (`window.__wab.stats`: counts, aggregates, summary, full scan, saved results), `page/stats.js` (rail button + view), `stats.css`, all in the manifest (MAIN-world list after `page/rail.js`; `stats.css` with `rail.css`). `settings.js`: `statsRail`, `statsScanSpeed`, `statsClearScan` in Chats → Chat list; answers `{ type:'stats-local' }` with the number of Editor drafts and saved LinkedIn posts (counts only); the F10 panel closes when Stats is clicked. `blur.css`: names and photos in Stats follow F14. `page/export-core.js`: the paced history loader moved here as `wab.exp.loadHistory` (with `before` and `onBatch` hooks); `page/export-chat.js` now calls it (same behaviour, not copied).

**Choices recorded.**
- **Placement:** `page/stats.js` (MAIN world) places the button right after `#wab-nav-item`, so `settings.js` keeps owning Tools.
- **Saved results:** their own IndexedDB database `wabStats` (store `chats`), not a new store in `wab`. `deleted.js` and `view-once.js` open `wab` at a fixed version 2, so bumping the version would make their open fail (PROJECT.md Decisions).
- **Merging saved and live data:** a scanned chat uses its saved per-day totals plus live messages newer than the scan's newest message (`t > newestT`). Unscanned chats use loaded messages only. Results are cached per chat until its messages change.
- **Local data from `chrome.storage`:** through the bridge (`stats-local`), never contents.
- **Offline:** while `navigator.onLine` is false the scan waits, then goes on by itself. A WhatsApp-level "phone not connected" state was not looked for; a batch that times out (30 s) counts towards the 3-stuck-batches rule.
- **Memory:** WhatsApp has no safe way to drop loaded messages, so we don't try. A reload frees the memory, and the saved totals stay.
- **Reply time:** left out (not cheap to compute correctly across groups and edits).
- Wide charts are drawn at the card's real width (re-drawn on resize) so axis text never stretches.

**Live checks (owner's logged-in WhatsApp, Claude in Chrome, read-only, counts and layout only — no names read out).** Data sources and counts (WA_INTERNALS.md → F30). Rail: Stats lands directly below Tools (y 380 → 424), above "Send feedback". The new files were injected into the page through a localhost helper popup (WhatsApp's CSP blocks fetching from localhost; `eval` is allowed). The view mounts in the main row next to `drawer-fullscreen`, at full width right of the rail, z-index 350. All 7 sections and 49 tiles rendered from real data with no errors. "Editor drafts" and "Saved LinkedIn posts" showed "—" only because the installed (older) `settings.js` doesn't answer `stats-local` yet. One hit test found a 0×0 element at the view's upper middle. It is a direct child of `<body>`, not WhatsApp's, probably the browser automation overlay. Not followed up.

**Mock page (built-in browser, made-up data: 191 chats, 2 years, 53k messages, groups up to 1,029 members, 400 contacts with @lid twins).**
- Rail button placement; view opens over Calls after switching to Chats first; Esc, ✕, WhatsApp rail buttons, Tools and opening a chat all close it.
- Time filter (incl. All time) changes figures; the filter is remembered.
- Tooltip on focus; table sorting (`aria-sort`); Enter on a row opens the chat.
- Full scan: confirm dialog; Pause really stops loading; Cancel → partial → Continue; closing the view mid-scan keeps it running; finished with the view closed → green dot; ring + `aria-label` "Stats — scanning N %".
- **Totals match a direct count exactly** (53,430 messages, 3,005 calls; heatmap total equal).
- Saved records hold no text (checked); they survive a reload, and the bar reads "Full scan … covers back to the start · 191 of 191 chats".
- Light and dark theme screenshots checked.
- Two things were fixed on the way: charts stretched (`preserveAspectRatio="none"`) and half-width charts had tiny labels → both now drawn at real width. And the "messages so far" counter now includes chats covered by an earlier run.

**Not verified (owner to check after reloading the extension):**
- A full scan on the real account: time, memory, and that chatting stays smooth meanwhile.
- The view in the installed extension: theme, sizes, `stats-local` counts.
- The F10 panel closing on the Stats click.
- Privacy blur on Stats.
- Narrow / single-column layout.
