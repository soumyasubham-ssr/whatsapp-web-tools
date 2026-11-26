/* WhatsApp Web Tools — Editor style engine (isolated world; used on WhatsApp and LinkedIn). TASK-026.
 * Our own code (Post Formatter was studied, not copied).
 *
 *   window.__wabStyles = {
 *     FONTS, LISTS, EMOJI_LISTS,
 *     plain(text)                         every styled character back to plain text
 *     font(text, id)                      whole text in one Unicode font (toggle: same font again → plain)
 *     emphasis(text, kind, variant)       kind 'bold'|'italic'|'boldItalic'|'underline'|'strike'|'mono'|'code'|'quote';
 *                                         variant 'whatsapp'|'sans'|'serif' (bold/italic); toggles
 *     list(text, listId)                  prefix every line; same list again removes it
 *     caseOf(text, 'upper'|'lower'|'title'|'sentence')
 *     segments(text) / count(text)        grapheme clusters / { chars, words }
 *   }
 */
(() => {
  'use strict';
  if (window.__wabStyles) return;

  const A = 65;
  const a = 97;
  const ZERO = 48;
  const cp = (n) => String.fromCodePoint(n);

  // ---- Unicode fonts: upper/lower/digit start code points + exceptions (reserved holes) ----
  const MATH = [
    // id, name, upper, lower, digits, exceptions
    ['serifBold', 'Bold (serif)', 0x1d400, 0x1d41a, 0x1d7ce],
    ['serifItalic', 'Italic (serif)', 0x1d434, 0x1d44e, 0, { h: 0x210e }],
    ['serifBoldItalic', 'Bold italic (serif)', 0x1d468, 0x1d482, 0],
    ['sans', 'Sans-serif', 0x1d5a0, 0x1d5ba, 0x1d7e2],
    ['sansBold', 'Bold (sans)', 0x1d5d4, 0x1d5ee, 0x1d7ec],
    ['sansItalic', 'Italic (sans)', 0x1d608, 0x1d622, 0],
    ['sansBoldItalic', 'Bold italic (sans)', 0x1d63c, 0x1d656, 0],
    ['script', 'Script', 0x1d49c, 0x1d4b6, 0,
      { B: 0x212c, E: 0x2130, F: 0x2131, H: 0x210b, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211b, e: 0x212f, g: 0x210a, o: 0x2134 }],
    ['boldScript', 'Bold script', 0x1d4d0, 0x1d4ea, 0],
    ['fraktur', 'Fraktur', 0x1d504, 0x1d51e, 0, { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 }],
    ['boldFraktur', 'Bold Fraktur', 0x1d56c, 0x1d586, 0],
    ['doubleStruck', 'Double-struck', 0x1d538, 0x1d552, 0x1d7d8,
      { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 }],
    ['monospace', 'Monospace', 0x1d670, 0x1d68a, 0x1d7f6],
  ];
  const FWD = new Map(); // fontId -> Map(plainChar -> styled)
  const BACK = new Map(); // styled char -> { base, font }
  function addMap(id, pairs) {
    const m = FWD.get(id) || new Map();
    for (const [plain, styled] of pairs) {
      m.set(plain, styled);
      if (!BACK.has(styled)) BACK.set(styled, { base: plain, font: id });
    }
    FWD.set(id, m);
  }
  for (const [id, , up, low, dig, ex = {}] of MATH) {
    const pairs = [];
    for (let i = 0; i < 26; i++) {
      const U = cp(A + i);
      const L = cp(a + i);
      pairs.push([U, cp(ex[U] || up + i)], [L, cp(ex[L] || low + i)]);
    }
    if (dig) for (let i = 0; i < 10; i++) pairs.push([cp(ZERO + i), cp(dig + i)]);
    addMap(id, pairs);
  }
  // table fonts
  const SMALL_CAPS = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ';
  addMap('smallCaps', [...SMALL_CAPS].map((s, i) => [cp(a + i), s]));
  const bubble = [];
  for (let i = 0; i < 26; i++) bubble.push([cp(A + i), cp(0x24b6 + i)], [cp(a + i), cp(0x24d0 + i)]);
  bubble.push(['0', '⓪']);
  for (let i = 1; i < 10; i++) bubble.push([cp(ZERO + i), cp(0x2460 + i - 1)]);
  addMap('bubble', bubble);
  const blackBubble = [];
  for (let i = 0; i < 26; i++) blackBubble.push([cp(A + i), cp(0x1f150 + i)], [cp(a + i), cp(0x1f150 + i)]);
  blackBubble.push(['0', '⓿']);
  for (let i = 1; i < 10; i++) blackBubble.push([cp(ZERO + i), cp(0x278a + i - 1)]);
  addMap('blackBubble', blackBubble);
  const square = [];
  const blackSquare = [];
  for (let i = 0; i < 26; i++) {
    square.push([cp(A + i), cp(0x1f130 + i)], [cp(a + i), cp(0x1f130 + i)]);
    blackSquare.push([cp(A + i), cp(0x1f170 + i)], [cp(a + i), cp(0x1f170 + i)]);
  }
  addMap('square', square);
  addMap('blackSquare', blackSquare);
  const wide = [];
  for (let i = 0; i < 26; i++) wide.push([cp(A + i), cp(0xff21 + i)], [cp(a + i), cp(0xff41 + i)]);
  for (let i = 0; i < 10; i++) wide.push([cp(ZERO + i), cp(0xff10 + i)]);
  for (const ch of '!?.,:;()') wide.push([ch, cp(ch.charCodeAt(0) + 0xfee0)]);
  addMap('wide', wide);
  const UPSIDE = {
    a: 'ɐ', b: 'q', c: 'ɔ', d: 'p', e: 'ǝ', f: 'ɟ', g: 'ƃ', h: 'ɥ', i: 'ᴉ', j: 'ɾ', k: 'ʞ', l: 'l', m: 'ɯ', n: 'u', o: 'o', p: 'd',
    q: 'b', r: 'ɹ', s: 's', t: 'ʇ', u: 'n', v: 'ʌ', w: 'ʍ', x: 'x', y: 'ʎ', z: 'z', A: '∀', B: 'ꓭ', C: 'Ɔ', D: 'ꓷ', E: 'Ǝ',
    F: 'Ⅎ', G: '⅁', H: 'H', I: 'I', J: 'ſ', K: 'ꓘ', L: '˥', M: 'W', N: 'N', O: 'O', P: 'Ԁ', Q: 'Ό', R: 'ꓤ', S: 'S', T: '⊥',
    U: '∩', V: 'Λ', W: 'M', X: 'X', Y: '⅄', Z: 'Z', '1': 'Ɩ', '2': 'ᄅ', '3': 'Ɛ', '4': 'ㄣ', '5': 'ϛ', '6': '9', '7': 'ㄥ',
    '8': '8', '9': '6', '0': '0', '.': '˙', ',': "'", '?': '¿', '!': '¡', '"': '„', "'": ',', '(': ')', ')': '(', '[': ']',
    ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', _: '‾', '&': '⅋',
  };
  const UPSIDE_BACK = new Map();
  for (const [k, v] of Object.entries(UPSIDE)) if (k !== v && !/[a-zA-Z0-9]/.test(v)) UPSIDE_BACK.set(v, k);

  // combining-mark fonts
  const COMB = { underline: '̲', strike: '̶', slashed: '̸', doubleUnderline: '̳', overline: '̅' };
  const COMB_RE = /[̶̸̲̳̅]/g;

  const FONTS = [
    ...MATH.map(([id, name]) => ({ id, name })),
    { id: 'smallCaps', name: 'Small caps' },
    { id: 'bubble', name: 'Bubble' },
    { id: 'blackBubble', name: 'Black bubble' },
    { id: 'square', name: 'Square' },
    { id: 'blackSquare', name: 'Black square' },
    { id: 'wide', name: 'Wide' },
    { id: 'underline', name: 'Underline' },
    { id: 'doubleUnderline', name: 'Double underline' },
    { id: 'strike', name: 'Strikethrough' },
    { id: 'slashed', name: 'Slashed' },
    { id: 'overline', name: 'Overline' },
    { id: 'upsideDown', name: 'Upside down' },
  ];

  const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  const segments = (s) => (segmenter ? [...segmenter.segment(String(s))].map((x) => x.segment) : [...String(s)]);

  /** Plain text: styled letters back to ASCII, our combining marks removed. */
  function plain(text) {
    let out = '';
    for (const ch of String(text).replace(COMB_RE, '')) {
      const b = BACK.get(ch);
      out += b ? b.base : ch;
    }
    return out;
  }
  function fontOfChar(ch) {
    const b = BACK.get(ch);
    return b ? b.font : null;
  }
  /** The single font every letter of `text` uses, or null (mixed / plain). */
  function fontOf(text) {
    let f;
    for (const ch of String(text).replace(COMB_RE, '')) {
      if (!/[\p{L}\p{N}]/u.test(ch)) continue;
      const c = fontOfChar(ch);
      if (f === undefined) f = c;
      else if (f !== c) return null;
    }
    return f || null;
  }
  function mapFont(base, id) {
    if (COMB[id]) {
      return segments(base)
        .map((g) => (/\s/.test(g) ? g : g + COMB[id]))
        .join('');
    }
    if (id === 'upsideDown') return [...base].map((c) => UPSIDE[c] || c).reverse().join('');
    const m = FWD.get(id);
    if (!m) return base;
    let out = '';
    for (const ch of base) out += m.get(ch) || ch;
    return out;
  }
  function hasComb(text, id) {
    const mark = COMB[id];
    const gs = segments(text).filter((g) => !/\s/.test(g));
    return gs.length > 0 && gs.every((g) => g.includes(mark));
  }

  /** Whole text in one font; same font again (or 'plain') → plain text. */
  function font(text, id) {
    if (id === 'plain') return plain(text);
    if (COMB[id]) {
      const stripped = String(text).split(COMB[id]).join('');
      return hasComb(text, id) ? stripped : mapFont(stripped, id);
    }
    if (id === 'upsideDown') {
      const back = [...String(text)].reverse().map((c) => UPSIDE_BACK.get(c) || c).join('');
      const looksUpside = [...String(text)].some((c) => UPSIDE_BACK.has(c));
      return looksUpside ? back : mapFont(plain(text), id);
    }
    if (fontOf(text) === id) return plain(text);
    return mapFont(plain(text), id);
  }

  // ---- bold / italic with sans or serif variants (compose: bold on italic → bold italic) ----
  const FAMILY = {
    sans: { '': null, b: 'sansBold', i: 'sansItalic', bi: 'sansBoldItalic' },
    serif: { '': null, b: 'serifBold', i: 'serifItalic', bi: 'serifBoldItalic' },
  };
  const FLAGS = {};
  for (const [fam, m] of Object.entries(FAMILY)) for (const [fl, id] of Object.entries(m)) if (id) FLAGS[id] = { fam, fl };

  function toggleUnicode(text, kind, fam) {
    // each letter keeps its own other flag: bold on italic letters → bold italic
    const want = kind === 'bold' ? 'b' : kind === 'italic' ? 'i' : 'bi';
    const letters = [...String(text)].filter((c) => /[\p{L}\p{N}]/u.test(plain(c)));
    const has = (c) => {
      const f = FLAGS[fontOfChar(c)];
      if (!f) return false;
      return want === 'bi' ? f.fl === 'bi' : f.fl.includes(want);
    };
    const allHave = letters.length > 0 && letters.every(has);
    let out = '';
    for (const ch of String(text)) {
      const base = plain(ch);
      if (base === ch && !BACK.has(ch) && !/[A-Za-z0-9]/.test(ch)) {
        out += ch;
        continue;
      }
      const cur = FLAGS[fontOfChar(ch)];
      let fl = cur ? cur.fl : '';
      if (want === 'bi') fl = allHave ? '' : 'bi';
      else if (allHave) fl = fl.replace(want, '');
      else if (!fl.includes(want)) fl = want === 'b' ? 'b' + fl : fl + 'i';
      fl = fl === 'ib' ? 'bi' : fl;
      const id = FAMILY[fam][fl];
      out += id ? mapFont(base, id) : base;
    }
    return out;
  }

  // ---- WhatsApp markers ----
  const MARK = { bold: ['*', '*'], italic: ['_', '_'], boldItalic: ['*_', '_*'], strike: ['~', '~'], mono: ['```', '```'], code: ['`', '`'] };
  function wrapLines(text, open, close) {
    const lines = String(text).split('\n');
    const content = lines.filter((l) => l.trim());
    const isWrapped = (l) => {
      const t = l.trim();
      return t.length > open.length + close.length && t.startsWith(open) && t.endsWith(close);
    };
    const unwrap = content.length > 0 && content.every(isWrapped);
    return lines
      .map((l) => {
        if (!l.trim()) return l;
        const lead = l.match(/^\s*/)[0];
        const trail = l.match(/\s*$/)[0];
        const core = l.trim();
        // keep list / quote prefixes outside the markers
        const pm = core.match(/^((?:>\s?)|(?:[-*•◦–→➜↪›▸▶✓✗☐☑★☆◆❖▪○✅🔹👉🔥🚀⭐💡📌]\s)|(?:\d{1,3}\.\s)|(?:[a-z]\.\s))?(.*)$/u);
        const pre = (pm && pm[1]) || '';
        const body = pm ? pm[2] : core;
        if (unwrap) return lead + pre + body.slice(open.length, body.length - close.length) + trail;
        return lead + pre + open + body + close + trail;
      })
      .join('\n');
  }
  function wrapUnwrapped(text, open, close) {
    // whole-line check failed (e.g. prefix inside) → plain wrap/unwrap of the full selection
    const t = String(text);
    if (t.startsWith(open) && t.endsWith(close) && t.length > open.length + close.length) return t.slice(open.length, t.length - close.length);
    return wrapLines(t, open, close);
  }

  function emphasis(text, kind, variant = 'whatsapp') {
    if (kind === 'underline') return font(text, 'underline');
    if (kind === 'quote') {
      const lines = String(text).split('\n');
      const all = lines.filter((l) => l.trim()).every((l) => /^>\s?/.test(l));
      return lines.map((l) => (!l.trim() ? l : all ? l.replace(/^>\s?/, '') : '> ' + l)).join('\n');
    }
    if (kind === 'mono') {
      const t = String(text);
      if (t.startsWith('```') && t.endsWith('```') && t.length > 6) return t.slice(3, -3);
      return '```' + t + '```';
    }
    if (kind === 'code') return wrapUnwrapped(text, '`', '`');
    if (kind === 'strike') return variant === 'unicode' ? font(text, 'strike') : wrapUnwrapped(text, '~', '~');
    if (variant === 'whatsapp') {
      const [o, c] = MARK[kind];
      return wrapUnwrapped(text, o, c);
    }
    return toggleUnicode(text, kind, variant === 'serif' ? 'serif' : 'sans');
  }

  // ---- lists ----
  const LISTS = [
    { id: 'bullet', name: 'Bullet', p: '• ' },
    { id: 'whiteBullet', name: 'White bullet', p: '◦ ' },
    { id: 'dash', name: 'Dash', p: '– ' },
    { id: 'waBullet', name: 'WhatsApp bullet', p: '- ' },
    { id: 'numbered', name: 'Numbered', p: (i) => `${i + 1}. ` },
    { id: 'lettered', name: 'Lettered', p: (i) => `${String.fromCharCode(97 + (i % 26))}. ` },
    { id: 'arrow', name: 'Arrow', p: '→ ' },
    { id: 'rightArrow', name: 'Right arrow', p: '➜ ' },
    { id: 'curvedArrow', name: 'Curved arrow', p: '↪ ' },
    { id: 'chevron', name: 'Chevron', p: '› ' },
    { id: 'pointer', name: 'Pointer', p: '▸ ' },
    { id: 'triangle', name: 'Triangle', p: '▶ ' },
    { id: 'check', name: 'Check', p: '✓ ' },
    { id: 'cross', name: 'Cross', p: '✗ ' },
    { id: 'checkbox', name: 'Checkbox', p: '☐ ' },
    { id: 'checkedBox', name: 'Checked box', p: '☑ ' },
    { id: 'star', name: 'Star', p: '★ ' },
    { id: 'hollowStar', name: 'Hollow star', p: '☆ ' },
    { id: 'diamond', name: 'Diamond', p: '◆ ' },
    { id: 'rhombus', name: 'Rhombus', p: '❖ ' },
    { id: 'square', name: 'Square', p: '▪ ' },
    { id: 'circle', name: 'Circle', p: '○ ' },
  ];
  const EMOJI_LISTS = [
    ['done', 'Done', '✅'], ['blueDot', 'Blue dot', '🔹'], ['pointing', 'Pointing', '👉'], ['fire', 'Fire', '🔥'],
    ['rocket', 'Rocket', '🚀'], ['star', 'Star', '⭐'], ['idea', 'Idea', '💡'], ['pin', 'Pin', '📌'],
    ['sparkles', 'Sparkles', '✨'], ['target', 'Target', '🎯'], ['chart', 'Chart', '📈'], ['growth', 'Growth', '🌱'],
    ['trophy', 'Trophy', '🏆'], ['medal', 'Medal', '🏅'], ['goldMedal', 'Gold medal', '🥇'], ['gem', 'Gem', '💎'],
    ['heart', 'Heart', '❤️'], ['clap', 'Clap', '👏'], ['strength', 'Strength', '💪'], ['brain', 'Brain', '🧠'],
    ['book', 'Book', '📚'], ['note', 'Note', '📝'], ['calendar', 'Calendar', '📅'], ['clock', 'Clock', '⏰'],
    ['key', 'Key', '🔑'], ['lightning', 'Lightning', '⚡'], ['location', 'Location', '📍'], ['money', 'Money', '💰'],
    ['handshake', 'Handshake', '🤝'], ['party', 'Party', '🎉'], ['person', 'Person', '👤'], ['speech', 'Speech', '💬'],
    ['warning', 'Warning', '⚠️'], ['no', 'No', '❌'], ['wrench', 'Wrench', '🔧'], ['cycle', 'Cycle', '🔄'],
    ['play', 'Play', '▶️'], ['arrowRight', 'Arrow right', '➡️'], ['greenDot', 'Green dot', '🟢'], ['redDot', 'Red dot', '🔴'],
    ['glowStar', 'Glow star', '🌟'],
    ['numberedEmoji', 'Numbered', (i) => ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'][i] || `${i + 1}.`],
  ].map(([id, name, e]) => ({ id: 'e-' + id, name, p: typeof e === 'function' ? (i) => e(i) + ' ' : e + ' ', emoji: true }));
  const ALL_LISTS = [...LISTS, ...EMOJI_LISTS];

  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fixedPrefixes = ALL_LISTS.filter((l) => typeof l.p === 'string').map((l) => escRe(l.p));
  const PREFIX_RE = new RegExp(`^(?:${fixedPrefixes.join('|')}|\\d{1,3}\\.\\s|[a-z]\\.\\s|(?:[0-9]\\uFE0F\\u20E3|🔟)\\s)`, 'u');
  function listOfLine(line) {
    for (const l of ALL_LISTS) {
      if (typeof l.p === 'string' && line.startsWith(l.p)) return l.id;
    }
    if (/^\d{1,3}\.\s/.test(line)) return 'numbered';
    if (/^[a-z]\.\s/.test(line)) return 'lettered';
    if (/^(?:[0-9]️⃣|🔟)\s/u.test(line)) return 'e-numberedEmoji';
    return null;
  }
  function list(text, listId) {
    const l = ALL_LISTS.find((x) => x.id === listId);
    if (!l) return text;
    const lines = String(text).split('\n');
    const filled = lines.filter((x) => x.trim());
    const same = filled.length > 0 && filled.every((x) => listOfLine(x.trimStart()) === listId);
    let i = 0;
    return lines
      .map((line) => {
        if (!line.trim()) return line;
        const lead = line.match(/^\s*/)[0];
        const body = line.trimStart().replace(PREFIX_RE, '');
        if (same) return lead + body;
        const p = typeof l.p === 'function' ? l.p(i) : l.p;
        i++;
        return lead + p + body;
      })
      .join('\n');
  }

  // ---- case: change the letters, keep each letter's font ----
  function caseOf(text, mode) {
    const chars = [...String(text)];
    const info = chars.map((ch) => {
      const b = BACK.get(ch);
      return b ? { base: b.base, font: b.font } : { base: ch, font: null };
    });
    let base = info.map((x) => x.base).join('');
    if (mode === 'upper') base = base.toUpperCase();
    else if (mode === 'lower') base = base.toLowerCase();
    else if (mode === 'title') base = base.toLowerCase().replace(/(^|[\s\-("'“‘])(\p{L})/gu, (m, p, c) => p + c.toUpperCase());
    else if (mode === 'sentence') base = base.toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (m, p, c) => p + c.toUpperCase());
    const out = [...base];
    if (out.length !== info.length) return base; // length changed (e.g. ß → SS): plain
    return out.map((c, k) => (info[k].font ? mapFont(c, info[k].font) : c)).join('');
  }

  function count(text) {
    const t = String(text);
    const chars = segments(t).length;
    const words = (plain(t).match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu) || []).length;
    return { chars, words };
  }

  window.__wabStyles = { FONTS, LISTS, EMOJI_LISTS, plain, font, fontOf, emphasis, list, caseOf, segments, count, mapFont };
})();
