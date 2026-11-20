/* WhatsApp Web Tools — F5: hide "typing…" status (MAIN world). TASK-006.
 *
 * WhatsApp sends chat states through WAWebChatStateBridge
 * (docs/WA_INTERNALS.md): sendChatStateComposing(chat, …) = "typing…",
 * sendChatStateRecording(chat) = "recording audio…", sendChatStatePaused(chat)
 * clears it. While `hideTyping` is on we skip composing/recording and always
 * let paused through.
 *
 * If a composing/recording state went out shortly before the toggle is switched
 * on, we send WhatsApp's own paused once for that chat so the other side's
 * "typing…" clears.
 *
 * Fails open: missing hook points → reported unavailable, WhatsApp untouched.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.typingLoaded) return;
  wab.typingLoaded = true;

  const KEY = 'hideTyping';
  const TAG = '[wab]';
  const STATE_TTL = 30000; // ms; a "typing…" older than this has expired on the other side

  const enabled = () => !!(wab.settings && wab.settings[KEY]); // default off

  function unavailable(reason) {
    try {
      wab.reportStatus && wab.reportStatus(KEY, false, reason);
    } catch {
      /* ignore */
    }
  }

  function install() {
    const wa = wab.wa;
    const hp = wa.HOOK_POINTS || {};
    const [cMod, cFn] = hp.chatStateComposing || [];
    const [rMod, rFn] = hp.chatStateRecording || [];
    const [pMod, pFn] = hp.chatStatePaused || [];
    const pausedMod = pMod ? wa.get(pMod) : null;
    const origPaused = pausedMod && pausedMod[pFn];
    if (typeof origPaused !== 'function') return unavailable('Typing functions not found in this WhatsApp version');

    let lastActive = null; // { chat, at } — last composing/recording WhatsApp actually sent

    const block = (orig, chat, ...rest) => {
      if (enabled()) return Promise.resolve(); // decided at call time
      lastActive = { chat, at: Date.now() };
      return orig(chat, ...rest);
    };
    const unhooks = [cMod && wa.hook(cMod, cFn, block), rMod && wa.hook(rMod, rFn, block)];
    if (!unhooks[0] || !unhooks[1]) {
      unhooks.forEach((u) => u && u());
      return unavailable('Could not hook the typing functions');
    }
    // Track paused (never blocked) so we know when "typing…" was already cleared.
    const unhookPaused = wa.hook(pMod, pFn, (orig, chat, ...rest) => {
      if (lastActive && lastActive.chat === chat) lastActive = null;
      return orig(chat, ...rest);
    });
    if (!unhookPaused) console.warn(TAG, 'could not watch paused chat state; continuing');

    wab.reportStatus && wab.reportStatus(KEY, true);

    let wasOn = null;
    const apply = () => {
      const on = enabled();
      if (on === wasOn) return;
      wasOn = on;
      if (!on || !lastActive) return;
      const { chat, at } = lastActive;
      lastActive = null;
      if (Date.now() - at > STATE_TTL) return;
      try {
        const r = origPaused.call(pausedMod, chat);
        if (r && typeof r.catch === 'function') r.catch((err) => console.warn(TAG, 'clearing typing failed', err));
      } catch (err) {
        console.warn(TAG, 'clearing typing failed', err);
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
        console.warn(TAG, 'hide typing setup failed', err);
        unavailable('Setup failed');
      }
    },
    (err) => unavailable(String((err && err.message) || err))
  );
})();
