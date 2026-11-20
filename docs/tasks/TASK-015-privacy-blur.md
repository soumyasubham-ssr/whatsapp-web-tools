# TASK-015 — Privacy blur (F14)

| Field | Value |
|---|---|
| Status | Done — v0.14.0, verified live (CSS injected into the owner's WhatsApp, dark theme); light theme and the reloaded extension not yet seen |
| Feature | F14 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | TASK-011 (panel schema: switches + sliders). TASK-016 and TASK-017 build on this. |

## Settings (add to the TASK-011 schema, section **Blur**)

| Key | Type | Default | Shown as |
|---|---|---|---|
| `privacyBlur` | bool | false | **Privacy blur** — "Blur chosen content until you point at it." (master switch) |
| `blurMessages` | bool | true | Messages in the open chat (child of `privacyBlur`) |
| `blurMessagesPx` | number 2–20 px, step 1 | 8 | slider under it |
| `blurPreviews` | bool | true | Last-message previews in the chat list |
| `blurPreviewsPx` | number 2–20 | 6 | slider |
| `blurMedia` | bool | true | Photos, videos and stickers |
| `blurMediaPx` | number 2–40 | 14 | slider |
| `blurGallery` | bool | true | Thumbnails strip in the media viewer |
| `blurGalleryPx` | number 2–40 | 10 | slider |
| `blurAvatars` | bool | true | Profile photos |
| `blurAvatarsPx` | number 2–20 | 6 | slider |
| `blurNames` | bool | false | Contact and group names |
| `blurNamesPx` | number 2–20 | 6 | slider |
| `blurInput` | bool | false | Typing box (text made faint) |
| `blurNoDelay` | bool | false | Reveal instantly (no fade-in delay) |
| `blurUnblurOnAppHover` | bool | false | Show everything while the mouse is over WhatsApp |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. Read [PROJECT.md](../PROJECT.md) (page landmarks, Decisions incl. enterprise UI standard) and [AI_WORKFLOW.md](../AI_WORKFLOW.md) → notes (stable selectors only, `wab-` prefix). Settings live in `chrome.storage.local` → `wabSettings`, owned by `settings.js`; an isolated-world script can read them with `chrome.storage.local.get('wabSettings')` + `chrome.storage.onChanged`.

Reference: the Chrome extension **Privacy Extension For WhatsApp Web** in `ref/Privacy Extension For WhatsApp Web/` does this with one CSS file per item (`css/messages.css`, `messagesPreview.css`, `mediaPreview.css`, `mediaGallery.css`, `profilePic.css`, `name.css`, `textInput.css`, `noDelay.css`, `unblurActive.css`) switched on/off by a content script, blur amounts as CSS variables. Study its approach, **don't copy** (PROJECT.md Decisions); note its selectors may be outdated — verify each against the live DOM.

## What

Blur the chosen kinds of content so people looking at the screen can't read them; each blurred item becomes clear while the mouse is over it (fade ~0.2s unless "Reveal instantly"). Pure DOM/CSS — no WhatsApp internals.

## Implementation requirements

- New files `extension/blur.js` + `extension/blur.css` (isolated world, `document_idle`). `blur.js` only sets classes on `<html>` (e.g. `wab-blur-messages`) and CSS variables (`--wab-blur-messages: 8px`) from settings; `blur.css` does the rest with selectors scoped by those classes. No per-element JS work (fast, survives WhatsApp re-renders automatically).
- Selectors from stable hooks only; check each in the live DOM and record them in PROJECT.md landmarks:
  - messages: rows `#main [data-id]` (content inside, not the time/ticks);
  - previews: last-message line in chat-list rows inside `#pane-side`;
  - media: `img`/`video` inside message rows (not avatars);
  - gallery: thumbnail strip of the media viewer overlay;
  - avatars: profile images in `#side`, `#main` header and drawers;
  - names: chat titles in `#pane-side` rows and the `#main` header title, group sender names in rows;
  - typing box: the compose `[contenteditable]` in `#main footer` (lower contrast / opacity, not blur, so typing still works).
- `blurUnblurOnAppHover`: remove all blur while the pointer is inside the WhatsApp window (`#app:hover`).
- Never blur our own panel (TASK-011) or WhatsApp's modals/menus.
- Fail safe: if a selector matches nothing, that item silently does nothing.

## Edge cases

- Hover reveal must not cause layout shift or flicker while scrolling.
- Light/dark theme; high-DPI; very long chats (no performance drop — CSS only).
- Image viewer (full-size) is not blurred, except the gallery strip if chosen.
- Keyboard users: focus within a message reveals it (`:focus-within`).

## Acceptance criteria

- [ ] Each item blurs/unblurs instantly when switched; master switch turns all off/on.
- [ ] Hover reveals the item; "Reveal instantly" removes the delay; "Show everything while the mouse is over WhatsApp" works.
- [ ] Sliders change blur strength live.
- [ ] Our panel, WhatsApp menus and dialogs are never blurred; typing still works with the input option on.
- [ ] Checked live in WhatsApp in light and dark theme (this is DOM-only, so it can be verified live without a second phone).
- [ ] PROJECT.md (files, landmarks), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.

## Result (Coder fills in)

**2026-11-18 — Coder. Version 0.14.0.**

### What was built
- `blur.js` (isolated world, `document_idle`): reads `wabSettings` (`chrome.storage.local` + `onChanged`) and only sets `html.wab-blur-on`, `wab-blur-<item>` (messages, previews, media, gallery, avatars, names, input), `wab-blur-nodelay`, `wab-blur-apphover`, and the strengths `--wab-blur-<item>`. Exposes `window.__wabBlur.apply(settings)` for TASK-016/017.
- `blur.css`: one rule per item, all on WhatsApp's `data-testid` hooks (list in PROJECT.md → landmarks). Each rule only matches while its scope (the message row, chat row, chat header, viewer thumbnail, compose box) is **not** hovered or focused, so pointing anywhere on the row reveals it. Fade 0.2 s after 0.1 s, or none with "Reveal instantly" (via CSS variables, so WhatsApp's own animations are untouched). App hover = `html:hover` turns every rule off.
  - Messages: `.copyable-text` and quoted messages in `msg-container`. Time and ticks (`msg-meta`) stay readable.
  - Previews: first child of `cell-frame-secondary`. The unread counter cell stays clear.
  - Media: `media-url-provider`, stickers, `document-thumb`, other non-emoji images in messages. The full-size viewer image is never touched.
  - Gallery: `media-canvas-img` in the viewer's strip.
  - Avatars: chat list/drawers (`cell-frame-container` first child), chat header, group sender photos (these float outside the rows, so they reveal on their own hover).
  - Names: `cell-frame-title`, chat title and `chat-subtitle` (group members line), group sender names.
  - Typing box: opacity 0.2 + greyscale, not blur. Hover shows it; focus does not (otherwise it would always show while typing). Typing is unaffected.
  - Our panel, our dialog and WhatsApp dialogs/menus are excluded.
- Panel (`settings.js` / `.css`): Blur section with all keys from the table. Each item's Strength slider sits one level under its switch (new third level, `.wab-child-2`). A row is disabled while any ancestor switch is off.
- Manifest: `blur.js` + `blur.css` content script; version 0.14.0.

### Verified live (owner's WhatsApp in Chrome, dark theme, 2026-11-18)
The installed extension was not reloaded, so `blur.css` was injected into the page as a temporary `<style>` and the classes were set by hand; both were removed afterwards. Two chats without unread messages were opened (a 1:1 and a group), and one photo was opened in the viewer. Only element structure was read; no message was sent.
- All rules parsed, and every item matched and blurred: 18/18 messages, 18/18 previews, 4/4 media, 18/18 list avatars, the header avatar, 5/5 group sender photos, 19/19 names, chat title + members line, 5/5 sender names, 59/59 viewer thumbnails. The typing box was at 0.2 opacity.
- Never blurred: `msg-meta` (0/11), unread/pin cells (0/16), the full-size viewer image. Its only blurred layer is WhatsApp's own placeholder, which is blurred without our CSS too.
- Hover: pointing at a photo message revealed its photo, text and sender name; the others stayed blurred. The first version used separate reveal rules, which **lost on specificity live**. They were rewritten to the `:not(:hover)` pattern and re-checked.
- Strength change (15 px) applied live; an item switched off → 0 blurred; app hover → nothing blurred; master off → nothing blurred and the input back to full opacity.
- Screenshots: chat list, open chat and viewer strip blurred as intended.

### Mock-tested (built-in browser, real `settings.js` + `blur.js`, `chrome.storage` shim)
- Blur section rows and nesting; all children disabled while the master is off; a slider disabled when its own switch is off. Switching via the panel sets/removes the `<html>` classes, and moving a slider updates `--wab-blur-media` (14 → 30 px).

### Not verified
- Light theme (blur is a filter, so it shouldn't depend on the theme, but it wasn't looked at).
- The installed extension after reload.
- Stickers, videos, documents and quoted messages: none were on screen. The selectors are in place and do nothing if absent.
- WhatsApp menus opened while blur is on.

### Acceptance
- [x] Each item blurs/unblurs instantly when switched; master switch turns all off/on. (live, by class)
- [x] Hover reveals the item; "Reveal instantly" removes the delay; "Show everything while the mouse is over WhatsApp" works. (live)
- [x] Sliders change blur strength live. (live variable + mock panel)
- [x] Our panel, WhatsApp menus and dialogs are never blurred; typing still works with the input option on. (by selector scope; menus not opened live)
- [ ] Checked live in WhatsApp in light and dark theme — dark only.
- [x] PROJECT.md (files, landmarks), REQUIREMENTS.md, CHANGELOG updated; manifest minor bump.
