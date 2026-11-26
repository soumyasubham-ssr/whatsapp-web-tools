/* WhatsApp Web Tools — WhatsApp text formatting → safe HTML (TASK-026).
 * Loaded in BOTH worlds (each gets its own copy): page/meta-ai.js (MAIN) renders Meta AI
 * replies, editor/editor.js (isolated) renders the WhatsApp bubble preview.
 *
 *   window.__wabFormat.toHtml(text) → HTML string (input is escaped first; only our tags)
 *
 * Rules as WhatsApp applies them: *bold* _italic_ ~strike~ ```monospace``` `inline code`,
 * "> " quote, "- " / "* " bulleted and "1. " numbered lines. Inline markers only count at
 * word edges and never with a space just inside the marker ("* x *" stays as typed).
 */
(() => {
  'use strict';
  if (window.__wabFormat) return;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // '>' / '<' = edges of our own tags from an earlier pass (the input is escaped first)
  const EDGE_L = '(^|[\\s([{"\'.,;:!?\\->])';
  const EDGE_R = '(?=$|[\\s)\\]}"\'.,;:!?\\-<])';
  const inlineRe = (m) => new RegExp(`${EDGE_L}${m}(?!\\s)([^\\n]*?[^\\s])${m}${EDGE_R}`, 'g');
  const RE = { b: inlineRe('\\*'), i: inlineRe('_'), s: inlineRe('~') };
  const URL_RE = /\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]}'"]/g;

  function inline(raw) {
    // `code` first: nothing inside it is formatted
    const parts = [];
    let last = 0;
    raw.replace(/`([^`\n]+)`/g, (m, code, at) => {
      parts.push({ t: raw.slice(last, at) }, { code });
      last = at + m.length;
      return m;
    });
    parts.push({ t: raw.slice(last) });
    return parts
      .map((p) => {
        if (p.code != null) return `<code class="wab-f-code">${esc(p.code)}</code>`;
        let h = esc(p.t);
        h = h.replace(URL_RE, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
        for (let n = 0; n < 3; n++) {
          // nested styles (e.g. *_bold italic_*) → a few passes
          h = h
            .replace(RE.b, '$1<strong>$2</strong>')
            .replace(RE.i, '$1<em>$2</em>')
            .replace(RE.s, '$1<s>$2</s>');
        }
        return h;
      })
      .join('');
  }

  function toHtml(text) {
    const src = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
    const out = [];
    // ```monospace``` blocks may span lines
    const blocks = src.split(/```/);
    for (let k = 0; k < blocks.length; k++) {
      const seg = blocks[k];
      if (k % 2 === 1 && k < blocks.length - 1) {
        out.push(`<span class="wab-f-mono">${esc(seg)}</span>`);
        continue;
      }
      const piece = k % 2 === 1 ? '```' + seg : seg; // unmatched opener stays as typed
      const lines = piece.split('\n');
      lines.forEach((line, idx) => {
        let m;
        if (line.startsWith('>')) out.push(`<span class="wab-f-quote">${inline(line.replace(/^>\s?/, ''))}</span>`);
        else if ((m = /^([-*•])\s+(.*)$/.exec(line))) out.push(`<span class="wab-f-li"><span class="wab-f-bullet">•</span>${inline(m[2])}</span>`);
        else if ((m = /^(\d{1,3})\.\s+(.*)$/.exec(line))) out.push(`<span class="wab-f-li"><span class="wab-f-num">${m[1]}.</span>${inline(m[2])}</span>`);
        else out.push(inline(line) + (idx < lines.length - 1 ? '<br>' : ''));
      });
    }
    return out.join('');
  }

  window.__wabFormat = { toHtml, esc };
})();
