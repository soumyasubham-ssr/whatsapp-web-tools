/* WhatsApp Web Tools — F8: auto-send held read receipts on reply (MAIN world). TASK-009.
 *
 * When you send a message in chat X while both `blockReadReceipts` (F3) and
 * `autoReceiptOnReply` are on, the read receipts F3 held back for X are sent
 * (window.__wab.receipts.sendPending, from page/read-receipts.js).
 *
 * "You sent a message" = a new model in the message store with id.fromMe
 * (wa.onNewMessage). This catches Enter, the send button, media, voice notes
 * and stickers alike. Also fires for messages you send from your phone, which
 * is harmless: you replied, so you've read it.
 *
 * Fails open: no message event or no F3 queue → reported unavailable.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.autoReceiptsLoaded) return;
  wab.autoReceiptsLoaded = true;

  const KEY = 'autoReceiptOnReply';
  const TAG = '[wab]';
  // Message types that count as a reply. System/protocol types never do.
  const REPLY_TYPES = new Set([
    'chat', 'image', 'video', 'gif', 'ptt', 'audio', 'document', 'sticker',
    'location', 'vcard', 'multi_vcard', 'poll_creation',
  ]);

  const on = (k, def) => {
    const s = wab.settings;
    return s && typeof s[k] === 'boolean' ? s[k] : def;
  };

  const idOf = (x) => {
    if (x == null) return '';
    try {
      if (typeof x === 'string') return x;
      if (x._serialized) return String(x._serialized);
      const s = x.toString();
      return s && s !== '[object Object]' ? s : '';
    } catch {
      return '';
    }
  };

  function unavailable(reason) {
    try {
      wab.reportStatus && wab.reportStatus(KEY, false, reason);
    } catch {
      /* ignore */
    }
  }

  function onMessage(msg) {
    try {
      if (!msg || !msg.id || !msg.id.fromMe) return;
      if (!REPLY_TYPES.has(String(msg.type || ''))) return;
      // Both settings checked at the moment of sending.
      if (!on('blockReadReceipts', true) || !on(KEY, true)) return;
      const r = wab.receipts;
      const chatId = idOf(msg.id.remote);
      if (!r || !chatId || !r.pendingFor(chatId)) return;
      r.sendPending(chatId).catch((err) => console.warn(TAG, 'auto-sending receipts failed', err));
    } catch (err) {
      console.warn(TAG, 'auto receipts failed', err);
    }
  }

  function install() {
    const wa = wab.wa;
    if (typeof wa.onNewMessage !== 'function') return unavailable('Message events not found');
    const coll = wa.get('WAWebCollections');
    if (!coll || !coll.Msg || typeof coll.Msg.on !== 'function') return unavailable('Message store not found in this WhatsApp version');
    if (!wab.receipts || typeof wab.receipts.sendPending !== 'function') {
      return unavailable('Needs "Don\'t send read confirmations", which is unavailable');
    }
    wa.onNewMessage(onMessage);
    wab.reportStatus && wab.reportStatus(KEY, true);
  }

  if (!wab.wa || !wab.wa.ready) return unavailable('Internals access layer missing');
  wab.wa.ready.then(
    () => {
      try {
        install();
      } catch (err) {
        console.warn(TAG, 'auto receipts setup failed', err);
        unavailable('Setup failed');
      }
    },
    (err) => unavailable(String((err && err.message) || err))
  );
})();
