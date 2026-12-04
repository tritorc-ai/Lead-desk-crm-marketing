/* Event & webinar prospects: reports (funnel, captured, follow-up activity, event ROI). Same periods, hover values, sizes, Excel and PDF as the Marketing reports. */
'use strict';
(function () {
  const PAL = ['#2b6a93', '#d98a1f', '#2f9e6e', '#c2503d', '#7a5cb8', '#17a2b8', '#8c6d46', '#e0699a', '#5b7083', '#9bb02c', '#b9852b', '#3b4a9e'];
  const MONF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const TABS = ['Funnel', 'Captured', 'Follow-up activity', 'Event ROI'];
  const R = { tab: 'Funnel', ptype: 'fy', fy: '', q: 1, month: '', day: '', from: '', to: '', gran: 'auto', size: ls.get('crm_rsize') || 'l' };

  // ------------------------------------------------------------------ periods and buckets (as in the Marketing reports)
  const dn = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5, ymdOf = n => { const d = new Date(n * 864e5); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  const monthEnd = (y, m) => ymdOf(Date.UTC(y, m, 0) / 864e5), dow = s => new Date(dn(s) * 864e5).getUTCDay(), mondayOf = s => addDays(s, -((dow(s) + 6) % 7));
  const QSTART = [4, 7, 10, 1], qOfMonth = m => (m >= 4 ? Math.floor((m - 4) / 3) + 1 : 4), qRange = (a, q) => { const m = QSTART[q - 1], y = q < 4 ? a : a + 1; return [y + '-' + pad(m) + '-01', monthEnd(y, m + 2)]; };
  const fyStart = s => +C.fyOf(s).slice(0, 4), fyName = a => a + '-' + String(a + 1).slice(2), sd = s => +s.slice(8) + ' ' + C.MON[+s.slice(5, 7) - 1];
  function period() {
    let from, to, label;
    if (R.ptype === 'quarter') { const a = +R.fy.slice(0, 4); [from, to] = qRange(a, R.q); label = `Q${R.q} FY ${R.fy} · ${C.MON[+from.slice(5, 7) - 1]}–${C.MON[+to.slice(5, 7) - 1]} ${to.slice(0, 4)}`; }
    else if (R.ptype === 'month' && /^\d{4}-\d{2}$/.test(R.month)) { const y = +R.month.slice(0, 4), m = +R.month.slice(5); from = y + '-' + pad(m) + '-01'; to = monthEnd(y, m); label = MONF[m - 1] + ' ' + y; }
    else if (R.ptype === 'week' && C.isYmd(R.day)) { from = mondayOf(R.day); to = addDays(from, 6); label = `Week ${sd(from)} – ${sd(to)} ${to.slice(0, 4)}`; }
    else if (R.ptype === 'day' && C.isYmd(R.day)) { from = to = R.day; label = DAYS[dow(R.day)] + ' ' + C.fmtDate(R.day); }
    else if (R.ptype === 'custom' && C.isYmd(R.from) && C.isYmd(R.to)) { from = R.from; to = R.to; if (from > to) [from, to] = [to, from]; label = C.fmtDate(from) + ' to ' + C.fmtDate(to); }
    else { const a = +R.fy.slice(0, 4); from = a + '-04-01'; to = a + 1 + '-03-31'; label = 'FY ' + R.fy; }
    return { from, to, label, days: dn(to) - dn(from) + 1 };
  }
  const GRANS = ['day', 'week', 'month', 'quarter', 'year'], GNAME = { day: 'day', week: 'week', month: 'month', quarter: 'quarter', year: 'financial year' };
  function makeBuckets(win, gran) {
    const f = dn(win.from), t = dn(win.to); let B = [];
    for (; ; gran = GRANS[GRANS.indexOf(gran) + 1]) {
      B = [];
      if (gran === 'day') for (let d = f; d <= t; d++) B.push({ s: ymdOf(d), e: ymdOf(d) });
      else if (gran === 'week') for (let s = dn(mondayOf(win.from)); s <= t; s += 7) B.push({ s: ymdOf(s), e: ymdOf(s + 6) });
      else if (gran === 'month') { let y = +win.from.slice(0, 4), m = +win.from.slice(5, 7); for (; ;) { const s = y + '-' + pad(m) + '-01'; if (dn(s) > t) break; B.push({ s, e: monthEnd(y, m) }); if (++m > 12) { m = 1; y++; } } }
      else if (gran === 'quarter') { let a = fyStart(win.from), q = qOfMonth(+win.from.slice(5, 7)); for (; ;) { const [s, e] = qRange(a, q); if (dn(s) > t) break; B.push({ s, e, a, q }); if (++q > 4) { q = 1; a++; } } }
      else { let a = fyStart(win.from); for (; ;) { const s = a + '-04-01'; if (dn(s) > t) break; B.push({ s, e: a + 1 + '-03-31', a }); a++; } }
      if (B.length <= 400 || gran === 'year') break;
    }
    const f0 = dn(B[0].s), y0 = +B[0].s.slice(0, 4), m0 = +B[0].s.slice(5, 7), oneFY = C.fyOf(B[0].s) === C.fyOf(B[B.length - 1].e); B.gran = gran;
    B.idx = { day: d => dn(d) - f0, week: d => Math.floor((dn(d) - f0) / 7), month: d => +d.slice(0, 4) * 12 + +d.slice(5, 7) - (y0 * 12 + m0), quarter: d => fyStart(d) * 4 + qOfMonth(+d.slice(5, 7)) - (B[0].a * 4 + B[0].q), year: d => fyStart(d) - B[0].a }[gran];
    B.forEach(b => {
      const y = +b.s.slice(0, 4), m = +b.s.slice(5, 7);
      if (gran === 'day') { b.lab = sd(b.s); b.long = DAYS[dow(b.s)] + ' ' + sd(b.s) + ' ' + y; } else if (gran === 'week') { b.lab = sd(b.s); b.long = 'Week ' + sd(b.s) + ' – ' + sd(b.e) + ' ' + b.e.slice(0, 4); }
      else if (gran === 'month') { b.lab = C.MON[m - 1] + (oneFY ? '' : ' ' + String(y).slice(2)); b.long = MONF[m - 1] + ' ' + y; } else if (gran === 'quarter') { b.lab = 'Q' + b.q + ' FY' + C.fyShort(fyName(b.a)); b.long = 'Q' + b.q + ' FY ' + fyName(b.a); } else { b.lab = 'FY ' + fyName(b.a); b.long = b.lab; }
    });
    return B;
  }
  function makeCtx() {
    const per = period(), win = per.days < 5 && R.gran === 'auto' ? { from: per.to.slice(0, 8) + '01', to: monthEnd(+per.to.slice(0, 4), +per.to.slice(5, 7)), expanded: 1 } : { from: per.from, to: per.to };
    win.days = dn(win.to) - dn(win.from) + 1; let g = R.gran; if (g === 'auto') g = win.days <= 31 ? 'day' : win.days <= 100 ? 'week' : win.days <= 400 ? 'month' : 'quarter'; if (g === 'year' && win.days < 28) g = 'day';
    const B = makeBuckets(win, g), td = today(), last = B.filter(b => b.s <= td).length - 1, leads = view(true);
    return { leads, logs: [].concat(...leads.map(p => (p.Log || []).map(a => ({ p, a })))), per, win, B, last: last < 0 ? B.length - 1 : last };
  }

  // ------------------------------------------------------------------ metrics (each = pie / Pareto / trend)
  const inPer = (ctx, d) => d >= ctx.per.from && d <= ctx.per.to;
  const pdim = f => p => [p[f] || '(blank)'];
  const M = [
    { id: 'c1', tab: 'Captured', n: 1, title: 'Prospects captured, by type of event', dimName: 'Type', src: 'p', dim: pdim('Source Type'), date: p => p['Captured On'], pie: 1, unit: 'prospects' },
    { id: 'c2', tab: 'Captured', n: 2, title: 'Prospects captured, by event or webinar', dimName: 'Event', src: 'p', dim: pdim('Event'), date: p => p['Captured On'], pie: 1, pareto: 1, unit: 'prospects' },
    { id: 'c3', tab: 'Captured', n: 3, title: 'Prospects captured, by country', dimName: 'Country', src: 'p', dim: pdim('Country'), date: p => p['Captured On'], pie: 1, pareto: 1, unit: 'prospects', basis: 'some countries are read from the phone code or e-mail ending' },
    { id: 'c4', tab: 'Captured', n: 4, title: 'Prospects captured, by sector', dimName: 'Sector', src: 'p', dim: pdim('Sector'), date: p => p['Captured On'], pie: 1, pareto: 1, unit: 'prospects' },
    { id: 'c5', tab: 'Captured', n: 5, title: 'Prospects captured, by who captured them', dimName: 'Captured by', src: 'p', dim: pdim('Captured By'), date: p => p['Captured On'], pie: 1, pareto: 1, unit: 'prospects' },
    { id: 'u1', tab: 'Follow-up activity', n: 1, title: 'Contacts made (calls, emails, meetings …)', dimName: 'How', src: 'l', dim: r => [r.a.type], date: r => r.a.on, pie: 1, unit: 'contacts', basis: 'from the contact log; ticks imported from an older sheet have no dates and are not counted here' },
    { id: 'u2', tab: 'Follow-up activity', n: 2, title: 'Contacts made, by person', dimName: 'Person', src: 'l', dim: r => [r.a.by], date: r => r.a.on, pie: 1, pareto: 1, unit: 'contacts' },
    { id: 'u3', tab: 'Follow-up activity', n: 3, title: 'Results of the calls', dimName: 'Result', src: 'l', inc: r => r.a.type === 'Call', dim: r => [r.a.outcome], date: r => r.a.on, pie: 1, pareto: 1, unit: 'calls' },
    { id: 'u4', tab: 'Follow-up activity', n: 4, title: 'Days from capture to first contact, by event (average)', dimName: 'Event', src: 'p', inc: p => p['First Contact'] !== '' && p['Days to First Contact'] !== '', dim: pdim('Event'), date: p => p['Captured On'], agg: 'avg', val: p => +p['Days to First Contact'], bars: 1, unit: 'days' },
    { id: 'u5', tab: 'Follow-up activity', n: 5, title: 'Prospects not contacted yet, by event', dimName: 'Event', src: 'p', inc: p => fl(p).never, dim: pdim('Event'), date: p => p['Captured On'], pie: 1, pareto: 1, unit: 'prospects', basis: 'still New, with no call or mail ticked or logged' },
    { id: 'u6', tab: 'Follow-up activity', n: 6, title: 'Where the prospects stand today (stage)', dimName: 'Stage', src: 'p', dim: pdim('Stage'), date: p => p['Captured On'], pie: 1, pareto: 1, unit: 'prospects' },
  ];
  const norm = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
  const mkO = nb => ({ n: Array(nb).fill(0), s: Array(nb).fill(0), c: Array(nb).fill(0), tn: 0, ts: 0, tc: 0 });
  function compute(m, ctx) {
    const { per, win, B } = ctx, nb = B.length, dims = new Map(), labels = new Map(), tot = mkO(nb), recs = m.src === 'l' ? ctx.logs : ctx.leads;
    const get = (map, key) => { let o = map.get(key); if (!o) { o = mkO(nb); map.set(key, o); } return o; };
    for (const r of recs) {
      if (m.inc && !m.inc(r)) continue; const d = m.date(r); if (!d) continue; const inP = d >= per.from && d <= per.to, inW = d >= win.from && d <= win.to; if (!inP && !inW) continue;
      const v = m.agg === 'avg' ? m.val(r) : 1; if (!isFinite(v)) continue; const bi = inW ? B.idx(d) : -1;
      const add = o => { if (bi >= 0 && bi < nb) { o.n[bi]++; o.s[bi] += v; o.c[bi]++; } if (inP) { o.tn++; o.ts += v; o.tc++; } }; add(tot);
      for (const raw of m.dim(r)) { const k = norm(raw), o = get(dims, k); add(o); const lc = labels.get(k) || {}; lc[raw] = (lc[raw] || 0) + 1; labels.set(k, lc); }
    }
    return { m, nb, dims, tot, label: k => Object.entries(labels.get(k)).sort((a, b) => b[1] - a[1])[0][0] };
  }
  const cellV = (m, o, i) => (m.agg === 'avg' ? (o.c[i] ? o.s[i] / o.c[i] : null) : o.n[i]), totV = (m, o) => (m.agg === 'avg' ? (o.tc ? o.ts / o.tc : 0) : o.tn);
  const fmtV = (m, v) => (v == null ? '' : m.agg === 'avg' ? (Math.round(v * 10) / 10).toString() : Math.round(v).toLocaleString('en-IN')), fmtFull = (m, v) => (v == null ? '–' : m.agg === 'avg' ? (Math.round(v * 10) / 10) + ' days' : Math.round(v).toLocaleString('en-IN'));
  function items(res, top) {
    let a = [...res.dims.entries()].map(([k, o]) => ({ label: res.label(k), v: totV(res.m, o), n: o.tn })).filter(x => x.v > 0).sort((x, y) => y.v - x.v);
    if (top && a.length > top) { const rest = a.slice(top - 1); a = a.slice(0, top - 1); a.push({ label: 'Others (' + rest.length + ')', v: rest.reduce((s, x) => s + x.v, 0), n: rest.reduce((s, x) => s + x.n, 0), others: 1 }); } return a;
  }

  // ------------------------------------------------------------------ charts
  const tip = h => ` data-tip="${esc(h)}"`, tipRow = (name, val, col) => `<div class="r"><span>${col ? `<i class="d" style="background:${col}"></i>` : ''}${esc(name)}</span><b>${val}</b></div>`;
  const ang = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  function pieChart(it, m) {
    const tot = it.reduce((s, x) => s + x.v, 0); if (!tot) return null; const cx = 120, cy = 120, r = 112; let a0 = -Math.PI / 2, h = '';
    it.forEach((x, i) => {
      const f = x.v / tot, a1 = a0 + f * 2 * Math.PI, col = PAL[i % PAL.length], [x0, y0] = ang(cx, cy, r, a0), [x1, y1] = ang(cx, cy, r, a1), t = tip(`<div class="tt">${esc(x.label)}</div>${tipRow(fmtFull(m, x.v), (f * 100).toFixed(1) + '%', col)}`);
      h += f > 0.9999 ? `<circle class="sl" cx="${cx}" cy="${cy}" r="${r}" fill="${col}" stroke="#fff" stroke-width="1.5"${t}/>` : `<path class="sl" d="M${cx},${cy} L${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x1.toFixed(1)},${y1.toFixed(1)} Z" fill="${col}" stroke="#fff" stroke-width="1.5"${t}/>`;
      if (f >= 0.055) { const [tx, ty] = ang(cx, cy, r * (f > 0.9999 ? 0 : 0.64), (a0 + a1) / 2); h += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="11.5" font-weight="700" fill="#fff" stroke="#0007" stroke-width="2.5" paint-order="stroke" pointer-events="none">${fmtV(m, x.v)} (${(f * 100).toFixed(1)}%)</text>`; } a0 = a1;
    });
    return { svg: `<svg class="c-pie" viewBox="0 0 240 240" role="img" aria-label="Share pie">${h}</svg>`, legend: it.map((x, i) => ({ label: x.label, color: PAL[i % PAL.length], val: fmtV(m, x.v), pct: (x.v / tot * 100).toFixed(1) + '%' })) };
  }
  const legendHTML = lg => `<div class="lg">${lg.map(x => `<div><i style="background:${x.color}"></i><span title="${esc(x.label)}">${esc(x.label.length > 30 ? x.label.slice(0, 29) + '…' : x.label)}</span><span class="n">${x.val} · ${x.pct}</span></div>`).join('')}</div>`;
  function niceAxis(max, whole) { if (!(max > 0)) return whole ? { top: 1, step: 1 } : { top: 1, step: 0.25 }; const raw = max / 5, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; let step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; if (whole && step < 1) step = 1; return { top: Math.round(Math.ceil(max / step - 1e-9) * step * 1e6) / 1e6, step }; }
  function paretoChart(it, m) {
    if (!it.length) return null; const W = 560, H = 300, L = 62, Rm = 44, T = 22, Bm = 92, pw = W - L - Rm, ph = H - T - Bm, tot = it.reduce((s, x) => s + x.v, 0), ax = niceAxis(Math.max(...it.map(x => x.v)), m.agg !== 'avg'), mx = ax.top, bw = pw / it.length, y = v => T + ph - (v / mx) * ph, yp = p => T + ph - p * ph;
    let h = '', cum = 0, pts = [], hov = '';
    for (let v = 0; v <= mx + 1e-9; v += ax.step) h += `<line x1="${L}" x2="${W - Rm}" y1="${y(v)}" y2="${y(v)}" stroke="#e3e8ef"/><text x="${L - 5}" y="${y(v) + 4}" text-anchor="end" font-size="10.5" fill="#66758a">${fmtV(m, v)}</text>`;
    for (let i = 0; i <= 4; i++) h += `<text x="${W - Rm + 5}" y="${yp(i / 4) + 4}" font-size="10.5" fill="#b0700f">${i * 25}%</text>`;
    it.forEach((x, i) => {
      const bx = L + i * bw + bw * 0.14, w = bw * 0.72, by = y(x.v); cum += x.v; const cp = cum / tot, cx = bx + w / 2; pts.push([cx, yp(cp), cp]);
      h += `<rect class="br" x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w.toFixed(1)}" height="${(T + ph - by).toFixed(1)}" fill="${x.others ? '#9aa8ba' : '#2b6a93'}" rx="2"/><text x="${cx.toFixed(1)}" y="${(by - 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1b2430" pointer-events="none">${fmtV(m, x.v)}</text>`;
      if (T + ph - by > 28) h += `<text x="${cx.toFixed(1)}" y="${(T + ph - 7).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#fff" pointer-events="none">${(x.v / tot * 100).toFixed(1)}%</text>`;
      h += `<text transform="translate(${cx.toFixed(1)},${T + ph + 10}) rotate(-38)" text-anchor="end" font-size="10.5" fill="#1b2430" pointer-events="none">${esc(x.label.length > 17 ? x.label.slice(0, 16) + '…' : x.label)}</text>`;
      hov += `<rect class="hit" x="${(L + i * bw).toFixed(1)}" y="${T}" width="${bw.toFixed(1)}" height="${ph + Bm}" fill="transparent"${tip(`<div class="tt">${esc(x.label)}</div>${tipRow(m.unit, fmtFull(m, x.v))}${tipRow('Share', (x.v / tot * 100).toFixed(1) + '%')}${tipRow('Cumulative', (cp * 100).toFixed(1) + '%')}`)}/>`;
    });
    h += `<polyline fill="none" stroke="#d98a1f" stroke-width="2.2" points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" pointer-events="none"/>` + pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="#d98a1f" pointer-events="none"/><text x="${p[0].toFixed(1)}" y="${(p[1] - 6).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#8a5a0a" pointer-events="none">${(p[2] * 100).toFixed(0)}%</text>`).join('');
    return `<svg class="c-par" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pareto chart">${h}<line x1="${L}" x2="${L}" y1="${T}" y2="${T + ph}" stroke="#9aa8ba"/><line x1="${W - Rm}" x2="${W - Rm}" y1="${T}" y2="${T + ph}" stroke="#9aa8ba"/>${hov}</svg>`;
  }
  const PARETO_KEY = '<div class="note"><span style="color:#2b6a93">■</span> count &nbsp; <span style="color:#d98a1f">●—</span> cumulative share (right axis)</div>';
  function hbarChart(it, m) {
    if (!it.length) return null; const W = 560, rowH = 24, Lm = 210, H = it.length * rowH + 8, mx = niceAxis(Math.max(...it.map(x => x.v))).top;
    return `<svg class="c-bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Averages">${it.map((x, i) => { const w = (x.v / mx) * (W - Lm - 60), yy = 4 + i * rowH, col = PAL[i % PAL.length]; return `<text x="${Lm - 8}" y="${yy + 15}" text-anchor="end" font-size="11.5">${esc(x.label.length > 32 ? x.label.slice(0, 31) + '…' : x.label)}</text><rect class="br" x="${Lm}" y="${yy + 3}" width="${Math.max(1, w).toFixed(1)}" height="16" fill="${col}" rx="2"${tip(`<div class="tt">${esc(x.label)}</div>${tipRow('Average', fmtFull(m, x.v), col)}${tipRow('Prospects counted', x.n)}`)}/><text x="${(Lm + w + 5).toFixed(1)}" y="${yy + 15}" font-size="11.5" font-weight="700" pointer-events="none">${fmtV(m, x.v)}</text>`; }).join('')}</svg>`;
  }
  function trendChart(res, ctx, o) {
    o = o || {}; const m = res.m, B = ctx.B, nb = B.length, W = o.W || 900, H = o.H || 330, rot = nb > 12 && (B.gran === 'day' || B.gran === 'week' || nb > 18), L = 62, Rm = 18, T = 16, Bm = rot ? 54 : 32, pw = W - L - Rm, ph = H - T - Bm;
    const ranked = [...res.dims.entries()].map(([k, v]) => ({ name: res.label(k), o: v, sum: v.tn })).sort((a, b) => b.sum - a.sum).slice(0, 7); ranked.forEach((t, i) => (t.col = PAL[i % PAL.length]));
    const last = ctx.last, upto = arr => arr.map((v, i) => (i > last && !v ? null : v)), totArr = upto([...Array(nb).keys()].map(i => cellV(m, res.tot, i))), avgSet = totArr.slice(0, last + 1).filter(v => v != null), avg = avgSet.length ? avgSet.reduce((a, b) => a + b, 0) / avgSet.length : 0;
    const ax = niceAxis(Math.max(...totArr.filter(v => v != null), avg, 1), m.agg !== 'avg'), mx = ax.top, x = i => L + (i + 0.5) * (pw / nb), y = v => T + ph - (v / mx) * ph, bwid = pw / nb; let h = '';
    for (let v = 0; v <= mx + 1e-9; v += ax.step) h += `<line x1="${L}" x2="${W - Rm}" y1="${y(v)}" y2="${y(v)}" stroke="#e3e8ef"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10.5" fill="#66758a">${fmtV(m, v)}</text>`;
    const step = Math.ceil(nb / (rot ? 24 : 14)); B.forEach((b, i) => { if (i % step) return; h += rot ? `<text transform="translate(${x(i).toFixed(1)},${H - Bm + 14}) rotate(-40)" text-anchor="end" font-size="10.5" fill="#445">${esc(b.lab)}</text>` : `<text x="${x(i).toFixed(1)}" y="${H - 9}" text-anchor="middle" font-size="11" fill="#445">${esc(b.lab)}</text>`; });
    const line = (arr, col, w) => { let d = '', pen = false; arr.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1); pen = true; }); return d ? `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" pointer-events="none"/>` : ''; };
    const dots = (arr, col, r) => (nb <= 24 ? arr.map((v, i) => (v == null ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${r}" fill="${col}" pointer-events="none"/>`)).join('') : '');
    ranked.forEach(t => { t.arr = upto([...Array(nb).keys()].map(i => cellV(m, t.o, i))); h += line(t.arr, t.col, nb > 60 ? 1.2 : 1.7) + dots(t.arr, t.col, 2.6); }); h += line(totArr, '#1b2430', nb > 60 ? 2 : 2.8) + dots(totArr, '#1b2430', 3);
    h += `<line x1="${L}" x2="${W - Rm}" y1="${y(avg)}" y2="${y(avg)}" stroke="#d98a1f" stroke-width="1.8" stroke-dasharray="6 4" pointer-events="none"/><text x="${W - Rm}" y="${y(avg) - 4}" text-anchor="end" font-size="10.5" fill="#8a5a0a" font-weight="700" pointer-events="none">average ${fmtV(m, avg)}</text>`;
    let hov = ''; B.forEach((b, i) => {
      const rows = ranked.filter(t => t.arr[i] != null).sort((p, q) => (q.arr[i] || 0) - (p.arr[i] || 0)).map(t => tipRow(t.name, fmtFull(m, t.arr[i]), t.col)).join(''), t = `<div class="tt">${esc(b.long)}</div>${rows}${tipRow('All', fmtFull(m, totArr[i]))}`;
      const dd = ranked.filter(r => r.arr[i] != null).map(r => `<circle class="hd" cx="${x(i).toFixed(1)}" cy="${y(r.arr[i]).toFixed(1)}" r="4.6" fill="${r.col}" stroke="#fff" stroke-width="1.5"/>`).join('') + (totArr[i] != null ? `<circle class="hd" cx="${x(i).toFixed(1)}" cy="${y(totArr[i]).toFixed(1)}" r="5" fill="#1b2430" stroke="#fff" stroke-width="1.5"/>` : '');
      hov += `<g class="col"><rect class="hit" x="${(L + i * bwid).toFixed(1)}" y="${T}" width="${bwid.toFixed(1)}" height="${ph + 2}" fill="transparent"${tip(t)}/><line class="gd" x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${T}" y2="${T + ph}" stroke="#1b2430" stroke-opacity=".35" stroke-dasharray="3 3"/>${dd}</g>`;
    });
    return { svg: `<svg class="c-trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trend">${h}<line x1="${L}" x2="${L}" y1="${T}" y2="${T + ph}" stroke="#9aa8ba"/>${hov}</svg>`, legend: [{ label: 'All', color: '#1b2430' }, ...ranked.map(t => ({ label: t.name, color: t.col })), { label: 'Average', color: '#d98a1f', dash: 1 }], avg };
  }
  const trendLegendHTML = lg => `<div class="lg" style="display:flex;flex-wrap:wrap;gap:4px 14px;max-height:none;margin-top:4px">${lg.map(x => `<div><i style="background:${x.color};${x.dash ? 'border-radius:0;height:3px' : ''}"></i>${esc(x.label)}</div>`).join('')}</div>`;

  // ------------------------------------------------------------------ funnel and event ROI
  function funnelData(ps) { return P.FUNNEL.map(([label, test]) => ({ label, count: ps.filter(p => test(p, lk(p))).length })); }
  function funnelChart(stages) {
    const W = 760, rowH = 40, Lm = 190, H = stages.length * rowH + 16, top = stages[0].count || 1, cols = ['#2b6a93', '#2b6a93', '#3d86a8', '#17a2b8', '#2f9e6e', '#2f9e6e', '#d98a1f', '#2f9e6e'];
    return `<svg class="c-fun" viewBox="0 0 ${W} ${H}" role="img" aria-label="Funnel from captured to won">${stages.map((s, i) => {
      const w = Math.max(3, s.count / top * (W - Lm - 190)), y = 8 + i * rowH, prev = i ? stages[i - 1].count : s.count, step = prev ? Math.round(s.count / prev * 100) : 0, all = Math.round(s.count / top * 100);
      return `<text x="${Lm - 10}" y="${y + 23}" text-anchor="end" font-size="13" font-weight="600">${esc(s.label)}</text><rect class="br" x="${Lm}" y="${y + 4}" width="${w.toFixed(1)}" height="28" rx="4" fill="${cols[i]}"${tip(`<div class="tt">${esc(s.label)}</div>${tipRow('People', s.count.toLocaleString('en-IN'))}${tipRow('Of those captured', all + '%')}${i ? tipRow('Of the step before', step + '%') : ''}`)}/><text x="${(Lm + w + 8).toFixed(1)}" y="${y + 23}" font-size="13" font-weight="700" pointer-events="none">${s.count.toLocaleString('en-IN')}</text><text x="${(Lm + w + 8 + String(s.count).length * 9 + 14).toFixed(1)}" y="${y + 23}" font-size="11.5" fill="#66758a" pointer-events="none">${all}% of captured${i ? ' · ' + step + '% of step before' : ''}</text>`;
    }).join('')}</svg>`;
  }
  const money = v => (v ? '₹' + C.compact(v) : '–'), pc = (a, b) => (b ? Math.round(a / b * 100) + '%' : '–');
  function eventRows(ctx) {
    const by = new Map(); ctx.leads.filter(p => inPer(ctx, p['Captured On'])).forEach(p => { const k = p['Event Id'] || p.Event; if (!by.has(k)) by.set(k, []); by.get(k).push(p); });
    return [...by.entries()].map(([k, ps]) => { const e = S.E.find(x => x.id === k) || { Name: ps[0].Event, Type: ps[0]['Source Type'] }; const f = funnelData(ps), g = n => f.find(x => x.label === n).count, won = ps.reduce((s, p) => s + P.wonInr(p, lk(p)), 0), quoted = ps.reduce((s, p) => s + P.quoteInr(p, lk(p)), 0), cost = +e.Cost || 0;
      return { e, n: ps.length, contacted: g('Contacted'), responded: g('Responded'), meetings: g('Meeting set'), rfq: g('RFQ received'), quotedN: g('Quoted'), wonN: g('Won'), quoted, won, cost }; }).sort((a, b) => ((b.e['Start Date'] || '') < (a.e['Start Date'] || '') ? -1 : 1));
  }
  const ROI_HEAD = ['Event / webinar', 'Type', 'Date', 'Cost (₹)', 'Prospects', 'Contacted', 'Responded', 'Meetings', 'RFQs', 'RFQ rate', 'Quoted (₹)', 'Won (₹)', 'Cost per prospect', 'Cost per RFQ', 'Won ÷ cost'];
  function roiTable(rows) {
    const T = rows.reduce((a, r) => ({ n: a.n + r.n, c: a.c + r.contacted, r: a.r + r.responded, m: a.m + r.meetings, q: a.q + r.rfq, qt: a.qt + r.quoted, w: a.w + r.won, cost: a.cost + r.cost }), { n: 0, c: 0, r: 0, m: 0, q: 0, qt: 0, w: 0, cost: 0 });
    const line = r => [r.e.Name, r.e.Type || '', r.e['Start Date'] ? C.fmtDate(r.e['Start Date']) : '', r.cost ? C.inr(r.cost) : '–', r.n, pc(r.contacted, r.n), pc(r.responded, r.n), r.meetings, r.rfq, pc(r.rfq, r.n), money(r.quoted), money(r.won), r.cost && r.n ? '₹' + C.inr(Math.round(r.cost / r.n)) : '–', r.cost && r.rfq ? '₹' + C.inr(Math.round(r.cost / r.rfq)) : '–', r.cost && r.won ? (r.won / r.cost).toFixed(1) + '×' : '–'];
    return { head: ROI_HEAD, rows: rows.map(line), total: line({ e: { Name: 'All events', Type: '' }, n: T.n, contacted: T.c, responded: T.r, meetings: T.m, rfq: T.q, quoted: T.qt, won: T.w, cost: T.cost }) };
  }
  const tableHTML = (head, rows, total, nf = 3) => `<div class="tscroll" style="max-height:none"><table class="tbl"><thead><tr>${head.map((h, i) => `<th class="${i >= nf ? 'num' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i >= nf ? 'num' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}" class="empty">No prospects were captured in this period</td></tr>`}${total ? `<tr style="font-weight:700;background:#eef3f8">${total.map((c, i) => `<td class="${i >= nf ? 'num' : ''}">${esc(c)}</td>`).join('')}</tr>` : ''}</tbody></table></div>`;

  // ------------------------------------------------------------------ cards and page
  function buildCard(m, ctx) {
    const res = compute(m, ctx), top = 9, it = items(res, top), c = { m, res, it, total: totV(m, res.tot) };
    if (m.pie) c.pie = pieChart(it, m); if (m.pareto) { c.paretoItems = items(res, 12); c.pareto = paretoChart(c.paretoItems, m); } if (m.bars) { c.barItems = items(res, 0).slice(0, 12); c.bars = hbarChart(c.barItems, m); } c.trend = trendChart(res, ctx); return c;
  }
  function cardInner(c, ctx) {
    const m = c.m, per = `<b>${esc(ctx.per.label)}</b> · ${esc(m.unit)}: <b>${fmtV(m, c.total)}</b>`; let body = '';
    if (m.pie) body += `<div class="rrow"><div>${per}${c.pie ? `<div class="pie">${c.pie.svg}${legendHTML(c.pie.legend)}</div>` : '<div class="empty">No data for this period</div>'}</div>${m.pareto ? `<div><b>Pareto</b> · ${esc(m.dimName)}${c.pareto ? c.pareto + PARETO_KEY : '<div class="empty">No data for this period</div>'}</div>` : ''}</div>`;
    if (m.bars) body += `<div class="rrow"><div>${per.replace(m.unit + ':', 'average days:')}${c.bars ? `<div>${c.bars}</div>` : '<div class="empty">No data for this period</div>'}</div></div>`;
    return body + `<div style="margin-top:12px"><div class="row"><b>Trend by ${GNAME[ctx.B.gran]}</b></div>${c.trend.svg}${trendLegendHTML(c.trend.legend)}</div>`;
  }
  const cardHTML = (c, ctx) => `<div class="rcard"><h3>${c.m.n}. ${esc(c.m.title)}<small>${esc(c.m.basis || '')}</small><span class="grow"></span><button class="g pbtn" data-present="${c.m.id}">⛶ Present</button></h3>${cardInner(c, ctx)}</div>`;
  const fyList = () => { const s = new Set(); S.P.forEach(p => { const f = C.fyOf(p['Captured On']); if (f) s.add(f); }); s.add(C.fyNow()); return [...s].sort().reverse(); };
  function ensureState(fys) { const td = today(); if (!R.fy || !fys.includes(R.fy)) { const t = S.f.FY && S.f.FY.size === 1 ? [...S.f.FY][0] : ''; R.fy = fys.includes(t) ? t : fys.includes(C.fyNow()) ? C.fyNow() : fys[0]; } if (!R.month) R.month = td.slice(0, 7); if (!R.day) R.day = td; if (!R.from) R.from = R.fy.slice(0, 4) + '-04-01'; if (!R.to) R.to = td; }
  function pickerHTML(fys) {
    const fySel = `<select id="rFy">${fys.map(f => `<option ${f === R.fy ? 'selected' : ''}>${f}</option>`).join('')}</select>`;
    if (R.ptype === 'fy') return `<label>Financial year ${fySel}</label>`; if (R.ptype === 'quarter') return `<label>Financial year ${fySel}</label><label>Quarter <select id="rQ">${[1, 2, 3, 4].map(q => `<option value="${q}" ${q === R.q ? 'selected' : ''}>Q${q} (${C.MON[QSTART[q - 1] - 1]}–${C.MON[(QSTART[q - 1] + 1) % 12]})</option>`).join('')}</select></label>`;
    if (R.ptype === 'month') return `<label>Month <input type="month" id="rMonth" value="${R.month}"></label>`; if (R.ptype === 'week') return `<label>Any day in the week <input type="date" id="rDay" value="${R.day}"></label>`; if (R.ptype === 'day') return `<label>Day <input type="date" id="rDay" value="${R.day}"></label>`;
    return `<label>From <input type="date" id="rFrom" value="${R.from}"></label><label>To <input type="date" id="rTo" value="${R.to}"></label>`;
  }
  const QUICKP = [['', 'Quick select…'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['thisweek', 'This week'], ['lastweek', 'Last week'], ['thismonth', 'This month'], ['lastmonth', 'Last month'], ['thisq', 'This quarter'], ['lastq', 'Last quarter'], ['thisfy', 'This financial year'], ['lastfy', 'Last financial year'], ['l30', 'Last 30 days'], ['l90', 'Last 90 days']];
  function quickSet(k) {
    const td = today(), a = fyStart(td), q = qOfMonth(+td.slice(5, 7));
    ({ today: () => Object.assign(R, { ptype: 'day', day: td }), yesterday: () => Object.assign(R, { ptype: 'day', day: addDays(td, -1) }), thisweek: () => Object.assign(R, { ptype: 'week', day: td }), lastweek: () => Object.assign(R, { ptype: 'week', day: addDays(td, -7) }), thismonth: () => Object.assign(R, { ptype: 'month', month: td.slice(0, 7) }), lastmonth: () => Object.assign(R, { ptype: 'month', month: addDays(td.slice(0, 8) + '01', -1).slice(0, 7) }),
      thisq: () => Object.assign(R, { ptype: 'quarter', fy: fyName(a), q }), lastq: () => Object.assign(R, q === 1 ? { ptype: 'quarter', fy: fyName(a - 1), q: 4 } : { ptype: 'quarter', fy: fyName(a), q: q - 1 }), thisfy: () => Object.assign(R, { ptype: 'fy', fy: fyName(a) }), lastfy: () => Object.assign(R, { ptype: 'fy', fy: fyName(a - 1) }), l30: () => Object.assign(R, { ptype: 'custom', from: addDays(td, -29), to: td }), l90: () => Object.assign(R, { ptype: 'custom', from: addDays(td, -89), to: td }) })[k]();
  }
  function stepP(dir) {
    if (R.ptype === 'fy') R.fy = fyName(+R.fy.slice(0, 4) + dir);
    else if (R.ptype === 'quarter') { let q = R.q + dir, a = +R.fy.slice(0, 4); if (q < 1) { q = 4; a--; } if (q > 4) { q = 1; a++; } R.q = q; R.fy = fyName(a); }
    else if (R.ptype === 'month') { let y = +R.month.slice(0, 4), m = +R.month.slice(5) + dir; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } R.month = y + '-' + pad(m); }
    else if (R.ptype === 'week') R.day = addDays(R.day, 7 * dir); else if (R.ptype === 'day') R.day = addDays(R.day, dir); else { const p = period(); R.from = addDays(p.from, dir * p.days); R.to = addDays(p.to, dir * p.days); }
  }
  const filtersText = () => [...document.querySelectorAll('#chips .chip')].map(c => c.innerText.replace(/\s*✕\s*/g, '')).filter(t => !/^(Financial year|View:)/.test(t)).join(' · ') || 'none';
  let CARDS = [], CTX = null;
  window.renderPReports = function () {
    const el = $('rep'), fys = fyList(); ensureState(fys); const ctx = (CTX = makeCtx()), inP = ctx.leads.filter(p => inPer(ctx, p['Captured On']));
    const tabMs = M.filter(m => m.tab === R.tab); CARDS = tabMs.map(m => buildCard(m, ctx)); el.className = 'sz-' + R.size;
    const f = funnelData(inP), g = n => f.find(x => x.label === n).count, kp = [[g('Captured'), 'Prospects captured'], [pc(g('Contacted'), g('Captured')), 'Contacted'], [pc(g('Responded'), g('Captured')), 'Responded'], [g('RFQ received'), 'RFQs'], [pc(g('RFQ received'), g('Captured')), 'Captured → RFQ'], [money(inP.reduce((s, p) => s + P.quoteInr(p, lk(p)), 0)), 'Quoted'], [money(inP.reduce((s, p) => s + P.wonInr(p, lk(p)), 0)), 'Won']];
    let main = '';
    if (R.tab === 'Funnel') {
      const types = [...new Set(inP.map(p => p['Source Type'] || '(none)'))], fr = P.FUNNEL.map(x => x[0]), er = eventRows(ctx);
      main = `<div class="rcard"><h3>From capture to sale<small>everyone captured in ${esc(ctx.per.label)}; RFQ, quote and sale come from the linked Marketing CRM lead</small><span class="grow"></span></h3>${inP.length ? funnelChart(f) : '<div class="empty">No prospects were captured in this period</div>'}</div>
        <div class="rcard"><h3>Funnel by type of event</h3>${tableHTML(['Type', ...fr], types.map(t => [t, ...funnelData(inP.filter(p => (p['Source Type'] || '(none)') === t)).map(x => x.count)]), null, 1)}</div>
        <div class="rcard"><h3>Funnel by event or webinar</h3>${tableHTML(['Event / webinar', 'Type', 'Date', ...fr], er.map(r => { const ps = inP.filter(p => (p['Event Id'] || p.Event) === (r.e.id || r.e.Name)), ff = funnelData(ps); return [r.e.Name, r.e.Type || '', r.e['Start Date'] ? C.fmtDate(r.e['Start Date']) : '', ...ff.map(x => x.count)]; }))}</div>`;
    } else if (R.tab === 'Event ROI') {
      const t = roiTable(eventRows(ctx)); main = `<div class="rcard"><h3>Event and webinar results<small>prospects captured in ${esc(ctx.per.label)}; cost is the full cost entered for the event (Events &amp; webinars tab)</small></h3>${tableHTML(t.head, t.rows, t.rows.length ? t.total : null)}<div class="note" style="margin-top:6px">"Won" and "Quoted" come from the Marketing CRM lead each RFQ became, plus anything entered on the prospect itself (and on-site sales). "Won ÷ cost" needs a cost on the event.</div></div>`;
    } else main = CARDS.map(c => cardHTML(c, ctx)).join('');
    el.innerHTML = `<div class="rbar"><label>Period <select id="rPt">${[['fy', 'Financial year'], ['quarter', 'Quarter'], ['month', 'Month'], ['week', 'Week'], ['day', 'Day'], ['custom', 'Date range']].map(o => `<option value="${o[0]}" ${o[0] === R.ptype ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>${pickerHTML(fys)}<button class="g" id="rPrev" title="Previous period">◀</button><button class="g" id="rNext" title="Next period">▶</button><label><select id="rQuick">${QUICKP.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select></label><span class="pname"><b>${esc(ctx.per.label)}</b> <span class="note">${ctx.per.days} day${ctx.per.days > 1 ? 's' : ''}</span></span></div>
      <div class="rbar"><label>Trend by <select id="rGran"><option value="auto">Automatic (${GNAME[ctx.B.gran]})</option>${GRANS.map(g2 => `<option value="${g2}" ${R.gran === g2 ? 'selected' : ''}>${g2 === 'year' ? 'Financial year' : g2[0].toUpperCase() + g2.slice(1)}</option>`).join('')}</select></label><label>Chart size <select id="rSize">${[['n', 'Normal'], ['l', 'Large'], ['xl', 'Presentation']].map(o => `<option value="${o[0]}" ${R.size === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label><span class="grow"></span><button class="g" id="rPdf">Download PDF ▾</button><button class="g" id="rXls">Excel</button></div>
      <div class="note" style="margin:2px 0 6px">${ctx.leads.length.toLocaleString()} prospects match the filters at the top (event, type, owner, country, stage …). Hover over any chart for exact values.</div>
      <div class="kpis">${kp.map(k => `<div class="kpi"><b>${k[0]}</b><span>${k[1]}</span></div>`).join('')}</div>
      <div class="rtabs">${TABS.map(t => `<button data-rt="${esc(t)}" class="${t === R.tab ? 'on' : ''}">${esc(t)}</button>`).join('')}</div><div id="rcards">${main}</div>`;
    wire(el);
  };
  function wire(el) {
    const rr = () => renderPReports(), on = (id, fn) => { const x = $(id); if (x) x.onchange = fn; };
    on('rPt', e => { R.ptype = e.target.value; rr(); }); on('rFy', e => { R.fy = e.target.value; rr(); }); on('rQ', e => { R.q = +e.target.value; rr(); }); on('rMonth', e => { if (e.target.value) R.month = e.target.value; rr(); }); on('rDay', e => { if (e.target.value) R.day = e.target.value; rr(); });
    on('rFrom', e => { if (e.target.value) R.from = e.target.value; rr(); }); on('rTo', e => { if (e.target.value) R.to = e.target.value; rr(); }); on('rQuick', e => { if (e.target.value) { quickSet(e.target.value); rr(); } }); on('rGran', e => { R.gran = e.target.value; rr(); }); on('rSize', e => { R.size = e.target.value; ls.set('crm_rsize', R.size); rr(); });
    $('rPrev').onclick = () => { stepP(-1); rr(); }; $('rNext').onclick = () => { stepP(1); rr(); }; el.querySelectorAll('[data-rt]').forEach(b => (b.onclick = () => { R.tab = b.dataset.rt; rr(); }));
    el.querySelectorAll('[data-present]').forEach(b => (b.onclick = () => present(b.dataset.present))); $('rXls').onclick = exportXls;
    $('rPdf').onclick = e => popover(e.currentTarget, p => { p.style.minWidth = '260px'; p.innerHTML = `<div class="pf" style="flex-direction:column;align-items:stretch"><button id="pdfOne">This section: ${esc(R.tab)}</button><button class="g" id="pdfAll">All sections (one PDF)</button></div>`; p.querySelector('#pdfOne').onclick = () => { closePop(); exportPdf([R.tab]); }; p.querySelector('#pdfAll').onclick = () => { closePop(); exportPdf(TABS); }; });
  }
  function present(id) {
    const ctx = makeCtx(), m = M.find(x => x.id === id), c = buildCard(m, ctx); let d = $('presDlg'); if (!d) { d = document.createElement('dialog'); d.id = 'presDlg'; document.body.appendChild(d); }
    d.innerHTML = `<div class="pbar"><b>${m.n}. ${esc(m.title)}</b><span class="note">${esc(ctx.per.label)}</span><span class="grow"></span><button class="g" id="presX">Close (Esc)</button></div><div class="pbody sz-xl">${cardInner(c, ctx)}</div>`; d.querySelector('#presX').onclick = () => d.close(); d.showModal();
  }
  // hover values
  let tipEl = null;
  function tipShow(html, x, y) { if (!tipEl) { tipEl = document.createElement('div'); tipEl.id = 'tip'; } const host = topHost(); if (tipEl.parentNode !== host) host.appendChild(tipEl); tipEl.innerHTML = html; tipEl.style.display = 'block'; const w = tipEl.offsetWidth, h = tipEl.offsetHeight; let l = x + 16, t = y + 16; if (l + w > innerWidth - 8) l = x - w - 16; if (t + h > innerHeight - 8) t = Math.max(8, y - h - 12); tipEl.style.left = Math.max(8, l) + 'px'; tipEl.style.top = t + 'px'; }
  const tipHide = () => { if (tipEl) tipEl.style.display = 'none'; };
  document.addEventListener('mousemove', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) tipShow(t.getAttribute('data-tip'), e.clientX, e.clientY); else tipHide(); }); document.addEventListener('scroll', tipHide, true);

  // ------------------------------------------------------------------ Excel and PDF
  async function exportXls() {
    try { await loadXLSX(); } catch (e) { return toast(e.message, 'bad'); } const ctx = makeCtx(), B = ctx.B, wb = XLSX.utils.book_new(), r2 = v => (v == null ? '' : Math.round(v * 100) / 100);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Event & webinar prospects report'], ['Period', ctx.per.label], ['Trend grouped by', GNAME[B.gran]], ['Prospects in selection', ctx.leads.length], ['Filters', filtersText()], ['Generated', new Date().toLocaleString()]]), 'About');
    const inP = ctx.leads.filter(p => inPer(ctx, p['Captured On'])); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Stage', 'People', '% of captured'], ...funnelData(inP).map(s => [s.label, s.count, inP.length ? Math.round(s.count / inP.length * 1000) / 10 : 0])]), 'Funnel');
    const t = roiTable(eventRows(ctx)); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([t.head, ...t.rows, ...(t.rows.length ? [t.total] : [])]), 'Event ROI');
    M.forEach(m => { const res = compute(m, ctx), rows = [[m.title + ' - ' + ctx.per.label], [m.dimName, ...B.map(b => b.lab), 'Total / Avg']]; [...res.dims.entries()].map(([k, o]) => [res.label(k), o]).sort((a, b) => totV(m, b[1]) - totV(m, a[1])).forEach(([lab, o]) => rows.push([lab, ...B.map((_, i) => r2(cellV(m, o, i))), r2(totV(m, o))])); rows.push(['All', ...B.map((_, i) => r2(cellV(m, res.tot, i))), r2(totV(m, res.tot))]); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), (m.tab.slice(0, 3) + ' ' + m.n + ' ' + m.title.replace(/[\\/?*[\]:,]/g, '')).slice(0, 31)); });
    XLSX.writeFile(wb, 'Prospects-report-' + ctx.per.from + '_to_' + ctx.per.to + '.xlsx'); toast('Report downloaded');
  }
  async function exportPdf(tabs) {
    if (!window.CRMPDF) return toast('The PDF module did not load - refresh the page', 'bad'); toast('Building the PDF…'); await new Promise(r => setTimeout(r, 30));
    try {
      const ctx = makeCtx(), inP = ctx.leads.filter(p => inPer(ctx, p['Captured On'])), f = funnelData(inP), g = n => f.find(x => x.label === n).count, B = ctx.B;
      const doc = { app: 'Event & Webinar Prospects', title: tabs.length === 1 ? tabs[0] : 'Event and webinar prospects - all sections', period: ctx.per.label, trendBy: GNAME[B.gran], generated: new Date().toLocaleString(), user: S.user.name, sections: [], foot: 'Event & Webinar Prospects  |  ' + ctx.per.label,
        coverRows: [['Period', ctx.per.label], ['Trend grouped by', GNAME[B.gran]], ['Filters', filtersText()], ['Prospects captured in the period', String(inP.length.toLocaleString('en-IN'))], ['Prepared', new Date().toLocaleString() + ' by ' + S.user.name]],
        kpis: [[String(g('Captured')), 'Prospects captured'], [pc(g('Contacted'), g('Captured')), 'Contacted'], [pc(g('Responded'), g('Captured')), 'Responded'], [String(g('RFQ received')), 'RFQs'], [pc(g('RFQ received'), g('Captured')), 'Captured -> RFQ'], [money(inP.reduce((s, p) => s + P.quoteInr(p, lk(p)), 0)), 'Quoted'], [money(inP.reduce((s, p) => s + P.wonInr(p, lk(p)), 0)), 'Won'], [String(ctx.leads.length), 'In the selection']], note: 'RFQ, quote and sale figures come from the Marketing CRM lead each prospect became.' };
      for (const t of tabs) {
        const sec = { name: t, metrics: [] };
        if (t === 'Funnel') {
          const types = [...new Set(inP.map(p => p['Source Type'] || '(none)'))], fr = P.FUNNEL.map(x => x[0]), er = eventRows(ctx), lines = f.map(s => [s.label, String(s.count), inP.length ? Math.round(s.count / inP.length * 100) + '%' : '-']);
          sec.metrics.push({ n: 1, title: 'From capture to sale', unit: 'prospects', total: String(inP.length), avgLine: '', goal: '', bars: inP.length ? funnelChart(f) : null, funnel: 1, empty: !inP.length, table: { head: ['Stage', 'People', '% of captured'], rows: lines, widths: [4, 1.5, 1.5], align: ['l', 'r', 'r'] } });
          sec.metrics.push({ n: 2, title: 'Funnel by type of event', unit: 'prospects', total: '', avgLine: '', goal: '', table: { head: ['Type', ...fr], rows: types.map(x => [x, ...funnelData(inP.filter(p => (p['Source Type'] || '(none)') === x)).map(s => String(s.count))]), widths: [2.2, ...fr.map(() => 1)], align: ['l', ...fr.map(() => 'r')] } });
          sec.metrics.push({ n: 3, title: 'Funnel by event or webinar', unit: 'prospects', total: '', avgLine: '', goal: '', table: { head: ['Event / webinar', ...fr], rows: er.map(r => [r.e.Name, ...funnelData(inP.filter(p => (p['Event Id'] || p.Event) === (r.e.id || r.e.Name))).map(s => String(s.count))]), widths: [3.4, ...fr.map(() => 1)], align: ['l', ...fr.map(() => 'r')] } });
        } else if (t === 'Event ROI') {
          const tt = roiTable(eventRows(ctx)); sec.metrics.push({ n: 1, title: 'Event and webinar results', unit: 'prospects', total: String(inP.length), avgLine: '', goal: '', basis: 'prospects captured in the period; cost is the full cost entered for the event', table: { head: tt.head, rows: [...tt.rows, ...(tt.rows.length ? [tt.total] : [])], widths: [2.7, 1.1, 1.3, 1.2, 1.1, 1.2, 1.3, 1.05, 0.75, 0.95, 1.1, 1.1, 1.2, 1.1, 0.9], align: ['l', 'l', 'l', ...Array(12).fill('r')], boldLast: tt.rows.length > 0 } });
        } else {
          for (const m of M.filter(x => x.tab === t)) {
            const c = buildCard(m, ctx), wide = trendChart(c.res, ctx, { W: 1000, H: 300 }), cat = items(c.res, 25), tot = cat.reduce((s, x) => s + x.v, 0); let cum = 0;
            sec.metrics.push({ empty: !c.it.length, n: m.n, title: m.title, basis: m.basis || '', unit: m.unit, total: fmtV(m, c.total), avgLine: fmtV(m, wide.avg), goal: '', pie: c.pie || null, pareto: c.pareto || null, bars: c.bars || null, trend: { svg: wide.svg, legend: wide.legend, title: 'Trend by ' + GNAME[B.gran] },
              catHead: [m.dimName, m.agg === 'avg' ? 'Average (days)' : 'Count', ...(m.agg === 'avg' ? ['Prospects counted'] : ['Share', 'Cumulative'])], catRows: cat.map(x => { cum += x.v; return m.agg === 'avg' ? [x.label, fmtFull(m, x.v), String(x.n)] : [x.label, String(Math.round(x.v)), (x.v / tot * 100).toFixed(1) + '%', (cum / tot * 100).toFixed(1) + '%']; }),
              bucketHead: ['', ...B.map(b => b.lab), 'Total'], bucketRows: [...[...c.res.dims.entries()].map(([k, o]) => [c.res.label(k), o]).sort((a, b) => totV(m, b[1]) - totV(m, a[1])).slice(0, 8).map(([lab, o]) => [lab, ...B.map((_, i) => fmtV(m, cellV(m, o, i))), fmtV(m, totV(m, o))]), ['All', ...B.map((_, i) => fmtV(m, cellV(m, c.res.tot, i))), fmtV(m, totV(m, c.res.tot))]] });
          }
        }
        doc.sections.push(sec);
      }
      const blob = CRMPDF.build(doc), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Prospects-' + (tabs.length === 1 ? tabs[0].replace(/\s+/g, '-') : 'all-sections') + '-' + ctx.per.from + '_to_' + ctx.per.to + '.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); toast('PDF downloaded');
    } catch (e) { console.error(e); toast('Could not build the PDF: ' + e.message, 'bad'); }
  }
  window.__pre = { M, R, compute, makeCtx, funnelData, eventRows, exportPdf, buildCard };
})();
