# Changelog

Every notable change to code, docs or decisions, newest first. Each entry says the role that made it.

## 2026-11-26

- **Auditor** — Checked the docs against the code, manifest and git:
  - **Code:** every file in `extension/` is loaded by `manifest.json`, none is missing, and every file is listed in PROJECT.md. No `console.log`, `debugger` or TODO leftovers. All scripts pass `node --check`. No code changes were needed.
  - **README:** "Stats" → "Statistics"; the install step now names the v1.2.1 zip.
  - **PROJECT.md:** Statistics naming, the resize handle hidden over Statistics, and four Decisions rows (Statistics name; no Chrome side panel; `ref/` deleted; release v1.2.1).
  - **REQUIREMENTS.md and TASK-028:** the owner confirmed the chart hovers live.
  - **Files:** `ref/` (third-party reference extensions, never in git) and the old v1.0.0 builds in `dist/` deleted on the owner's request. `.keys/` (CRX signing key) kept.
  - **Git:** all work since v1.0.0 (TASK-026, TASK-027, TASK-028) committed and pushed to `main`; release **v1.2.1** published with a ZIP and a signed CRX.

- **Coder** — TASK-028 follow-up 2 (owner confirmed the chart hovers now work):
  - F1's resize line no longer shows over the Stats view (`resizer.css`, a CSS-only rule).
  - The Stats window is now titled **Statistics**. Owner's follow-up: the rail button (tooltip, label, scan progress text) and the Tools switch ("Statistics in the side bar") renamed too.
  - Mock-tested.

- **Coder** — TASK-028 follow-up 1 (owner: "the hovers do not work on graphs and charts"):
  - Stats chart tooltips are now found from the mouse position with SVG geometry, instead of waiting for pointer events on the chart marks. The live page most likely blocks those events on SVG.
  - Mock-tested with SVG pointer events blocked: columns, donut, heatmap and tiles all show their values.
  - Live re-test pending.

- **Coder** — Built [TASK-028](tasks/TASK-028-ui-polish-markread-panel-stats.md), **version 1.2.1**:
  - **Mark as read** is now a double-tick icon with a count in the chat header (before WhatsApp's icons), so it no longer covers the scroll-down button. Fallback: a pill centred above the message box. Current WhatsApp colours.
  - **Meta AI / Editor panel** opens and closes by animating its width, so the conversation narrows and widens with it instead of jumping. The content renders before the animation starts.
  - **Stats**: number tiles and donut legends now have tooltips with exact values and what is counted. Column tooltips list each series and the total; heatmap tooltips show the hour range. The hovered column or segment is highlighted.
  - Changed files: `page/read-receipts.js`, `read-receipts.css`, `page/wa-icons.js`, `shared/icons.js`, `rpanel.js`, `rpanel.css`, `page/stats-charts.js`, `page/stats.js`, `stats.css`, `manifest.json`.
  - Mock-tested only; live check pending.
  - PROJECT.md (header button-row landmark, F3 placement), REQUIREMENTS.md and README updated.

- **Tasker** — Wrote a task from the owner's Advisor chat:
  - [TASK-028](tasks/TASK-028-ui-polish-markread-panel-stats.md) (target v1.2.1), three parts:
    - A: "Mark as read" moves into the chat header as a double-tick icon with a count, because it covered WhatsApp's scroll-down button. The fallback is a centred pill. Current WhatsApp colours.
    - B: the right panel (Meta AI, Editor) animates its width so the conversation moves with it, matching WhatsApp's Contact info drawer.
    - C: Stats tooltips are checked live and fixed if broken. Every chart and number tile shows exact values on hover and focus.

## 2026-11-21

- **Coder** — Built [TASK-027](tasks/TASK-027-stats-panel.md) (F30 Stats), **version 1.2.0**:
  - New files: `page/stats-charts.js`, `page/stats-data.js`, `page/stats.js`, `stats.css`.
  - A Stats rail button below Tools opens a wide view: counts, tables and SVG charts for chats, contacts, groups, messages, activity and extension data, with a time filter.
  - A background full scan, with pause / cancel / continue. Its totals are saved in IndexedDB `wabStats`, with no message text.
  - New settings: `statsRail`, `statsScanSpeed`, `statsClearScan`.
  - The history loader is now shared as `wab.exp.loadHistory`, used by chat export too.
  - Mock-tested, and checked live by injection: placement, mount, real data.
  - PROJECT.md (files, storage, landmarks, decision, risk), WA_INTERNALS.md (F30), REQUIREMENTS.md and README updated.

## 2026-11-21

- **Coder** — TASK-026 follow-up 4:
  - Archive rows get a WhatsApp-style menu: Unarchive, Mute, Mark as read/unread, Delete, and Open WhatsApp's Archived view.
  - The Chats rail button no longer looks selected while Archive is open (the selection pill is found and hidden).
  - Mock-tested only.

- **Coder** — TASK-026 follow-up 3 (owner's third test):
  - **Editor:** "Send to chats" now looks like WhatsApp's Forward window; the draft name moved into the panel header; selection toolbar removed; WhatsApp-style search boxes; the send status no longer overlaps.
  - **Right panel:** slides in and out like Contact info.
  - **Archive:** styled like WhatsApp's chat list, with photos and no back arrow.
  - **Rail:** the Chats button is not shown as selected while Archive is open.
  - **Tools panel:** the tab bar is outside the scrolling area.
  - Mock-tested only (Claude in Chrome disconnected).

## 2026-11-20

- **Coder** — TASK-026 follow-up 2 (owner's second test):
  - **Meta AI:** WhatsApp-style message menu (reactions, Reply with quote, Copy, Star, Good/Bad response with WhatsApp's own dialog, Delete for me), WhatsApp's wallpaper, selectable text.
  - **Channels:** posts no longer cropped next to the panel.
  - **Editor:** rebuilt with WhatsApp's own icons (new `page/wa-icons.js` + `shared/icons.js`), its formatting bar, a compose-style text card, chip tabs, a selection toolbar, and no outer scroll.
  - Docs: PROJECT.md (landmarks: wallpaper, bubble widths, icons), WA_INTERNALS.md (message actions, icons), TASK-026 Result.

- **Tasker** — Wrote [TASK-027](tasks/TASK-027-stats-panel.md) (F30 Stats panel, target v1.2.0): Stats rail button below Tools, wide view with counts / tables / SVG charts for chats, contacts, groups, messages, activity and extension data, time filter, background full scan with saved aggregates (IndexedDB `wab`/`stats`, no message content). Owner's answers: wide view, quick + full scan, filter yes, no export, all areas. F30 added to [REQUIREMENTS.md](REQUIREMENTS.md).

- **Coder** — TASK-026 follow-up after the owner's test (still v1.1.0, unreleased):
  - Meta AI replies (`rich_response`) are now shown, with Markdown.
  - The right panel no longer covers Calls / Status / Channels / Communities.
  - WhatsApp's measured colours and shapes are applied to the panel, Meta AI, Editor, previews and Archive.
  - Bluesky preview removed; the Editor's outer scrollbar is hidden.
  - PROJECT.md (new landmark), REQUIREMENTS.md and the TASK-026 Result updated.

- **Coder** — Built [TASK-026](tasks/TASK-026-rail-archive-metaai-editor.md) (F25–F29), **version 1.1.0**.
  - **New:**
    - `page/rail.js` + `rail.css`: rail order, Archive button and Archive view with search; replaces F22.
    - `rpanel.js` + `rpanel.css`: right panel host.
    - `page/meta-ai.js` + `meta-ai.css`.
    - `shared/waformat.js`.
    - `editor/` (`editor.js`, `editor.css`, `styles.js`, `symbols.js`, `previews.js`, `previews.css`, `li-library.js`).
    - `page/editor-send.js`.
    - `linkedin/li.js` + `li.css`.
  - **Changed:**
    - `settings.js`: Editor tab, new switches, `archivedButton` removed.
    - `chatlist.js` / `chatlist.css`: F22 removed.
    - `blur.css`: new views blurred.
    - Manifest: v1.1.0, linkedin.com host permission, new content-script entries.
    - README.
  - **Tested:**
    - On mock pages: everything except real sends.
    - Live, read-only: rail, drawer, Meta AI chat id, paste into the message box, and the 2026 LinkedIn page structure.
    - Still to test in the installed extension: real sends and LinkedIn features on linkedin.com.
  - **Bugs found and fixed while testing:** Markdown paste turned bold into italic; a MutationObserver loop in `li.js` that blocked the insights save, and the same risk in `rail.js`.
  - PROJECT.md (architecture, landmarks, storage keys), WA_INTERNALS.md and REQUIREMENTS.md updated.

- **Tasker** — Wrote [TASK-026](tasks/TASK-026-rail-archive-metaai-editor.md): **one task for F25–F29** (owner asked for as few task files as possible), built in parts A → F: rail order + Archive view with search (replaces F22) → right panel host + Meta AI chat → Editor core (WhatsApp + Unicode styles, fonts, lists, symbols, `:` emoji, Smart Paste, Markdown) → drafts library → previews + send to open chat + paced send to chats → LinkedIn on-page features. New Editor tab in the panel; target version 1.1.0. Tasker defaults listed in the task (switches on, insert-without-send, cap reuses `forwardMax`, Unicode CLDR emoji data, LinkedIn only).
- **Manager** — Recorded F25 (rail order, Archive), F26 (right panel, Meta AI), F27 (Editor writing + drafts), F28 (previews, sending), F29 (LinkedIn features) in REQUIREMENTS.md from the owner's Advisor-chat answers. PROJECT.md Decisions: rail re-ordered visually only; own Archive list replaces F22; one right panel at a time; Meta AI as our own chat window; Editor rebuilds Post Formatter (`ref/ref extend`) without sign-in, Pro/paywall and AI, LinkedIn features kept; WhatsApp formatting as a style variant and the default; extension also runs on linkedin.com; **sending new text to many chats allowed** (cap `forwardMax`, 1–4 s random gap) — reverses "no bulk messaging" for this feature. Three new risks. F22 marked "to be replaced by F25"; backlog note updated.

- **Coder** — Release prep, **version 1.0.0** (first public release on GitHub).
  - **Code check:** all scripts pass a syntax check. No `console.log`, `debugger`, TODOs or test hooks remain.
  - **Fixed:** privacy blur didn't cover the extension's own message blocks, so the restored deleted-message text and the deleted / view-once media stayed readable with blur on. `blur.css` now blurs them under the "Messages" and "Photos, videos and stickers" switches (found in the screenshot demo; checked there).
  - **Manifest:** description shortened to 118 characters (the Chrome Web Store limit is 132) and `homepage_url` added.
  - **Repo files:** `LICENSE` (MIT, owner's choice) and `.gitignore`, which keeps `ref/`, `dist/`, `*.crx`, `*.pem` and `.keys/` out of git.
  - **Release files:** `dist/whatsapp-web-tools-v1.0.0.crx` (packed by Chrome, signed with `.keys/whatsapp-web-tools.pem`) and `dist/whatsapp-web-tools-v1.0.0.zip` (for Load unpacked).
  - **Docs:** new README (features, install, privacy, disclaimer). Screenshots come from `docs/screenshots/demo.html` with made-up data, and `docs/screenshots/README.md` explains how to make them again.
- **Auditor** — Pre-release audit, before publishing to GitHub.
  - **Manifest:** matches the files on disk (34 files, all loaded, none missing).
  - **Task statuses corrected** to match recorded evidence: TASK-004/005/006/010 (verified live in TASK-012), TASK-022/023 (seen in the owner's installed extension), and REQUIREMENTS F20–F24. TASK-009 stays mock-tested only.
  - **Owner's checks:** the owner's chat report "all done" (2026-11-20) is recorded for TASK-024/025 and BUG-010 as the owner's own report, not observed by an AI session.
  - **Privacy:** the owner's WhatsApp List names were replaced with neutral names in TASK-025, WA_INTERNALS.md and REQUIREMENTS.md. No phone numbers, contact names or e-mail addresses were found in docs or code.
  - **Not changed:** the settings keys of the export options and the debug entries are not listed in the docs; `SCHEMA` in `settings.js` is the documented source.
  - Git sync: off (the folder is not a git repository yet).

## 2026-11-19

- **Coder** — Fixed [BUG-010](tasks/BUG-010-ui-polish-and-other-tabs.md) (6 owner reports), version 0.24.1.
  - **Calls/Channels glitch:** on Calls, F22 used the Calls header's Menu button and put its button in WhatsApp's main layout row, which pushed the chat list out from behind the Calls view. Menu is now looked up inside New chat's own header.
  - **Tools button dead on Status/Channels/Communities/You:** the panel opened behind those views. The button now switches to Chats first.
  - **Small fixes:**
    - The List chips wrap onto several rows.
    - Header gaps are an even 8 px (the copied wrapper's extra margin is removed).
    - The "N of M features active" count and meter are removed; only the "not available" warning remains.
    - Sub-options start at the same left edge, with a thin accent bar (owner's choice "a").
  - Checked live by injection. PROJECT.md decisions updated.
- **Coder** — Built [TASK-025](tasks/TASK-025-forward-list-chips.md) (F24 your Lists as chips in the forward dialog), version 0.24.0.
  - New `page/forward-lists.js` and chip styles in `forward.css`, plus setting `forwardListChips` (Chats → Forward, on).
  - Lists are `Label` models of type 5 (Business labels, type 4, included too).
  - Chips change WhatsApp's own selection (`selections.setVal` from the chat list's React props). They repeat the dialog's rules: `maxChats`, one group for already-forwarded messages, `canSend` / `isDisabled`.
  - Your own ticks are tracked via `selections.on('all')`, and the source chat is skipped.
  - Verified live by injection on the owner's 5 Lists (nothing sent). Two bugs were found and fixed during the test: `stale` is true on every label, and a closed dialog lingers about 1 s.
  - WA_INTERNALS.md, PROJECT.md, REQUIREMENTS.md updated.
- **Coder** — Built [TASK-024](tasks/TASK-024-forward-limit-paced.md) (F23 forward to more chats, paced), version 0.23.0.
  - New `page/forward.js` + `forward.css`, and settings section Chats → Forward (`forwardBoost` off, `forwardMax` 5–50, default 20).
  - The 5-chat limit is `WAWebServerPropConstants.MULTICAST_LIMIT_GLOBAL`. It is raised only while a forward dialog is mounted, which is detected by wrapping `ForwardMessageFlowLoadable`. The dialog keeps the value from its first render.
  - `forwardMessagesToChats` is split into batches of 5 with 2–4 s gaps, with a progress line and Cancel. The typed message waits for each chat's batch. Forwards queue one at a time, with no retry.
  - "Forwarded many times" stays at 1 (fixed in WhatsApp's code).
  - Limit verified live by injection (cap 20 and 10, WhatsApp's own toast shows the cap); batching tested with a fake send. A real forward to 6+ chats is not tested yet.
  - WA_INTERNALS.md, PROJECT.md, REQUIREMENTS.md updated.
- **Tasker** — Wrote [TASK-024](tasks/TASK-024-forward-limit-paced.md) (F23: forward to up to `forwardMax` chats, 5 per batch with a 2–4 s gap, progress + Cancel, new Chats → Forward section, `__wab.forward.limit()`) and [TASK-025](tasks/TASK-025-forward-list-chips.md) (F24: List chips under the forward dialog's search box; add / untick / several at once, source chat and My status skipped, cap respected; must change WhatsApp's own selection). Owner asked for 2–3 tasks, so each feature has one; both start with a live spike. Tasker defaults: F23 off / cap 20 (5–50), F24 on, built-in filters (All, Unread, Favourites, Groups) not shown as chips, never auto-retry a failed batch.
- **Manager** — Recorded F23 (higher forward limit, paced) and F24 (Lists in the forward dialog) in REQUIREMENTS.md with the owner's answers and build order (TASK-024 → TASK-025). PROJECT.md: decision to cap and pace forwarding (owner chose this over removing the limit), new ban-risk entry. Backlog note on bulk sending clarified.

- **Coder** — Built [TASK-021](tasks/TASK-021-keep-view-once.md) (F11 keep view-once messages), version 0.22.0. New `page/view-once.js` + `view-once.css`: incoming view-once media downloaded on arrival with WhatsApp's own downloader (no open/played call), kept in the shared `deletedMedia` store (`vo_` rows, same cap), "View-once · kept" line with View (own modal) and Download. Panel: `keepViewOnce` (off) in Chats → Messages; storage row renamed "Saved messages and media" / "Clear kept media". Download path verified live on a normal photo (ack unchanged); full flow mock-tested; real view-once needs the owner's second phone. PROJECT.md, REQUIREMENTS.md updated.

- **Coder** — Fixed [BUG-009](tasks/BUG-009-device-label-overlaps-text.md) (F7 device label covered short messages), version 0.21.1. WhatsApp reserves room for the time with a hidden copy of it after the text; `page/device.js` now adds an invisible copy of the label there (`.wab-device-ghost`). Verified live by injection: overlaps on short messages 8 → 0. PROJECT.md, REQUIREMENTS.md updated.

- **Coder** — Built [TASK-023](tasks/TASK-023-group-badge-archived-button.md) (F21 group badge, F22 Archived button), version 0.21.0. New `page/chatlist.js` (MAIN world: chat id from React props, `@g.us` → badge; Archived button copied from the header's Menu button, opens WhatsApp's own hidden row, unread count from the `Chat` store) and `chatlist.css`; switches `groupBadge` / `archivedButton` in Chats → Chat list. Live findings recorded in PROJECT.md: WhatsApp dropped `data-icon` (icons now carry `<title>`), Archived row `chatlist-panel-archived-button`, community avatars are `<svg><image>`. Verified live by injection in the chat and archived lists; header, search, forward, new-chat and light theme still to check.

- **Coder** — Built [TASK-022](tasks/TASK-022-settings-tabs.md) (F20 settings tabs), version 0.20.0. `settings.js`: `TABS` → `SECTIONS.tab` → `SCHEMA.section`; sticky tab bar (Privacy · Blur · Chats · Export · About, Developer in debug mode), keyboard tabs pattern, last tab in `wabPanelTab`, red dot on tabs with unavailable features, icon-only below 340px; Messages and Status moved into Chats; new About tab with shortcuts, privacy note and Reset all settings (old footer removed). Mock-tested; live check in WhatsApp pending. PROJECT.md, REQUIREMENTS.md updated.

- **Tasker** — Wrote [TASK-022](tasks/TASK-022-settings-tabs.md) (F20 settings tabs + About tab with Reset all settings), [TASK-023](tasks/TASK-023-group-badge-archived-button.md) (F21 group badge + F22 Archived button, both in the Chats tab) and [BUG-009](tasks/BUG-009-device-label-overlaps-text.md) (F7 label covers short messages). Owner asked for few task files, so F21 and F22 share one task. Tasker defaults where the owner didn't decide: icon-only tabs below ~340px, no settings search, both new switches on by default.
- **Manager** — Recorded F20 (settings tabs: Privacy · Blur · Chats · Export · About), F21 (group badge on group photos everywhere, sharp under blur, own switch) and F22 (Archived button left of New chat, unread count, original row hidden, own switch) in REQUIREMENTS.md with the owner's answers and the build order (TASK-022 → TASK-023; BUG-009 any time). PROJECT.md Decisions: panel split into tabs, Messages + Status merged into Chats (owner).

- **Coder** — Fixed [BUG-008](tasks/BUG-008-deleted-media-download-fails.md) (F12 deleted media never restored), version 0.19.1. WhatsApp's `downloadAndMaybeDecrypt` needs `mimetype` and a `downloadQpl` logger; `page/deleted.js` now keeps `mimetype`, `mediaKeyTimestamp` and WhatsApp's own media type in the download keys and passes a no-op `downloadQpl`. Verified live: the fixed call downloads real image/video/document byte-exact; the old call still fails. Full delete-for-everyone flow still needs the owner's second phone. WA_INTERNALS.md, REQUIREMENTS.md, TASK-013 updated.
- **Coder** — Built [TASK-020](tasks/TASK-020-export-chat-history.md) (F19 export chat history), version 0.19.0. New `page/export-chat.js` (panel action `export-chat`): loads older messages with WhatsApp's `loadEarlierMsgs({ chat, msgCollection })`, paced (Safe ≥ 1.5 s, Fast ≥ 0.3 s between batches), then writes an HTML transcript / xlsx / csv for the chosen chat and date range; optional media in the HTML (≤ 1 MB inside, larger as separate files). Panel: `multi` lists can be `single` (radio), new `date` type. `wa.js`: `HOOK_POINTS.loadEarlierMsgs`. Verified live on the owner's data with files kept in memory: group and 1:1 chats in all three formats, date limits, Safe pacing (~2 s per batch) and Cancel (no file), 44 media embedded + 2 videos as separate files, **0 receipts / presence / typing sent**. Rendering checked on a mock chat. Found: the media downloader needs `mimetype` and `downloadQpl` — F12 (`deleted.js`) doesn't pass them, so deleted-media restore likely fails (recorded in WA_INTERNALS.md; needs a bug fix). WA_INTERNALS.md, PROJECT.md, REQUIREMENTS.md updated.
- **Owner** — Tested [TASK-019](tasks/TASK-019-export-group-members.md) (F18 export group members) as the installed extension: works. F18 → confirmed.

## 2026-11-18

- **Coder** — Built [TASK-019](tasks/TASK-019-export-group-members.md) (F18 export group members), version 0.18.0. New `page/export-group-members.js` (panel action `export-group-members`): groups you're in (left groups excluded), All / Unsaved numbers only, Exclude admins, xlsx ("All members" + one sheet per group) / csv / vcf (one card per number). Member lists not loaded yet are fetched with WhatsApp's own `queryAndUpdateGroupMetadataById`, ≥ 1 s apart. Panel: new `multi` schema type (searchable checkbox list, Select all, "N of M selected", hints), action button disabled until a group is chosen; bridge `reportOptions` carries an optional `hint`. `wa.js`: `HOOK_POINTS.groupQuery`, `meUser`. Verified live on the owner's data with the file kept in memory: 103 groups / 8,176 members, admin flags match the stores, Cancel leaves no file, the 104-sheet workbook is well-formed with phone numbers as text. Paced query path and panel tested on mocks. WA_INTERNALS.md, PROJECT.md, REQUIREMENTS.md updated.
- **Coder** — Built [TASK-018](tasks/TASK-018-export-contacts.md) (F17 export contacts + shared export layer), version 0.17.0. New `page/export-core.js` (`window.__wab.exp`: CSV with BOM and formula guard, vCard 3.0, own `.xlsx` writer, save, pacing/cancel, calling codes) and `page/export-contacts.js` (panel action `export-contacts`: chat list / all contacts, account type, unread, country, label, unsaved, xlsx/csv/vcf). Owner chose an own `.xlsx` writer over bundling SheetJS — no library added. Bridge: `reportOptions` for dynamic selects; panel: `dynamic` / `hideIfEmpty` enums. Data hooks checked live (Contact `phoneNumber` on `@lid`, `getIsMyContact`, Label). Verified live on the owner's data with the file kept in memory (no download): 14 option combinations, 2,839 merged contacts, ≤ 18 ms main-thread blocks, Cancel leaves no file, the real workbook's XML is well-formed. Test files opened in real Excel (xlsx and csv). WA_INTERNALS.md, PROJECT.md, REQUIREMENTS.md updated.
- **Coder** — Built [TASK-017](tasks/TASK-017-blur-shortcut.md) (F16 Alt+X), version 0.16.0. `blur.js` listens for Alt+X (capture, `e.code`, no Ctrl/Meta/Shift), swallows the key, asks `settings.js` to flip `privacyBlur` through the new `set-setting` bridge message (allow-listed keys only) and shows a "Privacy blur on/off" toast. Panel: "Keyboard shortcut" switch (on) in the Blur section. Clash check: no Alt+X / `KeyX` handling in WhatsApp's loaded scripts, and a live Alt+X in WhatsApp changed nothing. Live: the injected listener caught Alt+X and toggled on/off. Mock (real key presses): toggles while typing without typing the "x", panel switch follows, shortcut off does nothing, other keys rejected. PROJECT.md (bridge `set-setting`, decision), REQUIREMENTS.md updated.
- **Coder** — Built [TASK-016](tasks/TASK-016-blur-on-idle.md) (F15 blur when idle), version 0.15.0. `blur.js`: activity events (mouse move, pointer down, key, wheel, touch; passive, capture) only store a timestamp; one timer re-arms itself for the remaining time. After `idleSeconds` with the tab visible, `html.wab-idle` shows `#wab-idle-shield`, which blurs the page with `backdrop-filter` and swallows the click that wakes it. Panel: "Blur when idle" with "After" and "Strength" sliders. Mock-tested (timing, typing keeps awake, hidden tab, switch off, 0 timers for 2,000 mouse moves) and verified live in the owner's WhatsApp by injecting the script (blur after 10 s, real mouse move wakes, shield on top; the waking click tested with dispatched events — a real click on a chat row was not allowed). REQUIREMENTS.md, PROJECT.md updated.
- **Coder** — Built [TASK-015](tasks/TASK-015-privacy-blur.md) (F14 privacy blur), version 0.14.0. New `blur.js` (sets `html.wab-blur-*` classes and `--wab-blur-*` strengths from `wabSettings`) + `blur.css` (all selectors on WhatsApp's `data-testid` hooks, inspected live). Blur section in the panel: master switch, six items with Strength sliders, typing box, reveal instantly, show-all on app hover; the panel now nests a third level and disables a row when any ancestor is off. Verified live in the owner's WhatsApp (dark theme) by injecting the CSS: every item blurs, hover reveals the whole message/row, sliders/switches/app-hover/master work, time/ticks/unread counters and the full-size viewer image stay clear. Also confirmed live for TASK-014: chat rows carry the chat at React `data.data.id` (`@lid` / `@g.us`). PROJECT.md (files, `data-testid` landmarks, decision), REQUIREMENTS.md updated.
- **Coder** — Built [TASK-014](tasks/TASK-014-read-receipt-extras.md) (F13 read-receipt extras), version 0.13.0. `page/read-receipts.js`: "Ask before marking as read" (`confirmMarkRead`, off) opens our own focus-trapped dialog (Escape = Cancel, Enter = Send, light/dark) before the button sends; F8 never asks. "Mark chats with held receipts" (`markHeldChats`, on) puts an eye-slash icon after the chat name on chat-list rows with held receipts; the chat id comes from WhatsApp's React props on the row, with a unique-title fallback. `__wab.receipts` gains `onChange`, `heldChats`, `sameChat`; `pendingFor`/`sendPending` now match `@lid`/`@c.us` forms of the same chat (fixes the TASK-009 risk). Both switches under F3 in the panel. Mock-tested in the browser; **not yet tested live**. PROJECT.md (chat-row landmark, decision), REQUIREMENTS.md updated.
- **Coder** — Built [TASK-013](tasks/TASK-013-restore-deleted-media.md) (F12 restore deleted media), version 0.12.0. `page/deleted.js` now copies media fields (`directPath`, `mediaKey`, hashes, mime, size, filename) and, when a message turns `revoked`, downloads it with WhatsApp's `WAWebDownloadManager` and keeps the blob in IndexedDB `wab`/`deletedMedia` (DB version 2; cap 200 MB / 300 items, >100 MB skipped). The red block shows the photo/sticker, plays video/GIF/voice/audio, shows documents as a file chip, with a Download link (`deleted_<sender>_<date>.<ext>`); failures say "Media no longer available". Panel: "Also keep deleted media" under F6 (default on) and "Deleted-message storage" row with live usage and a Clear button (asks first). Bridge: new `__wab.reportInfo` info line; `confirm` for actions. `wa.js` gets `HOOK_POINTS.mediaDownload`. Mock-tested in the browser (revoke flow, reload, cap, clear, v1→v2 upgrade, downloader missing); **not yet tested live**. PROJECT.md, REQUIREMENTS.md, WA_INTERNALS.md updated.
- **Coder** — TASK-012 live tests with the owner's second phone, version 0.11.3. Confirmed BUG-004 (voice note stays unplayed until "Mark as read") and BUG-005 (never shown online) fixes; F5 typing and F3 status views work. Found and fixed [BUG-006](tasks/BUG-006-deleted-message-id-changes.md): F6 never restored anything because WhatsApp changes a message's id on revoke (now looked up via `protocolMessageKey.id`; verified live). Found [BUG-007](tasks/BUG-007-streamed-video-status-no-download.md): first view of a video status is streamed, F9 button stuck on "Loading…"; now tells you to open the status again. F3–F6 and F9 marked verified live in REQUIREMENTS.md; WA_INTERNALS.md records the revoke event order.
- **Coder** — Did [TASK-012](tasks/TASK-012-waincognito-review.md) (review of F3–F9 against WAIncognito), version 0.11.1. Listed every sender of receipts, presence and chat states in WhatsApp's loaded code (read-only, live). Two leaks found and fixed: [BUG-004](tasks/BUG-004-voice-note-played-receipt-leaks.md) voice-note/view-once "played" bypassed F3 (`markPlayed` now held) and [BUG-005](tasks/BUG-005-pushname-presence-leaks-online.md) profile-name sync sent a typeless (= available) presence past F4 (`sendPresenceStatusProtocol` now hooked). F5, F7, F8 confirmed equivalent; F6 different by design; F9 streamed-video case left as an open live check. WA_INTERNALS.md, REQUIREMENTS.md updated. Mock-tested; second-phone tests pending.
- **Coder** — TASK-011 live re-check after the owner reloaded the extension: focus, action options, test action progress/result/cancel all work in WhatsApp. Fixed a live-only bug: WhatsApp styles bare `<select>` as full width with no arrow, which squeezed the row title; `settings.css` now sizes `.wab-select` itself.
- **Coder** — Built [TASK-011](tasks/TASK-011-settings-panel.md) (F10), version 0.11.0: the F2 popup is replaced by a settings panel inside WhatsApp's chat list column (mounted in `#side.parentElement`, below WhatsApp's drawers), opened from the same rail button. `settings.js` now has one `SCHEMA` for rendering, defaults and validation (switch, slider, select, action types; sections; sub-options); F8 shown under F3. `page/bridge.js` adds the actions bridge (`__wab.onAction`, progress, cancel). Debug test entries behind `localStorage.wabDebug`. Verified live in WhatsApp (placement, values carried over, toggling, Escape/rail close, no console errors); last polish mock-tested. PROJECT.md (files, storage, actions contract, landmarks, decision), REQUIREMENTS.md (F2 superseded, F10 done), README updated.
- **Tasker** — Wrote tasks for F10–F19: [TASK-011](tasks/TASK-011-settings-panel.md) settings panel in the left column (schema-driven settings, switches/sliders/selects, status badges, new **actions bridge** for exports), [TASK-012](tasks/TASK-012-waincognito-review.md) review of F3–F9 against WAIncognito, [TASK-013](tasks/TASK-013-restore-deleted-media.md) deleted media, [TASK-014](tasks/TASK-014-read-receipt-extras.md) "Mark as read?" + chat-list marker, [TASK-015](tasks/TASK-015-privacy-blur.md) privacy blur, [TASK-016](tasks/TASK-016-blur-on-idle.md) idle blur, [TASK-017](tasks/TASK-017-blur-shortcut.md) Alt+X, [TASK-018](tasks/TASK-018-export-contacts.md) contacts export + shared export layer + SheetJS CE library, [TASK-019](tasks/TASK-019-export-group-members.md) group members, [TASK-020](tasks/TASK-020-export-chat-history.md) chat history, [TASK-021](tasks/TASK-021-keep-view-once.md) view-once. REQUIREMENTS.md statuses and build order updated.
- **Manager** — Owner answered the open questions: real `.xlsx` export via one bundled library (exception to the no-dependencies rule, recorded in PROJECT.md and AI_WORKFLOW.md); build F11 view-once, off by default; F10 panel opens in the left side column; build order F10 → WAIncognito review + F12/F13 → F14–F16 → F17–F19 → F11. AI_WORKFLOW.md notes: no extension popup; enterprise UI standard.
- **Manager** — Recorded the owner's new request in [REQUIREMENTS.md](REQUIREMENTS.md): F10 professional settings panel inside WhatsApp's left side (no extension popup), F11 keep view-once, F12 restore deleted media, F13 read-receipt extras, F14 privacy blur, F15 blur when idle, F16 Alt+X shortcut, F17 export contacts, F18 export group members, F19 export chat history, plus a review of F3–F9 against WAIncognito. Sources: three reference extensions in `ref/`. Bulk sender and paid features left out. [PROJECT.md](PROJECT.md): five decisions (scope, no popup, enterprise UI standard, study-not-copy, local-only exports), two new risks, four open questions (Excel format, view-once go-ahead, panel placement, priority). F6/F7 status updated after BUG-002/003.
- **Coder** — Fixed [BUG-002](tasks/BUG-002-device-label-missing.md) (no device labels) and [BUG-003](tasks/BUG-003-restore-deleted-not-working.md) (deleted messages not restored), both reported by the owner. Version 0.10.1. Shared cause: WhatsApp's message rows now carry `data-id` = bare message id, not `false_<chat>_<id>`. F7 moved to the MAIN world (`page/device.js`) and now uses WhatsApp's `senderWithDevice.device` (0 = phone, >0 = Web/Desktop), verified on the live page. F6 is now keyed by bare id, listens for more revoke events and checks visible rows as a fallback. PROJECT.md landmarks and WA_INTERNALS.md updated.
- **Coder** — Built [TASK-010](tasks/TASK-010-status-download.md) (F9), version 0.10.0: `status-download.js`/`.css`, an isolated-world, DOM-only script. It adds a "Download" button to the status viewer's top bar (floating fallback) and saves the shown photo/video as `status_<contact>_<date>.<ext>` via `fetch(blob:)` + `<a download>`; no new permissions. Text-only statuses get no button. Manifest updated (version, description). PROJECT.md (files, status viewer landmarks) updated. Tested on a mock viewer in the built-in browser; **not yet checked live**. All seven toggles (F3–F9) are now built.
- **Coder** — Built [TASK-009](tasks/TASK-009-auto-receipts-on-reply.md) (F8), version 0.9.0: `page/auto-receipts.js` releases F3's held read receipts for a chat when you send a message there (new `fromMe` message in the store; text, media, voice, sticker, etc.), only while both toggles are on. Manifest updated. PROJECT.md, WA_INTERNALS.md updated. Mock-tested together with `read-receipts.js`; **not yet tested live**. Noted risk: chat id forms may differ between receipts and messages.
- **Coder** — Built [TASK-008](tasks/TASK-008-show-device.md) (F7), version 0.8.0: `device.js`/`device.css`, an isolated-world, DOM-only script. It reads the message id from each row's `data-id` and shows a phone/computer icon + "Android" / "iPhone" / "Web/Desktop" before the time, for received and own messages. Manifest updated. PROJECT.md (files, two-kinds-of-scripts table), WA_INTERNALS.md (detection rule) updated. Mock-tested in Node; **not yet checked live**.
- **Coder** — Built [TASK-007](tasks/TASK-007-restore-deleted.md) (F6), version 0.7.0: `page/deleted.js` copies incoming messages from the message store and, when one from someone else turns `revoked`, shows the original text/caption (and thumbnail if kept) in a red block with "Deleted at …"; saved in IndexedDB `wab`/`deleted` (last 1,000, text only) for reloads. `deleted.css`. Manifest updated. PROJECT.md: storage, decision, new risk (deleted content stored locally). Mock-tested in Node; **not yet tested live**.
- **Coder** — Built [TASK-006](tasks/TASK-006-hide-typing.md) (F5), version 0.6.0: `page/typing.js` skips `sendChatStateComposing`/`sendChatStateRecording` while `hideTyping` is on, always allows paused, and sends paused once on switch-on if "typing…" was just sent. Manifest updated. Mock-tested in Node; **not yet tested live** (needs the owner's second phone). PROJECT.md, REQUIREMENTS.md, WA_INTERNALS.md updated.
- **Coder** — Built [TASK-005](tasks/TASK-005-hide-online.md) (F4), version 0.5.0: `page/presence.js` skips `sendPresenceAvailable` while `hideOnline` is on and sends WhatsApp's own `sendPresenceUnavailable` once on switch-on. Manifest updated. Mock-tested in Node; **not yet tested live** (needs the owner's second phone). PROJECT.md, REQUIREMENTS.md, WA_INTERNALS.md updated.
- **Coder** — Built [TASK-004](tasks/TASK-004-block-read-receipts.md) (F3), version 0.4.0: `page/read-receipts.js` holds `read`/`played` receipts at `sendAggregateReceipts` per chat, lets delivery and `*-self` through, exposes `window.__wab.receipts` for TASK-009; "Mark as read" button above the compose box, "Mark as viewed" in the status viewer; `read-receipts.css`. Manifest updated. Mock-tested in Node; **not yet tested live** (needs the owner's second phone). PROJECT.md, REQUIREMENTS.md, WA_INTERNALS.md updated.
- **Coder** — Finished [TASK-003](tasks/TASK-003-wa-internals-spike.md) (spike), version 0.3.1. New [WA_INTERNALS.md](WA_INTERNALS.md) (module access, hook point per feature, timing, safety, re-check steps) and `extension/page/wa.js` (`window.__wab.wa` access layer, fail-open hooks), added to the MAIN-world manifest entry after `page/bridge.js`. Verified in live WhatsApp 2.3000.x: all 13 hook points found, hooks reach WhatsApp's callers, fail-open works. Not yet observed: `onNewMessage` firing, real read receipts through the hook. PROJECT.md updated (files, internals summary, load order).
- **Owner** — Confirmed TASK-002 works as the installed extension (menu opens, choices remembered). F2 → "Done (verified live)".
- **Coder** — Built [TASK-002](tasks/TASK-002-settings-menu.md) (F2), version 0.3.0: `settings.js`/`settings.css` (rail button + popup with the 7 toggles, `wabSettings` storage) and `page/bridge.js` (MAIN world, `window.__wab`). Manifest: MAIN-world entry at `document_start`, `minimum_chrome_version: 111`. Button sits above "Send feedback" because this WhatsApp version has no Settings gear in the rail. Verified by injecting the code into live WhatsApp (placement, popup, toggling, unavailable state, Escape/outside close, tab switching, no console errors). Not yet tested as the installed extension. PROJECT.md (files, storage key, bridge, rail landmarks) and REQUIREMENTS.md updated; README features table updated.
- **Tasker** — Wrote [TASK-002](tasks/TASK-002-settings-menu.md) (sidebar button + popup, settings storage, isolated↔page bridge contract), [TASK-003](tasks/TASK-003-wa-internals-spike.md) (spike: WhatsApp internals access layer + `docs/WA_INTERNALS.md`), and one task per feature: [TASK-004](tasks/TASK-004-block-read-receipts.md) read receipts, [TASK-005](tasks/TASK-005-hide-online.md) online, [TASK-006](tasks/TASK-006-hide-typing.md) typing, [TASK-007](tasks/TASK-007-restore-deleted.md) deleted messages, [TASK-008](tasks/TASK-008-show-device.md) device, [TASK-009](tasks/TASK-009-auto-receipts-on-reply.md) auto-receipts, [TASK-010](tasks/TASK-010-status-download.md) status download.
- **Manager** — Recorded the owner's request (with reference screenshots) for 7 toggles in a sidebar popup: F2 menu, F3–F9 features, with exact labels and defaults, in [REQUIREMENTS.md](REQUIREMENTS.md). [PROJECT.md](PROJECT.md): planned MAIN-world page scripts + `postMessage` bridge, `wabSettings` key, fail-open rule, new Risks section (WhatsApp updates, Terms of Service / account risk, over-blocking), open question on the "Mark as read" button.
- **Manager** — F1 marked "Done (verified live)": owner confirmed resizing works and the grey line is gone after BUG-001. Open question about "chat selector window" resolved.
- **Coder** — Fixed [BUG-001](tasks/BUG-001-grey-line-after-resize.md) (grey line left in the conversation after resizing, reported by the owner). Cause: a WhatsApp overlay layer repeats the column layout at the default 30% width. `resizer.js` now sizes those mirror slots too and clears them on reset. Version 0.2.1. Checked on live WhatsApp by running the same logic in the page: the line disappears. PROJECT.md now records the live layout around the chat list.
- **Owner** — Confirmed on live WhatsApp: resizing works (TASK-001).
- **Coder** — Built [TASK-001](tasks/TASK-001-resizable-chat-list.md) (F1 resizable chat list), version 0.2.0. New `extension/` folder holds everything Chrome loads: `manifest.json` (moved from the root), `resizer.js`, `resizer.css`, `icons/`. Mock-page tests pass (drag, 260px min / 400px conversation min, saved width after reload, double-click reset, re-render, window resize). Not yet checked on real WhatsApp Web. README install steps now point at `extension/`. PROJECT.md (layout, storage key, decisions) and AI_WORKFLOW.md (QA targets) updated. F1 → "Done (untested live)".
- **Manager (owner's explicit instruction)** — Started fresh: deleted `content.js` and `content.css` (group broadcaster). `manifest.json` reset to a bare shell ("WhatsApp Web Tools" 0.1.0, no content scripts). `README.md` rewritten. Broadcaster moved to the backlog in [REQUIREMENTS.md](REQUIREMENTS.md); PROJECT.md decisions and open questions updated.
- **Tasker** — Updated TASK-001: removed the broadcaster section and its acceptance check; added the version bump to 0.2.0 and a README update to the checklist.
- **Tasker** — Wrote [TASK-001 Resizable chat list column](tasks/TASK-001-resizable-chat-list.md) (status: Ready). F1 moved to "Task written".
- **Manager** — Set up the role workflow: [AI_WORKFLOW.md](AI_WORKFLOW.md) and the root `CLAUDE.md`. No git repo, so Auditor git sync is `off`.
- **Manager** — Created [PROJECT.md](PROJECT.md) (architecture, page landmarks, decisions, open questions) and [REQUIREMENTS.md](REQUIREMENTS.md) (F1 resizable chat list, F2 broadcaster, backlog).
- **Manager** — Recorded the owner's request: first feature is a resizable chat list ("chat selector window"); more features to follow.
- **Manager** — Open questions logged: keep the existing broadcaster (F2)? Is "chat selector window" the left chat list column?

## 2026-11-10

- Built the group broadcaster (F2) before the role workflow existed: `manifest.json`, `content.js`, `content.css`, `README.md`. Syntax-checked only, not tested in a live WhatsApp session.
