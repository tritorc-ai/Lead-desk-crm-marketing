/* Event & webinar prospects (pre-CRM): API. Loaded by server.js; keeps its own data files (prospects.json, events.json, pmasters.json). */
'use strict';
const crypto = require('crypto');

module.exports = function (ctx) {
  const { store, save, send, readBody, err, need, CRM, saveLead, backupNow, media } = ctx;
  const P = require('./public/prospects-shared.js');
  const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  store.prospects = store.prospects || {}; store.events = store.events || {}; store.pmasters = store.pmasters || {};
  const DEF = {
    'Follow-up Owner': [], 'Captured By': [], 'Event Type': ['Exhibition', 'Webinar', 'In-person visit', 'Conference', 'Roadshow', 'Other'], 'Event Status': ['Planned', 'Done', 'Cancelled'],
    'Tool Make': ['Enerpac', 'Hytorc', 'ITH', 'Powermaster', 'Torcstark', 'Plarad', 'SPX Flow', 'Others', 'None yet'],
    'Not Interested Reason': ['No requirement now', 'Not the decision maker', 'Already buys from another supplier', 'Student or individual', 'Price', 'Other'],
  };
  Object.keys(DEF).forEach(k => { if (!store.pmasters[k]) store.pmasters[k] = DEF[k].slice(); });
  if (!store.pmasters['Event Type'].includes('In-person visit')) { store.pmasters['Event Type'].push('In-person visit'); save('pmasters'); } // upgrade: visits are a third source
  let rev = 0; const deleted = [], seq = {};
  const isPower = u => u.role === 'admin' || u.role === 'marketing';
  const canA = u => ['admin', 'marketing', 'events'].includes(u.role), canB = u => canA(u) || u.role === 'sales';
  const evByName = n => Object.values(store.events).find(e => CRM.nzs(e.Name) === CRM.nzs(n));

  function coerce(f, v) {
    switch (f.t) {
      case 'n': return CRM.num(v);
      case 'm': return CRM.joinMulti(CRM.splitMulti(v));
      case 'b': return v === true || /^(true|yes|1|y)$/i.test(String(v));
      case 'd': return CRM.ymd(v);
      default: return v == null ? '' : String(v).trim();
    }
  }
  function rebuildSeq() { Object.keys(seq).forEach(k => delete seq[k]); for (const p of Object.values(store.prospects)) { const m = /^(.+\/\d\d-\d\d\/)(\d+)$/.exec(p['Prospect No'] || ''); if (m) seq[m[1]] = Math.max(seq[m[1]] || 0, +m[2]); } }
  function nextNo(date) { const key = 'PR/' + CRM.fyShort(CRM.fyOf(date)) + '/'; seq[key] = (seq[key] || 0) + 1; return key + String(seq[key]).padStart(4, '0'); }

  // ---- which of these people are already in the Marketing CRM? (same email, same company name, or same company e-mail domain)
  function crmIndex() {
    const byEmail = new Map(), byCo = new Map(), byDom = new Map(), add = (m, k, l) => { if (!m.has(k)) m.set(k, []); m.get(k).push(l); };
    for (const l of Object.values(store.leads)) {
      const e = String(l.Email || '').trim().toLowerCase(); if (e) add(byEmail, e, l);
      const c = P.normCompany(l['Company Name']); if (c) add(byCo, c, l);
      const d = P.corpDomain(e); if (d) add(byDom, d, l);
    }
    return { byEmail, byCo, byDom };
  }
  function known(p, idx) {
    const s = new Map(), put = a => (a || []).forEach(l => s.set(l.id, l));
    const e = String(p.Email || '').trim().toLowerCase(); if (e) put(idx.byEmail.get(e));
    const c = P.normCompany(p['Company Name']); if (c) put(idx.byCo.get(c));
    const d = P.corpDomain(e); if (d) put(idx.byDom.get(d));
    const arr = [...s.values()].sort((a, b) => (a.Date < b.Date ? 1 : -1));
    return { n: arr.length, no: arr[0] ? arr[0]['Lead No'] : '', list: arr };
  }
  function rememberOpen(p) {
    P.FIELDS.forEach(f => {
      if (!f.open || !p[f.k]) return;
      const list = f.list === 'Country' ? store.masters.lists.Country : store.pmasters[f.list]; if (!list) return;
      if (!list.some(x => CRM.nzs(x) === CRM.nzs(p[f.k]))) { list.push(String(p[f.k]).trim()); save(f.list === 'Country' ? 'masters' : 'pmasters'); }
    });
  }
  const touch = (p, u) => { p._by = u.id; p._at = new Date().toISOString(); p._rev = ++rev; };

  // ---- one prospect: create / change
  function saveProspect(u, inc, isNew, idx) {
    const prevRec = isNew ? null : store.prospects[inc.id];
    if (!isNew && !prevRec) throw err(404, 'Prospect not found');
    need(u, canB(u), 'Read-only user'); if (isNew) need(u, canA(u), 'Only the events, marketing and admin teams can add prospects');
    const allowed = new Set(canA(u) ? [...P.GROUP.A, ...P.GROUP.B] : P.GROUP.B), p = prevRec ? JSON.parse(JSON.stringify(prevRec)) : { id: newId(), Log: [] }, ignored = [];
    if (!prevRec) P.FIELDS.forEach(f => { if (f.t !== 'a') p[f.k] = f.t === 'b' ? false : ''; });
    for (const k of Object.keys(inc)) {
      if (k === 'id' || k[0] === '_' || k === 'Log') continue; const f = P.FMAP[k]; if (!f || f.t === 'a' || f.ro) continue;
      if (!allowed.has(k)) { if (String(inc[k] ?? '') !== String(prevRec ? prevRec[k] ?? '' : '')) ignored.push(k); continue; }
      p[k] = coerce(f, inc[k]);
    }
    const ev = p.Event ? evByName(p.Event) : null;
    if (!ev) throw err(400, 'Choose the event or webinar from the list (add it first under the Events tab).');
    p.Event = ev.Name; p['Event Id'] = ev.id; p['Source Type'] = ev.Type;
    p['Contact No'] = P.cleanPhone(p['Contact No']);
    if (!p.Country) { const g = P.guessCountry(p); if (g) { p.Country = g; p['Country Guessed'] = true; } } else if (prevRec && inc.Country !== undefined && inc.Country !== prevRec.Country) p['Country Guessed'] = false;
    P.derive(p);
    if (!p['Captured On']) throw err(400, 'Captured On date is required (use the date picker)');
    if (!p.Name && !p['Company Name'] && !p.Email) throw err(400, 'Enter at least a name, a company or an email');
    const stageSet = inc.Stage && (!prevRec || inc.Stage !== prevRec.Stage); if (!stageSet) P.autoStage(p);
    if (stageSet && p.Stage === 'RFQ received' && !p['RFQ Lead Id']) throw err(409, 'An RFQ has to be created in the Marketing CRM first: use "Convert to RFQ". The stage then changes by itself.');
    const k = known(p, idx || crmIndex()); p['Known In CRM'] = k.n; p['Known Lead No'] = k.no;
    let warn = [];
    if (isNew) {
      p['Prospect No'] = nextNo(p['Captured On']);
      const em = p.Email.toLowerCase(), ph = P.digits(p['Contact No']).slice(-9);
      const dup = Object.values(store.prospects).find(x => x['Event Id'] === ev.id && ((em && String(x.Email).toLowerCase() === em) || (ph.length >= 8 && P.digits(x['Contact No']).slice(-9) === ph)));
      if (dup) warn.push('A prospect with the same ' + (em && String(dup.Email).toLowerCase() === em ? 'email' : 'phone number') + ' is already in this event (' + dup['Prospect No'] + ').');
    }
    touch(p, u); store.prospects[p.id] = p; save('prospects'); rememberOpen(p);
    return { prospect: p, warn, ignored };
  }
  function addActivity(u, b) {
    const p = store.prospects[b.id]; if (!p) throw err(404, 'Prospect not found'); need(u, canB(u), 'Read-only user');
    const type = P.TYPES.includes(b.type) ? b.type : ''; if (!type) throw err(400, 'Choose the type of contact (call, email …)');
    const outcome = P.OUTCOMES[type].includes(b.outcome) ? b.outcome : ''; if (!outcome) throw err(400, 'Choose the outcome');
    const a = { on: CRM.ymd(b.on) || today(), at: new Date().toISOString(), by: u.id, type, outcome, note: String(b.note || '').trim().slice(0, 2000) };
    p.Log.push(a); P.applyActivity(p, a);
    if (b.next !== undefined) p['Next Follow-up'] = CRM.ymd(b.next);
    if (b.stage && P.STAGES.includes(b.stage)) p.Stage = b.stage; else P.autoStage(p);
    P.derive(p); touch(p, u); save('prospects'); return p;
  }
  // ---- hand over to the Marketing CRM: an RFQ is a lead
  async function convert(u, b) {
    need(u, canA(u), 'Only the events, marketing and admin teams can convert a prospect');
    const p = store.prospects[b.id]; if (!p) throw err(404, 'Prospect not found');
    if (p['RFQ Lead Id'] && store.leads[p['RFQ Lead Id']]) throw err(409, 'This prospect was already converted: ' + p['RFQ Lead No']);
    const ev = store.events[p['Event Id']] || {}; let lead, date, warn = [], created = true;
    if (b.linkLeadId) { // the RFQ is already in the Marketing CRM (marketing entered it): link instead of creating a second one
      lead = store.leads[b.linkLeadId]; if (!lead) throw err(404, 'That lead no longer exists');
      const other = Object.values(store.prospects).find(x => x.id !== p.id && x['RFQ Lead Id'] === lead.id); if (other) throw err(409, 'That lead is already linked to prospect ' + other['Prospect No']);
      date = lead.Date; created = false;
    } else {
      date = CRM.ymd(b.date) || today();
      const req = String(b.requirement || p.Requirement || p.Interest || '').trim();
      const incoming = {
        entity: b.entity === 'Ozat' ? 'Ozat' : 'Tritorc', Date: date, Name: p.Name, Designation: p.Designation, 'Contact No': p['Contact No'], Email: p.Email, 'Company Name': p['Company Name'] || p.Name,
        Country: p.Country, Location: p.Location, 'Industry Type': p.Sector, 'Customer Type': p['Customer Type'], Source: p['Source Type'] || 'Event', 'Source Medium': 'Event', 'Created By': u.name || u.id,
        Requirement: (req ? req + '\n\n' : '') + '(From ' + (p['Source Type'] || 'event') + ': ' + (ev.Name || p.Event) + ', prospect ' + p['Prospect No'] + ')',
      };
      ['Company Size', 'Possible Distributor', 'Other Verticals', 'Worth Doing Business With', 'Key Account Name', 'Purchase Timeline', 'Visit Status', 'Visit Date', 'Who Goes', 'Visit Purpose', 'Visit Outcome'].forEach(k => { if (p[k]) incoming[k] = p[k]; });
      const sm = store.masters.lists['Source Medium']; if (sm && !sm.some(x => CRM.nzs(x) === 'event')) { sm.push('Event'); save('masters'); }
      const r = await saveLead(Object.assign({}, u, { role: 'marketing' }), incoming, true); // the lead is created as marketing would
      lead = r.lead; warn = r.warn || [];
    }
    if (media) media.copyPhoto('prospect', p.id, 'lead', lead.id); // the business card / photo follows the prospect into the lead
    Object.assign(p, { 'RFQ Received': true, 'RFQ Date': date, 'RFQ Lead No': lead['Lead No'], 'RFQ Lead Id': lead.id, Stage: 'RFQ received' });
    p.Log.push({ on: today(), at: new Date().toISOString(), by: u.id, type: 'Other', outcome: 'Note', note: (created ? 'Converted to RFQ: Marketing CRM lead ' : 'Linked to the existing Marketing CRM lead ') + lead['Lead No'] });
    P.derive(p); touch(p, u); save('prospects');
    return { prospect: p, lead: { id: lead.id, no: lead['Lead No'] }, created, warn };
  }
  function saveEvent(u, inc) {
    need(u, canA(u), 'Only the events, marketing and admin teams can edit events');
    const prevRec = inc.id ? store.events[inc.id] : null; if (inc.id && !prevRec) throw err(404, 'Event not found');
    const e = prevRec ? Object.assign({}, prevRec) : { id: newId() };
    P.EFIELDS.forEach(f => { if (inc[f.k] !== undefined) e[f.k] = coerce(f, inc[f.k]); else if (!prevRec) e[f.k] = f.t === 'n' ? '' : ''; });
    if (Array.isArray(inc.Costs)) { // itemised costs: heading, cost per unit, quantity, GST %; the event's Cost becomes their total incl. GST
      const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; }, r2 = n => Math.round(n * 100) / 100;
      e.Costs = inc.Costs.slice(0, 60).map(c => ({ h: String(c.h || '').trim().slice(0, 120), u: num(c.u), q: num(c.q), g: Math.max(0, Math.min(100, num(c.g))) }))
        .filter(c => c.h || c.u || c.q).map(c => Object.assign(c, { b: r2(c.u * c.q), t: r2(c.u * c.q * (1 + c.g / 100)) }));
      if (e.Costs.length) { e['Cost Base'] = r2(e.Costs.reduce((a, c) => a + c.b, 0)); e.Cost = r2(e.Costs.reduce((a, c) => a + c.t, 0)); e['Cost GST'] = r2(e.Cost - e['Cost Base']); }
      else { e['Cost Base'] = e['Cost GST'] = ''; }
    }
    if (!e.Name) throw err(400, 'The event needs a name'); if (!e.Type) throw err(400, 'Choose the type (Exhibition, Webinar …)');
    const same = evByName(e.Name); if (same && same.id !== e.id) throw err(400, 'There is already an event called "' + same.Name + '"');
    e.FY = CRM.fyOf(e['Start Date']); e._at = new Date().toISOString(); e._by = u.id;
    if (prevRec && (prevRec.Name !== e.Name || prevRec.Type !== e.Type)) for (const p of Object.values(store.prospects)) if (p['Event Id'] === e.id) { p.Event = e.Name; p['Source Type'] = e.Type; p._rev = ++rev; }
    store.events[e.id] = e; save('events'); save('prospects');
    const sel = store.pmasters['Event Type']; if (!sel.some(x => CRM.nzs(x) === CRM.nzs(e.Type))) { sel.push(e.Type); save('pmasters'); }
    return e;
  }

  // ---- reading the people sheets (Excel or CSV), one event or webinar per sheet
  const nz = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const SIMPLE = { companyname: 'Company Name', company: 'Company Name', organisation: 'Company Name', organization: 'Company Name', name: 'Name', username: 'Name', usernameoriginalname: 'Name', contactname: 'Name', fullname: 'Name', email: 'Email', emailid: 'Email', emailaddress: 'Email', contactno: 'Contact No', phone: 'Contact No', phonenumber: 'Contact No', mobile: 'Contact No', mobileno: 'Contact No', country: 'Country', countryregion: 'Country', location: 'Location', city: 'Location', sector: 'Sector', industry: 'Sector', comment: 'Comment', comments: 'Comment', remarks: 'Comment', designation: 'Designation', jobtitle: 'Designation', title: 'Designation', quotationsent: 'Quotation Sent', revenuegenerated: 'Revenue Generated' };
  const GROUPED = { 'callingsuccess|called': 'Called', 'callingsuccess|answered': 'Answered', 'mailingsuccess|sent': 'Mail Sent', 'mailingsuccess|readopened': 'Mail Opened', 'meetingsset|time': 'Meeting On', 'meetingsset|locationlink': 'Meeting Location/Link', 'onsitebookingandsales|revenue': 'Onsite Revenue' };
  const SUBS = new Set(['called', 'answered', 'sent', 'readopened', 'time', 'locationlink', 'revenue']);
  const EXIST_RX = /(already|exsiting|existing|exisiting)[a-z ]*customer/i; // comments in the sheets say "Exsiting Customer", "ALready exisiting customer" ...
  const GENERIC_SHEET = /^(sheet|tab|page)\s*\d*$/i;
  const cell = v => (v == null ? '' : v instanceof Date ? CRM.ymd(v) : String(v).replace(/^\uFEFF/, '').trim());
  const truthy = v => v === true || /^(true|yes|y|1|✓|x)$/i.test(String(v).trim());

  function parseWorkbook(buf, filename) {
    const XLSX = require('./public/vendor/xlsx.full.min.js'), wb = XLSX.read(buf, { type: 'buffer', cellDates: true, raw: !(buf[0] === 0x50 && buf[1] === 0x4b) }), out = []; // CSV text is kept as typed (+971…, 0552…); only real .xlsx files carry typed cells
    wb.SheetNames.forEach((sn, si) => {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' }).map(r => r.map(c => (typeof c === 'string' ? cell(c) : c)));
      const known = r => r.map(c => nz(cell(c))).filter(h => SIMPLE[h] || h === 'srno' || h === 'sno').length;
      const hi = rows.slice(0, 6).findIndex(r => known(r) >= 3); if (hi < 0) return;
      const h1 = rows[hi], sub = rows[hi + 1] && rows[hi + 1].some(c => SUBS.has(nz(cell(c)))) ? rows[hi + 1] : null, cols = [], unmapped = []; let parent = '';
      h1.forEach((h, i) => {
        const t = nz(cell(h)); if (t) parent = t; const s = sub ? nz(cell(sub[i])) : '';
        let target = ''; if (s && SUBS.has(s)) target = GROUPED[parent + '|' + s] || ''; else if (t) target = SIMPLE[t] || '';
        if (target) { cols.push([i, target]); return; }
        const lab = s ? cell(sub[i]) : cell(h), isGroup = !s && ['callingsuccess', 'mailingsuccess', 'meetingsset', 'onsitebookingandsales'].includes(t);
        if (lab && !isGroup && t !== 'srno' && t !== 'sno' && i > 0) unmapped.push(lab);
      });
      let evName = cell(h1[0]); if (!evName || SIMPLE[nz(evName)] || nz(evName) === 'srno' || nz(evName) === 'sno') evName = '';
      if (!evName && !GENERIC_SHEET.test(sn)) evName = sn;
      if (!evName) evName = String(filename || '').replace(/\.[a-z0-9]+$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
      const people = []; let blank = 0, totals = 0, flagCount = {};
      for (let r = hi + (sub ? 2 : 1); r < rows.length; r++) {
        const row = rows[r], p = {}; let any = false;
        for (const [i, t] of cols) {
          const v = row[i]; if (v === '' || v == null) continue;
          if (['Called', 'Answered', 'Mail Sent', 'Mail Opened'].includes(t)) { p[t] = truthy(v); continue; }
          if (t === 'Quotation Sent') { const n = CRM.num(v); if (n !== '' && n > 0) { p['Quotation Sent'] = true; p['Quotation Value'] = n; } else if (truthy(v)) p['Quotation Sent'] = true; continue; }
          if (t === 'Revenue Generated' || t === 'Onsite Revenue') { const n = CRM.num(v); if (n !== '' && n > 0) p[t] = n; continue; }
          if (t === 'Meeting On') { const d = CRM.ymd(v); if (d) p['Meeting On'] = d; else p._meetingText = cell(v); continue; }
          p[t] = cell(v); if (p[t]) any = true;
        }
        if (/^total/i.test(cell(row[0])) || /^total/i.test(p.Name || '')) { totals++; continue; }
        if (!p.Name && !p['Company Name'] && !p.Email && !p['Contact No']) { blank++; continue; }
        if (p._meetingText) { p['Meeting Set'] = true; p['Meeting Location/Link'] = p['Meeting Location/Link'] || ''; p.Comment = ((p.Comment ? p.Comment + ' | ' : '') + 'Meeting: ' + p._meetingText); delete p._meetingText; }
        if (p['Meeting On'] || p['Meeting Location/Link']) p['Meeting Set'] = true;
        ['Called', 'Answered', 'Mail Sent', 'Mail Opened', 'Meeting Set', 'Quotation Sent'].forEach(k => { if (p[k]) flagCount[k] = (flagCount[k] || 0) + 1; });
        people.push(p);
      }
      out.push({ sheetName: sn, index: si, eventName: evName, eventType: /webinar/i.test(evName + ' ' + sn + ' ' + filename) ? 'Webinar' : 'Exhibition', people, blank, totals, flags: flagCount, unmapped: [...new Set(unmapped)].slice(0, 12) });
    });
    return out;
  }
  const IMPORTS = new Map();
  const dupKey = p => { const e = String(p.Email || '').trim().toLowerCase(); return e ? 'e|' + e : 'n|' + P.digits(p['Contact No']).slice(-9) + '|' + CRM.nzs(p.Name); };
  function previewImport(buf, filename) {
    const sheets = parseWorkbook(buf, filename); if (!sheets.length) throw err(400, 'No sheet with Name / Email / Company columns was found in this file');
    const idx = crmIndex(), resp = [];
    sheets.forEach(s => {
      const ev = evByName(s.eventName), have = new Set(); if (ev) Object.values(store.prospects).forEach(p => { if (p['Event Id'] === ev.id) have.add(dupKey(p)); });
      const seen = new Set(); let dupFile = 0, dupExisting = 0, guess = 0, filled = 0, knownN = 0, existingCust = 0;
      s.people.forEach(p => {
        const k = dupKey(p); if (have.has(k)) { dupExisting++; p._dup = 'existing'; } else if (seen.has(k)) { dupFile++; p._dup = 'file'; } seen.add(k);
        p['Contact No'] = P.cleanPhone(p['Contact No']);
        if (p.Country) filled++; else if (P.guessCountry(p)) guess++;
        if (known(p, idx).n) knownN++; if (EXIST_RX.test(p.Comment || '')) existingCust++;
      });
      resp.push({ index: s.index, sheetName: s.sheetName, eventName: s.eventName, eventType: ev ? ev.Type : s.eventType, existingEventId: ev ? ev.id : '', people: s.people.length, blank: s.blank, totals: s.totals, flags: s.flags, unmapped: s.unmapped, dupFile, dupExisting, countryFilled: filled, countryGuessable: guess, knownInCrm: knownN, existingCustomers: existingCust, sample: s.people.slice(0, 4).map(p => [p.Name, p['Company Name'], p.Email].filter(Boolean).join(' · ')) });
    });
    const id = crypto.randomBytes(8).toString('hex'); IMPORTS.set(id, { sheets, at: Date.now(), filename });
    for (const [k, v] of IMPORTS) if (Date.now() - v.at > 30 * 60e3) IMPORTS.delete(k);
    return { importId: id, filename, sheets: resp };
  }
  function commitImport(u, b) {
    need(u, canA(u), 'Only the events, marketing and admin teams can import');
    const imp = IMPORTS.get(b.importId); if (!imp) throw err(400, 'The upload expired - choose the file again');
    if (backupNow) backupNow('before-import-' + new Date().toISOString().replace(/[:.]/g, '-'), 'pros');
    const chosen = new Map((b.sheets || []).map(s => [s.index, s])), res = { events: 0, added: 0, updated: 0, skipped: 0, perEvent: [] }, idx = crmIndex();
    for (const s of imp.sheets) {
      const c = chosen.get(s.index); if (!c || !c.include) continue;
      let ev = c.event && c.event.id ? store.events[c.event.id] : evByName((c.event && c.event.Name) || s.eventName);
      if (!ev) { ev = saveEvent(u, Object.assign({ Name: s.eventName, Type: s.eventType, Status: 'Done' }, c.event || {})); res.events++; }
      const have = new Map(); Object.values(store.prospects).forEach(p => { if (p['Event Id'] === ev.id) have.set(dupKey(p), p); });
      let added = 0, upd = 0, skip = 0;
      for (const row of s.people) {
        const k = dupKey(row), ex = have.get(k);
        if (ex) { if (b.mode === 'update') { Object.keys(row).forEach(f => { if (P.FMAP[f] && P.FMAP[f].t !== 'a' && row[f] !== '' && row[f] != null) ex[f] = row[f]; }); P.derive(ex); P.autoStage(ex); touch(ex, u); upd++; } else skip++; continue; }
        if (row._dup === 'file') { skip++; continue; }
        const p = { id: newId(), Log: [] }; P.FIELDS.forEach(f => { if (f.t !== 'a') p[f.k] = f.t === 'b' ? false : ''; });
        Object.keys(row).forEach(f => { if (P.FMAP[f] && P.FMAP[f].t !== 'a') p[f] = row[f]; });
        p.Event = ev.Name; p['Event Id'] = ev.id; p['Source Type'] = ev.Type; p['Captured On'] = CRM.ymd(c.capturedOn) || ev['Start Date'] || today(); p['Captured By'] = p['Captured By'] || '';
        if (!p.Country) { const g = P.guessCountry(p); if (g) { p.Country = g; p['Country Guessed'] = true; } }
        if (EXIST_RX.test(p.Comment || '')) p['Existing Customer'] = 'Yes';
        P.derive(p); P.autoStage(p); const kn = known(p, idx); p['Known In CRM'] = kn.n; p['Known Lead No'] = kn.no;
        p['Prospect No'] = nextNo(p['Captured On']); touch(p, { id: u.id + ' (import)' }); store.prospects[p.id] = p; have.set(k, p); added++;
      }
      res.added += added; res.updated += upd; res.skipped += skip; res.perEvent.push({ event: ev.Name, added, updated: upd, skipped: skip });
    }
    IMPORTS.delete(b.importId); save('prospects'); save('events'); if (backupNow) backupNow(undefined, 'pros'); // today's copy exists from the first import on
    return res;
  }

  function mastersOut() {
    const m = store.masters.lists, pm = store.pmasters;
    return {
      lists: Object.assign({}, pm, { Stage: P.STAGES, Priority: ['Hot', 'Warm', 'Cold'], 'Yes/No': ['Yes', 'No'], 'Yes/No/Not sure': ['Yes', 'No', 'Not sure'], 'Project In Hand': ['Yes', 'Bidding / tendering', 'No', 'Not sure'], 'Buy Rent Service': ['Buy', 'Rent', 'Service by us', 'Not decided'], 'Budget Status': ['Approved', 'In approval', 'Not yet', 'Unknown'], Country: m.Country, Sector: m['Industry Type'], 'Customer Type': m['Customer Type'], 'Activity Type': P.TYPES, Team: m.Team, 'Company Size': m['Company Size'], 'Possible Distributor': m['Possible Distributor'], 'Other Verticals': m['Other Verticals'], 'Worth Doing Business With': m['Worth Doing Business With'], 'Purchase Timeline': m['Purchase Timeline'], 'Visit Status': m['Visit Status'] }),
      outcomes: P.OUTCOMES, rank: P.RANK, active: P.ACTIVE,
      ...(ctx.emailMasters ? ctx.emailMasters() : {}), // e-mail templates, salesperson records and their contacts (shared with the Marketing CRM) for the prospect form's Emails tab
    };
  }
  const links = () => { const o = {}; for (const p of Object.values(store.prospects)) if (p['RFQ Lead Id']) { const l = store.leads[p['RFQ Lead Id']]; o[p.id] = l ? { no: l['Lead No'], id: l.id, disposition: l.Disposition || '', quote: +l['Quote Value INR'] || 0, revenue: +l['Revenue INR'] || 0, exists: true } : { no: p['RFQ Lead No'], exists: false }; } return o; };

  async function handle(req, res, url, u) {
    const p = url.pathname, m = req.method, q = url.searchParams;
    const json = async (limit = 5e6) => { const b = await readBody(req, limit); try { return JSON.parse(b.toString() || '{}'); } catch (e) { throw err(400, 'Bad request'); } };
    if (p === '/api/p/me' && m === 'GET') return send(req, res, 200, { masters: mastersOut(), events: Object.values(store.events), rev, links: links() });
    if (p === '/api/p/prospects' && m === 'GET') return send(req, res, 200, Object.values(store.prospects));
    if (p === '/api/p/sync' && m === 'GET') {
      const since = +q.get('since') || 0, ps = []; for (const x of Object.values(store.prospects)) if (x._rev > since) ps.push(x);
      return send(req, res, 200, { rev, count: Object.keys(store.prospects).length, prospects: ps, deleted: deleted.filter(d => d.rev > since).map(d => d.id), events: Object.values(store.events), links: links(), masters: mastersOut() });
    }
    if (p === '/api/p/links' && m === 'GET') return send(req, res, 200, links());
    if (p === '/api/p/matches' && m === 'GET') { // leads already in the Marketing CRM for this prospect (same email, company or company domain)
      const x = store.prospects[q.get('id')]; if (!x) throw err(404, 'Prospect not found'); const taken = new Set(Object.values(store.prospects).map(y => y['RFQ Lead Id']).filter(Boolean));
      return send(req, res, 200, { leads: known(x, crmIndex()).list.slice(0, 8).map(l => ({ id: l.id, no: l['Lead No'], date: l.Date, company: l['Company Name'], name: l.Name, disposition: l.Disposition || '', requirement: String(l.Requirement || '').slice(0, 140), taken: taken.has(l.id) })) });
    }
    if (p === '/api/p/prospects' && m === 'POST') { const j = await json(); return send(req, res, 200, saveProspect(u, j.prospect || {}, !j.prospect || !j.prospect.id)); }
    if (p === '/api/p/prospects/patch' && m === 'POST') { const j = await json(); return send(req, res, 200, saveProspect(u, Object.assign({}, j.changes, { id: j.id }), false)); }
    if (p === '/api/p/activity' && m === 'POST') { const j = await json(); return send(req, res, 200, { prospect: addActivity(u, j) }); }
    if (p === '/api/p/activity' && m === 'DELETE') {
      const j = await json(); const x = store.prospects[j.id]; if (!x) throw err(404, 'Prospect not found'); need(u, canA(u), 'Only the events, marketing and admin teams can remove a log entry');
      if (!(j.index >= 0 && j.index < x.Log.length)) throw err(400, 'No such entry'); x.Log.splice(j.index, 1); P.derive(x); touch(x, u); save('prospects'); return send(req, res, 200, { prospect: x });
    }
    if (p === '/api/p/convert' && m === 'POST') return send(req, res, 200, await convert(u, await json()));
    if (p === '/api/p/prospects' && m === 'DELETE') {
      need(u, isPower(u), 'Only admin and marketing users can delete prospects'); const j = await json(); let n = 0;
      (j.ids || []).forEach(id => { if (store.prospects[id]) { delete store.prospects[id]; if (media) media.forget('prospect', id); deleted.push({ id, rev: ++rev }); n++; } });
      if (deleted.length > 5000) deleted.splice(0, deleted.length - 5000); save('prospects'); return send(req, res, 200, { deleted: n });
    }
    if (p === '/api/p/events' && m === 'GET') return send(req, res, 200, Object.values(store.events));
    if (p === '/api/p/events' && m === 'POST') { const j = await json(); return send(req, res, 200, { event: saveEvent(u, j.event || {}) }); }
    if (p === '/api/p/events' && m === 'DELETE') {
      need(u, isPower(u), 'Only admin and marketing users can delete events'); const j = await json(); const e = store.events[j.id]; if (!e) throw err(404, 'Event not found');
      const n = Object.values(store.prospects).filter(x => x['Event Id'] === e.id).length; if (n) throw err(400, 'This event still has ' + n + ' prospects. Delete or move them first.');
      delete store.events[j.id]; save('events'); return send(req, res, 200, { ok: 1 });
    }
    if (p === '/api/p/recheck' && m === 'POST') {
      need(u, canA(u), 'Not allowed'); const idx = crmIndex(); let n = 0;
      for (const x of Object.values(store.prospects)) { const k = known(x, idx); if (k.n !== x['Known In CRM'] || k.no !== x['Known Lead No']) { x['Known In CRM'] = k.n; x['Known Lead No'] = k.no; x._rev = ++rev; n++; } }
      if (n) save('prospects'); return send(req, res, 200, { changed: n });
    }
    if (p === '/api/p/list' && m === 'PUT') {
      need(u, isPower(u), 'Only admin and marketing users can edit these lists'); const j = await json(); if (!j.name || !(j.name in DEF)) throw err(400, 'Unknown list');
      store.pmasters[j.name] = [...new Set((j.values || []).map(x => String(x).trim()).filter(Boolean))]; save('pmasters'); return send(req, res, 200, { masters: mastersOut() });
    }
    if (p === '/api/p/import/preview' && m === 'POST') {
      need(u, canA(u), 'Only the events, marketing and admin teams can import'); const buf = await readBody(req, 80e6); if (buf.length < 20) throw err(400, 'No file received');
      let r; try { r = previewImport(buf, decodeURIComponent(req.headers['x-filename'] || '')); } catch (e) { if (e.status) throw e; throw err(400, 'Could not read this file: ' + e.message); }
      return send(req, res, 200, r);
    }
    if (p === '/api/p/import/commit' && m === 'POST') return send(req, res, 200, commitImport(u, await json()));
    throw err(404, 'Not found');
  }
  function boot() {
    for (const p of Object.values(store.prospects)) { if (!Array.isArray(p.Log)) p.Log = []; P.derive(p); if (p._rev > rev) rev = p._rev; }
    rebuildSeq();
    if (!Object.values(store.events).some(e => e.Type === 'In-person visit')) { // a standing "event" that in-person visits are filed under
      const id = newId(); store.events[id] = { id, Name: 'In-person visits', Type: 'In-person visit', Status: 'Done', FY: '', 'Start Date': '', 'End Date': '', City: '', Country: '', 'Venue / Platform': '', Team: '', Cost: '', Notes: 'Prospects met on sales visits (not at an event). Add more of these if you want to separate them, for example by region.', _at: new Date().toISOString(), _by: 'system' }; save('events');
    }
  }
  return { handle, boot, counts: () => ({ prospects: Object.keys(store.prospects).length, events: Object.keys(store.events).length }) };
};
