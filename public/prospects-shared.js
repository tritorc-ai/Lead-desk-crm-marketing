/* Event & webinar prospects (the "pre-CRM"): schema and calculations shared by server and browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./shared.js'));
  else root.CRMP = factory(root.CRM);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  const F = (k, t, g, sec, o) => Object.assign({ k, t, g, sec }, o || {});
  // g: 'A' = details captured at the event / webinar,  'B' = follow-up work   t: t text | x long text | d date | b tick | n number | s dropdown | a calculated
  const FIELDS = [
    F('Captured On', 'd', 'A', 'Prospect', { req: 1 }), F('Event', 's', 'A', 'Prospect', { req: 1, list: 'Event', lab: 'Event, exhibition, webinar or visit' }), F('Source Type', 'a', 'A', 'Prospect'),
    F('Name', 't', 'A', 'Prospect'), F('Designation', 't', 'A', 'Prospect'), F('Company Name', 't', 'A', 'Prospect'), F('Email', 't', 'A', 'Prospect'), F('Contact No', 't', 'A', 'Prospect'),
    F('Country', 's', 'A', 'Prospect', { list: 'Country', open: 1 }), F('Location', 't', 'A', 'Prospect'), F('Sector', 's', 'A', 'Prospect', { list: 'Sector' }),
    F('Existing Customer', 's', 'A', 'Prospect', { list: 'Yes/No' }), F('Captured By', 's', 'A', 'Prospect', { list: 'Captured By', open: 1 }),
    F('Interest', 'x', 'A', 'Prospect'),
    F('Owner', 's', 'B', 'Follow-up', { list: 'Follow-up Owner', open: 1 }), F('Stage', 's', 'B', 'Follow-up', { list: 'Stage' }), F('Priority', 's', 'B', 'Follow-up', { list: 'Priority' }),
    F('Next Follow-up', 'd', 'B', 'Follow-up'),
    F('Called', 'b', 'B', 'Calls and mails'), F('Answered', 'b', 'B', 'Calls and mails'), F('Mail Sent', 'b', 'B', 'Calls and mails'), F('Mail Opened', 'b', 'B', 'Calls and mails'),
    F('Meeting Set', 'b', 'B', 'Meeting'), F('Meeting On', 'd', 'B', 'Meeting'), F('Meeting Location/Link', 't', 'B', 'Meeting'),
    F('Company Size', 's', 'B', 'Qualification', { list: 'Company Size' }), F('Possible Distributor', 's', 'B', 'Qualification', { list: 'Possible Distributor' }), F('Other Verticals', 'm', 'B', 'Qualification', { list: 'Other Verticals' }),
    F('Worth Doing Business With', 's', 'B', 'Qualification', { list: 'Worth Doing Business With' }), F('Key Account Name', 't', 'B', 'Qualification'), F('Purchase Timeline', 's', 'B', 'Qualification', { list: 'Purchase Timeline' }),
    F('Visit Status', 's', 'B', 'Sales visit', { list: 'Visit Status' }), F('Visit Date', 'd', 'B', 'Sales visit'), F('Who Goes', 't', 'B', 'Sales visit'), F('Visit Purpose', 't', 'B', 'Sales visit'), F('Visit Outcome', 'x', 'B', 'Sales visit'),
    // discovery call: the questions to ask on the phone (which ones show depends on the customer type and earlier answers, see DISCOVERY below)
    F('Customer Type', 's', 'B', 'Discovery', { list: 'Customer Type', lab: 'What kind of customer are they?' }),
    F('Project In Hand', 's', 'B', 'Discovery', { list: 'Project In Hand', lab: 'Do they have a project or contract in hand?' }),
    F('Project Name', 't', 'B', 'Discovery', { lab: 'Which project or contract?' }),
    F('Project Site', 't', 'B', 'Discovery', { lab: 'Where is the project executed / delivered (site)?' }),
    F('Project Start Date', 'd', 'B', 'Discovery', { lab: 'When does the project commence?' }),
    F('End Client', 't', 'B', 'Discovery', { lab: 'Who is the end client?' }),
    F('EPC Contractor', 't', 'B', 'Discovery', { lab: 'Who is the EPC contractor?' }),
    F('Tools Used', 'm', 'B', 'Discovery', { list: 'Tool Make', lab: 'Which make of tools do they use today?' }),
    F('Tools Used Other', 't', 'B', 'Discovery', { lab: 'Other make (name it)' }),
    F('Planned Shutdown', 's', 'B', 'Discovery', { list: 'Yes/No/Not sure', lab: 'Any planned shutdowns coming up?' }),
    F('Shutdown Date', 'd', 'B', 'Discovery', { lab: 'When is the shutdown?' }),
    F('Shutdown Scope', 't', 'B', 'Discovery', { lab: 'Which plant / unit, and what work?' }),
    F('Application', 't', 'B', 'Discovery', { lab: 'What is the application? (e.g. flange bolting on heat exchangers)' }),
    F('Application Industry', 's', 'B', 'Discovery', { list: 'Sector', lab: 'In which industry?' }),
    F('Bolt Range', 't', 'B', 'Discovery', { lab: 'Bolt sizes / flange range (e.g. M24 to M64, 2" to 36")' }),
    F('Buy Rent Service', 's', 'B', 'Discovery', { list: 'Buy Rent Service', lab: 'Will they buy, rent, or want us to do the job?' }),
    F('Needed By', 'd', 'B', 'Discovery', { lab: 'By when do they need it?' }),
    F('Decision Maker', 't', 'B', 'Discovery', { lab: 'Who decides / approves the purchase?' }),
    F('Budget Status', 's', 'B', 'Discovery', { list: 'Budget Status', lab: 'Is the budget approved?' }),
    F('Brands Distributed', 't', 'B', 'Discovery', { lab: 'Which brands do they distribute now?' }),
    F('Territory', 't', 'B', 'Discovery', { lab: 'Which territory / customers do they cover?' }),
    F('Holds Stock', 's', 'B', 'Discovery', { list: 'Yes/No', lab: 'Do they hold stock and run a service workshop?' }),
    F('Projects Bidding', 'x', 'B', 'Discovery', { lab: 'Which projects are they bidding for or executing next?' }),
    F('Technicians', 'n', 'B', 'Discovery', { lab: 'How many bolting technicians / crews do they have?' }),
    F('Upcoming Jobs', 'x', 'B', 'Discovery', { lab: 'Which jobs are lined up in the next 6 months?' }),
    F('Plant Asset', 't', 'B', 'Discovery', { lab: 'Which plant / asset is this for?' }),
    F('Maintenance Contractor', 't', 'B', 'Discovery', { lab: 'Who does their maintenance / shutdown work?' }),
    F('Product Line', 't', 'B', 'Discovery', { lab: 'What do they manufacture where bolting is used?' }),
    F('Requirement', 'x', 'B', 'Requirement'), F('Comment', 'x', 'B', 'Requirement'), F('Not Interested Reason', 's', 'B', 'Outcome', { list: 'Not Interested Reason' }),
    F('RFQ Received', 'b', 'B', 'RFQ and sales', { ro: 1 }), F('RFQ Date', 'd', 'B', 'RFQ and sales', { ro: 1 }), F('RFQ Lead No', 'a', 'B', 'RFQ and sales'),
    F('Quotation Sent', 'b', 'B', 'RFQ and sales'), F('Quotation Value', 'n', 'B', 'RFQ and sales'), F('Revenue Generated', 'n', 'B', 'RFQ and sales'), F('Onsite Revenue', 'n', 'B', 'RFQ and sales'),
    F('Prospect No', 'a', '0', 'Calculated'), F('FY', 'a', '0', 'Calculated'), F('Attempts', 'a', '0', 'Calculated'), F('Last Contact', 'a', '0', 'Calculated'), F('Last Outcome', 'a', '0', 'Calculated'),
    F('First Contact', 'a', '0', 'Calculated'), F('Days to First Contact', 'a', '0', 'Calculated'), F('Known In CRM', 'a', '0', 'Calculated'), F('Known Lead No', 'a', '0', 'Calculated'),
  ];
  const FMAP = {}; FIELDS.forEach(f => (FMAP[f.k] = f));
  const GROUP = { A: FIELDS.filter(f => f.g === 'A' && f.t !== 'a' && !f.ro).map(f => f.k), B: FIELDS.filter(f => f.g === 'B' && f.t !== 'a' && !f.ro).map(f => f.k) };
  const EFIELDS = [
    F('Name', 't', 'E', 'Event', { req: 1 }), F('Type', 's', 'E', 'Event', { list: 'Event Type', req: 1 }), F('Start Date', 'd', 'E', 'Event'), F('End Date', 'd', 'E', 'Event'),
    F('City', 't', 'E', 'Event'), F('Country', 's', 'E', 'Event', { list: 'Country' }), F('Venue / Platform', 't', 'E', 'Event'), F('Team', 's', 'E', 'Event', { list: 'Team' }),
    F('Cost', 'n', 'E', 'Event'), F('Status', 's', 'E', 'Event', { list: 'Event Status' }), F('Notes', 'x', 'E', 'Event'),
  ];
  const CTYPE = { 'Supplier/Dealers': 'D', EPC: 'E', 'Service/Contracting Company': 'C', 'End Users': 'U', Manufacturers: 'M' };
  const inHand = p => /^(yes|bidding)/i.test(p['Project In Hand'] || '');
  const askShut = p => /[UCE]|^$/.test(CTYPE[p['Customer Type']] || ''); // shutdowns matter to end users, contractors and EPCs
  const DISCOVERY = { // question -> when it is asked
    'Customer Type': () => true,
    'Project In Hand': p => true, 'Project Name': inHand, 'Project Site': inHand, 'Project Start Date': inHand,
    'End Client': p => !/U/.test(CTYPE[p['Customer Type']] || ''), 'EPC Contractor': p => !/E/.test(CTYPE[p['Customer Type']] || ''),
    'Tools Used': () => true, 'Tools Used Other': p => /others?/i.test(p['Tools Used'] || ''),
    'Planned Shutdown': askShut, 'Shutdown Date': p => askShut(p) && p['Planned Shutdown'] === 'Yes', 'Shutdown Scope': p => askShut(p) && p['Planned Shutdown'] === 'Yes',
    'Application': () => true, 'Application Industry': () => true, 'Bolt Range': () => true,
    'Buy Rent Service': p => CTYPE[p['Customer Type']] !== 'D', 'Needed By': () => true, 'Decision Maker': () => true, 'Budget Status': p => CTYPE[p['Customer Type']] !== 'D',
    'Brands Distributed': p => CTYPE[p['Customer Type']] === 'D', Territory: p => CTYPE[p['Customer Type']] === 'D', 'Holds Stock': p => CTYPE[p['Customer Type']] === 'D',
    'Projects Bidding': p => CTYPE[p['Customer Type']] === 'E',
    Technicians: p => CTYPE[p['Customer Type']] === 'C', 'Upcoming Jobs': p => CTYPE[p['Customer Type']] === 'C',
    'Plant Asset': p => CTYPE[p['Customer Type']] === 'U', 'Maintenance Contractor': p => CTYPE[p['Customer Type']] === 'U',
    'Product Line': p => CTYPE[p['Customer Type']] === 'M',
  };
  const DISC_KEYS = Object.keys(DISCOVERY);
  const SUM = { 'Project In Hand': 'Project in hand', 'Project Name': 'Project', 'Project Site': 'Site', 'Project Start Date': 'Starts', 'End Client': 'End client', 'EPC Contractor': 'EPC', 'Tools Used': 'Tools used now', 'Planned Shutdown': 'Planned shutdown', 'Shutdown Date': 'Shutdown on', 'Shutdown Scope': 'Shutdown scope', 'Application Industry': 'Industry', 'Bolt Range': 'Bolt / flange range', 'Buy Rent Service': 'Buy / rent / service', 'Needed By': 'Needed by', 'Decision Maker': 'Decision maker', 'Budget Status': 'Budget', 'Brands Distributed': 'Brands distributed', 'Holds Stock': 'Stock and workshop', 'Projects Bidding': 'Projects bidding', 'Upcoming Jobs': 'Upcoming jobs', 'Plant Asset': 'Plant / asset', 'Maintenance Contractor': 'Maintenance contractor', 'Product Line': 'Product line' };
  function discoverySummary(p) { // the answers as one readable paragraph (goes into the RFQ when converting)
    const t = s => String(s == null ? '' : s).trim(), parts = [];
    DISC_KEYS.forEach(k => { if (k === 'Customer Type' || !DISCOVERY[k](p)) return; let v = t(p[k]); if (!v) return; if (k === 'Tools Used' && t(p['Tools Used Other'])) v = v.replace(/\bOthers?\b/i, 'Others (' + t(p['Tools Used Other']) + ')'); if (k === 'Tools Used Other') return; parts.push((SUM[k] || k) + ': ' + (FMAP[k].t === 'd' ? C.fmtDate(v) : v)); });
    return parts.join(' · ');
  }
  const EMAP = {}; EFIELDS.forEach(f => (EMAP[f.k] = f));

  // ---- stages and follow-up activity
  const STAGES = ['New', 'Contacted', 'In conversation', 'Requirement identified', 'RFQ received', 'Not interested', 'No response', 'Wrong / invalid contact', 'Existing customer', 'Duplicate', 'Call later'];
  const RANK = { 'New': 0, 'Contacted': 1, 'In conversation': 2, 'Requirement identified': 3, 'RFQ received': 4 };
  const BY_RANK = ['New', 'Contacted', 'In conversation', 'Requirement identified', 'RFQ received'];
  const ACTIVE = ['New', 'Contacted', 'In conversation', 'Requirement identified', 'Call later'];
  const OUTCOMES = { Call: ['Answered', 'No answer', 'Busy', 'Switched off', 'Wrong number', 'Call back requested'], Email: ['Sent', 'Opened', 'Replied', 'Bounced'], WhatsApp: ['Sent', 'Replied'], LinkedIn: ['Message sent', 'Replied'], Meeting: ['Scheduled', 'Held', 'Cancelled'], Visit: ['Planned', 'Done', 'Cancelled'], Other: ['Note'] };
  const TYPES = Object.keys(OUTCOMES);
  const isActive = p => ACTIVE.includes(p.Stage || 'New');

  function applyActivity(p, a) { // what a logged call / mail / meeting ticks on the sheet
    if (a.type === 'Call') { p.Called = true; if (['Answered', 'Call back requested'].includes(a.outcome)) p.Answered = true; }
    else if (['Email', 'WhatsApp', 'LinkedIn'].includes(a.type)) { p['Mail Sent'] = true; if (a.outcome === 'Opened' || a.outcome === 'Replied') p['Mail Opened'] = true; if (a.outcome === 'Replied') p.Answered = true; }
    else if (a.type === 'Meeting' && a.outcome !== 'Cancelled') p['Meeting Set'] = true;
    else if (a.type === 'Visit') { // an in-person visit
      if (a.outcome === 'Planned' && p['Visit Status'] !== 'Done') { p['Visit Status'] = 'Scheduled'; p['Meeting Set'] = true; }
      else if (a.outcome === 'Done') { p['Visit Status'] = 'Done'; p['Meeting Set'] = true; p.Answered = true; }
      else if (a.outcome === 'Cancelled' && p['Visit Status'] !== 'Done') p['Visit Status'] = 'To plan';
    }
  }
  function autoStage(p) { // only ever moves forward through New > Contacted > In conversation > ... ; never touches "Not interested" and the other end stages
    const cur = p.Stage || 'New', r = RANK[cur]; if (r === undefined) return cur;
    let t = r; if (p.Called || p['Mail Sent'] || (p.Log && p.Log.length)) t = Math.max(t, 1);
    if (p.Answered || p['Mail Opened'] || p['Meeting Set']) t = Math.max(t, 2); if (p['RFQ Received']) t = Math.max(t, 4);
    return (p.Stage = BY_RANK[t]);
  }
  function derive(p) {
    p['Captured On'] = C.ymd(p['Captured On']); ['Next Follow-up', 'Meeting On', 'RFQ Date', 'Visit Date'].forEach(k => (p[k] = C.ymd(p[k])));
    p.FY = C.fyOf(p['Captured On']); p.Month = (p['Captured On'] || '').slice(0, 7);
    const log = p.Log || (p.Log = []), last = log[log.length - 1], days = log.map(x => x.on).filter(Boolean).sort();
    p.Attempts = log.length; p['Last Contact'] = days.length ? days[days.length - 1] : ''; p['Last Outcome'] = last ? last.type + ': ' + last.outcome : '';
    p['First Contact'] = days[0] || ''; p['Days to First Contact'] = C.dd(p['Captured On'], p['First Contact']);
    if (!p.Stage) p.Stage = 'New';
    return p;
  }

  // ---- people data clean-up
  const FREE = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.in', 'yahoo.co.uk', 'ymail.com', 'hotmail.com', 'outlook.com', 'live.com', 'msn.com', 'rediffmail.com', 'icloud.com', 'aol.com', 'proton.me', 'protonmail.com', 'zoho.com', 'mail.com', 'gmx.com']);
  const corpDomain = e => { const m = /@([^@\s]+)$/.exec(String(e || '').trim().toLowerCase()); return m && !FREE.has(m[1]) ? m[1] : ''; };
  const digits = s => String(s == null ? '' : s).replace(/\D/g, '');
  const cleanPhone = s => String(s == null ? '' : s).replace(/[\s,;]+$/g, '').replace(/^[\s,;]+/g, '').trim();
  const STOP = new Set(['and', 'the', 'pvt', 'private', 'ltd', 'limited', 'llp', 'llc', 'inc', 'co', 'corp', 'corporation', 'company', 'plc', 'fze', 'fzco', 'of', 'wll', 'pjsc', 'bsc', 'gmbh', 'pte', 'sdn', 'bhd', 'spc', 'srl', 'nv', 'bv']);
  const CO_ALIAS = { 'l t': 'larsen toubro', 'lnt': 'larsen toubro', 'l t hed': 'larsen toubro heavy engineering', 'lthed': 'larsen toubro heavy engineering' };
  function normCompany(s) {
    let t = String(s || '').toLowerCase().replace(/\b(?:[a-z]\.){2,}/g, m => m.replace(/\./g, '')).replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !STOP.has(w)).join(' ');
    return CO_ALIAS[t] || t;
  }
  const CODES = { '91': 'India', '971': 'United Arab Emirates', '966': 'Saudi Arabia', '974': 'Qatar', '968': 'Oman', '965': 'Kuwait', '973': 'Bahrain', '44': 'United Kingdom', '49': 'Germany', '33': 'France', '39': 'Italy', '31': 'Netherlands', '34': 'Spain', '61': 'Australia', '64': 'New Zealand', '65': 'Singapore', '60': 'Malaysia', '62': 'Indonesia', '63': 'Philippines', '66': 'Thailand', '84': 'Vietnam', '86': 'China', '81': 'Japan', '82': 'South Korea', '20': 'Egypt', '234': 'Nigeria', '27': 'South Africa', '254': 'Kenya', '260': 'Zambia', '255': 'Tanzania', '233': 'Ghana', '55': 'Brazil', '52': 'Mexico', '54': 'Argentina', '56': 'Chile', '57': 'Colombia', '51': 'Peru', '964': 'Iraq', '962': 'Jordan', '961': 'Lebanon', '92': 'Pakistan', '880': 'Bangladesh', '94': 'Sri Lanka', '977': 'Nepal', '98': 'Iran', '90': 'Turkey', '1': 'United States of America', '7': 'Russia', '77': 'Kazakhstan' };
  const TLD = { in: 'India', ae: 'United Arab Emirates', sa: 'Saudi Arabia', qa: 'Qatar', om: 'Oman', kw: 'Kuwait', bh: 'Bahrain', uk: 'United Kingdom', de: 'Germany', fr: 'France', it: 'Italy', nl: 'Netherlands', au: 'Australia', sg: 'Singapore', my: 'Malaysia', id: 'Indonesia', th: 'Thailand', vn: 'Vietnam', cn: 'China', jp: 'Japan', kr: 'South Korea', eg: 'Egypt', ng: 'Nigeria', za: 'South Africa', ke: 'Kenya', br: 'Brazil', mx: 'Mexico', iq: 'Iraq', jo: 'Jordan', pk: 'Pakistan', bd: 'Bangladesh', lk: 'Sri Lanka', kz: 'Kazakhstan' };
  function phoneCountry(raw) { // only when the number carries a country code (+ or 00 in front) or is an Indian 10-digit mobile
    const s = cleanPhone(raw), d = digits(s); if (!d) return '';
    let n = ''; if (s.startsWith('+')) n = d; else if (s.startsWith('00') && d.length > 8) n = d.slice(2);
    if (n) { for (const len of [3, 2, 1]) { const c = n.slice(0, len); if (CODES[c] && !(len === 1 && c === '7' && n.startsWith('77'))) return CODES[c]; } if (n.startsWith('77')) return 'Kazakhstan'; return ''; }
    if (d.length === 10 && /^[6-9]/.test(d)) return 'India';
    return '';
  }
  function emailCountry(e) { const m = /@[^@\s]+?\.([a-z]{2})$/.exec(String(e || '').trim().toLowerCase()); return m ? TLD[m[1]] || '' : ''; }
  const guessCountry = p => phoneCountry(p['Contact No']) || emailCountry(p.Email) || '';

  // ---- funnel (for reports): the ticks on the sheet, plus what the linked Marketing CRM lead has become
  const isOnsite = p => +p['Onsite Revenue'] > 0;
  const quoteInr = (p, link) => (link && +link.quote > 0 ? +link.quote : +p['Quotation Value'] || 0);
  const wonInr = (p, link) => (link && +link.revenue > 0 ? +link.revenue : +p['Revenue Generated'] || 0) + (+p['Onsite Revenue'] || 0);
  const FUNNEL = [
    ['Captured', () => true], ['Contacted', p => p.Attempts > 0 || p.Called || p['Mail Sent']], ['Responded', p => p.Answered || p['Mail Opened']], ['Meeting set', p => p['Meeting Set']],
    ['Requirement identified', p => (RANK[p.Stage] || 0) >= 3 || p['RFQ Received']], ['RFQ received', p => p['RFQ Received']],
    ['Quoted', (p, l) => p['Quotation Sent'] || quoteInr(p, l) > 0 || (l && /quotation sent|order won|order lost/i.test(l.disposition || ''))], ['Won', (p, l) => wonInr(p, l) > 0 || (l && /order won/i.test(l.disposition || ''))],
  ];

  return { FIELDS, FMAP, GROUP, EFIELDS, EMAP, DISCOVERY, DISC_KEYS, CTYPE, discoverySummary, STAGES, RANK, ACTIVE, OUTCOMES, TYPES, isActive, applyActivity, autoStage, derive, corpDomain, digits, cleanPhone, normCompany, phoneCountry, emailCountry, guessCountry, quoteInr, wonInr, isOnsite, FUNNEL };
});
