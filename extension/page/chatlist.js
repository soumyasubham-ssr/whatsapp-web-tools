/* WhatsApp Web Tools — chat list extras (MAIN world), TASK-023
 *
 *  F21 groupBadge     — a small group icon on the bottom-right of every group's photo.
 *  F22 archivedButton — "Archived" as an icon button left of "New chat", with the
 *                       unread count; WhatsApp's own Archived row is hidden.
 *
 * MAIN world because the chat behind an avatar is only known from WhatsApp's
 * React props (fiber `__reactFiber$…` → memoizedProps.contact / chat / id …),
 * which the isolated world can't see. Inspected live 2026-11-19
 * (WhatsApp 2.3000.x, dark theme): group ids end in "@g.us", people "@lid".
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.chatlistLoaded) return;
  wab.chatlistLoaded = true;

  // ---- WhatsApp hooks (update here when WhatsApp changes its page) ----
  const SEL = {
    app: '#app',
    side: '#side',
    main: '#main',
    mainHeader: '#main header',
    archivedRow: '[data-testid="chatlist-panel-archived-button"]', // first child of #pane-side
    newChat: 'header button[aria-label="New chat"]',
    menu: 'header button[aria-label="Menu"]',
    menuInHeader: 'button[aria-label="Menu"]', // searched inside New chat's own header
    avatarImg: '#app img',
    avatarSvg: '#app svg', // icons are <svg><title>ic-…</title>…; default group avatar nests one
    avatarSvgImage: '#app svg image', // community photos
  };
  const SVG_TITLE = { group: 'ic-group-filled', archive: 'ic-archive' };
  // profile photos come from WhatsApp's media CDN (message media are blob:/data:)
  const AVATAR_HOST = /(^|\.)(cdn\.whatsapp\.net|pps\.whatsapp\.net)$/;
  const GROUP_ID = /@g\.us$/;
  const ID_KEYS = ['contact', 'chat', 'groupMetadata', 'data', 'model', 'wid', 'id'];
  const FIBER_DEPTH = 16; // avatars carry their chat 4–13 levels up (live)

  // Fallback glyphs (our own), used only when WhatsApp's icons aren't on the page.
  const FALLBACK_GROUP =
    '<circle cx="9" cy="8" r="3.2"/><path d="M2.5 18.5c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5v1h-13z"/>' +
    '<circle cx="16.5" cy="8.5" r="2.6"/><path d="M16 13.1c3.2.1 5.5 2 5.5 5v1.4H17v-1c0-2-.8-3.9-2.3-5.1.4-.2.9-.3 1.3-.3z"/>';
  const FALLBACK_ARCHIVE =
    '<path d="M4 4h16l1.5 3v12.5a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5V7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M2.5 8h19M12 11v6M9 14l3 3 3-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';

  const on = (key) => !(wab.settings && wab.settings[key] === false); // both default on
  const report = (key, ok, reason) => wab.reportStatus && wab.reportStatus(key, ok, reason || '');

  let Chat = null; // WAWebCollections.Chat, for the archived unread count

  // ---------- helpers ----------
  function fiberOf(node) {
    for (const k in node) if (k.startsWith('__reactFiber$')) return node[k];
    return null;
  }
  function idFromProps(p) {
    if (!p || typeof p !== 'object') return null;
    for (const key of ID_KEYS) {
      const v = p[key];
      if (!v || typeof v !== 'object') continue;
      const s =
        v._serialized ||
        (v.id && v.id._serialized) ||
        (v.data && v.data.id && v.data.id._serialized) ||
        (v.chat && v.chat.id && v.chat.id._serialized);
      if (typeof s === 'string') return s;
    }
    return null;
  }
  /** The chat/contact id behind an element, from WhatsApp's React props; null if none. */
  function chatIdOf(el) {
    let f = fiberOf(el);
    for (let d = 0; f && d < FIBER_DEPTH; d++, f = f.return) {
      const id = idFromProps(f.memoizedProps);
      if (id) return id;
    }
    return null;
  }
  const svgTitle = (svg) => {
    const t = svg.querySelector(':scope > title');
    return t ? t.textContent : '';
  };
  /** Inner markup of a WhatsApp icon found on the page by its <title>, or ''.
   * Icons are 24×24 svgs whose first child is <title>name</title> (live 2026-11-19). */
  function pageIcon(title) {
    for (const svg of document.querySelectorAll(SEL.avatarSvg)) {
      if (svgTitle(svg) !== title || svg.getAttribute('viewBox') !== '0 0 24 24') continue;
      const paths = [...svg.querySelectorAll(':scope > path')];
      if (paths.length) return paths.map((p) => `<path d="${p.getAttribute('d')}"/>`).join('');
    }
    return '';
  }
  let groupGlyph = '';
  let archiveGlyph = '';

  // ======================= F21 group badge =======================
  const badged = new Set(); // avatar boxes that carry our badge

  /** Avatar candidates: profile photos and WhatsApp's default group avatar. */
  function avatarPics() {
    const out = [];
    for (const img of document.querySelectorAll(SEL.avatarImg)) {
      let host = '';
      try {
        host = new URL(img.src).host;
      } catch {
        /* no src yet */
      }
      if (AVATAR_HOST.test(host)) out.push(img);
    }
    // default group avatar: a 48px svg → foreignObject → small glyph svg titled "ic-group-filled";
    // the avatar is the outer svg (the glyph also appears in menus, which have no outer svg)
    for (const svg of document.querySelectorAll(SEL.avatarSvg)) {
      if (svgTitle(svg) !== SVG_TITLE.group) continue;
      const outer = svg.parentElement && svg.parentElement.closest('svg');
      if (outer) out.push(outer);
    }
    // community photos are drawn as <svg><image href="…cdn…"> inside a rounded-square mask
    for (const im of document.querySelectorAll(SEL.avatarSvgImage)) {
      let host = '';
      try {
        host = new URL(im.getAttribute('href') || im.getAttribute('xlink:href') || '').host;
      } catch {
        /* no href */
      }
      if (!AVATAR_HOST.test(host)) continue;
      let svg = im.closest('svg');
      while (svg && svg.parentElement && svg.parentElement.closest('svg')) svg = svg.parentElement.closest('svg');
      if (svg) out.push(svg);
    }
    return out;
  }
  /** Outermost square box around the picture (holds both photos of a community). */
  function avatarBox(pic) {
    const r = pic.getBoundingClientRect();
    const size = Math.max(r.width, r.height);
    if (size < 24 || Math.abs(r.width - r.height) > 2) return null;
    // small pictures (a community's stacked pair, 31px in a 48px box) may grow into a bigger box;
    // normal avatars only into boxes about their own size (not the 76px row padding)
    const limit = size < 40 ? size * 1.7 : size * 1.1;
    let box = pic;
    for (let p = pic.parentElement; p && p !== document.body; p = p.parentElement) {
      const pr = p.getBoundingClientRect();
      if (pr.width <= limit && Math.abs(pr.width - pr.height) < 3) box = p;
      else break;
    }
    return box === pic ? pic.parentElement : box;
  }
  function inScope(el) {
    if (el.closest('#wab-panel')) return false;
    const main = el.closest(SEL.main);
    return !main || !!el.closest(SEL.mainHeader); // never sender photos inside messages
  }
  function addBadge(box) {
    if (badged.has(box) && box.querySelector(':scope > .wab-gb')) return;
    const w = box.getBoundingClientRect().width;
    const b = document.createElement('span');
    b.className = 'wab-gb';
    b.setAttribute('aria-hidden', 'true');
    b.style.setProperty('--wab-gb-size', Math.max(14, Math.round(w * 0.36)) + 'px');
    b.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor">${groupGlyph || FALLBACK_GROUP}</svg>`;
    box.classList.add('wab-gb-host');
    box.appendChild(b);
    badged.add(box);
  }
  function removeBadge(box) {
    const b = box.querySelector(':scope > .wab-gb');
    if (b) b.remove();
    box.classList.remove('wab-gb-host');
    badged.delete(box);
  }

  let fiberSeen = false;
  function renderBadges() {
    if (!on('groupBadge')) {
      for (const box of [...badged]) removeBadge(box);
      return;
    }
    if (!groupGlyph) groupGlyph = pageIcon(SVG_TITLE.group);
    const want = new Set();
    for (const pic of avatarPics()) {
      if (!inScope(pic)) continue;
      const box = avatarBox(pic);
      if (!box || want.has(box)) continue;
      if (fiberOf(pic)) fiberSeen = true;
      // svg avatars sit deeper than the props walk reaches; their box is closer to the chat
      const id = chatIdOf(pic) || chatIdOf(box);
      if (id && GROUP_ID.test(id)) want.add(box);
    }
    for (const box of [...badged]) if (!want.has(box) || !box.isConnected) removeBadge(box);
    for (const box of want) addBadge(box);
    if (document.querySelector(SEL.side)) {
      report('groupBadge', fiberSeen || !avatarPics().length, fiberSeen ? '' : "Can't read chat ids from WhatsApp's page");
    }
  }

  // ======================= F22 archived button =======================
  let archItem = null; // our wrapper, a copy of the Menu button's wrapper
  let archBtn = null;
  let archCount = null;

  /** The child of the header button group that holds `btn`. */
  function groupChild(btn, group) {
    let e = btn;
    while (e && e.parentElement !== group) e = e.parentElement;
    return e;
  }
  function buildArchItem(menuItem) {
    archItem = menuItem.cloneNode(true); // same classes → same size, hover and focus as WhatsApp's buttons
    archItem.id = 'wab-arch-item';
    archBtn = archItem.querySelector('button');
    for (const a of ['aria-haspopup', 'aria-expanded', 'data-tab', 'aria-pressed']) archBtn.removeAttribute(a);
    archBtn.setAttribute('aria-label', 'Archived');
    archBtn.title = 'Archived';
    archBtn.type = 'button';
    archBtn.classList.add('wab-arch-btn');
    const svg = archBtn.querySelector('svg');
    const glyph = archiveGlyph || FALLBACK_ARCHIVE;
    const icon = `<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">${glyph}</svg>`;
    if (svg) svg.outerHTML = icon;
    else archBtn.insertAdjacentHTML('beforeend', icon);
    archCount = document.createElement('span');
    archCount.className = 'wab-arch-count';
    archCount.hidden = true;
    archBtn.appendChild(archCount);
    archBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const row = document.querySelector(SEL.archivedRow);
      if (row) row.click(); // WhatsApp opens its own Archived view
    });
  }
  function unreadArchived(row) {
    if (Chat) {
      try {
        return Chat.getModelsArray().filter((c) => c && c.archive && c.unreadCount !== 0).length;
      } catch {
        /* fall back to the row */
      }
    }
    const span = row && [...row.querySelectorAll('span')].find((s) => !s.children.length && /^\d+$/.test(s.textContent.trim()));
    return span ? Number(span.textContent.trim()) : 0;
  }
  function removeArch() {
    document.documentElement.classList.remove('wab-arch-on');
    if (archItem && archItem.isConnected) archItem.remove();
  }
  function renderArchived() {
    const side = document.querySelector(SEL.side);
    if (!on('archivedButton') || !side) return removeArch();
    const nc = document.querySelector(SEL.newChat);
    // Menu of the SAME header: other views (Calls…) have their own header with a Menu
    // button earlier in the page; using that one put our button in WhatsApp's main
    // layout row and pushed the chat list out from under the Calls view (BUG-010)
    const ncHeader = nc && nc.closest('header');
    const menu = ncHeader && ncHeader.querySelector(SEL.menuInHeader);
    const row = document.querySelector(SEL.archivedRow);
    if (!nc || !menu) {
      removeArch();
      return report('archivedButton', false, 'The "New chat" button was not found');
    }
    // the header button group: nearest ancestor holding both Menu and New chat, inside the header
    let group = nc.parentElement;
    while (group && group !== ncHeader && !group.contains(menu)) group = group.parentElement;
    const ncItem = group && groupChild(nc, group);
    const menuItem = group && groupChild(menu, group);
    if (!ncItem || !menuItem || ncItem === menuItem) {
      removeArch();
      return report('archivedButton', false, 'The chat list header has changed');
    }
    report('archivedButton', true);
    if (!archiveGlyph) archiveGlyph = pageIcon(SVG_TITLE.archive);
    if (!archItem) buildArchItem(menuItem);
    if (archItem.parentElement !== group || archItem.nextElementSibling !== ncItem) group.insertBefore(archItem, ncItem);
    // no archived chats → WhatsApp has no row; no button either
    archItem.hidden = !row;
    document.documentElement.classList.toggle('wab-arch-on', !!row);
    const n = row ? unreadArchived(row) : 0;
    archCount.hidden = !n;
    archCount.textContent = n > 99 ? '99+' : String(n);
    archBtn.setAttribute('aria-label', n ? `Archived, ${n} unread` : 'Archived');
    archBtn.title = n ? `Archived (${n} unread)` : 'Archived';
  }

  // ---------- loop ----------
  let scheduled = false;
  let last = 0;
  function run() {
    scheduled = false;
    last = performance.now();
    try {
      renderArchived();
    } catch (err) {
      console.warn('[wab] archived button failed', err);
    }
    try {
      renderBadges();
    } catch (err) {
      console.warn('[wab] group badges failed', err);
    }
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    const wait = Math.max(0, 250 - (performance.now() - last)); // at most 4 passes a second
    setTimeout(() => requestAnimationFrame(run), wait);
  }

  function start() {
    wab.onSettings && wab.onSettings(schedule);
    new MutationObserver((muts) => {
      // ignore our own badge/button changes
      if (muts.every((m) => (m.target.closest && m.target.closest('.wab-gb, #wab-arch-item')) || [...m.addedNodes].every((n) => n.classList && (n.classList.contains('wab-gb') || n.id === 'wab-arch-item')) && m.removedNodes.length === 0)) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    schedule();
  }

  if (wab.wa && wab.wa.ready) {
    wab.wa.ready.then(
      () => {
        try {
          const coll = wab.wa.get('WAWebCollections');
          Chat = coll && coll.Chat && typeof coll.Chat.getModelsArray === 'function' ? coll.Chat : null;
        } catch {
          Chat = null;
        }
        start();
      },
      () => start()
    );
  } else if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);

  wab.chatlist = { chatIdOf, renderBadges, renderArchived }; // for tests / debugging
})();
