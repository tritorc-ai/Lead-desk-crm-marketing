/* Lead Desk: the Leads tab as a readable list (Table or Cards) on top of the same filters as the spreadsheet (Sheet).
   Also: the star (important) on every lead, and each lead's e-mail status from Brevo (read / unread / sent / unsent). */
'use strict';
const DK = { view: ['table', 'cards', 'sheet'].includes(ls.get('crm_view')) ? ls.get('crm_view') : 'table', shown: 60, sort: { k: 'date', d: -1 }, inited: false, allf: false, io: null };
const BV = { rev: -1, map: {}, configured: false, lastSync: '', complete: false, lastError: '', look: 90, loaded: false };
const STEP = 60;

// ------------------------------------------------------------------ small helpers
const SHORT_C = { 'Saudi Arabia': 'KSA', 'United Arab Emirates': 'UAE', 'United States of America': 'USA', 'United Kingdom': 'UK' };
const cShort = c => SHORT_C[c] || c;
const nf = n => Number(n || 0).toLocaleString('en-IN');
const dshort = s => { if (!C.isYmd(s)) return ''; const y = s.slice(0, 4); return +s.slice(8) + ' ' + C.MON[+s.slice(5, 7) - 1] + (y === today().slice(0, 4) ? '' : ' ' + y); };
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const one = id => (S.f[id] && S.f[id].size === 1 ? [...S.f[id]][0] : '');
function toggleMulti(id, v) { // add / remove one value in a multi-select filter (country chips)
  if (!v) delete S.f[id]; else { const s = S.f[id] || (S.f[id] = new Set()); if (s.has(v)) s.delete(v); else s.add(v); if (!s.size) delete S.f[id]; }
  filtersChanged();
}
function setOne(id, v) { if (v) S.f[id] = new Set([v]); else delete S.f[id]; filtersChanged(); }
const AVC = [['#fde4d3', '#b5541f'], ['#fde0ea', '#b4234a'], ['#e1ecfd', '#2a55c4'], ['#e4f5ea', '#1f7a4a'], ['#ece8fd', '#5b45c9'], ['#fdf1d6', '#94600a'], ['#dff4f3', '#11706b']];
const avc = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return AVC[h % AVC.length]; };
const inrV = v => '₹' + C.compact(v).replace(' ', '\u202f');

// ------------------------------------------------------------------ star (important)
function starHTML(l) {
  const on = !!l.Starred, ro = !S.user || S.user.role === 'viewer';
  return `<button type="button" class="star${on ? ' on' : ''}" data-star="${esc(l.id)}" aria-pressed="${on}" aria-label="${on ? 'Starred, remove star' : 'Star this lead'}" title="${ro ? (on ? 'Starred' : 'Not starred') : on ? 'Starred as important. Click to remove the star' : 'Mark as important'}"${ro ? ' disabled' : ''}>${on ? '★' : '☆'}</button>`;
}
function paintStar(id, on) { document.querySelectorAll(`[data-star="${CSS.escape(id)}"]`).forEach(b => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.textContent = on ? '★' : '☆'; b.title = on ? 'Starred as important. Click to remove the star' : 'Mark as important'; b.closest('tr,.dcard') && b.closest('tr,.dcard').classList.toggle('is-star', on); }); }
async function toggleStar(id) {
  const l = S.by.get(id); if (!l || S.user.role === 'viewer') return;
  const on = !l.Starred; l.Starred = on; paintStar(id, on);
  try { const r = await api('/api/leads/star', 'POST', { id, on }); upsert(r.lead); if (S.f.star) renderCurrent(true); else deskKpis(); }
  catch (e) { l.Starred = !on; paintStar(id, !on); toast(e.message, 'bad'); }
}
document.addEventListener('click', e => { // stars outside the sheet (the sheet handles its own clicks)
  const b = e.target.closest && e.target.closest('[data-star]'); if (!b || b.closest('#gwrap')) return;
  e.preventDefault(); e.stopPropagation(); toggleStar(b.dataset.star);
}, true);

// ------------------------------------------------------------------ Brevo e-mail status
const MAIL_LAB = { read: 'Read', unread: 'Unread', sent: 'Sent', bounced: 'Bounced', unsent: 'Unsent', noemail: 'No email', notsynced: 'Not checked' };
const EMAIL_RX = /[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g;
const leadEmails = l => [...new Set((String(l.Email || '').match(EMAIL_RX) || []).map(x => x.toLowerCase()))];
function brevoInfo(l) {
  const ems = leadEmails(l); if (!ems.length) return { s: 'noemail' };
  const recs = ems.map(e => [e, BV.map[e]]).filter(x => x[1]);
  if (!recs.length) return { s: BV.complete ? 'unsent' : 'notsynced', email: ems[0] };
  recs.sort((a, b) => (a[1][3] < b[1][3] ? 1 : -1));
  const [email, r] = recs[0]; return { s: r[0], n: r[1], o: r[2], ls: r[3], lo: r[4], sub: r[5], email };
}
function brevoLabel(l) { return MAIL_LAB[brevoInfo(l).s]; }
function brevoTitle(i) {
  if (i.s === 'noemail') return 'This lead has no e-mail address';
  if (i.s === 'notsynced') return BV.configured ? 'Not checked in Brevo yet. The first pass over all addresses takes a few runs; “Check now” checks this lead at once.' : 'Brevo is not connected yet (Admin, Brevo e-mail)';
  if (i.s === 'unsent') return 'No e-mail found in Brevo for ' + i.email + ' (last ' + BV.look + ' days of transactional mail, all campaigns)';
  const d = s => (s ? new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  return (i.sub ? '“' + i.sub + '”\n' : '') + 'Last e-mail ' + d(i.ls) + (i.lo ? ' · opened ' + d(i.lo) : '') + '\n' + i.n + ' e-mail' + (i.n === 1 ? '' : 's') + ' · ' + i.o + ' opened';
}
function mailCellHTML(l) { // status and, under it, when the newest e-mail went out
  const i = brevoInfo(l), d = i.ls ? new Date(i.ls) : null;
  return brevoPillHTML(l) + (d && !isNaN(d) ? `<div class="mail-d" title="${esc(d.toLocaleString())}">Last sent ${esc(d.getDate() + ' ' + C.MON[d.getMonth()] + (d.getFullYear() === new Date().getFullYear() ? '' : ' ' + d.getFullYear()))}</div>` : '');
}
function brevoPillHTML(l) {
  const i = brevoInfo(l);
  if (i.s === 'noemail') return '<span class="mail m-noemail" title="This lead has no e-mail address">No email</span>';
  return `<button type="button" class="mail m-${i.s}" data-mail="${esc(l.id)}" title="${esc(brevoTitle(i))}"><i aria-hidden="true"></i>${MAIL_LAB[i.s]}${i.n > 1 ? `<small>${i.n}</small>` : ''}</button>`;
}
async function brevoLoad() {
  try { const r = await api('/api/brevo/map'); Object.assign(BV, { rev: r.rev, map: r.emails || {}, configured: r.configured, lastSync: r.lastSync, complete: !!r.complete, lastError: r.lastError, look: r.lookbackDays || 90, loaded: true }); }
  catch (e) { return; }
  if (S.tab === 'grid') renderCurrent(true);
}
function brevoCheck(rev) { if (rev != null && rev !== BV.rev) brevoLoad(); }
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-mail]'); if (!b) return;
  e.preventDefault(); e.stopPropagation(); if (S.pop && S.pop.anchor === b) return closePop();
  popover(b, el => { el.classList.add('mailpop'); mailPop(el, b.dataset.mail); });
}, true);
async function mailPop(el, id) {
  const l = S.by.get(id); if (!l) return;
  el.innerHTML = '<div class="mp-h"><b>E-mail status</b><span class="mut">from Brevo</span></div><div class="mp-b mut">Loading…</div>';
  let r; try { r = await api('/api/brevo/lead?id=' + encodeURIComponent(id)); } catch (e) { el.querySelector('.mp-b').textContent = e.message; return; }
  const dt = s => (s ? new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const body = !r.configured && !r.lastSync ? `<p>Brevo is not connected yet.${['admin', 'marketing'].includes(S.user.role) ? ' Add the API key under <b>Admin, Brevo e-mail</b>.' : ' Ask an admin or marketing user to connect it.'}</p>`
    : r.records.map(x => {
      const st = x.status || 'notsynced';
      const msgs = x.messages.length ? `<ul class="mp-l">${x.messages.slice(0, 8).map(m => `<li><span class="mail m-${m.status}"><i></i>${MAIL_LAB[m.status]}</span><div><div class="mp-s">${esc(m.sub || '(no subject)')}</div><div class="mut">${m.src === 'cmp' ? 'Campaign' : 'Transactional'} · sent ${esc(dt(m.at))}${m.openedAt ? ' · opened ' + esc(dt(m.openedAt)) : ''}${m.proxy ? ' · opened by a mail privacy service, the person may not have seen it' : ''}${m.bounce ? ' · ' + esc(m.bounce) : ''}${m.spam ? ' · marked as spam' : ''}${m.unsub ? ' · unsubscribed' : ''}</div></div></li>`).join('')}</ul>${x.messages.length > 8 ? `<div class="mut">and ${x.messages.length - 8} older</div>` : ''}`
        : `<p class="mut">${st === 'notsynced' ? 'Not checked in Brevo yet.' : 'Nothing was sent to this address through Brevo (transactional mail of the last ' + BV.look + ' days, and all campaigns).'}</p>`;
      return `<div class="mp-e"><div class="mp-a"><span class="mail m-${st}"><i></i>${MAIL_LAB[st]}</span><b>${esc(x.email)}</b></div>${msgs}</div>`;
    }).join('');
  el.innerHTML = `<div class="mp-h"><b>E-mail status</b><span class="mut">from Brevo</span></div><div class="mp-b">${body}</div><div class="pf"><span class="mut">${r.lastSync ? 'Brevo last read ' + esc(dt(r.lastSync)) : ''}</span>${r.configured && S.user.role !== 'viewer' ? '<button type="button" class="g" id="mpRef">Check now</button>' : ''}</div>`;
  const rb = el.querySelector('#mpRef'); if (rb) rb.onclick = async () => {
    rb.disabled = true; rb.textContent = 'Checking…';
    try { const m = await api('/api/brevo/refresh', 'POST', { id }); Object.assign(BV, { rev: m.rev, map: m.emails || {}, lastSync: m.lastSync, complete: !!m.complete, configured: m.configured }); deskRow(S.by.get(id)); document.querySelectorAll(`.dh [data-mail="${CSS.escape(id)}"]`).forEach(x => (x.outerHTML = brevoPillHTML(S.by.get(id)))); if (S.pop && S.pop.el === el) mailPop(el, id); }
    catch (e) { toast(e.message, 'bad'); rb.disabled = false; rb.textContent = 'Check now'; }
  };
}

// ------------------------------------------------------------------ one lead in the list
function avatarHTML(l) {
  const lg = picLogo(l['Company Name']), f = picPhoto('lead', l.id), [bg, fg] = avc(l.Name || l['Company Name'] || l.id);
  if (lg) return `<span class="dav lg" title="${esc(l['Company Name'])}"><img data-pic="${lg}" alt="" hidden></span>`;
  return `<span class="dav" style="background:${bg};color:${fg}">${f ? `<img data-pic="${f}" alt="" hidden>` : esc(picInitials(l.Name, l['Company Name']))}</span>`;
}
function tagsHTML(l) {
  const t = [], add = (txt, cls, title) => { if (txt && t.length < 4) t.push(`<span class="tag ${cls}"${title ? ` title="${esc(title)}"` : ''}>${esc(txt)}</span>`); };
  const place = l['Province / Region'] || l['India State'] || (one('Country') ? '' : l.Country);
  if (place) add('📍 ' + place, 't-loc', 'Location');
  const first = v => String(v || '').split(/\s*[·(]\s*/)[0].trim();
  if (l['Company Size']) add(first(l['Company Size']).replace(/^Tier (\d).*/, 'Tier $1'), 't-green', 'Company size: ' + l['Company Size']);
  if (l['Account Type']) add(first(l['Account Type']).replace(/ account$/i, ''), 't-grey', l['Account Type']);
  if (l['Worth Doing Business With']) add(l['Worth Doing Business With'], /strategic|good/i.test(l['Worth Doing Business With']) ? 't-green' : 't-grey', 'Worth doing business with');
  if (l['Lead Type']) add(l['Lead Type'], { Hot: 't-rose', Warm: 't-amber' }[l['Lead Type']] || 't-grey', 'Lead type');
  if (l['Main Category']) add(String(l['Main Category']).replace(/\s*Segment$/i, ''), 't-violet', 'Main category');
  if (l['Existing Customer'] === 'Yes') add('Existing customer', 't-grey');
  return t.join('');
}
const whyTip = l => esc("Why " + l["Conversion Probability %"] + "%?\n" + C.convWhy(l).why.map((w, i) => (i + 1) + ". " + w).join("\n"));
function probHTML(l) {
  const p = l['Conversion Probability %']; if (p === '' || p == null) return '<span class="mut">—</span>';
  const k = p >= 70 ? 'hi' : p >= 40 ? 'mid' : p >= 20 ? 'lo' : 'vlo';
  return `<span class="pbadge p-${k}" title="${whyTip(l)}">${esc(p)}%</span><div class="pbar"><i style="width:${+p}%"></i></div>`;
}
function gradeHTML(l, noProb) {
  const g = l['Lead Grade'], q = l['ABC Lead Qualification'], cls = x => ({ A: 'g-a', B: 'g-b', C: 'g-c', D: 'g-d' }[x] || 'g-d');
  const pill = g ? `<span class="gpill ${cls(g)}" title="Lead grade from the lead-quality answers, score ${esc(l['Lead Score'])} of 100">${esc(g)}<small>${esc(l['Lead Score'])}</small></span>`
    : q ? `<span class="gpill ${cls(q)}" title="Lead qualification ${esc(q)}">${esc(q)}</span>` : '<span class="mut">—</span>';
  const r = Math.max(0, Math.min(5, +l['Salesperson Rating'] || 0));
  const cp = l['Conversion Probability %'], prob = cp === '' || cp == null ? '' : `<div class="cprob" title="${whyTip(l)}">${esc(cp)}% likely</div>`;
  return pill + (noProb ? '' : prob) + `<div class="stars" title="${r ? 'Salesperson rating ' + r + ' of 5' : 'Salesperson rating not given'}" aria-label="${r ? 'Rated ' + r + ' of 5' : 'Not rated'}">${'<b>★</b>'.repeat(r)}${'★'.repeat(5 - r)}</div>`;
}
function stHTML(l) {
  const d = l.Disposition; if (!d) return '<span class="mut">—</span>';
  const k = /won|^sale/i.test(d) ? 'green' : /lost/i.test(d) ? 'slate' : /quotation sent/i.test(d) ? 'violet' : /feedback pending|^new/i.test(d) ? 'blue' : /contact/i.test(d) ? 'teal' : 'grey';
  return `<span class="spill s-${k}">${esc(d)}</span>`;
}
function valueOf(l) { return C.isSale(l) && +l['Revenue INR'] ? +l['Revenue INR'] : +l['Quote Value INR'] || 0; }
function moneyCell(inrv, cur, orig, what) {
  if (!+inrv) return '<span class="mut">—</span>';
  return `<span title="${esc(what + (cur && cur !== 'INR' && orig ? ': ' + cur + ' ' + C.inr(orig) : ''))}">${inrV(+inrv)}</span>`;
}
const qvHTML = l => moneyCell(l['Quote Value INR'], l['Currency 1'], l['Quotation Value'], 'Quoted');
const svHTML = l => moneyCell(l['Revenue INR'], l['Currency 2'], l['Revenue Generated'], 'Order value');
const idHTML = v => (v ? `<span class="idv" title="${esc(v)}">${esc(v)}</span>` : '<span class="mut">—</span>');
function valHTML(l) {
  const v = valueOf(l); if (!v) return '<span class="mut">—</span>';
  const won = C.isSale(l) && +l['Revenue INR'], cur = won ? l['Currency 2'] : l['Currency 1'], orig = won ? l['Revenue Generated'] : l['Quotation Value'];
  return `<span title="${esc((won ? 'Order value' : 'Quoted') + (cur && cur !== 'INR' && orig ? ': ' + cur + ' ' + C.inr(orig) : ''))}">${inrV(v)}</span>`;
}
function medHTML(l) { const m = l['Source Medium']; return m ? `<span class="tag t-grey tag-s" title="${esc((l.Source ? l.Source + ' · ' : '') + m)}">${esc(m.length > 14 ? m.slice(0, 13) + '…' : m)}</span>` : ''; }
function lq(l) { const t = l['Time to Send Quotation']; return t === '' || t == null ? '<span class="mut">—</span>' : `${t}<small> d</small>`; }
function leadText(l) {
  const nm = l.Name || l['Company Name'] || '(no name)';
  const sub = [l.Designation, l.Name ? l['Company Name'] : l['Lead No']].filter(Boolean).join(' · ');
  const rq = l.Requirement || [l['Product Name'], l['Product Category']].filter(Boolean).join(' · ');
  return { nm, sub, rq };
}
function rowHTML_D(l) {
  const t = leadText(l);
  return `<tr data-id="${esc(l.id)}" class="${l.Starred ? 'is-star' : ''}">
<td class="c-star">${starHTML(l)}</td>
<td class="c-lead"><div class="who">${avatarHTML(l)}<div class="wt"><a href="#" class="nm" data-open>${esc(t.nm)}</a>${t.sub ? `<div class="sb" title="${esc(t.sub)}">${esc(t.sub)}</div>` : ''}${t.rq ? `<div class="rq" title="${esc(t.rq)}">${esc(t.rq)}</div>` : ''}<div class="tags">${tagsHTML(l)}</div></div></div></td>
${['Contact No', 'Email', 'Country'].map(k => `<td class="c-x" title="${esc(l[k] || '')}">${l[k] ? esc(l[k]) : ''}</td>`).join('')}
<td class="c-sp">${esc(l.Salesperson) || '<span class="mut">Not assigned</span>'}</td>
<td class="c-gr">${gradeHTML(l, 1)}</td>
<td class="c-pr num">${probHTML(l)}</td>
<td class="c-en"><span class="dt">${esc(dshort(l.Date))}</span>${medHTML(l)}</td>
<td class="c-lq num">${lq(l)}</td>
<td class="c-val num">${qvHTML(l)}</td>
<td class="c-val num">${svHTML(l)}</td>
<td class="c-mail">${mailCellHTML(l)}</td>
<td class="c-st">${stHTML(l)}</td>
${['Industry Type', 'Product/Service', 'Product Category', 'Product Name', 'Ad Campaign ID'].map(k => `<td class="c-x" title="${esc(l[k] || '')}">${l[k] ? esc(l[k]) : ''}</td>`).join('')}<td class="c-id">${idHTML(l['Lead No'])}</td><td class="c-id">${idHTML(l['ERP/CRM Ref No'])}</td><td class="c-id">${idHTML(l['Deal No'])}</td><td class="c-id">${idHTML(l['Quotation No'])}</td><td class="c-id">${idHTML(l['Sales Order No'])}</td>${(DK.xcols || []).map(k => { const v = l.extra && l.extra[k]; return `<td class="c-x" title="${esc(v || '')}">${v ? esc(v) : ''}</td>`; }).join('')}</tr>`;
}
function cardHTML(l) {
  const t = leadText(l);
  return `<article class="dcard${l.Starred ? ' is-star' : ''}" data-id="${esc(l.id)}">
<div class="dc-h">${starHTML(l)}${avatarHTML(l)}<div class="wt"><a href="#" class="nm" data-open>${esc(t.nm)}</a>${t.sub ? `<div class="sb" title="${esc(t.sub)}">${esc(t.sub)}</div>` : ''}</div></div>
${t.rq ? `<p class="rq2">${esc(t.rq)}</p>` : ''}<div class="tags">${tagsHTML(l)}</div>
<dl class="dc-g"><div><dt>Grade</dt><dd>${gradeHTML(l)}</dd></div><div><dt>Enquiry</dt><dd><span class="dt">${esc(dshort(l.Date))}</span>${medHTML(l)}</dd></div><div><dt>Quote · sale</dt><dd>${qvHTML(l)} <span class="mut">·</span> ${svHTML(l)}</dd></div><div><dt>E-mail</dt><dd>${mailCellHTML(l)}</dd></div></dl>
<div class="dc-f"><span>${esc(l.Salesperson) || '<span class="mut">Not assigned</span>'}</span>${stHTML(l)}</div></article>`;
}

// ------------------------------------------------------------------ sorting for the list
const SORTS = {
  lead: l => (l.Name || l['Company Name'] || '').toLowerCase(), sp: l => (l.Salesperson || '').toLowerCase(),
  prob: l => (l['Conversion Probability %'] === '' || l['Conversion Probability %'] == null ? null : +l['Conversion Probability %']),
  grade: l => (l['Lead Score'] !== '' && l['Lead Score'] != null ? 100 + +l['Lead Score'] : { A: 4, B: 3, C: 2, D: 1 }[l['ABC Lead Qualification']] || null),
  date: l => l.Date || null, lq: l => (l['Time to Send Quotation'] === '' ? null : +l['Time to Send Quotation']), value: l => valueOf(l) || null,
  qv: l => +l['Quote Value INR'] || null, sv: l => +l['Revenue INR'] || null,
  no: l => l['Lead No'] || null, ref: l => (l['ERP/CRM Ref No'] || '').toLowerCase() || null, deal: l => (l['Deal No'] || '').toLowerCase() || null,
  qno: l => (l['Quotation No'] || '').toLowerCase() || null, so: l => (l['Sales Order No'] || '').toLowerCase() || null,
  mail: l => ({ read: 5, unread: 4, sent: 3, bounced: 2, unsent: 1 }[brevoInfo(l).s] || null), status: l => (l.Disposition || '').toLowerCase() || null,
};
// Extra columns: any heading in an imported sheet that has no fixed field is kept on the lead (l.extra) and shown here as its own column.
function extraCols() { const seen = new Set(), out = []; for (const l of S.L) if (l.extra) for (const k in l.extra) if (!seen.has(k)) { seen.add(k); out.push(k); } return out; }
function deskRows() {
  const fk = DK.sort.k.startsWith('f:') ? DK.sort.k.slice(2) : null, xk = DK.sort.k.startsWith('x:') ? DK.sort.k.slice(2) : null;
  const d = currentRows(), f = fk ? (l => (l[fk] ? String(l[fk]).toLowerCase() : null)) : xk ? (l => { const v = l.extra && l.extra[xk]; return v == null || v === '' ? null : (/^-?\d+(\.\d+)?$/.test(v) ? +v : String(v).toLowerCase()); }) : (SORTS[DK.sort.k] || SORTS.date), dir = DK.sort.d;
  const key = new Map(d.map(l => [l, f(l)]));
  return d.sort((a, b) => { const x = key.get(a), y = key.get(b); if (x === y) return (a.Date < b.Date ? 1 : -1); if (x === null) return 1; if (y === null) return -1; return (x < y ? -1 : 1) * dir; });
}

// ------------------------------------------------------------------ the parts above the list
function heroText() {
  const ent = one('entity'), sc = S.f.Country ? [...S.f.Country] : [];
  $('heroSub').textContent = (ent || 'Tritorc / Ozat') + ' · ' + (sc.length ? (sc.length <= 3 ? sc.join(', ') : sc.length + ' countries') : 'All countries');
}
// The country chips and the financial-year chips sit in the top line, between the title and the buttons, so the whole top of the page is one line.
function heroRow() {
  return; // the header keeps its roomy layout: the chips stay in their own rows under the title
  const h = document.querySelector('.hero'); if (!h || h.dataset.row) return; h.dataset.row = '1';
  const spacer = h.querySelector('.grow'), c = $('dkCountries'), f = $('dkFY');
  if (spacer && c && f) { h.insertBefore(c, spacer); h.insertBefore(f, spacer); h.classList.add('one'); }
}
function deskCountries() {
  const cnt = new Map(); let all = 0;
  S.L.forEach(l => { if (!pass(l, 'Country')) return; all++; const c = l.Country || '(blank)'; cnt.set(c, (cnt.get(c) || 0) + 1); });
  const list = [...cnt.entries()].filter(x => x[0] !== '(blank)').sort((a, b) => b[1] - a[1]);
  const sel = S.f.Country || new Set(), top = list.slice(0, 8); let rest = list.slice(8).concat(cnt.has('(blank)') ? [['(blank)', cnt.get('(blank)')]] : []);
  const chip = (v, lab, n, on) => `<button type="button" data-c="${esc(v)}" class="${on ? 'on' : ''}" aria-pressed="${on}"${SHORT_C[v] ? ` title="${esc(v)}"` : ''}>${esc(lab)}<b>${nf(n)}</b></button>`;
  const picked = rest.filter(r => sel.has(r[0])), shown = top.concat(picked); // a country picked from "More" becomes a chip too
  rest = rest.filter(r => !sel.has(r[0]));
  $('dkCountries').innerHTML = chip('', 'All', all, !sel.size).replace('<button ', '<button title="All countries" ') + shown.map(([c, n]) => chip(c, cShort(c), n, sel.has(c))).join('') +
    (rest.length ? `<select id="dkMoreC" aria-label="Add another country"><option value="">More countries (${rest.length})</option>${rest.map(([c, n]) => `<option value="${esc(c)}">${esc(c === '(blank)' ? 'No country given' : c)} · ${nf(n)}</option>`).join('')}</select>` : '') +
    (sel.size > 1 ? `<span class="mut">${sel.size} countries selected</span>` : '');
  const ms = $('dkMoreC'); if (ms) ms.onchange = () => toggleMulti('Country', ms.value);
}
// Meta Leads: leads that came from Facebook / Instagram lead ads (Source = "Meta Ads Form fill up"), kept one click away at the top of the page.
const META_V = 'Meta Ads Form fill up'; let META_CFG = null;
// the "Meta Leads" tab between Leads and Leaderboard: the Leads page with the Source filter set to Meta
let META_VIEW = false; try { META_VIEW = sessionStorage.getItem('crm_metaview') === '1'; } catch (e) {} // true while the Meta Leads tab is open (kept across the page reload after an import)
const metaView = v => { META_VIEW = v; try { sessionStorage.setItem('crm_metaview', v ? '1' : '0'); } catch (e) {} };
function metaSplit(l) { return (l.Source === META_V) !== META_VIEW; } // Leads tab hides Meta leads; Meta Leads tab shows only them
function deskTabClick(t) {
  if (t === 'rep' && window.repScopeReset) repScopeReset();
  if (t === 'meta') { metaView(true); if (S.tab === 'grid') { filtersChanged(); deskMetaTab(); } else showTab('grid'); return true; }
  if (t === 'grid' && META_VIEW) { metaView(false); if (S.tab === 'grid') { filtersChanged(); deskMetaTab(); return true; } }
  return false;
}
function deskMetaTab() {
  const bt = $('metaTab'); if (!bt || !S.user) return; let n = 0; S.L.forEach(l => { if (l.Source === META_V) n++; });
  bt.hidden = !n && !META_VIEW && !['admin', 'marketing'].includes(S.user.role); $('tabMeta').textContent = nf(n);
  const on = S.tab === 'grid' && META_VIEW; bt.classList.toggle('on', on); const g = document.querySelector('#tabs [data-t="grid"]'); if (g && on) g.classList.remove('on');
}
function deskSrc() {
  const el = $('dkSrc'); if (!el || !S.user) return;
  deskMetaTab();
  if (META_CFG === null) { META_CFG = false; api('/api/meta/status').then(r => { META_CFG = !!(r && r.configured); deskSrc(); }).catch(() => {}); }
  const can = ['admin', 'marketing'].includes(S.user.role);
  if (!can || !META_VIEW) { el.innerHTML = ''; return; }
  el.innerHTML = '<span class="src-l"><b>Meta Ads leads</b> <span class="mut">Facebook &amp; Instagram lead forms</span></span>' +
    (can ? '<button type="button" data-metaimp class="src-act" title="Add the leads file you downloaded from Meta (CSV or Excel). Leads already in the CRM are skipped.">⇪ Import Meta file</button><button type="button" data-metainfo class="src-i" aria-label="How to import Meta leads" title="How to import Meta leads">i</button>' + (META_CFG ? '<button type="button" data-metasync class="src-act" title="Fetch new leads from Meta now">↻ Sync now</button>' : '') : '');
}
async function metaDone(p) { try { const r = await p; toast('Meta leads: ' + r.added + ' added' + (r.updated ? ', ' + r.updated + ' filled in with more details' : '') + (r.merged ? ', ' + r.merged + ' duplicate' + (r.merged === 1 ? '' : 's') + ' merged into your own lead' : '') + (r.skipped ? ', ' + r.skipped + ' already there or empty' : '') + '.', r.added || r.updated || r.merged ? 'ok' : 'warn'); if (r.added || r.updated || r.merged) setTimeout(() => location.reload(), 1400); } catch (e) { toast(e.message || 'Meta import failed', 'warn'); } }
function metaClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.src !== undefined) return setOne('Source', b.dataset.src);
  if (b.hasAttribute('data-metainfo')) return popover(b, el => {
    el.style.width = 'min(380px, 92vw)'; el.style.maxWidth = '92vw'; el.style.maxHeight = '88vh';
    el.innerHTML = '<div class="meta-help"><b>Bring Meta leads in</b>' +
      '<p class="mut">Download from Meta, then add the file here.</p>' +
      '<ol><li>Open <b>Meta Business Suite</b> &rarr; <b>Lead ads forms</b>.</li>' +
      '<li>Click <b>Download</b> next to a form, choose <b>Download by date range</b>, then <b>CSV</b>. Do this for each form that has leads.</li>' +
      '<li>Optional: in <b>Leads Centre</b>, click <b>Download</b> for the full list of names and phones.</li>' +
      '<li>Come back here, click <b>Import Meta file</b> and pick the file. Add them one at a time.</li></ol>' +
      '<div class="mh-files"><b>Files to import</b><ul><li><code>leads.csv</code> <span class="mut">from Leads Centre (optional)</span></li><li><code>HTW_Leads_…csv</code></li><li><code>Tritorc STD Lead Format-WE-Country_Leads_…csv</code></li><li><code>Tritorc STD Lead Format-WE_Leads_…csv</code> <span class="mut">if it has leads</span></li><li><code>Tritorc STD Lead Format_Leads_…csv</code> <span class="mut">if it has leads</span></li><li><code>Bolt Tensioners Lead Form_Leads_…csv</code> <span class="mut">if it has leads</span></li></ul><span class="mut">The dates in the name change each time. Skip a form that has 0 leads.</span></div>' +
      '<p class="mut">Safe to repeat: leads already here are skipped and only get missing details filled in. Nothing you typed is changed. Meta keeps lead details for 90 days only.</p></div>';
  });
  if (b.hasAttribute('data-metasync')) { b.disabled = true; b.textContent = 'Syncing…'; return metaDone(api('/api/meta/sync', 'POST', {}).finally(() => deskSrc())); }
  if (b.hasAttribute('data-metaimp')) {
    const f = document.createElement('input'); f.type = 'file'; f.accept = '.csv,.xlsx,.xls'; f.onchange = () => { const file = f.files[0]; if (!file) return; metaDone(fetch('/api/meta/import', { method: 'POST', headers: { 'x-token': S.tok, 'Content-Type': 'application/octet-stream' }, body: file }).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Import failed'); return j; })); }; f.click();
  }
}
const money = v => { const [a, u] = C.compact(v).split(' '); return `<small>₹</small>${a}${u ? `<small> ${u}</small>` : ''}`; };
function deskFY() {
  const cnt = new Map(); let all = 0;
  S.L.forEach(l => { if (!pass(l, 'FY')) return; all++; if (l.FY) cnt.set(l.FY, (cnt.get(l.FY) || 0) + 1); });
  const sel = S.f.FY || new Set(), fys = [...new Set([...cnt.keys(), ...sel])].sort().reverse(), now = C.fyNow(), top = fys.slice(0, 2), rest = fys.slice(2), restSel = [...sel].find(v => !top.includes(v));
  const chip = (v, lab, n, on, title) => `<button type="button" data-fy="${esc(v)}" class="${on ? 'on' : ''}" aria-pressed="${on}"${title ? ` title="${esc(title)}"` : ''}>${esc(lab)}<b>${nf(n)}</b></button>`;
  $('dkFY').innerHTML = chip('', 'All FY', all, !sel.size) + top.map(fy => chip(fy, 'FY ' + C.fyShort(fy), cnt.get(fy) || 0, sel.size === 1 && sel.has(fy), 'Financial year: April ' + fy.slice(0, 4) + ' to March ' + (+fy.slice(0, 4) + 1) + (fy === now ? ' (the current one)' : ''))).join('') +
    (rest.length ? `<select id="dkMoreFY" class="${restSel ? 'on' : ''}" aria-label="Older financial years"><option value="">Older (${rest.length})</option>${rest.map(fy => `<option value="${esc(fy)}"${sel.size === 1 && restSel === fy ? ' selected' : ''}>FY ${C.fyShort(fy)} · ${nf(cnt.get(fy) || 0)}</option>`).join('')}</select>` : '') +
    (sel.size > 1 ? `<span class="mut">${sel.size} years chosen in All filters</span>` : '');
  const mf = $('dkMoreFY'); if (mf) mf.onchange = () => setOne('FY', mf.value);
}
// The headline boxes start compact (just the name); a box shows its number when it is opened. Which boxes are open is kept while the filters change.
const KPX = new Set(), KPX_KEYS = ['Leads', 'Quoted', 'Avg lead → quote', 'Pipeline value', 'Won · Lost', 'Quote → order', 'Feedback · Contact', 'Total quoted', 'Open quotes', 'Won (quoted)', 'Lost', 'Rejected', 'Other'];
const kpiQv = l => +l['Quote Value INR'] || 0;
const kpiBucket = l => (C.isSale(l) ? 'won' : C.isLost(l) ? 'lost' : C.isRej(l) ? 'rej' : C.isOngoing(l) ? 'open' : 'oth');
const KP = {
  'Quoted': l => C.isQuote(l),
  'Avg lead → quote': l => { if (!C.isQuote(l)) return false; const t = l['Time to Send Quotation']; return t !== '' && t != null && !isNaN(t); },
  'Pipeline value': l => (C.isSale(l) ? (+l['Revenue INR'] || kpiQv(l)) > 0 : !C.isLost(l) && C.isOngoing(l) && kpiQv(l) > 0),
  'Won · Lost': l => C.isSale(l) || C.isLost(l),
  'Quote → order': l => C.isQuote(l) && C.isSale(l), // the quoted leads that became orders
  'Feedback · Contact': l => /feedback pending|contact established/i.test(l.Disposition || ''), // leads still waiting on feedback, or with contact made
  'Total quoted': l => kpiQv(l) > 0,
  'Open quotes': l => kpiQv(l) > 0 && kpiBucket(l) === 'open',
  'Won (quoted)': l => kpiQv(l) > 0 && kpiBucket(l) === 'won',
  'Lost': l => kpiQv(l) > 0 && kpiBucket(l) === 'lost',
  'Rejected': l => kpiQv(l) > 0 && kpiBucket(l) === 'rej',
  'Other': l => kpiQv(l) > 0 && kpiBucket(l) === 'oth'
};
window.kpiTest = l => !S.kpi || !KP[S.kpi] || KP[S.kpi](l);
// click a card = list its leads below (click it again, or the "Showing" chip's x, to go back to all); the small arrow in its corner shows / hides the number
function pickKpi(k) {
  S.kpi = k === 'Leads' || S.kpi === k ? '' : k;
  if (S.kpi) KPX.add(k);
  filtersChanged();
  const lst = $('dkList'); if (S.kpi && lst) setTimeout(() => lst.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
}
function wireKpis() {
  const desk = $('desk'); if (!desk || desk.dataset.kx) return; desk.dataset.kx = '1';
  $('dkKpis').insertAdjacentHTML('beforebegin', '<div id="dkKpiBar" style="display:flex;justify-content:flex-end;margin:-8px 0 10px"><button type="button" class="g" id="dkKpiAll" style="padding:5px 14px;min-height:0;font-size:13px">Expand all</button></div>');
  const sync = () => {
    desk.querySelectorAll('.kpi2[data-kx]').forEach(b => { const o = KPX.has(b.dataset.kx); b.classList.toggle('open', o); b.setAttribute('aria-expanded', o ? 'true' : 'false'); b.title = 'Click to list these leads below. The arrow in the corner ' + (o ? 'hides' : 'shows') + ' the number.'; });
    $('dkKpiAll').textContent = KPX_KEYS.every(x => KPX.has(x)) ? 'Collapse all' : 'Expand all';
  };
  // when the filter pill ("Financial year: 2026-27") is showing, "Expand all" sits on that same line instead of taking a row of its own
  const placeBar = () => { const ch = $('chips'), bar = $('dkKpiBar'); if (bar) bar.classList.remove('sameline'); };
  window.placeKpiBar = placeBar; if ($('chips')) new MutationObserver(placeBar).observe($('chips'), { childList: true, subtree: true }); window.addEventListener('resize', placeBar); placeBar();
  const flip = b => { const k = b.dataset.kx; if (KPX.has(k)) KPX.delete(k); else KPX.add(k); sync(); };
  desk.addEventListener('click', e => { const b = e.target.closest('.kpi2[data-kx]'); if (!b) return; const r = b.getBoundingClientRect(); if (e.clientX > r.right - 34 && e.clientY < r.top + 36) flip(b); else pickKpi(b.dataset.kx); });
  desk.addEventListener('keydown', e => { const b = e.target.closest && e.target.closest('.kpi2[data-kx]'); if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (e.key === ' ') flip(b); else pickKpi(b.dataset.kx); } });
  $('dkKpiAll').onclick = () => { const all = KPX_KEYS.every(x => KPX.has(x)); KPX.clear(); if (!all) KPX_KEYS.forEach(x => KPX.add(x)); sync(); };
}
function deskKpis(rows) {
  wireKpis();
  rows = rows || currentRows(true); const n = rows.length;
  let paid = 0, org = 0, q = 0, qw = 0, fbp = 0, cte = 0, lqs = 0, lqn = 0, pipe = 0, won = 0, lost = 0;
  const QB = { all: [0, 0], open: [0, 0], won: [0, 0], lost: [0, 0], rej: [0, 0], oth: [0, 0] }; // quoted value (INR) and number of quotes, by outcome
  rows.forEach(l => {
    const qv = +l['Quote Value INR'] || 0;
    if (qv > 0) { const b = C.isSale(l) ? 'won' : C.isLost(l) ? 'lost' : C.isRej(l) ? 'rej' : C.isOngoing(l) ? 'open' : 'oth'; QB.all[0] += qv; QB.all[1]++; QB[b][0] += qv; QB[b][1]++; }
    const m = l['Source Medium']; if (m === 'Paid') paid++; else if (m === 'Organic') org++;
    const dsp = l.Disposition || ''; if (/feedback pending/i.test(dsp)) fbp++; else if (/contact established/i.test(dsp)) cte++;
    if (C.isQuote(l)) { q++; if (C.isSale(l)) qw++; const t = l['Time to Send Quotation']; if (t !== '' && t != null && !isNaN(t)) { lqs += +t; lqn++; } }
    if (C.isSale(l)) { won++; pipe += +l['Revenue INR'] || +l['Quote Value INR'] || 0; } else if (C.isLost(l)) lost++; else if (C.isOngoing(l)) pipe += +l['Quote Value INR'] || 0;
  });
  const other = n - paid - org, rate = won + lost ? Math.round((won / (won + lost)) * 100) : 0;
  const k = (cls, lab, val, sub) => { const o = KPX.has(lab); const sel = S.kpi === lab; return `<div class="kpi2 ${cls}${o ? ' open' : ''}${sel ? ' sel' : ''}" data-kx="${esc(lab)}" role="button" tabindex="0" aria-expanded="${o}" aria-pressed="${sel}" title="Click to list these leads below. The arrow in the corner ${o ? 'hides' : 'shows'} the number."><div class="kl">${lab}</div><div class="kv">${val}</div><div class="ks">${sub}</div></div>`; };
  $('dkKpis').innerHTML =
    k('k-blue', 'Leads', nf(n), `${nf(paid)} paid · ${nf(org)} organic${other ? ' · ' + nf(other) + ' other' : ''}`) +
    k('k-lav', 'Quoted', nf(q), `${n ? Math.round((q / n) * 100) : 0}% of leads`) +
    k('k-peach', 'Avg lead → quote', lqn ? (lqs / lqn).toFixed(1) + '<small> days</small>' : '—', `across ${nf(lqn)} quoted lead${lqn === 1 ? '' : 's'}`) +
    k('k-mint', 'Pipeline value', pipe ? money(pipe) : '—', 'open quotes + won') +
    k('k-pink', 'Won · Lost', `<span class="w">${nf(won)}</span><span class="dot">·</span><span class="x">${nf(lost)}</span>`, `${rate}% win rate`) +
    k('k-lav', 'Quote → order', q ? (qw / q * 100).toFixed(1) + '<small>%</small>' : '—', `${nf(qw)} of ${nf(q)} quote${q === 1 ? '' : 's'} won · by number`) +
    k('k-peach k-fc', 'Feedback · Contact', `<span class="f">${nf(fbp)}</span><span class="dot">·</span><span class="c">${nf(cte)}</span>`, 'feedback pending · contact established');
  const kq = $('dkKpisQ');
  if (kq) {
    const t = (cls, lab, b, sub) => k(cls, lab, QB[b][0] ? money(QB[b][0]) : '—', `${nf(QB[b][1])} quote${QB[b][1] === 1 ? '' : 's'}${sub ? ' · ' + sub : ''}`);
    kq.innerHTML = t('k-lav', 'Total quoted', 'all', 'every quote') + t('k-mint', 'Open quotes', 'open', 'still in play') + t('k-mint', 'Won (quoted)', 'won', 'orders won') +
      t('k-pink', 'Lost', 'lost', 'order lost') + t('k-peach', 'Rejected', 'rej', 'rejected / junk') + t('k-blue', 'Other', 'oth', 'closed, not ongoing');
  }
  $('dkKpiAll').textContent = KPX_KEYS.every(x => KPX.has(x)) ? 'Collapse all' : 'Expand all'; if (window.placeKpiBar) placeKpiBar();
  const tn = $('tabN'); if (tn) { let c = n; if (META_VIEW) { META_VIEW = false; c = S.L.filter(l => pass(l)).length; META_VIEW = true; } tn.textContent = nf(c); } // the Leads count never includes Meta leads
}
function optList(id, label, allLab, F) {
  const el = $(id), cnt = {}; S.L.forEach(l => { if (pass(l, F)) { const v = F === 'brevo' ? brevoLabel(l) : l[F] || ''; if (v) cnt[v] = (cnt[v] || 0) + 1; } });
  const s = S.f[F], cur = s && s.size === 1 ? [...s][0] : '';
  let keys = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || (a < b ? -1 : 1));
  if (F === 'brevo') keys = Object.keys(MAIL_LAB).map(k => MAIL_LAB[k]).filter(v => cnt[v] || v === cur);
  if (cur && !keys.includes(cur)) keys.unshift(cur);
  el.innerHTML = `<option value="">${allLab}</option>${s && s.size > 1 ? `<option value="__m" selected disabled>${s.size} ${label} chosen</option>` : ''}${keys.map(v => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(v)}${cnt[v] ? ' · ' + nf(cnt[v]) : ''}</option>`).join('')}`;
  el.classList.toggle('on', !!(s && s.size));
}
function datePreset() {
  const t = today(), fy = C.fyNow(), fys = fy.slice(0, 4) + '-04-01';
  if (!S.from && !S.to) return '';
  if (S.to === t) { if (S.from === t) return 'today'; if (S.from === addDays(t, -6)) return '7'; if (S.from === addDays(t, -14)) return '15'; if (S.from === addDays(t, -29)) return '30'; if (S.from === t.slice(0, 8) + '01') return 'month'; if (S.from === fys) return 'fy'; }
  return 'custom';
}
function deskSyncControls() {
  if (!DK.inited || !S.user) return;
  const q = $('dkQ'); if (document.activeElement !== q) q.value = S.q || '';
  optList('dkSp', 'salespeople', 'All salespeople', 'Salesperson');
  optList('dkTeam', 'teams', 'All teams', 'Team');
  optList('dkSt', 'statuses', 'All statuses', 'Disposition');
  optList('dkMail', 'e-mail statuses', 'Any e-mail status', 'brevo');
  const seg = (id, F) => { const v = one(F), multi = S.f[F] && S.f[F].size > 1; $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', !multi && b.dataset.v === v)); };
  seg('dkMed', 'Source Medium'); seg('dkAbc', 'ABC Lead Qualification');
  const p = datePreset() || ($('dkDate').dataset.custom ? 'custom' : ''); $('dkDate').value = p; const showD = p === 'custom';
  $('dkFrom').hidden = $('dkTo').hidden = !showD; $('dkFrom').nextElementSibling.hidden = !showD; $('dkFrom').value = S.from; $('dkTo').value = S.to;
  $('dk15').setAttribute('aria-pressed', datePreset() === '15'); $('dk15').classList.toggle('on', datePreset() === '15');
  const st = one('star') === 'Yes'; $('dkStar').setAttribute('aria-pressed', st); $('dkStar').classList.toggle('on', st);
  $('dkAll').setAttribute('aria-pressed', DK.allf); $('dkAll').classList.toggle('on', DK.allf);
  const nHidden = FILTERS.filter(F => S.f[F.id] && S.f[F.id].size && !['Country', 'Salesperson', 'Team', 'Disposition', 'Source Medium', 'ABC Lead Qualification', 'star', 'brevo'].includes(F.id)).length;
  $('dkAll').textContent = 'All filters' + (nHidden ? ' (' + nHidden + ')' : '');
  $('dkView').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === DK.view));
  heroText();
}

// ------------------------------------------------------------------ list (Table / Cards)
const TH = [['', ''], ['lead', 'Lead', 'c-lead'], ['f:Contact No', 'Phone', 'c-x'], ['f:Email', 'Email address', 'c-x'], ['f:Country', 'Country', 'c-x'], ['sp', 'Salesperson'], ['grade', 'Grade · rating'], ['prob', 'Conversion %', 'num'], ['date', 'Enquiry'], ['lq', 'Lead → quote', 'num'], ['qv', 'Quote value', 'num'], ['sv', 'Sale value', 'num'], ['mail', 'E-mail'], ['status', 'Status'],
  ['f:Industry Type', 'Industry', 'c-x'], ['f:Product/Service', 'Product / service', 'c-x'], ['f:Product Category', 'Product category', 'c-x'], ['f:Product Name', 'Product', 'c-x'], ['f:Ad Campaign ID', 'Ad campaign', 'c-x'],
  ['no', 'CRM lead no.', 'c-id'], ['ref', 'ERP / CRM ref', 'c-id'], ['deal', 'Deal no.', 'c-id'], ['qno', 'Quotation no.', 'c-id'], ['so', 'Sales order no.', 'c-id']];
const ASC = ['lead', 'sp', 'status', 'no', 'ref', 'deal', 'qno', 'so'];
function drawList(keep) {
  const box = $('dkList'), rows = deskRows(); DK.rows = rows; const old = keep && box.querySelector('.dtable'), pos = old ? [old.scrollTop, old.scrollLeft] : null;
  if (!keep) DK.shown = STEP; DK.shown = Math.max(STEP, Math.min(DK.shown, rows.length || STEP));
  const part = rows.slice(0, DK.shown);
  if (!rows.length) { box.innerHTML = `<div class="dk-empty">${emptyMessage()}</div>`; return; }
  const more = rows.length > DK.shown ? `<div class="dk-more" id="dkMore"><button type="button" class="g">Show ${nf(Math.min(STEP, rows.length - DK.shown))} more</button><span class="mut">Showing ${nf(DK.shown)} of ${nf(rows.length)}</span></div>` : `<div class="dk-more"><span class="mut">${nf(rows.length)} lead${rows.length === 1 ? '' : 's'}</span></div>`;
  if (DK.view === 'cards') box.innerHTML = `<div class="dcards">${part.map(cardHTML).join('')}</div>${more}`;
  else { DK.xcols = extraCols(); box.innerHTML = `<div class="dtable"><table><thead><tr>${TH.concat(DK.xcols.map(k => ['x:' + k, k, 'c-x'])).map(([k, lab, cls]) => k ? `<th class="${cls || ''}${DK.sort.k === k ? ' sorted' : ''}" data-sort="${k}" aria-sort="${DK.sort.k === k ? (DK.sort.d > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button">${lab}${DK.sort.k === k ? (DK.sort.d > 0 ? ' ↑' : ' ↓') : ''}</button></th>` : '<th class="c-star"><span class="sr">Star</span></th>').join('')}</tr></thead><tbody>${part.map(rowHTML_D).join('')}</tbody></table></div>${more}`; }
  picHydrate(box); watchMore();
  const nt = box.querySelector('.dtable'); if (nt && pos) { nt.scrollTop = pos[0]; nt.scrollLeft = pos[1]; }
}
function watchMore() {
  if (DK.io) DK.io.disconnect(); const m = $('dkMore'); if (!m) return;
  m.querySelector('button').onclick = showMore;
  const sc = $('dkList').querySelector('.dtable'); if (sc) { sc.onscroll = () => { if (sc.scrollTop + sc.clientHeight > sc.scrollHeight - 500) showMore(); }; deskScrollHint(sc); return; }
  if ('IntersectionObserver' in window) { DK.io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) showMore(); }, { rootMargin: '600px' }); DK.io.observe(m); }
}
function deskScrollHint(sc) { // a soft edge shows there are more columns to the right
  const f = () => sc.classList.toggle('more-r', sc.scrollLeft + sc.clientWidth < sc.scrollWidth - 4); f(); sc.addEventListener('scroll', f, { passive: true });
}
function showMore() {
  if (!DK.rows || DK.shown >= DK.rows.length) return;
  const from = DK.shown; DK.shown = Math.min(DK.rows.length, DK.shown + STEP); const add = DK.rows.slice(from, DK.shown);
  const host = DK.view === 'cards' ? $('dkList').querySelector('.dcards') : $('dkList').querySelector('tbody'); if (!host) return;
  host.insertAdjacentHTML('beforeend', add.map(DK.view === 'cards' ? cardHTML : rowHTML_D).join('')); picHydrate(host);
  const m = $('dkMore'); if (m) { if (DK.shown >= DK.rows.length) { m.outerHTML = `<div class="dk-more"><span class="mut">${nf(DK.rows.length)} leads</span></div>`; if (DK.io) DK.io.disconnect(); } else { m.querySelector('button').textContent = 'Show ' + nf(Math.min(STEP, DK.rows.length - DK.shown)) + ' more'; m.querySelector('.mut').textContent = 'Showing ' + nf(DK.shown) + ' of ' + nf(DK.rows.length); } }
}
function deskRow(l) { // one lead changed: redraw it in place
  if (!l) return; const box = $('dkList'); if (!box) return;
  const el = box.querySelector(`[data-id="${CSS.escape(l.id)}"]`); if (!el) return;
  el.outerHTML = DK.view === 'cards' ? cardHTML(l) : rowHTML_D(l); picHydrate(box);
}

// ------------------------------------------------------------------ wiring
function setView(v) {
  DK.view = v; ls.set('crm_view', v); $('sheetBox').hidden = v !== 'sheet'; $('dkList').hidden = v === 'sheet'; if (window.xlUpdate) xlUpdate();
  if (v === 'sheet') { S.rowMeasured = false; layoutGrid(); } else drawList(); deskSyncControls();
}
function setDates(from, to) { S.from = from; S.to = to; $('fFrom').value = from; $('fTo').value = to; filtersChanged(); }
function deskInit() {
  if (DK.inited) return; DK.inited = true;
  $('dkQ').oninput = e => { clearTimeout(DK.qt); DK.qt = setTimeout(() => { S.q = e.target.value.trim().toLowerCase(); $('fq').value = e.target.value; filtersChanged(); }, 250); };
  $('dkSp').onchange = e => setOne('Salesperson', e.target.value); $('dkTeam').onchange = e => setOne('Team', e.target.value);
  $('dkSt').onchange = e => setOne('Disposition', e.target.value); $('dkMail').onchange = e => setOne('brevo', e.target.value);
  $('dkMed').onclick = e => { const b = e.target.closest('button'); if (b) setOne('Source Medium', b.dataset.v); };
  $('dkAbc').onclick = e => { const b = e.target.closest('button'); if (b) setOne('ABC Lead Qualification', b.dataset.v); };
  $('dk15').onclick = () => { const t = today(); if (datePreset() === '15') setDates('', ''); else setDates(addDays(t, -14), t); };
  $('dkStar').onclick = () => setOne('star', one('star') === 'Yes' ? '' : 'Yes');
  $('dkAll').onclick = () => { DK.allf = !DK.allf; ls.set('crm_allf', DK.allf ? '1' : '0'); deskTab(S.tab); deskSyncControls(); };
  $('dkView').onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.v !== DK.view) setView(b.dataset.v); };
  $('dkCountries').onclick = e => { const b = e.target.closest('button[data-c]'); if (b) toggleMulti('Country', b.dataset.c); };
  $('dkSrc').onclick = metaClick;
  $('dkFY').onclick = e => { const b = e.target.closest('button[data-fy]'); if (b) setOne('FY', b.dataset.fy); };
  $('dlg').addEventListener('close', () => { if (S.tab === 'grid' && DK.view !== 'sheet') picLoadIndex().then(() => drawList(true)); }); // a logo or photo added in the form shows at once
  picLoadIndex().then(() => { if (S.tab === 'grid') renderCurrent(true); });
  $('dkDate').onchange = e => {
    const v = e.target.value, t = today(); delete e.target.dataset.custom;
    if (v === 'custom') { e.target.dataset.custom = '1'; deskSyncControls(); $('dkFrom').focus(); return; }
    const from = { '': '', today: t, 7: addDays(t, -6), 15: addDays(t, -14), 30: addDays(t, -29), month: t.slice(0, 8) + '01', fy: C.fyNow().slice(0, 4) + '-04-01' }[v];
    setDates(from, v ? t : '');
  };
  $('dkFrom').onchange = e => setDates(e.target.value, S.to); $('dkTo').onchange = e => setDates(S.from, e.target.value);
  $('dkList').addEventListener('click', e => {
    const th = e.target.closest('th[data-sort]'); if (th) { const k = th.dataset.sort; DK.sort = { k, d: DK.sort.k === k ? -DK.sort.d : ASC.includes(k) ? 1 : -1 }; drawList(); return; }
    if (e.target.closest('[data-act=clear]')) { $('rstBtn').click(); return; }
    if (e.target.closest('[data-act=backups]')) { window.__admTab = 'backup'; showTab('adm'); return; }
    if (e.target.closest('button, select, input, [data-mail]')) return;
    const r = e.target.closest('[data-id]'); if (!r) return; e.preventDefault(); openForm(r.dataset.id);
  });
  DK.allf = ls.get('crm_allf') === '1';
  $('dkView').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === DK.view));
  $('sheetBox').hidden = DK.view !== 'sheet'; $('dkList').hidden = DK.view === 'sheet';
  brevoLoad();
}
// called by renderBody: draws the parts above the list, then the list itself. Returns true when the sheet is not shown.
function deskRender(keep) {
  if (!S.user || !$('dkList')) return false;
  deskInit(); heroRow(); const rows = currentRows(true); deskCountries(); deskFY(); deskSrc(); deskKpis(rows); deskSyncControls();
  if (DK.view === 'sheet') return false;
  drawList(keep); return true;
}
function deskTab(t) {
  document.body.dataset.tab = t;
  $('heroTitle').textContent = { grid: 'Lead Desk', lb: 'Leaderboard', rep: 'Reports', lib: 'Library', io: 'Import / Export', adm: 'Admin' }[t] || 'Lead Desk';
  $('advf').hidden = t === 'adm' || t === 'lb' || t === 'lib' || (t === 'grid' && !DK.allf);
  $('chips').hidden = t === 'adm' || t === 'lib';
}

// ------------------------------------------------------------------ Admin > Brevo e-mail
async function renderBrevoAdmin(box) {
  let st; try { st = await api('/api/brevo/status'); } catch (e) { box.innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; return; }
  const dt = s => (s ? new Date(s).toLocaleString() : 'never'), c = st.counts || {};
  box.innerHTML = `<div class="panel"><h3>Brevo e-mail status</h3>
    <p class="mut" style="margin-top:0">Every lead shows whether we have e-mailed it through Brevo, and what happened to the newest e-mail: <b>Read</b> (opened or a link clicked), <b>Unread</b> (delivered, not opened), <b>Sent</b> (accepted by Brevo, not delivered yet), <b>Bounced</b> (bounced, blocked or invalid address) or <b>Unsent</b> (nothing sent to that address). The CRM only reads e-mail status from Brevo; the one thing it sends through Brevo is the sign-in codes for "Email me a sign-in code".</p>
    <div class="bv-st"><div><b>${st.configured ? 'Connected' : 'Not connected'}</b><span class="mut">${st.configured ? 'API key ' + esc(st.keyHint) + (st.source === 'environment' ? ' (from BREVO_API_KEY)' : '') : 'add the API key below'}</span></div>
    <div><b>${esc(dt(st.lastSync))}</b><span class="mut">last read from Brevo</span></div><div><b>${nf(st.addresses)}</b><span class="mut">e-mail addresses on leads</span></div></div>
    ${st.lastError ? `<div class="banner" style="margin-top:12px">Last problem: ${esc(st.lastError)}</div>` : ''}
    <div class="bv-n">${['read', 'unread', 'sent', 'bounced', 'unsent'].map(k => `<span class="mail m-${k}"><i></i>${MAIL_LAB[k]} <b>${nf(c[k] || 0)}</b></span>`).join('')}</div>
    <div id="bvRun" class="note"></div>
    <div class="row" style="margin-top:12px"><button id="bvSync"${st.configured ? '' : ' disabled'}>Read Brevo now</button><button class="g" id="bvFull"${st.configured ? '' : ' disabled'} title="Forget what was read before and read everything again">Read everything again</button><button class="g" id="bvTest"${st.configured ? '' : ' disabled'}>Test the connection</button><span id="bvMsg" class="note"></span></div></div>
  <div class="panel"><h3>API key</h3>
    <p class="mut" style="margin-top:0">In Brevo open your name (top right), <b>SMTP &amp; API</b>, tab <b>API keys</b>, then <b>Generate a new API key</b>. Paste it here. It starts with <code>xkeysib-</code> (an SMTP key starting with <code>xsmtpsib-</code> will not work). It is kept on the CRM server in <code>data\\brevo-secrets.json</code>, never shown again and not in the backups. The computer that runs the CRM needs internet access to <code>api.brevo.com</code>.</p>
    <div class="row"><input type="password" id="bvKey" placeholder="${st.configured ? 'Paste a new key to replace ' + esc(st.keyHint) : 'xkeysib-…'}" style="flex:1;min-width:280px" autocomplete="off"><button id="bvSave">Save key</button>${st.source === 'saved' ? '<button class="g" id="bvClear">Remove key</button>' : ''}</div></div>
  <div class="panel"><h3>How it reads</h3><div class="fg" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px 22px">
    <label class="chk"><input type="checkbox" id="bvOn"${st.enabled ? ' checked' : ''}> Read Brevo automatically</label>
    <label>Every (minutes)<input type="number" id="bvMin" min="0" max="1440" value="${esc(st.autoMinutes)}"></label>
    <label>Transactional e-mails: look back (days)<input type="number" id="bvDays" min="1" max="365" value="${esc(st.lookbackDays)}"></label>
    <label class="chk"><input type="checkbox" id="bvCmp"${st.campaigns ? ' checked' : ''}> Also check marketing campaigns</label>
    <label>Contacts checked per run<input type="number" id="bvBatch" min="10" max="5000" value="${esc(st.campaignBatch)}"></label></div>
    <p class="note">Transactional e-mails (sent one by one from Brevo or another program through Brevo) are read in bulk. Campaigns are checked contact by contact, newest leads first, so a first full pass over many leads takes a few runs; each contact is checked again after six hours. A single lead can be checked at once with <b>Check now</b> in its e-mail status.</p>
    <div class="row"><button id="bvSet">Save settings</button></div></div>`;
  const put = async b => { try { await api('/api/brevo/settings', 'PUT', b); toast('Saved'); return true; } catch (e) { toast(e.message, 'bad'); return false; } };
  $('bvSave').onclick = async () => { if (!$('bvKey').value.trim()) return toast('Paste the key first', 'warn'); if (await put({ key: $('bvKey').value })) renderBrevoAdmin(box); };
  if ($('bvClear')) $('bvClear').onclick = async () => { if (confirm('Remove the Brevo API key? E-mail statuses stop updating until a key is added again.') && await put({ clearKey: true })) renderBrevoAdmin(box); };
  $('bvSet').onclick = async () => { if (await put({ enabled: $('bvOn').checked, autoMinutes: $('bvMin').value, lookbackDays: $('bvDays').value, campaigns: $('bvCmp').checked, campaignBatch: $('bvBatch').value })) renderBrevoAdmin(box); };
  $('bvTest').onclick = async () => { const m = $('bvMsg'); m.textContent = 'Testing…'; m.className = 'note'; try { const r = await api('/api/brevo/test', 'POST'); m.textContent = 'Connected to ' + (r.company || r.email || 'Brevo') + (r.plan ? ' (' + r.plan + ')' : ''); m.className = 'note ok'; } catch (e) { m.textContent = e.message; m.className = 'err'; } };
  const go = full => async () => { try { await api('/api/brevo/sync', 'POST', { full }); poll(); } catch (e) { toast(e.message, 'bad'); } };
  $('bvSync').onclick = go(false); $('bvFull').onclick = go(true);
  const poll = async () => {
    if (!document.body.contains(box) || !$('bvRun')) return; let s; try { s = await api('/api/brevo/status'); } catch (e) { return; }
    const r = s.run; if (!$('bvRun')) return;
    if (r.running) { $('bvRun').textContent = r.phase + (r.total ? ': ' + nf(r.done) + ' of ' + nf(r.total) : r.done ? ': ' + nf(r.done) + ' events read' : '') + '…'; $('bvSync').disabled = $('bvFull').disabled = true; setTimeout(poll, 2000); }
    else if ($('bvSync').disabled && st.configured) { brevoLoad(); renderBrevoAdmin(box); }
  };
  if (st.run && st.run.running) poll();
}

// ------------------------------------------------------------------ Admin > ERPNext (optional link, read-only towards ERPNext)
async function renderErpAdmin(box) {
  let st; try { st = await api('/api/erpnext/status'); } catch (e) { box.innerHTML = `<div class="panel"><p class="err">${esc(e.message)}</p></div>`; return; }
  const dt = s => (s ? new Date(s).toLocaleString() : 'never');
  box.innerHTML = `<div class="panel"><h3>ERPNext link <span class="pill">${st.enabled ? 'On' : 'Off'}</span></h3>
    <p class="mut" style="margin-top:0">Optional. When it is on, the CRM reads opportunities, quotations and sales orders from ERPNext and fills, on the matching leads: <b>Deal No</b>, <b>Quotation No, value, currency and date</b>, <b>Sales Order No, order value, currency and booking date</b>. It only reads from ERPNext; nothing is ever created or changed there.</p>
    <p class="mut">A lead is matched by its <b>Quotation No</b> (when it is an ERPNext quotation) or by its <b>ERP/CRM Ref No</b> (an ERPNext lead such as CRM-LEAD-2026-00593, or an opportunity such as CRM-OPP-2026-00012). Leads without either are left alone.</p>
    <div class="bv-st"><div><b>${esc(dt(st.lastSync))}</b><span class="mut">last read</span></div><div><b>${nf(st.linked)}</b><span class="mut">leads linked to ERPNext</span></div>${st.lastApply ? `<div><b>${nf(st.lastApply.leads)}</b><span class="mut">leads updated on ${esc(dt(st.lastApply.at))}</span></div>` : ''}</div>
    ${st.lastError ? `<div class="banner" style="margin-top:12px">Last problem: ${esc(st.lastError)}</div>` : ''}
    <div id="erRun" class="note"></div>
    <div class="row" style="margin-top:12px"><button id="erPrev"${st.sites.some(s => s.hasKey) ? '' : ' disabled'}>Preview changes</button><button class="g" id="erApply" disabled title="Run a preview first">Apply these changes</button><span class="note" id="erMsg"></span></div>
    <div id="erOut"></div></div>
  <div class="panel"><h3>ERPNext sites</h3>
    <p class="mut" style="margin-top:0">One line per ERPNext site (add several if each country company has its own). In ERPNext: open the user the CRM should read as (a user who may read Opportunity, Customer, Quotation and Sales Order), section <b>API Access</b>, <b>Generate Keys</b>; copy the API key and the API secret (the secret is shown only once). They are kept on the CRM server in <code>data\\erpnext-secrets.json</code>, not in backups.</p>
    <div class="tscroll" style="max-height:none"><table class="tbl"><thead><tr><th>Name</th><th>Address</th><th>Key</th><th>Read so far</th><th></th></tr></thead><tbody>${st.sites.map(s => `<tr data-id="${esc(s.id)}"><td><b>${esc(s.name)}</b></td><td>${esc(s.url)}</td><td>${s.hasKey ? esc(s.keyHint) : '<span class="err">missing</span>'}</td><td>${s.cached ? `${nf(s.cached.opps)} opportunities · ${nf(s.cached.quotes)} quotations · ${nf(s.cached.orders)} orders` : '<span class="mut">nothing yet</span>'}</td><td style="white-space:nowrap"><button class="g" data-test>Test</button> <button class="g" data-edit>Change</button> <button class="d" data-del>Remove</button></td></tr>`).join('') || '<tr><td colspan="5" class="mut">No site yet.</td></tr>'}</tbody></table></div>
    <div class="fg" id="erForm" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px 18px;margin-top:16px"><input type="hidden" id="erId">
      <label>Name<input id="erName" placeholder="e.g. Tritorc Saudi"></label><label>ERPNext address<input id="erUrl" placeholder="https://erp.tritorc.com"></label>
      <label>API key<input id="erKey" autocomplete="off"></label><label>API secret<input id="erSec" type="password" autocomplete="off"></label></div>
    <div class="row" style="margin-top:12px"><button id="erSaveSite">Save site</button><button class="g" id="erClear">New site</button><span class="note" id="erSiteMsg"></span></div></div>
  <div class="panel"><h3>How it fills</h3><div class="fg ercfg" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:16px 22px">
    <label class="chk"><input type="checkbox" id="erOn"${st.enabled ? ' checked' : ''}> Read and apply automatically</label>
    <label>Every (minutes)<input type="number" id="erMin" min="0" max="1440" value="${esc(st.autoMinutes)}"></label>
    <label>Fields that already have a value<select id="erMode"><option value="fill-empty"${st.mode === 'fill-empty' ? ' selected' : ''}>Keep what the team typed (fill empty fields only)</option><option value="overwrite"${st.mode === 'overwrite' ? ' selected' : ''}>ERPNext wins (correct fields that differ)</option></select></label>
    <label>Amount to take<select id="erAmt"><option value="net_total"${st.amount === 'net_total' ? ' selected' : ''}>Net total (before taxes)</option><option value="grand_total"${st.amount === 'grand_total' ? ' selected' : ''}>Grand total (with taxes)</option></select></label>
    <label class="chk"><input type="checkbox" id="erCust"${st.customerQuotes ? ' checked' : ''}> Also match quotations made to the customer created from the ERPNext lead (less exact: a repeat customer's later quotations can be picked up)</label>
    <label class="chk"><input type="checkbox" id="erDisp"${st.setDisposition ? ' checked' : ''}> Move the disposition too: "Quotation Sent" when a quotation is found, "Order Won" when a sales order is found</label></div>
    <div class="row" style="margin-top:12px"><button id="erSet">Save settings</button></div></div>
  ${st.log && st.log.length ? `<div class="panel"><h3>Recent runs</h3>${st.log.map(x => `<div class="note">${esc(dt(x.at))} · ${esc(x.why)} · ${x.error ? `<span class="err">${esc(x.error)}</span>` : `${nf(x.matched)} leads matched, ${nf(x.changes)} with changes${x.applied ? ', ' + nf(x.applied) + ' updated' : ''}`}</div>`).join('')}</div>` : ''}`;
  const put = async b => { try { await api('/api/erpnext/settings', 'PUT', b); toast('Saved'); renderErpAdmin(box); } catch (e) { toast(e.message, 'bad'); } };
  $('erSet').onclick = () => put({ enabled: $('erOn').checked, autoMinutes: $('erMin').value, mode: $('erMode').value, amount: $('erAmt').value, customerQuotes: $('erCust').checked, setDisposition: $('erDisp').checked });
  $('erSaveSite').onclick = () => put({ site: { id: $('erId').value, name: $('erName').value, url: $('erUrl').value, key: $('erKey').value, secret: $('erSec').value } });
  $('erClear').onclick = () => ['erId', 'erName', 'erUrl', 'erKey', 'erSec'].forEach(i => ($(i).value = ''));
  box.querySelector('.tbl').onclick = async e => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return; const id = tr.dataset.id, s = st.sites.find(x => x.id === id);
    if (e.target.closest('[data-edit]')) { $('erId').value = id; $('erName').value = s.name; $('erUrl').value = s.url; $('erKey').value = ''; $('erSec').value = ''; $('erSiteMsg').textContent = 'Leave key and secret empty to keep the saved ones.'; $('erName').focus(); }
    if (e.target.closest('[data-del]') && confirm('Remove the site "' + s.name + '"? Values already filled on leads stay.')) put({ removeSite: id });
    if (e.target.closest('[data-test]')) { const b = e.target.closest('button'); b.disabled = true; b.textContent = 'Testing…'; try { const r = await api('/api/erpnext/test', 'POST', { id }); toast('Connected as ' + (r.user || 'the API user') + (r.canReadQuotations ? '; quotations can be read' : ''), 'ok'); } catch (er) { toast(er.message, 'bad'); } b.disabled = false; b.textContent = 'Test'; }
  };
  const fmtV = (k, v) => (v === '' || v == null ? '<span class="mut">empty</span>' : esc(String(v)));
  $('erPrev').onclick = async () => {
    const b = $('erPrev'); b.disabled = true; $('erRun').textContent = 'Reading ERPNext… (the first time can take a few minutes)';
    try {
      const r = await api('/api/erpnext/preview', 'POST');
      $('erRun').textContent = `${nf(r.matched)} leads matched in ERPNext; ${nf(r.total)} would change.` + (r.total > r.changes.length ? ` The first ${nf(r.changes.length)} are shown.` : '');
      if (r.failed && r.failed.length) $('erRun').insertAdjacentHTML('beforeend', `<div class="err">Not read: ${esc(r.failed.join(' · '))}</div>`);
      $('erOut').innerHTML = r.changes.length ? `<div class="tscroll" style="margin-top:12px;max-height:520px"><table class="tbl"><thead><tr><th>Lead</th><th>Matched by</th><th>Field</th><th>Now</th><th>From ERPNext</th></tr></thead><tbody>${r.changes.map(x => Object.keys(x.changes).map((k, i) => `<tr>${i ? '<td></td><td></td>' : `<td><b>${esc(x.no)}</b><br><span class="mut">${esc(x.company)}</span></td><td class="mut">${esc(x.how)}<br>${esc(x.site)}</td>`}<td>${esc(k)}</td><td>${fmtV(k, x.before[k])}</td><td><b>${fmtV(k, x.changes[k])}</b></td></tr>`).join('')).join('')}</tbody></table></div>` : '<p class="note">Nothing to change: the leads already agree with ERPNext.</p>';
      $('erApply').disabled = !r.total; $('erApply').title = '';
    } catch (e) { $('erRun').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
    b.disabled = false;
  };
  $('erApply').onclick = async () => {
    if (!confirm('Write these values into the leads now? Every change is recorded as made by "erpnext" and is in the next backup.')) return;
    const b = $('erApply'); b.disabled = true; $('erRun').textContent = 'Reading ERPNext again and applying…';
    try { const r = await api('/api/erpnext/apply', 'POST'); toast(nf(r.applied) + ' leads updated from ERPNext', 'ok'); if (r.errors.length) toast(r.errors.slice(0, 3).join(' · '), 'warn'); renderErpAdmin(box); } catch (e) { $('erRun').innerHTML = `<span class="err">${esc(e.message)}</span>`; b.disabled = false; }
  };
}
// in the lead form: links to the ERPNext documents of this lead (when the link has matched it)
async function erpLinksHTML(id) {
  try { const r = await api('/api/erpnext/lead?id=' + encodeURIComponent(id)); const k = r.link; if (!k) return '';
    const a = (lab, d) => (d ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(lab)} ${esc(d.name)} ↗</a>` : '');
    return `<div class="erp-l"><span>In ERPNext</span>${[a('Opportunity', k.opp), a('Quotation', k.quote), a('Sales order', k.so)].filter(Boolean).join('')}</div>`;
  } catch (e) { return ''; }
}
