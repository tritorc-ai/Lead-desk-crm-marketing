/* Reports - the 21 metrics of the "ERP Based CRM Monthly and Annual Report Format", in the five tabs of the deck.
   Any period (day / week / month / quarter / financial year / custom range), trend grouped by day..year,
   multi-team selection, hover values on every chart, presentation sizes, PDF and Excel download. */
'use strict';
(function () {
  const PAL = ['#2b6a93', '#d98a1f', '#2f9e6e', '#c2503d', '#7a5cb8', '#17a2b8', '#8c6d46', '#e0699a', '#5b7083', '#9bb02c', '#b9852b', '#3b4a9e'];
  const MONF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const TABS = ['RFQs', 'Quotation and Revenue', 'Rejection and Lost Orders', 'Product and Service Mix', 'Sources and Mediums'];
  const TEAM_NAME = { Domestic: 'India (Domestic)', Europe: 'EU (Europe)' };
  const R = { tab: 'RFQs', ptype: 'fy', fy: '', q: 1, month: '', day: '', from: '', to: '', gran: 'auto', lines: 'cat', size: ls.get('crm_rsize') || 'l', allOngoing: false };

  // ------------------------------------------------------------------ metric definitions
  const team = l => [l.Team || '(no team)'];
  const reasons = (k, none) => l => { const a = C.splitMulti(l[k]); return a.length ? a : [none]; };
  const hasNum = v => v !== '' && v != null && !isNaN(v);
  const isProd = l => ['Product', 'Product + Service'].includes(C.psKind(l)), isSvc = l => ['Service', 'Product + Service'].includes(C.psKind(l));
  const isIndia = l => /^india$/i.test(String(l.Country || '').trim());
  const lead = l => l.Date;
  const M = [
    { id: 'rfq', tab: 0, n: 1, title: 'RFQs per month', dimName: 'Team', dim: team, team: 1, inc: () => 1, date: lead, agg: 'n', pie: 1, unit: 'RFQs' },
    { id: 'medium', tab: 0, n: 2, title: 'Paid vs Organic per month', dimName: 'Source medium', dim: l => [l['Source Medium'] || '(blank)'], inc: () => 1, date: lead, agg: 'n', pie: 1, unit: 'RFQs' },
    { id: 'psmix', tab: 0, n: 3, title: 'Product vs Service per month', dimName: 'Type', dim: l => [C.psKind(l)], inc: () => 1, date: lead, agg: 'n', pie: 1, unit: 'RFQs' },
    { id: 'quotes', tab: 1, n: 4, title: 'Quotes per month', dimName: 'Team', dim: team, team: 1, inc: C.isQuote, date: C.quoteDate, agg: 'n', pie: 1, unit: 'quotes', basis: 'counted on the date the quotation was sent' },
    { id: 'sales', tab: 1, n: 5, title: 'Sales per month', dimName: 'Team', dim: team, team: 1, inc: C.isSale, date: C.saleDate, agg: 'n', pie: 1, unit: 'orders won', basis: 'counted on the booking date' },
    { id: 'qvalue', tab: 1, n: 12, title: 'Quotation value per month (₹)', dimName: 'Team', dim: team, team: 1, inc: l => C.isQuote(l) && +l['Quote Value INR'] > 0, date: C.quoteDate, agg: 'sum', val: l => +l['Quote Value INR'], pie: 1, money: 1, unit: '₹ quoted', basis: 'counted on the date the quotation was sent' },
    { id: 'rvalue', tab: 1, n: 13, title: 'Revenue value per month (₹)', dimName: 'Team', dim: team, team: 1, inc: l => C.isSale(l) && +l['Revenue INR'] > 0, date: C.saleDate, agg: 'sum', val: l => +l['Revenue INR'], pie: 1, money: 1, unit: '₹ revenue', basis: 'counted on the booking date' },
    { id: 'tquote', tab: 1, n: 18, title: 'Avg. time to send quotation - Main Category wise (days)', dimName: 'Main Category', dim: l => [l['Main Category'] || '(blank)'], inc: l => hasNum(l['Time to Send Quotation']), date: C.quoteDate, agg: 'avg', val: l => +l['Time to Send Quotation'], bars: 1, unit: 'days', basis: 'from lead date to quotation sent date' },
    { id: 'tsale', tab: 1, n: 19, title: 'Avg. time to sale - Main Category wise (days)', dimName: 'Main Category', dim: l => [l['Main Category'] || '(blank)'], inc: l => C.isSale(l) && hasNum(l['Conversion Time']), date: C.saleDate, agg: 'avg', val: l => +l['Conversion Time'], bars: 1, unit: 'days', basis: 'from lead date to booking date' },
    { id: 'lost', tab: 2, n: 6, title: 'Lost orders per month', dimName: 'Team', dim: team, team: 1, inc: C.isLost, date: lead, agg: 'n', pie: 1, unit: 'lost orders' },
    { id: 'rej', tab: 2, n: 7, title: 'Rejected leads per month', dimName: 'Team', dim: team, team: 1, inc: C.isRej, date: lead, agg: 'n', pie: 1, unit: 'rejected leads' },
    { id: 'lostr', tab: 2, n: 8, title: 'Lost order reasons per month', dimName: 'Reason', dim: reasons('Lost Disposition After Quotation', '(no reason given)'), inc: C.isLost, date: lead, agg: 'n', pie: 1, unit: 'lost orders', basis: 'a lead with several reasons counts once for each reason' },
    { id: 'rejr', tab: 2, n: 9, title: 'Lead reject reasons per month', dimName: 'Reason', dim: reasons('Rejected Reason', '(no reason given)'), inc: C.isRej, date: lead, agg: 'n', pie: 1, pareto: 1, unit: 'rejected leads', basis: 'a lead with several reasons counts once for each reason', rejSplit: 1 },
    { id: 'pcat', tab: 3, n: 10, title: 'Product category mix per month', dimName: 'Product category', dim: l => [l['Product Category'] || '(blank)'], inc: isProd, date: lead, agg: 'n', pie: 1, pareto: 1, unit: 'product RFQs' },
    { id: 'pmain', tab: 3, n: 11, title: 'Main product category mix per month', dimName: 'Main category', dim: l => [l['Main Category'] || '(blank)'], inc: isProd, date: lead, agg: 'n', pie: 1, pareto: 1, unit: 'product RFQs' },
    { id: 'scat', tab: 3, n: 14, title: 'Service category per month', dimName: 'Service category', dim: l => [l['Product Category'] || '(blank)'], inc: isSvc, date: lead, agg: 'n', pie: 1, pareto: 1, unit: 'service RFQs' },
    { id: 'smain', tab: 3, n: 15, title: 'Main service category per month', dimName: 'Main category', dim: l => [l['Main Category'] || '(blank)'], inc: isSvc, date: lead, agg: 'n', pie: 1, pareto: 1, unit: 'service RFQs' },
    { id: 'country', tab: 4, n: 16, title: 'Country mix per month (region wise for India)', dimName: 'Country', dim: l => [l.Country || '(blank)'], inc: () => 1, date: lead, agg: 'n', geo: 1, pareto: 1, unit: 'RFQs' },
    { id: 'source', tab: 4, n: 17, title: 'Source mix per month', dimName: 'Source', dim: l => [l.Source || '(blank)'], inc: () => 1, date: lead, agg: 'n', pie: 1, pareto: 1, unit: 'RFQs' },
    { id: 'industry', tab: 4, n: 20, title: 'Customer industry sector', dimName: 'Industry', dim: l => [l['Industry Type'] || '(blank)'], inc: () => 1, date: lead, agg: 'n', pie: 1, pareto: 1, unit: 'RFQs' },
    { id: 'ctype', tab: 4, n: 21, title: 'Customer type (dealer, EPC, end user …)', dimName: 'Customer type', dim: l => [l['Customer Type'] || '(blank)'], inc: () => 1, date: lead, agg: 'n', pie: 1, pareto: 1, unit: 'RFQs' },
  ];
  const INDIA_STATE = { id: 'istate', dimName: 'State', dim: l => [l['India State'] || '(not identified)'], inc: isIndia, date: lead, agg: 'n', unit: 'RFQs' };
  const INDIA_REGION = { id: 'iregion', dimName: 'Region', dim: l => [C.REGION_OF[l['India State']] || '(not identified)'], inc: isIndia, date: lead, agg: 'n', unit: 'RFQs' };

  // ------------------------------------------------------------------ dates, periods, buckets
  const dn = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
  const ymdOf = n => { const d = new Date(n * 864e5); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  const addDays = (s, k) => ymdOf(dn(s) + k);
  const monthEnd = (y, m) => ymdOf(Date.UTC(y, m, 0) / 864e5);
  const dow = s => new Date(dn(s) * 864e5).getUTCDay();
  const mondayOf = s => addDays(s, -((dow(s) + 6) % 7));
  const QSTART = [4, 7, 10, 1], qOfMonth = m => (m >= 4 ? Math.floor((m - 4) / 3) + 1 : 4);
  const qRange = (a, q) => { const m = QSTART[q - 1], y = q < 4 ? a : a + 1; return [y + '-' + pad(m) + '-01', monthEnd(y, m + 2)]; };
  const fyStart = s => +C.fyOf(s).slice(0, 4), fyName = a => a + '-' + String(a + 1).slice(2);
  const sd = s => +s.slice(8) + ' ' + C.MON[+s.slice(5, 7) - 1];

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
    for (; ; gran = GRANS[GRANS.indexOf(gran) + 1]) { // too many points? use the next coarser grouping
      B = [];
      if (gran === 'day') for (let d = f; d <= t; d++) B.push({ s: ymdOf(d), e: ymdOf(d) });
      else if (gran === 'week') for (let s = dn(mondayOf(win.from)); s <= t; s += 7) B.push({ s: ymdOf(s), e: ymdOf(s + 6) });
      else if (gran === 'month') { let y = +win.from.slice(0, 4), m = +win.from.slice(5, 7); for (; ;) { const s = y + '-' + pad(m) + '-01'; if (dn(s) > t) break; B.push({ s, e: monthEnd(y, m) }); if (++m > 12) { m = 1; y++; } } }
      else if (gran === 'quarter') { let a = fyStart(win.from), q = qOfMonth(+win.from.slice(5, 7)); for (; ;) { const [s, e] = qRange(a, q); if (dn(s) > t) break; B.push({ s, e, a, q }); if (++q > 4) { q = 1; a++; } } }
      else { let a = fyStart(win.from); for (; ;) { const s = a + '-04-01'; if (dn(s) > t) break; B.push({ s, e: a + 1 + '-03-31', a }); a++; } }
      if (B.length <= 400 || gran === 'year') break;
    }
    const f0 = dn(B[0].s), y0 = +B[0].s.slice(0, 4), m0 = +B[0].s.slice(5, 7), oneFY = C.fyOf(B[0].s) === C.fyOf(B[B.length - 1].e);
    B.gran = gran;
    B.idx = { day: d => dn(d) - f0, week: d => Math.floor((dn(d) - f0) / 7), month: d => +d.slice(0, 4) * 12 + +d.slice(5, 7) - (y0 * 12 + m0), quarter: d => fyStart(d) * 4 + qOfMonth(+d.slice(5, 7)) - (B[0].a * 4 + B[0].q), year: d => fyStart(d) - B[0].a }[gran];
    B.forEach(b => {
      const y = +b.s.slice(0, 4), m = +b.s.slice(5, 7);
      if (gran === 'day') { b.lab = sd(b.s); b.long = DAYS[dow(b.s)] + ' ' + sd(b.s) + ' ' + y; }
      else if (gran === 'week') { b.lab = sd(b.s); b.long = 'Week ' + sd(b.s) + ' – ' + sd(b.e) + ' ' + b.e.slice(0, 4); }
      else if (gran === 'month') { b.lab = C.MON[m - 1] + (oneFY ? '' : ' ' + String(y).slice(2)); b.long = MONF[m - 1] + ' ' + y; }
      else if (gran === 'quarter') { b.lab = 'Q' + b.q + ' FY' + C.fyShort(fyName(b.a)); b.long = 'Q' + b.q + ' FY ' + fyName(b.a) + ' (' + C.MON[+b.s.slice(5, 7) - 1] + '–' + C.MON[+b.e.slice(5, 7) - 1] + ')'; }
      else { b.lab = 'FY ' + fyName(b.a); b.long = b.lab; }
      b.months = gran === 'day' ? 1 / 30.4375 : gran === 'week' ? 7 / 30.4375 : gran === 'month' ? 1 : gran === 'quarter' ? 3 : 12;
    });
    return B;
  }
  // which leads the report covers: every lead, only Meta Ads leads, or everything except them. Opened from the Meta Leads tab it starts on Meta.
  const SC = { v: '' }, META_SRC = 'Meta Ads Form fill up';
  const scopeOk = l => (SC.v === 'meta' ? l.Source === META_SRC : SC.v === 'nometa' ? l.Source !== META_SRC : true);
  const SCOPES = [['all', 'All leads'], ['meta', 'Meta Ads leads'], ['nometa', 'Without Meta leads']];
  window.repScopeReset = () => { SC.v = ''; };
  function makeCtx() {
    const per = period(), win = per.days < 5 && R.gran === 'auto' ? { from: per.to.slice(0, 8) + '01', to: monthEnd(+per.to.slice(0, 4), +per.to.slice(5, 7)), expanded: 1 } : { from: per.from, to: per.to };
    win.days = dn(win.to) - dn(win.from) + 1;
    let g = R.gran; if (g === 'auto') g = win.days <= 31 ? 'day' : win.days <= 100 ? 'week' : win.days <= 400 ? 'month' : 'quarter';
    if (g === 'year' && win.days < 28) g = 'day'; // a single financial-year bucket for a short window is useless
    const B = makeBuckets(win, g), td = today(), last = B.filter(b => b.s <= td).length - 1;
    return { leads: view(true).filter(scopeOk), per, win, B, last: last < 0 ? B.length - 1 : last };
  }

  // ------------------------------------------------------------------ numbers
  const norm = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
  const mkO = nb => ({ n: Array(nb).fill(0), s: Array(nb).fill(0), c: Array(nb).fill(0), tn: 0, ts: 0, tc: 0 });
  function compute(m, ctx) {
    const { leads, per, win, B } = ctx, nb = B.length, dims = new Map(), series = new Map(), labels = new Map(), tot = mkO(nb);
    let used = 0, usedLeadDate = 0;
    const get = (map, key) => { let o = map.get(key); if (!o) { o = mkO(nb); map.set(key, o); } return o; };
    for (const l of leads) {
      if (!m.inc(l)) continue;
      const d = m.date(l); if (!d) continue; const inP = d >= per.from && d <= per.to, inW = d >= win.from && d <= win.to; if (!inP && !inW) continue;
      const v = m.agg === 'n' ? 1 : m.val(l); if (!isFinite(v)) continue; const bi = inW ? B.idx(d) : -1;
      const add = o => { if (bi >= 0 && bi < nb) { o.n[bi]++; o.s[bi] += v; o.c[bi]++; } if (inP) { o.tn++; o.ts += v; o.tc++; } };
      if (inP) { used++; if (['quotes', 'qvalue', 'tquote'].includes(m.id) && !l['Quotation Sent Date']) usedLeadDate++; if (['sales', 'rvalue', 'tsale'].includes(m.id) && !l['Booking Date'] && !l['Conversion Date']) usedLeadDate++; }
      add(tot); add(get(series, l.Team || '(no team)'));
      for (const raw of m.dim(l)) { const k = norm(raw); add(get(dims, k)); const lc = labels.get(k) || {}; lc[raw] = (lc[raw] || 0) + 1; labels.set(k, lc); }
    }
    const label = k => Object.entries(labels.get(k)).sort((a, b) => b[1] - a[1])[0][0];
    return { m, nb, dims, series, tot, label, used, usedLeadDate };
  }
  const cellV = (m, o, i) => (m.agg === 'n' ? o.n[i] : m.agg === 'sum' ? o.s[i] : o.c[i] ? o.s[i] / o.c[i] : null);
  const totV = (m, o) => (m.agg === 'n' ? o.tn : m.agg === 'sum' ? o.ts : o.tc ? o.ts / o.tc : 0);
  const fmtV = (m, v) => (v == null ? '' : m.money ? '₹' + C.compact(v) : m.agg === 'avg' ? (Math.round(v * 10) / 10).toString() : Math.round(v).toLocaleString('en-IN'));
  const fmtFull = (m, v) => (v == null ? '–' : m.money ? '₹' + C.inr(Math.round(v)) : m.agg === 'avg' ? (Math.round(v * 10) / 10) + ' days' : Math.round(v).toLocaleString('en-IN'));
  function items(res, top) {
    let a = [...res.dims.entries()].map(([k, o]) => ({ label: res.label(k), v: totV(res.m, o), k, n: o.tn })).filter(x => x.v > 0);
    a.sort((x, y) => y.v - x.v);
    if (top && a.length > top) { const rest = a.slice(top - 1); a = a.slice(0, top - 1); a.push({ label: 'Others (' + rest.length + ')', v: rest.reduce((s, x) => s + x.v, 0), n: rest.reduce((s, x) => s + x.n, 0), others: 1 }); }
    return a;
  }
  const teamsAll = () => (S.M.lists.Team || []).slice(); // the real teams (Admin > Dropdown lists > Team)
  const otherTeams = () => { const m = new Set(teamsAll()), s = new Set(); S.L.forEach(l => { const t = l.Team || ''; if (!m.has(t)) s.add(t === '' ? '(blank)' : t); }); return [...s]; };
  const teamColor = t => { const i = teamsAll().indexOf(t); return i < 0 ? '#9aa8ba' : PAL[i % PAL.length]; };
  const teamsText = () => (S.f.Team && S.f.Team.size ? [...S.f.Team].map(t => TEAM_NAME[t] || t).join(', ') : 'All teams');

  // ------------------------------------------------------------------ charts (SVG strings; data-tip = hover text)
  const tip = h => ` data-tip="${esc(h)}"`;
  const tipRow = (name, val, col, bold) => `<div class="r"${bold ? ' style="font-weight:700;border-top:1px solid #ffffff40;margin-top:3px;padding-top:3px"' : ''}><span>${col ? `<i class="d" style="background:${col}"></i>` : ''}${esc(name)}</span><b>${val}</b></div>`;
  const ang = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  function pieChart(it, m) {
    const tot = it.reduce((s, x) => s + x.v, 0); if (!tot) return null;
    const cx = 120, cy = 120, r = 112, colOf = (x, i) => (m.team ? teamColor(x.label) : PAL[i % PAL.length]); let a0 = -Math.PI / 2, h = '';
    it.forEach((x, i) => {
      const f = x.v / tot, a1 = a0 + f * 2 * Math.PI, col = colOf(x, i), [x0, y0] = ang(cx, cy, r, a0), [x1, y1] = ang(cx, cy, r, a1);
      const t = tip(`<div class="tt">${esc(x.label)}</div>${tipRow(fmtFull(m, x.v), (f * 100).toFixed(1) + '%', col)}`);
      h += f > 0.9999 ? `<circle class="sl" cx="${cx}" cy="${cy}" r="${r}" fill="${col}" stroke="#fff" stroke-width="1.5"${t}/>` : `<path class="sl" d="M${cx},${cy} L${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 ${f > 0.5 ? 1 : 0} 1 ${x1.toFixed(1)},${y1.toFixed(1)} Z" fill="${col}" stroke="#fff" stroke-width="1.5"${t}/>`;
      if (f >= 0.055) { const [tx, ty] = ang(cx, cy, r * (f > 0.9999 ? 0 : 0.64), (a0 + a1) / 2); h += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="11.5" font-weight="700" fill="#fff" stroke="#0007" stroke-width="2.5" paint-order="stroke" pointer-events="none">${m.money ? (f * 100).toFixed(1) + '%' : fmtV(m, x.v) + ' (' + (f * 100).toFixed(1) + '%)'}</text>`; }
      a0 = a1;
    });
    return { svg: `<svg class="c-pie" viewBox="0 0 240 240" role="img" aria-label="Share pie">${h}</svg>`, legend: it.map((x, i) => ({ label: x.label, color: colOf(x, i), val: fmtV(m, x.v), pct: (x.v / tot * 100).toFixed(1) + '%' })), total: tot };
  }
  const legendHTML = lg => `<div class="lg">${lg.map(x => `<div><i style="background:${x.color}"></i><span title="${esc(x.label)}">${esc(x.label.length > 30 ? x.label.slice(0, 29) + '…' : x.label)}</span><span class="n">${x.val} · ${x.pct}</span></div>`).join('')}</div>`;
  function niceAxis(max, whole) { // whole = counts: never use fractional steps
    if (!(max > 0)) return whole ? { top: 1, step: 1 } : { top: 1, step: 0.25 };
    const raw = max / 5, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; let step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; if (whole && step < 1) step = 1;
    return { top: Math.round(Math.ceil(max / step - 1e-9) * step * 1e6) / 1e6, step };
  }
  function paretoChart(it, m) {
    if (!it.length) return null;
    const W = 560, H = 300, L = 62, Rm = 44, T = 22, Bm = 92, pw = W - L - Rm, ph = H - T - Bm, tot = it.reduce((s, x) => s + x.v, 0), ax = niceAxis(Math.max(...it.map(x => x.v)), m.agg === 'n'), mx = ax.top;
    const bw = pw / it.length, y = v => T + ph - (v / mx) * ph, yp = p => T + ph - p * ph;
    let h = '', cum = 0, pts = [], hov = '';
    for (let v = 0; v <= mx + 1e-9; v += ax.step) h += `<line x1="${L}" x2="${W - Rm}" y1="${y(v)}" y2="${y(v)}" stroke="#e3e8ef"/><text x="${L - 5}" y="${y(v) + 4}" text-anchor="end" font-size="10.5" fill="#66758a">${fmtV(m, v)}</text>`;
    for (let i = 0; i <= 4; i++) h += `<text x="${W - Rm + 5}" y="${yp(i / 4) + 4}" font-size="10.5" fill="#b0700f">${i * 25}%</text>`;
    it.forEach((x, i) => {
      const bx = L + i * bw + bw * 0.14, w = bw * 0.72, by = y(x.v); cum += x.v; const cp = cum / tot, cx = bx + w / 2; pts.push([cx, yp(cp), cp]);
      const t = tip(`<div class="tt">${esc(x.label)}</div>${tipRow(m.dimName === 'State' || m.dimName === 'Region' ? 'RFQs' : 'Value', fmtFull(m, x.v))}${tipRow('Share', (x.v / tot * 100).toFixed(1) + '%')}${tipRow('Cumulative', (cp * 100).toFixed(1) + '%')}`);
      h += `<rect class="br" x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${w.toFixed(1)}" height="${(T + ph - by).toFixed(1)}" fill="${x.others ? '#9aa8ba' : '#2b6a93'}" rx="2"/>`;
      h += `<text x="${cx.toFixed(1)}" y="${(by - 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1b2430" pointer-events="none">${fmtV(m, x.v)}</text>`;
      if (T + ph - by > 28) h += `<text x="${cx.toFixed(1)}" y="${(T + ph - 7).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#fff" pointer-events="none">${(x.v / tot * 100).toFixed(1)}%</text>`;
      const lab = x.label.length > 17 ? x.label.slice(0, 16) + '…' : x.label;
      h += `<text transform="translate(${cx.toFixed(1)},${T + ph + 10}) rotate(-38)" text-anchor="end" font-size="10.5" fill="#1b2430" pointer-events="none">${esc(lab)}</text>`;
      hov += `<rect class="hit" x="${(L + i * bw).toFixed(1)}" y="${T}" width="${bw.toFixed(1)}" height="${ph + Bm}" fill="transparent"${t}/>`;
    });
    h += `<polyline fill="none" stroke="#d98a1f" stroke-width="2.2" points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" pointer-events="none"/>` + pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="#d98a1f" pointer-events="none"/><text x="${p[0].toFixed(1)}" y="${(p[1] - 6).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#8a5a0a" pointer-events="none">${(p[2] * 100).toFixed(0)}%</text>`).join('');
    return `<svg class="c-par" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pareto chart">${h}<line x1="${L}" x2="${L}" y1="${T}" y2="${T + ph}" stroke="#9aa8ba"/><line x1="${W - Rm}" x2="${W - Rm}" y1="${T}" y2="${T + ph}" stroke="#9aa8ba"/>${hov}</svg>`;
  }
  const PARETO_KEY = '<div class="note"><span style="color:#2b6a93">■</span> count &nbsp; <span style="color:#d98a1f">●—</span> cumulative share (right axis)</div>';
  function hbarChart(it, m) {
    if (!it.length) return null;
    const W = 560, rowH = 24, Lm = 210, H = it.length * rowH + 8, mx = niceAxis(Math.max(...it.map(x => x.v))).top;
    return `<svg class="c-bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Average days by category">${it.map((x, i) => {
      const w = (x.v / mx) * (W - Lm - 60), yy = 4 + i * rowH, lab = x.label.length > 32 ? x.label.slice(0, 31) + '…' : x.label, col = PAL[i % PAL.length];
      return `<text x="${Lm - 8}" y="${yy + 15}" text-anchor="end" font-size="11.5">${esc(lab)}</text><rect class="br" x="${Lm}" y="${yy + 3}" width="${Math.max(1, w).toFixed(1)}" height="16" fill="${col}" rx="2"${tip(`<div class="tt">${esc(x.label)}</div>${tipRow('Average', fmtFull(m, x.v), col)}${tipRow('Leads counted', x.n)}`)}/><text x="${(Lm + w + 5).toFixed(1)}" y="${yy + 15}" font-size="11.5" font-weight="700" pointer-events="none">${fmtV(m, x.v)}</text>`;
    }).join('')}</svg>`;
  }
  function trendChart(res, ctx, o) {
    o = o || {}; const m = res.m, B = ctx.B, nb = B.length, W = o.W || 900, H = o.H || 330, rot = nb > 12 && (B.gran === 'day' || B.gran === 'week' || nb > 18);
    const L = 62, Rm = 18, T = 16, Bm = rot ? 54 : 32, pw = W - L - Rm, ph = H - T - Bm, byTeam = R.lines === 'team';
    const src = byTeam ? [...res.series.entries()].map(([k, v]) => [k, v, k]) : [...res.dims.entries()].map(([k, v]) => [k, v, res.label(k)]);
    const ranked = src.map(([k, v, name]) => ({ name, o: v, sum: v.tn })).sort((a, b) => b.sum - a.sum).slice(0, 7);
    ranked.forEach((t, i) => (t.col = byTeam ? teamColor(t.name) : PAL[i % PAL.length]));
    const last = ctx.last, upto = arr => arr.map((v, i) => (i > last && !v ? null : v));
    const totArr = upto([...Array(nb).keys()].map(i => cellV(m, res.tot, i)));
    const avgSet = totArr.slice(0, last + 1).filter(v => v != null), avg = avgSet.length ? avgSet.reduce((a, b) => a + b, 0) / avgSet.length : 0;
    const gm = S.goals[goalKey(m)] || 0, goal = gm ? (m.agg === 'avg' ? gm : gm * B[0].months) : 0;
    const allv = [...totArr, goal, avg].filter(v => v != null && isFinite(v)), ax = niceAxis(Math.max(...allv, 1), m.agg === 'n'), mx = ax.top;
    const x = i => L + (i + 0.5) * (pw / nb), y = v => T + ph - (v / mx) * ph, bwid = pw / nb;
    let h = '';
    for (let v = 0; v <= mx + 1e-9; v += ax.step) h += `<line x1="${L}" x2="${W - Rm}" y1="${y(v)}" y2="${y(v)}" stroke="#e3e8ef"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" font-size="10.5" fill="#66758a">${fmtV(m, v)}</text>`;
    const step = Math.ceil(nb / (rot ? 24 : 14));
    B.forEach((b, i) => { if (i % step) return; h += rot ? `<text transform="translate(${x(i).toFixed(1)},${H - Bm + 14}) rotate(-40)" text-anchor="end" font-size="10.5" fill="#445">${esc(b.lab)}</text>` : `<text x="${x(i).toFixed(1)}" y="${H - 9}" text-anchor="middle" font-size="11" fill="#445">${esc(b.lab)}</text>`; });
    const line = (arr, col, w) => { let d = '', pen = false; arr.forEach((v, i) => { if (v == null) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1); pen = true; }); return d ? `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round" pointer-events="none"/>` : ''; };
    const dots = (arr, col, r) => (nb <= 24 ? arr.map((v, i) => (v == null ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${r}" fill="${col}" pointer-events="none"/>`)).join('') : '');
    ranked.forEach(t => { t.arr = upto([...Array(nb).keys()].map(i => cellV(m, t.o, i))); h += line(t.arr, t.col, nb > 60 ? 1.2 : 1.7) + dots(t.arr, t.col, 2.6); });
    h += line(totArr, '#1b2430', nb > 60 ? 2 : 2.8) + dots(totArr, '#1b2430', 3);
    h += `<line x1="${L}" x2="${W - Rm}" y1="${y(avg)}" y2="${y(avg)}" stroke="#d98a1f" stroke-width="1.8" stroke-dasharray="6 4" pointer-events="none"/><text x="${W - Rm}" y="${y(avg) - 4}" text-anchor="end" font-size="10.5" fill="#8a5a0a" font-weight="700" pointer-events="none">average ${fmtV(m, avg)}</text>`;
    if (goal) h += `<line x1="${L}" x2="${W - Rm}" y1="${y(goal)}" y2="${y(goal)}" stroke="#c2503d" stroke-width="2" stroke-dasharray="2 4" pointer-events="none"/><text x="${L + 4}" y="${y(goal) - 4}" font-size="10.5" fill="#c2503d" font-weight="700" pointer-events="none">goal ${fmtV(m, goal)}</text>`;
    // hover: one band per period, listing every line's value
    let hov = '';
    B.forEach((b, i) => {
      const rows = ranked.filter(t => t.arr[i] != null).sort((p, q) => (q.arr[i] || 0) - (p.arr[i] || 0)).map(t => tipRow(t.name, fmtFull(m, t.arr[i]), t.col)).join('');
      const t = `<div class="tt">${esc(b.long)}</div>${rows}${tipRow('All', fmtFull(m, totArr[i]), '', 1)}${goal ? tipRow('Goal', fmtV(m, goal)) : ''}`;
      const dd = ranked.filter(r => r.arr[i] != null).map(r => `<circle class="hd" cx="${x(i).toFixed(1)}" cy="${y(r.arr[i]).toFixed(1)}" r="4.6" fill="${r.col}" stroke="#fff" stroke-width="1.5"/>`).join('') + (totArr[i] != null ? `<circle class="hd" cx="${x(i).toFixed(1)}" cy="${y(totArr[i]).toFixed(1)}" r="5" fill="#1b2430" stroke="#fff" stroke-width="1.5"/>` : '');
      hov += `<g class="col"><rect class="hit" x="${(L + i * bwid).toFixed(1)}" y="${T}" width="${bwid.toFixed(1)}" height="${ph + 2}" fill="transparent"${tip(t)}/><line class="gd" x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${T}" y2="${T + ph}" stroke="#1b2430" stroke-opacity=".35" stroke-dasharray="3 3"/>${dd}</g>`;
    });
    const legend = [{ label: 'All', color: '#1b2430' }, ...ranked.map(t => ({ label: t.name, color: t.col })), { label: 'Average', color: '#d98a1f', dash: 1 }, ...(goal ? [{ label: 'Goal', color: '#c2503d', dash: 1 }] : [])];
    return { svg: `<svg class="c-trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Trend">${h}<line x1="${L}" x2="${L}" y1="${T}" y2="${T + ph}" stroke="#9aa8ba"/>${hov}</svg>`, legend, avg, goal, ranked, totArr };
  }
  const trendLegendHTML = lg => `<div class="lg" style="display:flex;flex-wrap:wrap;gap:4px 14px;max-height:none;margin-top:4px">${lg.map(x => `<div><i style="background:${x.color};${x.dash ? 'border-radius:0;height:3px' : ''}"></i>${esc(x.label)}</div>`).join('')}</div>`;

  // ------------------------------------------------------------------ geo intensity map
  const ATLAS = { 'bosnia and herzegovina': 'Bosnia and Herz.', 'central african republic': 'Central African Rep.', 'democratic republic of the congo': 'Dem. Rep. Congo', 'dominican republic': 'Dominican Rep.', 'equatorial guinea': 'Eq. Guinea', 'eswatini': 'eSwatini', 'ivory coast': "Côte d'Ivoire", 'south sudan': 'S. Sudan', 'western sahara': 'W. Sahara', 'solomon islands': 'Solomon Is.' };
  const DOTS = { 'Singapore': [1.35, 103.8], 'Bahrain': [26.07, 50.55], 'Hong Kong': [22.3, 114.2], 'Maldives': [3.2, 73.2], 'Mauritius': [-20.2, 57.5], 'Malta': [35.9, 14.4], 'Barbados': [13.2, -59.5], 'Cape Verde': [16, -24], 'Comoros': [-11.9, 43.3], 'Andorra': [42.5, 1.5] };
  const GEO = { paths: null, loading: null };
  function loadGeo() {
    if (GEO.paths) return Promise.resolve(GEO.paths);
    if (GEO.loading) return GEO.loading;
    GEO.loading = fetch('/vendor/world-110m.json').then(r => r.json()).then(t => {
      const [sx, sy] = t.transform.scale, [tx, ty] = t.transform.translate, W = 720, H = 280;
      const arcs = t.arcs.map(a => { let x = 0, y = 0; return a.map(p => { x += p[0]; y += p[1]; return [x * sx + tx, y * sy + ty]; }); });
      const proj = ([lo, la]) => [((lo + 180) / 360 * W).toFixed(1), ((84 - Math.max(-56, la)) / 140 * H).toFixed(1)];
      const ring = idx => { // shapes that cross the 180° line (Russia, Fiji) are unwrapped and drawn again on the other edge
        let pts = []; idx.forEach(i => { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; pts = pts.concat(pts.length ? a.slice(1) : a); });
        let prev = pts[0][0]; const un = pts.map(([lo, la], i) => { if (i) { while (lo - prev > 180) lo -= 360; while (prev - lo > 180) lo += 360; } prev = lo; return [lo, la]; });
        const mk = dx => 'M' + un.map(p => proj([p[0] + dx, p[1]]).join(',')).join('L') + 'Z', xs = un.map(p => p[0]), hi = Math.max(...xs), lo2 = Math.min(...xs);
        return mk(0) + (hi > 180 ? mk(-360) : '') + (lo2 < -180 ? mk(360) : '');
      };
      const paths = {};
      t.objects.countries.geometries.forEach(g => { const nm = g.properties.name; if (nm === 'Antarctica') return; const polys = g.type === 'Polygon' ? [g.arcs] : g.type === 'MultiPolygon' ? g.arcs : []; paths[nm] = polys.map(p => p.map(ring).join('')).join(''); });
      GEO.paths = { paths, proj }; return GEO.paths;
    });
    return GEO.loading;
  }
  const atlasName = c => { const a = C.COUNTRY_ALIAS[norm(c)], n = a || c; return ATLAS[norm(n)] || n; };
  const blue = f => { const t = Math.sqrt(f), a = [201, 221, 252], b = [20, 74, 190]; return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',') + ')'; };
  function geoChart(it, g, m) {
    const counts = {}; let tot = 0; it.forEach(x => { if (x.label === '(blank)') return; const n = atlasName(x.label); counts[n] = (counts[n] || 0) + x.v; tot += x.v; });
    const mx = Math.max(1, ...Object.values(counts)), W = 720, H = 280, tp = (nm, v) => tip(`<div class="tt">${esc(nm)}</div>${tipRow(m.unit, v)}${tot ? tipRow('Share', (v / tot * 100).toFixed(1) + '%') : ''}`);
    let h = `<rect width="${W}" height="${H}" fill="#262b36" rx="6"/>`;
    Object.entries(g.paths).forEach(([nm, d]) => { const v = counts[nm] || 0; h += `<path class="cn" d="${d}" fill="${v ? blue(v / mx) : '#f1f3f6'}" stroke="#262b36" stroke-width=".35"${tp(nm, v)}/>`; });
    Object.entries(DOTS).forEach(([nm, ll]) => { const v = counts[nm]; if (!v) return; const [px, py] = g.proj([ll[1], ll[0]]); h += `<circle class="cn" cx="${px}" cy="${py}" r="4.5" fill="${blue(v / mx)}" stroke="#fff" stroke-width="1"${tp(nm, v)}/>`; });
    h += `<defs><linearGradient id="gg"><stop offset="0" stop-color="${blue(0.02)}"/><stop offset="1" stop-color="${blue(1)}"/></linearGradient></defs><rect x="14" y="${H - 22}" width="110" height="8" fill="url(#gg)" rx="2"/><text x="14" y="${H - 27}" font-size="10" fill="#cfd6e2">1</text><text x="124" y="${H - 27}" font-size="10" fill="#cfd6e2" text-anchor="end">${mx}</text>`;
    return { svg: `<svg class="c-geo" viewBox="0 0 ${W} ${H}" role="img" aria-label="Geo intensity map">${h}</svg>`, missing: Object.keys(counts).filter(n => !g.paths[n] && !DOTS[n]) };
  }

  // ------------------------------------------------------------------ goals
  function goalKey(m) {
    const e = S.f.entity && S.f.entity.size === 1 ? [...S.f.entity][0] : 'ALL', t = S.f.Team && S.f.Team.size === 1 ? [...S.f.Team][0] : 'ALL';
    return e + '|' + m.id + '|' + t;
  }
  const canGoal = () => ['admin', 'marketing'].includes(S.user.role);
  window.setGoal = async (key, v) => { try { const r = await api('/api/goals', 'PUT', { key, value: v }); S.goals = r.goals; renderReports(); } catch (e) { toast(e.message, 'bad'); } };

  // ------------------------------------------------------------------ one metric = one card
  function buildCard(m, ctx) {
    const res = compute(m, ctx), top = m.id === 'country' ? 15 : 9, it = items(res, top), c = { m, res, it, total: totV(m, res.tot), sub: [] };
    if (m.basis) c.sub.push(m.basis);
    if (res.usedLeadDate) c.sub.push(res.usedLeadDate + ' of ' + res.used + ' used the lead date because no ' + (/quot/.test(m.basis || '') ? 'quotation-sent' : 'booking') + ' date is filled in');
    if (m.pie) c.pie = pieChart(it, m);
    if (m.pareto || m.geo) { c.paretoItems = items(res, m.id === 'country' ? 15 : 12); c.pareto = paretoChart(c.paretoItems, m); }
    if (m.bars) { c.barItems = items(res, 0).slice(0, 12); c.bars = hbarChart(c.barItems, m); }
    if (m.geo) {
      const st = compute(INDIA_STATE, ctx), rg = compute(INDIA_REGION, ctx), a = items(st, 14), b = items(rg, 8);
      if (a.length) c.india = { pie: pieChart(b, INDIA_REGION), pareto: paretoChart(a, INDIA_STATE), stateItems: a, regionItems: b };
    }
    if (m.rejSplit) { let j = 0, u = 0, o = 0; const jl = (S.M.lists['Junk Reason'] || []).map(norm), ul = (S.M.lists['Unqualified Reason'] || []).map(norm); res.dims.forEach((v, k) => { const n = v.tn; if (jl.includes(k)) j += n; else if (ul.includes(k)) u += n; else o += n; }); c.rej = { j, u, o }; }
    c.trend = trendChart(res, ctx);
    return c;
  }
  function cardInner(c, ctx) {
    const m = c.m; let body = '';
    const per = `<b>${esc(ctx.per.label)}</b> · ${esc(m.unit)}: <b>${fmtV(m, c.total)}</b>`;
    if (m.pie) body += `<div class="rrow"><div>${per}${c.pie ? `<div class="pie">${c.pie.svg}${legendHTML(c.pie.legend)}</div>` : '<div class="empty">No data for this period</div>'}</div>${m.pareto ? `<div><b>Pareto</b> · ${esc(m.dimName)}${c.pareto ? c.pareto + PARETO_KEY : '<div class="empty">No data for this period</div>'}</div>` : ''}</div>`;
    if (m.bars) body += `<div class="rrow"><div>${per.replace(m.unit + ':', 'average days:')}${c.bars ? `<div>${c.bars}</div>` : '<div class="empty">No data for this period</div>'}</div></div>`;
    if (m.geo) body += `<div class="rrow maprow"><div><b>${esc(ctx.per.label)}</b> · geo intensity<div data-geo="${m.id}"><div class="empty">Loading map…</div></div></div><div><b>Pareto</b> · ${esc(m.dimName)}${c.pareto ? c.pareto + PARETO_KEY : '<div class="empty">No data for this period</div>'}</div></div>` +
      (c.india ? `<div class="rrow" style="margin-top:12px"><div><b>India by region</b>${c.india.pie ? `<div class="pie">${c.india.pie.svg}${legendHTML(c.india.pie.legend)}</div>` : ''}</div><div><b>India by state</b> · Pareto${c.india.pareto}${PARETO_KEY}</div></div><div class="note">The state comes from the “India state” field. It is filled in automatically from the Location text and can be corrected in the lead.</div>` : '');
    if (c.rej) body += `<div class="note" style="margin-top:6px"><b>Junk</b> (marketing lead not good): ${c.rej.j} · <b>Unqualified</b> (good lead, we cannot serve it): ${c.rej.u}${c.rej.o ? ' · other/older wording: ' + c.rej.o : ''}</div>`;
    const gk = goalKey(m), gm = S.goals[gk] || 0, B = ctx.B;
    body += `<div style="margin-top:12px"><div class="row"><b>Trend by ${GNAME[B.gran]} · ${esc(ctx.win.from === ctx.per.from && ctx.win.to === ctx.per.to ? ctx.per.label : C.fmtDate(ctx.win.from) + ' to ' + C.fmtDate(ctx.win.to))}</b><span class="grow"></span><span class="goal">Goal per month <input type="number" step="any" value="${gm || ''}" ${canGoal() ? '' : 'disabled'} onchange="setGoal('${esc(gk)}',this.value)" title="${esc(gk)}"> ${m.agg !== 'avg' && B.gran !== 'month' && gm ? `<span class="note">(drawn as ${fmtV(m, c.trend.goal)} per ${GNAME[B.gran]})</span>` : ''}</span></div>${c.trend.svg}${trendLegendHTML(c.trend.legend)}</div>`;
    return body;
  }
  function cardHTML(c, ctx) {
    const m = c.m;
    return `<div class="rcard" data-m="${m.id}"><h3>${m.n}. ${esc(m.title)}<small>${esc(c.sub.join(' · '))}</small><span class="grow"></span><button class="g pbtn" data-present="${m.id}" title="Show this chart full screen (Esc to close)">⛶ Present</button></h3>${cardInner(c, ctx)}</div>`;
  }
  function fillGeo(root, cards, ctx) {
    const box = root.querySelector('[data-geo]'); if (!box) return;
    const c = cards.find(x => x.m.geo); if (!c) return;
    loadGeo().then(g => { const r = geoChart(items(c.res, 0), g, c.m); box.innerHTML = r.svg + (r.missing.length ? `<div class="note">Not drawn on the map: ${esc(r.missing.join(', '))}</div>` : ''); }).catch(() => (box.innerHTML = '<div class="empty">Map data could not be loaded</div>'));
  }

  // ------------------------------------------------------------------ hover tooltip (works on the page and inside the full-screen view)
  let tipEl = null;
  function tipShow(html, x, y) {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.id = 'tip'; }
    const host = topHost(); if (tipEl.parentNode !== host) host.appendChild(tipEl);
    tipEl.innerHTML = html; tipEl.style.display = 'block';
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight; let l = x + 16, t = y + 16;
    if (l + w > innerWidth - 8) l = x - w - 16; if (t + h > innerHeight - 8) t = Math.max(8, y - h - 12);
    tipEl.style.left = Math.max(8, l) + 'px'; tipEl.style.top = t + 'px';
  }
  const tipHide = () => { if (tipEl) tipEl.style.display = 'none'; };
  document.addEventListener('mousemove', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) tipShow(t.getAttribute('data-tip'), e.clientX, e.clientY); else tipHide(); });
  document.addEventListener('mouseleave', tipHide); document.addEventListener('scroll', tipHide, true);

  // ------------------------------------------------------------------ the page
  const fyList = () => { const s = new Set(); S.L.forEach(l => [l.Date, l['Quotation Sent Date'], l['Booking Date']].forEach(d => { const f = C.fyOf(d); if (f) s.add(f); })); return [...s].sort().reverse(); };
  function ensureState(fys) {
    const td = today();
    if (!R.fy || !fys.includes(R.fy)) { const t = S.f.FY && S.f.FY.size === 1 ? [...S.f.FY][0] : ''; R.fy = fys.includes(t) ? t : fys.includes(C.fyNow()) ? C.fyNow() : fys[0] || C.fyNow(); }
    if (!R.month) R.month = td.slice(0, 7); if (!R.day) R.day = td; if (!R.from) R.from = R.fy.slice(0, 4) + '-04-01'; if (!R.to) R.to = td;
  }
  function pickerHTML(fys) {
    const fySel = `<select id="rFy">${fys.map(f => `<option ${f === R.fy ? 'selected' : ''}>${f}</option>`).join('')}</select>`;
    if (R.ptype === 'fy') return `<label>Financial year ${fySel}</label>`;
    if (R.ptype === 'quarter') return `<label>Financial year ${fySel}</label><label>Quarter <select id="rQ">${[1, 2, 3, 4].map(q => `<option value="${q}" ${q === R.q ? 'selected' : ''}>Q${q} (${C.MON[QSTART[q - 1] - 1]}–${C.MON[(QSTART[q - 1] + 1) % 12]})</option>`).join('')}</select></label>`;
    if (R.ptype === 'month') return `<label>Month <input type="month" id="rMonth" value="${R.month}"></label>`;
    if (R.ptype === 'week') return `<label>Any day in the week <input type="date" id="rDay" value="${R.day}"></label>`;
    if (R.ptype === 'day') return `<label>Day <input type="date" id="rDay" value="${R.day}"></label>`;
    return `<label>From <input type="date" id="rFrom" value="${R.from}"></label><label>To <input type="date" id="rTo" value="${R.to}"></label>`;
  }
  const QUICK = [['', 'Quick select…'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['thisweek', 'This week'], ['lastweek', 'Last week'], ['thismonth', 'This month'], ['lastmonth', 'Last month'], ['thisq', 'This quarter'], ['lastq', 'Last quarter'], ['thisfy', 'This financial year'], ['lastfy', 'Last financial year'], ['l30', 'Last 30 days'], ['l90', 'Last 90 days']];
  function quick(k) {
    const td = today(), a = fyStart(td), q = qOfMonth(+td.slice(5, 7));
    if (k === 'today') Object.assign(R, { ptype: 'day', day: td });
    else if (k === 'yesterday') Object.assign(R, { ptype: 'day', day: addDays(td, -1) });
    else if (k === 'thisweek') Object.assign(R, { ptype: 'week', day: td });
    else if (k === 'lastweek') Object.assign(R, { ptype: 'week', day: addDays(td, -7) });
    else if (k === 'thismonth') Object.assign(R, { ptype: 'month', month: td.slice(0, 7) });
    else if (k === 'lastmonth') Object.assign(R, { ptype: 'month', month: addDays(td.slice(0, 8) + '01', -1).slice(0, 7) });
    else if (k === 'thisq') Object.assign(R, { ptype: 'quarter', fy: fyName(a), q });
    else if (k === 'lastq') Object.assign(R, q === 1 ? { ptype: 'quarter', fy: fyName(a - 1), q: 4 } : { ptype: 'quarter', fy: fyName(a), q: q - 1 });
    else if (k === 'thisfy') Object.assign(R, { ptype: 'fy', fy: fyName(a) });
    else if (k === 'lastfy') Object.assign(R, { ptype: 'fy', fy: fyName(a - 1) });
    else if (k === 'l30') Object.assign(R, { ptype: 'custom', from: addDays(td, -29), to: td });
    else if (k === 'l90') Object.assign(R, { ptype: 'custom', from: addDays(td, -89), to: td });
  }
  function step(dir) {
    if (R.ptype === 'fy' || R.ptype === 'quarter') {
      if (R.ptype === 'fy') { R.fy = fyName(+R.fy.slice(0, 4) + dir); return; }
      let q = R.q + dir, a = +R.fy.slice(0, 4); if (q < 1) { q = 4; a--; } if (q > 4) { q = 1; a++; } R.q = q; R.fy = fyName(a);
    } else if (R.ptype === 'month') { let y = +R.month.slice(0, 4), m = +R.month.slice(5) + dir; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } R.month = y + '-' + pad(m); }
    else if (R.ptype === 'week') R.day = addDays(R.day, 7 * dir);
    else if (R.ptype === 'day') R.day = addDays(R.day, dir);
    else { const p = period(); R.from = addDays(p.from, dir * p.days); R.to = addDays(p.to, dir * p.days); }
  }
  function toolbarHTML(ctx, fys) {
    const scopeBar = `<div class="rbar tchips"><b>Leads</b>${SCOPES.map(o => `<button class="tc ${SC.v === o[0] ? 'on' : ''}" data-scope="${o[0]}">${o[1]}</button>`).join('')}</div>`;
    const sel = S.f.Team || new Set(), teams = teamsAll(), oth = otherTeams(), othOn = oth.length && oth.every(t => sel.has(t));
    return scopeBar + `<div class="rbar"><label>Period <select id="rPt">${[['fy', 'Financial year'], ['quarter', 'Quarter'], ['month', 'Month'], ['week', 'Week'], ['day', 'Day'], ['custom', 'Date range']].map(o => `<option value="${o[0]}" ${o[0] === R.ptype ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>${pickerHTML(fys)}
      <button class="g" id="rPrev" title="Previous period">◀</button><button class="g" id="rNext" title="Next period">▶</button>
      <label><select id="rQuick">${QUICK.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select></label>
      <span class="pname"><b>${esc(ctx.per.label)}</b> <span class="note">${ctx.per.days} day${ctx.per.days > 1 ? 's' : ''}${ctx.win.expanded ? ' · trend shows the whole month' : ''}</span></span></div>
    <div class="rbar"><label>Trend by <select id="rGran"><option value="auto">Automatic (${GNAME[ctx.B.gran]})</option>${GRANS.map(g => `<option value="${g}" ${R.gran === g ? 'selected' : ''}>${g === 'year' ? 'Financial year' : g[0].toUpperCase() + g.slice(1)}</option>`).join('')}</select></label>
      <label>Trend lines <select id="rLines"><option value="cat" ${R.lines === 'cat' ? 'selected' : ''}>By category</option><option value="team" ${R.lines === 'team' ? 'selected' : ''}>By team</option></select></label>
      <label>Chart size <select id="rSize">${[['n', 'Normal'], ['l', 'Large'], ['xl', 'Presentation']].map(o => `<option value="${o[0]}" ${R.size === o[0] ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label>
      <span class="grow"></span><button class="g" id="rPdf">Download PDF ▾</button><button class="g" id="rXls">Excel</button></div>
    <div class="rbar tchips"><b>Teams</b><button class="tc ${sel.size ? '' : 'on'}" data-team="">All teams</button>${teams.map(t => `<button class="tc ${sel.has(t) ? 'on' : ''}" data-team="${esc(t)}" style="--tc:${teamColor(t)}">${esc(TEAM_NAME[t] || t)}</button>`).join('')}${oth.length ? `<button class="tc ${othOn ? 'on' : ''}" data-team="__other__" style="--tc:#9aa8ba" title="${esc(oth.join(', '))}">Other / unassigned</button>` : ''}<span class="note">${sel.size ? 'only the highlighted teams are included' : 'all teams included'} · click several to compare them</span></div>`;
  }
  // The quote / order cards: the whole-period figure is split into leads received IN this period and leads received EARLIER (e.g. a May lead quoted in June).
  function kpiSplit(id, ctx) {
    const m = M.find(x => x.id === id); let nw = 0, ca = 0;
    for (const l of ctx.leads) {
      if (!m.inc(l)) continue; const d = m.date(l); if (!d || d < ctx.per.from || d > ctx.per.to) continue;
      const v = m.agg === 'n' ? 1 : m.val(l); if (!isFinite(v)) continue;
      if ((l.Date || '') >= ctx.per.from) nw += v; else ca += v;
    }
    const f = x => (m.money ? '\u20b9' + C.compact(x) : Math.round(x).toLocaleString('en-IN'));
    return `<div class="ksub"><span title="From leads received in this period"><i>This period's leads</i><b>${f(nw)}</b></span><span title="From leads received before this period but quoted / converted in it"><i>Earlier leads</i><b>${f(ca)}</b></span></div>`;
  }
  function kpis(ctx) {
    const a = kpisBase(ctx), ids = { 1: 'quotes', 2: 'sales', 5: 'qvalue', 6: 'rvalue' };
    Object.keys(ids).forEach(i => { a[i] = a[i].slice(0, 3); a[i][3] = kpiSplit(ids[i], ctx); });
    // Lost orders: also the value that was lost (the quotation value, in rupees, of the orders lost in the period)
    let lv = 0, ln = 0, lz = 0;
    for (const l of ctx.leads) { if (!C.isLost(l)) continue; const d = lead(l); if (!d || d < ctx.per.from || d > ctx.per.to) continue; const v = +l['Quote Value INR'] || 0; if (v > 0) { lv += v; ln++; } else lz++; }
    // its own card, last in the second row (next to Quoted and Revenue)
    a.push([lv ? '₹' + C.compact(lv) : '–', 'Order lost value', `<div class="tt">Order lost value</div>${tipRow('Quotation value of lost orders', '₹' + C.inr(Math.round(lv)))}${tipRow('Lost orders with a quote value', ln.toLocaleString('en-IN'))}${lz ? tipRow('Lost orders without a quote value', lz.toLocaleString('en-IN')) : ''}`]);
    return a;
  }
  function kpisBase(ctx) {
    const k = id => { const m = M.find(x => x.id === id), r = compute(m, ctx); return totV(m, r.tot); }, v = { rfq: k('rfq'), q: k('quotes'), s: k('sales'), l: k('lost'), r: k('rej'), qv: k('qvalue'), rv: k('rvalue') };
    return [[v.rfq.toLocaleString('en-IN'), 'RFQs'], [v.q.toLocaleString('en-IN'), 'Quotes sent'], [v.s.toLocaleString('en-IN'), 'Orders won'], [v.l.toLocaleString('en-IN'), 'Lost orders'], [v.r.toLocaleString('en-IN'), 'Rejected leads'], ['₹' + C.compact(v.qv), 'Quoted'], ['₹' + C.compact(v.rv), 'Revenue'], [v.qv ? (x => (x < 1 ? x.toFixed(2) : x.toFixed(1)) + '%')(v.rv / v.qv * 100) : '–', 'Quote → order (by value)', `<div class="tt">Quote → order, by value</div>${tipRow('Orders won', '₹' + C.compact(v.rv))}${tipRow('Quoted', '₹' + C.compact(v.qv))}<div style="margin-top:4px;opacity:.8">By number of orders it is ${v.q ? (v.s / v.q * 100).toFixed(1) + '% (' + v.s + ' of ' + v.q + ')' : '–'}.</div>`],
      [v.q ? (v.s / v.q * 100).toFixed(1) + '%' : '–', 'Quote → order (by number)', `<div class="tt">Quote → order, by number</div>${tipRow('Orders won', v.s.toLocaleString('en-IN'))}${tipRow('Quotes sent', v.q.toLocaleString('en-IN'))}<div style="margin-top:4px;opacity:.8">Orders won divided by quotes sent, both counted in this period.</div>`]];
  }
  function ongoingRows(ctx) {
    let og = ctx.leads.filter(C.isOngoing); if (!R.allOngoing) og = og.filter(l => (l.Date >= ctx.per.from && l.Date <= ctx.per.to) || (C.quoteDate(l) >= ctx.per.from && C.quoteDate(l) <= ctx.per.to));
    return og.sort((a, b) => (+b['Quote Value INR'] || 0) - (+a['Quote Value INR'] || 0));
  }
  const flat = t => String(t || '').replace(/\s+/g, ' ');
  function ongoingHTML(ctx) {
    const og = ongoingRows(ctx), sum = og.reduce((s, l) => s + (+l['Quote Value INR'] || 0), 0);
    return `<div class="rcard"><h3>Ongoing quotations <small>${og.length} open · worth ₹${C.compact(sum)}</small><span class="grow"></span><label style="font-weight:400;font-size:12px"><input type="checkbox" id="ogAll" ${R.allOngoing ? 'checked' : ''}> include earlier periods</label></h3>
      <div class="tscroll"><table class="tbl"><thead><tr><th>Sr No</th><th>Lead No.</th><th>Name of company</th><th>Type of lead (A, B, C, D)</th><th>Location</th><th>Country</th><th>Requirement</th><th>Assigned salesperson</th><th>Team</th><th class="num">Quote value</th></tr></thead><tbody>${og.slice(0, 300).map((l, i) => `<tr style="cursor:pointer" data-open="${l.id}"><td>${i + 1}</td><td>${esc(l['Lead No'])}</td><td>${esc(l['Company Name'])}</td><td>${esc(l['ABC Lead Qualification'])}</td><td>${esc(flat(l.Location).slice(0, 50))}</td><td>${esc(l.Country)}</td><td title="${esc(flat(l.Requirement).slice(0, 400))}">${esc(flat(l.Requirement).slice(0, 70))}</td><td>${esc(l.Salesperson)}</td><td>${esc(l.Team)}</td><td class="num">${l['Quotation Value'] ? esc((l['Currency 1'] || '') + ' ' + C.inr(l['Quotation Value'])) : ''}${+l['Quote Value INR'] && l['Currency 1'] !== 'INR' ? `<div class="note">₹${C.inr(l['Quote Value INR'])}</div>` : ''}</td></tr>`).join('') || '<tr><td colspan="10" class="empty">No ongoing quotations in this selection</td></tr>'}</tbody></table></div>${og.length > 300 ? `<div class="note">Showing the first 300 of ${og.length}, largest first.</div>` : ''}</div>`;
  }
  let CARDS = [];
  window.renderReports = function () {
    const el = $('rep'), fys = fyList(); ensureState(fys); if (!SC.v) SC.v = (typeof META_VIEW !== 'undefined' && META_VIEW) ? 'meta' : 'all';
    const ctx = makeCtx(), tabMs = M.filter(m => m.tab === TABS.indexOf(R.tab)).sort((a, b) => a.n - b.n);
    CARDS = tabMs.map(m => buildCard(m, ctx));
    el.className = 'sz-' + R.size;
    el.innerHTML = `${toolbarHTML(ctx, fys)}<div class="note" style="margin:2px 0 6px">${ctx.leads.length.toLocaleString()} leads in this report${SC.v === 'meta' ? ' (Meta Ads leads only)' : SC.v === 'nometa' ? ' (without Meta leads)' : ''} match the filters at the top (entity, team, salesperson, source …). Hover over any chart for exact values.</div>
      <div class="kpis">${kpis(ctx).map(k => `<div class="kpi"${k[2] ? tip(k[2]) : ''}><b>${k[0]}</b><span>${k[1]}</span>${k[3] || ''}</div>`).join('')}</div>
      <div class="rtabs">${TABS.map(t => `<button data-rt="${esc(t)}" class="${t === R.tab ? 'on' : ''}">${esc(t)}</button>`).join('')}</div><div id="rcards">${CARDS.map(c => cardHTML(c, ctx)).join('')}${R.tab === 'Quotation and Revenue' ? ongoingHTML(ctx) : ''}</div>`;
    wireToolbar(el, ctx, fys);
    fillGeo(el, CARDS, ctx);
  };
  function wireToolbar(el, ctx, fys) {
    const rr = () => renderReports(), on = (id, f) => { const x = $(id); if (x) x.onchange = f; };
    on('rPt', e => { R.ptype = e.target.value; rr(); }); on('rFy', e => { R.fy = e.target.value; rr(); }); on('rQ', e => { R.q = +e.target.value; rr(); });
    on('rMonth', e => { if (e.target.value) R.month = e.target.value; rr(); }); on('rDay', e => { if (e.target.value) R.day = e.target.value; rr(); });
    on('rFrom', e => { if (e.target.value) R.from = e.target.value; rr(); }); on('rTo', e => { if (e.target.value) R.to = e.target.value; rr(); });
    on('rQuick', e => { if (e.target.value) { quick(e.target.value); rr(); } }); on('rGran', e => { R.gran = e.target.value; rr(); }); on('rLines', e => { R.lines = e.target.value; rr(); });
    on('rSize', e => { R.size = e.target.value; ls.set('crm_rsize', R.size); rr(); });
    $('rPrev').onclick = () => { step(-1); rr(); }; $('rNext').onclick = () => { step(1); rr(); };
    el.querySelectorAll('[data-scope]').forEach(b => (b.onclick = () => { SC.v = b.dataset.scope; rr(); }));
    el.querySelectorAll('[data-rt]').forEach(b => (b.onclick = () => { R.tab = b.dataset.rt; rr(); }));
    el.querySelectorAll('.tc:not([data-scope])').forEach(b => (b.onclick = () => { const t = b.dataset.team; if (!t) delete S.f.Team; else { if (!S.f.Team) S.f.Team = new Set(); if (t === '__other__') { const o = otherTeams(), all = o.every(x => S.f.Team.has(x)); o.forEach(x => (all ? S.f.Team.delete(x) : S.f.Team.add(x))); } else S.f.Team.has(t) ? S.f.Team.delete(t) : S.f.Team.add(t); if (!S.f.Team.size) delete S.f.Team; } filtersChanged(); }));
    if ($('ogAll')) $('ogAll').onchange = e => { R.allOngoing = e.target.checked; rr(); };
    el.querySelectorAll('tr[data-open]').forEach(tr => (tr.onclick = () => openForm(tr.dataset.open)));
    el.querySelectorAll('[data-present]').forEach(b => (b.onclick = () => present(b.dataset.present)));
    $('rXls').onclick = () => exportReport(ctx);
    $('rPdf').onclick = e => popover(e.currentTarget, p => {
      p.style.minWidth = '260px'; p.innerHTML = `<div class="pf" style="flex-direction:column;align-items:stretch"><button id="pdfOne">This section: ${esc(R.tab)}</button><button class="g" id="pdfAll">All 5 sections (one PDF)</button></div>`;
      p.querySelector('#pdfOne').onclick = () => { closePop(); exportPDF([R.tab]); }; p.querySelector('#pdfAll').onclick = () => { closePop(); exportPDF(TABS); };
    });
  }
  // ------------------------------------------------------------------ full-screen "present" view
  function present(id) {
    const ctx = makeCtx(), m = M.find(x => x.id === id), c = buildCard(m, ctx);
    let d = $('presDlg'); if (!d) { d = document.createElement('dialog'); d.id = 'presDlg'; document.body.appendChild(d); }
    d.innerHTML = `<div class="pbar"><b>${m.n}. ${esc(m.title)}</b><span class="note">${esc(ctx.per.label)} · ${esc(teamsText())}</span><span class="grow"></span><button class="g" id="presX">Close (Esc)</button></div><div class="pbody sz-xl">${cardInner(c, ctx)}</div>`;
    d.querySelector('#presX').onclick = () => d.close(); d.showModal(); fillGeo(d, [c], ctx);
  }

  // ------------------------------------------------------------------ Excel download
  window.loadXLSX = () => (window.XLSX ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => no(new Error('Could not load the Excel library from the CRM server')); document.head.appendChild(s); }));
  async function exportReport(ctx) {
    try { await loadXLSX(); } catch (e) { return toast(e.message, 'bad'); }
    const wb = XLSX.utils.book_new(), B = ctx.B, head = ['', ...B.map(b => b.lab), 'Total / Avg'];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Marketing CRM report'], ['Period', ctx.per.label], ['Trend grouped by', GNAME[B.gran]], ['Teams', teamsText()], ['Leads in selection', ctx.leads.length], ['Filters', $('chips').innerText.replace(/\s*✕\s*/g, '; ')], ['Generated', new Date().toLocaleString()], [], ['Each sheet is one metric: rows are categories, columns are periods. “Total / Avg” covers the selected period.']]), 'About');
    M.slice().sort((a, b) => a.n - b.n).forEach(m => {
      const res = compute(m, ctx), rows = [[m.title + ' - ' + ctx.per.label], [m.dimName, ...head.slice(1)]], r2 = v => (v == null ? '' : Math.round(v * 100) / 100);
      [...res.dims.entries()].map(([k, o]) => [res.label(k), o]).sort((a, b) => totV(m, b[1]) - totV(m, a[1])).forEach(([lab, o]) => rows.push([lab, ...B.map((_, i) => r2(cellV(m, o, i))), r2(totV(m, o))]));
      rows.push(['All', ...B.map((_, i) => r2(cellV(m, res.tot, i))), r2(totV(m, res.tot))]);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), (String(m.n).padStart(2, '0') + ' ' + m.title.replace(/[\\/?*[\]:]/g, '')).slice(0, 31));
    });
    XLSX.writeFile(wb, 'CRM-report-' + ctx.per.from + '_to_' + ctx.per.to + '.xlsx'); toast('Report downloaded');
  }

  // ------------------------------------------------------------------ PDF download (built in the browser, vector charts + statistics tables)
  async function exportPDF(tabs) {
    if (!window.CRMPDF) return toast('The PDF module did not load - refresh the page', 'bad');
    toast('Building the PDF…'); await new Promise(r => setTimeout(r, 30));
    try {
      const ctx = makeCtx(), geo = await loadGeo().catch(() => null), now = new Date();
      const doc = {
        title: tabs.length === 1 ? tabs[0] : 'Marketing statistics - all sections', period: ctx.per.label, trendBy: GNAME[ctx.B.gran], teams: teamsText(),
        filters: [...document.querySelectorAll('#chips .chip')].map(c => c.innerText.replace(/\s*✕\s*/g, '')).filter(t => !/^Financial year/.test(t)).join(' · '),
        entity: S.f.entity && S.f.entity.size ? [...S.f.entity][0] : 'Tritorc and Ozat', kpis: kpis(ctx), generated: now.toLocaleString(), user: S.user.name, leadCount: ctx.leads.filter(l => l.Date >= ctx.per.from && l.Date <= ctx.per.to).length, sections: [],
      };
      for (const t of tabs) {
        const ms = M.filter(m => m.tab === TABS.indexOf(t)).sort((a, b) => a.n - b.n), sec = { name: t, metrics: [] };
        for (const m of ms) {
          const c = buildCard(m, ctx), B = ctx.B, nb = B.length, wide = trendChart(c.res, ctx, { W: 1000, H: 300 });
          const geoR = m.geo && geo ? geoChart(items(c.res, 0), geo, m) : null;
          const cat = items(c.res, 25), tot = cat.reduce((s, x) => s + x.v, 0);
          let cum = 0;
          sec.metrics.push({
            empty: !c.it.length, n: m.n, title: m.title, basis: c.sub.join(' · '), unit: m.unit, total: fmtV(m, c.total), avgLine: fmtV(m, wide.avg), goal: wide.goal ? fmtV(m, wide.goal) : '',
            pie: c.pie ? { svg: c.pie.svg, legend: c.pie.legend } : null, pareto: c.pareto || null, bars: c.bars || null, geo: geoR ? geoR.svg : null,
            india: c.india ? { pie: c.india.pie ? { svg: c.india.pie.svg, legend: c.india.pie.legend } : null, pareto: c.india.pareto } : null, rej: c.rej ? `Junk (marketing lead not good): ${c.rej.j}   Unqualified (good lead, we cannot serve it): ${c.rej.u}${c.rej.o ? '   Other/older wording: ' + c.rej.o : ''}` : '',
            trend: { svg: wide.svg, legend: wide.legend, title: 'Trend by ' + GNAME[ctx.B.gran] },
            catHead: [m.dimName, m.agg === 'avg' ? 'Average (days)' : m.agg === 'sum' ? 'Amount' : 'Count', m.agg === 'avg' ? 'Leads counted' : 'Share', ...(m.agg === 'avg' ? [] : ['Cumulative'])],
            catRows: cat.map(x => { cum += x.v; return m.agg === 'avg' ? [x.label, fmtFull(m, x.v), String(x.n)] : [x.label, m.money ? fmtV(m, x.v) : String(Math.round(x.v)), (x.v / tot * 100).toFixed(1) + '%', (cum / tot * 100).toFixed(1) + '%']; }),
            bucketHead: ['', ...B.map(b => b.lab), 'Total'], bucketRows: [...[...c.res.dims.entries()].map(([k, o]) => [c.res.label(k), o]).sort((a, b) => totV(m, b[1]) - totV(m, a[1])).slice(0, 8).map(([lab, o]) => [lab, ...B.map((_, i) => fmtV(m, cellV(m, o, i))), fmtV(m, totV(m, o))]), ['All', ...B.map((_, i) => fmtV(m, cellV(m, c.res.tot, i))), fmtV(m, totV(m, c.res.tot))]],
            indiaTables: c.india ? { states: c.india.stateItems.map(x => [x.label, String(Math.round(x.v))]), regions: c.india.regionItems.map(x => [x.label, String(Math.round(x.v))]) } : null,
          });
        }
        if (t === 'Quotation and Revenue') sec.ongoing = ongoingRows(ctx).slice(0, 150).map((l, i) => [String(i + 1), l['Lead No'], l['Company Name'], l['ABC Lead Qualification'] || '', l.Country || '', l.Salesperson || '', l.Team || '', flat(l.Requirement).slice(0, 60), l['Quotation Value'] ? (l['Currency 1'] || '') + ' ' + C.inr(l['Quotation Value']) : '']);
        if (sec.ongoing) sec.ongoingTotal = ongoingRows(ctx).length;
        doc.sections.push(sec);
      }
      const blob = CRMPDF.build(doc), a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = 'CRM-' + (tabs.length === 1 ? tabs[0].replace(/\s+/g, '-') : 'all-sections') + '-' + ctx.per.from + '_to_' + ctx.per.to + '.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000);
      toast('PDF downloaded');
    } catch (e) { console.error(e); toast('Could not build the PDF: ' + e.message, 'bad'); }
  }
  window.__reports = { M, compute, items, R, totV, makeCtx, buildCard, period, exportPDF };
})();
