/* WhatsApp Web Tools — post previews + LinkedIn hook check (isolated world; WhatsApp and LinkedIn). TASK-026.
 *
 *   window.__wabPreviews = {
 *     PLATFORMS                              [{ id, name, limit }]
 *     cutAt(text, device)                    index where LinkedIn's feed shows "…more" (-1: whole post fits)
 *     hookCheck(text, device)                { checks:[{ id, ok, title, hint, na }], passed, total, verdict, cutChars, noCut }
 *     html(platform, text, opts)             preview markup; opts { device, expanded, fold, hook, dark }
 *   }
 * Clicks: elements with data-wab-act="li-more" | "li-less" | "li-device:<desktop|mobile>" — the caller re-renders.
 * LinkedIn cut values are approximations of what the feed shows (desktop ≈ 210 characters or 3 lines,
 * phone ≈ 140 characters or 3 lines); LinkedIn does not publish them.
 */
(() => {
  'use strict';
  if (window.__wabPreviews) return;

  const S = () => window.__wabStyles;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const segs = (t) => (S() ? S().segments(t) : [...String(t)]);
  const plain = (t) => (S() ? S().plain(t) : String(t));

  const PLATFORMS = [
    { id: 'whatsapp', name: 'WhatsApp', limit: 65536 },
    { id: 'linkedin', name: 'LinkedIn', limit: 3000 },
    { id: 'x', name: 'X', limit: 280 },
    { id: 'threads', name: 'Threads', limit: 500 },
    { id: 'facebook', name: 'Facebook', limit: 63206 },
  ];
  const CUT = { desktop: { chars: 210, lines: 3 }, mobile: { chars: 140, lines: 3 } };
  const OPENING_MAX = 70;
  const CLICHE = /^\s*(i['’]?m |i am |we['’]?re |we are )?(so |very |super |really )?(excited|thrilled|happy|pleased|proud|delighted|humbled|honou?red)\s+(to\s+)?(share|announce|say|tell|join|be)/i;

  /** Character index (in UTF-16 units) where the feed cuts, or -1 when everything shows. */
  function cutAt(text, device = 'desktop') {
    const t = String(text || '');
    const c = CUT[device] || CUT.desktop;
    // by lines
    let lineCut = -1;
    let nl = -1;
    for (let i = 0; i < c.lines; i++) {
      nl = t.indexOf('\n', nl + 1);
      if (nl < 0) break;
      if (i === c.lines - 1) lineCut = nl;
    }
    // by characters (graphemes)
    let charCut = -1;
    const g = segs(t);
    if (g.length > c.chars) charCut = g.slice(0, c.chars).join('').length;
    const cuts = [lineCut, charCut].filter((x) => x >= 0);
    if (!cuts.length) return -1;
    const at = Math.min(...cuts);
    return t.slice(at).trim() ? at : -1;
  }

  function hookCheck(text, device = 'mobile') {
    const t = String(text || '');
    const lines = t.split('\n');
    const opening = (lines.find((l) => l.trim()) || '').trim();
    const op = plain(opening);
    const cut = cutAt(t, device);
    const noCut = cut < 0;
    const before = noCut ? t : t.slice(0, cut);
    const firstPara = t.trim().split(/\n\s*\n/)[0] || '';
    const mobileCut = cutAt(firstPara, 'mobile');
    const checks = [
      { id: 'words', title: 'Opening should start with words, not a hashtag or link', hint: 'Start with words, not a hashtag, link or emoji. The first line is what makes people stop scrolling.', ok: /^[\p{L}\p{N}"'“‘(]/u.test(op) && !/^(https?:|www\.)/i.test(op) },
      { id: 'cliche', title: 'Opening should skip clichés like “Excited to share”', hint: 'Openers like “I’m excited to announce” get scrolled past. Lead with the news or the result.', ok: !CLICHE.test(op) },
      { id: 'length', title: `Opening line should be under ${OPENING_MAX} characters`, hint: 'A short first line reads at a glance, even on a phone.', ok: segs(opening).length > 0 && segs(opening).length <= OPENING_MAX },
      { id: 'visible', title: 'First paragraph should fit before “…more” on phones', hint: `Phones show only about ${CUT.mobile.chars} characters before “…more”, so a long first paragraph gets cut off.`, ok: mobileCut < 0, na: noCut },
      { id: 'room', title: 'Opening should be on its own line', hint: 'Add a line break after the first line so the cut lands on a pause.', ok: lines.filter((l) => l.trim()).length > 1 && /\n/.test(t.trim()) },
      { id: 'link', title: 'Links should go after the cut', hint: 'A link in the first lines sends readers away before they expand the post.', ok: !/(https?:\/\/|www\.)/i.test(before), na: noCut },
      { id: 'hashtags', title: 'Hashtags should go after the cut', hint: 'Move hashtags to the end. The first lines are your most valuable space.', ok: !/(^|\s)#[\p{L}\p{N}_]+/u.test(plain(before)), na: noCut },
    ];
    const live = checks.filter((c) => !c.na);
    const passed = live.filter((c) => c.ok).length;
    const total = live.length;
    const verdict = !t.trim() ? '' : passed === total ? 'Ready to post' : total - passed <= 1 ? 'Almost there' : 'Needs work';
    return { checks, passed, total, verdict, noCut, cutChars: noCut ? segs(t).length : segs(before).length };
  }

  function textHtml(t) {
    return esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<span class="wab-pv-link">$1</span>').replace(/(^|\s)(#[\p{L}\p{N}_]+)/gu, '$1<span class="wab-pv-link">$2</span>');
  }

  function linkedin(text, o) {
    const device = o.device === 'mobile' ? 'mobile' : 'desktop';
    const t = String(text || '');
    const cut = cutAt(t, device);
    let body;
    if (!t.trim()) body = '<span class="wab-pv-ph">Write some text to see the preview</span>';
    else if (cut < 0) body = textHtml(t);
    else if (!o.expanded) body = textHtml(t.slice(0, cut).replace(/\s+$/, '')) + '<button type="button" class="wab-pv-more" data-wab-act="li-more">…more</button>';
    else if (o.fold)
      body =
        textHtml(t.slice(0, cut)) +
        '<span class="wab-pv-fold" title="Readers see the text up to here before they tap “…more”"></span>' +
        `<span class="wab-pv-after">${textHtml(t.slice(cut))}</span>` +
        '<button type="button" class="wab-pv-more" data-wab-act="li-less">Show less</button>';
    else body = textHtml(t) + '<button type="button" class="wab-pv-more" data-wab-act="li-less">Show less</button>';

    let hook = '';
    if (o.hook && t.trim()) {
      const h = hookCheck(t, device);
      const cls = h.verdict === 'Ready to post' ? 'good' : h.verdict === 'Almost there' ? 'mid' : 'bad';
      hook =
        `<div class="wab-hook" aria-label="${h.passed} of ${h.total} hook checks passed">` +
        `<div class="wab-hook-head"><strong>Hook check</strong><span class="wab-hook-verdict wab-hook-${cls}">${h.verdict} · ${h.passed}/${h.total}</span></div>` +
        `<p class="wab-hook-sub">${h.noCut ? 'Whole post visible. The whole post shows without “…more”, so the cut checks don’t apply.' : `${h.cutChars} characters before “…more” on ${device === 'mobile' ? 'phones' : 'desktop'}`}</p>` +
        '<ul>' +
        h.checks
          .filter((c) => !c.na)
          .map((c) => `<li class="${c.ok ? 'ok' : 'no'}"><span class="wab-hook-mark" aria-hidden="true">${c.ok ? '✓' : '!'}</span><span><span class="wab-hook-t">${esc(c.title)}</span>${c.ok ? '' : `<span class="wab-hook-h">${esc(c.hint)}</span>`}</span></li>`)
          .join('') +
        '</ul></div>';
    }
    return (
      `<div class="wab-pv-devices" role="group" aria-label="Preview size">` +
      `<button type="button" class="wab-pv-dev${device === 'desktop' ? ' on' : ''}" data-wab-act="li-device:desktop" aria-pressed="${device === 'desktop'}">Desktop</button>` +
      `<button type="button" class="wab-pv-dev${device === 'mobile' ? ' on' : ''}" data-wab-act="li-device:mobile" aria-pressed="${device === 'mobile'}">Mobile</button></div>` +
      `<div class="wab-pv-card wab-pv-li wab-pv-${device}">` +
      '<div class="wab-pv-head"><span class="wab-pv-av" aria-hidden="true"></span><span class="wab-pv-who"><strong>You</strong><span>Your headline</span><span>Now · 🌐</span></span></div>' +
      `<div class="wab-pv-text" dir="auto">${body}</div>` +
      '<div class="wab-pv-acts"><span>👍 Like</span><span>💬 Comment</span><span>🔁 Repost</span><span>➤ Send</span></div>' +
      `</div>${hook}`
    );
  }

  function simple(p, text) {
    const t = String(text || '');
    const g = segs(t);
    const over = g.length > p.limit;
    const okPart = over ? g.slice(0, p.limit).join('') : t;
    const extra = over ? g.slice(p.limit).join('') : '';
    const handle = { x: '@you', threads: 'you', facebook: 'Public' }[p.id] || '';
    return (
      `<div class="wab-pv-card wab-pv-${p.id}">` +
      `<div class="wab-pv-head"><span class="wab-pv-av" aria-hidden="true"></span><span class="wab-pv-who"><strong>You</strong><span>${esc(handle)} · now</span></span></div>` +
      `<div class="wab-pv-text" dir="auto">${t.trim() ? textHtml(okPart) + (extra ? `<mark class="wab-pv-over">${esc(extra)}</mark>` : '') : '<span class="wab-pv-ph">Write some text to see the preview</span>'}</div>` +
      `<div class="wab-pv-count${over ? ' over' : ''}">${g.length.toLocaleString()} / ${p.limit.toLocaleString()}${over ? ` · ${(g.length - p.limit).toLocaleString()} over the limit` : ''}</div>` +
      '</div>'
    );
  }

  function whatsapp(text) {
    const t = String(text || '');
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const body = t.trim() ? (window.__wabFormat ? window.__wabFormat.toHtml(t) : esc(t)) : '<span class="wab-pv-ph">Write some text to see the preview</span>';
    return (
      '<div class="wab-pv-wa wab-wall">' +
      `<div class="wab-pv-bubble" dir="auto">${body}<span class="wab-pv-meta">${esc(now)} <span class="wab-pv-ticks" aria-label="Read">✓✓</span></span></div>` +
      '</div>'
    );
  }

  // WhatsApp markers are plain symbols everywhere else
  const WA_MARKS = /(^|[\s(])([*_~])(?!\s)[^\n]*?[^\s]\2(?=$|[\s).,!?:;])|```/m;
  const hint = (t) =>
    WA_MARKS.test(String(t || ''))
      ? '<p class="wab-pv-hintline">WhatsApp formatting (*bold*, _italic_) shows as plain symbols here. Use the Sans or Serif styles for other sites.</p>'
      : '';

  function html(platform, text, opts = {}) {
    if (platform === 'whatsapp') return whatsapp(text);
    if (platform === 'linkedin') return hint(text) + linkedin(text, opts);
    const p = PLATFORMS.find((x) => x.id === platform);
    return p ? hint(text) + simple(p, text) : '';
  }

  window.__wabPreviews = { PLATFORMS, CUT, cutAt, hookCheck, html };
})();
