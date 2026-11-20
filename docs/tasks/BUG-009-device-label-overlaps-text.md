# BUG-009 — Device label covers the text of short messages (F7)

| Field | Value |
|---|---|
| Status | Fixed, v0.21.1 (verified live on short text messages) |
| Feature | F7 Show device of messages ([TASK-008](TASK-008-show-device.md), [BUG-002](BUG-002-device-label-missing.md)) |
| Severity | Medium — cosmetic, but makes short messages hard to read on every chat with F7 on (default on) |
| Reported | 2026-11-19 by the owner (screenshot in the Advisor chat) |
| Created | 2026-11-19 (Tasker) |
| Assigned role | QA or Coder |

## Context (read this first — assume no other knowledge)

Chrome extension (MV3, plain JS/CSS, no build step) for https://web.whatsapp.com; loadable files in `extension/`. F7 adds a small label (phone/computer icon + "Android" / "iPhone" / "Phone" / "Web/Desktop") next to each message's time. Code: `extension/page/device.js` (MAIN world) — `labelFor()` builds `<span class="wab-device">`, `render()` inserts it **right before the time span** inside the message's meta block (`time.parentElement.insertBefore(...)`, around `device.js:144`). Styles: `extension/device.css`. Use only stable hooks (`data-testid`, `data-id`, `role`), never WhatsApp's generated classes — see PROJECT.md landmarks (`msg-meta` holds time and ticks, outside `.copyable-text`).

## What's broken

On short messages the device label is drawn **on top of the message text**. Owner's screenshot: two incoming messages "Hi" — the phone icon sits over/next to the "i" and "Android 3:43 pm" overlaps the bubble's text area.

## Reproduction

1. F7 "Show device of messages" on.
2. From an Android phone, send a very short message ("Hi") to the account open in WhatsApp Web.
3. Look at the bubble in WhatsApp Web.

**Expected:** the bubble is wide enough for text + label + time; nothing overlaps (like WhatsApp lays out text + time on its own).
**Actual:** the label overlaps the text. Long or multi-line messages usually look fine — that is why it happens "in some cases".

## Likely cause (from code reading, verify live)

WhatsApp positions the time/ticks block over the bottom-right of the bubble and reserves room for it with an **invisible spacer at the end of the message text**, sized for the time and ticks only. Our label makes the time block ~60px wider, but the spacer stays the same, so the bubble doesn't grow and the label slides over the text. On long messages the last line has spare room, so it doesn't show.

## Fix direction (decide after inspecting live)

- Preferred: when inserting the label, also widen WhatsApp's reserved space in the same message by the label's width (e.g. add an inline spacer of our own, `wab-device-spacer`, matching the label width, at the end of the text — or widen WhatsApp's spacer via a stable hook). Keep the full "Android" label.
- Fallback if the spacer can't be found reliably: show the label on its own line under the text, or icon-only with the full text in the tooltip — confirm with the owner before changing the look.
- Must also hold for: captions on photos/videos, quoted replies, edited messages ("Edited" label), messages with reactions, emoji-only messages, group messages with sender name, and our own red restored-deleted blocks (F6).
- Removing the label (switch off) must also remove any spacer we added.

## Acceptance criteria

- [ ] "Hi", "Ok", single emoji, and a 1-line message just short of wrapping: no overlap, in light and dark theme.
- [ ] Long and multi-line messages look unchanged.
- [ ] Captions, replies, edited, group messages checked.
- [ ] Switch F7 off → bubbles return to WhatsApp's normal layout.
- [ ] No console errors. REQUIREMENTS.md (F7 status), CHANGELOG updated; manifest patch bump. Result says what was verified live.

## Result (fills in when fixed)

**2026-11-19, Coder — v0.21.1.** Cause confirmed live: a text bubble ends with WhatsApp's own room for the time, an `aria-hidden="true"` inline-flex `span` after `[data-testid="selectable-text"]` holding zero-height copies of the meta items (e.g. a 40px "3:44 pm"). The visible `[data-testid="msg-meta"]` block is laid over that room. Our label widened only the visible block.

Fix (`page/device.js`, `device.css`): `reserveSpace()` puts an invisible copy of the label (`.wab-device.wab-device-ghost`: `visibility:hidden; height:0`, `aria-hidden`) into that spacer right before the time copy, so the room grows by exactly the label's width. If WhatsApp re-renders the spacer, the next pass adds the copy again. Switching F7 off removes labels and copies together (both have class `wab-device`). Media, documents and voice messages have no spacer and are left as before.

**Verified live** (owner's chat, dark theme, fix injected into the page; installed extension not reloaded): 12 labelled messages; before, 8 labels overlapped their text ("Hi", "hi", a number, …); after, the short ones sit beside the text ("Hi 📱 Android 3:43 pm"). The one remaining hit in the automatic check was an 18-line message, where the text's bounding box covers the whole bubble; its last line has the extra room. Nothing sent or marked read.

**Not checked live:** light theme, captions on photos/videos, quoted replies, edited messages, group messages with sender name, F6 restored-deleted blocks.
