/* WhatsApp Web Tools — F26 right-side panel host (isolated world). TASK-026.
 *
 * One panel on the right of the conversation area, like WhatsApp's Contact info drawer.
 * Live (2026-11-20): WhatsApp's right drawer is `[data-testid="drawer-right"]`, a flex child
 * of the main layout row (`flex: 0 0 30%`, z-index 300 while open; 0 px wide when closed);
 * the conversation area (`flex: 1`) shrinks next to it. We add our own sibling right after it,
 * so #main shrinks the same way and nothing covers it. Only one right panel at a time:
 * opening ours closes WhatsApp's drawer (its "Close" button), and WhatsApp's drawer opening
 * closes ours. Opening one of our panels closes the other.
 *
 * Contract
 *   any script → { source:'wab', dir:'to-ext', type:'rpanel', panel:'meta-ai'|'editor'|null, toggle? }
 *   we → page  { source:'wab', dir:'to-page', type:'rpanel-state', panel }
 *   isolated scripts: window.__wabRpanel = { open(panel), close(), current(), body(panel),
 *                     actions(panel), onChange(cb) }
 * Panel bodies: `#wab-rpanel .wab-rp-body[data-panel="…"]` (kept while hidden, so a panel keeps
 * its state); header buttons of a panel go in `.wab-rp-actions[data-panel="…"]`.
 */
(() => {
  'use strict';
  if (window.__wabRpanel) return;

  const WA = {
    drawerRight: '[data-testid="drawer-right"]',
    // Calls, Status, Channels, Communities, You open here, over the whole row (absolute, z-index 300)
    drawerFull: '[data-testid="drawer-fullscreen"]',
    side: '#side',
    main: '#main',
  };
  // WhatsApp's chat wallpaper (live 2026-11-20): a layer with a repeating SVG mask over a tint
  const WALL = '[data-testid^="conversation-background"]';
  const WALL_KEY = 'wabWallpaper';
  let wallSig = '';
  function applyWall(w) {
    if (!w || !w.mask || w.mask === 'none') return;
    const root = document.documentElement.style;
    root.setProperty('--wab-wall-mask', w.mask);
    root.setProperty('--wab-wall-size', w.size || '540px 960px');
    root.setProperty('--wab-wall-color', w.color || 'transparent');
    root.setProperty('--wab-wall-op', w.op || '1');
  }
  /** Copy WhatsApp's wallpaper look (mask image, size, tint, opacity) into CSS variables. */
  function readWall() {
    const el = document.querySelector(WALL);
    if (!el) return;
    const cs = getComputedStyle(el);
    const w = { mask: cs.maskImage || cs.webkitMaskImage, size: cs.maskSize || cs.webkitMaskSize, color: cs.backgroundColor, op: cs.opacity };
    const sig = JSON.stringify(w);
    if (sig === wallSig) return;
    wallSig = sig;
    applyWall(w);
    try {
      localStorage.setItem(WALL_KEY, sig);
    } catch {
      /* private mode */
    }
  }
  try {
    applyWall(JSON.parse(localStorage.getItem(WALL_KEY) || 'null'));
  } catch {
    /* none saved yet */
  }

  const PANELS = {
    'meta-ai': { title: 'Meta AI' },
    editor: { title: 'Editor' },
  };
  const ICON_CLOSE =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M19 6.4L17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z"/></svg>';

  let host = null;
  let inner = null; // keeps the panel's final width while the host's width animates
  let titleEl = null;
  let subEl = null;
  const subtitles = {}; // panel → subtitle text (e.g. the Editor's draft name)
  let current = null;
  const listeners = new Set();

  function build() {
    host = document.createElement('section');
    host.id = 'wab-rpanel';
    host.hidden = true;
    host.tabIndex = -1;
    host.innerHTML =
      '<div class="wab-rp-inner">' +
      '<header class="wab-rp-head">' +
      `<button type="button" class="wab-rp-close" aria-label="Close">${ICON_CLOSE}</button>` +
      '<div class="wab-rp-titles"><h2 class="wab-rp-title"></h2><span class="wab-rp-sub"></span></div>' +
      Object.keys(PANELS).map((p) => `<div class="wab-rp-actions" data-panel="${p}" hidden></div>`).join('') +
      '</header>' +
      Object.keys(PANELS).map((p) => `<div class="wab-rp-body" data-panel="${p}" hidden></div>`).join('') +
      '</div>';
    inner = host.querySelector('.wab-rp-inner');
    titleEl = host.querySelector('.wab-rp-title');
    subEl = host.querySelector('.wab-rp-sub');
    host.querySelector('.wab-rp-close').addEventListener('click', () => close(true));
    host.addEventListener('keydown', (e) => {
      // typing in our panel must not reach WhatsApp's own keyboard shortcuts
      e.stopPropagation();
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      close(true);
    });
    for (const t of ['keyup', 'keypress']) host.addEventListener(t, (e) => e.stopPropagation());
  }

  /** Close WhatsApp's own right drawer (Contact info, search, starred…) if it is open. */
  function closeWaDrawer() {
    const d = document.querySelector(WA.drawerRight);
    if (!d || d.getBoundingClientRect().width < 10) return;
    const btn = [...d.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === 'Close' || (b.querySelector('svg title') || {}).textContent === 'ic-close'
    );
    if (btn) btn.click();
  }
  const waDrawerOpen = () => {
    const d = document.querySelector(WA.drawerRight);
    return !!(d && d.getBoundingClientRect().width >= 10);
  };

  function mount() {
    if (!host || host.hidden) return;
    const d = document.querySelector(WA.drawerRight);
    if (d && d.parentElement) {
      host.classList.remove('wab-rp-float');
      if (host.parentElement !== d.parentElement || host.previousElementSibling !== d) d.after(host);
      // keep WhatsApp's full-screen views (Calls, Status…) left of our panel instead of under it.
      // Measured only while the panel stands still: never inside the open / close animation.
      if (sliding()) return;
      const w = Math.round(host.getBoundingClientRect().width);
      const root = document.documentElement;
      if (root.style.getPropertyValue('--wab-rp-w') !== w + 'px') root.style.setProperty('--wab-rp-w', w + 'px');
      root.classList.add('wab-rp-open');
    } else {
      host.classList.add('wab-rp-float');
      if (host.parentElement !== document.body) document.body.appendChild(host);
    }
  }

  // ---- open / close animation (TASK-028 B) ----
  // Like WhatsApp's Contact info drawer, the panel's WIDTH animates, so the conversation narrows
  // and widens together with it in every frame (it used to jump by 30 % while only the panel
  // slid in). The inner wrapper keeps the final width, anchored right, so the panel's content
  // never reflows mid-animation. No fade. Heavy content work happens before the animation starts.
  const ANIM_IN = { duration: 300, easing: 'cubic-bezier(0.1, 0.82, 0.25, 1)' };
  const ANIM_OUT = { duration: 240, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' };
  let anim = null; // running Animation
  let startTimer = 0; // pending start of an open animation (waits for the content to render)
  const sliding = () => !!anim || host.classList.contains('wab-rp-pre');
  const canAnimate = () =>
    host.isConnected &&
    !host.classList.contains('wab-rp-float') &&
    typeof host.animate === 'function' &&
    document.visibilityState === 'visible' &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** The width the panel settles at: its CSS rule (30 % of the row, 340–560 px). */
  function finalWidth() {
    const row = host.parentElement;
    const w = row ? row.getBoundingClientRect().width * 0.3 : 420;
    return Math.round(Math.min(560, Math.max(340, w)));
  }
  function stopAnim() {
    if (startTimer) cancelAnimationFrame(startTimer);
    startTimer = 0;
    if (anim) {
      const a = anim;
      anim = null;
      a.cancel();
    }
  }
  /** Back to the plain CSS layout (30 % column). */
  function settle() {
    stopAnim();
    host.classList.remove('wab-rp-pre', 'wab-rp-anim');
    inner.style.width = '';
  }
  /** Animate the host's width from where it is now to open (final width) or closed (0). */
  function slide(opening) {
    const from = host.classList.contains('wab-rp-pre') ? 0 : host.getBoundingClientRect().width; // one read, before any frame
    const target = opening ? finalWidth() : 0;
    const innerW = opening ? target : Math.max(from, inner.getBoundingClientRect().width);
    stopAnim();
    inner.style.width = innerW + 'px';
    host.classList.add('wab-rp-anim');
    host.classList.remove('wab-rp-pre');
    const a = host.animate([{ flexBasis: from + 'px' }, { flexBasis: target + 'px' }], { ...(opening ? ANIM_IN : ANIM_OUT), fill: 'forwards' });
    anim = a;
    a.onfinish = () => {
      if (anim !== a) return; // replaced by a newer animation
      if (opening) {
        settle();
        mount(); // measure --wab-rp-w now that it stands still
      } else finishClose();
    };
  }

  function broadcast() {
    window.postMessage({ source: 'wab', dir: 'to-page', type: 'rpanel-state', panel: current }, location.origin);
    for (const cb of listeners) {
      try {
        cb(current);
      } catch (err) {
        console.warn('[wab] rpanel listener failed', err);
      }
    }
  }

  function open(panel) {
    if (!PANELS[panel] || !document.querySelector(WA.side)) return;
    if (!host) build();
    // WhatsApp's drawer (if open) starts closing now; ours opens in the same moment, so the
    // conversation keeps about the same width instead of jumping twice.
    closeWaDrawer();
    const wasHidden = host.hidden;
    const leaving = host.classList.contains('wab-rp-leave');
    host.classList.remove('wab-rp-leave');
    current = panel;
    titleEl.textContent = PANELS[panel].title;
    subEl.textContent = subtitles[panel] || '';
    subEl.hidden = !subEl.textContent;
    for (const n of host.querySelectorAll('[data-panel]')) n.hidden = n.dataset.panel !== panel;
    host.dataset.active = panel;
    if (wasHidden) {
      // enter the layout at 0 px; the content renders at its final width, hidden by the clip
      host.classList.add('wab-rp-pre');
      host.hidden = false;
      mount();
      if (canAnimate()) {
        inner.style.width = finalWidth() + 'px';
        host.classList.add('wab-rp-anim');
      } else {
        settle();
        mount();
      }
    } else if (leaving) {
      // re-opened while closing: turn around from the current width
      if (canAnimate()) slide(true);
      else {
        settle();
        mount();
      }
    }
    // switching between Meta AI and the Editor while open: no animation
    broadcast(); // panels render their content now (Meta AI in its next frame)…
    if (wasHidden && host.classList.contains('wab-rp-pre')) {
      // …and the slide starts one frame after that, so rendering never lands inside the animation
      startTimer = requestAnimationFrame(() => {
        startTimer = requestAnimationFrame(() => {
          startTimer = 0;
          if (current === panel && host.classList.contains('wab-rp-pre')) slide(true);
        });
      });
    }
    requestAnimationFrame(() => {
      const f = host.querySelector(`.wab-rp-body[data-panel="${panel}"] [data-autofocus]`);
      (f || host).focus({ preventScroll: true });
    });
  }
  function finishClose() {
    host.classList.remove('wab-rp-leave');
    if (current) return; // reopened while sliding out
    settle();
    host.hidden = true;
    delete host.dataset.active;
    if (host.isConnected) host.remove();
    document.documentElement.classList.remove('wab-rp-open');
  }
  function close(restoreFocus = false) {
    if (!host || host.hidden || host.classList.contains('wab-rp-leave')) return;
    const was = current;
    current = null;
    broadcast();
    // slide out, then remove (reduced motion, a hidden tab, the float fallback, or closed before
    // the slide-in even started: remove at once)
    if (canAnimate() && !host.classList.contains('wab-rp-pre')) {
      host.classList.add('wab-rp-leave');
      slide(false);
      setTimeout(() => host.classList.contains('wab-rp-leave') && finishClose(), ANIM_OUT.duration + 300); // safety
    } else finishClose();
    if (restoreFocus) {
      const btn =
        was === 'editor'
          ? document.querySelector('[data-wab-rail="editor"]')
          : document.querySelector('button[data-navbar-item][aria-label="Meta AI"]');
      if (btn) btn.focus({ preventScroll: true });
    }
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.source !== 'wab' || d.dir !== 'to-ext' || d.type !== 'rpanel') return;
    const panel = d.panel == null ? null : String(d.panel);
    if (!panel || (d.toggle && current === panel)) close(true);
    else open(panel);
  });

  // WhatsApp's drawer opened while ours is open → one right panel at a time
  let waWasOpen = false;
  function tick() {
    readWall();
    if (!host || host.hidden) {
      waWasOpen = waDrawerOpen();
      return;
    }
    if (!document.querySelector(WA.side)) return close();
    const nowOpen = waDrawerOpen();
    if (nowOpen && !waWasOpen) {
      waWasOpen = true;
      return close();
    }
    waWasOpen = nowOpen;
    mount();
  }
  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      tick();
    });
  };
  const startObserver = () => {
    new MutationObserver((muts) => {
      if (host && muts.every((m) => host.contains(m.target))) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
  };
  if (document.body) startObserver();
  else document.addEventListener('DOMContentLoaded', startObserver);

  window.__wabRpanel = {
    open,
    close,
    current: () => current,
    body(panel) {
      if (!host) build();
      return host.querySelector(`.wab-rp-body[data-panel="${panel}"]`);
    },
    actions(panel) {
      if (!host) build();
      return host.querySelector(`.wab-rp-actions[data-panel="${panel}"]`);
    },
    /** Second line under the title (e.g. "New post · Not saved"); '' hides it. */
    setSubtitle(panel, text) {
      subtitles[panel] = String(text || '');
      if (subEl && current === panel) {
        subEl.textContent = subtitles[panel];
        subEl.hidden = !subtitles[panel];
      }
    },
    onChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
})();
