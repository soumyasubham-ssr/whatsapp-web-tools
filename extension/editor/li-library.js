/* WhatsApp Web Tools — Editor Library: LinkedIn saved posts and post insights (isolated world). TASK-026.
 * Data is collected on linkedin.com by linkedin/li.js and kept in chrome.storage.local:
 *   wabLiSaved    [{ id, url, author, authorUrl, text, savedAt }]
 *   wabLiInsights { posts: { [urn]: { text, date, media, impressions, reactions, comments, reposts, seen:[{ t, impressions }] } }, updated }
 *
 *   window.__wabLiLibrary = { savedHtml(list, ui), insightsHtml(data, ui), analyse(data) }
 *   ui (saved):    { q, author, sort }       ui (insights): { sort, dir }
 * Buttons carry data-wab-act; editor.js handles them.
 */
(() => {
  'use strict';
  if (window.__wabLiLibrary) return;

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const plain = (t) => (window.__wabStyles ? window.__wabStyles.plain(t) : String(t || ''));
  const fmtN = (n) => {
    n = Number(n) || 0;
    return n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(Math.round(n));
  };
  const pct = (x) => (Number.isFinite(x) ? (x * 100).toFixed(1) + '%' : '–');
  const median = (arr) => {
    const a = arr.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
    if (!a.length) return 0;
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  function ago(t) {
    const s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    const d = Math.round(s / 86400);
    return d === 1 ? 'yesterday' : d < 30 ? d + ' days ago' : new Date(t).toLocaleDateString();
  }

  // ======================= Saved posts =======================
  function savedHtml(list, ui = {}) {
    const all = Array.isArray(list) ? list : [];
    if (!all.length) {
      return (
        '<div class="wab-lib-empty"><strong>No saved posts yet</strong>' +
        '<p>On LinkedIn, click the bookmark next to a post’s ⋯ menu to save it here and read it later.</p></div>'
      );
    }
    const authors = [...new Set(all.map((p) => p.author).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const q = norm(ui.q);
    let rows = all.filter((p) => (!ui.author || p.author === ui.author) && (!q || norm(plain(p.text)).includes(q) || norm(p.author).includes(q)));
    rows = rows.sort((a, b) => (ui.sort === 'oldest' ? a.savedAt - b.savedAt : b.savedAt - a.savedAt));
    const head =
      '<div class="wab-lib-tools">' +
      `<input type="search" class="wab-input" data-wab-in="saved-q" placeholder="Search posts and authors" aria-label="Search posts and authors" value="${esc(ui.q || '')}">` +
      `<select class="wab-input" data-wab-in="saved-author" aria-label="Authors"><option value="">All authors</option>${authors.map((a) => `<option value="${esc(a)}"${a === ui.author ? ' selected' : ''}>${esc(a)}</option>`).join('')}</select>` +
      `<select class="wab-input" data-wab-in="saved-sort" aria-label="Sort"><option value="newest">Newest first</option><option value="oldest"${ui.sort === 'oldest' ? ' selected' : ''}>Oldest first</option></select>` +
      '</div>';
    if (!rows.length) {
      return head + '<div class="wab-lib-empty"><strong>No matching posts</strong><p>Try another word or author name.</p><button type="button" class="wab-btn" data-wab-act="saved-clear-search">Clear search</button></div>';
    }
    return (
      head +
      '<ul class="wab-lib-list">' +
      rows
        .map(
          (p) =>
            `<li class="wab-lib-item"><div class="wab-lib-meta"><strong>${esc(p.author || 'LinkedIn post')}</strong><span>Saved ${esc(ago(p.savedAt))}</span></div>` +
            `<p class="wab-lib-text" dir="auto">${esc(String(p.text || '').slice(0, 600))}</p>` +
            '<div class="wab-lib-acts">' +
            (p.url ? `<a class="wab-btn" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Open post</a>` : '') +
            (p.authorUrl ? `<a class="wab-btn" href="${esc(p.authorUrl)}" target="_blank" rel="noopener noreferrer">View profile</a>` : '') +
            `<button type="button" class="wab-btn" data-wab-act="saved-use:${esc(p.id)}">Use as draft</button>` +
            `<button type="button" class="wab-btn wab-danger" data-wab-act="saved-remove:${esc(p.id)}">Remove</button>` +
            '</div></li>'
        )
        .join('') +
      '</ul>'
    );
  }

  // ======================= Post insights =======================
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const PARTS = [
    { id: 'morning', name: 'Morning', from: 5, to: 12 },
    { id: 'afternoon', name: 'Afternoon', from: 12, to: 17 },
    { id: 'evening', name: 'Evening', from: 17, to: 22 },
    { id: 'night', name: 'Night', from: 22, to: 5 },
  ];
  const MEDIA_NAME = { text: 'Text', image: 'Image', video: 'Video', document: 'Document', article: 'Link' };
  const partOf = (h) => PARTS.find((p) => (p.from < p.to ? h >= p.from && h < p.to : h >= p.from || h < p.to));
  const opening = (t) => (plain(t).split('\n').find((l) => l.trim()) || '').trim();
  const engOf = (p) => (p.impressions > 0 ? ((p.reactions || 0) + (p.comments || 0) + (p.reposts || 0)) / p.impressions : NaN);
  const x = (a, b) => (b > 0 ? a / b : 0);
  const xs = (v) => (v >= 10 ? Math.round(v) : v.toFixed(1)) + '×';

  function analyse(data) {
    const map = (data && data.posts) || {};
    const posts = Object.entries(map)
      .map(([urn, p]) => ({ urn, ...p, impressions: Number(p.impressions) || 0 }))
      .filter((p) => p.impressions > 0 || p.reactions || p.comments)
      .sort((a, b) => (b.date || 0) - (a.date || 0));
    const settled = posts.filter((p) => p.date && Date.now() - p.date > 2 * 864e5);
    const med = median(settled.map((p) => p.impressions));
    const total = posts.reduce((s, p) => s + p.impressions, 0);
    const engAll = x(posts.reduce((s, p) => s + (p.reactions || 0) + (p.comments || 0) + (p.reposts || 0), 0), total);
    const findings = [];
    const NEED = 6;
    const group = (fn) => {
      const g = new Map();
      for (const p of settled) {
        const k = fn(p);
        if (k == null) continue;
        if (!g.has(k)) g.set(k, []);
        g.get(k).push(p);
      }
      return [...g.entries()].filter(([, arr]) => arr.length >= 3).map(([k, arr]) => ({ k, n: arr.length, med: median(arr.map((p) => p.impressions)) }));
    };
    if (settled.length >= NEED) {
      const fm = group((p) => p.media || 'text').sort((a, b) => b.med - a.med);
      if (fm.length >= 2 && x(fm[0].med, fm[fm.length - 1].med) >= 1.3) {
        const lo = fm[fm.length - 1];
        findings.push(`${MEDIA_NAME[fm[0].k] || fm[0].k} posts get ${xs(x(fm[0].med, lo.med))} the impressions of ${(MEDIA_NAME[lo.k] || lo.k).toLowerCase()} posts (based on ${fm[0].n + lo.n} posts).`);
      }
      const hook = group((p) => (opening(p.text).length < 70 ? 'short' : 'long'));
      const sh = hook.find((h) => h.k === 'short');
      const lg = hook.find((h) => h.k === 'long');
      if (sh && lg) {
        if (x(sh.med, lg.med) >= 1.3) findings.push(`Posts with an opening line under 70 characters get ${xs(x(sh.med, lg.med))} the impressions (based on ${sh.n + lg.n} posts).`);
        else if (x(lg.med, sh.med) >= 1.3) findings.push(`Posts with a longer opening line get ${xs(x(lg.med, sh.med))} the impressions of short ones (based on ${sh.n + lg.n} posts).`);
      }
      const k = Math.min(5, Math.floor(settled.length / 2));
      const recent = median(settled.slice(0, k).map((p) => p.impressions));
      const before = median(settled.slice(k, 2 * k).map((p) => p.impressions));
      if (k >= 3 && x(recent, before) >= 1.3) findings.push(`Your last ${k} posts get ${xs(x(recent, before))} the impressions of the ${k} before them.`);
      else if (k >= 3 && x(before, recent) >= 1.3) findings.push(`Your last ${k} posts get ${xs(x(before, recent))} fewer impressions than the ${k} before them.`);
      const wd = group((p) => (p.approx ? null : new Date(p.date).getDay())).sort((a, b) => b.med - a.med)[0];
      if (wd && x(wd.med, med) >= 1.3) findings.push(`Posts published on ${DAYS[wd.k]} get ${xs(x(wd.med, med))} your usual impressions (based on ${wd.n} posts).`);
      const dp = group((p) => (p.approx ? null : partOf(new Date(p.date).getHours()).id)).sort((a, b) => b.med - a.med)[0];
      if (dp && x(dp.med, med) >= 1.3) {
        const part = PARTS.find((p) => p.id === dp.k);
        findings.push(`Posts published between ${part.from}:00 and ${part.to}:00 get ${xs(x(dp.med, med))} your usual impressions (based on ${dp.n} posts).`);
      }
      const qg = group((p) => (/\?\s*$/.test(opening(p.text)) ? 'q' : 'n'));
      const qy = qg.find((g) => g.k === 'q');
      const qn = qg.find((g) => g.k === 'n');
      if (qy && qn && x(qy.med, qn.med) >= 1.3) findings.push(`Posts that open with a question get ${xs(x(qy.med, qn.med))} the impressions of the rest (based on ${qy.n + qn.n} posts).`);
      const ng = group((p) => (/\d/.test(opening(p.text)) ? 'y' : 'n'));
      const ny = ng.find((g) => g.k === 'y');
      const nn = ng.find((g) => g.k === 'n');
      if (ny && nn && x(ny.med, nn.med) >= 1.3) findings.push(`Posts with a number in the first line get ${xs(x(ny.med, nn.med))} the impressions of the rest (based on ${ny.n + nn.n} posts).`);
      const top = [...settled].sort((a, b) => b.impressions - a.impressions).slice(0, 3);
      const sumAll = settled.reduce((s, p) => s + p.impressions, 0);
      const share = x(top.reduce((s, p) => s + p.impressions, 0), sumAll);
      if (settled.length >= 10 && share >= 0.5) findings.push(`Your top 3 posts bring ${pct(share)} of all your impressions.`);
      const bestEng = [...settled].filter((p) => p.impressions >= 100).sort((a, b) => engOf(b) - engOf(a))[0];
      const medEng = median(settled.map(engOf));
      if (bestEng && medEng > 0 && engOf(bestEng) >= 2 * medEng) findings.push(`“${opening(bestEng.text).slice(0, 60)}” drew ${pct(engOf(bestEng))} engagement, against your median of ${pct(medEng)}.`);
    }
    // best time grid: weekday × part of day
    const grid = DAYS.map((d, di) =>
      PARTS.map((p) => {
        const arr = settled.filter((q) => {
          if (q.approx) return false; // LinkedIn showed only "2w" / "4mo": no weekday or hour
          const dt = new Date(q.date);
          return dt.getDay() === di && partOf(dt.getHours()).id === p.id;
        });
        return { n: arr.length, med: median(arr.map((q) => q.impressions)) };
      })
    );
    const formats = Object.keys(MEDIA_NAME)
      .map((m) => {
        const arr = posts.filter((p) => (p.media || 'text') === m);
        return { m, n: arr.length, med: median(arr.map((p) => p.impressions)), eng: median(arr.map(engOf)) };
      })
      .filter((f) => f.n);
    const gaining = posts
      .map((p) => {
        const s = Array.isArray(p.seen) ? p.seen : [];
        const d = s.length >= 2 ? s[s.length - 1].impressions - s[s.length - 2].impressions : 0;
        return { p, d };
      })
      .filter((g) => g.d > 0)
      .sort((a, b) => b.d - a.d)
      .slice(0, 5);
    return { posts, settled, med, total, engAll, findings, grid, formats, gaining, need: Math.max(0, NEED - settled.length) };
  }

  function insightsHtml(data, ui = {}) {
    const a = analyse(data);
    if (!a.posts.length) {
      return (
        '<div class="wab-lib-empty"><strong>See how your posts perform</strong>' +
        '<p>The extension reads the numbers LinkedIn already shows you on your own posts and keeps them in this browser.</p>' +
        '<ol class="wab-lib-steps"><li>Open your LinkedIn activity page</li><li>Scroll through your posts so their impressions load</li><li>Come back here to compare them</li></ol>' +
        '<a class="wab-btn wab-primary" href="https://www.linkedin.com/in/me/recent-activity/all/" target="_blank" rel="noopener noreferrer">Open my LinkedIn activity</a></div>'
      );
    }
    const top = [...a.posts].sort((p, q) => q.impressions - p.impressions)[0];
    const chartPosts = a.posts.slice(0, 30).reverse();
    const maxI = Math.max(1, ...chartPosts.map((p) => p.impressions));
    const W = 300;
    const H = 90;
    const bw = W / Math.max(1, chartPosts.length);
    const medY = H - (a.med / maxI) * H;
    const bars = chartPosts
      .map((p, i) => {
        const h = Math.max(1, (p.impressions / maxI) * H);
        return `<rect x="${(i * bw + 1).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5"><title>${esc(opening(p.text).slice(0, 60) || 'Post without text')} · ${fmtN(p.impressions)} impressions</title></rect>`;
      })
      .join('');
    const sortKey = ui.sort || 'date';
    const dir = ui.dir === 'asc' ? 1 : -1;
    const val = (p) => (sortKey === 'impressions' ? p.impressions : sortKey === 'engagement' ? engOf(p) || 0 : p.date || 0);
    const table = [...a.posts].sort((p, q) => (val(p) - val(q)) * dir);
    const th = (k, label) => `<th><button type="button" data-wab-act="ins-sort:${k}" aria-sort="${sortKey === k ? (dir > 0 ? 'ascending' : 'descending') : 'none'}">${label}${sortKey === k ? (dir > 0 ? ' ▲' : ' ▼') : ''}</button></th>`;
    const maxCell = Math.max(1, ...a.grid.flat().map((c) => c.med));
    return (
      '<div class="wab-ins">' +
      `<div class="wab-ins-hero"><span>Total impressions</span><strong>${fmtN(a.total)}</strong><span>across ${a.posts.length} ${a.posts.length === 1 ? 'post' : 'posts'}${data && data.updated ? ' · Updated ' + esc(ago(data.updated)) : ''}</span></div>` +
      '<div class="wab-ins-tiles">' +
      `<div><span>Median per post</span><strong>${fmtN(a.med)}</strong></div>` +
      `<div title="Reactions, comments and reposts divided by impressions"><span>Engagement</span><strong>${pct(a.engAll)}</strong></div>` +
      `<div><span>Top post</span><strong>${fmtN(top.impressions)}</strong></div></div>` +
      `<section><h3>Impressions by post</h3><svg class="wab-ins-chart" viewBox="0 0 ${W} ${H + 2}" preserveAspectRatio="none" role="img" aria-label="Impressions of your last ${chartPosts.length} posts">${bars}` +
      `<line x1="0" x2="${W}" y1="${medY.toFixed(1)}" y2="${medY.toFixed(1)}" class="wab-ins-med"/></svg><p class="wab-ins-note">Dashed line: median ${fmtN(a.med)}</p></section>` +
      '<section><h3>What’s working</h3>' +
      (a.need
        ? `<p class="wab-ins-note">Collect ${a.need} more ${a.need === 1 ? 'post' : 'posts'} to start seeing patterns.</p>`
        : a.findings.length
          ? `<ul class="wab-ins-find">${a.findings.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>`
          : '<p class="wab-ins-note">No clear pattern yet. Your posts perform about the same across formats and openings.</p>') +
      '<p class="wab-ins-note">Posts from the last 2 days are left out of comparisons: they are still collecting views.</p></section>' +
      '<section><h3>Best time to post</h3><table class="wab-ins-grid"><thead><tr><th></th>' +
      PARTS.map((p) => `<th>${p.name}</th>`).join('') +
      '</tr></thead><tbody>' +
      DAYS.map(
        (d, i) =>
          `<tr><th>${d.slice(0, 3)}</th>${a.grid[i]
            .map((c) => `<td style="--wab-heat:${c.n ? (0.12 + 0.88 * (c.med / maxCell)).toFixed(2) : 0}" title="${c.n} posts">${c.n ? fmtN(c.med) + `<small>${c.n}</small>` : ''}</td>`)
            .join('')}</tr>`
      ).join('') +
      '</tbody></table><p class="wab-ins-note">Median impressions per post by the day and time you published, with the number of posts below. LinkedIn shows exact times only for posts less than a day old, so only posts first seen then are counted here.</p></section>' +
      '<section><h3>By format</h3><table class="wab-ins-table"><thead><tr><th>Format</th><th>Posts</th><th>Median</th><th>Engagement</th></tr></thead><tbody>' +
      a.formats.map((f) => `<tr><td>${MEDIA_NAME[f.m]}</td><td>${f.n}</td><td>${fmtN(f.med)}</td><td>${pct(f.eng)}</td></tr>`).join('') +
      '</tbody></table></section>' +
      (a.gaining.length
        ? '<section><h3>Still gaining reach</h3><ul class="wab-ins-find">' +
          a.gaining.map((g) => `<li>+${fmtN(g.d)} · ${esc(opening(g.p.text).slice(0, 70) || 'Post without text')}</li>`).join('') +
          '</ul><p class="wab-ins-note">Impressions added between your last two visits to these posts.</p></section>'
        : '') +
      '<section><h3>Your posts</h3><table class="wab-ins-table wab-ins-posts"><thead><tr><th>Post</th>' +
      th('date', 'Date') +
      th('impressions', 'Impressions') +
      th('engagement', 'Engagement') +
      '</tr></thead><tbody>' +
      table
        .map(
          (p) =>
            `<tr><td title="${esc(opening(p.text))}">${esc(opening(p.text).slice(0, 48) || 'Post without text')}${a.med ? `<small>${xs(x(p.impressions, a.med))} your median</small>` : ''}</td>` +
            `<td>${p.date ? new Date(p.date).toLocaleDateString() : '–'}</td><td>${fmtN(p.impressions)}</td><td>${pct(engOf(p))}</td></tr>`
        )
        .join('') +
      '</tbody></table></section>' +
      '<div class="wab-ins-foot"><span>🔒 Private: stored only in this browser</span>' +
      '<a class="wab-btn" href="https://www.linkedin.com/in/me/recent-activity/all/" target="_blank" rel="noopener noreferrer" title="Open your LinkedIn activity to collect the latest numbers">Update</a>' +
      '<button type="button" class="wab-btn wab-danger" data-wab-act="ins-clear">Clear collected data</button></div>' +
      '</div>'
    );
  }

  window.__wabLiLibrary = { savedHtml, insightsHtml, analyse };
})();
