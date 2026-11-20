# TASK-019 — Export group members (F18)

| Field | Value |
|---|---|
| Status | Done — v0.18.0, verified live; owner tested the installed extension 2026-11-19 and reported it works |
| Feature | F18 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-011 (panel actions), **TASK-018** (`page/export-core.js`, xlsx library, lid → phone mapping) |

> **Update 2026-11-18 (TASK-018):** there is no spreadsheet library. Use `window.__wab.exp` from `extension/page/export-core.js` (`toXlsx(sheets)` writes real `.xlsx` itself, several sheets supported; also `toCsv`, `toVcf`, `saveFile`, `pace`, `checkCancel`). See TASK-018 Result.

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) (Decisions: no popup, enterprise UI, study-don't-copy, local-only exports; Risks: personal data), [WA_INTERNALS.md](../WA_INTERNALS.md) and the Result of [TASK-018](TASK-018-export-contacts.md), which built the shared export helpers (`toCsv`, `toXlsx`, `toVcf`, `saveFile`, pacing/cancel) and found how to get phone numbers for `@lid` ids. Actions run through `window.__wab.onAction(name, handler)` (TASK-011); the panel shows options, progress and Cancel.

Reference: WAExport (`ref/WA Chat Export - …/`) "Export From Group": all members or unsaved numbers only, exclude admins. Study, don't copy.

## What

Panel → Export → **Export group members**:
- Groups: a searchable multi-select list of the groups you're in (name + member count), "Select all".
- Members: *All* / *Unsaved numbers only*; **Exclude admins** (switch).
- Format: Excel (.xlsx) / CSV / vCard.
- Columns: Group, Name (saved name / push name), Phone number, Saved (yes/no), Admin (none / admin / super admin).
- One file for all selected groups (xlsx: one sheet per group **and** an "All members" sheet; csv/vcf: one combined file). File: `whatsapp_group_members_<YYYY-MM-DD_HH-mm>.<ext>`.

## Implementation requirements

- Groups from `WAWebCollections.Chat` (`isGroup`) / `GroupMetadata` store; participants and admin flags from the group metadata (find the module, add to `HOOK_POINTS` + WA_INTERNALS.md). If a group's participant list isn't loaded yet, ask WhatsApp to load it with its own query function, **paced** (≥ 1 s between groups) with progress "Group 3 of 12".
- Reuse `export-core.js`; no new library.
- Members without a phone number (lid only) → name + empty number, counted in the result text.
- Read-only; honour Cancel; no network requests other than WhatsApp's own metadata queries.

## Edge cases

- Large communities / groups with 1,000+ members; announcement groups; groups you've left (exclude — record).
- Same person in several groups → one row per group (xlsx "All members" sheet also has the Group column).

## Acceptance criteria

- [ ] Exports for 1 and several groups in each format open correctly; filters work; admins flagged correctly.
- [ ] Progress and Cancel work; WhatsApp stays responsive.
- [ ] Verified live on the owner's account (read-only). WA_INTERNALS.md, REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.

## Result (Coder fills in)

**2026-11-18 — Coder. Version 0.18.0.**

### What was built
- **`page/export-group-members.js`** (MAIN world, after `export-contacts.js`): registers `export-group-members`, or reports it unavailable if the chat store is missing. Read-only.
  - Groups = `Chat` models with `id.server === 'g.us'`, **except groups you left** (`isReadOnly` and you are not a participant). Communities (parent groups) and announcement groups are included.
  - Members from `chat.groupMetadata.participants`. If a list is empty, WhatsApp's own `WAWebGroupQueryJob.queryAndUpdateGroupMetadataById({ id })` is called, at least 1 s after the previous call (20 s timeout). A group that still has no members is counted in the result text.
  - Row: Group, Name (saved name, else push name, else verified name; you → "<your name> (you)"), Phone number (`@c.us` id, else `contact.phoneNumber`; your own number from `getMaybeMePnUser` if missing), Saved (Yes/No; blank for you), Admin (None / Admin / Super admin). Per group sorted super admin → admin → name.
  - Filters: *Unsaved numbers only* drops saved contacts and you; *Exclude admins* drops admins and super admins.
  - xlsx: "All members" sheet (with Group column) first, then one sheet per group (without the Group column); sheet names are cleaned/deduplicated by `toXlsx`. csv: one combined file with Group. vcf: one card per phone number (the same person in several groups would otherwise import many times); members without a number and duplicates are skipped and counted.
  - File `whatsapp_group_members_<YYYY-MM-DD_HH-mm>.<ext>`. Result: "Exported N members from G groups (M without a phone number) to <file>." Progress "Group 3 of 12: <name>", yields between groups and every 200 members; Cancel → no file.
  - Group choices (name + "N members") are sent to the panel at start-up, 2 s after chats are added/removed, after 15 s and 60 s, and after each export.
- **Panel (`settings.js` / `.css`):** new `multi` schema type — search box, "Select all" (acts on the items the search shows, mixed state), scrolling checkbox list with grey hints, "N of M selected". Value = array of ids (cleaned on load; ids missing from a new list are dropped). Locked while the export runs. An action with a `multi` option keeps Export disabled until something is chosen. Rows: Groups, Members (All / Unsaved numbers only), Exclude admins, Format.
- **Bridge:** `reportOptions` passes an optional `hint`. **`wa.js`:** `HOOK_POINTS.groupQuery`, `meUser`. **Manifest:** script added, version 0.18.0, description.
- Small helpers (`idOf`/`serverOf`/`userOf`) are copied from `export-contacts.js` rather than moved into `export-core.js`, so F17 was left untouched; worth merging when F19 needs them too.

### Verified
**Data hooks, live** (owner's WhatsApp; counts only, see WA_INTERNALS.md → F18): 110 groups, 7 left (excluded) → 103 listed; 8,211 participants, 8,207 with a number; `queryAndUpdateGroupMetadataById({ id })` called once on a small group (~0.8 s, list updated in place).

**End-to-end, live:** the script was injected into the owner's WhatsApp with `saveFile` replaced by an in-memory stub, so **no file of the owner's data was written**.

| Run | Result | Time | Longest main-thread block |
|---|---|---|---|
| No group chosen / unknown id | "Pick at least one group" | | |
| 1 group (18), xlsx / exclude admins csv | 18 / 17 rows (1 super admin, matches the store) | ≤ 69 ms | 0 ms |
| 1,029-member group, xlsx / unsaved csv | 1,029 / 975 | 153 / 102 ms | 57 / 0 ms |
| All 103 groups, xlsx / csv | 8,176 rows (= sum of participant lists), 0 without number | 430 / 125 ms | 196 / 0 ms |
| All 103, vcf | 2,022 cards, 6,154 duplicates skipped | 145 ms | 0 ms |
| All 103, unsaved + exclude admins, xlsx | 6,571 | 266 ms | 103 ms |
| Cancel at group 40 | "Cancelled", no file | | |

The 8,176-row workbook was unpacked in the page: 109 parts, all well-formed XML; 104 sheets ("All members" first, names unique, ≤ 31 chars); header bold/frozen/autofilter; every phone cell is text "+digits"; Admin column: 92 super admin, 275 admin, 7,809 none; your own row in 102 groups with Saved blank.

**Paced query path (Node, mocked stores, real `export-core.js`):** two empty groups → 2 queries 1,067 ms apart; left group excluded; csv quoting of `Bob, "B"`; vCard dedupe; Cancel during the 1 s wait → "Cancelled", no file.

**Panel (mock page, built-in browser, real `settings.js`/`.css`, real clicks):** list with emoji/Hindi/long names (ellipsis) and hints; search filters; Select all on a filtered list selects only those and shows mixed state when cleared; Export disabled with nothing chosen; Export sends `exportGroupsSelected` + three options; controls locked with progress "Group 2 of 2…"; result shown; a group that disappears from the list is dropped from the selection; after reload the selection and format are restored and invalid stored values (number, 80-char string, duplicate) are cleaned; dark theme colours applied.

### Not verified
- The installed extension end to end (the panel rows + real `<a download>` on WhatsApp); live runs used the injected script with the stubbed save.
- A group whose member list is empty during an export on the live page (all lists were loaded); the query itself was checked live once, the pacing on mocks.
- Opening the real files in Excel / importing the vCard (same writers as TASK-018, which were checked in Excel).
- Known cost: writing a 104-sheet workbook blocks the page for ~0.2 s once (`toXlsx` is synchronous).

### Acceptance
- [x] Exports for 1 and several groups in each format open correctly; filters work; admins flagged correctly. (live, in memory; files structurally checked)
- [x] Progress and Cancel work; WhatsApp stays responsive (≤ 0.2 s single block for 8,000+ rows).
- [x] Verified live on the owner's account (read-only). WA_INTERNALS.md, REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.
