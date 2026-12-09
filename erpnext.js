/* Optional link to ERPNext (Frappe REST API). Off until an admin switches it on under Admin > ERPNext.
   READ-ONLY towards ERPNext: it never creates or changes anything there.
   What it does: for each CRM lead it finds the matching ERPNext documents and fills, on the lead:
     Deal No (the CRM Deal a quotation is made to, else the Opportunity) ·Quotation No / Value / Currency / Sent Date · Sales Order No / order value / currency / Booking Date
   How a lead is matched (strongest first):
     1. "Quotation No" on the lead is the name of a submitted ERPNext Quotation
     2. "ERP/CRM Ref No" on the lead is an ERPNext Opportunity name (CRM-OPP-...) or Lead name (CRM-LEAD-..., TTS-LEAD-...)
        -> Opportunities of that Lead, Quotations made to that Lead or to those Opportunities
     3. (optional, off by default) Quotations made to the Customer that ERPNext created from that Lead
   Sales Orders are found through the quotation they were made from (Sales Order Item "prevdoc_docname").
   By default only EMPTY fields are filled; "ERPNext wins" mode also corrects fields that differ.
   Several ERPNext sites can be connected (e.g. one per country company). Data cache: data\erpnext.json. Keys: data\erpnext-secrets.json. */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), https = require('https');

module.exports = function (ctx) {
  const { store, save, send, readBody, err, need, DATA, CRM, saveLead } = ctx;
  const FILE = path.join(DATA, 'erpnext.json'), SECRETS = path.join(DATA, 'erpnext-secrets.json');
  const DEF = { enabled: false, autoMinutes: 60, mode: 'fill-empty', amount: 'net_total', customerQuotes: false, setDisposition: false, sites: [] };
  const cfg = () => { const c = Object.assign({}, DEF, store.settings.erpnext || {}); c.sites = Array.isArray(c.sites) ? c.sites : []; return c; };
  const SYS = { id: 'erpnext', role: 'admin', name: 'ERPNext link' };

  let secrets = {}; try { secrets = JSON.parse(fs.readFileSync(SECRETS, 'utf8')); } catch (e) { secrets = {}; } secrets.sites = secrets.sites || {};
  const saveSecrets = () => fs.writeFileSync(SECRETS, JSON.stringify(secrets), { mode: 0o600 });
  let C; try { C = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { C = null; }
  if (!C || typeof C !== 'object') C = {}; C.sites = C.sites || {}; C.links = C.links || {}; C.log = C.log || [];
  const persist = () => { try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(C)); fs.renameSync(FILE + '.tmp', FILE); } catch (e) { console.error('WARNING: could not save erpnext.json (' + e.message + ')'); } };
  const siteCache = id => C.sites[id] || (C.sites[id] = { opps: {}, quotes: {}, sos: {}, custLead: {}, soItems: {}, since: {} });

  // ---------------------------------------------------------------- Frappe REST
  function call(site, pathq) {
    const sec = secrets.sites[site.id] || {};
    return new Promise((ok, no) => {
      let u; try { u = new URL(site.url.replace(/\/$/, '') + pathq); } catch (e) { return no(new Error('The ERPNext address is not valid: ' + site.url)); }
      const lib = u.protocol === 'http:' ? http : https;
      const req = lib.request(u, { method: 'GET', headers: { Authorization: 'token ' + (sec.key || '') + ':' + (sec.secret || ''), Accept: 'application/json' }, timeout: 30000 }, res => {
        const ch = []; res.on('data', c => ch.push(c));
        res.on('end', () => {
          const txt = Buffer.concat(ch).toString(); let j = null; try { j = JSON.parse(txt); } catch (e) { j = null; }
          if (res.statusCode >= 200 && res.statusCode < 300 && j) return ok(j);
          let msg = (j && (j.exception || j.message || j._error_message)) || ('ERPNext answered ' + res.statusCode);
          if (res.statusCode === 401 || res.statusCode === 403) msg = 'ERPNext did not accept the API key and secret, or this user may not read the document (' + res.statusCode + ')';
          no(Object.assign(new Error(String(msg).slice(0, 300)), { code: res.statusCode }));
        });
      });
      req.on('timeout', () => req.destroy(new Error('ERPNext did not answer in time')));
      req.on('error', e => no(new Error('Cannot reach ERPNext at ' + site.url + ' (' + e.message + ')')));
      req.end();
    });
  }
  async function list(site, doctype, fields, filters, cap) { // every page of a list
    const out = [], size = 500;
    for (let start = 0; start < (cap || 200000); start += size) {
      const q = '/api/resource/' + encodeURIComponent(doctype) + '?fields=' + encodeURIComponent(JSON.stringify(fields)) + '&filters=' + encodeURIComponent(JSON.stringify(filters || [])) + '&limit_start=' + start + '&limit_page_length=' + size + '&order_by=' + encodeURIComponent('modified asc');
      const j = await call(site, q), rows = Array.isArray(j.data) ? j.data : [];
      out.push(...rows); if (rows.length < size) break;
    }
    return out;
  }
  const back2 = s => { if (!s) return ''; const d = new Date(String(s).replace(' ', 'T') + 'Z'); if (isNaN(d)) return ''; d.setUTCDate(d.getUTCDate() - 2); return d.toISOString().slice(0, 19).replace('T', ' '); };
  const maxMod = (rows, cur) => rows.reduce((a, r) => (r.modified && r.modified > a ? r.modified : a), cur || '');

  const RUN = { running: false, phase: '', startedAt: '', site: '' };
  async function fetchSite(site) { // bring the cache of one site up to date (only what changed since last time, with 2 days overlap)
    const sc = siteCache(site.id), since = k => (sc.since[k] ? [['modified', '>=', back2(sc.since[k])]] : []);
    RUN.site = site.name || site.url;
    RUN.phase = 'Reading opportunities';
    const opps = await list(site, 'Opportunity', ['name', 'opportunity_from', 'party_name', 'status', 'modified'], since('opp'));
    opps.forEach(o => { sc.opps[o.name] = { from: o.opportunity_from || '', party: o.party_name || '', status: o.status || '' }; }); sc.since.opp = maxMod(opps, sc.since.opp);
    RUN.phase = 'Reading customers created from leads';
    const cus = await list(site, 'Customer', ['name', 'lead_name', 'modified'], [['lead_name', 'is', 'set']].concat(since('cus')));
    cus.forEach(c => { if (c.lead_name) sc.custLead[c.name] = c.lead_name; }); sc.since.cus = maxMod(cus, sc.since.cus);
    RUN.phase = 'Reading quotations';
    const qs = await list(site, 'Quotation', ['name', 'quotation_to', 'party_name', 'opportunity', 'transaction_date', 'currency', 'net_total', 'grand_total', 'status', 'docstatus', 'modified'], [['docstatus', '=', 1]].concat(since('qt')));
    qs.forEach(q => { sc.quotes[q.name] = { to: q.quotation_to || '', party: q.party_name || '', opp: q.opportunity || '', date: q.transaction_date || '', cur: q.currency || '', net: +q.net_total || 0, gross: +q.grand_total || 0, status: q.status || '' }; }); sc.since.qt = maxMod(qs, sc.since.qt);
    RUN.phase = 'Reading sales orders';
    const sos = await list(site, 'Sales Order', ['name', 'customer', 'transaction_date', 'currency', 'net_total', 'grand_total', 'status', 'modified'], [['docstatus', '=', 1]].concat(since('so')));
    sos.forEach(s => { sc.sos[s.name] = { customer: s.customer || '', date: s.transaction_date || '', cur: s.currency || '', net: +s.net_total || 0, gross: +s.grand_total || 0, status: s.status || '' }; });
    RUN.phase = 'Linking sales orders to quotations';
    if (sos.length) { // which quotation each order came from: one query over the item rows; if the site refuses it, read the orders one by one
      try {
        const rows = await list(site, 'Sales Order', ['name', '`tabSales Order Item`.`prevdoc_docname` as qt'], [['docstatus', '=', 1]].concat(since('so')));
        rows.forEach(r => { if (r.qt) (sc.soItems[r.name] = sc.soItems[r.name] || []).includes(r.qt) || sc.soItems[r.name].push(r.qt); });
      } catch (e) {
        for (const s of sos.slice(0, 400)) { try { const j = await call(site, '/api/resource/' + encodeURIComponent('Sales Order') + '/' + encodeURIComponent(s.name)); sc.soItems[s.name] = [...new Set(((j.data || {}).items || []).map(i => i.prevdoc_docname).filter(Boolean))]; } catch (e2) { /* skip this one */ } }
      }
    }
    sc.since.so = maxMod(sos, sc.since.so); sc.fetchedAt = new Date().toISOString();
  }

  // ---------------------------------------------------------------- matching
  const nz = s => String(s == null ? '' : s).trim().toUpperCase();
  function indexSite(sc) {
    const oppsByLead = {}, quotesBy = { party: {}, opp: {} }, leadByCust = sc.custLead, soByQuote = {};
    Object.entries(sc.opps).forEach(([n, o]) => { if (/lead/i.test(o.from)) (oppsByLead[nz(o.party)] = oppsByLead[nz(o.party)] || []).push(n); });
    Object.entries(sc.quotes).forEach(([n, q]) => { (quotesBy.party[nz(q.party)] = quotesBy.party[nz(q.party)] || []).push(n); if (q.opp) (quotesBy.opp[nz(q.opp)] = quotesBy.opp[nz(q.opp)] || []).push(n); });
    Object.entries(sc.soItems).forEach(([so, qts]) => qts.forEach(q => (soByQuote[nz(q)] = soByQuote[nz(q)] || []).push(so)));
    const custByLead = {}; Object.entries(leadByCust).forEach(([c, l]) => (custByLead[nz(l)] = custByLead[nz(l)] || []).push(c));
    const quoteNames = {}; Object.keys(sc.quotes).forEach(n => (quoteNames[nz(n)] = n)); const oppNames = {}; Object.keys(sc.opps).forEach(n => (oppNames[nz(n)] = n));
    return { oppsByLead, quotesBy, soByQuote, custByLead, quoteNames, oppNames };
  }
  function matchLead(l, sc, ix, c) {
    const ref = nz(l['ERP/CRM Ref No']), qno = nz(l['Quotation No']), how = [];
    const quotes = new Set(), opps = new Set();
    if (qno && ix.quoteNames[qno]) { quotes.add(ix.quoteNames[qno]); how.push('quotation number'); }
    if (ref) {
      if (ix.oppNames[ref]) { opps.add(ix.oppNames[ref]); how.push('opportunity ' + ix.oppNames[ref]); const o = sc.opps[ix.oppNames[ref]]; if (/lead/i.test(o.from)) (ix.oppsByLead[nz(o.party)] || []).forEach(x => opps.add(x)); }
      else {
        const n0 = opps.size + quotes.size;
        (ix.oppsByLead[ref] || []).forEach(x => opps.add(x)); (ix.quotesBy.party[ref] || []).forEach(q => { if (/lead|deal/i.test(sc.quotes[q].to)) quotes.add(q); });
        if (c.customerQuotes) (ix.custByLead[ref] || []).forEach(cu => (ix.quotesBy.party[nz(cu)] || []).forEach(q => { if (/customer/i.test(sc.quotes[q].to)) quotes.add(q); }));
        if (opps.size + quotes.size > n0) how.push('ERPNext lead/deal ' + l['ERP/CRM Ref No'].trim());
      }
      opps.forEach(o => (ix.quotesBy.opp[nz(o)] || []).forEach(q => quotes.add(q)));
    }
    [...quotes].forEach(q => { const o = sc.quotes[q].opp; if (o && sc.opps[o]) opps.add(o); });
    if (!quotes.size && !opps.size) return null;
    const qList = [...quotes].sort((a, b) => (sc.quotes[a].date < sc.quotes[b].date ? 1 : -1)), q = qList[0] ? sc.quotes[qList[0]] : null;
    const soNames = new Set(); qList.forEach(n => (ix.soByQuote[nz(n)] || []).forEach(s => soNames.add(s)));
    const soList = [...soNames].filter(s => sc.sos[s]).sort((a, b) => (sc.sos[a].date < sc.sos[b].date ? 1 : -1)), so = soList[0] ? sc.sos[soList[0]] : null;
    const oppName = (q && q.opp && sc.opps[q.opp]) ? q.opp : [...opps].sort().pop() || '';
    // Deal No: a quotation made to a CRM Deal carries the deal number in party_name (newest such quotation first); otherwise the Opportunity
    const dealQ = qList.find(n => /deal/i.test(sc.quotes[n].to) && sc.quotes[n].party), dealName = dealQ ? sc.quotes[dealQ].party : oppName;
    return { how: how.join(', '), opp: oppName, deal: dealName, quote: qList[0] || '', q, so: soList[0] || '', s: so, quotesFound: qList.length, ordersFound: soList.length };
  }
  function proposed(l, m, c) { // the field changes this match suggests
    const amt = x => Math.round((c.amount === 'grand_total' ? x.gross : x.net) * 100) / 100, out = {};
    const put = (k, v) => { if (v === '' || v == null) return; const cur = l[k]; if (String(cur ?? '') === String(v)) return; if (c.mode !== 'overwrite' && cur !== '' && cur != null) return; out[k] = v; };
    if (m.deal) put('Deal No', m.deal);
    if (m.q) { put('Quotation No', m.quote); put('Quotation Value', amt(m.q)); put('Currency 1', nz(m.q.cur)); put('Quotation Sent Date', m.q.date); }
    if (m.s) { put('Sales Order No', m.so); put('Revenue Generated', amt(m.s)); put('Currency 2', nz(m.s.cur)); put('Booking Date', m.s.date); if (!l['Conversion Date']) put('Conversion Date', m.s.date); }
    if (c.setDisposition) {
      const d = l.Disposition || '';
      if (m.s && !/won|lost|reject/i.test(d)) out.Disposition = 'Order Won';
      else if (m.q && /^(|feedback pending|contact established)$/i.test(d)) out.Disposition = 'Quotation Sent';
    }
    return out;
  }
  function plan() { // every change the link would make now, from the cached ERPNext data
    const c = cfg(), sites = c.sites.filter(s => secrets.sites[s.id]), changes = [], links = {};
    const ixs = sites.map(s => [s, siteCache(s.id), null]); ixs.forEach(x => (x[2] = indexSite(x[1])));
    let matched = 0;
    for (const l of Object.values(store.leads)) {
      let best = null;
      for (const [s, sc, ix] of ixs) { const m = matchLead(l, sc, ix, c); if (m && (!best || (m.s && !best.m.s) || (m.q && !best.m.q))) best = { s, m }; }
      if (!best) continue; matched++;
      links[l.id] = { site: best.s.id, url: best.s.url, opp: best.m.opp, quote: best.m.quote, so: best.m.so, how: best.m.how, quotes: best.m.quotesFound, orders: best.m.ordersFound };
      const ch = proposed(l, best.m, c); if (Object.keys(ch).length) changes.push({ id: l.id, no: l['Lead No'], company: l['Company Name'], how: best.m.how, site: best.s.name || best.s.url, changes: ch, before: Object.fromEntries(Object.keys(ch).map(k => [k, l[k] ?? ''])) });
    }
    return { matched, changes, links };
  }
  async function apply(p, by) {
    let ok = 0; const errors = [];
    for (const x of p.changes) { try { await saveLead(SYS, Object.assign({ id: x.id }, x.changes), false); ok++; } catch (e) { errors.push(x.no + ': ' + e.message); } }
    C.links = p.links; C.lastApply = { at: new Date().toISOString(), by, leads: ok, errors: errors.slice(0, 20) }; persist();
    return { ok, errors };
  }
  async function runSync(why, doApply) {
    if (RUN.running) throw err(409, 'A read from ERPNext is already running');
    const c = cfg(), sites = c.sites.filter(s => secrets.sites[s.id]); if (!sites.length) throw err(400, 'Add an ERPNext site with its API key and secret first');
    Object.assign(RUN, { running: true, phase: 'Starting', startedAt: new Date().toISOString() });
    try {
      const failed = []; // a site that cannot be read is reported; the others still count
      for (const s of sites) { try { await fetchSite(s); } catch (e) { failed.push((s.name || s.url) + ': ' + e.message); } }
      if (failed.length === sites.length) throw new Error(failed.join(' · '));
      const p = plan(); let res = null; if (doApply) res = await apply(p, why);
      C.lastSync = new Date().toISOString(); C.lastError = failed.join(' · '); C.log.unshift({ at: C.lastSync, why, matched: p.matched, changes: p.changes.length, applied: res ? res.ok : 0, error: failed.length ? 'not read: ' + failed.join(' · ') : '' }); C.log.length = Math.min(C.log.length, 15); persist();
      return { p, res, failed };
    } catch (e) { C.lastError = e.message; C.log.unshift({ at: new Date().toISOString(), why, error: e.message }); C.log.length = Math.min(C.log.length, 15); persist(); throw err(502, e.message); }
    finally { RUN.running = false; RUN.phase = ''; RUN.site = ''; }
  }
  let timer = null;
  function schedule() {
    clearInterval(timer); const c = cfg(); if (!c.enabled || !(+c.autoMinutes > 0)) return;
    timer = setInterval(() => { runSync('automatic', true).catch(e => console.error('ERPNext:', e.message)); }, Math.max(15, +c.autoMinutes) * 60e3); timer.unref();
  }
  function statusOut() {
    const c = cfg();
    return Object.assign({}, c, { sites: c.sites.map(s => Object.assign({}, s, { hasKey: !!(secrets.sites[s.id] || {}).key, keyHint: (secrets.sites[s.id] || {}).key ? '…' + secrets.sites[s.id].key.slice(-4) : '', cached: C.sites[s.id] ? { opps: Object.keys(C.sites[s.id].opps).length, quotes: Object.keys(C.sites[s.id].quotes).length, orders: Object.keys(C.sites[s.id].sos).length, at: C.sites[s.id].fetchedAt || '' } : null })),
      lastSync: C.lastSync || '', lastError: C.lastError || '', lastApply: C.lastApply || null, log: C.log, run: { running: RUN.running, phase: RUN.phase, site: RUN.site }, linked: Object.keys(C.links).length });
  }

  async function handle(req, res, url, u) {
    const p = url.pathname, m = req.method;
    const json = async () => { const b = await readBody(req, 2e5); try { return JSON.parse(b.toString() || '{}'); } catch (e) { throw err(400, 'Bad request'); } };
    if (p === '/api/erpnext/lead' && m === 'GET') { // links for one lead (anyone signed in)
      const lk = C.links[url.searchParams.get('id')]; if (!lk) return send(req, res, 200, { link: null });
      const base = String(lk.url || '').replace(/\/$/, ''), doc = (dt, n) => (n ? { name: n, url: base + '/app/' + dt + '/' + encodeURIComponent(n) } : null);
      return send(req, res, 200, { link: { opp: doc('opportunity', lk.opp), quote: doc('quotation', lk.quote), so: doc('sales-order', lk.so), how: lk.how, quotes: lk.quotes, orders: lk.orders } });
    }
    need(u, u.role === 'admin', 'Only admin users can set up the ERPNext link');
    if (p === '/api/erpnext/status' && m === 'GET') return send(req, res, 200, statusOut());
    if (p === '/api/erpnext/settings' && m === 'PUT') {
      const j = await json(), s = store.settings.erpnext = Object.assign({}, DEF, store.settings.erpnext || {});
      ['enabled', 'customerQuotes', 'setDisposition'].forEach(k => { if (typeof j[k] === 'boolean') s[k] = j[k]; });
      if (['fill-empty', 'overwrite'].includes(j.mode)) s.mode = j.mode; if (['net_total', 'grand_total'].includes(j.amount)) s.amount = j.amount;
      if (j.autoMinutes != null) s.autoMinutes = Math.max(0, Math.min(1440, Math.round(+j.autoMinutes) || 0));
      if (j.site) { // add or change one site
        const x = j.site, url2 = String(x.url || '').trim().replace(/\/+$/, '');
        if (!/^https?:\/\/[^\s/]+/i.test(url2)) throw err(400, 'Enter the full ERPNext address, e.g. https://erp.tritorc.com');
        const sites = Array.isArray(s.sites) ? s.sites.map(y => Object.assign({}, y)) : [], old = sites.find(y => y.id === x.id);
        if ((x.key || x.secret) && !(x.key && x.secret)) throw err(400, 'Enter both the API key and the API secret');
        if (!old && !(x.key && x.secret)) throw err(400, 'A new site needs its API key and API secret');
        if (sites.some(y => y.id !== (old && old.id) && y.url.toLowerCase() === url2.toLowerCase())) throw err(400, 'This ERPNext address is already in the list: change that line instead');
        const site = old || { id: 'erp' + Date.now().toString(36) }; if (!old) sites.push(site); // checks first, then change anything
        site.url = url2; site.name = String(x.name || '').trim().slice(0, 60) || url2.replace(/^https?:\/\//, ''); s.sites = sites;
        if (x.key && x.secret) { secrets.sites[site.id] = { key: String(x.key).trim(), secret: String(x.secret).trim() }; saveSecrets(); }
      }
      if (j.removeSite) { s.sites = (s.sites || []).filter(y => y.id !== j.removeSite); delete secrets.sites[j.removeSite]; delete C.sites[j.removeSite]; saveSecrets(); persist(); }
      save('settings'); schedule(); return send(req, res, 200, statusOut());
    }
    if (p === '/api/erpnext/test' && m === 'POST') {
      const j = await json(), site = cfg().sites.find(s => s.id === j.id); if (!site) throw err(404, 'Site not found');
      try { const me = await call(site, '/api/method/frappe.auth.get_logged_user'); const q = await call(site, '/api/resource/Quotation?limit_page_length=1&fields=' + encodeURIComponent('["name"]')); return send(req, res, 200, { ok: true, user: me.message || '', canReadQuotations: Array.isArray(q.data) }); }
      catch (e) { throw err(502, e.message); }
    }
    if (p === '/api/erpnext/preview' && m === 'POST') { const r = await runSync('preview by ' + u.id, false); return send(req, res, 200, { matched: r.p.matched, total: r.p.changes.length, changes: r.p.changes.slice(0, 300), failed: r.failed }); }
    if (p === '/api/erpnext/apply' && m === 'POST') { const r = await runSync('applied by ' + u.id, true); return send(req, res, 200, { matched: r.p.matched, applied: r.res.ok, errors: r.res.errors.concat(r.failed) }); }
    throw err(404, 'Not found');
  }
  return { handle, boot: schedule, _runSync: runSync };
};
