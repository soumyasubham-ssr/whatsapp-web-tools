# BUG-001 — Grey vertical line left in the conversation after resizing the chat list

| Field | Value |
|---|---|
| Status | Fixed — verified live by the owner (2026-11-18) |
| Severity | Medium — cosmetic, but visible on every screen after resizing |
| Feature / task | F1, [TASK-001](TASK-001-resizable-chat-list.md) |
| Reported | 2026-11-18 by the owner (screenshots) |
| Found in | v0.2.0 |

## What's broken

After dragging the chat list to a new width, a thin **grey** line runs down the whole height of the screen at the place where the chat list's edge was by default (30% of the window, 408px on a 1361px-wide window). Resizing itself works.

## Reproduction

1. Load the extension (v0.2.0), open WhatsApp Web, log in.
2. Drag the chat list edge to any width other than the default.
3. A grey line stays at the old default edge position.

Expected: no line other than the normal boundary at the new edge.
Actual: extra grey line at the default edge.

## Cause (inspected in the live WhatsApp DOM, 2026-11-18)

The chat list column (the parent of `#side`) has several **absolutely positioned sibling layers**. One of them is a full-width `display: flex` overlay (`pointer-events: none`) that holds WhatsApp's drawer slots, and it repeats the two-column layout:

- child 1: same `flex: 0 0 30%` as the chat list column, starting at the same left edge (left drawers such as Settings open here)
- child 2: `flex: 1 1 auto`, with a `border-left: 1px solid rgba(255,255,255,0.1)`, which is the grey line

The extension sized only the real column, so this mirror layout stayed at 30% and its child 2's left border showed through in the middle of the conversation.

## Fix

`resizer.js` now also finds **mirror columns**: a child of any sibling layer of the column that starts at the column's left edge and has a neighbour directly to its right. The same width is applied to these (and cleared on reset). They're looked up again on every sync because WhatsApp re-creates these layers. As a side effect, left drawers (Settings, New chat, Profile…) now open at the resized width too.

## Verification

- Live DOM inspected through Claude in Chrome: the line element and its mirror parent were identified as above.
- The fix's mirror-finding logic was run in the live WhatsApp page (with v0.2.0 loaded and the column at 260px): it found exactly 1 mirror, sized it to 260px, and the grey line at x=472 disappeared (before/after screenshots compared). Only the normal boundary line at the column edge remains.
- Not yet checked: the actual v0.2.1 extension after reload, and whether left drawers (Settings, Profile, New chat) look right at a custom width.

## Change history

| Date | Change |
|---|---|
| 2026-11-18 | Filed and fixed (Coder). Version bumped to 0.2.1. |
