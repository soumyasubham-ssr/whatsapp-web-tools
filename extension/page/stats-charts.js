/* WhatsApp Web Tools — F30 Stats: our own SVG charts (MAIN world, no library). TASK-027.
 *
 * Every function returns an HTML string. Colours come from CSS variables set in stats.css
 * (light and dark theme), so a theme switch re-colours charts without re-rendering.
 * Interactive marks carry `data-tip` (tooltip text) and `tabindex="0"`; page/stats.js shows
 * the tooltip on hover and focus. Marks of one column / segment share `data-slot`, so the
 * hovered one can be highlighted (TASK-028 C). Each chart has an aria-label summary for screen readers.
 *
 *   wab.statsCharts.columns({ labels, series:[{ name, values, cls }], stacked, height, width, title })
 *     (width = the card's real width in px, so text isn't stretched; narrower cards scale evenly)
 *   wab.statsCharts.donut({ items:[{ label, value }], title, center, unit? })
 *   wab.statsCharts.bars({ items:[{ label, value, sub?, id? }], max?, title, unit })   (HTML bar list)
 *   wab.statsCharts.heatmap({ grid: number[7][24], title })   (rows Mon…Sun, columns 0–23 h)
 *   wab.statsCharts.fmt(n)   number with thousands separators
 */
(() => {
  'use strict';
  const wab = (typeof window !== 'undefined' ? (window.__wab = window.__wab || {}) : (globalThis.__wab = globalThis.__wab || {}));
  if (wab.statsCharts) return;

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const fmt = (n) => (Number.isFinite(n) ? Math.round(n).toLocaleString() : '—');
  const PALETTE = 8; // .wab-st-c0 … .wab-st-c7 in stats.css

  /** A rounded "nice" upper bound for an axis. */
  function niceMax(v) {
    if (!(v > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }

  function empty(text) {
    return `<div class="wab-st-empty">${esc(text || 'No data in this range')}</div>`;
  }

  /**
   * Vertical columns (one or more series, stacked or side by side).
   * labels: x labels; series[i].values: numbers per label.
   */
  function columns({ labels, series, stacked = true, height = 180, width = 640, title = '', unit = 'messages', tickEvery = 0 }) {
    const n = labels.length;
    const totals = labels.map((_, i) => series.reduce((s, se) => s + (se.values[i] || 0), 0));
    const sum = totals.reduce((a, b) => a + b, 0);
    if (!n || !sum) return empty();
    const max = niceMax(stacked ? Math.max(...totals) : Math.max(...series.flatMap((s) => s.values)));
    const W = Math.max(280, Math.round(width));
    const H = height;
    const padL = 40;
    const padB = 22;
    const padT = 8;
    const iw = W - padL - 6;
    const ih = H - padB - padT;
    const slot = iw / n;
    const bw = Math.max(1, Math.min(28, slot * (stacked ? 0.7 : 0.8)));
    const y = (v) => padT + ih - (v / max) * ih;
    const out = [];
    // grid + y ticks
    for (let k = 0; k <= 4; k++) {
      const v = (max / 4) * k;
      const yy = y(v);
      out.push(`<line class="wab-st-gl" x1="${padL}" x2="${W - 6}" y1="${yy}" y2="${yy}"/>`);
      out.push(`<text class="wab-st-axis" x="${padL - 6}" y="${yy + 4}" text-anchor="end">${esc(short(v))}</text>`);
    }
    const every = tickEvery || Math.max(1, Math.ceil(n / Math.max(4, Math.floor(W / 80))));
    for (let i = 0; i < n; i++) {
      const x = padL + slot * i + (slot - bw) / 2;
      let base = 0;
      const parts = [];
      series.forEach((se, si) => {
        const v = se.values[i] || 0;
        if (!v) return;
        if (stacked) {
          const y1 = y(base + v);
          const y0 = y(base);
          out.push(`<rect class="wab-st-mark ${se.cls || 'wab-st-c' + si}" data-slot="${i}" x="${x}" y="${y1}" width="${bw}" height="${Math.max(0.5, y0 - y1)}" rx="${Math.min(3, bw / 3)}"/>`);
          base += v;
        } else {
          const w = bw / series.length;
          const y1 = y(v);
          out.push(`<rect class="wab-st-mark ${se.cls || 'wab-st-c' + si}" data-slot="${i}" x="${x + w * si}" y="${y1}" width="${w}" height="${Math.max(0.5, y(0) - y1)}" rx="2"/>`);
        }
      });
      // TASK-028 C: every series with its value, then the total ("Tue · Sent 12 · Received 30 · Total 42 messages")
      if (series.length > 1) series.forEach((se) => parts.push(`${se.name} ${fmt(se.values[i] || 0)}`));
      const tip = series.length > 1 ? `${labels[i]} · ${parts.join(' · ')} · Total ${fmt(totals[i])} ${unit}` : `${labels[i]} · ${fmt(totals[i])} ${unit}`;
      // a full-height transparent hit area makes thin bars easy to point at and focus
      out.push(`<rect class="wab-st-hit" data-slot="${i}" x="${padL + slot * i}" y="${padT}" width="${slot}" height="${ih}" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}"/>`);
      if (i % every === 0) {
        out.push(`<text class="wab-st-axis" x="${padL + slot * i + slot / 2}" y="${H - 6}" text-anchor="middle">${esc(labels[i])}</text>`);
      }
    }
    const legend =
      series.length > 1
        ? `<div class="wab-st-legend">${series
            .map((se, si) => `<span><i class="${se.cls || 'wab-st-c' + si}"></i>${esc(se.name)}</span>`)
            .join('')}</div>`
        : '';
    return (
      `<svg class="wab-st-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(title)}: ${fmt(sum)} ${unit}">${out.join('')}</svg>` +
      legend
    );
  }

  function short(v) {
    if (v >= 1e6) return (v / 1e6).toFixed(v % 1e6 ? 1 : 0) + 'M';
    if (v >= 1e3) return (v / 1e3).toFixed(v % 1e3 ? 1 : 0) + 'k';
    return String(Math.round(v * 10) / 10);
  }

  /** Donut with a legend. Items with 0 are left out; more than 8 → the rest become "Other". */
  function donut({ items, title = '', center = '', unit = '' }) {
    let list = items.filter((it) => it.value > 0).sort((a, b) => b.value - a.value);
    const total = list.reduce((s, it) => s + it.value, 0);
    if (!total) return empty('Nothing to show');
    if (list.length > PALETTE) {
      const rest = list.slice(PALETTE - 1).reduce((s, it) => s + it.value, 0);
      list = list.slice(0, PALETTE - 1).concat({ label: 'Other', value: rest });
    }
    const R = 60;
    const r = 40;
    const cx = 70;
    const cy = 70;
    let a0 = -Math.PI / 2;
    const segs = [];
    list.forEach((it, i) => {
      const frac = it.value / total;
      const tip = `${it.label} · ${fmt(it.value)}${unit ? ' ' + unit : ''} · ${pct(frac)}`;
      if (frac >= 0.9999) {
        segs.push(
          `<circle class="wab-st-mark wab-st-c${i}" data-slot="${i}" cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none" stroke-width="${R - r}" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}"/>`
        );
        return;
      }
      const a1 = a0 + frac * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad, ang) => `${cx + rad * Math.cos(ang)} ${cy + rad * Math.sin(ang)}`;
      const d = `M ${p(R, a0)} A ${R} ${R} 0 ${large} 1 ${p(R, a1)} L ${p(r, a1)} A ${r} ${r} 0 ${large} 0 ${p(r, a0)} Z`;
      segs.push(`<path class="wab-st-mark wab-st-seg wab-st-c${i}" data-slot="${i}" d="${d}" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}"/>`);
      a0 = a1;
    });
    const legend = list
      .map(
        (it, i) =>
          `<li data-slot="${i}" data-tip="${esc(`${it.label} · ${fmt(it.value)}${unit ? ' ' + unit : ''} · ${pct(it.value / total)}`)}"><i class="wab-st-c${i}"></i><span class="wab-st-ll">${esc(it.label)}</span><span class="wab-st-lv">${fmt(it.value)}</span><span class="wab-st-lp">${pct(it.value / total)}</span></li>`
      )
      .join('');
    return (
      '<div class="wab-st-donut">' +
      `<svg viewBox="0 0 140 140" width="140" height="140" role="group" aria-label="${esc(title)}: ${esc(list.map((it) => `${it.label} ${fmt(it.value)}`).join(', '))}">${segs.join('')}` +
      `<text class="wab-st-dc" x="70" y="68" text-anchor="middle">${esc(center || fmt(total))}</text>` +
      `<text class="wab-st-axis" x="70" y="86" text-anchor="middle">total</text></svg>` +
      `<ul class="wab-st-dl">${legend}</ul></div>`
    );
  }
  function pct(f) {
    if (!(f > 0)) return '0%';
    return f < 0.01 ? '<1%' : Math.round(f * 100) + '%';
  }

  /** Horizontal bar list (HTML). Rows with an `id` are buttons (open that chat). */
  function bars({ items, max = 0, title = '', unit = '' }) {
    const list = items.filter((it) => it.value > 0);
    if (!list.length) return empty('Nothing to show');
    const top = max || Math.max(...list.map((it) => it.value));
    return (
      `<ol class="wab-st-bars" aria-label="${esc(title)}">` +
      list
        .map((it) => {
          const w = Math.max(1.5, (it.value / top) * 100);
          const tip = `${it.label} · ${fmt(it.value)}${unit ? ' ' + unit : ''}${it.sub ? ' · ' + it.sub : ''}`;
          const tag = it.id ? 'button' : 'div';
          const attrs = it.id ? ` type="button" data-chat="${esc(it.id)}" aria-label="Open ${esc(it.label)}: ${esc(tip)}"` : ` tabindex="0" aria-label="${esc(tip)}"`;
          return (
            `<li><${tag} class="wab-st-bar"${attrs} data-tip="${esc(tip)}">` +
            `<span class="wab-st-bl wab-st-name" dir="auto">${esc(it.label)}</span>` +
            `<span class="wab-st-bt"><span class="wab-st-bf ${it.cls || 'wab-st-c' + (it.color != null ? it.color : 0)}" style="width:${w.toFixed(1)}%"></span></span>` +
            `<span class="wab-st-bv">${fmt(it.value)}</span></${tag}></li>`
          );
        })
        .join('') +
      '</ol>'
    );
  }

  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  /** 7 × 24 heatmap (rows Monday…Sunday, columns hours 0–23), one green ramp. */
  function heatmap({ grid, title = '' }) {
    const max = Math.max(0, ...grid.flat());
    if (!max) return empty();
    const cw = 22;
    const ch = 20;
    const padL = 36;
    const padT = 16;
    const W = padL + cw * 24;
    const H = padT + ch * 7 + 4;
    const out = [];
    for (let h = 0; h < 24; h += 3) out.push(`<text class="wab-st-axis" x="${padL + cw * h + cw / 2}" y="11" text-anchor="middle">${h}h</text>`);
    for (let d = 0; d < 7; d++) {
      out.push(`<text class="wab-st-axis" x="${padL - 6}" y="${padT + ch * d + ch / 2 + 4}" text-anchor="end">${DAYS[d]}</text>`);
      for (let h = 0; h < 24; h++) {
        const v = grid[d][h] || 0;
        const level = v ? Math.min(5, Math.ceil((v / max) * 5)) : 0;
        const tip = `${DAYS[d]} ${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00 · ${fmt(v)} message${v === 1 ? '' : 's'}`;
        out.push(
          `<rect class="wab-st-heat wab-st-h${level}" x="${padL + cw * h + 1}" y="${padT + ch * d + 1}" width="${cw - 2}" height="${ch - 2}" rx="3" tabindex="0" role="img" aria-label="${esc(tip)}" data-tip="${esc(tip)}"/>`
        );
      }
    }
    const scale =
      '<div class="wab-st-legend wab-st-ramp"><span>Less</span>' +
      [0, 1, 2, 3, 4, 5].map((l) => `<i class="wab-st-h${l}"></i>`).join('') +
      '<span>More</span></div>';
    return `<svg class="wab-st-svg wab-st-heatsvg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(title)}">${out.join('')}</svg>${scale}`;
  }

  wab.statsCharts = { columns, donut, bars, heatmap, fmt, pct, esc, niceMax, empty, DAYS };
})();
