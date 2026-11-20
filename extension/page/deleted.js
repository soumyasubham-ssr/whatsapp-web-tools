/* WhatsApp Web Tools — F6: restore deleted messages (MAIN world). TASK-007, fixed in BUG-003/BUG-006.
 * F12 (TASK-013): also keeps the deleted media itself.
 *
 * We don't block WhatsApp's revoke handling (docs/WA_INTERNALS.md, F6). Instead:
 *  1. Keep a small in-memory copy of messages as they enter the message store
 *     (text/caption/type/author/time, a small thumbnail, and for media the
 *     fields WhatsApp needs to download it: directPath, mediaKey, hashes).
 *  2. When a message from someone else turns into type 'revoked', save the copy
 *     as "deleted" (memory + IndexedDB 'wab' → 'deleted', last MAX_SAVED, no
 *     media, no media keys) and show it in the chat: the bubble gets the
 *     `wab-deleted` class and our own block with the original text and a red
 *     "Deleted" note.
 *  3. F12: if `restoreDeletedMedia` is on and the message had media, download
 *     it with WhatsApp's own downloader (WAWebDownloadManager) and keep the
 *     blob in IndexedDB 'wab' → 'deletedMedia' (cap: MEDIA_MAX_BYTES or
 *     MEDIA_MAX_ITEMS, oldest removed first). Shown via object URLs, which are
 *     revoked when our blocks leave the page.
 *  4. Re-apply the marking whenever WhatsApp re-renders the chat (virtual list).
 *
 * Your own "delete for everyone" (id.fromMe) and view-once messages are never
 * restored. Toggle off → nothing new is recorded and our markings are removed
 * (saved copies stay and show again when switched back on).
 *
 * Fails open: store, events or downloader missing → reported unavailable,
 * WhatsApp untouched; a media failure falls back to the text restore.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.deletedLoaded) return;
  wab.deletedLoaded = true;

  const KEY = 'restoreDeleted';
  const MEDIA_KEY = 'restoreDeletedMedia';
  const CLEAR_KEY = 'clearDeletedStorage';
  const TAG = '[wab]';
  const MAX_CACHE = 5000; // in-memory copies of recent messages
  const MAX_SAVED = 1000; // deleted messages kept in IndexedDB
  const MAX_THUMB = 60000; // chars of base64 thumbnail kept in memory
  const MEDIA_MAX_FILE = 100 * 1024 * 1024; // larger media is not downloaded
  const MEDIA_MAX_BYTES = 200 * 1024 * 1024; // total kept media
  const MEDIA_MAX_ITEMS = 300;
  const DOWNLOAD_TIMEOUT = 120000; // ms
  const DB_NAME = 'wab';
  const DB_VERSION = 2; // 1: 'deleted' (TASK-007); 2: + 'deletedMedia' (TASK-013)
  const DB_STORE = 'deleted';
  const MEDIA_STORE = 'deletedMedia';

  // ---- WhatsApp DOM hooks (update here when WhatsApp changes its page) ----
  const SEL = {
    main: '#main',
    row: '[data-id]', // message rows: data-id = bare message id (2.3000.105515…) or "<fromMe>_<chat>_<id>…" (older)
  };

  /** data-id → bare message id, or ''. */
  function msgIdFromDataId(v) {
    if (!v) return '';
    const parts = v.split('_');
    if (parts[0] === 'true' || parts[0] === 'false') return parts.length >= 3 ? parts[2] : '';
    return /^[A-Za-z0-9]{12,40}$/.test(v) ? v : '';
  }
  /** Bare message id of a model ("A597…"); records and the DOM are keyed by this. */
  const bareId = (msg) => {
    try {
      return msg && msg.id && msg.id.id ? String(msg.id.id) : '';
    } catch {
      return '';
    }
  };

  const enabled = () => !!(wab.settings && wab.settings[KEY]); // default off
  const mediaEnabled = () => enabled() && !!(wab.settings && wab.settings[MEDIA_KEY] !== false); // default on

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
  const str = (v) => (typeof v === 'string' ? v : '');

  // ---- 1. copies of messages as they arrive ----
  const cache = new Map(); // msgId -> copy
  const MEDIA_TYPES = new Set(['image', 'video', 'sticker', 'document', 'audio', 'ptt', 'gif']);

  /** Fields WhatsApp's downloader needs (memory only, never saved) + display info. */
  function mediaOf(msg, type) {
    try {
      const directPath = str(msg.directPath);
      const mediaKey = str(msg.mediaKey);
      const info = {
        mimetype: str(msg.mimetype),
        size: Number(msg.size) || 0,
        filename: str(msg.filename),
        duration: Number(msg.duration) || 0,
        isGif: !!msg.isGif || type === 'gif',
      };
      const keys =
        directPath && mediaKey
          ? {
              directPath,
              mediaKey,
              encFilehash: str(msg.encFilehash),
              filehash: str(msg.filehash),
              // BUG-008: WhatsApp's downloader rejects calls without the real mimetype; it also wants
              // its own media type ('video' for GIFs) and the key timestamp, as its own calls pass
              type: str(msg.type) || (type === 'gif' ? 'video' : type),
              mimetype: str(msg.mimetype),
              mediaKeyTimestamp: msg.mediaKeyTimestamp,
            }
          : null;
      return { info, keys };
    } catch {
      return { info: null, keys: null };
    }
  }

  function copyOf(msg) {
    try {
      if (!msg || !msg.id || msg.id.fromMe) return null;
      const type = String(msg.type || '');
      if (!type || type === 'revoked') return null;
      if (msg.isViewOnce || type === 'view_once') return null; // TASK-021, not here
      const c = {
        id: bareId(msg),
        key: idOf(msg.id),
        chatId: idOf(msg.id.remote) || idOf(msg.from),
        type,
        text: type === 'chat' && typeof msg.body === 'string' ? msg.body : '',
        caption: typeof msg.caption === 'string' ? msg.caption : '',
        author: idOf(msg.author) || idOf(msg.from),
        t: Number(msg.t) || 0,
        thumb: '',
      };
      if (!c.id) return null;
      if (MEDIA_TYPES.has(type)) {
        const b = typeof msg.body === 'string' ? msg.body : '';
        if (b && b.length < MAX_THUMB && /^[A-Za-z0-9+/=]+$/.test(b.slice(0, 200))) c.thumb = b; // jpeg thumbnail
        const m = mediaOf(msg, type);
        if (m.info) c.mediaInfo = m.info;
        if (m.keys) c.mediaKeys = m.keys;
      }
      if (!c.text && !c.caption && !c.thumb && !MEDIA_TYPES.has(type)) return null; // nothing worth keeping
      return c;
    } catch {
      return null;
    }
  }

  function remember(msg) {
    const c = copyOf(msg);
    if (!c) return;
    const prev = cache.get(c.id);
    if (prev) {
      // fields can be cleared on the model later (e.g. during a revoke); keep what we had
      if (!c.mediaKeys && prev.mediaKeys) c.mediaKeys = prev.mediaKeys;
      if (!c.mediaInfo && prev.mediaInfo) c.mediaInfo = prev.mediaInfo;
      if (!c.thumb && prev.thumb) c.thumb = prev.thumb;
      if (!c.caption && prev.caption) c.caption = prev.caption;
      if (!c.text && prev.text) c.text = prev.text;
    }
    cache.delete(c.id);
    cache.set(c.id, c);
    if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  }

  // ---- 2. IndexedDB ----
  const deleted = new Map(); // msgId -> saved record
  const ignored = new Set(); // ids cleared from the panel in this page; never restored again

  let dbPromise = null;
  function db() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains(DB_STORE)) d.createObjectStore(DB_STORE, { keyPath: 'id' });
          if (!d.objectStoreNames.contains(MEDIA_STORE)) d.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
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

  /** Runs fn(store) in one transaction; resolves with fn's request result (or null) when it completes. */
  async function tx(storeName, mode, fn) {
    const d = await db();
    if (!d) return null;
    return new Promise((resolve, reject) => {
      try {
        const t = d.transaction(storeName, mode);
        let out = null;
        const req = fn(t.objectStore(storeName));
        if (req) req.onsuccess = () => (out = req.result);
        t.oncomplete = () => resolve(out);
        t.onerror = () => reject(t.error || new Error('IndexedDB error'));
        t.onabort = () => reject(t.error || new Error('IndexedDB aborted'));
      } catch (err) {
        reject(err);
      }
    });
  }

  async function loadSaved() {
    try {
      const rows = (await tx(DB_STORE, 'readonly', (st) => st.getAll())) || [];
      for (const r of rows) if (r && r.id && !deleted.has(r.id)) deleted.set(r.id, r);
    } catch {
      /* start empty */
    }
  }

  function stored(rec) {
    const { thumb, mediaKeys, ...rest } = rec; // never store media or its keys here
    return rest;
  }

  async function save(rec) {
    try {
      await tx(DB_STORE, 'readwrite', (st) => {
        st.put(stored(rec));
        const all = st.getAll();
        all.onsuccess = () => {
          const rows = all.result || [];
          if (rows.length <= MAX_SAVED) return;
          rows.sort((a, b) => (a.revokedAt || 0) - (b.revokedAt || 0));
          for (const r of rows.slice(0, rows.length - MAX_SAVED)) {
            st.delete(r.id);
            deleted.delete(r.id);
          }
        };
        return null;
      });
    } catch (err) {
      console.warn(TAG, 'saving deleted message failed', err);
    }
  }

  // ---- 3. deleted media (F12) ----
  const memBlobs = new Map(); // id -> Blob kept for this page only (storage full)
  const urls = new Map(); // id -> object URL in use by a block
  const loading = new Set(); // ids whose blob is being read from IndexedDB
  const fetching = new Set(); // ids being downloaded from WhatsApp right now
  let storageFull = false;
  let downloader = null;
  // Stand-in for WhatsApp's download performance logger: every method is a no-op (BUG-008)
  const NOOP_QPL = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => NOOP_QPL) });

  function findDownloader() {
    const wa = wab.wa;
    const [mod, prop] = (wa.HOOK_POINTS && wa.HOOK_POINTS.mediaDownload) || [];
    const m = mod ? wa.get(mod) : null;
    const dm = m && m[prop];
    return dm && typeof dm.downloadAndMaybeDecrypt === 'function' ? dm : null;
  }

  async function mediaUsage() {
    try {
      const rows = (await tx(MEDIA_STORE, 'readonly', (st) => st.getAll())) || [];
      return { items: rows.length, bytes: rows.reduce((s, r) => s + (Number(r.bytes) || 0), 0), rows };
    } catch {
      return { items: 0, bytes: 0, rows: [] };
    }
  }

  const fmtBytes = (n) =>
    n >= 1024 * 1024 ? (n / (1024 * 1024)).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B';

  let usageTimer = 0;
  function reportUsage() {
    clearTimeout(usageTimer);
    usageTimer = setTimeout(async () => {
      const u = await mediaUsage();
      const n = deleted.size;
      let text = `${n} deleted message${n === 1 ? '' : 's'} · media: ${u.items} item${u.items === 1 ? '' : 's'}, ${fmtBytes(u.bytes)} of 200 MB`;
      if (storageFull) text += ' · Storage full — new media is not kept after a reload';
      try {
        wab.reportInfo && wab.reportInfo(CLEAR_KEY, text);
      } catch {
        /* ignore */
      }
    }, 200);
  }

  /** Removes the oldest media until the store fits the cap. */
  async function enforceCap() {
    const u = await mediaUsage();
    if (u.items <= MEDIA_MAX_ITEMS && u.bytes <= MEDIA_MAX_BYTES) return;
    const rows = u.rows.sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
    let { items, bytes } = u;
    const drop = [];
    for (const r of rows) {
      if (items <= MEDIA_MAX_ITEMS && bytes <= MEDIA_MAX_BYTES) break;
      drop.push(r.id);
      items--;
      bytes -= Number(r.bytes) || 0;
    }
    await tx(MEDIA_STORE, 'readwrite', (st) => {
      drop.forEach((id) => st.delete(id));
      return null;
    });
    for (const id of drop) {
      const rec = deleted.get(id);
      if (rec && rec.mediaState === 'ok') {
        rec.mediaState = 'gone';
        save(rec);
      }
    }
  }

  // Media writes, cap checks and clearing run one after another, so the cap holds
  // when many deletes arrive at once.
  let mediaQueue = Promise.resolve();
  function queued(fn) {
    const p = mediaQueue.then(fn);
    mediaQueue = p.catch(() => {});
    return p;
  }

  async function storeBlob(id, blob) {
    try {
      await queued(async () => {
        await tx(MEDIA_STORE, 'readwrite', (st) => st.put({ id, blob, mime: blob.type, bytes: blob.size, savedAt: Date.now() }));
        await enforceCap();
      });
      storageFull = false;
      return true;
    } catch (err) {
      const quota = err && (err.name === 'QuotaExceededError' || /quota/i.test(String(err.message || '')));
      if (quota) storageFull = true;
      console.warn(TAG, quota ? 'storage full, deleted media kept for this page only' : 'saving deleted media failed', err);
      return false;
    }
  }

  async function readBlob(id) {
    if (memBlobs.has(id)) return memBlobs.get(id);
    try {
      const r = await tx(MEDIA_STORE, 'readonly', (st) => st.get(id));
      return r && r.blob instanceof Blob ? r.blob : null;
    } catch {
      return null;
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

  /** Base mime (no parameters), with WhatsApp's usual types per message type. */
  function mimeFor(rec) {
    const m = ((rec.mediaInfo && rec.mediaInfo.mimetype) || '').split(';')[0].trim().toLowerCase();
    if (m) return m;
    return { image: 'image/jpeg', sticker: 'image/webp', video: 'video/mp4', gif: 'video/mp4', ptt: 'audio/ogg', audio: 'audio/mpeg' }[rec.type] || 'application/octet-stream';
  }

  async function fetchMedia(rec, keys) {
    const id = rec.id;
    fetching.add(id);
    try {
      const size = (rec.mediaInfo && rec.mediaInfo.size) || 0;
      if (size > MEDIA_MAX_FILE) throw new Error('larger than 100 MB');
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), DOWNLOAD_TIMEOUT);
      let data;
      try {
        // BUG-008: `downloadQpl` (WhatsApp's performance logger) is required; a no-op stand-in works
        const mimetype = keys.mimetype || (rec.mediaInfo && rec.mediaInfo.mimetype) || mimeFor(rec);
        data = await downloader.downloadAndMaybeDecrypt({ ...keys, mimetype, signal: ctrl.signal, downloadQpl: NOOP_QPL });
      } finally {
        clearTimeout(timer);
      }
      if (!data) throw new Error('empty download');
      const full = (rec.mediaInfo && rec.mediaInfo.mimetype) || mimeFor(rec);
      const blob = data instanceof Blob ? data : new Blob([data], { type: full });
      if (!blob.size) throw new Error('empty download');
      if (blob.size > MEDIA_MAX_FILE) throw new Error('larger than 100 MB');
      if (!(await storeBlob(id, blob))) memBlobs.set(id, blob);
      rec.mediaState = 'ok';
      rec.mediaBytes = blob.size;
    } catch (err) {
      console.warn(TAG, 'deleted media not available:', (err && err.message) || err);
      rec.mediaState = 'gone';
    }
    fetching.delete(id);
    if (deleted.get(id) !== rec) {
      // cleared from the panel while downloading → don't leave the blob behind
      memBlobs.delete(id);
      queued(() => tx(MEDIA_STORE, 'readwrite', (st) => st.delete(id))).catch(() => {});
      return;
    }
    {
      save(rec);
      scheduleRender();
      reportUsage();
    }
  }

  // ---- 4. revoke handling ----
  function onRevoked(msg) {
    if (!enabled()) return;
    try {
      if (!msg || !msg.id || msg.id.fromMe || msg.type !== 'revoked') return;
      const id = bareId(msg);
      if (!id || deleted.has(id) || ignored.has(id)) return;
      // BUG-006: on "delete for everyone" WhatsApp changes the model's id to the
      // revoke notice's id; the original id is kept in protocolMessageKey.id.
      const pk = msg.protocolMessageKey;
      const origId = pk && pk.id ? String(pk.id) : '';
      const a = origId ? cache.get(origId) : null; // the original copy, taken before the revoke
      const b = cache.get(id);
      if (!a && !b) return; // original never seen → nothing to restore
      const c = { ...(b || {}), ...(a || {}) };
      if (!c.mediaKeys && b && b.mediaKeys) c.mediaKeys = b.mediaKeys;
      const rt = Number(msg.revokeTimestamp) || 0;
      // saved under the current id: that is the row's data-id now
      const rec = { ...c, id, originalId: c.id, revokedAt: rt ? rt * 1000 : Date.now() };
      delete rec.mediaKeys;
      if (MEDIA_TYPES.has(rec.type) && mediaEnabled()) {
        rec.sender = senderName(rec.author);
        if (c.mediaKeys && downloader) {
          rec.mediaState = 'loading';
          fetchMedia(rec, c.mediaKeys);
        } else {
          rec.mediaState = 'gone';
        }
      }
      deleted.set(id, rec);
      save(rec);
      reportUsage();
      scheduleRender();
    } catch (err) {
      console.warn(TAG, 'handling deleted message failed', err);
    }
  }

  // ---- 5. DOM marking ----
  const MEDIA_LABEL = { image: 'Photo', video: 'Video', sticker: 'Sticker', document: 'Document', audio: 'Audio', ptt: 'Voice message', gif: 'GIF' };
  const EXT = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/3gpp': '3gp',
    'video/quicktime': 'mov', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr',
    'application/pdf': 'pdf',
  };

  function timeText(ms) {
    try {
      return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  const pad = (n) => String(n).padStart(2, '0');
  function fileName(rec) {
    const fromDoc = (rec.mediaInfo && rec.mediaInfo.filename) || '';
    const dot = fromDoc.lastIndexOf('.');
    const mime = mimeFor(rec);
    let ext = dot > 0 && dot < fromDoc.length - 1 ? fromDoc.slice(dot + 1) : EXT[mime] || (mime.split('/')[1] || 'bin').replace(/^x-/, '');
    ext = ext.replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'bin';
    const d = new Date(rec.t ? rec.t * 1000 : rec.revokedAt || Date.now());
    const when = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
    const who = (rec.sender || String(rec.author || '').split('@')[0] || 'unknown')
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 40) || 'unknown';
    return `deleted_${who}_${when}.${ext}`;
  }

  /** What a block currently shows; a block is rebuilt when this changes. */
  function viewState(rec) {
    if (!rec.mediaState) return 'text';
    if (rec.mediaState === 'gone') return 'gone';
    if (urls.has(rec.id)) return 'ok';
    return 'loading';
  }

  /** Gets an object URL for a block. A download still running in this page re-renders when done;
   *  'loading' after a reload (download interrupted) or a blob removed by the cap → 'gone'. */
  function ensureUrl(rec) {
    const id = rec.id;
    if (!rec.mediaState || rec.mediaState === 'gone' || fetching.has(id) || urls.has(id) || loading.has(id)) return;
    loading.add(id);
    readBlob(id).then((blob) => {
      loading.delete(id);
      if (deleted.get(id) !== rec || fetching.has(id)) return;
      if (!blob) {
        rec.mediaState = 'gone';
        save(rec);
      } else {
        urls.set(id, URL.createObjectURL(blob));
      }
      scheduleRender();
    });
  }

  function stop(e) {
    e.stopPropagation();
  }

  function buildMedia(rec, url) {
    const wrap = document.createElement('div');
    wrap.className = 'wab-deleted-media';
    const t = rec.type;
    const gif = t === 'gif' || (rec.mediaInfo && rec.mediaInfo.isGif);
    if (t === 'image' || t === 'sticker') {
      const img = document.createElement('img');
      img.className = 'wab-deleted-img' + (t === 'sticker' ? ' wab-deleted-sticker' : '');
      img.alt = MEDIA_LABEL[t] || '';
      img.src = url;
      wrap.appendChild(img);
    } else if (t === 'video' || t === 'gif') {
      const v = document.createElement('video');
      v.className = 'wab-deleted-video';
      v.src = url;
      v.controls = true;
      v.preload = 'metadata';
      v.playsInline = true;
      if (gif) {
        v.muted = true;
        v.loop = true;
        v.autoplay = true;
      }
      wrap.appendChild(v);
    } else if (t === 'ptt' || t === 'audio') {
      const a = document.createElement('audio');
      a.className = 'wab-deleted-audio';
      a.src = url;
      a.controls = true;
      a.preload = 'metadata';
      wrap.appendChild(a);
    } else {
      const chip = document.createElement('div');
      chip.className = 'wab-deleted-file';
      const name = document.createElement('span');
      name.className = 'wab-deleted-file-name';
      name.textContent = (rec.mediaInfo && rec.mediaInfo.filename) || 'Document';
      const size = document.createElement('span');
      size.className = 'wab-deleted-file-size';
      const bytes = rec.mediaBytes || (rec.mediaInfo && rec.mediaInfo.size) || 0;
      size.textContent = bytes ? fmtBytes(bytes) : '';
      chip.append(name, size);
      wrap.appendChild(chip);
    }
    const dl = document.createElement('a');
    dl.className = 'wab-deleted-dl';
    dl.href = url;
    dl.download = fileName(rec);
    dl.textContent = 'Download';
    dl.title = 'Download ' + dl.download;
    dl.addEventListener('click', stop);
    wrap.appendChild(dl);
    // keep WhatsApp's row handlers (select, context menu) away from our controls
    wrap.addEventListener('mousedown', stop);
    wrap.addEventListener('click', stop);
    return wrap;
  }

  function buildBlock(rec) {
    const state = viewState(rec);
    const box = document.createElement('div');
    box.className = 'wab-deleted-box';
    box.dataset.wabState = state; // not data-id: rows are found by [data-id]
    if (state === 'ok') box.appendChild(buildMedia(rec, urls.get(rec.id)));
    else if (rec.thumb) {
      const img = document.createElement('img');
      img.className = 'wab-deleted-thumb';
      img.alt = '';
      img.src = 'data:image/jpeg;base64,' + rec.thumb;
      box.appendChild(img);
    }
    const body = rec.text || rec.caption;
    if (body) {
      const t = document.createElement('div');
      t.className = 'wab-deleted-text';
      t.textContent = body; // never HTML
      box.appendChild(t);
    }
    const note = document.createElement('div');
    note.className = 'wab-deleted-note';
    let label = 'Deleted';
    if (MEDIA_LABEL[rec.type]) {
      label += ' · ' + MEDIA_LABEL[rec.type];
      if (state === 'text' && !rec.thumb) label += ' (media deleted)';
    }
    const at = rec.revokedAt ? timeText(rec.revokedAt) : '';
    note.textContent = at ? label + ' at ' + at : label;
    box.appendChild(note);
    if (state === 'gone' || state === 'loading') {
      const s = document.createElement('div');
      s.className = 'wab-deleted-sub';
      s.textContent = state === 'gone' ? 'Media no longer available' : 'Loading media…';
      box.appendChild(s);
    }
    return box;
  }

  function revokeUrls(keep) {
    for (const [id, url] of urls) {
      if (keep && keep.has(id)) continue;
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
      urls.delete(id);
    }
  }

  function render() {
    const main = document.querySelector(SEL.main);
    const on = enabled();
    if (!on) {
      document.querySelectorAll('.wab-deleted-box').forEach((n) => n.remove());
      document.querySelectorAll('.wab-deleted').forEach((n) => n.classList.remove('wab-deleted'));
      revokeUrls(null);
      return;
    }
    const shown = new Set();
    if (main) {
      for (const row of main.querySelectorAll(SEL.row)) {
        const id = msgIdFromDataId(row.getAttribute('data-id'));
        if (!id) continue;
        // Fallback when no store event fired: the row's model is now revoked and we hold a copy.
        if (!deleted.has(id)) {
          const m = modelFor(id);
          if (m && m.type === 'revoked') onRevoked(m);
        }
        const rec = deleted.get(id);
        if (!rec) continue;
        shown.add(id);
        row.classList.add('wab-deleted');
        if (rec.mediaState) ensureUrl(rec);
        const box = row.querySelector(':scope > .wab-deleted-box');
        if (box && box.dataset.wabState === viewState(rec)) continue;
        const fresh = buildBlock(rec);
        if (box) box.replaceWith(fresh);
        else row.appendChild(fresh);
      }
    }
    // blocks that left the page (chat switched, row recycled) release their media
    revokeUrls(shown);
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
        console.warn(TAG, 'marking deleted messages failed', err);
      }
    });
  }

  // Message models by bare id (rebuilt when the store size changes).
  let MsgStore = null;
  let index = new Map();
  let indexedCount = -1;
  function modelFor(id) {
    if (!MsgStore) return null;
    try {
      const arr = MsgStore.getModelsArray();
      if (arr.length !== indexedCount) {
        index = new Map();
        for (const m of arr) if (m && m.id && m.id.id) index.set(String(m.id.id), m);
        indexedCount = arr.length;
      }
      return index.get(id) || null;
    } catch {
      return null;
    }
  }

  // ---- panel action: clear everything we saved ----
  async function clearAll() {
    // what was cleared must not come back through the visible-rows fallback
    for (const id of deleted.keys()) ignored.add(id);
    const n = deleted.size;
    deleted.clear();
    const u = await queued(async () => {
      const usage = await mediaUsage();
      await tx(DB_STORE, 'readwrite', (st) => st.clear());
      await tx(MEDIA_STORE, 'readwrite', (st) => st.clear());
      return usage;
    });
    memBlobs.clear();
    loading.clear();
    storageFull = false;
    document.querySelectorAll('.wab-deleted-box').forEach((x) => x.remove());
    document.querySelectorAll('.wab-deleted').forEach((x) => x.classList.remove('wab-deleted'));
    revokeUrls(null);
    reportUsage();
    return `Cleared ${n} message${n === 1 ? '' : 's'} and ${u.items} media file${u.items === 1 ? '' : 's'} (${fmtBytes(u.bytes)})`;
  }

  // ---- install ----
  function unavailable(reason, keys = [KEY, MEDIA_KEY]) {
    for (const k of keys) {
      try {
        wab.reportStatus && wab.reportStatus(k, false, reason);
      } catch {
        /* ignore */
      }
    }
  }

  function install() {
    const wa = wab.wa;
    const [mod, prop] = (wa.HOOK_POINTS && wa.HOOK_POINTS.msgStore) || [];
    const coll = mod ? wa.get(mod) : null;
    const Msg = coll && coll[prop];
    if (!Msg || typeof Msg.on !== 'function') return unavailable('Message store not found in this WhatsApp version');
    MsgStore = typeof Msg.getModelsArray === 'function' ? Msg : null;

    try {
      const existing = typeof Msg.getModelsArray === 'function' ? Msg.getModelsArray() : [];
      existing.forEach(remember);
    } catch {
      /* start with an empty cache */
    }
    Msg.on('add', (msg) => {
      try {
        if (msg && msg.type === 'revoked') onRevoked(msg); // revoked copy added as a new model
        else remember(msg);
      } catch {
        /* ignore */
      }
    });
    const typeChanged = (msg) => {
      try {
        if (msg && msg.type === 'revoked') onRevoked(msg);
        else remember(msg);
      } catch {
        /* ignore */
      }
    };
    // A revoke may show up as any of these, depending on the WhatsApp build.
    Msg.on('change:type', typeChanged);
    Msg.on('change:isOverwrittenByRevoke', typeChanged);
    Msg.on('change:revokeTimestamp', typeChanged);
    // Body/caption/media fields can arrive after 'add' (decryption); keep the copy current.
    const refresh = (msg) => {
      try {
        if (msg && msg.type !== 'revoked') remember(msg);
      } catch {
        /* ignore */
      }
    };
    Msg.on('change:body', refresh);
    Msg.on('change:caption', refresh);
    Msg.on('change:directPath', refresh);
    Msg.on('change:mediaKey', refresh);

    wab.reportStatus && wab.reportStatus(KEY, true);
    try {
      downloader = findDownloader();
    } catch {
      downloader = null;
    }
    if (downloader) wab.reportStatus && wab.reportStatus(MEDIA_KEY, true);
    else unavailable('WhatsApp media downloader not found in this WhatsApp version', [MEDIA_KEY]);

    wab.onAction && wab.onAction(CLEAR_KEY, () => clearAll());
    loadSaved().then(() => {
      scheduleRender();
      reportUsage();
    });
    wab.onSettings && wab.onSettings(scheduleRender);
    new MutationObserver(scheduleRender).observe(document.body, { childList: true, subtree: true });
  }

  if (!wab.wa || !wab.wa.ready) return unavailable('Internals access layer missing');
  wab.wa.ready.then(
    () => {
      try {
        install();
      } catch (err) {
        console.warn(TAG, 'restore deleted setup failed', err);
        unavailable('Setup failed');
      }
    },
    (err) => unavailable(String((err && err.message) || err))
  );
})();
