#!/usr/bin/env node
/* Marketing Terminal API - READ ONLY.
   A small stand-alone service that runs NEXT TO the Marketing CRM (never inside it). It only reads the CRM data
   folder (the same JSON files the CRM itself loads) and the CRM's own business rules (public/shared.js).
   It never writes a file, never restarts or touches the CRM, and has its own port.

     GET /api/terminal/health          -> {"ok":true}                 (no key)
     GET /api/terminal/<name>          -> summary: KPI cards + one table   (x-api-key)
     GET /api/terminal/<name>/full     -> every record of every allow-listed collection (x-api-key)

   Settings (environment):
     TERMINAL_API_KEY   required for data endpoints (503 while unset). Never hardcoded.
     TERMINAL_ORIGIN    if set, the only browser origin allowed (CORS). Empty = any origin (key still required).
     TERMINAL_PORT      default 3312        TERMINAL_HOST  default 127.0.0.1
     TERMINAL_NAME      default marketing-crm (the <name> in the URL)
     CRM_DATA           the CRM data folder (same value the CRM service uses)
     CRM_SHARED         path of the CRM's public/shared.js (default ../public/shared.js)
*/
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const NAME = process.env.TERMINAL_NAME || 'marketing-crm';
const DATA = () => process.env.CRM_DATA || path.join(__dirname, '..', 'data');
const MAX_LIMIT = 5000, DEF_LIMIT = 500;

// The CRM's own rules (isSale / isLost / isRej / isQuote / isOngoing) - reused, not copied.
let CRM = null;
try { CRM = require(process.env.CRM_SHARED || path.join(__dirname, '..', 'public', 'shared.js')); } catch (e) { CRM = null; }
const f = n => (CRM && CRM[n]) || null;
const isSale = f('isSale') || (l => /won|^sale/i.test(l.Disposition || '') || +l['Revenue Generated'] > 0);
const isLost = f('isLost') || (l => /lost/i.test(l.Disposition || ''));
const isRej = f('isRej') || (l => /reject|junk|unqual/i.test(l.Disposition || ''));
const isQuote = f('isQuote') || (l => !!l['Quotation Sent Date'] || +l['Quotation Value'] > 0 || !!l['Quotation No']);
const isOngoing = f('isOngoing') || (l => isQuote(l) && !isSale(l) && !isLost(l) && !isRej(l) && l['Whether Ongoing'] !== 'No');

// ------------------------------------------------------------------ redaction
const SECRET_KEY = /password|passwd|hash|token|secret|api[_\s-]?key|authorization|credential|private[_\s-]?key|bearer|^salt$/i;
const SECRET_VALUES = [
  /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s/:@]+:[^\s/@]+@[^\s"']+/gi,       // scheme://user:password@host...  (connection strings)
  /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqps?|mssql):\/\/[^\s"']+/gi,
  /\bBearer\s+[A-Za-z0-9._~+\/=-]{8,}/gi,                              // bearer tokens
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g,    // JWTs
  /\b(?:sk-[A-Za-z0-9_-]{16,}|xkeysib-[A-Za-z0-9-]{16,}|xoxb-[A-Za-z0-9-]{10,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/g, // well-known key shapes
];
function clean(v) {
  if (Array.isArray(v)) return v.map(clean);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v)) { if (SECRET_KEY.test(k)) continue; o[k] = clean(v[k]); }
    return o;
  }
  if (typeof v === 'string') { let s = v; for (const rx of SECRET_VALUES) s = s.replace(rx, '[masked]'); return s; }
  return v;
}

// ------------------------------------------------------------------ read-only loaders (fresh read of the CRM's own files)
function readJSON(file, dflt) {
  const p = path.join(DATA(), file);
  let txt; try { txt = fs.readFileSync(p, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return dflt; throw e; }
  return JSON.parse(txt);
}
const vals = o => (o && typeof o === 'object' ? (Array.isArray(o) ? o : Object.values(o)) : []);
const SAFE_USER = ['id', 'name', 'role', 'salesperson', 'active', 'mustChange', 'created'];      // never salt/hash/sessions
const SAFE_SETTINGS = ['fxFallback', 'goals', 'reminders', 'appVersion'];                         // not ai / brevo / erpnext / mail / snooze
const dateOnly = s => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(s || '')); return m ? m[1] : ''; };

// Explicit allow-list. Anything not listed here can never be returned.
const COLLECTIONS = {
  leads:          { date: r => dateOnly(r.Date), load: () => vals(readJSON('leads.json', {})) },
  prospects:      { date: r => dateOnly(r['Captured On']), load: () => vals(readJSON('prospects.json', {})) },
  events:         { date: r => dateOnly(r['Start Date']), load: () => vals(readJSON('events.json', {})) },
  emailLog:       { date: r => dateOnly(r.at), load: () => vals(readJSON('maillog.json', [])) },
  brevoEmails:    { date: null, load: () => { const b = readJSON('brevo.json', {}); return Object.entries(b.emails || {}).map(([address, v]) => Object.assign({ address }, v && typeof v === 'object' ? v : { value: v })); } },
  brevoCampaigns: { date: r => dateOnly(r.sentDate || r.date || r.sent || r.createdAt), load: () => { const b = readJSON('brevo.json', {}); return Object.entries(b.campaigns || {}).map(([id, v]) => Object.assign({ id }, v && typeof v === 'object' ? v : { value: v })); } },
  users:          { date: r => dateOnly(r.created), load: () => vals(readJSON('users.json', {})).map(u => Object.fromEntries(SAFE_USER.filter(k => k in u).map(k => [k, u[k]]))) },
  contacts:       { date: null, load: () => vals((readJSON('masters.json', {}) || {}).contacts) },
  salespersons:   { date: null, load: () => vals((readJSON('masters.json', {}) || {}).salespersons) },
  emailTemplates: { date: null, load: () => { const t = (readJSON('masters.json', {}) || {}).emailTemplates; return t && !Array.isArray(t) ? Object.entries(t).map(([key, v]) => Object.assign({ key }, v && typeof v === 'object' ? v : { value: v })) : vals(t); } },
  masterLists:    { date: null, load: () => Object.entries(((readJSON('masters.json', {}) || {}).lists) || {}).map(([list, values]) => ({ list, values })) },
  prospectLists:  { date: null, load: () => Object.entries(readJSON('pmasters.json', {}) || {}).map(([list, values]) => ({ list, values })) },
  exchangeRates:  { date: r => dateOnly(r.asof), load: () => Object.entries(readJSON('rates.json', {}) || {}).map(([key, v]) => Object.assign({ key }, v && typeof v === 'object' ? v : { value: v })) },
  settings:       { date: null, load: () => { const s = readJSON('settings.json', {}) || {}; return [Object.fromEntries(SAFE_SETTINGS.filter(k => k in s).map(k => [k, s[k]]))]; } },
};

function isoDay(s) { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false; const d = new Date(s + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s; }
class HttpErr extends Error { constructor(status, msg) { super(msg); this.status = status; } }

function page(name, q) {
  const C = COLLECTIONS[name];
  let rows = C.load();
  if (C.date && (q.from || q.to)) rows = rows.filter(r => { const d = C.date(r); return d && (!q.from || d >= q.from) && (!q.to || d <= q.to); });
  if (C.date) rows = rows.slice().sort((a, b) => (C.date(b) < C.date(a) ? -1 : C.date(b) > C.date(a) ? 1 : 0));
  const total = rows.length, start = (q.page - 1) * q.limit;
  return { total, page: q.page, limit: q.limit, rows: rows.slice(start, start + q.limit).map(clean) };
}

function parseQuery(url) {
  const sp = url.searchParams, q = { from: sp.get('from') || '', to: sp.get('to') || '', collection: sp.get('collection') || '' };
  for (const k of ['from', 'to']) if (q[k] && !isoDay(q[k])) throw new HttpErr(400, k + ' must be a real date as YYYY-MM-DD');
  if (q.from && q.to && q.from > q.to) throw new HttpErr(400, 'from must not be after to');
  const num = (key, dflt, max) => { const raw = sp.get(key); if (raw === null || raw === '') return dflt; if (!/^\d+$/.test(raw) || +raw < 1) throw new HttpErr(400, key + ' must be a whole number of 1 or more'); return Math.min(+raw, max); };
  q.page = num('page', 1, 1e9); q.limit = num('limit', DEF_LIMIT, MAX_LIMIT);
  if (q.collection && !Object.prototype.hasOwnProperty.call(COLLECTIONS, q.collection)) throw new HttpErr(404, 'Unknown collection');
  return q;
}

function full(q) {
  const names = q.collection ? [q.collection] : Object.keys(COLLECTIONS), collections = {};
  for (const n of names) collections[n] = page(n, q);
  return { source: NAME, generatedAt: new Date().toISOString(), collections };
}

// ------------------------------------------------------------------ summary (KPI cards + one table)
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const RS = '\u20b9';
const inr = n => { n = Math.round(n || 0); return n >= 1e7 ? RS + (n / 1e7).toFixed(2) + ' Cr' : n >= 1e5 ? RS + (n / 1e5).toFixed(2) + ' L' : RS + n.toLocaleString('en-IN'); };
const pct = n => (isFinite(n) ? Math.round(n * 1000) / 10 + '%' : '-');
const sum = (arr, k) => arr.reduce((s, l) => s + (+l[k] || 0), 0);

function summary() {
  const leads = COLLECTIONS.leads.load(), td = ymd(new Date());
  const d30 = daysAgo(30), d60 = daysAgo(60);
  const inWin = (a, b) => leads.filter(l => { const d = dateOnly(l.Date); return d > a && d <= b; }).length;
  const new30 = inWin(d30, td), prev30 = inWin(d60, d30);
  const open = leads.filter(l => !isSale(l) && !isLost(l) && !isRej(l));
  const ongoing = leads.filter(isOngoing);
  const won = leads.filter(isSale).length, lost = leads.filter(isLost).length, winRate = won + lost ? won / (won + lost) : NaN;
  const pipeline = sum(ongoing, 'Quote Value INR');
  const overdue = open.filter(l => { const d = dateOnly(l['Next Follow-up']); return d && d < td; });
  const mails30 = COLLECTIONS.emailLog.load().filter(m => dateOnly(m.at) > d30).length;
  const diff = new30 - prev30, ok = diff >= 0;
  const status = overdue.length > Math.max(10, open.length * 0.3) ? 'b' : overdue.length ? 'w' : 'g';
  const latest = leads.slice().sort((a, b) => (dateOnly(b.Date) < dateOnly(a.Date) ? -1 : dateOnly(b.Date) > dateOnly(a.Date) ? 1 : 0)).slice(0, 10);
  return clean({
    n: NAME, d: 'Marketing CRM (Tritorc / Ozat): leads, quotations, follow-ups and e-mails', st: status,
    k: [
      ['New leads (30d)', String(new30), (diff >= 0 ? '+' : '') + diff + ' vs previous 30d', ok ? 1 : 0],
      ['Open leads', String(open.length), ongoing.length + ' with an open quotation', 1],
      ['Pipeline value', inr(pipeline), ongoing.length + ' quotations ongoing', 1],
      ['Win rate', pct(winRate), won + ' won / ' + lost + ' lost', isFinite(winRate) && winRate >= 0.2 ? 1 : 0],
      ['E-mails sent (30d)', String(mails30), 'from the CRM log', 1],
      ['Overdue follow-ups', String(overdue.length), 'open leads past their follow-up date', overdue.length ? 0 : 1],
    ],
    t: {
      title: 'Latest leads', c: ['Lead No', 'Date', 'Company', 'Name', 'Country', 'Salesperson', 'Disposition'],
      r: latest.map(l => [l['Lead No'] || '', dateOnly(l.Date), l['Company Name'] || '', l.Name || '', l.Country || '', l.Salesperson || '', l.Disposition || '']),
    },
  });
}

// ------------------------------------------------------------------ http
const HOUR_KEY = () => process.env.TERMINAL_API_KEY || '';
function keyOk(given) {
  const a = crypto.createHash('sha256').update(String(given || '')).digest(), b = crypto.createHash('sha256').update(HOUR_KEY()).digest();
  return crypto.timingSafeEqual(a, b) && !!given;
}
function corsHeaders(req) {
  const o = (process.env.TERMINAL_ORIGIN || '').trim(), h = { 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'x-api-key, content-type', 'Access-Control-Max-Age': '600' };
  if (!o) { h['Access-Control-Allow-Origin'] = '*'; return h; }
  h.Vary = 'Origin';
  if (req.headers.origin === o.replace(/\/$/, '')) h['Access-Control-Allow-Origin'] = req.headers.origin;
  return h;
}
function send(req, res, status, body, extra) {
  const data = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, corsHeaders(req), extra || {}));
  res.end(data);
}

function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://x'), p = url.pathname.replace(/\/+$/, '') || '/';
    if (!p.startsWith('/api/terminal')) return send(req, res, 404, { error: 'Not found' });
    if (req.method === 'OPTIONS') return send(req, res, 204);
    if (req.method !== 'GET') return send(req, res, 405, { error: 'Read-only: only GET and OPTIONS are allowed' }, { Allow: 'GET, OPTIONS' });
    if (p === '/api/terminal/health') return send(req, res, 200, { ok: true });
    const route = p === '/api/terminal/' + NAME ? 'summary' : p === '/api/terminal/' + NAME + '/full' ? 'full' : '';
    if (!route) return send(req, res, 404, { error: 'Not found' });
    if (!HOUR_KEY()) return send(req, res, 503, { error: 'Terminal API is not configured (TERMINAL_API_KEY is not set)' });
    if (!keyOk(req.headers['x-api-key'])) return send(req, res, 401, { error: 'Missing or wrong x-api-key' });
    if (route === 'summary') return send(req, res, 200, summary());
    return send(req, res, 200, full(parseQuery(url)));
  } catch (e) {
    if (e instanceof HttpErr) return send(req, res, e.status, { error: e.message });
    console.error('terminal api error:', e && e.message);
    return send(req, res, 500, { error: 'Could not read the CRM data' });
  }
}

const server = http.createServer(handler);
if (require.main === module) {
  const port = +process.env.TERMINAL_PORT || 3312, host = process.env.TERMINAL_HOST || '127.0.0.1';
  server.listen(port, host, () => console.log('Marketing Terminal API (read-only) on http://' + host + ':' + port + '/api/terminal/' + NAME + '  data: ' + DATA() + (HOUR_KEY() ? '' : '  (TERMINAL_API_KEY not set: data endpoints answer 503)')));
}
module.exports = { server, handler, clean, COLLECTIONS, NAME };
