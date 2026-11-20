/* WhatsApp Web Tools — F9: download button in the status viewer. TASK-010.
 *
 * Isolated-world content script, DOM only. When the status viewer is open (Status
 * tab selected and a large blob: <img>/<video> on screen) we add a "Download"
 * button. If WhatsApp's own top-bar controls (pause / mute / menu) can be
 * found it sits in front of them, otherwise it floats at the top right.
 * Click → fetch the blob: URL (same origin) and save it with a temporary
 * <a download>. Text-only statuses have no media → no button.
 *
 * Settings: chrome.storage `wabSettings.statusDownload` (default on);
 * settings.js stays the only writer.
 */
(() => {
  'use strict';
  if (window.__wabStatusDlLoaded) return;
  window.__wabStatusDlLoaded = true;

  const KEY = 'statusDownload';
  const STORE_KEY = 'wabSettings';

  // ---- WhatsApp DOM hooks (update here when WhatsApp changes its page) ----
  const SEL = {
    statusNav: 'button[data-navbar-item][aria-label="Status"]',
    media: 'img[src^="blob:"], video[src^="blob:"], video',
    controlIcon: '[data-icon]',
  };
  const CONTROL_ICON_RE = /pause|play|mute|volume|menu/i; // WhatsApp's viewer controls (data-icon names)
  const MIN_MEDIA_SHARE = 0.4; // media must be at least this share of the window height
  const TIME_RE = /^\d{1,2}[:.]\d{2}/;

  const ICON =
    '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14"/></svg>';

  let enabled = true;
  let btn = null;
  let current = null; // the media element the button would save

  // ---- finding the viewer ----
  function statusTabSelected() {
    const nav = document.querySelector(SEL.statusNav);
    return !nav || nav.getAttribute('aria-pressed') === 'true'; // no rail found → don't block
  }

  function visibleArea(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return 0;
    if (r.bottom <= 0 || r.top >= window.innerHeight) return 0;
    return r.width * r.height;
  }

  function findMedia() {
    if (!statusTabSelected()) return null;
    let best = null;
    let bestArea = 0;
    for (const el of document.querySelectorAll(SEL.media)) {
      if (el.closest('#main, #side')) continue; // chat media / avatars, not the viewer
      const r = el.getBoundingClientRect();
      if (r.height < window.innerHeight * MIN_MEDIA_SHARE) continue; // thumbnails, previews
      const a = visibleArea(el);
      if (a > bestArea) {
        best = el;
        bestArea = a;
      }
    }
    return best;
  }

  function mediaUrl(el) {
    const src = el.currentSrc || el.src || '';
    return src.startsWith('blob:') ? src : '';
  }

  // WhatsApp's own controls in the viewer's top bar: control icons in the top quarter
  // of the window, inside the same container as the media (walk up from the media
  // so the chat list's own "menu" icon is never picked).
  function findControlAnchor(media) {
    const limit = window.innerHeight * 0.25;
    let root = media.parentElement;
    for (let depth = 0; root && depth < 15; depth++, root = root.parentElement) {
      if (root === document.body || root.id === 'app') break;
      for (const icon of root.querySelectorAll(SEL.controlIcon)) {
        if (!CONTROL_ICON_RE.test(icon.getAttribute('data-icon') || '')) continue;
        if (icon.closest('#main, #side, #wab-menu, #wab-status-dl')) continue;
        const r = icon.getBoundingClientRect();
        if (!r.width || r.top > limit) continue;
        const control = icon.closest('button, [role="button"]') || icon;
        if (control.parentElement) return control;
      }
    }
    return null;
  }

  // Contact name: first short non-time text in the viewer's top bar, else "contact".
  function contactName(anchor) {
    try {
      let bar = anchor && anchor.parentElement;
      for (let i = 0; bar && i < 6; i++, bar = bar.parentElement) {
        for (const s of bar.querySelectorAll('span[dir="auto"], span[title]')) {
          const t = (s.getAttribute('title') || s.textContent || '').trim();
          if (t && t.length <= 60 && !TIME_RE.test(t) && !/^(today|yesterday)/i.test(t)) return t;
        }
      }
    } catch {
      /* fall through */
    }
    return 'contact';
  }

  // ---- file name ----
  const pad = (n) => String(n).padStart(2, '0');
  function fileName(name, ext) {
    const d = new Date();
    const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`;
    const safe = String(name).replace(/[\/\\:*?"<>|\u0000-\u001f]+/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) || 'contact';
    return `status_${safe}_${stamp}.${ext}`;
  }
  const EXT = {
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
    'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/3gpp': '3gp',
  };
  function extFor(type, el) {
    const t = String(type || '').split(';')[0].trim().toLowerCase();
    return EXT[t] || (el.tagName === 'VIDEO' ? 'mp4' : 'jpg');
  }

  function save(href, name) {
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function download() {
    const el = current;
    const url = el && mediaUrl(el);
    if (!url) return;
    const name = contactName(btn);
    try {
      const blob = await (await fetch(url)).blob();
      const obj = URL.createObjectURL(blob);
      save(obj, fileName(name, extFor(blob.type, el)));
      setTimeout(() => URL.revokeObjectURL(obj), 30000);
    } catch (err) {
      // fetch from this world failed: let the browser save the page's blob URL directly
      console.warn('[wab] status fetch failed, saving the URL directly', err);
      save(url, fileName(name, extFor('', el)));
    }
  }

  // ---- button ----
  function buildButton() {
    btn = document.createElement('button');
    btn.id = 'wab-status-dl';
    btn.type = 'button';
    btn.title = 'Download';
    btn.setAttribute('aria-label', 'Download status');
    btn.innerHTML = ICON; // static markup only
    // Keep WhatsApp from treating the click as "tap to skip / pause".
    for (const ev of ['pointerdown', 'mousedown', 'mouseup', 'touchstart']) btn.addEventListener(ev, (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (btn.disabled) return;
      btn.disabled = true;
      download().finally(() => {
        btn.disabled = false;
        schedule();
      });
    });
  }

  function removeButton() {
    if (btn && btn.isConnected) btn.remove();
    current = null;
  }

  function render() {
    const media = enabled ? findMedia() : null;
    if (!media) return removeButton();
    current = media;
    if (!btn) buildButton();
    const anchor = findControlAnchor(media);
    if (anchor) {
      btn.classList.remove('wab-floating');
      if (btn.nextSibling !== anchor || btn.parentElement !== anchor.parentElement) anchor.parentElement.insertBefore(btn, anchor);
    } else {
      btn.classList.add('wab-floating');
      if (btn.parentElement !== document.body) document.body.appendChild(btn);
    }
    const ready = !!mediaUrl(media); // video still loading → no blob: src yet
    // BUG-007: on the first view WhatsApp may stream a video status from
    // /stream/video… (never a blob:); the second view uses a complete blob:.
    const src = media.currentSrc || media.src || '';
    const streaming = !ready && media.tagName === 'VIDEO' && /^https:\/\/web\.whatsapp\.com\/stream\//.test(src);
    if (!btn.matches(':active')) btn.disabled = !ready;
    btn.title = ready ? 'Download' : streaming ? 'Streaming video: open this status again to download it' : 'Loading…';
    btn.setAttribute('aria-label', ready ? 'Download status' : btn.title);
    btn.classList.toggle('wab-streaming', streaming);
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      try {
        render();
      } catch (err) {
        console.warn('[wab] status download failed', err);
      }
    });
  }

  function applySettings(s) {
    const v = s && typeof s[KEY] === 'boolean' ? s[KEY] : true;
    if (v === enabled) return;
    enabled = v;
    schedule();
  }

  try {
    chrome.storage.local.get(STORE_KEY, (r) => applySettings(r && r[STORE_KEY]));
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[STORE_KEY]) applySettings(changes[STORE_KEY].newValue);
    });
  } catch {
    /* extension context gone: keep defaults */
  }

  // Watch structure and src changes (next status in the viewer swaps the media src).
  new MutationObserver(schedule).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['src', 'aria-pressed'],
  });
  window.addEventListener('resize', schedule);
  schedule();

  window.__wabStatusDl = { fileName, extFor }; // for tests
})();
