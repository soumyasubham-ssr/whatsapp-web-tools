# TASK-016 — Blur everything when idle (F15)

| Field | Value |
|---|---|
| Status | Done — v0.15.0, verified live (script injected into the owner's WhatsApp); real waking click not tried live |
| Feature | F15 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-011 (panel schema), TASK-015 (`blur.js` / `blur.css`) |

## Settings (TASK-011 schema, section **Blur**, after the F14 items)

| Key | Type | Default | Shown as |
|---|---|---|---|
| `blurOnIdle` | bool | false | **Blur when idle** — "Blur the whole window after a period without mouse or keyboard activity." (independent of `privacyBlur`) |
| `idleSeconds` | number 10–600 s, step 5 | 60 | slider "After" (unit s) |
| `idleBlurPx` | number 4–40 px | 16 | slider "Strength" |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) and [TASK-015](TASK-015-privacy-blur.md) (blur is done by `extension/blur.js` setting classes/CSS variables on `<html>` and `extension/blur.css`). Settings: `chrome.storage.local` → `wabSettings`. Reference: Privacy Extension For WhatsApp Web's "Blur WhatsApp on Idle" (`ref/Privacy Extension For WhatsApp Web/scripts/contentScript.js`) — study, don't copy.

## What

After `idleSeconds` without mouse move, click, key press, wheel or touch inside the WhatsApp tab, blur the whole app (`#app`) by `idleBlurPx`. Any activity removes the blur immediately. Also blur when the tab becomes hidden? **No** — only on inactivity while visible (record).

## Implementation requirements

- Add to `blur.js` (same feature family): one activity listener set (passive, capture), a single timer reset on activity (throttled — not a new timer per mousemove event), class `wab-idle` on `<html>`, CSS variable `--wab-idle-blur`.
- The first activity that removes the blur must **not** also act on WhatsApp (e.g. a click while blurred shouldn't open a chat): while `wab-idle` is set, an overlay catches the first pointer down and just clears the blur.
- Timer pauses while the panel is open? No — keep simple; record behaviour.
- Switching off clears the blur at once.

## Edge cases

- Typing a long message without touching the mouse → key presses count as activity.
- Video/voice note playing → still blurs if no input (accepted; record).
- Multiple WhatsApp tabs → each tab tracks its own activity.

## Acceptance criteria

- [ ] With 10 s set, the window blurs after ~10 s idle; any input restores it; the restoring click doesn't click through.
- [ ] Sliders apply live; switching off clears it.
- [ ] No noticeable CPU use while idle or while moving the mouse.
- [ ] Verified live (DOM-only). REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.

## Result (Coder fills in)

**2026-11-18 — Coder. Version 0.15.0.**

### What was built
- Settings (Blur section, after the F14 items): `blurOnIdle` (off) — "Blur when idle"; `idleSeconds` "After" 10–600 s, step 5, default 60; `idleBlurPx` "Strength" 4–40 px, default 16. Independent of the privacy blur switch.
- `blur.js` (idle module):
  - Activity listeners on `window` (passive, capture): `mousemove`, `pointerdown`, `keydown`, `wheel`, `touchstart`. They only store a timestamp. One `setTimeout` fires when the idle time could have passed and re-arms itself for the rest, so moving the mouse creates no timers.
  - When idle, it sets `html.wab-idle` and shows `#wab-idle-shield`: a transparent full-page layer at the top z-index that blurs everything behind it with `backdrop-filter: blur(var(--wab-idle-blur))`. WhatsApp's own elements are never restyled. A `filter` on them would change how their fixed overlays are laid out, and the shield was needed anyway.
  - Waking: a mouse move, wheel or key press clears the blur at once. Keys still reach WhatsApp, so typing works. A pointer press on the shield clears the blur, but the shield stays until that click has finished (`click`, or 350 ms after `pointerup`) and swallows `pointerdown`/`mousedown`/`mouseup`/`click`/`contextmenu`/`dblclick`. So the waking click does not open a chat.
  - A mouse move with no movement, or within 300 ms of blurring, is ignored. Otherwise the shield appearing under a still pointer could wake it straight away.
  - Only while visible: a hidden tab is never blurred, and showing it again counts as activity.
  - Switching off (or changing the time) applies at once; off clears the blur and the shield.
- Recorded behaviour (as agreed in the task):
  - The timer keeps running while our panel is open.
  - A video or voice note playing without input still blurs.
  - Each WhatsApp tab tracks its own activity.
  - Moving the mouse before clicking wakes the page on the move, so that click then works normally.

### Verified
**Mock page** (built-in browser; real `blur.js` and `blur.css`, `chrome.storage` shim, 10 s):
- Key presses every 2 s kept it awake. It blurred 10 s after the last key, not before.
- A zero-movement mouse move didn't wake it.
- A press-and-click on the shield woke it without reaching the button underneath (0 clicks); the next click reached it.
- The strength change applied live.
- 2,000 mouse moves caused **0** `setTimeout` calls.
- Hidden tab: no blur after 11 s. Visible again: no blur straight away, then blur 10 s later.
- A real move woke it. Switching off cleared it and it stayed clear.

**Live, in the owner's WhatsApp in Chrome** (the installed extension was not reloaded, so the idle module from `blur.js` and the shield CSS were injected and removed afterwards; no chat was open):
- After ~10 s without input the whole window was blurred (screenshot) and the shield was the top element over a chat row.
- A still pointer did not wake it; a real mouse move did.
- The waking press-and-click: a **real** click on a chat row was not allowed by the session's safety check (it could open a chat if the shield failed). Instead `pointerdown`/`mousedown`/`pointerup`/`mouseup`/`click` were dispatched at the chat row's position. All five landed on the shield, the blur cleared, and no chat opened.

### Not verified
- A real click while blurred in the installed extension (owner: wait for the blur, then click a chat; it should only un-blur).
- Touch input.
- CPU use measured in DevTools. By design, idle means one pending timer and a mouse move is one timestamp write.

### Acceptance
- [x] With 10 s set, the window blurs after ~10 s idle; any input restores it; the restoring click doesn't click through. (live; click via dispatched events)
- [x] Sliders apply live; switching off clears it. (mock)
- [x] No noticeable CPU use while idle or while moving the mouse. (0 timers per 2,000 moves)
- [x] Verified live (DOM-only). REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.
