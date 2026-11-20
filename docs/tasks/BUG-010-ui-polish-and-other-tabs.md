# BUG-010 — UI fixes: List chips, header spacing, panel overview, sub-option indent, Calls/Channels layout, tools button on other tabs

| Field | Value |
|---|---|
| Status | Fixed, v0.24.1 — checked live by injection; owner reported the installed-extension check done (chat, 2026-11-20) |
| Features | F24 ([TASK-025](TASK-025-forward-list-chips.md)), F22 ([TASK-023](TASK-023-group-badge-archived-button.md)), F10/F20 settings panel ([TASK-011](TASK-011-settings-panel.md), [TASK-022](TASK-022-settings-tabs.md)) |
| Severity | Items 5–6 High: they break WhatsApp's Calls/Channels view and the panel can't be opened. Items 1–4 Low (cosmetic). |
| Reported | 2026-11-19 by the owner (screenshots in the Coder chat) |
| Created / fixed | 2026-11-19 (Coder) |

## Reports and fixes

| # | Owner's report | Cause | Fix |
|---|---|---|---|
| 1 | List chips in the forward dialog scroll sideways; "doesn't look good". Wanted: a 2nd/3rd/4th row so all lists show. | `.wab-flc-row` was `overflow-x: auto`. | `flex-wrap: wrap`, no sideways scroll (`forward.css`). |
| 2 | Chat list header: ⋮ menu, Archived and New chat are not evenly spaced. | Our Archived wrapper is a copy of the Menu wrapper, which has WhatsApp's 8px left margin. That came on top of the group's 8px gap: Menu → Archived 16px, Archived → New chat 8px (measured live). | `#wab-arch-item { margin-left: 0 }` (`chatlist.css`). Live: 8px / 8px. |
| 3 | Remove the "14 of 31 features active" bar. | — | Count and meter removed. The strip now only shows the "N features are not available in this WhatsApp version" warning, and is hidden otherwise (`settings.js` `buildOverview`, `settings.css`). |
| 4 | Settings text doesn't line up: sub-options start further right. | Sub-options (`.wab-child`) had 40px / 64px left padding. | Owner chose option **(a)**: same left edge for every row. Sub-options get a thin accent bar on the card's left edge and a 14px title (`settings.css`). Export action options keep the bar at the card edge too. |
| 5 | Switching from Chats to **Calls** (also Channels) shows UI glitches: a strip of the chat list peeks out to the right of the Calls list. | F22 looked up `header button[aria-label="Menu"]` across the whole page. On Calls, the Calls header's own Menu button comes first, so the "group holding Menu and New chat" became WhatsApp's main layout row. Our 40px button was inserted there and pushed the chat list column right, out from behind the Calls view (column left 64 → 112 px, live). | The Menu button is now looked up only inside New chat's own `header`, and the group search stops at that header (`page/chatlist.js`). Live: with the button out of the row, the column is back at 64 px, fully under the Calls view. |
| 6 | On Status, Channels, Communities and Settings ("You"), clicking the WhatsApp Web Tools rail button does nothing. | The panel mounts inside the chat list column, which those tabs cover with their own view (z-index 300). The panel opened, but invisibly behind it. On Calls it landed in the Calls view's own `#side`. | The rail button now first switches to Chats (the first rail button, `button[data-navbar-item]`), waits until it is selected and the column is there (≤ 3 s), then opens the panel (`settings.js` `openFromRail`). Live: Status, Channels, Communities, Calls and You → panel opens on top. |

## Verified

Live in the owner's WhatsApp (installed v0.24.0 plus the fixed logic or styles injected; nothing sent):
- Header gaps 8 / 8 px.
- The fixed Menu lookup on Calls picks the chat header's Menu (the old lookup didn't); the group stays inside the header (96px wide).
- Removing the stray button puts the column back at 64 px.
- Panel visible on top after switching from Status, Channels, Communities, Calls and You.
- Rows aligned with the accent bar.
- No count bar.
- Chips wrap onto two rows.

Syntax-checked: `settings.js`, `page/chatlist.js`.

**Not verified with the reloaded extension:** all of the above as one package. The owner should reload the extension (v0.24.1) and check Calls/Channels, the tools button from every tab, and the light theme.
