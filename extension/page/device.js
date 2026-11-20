/* WhatsApp Web Tools — F7: show the device a message was sent from (MAIN world).
 * TASK-008, fixed in BUG-002.
 *
 * Message rows in the open chat carry data-id. In WhatsApp 2.3000.105515…
 * data-id is just the message id ("A597…", "3EB0…"); older builds used
 * "<fromMe>_<chatId>_<msgId>[_<participant>]". Both forms are accepted.
 *
 * The device comes from WhatsApp's own message model (verified live
 * 2026-11-18): msg.senderWithDevice.device is undefined/0 for the sender's
 * primary phone and > 0 for a linked device (WhatsApp Web / Desktop). The id
 * format then tells Android from iPhone. Without senderWithDevice (e.g. your
 * own messages) we fall back to the id format alone.
 *
 * Labels are shown for all visible messages, received and your own.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.deviceLoaded) return;
  wab.deviceLoaded = true;

  const KEY = 'showDevice';

  // ---- WhatsApp DOM hooks (update here when WhatsApp changes its page) ----
  const SEL = {
    main: '#main',
    row: '[data-id]',
    meta: '[data-testid="msg-meta"]', // the visible time + ticks
    spacer: 'span[aria-hidden="true"]', // WhatsApp's hidden room for the time (BUG-009)
  };
  // The bubble's time ("14:05", "2:05 pm"): a leaf span with only that text.
  const TIME_RE = /^\d{1,2}[:.]\d{2}(\s?[ap]\.?\s?m\.?)?$/i;

  const enabled = () => !(wab.settings && wab.settings[KEY] === false); // default on

  /** data-id → bare message id ("A597…"), or '' for things that aren't messages. */
  function msgIdFromDataId(v) {
    if (!v) return '';
    const parts = v.split('_');
    if (parts[0] === 'true' || parts[0] === 'false') {
      if (parts.length < 3) return '';
      if (/@(newsletter|broadcast)$/.test(parts[1])) return ''; // channels / status
      return parts[2];
    }
    return /^[A-Za-z0-9]{12,40}$/.test(v) ? v : '';
  }

  /* Detection rule — the ONE place it lives.
   *   sender device number > 0               → linked device: Web / Desktop
   *   device 0 / none, id "3A" + 18 hex       → iPhone
   *   device 0 / none, id 32 hex              → Android
   *   device 0 known, other id                → "Phone"
   *   no device info: id starts "3EB0"        → Web / Desktop (WhatsApp Web ids)
   *   anything else (system ids, …)           → no label
   */
  function deviceOf(id, device) {
    if (typeof device === 'number' && device > 0) return 'web';
    if (/^3A[0-9A-F]{18}$/i.test(id)) return 'iphone';
    if (/^[0-9A-F]{32}$/i.test(id)) return 'android';
    if (/^3EB0[0-9A-F]+$/i.test(id)) return device === 0 ? 'phone' : 'web';
    if (device === 0) return 'phone';
    return null;
  }

  // Message models by bare id, so a row's data-id can be looked up.
  let Msg = null;
  let index = new Map();
  let indexedCount = -1;
  function modelFor(id) {
    if (!Msg) return null;
    try {
      const arr = Msg.getModelsArray();
      if (arr.length !== indexedCount) {
        index = new Map();
        for (const m of arr) if (m && m.id && m.id.id) index.set(m.id.id, m);
        indexedCount = arr.length;
      }
      return index.get(id) || null;
    } catch {
      return null;
    }
  }

  function deviceForRow(id) {
    const m = modelFor(id);
    if (m) {
      const t = String(m.type || '');
      if (!t || t === 'revoked' || t === 'e2e_notification' || t === 'gp2' || t === 'notification_template') return null;
      if (m.id.remote && /@(newsletter|broadcast)$/.test(String(m.id.remote._serialized || m.id.remote))) return null;
      const s = m.senderWithDevice;
      let device;
      if (s) device = typeof s.device === 'number' ? s.device : 0;
      return deviceOf(id, device);
    }
    return deviceOf(id, undefined);
  }

  const PHONE =
    '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/></svg>';
  const COMPUTER =
    '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/></svg>';
  const LABELS = {
    android: { icon: PHONE, text: 'Android' },
    iphone: { icon: PHONE, text: 'iPhone' },
    phone: { icon: PHONE, text: 'Phone' },
    web: { icon: COMPUTER, text: 'Web/Desktop' },
  };

  function findTime(row) {
    const spans = row.querySelectorAll('span');
    for (let i = spans.length - 1; i >= 0; i--) {
      const s = spans[i];
      if (s.childElementCount === 0 && TIME_RE.test((s.textContent || '').trim()) && !s.closest('.wab-device')) return s;
    }
    return null;
  }

  function labelFor(kind) {
    const l = LABELS[kind];
    const el = document.createElement('span');
    el.className = 'wab-device';
    el.dataset.device = kind;
    el.title = 'Sent from ' + l.text;
    el.innerHTML = l.icon; // static markup only
    const t = document.createElement('span');
    t.textContent = l.text;
    el.appendChild(t);
    return el;
  }

  /* BUG-009: WhatsApp keeps room for the time at the end of the message text with a
   * hidden copy of it (inspected live 2026-11-19): an aria-hidden inline-flex span
   * after the text holding zero-height copies of the meta items, e.g. "3:44 pm".
   * The real time block floats over that room. Our label widens the real block
   * only, so on short messages it slid over the text. Put an invisible copy of
   * the label into the same spacer, right before the time copy, so the room grows
   * by exactly the label's width. */
  function reserveSpace(row, time, kind) {
    const text = (time.textContent || '').trim();
    const meta = time.closest(SEL.meta);
    for (const s of row.querySelectorAll(SEL.spacer)) {
      if (s.closest('.wab-device') || (meta && meta.contains(s))) continue;
      const copy = [...s.querySelectorAll('span')].find(
        (x) => x.childElementCount === 0 && (x.textContent || '').trim() === text
      );
      if (!copy || !copy.parentElement) continue;
      const ghost = labelFor(kind);
      ghost.classList.add('wab-device-ghost');
      ghost.removeAttribute('title');
      ghost.setAttribute('aria-hidden', 'true');
      copy.parentElement.insertBefore(ghost, copy);
      return;
    }
  }

  function render() {
    if (!enabled()) {
      document.querySelectorAll('.wab-device').forEach((n) => n.remove());
      return;
    }
    const main = document.querySelector(SEL.main);
    if (!main) return;
    for (const row of main.querySelectorAll(SEL.row)) {
      const shown = row.querySelector('.wab-device:not(.wab-device-ghost)');
      if (shown) {
        // never twice; but put the room back if WhatsApp re-rendered its spacer (BUG-009)
        if (!row.querySelector('.wab-device-ghost')) {
          const t = findTime(row);
          if (t) reserveSpace(row, t, shown.dataset.device);
        }
        continue;
      }
      if (row.parentElement && row.parentElement.closest(SEL.row)) continue; // nested data-id: outer row only
      const id = msgIdFromDataId(row.getAttribute('data-id'));
      const kind = id && deviceForRow(id);
      if (!kind) continue;
      const time = findTime(row);
      if (!time || !time.parentElement) continue; // no time (system message…) → no label
      time.parentElement.insertBefore(labelFor(kind), time);
      reserveSpace(row, time, kind);
    }
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      try {
        render();
      } catch (err) {
        console.warn('[wab] device labels failed', err);
      }
    });
  }

  function start() {
    wab.onSettings && wab.onSettings(schedule);
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    schedule();
  }

  // Works without internals too (id rule only); with them, uses the sender's device number.
  if (wab.wa && wab.wa.ready) {
    wab.wa.ready.then(
      () => {
        try {
          const coll = wab.wa.get('WAWebCollections');
          Msg = coll && coll.Msg && typeof coll.Msg.getModelsArray === 'function' ? coll.Msg : null;
        } catch {
          Msg = null;
        }
        start();
      },
      () => start()
    );
  } else if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);

  wab.device = { msgIdFromDataId, deviceOf }; // for tests / debugging
})();
