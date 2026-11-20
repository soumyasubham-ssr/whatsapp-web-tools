/* WhatsApp Web Tools — access layer for WhatsApp's internals (MAIN world). TASK-003.
 *
 * WhatsApp Web (2.3000.x) ships Meta's module system: a global `require(name)`
 * returns a module's exports, and `require('__debug').modulesMap` lists every
 * defined module. WhatsApp's own code calls other modules at call time, e.g.
 * `o("WAWebSendReadReceiptJob").markChatRead(...)`, so replacing a function on
 * a module's exports object affects every caller.
 *
 * Everything here FAILS OPEN: lookups return null instead of throwing, and a
 * hook whose wrapper throws falls back to WhatsApp's original function.
 * Hook points per feature: docs/WA_INTERNALS.md
 *
 *   window.__wab.wa.ready                 Promise<true>; waits for login, rejects if the stores
 *                                         don't appear within READY_TIMEOUT after the chat list shows
 *   window.__wab.wa.get(name)             module exports or null
 *   window.__wab.wa.hook(mod, fn, wrapper) wrapper(original, ...args); returns unhook() or null
 *   window.__wab.wa.onNewMessage(cb)      cb(msgModel) for each newly added message; returns unsubscribe
 *   window.__wab.wa.getActiveChat()       open chat model or null
 *   window.__wab.wa.check()               { hookPoint: true|false } for every known hook point
 *   window.__wab.wa.version               WhatsApp Web version string or ''
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.wa) return;

  const READY_TIMEOUT = 60000; // ms after the chat list appears
  const TAG = '[wab]';

  // Every internal name we rely on, in one place. Update after WhatsApp changes.
  const HOOK_POINTS = {
    // F3 read receipts / F8: all receipts (read, played, delivery…) go through this
    receipts: ['WAWebSendReceiptJobCommon', 'sendAggregateReceipts'],
    receiptTypes: ['WAWebSendReceiptJobCommon', 'RECEIPT_TYPE'],
    markChatRead: ['WAWebSendReadReceiptJob', 'markChatRead'],
    markStatusRead: ['WAWebSendReadReceiptJob', 'markStatusRead'],
    markPlayed: ['WAWebMarkPlayedMsgAction', 'markPlayed'],
    // F4 presence
    presenceAvailable: ['WAWebPresenceChatAction', 'sendPresenceAvailable'],
    presenceUnavailable: ['WAWebPresenceChatAction', 'sendPresenceUnavailable'],
    // every presence stanza (incl. the name-only one from WAWebPushNameSync) — BUG-005
    presenceProtocol: ['WASendPresenceStatusProtocol', 'sendPresenceStatusProtocol'],
    // F5 typing / recording
    chatStateComposing: ['WAWebChatStateBridge', 'sendChatStateComposing'],
    chatStateRecording: ['WAWebChatStateBridge', 'sendChatStateRecording'],
    chatStatePaused: ['WAWebChatStateBridge', 'sendChatStatePaused'],
    // F6 / F7 / F8: message + chat stores
    msgStore: ['WAWebCollections', 'Msg'],
    chatStore: ['WAWebCollections', 'Chat'],
    processRevoke: ['WAWebDBProcessRevokeMsgs', 'processRevokeMsgs'],
    // F12 deleted media: WhatsApp's own media downloader (.downloadAndMaybeDecrypt) — TASK-013
    mediaDownload: ['WAWebDownloadManager', 'downloadManager'],
    // F17 export contacts (TASK-018), read-only
    contactStore: ['WAWebCollections', 'Contact'],
    labelStore: ['WAWebCollections', 'Label'],
    isMyContact: ['WAWebFrontendContactGetters', 'getIsMyContact'],
    // F18 export group members (TASK-019), read-only; the query only asks WhatsApp's server
    // for a group's info (as opening "Group info" does) when its member list isn't loaded
    groupQuery: ['WAWebGroupQueryJob', 'queryAndUpdateGroupMetadataById'],
    meUser: ['WAWebUserPrefsMeUser', 'getMaybeMeLidUser'],
    // F19 export chat history (TASK-020), read-only: WhatsApp's own "load earlier messages"
    // ({ chat, msgCollection }); media via mediaDownload above (needs mimetype + downloadQpl)
    loadEarlierMsgs: ['WAWebChatLoadMessages', 'loadEarlierMsgs'],
    // F23 forward to more chats (TASK-024). forwardSend loads with the forward dialog.
    forwardLimit: ['WAWebServerPropConstants', 'MULTICAST_LIMIT_GLOBAL'],
    forwardSend: ['WAWebForwardMessagesToChat', 'forwardMessagesToChats'],
    sendTextToChat: ['WAWebSendTextMsgChatAction', 'sendTextMsgToChat'],
    isFrequentlyForwarded: ['WAWebMsgGetters', 'getIsFrequentlyForwarded'],
  };

  const warned = new Set();
  const warnOnce = (key, ...args) => {
    if (warned.has(key)) return;
    warned.add(key);
    console.warn(TAG, ...args);
  };

  function rawRequire() {
    const r = window.require;
    return typeof r === 'function' ? r : null;
  }

  function isDefined(name) {
    try {
      const r = rawRequire();
      const map = r && r('__debug').modulesMap;
      return !!(map && map[name]);
    } catch {
      return false;
    }
  }

  function get(name) {
    if (!isDefined(name)) return null;
    try {
      return rawRequire()(name) || null;
    } catch (err) {
      warnOnce('get:' + name, 'module failed to load', name, err);
      return null;
    }
  }

  const hooks = new Map(); // "mod.fn" -> { mod, fn, original, wrapped }

  function hook(modName, fnName, wrapper) {
    const id = modName + '.' + fnName;
    if (hooks.has(id)) {
      warnOnce('dup:' + id, 'already hooked, ignoring second hook on', id);
      return null;
    }
    const mod = get(modName);
    const original = mod && mod[fnName];
    if (typeof original !== 'function') return null;
    const wrapped = function (...args) {
      try {
        return wrapper.call(this, (...a) => original.apply(this, a), ...args);
      } catch (err) {
        warnOnce('hook:' + id, 'hook failed, using WhatsApp original for', id, err);
        return original.apply(this, args);
      }
    };
    wrapped.__wabOriginal = original;
    try {
      mod[fnName] = wrapped;
    } catch (err) {
      warnOnce('set:' + id, 'cannot replace', id, err);
      return null;
    }
    if (mod[fnName] !== wrapped) return null; // non-writable
    hooks.set(id, { mod, fnName, original, wrapped });
    return function unhook() {
      const h = hooks.get(id);
      if (!h) return;
      if (h.mod[h.fnName] === h.wrapped) h.mod[h.fnName] = h.original;
      hooks.delete(id);
    };
  }

  function check() {
    const out = {};
    for (const [key, [mod, prop]] of Object.entries(HOOK_POINTS)) {
      const m = get(mod);
      out[key] = !!(m && m[prop] != null);
    }
    return out;
  }

  function getActiveChat() {
    try {
      const chats = get('WAWebCollections');
      return (chats && chats.Chat && chats.Chat.getActive && chats.Chat.getActive()) || null;
    } catch {
      return null;
    }
  }

  const newMsgListeners = new Set();
  let msgListenerInstalled = false;
  function installMsgListener() {
    if (msgListenerInstalled) return;
    const coll = get('WAWebCollections');
    const Msg = coll && coll.Msg;
    if (!Msg || typeof Msg.on !== 'function') return;
    msgListenerInstalled = true;
    Msg.on('add', (msg) => {
      try {
        if (!msg || !msg.isNewMsg) return; // skip history loading
      } catch {
        return;
      }
      newMsgListeners.forEach((cb) => {
        try {
          cb(msg);
        } catch (err) {
          warnOnce('msgcb', 'new-message listener failed', err);
        }
      });
    });
  }
  function onNewMessage(cb) {
    newMsgListeners.add(cb);
    installMsgListener();
    return () => newMsgListeners.delete(cb);
  }

  function version() {
    try {
      return String((window.Debug && window.Debug.VERSION) || '');
    } catch {
      return '';
    }
  }

  // Ready when the module system is up and the message/chat stores exist.
  // We wait as long as needed for login (no #side yet = QR screen), then give
  // the stores READY_TIMEOUT to appear once the chat list is shown.
  const ready = new Promise((resolve, reject) => {
    let sideSince = 0;
    const tick = () => {
      if (!document.querySelector('#side')) {
        sideSince = 0;
        setTimeout(tick, 1000);
        return;
      }
      if (!sideSince) sideSince = Date.now();
      const coll = get('WAWebCollections');
      if (coll && coll.Msg && coll.Chat) {
        installMsgListener();
        resolve(true);
        return;
      }
      if (Date.now() - sideSince > READY_TIMEOUT) {
        reject(new Error('WhatsApp internals not found (login screen, or WhatsApp changed)'));
        return;
      }
      setTimeout(tick, 500);
    };
    tick();
  });
  ready.catch(() => {}); // avoid unhandled rejection noise; features handle it

  wab.wa = {
    ready,
    get,
    hook,
    check,
    getActiveChat,
    onNewMessage,
    HOOK_POINTS,
    get version() {
      return version();
    },
  };
})();
