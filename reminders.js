/* Reminders: what needs attention today, for the marketing team (who chase the salespeople), for salespeople (their own leads) and for the events team (prospects).
   Nothing here changes any lead; it only reads, plus a per-person "snooze". Loaded by server.js. */
'use strict';

module.exports = function (ctx) {
  const { store, save, send, readBody, err, need, CRM } = ctx;
  const P = require('./public/prospects-shared.js');
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const dn = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
  const addDays = (s, k) => { const d = new Date((dn(s) + k) * 864e5); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  const diff = (a, b) => dn(b) - dn(a); // days from a to b
  const DEF = { quoteDays: 3, feedbackDays: 3, openedDays: 2, windowDays: 90, staleDays: 30, prospectDays: 2 };
  store.settings.reminders = store.settings.reminders || {};
  if (!store.settings.reminders.openedSince) { store.settings.reminders.openedSince = today(); save('settings'); } // "not opened" only applies to leads that came in after opening was tracked
  const cfg = () => Object.assign({}, DEF, store.settings.reminders);
  const trunc = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const first = s => String(s || '').trim().split(/\s+/)[0] || 'there';
  const fmt = d => (d ? CRM.fmtDate(d) : '');
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const open = l => !CRM.isSale(l) && !CRM.isLost(l) && !CRM.isRej(l);

  function leadContext(l) {
    const o = [];
    if (l.Salesperson) o.push('Salesperson: ' + l.Salesperson + (l['Team Manager'] ? ' (manager ' + l['Team Manager'] + ')' : ''));
    if (CRM.isQuote(l)) { const qd = l['Quotation Sent Date']; o.push('Quotation: ' + [l['Currency 1'], CRM.inr(l['Quotation Value'])].filter(Boolean).join(' ') + (qd ? ', sent ' + fmt(qd) : '')); }
    if (l['Status/Statement']) o.push('Last status: ' + trunc(l['Status/Statement'], 170));
    if (l['Next Action Required']) o.push('Next action noted: ' + trunc(l['Next Action Required'], 170));
    if (l['Depth of Discussion']) o.push('Discussed so far: ' + trunc(l['Depth of Discussion'], 170));
    if (l['Visit Status'] && !/^(not set|not needed)$/i.test(l['Visit Status'])) o.push('Visit: ' + l['Visit Status'] + (l['Visit Date'] ? ' on ' + fmt(l['Visit Date']) : '') + (l['Who Goes'] ? ', ' + l['Who Goes'] : '') + (l['Visit Purpose'] ? ' (' + trunc(l['Visit Purpose'], 60) + ')' : ''));
    if (l['Requirement'] && !o.some(x => /^Discussed|^Last status/.test(x))) o.push('Enquiry: ' + trunc(l['Requirement'], 150));
    return o;
  }
  // a ready-to-send note for the salesperson, with the context the marketing person needs ("you told us this last time, now ...")
  function leadMessage(l, kind, due, n) {
    const hi = 'Hi ' + first(l.Salesperson) + ', ', co = (l['Company Name'] || l.Name || 'this customer') + ' (' + l['Lead No'] + ')';
    const last = l['Status/Statement'] ? ' Last time you noted: "' + trunc(l['Status/Statement'], 140) + '".' : '', next = l['Next Action Required'] ? ' The next action recorded was: "' + trunc(l['Next Action Required'], 140) + '".' : '';
    const val = CRM.isQuote(l) && l['Quotation Value'] ? ' of ' + [l['Currency 1'], CRM.inr(l['Quotation Value'])].filter(Boolean).join(' ') : '';
    switch (kind) {
      case 'quote': return hi + 'checking on ' + co + ': our quotation' + val + ' went out on ' + fmt(l['Quotation Sent Date'] || l.Date) + ', ' + plural(n, 'day') + ' ago.' + last + next + ' Has the customer replied, and what is the next step and by when?';
      case 'followup': return hi + 'you planned a follow-up with ' + co + ' for ' + fmt(due) + '.' + last + next + ' What happened, and what is the next step?';
      case 'feedback': return hi + co + ' was sent to you on ' + fmt(l.Date) + ' (' + plural(n, 'day') + ' ago) and still shows "Feedback Pending".' + ' Could you update what happened on the first contact, and whether it is a real requirement?';
      case 'opened': return hi + co + ' was assigned to you on ' + fmt(l.Date) + ' and has not been opened yet. Could you take a look today and update the status?';
      case 'visit': return hi + 'the visit to ' + co + (due < today() ? ' was planned for ' + fmt(due) + ' and the outcome is not recorded.' : due === today() ? ' is today.' : ' is tomorrow.') + (l['Visit Purpose'] ? ' Purpose: ' + trunc(l['Visit Purpose'], 80) + '.' : '') + ' Please ' + (due < today() ? 'record what happened' : 'confirm the plan') + '.' + next;
      default: return '';
    }
  }

  function collect(u) {
    const c = cfg(), td = today(), lim = addDays(td, -c.windowDays), snz = (store.settings.snooze || {})[u.id] || {}, items = []; let hidden = 0;
    const stale = {}; // anything this far past due is old backlog: counted, not listed one by one (it would bury what can still be acted on)
    const push = it => {
      if ((snz[it.key] || '') > td) { hidden++; return; }
      if (it.overdue > c.staleDays && it.kind !== 'p-new') { const g = stale[it.app + '-' + it.kind] || (stale[it.app + '-' + it.kind] = { app: it.app, kind: it.kind, n: 0, max: 0 }); g.n++; g.max = Math.max(g.max, it.overdue); return; }
      items.push(it);
    };
    const role = u.role, mine = role === 'sales' ? CRM.nzs(u.salesperson) : '';
    const seeLeads = role === 'admin' || role === 'marketing' || (role === 'sales' && !!mine), seeProspects = role === 'admin' || role === 'marketing' || role === 'events';
    if (seeLeads) for (const l of Object.values(store.leads)) {
      if (mine && CRM.nzs(l.Salesperson) !== mine) continue; if (!open(l)) continue;
      const base = { app: 'crm', id: l.id, no: l['Lead No'], company: l['Company Name'] || l.Name || '', who: l.Salesperson || '', ctx: leadContext(l) };
      const nf = l['Next Follow-up'], quote = CRM.isQuote(l), qd = l['Quotation Sent Date'] || (quote ? l.Date : ''), fresh = l.Date >= lim || (qd && qd >= lim) || (nf && nf >= lim);
      if (!fresh) continue; let handled = false;
      if (nf && nf <= td) { const od = diff(nf, td); push(Object.assign({}, base, { key: 'followup:' + l.id, kind: 'followup', due: nf, overdue: od, title: base.company + ': follow-up ' + (od > 0 ? plural(od, 'day') + ' overdue' : 'due today'), msg: leadMessage(l, 'followup', nf, od) })); handled = true; }
      if (l['Visit Date'] && /^(to plan|scheduled)$/i.test(l['Visit Status'] || '') && l['Visit Date'] <= addDays(td, 1)) { const vd = l['Visit Date'], od = diff(vd, td); push(Object.assign({}, base, { key: 'visit:' + l.id, kind: 'visit', due: vd, overdue: od, title: base.company + ': visit ' + (od > 0 ? 'date passed, outcome missing' : od === 0 ? 'today' : 'tomorrow'), msg: leadMessage(l, 'visit', vd, od) })); }
      if (handled) continue;
      if (nf && nf > td) continue; // a follow-up date in the future is the plan: stay quiet until then
      if (quote) { const due = addDays(qd, c.quoteDays); if (due <= td) { const n = diff(qd, td); push(Object.assign({}, base, { key: 'quote:' + l.id, kind: 'quote', due, overdue: diff(due, td), title: base.company + ': quotation sent ' + plural(n, 'day') + ' ago, no update', msg: leadMessage(l, 'quote', due, n) })); } continue; }
      if (l.Salesperson && /^(feedback pending)?$/i.test(l.Disposition || '')) {
        if (!l['Lead Opened On'] && l.Date >= c.openedSince && l.Date <= addDays(td, -c.openedDays)) { const n = diff(l.Date, td); push(Object.assign({}, base, { key: 'opened:' + l.id, kind: 'opened', due: addDays(l.Date, c.openedDays), overdue: n - c.openedDays, title: base.company + ': not opened by ' + l.Salesperson + ' (' + plural(n, 'day') + ')', msg: leadMessage(l, 'opened', l.Date, n) })); }
        else if (l['Lead Opened On'] || l.Date < c.openedSince) { if (l.Date >= lim && l.Date <= addDays(td, -c.feedbackDays)) { const n = diff(l.Date, td); push(Object.assign({}, base, { key: 'feedback:' + l.id, kind: 'feedback', due: addDays(l.Date, c.feedbackDays), overdue: n - c.feedbackDays, title: base.company + ': no feedback from ' + l.Salesperson + ' for ' + plural(n, 'day'), msg: leadMessage(l, 'feedback', l.Date, n) })); } }
      }
    }
    if (seeProspects) {
      const never = new Map(), plim = addDays(td, -180);
      for (const p of Object.values(store.prospects)) {
        if (!P.isActive(p) || p['RFQ Lead Id'] || p['Captured On'] < plim) continue;
        const who = p.Name || p['Company Name'] || p.Email, base = { app: 'prospects', id: p.id, no: p['Prospect No'], company: p['Company Name'] || p.Name || '', who: p.Owner || '' };
        const pctx = () => { const o = [p.Event + (p['Source Type'] ? ' (' + p['Source Type'] + ')' : '') + (p['Captured On'] ? ', captured ' + fmt(p['Captured On']) : '')]; if (p['Last Outcome']) o.push('Last contact: ' + p['Last Outcome'] + ' on ' + fmt(p['Last Contact'])); const lg = (p.Log || []).filter(x => x.note).slice(-1)[0]; if (lg) o.push('Last note: ' + trunc(lg.note, 170)); else if (p.Comment) o.push('Note: ' + trunc(p.Comment, 170)); if (p.Requirement) o.push('Requirement: ' + trunc(p.Requirement, 150)); if (p['Known In CRM']) o.push('Already in the Marketing CRM (' + p['Known In CRM'] + ' leads, latest ' + p['Known Lead No'] + ')'); return o; };
        const nf = p['Next Follow-up'];
        if (nf && nf <= td) { const od = diff(nf, td); push(Object.assign({}, base, { key: 'p-followup:' + p.id, kind: 'p-followup', due: nf, overdue: od, title: who + (p['Company Name'] && p.Name ? ' · ' + p['Company Name'] : '') + ': prospect follow-up ' + (od > 0 ? plural(od, 'day') + ' overdue' : 'due today'), ctx: pctx() })); }
        else if (p['Visit Date'] && /^(to plan|scheduled)$/i.test(p['Visit Status'] || '') && p['Visit Date'] <= addDays(td, 1)) { const od = diff(p['Visit Date'], td); push(Object.assign({}, base, { key: 'p-visit:' + p.id, kind: 'p-visit', due: p['Visit Date'], overdue: od, title: who + ': visit ' + (od > 0 ? 'date passed, outcome missing' : od === 0 ? 'today' : 'tomorrow'), ctx: pctx() })); }
        else if (!nf && !p.Called && !p['Mail Sent'] && !p.Attempts && p['Captured On'] <= addDays(td, -c.prospectDays)) { const k = p['Event Id'] || p.Event; if (!never.has(k)) never.set(k, { event: p.Event, n: 0, oldest: p['Captured On'] }); const g = never.get(k); g.n++; if (p['Captured On'] < g.oldest) g.oldest = p['Captured On']; }
      }
      for (const [k, g] of never) push({ key: 'p-new:' + k, kind: 'p-new', app: 'prospects', id: '', event: g.event, no: '', company: g.event, who: '', due: addDays(g.oldest, c.prospectDays), overdue: diff(addDays(g.oldest, c.prospectDays), td), title: g.event + ': ' + plural(g.n, 'prospect') + ' not contacted yet', ctx: ['Captured from ' + fmt(g.oldest) + ' onwards, nobody has called or mailed them.'] });
    }
    const WHAT = { quote: 'quotations with no update', feedback: 'leads still waiting for feedback', opened: 'leads still not opened', followup: 'missed follow-ups', visit: 'visits whose date passed without an outcome', 'p-followup': 'missed prospect follow-ups', 'p-visit': 'prospect visits without an outcome' };
    for (const g of Object.values(stale)) {
      const key = 'stale:' + g.app + '-' + g.kind; if ((snz[key] || '') > td) { hidden++; continue; }
      items.push({ key, kind: 'stale', stale: true, skind: g.kind, app: g.app, id: '', no: '', company: '', who: '', due: '', overdue: -1, title: g.n + ' ' + WHAT[g.kind] + ', more than ' + c.staleDays + ' days overdue', ctx: ['The oldest is ' + g.max + ' days overdue.', g.app === 'crm' ? 'These are probably no longer live: mark them Lost or Rejected, or chase them all in one go.' : 'Decide for each: contact again, or close them as not interested.'] });
    }
    items.sort((a, b) => b.overdue - a.overdue);
    return { items: items.slice(0, 200), total: items.length, hidden, cfg: c };
  }

  async function handle(req, res, url, u) {
    const p = url.pathname, m = req.method;
    const json = async () => { const b = await readBody(req, 1e6); try { return JSON.parse(b.toString() || '{}'); } catch (e) { throw err(400, 'Bad request'); } };
    if (p === '/api/reminders' && m === 'GET') return send(req, res, 200, collect(u));
    if (p === '/api/reminders/snooze' && m === 'POST') {
      const j = await json(), days = Math.min(30, Math.max(1, Math.round(+j.days || 1))), key = String(j.key || ''); if (!/^[a-z-]+:[\w-]+$/i.test(key)) throw err(400, 'Bad reminder');
      const s = (store.settings.snooze = store.settings.snooze || {}); (s[u.id] = s[u.id] || {})[key] = addDays(today(), days);
      Object.keys(s[u.id]).forEach(k => { if (s[u.id][k] <= today()) delete s[u.id][k]; }); save('settings'); return send(req, res, 200, { until: s[u.id][key] });
    }
    if (p === '/api/reminders/settings' && m === 'GET') return send(req, res, 200, cfg());
    if (p === '/api/reminders/settings' && m === 'PUT') {
      need(u, u.role === 'admin' || u.role === 'marketing', 'Only admin and marketing users can change the rules'); const j = await json(), cur = store.settings.reminders;
      ['quoteDays', 'feedbackDays', 'openedDays', 'windowDays', 'staleDays', 'prospectDays'].forEach(k => { if (j[k] !== undefined) { const v = Math.round(+j[k]); if (!(v >= 0 && v <= 365)) throw err(400, 'Days must be between 0 and 365'); cur[k] = v; } });
      if (j.openedSince !== undefined) { const d = CRM.ymd(j.openedSince); if (!d) throw err(400, 'Enter a valid date'); cur.openedSince = d; }
      save('settings'); return send(req, res, 200, cfg());
    }
    throw err(404, 'Not found');
  }
  return { handle, collect };
};
