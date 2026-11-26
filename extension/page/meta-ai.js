/* WhatsApp Web Tools — F26 Meta AI as its own chat in the right panel (MAIN world). TASK-026.
 *
 * Live (2026-11-20):
 *  - Meta AI is the chat `13135550002@c.us` in WAWebCollections.Chat; its messages are `chat.msgs`.
 *  - Our messages: type 'chat'. Meta AI replies: type 'rich_response' with an empty body, text in
 *    `unifiedResponse.sections[].view_model.primitive.text` (Markdown) or `richResponse.fragments[]`;
 *    replies stream in as edits of the same message, so 'change' events re-render.
 *  - Send: WAWebSendTextMsgChatAction.sendTextMsgToChat(chat, text, { quotedMsg }) (quotedMsg = reply).
 *  - React: WAWebSendReactionMsgAction.sendReactionToMsg(msg, emoji) ('' removes it).
 *  - Star: WAWebCmd.Cmd.sendStarMsgs(chat, [msg]) / sendUnstarMsgs(chat, [msg]).
 *  - Delete for me: Cmd.sendDeleteMsgs(chat, { type:'message', list:[msg] }, false, null, null).
 *  - Good response: WAWebSendBotFeedbackAction.sendBotFeedback(msg, BotFeedbackKind.POSITIVE);
 *    Bad response opens WhatsApp's own WAWebBotFeedbackModal.react through WAWebModalManager,
 *    exactly as WhatsApp's message menu does (WAWebMessageWrapper.react).
 *  - Toasts: WAWebToastManager.ToastManager.open(<WAWebToast.react Toast msg>).
 *  - Older messages: WAWebChatLoadMessages.loadEarlierMsgs({ chat, msgCollection }).
 *
 * rail.js turns WhatsApp's Meta AI rail click into { type:'rpanel', panel:'meta-ai' }; rpanel.js
 * (isolated) owns the frame; we render into `#wab-rpanel .wab-rp-body[data-panel="meta-ai"]`.
 * The chat open in #main stays open. We never send read receipts ourselves.
 */
(() => {
  'use strict';
  const wab = (window.__wab = window.__wab || {});
  if (wab.metaAiLoaded) return;
  wab.metaAiLoaded = true;

  const META_ID = '13135550002@c.us';
  const BODY = '#wab-rpanel .wab-rp-body[data-panel="meta-ai"]';
  const ACTIONS = '#wab-rpanel .wab-rp-actions[data-panel="meta-ai"]';
  const EXAMPLES = ['Explain this topic in simple words', 'Write a short, polite reply declining a meeting', 'Give me 5 ideas for a weekend trip'];
  const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
  const MORE_REACTIONS = ['🔥', '🎉', '👏', '😍', '🤔', '😅', '🙌', '💯', '✅', '👀', '😎', '🤝', '💡', '😁', '🥲', '😡', '🤯', '🙂'];
  const MEDIA = { image: '📷 Photo', video: '🎥 Video', ptt: '🎤 Voice message', audio: '🎵 Audio', document: '📄 Document', sticker: 'Sticker' };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const fmt = (t) => (window.__wabFormat ? window.__wabFormat.toHtml(t) : esc(t));
  const icon = (k, s = 24) => (window.__wabIcon ? window.__wabIcon(k, s) : '');
  const get = (n) => (wab.wa && wab.wa.get(n)) || null;

  let Chat = null;
  let sendMod = null;
  let loader = null;
  let Cmd = null;
  let chat = null;
  let ui = null;
  let shown = false;
  let waitingSince = 0;
  let bound = null;
  let replyTo = null; // msg being replied to
  const myReactions = new Map(); // msg key → emoji (sent from this panel)

  /** Stable key of a message ("false_<chat>_<id>" in WhatsApp's MsgKey.toString()). */
  const keyOf = (m) => {
    const id = m && m.id;
    if (!id) return '';
    let k = id._serialized || '';
    if (!k && typeof id.toString === 'function') k = id.toString();
    if (!k || k.startsWith('[object')) k = (id.fromMe ? 'true_' : 'false_') + (id.remote || '') + '_' + (id.id || '');
    return String(k);
  };
  const findMsg = (k) => {
    try {
      return chat.msgs.getModelsArray().find((m) => keyOf(m) === k) || null;
    } catch {
      return null;
    }
  };
  const isMine = (m) => !!(m && m.id && m.id.fromMe);

  // ---------- WhatsApp UI helpers (fail open) ----------
  function waToast(text) {
    try {
      const T = get('WAWebToastManager').ToastManager;
      const React = get('react');
      const Toast = get('WAWebToast.react').Toast;
      T.open(React.createElement(Toast, { msg: text }));
      return;
    } catch {
      /* fall back to our own line */
    }
    if (ui) {
      ui.toast.textContent = text;
      ui.toast.hidden = false;
      clearTimeout(ui.toastT);
      ui.toastT = setTimeout(() => (ui.toast.hidden = true), 2500);
    }
  }

  // ---------- message text ----------
  function richText(m) {
    const out = [];
    const walk = (v, depth) => {
      if (!v || depth > 6) return;
      if (Array.isArray(v)) return v.forEach((x) => walk(x, depth + 1));
      if (typeof v !== 'object') return;
      if (typeof v.text === 'string' && v.text.trim()) return void out.push(v.text);
      if (typeof v.code === 'string') return void out.push('```\n' + v.code + '\n```');
      for (const k of ['sections', 'view_model', 'primitive', 'primitives', 'fragments', 'items', 'content']) if (v[k]) walk(v[k], depth + 1);
    };
    try {
      walk(m.unifiedResponse && m.unifiedResponse.sections, 0);
      if (!out.length) walk(m.richResponse && m.richResponse.fragments, 0);
    } catch {
      /* unknown shape */
    }
    return out.join('\n\n').trim();
  }
  /** Plain text of a message (copy, reply preview). */
  function plainText(m) {
    if (!m) return '';
    if (m.type === 'rich_response') return richText(m);
    if (m.type === 'chat') return m.body || '';
    if (MEDIA[m.type]) return MEDIA[m.type] + (m.caption ? ' ' + m.caption : '');
    return typeof m.body === 'string' && m.body.length < 20000 ? m.body : '';
  }
  /** Small Markdown → HTML for Meta AI replies (input escaped first; only our own tags). */
  function md(src) {
    const inline = (s) =>
      esc(s)
        .replace(/`([^`\n]+)`/g, '<code class="wab-f-code">$1</code>')
        .replace(/\*\*([^*\n]+)\*\*|__([^_\n]+)__/g, (x, a, b) => `<strong>${a || b}</strong>`)
        .replace(/(^|[^\w*])\*([^*\s][^*\n]*?)\*(?!\w)/g, '$1<em>$2</em>')
        .replace(/(^|[^\w])_([^_\s][^_\n]*?)_(?!\w)/g, '$1<em>$2</em>')
        .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
        .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
        .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
    const parts = String(src).replace(/\r\n?/g, '\n').split(/```[^\n]*\n?/);
    return parts
      .map((p, i) => {
        if (i % 2 === 1) return `<pre class="wab-f-pre">${esc(p.replace(/\n$/, ''))}</pre>`;
        return p
          .split('\n')
          .map((l) => {
            let m2;
            if ((m2 = /^#{1,6}\s+(.*)$/.exec(l))) return `<span class="wab-f-h">${inline(m2[1])}</span>`;
            if ((m2 = /^\s*[-*•]\s+(.*)$/.exec(l))) return `<span class="wab-f-li"><span class="wab-f-bullet">•</span>${inline(m2[1])}</span>`;
            if ((m2 = /^\s*(\d{1,3})[.)]\s+(.*)$/.exec(l))) return `<span class="wab-f-li"><span class="wab-f-num">${m2[1]}.</span>${inline(m2[2])}</span>`;
            if ((m2 = /^>\s?(.*)$/.exec(l))) return `<span class="wab-f-quote">${inline(m2[1])}</span>`;
            return inline(l) + '<br>';
          })
          .join('')
          .replace(/(<br>)+$/, '');
      })
      .join('');
  }

  // ---------- build ----------
  function build(body) {
    body.innerHTML =
      '<div class="wab-mai-stage wab-wall">' +
      '<div class="wab-mai-list" role="log" aria-live="polite" aria-label="Meta AI conversation"></div>' +
      '<div class="wab-mai-thinking" hidden><span></span><span></span><span></span> Meta AI is thinking…</div>' +
      '<div class="wab-mai-menu" role="menu" hidden></div>' +
      '<div class="wab-mai-dialog" role="dialog" aria-modal="true" hidden></div>' +
      '<div class="wab-mai-toast" role="status" hidden></div>' +
      '</div>' +
      '<div class="wab-mai-reply" hidden><div class="wab-mai-reply-q"><strong></strong><span></span></div>' +
      `<button type="button" class="wab-ibtn wab-mai-reply-x" aria-label="Cancel reply">${icon('close', 20)}</button></div>` +
      '<form class="wab-mai-compose">' +
      '<div class="wab-mai-box"><textarea rows="1" placeholder="Ask Meta AI" aria-label="Message to Meta AI" data-autofocus></textarea></div>' +
      `<button type="submit" class="wab-mai-send" aria-label="Send" disabled>${icon('send', 24)}</button>` +
      '</form>' +
      '<p class="wab-mai-note">Messages are generated by AI from Meta and sent from your WhatsApp account.</p>';
    ui = {
      list: body.querySelector('.wab-mai-list'),
      input: body.querySelector('textarea'),
      send: body.querySelector('.wab-mai-send'),
      thinking: body.querySelector('.wab-mai-thinking'),
      form: body.querySelector('form'),
      menu: body.querySelector('.wab-mai-menu'),
      dialog: body.querySelector('.wab-mai-dialog'),
      toast: body.querySelector('.wab-mai-toast'),
      reply: body.querySelector('.wab-mai-reply'),
      stage: body.querySelector('.wab-mai-stage'),
    };
    const grow = () => {
      ui.input.style.height = 'auto';
      ui.input.style.height = Math.min(ui.input.scrollHeight, 140) + 'px';
      ui.send.disabled = !ui.input.value.trim();
    };
    ui.grow = grow;
    ui.input.addEventListener('input', grow);
    ui.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        submit();
      } else if (e.key === 'Escape' && replyTo) {
        e.preventDefault();
        setReply(null);
      }
    });
    ui.form.addEventListener('submit', (e) => {
      e.preventDefault();
      submit();
    });
    body.querySelector('.wab-mai-reply-x').addEventListener('click', () => setReply(null));
    ui.list.addEventListener('click', (e) => {
      const ex = e.target.closest('.wab-mai-ex');
      if (ex) {
        ui.input.value = ex.textContent;
        grow();
        ui.input.focus();
        return;
      }
      const more = e.target.closest('.wab-mai-more');
      if (more) {
        e.stopPropagation();
        openMenu(more.closest('.wab-mai-msg'), more);
      }
    });
    ui.list.addEventListener('contextmenu', (e) => {
      const row = e.target.closest('.wab-mai-msg');
      if (!row || window.getSelection().toString()) return; // keep the browser menu for selected text
      e.preventDefault();
      openMenu(row, row.querySelector('.wab-mai-more'));
    });
    ui.list.addEventListener('scroll', () => {
      closeMenu();
      if (ui.list.scrollTop < 40) loadEarlier();
    });
    ui.menu.addEventListener('click', onMenu);
    ui.dialog.addEventListener('click', onDialog);
    document.addEventListener('mousedown', (e) => {
      if (!ui.menu.hidden && !ui.menu.contains(e.target) && !e.target.closest('.wab-mai-more')) closeMenu();
    });
    body.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!ui.menu.hidden) (e.preventDefault(), closeMenu());
      else if (!ui.dialog.hidden) (e.preventDefault(), (ui.dialog.hidden = true));
    });
    const actions = document.querySelector(ACTIONS);
    if (actions && !actions.firstChild) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'wab-ibtn';
      b.title = 'Open as chat';
      b.setAttribute('aria-label', 'Open as chat');
      b.innerHTML = icon('openNew', 22);
      b.addEventListener('click', () => {
        try {
          if (chat && Cmd) Cmd.openChatBottom({ chat });
        } catch (err) {
          console.warn('[wab] open Meta AI chat failed', err);
        }
        window.postMessage({ source: 'wab', dir: 'to-ext', type: 'rpanel', panel: null }, location.origin);
      });
      actions.appendChild(b);
    }
  }

  // ---------- reply ----------
  function setReply(m) {
    replyTo = m;
    ui.reply.hidden = !m;
    if (m) {
      ui.reply.querySelector('strong').textContent = isMine(m) ? 'You' : 'Meta AI';
      ui.reply.querySelector('span').textContent = plainText(m).replace(/\s+/g, ' ').slice(0, 160);
      ui.input.focus();
    }
  }

  async function submit() {
    const text = ui.input.value.trim();
    if (!text || !chat || !sendMod) return;
    const quoted = replyTo;
    ui.input.value = '';
    ui.grow();
    setReply(null);
    waitingSince = Date.now();
    render(true);
    try {
      await sendMod.sendTextMsgToChat(chat, text, quoted ? { quotedMsg: quoted } : undefined);
    } catch (err) {
      console.warn('[wab] Meta AI send failed', err);
      waitingSince = 0;
      ui.input.value = text;
      ui.grow();
      waToast("Couldn't send the message");
    }
    render(true);
  }

  // ---------- message menu (like WhatsApp's: reactions tray + actions) ----------
  let menuKey = '';
  function openMenu(row, anchor) {
    if (!row) return;
    const m = findMsg(row.dataset.key);
    if (!m) return;
    menuKey = row.dataset.key;
    const bot = !isMine(m) && m.type === 'rich_response';
    const items = [
      ['reply', 'reply', 'Reply'],
      ['copy', 'copy', 'Copy'],
      ['react', 'mood', 'React'],
      ['star', 'star', m.star ? 'Unstar' : 'Star'],
      ...(bot ? [['good', 'thumbUp', 'Good response'], ['bad', 'thumbDown', 'Bad response']] : []),
      ['sep'],
      ['delete', 'delete', 'Delete'],
    ];
    const mine = myReactions.get(menuKey) || '';
    ui.menu.innerHTML =
      '<div class="wab-mai-tray" role="group" aria-label="React">' +
      REACTIONS.map((r) => `<button type="button" class="wab-mai-rx${r === mine ? ' on' : ''}" data-rx="${r}" aria-label="React ${r}">${r}</button>`).join('') +
      `<button type="button" class="wab-mai-rx wab-mai-rx-more" data-act="more-rx" aria-label="More reactions">${icon('add', 20)}</button>` +
      '</div>' +
      '<div class="wab-mai-items">' +
      items
        .map((it) => (it[0] === 'sep' ? '<hr>' : `<button type="button" role="menuitem" data-act="${it[0]}">${icon(it[1], 20)}<span>${it[2]}</span></button>`))
        .join('') +
      '</div>';
    ui.menu.hidden = false;
    const st = ui.stage.getBoundingClientRect();
    const a = (anchor || row).getBoundingClientRect();
    const mw = ui.menu.offsetWidth;
    const mh = ui.menu.offsetHeight;
    let left = isMine(m) ? a.right - st.left - mw : a.left - st.left;
    left = Math.max(8, Math.min(left, st.width - mw - 8));
    let top = a.bottom - st.top + 4;
    if (top + mh > st.height - 8) top = Math.max(8, a.top - st.top - mh - 4);
    ui.menu.style.left = left + 'px';
    ui.menu.style.top = top + 'px';
    const first = ui.menu.querySelector('[role="menuitem"]');
    if (first) first.focus({ preventScroll: true });
  }
  function closeMenu() {
    if (ui && !ui.menu.hidden) {
      ui.menu.hidden = true;
      menuKey = '';
    }
  }
  async function react(m, emoji) {
    const cur = myReactions.get(keyOf(m)) || '';
    const next = cur === emoji ? '' : emoji;
    try {
      await get('WAWebSendReactionMsgAction').sendReactionToMsg(m, next);
      if (next) myReactions.set(keyOf(m), next);
      else myReactions.delete(keyOf(m));
      render(false);
    } catch (err) {
      console.warn('[wab] reaction failed', err);
      waToast("Couldn't send the reaction");
    }
  }
  async function onMenu(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const m = findMsg(menuKey);
    if (!m) return closeMenu();
    if (b.dataset.rx) {
      closeMenu();
      return react(m, b.dataset.rx);
    }
    const act = b.dataset.act;
    if (act === 'more-rx' || act === 'react') {
      const tray = ui.menu.querySelector('.wab-mai-tray');
      tray.innerHTML = [...REACTIONS, ...MORE_REACTIONS].map((r) => `<button type="button" class="wab-mai-rx" data-rx="${r}" aria-label="React ${r}">${r}</button>`).join('');
      tray.classList.add('wab-mai-tray-all');
      return;
    }
    closeMenu();
    try {
      if (act === 'reply') setReply(m);
      else if (act === 'copy') {
        await navigator.clipboard.writeText(plainText(m));
        waToast('Message copied');
      } else if (act === 'star') {
        if (m.star) Cmd.sendUnstarMsgs(chat, [m]);
        else Cmd.sendStarMsgs(chat, [m]);
        setTimeout(() => render(false), 300);
      } else if (act === 'good') {
        const K = get('WAWebBotTypes').BotFeedbackKind;
        await get('WAWebSendBotFeedbackAction').sendBotFeedback(m, K.POSITIVE);
        waToast('Feedback submitted to Meta');
      } else if (act === 'bad') {
        const MM = get('WAWebModalManager').ModalManager;
        const React = get('react');
        const Modal = get('WAWebBotFeedbackModal.react');
        if (!MM || !React || typeof Modal !== 'function') throw new Error('feedback dialog not available');
        MM.open(
          React.createElement(Modal, {
            msg: m,
            onSubmit: (kind) => {
              get('WAWebSendBotFeedbackAction').sendBotFeedback(m, kind);
              waToast('Feedback submitted to Meta');
              MM.close();
            },
          })
        );
      } else if (act === 'delete') {
        ui.dialog.dataset.key = keyOf(m);
        ui.dialog.innerHTML =
          '<div class="wab-mai-dlg"><p>Delete message?</p>' +
          '<div class="wab-mai-dlg-acts"><button type="button" class="wab-btn" data-dlg="cancel">Cancel</button>' +
          '<button type="button" class="wab-btn wab-primary" data-dlg="delete">Delete for me</button></div></div>';
        ui.dialog.hidden = false;
        ui.dialog.querySelector('[data-dlg="delete"]').focus();
      }
    } catch (err) {
      console.warn('[wab] Meta AI action failed', act, err);
      waToast("This action isn't available here. Open Meta AI as a chat to use it.");
    }
  }
  function onDialog(e) {
    const b = e.target.closest('[data-dlg]');
    if (!b && e.target !== ui.dialog) return;
    const m = findMsg(ui.dialog.dataset.key);
    ui.dialog.hidden = true;
    if (!b || b.dataset.dlg !== 'delete' || !m) return;
    try {
      Cmd.sendDeleteMsgs(chat, { type: 'message', list: [m] }, false, null, null);
      setTimeout(() => render(false), 300);
    } catch (err) {
      console.warn('[wab] delete failed', err);
      waToast("Couldn't delete the message");
    }
  }

  // ---------- older messages ----------
  let loading = false;
  let noMore = false;
  async function loadEarlier() {
    if (loading || noMore || !chat || !loader) return;
    loading = true;
    const h = ui.list.scrollHeight;
    try {
      const got = await loader.loadEarlierMsgs({ chat, msgCollection: chat.msgs });
      if (!got || !got.length) noMore = true;
    } catch {
      noMore = true;
    }
    loading = false;
    render(false);
    ui.list.scrollTop = ui.list.scrollHeight - h; // keep the reading position
  }

  // ---------- render ----------
  function timeOf(t) {
    return t ? new Date(t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
  }
  function quoteHtml(m) {
    let q = null;
    try {
      q = m.quotedStanzaID ? chat.msgs.getModelsArray().find((x) => x.id && x.id.id === m.quotedStanzaID) : null;
    } catch {
      q = null;
    }
    const text = q ? plainText(q) : m.quotedMsg && typeof m.quotedMsg.body === 'string' ? m.quotedMsg.body : '';
    if (!q && !text) return '';
    const who = q ? (isMine(q) ? 'You' : 'Meta AI') : 'Meta AI';
    return `<div class="wab-mai-quote"><strong>${esc(who)}</strong><span>${esc(text.replace(/\s+/g, ' ').slice(0, 200))}</span></div>`;
  }
  function msgHtml(m) {
    const me = isMine(m);
    const type = m.type;
    if (type === 'notification_template' || type === 'e2e_notification' || type === 'gp2') {
      return '<p class="wab-mai-sys">Messages are generated by AI from Meta. Some may be inaccurate or inappropriate.</p>';
    }
    let body = '';
    if (type === 'chat') body = fmt(m.body || '');
    else if (type === 'rich_response') {
      const t = richText(m);
      body = t ? md(t) : '<span class="wab-mai-media">Meta AI is replying…</span>';
    } else if (MEDIA[type]) body = `<span class="wab-mai-media">${MEDIA[type]}</span>` + (m.caption ? '<br>' + fmt(m.caption) : '');
    else if (typeof m.body === 'string' && m.body && m.body.length < 20000 && !/^[A-Za-z0-9+/=]{200,}$/.test(m.body)) body = fmt(m.body);
    else body = '<span class="wab-mai-media">Message not shown here — open Meta AI as a chat</span>';
    const rx = myReactions.get(keyOf(m));
    return (
      `<div class="wab-mai-msg ${me ? 'wab-mai-out' : 'wab-mai-in'}${rx ? ' wab-mai-has-rx' : ''}" data-key="${esc(keyOf(m))}">` +
      `<div class="wab-mai-bubble" dir="auto">` +
      `<button type="button" class="wab-mai-more" aria-label="Message options" title="Message options">${icon('chevronDown', 20)}</button>` +
      quoteHtml(m) +
      `<div class="wab-mai-text">${body}<span class="wab-mai-time">${m.star ? icon('star', 12) : ''}${esc(timeOf(m.t))}</span></div>` +
      (rx ? `<span class="wab-mai-rxbadge" aria-label="Your reaction ${rx}">${rx}</span>` : '') +
      '</div></div>'
    );
  }

  function render(stick) {
    if (!ui || !shown) return;
    const atBottom = ui.list.scrollTop + ui.list.clientHeight >= ui.list.scrollHeight - 40;
    // don't wipe a selection the user is making
    const sel = window.getSelection();
    if (!stick && sel && !sel.isCollapsed && ui.list.contains(sel.anchorNode)) return void (renderPending = true);
    let msgs = [];
    try {
      msgs = chat ? chat.msgs.getModelsArray() : [];
    } catch {
      msgs = [];
    }
    const real = msgs.filter((m) => m.type !== 'notification_template' && m.type !== 'e2e_notification');
    let html = msgs.map(msgHtml).join('');
    if (!real.length) {
      html +=
        '<div class="wab-mai-empty"><p>Ask Meta AI anything. The chat you have open stays open.</p>' +
        EXAMPLES.map((x) => `<button type="button" class="wab-mai-ex">${esc(x)}</button>`).join('') +
        '</div>';
    }
    ui.list.innerHTML = html;
    const last = real[real.length - 1];
    if (waitingSince && last && !isMine(last) && last.t * 1000 >= waitingSince - 2000) waitingSince = 0;
    if (waitingSince && Date.now() - waitingSince > 60000) waitingSince = 0;
    ui.thinking.hidden = !waitingSince;
    if (menuKey && !findMsg(menuKey)) closeMenu();
    if (stick || atBottom) ui.list.scrollTop = ui.list.scrollHeight;
  }
  let renderPending = false;
  document.addEventListener('selectionchange', () => {
    if (renderPending && window.getSelection().isCollapsed) {
      renderPending = false;
      render(false);
    }
  });

  let renderTimer = 0;
  const scheduleRender = () => {
    if (renderTimer) return;
    renderTimer = setTimeout(() => {
      renderTimer = 0;
      render(false);
    }, 80);
  };

  function bind() {
    chat = Chat && Chat.get(META_ID);
    if (!chat || bound === chat) return;
    if (bound && bound.msgs && bound.msgs.off) bound.msgs.off('add remove change', scheduleRender);
    bound = chat;
    try {
      chat.msgs.on('add remove change', scheduleRender);
    } catch {
      /* render on open only */
    }
  }

  function show() {
    const body = document.querySelector(BODY);
    if (!body) return;
    bind();
    if (!ui || !body.contains(ui.list)) build(body);
    shown = true;
    noMore = false;
    render(true);
    if (chat && chat.msgs.length < 15) loadEarlier();
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const d = e.data;
    if (!d || d.source !== 'wab' || d.dir !== 'to-page' || d.type !== 'rpanel-state') return;
    if (d.panel === 'meta-ai') requestAnimationFrame(show);
    else {
      shown = false;
      closeMenu();
    }
  });

  // Meta AI opened as a normal chat in #main → our panel would show it twice; close ours
  function watchActive() {
    try {
      if (!Chat || typeof Chat.on !== 'function') return;
      Chat.on('change:active', (c) => {
        if (shown && c && c.active && c.id && c.id._serialized === META_ID) {
          window.postMessage({ source: 'wab', dir: 'to-ext', type: 'rpanel', panel: null }, location.origin);
        }
      });
    } catch {
      /* optional */
    }
  }

  const init = () => {
    const coll = get('WAWebCollections');
    Chat = coll && coll.Chat;
    sendMod = get('WAWebSendTextMsgChatAction');
    loader = get('WAWebChatLoadMessages');
    const cmd = get('WAWebCmd');
    Cmd = cmd && cmd.Cmd;
    const ok = !!(Chat && Chat.get(META_ID) && sendMod && typeof sendMod.sendTextMsgToChat === 'function');
    if (wab.reportStatus && !ok) wab.reportStatus('metaAiPanel', false, Chat && !Chat.get(META_ID) ? 'No Meta AI on this account' : "Can't find WhatsApp's send function");
    watchActive();
  };
  if (wab.wa && wab.wa.ready) wab.wa.ready.then(init, () => {});

  wab.metaAi = { show, render, richText, md }; // for tests / debugging
})();
