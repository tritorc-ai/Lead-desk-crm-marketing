/* Event & webinar prospects (pre-CRM): sign-in check, data, filters, quick views and the sheet grid. */
'use strict';
const C = CRM, P = CRMP, $ = id => document.getElementById(id), FM = P.FMAP;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const addDays = (s, k) => { const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10) + k)); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* blocked */ } } };
const S = { tok: '', user: null, M: null, P: [], by: new Map(), E: [], rev: 0, links: {}, f: {}, from: '', to: '', q: '', colF: {}, sortK: 'Captured On', sortD: -1, PS: 'all', hidden: new Set(), sel: null, editing: null, pop: null, tab: 'grid', quick: '' };
const HAY = new WeakMap(), FLG = new WeakMap();
const canA = () => ['admin', 'marketing', 'events'].includes(S.user.role), canB = () => canA() || S.user.role === 'sales';

const toMarketing = () => { sessionStorage.setItem('crm_goto', 'grid'); location.href = '/'; };
document.addEventListener('click', ev => { if (ev.target.closest && ev.target.closest('a.sw')) sessionStorage.setItem('crm_goto', 'grid'); });
const topHost = () => document.querySelector('dialog[open]') || document.body;
function toast(msg, kind) {
  const host = topHost(); let box = host.querySelector(':scope > .toastbox');
  if (!box) { box = document.createElement('div'); box.className = 'toastbox'; host.appendChild(box); }
  const t = document.createElement('div'); t.className = 'toast ' + (kind || ''); t.textContent = msg; box.appendChild(t);
  setTimeout(() => t.remove(), kind === 'bad' || kind === 'warn' ? 7000 : 2800);
}
window.addEventListener('error', e => { if (S.user) toast('Unexpected problem: ' + e.message, 'bad'); });
window.addEventListener('unhandledrejection', e => { if (S.user && e.reason && e.reason.message !== 'session') toast(e.reason.message || String(e.reason), 'bad'); });
async function api(path, method, body) {
  const r = await fetch(path, { method: method || 'GET', headers: { 'Content-Type': 'application/json', 'x-token': S.tok }, body: body ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch (e) { /* empty */ }
  if (r.status === 401 && S.tok) { localStorage.removeItem('crm_tok'); location.replace('/'); throw new Error('session'); }
  if (!r.ok) throw Object.assign(new Error((j && j.error) || 'Error ' + r.status), { status: r.status });
  return j;
}
function fatal(title, text) { $('boot').hidden = true; $('fatal').hidden = false; $('fatal').innerHTML = '<div><b>' + esc(title) + '</b>' + esc(text) + '</div>'; }

async function boot() {
  try { const r = await fetch('/api/ping'); if (!r.ok) throw 0; } catch (e) { return fatal('Cannot reach the CRM server', 'Open this page from the address of the computer that runs the CRM, for example http://192.168.1.10:3000/events.html'); }
  S.tok = localStorage.getItem('crm_tok') || ''; if (!S.tok) { location.replace('/'); return; }
  try {
    const me = await api('/api/me'); if (me.user.mustChange) { location.replace('/'); return; }
    S.user = me.user; S.roles = me.roles;
    const pm = await api('/api/p/me'); S.M = pm.masters; S.E = pm.events; S.links = pm.links; S.rev = pm.rev;
    S.P = await api('/api/p/prospects'); S.by = new Map(S.P.map(p => [p.id, p]));
    init();
  } catch (e) { if (e.message !== 'session') fatal('Could not load the prospects', e.message); }
}
function saveState() {
  try { sessionStorage.setItem('crm_pstate', JSON.stringify({ u: S.user && S.user.id, f: Object.fromEntries(Object.entries(S.f).map(([k, v]) => [k, [...v]])), from: S.from, to: S.to, q: S.q, tab: S.tab, quick: S.quick, sortK: S.sortK, sortD: S.sortD })); } catch (e) { /* blocked */ }
}
function loadState() {
  try {
    const j = JSON.parse(sessionStorage.getItem('crm_pstate') || 'null'); if (!j || j.u !== S.user.id) return null;
    const f = {}; Object.entries(j.f || {}).forEach(([k, v]) => { if (Array.isArray(v) && v.length && FILTERS.some(F => F.id === k)) f[k] = new Set(v.map(String)); });
    const dt = x => (/^\d{4}-\d\d-\d\d$/.test(x) ? x : '');
    return { f, from: dt(j.from), to: dt(j.to), q: String(j.q || ''), tab: ['grid', 'evt', 'rep', 'io', 'adm'].includes(j.tab) ? j.tab : 'grid', quick: QUICK.some(x => x[0] === j.quick) ? j.quick : '', sortK: j.sortK, sortD: j.sortD === 1 ? 1 : -1 };
  } catch (e) { return null; }
}
function init() {
  $('boot').hidden = true; $('app').hidden = false;
  const u = S.user; $('umBtn').textContent = u.name + ' · ' + u.role + ' ▾'; $('admTab').hidden = !['admin', 'marketing'].includes(u.role); $('newBtn').hidden = !canA();
  S.PS = ['100', '250', '500', '1000', 'all'].includes(ls.get('crm_pps')) ? ls.get('crm_pps') : 'all'; $('pgSize').value = S.PS;
  S.cols = buildCols(); loadView();
  const st = loadState(); if (st) { S.f = st.f; S.from = st.from; S.to = st.to; S.q = st.q; S.quick = st.quick; if (st.sortK && colOf(st.sortK)) { S.sortK = st.sortK; S.sortD = st.sortD; } }
  buildFilterBar(); $('fq').value = S.q; $('fFrom').value = S.from; $('fTo').value = S.to; refreshFilterUI(); layoutGrid(); showTab(st ? st.tab : 'grid');
  $('gridHelp').textContent = 'Click a cell to select it, double-click or press Enter to edit; ticks toggle with one click. "Log" records a call, email, meeting or visit; "Open" shows the full form. ' + ({ admin: 'You can edit every column.', marketing: 'You can edit every column.', events: 'You can edit every column.', sales: 'You can update the follow-up columns (amber).', viewer: 'Read-only access.' }[u.role] || '');
  clearInterval(S.poll); S.poll = setInterval(sync, 30000);
  window.openFromHash = () => { // deep links from a reminder: #p=<prospect> or #q=never&event=<name>
    const m = /^#p=(.+)$/.exec(location.hash), q = /^#q=([a-z]+)(?:&event=(.+))?$/.exec(location.hash);
    if (m && S.by.get(m[1])) { history.replaceState(null, '', location.pathname); showTab('grid'); openForm(m[1]); }
    else if (q) { history.replaceState(null, '', location.pathname); S.f = q[2] ? { Event: new Set([decodeURIComponent(q[2])]) } : {}; S.quick = q[1]; S.from = S.to = S.q = ''; showTab('grid'); filtersChanged(); }
  };
  window.openFromHash();
  if (window.startReminders) startReminders();
  startAsk();
  picLoadIndex();
}
async function sync() {
  if (!S.user || S.editing || $('dlg').open || S.pop) return;
  try {
    const r = await api('/api/p/sync?since=' + S.rev); $('live').className = ''; $('live').textContent = '● Live';
    let ch = r.prospects.length || r.deleted.length;
    r.prospects.forEach(p => { const i = S.P.findIndex(x => x.id === p.id); if (i < 0) S.P.push(p); else S.P[i] = p; S.by.set(p.id, p); });
    if (r.deleted.length) { const d = new Set(r.deleted); S.P = S.P.filter(p => !d.has(p.id)); r.deleted.forEach(id => S.by.delete(id)); }
    if (JSON.stringify(r.links) !== JSON.stringify(S.links)) { S.links = r.links; ch = 1; }
    if (JSON.stringify(r.events) !== JSON.stringify(S.E)) { S.E = r.events; ch = 1; }
    S.M = r.masters; S.rev = r.rev;
    if (r.count !== S.P.length) { S.P = await api('/api/p/prospects'); S.by = new Map(S.P.map(p => [p.id, p])); ch = 1; }
    if (ch) renderCurrent(true);
  } catch (e) { $('live').className = 'off'; $('live').textContent = '● Offline'; }
}
function upsert(p) { const i = S.P.findIndex(x => x.id === p.id); if (i < 0) S.P.push(p); else S.P[i] = p; S.by.set(p.id, p); }

// ---------------------------------------------------------------- popovers (same as the Marketing CRM)
function closePop() { if (S.pop) { const p = S.pop; S.pop = null; p.el.remove(); if (p.onClose) p.onClose(); } }
function popover(anchor, build, onClose) {
  closePop(); const el = document.createElement('div'); el.className = 'pop'; build(el); topHost().appendChild(el);
  const r = anchor.getBoundingClientRect(); let x = Math.min(r.left, innerWidth - el.offsetWidth - 8), y = r.bottom + 3;
  if (y + el.offsetHeight > innerHeight - 8) y = Math.max(8, r.top - el.offsetHeight - 3);
  el.style.left = Math.max(8, x) + 'px'; el.style.top = y + 'px'; S.pop = { el, anchor, onClose };
  const si = el.querySelector('.ps input'); if (si) si.focus();
}
document.addEventListener('mousedown', e => { if (S.pop && !S.pop.el.contains(e.target) && !S.pop.anchor.contains(e.target)) closePop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && S.pop) { e.preventDefault(); e.stopPropagation(); closePop(); } }, true);
function checklist(el, o) {
  el.innerHTML = (o.opts.length > 8 ? '<div class="ps"><input type="search" placeholder="Search…"></div>' : '') + '<div class="pl"></div>' + (o.single ? '' : '<div class="pf"><button type="button" class="g" data-a="all">Select all</button><button type="button" class="g" data-a="none">Clear</button></div>');
  const pl = el.querySelector('.pl'), si = el.querySelector('.ps input');
  const draw = () => { const q = si ? si.value.toLowerCase() : ''; pl.innerHTML = o.opts.filter(x => !q || String(x.label || x.v).toLowerCase().includes(q)).map(x => `<label title="${esc(x.title || '')}"><input type="${o.single ? 'radio' : 'checkbox'}" value="${esc(x.v)}" ${o.sel.has(x.v) ? 'checked' : ''}>${esc(x.label || x.v)}${x.n != null ? `<span class="n">${x.n}</span>` : ''}</label>`).join('') || '<div class="empty" style="padding:10px">Nothing matches</div>'; };
  draw(); if (si) si.oninput = draw;
  pl.onchange = e => { const v = e.target.value; if (o.single) o.sel.clear(); if (e.target.checked) o.sel.add(v); else o.sel.delete(v); o.onChange(o.sel); if (o.single) closePop(); };
  el.querySelectorAll('.pf button').forEach(b => (b.onclick = () => { if (b.dataset.a === 'all') o.opts.forEach(x => o.sel.add(x.v)); else o.sel.clear(); o.onChange(o.sel); draw(); }));
}

// ---------------------------------------------------------------- what is due: calculated per prospect
function fl(p) {
  let f = FLG.get(p); if (f) return f; const td = today(), act = P.isActive(p), nf = p['Next Follow-up'];
  f = { never: act && !p.Called && !p['Mail Sent'] && !p.Attempts, overdue: !!(act && nf && nf < td), today: act && nf === td, week: !!(act && nf && nf >= td && nf <= addDays(td, 7)), act };
  FLG.set(p, f); return f;
}
const lk = p => S.links[p.id] || null;
const QUICK = [['', 'All', () => true], ['never', 'Never contacted', p => fl(p).never], ['overdue', 'Follow-up overdue', p => fl(p).overdue], ['today', 'Due today', p => fl(p).today], ['week', 'Due in 7 days', p => fl(p).week],
  ['hot', 'Hot', p => p.Priority === 'Hot' && fl(p).act], ['visit', 'Visits planned', p => ['To plan', 'Scheduled'].includes(p['Visit Status']) && fl(p).act], ['rfq', 'RFQs', p => p['RFQ Received']], ['crm', 'Already in Marketing CRM', p => p['Known In CRM'] > 0]];

// ---------------------------------------------------------------- filters
const MONOPTS = C.FYMON.map(m => ({ v: pad(m), label: C.MON[m - 1] }));
const fld = (id, lab, o) => (typeof lab === 'object' ? Object.assign({ id, lab: id }, lab) : Object.assign({ id, lab: lab || id }, o || {}));
const yn = b => (b ? 'Yes' : 'No');
const FILTERS = [
  fld('Event', 'Event / webinar', { pri: 1 }), fld('Source Type', 'Type', { pri: 1 }), fld('FY', 'Financial year', { get: p => [p.FY], sort: 'desc', pri: 1, dateOnly: 1 }),
  fld('mon', 'Month', { get: p => [(p.Month || '').slice(5)], fixed: MONOPTS, pri: 1, dateOnly: 1 }),
  fld('Stage', 'Stage', { pri: 1, fixed: P.STAGES.map(v => ({ v })) }), fld('Owner', 'Follow-up owner', { pri: 1 }), fld('Priority', 'Priority', { pri: 1, fixed: ['Hot', 'Warm', 'Cold'].map(v => ({ v })) }), fld('Country', 'Country', { pri: 1 }),
  fld('Visit Status'), fld('Company Size'), fld('Worth Doing Business With', 'Worth doing business with'), fld('Possible Distributor'), fld('Purchase Timeline'), fld('Sector'), fld('Captured By'), fld('Customer Type'), fld('Existing Customer', 'Existing customer'), fld('Not Interested Reason', 'Reason not interested'),
  ...[['called', 'Called?', p => yn(p.Called)], ['answered', 'Answered?', p => yn(p.Answered)], ['sent', 'Mail sent?', p => yn(p['Mail Sent'])], ['opened', 'Mail opened?', p => yn(p['Mail Opened'])], ['meeting', 'Meeting set?', p => yn(p['Meeting Set'])],
    ['rfq', 'RFQ received?', p => yn(p['RFQ Received'])], ['incrm', 'In Marketing CRM?', p => yn(p['Known In CRM'] > 0)], ['never', 'Never contacted?', p => yn(fl(p).never)], ['overdue', 'Overdue?', p => yn(fl(p).overdue)]]
    .map(([id, lab, g]) => fld(id, lab, { get: p => [g(p)], fixed: [{ v: 'Yes' }, { v: 'No' }] })),
];
const fvals = (F, p) => { let a = F.get ? F.get(p) : [p[F.id]]; a = a.map(v => (v === '' || v == null ? '(blank)' : String(v))); return a.length ? a : ['(blank)']; };
function hay(p) { let h = HAY.get(p); if (!h) { h = Object.keys(p).filter(k => k[0] !== '_' && k !== 'Log').map(k => p[k]).concat((p.Log || []).map(x => x.note)).join('\u0001').toLowerCase(); HAY.set(p, h); } return h; }
function pass(p, skip, rep, noQuick) {
  for (const F of FILTERS) { if (F.id === skip || (rep && F.dateOnly)) continue; const s = S.f[F.id]; if (s && s.size && !fvals(F, p).some(v => s.has(v))) return false; }
  if (!rep) { if (S.from && p['Captured On'] < S.from) return false; if (S.to && p['Captured On'] > S.to) return false; }
  if (S.q && !hay(p).includes(S.q)) return false;
  if (!rep && !noQuick && S.quick) { const q = QUICK.find(x => x[0] === S.quick); if (q && !q[2](p)) return false; }
  return true;
}
const view = rep => S.P.filter(p => pass(p, null, rep));
function buildFilterBar() {
  const bar = $('fbar'), more = $('moreRow'), btn = F => `<button class="fb" data-f="${esc(F.id)}">${esc(F.lab)}</button>`;
  bar.innerHTML = FILTERS.filter(F => F.pri).map(btn).join('') + '<button class="fb" id="moreBtn">More filters ▾</button><input type="search" id="fq" placeholder="Search names, companies…" size="24"><button class="fb" id="rstBtn">Reset</button>';
  more.innerHTML = FILTERS.filter(F => !F.pri).map(btn).join('') + '<span class="mut">Captured between</span><input type="date" id="fFrom" title="From"><input type="date" id="fTo" title="To">';
  document.querySelectorAll('#fbar .fb[data-f], #moreRow .fb[data-f]').forEach(b => (b.onclick = () => openFilter(b)));
  $('moreBtn').onclick = () => { more.hidden = !more.hidden; $('moreBtn').textContent = more.hidden ? 'More filters ▾' : 'Fewer filters ▴'; };
  $('fq').oninput = e => { clearTimeout(S.qt); S.qt = setTimeout(() => { S.q = e.target.value.trim().toLowerCase(); filtersChanged(); }, 250); };
  $('fFrom').onchange = e => { S.from = e.target.value; filtersChanged(); }; $('fTo').onchange = e => { S.to = e.target.value; filtersChanged(); };
  $('rstBtn').onclick = () => { S.f = {}; S.from = S.to = S.q = S.quick = ''; S.colF = {}; $('fq').value = ''; $('fFrom').value = $('fTo').value = ''; filtersChanged(); };
}
function openFilter(b) {
  const F = FILTERS.find(x => x.id === b.dataset.f), rep = S.tab === 'rep', cnt = {};
  S.P.forEach(p => { if (pass(p, F.id, rep)) fvals(F, p).forEach(v => (cnt[v] = (cnt[v] || 0) + 1)); });
  let opts; if (F.fixed) opts = F.fixed.map(o => Object.assign({ n: cnt[o.v] || 0 }, o));
  else { const all = new Set([...Object.keys(cnt), ...(S.f[F.id] || [])]); opts = [...all].map(v => ({ v, n: cnt[v] || 0 })); if (F.sort === 'desc') opts.sort((a, b) => (a.v < b.v ? 1 : -1)); else opts.sort((a, b) => (a.v === '(blank)') - (b.v === '(blank)') || b.n - a.n || (a.v < b.v ? -1 : 1)); }
  if (!S.f[F.id]) S.f[F.id] = new Set();
  popover(b, el => checklist(el, { opts, sel: S.f[F.id], onChange: () => filtersChanged() }), () => { if (S.f[F.id] && !S.f[F.id].size) delete S.f[F.id]; });
}
function filtersChanged() { saveState(); refreshFilterUI(); renderCurrent(); }
function refreshFilterUI() {
  const rep = S.tab === 'rep';
  document.querySelectorAll('.fb[data-f]').forEach(b => {
    const F = FILTERS.find(x => x.id === b.dataset.f), s = S.f[F.id], n = s ? s.size : 0;
    b.textContent = F.lab + (n ? ' (' + n + ')' : ''); b.classList.toggle('on', n > 0); b.classList.toggle('dis', rep && !!F.dateOnly); b.title = rep && F.dateOnly ? 'The Reports tab has its own period selector' : '';
  });
  const chips = [];
  FILTERS.forEach(F => { const s = S.f[F.id]; if (s && s.size && !(rep && F.dateOnly)) chips.push([F.lab + ': ' + [...s].slice(0, 3).join(', ') + (s.size > 3 ? ' +' + (s.size - 3) : ''), () => { delete S.f[F.id]; }]); });
  if (S.from || S.to) chips.push(['Captured: ' + (S.from ? C.fmtDate(S.from) : '…') + ' to ' + (S.to ? C.fmtDate(S.to) : '…'), () => { S.from = S.to = ''; $('fFrom').value = $('fTo').value = ''; }]);
  if (S.q) chips.push(['Search: ' + S.q, () => { S.q = ''; $('fq').value = ''; }]);
  if (S.quick && !rep) chips.push(['View: ' + QUICK.find(x => x[0] === S.quick)[1], () => { S.quick = ''; }]);
  const nc = Object.values(S.colF).filter(Boolean).length; if (nc && !rep) chips.push([nc + ' column filter' + (nc > 1 ? 's' : ''), () => { S.colF = {}; layoutGrid(); }]);
  $('chips').innerHTML = chips.map((c, i) => `<span class="chip">${esc(c[0])}<button data-i="${i}" title="Remove">✕</button></span>`).join('');
  $('chips').onclick = e => { const b = e.target.closest('button'); if (!b) return; chips[+b.dataset.i][1](); filtersChanged(); };
  drawQuick();
}
function drawQuick() {
  if (S.tab !== 'grid') return; const base = S.P.filter(p => pass(p, null, false, true));
  const QSHORT = { overdue: 'Overdue', visit: 'Visits', crm: 'In Marketing CRM' }; // shorter names so the whole top of the page fits on one line; the full name shows when you hover
  $('quick').innerHTML = QUICK.map(([id, lab, f]) => `<button class="${S.quick === id ? 'on' : ''}" data-q="${id}"${QSHORT[id] ? ` title="${lab}"` : ''}>${QSHORT[id] || lab} <b>${id ? base.filter(f).length : base.length}</b></button>`).join('');
  $('quick').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.quick = b.dataset.q; filtersChanged(); };
}

// ---------------------------------------------------------------- columns
function buildCols() {
  const cols = [{ k: 'Prospect No', lab: 'Prospect No.', t: 'a', g: '0', sk: 1, w: 150, fixed: 1, f: FM['Prospect No'] }, { k: 'Captured On', lab: 'Captured', t: 'd', g: 'A', sk: 1, w: 140, fixed: 1, f: FM['Captured On'] }];
  const order = ['Event', 'Source Type', 'Name', 'Company Name', 'Designation', 'Email', 'Contact No', 'Country', 'Location', 'Sector', 'Customer Type', 'Existing Customer', 'Captured By', 'Interest',
    'Owner', 'Stage', 'Priority', 'Next Follow-up', 'Called', 'Answered', 'Mail Sent', 'Mail Opened', 'Meeting Set', 'Meeting On', 'Meeting Location/Link', 'Company Size', 'Possible Distributor', 'Other Verticals', 'Worth Doing Business With', 'Key Account Name', 'Purchase Timeline', 'Visit Status', 'Visit Date', 'Who Goes', 'Visit Purpose', 'Visit Outcome', 'Requirement', 'Comment', 'Not Interested Reason',
    'RFQ Received', 'RFQ Date', 'RFQ Lead No', 'Quotation Sent', 'Quotation Value', 'Revenue Generated', 'Onsite Revenue', 'FY', 'Attempts', 'Last Contact', 'Days Since Contact', 'Last Outcome', 'First Contact', 'Days to First Contact', 'Known In CRM', 'Known Lead No', 'Linked Status', 'Linked Quote', 'Linked Revenue'];
  order.forEach(k => { const f = FM[k]; cols.push({ k, lab: k === 'Days Since Contact' ? 'Days since contact' : k === 'Linked Status' ? 'RFQ status (Marketing CRM)' : k === 'Linked Quote' ? 'RFQ quoted (₹)' : k === 'Linked Revenue' ? 'RFQ won (₹)' : k, t: f ? f.t : 'a', g: f ? f.g : '0', f, virt: !f }); });
  let left = ACTW; cols.filter(c => c.fixed).forEach(c => { c.left = left; left += c.w; }); cols.filter(c => c.fixed).slice(-1)[0].last = 1; S.stickyW = left;
  return cols;
}
const colOf = k => S.cols.find(c => c.k === k);
const PRESETS = {
  work: () => ['Event', 'Name', 'Company Name', 'Country', 'Stage', 'Priority', 'Owner', 'Next Follow-up', 'Called', 'Answered', 'Mail Sent', 'Mail Opened', 'Meeting Set', 'Attempts', 'Last Contact', 'Days Since Contact', 'RFQ Received', 'RFQ Lead No', 'Known In CRM', 'Comment'],
  details: () => S.cols.filter(c => c.g === 'A').map(c => c.k),
  followup: () => ['Event', 'Name', 'Company Name', ...S.cols.filter(c => c.g === 'B').map(c => c.k), 'Attempts', 'Last Contact', 'Days Since Contact', 'Linked Status'],
  all: () => S.cols.map(c => c.k),
};
function setPreset(n) { const keep = new Set(PRESETS[n]()); S.hidden = new Set(S.cols.filter(c => !c.fixed && !keep.has(c.k)).map(c => c.k)); ls.set('crm_pcols_' + S.user.id, JSON.stringify([...S.hidden])); layoutGrid(); }
function loadView() {
  const saved = ls.get('crm_pcols_' + S.user.id); if (saved) { try { S.hidden = new Set(JSON.parse(saved)); return; } catch (e) { /* default */ } }
  const keep = new Set(PRESETS[S.user.role === 'sales' ? 'followup' : 'work']()); S.hidden = new Set(S.cols.filter(c => !c.fixed && !keep.has(c.k)).map(c => c.k));
}
$('colBtn').onclick = e => popover(e.currentTarget, el => {
  el.style.minWidth = '260px';
  el.innerHTML = '<div class="pf" style="border-top:0;border-bottom:1px solid var(--line);flex-wrap:wrap"><button class="g" data-p="work">Follow-up work</button><button class="g" data-p="details">Captured details</button><button class="g" data-p="followup">All follow-up</button><button class="g" data-p="all">All</button></div><div class="pl"></div>';
  const pl = el.querySelector('.pl');
  pl.innerHTML = S.cols.filter(c => !c.fixed).map(c => `<label><input type="checkbox" data-k="${esc(c.k)}" ${S.hidden.has(c.k) ? '' : 'checked'}><span style="border-left:3px solid ${c.g === 'A' ? 'var(--a)' : c.g === 'B' ? 'var(--b)' : '#8896a8'};padding-left:6px">${esc(c.lab)}</span></label>`).join('');
  pl.onchange = ev => { const k = ev.target.dataset.k; if (ev.target.checked) S.hidden.delete(k); else S.hidden.add(k); ls.set('crm_pcols_' + S.user.id, JSON.stringify([...S.hidden])); layoutGrid(); };
  el.querySelectorAll('[data-p]').forEach(b => (b.onclick = () => { setPreset(b.dataset.p); closePop(); }));
});

// ---------------------------------------------------------------- the sheet
function canEditCol(c) { const f = c.f; if (!f || f.t === 'a' || f.ro) return false; return f.g === 'A' ? canA() : f.g === 'B' ? canB() : false; }
const NUMC = new Set(['Quotation Value', 'Revenue Generated', 'Onsite Revenue', 'Attempts', 'Days Since Contact', 'Days to First Contact', 'Known In CRM', 'Linked Quote', 'Linked Revenue']);
function cellVal(p, c) {
  switch (c.k) {
    case 'Days Since Contact': return p['Last Contact'] ? C.dd(p['Last Contact'], today()) : '';
    case 'Linked Status': { const l = lk(p); return l ? (l.exists ? l.disposition || 'Open' : 'lead deleted') : ''; }
    case 'Linked Quote': { const l = lk(p); return l && l.quote ? l.quote : ''; }
    case 'Linked Revenue': { const l = lk(p); return l && l.revenue ? l.revenue : ''; }
    default: return p[c.k];
  }
}
function dispVal(p, c) {
  const v = cellVal(p, c); if (v == null || v === '' || v === false) return '';
  if (c.t === 'b') return '✔'; if (c.t === 'd') return C.fmtDate(v);
  if (c.k === 'Known In CRM') return v ? String(v) : '';
  if (c.k === 'Attempts') return v ? String(v) : '';
  if (c.f && c.f.t === 'n' || c.k === 'Linked Quote' || c.k === 'Linked Revenue') return C.inr(v);
  return String(v);
}
function cellHTML(p, c) {
  const ed = canEditCol(c), t = c.f ? c.f.t : 'a', cls = ['c']; if (c.sk) cls.push('sk'); if (c.last) cls.push('last'); cls.push(ed ? 'ed' : 'ro'); if (t === 's') cls.push('dd'); if (t === 'a') cls.push('au'); if (NUMC.has(c.k)) cls.push('num');
  const f = fl(p); if (c.k === 'Next Follow-up' && p['Next Follow-up']) { if (f.overdue) cls.push('od'); else if (f.today) cls.push('dt'); }
  const st = c.sk ? ` style="left:${c.left}px;min-width:${c.w}px;max-width:${c.w}px"` : '', v = dispVal(p, c), rfqBox = c.k === 'RFQ Received' && canA() && !p['RFQ Lead Id'];
  return `<td class="${cls.join(' ')}" data-k="${esc(c.k)}"${st}${t === 'x' || v.length > 40 ? ` title="${esc(p[c.k])}"` : ''}>${t === 'b' ? `<input type="checkbox" class="ck" ${p[c.k] ? 'checked' : ''} ${ed || rfqBox ? '' : 'disabled'}${rfqBox ? ' title="Click to create the RFQ in the Marketing CRM"' : ''}>` : chipHTML(c.k, v)}</td>`;
}
const ACTW = 170; // width of the first column: the Excel-style row number (44px) plus the "Open" and "Log" links
const RS = { set: new Set(), anc: null }; // rows selected as whole rows (Sheet view), and the row a Shift-range grows from
const rowCls = id => { const c = (RS.set.has(id) ? ' rsel' : '') + (S.sel && S.sel.id === id ? ' cur' : ''); return c ? ` class="${c.trim()}"` : ''; };
const rowHTML = p => `<tr data-id="${p.id}"${rowCls(p.id)}><td class="sk rn1" style="left:0;min-width:${ACTW}px;max-width:${ACTW}px;padding:0 6px 0 50px;white-space:nowrap"><span class="rn" title="Click to select this row. Drag down to select several. Shift+click for a range, Ctrl+click to add or remove one.">${(S.rix && S.rix.get(p.id)) || ''}</span><a href="#" class="ed" data-act="open" title="Open the full form for this prospect">Open</a> ${canB() ? '<a href="#" class="ed" data-act="log" title="Log a call, email, meeting or visit">Log</a>' : ''}</td>${S.vis.map(c => cellHTML(p, c)).join('')}</tr>`;
function layoutGrid() {
  S.vis = S.cols.filter(c => c.fixed || !S.hidden.has(c.k));
  const scroll = S.vis.filter(c => !c.fixed), gcls = g => (g === 'A' ? 'ga' : g === 'B' ? 'gb' : 'g0'), glab = g => (g === 'A' ? 'Captured at the event / webinar' : g === 'B' ? 'Follow-up work' : 'Calculated');
  let band = '<th class="sk g0 last" colspan="3" style="left:0">Prospect</th>', i = 0;
  while (i < scroll.length) { let j = i; while (j < scroll.length && scroll[j].g === scroll[i].g) j++; band += `<th class="${gcls(scroll[i].g)}" colspan="${j - i}">${glab(scroll[i].g)}</th>`; i = j; }
  const th = c => `<th class="${gcls(c.g)}${c.sk ? ' sk' : ''}${c.last ? ' last' : ''}" data-k="${esc(c.k)}"${c.sk ? ` style="left:${c.left}px;min-width:${c.w}px;max-width:${c.w}px"` : ''}>${esc(c.lab)}${S.sortK === c.k ? (S.sortD > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  const flt = c => `<th class="${c.sk ? 'sk' : ''}${c.last ? ' last' : ''}"${c.sk ? ` style="left:${c.left}px"` : ''}><input data-fk="${esc(c.k)}" value="${esc(S.colF[c.k] || '')}" placeholder="filter"></th>`;
  $('gwrap').innerHTML = `<table class="sheet"><thead><tr class="band">${band}</tr><tr class="hd"><th class="sk" style="left:0;min-width:${ACTW}px"></th>${S.vis.map(th).join('')}</tr><tr class="fl"><th class="sk" style="left:0"></th>${S.vis.map(flt).join('')}</tr></thead><tbody id="gb"></tbody></table>`;
  S.rowMeasured = false; applyColFilterVisibility(); renderBody(true);
}
function sortRows(d) {
  const k = S.sortK, dir = S.sortD, c = colOf(k), num = NUMC.has(k);
  const key = p => { const v = c && c.virt ? cellVal(p, c) : p[k]; return v == null || v === '' ? null : num ? +v : String(v).toLowerCase(); };
  d.sort((a, b) => { const x = key(a), y = key(b); if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * dir; });
}
function currentRows() {
  let d = view(); const cf = Object.entries(S.colF).filter(e => e[1]);
  if (cf.length) d = d.filter(p => cf.every(([k, q]) => dispVal(p, colOf(k)).toLowerCase().includes(q) || String(p[k] ?? '').toLowerCase().includes(q)));
  sortRows(d); return d;
}
const BUF = 25;
function emptyMessage() {
  if (S.P.length) return `<b>No prospects match the filters at the top.</b><br>${S.P.length.toLocaleString()} prospects exist; the filters, quick view, search or column boxes hide them all.<br><button data-act="clear" style="margin-top:10px">Show all prospects</button>`;
  return '<b>No prospects yet.</b><br>Add the events and webinars first (Events &amp; webinars tab), then import your follow-up sheets (Import / Export tab) or add people one by one.';
}
function renderBody(keep) {
  if (window.pdeskRender && pdeskRender(keep)) return; // Table and Cards views draw themselves (pdesk.js); only the Sheet goes on below
  if (!$('gb')) return; const d = currentRows(), n = d.length, per = S.PS === 'all' ? Math.max(1, n) : +S.PS, pages = Math.max(1, Math.ceil(n / per)); S.page = Math.min(S.page || 0, pages - 1);
  S.rows = d; S.slice = d.slice(S.page * per, S.page * per + per); S.rix = new Map(d.map((p, i) => [p.id, i + 1])); const all = S.PS === 'all';
  $('cnt').textContent = n.toLocaleString() + ' of ' + S.P.length.toLocaleString() + ' prospects' + (all && n > 100 ? ' · scroll to see all' : '');
  $('pgl').textContent = all ? '' : 'Page ' + (S.page + 1) + ' of ' + pages; $('pPrev').hidden = $('pNext').hidden = all; $('pPrev').disabled = S.page === 0; $('pNext').disabled = S.page >= pages - 1;
  if (!keep) { $('gwrap').scrollTop = 0; S.sel = null; RS.set.clear(); RS.anc = null; } S.win = null; renderWindow(true);
}
function renderWindow(force) {
  const gb = $('gb'), w = $('gwrap'); if (!gb) return; const rows = S.slice || [], n = rows.length, H = S.rowH || 27, head = S.headH || 79, ncol = S.vis.length + 1;
  if (!n) { gb.innerHTML = `<tr><td colspan="${ncol}" class="empty">${emptyMessage()}</td></tr>`; S.win = null; return; }
  const vf = Math.max(0, Math.floor(w.scrollTop / H)), vl = Math.min(n, Math.ceil((w.scrollTop + w.clientHeight - head) / H));
  if (!force && S.win && vf >= S.win[0] && vl <= S.win[1]) return;
  const a = Math.max(0, vf - BUF), b = Math.min(n, Math.max(vl, vf + 1) + BUF), sp = h => (h > 0 ? `<tr class="sp"><td colspan="${ncol}" style="height:${h}px"></td></tr>` : '');
  gb.innerHTML = sp(a * H) + rows.slice(a, b).map(rowHTML).join('') + sp((n - b) * H); S.win = [a, b];
  if (S.sel) { const tr = gb.querySelector(`tr[data-id="${S.sel.id}"]`), td = tr && [...tr.children].find(x => x.dataset.k === S.sel.k); if (td) td.classList.add('sel'); }
  if (!S.rowMeasured) { const tr = gb.querySelector('tr[data-id]'), th = w.querySelector('thead'); if (tr && th) { const h = tr.getBoundingClientRect().height; S.headH = th.getBoundingClientRect().height; S.rowMeasured = true; if (Math.abs(h - H) > 0.3) { S.rowH = h; renderWindow(true); } } }
}
$('gwrap').addEventListener('scroll', () => { if (S.editing || S.pop || S.raf) return; S.raf = requestAnimationFrame(() => { S.raf = 0; renderWindow(false); }); }, { passive: true });
$('pPrev').onclick = () => { S.page = Math.max(0, (S.page || 0) - 1); renderBody(); }; $('pNext').onclick = () => { S.page = (S.page || 0) + 1; renderBody(); };
$('pgSize').onchange = e => { S.PS = e.target.value; ls.set('crm_pps', S.PS); S.page = 0; renderBody(); };
function renderCurrent(keep) { if (S.tab === 'grid') { drawQuick(); renderBody(keep); } else if (S.tab === 'evt') renderEvents(); else if (S.tab === 'rep') renderPReports(); else if (S.tab === 'io') renderIO(); }
function rerenderRow(p, k) {
  if (window.pdeskRow) pdeskRow(p);
  const tr = $('gb') && $('gb').querySelector(`tr[data-id="${p.id}"]`); if (tr) { tr.outerHTML = rowHTML(p); const nt = $('gb').querySelector(`tr[data-id="${p.id}"]`); if (nt && k) { const td = [...nt.children].find(x => x.dataset.k === k); if (td) { td.classList.add('flash'); if (S.sel && S.sel.id === p.id) selectCell(td); } } }
  drawQuick();
}
$('gwrap').addEventListener('click', e => {
  const th = e.target.closest('thead tr.hd th[data-k]'); if (th) { const k = th.dataset.k; S.sortD = S.sortK === k ? -S.sortD : 1; S.sortK = k; saveState(); layoutGrid(); $('gwrap').scrollTop = 0; S.win = null; renderWindow(true); return; }
  const clr = e.target.closest('[data-act=clear]'); if (clr) { $('rstBtn').click(); return; }
  const op = e.target.closest('a[data-act]'); if (op) { e.preventDefault(); const id = op.closest('tr').dataset.id; if (op.dataset.act === 'open') openForm(id); else openLog(id); return; }
  const td = e.target.closest('tbody td[data-k]'); if (!td) return; if (S.editing && S.editing.td === td) return; if (S.editing) endEdit(false);
  if (e.shiftKey || e.ctrlKey || e.metaKey) return; // those clicks select rows (handled on mouse down)
  selectCell(td); if (RS.set.size) RS.set.clear(); RS.anc = td.parentNode.dataset.id; paintSel(); const p = S.by.get(td.parentNode.dataset.id), c = colOf(td.dataset.k);
  if (e.target.classList.contains('ck') && c.k === 'RFQ Received') { e.preventDefault(); if (canA() && !p['RFQ Lead Id']) openConvert(p.id); return; } // ticking it starts the hand-over to the Marketing CRM
  if (e.target.classList.contains('ck') && canEditCol(c)) { commitValue(p, c, e.target.checked, td); return; }
  if (td.classList.contains('ed') && ['s', 'd', 'm'].includes(c.f.t)) startEdit(td);
});
$('gwrap').addEventListener('dblclick', e => { const td = e.target.closest('tbody td.ed'); if (td && !S.editing) startEdit(td); });
$('gwrap').addEventListener('input', e => { const k = e.target.dataset.fk; if (k == null) return; S.colF[k] = e.target.value.toLowerCase(); clearTimeout(S.cft); S.cft = setTimeout(() => { renderBody(); refreshFilterUI(); }, 300); });
function ensureVisible(td) {
  const w = $('gwrap'), r = td.getBoundingClientRect(), W = w.getBoundingClientRect(), left = W.left + (td.classList.contains('sk') ? 0 : S.stickyW || 284), top = W.top + (S.headH || 79);
  if (r.left < left) w.scrollLeft -= left - r.left; else if (r.right > W.right - 2) w.scrollLeft += r.right - W.right + 2;
  if (r.top < top) w.scrollTop -= top - r.top; else if (r.bottom > W.bottom - 2) w.scrollTop += r.bottom - W.bottom + 2;
}
function selectCell(td) { const old = $('gb').querySelector('td.sel'); if (old) old.classList.remove('sel'); td.classList.add('sel'); S.sel = { id: td.parentNode.dataset.id, k: td.dataset.k }; ensureVisible(td); $('gwrap').focus({ preventScroll: true }); paintSel(); }
function gotoCell(id, k) {
  const i = S.slice.findIndex(p => p.id === id); if (i < 0) return; const w = $('gwrap'), H = S.rowH || 27, head = S.headH || 79;
  if (i * H < w.scrollTop) w.scrollTop = i * H; else if (head + (i + 1) * H > w.scrollTop + w.clientHeight) w.scrollTop = head + (i + 1) * H - w.clientHeight;
  renderWindow(false); const tr = $('gb').querySelector(`tr[data-id="${id}"]`), td = tr && [...tr.children].find(x => x.dataset.k === k); if (td) selectCell(td);
}
function moveSel(dx, dy) {
  const td = $('gb').querySelector('td.sel'); if (!td) return; const id = td.parentNode.dataset.id, cells = [...td.parentNode.children];
  const ci = Math.max(1, Math.min(cells.length - 1, cells.indexOf(td) + dx)), ri = Math.max(0, Math.min(S.slice.length - 1, S.slice.findIndex(p => p.id === id) + dy)); gotoCell(S.slice[ri].id, cells[ci].dataset.k);
}
// ---- Excel-style row selection in the Sheet view: the row of the chosen cell is tinted; click a row number (or drag over rows) to select whole rows;
// Shift+click selects a range, Ctrl+click adds or removes one row, Ctrl+A selects all, Esc clears, Ctrl+C copies the rows so they can be pasted into Excel.
function paintSel() {
  const gb = $('gb'); if (!gb) return;
  gb.querySelectorAll('tr[data-id]').forEach(tr => { const id = tr.dataset.id; tr.classList.toggle('rsel', RS.set.has(id)); tr.classList.toggle('cur', !!S.sel && S.sel.id === id); });
  let n = $('selN'); if (!n && $('cnt')) { $('cnt').insertAdjacentHTML('afterend', '<span id="selN" style="margin-left:10px;color:#1f4fbf;font-weight:600"></span>'); n = $('selN'); }
  if (n) n.textContent = RS.set.size > 1 ? RS.set.size.toLocaleString() + ' rows selected' : '';
}
const sliceIdx = id => (S.slice || []).findIndex(p => p.id === id);
function selectRows(aId, bId) { const a = sliceIdx(aId), b = sliceIdx(bId); if (a < 0 || b < 0) return; RS.set = new Set(S.slice.slice(Math.min(a, b), Math.max(a, b) + 1).map(p => p.id)); }
function rowAtPoint(x, y) { // the row under the pointer, kept inside the visible grid so dragging past the edge still works
  const w = $('gwrap'), r = w.getBoundingClientRect(), top = r.top + (S.headH || 79) + 2;
  const el = document.elementFromPoint(Math.min(Math.max(x, r.left + 4), r.right - 24), Math.min(Math.max(y, top), r.bottom - 4));
  const tr = el && el.closest ? el.closest('tbody tr[data-id]') : null; return tr ? tr.dataset.id : null;
}
let DR = null, drTimer = 0;
function dragTick() {
  if (!DR) return; const w = $('gwrap'), r = w.getBoundingClientRect();
  if (DR.y > r.bottom - 36) w.scrollTop += Math.min(40, (DR.y - (r.bottom - 36)) / 2 + 6); else if (DR.y < r.top + (S.headH || 79) + 20) w.scrollTop -= 12; // dragging near the edge scrolls
  const id = rowAtPoint(DR.x, DR.y); if (!id) return;
  if (DR.gutter) { selectRows(RS.anc, id); paintSel(); } else if (id !== DR.from || DR.moved) { DR.moved = true; RS.anc = DR.from; selectRows(DR.from, id); paintSel(); }
}
$('gwrap').addEventListener('mousedown', e => {
  if (e.button !== 0) return; const tr = e.target.closest('tbody tr[data-id]'); if (!tr || e.target.closest('td.editing')) return;
  if (e.target.closest('a,input,select,textarea,button,[data-star],.star')) return;
  const id = tr.dataset.id, gutter = !!e.target.closest('td.rn1'), mod = e.ctrlKey || e.metaKey;
  if (gutter || e.shiftKey || mod) {
    e.preventDefault(); if (S.editing) endEdit(false);
    if (e.shiftKey && RS.anc) selectRows(RS.anc, id); else if (mod) { if (RS.set.has(id)) RS.set.delete(id); else RS.set.add(id); RS.anc = id; } else { RS.set = new Set([id]); RS.anc = id; }
    const k = S.sel ? S.sel.k : (S.vis.find(c => !c.sk) || S.vis[0]).k, td = [...tr.children].find(x => x.dataset.k === k); if (td) selectCell(td); else paintSel();
    DR = { gutter: true };
  } else DR = { from: id, moved: false };
  DR.x = e.clientX; DR.y = e.clientY; if (!drTimer) drTimer = setInterval(dragTick, 40);
});
document.addEventListener('mousemove', e => { if (DR) { DR.x = e.clientX; DR.y = e.clientY; } });
document.addEventListener('mouseup', () => { DR = null; clearInterval(drTimer); drTimer = 0; });
function copyRows() {
  if (!S.sel) return; const one = !RS.set.size, ids = one ? new Set([S.sel.id]) : RS.set, rows = (S.slice || []).filter(p => ids.has(p.id));
  const text = one ? String(dispVal(rows[0], colOf(S.sel.k)) || '') : rows.map(p => S.vis.map(c => String(dispVal(p, c)).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast(one ? 'Copied the cell' : 'Copied ' + rows.length + ' row' + (rows.length === 1 ? '' : 's') + ' - paste them into Excel'), () => toast('Could not copy - your browser blocked it', 'warn'));
}
$('gwrap').addEventListener('keydown', e => {
  if (S.editing || e.target.matches('input,select,textarea') || !S.sel) return; const td = $('gb').querySelector('td.sel'); if (!td) return; const k = e.key, mod = e.ctrlKey || e.metaKey;
  if (mod && (k === 'a' || k === 'A')) { RS.set = new Set((S.slice || []).map(p => p.id)); RS.anc = S.slice.length ? S.slice[0].id : null; paintSel(); e.preventDefault(); return; }
  if (mod && (k === 'c' || k === 'C')) { copyRows(); e.preventDefault(); return; }
  if (k === 'Escape' && RS.set.size) { RS.set.clear(); paintSel(); e.preventDefault(); return; }
  if (e.shiftKey && (k === 'ArrowDown' || k === 'ArrowUp')) { const from = RS.anc || S.sel.id; moveSel(0, k === 'ArrowDown' ? 1 : -1); RS.anc = from; selectRows(from, S.sel.id); paintSel(); e.preventDefault(); return; }
  if (RS.set.size && ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(k)) RS.set.clear(); // a plain arrow goes back to one cell
  if (k === 'ArrowRight') { moveSel(1, 0); e.preventDefault(); } else if (k === 'ArrowLeft') { moveSel(-1, 0); e.preventDefault(); } else if (k === 'ArrowDown') { moveSel(0, 1); e.preventDefault(); } else if (k === 'ArrowUp') { moveSel(0, -1); e.preventDefault(); }
  else if ((k === 'Enter' || k === 'F2') && td.classList.contains('ed')) { startEdit(td); e.preventDefault(); }
  else if ((k === 'Delete' || k === 'Backspace') && td.classList.contains('ed')) { const p = S.by.get(S.sel.id), c = colOf(S.sel.k); if (c.t !== 'b' && p[c.k] !== '') commitValue(p, c, '', td); e.preventDefault(); }
  else if (k.length === 1 && !e.ctrlKey && !e.metaKey && td.classList.contains('ed') && ['t', 'x', 'n'].includes(colOf(S.sel.k).f.t)) { startEdit(td, k); e.preventDefault(); }
});
function optionsFor(f) {
  if (f.k === 'Event') return [...S.E].sort((a, b) => ((b['Start Date'] || '') < (a['Start Date'] || '') ? -1 : 1)).map(e => e.Name);
  return S.M.lists[f.list] || [];
}
const canAddNew = f => f.open && canA();
function startEdit(td, init) {
  if (S.editing) endEdit(false); const p = S.by.get(td.parentNode.dataset.id), c = colOf(td.dataset.k); if (!p || !canEditCol(c)) return;
  const f = c.f, t = f.t; if (t === 'b') return; if (S.pop) closePop(); S.editing = { td, p, c }; td.classList.add('editing'); const cur = p[c.k] == null ? '' : p[c.k], finish = v => endEdit(true, v), cancel = () => endEdit(false);
  if (t === 's') {
    const opts = optionsFor(f), sel = document.createElement('select');
    sel.innerHTML = '<option value=""></option>' + opts.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('') + (cur && !opts.includes(cur) ? `<option value="${esc(cur)}">${esc(cur)} (not in list)</option>` : '') + (canAddNew(f) ? '<option value="__new__">＋ Add new…</option>' : '');
    sel.value = cur; td.innerHTML = ''; td.appendChild(sel); sel.focus(); try { if (sel.showPicker) sel.showPicker(); } catch (e) { /* needs a gesture */ }
    sel.onchange = () => { let v = sel.value; if (v === '__new__') { v = (prompt('Add a new value for ' + c.lab + ':') || '').trim(); if (!v) return cancel(); } finish(v); };
    sel.onblur = () => setTimeout(() => { if (S.editing && S.editing.td === td && !S.pop) cancel(); }, 150); sel.onkeydown = e => { if (e.key === 'Escape') cancel(); };
  } else if (t === 'm') {
    const opts = optionsFor(f).map(v => ({ v })), have = C.splitMulti(cur), sel = new Set(have); have.forEach(v => { if (!opts.some(o => o.v === v)) opts.push({ v, label: v + ' (not in list)' }); });
    popover(td, pe => { pe.style.minWidth = '240px'; checklist(pe, { opts, sel, onChange: () => { /* applied when the list closes */ } }); }, () => endEdit(true, C.joinMulti(opts.filter(o => sel.has(o.v)).map(o => o.v))));
  } else textEditor(td, t === 'd' ? 'date' : t === 'n' ? 'number' : t === 'x' ? 'area' : 'text', cur, t === 'd' ? null : init, finish, cancel);
}
function textEditor(td, type, cur, init, finish, cancel) {
  const el = document.createElement(type === 'area' ? 'textarea' : 'input'); if (type !== 'area') el.type = type; if (type === 'number') el.step = 'any';
  el.value = init != null ? init : cur; td.innerHTML = ''; td.appendChild(el); el.focus(); if (init == null && el.select && type !== 'date') el.select();
  let done = false; const go = v => { if (!done) { done = true; finish(v); } }, no = () => { if (!done) { done = true; cancel(); } };
  el.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); no(); } else if (e.key === 'Enter' && !(type === 'area' && e.shiftKey)) { e.preventDefault(); go(el.value); } else if (e.key === 'Tab') { e.preventDefault(); go(el.value); setTimeout(() => moveSel(e.shiftKey ? -1 : 1, 0), 0); } };
  if (type === 'date') el.onchange = () => go(el.value); el.onblur = () => go(el.value);
}
function endEdit(commit, v) { const e = S.editing; if (!e) return; S.editing = null; if (S.pop) { S.pop.el.remove(); S.pop = null; } const { td, p, c } = e; td.classList.remove('editing'); if (!commit) return restoreCell(td, p, c); commitValue(p, c, v, td); }
function restoreCell(td, p, c) { const nt = document.createElement('tbody'); nt.innerHTML = '<tr>' + cellHTML(p, c) + '</tr>'; const n = nt.firstChild.firstChild; td.className = n.className + (S.sel && S.sel.id === p.id && S.sel.k === c.k ? ' sel' : ''); td.innerHTML = n.innerHTML; }
async function commitValue(p, c, v, td) {
  if (c.k === 'Stage' && v === 'RFQ received' && !p['RFQ Lead Id']) { restoreCell(td, p, c); if (canA()) openConvert(p.id); else toast('An RFQ is created by the events or marketing team: ask them to convert this prospect', 'warn'); return; }
  const f = c.f, old = p[c.k] == null ? '' : p[c.k]; if (f.t === 'n') v = v === '' || v == null ? '' : +v; if (f.t === 'd') v = v || '';
  if (String(old) === String(v)) return restoreCell(td, p, c);
  td.classList.add('saving');
  try { const r = await api('/api/p/prospects/patch', 'POST', { id: p.id, changes: { [c.k]: v } }); upsert(r.prospect); noticeOf(r); rerenderRow(r.prospect, c.k); } catch (e) { toast(e.message, 'bad'); restoreCell(td, p, c); td.classList.remove('saving'); }
}
function noticeOf(r) { if (r.warn && r.warn.length) toast(r.warn.join(' · '), 'warn'); if (r.ignored && r.ignored.length) toast('Not changed - your role cannot edit: ' + r.ignored.join(', '), 'warn'); }

// ---------------------------------------------------------------- tabs and user menu
const TAB_RENDER = { grid: () => { drawQuick(); renderBody(true); }, evt: () => renderEvents(), rep: () => renderPReports(), io: () => renderIO(), adm: () => renderPAdmin() };
function showTab(t) {
  S.tab = t; saveState(); document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  ['grid', 'evt', 'rep', 'io', 'adm'].forEach(s => ($(s).hidden = s !== t)); closePop(); refreshFilterUI(); if (window.pdeskTab) pdeskTab(t); TAB_RENDER[t]();
}
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b) showTab(b.dataset.t); };
$('newBtn').onclick = () => openForm(null);
$('umBtn').onclick = e => popover(e.currentTarget, el => {
  el.style.minWidth = '230px';
  el.innerHTML = `<div style="padding:8px 12px"><b>${esc(S.user.name)}</b><div class="mut">${esc((S.roles || {})[S.user.role] || S.user.role)}</div></div><div class="pf" style="justify-content:flex-start"><button class="g" id="umApp">Marketing CRM</button><button class="g" id="umOut">Sign out</button></div>`;
  el.querySelector('#umApp').onclick = toMarketing; el.querySelector('#umOut').onclick = async () => { try { await api('/api/logout', 'POST'); } catch (er) { /* leaving anyway */ } localStorage.removeItem('crm_tok'); sessionStorage.removeItem('crm_pstate'); location.replace('/'); };
});
