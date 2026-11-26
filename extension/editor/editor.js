/* WhatsApp Web Tools — F27/F28 Editor in the right panel (isolated world). TASK-026.
 *
 * Rebuilds the writing features of the Post Formatter extension (studied, not copied) inside
 * WhatsApp: styles (WhatsApp markers or Unicode sans/serif), 20+ Unicode fonts, lists, symbols,
 * ":" emoji, Smart Paste, Markdown as you type, undo/redo, drafts, a Library (Drafts, LinkedIn
 * saved posts and insights), previews (WhatsApp, LinkedIn, X, Threads, Facebook) and
 * sending: into the open chat's message box (not sent) or to chosen chats (paced, page/editor-send.js).
 * No sign-in, no accounts, no Pro, no AI.
 *
 * Uses: window.__wabRpanel (rpanel.js), __wabStyles (styles.js), __wabSymbols (symbols.js),
 * __wabPreviews (previews.js), __wabLiLibrary (li-library.js), __wabFormat (shared/waformat.js).
 * Storage (chrome.storage.local): wabEditorText, wabEditorDrafts, wabEditorRecent, wabLiSaved,
 * wabLiInsights; reads wabSettings (owned by settings.js).
 */
(() => {
  'use strict';
  if (window.__wabEditorLoaded) return;
  window.__wabEditorLoaded = true;

  const S = window.__wabStyles;
  const SYM = window.__wabSymbols;
  const PV = window.__wabPreviews;
  const LIB = window.__wabLiLibrary;
  const RP = window.__wabRpanel;
  if (!S || !SYM || !PV || !RP) return;

  const KEY = { settings: 'wabSettings', text: 'wabEditorText', drafts: 'wabEditorDrafts', recent: 'wabEditorRecent', saved: 'wabLiSaved', insights: 'wabLiInsights', ui: 'wabEditorUi' };
  const DEF = {
    edBold: 'whatsapp', edItalic: 'whatsapp', edBoldItalic: 'whatsapp', edSmartPaste: true, edMarkdown: true,
    edColonEmoji: true, edFontSize: 14, forwardMax: 20, liFold: true, liHook: true,
  };
  const WA_LIMIT = 65536;
  const STORAGE_WARN = 9 * 1024 * 1024;

  // ---------- storage ----------
  const alive = () => {
    try {
      return !!(chrome && chrome.runtime && chrome.runtime.id && chrome.storage);
    } catch {
      return false;
    }
  };
  const get = (keys) =>
    new Promise((res) => {
      if (!alive()) return res({});
      try {
        chrome.storage.local.get(keys, (r) => res(r || {}));
      } catch {
        res({});
      }
    });
  const set = (obj) => {
    if (!alive()) return;
    try {
      chrome.storage.local.set(obj);
    } catch {
      /* page keeps working */
    }
  };
  let st = { ...DEF };
  const setting = (k) => (st[k] === undefined ? DEF[k] : st[k]);

  // ---------- helpers ----------
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const ICON = {
    preview: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    library: '<path d="M5 4h4v16H5zM10 4h4v16h-4z"/><path d="M15.5 4.7l3.8-1 3.7 15.5-3.8.9z"/>',
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h7V3M8 21v-7h8v7"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    clear: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/>',
    back: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
    more: '<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>',
    send: '<path d="M3 20.5 21.5 12 3 3.5 3 10l13 2-13 2z"/>',
    chats: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2"/><path d="M9 9.5h.01M15 9.5h.01"/>',
    quote: '<path d="M5 6v12M9 9h10M9 13h10M9 17h6"/>',
  };
  const svg = (name, size = 20) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;

  // ---------- requests to the page script (page/editor-send.js, MAIN world) ----------
  const pending = new Map();
  function ask(type, payload = {}, timeout = 8000) {
    const reqId = 'ed-' + uid();
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        pending.delete(reqId);
        resolve({ ok: false, text: 'No answer from WhatsApp’s page' });
      }, timeout);
      pending.set(reqId, (d) => {
        clearTimeout(t);
        resolve(d);
      });
      window.postMessage({ source: 'wab', dir: 'to-page', type, reqId, ...payload }, location.origin);
    });
  }
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.source !== 'wab' || d.dir !== 'to-ext') return;
    if (d.type === 'editor-reply' && pending.has(d.reqId)) {
      const cb = pending.get(d.reqId);
      pending.delete(d.reqId);
      cb(d);
    } else if ((d.type === 'action-progress' || d.type === 'action-result') && job && d.requestId === job.requestId) {
      onJob(d);
    }
  });

  // ======================= UI =======================
  let root = null;
  let ta = null;
  let el = {}; // named parts
  let built = false;
  let view = 'editor';
  let libTab = 'drafts';
  let previewOn = false;
  let pvTab = 'whatsapp';
  let pvDevice = 'desktop';
  let pvExpanded = false;
  let drafts = [];
  let current = null; // id of the draft being edited
  let savedText = ''; // text of that draft when loaded/saved
  let recent = [];
  let liSaved = [];
  let liInsights = null;
  const libUi = { q: '', status: '', folder: '', tag: '', savedQ: '', savedAuthor: '', savedSort: 'newest', insSort: 'date', insDir: 'desc' };

  function build() {
    const body = RP.body('editor');
    const actions = RP.actions('editor');
    if (!body || !actions) return false;
    const I = (k, n = 20) => (window.__wabIcon ? window.__wabIcon(k, n) : '');
    // WhatsApp's own formatting set (its selection toolbar): B, I, S, code, numbered, bulleted, quote
    const FMT = [
      ['st:bold', 'bold', 'Bold (Ctrl+B)'],
      ['st:italic', 'italic', 'Italic (Ctrl+I)'],
      ['st:strike', 'strike', 'Strikethrough (Ctrl+Shift+X)'],
      ['st:underline', 'underline', 'Underline (Ctrl+U)'],
      ['st:code', 'code', 'Inline code'],
      ['st:mono', 'mono', 'Monospace'],
      ['list:numbered', 'listNum', 'Numbered list'],
      ['list:waBullet', 'listBul', 'Bulleted list'],
      ['st:quote', 'quote', 'Quote'],
    ];
    const fmtBtn = ([act, ico, label]) => `<button type="button" class="wab-ibtn" data-act="${act}" title="${label}" aria-label="${label.replace(/ \(.*/, '')}">${I(ico)}</button>`;
    actions.innerHTML =
      `<button type="button" class="wab-ibtn" data-act="preview" aria-pressed="false" title="Preview" aria-label="Preview">${I('preview', 24)}</button>` +
      `<button type="button" class="wab-ibtn" data-act="library" title="Drafts, saved posts and insights" aria-label="Library">${I('folder', 24)}</button>` +
      `<button type="button" class="wab-ibtn" data-act="save" title="Save as draft" aria-label="Save as draft">${I('bookmark', 24)}</button>` +
      `<button type="button" class="wab-ibtn" data-act="draft-menu" aria-label="Draft options" title="Draft options">${I('more', 24)}</button>`;
    body.innerHTML = `
<div class="wab-ed">
  <div class="wab-ed-view" data-view="editor">
    <div class="wab-ed-fmt" role="toolbar" aria-label="Formatting">${FMT.map(fmtBtn).join('')}</div>
    <div class="wab-ed-tools" role="toolbar" aria-label="More tools">
      <button type="button" class="wab-chip wab-chip-ico" data-act="menu:fonts" aria-haspopup="true" title="Fonts" aria-label="Fonts">𝒜a${I('chevronDown', 18)}</button>
      <button type="button" class="wab-chip wab-chip-ico" data-act="menu:lists" aria-haspopup="true" title="More list styles" aria-label="More list styles">${I('listBul', 18)}${I('chevronDown', 18)}</button>
      <button type="button" class="wab-chip wab-chip-ico" data-act="menu:case" aria-haspopup="true" title="Change case" aria-label="Change case">Aa${I('chevronDown', 18)}</button>
      <span class="wab-ed-grow"></span>
      <button type="button" class="wab-ibtn" data-act="menu:symbols" aria-haspopup="true" title="Emoji and symbols" aria-label="Emoji and symbols">${I('mood')}</button>
      <button type="button" class="wab-ibtn" data-act="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${I('undo')}</button>
      <button type="button" class="wab-ibtn" data-act="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">${I('redo')}</button>
      <button type="button" class="wab-ibtn" data-act="copy" title="Copy to clipboard" aria-label="Copy to clipboard">${I('copy')}</button>
      <button type="button" class="wab-ibtn" data-act="clear" title="Clear text" aria-label="Clear text">${I('delete')}</button>
    </div>
    <div class="wab-ed-boxwrap">
      <div class="wab-ed-card">
        <textarea class="wab-ed-box" data-autofocus spellcheck="true" aria-label="Text" placeholder="Type or paste your text, select it and pick a style"></textarea>
        <div class="wab-ed-status"><span class="wab-ed-count" aria-live="polite"></span><span class="wab-ed-warn"></span></div>
      </div>
      <div class="wab-ed-colon" role="listbox" aria-label="Suggestions" hidden></div>
    </div>
    <div class="wab-ed-preview" hidden>
      <div class="wab-pv-tabs" role="tablist" aria-label="Preview">${PV.PLATFORMS.map((p) => `<button type="button" role="tab" class="wab-chip" data-pv="${p.id}">${p.name}</button>`).join('')}</div>
      <div class="wab-pv-body wab-pvx"></div>
    </div>
    <div class="wab-ed-foot">
      <div class="wab-ed-progress" role="status" hidden><span></span><button type="button" class="wab-link" data-act="job-cancel">Cancel</button></div>
      <button type="button" class="wab-btn" data-act="insert" title="Puts the text in the message box of the open chat. You press Enter to send.">${I('chat', 20)} Send to open chat</button>
      <button type="button" class="wab-btn wab-primary" data-act="picker">${I('send', 20)} Send to chats</button>
    </div>
  </div>
  <div class="wab-ed-view" data-view="library" hidden>
    <div class="wab-ed-subhead"><button type="button" class="wab-ibtn" data-act="back" aria-label="Back to editor">${I('back', 24)}</button><span>Library</span></div>
    <div class="wab-lib-tabs" role="tablist"><button type="button" role="tab" class="wab-chip" data-lib="drafts">Drafts</button><button type="button" role="tab" class="wab-chip" data-lib="saved">Saved posts</button><button type="button" role="tab" class="wab-chip" data-lib="insights">Insights</button></div>
    <div class="wab-lib-body"></div>
  </div>
  <div class="wab-ed-view" data-view="picker" hidden>
    <div class="wab-ed-subhead"><button type="button" class="wab-ibtn" data-act="back" aria-label="Back to editor">${I('back', 24)}</button><span>Send to chats</span></div>
    <div class="wab-pk-body"></div>
  </div>
  <div class="wab-ed-pop" hidden></div>
  <div class="wab-ed-toast" role="status" hidden><span></span><button type="button" class="wab-ed-toast-btn" hidden></button></div>
</div>`;
    root = body.querySelector('.wab-ed');
    ta = root.querySelector('.wab-ed-box');
    el = {
      count: root.querySelector('.wab-ed-count'),
      warn: root.querySelector('.wab-ed-warn'),
      preview: root.querySelector('.wab-ed-preview'),
      pvBody: root.querySelector('.wab-pv-body'),
      colon: root.querySelector('.wab-ed-colon'),
      progress: root.querySelector('.wab-ed-progress'),
      pop: root.querySelector('.wab-ed-pop'),
      toast: root.querySelector('.wab-ed-toast'),
      libBody: root.querySelector('.wab-lib-body'),
      pkBody: root.querySelector('.wab-pk-body'),
      actions,
      insertBtn: root.querySelector('[data-act="insert"]'),
      pickerBtn: root.querySelector('[data-act="picker"]'),
    };
    actions.addEventListener('click', onClick);
    root.addEventListener('click', onClick);
    // Esc closes a menu first, then leaves the Library / picker; only then does it close the panel (rpanel.js)
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (!el.pop.hidden) {
        e.preventDefault();
        closePop();
      } else if (pk && pk.confirm) {
        e.preventDefault();
        pk.confirm = false;
        renderConfirm();
      } else if (view !== 'editor') {
        e.preventDefault();
        pk = null;
        showView('editor');
      }
    });
    root.addEventListener('input', onLibInput);
    root.addEventListener('change', onLibInput);
    ta.addEventListener('input', onInput);
    ta.addEventListener('keydown', onKey);
    ta.addEventListener('paste', onPaste);
    ta.addEventListener('select', updateState);
    ta.addEventListener('click', hideColon);
    ta.addEventListener('blur', () => setTimeout(() => (hideColon(), document.activeElement !== ta && hideSelbar()), 150));
    for (const ev of ['mouseup', 'keyup', 'select']) ta.addEventListener(ev, () => requestAnimationFrame(placeSelbar));
    ta.addEventListener('scroll', hideSelbar);
    el.selbar = root.querySelector('.wab-ed-selbar'); // removed at the owner's request (follow-up 3)
    if (el.selbar) el.selbar.addEventListener('mousedown', (e) => {
      const b = e.target.closest('[data-act]');
      e.preventDefault();
      if (!b) return;
      onClick({ target: b });
      requestAnimationFrame(placeSelbar);
    });
    document.addEventListener('mousedown', (e) => {
      if (!el.pop.hidden && !el.pop.contains(e.target) && !e.target.closest('[data-act^="menu:"],[data-act="draft-menu"],[data-act^="d-more:"]')) closePop();
    });
    built = true;
    return true;
  }

  // ---------- text + history ----------
  const hist = { stack: [], at: -1, typingTimer: 0 };
  const snap = () => ({ v: ta.value, s: ta.selectionStart, e: ta.selectionEnd });
  function record() {
    const cur = snap();
    const top = hist.stack[hist.at];
    if (top && top.v === cur.v) {
      top.s = cur.s;
      top.e = cur.e;
      return;
    }
    hist.stack = hist.stack.slice(0, hist.at + 1);
    hist.stack.push(cur);
    if (hist.stack.length > 200) hist.stack.shift();
    hist.at = hist.stack.length - 1;
  }
  function undo() {
    clearTimeout(hist.typingTimer);
    record();
    if (hist.at <= 0) return;
    hist.at--;
    restore(hist.stack[hist.at]);
  }
  function redo() {
    if (hist.at >= hist.stack.length - 1) return;
    hist.at++;
    restore(hist.stack[hist.at]);
  }
  function restore(x) {
    ta.value = x.v;
    ta.setSelectionRange(x.s, x.e);
    changed(false);
  }
  /** Replace [s, e) with `text`, select it (or put the caret after it), record one undo step. */
  function replace(s, e, text, select = true) {
    record();
    ta.focus({ preventScroll: true });
    ta.setRangeText(text, s, e, select ? 'select' : 'end');
    changed();
  }
  let saveTimer = 0;
  function changed(rec = true) {
    if (rec) record();
    updateState();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => set({ [KEY.text]: { text: ta.value, draftId: current } }), 400);
    if (previewOn) renderPreview();
  }
  function onInput(e) {
    clearTimeout(hist.typingTimer);
    hist.typingTimer = setTimeout(record, 600);
    if (e.inputType === 'insertText' && e.data) {
      if (setting('edMarkdown') && /[*_~]/.test(e.data)) markdownTyping();
    }
    colonCheck(e);
    hideSelbar();
    changed(false);
  }

  /** Selection, or the current word (styles) / current lines (lists, quote) when nothing is selected. */
  function range(kind) {
    let s = ta.selectionStart;
    let e = ta.selectionEnd;
    const v = ta.value;
    if (kind === 'lines') {
      s = v.lastIndexOf('\n', s - 1) + 1;
      const n = v.indexOf('\n', e > s && v[e - 1] === '\n' ? e - 1 : e);
      e = n < 0 ? v.length : n;
      return [s, e];
    }
    if (s === e) {
      const left = v.slice(0, s).match(/[^\s]*$/)[0].length;
      const right = v.slice(s).match(/^[^\s]*/)[0].length;
      s -= left;
      e += right;
    }
    return [s, e];
  }
  function applyStyle(kind) {
    const [s, e] = kind === 'quote' ? range('lines') : range('word');
    if (s === e) return toast('Select some text first');
    const t = ta.value.slice(s, e);
    const variant =
      kind === 'bold' ? setting('edBold') : kind === 'italic' ? setting('edItalic') : kind === 'boldItalic' ? setting('edBoldItalic') : 'whatsapp';
    replace(s, e, S.emphasis(t, kind, variant));
  }
  function applyFont(id) {
    const [s, e] = range('word');
    if (s === e) return toast('Select some text first');
    replace(s, e, S.font(ta.value.slice(s, e), id));
  }
  function applyList(id) {
    const [s, e] = range('lines');
    replace(s, e, S.list(ta.value.slice(s, e), id));
  }
  function applyCase(mode) {
    const [s, e] = range('word');
    if (s === e) return toast('Select some text first');
    replace(s, e, S.caseOf(ta.value.slice(s, e), mode));
  }
  function insertText(text) {
    const s = ta.selectionStart;
    replace(s, ta.selectionEnd, text, false);
  }

  // ---------- markdown as you type ----------
  function markdownTyping() {
    const pos = ta.selectionStart;
    if (pos !== ta.selectionEnd) return;
    const v = ta.value;
    const lineStart = v.lastIndexOf('\n', pos - 1) + 1;
    const line = v.slice(lineStart, pos);
    const rules = [
      [/\*\*([^*\n]+?)\*\*$/, (x) => S.emphasis(x, 'bold', setting('edBold'))],
      [/~~([^~\n]+?)~~$/, (x) => S.emphasis(x, 'strike', 'whatsapp')],
      [/__([^_\n]+?)__$/, (x) => S.font(x, 'underline')],
    ];
    // single markers are WhatsApp's own syntax: only converted when that style isn't WhatsApp
    if (setting('edBold') !== 'whatsapp') rules.push([/(?:^|[\s(])\*([^*\s](?:[^*\n]*[^*\s])?)\*$/, (x) => S.emphasis(x, 'italic', setting('edItalic') === 'whatsapp' ? 'sans' : setting('edItalic'))]);
    if (setting('edItalic') !== 'whatsapp') rules.push([/(?:^|[\s(])_([^_\s](?:[^_\n]*[^_\s])?)_$/, (x) => S.emphasis(x, 'italic', setting('edItalic'))]);
    for (const [re, fn] of rules) {
      const m = re.exec(line);
      if (!m) continue;
      const full = m[0].replace(/^[\s(]/, '');
      const start = pos - full.length;
      const out = fn(m[1]);
      if (out === full) return;
      replace(start, pos, out, false);
      return;
    }
  }

  // ---------- ":" emoji suggestions ----------
  let colon = null; // { start, word, items, sel, filter }
  function colonCheck(e) {
    if (!setting('edColonEmoji')) return hideColon();
    const pos = ta.selectionStart;
    if (pos !== ta.selectionEnd) return hideColon();
    const before = ta.value.slice(0, pos);
    const m = /(^|\s):([\p{L}\p{N}_+-]{2,30})(:?)$/u.exec(before);
    if (!m) return hideColon();
    const start = pos - m[2].length - 1 - m[3].length;
    const filter = colon ? colon.filter : 'all';
    const items = SYM.suggest(m[2], filter, 8);
    if (m[3]) {
      // closed with a second ":" → best match
      if (items.length && e && e.inputType === 'insertText') {
        hideColon();
        replace(start, pos, items[0].c, false);
        remember(items[0].c);
      }
      return;
    }
    colon = { start, word: m[2], items, sel: 0, filter };
    renderColon();
  }
  function renderColon() {
    if (!colon) return;
    const chips = ['all', 'emoji', 'kaomoji', 'symbols']
      .map((f) => `<button type="button" class="wab-chip${colon.filter === f ? ' on' : ''}" data-act="colon-f:${f}">${f === 'all' ? 'All' : f[0].toUpperCase() + f.slice(1)}</button>`)
      .join('');
    el.colon.innerHTML =
      `<div class="wab-colon-chips">${chips}</div>` +
      (colon.items.length
        ? colon.items
            .map((x, i) => `<div class="wab-colon-item${i === colon.sel ? ' on' : ''}" role="option" aria-selected="${i === colon.sel}" data-act="colon-pick:${i}"><span class="wab-colon-c">${esc(x.c)}</span><span>${esc(x.k.split(' ')[0])}</span></div>`)
            .join('')
        : '<div class="wab-colon-none">No results found</div>') +
      '<div class="wab-colon-foot"><span>↑↓ Enter to insert</span><button type="button" class="wab-link" data-act="colon-off" title="Stop showing this list when you type a colon">Turn off</button></div>';
    el.colon.hidden = false;
  }
  function hideColon() {
    colon = null;
    if (el.colon) el.colon.hidden = true;
  }
  function pickColon(i) {
    if (!colon || !colon.items[i]) return;
    const x = colon.items[i];
    const start = colon.start;
    const end = start + colon.word.length + 1;
    hideColon();
    replace(start, end, x.c, false);
    remember(x.c);
  }

  // ---------- keyboard ----------
  function onKey(e) {
    if (colon && !el.colon.hidden) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = colon.items.length || 1;
        colon.sel = (colon.sel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
        return renderColon();
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && colon.items.length) {
        e.preventDefault();
        const x = colon.items[colon.sel];
        const c = colon;
        hideColon();
        replace(c.start, c.start + c.word.length + 1, x.c, false);
        remember(x.c);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        return hideColon();
      }
    }
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const k = e.key.toLowerCase();
    let handled = true;
    if (k === 'b' && !e.shiftKey) applyStyle('bold');
    else if (k === 'i' && !e.shiftKey) applyStyle('italic');
    else if (k === 'u' && !e.shiftKey) applyStyle('underline');
    else if (k === 'x' && e.shiftKey) applyStyle('strike');
    else if (k === 'z' && !e.shiftKey) undo();
    else if ((k === 'z' && e.shiftKey) || k === 'y') redo();
    else if (k === 's') saveDraft();
    else handled = false;
    if (handled) e.preventDefault();
  }

  // ---------- smart paste ----------
  function onPaste(e) {
    const cd = e.clipboardData;
    if (!cd || !setting('edSmartPaste')) return;
    const html = cd.getData('text/html');
    const txt = cd.getData('text/plain');
    let out = null;
    if (html && /<(b|strong|i|em|u|s|strike|del|code|pre|li|h[1-6])\b|font-weight|font-style|text-decoration/i.test(html)) out = fromHtml(html);
    else if (txt && looksMarkdown(txt)) out = fromMarkdown(txt);
    if (out == null || out === txt) return;
    e.preventDefault();
    const s = ta.selectionStart;
    replace(s, ta.selectionEnd, out, false);
    const end = ta.selectionStart;
    toast('Pasted with formatting', 'Undo', () => replace(s, end, txt, false));
  }
  function styled(text, f) {
    if (!text.trim()) return text;
    const lead = text.match(/^\s*/)[0];
    const trail = text.match(/\s*$/)[0];
    let t = text.trim();
    if (f.code) t = S.emphasis(t, 'code');
    else {
      if (f.b && f.i) t = S.emphasis(t, 'boldItalic', setting('edBoldItalic'));
      else if (f.b) t = S.emphasis(t, 'bold', setting('edBold'));
      else if (f.i) t = S.emphasis(t, 'italic', setting('edItalic'));
      if (f.s) t = S.emphasis(t, 'strike', 'whatsapp');
      if (f.u) t = S.font(t, 'underline');
    }
    return lead + t + trail;
  }
  function fromHtml(html) {
    let doc;
    try {
      doc = new DOMParser().parseFromString(html, 'text/html');
    } catch {
      return null;
    }
    const bulletP = setting('edBold') === 'whatsapp' ? '- ' : '• ';
    const out = [];
    const BLOCK = /^(P|DIV|H[1-6]|LI|UL|OL|TR|BLOCKQUOTE|PRE|SECTION|ARTICLE|TABLE)$/;
    const nl = () => {
      if (out.length && !/\n$/.test(out[out.length - 1])) out.push('\n');
    };
    function walk(node, f, ctx) {
      if (node.nodeType === 3) {
        const t = node.nodeValue.replace(/\s+/g, ' ');
        if (t) out.push(styled(t, f));
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName;
      if (tag === 'STYLE' || tag === 'SCRIPT' || tag === 'META' || tag === 'TITLE') return;
      if (tag === 'BR') return void out.push('\n');
      const cs = node.getAttribute('style') || '';
      const g = { ...f };
      if (/^(B|STRONG)$/.test(tag)) g.b = !/font-weight:\s*(normal|[1-5]00)/i.test(cs);
      if (/^(I|EM)$/.test(tag)) g.i = true;
      if (tag === 'U') g.u = true;
      if (/^(S|STRIKE|DEL)$/.test(tag)) g.s = true;
      if (tag === 'CODE' || tag === 'PRE' || tag === 'KBD') g.code = true;
      if (/^H[1-6]$/.test(tag)) g.b = true;
      const fw = /font-weight:\s*(\d+|bold|normal)/i.exec(cs);
      if (fw) g.b = fw[1] === 'bold' || Number(fw[1]) >= 600 || (/^H[1-6]$/.test(tag) && fw[1] !== 'normal');
      if (/font-style:\s*italic/i.test(cs)) g.i = true;
      if (/text-decoration[^;]*underline/i.test(cs)) g.u = true;
      if (/text-decoration[^;]*line-through/i.test(cs)) g.s = true;
      if (/font-family:[^;]*(courier|mono|consolas)/i.test(cs)) g.code = true;
      const block = BLOCK.test(tag);
      if (block) nl();
      if (tag === 'LI') {
        const parent = node.parentElement;
        if (parent && parent.tagName === 'OL') {
          const idx = [...parent.children].filter((c) => c.tagName === 'LI').indexOf(node);
          out.push(`${idx + 1}. `);
        } else out.push(bulletP);
      }
      if (tag === 'BLOCKQUOTE') out.push('> ');
      for (const c of node.childNodes) walk(c, g, ctx);
      if (tag === 'A') {
        const href = node.getAttribute('href') || '';
        if (/^https?:/i.test(href) && href !== node.textContent.trim()) out.push(` (${href})`);
      }
      if (block) nl();
      if (tag === 'P' || /^H[1-6]$/.test(tag)) out.push('\n');
    }
    walk(doc.body, {}, {});
    return out
      .join('')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/^\n+|\n+$/g, '');
  }
  const looksMarkdown = (t) => /\*\*[^*\n]+\*\*|~~[^~\n]+~~|^#{1,6}\s|__[^_\n]+__|^\s*[-*]\s+\S|`[^`\n]+`/m.test(t) && /\*\*|~~|^#{1,6}\s|__|`/m.test(t);
  function fromMarkdown(t) {
    const bulletP = setting('edBold') === 'whatsapp' ? '- ' : '• ';
    return t
      .split('\n')
      .map((line) => {
        let l = line;
        let pre = '';
        let m;
        if ((m = /^(#{1,6})\s+(.*)$/.exec(l))) return S.emphasis(m[2].replace(/\*\*/g, ''), 'bold', setting('edBold'));
        if ((m = /^(\s*)[-*+]\s+(.*)$/.exec(l))) {
          pre = m[1] + bulletP;
          l = m[2];
        } else if ((m = /^(\s*\d{1,3}\.\s+)(.*)$/.exec(l))) {
          pre = m[1];
          l = m[2];
        } else if ((m = /^(>\s?)(.*)$/.exec(l))) {
          pre = '> ';
          l = m[2];
        }
        l = l
          .replace(/\*\*\*([^*\n]+)\*\*\*/g, (x, a) => S.emphasis(a, 'boldItalic', setting('edBoldItalic')))
          // single *italic* before **bold**: WhatsApp's bold output (*x*) must not be read as italic again
          .replace(/(^|[^*\w])\*(?!\*)([^*\s][^*\n]*?)\*(?!\*)/g, (x, p, a) => p + S.emphasis(a, 'italic', setting('edItalic')))
          .replace(/\*\*([^*\n]+)\*\*/g, (x, a) => S.emphasis(a, 'bold', setting('edBold')))
          .replace(/__([^_\n]+)__/g, (x, a) => S.font(a, 'underline'))
          .replace(/~~([^~\n]+)~~/g, (x, a) => S.emphasis(a, 'strike', 'whatsapp'))
          .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)');
        return pre + l;
      })
      .join('\n');
  }

  // ---------- status line ----------
  function updateState() {
    if (!ta) return;
    const c = S.count(ta.value);
    el.count.textContent = `${c.chars.toLocaleString()} ${c.chars === 1 ? 'character' : 'characters'} · ${c.words.toLocaleString()} ${c.words === 1 ? 'word' : 'words'}`;
    const tooLong = ta.value.length > WA_LIMIT;
    el.warn.textContent = tooLong ? `Too long for one WhatsApp message (${WA_LIMIT.toLocaleString()} characters)` : '';
    const chatOpen = !!document.querySelector('#main footer [contenteditable="true"]');
    el.insertBtn.disabled = !ta.value.trim() || tooLong || !chatOpen || !!job;
    el.insertBtn.title = chatOpen ? 'Puts the text in the message box of the open chat. You press Enter to send.' : 'Open a chat first';
    el.pickerBtn.disabled = !ta.value.trim() || tooLong || !!job;
    const d = drafts.find((x) => x.id === current);
    // draft name + state as the panel header's second line (saves a row)
    const dname = d ? d.name || 'Untitled draft' : 'New post';
    const dstate = d ? (ta.value !== savedText ? 'Edited' : d.status === 'ready' ? 'Ready' : 'Saved') : ta.value.trim() ? 'Not saved' : '';
    if (RP.setSubtitle) RP.setSubtitle('editor', dstate ? `${dname} · ${dstate}` : dname);
    const saveBtn = el.actions.querySelector('[data-act="save"]');
    const label = d ? 'Update draft' : 'Save as draft';
    saveBtn.title = label;
    saveBtn.setAttribute('aria-label', label);
  }

  // ---------- selection toolbar (like WhatsApp's, above the selected text) ----------
  let mirror = null;
  /** Pixel position of character `pos` inside the textarea, relative to the textarea's box. */
  function caretXY(pos) {
    const cs = getComputedStyle(ta);
    if (!mirror) {
      mirror = document.createElement('div');
      mirror.setAttribute('aria-hidden', 'true');
      document.body.appendChild(mirror);
    }
    const m = mirror.style;
    m.position = 'absolute';
    m.visibility = 'hidden';
    m.top = '0';
    m.left = '-9999px';
    m.whiteSpace = 'pre-wrap';
    m.overflowWrap = 'break-word';
    for (const k of ['boxSizing', 'width', 'fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderLeftWidth', 'borderRightWidth', 'tabSize']) m[k] = cs[k];
    mirror.textContent = ta.value.slice(0, pos);
    const mark = document.createElement('span');
    mark.textContent = ta.value.slice(pos, pos + 1) || '.';
    mirror.appendChild(mark);
    return { x: mark.offsetLeft - ta.scrollLeft, y: mark.offsetTop - ta.scrollTop, h: parseFloat(cs.lineHeight) || 20 };
  }
  function placeSelbar() {
    if (!el.selbar) return;
    if (document.activeElement !== ta || ta.selectionStart === ta.selectionEnd || (colon && !el.colon.hidden)) return hideSelbar();
    const wrap = ta.closest('.wab-ed-boxwrap').getBoundingClientRect();
    const tr = ta.getBoundingClientRect();
    const p = caretXY(ta.selectionStart);
    el.selbar.hidden = false;
    const bw = el.selbar.offsetWidth;
    const bh = el.selbar.offsetHeight;
    let x = tr.left - wrap.left + p.x - bw / 2 + 20;
    x = Math.max(6, Math.min(x, wrap.width - bw - 6));
    let y = tr.top - wrap.top + p.y - bh - 6;
    if (y < 4) y = tr.top - wrap.top + caretXY(ta.selectionEnd).y + p.h + 6; // no room above: below the selection
    y = Math.max(4, Math.min(y, wrap.height - bh - 4));
    el.selbar.style.left = Math.round(x) + 'px';
    el.selbar.style.top = Math.round(y) + 'px';
  }
  function hideSelbar() {
    if (el.selbar) el.selbar.hidden = true;
  }

  // ---------- toast ----------
  let toastTimer = 0;
  function toast(text, actionLabel, action, ms = 6000) {
    if (!el.toast) return;
    el.toast.querySelector('span').textContent = text;
    const b = el.toast.querySelector('button');
    b.hidden = !actionLabel;
    b.textContent = actionLabel || '';
    b.onclick = actionLabel
      ? () => {
          el.toast.hidden = true;
          action();
        }
      : null;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.toast.hidden = true), actionLabel ? ms : 2500);
  }

  // ---------- popovers (fonts, lists, symbols, case, draft menu) ----------
  let popKind = '';
  let symTab = 'emoji';
  let symQ = '';
  let fontQ = '';
  let listTab = 'lists';
  function openPop(kind, anchor) {
    if (popKind === kind && !el.pop.hidden) return closePop();
    popKind = kind;
    renderPop();
    el.pop.hidden = false;
    const r = anchor.getBoundingClientRect();
    const host = root.getBoundingClientRect();
    el.pop.style.top = Math.round(r.bottom - host.top + 4) + 'px';
    el.pop.style.left = Math.max(8, Math.min(Math.round(r.left - host.left), host.width - el.pop.offsetWidth - 8)) + 'px';
    const f = el.pop.querySelector('input');
    if (f) f.focus({ preventScroll: true });
  }
  function closePop() {
    popKind = '';
    el.pop.hidden = true;
    el.pop.innerHTML = '';
  }
  function renderPop() {
    const p = el.pop;
    if (popKind === 'fonts') {
      const sample = (id) => S.font('Aa Bb Cc 123', id);
      const q = norm(fontQ);
      const list = S.FONTS.filter((f) => !q || norm(f.name).includes(q));
      p.innerHTML =
        `<label class="wab-search">${window.__wabIcon ? window.__wabIcon('search', 20) : ''}<input type="search" data-pop-in="font" placeholder="Search fonts" aria-label="Search fonts" value="${esc(fontQ)}"></label>` +
        '<div class="wab-pop-list" role="menu">' +
        `<button type="button" role="menuitem" class="wab-pop-item" data-act="font:plain"><span>Plain text</span><span class="wab-pop-hint">Remove styles</span></button>` +
        list.map((f) => `<button type="button" role="menuitem" class="wab-pop-item" data-act="font:${f.id}"><span>${esc(S.font(f.name, f.id))}</span><span class="wab-pop-hint">${esc(sample(f.id))}</span></button>`).join('') +
        '</div>';
    } else if (popKind === 'lists') {
      const items = listTab === 'lists' ? S.LISTS : S.EMOJI_LISTS;
      p.innerHTML =
        `<div class="wab-pop-tabs"><button type="button" class="wab-chip${listTab === 'lists' ? ' on' : ''}" data-act="list-tab:lists">Lists</button><button type="button" class="wab-chip${listTab === 'emoji' ? ' on' : ''}" data-act="list-tab:emoji">Emoji lists</button></div>` +
        '<div class="wab-pop-grid">' +
        items
          .map((l) => {
            const pre = typeof l.p === 'function' ? l.p(0).trim() : l.p.trim();
            return `<button type="button" class="wab-pop-cell wab-pop-wide" data-act="list:${l.id}" title="${esc(l.name)}"><span class="wab-pop-pre">${esc(pre)}</span><span>${esc(l.name)}</span></button>`;
          })
          .join('') +
        '</div>';
    } else if (popKind === 'symbols') {
      const tabs = [['emoji', 'Emoji'], ['symbols', 'Unicode'], ['currency', 'Currency'], ['kaomoji', 'Kaomoji']];
      const items = SYM.search(symTab, symQ);
      const groups = new Map();
      for (const x of items.slice(0, 600)) {
        if (!groups.has(x.cat)) groups.set(x.cat, []);
        groups.get(x.cat).push(x);
      }
      const cell = (x) => `<button type="button" class="wab-pop-cell${symTab === 'kaomoji' ? ' wab-pop-kao' : ''}" data-act="sym:${encodeURIComponent(x.c)}" title="${esc(x.k)}">${esc(x.c)}</button>`;
      const recentHtml =
        !symQ && recent.length
          ? `<div class="wab-pop-cat">Recently used</div><div class="wab-pop-grid">${recent.map((c) => `<button type="button" class="wab-pop-cell" data-act="sym:${encodeURIComponent(c)}">${esc(c)}</button>`).join('')}</div>`
          : '';
      p.innerHTML =
        `<div class="wab-pop-tabs">${tabs.map(([id, n]) => `<button type="button" class="wab-chip${symTab === id ? ' on' : ''}" data-act="sym-tab:${id}">${n}</button>`).join('')}</div>` +
        `<label class="wab-search">${window.__wabIcon ? window.__wabIcon('search', 20) : ''}<input type="search" data-pop-in="sym" placeholder="Search ${symTab === 'symbols' ? 'symbols' : symTab}" aria-label="Search" value="${esc(symQ)}"></label>` +
        '<div class="wab-pop-scroll">' +
        recentHtml +
        (items.length ? [...groups].map(([cat, arr]) => `<div class="wab-pop-cat">${esc(cat)}</div><div class="wab-pop-grid">${arr.map(cell).join('')}</div>`).join('') : '<p class="wab-pop-none">No results found</p>') +
        '</div>';
    } else if (popKind === 'case') {
      p.innerHTML =
        '<div class="wab-pop-list" role="menu">' +
        [['upper', 'UPPERCASE'], ['lower', 'lowercase'], ['title', 'Title Case'], ['sentence', 'Sentence case']]
          .map(([id, n]) => `<button type="button" role="menuitem" class="wab-pop-item" data-act="case:${id}">${n}</button>`)
          .join('') +
        '</div>';
    } else if (popKind === 'draft') {
      const d = drafts.find((x) => x.id === current);
      p.innerHTML =
        '<div class="wab-pop-list" role="menu">' +
        `<button type="button" role="menuitem" class="wab-pop-item" data-act="new-post">New post</button>` +
        (d
          ? `<button type="button" role="menuitem" class="wab-pop-item" data-act="save-new">Save as new draft</button>` +
            `<button type="button" role="menuitem" class="wab-pop-item" data-act="discard"${ta.value === savedText ? ' disabled' : ''}>Discard changes</button>` +
            `<button type="button" role="menuitem" class="wab-pop-item" data-act="details:${d.id}">Name, folder and tags</button>`
          : `<button type="button" role="menuitem" class="wab-pop-item" data-act="save">Save as draft</button>`) +
        '</div>';
    } else if (popKind.startsWith('dmore:')) {
      const d = drafts.find((x) => x.id === popKind.slice(6));
      if (!d) return closePop();
      p.innerHTML =
        '<div class="wab-pop-list" role="menu">' +
        `<button type="button" role="menuitem" class="wab-pop-item" data-act="d-status:${d.id}">${d.status === 'ready' ? 'Move to Drafts' : 'Mark as Ready'}</button>` +
        `<button type="button" role="menuitem" class="wab-pop-item" data-act="details:${d.id}">Rename, folder and tags</button>` +
        `<button type="button" role="menuitem" class="wab-pop-item wab-danger" data-act="d-delete:${d.id}">Delete</button>` +
        '</div>';
    } else if (popKind.startsWith('details:')) {
      const d = drafts.find((x) => x.id === popKind.slice(8));
      if (!d) return closePop();
      const folders = [...new Set(drafts.map((x) => x.folder).filter(Boolean))].sort();
      const tags = [...new Set(drafts.flatMap((x) => x.tags || []))].sort();
      p.innerHTML =
        `<form class="wab-pop-form" data-form="details" data-id="${d.id}">` +
        `<label>Name<input class="wab-input" name="name" value="${esc(d.name || '')}" placeholder="Untitled draft" maxlength="80"></label>` +
        `<label>Folder<input class="wab-input" name="folder" list="wab-ed-folders" value="${esc(d.folder || '')}" placeholder="New folder…" maxlength="40"></label>` +
        `<datalist id="wab-ed-folders">${folders.map((f) => `<option value="${esc(f)}">`).join('')}</datalist>` +
        `<label>Tags<input class="wab-input" name="tags" list="wab-ed-tags" value="${esc((d.tags || []).join(', '))}" placeholder="New tag… (comma between tags)" maxlength="200"></label>` +
        `<datalist id="wab-ed-tags">${tags.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>` +
        `<label>Status<select class="wab-input" name="status"><option value="draft">Draft</option><option value="ready"${d.status === 'ready' ? ' selected' : ''}>Ready</option></select></label>` +
        '<div class="wab-pop-row"><button type="button" class="wab-btn" data-act="pop-close">Cancel</button><button type="submit" class="wab-btn wab-primary">Save</button></div></form>';
      p.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        const f = e.target;
        Object.assign(d, {
          name: f.name.value.trim().slice(0, 80),
          folder: f.folder.value.trim().slice(0, 40),
          tags: [...new Set(f.tags.value.split(',').map((x) => x.trim()).filter(Boolean))].slice(0, 20),
          status: f.status.value === 'ready' ? 'ready' : 'draft',
          updated: Date.now(),
        });
        saveDrafts();
        closePop();
        updateState();
        if (view === 'library') renderLibrary();
      });
    }
    p.querySelectorAll('[data-pop-in]').forEach((inp) =>
      inp.addEventListener('input', () => {
        if (inp.dataset.popIn === 'sym') symQ = inp.value;
        else fontQ = inp.value;
        const pos = inp.selectionStart;
        renderPop();
        const n = el.pop.querySelector(`[data-pop-in="${inp.dataset.popIn}"]`);
        if (n) (n.focus(), n.setSelectionRange(pos, pos));
      })
    );
  }
  function remember(c) {
    recent = [c, ...recent.filter((x) => x !== c)].slice(0, 40);
    set({ [KEY.recent]: recent });
  }

  // ---------- drafts ----------
  function saveDrafts() {
    set({ [KEY.drafts]: drafts });
    try {
      chrome.storage.local.getBytesInUse(null, (n) => {
        if (n > STORAGE_WARN) toast('Storage almost full — delete old drafts or saved posts');
      });
    } catch {
      /* not critical */
    }
  }
  function saveDraft(asNew = false) {
    const text = ta.value;
    if (!text.trim()) return toast('Write something first');
    let d = !asNew && drafts.find((x) => x.id === current);
    if (d) {
      d.text = text;
      d.updated = Date.now();
    } else {
      const first = S.plain(text.split('\n').find((l) => l.trim()) || '').trim();
      d = { id: uid(), name: first.slice(0, 60), text, folder: '', tags: [], status: 'draft', created: Date.now(), updated: Date.now() };
      drafts.unshift(d);
      current = d.id;
    }
    savedText = text;
    saveDrafts();
    set({ [KEY.text]: { text, draftId: current } });
    updateState();
    toast(asNew ? 'Saved as a new draft' : 'Saved');
  }
  function loadDraft(d) {
    if (ta.value.trim() && ta.value !== savedText && !window.confirm('Replace the text in the editor? Unsaved changes will be lost.')) return false;
    current = d.id;
    savedText = d.text;
    ta.value = d.text;
    hist.stack = [];
    hist.at = -1;
    record();
    changed(false);
    return true;
  }
  function newPost() {
    if (ta.value.trim() && ta.value !== savedText && !window.confirm('Start a new post? Unsaved changes will be lost.')) return;
    current = null;
    savedText = '';
    ta.value = '';
    record();
    changed(false);
  }

  // ---------- library ----------
  function showView(v) {
    view = v;
    for (const n of root.querySelectorAll('.wab-ed-view')) n.hidden = n.dataset.view !== v;
    closePop();
    hideColon();
    el.actions.querySelector('[data-act="library"]').classList.toggle('wab-on', v === 'library');
    if (v === 'library') renderLibrary();
    if (v === 'editor') requestAnimationFrame(() => ta.focus({ preventScroll: true }));
  }
  async function renderLibrary() {
    for (const b of root.querySelectorAll('[data-lib]')) b.setAttribute('aria-selected', String(b.dataset.lib === libTab));
    if (libTab === 'drafts') return renderDrafts();
    const r = await get([KEY.saved, KEY.insights]);
    liSaved = Array.isArray(r[KEY.saved]) ? r[KEY.saved] : [];
    liInsights = r[KEY.insights] || null;
    if (!LIB) return void (el.libBody.innerHTML = '');
    const keepFocus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.wabIn;
    const pos = keepFocus ? document.activeElement.selectionStart : 0;
    el.libBody.innerHTML =
      libTab === 'saved'
        ? LIB.savedHtml(liSaved, { q: libUi.savedQ, author: libUi.savedAuthor, sort: libUi.savedSort })
        : LIB.insightsHtml(liInsights, { sort: libUi.insSort, dir: libUi.insDir });
    if (keepFocus) {
      const n = el.libBody.querySelector(`[data-wab-in="${keepFocus}"]`);
      if (n && n.setSelectionRange) (n.focus(), n.setSelectionRange(pos, pos));
    }
  }
  function renderDrafts() {
    const folders = [...new Set(drafts.map((d) => d.folder).filter(Boolean))].sort();
    const tags = [...new Set(drafts.flatMap((d) => d.tags || []))].sort();
    const q = norm(libUi.q);
    const rows = drafts
      .filter((d) => (!libUi.status || d.status === libUi.status) && (!libUi.folder || (libUi.folder === '__none' ? !d.folder : d.folder === libUi.folder)))
      .filter((d) => !libUi.tag || (d.tags || []).includes(libUi.tag))
      .filter((d) => !q || norm(S.plain(d.text)).includes(q) || norm(d.name).includes(q))
      .sort((a, b) => b.updated - a.updated);
    const keep = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.wabIn;
    const pos = keep ? document.activeElement.selectionStart : 0;
    el.libBody.innerHTML =
      '<div class="wab-lib-tools">' +
      `<label class="wab-search">${window.__wabIcon ? window.__wabIcon('search', 20) : ''}<input type="search" data-wab-in="d-q" placeholder="Search drafts" aria-label="Search drafts" value="${esc(libUi.q)}"></label>` +
      `<select class="wab-input" data-wab-in="d-status" aria-label="Status"><option value="">All</option><option value="draft"${libUi.status === 'draft' ? ' selected' : ''}>Draft</option><option value="ready"${libUi.status === 'ready' ? ' selected' : ''}>Ready</option></select>` +
      `<select class="wab-input" data-wab-in="d-folder" aria-label="Folder"><option value="">All folders</option><option value="__none"${libUi.folder === '__none' ? ' selected' : ''}>Unfiled</option>${folders.map((f) => `<option value="${esc(f)}"${f === libUi.folder ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select>` +
      (tags.length ? `<select class="wab-input" data-wab-in="d-tag" aria-label="Tag"><option value="">All tags</option>${tags.map((t) => `<option value="${esc(t)}"${t === libUi.tag ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : '') +
      '</div>' +
      (rows.length
        ? '<ul class="wab-lib-list">' +
          rows
            .map((d) => {
              const first = (d.text.split('\n').find((l) => l.trim()) || '').trim();
              return (
                `<li class="wab-lib-item${d.id === current ? ' wab-lib-current' : ''}">` +
                `<div class="wab-lib-meta"><strong>${esc(d.name || 'Untitled draft')}</strong>${d.status === 'ready' ? '<span class="wab-tag wab-tag-ready">Ready</span>' : ''}<span>${S.count(d.text).chars} chars · ${new Date(d.updated).toLocaleDateString()}</span></div>` +
                `<p class="wab-lib-text" dir="auto">${esc(first.slice(0, 200))}</p>` +
                `<div class="wab-lib-chips">${d.folder ? `<span class="wab-tag">📁 ${esc(d.folder)}</span>` : ''}${(d.tags || []).map((t) => `<span class="wab-tag">#${esc(t)}</span>`).join('')}</div>` +
                '<div class="wab-lib-acts">' +
                `<button type="button" class="wab-btn wab-primary" data-act="d-open:${d.id}">Open</button>` +
                `<button type="button" class="wab-btn" data-act="d-copy:${d.id}">Copy</button>` +
                `<button type="button" class="wab-ibtn" data-act="d-more:${d.id}" aria-label="More" title="More">${svg('more', 18)}</button>` +
                '</div></li>'
              );
            })
            .join('') +
          '</ul>'
        : drafts.length
          ? '<div class="wab-lib-empty"><strong>No matching drafts</strong><p>Try adjusting your filters or search.</p></div>'
          : '<div class="wab-lib-empty"><strong>No drafts yet</strong><p>Save your formatted text to reuse it later.</p><button type="button" class="wab-btn wab-primary" data-act="save">Save current text</button></div>');
    if (keep) {
      const n = el.libBody.querySelector(`[data-wab-in="${keep}"]`);
      if (n && n.setSelectionRange) (n.focus(), n.setSelectionRange(pos, pos));
    }
  }
  function onLibInput(e) {
    const k = e.target.dataset && e.target.dataset.wabIn;
    if (!k) return;
    const v = e.target.value;
    if (k === 'd-q') libUi.q = v;
    else if (k === 'd-status') libUi.status = v;
    else if (k === 'd-folder') libUi.folder = v;
    else if (k === 'd-tag') libUi.tag = v;
    else if (k === 'saved-q') libUi.savedQ = v;
    else if (k === 'saved-author') libUi.savedAuthor = v;
    else if (k === 'saved-sort') libUi.savedSort = v;
    else if (k.startsWith('pk-')) return pickerInput(k, v);
    else return;
    if (e.type === 'input' && e.target.tagName === 'SELECT') return;
    renderLibrary();
  }

  // ---------- previews ----------
  function renderPreview() {
    if (!previewOn) return;
    for (const b of root.querySelectorAll('[data-pv]')) b.setAttribute('aria-selected', String(b.dataset.pv === pvTab));
    el.pvBody.innerHTML = PV.html(pvTab, ta.value, {
      device: pvDevice,
      expanded: pvExpanded,
      fold: setting('liFold') !== false,
      hook: setting('liHook') !== false,
    });
  }

  // ======================= sending =======================
  async function insertIntoChat() {
    const text = ta.value;
    const r = await ask('editor-insert', { text });
    if (r.ok) toast('Added to the message box — press Enter in the chat to send');
    else {
      try {
        await navigator.clipboard.writeText(text);
        toast(`Couldn't insert (${r.text || 'no chat open'}) — text copied to the clipboard instead`);
      } catch {
        toast(`Couldn't insert: ${r.text || 'no chat open'}`);
      }
    }
  }

  // ---- picker ----
  let pk = null; // { chats, lists, q, sel:Set, lists on:Set, cap, confirm }
  async function openPicker() {
    showView('picker');
    el.pkBody.innerHTML = '<p class="wab-pk-note">Loading chats…</p>';
    const r = await ask('editor-chats');
    if (!r.ok || !r.data) {
      el.pkBody.innerHTML = `<p class="wab-pk-note">Couldn't read your chats: ${esc(r.text || 'unknown error')}</p>`;
      return;
    }
    pk = { chats: r.data.chats || [], lists: r.data.lists || [], q: '', sel: new Set(), on: new Set(), cap: Math.max(5, Math.min(50, Number(setting('forwardMax')) || 20)), confirm: false, note: '' };
    const I = (k, n) => (window.__wabIcon ? window.__wabIcon(k, n) : '');
    // like WhatsApp's "Forward message to": search, chats with round photos and checkboxes,
    // a bar with the chosen names and a round green send button
    el.pkBody.innerHTML =
      `<label class="wab-search wab-pk-search">${I('search', 20)}<input type="search" data-wab-in="pk-q" placeholder="Search name or number" aria-label="Search name or number"></label>` +
      '<div class="wab-pk-chips"></div><p class="wab-pk-note" hidden></p>' +
      '<div class="wab-pk-list" role="listbox" aria-multiselectable="true" aria-label="Chats"></div>' +
      `<div class="wab-pk-bar" hidden><span class="wab-pk-names"></span><span class="wab-pk-count"></span><button type="button" class="wab-pk-fab" data-act="pk-next" aria-label="Send">${I('send', 24)}</button></div>` +
      '<div class="wab-ed-dialog" role="dialog" aria-modal="true" hidden></div>';
    renderPicker();
    requestAnimationFrame(() => {
      const q = el.pkBody.querySelector('[data-wab-in="pk-q"]');
      if (q) q.focus();
    });
  }
  function pickerInput(k, v) {
    if (!pk) return;
    if (k === 'pk-q') {
      pk.q = v;
      renderPicker();
    }
  }
  function avatar(c) {
    if (c.pic) return `<img class="wab-pk-av" src="${esc(c.pic)}" alt="" draggable="false" referrerpolicy="no-referrer">`;
    return `<span class="wab-pk-av wab-pk-av0" aria-hidden="true">${window.__wabIconSvg ? '' : ''}${c.group ? '👥' : esc((c.name || '?').trim().slice(0, 1).toUpperCase())}</span>`;
  }
  function renderPicker() {
    if (!pk) return;
    const q = norm(pk.q);
    const rows = pk.chats.filter((c) => !q || norm(c.name).includes(q) || (c.num && c.num.includes(pk.q.replace(/\D/g, '') || '\u0000')));
    const n = pk.sel.size;
    const chips = el.pkBody.querySelector('.wab-pk-chips');
    chips.innerHTML = pk.lists.map((l) => `<button type="button" class="wab-chip${pk.on.has(l.id) ? ' on' : ''}" data-act="pk-list:${esc(l.id)}" aria-pressed="${pk.on.has(l.id)}">${esc(l.name)}</button>`).join('');
    chips.hidden = !pk.lists.length;
    const note = el.pkBody.querySelector('.wab-pk-note');
    note.textContent = pk.note;
    note.hidden = !pk.note;
    const list = el.pkBody.querySelector('.wab-pk-list');
    const top = list.scrollTop;
    list.innerHTML =
      (rows.length ? `<div class="wab-pk-sec">${q ? 'Chats' : 'Recent chats'}</div>` : '<p class="wab-pk-note">No chats found</p>') +
      rows
        .slice(0, 400)
        .map(
          (c) =>
            `<label class="wab-pk-row${c.canSend ? '' : ' off'}" role="option" aria-selected="${pk.sel.has(c.id)}">` +
            `<input type="checkbox" class="wab-cb" data-act="pk-tick:${esc(c.id)}"${pk.sel.has(c.id) ? ' checked' : ''}${c.canSend ? '' : ' disabled'}>` +
            avatar(c) +
            `<span class="wab-pk-text"><span class="wab-pk-name" dir="auto">${esc(c.name)}</span>` +
            `<span class="wab-pk-sub">${c.canSend ? (c.group ? 'Group' : '') : 'You can’t send messages to this chat'}</span></span></label>`
        )
        .join('');
    list.scrollTop = top;
    for (const img of list.querySelectorAll('img.wab-pk-av')) img.addEventListener('error', () => (img.outerHTML = '<span class="wab-pk-av wab-pk-av0">•</span>'), { once: true });
    const bar = el.pkBody.querySelector('.wab-pk-bar');
    bar.hidden = !n;
    const names = pk.chats.filter((c) => pk.sel.has(c.id)).map((c) => c.name);
    bar.querySelector('.wab-pk-names').textContent = names.join(', ');
    bar.querySelector('.wab-pk-count').textContent = `${n}/${pk.cap}`;
    renderConfirm();
  }
  function renderConfirm() {
    const dlg = el.pkBody.querySelector('.wab-ed-dialog');
    if (!dlg) return;
    dlg.hidden = !pk || !pk.confirm;
    if (dlg.hidden) return;
    const n = pk.sel.size;
    const preview = S.plain(ta.value).replace(/\s+/g, ' ').slice(0, 140);
    dlg.innerHTML =
      '<div class="wab-ed-dlg">' +
      `<p class="wab-ed-dlg-t">Send this message to ${n} ${n === 1 ? 'chat' : 'chats'}?</p>` +
      `<blockquote dir="auto">${esc(preview)}${ta.value.length > 140 ? '…' : ''}</blockquote>` +
      '<p class="wab-ed-dlg-n">Sent one chat at a time, 1–4 seconds apart. Sending the same new message to many chats can get your account restricted by WhatsApp.</p>' +
      '<div class="wab-ed-dlg-acts"><button type="button" class="wab-btn" data-act="pk-noconfirm">Cancel</button><button type="button" class="wab-btn wab-primary" data-act="pk-send">Send</button></div></div>';
    dlg.querySelector('[data-act="pk-send"]').focus();
  }
  function pkTick(id, on) {
    if (!pk) return;
    if (on && !pk.sel.has(id) && pk.sel.size >= pk.cap) {
      pk.note = `Limit is ${pk.cap} chats (Chats → Forward → Most chats per forward).`;
      return renderPicker();
    }
    pk.note = '';
    if (on) pk.sel.add(id);
    else pk.sel.delete(id);
    renderPicker();
  }
  function pkList(id) {
    const l = pk.lists.find((x) => x.id === id);
    if (!l) return;
    if (pk.on.has(id)) {
      pk.on.delete(id);
      const still = new Set(pk.lists.filter((x) => pk.on.has(x.id)).flatMap((x) => x.members));
      for (const m of l.members) if (!still.has(m)) pk.sel.delete(m);
      pk.note = '';
    } else {
      pk.on.add(id);
      let added = 0;
      let skipped = 0;
      let full = 0;
      for (const m of l.members) {
        const c = pk.chats.find((x) => x.id === m);
        if (!c || !c.canSend) {
          skipped++;
          continue;
        }
        if (pk.sel.has(m)) continue;
        if (pk.sel.size >= pk.cap) {
          full++;
          continue;
        }
        pk.sel.add(m);
        added++;
      }
      pk.note =
        `Added ${added} of ${l.members.length} from “${l.name}”.` +
        (full ? ` Limit is ${pk.cap} chats.` : '') +
        (skipped ? ` ${skipped} can't be sent to.` : '');
    }
    renderPicker();
  }

  // ---- send job (actions bridge → page/editor-send.js) ----
  let job = null; // { requestId, total }
  function startSend() {
    if (!pk || !pk.sel.size || job) return;
    const ids = [...pk.sel].slice(0, pk.cap);
    job = { requestId: 'wab-ed-' + uid(), total: ids.length };
    window.postMessage(
      { source: 'wab', dir: 'to-page', type: 'action', action: 'editorSend', requestId: job.requestId, options: { text: ta.value, chatIds: ids } },
      location.origin
    );
    pk = null;
    showView('editor');
    showProgress(`Sending to ${ids.length} ${ids.length === 1 ? 'chat' : 'chats'}…`, true);
    updateState();
  }
  function showProgress(text, running) {
    el.progress.hidden = false;
    el.progress.querySelector('span').textContent = text;
    el.progress.querySelector('button').hidden = !running;
    el.progress.classList.toggle('done', !running);
  }
  function onJob(d) {
    if (d.type === 'action-progress') {
      job.done = Number(d.done) || 0;
      return showProgress(`${d.text || `Sent ${d.done} of ${d.total}`} · next in 1–4 s`, true);
    }
    const done = job.done || 0;
    const total = job.total;
    job = null;
    let text = String(d.text || (d.ok ? 'Sent' : 'Stopped')).replace(/^Failed:\s*/, '');
    if (text === 'Cancelled') text = `Cancelled after ${done} of ${total} ${total === 1 ? 'chat' : 'chats'}`;
    showProgress(text, false);
    el.progress.classList.toggle('bad', d.ok === false);
    updateState();
  }

  // ======================= clicks =======================
  async function onClick(e) {
    const t = e.target.closest('[data-act],[data-pv],[data-lib]');
    if (!t) return;
    if (t.dataset.pv) {
      pvTab = t.dataset.pv;
      pvExpanded = false;
      set({ [KEY.ui]: { pvTab, previewOn } });
      return renderPreview();
    }
    if (t.dataset.lib) {
      libTab = t.dataset.lib;
      return renderLibrary();
    }
    const act = t.dataset.act;
    const [name, arg] = act.includes(':') ? [act.slice(0, act.indexOf(':')), act.slice(act.indexOf(':') + 1)] : [act, ''];
    switch (name) {
      case 'st':
        return applyStyle(arg);
      case 'menu':
        return openPop(arg, t);
      case 'font':
        closePop();
        return applyFont(arg);
      case 'list':
        closePop();
        return applyList(arg);
      case 'list-tab':
        listTab = arg;
        return renderPop();
      case 'case':
        closePop();
        return applyCase(arg);
      case 'sym': {
        const c = decodeURIComponent(arg);
        insertText(c);
        remember(c);
        return;
      }
      case 'sym-tab':
        symTab = arg;
        symQ = '';
        return renderPop();
      case 'colon-f':
        if (colon) colon.filter = arg;
        ta.focus();
        return colonCheck();
      case 'colon-pick':
        return pickColon(Number(arg));
      case 'colon-off':
        hideColon();
        window.postMessage({ source: 'wab', dir: 'to-ext', type: 'set-setting', key: 'edColonEmoji', value: false }, location.origin);
        return toast('Suggestions turned off. Turn them back on in Tools → Editor.');
      case 'undo':
        return undo();
      case 'redo':
        return redo();
      case 'clear': {
        if (!ta.value) return;
        const old = ta.value;
        replace(0, ta.value.length, '', false);
        return toast('Text cleared', 'Undo', () => replace(0, ta.value.length, old, false));
      }
      case 'copy':
        try {
          await navigator.clipboard.writeText(ta.value);
          toast('Copied');
        } catch {
          ta.select();
          document.execCommand('copy');
          toast('Copied');
        }
        return;
      case 'preview':
        previewOn = !previewOn;
        t.setAttribute('aria-pressed', String(previewOn));
        el.preview.hidden = !previewOn;
        set({ [KEY.ui]: { pvTab, previewOn } });
        return renderPreview();
      case 'li-more':
        pvExpanded = true;
        return renderPreview();
      case 'li-less':
        pvExpanded = false;
        return renderPreview();
      case 'li-device':
        pvDevice = arg === 'mobile' ? 'mobile' : 'desktop';
        return renderPreview();
      case 'library':
        return showView(view === 'library' ? 'editor' : 'library');
      case 'back':
        pk = null;
        return showView('editor');
      case 'save':
        closePop();
        return saveDraft(false);
      case 'save-new':
        closePop();
        return saveDraft(true);
      case 'discard':
        closePop();
        ta.value = savedText;
        record();
        return changed(false);
      case 'new-post':
        closePop();
        return newPost();
      case 'draft-menu':
        return openPop('draft', t);
      case 'details':
        return openPop('details:' + arg, t.closest('.wab-pop-item') ? el.actions.querySelector('[data-act="draft-menu"]') || t : t);
      case 'pop-close':
        return closePop();
      case 'd-open': {
        const d = drafts.find((x) => x.id === arg);
        if (d && loadDraft(d)) showView('editor');
        return;
      }
      case 'd-copy': {
        const d = drafts.find((x) => x.id === arg);
        if (d) {
          try {
            await navigator.clipboard.writeText(d.text);
          } catch {
            /* ignore */
          }
          toast('Copied!');
        }
        return;
      }
      case 'd-more':
        return openPop('dmore:' + arg, t);
      case 'd-status': {
        const d = drafts.find((x) => x.id === arg);
        if (d) {
          d.status = d.status === 'ready' ? 'draft' : 'ready';
          d.updated = Date.now();
          saveDrafts();
        }
        closePop();
        return renderLibrary();
      }
      case 'd-delete': {
        const i = drafts.findIndex((x) => x.id === arg);
        if (i < 0) return;
        const [d] = drafts.splice(i, 1);
        if (current === d.id) current = null;
        saveDrafts();
        closePop();
        renderLibrary();
        updateState();
        return toast('Draft deleted', 'Undo', () => {
          drafts.splice(i, 0, d);
          saveDrafts();
          renderLibrary();
        });
      }
      case 'saved-clear-search':
        libUi.savedQ = '';
        libUi.savedAuthor = '';
        return renderLibrary();
      case 'saved-use': {
        const p = liSaved.find((x) => x.id === arg);
        if (!p) return;
        if (ta.value.trim() && !window.confirm('Replace the text in the editor with this post?')) return;
        current = null;
        savedText = '';
        ta.value = p.text || '';
        record();
        changed(false);
        return showView('editor');
      }
      case 'saved-remove': {
        const list = liSaved.filter((x) => x.id !== arg);
        set({ [KEY.saved]: list });
        liSaved = list;
        renderLibrary();
        return toast('Post removed');
      }
      case 'ins-sort':
        if (libUi.insSort === arg) libUi.insDir = libUi.insDir === 'asc' ? 'desc' : 'asc';
        else (libUi.insSort = arg), (libUi.insDir = 'desc');
        return renderLibrary();
      case 'ins-clear':
        if (!window.confirm('Delete all collected post numbers?')) return;
        set({ [KEY.insights]: null });
        liInsights = null;
        return renderLibrary();
      case 'insert':
        return insertIntoChat();
      case 'picker':
        return openPicker();
      case 'pk-tick':
        return pkTick(arg, t.checked);
      case 'pk-list':
        return pkList(arg);
      case 'pk-next':
        if (pk && pk.sel.size) {
          pk.confirm = true;
          renderConfirm();
        }
        return;
      case 'pk-noconfirm':
        if (pk) pk.confirm = false;
        return renderConfirm();
      case 'pk-send':
        return startSend();
      case 'job-cancel':
        if (job) window.postMessage({ source: 'wab', dir: 'to-page', type: 'action-cancel', requestId: job.requestId }, location.origin);
        return showProgress('Cancelling…', false);
      default:
    }
  }

  // ======================= open / settings =======================
  async function show() {
    if (!built && !build()) return;
    const r = await get([KEY.settings, KEY.text, KEY.drafts, KEY.recent, KEY.ui]);
    st = { ...DEF, ...(r[KEY.settings] || {}) };
    drafts = Array.isArray(r[KEY.drafts]) ? r[KEY.drafts] : [];
    recent = Array.isArray(r[KEY.recent]) ? r[KEY.recent].filter((x) => typeof x === 'string') : [];
    if (!ta.dataset.loaded) {
      ta.dataset.loaded = '1';
      const saved = r[KEY.text];
      if (saved && typeof saved.text === 'string') {
        ta.value = saved.text;
        const d = drafts.find((x) => x.id === saved.draftId);
        current = d ? d.id : null;
        savedText = d ? d.text : '';
      }
      const u = r[KEY.ui] || {};
      if (PV.PLATFORMS.some((p) => p.id === u.pvTab)) pvTab = u.pvTab;
      previewOn = !!u.previewOn;
      el.actions.querySelector('[data-act="preview"]').setAttribute('aria-pressed', String(previewOn));
      el.preview.hidden = !previewOn;
      record();
    }
    applySettings();
    updateState();
    renderPreview();
  }
  function applySettings() {
    if (ta) ta.style.fontSize = Math.max(12, Math.min(20, Number(setting('edFontSize')) || 14)) + 'px';
  }
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[KEY.settings]) {
        st = { ...DEF, ...(changes[KEY.settings].newValue || {}) };
        applySettings();
        if (built) renderPreview();
      }
      if ((changes[KEY.saved] || changes[KEY.insights]) && built && view === 'library' && libTab !== 'drafts') renderLibrary();
    });
  } catch {
    /* extension context gone */
  }
  RP.onChange((panel) => {
    if (panel === 'editor') show();
    else if (built) {
      closePop();
      hideColon();
    }
  });
  // the open chat changes → enable/disable "Send to open chat"
  setInterval(() => {
    if (built && RP.current() === 'editor') updateState();
  }, 1500);

  window.__wabEditor = { show, applyStyle, applyFont, fromHtml, fromMarkdown }; // for tests
})();
