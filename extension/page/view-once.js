/* WhatsApp Web Tools — F11: keep view-once messages (MAIN world). TASK-021.
 *
 * While `keepViewOnce` is on, every incoming view-once photo / video / voice
 * message that reaches WhatsApp Web is downloaded right away with WhatsApp's own
 * downloader (the same call F12 uses, see page/deleted.js and BUG-008) and kept
 * in IndexedDB 'wab' → 'deletedMedia' with kind 'view-once' (one shared store,
 * one 200 MB / 300 item cap, cleared by the same panel action).
 * The bubble gets a line "View-once · kept" with View (our own viewer) and Download.
 *
 * Opening is never reported: we don't call WhatsApp's open/markPlayed path
 * (a view-once counts as opened when its ack becomes PLAYED — WAWebViewOnceState,
 * read live 2026-11-19), only the media download, which sends nothing.
 *
 * If WhatsApp Web did not receive the media keys (WhatsApp may keep view-once
 * media for the phone only), the line says so instead.
 * Fails open: store or downloader missing → reported unavailable.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.viewOnceLoaded) return;
  wab.viewOnceLoaded = true;

  const KEY = 'keepViewOnce';
  const TAG = '[wab]';
  const TYPES = new Set(['image', 'video', 'ptt', 'audio']);
  const MAX_FILE = 100 * 1024 * 1024;
  const MAX_BYTES = 200 * 1024 * 1024; // shared with F12
  const MAX_ITEMS = 300;
  const DOWNLOAD_TIMEOUT = 120000;
  const DB_NAME = 'wab';
  const DB_VERSION = 2; // same as page/deleted.js
  const STORE = 'deletedMedia';
  const ID_PREFIX = 'vo_'; // keeps view-once rows apart from deleted-media rows (keyed by message id)

  // ---- WhatsApp DOM hooks (update here when WhatsApp changes its page) ----
  const SEL = {
    main: '#main',
    row: '[data-id]',
  };

  const enabled = () => !!(wab.settings && wab.settings[KEY]); // default off
  const str = (v) => (typeof v === 'string' ? v : '');
  const idOf = (x) => {
    try {
      if (!x) return '';
      if (typeof x === 'string') return x;
      return String(x._serialized || x.toString() || '');
    } catch {
      return '';
    }
  };
  const bareId = (msg) => {
    try {
      return msg && msg.id && msg.id.id ? String(msg.id.id) : '';
    } catch {
      return '';
    }
  };
  function msgIdFromDataId(v) {
    if (!v) return '';
    const parts = v.split('_');
    if (parts[0] === 'true' || parts[0] === 'false') return parts.length >= 3 ? parts[2] : '';
    return /^[A-Za-z0-9]{12,40}$/.test(v) ? v : '';
  }

  // ---- IndexedDB (shared with page/deleted.js) ----
  let dbPromise = null;
  function db() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('deleted')) d.createObjectStore('deleted', { keyPath: 'id' });
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return dbPromise;
  }
  async function tx(mode, fn) {
    const d = await db();
    if (!d) return null;
    return new Promise((resolve, reject) => {
      try {
        const t = d.transaction(STORE, mode);
        let out = null;
        const req = fn(t.objectStore(STORE));
        if (req) req.onsuccess = () => (out = req.result);
        t.oncomplete = () => resolve(out);
        t.onerror = () => reject(t.error || new Error('IndexedDB error'));
        t.onabort = () => reject(t.error || new Error('IndexedDB aborted'));
      } catch (err) {
        reject(err);
      }
    });
  }
  /** Oldest rows (deleted media or view-once) go first until the shared cap fits. */
  async function enforceCap() {
    const rows = (await tx('readonly', (st) => st.getAll())) || [];
    let items = rows.length;
    let bytes = rows.reduce((s, r) => s + (Number(r.bytes) || 0), 0);
    if (items <= MAX_ITEMS && bytes <= MAX_BYTES) return;
    rows.sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
    const drop = [];
    for (const r of rows) {
      if (items <= MAX_ITEMS && bytes <= MAX_BYTES) break;
      drop.push(r.id);
      items--;
      bytes -= Number(r.bytes) || 0;
    }
    await tx('readwrite', (st) => {
      drop.forEach((id) => st.delete(id));
      return null;
    });
    for (const id of drop) if (id.startsWith(ID_PREFIX)) markGone(id.slice(ID_PREFIX.length));
  }

  // ---- kept view-once messages ----
  // msgId -> { id, type, mime, chatId, sender, t, state: 'loading'|'ok'|'nokeys'|'gone'|'failed', reason }
  const kept = new Map();
  const memBlobs = new Map(); // id -> Blob when IndexedDB is full
  let downloader = null;
  const NOOP_QPL = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => NOOP_QPL) }); // BUG-008

  function markGone(id) {
    const r = kept.get(id);
    if (r && r.state === 'ok') {
      r.state = 'gone';
      scheduleRender();
    }
  }

  async function loadKept() {
    try {
      const rows = (await tx('readonly', (st) => st.getAll())) || [];
      for (const r of rows) {
        if (!r || r.kind !== 'view-once' || !String(r.id).startsWith(ID_PREFIX)) continue;
        const id = String(r.id).slice(ID_PREFIX.length);
        if (!kept.has(id)) kept.set(id, { id, type: r.type, mime: r.mime, chatId: r.chatId, sender: r.sender, t: r.t, state: 'ok' });
      }
    } catch {
      /* start empty */
    }
  }

  function senderName(author) {
    try {
      const coll = wab.wa.get('WAWebCollections');
      const ct = coll && coll.Contact && coll.Contact.get && coll.Contact.get(author);
      const n = ct && (ct.name || ct.pushname || ct.verifiedName || ct.notifyName);
      if (n) return String(n);
    } catch {
      /* fall through */
    }
    return String(author || '').split('@')[0].split(':')[0];
  }

  const isViewOnce = (msg) => !!(msg && (msg.isViewOnce || /^view_?once/i.test(String(msg.type || ''))));

  function consider(msg) {
    if (!enabled() || !isViewOnce(msg)) return;
    try {
      if (!msg.id || msg.id.fromMe) return; // your own view-once: ignore
      const type = String(msg.type || '');
      if (!TYPES.has(type)) return;
      const id = bareId(msg);
      if (!id) return;
      const prev = kept.get(id);
      if (prev && prev.state !== 'nokeys' && prev.state !== 'failed') return;
      const directPath = str(msg.directPath);
      const mediaKey = str(msg.mediaKey);
      const rec = {
        id,
        type,
        mime: str(msg.mimetype) || { image: 'image/jpeg', video: 'video/mp4', ptt: 'audio/ogg', audio: 'audio/mpeg' }[type],
        chatId: idOf(msg.id.remote) || idOf(msg.from),
        author: idOf(msg.author) || idOf(msg.from),
        t: Number(msg.t) || 0,
        state: 'loading',
      };
      rec.sender = senderName(rec.author);
      if (!directPath || !mediaKey) {
        rec.state = 'nokeys'; // may still arrive (change:directPath / change:mediaKey)
        kept.set(id, rec);
        scheduleRender();
        return;
      }
      if (!downloader) {
        rec.state = 'failed';
        rec.reason = 'downloader missing';
        kept.set(id, rec);
        scheduleRender();
        return;
      }
      if ((Number(msg.size) || 0) > MAX_FILE) {
        rec.state = 'failed';
        rec.reason = 'larger than 100 MB';
        kept.set(id, rec);
        scheduleRender();
        return;
      }
      kept.set(id, rec);
      scheduleRender();
      download(rec, {
        directPath,
        mediaKey,
        encFilehash: str(msg.encFilehash),
        filehash: str(msg.filehash),
        type,
        mimetype: str(msg.mimetype) || rec.mime,
        mediaKeyTimestamp: msg.mediaKeyTimestamp,
      });
    } catch (err) {
      console.warn(TAG, 'view-once check failed', err);
    }
  }

  async function download(rec, keys) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), DOWNLOAD_TIMEOUT);
      let data;
      try {
        data = await downloader.downloadAndMaybeDecrypt({ ...keys, signal: ctrl.signal, downloadQpl: NOOP_QPL });
      } finally {
        clearTimeout(timer);
      }
      if (!data) throw new Error('empty download');
      const blob = data instanceof Blob ? data : new Blob([data], { type: rec.mime });
      if (!blob.size) throw new Error('empty download');
      if (blob.size > MAX_FILE) throw new Error('larger than 100 MB');
      try {
        await tx('readwrite', (st) =>
          st.put({
            id: ID_PREFIX + rec.id,
            kind: 'view-once',
            blob,
            mime: rec.mime,
            bytes: blob.size,
            savedAt: Date.now(),
            type: rec.type,
            chatId: rec.chatId,
            sender: rec.sender,
            t: rec.t,
          })
        );
        await enforceCap();
      } catch (err) {
        console.warn(TAG, 'view-once kept for this page only (storage)', err);
        memBlobs.set(rec.id, blob);
      }
      rec.state = 'ok';
    } catch (err) {
      console.warn(TAG, 'view-once media not kept:', (err && err.message) || err);
      rec.state = 'failed';
      rec.reason = String((err && err.message) || err);
    }
    scheduleRender();
  }

  async function readBlob(id) {
    if (memBlobs.has(id)) return memBlobs.get(id);
    try {
      const r = await tx('readonly', (st) => st.get(ID_PREFIX + id));
      return r && r.blob instanceof Blob ? r.blob : null;
    } catch {
      return null;
    }
  }

  // ---- file names ----
  const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a' };
  const pad = (n) => String(n).padStart(2, '0');
  function fileName(rec) {
    const base = String(rec.mime || '').split(';')[0].trim().toLowerCase();
    const ext = EXT[base] || (base.split('/')[1] || 'bin').replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
    const d = new Date(rec.t ? rec.t * 1000 : Date.now());
    const when = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
    const who = String(rec.sender || 'unknown').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, '_').slice(0, 40) || 'unknown';
    return `view-once_${who}_${when}.${ext}`;
  }
  const LABEL = { image: 'photo', video: 'video', ptt: 'voice message', audio: 'audio' };

  // ---- viewer (own modal: focus trap, Escape closes) ----
  let viewer = null;
  function closeViewer() {
    if (!viewer) return;
    const { back, url, opener } = viewer;
    viewer = null;
    back.remove();
    URL.revokeObjectURL(url);
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }
  async function openViewer(rec, opener) {
    closeViewer();
    const blob = await readBlob(rec.id);
    if (!blob) {
      rec.state = 'gone';
      scheduleRender();
      return;
    }
    const url = URL.createObjectURL(blob);
    const back = document.createElement('div');
    back.className = 'wab-modal-back wab-vo-back';
    const box = document.createElement('div');
    box.className = 'wab-modal wab-vo-viewer';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', `View-once ${LABEL[rec.type] || 'media'} from ${rec.sender || 'unknown'}`);
    const h = document.createElement('h2');
    h.className = 'wab-modal-title';
    h.textContent = `View-once ${LABEL[rec.type] || 'media'} · ${rec.sender || ''}`;
    let media;
    if (rec.type === 'image') {
      media = document.createElement('img');
      media.alt = 'View-once photo';
    } else if (rec.type === 'video') {
      media = document.createElement('video');
      media.controls = true;
      media.playsInline = true;
      media.autoplay = true;
    } else {
      media = document.createElement('audio');
      media.controls = true;
      media.autoplay = true;
    }
    media.className = 'wab-vo-media wab-vo-' + rec.type;
    media.src = url;
    const actions = document.createElement('div');
    actions.className = 'wab-modal-actions';
    const dl = document.createElement('a');
    dl.className = 'wab-modal-btn';
    dl.href = url;
    dl.download = fileName(rec);
    dl.textContent = 'Download';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'wab-modal-btn wab-modal-primary';
    close.textContent = 'Close';
    close.addEventListener('click', closeViewer);
    actions.append(dl, close);
    box.append(h, media, actions);
    back.appendChild(box);
    back.addEventListener('mousedown', (e) => {
      if (e.target === back) closeViewer();
    });
    back.addEventListener('keydown', (e) => {
      e.stopPropagation(); // keep WhatsApp's shortcuts out
      if (e.key === 'Escape') {
        e.preventDefault();
        closeViewer();
      } else if (e.key === 'Tab') {
        const f = [...box.querySelectorAll('a[href], button, video, audio')];
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          f[f.length - 1].focus();
        } else if (!e.shiftKey && i === f.length - 1) {
          e.preventDefault();
          f[0].focus();
        }
      }
    });
    document.body.appendChild(back);
    viewer = { back, url, opener };
    close.focus({ preventScroll: true });
  }

  async function downloadNow(rec) {
    const blob = await readBlob(rec.id);
    if (!blob) {
      rec.state = 'gone';
      scheduleRender();
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName(rec);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  // ---- in-chat line ----
  const stop = (e) => e.stopPropagation();
  function stateKey(rec) {
    return rec.state;
  }
  function buildLine(rec) {
    const box = document.createElement('div');
    box.className = 'wab-vo-box wab-vo-' + rec.state;
    box.dataset.wabState = stateKey(rec);
    const note = document.createElement('span');
    note.className = 'wab-vo-note';
    if (rec.state === 'ok') note.textContent = 'View-once · kept';
    else if (rec.state === 'loading') note.textContent = 'View-once · keeping…';
    else if (rec.state === 'nokeys') note.textContent = 'View-once · WhatsApp Web did not receive this media';
    else if (rec.state === 'gone') note.textContent = 'View-once · no longer available';
    else note.textContent = 'View-once · could not be kept';
    if (rec.reason) note.title = rec.reason;
    box.appendChild(note);
    if (rec.state === 'ok') {
      const view = document.createElement('button');
      view.type = 'button';
      view.className = 'wab-vo-btn';
      view.textContent = 'View';
      view.addEventListener('click', (e) => {
        stop(e);
        openViewer(rec, view);
      });
      const dl = document.createElement('button');
      dl.type = 'button';
      dl.className = 'wab-vo-btn';
      dl.textContent = 'Download';
      dl.addEventListener('click', (e) => {
        stop(e);
        downloadNow(rec);
      });
      box.append(view, dl);
    }
    box.addEventListener('mousedown', stop);
    box.addEventListener('click', stop);
    return box;
  }

  function render() {
    if (!enabled()) {
      document.querySelectorAll('.wab-vo-box').forEach((n) => n.remove());
      return;
    }
    const main = document.querySelector(SEL.main);
    if (!main) return;
    for (const row of main.querySelectorAll(SEL.row)) {
      if (row.parentElement && row.parentElement.closest(SEL.row)) continue; // outer row only
      const id = msgIdFromDataId(row.getAttribute('data-id'));
      const rec = id && kept.get(id);
      const box = row.querySelector(':scope > .wab-vo-box');
      if (!rec) {
        if (box) box.remove();
        continue;
      }
      if (box && box.dataset.wabState === stateKey(rec)) continue;
      const fresh = buildLine(rec);
      if (box) box.replaceWith(fresh);
      else row.appendChild(fresh);
    }
  }

  let scheduled = false;
  function scheduleRender() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      try {
        render();
      } catch (err) {
        console.warn(TAG, 'view-once marking failed', err);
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
    const [mod, prop] = (wa.HOOK_POINTS && wa.HOOK_POINTS.msgStore) || [];
    const coll = mod ? wa.get(mod) : null;
    const Msg = coll && coll[prop];
    if (!Msg || typeof Msg.on !== 'function') return unavailable('Message store not found in this WhatsApp version');
    try {
      const [dm, dp] = (wa.HOOK_POINTS && wa.HOOK_POINTS.mediaDownload) || [];
      const m = dm ? wa.get(dm) : null;
      const d = m && m[dp];
      downloader = d && typeof d.downloadAndMaybeDecrypt === 'function' ? d : null;
    } catch {
      downloader = null;
    }
    if (!downloader) return unavailable('WhatsApp media downloader not found in this WhatsApp version');

    const each = (msg) => {
      try {
        consider(msg);
      } catch {
        /* ignore */
      }
    };
    const scanAll = () => {
      try {
        if (typeof Msg.getModelsArray === 'function') Msg.getModelsArray().forEach(each);
      } catch {
        /* ignore */
      }
    };
    Msg.on('add', each);
    // media fields can arrive after 'add' (decryption)
    Msg.on('change:directPath', each);
    Msg.on('change:mediaKey', each);

    wab.reportStatus && wab.reportStatus(KEY, true);
    loadKept().then(() => {
      scanAll(); // view-once messages already in the store
      scheduleRender();
    });
    // switching on: keep what is already loaded
    let wasOn = enabled();
    wab.onSettings &&
      wab.onSettings(() => {
        const now = enabled();
        if (now && !wasOn) scanAll();
        wasOn = now;
        scheduleRender();
      });
    new MutationObserver((muts) => {
      if (muts.every((m) => m.target.closest && m.target.closest('.wab-vo-box, .wab-vo-back'))) return;
      scheduleRender();
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (!wab.wa || !wab.wa.ready) return unavailable('Internals access layer missing');
  wab.wa.ready.then(
    () => {
      try {
        install();
      } catch (err) {
        console.warn(TAG, 'keep view-once setup failed', err);
        unavailable('Setup failed');
      }
    },
    (err) => unavailable(String((err && err.message) || err))
  );

  wab.viewOnce = { kept, isViewOnce, fileName }; // for tests / debugging
})();
