/* WhatsApp Web Tools — F29 LinkedIn on-page features (isolated world, https://www.linkedin.com/*). TASK-026.
 *
 * LinkedIn page (inspected live 2026-11-20, new LinkedIn UI):
 *  - Feed and activity posts are `[role="listitem"]` cards; post text `[data-testid="expandable-text-box"]`;
 *    the ⋯ button is `button[aria-label^="Open control menu for post by …"]` (author name in the label);
 *    the author link is the first `a[href*="/in/"]` or `/company/`. No post URN or permalink in the DOM.
 *  - The post composer is a Tiptap/ProseMirror editor: `[data-testid="ui-core-tiptap-text-editor-wrapper"]
 *    [contenteditable="true"][role="textbox"]`, paragraphs are <p>; `document.execCommand('insertText')`
 *    with "\n" makes new paragraphs (checked live). The Post button is a <button> whose text is "Post".
 *  - Your own posts on /in/<you>/recent-activity/… show "929 impressions" and "22 reactions" as plain
 *    text, and the date only as "4mo •" (relative).
 * All LinkedIn hooks are in SEL below. Every feature fails open (does nothing) when its hooks are missing.
 * Settings (wabSettings in chrome.storage.local, set in the WhatsApp panel → Editor tab):
 *   liToolbar, liDockedToolbar, liPreview, liFold, liHook, liCommentPreview, liSavePosts, liInsights,
 *   edBold / edItalic / edBoldItalic ('whatsapp' falls back to 'sans' here: LinkedIn has no markers).
 */
(() => {
  'use strict';
  if (window.__wabLinkedInLoaded) return;
  window.__wabLinkedInLoaded = true;
  const S = window.__wabStyles;
  const PV = window.__wabPreviews;
  const SYM = window.__wabSymbols;
  if (!S || !PV) return;

  // ---- LinkedIn hooks (update here when LinkedIn changes its page) ----
  const SEL = {
    card: '[role="listitem"]',
    postText: '[data-testid="expandable-text-box"]',
    controlMenu: 'button[aria-label^="Open control menu for post by"]',
    editor: '[contenteditable="true"][role="textbox"]',
    composerWrap: '[data-testid="ui-core-tiptap-text-editor-wrapper"]',
    authorLink: 'a[href*="/in/"], a[href*="/company/"]',
  };
  const KEY = { settings: 'wabSettings', saved: 'wabLiSaved', insights: 'wabLiInsights' };
  const DEF = { liToolbar: true, liDockedToolbar: false, liPreview: true, liFold: true, liHook: true, liCommentPreview: true, liSavePosts: true, liInsights: true, edBold: 'whatsapp', edItalic: 'whatsapp', edBoldItalic: 'whatsapp' };

  let st = { ...DEF };
  const on = (k) => (st[k] === undefined ? DEF[k] : st[k]) !== false;
  const variant = (k) => (st[k] === 'serif' ? 'serif' : 'sans');
  const alive = () => {
    try {
      return !!(chrome && chrome.runtime && chrome.runtime.id);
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
  const set = (o) => {
    if (!alive()) return;
    try {
      chrome.storage.local.set(o);
    } catch {
      /* ignore */
    }
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const hash = (s) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  };
  const isComposer = (ed) => !!(ed && ed.closest(SEL.composerWrap) && postButtonFor(ed));
  function postButtonFor(ed) {
    let e = ed;
    for (let i = 0; i < 18 && e; i++, e = e.parentElement) {
      const b = [...e.querySelectorAll('button')].find((x) => /^post$/i.test((x.innerText || '').trim()));
      if (b) return b;
    }
    return null;
  }
  const editorText = (ed) => {
    const ps = ed.querySelectorAll('p');
    return ps.length ? [...ps].map((p) => p.textContent).join('\n') : ed.innerText || '';
  };

  // ---- toast ----
  let toastEl = null;
  let toastT = 0;
  function toast(text, actLabel, act) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'wab-li-toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.innerHTML = `<span>${esc(text)}</span>` + (actLabel ? `<button type="button">${esc(actLabel)}</button>` : '');
    if (actLabel) toastEl.querySelector('button').onclick = () => ((toastEl.hidden = true), act());
    toastEl.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => (toastEl.hidden = true), 5000);
  }

  // ======================= formatting toolbar =======================
  let bar = null;
  let barEditor = null;
  let menu = '';
  function transformSelection(fn) {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const t = sel.toString();
    if (!t) return toast('Select some text first');
    const out = fn(t);
    if (out === t) return;
    document.execCommand('insertText', false, out);
  }
  function insertAtCaret(t) {
    document.execCommand('insertText', false, t);
  }
  const ACT = {
    bold: () => transformSelection((t) => S.emphasis(t, 'bold', variant('edBold'))),
    italic: () => transformSelection((t) => S.emphasis(t, 'italic', variant('edItalic'))),
    boldItalic: () => transformSelection((t) => S.emphasis(t, 'boldItalic', variant('edBoldItalic'))),
    underline: () => transformSelection((t) => S.font(t, 'underline')),
    strike: () => transformSelection((t) => S.font(t, 'strike')),
  };
  function barHtml(docked) {
    return (
      '<button type="button" data-a="bold" title="Bold (Ctrl+B)" aria-label="Bold"><b>B</b></button>' +
      '<button type="button" data-a="italic" title="Italic (Ctrl+I)" aria-label="Italic"><i>I</i></button>' +
      '<button type="button" data-a="boldItalic" title="Bold + italic" aria-label="Bold and italic"><b><i>BI</i></b></button>' +
      '<button type="button" data-a="underline" title="Underline" aria-label="Underline"><u>U</u></button>' +
      '<button type="button" data-a="strike" title="Strikethrough" aria-label="Strikethrough"><s>S</s></button>' +
      '<button type="button" data-a="m:fonts" title="Fonts" aria-label="Fonts">𝓕 ▾</button>' +
      '<button type="button" data-a="m:lists" title="Lists" aria-label="Lists">• ▾</button>' +
      (docked && SYM ? '<button type="button" data-a="m:symbols" title="Symbols and emoji" aria-label="Symbols and emoji">☺ ▾</button>' : '') +
      '<button type="button" data-a="m:case" title="Change case" aria-label="Change case">Aa ▾</button>' +
      '<div class="wab-li-menu" hidden></div>'
    );
  }
  function menuHtml(kind) {
    if (kind === 'fonts') return S.FONTS.map((f) => `<button type="button" data-a="font:${f.id}">${esc(S.font(f.name, f.id))}</button>`).join('') + '<button type="button" data-a="font:plain">Plain text</button>';
    if (kind === 'lists') return [...S.LISTS, ...S.EMOJI_LISTS].map((l) => `<button type="button" data-a="list:${l.id}" title="${esc(l.name)}">${esc((typeof l.p === 'function' ? l.p(0) : l.p).trim())} ${esc(l.name)}</button>`).join('');
    if (kind === 'case') return [['upper', 'UPPERCASE'], ['lower', 'lowercase'], ['title', 'Title Case'], ['sentence', 'Sentence case']].map(([k, n]) => `<button type="button" data-a="case:${k}">${n}</button>`).join('');
    if (kind === 'symbols') {
      const list = [...SYM.emoji.slice(0, 120), ...SYM.symbols.slice(0, 60)];
      return `<div class="wab-li-grid">${list.map((x) => `<button type="button" data-a="sym:${encodeURIComponent(x.c)}" title="${esc(x.k)}">${esc(x.c)}</button>`).join('')}</div>`;
    }
    return '';
  }
  function onBar(e) {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    e.preventDefault();
    const a = b.dataset.a;
    const root = b.closest('.wab-li-bar');
    const m = root.querySelector('.wab-li-menu');
    if (a.startsWith('m:')) {
      const k = a.slice(2);
      menu = menu === k && !m.hidden ? '' : k;
      m.innerHTML = menuHtml(menu);
      m.hidden = !menu;
      return;
    }
    m.hidden = true;
    menu = '';
    if (ACT[a]) return ACT[a]();
    const [n, arg] = [a.slice(0, a.indexOf(':')), a.slice(a.indexOf(':') + 1)];
    if (n === 'font') transformSelection((t) => S.font(t, arg));
    else if (n === 'list') transformSelection((t) => S.list(t, arg));
    else if (n === 'case') transformSelection((t) => S.caseOf(t, arg));
    else if (n === 'sym') insertAtCaret(decodeURIComponent(arg));
  }
  function makeBar(docked) {
    const b = document.createElement('div');
    b.className = 'wab-li-bar' + (docked ? ' wab-li-docked' : '');
    b.setAttribute('role', 'toolbar');
    b.setAttribute('aria-label', 'Text styles');
    b.innerHTML = barHtml(docked);
    // keep the editor's selection: act on mousedown, never take focus
    b.addEventListener('mousedown', onBar);
    return b;
  }
  function floatBar() {
    if (!on('liToolbar')) return hideBar();
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return hideBar();
    const node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
    const ed = node && node.closest(SEL.editor);
    if (!ed) return hideBar();
    if (on('liDockedToolbar') && isComposer(ed)) return hideBar(); // the docked bar is there
    barEditor = ed;
    if (!bar) {
      bar = makeBar(false);
      bar.id = 'wab-li-float';
      document.body.appendChild(bar);
    }
    const r = sel.getRangeAt(0).getBoundingClientRect();
    bar.hidden = false;
    const w = bar.offsetWidth || 320;
    bar.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    bar.style.top = Math.max(8, r.top - 46) + 'px';
  }
  function hideBar() {
    if (bar && !bar.contains(document.activeElement)) {
      bar.hidden = true;
      const m = bar.querySelector('.wab-li-menu');
      if (m) m.hidden = true;
    }
    barEditor = null;
  }
  document.addEventListener('selectionchange', () => requestAnimationFrame(floatBar));
  document.addEventListener(
    'keydown',
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      const ed = e.target && e.target.closest && e.target.closest(SEL.editor);
      if (!ed || !on('liToolbar')) return;
      const k = e.key.toLowerCase();
      if (k !== 'b' && k !== 'i') return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) return;
      e.preventDefault();
      e.stopPropagation();
      (k === 'b' ? ACT.bold : ACT.italic)();
    },
    true
  );

  // ======================= composer: docked bar + live feed preview =======================
  let pvBox = null;
  let pvEditor = null;
  const pvState = { device: 'desktop', expanded: false };
  function renderComposerPreview() {
    if (!pvBox || pvBox.hidden || !pvEditor) return;
    const body = pvBox.querySelector('.wab-pvx');
    body.innerHTML = PV.html('linkedin', editorText(pvEditor), { device: pvState.device, expanded: pvState.expanded, fold: on('liFold'), hook: on('liHook') });
  }
  function togglePreview(ed) {
    if (!pvBox) {
      pvBox = document.createElement('aside');
      pvBox.id = 'wab-li-preview';
      pvBox.setAttribute('aria-label', 'Live feed preview');
      pvBox.innerHTML = '<header><strong>Live feed preview</strong><button type="button" data-p="close" aria-label="Hide live feed preview">✕</button></header><div class="wab-pvx"></div>';
      pvBox.addEventListener('click', (e) => {
        const t = e.target.closest('[data-p],[data-wab-act]');
        if (!t) return;
        if (t.dataset.p === 'close') return void (pvBox.hidden = true);
        const a = t.dataset.wabAct || '';
        if (a === 'li-more') pvState.expanded = true;
        else if (a === 'li-less') pvState.expanded = false;
        else if (a.startsWith('li-device:')) pvState.device = a.slice(10);
        renderComposerPreview();
      });
      document.body.appendChild(pvBox);
      pvBox.hidden = true;
    }
    pvEditor = ed;
    pvBox.hidden = !pvBox.hidden;
    renderComposerPreview();
  }
  function decorateComposer(ed) {
    const postBtn = postButtonFor(ed);
    if (!postBtn) return;
    // preview button next to Post
    if (on('liPreview')) {
      if (!postBtn.parentElement.querySelector('.wab-li-pvbtn')) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'wab-li-pvbtn';
        b.textContent = 'Feed preview';
        b.title = 'Open the live feed preview';
        b.addEventListener('click', (e) => {
          e.preventDefault();
          togglePreview(ed);
        });
        postBtn.before(b);
      }
    } else postBtn.parentElement.querySelectorAll('.wab-li-pvbtn').forEach((n) => n.remove());
    // docked toolbar above the editor
    const wrap = ed.closest(SEL.composerWrap);
    const has = wrap && wrap.previousElementSibling && wrap.previousElementSibling.classList.contains('wab-li-docked');
    if (on('liDockedToolbar') && wrap && !has) wrap.before(makeBar(true));
    if (!on('liDockedToolbar') && has) wrap.previousElementSibling.remove();
    if (!ed.dataset.wabPv) {
      ed.dataset.wabPv = '1';
      ed.addEventListener('input', () => {
        if (pvEditor === ed) renderComposerPreview();
      });
    }
  }

  // ======================= comment preview =======================
  function decorateComment(ed) {
    const host = ed.parentElement;
    if (!host) return;
    let box = host.parentElement && host.parentElement.querySelector(':scope > .wab-li-cprev');
    if (!on('liCommentPreview')) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement('div');
      box.className = 'wab-li-cprev';
      box.innerHTML = '<button type="button" class="wab-li-cprev-btn" aria-expanded="false">Preview comment</button><div class="wab-li-cprev-card" hidden></div>';
      host.after(box);
      const btn = box.querySelector('button');
      const card = box.querySelector('.wab-li-cprev-card');
      const draw = () => {
        const t = editorText(ed).trim();
        card.innerHTML = t
          ? `<div class="wab-li-cprev-head"><span class="wab-li-cprev-av"></span><strong>You</strong><span>Now</span></div><div class="wab-li-cprev-text" dir="auto">${esc(t)}</div>`
          : '<div class="wab-li-cprev-text wab-li-muted">Write a comment to see how it will look.</div>';
      };
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        card.hidden = !card.hidden;
        btn.setAttribute('aria-expanded', String(!card.hidden));
        btn.textContent = card.hidden ? 'Preview comment' : 'Hide preview';
        draw();
      });
      ed.addEventListener('input', () => !card.hidden && draw());
    }
  }

  // ======================= save posts =======================
  let saved = [];
  const postId = (author, text) => 'p' + hash(author + '|' + String(text || '').slice(0, 200));
  function cardInfo(card) {
    const menuBtn = card.querySelector(SEL.controlMenu);
    const author = menuBtn ? menuBtn.getAttribute('aria-label').replace(/^Open control menu for post by\s*/i, '').trim() : '';
    const tb = card.querySelector(SEL.postText);
    const text = tb ? tb.innerText.replace(/\s*…\s*more\s*$/i, '').trim() : '';
    const a = card.querySelector(SEL.authorLink);
    let authorUrl = '';
    try {
      authorUrl = a ? new URL(a.getAttribute('href'), location.origin).href.replace(/[?#].*$/, '') : '';
    } catch {
      authorUrl = '';
    }
    const link = card.querySelector('a[href*="/feed/update/"], a[href*="/posts/"]');
    let url = '';
    try {
      url = link ? new URL(link.getAttribute('href'), location.origin).href.replace(/[?#].*$/, '') : '';
    } catch {
      url = '';
    }
    return { menuBtn, author, text, authorUrl, url };
  }
  const BOOK = (filled) =>
    `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;
  function decorateCard(card) {
    const info = cardInfo(card);
    if (!info.menuBtn || !info.text) return;
    const id = postId(info.author, info.text);
    let b = info.menuBtn.parentElement.querySelector(':scope > .wab-li-save');
    if (!on('liSavePosts')) {
      if (b) b.remove();
      return;
    }
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'wab-li-save';
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleSave(card);
      });
      info.menuBtn.before(b);
    }
    const isSaved = saved.some((p) => p.id === id);
    if (b.dataset.state !== String(isSaved)) {
      b.dataset.state = String(isSaved);
      b.innerHTML = BOOK(isSaved);
      b.title = isSaved ? 'Saved. Click to remove' : 'Save post';
      b.setAttribute('aria-label', b.title);
      b.setAttribute('aria-pressed', String(isSaved));
    }
  }
  async function toggleSave(card) {
    const info = cardInfo(card);
    const id = postId(info.author, info.text);
    const r = await get([KEY.saved]);
    let list = Array.isArray(r[KEY.saved]) ? r[KEY.saved] : [];
    if (list.some((p) => p.id === id)) {
      const old = list.find((p) => p.id === id);
      list = list.filter((p) => p.id !== id);
      set({ [KEY.saved]: list });
      saved = list;
      toast('Removed from saved posts', 'Undo', () => {
        saved = [old, ...saved];
        set({ [KEY.saved]: saved });
        scan();
      });
    } else {
      const item = { id, url: info.url, author: info.author, authorUrl: info.authorUrl, text: info.text.slice(0, 5000), savedAt: Date.now() };
      list = [item, ...list];
      set({ [KEY.saved]: list });
      saved = list;
      toast('Post saved — find it in WhatsApp: Editor → Library → Saved posts', 'Undo', () => {
        saved = saved.filter((p) => p.id !== id);
        set({ [KEY.saved]: saved });
        scan();
      });
    }
    scan();
  }

  // ======================= post insights (your activity page) =======================
  const NUM = (s) => {
    const m = /([\d.,]+)\s*([KM])?/i.exec(s || '');
    if (!m) return 0;
    let n = parseFloat(m[1].replace(/,/g, ''));
    if (/k/i.test(m[2] || '')) n *= 1e3;
    if (/m/i.test(m[2] || '')) n *= 1e6;
    return Math.round(n);
  };
  const UNIT = { s: 1e3, m: 6e4, h: 36e5, d: 864e5, w: 6048e5, mo: 2592e6, yr: 31536e6, y: 31536e6 };
  let pendingIns = new Map();
  let insTimer = 0;
  const onActivityPage = () => /^\/in\/[^/]+\/recent-activity\//.test(location.pathname);
  function readCard(card) {
    const leaves = [...card.querySelectorAll('*')].filter((x) => x.children.length === 0);
    const find = (re) => leaves.find((x) => re.test((x.textContent || '').trim()));
    const impEl = find(/^[\d.,]+[KM]?\s+impressions?$/i);
    if (!impEl) return null; // not your post (only your own posts show impressions)
    const val = (re) => {
      const el = find(re);
      return el ? NUM(el.textContent) : 0;
    };
    const tb = card.querySelector(SEL.postText);
    const text = tb ? tb.innerText.replace(/\s*…\s*more\s*$/i, '').trim() : '';
    const rel = card.innerText.split('\n').map((s) => s.trim()).find((s) => /^\d+\s?(s|m|h|d|w|mo|yr|y)\b\s*•?/.test(s));
    let date = 0;
    let approx = true;
    if (rel) {
      const m = /^(\d+)\s?(mo|yr|s|m|h|d|w|y)\b/.exec(rel);
      if (m) {
        date = Date.now() - Number(m[1]) * UNIT[m[2]];
        approx = !['s', 'm', 'h'].includes(m[2]);
      }
    }
    const bigImgs = [...card.querySelectorAll('img')].filter((i) => i.width > 100).length;
    const media = card.querySelector('video') ? 'video' : card.querySelector('iframe, [aria-label*="document" i]') ? 'document' : bigImgs ? 'image' : card.querySelector('a[href^="http"]:not([href*="linkedin.com"])') ? 'article' : 'text';
    return {
      impEl,
      text,
      media,
      date,
      approx,
      impressions: NUM(impEl.textContent),
      reactions: val(/^[\d.,]+[KM]?\s+reactions?$/i),
      comments: val(/^[\d.,]+[KM]?\s+comments?$/i),
      reposts: val(/^[\d.,]+[KM]?\s+reposts?$/i),
    };
  }
  function insightsCard(card) {
    const d = readCard(card);
    if (!d) return;
    // engagement chip next to the impressions number
    const eng = d.impressions > 0 ? ((d.reactions + d.comments + d.reposts) / d.impressions) * 100 : 0;
    let chip = d.impEl.parentElement && d.impEl.parentElement.querySelector(':scope > .wab-li-eng');
    if (!chip) {
      chip = document.createElement('span');
      chip.className = 'wab-li-eng';
      chip.title = 'Reactions, comments and reposts divided by impressions';
      d.impEl.after(chip);
    }
    const label = `${eng.toFixed(1)}% engagement`;
    if (chip.textContent !== label) chip.textContent = label;
    const me = (document.title.match(/\|\s*(.+?)\s*\|\s*LinkedIn/) || [])[1] || '';
    pendingIns.set(postId(me, d.text), d);
    // one save per batch; our own DOM changes trigger more passes, so never push the timer back
    if (!insTimer) insTimer = setTimeout(() => ((insTimer = 0), flushInsights()), 2000);
  }
  async function flushInsights() {
    if (!pendingIns.size) return;
    const batch = pendingIns;
    pendingIns = new Map();
    const r = await get([KEY.insights]);
    const data = r[KEY.insights] && typeof r[KEY.insights] === 'object' ? r[KEY.insights] : { posts: {} };
    data.posts = data.posts || {};
    for (const [id, d] of batch) {
      const old = data.posts[id] || {};
      const seen = Array.isArray(old.seen) ? old.seen.slice(-20) : [];
      if (!seen.length || seen[seen.length - 1].impressions !== d.impressions) seen.push({ t: Date.now(), impressions: d.impressions });
      data.posts[id] = {
        text: d.text.slice(0, 3000),
        media: d.media,
        // keep the first estimate; a later visit's "4mo" would drift
        date: old.date || d.date,
        approx: old.date ? old.approx : d.approx,
        impressions: d.impressions,
        reactions: d.reactions,
        comments: d.comments,
        reposts: d.reposts,
        seen,
      };
    }
    data.updated = Date.now();
    set({ [KEY.insights]: data });
  }

  // ======================= scan loop =======================
  function scan() {
    for (const ed of document.querySelectorAll(SEL.editor)) {
      try {
        if (isComposer(ed)) decorateComposer(ed);
        else decorateComment(ed);
      } catch (err) {
        console.warn('[wab] LinkedIn editor', err);
      }
    }
    const cards = document.querySelectorAll(SEL.card);
    const ins = on('liInsights') && onActivityPage();
    for (const c of cards) {
      try {
        decorateCard(c);
        if (ins) insightsCard(c);
      } catch (err) {
        console.warn('[wab] LinkedIn post', err);
      }
    }
    if (!on('liInsights')) document.querySelectorAll('.wab-li-eng').forEach((n) => n.remove());
    if (pvBox && !pvBox.hidden && (!pvEditor || !pvEditor.isConnected)) pvBox.hidden = true;
  }
  let scanT = 0;
  const schedule = () => {
    if (scanT) return;
    scanT = setTimeout(() => {
      scanT = 0;
      scan();
    }, 400);
  };

  async function init() {
    const r = await get([KEY.settings, KEY.saved]);
    st = { ...DEF, ...(r[KEY.settings] || {}) };
    saved = Array.isArray(r[KEY.saved]) ? r[KEY.saved] : [];
    document.documentElement.classList.toggle('wab-pv-dark', document.documentElement.classList.contains('theme--dark'));
    try {
      chrome.storage.onChanged.addListener((ch, area) => {
        if (area !== 'local') return;
        if (ch[KEY.settings]) st = { ...DEF, ...(ch[KEY.settings].newValue || {}) };
        if (ch[KEY.saved]) saved = Array.isArray(ch[KEY.saved].newValue) ? ch[KEY.saved].newValue : [];
        schedule();
      });
    } catch {
      /* context gone */
    }
    new MutationObserver((muts) => {
      const ours = '#wab-li-preview, #wab-li-float, .wab-li-bar, .wab-li-cprev, #wab-li-toast, .wab-li-eng, .wab-li-save, .wab-li-pvbtn';
      const mine = (n) => n.nodeType === 1 && (n.matches(ours) || !!n.closest(ours));
      if (muts.every((m) => (m.target.closest && m.target.closest(ours)) || ([...m.addedNodes, ...m.removedNodes].length > 0 && [...m.addedNodes, ...m.removedNodes].every(mine)))) return;
      schedule();
      if (pvBox && !pvBox.hidden) renderComposerPreview();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    scan();
  }
  if (document.body) init();
  else document.addEventListener('DOMContentLoaded', init);
})();
