/* WhatsApp Web Tools — F24 your Lists as one-click chips in the forward dialog (MAIN world). TASK-025.
 *
 * What WhatsApp has (inspected live 2026-11-19, WhatsApp 2.3000.x):
 *  - Lists are `WAWebCollections.Label` models. `type` (enum in WAWebProtobufSyncAction.pb):
 *    1 UNREAD, 2 GROUPS, 3 FAVORITES, 4 PREDEFINED (Business labels), 5 CUSTOM (your Lists),
 *    6 COMMUNITY … Fields: id, name, orderIndex, isActive, chatCount.
 *    A chat's lists: `chat.labels` = array of label ids.
 *  - The forward dialog's chat list (WAWebMultiSelectChatList.react) gets, in its props:
 *    `selections` (WhatsApp's own selection: setVal(chat, bool), getVal(chat), getSelected(),
 *    on('all', (name, value) => …) where name is the chat id), `maxChats` (the limit in force,
 *    incl. F23), `hasForwarded` (an already-forwarded message may go to only ONE group),
 *    `isDisabled(chat)`, `chatFilter`, `excludeChat`. `setVal` adds a chat that isn't on
 *    screen to the list, so chats far down the list are ticked too.
 *  - The messages being forwarded: `msgs` a few levels up (the forward flow's props).
 *
 * We only change WhatsApp's own selection, so its Send button, counter and the
 * names bar stay right. Chips never tick "My status", the chat the message comes
 * from, chats you can't send to, or more than `maxChats`.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.forwardListsLoaded) return;
  wab.forwardListsLoaded = true;

  // ---- WhatsApp hooks (update here when WhatsApp changes) ----
  const SEL = {
    dialog: '[role="dialog"]',
    search: '[data-testid="chat-list-search-container"]', // also exists in the main chat list
    row: '[data-testid^="list-item-"]',
  };
  const LIST_TYPES = [5, 4]; // CUSTOM (your Lists), PREDEFINED (WhatsApp Business labels)
  const FIBER_DEPTH = 60;
  const KEY = 'forwardListChips';

  const on = () => !(wab.settings && wab.settings[KEY] === false); // default on
  const report = (ok, reason) => wab.reportStatus && wab.reportStatus(KEY, ok, reason || '');
  const idOf = (x) => {
    try {
      return x && x.id ? String(x.id.toString()) : '';
    } catch {
      return '';
    }
  };
  const serverOf = (chat) => (chat && chat.id && chat.id.server) || '';
  const isGroup = (chat) => serverOf(chat) === 'g.us';

  let Chat = null;
  let Label = null;
  let ctx = null; // the open forward dialog's state

  // ---------- reading WhatsApp ----------
  function fiberOf(node) {
    for (const k in node) if (k.startsWith('__reactFiber$')) return node[k];
    return null;
  }

  /** Selection, list props and forwarded messages behind a forward dialog, or null. */
  function readDialog(dialog) {
    const row = dialog.querySelector(SEL.row);
    if (!row) return null;
    let listProps = null;
    let msgs = null;
    let f = fiberOf(row);
    for (let d = 0; f && d < FIBER_DEPTH && !(listProps && msgs); d++, f = f.return) {
      const p = f.memoizedProps;
      if (!p || typeof p !== 'object') continue;
      const s = p.selections;
      if (!listProps && s && typeof s.setVal === 'function' && typeof s.getSelected === 'function') listProps = p;
      if (!msgs && Array.isArray(p.msgs) && p.msgs.length) msgs = p.msgs;
    }
    return listProps && msgs ? { listProps, sel: listProps.selections, msgs } : null;
  }

  function lists() {
    return Label.getModelsArray()
      // (`stale` is true on every label, active ones too — live 2026-11-19 — so it is not used)
      .filter((l) => LIST_TYPES.includes(l.type) && l.isActive !== false)
      .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));
  }

  /** The list's chats, most recent first (like WhatsApp's own list filter). */
  function members(label) {
    const id = String(label.id);
    return Chat.getModelsArray()
      .filter((c) => Array.isArray(c.labels) && c.labels.map(String).includes(id))
      .sort((a, b) => (b.t || 0) - (a.t || 0));
  }

  function canPick(chat, p) {
    const server = serverOf(chat);
    if (!server || server === 'broadcast' || server === 'newsletter') return false; // status, broadcast lists, channels
    if (chat.canSend === false) return false; // left groups, admin-only groups, blocked…
    try {
      if (p.excludeChat && idOf(p.excludeChat) === idOf(chat)) return false;
      if (typeof p.isDisabled === 'function' && p.isDisabled(chat)) return false;
      if (typeof p.chatFilter === 'function' && p.chatFilter(chat) === false) return false;
    } catch {
      return false;
    }
    return true;
  }

  // ---------- chip actions ----------
  function apply(fn) {
    ctx.applying = true;
    try {
      fn();
    } finally {
      ctx.applying = false;
    }
  }

  function limitNow() {
    const m = ctx.listProps.maxChats;
    if (typeof m === 'number' && m > 0) return m;
    return wab.forward && wab.forward.limit ? wab.forward.limit(ctx.msgs) : 5;
  }

  function activate(label) {
    const { sel, listProps: p } = ctx;
    const lid = String(label.id);
    const all = members(label);
    const limit = limitNow();
    const selected = sel.getSelected();
    let count = selected.length;
    let groups = selected.filter(isGroup).length;
    let added = 0;
    let full = 0;
    let cannot = 0;
    let oneGroup = 0;
    let source = false;
    for (const chat of all) {
      const id = idOf(chat);
      if (ctx.source.has(id)) {
        source = true;
        continue;
      }
      if (sel.getVal(chat) === true) {
        const cover = ctx.mine.get(id);
        if (cover) cover.add(lid); // ticked by another chip: share it; ticked by you: leave it
        continue;
      }
      if (!canPick(chat, p)) {
        cannot++;
        continue;
      }
      if (p.hasForwarded && isGroup(chat) && groups >= 1) {
        oneGroup++;
        continue;
      }
      if (count >= limit) {
        full++;
        continue;
      }
      apply(() => sel.setVal(chat, true));
      if (sel.getVal(chat) !== true) {
        cannot++;
        continue;
      }
      ctx.mine.set(id, new Set([lid]));
      count++;
      if (isGroup(chat)) groups++;
      added++;
    }
    ctx.active.add(lid);
    let msg = full || cannot || oneGroup
      ? 'Added ' + added + ' of ' + all.length + ' from “' + label.name + '”.'
      : 'Added ' + added + ' from “' + label.name + '”.';
    if (full) msg += ' Limit is ' + limit + ' chats.';
    if (oneGroup) msg += ' A forwarded message can go to only one group.';
    if (cannot) msg += ' ' + cannot + " can't be sent to.";
    if (source) msg += " The chat you're forwarding from is skipped.";
    setNote(msg);
  }

  function deactivate(label) {
    const lid = String(label.id);
    let removed = 0;
    let kept = 0;
    for (const [id, cover] of [...ctx.mine]) {
      if (!cover.delete(lid)) continue;
      if (cover.size) {
        kept++; // another switched-on list still covers it
        continue;
      }
      ctx.mine.delete(id);
      const chat = Chat.get(id);
      if (chat && ctx.sel.getVal(chat) === true) {
        apply(() => ctx.sel.setVal(chat, false));
        removed++;
      }
    }
    ctx.active.delete(lid);
    setNote(
      'Removed ' + removed + ' from “' + label.name + '”.' +
        (kept ? ' ' + kept + ' stay ticked: also in another list.' : '')
    );
  }

  /** A tick or untick you made yourself (not by a chip). */
  function onSelection(name, value) {
    if (!ctx || ctx.applying || typeof name !== 'string' || name.indexOf('@') < 0 || typeof value !== 'boolean') return;
    if (value) {
      if (!ctx.mine.has(name)) ctx.manual.add(name);
    } else {
      ctx.manual.delete(name);
      ctx.mine.delete(name); // you unticked it: no chip owns it any more
    }
  }

  // ---------- the chips row ----------
  function setNote(text) {
    if (!ctx || !ctx.note) return;
    ctx.note.textContent = text;
    ctx.note.hidden = !text;
  }

  function buildRow() {
    const wrap = document.createElement('div');
    wrap.className = 'wab-flc';
    const row = document.createElement('div');
    row.className = 'wab-flc-row';
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Your lists');
    for (const label of ctx.lists) {
      const n = members(label).length;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wab-flc-chip';
      b.dataset.wabList = String(label.id);
      b.setAttribute('aria-pressed', ctx.active.has(String(label.id)) ? 'true' : 'false');
      b.title = 'Tick every chat in “' + label.name + '”';
      const name = document.createElement('span');
      name.className = 'wab-flc-name';
      name.textContent = label.name;
      const count = document.createElement('span');
      count.className = 'wab-flc-count';
      count.textContent = String(n);
      b.append(name, count);
      if (!n) b.disabled = true;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!ctx) return;
        const id = String(label.id);
        if (ctx.active.has(id)) deactivate(label);
        else activate(label);
        b.setAttribute('aria-pressed', ctx.active.has(id) ? 'true' : 'false');
      });
      row.appendChild(b);
    }
    const note = document.createElement('div');
    note.className = 'wab-flc-note';
    note.setAttribute('aria-live', 'polite');
    note.hidden = true;
    wrap.append(row, note);
    return { wrap, note };
  }

  function mount(dialog, search, info) {
    const found = lists();
    if (!found.length) return; // no Lists: no row
    const source = new Set();
    for (const m of info.msgs) {
      try {
        const r = m.id && m.id.remote;
        if (r) source.add(String(r.toString()));
      } catch {
        /* ignore */
      }
    }
    ctx = {
      dialog,
      ...info,
      source,
      lists: found,
      active: new Set(), // list ids switched on
      mine: new Map(), // chat id -> Set(list ids) for chats a chip ticked
      manual: new Set(), // chat ids you ticked yourself
      applying: false,
      el: null,
      note: null,
    };
    for (const c of info.sel.getSelected()) ctx.manual.add(idOf(c)); // ticked before we arrived
    info.sel.on('all', onSelection);
    place(search);
  }

  function place(search) {
    if (!ctx.el) {
      const { wrap, note } = buildRow();
      ctx.el = wrap;
      ctx.note = note;
    }
    if (search.nextSibling !== ctx.el) search.after(ctx.el);
  }

  function unmount() {
    if (!ctx) return;
    try {
      ctx.sel.off('all', onSelection);
    } catch {
      /* ignore */
    }
    if (ctx.el) ctx.el.remove();
    ctx = null;
  }

  // ---------- watching for the dialog ----------
  let queued = false;
  function check() {
    queued = false;
    // WhatsApp may keep a closed dialog's element on the page: drop our state as soon as
    // it no longer holds a chat list (a new dialog gets new state, see readDialog below)
    if (ctx && (!ctx.dialog.isConnected || !on() || !ctx.dialog.querySelector(SEL.search))) unmount();
    if (!on() || !Chat || !Label) return;
    for (const dialog of document.querySelectorAll(SEL.dialog)) {
      const search = dialog.querySelector(SEL.search);
      if (!search) continue;
      const info = readDialog(dialog);
      if (ctx && ctx.dialog === dialog && (!info || info.sel === ctx.sel)) {
        place(search); // WhatsApp re-rendered the header: put the row back
        return;
      }
      if (!info) continue; // not a forward dialog (new chat, new group…) or not rendered yet
      unmount();
      mount(dialog, search, info);
      return;
    }
  }
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(check);
  }

  function start() {
    if (!wab.wa) return report(false, 'WhatsApp internals not available');
    wab.wa.ready
      .then(() => {
        const coll = wab.wa.get('WAWebCollections');
        Chat = coll && coll.Chat;
        Label = coll && coll.Label;
        if (!Chat || !Label || typeof Label.getModelsArray !== 'function') {
          return report(false, 'Lists not found in this WhatsApp version');
        }
        report(true);
        new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
        if (wab.onSettings) wab.onSettings(schedule);
        schedule();
      })
      .catch((err) => report(false, (err && err.message) || 'WhatsApp internals not available'));
  }
  start();
})();
