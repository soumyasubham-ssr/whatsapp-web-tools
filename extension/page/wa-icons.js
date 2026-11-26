/* WhatsApp Web Tools — WhatsApp's own icons for our UI (MAIN world). TASK-026 follow-up.
 *
 * WhatsApp Web ships its icons as modules named `WDSIcon<Name>.react` (live 2026-11-20: ~330).
 * Each export is a React function component; calling it returns an element tree whose <svg>
 * has a viewBox and <path d="…"> children. We read those paths once and share them, so the
 * Editor, Meta AI panel and rail buttons use the very same glyphs as WhatsApp (as F22 did with
 * the archive icon). Nothing is rendered through React. Missing icons fall back to our own
 * look-alike glyphs in shared/icons.js.
 *
 *   → window: { source:'wab', dir:'to-ext', type:'wa-icons', icons: { key: { vb, d:[…] } } }
 *   ← request: { source:'wab', dir:'to-page', type:'get-wa-icons' }
 *   window.__wab.icons (same object)
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.iconsLoaded) return;
  wab.iconsLoaded = true;

  // our key → WhatsApp icon name (first one found wins)
  const NAMES = {
    bold: ['IcFormatBold'],
    italic: ['IcFormatItalic'],
    strike: ['IcFormatStrikethrough'],
    underline: ['IcFormatUnderlined'],
    code: ['IcCode'],
    listNum: ['IcFormatListNumbered'],
    listBul: ['IcFormatListBulleted'],
    quote: ['IcFormatQuote'],
    mood: ['IcMood'],
    undo: ['IcUndo'],
    redo: ['IcRedo'],
    copy: ['IcContentCopy'],
    delete: ['IcDelete'],
    more: ['IcMoreVert'],
    close: ['IcClose'],
    back: ['IcArrowBack'],
    search: ['IcSearch'],
    send: ['IcSendFilled'],
    preview: ['IcVisibility'],
    folder: ['IcFolder'],
    bookmark: ['IcBookmark'],
    bookmarkOn: ['IcBookmarkFilled'],
    reply: ['IcReply'],
    thumbUp: ['IcThumbUp'],
    thumbDown: ['IcThumbDown'],
    star: ['IcStarRateFilled'],
    edit: ['IcEdit'],
    add: ['IcAdd'],
    check: ['IcCheck'],
    chevronDown: ['IcExpandMore', 'IcChevronDown'],
    openNew: ['IcOpenInNew'],
    chat: ['WdsIcChat'],
    trending: ['IcTrendingUp'],
    article: ['IcArticle'],
    archive: ['IcArchive', 'IcArchiveOutline'],
    emojiSymbols: ['IcEmojiSymbols'],
    markRead: ['IcDoneAll', 'IcDoubleCheck', 'IcMsgDblcheck', 'IcDblcheck', 'IcCheckAll'], // TASK-028 A
  };

  function extract(name) {
    const mod = 'WDSIcon' + name + '.react';
    try {
      const map = window.require('__debug').modulesMap;
      if (!map || !map[mod]) return null;
      const C = window.require(mod);
      if (typeof C !== 'function') return null;
      let vb = '';
      const d = [];
      const walk = (e, depth) => {
        if (!e || depth > 14) return;
        if (Array.isArray(e)) return e.forEach((x) => walk(x, depth + 1));
        if (typeof e !== 'object') return;
        const p = e.props || {};
        if (e.type === 'svg' && p.viewBox && !vb) vb = String(p.viewBox);
        if (e.type === 'path' && typeof p.d === 'string' && !d.includes(p.d)) d.push(p.d);
        else if (typeof e.type === 'function' && depth < 8) {
          try {
            walk(e.type(p), depth + 1);
          } catch {
            /* hooks etc. — skip */
          }
        }
        walk(p.children, depth + 1);
      };
      walk(C({}), 0);
      if (!d.length) return null;
      // Material Symbols paths use a 960-unit box above the baseline
      if (!vb) vb = /-\d{3}/.test(d[0]) ? '0 -960 960 960' : '0 0 24 24';
      return { vb, d };
    } catch {
      return null;
    }
  }

  let icons = null;
  function build() {
    icons = {};
    for (const [key, names] of Object.entries(NAMES)) {
      for (const n of names) {
        const ic = extract(n);
        if (ic) {
          icons[key] = ic;
          break;
        }
      }
    }
    wab.icons = icons;
    post();
  }
  const post = () => icons && window.postMessage({ source: 'wab', dir: 'to-ext', type: 'wa-icons', icons }, location.origin);

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (d && d.source === 'wab' && d.dir === 'to-page' && d.type === 'get-wa-icons') post();
  });

  if (wab.wa && wab.wa.ready) wab.wa.ready.then(build, () => {});
})();
