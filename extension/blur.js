/* WhatsApp Web Tools — F14: privacy blur (isolated world, document_idle). TASK-015.
 *
 * Only switches classes and CSS variables on <html>; blur.css does the rest
 * with selectors scoped by those classes. No per-element work, so it is cheap
 * and survives WhatsApp's re-renders by itself.
 *
 *   html.wab-blur-on                    master switch (privacyBlur)
 *   html.wab-blur-<item>                item on: messages, previews, media, gallery, avatars, names, input
 *   --wab-blur-<item>: <n>px            strength per item
 *   html.wab-blur-nodelay               reveal without the fade-in delay
 *   html.wab-blur-apphover              no blur while the pointer is over WhatsApp
 *   html.wab-idle, --wab-idle-blur      F15: whole window blurred after idleSeconds (TASK-016)
 *
 * Settings: chrome.storage.local → wabSettings (written only by settings.js).
 * Also exposes window.__wabBlur.apply(settings) for TASK-016/017 and tests.
 */
(() => {
  'use strict';
  if (window.__wabBlur) return;

  const STORE_KEY = 'wabSettings';
  // item -> [switch key, strength key, default on, default px, max px]  (defaults mirror settings.js SCHEMA)
  const ITEMS = {
    messages: ['blurMessages', 'blurMessagesPx', true, 8, 20],
    previews: ['blurPreviews', 'blurPreviewsPx', true, 6, 20],
    media: ['blurMedia', 'blurMediaPx', true, 14, 40],
    gallery: ['blurGallery', 'blurGalleryPx', true, 10, 40],
    avatars: ['blurAvatars', 'blurAvatarsPx', true, 6, 20],
    names: ['blurNames', 'blurNamesPx', false, 6, 20],
  };

  const root = document.documentElement;
  const bool = (s, k, def) => (s && typeof s[k] === 'boolean' ? s[k] : def);
  const px = (s, k, def, max) => {
    const v = s && Number(s[k]);
    return Number.isFinite(v) ? Math.min(max, Math.max(2, v)) : def;
  };

  let current = null; // last settings seen (for the Alt+X shortcut)
  function apply(s) {
    current = s || null;
    pendingOn = null;
    const on = bool(s, 'privacyBlur', false);
    root.classList.toggle('wab-blur-on', on);
    for (const [item, [key, pxKey, def, defPx, max]] of Object.entries(ITEMS)) {
      root.classList.toggle('wab-blur-' + item, on && bool(s, key, def));
      root.style.setProperty('--wab-blur-' + item, px(s, pxKey, defPx, max) + 'px');
    }
    root.classList.toggle('wab-blur-input', on && bool(s, 'blurInput', false));
    root.classList.toggle('wab-blur-nodelay', on && bool(s, 'blurNoDelay', false));
    root.classList.toggle('wab-blur-apphover', on && bool(s, 'blurUnblurOnAppHover', false));
    idle.configure(
      bool(s, 'blurOnIdle', false),
      Math.min(600, Math.max(10, Number(s && s.idleSeconds) || 60)),
      Math.min(40, Math.max(4, Number(s && s.idleBlurPx) || 16))
    );
  }

  /* ---- F15: blur the whole window when idle (TASK-016) ----
   * Activity events only store a timestamp (cheap, no timer per mousemove).
   * One timer checks the timestamp when the idle time could have passed and
   * re-arms itself for the rest. Only while the tab is visible: a hidden tab is
   * never blurred, and showing it again counts as activity.
   * While idle (html.wab-idle) a transparent shield sits on top: the click that
   * wakes the page lands on the shield, not on WhatsApp. The shield stays until
   * that click has finished. Moving the mouse, wheel or a key press also wake;
   * keys still reach WhatsApp (typing). */
  const idle = (() => {
    const EVENTS = ['mousemove', 'pointerdown', 'keydown', 'wheel', 'touchstart'];
    let enabled = false;
    let ms = 60000;
    let last = Date.now();
    let timer = 0;
    let isIdle = false;
    let shield = null;
    let holdShield = false; // a pointer press that woke us is still in progress

    const arm = (delay) => {
      clearTimeout(timer);
      timer = enabled ? setTimeout(check, Math.max(250, delay)) : 0;
    };
    function check() {
      timer = 0;
      if (!enabled || isIdle) return;
      if (document.hidden) return; // re-armed on visibilitychange
      const left = last + ms - Date.now();
      if (left > 0) return arm(left);
      sleep();
    }
    function getShield() {
      if (shield) return shield;
      shield = document.createElement('div');
      shield.id = 'wab-idle-shield';
      shield.setAttribute('aria-hidden', 'true');
      shield.hidden = true;
      const swallow = (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
      shield.addEventListener('pointerdown', (e) => {
        swallow(e);
        holdShield = true;
        wake();
      });
      for (const t of ['mousedown', 'mouseup', 'pointerup', 'contextmenu', 'dblclick']) shield.addEventListener(t, swallow);
      shield.addEventListener('click', (e) => {
        swallow(e);
        releaseShield();
      });
      shield.addEventListener('pointerup', () => setTimeout(releaseShield, 350)); // in case no click follows
      return shield;
    }
    function releaseShield() {
      holdShield = false;
      if (!isIdle && shield) shield.hidden = true;
    }
    function sleep() {
      isIdle = true;
      sleptAt = Date.now();
      root.classList.add('wab-idle');
      const s = getShield();
      if (!s.isConnected) document.body.appendChild(s);
      s.hidden = false;
    }
    function wake() {
      last = Date.now();
      if (isIdle) {
        isIdle = false;
        root.classList.remove('wab-idle');
        if (shield && !holdShield) shield.hidden = true;
      }
      arm(ms);
    }
    let sleptAt = 0;
    function onActivity(e) {
      if (e && e.type === 'pointerdown' && e.target === shield) return; // handled by the shield
      // the shield appearing under a still pointer can produce a mousemove without movement
      if (isIdle && e && e.type === 'mousemove' && ((!e.movementX && !e.movementY) || Date.now() - sleptAt < 300)) return;
      if (isIdle) wake();
      else last = Date.now(); // the running timer picks this up
    }
    let listening = false;
    function listen(on) {
      if (on === listening) return;
      listening = on;
      for (const t of EVENTS) {
        if (on) window.addEventListener(t, onActivity, { capture: true, passive: true });
        else window.removeEventListener(t, onActivity, { capture: true });
      }
    }
    document.addEventListener('visibilitychange', () => {
      if (!enabled) return;
      if (document.hidden) clearTimeout(timer);
      else wake(); // coming back counts as activity
    });

    return {
      configure(on, seconds, px) {
        root.style.setProperty('--wab-idle-blur', px + 'px');
        const newMs = seconds * 1000;
        const changed = on !== enabled || newMs !== ms;
        enabled = on;
        ms = newMs;
        listen(on);
        if (!on) {
          clearTimeout(timer);
          timer = 0;
          isIdle = false;
          holdShield = false;
          root.classList.remove('wab-idle');
          if (shield) shield.hidden = true;
          return;
        }
        if (changed && !isIdle) {
          last = Date.now();
          arm(ms);
        }
      },
      get idle() {
        return isIdle;
      },
    };
  })();

  /* ---- F16: Alt+X switches privacy blur (TASK-017) ----
   * An in-page key listener (not a manifest `commands` entry): no extra manifest
   * entry, and it only acts inside WhatsApp. `code` = physical key, so it works
   * on any keyboard layout. The value is changed through settings.js, the only
   * writer of wabSettings ({ type: 'set-setting' }), which saves and broadcasts
   * it; this script then hears the change like any other. */
  let pendingOn = null; // value asked for, until the change comes back
  function onShortcut(e) {
    if (e.code !== 'KeyX' || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (!bool(current, 'blurShortcut', true)) return;
    e.preventDefault(); // the "x" is not typed
    e.stopPropagation(); // and WhatsApp doesn't see the key
    if (e.repeat) return;
    const next = !(pendingOn != null ? pendingOn : bool(current, 'privacyBlur', false));
    pendingOn = next;
    window.postMessage({ source: 'wab', dir: 'to-ext', type: 'set-setting', key: 'privacyBlur', value: next }, location.origin);
    toast(next ? 'Privacy blur on' : 'Privacy blur off');
  }
  window.addEventListener('keydown', onShortcut, true);

  let toastEl = null;
  let toastTimer = 0;
  function toast(text) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'wab-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
    }
    if (!toastEl.isConnected) document.body.appendChild(toastEl);
    toastEl.textContent = text;
    toastEl.classList.add('wab-toast-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('wab-toast-show'), 1500);
  }

  window.__wabBlur = { apply, idle };

  const alive = () => {
    try {
      return !!(chrome && chrome.runtime && chrome.runtime.id && chrome.storage);
    } catch {
      return false;
    }
  };
  if (!alive()) return;
  try {
    chrome.storage.local.get(STORE_KEY, (r) => apply(r && r[STORE_KEY]));
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[STORE_KEY]) apply(changes[STORE_KEY].newValue);
    });
  } catch {
    /* extension context gone: keep the last state */
  }
})();
