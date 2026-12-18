/* Brevo e-mail status for every lead.
   The CRM server reads from Brevo (the only thing it sends is the e-mailed sign-in codes, see sendMail) with the API key kept in data\brevo-secrets.json (or BREVO_API_KEY).
   Two sources are combined per e-mail address:
     1. Transactional e-mails (SMTP / API sends): the events log, read in bulk for the last N days.
     2. Marketing campaigns: each contact's campaign statistics, checked a few hundred contacts per run.
   For each address the newest message decides the status:  read (opened or clicked) / unread (delivered, not opened) /
   sent (accepted, not delivered yet) / bounced (bounced, blocked or invalid).  An address with no message at all is "unsent".
   Results live in data\brevo.json; nothing is written into the leads themselves. */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), https = require('https');

module.exports = function (ctx) {
  const { store, save, send, readBody, err, need, DATA } = ctx;
  const FILE = path.join(DATA, 'brevo.json'), SECRETS = path.join(DATA, 'brevo-secrets.json');
  const BASE = (process.env.BREVO_API_BASE || 'https://api.brevo.com/v3').replace(/\/$/, '');
  const isPower = u => u.role === 'admin' || u.role === 'marketing';
  const DEF = { enabled: true, lookbackDays: 90, autoMinutes: 30, campaigns: true, campaignBatch: 400 };
  const cfg = () => Object.assign({}, DEF, store.settings.brevo || {});
  const MAX_MSGS = 20; // messages remembered per address (newest first)

  let secrets = {}; try { secrets = JSON.parse(fs.readFileSync(SECRETS, 'utf8')); } catch (e) { secrets = {}; }
  const apiKey = () => process.env.BREVO_API_KEY || secrets.key || '';
  const keyHint = () => { const k = apiKey(); return k ? '…' + k.slice(-4) : ''; };
  const keySource = () => (process.env.BREVO_API_KEY ? 'environment' : secrets.key ? 'saved' : '');

  let B; try { B = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { B = null; }
  if (!B || typeof B !== 'object' || !B.emails) B = { emails: {}, campaigns: {}, rev: 0, txTo: '', lastSync: '', lastError: '' };
  B.campaigns = B.campaigns || {};
  let timer = null, dirty = false;
  const persist = () => { dirty = true; if (!timer) timer = setTimeout(flush, 1500); };
  function flush() {
    clearTimeout(timer); timer = null; if (!dirty) return;
    try { fs.writeFileSync(FILE + '.tmp', JSON.stringify(B)); fs.renameSync(FILE + '.tmp', FILE); dirty = false; }
    catch (e) { console.error('WARNING: could not save brevo.json (' + e.message + ')'); timer = setTimeout(flush, 5000); }
  }
  process.on('exit', () => { try { flush(); } catch (e) { /* nothing more to do */ } });

  // ---------------------------------------------------------------- which addresses we care about
  const EMAIL_RX = /[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g;
  const emailsOf = l => [...new Set((String((l && l.Email) || '').match(EMAIL_RX) || []).map(e => e.toLowerCase()))];
  function leadEmails() { // address -> newest lead date (used to check recent leads first)
    const m = new Map();
    for (const l of Object.values(store.leads)) for (const e of emailsOf(l)) { const d = l.Date || ''; if (!m.has(e) || m.get(e) < d) m.set(e, d); }
    return m;
  }

  // ---------------------------------------------------------------- talking to Brevo
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function call(pathq, method) {
    return new Promise((ok, no) => {
      const u = new URL(BASE + pathq), lib = u.protocol === 'http:' ? http : https;
      const req = lib.request(u, { method: method || 'GET', headers: { 'api-key': apiKey(), accept: 'application/json' }, timeout: 20000 }, res => {
        const ch = []; res.on('data', c => ch.push(c));
        res.on('end', () => {
          const txt = Buffer.concat(ch).toString(); let j = null; try { j = txt ? JSON.parse(txt) : {}; } catch (e) { j = null; }
          if (res.statusCode >= 200 && res.statusCode < 300) return ok(j || {});
          const e = new Error((j && j.message) || 'Brevo answered ' + res.statusCode); e.code = res.statusCode; e.reset = +res.headers['x-sib-ratelimit-reset'] || 0; no(e);
        });
      });
      req.on('timeout', () => req.destroy(new Error('Brevo did not answer in time')));
      req.on('error', e => no(Object.assign(new Error('Cannot reach Brevo (' + e.message + '). The computer that runs the CRM needs internet access to api.brevo.com.'), { code: 0 })));
      req.end();
    });
  }
  async function get(pathq) { // waits and retries when Brevo says "too many requests"
    for (let i = 0; ; i++) {
      try { return await call(pathq); }
      catch (e) {
        if (e.code === 429 && i < 4) { await sleep(Math.min(60, Math.max(2, e.reset || 5 * (i + 1))) * 1000); continue; }
        if ((e.code === 0 || e.code >= 500) && i < 2) { await sleep(3000); continue; }
        if (e.code === 401 || e.code === 403) throw Object.assign(new Error('Brevo did not accept the API key (' + e.message + '). Check it under Admin, Brevo e-mail.'), { code: e.code });
        throw e;
      }
    }
  }

  // ---------------------------------------------------------------- one address' messages -> status
  const RANK = { read: 4, unread: 3, sent: 2, bounced: 1 };
  function msgStatus(m) { return m.o || m.c ? 'read' : m.b ? 'bounced' : m.d ? 'unread' : 'sent'; }
  function rec(email) { return B.emails[email] || (B.emails[email] = { m: [] }); }
  function msgOf(r, id, src) { let m = r.m.find(x => x.id === id); if (!m) { m = { id, src }; r.m.push(m); } return m; }
  const minT = (a, b) => (!a ? b : !b ? a : a < b ? a : b), maxT = (a, b) => (!a ? b : !b ? a : a > b ? a : b);
  function applyEvent(r, id, src, ev, t, subject) {
    const m = msgOf(r, id, src); if (subject && !m.sub) m.sub = String(subject).slice(0, 160);
    const e = String(ev || '').toLowerCase();
    if (/request|sent|deferred/.test(e)) m.at = minT(m.at, t);
    else if (/deliver/.test(e)) { m.d = 1; m.at = minT(m.at, t); }
    else if (/open|proxy/.test(e)) { m.o = 1; m.d = 1; m.ot = maxT(m.ot, t); if (/proxy/.test(e)) m.px = 1; }
    else if (/click/.test(e)) { m.c = 1; m.o = 1; m.d = 1; m.ot = maxT(m.ot, t); }
    else if (/bounce|block|invalid|error/.test(e)) { m.b = 1; m.bt = String(ev); }
    else if (/spam|complaint/.test(e)) { m.sp = 1; m.d = 1; }
    else if (/unsub/.test(e)) { m.un = 1; }
    if (!m.at) m.at = t;
  }
  function finish(email) { // recompute the summary of one address after its messages changed
    const r = B.emails[email]; if (!r) return;
    r.m.sort((a, b) => (a.at < b.at ? 1 : -1)); if (r.m.length > MAX_MSGS) r.m.length = MAX_MSGS;
    const last = r.m[0];
    r.s = last ? msgStatus(last) : 'unsent';
    r.n = r.m.length; r.no = r.m.filter(m => m.o || m.c).length;
    r.ls = last ? last.at : ''; r.sub = last ? last.sub || '' : '';
    r.lo = r.m.reduce((a, m) => maxT(a, m.ot || ''), '');
  }

  // ---------------------------------------------------------------- sync
  const RUN = { running: false, phase: '', done: 0, total: 0, startedAt: '', log: [] };
  const ymd = d => d.toISOString().slice(0, 10);
  async function syncTransactional(want) {
    const c = cfg(), end = new Date(), changed = new Set();
    let from = new Date(Date.now() - (Math.max(1, Math.min(365, +c.lookbackDays || 90)) - 1) * 864e5);
    if (B.txTo && B.txLook === c.lookbackDays) { const f = new Date(B.txTo + 'T00:00:00Z'); f.setUTCDate(f.getUTCDate() - 2); if (f > from) from = f; } // incremental: only the last few days again
    RUN.phase = 'Reading transactional e-mails';
    for (let a = new Date(from); a <= end;) {
      const b = new Date(Math.min(end.getTime(), a.getTime() + 29 * 864e5));
      for (let off = 0, page = 0; page < 400; page++, off += 2500) {
        const j = await get('/smtp/statistics/events?limit=2500&offset=' + off + '&startDate=' + ymd(a) + '&endDate=' + ymd(b) + '&sort=desc');
        const evs = Array.isArray(j.events) ? j.events : [];
        for (const e of evs) {
          const em = String(e.email || '').toLowerCase(); if (!want.has(em)) continue;
          applyEvent(rec(em), 't:' + (e.messageId || (e.subject || '') + '|' + String(e.date || '').slice(0, 16)), 'tx', e.event, String(e.date || ''), e.subject); changed.add(em);
        }
        RUN.done += evs.length; if (evs.length < 2500) break;
      }
      a = new Date(b.getTime() + 864e5);
    }
    B.txTo = ymd(end); B.txLook = c.lookbackDays;
    return changed;
  }
  async function campaignName(id) {
    if (B.campaigns[id] !== undefined) return B.campaigns[id];
    try { const j = await get('/emailCampaigns/' + encodeURIComponent(id)); B.campaigns[id] = String(j.subject || j.name || 'Campaign ' + id).slice(0, 160); }
    catch (e) { B.campaigns[id] = 'Campaign ' + id; }
    return B.campaigns[id];
  }
  async function checkContact(email) {
    const r = rec(email); r.ck = new Date().toISOString();
    let j; try { j = await get('/contacts/' + encodeURIComponent(email) + '/campaignStats'); }
    catch (e) { if (e.code === 404 || e.code === 400) { r.m = r.m.filter(m => m.src !== 'cmp'); return; } throw e; }
    r.m = r.m.filter(m => m.src !== 'cmp'); // campaign messages are re-read in full each time
    const id = x => 'c:' + x.campaignId, list = k => (Array.isArray(j[k]) ? j[k] : []);
    for (const x of list('messagesSent')) applyEvent(r, id(x), 'cmp', 'sent', x.eventTime || '');
    for (const x of list('delivered')) applyEvent(r, id(x), 'cmp', 'delivered', x.eventTime || '');
    for (const x of list('opened')) applyEvent(r, id(x), 'cmp', 'opened', x.eventTime || '');
    for (const x of list('clicked')) applyEvent(r, id(x), 'cmp', 'clicks', ((x.links || [])[0] || {}).eventTime || '');
    for (const x of list('hardBounces').concat(list('softBounces'))) applyEvent(r, id(x), 'cmp', 'bounce', x.eventTime || '');
    for (const x of list('complaints')) applyEvent(r, id(x), 'cmp', 'spam', x.eventTime || '');
    for (const m of r.m) if (m.src === 'cmp' && !m.sub) m.sub = await campaignName(m.id.slice(2));
  }
  async function syncCampaigns(want, changed, onlyThese) {
    const c = cfg(); if (!c.campaigns) return;
    const stale = Date.now() - 6 * 3600e3;
    let todo = onlyThese || [...want.entries()].filter(([e]) => { const r = B.emails[e]; return !r || !r.ck || Date.parse(r.ck) < stale; })
      .sort((a, b) => { const ra = B.emails[a[0]], rb = B.emails[b[0]], ca = ra && ra.ck ? 1 : 0, cb = rb && rb.ck ? 1 : 0; return ca - cb || (a[1] < b[1] ? 1 : -1); }) // never checked first, newest leads first
      .slice(0, Math.max(10, Math.min(5000, +c.campaignBatch || 400))).map(x => x[0]);
    RUN.phase = 'Checking marketing campaigns per contact'; RUN.total = todo.length; RUN.done = 0;
    for (const e of todo) {
      await checkContact(e); changed.add(e); RUN.done++;
      if (!onlyThese) { if (RUN.done % 50 === 0) publish(changed); await sleep(220); }
    }
  }
  function publish(changed) { changed.forEach(finish); B.rev++; persist(); }
  async function runSync(why) {
    if (RUN.running) return false;
    if (!apiKey()) { B.lastError = 'No Brevo API key yet'; return false; }
    Object.assign(RUN, { running: true, phase: 'Starting', done: 0, total: 0, startedAt: new Date().toISOString() });
    try {
      const want = leadEmails(), changed = await syncTransactional(want);
      if (!B.lastSync) B.lastSync = new Date().toISOString(); publish(changed); // show the transactional results straight away
      await syncCampaigns(want, changed);
      for (const e of Object.keys(B.emails)) if (!want.has(e)) delete B.emails[e]; // addresses no longer on any lead
      changed.forEach(finish);
      B.lastSync = new Date().toISOString(); B.lastError = ''; B.checked = want.size;
      B.complete = !cfg().campaigns || [...want.keys()].every(e => B.emails[e] && B.emails[e].ck); // every address has had its campaigns checked
      B.rev++; persist();
      RUN.log.unshift({ at: B.lastSync, why, ok: true, changed: changed.size }); RUN.log.length = Math.min(RUN.log.length, 10);
      return true;
    } catch (e) {
      B.lastError = e.message; B.rev++; persist(); console.error('Brevo sync:', e.message);
      RUN.log.unshift({ at: new Date().toISOString(), why, ok: false, error: e.message }); RUN.log.length = Math.min(RUN.log.length, 10);
      return false;
    } finally { RUN.running = false; RUN.phase = ''; }
  }
  async function refreshOne(emails) { // one lead, on request: its transactional events and its campaign stats
    const want = new Set(emails);
    for (const em of emails) {
      const j = await get('/smtp/statistics/events?limit=2500&email=' + encodeURIComponent(em) + '&days=90&sort=desc');
      for (const e of (Array.isArray(j.events) ? j.events : [])) applyEvent(rec(em), 't:' + (e.messageId || (e.subject || '') + '|' + String(e.date || '').slice(0, 16)), 'tx', e.event, String(e.date || ''), e.subject);
      rec(em);
    }
    if (cfg().campaigns) await syncCampaigns(new Map([...want].map(e => [e, ''])), new Set(), emails);
    if (!B.lastSync) B.lastSync = new Date().toISOString();
    emails.forEach(e => { finish(e); B.emails[e].ck = new Date().toISOString(); });
    B.rev++; persist();
  }

  // background: every N minutes while a key is set and the link is switched on
  let autoT = null;
  function schedule() {
    clearInterval(autoT); const c = cfg(); if (!c.enabled || !apiKey() || !(+c.autoMinutes > 0)) return;
    autoT = setInterval(() => runSync('automatic'), Math.max(5, +c.autoMinutes) * 60e3); autoT.unref();
  }
  function boot() { schedule(); if (cfg().enabled && apiKey()) setTimeout(() => runSync('start-up'), 20000).unref(); }

  // ---------------------------------------------------------------- what the browser gets
  function mapOut() { // compact: address -> [status, messages, opened, last sent, last opened, subject]
    const o = {}; for (const [e, r] of Object.entries(B.emails)) if (r.s) o[e] = [r.s, r.n || 0, r.no || 0, r.ls || '', r.lo || '', r.sub || ''];
    return { rev: B.rev, configured: !!apiKey(), enabled: cfg().enabled, lastSync: B.lastSync, complete: !!B.lastSync && (!cfg().campaigns || !!B.complete), lastError: B.lastError, lookbackDays: cfg().lookbackDays, emails: o };
  }
  function statusOut() {
    const c = cfg(), n = { read: 0, unread: 0, sent: 0, bounced: 0, unsent: 0 };
    Object.values(B.emails).forEach(r => { if (r.s) n[r.s] = (n[r.s] || 0) + 1; });
    return Object.assign({ configured: !!apiKey(), keyHint: keyHint(), source: keySource(), lastSync: B.lastSync, lastError: B.lastError, counts: n, addresses: leadEmails().size, run: { running: RUN.running, phase: RUN.phase, done: RUN.done, total: RUN.total, startedAt: RUN.startedAt }, log: RUN.log }, c);
  }

  async function handle(req, res, url, u) {
    const p = url.pathname, m = req.method, q = url.searchParams;
    const json = async () => { const b = await readBody(req, 1e5); try { return JSON.parse(b.toString() || '{}'); } catch (e) { throw err(400, 'Bad request'); } };
    if (p === '/api/brevo/map' && m === 'GET') return send(req, res, 200, mapOut());
    if (p === '/api/brevo/lead' && m === 'GET') {
      const l = store.leads[q.get('id')]; if (!l) throw err(404, 'Lead not found');
      const ems = emailsOf(l);
      return send(req, res, 200, { emails: ems, lastSync: B.lastSync, configured: !!apiKey(), records: ems.map(e => { const r = B.emails[e]; return { email: e, status: r && r.s ? r.s : B.lastSync && (!cfg().campaigns || B.complete) ? 'unsent' : '', checked: r && r.ck || '', messages: r ? r.m.map(x => ({ src: x.src, sub: x.sub || '', at: x.at || '', openedAt: x.ot || '', status: msgStatus(x), proxy: !!x.px, bounce: x.bt || '', spam: !!x.sp, unsub: !!x.un })) : [] }; }) });
    }
    if (p === '/api/brevo/refresh' && m === 'POST') {
      need(u, u.role !== 'viewer', 'Read-only users cannot refresh');
      if (!apiKey()) throw err(400, 'Brevo is not connected yet. An admin or marketing user can add the API key under Admin, Brevo e-mail.');
      const l = store.leads[(await json()).id]; if (!l) throw err(404, 'Lead not found');
      const ems = emailsOf(l); if (!ems.length) throw err(400, 'This lead has no e-mail address');
      try { await refreshOne(ems); } catch (e) { throw err(502, e.message); }
      return send(req, res, 200, mapOut());
    }
    need(u, isPower(u), 'Only admin and marketing users can set up Brevo');
    if (p === '/api/brevo/status' && m === 'GET') return send(req, res, 200, statusOut());
    if (p === '/api/brevo/settings' && m === 'PUT') {
      const j = await json();
      if (j.clearKey) { delete secrets.key; fs.writeFileSync(SECRETS, JSON.stringify(secrets), { mode: 0o600 }); }
      if (typeof j.key === 'string' && j.key.trim()) {
        const k = j.key.trim(); if (!/^[\w-]{20,300}$/.test(k)) throw err(400, 'That does not look like a Brevo API key (one long line of letters, numbers and dashes, usually starting with xkeysib-)');
        if (/^xsmtpsib-/.test(k)) throw err(400, 'That is an SMTP key. The CRM needs an API key: in Brevo open SMTP & API, then the API keys tab.');
        secrets.key = k; fs.writeFileSync(SECRETS, JSON.stringify(secrets), { mode: 0o600 });
      }
      const s = store.settings.brevo = Object.assign({}, store.settings.brevo || {});
      if (typeof j.enabled === 'boolean') s.enabled = j.enabled;
      if (typeof j.campaigns === 'boolean') s.campaigns = j.campaigns;
      if (j.lookbackDays != null) s.lookbackDays = Math.max(1, Math.min(365, Math.round(+j.lookbackDays) || 90));
      if (j.autoMinutes != null) s.autoMinutes = Math.max(0, Math.min(1440, Math.round(+j.autoMinutes) || 0));
      if (j.campaignBatch != null) s.campaignBatch = Math.max(10, Math.min(5000, Math.round(+j.campaignBatch) || 400));
      save('settings'); schedule();
      return send(req, res, 200, statusOut());
    }
    if (p === '/api/brevo/test' && m === 'POST') {
      if (!apiKey()) throw err(400, 'Add the API key first');
      try { const a = await get('/account'); return send(req, res, 200, { ok: true, company: a.companyName || '', email: a.email || '', plan: (a.plan || []).map(x => x.type).filter(Boolean).join(', ') }); }
      catch (e) { throw err(502, e.message); }
    }
    if (p === '/api/brevo/sync' && m === 'POST') {
      if (!apiKey()) throw err(400, 'Add the API key first');
      const j = await json(); if (j.full) { B.txTo = ''; Object.values(B.emails).forEach(r => { r.ck = ''; }); }
      runSync(j.full ? 'full re-read by ' + u.id : 'started by ' + u.id); // runs in the background; the screen polls the status
      return send(req, res, 200, statusOut());
    }
    throw err(404, 'Not found');
  }

  // The one thing the CRM sends through Brevo: the sign-in codes for "Email me a sign-in code" (transactional e-mail API).
  function sendMail(o) {
    const body = JSON.stringify({ sender: { email: o.from, name: o.fromName || undefined }, to: [{ email: o.to, name: o.toName || undefined }], subject: o.subject, htmlContent: o.html, textContent: o.text, tags: ['crm-sign-in-code'] });
    return new Promise((ok, no) => {
      const u = new URL(BASE + '/smtp/email'), lib = u.protocol === 'http:' ? http : https;
      const req = lib.request(u, { method: 'POST', headers: { 'api-key': apiKey(), accept: 'application/json', 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) }, timeout: 20000 }, res => {
        const ch = []; res.on('data', c => ch.push(c));
        res.on('end', () => { const txt = Buffer.concat(ch).toString(); if (res.statusCode >= 200 && res.statusCode < 300) return ok(); let j = null; try { j = JSON.parse(txt); } catch (e) { /* not JSON */ } no(new Error('Brevo answered ' + res.statusCode + ': ' + ((j && j.message) || txt.slice(0, 200)))); });
      });
      req.on('timeout', () => req.destroy(new Error('Brevo did not answer in time')));
      req.on('error', no); req.end(body);
    });
  }

  return { handle, boot, rev: () => B.rev, emailsOf, canSend: () => !!apiKey(), sendMail, _runSync: runSync, _B: () => B };
};
