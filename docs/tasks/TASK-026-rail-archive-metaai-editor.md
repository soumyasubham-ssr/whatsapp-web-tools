# TASK-026 — New rail, Archive, Meta AI panel and Editor (F25–F29)

| Field | Value |
|---|---|
| Status | Built, v1.1.0 — all parts A–F; mock-tested, partly checked live (see Result); live check in the installed extension pending |
| Features | F25, F26, F27, F28, F29 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-20 (Tasker) |
| Assigned role | Coder |
| Depends on | Nothing new. Builds on F10 panel (`settings.js`), F22 (`page/chatlist.js`, to be replaced), F23 (`forwardMax`), F24 (List reading). |
| Target version | **1.1.0** |

The owner asked for **one task file covering everything**, so a single Coder session can build it all without coming back to more task files. Build the parts **in order A → F**. After each part: syntax-check, test what can be tested, write that part's findings into the Result section, then go on. If the session must stop early, leave the finished parts working and switched on, unfinished parts not loaded in the manifest, and say where you stopped in the Result.

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, **no build step, no npm**) for https://web.whatsapp.com; every loadable file is in `extension/`. Read first:

- [PROJECT.md](../PROJECT.md): "Two kinds of scripts" (isolated world vs MAIN world), the settings bridge and **actions bridge**, "WhatsApp Web page landmarks" (rail `button[data-navbar-item]`, chat list column, `#main`, `data-testid` hooks, React fiber chat ids, `body.dark`, other rail tabs open in `[data-testid="drawer-fullscreen"]`), and the **Decisions rows dated 2026-11-20** (they are the owner's answers for this task).
- [WA_INTERNALS.md](../WA_INTERNALS.md): `require(name)`, `WAWebCollections.Chat` / `Msg` / `Label`, how to find modules, `__wab.wa.hook()` (fail open).
- [TASK-023](TASK-023-group-badge-archived-button.md) Result (F22 Archived button, avatars, icons as `<svg><title>`), [TASK-024](TASK-024-forward-limit-paced.md) and [TASK-025](TASK-025-forward-list-chips.md) Results (forward cap, how Lists are read, can-send rules).

Rules that apply everywhere: never use WhatsApp's generated class names; every hook and DOM lookup **fails open** (feature hides itself, shows "unavailable" in the panel, WhatsApp keeps working); prefix every id/class/storage key with `wab-` / `wab`; UI must look like WhatsApp in light and dark theme, be keyboard-usable and have `aria-` labels (enterprise-grade standard in PROJECT.md Decisions); all text in English.

**Reference extension:** `ref/ref extend` is **Post Formatter** (LinkedIn text formatter, v1.2.0, proprietary, minified React bundle). **Study it, do not copy code or data files** (PROJECT.md Decisions). Useful places: `_locales/en/messages.json` (every UI string = a feature list), `assets/js/*.js` (`drafts-panel`, `saved-posts`, `post-insights`, `insights-view`, `linkedin-mockup`, `linkedin-comment-mockup`, `markdown-paste`, `colon-popover`, `use-hook-check-setting`), `src/pages/content/index.js` (LinkedIn on-page code). **Leave out entirely:** sign-in / Google login / `identity` / accounts, Pro plans, paywall, Stripe, quotas, "free tries", upgrade prompts, ads ("More from us", "AI Edit" banner), AI proofread / AI style / OpenRouter, onboarding pages, popup, Chrome side panel, options page, the floating toolbar on sites other than LinkedIn, `externally_connectable`.

## Settings (all in F10 panel `SCHEMA` in `settings.js`)

New tab **Editor** (`TABS`), placed after Chats. Chats tab → Chat list section gets the F25/F26 switches.

| Key | Type / default | Section | Title |
|---|---|---|---|
| `railArchive` | bool **true** | Chats → Chat list | "Archive in the side bar" — replaces `archivedButton` (remove that key; an old stored value is dropped by the existing unknown-key rule) |
| `railReorder` | bool **true** | Chats → Chat list | "Side bar order" — Chats, Archive, Communities, Calls, Status, Channels, then Meta AI, Editor |
| `metaAiPanel` | bool **true** | Chats → Chat list | "Meta AI in a side panel" |
| `editorRail` | bool **true** | Editor → General | "Editor button in the side bar" |
| `edBold` / `edItalic` / `edBoldItalic` | enum `whatsapp` \| `sans` \| `serif`, default **`whatsapp`** | Editor → Text styles | "Preferred bold / italic / bold + italic" |
| `edSmartPaste` | bool true | Editor → General | "Smart Paste" |
| `edMarkdown` | bool true | Editor → General | "Markdown as you type" |
| `edColonEmoji` | bool true | Editor → General | "Type : for emoji" |
| `edFontSize` | number 12–20, default 14 | Editor → General | "Font size" |
| `liToolbar`, `liPreview`, `liFold`, `liHook`, `liCommentPreview`, `liSavePosts`, `liInsights`, `liDockedToolbar` | bool (all true except `liDockedToolbar` false) | Editor → LinkedIn | Titles from Post Formatter's strings (`showToolbar`, `liLiveFeedPreview`, `foldSettingTitle`, `hookTitle`, comment preview, `swipeSaveTitle`, `insightsOnPageTitle`, `dockedToolbarTitle`) |
| actions `edClearSaved`, `edClearInsights` | action, `confirm` | Editor → LinkedIn | "Clear saved posts", "Clear post insights" |

The sending cap reuses **`forwardMax`** (5–50, default 20) whether or not `forwardBoost` is on. Mention this in the Editor tab ("Most chats per send: uses Chats → Forward → Most chats per forward").

Storage (`chrome.storage.local`, owned by isolated-world scripts): `wabEditorText` (unsent text, kept across reloads), `wabEditorDrafts` (`[{ id, name, text, folder, tags[], status: 'draft'|'ready', created, updated }]`), `wabEditorRecent` (recent symbols, ≤ 40), `wabLiSaved` (`[{ id, url, author, authorUrl, text, savedAt }]`), `wabLiInsights` (`{ posts: { [urn]: { text, date, media, impressions, reactions, comments, reposts, seen: [{ t, impressions }] } }, updated }`). Never store message content from WhatsApp here.

---

## Part A — Rail order and Archive (F25)

**Spike (record in WA_INTERNALS.md / PROJECT.md landmarks):** the rail's live structure — which element is the flex container of the top group, where the divider is, whether Meta AI is in the top or bottom group, and whether CSS `order` on the `div > span > div > button` wrappers re-orders them without WhatsApp undoing it. How WhatsApp opens a chat from code (e.g. the function a chat-list row calls; `Cmd.openChatBottom` / `openChatAt` — search loaded modules) and how its own archived view reads archived chats.

**Build:**

1. **Order** (`railReorder`): Chats · **Archive** · Communities · Calls · Status · Channels · divider · Meta AI · **Editor**. Find WhatsApp's buttons by `aria-label` (Chats, Communities, Calls, Status, Channels, Meta AI) and re-order with CSS `order` (or the least intrusive equivalent found in the spike). **Never move or re-create WhatsApp's nodes.** A button not found keeps its place; Archive goes right after Chats, Editor right after Meta AI (or right after the divider when there is no Meta AI). If no divider exists there, add our own thin one (`.wab-rail-divider`) matching WhatsApp's.
2. **Archive rail button** (`railArchive`): our own 40×40 button, same look as WhatsApp's rail buttons (copy the wrapper's classes at runtime by cloning, as F22 did with the Menu button), WhatsApp's archive glyph (`<title>ic-archive</title>`), tooltip "Archived", unread archived count badge (`archive && unreadCount !== 0`, from `WAWebCollections.Chat`, updated on change). Selected state (`aria-pressed`) while the Archive view is open.
3. **Archive view:** mounted **inside the chat list column** like the F10 panel (`position:absolute; inset:0`, below WhatsApp's drawers). Clicking it from another rail tab first switches to Chats (as BUG-010 does for the Tools button). Contents:
   - Header "Archived" with a back arrow (closes the view).
   - **Search bar** styled like WhatsApp's ("Search archived chats"): filters by chat name and by last-message text, case- and accent-insensitive, live as you type, ✕ to clear, Esc clears then closes.
   - Rows like WhatsApp's chat list: photo (WhatsApp's own picture URL if the model has one, otherwise the default person/group glyph; keep the F21 group badge if `groupBadge` is on), name, last message preview (sender name in groups, "📷 Photo" etc. for media), time / date in WhatsApp's style, unread badge, pinned/muted icons if cheap. Sorted like WhatsApp (newest first). Virtualise or cap rendering so 2,000 archived chats stay smooth.
   - Click / Enter on a row opens that chat in `#main` with WhatsApp's own function; the view stays open (like WhatsApp's own archived list) with the opened row highlighted.
   - Empty states: "No archived chats" / "No chats match “x”".
   - Updates live when a chat is archived, unarchived or gets a message.
   - Closes when the Chats rail button is clicked, when another rail tab opens, or via the back arrow.
4. **Remove F22** from `page/chatlist.js` (header button, `wab-arch-*` styles) but keep hiding WhatsApp's Archived row (`[data-testid="chatlist-panel-archived-button"]`) while `railArchive` is on. F21 stays in `chatlist.js` unchanged.

Suggested files: `page/rail.js` (MAIN; needs the Chat collection) + `rail.css`. Exact split is the Coder's choice.

## Part B — Right-side panel host and Meta AI (F26)

**Spike:** where WhatsApp's Contact info drawer mounts (its slot next to `#main`, its width rules, how `#main` shrinks), and what happens with no chat open (intro screen). The Meta AI rail button: what it does on click, the Meta AI chat id (bot JID; find it from the `Chat` collection or the bot module), how its messages are stored (`chat.msgs`, rich/markdown replies, images, "thinking" / streaming updates), and the function WhatsApp uses to send a text to a chat (needed again in Part E — e.g. `WAWebSendTextMsgChatAction` or what the compose box's send calls). Record all of it.

**Panel host:**
- One element `#wab-rpanel` placed on the right of the conversation area, matching the Contact info drawer: same width (WhatsApp's drawer width, ~30% clamped ≈ 340–480 px), full height, left border, header with title and an **✕** (top left, like WhatsApp). `#main` shrinks to make room (it must not be covered). Works when no chat is open (beside the intro screen) and with F1 widths.
- Open/close contract: any script posts `{ source:'wab', dir:'to-ext', type:'rpanel', panel:'meta-ai'|'editor'|null }` on `window`; one owner script handles it. **Only one panel at a time**: opening one closes the other. Esc (focus inside the panel) and ✕ close it. If WhatsApp's own Contact info / search / starred drawer opens, close ours (one right panel at a time); our panel opening closes WhatsApp's right drawer if possible, otherwise sits next to it — record which.
- The rail button of the open panel shows as selected.

**Meta AI panel (`metaAiPanel`):**
- Clicking WhatsApp's **Meta AI** rail button (capture-phase listener) opens our panel instead of opening the Meta AI chat in the middle. The chat in `#main` stays as it is. A second click closes the panel.
- Contents: header (Meta AI photo, "Meta AI", ✕, a small "Open as chat" link that opens it in `#main` the normal way), message list (text with WhatsApp formatting rendered, links, images/media shown as thumbnails or "Photo" placeholders, timestamps, Meta AI's "typing/thinking" indicator when available, auto-scroll to newest, older messages loaded on scroll up via WhatsApp's own load-earlier function), and a message box (Enter sends, Shift+Enter new line, Send button disabled when empty).
- Sends through WhatsApp's own send function (spike). Our panel must not send read receipts on its own; if WhatsApp's normal "seen" call is needed to clear the unread badge, use WhatsApp's own function so F3 still decides.
- No Meta AI on the account (no rail button / no bot chat) → nothing changes and the setting shows "Not available on this account".

Suggested files: `rpanel.js` + `rpanel.css` (isolated, host) and `page/meta-ai.js` + `meta-ai.css` (MAIN, renders into `#wab-rpanel` when its panel is active).

## Part C — Editor core (F27)

Our own **Editor** rail button (pencil/text glyph, tooltip "Editor") opens the Editor in `#wab-rpanel` (closing Meta AI). Isolated-world script (needs `chrome.storage`); suggested `editor/editor.js`, `editor/editor.css`, `editor/styles.js` (character maps, shared with Part F), `editor/symbols.js` (symbol/emoji/kaomoji/currency data).

1. **Text box:** plain-text editing (the output is plain text with Unicode characters and WhatsApp markers), placeholder "Write or paste your text, select it and apply a style…", font size from `edFontSize`, saved to `wabEditorText` as you type (debounced). Undo / Redo (Ctrl+Z, Ctrl+Shift+Z / Ctrl+Y, own history so style changes undo as one step), Clear (with undo), Copy to clipboard (toast "Copied"), live count "N characters · N words" (count grapheme clusters, so 𝗕 counts as 1).
2. **Toolbar on the selection** (and as a fixed bar at the top of the editor): B, I, B+I, U, S, Monospace, inline code, Quote, Fonts ▾, Lists ▾, Symbols ▾, Case ▾ (UPPER, lower, Title, Sentence). Keyboard: Ctrl+B / Ctrl+I / Ctrl+U / Ctrl+Shift+X (strike). Applying the same style again removes it (toggle). Converting a styled selection to another style works (normalise to plain first).
3. **Styles — `whatsapp` variant** (default for Bold, Italic, Bold + Italic): `*x*`, `_x_`, `*_x_*`, strike `~x~`, monospace ```` ```x``` ````, inline code `` `x` ``, quote `> ` at line start, bulleted `- ` / `* `, numbered `1. `. Apply markers per line and keep them tight to the text (WhatsApp ignores `* x *` with inner spaces — trim spaces outside the markers). `sans` / `serif` variants use the Unicode Mathematical Alphanumeric blocks. Underline always uses combining U+0332; strikethrough offers WhatsApp `~` (default) or Unicode U+0336.
4. **Unicode fonts (20+):** Sans-Serif, Sans Bold, Sans Italic, Sans Bold Italic, Serif Bold, Serif Italic, Serif Bold Italic, Script, Bold Script, Fraktur, Bold Fraktur, Double-Struck, Monospace, Small Caps, Bubble, Black Bubble, Square, Black Square, Slashed, Underline, Strikethrough, Upside down, Wide (full-width), plus Post Formatter's others found in its bundle. Fonts menu shows each name written in its own style, with a search box. Characters without a mapping stay unchanged (digits/accents per block rules). `styles.js` must also **reverse** any of these back to plain text (used by toggle and Smart Paste).
5. **Lists:** Bullet •, White bullet ◦, Dash –, Numbered 1., Lettered a., Arrow →, Right arrow ➜, Curved arrow ↪, Chevron ›, Pointer ▸, Triangle ▶, Check ✓, Cross ✗, Checkbox ☐, Checked box ☑, Star ★, Hollow star ☆, Diamond ◆, Rhombus ❖, Square ▪, Circle ○, and Emoji lists (✅ 🔹 👉 🔥 🚀 ⭐ 💡 📌 1️⃣ …, the set named in Post Formatter's `listEmoji*` strings). Applies to every selected line (or current line); applying another list replaces the old prefix; same list again removes it.
6. **Symbols picker:** tabs Unicode symbols · Emoji · Currency · Kaomoji, search per tab, categories, "Recently used" (`wabEditorRecent`), click inserts at the cursor. **Data is ours:** write `editor/symbols.js` ourselves; emoji names/keywords may be taken from Unicode's public CLDR / emoji-test data (Unicode License v3, permissive — record the source and licence in README). Do not copy Post Formatter's `emoji-words-*.json`. English keywords only (Tasker default).
7. **Type : for emoji** (`edColonEmoji`): in the Editor box, `:` + 2+ letters shows a small list (emoji, kaomoji, symbols, filter chips All / Emoji / Kaomoji / Symbols), ↑ ↓ Enter / Tab to insert, Esc closes, closing the word with `:` inserts the best match; "Turn off" link sets `edColonEmoji` false.
8. **Smart Paste** (`edSmartPaste`): pasting HTML from Google Docs / Word / Notion keeps bold, italic, bold italic, strike, underline, monospace/code, headings (as bold), bulleted and numbered lists, links (text + URL), converted to the **preferred variants**. Pasting Markdown text (`**b**`, `*i*`, `__u__`, `~~s~~`, `` `c` ``, `# h`, `- `, `1. `, `> `) converts the same way. A one-line toast "Pasted with formatting · Undo" (undo pastes plain text instead).
9. **Markdown as you type** (`edMarkdown`): `**x**`, `*x*`, `__x__`, `~~x~~` turn into the preferred style when the closing marker is typed. With the `whatsapp` variant, `**x**` → `*x*`, `*x*` stays as typed (it is already WhatsApp bold — do not turn it into italic).

## Part D — Drafts library (F27)

Header buttons: **Save as draft** / **Update draft** (when editing an existing one) and **Library** (Drafts · Saved posts · Insights tabs; the last two are filled by Part F).

- Draft bar above the text box: draft name (or "New post" / "Not saved" / "Edited"), Save, "Save as new draft", "Discard changes", details (name, folder, tags, status Draft/Ready).
- Library → Drafts: search (full text and name), filters (All / Draft / Ready, folder, tag), list with name, first line, "N chars", updated time, folder and tag chips. Row actions: Open (loads into the editor; ask before replacing unsaved text), Copy, Mark as Ready / Move to Drafts, Rename, Move to folder (+ New folder), Tags (+ New tag), Delete (toast with **Undo**, 6 s). Empty states as in Post Formatter (`draftEmpty*` strings).
- No limits on number of drafts, folders or tags (no Pro). Storage ≈ chrome.storage.local quota (10 MB); show "Storage almost full" above 9 MB.

## Part E — Previews and sending (F28)

**Previews** (toggle "Preview" in the Editor header; panel below or a tab above the text, Coder's choice): tabs **WhatsApp · LinkedIn · X · Threads · Facebook · Bluesky**.
- **WhatsApp:** an outgoing message bubble (green, tail, time and ticks, light/dark following `body.dark`), rendering WhatsApp formatting exactly as WhatsApp does (bold, italic, strike, monospace, inline code, quote bar, lists) and "Read more" after WhatsApp's long-message cut if known.
- **LinkedIn:** feed-post mock-up with Desktop / Mobile switch, "…more" cut at LinkedIn's character/line limits (`liFold`: grey out what readers see only after "…more" and mark the cut), and the **Hook check** (`liHook`) list from Post Formatter's `hookCheck*` strings: opening starts with words, no cliché opener, opening line under N characters, first paragraph fits before "…more" on phones, opening on its own line, no link before the cut, hashtags after the cut; verdict "Ready to post" / "Almost there" / "Needs work" and "N characters before …more".
- **X, Threads, Facebook, Bluesky:** simple mock-ups with each site's character limit and counter. Author shown as "You" with a neutral avatar (no real profile data).

**Send to open chat** button (enabled only while a chat is open in `#main`): puts the Editor text into WhatsApp's compose box of the open chat, replacing nothing already typed (append with a line break if the box has text), cursor at the end, focus in the box, **not sent** — the user presses Enter. Must go through the Lexical editor so WhatsApp sees the text (a synthetic `paste` event with `text/plain`, or `execCommand('insertText')` — check live which keeps line breaks). Fails open with "Couldn't insert — text copied to clipboard instead" (and copy it).

**Send to chats…** button → picker in the panel:
- Search box, **List chips** (Lists and Business labels, read the way TASK-025 found), chats list with checkboxes (photo, name; groups marked), "N of cap selected". Cap = `forwardMax` (read via `__wab.settings`); trying to exceed shows "Limit is N chats". Skip chats you can't send to (same rules as TASK-025: left groups, announce groups where you're not admin, broadcast lists, channels, blocked contacts) — show them disabled.
- **Confirm** step: "Send this message to N chats? They are sent one by one, 1–4 seconds apart." with Send / Cancel.
- Sending: MAIN-world script (suggested `page/editor-send.js`) registered with `__wab.onAction('editorSend', …)` through the existing actions bridge; the Editor posts the action with `{ text, chatIds }`. One chat at a time via WhatsApp's own send-text function (spike in Part B), **random 1–4 s gap** (uniform, re-drawn per chat) before each next chat. Progress line in the panel "Sent 3 of 12 · Cancel". Cancel stops before the next chat. **First refusal or error stops the whole run** and reports "Stopped at 4 of 12: <reason>" — never retry. Result "Sent to 12 chats". While a run is active the Send buttons are disabled; closing the panel does not stop it (progress shows again on reopen).
- Never sends to numbers that are not existing chats; no scheduling.

## Part F — LinkedIn on-page features (F29)

Manifest: add `"https://www.linkedin.com/*"` to `host_permissions` and an isolated-world content-script entry for `https://www.linkedin.com/*` (suggested `linkedin/li.js`, `linkedin/li.css`, plus `editor/styles.js` shared). It reads `wabSettings` from `chrome.storage.local` and listens to `chrome.storage.onChanged`. Each feature fails open when LinkedIn's DOM hooks are missing. Use stable hooks (`role`, `aria-label`, `contenteditable`, `data-urn` / `data-id` with `urn:li:activity:`), not generated classes; keep all LinkedIn selectors in one table at the top of `li.js`.

1. **Toolbar** (`liToolbar`): selecting text in the post composer or a comment box shows a small floating toolbar (B, I, B+I, U, S, Fonts, Lists, Symbols, Case) using Unicode variants (LinkedIn has no markers: `whatsapp` variant falls back to `sans` here). `liDockedToolbar`: the bar is always shown at the top of the post composer instead of floating. Ctrl+B / Ctrl+I in those boxes apply the preferred styles. Edits must go through the box's own input events so LinkedIn saves them.
2. **Live feed preview** (`liPreview`): a "Preview" button next to the composer's Post button opens a live preview of the post as it will look in the feed (Desktop / Mobile, `liFold` cut marker, `liHook` hook check), updating as you type.
3. **Comment preview** (`liCommentPreview`): a preview of your comment/reply under the real post, as LinkedIn will show it.
4. **Save posts** (`liSavePosts`): a bookmark button next to each feed post's ⋯ menu; click saves `{ url, author, authorUrl, text }` to `wabLiSaved` (toast "Post saved · View · Undo"; again removes it). Editor Library → **Saved posts**: search posts and authors, author filter, Newest/Oldest, "Saved 3 days ago", Open post, View profile, **Use as draft**, Remove.
5. **Post insights** (`liInsights`): on the user's own activity page (`/in/<you>/recent-activity/…`), read the numbers LinkedIn already shows on each of your posts (impressions, reactions, comments, reposts, date, media type, opening line) as they load while you scroll, and store them in `wabLiInsights` (a new reading appends to `seen` for "Still gaining reach"). An engagement chip ("4.2% engagement") on your posts. Editor Library → **Insights**: total impressions, median per post, engagement rate, impressions-by-post chart, "What's working" findings (format, hook length, weekday, time of day, question opener, number in first line, trend, concentration — rules as in Post Formatter's `insightsFinding*` strings, minimum post counts respected, last 2 days left out), best time to post grid, by format, your posts table (sortable), "Update" (opens your activity page in a new tab), Clear (`edClearInsights`). All local — "Private: stored only in this browser".

---

## Edge cases

- Rail: WhatsApp adds/removes a rail button (e.g. Meta AI missing, Communities missing on some accounts) → others keep the order; nothing duplicated after WhatsApp re-renders the rail (re-check with a MutationObserver, idempotent).
- Narrow window / single-column layout (no chat list column) → Archive view uses the F10 fallback sheet; right panel overlays `#main` instead of shrinking it.
- Opening the Archive view, then Calls/Status → Archive view closes; back to Chats → plain chat list.
- Meta AI: a reply streaming in while the panel is open updates in place; switching the chat in `#main` does not affect the panel; the Meta AI chat opened in `#main` while our panel is open → close our panel.
- Editor: very long text (65,536 chars, WhatsApp's limit) shows a warning and disables sending; emoji and combining characters never split by styling; mixed RTL text keeps working.
- Send to chats: chat deleted/left during the run → counts as a refusal (stop); WhatsApp disconnects ("Phone not connected") → stop with that reason; a second run cannot start while one runs.
- LinkedIn: logged out, or a page without composer → features stay idle; LinkedIn's SPA navigation (no reload) → re-attach.
- F14 privacy blur: our Archive rows and Meta AI messages follow the same blur switches as WhatsApp's own rows/messages (add rules to `blur.css`).

## Acceptance criteria

1. Rail shows Chats · Archive · Communities · Calls · Status · Channels · divider · Meta AI · Editor; switching `railReorder` / `railArchive` / `editorRail` off restores WhatsApp's own rail at once, without reload.
2. Archive button shows the unread archived count; its view lists every archived chat with search; clicking a row opens the chat; header Archived button (F22) is gone; WhatsApp's Archived row hidden while on.
3. Meta AI rail button opens our right panel with the Meta AI conversation; a message sent there gets Meta AI's reply in the panel while another chat stays open in the middle; ✕ / Esc close it.
4. Editor rail button opens the Editor in the same panel; opening Meta AI closes the Editor and vice versa.
5. Default Bold/Italic produce WhatsApp markers (`*x*`, `_x_`); switching `edBold` to Sans produces 𝗕𝗼𝗹𝗱; all 20+ fonts, lists, symbols, emoji (with `:` suggestions), case, undo/redo, copy, counts work.
6. Smart Paste from Google Docs and from Markdown keeps bold/italic/lists; Markdown-as-you-type works.
7. Drafts: save, update, save as new, folders, tags, status, search, filter, delete + undo survive a reload.
8. Previews: WhatsApp bubble matches how WhatsApp shows the sent text (verify by sending one to yourself / a test chat); LinkedIn preview shows the cut and hook check; X/Threads/Facebook/Bluesky counters.
9. "Send to open chat" puts the text in the compose box unsent; "Send to chats" respects the cap, confirms, sends one by one with 1–4 s gaps (log the gaps in debug mode), Cancel and stop-on-error work.
10. On linkedin.com: toolbar, docked toolbar, live preview, comment preview, save posts and insights work, each with its own switch; Saved posts and Insights appear in the Editor Library in WhatsApp.
11. No sign-in, account, Pro, paywall, upgrade or AI elements anywhere; no network requests of our own on either site (check DevTools Network).
12. All scripts syntax-check; manifest lists every new file; version 1.1.0; README feature list, PROJECT.md (architecture table, landmarks, storage keys), WA_INTERNALS.md (Meta AI, send-text, open-chat, rail findings), REQUIREMENTS.md statuses and CHANGELOG updated.
13. Result section says clearly what was **verified live in WhatsApp / LinkedIn** and what was only mock-tested or syntax-checked (an AI session usually can't log in; real sends to many chats need the owner).

## Tasker defaults (owner did not decide — change if wanted)

- New switches on by default; `liDockedToolbar` off.
- "Send to open chat" inserts without sending (owner accepted this in the Advisor chat).
- Send cap reuses `forwardMax` rather than a new setting.
- Emoji keywords English only; data from Unicode CLDR (licence recorded).
- No Post Formatter floating toolbar on X / Facebook / Threads / Bluesky / other sites (only previews of them), to keep permissions to WhatsApp + LinkedIn.
- Right panel closes WhatsApp's own right drawer (one right panel at a time).

## Result (Coder fills in)

2026-11-20, Coder. Version **1.1.0**. All parts built in one session.

**How it was tested.** The AI session could not reload the installed extension (`chrome://extensions` can't be opened by its browser tools), and WhatsApp's page blocks loading scripts from localhost. So:
- **Live, in the owner's logged-in WhatsApp (read-only, by injection):** rail structure; CSS `order` on the rail surviving re-renders; Meta AI chat id and what its rail button does; right drawer structure; pasting text with line breaks into the real message box (then cleared, nothing sent); profile-picture store.
- **Live on linkedin.com (read-only):** 2026 page structure (cards, text box, ⋯ button, Tiptap composer, Post button, impressions/reactions text, relative dates). `insertText` with "\n" into the composer was tried and cleared; nothing was posted.
- **Mock pages** (scratchpad, WhatsApp-like and LinkedIn-like layouts with fake internals): every acceptance item below except real sends.
- **Node unit test** of the style engine and the WhatsApp formatter.

**Not verified (owner to check after reloading the extension):** real sends (Meta AI panel, Send to chats); Meta AI replies inside `aiThreads`; the whole UI in the real WhatsApp (sizes, focus, light theme); all LinkedIn features on linkedin.com itself.

**Part A — rail + Archive (F25).** `page/rail.js` + `rail.css`. Live finding: the top rail group is one flex column (Chats, Calls, Status, Channels, Communities, `<hr>`, Meta AI). Order uses CSS `order` only; WhatsApp's nodes are never moved. Our Archive (after Chats) and Editor (after Meta AI) buttons are our own 40 px buttons. The Archive view is our own list (`Chat.archive`, newest first, 60 rows at a time, more on scroll), with accent-insensitive search on name and last message, Esc / back, unread badge and dot, muted icon, group badge, live updates. Rows open chats with `Cmd.openChatBottom`. F22 was removed from `chatlist.js` / `chatlist.css`; the Archived row is hidden by `html.wab-arch-on`. Mock: order, count, search, empty state, open chat, F10 panel closes it. No idle DOM loop.

**Part B — right panel + Meta AI (F26).** `rpanel.js` / `rpanel.css` (isolated host) and `page/meta-ai.js` / `meta-ai.css`. The host sits right after `[data-testid="drawer-right"]`, so `#main` shrinks (mock: 478 px main + 409 px panel). One panel at a time both ways (WhatsApp's Contact info closes ours; ours closes it). Typing inside the panel doesn't reach WhatsApp's shortcuts. Meta AI: the rail click is captured, examples on an empty chat, Enter sends, a "thinking" line until the reply arrives, WhatsApp formatting rendered, "Open as chat". Mock: the send went to `13135550002@c.us`, the reply was rendered and the open chat stayed open.

**Part C/D — Editor + drafts (F27).** `editor/styles.js` (26 fonts, sans/serif bold-italic composition, toggles, lists, case keeping fonts, grapheme counts), `editor/symbols.js` (our own ~600 entries; no Post Formatter data; no third-party data file, so no extra licence), `editor/editor.js` / `editor.css`. Mock results: `*hello*` bold toggle, `_world_`, Script font, undo/redo, numbered list, UPPERCASE, `**hi**` → `*hi*` as you type, `:fir` → 🔥, Google-Docs paste → `*Title*`, `- _first_`, `~old~`, and Markdown paste. One bug was found and fixed: `**bold**` became `_bold_` because the italic rule ran after the bold rule. Drafts: save, Edited state, update, search, filter, delete with Undo.

**Part E — previews + sending (F28).** `editor/previews.js` + `previews.css` (shared with LinkedIn); `page/editor-send.js`. Previews: WhatsApp bubble; LinkedIn desktop/mobile with "…more", fold marker and hook check (7 checks; verdict); X / Threads / Facebook / Bluesky with limits. A hint shows when WhatsApp markers are used on other platforms. LinkedIn cut values are approximations (desktop 210 characters or 3 lines, phone 140 characters or 3 lines). **Send to open chat**: synthetic paste, not sent (live paste checked). **Send to chats**: picker with search, List chips, can't-send rows disabled, cap = `forwardMax`, confirm step. Mock: gaps of 1.3 s and 2.5 s; Cancel shows "Cancelled after N of M"; a refusal on chat 2 stopped the run with no third send; cap of 5 enforced.

**Part F — LinkedIn (F29).** `linkedin/li.js` / `li.css`; host permission + content script for `https://www.linkedin.com/*`. The **2026 LinkedIn has no post URN / permalink in the DOM**, so saved posts and insights are keyed by a hash of author + text, and "Open post" shows only when a link exists. Dates are only relative ("4mo"), so they are stored as estimates (`approx`), and weekday / time-of-day findings use only posts first seen within a day of posting. Mock: save + undo, Feed preview updating live, floating toolbar bold, comment preview, engagement chip, insights saved. One bug was found and fixed: a MutationObserver loop kept delaying the insights save. The same pattern was fixed in `rail.js`. Post Formatter is installed in the owner's Chrome; both toolbars may appear on LinkedIn.

**Settings.** New **Editor** tab with sections Editor · Text styles · LinkedIn. `archivedButton` was replaced by `railReorder`, `railArchive` and `metaAiPanel` (Chats → Chat list). `edColonEmoji` was added to `SETTABLE` for the "Turn off" link. `edClearSaved` / `edClearInsights` run inside `settings.js`. Privacy blur (`blur.css`) also covers Archive rows and Meta AI messages.

**Open issues.** Real-send and LinkedIn-site checks above. `chatlist.js` still carries a few unused F22 constants (harmless).

### Follow-up 2026-11-20 (owner's test of the installed extension)

The owner reported 5 issues after reloading the extension. All are fixed (Coder):
1. **Meta AI replies didn't show** ("open Meta AI as a chat"). Live: sending works, but replies are `type: 'rich_response'` with an empty body. Their text is in `unifiedResponse.sections[].view_model.primitive.text` (Markdown), with `richResponse.fragments[]` as a fallback. `page/meta-ai.js` now reads these and renders Markdown (headings, bold/italic, lists, code blocks, links). Checked against the owner's real reply ("Hi! What's up?", read-only) and a Markdown reply on the mock.
2. **The panel overlapped Calls, Status and Channels.** Live: those views are full-width absolute layers (`drawer-fullscreen` and the row holding `drawer-middle`). `rpanel.js` now sets `html.wab-rp-open` and `--wab-rp-w`, and `rpanel.css` ends those layers at the panel's left edge. Checked live by injecting the rule on Calls, Status, Channels and Communities (then removed).
3. **Theme.** Colours and sizes were measured from WhatsApp itself (dark: `#161717` background, `#fafafa` text, 60 % white secondary text, pill inputs at 10 % white, `#242626` incoming / `#144d37` outgoing bubbles, `#103529` / `#d9fdd3` selected chips, `#21c063` green with `#0a0a0a` text) and applied to the panel, Meta AI, Editor, previews and Archive view. Other changes: no header border, one background, pill inputs, buttons and chips, menus like WhatsApp's. Bubbles now have the time after the text, as WhatsApp's do; the old layout squeezed short messages and cut off the time.
4. **Bluesky preview removed.**
5. **The Editor's outer vertical scrollbar is hidden**; other scrollbars in the panel are thin.

The red "3" badge in the owner's screenshot (inside the text box) comes from another installed extension (a spelling/grammar checker), not from this one.
Still not verified live: the restyled UI in the installed extension (needs a reload), and LinkedIn features on linkedin.com.

### Follow-up 2 — 2026-11-20 (owner's second test)

The owner's second test reported the issues below. All are fixed (Coder):
1. **Meta AI message options.** Hovering a bubble shows WhatsApp's chevron; it (or right-click) opens WhatsApp's menu shape: a reaction tray (👍 ❤️ 😂 😮 😢 🙏 + more) plus Reply, Copy, React, Star/Unstar, Good response, Bad response (bot replies only) and Delete. Every action uses WhatsApp's own function; Bad response opens WhatsApp's own feedback dialog (see WA_INTERNALS.md "Message actions"). Reply shows WhatsApp's quote bar above the box and sends with `quotedMsg`; quoted replies show the quote in the bubble. Reactions sent from the panel show as a badge; reactions made elsewhere are not shown.
2. **Wallpaper.** WhatsApp's chat wallpaper (mask image, tint, opacity copied from its own layer) is now behind the Meta AI chat and the Editor's WhatsApp preview.
3. **Text not selectable.** WhatsApp sets `user-select: none` on the page; bubbles now allow selection, and the panel doesn't re-render while you're selecting.
4. **Channel posts cropped at the right.** WhatsApp gives these posts a fixed width meant for the full window. While our panel is open they can shrink (checked live by injection).
5. **The Editor didn't look native; icons differed.** All icons now come from WhatsApp itself (`page/wa-icons.js`), with look-alike fallbacks. New layout:
   - WhatsApp's formatting bar (B · I · S · U · code · monospace · numbered · bulleted · quote) as one rounded bar.
   - A single row with the Fonts / Lists / Case chips, plus emoji, undo, redo, copy and clear.
   - The text in a rounded card like WhatsApp's message box.
   - Chip-style preview and Library tabs.
   - WhatsApp-style buttons, and the same icons on the Archive and Editor rail buttons.
6. **The Editor scrolled and its toolbar got hidden.** The Editor view no longer scrolls; only the text box and the preview do.
7. **Selection toolbar.** Selecting text in the Editor shows a WhatsApp-style floating bar (B, I, S, code, numbered, bulleted, quote) above the selection, inside the panel. The B/I/S/`<>` bar in the owner's screenshot came from the **Post Formatter** extension installed in that Chrome; it can be turned off for WhatsApp in that extension's settings.

**Tested:** mock page (dark) for all of the above, including every menu action calling the right function. Live, read-only: icon extraction, the WhatsApp function names, the wallpaper layer, and the channel-width fix by injection.
**Not tested live:** the new code in the installed extension (needs a reload); real react / star / delete / feedback on Meta AI messages.

### Follow-up 3 — 2026-11-21 (owner's third test)

Fixed (Coder):
- **Send to chats** now looks like WhatsApp's Forward window:
  - pill search ("Search name or number")
  - List chips and a green "Recent chats" heading
  - rows with WhatsApp's square checkbox, round photos (from WhatsApp's photo store) and a grey sub-line
  - a bottom bar with the chosen names, a count and a round green send button
  - the confirm step uses WhatsApp's dialog shape
- **Draft name and state** ("New post · Not saved") moved into the panel header as a second line, and the draft ⋮ menu is in the header, which saves a row.
- **Selection toolbar removed** (owner: not required).
- **Font and emoji search** are WhatsApp-style pill search boxes with an icon, with no green ring.
- **The send status** sits inside the footer, above the buttons, so it no longer overlaps the text.
- **Right panel open/close**: it slides in from the right like Contact info and slides out before it is removed (respects reduced motion).
- **Archive view** is styled like WhatsApp's chat list:
  - no back arrow
  - a 22 px "Archived" header
  - a full-width 40 px pill search (not focused on open)
  - 72 px rows with 49 px photos, 17 px names, 14 px previews and a green unread badge
  - photos are now asked from WhatsApp's photo store (`ProfilePicThumb.find`, 4 at a time)
- **Rail**: while Archive is open, WhatsApp's Chats button no longer looks selected (`html.wab-arch-open`).
- **Tools panel**: the tab bar is outside the scrolling area, so the scrollbar starts below it.

**Tested:** on the mock page. **Not checked:** against WhatsApp live, because Claude in Chrome was disconnected, so sizes come from earlier measurements and the owner's screenshots. A reload of the extension is needed.

### Follow-up 4 — 2026-11-21 (owner's fourth test)

- **Chats still looked selected while Archive was open.** WhatsApp paints the selection on an element around (or a pseudo-element of) the button, not on the `<button>` itself, so the CSS rule missed it. `rail.js` (`syncChatsLook`) now tags every element of the Chats rail item that paints a background of 30 px or more (the selection pill, not the unread badge) with `.wab-unsel`, which makes it transparent. This runs on every rail pass and is undone when Archive closes.
- **No way to unarchive.** Archive rows now have WhatsApp's hover chevron, a right-click menu and the context-menu key. Actions use WhatsApp's own commands:
  - Unarchive chat: `Cmd.archiveChat(chat, false)`
  - Mute / Unmute: `Cmd.muteChat(chat)`, which opens WhatsApp's dialog
  - Mark as read / unread: `Cmd.markChatUnread(chat, bool)`
  - Delete chat / Exit or delete group: `Cmd.deleteOrExitChat(chat)`, which opens WhatsApp's confirm
  - "Open WhatsApp's Archived view" opens WhatsApp's own list with every native option. It is also used automatically if a command fails.

**Tested:** on the mock page (selection hidden, then restored; unarchive and read/unread called and the list updated). **Not checked:** in live WhatsApp (Claude in Chrome disconnected). The command arguments are inferred from WhatsApp's method names; the fallback covers a mismatch.
