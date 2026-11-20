# TASK-003 — Spike: reliable access to WhatsApp Web's internals

| Field | Value |
|---|---|
| Status | Done — verified in live WhatsApp 2026-11-18 (onNewMessage firing not yet observed) |
| Feature | Groundwork for F3–F8 in [REQUIREMENTS.md](../REQUIREMENTS.md) |
| Created | 2026-11-18 (Tasker) |
| Assigned role | Coder |
| Depends on | Nothing (can run in parallel with TASK-002). TASK-004…009 depend on this. |
| Type | Research + small shared library. Not a user-facing feature. |

## Context (read this first — assume no other knowledge)

Chrome extension (Manifest V3, plain JS, no build step) for https://web.whatsapp.com; loadable files live in `extension/`. Read [PROJECT.md](../PROJECT.md) → "Two kinds of scripts", Decisions and Risks.

Features F3–F8 must change what WhatsApp Web **sends** (read receipts, "online" presence, "typing…" state) and how it **handles incoming events** (messages deleted for everyone, message metadata). That can only be done from inside WhatsApp's own JavaScript (MAIN world). WhatsApp's internals are undocumented, minified and change with every release, and its network traffic is end-to-end/Noise encrypted binary over a WebSocket — so blocking at the raw WebSocket level is not practical without deeper work.

## What

1. Find a **reliable way to reach WhatsApp's internal modules** from a MAIN-world script, and the **specific functions/objects** each feature needs.
2. Build a small shared access layer `extension/page/wa.js` that later tasks use.
3. Write down everything in a new doc `docs/WA_INTERNALS.md`.

## Why

Six features need the same kind of access. Doing the research once, in one place, with a fail-open design, keeps each feature task small and makes it easy to repair after a WhatsApp update (only `wa.js` and `WA_INTERNALS.md` change).

## Research questions (answer each in WA_INTERNALS.md)

1. **Module access:** how can page code get WhatsApp's modules today? Known approaches in the open-source community (check which still work on the current WhatsApp Web version, note the version from the page):
   - Meta's module system: a global `require`/`__d` (e.g. `window.require('WAWeb…')`), modules named like `WAWeb…`.
   - Older webpack chunk access (`webpackChunkwhatsapp_web_client.push(...)`).
   - How open-source projects such as WPPConnect **wa-js** do it (read their public source for current techniques; don't copy large code — summarise, and respect licences).
   Record: the exact way, when it becomes available after page load (timing!), and how to detect it failed.
2. For each feature, the hook point (module name + function, or object + method) and what to intercept:
   - **F3 read receipts:** the function that sends "read" receipts when a chat is opened, and the ones for "played" (voice notes) and status "viewed". Also how to send them later on demand (for the "Mark as read" button and F8). Delivery receipts must not be affected.
   - **F4 presence:** the function(s) that send presence `available` / `unavailable` (focus/blur, periodic).
   - **F5 typing:** the function(s) that send chat state `composing` / `recording` / `paused`.
   - **F6 deleted messages:** where an incoming "revoke" (delete for everyone) is applied to a message, and how to keep / recover the original body and media.
   - **F7 device:** where the sender's device can be read for a message. Known heuristic to verify: message **id format** reveals the sending client (e.g. ids starting `3EB0` = WhatsApp Web/Desktop; 32 hex chars = Android; ~20 chars starting `3A` = iPhone). Also check whether the message key / `author` JID includes a device number (`user:device@…`, device 0 = phone).
   - **Chat/message events:** how to get notified of new messages and of the currently open chat (needed by F3 button, F6, F7, F8).
3. **Timing:** can hooks be installed before WhatsApp first uses these functions (we load at `document_start`)? If modules load lazily, how to wait for them (poll with timeout, or hook the module loader)?
4. **Safety:** does replacing these functions break anything else (e.g. functions also used for delivery receipts)? How to call the original.

## Deliverables

- `docs/WA_INTERNALS.md`: WhatsApp Web version tested (from the page, e.g. `window.Debug?.VERSION` or the `?v=` in a script URL — record how you found it), date, method of access, and a table per feature: hook point, signature/arguments as observed, what to block/allow, how to call later, confidence (verified live / inferred), notes. Plus "How to re-check after a WhatsApp update" steps.
- `extension/page/wa.js` (MAIN world, `document_start`, after `page/bridge.js` in the manifest), exposing on `window.__wab.wa`:
  - `ready` — a Promise that resolves when modules are reachable, or rejects after a timeout (e.g. 60s after the chat list appears).
  - `get(name)` — returns a module or `null` (never throws).
  - `hook(object, methodName, wrapper)` — replaces a method with `wrapper(original, ...args)`, keeps the original, can be undone, never double-wraps, and **fails open**: any exception inside the wrapper → call the original and log once with a `[wab]` prefix.
  - `onNewMessage(cb)`, `getActiveChat()` (if found feasible; otherwise document why not).
- Add `page/wa.js` to `manifest.json` in the MAIN-world entry. If TASK-002 isn't done yet, create the MAIN-world entry yourself (with `page/bridge.js` stub only if needed — coordinate via the TASK-002 contract).
- A **verification page or console snippet** listed in WA_INTERNALS.md that shows, for each hook point, "found / not found" on the current WhatsApp version.

## Constraints

- Read-only exploration of the owner's live WhatsApp: don't send messages, don't change chats, don't read message contents beyond what's needed to confirm a hook (prefer the owner's own test chat). The owner must be logged in; ask them to open a test chat with a second phone/contact for F3–F6 checks.
- No external libraries bundled; no network requests to anything but WhatsApp.
- Everything must fail open: if anything isn't found, WhatsApp keeps working untouched.

## Acceptance criteria

- [ ] `docs/WA_INTERNALS.md` answers every research question above, marking each answer verified-live or inferred.
- [ ] `page/wa.js` loads with no console errors on the login screen and after login; `await window.__wab.wa.ready` resolves on the current WhatsApp version.
- [ ] The verification snippet reports found/not-found per feature hook point.
- [ ] If a hook point for some feature can't be found, its task (TASK-004…009) is updated with a note, and the owner is told which features are at risk.
- [ ] PROJECT.md (files, decisions) and CHANGELOG updated.

## Result (Coder fills in)

**2026-11-18 — Coder.** Version 0.3.1. Full findings: **[docs/WA_INTERNALS.md](../WA_INTERNALS.md)**.

**Built:** [`extension/page/wa.js`](../../extension/page/wa.js) (MAIN world, `document_start`, loaded after `page/bridge.js`), exposing `window.__wab.wa` = `{ ready, get, hook, check, getActiveChat, onNewMessage, HOOK_POINTS, version }`. All WhatsApp names live in `HOOK_POINTS` at the top of the file.

**Key findings:**
- WhatsApp 2.3000.x uses Meta's global module system: `require(name)` plus `require('__debug').modulesMap`. Exported functions are writable, and WhatsApp looks them up at call time, so replacing an export reaches every caller. **Verified live**: WhatsApp called our replaced presence functions on focus/blur.
- Every receipt goes through **`WAWebSendReceiptJobCommon.sendAggregateReceipts({ type, to, threadId, groupedReceipt, isStatusReceipt, … })`**. F3 can hold back `read`/`played` there and let `delivery` and `*-self` through.
- Presence: `WAWebPresenceChatAction.sendPresenceAvailable/Unavailable` (verified live). Typing: `WAWebChatStateBridge.sendChatStateComposing/Recording/Paused`.
- Deleted messages: cache new incoming messages and react when one turns `type: 'revoked'`, rather than blocking WhatsApp's revoke handling.
- Device: message id format (22 chars `3EB0…` = Web, 20 chars `3A…` = iPhone, 32 chars = Android). The group author id has no device number.
- WhatsApp shipped two builds on the same day during testing, so runtime checks and fail-open behaviour are essential.

**Verified live** by running `wa.js` in the owner's logged-in WhatsApp page (Claude in Chrome; read-only; the tab was closed afterwards):

| Check | Result |
|---|---|
| `await __wab.wa.ready` | resolved immediately on a loaded page |
| `wa.check()`: all 13 hook points | all `true` |
| `wa.hook()` replaces, `unhook()` restores | Pass |
| A wrapper that throws → WhatsApp's original still runs and its value is returned | Pass |
| `wa.get('WAWebDoesNotExist')` | `null`, no error |
| `wa.getActiveChat()` with no chat open | `null` |
| `wa.onNewMessage` | registered; no message arrived during the 2-minute test, so firing **not observed** |

**At risk / not yet verified** (left for the feature tasks, all noted in WA_INTERNALS.md):
- The exact `sendAggregateReceipts` argument shape was read from WhatsApp's code. No real read receipt passed through during testing (no chat was opened, on purpose). TASK-004 must confirm it.
- Whether a held read receipt is retried by WhatsApp on its own (TASK-004).
- The event and fields when a message is revoked (TASK-007).
- The device id mapping, with the owner's own devices (TASK-008).
- No feature task is blocked: every hook point was found.
