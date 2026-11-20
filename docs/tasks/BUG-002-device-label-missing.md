# BUG-002 — "Show device of messages" shows no label

| Field | Value |
|---|---|
| Status | Fixed in v0.10.1 — logic verified read-only on the live page; owner to confirm labels after reloading the extension |
| Severity | High — the feature did nothing |
| Feature / task | F7, [TASK-008](TASK-008-show-device.md) |
| Reported | 2026-11-18 by the owner ("not working, it should show from which device the message came") |
| Found in | v0.8.0–v0.10.0 |

## What's broken

With the toggle on, no message in any chat shows a device label.

## Reproduction

1. Load v0.10.0, open WhatsApp Web, open any chat.
2. No phone/computer label appears next to message times.

## Expected vs actual

Expected: a small "Android" / "iPhone" / "Web/Desktop" label before each message's time. Actual: nothing.

## Cause (checked on the live page, WhatsApp 2.3000.1055156383)

- Message rows' `data-id` is now **just the message id** (e.g. `A597…`, `3EB0…`), not `false_<chat>_<id>` as TASK-008 assumed. `parseDataId()` rejected every row, so no label was ever added.
- The id-format guess was also weaker than needed. WhatsApp's message model has `senderWithDevice.device`: `undefined`/`0` = the sender's main phone, `> 0` = a linked device (Web/Desktop).
  - Checked live on 448 stored messages: it matches the id formats (`3EB0…` ids carry device > 0; 32-hex and `3A…` ids carry device 0).
  - The reference extension WAIncognito uses the same rule (device `:0` = phone).

## Fix

- `device.js` moved to the MAIN world (`extension/page/device.js`), so it can read WhatsApp's message models. `device.css` stays as a CSS-only entry.
- It accepts both `data-id` forms and looks each row's message up in `WAWebCollections.Msg` by bare id.
- New rule in `deviceOf()`: device > 0 → Web/Desktop; device 0 → Android / iPhone by id format, else "Phone". It falls back to the id format when there is no device info (e.g. your own messages).
- Verified read-only on the live page against the open chat: 5/5 visible rows found in the store, time element found in each, labels resolved (1 Web/Desktop, 4 Android).

## Not yet confirmed

- How the labels look inside the bubbles. Owner: reload the extension and check light and dark theme.
