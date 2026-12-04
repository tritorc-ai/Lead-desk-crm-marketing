/* E-mail templates: the Emails tab of the lead form (pick a template, it is filled in from the lead) and the tag list used by Admin > Email templates.
   Templates live on the server (masters "emailTemplates", edited under Admin > Email templates). A {{tag}} in a template is replaced by the lead's value. */
(function () {
  const p2 = n => String(n).padStart(2, '0');
  const dateStr = d => p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear();
  const timeStr = d => { const h = d.getHours(); return p2(h % 12 || 12) + ':' + p2(d.getMinutes()) + ' ' + (h < 12 ? 'AM' : 'PM'); };
  const join = a => a.map(x => String(x || '').trim()).filter(Boolean).join(', ');

  // read the value as it is on screen right now (unsaved edits count), else as saved
  const val = (form, l, k) => { const e = form && form.elements[k]; return String(e ? e.value : l[k] == null ? '' : l[k]).trim(); };

  // [tag, label shown to people, sample value for the preview in Admin]
  const TAGS = [
    ['customer_name', 'Customer name', 'Alex Morgan'], ['company', 'Company', 'Morgan Engineering'], ['designation', 'Designation', 'Purchase Manager'], ['department', 'Department', 'Purchase'],
    ['customer_phone', 'Customer phone', '+91 98765 43210'], ['customer_email', 'Customer email', 'alex@morgan.example'], ['location', 'Location', 'Mumbai, Maharashtra'], ['country', 'Country', 'India'],
    ['product', 'Product / service', 'Controlled Bolting, Torque Wrenches, Square Drive Type'], ['requirement', 'Requirement', 'Please send a quote for a 3000 Nm hydraulic torque wrench.'],
    ['lead_source', 'Lead source', 'Inbound Email'], ['source_medium', 'Source medium', 'Paid'], ['lead_grade', 'Lead grade', 'B'], ['lead_no', 'Lead number', 'TT/26-27/0001'],
    ['salesperson', 'Salesperson', 'Omkar Chavan'], ['salesperson_phone', 'Salesperson phone', '+91 77189 67422'], ['salesperson_email', 'Salesperson email', 'omkar.chavan@tritorc.com'],
    ['team', 'Team', 'India (Domestic)'], ['team_manager', 'Team manager', 'Sandeep Shukla'], ['event', 'Event / webinar (prospects)', 'Webinars of Tritorc 2026 to 2027'], ['date', 'Today\'s date', dateStr(new Date())], ['time', 'Time now', timeStr(new Date())],
  ];
  const LABEL = {}; TAGS.forEach(t => (LABEL[t[0]] = t[1]));
  const SAMPLE = {}; TAGS.forEach(t => (SAMPLE[t[0]] = t[2]));

  function valuesOf(form, l, now, kind) {
    const g = k => val(form, l, k);
    const v = {
      customer_name: g('Name'), company: g('Company Name'), designation: g('Designation'), department: g('Department'), customer_phone: g('Contact No'), customer_email: g('Email'),
      location: g('Location'), country: g('Country'), product: join([g('Main Category'), g('Product Category'), g('Product Name')]) || g('Product/Service'), requirement: g('Requirement'),
      lead_source: g('Source'), source_medium: g('Source Medium'), lead_grade: String(l['Lead Grade'] || '').trim(), lead_no: String(l['Lead No'] || '').trim(),
      salesperson: g('Salesperson'), salesperson_phone: g('Salesperson Phone'), salesperson_email: g('Salesperson Email'), team: g('Team'), team_manager: g('Team Manager'),
      date: dateStr(now), time: timeStr(now), event: '',
    };
    if (kind === 'prospect') { // an event / webinar prospect: its follow-up owner is the salesperson, and the event takes the place of the lead source
      Object.assign(v, { department: '', product: g('Interest'), requirement: g('Requirement') || g('Interest'), lead_source: String(l['Source Type'] || '').trim(), source_medium: g('Event'), event: g('Event'), lead_grade: '', lead_no: String(l['Prospect No'] || '').trim(), salesperson: g('Owner'), salesperson_phone: '', salesperson_email: '', team: '', team_manager: '' });
      const c = ((typeof S !== 'undefined' && S.M && S.M.contacts) || {})[v.salesperson.toLowerCase()] || {}; v.salesperson_phone = c.phone || ''; v.salesperson_email = c.email || ''; // from Admin > Salesperson records when the owner's name matches
    }
    return v;
  }
  // replace {{tags}}; also report the tags that were empty on this lead and tags nobody knows
  function fill(text, v) {
    const empty = [], unknown = [];
    const out = String(text || '').replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (m, k0) => {
      const k = k0.toLowerCase();
      if (!(k in v)) { if (!unknown.includes(k)) unknown.push(k); return m; }
      if (!v[k]) { if (!empty.includes(k)) empty.push(k); return ''; }
      return v[k];
    });
    return { out, empty, unknown };
  }
  window.EmailTpl = { TAGS, LABEL, SAMPLE, valuesOf, fill };

  window.emailsPaneHTML = function (kind) {
    const what = kind === 'prospect' ? 'prospect' : 'lead';
    return `<div class="sec a"><h4>Send an email about this ${what}</h4>
      <p class="mut" style="margin:6px 0 10px;font-size:12px">Choose the type of email. It is filled in from this ${what}. Check it, then click <b>Send now</b> to send it from your own Outlook (you sign in to Microsoft once), or open it in Outlook to change it first. Admin and marketing users can add more types under Admin, Email templates.</p>
      <div class="fg"><label class="wide"><span>Send to</span><select id="emWho"></select></label>
      <label class="wide"><span>Type of email</span><select id="emTpl"></select></label>
      <label class="wide"><span>Salesperson details to use</span><select id="emSp"></select></label></div>
      <p id="emDesc" class="mut" style="margin:4px 0 10px;font-size:12px"></p>
      <p id="emHint" style="margin:0 0 10px;font-size:13px;color:#9a3412"></p>
      <div class="fg"><label class="wide"><span>To</span><input type="text" id="emTo"></label>
      <label class="wide"><span>Subject</span><input type="text" id="emSub"></label>
      <label class="wide"><span>Message</span><textarea id="emBody" rows="18" style="font-family:inherit"></textarea></label></div>
      <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button type="button" id="emSend" title="Sends this email from your own Outlook mailbox">Send now</button><button type="button" class="g" id="emOpen">Open in Outlook (browser)</button><button type="button" class="g" id="emCopy">Copy message</button><button type="button" class="g" id="emReset">Refill from lead</button></div>
      <p id="emSent" style="margin:10px 0 0;font-size:13px"></p><div id="emHist" style="margin-top:8px"></div></div>`;
  };

  window.emailsWire = function (d, form, l, opts) {
    const kind = opts && opts.kind === 'prospect' ? 'prospect' : 'lead', what = kind === 'prospect' ? 'prospect' : 'lead';
    const $d = id => d.querySelector('#' + id);
    // typing in a draft e-mail is not an unsaved change to the lead
    const pane = d.querySelector('[data-pane=E]'); ['input', 'change'].forEach(ev => pane.addEventListener(ev, e => e.stopPropagation()));
    const list = () => (S.M && S.M.emailTemplates) || [];
    const sel = $d('emTpl'), who = $d('emWho'), WHO = { customer: 'The customer', salesperson: 'The salesperson', other: 'Someone else' };
    who.innerHTML = Object.keys(WHO).filter(k => k !== 'other' || list().some(t => t.to === 'other')).map(k => `<option value="${k}">${WHO[k]}</option>`).join('');
    let lastEmpty = [];
    // the salesperson whose name / phone / e-mail go into the e-mail: the lead's own details, or anyone from Admin > Salesperson records
    const recs = () => (S.M && S.M.salespersons) || [], spSel = $d('emSp');
    const nice = s => { const n = String(s || '').trim(); return n && n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s.-])([a-z])/g, (m, p, c) => p + c.toUpperCase()) : n; }; // RIZWAN KHAN -> Rizwan Khan
    const fillSales = () => {
      const keep = spSel.value, groups = {}; recs().forEach((r, i) => { if (String(r.name || '').trim()) (groups[r.g || 'Other'] = groups[r.g || 'Other'] || []).push([i, r]); });
      const own = val(form, l, kind === 'prospect' ? 'Owner' : 'Salesperson');
      spSel.innerHTML = '<option value="">' + (kind === 'prospect' ? 'The follow-up owner of this prospect' : 'The salesperson on this lead') + (own ? ' (' + esc(own) + ')' : '') + '</option>' +
        Object.keys(groups).map(g => `<optgroup label="${esc(g)}">${groups[g].map(([i, r]) => `<option value="${i}">${esc(nice(r.name))}${r.email ? ' - ' + esc(r.email) : ''}</option>`).join('')}</optgroup>`).join('');
      if (keep !== undefined && [...spSel.options].some(o => o.value === keep)) spSel.value = keep;
    };
    const chosen = () => (spSel.value === '' ? null : recs()[+spSel.value] || null);
    const fillTemplates = () => { // only the templates written for the person chosen above
      const mine = list().filter(t => t.to === who.value);
      sel.innerHTML = mine.length ? mine.map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('') : '<option value="">(no email templates for this yet)</option>';
    };
    const render = () => {
      const t = list().find(x => x.id === sel.value);
      if (!t) { ['emTo', 'emSub', 'emBody'].forEach(id => ($d(id).value = '')); $d('emHint').textContent = ''; lastEmpty = []; $d('emDesc').textContent = 'There is no email template for ' + WHO[who.value].toLowerCase() + ' yet. An admin can add one under Admin, Email templates.'; return; }
      const v = EmailTpl.valuesOf(form, l, new Date(), kind), pick = chosen();
      if (pick) { v.salesperson = nice(pick.name); v.salesperson_phone = String(pick.phone || '').trim(); v.salesperson_email = String(pick.email || '').trim(); } // the person chosen above replaces the lead's own salesperson details
      const s = fill(t.subject, v), b = fill(t.body, v);
      $d('emDesc').textContent = t.desc || '';
      $d('emTo').value = t.to === 'customer' ? v.customer_email : t.to === 'salesperson' ? v.salesperson_email : '';
      $d('emSub').value = s.out; $d('emBody').value = b.out;
      lastEmpty = [...new Set([...s.empty, ...b.empty])];
      const bits = [];
      if (lastEmpty.length) bits.push('<b>Empty on this ' + what + ':</b> ' + lastEmpty.map(k => esc(EmailTpl.LABEL[k] || k)).join(', ') + (kind === 'prospect' ? ' (fill them in on the prospect and Save, add the owner under Admin, Salesperson records in the Marketing CRM, or pick another salesperson above)' : ' (fill them in on the Lead details tab and Save, add them under Admin, Salesperson records, or pick another salesperson above)'));
      const unk = [...new Set([...s.unknown, ...b.unknown])]; if (unk.length) bits.push('Unknown tag in the template: ' + unk.map(k => '{{' + esc(k) + '}}').join(', '));
      if (t.to === 'customer' && !v.customer_email) bits.push('the ' + what + ' has no ' + (kind === 'prospect' ? '' : 'customer ') + 'Email');
      if (t.to === 'salesperson' && !v.salesperson_email) bits.push('no email address for this salesperson');
      $d('emHint').innerHTML = bits.join(' · ');
    };
    who.onchange = () => { fillTemplates(); render(); }; sel.onchange = render; spSel.onchange = render; $d('emReset').onclick = render;
    $d('emCopy').onclick = async () => { try { await navigator.clipboard.writeText($d('emBody').value); toast('Message copied'); } catch (e) { $d('emBody').select(); toast('Press Ctrl+C to copy', 'warn'); } };
    $d('emOpen').onclick = () => {
      const to = $d('emTo').value.trim(); if (!to) return toast('Add the e-mail address in the To box first', 'warn');
      if (lastEmpty.length && !confirm('These details are empty on the ' + what + ': ' + lastEmpty.map(k => EmailTpl.LABEL[k] || k).join(', ') + '.\n\nOpen the draft anyway?')) return;
      // opens a ready-to-send draft in webmail in a new browser tab (nothing is sent until you press Send there)
      window.open('https://outlook.cloud.microsoft/mail/deeplink/compose?to=' + encodeURIComponent(to) + '&subject=' + encodeURIComponent($d('emSub').value) + '&body=' + encodeURIComponent($d('emBody').value), '_blank', 'noopener');
    };
    // ---- Send now: you sign in to Microsoft (a pop-up from Microsoft itself) and the e-mail is sent from your own Outlook mailbox through Microsoft Graph; it also lands in your Sent Items.
    const MS = { cfg: null, app: null, busy: false };
    const msCfg = async () => { if (MS.cfg) return MS.cfg; try { MS.cfg = await api('/api/mailcfg'); } catch (e) { MS.cfg = { clientId: '' }; } return MS.cfg; };
    const loadMsal = () => window.msal ? Promise.resolve() : (window.__msalP || (window.__msalP = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@azure/msal-browser@2.38.4/lib/msal-browser.min.js'; s.onload = ok; s.onerror = () => { window.__msalP = null; no(new Error('Could not load the Microsoft sign-in. Check the internet connection and try again.')); }; document.head.appendChild(s); })));
    const token = async cfg => {
      await loadMsal();
      if (!MS.app) MS.app = new msal.PublicClientApplication({ auth: { clientId: cfg.clientId, authority: 'https://login.microsoftonline.com/' + (cfg.tenantId || 'organizations'), redirectUri: location.origin + '/msal-redirect.html' }, cache: { cacheLocation: 'sessionStorage' } });
      const scopes = ['Mail.Send'], acct = MS.app.getAllAccounts()[0];
      if (acct) { try { return await MS.app.acquireTokenSilent({ scopes, account: acct }); } catch (e) { /* sign in again below */ } }
      return MS.app.acquireTokenPopup({ scopes, prompt: 'select_account' });
    };
    const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : dateStr(d) + ' ' + timeStr(d); };
    const history = async () => {
      const box = $d('emHist'); if (!box) return; const id = l && l.id; if (!id) { box.innerHTML = ''; return; }
      try { const r = await api('/api/maillog?lead=' + encodeURIComponent(id)); box.innerHTML = r.items.length ? '<div class="note" style="margin-bottom:4px">SENT FROM THE CRM</div>' + r.items.map(x => '<div style="font-size:12.5px;padding:3px 0;border-top:1px solid var(--line2)">' + esc(when(x.at)) + ' &middot; to <b>' + esc(x.to) + '</b> &middot; ' + esc(x.subject) + ' <span class="mut">(' + esc(x.by) + (x.from ? ', from ' + esc(x.from) : '') + ')</span></div>').join('') : ''; } catch (e) { /* the list is only a convenience */ }
    };
    $d('emSend').onclick = async () => {
      if (MS.busy) return; const cfg = await msCfg();
      if (!cfg.clientId) return toast(S.user && S.user.role === 'admin' ? 'Direct sending is not set up yet: Admin, Email templates, "Send directly from Outlook".' : 'Direct sending is not set up yet. Ask an admin to set it up (Admin, Email templates).', 'warn');
      const to = $d('emTo').value.split(/[;,]/).map(x => x.trim()).filter(Boolean), sub = $d('emSub').value.trim(), text = $d('emBody').value;
      if (!to.length) return toast('Add the e-mail address in the To box first', 'warn');
      const bad = to.find(a => !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(a)); if (bad) return toast('"' + bad + '" is not a valid e-mail address', 'warn');
      if (to.length > 10) return toast('At most 10 addresses in the To box', 'warn'); if (!sub) return toast('Add a subject first', 'warn'); if (!text.trim()) return toast('The message is empty', 'warn');
      const me = MS.app && MS.app.getAllAccounts()[0], who = me ? me.username : 'your Microsoft account (you will be asked to sign in)';
      if (!confirm('Send this email now?\n\nFrom: ' + who + '\nTo: ' + to.join(', ') + '\nSubject: ' + sub + (lastEmpty.length ? '\n\nThese details are EMPTY on the ' + what + ': ' + lastEmpty.map(k => EmailTpl.LABEL[k] || k).join(', ') : '') + '\n\nIt goes out straight away and cannot be taken back.')) return;
      MS.busy = true; const b = $d('emSend'), note = $d('emSent'); b.disabled = true; b.textContent = 'Sending…'; note.style.color = ''; note.textContent = '';
      try {
        const t = await token(cfg), from = (t.account && t.account.username) || '';
        const r = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', { method: 'POST', headers: { Authorization: 'Bearer ' + t.accessToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { subject: sub, body: { contentType: 'Text', content: text }, toRecipients: to.map(a => ({ emailAddress: { address: a } })) }, saveToSentItems: true }) });
        if (r.status !== 202) { let m = ''; try { const j = await r.json(); m = j && j.error && j.error.message; } catch (e2) { /* no details */ } throw new Error(m || 'Microsoft answered ' + r.status); }
        note.style.color = '#17724a'; note.textContent = 'Sent to ' + to.join(', ') + ' at ' + timeStr(new Date()) + (from ? ' from ' + from : '') + '.'; toast('Email sent to ' + to.join(', '));
        try { await api('/api/maillog', 'POST', { leadId: (l && l.id) || '', kind, to: to.join(', '), subject: sub, from }); } catch (e3) { /* the e-mail is sent; only the list entry is missing */ }
        history();
      } catch (e) {
        const m = String(e && (e.message || e.errorMessage) || e); note.style.color = '#b4412f';
        note.textContent = /popup_window_error|empty_window|user_cancelled|interaction_in_progress/i.test(m) ? 'The Microsoft sign-in window did not open or was closed. Allow pop-ups for this site and try again. Nothing was sent.' : /AADSTS65001|consent|Authorization_RequestDenied|ErrorAccessDenied|403/i.test(m) ? 'Microsoft did not allow sending (' + m.slice(0, 160) + '). An admin may need to approve the Mail.Send permission for the CRM app. Nothing was sent.' : 'Not sent: ' + m.slice(0, 200);
      } finally { MS.busy = false; b.textContent = 'Send now'; setTimeout(() => { b.disabled = false; }, 3000); }
    };
    // refill whenever the tab is opened, so edits made on the other tabs show up
    const tab = d.querySelector('.ftabs button[data-tab=E]'); if (tab) tab.addEventListener('click', () => { const keep = sel.value; fillSales(); fillTemplates(); if ([...sel.options].some(o => o.value === keep)) sel.value = keep; render(); history(); });
    fillSales(); fillTemplates(); render();
  };
})();
