/* Photos and company logos. Contact photo (or business card) per lead / prospect, one logo per company.
   Pictures live in <data folder>/uploads, named by their content, so the same picture is stored once. Loaded by server.js. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

module.exports = function (ctx) {
  const { store, save, send, readBody, err, need, CRM, DATA, editable } = ctx;
  const P = require('./public/prospects-shared.js');
  const DIR = path.join(DATA, 'uploads'); fs.mkdirSync(DIR, { recursive: true });
  store.media = store.media || {}; store.media.photos = store.media.photos || {}; store.media.logos = store.media.logos || {};
  const MAX = 4 * 1024 * 1024, NAME = /^[0-9a-f]{32}\.(png|jpg)$/;
  const M = () => store.media;

  // only real PNG or JPEG pictures; SVG and everything else is refused (an SVG can carry scripts)
  function kindOf(b) {
    if (b.length > 24 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) { const w = b.readUInt32BE(16), h = b.readUInt32BE(20); return w > 0 && h > 0 && w <= 6000 && h <= 6000 ? 'png' : ''; }
    if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
    return '';
  }
  function putFile(buf) {
    const k = kindOf(buf); if (!k) throw err(400, 'Only PNG or JPEG pictures can be uploaded (and not larger than 6000 pixels)');
    const name = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32) + '.' + k, f = path.join(DIR, name);
    if (!fs.existsSync(f)) { const tmp = f + '.' + process.pid + '.tmp'; fs.writeFileSync(tmp, buf); fs.renameSync(tmp, f); }
    return name;
  }
  const inUse = name => Object.values(M().photos).some(x => x.file === name) || Object.values(M().logos).some(x => x.file === name);
  function release(name) { if (name && !inUse(name)) { try { fs.unlinkSync(path.join(DIR, name)); } catch (e) { /* already gone */ } } }
  const HARD = 30 * 1024 * 1024; // read (and throw away) an oversized upload so the person gets a clear answer instead of a broken connection
  async function body(req) {
    const ch = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > HARD) { req.destroy(); throw err(413, 'The picture is far larger than 4 MB'); } if (n <= MAX) ch.push(c); }
    if (n > MAX) throw err(413, 'The picture is larger than 4 MB (' + (n / 1048576).toFixed(1) + ' MB). Choose a smaller one.');
    return Buffer.concat(ch);
  }
  const logoKey = n => P.normCompany(n);
  const isPower = u => u.role === 'admin' || u.role === 'marketing';
  const logoSettings = () => { const s = store.settings.logos || {}; return { finder: s.enabled !== false, auto: s.auto === true }; }; // the logo finder is optional: on by default, automatic suggestions off by default
  const canLogo = u => ['admin', 'marketing', 'events'].includes(u.role);
  function canPhoto(u, kind, id) {
    if (kind === 'lead') { const l = store.leads[id]; if (!l) throw err(404, 'Lead not found'); try { editable(u, l); } catch (e) { throw err(403, e.message || 'Not allowed'); } return; }
    if (kind === 'prospect') { if (!store.prospects[id]) throw err(404, 'Prospect not found'); need(u, ['admin', 'marketing', 'events', 'sales'].includes(u.role), 'Read-only user'); return; }
    throw err(400, 'Unknown kind');
  }

  function setPhoto(u, kind, id, buf) {
    canPhoto(u, kind, id); const name = putFile(buf), key = kind + ':' + id, old = M().photos[key] && M().photos[key].file;
    M().photos[key] = { file: name, by: u.id, at: new Date().toISOString() }; save('media'); if (old && old !== name) release(old); return name;
  }
  function clearPhoto(u, kind, id) { canPhoto(u, kind, id); const key = kind + ':' + id, old = M().photos[key] && M().photos[key].file; delete M().photos[key]; save('media'); release(old); }
  function copyPhoto(fromKind, fromId, toKind, toId) { const s = M().photos[fromKind + ':' + fromId]; if (!s || M().photos[toKind + ':' + toId]) return; M().photos[toKind + ':' + toId] = { file: s.file, by: s.by, at: new Date().toISOString() }; save('media'); }
  function forget(kind, id) { const key = kind + ':' + id, old = M().photos[key] && M().photos[key].file; if (!old) return; delete M().photos[key]; save('media'); release(old); }

  async function handle(req, res, url, u) {
    const p = url.pathname, m = req.method, q = url.searchParams;
    if (p === '/api/media/index' && m === 'GET') {
      const photos = {}; for (const [k, v] of Object.entries(M().photos)) photos[k] = v.file; const logos = {}; for (const [k, v] of Object.entries(M().logos)) logos[k] = { file: v.file, name: v.name };
      return send(req, res, 200, { photos, logos, settings: logoSettings() });
    }
    if (p === '/api/media/logo-settings' && m === 'PUT') {
      need(u, isPower(u), 'Only admin and marketing users can change this'); const b = await readBody(req, 1e5); let j = {}; try { j = JSON.parse(b.toString() || '{}'); } catch (e) { throw err(400, 'Bad request'); }
      const s = (store.settings.logos = Object.assign({}, store.settings.logos)); if (j.finder !== undefined) s.enabled = !!j.finder; if (j.auto !== undefined) s.auto = !!j.auto; save('settings'); return send(req, res, 200, logoSettings());
    }
    const f = /^\/api\/media\/file\/(.+)$/.exec(p);
    if (f && m === 'GET') {
      if (!NAME.test(f[1])) throw err(404, 'Not found'); const file = path.join(DIR, f[1]); if (!fs.existsSync(file)) throw err(404, 'Not found');
      return send(req, res, 200, fs.readFileSync(file), { 'Content-Type': f[1].endsWith('.png') ? 'image/png' : 'image/jpeg', 'Content-Encoding': 'identity', 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
    }
    if (p === '/api/media/photo' && (m === 'POST' || m === 'DELETE')) {
      const kind = q.get('kind'), id = q.get('id'); if (!id) throw err(400, 'Missing id');
      if (m === 'DELETE') { clearPhoto(u, kind, id); return send(req, res, 200, { ok: 1 }); }
      canPhoto(u, kind, id); const buf = await body(req); return send(req, res, 200, { file: setPhoto(u, kind, id, buf) });
    }
    if (p === '/api/media/logo' && (m === 'POST' || m === 'DELETE')) {
      need(u, canLogo(u), 'Only admin, marketing and events users can change a company logo');
      const name = String(q.get('company') || '').trim(), key = logoKey(name); if (key.length < 2) throw err(400, 'Enter the company name first');
      if (m === 'DELETE') { const old = M().logos[key] && M().logos[key].file; delete M().logos[key]; save('media'); release(old); return send(req, res, 200, { ok: 1 }); }
      const buf = await body(req); const file = putFile(buf), old = M().logos[key] && M().logos[key].file;
      M().logos[key] = { file, name, by: u.id, at: new Date().toISOString() }; save('media'); if (old && old !== file) release(old); return send(req, res, 200, { file, key });
    }
    throw err(404, 'Not found');
  }
  return { handle, copyPhoto, forget, logoSettings, counts: () => ({ photos: Object.keys(M().photos).length, logos: Object.keys(M().logos).length }) };
};
