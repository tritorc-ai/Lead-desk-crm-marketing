/* Leaderboard: one card per salesperson with their whole work summary (leads, quotes, orders won, open, lost, rejected, pending).
   It counts the leads that match the filters on the page (financial year, country, ...). Designation and photo come from Admin > Salesperson records. */
(function () {
  const LB = { sort: 'won', q: '', empty: false };
  const key = n => String(n == null ? '' : n).toLowerCase().replace(/\s+/g, ' ').trim();
  const num = n => Number(n || 0).toLocaleString('en-IN');
  const rs = v => (+v ? '₹' + C.compact(v) : '₹0');
  const SORTS = { won: ['Orders won', s => s.won], rev: ['Revenue won', s => s.rev], quoted: ['Quoted value', s => s.quotedVal], rate: ['Win rate', s => s.rate], leads: ['Leads', s => s.leads] };
  const SEG = [['won', 'Won', '#22a06b'], ['open', 'Open quotes', '#4c7bf4'], ['inProg', 'In progress', '#aab4c4'], ['pendingFb', 'Feedback pending', '#f0b429'], ['rejected', 'Rejected', '#f08a3c'], ['lost', 'Lost', '#e0516b']];
  const nice = s => { const n = String(s || '').trim(); return n && n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s.-])([a-z])/g, (m, p, c) => p + c.toUpperCase()) : n; };
  const inits = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  // small line icons for the tiles, the footer and the podium steps
  const ic = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const ICO = {
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    quote: '<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0z"/>',
    doc: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
    alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
    xcircle: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    trend: '<path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    userplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>'
  };
  const TILE_IC = { 't-lead': 'users', 't-quote': 'quote', 't-won': 'trophy', 't-open': 'doc', 't-lost': 'alert', 't-rej': 'xcircle', 't-pend': 'chat', 't-prog': 'clock', 't-rate': 'trend' };
  const tint = k => { let h = 0; for (const c of k) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 70% 90%)`; }; // a steady pastel per person for the initials

  // The name on a lead and the name in Admin > Salesperson records are often spelled a little differently ("Sairaj" / "SAIRAJ PATNE", "Madhav" / "Madhaw").
  // A lead name is matched to a record when every word of one name is in the other (allowing one wrong letter); it is used only when exactly one record fits.
  const words = n => key(n).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean);
  const near = (a, b) => { // the same word, or one letter different / missing (words of 4+ letters)
    if (a === b) return true; if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return a.length === b.length ? a.slice(i + 1) === b.slice(i + 1) : a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
  };
  const hasWord = (w, list) => list.some(u => near(w, u));
  function findRec(k, recs) {
    if (recs.has(k)) return { r: recs.get(k), exact: true };
    const lw = words(k); if (!lw.length) return null; const hits = [];
    recs.forEach(r => { const rw = words(r.name); if (rw.length && (lw.every(w => hasWord(w, rw)) || rw.every(w => hasWord(w, lw)))) hits.push({ r, rw }); });
    return hits.length === 1 ? { r: hits[0].r, exact: false, more: hits[0].rw.length > lw.length } : null;
  }

  function compute(rows) {
    const M = new Map(), td = today();
    const get = raw => { const k = key(raw) || '(none)'; let s = M.get(k); if (!s) M.set(k, s = { k, raw: String(raw || '').trim(), name: String(raw || '').trim() || 'Not assigned', leads: 0, quoted: 0, quotedVal: 0, won: 0, rev: 0, open: 0, openVal: 0, lost: 0, rejected: 0, pendingFb: 0, inProg: 0, lqSum: 0, lqN: 0, overdue: 0 }); return s; };
    rows.forEach(l => {
      const s = get(l.Salesperson), qv = +l['Quote Value INR'] || 0; s.leads++;
      if (C.isQuote(l)) { s.quoted++; s.quotedVal += qv; const t = l['Time to Send Quotation']; if (t !== '' && t != null && !isNaN(t)) { s.lqSum += +t; s.lqN++; } }
      const sale = C.isSale(l), lost = C.isLost(l), rej = C.isRej(l);
      if (sale) { s.won++; s.rev += +l['Revenue INR'] || qv; } else if (lost) s.lost++; else if (rej) s.rejected++;
      else if (C.isOngoing(l)) { s.open++; s.openVal += qv; } else if (!l.Disposition || l.Disposition === 'Feedback Pending') s.pendingFb++; else s.inProg++;
      if (l['Next Follow-up'] && l['Next Follow-up'] < td && !sale && !lost && !rej) s.overdue++;
    });
    // the people in Admin > Salesperson records (designation, photo, team); optionally also the ones with no leads in this view
    const recs = new Map(); ((S.M && S.M.salespersons) || []).forEach(r => { if (key(r.name)) recs.set(key(r.name), r); });
    if (LB.empty) recs.forEach((r, k) => { if (!M.has(k)) { const s = get(r.name); s.leads = 0; } });
    M.forEach(s => { const m = findRec(s.k, recs), r = m ? m.r : null; s.rec = r || null; s.rate = s.won + s.lost ? Math.round((s.won / (s.won + s.lost)) * 100) : 0; s.avgQ = s.lqN ? s.lqSum / s.lqN : null; if (r && (m.exact || m.more)) s.name = nice(r.name) || s.name; else s.name = nice(s.name); });
    return [...M.values()];
  }

  function cardHTML(s, rank) {
    const r = s.rec, pic = r && r.photo ? `<img src="${esc(r.photo)}" alt="">` : `<span style="background:${tint(s.k)}">${esc(inits(s.name))}</span>`;
    const sub = (r && r.desig) || 'Salesperson', team = r && [r.g, r.regions].filter(Boolean).join(' · ');
    const tile = (cls, lab, val, sub2) => `<div class="lbt ${cls}"><i class="ti">${ic(ICO[TILE_IC[cls]])}</i><div class="tt"><b>${val}</b><span>${lab}</span>${sub2 ? `<em>${sub2}</em>` : ''}</div></div>`;
    const total = s.leads || 1, seg = SEG.map(([k, lab, col]) => (s[k] ? `<i style="width:${(s[k] / total) * 100}%;background:${col}" title="${lab}: ${num(s[k])}"></i>` : '')).join('');
    return `<article class="lbc${rank <= 3 ? ' top' + rank : ''}" data-name="${esc(s.raw)}">
      <div class="lbh"><div class="lbav">${pic}<b class="lbrk">#${rank}</b></div>
        <div class="lbwho"><h3 title="${esc(s.name)}">${esc(s.name)}</h3><div class="lbd">${esc(sub)}</div>${team ? `<div class="lbtm" title="${esc(team)}">${esc(team)}</div>` : ''}</div></div>
      <div class="lbbar" aria-label="How this person's leads are split">${seg || '<i style="width:100%;background:#e5e8ee"></i>'}</div>
      <div class="lbg">${tile('t-lead', 'Leads', num(s.leads))}${tile('t-quote', 'Quoted', num(s.quoted), rs(s.quotedVal))}${tile('t-won', 'Orders won', num(s.won), rs(s.rev))}
        ${tile('t-open', 'Open quotes', num(s.open), rs(s.openVal))}${tile('t-lost', 'Lost', num(s.lost))}${tile('t-rej', 'Rejected', num(s.rejected))}
        ${tile('t-pend', 'Feedback pending', num(s.pendingFb))}${tile('t-prog', 'In progress', num(s.inProg))}${tile('t-rate', 'Win rate', s.rate + '%', 'won ÷ (won + lost)')}</div>
      <div class="lbf"><span class="lbq" title="Average days from the lead arriving to the quotation going out">${ic(ICO.cal)}${s.avgQ == null ? 'No quotes yet' : 'Quotes in ' + s.avgQ.toFixed(1) + ' days'}</span><span class="lbo ${s.overdue ? 'lbod' : ''}">${ic(ICO.userplus)}${s.overdue ? num(s.overdue) + ' follow-up' + (s.overdue === 1 ? '' : 's') + ' overdue' : 'No overdue follow-ups'}</span><button type="button" class="g" data-view="${esc(s.raw)}"${s.raw ? '' : ' hidden'}>View leads ${ic(ICO.arrow)}</button></div>
    </article>`;
  }

  const BYK = new Map(); // person -> { s, rank } for the cards that open from the podium and the list
  const picOf = s => { const r = s.rec; return r && r.photo ? `<img src="${esc(r.photo)}" alt="">` : `<span style="background:${tint(s.k)}">${esc(inits(s.name))}</span>`; };
  const subOf = s => (s.rec && s.rec.desig) || 'Salesperson';
  // one row of the list below the podium; it opens the full card when clicked
  function rowHTML(s, rank) {
    const c = (v, lab) => `<span class="lbcol"><b>${v}</b><i>${lab}</i></span>`;
    return `<div class="lbrow" data-open="${esc(s.k)}" role="button" tabindex="0" title="Open ${esc(s.name)}'s card"><span class="lbn">${rank}</span><span class="lbav sm">${picOf(s)}</span>
      <span class="lbwho"><h3 title="${esc(s.name)}">${esc(s.name)}</h3><div class="lbd">${esc(subOf(s))}</div></span>${c(num(s.leads), 'Leads')}${c(num(s.quoted), 'Quoted')}${c(num(s.won), 'Won')}${c(rs(s.rev), 'Revenue')}${c(s.rate + '%', 'Win rate')}<span class="lbgo" aria-hidden="true">&rsaquo;</span></div>`;
  }
  function viewLeads(name) { S.f.Salesperson = new Set([name]); saveState(); refreshFilterUI(); try { history.replaceState({ lbTab: 'lb' }, ''); history.pushState({ lbTab: 'grid' }, ''); } catch (er) { /* history is optional */ } showTab('grid'); }
  function openCard(k) {
    const e = BYK.get(k); if (!e) return;
    let d = $('lbDlg');
    if (!d) { d = document.createElement('dialog'); d.id = 'lbDlg'; d.className = 'lbdlg'; document.body.appendChild(d);
      d.addEventListener('click', ev => { const b = ev.target.closest('button[data-view]'); if (b) { d.close(); viewLeads(b.dataset.view); return; } if (ev.target === d || ev.target.closest('[data-x]')) d.close(); }); }
    d.innerHTML = '<button type="button" class="lbx" data-x aria-label="Close">&times;</button>' + cardHTML(e.s, e.rank); d.showModal();
  }

  // the country and financial-year chips live under the Leads page; on this tab they are shown in a row of their own above the cards
  function placeChips(t) {
    const c = $('dkCountries'), f = $('dkFY'); if (!c || !f) return;
    let h = $('lbChips');
    if (t === 'lb') { if (!h) { h = document.createElement('div'); h.id = 'lbChips'; const lb = $('lb'); lb.parentNode.insertBefore(h, lb); } h.append(c, f); h.hidden = false; }
    else { const d = $('desk'), k = $('dkKpis'); if (d && k && c.parentNode !== d) { d.insertBefore(c, k); d.insertBefore(f, k); } if (h) h.hidden = true; }
  }
  const baseTab = window.deskTab; if (baseTab) window.deskTab = function (t) { const r = baseTab.apply(this, arguments); placeChips(t); return r; };

  window.renderLeaderboard = function () {
    const box = $('lb'); if (!box) return;
    try { deskInit(); placeChips('lb'); deskCountries(); deskFY(); heroText(); } catch (e) { /* the chips just stay as they were */ }
    const rows = view(), all = compute(rows), q = key(LB.q);
    let list = all.filter(s => !q || key(s.name + ' ' + ((s.rec && s.rec.desig) || '') + ' ' + ((s.rec && s.rec.g) || '')).includes(q));
    const f = SORTS[LB.sort][1]; list.sort((a, b) => f(b) - f(a) || b.won - a.won || b.rev - a.rev || b.leads - a.leads || (a.name < b.name ? -1 : 1));
    const tot = all.reduce((t, s) => { ['leads', 'quoted', 'quotedVal', 'won', 'rev', 'open', 'openVal', 'lost', 'rejected', 'pendingFb'].forEach(k => (t[k] += s[k])); return t; }, { leads: 0, quoted: 0, quotedVal: 0, won: 0, rev: 0, open: 0, openVal: 0, lost: 0, rejected: 0, pendingFb: 0 });
    const filt = [...(S.f.FY || [])].concat([...(S.f.Country || [])]).join(', ');
    box.innerHTML = `<div class="lbctl"><div class="sg" id="lbSort" role="group" aria-label="Rank by"><span class="mut" style="padding:0 8px;align-self:center">Rank by</span>${Object.keys(SORTS).map(k => `<button data-s="${k}" class="${LB.sort === k ? 'on' : ''}">${SORTS[k][0]}</button>`).join('')}</div>
        <label class="srch"><span aria-hidden="true">⌕</span><input type="search" id="lbQ" placeholder="Find a salesperson" value="${esc(LB.q)}" aria-label="Find a salesperson"></label>
        <label class="mut" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="lbEmpty"${LB.empty ? ' checked' : ''}> Include people with no leads in this view</label>
        <span class="lbleg">${SEG.map(([k, lab, col]) => `<span><i style="background:${col}"></i>${lab}</span>`).join('')}</span></div>
      ${list.length ? `<div class="lbpod">${[1, 0, 2].filter(i => list[i]).map(i => `<div class="lbstep s${i + 1}">${cardHTML(list[i], i + 1)}<div class="lbplat" aria-hidden="true">${ic(ICO.trend)}<b>${i + 1}</b></div></div>`).join('')}</div>` : '<div class="dk-empty">No salespeople match. Try another filter or clear the search box.</div>'}
      ${list.length > 3 ? `<div class="lblist">${list.slice(3).map((s, i) => rowHTML(s, i + 4)).join('')}</div>` : ''}`;
    BYK.clear(); list.forEach((s, i) => BYK.set(s.k, { s, rank: i + 1 }));
    $('lbSort').onclick = e => { const b = e.target.closest('button[data-s]'); if (b) { LB.sort = b.dataset.s; renderLeaderboard(); } };
    $('lbQ').oninput = e => { LB.q = e.target.value; const pos = e.target.selectionStart; renderLeaderboard(); const n = $('lbQ'); n.focus(); n.setSelectionRange(pos, pos); };
    $('lbEmpty').onchange = e => { LB.empty = e.target.checked; renderLeaderboard(); };
    // clicking a podium card or a row opens that person's full card; its "View leads" button lists their leads (Back returns here)
    box.onclick = e => { const v = e.target.closest('button[data-view]'); if (v) { viewLeads(v.dataset.view); return; } const o = e.target.closest('[data-open]'); if (o) openCard(o.dataset.open); };
    box.onkeydown = e => { if (e.key !== 'Enter' && e.key !== ' ') return; const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); openCard(o.dataset.open); } };
  };
  window.addEventListener('popstate', e => { const s = e.state && e.state.lbTab; if (!s || S.tab === s) return; if (s === 'lb' && S.f.Salesperson) { delete S.f.Salesperson; saveState(); refreshFilterUI(); } /* back on the Leaderboard everybody shows again */ showTab(s); });
})();
