/* WhatsApp Web Tools — icon helper (loaded in BOTH worlds). TASK-026 follow-up.
 *
 *   window.__wabIcon(key, size = 24)  → '<span class="wab-ico" data-ico="key">…svg…</span>'
 *
 * Uses WhatsApp's own glyph (page/wa-icons.js posts them as { type:'wa-icons' }) and, until it
 * arrives or when WhatsApp has no such icon, our own look-alike glyph below (Material-style,
 * 24×24). When WhatsApp's icons arrive, every [data-ico] span on the page is redrawn.
 */
(() => {
  'use strict';
  if (window.__wabIcon) return;

  // Fallbacks: our own simple glyphs in the same style (filled, 24-unit box)
  const F = {
    bold: 'M8 19V5h5.2c2.6 0 4.3 1.4 4.3 3.6 0 1.3-.7 2.4-1.8 2.9 1.5.5 2.4 1.7 2.4 3.3 0 2.5-1.9 4.2-4.8 4.2zm2.6-8.3h2.3c1.2 0 1.9-.6 1.9-1.6s-.7-1.6-1.9-1.6h-2.3zm0 5.9h2.7c1.3 0 2.1-.7 2.1-1.8s-.8-1.8-2.1-1.8h-2.7z',
    italic: 'M10 5v2.6h2.1l-3.4 8.8H6V19h8v-2.6h-2.1l3.4-8.8H18V5z',
    strike: 'M4 11h16v2H4zm6.2-6h3.6c2.4 0 4 1.4 4.2 3.4h-2.5c-.1-.8-.8-1.3-1.8-1.3h-3.3c-1 0-1.6.5-1.6 1.2 0 .3.1.5.3.7H6.6c-.1-.3-.1-.6-.1-.9C6.5 6.3 8 5 10.2 5zm7.3 9.6c.1.3.1.6.1.9 0 2.2-1.6 3.5-3.9 3.5h-3.6c-2.4 0-4-1.4-4.2-3.4h2.5c.1.8.8 1.3 1.8 1.3h3.3c1 0 1.6-.5 1.6-1.2 0-.4-.2-.8-.5-1.1z',
    underline: 'M6 20h12v-2H6zM12 16c3 0 5-2 5-5V4h-2.5v7c0 1.6-1 2.6-2.5 2.6S9.5 12.6 9.5 11V4H7v7c0 3 2 5 5 5z',
    code: 'M8.6 16.6 4 12l4.6-4.6L10 8.8 6.8 12l3.2 3.2zm6.8 0L14 15.2l3.2-3.2L14 8.8l1.4-1.4L20 12z',
    mono: 'M7 4h3v2H8v4.2L6.6 12 8 13.8V18h2v2H7a1 1 0 0 1-1-1v-4.5L4 12l2-2.5V5a1 1 0 0 1 1-1zm10 0a1 1 0 0 1 1 1v4.5l2 2.5-2 2.5V19a1 1 0 0 1-1 1h-3v-2h2v-4.2l1.4-1.8L16 10.2V6h-2V4z',
    listNum: 'M3 17h2v.5H4v1h1v.5H3v1h3v-4H3zm1-9h1V4H3v1h1zm-1 3h1.8L3 13.1v.9h3v-1H4.2L6 10.9V10H3zm5-6v2h13V5zm0 14h13v-2H8zm0-6h13v-2H8z',
    listBul: 'M4 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm0-6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm0 12a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM8 19h13v-2H8zm0-6h13v-2H8zm0-8v2h13V5z',
    quote: 'M6.2 17h2.9l2-4V7H5v6h3zm8 0h2.9l2-4V7H13v6h3z',
    mood: 'M15.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm-7 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20zm0-2a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm0-2.5c2 0 3.7-1 4.6-2.6.2-.4-.1-.9-.6-.9H8c-.5 0-.8.5-.6.9.9 1.6 2.6 2.6 4.6 2.6z',
    undo: 'M7 19v-2h7.1c1 0 2-.4 2.7-1.1.8-.7 1.2-1.6 1.2-2.6s-.4-1.9-1.2-2.6c-.7-.7-1.7-1.1-2.7-1.1H7.8l2.6 2.6L9 13.6 4 8.6l5-5L10.4 5 7.8 7.6h6.3c1.6 0 3 .6 4.1 1.6 1.2 1.1 1.8 2.5 1.8 4.1s-.6 3-1.8 4.1c-1.1 1-2.5 1.6-4.1 1.6z',
    redo: 'M17 19v-2H9.9c-1 0-2-.4-2.7-1.1C6.4 15.2 6 14.3 6 13.3s.4-1.9 1.2-2.6C7.9 10 8.9 9.6 9.9 9.6h6.3l-2.6 2.6 1.4 1.4 5-5-5-5L13.6 5l2.6 2.6H9.9c-1.6 0-3 .6-4.1 1.6C4.6 10.3 4 11.7 4 13.3s.6 3 1.8 4.1c1.1 1 2.5 1.6 4.1 1.6z',
    copy: 'M9 18a2 2 0 0 1-2-2V4c0-1.1.9-2 2-2h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2zm0-2h9V4H9zm-4 6a2 2 0 0 1-2-2V6h2v14h11v2z',
    delete: 'M7 21a2 2 0 0 1-2-2V6H4V4h5V3h6v1h5v2h-1v13a2 2 0 0 1-2 2zM17 6H7v13h10zM9 17h2V8H9zm4 0h2V8h-2z',
    more: 'M12 20a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm0-6a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm0-6a2 2 0 1 1 0-4 2 2 0 0 1 0 4z',
    close: 'M6.4 19 5 17.6 10.6 12 5 6.4 6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6z',
    back: 'm7.8 13 5.6 5.6L12 20l-8-8 8-8 1.4 1.4L7.8 11H20v2z',
    search: 'M19.6 21 13.3 14.7A6.5 6.5 0 0 1 3 9.5 6.5 6.5 0 0 1 9.5 3 6.5 6.5 0 0 1 16 9.5c0 1.5-.5 2.9-1.3 4l6.3 6.3zM9.5 14a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9z',
    send: 'M3.4 20.4 20.8 13a1.1 1.1 0 0 0 0-2L3.4 3.6a1 1 0 0 0-1.4 1l.1 5.3c0 .5.4.9.9 1l12 1.1-12 1.1a1 1 0 0 0-.9 1L2 19.4a1 1 0 0 0 1.4 1z',
    preview: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0-1.8a2.2 2.2 0 1 1 0-4.4 2.2 2.2 0 0 1 0 4.4zM12 19c-2.4 0-4.6-.7-6.6-2A11.7 11.7 0 0 1 1 12a11.7 11.7 0 0 1 4.4-5c2-1.3 4.2-2 6.6-2s4.6.7 6.6 2a11.7 11.7 0 0 1 4.4 5 11.7 11.7 0 0 1-4.4 5c-2 1.3-4.2 2-6.6 2zm0-2a9.5 9.5 0 0 0 8.6-5A9.5 9.5 0 0 0 12 7a9.5 9.5 0 0 0-8.6 5 9.5 9.5 0 0 0 8.6 5z',
    folder: 'M4 20a2 2 0 0 1-2-2V6c0-1.1.9-2 2-2h6l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2zm0-2h16V8h-8.8l-2-2H4z',
    bookmark: 'M5 21V5c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v16l-7-3zm2-3 5-2.2 5 2.2V5H7z',
    bookmarkOn: 'M5 21V5c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v16l-7-3z',
    reply: 'M19 19v-4c0-.8-.3-1.5-.9-2.1A2.9 2.9 0 0 0 16 12H6.8l3.6 3.6L9 17l-6-6 6-6 1.4 1.4L6.8 10H16c1.4 0 2.6.5 3.5 1.5S21 13.6 21 15v4z',
    thumbUp: 'M18 21H8V8l7-7 1.3 1.3a1.5 1.5 0 0 1 .4 1.1v.3L15.6 8H21a2 2 0 0 1 2 2v2c0 .1 0 .3-.1.4l-3 7A2 2 0 0 1 18 21zm-8-2h8l3-7v-2h-9l1.4-5.5L10 8.9zm0-10.1V19zM8 8v2H5v9h3v2H3V8z',
    thumbDown: 'M6 3h10v13l-7 7-1.3-1.3a1.5 1.5 0 0 1-.4-1.1v-.3L8.4 16H3a2 2 0 0 1-2-2v-2c0-.1 0-.3.1-.4l3-7A2 2 0 0 1 6 3zm8 2H6l-3 7v2h9l-1.4 5.5L14 15.1zm0 10.1V5zm2 .9v-2h3V5h-3V3h5v13z',
    star: 'm8.85 16.8 3.15-1.9 3.15 1.9-.83-3.6 2.78-2.4-3.65-.33L12 7.1l-1.45 3.38-3.65.32 2.78 2.4zM5.83 21l1.62-7.03L2 9.24l7.2-.63L12 2l2.8 6.6 7.2.64-5.45 4.73L18.17 21 12 17.27z',
    edit: 'M5 19h1.4l9.6-9.6L14.6 8 5 17.6zm-2 2v-4.2L16.2 3.6c.2-.2.4-.3.7-.4.2-.1.5-.2.8-.2s.5.1.8.2.5.2.7.4l1.4 1.4c.2.2.3.4.4.7.1.2.2.5.2.8l-.2.8c-.1.2-.2.5-.4.7L7.2 21zM15.3 8.7l-.7-.7 1.4 1.4z',
    add: 'M11 13H5v-2h6V5h2v6h6v2h-6v6h-2z',
    check: 'M9.55 18 3.85 12.3l1.43-1.43 4.27 4.28 9.17-9.18 1.43 1.43z',
    chevronDown: 'M12 15.4 6 9.4 7.4 8l4.6 4.6L16.6 8 18 9.4z',
    openNew: 'M5 21a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h7v2H5v14h14v-7h2v7a2 2 0 0 1-2 2zm4.7-5.3-1.4-1.4L17.6 5H14V3h7v7h-2V6.4z',
    chat: 'M2 22V4c0-1.1.9-2 2-2h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6zm3.2-6H20V4H4v13.1zM4 16V4z',
    trending: 'm3.4 18-1.4-1.4 7.4-7.5 4 4L18.6 8H16V6h6v6h-2V9.4l-6.6 6.6-4-4z',
    article: 'M7 17h7v-2H7zm0-4h10v-2H7zm0-4h10V7H7zM5 21a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2zm0-2h14V5H5z',
    markRead: 'M1.6 12.9 3 11.5l4.3 4.3 8.6-8.6 1.4 1.4-10 10zm9.5 4.1 1.4-1.4.4.4 8.6-8.6 1.4 1.4-10 10z',
    archive: 'M5 21a2 2 0 0 1-2-2V6.5c0-.2 0-.5.1-.7l.3-.7 1.3-1.5c.2-.2.4-.4.6-.5S5.8 3 6 3h12c.3 0 .5 0 .7.1.2.1.4.3.6.5l1.3 1.5.3.7c.1.2.1.5.1.7V19a2 2 0 0 1-2 2zm.4-15h13.2l-.9-1H6.3zM5 19h14V8H5zm7-1 4-4-1.4-1.4-1.6 1.6V10h-2v4.2l-1.6-1.6L8 14zM5 19V8z',
    emojiSymbols: 'M3 11V3h8v8zm2-2h4V5H5zm-2 12v-2h8v2zm0-4v-2h8v2zm11.5 4L12 18.5 14.5 16 12 13.5 14.5 11 17 13.5 19.5 11 22 13.5 19.5 16 22 18.5 19.5 21 17 18.5zM17 9.9l-3.2-3.2a2 2 0 0 1 0-2.9 2 2 0 0 1 2.8 0l.4.4.4-.4a2 2 0 0 1 2.8 0 2 2 0 0 1 0 2.9z',
  };

  let wa = {};
  function svg(key, size) {
    const w = wa[key];
    const vb = w ? w.vb : '0 0 24 24';
    const paths = w ? w.d : F[key] ? [F[key]] : [];
    return `<svg viewBox="${vb}" width="${size}" height="${size}" fill="currentColor" aria-hidden="true" focusable="false">${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
  }
  window.__wabIcon = (key, size = 24) => `<span class="wab-ico" data-ico="${key}" data-size="${size}">${svg(key, size)}</span>`;
  window.__wabIconSvg = svg;

  function refresh() {
    for (const n of document.querySelectorAll('.wab-ico[data-ico]')) n.innerHTML = svg(n.dataset.ico, Number(n.dataset.size) || 24);
  }
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.source !== 'wab' || d.dir !== 'to-ext' || d.type !== 'wa-icons' || !d.icons || typeof d.icons !== 'object') return;
    const next = {};
    for (const [k, v] of Object.entries(d.icons)) {
      // only well-formed path data (any script on the page can post messages)
      if (v && /^[\d\s.,-]+$/.test(String(v.vb)) && Array.isArray(v.d) && v.d.every((p) => typeof p === 'string' && /^[MmLlHhVvCcSsQqTtAaZz\d\s.,-]+$/.test(p))) next[k] = { vb: String(v.vb), d: v.d.slice(0, 6) };
    }
    wa = next;
    refresh();
  });
  window.postMessage({ source: 'wab', dir: 'to-page', type: 'get-wa-icons' }, location.origin);
})();
