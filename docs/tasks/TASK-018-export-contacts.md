# TASK-018 — Export contacts / chat list + shared export layer (F17)

| Field | Value |
|---|---|
| Status | Done — v0.17.0, verified live on the owner's data (file kept in memory); own .xlsx writer instead of SheetJS (owner's choice) |
| Feature | F17 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-011 (panel + **actions bridge**). **TASK-019 and TASK-020 reuse the export layer built here.** |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) — Decisions (no popup; enterprise UI; study-don't-copy; **exports are local only**; **the one allowed library: a spreadsheet library in `extension/lib/` for real `.xlsx`**), Risks (exports gather personal data) — and [WA_INTERNALS.md](../WA_INTERNALS.md). Page scripts (MAIN world) use `window.__wab.wa` (`ready`, `get(moduleName)`) and, after TASK-011, `window.__wab.onAction(name, handler)`; the panel renders `action` schema entries with options, progress and Cancel.

Reference: the Chrome extension **WAExport** in `ref/WA Chat Export - Download WA Number to ExcelCSVVCard - WAExport/` (proprietary; it bundles WPPConnect wa-js). Its contact export offers: data source (all contacts / chat list), account type (all / business only), unread only, region (country) filter, label filter, unsaved numbers only; formats Excel / CSV / vCard. Study the options, **don't copy code**. Leave out its quotas, paid plans and bulk sender.

## What

Panel → **Export** section → **Export contacts** action with options, producing a file saved to the computer.

**Options** (rendered as controls of the action, defaults first):
- Source: *Chat list* / *All contacts*
- Account type: *All* / *Business only*
- Only chats with unread messages (chat-list source only)
- Country: *All* / pick from countries present (by calling code)
- Label: *All* / pick from WhatsApp Business labels (hidden if the account has none)
- Only unsaved numbers
- Format: **Excel (.xlsx)** / CSV / vCard (.vcf)

**Columns** (xlsx/csv): Name (saved name, else push name), Phone number (+international), Saved (yes/no), Business (yes/no), Labels, Last message time (chat-list source), Unread count (chat-list source), Is group (chat-list source; groups only included when source is chat list — record).
vCard: one card per contact with FN and TEL (international format); skip groups.

File name: `whatsapp_contacts_<YYYY-MM-DD_HH-mm>.<ext>`.

## Implementation requirements

- **Shared export layer** `extension/page/export-core.js` (MAIN world, after `wa.js`): helpers `toCsv(rows, columns)` (UTF-8 with BOM, RFC 4180 quoting, formula-injection guard: prefix cells starting with `= + - @` with `'`), `toVcf(contacts)`, `toXlsx(rows, columns, sheetName)` (uses the library), `saveFile(blob, name)` (temporary `<a download>`), `pace(ms)` and a cancel check from the action's `AbortSignal`. TASK-019/020 use these.
- **Spreadsheet library:** bundle **SheetJS Community Edition** (Apache-2.0), a single pinned minified file from its official distribution, at `extension/lib/xlsx.*.min.js`; record version, source URL, SHA-256 and licence in `extension/lib/README.md` and PROJECT.md. Load it **only when an xlsx export runs** if feasible (e.g. inject the web-accessible file as a `<script>` from the MAIN world and await it); otherwise include it in the MAIN-world entry and record the size cost. Check WhatsApp's CSP allows it; record.
- Data from WhatsApp's stores (verify each in the live page and add to `HOOK_POINTS` + WA_INTERNALS.md): `WAWebCollections.Contact` (fields like `id`, `name`, `pushname`, `isMyContact`, `isBusiness`, `labels`), `WAWebCollections.Chat` (`id`, `t`, `unreadCount`, `isGroup`, `labels`), `WAWebCollections.Label`. **Phone numbers:** many ids are now `@lid` (no phone number). Find how WhatsApp maps lid → phone number (e.g. a `WAWebLidPnMapping…`-style module or `contact.phoneNumber`); if a number isn't available, export the name with an empty number and count these in the result text.
- Register with `__wab.onAction('export-contacts', handler)`; report progress (e.g. per 200 rows) and honour Cancel. Result text: "Exported N contacts (M without a phone number) to <file>."
- Read-only: never write to WhatsApp's stores. No network requests.
- If the stores aren't found → `reportStatus` for the action (panel shows "Not available").

## Edge cases

- 5,000+ contacts → stays responsive (yield to the event loop between chunks).
- Names with emoji, RTL text, commas, quotes, line breaks → correct in all formats.
- Excel opening CSV: BOM so non-Latin names display; numbers kept as text (no scientific notation, no leading `+` lost).
- No business labels on a personal account → label filter hidden.

## Acceptance criteria

- [ ] Each format opens correctly (xlsx in Excel, csv in Excel with non-Latin names intact, vcf importable in a phone/Google Contacts).
- [ ] Every filter changes the output as described; Cancel stops cleanly with no file.
- [ ] Library recorded (version, hash, licence); nothing sent over the network.
- [ ] Verified live on the owner's account (read-only). WA_INTERNALS.md, PROJECT.md (files, library, decision on lazy load), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.

## Result (Coder fills in)

**2026-11-18 — Coder. Version 0.17.0.**

### Decision taken with the owner
**No SheetJS.** The owner chose a small self-written `.xlsx` writer over bundling SheetJS (asked 2026-11-18). So there is no `extension/lib/`, no download, no web-accessible resource and no lazy loading, and the CSP question does not arise. Recorded in PROJECT.md Decisions; TASK-019/020 have a note pointing to `__wab.exp`.

### What was built
- **`page/export-core.js`** (MAIN world, after `wa.js`) → `window.__wab.exp`:
  - `toCsv(rows, columns)`: UTF-8 with BOM, CRLF, RFC 4180 quoting. Formula guard: cells starting with `= + - @` (or tab/CR) get a `'`, except values that are only "+" and digits (our phone numbers), written as `="+91…"` so Excel keeps them as text with the "+".
  - `toVcf(contacts)`: vCard 3.0, `FN`/`N`/`TEL;TYPE=CELL`, escaping of `\ , ;` and line breaks, control characters removed, long lines folded.
  - `toXlsx(sheets)`: several sheets. Each has a bold header row, frozen first row, autofilter, column widths, inline strings (never evaluated as formulas) and numeric cells for `type: 'number'` columns. Characters not allowed in XML are removed. It is written as an uncompressed (stored) zip with CRC-32 and UTF-8 names (~8 KB of code).
  - `saveFile(blob, name)` (temporary `<a download>`, URL revoked after 60 s), `stamp()`, `dateTime()`, `pace(signal)` (yields to the event loop, rejects "Cancelled"), `checkCancel(signal)`.
  - `callingCode(phone)` / `countryLabel(code)`: about 140 calling codes, longest prefix wins; +1 is shown as "USA / Canada (+1)".
- **`page/export-contacts.js`** (MAIN world): registers `export-contacts`, or reports it unavailable if the stores are missing. Read-only, no network.
  - Source *Chat list*: every `Chat` except broadcast/status/channels. People get their contact's data. Groups are included with an empty number and "Is group = Yes" (only with this source). Extra columns: last message time (`chat.t`), unread count. Unread = `unreadCount > 0` or marked unread (−1).
  - Source *All contacts*: every `Contact` with a `@c.us` / `@lid` id, merged by phone number (the same person is stored twice). The merge keeps the saved name, OR of saved/business, and the union of labels.
  - Phone: `@c.us` → the id's user; `@lid` → `contact.phoneNumber`; otherwise empty (counted). Saved: `WAWebFrontendContactGetters.getIsMyContact(contact)`, falling back to having a `name`. Name: saved name, else push name, else verified business name, else the chat title.
  - Filters: account type (business), unread (chat-list source only; ignored for contacts — the panel says so), country (calling code), label (label id), unsaved only (also drops groups).
  - Formats: xlsx (sheet "Chat list" / "Contacts"), csv, vcf (groups and numberless rows are skipped and counted in the result).
  - File name `whatsapp_contacts_<YYYY-MM-DD_HH-mm>.<ext>`.
  - Result: "Exported N chats|contacts (M without a phone number) to <file>." (vCard adds the skipped count).
  - Progress is reported every 200 rows and the work yields between chunks. Cancel is checked before the file is made → no file.
  - The panel's Country choices (calling codes present among contacts) and Label choices are sent at start-up and again after 30 s, while contacts finish syncing.
- **Bridge / panel:** `__wab.reportOptions(key, options)` and the `feature-options` message. `SCHEMA` enums can be `dynamic` (choices from the page, stored value kept across reloads, reset to the default when the choice disappears) and `hideIfEmpty`. Rows with `hidden` are now really hidden (`.wab-row[hidden]`).
- **`page/wa.js`:** `HOOK_POINTS.contactStore`, `labelStore`, `isMyContact`. Manifest: both scripts in the MAIN-world entry; version 0.17.0.

### Verified
**Data hooks, live** (owner's WhatsApp; counts and field types only, see WA_INTERNALS.md → F17): `Contact` 5,770 (`@lid` 2,819 of which 2,817 have `phoneNumber`; `@c.us` 2,837, of which 2,808 duplicate a `@lid`), `getIsMyContact` (1,242 saved), `Chat` 588, `Label` 9.

**End-to-end, live:** the two scripts were injected into the owner's WhatsApp, with `saveFile` replaced by an in-memory stub, so **no file of the owner's contacts was written** and only counts and sizes were read back.

| Run | Rows | Time | Longest main-thread block |
|---|---|---|---|
| Chat list, csv / xlsx | 585 (0 without number) | 59 / 36 ms | 1 ms |
| Chat list, vcf | 475 (110 groups skipped) | 22 ms | 0 ms |
| Chat list + unread / business / unsaved / India / top label | 221 / 133 / 348 / 470 / 29 | ≤ 24 ms | 0 ms |
| All contacts, csv / xlsx / vcf | 2,839 (2 without number) / 2,839 / 2,837 | 557 / 207 / 95 ms | ≤ 18 ms |
| All contacts + unsaved / business | 2,219 / 545 | 282 / 93 ms | ≤ 6 ms |
| All contacts + "unread" (ignored for this source) | 2,839 | 496 ms | 7 ms |
| Cancel at row 1,000 | rejected "Cancelled", no file | | |

The live 2,840-row workbook was unpacked in the page: all 6 parts are well-formed XML, and the phone numbers are text (0 numeric cells in that sheet).

**Real Microsoft Excel** (via COM, on test files with emoji, Hindi, Arabic, quotes, commas, line breaks, `=HYPERLINK(...)`, leading spaces, a control character):
- `.xlsx`: opens with no repair prompt, both sheets named correctly, values exact, phone numbers text with "+", counts numeric, bold header, autofilter on.
- `.csv`: non-Latin text intact (BOM), phone numbers shown as `+…` text, the formula-like name is not run (shown with the guard `'`).

Python `zipfile` and an XML parser also accepted the test `.xlsx`.

**Panel, mock** (built-in browser, real `settings.js`):
- Country choices appear when reported; Label is hidden until labels are reported and hidden again when there are none.
- A stored country survives, and falls back to "All" when it disappears.
- Running sends all seven options, shows progress with the options locked, then shows the result.

### Not verified
- Excel opening the owner's real export (deliberately not written to disk). The real workbook's structure was checked in the page instead.
- A `.vcf` imported into a phone or Google Contacts (format checked by eye: vCard 3.0, CRLF, escaped).
- The real `<a download>` save from the installed extension (the same method F9 uses live).
- Cosmetic: long country names are cut off in the narrow panel select.

### Acceptance
- [x] Each format opens correctly (xlsx and csv in real Excel with test data; vcf by inspection).
- [x] Every filter changes the output as described; Cancel stops cleanly with no file. (live)
- [x] Library recorded — n/a: no library (owner's choice); nothing sent over the network.
- [x] Verified live on the owner's account (read-only). WA_INTERNALS.md, PROJECT.md (files, decision), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.
