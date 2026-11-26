# WhatsApp Web internals — how the extension reaches them

**Last checked:** 2026-11-18 (Coder, [TASK-003](tasks/TASK-003-wa-internals-spike.md); send paths re-checked in [TASK-012](tasks/TASK-012-waincognito-review.md))
**WhatsApp Web version tested:** `2.3000.1055143240` and `2.3000.1055156383` (WhatsApp updated between two page loads on the same day). Found with `window.Debug.VERSION`.
**Where:** the owner's logged-in WhatsApp Web in Chrome, inspected through Claude in Chrome. Read-only: no messages were sent and no chats were opened. The probes only counted calls and recorded receipt types (never message content), and were removed afterwards.

Confidence labels: **verified live** = observed working in the live page; **inferred** = read from WhatsApp's code or the module list, not yet seen in action.

---

## 1. Module access

| Question | Answer | Confidence |
|---|---|---|
| How do we get WhatsApp's modules? | Meta's module system is global: `window.require(name)` returns a module's exports; `window.__d` defines modules. `require('__debug').modulesMap` lists all defined modules (~14,600, ~9,900 named `WAWeb…`). | verified live |
| Old webpack chunk approach? | Gone — no `webpackChunk…` global exists. | verified live |
| Can a module's function be replaced? | Yes. Exports objects aren't frozen; functions are plain writable, configurable properties. | verified live |
| Does replacing an export reach all callers? | Yes. WhatsApp's compiled code looks modules up at call time, e.g. `o("WAWebSendReadReceiptJob").markChatRead(t,n,a)` (seen in WhatsApp's own script). Confirmed live: with `sendPresenceAvailable`/`sendPresenceUnavailable` replaced by counters, WhatsApp called the replacements when the tab lost and regained focus. | verified live |
| Can we read a module's source at runtime? | Not from memory: `modulesMap[name].factory` is set to `null` once the module has run. You can `fetch()` WhatsApp's own script files (same origin, `static.whatsapp.net`) and search for `__d("ModuleName"`. Only scripts already loaded are found; some modules live in lazily loaded bundles. | verified live |
| When is it available? | `window.require` exists early, but the stores (`WAWebCollections.Msg/Chat`) and most `WAWeb…` modules are only usable after login, once `#side` (chat list) is shown. `page/wa.js` waits for that. | verified live |
| How do we detect failure? | `require` missing, `modulesMap[name]` missing, or the expected property missing → `wa.get()` returns `null`, `wa.hook()` returns `null`; the feature must then call `__wab.reportStatus(key, false, reason)`. | verified live |
| Calling a module that isn't defined | `require()` throws, which is why `wa.get()` checks `modulesMap` first. | verified live |

Open-source reference: WPPConnect **wa-js** uses the same idea (module lookup plus replacing exported functions). We didn't copy code from it.

## 2. Hook points per feature

All names are in `HOOK_POINTS` at the top of [`extension/page/wa.js`](../extension/page/wa.js). `wa.check()` reports found/not found for each one.

### F3: read receipts (TASK-004), and F8 (TASK-009)

| Hook point | What it is | Confidence |
|---|---|---|
| `WAWebSendReceiptJobCommon.sendAggregateReceipts(e)` | **The single function every receipt goes through** (delivery, read, played, status…). `e` is one object: `{ type, to, threadId, groupedReceipt /*Map: sender/participant → msgIds[]*/, isStatusReceipt, receiptClass, recipient, maxStsByAuthor, t, sendsGroupAgentDeliveryReceipt }`. Returns a Promise. | signature: inferred from WhatsApp's code; function exists: verified live |
| `WAWebSendReceiptJobCommon.RECEIPT_TYPE` | `{ INACTIVE:'inactive', SENDER:'sender', DELIVERY:'delivery', READ:'read', READ_SELF:'read-self', PLAYED:'played', PLAYED_SELF:'played-self', HISTORY_SYNC_COMPLETION:'hist_sync', SERVER_ERROR:'server-error', PEER_MSG:'peer_msg' }` | verified live |
| `WAWebSendReadReceiptJob.markChatRead(chat, …3 args)`, `.markStatusRead(…3)`, `.markEditedMsgsRead(…3)`, `.sendAddOnReadReceipts(1)` | Higher-level "mark read" jobs that end up in `sendAggregateReceipts`. | inferred |
| `WAWebMarkPlayedMsgAction.markPlayed(msg)` | Voice note / view-once "played". **Does not use `sendAggregateReceipts`:** it calls `WAWebSendPlayedReceiptJob(msg, chatId)` (the module exports the function itself, so it can't be hooked), which builds `<receipt type=played>` directly and marks the message played locally. F3 hooks `markPlayed` (BUG-004). | verified live (code) |
| Callers of `sendAggregateReceipts` (TASK-012) | `WAWebSendReadReceiptJob`, `WAWebOnlineDanglingReceipts`, `WAWebClearDanglingReceipts`, `WAWebCoexV2SendReceipt`, `WAWebSendOfflineDeliveryReceiptJob`, history-sync handlers. Other receipt builders (`WAWebSendDeliveryReceiptJob`, `WAWebSendRetryReceiptJob`, server-error, VoIP) don't send read/played. | verified live (code) |
| `WAWebChatSeenBridge.markConversationSeen(2)` / `WAWebChatSendConversationSeen.sendConversationSeen(1)` | Conversation "seen" sync. Probably syncs your own devices, not the sender's blue ticks. Leave it alone unless testing shows otherwise. | inferred |

**Recommended F3 approach:** hook `sendAggregateReceipts`. While `blockReadReceipts` is on and `e.type` is `'read'` or `'played'` (status views arrive as `'read'` with `isStatusReceipt: true`), don't call the original. Store `e` in a per-chat queue keyed by `e.threadId` / `e.to`, and return `Promise.resolve()`. **Let everything else through:** `delivery`, `read-self` / `played-self` (they sync your own phone), `sender`, `inactive`, `server-error`, `hist_sync`, `peer_msg`. To "Mark as read" later, call the original `sendAggregateReceipts(e)` with the stored objects (`hook()` hands the wrapper the original as `orig`).
**Built in TASK-004** (`page/read-receipts.js`) exactly this way; queue key is the serialized `e.to`, status views go under `status@broadcast`. Mock-tested only.
*Not verified yet:* that holding a read receipt doesn't make WhatsApp retry it on its own, and what happens to the unread badge. TASK-004 must test both with a second phone.

### F4: hide "online" (TASK-005)

| Hook point | What it is | Confidence |
|---|---|---|
| `WAWebPresenceChatAction.sendPresenceAvailable()` | Announces "online". WhatsApp calls it when the tab gains focus. | **verified live** (hooked; WhatsApp called it on focus) |
| `WAWebPresenceChatAction.sendPresenceUnavailable()` | Announces "offline". Called when the tab loses focus. Use it once when the toggle is switched on. | **verified live** |
| Also in that module: `markComposing(2)`, `markPaused(1)`, `markRecording(1)`, `presenceOnlineChanged(1)`, `clearPresence(1)` | Higher-level typing/presence actions. | inferred |
| Used by `page/presence.js` (TASK-005) | Blocks `sendPresenceAvailable` while on; calls `sendPresenceUnavailable` once on switch-on. | mock-tested |
| `WASendPresenceStatusProtocol.sendPresenceStatusProtocol({ status, name })` | **The single sender of our own presence** (→ `WASmaxPresenceAvailabilityRPC`). Callers: `WAWebContactPresenceBridge.setPresenceAvailable/Unavailable` (used by `sendPresenceAvailable/Unavailable`) and `WAWebPushNameSync`, which sends `{ name }` with **no status** (= available) during app-state sync. F4 hooks it (BUG-005). | verified live (code) |
| Other presence modules: `WAWebPresenceBridgeApi`, `WAWebSendPresenceSubscriptionJob`, `WAWebPresenceService` | Subscribing to *other people's* presence. Don't block these. | inferred |

### F5: hide "typing…" (TASK-006)

| Hook point | What it is | Confidence |
|---|---|---|
| `WAWebChatStateBridge.sendChatStateComposing(chat, …)` | Sends "typing…". | inferred (exists: verified live) |
| `WAWebChatStateBridge.sendChatStateRecording(chat)` | Sends "recording audio…". | inferred (exists: verified live) |
| `WAWebChatStateBridge.sendChatStatePaused(chat)` | Clears it. Always allow. | inferred (exists: verified live) |

Built in TASK-006 (`page/typing.js`) this way; mock-tested only.

Hook the bridge functions, not `markComposing`: the bridge is the lower level, so every path goes through it. **TASK-012 (verified live, code):** `WASendChatStateProtocol` (the stanza builder; recording = composing with audio) is used only by `WAWebChatStateBridge`.

### F6: restore deleted messages (TASK-007)

| Hook point | What it is | Confidence |
|---|---|---|
| `WAWebCollections.Msg` | The message store (Backbone-style collection): `.on(event, cb)`, `.get(id)`, `.getModelsArray()`. Message models have `id {id, fromMe, remote, _serialized}`, `type`, `body`, `caption`, `author`, `t`, `isNewMsg`, `revokeTimestamp`, `subtype`, … | verified live |
| `WAWebDBProcessRevokeMsgs.processRevokeMsgs(1)` | Applies incoming "delete for everyone" to the local database. | inferred |
| Revoke in the Msg store (BUG-006) | On "delete for everyone" the **same model** fires `change:id` (id becomes the revoke notice's id), then `change:isOverwrittenByRevoke`, `change:type` → `revoked` (subtype `sender`). The original id stays in `msg.protocolMessageKey.id`; the chat row's `data-id` shows the new id. | verified live |
| `WAWebRevokeMsgAction.sendRevoke/revoke` | **Your own** deletes. Don't touch. | inferred |
| `WAWebDownloadManager.downloadManager.downloadAndMaybeDecrypt({ directPath, encFilehash, filehash, mediaKey, mediaKeyTimestamp, type, mimetype, signal, downloadQpl })` | WhatsApp's media downloader: fetches from the CDN and decrypts; resolves with the decrypted bytes (ArrayBuffer). F12 (TASK-013) and F19 call it — no hook. `mimetype` and `downloadQpl` (a logger object; a no-op Proxy works) are **required** — the WAIncognito call shape without them fails ([BUG-008](tasks/BUG-008-deleted-media-download-fails.md)). `HOOK_POINTS.mediaDownload`. Details under F19. | verified live 2026-11-19 (image, video, document) |
| Media fields on message models | `directPath`, `mediaKey` (base64), `encFilehash`, `filehash`, `mimetype`, `size`, `filename` (documents), `duration`, `isGif`. F12 copies them while the message is normal; the revoke may clear them. | inferred |

**Recommended F6 approach (no blocking needed):** keep a small in-memory cache of new incoming messages (`id → body/caption/type/author/t`) from `wa.onNewMessage`. Then watch the Msg store for a message changing to `type === 'revoked'` (subtype `sender_revoke` or `admin_revoke`, not `fromMe`). When that happens, mark the bubble in the DOM and show the cached text. Optionally hook `processRevokeMsgs` to grab the original before it's cleared. Built in TASK-007 (`page/deleted.js`) this way: listens to `Msg` `add`, `change:type`, `change:body`, `change:caption`; marks rows by `[data-id]`. Mock-tested only.
*Not verified:* the exact change event and the revoked fields. TASK-007 must check them with a test delete.

### F7: device of a message (TASK-008)

Message id formats seen in the live store (lengths and first characters only, no content):

| Id format | Seen on | Meaning |
|---|---|---|
| 22 chars, starts `3EB0` | messages **you** sent from WhatsApp Web | Web / Desktop |
| 20 chars, starts `3A` | messages from contacts | iPhone |
| 32 chars, hex, starts with a letter or digit | most incoming messages | Android |
| 18 chars, other prefixes | rare | unknown → show nothing |
| 20 digits | system/group notifications (`gp2`, `e2e_notification`) | not user messages → skip |

The `author` of group messages here is a `lid` id **without** a `:device` part, so the device can't be read from the JID. Use the id format. Confidence: **verified live** for which formats exist; **inferred** for the mapping (it matches what the community reports). TASK-008 should confirm it with the owner's own Android, iPhone and Web sends.

**Update 2026-11-18 ([BUG-002](tasks/BUG-002-device-label-missing.md), verified live):** the message model has `senderWithDevice` (a wid with `.device`): `undefined`/`0` = the sender's main phone, `> 0` = a linked device (Web/Desktop). On 448 stored messages it agrees with the id formats. `page/device.js` now uses it first and the id format second. DOM rows' `data-id` is now the bare message id.

Superseded: **Built in TASK-008** as `deviceFromId()` in `extension/device.js` (isolated world, DOM only): reads the id from each row's `data-id` (`<fromMe>_<chatId>_<msgId>[_<participant>]`); rule: `^3EB0` → Web/Desktop, `^3A` + 18 hex → iPhone, 32 hex → Android, else nothing. Mock-tested only; the `data-id` format is also still to be confirmed live.

### F17: export contacts (TASK-018) — read-only

Checked live 2026-11-18 (counts and field types only; no names or numbers were read out).

| Hook point | What it is | Confidence |
|---|---|---|
| `WAWebCollections.Contact` | 5,770 models: about half `…@c.us`, half `…@lid` (+ groups, broadcast, a channel). Fields: `id`, `name` (address-book name), `pushname`, `verifiedName`, `shortName`, `isBusiness`, `labels` (array of label id strings), `phoneNumber` (a wid, on `@lid` contacts = the phone number: 2,817 of 2,819). The same person is usually stored twice (`@c.us` and `@lid`; 2,808 pairs) → merge by number. | verified live |
| `WAWebFrontendContactGetters.getIsMyContact(contact)` | Saved in the address book (the old `contact.isMyContact` getter is gone). Also `getPhoneNumber`, `getPnForLid`, `getDisplayName`, `getFormattedName`. | verified live |
| `WAWebCollections.Chat` | 588 models (`@lid` 474, `@g.us` 110, broadcast 3, `@c.us` 1). Fields: `id`, `t` (seconds), `unreadCount` (−1 = marked unread), `labels`, `archive`, `pin`; getters `contact`, `formattedTitle`, `groupMetadata`. | verified live |
| `WAWebCollections.Label` | Business labels: `id`, `name`, `color`, `count`, `chatCount`. 9 on the owner's (Business) account. | verified live |
| `WAWebLidPnCache.LidPnCache` | WhatsApp's lid ↔ phone cache; not needed (contacts carry `phoneNumber`). | exists (verified live) |

Hook points: `HOOK_POINTS.contactStore`, `labelStore`, `isMyContact` in `page/wa.js`.

### F18: export group members (TASK-019) — read-only

Checked live 2026-11-18 (counts and field names only; no names or numbers were read out). 110 group chats on the owner's account.

| Hook point | What it is | Confidence |
|---|---|---|
| `chat.groupMetadata` (getter on a `WAWebCollections.Chat` model with `id.server === 'g.us'`) | The group's metadata model: `subject`, `size` (often 0 or out of date — use the participant count), `announce`, `isParentGroup` (community), `parentGroup`, `stale`, `participants`. The same object as in `WAWebGroupMetadataCollection` (110 models). | verified live |
| `groupMetadata.participants` | A collection (`getModelsArray()`); each participant: `id` (8,208 `@lid`, 3 `@c.us` of 8,211), `isAdmin`, `isSuperAdmin`, `contact` (its `phoneNumber` gives the number for `@lid`: 8,207 of 8,211). Largest group 1,029. Mostly loaded at start-up; right after a page load 7 groups had an empty list that filled in within a minute. | verified live |
| `chat.isReadOnly` | True for groups you left (7 here; you are not in their participant list) → excluded. A community parent can also list you as non-member while not read-only; it is included. | verified live |
| `WAWebGroupQueryJob.queryAndUpdateGroupMetadataById({ id })` | WhatsApp's own "query group info" (what opening Group info does): asks the server and updates the stores; resolves `undefined` after ~0.8 s. Used only for a group whose participant list is empty, paced ≥ 1 s apart. (`WAWebFindGroupMetadataAction.findGroupMetadata(wid)` returns a plain record without participants — not useful.) | verified live (one call on a small group) |
| `WAWebUserPrefsMeUser.getMaybeMeLidUser()` / `getMaybeMePnUser()` / `getMaybeMeDisplayName()` | Your own ids and name: find yourself in a group and fill your number. | verified live (ids) |

Hook points: `HOOK_POINTS.groupQuery`, `meUser` in `page/wa.js`. About 18% of participants have no name WhatsApp knows (no saved name or push name; WhatsApp itself shows the number) → empty Name cell.

### F19: export chat history (TASK-020) — read-only

Checked live 2026-11-19 (counts, types and field names only; no message text was read out).

| Hook point | What it is | Confidence |
|---|---|---|
| `chat.msgs` | The chat's message collection, **oldest first** (`getModelsArray()`); `msgs.msgLoadState` has `noEarlierMsgs`, `isLoadingEarlierMsgs`, `contextLoaded`. Often only 1 message is loaded until the chat is opened or more is asked for. | verified live |
| `WAWebChatLoadMessages.loadEarlierMsgs({ chat, msgCollection })` | WhatsApp's own "load earlier messages" (what scrolling up does). Takes **one object** (`chat`, `msgCollection`, optional `signal`, `threadId`, `trigger`); called with the chat itself it returns a string and does nothing. Resolves with the added messages: 50 per call in a group (0.2–0.6 s). In a 1:1 chat the first call went 1 → 244 and later calls added nothing although `noEarlierMsgs` stayed false: that was all the history WhatsApp Web had (older history lives on the phone). Also `loadRecentMsgs`, `loadMsgsPromiseLoop`. | verified live |
| Receipts while loading | Spies on `sendAggregateReceipts`, `markChatRead`, `markPlayed`, `sendPresenceStatusProtocol`, `sendChatStateComposing` counted **0 calls** during every load and export run (F3 was on in the installed extension). | verified live |
| Message fields | `type` (seen: chat, image, video, document, audio, vcard, gp2, pinned_message, revoked, unknown; `subtype` e.g. url, add, leave, sender), `t` (s), `id.fromMe`, `author` (groups), `from`, `senderObj` (contact model, on every message), `body` (text for `chat`; **a base64 JPEG thumbnail for photos/videos** — never print it as text), `caption`, `filename`, `mimetype`, `size`, `duration`, `quotedMsg` (plain object: `type`, `body`/`caption`, media fields) + `quotedParticipant`, `latestEditMsgKey` (= edited; `isEdited` is always empty), `isForwarded`, `isViewOnce`, `recipients` (gp2), `vcardFormattedName`, `pollName`/`pollOptions`, `lat`/`lng`/`loc`. | verified live (field presence) |
| `WAWebDownloadManager.downloadManager.downloadAndMaybeDecrypt({ directPath, encFilehash, filehash, mediaKey, mediaKeyTimestamp, type, mimetype, signal, downloadQpl })` | Media download. **Needs `mimetype`** ("Unexpected mimetype application/octet-stream" without it) **and `downloadQpl`**, a logger object (a no-op Proxy works; without it: "Cannot read … addAnnotations"). Resolves an ArrayBuffer of exactly `size` bytes: 150 KB image 14 ms, 7.8 MB video 3.1 s. Media about a month old answers `mmsDownload: 404` (gone from WhatsApp's server). | verified live |

Hook point: `HOOK_POINTS.loadEarlierMsgs` in `page/wa.js` (media: `mediaDownload`). F12 (`page/deleted.js`) called the downloader without `mimetype` and `downloadQpl` and so always failed; fixed in [BUG-008](tasks/BUG-008-deleted-media-download-fails.md).

### F30: stats (TASK-027) — read-only

Checked live 2026-11-21 on the owner's account (counts and field names only; no names or message text read out).

| Hook point | What it is | Confidence |
|---|---|---|
| `WAWebCollections.Chat` | 450 chats: `lid` 336, `g.us` 110, `broadcast` 2 (one is `status@broadcast`), `c.us` 2. `archive`, `pin`, `unreadCount` (>0 on 197), `mute.expiration` (`-1` = always, 3 chats; also a `muteExpiration` attribute), `labels`, `isReadOnly` (7 = groups you left). `isNewsletter` / `isBroadcast` are undefined → kind is taken from `id.server`. | verified live |
| Loaded messages | `chat.msgs` holds **only 1 message for 337 of 450 chats** (0 for 35, 2–50 for 78); 924 messages in `Msg` in total → quick stats are thin and the full scan matters. | verified live |
| Message types seen | chat, image, video, document, sticker, location, vcard, poll_creation, revoked, **call_log (189)**, album, interactive, rich_response, gp2, notification_template, e2e_notification, newsletter_notification, biz_content_placeholder, group-history, ciphertext, unknown. **Status updates are in `Msg` too** (`id.remote` = `status@broadcast`, 94). F30 leaves out system types and status, and counts `call_log` as calls. Flags: `isForwarded`, `latestEditMsgKey` (edited), `isViewOnce`, `size`. | verified live |
| `WAWebCollections.Contact` | 6,358 models (3,101 `c.us`, 3,142 `lid`); `isBusiness` (1,022), `isContactBlocked`, `phoneNumber` on `lid` contacts; `getIsMyContact` → 1,247 saved. Merge `@lid` with `@c.us` by `phoneNumber`. | verified live |
| `WAWebCollections.Blocklist` | Collection of blocked contacts (`length` 1). | verified live |
| `groupMetadata` | `participants` (one group still empty after load), `isParentGroup` (5 communities), `parentGroup` (44 sub-groups), `announce` (31), `creation`; your admin state = your participant (`getMaybeMeLidUser` / `getMaybeMePnUser` `.user`) with `isAdmin` / `isSuperAdmin` (64). | verified live |
| Full scan | Uses `WAWebChatLoadMessages.loadEarlierMsgs` through the shared `wab.exp.loadHistory` (F19 checked it sends no receipts or presence). The scan itself was **not run on the owner's account** (mock only). | mock |
| Layout | See PROJECT.md landmarks ("Main row and the Stats view"). | verified live |

### F23: forward to more chats (TASK-024)

Checked live 2026-11-19 (WhatsApp 2.3000.x) by reading the loaded code and opening the forward dialog on the owner's "Message yourself" chat. Chats were only ticked; nothing was sent.

| Hook point | What it is | Confidence |
|---|---|---|
| `WAWebServerPropConstants.MULTICAST_LIMIT_GLOBAL` | The 5-chat limit (a plain writable, configurable number; server props may overwrite it). Read in only two places: `WAWebForwardMessageModal.react` (`maxItems = frequentlyForwarded ? R : MULTICAST_LIMIT_GLOBAL`, with `R = 1` a **local constant** in the dialog) and `WAWebIntroPanelV2.react` (the intro screen's "Send document" picker). | verified live |
| Forward dialog limit | `maxItems` goes to `WAWebMultiSelectChatList.react`, which **keeps the value from the dialog's first render** (the dialog doesn't re-render when you tick). Changing the constant while a dialog is open has no effect; the next dialog uses the new value. Over the limit, WhatsApp shows its own toast "You can only share with up to {count} chats" with the new number. | verified live (cap 20: 8 ticked, no toast; cap 10: 11th refused with "up to 10 chats") |
| `WAWebForwardMessageFlowLoadable.ForwardMessageFlowLoadable` | Root component of the forward flow (react-loadable class). Callers (`WAWebMessageHandlers`: message menu, hover arrow; multi-select bar) look it up at render time as `o("…").ForwardMessageFlowLoadable`, so replacing the export with a wrapper reaches them all. F23 wraps it to know when a forward dialog is mounted. | verified live (mounted → 1, closed → 0) |
| `WAWebForwardMessagesToChat.forwardMessagesToChats({ msgs, chats, includeCaption, appendedText? })` | Sends the forward. Called once by the dialog with every ticked chat; each chat gets `forwardMessages({ …, multicast: true })`. Throws `WAWebForwardErrorChatAction` (per-chat reasons) after all chats when some failed; the dialog catches it and shows WhatsApp's own error. **Loaded with the dialog** (not defined before the first forward). | verified live (code; real sends not tested) |
| `WAWebSendTextMsgChatAction.sendTextMsgToChat(chat, text, opts)` | The dialog's "Add a message…" text: sent to every ticked chat in the dialog's `.finally()` after `forwardMessagesToChats` settles. | verified live (code) |
| `WAWebMsgGetters.getIsFrequentlyForwarded(msg)` | True for "Forwarded many times" messages; the dialog then uses 1. | verified live (code) |
| Server-side limit | **Not tested yet:** whether WhatsApp's server accepts a forward to more than 5 chats spread over several calls. Needs a real forward with the owner's approval. | open |

Hook points: `HOOK_POINTS.forwardLimit`, `forwardSend`, `sendTextToChat`, `isFrequentlyForwarded` in `page/wa.js`; the flow wrapper in `page/forward.js` (`HOOKS.flow`).

### F24: Lists in the forward dialog (TASK-025)

Checked live 2026-11-19 on the owner's WhatsApp Business account (forward dialog opened, chats ticked and unticked; nothing sent).

| Hook point | What it is | Confidence |
|---|---|---|
| `WAWebCollections.Label` | Lists **and** chat filters are labels. Fields: `id`, `name`, `type`, `orderIndex`, `isActive`, `chatCount`, `count`, `predefinedId`, `isImmutable`, `stale` (**true on every label, active ones too** — not a deletion flag). `type` enum (in `WAWebProtobufSyncAction.pb`): 1 UNREAD, 2 GROUPS, 3 FAVORITES, 4 PREDEFINED (Business labels), **5 CUSTOM (your Lists)**, 6 COMMUNITY, 7 SERVER_ASSIGNED … The owner has 5 custom lists (4–30 chats). | verified live |
| `chat.labels` | Array of label id strings, e.g. `["5"]`. A list's chats = Chat models whose `labels` contain its id (List B: `chatCount` 31, 30 chats in the store, one of them a broadcast list). | verified live |
| Forward dialog chat list props (`WAWebMultiSelectChatList.react`, ~11 fiber levels above a `[data-testid^="list-item-"]` row) | `selections`, `maxChats` (the limit in force, incl. F23), `hasForwarded`, `hasFrequentlyForwarded`, `isDisabled(chat)`, `chatFilter`, `excludeChat`, `maxChatsExceedErrorMsg`, `includeMyStatus` … The forwarded messages are `msgs` ~36 levels up (forward flow props). | verified live |
| `selections` | WhatsApp's own selection: `setVal(chat, bool)` (adds a chat that isn't on screen to its `list`), `getVal(chat)`, `isSelected`, `getSelected()` (Chat models), `on/off('all', (name, value) => …)`. Each change triggers an event named after the chat id (`"…@g.us"`, value `true/false`) then `unread_chat`, `unmuted_chat`, `all`. Ticking with `setVal` updates the checkboxes, the names bar and Send. | verified live |
| Manual-tick rules (in the list's click handler) | Over `maxChats` → toast. **`hasForwarded` (message already "Forwarded") → only one group** ("Forwarded messages can only be sent to one group chat at a time"). Only one channel. `setVal` skips these checks, so F24 repeats them. | verified live (code + test) |
| `chat.canSend` | On every Chat model; `false` for groups you left, admin-only groups and some 1:1 chats. | verified live |
| Closed dialog | After closing, the `[role="dialog"]` element stays on the page during the close animation (~1 s). F24 drops its state when the dialog no longer holds the chat list, or when its `selections` object changes. | verified live |

Code: `page/forward-lists.js` (`SEL`, `LIST_TYPES`).

### Chats and new messages (F3 button, F6, F7, F8)

| Need | How | Confidence |
|---|---|---|
| Open chat | `WAWebCollections.Chat.getActive()` → chat model or `null`; exposed as `wa.getActiveChat()`. | verified live (`null` with no chat open) |
| New messages | `WAWebCollections.Msg.on('add', msg)` and filter `msg.isNewMsg` (skips history loading); exposed as `wa.onNewMessage(cb)`. | registered live; firing not yet observed (no messages arrived during the test) |
| "I just sent a message" (F8) | `onNewMessage` with `msg.id.fromMe === true`; used by `page/auto-receipts.js` (TASK-009). Also fires for sends from your phone. | inferred; mock-tested |
| Open a chat (F25 Archive view) | `WAWebCmd.Cmd.openChatBottom({ chat })` (also `openChatAt({ chat, msgContext })`). | function verified live 2026-11-20; call mock-tested |
| Meta AI (F26) | The chat `13135550002@c.us` in `WAWebCollections.Chat` (title "Meta AI"); WhatsApp's Meta AI rail button just opens it in `#main`. Its messages are `chat.msgs`; a `notification_template` message holds the AI notice. The chat has `aiThreads` attributes (Meta AI threads) — replies inside threads may not appear in `chat.msgs`; check if the panel misses replies. | chat and click verified live 2026-11-20; sending from our panel works (owner's test). **Replies are `type: 'rich_response'` with an empty `body`**: text is in `unifiedResponse.sections[].view_model.primitive.text` (Markdown, `GenAIMarkdownTextUXPrimitive`), fallback `richResponse.fragments[] = { type:'Text', text }`; replies stream as edits of the same message (`botEditType`, `latestEditMsgKey`). Verified live 2026-11-20. |
| Send text (F26, F28) | `WAWebSendTextMsgChatAction.sendTextMsgToChat(chat, text, opts)` (3 args; F23 wraps it but passes calls through outside a forward). Module also exports `addAndSendTextMsg`, `createTextMsgData`. | function verified live 2026-11-20; real sends **not tested** (mock only) |
| Message actions (F26 Meta AI menu, live 2026-11-20) | React: `WAWebSendReactionMsgAction.sendReactionToMsg(msg, emoji)`. Star: `WAWebCmd.Cmd.sendStarMsgs(chat, [msg])` / `sendUnstarMsgs`. Delete for me: `Cmd.sendDeleteMsgs(chat, { type:'message', list:[msg] }, false, null, null)` (as `WAWebKeepInChatActions` does). Reply: `sendTextMsgToChat(chat, text, { quotedMsg: msg })`. Bot feedback: `WAWebSendBotFeedbackAction.sendBotFeedback(msg, WAWebBotTypes.BotFeedbackKind.POSITIVE)`; "Bad response" opens `WAWebBotFeedbackModal.react` with `{ msg, onSubmit(kind) }` through `WAWebModalManager.ModalManager.open(React.createElement(…))` — the same calls as `WAWebMessageWrapper.react`. Toasts: `WAWebToastManager.ToastManager.open(<WAWebToast.react Toast msg>)`. | read from WhatsApp's code live; star/delete/react/feedback **not run on real messages** (mock only) |
| Icons | `WDSIcon<Name>.react` modules (~330), e.g. `IcFormatBold`, `IcCode`, `IcFormatListNumbered`, `IcMood`, `IcReply`, `IcThumbUp`, `IcStarRateFilled`. Calling the export returns a React element tree with `svg.viewBox` and `path.d` (some use the Material 960 box `0 -960 960 960`). | verified live 2026-11-20 |
| Profile pictures (F25) | `WAWebCollections.ProfilePicThumb.get(id)` → `eurl` / `previewEurl`; often missing until WhatsApp loads them. | verified live 2026-11-20 |

## 3. Timing

- `page/wa.js` loads at `document_start` in the MAIN world, before WhatsApp. `wa.ready` waits for the chat list (`#side`), however long login takes, then up to 60s for `WAWebCollections.Msg/Chat`. Verified live: resolves immediately once WhatsApp has loaded.
- Receipts, typing and deletes all happen after `ready`, so hooking then is early enough. **Presence:** WhatsApp sends "available" during startup, before our hook. So F4 must call the original `sendPresenceUnavailable()` once after hooking when `hideOnline` is on.

## 4. Safety

- `wa.hook()` keeps the original. A wrapper that throws falls back to the original and logs once with `[wab]`. Verified with a test hook. A second hook on the same function is refused; `unhook()` restores the original (verified).
- **Block the narrowest thing.** For receipts, filter on `e.type`; never drop `delivery` or the `*-self` types. For presence, only block `available`. For typing, only block `composing` / `recording`.
- WhatsApp updates often (two builds in one day here). Every feature must work out at runtime whether its hook point exists (`wa.check()`), and report itself unavailable if not.

## 5. How to re-check after a WhatsApp update

1. Open WhatsApp Web (logged in) → DevTools → Console (top frame).
2. Run:
   ```js
   await window.__wab.wa.ready; console.table(window.__wab.wa.check()); window.__wab.wa.version
   ```
   Every row should be `true`. Any `false` → that feature's toggle shows "Not available".
3. If something is missing, search for a renamed module:
   ```js
   Object.keys(require('__debug').modulesMap).filter(n => /Receipt|Presence|ChatState|Revoke|Download/.test(n))
   ```
   Then list a candidate's exports with `Object.keys(require('WAWebSomething'))`. Update `HOOK_POINTS` in `page/wa.js` and this file.
4. To see how a function is called, fetch WhatsApp's loaded scripts and search for `__d("ModuleName"` (see section 1).
5. To find every caller of a sender (TASK-012 method): fetch all loaded `.js` files (`performance.getEntriesByType('resource')`), split the text at each `__d("Name"`, and list the modules whose text contains the function name. Lazily loaded bundles that aren't loaded yet are missed.
