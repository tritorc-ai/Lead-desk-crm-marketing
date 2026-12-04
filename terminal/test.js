'use strict';
// Run:  node terminal/test.js     (uses a throw-away fake data folder; touches no real data)
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), assert = require('assert');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'term-test-'));
const w = (n, o) => fs.writeFileSync(path.join(dir, n), JSON.stringify(o));
const today = new Date().toISOString().slice(0, 10), old = '2020-01-15';
const L = {};
for (let i = 0; i < 7; i++) L['l' + i] = { id: 'l' + i, Date: i < 5 ? today : old, 'Lead No': 'TT/26-27/000' + i, 'Company Name': 'Co ' + i, Name: 'N' + i, Disposition: i === 5 ? 'Won' : i === 6 ? 'Lost' : 'Quotation Sent', 'Quotation Value': 1000, 'Quote Value INR': 100000, 'Next Follow-up': '2020-02-01', Notes: 'conn postgres://u:pw@db/x and Bearer abcdef1234567890', apiKey: 'K', 'Auth Token': 'T' };
w('leads.json', L);
w('users.json', { admin: { id: 'admin', name: 'A', role: 'admin', salt: 'S', hash: 'H', active: true, created: '2026-01-01' } });
w('prospects.json', { p1: { id: 'p1', 'Captured On': today, Name: 'P' } });
w('events.json', { e1: { id: 'e1', Name: 'E', 'Start Date': '' } });
w('maillog.json', [{ at: today + 'T01:00:00Z', to: 'x@y.z' }]);
w('masters.json', { lists: { A: ['1'] }, contacts: [{ name: 'c' }], salespersons: [{ name: 's' }], emailTemplates: {} });
w('settings.json', { fxFallback: { USD: 90 }, ai: { apiKey: 'fake-test-value-only' }, mail: { clientId: 'c' } });
w('sessions.json', { abc: { id: 'admin' } });
process.env.CRM_DATA = dir; process.env.TERMINAL_API_KEY = 'testkey123'; delete process.env.TERMINAL_ORIGIN;
const T = require('./terminal.js');

const call = (port, method, p, headers) => new Promise((ok, bad) => { const r = http.request({ port, method, path: p, headers: headers || {} }, res => { let b = ''; res.on('data', c => b += c); res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch (e) { /* none */ } ok({ s: res.statusCode, h: res.headers, j, raw: b }); }); }); r.on('error', bad); r.end(); });
const before = fs.readdirSync(dir).map(f => f + fs.statSync(path.join(dir, f)).mtimeMs).join();
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok  ' + name); };

T.server.listen(0, '127.0.0.1', async () => {
  const port = T.server.address().port, K = { 'x-api-key': 'testkey123' }, B = '/api/terminal/marketing-crm';
  try {
    await t('health no auth', async () => { const r = await call(port, 'GET', '/api/terminal/health'); assert.equal(r.s, 200); assert.deepEqual(r.j, { ok: true }); });
    await t('401 no key (summary + full)', async () => { assert.equal((await call(port, 'GET', B)).s, 401); assert.equal((await call(port, 'GET', B + '/full')).s, 401); });
    await t('401 wrong key', async () => assert.equal((await call(port, 'GET', B, { 'x-api-key': 'nope' })).s, 401));
    await t('405 POST/PUT/PATCH/DELETE', async () => { for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal((await call(port, m, B + '/full', K)).s, 405, m); });
    await t('OPTIONS 204 + CORS *', async () => { const r = await call(port, 'OPTIONS', B + '/full', { origin: 'https://x.test' }); assert.equal(r.s, 204); assert.equal(r.h['access-control-allow-origin'], '*'); });
    await t('400 bad date / 400 from>to / 400 bad limit', async () => { assert.equal((await call(port, 'GET', B + '/full?from=2026-13-40', K)).s, 400); assert.equal((await call(port, 'GET', B + '/full?from=2026-05-01&to=2026-01-01', K)).s, 400); assert.equal((await call(port, 'GET', B + '/full?limit=abc', K)).s, 400); });
    await t('404 unknown collection', async () => { assert.equal((await call(port, 'GET', B + '/full?collection=sessions', K)).s, 404); assert.equal((await call(port, 'GET', B + '/full?collection=__proto__', K)).s, 404); });
    await t('full: every collection, shape, counts', async () => { const r = await call(port, 'GET', B + '/full', K); assert.equal(r.s, 200); assert.equal(r.j.source, 'marketing-crm'); assert.ok(r.j.generatedAt); const c = r.j.collections; assert.equal(c.leads.total, 7); assert.equal(c.leads.page, 1); assert.equal(c.leads.limit, 500); assert.equal(c.prospects.total, 1); assert.equal(c.users.total, 1); assert.equal(c.contacts.total, 1); assert.ok(!('sessions' in c)); });
    await t('redaction: no secrets anywhere', async () => { const r = await call(port, 'GET', B + '/full', K); for (const bad of ['"hash"', '"salt"', 'apiKey', 'Auth Token', 'fake-test-value', 'pw@db', 'abcdef1234567890', '"H"', 'abc"']) assert.ok(!r.raw.includes(bad), 'leaked ' + bad); assert.ok(r.raw.includes('[masked]')); assert.deepEqual(Object.keys(r.j.collections.users.rows[0]).sort(), ['active', 'created', 'id', 'name', 'role']); assert.deepEqual(Object.keys(r.j.collections.settings.rows[0]), ['fxFallback']); });
    await t('paging', async () => { const r = await call(port, 'GET', B + '/full?collection=leads&page=2&limit=3', K); assert.equal(r.j.collections.leads.rows.length, 3); assert.equal(r.j.collections.leads.total, 7); assert.deepEqual(Object.keys(r.j.collections), ['leads']); const r3 = await call(port, 'GET', B + '/full?collection=leads&page=3&limit=3', K); assert.equal(r3.j.collections.leads.rows.length, 1); const big = await call(port, 'GET', B + '/full?collection=leads&limit=99999', K); assert.equal(big.j.collections.leads.limit, 5000); });
    await t('date filter (dated + undated collections)', async () => { const r = await call(port, 'GET', B + '/full?from=2020-01-01&to=2020-12-31', K); assert.equal(r.j.collections.leads.total, 2); assert.equal(r.j.collections.contacts.total, 1); const r2 = await call(port, 'GET', B + '/full?from=' + today, K); assert.equal(r2.j.collections.leads.total, 5); });
    await t('summary exact shape', async () => { const r = await call(port, 'GET', B, K); assert.equal(r.s, 200); const j = r.j; assert.deepEqual(Object.keys(j), ['n', 'd', 'st', 'k', 't']); assert.ok(['g', 'w', 'b'].includes(j.st)); assert.ok(j.k.length >= 5 && j.k.every(k => k.length === 4 && (k[3] === 0 || k[3] === 1))); assert.deepEqual(Object.keys(j.t), ['title', 'c', 'r']); assert.ok(j.t.r.every(row => row.length === j.t.c.length)); console.log(JSON.stringify(j.k)); });
    await t('read-only: data folder untouched', async () => assert.equal(fs.readdirSync(dir).map(f => f + fs.statSync(path.join(dir, f)).mtimeMs).join(), before));
    await t('CORS with TERMINAL_ORIGIN', async () => { process.env.TERMINAL_ORIGIN = 'https://term.example'; const a = await call(port, 'GET', B, Object.assign({ origin: 'https://term.example' }, K)); assert.equal(a.h['access-control-allow-origin'], 'https://term.example'); const b = await call(port, 'GET', B, Object.assign({ origin: 'https://evil.example' }, K)); assert.equal(b.h['access-control-allow-origin'], undefined); delete process.env.TERMINAL_ORIGIN; });
    await t('503 while key unset', async () => { delete process.env.TERMINAL_API_KEY; assert.equal((await call(port, 'GET', B, K)).s, 503); assert.equal((await call(port, 'GET', '/api/terminal/health')).s, 200); process.env.TERMINAL_API_KEY = 'testkey123'; });
    console.log('\nALL ' + n + ' CHECKS PASSED');
  } catch (e) { console.error('FAIL:', e.message); process.exitCode = 1; }
  T.server.close(); fs.rmSync(dir, { recursive: true, force: true });
});
