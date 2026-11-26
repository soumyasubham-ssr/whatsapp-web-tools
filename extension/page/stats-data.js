/* WhatsApp Web Tools — F30 Stats: data, aggregation and the full scan (MAIN world). TASK-027.
 *
 * READ ONLY: never sends, marks read, archives or changes anything in WhatsApp; nothing leaves
 * the browser. Message text is never read into our own data (only type, time, sender, flags, size).
 *
 * Data (checked live 2026-11-21, docs/WA_INTERNALS.md → F30):
 *  - WAWebCollections.Chat: id.server c.us / lid (1:1), g.us (groups), broadcast, newsletter;
 *    archive, pin, unreadCount (−1 = marked unread), mute.expiration (−1 = always), labels,
 *    isReadOnly (left groups), groupMetadata (participants, announce, isParentGroup, parentGroup).
 *  - Most chats have only 1 message loaded until opened, so "quick" numbers are thin; the full
 *    scan loads history with wab.exp.loadHistory (WhatsApp's own loadEarlierMsgs, paced).
 *  - Status updates (id.remote = status@broadcast) and call logs (type call_log) are mixed into
 *    the message store: status is left out, call logs are counted as calls, not messages.
 *
 * Aggregate per chat (also what the scan saves, IndexedDB `wabStats` → `chats`):
 *   { id, days: { 'YYYY-MM-DD': { s, r, ty:{type:n}, h:{hour:n}, a:{person:n}, b, f, e, v, c } },
 *     newestT, oldestT, complete, since, scannedAt }
 *   s/r sent/received, ty types, h hours (local time), a received per sender (groups),
 *   b media bytes, f forwarded, e edited, v view-once, c calls. No text, no media.
 *
 *   wab.stats.ready                      Promise (stores found or not)
 *   wab.stats.available()                true if WhatsApp's chat list could be read
 *   wab.stats.summary(range)             range { from, to } ms (0/Infinity = open) → Promise<object>
 *   wab.stats.scan.{start(sinceMs), pause(), resume(), cancel(), state(), onChange(cb)}
 *   wab.stats.clearSaved()               Promise; deletes saved scan results
 *   wab.stats.openChat(id)               opens a chat with WhatsApp's own command
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.statsDataLoaded) return;
  wab.statsDataLoaded = true;

  const TAG = '[wab]';
  const DB_NAME = 'wabStats'; // own database: 'wab' is versioned by page/deleted.js and page/view-once.js
  const DB_VERSION = 1;
  const STORE = 'chats';
  const STATE_KEY = 'wabStatsScan'; // localStorage: last scan's progress (counts only, no names)
  const GAP = { gentle: 1500, normal: 600 }; // ms between two history batches
  const CHAT_GAP = { gentle: 800, normal: 250 }; // ms between two chats
  const LOAD_TIMEOUT = 30000;

  // Messages that are not something a person sent (left out of every count).
  const SYSTEM = new Set([
    'e2e_notification', 'gp2', 'notification', 'notification_template', 'protocol', 'ciphertext',
    'newsletter_notification', 'biz_content_placeholder', 'group-history', 'album', 'pinned_message',
    'pin_message', 'reaction', 'encrypted_reaction', 'poll_update', 'keep_in_chat', 'debug', 'unknown',
    'broadcast_notification', 'call_log_placeholder', 'hsm',
  ]);
  /** Our type key for a message, 'call' for call logs, or '' to leave it out. */
  function typeOf(m) {
    const t = String(m.type || '');
    if (t === 'call_log') return 'call';
    if (!t || SYSTEM.has(t) || m.isNotification) return '';
    if (t === 'chat') return 'text';
    if (t === 'video') return m.isGif ? 'gif' : 'video';
    if (t === 'multi_vcard') return 'vcard';
    if (['image', 'ptv', 'ptt', 'audio', 'document', 'sticker', 'location', 'vcard', 'poll_creation', 'revoked'].includes(t)) return t;
    return 'other'; // interactive, rich_response (Meta AI), list, buttons, order, product…
  }
  const TYPE_LABEL = {
    text: 'Text', image: 'Photo', video: 'Video', gif: 'GIF', ptv: 'Video message', ptt: 'Voice message',
    audio: 'Audio', document: 'Document', sticker: 'Sticker', location: 'Location', vcard: 'Contact card',
    poll_creation: 'Poll', revoked: 'Deleted', other: 'Other',
  };

  const on = (key) => !(wab.settings && wab.settings[key] === false);
  let S = null;

  function stores() {
    const wa = wab.wa;
    if (!wa) return null;
    const coll = wa.get('WAWebCollections');
    if (!coll || !coll.Chat || typeof coll.Chat.getModelsArray !== 'function') return null;
    const loader = wa.get('WAWebChatLoadMessages');
    const getters = wa.get('WAWebFrontendContactGetters');
    const cmd = wa.get('WAWebCmd');
    return {
      Chat: coll.Chat,
      Contact: coll.Contact || null,
      Blocklist: coll.Blocklist || null,
      Label: coll.Label || null,
      PicThumb: coll.ProfilePicThumb || null,
      loadEarlier: loader && typeof loader.loadEarlierMsgs === 'function' ? loader.loadEarlierMsgs : null,
      isMyContact: getters && typeof getters.getIsMyContact === 'function' ? getters.getIsMyContact : null,
      me: wa.get('WAWebUserPrefsMeUser'),
      Cmd: cmd && cmd.Cmd,
    };
  }

  // ---------- small helpers ----------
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
  const serverOf = (id) => String(id).split('@')[1] || '';
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayOfMs = (ms) => dayKey(new Date(ms));
  function dayToDate(k) {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const weekdayMon0 = (k) => (dayToDate(k).getDay() + 6) % 7; // Monday = 0
  const idle = () => new Promise((r) => setTimeout(r, 0));

  function chatKind(c) {
    const id = idOf(c.id);
    const sv = serverOf(id);
    if (id === 'status@broadcast') return 'status';
    if (sv === 'g.us') return 'group';
    if (sv === 'newsletter' || c.isNewsletter) return 'channel';
    if (sv === 'broadcast') return 'broadcast';
    if (sv === 'c.us' || sv === 'lid') return 'direct';
    return 'other';
  }
  const isMuted = (c) => {
    try {
      const e = (c.mute && c.mute.expiration) != null ? c.mute.expiration : c.muteExpiration;
      return e === -1 || (typeof e === 'number' && e * 1000 > Date.now());
    } catch {
      return false;
    }
  };
  function chatName(c) {
    try {
      return String(c.formattedTitle || c.name || (c.contact && (c.contact.name || c.contact.pushname)) || '+' + c.id.user);
    } catch {
      return '';
    }
  }
  function contactOf(id) {
    try {
      return (S.Contact && id && S.Contact.get(id)) || null;
    } catch {
      return null;
    }
  }
  /** One key per person: an @lid id becomes the phone's @c.us id when WhatsApp knows it. */
  const personCache = new Map();
  function personKey(wid) {
    const id = idOf(wid);
    if (!id) return '';
    let k = personCache.get(id);
    if (k) return k;
    k = id.replace(/:\d+(?=@)/, ''); // drop a device part
    if (serverOf(k) === 'lid') {
      const ct = contactOf(k);
      const pn = ct && idOf(ct.phoneNumber);
      if (pn) k = pn;
    }
    personCache.set(id, k);
    return k;
  }
  function personName(key) {
    const ct = contactOf(key);
    try {
      if (ct) return String(ct.name || ct.verifiedName || ct.pushname || ct.formattedName || '+' + String(key).split('@')[0]);
    } catch {
      /* fall through */
    }
    return '+' + String(key).split('@')[0];
  }

  // ---------- aggregation ----------
  function emptyDay() {
    return { s: 0, r: 0, ty: {}, h: {}, a: {}, b: 0, f: 0, e: 0, v: 0, c: 0 };
  }
  /** Adds messages (array of models) to an aggregate `days` object; returns { newestT, oldestT }. */
  function addMsgs(days, msgs, isGroupChat, minT = -Infinity) {
    let newestT = 0;
    let oldestT = Infinity;
    for (const m of msgs) {
      if (!m) continue;
      const t = Number(m.t) || 0;
      if (!t || t <= minT) continue;
      let ty;
      try {
        if (m.id && m.id.remote && idOf(m.id.remote) === 'status@broadcast') continue;
        ty = typeOf(m);
      } catch {
        continue;
      }
      if (!ty) continue;
      if (t > newestT) newestT = t;
      if (t < oldestT) oldestT = t;
      const d = new Date(t * 1000);
      const k = dayKey(d);
      const rec = days[k] || (days[k] = emptyDay());
      if (ty === 'call') {
        rec.c++;
        continue;
      }
      const mine = !!(m.id && m.id.fromMe);
      if (mine) rec.s++;
      else rec.r++;
      rec.ty[ty] = (rec.ty[ty] || 0) + 1;
      const hr = d.getHours();
      rec.h[hr] = (rec.h[hr] || 0) + 1;
      if (!mine && isGroupChat) {
        const who = personKey(m.author || m.sender);
        if (who) rec.a[who] = (rec.a[who] || 0) + 1;
      }
      const size = Number(m.size) || 0;
      if (size > 0 && ty !== 'text') rec.b += size;
      if (m.isForwarded) rec.f++;
      if (m.latestEditMsgKey) rec.e++;
      if (m.isViewOnce) rec.v++;
    }
    return { newestT, oldestT: oldestT === Infinity ? 0 : oldestT };
  }
  function msgsOf(c) {
    try {
      return c.msgs && typeof c.msgs.getModelsArray === 'function' ? c.msgs.getModelsArray() : [];
    } catch {
      return [];
    }
  }

  const quickCache = new Map(); // chat id -> { sig, days }
  /** Aggregate days for one chat: saved scan + newer live messages, or live messages only. */
  function daysFor(c) {
    const id = idOf(c.id);
    const msgs = msgsOf(c);
    const last = msgs.length ? Number(msgs[msgs.length - 1].t) || 0 : 0;
    const saved = scanned.get(id);
    const sig = `${msgs.length}:${last}:${saved ? saved.scannedAt : 0}`;
    const hit = quickCache.get(id);
    if (hit && hit.sig === sig) return hit.days;
    let days;
    if (saved) {
      days = JSON.parse(JSON.stringify(saved.days)); // newer messages are added to a copy
      addMsgs(days, msgs, chatKind(c) === 'group', saved.newestT);
    } else {
      days = {};
      addMsgs(days, msgs, chatKind(c) === 'group');
    }
    quickCache.set(id, { sig, days });
    return days;
  }

  // ---------- saved scan results (IndexedDB) ----------
  const scanned = new Map(); // chat id -> saved aggregate
  let dbPromise = null;
  function db() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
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
  async function loadSaved() {
    try {
      const rows = (await tx('readonly', (st) => st.getAll())) || [];
      for (const r of rows) if (r && r.id && r.days) scanned.set(r.id, r);
    } catch (err) {
      console.warn(TAG, 'reading saved stats failed', err);
    }
  }
  async function saveAgg(rec) {
    scanned.set(rec.id, rec);
    try {
      await tx('readwrite', (st) => st.put(rec));
    } catch (err) {
      console.warn(TAG, 'saving stats failed', err);
    }
  }
  async function clearSaved() {
    if (scan.state().running) scan.cancel();
    scanned.clear();
    quickCache.clear();
    try {
      await tx('readwrite', (st) => st.clear());
    } catch {
      /* nothing saved */
    }
    try {
      localStorage.removeItem(STATE_KEY);
    } catch {
      /* blocked */
    }
    scanState = freshState();
    emit();
  }

  // ---------- extension's own data ----------
  function openWabDb() {
    // page/deleted.js and page/view-once.js own 'wab' (version 2); open it the same way, read only
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open('wab', 2);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('deleted')) d.createObjectStore('deleted', { keyPath: 'id' });
          if (!d.objectStoreNames.contains('deletedMedia')) d.createObjectStore('deletedMedia', { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  /** Walks a store and calls fn(value) (no blob is read: Blob values are only handles). */
  function walk(d, store, fn) {
    return new Promise((resolve) => {
      try {
        if (!d.objectStoreNames.contains(store)) return resolve(false);
        const req = d.transaction(store, 'readonly').objectStore(store).openCursor();
        req.onsuccess = () => {
          const cur = req.result;
          if (!cur) return resolve(true);
          try {
            fn(cur.value);
          } catch {
            /* skip */
          }
          cur.continue();
        };
        req.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }
  let localCounts = null; // from settings.js (chrome.storage): { drafts, liSaved }
  function askLocal() {
    return new Promise((resolve) => {
      const done = (v) => {
        window.removeEventListener('message', onMsg);
        clearTimeout(timer);
        resolve(v);
      };
      const onMsg = (e) => {
        if (e.source !== window || e.origin !== location.origin) return;
        const d = e.data;
        if (d && d.source === 'wab' && d.dir === 'to-page' && d.type === 'stats-local') done({ drafts: d.drafts, liSaved: d.liSaved });
      };
      window.addEventListener('message', onMsg);
      const timer = setTimeout(() => done(localCounts), 1500);
      window.postMessage({ source: 'wab', dir: 'to-ext', type: 'stats-local' }, location.origin);
    });
  }
  async function extensionData() {
    const out = { deleted: null, deletedMedia: null, viewOnce: null, held: null, heldChats: null, drafts: null, liSaved: null, weeks: {} };
    const weekOf = (ms) => {
      const d = new Date(ms);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return dayKey(d);
    };
    const d = await openWabDb();
    if (d) {
      let del = 0;
      let media = 0;
      let vo = 0;
      const okDel = await walk(d, 'deleted', (v) => {
        del++;
        if (v.revokedAt) {
          const w = (out.weeks[weekOf(v.revokedAt)] = out.weeks[weekOf(v.revokedAt)] || [0, 0]);
          w[0]++;
        }
      });
      const okMedia = await walk(d, 'deletedMedia', (v) => {
        if (v && v.kind === 'view-once') {
          vo++;
          if (v.savedAt) {
            const w = (out.weeks[weekOf(v.savedAt)] = out.weeks[weekOf(v.savedAt)] || [0, 0]);
            w[1]++;
          }
        } else media++;
      });
      if (okDel) out.deleted = del;
      if (okMedia) {
        out.deletedMedia = media;
        out.viewOnce = vo;
      }
      d.close();
    }
    const R = wab.receipts;
    if (R && typeof R.heldChats === 'function') {
      try {
        const chats = R.heldChats();
        out.heldChats = chats.length;
        out.held = chats.reduce((s, id) => s + (Number(R.pendingFor(id)) || 0), 0) + (Number(R.pendingFor(R.STATUS_ID)) || 0);
      } catch {
        /* unknown */
      }
    }
    const lc = await askLocal();
    if (lc) {
      localCounts = lc;
      if (Number.isFinite(lc.drafts)) out.drafts = lc.drafts;
      if (Number.isFinite(lc.liSaved)) out.liSaved = lc.liSaved;
    }
    return out;
  }

  // ---------- current state: chats, contacts, groups ----------
  function meIds() {
    const ids = new Set();
    try {
      const me = S.me;
      for (const f of ['getMaybeMeLidUser', 'getMaybeMePnUser']) {
        const w = me && typeof me[f] === 'function' ? me[f]() : null;
        if (w && w.user) ids.add(String(w.user));
      }
    } catch {
      /* unknown */
    }
    return ids;
  }
  function snapshot() {
    const chats = S.Chat.getModelsArray();
    const kinds = { direct: 0, group: 0, channel: 0, broadcast: 0, other: 0 };
    let archived = 0;
    let pinned = 0;
    let muted = 0;
    let unreadChats = 0;
    let unreadMsgs = 0;
    let labelled = 0;
    const unreadTop = [];
    const groups = [];
    const me = meIds();
    for (const c of chats) {
      const k = chatKind(c);
      if (k === 'status') continue;
      kinds[k] = (kinds[k] || 0) + 1;
      if (c.archive) archived++;
      if (c.pin) pinned++;
      if (isMuted(c)) muted++;
      const u = Number(c.unreadCount) || 0;
      if (u !== 0) unreadChats++;
      if (u > 0) {
        unreadMsgs += u;
        unreadTop.push({ id: idOf(c.id), label: chatName(c), value: u, group: k === 'group' });
      }
      if (Array.isArray(c.labels) && c.labels.length) labelled++;
      if (k === 'group') {
        let gm = null;
        try {
          gm = c.groupMetadata;
        } catch {
          gm = null;
        }
        let members = null;
        let admin = false;
        try {
          const ps = gm && gm.participants ? gm.participants.getModelsArray() : null;
          if (ps && ps.length) {
            members = ps.length;
            const mine = ps.find((p) => p && p.id && me.has(String(p.id.user)));
            admin = !!(mine && (mine.isAdmin || mine.isSuperAdmin));
          }
        } catch {
          /* unknown */
        }
        groups.push({
          id: idOf(c.id),
          name: chatName(c),
          members,
          admin,
          left: !!c.isReadOnly && !(gm && gm.isParentGroup),
          community: !!(gm && gm.isParentGroup),
          sub: !!(gm && gm.parentGroup),
          announce: !!(gm && gm.announce),
          created: gm && gm.creation ? Number(gm.creation) * 1000 : 0,
        });
      }
    }
    unreadTop.sort((a, b) => b.value - a.value);

    // contacts: the same person is often stored twice (@c.us and @lid) → merge by number
    let contacts = null;
    if (S.Contact && typeof S.Contact.getModelsArray === 'function') {
      const people = new Map(); // key -> { saved, biz, blocked }
      for (const ct of S.Contact.getModelsArray()) {
        const id = idOf(ct && ct.id);
        const sv = serverOf(id);
        if (sv !== 'c.us' && sv !== 'lid') continue;
        const key = sv === 'lid' ? idOf(ct.phoneNumber) || id : id;
        const p = people.get(key) || { saved: false, biz: false, blocked: false };
        try {
          if (S.isMyContact && S.isMyContact(ct)) p.saved = true;
        } catch {
          /* unknown */
        }
        if (ct.isBusiness || ct.isEnterprise) p.biz = true;
        if (ct.isContactBlocked) p.blocked = true;
        people.set(key, p);
      }
      // people you chat with that aren't saved
      const chatPeople = new Set(chats.filter((c) => chatKind(c) === 'direct').map((c) => personKey(c.id)));
      let saved = 0;
      let biz = 0;
      let blocked = 0;
      let unsavedChat = 0;
      const codes = new Map();
      for (const [key, p] of people) {
        if (p.saved) saved++;
        if (p.biz) biz++;
        if (p.blocked) blocked++;
        if (!p.saved && chatPeople.has(key)) unsavedChat++;
        if (p.saved && serverOf(key) === 'c.us' && wab.exp && wab.exp.callingCode) {
          const cc = wab.exp.callingCode('+' + key.split('@')[0]);
          if (cc) codes.set(cc, (codes.get(cc) || 0) + 1);
        }
      }
      if (S.Blocklist && typeof S.Blocklist.length === 'number') blocked = Math.max(blocked, S.Blocklist.length);
      contacts = {
        known: people.size,
        saved,
        biz,
        blocked,
        unsavedChat,
        codes: [...codes.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 15)
          .map(([cc, n]) => ({ label: (wab.exp.countryLabel && wab.exp.countryLabel(cc)) || '+' + cc, value: n })),
      };
    }
    const inGroups = groups.filter((g) => !g.left);
    const sizes = inGroups.map((g) => g.members).filter((n) => n > 0);
    return {
      chats: { total: chats.length - (chats.some((c) => chatKind(c) === 'status') ? 1 : 0), kinds, archived, pinned, muted, unreadChats, unreadMsgs, labelled, unreadTop: unreadTop.slice(0, 20) },
      contacts,
      groups: {
        list: inGroups.filter((g) => !g.community),
        inCount: inGroups.filter((g) => !g.community).length,
        admin: inGroups.filter((g) => g.admin && !g.community).length,
        communities: inGroups.filter((g) => g.community).length,
        announce: inGroups.filter((g) => g.announce && !g.community).length,
        left: groups.filter((g) => g.left).length,
        avg: sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : null,
        largest: sizes.length ? Math.max(...sizes) : null,
      },
    };
  }

  // ---------- the summary for a time range ----------
  async function summary(range = {}) {
    if (!S) throw new Error("Can't read WhatsApp's chat list");
    const fromK = range.from ? dayOfMs(range.from) : '';
    const toK = range.to && range.to !== Infinity ? dayOfMs(range.to) : '9999-99-99';
    const snap = snapshot();
    const per = {}; // day -> [sent, received]
    const types = {};
    const heat = Array.from({ length: 7 }, () => new Array(24).fill(0));
    const tot = { all: 0, s: 0, r: 0, b: 0, f: 0, e: 0, v: 0, c: 0 };
    const chatsTop = [];
    const sentTo = new Map(); // person -> n (1:1 chats)
    const recvFrom = new Map(); // person -> n (1:1 + group authors)
    let firstDay = '';
    let chatsScanned = 0;
    let chatsTotal = 0;
    let scannedBack = Infinity;
    const chats = S.Chat.getModelsArray();
    for (let i = 0; i < chats.length; i++) {
      if (i % 40 === 39) await idle(); // keep WhatsApp responsive on big accounts
      const c = chats[i];
      const kind = chatKind(c);
      if (kind === 'status') continue;
      chatsTotal++;
      const id = idOf(c.id);
      const sv = scanned.get(id);
      if (sv) {
        chatsScanned++;
        scannedBack = Math.min(scannedBack, sv.complete ? 0 : sv.oldestT * 1000 || 0);
      }
      const days = daysFor(c);
      let cs = 0;
      let cr = 0;
      let lastK = '';
      for (const k in days) {
        if (k < fromK || k > toK) continue;
        const d = days[k];
        const n = d.s + d.r;
        tot.c += d.c;
        if (!n) continue;
        if (!firstDay || k < firstDay) firstDay = k;
        if (k > lastK) lastK = k;
        cs += d.s;
        cr += d.r;
        const p = per[k] || (per[k] = [0, 0]);
        p[0] += d.s;
        p[1] += d.r;
        for (const t in d.ty) types[t] = (types[t] || 0) + d.ty[t];
        const wd = weekdayMon0(k);
        for (const h in d.h) heat[wd][h] += d.h[h];
        for (const a in d.a) recvFrom.set(a, (recvFrom.get(a) || 0) + d.a[a]);
        tot.b += d.b;
        tot.f += d.f;
        tot.e += d.e;
        tot.v += d.v;
      }
      if (cs + cr) {
        tot.s += cs;
        tot.r += cr;
        chatsTop.push({ id, label: chatName(c), value: cs + cr, s: cs, r: cr, last: lastK, group: kind === 'group', back: sv ? (sv.complete ? 'start' : sv.oldestT * 1000) : null });
        if (kind === 'direct') {
          const pk = personKey(c.id);
          if (cs) sentTo.set(pk, (sentTo.get(pk) || 0) + cs);
          if (cr) recvFrom.set(pk, (recvFrom.get(pk) || 0) + cr);
        }
      }
    }
    tot.all = tot.s + tot.r;
    chatsTop.sort((a, b) => b.value - a.value);
    const top = (m, n) =>
      [...m.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, n)
        .map(([k, v]) => ({ key: k, label: personName(k), value: v }));

    // the range's days, for per-day charts, averages and streaks
    const startK = fromK || firstDay;
    const endK = toK === '9999-99-99' ? dayKey(new Date()) : toK;
    const dayList = [];
    if (startK) {
      const d = dayToDate(startK);
      const end = dayToDate(endK);
      for (let guard = 0; d <= end && guard < 20000; guard++) {
        dayList.push(dayKey(d));
        d.setDate(d.getDate() + 1);
      }
    }
    let streak = 0;
    let best = 0;
    let busiestDay = null;
    for (const k of dayList) {
      const p = per[k];
      const n = p ? p[0] + p[1] : 0;
      streak = n ? streak + 1 : 0;
      best = Math.max(best, streak);
      if (n && (!busiestDay || n > busiestDay.value)) busiestDay = { day: k, value: n };
    }
    const byHour = new Array(24).fill(0);
    const byWeekday = new Array(7).fill(0);
    for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) {
      byHour[h] += heat[d][h];
      byWeekday[d] += heat[d][h];
    }
    const busiestHour = tot.all ? byHour.indexOf(Math.max(...byHour)) : null;

    return {
      at: Date.now(),
      range: { fromK: startK, toK: endK, days: dayList.length },
      snap,
      msgs: { ...tot, types, typeLabels: TYPE_LABEL },
      per,
      dayList,
      heat,
      byHour,
      byWeekday,
      busiestDay,
      busiestHour,
      avgPerDay: dayList.length ? tot.all / dayList.length : 0,
      streak: best,
      chatsTop: chatsTop.slice(0, 20),
      chatsTop10: chatsTop.slice(0, 10),
      sentTo: top(sentTo, 10),
      recvFrom: top(recvFrom, 10),
      coverage: { chatsScanned, chatsTotal, scannedBack: scannedBack === Infinity ? null : scannedBack },
      ext: await extensionData(),
    };
  }

  // ---------- full scan ----------
  function freshState() {
    return { running: false, paused: false, done: 0, total: 0, skipped: 0, counted: 0, current: '', since: 0, startedAt: 0, finishedAt: 0, partial: false, interrupted: false, waitingOnline: false, error: '' };
  }
  let scanState = freshState();
  try {
    const saved = JSON.parse(localStorage.getItem(STATE_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      scanState = { ...freshState(), ...saved, running: false, paused: false, current: '', waitingOnline: false };
      if (saved.running) scanState.interrupted = true; // the page was reloaded during a scan
    }
  } catch {
    /* none */
  }
  const listeners = new Set();
  let lastPersist = 0;
  function persist(force) {
    const now = Date.now();
    if (!force && now - lastPersist < 2000) return;
    lastPersist = now;
    try {
      const { current, ...rest } = scanState; // never store chat names
      void current;
      localStorage.setItem(STATE_KEY, JSON.stringify(rest));
    } catch {
      /* blocked */
    }
  }
  function emit(force) {
    persist(force);
    const st = { ...scanState };
    listeners.forEach((cb) => {
      try {
        cb(st);
      } catch (err) {
        console.warn(TAG, 'stats listener failed', err);
      }
    });
  }
  let ctrl = null;
  let resumeWaiters = [];
  const isOnline = () => navigator.onLine !== false;
  async function holdIfNeeded(signal) {
    // paused, or offline (WhatsApp can't load history) → wait; resumes by itself when back online
    while (scanState.paused || !isOnline()) {
      if (signal.aborted) throw new Error('Cancelled');
      const offline = !isOnline();
      if (scanState.waitingOnline !== offline) {
        scanState.waitingOnline = offline;
        emit(true);
      }
      await new Promise((r) => {
        resumeWaiters.push(r);
        setTimeout(r, 2000);
      });
    }
    if (scanState.waitingOnline) {
      scanState.waitingOnline = false;
      emit(true);
    }
  }
  window.addEventListener('online', () => {
    resumeWaiters.forEach((r) => r());
    resumeWaiters = [];
  });

  function scanList() {
    return S.Chat.getModelsArray()
      .filter((c) => ['direct', 'group', 'broadcast'].includes(chatKind(c)) && c.msgs)
      .sort((a, b) => (Number(b.t) || 0) - (Number(a.t) || 0));
  }
  /** Already covered back to `since` by an earlier scan. */
  function covered(id, since) {
    const r = scanned.get(id);
    return !!(r && (r.complete || (since > 0 && r.oldestT * 1000 <= since)));
  }

  async function runScan(since, signal) {
    const list = scanList();
    const speed = wab.settings && wab.settings.statsScanSpeed === 'normal' ? 'normal' : 'gentle';
    scanState.total = list.length;
    emit(true);
    for (const c of list) {
      if (signal.aborted) break;
      const id = idOf(c.id);
      if (covered(id, since)) {
        const days = scanned.get(id).days;
        for (const k in days) scanState.counted += days[k].s + days[k].r;
        scanState.done++;
        emit();
        continue;
      }
      await holdIfNeeded(signal);
      scanState.current = chatName(c);
      emit();
      let res = { complete: false };
      try {
        res = await wab.exp.loadHistory(c, {
          loadEarlier: S.loadEarlier,
          fromMs: since,
          gap: GAP[speed],
          signal,
          timeout: LOAD_TIMEOUT,
          before: () => holdIfNeeded(signal),
        });
      } catch (err) {
        if (signal.aborted) break;
        console.warn(TAG, 'stats scan: chat skipped', err);
        res = { complete: false, stuck: true };
      }
      const days = {};
      const { newestT, oldestT } = addMsgs(days, msgsOf(c), chatKind(c) === 'group');
      let n = 0;
      for (const k in days) n += days[k].s + days[k].r;
      await saveAgg({ id, days, newestT, oldestT, complete: !!res.complete, since, scannedAt: Date.now() });
      quickCache.delete(id);
      if (res.stuck && !n) scanState.skipped++;
      scanState.counted += n;
      scanState.done++;
      emit();
      if (!signal.aborted) {
        try {
          await wab.exp.pace(signal, CHAT_GAP[speed]);
        } catch {
          break;
        }
      }
    }
  }

  const scan = {
    state: () => ({ ...scanState }),
    onChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    start(sinceMs = 0) {
      if (scanState.running || !S || !S.loadEarlier || !wab.exp || !wab.exp.loadHistory) return false;
      scanState = { ...freshState(), running: true, since: Number(sinceMs) || 0, startedAt: Date.now() };
      ctrl = new AbortController();
      const signal = ctrl.signal;
      emit(true);
      runScan(scanState.since, signal)
        .catch((err) => {
          if (!signal.aborted) {
            console.warn(TAG, 'stats scan failed', err);
            scanState.error = (err && err.message) || String(err);
          }
        })
        .finally(() => {
          scanState.running = false;
          scanState.paused = false;
          scanState.current = '';
          scanState.waitingOnline = false;
          scanState.partial = signal.aborted || !!scanState.error;
          scanState.finishedAt = Date.now();
          ctrl = null;
          emit(true);
        });
      return true;
    },
    pause() {
      if (!scanState.running || scanState.paused) return;
      scanState.paused = true;
      emit(true);
    },
    resume() {
      if (!scanState.running || !scanState.paused) return;
      scanState.paused = false;
      resumeWaiters.forEach((r) => r());
      resumeWaiters = [];
      emit(true);
    },
    cancel() {
      if (ctrl) ctrl.abort();
      resumeWaiters.forEach((r) => r());
      resumeWaiters = [];
    },
  };

  function openChat(id) {
    const chat = S && S.Chat.get(id);
    if (!chat) return false;
    try {
      if (S.Cmd && typeof S.Cmd.openChatBottom === 'function') {
        S.Cmd.openChatBottom({ chat });
        return true;
      }
    } catch (err) {
      console.warn(TAG, 'open chat failed', err);
    }
    return false;
  }
  function picOf(id) {
    try {
      const p = S && S.PicThumb && S.PicThumb.get(id);
      return (p && (p.eurl || p.previewEurl)) || '';
    } catch {
      return '';
    }
  }

  // settings: switching F30 off cancels a running scan (results so far are kept)
  if (wab.onSettings) wab.onSettings(() => {
    if (!on('statsRail') && scanState.running) scan.cancel();
  });

  const ready = (async () => {
    try {
      if (wab.wa && wab.wa.ready) await wab.wa.ready;
    } catch {
      /* fall through: stores() decides */
    }
    S = stores();
    if (!S) {
      if (wab.reportStatus) wab.reportStatus('statsRail', false, "Can't read WhatsApp's chat list");
      return false;
    }
    if (!S.loadEarlier && wab.reportInfo) wab.reportInfo('statsRail', 'Full scan not available in this WhatsApp version');
    await loadSaved();
    if (wab.reportStatus) wab.reportStatus('statsRail', true);
    if (wab.onAction) {
      wab.onAction('statsClearScan', async () => {
        await clearSaved();
        return 'Cleared';
      });
    }
    return true;
  })();

  wab.stats = {
    ready,
    available: () => !!S,
    canScan: () => !!(S && S.loadEarlier && wab.exp && wab.exp.loadHistory),
    summary,
    scan,
    clearSaved,
    openChat,
    picOf,
    // for tests
    _typeOf: typeOf,
    _addMsgs: addMsgs,
    _dayKey: dayKey,
  };
})();
