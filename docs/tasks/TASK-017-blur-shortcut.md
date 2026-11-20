# TASK-017 — Keyboard shortcut for privacy blur (F16)

| Field | Value |
|---|---|
| Status | Done — v0.16.0, verified live (clash check + toggle with the injected listener); typing case mock-tested |
| Feature | F16 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-011 (panel), TASK-015 (`privacyBlur` setting, `blur.js`) |

## Settings (TASK-011 schema, section **Blur**)

| Key | Type | Default | Shown as |
|---|---|---|---|
| `blurShortcut` | bool | true | **Keyboard shortcut** — "Press Alt+X to turn privacy blur on or off." |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) and [TASK-015](TASK-015-privacy-blur.md). Settings: `chrome.storage.local` → `wabSettings`, written only by `settings.js`. The owner wants nothing outside WhatsApp's page (no extension icon / popup). Reference: Privacy Extension uses a manifest `commands` entry (Alt+X) — we use an in-page key listener instead, so it needs no extra manifest entry and only acts inside WhatsApp (record this choice).

## What

While WhatsApp is focused and `blurShortcut` is on, **Alt+X** flips `privacyBlur`. A short toast confirms ("Privacy blur on" / "off") for ~1.5 s, bottom centre, WhatsApp-styled, `aria-live="polite"`.

## Implementation requirements

- Key listener in `blur.js` (capture phase on `window`): `e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyX'` (use `code`, so it works on any keyboard layout); `preventDefault()` only when handled.
- Writing the new value must go through the single owner of `wabSettings`: send a message to `settings.js` (e.g. `{source:'wab', dir:'to-ext', type:'set-setting', key:'privacyBlur', value}` — add this message type to the bridge contract in `settings.js` and document it in PROJECT.md), which saves and broadcasts as usual. The panel switch updates too.
- Check Alt+X doesn't clash with a WhatsApp Web shortcut (record what you found).

## Acceptance criteria

- [ ] Alt+X toggles blur in a chat, in the chat list, and while typing in the compose box (the "x" is not typed).
- [ ] Toast appears; panel switch reflects the change; value persists after reload.
- [ ] Shortcut off → Alt+X does nothing.
- [ ] Verified live. PROJECT.md (bridge `set-setting`), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.

## Result (Coder fills in)

**2026-11-18 — Coder. Version 0.16.0.**

### What was built
- Setting `blurShortcut` (bool, default on), "Keyboard shortcut — Press Alt+X to turn privacy blur on or off.", in the Blur section. It is top-level, not under "Privacy blur", so it still works while blur is off (that is when you need it to turn blur on).
- `blur.js`:
  - A `keydown` listener on `window`, capture phase. It handles only `e.code === 'KeyX'` with Alt and without Ctrl/Meta/Shift (`code` = physical key, so it works on any layout), and only while `blurShortcut` is on.
  - When handled: `preventDefault()` (the "x" is not typed) and `stopPropagation()` (WhatsApp doesn't see it). Auto-repeat is swallowed but doesn't toggle again.
  - It posts `{ source:'wab', dir:'to-ext', type:'set-setting', key:'privacyBlur', value }`. A quick second press before the change comes back toggles from the value it asked for.
  - It shows `#wab-toast` ("Privacy blur on" / "off"): bottom centre, `role="status"`, `aria-live="polite"`, about 1.5 s. It uses WhatsApp's dark/light colours (inverted in dark theme) and no animation with reduced motion.
- `settings.js`: new bridge message `set-setting`. It is accepted only for keys in `SETTABLE` (now `privacyBlur`) and only when the value passes the same `merge()` validation as stored settings. It then goes through `setValue()`, so it is saved, broadcast and the panel switch updates. Any script on the page can post messages, so other keys and invalid values are ignored. Documented in PROJECT.md.
- Choice recorded (PROJECT.md Decisions): an in-page listener instead of a manifest `commands` entry. It needs no manifest change and only acts inside WhatsApp; it does not work while another tab or window is focused.

### Clash check (live, read-only)
- All 30 JavaScript files WhatsApp Web had loaded (31.8 MB) were searched for `"KeyX"`, `keyCode === 88`, and `altKey` within 80 characters of `"x"`. No matches.
- A real Alt+X in the chat list (with our listener not injected) reached `window` unhandled (`defaultPrevented: false`), and nothing changed: no dialog/menu, same focus, 0 DOM nodes added, no chat opened.
- WhatsApp's own shortcuts use Ctrl+Alt+… combinations, so Alt+X alone is free.

### Verified
- **Live** (owner's WhatsApp, chat list, our listener + toast injected with a stub standing in for `settings.js`): two real Alt+X presses sent `privacyBlur=true` then `privacyBlur=false`; the toast text followed; nothing else happened in WhatsApp. Everything injected was removed.
- **Mock** (built-in browser, real `settings.js` + `blur.js` + `blur.css`, `chrome.storage` shim, real key presses):
  - With focus in a `contenteditable`, typing "ab", Alt+X, "c" gives "abc": no "x" typed, and blur toggled.
  - The stored `privacyBlur` and the panel switch follow. Shift+Alt+X is ignored.
  - Shortcut switched off → Alt+X neither toggles nor swallows the key.
  - `set-setting` for `hideOnline`, or with value `'yes'`, is rejected with no save.
  - The toast renders correctly in dark theme (screenshot).

### Not verified
- Alt+X typed inside WhatsApp's real compose box. Not tried live, to avoid putting a stray "x" in the owner's draft if it failed. It was covered on the mock with a real key press in a `contenteditable`. WhatsApp's Lexical editor handles keys on its own element, after our window-capture listener.
- Persistence after a page reload in the installed extension (`settings.js` saves to `chrome.storage.local` as for every panel change; mock storage confirmed the save).

### Acceptance
- [x] Alt+X toggles blur in a chat, in the chat list, and while typing in the compose box (the "x" is not typed). (chat list live; typing on mock)
- [x] Toast appears; panel switch reflects the change; value persists after reload. (mock; reload not tried)
- [x] Shortcut off → Alt+X does nothing. (mock)
- [x] Verified live. PROJECT.md (bridge `set-setting`), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.
