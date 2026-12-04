/* Finding a company's logo from its name. The CRM server looks in three places (Wikidata, the company's own website, a site-icon service)
   and offers the pictures it finds; a person confirms one. Because the server fetches addresses that come from data, every request is
   locked down: only http/https, never a private or internal network address, size and time limits, redirects re-checked. */
'use strict';
const http = require('http'), https = require('https'), dns = require('dns'), net = require('net'), crypto = require('crypto');

module.exports = function (ctx) {
  const { store, CRM, guessDomain } = ctx;
  const P = require('./public/prospects-shared.js');
  const ALLOW_LOCAL = process.env.CRM_FETCH_ALLOW_LOCAL === '1'; // tests only: lets the loopback address through
  const UA = 'TritorcCRM/3.4 (internal company tool; logo lookup)';
  const WD = process.env.CRM_WIKIDATA_BASE || 'https://www.wikidata.org', COMMONS = process.env.CRM_COMMONS_BASE || 'https://commons.wikimedia.org', FAV = process.env.CRM_FAVICON_BASE || 'https://www.google.com';

  function publicIp(ip) {
    if (net.isIPv4(ip)) {
      const [a, b, c] = ip.split('.').map(Number);
      if (a === 127) return ALLOW_LOCAL; if (a === 0 || a === 10 || a >= 224) return false; if (a === 100 && b >= 64 && b <= 127) return false; if (a === 169 && b === 254) return false;
      if (a === 172 && b >= 16 && b <= 31) return false; if (a === 192 && (b === 168 || (b === 0 && c === 0))) return false; if (a === 198 && (b === 18 || b === 19)) return false; return true;
    }
    if (net.isIPv6(ip)) {
      const x = ip.toLowerCase(); if (x === '::1') return ALLOW_LOCAL; if (x === '::') return false; const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x); if (m) return publicIp(m[1]);
      return !(/^f[cd]/.test(x) || /^fe[89ab]/.test(x) || /^ff/.test(x));
    }
    return false;
  }
  // DNS answers are checked and then USED for the connection, so a name cannot change its mind between the check and the connect
  const safeLookup = (host, opts, cb) => {
    dns.lookup(host, Object.assign({}, opts, { all: true }), (e, list) => {
      if (e) return cb(e); const ok = (list || []).filter(a => publicIp(a.address)); if (!ok.length) return cb(Object.assign(new Error('blocked address'), { code: 'EBLOCKED' }));
      if (opts && opts.all) return cb(null, ok); cb(null, ok[0].address, ok[0].family);
    });
  };
  function get(url, o, hops) {
    o = o || {}; hops = hops || 0; const max = o.maxBytes || 700000;
    return new Promise((ok, no) => {
      let u; try { u = new URL(url); } catch (e) { return no(new Error('bad url')); }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return no(new Error('only http and https'));
      if (net.isIP(u.hostname) && !publicIp(u.hostname)) return no(new Error('blocked address'));
      const lib = u.protocol === 'http:' ? http : https;
      const req = lib.get(u, { lookup: safeLookup, timeout: o.timeout || 7000, headers: { 'User-Agent': UA, Accept: o.accept || '*/*', 'Accept-Encoding': 'identity' } }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); if (hops >= 3) return no(new Error('too many redirects')); let n; try { n = new URL(res.headers.location, u).toString(); } catch (e) { return no(new Error('bad redirect')); } return get(n, o, hops + 1).then(ok, no); }
        if (res.statusCode !== 200) { res.resume(); return no(new Error('status ' + res.statusCode)); }
        const ch = []; let n = 0; res.on('data', c => { n += c.length; if (n > max) { req.destroy(new Error('too large')); } else ch.push(c); });
        res.on('end', () => ok({ body: Buffer.concat(ch), type: String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase(), url: u.toString() })); res.on('error', no);
      });
      req.on('timeout', () => req.destroy(new Error('timeout'))); req.on('error', no);
    });
  }
  const getJson = async url => JSON.parse((await get(url, { accept: 'application/json', maxBytes: 400000 })).body.toString('utf8'));

  function sniff(buf, hint) { // what kind of picture is this really?
    if (buf.length > 8 && buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG') return 'image/png'; if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg'; if (buf.slice(0, 3).toString() === 'GIF') return 'image/gif';
    if (buf.length > 12 && buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp'; if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return 'image/x-icon';
    if (/<svg[\s>]/i.test(buf.slice(0, 600).toString('utf8'))) return 'image/svg+xml'; return ''; // anything else (html, error pages) is not a picture
  }
  async function image(url, label, source, rank) {
    try { const r = await get(url, { accept: 'image/*', maxBytes: 700000, timeout: 7000 }), t = sniff(r.body, r.type); if (!t || r.body.length < 80) return null; return { source, label, rank, contentType: t, hash: crypto.createHash('sha1').update(r.body).digest('hex'), dataUrl: 'data:' + t + ';base64,' + r.body.toString('base64'), size: r.body.length }; } catch (e) { return null; }
  }
  const okDomain = d => /^(?=.{4,100}$)([a-z0-9-]+\.)+[a-z]{2,}$/.test(d) && !net.isIP(d);
  const cleanDomain = s => { try { const h = new URL(/^https?:/i.test(s) ? s : 'https://' + s).hostname.toLowerCase().replace(/^www\./, ''); return okDomain(h) ? h : ''; } catch (e) { return ''; } };
  const siteUrl = d => (process.env.CRM_SITE_BASE ? process.env.CRM_SITE_BASE.replace('{domain}', d) : 'https://' + d + '/');

  // company domains we already know from the e-mail addresses on this company's leads and prospects (the best clue there is)
  function domainsFromData(company) {
    const k = P.normCompany(company), n = new Map(), add = e => { const d = P.corpDomain(e); if (d) n.set(d, (n.get(d) || 0) + 1); };
    Object.values(store.leads).forEach(l => { if (P.normCompany(l['Company Name']) === k) add(l.Email); }); Object.values(store.prospects).forEach(p => { if (P.normCompany(p['Company Name']) === k) add(p.Email); });
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]).slice(0, 2);
  }
  async function wikidata(company) {
    const out = { logos: [], domains: [] }, k = P.normCompany(company); if (k.length < 3) return out;
    try {
      const s = await getJson(WD + '/w/api.php?action=wbsearchentities&type=item&language=en&limit=6&format=json&search=' + encodeURIComponent(company));
      const hits = (s.search || []).filter(h => [h.label, h.match && h.match.text].some(t => { const a = P.normCompany(t || ''); return a && (a === k || a.startsWith(k + ' ') || k.startsWith(a + ' ')); })).slice(0, 2); if (!hits.length) return out;
      const e = await getJson(WD + '/w/api.php?action=wbgetentities&props=claims&format=json&ids=' + hits.map(h => h.id).join('|'));
      for (const h of hits) {
        const c = (e.entities && e.entities[h.id] && e.entities[h.id].claims) || {}, val = p => c[p] && c[p][0] && c[p][0].mainsnak && c[p][0].mainsnak.datavalue && c[p][0].mainsnak.datavalue.value;
        const f = val('P154'), site = val('P856'); if (typeof site === 'string') { const d = cleanDomain(site); if (d) out.domains.push(d); }
        if (typeof f === 'string') { const im = await image(COMMONS + '/wiki/Special:FilePath/' + encodeURIComponent(f) + '?width=600', (h.label || company) + (h.description ? ' (' + h.description + ')' : '') + ' on Wikipedia', 'Wikipedia', 1); if (im) out.logos.push(im); }
      }
    } catch (e) { /* offline or not found: other sources may still work */ }
    return out;
  }
  async function website(domain) {
    const out = [];
    try {
      const page = await get(siteUrl(domain), { accept: 'text/html', maxBytes: 600000 }); const html = page.body.toString('utf8'), base = page.url, cands = [];
      for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
        const tag = m[0], rel = (/rel\s*=\s*["']([^"']+)["']/i.exec(tag) || [])[1] || '', href = (/href\s*=\s*["']([^"']+)["']/i.exec(tag) || [])[1]; if (!href || !/icon/i.test(rel)) continue;
        const sz = (/sizes\s*=\s*["'](\d+)x\d+/i.exec(tag) || [])[1], apple = /apple-touch/i.test(rel), svg = /\.svg(\?|$)/i.test(href) || /svg/i.test(tag);
        try { cands.push({ url: new URL(href, base).toString(), score: (apple ? 300 : 0) + (svg ? 250 : 0) + (+sz || 32) }); } catch (e) { /* bad link */ }
      }
      cands.sort((a, b) => b.score - a.score); const seen = new Set();
      for (const c of cands.slice(0, 3)) { if (seen.has(c.url)) continue; seen.add(c.url); const im = await image(c.url, 'Icon from ' + domain, 'Website', 2); if (im) out.push(im); if (out.length >= 2) break; }
      const og = (/<meta\b[^>]*property\s*=\s*["']og:image["'][^>]*>/i.exec(html) || [''])[0], ogc = (/content\s*=\s*["']([^"']+)["']/i.exec(og) || [])[1];
      if (ogc) { try { const im = await image(new URL(ogc, base).toString(), 'Picture from the ' + domain + ' website (may be a banner)', 'Website', 4); if (im) out.push(im); } catch (e) { /* bad link */ } }
    } catch (e) { /* site down or blocking us */ }
    return out;
  }
  async function search(u, company, typed) {
    const name = String(company || '').trim(); if (P.normCompany(name).length < 3) throw Object.assign(new Error('Enter the company name first'), { status: 400 });
    const notes = [], wd = await wikidata(name); let domains = [];
    [typed, ...domainsFromData(name), ...wd.domains].forEach(d => { const c = cleanDomain(d || ''); if (c && !domains.includes(c)) domains.push(c); });
    if (!domains.length && guessDomain) { const g = await guessDomain(u, name).catch(() => ''); const c = cleanDomain(g || ''); if (c) { domains.push(c); notes.push('The website address ' + c + ' is Claude\'s best guess; check the logo is the right company.'); } }
    domains = domains.slice(0, 2); const all = [...wd.logos];
    for (const d of domains) { all.push(...await website(d)); const fav = await image(FAV + '/s2/favicons?domain=' + encodeURIComponent(d) + '&sz=128', 'Small site icon for ' + d, 'Site icon', 5); if (fav) all.push(fav); }
    const seen = new Set(), list = all.filter(c => (seen.has(c.hash) ? false : seen.add(c.hash))).sort((a, b) => a.rank - b.rank || b.size - a.size).slice(0, 4);
    let total = 0; const cands = list.filter(c => (total += c.size) < 2.4e6).map(c => ({ source: c.source, label: c.label, contentType: c.contentType, dataUrl: c.dataUrl }));
    return { candidates: cands, domains, notes };
  }
  return { search, publicIp, get, sniff, domainsFromData };
};
