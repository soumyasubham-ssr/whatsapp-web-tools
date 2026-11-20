# TASK-022 — Settings panel tabs (F20)

| Field | Value |
|---|---|
| Status | Done — v0.20.0; tabs seen working in the owner's installed extension (screenshots 2026-11-19) |
| Feature | F20 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Settings keys | No new feature keys. Moves existing keys between sections (see table). New storage key `wabPanelTab` (string, last open tab). |
| Created | 2026-11-19 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-011 (F10 panel). Blocks TASK-023 (its switches go in the Chats tab). |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, no build step) for https://web.whatsapp.com; everything Chrome loads is in `extension/`. Read [PROJECT.md](../PROJECT.md) (Architecture → `settings.js`, bridge, storage keys; Decisions → UI standard, 2026-11-19 tabs decision) first.

The settings panel (F10) is built in `extension/settings.js` + `extension/settings.css`. It opens from our nav-rail button, mounts inside WhatsApp's chat list column, and today shows:

- a header (back arrow, "WhatsApp Web Tools", version),
- an overview ("N of M features active" meter + "not available" warning),
- then **every** section stacked in one long scroll (`SECTIONS` in `settings.js`: Privacy, Messages, Blur, Status, Export, Developer test), each a titled card of rows built from `SCHEMA`,
- a footer line "Settings are saved in this browser…".

The owner finds the long list confusing and asked for tabs. `buildPanel()` (around `settings.js:410`) loops over `SECTIONS`; that loop is what changes.

## What

Split the panel body into tabs. The header and overview stay above the tabs on every tab.

| Tab (order) | Sections inside it (titled cards, in order) | Keys |
|---|---|---|
| **Privacy** | Privacy | `blockReadReceipts` (+ children), `hideOnline`, `hideTyping` |
| **Blur** | Blur | everything now in section `blur` |
| **Chats** | **Chat list** (new, empty until TASK-023) · **Messages** · **Status** | Messages: `restoreDeleted` (+ children), `clearDeletedStorage`, `showDevice`, later `keepViewOnce` (TASK-021). Status: `statusDownload` |
| **Export** | Export | everything now in section `export` |
| **About** | About (new) | see below |
| **Developer** | Developer test | only when debug mode is on (`localStorage.wabDebug = '1'`, as today); otherwise no tab |

Settings are stored by key, not by section, so no stored value changes.

### About tab

- Product name and version (same source as the header).
- **Keyboard shortcuts**: Alt+X — privacy blur on/off (F16; show "off" state if `blurShortcut` is off); Esc — close this panel.
- **Privacy note**: the current footer text ("Settings are saved in this browser and apply instantly. Nothing is sent anywhere.") moves here; the footer under the other tabs goes.
- **Reset all settings** — an `action`-style row handled inside `settings.js` (no page script): asks "Reset all settings to their defaults? Saved deleted messages and the chat list width are kept." → on confirm writes defaults for every `SCHEMA` key, saves, broadcasts and re-renders like a normal change. Does not touch `wabChatListWidth`, IndexedDB, or `wabPanelTab`.

## Implementation requirements

- **Data, not hard-coding:** add a `TABS` list (`id`, `title`, `icon`) and give each `SECTIONS` entry a `tab` id. Section ids `privacy`, `blur`, `messages`, `status`, `export`, `debug` keep their ids; add section `chatlist` (tab `chats`, title "Chat list"), `about` (tab `about`). Move `status` into tab `chats`. A section with no visible entries is hidden (existing rule); a tab with no visible sections is hidden.
- **Tab bar** directly under the overview, sticky while the tab content scrolls. Each tab: small icon + label. When the panel is narrower than ~340px, show icons only (label kept as `aria-label` and `title`). No horizontal page scroll at any width the F1 resizer allows (min 260px).
- **Accessibility:** WAI-ARIA tabs pattern — `role="tablist"`, `role="tab"` with `aria-selected` / `aria-controls`, `role="tabpanel"` with `aria-labelledby`; Left/Right/Home/End move between tabs, roving `tabindex`; visible focus ring. Escape still closes the panel.
- **Remember the tab:** save the id in `chrome.storage.local` as `wabPanelTab`; reopen on it. Unknown/hidden id (e.g. Developer after debug is off) → Privacy.
- **"Not available" hint per tab:** if a tab contains a row whose status is unavailable, show a small warning dot on that tab (in addition to the existing overview warning).
- **Look:** WhatsApp-matching light/dark theme (`body.dark`), WhatsApp green for the selected tab underline/indicator, same font and spacing as the rest of the panel (PROJECT.md UI standard). No layout jump when switching tabs.
- Only switching tabs: no row is rebuilt or loses state. Running exports keep their progress when you leave and come back to the Export tab.
- Check for any code that scrolls to or focuses a section (`wab-sec-…`) or a row by key; it must first switch to that row's tab.
- Update PROJECT.md (Architecture row for `settings.js`, storage key `wabPanelTab`), REQUIREMENTS.md (F20 status), CHANGELOG; manifest minor version bump.

## Edge cases

- Panel opened in the narrow fallback sheet (column < 200px, see PROJECT.md decision on F10 mounting).
- Debug mode turned off while the Developer tab was last open.
- Switching tabs during an export, then closing and reopening the panel.
- A dynamic row that hides itself (`hideIfEmpty`) leaving a section or tab empty.
- Reset while an export is running → reset only settings; the export continues.

## Acceptance criteria

- [ ] Tabs Privacy · Blur · Chats · Export · About show in that order; Developer only with `wabDebug = '1'`.
- [ ] Every existing setting appears exactly once, in the tab listed above, and still saves and applies instantly.
- [ ] Chats tab shows "Messages" and "Status" sections ("Chat list" appears once TASK-023 adds entries).
- [ ] Last tab is remembered across panel close/reopen and page reload.
- [ ] Keyboard: Tab into the bar, arrows switch tabs, focus visible; screen-reader roles correct.
- [ ] Narrow column (260px): icon-only tabs, nothing cut off, no sideways scroll.
- [ ] Light and dark theme both checked.
- [ ] Reset all settings asks first and restores defaults; chat list width and saved deleted messages untouched.
- [ ] No console errors. Docs + CHANGELOG updated; version bumped. Result states what was checked live vs mock.

## Result (Coder fills in)

**2026-11-19, Coder — v0.20.0.** Changed `extension/settings.js`, `extension/settings.css`, `extension/manifest.json`.

- `TABS` list + `tab` on every `SECTIONS` entry; new sections `chatlist` (Chats tab, hidden until TASK-023 adds entries) and `about` (`custom`, built by `buildAbout()`). `buildPanel()` now builds a sticky `role="tablist"` bar and one `role="tabpanel"` per visible tab; section building moved to `buildSection()`. No SCHEMA key changed, so stored settings carry over.
- Arrow Left/Right, Home, End switch tabs (automatic activation, roving `tabindex`). Escape still closes the panel.
- Last tab kept in `chrome.storage.local` → `wabPanelTab`; unknown/hidden id → Privacy.
- Red dot on a tab holding an unavailable feature; the tab's `aria-label` says "N features not available".
- Icon-only tabs below 340px panel width (CSS container query on `#wab-panel`).
- About: name + version, Alt+X / Esc shortcuts (says when Alt+X is turned off), the privacy note (old footer removed), **Reset** (asks first; writes `DEFAULTS`, saves, broadcasts; leaves `wabChatListWidth`, IndexedDB and `wabPanelTab` alone).
- When the tab bar is stuck at the top, switching tabs scrolls the new tab to its start (a zero-height anchor marks the bar's resting place, because a stuck bar's `offsetTop` moves with the scroll).
- No code anywhere scrolled to a section or row, so nothing else needed changing.

**Verified on a mock page** (localhost, WhatsApp-like rail/column/`#side`/`#main`, `chrome.storage` shim, one feature reported unavailable): all 51 settings rows present once each; tabs Privacy · Blur · Chats · Export · About in order; Chats shows Messages + Status; arrows/End move focus and selection; tab remembered across reload; Developer tab only with `wabDebug = '1'`, and after turning debug off the panel falls back to Privacy; Reset asks and restores defaults; red dot on Privacy; 260px column → icon-only tabs, no sideways scroll; dark theme; no console errors.

**Not verified live:** inside real WhatsApp Web (light and dark), the narrow fallback sheet, a running export while switching tabs (rows are not rebuilt, so it should keep its progress), and a screen reader.
