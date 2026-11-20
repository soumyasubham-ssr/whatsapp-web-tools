/* WhatsApp Web Tools — F19: export a chat's history (MAIN world). TASK-020.
 *
 * Panel action 'export-chat' (settings.js SCHEMA, Export section). Loads older
 * messages with WhatsApp's own "load earlier messages" function (paced), reads
 * the chat's messages (never writes, sends or marks anything) and saves an
 * HTML transcript, .xlsx or .csv through the shared export layer.
 *
 * Data (checked live 2026-11-19, docs/WA_INTERNALS.md → F19):
 *  - chat.msgs: the chat's message collection, oldest first; msgs.msgLoadState
 *    .noEarlierMsgs = nothing older is available.
 *  - WAWebChatLoadMessages.loadEarlierMsgs({ chat, msgCollection }) → array of
 *    (usually 50) older messages. Sends no receipts or presence (checked).
 *  - Message fields: type, subtype, t (s), id.fromMe, author / from, senderObj
 *    (contact), body (text for 'chat'; a base64 JPEG thumbnail for photos/videos),
 *    caption, filename, mimetype, size, directPath, mediaKey, encFilehash, filehash,
 *    quotedMsg (+ quotedParticipant), latestEditMsgKey (edited), isForwarded,
 *    isViewOnce, recipients (group notices), vcardFormattedName, pollName/pollOptions.
 *  - WAWebDownloadManager.downloadManager.downloadAndMaybeDecrypt({ directPath,
 *    encFilehash, filehash, mediaKey, mediaKeyTimestamp, type, mimetype, signal,
 *    downloadQpl }) → ArrayBuffer. Needs `mimetype` and a `downloadQpl` logger
 *    object (a no-op stub works). Old media (≈ a month) answers 404.
 *
 * Media (HTML only, option): files ≤ 1 MB are put inside the HTML (data: URLs);
 * larger ones are saved as separate downloads after the HTML, named
 * <export>_NNN_<type>.<ext>, and the HTML links to them by file name.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.exportChatLoaded) return;
  wab.exportChatLoaded = true;

  const KEY = 'export-chat';
  const CHAT_KEY = 'exportChatId';
  const OPEN = '__open__';
  const GAP = { safe: 1500, fast: 300 }; // ms between two history batches
  const MEDIA_GAP = { safe: 500, fast: 150 }; // ms between two media downloads
  const LOAD_TIMEOUT = 30000;
  const DL_TIMEOUT = 120000;
  const EMBED_MAX = 1024 * 1024; // put inside the HTML up to this size
  const EMBED_TOTAL = 150 * 1024 * 1024; // all embedded media together
  const FILE_MAX = 100 * 1024 * 1024; // one separate file
  const FILES_TOTAL = 500 * 1024 * 1024; // all separate files together
  const CHUNK = 300;
  const SKIP_TYPES = new Set(['protocol', 'reaction', 'poll_update', 'keep_in_chat', 'pin_message', 'debug', 'encrypted_reaction']);

  // ---------- ids / people ----------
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
  const serverOf = (wid) => {
    try {
      return String((wid && wid.server) || idOf(wid).split('@')[1] || '');
    } catch {
      return '';
    }
  };
  const userOf = (wid) => {
    try {
      return String((wid && wid.user) || idOf(wid).split('@')[0] || '').split(':')[0];
    } catch {
      return '';
    }
  };
  const str = (v) => (typeof v === 'string' ? v : v == null ? '' : typeof v === 'number' ? String(v) : '');

  let S = null; // stores
  function getStores() {
    const wa = wab.wa;
    const coll = wa.get('WAWebCollections');
    const loader = wa.get('WAWebChatLoadMessages');
    if (!coll || !coll.Chat || !loader || typeof loader.loadEarlierMsgs !== 'function') return null;
    const dmMod = wa.get('WAWebDownloadManager');
    const dm = dmMod && dmMod.downloadManager;
    const getters = wa.get('WAWebFrontendContactGetters');
    return {
      Chat: coll.Chat,
      Contact: coll.Contact || null,
      loadEarlier: loader.loadEarlierMsgs,
      dm: dm && typeof dm.downloadAndMaybeDecrypt === 'function' ? dm : null,
      isMyContact: getters && typeof getters.getIsMyContact === 'function' ? getters.getIsMyContact : null,
      me: wa.get('WAWebUserPrefsMeUser'),
    };
  }

  function contactOf(wid) {
    try {
      return (S.Contact && wid && S.Contact.get(wid)) || null;
    } catch {
      return null;
    }
  }
  function phoneOf(wid, contact) {
    if (serverOf(wid) === 'c.us') return '+' + userOf(wid);
    const pn = contact && contact.phoneNumber;
    if (pn && serverOf(pn) === 'c.us') return '+' + userOf(pn);
    return '';
  }
  function meInfo() {
    let name = 'You';
    let phone = '';
    try {
      const n = S.me && S.me.getMaybeMeDisplayName && S.me.getMaybeMeDisplayName();
      if (n) name = String(n);
      const pn = S.me && S.me.getMaybeMePnUser && S.me.getMaybeMePnUser();
      if (pn) phone = '+' + userOf(pn);
    } catch {
      /* defaults */
    }
    return { name, phone };
  }
  const people = new Map(); // wid string -> { name, phone }
  function person(wid, contact) {
    const key = idOf(wid);
    if (key && people.has(key)) return people.get(key);
    const c = contact || contactOf(wid) || {};
    let saved = false;
    try {
      saved = S.isMyContact ? !!S.isMyContact(c) : !!c.name;
    } catch {
      saved = !!c.name;
    }
    const p = { name: str((saved && c.name) || c.name || c.pushname || c.verifiedName || c.notifyName), phone: phoneOf(wid, c) };
    if (key) people.set(key, p);
    return p;
  }

  // ---------- message → record ----------
  const TYPE_LABEL = {
    chat: 'Text', image: 'Photo', video: 'Video', gif: 'GIF', ptt: 'Voice message', audio: 'Audio', document: 'Document',
    sticker: 'Sticker', vcard: 'Contact', multi_vcard: 'Contacts', location: 'Location', poll_creation: 'Poll',
    revoked: 'Deleted', event_creation: 'Event', call_log: 'Call', ciphertext: 'Waiting for message', system: 'System',
    unknown: 'Unsupported',
  };
  const MEDIA_TYPES = new Set(['image', 'video', 'ptt', 'audio', 'document', 'sticker']);
  const typeOf = (m) => (m.type === 'video' && m.isGif ? 'gif' : String(m.type || 'unknown'));
  const labelOf = (t) => TYPE_LABEL[t] || 'Other';
  const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
  const thumbOf = (m) => {
    const b = m.body;
    return typeof b === 'string' && b.length < 300000 && b.startsWith('/9j/') && B64.test(b) ? 'data:image/jpeg;base64,' + b : '';
  };
  const dur = (s) => {
    const n = Math.round(Number(s) || 0);
    return n ? ` ${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : '';
  };

  function systemText(m, t) {
    const who = (w) => {
      if (!w) return '';
      const p = person(w);
      return p.name || p.phone || 'Someone';
    };
    const author = m.id && m.id.fromMe ? 'You' : who(m.author || m.from);
    let list = '';
    try {
      list = (Array.isArray(m.recipients) ? m.recipients : []).map(who).filter(Boolean).join(', ');
    } catch {
      list = '';
    }
    if (t === 'e2e_notification') return 'Messages and calls are end-to-end encrypted.';
    if (t === 'call_log') return `${m.isVideoCall ? 'Video' : 'Voice'} call`;
    if (t === 'pinned_message') return `${author} pinned a message`;
    if (t !== 'gp2') return 'System notification';
    switch (String(m.subtype || '')) {
      case 'add': return author && list ? `${author} added ${list}` : `${list || author} joined`;
      case 'invite': return `${list || author} joined using an invite link`;
      case 'remove': return `${author} removed ${list}`;
      case 'leave': return `${list || author} left`;
      case 'create': return `${author} created the group`;
      case 'subject': return `${author} changed the group name`;
      case 'description': return `${author} changed the group description`;
      case 'picture': return `${author} changed the group icon`;
      case 'promote': return `${author} made ${list || 'someone'} an admin`;
      case 'demote': return `${author} removed ${list || 'someone'} as admin`;
      case 'announce': return `${author} allowed only admins to send messages`;
      case 'not_announce': return `${author} allowed everyone to send messages`;
      case 'restrict': return `${author} allowed only admins to edit group info`;
      case 'unrestrict': return `${author} allowed everyone to edit group info`;
      case 'ephemeral': return `${author} changed disappearing messages`;
      default: return `Group update (${String(m.subtype || 'other').replace(/_/g, ' ')})`;
    }
  }

  function mainText(m, t) {
    switch (t) {
      case 'chat': return str(m.body);
      case 'image': case 'video': case 'gif': case 'document': return str(m.caption);
      case 'vcard': return str(m.vcardFormattedName);
      case 'multi_vcard':
        try {
          return (m.vcardList || []).map((v) => str(v && (v.displayName || v.vcardFormattedName))).filter(Boolean).join(', ');
        } catch {
          return '';
        }
      case 'location': {
        const lat = Number(m.lat);
        const lng = Number(m.lng);
        const name = str(m.loc).split('\n')[0];
        return (name ? name + ' — ' : '') + (Number.isFinite(lat) && Number.isFinite(lng) ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : '');
      }
      case 'poll_creation': {
        let opts = '';
        try {
          opts = (m.pollOptions || []).map((o) => '• ' + str(o && o.name)).join('\n');
        } catch {
          opts = '';
        }
        return str(m.pollName) + (opts ? '\n' + opts : '');
      }
      case 'event_creation': return str(m.eventName);
      case 'revoked': return 'This message was deleted';
      case 'ciphertext': return 'Waiting for this message';
      default: return '';
    }
  }

  function quotedOf(m) {
    try {
      const q = m.quotedMsg;
      if (!q) return '';
      const qt = q.type === 'video' && q.isGif ? 'gif' : String(q.type || '');
      let text = qt === 'chat' ? str(q.body) : str(q.caption) || (qt ? `[${labelOf(qt)}]` : '');
      text = text.replace(/\s+/g, ' ').trim();
      if (text.length > 200) text = text.slice(0, 199) + '…';
      let who = '';
      const qp = m.quotedParticipant;
      if (qp) {
        const p = person(qp);
        who = p.name || p.phone;
      }
      return who ? `${who}: ${text}` : text;
    } catch {
      return '';
    }
  }

  function record(m, chat, me) {
    const t = typeOf(m);
    if (SKIP_TYPES.has(t)) return null;
    const ts = (Number(m.t) || 0) * 1000;
    const isSystem = ['gp2', 'e2e_notification', 'notification', 'notification_template', 'call_log', 'pinned_message'].includes(t) || m.isNotification;
    const fromMe = !!(m.id && m.id.fromMe);
    let sender = { name: '', phone: '' };
    if (!isSystem) {
      if (fromMe) sender = me;
      else {
        const wid = m.author || m.from || chat.id;
        sender = person(wid, m.senderObj || null);
        if (!sender.name && serverOf(chat.id) !== 'g.us') sender = { name: str(chat.formattedTitle) || sender.name, phone: sender.phone };
      }
    }
    const r = {
      ts,
      fromMe,
      system: !!isSystem,
      type: isSystem ? (t === 'call_log' ? 'call_log' : 'system') : t,
      sender,
      text: isSystem ? systemText(m, t) : mainText(m, t),
      quoted: isSystem ? '' : quotedOf(m),
      edited: !!m.latestEditMsgKey,
      forwarded: !!m.isForwarded,
      viewOnce: !!m.isViewOnce,
      filename: t === 'document' ? str(m.filename) : '',
      duration: t === 'ptt' || t === 'audio' || t === 'video' ? dur(m.duration) : '',
      size: Number(m.size) || 0,
      thumb: t === 'image' || t === 'video' || t === 'gif' ? thumbOf(m) : '',
      msg: MEDIA_TYPES.has(m.type) && m.directPath && m.mediaKey ? m : null, // only while building
      media: null, // { kind: 'embed', url } | { kind: 'file', name } | { kind: 'gone' }
    };
    if (t === 'unknown' && !r.text) r.text = 'Unsupported message';
    return r;
  }

  // ---------- media ----------
  const EXT = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/3gpp': '3gp',
    'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr', 'application/pdf': 'pdf',
  };
  const baseMime = (m) => str(m.mimetype).split(';')[0].trim().toLowerCase() || 'application/octet-stream';
  const noopQpl = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => noopQpl) });

  async function download(m, signal) {
    const ctrl = new AbortController();
    const stop = () => ctrl.abort();
    signal.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, DL_TIMEOUT);
    try {
      const data = await S.dm.downloadAndMaybeDecrypt({
        directPath: m.directPath, encFilehash: m.encFilehash, filehash: m.filehash, mediaKey: m.mediaKey,
        mediaKeyTimestamp: m.mediaKeyTimestamp, type: m.type, mimetype: m.mimetype, signal: ctrl.signal, downloadQpl: noopQpl,
      });
      if (!data) throw new Error('empty');
      const blob = data instanceof Blob ? data : new Blob([data], { type: baseMime(m) });
      if (!blob.size) throw new Error('empty');
      return blob;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  }
  const toDataUrl = (blob) =>
    new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
  const safeName = (s, max = 60) =>
    str(s).replace(/[\u0000-\u001f\u007f<>:"/\\|?*‎‏‪-‮]+/g, ' ').replace(/\s+/g, '_').replace(/^[._]+|[._]+$/g, '').slice(0, max) || 'chat';

  // ---------- HTML ----------
  const esc = (s) => str(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const pad = (n) => String(n).padStart(2, '0');
  const hm = (ms) => {
    const d = new Date(ms);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const ymd = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const dayLabel = (ms) => {
    try {
      return new Date(ms).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    } catch {
      return ymd(ms);
    }
  };
  const shortDay = (ms) => {
    if (!Number.isFinite(ms)) return '—';
    try {
      return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return ymd(ms);
    }
  };
  const fmtBytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B');
  const COLORS = ['#c0392b', '#1e7d4f', '#2a6fdb', '#8e44ad', '#b9770e', '#16879a', '#c2185b', '#5d6d7e'];
  const colorFor = (s) => {
    let h = 0;
    for (const ch of str(s)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return COLORS[h % COLORS.length];
  };
  const CSS = `
*{box-sizing:border-box}body{margin:0;background:#efeae2;color:#111b21;font:14px/1.45 -apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}
header{position:sticky;top:0;z-index:1;background:#f0f2f5;border-bottom:1px solid #d1d7db;padding:12px 16px}
h1{margin:0;font-size:18px;font-weight:600;overflow-wrap:anywhere}.meta{margin-top:2px;font-size:12px;color:#54656f}
main{max-width:860px;margin:0 auto;padding:12px 16px 32px}
.day{text-align:center;margin:16px 0 8px}.day span{display:inline-block;background:#fff;color:#54656f;font-size:12px;padding:4px 12px;border-radius:8px;box-shadow:0 1px .5px rgba(11,20,26,.13)}
.sys{text-align:center;margin:6px 0}.sys span{display:inline-block;max-width:85%;background:#fff8c5;color:#54656f;font-size:12.5px;padding:4px 10px;border-radius:8px}
.m{display:flex;margin:2px 0}.m.out{justify-content:flex-end}
.b{max-width:75%;min-width:80px;background:#fff;border-radius:8px;padding:6px 8px 4px;box-shadow:0 1px .5px rgba(11,20,26,.13);overflow-wrap:anywhere}
.out .b{background:#d9fdd3}.who{font-size:12.5px;font-weight:600;margin-bottom:2px}.who small{font-weight:400;color:#667781;margin-left:6px}
.txt{white-space:pre-wrap}.t{float:right;margin:4px 0 0 10px;font-size:11px;color:#667781}
.fw{font-size:12px;font-style:italic;color:#667781}.q{border-left:4px solid #06cf9c;background:rgba(11,20,26,.05);border-radius:4px;padding:4px 8px;margin:2px 0 4px;font-size:12.5px;color:#54656f;white-space:pre-wrap}
.del,.ph{font-style:italic;color:#667781}img.md{display:block;max-width:100%;width:300px;height:auto;border-radius:6px;margin:2px 0 4px}img.th{width:160px}
video.md{display:block;max-width:100%;width:300px;border-radius:6px;margin:2px 0 4px}audio{display:block;width:260px;max-width:100%;margin:2px 0}
.doc{display:flex;gap:8px;align-items:center;background:rgba(11,20,26,.05);border-radius:6px;padding:8px;margin:2px 0 4px}.doc a{color:#027eb5}
.note{font-size:11.5px;color:#8696a0}footer{text-align:center;font-size:12px;color:#667781;padding:16px}
@media print{body{background:#fff}header{position:static}.m,.sys{break-inside:avoid}.b{box-shadow:none;border:1px solid #d1d7db}}
`;

  function mediaHtml(r) {
    const label = labelOf(r.type) + (r.duration || '');
    const md = r.media;
    if (md && md.kind === 'embed') {
      if (r.type === 'image' || r.type === 'sticker') return `<img class="md" src="${esc(md.url)}" alt="${esc(label)}">`;
      if (r.type === 'gif') return `<video class="md" autoplay loop muted playsinline src="${esc(md.url)}"></video>`;
      if (r.type === 'video') return `<video class="md" controls src="${esc(md.url)}"></video>`;
      if (r.type === 'ptt' || r.type === 'audio') return `<audio controls src="${esc(md.url)}"></audio>`;
      return `<div class="doc">📄 <a download="${esc(r.filename || 'file')}" href="${esc(md.url)}">${esc(r.filename || label)}</a> <span class="note">${fmtBytes(r.size)}</span></div>`;
    }
    const thumb = r.thumb ? `<img class="md th" src="${esc(r.thumb)}" alt="${esc(label)} (preview)">` : '';
    if (md && md.kind === 'file') {
      return `${thumb}<div class="doc">${r.type === 'document' ? '📄' : '📎'} <a href="${esc(md.name)}">${esc(r.filename || md.name)}</a> <span class="note">${fmtBytes(r.size)} · separate file</span></div>`;
    }
    const why = md && md.kind === 'gone' ? ' · no longer on WhatsApp' : md && md.kind === 'skip' ? ' · not saved (size limit)' : '';
    if (r.type === 'document') return `<div class="doc">📄 ${esc(r.filename || 'Document')} <span class="note">${r.size ? fmtBytes(r.size) : ''}${why}</span></div>`;
    return thumb + `<div class="ph">[${esc(label)}${r.viewOnce ? ', view once' : ''}]${why ? `<span class="note">${why}</span>` : ''}</div>`;
  }

  function bubbleHtml(r, isGroup) {
    if (r.system) return `<div class="sys"><span>${esc(r.text)} · ${hm(r.ts)}</span></div>`;
    const parts = [];
    if (isGroup && !r.fromMe) {
      const n = r.sender.name || r.sender.phone || 'Unknown';
      parts.push(`<div class="who" style="color:${colorFor(n)}"><bdi>${esc(n)}</bdi>${r.sender.name && r.sender.phone ? `<small><bdi>${esc(r.sender.phone)}</bdi></small>` : ''}</div>`);
    }
    if (r.forwarded) parts.push('<div class="fw">Forwarded</div>');
    if (r.quoted) parts.push(`<div class="q" dir="auto">${esc(r.quoted)}</div>`);
    if (r.type === 'revoked') parts.push(`<div class="del">🚫 ${esc(r.text)}</div>`);
    else {
      if (MEDIA_TYPES.has(r.type) || r.type === 'gif') parts.push(mediaHtml(r));
      if (r.type === 'location') parts.push('<div class="ph">[Location]</div>');
      if (r.type === 'vcard' || r.type === 'multi_vcard') parts.push(`<div class="ph">[${esc(labelOf(r.type))}]</div>`);
      if (r.type === 'poll_creation') parts.push('<div class="ph">[Poll]</div>');
      if (r.text) parts.push(`<div class="txt" dir="auto">${esc(r.text)}</div>`);
    }
    parts.push(`<span class="t">${r.edited ? 'Edited · ' : ''}${hm(r.ts)}</span><div style="clear:both"></div>`);
    return `<div class="m ${r.fromMe ? 'out' : 'in'}"><div class="b">${parts.join('')}</div></div>`;
  }

  // ---------- loading history ----------
  async function loadHistory(chat, fromMs, gap, signal, progress) {
    const coll = chat.msgs;
    let stuck = 0;
    let last = 0;
    let batches = 0;
    for (;;) {
      const arr = coll.getModelsArray();
      const oldest = arr.length ? (Number(arr[0].t) || 0) * 1000 : NaN;
      progress(0, 0, `Loaded ${arr.length.toLocaleString()} message${arr.length === 1 ? '' : 's'} (back to ${shortDay(oldest)})`);
      const st = coll.msgLoadState;
      if (st && st.noEarlierMsgs) return { complete: true, batches };
      if (fromMs && Number.isFinite(oldest) && oldest < fromMs) return { complete: false, batches };
      const wait = last + gap - Date.now();
      await wab.exp.pace(signal, wait > 0 ? wait : 0);
      const before = coll.length;
      let timer;
      try {
        await Promise.race([
          Promise.resolve(S.loadEarlier({ chat, msgCollection: coll })),
          new Promise((resolve) => (timer = setTimeout(resolve, LOAD_TIMEOUT))),
        ]);
      } catch (err) {
        console.warn('[wab] loading earlier messages failed', err);
      } finally {
        clearTimeout(timer);
      }
      last = Date.now();
      batches++;
      wab.exp.checkCancel(signal);
      if (coll.length === before) {
        if (++stuck >= 3) return { complete: false, stuck: true, batches }; // WhatsApp gives nothing more
      } else stuck = 0;
    }
  }

  function parseDay(v, end) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(v));
    if (!m) return 0;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (end ? 1 : 0));
    return end ? d.getTime() - 1 : d.getTime();
  }

  // ---------- the action ----------
  async function run(o, { progress, signal }) {
    S = S || getStores();
    if (!S) throw new Error('WhatsApp chat list not found');
    const pick = Array.isArray(o[CHAT_KEY]) ? String(o[CHAT_KEY][0] || OPEN) : OPEN;
    const chat = pick === OPEN ? wab.wa.getActiveChat() : S.Chat.get(pick);
    if (!chat) throw new Error(pick === OPEN ? 'Open a chat first, or pick one in the list' : 'Chat not found');
    if (!chat.msgs || typeof chat.msgs.getModelsArray !== 'function') throw new Error('This chat has no messages to export');
    const format = ['html', 'xlsx', 'csv'].includes(o.exportChatFormat) ? o.exportChatFormat : 'html';
    const speed = o.exportChatSpeed === 'fast' ? 'fast' : 'safe';
    const withMedia = format === 'html' && !!o.exportChatMedia && !!S.dm;
    const fromMs = parseDay(o.exportChatFrom, false);
    const toMs = parseDay(o.exportChatTo, true) || Infinity;
    if (fromMs && toMs < fromMs) throw new Error('"From" is after "To"');
    const chatName = str(chat.formattedTitle || chat.name) || userOf(chat.id) || 'Chat';
    const isGroup = serverOf(chat.id) === 'g.us';
    people.clear();

    // 1. older history, paced
    const loaded = await loadHistory(chat, fromMs, GAP[speed], signal, progress);

    // 2. records in the date range
    const me = meInfo();
    const all = chat.msgs.getModelsArray();
    const recs = [];
    for (let i = 0; i < all.length; i++) {
      if (i % CHUNK === 0) {
        progress(i, all.length, `Reading messages ${i.toLocaleString()} of ${all.length.toLocaleString()}`);
        await wab.exp.pace(signal);
      }
      const m = all[i];
      if (!m) continue;
      const ts = (Number(m.t) || 0) * 1000;
      if ((fromMs && ts < fromMs) || ts > toMs) continue;
      let r = null;
      try {
        r = record(m, chat, me);
      } catch (err) {
        console.warn('[wab] message skipped', err);
      }
      if (r) recs.push(r);
    }
    recs.sort((a, b) => a.ts - b.ts);
    if (!recs.length) throw new Error('No messages in this date range');

    const base = `whatsapp_chat_${safeName(chatName)}_${wab.exp.stamp()}`;
    const file = `${base}.${format}`;

    // 3. media (HTML only): small → inside the file; large → separate files after it
    const queue = [];
    let embedded = 0;
    let embedBytes = 0;
    let gone = 0;
    let skipped = 0;
    if (withMedia) {
      const withM = recs.filter((r) => r.msg);
      let fileBytes = 0;
      let n = 0;
      let lastDl = 0;
      for (let i = 0; i < withM.length; i++) {
        const r = withM[i];
        progress(i, withM.length, `Media ${i + 1} of ${withM.length}`);
        const size = r.size;
        if (size && size <= EMBED_MAX && embedBytes + size <= EMBED_TOTAL) {
          const wait = lastDl + MEDIA_GAP[speed] - Date.now();
          await wab.exp.pace(signal, wait > 0 ? wait : 0);
          lastDl = Date.now();
          try {
            const blob = await download(r.msg, signal);
            r.media = { kind: 'embed', url: await toDataUrl(blob) };
            embedded++;
            embedBytes += blob.size;
          } catch (err) {
            wab.exp.checkCancel(signal);
            r.media = { kind: 'gone' };
            gone++;
          }
        } else if (size && size <= FILE_MAX && fileBytes + size <= FILES_TOTAL) {
          n++;
          const ext = r.type === 'document' && /\.[A-Za-z0-9]{1,8}$/.test(r.filename) ? '' : '.' + (EXT[baseMime(r.msg)] || 'bin');
          const tail = r.type === 'document' && r.filename ? safeName(r.filename, 80) : labelOf(r.type).toLowerCase().replace(/\s+/g, '_');
          r.media = { kind: 'file', name: `${base}_${String(n).padStart(3, '0')}_${tail}${ext}` };
          fileBytes += size;
          queue.push(r);
        } else {
          r.media = { kind: 'skip' };
          skipped++;
        }
      }
    }

    // 4. the file
    progress(recs.length, recs.length, `Writing ${recs.length.toLocaleString()} messages…`);
    await wab.exp.pace(signal);
    let blob;
    if (format === 'html') {
      const range = `${shortDay(recs[0].ts)} – ${shortDay(recs[recs.length - 1].ts)}`;
      const out = [
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`,
        `<title>${esc(chatName)} — WhatsApp chat</title><style>${CSS}</style></head><body>`,
        `<header><h1>${esc(chatName)}</h1><div class="meta">${recs.length.toLocaleString()} messages · ${esc(range)} · exported ${esc(wab.exp.dateTime(Date.now()))}</div></header><main>`,
      ];
      let day = '';
      for (let i = 0; i < recs.length; i++) {
        if (i && i % 2000 === 0) await wab.exp.pace(signal);
        const r = recs[i];
        const d = ymd(r.ts);
        if (d !== day) {
          day = d;
          out.push(`<div class="day"><span>${esc(dayLabel(r.ts))}</span></div>`);
        }
        out.push(bubbleHtml(r, isGroup));
        r.media = r.media && r.media.kind === 'embed' ? { kind: 'done' } : r.media; // let the data URL go
      }
      out.push(`</main><footer>Exported with WhatsApp Web Tools.${loaded.stuck ? ' Older messages may exist that WhatsApp Web could not load.' : ''}</footer></body></html>`);
      blob = new Blob(out, { type: 'text/html;charset=utf-8' });
    } else {
      const rows = recs.map((r) => ({
        date: ymd(r.ts),
        time: hm(r.ts),
        name: r.system ? '' : r.sender.name,
        phone: r.system ? '' : r.sender.phone,
        dir: r.system ? 'system' : r.fromMe ? 'sent' : 'received',
        type: labelOf(r.type) + (r.viewOnce ? ' (view once)' : ''),
        text: r.text + (r.edited ? ' (edited)' : ''),
        quoted: r.quoted,
        file: r.filename,
      }));
      const columns = [
        { key: 'date', title: 'Date', width: 11 },
        { key: 'time', title: 'Time', width: 7 },
        { key: 'name', title: 'Sender name', width: 24 },
        { key: 'phone', title: 'Sender number', width: 17 },
        { key: 'dir', title: 'Direction', width: 10 },
        { key: 'type', title: 'Type', width: 14 },
        { key: 'text', title: 'Text/caption', width: 60 },
        { key: 'quoted', title: 'Quoted message', width: 40 },
        { key: 'file', title: 'Attachment file name', width: 28 },
      ];
      blob = format === 'csv' ? wab.exp.toCsv(rows, columns) : wab.exp.toXlsx([{ name: chatName, columns, rows }]);
    }
    wab.exp.checkCancel(signal); // Cancel → no file
    wab.exp.saveFile(blob, file);
    blob = null;

    // 5. large media as separate files, one at a time
    let saved = 0;
    for (let i = 0; i < queue.length; i++) {
      const r = queue[i];
      progress(i, queue.length, `Saving media file ${i + 1} of ${queue.length}`);
      await wab.exp.pace(signal, MEDIA_GAP[speed]);
      try {
        const b = await download(r.msg, signal);
        wab.exp.saveFile(b, r.media.name);
        saved++;
      } catch (err) {
        wab.exp.checkCancel(signal);
        gone++;
      }
    }
    for (const r of recs) r.msg = null;

    let text = `Exported ${recs.length.toLocaleString()} messages from "${chatName}" to ${file}.`;
    if (withMedia) {
      text += ` Media: ${embedded} in the file, ${saved} saved next to it`;
      if (gone) text += `, ${gone} no longer available`;
      if (skipped) text += `, ${skipped} over the size limit`;
      text += '.';
    }
    if (loaded.stuck) text += ` WhatsApp Web could not load anything older than ${shortDay(recs[0].ts)}.`;
    else if (loaded.complete && fromMs && recs[0].ts > fromMs + 86400000) text += ` The chat's history on WhatsApp Web starts ${shortDay(recs[0].ts)}.`;
    return text;
  }

  // ---------- chat choices for the panel ----------
  function reportChoices() {
    try {
      S = S || getStores();
      if (!S || !wab.reportOptions) return;
      const chats = S.Chat.getModelsArray()
        .filter((c) => c && c.id && ['c.us', 'lid', 'g.us'].includes(serverOf(c.id)))
        .sort((a, b) => (Number(b.t) || 0) - (Number(a.t) || 0))
        .slice(0, 499)
        .map((c) => ({ value: idOf(c.id), label: str(c.formattedTitle || c.name) || userOf(c.id), hint: serverOf(c.id) === 'g.us' ? 'Group' : '' }))
        .filter((x) => x.value);
      wab.reportOptions(CHAT_KEY, [{ value: OPEN, label: 'Chat open now', hint: '' }, ...chats]);
    } catch (err) {
      console.warn('[wab] chat choices failed', err);
    }
  }
  let reportTimer = 0;
  const reportSoon = () => {
    clearTimeout(reportTimer);
    reportTimer = setTimeout(reportChoices, 2000);
  };

  function unavailable(reason) {
    try {
      wab.reportStatus && wab.reportStatus(KEY, false, reason);
    } catch {
      /* ignore */
    }
  }

  if (!wab.wa || !wab.wa.ready || !wab.exp) return unavailable('Internals access layer missing');
  wab.wa.ready.then(
    () => {
      S = getStores();
      if (!S) return unavailable('WhatsApp message loading not found in this WhatsApp version');
      wab.onAction(KEY, run);
      wab.reportStatus && wab.reportStatus(KEY, true);
      reportChoices();
      try {
        S.Chat.on('add remove', reportSoon);
      } catch {
        /* timers below */
      }
      setTimeout(reportChoices, 15000);
      setTimeout(reportChoices, 60000);
    },
    (err) => unavailable(String((err && err.message) || err))
  );
})();
