/* Prospect Desk: the Prospects tab of the events workspace in the Lead Desk look.
   Table and Cards are readable lists over the same filters; Sheet is the existing spreadsheet. */
'use strict';
const PK = { view: ['table', 'cards', 'sheet'].includes(ls.get('crm_pview')) ? ls.get('crm_pview') : 'table', shown: 60, sort: { k: 'cap', d: -1 }, inited: false };
const PSTEP = 60;
const pnf = n => Number(n || 0).toLocaleString('en-IN');
const pdshort = s => { if (!C.isYmd(s)) return ''; const y = s.slice(0, 4); return +s.slice(8) + ' ' + C.MON[+s.slice(5, 7) - 1] + (y === today().slice(0, 4) ? '' : ' ' + y); };
const PAVC = [['#fde4d3', '#b5541f'], ['#fde0ea', '#b4234a'], ['#e1ecfd', '#2a55c4'], ['#e4f5ea', '#1f7a4a'], ['#ece8fd', '#5b45c9'], ['#fdf1d6', '#94600a'], ['#dff4f3', '#11706b']];
const pavc = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PAVC[h % PAVC.length]; };
const pmoney = v => { const [a, u] = C.compact(v).split(' '); return `<small>₹</small>${a}${u ? `<small> ${u}</small>` : ''}`; };

function pkAvatar(p) {
  const lg = picLogo(p['Company Name']), f = picPhoto('prospect', p.id), [bg, fg] = pavc(p.Name || p['Company Name'] || p.id);
  if (lg) return `<span class="dav lg" title="${esc(p['Company Name'])}"><img data-pic="${lg}" alt="" hidden></span>`;
  return `<span class="dav" style="background:${bg};color:${fg}">${f ? `<img data-pic="${f}" alt="" hidden>` : esc(picInitials(p.Name, p['Company Name']))}</span>`;
}
function pkStage(p) {
  const s = p.Stage || 'New';
  const k = { New: 'blue', Contacted: 'violet', 'In conversation': 'teal', 'Requirement identified': 'amber', 'RFQ received': 'green', 'Existing customer': 'green', 'Call later': 'amber' }[s] || 'slate';
  return `<span class="spill s-${k}">${esc(s)}</span>`;
}
function pkPrio(p) { const v = p.Priority; return v ? `<span class="tag ${{ Hot: 't-rose', Warm: 't-amber', Cold: 't-loc' }[v] || 't-grey'}">${esc(v)}</span>` : '<span class="mut">—</span>'; }
function pkTags(p) {
  const t = [], add = (x, c, title) => { if (x && t.length < 4) t.push(`<span class="tag ${c}"${title ? ` title="${esc(title)}"` : ''}>${esc(x)}</span>`); };
  if (p.Event) add((p['Source Type'] === 'Webinar' ? '🖥 ' : p['Source Type'] === 'In-person visit' ? '🤝 ' : '🏷 ') + (p.Event.length > 34 ? p.Event.slice(0, 33) + '…' : p.Event), 't-violet', p.Event);
  const place = [p.Location, p.Country].filter(Boolean).join(', '); if (place) add('📍 ' + place, 't-loc', 'Location');
  if (p.Sector) add(p.Sector, 't-grey', 'Sector');
  if (p['Known In CRM'] > 0) add('In Marketing CRM', 't-green', 'Already in the Marketing CRM: ' + p['Known In CRM'] + ' lead(s), latest ' + (p['Known Lead No'] || ''));
  return t.join('');
}
function pkNext(p) {
  const nf = p['Next Follow-up']; if (!nf) return '<span class="mut">—</span>';
  const f = fl(p), cls = f.overdue ? 'due-over' : f.today ? 'due-today' : '';
  return `<span class="dt ${cls}">${esc(pdshort(nf))}</span>${f.overdue ? '<div class="mail-d due-over">Overdue</div>' : f.today ? '<div class="mail-d due-today">Today</div>' : ''}`;
}
function pkLast(p) {
  const d = p['Last Contact']; if (!d) return '<span class="mut">Not contacted</span>';
  return `<span class="dt">${esc(pdshort(d))}</span><div class="mail-d">${esc(p['Last Outcome'] || '')}${p.Attempts ? ' · ' + p.Attempts + ' attempt' + (p.Attempts == 1 ? '' : 's') : ''}</div>`;
}
function pkTicks(p) {
  const t = (on, lab) => `<span class="tk${on ? ' on' : ''}" title="${lab}: ${on ? 'yes' : 'no'}">${on ? '✓' : '·'} ${lab}</span>`;
  return `<div class="tks">${t(p.Called, 'Called')}${t(p.Answered, 'Answered')}${t(p['Mail Sent'], 'Mailed')}${t(p['Mail Opened'], 'Opened')}</div>`;
}
function pkRfq(p) {
  if (p['RFQ Lead No']) return `<span class="spill s-green" title="RFQ in the Marketing CRM">${esc(p['RFQ Lead No'])}</span>`;
  return canA() && !p['RFQ Lead Id'] ? '<button type="button" class="g pk-conv" data-conv>Convert to RFQ</button>' : '<span class="mut">—</span>';
}
function pkText(p) {
  return { nm: p.Name || p['Company Name'] || '(no name)', sub: [p.Designation, p.Name ? p['Company Name'] : p['Prospect No']].filter(Boolean).join(' · '), rq: p.Requirement || p.Interest || '' };
}
function pkRowHTML(p) {
  const t = pkText(p);
  return `<tr data-id="${esc(p.id)}">
<td class="c-lead"><div class="who">${pkAvatar(p)}<div class="wt"><a href="#" class="nm" data-open>${esc(t.nm)}</a>${t.sub ? `<div class="sb" title="${esc(t.sub)}">${esc(t.sub)}</div>` : ''}${t.rq ? `<div class="rq" title="${esc(t.rq)}">${esc(t.rq)}</div>` : ''}<div class="tags">${pkTags(p)}</div></div></div></td>
<td>${esc(p.Owner) || '<span class="mut">Not assigned</span>'}</td>
<td>${pkStage(p)}</td><td>${pkPrio(p)}</td>
<td><span class="dt">${esc(pdshort(p['Captured On']))}</span></td>
<td>${pkNext(p)}</td><td>${pkLast(p)}</td><td>${pkTicks(p)}</td><td>${pkRfq(p)}</td>
<td class="c-act">${canB() ? '<button type="button" class="g" data-log>Log</button>' : ''}</td></tr>`;
}
function pkCardHTML(p) {
  const t = pkText(p);
  return `<article class="dcard" data-id="${esc(p.id)}">
<div class="dc-h">${pkAvatar(p)}<div class="wt"><a href="#" class="nm" data-open>${esc(t.nm)}</a>${t.sub ? `<div class="sb" title="${esc(t.sub)}">${esc(t.sub)}</div>` : ''}</div></div>
${t.rq ? `<p class="rq2">${esc(t.rq)}</p>` : ''}<div class="tags">${pkTags(p)}</div>
<dl class="dc-g"><div><dt>Next follow-up</dt><dd>${pkNext(p)}</dd></div><div><dt>Last contact</dt><dd>${pkLast(p)}</dd></div><div><dt>Priority</dt><dd>${pkPrio(p)}</dd></div><div><dt>RFQ</dt><dd>${pkRfq(p)}</dd></div></dl>
${pkTicks(p)}
<div class="dc-f"><span>${esc(p.Owner) || '<span class="mut">Not assigned</span>'}</span>${pkStage(p)}${canB() ? '<button type="button" class="g" data-log>Log</button>' : ''}</div></article>`;
}

const PK_SORT = {
  name: p => (p.Name || p['Company Name'] || '').toLowerCase(), owner: p => (p.Owner || '').toLowerCase() || null,
  stage: p => { const r = { New: 0, Contacted: 1, 'In conversation': 2, 'Requirement identified': 3, 'RFQ received': 4 }[p.Stage || 'New']; return r === undefined ? -1 : r; },
  prio: p => ({ Hot: 3, Warm: 2, Cold: 1 }[p.Priority] || null), cap: p => p['Captured On'] || null, next: p => p['Next Follow-up'] || null,
  last: p => p['Last Contact'] || null, rfq: p => p['RFQ Lead No'] || null,
};
const PK_TH = [['name', 'Prospect', 'c-lead'], ['owner', 'Follow-up owner'], ['stage', 'Stage'], ['prio', 'Priority'], ['cap', 'Captured'], ['next', 'Next follow-up'], ['last', 'Last contact'], ['', 'Calls and mails'], ['rfq', 'RFQ'], ['', '']];
function pkRows() {
  const d = currentRows(), f = PK_SORT[PK.sort.k] || PK_SORT.cap, dir = PK.sort.d, key = new Map(d.map(p => [p, f(p)]));
  return d.sort((a, b) => { const x = key.get(a), y = key.get(b); if (x === y) return 0; if (x === null) return 1; if (y === null) return -1; return (x < y ? -1 : 1) * dir; });
}
// The headline boxes start compact (just the name); a box shows its number when it is opened. Which boxes are open is kept while the filters change.
const PKX = new Set(), PKX_KEYS = ['Prospects', 'Contacted', 'Responded', 'Follow-up overdue', 'RFQs'];
function pkWire() {
  const desk = $('pdesk'); if (!desk || desk.dataset.kx) return; desk.dataset.kx = '1'; document.body.classList.add('pd');
  // one line at the top: the quick views (All, Never contacted, ...) sit next to the title, the buttons and the tabs
  const h = document.querySelector('.hero'), spacer = h && h.querySelector('.grow'), q = $('quick'); /* the quick views stay in their own row */
  // "Expand all" sits at the right end of the filter line
  const adv = $('advf'); if (adv) adv.insertAdjacentHTML('beforeend', '<button type="button" class="g" id="pkKpiAll">Expand all</button>');
  const sync = () => {
    desk.querySelectorAll('.kpi2[data-kx]').forEach(b => { const o = PKX.has(b.dataset.kx); b.classList.toggle('open', o); b.setAttribute('aria-expanded', o ? 'true' : 'false'); b.title = o ? 'Click to collapse' : 'Click to show the number'; });
    $('pkKpiAll').textContent = PKX_KEYS.every(x => PKX.has(x)) ? 'Collapse all' : 'Expand all';
  };
  const flip = b => { const k = b.dataset.kx; if (PKX.has(k)) PKX.delete(k); else PKX.add(k); sync(); };
  desk.addEventListener('click', e => { const b = e.target.closest('.kpi2[data-kx]'); if (b) flip(b); });
  desk.addEventListener('keydown', e => { const b = e.target.closest && e.target.closest('.kpi2[data-kx]'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); flip(b); } });
  $('pkKpiAll').onclick = () => { const all = PKX_KEYS.every(x => PKX.has(x)); PKX.clear(); if (!all) PKX_KEYS.forEach(x => PKX.add(x)); sync(); };
}
function pkKpis(rows) {
  pkWire();
  let contacted = 0, resp = 0, over = 0, today_ = 0, rfq = 0, quoted = 0, won = 0; const evs = new Set();
  rows.forEach(p => { const f = fl(p), l = lk(p); evs.add(p.Event); if (p.Attempts > 0 || p.Called || p['Mail Sent']) contacted++; if (p.Answered || p['Mail Opened']) resp++; if (f.overdue) over++; if (f.today) today_++; if (p['RFQ Received']) rfq++; quoted += P.quoteInr(p, l); won += P.wonInr(p, l); });
  const n = rows.length, pc = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const k = (cls, lab, val, sub) => { const o = PKX.has(lab); return `<div class="kpi2 ${cls}${o ? ' open' : ''}" data-kx="${esc(lab)}" role="button" tabindex="0" aria-expanded="${o}" title="${o ? 'Click to collapse' : 'Click to show the number'}"><div class="kl">${lab}</div><div class="kv">${val}</div><div class="ks">${sub}</div></div>`; };
  $('pkKpis').innerHTML = k('k-blue', 'Prospects', pnf(n), `from ${pnf(evs.size)} event${evs.size === 1 ? '' : 's'} and webinars`) +
    k('k-lav', 'Contacted', pnf(contacted), `${pc(contacted, n)}% of prospects`) +
    k('k-mint', 'Responded', pnf(resp), `${pc(resp, contacted)}% of those contacted`) +
    k('k-peach', 'Follow-up overdue', pnf(over), `${pnf(today_)} due today`) +
    k('k-pink', 'RFQs', `<span class="w">${pnf(rfq)}</span>`, `${pc(rfq, n)}% · ${quoted ? 'quoted ₹' + C.compact(quoted) : 'nothing quoted'}${won ? ' · won ₹' + C.compact(won) : ''}`);
  $('pkKpiAll').textContent = PKX_KEYS.every(x => PKX.has(x)) ? 'Collapse all' : 'Expand all';
  const tn = $('tabN'); if (tn) tn.textContent = pnf(n);
}
function pkDraw(keep) {
  const box = $('pkList'), rows = pkRows(); PK.rows = rows;
  const old = keep && box.querySelector('.dtable'), pos = old ? [old.scrollTop, old.scrollLeft] : null;
  if (!keep) PK.shown = PSTEP; PK.shown = Math.max(PSTEP, Math.min(PK.shown, rows.length || PSTEP));
  $('pkCnt').textContent = pnf(rows.length) + ' of ' + pnf(S.P.length) + ' prospects';
  if (!rows.length) { box.innerHTML = `<div class="dk-empty">${emptyMessage()}</div>`; return; }
  const part = rows.slice(0, PK.shown);
  const more = rows.length > PK.shown ? `<div class="dk-more" id="pkMore"><button type="button" class="g">Show ${pnf(Math.min(PSTEP, rows.length - PK.shown))} more</button><span class="mut">Showing ${pnf(PK.shown)} of ${pnf(rows.length)}</span></div>` : '';
  if (PK.view === 'cards') box.innerHTML = `<div class="dcards">${part.map(pkCardHTML).join('')}</div>${more}`;
  else box.innerHTML = `<div class="dtable pk"><table><thead><tr>${PK_TH.map(([k, lab, cls]) => k ? `<th class="${cls || ''}${PK.sort.k === k ? ' sorted' : ''}" data-sort="${k}" aria-sort="${PK.sort.k === k ? (PK.sort.d > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button">${lab}${PK.sort.k === k ? (PK.sort.d > 0 ? ' ↑' : ' ↓') : ''}</button></th>` : `<th><span class="thl">${lab}</span></th>`).join('')}</tr></thead><tbody>${part.map(pkRowHTML).join('')}</tbody></table></div>${more}`;
  picHydrate(box); pkWatch();
  const nt = box.querySelector('.dtable'); if (nt && pos) { nt.scrollTop = pos[0]; nt.scrollLeft = pos[1]; }
}
function pkWatch() {
  const m = $('pkMore'); if (!m) return; m.querySelector('button').onclick = pkMore;
  const sc = $('pkList').querySelector('.dtable');
  if (sc) sc.onscroll = () => { if (sc.scrollTop + sc.clientHeight > sc.scrollHeight - 500) pkMore(); };
  else if ('IntersectionObserver' in window) { if (PK.io) PK.io.disconnect(); PK.io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) pkMore(); }, { rootMargin: '600px' }); PK.io.observe(m); }
}
function pkMore() {
  if (!PK.rows || PK.shown >= PK.rows.length) return;
  const from = PK.shown; PK.shown = Math.min(PK.rows.length, PK.shown + PSTEP);
  const host = PK.view === 'cards' ? $('pkList').querySelector('.dcards') : $('pkList').querySelector('tbody'); if (!host) return;
  host.insertAdjacentHTML('beforeend', PK.rows.slice(from, PK.shown).map(PK.view === 'cards' ? pkCardHTML : pkRowHTML).join('')); picHydrate(host);
  const m = $('pkMore'); if (!m) return;
  if (PK.shown >= PK.rows.length) { m.remove(); if (PK.io) PK.io.disconnect(); }
  else { m.querySelector('button').textContent = 'Show ' + pnf(Math.min(PSTEP, PK.rows.length - PK.shown)) + ' more'; m.querySelector('.mut').textContent = 'Showing ' + pnf(PK.shown) + ' of ' + pnf(PK.rows.length); }
}
function pdeskRow(p) {
  const box = $('pkList'); if (!box || !p) return; const el = box.querySelector(`[data-id="${CSS.escape(p.id)}"]`); if (!el) return;
  el.outerHTML = PK.view === 'cards' ? pkCardHTML(p) : pkRowHTML(p); picHydrate(box);
}
function pkSetView(v) {
  PK.view = v; ls.set('crm_pview', v); $('sheetBox').hidden = v !== 'sheet'; $('pkList').hidden = v === 'sheet';
  $('pkView').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'sheet') { S.rowMeasured = false; layoutGrid(); } else pkDraw();
}
function pkInit() {
  if (PK.inited) return; PK.inited = true;
  $('pkView').onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.v !== PK.view) pkSetView(b.dataset.v); };
  $('pkView').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === PK.view));
  $('sheetBox').hidden = PK.view !== 'sheet'; $('pkList').hidden = PK.view === 'sheet';
  $('pkList').addEventListener('click', e => {
    const th = e.target.closest('th[data-sort]'); if (th) { const k = th.dataset.sort; PK.sort = { k, d: PK.sort.k === k ? -PK.sort.d : ['name', 'owner', 'next'].includes(k) ? 1 : -1 }; pkDraw(); return; }
    if (e.target.closest('[data-act=clear]')) { $('rstBtn').click(); return; }
    const r = e.target.closest('[data-id]'); if (!r) return;
    if (e.target.closest('[data-log]')) { openLog(r.dataset.id); return; }
    if (e.target.closest('[data-conv]')) { openConvert(r.dataset.id); return; }
    if (e.target.closest('button, select, input')) return;
    e.preventDefault(); openForm(r.dataset.id);
  });
  $('dlg').addEventListener('close', () => { if (S.tab === 'grid' && PK.view !== 'sheet') picLoadIndex().then(() => pkDraw(true)); });
  picLoadIndex().then(() => { if (S.tab === 'grid' && PK.view !== 'sheet') pkDraw(true); });
}
// called by renderBody: true when Table or Cards drew the list (the Sheet is then left alone)
function pdeskRender(keep) {
  if (!S.user || !$('pkList')) return false;
  pkInit(); pkKpis(currentRows());
  if (PK.view === 'sheet') return false;
  pkDraw(keep); return true;
}
function pdeskTab(t) {
  document.body.dataset.tab = t; // lets the style sheet show the quick views and "Expand all" on the Prospects tab only
  $('heroTitle').textContent = { grid: 'Prospect Desk', evt: 'Events & webinars', rep: 'Reports', io: 'Import / Export', adm: 'Admin' }[t] || 'Prospect Desk';
  $('advf').hidden = t === 'adm'; $('chips').hidden = t === 'adm';
}
