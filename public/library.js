/* Library: who sells what and where (products and services by team, country and industry). Everyone signed in can read it; only an admin can change it.
   Data comes from /api/library (first filled from the "Who sells What & Where" Excel and the ERP product / service list). */
(function () {
  'use strict';
  const L = { lib: null, base: '', kind: 'p', view: 'item', q: '', cat: '', teams: new Set(), inds: new Set(), cset: new Set(), msOpen: '', mtab: 'items', mpage: false, iq: '', mind: '', mq: '', shut: new Set(), ask: { open: false, msgs: [] }, team: '', country: '', ind: '', manage: false, saving: false };
  const isAdmin = () => !!(S.user && S.user.role === 'admin');
  const K = () => (L.kind === 'p' ? { cols: L.lib.pcols, apps: L.lib.papps, items: L.lib.products } : { cols: L.lib.scols, apps: L.lib.sapps, items: L.lib.services });
  const uniq = a => [...new Set(a)];
  const teamsOf = () => uniq(K().cols.map(c => c.team));
  const indsOf = () => uniq(K().apps.map(a => a.industry));
  const colsOfTeam = t => K().cols.filter(c => c.team === t);
  const lc = s => String(s || '').toLowerCase();
  const kw = kind => (kind === 'p' ? 'product' : 'service');

  async function load() { L.lib = await api('/api/library'); L.base = L.lib.updated || ''; }
  async function persist(note) {
    try { const r = await api('/api/library', 'PUT', { library: L.lib, base: L.base, note }); L.lib = r; L.base = r.updated; toast('Library saved'); return true; }
    catch (e) { toast(e.message, 'bad'); try { await load(); } catch (e2) { /* keep what we have */ } draw(); return false; }
  }

  window.renderLibrary = async function () {
    const box = $('lib');
    if (!L.lib) { box.innerHTML = '<div class="panel"><p class="mut">Loading the Library…</p></div>'; try { await load(); } catch (e) { box.innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; return; } }
    draw();
  };

  // ---------------------------------------------------------------- what sells where
  const soldCols = it => { const s = new Set(it.c); return K().cols.filter(c => s.has(c.id)); };
  let _ids = null; const indIds = () => _ids || (_ids = new Set(K().apps.filter(a => L.inds.has(a.industry)).map(a => a.id)));
  let _am = null; const appText = () => _am || (_am = new Map(K().apps.map(a => [a.id, lc(a.industry + ' ' + a.name)])));
  const _hay = new WeakMap(); // search text per product, rebuilt only when that product changes
  const matches = it => {
    if (L.cat && it.cat !== L.cat) return false;
    if (L.teams.size && !K().cols.some(c => L.teams.has(c.team) && it.c.includes(c.id))) return false;
    if (L.cset.size && !it.c.some(c => L.cset.has(c))) return false;
    if (L.inds.size) { const ids = indIds(); if (!it.a.some(a => ids.has(a))) return false; }
    const toks = lc(L.q).split(/\s+/).filter(Boolean); if (!toks.length) return true;
    const sig = it.name + '|' + it.cat + '|' + (it.sku || '') + '|' + (it.hsn || '') + '|' + it.c.join(',') + '|' + it.a.join(','); let h = _hay.get(it);
    if (!h || h.sig !== sig) { const am = appText(); h = { sig, hay: lc(it.cat + ' ' + it.name + ' ' + (it.sku || '') + ' ' + (it.hsn || '')) + ' ' + soldCols(it).map(c => lc(c.name + ' ' + c.team)).join(' ') + ' ' + it.a.map(id => am.get(id) || '').join(' ') }; _hay.set(it, h); }
    return toks.every(t => h.hay.includes(t));
  };
  const chip = (t, cls) => `<span class="lb-chip ${cls || ''}">${esc(t)}</span>`;
  function teamChips(it) {
    const s = new Set(it.c), out = [];
    teamsOf().forEach(t => { const cs = colsOfTeam(t), n = cs.filter(c => s.has(c.id)).length; if (n) out.push(`<button type="button" class="lb-chip tm ${n === cs.length ? 'full' : ''}" data-tp="${esc(it.id)}" data-tt="${esc(t)}" title="Click to see the countries">${esc(t.replace(/ Team$/, ''))} ${n}/${cs.length}</button>`); });
    return out.join('') || '<span class="mut">Not sold anywhere yet</span>';
  }
  function groupByCat(items) { const m = new Map(); items.forEach(i => { if (!m.has(i.cat)) m.set(i.cat, []); m.get(i.cat).push(i); }); return m; }
  let _amap = null; const appMap = () => _amap || (_amap = new Map(K().apps.map(a => [a.id, a])));
  const isGen = n => /^across all industries$/i.test(String(n || '').trim());
  const allInds = it => uniq(it.a.map(id => (appMap().get(id) || {}).industry).filter(Boolean));
  const indNames = it => allInds(it).filter(n => !isGen(n)); // real industries only: 'Across All Industries' is general use, not an industry
  const genTag = it => allInds(it).some(isGen) ? '<div class="ind-gen">+ general use in every industry</div>' : '';
  function indCells(it, excl) {
    const all = indNames(it), ind = excl ? all.filter(x => x !== excl) : all;
    return `<td class="num">${ind.length || '<span class="mut">–</span>'}</td><td class="cv-ind">${ind.length ? ind.map((x, n) => `<div class="ind-i${n > 2 ? ' x' : ''}">${esc(x)}</div>`).join('') + (ind.length > 3 ? `<a href="#" class="ind-more"><span class="m1">+${ind.length - 3} more ▾</span><span class="m2">Show less ▴</span></a>` : '') : '<span class="mut">–</span>'}${genTag(it)}</td>`;
  }
  function itemTable(items, only, excl) { // only = set of column ids to show instead of team chips
    if (!items.length) return '<div class="dk-empty">Nothing matches.</div>';
    const showInd = K().items.some(i => i.a.length);
    let h = '<div class="tscroll" style="max-height:none"><table class="tbl lbtbl"><thead><tr><th>' + (L.kind === 'p' ? 'Product' : 'Service') + '</th><th>Code</th><th>' + (only ? 'Where (countries)' : 'Teams selling it (countries sold / countries in the team)') + '</th>' + (showInd ? '<th class="num">' + (excl ? 'No. of other industries' : 'No. of industries') + '</th><th>' + (excl ? 'Also sold in (other industries)' : 'Industries') + '</th>' : '') + '</tr></thead><tbody>';
    for (const [cat, list] of groupByCat(items)) {
      h += `<tr class="lbcat"><td colspan="6">${esc(cat || 'Other')} <span class="mut">${list.length}</span></td></tr>`;
      list.forEach(it => { h += `<tr data-id="${esc(it.id)}"><td><a href="#" class="nm" data-open>${esc(it.name)}</a></td><td>${esc(it.sku || '')}</td><td>${only ? soldCols(it).filter(c => only.has(c.id)).map(c => chip(c.name)).join('') : teamChips(it)}</td>${showInd ? indCells(it, excl) : ''}</tr>`; });
    }
    return h + '</tbody></table></div>';
  }

  const TC = ['#2563eb', '#16a34a', '#7c3aed', '#ea580c', '#0891b2', '#db2777', '#ca8a04', '#475569'];
  function viewItem() {
    const items = K().items.filter(matches), allTeams = teamsOf(), teams = allTeams.filter(t => (!L.teams.size || L.teams.has(t)) && (!L.cset.size || colsOfTeam(t).some(c => L.cset.has(c.id)))), cols = K().cols;
    if (!items.length) return '<div class="dk-empty">Nothing matches.</div>';
    const dot = t => `<span class="cv-dot" style="background:${TC[allTeams.indexOf(t) % TC.length]}"></span>${esc(t.replace(/ Team$/, ''))}`;
    const showInd = items.some(i => i.a.length), indOf = it => uniq(it.a.map(id => (K().apps.find(a => a.id === id) || {}).industry).filter(Boolean));
    const indReal = it => indOf(it).filter(n => !isGen(n));
    let h = '';
    for (const [cat, list] of groupByCat(items)) {
      const none = list.every(it => !it.c.length), open = !L.shut.has(cat);
      h += `<div class="cv-cat"><div class="cv-ch ${none ? 'none' : ''}" data-cat="${esc(cat)}">${none ? '<span class="cv-ic">⊘</span>' : ''}<b>${esc(cat || 'Other')}</b> <span class="mut">(${list.length} ${kw(L.kind)}${list.length === 1 ? '' : 's'})</span><span class="cv-car">${open ? '▴' : '▾'}</span></div>`;
      if (open) {
        h += `<div class="tscroll" style="max-height:none"><table class="cv-t"><thead><tr><th>${L.kind === 'p' ? 'Product' : 'Service'}</th><th>Code</th>${teams.map(t => `<th>${dot(t)}</th>`).join('')}<th>Total coverage</th>${showInd ? '<th>Industries</th>' : ''}</tr></thead><tbody>`;
        list.forEach(it => {
          const s = new Set(it.c), hit = teams.filter(t => colsOfTeam(t).some(c => s.has(c.id))).length;
          h += `<tr data-id="${esc(it.id)}"><td><a href="#" class="nm" data-open>${esc(it.name)}</a></td><td>${esc(it.sku || '–')}</td>`;
          teams.forEach(t => {
            const i = allTeams.indexOf(t), cs = colsOfTeam(t), n = cs.filter(c => s.has(c.id)).length, pc = cs.length ? Math.round(n * 100 / cs.length) : 0;
            const tip = JSON.stringify({ k: 'team', t: t.replace(/ Team$/, ''), col: TC[i % TC.length], n, len: cs.length, pc, sold: cs.filter(c => s.has(c.id)).map(c => c.name), not: cs.filter(c => !s.has(c.id)).map(c => c.name) });
            h += it.c.length ? `<td class="cv-hv" data-lbtip="${esc(tip)}" data-tp="${esc(it.id)}" data-tt="${esc(t)}"><div class="cv-cell"><div class="cv-n">${n} / ${cs.length}</div><div class="cv-bar"><i style="width:${pc}%;background:${TC[i % TC.length]}"></i></div><div class="cv-p">${pc}%</div></div></td>` : '<td class="cv-ns">⊘ Not Sold</td>';
          });
          h += `<td class="cv-hv" data-lbtip="${esc(JSON.stringify({ k: 'cov', hit, total: teams.length, by: teams.filter(t => colsOfTeam(t).some(c => s.has(c.id))).map(t => t.replace(/ Team$/, '')), no: teams.filter(t => !colsOfTeam(t).some(c => s.has(c.id))).map(t => t.replace(/ Team$/, '')) }))}"><span class="cv-pill ${hit ? '' : 'zero'}">${hit} / ${teams.length} teams</span></td>`;
          if (showInd) { let ind = indReal(it); if (L.inds.size) ind = ind.filter(x => L.inds.has(x)); h += `<td class="cv-ind">${ind.length ? ind.map((x, n) => `<div class="ind-i${n > 2 ? ' x' : ''}">${esc(x)}</div>`).join('') + (ind.length > 3 ? `<a href="#" class="ind-more"><span class="m1">+${ind.length - 3} more ▾</span><span class="m2">Show less ▴</span></a>` : '') : '<span class="mut">–</span>'}${indOf(it).some(isGen) ? '<div class="ind-gen">+ general use in every industry</div>' : ''}</td>`; }
          h += '</tr>';
        });
        h += '</tbody></table></div>';
      }
      h += '</div>';
    }
    const notSold = items.filter(it => !it.c.length).length;
    return h + `<div class="cv-foot">ⓘ Showing <b>${items.length}</b> ${kw(L.kind)}s across <b>${groupByCat(items).size}</b> categories. ${notSold} ${kw(L.kind)}s are not sold in any team. <span class="mut">Click a name for the countries; click a category to fold it.</span></div>`;
  }
  function viewTeam() {
    const teams = teamsOf(); if (L.teams.size && !L.teams.has(L.team)) L.team = teams.find(t => L.teams.has(t)) || L.team; if (!L.team || !teams.includes(L.team)) L.team = teams[0] || '';
    const cs = colsOfTeam(L.team), items = K().items;
    const cnt = c => items.filter(i => i.c.includes(c.id)).length;
    const sel = L.country && cs.some(c => c.id === L.country) ? [L.country] : cs.map(c => c.id), only = new Set(sel);
    const list = items.filter(i => i.c.some(c => only.has(c)) && matches(i));
    return `<div class="lb-teams">${teams.map(t => `<button type="button" class="chip ${t === L.team ? 'on' : ''}" data-team="${esc(t)}">${esc(t)} <small>${colsOfTeam(t).length}</small></button>`).join('')}</div>
      <div class="lb-ctry"><span class="mut">Countries of ${esc(L.team)}:</span> <button type="button" class="chip ${!L.country ? 'on' : ''}" data-country="">All</button>${cs.map(c => `<button type="button" class="chip ${L.country === c.id ? 'on' : ''}" data-country="${esc(c.id)}">${esc(c.name)} <small>${cnt(c)}</small></button>`).join('')}</div>
      <p class="mut">${list.length} ${kw(L.kind)}${list.length === 1 ? '' : 's'} sold by ${esc(L.team)}${L.country ? ' in ' + esc((cs.find(c => c.id === L.country) || {}).name) : ''}.</p>` + itemTable(list, only);
  }
  function viewCountry() {
    const cols = K().cols; if (L.cset.size && !L.cset.has(L.country)) L.country = (cols.find(c => L.cset.has(c.id)) || {}).id || L.country; if (!L.country || !cols.some(c => c.id === L.country)) L.country = (cols[0] || {}).id || '';
    const c = cols.find(x => x.id === L.country) || {}, list = K().items.filter(i => i.c.includes(L.country) && matches(i)); // (a country picked here is also ticked in the Countries filter)
    return `<div class="lb-ctry"><label>Country <select id="lbCountry">${teamsOf().map(t => `<optgroup label="${esc(t)}">${colsOfTeam(t).map(x => `<option value="${esc(x.id)}"${x.id === L.country ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select></label> <span class="mut">${esc(c.name || '')} is handled by <b>${esc(c.team || '')}</b>.</span></div>
      <p class="mut">${list.length} ${kw(L.kind)}${list.length === 1 ? '' : 's'} sold in ${esc(c.name || '')}.</p>` + itemTable(list, new Set([L.country]));
  }
  function viewIndustry() {
    const inds = indsOf(); if (L.inds.size && !L.inds.has(L.ind)) L.ind = inds.find(t => L.inds.has(t)) || L.ind; if (!L.ind || !inds.includes(L.ind)) L.ind = inds[0] || '';
    const apps = K().apps.filter(a => a.industry === L.ind), ids = new Set(apps.map(a => a.id)), list = K().items.filter(i => i.a.some(a => ids.has(a)) && matches(i));
    return `<div class="lb-teams">${inds.map(t => `<button type="button" class="chip ${t === L.ind ? 'on' : ''}" data-ind="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <div class="lb-ctry">${apps.filter(a => !/^General \(/.test(a.name)).length ? `<button type="button" class="g" data-apps="1">☰ View all ${apps.filter(a => !/^General \(/.test(a.name)).length} applications of ${esc(L.ind)}</button>` : '<span class="mut">No application listed for ' + esc(L.ind) + '</span>'}</div>
      <p class="mut">${list.length} ${kw(L.kind)}${list.length === 1 ? '' : 's'} linked to ${esc(L.ind)}.${list.length ? '' : ' The sheet has none ticked for this industry yet' + (isAdmin() ? ' - open a ' + kw(L.kind) + ' and tick the applications.' : '.')}</p>` + (list.length ? itemTable(list, null, L.ind) : '');
  }
  function viewErp() {
    const src = L.kind === 'p' ? L.lib.erp.products : L.lib.erp.services, m = new Map();
    src.forEach(r => { const k = r.main + ' › ' + (r.cat || ''); if (!m.has(r.main)) m.set(r.main, new Map()); const g = m.get(r.main), kk = L.kind === 'p' ? r.cat : r.main; if (!g.has(kk)) g.set(kk, []); g.get(kk).push(L.kind === 'p' ? r.name : r.cat); });
    let h = '<p class="mut">The standard names used in the ERP (main category › ' + (L.kind === 'p' ? 'product category › product name' : 'service category') + ').</p><div class="lb-erp">';
    for (const [main, g] of m) { h += `<div class="panel"><h3>${esc(main)}</h3>`; for (const [cat, names] of g) h += (L.kind === 'p' ? `<b>${esc(cat)}</b>` : '') + `<div>${names.map(n => chip(n)).join('')}</div>`; h += '</div>'; }
    return h + '</div>';
  }

  // pop-ups: a team's countries for one item, and the applications of an industry
  function pop(title, sub, body) {
    let d = $('lbPop'); if (!d) { d = document.createElement('dialog'); d.id = 'lbPop'; d.className = 'lb-dlg lb-pop'; document.body.appendChild(d); d.addEventListener('click', e => { if (e.target === d) d.close(); }); }
    d.innerHTML = `<div class="pp-h"><div><h3>${esc(title)}</h3>${sub ? '<p>' + esc(sub) + '</p>' : ''}</div><button type="button" class="g" data-x aria-label="Close">✕</button></div><div class="pp-b">${body}</div>`;
    d.querySelector('[data-x]').onclick = () => d.close(); const t = $('lbTip'); if (t) t.style.display = 'none'; d.showModal(); return d;
  }
  function openTeamPop(id, team) {
    const it = K().items.find(x => x.id === id); if (!it) return; const s = new Set(it.c), cs = colsOfTeam(team), sold = cs.filter(c => s.has(c.id)), not = cs.filter(c => !s.has(c.id));
    const list = (a, cls, ic) => a.length ? `<ul class="pp-l ${cls}">${a.map(c => `<li><span>${ic}</span>${esc(c.name)}</li>`).join('')}</ul>` : '<p class="mut">None</p>';
    pop(team + ' - countries', it.name + (it.sku ? ' (' + it.sku + ')' : ''), `<div class="pp-sum"><b>${sold.length}</b> of ${cs.length} countries <span class="mut">(${cs.length ? Math.round(sold.length * 100 / cs.length) : 0}%)</span></div><div class="pp-sec ok"><h4>Sold in (${sold.length})</h4>${list(sold, 'ok', '✓')}</div><div class="pp-sec no"><h4>Not sold in (${not.length})</h4>${list(not, 'no', '✕')}</div>`);
  }
  function openAppsPop() {
    const apps = K().apps.filter(a => a.industry === L.ind && !/^General \(/.test(a.name));
    const d = pop(L.ind, apps.length + ' applications', `<input type="search" class="pp-q" placeholder="Search these applications…"><ol class="pp-l apps">${apps.map(a => `<li data-t="${esc(lc(a.name))}">${esc(a.name)}${a.v ? '<small>' + esc(a.v) + '</small>' : ''}</li>`).join('')}</ol><p class="mut pp-none" hidden>Nothing matches.</p>`);
    const q = d.querySelector('.pp-q'), li = [...d.querySelectorAll('.apps li')]; q.oninput = () => { const t = lc(q.value).trim(); let n = 0; li.forEach(x => { const ok = !t || x.dataset.t.includes(t); x.hidden = !ok; if (ok) n++; }); d.querySelector('.pp-none').hidden = n > 0; }; q.focus();
  }

  // hover card (a floating box, so the table never clips it)
  function tipHTML(d) {
    const chips = (a, cls) => a.map(x => `<span class="tp-c ${cls}">${esc(x)}</span>`).join('');
    if (d.k === 'team') return `<div class="tp-h"><span class="cv-dot" style="background:${d.col}"></span><b>${esc(d.t)}</b><span class="tp-n">${d.n} of ${d.len} countries · ${d.pc}%</span></div>${d.sold.length ? '<div class="tp-s ok">✓ Sold in</div><div class="tp-cs">' + chips(d.sold, 'ok') + '</div>' : ''}${d.not.length ? '<div class="tp-s no">✕ Not sold in</div><div class="tp-cs">' + chips(d.not, 'no') + '</div>' : ''}`;
    return `<div class="tp-h"><b>${d.hit} of ${d.total} teams sell this</b></div>${d.by.length ? '<div class="tp-s ok">✓ Sold by</div><div class="tp-cs">' + chips(d.by, 'ok') + '</div>' : ''}${d.no.length ? '<div class="tp-s no">✕ Not sold by</div><div class="tp-cs">' + chips(d.no, 'no') + '</div>' : ''}`;
  }
  (function tipInit() {
    let tp = null;
    const hide = () => { if (tp) tp.style.display = 'none'; };
    document.addEventListener('mouseover', e => {
      const c = e.target.closest && e.target.closest('#lib [data-lbtip]'); if (!c) return hide();
      let d; try { d = JSON.parse(c.dataset.lbtip); } catch (x) { return; }
      if (!tp) { tp = document.createElement('div'); tp.id = 'lbTip'; document.body.appendChild(tp); }
      tp.innerHTML = tipHTML(d); tp.style.display = 'block';
      const r = c.getBoundingClientRect(), w = tp.offsetWidth, h = tp.offsetHeight;
      let x = r.left + r.width / 2 - w / 2, y = r.bottom + 8; if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 8);
      tp.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px'; tp.style.top = y + 'px';
    });
    document.addEventListener('scroll', hide, true);
  })();

  // multi-select drop-downs (teams, industries): tick as many as you like; teams and industries combine
  function msHTML(key, label, opts, set, lab) {
    const open = L.msOpen === key;
    return `<div class="ms" data-ms="${key}"><button type="button" class="ms-b${set.size ? ' on' : ''}" data-msb="${key}">${label}${set.size ? ' <b>' + set.size + '</b>' : ''} <span>▾</span></button>${open ? '<div class="ms-p">' + opts.map(o => `<label><input type="checkbox" data-msv="${esc(o)}" data-msk="${key}"${set.has(o) ? ' checked' : ''}>${esc(lab ? lab(o) : o.replace(/ Team$/, ''))}</label>`).join('') + '<div class="ms-f"><a href="#" data-msclr="' + key + '">Clear</a><a href="#" data-msdone>Done</a></div></div>' : ''}</div>`;
  }
  function chipsHTML() {
    const t = [...L.teams], i = [...L.inds], cc = [...L.cset]; if (!t.length && !i.length && !cc.length && !L.cat && !L.q.trim()) return '';
    const c = (k, v, cls) => `<span class="fchip ${cls}">${esc(String(v).replace(/ Team$/, ''))}<a href="#" data-rm="${k}" data-v="${esc(v)}" title="Remove">×</a></span>`;
    return `<div class="lb-fchips"><span class="mut"><b>${K().items.filter(matches).length}</b> of ${K().items.length} ${kw(L.kind)}s match:</span>${L.q.trim() ? c('q', '“' + L.q.trim() + '”', 'fq') : ''}${t.map(v => c('teams', v, 'ft')).join('')}${i.map(v => c('inds', v, 'fi')).join('')}${cc.map(v => c('cset', (K().cols.find(x => x.id === v) || {}).name || v, 'ft').replace('data-v="' + esc((K().cols.find(x => x.id === v) || {}).name || v) + '"', 'data-v="' + esc(v) + '"')).join('')}${L.cat ? c('cat', L.cat, 'fc') : ''}<a href="#" data-clrall>Clear all</a></div>`;
  }
  function draw() {
    _ids = null; _am = null; _amap = null; if (L.mpage && isAdmin()) return mgDraw(); L.mpage = false;
    const box = $('lib'), lib = L.lib, k = K(), adm = isAdmin();
    const views = [['item', 'What sells where'], ['team', 'By team'], ['country', 'By country'], ['industry', 'By industry'], ['erp', 'ERP names']];
    const body = { item: viewItem, team: viewTeam, country: viewCountry, industry: viewIndustry, erp: viewErp }[L.view]();
    const cats = uniq(k.items.map(i => i.cat)), notSold = k.items.filter(i => !i.c.length).length;
    box.innerHTML = `<div class="lb-head"><div class="lb-title"><div><h2>${L.kind === 'p' ? 'Product' : 'Service'} Sales Coverage</h2><p class="mut" style="margin:0">Overview of which ${kw(L.kind)}s are sold across teams and regions. ${adm ? 'You are an admin: you can change the mix.' : 'Only an admin can change it.'}${lib.updated ? ' Last changed ' + esc(new Date(lib.updated).toLocaleDateString()) + ' by ' + esc(lib.updatedBy || '?') + '.' : ''}</p></div></div>
      <div class="lb-act"><span class="lb-badge">${k.items.length} ${L.kind === 'p' ? 'Products' : 'Services'}</span><button type="button" id="lbAskBtn" class="${L.ask.open ? '' : 'g'}">✦ Ask the Library</button>${adm ? `<button type="button" id="lbManage" class="g">⚙ Manage the Library</button>` : ''}</div></div>
      <div class="lb-top"><div class="lb-kpis"><div class="lb-kpi"><span class="ki b">▣</span><div><span>${L.kind === 'p' ? 'Products' : 'Services'}</span><b>${k.items.length}</b></div></div><div class="lb-kpi"><span class="ki g">👥</span><div><span>Teams</span><b>${teamsOf().length}</b></div></div><div class="lb-kpi"><span class="ki r">⊘</span><div><span>Not Sold</span><b>${notSold}</b></div></div></div>
        <div class="lb-flt"><input type="search" id="lbQ" placeholder="Search ${kw(L.kind)}s, codes, teams, countries, industries or applications…" value="${esc(L.q)}"><select id="lbCat"><option value="">All Categories</option>${cats.map(c => `<option${c === L.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>${msHTML('teams', 'Teams', teamsOf(), L.teams)}${msHTML('inds', 'Industries', indsOf(), L.inds)}${msHTML('cset', 'Countries', K().cols.map(c => c.id), L.cset, id => { const c = K().cols.find(x => x.id === id) || {}; return (c.name || id) + ' · ' + String(c.team || '').replace(/ Team$/, ''); })}</div></div>${chipsHTML()}
      <div class="lb-bar"><div class="seg" id="lbKind"><button type="button" data-k="p" class="${L.kind === 'p' ? 'on' : ''}">Products ${lib.products.length}</button><button type="button" data-k="s" class="${L.kind === 's' ? 'on' : ''}">Services ${lib.services.length}</button></div>
        <div class="seg" id="lbView">${views.map(v => `<button type="button" data-v="${v[0]}" class="${L.view === v[0] ? 'on' : ''}">${v[1]}</button>`).join('')}</div></div>
      <div id="lbBody">${body}</div>`;
    wire(box);
  }

  function wire(box) {
    box.querySelector('#lbKind').onclick = e => { const b = e.target.closest('button'); if (b) { L.kind = b.dataset.k; L.team = L.country = L.ind = L.cat = ''; L.teams.clear(); L.inds.clear(); L.cset.clear(); L.mind = ''; draw(); } };
    box.querySelector('#lbView').onclick = e => { const b = e.target.closest('button'); if (b) { L.view = b.dataset.v; draw(); } };
    const q = box.querySelector('#lbQ'); q.oninput = () => { clearTimeout(L.qt); L.qt = setTimeout(() => { const v = q.value, p = q.selectionStart; L.q = v; draw(); const n = $('lbQ'); n.focus(); if (n.value !== v) n.value = v; n.setSelectionRange(p, p); }, 400); };
    box.querySelector('#lbCat').onchange = e => { L.cat = e.target.value; draw(); };
    const fl = box.querySelector('.lb-flt');
    fl.onclick = e => {
      const b = e.target.closest('[data-msb]'); if (b) { L.msOpen = L.msOpen === b.dataset.msb ? '' : b.dataset.msb; return draw(); }
      const cl = e.target.closest('[data-msclr]'); if (cl) { e.preventDefault(); (cl.dataset.msclr === 'teams' ? L.teams : cl.dataset.msclr === 'cset' ? L.cset : L.inds).clear(); return draw(); }
      if (e.target.closest('[data-msdone]')) { e.preventDefault(); L.msOpen = ''; return draw(); }
    };
    fl.onchange = e => { const c = e.target.closest('[data-msv]'); if (!c) return; const set = c.dataset.msk === 'teams' ? L.teams : c.dataset.msk === 'cset' ? L.cset : L.inds; c.checked ? set.add(c.dataset.msv) : set.delete(c.dataset.msv); draw(); };
    const fc = box.querySelector('.lb-fchips'); if (fc) fc.onclick = e => {
      const r = e.target.closest('[data-rm]'); if (r) { e.preventDefault(); const k = r.dataset.rm; if (k === 'cat') L.cat = ''; else if (k === 'q') L.q = ''; else (k === 'teams' ? L.teams : k === 'cset' ? L.cset : L.inds).delete(r.dataset.v); return draw(); }
      if (e.target.closest('[data-clrall]')) { e.preventDefault(); L.teams.clear(); L.inds.clear(); L.cset.clear(); L.cat = ''; L.q = ''; draw(); }
    };
    box.querySelector('#lbAskBtn').onclick = () => { L.ask.open = !L.ask.open; syncAsk(); };
    const mg = box.querySelector('#lbManage'); if (mg) mg.onclick = () => openManage();
    const bd = box.querySelector('#lbBody');
    bd.onclick = e => {
      const tpc = e.target.closest('[data-tp]'); if (tpc) { e.preventDefault(); return openTeamPop(tpc.dataset.tp, tpc.dataset.tt); }
      if (e.target.closest('[data-apps]')) { e.preventDefault(); return openAppsPop(); }
      const im = e.target.closest('.ind-more'); if (im) { e.preventDefault(); im.closest('td').classList.toggle('open'); return; }
      const ch = e.target.closest('[data-cat]'); if (ch && !e.target.closest('[data-open]')) { const c = ch.dataset.cat; L.shut.has(c) ? L.shut.delete(c) : L.shut.add(c); return draw(); }
      const t = e.target.closest('[data-team]'); if (t) { L.team = t.dataset.team; L.country = ''; L.teams = new Set([L.team]); return draw(); } // the team button also ticks that team in the Teams filter, so more filters can be added on top
      const c = e.target.closest('[data-country]'); if (c) { L.country = c.dataset.country; L.cset = L.country ? new Set([L.country]) : new Set(); return draw(); }
      const i = e.target.closest('[data-ind]'); if (i) { L.ind = i.dataset.ind; L.inds = new Set([L.ind]); return draw(); }
      const o = e.target.closest('[data-open]'); if (o) { e.preventDefault(); openItem(o.closest('tr').dataset.id); }
    };
    const cs = box.querySelector('#lbCountry'); if (cs) cs.onchange = () => { L.country = cs.value; L.cset = new Set([L.country]); draw(); };
  }

  // ---------------------------------------------------------------- Ask the Library: a side bar (answers come only from the Library data, worked out in this browser)
  const ASK_EX = ['What does the Domestic team sell in India?', 'Which team sells hydraulic torque wrenches in Nigeria?', 'Where are tube expanders sold?', 'What is sold in Oman?', 'Which products are not sold anywhere?', 'Which countries does the USA team cover?'];
  // answers as points, with sub-points ("- " and "  - ")
  function libMd(text, mi) {
    const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    let html = '', depth = 0;
    const to = n => { while (depth < n) { html += '<ul>'; depth++; } while (depth > n) { html += '</ul>'; depth--; } };
    String(text).split('\n').forEach(line => {
      const m = /^(\s*)-\s+(.*)$/.exec(line);
      const more = m && /^…and (\d+) more$/.exec(m[2]);
      if (more && mi != null) { to(2); html += `<li><a href="#" class="lb-more" data-mi="${mi}">…and ${more[1]} more (click to show)</a></li>`; }
      else if (m) { to(m[1].length >= 2 ? 2 : 1); html += `<li>${inl(m[2])}</li>`; }
      else if (!line.trim()) to(0); else { to(0); html += `<p>${inl(line)}</p>`; }
    });
    to(0); return html;
  }
  function syncAsk() {
    let p = $('libAskPanel');
    if (!p) { p = document.createElement('aside'); p.id = 'libAskPanel'; document.body.appendChild(p); }
    const show = L.ask.open && S.tab === 'lib'; p.hidden = !show;
    const btn = $('lbAskBtn'); if (btn) btn.classList.toggle('g', !show);
    if (!show) return;
    const m = L.ask.msgs;
    if (!L.ask.w) { try { L.ask.w = +localStorage.getItem('libAskW') || 0; } catch (x) { } } if (L.ask.w) p.style.width = Math.min(L.ask.w, innerWidth - 40) + 'px';
    p.innerHTML = `<div class="akh"><b>✦ Ask the Library</b><span class="grow"></span><button type="button" class="g" id="lbAskWide" title="Make wider / narrower">⤢ Expand</button><button type="button" class="g" id="lbAskClr">Clear</button><button type="button" class="g" id="lbAskX" aria-label="Close">✕</button></div>
      <div class="lb-askn">Answers come only from the data in this Library and are worked out on this computer. Nothing is sent to Claude or any outside service.</div>
      <div class="lb-askm" id="lbAskM">${m.length ? m.map((x, i) => x.role === 'user' ? `<div class="ak-u">${esc(x.text)}</div>` : `<div class="ak-a">${libMd(x.text, i)}</div>`).join('') : '<div class="mut">Ask about regions, teams, products, services or countries.</div>'}</div>
      ${m.length ? '' : '<div class="lb-askp">' + ASK_EX.map(q => `<button type="button" class="g">${esc(q)}</button>`).join('') + '</div>'}
      <div class="lb-askin"><input id="lbAskQ" placeholder="Type a question…" autocomplete="off"><button type="button" id="lbAskGo">Ask</button></div>`;
    const go = q => { q = String(q || '').trim(); if (!q) return; L.ask.msgs.push({ role: 'user', text: q }, { role: 'assistant', q, kind: L.kind, text: LibAsk.answer(L.lib, L.kind, q) }); syncAsk(); const mm = $('lbAskM'); if (mm) mm.scrollTop = mm.scrollHeight; };
    p.querySelector('#lbAskGo').onclick = () => go($('lbAskQ').value);
    p.querySelector('#lbAskQ').onkeydown = e => { if (e.key === 'Enter') go(e.target.value); };
    p.querySelector('#lbAskClr').onclick = () => { L.ask.msgs = []; syncAsk(); };
    p.querySelector('#lbAskX').onclick = () => { L.ask.open = false; syncAsk(); };
    const pr = p.querySelector('.lb-askp'); if (pr) pr.onclick = e => { const b = e.target.closest('button'); if (b) go(b.textContent); };
    const mm0 = p.querySelector('#lbAskM'); if (mm0) mm0.onclick = e => { const a = e.target.closest('.lb-more'); if (!a) return; e.preventDefault(); const x = L.ask.msgs[+a.dataset.mi]; if (!x) return; const top = mm0.scrollTop; x.text = LibAsk.answer(L.lib, x.kind, x.q, { all: true }); syncAsk(); const m2 = $('lbAskM'); if (m2) m2.scrollTop = top; };
    p.querySelector('#lbAskWide').onclick = () => { const big = Math.round(innerWidth * 0.75), cur = p.getBoundingClientRect().width; L.ask.w = cur > 600 ? 460 : big; p.style.width = L.ask.w + 'px'; try { localStorage.setItem('libAskW', L.ask.w); } catch (x) { } };
    const grip = document.createElement('div'); grip.id = 'lbAskGrip'; grip.title = 'Drag to make this wider or narrower'; grip.innerHTML = '<i></i>'; p.appendChild(grip);
    grip.onpointerdown = e => { e.preventDefault(); grip.setPointerCapture(e.pointerId); const mv = ev => { const w = Math.max(340, Math.min(innerWidth - 40, innerWidth - ev.clientX)); L.ask.w = w; p.style.width = w + 'px'; }; const up = () => { grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); try { localStorage.setItem('libAskW', L.ask.w); } catch (x) { } }; grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); };
    $('lbAskQ').focus();
  }
  document.addEventListener('click', e => { if (L.msOpen && S.tab === 'lib' && !e.target.closest('.ms')) { L.msOpen = ''; draw(); } });
  document.addEventListener('click', e => { if (e.target.closest('#tabs')) setTimeout(() => { const p = $('libAskPanel'); if (p && S.tab !== 'lib') p.hidden = true; else if (p && S.tab === 'lib' && L.ask.open) syncAsk(); }, 0); });

  // ---------------------------------------------------------------- one product / service (read for all, edit for admin)
  function openItem(id, draft) { // draft = a new, not yet saved item (Add a product)
    const k = K(), it = draft || k.items.find(x => x.id === id); if (!it) return;
    const adm = isAdmin(), dis = adm ? '' : ' disabled', d = $('dlg'), sc = new Set(it.c), sa = new Set(it.a);
    d.classList.remove('fl-drawer', 'ev-drawer'); d.style.width = 'min(900px,96vw)'; d.oncancel = null; delete d.dataset.dirty;
    const teamBlock = t => { const cs = colsOfTeam(t); return `<div class="lb-tb"><div class="lb-th"><b>${esc(t)}</b> <span class="mut" data-cnt>${cs.filter(c => sc.has(c.id)).length}/${cs.length}</span>${adm ? ` <a href="#" data-all="${esc(t)}">all</a> · <a href="#" data-none="${esc(t)}">none</a>` : ''}</div><div class="lb-cks">${cs.map(c => `<label class="chk"><input type="checkbox" data-c="${esc(c.id)}" data-team="${esc(t)}"${sc.has(c.id) ? ' checked' : ''}${dis}>${esc(c.name)}</label>`).join('')}</div></div>`; };
    const indBlock = n => { const as = k.apps.filter(a => a.industry === n); return `<details class="lb-tb"${as.some(a => sa.has(a.id)) ? ' open' : ''}><summary><b>${esc(n)}</b> <span class="mut">${as.filter(a => sa.has(a.id)).length}/${as.length}</span></summary><div class="lb-cks">${as.map(a => `<label class="chk"><input type="checkbox" data-a="${esc(a.id)}"${sa.has(a.id) ? ' checked' : ''}${dis}>${esc(/^General \(/.test(a.name) ? 'General' : a.name)}</label>`).join('')}</div></details>`; };
    d.innerHTML = `<div class="dh"><div class="hrow"><h2>${draft ? 'Add a ' + kw(L.kind) : esc(it.name)}</h2></div><div class="meta">${draft ? `<span class="mut">Fill the name, then tick the countries and industries. Nothing is saved until you press Add.</span>` : `<span class="pill">${esc(it.cat)}</span>${it.sku ? `<span class="pill">${esc(it.sku)}</span>` : ''}<span class="pill">${L.kind === 'p' ? 'Product' : 'Service'}</span>`}</div></div>
      <div class="db">${adm ? `<div class="fg"><label>Name${draft ? ' <span class="mut">(required)</span>' : ''}<input id="liName" value="${esc(it.name)}" placeholder="${draft ? 'e.g. Hydraulic Torque Wrench - New Model' : ''}"></label><label>Category<input id="liCat" value="${esc(it.cat)}" list="liCats"></label><label>Code / SKU<input id="liSku" value="${esc(it.sku || '')}"></label></div><datalist id="liCats">${uniq(k.items.map(x => x.cat)).map(c => `<option value="${esc(c)}">`).join('')}</datalist>` : ''}
        <h4>Where it is sold, by team and country</h4>${teamsOf().map(teamBlock).join('')}
        <h4>Industries and applications</h4><input type="search" id="liIq" class="li-q" placeholder="Search an industry or application…" autocomplete="off"><div id="liInds">${indsOf().map(indBlock).join('')}</div><p class="mut" id="liNone" hidden>No industry or application matches.</p></div>
      <div class="df">${adm ? `<button type="button" id="liSave">${draft ? 'Add' : 'Save'}</button>` : ''}<button type="button" class="g" id="liClose">Close</button><span class="grow"></span>${adm && !draft ? '<button type="button" class="d" id="liDel">Delete</button>' : ''}</div>`;
    d.querySelector('#liClose').onclick = () => d.close();
    (function indSearch() {
      const q = d.querySelector('#liIq'); if (!q) return; const blocks = [...d.querySelectorAll('#liInds details')];
      blocks.forEach(b => { b.dataset.was = b.open ? '1' : ''; b.dataset.n = lc(b.querySelector('summary b').textContent); b.querySelectorAll('label.chk').forEach(l => (l.dataset.t = lc(l.textContent))); });
      q.oninput = () => {
        const t = lc(q.value).trim().split(/\s+/).filter(Boolean); let shown = 0;
        blocks.forEach(b => {
          const labels = [...b.querySelectorAll('label.chk')]; if (!t.length) { b.hidden = false; labels.forEach(l => (l.hidden = false)); b.open = !!b.dataset.was; shown++; return; }
          const inameHit = t.every(w => b.dataset.n.includes(w)); let n = 0;
          labels.forEach(l => { const ok = inameHit || t.every(w => (b.dataset.n + ' ' + l.dataset.t).includes(w)); l.hidden = !ok; if (ok) n++; });
          b.hidden = !n; if (n) { b.open = true; shown++; }
        });
        const none = d.querySelector('#liNone'); if (none) none.hidden = shown > 0;
      };
    })();
    d.addEventListener('change', function f(e) { if (!d.open) return d.removeEventListener('change', f); const c = e.target; if (c.dataset && c.dataset.c) { const b = c.closest('.lb-tb'), n = b.querySelectorAll('[data-c]:checked').length; b.querySelector('[data-cnt]').textContent = n + '/' + b.querySelectorAll('[data-c]').length; } });
    d.onclick = e => { const a = e.target.closest('[data-all],[data-none]'); if (!a) return; e.preventDefault(); const t = a.dataset.all || a.dataset.none; d.querySelectorAll('[data-c]').forEach(c => { if (c.dataset.team === t) c.checked = !!a.dataset.all; }); d.dispatchEvent(new Event('change')); const b = a.closest('.lb-tb'); b.querySelector('[data-cnt]').textContent = b.querySelectorAll('[data-c]:checked').length + '/' + b.querySelectorAll('[data-c]').length; };
    if (adm) {
      d.querySelector('#liSave').onclick = async () => {
        const nc = [...d.querySelectorAll('[data-c]:checked')].map(c => c.dataset.c), na = [...d.querySelectorAll('[data-a]:checked')].map(c => c.dataset.a);
        const name = d.querySelector('#liName').value.trim(); if (!name) return toast('The name cannot be empty', 'warn');
        const nm = id => (k.cols.find(c => c.id === id) || {}).name || id, add = nc.filter(x => !sc.has(x)).map(nm), rem = it.c.filter(x => !nc.includes(x)).map(nm);
        if (draft) {
          const cat = d.querySelector('#liCat').value.trim(); if (!cat) return toast('Please choose or type a category', 'warn');
          Object.assign(it, { name, cat, sku: d.querySelector('#liSku').value.trim(), c: nc, a: na }); k.items.push(it);
          const cn = nc.map(nm), ind = uniq(na.map(x => (k.apps.find(a => a.id === x) || {}).industry).filter(Boolean));
          if (await persist('Added ' + kw(L.kind) + ' ' + name + (cn.length ? ', sold in ' + cn.join(', ') : ', not sold anywhere yet') + (ind.length ? '; industries: ' + ind.join(', ') : ''))) { d.close(); draw(); } else k.items.splice(k.items.indexOf(it), 1);
          return;
        }
        const old = JSON.stringify([it.name, it.cat, it.sku, it.c, it.a]);
        it.name = name; it.cat = d.querySelector('#liCat').value.trim() || it.cat; it.sku = d.querySelector('#liSku').value.trim(); it.c = nc; it.a = na;
        if (old === JSON.stringify([it.name, it.cat, it.sku, it.c, it.a])) return d.close();
        if (await persist(name + ': ' + (add.length ? 'added ' + add.join(', ') + '. ' : '') + (rem.length ? 'removed ' + rem.join(', ') + '. ' : '') + 'details/applications updated')) { d.close(); draw(); }
      };
      if (!draft) d.querySelector('#liDel').onclick = async () => { if (!confirm('Delete "' + it.name + '" from the Library?')) return; const i = k.items.indexOf(it); k.items.splice(i, 1); if (await persist('Deleted ' + it.name)) { d.close(); draw(); } };
    }
    d.showModal(); if (draft) { const n = d.querySelector('#liName'); if (n) n.focus(); }
  }

  // ---------------------------------------------------------------- admin: Manage the Library (a pop-up with tabs) and small forms instead of prompt boxes
  function askForm(title, fields, ok) {
    return new Promise(res => {
      let d = $('lbForm'); if (!d) { d = document.createElement('dialog'); d.id = 'lbForm'; d.className = 'lb-dlg'; document.body.appendChild(d); }
      d.innerHTML = `<form method="dialog" class="lbf"><h3>${esc(title)}</h3>${fields.map(f => `<label>${esc(f.label)}${f.hint ? ` <small>${esc(f.hint)}</small>` : ''}<input name="${f.k}" value="${esc(f.value || '')}" placeholder="${esc(f.ph || '')}"${f.list ? ` list="lbl_${f.k}"` : ''} autocomplete="off"></label>${f.list ? `<datalist id="lbl_${f.k}">${f.list.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : ''}`).join('')}<div class="lbf-b"><button type="button" class="g" data-x>Cancel</button><button type="submit">${esc(ok || 'Save')}</button></div></form>`;
      const f = d.querySelector('form'); let done = false; const fin = v => { if (done) return; done = true; if (d.open) d.close(); res(v); };
      f.onsubmit = e => { e.preventDefault(); const v = {}; fields.forEach(x => (v[x.k] = f.elements[x.k].value.trim())); const miss = fields.find(x => x.req && !v[x.k]); if (miss) return f.elements[miss.k].focus(); fin(v); };
      d.querySelector('[data-x]').onclick = () => fin(null); d.onclose = () => fin(null);
      d.showModal(); const first = f.elements[fields[0].k]; first.focus(); first.select();
    });
  }
  function openManage() { L.mpage = true; L.mq = ''; L.iq = ''; try { history.pushState({ lbm: 1 }, ''); } catch (x) { } draw(); window.scrollTo(0, 0); }
  function closeManage() { L.mpage = false; L.mq = ''; draw(); window.scrollTo(0, 0); }
  window.addEventListener('popstate', () => { if (L.mpage) closeManage(); });
  function mgDraw() {
    const d = $('lib');
    const k = K(), hist = (L.lib.history || []).slice().reverse().slice(0, 40), tabs = [['items', (L.kind === 'p' ? 'Products' : 'Services')], ['teams', 'Teams & countries'], ['inds', 'Industries & applications'], ['hist', 'Recent changes']];
    let main = '';
    if (L.mtab === 'items') {
      const q = lc(L.iq), list = k.items.filter(i => !q || lc(i.cat + ' ' + i.name + ' ' + (i.sku || '')).includes(q));
      main = `<div class="mg-ph"><b>${k.items.length} ${kw(L.kind)}s</b><span class="grow"></span><input type="search" id="mgI" placeholder="Search ${kw(L.kind)}s…" value="${esc(L.iq)}"><button type="button" data-m="addItem">+ Add a ${kw(L.kind)}</button></div><p class="mg-help">To change where a ${kw(L.kind)} is sold or which industries use it, click <b>Edit</b>.</p><div class="mg-pane"><div class="mg-apps">${list.slice(0, 300).map(i => `<div class="mg-app"><span><b>${esc(i.name)}</b> <small>${esc(i.sku || '')}</small></span><small>${esc(i.cat)}</small><button type="button" class="g" data-m="editItem" data-id="${esc(i.id)}">Edit</button></div>`).join('') || '<p class="mut">Nothing matches.</p>'}${list.length > 300 ? '<p class="mut">Showing the first 300 - search to narrow down.</p>' : ''}</div></div>`;
    } else if (L.mtab === 'teams') {
      main = `<p class="mg-help">Each team sells in a group of countries. Rename a team, or add / rename / remove its countries here. To change <i>which products</i> a team sells, click the product in the table.</p><div class="mg-grid">${teamsOf().map((t, i) => `<div class="mg-card"><div class="mg-ch"><span class="cv-dot" style="background:${TC[i % TC.length]}"></span><b>${esc(t)}</b><span class="mut">${colsOfTeam(t).length}</span><span class="grow"></span><button type="button" class="mg-ib" data-m="renTeam" data-t="${esc(t)}" title="Rename team">✎</button></div><div class="mg-chips">${colsOfTeam(t).map(c => `<span class="lb-chip">${esc(c.name)}<a href="#" data-m="renCol" data-id="${esc(c.id)}" title="Rename">✎</a><a href="#" data-m="delCol" data-id="${esc(c.id)}" title="Remove">×</a></span>`).join('')}</div><button type="button" class="mg-add" data-m="addCountry" data-t="${esc(t)}">+ Add country</button></div>`).join('')}<button type="button" class="mg-card mg-new" data-m="addTeam">+ Add a team</button></div>`;
    } else if (L.mtab === 'inds') {
      const inds = indsOf(); if (!L.mind || !inds.includes(L.mind)) L.mind = inds[0] || '';
      const cnt = n => k.apps.filter(a => a.industry === n).length, q = lc(L.mq), apps = k.apps.filter(a => a.industry === L.mind && (!q || lc(a.name).includes(q)));
      const used = id => k.items.filter(i => i.a.includes(id)).length;
      main = `<div class="mg-two"><div class="mg-list">${inds.map(n => `<button type="button" class="${n === L.mind ? 'on' : ''}" data-m="pickInd" data-t="${esc(n)}"><span>${esc(n)}</span><small>${cnt(n)}</small></button>`).join('')}<button type="button" class="mg-add" data-m="addInd">+ Add an industry</button></div>
        <div class="mg-pane"><div class="mg-ph"><b>${esc(L.mind)}</b><button type="button" class="mg-ib" data-m="renInd" data-t="${esc(L.mind)}" title="Rename industry">✎</button><span class="grow"></span><input type="search" id="mgQ" placeholder="Search applications…" value="${esc(L.mq)}"><button type="button" data-m="addApp" data-t="${esc(L.mind)}">+ Add application</button></div>
        <div class="mg-apps">${apps.map(a => `<div class="mg-app"><span>${esc(a.name)}</span><small>${used(a.id)} ${kw(L.kind)}${used(a.id) === 1 ? '' : 's'}</small><button type="button" class="mg-ib" data-m="renApp" data-id="${esc(a.id)}" title="Rename">✎</button><button type="button" class="mg-ib x" data-m="delApp" data-id="${esc(a.id)}" title="Remove">×</button></div>`).join('') || '<p class="mut">No applications' + (q ? ' match your search' : ' yet') + '.</p>'}</div></div></div>`;
    } else main = hist.length ? `<ul class="lb-hist">${hist.map(h => `<li><b>${esc(h.note)}</b><span class="mut">${esc(h.by)} · ${esc(new Date(h.at).toLocaleString())}</span></li>`).join('')}</ul>` : '<p class="mut">No changes yet.</p>';
    d.innerHTML = `<div class="mg-page"><div class="mg-top"><button type="button" class="g" id="mgX">← Back to Library</button><h2>Manage the Library</h2><div class="seg" id="mgKind"><button type="button" data-k="p" class="${L.kind === 'p' ? 'on' : ''}">Products</button><button type="button" data-k="s" class="${L.kind === 's' ? 'on' : ''}">Services</button></div><span class="grow"></span></div>
      <div class="mg-tabs">${tabs.map(t => `<button type="button" data-tab="${t[0]}" class="${L.mtab === t[0] ? 'on' : ''}">${t[1]}</button>`).join('')}</div><div class="mg-main">${main}</div></div>`;
    d.querySelector('#mgX').onclick = () => { try { if (history.state && history.state.lbm) return history.back(); } catch (x) { } closeManage(); };
    d.querySelector('#mgKind').onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.k !== L.kind) { L.kind = b.dataset.k; L.team = L.country = L.ind = L.cat = ''; L.teams.clear(); L.inds.clear(); L.cset.clear(); L.mind = ''; draw(); } };
    d.querySelector('.mg-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { L.mtab = b.dataset.tab; mgDraw(); } };
    const qi = d.querySelector('#mgI'); if (qi) qi.oninput = () => { L.iq = qi.value; const p = qi.selectionStart; mgDraw(); const n = $('mgI'); n.focus(); n.setSelectionRange(p, p); };
    const q = d.querySelector('#mgQ'); if (q) q.oninput = () => { L.mq = q.value; const p = q.selectionStart; mgDraw(); const n = $('mgQ'); n.focus(); n.setSelectionRange(p, p); };
    d.querySelector('.mg-main').onclick = e => { const a = e.target.closest('[data-m]'); if (!a) return; e.preventDefault(); mgAct(a.dataset.m, a.dataset.id, a.dataset.t); };
  }
  async function mgAct(m, id, t) {
    const k = K(), newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); let note = '';
    if (m === 'editItem') return openItem(id);
    if (m === 'pickInd') { L.mind = t; L.mq = ''; return mgDraw(); }
    if (m === 'addItem') { const cats = uniq(k.items.map(i => i.cat)); openItem(null, { id: newId(L.kind), cat: cats[0] || '', name: '', link: '', hsn: '', sku: '', c: [], a: [] }); return; }
    else if (m === 'renTeam') { const v = await askForm('Rename team', [{ k: 'n', label: 'Team name', value: t, req: 1 }]); if (!v || v.n === t) return; k.cols.forEach(c => { if (c.team === t) c.team = v.n; }); note = 'Renamed team ' + t + ' to ' + v.n; }
    else if (m === 'addCountry') { const v = await askForm('Add a country to ' + t, [{ k: 'n', label: 'Country', req: 1 }], 'Add'); if (!v) return; k.cols.push({ id: newId('c'), team: t, name: v.n }); note = 'Added ' + v.n + ' to ' + t; }
    else if (m === 'renCol') { const c = k.cols.find(x => x.id === id), v = await askForm('Rename country', [{ k: 'n', label: 'Country', value: c.name, req: 1 }]); if (!v || v.n === c.name) return; note = 'Renamed ' + c.name + ' to ' + v.n; c.name = v.n; }
    else if (m === 'delCol') { const c = k.cols.find(x => x.id === id); if (!confirm('Remove ' + c.name + ' from ' + c.team + '? Every ' + kw(L.kind) + ' loses it.')) return; k.cols.splice(k.cols.indexOf(c), 1); k.items.forEach(i => (i.c = i.c.filter(x => x !== id))); note = 'Removed country ' + c.name + ' (' + c.team + ')'; }
    else if (m === 'addTeam') { const v = await askForm('Add a team', [{ k: 'n', label: 'Team name', req: 1 }, { k: 'c', label: 'First country', req: 1 }], 'Add'); if (!v) return; k.cols.push({ id: newId('c'), team: v.n, name: v.c }); note = 'Added team ' + v.n + ' with ' + v.c; }
    else if (m === 'renInd') { const v = await askForm('Rename industry', [{ k: 'n', label: 'Industry', value: t, req: 1 }]); if (!v || v.n === t) return; k.apps.forEach(x => { if (x.industry === t) x.industry = v.n; }); L.mind = v.n; note = 'Renamed industry ' + t + ' to ' + v.n; }
    else if (m === 'addApp') { const v = await askForm('Add an application to ' + t, [{ k: 'n', label: 'Application', req: 1 }], 'Add'); if (!v) return; k.apps.push({ id: newId('a'), industry: t, name: v.n }); note = 'Added application ' + v.n + ' to ' + t; }
    else if (m === 'renApp') { const x = k.apps.find(y => y.id === id), v = await askForm('Rename application', [{ k: 'n', label: 'Application', value: x.name, req: 1 }]); if (!v || v.n === x.name) return; note = 'Renamed application ' + x.name + ' to ' + v.n; x.name = v.n; }
    else if (m === 'delApp') { const x = k.apps.find(y => y.id === id); if (!confirm('Remove the application "' + x.name + '"? ' + kw(L.kind) + 's lose this link.')) return; k.apps.splice(k.apps.indexOf(x), 1); k.items.forEach(i => (i.a = i.a.filter(z => z !== id))); note = 'Removed application ' + x.name; }
    else if (m === 'addInd') { const v = await askForm('Add an industry', [{ k: 'n', label: 'Industry', req: 1 }, { k: 'a', label: 'First application', hint: '(optional)' }], 'Add'); if (!v) return; k.apps.push({ id: newId('a'), industry: v.n, name: v.a || 'General (all ' + v.n + ')' }); L.mind = v.n; note = 'Added industry ' + v.n; }
    if (note && await persist(note)) draw();
  }

})();
