/* WhatsApp Web Tools — F30 Stats: rail button + wide view (MAIN world). TASK-027.
 *
 * Rail: our own "Stats" button right after our Tools button (#wab-nav-item, placed by
 * settings.js at the top of the rail's bottom group); floats under it when Tools floats.
 * View: #wab-stats, our own layer in WhatsApp's main row, over the chat list and the
 * conversation (like Calls / Status, which use [data-testid="drawer-fullscreen"] in the same
 * row: absolute, z-index 300, left = rail width; live 2026-11-21). WhatsApp's nodes are never
 * moved; WhatsApp keeps running underneath.
 * Data: page/stats-data.js (wab.stats). Charts: page/stats-charts.js (wab.statsCharts).
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.statsUiLoaded) return;
  wab.statsUiLoaded = true;

  // ---- WhatsApp hooks (update here when WhatsApp changes its page) ----
  const SEL = {
    navBtn: 'button[data-navbar-item]',
    side: '#side',
    fullscreen: '[data-testid="drawer-fullscreen"]', // Calls / Status layer; its parent is the main row
    toolsItem: '#wab-nav-item', // our F10 Tools button wrapper (settings.js)
    toolsBtn: '#wab-nav-btn',
  };
  const RANGE_KEY = 'wabStatsRange'; // localStorage, per viewer: last chosen filter
  const DOT_KEY = 'wabStatsDot'; // localStorage: a scan finished while the view was closed
  const on = (key) => !(wab.settings && wab.settings[key] === false);
  const post = (msg) => window.postMessage({ source: 'wab', dir: 'to-ext', ...msg }, location.origin);
  const C = () => wab.statsCharts;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const fmt = (n) => (n == null || !Number.isFinite(Number(n)) ? '—' : Math.round(Number(n)).toLocaleString());
  const NA = 'Not available on this WhatsApp version';

  const ICON = {
    stats:
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><title>Statistics</title>' +
      '<path d="M4 20h16"/><path d="M7 16v-5"/><path d="M12 16V6"/><path d="M17 16v-8"/></svg>',
    close:
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M19 6.4L17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg>',
    refresh:
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/></svg>',
    scan:
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/></svg>',
    person:
      '<svg viewBox="0 0 48 48" width="28" height="28" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="var(--wab-st-av-bg)"/><circle cx="24" cy="19" r="8" fill="var(--wab-st-av-fg)"/><path d="M8.5 40c2.8-6.6 8.8-10 15.5-10s12.7 3.4 15.5 10A23.9 23.9 0 0 1 24 48a23.9 23.9 0 0 1-15.5-8z" fill="var(--wab-st-av-fg)"/></svg>',
    group:
      '<svg viewBox="0 0 48 48" width="28" height="28" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="var(--wab-st-av-bg)"/><circle cx="19" cy="19" r="6" fill="var(--wab-st-av-fg)"/><circle cx="31" cy="20" r="5" fill="var(--wab-st-av-fg)"/><path d="M8 36c1.5-6 6-9 11-9s9.5 3 11 9z" fill="var(--wab-st-av-fg)"/><path d="M28.5 27.5c5 0 9.5 2.6 11 8.5h-7.5c-.6-3.2-1.8-6-3.5-8.5z" fill="var(--wab-st-av-fg)"/></svg>',
  };

  const SECTIONS = [
    ['overview', 'Overview'],
    ['chats', 'Chats'],
    ['contacts', 'Contacts'],
    ['groups', 'Groups'],
    ['messages', 'Messages'],
    ['activity', 'Activity'],
    ['extension', 'Extension'],
  ];
  const PRESETS = [
    ['7', '7 days'],
    ['30', '30 days'],
    ['90', '90 days'],
    ['365', '1 year'],
    ['all', 'All time'],
    ['custom', 'Custom…'],
  ];

  // ======================= range =======================
  let range = { preset: '30', from: '', to: '' };
  try {
    const r = JSON.parse(localStorage.getItem(RANGE_KEY) || 'null');
    if (r && PRESETS.some((p) => p[0] === r.preset)) range = { preset: r.preset, from: String(r.from || ''), to: String(r.to || '') };
  } catch {
    /* default */
  }
  function saveRange() {
    try {
      localStorage.setItem(RANGE_KEY, JSON.stringify(range));
    } catch {
      /* blocked */
    }
  }
  const parseDay = (v, end) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    if (!m) return 0;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (end) d.setHours(23, 59, 59, 999);
    return d.getTime();
  };
  /** { from, to } in ms for the current filter (0 / Infinity = open). */
  function rangeMs() {
    if (range.preset === 'all') return { from: 0, to: Infinity };
    if (range.preset === 'custom') {
      const from = parseDay(range.from, false);
      const to = parseDay(range.to, true) || Infinity;
      return to < from ? { from: to === Infinity ? 0 : parseDay(range.to, false), to: parseDay(range.from, true) } : { from, to };
    }
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (Number(range.preset) - 1));
    return { from: d.getTime(), to: Infinity };
  }
  const longDay = (ms) => (ms ? new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const dayLabel = (k) => {
    if (!k) return '';
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // ======================= rail button =======================
  let item = null;
  let btn = null;
  function buildItem() {
    item = document.createElement('div');
    item.className = 'wab-rail-item';
    item.id = 'wab-rail-stats';
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'wab-stats-btn';
    btn.className = 'wab-rail-btn';
    btn.setAttribute('data-wab-rail', 'stats');
    btn.setAttribute('aria-label', 'Statistics');
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-controls', 'wab-stats');
    btn.title = 'Statistics';
    btn.innerHTML = ICON.stats + '<span class="wab-st-ring" aria-hidden="true"></span><span class="wab-st-dot" aria-hidden="true" hidden></span>';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      isOpen() ? close(true) : openFromRail();
    });
    item.appendChild(btn);
  }
  function placeItem() {
    const want = on('statsRail') && !!document.querySelector(SEL.side) && wab.stats && wab.stats.available();
    const tools = document.querySelector(SEL.toolsItem);
    if (!want || !tools) {
      if (item && item.isConnected) item.remove();
      if (!want && isOpen()) close();
      return;
    }
    if (!item) buildItem();
    const floating = tools.classList.contains('wab-floating') || tools.parentElement === document.body;
    item.classList.toggle('wab-st-floating', floating);
    if (floating) {
      if (item.parentElement !== document.body) document.body.appendChild(item);
      const r = tools.getBoundingClientRect();
      const top = Math.round(r.bottom + 4) + 'px';
      const left = Math.round(r.left + (r.width - 40) / 2) + 'px';
      if (item.style.top !== top) item.style.top = top;
      if (item.style.left !== left) item.style.left = left;
    } else {
      if (item.style.top) item.style.top = item.style.left = '';
      if (tools.nextElementSibling !== item) tools.after(item);
    }
    renderBadge();
  }
  let dot = false;
  try {
    dot = localStorage.getItem(DOT_KEY) === '1';
  } catch {
    /* none */
  }
  function setDot(v) {
    dot = v;
    try {
      v ? localStorage.setItem(DOT_KEY, '1') : localStorage.removeItem(DOT_KEY);
    } catch {
      /* blocked */
    }
    renderBadge();
  }
  function renderBadge() {
    if (!btn) return;
    const st = wab.stats ? wab.stats.scan.state() : null;
    const scanning = !!(st && st.running);
    const p = scanning && st.total ? Math.floor((st.done / st.total) * 100) : 0;
    btn.classList.toggle('wab-st-scanning', scanning);
    const pv = String(p);
    if (btn.style.getPropertyValue('--wab-st-p') !== pv) btn.style.setProperty('--wab-st-p', pv);
    const d = btn.querySelector('.wab-st-dot');
    if (d && d.hidden !== !(dot && !scanning)) d.hidden = !(dot && !scanning);
    const label = scanning ? `Statistics — scanning ${p} %` : dot ? 'Statistics — scan finished' : 'Statistics';
    if (btn.getAttribute('aria-label') !== label) {
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
    btn.setAttribute('aria-pressed', String(isOpen()));
    item && item.classList.toggle('wab-on', isOpen());
  }

  // ======================= view =======================
  let view = null;
  let bodyEl = null;
  let tipEl = null;
  let busyEl = null;
  let data = null; // last summary
  let computing = 0;
  const isOpen = () => !!(view && view.isConnected && !view.hidden);

  function buildView() {
    view = document.createElement('section');
    view.id = 'wab-stats';
    view.hidden = true;
    view.tabIndex = -1;
    view.setAttribute('role', 'region');
    view.setAttribute('aria-label', 'Statistics');
    view.innerHTML =
      '<header class="wab-st-head">' +
      '<div class="wab-st-titles"><h1 class="wab-st-title">Statistics</h1><div class="wab-st-sub" aria-live="polite"></div></div>' +
      '<div class="wab-st-tools">' +
      `<button type="button" class="wab-st-icon" data-act="refresh" aria-label="Refresh" title="Refresh">${ICON.refresh}</button>` +
      `<button type="button" class="wab-st-btn wab-st-primary" data-act="scan">${ICON.scan}<span>Full scan</span></button>` +
      `<button type="button" class="wab-st-icon" data-act="close" aria-label="Close Statistics" title="Close">${ICON.close}</button>` +
      '</div></header>' +
      '<div class="wab-st-filter" role="group" aria-label="Time range">' +
      PRESETS.map(([v, t]) => `<button type="button" class="wab-st-chip" data-range="${v}" aria-pressed="false">${t}</button>`).join('') +
      '<span class="wab-st-custom" hidden><label>From <input type="date" data-date="from"></label><label>To <input type="date" data-date="to"></label></span>' +
      '</div>' +
      '<div class="wab-st-scanbar" aria-live="polite"></div>' +
      '<div class="wab-st-busy" hidden><span></span></div>' +
      '<div class="wab-st-layout">' +
      '<nav class="wab-st-nav" aria-label="Sections">' +
      SECTIONS.map(([id, t]) => `<a href="#wab-st-${id}" data-sec="${id}">${t}</a>`).join('') +
      '</nav>' +
      '<div class="wab-st-body" tabindex="-1"></div>' +
      '</div>' +
      '<div class="wab-st-tip" role="tooltip" hidden></div>' +
      '<div class="wab-st-modal" hidden></div>';
    bodyEl = view.querySelector('.wab-st-body');
    tipEl = view.querySelector('.wab-st-tip');
    busyEl = view.querySelector('.wab-st-busy');

    view.addEventListener('click', onClick);
    view.addEventListener('change', onChange);
    view.addEventListener('keydown', onKey);
    // Mouse: found from the pointer's position, not from pointerover on the marks. On the live
    // page the chart marks never got pointer events (WhatsApp's CSS on svg), so hovers did
    // nothing there (TASK-028 C follow-up). Keyboard: focus, as before.
    view.addEventListener('pointermove', onMove);
    view.addEventListener('pointerleave', hideTip);
    view.addEventListener('focusin', onTip);
    view.addEventListener('focusout', hideTip);
    bodyEl.addEventListener('scroll', () => {
      hideTip();
      syncNav();
    });
    // typing in our view must not reach WhatsApp's global shortcuts
    for (const t of ['keydown', 'keypress', 'keyup']) view.addEventListener(t, (e) => e.key !== 'Escape' && e.stopPropagation());
  }

  function mountView() {
    const fs = document.querySelector(SEL.fullscreen);
    const row = fs && fs.parentElement;
    const nav = document.querySelector(SEL.navBtn);
    const rail = nav && (nav.closest('header') || null);
    if (row) {
      if (view.parentElement !== row) row.appendChild(view);
      view.classList.remove('wab-st-fixed');
      const left = rail ? Math.max(0, Math.round(rail.getBoundingClientRect().right - row.getBoundingClientRect().left)) : Math.round(fs.offsetLeft);
      const v = left + 'px';
      if (view.style.left !== v) view.style.left = v;
    } else {
      // fallback: a fixed layer right of the rail
      if (view.parentElement !== document.body) document.body.appendChild(view);
      view.classList.add('wab-st-fixed');
      const v = (rail ? Math.round(rail.getBoundingClientRect().right) : 64) + 'px';
      if (view.style.left !== v) view.style.left = v;
    }
  }

  const chatsBtn = () => [...document.querySelectorAll(SEL.navBtn)].find((b) => b.getAttribute('aria-label') === 'Chats') || null;
  const onChats = () => {
    const b = chatsBtn();
    return !b || b.getAttribute('aria-pressed') === 'true';
  };
  let switching = false;
  /** From Calls / Status / … go back to Chats first, so closing Stats shows the chat list. */
  function openFromRail() {
    if (onChats()) return open();
    switching = true;
    chatsBtn().click();
    const until = Date.now() + 3000;
    const wait = () => {
      if (onChats() || Date.now() > until) {
        switching = false;
        return requestAnimationFrame(open);
      }
      setTimeout(wait, 50);
    };
    wait();
  }

  function open() {
    if (!wab.stats || !wab.stats.available()) return;
    if (!view) buildView();
    // one thing at a time: our Archive view and right panel close (the F10 panel closes itself
    // on this button's click, settings.js)
    try {
      if (wab.rail && wab.rail.closeArchive) wab.rail.closeArchive();
    } catch {
      /* not loaded */
    }
    post({ type: 'rpanel', panel: null });
    view.hidden = false;
    mountView();
    if (dot) setDot(false);
    renderBadge();
    renderFilter();
    renderScanBar();
    view.focus({ preventScroll: true });
    refresh();
  }
  function close(restoreFocus = false) {
    if (!view || view.hidden) return;
    view.hidden = true;
    hideTip();
    closeModal();
    if (view.isConnected) view.remove();
    renderBadge();
    if (restoreFocus && btn && btn.isConnected) btn.focus({ preventScroll: true });
  }

  // other rail buttons (WhatsApp's or ours) close the view; capture phase, before they act
  window.addEventListener(
    'click',
    (e) => {
      if (!isOpen() || switching || !e.target || !e.target.closest) return;
      const t = e.target;
      if (t.closest(SEL.navBtn) || t.closest(SEL.toolsBtn) || (t.closest('[data-wab-rail]') && !t.closest('#wab-stats-btn'))) close();
    },
    true
  );
  // Meta AI / Editor panels open on the right; they're hidden under us, so close
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (d && d.source === 'wab' && d.dir === 'to-page' && d.type === 'rpanel-state' && d.panel && isOpen()) close();
  });
  document.addEventListener(
    'keydown',
    (e) => {
      if (!isOpen() || e.key !== 'Escape') return;
      const a = document.activeElement;
      if (a && a !== document.body && !view.contains(a) && a !== btn) return;
      if (modalOpen()) closeModal();
      else close(true);
      e.stopPropagation();
      e.preventDefault();
    },
    true
  );

  // ---------- events ----------
  function onClick(e) {
    const t = e.target;
    const act = t.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'close') return close(true);
      if (a === 'refresh') return refresh();
      if (a === 'scan') return askScan();
      if (a === 'pause') return wab.stats.scan.pause();
      if (a === 'resume') return wab.stats.scan.resume();
      if (a === 'cancel') return wab.stats.scan.cancel();
      if (a === 'continue') return startScan(wab.stats.scan.state().since);
      if (a === 'further') return askScan();
      if (a === 'modal-cancel') return closeModal();
      if (a === 'modal-ok') {
        closeModal();
        return startScan(rangeMs().from);
      }
    }
    const chip = t.closest('[data-range]');
    if (chip) {
      range.preset = chip.dataset.range;
      if (range.preset === 'custom' && !range.from) {
        const d = new Date();
        d.setDate(d.getDate() - 29);
        range.from = d.toISOString().slice(0, 10);
        range.to = new Date().toISOString().slice(0, 10);
      }
      saveRange();
      renderFilter();
      return refresh();
    }
    const sec = t.closest('[data-sec]');
    if (sec) {
      e.preventDefault();
      const el = bodyEl.querySelector('#wab-st-' + sec.dataset.sec);
      if (el) bodyEl.scrollTo({ top: el.offsetTop - 8, behavior: 'smooth' });
      return;
    }
    const sort = t.closest('[data-sort]');
    if (sort) return sortTable(sort);
    const row = t.closest('[data-chat]');
    if (row) return openChat(row.dataset.chat);
  }
  function onKey(e) {
    if (e.key === 'Escape' && tipEl && !tipEl.hidden) hideTip(); // tooltip first; Esc still closes Stats as before
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest && e.target.closest('tr[data-chat]');
    if (row) {
      e.preventDefault();
      openChat(row.dataset.chat);
    }
  }
  function onChange(e) {
    const inp = e.target.closest('[data-date]');
    if (!inp) return;
    range[inp.dataset.date] = inp.value;
    saveRange();
    refresh();
  }
  function openChat(id) {
    if (wab.stats.openChat(id)) close();
  }

  // ---------- tooltip ----------
  function onTip(e) {
    const t = e.target.closest && e.target.closest('[data-tip]');
    if (!t || !view.contains(t)) return;
    showTip(t);
  }

  // ---- mouse hover: hit-test by position (works even when the page blocks pointer events on svg) ----
  let tipFor = null; // element the tooltip is showing for
  let movePt = null;
  let moveRaf = 0;
  function onMove(e) {
    if (e.pointerType === 'touch') return;
    movePt = [e.clientX, e.clientY];
    if (moveRaf) return;
    moveRaf = requestAnimationFrame(() => {
      moveRaf = 0;
      const t = movePt && markAt(movePt[0], movePt[1]);
      if (t === tipFor) return;
      if (t) showTip(t);
      else hideTip();
    });
  }
  /** The [data-tip] element under the point: HTML items by hit-testing, chart marks by geometry. */
  function markAt(x, y) {
    const under = document.elementFromPoint(x, y);
    if (!under || !view.contains(under) || under.closest('.wab-st-modal:not([hidden])')) return null;
    for (const svg of view.querySelectorAll('.wab-st-body svg')) {
      const r = svg.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const hit = markInSvg(svg, x, y);
      if (hit) return hit;
    }
    const t = under.closest('[data-tip]');
    return t && view.contains(t) && !(t instanceof SVGElement) ? t : null;
  }
  function markInSvg(svg, x, y) {
    const marks = svg.querySelectorAll('[data-tip]');
    if (!marks.length) return null;
    let p;
    try {
      const m = svg.getScreenCTM();
      if (!m) return null;
      p = new DOMPoint(x, y).matrixTransform(m.inverse());
    } catch {
      return null;
    }
    const pt = svg.createSVGPoint();
    pt.x = p.x;
    pt.y = p.y;
    for (const el of marks) {
      try {
        // donut rings are stroked circles; everything else is filled
        if (el.tagName === 'circle' ? el.isPointInStroke(pt) : el.isPointInFill(pt)) return el;
      } catch {
        /* not a shape */
      }
    }
    return null;
  }

  function showTip(t) {
    tipFor = t;
    highlight(t);
    tipEl.textContent = t.getAttribute('data-tip');
    tipEl.hidden = false;
    const r = t.getBoundingClientRect();
    const v = view.getBoundingClientRect();
    const tw = tipEl.offsetWidth;
    const th = tipEl.offsetHeight;
    let x = r.left + r.width / 2 - v.left - tw / 2;
    let y = r.top - v.top - th - 6;
    if (y < 4) y = r.bottom - v.top + 6;
    x = Math.max(6, Math.min(x, v.width - tw - 6));
    tipEl.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  function hideTip() {
    tipFor = null;
    if (tipEl) tipEl.hidden = true;
    highlight(null);
  }
  /** TASK-028 C: dim the other marks of the chart so it's clear which value the tooltip shows. */
  let hot = null;
  function highlight(t) {
    if (hot) {
      hot.root.classList.remove('wab-st-dimmed');
      for (const n of hot.nodes) n.classList.remove('wab-st-hot');
      hot = null;
    }
    const slot = t && t.getAttribute('data-slot');
    const root = slot != null && (t.closest('.wab-st-donut') || t.closest('svg'));
    if (!root) return;
    const nodes = [...root.querySelectorAll(`[data-slot="${CSS.escape(slot)}"]`)];
    root.classList.add('wab-st-dimmed');
    for (const n of nodes) n.classList.add('wab-st-hot');
    hot = { root, nodes };
  }

  // ---------- filter + scan bar ----------
  function renderFilter() {
    if (!view) return;
    for (const b of view.querySelectorAll('[data-range]')) b.setAttribute('aria-pressed', String(b.dataset.range === range.preset));
    const cu = view.querySelector('.wab-st-custom');
    cu.hidden = range.preset !== 'custom';
    view.querySelector('[data-date="from"]').value = range.from;
    view.querySelector('[data-date="to"]').value = range.to;
  }
  function renderScanBar() {
    if (!view) return;
    const el = view.querySelector('.wab-st-scanbar');
    const st = wab.stats.scan.state();
    const scanBtn = view.querySelector('[data-act="scan"]');
    scanBtn.disabled = st.running || !wab.stats.canScan();
    if (!wab.stats.canScan()) scanBtn.title = 'Full scan is not available in this WhatsApp version';
    let html = '';
    if (st.running) {
      const p = st.total ? Math.floor((st.done / st.total) * 100) : 0;
      const what = st.waitingOnline
        ? 'Waiting for the connection…'
        : st.paused
          ? 'Paused'
          : `Scanning chat ${fmt(Math.min(st.done + 1, st.total))} of ${fmt(st.total)}${st.current ? ` · <span class="wab-st-name">“${esc(st.current)}”</span>` : ''}`;
      html =
        `<div class="wab-st-prog"><span style="width:${p}%"></span></div>` +
        `<div class="wab-st-line"><span>${what} · ${fmt(st.counted)} messages so far${st.since ? ` · back to ${esc(longDay(st.since))}` : ''}</span>` +
        `<span class="wab-st-actions">${st.paused ? '<button type="button" class="wab-st-link" data-act="resume">Resume</button>' : '<button type="button" class="wab-st-link" data-act="pause">Pause</button>'}` +
        '<button type="button" class="wab-st-link" data-act="cancel">Cancel</button></span></div>' +
        '<div class="wab-st-hint">You can close Stats and keep using WhatsApp. The scan keeps going.</div>';
    } else if (st.interrupted && st.total) {
      html = `<div class="wab-st-line"><span>Last scan was interrupted at ${fmt(st.done)} of ${fmt(st.total)}.</span><span class="wab-st-actions"><button type="button" class="wab-st-link" data-act="continue">Continue</button></span></div>`;
    } else if (st.finishedAt) {
      const cov = data && data.coverage;
      const r = rangeMs();
      const further = st.since && r.from < st.since;
      html =
        `<div class="wab-st-line"><span>${st.partial ? 'Partial scan' : 'Full scan'} · ${esc(new Date(st.finishedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))} · covers back to ${st.since ? esc(longDay(st.since)) : 'the start'}` +
        `${cov ? ` · ${fmt(cov.chatsScanned)} of ${fmt(cov.chatsTotal)} chats` : ''}${st.skipped ? ` · ${fmt(st.skipped)} skipped` : ''}${st.error ? ` · ${esc(st.error)}` : ''}</span>` +
        `<span class="wab-st-actions">${st.partial ? '<button type="button" class="wab-st-link" data-act="continue">Continue</button>' : ''}${further ? '<button type="button" class="wab-st-link" data-act="further">Scan further back</button>' : ''}</span></div>`;
    } else {
      html = '<div class="wab-st-line wab-st-notice"><span>Message stats use only the messages WhatsApp has loaded. Run a full scan for complete numbers.</span></div>';
    }
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  // ---------- full scan ----------
  const modalOpen = () => !!(view && !view.querySelector('.wab-st-modal').hidden);
  function askScan() {
    const m = view.querySelector('.wab-st-modal');
    const r = rangeMs();
    const n = data && data.coverage ? data.coverage.chatsTotal : 0;
    m.innerHTML =
      '<div class="wab-st-dialog" role="dialog" aria-modal="true" aria-labelledby="wab-st-dlg-t">' +
      '<h2 id="wab-st-dlg-t">Start a full scan?</h2>' +
      `<p>Full scan loads older messages in ${n ? `all ${fmt(n)} chats` : 'all chats'}, one chat at a time, back to <b>${r.from ? esc(longDay(r.from)) : 'the start of each chat'}</b>.</p>` +
      '<p>It can take a while and uses memory. WhatsApp stays usable, and you can close Stats while it runs. Nothing is sent and no chat is marked as read.</p>' +
      '<div class="wab-st-dlg-btns"><button type="button" class="wab-st-btn" data-act="modal-cancel">Cancel</button>' +
      '<button type="button" class="wab-st-btn wab-st-primary" data-act="modal-ok">Start</button></div></div>';
    m.hidden = false;
    const ok = m.querySelector('[data-act="modal-ok"]');
    ok && ok.focus();
  }
  function closeModal() {
    if (!view) return;
    const m = view.querySelector('.wab-st-modal');
    if (!m.hidden) {
      m.hidden = true;
      m.innerHTML = '';
      const b = view.querySelector('[data-act="scan"]');
      b && !b.disabled && b.focus({ preventScroll: true });
    }
  }
  function startScan(since) {
    if (wab.stats.scan.start(since)) {
      renderScanBar();
      renderBadge();
    }
  }
  let lastDone = 0;
  let lastScanRefresh = 0;
  function onScan(st) {
    renderBadge();
    if (isOpen()) renderScanBar();
    if (!st.running && st.finishedAt && lastDone !== st.finishedAt) {
      lastDone = st.finishedAt;
      if (isOpen()) refresh();
      else if (!st.partial) setDot(true);
      return;
    }
    // while open, numbers follow the scan every ~15 s
    if (st.running && isOpen() && Date.now() - lastScanRefresh > 15000) {
      lastScanRefresh = Date.now();
      refresh(true);
    }
  }

  // ======================= rendering =======================
  async function refresh(quiet = false) {
    if (!isOpen() || !wab.stats) return;
    const id = ++computing;
    if (!quiet) busyEl.hidden = false;
    let s = null;
    try {
      s = await wab.stats.summary(rangeMs());
    } catch (err) {
      console.warn('[wab] stats failed', err);
      if (id === computing) bodyEl.innerHTML = `<div class="wab-st-empty">${esc((err && err.message) || "Couldn't read WhatsApp's data")}</div>`;
    }
    if (id !== computing) return; // a newer refresh started
    busyEl.hidden = true;
    if (!s || !isOpen()) return;
    data = s;
    const keep = bodyEl.scrollTop;
    paint();
    bodyEl.scrollTop = keep;
    const sub = view.querySelector('.wab-st-sub');
    sub.textContent = `Based on ${fmt(s.msgs.all)} message${s.msgs.all === 1 ? '' : 's'} ${s.coverage.chatsScanned ? 'scanned and loaded' : 'loaded'} · updated ${new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    renderScanBar();
    syncNav();
  }

  /** Draws the last summary (also after a resize: wide charts are drawn at their real width). */
  function paint() {
    if (!data || !bodyEl) return;
    tables.clear();
    bodyEl.innerHTML = render(data);
    paintedW = bodyEl.clientWidth;
    loadPics();
  }
  let paintedW = 0;

  function syncNav() {
    if (!view) return;
    const top = bodyEl.scrollTop + 40;
    let cur = SECTIONS[0][0];
    for (const [id] of SECTIONS) {
      const el = bodyEl.querySelector('#wab-st-' + id);
      if (el && el.offsetTop <= top) cur = id;
    }
    for (const a of view.querySelectorAll('[data-sec]')) {
      const want = a.dataset.sec === cur;
      if (a.classList.contains('wab-on') !== want) a.classList.toggle('wab-on', want);
      a.toggleAttribute('aria-current', want);
    }
  }

  // Tiles show their exact value and what is counted in our tooltip on hover / focus (TASK-028 C).
  // opts.exact: the unrounded value as text; opts.range: counted over the time filter (shows its dates);
  // opts.now: counted right now. A null value = not available on this WhatsApp version.
  let tileRange = ''; // the time filter's dates, set by render()
  const tile = (label, value, opts = {}) => {
    const shown = value == null ? '—' : typeof value === 'string' ? value : fmt(value);
    const scope = opts.now ? 'right now' : opts.range && tileRange ? tileRange : '';
    const tip = value == null ? `${label} · ${NA}` : `${label} · ${opts.exact || shown}${scope ? ' · ' + scope : ''}`;
    return (
      `<div class="wab-st-tile${opts.big ? ' wab-st-big' : ''}" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip)}">` +
      `<div class="wab-st-tv" aria-hidden="true">${esc(shown)}</div>` +
      `<div class="wab-st-tl" aria-hidden="true">${esc(label)}${opts.now ? ' <span class="wab-st-now">Now</span>' : ''}</div>` +
      (opts.sub ? `<div class="wab-st-ts" aria-hidden="true">${esc(opts.sub)}</div>` : '') +
      '</div>'
    );
  };
  const card = (title, body, opts = {}) =>
    `<div class="wab-st-card${opts.wide ? ' wab-st-wide' : ''}"><h3>${esc(title)}${opts.now ? ' <span class="wab-st-now">Now</span>' : ''}</h3>${opts.note ? `<p class="wab-st-note">${esc(opts.note)}</p>` : ''}${body}</div>`;
  const section = (id, title, inner) =>
    `<section class="wab-st-sec" id="wab-st-${id}" aria-labelledby="wab-st-h-${id}"><h2 id="wab-st-h-${id}">${esc(title)}</h2>${inner}</section>`;
  const bytes = (n) => {
    if (!n) return '0 MB';
    if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
    if (n < 1024 ** 3) return (n / 1024 ** 2).toFixed(1) + ' MB';
    return (n / 1024 ** 3).toFixed(2) + ' GB';
  };
  const hourLabel = (h) => (h == null ? '—' : `${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00`);

  /** Messages per day, per week or per month, depending on the range length. */
  function perPeriod(s) {
    const days = s.dayList;
    if (!days.length) return { labels: [], sent: [], recv: [], unit: 'day' };
    const unit = days.length > 730 ? 'month' : days.length > 120 ? 'week' : 'day';
    const labels = [];
    const sent = [];
    const recv = [];
    let curKey = '';
    for (const k of days) {
      const [y, m, d] = k.split('-').map(Number);
      const date = new Date(y, m - 1, d);
      let key;
      let label;
      if (unit === 'day') {
        key = k;
        label = date.toLocaleDateString([], { day: 'numeric', month: 'short' });
      } else if (unit === 'week') {
        const mon = new Date(date);
        mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
        key = mon.toDateString();
        label = 'Week of ' + mon.toLocaleDateString([], { day: 'numeric', month: 'short' });
      } else {
        key = `${y}-${m}`;
        label = date.toLocaleDateString([], { month: 'short', year: 'numeric' });
      }
      if (key !== curKey) {
        curKey = key;
        labels.push(label);
        sent.push(0);
        recv.push(0);
      }
      const p = s.per[k];
      if (p) {
        sent[sent.length - 1] += p[0];
        recv[recv.length - 1] += p[1];
      }
    }
    return { labels, sent, recv, unit };
  }

  const tables = new Map(); // table id -> { cols, rows, sort, dir }
  function table(id, cols, rows, sortKey, empty = 'Nothing to show') {
    tables.set(id, { cols, rows, sort: sortKey, dir: -1, empty });
    return `<div class="wab-st-tablewrap" data-table="${id}">${tableHtml(id)}</div>`;
  }
  function tableHtml(id) {
    const t = tables.get(id);
    if (!t.rows.length) return `<div class="wab-st-empty">${esc(t.empty)}</div>`;
    const col = t.cols.find((c) => c.key === t.sort);
    const rows = [...t.rows].sort((a, b) => {
      const va = col && col.sortVal ? col.sortVal(a) : a[t.sort];
      const vb = col && col.sortVal ? col.sortVal(b) : b[t.sort];
      if (typeof va === 'string' || typeof vb === 'string') return String(va || '').localeCompare(String(vb || '')) * -t.dir;
      return ((Number(va) || 0) - (Number(vb) || 0)) * t.dir;
    });
    const head = t.cols
      .map((c) => {
        const sorted = c.key === t.sort;
        const aria = sorted ? (t.dir < 0 ? 'descending' : 'ascending') : 'none';
        return `<th scope="col" class="${c.num ? 'wab-st-num' : ''}" aria-sort="${aria}">${c.sortable === false ? esc(c.title) : `<button type="button" data-sort="${c.key}" data-tbl="${id}">${esc(c.title)}${sorted ? (t.dir < 0 ? ' ↓' : ' ↑') : ''}</button>`}</th>`;
      })
      .join('');
    const body = rows
      .map((r) => {
        const tds = t.cols.map((c) => `<td class="${c.num ? 'wab-st-num' : ''}">${c.html ? c.html(r) : esc(r[c.key])}</td>`).join('');
        return r.id ? `<tr data-chat="${esc(r.id)}" tabindex="0" aria-label="Open ${esc(r.label || r.name || '')}">${tds}</tr>` : `<tr>${tds}</tr>`;
      })
      .join('');
    return `<table class="wab-st-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }
  function sortTable(b) {
    const id = b.dataset.tbl;
    const t = tables.get(id);
    if (!t) return;
    if (t.sort === b.dataset.sort) t.dir = -t.dir;
    else {
      t.sort = b.dataset.sort;
      const col = t.cols.find((c) => c.key === t.sort);
      t.dir = col && !col.num ? 1 : -1;
    }
    const wrap = view.querySelector(`[data-table="${id}"]`);
    if (wrap) {
      wrap.innerHTML = tableHtml(id);
      loadPics();
      const nb = wrap.querySelector(`[data-sort="${t.sort}"]`);
      nb && nb.focus({ preventScroll: true });
    }
  }
  const nameCell = (r) =>
    `<span class="wab-st-who"><span class="wab-st-av" data-pic="${esc(r.id)}">${r.group ? ICON.group : ICON.person}</span><span class="wab-st-name" dir="auto">${esc(r.label || r.name)}</span></span>`;
  function loadPics() {
    for (const el of bodyEl.querySelectorAll('[data-pic]')) {
      const url = wab.stats.picOf(el.dataset.pic);
      el.removeAttribute('data-pic');
      if (!url) continue;
      const img = new Image();
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.draggable = false;
      img.onload = () => {
        el.innerHTML = '';
        el.appendChild(img);
      };
      img.src = url;
    }
  }

  function render(s) {
    const ch = C();
    const sn = s.snap;
    const m = s.msgs;
    const typeItems = Object.keys(m.types).map((k) => ({ label: m.typeLabels[k] || k, value: m.types[k] }));
    const pp = perPeriod(s);
    // real inner widths of the cards (grid: auto-fill, minmax(320px, 1fr), 12 px gap, 16 px padding)
    const gridW = Math.max(320, bodyEl.clientWidth - 36);
    const cols = Math.max(1, Math.floor((gridW + 12) / 332));
    const wideW = gridW - 32;
    const cardW = (gridW - (cols - 1) * 12) / cols - 32;
    const perDay = ch.columns({
      width: wideW,
      labels: pp.labels,
      series: [
        { name: 'Sent', values: pp.sent, cls: 'wab-st-sent' },
        { name: 'Received', values: pp.recv, cls: 'wab-st-recv' },
      ],
      title: `Messages per ${pp.unit}`,
      height: 200,
    });
    const hours = ch.columns({
      labels: Array.from({ length: 24 }, (_, h) => `${h}h`),
      series: [{ name: 'Messages', values: s.byHour, cls: 'wab-st-sent' }],
      title: 'Messages by hour',
      width: cardW,
      tickEvery: 3,
    });
    const weekdays = ch.columns({
      labels: ch.DAYS,
      series: [{ name: 'Messages', values: s.byWeekday, cls: 'wab-st-sent' }],
      title: 'Messages by weekday',
      width: cardW,
      tickEvery: 1,
    });
    const rangeText = s.range.fromK ? `${dayLabel(s.range.fromK)} – ${dayLabel(s.range.toK)}` : 'No messages yet';
    tileRange = s.range.fromK ? rangeText : '';
    const out = [];

    // ---- overview ----
    out.push(
      section(
        'overview',
        'Overview',
        '<div class="wab-st-tiles">' +
          tile('Chats', sn.chats.total, { now: true }) +
          tile('Unread chats', sn.chats.unreadChats, { now: true }) +
          tile('Saved contacts', sn.contacts ? sn.contacts.saved : null, { now: true }) +
          tile('Groups', sn.groups.inCount, { now: true }) +
          tile('Messages', m.all, { sub: rangeText, range: true }) +
          tile('Sent / received', `${fmt(m.s)} / ${fmt(m.r)}`, { range: true, exact: `sent ${fmt(m.s)}, received ${fmt(m.r)}` }) +
          '</div><div class="wab-st-grid">' +
          card(`Messages per ${pp.unit}`, perDay, { wide: true }) +
          card('Message types', ch.donut({ items: typeItems, title: 'Message types', unit: 'messages' })) +
          card('Busiest hours', hours) +
          '</div>'
      )
    );

    // ---- chats ----
    const k = sn.chats.kinds;
    out.push(
      section(
        'chats',
        'Chats',
        '<div class="wab-st-tiles">' +
          tile('All chats', sn.chats.total, { now: true }) +
          tile('One-to-one', k.direct) +
          tile('Groups', k.group) +
          tile('Channels', k.channel) +
          tile('Broadcast lists', k.broadcast) +
          tile('Archived', sn.chats.archived) +
          tile('Pinned', sn.chats.pinned) +
          tile('Muted', sn.chats.muted) +
          tile('Unread chats', sn.chats.unreadChats) +
          tile('Unread messages', sn.chats.unreadMsgs) +
          tile('With a label or list', sn.chats.labelled) +
          '</div><div class="wab-st-grid">' +
          card(
            'Chat types',
            ch.donut({
              items: [
                { label: 'One-to-one', value: k.direct },
                { label: 'Groups', value: k.group },
                { label: 'Channels', value: k.channel },
                { label: 'Broadcast lists', value: k.broadcast },
                { label: 'Other', value: k.other },
              ],
              unit: 'chats',
              title: 'Chat types',
            }),
            { now: true }
          ) +
          card(
            'Chat states',
            ch.bars({
              items: [
                { label: 'Unread', value: sn.chats.unreadChats },
                { label: 'Archived', value: sn.chats.archived, color: 1 },
                { label: 'Muted', value: sn.chats.muted, color: 2 },
                { label: 'Pinned', value: sn.chats.pinned, color: 3 },
              ],
              title: 'Chat states',
              unit: 'chats',
            }),
            { now: true }
          ) +
          card(
            'Chats by unread messages',
            table(
              'unread',
              [
                { key: 'label', title: 'Chat', html: nameCell },
                { key: 'value', title: 'Unread', num: true, html: (r) => fmt(r.value) },
              ],
              sn.chats.unreadTop,
              'value',
              'No unread messages'
            ),
            { wide: true, now: true }
          ) +
          '</div>'
      )
    );

    // ---- contacts ----
    const ct = sn.contacts;
    out.push(
      section(
        'contacts',
        'Contacts',
        ct
          ? '<div class="wab-st-tiles">' +
              tile('Saved contacts', ct.saved, { now: true }) +
              tile('Unsaved people you chat with', ct.unsavedChat) +
              tile('Business accounts', ct.biz) +
              tile('Blocked', ct.blocked) +
              tile('Numbers WhatsApp knows', ct.known) +
              '</div><div class="wab-st-grid">' +
              card(
                'Saved, unsaved and business',
                ch.bars({
                  items: [
                    { label: 'Saved', value: ct.saved },
                    { label: 'Not saved', value: Math.max(0, ct.known - ct.saved), color: 1 },
                    { label: 'Business', value: ct.biz, color: 2 },
                  ],
                  title: 'Contacts',
                  unit: 'people',
                }),
                { now: true }
              ) +
              card('Saved contacts by country code', ch.bars({ items: ct.codes, title: 'Country codes', unit: 'contacts' }), { now: true }) +
              '</div>'
          : `<div class="wab-st-empty">${NA}</div>`
      )
    );

    // ---- groups ----
    const g = sn.groups;
    const sizesB = [
      ['1–10', 1, 10],
      ['11–50', 11, 50],
      ['51–100', 51, 100],
      ['101–256', 101, 256],
      ['257–512', 257, 512],
      ['513–1024', 513, 1024],
      ['1025+', 1025, Infinity],
    ];
    const hist = sizesB.map(([, a, b]) => g.list.filter((x) => x.members >= a && x.members <= b).length);
    const largest = [...g.list].filter((x) => x.members).sort((a, b) => b.members - a.members).slice(0, 10);
    out.push(
      section(
        'groups',
        'Groups',
        '<div class="wab-st-tiles">' +
          tile('Groups you are in', g.inCount, { now: true }) +
          tile('You are admin', g.admin) +
          tile('Communities', g.communities) +
          tile('Admin-only messages', g.announce) +
          tile('Average members', g.avg == null ? null : Math.round(g.avg), { exact: g.avg == null ? '' : `${g.avg.toFixed(1)} members per group` }) +
          tile('Largest group', g.largest) +
          tile('Groups you left', g.left) +
          '</div><div class="wab-st-grid">' +
          card('Largest groups', ch.bars({ items: largest.map((x) => ({ id: x.id, label: x.name, value: x.members })), title: 'Largest groups', unit: 'members' }), { now: true }) +
          card('Group sizes', ch.columns({ labels: sizesB.map((x) => x[0]), series: [{ name: 'Groups', values: hist, cls: 'wab-st-sent' }], title: 'Group sizes', unit: 'groups', tickEvery: 1, width: cardW }), { now: true }) +
          card(
            'All groups',
            table(
              'groups',
              [
                { key: 'name', title: 'Group', html: (r) => nameCell({ ...r, group: true }) },
                { key: 'members', title: 'Members', num: true, html: (r) => fmt(r.members) },
                { key: 'admin', title: 'Admin', html: (r) => (r.admin ? 'Yes' : 'No'), sortVal: (r) => (r.admin ? 1 : 0) },
                { key: 'created', title: 'Created', html: (r) => (r.created ? esc(longDay(r.created)) : '—') },
              ],
              g.list,
              'members',
              'No groups'
            ),
            { wide: true, now: true }
          ) +
          '</div>'
      )
    );

    // ---- messages ----
    const counted = 'Counted: messages you sent and received in chats, groups and broadcast lists. Left out: status updates, group and security notices, reactions, poll votes and other system messages. Calls are counted separately.';
    out.push(
      section(
        'messages',
        'Messages',
        `<p class="wab-st-note">${esc(rangeText)}</p>` +
          '<div class="wab-st-tiles">' +
          tile('Messages', m.all, { range: true }) +
          tile('Sent', m.s, { range: true }) +
          tile('Received', m.r, { range: true }) +
          tile('Calls', m.c, { range: true }) +
          tile('Forwarded', m.f, { range: true }) +
          tile('Edited', m.e, { range: true }) +
          tile('Deleted', m.types.revoked || 0, { range: true }) +
          tile('View once', m.v, { range: true }) +
          tile('Media size', bytes(m.b), { range: true, exact: `${bytes(m.b)} (${fmt(m.b || 0)} bytes)` }) +
          '</div><div class="wab-st-grid">' +
          card(`Messages per ${pp.unit}`, perDay, { wide: true }) +
          card('By type', ch.bars({ items: typeItems.sort((a, b) => b.value - a.value), title: 'Message types', unit: 'messages' })) +
          card('Top 10 chats', ch.bars({ items: s.chatsTop10.map((x) => ({ id: x.id, label: x.label, value: x.value, sub: `${fmt(x.s)} sent, ${fmt(x.r)} received` })), title: 'Top chats', unit: 'messages' })) +
          card(
            'Top 20 chats',
            table(
              'top',
              [
                { key: 'label', title: 'Chat', html: nameCell },
                { key: 'value', title: 'Messages', num: true, html: (r) => fmt(r.value) },
                { key: 's', title: 'Sent', num: true, html: (r) => fmt(r.s) },
                { key: 'r', title: 'Received', num: true, html: (r) => fmt(r.r) },
                { key: 'last', title: 'Last message', html: (r) => esc(dayLabel(r.last)) },
                {
                  key: 'back',
                  title: 'Scanned to',
                  html: (r) => (r.back === 'start' ? 'Start' : r.back ? esc(longDay(r.back)) : '<span class="wab-st-dim">Not scanned</span>'),
                  sortVal: (r) => (r.back === 'start' ? 1 : r.back ? -r.back : -Infinity),
                },
              ],
              s.chatsTop,
              'value',
              'No messages in this range'
            ),
            { wide: true, note: counted }
          ) +
          '</div>'
      )
    );

    // ---- activity ----
    const bd = s.busiestDay;
    out.push(
      section(
        'activity',
        'Activity',
        '<div class="wab-st-tiles">' +
          tile('Busiest day', bd ? dayLabel(bd.day) : '—', { sub: bd ? `${fmt(bd.value)} messages` : '', range: true, exact: bd ? `${dayLabel(bd.day)}, ${fmt(bd.value)} messages` : '' }) +
          tile('Busiest hour', s.busiestHour == null ? '—' : hourLabel(s.busiestHour), { range: true }) +
          tile('Average per day', s.avgPerDay ? (s.avgPerDay < 10 ? s.avgPerDay.toFixed(1) : fmt(s.avgPerDay)) : '0', { range: true, exact: `${(s.avgPerDay || 0).toFixed(2)} messages per day` }) +
          tile('Longest streak', `${fmt(s.streak)} day${s.streak === 1 ? '' : 's'}`, { range: true, exact: `${fmt(s.streak)} day${s.streak === 1 ? '' : 's'} in a row with messages` }) +
          '</div><div class="wab-st-grid">' +
          card('When messages happen', ch.heatmap({ grid: s.heat, title: 'Messages by weekday and hour' }), { wide: true }) +
          card('By weekday', weekdays) +
          card('By hour', hours) +
          card('People you message most', ch.bars({ items: s.sentTo.map((x) => ({ label: x.label, value: x.value })), title: 'Sent to', unit: 'sent' }), { note: 'One-to-one chats' }) +
          card('People who message you most', ch.bars({ items: s.recvFrom.map((x) => ({ label: x.label, value: x.value, color: 1 })), title: 'Received from', unit: 'received' }), { note: 'One-to-one chats and groups' }) +
          '</div>'
      )
    );

    // ---- extension ----
    const x = s.ext;
    const weeks = Object.keys(x.weeks).sort();
    out.push(
      section(
        'extension',
        'Extension',
        '<div class="wab-st-tiles">' +
          tile('Deleted messages restored', x.deleted, { now: true }) +
          tile('Deleted media kept', x.deletedMedia) +
          tile('View-once kept', x.viewOnce) +
          tile('Read receipts held', x.held) +
          tile('Chats with held receipts', x.heldChats) +
          tile('Editor drafts', x.drafts) +
          tile('Saved LinkedIn posts', x.liSaved) +
          '</div>' +
          (weeks.length
            ? '<div class="wab-st-grid">' +
              card(
                'Kept per week',
                ch.columns({
                  labels: weeks.map((w) => 'Week of ' + dayLabel(w)),
                  series: [
                    { name: 'Deleted messages', values: weeks.map((w) => x.weeks[w][0]), cls: 'wab-st-sent' },
                    { name: 'View once', values: weeks.map((w) => x.weeks[w][1]), cls: 'wab-st-recv' },
                  ],
                  title: 'Kept per week',
                  unit: 'items',
                  width: wideW,
                }),
                { wide: true }
              ) +
              '</div>'
            : '') +
          '<p class="wab-st-note wab-st-private">Everything here is worked out on this computer. Nothing is sent anywhere.</p>'
      )
    );
    return out.join('');
  }

  // ======================= loop =======================
  let scheduled = false;
  function run() {
    scheduled = false;
    try {
      placeItem();
      if (isOpen()) {
        mountView();
        if (data && Math.abs(bodyEl.clientWidth - paintedW) > 40) {
          const keep = bodyEl.scrollTop;
          paint();
          bodyEl.scrollTop = keep;
        }
      }
    } catch (err) {
      console.warn('[wab] stats rail failed', err);
    }
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(run);
  }

  async function init() {
    if (!wab.stats) return;
    await wab.stats.ready;
    wab.stats.scan.onChange(onScan);
    if (wab.onSettings) wab.onSettings(schedule);
    new MutationObserver((muts) => {
      if (muts.every((mu) => (view && view.contains(mu.target)) || (item && item.contains(mu.target)))) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    // theme switch (body.dark) re-colours through CSS; nothing to do here
    schedule();
  }
  if (document.body) init();
  else document.addEventListener('DOMContentLoaded', init);

  wab.statsUi = { open, close, refresh, isOpen }; // for tests / debugging
})();
