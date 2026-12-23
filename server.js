#!/usr/bin/env node
/* Marketing CRM server (Tritorc / Ozat). No "npm install" needed - Node 16 or newer.
   Run:  node server.js        then open  http://<this-computer>:3000   */
'use strict';
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const CRM = require('./public/shared.js');

// ------------------------------------------------------------------ settings you may want to change
const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const LEAD_PREFIX = { Tritorc: 'TT', Ozat: 'OZ' };          // Lead No. looks like TT/26-27/0001 (prefix / financial year / running number)
const TRUST_PROXY = !!process.env.TRUST_PROXY;                 // set TRUST_PROXY=1 when Nginx / a load balancer is in front
const SESSION_HOURS = 24;                                    // idle time before people must sign in again (1 day)
const ROOT = __dirname, PUB = path.join(ROOT, 'public');
const VERSION = (() => { try { return require('./package.json').version; } catch (e) { return 'unknown'; } })();
const DATA = process.env.CRM_DATA || path.join(ROOT, 'data'), BAK = path.join(DATA, 'backups');
// Exchange-rate sources, tried in this order. {cur} and {date} are filled in (date is YYYY-MM-DD or "latest").
const FX_SOURCES = process.env.FX_TEST_URL ? [{ kind: 'A', url: process.env.FX_TEST_URL }] : [
  { kind: 'A', url: 'https://{date}.currency-api.pages.dev/v1/currencies/{cur}.json' },
  { kind: 'A', url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@{date}/v1/currencies/{cur}.json' },
  { kind: 'B', url: 'https://api.frankfurter.dev/v1/{date}?base={CUR}&symbols=INR' },
];

// ------------------------------------------------------------------ storage (JSON files, written atomically)
fs.mkdirSync(BAK, { recursive: true });
const FILE = { leads: 'leads.json', users: 'users.json', masters: 'masters.json', settings: 'settings.json', rates: 'rates.json', prospects: 'prospects.json', events: 'events.json', pmasters: 'pmasters.json', media: 'media.json', sessions: 'sessions.json', maillog: 'maillog.json', library: 'library.json' };
function readJSON(name, dflt) {
  const f = path.join(DATA, FILE[name]);
  if (!fs.existsSync(f)) return dflt;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); }
  catch (e) { console.error('\nSTOP: ' + f + ' is damaged (' + e.message + ').\nRestore a copy from ' + BAK + ' instead of starting empty.\n'); process.exit(1); }
}
// upgrade from the first version (data.json next to server.js)
const OLD = path.join(ROOT, 'data.json');
if (!fs.existsSync(path.join(DATA, FILE.leads)) && fs.existsSync(OLD)) { fs.copyFileSync(OLD, path.join(DATA, FILE.leads)); console.log('Carried over leads from the old data.json'); }

const store = { leads: readJSON('leads', {}), users: readJSON('users', {}), masters: readJSON('masters', null), settings: readJSON('settings', {}), rates: readJSON('rates', {}), prospects: readJSON('prospects', {}), events: readJSON('events', {}), pmasters: readJSON('pmasters', {}), media: readJSON('media', {}), maillog: readJSON('maillog', []), library: readJSON('library', null) };
// Sign-ins are remembered across restarts and updates (kept in sessions.json as a hash of each token, never the token itself), so people stay signed in for the whole day.
const sha = t => require('crypto').createHash('sha256').update(String(t || '')).digest('hex');
const SESS = new Map(Object.entries(readJSON('sessions', {})).filter(([, v]) => v && v.exp > Date.now()));
Object.defineProperty(store, 'sessions', { enumerable: false, get: () => Object.fromEntries([...SESS].filter(([, v]) => v.exp > Date.now())) }); // not listed with the data files, so it never goes into a backup or restore
const SEED = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed-masters.json'), 'utf8'));
if (!store.masters) store.masters = { lists: {}, tree: SEED.tree, help: SEED.help };
Object.keys(SEED.lists).forEach(k => { if (!store.masters.lists[k]) store.masters.lists[k] = SEED.lists[k].slice(); });
if (!store.masters.tree) store.masters.tree = SEED.tree;
// Disposition / lost-reason lists added in a later version: merged into the SAVED lists once. Nothing an admin added is removed;
// the Lost Reason list is replaced only while it is still the old built-in list; lead data is never touched.
(function mergeNewLists() {
  const L = store.masters.lists, add = (k, items) => { L[k] = Array.isArray(L[k]) ? L[k] : []; items.forEach(v => { if (!L[k].includes(v)) L[k].push(v); }); };
  add('Disposition', ['Junk', 'Unqualified']);
  const OLD_LOST = ['D - Delivery', 'P - Price', 'NR - No Response', 'WC - Went to Competitor', 'F - Future Scope', 'CB - Client Bid Failure', 'DC - Delay in Contact'];
  if (Array.isArray(L['Lost Reason']) && L['Lost Reason'].length === OLD_LOST.length && OLD_LOST.every(v => L['Lost Reason'].includes(v))) L['Lost Reason'] = SEED.lists['Lost Reason'].slice();
  else add('Lost Reason', SEED.lists['Lost Reason']);
})();
// Salesperson records (Admin > Salesperson records): the starting list is the company contact list; once someone saves the screen, the saved list is used instead.
const SALES_SEED = [
  { g: "INDIA", name: "RIZWAN KHAN", email: "rizwan@tritorc.com", phone: "", regions: "NATIONAL SALES MANAGER - PAN INDIA" },
  { g: "INDIA", name: "SUMIT TAKALE", email: "sumit@tritorc.com", phone: "", regions: "MAHARAASHTRA" },
  { g: "INDIA", name: "SOHEL SHAIKH", email: "sohel@tritorc.com", phone: "", regions: "Pune, MH" },
  { g: "INDIA", name: "PAVAN PATIL", email: "pavan.patil@tritorc.com", phone: "", regions: "KARNATAKA" },
  { g: "INDIA", name: "AKASH BORKAR", email: "akash@tritorc.com", phone: "", regions: "SOUTH EAST" },
  { g: "INDIA", name: "SAIRAJ PATNE", email: "sairaj.patne@tritorc.com", phone: "", regions: "MADHYA PRADESH, DELHI, PUNJAB & HARYANA JHARKHAND" },
  { g: "INDIA", name: "VIBIJITH", email: "", phone: "", regions: "GUJARAT" },
  { g: "INDIA", name: "PRAJWAL WANKHADE", email: "prajwal.wankhade@tritorc.com", phone: "", regions: "HOT TAPPING | INDIA" },
  { g: "APAC", name: "PRATIK MEHTA", email: "pratik@tritorc.com", phone: "", regions: "EXPORTS SALES HEAD" },
  { g: "APAC", name: "BHAVESH PRAJAPATI", email: "bhavesh@tritorc.com", phone: "", regions: "THAILAND, SINGAPORE, VIETNAM, RUSSIA, SOUTH KOREA" },
  { g: "APAC", name: "TEJAS RIKAME", email: "tejas@tritorc.com", phone: "", regions: "PERU, COLAMBIA, CHILE" },
  { g: "APAC", name: "PIYUSH MORE", email: "piyush.m@tritorc.com", phone: "", regions: "NORWAY, DEMARCK, UK, NETHERLAND, POLAND, FRANCE" },
  { g: "APAC", name: "ADITYA SONKUSARE", email: "aditya@tritorc.com", phone: "", regions: "AUSTRALIA, GERMANT, ITALY, GREENCE, ETHENCE, NEWZEALAND, MYANMAR" },
  { g: "APAC", name: "AZIZ ABBAS SAYED", email: "aziz@tritorc.com", phone: "", regions: "MALYSIA, PHILLIPINS, BRUNAI" },
  { g: "APAC", name: "MAKARAND WADKAR", email: "makarand.wadkar@tritorc.com", phone: "", regions: "INDONESIA, TAIWAN, BANGLADESH" },
  { g: "APAC", name: "SAHIL SAWANT", email: "sahil.sawant@tritorc.com", phone: "", regions: "ARGENTINA, BRAZIL, BOLEVIA, PANAMA, DOMINICAN REPUBLIC, GAUTEMALA, HONDURAS, COSTA, RICA" },
  { g: "APAC", name: "VISHAL JAWAT", email: "vishal.jawat@tritorc.com", phone: "", regions: "SPAIN" },
  { g: "APAC", name: "MADHAW TAWARI", email: "madhav.tawari@tritorc.com", phone: "", regions: "TUBETOOLS" },
  { g: "APAC", name: "CHIRAG MHASE", email: "chirag@tritorc.com", phone: "", regions: "ROMANIA" },
  { g: "APAC", name: "SANJAY PARMAR", email: "", phone: "", regions: "" },
  { g: "APAC", name: "ATHARV CHANGAN", email: "", phone: "", regions: "" },
  { g: "UAE", name: "ZAFAR, AHMED & ASGAR ALI", email: "zafar@tritorc.com, ahmed@tritorc.com, asgher@tritorc.com", phone: "", regions: "SHARJAH & ABU DABI" },
  { g: "UAE", name: "OMKAR CHAVAN", email: "omkar.c@tritorc.com", phone: "", regions: "TUBE TOOLS - SHARJAH & ABU DABI" },
  { g: "UAE", name: "SALMAN KADRI", email: "salman@tritorc.com", phone: "", regions: "" },
  { g: "UAE", name: "BARIAN & OLIVER", email: "brian@tritorc.com", phone: "", regions: "HOT TAPPING - SHARJAH, UAE, ABU DABI" },
  { g: "UAE", name: "ISAR AHMED", email: "israr@tritorc.com", phone: "", regions: "HOT TAPPING - SHARJAH, UAE, ABU DABI" },
  { g: "QATAR", name: "SANDESH BARSINGH", email: "sandesh@tritorc.com", phone: "", regions: "HEAD" },
  { g: "QATAR", name: "AMIT SHINDE", email: "amit@tritorc.com", phone: "", regions: "TUBE TOOLS" },
  { g: "QATAR", name: "SAURABH PANDEY", email: "saurabh@tritorc.com", phone: "", regions: "ALL REQUIREMENTS SEE" },
  { g: "KUWAIT", name: "NITESH KUMAR", email: "nitish@tritorc.com", phone: "", regions: "ALL REQUIREMENTS SEE" },
  { g: "KUWAIT", name: "ARVIND BABU", email: "aravind@tritorc.com", phone: "", regions: "ALL REQUIREMENTS SEE" },
  { g: "NIGERIA", name: "NITESH JHA", email: "niteshh@tritorc.com", phone: "", regions: "NIGERIA" },
  { g: "NIGERIA", name: "CHINONSO, CHIRTOPSHER", email: "chinonso@tritorc.com, christopher@tritorc.com", phone: "", regions: "NIGERIA" },
  { g: "NIGERIA", name: "DAYA DHYANAND", email: "dayanand@tritorc.com", phone: "", regions: "SOUTH AFRICA, MOZAMBIQUE, KENYA, ZAMBIA, UGANDA, TANZANIA, BURUNDI, DRC AND NIGERIA" },
  { g: "NIGERIA", name: "ORIAKHI THADD", email: "", phone: "", regions: "NIGERIA" },
  { g: "NIGERIA", name: "SALMAN SAIKH", email: "salman.s@tritorc.com", phone: "", regions: "PIPELINES, HOT TAPPING & TUBETOOLS - NIGERIA" },
  { g: "IRAQ", name: "NABIL", email: "nabil@tritorc.com", phone: "", regions: "" },
  { g: "IRAQ", name: "BILAL", email: "bilal.k@tritorc.com", phone: "", regions: "" },
  { g: "IRAQ", name: "KORAZ", email: "sales.iraq@tritorc.com", phone: "", regions: "ALL REQUIREMENTS SEE" },
  { g: "SAUDI ARBIA", name: "IMRAN JAVED", email: "imran@tritorc.com", phone: "", regions: "SAUDI ARBIA CEO" },
  { g: "SAUDI ARBIA", name: "NAJAM", email: "najam@tritorc.com", phone: "", regions: "ME CEO" },
];
// Email templates offered on a lead's Emails tab. {{tags}} are filled in from the lead (list of tags: public/emails.js). Admin can add more and edit these.
const EMAIL_DEFAULTS = [
  { id: 'customer-ack', name: 'Customer acknowledgement', desc: 'Thanks the customer and introduces the engineer who will contact them.', to: 'customer', subject: 'Thank you for contacting Tritorc',
    body: ['Dear Valued Customer,', '', 'Thanks for getting in touch with Tritorc. We appreciate you reaching out.', '', 'We\u2019ve received your details and looped in one of our engineers who\u2019ll be handling your request. They\u2019ll be reaching out shortly to learn more about what you need and help you move forward.', '', 'Here\u2019s their contact information for easy reference:', '', 'Engineer\u2019s Name: {{salesperson}}', 'Contact Number: {{salesperson_phone}}', 'Email ID: {{salesperson_email}}', '', 'If you\u2019re able to, please share any additional details, drawings, or pictures of your application\u2014this will help us understand your requirement better and respond more accurately.', '', 'To know more: visit https://tritorc.com/ or contact us at +91 8433708957', 'We look forward to your further inquiries.', '', 'Best Regards,', 'Team Tritorc'].join('\n') },
  { id: 'sales-intimation', name: 'Salesperson lead intimation', desc: 'Tells the salesperson about the lead that was handed over to them.', to: 'salesperson', subject: 'New {{lead_source}} lead - {{company}}',
    body: ['Date: {{date}}', 'Time: {{time}}', '', 'Dear {{salesperson}}', '', 'Greetings,', '', 'Please find the {{lead_source}} Lead below - {{source_medium}} Lead', '', 'Name: {{customer_name}}', 'Designation: {{designation}}', 'Department: {{department}}', 'Company Name: {{company}}', 'Contact Number: {{customer_phone}}', 'Email ID: {{customer_email}}', 'Location: {{location}}', 'Country: {{country}}', 'Product/Service expressed interest in: {{product}}', 'Verbatim requirement statement:', '{{requirement}}', '', 'Lead Grade Estimate: {{lead_grade}}', '', 'Kindle acknowledge the receipt of this email and reach out to the customer.', '', 'Regards,', 'Team Marketing'].join('\n') },
];
store.masters.help = Object.assign({}, SEED.help, store.masters.help || {});
store.settings.fxFallback = Object.assign({}, SEED.fxFallback, store.settings.fxFallback || {});
store.settings.goals = store.settings.goals || {};

const dirty = new Set(); let timer = null, rev = 0;
const writeAtomic = (f, s) => { fs.writeFileSync(f + '.tmp', s); try { fs.renameSync(f + '.tmp', f); } catch (e) { fs.copyFileSync(f + '.tmp', f); try { fs.unlinkSync(f + '.tmp'); } catch (e2) { /* leave it */ } } };
function flush() { // if Windows (or an antivirus / sync tool) briefly locks the file, keep the data in memory and try again
  clearTimeout(timer); timer = null;
  for (const k of [...dirty]) { try { writeAtomic(path.join(DATA, FILE[k]), JSON.stringify(store[k])); dirty.delete(k); } catch (e) { console.error('WARNING: could not save ' + FILE[k] + ' (' + e.message + '). Trying again in 3 seconds - do not close this window.'); } }
  if (dirty.size) timer = setTimeout(flush, 3000);
}
function save(k) { dirty.add(k); if (!timer) timer = setTimeout(flush, 800); }
['SIGINT', 'SIGTERM', 'SIGHUP'].forEach(s => process.on(s, () => { dirty.add('sessions'); flush(); process.exit(0); })); // SIGHUP = the console window was closed
process.on('exit', () => { try { dirty.add('sessions'); flush(); } catch (e) { /* nothing more to do */ } });
// an unexpected problem must never take the CRM down for everybody
process.on('uncaughtException', e => { console.error('Unexpected error (the CRM keeps running):', e && e.stack || e); try { flush(); } catch (e2) { /* ignore */ } });
// Library (who sells what and where): first start copies seed-library.json (from the Excel sheets); after that only an admin changes it
if (!store.library) { try { store.library = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed-library.json'), 'utf8')); save('library'); } catch (e) { store.library = { v: 1, pcols: [], scols: [], papps: [], sapps: [], products: [], services: [], erp: { products: [], services: [] }, history: [] }; } }
// One-time upgrade of an existing Library: industries / applications from the Applications Catalogue (seed-library.json, industryImport 1).
// Done only if nobody has linked industries by hand yet; countries, products and every other edit are kept.
try {
  const sd = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed-library.json'), 'utf8')), lib = store.library;
  if (sd.industryImport && lib.industryImport !== sd.industryImport && !(lib.products || []).some(x => x.a && x.a.length)) {
    const pm = new Map(sd.products.map(x => [x.id, x.a])), sm = new Map(sd.services.map(x => [x.id, x.a]));
    lib.papps = sd.papps; lib.sapps = sd.sapps;
    (lib.products || []).forEach(x => { x.a = (pm.get(x.id) || []).slice(); });
    (lib.services || []).forEach(x => { x.a = (sm.get(x.id) || []).slice(); });
    lib.industryImport = sd.industryImport; lib.updated = new Date().toISOString(); lib.updatedBy = 'System';
    lib.history = (lib.history || []).concat([{ at: lib.updated, by: 'System', note: 'Industries and applications loaded from the Applications Catalogue' }]).slice(-500);
    save('library'); console.log('Library: industries and applications loaded from the catalogue');
  }
} catch (e) { console.error('Library industry upgrade skipped:', e.message); }
process.on('unhandledRejection', e => console.error('Unexpected error (the CRM keeps running):', e && e.stack || e));

// one dated backup per day, keep the newest 30
function backupNow(tag, only) { // only = 'pros' copies just the event-prospect files
  try {
    flush();
    for (const nm of ['prospects', 'events', 'media', 'library']) { // the pre-CRM data gets the same daily copy (newest 30 of each)
      const src = path.join(DATA, FILE[nm]); if (!fs.existsSync(src)) continue;
      const dst = path.join(BAK, nm + '-' + (tag || new Date().toISOString().slice(0, 10)) + '.json'); if (!tag && fs.existsSync(dst)) continue;
      fs.copyFileSync(src, dst);
      fs.readdirSync(BAK).filter(x => x.startsWith(nm + '-')).map(x => ({ x, t: fs.statSync(path.join(BAK, x)).mtimeMs })).sort((a, b) => b.t - a.t).slice(30).forEach(o => fs.unlinkSync(path.join(BAK, o.x)));
    }
    if (only === 'pros') return;
    const f = path.join(DATA, FILE.leads); if (!fs.existsSync(f)) return;
    const dest = path.join(BAK, 'leads-' + (tag || new Date().toISOString().slice(0, 10)) + '.json');
    if (!tag && fs.existsSync(dest)) return; // today's copy already exists - keep the earliest one
    fs.copyFileSync(f, dest);
    const all = fs.readdirSync(BAK).filter(x => x.startsWith('leads-')).map(x => ({ x, t: fs.statSync(path.join(BAK, x)).mtimeMs })).sort((a, b) => b.t - a.t);
    all.slice(30).forEach(o => fs.unlinkSync(path.join(BAK, o.x)));
  } catch (e) { console.error('Backup failed:', e.message); }
}
// When the program version changes (an update was installed), copy ALL data files aside BEFORE anything is touched.
function snapshotBeforeUpgrade() {
  const prev = store.settings.appVersion || '';
  if (prev !== VERSION && fs.existsSync(path.join(DATA, FILE.leads))) {
    try {
      const dir = path.join(BAK, 'pre-upgrade-' + (prev || 'older') + '-to-' + VERSION + '-' + new Date().toISOString().replace(/[:.]/g, '-'));
      fs.mkdirSync(dir, { recursive: true });
      Object.values(FILE).forEach(f => { const src = path.join(DATA, f); if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, f)); });
      console.log('Update detected (' + (prev || 'older version') + ' -> ' + VERSION + '). A full copy of your data was saved in:\n  ' + dir);
      const all = fs.readdirSync(BAK).filter(x => x.startsWith('pre-upgrade-')).sort();
      all.slice(0, Math.max(0, all.length - 10)).forEach(x => fs.rmSync(path.join(BAK, x), { recursive: true, force: true }));
    } catch (e) { console.error('Could not save the pre-update copy:', e.message); }
  }
  if (prev !== VERSION) { store.settings.appVersion = VERSION; save('settings'); }
}

// ------------------------------------------------------------------ masters (dropdown lists)
const LISTS = () => store.masters.lists;
function normLists() { // lists as used for tidying values (Rejected Reason = junk + unqualified)
  const L = Object.assign({}, LISTS());
  L['Rejected Reason'] = [...(L['Junk Reason'] || []), ...(L['Unqualified Reason'] || [])];
  L['India State'] = CRM.STATES;
  return L;
}
// phone / e-mail for each salesperson: what was typed on leads, overridden by the Salesperson records (Admin) where the name matches
function contactsOut() {
  const c = Object.assign({}, store.masters.contacts || {});
  for (const r of store.masters.salespersons || SALES_SEED) { const k = String(r.name || '').trim().toLowerCase(); if (k && (r.email || r.phone)) c[k] = { phone: r.phone || '', email: r.email || '' }; }
  return c;
}
function mastersOut() {
  const L = normLists(), t = store.masters.tree;
  L['Main Category'] = CRM.allMains(t);
  L['Product Category'] = [...new Set([...t.products.map(r => r[1]), ...t.services.map(r => r[1])])];
  L['Product Name'] = [...new Set(t.products.map(r => r[2]))];
  return { lists: L, tree: t, help: store.masters.help, contacts: contactsOut(), salespersons: store.masters.salespersons || SALES_SEED, emailTemplates: store.masters.emailTemplates || EMAIL_DEFAULTS, emailDefaults: EMAIL_DEFAULTS, regions: CRM.REGIONS, prefixes: LEAD_PREFIX };
}
function rememberOpenValues(l) { // typing a new salesperson / country / source adds it to the list
  CRM.FIELDS.forEach(f => {
    if (!f.open || !l[f.k]) return;
    const list = LISTS()[f.list]; if (!list) return;
    if (!list.some(x => CRM.nzs(x) === CRM.nzs(l[f.k]))) { list.push(String(l[f.k]).trim()); save('masters'); }
  });
  // remember the salesperson's phone / e-mail so their next leads are filled in automatically
  const sp = String(l.Salesperson || '').trim().toLowerCase(), ph = String(l['Salesperson Phone'] || '').trim(), em = String(l['Salesperson Email'] || '').trim();
  if (sp && (ph || em)) {
    const c = store.masters.contacts = store.masters.contacts || {};
    if (!c[sp] || c[sp].phone !== ph || c[sp].email !== em) { c[sp] = { phone: ph, email: em }; save('masters'); }
  }
}

// ------------------------------------------------------------------ users and sessions
const ROLES = { admin: 'Admin - everything, including logins and passwords', marketing: 'Marketing - the working team: fills in and edits everything, imports, edits lists, deletes; only cannot manage logins and passwords', sales: 'Sales - updates follow-up after handover', events: 'Events - captures and follows up event and webinar prospects, converts them to RFQs', viewer: 'Viewer - read only' };
const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 32).toString('hex');
function mkUser(id, o) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { id, name: o.name || id, role: o.role, salt, hash: hashPw(o.password, salt), salesperson: o.salesperson || '', email: normEmail(o.email), active: true, mustChange: o.mustChange !== false, created: new Date().toISOString() };
}
// E-mail address used for "Email me a sign-in code". Empty = that user can only sign in with the password.
const EMAIL_OK = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i;
function normEmail(e) { e = String(e || '').trim().toLowerCase(); if (e && !EMAIL_OK.test(e)) throw err(400, 'That e-mail address does not look right: ' + e); return e; }
function emailTaken(e, exceptId) { return !!e && Object.values(store.users).some(x => x.id !== exceptId && (x.email || '') === e); }
const pwOk = (u, pw) => { const a = Buffer.from(hashPw(pw, u.salt), 'hex'), b = Buffer.from(u.hash, 'hex'); return a.length === b.length && crypto.timingSafeEqual(a, b); };
if (!Object.keys(store.users).length) {
  store.users.admin = mkUser('admin', { name: 'Administrator', role: 'admin', password: 'admin123' }); save('users');
  console.log('\nFirst start: sign in as  admin / admin123  - you will be asked to choose a new password straight away.\n');
}
const userOut = (u, s) => ({ id: u.id, name: u.name, role: u.role, salesperson: u.salesperson || '', email: u.email || '', active: u.active, mustChange: !!u.mustChange && !(s && s.via === 'code') }); // signed in with an e-mailed code: no temporary password to replace
const FAILS = new Map();
// Behind a proxy the real address is the LAST entry (the proxy adds it); earlier entries can be forged by the sender.
const clientIp = req => (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress;
setInterval(() => { const n = Date.now(); for (const [k, v] of SESS) if (v.exp < n) SESS.delete(k); save('sessions'); }, 300000).unref(); // also keeps the saved sign-ins fresh
function auth(req) {
  const s = SESS.get(sha(req.headers['x-token'])); if (!s || s.exp < Date.now()) return null;
  const u = store.users[s.id]; if (!u || !u.active) return null;
  s.exp = Date.now() + SESSION_HOURS * 3600e3; req.sess = s; return u;
}
function newSession(id, via) { const t = crypto.randomBytes(24).toString('hex'); SESS.set(sha(t), { id, via, exp: Date.now() + SESSION_HOURS * 3600e3 }); save('sessions'); return t; }

// ------------------------------------------------------------------ sign-in with a code e-mailed to the user's address (Admin > Users > Email)
// A 6-digit code, valid once for 10 minutes, kept only as a hash in memory. The answer to "send me a code" is the same whether or
// not the address belongs to someone, so the screen cannot be used to find out who has an account.
const CODE_MIN = 10, CODE_TRIES = 5, CODES = new Map(), CODE_RATE = new Map();
const OTP_DEV_LOG = !!process.env.OTP_DEV_LOG;               // local testing only: print the code in this window when no Brevo key is set
const MAIL_FROM = process.env.MAIL_FROM || 'contact@tritorc.net', MAIL_FROM_NAME = process.env.MAIL_FROM_NAME || 'TRITORC';
setInterval(() => { const n = Date.now(); for (const [k, v] of CODES) if (v.exp < n) CODES.delete(k); for (const [k, v] of CODE_RATE) if (v.reset < n) CODE_RATE.delete(k); }, 60000).unref();
function codeRate(key, max, minutes) { const n = Date.now(); let r = CODE_RATE.get(key); if (!r || r.reset < n) CODE_RATE.set(key, r = { n: 0, reset: n + minutes * 60e3 }); return ++r.n <= max; }
function codeMail(name, code) {
  const e = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return {
    subject: code + ' is your Marketing CRM sign-in code',
    text: 'Hi ' + name + ',\n\nYour sign-in code for the Marketing CRM (Lead Desk) is: ' + code + '\n\nIt works once, for ' + CODE_MIN + ' minutes. If you did not ask for it, you can ignore this email: nobody can sign in without the code.\n',
    html: '<div style="font-family:Arial,sans-serif;background:#f4f5f8;padding:28px"><div style="max-width:440px;margin:auto;background:#fff;border:1px solid #e3e6ec;border-radius:14px;padding:28px">' +
      '<div style="font-size:22px;font-weight:800;color:#d92d20;letter-spacing:.5px">TRITORC</div>' +
      '<p style="color:#222;font-size:15px">Hi ' + e(name) + ',</p><p style="color:#222;font-size:15px">Your sign-in code for the Marketing CRM (Lead Desk) is:</p>' +
      '<div style="font:700 30px/1 monospace;letter-spacing:10px;text-align:center;background:#f1f3f7;border:1px solid #d5dae3;border-radius:10px;padding:18px 0;color:#111">' + code + '</div>' +
      '<p style="color:#667085;font-size:13px">It works once, for ' + CODE_MIN + ' minutes. If you did not ask for it, you can ignore this email: nobody can sign in without the code.</p></div></div>'
  };
}
const err = (status, message) => Object.assign(new Error(message), { status });
const need = (u, ok, msg) => { if (!ok) throw err(403, msg || 'You do not have permission for this'); };

// ------------------------------------------------------------------ exchange rates
function httpGet(url, ms = 7000, hops = 3) {
  return new Promise((ok, no) => {
    const mod = url.startsWith('https') ? https : http;
    const rq = mod.get(url, { headers: { 'User-Agent': 'marketing-crm', Accept: 'application/json' }, timeout: ms }, rs => {
      if ([301, 302, 307, 308].includes(rs.statusCode) && rs.headers.location && hops > 0) { rs.resume(); return ok(httpGet(new URL(rs.headers.location, url).href, ms, hops - 1)); }
      if (rs.statusCode !== 200) { rs.resume(); return no(new Error('HTTP ' + rs.statusCode)); }
      const ch = []; rs.on('data', c => ch.push(c)); rs.on('end', () => { try { ok(JSON.parse(Buffer.concat(ch).toString())); } catch (e) { no(e); } });
    });
    rq.on('timeout', () => rq.destroy(new Error('timeout'))); rq.on('error', no);
  });
}
async function fromSources(cur, date) { // 1 unit of cur in INR from the web, or throws
  let last;
  for (const s of FX_SOURCES) {
    const u = s.url.replace('{date}', date).replace('{cur}', cur.toLowerCase()).replace('{CUR}', cur.toUpperCase());
    try {
      const j = await httpGet(u);
      const r = s.kind === 'A' ? j[cur.toLowerCase()] && j[cur.toLowerCase()].inr : j.rates && j.rates.INR;
      if (r > 0) return { rate: +r, asof: j.date || date };
      last = new Error('no INR rate in reply');
    } catch (e) { last = e; }
  }
  throw last || new Error('no source');
}
async function getRate(cur, date) {
  cur = String(cur || '').trim().toUpperCase();
  if (!cur) return { rate: null, src: 'none' };
  if (cur === 'INR') return { cur, rate: 1, src: 'same', asof: date || '' };
  const today = new Date().toISOString().slice(0, 10), hist = CRM.isYmd(date) && date < today;
  const dkey = hist ? date : 'latest', ck = cur + '|' + dkey;
  const c = store.rates[ck];
  if (c && (hist || Date.now() - c.t < 6 * 3600e3)) return { cur, rate: c.rate, src: 'cache', asof: c.asof || dkey };
  const attempts = [() => fromSources(cur, dkey)];
  if (CRM.PEGS[cur]) attempts.push(async () => { const u = await fromSources('USD', dkey); return { rate: u.rate / CRM.PEGS[cur], asof: u.asof }; });
  for (const a of attempts) {
    try { const r = await a(); store.rates[ck] = { rate: r.rate, asof: r.asof, t: Date.now() }; save('rates'); return { cur, rate: r.rate, src: 'live', asof: r.asof }; } catch (e) { /* try next */ }
  }
  if (c) return { cur, rate: c.rate, src: 'cache (old)', asof: c.asof };
  const fb = store.settings.fxFallback[cur];
  if (fb > 0) return { cur, rate: +fb, src: 'fallback', asof: '' };
  return { cur, rate: null, src: 'none' };
}
async function applyFx(l, prev, warn) {
  for (const p of CRM.FX) {
    const v = l[p.value], c = String(l[p.cur] || '').trim().toUpperCase();
    if (v === '' || v == null || !c) { l[p.rate] = ''; l[p.inr] = ''; continue; }
    if (c === 'INR') { l[p.rate] = 1; l[p.inr] = CRM.inrOf(v, 1); continue; }
    const changed = !prev || prev[p.value] !== v || String(prev[p.cur] || '').toUpperCase() !== c || (prev[p.date] || '') !== (l[p.date] || '');
    let rate = CRM.num(l[p.rate]);
    const manual = rate !== '' && (!prev || rate !== CRM.num(prev[p.rate]));
    if (!manual && (rate === '' || changed)) {
      const r = await getRate(c, l[p.date]);
      if (r.rate) { rate = r.rate; if (r.src === 'fallback' && warn) warn.push(p.p + ': live rate not available, used the fallback rate for ' + c); }
      else { rate = ''; if (warn) warn.push(p.p + ': no exchange rate for ' + c + ' - enter the rate by hand'); }
    }
    l[p.rate] = rate === '' ? '' : Math.round(rate * 1e6) / 1e6;
    l[p.inr] = CRM.inrOf(v, rate);
  }
}

// ------------------------------------------------------------------ leads
const seq = {};
function rebuildSeq() { for (const l of Object.values(store.leads)) { const m = /^(.+\/\d\d-\d\d\/)(\d+)$/.exec(l['Lead No'] || ''); if (m) seq[m[1]] = Math.max(seq[m[1]] || 0, +m[2]); } }
function nextLeadNo(entity, date) {
  const key = (LEAD_PREFIX[entity] || 'LD') + '/' + CRM.fyShort(CRM.fyOf(date)) + '/';
  seq[key] = (seq[key] || 0) + 1; return key + String(seq[key]).padStart(4, '0');
}
const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
const deleted = []; // {id, rev}

function tidy(l, stats) { // clean values, state guess, calculated fields
  CRM.normalizeLead(l, normLists(), stats);
  if (!l['India State'] && /^india$/i.test(String(l.Country || '').trim())) l['India State'] = CRM.guessState(l.Location, l.Country);
  CRM.derive(l);
  return l;
}
function coerce(f, v) {
  switch (f.t) {
    case 'n': return CRM.num(v);
    case 'b': return v === true || /^(true|yes|1|y)$/i.test(String(v));
    case 'd': return CRM.ymd(v);
    case 'm': return CRM.joinMulti(CRM.splitMulti(v));
    default: return v == null ? '' : String(v).trim();
  }
}
const isPower = u => u.role === 'admin' || u.role === 'marketing'; // marketing = everything admin can do, except managing logins and passwords
function editable(u, l) { // which fields this person may change on this lead
  if (isPower(u)) return new Set([...CRM.GROUP.A, ...CRM.GROUP.B, ...CRM.GROUP.C, 'entity']);
  if (u.role === 'sales') {
    if (u.salesperson && l && CRM.nzs(l.Salesperson) !== CRM.nzs(u.salesperson)) throw err(403, 'This lead is assigned to ' + (l.Salesperson || 'nobody yet') + ' - you can only update your own leads.');
    return new Set([...CRM.GROUP.B, ...CRM.GROUP.C]);
  }
  throw err(403, 'Read-only user');
}
async function saveLead(u, inc, isNew) {
  const prev = isNew ? null : store.leads[inc.id];
  if (!isNew && !prev) throw err(404, 'Lead not found');
  if (isNew) need(u, u.role === 'admin' || u.role === 'marketing', 'Only marketing and admin users can add leads');
  const ok = editable(u, prev), l = prev ? JSON.parse(JSON.stringify(prev)) : { id: newId(), entity: 'Tritorc' };
  if (!prev) CRM.FIELDS.forEach(f => { l[f.k] = f.t === 'b' ? false : ''; });
  const ignored = [];
  Object.keys(inc).forEach(k => {
    if (k === 'id' || k.startsWith('_')) return;
    const f = CRM.FMAP[k];
    if (k === 'entity') { if (ok.has(k) && CRM.ENTITIES.includes(inc.entity)) l.entity = inc.entity; else if (!ok.has(k)) ignored.push(k); return; }
    if (!f || f.t === 'a') return;
    if (!ok.has(k)) { if (String(inc[k] ?? '') !== String(prev ? prev[k] ?? '' : '')) ignored.push(k); return; }
    l[k] = coerce(f, inc[k]);
  });
  if (isNew && !l.Disposition) l.Disposition = 'Feedback Pending';
  tidy(l);
  if (!l.Date) throw err(400, 'Date is required (use the date picker)');
  if (!l['Company Name']) throw err(400, 'Company Name is required');
  const warn = []; await applyFx(l, prev, warn);
  if (isNew || !l['Lead No']) l['Lead No'] = nextLeadNo(l.entity, l.Date);
  l._by = u.id; l._at = new Date().toISOString(); l._rev = ++rev;
  store.leads[l.id] = l; save('leads'); rememberOpenValues(l);
  return { lead: l, warn, ignored };
}

// ------------------------------------------------------------------ Excel import (runs here, so no internet / CDN needed)
const HDR = {
  date: 'Date', name: 'Name', designation: 'Designation', department: 'Department', contactno: 'Contact No', verificationforphonenumber: 'Phone Verified', email: 'Email', verificationforemail: 'Email Verified',
  industrytype: 'Industry Type', customertype: 'Customer Type', companytype: 'Customer Type', url: 'URL', linkedinurl: 'LinkedIn URL', googleadkeywords: 'Google Ad Keywords', googleadskeywords: 'Google Ad Keywords', keyword: 'Google Ad Keywords',
  adcampaignid: 'Ad Campaign ID', companyname: 'Company Name', company: 'Company Name', abcleadqualification: 'ABC Lead Qualification', customerlifetimevalue: 'Customer Lifetime Value',
  whethergovernmentnongovernmenthybrid: 'Govt / Non-Govt / Hybrid', location: 'Location', country: 'Country', requirement: 'Requirement', maincategory: 'Main Category', productcategory: 'Product Category', productname: 'Product Name',
  productservice: 'Product/Service', createdby: 'Created By', source: 'Source', leadtype: 'Lead Type', sourcemedium: 'Source Medium', salesperson: 'Salesperson', teammanager: 'Team Manager', team: 'Team',
  salespersonphone: 'Salesperson Phone', salespersonemail: 'Salesperson Email', erpcrmrefno: 'ERP/CRM Ref No', customerrefno: 'Customer Ref No', statusstatement: 'Status/Statement', status: 'Status/Statement', statusremark: 'Status/Statement', statusremark2: 'Status/Statement', statusremark3: 'Status/Statement',
  statusremark4: 'Status/Statement', stausremark5: 'Status/Statement', disposition: 'Disposition', rejectedreason: 'Rejected Reason', whetherongoing: 'Whether Ongoing', whetherexistingcustomer: 'Existing Customer',
  quotationno: 'Quotation No', quotationvalue: 'Quotation Value', currency1: 'Currency 1', conversiontoinrquotes: 'Quote Value INR', quotationsentdate: 'Quotation Sent Date', quotationsentdate1: 'Quotation Sent Date', conversiondate1: 'Quotation Sent Date',
  conversiondate: 'Conversion Date', conversiondate2: 'Conversion Date', pono: 'PO No', dealno: 'Deal No', dealnumber: 'Deal No', salesorderno: 'Sales Order No', salesordernumber: 'Sales Order No', sono: 'Sales Order No', bookingdate: 'Booking Date', billingdate: 'Booking Date', revenuegenerated: 'Revenue Generated', revenuegenerated1: 'Revenue Generated', revenuegenerated2: 'Revenue Generated',
  currency2: 'Currency 2', conversiontoinrfororders: 'Revenue INR', deliverydate: 'Delivery Date', lostdisposition: 'Lost Disposition After Quotation', lostdispositionafterquotation: 'Lost Disposition After Quotation', lostreason: 'Lost Disposition After Quotation',
};
const IGNORED_HDR = /^(month|202\d?|yta|timetosent.*|conversiontime|deliverytime|quotationsentinwhichmonth|bookingdoneinwhichmonth|saleconflict|meet|call)$/;
const nz = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
const IMPORTS = new Map();
function cellStr(v) { if (v == null) return ''; if (typeof v === 'number' && Number.isInteger(v)) return String(v); if (typeof v === 'number') return String(v); return String(v).replace(/[\u202a-\u202e]/g, '').trim(); }

function parseWorkbook(buf) {
  const XLSX = require('./public/vendor/xlsx.full.min.js');
  const wb = XLSX.read(buf, { type: 'buffer', cellDates: true });
  const sheets = [];
  for (const sn of wb.SheetNames) {
    if (/mass|case stud|blank format|linkedin message|^erp$|^sheet\d+$/i.test(sn.trim())) continue;
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
    const hi = rows.slice(0, 12).findIndex(r => { const h = r.map(nz); return h.includes('date') && h.includes('name'); });
    if (hi < 0) continue;
    const headers = rows[hi], cols = [], unmapped = [], seenVerif = [], extraCols = [], usedExtra = new Set();
    headers.forEach((h, i) => {
      const k = nz(h); if (!k) return;
      let t = HDR[k];
      if (k === 'verification') { t = seenVerif.length === 0 ? 'Phone Verified' : 'Email Verified'; seenVerif.push(i); }
      if (t) cols.push([i, t]);
      else if (!IGNORED_HDR.test(k) && !String(h).startsWith('=')) {
        // a column the CRM has no fixed field for: keep it as an extra column (shown in the lead table, blank for leads without it)
        let name = String(h).replace(/[<>"'&`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60); if (!name) return;
        let n = name, c = 2; while (usedExtra.has(n.toLowerCase())) n = name + ' (' + (c++) + ')';
        usedExtra.add(n.toLowerCase()); extraCols.push([i, n]); unmapped.push(n);
      }
    });
    const hasCur = cols.some(c => c[1] === 'Currency 1');
    const entity = /ozat/i.test(sn) ? 'Ozat' : 'Tritorc';
    const leads = [], skipped = [];
    for (let r = hi + 1; r < rows.length; r++) {
      const row = rows[r]; if (!row.some(c => c !== '' && c != null)) continue;
      const l = { entity };
      for (const [i, t] of cols) {
        let v = row[i]; if (v === '' || v == null) continue;
        if (typeof v === 'string' && /^#(N\/A|REF|VALUE|NAME|DIV)/i.test(v)) continue;
        const f = CRM.FMAP[t];
        if (t === 'Quote Value INR' || t === 'Revenue INR') { const n = CRM.num(v); if (n !== '') l[t] = n; continue; }
        if (f.t === 'd') v = CRM.ymd(v); else if (f.t === 'n') v = CRM.num(v); else if (f.t === 'b') v = v === true || /^(true|yes)$/i.test(String(v)); else v = cellStr(v);
        if (v === '' || v === false && f.t !== 'b') continue;
        if (l[t] != null && l[t] !== '') { if (t === 'Status/Statement') l[t] += ' | ' + v; continue; }
        l[t] = v;
      }
      for (const [i, n] of extraCols) {
        let v = row[i]; if (v === '' || v == null) continue;
        if (typeof v === 'string' && /^#(N\/A|REF|VALUE|NAME|DIV)/i.test(v)) continue;
        v = v instanceof Date ? (CRM.ymd(v) || '') : cellStr(v); if (v === '') continue;
        (l.extra || (l.extra = {}))[n] = v.slice(0, 2000);
      }
      if (!l.Date) { if (l.Name || l['Company Name']) skipped.push({ row: r + 1, why: 'unreadable date', who: l['Company Name'] || l.Name }); continue; }
      if (!l.Name && !l['Company Name']) continue;
      if (!hasCur) { if (l['Quotation Value'] !== undefined) l['Currency 1'] = 'INR'; if (l['Revenue Generated'] !== undefined) l['Currency 2'] = 'INR'; } // older sheets are all in rupees
      if (/^[\d.]+$/.test(l['Contact No'] || '') && String(l['Contact No']).includes('.')) l['Contact No'] = String(l['Contact No']).replace(/\.0+$/, '');
      leads.push({ row: r + 1, l });
    }
    sheets.push({ name: sn, entity, rows: leads.length + skipped.length, leads, skipped, unmapped, hasCur });
  }
  return sheets;
}
function dupKeys(l) { // a row counts as a duplicate only when it is identical on all of these (one CRM lead can have several contacts)
  const ref = String(l['ERP/CRM Ref No'] || '').trim().toLowerCase();
  return [['k', l.entity, l.Date, CRM.nzs(l.Name), CRM.nzs(l['Company Name']), CRM.nzs(l.Email), CRM.nzs(l.Requirement).slice(0, 60), ref].join('|')];
}
function previewImport(buf) {
  const sheets = parseWorkbook(buf);
  const existing = new Map(); Object.values(store.leads).forEach(l => dupKeys(l).forEach(k => existing.set(k, l.id)));
  const out = [], stats = {};
  for (const s of sheets) {
    const seen = new Set(); let dup = 0, within = 0;
    s.leads.forEach(o => {
      tidy(o.l, stats);
      const ks = dupKeys(o.l);
      o.dupOf = ks.map(k => existing.get(k)).find(Boolean) || null;
      if (!o.dupOf && ks.some(k => seen.has(k))) { o.within = true; within++; }
      ks.forEach(k => seen.add(k)); if (o.dupOf) dup++;
    });
    out.push({ name: s.name, entity: s.entity, rows: s.rows, valid: s.leads.length, newRows: s.leads.length - dup - within, dup, within, skipped: s.skipped.slice(0, 12), skippedCount: s.skipped.length, unmapped: [...new Set(s.unmapped)].slice(0, 20), amountsInINR: !s.hasCur });
  }
  const id = crypto.randomBytes(8).toString('hex');
  IMPORTS.set(id, { sheets, at: Date.now() });
  for (const [k, v] of IMPORTS) if (Date.now() - v.at > 30 * 60e3) IMPORTS.delete(k);
  const topStats = Object.entries(stats).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => ({ change: k, rows: n }));
  return { importId: id, sheets: out, tidied: topStats, tidiedTotal: Object.values(stats).reduce((a, b) => a + b, 0) };
}
function commitImport(u, body) {
  const imp = IMPORTS.get(body.importId); if (!imp) throw err(400, 'The upload expired - choose the file again');
  const chosen = new Map((body.sheets || []).map(s => [s.name, s]));
  backupNow('before-import-' + new Date().toISOString().replace(/[:.]/g, '-'));
  const res = { added: 0, updated: 0, skipped: 0 }, fresh = [];
  const existing = new Map(); Object.values(store.leads).forEach(l => dupKeys(l).forEach(k => existing.set(k, l.id)));
  for (const s of imp.sheets) {
    const c = chosen.get(s.name); if (!c || !c.include) continue;
    for (const o of s.leads) {
      const l = o.l; if (CRM.ENTITIES.includes(c.entity)) l.entity = c.entity;
      const ks = dupKeys(l), dupId = ks.map(k => existing.get(k)).find(Boolean);
      if (dupId) {
        if (body.mode === 'update') { const old = store.leads[dupId]; const keep = { id: old.id, 'Lead No': old['Lead No'] }; Object.keys(old).forEach(k => delete old[k]); Object.assign(old, l, keep, { _by: u.id, _at: new Date().toISOString(), _rev: ++rev }); res.updated++; }
        else res.skipped++;
        continue;
      }
      l.id = newId(); l._by = u.id + ' (import)'; l._at = new Date().toISOString(); l._rev = ++rev;
      // keep the stored INR figures from the sheet and work out the rate they imply
      CRM.FX.forEach(p => { const v = l[p.value], inr = l[p.inr], cur = l[p.cur]; if (v && cur && cur !== 'INR' && inr) l[p.rate] = Math.round(inr / v * 1e6) / 1e6; else if (v && cur === 'INR') { l[p.rate] = 1; l[p.inr] = CRM.inrOf(v, 1); } });
      store.leads[l.id] = l; ks.forEach(k => existing.set(k, l.id)); fresh.push(l); res.added++;
    }
  }
  fresh.sort((a, b) => (a.Date < b.Date ? -1 : a.Date > b.Date ? 1 : 0)).forEach(l => { l['Lead No'] = nextLeadNo(l.entity, l.Date); });
  IMPORTS.delete(body.importId); save('leads'); flush();
  return res;
}

// ------------------------------------------------------------------ Meta (Facebook / Instagram) lead ads
const META = require('./meta-api.js');
const META_SOURCE = 'Meta Ads Form fill up', META_STATE = { last: '', added: 0, skipped: 0, error: '' };
const metaConfigured = () => !!process.env.META_PAGE_TOKEN;
const META_CC = [['971', 'United Arab Emirates'], ['966', 'Saudi Arabia'], ['964', 'Iraq'], ['234', 'Nigeria'], ['244', 'Angola'], ['91', 'India'], ['44', 'United Kingdom'], ['55', 'Brazil'], ['20', 'Egypt'], ['380', 'Ukraine']]; // phone prefix -> the CRM's country name
function metaCountryName(v) { const x = String(v || '').trim(); if (/^[A-Za-z]{2}$/.test(x)) { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(x.toUpperCase()) || ''; } catch (e) { return ''; } } return x; }
function metaCountry(phone) { const d = String(phone || '').replace(/[^\d+]/g, ''); if (!d.startsWith('+')) return ''; const n = d.slice(1); const hit = META_CC.find(([c]) => n.startsWith(c)); return hit ? hit[1] : ''; }
function metaLead(r, entity) {
  const f = new Map(); (r.fields || []).forEach(([k, v]) => { const n = nz(k); if (n && String(v || '').trim() && !f.has(n)) f.set(n, [k, String(v).trim()]); });
  const used = new Set(), g = (...ks) => { for (const k of ks) { const x = f.get(k); if (x) { used.add(k); return x[1]; } } return ''; };
  const first = g('firstname'), last = g('lastname');
  const name = g('fullname', 'name') || [first, last].filter(Boolean).join(' ');
  const phone = (g('phonenumber', 'phone', 'mobilenumber', 'mobile') || g('whatsappnumber', 'secondaryphonenumber')).replace(/^p:/i, '').trim();
  const email = g('email', 'workemail', 'emailaddress'), company = g('companyname', 'company', 'organisation', 'organization', 'businessname');
  const title = g('jobtitle', 'designation', 'title'), city = g('city', 'town'); let country = metaCountryName(g('country')); if (!country) country = metaCountry(phone);
  let extra0 = [...f.entries()].filter(([k]) => !used.has(k) && !['state', 'zipcode', 'postcode', 'streetaddress', 'province'].includes(k)).map(([, [k, v]]) => { const q = String(k).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()), a = /\s/.test(v) ? v : String(v).replace(/_/g, ' '); return q + ': ' + a.replace(/^./, c => c.toUpperCase()); }).join('; ').slice(0, 600);
  const extra = extra0 || (r.form ? 'Meta form: ' + String(r.form).replace(/\s+/g, ' ').trim() : '') + (!phone && !email ? (r.form ? ' · ' : '') + 'no phone or email came with this lead from Meta' : '');
  const t = new Date(r.created); const ok = !isNaN(t), date = new Date((ok ? t.getTime() : Date.now()) + 19800000).toISOString().slice(0, 10); // India time
  const plat = /insta|^ig$/i.test(r.platform) ? 'Instagram' : /face|^fb$/i.test(r.platform) ? 'Facebook' : /^an$|audience/i.test(r.platform) ? 'Audience Network' : /^msg$|messenger/i.test(r.platform) ? 'Messenger' : (r.platform ? String(r.platform) : '');
  // product, service and industry from the form answers (only where the answer clearly matches the CRM's own lists)
  const ans = k => (f.get(k) || ['', ''])[1], pick = {};
  const all = nz((r.form || '') + ' ' + (r.campaign || '') + ' ' + (r.ad || '') + ' ' + [...f.values()].map(([k, v]) => k + ' ' + v).join(' '));
  if (f.size && /torquewrench|htw/.test(all)) { // only when the lead came with form answers (the short Leads Centre file has none)
    const want = nz(ans('whatareyoulookingfor')), prod = nz(ans('whichhydraulictorquewrenchareyouinterestedin'));
    pick['Main Category'] = 'Controlled Bolting Segment';
    if (/service|maintenance/.test(want)) { pick['Product/Service'] = 'Service'; pick['Product Category'] = 'Torqueing'; }
    else {
      pick['Product/Service'] = 'Product Sale'; pick['Product Category'] = 'Torque Wrenches';
      if (/ultralow|slim/.test(prod)) pick['Product Name'] = 'Slim Hex Drive Type'; else if (/lowprofile/.test(prod)) pick['Product Name'] = 'Hex Drive Type'; else if (/squaredrive/.test(prod)) pick['Product Name'] = 'Square Drive Type';
    }
  }
  const ind = nz(ans('whichindustryareyouin')); if (/oilgas/.test(ind)) pick['Industry Type'] = 'Oil and Gas'; else if (/wind/.test(ind)) pick['Industry Type'] = 'Wind'; else if (/fertilizer/.test(ind)) pick['Industry Type'] = 'Fertilizers & Chemical';
  const l = { id: newId(), entity: CRM.ENTITIES.includes(entity) ? entity : 'Tritorc' };
  CRM.FIELDS.forEach(x => { l[x.k] = x.t === 'b' ? false : ''; });
  Object.assign(l, pick);
  Object.assign(l, { Date: date, Name: name, Designation: title, 'Contact No': phone, Email: email, 'Company Name': company || name || 'Meta lead', Country: country, Location: city, Requirement: extra, Source: META_SOURCE, 'Source Medium': r.organic ? 'Organic' : 'Paid', 'Ad Campaign ID': r.campaign || '', Disposition: 'Feedback Pending' });
  const ex = {}, put = (k, v) => { if (v && String(v).trim()) ex[k] = String(v).trim().slice(0, 300); };
  put('Meta Ad', r.ad); put('Meta Ad Set', r.adset); put('Meta Form', r.form); put('Meta Campaign', r.campaign); if (r.id && !/^f:/.test(r.id)) put('Meta Lead ID', r.id);
  put('Meta Platform', plat); put('Meta Stage', r.stage); if (r.owner && !/^unassigned$/i.test(r.owner)) put('Meta Owner', r.owner);
  put('Torque Range', ans('whattorquerangedoyouneed')); put('Looking For', ans('whatareyoulookingfor')); put('Product Interest', ans('whichhydraulictorquewrenchareyouinterestedin'));
  for (const k in ex) ex[k] = ex[k].replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
  if (Object.keys(ex).length) l.extra = ex;
  l._meta = { id: String(r.id || ''), form: r.form || '', campaign: r.campaign || '', ad: r.ad || '', platform: plat };
  return l;
}
const metaKey = l => CRM.nzs(l.Name) + '|' + String(l['Contact No'] || '').replace(/\D/g, '').slice(-9);
const ph9 = l => { const d = String(l['Contact No'] || '').replace(/\D/g, ''); return d.length >= 8 ? d.slice(-9) : ''; };
const nmTok = x => CRM.nzs(x);
function sameName(a, b) { // the same person, even if one side wrote the name a little differently
  const x = nmTok(a), y = nmTok(b); if (!x || !y) return false; if (x === y || x.includes(y) || y.includes(x)) return true;
  const p = String(a || '').toLowerCase().split(/\s+/).filter(Boolean), q = String(b || '').toLowerCase().split(/\s+/).filter(Boolean);
  return p.length > 1 && q.length > 1 && nmTok(p[0]) === nmTok(q[0]) && nmTok(p[p.length - 1]) === nmTok(q[q.length - 1]);
}
// put what Meta knows onto a lead that is already in the CRM. Only blanks are filled (and the importer's own default guesses replaced); nothing a person typed is changed. Returns how many fields changed.
function mergeMeta(old, l, by) {
  let n = 0; const fill = (k, v, blank) => { if (v && (!old[k] || (blank && blank(old[k])))) { old[k] = v; n++; } };
  const mine = /\(Meta Ads\)$/.test(old._by || ''); // nobody has edited this lead since the import
  fill('Company Name', l['Company Name'], x => x === old.Name || x === 'Meta lead' || CRM.nzs(x) === CRM.nzs(old.Name));
  fill('Email', l.Email); fill('Contact No', l['Contact No']); fill('Country', l.Country); fill('Designation', l.Designation); fill('Source Medium', l['Source Medium'], x => /^(facebook|instagram|audience network|messenger|an)$/i.test(x)); fill('Ad Campaign ID', l['Ad Campaign ID']);
  fill('Requirement', l.Requirement, x => /^Meta form:|^no phone or email/.test(x));
  if (l.extra) { old.extra = old.extra || {}; for (const k in l.extra) if (!old.extra[k]) { old.extra[k] = l.extra[k]; n++; } }
  ['Product/Service', 'Main Category', 'Product Category', 'Product Name', 'Industry Type'].forEach(k => fill(k, l[k], k === 'Product/Service' ? (x => mine && x === 'Product Sale' && l[k] !== x) : k === 'Product Category' ? (x => mine && l['Product/Service'] === 'Service' && x === 'Torque Wrenches' && l[k] === 'Torqueing') : null));
  if (!old._meta) { old._meta = l._meta; n++; }
  else if (l._meta.id && old._meta.id !== l._meta.id && /^f:/.test(old._meta.id || 'f:')) { old._meta = Object.assign({}, old._meta, l._meta); n++; }
  else if (l._meta.campaign && !old._meta.campaign) { old._meta = Object.assign({}, old._meta, l._meta, { id: old._meta.id }); n++; }
  if (n) { tidy(old); if (mine) old._by = by; old._at = new Date().toISOString(); old._rev = ++rev; }
  return n;
}
function addMetaLeads(u, rows, entity) {
  const have = new Set(), existing = new Map(), byPerson = new Map(), by = ((u && u.id) || 'Meta') + ' (Meta Ads)';
  const res = { found: rows.length, added: 0, updated: 0, merged: 0, skipped: 0 }, fresh = [];
  const all = () => Object.values(store.leads), isImport = l => !!l._meta && /\(Meta Ads\)$/.test(l._by || '');
  // leads typed in by the team (not made by an import), found again by e-mail or phone and the same name
  const teamIdx = () => { const m = new Map(); all().forEach(l => { if (isImport(l)) return; const e = String(l.Email || '').trim().toLowerCase(), p = ph9(l); if (e && !m.has('e' + e)) m.set('e' + e, l); if (p && !m.has('p' + p)) m.set('p' + p, l); }); return m; };
  const findTeam = (idx, l) => { const e = String(l.Email || '').trim().toLowerCase(), p = ph9(l); for (const t of [e && idx.get('e' + e), p && idx.get('p' + p)]) if (t && t.id !== l.id && sameName(t.Name, l.Name)) return t; return null; };
  let touched = false, backed = false; const backup = () => { if (!backed) { backed = true; backupNow('before-meta-leads-' + new Date().toISOString().replace(/[:.]/g, '-')); } };
  // 1. clean up copies an earlier import made of leads the team had already entered: merge them into the team's lead, then drop the copy
  let idx = teamIdx();
  all().filter(isImport).forEach(m => { const t = findTeam(idx, m); if (!t) return; backup(); mergeMeta(t, m, by); delete store.leads[m.id]; res.merged++; touched = true; });
  all().forEach(l => { if (l._meta) { if (l._meta.id) have.add(l._meta.id); if (l.Name) byPerson.set(metaKey(l), l); } dupKeys(l).forEach(k => existing.set(k, l.id)); });
  idx = teamIdx();
  for (const r of rows) {
    const l = metaLead(r, entity);
    if (!l.Name && !l.Email && !l['Contact No']) { res.skipped++; continue; }
    const old = (l.Name ? byPerson.get(metaKey(l)) : null) || findTeam(idx, l);
    if (old) { // already in the CRM (from an earlier import, or typed in by the team)
      backup(); const n = mergeMeta(old, l, by); if (n) { res.updated++; touched = true; } else res.skipped++;
      if (l._meta.id) have.add(l._meta.id); continue;
    }
    if (l._meta.id && have.has(l._meta.id)) { res.skipped++; continue; }
    const ks = dupKeys(l); if (ks.some(k => existing.has(k))) { res.skipped++; continue; }
    tidy(l); l._by = by; l._at = new Date().toISOString(); l._rev = ++rev;
    fresh.push(l); if (l._meta.id) have.add(l._meta.id); byPerson.set(metaKey(l), l); ks.forEach(k => existing.set(k, l.id)); res.added++;
  }
  if (fresh.length || touched) {
    backup();
    fresh.sort((a, b) => (a.Date < b.Date ? -1 : a.Date > b.Date ? 1 : 0)).forEach(l => { l['Lead No'] = nextLeadNo(l.entity, l.Date); store.leads[l.id] = l; });
    save('leads'); flush();
  }
  return res;
}
function metaRowsFromFile(buf) { // the file downloaded from Meta (Leads Centre "Download leads" = CSV, or a Forms-library file): CSV or Excel
  const XLSX = require('./public/vendor/xlsx.full.min.js');
  let rows;
  if (buf[0] === 0x50 && buf[1] === 0x4b) { const wb = XLSX.read(buf, { type: 'buffer', cellDates: true }); rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false }); } // .xlsx
  else {
    const txt = ((buf[0] === 0xff && buf[1] === 0xfe) ? buf.toString('utf16le') : buf.toString('utf8')).replace(/^\ufeff/, '');
    if ((txt.split(/\r?\n/)[0] || '').includes('\t')) { // tab separated
      const lines = txt.split(/\r?\n/).filter(x => x.trim()), cut = x => x.split('\t').map(c => c.replace(/^"|"$/g, '').trim()), head = cut(lines[0]);
      rows = lines.slice(1).map(l => { const c = cut(l), o = {}; head.forEach((h, i) => { o[h] = c[i] || ''; }); return o; });
    } else { const wb = XLSX.read(txt, { type: 'string', raw: true }); rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false }); }
  }
  const SKIP = new Set(['id', 'leadid', 'createdtime', 'created', 'date', 'platform', 'formname', 'form', 'campaignname', 'campaign', 'adname', 'ad', 'isorganic', 'adid', 'adsetid', 'adsetname', 'campaignid', 'formid', 'leadstatus', 'status', 'stage', 'lead', 'source', 'channel', 'owner', 'labels']);
  const when = v => { const m = String(v || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})\s*([ap]m)?)?$/i); if (!m) return String(v || ''); let h = +(m[4] || 0); if (m[6]) { if (/p/i.test(m[6]) && h < 12) h += 12; if (/a/i.test(m[6]) && h === 12) h = 0; } const p = n => String(n).padStart(2, '0'); return m[3] + '-' + p(m[1]) + '-' + p(m[2]) + 'T' + p(h) + ':' + p(m[5] || 0) + ':00+0530'; }; // Meta shows these in India time as month/day/year
  return rows.map(o => {
    const get = (...ks) => { for (const k of Object.keys(o)) if (ks.includes(nz(k)) && String(o[k]).trim()) return String(o[k]).trim(); return ''; };
    const fields = Object.keys(o).filter(k => !SKIP.has(nz(k))).map(k => [k, String(o[k])]), created = when(get('createdtime', 'created', 'date'));
    const key = [get('name', 'fullname'), fields.map(x => x[1]).join('|'), created].join('~');
    return { id: get('id', 'leadid') || 'f:' + crypto.createHash('sha1').update(key).digest('hex').slice(0, 16), created, platform: get('platform'), form: get('formname', 'form'), campaign: get('campaignname', 'campaign'), ad: get('adname', 'ad'), organic: /^(true|1|yes|organic)$/i.test(get('isorganic', 'source')), adset: get('adsetname'), stage: get('stage', 'leadstatus'), owner: get('owner'), fields };
  });
}
async function metaSync(u) {
  if (!metaConfigured()) throw err(400, 'Meta sync is not switched on yet. The Page access token has not been added on the server.');
  try {
    const since = store.settings.metaSince ? store.settings.metaSince - 3 * 86400 : 0, started = Math.floor(Date.now() / 1000);
    const rows = await META.fetchLeads({ token: process.env.META_PAGE_TOKEN, pageId: process.env.META_PAGE_ID || '', since });
    const r = addMetaLeads(u, rows, 'Tritorc'); store.settings.metaSince = started; save('settings');
    Object.assign(META_STATE, { last: new Date().toISOString(), added: r.added, skipped: r.skipped, error: '' }); return r;
  } catch (e) { META_STATE.error = String(e.message || e).slice(0, 240); META_STATE.last = new Date().toISOString(); throw e.status ? e : err(502, META_STATE.error); }
}
if (metaConfigured()) setInterval(() => metaSync(null).catch(() => {}), 15 * 60 * 1000).unref();

// ------------------------------------------------------------------ HTTP plumbing
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
function readBody(req, limit) {
  return new Promise((ok, no) => {
    const ch = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { no(err(413, 'File too large')); req.destroy(); return; } ch.push(c); });
    req.on('end', () => ok(Buffer.concat(ch))); req.on('error', no);
  });
}
function send(req, res, code, obj, extra) {
  let body = Buffer.isBuffer(obj) ? obj : Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj));
  const h = Object.assign({ 'Content-Type': 'application/json' }, extra || {});
  if (body.length > 1024 && /gzip/.test(req.headers['accept-encoding'] || '') && !h['Content-Encoding']) { body = zlib.gzipSync(body, { level: 5 }); h['Content-Encoding'] = 'gzip'; }
  h['Content-Length'] = body.length; res.writeHead(code, h); res.end(body);
}
function serveStatic(req, res, urlPath) {
  let p; try { p = decodeURIComponent(urlPath); } catch (e) { return send(req, res, 400, 'Bad address', { 'Content-Type': 'text/plain' }); }
  if (p === '/' || p === '') p = '/index.html';
  const f = path.normalize(path.join(PUB, p));
  if (!f.startsWith(PUB + path.sep) || !MIME[path.extname(f)]) return send(req, res, 404, 'Not found', { 'Content-Type': 'text/plain' });
  fs.readFile(f, (e, d) => {
    if (e) return send(req, res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    send(req, res, 200, d, { 'Content-Type': MIME[path.extname(f)], 'Cache-Control': p.startsWith('/vendor/') ? 'max-age=86400' : 'no-cache' });
  });
}
let leadsGz = { rev: -1, buf: null };

async function api(req, res, url) {
  const m = req.method, p = url.pathname, q = url.searchParams;
  const json = async (limit = 5e6) => { const b = await readBody(req, limit); try { return JSON.parse(b.toString() || '{}'); } catch (e) { throw err(400, 'Bad request'); } };
  if (p === '/api/ping') return send(req, res, 200, { server: true, version: VERSION });
  if (p === '/api/login' && m === 'POST') {
    const j = await json(), id = String(j.id || '').trim().toLowerCase(), key = clientIp(req) + '|' + id, f = FAILS.get(key);
    if (f && f.until > Date.now()) throw err(429, 'Too many wrong attempts - wait a few minutes and try again');
    const u = store.users[id];
    if (!u || !u.active || !pwOk(u, j.password || '')) {
      const n = (f ? f.n : 0) + 1; FAILS.set(key, { n, until: n >= 5 ? Date.now() + 5 * 60e3 : 0 });
      throw err(401, 'Wrong user ID or password');
    }
    FAILS.delete(key);
    return send(req, res, 200, { token: newSession(id, 'password'), user: userOut(u) });
  }
  if (p === '/api/login/code' && m === 'POST') { // "Email me a sign-in code"
    const j = await json(), email = String(j.email || '').trim().toLowerCase(), ip = clientIp(req);
    if (!EMAIL_OK.test(email)) throw err(400, 'Type the e-mail address your administrator added for you');
    if (!SMAIL.canSend() && !OTP_DEV_LOG) throw err(503, 'Sign-in codes by e-mail are not set up on this server yet - sign in with your user ID and password');
    if (!codeRate('ip|' + ip, 10, 15) || !codeRate('em|' + email, 3, 15)) throw err(429, 'Too many codes asked for - wait a few minutes and try again');
    const u = Object.values(store.users).find(x => x.active && (x.email || '') === email);
    if (u) {
      const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
      CODES.set(email, { id: u.id, hash: sha(email + '|' + code), exp: Date.now() + CODE_MIN * 60e3, tries: 0 });
      const mail = codeMail(u.name || u.id, code);
      if (SMAIL.canSend()) SMAIL.sendCode({ to: email, toName: u.name, subject: mail.subject, html: mail.html, text: mail.text }) // Outlook SMTP if set up, else / on failure Brevo
        .catch(e => console.error('Could not e-mail a sign-in code to ' + email + ': ' + e.message));
      else console.log('[OTP_DEV_LOG] sign-in code for ' + u.id + ' <' + email + '>: ' + code);
    }
    return send(req, res, 200, { ok: 1, minutes: CODE_MIN }); // same answer whether or not the address is known
  }
  if (p === '/api/login/verify' && m === 'POST') {
    const j = await json(), email = String(j.email || '').trim().toLowerCase(), code = String(j.code || '').replace(/\D/g, ''), c = CODES.get(email);
    if (!c || c.exp < Date.now()) { CODES.delete(email); throw err(401, 'That code has expired or was not sent - ask for a new one'); }
    const a = Buffer.from(sha(email + '|' + code), 'hex'), b = Buffer.from(c.hash, 'hex');
    if (code.length !== 6 || !crypto.timingSafeEqual(a, b)) {
      if (++c.tries >= CODE_TRIES) { CODES.delete(email); throw err(401, 'Wrong code too many times - ask for a new one'); }
      throw err(401, 'Wrong code - check the e-mail and try again (' + (CODE_TRIES - c.tries) + ' tries left)');
    }
    CODES.delete(email);
    const u = store.users[c.id]; if (!u || !u.active || (u.email || '') !== email) throw err(401, 'This account is not active - ask your administrator');
    return send(req, res, 200, { token: newSession(u.id, 'code'), user: userOut(u, { via: 'code' }) });
  }
  const u = auth(req);
  if (!u) throw err(401, 'Please sign in');
  if (p === '/api/logout') { SESS.delete(sha(req.headers['x-token'])); save('sessions'); return send(req, res, 200, { ok: 1 }); }
  if (p === '/api/me') return send(req, res, 200, { user: userOut(u, req.sess), masters: mastersOut(), goals: store.settings.goals, roles: ROLES, rev, version: VERSION, dataDir: isPower(u) ? DATA : undefined });
  if (p === '/api/password' && m === 'POST') {
    const j = await json();
    if (!pwOk(u, j.old || '')) throw err(400, 'Current password is not correct');
    if (String(j.new || '').length < 8) throw err(400, 'New password must be at least 8 characters');
    if (j.new === 'admin123') throw err(400, 'Please choose a different password');
    const salt = crypto.randomBytes(16).toString('hex'); u.salt = salt; u.hash = hashPw(j.new, salt); u.mustChange = false; save('users');
    return send(req, res, 200, { ok: 1 });
  }
  if (u.mustChange && req.sess.via !== 'code') throw err(403, 'Change your password first');
  if (p.startsWith('/api/ai/')) { await CLAUDE.handle(req, res, url, u); return; } // Ask Claude and assessments (claude.js)
  if (p === '/api/media/logo-search' && m === 'POST') { // look for a company's logo on the web; the person picks one
    need(u, ['admin', 'marketing', 'events'].includes(u.role), 'Only admin, marketing and events users can look up logos');
    const hk = u.id + ':' + Math.floor(Date.now() / 3.6e6), n = (LOGO_RATE.get(hk) || 0) + 1; LOGO_RATE.set(hk, n); if (LOGO_RATE.size > 400) for (const k of LOGO_RATE.keys()) { if (!k.endsWith(':' + Math.floor(Date.now() / 3.6e6))) LOGO_RATE.delete(k); }
    if (!MEDIA.logoSettings().finder) throw err(400, 'The logo finder is switched off. An admin or marketing user can switch it on under Admin, Logo finder.');
    if (n > 40) throw err(429, 'That is a lot of logo searches this hour. Please try again later.'); const j = await json();
    try { return send(req, res, 200, await WEB.search(u, j.company, j.domain)); } catch (e) { if (e.status) throw e; throw err(502, 'Could not look for the logo: ' + e.message); }
  }
  if (p.startsWith('/api/media/')) { await MEDIA.handle(req, res, url, u); return; } // photos and company logos (media.js)
  if (p.startsWith('/api/brevo/')) { await BREVO.handle(req, res, url, u); return; }
  if (p.startsWith('/api/erpnext/')) { await ERPN.handle(req, res, url, u); return; } // e-mail status from Brevo (brevo.js)
  if (p.startsWith('/api/reminders')) { await REM.handle(req, res, url, u); return; } // what needs attention today (reminders.js)
  if (p.startsWith('/api/p/')) { await PROS.handle(req, res, url, u); return; } // event & webinar prospects (prospects.js)

  // ---- library: everybody signed in can read it; only an admin can change it
  if (p === '/api/library' && m === 'GET') return send(req, res, 200, store.library);
  if (p === '/api/library' && m === 'PUT') {
    need(u, u.role === 'admin', 'Only an admin can change the Library');
    const j = await json(), n = j.library || {};
    if (j.base && store.library.updated && j.base !== store.library.updated) throw err(409, 'Someone else changed the Library meanwhile - reload and try again');
    for (const k of ['pcols', 'scols', 'papps', 'sapps', 'products', 'services']) if (!Array.isArray(n[k])) throw err(400, 'The Library data is not complete (' + k + ')');
    const lib = { v: store.library.v || 1, industryImport: store.library.industryImport, pcols: n.pcols, scols: n.scols, papps: n.papps, sapps: n.sapps, products: n.products, services: n.services, erp: n.erp || store.library.erp || { products: [], services: [] } };
    lib.updated = new Date().toISOString(); lib.updatedBy = u.name || u.id;
    lib.history = (store.library.history || []).concat([{ at: lib.updated, by: u.name || u.id, note: String(j.note || 'Edited').slice(0, 300) }]).slice(-500);
    store.library = lib; save('library'); return send(req, res, 200, lib);
  }

  // ---- leads
  if (p === '/api/leads' && m === 'GET') {
    if (!/gzip/.test(req.headers['accept-encoding'] || '')) return send(req, res, 200, Object.values(store.leads)); // client did not ask for compression
    if (leadsGz.rev !== rev || !leadsGz.buf) leadsGz = { rev, buf: zlib.gzipSync(Buffer.from(JSON.stringify(Object.values(store.leads))), { level: 5 }) };
    return send(req, res, 200, leadsGz.buf, { 'Content-Encoding': 'gzip' });
  }
  if (p === '/api/sync') {
    const since = +q.get('since') || 0, ls = [];
    for (const l of Object.values(store.leads)) if (l._rev > since) ls.push(l);
    return send(req, res, 200, { rev, count: Object.keys(store.leads).length, leads: ls, deleted: deleted.filter(d => d.rev > since).map(d => d.id), brevoRev: BREVO.rev() });
  }
  if (p === '/api/leads' && m === 'POST') { const j = await json(); const r = await saveLead(u, j.lead || {}, !j.lead || !j.lead.id); return send(req, res, 200, r); }
  if (p === '/api/leads/star' && m === 'POST') { // the star (important) is shared by the whole team; anyone who can work on leads may set it
    need(u, u.role !== 'viewer', 'Read-only users cannot star leads'); const j = await json(), l = store.leads[j.id]; if (!l) throw err(404, 'Lead not found');
    l.Starred = !!j.on; l._rev = ++rev; save('leads'); return send(req, res, 200, { lead: l });
  }
  if (p === '/api/leads/patch' && m === 'POST') { const j = await json(); const r = await saveLead(u, Object.assign({}, j.changes, { id: j.id }), false); return send(req, res, 200, r); }
  if (p === '/api/leads' && m === 'DELETE') {
    need(u, isPower(u), 'Only admin and marketing users can delete leads'); const j = await json(); let n = 0;
    (j.ids || []).forEach(id => { if (store.leads[id]) { delete store.leads[id]; MEDIA.forget('lead', id); deleted.push({ id, rev: ++rev }); n++; } });
    if (deleted.length > 5000) deleted.splice(0, deleted.length - 5000);
    save('leads'); return send(req, res, 200, { deleted: n });
  }

  // ---- exchange rates
  if (p === '/api/fx' && m === 'GET') { const r = await getRate(q.get('cur'), q.get('date')); return send(req, res, 200, r); }
  if (p === '/api/fx/missing') {
    need(u, isPower(u)); const miss = Object.values(store.leads).filter(l => CRM.FX.some(f => l[f.value] && l[f.cur] && l[f.cur] !== 'INR' && !l[f.inr]));
    return send(req, res, 200, { count: miss.length });
  }
  if (p === '/api/fx/backfill' && m === 'POST') {
    need(u, isPower(u)); const t0 = Date.now(); let done = 0, left = 0;
    for (const l of Object.values(store.leads)) {
      if (!CRM.FX.some(f => l[f.value] && l[f.cur] && l[f.cur] !== 'INR' && !l[f.inr])) continue;
      if (Date.now() - t0 > 25000) { left++; continue; }
      const w = []; await applyFx(l, null, w); l._rev = ++rev; l._at = new Date().toISOString(); l._by = u.id + ' (rates)'; done++;
    }
    save('leads'); return send(req, res, 200, { done, left });
  }
  if (p === '/api/settings/fallback' && m === 'PUT') {
    need(u, isPower(u)); const j = await json(), o = {};
    Object.keys(j.rates || {}).forEach(k => { const v = +j.rates[k]; if (/^[A-Z]{3}$/.test(k) && v > 0) o[k] = v; });
    store.settings.fxFallback = o; save('settings'); return send(req, res, 200, { ok: 1, rates: o });
  }
  if (p === '/api/goals' && m === 'PUT') {
    need(u, ['admin', 'marketing'].includes(u.role), 'Only admin and marketing users can set goals'); const j = await json();
    if (j.value === '' || j.value == null) delete store.settings.goals[j.key]; else store.settings.goals[j.key] = +j.value;
    save('settings'); return send(req, res, 200, { goals: store.settings.goals });
  }

  // ---- everything below is for the working team (admin and marketing); logins and passwords are admin only
  need(u, isPower(u), 'Only admin and marketing users can do this');
  if (p.startsWith('/api/users')) need(u, u.role === 'admin', 'Only an admin can manage logins and passwords');
  if (p === '/api/settings/fallback' && m === 'GET') return send(req, res, 200, { rates: store.settings.fxFallback });
  if (p.startsWith('/api/users-mail')) { await SMAIL.handle(req, res, url, u, codeMail); return; } // Admin > Users > Sign-in code e-mail (signin-mail.js)
  if (p === '/api/users' && m === 'GET') return send(req, res, 200, { users: Object.values(store.users).map(userOut), roles: ROLES });
  if (p === '/api/users' && m === 'POST') {
    const j = await json(), id = String(j.id || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{2,30}$/.test(id)) throw err(400, 'User ID: 2-30 letters, numbers, dot, dash or underscore');
    if (store.users[id]) throw err(400, 'That user ID already exists');
    if (!ROLES[j.role]) throw err(400, 'Choose a role');
    if (String(j.password || '').length < 8) throw err(400, 'Password must be at least 8 characters');
    if (emailTaken(normEmail(j.email))) throw err(400, 'Another user already has that e-mail address');
    store.users[id] = mkUser(id, j); save('users'); return send(req, res, 200, { ok: 1 });
  }
  const um = /^\/api\/users\/([^/]+)$/.exec(p);
  if (um) {
    const id = decodeURIComponent(um[1]), t = store.users[id]; if (!t) throw err(404, 'No such user');
    const admins = Object.values(store.users).filter(x => x.role === 'admin' && x.active);
    if (m === 'DELETE') {
      if (id === u.id) throw err(400, 'You cannot delete yourself');
      if (t.role === 'admin' && admins.length < 2) throw err(400, 'Keep at least one admin');
      delete store.users[id]; save('users'); return send(req, res, 200, { ok: 1 });
    }
    if (m === 'PUT') {
      const j = await json();
      if (j.role && !ROLES[j.role]) throw err(400, 'Unknown role');
      if ((j.role && j.role !== 'admin' || j.active === false) && t.role === 'admin' && admins.length < 2) throw err(400, 'Keep at least one active admin');
      if (id === u.id && (j.active === false || (j.role && j.role !== 'admin'))) throw err(400, 'You cannot lock yourself out');
      if (j.email != null) { const e = normEmail(j.email); if (emailTaken(e, id)) throw err(400, 'Another user already has that e-mail address'); t.email = e; }
      ['name', 'role', 'salesperson'].forEach(k => { if (j[k] != null) t[k] = String(j[k]).trim(); });
      if (j.active != null) t.active = !!j.active;
      if (j.password) { if (String(j.password).length < 8) throw err(400, 'Password must be at least 8 characters'); t.salt = crypto.randomBytes(16).toString('hex'); t.hash = hashPw(j.password, t.salt); t.mustChange = true; }
      save('users'); return send(req, res, 200, { ok: 1 });
    }
  }
  // dropdown lists
  if (p === '/api/masters/list' && m === 'PUT') {
    const j = await json(); if (!j.name || !(j.name in store.masters.lists)) throw err(400, 'Unknown list');
    store.masters.lists[j.name] = [...new Set((j.values || []).map(x => String(x).trim()).filter(Boolean))]; save('masters'); return send(req, res, 200, { masters: mastersOut() });
  }
  if (p === '/api/masters/tree' && m === 'PUT') {
    const j = await json(), clean = (rows, n) => rows.map(r => r.slice(0, n).map(x => String(x == null ? '' : x).trim())).filter(r => r.length === n && r.every(Boolean));
    store.masters.tree = { products: clean(j.products || [], 3), services: clean(j.services || [], 2) }; save('masters'); return send(req, res, 200, { masters: mastersOut() });
  }
  if (p === '/api/masters/salespersons' && m === 'PUT') { // Admin > Salesperson records (a sheet of name, e-mail, phone, region)
    need(u, isPower(u), 'Only marketing and admin users can edit the salesperson records');
    const j = await json(), list = Array.isArray(j.records) ? j.records : []; if (list.length > 500) throw err(400, 'At most 500 salesperson records');
    const cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n), clean = [], add = [];
    for (const r of list) {
      const name = cut(r.name, 80), email = cut(r.email, 200), phone = cut(r.phone, 60), g = cut(r.g, 60), regions = cut(r.regions, 400), desig = cut(r.desig, 80);
      const photo = typeof r.photo === 'string' && r.photo.length <= 90000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(r.photo) ? r.photo : ''; // a small profile picture, kept with the record
      if (!name && !email && !phone && !regions && !desig && !photo) continue; // an empty row is just dropped
      if (!name) throw err(400, 'Every row with details needs a Name (' + (email || phone || regions || desig) + ')');
      clean.push({ g, name, desig, email, phone, regions, photo }); if (r.addToList) add.push(name);
    }
    const sl = store.masters.lists.Salesperson || (store.masters.lists.Salesperson = []); // a person added on this screen can be chosen on leads
    for (const n of add) if (!sl.some(x => CRM.nzs(x) === CRM.nzs(n))) sl.push(n);
    store.masters.salespersons = clean; save('masters'); return send(req, res, 200, { masters: mastersOut() });
  }
  // Sending e-mail from the user's own Outlook (Microsoft 365): the browser signs the person in with Microsoft and sends through Microsoft Graph, so the CRM never holds a mailbox password.
  // Here we only keep the (public) app id of the company's Microsoft app registration, and a short log of what was sent.
  if (p === '/api/mailcfg' && m === 'GET') { const c = store.settings.mail || {}; return send(req, res, 200, { clientId: c.clientId || '', tenantId: c.tenantId || '' }); }
  if (p === '/api/mailcfg' && m === 'PUT') {
    need(u, u.role === 'admin', 'Only an admin can set up sending e-mail from Outlook');
    const j = await json(), cid = String(j.clientId || '').trim(), tid = String(j.tenantId || '').trim(), GUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
    if (cid && !new RegExp('^' + GUID + '$', 'i').test(cid)) throw err(400, 'The Application (client) ID is a code like 11111111-2222-3333-4444-555555555555');
    if (tid && !new RegExp('^(' + GUID + '|[a-z0-9.-]+\\.[a-z]{2,})$', 'i').test(tid)) throw err(400, 'The Directory (tenant) ID is a code like the one above, or your company domain such as tritorc.com');
    store.settings.mail = { clientId: cid, tenantId: tid }; save('settings'); return send(req, res, 200, store.settings.mail);
  }
  if (p === '/api/maillog' && m === 'POST') {
    need(u, u.role !== 'viewer', 'Read-only users cannot send e-mail');
    const j = await json(), cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
    store.maillog.push({ at: new Date().toISOString(), by: u.id, lead: cut(j.leadId, 60), kind: j.kind === 'prospect' ? 'prospect' : 'lead', to: cut(j.to, 300), subject: cut(j.subject, 300), from: cut(j.from, 120) });
    if (store.maillog.length > 20000) store.maillog.splice(0, store.maillog.length - 20000);
    save('maillog'); return send(req, res, 200, { ok: true });
  }
  if (p === '/api/maillog' && m === 'GET') { const id = String(url.searchParams.get('lead') || ''); return send(req, res, 200, { items: id ? store.maillog.filter(x => x.lead === id).slice(-10).reverse() : [] }); }
  if (p === '/api/masters/emailtemplates' && m === 'PUT') { // the custom e-mails people can pick on a lead's Emails tab
    need(u, isPower(u), 'Only marketing and admin users can edit the email templates');
    const j = await json(), list = Array.isArray(j.templates) ? j.templates : []; if (list.length > 50) throw err(400, 'At most 50 email templates');
    const seen = new Set(), clean = list.map(t => {
      const name = String(t.name || '').trim().slice(0, 80); if (!name) throw err(400, 'Every email template needs a name');
      let id = String(t.id || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 't' + Date.now().toString(36); while (seen.has(id)) id += 'x'; seen.add(id);
      return { id, name, desc: String(t.desc || '').slice(0, 300), to: ['customer', 'salesperson', 'other'].includes(t.to) ? t.to : 'customer', subject: String(t.subject || '').slice(0, 300), body: String(t.body || '').slice(0, 20000) };
    });
    store.masters.emailTemplates = clean; save('masters'); return send(req, res, 200, { masters: mastersOut() });
  }
  if (p === '/api/masters/help' && m === 'PUT') { const j = await json(); store.masters.help = j.help || {}; save('masters'); return send(req, res, 200, { ok: 1 }); }
  // value clean-up (merge spellings)
  if (p === '/api/values' && m === 'GET') {
    const f = CRM.FMAP[q.get('field')]; if (!f || !['s', 'm', 't'].includes(f.t)) throw err(400, 'Pick a dropdown field');
    const c = {}; Object.values(store.leads).forEach(l => (f.t === 'm' ? CRM.splitMulti(l[f.k]) : [l[f.k]]).forEach(v => { if (v) c[v] = (c[v] || 0) + 1; }));
    return send(req, res, 200, { values: Object.entries(c).map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count) });
  }
  if (p === '/api/rename' && m === 'POST') {
    const j = await json(), f = CRM.FMAP[j.field]; if (!f || !['s', 'm', 't'].includes(f.t)) throw err(400, 'Pick a dropdown field');
    const from = new Set(j.from || []), to = String(j.to || '').trim(); let n = 0;
    backupNow('before-cleanup-' + new Date().toISOString().replace(/[:.]/g, '-'));
    Object.values(store.leads).forEach(l => {
      const cur = l[f.k]; if (!cur) return; let nv = cur;
      if (f.t === 'm') nv = CRM.joinMulti(CRM.splitMulti(cur).map(x => (from.has(x) ? to : x)).filter(Boolean)); else if (from.has(cur)) nv = to;
      if (nv !== cur) { l[f.k] = nv; l._rev = ++rev; l._at = new Date().toISOString(); l._by = u.id + ' (clean-up)'; n++; }
    });
    if (to && f.list && store.masters.lists[f.list] && !store.masters.lists[f.list].includes(to) && !['Country', 'Main Category', 'Product Category', 'Product Name', 'India State'].includes(f.list) && f.list !== 'Rejected Reason') { store.masters.lists[f.list].push(to); save('masters'); }
    save('leads'); return send(req, res, 200, { changed: n, masters: mastersOut() });
  }
  // backups: list and restore
  if (p === '/api/backups' && m === 'GET') {
    const out = [], count = f => { try { return (fs.readFileSync(f, 'utf8').match(/"id":"/g) || []).length; } catch (e) { return 0; } };
    for (const x of fs.readdirSync(BAK)) {
      const full = path.join(BAK, x);
      if (/^leads-.+\.json$/.test(x)) { const st = fs.statSync(full); out.push({ name: x, kind: x.startsWith('leads-before-') ? 'copy kept before ' + x.split('-')[2] : 'daily copy', t: st.mtimeMs, size: st.size, file: full }); }
      else if (/^pre-upgrade-/.test(x) && fs.existsSync(path.join(full, 'leads.json'))) { const st = fs.statSync(path.join(full, 'leads.json')); out.push({ name: x, kind: 'before a program update', t: st.mtimeMs, size: st.size, file: path.join(full, 'leads.json') }); }
    }
    out.sort((a, b) => b.t - a.t);
    return send(req, res, 200, { dataDir: DATA, leads: Object.keys(store.leads).length, users: Object.keys(store.users).length, version: VERSION, backups: out.slice(0, 24).map(o => ({ name: o.name, kind: o.kind, when: new Date(o.t).toISOString(), size: o.size, leads: count(o.file) })) });
  }
  if (p === '/api/backups/restore' && m === 'POST') {
    const j = await json(), name = String(j.name || '');
    if (!/^(leads-[\w.\-]+\.json|pre-upgrade-[\w.\-]+)$/.test(name)) throw err(400, 'Unknown backup');
    const file = name.endsWith('.json') ? path.join(BAK, name) : path.join(BAK, name, 'leads.json');
    if (!fs.existsSync(file)) throw err(404, 'That backup file is missing');
    let data; try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw err(400, 'That backup file is damaged and cannot be used'); }
    const vals = Object.values(data || {}); if (!vals.length || !vals.every(l => l && typeof l === 'object' && l.id)) throw err(400, 'That backup does not contain leads');
    backupNow('before-restore-' + new Date().toISOString().replace(/[:.]/g, '-'));   // today's data is kept, so a restore can be undone
    const now = Object.keys(store.leads), keep = new Set(Object.keys(data));
    now.forEach(id => { if (!keep.has(id)) deleted.push({ id, rev: ++rev }); });
    store.leads = data; repairLeads();
    Object.values(store.leads).forEach(l => { l._rev = ++rev; }); // every browser re-reads every lead
    save('leads'); flush();
    return send(req, res, 200, { restored: vals.length, previous: now.length });
  }
  // import
  if (p === '/api/import/preview' && m === 'POST') {
    const buf = await readBody(req, 80e6); if (buf.length < 100) throw err(400, 'No file received');
    let r; try { r = previewImport(buf); } catch (e) { throw err(400, 'Could not read this file as Excel: ' + e.message); }
    return send(req, res, 200, r);
  }
  if (p === '/api/import/commit' && m === 'POST') { const j = await json(); return send(req, res, 200, commitImport(u, j)); }
  if (p === '/api/meta/status' && m === 'GET') return send(req, res, 200, { configured: metaConfigured(), ...META_STATE, count: Object.values(store.leads).filter(l => l._meta && l._meta.id).length });
  if (p === '/api/meta/import' && m === 'POST') {
    need(u, u.role === 'admin' || u.role === 'marketing', 'Only marketing and admin users can import leads');
    const buf = await readBody(req, 40e6); if (buf.length < 20) throw err(400, 'No file received');
    let rows; try { rows = metaRowsFromFile(buf); } catch (e) { throw err(400, 'Could not read this file: ' + e.message); }
    if (!rows.length) throw err(400, 'The file has no leads in it');
    return send(req, res, 200, addMetaLeads(u, rows, 'Tritorc'));
  }
  if (p === '/api/meta/sync' && m === 'POST') { need(u, u.role === 'admin' || u.role === 'marketing', 'Only marketing and admin users can sync Meta leads'); return send(req, res, 200, await metaSync(u)); }
  if (p === '/api/backup' && m === 'GET') { flush(); return send(req, res, 200, fs.readFileSync(path.join(DATA, FILE.leads)), { 'Content-Disposition': 'attachment; filename="crm-backup-' + new Date().toISOString().slice(0, 10) + '.json"' }); }
  throw err(404, 'Not found');
}

const MEDIA = require('./media.js')({ store, save, send, readBody, err, need, CRM, DATA, editable });
const emailMasters = () => ({ contacts: contactsOut(), salespersons: store.masters.salespersons || SALES_SEED, emailTemplates: store.masters.emailTemplates || EMAIL_DEFAULTS });
const PROS = require('./prospects.js')({ emailMasters, store, save, send, readBody, err, need, CRM, saveLead, backupNow, media: MEDIA });
const REM = require('./reminders.js')({ store, save, send, readBody, err, need, CRM });
const CLAUDE = require('./claude.js')({ store, save, send, readBody, err, need, CRM, DATA, REM });
const BREVO = require('./brevo.js')({ store, save, send, readBody, err, need, DATA });
const SMAIL = require('./signin-mail.js')({ send, readBody, err, DATA, BREVO, FROM: MAIL_FROM, FROM_NAME: MAIL_FROM_NAME });
const ERPN = require('./erpnext.js')({ store, save, send, readBody, err, need, DATA, CRM, saveLead }); // optional, off until set up under Admin > ERPNext
const WEB = require('./webfetch.js')({ store, CRM, guessDomain: CLAUDE.guessDomain }), LOGO_RATE = new Map();
const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname);
    api(req, res, url).catch(e => {
      if (!e.status) console.error(e);
      if (!res.headersSent) send(req, res, e.status || 500, { error: e.status ? e.message : 'Something went wrong on the server' });
    });
  } catch (e) { if (!res.headersSent) { try { send(req, res, 400, 'Bad request', { 'Content-Type': 'text/plain' }); } catch (e2) { res.destroy(); } } }
});

// tidy records (month/day/financial year, India state, lead numbers); used at start-up and after a restore
function repairLeads() {
  let fixed = 0;
  for (const l of Object.values(store.leads)) {
    if (!l.entity) l.entity = 'Tritorc';
    const before = l['Delivery Time'] + '|' + l.FY + '|' + l.Day;
    CRM.derive(l); if (before !== l['Delivery Time'] + '|' + l.FY + '|' + l.Day) fixed++;
    if (!l['India State'] && /^india$/i.test(String(l.Country || '').trim())) { l['India State'] = CRM.guessState(l.Location, l.Country); }
    if (l._rev > rev) rev = l._rev;
  }
  Object.keys(seq).forEach(k => delete seq[k]); rebuildSeq();
  const noNo = Object.values(store.leads).filter(l => !l['Lead No']).sort((a, b) => (a.Date < b.Date ? -1 : 1));
  noNo.forEach(l => { l['Lead No'] = nextLeadNo(l.entity, l.Date); l._rev = ++rev; });
  return { fixed, noNo: noNo.length };
}
function boot() {
  snapshotBeforeUpgrade(); // must run before any data is changed
  const r = repairLeads(); PROS.boot(); BREVO.boot(); ERPN.boot();
  if (r.fixed || r.noNo) { save('leads'); console.log('Upgraded ' + Math.max(r.fixed, r.noNo) + ' existing leads (lead numbers, month/day, financial year).'); }
  backupNow();
  setInterval(() => backupNow(), 3600e3).unref(); // a server left running for weeks still gets one backup per day
  console.log('Data folder: ' + DATA + '\n  ' + Object.keys(store.leads).length.toLocaleString() + ' leads, ' + Object.keys(store.users).length + ' user(s); ' + PROS.counts().prospects.toLocaleString() + ' event prospects in ' + PROS.counts().events + ' events');
  if (!Object.keys(store.leads).length) console.log('  NOTE: there are no leads in this data folder. If you expected your leads, this CRM was started from a\n  different folder (for example a freshly unzipped copy). Close it and start the copy that holds your data.');
}
function portFree(port, host) {
  return new Promise(ok => { const t = require('net').createServer(); t.once('error', e => ok(e.code !== 'EADDRINUSE')); t.once('listening', () => t.close(() => ok(true))); t.listen(port, host); });
}
if (require.main === module) {
  portFree(PORT, HOST).then(free => {
    if (!free) { dirty.clear(); console.error('\nPort ' + PORT + ' is already in use - the CRM is probably already running in another window.\nThis second copy has NOT started and has not touched any data. Close this window.\n'); process.exit(1); }
    boot();
    server.listen(PORT, HOST, () => console.log('Marketing CRM running - open http://localhost:' + PORT + ' (other computers: http://<this-computer-ip>:' + PORT + ')'));
  });
}
module.exports = { server, store, getRate, applyFx, saveLead, previewImport, commitImport, boot };
