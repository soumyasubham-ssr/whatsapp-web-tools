/* WhatsApp Web Tools — F25 rail order + Archive view, F26 Meta AI rail redirect (MAIN world). TASK-026.
 *
 * What WhatsApp has (inspected live 2026-11-20, WhatsApp 2.3000.x, 1361px window):
 *  - The rail's top group is ONE flex column (`display:flex; flex-direction:column`) whose
 *    children are the button wrappers (div > span > div > button[data-navbar-item]) for
 *    Chats, Calls, Status, Channels, Communities, then an <hr> divider, then Meta AI.
 *    CSS `order` on those children re-orders them without touching WhatsApp's nodes.
 *  - Meta AI is the chat `13135550002@c.us`; its rail button just opens that chat in #main.
 *  - Open a chat from code: `WAWebCmd.Cmd.openChatBottom({ chat })`.
 *  - Profile pictures: `WAWebCollections.ProfilePicThumb.get(id).eurl` (often missing).
 *
 *  railReorder  Chats · Archive · Communities · Calls · Status · Channels · ─ · Meta AI · Editor
 *  railArchive  our Archive rail button (unread archived count) + our archived-chat list with
 *               search, mounted inside the chat list column; WhatsApp's Archived row hidden
 *  editorRail   our Editor rail button → asks rpanel.js to open the Editor (right panel)
 *  metaAiPanel  WhatsApp's Meta AI rail button opens our right panel instead of the chat
 *
 * Right panel contract (rpanel.js, isolated world):
 *   → { source:'wab', dir:'to-ext', type:'rpanel', panel:'meta-ai'|'editor'|null, toggle? }
 *   ← { source:'wab', dir:'to-page', type:'rpanel-state', panel }
 * Everything fails open: a missing hook leaves WhatsApp's own rail as it is.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.railLoaded) return;
  wab.railLoaded = true;

  // ---- WhatsApp hooks (update here when WhatsApp changes its page) ----
  const SEL = {
    navBtn: 'button[data-navbar-item]',
    side: '#side',
    archivedRow: '[data-testid="chatlist-panel-archived-button"]',
    toolsBtn: '#wab-nav-btn', // our F10 button (settings.js)
  };
  const LABEL = { chats: 'Chats', calls: 'Calls', status: 'Status', channels: 'Channels', communities: 'Communities', meta: 'Meta AI' };
  // display order; '#…' are our own items / WhatsApp's <hr>
  const ORDER = ['Chats', '#archive', 'Communities', 'Calls', 'Status', 'Channels', '#divider', 'Meta AI', '#editor'];
  const META_ID = '13135550002@c.us';

  const on = (key) => !(wab.settings && wab.settings[key] === false); // all default on
  const report = (key, ok, reason) => wab.reportStatus && wab.reportStatus(key, ok, reason || '');
  const post = (msg) => window.postMessage({ source: 'wab', dir: 'to-ext', ...msg }, location.origin);

  let Chat = null;
  let PicThumb = null;
  let Cmd = null;

  const ICON = {
    archive:
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M3.5 7.5h17v11a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/><path d="M2.5 4h19v3.5h-19z"/><path d="M12 11v5.5M9.5 14l2.5 2.5 2.5-2.5"/></svg>',
    editor:
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/><path d="M14 20h6"/></svg>',
    back:
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M12 4l1.4 1.4L7.8 11H20v2H7.8l5.6 5.6L12 20l-8-8z"/></svg>',
    search:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
    clear:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    person:
      '<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="var(--wab-av-bg)"/><circle cx="24" cy="19" r="8" fill="var(--wab-av-fg)"/><path d="M8.5 40c2.8-6.6 8.8-10 15.5-10s12.7 3.4 15.5 10A23.9 23.9 0 0 1 24 48a23.9 23.9 0 0 1-15.5-8z" fill="var(--wab-av-fg)"/></svg>',
    group:
      '<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="var(--wab-av-bg)"/><circle cx="19" cy="19" r="6" fill="var(--wab-av-fg)"/><circle cx="31" cy="20" r="5" fill="var(--wab-av-fg)"/><path d="M8 36c1.5-6 6-9 11-9s9.5 3 11 9z" fill="var(--wab-av-fg)"/><path d="M28.5 27.5c5 0 9.5 2.6 11 8.5h-7.5c-.6-3.2-1.8-6-3.5-8.5z" fill="var(--wab-av-fg)"/></svg>',
    muted:
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-label="Muted"><path d="M16.5 12A4.5 4.5 0 0 0 14 8v2.2l2.5 2.5V12zM19 12c0 .9-.2 1.8-.5 2.6l1.5 1.5A8.9 8.9 0 0 0 21 12c0-4.3-3-7.8-7-8.8v2.1c2.9.9 5 3.5 5 6.7zM4.3 3L3 4.3 7.7 9H3v6h4l5 5v-6.7l4.3 4.3c-.7.5-1.4.9-2.3 1.2v2.1a9 9 0 0 0 3.7-1.8l2 2 1.3-1.3-9-9zM12 4L9.9 6.1 12 8.2z"/></svg>',
  };

  // ======================= rail =======================
  const items = { archive: null, editor: null }; // our wrappers
  const btns = { archive: null, editor: null };
  let archCount = null;
  const ordered = new Set(); // WhatsApp children we gave a style.order
  let metaWrap = null; // WhatsApp's Meta AI wrapper (for the pressed look)
  let rpanel = null; // which right panel is open (from rpanel.js)

  function navButtons() {
    return [...document.querySelectorAll(SEL.navBtn)];
  }
  const labelOf = (b) => (b && b.getAttribute('aria-label')) || '';
  /** The flex column holding Chats and the other top buttons, or null. */
  function topGroup(list) {
    const chats = list.find((b) => labelOf(b) === LABEL.chats);
    const other = list.find((b) => [LABEL.calls, LABEL.status, LABEL.communities].includes(labelOf(b)));
    if (!chats || !other) return null;
    let g = chats.parentElement;
    while (g && !g.contains(other)) g = g.parentElement;
    return g && getComputedStyle(g).display.includes('flex') ? g : null;
  }
  function childOf(node, group) {
    let e = node;
    while (e && e.parentElement !== group) e = e.parentElement;
    return e;
  }
  function makeItem(kind, label) {
    const wrap = document.createElement('div');
    wrap.className = 'wab-rail-item';
    wrap.id = 'wab-rail-' + kind;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'wab-rail-btn';
    b.setAttribute('data-wab-rail', kind);
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-pressed', 'false');
    b.title = label;
    // WhatsApp's own glyphs when available (shared/icons.js + page/wa-icons.js), else ours
    b.innerHTML = window.__wabIcon ? window.__wabIcon(kind === 'archive' ? 'archive' : 'edit', 24) : ICON[kind];
    wrap.appendChild(b);
    items[kind] = wrap;
    btns[kind] = b;
    if (kind === 'archive') {
      archCount = document.createElement('span');
      archCount.className = 'wab-rail-count';
      archCount.hidden = true;
      b.appendChild(archCount);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        archiveOpen() ? closeArchive() : openArchiveFromRail();
      });
    } else {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        post({ type: 'rpanel', panel: 'editor', toggle: true });
      });
    }
    return wrap;
  }

  function clearOrder() {
    for (const c of ordered) c.style.removeProperty('order');
    ordered.clear();
  }

  function renderRail() {
    const list = navButtons();
    const group = topGroup(list);
    const wantArch = on('railArchive') && !!document.querySelector(SEL.side);
    const wantEd = on('editorRail') && !!document.querySelector(SEL.side);
    if (!group) {
      for (const k of ['archive', 'editor']) if (items[k] && items[k].isConnected) items[k].remove();
      clearOrder();
      if (document.querySelector(SEL.side)) {
        report('railReorder', false, "WhatsApp's side bar has changed");
        report('railArchive', false, "WhatsApp's side bar has changed");
      }
      return;
    }
    report('railReorder', true);
    report('railArchive', true);
    report('editorRail', true);
    const kids = [...group.children];
    const byLabel = new Map();
    let divider = null;
    for (const c of kids) {
      if (c.tagName === 'HR') divider = divider || c;
      const b = c.querySelector && c.querySelector(SEL.navBtn);
      if (b) byLabel.set(labelOf(b), c);
    }
    const chatsItem = byLabel.get(LABEL.chats);
    const metaItem = byLabel.get(LABEL.meta) || null;
    metaWrap = metaItem;
    report('metaAiPanel', !!metaItem, metaItem ? '' : 'No Meta AI on this account');

    // our items: Archive right after Chats, Editor after Meta AI (or at the end)
    if (wantArch) {
      if (!items.archive) makeItem('archive', 'Archived');
      if (items.archive.parentElement !== group || items.archive.previousElementSibling !== chatsItem) {
        group.insertBefore(items.archive, chatsItem ? chatsItem.nextSibling : group.firstChild);
      }
    } else if (items.archive && items.archive.isConnected) {
      closeArchive();
      items.archive.remove();
    }
    if (wantEd) {
      if (!items.editor) makeItem('editor', 'Editor');
      const after = metaItem || group.lastElementChild;
      if (items.editor.parentElement !== group || (metaItem && items.editor.previousElementSibling !== metaItem)) {
        group.insertBefore(items.editor, after && after !== items.editor ? after.nextSibling : null);
      }
    } else if (items.editor && items.editor.isConnected) {
      items.editor.remove();
    }

    // order
    clearOrder();
    if (on('railReorder')) {
      const pos = (key) => ORDER.indexOf(key) + 1;
      for (const [label, c] of byLabel) {
        const p = pos(label);
        c.style.order = String(p > 0 ? p : ORDER.length + 1); // unknown buttons go after ours
        ordered.add(c);
      }
      if (divider) {
        divider.style.order = String(pos('#divider'));
        ordered.add(divider);
      }
      if (items.archive) items.archive.style.order = String(pos('#archive'));
      if (items.editor) items.editor.style.order = String(pos('#editor'));
      // no WhatsApp divider before Meta AI / Editor → our own
      ensureOwnDivider(group, !divider && (metaItem || wantEd), pos('#divider'));
    } else {
      if (items.archive) items.archive.style.removeProperty('order');
      if (items.editor) items.editor.style.removeProperty('order');
      ensureOwnDivider(group, false);
    }
    if (metaItem) metaItem.classList.toggle('wab-rail-pressed', rpanel === 'meta-ai');
    if (btns.editor) {
      btns.editor.setAttribute('aria-pressed', String(rpanel === 'editor'));
      items.editor.classList.toggle('wab-on', rpanel === 'editor');
    }
    renderArchCount();
  }
  let ownDivider = null;
  function ensureOwnDivider(group, want, order) {
    if (!want) {
      if (ownDivider && ownDivider.isConnected) ownDivider.remove();
      return;
    }
    if (!ownDivider) {
      ownDivider = document.createElement('div');
      ownDivider.className = 'wab-rail-divider';
      ownDivider.setAttribute('role', 'separator');
    }
    ownDivider.style.order = String(order);
    if (ownDivider.parentElement !== group) group.appendChild(ownDivider);
  }

  function unreadArchived() {
    if (!Chat) return 0;
    try {
      return Chat.getModelsArray().filter((c) => c && c.archive && c.unreadCount !== 0).length;
    } catch {
      return 0;
    }
  }
  function renderArchCount() {
    document.documentElement.classList.toggle('wab-arch-on', on('railArchive') && !!(items.archive && items.archive.isConnected));
    if (!archCount) return;
    const n = unreadArchived();
    const label = n > 99 ? '99+' : String(n);
    // write only on change: every DOM write here wakes our own MutationObserver again
    if (archCount.hidden !== !n) archCount.hidden = !n;
    if (archCount.textContent !== label) archCount.textContent = label;
    btns.archive.setAttribute('aria-label', n ? `Archived, ${n} unread` : 'Archived');
    btns.archive.title = n ? `Archived (${n} unread)` : 'Archived';
  }

  // ---- Meta AI rail button → our right panel (capture phase, before WhatsApp's React) ----
  window.addEventListener(
    'click',
    (e) => {
      const b = e.target && e.target.closest && e.target.closest(SEL.navBtn);
      if (!b) return;
      if (labelOf(b) === LABEL.meta && on('metaAiPanel') && Chat && Chat.get(META_ID)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        post({ type: 'rpanel', panel: 'meta-ai', toggle: true });
        return;
      }
      // any other WhatsApp rail button closes our Archive view
      if (archiveOpen()) closeArchive();
    },
    true
  );

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.source !== 'wab' || d.dir !== 'to-page' || d.type !== 'rpanel-state') return;
    rpanel = d.panel || null;
    schedule();
  });

  // ======================= Archive view =======================
  let view = null;
  let listEl = null;
  let searchEl = null;
  let emptyEl = null;
  let query = '';
  let shown = 60; // rows rendered (grows on scroll)
  const archiveOpen = () => !!(view && view.isConnected && !view.hidden);

  function findColumn() {
    const side = document.querySelector(SEL.side);
    const col = side && side.parentElement;
    if (!col || col === document.body) return null;
    const r = col.getBoundingClientRect();
    return r.width < 200 || r.height < 200 ? null : col;
  }
  const chatsBtn = () => navButtons().find((b) => labelOf(b) === LABEL.chats) || null;
  const onChats = () => {
    const b = chatsBtn();
    return !b || b.getAttribute('aria-pressed') === 'true';
  };
  function openArchiveFromRail() {
    if (onChats() && findColumn()) return openArchive();
    const b = chatsBtn();
    if (b) b.click(); // other tab (Calls, Status…) → back to Chats first (as BUG-010 does for Tools)
    const until = Date.now() + 3000;
    const wait = () => {
      if ((onChats() && findColumn()) || Date.now() > until) return requestAnimationFrame(openArchive);
      setTimeout(wait, 50);
    };
    wait();
  }

  function buildView() {
    view = document.createElement('section');
    view.id = 'wab-archive';
    view.setAttribute('aria-label', 'Archived chats');
    view.tabIndex = -1;
    view.innerHTML =
      '<header class="wab-ar-head"><h2 class="wab-ar-title">Archived</h2></header>' +
      '<div class="wab-ar-search"><label class="wab-ar-sbox">' +
      `<span class="wab-ar-sicon">${window.__wabIcon ? window.__wabIcon('search', 20) : ICON.search}</span>` +
      '<input type="search" placeholder="Search archived chats" aria-label="Search archived chats" spellcheck="false" autocomplete="off">' +
      `<button type="button" class="wab-ar-sclear" aria-label="Clear search" hidden>${ICON.clear}</button>` +
      '</label></div>' +
      '<div class="wab-ar-list" role="listbox" aria-label="Archived chats"></div>' +
      '<p class="wab-ar-empty" hidden></p>' +
      '<div class="wab-ar-menu" role="menu" hidden></div>';
    listEl = view.querySelector('.wab-ar-list');
    searchEl = view.querySelector('input');
    emptyEl = view.querySelector('.wab-ar-empty');
    const clearBtn = view.querySelector('.wab-ar-sclear');
    searchEl.addEventListener('input', () => {
      query = searchEl.value;
      clearBtn.hidden = !query;
      shown = 60;
      listEl.scrollTop = 0;
      renderList();
    });
    clearBtn.addEventListener('click', () => {
      searchEl.value = '';
      query = '';
      clearBtn.hidden = true;
      renderList();
      searchEl.focus();
    });
    view.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (query) {
          searchEl.value = '';
          query = '';
          clearBtn.hidden = true;
          renderList();
        } else closeArchive(true);
      } else if (e.key === 'ArrowDown' && e.target === searchEl) {
        const first = listEl.querySelector('.wab-ar-row');
        if (first) (e.preventDefault(), first.focus());
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.classList.contains('wab-ar-row')) {
        e.preventDefault();
        const next = e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling;
        if (next && next.classList.contains('wab-ar-row')) next.focus();
        else if (e.key === 'ArrowUp') searchEl.focus();
      }
    });
    listEl.addEventListener('scroll', () => {
      if (listEl.scrollTop + listEl.clientHeight > listEl.scrollHeight - 300 && shown < lastTotal) {
        shown += 60;
        renderList();
      }
    });
    listEl.addEventListener('click', (e) => {
      const more = e.target.closest('.wab-ar-more');
      const row = e.target.closest('.wab-ar-row');
      if (more && row) {
        e.stopPropagation();
        return openRowMenu(row, more);
      }
      if (row) openChat(row.dataset.id);
    });
    listEl.addEventListener('contextmenu', (e) => {
      const row = e.target.closest('.wab-ar-row');
      if (!row) return;
      e.preventDefault();
      openRowMenu(row, null, e.clientX, e.clientY);
    });
    menuEl = view.querySelector('.wab-ar-menu');
    menuEl.addEventListener('click', onRowMenu);
    document.addEventListener('mousedown', (e) => {
      if (menuEl && !menuEl.hidden && !menuEl.contains(e.target) && !e.target.closest('.wab-ar-more')) closeRowMenu();
    });
    listEl.addEventListener('scroll', closeRowMenu);
    listEl.addEventListener('keydown', (e) => {
      const row = e.target.closest('.wab-ar-row');
      if (row && (e.key === 'Enter' || e.key === ' ')) (e.preventDefault(), openChat(row.dataset.id));
      else if (row && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) (e.preventDefault(), openRowMenu(row, row.querySelector('.wab-ar-more')));
    });
  }

  /* WhatsApp draws the selected look of a rail button on an element around or inside the
   * button (not always the <button> itself, sometimes a ::before). While our Archive view is
   * open we mark every element of the Chats item that paints a background of at least 30 px
   * (the selection pill; the small unread badge is left alone) with .wab-unsel, which
   * rail.css makes transparent. WhatsApp may re-render the rail, so this runs on every pass. */
  const unsel = new Set();
  function paints(e, pseudo) {
    const cs = getComputedStyle(e, pseudo);
    const bg = cs.backgroundColor;
    return (bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg)) || (cs.backgroundImage && cs.backgroundImage !== 'none');
  }
  function syncChatsLook() {
    const want = archiveOpen();
    const chats = want ? chatsBtn() : null;
    const found = new Set();
    if (chats) {
      const group = topGroup(navButtons());
      const item = group ? childOf(chats, group) : chats.parentElement;
      const cands = [chats, ...chats.querySelectorAll('*')];
      for (let e = chats.parentElement; e && item && e !== group; e = e.parentElement) cands.push(e);
      for (const e of cands) {
        if (e.closest && e.closest('svg') && e.tagName.toLowerCase() !== 'svg') continue;
        const r = e.getBoundingClientRect();
        if (r.width < 30 || r.height < 30) continue; // skip the unread badge
        if (unsel.has(e) || paints(e, null) || paints(e, '::before') || paints(e, '::after')) found.add(e);
      }
    }
    for (const e of unsel) if (!found.has(e)) e.classList.remove('wab-unsel');
    for (const e of found) e.classList.add('wab-unsel');
    unsel.clear();
    for (const e of found) unsel.add(e);
  }

  function openArchive() {
    const col = findColumn();
    if (!col || !Chat) return;
    if (!view) buildView();
    // close our F10 Tools panel if it is open (it lives in the same column)
    const tools = document.querySelector('#wab-panel:not([hidden])');
    if (tools) {
      const tb = document.querySelector(SEL.toolsBtn);
      if (tb) tb.click();
    }
    if (getComputedStyle(col).position === 'static') col.style.position = 'relative';
    if (view.parentElement !== col) col.appendChild(view);
    view.hidden = false;
    document.documentElement.classList.add('wab-arch-open'); // Chats rail button stops looking selected
    btns.archive && btns.archive.setAttribute('aria-pressed', 'true');
    items.archive && items.archive.classList.add('wab-on');
    shown = 60;
    renderList();
    syncChatsLook();
    view.focus({ preventScroll: true }); // like WhatsApp: the search box is not focused on open
  }
  function closeArchive(restoreFocus = false) {
    if (!view) return;
    view.hidden = true;
    document.documentElement.classList.remove('wab-arch-open');
    if (view.isConnected) view.remove();
    btns.archive && btns.archive.setAttribute('aria-pressed', 'false');
    items.archive && items.archive.classList.remove('wab-on');
    closeRowMenu();
    syncChatsLook();
    if (restoreFocus && btns.archive && btns.archive.isConnected) btns.archive.focus({ preventScroll: true });
  }
  // our Tools button (F10) opens its panel in the same column → close the Archive view
  document.addEventListener(
    'click',
    (e) => {
      if (archiveOpen() && e.target.closest && e.target.closest(SEL.toolsBtn)) closeArchive();
    },
    true
  );

  // ---------- row menu (Unarchive, read/unread, mute, delete) ----------
  let menuEl = null;
  let menuId = '';
  const icon = (k, n = 20) => (window.__wabIcon ? window.__wabIcon(k, n) : '');
  function waToast(text) {
    try {
      const T = wab.wa.get('WAWebToastManager').ToastManager;
      const React = wab.wa.get('react');
      const Toast = wab.wa.get('WAWebToast.react').Toast;
      T.open(React.createElement(Toast, { msg: text }));
    } catch {
      /* no toast */
    }
  }
  function openRowMenu(row, anchor, cx, cy) {
    const c = Chat && Chat.get(row.dataset.id);
    if (!c || !menuEl) return;
    menuId = row.dataset.id;
    const unread = c.unreadCount !== 0;
    const items = [
      ['unarchive', 'archive', 'Unarchive chat'],
      ['mute', 'mute', isMuted(c) ? 'Unmute notifications' : 'Mute notifications'],
      ['read', 'chat', unread ? 'Mark as read' : 'Mark as unread'],
      ['sep'],
      ['delete', 'delete', isGroup(c) ? 'Exit or delete group' : 'Delete chat'],
      ['sep'],
      ['native', 'openNew', "Open WhatsApp's Archived view"],
    ];
    menuEl.innerHTML = items
      .map((it) => (it[0] === 'sep' ? '<hr>' : `<button type="button" role="menuitem" data-act="${it[0]}">${it[1] === 'mute' ? ICON.muted : icon(it[1])}<span>${it[2]}</span></button>`))
      .join('');
    menuEl.hidden = false;
    const v = view.getBoundingClientRect();
    const a = anchor ? anchor.getBoundingClientRect() : { left: cx, right: cx, bottom: cy, top: cy };
    const mw = menuEl.offsetWidth;
    const mh = menuEl.offsetHeight;
    let left = (anchor ? a.right - mw : a.left) - v.left;
    let top = a.bottom - v.top + 2;
    if (top + mh > v.height - 8) top = Math.max(8, a.top - v.top - mh - 2);
    menuEl.style.left = Math.max(8, Math.min(left, v.width - mw - 8)) + 'px';
    menuEl.style.top = top + 'px';
    const first = menuEl.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }
  function closeRowMenu() {
    if (menuEl && !menuEl.hidden) {
      menuEl.hidden = true;
      menuId = '';
    }
  }
  /** Open WhatsApp's own Archived list (every native option is there). */
  function openNativeArchived() {
    const row = document.querySelector(SEL.archivedRow);
    closeArchive();
    if (!row) return waToast('No archived chats');
    document.documentElement.classList.remove('wab-arch-on'); // let WhatsApp's row be clickable for a moment
    row.click();
    setTimeout(() => renderArchCount(), 300);
  }
  function onRowMenu(e) {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const c = Chat && Chat.get(menuId);
    const act = b.dataset.act;
    closeRowMenu();
    if (!c) return;
    // WhatsApp's own commands (WAWebCmd.Cmd), as its chat-list menu and keyboard shortcuts use them
    try {
      if (act === 'unarchive') {
        Cmd.archiveChat(c, false);
        waToast('Chat unarchived');
      } else if (act === 'read') Cmd.markChatUnread(c, c.unreadCount === 0);
      else if (act === 'mute') Cmd.muteChat(c); // opens WhatsApp's own mute / unmute dialog
      else if (act === 'delete') Cmd.deleteOrExitChat(c); // WhatsApp's own confirm dialog
      else if (act === 'native') openNativeArchived();
      setTimeout(scheduleList, 300);
    } catch (err) {
      console.warn('[wab] archive menu action failed', act, err);
      if (act !== 'native') {
        waToast("Couldn't do that here — opening WhatsApp's Archived view");
        openNativeArchived();
      }
    }
  }

  function openChat(id) {
    const chat = Chat && Chat.get(id);
    if (!chat) return;
    try {
      if (Cmd && typeof Cmd.openChatBottom === 'function') Cmd.openChatBottom({ chat });
    } catch (err) {
      console.warn('[wab] open chat failed', err);
    }
    setTimeout(renderList, 300);
  }

  // ---- row data ----
  const norm = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  function nameOf(c) {
    try {
      return c.formattedTitle || c.name || (c.contact && (c.contact.name || c.contact.pushname)) || '+' + c.id.user;
    } catch {
      return '';
    }
  }
  const MEDIA = {
    image: '📷 Photo',
    video: '🎥 Video',
    ptt: '🎤 Voice message',
    audio: '🎵 Audio',
    document: '📄 Document',
    sticker: 'Sticker',
    location: '📍 Location',
    vcard: '👤 Contact',
    multi_vcard: '👤 Contacts',
    poll_creation: '📊 Poll',
    ptv: '🎥 Video message',
    revoked: '🚫 This message was deleted',
  };
  function previewOf(c) {
    let m = null;
    try {
      m = c.msgs && c.msgs.last && c.msgs.last();
    } catch {
      m = null;
    }
    if (!m) return { text: '', me: false };
    const type = m.type;
    let text = '';
    if (type === 'chat') text = m.body || '';
    else if (MEDIA[type]) text = MEDIA[type] + (m.caption ? ' ' + m.caption : '');
    else if (type === 'gp2' || type === 'notification_template' || type === 'e2e_notification') text = '';
    else text = m.body && typeof m.body === 'string' && m.body.length < 2000 ? m.body : '';
    text = text.replace(/\s+/g, ' ').trim();
    let author = '';
    try {
      if (c.isGroup && !m.id.fromMe && m.senderObj) author = m.senderObj.formattedShortName || m.senderObj.pushname || '';
    } catch {
      author = '';
    }
    return { text: text && author ? `${author}: ${text}` : text, me: !!(m.id && m.id.fromMe) };
  }
  function timeOf(t) {
    if (!t) return '';
    const d = new Date(t * 1000);
    const now = new Date();
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / 864e5);
    if (diff === 0) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (diff === 1) return 'Yesterday';
    if (diff < 7) return d.toLocaleDateString([], { weekday: 'long' });
    return d.toLocaleDateString();
  }
  // WhatsApp loads profile photos lazily; ask its store for the ones we show (4 at a time, once each)
  const picAsked = new Set();
  const picQueue = [];
  let picBusy = 0;
  function wantPic(c) {
    const id = c.id && c.id._serialized;
    if (!id || picAsked.has(id) || !PicThumb || typeof PicThumb.find !== 'function') return;
    picAsked.add(id);
    picQueue.push(c.id);
    pumpPics();
  }
  function pumpPics() {
    while (picBusy < 4 && picQueue.length) {
      const wid = picQueue.shift();
      picBusy++;
      Promise.resolve()
        .then(() => PicThumb.find(wid))
        .catch(() => null)
        .then(() => {
          picBusy--;
          scheduleList();
          pumpPics();
        });
    }
  }
  function picOf(c) {
    try {
      const p = PicThumb && PicThumb.get(c.id);
      return (p && (p.eurl || p.previewEurl)) || '';
    } catch {
      return '';
    }
  }
  const isGroup = (c) => !!(c && c.id && c.id.server === 'g.us');
  const isMuted = (c) => {
    try {
      const e = c.mute && c.mute.expiration;
      return e === -1 || (typeof e === 'number' && e * 1000 > Date.now());
    } catch {
      return false;
    }
  };

  let lastTotal = 0;
  function archived() {
    try {
      return Chat.getModelsArray()
        .filter((c) => c && c.archive)
        .sort((a, b) => (b.t || 0) - (a.t || 0));
    } catch {
      return [];
    }
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  }
  function renderList() {
    if (!archiveOpen()) return;
    const q = norm(query.trim());
    const all = archived();
    const rows = [];
    for (const c of all) {
      const name = nameOf(c);
      const prev = previewOf(c);
      if (q && !norm(name).includes(q) && !norm(prev.text).includes(q)) continue;
      rows.push({ c, name, prev });
    }
    lastTotal = rows.length;
    let active = '';
    try {
      const a = Chat.getActive && Chat.getActive();
      active = a ? a.id._serialized : '';
    } catch {
      active = '';
    }
    const badge = on('groupBadge');
    listEl.innerHTML = rows
      .slice(0, shown)
      .map(({ c, name, prev }) => {
        const id = c.id._serialized;
        const pic = picOf(c);
        if (!pic) wantPic(c);
        const unread = c.unreadCount || 0;
        const av = pic
          ? `<img src="${esc(pic)}" alt="" draggable="false" referrerpolicy="no-referrer">`
          : isGroup(c)
            ? ICON.group
            : ICON.person;
        const gb = badge && isGroup(c) && pic ? '<span class="wab-ar-gb" aria-hidden="true"></span>' : '';
        const count =
          unread > 0
            ? `<span class="wab-ar-unread" aria-label="${unread} unread">${unread > 999 ? '999+' : unread}</span>`
            : unread === -1
              ? '<span class="wab-ar-unread wab-ar-dot" aria-label="Marked unread"></span>'
              : '';
        return (
          `<div class="wab-ar-row${id === active ? ' wab-ar-active' : ''}${unread ? ' wab-ar-has-unread' : ''}" role="option" tabindex="0" data-id="${esc(id)}" aria-selected="${id === active}">` +
          `<div class="wab-ar-av">${av}${gb}</div>` +
          '<div class="wab-ar-main">' +
          `<div class="wab-ar-line"><span class="wab-ar-name" dir="auto">${esc(name)}</span><span class="wab-ar-time">${esc(timeOf(c.t))}</span></div>` +
          `<div class="wab-ar-line"><span class="wab-ar-prev" dir="auto">${esc(prev.text)}</span>` +
          `<span class="wab-ar-icons">${isMuted(c) ? ICON.muted : ''}${count}` +
          `<button type="button" class="wab-ar-more" tabindex="-1" aria-label="Chat options" title="Chat options">${icon('chevronDown', 20)}</button></span></div>` +
          '</div></div>'
        );
      })
      .join('');
    // a picture that fails to load falls back to the default glyph
    for (const img of listEl.querySelectorAll('.wab-ar-av img')) {
      img.addEventListener(
        'error',
        () => {
          const row = img.closest('.wab-ar-row');
          const c = row && Chat.get(row.dataset.id);
          img.outerHTML = isGroup(c) ? ICON.group : ICON.person;
        },
        { once: true }
      );
    }
    emptyEl.hidden = rows.length > 0;
    emptyEl.textContent = all.length ? `No chats match “${query.trim()}”` : 'No archived chats';
  }

  // ======================= loop =======================
  let scheduled = false;
  function run() {
    scheduled = false;
    try {
      renderRail();
    } catch (err) {
      console.warn('[wab] rail failed', err);
    }
    if (archiveOpen()) {
      if (!findColumn() || !on('railArchive')) closeArchive();
      else if (view.parentElement !== findColumn()) findColumn().appendChild(view);
    }
    try {
      syncChatsLook();
    } catch {
      /* cosmetic only */
    }
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(run);
  }
  let listTimer = 0;
  function scheduleList() {
    if (listTimer) return;
    listTimer = setTimeout(() => {
      listTimer = 0;
      renderArchCount();
      renderList();
    }, 250);
  }

  function start() {
    wab.onSettings && wab.onSettings(schedule);
    new MutationObserver((muts) => {
      if (muts.every((m) => view && view.contains(m.target))) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true });
    if (Chat && typeof Chat.on === 'function') {
      Chat.on('change:archive change:t change:unreadCount add remove', scheduleList);
    }
    schedule();
  }

  const init = () => {
    try {
      const coll = wab.wa && wab.wa.get('WAWebCollections');
      Chat = coll && coll.Chat && typeof coll.Chat.getModelsArray === 'function' ? coll.Chat : null;
      PicThumb = coll && coll.ProfilePicThumb;
      const cmd = wab.wa && wab.wa.get('WAWebCmd');
      Cmd = cmd && cmd.Cmd;
    } catch {
      Chat = null;
    }
    if (!Chat) report('railArchive', false, "Can't read WhatsApp's chat list");
    start();
  };
  if (wab.wa && wab.wa.ready) wab.wa.ready.then(init, init);
  else if (document.body) init();
  else document.addEventListener('DOMContentLoaded', init);

  wab.rail = { renderRail, openArchive, closeArchive }; // for tests / debugging
})();
