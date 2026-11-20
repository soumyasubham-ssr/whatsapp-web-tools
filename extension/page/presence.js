/* WhatsApp Web Tools — F4: hide "online" status (MAIN world). TASK-005.
 *
 * WhatsApp announces "online" with WAWebPresenceChatAction.sendPresenceAvailable()
 * (on tab focus / activity) and "offline" with sendPresenceUnavailable() (on blur).
 * See docs/WA_INTERNALS.md. While `hideOnline` is on we skip every
 * sendPresenceAvailable call and leave sendPresenceUnavailable alone.
 *
 * WhatsApp sends "available" during startup, before our hook is installed, and
 * the user may switch the toggle on while shown online. So whenever the toggle
 * becomes on (including at install) we call WhatsApp's own
 * sendPresenceUnavailable() once. When it is switched off while the tab has
 * focus, we call sendPresenceAvailable() once so normal presence resumes.
 *
 * BUG-005: the lower WASendPresenceStatusProtocol.sendPresenceStatusProtocol is
 * hooked too, because WAWebPushNameSync sends a name-only presence (no type =
 * "available") that bypasses sendPresenceAvailable. While on: 'available' is
 * dropped, name-only is sent as 'unavailable', 'unavailable' passes.
 *
 * Fails open: missing hook point → reported unavailable, WhatsApp untouched.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.presenceLoaded) return;
  wab.presenceLoaded = true;

  const KEY = 'hideOnline';
  const TAG = '[wab]';

  const enabled = () => !!(wab.settings && wab.settings[KEY]); // default off

  function unavailable(reason) {
    try {
      wab.reportStatus && wab.reportStatus(KEY, false, reason);
    } catch {
      /* ignore */
    }
  }

  function callSafely(fn, mod, what) {
    try {
      const r = fn.call(mod);
      if (r && typeof r.catch === 'function') r.catch((err) => console.warn(TAG, what, 'failed', err));
    } catch (err) {
      console.warn(TAG, what, 'failed', err);
    }
  }

  function install() {
    const wa = wab.wa;
    const hp = wa.HOOK_POINTS || {};
    const [modName, availName] = hp.presenceAvailable || [];
    const [modName2, unavailName] = hp.presenceUnavailable || [];
    const mod = modName ? wa.get(modName) : null;
    const mod2 = modName2 ? wa.get(modName2) : null;
    const origAvailable = mod && mod[availName];
    const origUnavailable = mod2 && mod2[unavailName];
    if (typeof origAvailable !== 'function' || typeof origUnavailable !== 'function') {
      return unavailable('Presence functions not found in this WhatsApp version');
    }

    const unhook = wa.hook(modName, availName, (orig, ...args) => {
      if (enabled()) return Promise.resolve(); // decided at call time
      return orig(...args);
    });
    if (!unhook) return unavailable('Could not hook the presence function');
    wab.reportStatus && wab.reportStatus(KEY, true);

    // BUG-005: every presence stanza goes through sendPresenceStatusProtocol({ status, name }).
    // WAWebPushNameSync calls it with a name and no status, which counts as "available".
    const [protoMod, protoFn] = hp.presenceProtocol || [];
    const protoUnhook =
      protoMod &&
      wa.hook(protoMod, protoFn, (orig, opts, ...rest) => {
        if (!enabled() || !opts || typeof opts !== 'object') return orig(opts, ...rest);
        if (opts.status === 'unavailable') return orig(opts, ...rest);
        if (opts.status === 'available') return Promise.resolve(); // stay offline
        if (opts.status == null) return orig({ ...opts, status: 'unavailable' }, ...rest); // keep the name sync
        return orig(opts, ...rest);
      });
    if (!protoUnhook) console.warn(TAG, 'presence protocol hook not installed; name sync may show you online');

    let wasOn = null; // unknown until the first settings callback
    const apply = () => {
      const on = enabled();
      if (on === wasOn) return;
      const first = wasOn === null;
      wasOn = on;
      if (on) {
        callSafely(origUnavailable, mod2, 'going offline'); // drop to "last seen" now
      } else if (!first && document.hasFocus()) {
        callSafely(origAvailable, mod, 'going online'); // resume normal presence
      }
    };
    if (wab.onSettings) wab.onSettings(apply);
    else apply();
  }

  if (!wab.wa || !wab.wa.ready) return unavailable('Internals access layer missing');
  wab.wa.ready.then(
    () => {
      try {
        install();
      } catch (err) {
        console.warn(TAG, 'hide online setup failed', err);
        unavailable('Setup failed');
      }
    },
    (err) => unavailable(String((err && err.message) || err))
  );
})();
