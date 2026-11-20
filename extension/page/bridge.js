/* WhatsApp Web Tools — page bridge (MAIN world, document_start). TASK-002, TASK-011.
 *
 * Page scripts can't use chrome.* APIs. This helper receives the settings
 * from settings.js (isolated world), lets page scripts report whether they
 * could hook their feature, and runs panel actions (exports etc.).
 * Contract: docs/tasks/TASK-002-settings-menu.md, docs/tasks/TASK-011-settings-panel.md
 *
 *   window.__wab.settings              current settings object (null until received)
 *   window.__wab.onSettings(cb)        cb(settings) now (if known) and on every change; returns unsubscribe
 *   window.__wab.reportStatus(key, available, reason)
 *   window.__wab.reportInfo(key, text)  live info line under that panel row ('' hides it)
 *   window.__wab.reportOptions(key, [{value,label,hint?}])  choices for a `dynamic` select (TASK-018)
 *                                       or a `multi` list (TASK-019)
 *   window.__wab.onAction(name, handler)
 *       handler(options, { progress(done, total, text), signal /* AbortSignal *\/ }) → Promise
 *       resolve(text?) → ok result; reject → error result ("Cancelled" when aborted).
 *       Returns unregister.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.bridgeLoaded) return;
  wab.bridgeLoaded = true;

  const listeners = new Set();
  const statuses = new Map(); // key -> message, re-sent when settings.js (re)starts
  const infos = new Map(); // key -> info message, re-sent the same way
  const optionLists = new Map(); // key -> dynamic select options, re-sent the same way
  const actionHandlers = new Map(); // action name -> handler
  const running = new Map(); // requestId -> AbortController
  wab.settings = wab.settings || null;

  const post = (msg) => window.postMessage({ source: 'wab', dir: 'to-ext', ...msg }, location.origin);

  wab.onSettings = (cb) => {
    listeners.add(cb);
    if (wab.settings) {
      try {
        cb(wab.settings);
      } catch (err) {
        console.warn('[wab] settings listener failed', err);
      }
    }
    return () => listeners.delete(cb);
  };

  wab.reportStatus = (key, available, reason = '') => {
    const msg = { type: 'feature-status', key: String(key), available: !!available, reason: String(reason) };
    statuses.set(msg.key, msg);
    post(msg);
  };

  // Short live text shown under a panel row (e.g. storage usage). '' clears it. TASK-013.
  wab.reportInfo = (key, text = '') => {
    const msg = { type: 'feature-info', key: String(key), text: String(text) };
    infos.set(msg.key, msg);
    post(msg);
  };

  // Choices for a dynamic select in the panel (e.g. countries / labels present). TASK-018.
  // options: [{ value, label }]; an empty list hides a select marked hideIfEmpty.
  wab.reportOptions = (key, options = []) => {
    const list = (Array.isArray(options) ? options : [])
      .map((o) => {
        const out = { value: String(o.value), label: String(o.label != null ? o.label : o.value) };
        if (o.hint != null && o.hint !== '') out.hint = String(o.hint); // small grey text in a `multi` list (TASK-019)
        return out;
      })
      .slice(0, 500);
    const msg = { type: 'feature-options', key: String(key), options: list };
    optionLists.set(msg.key, msg);
    post(msg);
  };

  wab.onAction = (name, handler) => {
    if (typeof handler !== 'function') return () => {};
    actionHandlers.set(String(name), handler);
    return () => {
      if (actionHandlers.get(String(name)) === handler) actionHandlers.delete(String(name));
    };
  };

  function runAction(d) {
    const requestId = String(d.requestId || '');
    if (!requestId || running.has(requestId)) return;
    const handler = actionHandlers.get(String(d.action));
    if (!handler) {
      post({ type: 'action-result', requestId, ok: false, text: 'Not available in this WhatsApp version' });
      return;
    }
    const ctrl = new AbortController();
    running.set(requestId, ctrl);
    let last = 0;
    const progress = (done, total, text = '') => {
      if (ctrl.signal.aborted) return;
      const now = Date.now();
      const final = total > 0 && done >= total;
      if (!final && now - last < 100) return; // at most ~10 updates per second
      last = now;
      post({ type: 'action-progress', requestId, done: Number(done) || 0, total: Number(total) || 0, text: String(text) });
    };
    const options = d.options && typeof d.options === 'object' ? { ...d.options } : {};
    Promise.resolve()
      .then(() => handler(options, { progress, signal: ctrl.signal }))
      .then(
        (text) => {
          if (ctrl.signal.aborted) post({ type: 'action-result', requestId, ok: false, text: 'Cancelled' });
          else post({ type: 'action-result', requestId, ok: true, text: typeof text === 'string' && text ? text : 'Done' });
        },
        (err) => {
          const text = ctrl.signal.aborted ? 'Cancelled' : 'Failed: ' + ((err && err.message) || String(err));
          if (!ctrl.signal.aborted) console.warn('[wab] action failed', d.action, err);
          post({ type: 'action-result', requestId, ok: false, text });
        }
      )
      .finally(() => running.delete(requestId));
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.source !== 'wab' || d.dir !== 'to-page') return;
    if (d.type === 'action') return runAction(d);
    if (d.type === 'action-cancel') {
      const ctrl = running.get(String(d.requestId || ''));
      if (ctrl) ctrl.abort();
      return;
    }
    if (d.type !== 'settings') return;
    if (!d.settings || typeof d.settings !== 'object') return;
    wab.settings = Object.freeze({ ...d.settings });
    // settings.js just started (it loads after us) → replay feature statuses it missed
    if (d.hello) {
      statuses.forEach(post);
      infos.forEach(post);
      optionLists.forEach(post);
    }
    listeners.forEach((cb) => {
      try {
        cb(wab.settings);
      } catch (err) {
        console.warn('[wab] settings listener failed', err);
      }
    });
  });

  // Test action for the panel (TASK-011), only with localStorage.wabDebug === '1'.
  try {
    if (localStorage.getItem('wabDebug') === '1') {
      wab.onAction('debug-count', async (opts, { progress, signal }) => {
        const steps = Math.max(1, Math.min(30, Number(opts.debugSteps) || 10));
        const delay = (wab.settings && wab.settings.debugMode) === 'slow' ? 600 : 200;
        for (let i = 1; i <= steps; i++) {
          await new Promise((res, rej) => {
            const t = setTimeout(res, delay);
            signal.addEventListener('abort', () => (clearTimeout(t), rej(new Error('aborted'))), { once: true });
          });
          progress(i, steps, `Step ${i} of ${steps}`);
        }
        return `Counted ${steps} steps`;
      });
    }
  } catch {
    /* localStorage blocked */
  }

  post({ type: 'get-settings' });
})();
