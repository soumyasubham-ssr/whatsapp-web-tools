/* WhatsApp Web Tools — F28 Editor sending (MAIN world). TASK-026.
 *
 * Requests from editor/editor.js (isolated world):
 *   { dir:'to-page', type:'editor-insert', reqId, text }  → puts the text into the open chat's message
 *        box (a synthetic paste into WhatsApp's Lexical editor — keeps line breaks, live 2026-11-20);
 *        nothing is sent, the user presses Enter.
 *   { dir:'to-page', type:'editor-chats', reqId }          → { chats:[{ id, name, group, canSend }], lists:[{ id, name, count, members }] }
 *   reply: { dir:'to-ext', type:'editor-reply', reqId, ok, text?, data? }
 * Action (bridge.js actions bridge): 'editorSend' { text, chatIds } — one chat at a time with
 *   WAWebSendTextMsgChatAction.sendTextMsgToChat(chat, text), a random 1–4 s gap before each next
 *   chat, progress + Cancel, and the first refusal or error stops the whole run (no retry).
 *   Owner's decision 2026-11-20 (PROJECT.md Decisions; ban risk accepted).
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.editorSendLoaded) return;
  wab.editorSendLoaded = true;

  const SEL = { compose: '#main footer [contenteditable="true"]' };
  const LIST_TYPES = [5, 4]; // 5 CUSTOM (your Lists), 4 PREDEFINED (Business labels) — TASK-025
  const GAP_MIN = 1000;
  const GAP_MAX = 4000;
  const MAX_TEXT = 65536;

  const reply = (reqId, ok, extra = {}) => window.postMessage({ source: 'wab', dir: 'to-ext', type: 'editor-reply', reqId, ok, ...extra }, location.origin);
  const coll = () => (wab.wa && wab.wa.get('WAWebCollections')) || null;
  const idOf = (c) => (c && c.id && c.id._serialized) || '';
  const serverOf = (c) => (c && c.id && c.id.server) || '';
  function nameOf(c) {
    try {
      return c.formattedTitle || c.name || (c.contact && (c.contact.name || c.contact.pushname)) || '+' + c.id.user;
    } catch {
      return idOf(c);
    }
  }
  /** Profile photo URL WhatsApp already has (no download triggered for thousands of chats). */
  function picOf(c) {
    try {
      const C = coll();
      const p = C && C.ProfilePicThumb && C.ProfilePicThumb.get(c.id);
      const u = (p && (p.eurl || p.previewEurl)) || '';
      return /^https:\/\//.test(u) ? u : '';
    } catch {
      return '';
    }
  }
  function canSend(c) {
    const s = serverOf(c);
    if (!s || s === 'broadcast' || s === 'newsletter' || s === 'status') return false;
    try {
      if (c.canSend === false) return false;
      if (c.isReadOnly) return false;
    } catch {
      /* assume yes */
    }
    return true;
  }

  // ---------- insert into the open chat ----------
  function insert(text) {
    const box = document.querySelector(SEL.compose);
    if (!box) return { ok: false, text: 'no chat is open' };
    box.focus();
    // caret to the end; keep what is already typed and add a line break before our text
    const sel = window.getSelection();
    const r = document.createRange();
    r.selectNodeContents(box);
    r.collapse(false);
    sel.removeAllRanges();
    sel.addRange(r);
    const had = box.innerText.replace(/\n/g, '').trim().length > 0;
    const dt = new DataTransfer();
    dt.setData('text/plain', (had ? '\n' : '') + text);
    box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    return { ok: true };
  }

  // ---------- chats and Lists for the picker ----------
  function chats() {
    const C = coll();
    if (!C || !C.Chat) return null;
    const list = C.Chat.getModelsArray()
      .filter((c) => {
        const s = serverOf(c);
        return s && s !== 'broadcast' && s !== 'status' && s !== 'newsletter';
      })
      .sort((a, b) => (b.t || 0) - (a.t || 0))
      .slice(0, 3000)
      .map((c) => ({ id: idOf(c), name: nameOf(c), group: serverOf(c) === 'g.us', canSend: canSend(c), pic: picOf(c), num: serverOf(c) === 'c.us' ? String(c.id.user || '') : '' }));
    let lists = [];
    try {
      if (C.Label) {
        const all = C.Chat.getModelsArray();
        lists = C.Label.getModelsArray()
          .filter((l) => LIST_TYPES.includes(l.type) && l.isActive !== false)
          .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0))
          .map((l) => {
            const id = String(l.id);
            const members = all
              .filter((c) => Array.isArray(c.labels) && c.labels.map(String).includes(id))
              .sort((a, b) => (b.t || 0) - (a.t || 0))
              .map(idOf);
            return { id, name: String(l.name || 'List'), count: members.length, members };
          })
          .filter((l) => l.count > 0);
      }
    } catch {
      lists = [];
    }
    return { chats: list, lists };
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.source !== 'wab' || d.dir !== 'to-page') return;
    if (d.type === 'editor-insert') {
      try {
        const r = insert(String(d.text || '').slice(0, MAX_TEXT));
        reply(d.reqId, r.ok, { text: r.text || '' });
      } catch (err) {
        reply(d.reqId, false, { text: (err && err.message) || 'failed' });
      }
    } else if (d.type === 'editor-chats') {
      try {
        const data = chats();
        if (data) reply(d.reqId, true, { data });
        else reply(d.reqId, false, { text: "WhatsApp's chat list isn't ready" });
      } catch (err) {
        reply(d.reqId, false, { text: (err && err.message) || 'failed' });
      }
    }
  });

  // ---------- paced sending ----------
  const debug = (() => {
    try {
      return localStorage.getItem('wabDebug') === '1';
    } catch {
      return false;
    }
  })();
  const wait = (ms, signal) =>
    new Promise((res, rej) => {
      const t = setTimeout(res, ms);
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          rej(new Error('Cancelled'));
        },
        { once: true }
      );
    });
  let running = false;

  async function editorSend(opts, { progress, signal }) {
    const text = String((opts && opts.text) || '');
    const ids = Array.isArray(opts && opts.chatIds) ? [...new Set(opts.chatIds.map(String))] : [];
    const cap = Math.max(5, Math.min(50, Number(wab.settings && wab.settings.forwardMax) || 20));
    if (!text.trim()) throw new Error('nothing to send');
    if (text.length > MAX_TEXT) throw new Error('the text is too long for one message');
    if (!ids.length) throw new Error('no chats chosen');
    if (ids.length > cap) throw new Error(`more than ${cap} chats`);
    if (running) throw new Error('another send is still running');
    const C = coll();
    const mod = wab.wa && wab.wa.get('WAWebSendTextMsgChatAction');
    if (!C || !C.Chat || !mod || typeof mod.sendTextMsgToChat !== 'function') throw new Error("WhatsApp's send function was not found");
    running = true;
    try {
      const total = ids.length;
      progress(0, total, `Sending 1 of ${total}`);
      for (let i = 0; i < total; i++) {
        if (signal.aborted) throw new Error('Cancelled');
        if (i > 0) {
          const gap = GAP_MIN + Math.random() * (GAP_MAX - GAP_MIN);
          if (debug) console.info('[wab] editorSend gap', Math.round(gap), 'ms before chat', i + 1);
          await wait(gap, signal);
        }
        const chat = C.Chat.get(ids[i]);
        if (!chat) throw new Error(`Stopped at ${i + 1} of ${total}: chat not found`);
        if (!canSend(chat)) throw new Error(`Stopped at ${i + 1} of ${total}: can't send to ${nameOf(chat)}`);
        let res;
        try {
          res = await mod.sendTextMsgToChat(chat, text);
        } catch (err) {
          throw new Error(`Stopped at ${i + 1} of ${total}: ${(err && err.message) || 'WhatsApp refused the message'}`);
        }
        // some builds resolve with { messageSendResult: 'OK' | 'ERROR_…' }
        const r = res && (res.messageSendResult || (Array.isArray(res) && res[1] && res[1].messageSendResult));
        if (r && String(r) !== 'OK') throw new Error(`Stopped at ${i + 1} of ${total}: ${r}`);
        progress(i + 1, total, `Sent ${i + 1} of ${total}`);
      }
      return `Sent to ${total} ${total === 1 ? 'chat' : 'chats'}`;
    } finally {
      running = false;
    }
  }

  const register = () => wab.onAction && wab.onAction('editorSend', editorSend);
  if (wab.onAction) register();
  else document.addEventListener('DOMContentLoaded', register);
})();
