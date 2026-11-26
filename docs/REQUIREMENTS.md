# Requirements & Features

**Last Updated:** 2026-11-26 (Auditor — statuses checked against the code and the owner's live checks; v1.2.1 released)

Status values: `Planned` → `Task written` → `In progress` → `Done (untested live)` → `Done (verified live)`.

| ID | Feature | Default | Status | Task |
|---|---|---|---|---|
| F1 | Resizable chat list column | always on | Done (verified live) | [TASK-001](tasks/TASK-001-resizable-chat-list.md), [BUG-001](tasks/BUG-001-grey-line-after-resize.md) |
| F2 | Sidebar settings button + popup menu with toggles | — | Done (verified live); popup superseded by F10 (rail button kept) | [TASK-002](tasks/TASK-002-settings-menu.md) |
| — | Groundwork: access to WhatsApp's internals (needed by F3–F8) | — | Done (verified live) — [WA_INTERNALS.md](WA_INTERNALS.md) | [TASK-003](tasks/TASK-003-wa-internals-spike.md) |
| F3 | Don't send read confirmations | **On** | Done (verified live 2026-11-18: chats, voice notes, statuses); [BUG-004](tasks/BUG-004-voice-note-played-receipt-leaks.md) fixed; "Mark as read" overlaps WhatsApp's scroll-down button → moved to the chat header in [TASK-028](tasks/TASK-028-ui-polish-markread-panel-stats.md) Part A (built v1.2.1, mock-tested; live check pending) | [TASK-004](tasks/TASK-004-block-read-receipts.md) |
| F4 | Hide "online" status | Off | Done (verified live 2026-11-18); [BUG-005](tasks/BUG-005-pushname-presence-leaks-online.md) fixed | [TASK-005](tasks/TASK-005-hide-online.md) |
| F5 | Hide "typing…" status | Off | Done (verified live 2026-11-18) | [TASK-006](tasks/TASK-006-hide-typing.md) |
| F6 | Restore deleted messages | Off | Done (verified live 2026-11-18 after [BUG-006](tasks/BUG-006-deleted-message-id-changes.md)); earlier [BUG-003](tasks/BUG-003-restore-deleted-not-working.md) | [TASK-007](tasks/TASK-007-restore-deleted.md) |
| F7 | Show device of messages | **On** | Built; owner reported broken → fixed in [BUG-002](tasks/BUG-002-device-label-missing.md); label covering short messages fixed in [BUG-009](tasks/BUG-009-device-label-overlaps-text.md) (v0.21.1, verified live) | [TASK-008](tasks/TASK-008-show-device.md) |
| F8 | Auto-send receipts on reply | **On** | Built (mock-tested; live test pending) | [TASK-009](tasks/TASK-009-auto-receipts-on-reply.md) |
| F9 | Allow status downloading | **On** | Done (verified live 2026-11-18: video saved); streamed first view → [BUG-007](tasks/BUG-007-streamed-video-status-no-download.md) hint | [TASK-010](tasks/TASK-010-status-download.md) |
| F10 | Professional settings panel in WhatsApp's left side (replaces the F2 popup) | — | Done (verified live 2026-11-18; final polish mock-tested) | [TASK-011](tasks/TASK-011-settings-panel.md) |
| F11 | Keep view-once messages | Off | Built, v0.22.0 (mock-tested; download path verified live; real view-once test with a second phone pending) | [TASK-021](tasks/TASK-021-keep-view-once.md) |
| F12 | Restore deleted media (photo/video/voice/document), not only text | **On** (under F6) | Built, v0.12.0; download fixed in BUG-008 (v0.19.1, verified live); full flow with a second phone pending | [TASK-013](tasks/TASK-013-restore-deleted-media.md) |
| F13 | Read-receipt extras: "Mark as read?" confirm, held-receipts marker in the chat list | confirm Off, marker **On** (under F3) | Built, v0.13.0 (mock-tested; live test with a second phone pending) | [TASK-014](tasks/TASK-014-read-receipt-extras.md) |
| F14 | Privacy blur (messages, chat previews, media, profile photos, names, typing box) | Off | Done (verified live 2026-11-18 by injecting the CSS into the owner's WhatsApp; installed extension not yet reloaded) | [TASK-015](tasks/TASK-015-privacy-blur.md) |
| F15 | Blur everything when idle | Off | Done (verified live 2026-11-18 by injecting the script into the owner's WhatsApp; waking click tested with dispatched events) | [TASK-016](tasks/TASK-016-blur-on-idle.md) |
| F16 | Keyboard shortcut to switch privacy blur on/off | Alt+X | Done (verified live 2026-11-18: no WhatsApp clash, toggles; typing case mock-tested) | [TASK-017](tasks/TASK-017-blur-shortcut.md) |
| F17 | Export contacts / chat list | — | Done (verified live 2026-11-18 on the owner's data, file kept in memory; real Excel opened test files) | [TASK-018](tasks/TASK-018-export-contacts.md) |
| F18 | Export group members | — | Done (verified live; owner tested the installed extension 2026-11-19) | [TASK-019](tasks/TASK-019-export-group-members.md) |
| F19 | Export a chat's history | — | Done (verified live 2026-11-19 on the owner's data, files kept in memory) | [TASK-020](tasks/TASK-020-export-chat-history.md) |
| F20 | Settings panel tabs (Privacy · Blur · Chats · Export · About) | — | Done, v0.20.0 (seen in the owner's installed extension, 2026-11-19) | [TASK-022](tasks/TASK-022-settings-tabs.md) |
| F21 | Group badge on group photos | **On** | Built, v0.21.0 (chat list, archived list and forward dialog seen live; header, search and new-chat lists not checked) | [TASK-023](tasks/TASK-023-group-badge-archived-button.md) |
| F22 | Archived button next to "New chat" | **On** | Done, v0.21.0; **removed in v1.1.0, replaced by F25** (TASK-026) | [TASK-023](tasks/TASK-023-group-badge-archived-button.md) |
| F23 | Higher forward limit, sent in paced batches | Off | Built, v0.23.0 (limit verified live by injection; batching tested with a fake send; owner reported the real-forward check done, 2026-11-20 — not observed by an AI session) | [TASK-024](tasks/TASK-024-forward-limit-paced.md) |
| F24 | Your Lists as one-click chips in the forward dialog (skips the source chat) | **On** | Built, v0.24.0 (verified live by injection: chips, add/untick, overlap, cap, one-group rule, source chat; nothing sent; owner reported the installed-extension check done, 2026-11-20) | [TASK-025](tasks/TASK-025-forward-list-chips.md) |
| F25 | New rail order + Archive rail button opening our own archived-chat list with search (replaces F22) | **On** | Built, v1.1.0 (mock-tested; rail order checked live by injection; full live check pending) | [TASK-026](tasks/TASK-026-rail-archive-metaai-editor.md) |
| F26 | Right-side panel host + Meta AI as its own chat window | **On** | Built, v1.1.0 (owner tested: sending to Meta AI works; replies are `rich_response` messages, rendering fixed 2026-11-20; overlap on Calls/Status/Channels fixed); smoother open/close in [TASK-028](tasks/TASK-028-ui-polish-markread-panel-stats.md) Part B (built v1.2.1, mock-tested; live check pending) | [TASK-026](tasks/TASK-026-rail-archive-metaai-editor.md) |
| F27 | Editor: formatting (WhatsApp + Unicode fonts), lists, symbols, emoji, Smart Paste, drafts | **On** | Built, v1.1.0 (mock-tested; style engine unit-tested) | [TASK-026](tasks/TASK-026-rail-archive-metaai-editor.md) |
| F28 | Editor: previews (WhatsApp, LinkedIn, X, Threads, Facebook), send to open chat, send to many chats (paced) | **On** (sending to many: each send confirmed) | Built, v1.1.0 (mock-tested incl. 1–4 s gaps, Cancel, stop on refusal; paste into the real message box checked live; real sends not tested) | [TASK-026](tasks/TASK-026-rail-archive-metaai-editor.md) |
| F29 | LinkedIn on-page features: toolbar, live preview, hook check, comment preview, saved posts, post insights | **On** | Built, v1.1.0 (mock-tested against the live 2026 LinkedIn structure; not tested on linkedin.com itself) | [TASK-026](tasks/TASK-026-rail-archive-metaai-editor.md) |
| F30 | Stats panel: counts, tables and charts of chats, contacts, groups, messages, activity and extension data; time filter; background full scan | **On** | Built, v1.2.0 (mock-tested incl. full scan; rail button, mount and rendering checked live by injection; full scan on a real account pending); hover values on charts and tiles in [TASK-028](tasks/TASK-028-ui-polish-markread-panel-stats.md) Part C (v1.2.1; **chart hovers confirmed live by the owner** 2026-11-26); shown as **"Statistics"** since TASK-028 | [TASK-027](tasks/TASK-027-stats-panel.md) |
| — | Review F3–F9 against WAIncognito and fix gaps | — | Done (verified live): BUG-004 … BUG-007 fixed | [TASK-012](tasks/TASK-012-waincognito-review.md) |

Defaults are taken from the owner's reference screenshots (2026-11-18).

**Build order:** TASK-002 and TASK-003 first (in any order, or in parallel). Then TASK-004 → TASK-009 (F8 depends on F3). TASK-005, 006, 007, 008 are independent of each other. TASK-010 (F9) depends only on TASK-002.

**Build order for F10–F19 (agreed with the owner 2026-11-18)** — TASK-011 → TASK-012, 013, 014 → TASK-015 → 016, 017 → TASK-018 → 019, 020 → TASK-021: F10 first. Every new feature puts its settings in the new panel, so building it first avoids redoing the old popup. Then the WAIncognito review and F12/F13 (improve what exists), F14–F16 (blur, DOM-only, low risk), F17–F19 (export), and F11 last.

**Build order for F20–F22 and BUG-009 (agreed with the owner 2026-11-19)** — TASK-022 (tabs) → TASK-023 (group badge + Archived button). The F21/F22 switches live in the new Chats tab, so the tabs come first. BUG-009 is independent and can be fixed any time. TASK-021 (F11) goes into the Chats tab whenever it is built.

**Build order for F23–F24 (2026-11-19)** — TASK-024 (forward limit + paced sending) → TASK-025 (List chips). Lists often hold more than 5 chats, so the chips need the higher limit first.

**F25–F29 (2026-11-20)** — owner asked for as few task files as possible, so all five are in **one task, TASK-026**, built in parts A → F in one Coder session (rail and Archive → right panel and Meta AI → Editor core → drafts → previews and sending → LinkedIn).

---

## F1 — Resizable chat list column

**Requested:** 2026-11-18. **Verified live by the owner:** 2026-11-18 (after the BUG-001 fix).

WhatsApp Web's left column (the chat list where you select a chat) has a fixed width. The user drags its edge to make it wider or narrower.

- A drag handle on the boundary between the chat list column and the open conversation.
- Dragging changes the chat list width live; the conversation area takes the remaining space.
- Sensible limits so neither side becomes unusable (list ≥ 260px, conversation ≥ 400px).
- The chosen width is remembered across reloads and browser restarts.
- Double-click the edge to reset to WhatsApp's default width.
- Keeps working when WhatsApp re-renders its layout.

---

## F2 — Sidebar settings button + popup menu

> **Superseded by F10 (TASK-011, v0.11.0):** the popup is gone; the rail button now opens the F10 panel. F8 (auto-receipts) is shown there as a sub-option of F3.

**Requested:** 2026-11-18.

A new button in WhatsApp Web's **left navigation rail** (the narrow icon bar with Chats, Calls, Status, Channels, Communities). Clicking it opens a **popup menu** listing every toggleable feature (F3–F9) as a checkbox with a title and a one-line description, styled like the reference screenshots (WhatsApp green check, white title, grey description, dark background in dark theme). Changes save immediately and persist. This menu is the home for all future toggles.

Labels and descriptions (from the owner's screenshots):

| Feature | Title | Description |
|---|---|---|
| F3 | Don't send read confirmations | Blocked messages will be marked with a button. Also works for stories and audio messages. |
| F4 | Hide "online" status | Stops sending presence updates. Will prevent you from seeing others' online status. |
| F5 | Hide "typing..." status | Stops sending typing updates. |
| F6 | Restore deleted messages | Marks deleted messages in red |
| F7 | Show device of messages | Shows whether each new message was sent from a phone or a computer |
| F8 | Auto-Send receipts on reply | Automatically mark messages as read when replying in a chat |
| F9 | Allow status downloading | Adds a button to download statuses |

---

## F3 — Don't send read confirmations

While on, opening a chat, playing a voice message or viewing a status does **not** tell the sender you read/played/viewed it (no blue ticks, not in status viewer list). Delivered receipts (grey double tick) still go out. Each chat whose read receipt was held back shows a button (e.g. "Mark as read") that sends the held receipts for that chat on demand. Turning the toggle off does not send old held receipts by itself.

## F4 — Hide "online" status

While on, WhatsApp Web stops announcing you as "online" (presence "available"). Side effect accepted by the owner: WhatsApp then won't show others' online status to you either.

## F5 — Hide "typing…" status

While on, contacts don't see "typing…" or "recording audio…" when you type or record in WhatsApp Web.

## F6 — Restore deleted messages

While on, when a contact deletes a message "for everyone", the original content stays visible in your chat, marked in red (with a "deleted" note), instead of being replaced by "This message was deleted". Applies to messages received while WhatsApp Web was open (or that WhatsApp Web had already stored).

## F7 — Show device of messages

While on, each new message shows a small label/icon saying whether the sender sent it from a phone (Android / iPhone) or a computer (WhatsApp Web / Desktop).

## F8 — Auto-send receipts on reply

While on (and only matters when F3 is on), sending a message in a chat automatically sends the held read receipts for that chat — replying implies you've read it.

## F9 — Allow status downloading

While on, the status viewer gets a download button that saves the current photo/video status to your computer.

---

## Features requested 2026-11-18 from the reference extensions

**Requested:** 2026-11-18. The owner supplied three Chrome Web Store extensions in `ref/` and asked to "analyze all the extensions, copy and improve and implement the features", with three rules:

- **No extension popup.** Every setting lives inside WhatsApp's own sidebar; the user never clicks the extension icon.
- **Professional, enterprise-grade look** (owner's words: "use updated design format").
- **Remove any issues** in what we already built, after re-checking it against WAIncognito.

Sources (analysed by the Coder on 2026-11-18):

| Reference (`ref/…`) | What it does | Taken into |
|---|---|---|
| WAIncognito — Incognito for WhatsApp | Same 7 toggles as F3–F9, plus: keeps view-once messages, restores deleted **media**, asks "Mark as read?" before sending held receipts, marks chats with held receipts in the chat list | F11, F12, F13, WAIncognito review |
| Privacy Extension For WhatsApp Web | Blurs messages, chat-list previews, media, media gallery, profile photos, names and the typing box until hovered. Separate blur amount per item, optional "no reveal delay", "unblur all while the mouse is over WhatsApp", "blur on idle", Alt+X on/off | F14, F15, F16 |
| WA Chat Export (WAExport) | Exports contacts / chat list (Excel, CSV, vCard) with filters, group members (all / unsaved numbers, exclude admins), chat history (HTML / Excel, date range, media) | F17, F18, F19 |

**Not taken:** WAExport's bulk/group message sender (mass messaging is the most common reason WhatsApp bans accounts), its paid plans, daily quotas, login and activation codes, and its links to other products.

**Code reuse rule:** we rebuild the features in our own code. Reference code is read to learn techniques, not copied. Recorded as a decision in [PROJECT.md](PROJECT.md).

## F10 — Professional settings panel inside WhatsApp

Replaces the F2 popup as the home of every setting (F2's rail button stays as the way in).

- Clicking the rail button opens a **panel in WhatsApp's left side column** (owner confirmed 2026-11-18), the same place and size as WhatsApp's own Settings / Profile drawers, with a back arrow to return to the chat list. No extension popup, no extension icon needed.
- **Enterprise-grade, professional look:**
  - Clear header with the product name, version and an overall status line (e.g. "7 of 9 features active"). *(Status line removed at the owner's request, BUG-010; only the "not available" warning remains.)*
  - Settings grouped into titled sections: **Privacy** (F3–F5, F13), **Messages** (F6, F7, F11, F12), **Blur** (F14–F16), **Status** (F9), **Export** (F17–F19). *(Regrouped into tabs by F20.)*
  - Switches, not checkboxes. Sliders/number fields for amounts (blur px, idle seconds). Plain-language description under each item.
  - Status badge per feature: Active / Off / Not available in this WhatsApp version (with the reason).
  - Matches WhatsApp's own light and dark theme, typography and spacing. Keyboard accessible, visible focus, no layout jumps.
- Export features (F17–F19) open their options and a "Start export" action inside the panel, with progress and cancel.
- Settings save instantly; existing `wabSettings` values carry over. The F1 resize handle and every feature keep working while the panel is open.

## F11 — Keep view-once messages

While on, a "view once" photo, video or voice message you receive can be opened more than once and saved, marked "View-once (kept)". Off by default. Owner approved building it on 2026-11-18, knowing the privacy / Terms of Service risk (see PROJECT.md Risks).

## F12 — Restore deleted media

Extends F6: when a photo, video, voice message, sticker or document is deleted for everyone, the media itself (not only the caption or thumbnail) stays viewable/playable and downloadable, if WhatsApp Web had already received it.

Built (TASK-013): sub-option "Also keep deleted media" under F6, on by default. Media is kept in this browser only, at most 200 MB or 300 items (oldest removed first); files over 100 MB are not kept. The panel row "Deleted-message storage" shows usage and a **Clear** button (asks first) that removes all saved deleted messages and media. If the media can't be fetched, the red block says "Media no longer available".

## F13 — Read-receipt extras (extends F3)

- Optional confirmation "Mark as read?" before held receipts are sent.
- A small marker in the chat list on chats that have held read receipts, so the user can see which chats the sender still thinks are unread.

Built (TASK-014): "Ask before marking as read" (off) opens our own dialog "Send read receipts for N held messages in <chat>?" with Send / Cancel; replies (F8) never ask. "Mark chats with held receipts" (on) shows an eye-slash icon after the chat name in the chat list. Markers stay while receipts are held even if F3 is switched off (same as the "Mark as read" button).

## F14 — Privacy blur

Hides content from people looking at the screen. Each item is a separate switch with its own blur amount, and revealed while the mouse is over it:

- messages in the open chat
- last-message previews in the chat list
- photos, videos and stickers (separately from text)
- the media gallery strip in the media viewer
- profile photos
- contact and group names
- the typing box (text made faint)

Options: "No reveal delay" and "Show everything while the mouse is over WhatsApp".

Built (TASK-015): Blur section of the panel — master switch "Privacy blur" (off), one switch per item with a Strength slider under it, plus "Typing box", "Reveal instantly", "Show everything while the mouse is over WhatsApp". Pointing anywhere on a message, chat row or header reveals it. Time, ticks and unread counters are never blurred; the full-size image in the media viewer is never blurred.

## F15 — Blur when idle

After N seconds without mouse or keyboard activity (default 60, set in the panel), blur the whole WhatsApp window by an adjustable amount. Any activity removes it. Built (TASK-016): "Blur when idle" in the Blur section (off), with "After" (10–600 s, default 60) and "Strength" (4–40 px, default 16). Only while the tab is visible. The click that wakes the page does not reach WhatsApp. Media playing without input still blurs.

## F16 — Keyboard shortcut

A shortcut (default Alt+X) switches all privacy blur (F14) on/off from inside WhatsApp.

Built (TASK-017): "Keyboard shortcut" switch in the Blur section (on). Alt+X works anywhere in WhatsApp, also while typing (the "x" is not typed), shows a short "Privacy blur on/off" toast, and the panel switch follows. Only inside the WhatsApp tab (no browser-wide shortcut).

## F17 — Export contacts / chat list

Export to **CSV, Excel (real `.xlsx`, via one bundled library) and vCard**.
- Source: all contacts, or the chat list.
- Filters: business accounts only, chats with unread messages only, country (by number prefix), WhatsApp Business label, unsaved numbers only.
- Columns at minimum: name, phone number, saved/unsaved, business yes/no, labels.

Built (TASK-018): Export section → "Export contacts" with Source, Account type, Only unread (chat list), Country (calling codes present), Label (hidden without Business labels), Only unsaved, Format. Chat-list exports add last message time, unread count and "Is group" (groups only with this source). The same person stored as phone id and lid id is exported once. Real `.xlsx` is written by the extension itself (no library, owner's choice 2026-11-18).

## F18 — Export group members

Pick one or more groups and export members to CSV / Excel / vCard. Options: all members or unsaved numbers only, exclude admins. Columns: group, name, number, admin yes/no.

Built (TASK-019): Export section → "Export group members" with a searchable group list (name + member count, Select all), Members (All / Unsaved numbers only), Exclude admins, Format. Columns: Group, Name, Phone number, Saved, Admin (None / Admin / Super admin). Excel: an "All members" sheet plus one sheet per group; CSV one combined file; vCard one card per number (duplicates across groups and members without a number skipped and counted). Groups you left are not listed. Member lists not loaded yet are asked from WhatsApp, at most one group per second.

## F19 — Export chat history

Pick a chat and an optional date range. Export to **HTML** (readable, looks like the chat) and **Excel/CSV** (one row per message: time, sender, number, type, text, attachment file name). Optionally include media files. Long exports show progress, can be cancelled, and pace themselves so WhatsApp isn't flooded.

Built (TASK-020): Export section → "Export chat history" with Chat (searchable single choice, default "Chat open now"), From / To dates, Format (HTML / Excel / CSV), Include media (HTML only), Speed (Safe / Fast). HTML: self-contained transcript (day separators, left/right bubbles, sender names in groups, quotes, edited/forwarded/deleted marks, grey system lines, thumbnails; prints cleanly). Excel/CSV: Date, Time, Sender name, Sender number, Direction (sent/received/system), Type, Text/caption, Quoted message, Attachment file name. Exporting sends nothing and marks nothing as read.

## Features requested 2026-11-19 (Advisor chat with the owner)

## F20 — Settings panel tabs

**Requested:** 2026-11-19. Owner: showing every tool in one long panel "is so much confusing". Replaces F10's single scrolling list of sections with tabs:

| Tab | Holds |
|---|---|
| **Privacy** | F3 (with F8, F13), F4, F5 |
| **Blur** | F14, F15, F16 |
| **Chats** | Chat list: F21, F22 · Messages: F6 (with F12), F7, F11 · Status: F9 |
| **Export** | F17, F18, F19 |
| **About** | Version, keyboard shortcuts, privacy note, "Reset all settings" |

Owner merged the suggested "Chats" and "Messages" tabs into one (2026-11-19). The "Developer test" section stays hidden unless debug mode is on, and then shows as its own last tab. Panel remembers the last tab. Details the owner left open (narrow-width look, search) were set by the Tasker in TASK-022.

## F21 — Group badge on group photos

**Requested:** 2026-11-19. A small badge with WhatsApp's group icon at the bottom-right of every group's profile photo, so groups stand out from one-to-one chats. Owner's answers:

- **Everywhere** a group's photo appears (chat list, search results, forward dialog, new-chat list, chat header, group info).
- **Communities** and their groups get the same badge.
- Own **switch** (Chats tab).
- WhatsApp's own group icon; follows **light and dark** theme.
- Stays **sharp** when F14 blurs profile photos.

## F22 — Archived button next to "New chat"

**Requested:** 2026-11-19. Move WhatsApp's "Archived" entry from the top of the chat list to an icon button in the chat list header, just left of the "New chat" button. Owner's answers:

- Shows the **count** of unread archived chats, like WhatsApp's own row.
- WhatsApp's own Archived row is **hidden** while the feature is on.
- Own **switch** (Chats tab); off brings WhatsApp's row back.

## F23 — Higher forward limit, sent in paced batches

**Requested:** 2026-11-19 (Advisor chat). WhatsApp lets you pick at most 5 chats in "Forward message to", and only 1 for a message marked "Forwarded many times". The owner wants more.

Owner's choice: **raise the limit to a cap and send a little at a time** (not "remove the limit completely"), because forwarding one message to many chats at once is what WhatsApp's spam detection looks for.

- Own switch, **off** by default (Chats tab → Forward). Cap set in the panel: 5–50 chats, default **20**.
- The dialog allows ticking up to the cap. Trying to tick more shows a short note giving the cap.
- On Send, chats are forwarded **5 at a time**, with a random **2–4 s** gap between batches. A small progress line ("Forwarded 10 of 20") has **Cancel** (stops the batches not yet sent).
- "Forwarded many times" messages get the same cap and pacing, if WhatsApp accepts it (check live; otherwise they keep WhatsApp's limit of 1).
- At or below 5 chats WhatsApp sends as usual (one batch).

Built (TASK-024): Chats → Forward → "Forward to more chats" (off) with "Most chats per forward" (5–50, step 5, default 20). Over the cap WhatsApp's own toast shows the new number. A message typed in the dialog goes to each chat with its batch. A second forward while one runs waits its turn. A failed batch stops that forward (no retry). **"Forwarded many times" stays at 1 chat**: WhatsApp fixes that number inside the dialog's code. The intro screen's "Send document" picker keeps WhatsApp's limit of 5.

## F24 — Lists in the forward dialog

**Requested:** 2026-11-19 (Advisor chat). Under the search box of "Forward message to", show the custom **Lists** the owner made in WhatsApp (the chips above the chat list). Owner's answers:

- Clicking a chip **adds** that list's chats to whatever is already ticked.
- Clicking it **again unticks** them. A chat you ticked yourself, or one another active chip covers, stays ticked.
- **Several chips** can be on at once. A chat in two lists is ticked once.
- **Source chat:** the chat the message is forwarded *from* is skipped when a list would tick it. If you tick it yourself, it stays.
- **"My status"** is never ticked by a chip.
- A list bigger than the cap (F23, or WhatsApp's 5 when F23 is off) ticks up to the cap and says how many were left out.
- Own switch, **on** by default (Chats tab → Forward). No chips row when you have no Lists.

Built (TASK-025): each chip shows the list name and its chat count, and a short line under the chips says what happened ("Added 16 of 30 from “List B”. Limit is 20 chats. 1 can't be sent to."). The chips also follow WhatsApp's own rules:
- A message that is already "Forwarded" can go to only **one group**.
- Chats you can't send to (groups you left, admin-only groups, broadcast lists, channels) are skipped and counted.

WhatsApp Business labels show as chips too; built-in filters (Unread, Favourites, Groups, Communities) don't.

## Features requested 2026-11-20 (Advisor chat with the owner)

The owner asked for a new left rail, an Archive view with search, Meta AI in a side panel, and an Editor based on the Post Formatter extension (`ref/ref extend`). Full spec: [TASK-026](tasks/TASK-026-rail-archive-metaai-editor.md).

## F25 — New rail order + Archive

- Rail order: **Chats · Archive · Communities · Calls · Status · Channels · divider · Meta AI · Editor**. Our Tools button (F2) stays in the bottom group.
- **Archive** opens a list of archived chats inside the chat list column, looking like the Chats list (photo, name, last message, time, unread badge), with **its own search bar**. Clicking a row opens the chat. The rail button shows the unread archived count.
- Replaces F22: the header Archived button is removed; WhatsApp's own Archived row stays hidden while F25 is on.

## F26 — Right-side panel + Meta AI

- One panel on the right of the conversation area, like Contact info, with an ✕. Used by Meta AI and Editor; **opening one closes the other**.
- **Meta AI** works as an independent chat in that panel: messages, a message box and Send. The chat open in the middle stays open. Hidden when the account has no Meta AI.

## F27 — Editor: writing and formatting

All writing features of Post Formatter, minus sign-in, Pro plans and payments, and AI proofread/style (owner: "drop it"):

- Text box with undo/redo, clear, copy, character and word count.
- Styles: Bold, Italic, Bold + Italic (each with **WhatsApp**, Sans or Serif variant; **WhatsApp is the default**), Underline, Strikethrough, Monospace, inline code, quote, case change, and 20+ Unicode fonts (Script, Bold Script, Fraktur, Bold Fraktur, Double-Struck, Sans-Serif, Monospace, Small Caps, Bubble, Black Bubble, Square, Slashed, …).
- Lists: bullet, numbered, lettered, arrow, check, checkbox, star, diamond, … and emoji lists.
- Symbols / Emoji / Currency / Kaomoji picker with search and "Recently used"; "type : for emoji" suggestions.
- Smart Paste (Google Docs, Word, Notion, Markdown) and Markdown-as-you-type.
- Drafts library: save, update, save as new, rename, folders, tags, Draft/Ready status, search, filter, copy, delete with undo.

## F28 — Editor: previews and sending

- Previews: **WhatsApp bubble** (light/dark), LinkedIn (desktop/mobile, "…more" cut, hook check), X, Threads, Facebook (Bluesky removed by the owner, 2026-11-20).
- **Send to open chat**: puts the text into WhatsApp's message box of the open chat, ready to send.
- **Send to chats**: pick chats (search, List chips), up to the `forwardMax` cap (5–50); confirm, then sent **one chat at a time with a random 1–4 s gap**, progress + Cancel, stops on the first refusal (owner's decision, ban risk accepted).

## F29 — LinkedIn on-page features

Kept from Post Formatter (owner: "don't remove the LinkedIn features"), running on linkedin.com: formatting toolbar in the post and comment boxes, live feed preview next to Post, "…more" cut marker, hook check, comment preview, save-post bookmark (Saved posts in the Editor library), post insights read from your own activity page (Insights in the Editor library). Each has its own switch in the Editor settings tab.

## Features requested 2026-11-20 (second Advisor chat with the owner)

## F30 — Stats panel

A **Stats** button in the rail, right below the Tools button, opens a **wide view** (over the chat list and conversation, like Calls / Status) styled like WhatsApp in light and dark theme. It shows counts, tables and our own SVG charts for **all areas**: chats, contacts, groups, messages, activity (hour × weekday heatmap, busiest days) and the extension's own data (restored deleted messages, kept view-once, held receipts, drafts, saved posts). A **time filter** (7 d / 30 d / 90 d / 1 y / all / custom) applies to message and activity figures. **Quick stats** use the messages WhatsApp already has loaded; a **Full scan** button loads older history chat by chat **in the background** while WhatsApp stays usable (pause / cancel, progress on the rail button). Scan results are kept as aggregates only, never message content. **No export** of stats (owner's choice). Everything is computed locally.

## Features requested 2026-11-26 (Advisor chat with the owner)

Polish of existing features, all in [TASK-028](tasks/TASK-028-ui-polish-markread-panel-stats.md) (target v1.2.1): "Mark as read" (F3/F13) moves into the chat header as an icon with a count, because it covered WhatsApp's scroll-down button; Meta AI / Editor (F26) open and close as smoothly as WhatsApp's Contact info; Stats (F30) show exact values on hover for every chart and number tile.

## Review of F3–F9 against WAIncognito

Re-check each built feature against how WAIncognito does it and fix gaps. Known items already: device detection now uses the sender's device number (fixed in BUG-002); deleted-message detection (BUG-003). Check also: held status-view receipts, "played" receipts for voice notes, behaviour after a reconnect.

---

## Backlog (future features)

_Record each new idea here with the next F-number before a task is written._

| Idea | Note |
|---|---|
| Send one message to multiple groups | An earlier version was built on 2026-11-10 and removed on 2026-11-18 when the owner chose to start fresh. Not scheduled; only revive if the owner asks. WAExport's bulk sender was also left out on 2026-11-18 (ban risk). F23/F24 (2026-11-19) cover forwarding an existing message to many chats, with a cap and pacing; they do not compose or schedule messages. **2026-11-20:** F28 now lets the Editor send newly written text to up to `forwardMax` chats, one at a time with a 1–4 s gap (owner's decision); scheduling and sending to numbers outside your chats are still out. |
