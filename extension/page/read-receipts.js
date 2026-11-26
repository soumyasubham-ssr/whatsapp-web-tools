/* WhatsApp Web Tools — F3: don't send read confirmations (MAIN world). TASK-004.
 *
 * Every receipt WhatsApp sends goes through
 * WAWebSendReceiptJobCommon.sendAggregateReceipts(e) (docs/WA_INTERNALS.md).
 * While `blockReadReceipts` is on we hold back e.type 'read' / 'played'
 * (status views are 'read' + isStatusReceipt) and let everything else through
 * (delivery, read-self, played-self, sender, …). Held receipts are queued per
 * chat and sent later with WhatsApp's original function when the user clicks
 * "Mark as read" / "Mark as viewed", or when TASK-009 asks for it.
 *
 *   window.__wab.receipts.pendingFor(chatId)  number of held receipt calls for that chat
 *   window.__wab.receipts.sendPending(chatId) send them now; Promise<number sent>
 *   window.__wab.receipts.STATUS_ID           queue key used for status views
 *   window.__wab.receipts.onChange(cb)        cb() whenever any queue changes; returns unsubscribe (TASK-014)
 *   window.__wab.receipts.heldChats()         queue keys (chat ids) with held receipts, statuses excluded
 *   window.__wab.receipts.sameChat(a, b)      true if two chat ids are the same chat (@c.us / @lid aware)
 * pendingFor/sendPending accept any id form of the chat (TASK-014; fixes the TASK-009 @lid risk).
 *
 * TASK-014 (F13): `confirmMarkRead` asks before "Mark as read" sends (own modal);
 * `markHeldChats` puts an eye-slash marker on chat-list rows with held receipts.
 *
 * BUG-004: voice notes and view-once media send "played" through
 * WAWebMarkPlayedMsgAction.markPlayed(msg) → WAWebSendPlayedReceiptJob, which
 * builds its own stanza. That call is held in the same per-chat queue and
 * replayed with WhatsApp's original markPlayed on "Mark as read".
 *
 * chatId = serialized WhatsApp id, e.g. "123456789@c.us", "1203…@g.us".
 * Fails open: if the hook point is missing the feature reports itself
 * unavailable and WhatsApp is untouched; a throwing wrapper falls back to
 * WhatsApp's original (wa.hook).
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.receipts) return;

  const KEY = 'blockReadReceipts';
  const TAG = '[wab]';
  const STATUS_ID = 'status@broadcast';
  const HOLD_TYPES = new Set(['read', 'played']);

  // ---- WhatsApp DOM hooks (update here when WhatsApp changes its page) ----
  const SEL = {
    main: '#main',
    footer: '#main footer', // compose box area of the open chat
    header: '#main header', // open chat's header: photo + name, then WhatsApp's icon buttons
    headerSkip: '[data-testid="conversation-info-header"], [data-testid="conversation-header-avatar"]', // name / photo area
    statusNav: 'button[data-navbar-item][aria-label="Status"]',
  };

  const queues = new Map(); // chatId -> [{ e, author }]
  let original = null; // WhatsApp's sendAggregateReceipts
  let receiptMod = null;

  const enabled = () => !!(wab.settings ? wab.settings[KEY] : true); // default on until settings arrive

  function idOf(x) {
    if (x == null) return '';
    try {
      if (typeof x === 'string') return x;
      if (x._serialized) return String(x._serialized);
      if (typeof x.toString === 'function') {
        const s = x.toString();
        if (s && s !== '[object Object]') return s;
      }
    } catch {
      /* fall through */
    }
    return '';
  }

  function firstGroupedKey(e) {
    try {
      const g = e.groupedReceipt;
      if (g && typeof g.keys === 'function') {
        for (const k of g.keys()) return idOf(k);
      }
    } catch {
      /* ignore */
    }
    return '';
  }

  function chatKeyOf(e) {
    return e.isStatusReceipt ? STATUS_ID : idOf(e.to);
  }

  function hold(e) {
    const chatId = chatKeyOf(e);
    if (!chatId) return false; // unknown target → don't risk losing it
    if (/@newsletter$/.test(chatId)) return false; // channels: no receipts / no button
    const author = e.isStatusReceipt ? idOf(e.recipient) || firstGroupedKey(e) : '';
    if (!queues.has(chatId)) queues.set(chatId, []);
    queues.get(chatId).push({ e, author, at: Date.now() });
    if (e.isStatusReceipt) lastStatusAuthor = author;
    changed();
    return true;
  }

  // ---- chat ids: one helper for every comparison (TASK-014) ----
  // Queue keys come from the receipt's `e.to`; callers ask with a chat model's id
  // (button, chat list) or a sent message's id.remote (F8). The same person can
  // appear as "<phone>@c.us" and "<lid>@lid"; device parts ("123:4@c.us") are dropped.
  const canon = (id) => {
    const s = String(id || '');
    const at = s.indexOf('@');
    return at < 0 ? s : s.slice(0, at).split(':')[0] + s.slice(at);
  };
  const ALIAS_FIELDS = ['id', 'lid', 'accountLid', 'phoneNumber', 'phoneNumberWid'];
  /** All known serialized ids of the chat behind `id` (itself, the chat's id, its contact's lid/phone). */
  function aliases(id) {
    const out = new Set([canon(id)]);
    try {
      const coll = wab.wa && wab.wa.get('WAWebCollections');
      const chat = coll && coll.Chat && typeof coll.Chat.get === 'function' ? coll.Chat.get(id) : null;
      const contact = (chat && chat.contact) || (coll && coll.Contact && coll.Contact.get && coll.Contact.get(id)) || null;
      for (const o of [chat, contact]) {
        if (!o) continue;
        for (const f of ALIAS_FIELDS) {
          const v = idOf(o[f]);
          if (v && v.includes('@')) out.add(canon(v));
        }
      }
    } catch {
      /* the id itself */
    }
    return out;
  }
  function sameChat(a, b) {
    if (!a || !b) return false;
    const ca = canon(a);
    const cb = canon(b);
    if (ca === cb) return true;
    if (ca === STATUS_ID || cb === STATUS_ID) return false;
    return aliases(a).has(cb) || aliases(b).has(ca);
  }
  /** Queue keys that belong to this chat. */
  function keysFor(chatId) {
    chatId = String(chatId || '');
    if (!chatId) return [];
    if (queues.has(chatId) && chatId === STATUS_ID) return [chatId];
    const keys = [];
    for (const k of queues.keys()) if (k !== STATUS_ID && sameChat(k, chatId)) keys.push(k);
    return keys;
  }

  function pendingFor(chatId) {
    return keysFor(chatId).reduce((n, k) => n + queues.get(k).length, 0);
  }

  /** Chat ids (queue keys) with held receipts, statuses excluded. */
  function heldChats() {
    return [...queues.keys()].filter((k) => k !== STATUS_ID && queues.get(k).length);
  }

  const changeListeners = new Set();
  function onChange(cb) {
    if (typeof cb !== 'function') return () => {};
    changeListeners.add(cb);
    return () => changeListeners.delete(cb);
  }
  function changed() {
    scheduleUi();
    changeListeners.forEach((cb) => {
      try {
        cb();
      } catch (err) {
        console.warn(TAG, 'receipts change listener failed', err);
      }
    });
  }

  // BUG-004: voice notes / view-once send "played" through markPlayed(msg), not
  // sendAggregateReceipts. Hold that call too; `run` replays WhatsApp's original.
  function holdPlayed(msg, run) {
    const id = msg && msg.id;
    if (!id || id.fromMe) return false;
    const chatId = idOf(id.remote);
    if (!chatId || /@newsletter$/.test(chatId) || chatId === STATUS_ID) return false;
    if (!queues.has(chatId)) queues.set(chatId, []);
    const q = queues.get(chatId);
    const key = idOf(id) || String(id.id || '');
    if (!key || !q.some((x) => x.playedKey === key)) q.push({ run, playedKey: key, author: '', at: Date.now() });
    changed();
    return true; // replaying the same note again → already held once
  }

  async function sendEntries(entries) {
    let sent = 0;
    for (const { e, run } of entries) {
      try {
        if (run) await run();
        else await original.call(receiptMod, e);
        sent++;
      } catch (err) {
        console.warn(TAG, 'sending held receipt failed', err);
      }
    }
    return sent;
  }

  function sendPending(chatId) {
    const keys = keysFor(chatId);
    const q = keys.flatMap((k) => queues.get(k) || []);
    if (!original || !q.length) return Promise.resolve(0);
    keys.forEach((k) => queues.delete(k));
    changed();
    return sendEntries(q);
  }

  // Status: send only the receipts for the author last viewed (the status on screen).
  let lastStatusAuthor = '';
  function sendStatusPending() {
    const q = queues.get(STATUS_ID);
    if (!original || !q || !q.length) return Promise.resolve(0);
    const author = lastStatusAuthor;
    const mine = author ? q.filter((x) => x.author === author) : q.slice();
    const rest = q.filter((x) => !mine.includes(x));
    if (rest.length) queues.set(STATUS_ID, rest);
    else queues.delete(STATUS_ID);
    lastStatusAuthor = rest.length ? rest[rest.length - 1].author : '';
    changed();
    return sendEntries(mine);
  }

  wab.receipts = { pendingFor, sendPending, onChange, heldChats, sameChat, STATUS_ID };

  // ---- UI: "Mark as read" in the open chat, "Mark as viewed" for statuses ----
  // TASK-028 A: "Mark as read" is a round icon in the chat header's button row (left of
  // WhatsApp's own icons), with a count badge. It used to float over the bottom-right corner,
  // where WhatsApp's scroll-down button lives. Fallback when the row can't be found: a pill
  // centred above the message box.
  let headItem = null; // <span.wab-mr-item><button#wab-mark-read>…</button></span>
  let chatBtn = null; // fallback pill
  let statusBtn = null;
  const DOUBLE_TICK =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true" focusable="false">' +
    '<path d="M1.6 12.9 3 11.5l4.3 4.3 8.6-8.6 1.4 1.4-10 10z"/><path d="m11.1 17 1.4-1.4.4.4 8.6-8.6 1.4 1.4-10 10z"/></svg>';

  /** Disable while sending, re-check the UI afterwards. */
  function wireClick(b, onClick) {
    b.addEventListener('click', (ev) => {
      ev.preventDefault();
      ev.stopPropagation(); // the header opens Contact info on click
      if (b.disabled) return;
      b.disabled = true;
      Promise.resolve(onClick())
        .catch((err) => console.warn(TAG, err))
        .finally(() => {
          b.disabled = false;
          scheduleUi();
        });
    });
  }

  function makeButton(id, text, onClick) {
    const b = document.createElement('button');
    b.id = id;
    b.type = 'button';
    b.className = 'wab-receipt-btn';
    b.textContent = text;
    b.hidden = true;
    wireClick(b, onClick);
    return b;
  }

  function makeHeadItem() {
    const wrap = document.createElement('span');
    wrap.className = 'wab-mr-item';
    const b = document.createElement('button');
    b.id = 'wab-mark-read';
    b.type = 'button';
    b.className = 'wab-mr-btn';
    // WhatsApp's own double tick when page/wa-icons.js finds one, else ours
    b.innerHTML = window.__wabIcon ? window.__wabIcon('markRead', 24) : DOUBLE_TICK;
    const badge = document.createElement('span');
    badge.className = 'wab-mr-count';
    badge.setAttribute('aria-hidden', 'true');
    b.appendChild(badge);
    wrap.appendChild(b);
    wireClick(b, markReadClicked);
    return wrap;
  }

  function activeChatId() {
    const chat = wab.wa && wab.wa.getActiveChat();
    return chat ? idOf(chat.id) : '';
  }

  /**
   * WhatsApp's button row in the open chat's header: { group, before, sample }, or null.
   * Found from roles only: every button in `#main header` outside the chat's name/photo area;
   * `group` = their closest common parent, `before` = the first button's wrapper in it.
   */
  function headerRow() {
    const header = document.querySelector(SEL.header);
    if (!header) return null;
    const skip = header.querySelectorAll(SEL.headerSkip);
    const inSkip = (b) => [...skip].some((s) => s.contains(b));
    const btns = [...header.querySelectorAll('button, [role="button"]')].filter(
      (b) => !b.closest('.wab-mr-item') && !inSkip(b) && b.getClientRects().length > 0
    );
    if (!btns.length) return null;
    const first = btns[0];
    const last = btns[btns.length - 1];
    let group;
    let before = first;
    if (first === last || first.contains(last)) {
      // one button: climb out of its single-child wrappers
      group = first.parentElement;
      while (group && group !== header && group.childElementCount === 1) {
        before = group;
        group = group.parentElement;
      }
    } else {
      group = first.parentElement;
      while (group && !group.contains(last)) group = group.parentElement;
      while (before.parentElement !== group) before = before.parentElement;
    }
    return group ? { group, before, sample: first } : null;
  }

  function placeChatButton() {
    const chatId = activeChatId();
    const n = chatId && document.querySelector(SEL.main) ? pendingFor(chatId) : 0;
    const row = n ? headerRow() : null;
    // header icon
    if (row) {
      if (!headItem) headItem = makeHeadItem();
      if (headItem.parentElement !== row.group || headItem.nextElementSibling !== row.before) row.group.insertBefore(headItem, row.before);
      const b = headItem.firstElementChild;
      const label = `Mark as read — ${n} held`;
      if (b.getAttribute('aria-label') !== label) {
        b.setAttribute('aria-label', label);
        b.title = label;
      }
      const badge = b.querySelector('.wab-mr-count');
      const txt = n > 99 ? '99+' : String(n);
      if (badge.textContent !== txt) badge.textContent = txt;
      // same icon colour as WhatsApp's neighbouring header icon (read once per chat header)
      if (headItem.dataset.for !== chatId) {
        headItem.dataset.for = chatId;
        try {
          headItem.style.setProperty('--wab-mr-fg', getComputedStyle(row.sample).color);
        } catch {
          /* CSS default */
        }
      }
      headItem.hidden = false;
    } else if (headItem) {
      headItem.hidden = true;
      if (!n && headItem.isConnected) headItem.remove();
    }
    // fallback pill, centred above the message box
    const footer = !row && n ? document.querySelector(SEL.footer) : null;
    if (!footer) {
      if (chatBtn) chatBtn.hidden = true;
      return;
    }
    if (!chatBtn) {
      chatBtn = makeButton('wab-mark-read-pill', 'Mark as read', markReadClicked);
      chatBtn.classList.add('wab-receipt-pill');
    }
    if (!chatBtn.isConnected) document.body.appendChild(chatBtn);
    const r = footer.getBoundingClientRect();
    chatBtn.style.left = Math.round(r.left + r.width / 2) + 'px';
    chatBtn.style.bottom = Math.max(8, Math.round(window.innerHeight - r.top + 12)) + 'px';
    chatBtn.setAttribute('aria-label', `Mark as read — ${n} held`);
    chatBtn.hidden = false;
  }

  // ---- F13: confirm before "Mark as read" (TASK-014) ----
  const setting = (k, def) => {
    const s = wab.settings;
    return s && typeof s[k] === 'boolean' ? s[k] : def;
  };

  function chatName(chatId) {
    try {
      const active = wab.wa.getActiveChat();
      const coll = wab.wa.get('WAWebCollections');
      const chat = active && sameChat(idOf(active.id), chatId) ? active : coll && coll.Chat && coll.Chat.get(chatId);
      const n = chat && (chat.formattedTitle || chat.name || (chat.contact && (chat.contact.name || chat.contact.pushname)));
      if (n) return String(n);
    } catch {
      /* fall through */
    }
    return 'this chat';
  }

  async function markReadClicked() {
    const chatId = activeChatId();
    const n = pendingFor(chatId);
    if (!n) return 0;
    if (setting('confirmMarkRead', false)) {
      const ok = await confirmDialog({
        title: 'Send read receipts?',
        text: `Send read receipts for ${n} held message${n === 1 ? '' : 's'} in ${chatName(chatId)}?`,
        ok: 'Send',
      });
      if (!ok) return 0;
    }
    return sendPending(chatId);
  }

  let dialogOpen = null; // Promise of the open dialog
  /** Our own modal: focus-trapped, Escape = Cancel, Enter = Send (unless Cancel has focus). Resolves true/false. */
  function confirmDialog({ title, text, ok }) {
    if (dialogOpen) return dialogOpen;
    const before = document.activeElement;
    const back = document.createElement('div');
    back.id = 'wab-confirm';
    back.className = 'wab-modal-back';
    const box = document.createElement('div');
    box.className = 'wab-modal';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'wab-confirm-title');
    box.setAttribute('aria-describedby', 'wab-confirm-text');
    const h = document.createElement('h2');
    h.id = 'wab-confirm-title';
    h.className = 'wab-modal-title';
    h.textContent = title;
    const p = document.createElement('p');
    p.id = 'wab-confirm-text';
    p.className = 'wab-modal-text';
    p.textContent = text; // never HTML: contains the chat name
    const row = document.createElement('div');
    row.className = 'wab-modal-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'wab-modal-btn';
    cancel.textContent = 'Cancel';
    const send = document.createElement('button');
    send.type = 'button';
    send.className = 'wab-modal-btn wab-modal-primary';
    send.textContent = ok;
    row.append(cancel, send);
    box.append(h, p, row);
    back.appendChild(box);

    dialogOpen = new Promise((resolve) => {
      const done = (v) => {
        back.remove();
        document.removeEventListener('focusin', keepFocus, true);
        dialogOpen = null;
        try {
          if (before && before.isConnected && typeof before.focus === 'function') before.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
        resolve(v);
      };
      const keepFocus = (e) => {
        if (!box.contains(e.target)) send.focus({ preventScroll: true });
      };
      cancel.addEventListener('click', () => done(false));
      send.addEventListener('click', () => done(true));
      back.addEventListener('mousedown', (e) => {
        if (e.target === back) done(false);
      });
      box.addEventListener('keydown', (e) => {
        e.stopPropagation(); // keep WhatsApp's shortcuts away
        if (e.key === 'Escape') {
          e.preventDefault();
          done(false);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          done(document.activeElement !== cancel);
        } else if (e.key === 'Tab') {
          e.preventDefault();
          (document.activeElement === send ? cancel : send).focus();
        }
      });
      document.addEventListener('focusin', keepFocus, true);
      document.body.appendChild(back);
      send.focus({ preventScroll: true });
    });
    return dialogOpen;
  }

  // ---- F13: held-chat marker in the chat list (TASK-014) ----
  // Chat-list rows carry no chat id in the DOM. WhatsApp's React props on the row
  // hold the chat model (data.chat / data.data / chat → .id) — first choice; else
  // the row's title is matched against Chat models' titles (only when unique).
  const LIST = {
    rows: '[role="listitem"], [role="row"]', // chat-list rows (main list, archived, search results)
    skip: '#main, #wab-panel, .wab-modal-back', // never message rows or our own UI
    title: 'span[title]', // first one in a chat row = the chat name
  };
  const CHAT_ID_RE = /@(c\.us|g\.us|lid)$/;
  const MARK_TEXT = 'Read receipts held — the sender still sees grey ticks';
  const ICON_EYE_OFF =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M9.9 4.2A9.6 9.6 0 0 1 12 4c6.5 0 10 8 10 8a17 17 0 0 1-2.2 3.3M6.6 6.6C3.6 8.6 2 12 2 12s3.5 8 10 8a9.7 9.7 0 0 0 5.4-1.6"/>' +
    '<path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M2 2l20 20"/></svg>';

  function fiberOf(node) {
    for (const k in node) if (k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')) return node[k];
    return null;
  }
  function chatIdFromProps(p) {
    if (!p || typeof p !== 'object') return '';
    const cands = [p.chat, p.data && p.data.chat, p.data && p.data.data, p.data, p.model];
    for (const c of cands) {
      const id = c && c.id ? idOf(c.id) : '';
      if (id && CHAT_ID_RE.test(id)) return id;
    }
    return '';
  }
  function rowChatIdByReact(row) {
    try {
      let f = fiberOf(row);
      for (let i = 0; f && i < 15; i++, f = f.return) {
        const id = chatIdFromProps(f.memoizedProps);
        if (id) return id;
      }
    } catch {
      /* fall through */
    }
    return '';
  }
  let titleIndex = null; // title -> chat id, or '' when the title is not unique
  function rowChatIdByTitle(row) {
    try {
      if (!titleIndex) {
        titleIndex = new Map();
        const coll = wab.wa.get('WAWebCollections');
        const arr = coll && coll.Chat && coll.Chat.getModelsArray ? coll.Chat.getModelsArray() : [];
        for (const c of arr) {
          const t = c && c.formattedTitle ? String(c.formattedTitle) : '';
          if (!t) continue;
          titleIndex.set(t, titleIndex.has(t) ? '' : idOf(c.id));
        }
        setTimeout(() => (titleIndex = null), 5000); // chats get renamed / added
      }
      for (const s of row.querySelectorAll(LIST.title)) {
        const id = titleIndex.get(s.getAttribute('title'));
        if (id !== undefined) return id; // '' = ambiguous → no marker
      }
    } catch {
      /* ignore */
    }
    return '';
  }

  function placeMarker(row) {
    const m = document.createElement('span');
    m.className = 'wab-held-marker';
    m.setAttribute('role', 'img');
    m.setAttribute('aria-label', MARK_TEXT);
    m.title = MARK_TEXT;
    m.innerHTML = ICON_EYE_OFF;
    const name = row.querySelector(LIST.title);
    if (name) name.insertAdjacentElement('afterend', m);
    else row.appendChild(m);
  }

  function updateMarkers() {
    const held = setting('markHeldChats', true) ? heldChats() : [];
    const existing = document.querySelectorAll('.wab-held-marker');
    if (!held.length) {
      existing.forEach((n) => n.remove());
      return;
    }
    const want = new Set();
    for (const row of document.querySelectorAll(LIST.rows)) {
      if (row.closest(LIST.skip) || (row.parentElement && row.parentElement.closest(LIST.rows))) continue;
      const id = rowChatIdByReact(row) || (row.closest('#pane-side') ? rowChatIdByTitle(row) : '');
      if (!id || !held.some((k) => sameChat(k, id))) continue;
      want.add(row);
      if (!row.querySelector('.wab-held-marker')) placeMarker(row);
    }
    existing.forEach((n) => {
      const row = n.closest(LIST.rows);
      if (!row || !want.has(row)) n.remove();
    });
  }

  function statusViewerLikelyOpen() {
    const nav = document.querySelector(SEL.statusNav);
    if (nav) return nav.getAttribute('aria-pressed') === 'true';
    const q = queues.get(STATUS_ID);
    return !!(q && q.length && Date.now() - q[q.length - 1].at < 60000); // fallback: recent view
  }

  function placeStatusButton() {
    const q = queues.get(STATUS_ID);
    const show = !!(q && q.length && statusViewerLikelyOpen());
    if (!show) {
      if (statusBtn) statusBtn.hidden = true;
      return;
    }
    if (!statusBtn) statusBtn = makeButton('wab-mark-viewed', 'Mark as viewed', sendStatusPending);
    if (!statusBtn.isConnected) document.body.appendChild(statusBtn);
    statusBtn.hidden = false;
  }

  let uiScheduled = false;
  function scheduleUi() {
    if (uiScheduled) return;
    uiScheduled = true;
    requestAnimationFrame(() => {
      uiScheduled = false;
      try {
        placeChatButton();
        placeStatusButton();
        updateMarkers();
      } catch (err) {
        console.warn(TAG, 'receipt button update failed', err);
      }
    });
  }

  // ---- install ----
  function unavailable(reason) {
    try {
      wab.reportStatus && wab.reportStatus(KEY, false, reason);
    } catch {
      /* ignore */
    }
  }

  function install() {
    const wa = wab.wa;
    const [modName, fnName] = (wa.HOOK_POINTS && wa.HOOK_POINTS.receipts) || [];
    receiptMod = modName ? wa.get(modName) : null;
    original = receiptMod && typeof receiptMod[fnName] === 'function' ? receiptMod[fnName] : null;
    if (!original) return unavailable('Receipt function not found in this WhatsApp version');
    const unhook = wa.hook(modName, fnName, (orig, e, ...rest) => {
      // Decide at call time; anything unexpected → let WhatsApp send it.
      if (enabled() && e && typeof e === 'object' && HOLD_TYPES.has(e.type) && hold(e)) {
        return Promise.resolve();
      }
      return orig(e, ...rest);
    });
    if (!unhook) {
      original = null;
      return unavailable('Could not hook the receipt function');
    }
    wab.reportStatus && wab.reportStatus(KEY, true);

    // BUG-004: hold voice-note / view-once "played" (markPlayed sends its own receipt).
    const [playedMod, playedFn] = (wa.HOOK_POINTS && wa.HOOK_POINTS.markPlayed) || [];
    const playedUnhook =
      playedMod &&
      wa.hook(playedMod, playedFn, (orig, msg, ...rest) => {
        if (enabled() && msg && typeof msg === 'object' && holdPlayed(msg, () => orig(msg, ...rest))) {
          return Promise.resolve();
        }
        return orig(msg, ...rest);
      });
    if (!playedUnhook) console.warn(TAG, 'voice-note played hook not installed; played receipts may be sent');

    wab.onSettings && wab.onSettings(scheduleUi);
    new MutationObserver(scheduleUi).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', scheduleUi);
    scheduleUi();
  }

  if (!wab.wa || !wab.wa.ready) return unavailable('Internals access layer missing');
  wab.wa.ready.then(
    () => {
      try {
        install();
      } catch (err) {
        console.warn(TAG, 'read receipts setup failed', err);
        unavailable('Setup failed');
      }
    },
    (err) => unavailable(String((err && err.message) || err))
  );
})();
