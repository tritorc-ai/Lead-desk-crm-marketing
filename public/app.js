/* Marketing CRM - core: sign-in, data, filters, sheet grid, lead form */
'use strict';
const C = CRM, $ = id => document.getElementById(id), FM = C.FMAP;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { tok: '', user: null, M: null, L: [], by: new Map(), rev: 0, f: {}, from: '', to: '', q: '', colF: {}, sortK: 'Date', sortD: -1, page: 0, kpi: '', PS: 100, hidden: new Set(), sel: null, editing: null, pop: null, goals: {}, tab: 'grid', mine: false };
const HAY = new WeakMap();
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } } };

const topHost = () => document.querySelector('dialog[open]') || document.body; // modal dialogs sit above the page, so overlays must live inside them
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
  if (r.status === 401 && S.tok) { signOut('Your session ended - please sign in again.'); throw new Error('session'); }
  if (!r.ok) throw Object.assign(new Error((j && j.error) || 'Error ' + r.status), { status: r.status });
  return j;
}

// ------------------------------------------------------------------ boot / sign-in
function fatal(title, text) { $('boot').hidden = true; $('fatal').hidden = false; $('fatal').innerHTML = '<div><b>' + esc(title) + '</b>' + esc(text) + '</div>'; }
async function boot() {
  try { const r = await fetch('/api/ping'); if (!r.ok) throw 0; }
  catch (e) { return fatal('Cannot reach the CRM server', 'Open this page from the computer that runs server.js, e.g. http://192.168.1.10:3000 - do not double-click index.html. Make sure "node server.js" is running.'); }
  const t = localStorage.getItem('crm_tok');
  if (t) { S.tok = t; try { await afterLogin(); return; } catch (e) { S.tok = ''; localStorage.removeItem('crm_tok'); } }
  showLogin();
}
function showLogin(msg) {
  $('boot').hidden = true; $('app').hidden = true; $('login').hidden = false; showPwForm(); $('lerr').textContent = msg || ''; $('lpw').value = ''; $('lid').focus();
}
// Second way in: a 6-digit code e-mailed to the address set for the user under Admin > Users.
const CF = { sent: false };
function showPwForm() { $('codeForm').hidden = true; $('loginForm').hidden = false; $('lid').focus(); }
function showCodeForm(sent) {
  CF.sent = !!sent; $('loginForm').hidden = true; $('codeForm').hidden = false; $('cErr').textContent = '';
  $('cCodeL').hidden = !CF.sent; $('cResend').hidden = !CF.sent; $('cEmail').readOnly = CF.sent; $('cCode').value = '';
  $('cGo').textContent = CF.sent ? 'Sign in' : 'Send me a code';
  $('cHint').textContent = CF.sent ? 'If ' + $('cEmail').value.trim() + ' belongs to a CRM user, a 6-digit code is on its way. It works once, for 10 minutes. Check the junk folder too.' : 'Type the e-mail address your administrator added for you. We e-mail you a 6-digit code.';
  (CF.sent ? $('cCode') : $('cEmail')).focus();
}
async function sendCode() {
  $('cErr').textContent = ''; const email = $('cEmail').value.trim();
  if (!email) { $('cErr').textContent = 'Type your e-mail address'; return; }
  $('cGo').disabled = $('cResend').disabled = true;
  try { await api('/api/login/code', 'POST', { email }); showCodeForm(true); }
  catch (e) { $('cErr').textContent = e.message; }
  finally { $('cGo').disabled = $('cResend').disabled = false; }
}
$('toCode').onclick = () => { if (!$('cEmail').value && /@/.test($('lid').value)) $('cEmail').value = $('lid').value.trim(); showCodeForm(false); };
$('toPw').onclick = () => { $('cEmail').readOnly = false; showPwForm(); };
$('cResend').onclick = sendCode;
$('cCode').addEventListener('input', () => { $('cCode').value = $('cCode').value.replace(/\D/g, '').slice(0, 6); if ($('cCode').value.length === 6) $('codeForm').requestSubmit(); });
$('codeForm').addEventListener('submit', async e => {
  e.preventDefault(); if (!CF.sent) return sendCode();
  $('cErr').textContent = ''; $('cGo').disabled = true;
  try {
    const r = await api('/api/login/verify', 'POST', { email: $('cEmail').value.trim(), code: $('cCode').value });
    S.tok = r.token; localStorage.setItem('crm_tok', S.tok); $('cEmail').readOnly = false; CF.sent = false; await afterLogin();
  } catch (err) { $('cErr').textContent = err.message; $('cCode').select(); }
  finally { $('cGo').disabled = false; }
});
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault(); $('lerr').textContent = '';
  try {
    const r = await api('/api/login', 'POST', { id: $('lid').value, password: $('lpw').value });
    S.tok = r.token; localStorage.setItem('crm_tok', S.tok); await afterLogin();
  } catch (err) { $('lerr').textContent = err.message; }
});
function signOut(msg) {
  if (S.tok) api('/api/logout', 'POST').catch(() => {});
  S.tok = ''; S.user = null; localStorage.removeItem('crm_tok'); sessionStorage.removeItem('crm_state'); clearInterval(S.poll); showLogin(msg);
}
async function afterLogin() {
  const me = await api('/api/me');
  S.user = me.user; S.M = me.masters; S.goals = me.goals || {}; S.rev = me.rev; S.roles = me.roles; S.version = me.version; S.dataDir = me.dataDir || '';
  $('boot').hidden = true; $('login').hidden = true;
  if (me.user.mustChange) { await askPassword(true); }
  S.L = await api('/api/leads'); S.by = new Map(S.L.map(l => [l.id, l]));
  initApp();
}
function askPassword(forced) {
  return new Promise(ok => {
    const d = $('pwDlg'); ['pwOld', 'pwNew', 'pwNew2'].forEach(i => ($(i).value = '')); $('pwErr').textContent = '';
    $('pwTitle').textContent = forced ? 'Choose your own password' : 'Change password';
    $('pwHint').textContent = forced ? 'You are using a temporary password. Choose a new one to continue.' : '';
    $('pwCancel').hidden = !!forced;
    d.oncancel = e => { if (forced) e.preventDefault(); };
    $('pwCancel').onclick = () => d.close();
    $('pwSave').onclick = async () => {
      if ($('pwNew').value !== $('pwNew2').value) return ($('pwErr').textContent = 'The two new passwords are different');
      try { await api('/api/password', 'POST', { old: $('pwOld').value, new: $('pwNew').value }); if (S.user) S.user.mustChange = false; d.close(); toast('Password changed'); ok(); }
      catch (e) { $('pwErr').textContent = e.message; }
    };
    d.showModal(); $('pwOld').focus();
  });
}

// A refresh must bring back the same view (filters, search, tab), not silently reset to the default financial-year filter.
function saveState() {
  try { sessionStorage.setItem('crm_state', JSON.stringify({ u: S.user && S.user.id, f: Object.fromEntries(Object.entries(S.f).map(([k, v]) => [k, [...v]])), from: S.from, to: S.to, q: S.q, kpi: S.kpi, tab: S.tab, sortK: S.sortK, sortD: S.sortD })); } catch (e) { /* storage blocked */ }
}
function loadState() {
  try {
    const j = JSON.parse(sessionStorage.getItem('crm_state') || 'null'); if (!j || j.u !== S.user.id) return null;
    const f = {}; Object.entries(j.f || {}).forEach(([k, v]) => { if (Array.isArray(v) && v.length && (k === 'entity' || FILTERS.some(F => F.id === k))) f[k] = new Set(v.map(String)); });
    return { f, from: /^\d{4}-\d\d-\d\d$/.test(j.from) ? j.from : '', to: /^\d{4}-\d\d-\d\d$/.test(j.to) ? j.to : '', q: String(j.q || ''), kpi: typeof j.kpi === 'string' ? j.kpi : '', tab: ['grid', 'rep', 'io', 'adm'].includes(j.tab) ? j.tab : 'grid', sortK: j.sortK, sortD: j.sortD === 1 ? 1 : -1 };
  } catch (e) { return null; }
}
function initApp() {
  $('app').hidden = false;
  const u = S.user; $('umBtn').textContent = u.name + ' · ' + u.role + ' ▾';
  $('admTab').hidden = !['admin', 'marketing'].includes(u.role);
  $('newBtn').hidden = !(u.role === 'admin' || u.role === 'marketing');
  S.PS = ['100', '250', '500', '1000', 'all'].includes(ls.get('crm_ps')) ? ls.get('crm_ps') : 'all'; $('pgSize').value = S.PS; // a damaged saved value must never blank the table
  S.cols = buildCols(); loadView();
  const fyNow = C.fyNow(); S.f = {}; S.from = S.to = S.q = ''; S.colF = {}; S.page = 0;
  const st = loadState();
  if (st) { S.f = st.f; S.from = st.from; S.to = st.to; S.q = st.q; S.kpi = st.kpi || ''; if (st.sortK && colOf(st.sortK)) { S.sortK = st.sortK; S.sortD = st.sortD; } }
  else if (S.L.some(l => l.FY === fyNow)) S.f.FY = new Set([fyNow]);   // first sign-in: start on the current financial year
  buildFilterBar(); $('fq').value = S.q; $('fFrom').value = S.from; $('fTo').value = S.to; refreshFilterUI(); layoutGrid(); const gt = sessionStorage.getItem('crm_goto'); sessionStorage.removeItem('crm_goto'); showTab(gt || (st ? st.tab : 'grid')); // coming back from the prospects workspace: land on the Leads grid
  const hm = /^#l=(.+)$/.exec(location.hash); if (hm && S.by.get(hm[1])) { history.replaceState(null, '', location.pathname); showTab('grid'); openForm(hm[1]); } // deep link from a reminder
  if (window.startReminders) startReminders();
  startAsk();
  picLoadIndex();
  $('mineWrap').innerHTML = u.salesperson ? '<button class="g" id="mineBtn" style="padding:1px 9px">My leads</button>' : '';
  if (u.salesperson) $('mineBtn').onclick = () => { S.f.Salesperson = S.f.Salesperson && S.f.Salesperson.has(u.salesperson) ? undefined : new Set([u.salesperson]); if (!S.f.Salesperson) delete S.f.Salesperson; filtersChanged(); };
  const role = { admin: 'You can edit every column.', marketing: 'You can edit the blue columns (lead details and handover).', events: 'You can read everything here. Your own work is in the Event & webinar prospects workspace.', sales: 'You can edit the amber columns (sales follow-up)' + (u.salesperson ? ' on your own leads.' : '.'), viewer: 'Read-only access.' }[u.role];
  $('gridHelp').textContent = 'Click a cell to select it, double-click or press Enter to edit. Cells with a ▾ are dropdown lists. Grey cells cannot be edited by you. "Open" at the start of a row shows the full form. ' + role;
  $('gridHelp').textContent += ' Your edits are held on screen until you click Save changes (Ctrl+S); Undo and Redo (Ctrl+Z, Ctrl+Y) step back through them.';
  $('xlUndo').onclick = () => xlStep('undo'); $('xlRedo').onclick = () => xlStep('redo'); $('xlSave').onclick = xlSave; xlUpdate();
  clearInterval(S.poll); S.poll = setInterval(sync, 30000);
}

// ------------------------------------------------------------------ live sync
async function sync() {
  if (!S.user || S.editing || $('dlg').open || S.pop) return;
  try {
    const r = await api('/api/sync?since=' + S.rev);
    $('live').className = ''; $('live').textContent = '● Live';
    let ch = r.leads.length || r.deleted.length;
    r.leads.forEach(l => { const i = S.L.findIndex(x => x.id === l.id); if (i < 0) S.L.push(l); else S.L[i] = l; S.by.set(l.id, l); });
    if (r.deleted.length) { const d = new Set(r.deleted); S.L = S.L.filter(l => !d.has(l.id)); r.deleted.forEach(id => S.by.delete(id)); }
    S.rev = r.rev;
    if (window.brevoCheck) brevoCheck(r.brevoRev);
    if (r.count !== S.L.length) { S.L = await api('/api/leads'); S.by = new Map(S.L.map(l => [l.id, l])); ch = 1; }
    if (reapplyPend()) ch = 1;
    if (ch) { renderCurrent(true); }
  } catch (e) { $('live').className = 'off'; $('live').textContent = '● Offline'; }
}
function upsert(l) {
  const i = S.L.findIndex(x => x.id === l.id); if (i < 0) S.L.push(l); else S.L[i] = l; S.by.set(l.id, l);
}

// ------------------------------------------------------------------ popovers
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
// checklist: opts [{v,label,n,title}], sel Set. single => choose one and close.
function checklist(el, o) {
  el.innerHTML = (o.search !== false && o.opts.length > 8 ? '<div class="ps"><input type="search" placeholder="Search…"></div>' : '') + '<div class="pl"></div>' +
    (o.single ? '' : '<div class="pf"><button type="button" class="g" data-a="all">Select all</button><button type="button" class="g" data-a="none">Clear</button></div>');
  const pl = el.querySelector('.pl'), si = el.querySelector('.ps input');
  const draw = () => {
    const q = si ? si.value.toLowerCase() : '';
    pl.innerHTML = o.opts.filter(x => !q || String(x.label || x.v).toLowerCase().includes(q)).map(x => `<label title="${esc(x.title || '')}"><input type="${o.single ? 'radio' : 'checkbox'}" value="${esc(x.v)}" ${o.sel.has(x.v) ? 'checked' : ''}>${esc(x.label || x.v)}${x.n != null ? `<span class="n">${x.n}</span>` : ''}</label>`).join('') || '<div class="empty" style="padding:10px">Nothing matches</div>';
  };
  draw(); if (si) si.oninput = draw;
  pl.onchange = e => { const v = e.target.value; if (o.single) o.sel.clear(); if (e.target.checked) o.sel.add(v); else o.sel.delete(v); o.onChange(o.sel); if (o.single) closePop(); };
  el.querySelectorAll('.pf button').forEach(b => (b.onclick = () => { if (b.dataset.a === 'all') o.opts.forEach(x => o.sel.add(x.v)); else o.sel.clear(); o.onChange(o.sel); draw(); }));
}

// ------------------------------------------------------------------ filters
const MONOPTS = C.FYMON.map(m => ({ v: pad(m), label: C.MON[m - 1] }));
const WDOPTS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(v => ({ v }));
const fld = (id, lab, o) => Object.assign({ id, lab: lab || id }, o || {});
const FILTERS = [
  fld('FY', 'Financial year', { get: l => [l.FY], sort: 'desc', pri: 1, dateOnly: 1 }),
  fld('year', 'Year', { get: l => [l.year], sort: 'desc', pri: 1, dateOnly: 1 }),
  fld('mon', 'Month', { get: l => [l.Month.slice(5)], fixed: MONOPTS, pri: 1, dateOnly: 1 }),
  fld('day', 'Day', { get: l => [l.Date.slice(8)], fixed: Array.from({ length: 31 }, (_, i) => ({ v: pad(i + 1) })), pri: 1, dateOnly: 1 }),
  fld('Team', 'Team', { pri: 1 }), fld('Salesperson', 'Salesperson', { pri: 1 }), fld('Disposition', 'Disposition', { pri: 1 }),
  fld('Country', 'Country', { pri: 1 }), fld('Industry Type', 'Industry', { pri: 1 }),
  fld('wd', 'Weekday', { get: l => [l.Day], fixed: WDOPTS, dateOnly: 1 }),
  fld('Team Manager'), fld('Source'), fld('Source Medium'), fld('Lead Type'), fld('ABC Lead Qualification', 'Lead A/B/C/D'), fld('Customer Type'),
  fld('Main Category'), fld('Product Category'), fld('Product/Service'), fld('Created By'), fld('India State', 'India state'),
  fld('Rejected Reason'), fld('Lost Disposition After Quotation', 'Lost reason'), fld('Currency 1', 'Quote currency'),
  fld('Whether Ongoing', 'Ongoing?'), fld('Existing Customer'),
  fld('hasq', 'Quotation sent?', { get: l => [C.isQuote(l) ? 'Yes' : 'No'], fixed: [{ v: 'Yes' }, { v: 'No' }] }),
  fld('hasw', 'Order won?', { get: l => [C.isSale(l) ? 'Yes' : 'No'], fixed: [{ v: 'Yes' }, { v: 'No' }] }),
  fld('prob', 'Conversion probability', { get: l => { const p = l['Conversion Probability %']; return [p === '' || p == null ? '(blank)' : p >= 70 ? '70% and above' : p >= 40 ? '40 to 69%' : p >= 20 ? '20 to 39%' : 'Below 20%']; }, fixed: ['70% and above', '40 to 69%', '20 to 39%', 'Below 20%'].map(v => ({ v })) }),
  fld('Lead Grade', 'Lead grade (score)'), fld('Company Size'), fld('Worth Doing Business With', 'Worth doing business with'), fld('Possible Distributor'), fld('Account Type'), fld('Visit Status'), fld('Purchase Timeline'), fld('Salesperson Rating', 'Salesperson rating'),
  fld('star', 'Starred', { get: l => [l.Starred ? 'Yes' : 'No'], fixed: [{ v: 'Yes', label: 'Starred' }, { v: 'No', label: 'Not starred' }] }),
  fld('brevo', 'E-mail status', { get: l => [window.brevoLabel ? brevoLabel(l) : 'Not checked'], fixed: ['Read', 'Unread', 'Sent', 'Bounced', 'Unsent', 'No email', 'Not checked'].map(v => ({ v })) }),
  fld('fuover', 'Follow-up overdue?', { get: l => [l['Next Follow-up'] && l['Next Follow-up'] < today() && !C.isSale(l) && !C.isLost(l) && !C.isRej(l) ? 'Yes' : 'No'], fixed: [{ v: 'Yes' }, { v: 'No' }] }),
];
const fvals = (F, l) => {
  let a = F.get ? F.get(l) : FM[F.id] && FM[F.id].t === 'm' ? C.splitMulti(l[F.id]) : [l[F.id]];
  a = a.map(v => (v === '' || v == null ? '(blank)' : String(v))); return a.length ? a : ['(blank)'];
};
function hay(l) { let h = HAY.get(l); if (!h) { h = Object.keys(l).filter(k => k[0] !== '_').map(k => l[k]).join('\u0001').toLowerCase(); HAY.set(l, h); } return h; }
function pass(l, skip, rep) {
  const en = S.f.entity; if (en && en.size && !en.has(l.entity)) return false;
  for (const F of FILTERS) {
    if (F.id === skip || (rep && F.dateOnly)) continue;
    const s = S.f[F.id]; if (s && s.size && !fvals(F, l).some(v => s.has(v))) return false;
  }
  if (!rep) { if (S.from && l.Date < S.from) return false; if (S.to && l.Date > S.to) return false; }
  if (S.q && !hay(l).includes(S.q)) return false;
  if (!rep && window.metaSplit && metaSplit(l)) return false; // Meta leads live on their own tab
  return true;
}
const view = rep => S.L.filter(l => pass(l, null, rep));
function buildFilterBar() {
  const bar = $('fbar'), more = $('moreRow');
  const btn = F => `<button class="fb" data-f="${esc(F.id)}">${esc(F.lab)}</button>`;
  bar.innerHTML = FILTERS.filter(F => F.pri).map(btn).join('') + '<button class="fb" id="moreBtn">More filters ▾</button><input type="search" id="fq" placeholder="Search every column…" size="22"><button class="fb" id="rstBtn">Reset</button>';
  more.innerHTML = FILTERS.filter(F => !F.pri).map(btn).join('') + '<span class="mut" style="color:#b7c3d1">Date range</span><input type="date" id="fFrom" title="From"><input type="date" id="fTo" title="To">';
  document.querySelectorAll('#fbar .fb[data-f], #moreRow .fb[data-f]').forEach(b => (b.onclick = () => openFilter(b)));
  $('moreBtn').onclick = () => { more.hidden = !more.hidden; $('moreBtn').textContent = more.hidden ? 'More filters ▾' : 'Fewer filters ▴'; };
  $('fq').oninput = e => { clearTimeout(S.qt); S.qt = setTimeout(() => { S.q = e.target.value.trim().toLowerCase(); filtersChanged(); }, 250); };
  $('fFrom').onchange = e => { S.from = e.target.value; filtersChanged(); }; $('fTo').onchange = e => { S.to = e.target.value; filtersChanged(); };
  $('rstBtn').onclick = () => { S.f = {}; S.from = S.to = S.q = ''; S.colF = {}; S.mine = false; S.kpi = ''; $('fq').value = ''; $('fFrom').value = $('fTo').value = ''; S.page = 0; filtersChanged(true); };
  $('entSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.v) S.f.entity = new Set([b.dataset.v]); else delete S.f.entity; filtersChanged(); };
  refreshFilterUI();
}
function openFilter(b) {
  const F = FILTERS.find(x => x.id === b.dataset.f), rep = S.tab === 'rep';
  const cnt = {}; S.L.forEach(l => { if (pass(l, F.id, rep)) fvals(F, l).forEach(v => (cnt[v] = (cnt[v] || 0) + 1)); });
  let opts;
  if (F.fixed) opts = F.fixed.map(o => Object.assign({ n: cnt[o.v] || 0 }, o));
  else {
    const all = new Set([...Object.keys(cnt), ...(S.f[F.id] || [])]);
    opts = [...all].map(v => ({ v, n: cnt[v] || 0 }));
    if (F.sort === 'desc') opts.sort((a, b) => (a.v < b.v ? 1 : -1)); else opts.sort((a, b) => (a.v === '(blank)') - (b.v === '(blank)') || b.n - a.n || (a.v < b.v ? -1 : 1));
  }
  if (!S.f[F.id]) S.f[F.id] = new Set();
  popover(b, el => checklist(el, { opts, sel: S.f[F.id], onChange: () => filtersChanged() }), () => { if (S.f[F.id] && !S.f[F.id].size) delete S.f[F.id]; });
}
function filtersChanged(hard) { S.page = 0; saveState(); refreshFilterUI(); renderCurrent(); }
function refreshFilterUI() {
  const rep = S.tab === 'rep';
  document.querySelectorAll('.fb[data-f]').forEach(b => {
    const F = FILTERS.find(x => x.id === b.dataset.f), s = S.f[F.id], n = s ? s.size : 0;
    b.textContent = F.lab + (n ? ' (' + n + ')' : ''); b.classList.toggle('on', n > 0); b.classList.toggle('dis', rep && !!F.dateOnly);
    b.title = rep && F.dateOnly ? 'The Reports tab has its own financial year and month selectors' : '';
  });
  document.querySelectorAll('#entSeg button').forEach(b => b.classList.toggle('on', (b.dataset.v || '') === (S.f.entity && S.f.entity.size ? [...S.f.entity][0] : '')));
  const chips = [];
  FILTERS.forEach(F => { const s = S.f[F.id]; if (s && s.size && !(rep && F.dateOnly)) chips.push([F.lab + ': ' + [...s].slice(0, 3).join(', ') + (s.size > 3 ? ' +' + (s.size - 3) : ''), () => { delete S.f[F.id]; }]); });
  if (S.from || S.to) chips.push(['Dates: ' + (S.from ? C.fmtDate(S.from) : '…') + ' to ' + (S.to ? C.fmtDate(S.to) : '…'), () => { S.from = S.to = ''; $('fFrom').value = $('fTo').value = ''; }]);
  if (S.q) chips.push(['Search: ' + S.q, () => { S.q = ''; $('fq').value = ''; }]);
  if (S.kpi) chips.push(['Showing: ' + S.kpi, () => { S.kpi = ''; }]);
  const nc = Object.values(S.colF).filter(Boolean).length; if (nc && !rep) chips.push([nc + ' column filter' + (nc > 1 ? 's' : ''), () => { S.colF = {}; layoutGrid(); }]);
  $('chips').innerHTML = chips.map((c, i) => `<span class="chip">${esc(c[0])}<button data-i="${i}" title="Remove">✕</button></span>`).join('');
  $('chips').onclick = e => { const b = e.target.closest('button'); if (!b) return; chips[+b.dataset.i][1](); filtersChanged(); };
  if (window.deskSyncControls) deskSyncControls();
}

// ------------------------------------------------------------------ columns
function buildCols() {
  const cols = [
    { k: 'Lead No', lab: 'Lead No.', t: 'a', g: '0', sk: 1, w: 158, fixed: 1 },
    { k: 'Date', lab: 'Date', t: 'd', g: 'A', sk: 1, w: 142, fixed: 1, f: FM.Date },
    { k: 'Month', lab: 'Month', t: 'a', g: '0', sk: 1, w: 112, fixed: 1 },
    { k: 'Day', lab: 'Day', t: 'a', g: '0', sk: 1, w: 72, fixed: 1 },
    { k: 'FY', lab: 'Fin. year', t: 'a', g: '0' }, { k: 'entity', lab: 'Entity', t: 's', g: 'A' },
  ];
  C.FIELDS.filter(f => f.k !== 'Date').forEach(f => cols.push({ k: f.k, lab: f.k, t: f.t, g: f.g, f }));
  let left = ACTW; cols.filter(c => c.fixed).forEach(c => { c.left = left; left += c.w; });
  cols.filter(c => c.fixed).slice(-1)[0].last = 1;
  return cols;
}
// Extra columns: headings in an imported sheet that have no fixed field live on the lead as l.extra. Here they are mirrored onto the lead as 'x:<heading>'
// and added to the column list (read-only), so the sheet, the column filters, sorting and the Excel/CSV export treat them like any other column.
function syncExtras() {
  let changed = false; const have = new Set(S.cols.filter(c => c.x).map(c => c.k));
  for (const l of S.L) { const e = l.extra; if (!e) continue; for (const n in e) { const k = 'x:' + n; if (l[k] !== e[n]) l[k] = e[n]; if (!have.has(k)) { have.add(k); S.cols.push({ k, lab: n, t: 'x', g: 'X', x: 1 }); changed = true; } } }
  return changed;
}
const colOf = k => S.cols.find(c => c.k === k);
const PRESETS = {
  essential: () => ['FY', 'entity', 'Name', 'Company Name', 'Country', 'Main Category', 'Product Category', 'Product Name', 'Salesperson', 'Team', 'Disposition', 'Quotation Value', 'Currency 1', 'Quote Value INR', 'Quotation Sent Date', 'Revenue INR'],
  details: () => S.cols.filter(c => c.g === 'A' || c.k === 'FY').map(c => c.k),
  followup: () => ['FY', 'Company Name', 'Country', 'Salesperson', 'Team', ...S.cols.filter(c => c.g === 'B' && !c.f.hide).map(c => c.k)],
  quality: () => ['FY', 'Company Name', 'Country', 'Salesperson', 'Team', 'Disposition', ...S.cols.filter(c => c.g === 'C').map(c => c.k)],
  all: () => S.cols.filter(c => !(c.f && c.f.hide)).map(c => c.k),
};
function setPreset(name) { const keep = new Set(PRESETS[name]()); S.hidden = new Set(S.cols.filter(c => !c.fixed && !keep.has(c.k)).map(c => c.k)); saveView(); layoutGrid(); }
function loadView() {
  const saved = ls.get('crm_cols_' + S.user.id);
  if (saved) { try { S.hidden = new Set(JSON.parse(saved)); return; } catch (e) { /* use default */ } }
  setPresetQuiet({ admin: 'essential', viewer: 'essential', events: 'essential', marketing: 'details', sales: 'followup' }[S.user.role] || 'essential');
}
function setPresetQuiet(n) { const keep = new Set((PRESETS[n] || PRESETS.essential)()); S.hidden = new Set(S.cols.filter(c => !c.fixed && !keep.has(c.k)).map(c => c.k)); }
const saveView = () => ls.set('crm_cols_' + S.user.id, JSON.stringify([...S.hidden]));
$('colBtn').onclick = e => popover(e.currentTarget, el => {
  el.style.minWidth = '260px'; syncExtras();
  el.innerHTML = '<div class="pf" style="border-top:0;border-bottom:1px solid var(--line);flex-wrap:wrap"><button class="g" data-p="essential">Essential</button><button class="g" data-p="details">Lead details</button><button class="g" data-p="followup">Sales follow-up</button><button class="g" data-p="quality">Lead quality &amp; visit</button><button class="g" data-p="all">All</button></div><div class="pl"></div>';
  const pl = el.querySelector('.pl');
  pl.innerHTML = S.cols.filter(c => !c.fixed).map(c => `<label><input type="checkbox" data-k="${esc(c.k)}" ${S.hidden.has(c.k) ? '' : 'checked'}><span style="border-left:3px solid ${c.g === 'A' ? 'var(--a)' : c.g === 'B' ? 'var(--b)' : c.g === 'C' ? 'var(--c)' : '#8896a8'};padding-left:6px">${esc(c.lab)}</span></label>`).join('');
  pl.onchange = ev => { const k = ev.target.dataset.k; if (ev.target.checked) S.hidden.delete(k); else S.hidden.add(k); saveView(); layoutGrid(); };
  el.querySelectorAll('[data-p]').forEach(b => (b.onclick = () => { setPreset(b.dataset.p); closePop(); }));
});

// ------------------------------------------------------------------ sheet grid
function canEditCol(c, l) {
  const f = c.f; if (c.k !== 'entity' && (!f || f.t === 'a')) return false;
  const r = S.user.role, g = c.k === 'entity' ? 'A' : f.g;
  if (r === 'admin' || r === 'marketing') return true;
  if (r === 'sales') return (g === 'B' || g === 'C') && (!S.user.salesperson || C.nzs(l.Salesperson) === C.nzs(S.user.salesperson));
  return false;
}
const isNumCol = c => !c.x && ((c.f && c.f.t === 'n') || /INR$|FX Rate$|Time( to Send Quotation)?$|^(Lead Score|Days to Open)$/.test(c.k));
function dispVal(l, c) {
  const v = l[c.k]; if (v == null || v === '') return '';
  if (c.k === 'Month') return C.fmtMonth(v);
  if (c.t === 'b') return v ? '✔' : '';
  if (c.t === 'd') return C.fmtDate(v);
  if (/FX Rate$/.test(c.k)) return String(+(+v).toFixed(4));
  if ((c.f && c.f.t === 'n') || /INR$/.test(c.k)) return C.inr(v);
  return String(v);
}
function cellHTML(l, c) {
  const ed = canEditCol(c, l), t = c.f ? c.f.t : c.t;
  const cls = ['c']; if (c.sk) cls.push('sk'); if (c.last) cls.push('last'); cls.push(ed ? 'ed' : 'ro'); if (t === 's' || t === 'm') cls.push('dd'); if (t === 'a' && !c.sk) cls.push('au'); if (isNumCol(c)) cls.push('num'); if (xlDirty(l.id, c.k)) cls.push('pend');
  const st = c.sk ? ` style="left:${c.left}px;min-width:${c.w}px;max-width:${c.w}px"` : '';
  const v = dispVal(l, c);
  const inner = t === 'b' ? `<input type="checkbox" class="ck" ${l[c.k] ? 'checked' : ''} ${ed ? '' : 'disabled'}>` : chipHTML(c.k, v);
  return `<td class="${cls.join(' ')}" data-k="${esc(c.k)}"${st}${t === 'x' || v.length > 40 ? ` title="${esc(l[c.k])}"` : ''}>${inner}</td>`;
}
const ACTW = 152; // width of the first column: the Excel-style row number (44px) plus the star and the "Open" link
const RS = { set: new Set(), anc: null }; // rows selected as whole rows (Sheet view), and the row a Shift-range grows from
// ---- Sheet edits are held on screen until "Save changes": pend = lead id -> { field: { o: value it had, v: value now } }; undo / redo hold the steps taken.
const ST = { pend: new Map(), undo: [], redo: [], saving: false };
const sv = v => (v == null ? '' : String(v));
function xlDirty(id, k) { const m = ST.pend.get(id), e = m && m.get(k); return !!e && sv(e.o) !== sv(e.v); }
function xlStats() { let leads = 0, cells = 0; ST.pend.forEach(m => { let n = 0; m.forEach(e => { if (sv(e.o) !== sv(e.v)) n++; }); if (n) { leads++; cells += n; } }); return { leads, cells }; }
function xlUpdate() {
  const bar = $('xlBar'); if (!bar) return; const s = xlStats(), sheet = typeof DK !== 'undefined' && DK.view === 'sheet';
  bar.hidden = !sheet && !s.cells;
  $('xlUndo').disabled = !ST.undo.length || ST.saving; $('xlRedo').disabled = !ST.redo.length || ST.saving;
  const b = $('xlSave'); b.disabled = !s.cells || ST.saving; b.classList.toggle('dirty', !!s.cells); b.textContent = ST.saving ? 'Saving…' : 'Save changes';
  $('xlN').textContent = s.cells ? s.cells.toLocaleString() + ' unsaved change' + (s.cells === 1 ? '' : 's') + ' in ' + s.leads.toLocaleString() + ' lead' + (s.leads === 1 ? '' : 's') : '';
  window.onbeforeunload = s.cells ? e => { e.preventDefault(); e.returnValue = ''; return ''; } : null; // leaving with unsaved edits asks first
}
function stageEdit(l, changes) { // an edit is applied to the lead on screen only; nothing is sent to the server until Save changes
  const ch = {}; let m = ST.pend.get(l.id); if (!m) ST.pend.set(l.id, (m = new Map()));
  Object.keys(changes).forEach(k => { const prev = l[k] == null ? '' : l[k]; ch[k] = [prev, changes[k]]; if (!m.has(k)) m.set(k, { o: prev, v: prev }); m.get(k).v = changes[k]; l[k] = changes[k]; });
  ST.undo.push({ id: l.id, ch }); if (ST.undo.length > 300) ST.undo.shift(); ST.redo.length = 0; xlUpdate();
}
function xlStep(dir) {
  const from = dir === 'undo' ? ST.undo : ST.redo, to = dir === 'undo' ? ST.redo : ST.undo, op = from.pop(); if (!op || ST.saving) { xlUpdate(); return; }
  const lead = S.by.get(op.id); if (!lead) { xlUpdate(); return; } const m = ST.pend.get(op.id), keys = Object.keys(op.ch);
  keys.forEach(k => { const val = dir === 'undo' ? op.ch[k][0] : op.ch[k][1]; lead[k] = val; if (m && m.get(k)) m.get(k).v = val; });
  to.push(op); if (S.editing) endEdit(false); rerenderRow(lead, keys[0]); if (S.slice && S.slice.some(x => x.id === op.id)) gotoCell(op.id, keys[0]); xlUpdate();
  toast((dir === 'undo' ? 'Undone: ' : 'Redone: ') + keys.join(', '));
}
async function xlSave() {
  if (ST.saving) return; const ids = [...ST.pend.keys()]; if (!xlStats().cells) return;
  ST.saving = true; xlUpdate(); let ok = 0, bad = 0, cells = 0;
  for (const id of ids) {
    const m = ST.pend.get(id), lead = S.by.get(id); if (!lead) { ST.pend.delete(id); continue; }
    const changes = {}; m.forEach((e, k) => { if (sv(e.o) !== sv(e.v)) changes[k] = e.v; }); if (!Object.keys(changes).length) { ST.pend.delete(id); continue; }
    try { const r = await api('/api/leads/patch', 'POST', { id, changes }); ST.pend.delete(id); upsert(r.lead); noticeOf(r); ok++; cells += Object.keys(changes).length; }
    catch (e) { bad++; toast((lead['Lead No'] || 'A lead') + ': ' + e.message, 'bad'); }
  }
  ST.saving = false;
  if (!bad) { ST.undo.length = 0; ST.redo.length = 0; } else { ST.undo = ST.undo.filter(op => ST.pend.has(op.id)); ST.redo = ST.redo.filter(op => ST.pend.has(op.id)); }
  renderCurrent(true); xlUpdate();
  toast(bad ? 'Saved ' + ok + ' lead' + (ok === 1 ? '' : 's') + '; ' + bad + ' could not be saved and stay on screen' : 'Saved ' + cells.toLocaleString() + ' change' + (cells === 1 ? '' : 's') + ' in ' + ok.toLocaleString() + ' lead' + (ok === 1 ? '' : 's'), bad ? 'warn' : undefined);
}
function reapplyPend() { // after the live sync brings in other people's changes, the edits still waiting to be saved go back on top
  let changed = false, clash = false;
  ST.pend.forEach((m, id) => { const lead = S.by.get(id); if (!lead) { ST.pend.delete(id); return; }
    m.forEach((e, k) => { const now = lead[k]; if (sv(now) !== sv(e.v)) { if (sv(now) !== sv(e.o)) { e.o = now; clash = true; } lead[k] = e.v; changed = true; } }); });
  if (clash) toast('Someone else also changed a lead you are editing. Your unsaved edits are kept on top of their change.', 'warn');
  return changed;
}
const rowCls = id => { const c = (RS.set.has(id) ? ' rsel' : '') + (S.sel && S.sel.id === id ? ' cur' : ''); return c ? ` class="${c.trim()}"` : ''; };
const rowHTML = l => `<tr data-id="${l.id}"${rowCls(l.id)}><td class="sk rn1" style="left:0;min-width:${ACTW}px;max-width:${ACTW}px;padding:0 6px 0 50px"><span class="rn" title="Click to select this row. Drag down to select several. Shift+click for a range, Ctrl+click to add or remove one.">${(S.rix && S.rix.get(l.id)) || ''}</span>${window.starHTML ? starHTML(l) : ''}<a href="#" class="ed" data-act="open" title="Open the full form for this lead">Open</a></td>${S.vis.map(c => cellHTML(l, c)).join('')}</tr>`;
function layoutGrid() {
  syncExtras();
  S.vis = S.cols.filter(c => c.fixed || !S.hidden.has(c.k));
  const scroll = S.vis.filter(c => !c.fixed), gcls = g => (g === 'A' ? 'ga' : g === 'B' ? 'gb' : g === 'C' ? 'gc' : 'g0'), glab = g => (g === 'A' ? 'Lead details (marketing)' : g === 'B' ? 'Sales follow-up (after handover)' : g === 'C' ? 'Lead quality, visit and follow-through (sales and marketing)' : g === 'X' ? 'Extra columns from imports' : 'Calculated');
  let band = '<th class="sk g0 last" colspan="5" style="left:0">Lead</th>', i = 0;
  while (i < scroll.length) { let j = i; while (j < scroll.length && scroll[j].g === scroll[i].g) j++; band += `<th class="${gcls(scroll[i].g)}" colspan="${j - i}">${glab(scroll[i].g)}</th>`; i = j; }
  const th = c => `<th class="${gcls(c.g)}${c.sk ? ' sk' : ''}${c.last ? ' last' : ''}" data-k="${esc(c.k)}"${c.sk ? ` style="left:${c.left}px;min-width:${c.w}px;max-width:${c.w}px"` : ''}>${esc(c.lab)}${S.sortK === c.k ? (S.sortD > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  const fl = c => `<th class="${c.sk ? 'sk' : ''}${c.last ? ' last' : ''}"${c.sk ? ` style="left:${c.left}px"` : ''}><input data-fk="${esc(c.k)}" value="${esc(S.colF[c.k] || '')}" placeholder="filter"></th>`;
  $('gwrap').innerHTML = `<table class="sheet"><thead><tr class="band">${band}</tr><tr class="hd"><th class="sk" style="left:0;min-width:${ACTW}px"></th>${S.vis.map(th).join('')}</tr><tr class="fl"><th class="sk" style="left:0"></th>${S.vis.map(fl).join('')}</tr></thead><tbody id="gb"></tbody></table>`;
  S.rowMeasured = false; const lastFixed = S.cols.filter(c => c.fixed).slice(-1)[0]; S.stickyW = lastFixed.left + lastFixed.w;
  applyColFilterVisibility(); renderBody(true);
}
function sortRows(d) {
  const k = S.sortK, dir = S.sortD, c = colOf(k);
  const key = l => { const v = l[k]; return v == null || v === '' ? null : c && isNumCol(c) ? +v : String(v).toLowerCase(); };
  d.sort((a, b) => { const x = key(a), y = key(b); if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * dir; });
}
function currentRows(noKpi) { // exactly what the grid shows (filters, column filters, sort). noKpi: ignore the headline-card choice (the cards count from this)
  syncExtras();
  let d = view();
  if (S.kpi && !noKpi && window.kpiTest) d = d.filter(window.kpiTest);
  const cf = Object.entries(S.colF).filter(e => e[1]);
  if (cf.length) d = d.filter(l => cf.every(([k, q]) => dispVal(l, colOf(k)).toLowerCase().includes(q) || String(l[k] ?? '').toLowerCase().includes(q)));
  sortRows(d); return d;
}
function emptyMessage() {
  if (S.L.length) return `<b>No leads match the filters at the top.</b><br>The CRM holds ${S.L.length.toLocaleString()} leads; the filters, search or column boxes are hiding them all.<br><button data-act="clear" style="margin-top:10px">Show all leads</button>`;
  return ['admin', 'marketing'].includes(S.user.role)
    ? `<b>There are no leads in this CRM.</b><br>It is using this data folder:<br><code>${esc(S.dataDir)}</code><br>If you expected to see your leads, the CRM was probably started from a different folder (for example a freshly unzipped copy).<br>Close it and start the copy that holds your data - or restore a backup: <button data-act="backups" style="margin-top:10px">Open Admin → Backup</button>`
    : '<b>There are no leads in this CRM yet.</b><br>If you expected to see leads, tell your administrator.';
}
// Only the rows in (or near) view are drawn, so "All" (thousands of leads in one scroll) stays fast.
const BUF = 25;
function renderBody(keep) {
  if (window.deskRender && deskRender(keep)) return; // Table and Cards views draw themselves; only the Sheet view goes on below
  if (!$('gb')) return;
  const d = currentRows(), n = d.length, per = S.PS === 'all' ? Math.max(1, n) : +S.PS, pages = Math.max(1, Math.ceil(n / per)); S.page = Math.min(S.page, pages - 1);
  S.rows = d; S.slice = d.slice(S.page * per, S.page * per + per); S.rix = new Map(d.map((l, i) => [l.id, i + 1])); // row numbers, as in Excel
  const all = S.PS === 'all';
  $('cnt').textContent = n.toLocaleString() + ' of ' + S.L.length.toLocaleString() + ' leads' + (all && n > 100 ? ' · scroll to see all' : '');
  $('pgl').textContent = all ? '' : 'Page ' + (S.page + 1) + ' of ' + pages; $('pPrev').hidden = $('pNext').hidden = all;
  $('pPrev').disabled = S.page === 0; $('pNext').disabled = S.page >= pages - 1;
  if (!keep) { $('gwrap').scrollTop = 0; S.sel = null; RS.set.clear(); RS.anc = null; }
  S.win = null; renderWindow(true);
}
function renderWindow(force) {
  const gb = $('gb'), w = $('gwrap'); if (!gb) return;
  const rows = S.slice || [], n = rows.length, H = S.rowH || 27, head = S.headH || 79, ncol = S.vis.length + 1;
  if (!n) { gb.innerHTML = `<tr><td colspan="${ncol}" class="empty">${emptyMessage()}</td></tr>`; S.win = null; return; }
  const vf = Math.max(0, Math.floor(w.scrollTop / H)), vl = Math.min(n, Math.ceil((w.scrollTop + w.clientHeight - head) / H));
  if (!force && S.win && vf >= S.win[0] && vl <= S.win[1]) return;
  const a = Math.max(0, vf - BUF), b = Math.min(n, Math.max(vl, vf + 1) + BUF);
  const sp = h => (h > 0 ? `<tr class="sp"><td colspan="${ncol}" style="height:${h}px"></td></tr>` : '');
  gb.innerHTML = sp(a * H) + rows.slice(a, b).map(rowHTML).join('') + sp((n - b) * H); S.win = [a, b];
  if (S.sel) { const tr = gb.querySelector(`tr[data-id="${S.sel.id}"]`), td = tr && [...tr.children].find(x => x.dataset.k === S.sel.k); if (td) td.classList.add('sel'); }
  if (!S.rowMeasured) { // measure the real row height once so the scrollbar is exact
    const tr = gb.querySelector('tr[data-id]'), th = w.querySelector('thead');
    if (tr && th) { const h = tr.getBoundingClientRect().height; S.headH = th.getBoundingClientRect().height; S.rowMeasured = true; if (Math.abs(h - H) > 0.3) { S.rowH = h; renderWindow(true); } }
  }
}
$('gwrap').addEventListener('scroll', () => { if (S.editing || S.pop || S.raf) return; S.raf = requestAnimationFrame(() => { S.raf = 0; renderWindow(false); }); }, { passive: true });
$('pPrev').onclick = () => { S.page = Math.max(0, S.page - 1); renderBody(); };
$('pNext').onclick = () => { S.page++; renderBody(); };
$('pgSize').onchange = e => { S.PS = e.target.value; ls.set('crm_ps', S.PS); S.page = 0; renderBody(); };
function renderCurrent(keep) {
  if (S.tab === 'grid') renderBody(keep); else if (S.tab === 'lb' && window.renderLeaderboard) renderLeaderboard(); else if (S.tab === 'rep' && window.renderReports) renderReports(); else if (S.tab === 'lib' && window.renderLibrary) renderLibrary(); else if (S.tab === 'io' && window.renderIO) renderIO();
}
function rerenderRow(l, k) {
  if (window.deskRow) deskRow(l);
  const tr = $('gb') && $('gb').querySelector(`tr[data-id="${l.id}"]`); if (!tr) return;
  const was = S.sel; tr.outerHTML = rowHTML(l);
  const nt = $('gb').querySelector(`tr[data-id="${l.id}"]`);
  if (nt && k) { const td = [...nt.children].find(x => x.dataset.k === k); if (td) { td.classList.add('flash'); if (was && was.id === l.id) selectCell(td); } }
}
// header: sort + column filters
$('gwrap').addEventListener('click', e => {
  const th = e.target.closest('thead tr.hd th[data-k]'); if (th) { const k = th.dataset.k; S.sortD = S.sortK === k ? -S.sortD : 1; S.sortK = k; saveState(); layoutGrid(); $('gwrap').scrollTop = 0; S.win = null; renderWindow(true); return; }
  const clr = e.target.closest('[data-act=clear]'); if (clr) { $('rstBtn').click(); return; }
  const bk = e.target.closest('[data-act=backups]'); if (bk) { window.__admTab = 'backup'; showTab('adm'); return; }
  const stb = e.target.closest('[data-star]'); if (stb) { e.preventDefault(); if (window.toggleStar) toggleStar(stb.dataset.star); return; }
  const op = e.target.closest('a[data-act=open]'); if (op) { e.preventDefault(); openForm(op.closest('tr').dataset.id); return; }
  const td = e.target.closest('tbody td[data-k]'); if (!td) return;
  if (S.editing && S.editing.td === td) return;
  if (S.editing) endEdit(false);
  if (e.shiftKey || e.ctrlKey || e.metaKey) return; // those clicks select rows (handled on mouse down)
  selectCell(td); if (RS.set.size) RS.set.clear(); RS.anc = td.parentNode.dataset.id; paintSel(); // a plain click goes back to one cell, as in Excel
  const l = S.by.get(td.parentNode.dataset.id), c = colOf(td.dataset.k);
  if (e.target.classList.contains('ck') && canEditCol(c, l)) { commitValue(l, c, e.target.checked, td); return; }
  if (td.classList.contains('ed') && ['s', 'm', 'd'].includes(c.f ? c.f.t : c.t)) startEdit(td);
});
$('gwrap').addEventListener('dblclick', e => { const td = e.target.closest('tbody td.ed'); if (td && !S.editing) startEdit(td); });
$('gwrap').addEventListener('input', e => {
  const k = e.target.dataset.fk; if (k == null) return; S.colF[k] = e.target.value.toLowerCase(); clearTimeout(S.cft);
  S.cft = setTimeout(() => { S.page = 0; renderBody(); refreshFilterUI(); }, 300);
});
function ensureVisible(td) { // keep the cell clear of the frozen header and the frozen left columns
  const w = $('gwrap'), r = td.getBoundingClientRect(), W = w.getBoundingClientRect();
  const left = W.left + (td.classList.contains('sk') ? 0 : S.stickyW || 420), top = W.top + (S.headH || 79);
  if (r.left < left) w.scrollLeft -= left - r.left; else if (r.right > W.right - 2) w.scrollLeft += r.right - W.right + 2;
  if (r.top < top) w.scrollTop -= top - r.top; else if (r.bottom > W.bottom - 2) w.scrollTop += r.bottom - W.bottom + 2;
}
function selectCell(td) {
  const old = $('gb').querySelector('td.sel'); if (old) old.classList.remove('sel');
  td.classList.add('sel'); S.sel = { id: td.parentNode.dataset.id, k: td.dataset.k }; ensureVisible(td);
  $('gwrap').focus({ preventScroll: true }); paintSel();
}
// ---- Excel-style row selection in the Sheet view: the row of the chosen cell is tinted; click a row number (or drag over rows) to select whole rows;
// Shift+click selects a range, Ctrl+click adds or removes one row, Ctrl+A selects all, Esc clears, Ctrl+C copies the rows so they can be pasted into Excel.
function paintSel() {
  const gb = $('gb'); if (!gb) return;
  gb.querySelectorAll('tr[data-id]').forEach(tr => { const id = tr.dataset.id; tr.classList.toggle('rsel', RS.set.has(id)); tr.classList.toggle('cur', !!S.sel && S.sel.id === id); });
  let n = $('selN'); if (!n && $('cnt')) { $('cnt').insertAdjacentHTML('afterend', '<span id="selN" style="margin-left:10px;color:#1f4fbf;font-weight:600"></span>'); n = $('selN'); }
  if (n) n.textContent = RS.set.size > 1 ? RS.set.size.toLocaleString() + ' rows selected' : '';
}
const sliceIdx = id => (S.slice || []).findIndex(l => l.id === id);
function selectRows(aId, bId) { const a = sliceIdx(aId), b = sliceIdx(bId); if (a < 0 || b < 0) return; RS.set = new Set(S.slice.slice(Math.min(a, b), Math.max(a, b) + 1).map(l => l.id)); }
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
  if (e.target.closest('a,input,select,textarea,[data-star],.star')) return;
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
  if (!S.sel) return; const one = !RS.set.size, ids = one ? new Set([S.sel.id]) : RS.set, rows = (S.slice || []).filter(l => ids.has(l.id));
  const text = one ? String(dispVal(rows[0], colOf(S.sel.k)) || '') : rows.map(l => S.vis.map(c => String(dispVal(l, c)).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
  (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast(one ? 'Copied the cell' : 'Copied ' + rows.length + ' row' + (rows.length === 1 ? '' : 's') + ' - paste them into Excel'), () => toast('Could not copy - your browser blocked it', 'warn'));
}
function gotoCell(id, k) {
  const i = S.slice.findIndex(l => l.id === id); if (i < 0) return; const w = $('gwrap'), H = S.rowH || 27, head = S.headH || 79;
  if (i * H < w.scrollTop) w.scrollTop = i * H; else if (head + (i + 1) * H > w.scrollTop + w.clientHeight) w.scrollTop = head + (i + 1) * H - w.clientHeight;
  renderWindow(false);
  const tr = $('gb').querySelector(`tr[data-id="${id}"]`), td = tr && [...tr.children].find(x => x.dataset.k === k); if (td) selectCell(td);
}
function moveSel(dx, dy) {
  const td = $('gb').querySelector('td.sel'); if (!td) return;
  const id = td.parentNode.dataset.id, cells = [...td.parentNode.children];
  const ci = Math.max(1, Math.min(cells.length - 1, cells.indexOf(td) + dx)), ri = Math.max(0, Math.min(S.slice.length - 1, S.slice.findIndex(l => l.id === id) + dy));
  gotoCell(S.slice[ri].id, cells[ci].dataset.k);
}
$('gwrap').addEventListener('keydown', e => {
  if (S.editing || e.target.matches('input,select,textarea') || !S.sel) return;
  const td = $('gb').querySelector('td.sel'); if (!td) return;
  const k = e.key, mod = e.ctrlKey || e.metaKey;
  if (mod && (k === 'z' || k === 'Z')) { xlStep(e.shiftKey ? 'redo' : 'undo'); e.preventDefault(); return; }
  if (mod && (k === 'y' || k === 'Y')) { xlStep('redo'); e.preventDefault(); return; }
  if (mod && (k === 's' || k === 'S')) { xlSave(); e.preventDefault(); return; }
  if (mod && (k === 'a' || k === 'A')) { RS.set = new Set((S.slice || []).map(l => l.id)); RS.anc = S.slice.length ? S.slice[0].id : null; paintSel(); e.preventDefault(); return; }
  if (mod && (k === 'c' || k === 'C')) { copyRows(); e.preventDefault(); return; }
  if (k === 'Escape' && RS.set.size) { RS.set.clear(); paintSel(); e.preventDefault(); return; }
  if (e.shiftKey && (k === 'ArrowDown' || k === 'ArrowUp')) { const from = RS.anc || S.sel.id; moveSel(0, k === 'ArrowDown' ? 1 : -1); RS.anc = from; selectRows(from, S.sel.id); paintSel(); e.preventDefault(); return; }
  if (RS.set.size && ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(k)) RS.set.clear(); // a plain arrow goes back to one cell
  if (k === 'ArrowRight') { moveSel(1, 0); e.preventDefault(); } else if (k === 'ArrowLeft') { moveSel(-1, 0); e.preventDefault(); }
  else if (k === 'ArrowDown') { moveSel(0, 1); e.preventDefault(); } else if (k === 'ArrowUp') { moveSel(0, -1); e.preventDefault(); }
  else if ((k === 'Enter' || k === 'F2') && td.classList.contains('ed')) { startEdit(td); e.preventDefault(); }
  else if ((k === 'Delete' || k === 'Backspace') && td.classList.contains('ed')) { const l = S.by.get(S.sel.id), c = colOf(S.sel.k); if (c.t !== 'b' && l[c.k] !== '') commitValue(l, c, '', td); e.preventDefault(); }
  else if (k.length === 1 && !e.ctrlKey && !e.metaKey && td.classList.contains('ed') && ['t', 'x', 'n'].includes(colOf(S.sel.k).f.t)) { startEdit(td, k); e.preventDefault(); }
});

function optionsFor(c, l) {
  if (c.k === 'entity') return C.ENTITIES;
  const f = c.f, M = S.M;
  if (f.casc === 'main') return M.lists['Main Category'];
  if (f.casc === 'cat') return C.catOptions(M.tree, l['Main Category'], l['Product/Service']);
  if (f.casc === 'name') return C.nameOptions(M.tree, l['Main Category'], l['Product Category']);
  return M.lists[f.list] || [];
}
const canAddNew = c => c.f && c.f.open && ['admin', 'marketing'].includes(S.user.role);
function cascadeFix(l, k, v) { // when a parent dropdown changes, clear children that no longer fit
  const x = {}, M = S.M; const cur = Object.assign({}, l, { [k]: v });
  if (k === 'Product Category' && v && !cur['Main Category']) { const r = M.tree.products.find(r => r[1] === v) || M.tree.services.find(r => r[1] === v); if (r) { x['Main Category'] = r[0]; cur['Main Category'] = r[0]; } }
  if (k === 'Main Category' || k === 'Product/Service') { const cats = C.catOptions(M.tree, cur['Main Category'], cur['Product/Service']); if (cur['Product Category'] && !cats.includes(cur['Product Category'])) { x['Product Category'] = ''; cur['Product Category'] = ''; } }
  if (['Main Category', 'Product Category', 'Product/Service'].includes(k)) { const nm = C.nameOptions(M.tree, cur['Main Category'], cur['Product Category']); if (cur['Product Name'] && (!cur['Product Category'] || (nm.length && !nm.includes(cur['Product Name'])))) x['Product Name'] = ''; }
  return x;
}
function startEdit(td, init) {
  if (S.editing) endEdit(false);
  const l = S.by.get(td.parentNode.dataset.id), c = colOf(td.dataset.k); if (!l || !canEditCol(c, l)) return;
  const t = c.f ? c.f.t : 's'; if (t === 'b') return;
  S.editing = { td, l, c }; td.classList.add('editing');
  const cur = l[c.k] == null ? '' : l[c.k];
  const finish = v => endEdit(true, v), cancel = () => endEdit(false);
  if (t === 's' && (c.f && c.f.casc === 'name') && !optionsFor(c, l).length) return textEditor(td, 't', cur, init, finish, cancel);
  if (t === 's') {
    const opts = optionsFor(c, l), sel = document.createElement('select');
    sel.innerHTML = '<option value=""></option>' + opts.map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('') + (cur && !opts.includes(cur) ? `<option value="${esc(cur)}">${esc(cur)} (not in list)</option>` : '') + (canAddNew(c) ? '<option value="__new__">＋ Add new…</option>' : '');
    sel.value = cur; td.innerHTML = ''; td.appendChild(sel); sel.focus();
    try { if (sel.showPicker) sel.showPicker(); } catch (e) { /* needs a user gesture in some browsers */ }
    sel.onchange = () => { let v = sel.value; if (v === '__new__') { v = (prompt('Add a new value for ' + c.lab + ':') || '').trim(); if (!v) return cancel(); } finish(v); };
    sel.onblur = () => setTimeout(() => { if (S.editing && S.editing.td === td && !S.pop) cancel(); }, 150);
    sel.onkeydown = e => { if (e.key === 'Escape') cancel(); };
  } else if (t === 'm') {
    const opts = optionsFor(c, l).map(v => ({ v, title: S.M.help[v] || '' })), have = C.splitMulti(cur);
    have.forEach(v => { if (!opts.some(o => o.v === v)) opts.push({ v, label: v + ' (not in list)' }); });
    const sel = new Set(have); td.innerHTML = '<span class="mut">choose…</span>';
    popover(td, el => checklist(el, { opts, sel, onChange: () => {} }), () => finish(C.joinMulti(opts.filter(o => sel.has(o.v)).map(o => o.v))));
  } else if (t === 'd') {
    textEditor(td, 'date', cur, null, finish, cancel);
  } else textEditor(td, t === 'n' ? 'number' : t === 'x' ? 'area' : 'text', cur, init, finish, cancel);
}
function textEditor(td, type, cur, init, finish, cancel) {
  const el = document.createElement(type === 'area' ? 'textarea' : 'input'); if (type !== 'area') el.type = type; if (type === 'number') el.step = 'any';
  el.value = init != null ? init : cur; td.innerHTML = ''; td.appendChild(el); el.focus(); if (init == null && el.select && type !== 'date') el.select();
  let done = false; const go = v => { if (!done) { done = true; finish(v); } }, no = () => { if (!done) { done = true; cancel(); } };
  el.onkeydown = e => {
    if (e.key === 'Escape') { e.preventDefault(); no(); }
    else if (e.key === 'Enter' && !(type === 'area' && e.shiftKey)) { e.preventDefault(); go(el.value); }
    else if (e.key === 'Tab') { e.preventDefault(); go(el.value); setTimeout(() => moveSel(e.shiftKey ? -1 : 1, 0), 0); }
  };
  if (type === 'date') el.onchange = () => go(el.value);
  el.onblur = () => go(el.value);
}
function endEdit(commit, v) {
  const e = S.editing; if (!e) return; S.editing = null; closePopSilently();
  const { td, l, c } = e; td.classList.remove('editing');
  if (!commit) return restoreCell(td, l, c);
  commitValue(l, c, v, td);
}
function closePopSilently() { if (S.pop) { const p = S.pop; S.pop = null; p.el.remove(); } }
function restoreCell(td, l, c) { const nt = document.createElement('tbody'); nt.innerHTML = '<tr>' + cellHTML(l, c) + '</tr>'; const n = nt.firstChild.firstChild; td.className = n.className + (S.sel && S.sel.id === l.id && S.sel.k === c.k ? ' sel' : ''); td.innerHTML = n.innerHTML; }
async function commitValue(l, c, v, td) {
  const f = c.f, old = l[c.k] == null ? '' : l[c.k];
  if (f && f.t === 'n') v = v === '' || v == null ? '' : +v; if (f && f.t === 'd') v = v || '';
  if (String(old) === String(v)) return restoreCell(td, l, c);
  if (ST.saving) { toast('Saving - please wait a moment'); return restoreCell(td, l, c); }
  const changes = { [c.k]: v, ...(f ? cascadeFix(l, c.k, v) : {}) };
  stageEdit(l, changes); rerenderRow(l, c.k); // held on screen until Save changes
}
function noticeOf(r) {
  if (r.warn && r.warn.length) toast(r.warn.join(' · '), 'warn');
  if (r.ignored && r.ignored.length) toast('Not changed - your role cannot edit: ' + r.ignored.join(', '), 'warn');
}

// ------------------------------------------------------------------ lead form
const SEC_A = ['Lead', 'Company', 'Requirement', 'Source', 'Handover to sales'], SEC_B = ['Status', 'Quotation', 'Order', 'Delivery', 'Lost after quotation'], SEC_C = ['Lead quality', 'Sales visit', 'Follow-through'];
function newLead(carry) {
  const l = {}; C.FIELDS.forEach(f => (l[f.k] = f.t === 'b' ? false : ''));
  const en = S.f.entity && S.f.entity.size ? [...S.f.entity][0] : 'Tritorc';
  return Object.assign(l, { id: '', entity: en, Date: today(), Disposition: 'Feedback Pending' }, carry || {});
}
function optHTML(list, cur, addNew) {
  return '<option value=""></option>' + list.map(o => `<option value="${esc(o)}"${o === cur ? ' selected' : ''}>${esc(o)}</option>`).join('') + (cur && !list.includes(cur) ? `<option value="${esc(cur)}" selected>${esc(cur)} (not in list)</option>` : '') + (addNew ? '<option value="__new__">＋ Add new…</option>' : '');
}
function ctl(f, l, dis) {
  const v = l[f.k] == null ? '' : l[f.k], n = `name="${esc(f.k)}"`, d = dis ? ' disabled' : '', req = f.req ? ' <span style="color:var(--danger)">*</span>' : '';
  const wide = f.t === 'x' ? ' wide' : '';
  if (f.t === 'b') return `<label class="chk"><input type="checkbox" ${n} ${v ? 'checked' : ''}${d}>${esc(f.k)}</label>`;
  let inner;
  if (f.t === 'x') inner = `<textarea ${n} rows="3"${d}>${esc(v)}</textarea>`;
  else if (f.t === 'd') inner = `<input type="date" ${n} value="${esc(v)}"${d}>`;
  else if (f.t === 'n') inner = `<input type="number" step="any" ${n} value="${esc(v)}"${d}>`;
  else if (f.t === 'm') inner = `<button type="button" class="msb" data-ms="${esc(f.k)}"${d}>${esc(v) || '<span class="mut">choose…</span>'}</button><input type="hidden" ${n} value="${esc(v)}">`;
  else if (f.t === 's') {
    const fake = { f, k: f.k }; const opts = optionsFor(fake, l);
    inner = `<select ${n}${d}>${optHTML(opts, v, !dis && f.open && ['admin', 'marketing'].includes(S.user.role))}</select>`;
    if (f.casc === 'name') inner += `<input type="text" data-alt="Product Name" value="${esc(v)}" hidden${d}>`;
  } else inner = `<input type="text" ${n} value="${esc(v)}"${d}>`;
  return `<label class="${wide}"><span>${esc(f.k)}${req}</span>${inner}</label>`;
}
function openForm(id, carry) {
  const role = S.user.role, isNew = !id;
  const edA = role === 'admin' || role === 'marketing';
  const l = isNew ? newLead(carry) : S.by.get(id); if (!l) return;
  const edB = role === 'admin' || role === 'marketing' || (role === 'sales' && (!S.user.salesperson || C.nzs(l.Salesperson) === C.nzs(S.user.salesperson)));
  const edC = role === 'admin' || role === 'marketing' || edB;
  if (isNew && !edA) return toast('Only marketing and admin users can add leads', 'warn');
  const secHTML = (names, g, dis) => names.map(sn => {
    const fs = C.FIELDS.filter(f => f.g === g && f.sec === sn); if (!fs.length) return '';
    const inputs = fs.filter(f => f.t !== 'a' && !f.fxr), calc = fs.filter(f => f.t === 'a' || f.fxr).sort((a, b) => (a.fxr ? 0 : /INR$/.test(a.k) ? 1 : 2) - (b.fxr ? 0 : /INR$/.test(b.k) ? 1 : 2)), pair = C.FX.find(p => fs.some(f => f.k === p.rate));
    let h = `<div class="sec ${g.toLowerCase()}"><h4>${esc(sn)}</h4><div class="fg">${inputs.map(f => ctl(f, l, dis)).join('')}`;
    if (calc.length) h += `<div class="fx">${calc.map(f => f.fxr ? `<label>Exchange rate (1 unit = ₹)<input type="number" step="any" name="${esc(f.k)}" value="${esc(l[f.k])}"${dis ? ' disabled' : ''}></label>` : `<label>${esc(f.k)}<input class="ro" readonly name="__${esc(f.k)}" value="${f.k.endsWith('INR') ? esc(C.inr(l[f.k])) : esc(l[f.k])}"></label>`).join('')}${pair ? `<div class="note" data-note="${pair.p}">${l[pair.rate] && l[pair.cur] && l[pair.cur] !== 'INR' ? '1 ' + esc(l[pair.cur]) + ' = ₹' + (+l[pair.rate]).toFixed(4) + ' (saved rate)' : ''}</div>` : ''}</div>`;
    return h + '</div></div>';
  }).join('');
  const meta = `${!isNew && window.starHTML ? starHTML(l) : ''}<span class="pill">${isNew ? 'Lead No. is given when you save' : esc(l['Lead No'])}</span>${!isNew && window.brevoPillHTML ? brevoPillHTML(l) : ''}<span class="pill" data-m="date">${esc(C.fmtDate(l.Date))}</span><span class="pill" data-m="month">${esc(C.fmtMonth(l.Month) || '')}</span><span class="pill" data-m="day">${esc(l.Day)}</span><span class="pill" data-m="fy">FY ${esc(l.FY || '')}</span>${l.entity ? `<span class="pill">${esc(l.entity)}</span>` : ''}${l.Disposition ? chipHTML('Disposition', l.Disposition) : ''}${l['Lead Grade'] ? `<span class="st st-${chipClass('Lead Grade', l['Lead Grade'])}">Grade ${esc(l['Lead Grade'])}</span>` : ''}`;
  const d = $('dlg');
  d.innerHTML = `<div class="dh"><div class="hrow">${picAvatarHTML('lead', l, l['Company Name'], l.Name)}<h2>${isNew ? 'New lead' : esc(l['Company Name'] || 'Lead')}</h2>${picLogoHTML(l['Company Name'])}</div><div class="meta">${meta}</div>
    <div class="ftabs"><button type="button" class="ta" data-tab="A">Lead details</button><button type="button" class="tb" data-tab="B">Sales follow-up</button><button type="button" class="tc" data-tab="C">Lead quality &amp; visit</button>${isNew || !window.emailsPaneHTML ? '' : '<button type="button" class="te" data-tab="E">Emails</button>'}${ASK.st.can ? '<button type="button" class="td" data-tab="D">Ask Claude</button>' : ''}</div></div>
    <div class="db"><form id="lf" onsubmit="return false" autocomplete="off">
      <div data-pane="A">${edA ? '' : '<div class="banner a">These details were entered by marketing. You can read them here; the follow-up tab is yours to update.</div>'}
        ${picSectionHTML('lead', l, { canPhoto: edA || edB || edC, canLogo: ['admin', 'marketing', 'events'].includes(role), photoLabel: 'Contact photo', company: l['Company Name'] })}<div class="sec a"><h4>Entity</h4><div class="fg"><label>Company entity<select name="entity"${edA ? '' : ' disabled'}>${optHTML(C.ENTITIES, l.entity)}</select></label></div></div>${secHTML(SEC_A, 'A', !edA)}</div>
      <div data-pane="B" hidden>${edB ? '' : `<div class="banner">${role === 'sales' && S.user.salesperson && !edB ? 'This lead is assigned to ' + esc(l.Salesperson || 'nobody yet') + ', so you can only view it.' : 'The sales team fills in this part after handover. You can read it here.'}</div>`}${secHTML(SEC_B, 'B', !edB)}</div>
      <div data-pane="C" hidden>${edC ? '' : '<div class="banner">Sales and marketing fill in this part. You can read it here.</div>'}${ASK.st.can && ASK.st.configured && edC ? assessHTML() : ''}<div class="scorebox" id="scoreBox"></div>${secHTML(SEC_C, 'C', !edC)}</div>
      ${isNew || !window.emailsPaneHTML ? '' : `<div data-pane="E" hidden>${emailsPaneHTML()}</div>`}
      ${ASK.st.can ? '<div data-pane="D" hidden><div id="askForm"></div></div>' : ''}
    </form></div>
    <div class="df"><button type="button" id="fSave"${edA || edB || edC ? '' : ' disabled'}>Save${isNew ? ' lead' : ' changes'}</button>${isNew ? '<button type="button" class="g" id="fSaveNew">Save and add another</button>' : ''}<button type="button" class="g" id="fCancel">Close</button><span class="grow"></span>
      <span class="mut" style="font-size:12px">${l._at ? 'Last saved by ' + esc(l._by || '?') + ' on ' + esc(new Date(l._at).toLocaleString()) : ''}</span>${['admin', 'marketing'].includes(role) && !isNew ? '<button type="button" class="d" id="fDel">Delete</button>' : ''}</div>`;
  const form = $('lf');
  const showPane = p => { d.querySelectorAll('[data-pane]').forEach(x => (x.hidden = x.dataset.pane !== p)); d.querySelectorAll('.ftabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === p)); };
  d.querySelectorAll('.ftabs button').forEach(b => (b.onclick = () => showPane(b.dataset.tab)));
  delete d.dataset.dirty; ['input', 'change'].forEach(ev => form.addEventListener(ev, e => { if (!e.target.closest('#picSec')) d.dataset.dirty = '1'; })); // pictures are saved the moment they are added, so they are not an unsaved change
  d.oncancel = e => { if (d.dataset.dirty && !confirm('Close without saving your changes?')) e.preventDefault(); };
  showPane(!edA && edB ? 'B' : 'A');
  wireForm(form, l, isNew);
  if (!isNew && window.emailsWire) emailsWire(d, form, l);
  const scoreNow = () => { // live score while the form is filled in
    const t = { Date: l.Date }; ['Company Size', 'Possible Distributor', 'Other Verticals', 'Account Type', 'Province / Region', 'Worth Doing Business With', 'Visit Status', 'Salesperson Rating', 'Purchase Timeline'].forEach(k => { if (form.elements[k]) t[k] = form.elements[k].value; });
    const s = C.score(t); $('scoreBox').innerHTML = `<b>Lead score ${s.filled ? s.total : '–'} / 100${s.grade ? ' · grade ' + s.grade : ''}</b> <span class="mut">${s.filled < 2 ? 'answer at least two questions below to get a grade' : s.parts.filter(p => p.pts || p.max).map(p => esc(p.label) + ' ' + p.pts + '/' + p.max).join(' · ')}</span>`;
  };
  scoreNow(); ['input', 'change'].forEach(ev => form.addEventListener(ev, scoreNow));
  if (ASK.st.can) { const af = d.querySelector('#askForm'); if (af) askUI(af, { msgs: [], context: () => (l.id ? { kind: 'lead', id: l.id } : null), prompts: l.id ? ASK_PROMPTS_LEAD : ['What kind of company would a lead like this come from?'] }); assessWire(d, { kind: 'lead', id: l.id, form, fields: ['Company Name', 'Country', 'Location', 'India State', 'Province / Region', 'Industry Type', 'Customer Type', 'Designation', 'Requirement', 'Main Category', 'Product Category', 'Product Name', 'Source'] }); }
  picWire(d, 'lead', l, { companyInput: form.elements['Company Name'], canPhoto: edA || edB || edC, canLogo: ['admin', 'marketing', 'events'].includes(role), photoLabel: 'Contact photo', getCompany: () => (form.elements['Company Name'] ? form.elements['Company Name'].value : l['Company Name']), getName: () => (form.elements.Name ? form.elements.Name.value : l.Name) });
  $('fCancel').onclick = () => { if (d.dataset.dirty && !confirm('Close without saving your changes?')) return; d.close(); };
  const save = again => async () => {
    const v = collectForm(form, l, edA, edB, edC); if (!v) return;
    try {
      const r = await api('/api/leads', 'POST', { lead: Object.assign({ id: isNew ? undefined : l.id }, v) }); upsert(r.lead); noticeOf(r);
      { const sp = String(r.lead.Salesperson || '').trim().toLowerCase(), ph = r.lead['Salesperson Phone'] || '', em = r.lead['Salesperson Email'] || ''; if (sp && (ph || em)) { S.M.contacts = Object.assign({}, S.M.contacts, { [sp]: { phone: ph, email: em } }); } }
      delete d.dataset.dirty; d.close(); toast('Saved ' + r.lead['Lead No']); if (S.tab === 'grid') { isNew ? renderBody() : rerenderRow(r.lead, null); } else renderCurrent();
      if (again) openForm(null, { entity: r.lead.entity, Date: r.lead.Date, 'Created By': r.lead['Created By'], Source: r.lead.Source });
    } catch (e) { toast(e.message, 'bad'); }
  };
  $('fSave').onclick = save(false); if ($('fSaveNew')) $('fSaveNew').onclick = save(true);
  if ($('fDel')) $('fDel').onclick = async () => { if (!confirm('Delete lead ' + l['Lead No'] + ' (' + l['Company Name'] + ') permanently?')) return; await api('/api/leads', 'DELETE', { ids: [l.id] }); S.L = S.L.filter(x => x.id !== l.id); S.by.delete(l.id); d.close(); renderCurrent(); toast('Deleted'); };
  d.classList.remove('fl-drawer', 'ev-drawer'); if (window.formLook) formLook(d, l, { kind: 'lead', isNew });
  d.showModal();
  if (!isNew && role === 'sales' && edB && !l['Lead Opened On']) api('/api/leads/patch', 'POST', { id: l.id, changes: { 'Lead Opened On': today() } }).then(r => { upsert(r.lead); l['Lead Opened On'] = r.lead['Lead Opened On']; if (S.tab === 'grid') rerenderRow(r.lead, null); }).catch(() => { /* not important */ });
}
function collectForm(form, l, edA, edB, edC) {
  const o = {}; let bad = false;
  form.querySelectorAll('label.bad').forEach(x => x.classList.remove('bad'));
  C.FIELDS.forEach(f => {
    if (f.t === 'a') return; if ((f.g === 'A' && !edA) || (f.g === 'B' && !edB) || (f.g === 'C' && !edC)) return;
    let el = form.elements[f.k]; if (!el) return;
    if (f.casc === 'name') { const alt = form.querySelector('[data-alt]'); if (alt && !alt.hidden) el = alt; }
    o[f.k] = f.t === 'b' ? el.checked : el.value;
    if (f.req && !String(o[f.k]).trim()) { bad = true; el.closest('label').classList.add('bad'); }
  });
  if (edA) o.entity = form.elements.entity.value;
  if (bad) { toast('Please fill the fields marked in red (Date and Company Name are required)', 'warn'); const p = form.querySelector('label.bad'); if (p) { form.closest('dialog').querySelector('.ftabs button[data-tab=A]').click(); p.scrollIntoView({ block: 'center' }); } return null; }
  return o;
}
const fxCache = new Map();
async function fxRate(cur, date) {
  const k = cur + '|' + (date || 'latest'); if (fxCache.has(k)) return fxCache.get(k);
  const r = await api('/api/fx?cur=' + encodeURIComponent(cur) + (date ? '&date=' + date : '')); if (r.rate) fxCache.set(k, r); return r;
}
const SRC = { live: 'live rate', cache: 'saved rate', same: '', fallback: 'approximate fallback rate', 'cache (old)': 'older saved rate' };
function wireForm(form, l, isNew) {
  const el = n => form.elements[n], tokens = {};
  const calc = () => {
    const set = (k, v) => { const e = el('__' + k); if (e) e.value = v; };
    const D = el('Date').value; set('Time to Send Quotation', C.dd(D, el('Quotation Sent Date') ? el('Quotation Sent Date').value : ''));
    set('Conversion Time', C.dd(D, el('Booking Date').value)); set('Delivery Time', C.dd(el('Booking Date').value, el('Delivery Date').value));
    const dt = form.closest('dialog'), x = C.ymd(D);
    if (x) { dt.querySelector('[data-m=date]').textContent = C.fmtDate(x); dt.querySelector('[data-m=month]').textContent = C.fmtMonth(x.slice(0, 7)); dt.querySelector('[data-m=day]').textContent = C.WD[new Date(x + 'T00:00:00Z').getUTCDay()]; dt.querySelector('[data-m=fy]').textContent = 'FY ' + C.fyOf(x); }
  };
  const fx = async (p, refetch) => {
    const v = C.num(el(p.value).value), cur = el(p.cur).value, dt = el(p.date).value, rate = el(p.rate), out = el('__' + p.inr), note = form.querySelector(`[data-note="${p.p}"]`);
    if (!rate) return;
    if (v === '' || !cur) { rate.value = ''; out.value = ''; note.textContent = ''; return; }
    if (cur === 'INR') { rate.value = 1; out.value = C.inr(v); note.textContent = 'Rupees - no conversion needed'; return; }
    if (refetch || rate.value === '') {
      const tk = (tokens[p.p] = (tokens[p.p] || 0) + 1); note.textContent = 'Looking up the ' + cur + ' rate…';
      let r; try { r = await fxRate(cur, dt); } catch (e) { r = { rate: null }; }
      if (tk !== tokens[p.p]) return;
      if (!r.rate) { rate.value = ''; out.value = ''; note.textContent = 'No exchange rate found for ' + cur + ' - type the rate (₹ per 1 ' + cur + ') in the box.'; return; }
      rate.value = Math.round(r.rate * 1e6) / 1e6; note.textContent = '1 ' + cur + ' = ₹' + r.rate.toFixed(4) + (dt ? ' on ' + C.fmtDate(dt) : ' today') + (SRC[r.src] ? ' · ' + SRC[r.src] : '') + (r.src === 'fallback' ? ' - please check' : '');
    }
    out.value = C.inr(v * +rate.value);
  };
  const d0 = el('Salesperson') ? spDetails(el('Salesperson').value) : {}, spAuto = { 'Salesperson Phone': d0.phone || '', 'Salesperson Email': d0.email || '', Team: d0.team || '', 'Team Manager': d0.manager || '' };
  // New lead: tick "Email Verified" as soon as an e-mail is typed, except for webinar leads (those are ticked by hand).
  if (isNew && el('Email') && el('Email Verified')) {
    let manual = false; // the person ticked / unticked it themselves: leave it alone from then on
    const isWebinar = () => /webinar/i.test((el('Source') && el('Source').value) || '');
    const autoVerify = () => {
      if (manual || el('Email Verified').disabled) return;
      el('Email Verified').checked = !isWebinar() && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(el('Email').value.trim());
    };
    el('Email Verified').addEventListener('change', () => (manual = true));
    el('Email').addEventListener('input', autoVerify);
    if (el('Source')) el('Source').addEventListener('change', autoVerify);
  }
  form.addEventListener('change', async e => {
    const n = e.target.name || '';
    if (n === 'Main Category' || n === 'Product Category' || n === 'Product/Service') fillCascade(form, n);
    if (n === 'Salesperson') { // fill in the salesperson's phone, e-mail, team and team manager; a box you typed in yourself is left alone
      const d = spDetails(el('Salesperson').value), now = { 'Salesperson Phone': d.phone, 'Salesperson Email': d.email, Team: d.team, 'Team Manager': d.manager };
      Object.keys(now).forEach(k => {
        const f = el(k); if (!f || f.disabled) return; const v = now[k] || '';
        if (f.value && f.value !== spAuto[k]) return; // the person's own entry, not one we filled
        if (v && f.tagName === 'SELECT' && ![...f.options].some(o => o.value === v)) f.insertAdjacentHTML('beforeend', `<option value="${esc(v)}">${esc(v)}</option>`);
        f.value = v; spAuto[k] = v;
      });
    }
    if (n === 'Location' || n === 'Country') { const st = el('India State'); if (st && !st.value && /^india$/i.test(el('Country').value)) { const g = C.guessState(el('Location').value, 'India'); if (g) st.value = g; } }
    if (e.target.tagName === 'SELECT' && e.target.value === '__new__') { const v = (prompt('Add a new value for ' + n + ':') || '').trim(); e.target.value = ''; if (v) { e.target.insertAdjacentHTML('beforeend', `<option value="${esc(v)}">${esc(v)}</option>`); e.target.value = v; } }
    if (['Date', 'Quotation Sent Date', 'Booking Date', 'Delivery Date'].includes(n)) calc();
    C.FX.forEach(p => { if (n === p.cur || n === p.date) fx(p, true); else if (n === p.value) fx(p, false); });
  });
  C.FX.forEach(p => { const r = el(p.rate); if (r) r.addEventListener('input', () => { const v = C.num(el(p.value).value); el('__' + p.inr).value = v === '' || r.value === '' ? '' : C.inr(v * +r.value); form.querySelector(`[data-note="${p.p}"]`).textContent = 'Rate entered by hand'; }); });
  form.addEventListener('click', e => {
    const b = e.target.closest('.msb'); if (!b || b.disabled) return;
    const k = b.dataset.ms, f = FM[k], hid = el(k), have = C.splitMulti(hid.value);
    const opts = optionsFor({ f, k }, l).map(v => ({ v, title: S.M.help[v] || '' })); have.forEach(v => { if (!opts.some(o => o.v === v)) opts.push({ v, label: v + ' (not in list)' }); });
    const sel = new Set(have);
    popover(b, pe => { pe.style.minWidth = Math.max(220, b.offsetWidth) + 'px'; checklist(pe, { opts, sel, onChange: () => { const v = C.joinMulti(opts.filter(o => sel.has(o.v)).map(o => o.v)); hid.value = v; b.innerHTML = esc(v) || '<span class="mut">choose…</span>'; hid.dispatchEvent(new Event('change', { bubbles: true })); } }); });
  });
  fillCascade(form, null);
  calc();
}
// ---- choosing a salesperson on the lead form fills in the rest of their details:
// phone and e-mail from Admin > Salesperson records (the name is matched even when spelled a little differently, e.g. "Aziz" / "AZIZ ABBAS SAYED"),
// team and team manager from that salesperson's most recent lead.
const spWords = n => String(n == null ? '' : n).toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean);
const spNear = (a, b) => { // the same word, or one letter different / missing (words of 4+ letters)
  if (a === b) return true; if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.length === b.length ? a.slice(i + 1) === b.slice(i + 1) : a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
};
let SP_PEOPLE = null, SP_SRC = null;
function spPeople() { // one entry per person; a row that lists several people (names split by comma, & or "and", with several e-mails) becomes one entry each
  const recs = (S.M && S.M.salespersons) || []; if (SP_SRC === recs && SP_PEOPLE) return SP_PEOPLE; SP_SRC = recs; SP_PEOPLE = [];
  recs.forEach(r => {
    const parts = String(r.name || '').split(/\s*(?:,|&|\band\b)\s*/i).map(x => x.trim()).filter(Boolean), emails = String(r.email || '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
    if (parts.length < 2) { SP_PEOPLE.push(r); return; }
    parts.forEach((p, i) => { const w = spWords(p)[0] || '';
      const own = emails.find(e => { const loc = spWords(e.split('@')[0].replace(/[._-]/g, ' ')).join(' '), f = loc.split(' ')[0] || ''; return w && f && (spNear(w, f) || (f.length >= 3 && w.startsWith(f)) || (w.length >= 3 && f.startsWith(w))); });
      SP_PEOPLE.push(Object.assign({}, r, { name: p, email: own || (emails.length === parts.length ? emails[i] : emails.length === 1 ? emails[0] : '') })); });
  });
  return SP_PEOPLE;
}
function spRecord(name) { // the one record that fits this name (none when it is unclear which)
  const recs = spPeople(), lw = spWords(name), k = lw.join(' '); if (!k) return null;
  const exact = recs.find(r => spWords(r.name).join(' ') === k); if (exact) return exact;
  const fits = (r, useEmail) => { const rw = spWords(r.name), ew = useEmail ? spWords(String(r.email || '').split(',')[0].split('@')[0].replace(/[._-]/g, ' ')).slice(0, 1) : []; // the e-mail's first word helps when a name is spelled differently
    return rw.length && (lw.every(w => rw.concat(ew).some(u => spNear(w, u))) || (!useEmail && rw.every(w => lw.some(u => spNear(w, u))))); };
  let hits = recs.filter(r => fits(r, false)); if (!hits.length) hits = recs.filter(r => fits(r, true)); // a direct name match wins over one that needed the e-mail
  return hits.length === 1 ? hits[0] : null;
}
function spLatest(name) { // this salesperson's newest lead that has a team or a team manager
  const k = String(name || '').trim().toLowerCase(); let best = null; if (!k) return null;
  for (const l of S.L) { if (String(l.Salesperson || '').trim().toLowerCase() !== k || !(l.Team || l['Team Manager'])) continue; if (!best || String(l.Date || '') > String(best.Date || '')) best = l; }
  return best;
}
function spDetails(name) {
  const c = (S.M.contacts || {})[String(name || '').trim().toLowerCase()] || {}, r = spRecord(name), last = spLatest(name);
  const grp = r ? { INDIA: 'Domestic', APAC: 'APAC', UAE: 'UAE' }[String(r.g || '').trim().toUpperCase()] || '' : '', teams = (S.M.lists && S.M.lists.Team) || [];
  return { phone: (r && r.phone) || c.phone || '', email: (r && r.email) || c.email || '', team: (last && last.Team) || (teams.includes(grp) ? grp : ''), manager: (last && last['Team Manager']) || '' };
}
function fillCascade(form, changed) {
  const el = n => form.elements[n]; if (!el('Main Category')) return;
  const cur = { 'Main Category': el('Main Category').value, 'Product/Service': el('Product/Service').value, 'Product Category': el('Product Category').value, 'Product Name': (form.querySelector('[data-alt]') && !form.querySelector('[data-alt]').hidden ? form.querySelector('[data-alt]') : el('Product Name')).value };
  if (changed === 'Product Category' && cur['Product Category'] && !cur['Main Category']) { const r = S.M.tree.products.find(r => r[1] === cur['Product Category']) || S.M.tree.services.find(r => r[1] === cur['Product Category']); if (r) { el('Main Category').value = r[0]; cur['Main Category'] = r[0]; } }
  const cats = C.catOptions(S.M.tree, cur['Main Category'], cur['Product/Service']);
  if (changed === 'Main Category' || changed === 'Product/Service') { if (cur['Product Category'] && !cats.includes(cur['Product Category'])) cur['Product Category'] = ''; }
  el('Product Category').innerHTML = optHTML(cats, cur['Product Category']);
  const names = C.nameOptions(S.M.tree, cur['Main Category'], cur['Product Category']), nm = el('Product Name'), alt = form.querySelector('[data-alt]');
  if (changed && changed !== null) { if (names.length && cur['Product Name'] && !names.includes(cur['Product Name'])) cur['Product Name'] = ''; if (!cur['Product Category']) cur['Product Name'] = ''; }
  if (names.length || !cur['Product Category']) { nm.hidden = false; nm.disabled = nm.closest('label').querySelector('select').disabled && false; alt.hidden = true; nm.innerHTML = optHTML(names, cur['Product Name']); }
  else { nm.hidden = true; alt.hidden = false; alt.value = cur['Product Name']; }
  if (names.length || !cur['Product Category']) { const dis = el('Main Category').disabled; nm.disabled = dis; }
}

// ------------------------------------------------------------------ tabs, user menu, boot
function showTab(t) {
  S.tab = t; saveState(); document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  ['grid', 'lb', 'rep', 'lib', 'io', 'adm'].forEach(s => ($(s).hidden = s !== t)); closePop(); refreshFilterUI(); if (window.deskTab) deskTab(t);
  if (t === 'grid') { if (syncExtras()) layoutGrid(); else renderBody(); } else if (t === 'lb') { if (window.renderLeaderboard) renderLeaderboard(); } else if (t === 'rep') renderReports(); else if (t === 'lib') { if (window.renderLibrary) renderLibrary(); } else if (t === 'io') renderIO(); else if (t === 'adm') renderAdmin();
}
$('tabs').onclick = e => { const b = e.target.closest('button'); if (b && !(window.deskTabClick && deskTabClick(b.dataset.t))) showTab(b.dataset.t); };
$('newBtn').onclick = () => openForm(null);
$('umBtn').onclick = e => popover(e.currentTarget, el => {
  el.style.minWidth = '230px';
  el.innerHTML = `<div style="padding:8px 12px"><b>${esc(S.user.name)}</b><div class="mut">${esc(S.roles[S.user.role] || S.user.role)}</div></div><div class="mut" style="padding:0 12px 8px;font-size:12px">Program version ${esc(S.version || '')}</div><div class="pf" style="justify-content:flex-start"><button class="g" id="umPw">Change password</button><button class="g" id="umOut">Sign out</button></div>`;
  el.querySelector('#umPw').onclick = () => { closePop(); askPassword(false); }; el.querySelector('#umOut').onclick = () => { closePop(); signOut(); };
});
boot();
