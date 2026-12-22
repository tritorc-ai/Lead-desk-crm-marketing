/* Shared by server.js (require) and the browser (<script>). One schema, one set of calculations. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CRM = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const FYMON = [4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3]; // financial-year order (April - March)
  const pad = n => String(n).padStart(2, '0');
  const ENTITIES = ['Tritorc', 'Ozat'];

  // ------------------------------------------------------------------ schema
  // g: 'A' = lead details (marketing, set before handover)   'B' = sales follow-up (after handover)
  // t: t text | x long text | d date | b yes/no tick | n number | s dropdown | m multi-select dropdown | a calculated
  const F = (k, t, g, sec, o) => Object.assign({ k, t, g, sec }, o || {});
  const FIELDS = [
    F('Date', 'd', 'A', 'Lead', { req: 1 }),
    F('Name', 't', 'A', 'Lead'),
    F('Designation', 't', 'A', 'Lead'),
    F('Department', 't', 'A', 'Lead'),
    F('Contact No', 't', 'A', 'Lead'),
    F('Phone Verified', 'b', 'A', 'Lead'),
    F('Email', 't', 'A', 'Lead'),
    F('Email Verified', 'b', 'A', 'Lead'),
    F('Industry Type', 's', 'A', 'Company', { list: 'Industry Type' }),
    F('Customer Type', 's', 'A', 'Company', { list: 'Customer Type' }),
    F('URL', 't', 'A', 'Company'),
    F('LinkedIn URL', 't', 'A', 'Company'),
    F('Google Ad Keywords', 't', 'A', 'Source'),
    F('Ad Campaign ID', 't', 'A', 'Source'),
    F('Company Name', 't', 'A', 'Company', { req: 1 }),
    F('ABC Lead Qualification', 's', 'A', 'Company', { list: 'ABC Lead Qualification' }),
    F('Customer Lifetime Value', 'm', 'A', 'Company', { list: 'Customer Lifetime Value' }),
    F('Govt / Non-Govt / Hybrid', 's', 'A', 'Company', { list: 'Govt / Non-Govt / Hybrid' }),
    F('Location', 'x', 'A', 'Company'),
    F('Country', 's', 'A', 'Company', { list: 'Country', open: 1 }),
    F('India State', 's', 'A', 'Company', { list: 'India State' }),
    F('Requirement', 'x', 'A', 'Requirement'),
    F('Main Category', 's', 'A', 'Requirement', { list: 'Main Category', casc: 'main' }),
    F('Product Category', 's', 'A', 'Requirement', { list: 'Product Category', casc: 'cat' }),
    F('Product Name', 's', 'A', 'Requirement', { list: 'Product Name', casc: 'name' }),
    F('Product/Service', 'm', 'A', 'Requirement', { list: 'Product/Service' }),
    F('Created By', 's', 'A', 'Source', { list: 'Created By', open: 1 }),
    F('Source', 's', 'A', 'Source', { list: 'Source', open: 1 }),
    F('Lead Type', 's', 'A', 'Source', { list: 'Lead Type' }),
    F('Source Medium', 's', 'A', 'Source', { list: 'Source Medium' }),
    F('Salesperson', 's', 'A', 'Handover to sales', { list: 'Salesperson', open: 1 }),
    F('Team Manager', 's', 'A', 'Handover to sales', { list: 'Team Manager', open: 1 }),
    F('Team', 's', 'A', 'Handover to sales', { list: 'Team', open: 1 }),
    F('Salesperson Phone', 't', 'A', 'Handover to sales'),
    F('Salesperson Email', 't', 'A', 'Handover to sales'),
    F('ERP/CRM Ref No', 't', 'A', 'Handover to sales'),
    F('Customer Ref No', 't', 'A', 'Handover to sales'),
    // ---- after handover: sales follow-up
    F('Status/Statement', 'x', 'B', 'Status'),
    F('Disposition', 's', 'B', 'Status', { list: 'Disposition' }),
    F('Rejected Reason', 'm', 'B', 'Status', { list: 'Rejected Reason' }),
    F('Whether Ongoing', 's', 'B', 'Status', { list: 'Yes/No' }),
    F('Existing Customer', 's', 'B', 'Status', { list: 'Yes/No' }),
    F('Deal No', 't', 'B', 'Status'),
    F('Quotation No', 't', 'B', 'Quotation'),
    F('Quotation Value', 'n', 'B', 'Quotation', { fxv: 'Quote' }),
    F('Currency 1', 's', 'B', 'Quotation', { list: 'Currency', fxc: 'Quote' }),
    F('Quote FX Rate', 'n', 'B', 'Quotation', { hide: 1, fxr: 'Quote' }),
    F('Quote Value INR', 'a', 'B', 'Quotation'),
    F('Quotation Sent Date', 'd', 'B', 'Quotation', { fxd: 'Quote' }),
    F('Time to Send Quotation', 'a', 'B', 'Quotation'),
    F('Conversion Date', 'd', 'B', 'Order'),
    F('PO No', 't', 'B', 'Order'),
    F('Sales Order No', 't', 'B', 'Order'),
    F('Booking Date', 'd', 'B', 'Order', { fxd: 'Revenue' }),
    F('Conversion Time', 'a', 'B', 'Order'),
    F('Revenue Generated', 'n', 'B', 'Order', { fxv: 'Revenue' }),
    F('Currency 2', 's', 'B', 'Order', { list: 'Currency', fxc: 'Revenue' }),
    F('Revenue FX Rate', 'n', 'B', 'Order', { hide: 1, fxr: 'Revenue' }),
    F('Revenue INR', 'a', 'B', 'Order'),
    F('Delivery Date', 'd', 'B', 'Delivery'),
    F('Delivery Time', 'a', 'B', 'Delivery'),
    F('Lost Disposition After Quotation', 'm', 'B', 'Lost after quotation', { list: 'Lost Reason' }),
    // group C: lead quality, sales visit and follow-through (ideas taken from the Lead Desk screens) - sales and marketing both fill these
    F('Company Size', 's', 'C', 'Lead quality', { list: 'Company Size' }), F('Possible Distributor', 's', 'C', 'Lead quality', { list: 'Possible Distributor' }), F('Other Verticals', 'm', 'C', 'Lead quality', { list: 'Other Verticals' }),
    F('Account Type', 's', 'C', 'Lead quality', { list: 'Account Type' }), F('Province / Region', 't', 'C', 'Lead quality'), F('Worth Doing Business With', 's', 'C', 'Lead quality', { list: 'Worth Doing Business With' }),
    F('Key Account Name', 't', 'C', 'Lead quality'), F('Lead Score', 'a', 'C', 'Lead quality'), F('Lead Grade', 'a', 'C', 'Lead quality'), F('Conversion Probability %', 'a', 'C', 'Lead quality'),
    F('Visit Status', 's', 'C', 'Sales visit', { list: 'Visit Status' }), F('Visit Date', 'd', 'C', 'Sales visit'), F('Who Goes', 't', 'C', 'Sales visit'), F('Visit Purpose', 't', 'C', 'Sales visit'), F('Visit Outcome', 'x', 'C', 'Sales visit'),
    F('Purchase Timeline', 's', 'C', 'Follow-through', { list: 'Purchase Timeline' }), F('Next Follow-up', 'd', 'C', 'Follow-through'), F('Next Action Required', 'x', 'C', 'Follow-through'), F('Depth of Discussion', 'x', 'C', 'Follow-through'),
    F('Salesperson Rating', 's', 'C', 'Follow-through', { list: 'Salesperson Rating' }), F('Expected Value Range', 's', 'C', 'Follow-through', { list: 'Expected Value Range' }),
    F('Lead Opened On', 'd', 'C', 'Follow-through'), F('Days to Open', 'a', 'C', 'Follow-through'),
  ];
  const FMAP = {};
  FIELDS.forEach(f => (FMAP[f.k] = f));
  const GROUP = { A: FIELDS.filter(f => f.g === 'A' && f.t !== 'a').map(f => f.k), B: FIELDS.filter(f => f.g === 'B' && f.t !== 'a').map(f => f.k), C: FIELDS.filter(f => f.g === 'C' && f.t !== 'a').map(f => f.k) };
  // The two currency/INR pairs (matches the Google-Sheet formulas)
  const FX = [
    { p: 'Quote', value: 'Quotation Value', cur: 'Currency 1', date: 'Quotation Sent Date', rate: 'Quote FX Rate', inr: 'Quote Value INR' },
    { p: 'Revenue', value: 'Revenue Generated', cur: 'Currency 2', date: 'Booking Date', rate: 'Revenue FX Rate', inr: 'Revenue INR' },
  ];
  const PEGS = { AED: 3.6725, SAR: 3.75, QAR: 3.64, OMR: 0.3845, BHD: 0.376, JOD: 0.709 }; // units per 1 USD (official pegs)

  // ------------------------------------------------------------------ dates
  const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(s);
  function ymd(v) {
    if (v == null || v === '') return '';
    if (v instanceof Date) {
      if (isNaN(v)) return '';
      const d = new Date(v.getTime() + 12 * 3600e3); // absorbs time-zone drift from the Excel reader
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }
    const s = String(v).trim();
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return chk(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/))) return chk(+m[3], +m[2], +m[1]); // d-m-yyyy
    if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2})$/))) return chk(2000 + +m[3], +m[2], +m[1]); // d-m-yy
    return '';
  }
  function chk(y, mo, d) {
    if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return '';
    const t = new Date(Date.UTC(y, mo - 1, d));
    if (t.getUTCMonth() !== mo - 1) return '';
    return y + '-' + pad(mo) + '-' + pad(d);
  }
  const dayNum = s => (isYmd(s) ? Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5 : NaN);
  function dd(a, b) { const x = dayNum(a), y = dayNum(b); return isNaN(x) || isNaN(y) || y < x ? '' : Math.round(y - x); }
  const fyOf = s => { if (!isYmd(s)) return ''; const y = +s.slice(0, 4), m = +s.slice(5, 7); const a = m >= 4 ? y : y - 1; return a + '-' + String(a + 1).slice(2); };
  const fyShort = fy => (fy ? fy.slice(2, 4) + '-' + fy.slice(5) : '');
  const fyNow = (d = new Date()) => fyOf(d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()));
  const fmtDate = s => (isYmd(s) ? s.slice(8) + '-' + MON[+s.slice(5, 7) - 1] + '-' + s.slice(0, 4) : s || '');
  const fmtMonth = s => (s && /^\d{4}-\d{2}/.test(s) ? MON[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4) : '');
  const monthIdxFY = m => FYMON.indexOf(m); // calendar month number -> position in FY (0 = April)

  // Everything that is calculated from other fields (not typed by anyone)
  function derive(l) {
    l.Date = ymd(l.Date);
    ['Quotation Sent Date', 'Conversion Date', 'Booking Date', 'Delivery Date', 'Visit Date', 'Next Follow-up', 'Lead Opened On'].forEach(k => (l[k] = ymd(l[k])));
    const d = l.Date;
    l.year = d ? d.slice(0, 4) : '';
    l.FY = fyOf(d);
    l.Month = d ? d.slice(0, 7) : '';
    l.Day = d ? WD[new Date(d + 'T00:00:00Z').getUTCDay()] : '';
    l['Time to Send Quotation'] = dd(d, l['Quotation Sent Date']);
    l['Conversion Time'] = dd(d, l['Booking Date']);
    l['Delivery Time'] = dd(l['Booking Date'], l['Delivery Date']); // booking -> delivery (as in the sheet formula)
    l['Days to Open'] = dd(d, l['Lead Opened On']);
    const sc = score(l); l['Lead Score'] = sc.filled ? sc.total : ''; l['Lead Grade'] = sc.grade;
    l['Conversion Probability %'] = convProb(l, sc);
    return l;
  }
  // Chance (0-100 %) that the lead becomes an order. Starts from how far the lead has got (disposition), then moves up or down
  // with the lead grade / A-B-C-D qualification, the purchase timeline and whether it is an existing customer.
  const convProb = (l, sc) => convWhy(l, sc).p;
  // same calculation, plus three plain-words reasons (stage / quality / customer) for the hover text
  function convWhy(l, sc) {
    sc = sc || score(l);
    const d = nzs(l.Disposition);
    if (/won|^sale/.test(d) || (l['Booking Date'] && num(l['Revenue Generated']) !== '')) return { p: 100, why: ['Stage: the order is won.', 'Quality: no longer matters.', 'Customer: already converted.'] };
    if (/lost|rejected|junk|unqualified/.test(d) || l['Lost Disposition After Quotation'] || l['Rejected Reason']) return { p: 0, why: ['Stage: the lead is lost / rejected.', 'Quality: no longer matters.', 'Customer: no chance of an order now.'] };
    const quoted = /quotation sent/.test(d) || l['Quotation Sent Date'], contact = /contact/.test(d);
    let p = quoted ? 40 : contact ? 22 : /feedback/.test(d) ? 14 : 10;
    const stage = quoted ? 'quotation already sent' : contact ? 'contact established' : /feedback/.test(d) ? 'waiting for first feedback' : 'early stage';
    const g = (sc && sc.grade) || nzs(l['ABC Lead Qualification']).toUpperCase().slice(0, 1);
    const gp = { A: 20, B: 10, C: 0, D: -6 }[g] || 0, tl = nzs(l['Purchase Timeline']);
    const tp = { 'immediate (within a month)': 12, '1 to 3 months': 8, '3 to 6 months': 3, 'more than 6 months': -3 }[tl] || 0;
    const ex = nzs(l['Existing Customer']) === 'yes' ? 8 : 0;
    p += gp + tp + ex;
    const sg = n => (n > 0 ? '+' : '') + n;
    const q = g ? 'grade ' + g + ' (' + sg(gp) + ')' : 'no lead grade yet (0)';
    const t = tl && tl !== 'not set' ? ', buying ' + tl + ' (' + sg(tp) + ')' : ', buying time not known (0)';
    return { p: Math.max(2, Math.min(95, p)), why: ['Stage: ' + stage + ' — starts at ' + (quoted ? 40 : contact ? 22 : /feedback/.test(d) ? 14 : 10) + '%.', 'Quality: ' + q + t + '.', 'Customer: ' + (ex ? 'existing customer (+8).' : 'new customer (0).')] };
  }

  const inrOf = (value, rate) => (value === '' || value == null || rate === '' || rate == null || isNaN(value) || isNaN(rate) ? '' : Math.round(+value * +rate * 100) / 100);

  // ------------------------------------------------------------------ text helpers
  const nzs = s => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();

  // ---- lead score out of 100 (points per answer; options not listed here score 0). Grade only once at least two of the answers are filled in.
  const PTS = {
    'Company Size': { max: 20, map: { 'tier 1 · major epc / contractor': 20, 'end user · plant owner': 16, 'tier 2 · mid-size contractor': 13, 'tier 3 · small contractor / workshop': 6, 'individual / trader': 2 } },
    'Possible Distributor': { max: 15, map: { yes: 15, maybe: 7, no: 0 } },
    'Account Type': { max: 10, map: { 'new account': 10, 'reactivated account': 8, 'existing account': 6 } },
    'Worth Doing Business With': { max: 20, map: { strategic: 20, good: 14, average: 7, 'not worth pursuing': 0 } },
    'Purchase Timeline': { max: 10, map: { 'immediate (within a month)': 10, '1 to 3 months': 7, '3 to 6 months': 4, 'more than 6 months': 2, 'not set': 0 } },
  };
  function score(l) {
    const parts = []; let filled = 0; const add = (label, pts, max, on) => { parts.push({ label, pts, max }); if (on) filled++; };
    Object.keys(PTS).forEach(k => { const v = nzs(l[k]); add(k, PTS[k].map[v] || 0, PTS[k].max, !!v); });
    const nv = splitMulti(l['Other Verticals']).length; add('Other Verticals', nv >= 2 ? 10 : nv === 1 ? 5 : 0, 10, nv > 0);
    add('Province / Region', l['Province / Region'] ? 5 : 0, 5, !!l['Province / Region']);
    const vs = nzs(l['Visit Status']); add('Sales visit', { done: 5, scheduled: 3, 'to plan': 1 }[vs] || 0, 5, !!vs && vs !== 'not set' && vs !== 'not needed');
    const r = Math.min(5, Math.max(0, +l['Salesperson Rating'] || 0)); add('Salesperson rating', r, 5, r > 0);
    const total = parts.reduce((a, p) => a + p.pts, 0);
    return { total, filled, parts, grade: filled >= 2 ? (total >= 70 ? 'A' : total >= 50 ? 'B' : total >= 30 ? 'C' : 'D') : '' };
  }
  const splitMulti = v => (Array.isArray(v) ? v : String(v == null ? '' : v).split(/\s*,\s*/)).map(x => String(x).trim()).filter(Boolean);
  const joinMulti = a => [...new Set(a)].join(', ');
  function canon(v, list) {
    if (v == null || v === '' || !list || !list.length) return v;
    const k = nzs(v);
    for (const x of list) if (nzs(x) === k) return x;
    return v;
  }
  function num(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number') return isFinite(v) ? v : '';
    const s = String(v).replace(/[,\s₹$€£]|INR|USD|EUR|AED/gi, '');
    if (s === '' || !/^-?\d*\.?\d+$/.test(s)) return '';
    return parseFloat(s);
  }

  // ------------------------------------------------------------------ vocabulary clean-up (used on import and on save)
  const DISP_ALIAS = {
    'lost order': 'Order Lost', 'order lost': 'Order Lost', 'sale': 'Order Won', 'order won': 'Order Won',
    'quotation sent': 'Quotation Sent', 'feedback pending': 'Feedback Pending', 'contact established': 'Contact Established',
    'contacted already': 'Contact Established', 'contacted earlier': 'Contact Established', 'rejected': 'Rejected', 'junk': 'Junk', 'unqualified': 'Unqualified',
  };
  // older sheets used the reason as the disposition
  const DISP_TO_REJECT = { 'not in scope': 'Product/Service not in our scope', 'fraud': 'Fraud', 'technicality': 'Product Technicality' };
  const REASON_ALIAS = {
    'product/service not in scope': 'Product/Service not in our scope', 'product/service not in our scope': 'Product/Service not in our scope',
    'pricing model not agreed upon': 'Pricing Model issue', 'minimum order quantity': 'Our Minimum Order Quantity',
    'technical mismatch': 'Product Technicality', 'competitor checking our prices': 'Competitor',
  };
  const LOST_ALIAS = { 'client bid failure': 'Client Bid Failure', 'delay in contact': 'Delay in Contact', 'delivery': 'Delivery Expectations', 'price': 'Price Not Matching', 'no response from customer': 'No Response from Client', 'no response': 'No Response from Client', 'went to competitor': 'Went to Competitor', 'cb - client bid failure': 'Client Bid Failure', 'dc - delay in contact': 'Delay in Contact', 'd - delivery': 'Delivery Expectations', 'p - price': 'Price Not Matching', 'nr - no response': 'No Response from Client', 'wc - went to competitor': 'Went to Competitor', 'future scope': 'F - Future Scope' };
  const MAIN_ALIAS = {
    'bolting tools': 'Controlled Bolting Segment', 'bolting accesories': 'Controlled Bolting Segment', 'bolting accessories': 'Controlled Bolting Segment',
    'tube tools and accessories and services segment': 'Tube Tools', 'tube tools accesories': 'Tube Tools',
    'in-situ machines, accessories and services segment': 'Onsite Machining Segment', 'insitu machines': 'Onsite Machining Segment', 'cold cutting machines & accessories': 'Onsite Machining Segment',
    'specialized engineering services and equipment segment': 'Specialised Engineering Services Segment', 'specialised engineering services and equipment segment': 'Specialised Engineering Services Segment', 'emergency pipeline repair clamp': 'Specialised Engineering Services Segment',
    'flange management tools & accessories segment': 'Flange Management Tools', 'lifting tools segment': 'Lifting Tools',
  };
  const COUNTRY_ALIAS = {
    'hongkong': 'Hong Kong', 'myanmar (formerly burma)': 'Myanmar', 'czechia (czech republic': 'Czechia', 'czech republic': 'Czechia', 'kosova': 'Kosovo',
    'congo (congo-brazzaville)': 'Congo', 'england': 'United Kingdom', 'uk': 'United Kingdom', 'u.k.': 'United Kingdom', 'goa': 'India', 'usa': 'United States of America',
    'us': 'United States of America', 'united states': 'United States of America', 'uae': 'United Arab Emirates', 'u.a.e': 'United Arab Emirates', 'u.a.e.': 'United Arab Emirates',
    'ksa': 'Saudi Arabia', 'korea': 'South Korea', 'holland': 'Netherlands', 'turkiye': 'Turkey', 'türkiye': 'Turkey', 'burma': 'Myanmar',
  };
  const TEAM_ALIAS = { 'uae exports': 'UAE (Exports)', 'uae export': 'UAE (Exports)', 'uae-exports': 'UAE (Exports)', 'india': 'Domestic', 'eu': 'Europe' };
  const MISC_ALIAS = { 'customer lifetime value': { 'uninditified': 'Unidentified', '$100k -$1m': '$100k - $1M' } };

  // Cleans one lead against the dropdown lists. stats (optional) counts what was changed, for the import preview.
  function normalizeLead(l, M, stats) {
    const note = (f, a, b) => { if (stats && a !== b) { const k = f + ': ' + a + ' → ' + b; stats[k] = (stats[k] || 0) + 1; } };
    const set = (f, v) => { if (l[f] !== v) { note(f, l[f], v); l[f] = v; } };
    // disposition
    if (l.Disposition) {
      const k = nzs(l.Disposition);
      if (DISP_TO_REJECT[k]) { set('Disposition', 'Rejected'); if (!l['Rejected Reason']) l['Rejected Reason'] = DISP_TO_REJECT[k]; }
      else if (DISP_ALIAS[k]) set('Disposition', DISP_ALIAS[k]);
    }
    if (l['ABC Lead Qualification']) set('ABC Lead Qualification', String(l['ABC Lead Qualification']).trim().toUpperCase());
    ['Currency 1', 'Currency 2'].forEach(f => { if (l[f]) set(f, String(l[f]).trim().toUpperCase()); });
    if (l.Country) { const c = COUNTRY_ALIAS[nzs(l.Country)]; if (c) set('Country', c); else set('Country', canon(l.Country, M && M.Country)); }
    if (l.Team) { const k = nzs(l.Team), a = TEAM_ALIAS[k]; if (a && !((M && M.Team) || []).some(x => nzs(x) === k)) set('Team', a); }
    if (l['Main Category']) { const a = MAIN_ALIAS[nzs(l['Main Category'])]; if (a) set('Main Category', a); else set('Main Category', canon(l['Main Category'], M && M['Main Category'])); }
    FIELDS.forEach(f => {
      if (!l[f.k] || !f.list || !M) return;
      if (['Country', 'Main Category'].includes(f.k)) return;
      const list = f.k === 'Rejected Reason' ? M['Rejected Reason'] : M[f.list];
      if (f.t === 'm') {
        let parts = splitMulti(l[f.k]);
        parts = parts.map(p => {
          let q = p;
          if (f.k === 'Rejected Reason') q = REASON_ALIAS[nzs(p)] || p;
          if (f.k === 'Lost Disposition After Quotation') q = LOST_ALIAS[nzs(p)] || p;
          if (f.k === 'Customer Lifetime Value') q = (MISC_ALIAS['customer lifetime value'][nzs(p)]) || p;
          return canon(q, list);
        });
        set(f.k, joinMulti(parts));
      } else {
        let q = l[f.k];
        if (f.k === 'Rejected Reason') q = REASON_ALIAS[nzs(q)] || q;
        set(f.k, canon(q, list));
      }
    });
    return l;
  }

  // ------------------------------------------------------------------ product / service hierarchy
  const wantKinds = ps => { const svc = /service/i.test(ps || ''), prod = /product|repair/i.test(ps || ''); return { p: prod || !svc, s: svc || !prod }; };
  const uniq = a => [...new Set(a)];
  function catOptions(tree, main, ps) {
    if (!tree) return [];
    const w = wantKinds(ps);
    const mainKnown = main && (tree.products.some(r => r[0] === main) || tree.services.some(r => r[0] === main));
    const under = rows => rows.filter(r => !mainKnown || r[0] === main).map(r => r[1]);
    const r = uniq([...(w.p ? under(tree.products) : []), ...(w.s ? under(tree.services) : [])]);
    // never leave the person with an empty list: if this kind has nothing under the Main Category, offer the other kind
    return r.length ? r : uniq([...under(tree.products), ...under(tree.services)]);
  }
  function nameOptions(tree, main, cat) {
    if (!tree || !cat) return [];
    const mainKnown = main && tree.products.some(r => r[0] === main);
    return uniq(tree.products.filter(r => r[1] === cat && (!mainKnown || r[0] === main)).map(r => r[2]));
  }
  const allMains = tree => uniq([...(tree ? tree.products.map(r => r[0]) : []), ...(tree ? tree.services.map(r => r[0]) : [])]);

  // ------------------------------------------------------------------ report classification
  const has = v => v !== '' && v != null;
  const isQuote = l => has(l['Quotation Sent Date']) || +l['Quotation Value'] > 0 || !!l['Quotation No'] || /quotation sent/i.test(l.Disposition || '');
  const isSale = l => /won|^sale/i.test(l.Disposition || '') || +l['Revenue Generated'] > 0;
  const isLost = l => /lost/i.test(l.Disposition || '');
  const isRej = l => /reject|junk|unqual/i.test(l.Disposition || '') || (!isSale(l) && !isLost(l) && !!l['Rejected Reason']);
  const isOngoing = l => isQuote(l) && !isSale(l) && !isLost(l) && !isRej(l) && l['Whether Ongoing'] !== 'No';
  function psKind(l) {
    const t = splitMulti(l['Product/Service']);
    if (!t.length) return '(blank)';
    const p = t.some(x => /product|repair/i.test(x)), s = t.some(x => /service/i.test(x));
    return p && s ? 'Product + Service' : p ? 'Product' : s ? 'Service' : 'Other';
  }
  // date a metric is counted in: quotes by the month the quote was sent, sales by booking month, everything else by lead date
  const quoteDate = l => l['Quotation Sent Date'] || l.Date;
  const saleDate = l => l['Booking Date'] || l['Conversion Date'] || l.Date;

  // ------------------------------------------------------------------ India: state + region from the free-text location
  const REGIONS = {
    'North': ['Delhi', 'Haryana', 'Punjab', 'Himachal Pradesh', 'Uttarakhand', 'Jammu & Kashmir', 'Ladakh', 'Chandigarh', 'Uttar Pradesh', 'Rajasthan'],
    'West': ['Maharashtra', 'Gujarat', 'Goa', 'Dadra & Nagar Haveli and Daman & Diu'],
    'South': ['Karnataka', 'Kerala', 'Tamil Nadu', 'Telangana', 'Andhra Pradesh', 'Puducherry', 'Lakshadweep', 'Andaman & Nicobar Islands'],
    'East': ['West Bengal', 'Odisha', 'Bihar', 'Jharkhand'],
    'Central': ['Madhya Pradesh', 'Chhattisgarh'],
    'North-East': ['Assam', 'Arunachal Pradesh', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Tripura', 'Sikkim'],
  };
  const STATES = [].concat(...Object.values(REGIONS)).sort();
  const REGION_OF = {};
  Object.keys(REGIONS).forEach(r => REGIONS[r].forEach(s => (REGION_OF[s] = r)));
  // state -> words that identify it (state names, spellings, and the industrial towns your leads come from)
  const ST_WORDS = {
    'Andhra Pradesh': 'andhra pradesh|andhra|visakhapatnam|vishakhapatnam|visakh|vizag|nellore|tadipatri|vijayawada|guntur|kakinada|tirupati|anantapur|kurnool|rajahmundry|srikakulam|ongole|orvakal|sri city|krishnapatnam|gudur|kadapa',
    'Arunachal Pradesh': 'arunachal|itanagar', 'Assam': 'assam|guwahati|duliajan|numaligarh|digboi|tinsukia|dibrugarh|jorhat|bongaigaon|silchar|nagaon',
    'Bihar': 'bihar|patna|barauni|begusarai|gaya|muzaffarpur|bhagalpur|hajipur', 'Chandigarh': 'chandigarh', 'Chhattisgarh': 'chhattisgarh|chattisgarh|raipur|bhilai|korba|raigarh|bilaspur|durg|jagdalpur|bhillai|champa',
    'Delhi': 'delhi|new delhi|mayapuri|okhla|noida extension|connaught', 'Goa': ' goa|^goa|panaji|vasco|margao|ponda',
    'Gujarat': 'gujarat|gujrat|ahmedabad|vadodara|baroda|surat|bharuch|dahej|ankleshwar|jamnagar|rajkot|mundra|bhavnagar|gandhinagar|vapi|valsad|morbi|kutch|kachchh|hazira|sanand|halol|panoli|silvassa|savli|padra|dholera|navsari|mehsana|bhuj|pipavav|kandla|gandhidham|vagra|jhagadia|nadiad|anand|vatva|naroda|odhav|kheda',
    'Haryana': 'haryana|gurgaon|gurugram|faridabad|panipat|hisar|sonipat|yamunanagar|ambala|rohtak|bhiwadi|manesar|karnal|kurukshetra|jhajjar|bahadurgarh|rewari|palwal|panchkula|bawal|dharuhera|radaur|sirsa|bhiwani',
    'Himachal Pradesh': 'himachal|baddi|solan|shimla|nalagarh|parwanoo|kangra|sirmaur|paonta|una ', 'Jammu & Kashmir': 'jammu|kashmir|srinagar|kathua', 'Ladakh': 'ladakh|leh',
    'Jharkhand': 'jharkhand|jamshedpur|ranchi|dhanbad|bokaro|jugsalai|adityapur|hazaribagh|singhbhum|deoghar|chandil',
    'Karnataka': 'karnataka|bangalore|bengaluru|mangalore|mangaluru|mysore|mysuru|hubli|belgaum|belagavi|toranagallu|sandur|bellary|ballari|hosur road|tumkur|tumakuru|davangere|shimoga|udupi|hospet|mudhol|raichur|kolar|peenya|bidadi|dharwad|gulbarga|kalaburagi|bhadravathi',
    'Kerala': 'kerala|kochi|cochin|trivandrum|thiruvananthapuram|kozhikode|calicut|thrissur|kollam|ernakulam|palakkad|kannur|alappuzha|kottayam|kasaragod|malappuram|ambalamugal',
    'Madhya Pradesh': 'madhya pradesh|bhopal|indore|jabalpur|gwalior|ujjain|pithampur|dewas|sagar|satna|singrauli|katni|mandideep|ratlam|sehore|rewa|khandwa|neemuch|nagda|dhar ',
    'Maharashtra': 'maharashtra|mumbai|pune|thane|navi mumbai|nagpur|nashik|nasik|aurangabad|chhatrapati sambhajinagar|kolhapur|solapur|vasai|palghar|raigad|ratnagiri|dombivli|kalyan|bhiwandi|panvel|taloja|rabale|mahape|belapur|andheri|bandra|vashi|chakan|ranjangaon|talegaon|pimpri|chinchwad|hinjewadi|baner|kothrud|akurdi|bhosari|amravati|akola|chandrapur|wardha|nanded|latur|sangli|satara|jalgaon|dhule|ahmednagar|ahilyanagar|boisar|tarapur|khopoli|patalganga|lonavala|mira road|goregaon|powai|chembur|kurla|ghatkopar|mulund|bhandup|vikhroli|malad|kandivali|borivali|dahisar|worli|lower parel|fort mumbai|nerul|kharghar|ulwe|uran|dronagiri|hingna|butibori|mihan|wagholi|kharadi|hadapsar|sinnar|malegaon|mumbra|ambernath|badlapur|murbad|shirur|sholapur|jejuri|loni kalbhor|hingoli|parbhani|yavatmal|buldhana|gondia|bhandara|osmanabad|dharashiv|beed|jalna|nandurbar|washim|sindhudurg|karad|miraj|ichalkaranji|baramati|indapur|daund|vadgaon|mahad|roha|nagothane|dhatav|pen |alibag|murud',
    'Manipur': 'manipur|imphal', 'Meghalaya': 'meghalaya|shillong', 'Mizoram': 'mizoram|aizawl', 'Nagaland': 'nagaland|kohima|dimapur',
    'Odisha': 'odisha|orissa|bhubaneswar|paradip|rourkela|cuttack|jharsuguda|belpahar|angul|talcher|keonjhar|sambalpur|berhampur|brahmapur|dhenkanal|kalinganagar|jajpur|balasore|baleshwar|rayagada|koraput|jeypore|joda|barbil|kendrapara|bargarh|sundargarh|puri ',
    'Puducherry': 'puducherry|pondicherry|karaikal', 'Punjab': 'punjab|ludhiana|amritsar|jalandhar|patiala|mohali|bathinda|rajpura|bhatinda|ropar|rupnagar|phagwara|moga|gobindgarh|khanna|derabassi|kapurthala|batala|hoshiarpur|sangrur',
    'Rajasthan': 'rajasthan|jaipur|jodhpur|udaipur|kota |bhilwara|alwar|ajmer|bikaner|neemrana|bhiwadi rajasthan|abu road|chittorgarh|sikar|jhunjhunu|banswara|barmer|jaisalmer|pali |sri ganganagar|bhadla|chopanki|khushkhera|behror|tonk|rajsamand|dungarpur|hanumangarh|sirohi|bundi',
    'Sikkim': 'sikkim|gangtok', 'Tamil Nadu': 'tamil nadu|tamilnadu|tamil nadu|chennai|coimbatore|madurai|trichy|tiruchirappalli|salem|erode|hosur|tirupur|tiruppur|vellore|thoothukudi|tuticorin|ennore|poonamallee|sriperumbudur|oragadam|manali|thiruvottiyur|tirunelveli|nagapattinam|cuddalore|ambattur|guindy|karur|namakkal|dindigul|krishnagiri|kanchipuram|chengalpattu|ranipet|gummidipoondi|sivakasi|hosur|thanjavur|pudukkottai|ariyalur|perambalur|virudhunagar|ooty|nilgiri|kancheepuram|maraimalai|thiruvallur|tiruvallur|seneerkuppam|mettur',
    'Telangana': 'telangana|hyderabad|secunderabad|warangal|karimnagar|khammam|medak|sangareddy|patancheru|bhadradri|kothagudem|ramagundam|nizamabad|jeedimetla|balanagar|cherlapally|nalgonda|mahbubnagar|zaheerabad|medchal|shamshabad',
    'Tripura': 'tripura|agartala', 'Uttar Pradesh': 'uttar pradesh|lucknow|kanpur|noida|ghaziabad|greater noida|agra|varanasi|allahabad|prayagraj|meerut|bareilly|aligarh|moradabad|gorakhpur|jhansi|mathura|firozabad|saharanpur|sonbhadra|obra|anpara|rihand|renukoot|unnao|rae bareli|raebareli|muzaffarnagar|bulandshahr|hapur|baghpat|sitapur|barabanki|mirzapur|bijnor|rampur|lalitpur|bhadohi|etawah|banda|shahjahanpur|jaunpur|ballia|azamgarh|basti|gonda|faizabad|ayodhya|sultanpur|hardoi|lakhimpur|khurja|dadri|sikandrabad|sahibabad|loni',
    'Uttarakhand': 'uttarakhand|uttaranchal|dehradun|haridwar|roorkee|rudrapur|haldwani|kashipur|pantnagar|sitarganj|rishikesh|kotdwar',
    'West Bengal': 'west bengal|kolkata|calcutta|howrah|durgapur|haldia|asansol|siliguri|kharagpur|hoogly|hooghly|burdwan|bardhaman|barasat|salt lake|bankura|purulia|bishnupur|raniganj|midnapore|medinipur|jalpaiguri|dankuni|uluberia|kalyani|baranagar|titagarh|barrackpore',
    'Dadra & Nagar Haveli and Daman & Diu': 'dadra|nagar haveli|daman|diu ', 'Lakshadweep': 'lakshadweep', 'Andaman & Nicobar Islands': 'andaman|nicobar|port blair',
  };
  // abbreviations and spellings that actually appear in the sheets
  const ST_EXTRA = {
    'Uttar Pradesh': 'u.p|uttarpradesh|varansi|deoria|modi nagar|bijpur', 'Madhya Pradesh': 'm.p|itarsi|shahdol|guna|raghogarh', 'Andhra Pradesh': 'a.p|tirupathi|kadappa|cuddapah|kakinada|ramanagundam',
    'Chhattisgarh': 'c.g|mahasamund|mahsamund|ballarpur', 'Jammu & Kashmir': 'j&k|bandipora|kishanganga', 'Gujarat': 'guajrat|vadodra|ahmdebad|vadinar|vadinar', 'Rajasthan': 'rajsthan',
    'Kerala': 'kerla', 'West Bengal': 'kolkotta|farakka|nadia|krishnanagar|calcutta', 'Maharashtra': 'trombay|airoli|mazagon|mazagaon|mahalaxmi|vasind|vidyavihar|shilphata|talawade|aurganbhad|brahmapuri|brahampuri|aurangbad|vikroli|turbhe|rabale|ghansoli|koparkhairane|kopar khairane|mumbai',
    'Bihar': 'nabinagar', 'Tamil Nadu': 'kanyakumari|kanniyakumari',
  };
  Object.keys(ST_EXTRA).forEach(s => (ST_WORDS[s] += '|' + ST_EXTRA[s]));
  const ST_RX = Object.keys(ST_WORDS).map(s => [s, new RegExp('(^|[^a-z])(' + ST_WORDS[s].replace(/\s+\|/g, '|').replace(/\|\s+/g, '|').split('|').map(w => w.trim().replace(/[.*+?^${}()\[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).filter(Boolean).join('|') + ')(?![a-z])', 'i')]);
  // State names written out in full take priority over towns (an address can mention a town in another state).
  const ST_FULL = STATES.map(s => [s, new RegExp('(^|[^a-z])' + s.replace(/&/g, '(?:&|and)').replace(/\s+/g, '\\s+') + '(?![a-z])', 'i')]);
  function guessState(location, country) {
    if (country && !/^india$/i.test(String(country).trim())) return '';
    const t = String(location || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    // an explicit state name written at the END of the address wins (people write "City, State, India")
    const tail = t.slice(-60);
    for (const [s, rx] of ST_FULL) if (rx.test(tail)) return s;
    for (const [s, rx] of ST_FULL) if (rx.test(t)) return s;
    for (const [s, rx] of ST_RX) if (rx.test(t)) return s;
    return '';
  }

  // ------------------------------------------------------------------ misc
  const inr = n => (n === '' || n == null || isNaN(n) ? '' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
  const compact = n => { n = +n || 0; const a = Math.abs(n); return a >= 1e7 ? (n / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? (n / 1e5).toFixed(2) + ' L' : a >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n * 10) / 10); };
  const FYS = fy => { const a = +fy.slice(0, 4); return FYMON.map((m, i) => (m >= 4 ? a : a + 1) + '-' + pad(m)); }; // 12 'YYYY-MM' keys of a FY

  return {
    WD, MON, FYMON, ENTITIES, FIELDS, FMAP, GROUP, FX, PEGS, pad,
    ymd, isYmd, dd, fyOf, fyShort, fyNow, fmtDate, fmtMonth, monthIdxFY, derive, convWhy, inrOf, FYS,
    nzs, splitMulti, joinMulti, canon, num, normalizeLead, wantKinds, catOptions, nameOptions, allMains,
    score, isQuote, isSale, isLost, isRej, isOngoing, psKind, quoteDate, saleDate, has,
    REGIONS, STATES, REGION_OF, guessState, COUNTRY_ALIAS, inr, compact,
  };
});
