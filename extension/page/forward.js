/* WhatsApp Web Tools — F23 forward to more chats, sent in paced batches (MAIN world). TASK-024.
 *
 * What WhatsApp does (inspected live 2026-11-19, WhatsApp 2.3000.x):
 *  - The "Forward message to" dialog (WAWebForwardMessageModal.react) passes
 *    `maxItems = frequentlyForwarded ? 1 : WAWebServerPropConstants.MULTICAST_LIMIT_GLOBAL`
 *    (= 5) to its chat list, which keeps the value from the dialog's first render
 *    (so the limit can't be switched by looking for the dialog in the page). The "1" is a local constant
 *    in the dialog and is NOT changed here: "Forwarded many times" stays at 1 chat.
 *    The only other reader of the limit is the intro screen's "Send document" picker.
 *  - Send calls WAWebForwardMessagesToChat.forwardMessagesToChats({ msgs, chats,
 *    includeCaption, appendedText? }) once with every ticked chat. A message typed
 *    in the dialog ("Add a message…") is sent afterwards to every chat with
 *    WAWebSendTextMsgChatAction.sendTextMsgToChat(chat, text, opts).
 *
 * What we do while `forwardBoost` is on:
 *  - The limit becomes a getter: `forwardMax` while a forward dialog is mounted,
 *    WhatsApp's own value everywhere else (so "Send document" keeps its limit).
 *    "Mounted" is known by wrapping the dialog's root component
 *    (WAWebForwardMessageFlowLoadable.ForwardMessageFlowLoadable), which every
 *    caller looks up at render time.
 *  - More than BATCH chats → the call is split: BATCH chats now, then BATCH more
 *    after a random GAP_MIN–GAP_MAX pause, until done. The typed message for a chat
 *    waits until that chat's batch has gone. Progress line with Cancel. A failed
 *    batch stops the job; nothing is retried. One job at a time (later ones queue).
 *  - Up to BATCH chats: WhatsApp's call, untouched.
 *
 *   window.__wab.forward.limit(msgs?)  max chats the forward dialog allows now
 *                                      (1 when any of `msgs` is "Forwarded many times")
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.forwardLoaded) return;
  wab.forwardLoaded = true;

  // ---- WhatsApp hooks (update here when WhatsApp changes) ----
  const HOOKS = {
    limit: ['WAWebServerPropConstants', 'MULTICAST_LIMIT_GLOBAL'],
    send: ['WAWebForwardMessagesToChat', 'forwardMessagesToChats'], // loaded with the dialog
    text: ['WAWebSendTextMsgChatAction', 'sendTextMsgToChat'],
    frequentlyForwarded: ['WAWebMsgGetters', 'getIsFrequentlyForwarded'],
    // the forward dialog's root component, looked up by every caller at render time
    // (message menu, hover arrow, multi-select bar) as o("…").ForwardMessageFlowLoadable
    flow: ['WAWebForwardMessageFlowLoadable', 'ForwardMessageFlowLoadable'],
    react: 'react',
  };

  const KEY = 'forwardBoost';
  const BATCH = 5;
  const GAP_MIN = 2000; // ms
  const GAP_MAX = 4000;
  const CAP_MIN = 5;
  const CAP_MAX = 50;
  const CAP_DEFAULT = 20;
  const FF_LIMIT = 1; // WhatsApp's own limit for "Forwarded many times"

  const wa = () => wab.wa;
  const report = (ok, reason) => wab.reportStatus && wab.reportStatus(KEY, ok, reason || '');
  const on = () => !!(wab.settings && wab.settings[KEY] === true);
  const cap = () => {
    const n = Math.round(Number(wab.settings && wab.settings.forwardMax));
    return Number.isFinite(n) ? Math.min(CAP_MAX, Math.max(CAP_MIN, n)) : CAP_DEFAULT;
  };
  const idOf = (chat) => {
    try {
      return chat && chat.id ? String(chat.id.toString()) : '';
    } catch {
      return '';
    }
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- 1. the selection limit ----------
  let waLimit = 5; // WhatsApp's own value (server props may update it; the setter keeps it)
  let limitOk = false;
  let flowOpen = 0; // forward dialogs mounted now

  // The dialog reads the limit once, on its first render (its chat list keeps it).
  // So we can't look for the dialog in the page; instead we wrap its root component:
  // the wrapper renders first, marks "forward dialog open", and clears it on unmount.
  function installFlow() {
    const [m, prop] = HOOKS.flow;
    const mod = wa().get(m);
    const React = wa().get(HOOKS.react);
    const Orig = mod && mod[prop];
    if (!Orig || !React || typeof React.useEffect !== 'function' || Orig.__wabWrapped) return false;
    function WabForwardFlow(props) {
      const counted = React.useRef(false);
      if (!counted.current) {
        counted.current = true; // counted during render, before the dialog's own first render
        flowOpen++;
      }
      React.useEffect(
        () => () => {
          flowOpen = Math.max(0, flowOpen - 1);
        },
        []
      );
      return React.createElement(Orig, props);
    }
    WabForwardFlow.__wabWrapped = true;
    WabForwardFlow.displayName = 'WabForwardFlow';
    try {
      mod[prop] = WabForwardFlow;
    } catch {
      return false;
    }
    return mod[prop] === WabForwardFlow;
  }

  function boosted() {
    return on() && limitOk && flowOpen > 0;
  }

  function installLimit() {
    const [modName, prop] = HOOKS.limit;
    const mod = wa().get(modName);
    if (!mod || typeof mod[prop] !== 'number') return false;
    const desc = Object.getOwnPropertyDescriptor(mod, prop);
    if (desc && desc.configurable === false) return false;
    waLimit = mod[prop];
    try {
      Object.defineProperty(mod, prop, {
        configurable: true,
        enumerable: true,
        get() {
          if (boosted()) {
            installSend(); // the dialog's send module is loaded by now
            return Math.max(cap(), waLimit);
          }
          return waLimit;
        },
        set(v) {
          if (typeof v === 'number') waLimit = v;
        },
      });
    } catch {
      return false;
    }
    limitOk = mod[prop] === waLimit || boosted();
    return limitOk;
  }

  // ---------- 2. paced sending ----------
  let flowOk = false;
  let sendOk = false;
  let textOk = false;
  const gates = new Map(); // chat id -> { promise, open(sent) }: typed message waits for its batch
  const queue = []; // jobs waiting
  let current = null; // job running
  let lastSentAt = 0; // when the last batch went out (queued jobs keep the pace)
  let note = ''; // result of a finished job, kept on screen while the next one runs

  function gate(id) {
    let open;
    const promise = new Promise((r) => (open = r));
    gates.set(id, { promise, open });
  }
  function openGates(chats, sent) {
    for (const c of chats) {
      const id = idOf(c);
      const g = gates.get(id);
      if (g) {
        gates.delete(id);
        g.open(sent);
      }
    }
  }

  function installSend() {
    if (!flowOk) flowOk = installFlow();
    if (!sendOk) {
      const [m, fn] = HOOKS.send;
      if (wa().get(m)) {
        sendOk = !!wa().hook(m, fn, (original, args) => {
          const chats = args && Array.isArray(args.chats) ? args.chats : null;
          if (!on() || !chats || chats.length <= BATCH) return original(args);
          return startJob(original, args);
        });
        if (!sendOk) report(false, 'Forward sending not found in this WhatsApp version');
      }
    }
    if (!textOk) {
      const [m, fn] = HOOKS.text;
      if (wa().get(m)) {
        textOk = !!wa().hook(m, fn, (original, chat, ...rest) => {
          const g = gates.get(idOf(chat));
          if (!g) return original(chat, ...rest);
          // typed "Add a message…" text: send it once this chat's batch has gone
          return g.promise.then((sent) => (sent ? original(chat, ...rest) : undefined));
        });
      }
    }
    return flowOk && sendOk && textOk;
  }

  function startJob(original, args) {
    const chats = args.chats.slice(0, Math.max(cap(), BATCH));
    const batches = [];
    for (let i = 0; i < chats.length; i += BATCH) batches.push(chats.slice(i, i + BATCH));
    let resolveFirst;
    let rejectFirst;
    const first = new Promise((res, rej) => {
      resolveFirst = res;
      rejectFirst = rej;
    });
    const job = { original, args, batches, total: chats.length, sent: 0, cancelled: false, resolveFirst, rejectFirst };
    chats.forEach((c) => gate(idOf(c)));
    queue.push(job);
    pump();
    showProgress();
    return first; // the dialog chains its own .then/.catch/.finally on the first batch
  }

  async function pump() {
    if (current || !queue.length) return;
    current = queue.shift();
    const job = current;
    let error = '';
    for (let i = 0; i < job.batches.length; i++) {
      // pause before every batch except a job's first one — unless a job just ended
      if (i > 0 || Date.now() - lastSentAt < GAP_MIN) {
        const until = Date.now() + GAP_MIN + Math.random() * (GAP_MAX - GAP_MIN);
        while (Date.now() < until && !job.cancelled) await sleep(Math.min(200, until - Date.now()));
      }
      if (job.cancelled) break;
      const batch = job.batches[i];
      let p;
      try {
        p = Promise.resolve(job.original({ ...job.args, chats: batch }));
      } catch (err) {
        p = Promise.reject(err);
      }
      if (i === 0) p.then(job.resolveFirst, job.rejectFirst);
      try {
        await p;
        lastSentAt = Date.now();
        job.sent += batch.length;
        openGates(batch, true);
      } catch (err) {
        openGates(batch, true); // WhatsApp reports its own per-chat errors for this batch
        error = 'WhatsApp could not forward to some chats';
        console.warn('[wab] forward batch failed', err);
        break;
      }
      showProgress();
    }
    if (job.sent === 0 && job.cancelled) job.resolveFirst(true);
    job.batches.forEach((b) => openGates(b, false)); // unsent chats: drop their typed message
    current = null;
    finish(job, error);
    pump();
  }

  function cancelAll() {
    if (current) current.cancelled = true;
    while (queue.length) {
      const job = queue.shift();
      job.cancelled = true;
      job.batches.forEach((b) => openGates(b, false));
      job.resolveFirst(true);
    }
    showProgress();
  }

  // ---------- progress line ----------
  let box = null;
  let hideTimer = 0;

  function ensureBox() {
    if (box && box.isConnected) return box;
    box = document.createElement('div');
    box.id = 'wab-forward-progress';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    const text = document.createElement('span');
    text.className = 'wab-fp-text';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wab-fp-cancel';
    btn.textContent = 'Cancel';
    btn.addEventListener('click', cancelAll);
    box.append(text, btn);
    document.body.appendChild(box);
    return box;
  }

  function setBox(msg, busy) {
    const b = ensureBox();
    clearTimeout(hideTimer);
    b.querySelector('.wab-fp-text').textContent = msg;
    b.querySelector('.wab-fp-cancel').hidden = !busy;
    b.classList.add('wab-fp-show');
    if (!busy) hideTimer = setTimeout(() => b.classList.remove('wab-fp-show'), 5000);
  }

  function showProgress() {
    const job = current || queue[0];
    if (!job) return;
    const more = queue.filter((j) => j !== job).length;
    setBox(
      (note ? note + ' · ' : '') +
        (job.cancelled ? 'Cancelling… ' : 'Forwarding… ') +
        job.sent + ' of ' + job.total + ' chats' +
        (more ? ' · ' + more + ' more forward' + (more > 1 ? 's' : '') + ' waiting' : ''),
      !job.cancelled
    );
  }

  function finish(job, error) {
    let text;
    if (error) text = 'Forwarded to ' + job.sent + ' of ' + job.total + ' chats. Stopped: ' + error + '.';
    else if (job.cancelled) text = 'Forwarded to ' + job.sent + ' of ' + job.total + ' chats. Cancelled.';
    else text = 'Forwarded to ' + job.total + ' chats';
    if (queue.length) {
      note = error ? text : ''; // keep a failure visible while the next forward runs
      return showProgress();
    }
    setBox((note ? note + ' · ' : '') + text, false);
    note = '';
  }

  // ---------- API for TASK-025 ----------
  function isFF(msg) {
    try {
      const g = wa() && wa().get(HOOKS.frequentlyForwarded[0]);
      const fn = g && g[HOOKS.frequentlyForwarded[1]];
      return typeof fn === 'function' ? !!fn(msg) : false;
    } catch {
      return false;
    }
  }
  wab.forward = {
    limit(msgs) {
      if (Array.isArray(msgs) && msgs.some(isFF)) return FF_LIMIT;
      return on() && limitOk ? Math.max(cap(), waLimit) : waLimit;
    },
  };

  // ---------- start ----------
  function start() {
    if (!wa()) return report(false, 'WhatsApp internals not available');
    wa()
      .ready.then(() => {
        if (!installLimit()) return report(false, 'Forward limit not found in this WhatsApp version');
        report(true);
        // the send modules load with the dialog: keep trying until they exist
        const since = Date.now();
        if (!installSend()) {
          const t = setInterval(() => {
            if (installSend()) return clearInterval(t);
            if (!flowOk && Date.now() - since > 60000) {
              clearInterval(t);
              report(false, 'Forward dialog not found in this WhatsApp version');
            }
          }, 1500);
        }
      })
      .catch((err) => report(false, (err && err.message) || 'WhatsApp internals not available'));
  }
  start();
})();
