/* WhatsApp Web Tools — F1: resizable chat list column (TASK-001)
 *
 * Adds a drag handle on the right edge of WhatsApp Web's chat list column.
 * Drag to resize, double-click to reset. The width is saved in chrome.storage.
 */
(() => {
  'use strict';
  if (window.__wabResizerLoaded) return;
  window.__wabResizerLoaded = true;

  // ---- WhatsApp hooks (update here when WhatsApp changes its page) ----
  const WA = {
    app: '#app',
    side: '#side', // search box + chat list
  };

  // ---- settings ----
  const MIN_LIST = 260; // px, narrowest chat list
  const MIN_CONVO = 400; // px, narrowest conversation area
  const STORE_KEY = 'wabChatListWidth';
  const SIZED_PROPS = ['flex', 'width', 'max-width', 'min-width'];

  // ---- state ----
  let column = null; // the element we size (ancestor of #side)
  let savedWidth = null; // user's preferred width (px) or null = WhatsApp default
  let handle = null;
  let drag = null; // { startX, startW, moved }
  let scheduled = false;
  const ro = new ResizeObserver(() => positionHandle());

  // ---- storage (survives "Extension context invalidated") ----
  function storageAvailable() {
    try {
      return !!(chrome && chrome.runtime && chrome.runtime.id && chrome.storage);
    } catch {
      return false;
    }
  }
  function loadWidth() {
    if (!storageAvailable()) return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(STORE_KEY, (r) => resolve(typeof r[STORE_KEY] === 'number' ? r[STORE_KEY] : null));
      } catch {
        resolve(null);
      }
    });
  }
  function saveWidth(w) {
    if (!storageAvailable()) return;
    try {
      if (w == null) chrome.storage.local.remove(STORE_KEY);
      else chrome.storage.local.set({ [STORE_KEY]: w });
    } catch {
      /* keep working for this page */
    }
  }

  // ---- finding the column ----
  // Walk up from #side to the first ancestor that has a sibling sitting to its
  // right (the conversation area). That ancestor is the column to size.
  function findColumn() {
    const side = document.querySelector(WA.side);
    const app = document.querySelector(WA.app);
    if (!side) return null;
    for (let el = side; el && el !== app && el !== document.body; el = el.parentElement) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const right = rightNeighbour(el, r);
      if (right) return el;
    }
    return null;
  }

  function rightNeighbour(el, r = el.getBoundingClientRect()) {
    for (let sib = el.nextElementSibling; sib; sib = sib.nextElementSibling) {
      const s = sib.getBoundingClientRect();
      if (s.width < 100 || s.height < r.height * 0.5) continue;
      if (Math.abs(s.left - r.right) <= 2) return sib; // side by side
    }
    return null;
  }

  // ---- sizing ----
  function limits() {
    const r = column.getBoundingClientRect();
    const container = column.parentElement.getBoundingClientRect();
    const max = Math.max(MIN_LIST, Math.floor(container.right - r.left - MIN_CONVO));
    return { min: MIN_LIST, max };
  }
  const clamp = (w) => {
    const { min, max } = limits();
    return Math.floor(Math.min(max, Math.max(min, w)));
  };

  // WhatsApp keeps overlay layers next to the column (drawer slots, e.g. for
  // Settings) that repeat the two-column layout at the default width. Their
  // right half has a grey left border, which would show as a stray line in the
  // conversation (BUG-001). A "mirror" is a child of a sibling layer that starts
  // at the column's left edge and has a neighbour directly to its right.
  function findMirrors() {
    const cr = column.getBoundingClientRect();
    const mirrors = [];
    for (const layer of column.parentElement.children) {
      if (layer === column) continue;
      for (const c of layer.children) {
        const r = c.getBoundingClientRect();
        if (r.height < cr.height * 0.5 || Math.abs(r.left - cr.left) > 2) continue;
        const next = c.nextElementSibling;
        if (!next) continue;
        const n = next.getBoundingClientRect();
        if (n.width > 100 && Math.abs(n.left - r.right) <= 2) mirrors.push(c);
      }
    }
    return mirrors;
  }

  const sized = new Set(); // every element we've put inline widths on

  function setWidth(el, px) {
    el.style.setProperty('flex', `0 0 ${px}`, 'important');
    el.style.setProperty('width', px, 'important');
    el.style.setProperty('max-width', px, 'important');
    el.style.setProperty('min-width', px, 'important');
    sized.add(el);
  }

  function unsetWidth(el) {
    SIZED_PROPS.forEach((p) => el.style.removeProperty(p));
    sized.delete(el);
  }

  function applyWidth(w) {
    if (!column) return;
    const px = w + 'px';
    setWidth(column, px);
    for (const m of findMirrors()) setWidth(m, px);
    for (const el of [...sized]) if (!el.isConnected) sized.delete(el);
    positionHandle();
  }

  function clearWidth() {
    for (const el of [...sized]) unsetWidth(el);
    positionHandle();
  }

  function applySaved() {
    if (!column) return;
    if (savedWidth == null) return;
    const px = clamp(savedWidth) + 'px';
    const targets = [column, ...findMirrors()];
    if (targets.some((t) => t.style.getPropertyValue('width') !== px)) applyWidth(parseInt(px, 10));
  }

  // ---- handle ----
  function createHandle() {
    handle = document.createElement('div');
    handle.id = 'wab-resize-handle';
    handle.title = 'Drag to resize the chat list · double-click to reset';
    handle.addEventListener('pointerdown', onDown);
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
    handle.addEventListener('dblclick', onReset);
    document.body.appendChild(handle);
  }

  function positionHandle() {
    if (!handle) return;
    const ok = column && column.isConnected && rightNeighbour(column);
    if (!ok) {
      handle.style.display = 'none';
      return;
    }
    const r = column.getBoundingClientRect();
    handle.style.display = 'block';
    handle.style.left = r.right - 4 + 'px';
    handle.style.top = r.top + 'px';
    handle.style.height = r.height + 'px';
  }

  // ---- dragging ----
  function onDown(e) {
    if (e.button !== 0 || !column) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    drag = { startX: e.clientX, startW: column.getBoundingClientRect().width, moved: false };
    document.documentElement.classList.add('wab-resizing');
  }

  function onMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) < 2) return; // ignore clicks
    drag.moved = true;
    applyWidth(clamp(drag.startW + dx));
  }

  function onUp(e) {
    if (!drag) return;
    try {
      handle.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    document.documentElement.classList.remove('wab-resizing');
    if (drag.moved) {
      savedWidth = Math.round(column.getBoundingClientRect().width);
      saveWidth(savedWidth);
    }
    drag = null;
  }

  function onReset() {
    savedWidth = null;
    saveWidth(null);
    clearWidth();
  }

  // ---- keep in sync with WhatsApp re-renders ----
  function sync() {
    scheduled = false;
    if (!column || !column.isConnected || !column.contains(document.querySelector(WA.side))) {
      if (column) ro.unobserve(column);
      column = findColumn();
      if (column) ro.observe(column);
    }
    if (!column) {
      if (handle) handle.style.display = 'none';
      return;
    }
    if (!handle || !handle.isConnected) createHandle();
    // Single-column layout (narrow window): chat list and conversation are not
    // side by side, so don't force a width.
    if (!rightNeighbour(column)) {
      if (column.style.getPropertyValue('width')) clearWidth();
      positionHandle();
      return;
    }
    if (!drag) applySaved();
    positionHandle();
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(sync);
  }

  async function init() {
    savedWidth = await loadWidth();
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    sync(); // run once now; rAF may be paused if the tab is in the background
  }

  init();
})();
