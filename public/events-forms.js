/* Event & webinar prospects: forms, follow-up log, hand-over to the Marketing CRM, events list, import / export, admin. */
'use strict';
const A_SECTIONS = [
  ['Who they are', ['Captured On', 'Event', 'Source Type', 'Captured By', 'Name', 'Designation', 'Company Name', 'Email', 'Contact No', 'Country', 'Location']],
  ['Their business', ['Sector', 'Existing Customer']],
  ['What they said at the stall / in the webinar', ['Interest']],
];
const B_SECTIONS = [
  ['Follow-up', ['Owner', 'Stage', 'Priority', 'Next Follow-up']], ['Calls and mails', ['Called', 'Answered', 'Mail Sent', 'Mail Opened']],
  ['Discovery call: what to ask', P.DISC_KEYS], ['Meeting', ['Meeting Set', 'Meeting On', 'Meeting Location/Link']],
  ['Qualification: what kind of prospect is this?', ['Company Size', 'Possible Distributor', 'Other Verticals', 'Worth Doing Business With', 'Key Account Name', 'Purchase Timeline']], ['In-person visit', ['Visit Status', 'Visit Date', 'Who Goes', 'Visit Purpose', 'Visit Outcome']],
  ['Requirement and notes', ['Requirement', 'Comment']], ['If not interested', ['Not Interested Reason']], ['RFQ and sales', ['RFQ Received', 'RFQ Date', 'RFQ Lead No', 'Quotation Sent', 'Quotation Value', 'Revenue Generated', 'Onsite Revenue']],
];
const optHTML = (list, cur, addNew) => '<option value=""></option>' + list.map(o => `<option value="${esc(o)}"${o === cur ? ' selected' : ''}>${esc(o)}</option>`).join('') + (cur && !list.includes(cur) ? `<option value="${esc(cur)}" selected>${esc(cur)} (not in list)</option>` : '') + (addNew ? '<option value="__new__">＋ Add new…</option>' : '');
function ctl(f, p, dis, lists) {
  const v = p[f.k] == null ? '' : p[f.k], n = `name="${esc(f.k)}"`, d = dis || f.ro ? ' disabled' : '', req = f.req ? ' <span style="color:var(--danger)">*</span>' : '', wide = f.t === 'x' ? ' wide' : '';
  if (f.t === 'b') return `<label class="chk"><input type="checkbox" ${n} ${v ? 'checked' : ''}${d}>${esc(f.k)}</label>`;
  let inner;
  if (f.t === 'a') inner = `<input class="ro" readonly value="${esc(f.k === 'Source Type' || f.k === 'RFQ Lead No' ? v : v)}">`;
  else if (f.t === 'm') inner = `<button type="button" class="msb" data-ms="${esc(f.k)}"${d}>${esc(v) || '<span class="mut">choose…</span>'}</button><input type="hidden" ${n} value="${esc(v)}">`;
  else if (f.t === 'x') inner = `<textarea ${n} rows="3"${d}>${esc(v)}</textarea>`;
  else if (f.t === 'd') inner = `<input type="date" ${n} value="${esc(v)}"${d}>`;
  else if (f.t === 'n') inner = `<input type="number" step="any" ${n} value="${esc(v)}"${d}>`;
  else if (f.t === 's') inner = `<select ${n}${d}>${optHTML((lists && lists[f.k]) || (f.k === 'Event' ? optionsFor(f) : S.M.lists[f.list] || []), v, !dis && f.open && canA())}</select>`;
  else inner = `<input type="text" ${n} value="${esc(v)}"${d}>`;
  if (f.k === 'Event' && !dis && !p.id && canA()) inner = inner.replace('</select>', '<option value="__newevent__">＋ New event, exhibition or webinar…</option></select>'); // add it right here, no trip to another tab
  return `<label class="${wide}"><span>${esc(f.lab || f.k)}${req}</span>${inner}</label>`;
}
// ---------------------------------------------------------------- discovery call: show only the questions that fit this customer
function discWire(form, rec) {
  if (!form || !form.elements['Project In Hand']) return;
  const read = () => { const o = Object.assign({}, rec); P.DISC_KEYS.forEach(k => { const el = form.elements[k]; if (el) o[k] = el.value; }); return o; };
  const sec = form.elements['Project In Hand'].closest('.sec');
  if (sec && !sec.querySelector('.dq-hint')) { sec.classList.add('dq'); sec.querySelector('h4').insertAdjacentHTML('afterend', '<p class="note dq-hint"></p>'); }
  const KIND = { 'Supplier/Dealers': 'a distributor / dealer', 'Service/Contracting Company': 'a contractor', 'End Users': 'an end user', EPC: 'an EPC company', Manufacturers: 'a manufacturer' };
  const upd = () => {
    const o = read(), ct = o['Customer Type'];
    P.DISC_KEYS.forEach(k => { const el = form.elements[k], lab = el && el.closest('label'); if (lab) lab.hidden = !P.DISCOVERY[k](o); });
    const h = sec && sec.querySelector('.dq-hint'); if (h) h.textContent = ct ? `Questions for ${KIND[ct] || ct}. More appear as you answer (project in hand, shutdown, another make of tools).` : 'Choose the kind of customer first: the questions then fit a distributor, an EPC company, a contractor, an end user or a manufacturer.';
  };
  upd(); form.addEventListener('change', upd); form.addEventListener('input', upd);
}
const fmtLog = a => `${C.fmtDate(a.on)} · ${esc(a.type)}: ${esc(a.outcome)}`;
function timelineHTML(p, max) {
  const log = (p.Log || []).map((a, i) => [a, i]).reverse().slice(0, max || 999);
  if (!log.length) return '<div class="mut" style="padding:6px 2px">Nothing logged yet.</div>';
  return log.map(([a, i]) => `<div class="tli"><b>${fmtLog(a)}</b> <span class="mut">by ${esc(a.by)}</span>${a.note ? `<div>${esc(a.note)}</div>` : ''}${canA() && max == null ? `<button type="button" class="lnk" data-del="${i}" title="Remove this line">remove</button>` : ''}</div>`).join('');
}
const NEXT_DAYS = { Planned: 0, Done: 7, 'No answer': 2, Busy: 1, 'Switched off': 2, 'Call back requested': 2, Answered: 7, Sent: 3, Opened: 3, Replied: 7, 'Message sent': 3, Bounced: 0, 'Wrong number': 0, Scheduled: 0, Held: 7, Cancelled: 2, Note: 0 };
function logBox(p) {
  const types = P.TYPES, outs = P.OUTCOMES[types[0]];
  return `<div class="sec b"><h4>Log a call, email or meeting</h4><div class="fg">
    <label>How<select id="lgType">${types.map(t => `<option>${t}</option>`).join('')}</select></label>
    <label>What happened<select id="lgOut">${outs.map(o => `<option>${o}</option>`).join('')}</select></label>
    <label>Date<input type="date" id="lgOn" value="${today()}"></label>
    <label>Next follow-up<input type="date" id="lgNext" value="${esc(p['Next Follow-up'] || '')}"></label>
    <label class="wide">Note<textarea id="lgNote" rows="2" placeholder="What was said, who to speak to next, what to send …"></textarea></label>
    <label>Stage afterwards<select id="lgStage"><option value="">(automatic)</option>${P.STAGES.map(s => `<option>${s}</option>`).join('')}</select></label>
    <label style="justify-content:flex-end"><button type="button" id="lgAdd">Add to the log</button></label></div></div>`;
}
function wireLog(root, p, done) {
  const q = id => root.querySelector('#' + id), out = q('lgOut'), type = q('lgType'), next = q('lgNext'); let auto = true;
  const suggest = () => { const n = NEXT_DAYS[out.value]; if (auto && n !== undefined) next.value = n ? addDays(q('lgOn').value || today(), n) : (p['Next Follow-up'] || ''); };
  type.onchange = () => { out.innerHTML = P.OUTCOMES[type.value].map(o => `<option>${o}</option>`).join(''); suggest(); }; out.onchange = suggest; next.oninput = () => (auto = false); q('lgOn').onchange = suggest;
  q('lgAdd').onclick = async () => {
    q('lgAdd').disabled = true;
    try {
      const r = await api('/api/p/activity', 'POST', { id: p.id, type: type.value, outcome: out.value, on: q('lgOn').value, note: q('lgNote').value, next: next.value, stage: q('lgStage').value });
      upsert(r.prospect); rerenderRow(r.prospect, 'Attempts'); drawQuick(); q('lgNote').value = ''; toast('Logged: ' + r.prospect['Last Outcome']); done(r.prospect);
    } catch (e) { toast(e.message, 'bad'); } finally { q('lgAdd').disabled = false; }
  };
}
function pills(p) {
  const l = lk(p);
  return `<span class="pill">${esc(p['Prospect No'] || 'New prospect')}</span><span class="pill">${esc(p.Event || '')}</span>${p.Stage ? chipHTML('Stage', p.Stage) : ''}${p['RFQ Lead No'] ? `<span class="pill" style="background:#d9f0e4">RFQ ${esc(p['RFQ Lead No'])}${l && l.exists ? ' · ' + esc(l.disposition || 'open') : ''}</span>` : ''}${p['Known In CRM'] ? `<span class="pill" style="background:#fbf0dc" title="Same email, company or company e-mail domain as leads already in the Marketing CRM">In Marketing CRM: ${p['Known In CRM']} lead${p['Known In CRM'] > 1 ? 's' : ''}${p['Known Lead No'] ? ', latest ' + esc(p['Known Lead No']) : ''}</span>` : ''}`;
}
function newProspect(carry) {
  const p = { id: '', Log: [] }; P.FIELDS.forEach(f => { if (f.t !== 'a') p[f.k] = f.t === 'b' ? false : ''; });
  const real = S.E.filter(x => x.Type !== 'In-person visit'), evs = S.f.Event && S.f.Event.size === 1 ? [...S.f.Event][0] : S.lastEvent || (real.length === 1 ? real[0].Name : ''); // never pre-select the visits bucket by accident
  return Object.assign(p, { 'Captured On': today(), Event: evs, Stage: 'New', 'Captured By': S.lastBy || '' }, carry || {});
}
function openForm(id, carry, tab) {
  const d = $('dlg'), isNew = !id, p = isNew ? newProspect(carry) : S.by.get(id); if (!p) return; d.style.width = '';
  const edA = canA(), edB = canB(); if (isNew && !edA) return toast('Only the events, marketing and admin teams can add prospects', 'warn');
  if (isNew && !S.E.length) return toast('Add the event or webinar first (Events & webinars tab)', 'warn');
  const sec = (title, keys, g, dis) => `<div class="sec ${g.toLowerCase()}"><h4>${esc(title)}</h4><div class="fg">${keys.map(k => ctl(FM[k], p, dis || (FM[k].t === 'a'))).join('')}</div></div>`;
  const noEvent = isNew && S.E.every(e => e.Type === 'In-person visit') ? '<div class="banner a"><b>No exhibition or webinar has been added yet.</b> Open the <i>Event, exhibition, webinar or visit</i> list below and choose <b>＋ New event, exhibition or webinar…</b>: you add it there and come straight back to this form. (In-person visits are filed under "In-person visits".)</div>' : '';
  const known = p['Known In CRM'] ? `<div class="banner">This person or company already appears in the Marketing CRM (${p['Known In CRM']} lead${p['Known In CRM'] > 1 ? 's' : ''}, latest ${esc(p['Known Lead No'])}). Check the history before calling, so an existing customer is not treated as a cold contact.</div>` : '';
  d.innerHTML = `<div class="dh"><div class="hrow">${picAvatarHTML('prospect', p, p['Company Name'], p.Name)}<h2>${isNew ? 'New prospect' : esc(p.Name || p['Company Name'] || 'Prospect')}</h2>${picLogoHTML(p['Company Name'])}</div><div class="meta">${pills(p)}</div><div class="ftabs"><button type="button" class="ta" data-tab="A">Captured details</button><button type="button" class="tb" data-tab="B">Follow-up</button>${isNew || !window.emailsPaneHTML ? '' : '<button type="button" class="te" data-tab="E">Emails</button>'}${ASK.st.can ? '<button type="button" class="td" data-tab="D">Ask Claude</button>' : ''}</div></div>
    <div class="db"><form id="lf" onsubmit="return false" autocomplete="off">
      <div data-pane="A">${picSectionHTML('prospect', p, { canPhoto: canB(), canLogo: canA(), photoLabel: 'Photo or business card', company: p['Company Name'] })}${noEvent}${edA ? '' : '<div class="banner a">These details were captured at the event. You can read them; the follow-up tab is yours to update.</div>'}${known}${A_SECTIONS.map(s => sec(s[0], s[1], 'A', !edA)).join('')}</div>
      <div data-pane="B" hidden>${ASK.st.can && ASK.st.configured && edA ? assessHTML() : ''}${isNew ? '<div class="banner a">Save the prospect first; then you can log calls and emails here.</div>' : edB ? logBox(p) + `<div class="sec b"><h4>Contact log</h4><div class="fg" style="display:block" id="tli">${timelineHTML(p)}</div></div>` : ''}${B_SECTIONS.map(s => sec(s[0], s[1], 'B', !edB)).join('')}</div>
      ${isNew || !window.emailsPaneHTML ? '' : `<div data-pane="E" hidden>${emailsPaneHTML('prospect')}</div>`}
    </form>${ASK.st.can ? '<div data-pane="D" hidden><div id="askForm"></div></div>' : ''}</div>
    <div class="df"><button type="button" id="fSave"${edA || edB ? '' : ' disabled'}>Save${isNew ? ' prospect' : ' changes'}</button>${isNew ? '<button type="button" class="g" id="fSaveNew">Save and add another</button>' : ''}<button type="button" class="g" id="fCancel">Close</button>
      ${!isNew && edA && !p['RFQ Lead Id'] ? '<button type="button" id="fConv" class="conv" title="Create an RFQ in the Marketing CRM from this prospect">Convert to RFQ →</button>' : ''}${p['RFQ Lead No'] ? '<button type="button" class="g" id="fOpenCrm">Open Marketing CRM</button>' : ''}
      <span class="grow"></span><span class="mut" style="font-size:12px">${p._at ? 'Last saved by ' + esc(p._by || '?') + ' on ' + esc(new Date(p._at).toLocaleString()) : ''}</span>${['admin', 'marketing'].includes(S.user.role) && !isNew ? '<button type="button" class="d" id="fDel">Delete</button>' : ''}</div>`;
  const form = $('lf'), show = t => { d.querySelectorAll('[data-pane]').forEach(x => (x.hidden = x.dataset.pane !== t)); d.querySelectorAll('.ftabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t)); };
  d.querySelectorAll('.ftabs button').forEach(b => (b.onclick = () => show(b.dataset.tab))); show(tab || (!edA && edB ? 'B' : 'A'));
  delete d.dataset.dirty; ['input', 'change'].forEach(ev => form.addEventListener(ev, e => { if (e.target.closest('#picSec')) return; if (!e.target.closest('.sec.b') || !e.target.id || !e.target.id.startsWith('lg')) d.dataset.dirty = '1'; }));
  d.oncancel = e => { if (d.dataset.dirty && !confirm('Close without saving your changes?')) e.preventDefault(); };
  form.addEventListener('click', e => {
    const b = e.target.closest('.msb'); if (!b || b.disabled) return; const k = b.dataset.ms, hid = form.elements[k], have = C.splitMulti(hid.value), opts = (S.M.lists[FM[k].list] || []).map(v => ({ v })); have.forEach(v => { if (!opts.some(o => o.v === v)) opts.push({ v, label: v + ' (not in list)' }); }); const sel = new Set(have);
    popover(b, pe => { pe.style.minWidth = Math.max(220, b.offsetWidth) + 'px'; checklist(pe, { opts, sel, onChange: () => { const v = C.joinMulti(opts.filter(o => sel.has(o.v)).map(o => o.v)); hid.value = v; b.innerHTML = esc(v) || '<span class="mut">choose…</span>'; hid.dispatchEvent(new Event('change', { bubbles: true })); } }); });
  });
  form.addEventListener('change', e => { // "＋ New event…" inside a new prospect: create the event, then come back to this form with what was typed
    if (e.target.name !== 'Event' || e.target.value !== '__newevent__') return; const carry = {}; P.FIELDS.forEach(fd => { if (fd.t === 'a' || fd.ro) return; const el = form.elements[fd.k]; if (el) carry[fd.k] = fd.t === 'b' ? el.checked : el.value; }); carry.Event = '';
    openEvent(null, ev => openForm(null, Object.assign(carry, { Event: ev.Name })), () => openForm(null, carry));
  });
  form.addEventListener('change', e => { if (e.target.tagName === 'SELECT' && e.target.value === '__new__') { const nm = e.target.name, v = (prompt('Add a new value for ' + nm + ':') || '').trim(); e.target.value = ''; if (v) { e.target.insertAdjacentHTML('beforeend', `<option value="${esc(v)}">${esc(v)}</option>`); e.target.value = v; } } });
  if (ASK.st.can) { const af = d.querySelector('#askForm'); if (af) askUI(af, { msgs: [], context: () => (p.id ? { kind: 'prospect', id: p.id } : null), prompts: p.id ? ASK_PROMPTS_PROSPECT : ['What kind of company would a prospect like this come from?'] }); assessWire(d, { kind: 'prospect', id: p.id, form, fields: ['Company Name', 'Country', 'Location', 'Sector', 'Designation', 'Customer Type', 'Interest', 'Requirement'] }); }
  if (!isNew && window.emailsWire) emailsWire(d, form, p, { kind: 'prospect' });
  picWire(d, 'prospect', p, { companyInput: form.elements['Company Name'], canPhoto: canB(), canLogo: canA(), photoLabel: 'Photo or business card', getCompany: () => (form.elements['Company Name'] ? form.elements['Company Name'].value : p['Company Name']), getName: () => (form.elements.Name ? form.elements.Name.value : p.Name) });
  if (!isNew && edB) {
    const sync = np => { ['Called', 'Answered', 'Mail Sent', 'Mail Opened', 'Meeting Set'].forEach(k => { const el = form.elements[k]; if (el) el.checked = !!np[k]; }); ['Stage', 'Next Follow-up'].forEach(k => { const el = form.elements[k]; if (el) el.value = np[k] || ''; }); d.querySelector('#tli').innerHTML = timelineHTML(np); d.querySelector('.meta').innerHTML = pills(np); Object.assign(p, np); };
    wireLog(d, p, sync);
    d.querySelector('#tli').onclick = async e => { const b = e.target.closest('[data-del]'); if (!b || !confirm('Remove this log line? The ticks stay as they are.')) return; try { const r = await api('/api/p/activity', 'DELETE', { id: p.id, index: +b.dataset.del }); upsert(r.prospect); rerenderRow(r.prospect, 'Attempts'); sync(r.prospect); } catch (er) { toast(er.message, 'bad'); } };
  }
  $('fCancel').onclick = () => { if (d.dataset.dirty && !confirm('Close without saving your changes?')) return; d.close(); };
  const save = again => async () => {
    const v = collect(form, edA, edB); if (!v) return;
    const wantRfq = v.Stage === 'RFQ received' && !isNew && !p['RFQ Lead Id'] && p.Stage !== 'RFQ received'; if (wantRfq) v.Stage = p.Stage || 'New'; // the stage only changes through the hand-over
    try {
      const r = await api('/api/p/prospects', 'POST', { prospect: Object.assign({ id: isNew ? undefined : p.id }, v) }); upsert(r.prospect); noticeOf(r); delete d.dataset.dirty; d.close(); toast('Saved ' + r.prospect['Prospect No']);
      if (isNew) { S.lastEvent = r.prospect.Event; S.lastBy = r.prospect['Captured By']; } renderCurrent(); if (wantRfq) return openConvert(r.prospect.id); if (again) openForm(null, { Event: r.prospect.Event, 'Captured On': r.prospect['Captured On'], 'Captured By': r.prospect['Captured By'] });
    } catch (e) { toast(e.message, 'bad'); }
  };
  $('fSave').onclick = save(false); if ($('fSaveNew')) $('fSaveNew').onclick = save(true);
  if ($('fConv')) $('fConv').onclick = () => { if (d.dataset.dirty && !confirm('You have unsaved changes in this form. Convert anyway? (Save first to keep them.)')) return; openConvert(p.id); };
  if ($('fOpenCrm')) $('fOpenCrm').onclick = () => toMarketing();
  if ($('fDel')) $('fDel').onclick = async () => { if (!confirm('Delete prospect ' + p['Prospect No'] + ' (' + (p.Name || p['Company Name']) + ') permanently?')) return; await api('/api/p/prospects', 'DELETE', { ids: [p.id] }); S.P = S.P.filter(x => x.id !== p.id); S.by.delete(p.id); d.close(); renderCurrent(); toast('Deleted'); };
  d.classList.remove('fl-drawer', 'ev-drawer'); if (window.formLook) formLook(d, p, { kind: 'prospect', isNew }); discWire($('lf'), p);
  d.showModal();
}
function collect(form, edA, edB) {
  const o = {}; let bad = false; form.querySelectorAll('label.bad').forEach(x => x.classList.remove('bad'));
  P.FIELDS.forEach(f => { if (f.t === 'a' || f.ro || (f.g === 'A' && !edA) || (f.g === 'B' && !edB)) return; const el = form.elements[f.k]; if (!el) return; o[f.k] = f.t === 'b' ? el.checked : el.value; if (f.req && !String(o[f.k]).trim()) { bad = true; el.closest('label').classList.add('bad'); } });
  if (bad) { toast('Please fill the fields marked in red (captured date and event are required)', 'warn'); const d = form.closest('dialog'); d.querySelector('.ftabs button[data-tab=A]').click(); const el = form.querySelector('label.bad'); if (el) el.scrollIntoView({ block: 'center' }); return null; }
  return o;
}
function openLog(id) {
  const p = S.by.get(id), d = $('dlg'); if (!p || !canB()) return; d.style.width = 'min(900px,96vw)'; d.classList.remove('fl-drawer', 'ev-drawer');
  d.innerHTML = `<div class="dh"><h2>${esc(p.Name || p['Company Name'])}</h2><div class="meta">${pills(p)}</div>${p['Company Name'] && p.Name ? `<div class="mut" style="margin-bottom:8px">${esc(p['Company Name'])}${p['Contact No'] ? ' · ' + esc(p['Contact No']) : ''}${p.Email ? ' · ' + esc(p.Email) : ''}</div>` : ''}</div>
    <div class="db">${logBox(p)}<form id="dqf" onsubmit="return false" autocomplete="off"><div class="sec b"><h4>Discovery call: what to ask</h4><div class="fg">${P.DISC_KEYS.map(k => ctl(FM[k], p, false)).join('')}</div><div class="row" style="margin-top:12px"><button type="button" id="dqSave">Save answers</button><span class="note" id="dqMsg"></span></div></div></form><div class="sec b"><h4>Recent contact</h4><div class="fg" style="display:block" id="lgHist">${timelineHTML(p, 4)}</div></div></div><div class="df"><button type="button" class="g" id="lgClose">Close</button><button type="button" class="g" id="lgFull">Open full form</button></div>`;
  wireLog(d, p, np => { d.querySelector('.meta').innerHTML = pills(np); d.querySelector('#lgHist').innerHTML = timelineHTML(np, 4); Object.assign(p, np); });
  const dq = $('dqf');
  if (window.flSegment) dq.querySelectorAll('select').forEach(x => { if (FL_SEG.includes(x.name)) flSegment(x); });
  if (window.flChips) dq.querySelectorAll('input[type=hidden][name]').forEach(h => flChips(h, p));
  discWire(dq, p);
  const dirty = () => { d.dataset.dirty = 1; $('dqMsg').textContent = 'Not saved yet'; }; dq.addEventListener('input', dirty); dq.addEventListener('change', dirty);
  $('dqSave').onclick = async () => {
    const ch = {}; P.DISC_KEYS.forEach(k => { const el = dq.elements[k]; if (el && String(el.value) !== String(p[k] ?? '')) ch[k] = el.value; });
    if (!Object.keys(ch).length) { $('dqMsg').textContent = 'Nothing changed'; return; }
    try { const r = await api('/api/p/prospects/patch', 'POST', { id, changes: ch }); upsert(r.prospect); Object.assign(p, r.prospect); noticeOf(r); delete d.dataset.dirty; $('dqMsg').textContent = 'Saved'; rerenderRow(r.prospect); }
    catch (e) { toast(e.message, 'bad'); }
  };
  const leave = () => !d.dataset.dirty || confirm('Your discovery answers are not saved. Leave anyway?');
  $('lgClose').onclick = () => { if (leave()) d.close(); }; $('lgFull').onclick = () => { if (!leave()) return; d.close(); openForm(id, null, 'B'); }; d.oncancel = e => { if (!leave()) e.preventDefault(); }; delete d.dataset.dirty; d.showModal();
}
async function openConvert(id) {
  const p = S.by.get(id), d = $('dlg'); d.style.width = 'min(700px,96vw)'; d.classList.remove('fl-drawer', 'ev-drawer'); let ex = []; try { ex = (await api('/api/p/matches?id=' + id)).leads; } catch (e) { /* not important */ }
  d.innerHTML = `<div class="dh"><h2>Convert to RFQ</h2><div class="meta">${pills(p)}</div></div><div class="db"><p style="margin-top:0">An RFQ is where the real work starts: quotation, follow-up, sale. This creates a new lead in the <b>Marketing CRM</b> for <b>${esc(p['Company Name'] || p.Name)}</b> with the contact details, the source (<b>${esc(p['Source Type'] || 'event')}: ${esc(p.Event)}</b>), the qualification answers and the requirement below. This prospect then becomes "RFQ received" and stays linked, so you can see what became of it.</p>
    ${ex.length ? `<div class="banner" id="cvEx"><b>These leads already exist in the Marketing CRM for this person or company.</b> If the RFQ is already entered there, link to it instead of creating a duplicate:${ex.map(l => `<div style="display:flex;gap:8px;align-items:center;margin-top:6px"><span style="flex:1"><b>${esc(l.no)}</b> · ${C.fmtDate(l.date)} · ${esc(l.name || l.company)} · ${esc(l.disposition || 'new')}<br><span class="mut">${esc(l.requirement)}</span></span><button type="button" class="g" data-link="${l.id}" ${l.taken ? 'disabled title="Already linked to another prospect"' : ''}>${l.taken ? 'Already linked' : 'Link to this lead'}</button></div>`).join('')}</div>` : ''}
    <div class="fg"><label>RFQ received on<input type="date" id="cvDate" value="${esc(p['RFQ Date'] || today())}"></label><label>Company<select id="cvEnt"><option>Tritorc</option><option>Ozat</option></select></label>
    <label class="full">Requirement (what they asked for)<textarea id="cvReq" rows="6">${esc([p.Requirement || p.Interest || '', P.discoverySummary(p) ? 'Discovery call: ' + P.discoverySummary(p) : ''].filter(Boolean).join('\n\n'))}</textarea></label></div><div class="err" id="cvErr"></div></div>
    <div class="df"><button type="button" id="cvGo">Create a new RFQ in the Marketing CRM</button><button type="button" class="g" id="cvX">Cancel</button></div>`; d.oncancel = null; delete d.dataset.dirty;
  $('cvX').onclick = () => d.close();
  const done = r => { d.innerHTML = `<div class="dh"><h2>${r.created ? 'RFQ created' : 'Linked'}</h2></div><div class="db"><p style="margin-top:0">${r.created ? `Lead <b>${esc(r.lead.no)}</b> now exists in the Marketing CRM, source "${esc(r.prospect['Source Type'])}", disposition Feedback Pending. The marketing team can assign it to a salesperson.` : `This prospect is now linked to the existing lead <b>${esc(r.lead.no)}</b>.`}</p>${r.warn && r.warn.length ? `<div class="banner">${esc(r.warn.join(' · '))}</div>` : ''}</div><div class="df"><button type="button" id="cvOpen">Open the Marketing CRM</button><button type="button" class="g" id="cvDone">Stay here</button></div>`; $('cvOpen').onclick = toMarketing; $('cvDone').onclick = () => d.close(); };
  const run = async body => {
    d.querySelectorAll('button').forEach(b => (b.disabled = true)); $('cvErr').textContent = '';
    try { const r = await api('/api/p/convert', 'POST', Object.assign({ id }, body)); upsert(r.prospect); S.links = await api('/api/p/links'); renderCurrent(); done(r); } catch (e) { $('cvErr').textContent = e.message; d.querySelectorAll('button').forEach(b => (b.disabled = false)); }
  };
  $('cvGo').onclick = () => run({ date: $('cvDate').value, entity: $('cvEnt').value, requirement: $('cvReq').value });
  d.querySelectorAll('[data-link]').forEach(b => (b.onclick = () => run({ linkLeadId: b.dataset.link })));
  d.showModal();
}

// ---------------------------------------------------------------- the events and webinars list
function eventStats(e) {
  const ps = S.P.filter(p => p['Event Id'] === e.id); let contacted = 0, resp = 0, rfq = 0, won = 0, quoted = 0;
  ps.forEach(p => { const l = lk(p); if (p.Attempts > 0 || p.Called || p['Mail Sent']) contacted++; if (p.Answered || p['Mail Opened']) resp++; if (p['RFQ Received']) rfq++; won += P.wonInr(p, l); quoted += P.quoteInr(p, l); });
  return { n: ps.length, contacted, resp, rfq, won, quoted };
}
function renderEvents() {
  EV.set.clear(); EV.anc = null;
  const evs = [...S.E].sort((a, b) => ((b['Start Date'] || '') < (a['Start Date'] || '') ? -1 : 1)), pc = (a, b) => (b ? Math.round(a / b * 100) + '%' : '–');
  $('evt').innerHTML = `<div class="bar">${canA() ? '<button id="evNew">+ New event or webinar</button>' : ''}<span class="mut">${evs.length} events and webinars. Prospects are always attached to one of these.</span><span id="evSelN" style="margin-left:10px;color:#1f4fbf;font-weight:600"></span></div>
    <div class="tscroll" style="max-height:none"><table class="tbl evtbl"><thead><tr><th class="evn" title="Row number: click one to select the whole row"></th><th>Event / webinar</th><th>Type</th><th>Date</th><th>Place</th><th>Team</th><th class="num">Cost (₹)</th><th class="num">Prospects</th><th class="num">Contacted</th><th class="num">Responded</th><th class="num">RFQs</th><th class="num">RFQ rate</th><th></th></tr></thead><tbody>${evs.map((e, i) => { const s = eventStats(e); return `<tr data-id="${e.id}"><td class="evn"><span class="rn" title="Click to select this row. Drag down to select several. Shift+click for a range, Ctrl+click to add or remove one.">${i + 1}</span></td><td><b>${esc(e.Name)}</b>${e.Status && e.Status !== 'Done' ? ` <span class="mut">(${esc(e.Status)})</span>` : ''}</td><td>${esc(e.Type)}</td><td>${e['Start Date'] ? C.fmtDate(e['Start Date']) + (e['End Date'] && e['End Date'] !== e['Start Date'] ? ' – ' + C.fmtDate(e['End Date']) : '') : '<span class="mut">no date</span>'}</td><td>${esc([e.City, e.Country].filter(Boolean).join(', '))}</td><td>${esc(e.Team || '')}</td><td class="num"${e.Costs && e.Costs.length ? ` title="${esc(e.Costs.map(c => c.h + ': ₹' + money2(c.t)).join('\n') + '\nBase ₹' + money2(e['Cost Base']) + ' + GST ₹' + money2(e['Cost GST']))}"` : ''}>${e.Cost ? money2(e.Cost) : ''}</td><td class="num"><a href="#" data-show="${e.id}" title="Show these prospects">${s.n}</a></td><td class="num">${pc(s.contacted, s.n)}</td><td class="num">${pc(s.resp, s.n)}</td><td class="num">${s.rfq}</td><td class="num">${pc(s.rfq, s.n)}</td><td>${canA() ? '<button class="g" data-addp title="Add a prospect to this event">+ Prospect</button> <button class="g" data-edit>Edit</button>' : ''}</td></tr>`; }).join('') || '<tr><td colspan="13" class="empty">No events yet. Add the first one, or import a follow-up sheet - the event is created from it.</td></tr>'}</tbody></table></div>`;
  if ($('evNew')) $('evNew').onclick = () => openEvent(null);
  $('evt').onclick = e => { const ap = e.target.closest('[data-addp]'); if (ap) return openForm(null, { Event: S.E.find(x => x.id === ap.closest('tr').dataset.id).Name }); const b = e.target.closest('[data-edit]'); if (b) return openEvent(b.closest('tr').dataset.id); const a = e.target.closest('[data-show]'); if (a) { e.preventDefault(); const ev = S.E.find(x => x.id === a.dataset.show); S.f = { Event: new Set([ev.Name]) }; S.quick = ''; showTab('grid'); filtersChanged(); } };
}
// ---- Excel-style row selection in the events table: click a row number (or drag over rows) to select whole rows;
// Shift+click selects a range, Ctrl+click adds or removes one row, Ctrl+A selects all, Esc clears, Ctrl+C copies the rows so they can be pasted into Excel.
const EV = { set: new Set(), anc: null, drag: false };
const evIds = () => [...$('evt').querySelectorAll('tbody tr[data-id]')].map(tr => tr.dataset.id);
function evPaint() {
  $('evt').querySelectorAll('tbody tr[data-id]').forEach(tr => tr.classList.toggle('rsel', EV.set.has(tr.dataset.id)));
  const n = $('evSelN'); if (n) n.textContent = EV.set.size > 1 ? EV.set.size.toLocaleString() + ' rows selected' : '';
}
function evRange(a, b) { const ids = evIds(), i = ids.indexOf(a), j = ids.indexOf(b); if (i < 0 || j < 0) return; EV.set = new Set(ids.slice(Math.min(i, j), Math.max(i, j) + 1)); }
document.addEventListener('mousedown', e => {
  const g = e.button === 0 && e.target.closest('#evt td.evn'); if (!g) return;
  const id = g.parentNode.dataset.id, mod = e.ctrlKey || e.metaKey; e.preventDefault();
  const box = $('evt'); box.setAttribute('tabindex', '-1'); box.focus({ preventScroll: true });
  if (e.shiftKey && EV.anc) evRange(EV.anc, id); else if (mod) { if (EV.set.has(id)) EV.set.delete(id); else EV.set.add(id); EV.anc = id; } else { EV.set = new Set([id]); EV.anc = id; }
  EV.drag = true; evPaint();
});
document.addEventListener('mousemove', e => {
  if (!EV.drag || !EV.anc) return; const el = document.elementFromPoint(e.clientX, e.clientY), tr = el && el.closest ? el.closest('#evt tbody tr[data-id]') : null;
  if (tr) { evRange(EV.anc, tr.dataset.id); evPaint(); }
});
document.addEventListener('mouseup', () => { EV.drag = false; });
document.addEventListener('keydown', e => {
  const box = $('evt'); if (!box || box.hidden || !box.contains(document.activeElement) || (e.target.matches && e.target.matches('input,select,textarea'))) return;
  const mod = e.ctrlKey || e.metaKey, k = e.key;
  if (mod && (k === 'a' || k === 'A')) { EV.set = new Set(evIds()); EV.anc = evIds()[0] || null; evPaint(); e.preventDefault(); }
  else if (mod && (k === 'c' || k === 'C') && EV.set.size) {
    const rows = [...box.querySelectorAll('tbody tr[data-id]')].filter(tr => EV.set.has(tr.dataset.id)), clean = x => x.textContent.replace(/\s+/g, ' ').trim();
    const head = [...box.querySelectorAll('thead th')].slice(1, -1).map(clean).join('\t');
    const text = [head].concat(rows.map(tr => [...tr.children].slice(1, -1).map(clean).join('\t'))).join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Copied ' + rows.length + ' row' + (rows.length === 1 ? '' : 's') + ' - paste them into Excel'), () => toast('Could not copy - your browser blocked it', 'warn')); e.preventDefault();
  } else if (k === 'Escape' && EV.set.size) { EV.set.clear(); evPaint(); e.preventDefault(); }
});
// ---------------------------------------------------------------- itemised event costs
const COST_HEADS = ['Space and Stall', 'Stall Design and Fabrication', 'Printing Wall Banner', 'Standees and Signage', 'Brochures and Catalogues', 'Gifts and Catalogues', 'Giveaways', 'Travel', 'Accommodation', 'Local Transport', 'Food and Hospitality', 'Shipping of Equipment', 'Customs and Clearance', 'Registration / Delegate Fees', 'Sponsorship', 'Webinar Platform', 'Advertising and Promotion', 'Photography and Video', 'Manpower / Hostess', 'Miscellaneous'];
const r2 = n => Math.round(n * 100) / 100, cnum = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; };
const money2 = n => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function costTotals(rows) { let b = 0, t = 0; rows.forEach(c => { b += c.u * c.q; t += c.u * c.q * (1 + c.g / 100); }); return { b: r2(b), g: r2(t - b), t: r2(t) }; }
function costRowHTML(c, i, ro) {
  const d = ro ? ' disabled' : '';
  return `<tr><td class="cs-n">${i + 1}</td><td><input class="cs-h" list="costHeads" value="${esc(c.h || '')}" placeholder="e.g. Space and Stall" aria-label="Heading"${d}></td>
    <td><input class="cs-u num" type="number" step="any" min="0" value="${c.u === '' || c.u == null ? '' : c.u}" aria-label="Cost per unit"${d}></td>
    <td><input class="cs-q num" type="number" step="any" min="0" value="${c.q === '' || c.q == null ? '' : c.q}" aria-label="Quantity"${d}></td>
    <td class="num cs-b"></td><td><input class="cs-g num" type="number" step="any" min="0" max="100" value="${c.g === '' || c.g == null ? 18 : c.g}" aria-label="GST percent"${d}></td>
    <td class="num cs-gv"></td><td class="num cs-t"></td><td>${ro ? '' : '<button type="button" class="cs-x" title="Remove this line" aria-label="Remove this line">×</button>'}</td></tr>`;
}
function costSectionHTML(e, ro) {
  let rows = Array.isArray(e.Costs) ? e.Costs.slice() : [];
  if (!rows.length && +e.Cost) rows = [{ h: 'Total cost (entered before itemised costs)', u: +e.Cost, q: 1, g: 0 }]; // older events kept their single total
  if (!rows.length && !ro) rows = [{ h: '', u: '', q: 1, g: 18 }];
  const used = new Set(COST_HEADS); S.E.forEach(x => (x.Costs || []).forEach(c => c.h && used.add(c.h)));
  return `<div class="sec a cs"><h4>Costs <span class="mut" style="font-weight:500;font-size:14px">· amounts in ₹; GST is added per line</span></h4>
    <datalist id="costHeads">${[...used].map(h => `<option value="${esc(h)}">`).join('')}</datalist>
    <div class="cs-wrap"><table class="cs-t"><colgroup><col class="c-n"><col><col class="c-u"><col class="c-q"><col class="c-b"><col class="c-g"><col class="c-gv"><col class="c-t"><col class="c-x"></colgroup><thead><tr><th class="cs-n">Sr</th><th>Heading</th><th class="num">Cost / unit</th><th class="num">Qty</th><th class="num">Base total</th><th class="num">GST %</th><th class="num">GST</th><th class="num">Total</th><th></th></tr></thead>
    <tbody>${rows.map((c, i) => costRowHTML(c, i, ro)).join('')}</tbody>
    <tfoot><tr><td></td><td><b>Total</b></td><td></td><td></td><td class="num" id="csB"></td><td></td><td class="num" id="csG"></td><td class="num" id="csT"></td><td></td></tr></tfoot></table></div>
    ${ro ? '' : '<button type="button" class="g" id="csAdd" style="margin-top:12px">+ Add cost line</button>'}
    <div class="note">The event's cost in the reports (cost per prospect, cost per RFQ) is the total including GST.</div></div>`;
}
function readCosts(d) {
  return [...d.querySelectorAll('.cs tbody tr')].map(tr => ({ h: tr.querySelector('.cs-h').value.trim(), u: cnum(tr.querySelector('.cs-u').value), q: cnum(tr.querySelector('.cs-q').value), g: cnum(tr.querySelector('.cs-g').value) })).filter(c => c.h || c.u);
}
function wireCosts(d, ro) {
  const tb = d.querySelector('.cs tbody'); if (!tb) return;
  const calc = () => {
    [...tb.rows].forEach((tr, i) => {
      const u = cnum(tr.querySelector('.cs-u').value), q = cnum(tr.querySelector('.cs-q').value), g = cnum(tr.querySelector('.cs-g').value), b = u * q;
      tr.querySelector('.cs-n').textContent = i + 1; tr.querySelector('.cs-b').textContent = b ? money2(b) : ''; tr.querySelector('.cs-gv').textContent = b ? money2(b * g / 100) : ''; tr.querySelector('.cs-t').textContent = b ? money2(b * (1 + g / 100)) : '';
    });
    const t = costTotals(readCosts(d)); $('csB').textContent = money2(t.b); $('csG').textContent = money2(t.g); $('csT').textContent = money2(t.t);
  };
  calc(); if (ro) return;
  tb.addEventListener('input', () => { calc(); d.dataset.dirty = 1; });
  tb.addEventListener('click', e => { const x = e.target.closest('.cs-x'); if (!x) return; x.closest('tr').remove(); if (!tb.rows.length) tb.insertAdjacentHTML('beforeend', costRowHTML({ h: '', u: '', q: 1, g: 18 }, 0, false)); calc(); d.dataset.dirty = 1; });
  $('csAdd').onclick = () => { tb.insertAdjacentHTML('beforeend', costRowHTML({ h: '', u: '', q: 1, g: 18 }, tb.rows.length, false)); calc(); tb.rows[tb.rows.length - 1].querySelector('.cs-h').focus(); };
}
function openEvent(id, after, back) {
  const d = $('dlg'), e = id ? S.E.find(x => x.id === id) : { Type: 'Exhibition', Status: 'Planned' }; d.style.width = 'min(760px,96vw)'; d.classList.remove('fl-drawer', 'ev-drawer'); const lists = { Type: S.M.lists['Event Type'], Status: S.M.lists['Event Status'], Team: S.M.lists.Team || [], Country: S.M.lists.Country };
  const ro = !canA(), sub = [e.Type, e['Start Date'] ? C.fmtDate(e['Start Date']) : '', [e.City, e.Country].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  d.innerHTML = `<div class="dh"><div class="hrow"><span class="av ev" aria-hidden="true">${e.Type === 'Webinar' ? '🖥' : e.Type === 'In-person visit' ? '🤝' : '🏷'}</span><div class="flh"><h2>${id ? esc(e.Name) : 'New event or webinar'}</h2>${id && sub ? `<div class="flsub">${esc(sub)}</div>` : ''}</div><button type="button" class="flx" aria-label="Close">×</button></div></div>
    <div class="db"><form id="ef" onsubmit="return false"><div class="sec a"><h4>Event details</h4><div class="fg">${P.EFIELDS.filter(f => f.k !== 'Cost' && f.k !== 'Notes').map(f => ctl(Object.assign({}, f, { open: 0 }), e, ro, lists)).join('')}</div></div>
    ${costSectionHTML(e, ro)}
    <div class="sec a"><h4>Notes</h4><div class="fg">${ctl(Object.assign({}, P.EMAP.Notes), e, ro, lists)}</div></div></form></div>
    <div class="df"><button type="button" id="evSave">Save</button><button type="button" class="g" id="evX">Close</button><span class="grow"></span>${['admin', 'marketing'].includes(S.user.role) && id ? '<button type="button" class="d" id="evDel">Delete</button>' : ''}</div>`; d.oncancel = null; delete d.dataset.dirty;
  let saved = false; if (back) d.addEventListener('close', function h() { d.removeEventListener('close', h); if (!saved) back(); }, { once: true });
  $('evX').onclick = () => d.close(); d.querySelector('.flx').onclick = () => d.close(); d.classList.add('fl-drawer', 'ev-drawer'); wireCosts(d, ro);
  $('evSave').onclick = async () => {
    const f = $('ef'), v = {}; P.EFIELDS.forEach(fd => { const el = f.elements[fd.k]; if (el) v[fd.k] = el.value; }); if (id) v.id = id;
    v.Costs = readCosts(d); v.Cost = v.Costs.length ? costTotals(v.Costs).t : '';
    try { const r = await api('/api/p/events', 'POST', { event: v }); const i = S.E.findIndex(x => x.id === r.event.id); if (i < 0) S.E.push(r.event); else S.E[i] = r.event; S.P = await api('/api/p/prospects'); S.by = new Map(S.P.map(p => [p.id, p])); saved = true; d.close(); toast('Saved ' + r.event.Name); renderEvents(); if (after) after(r.event); } catch (er) { toast(er.message, 'bad'); }
  };
  if ($('evDel')) $('evDel').onclick = async () => { if (!confirm('Delete "' + e.Name + '"?')) return; try { await api('/api/p/events', 'DELETE', { id }); S.E = S.E.filter(x => x.id !== id); d.close(); renderEvents(); toast('Deleted'); } catch (er) { toast(er.message, 'bad'); } };
  d.showModal();
}

// ---------------------------------------------------------------- import and export
window.loadXLSX = () => (window.XLSX ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/xlsx.full.min.js'; s.onload = ok; s.onerror = () => no(new Error('Could not load the Excel library from the CRM server')); document.head.appendChild(s); }));
const dnum = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5, serial = s => dnum(s) - dnum('1899-12-30'), stamp = () => new Date().toISOString().slice(0, 10);
async function exportRows(fmt, allCols) {
  const rows = currentRows(), cols = allCols ? S.cols : S.vis; if (!rows.length) return toast('There are no prospects to export with the current filters', 'warn');
  const val = (p, c) => { const v = cellVal(p, c); if (v == null) return ''; if (c.t === 'b') return v ? 'Yes' : ''; return v; }, head = cols.map(c => c.lab);
  if (fmt === 'csv') { const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"', a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [head.map(q).join(','), ...rows.map(p => cols.map(c => q(val(p, c))).join(','))].join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = 'prospects-' + stamp() + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return toast(rows.length + ' prospects exported'); }
  try { await loadXLSX(); } catch (e) { return toast(e.message, 'bad'); }
  const ws = XLSX.utils.aoa_to_sheet([head, ...rows.map(p => cols.map(c => val(p, c)))]);
  cols.forEach((c, ci) => { if (c.t === 'd') rows.forEach((p, ri) => { const v = p[c.k]; if (v && /^\d{4}-\d\d-\d\d$/.test(v)) ws[XLSX.utils.encode_cell({ r: ri + 1, c: ci })] = { t: 'n', v: serial(v), z: 'dd-mmm-yyyy' }; }); });
  ws['!cols'] = cols.map(c => ({ wch: Math.min(40, Math.max(10, c.lab.length + 2)) })); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Prospects'); XLSX.writeFile(wb, 'prospects-' + stamp() + '.xlsx'); toast(rows.length.toLocaleString() + ' prospects exported');
}
function renderIO() {
  const n = currentRows().length;
  $('io').innerHTML = `<div class="panel"><h3>Export</h3><p class="mut" style="margin-top:0"><b>${n.toLocaleString()} prospects</b> match the filters and sorting in the Prospects tab.</p><div class="row"><label>Columns <select id="exCols"><option value="vis">The columns I can see</option><option value="all">All columns</option></select></label><button id="exX">Download Excel (.xlsx)</button><button class="g" id="exC">Download CSV</button></div></div>
    ${canA() ? `<div class="panel"><h3>Import your follow-up sheet</h3><p class="mut" style="margin-top:0">Choose the Excel or CSV sheet kept for one event or webinar (the layout with <i>Name, Email, Contact no, Company</i> and the <i>Called / Answered / Mail Sent / Opened</i> ticks). If the file has several sheets, each sheet is treated as one event. You see a preview first; people already imported for the same event are recognised, so the same sheet can be imported again safely. Phone numbers are kept exactly as typed.</p>
      <div class="dz" id="dz">Drop the file here, or <label style="color:var(--primary);text-decoration:underline;cursor:pointer">browse<input type="file" id="impF" accept=".xlsx,.xlsm,.xls,.csv" hidden></label></div><div id="impS" style="margin-top:10px"></div></div>` : ''}`;
  $('exX').onclick = () => exportRows('xlsx', $('exCols').value === 'all'); $('exC').onclick = () => exportRows('csv', $('exCols').value === 'all'); if (canA()) wireImport();
}
async function postFile(path, file) { const r = await fetch(path, { method: 'POST', headers: { 'x-token': S.tok, 'Content-Type': 'application/octet-stream', 'x-filename': encodeURIComponent(file.name) }, body: file }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Upload failed (' + r.status + ')'); return j; }
function wireImport() {
  const inp = $('impF'), dz = $('dz'), out = $('impS');
  const go = async f => {
    if (!f) return; out.innerHTML = '<div class="mut">Reading “' + esc(f.name) + '”…</div>';
    try {
      const r = await postFile('/api/p/import/preview', f);
      out.innerHTML = r.sheets.map((s, i) => `<div class="panel" style="margin:0 0 10px;background:#fafbfd" data-i="${i}"><label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" class="ck inc" ${s.people || !s.existingEventId ? 'checked' : ''}> Sheet “${esc(s.sheetName)}”: ${s.people} people</label>
        <div class="fg" style="margin-top:8px"><label>Event or webinar name<input class="en" value="${esc(s.eventName)}"></label><label>Type<select class="et">${S.M.lists['Event Type'].map(t => `<option ${t === s.eventType ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label><label>Event date<input type="date" class="ed2"></label><label>City<input class="ec"></label></div>
        <div class="note" style="margin-top:6px">${s.existingEventId ? '<b>This event already exists</b>; people are added to it. ' : 'A new event will be created. '}${s.people ? `Ticks found: called ${s.flags.Called || 0}, answered ${s.flags.Answered || 0}, mail sent ${s.flags['Mail Sent'] || 0}, mail opened ${s.flags['Mail Opened'] || 0}. ` : '<b>No people in this sheet (an empty template)</b> - the event itself can still be created. '}${s.blank ? s.blank + ' empty rows ignored. ' : ''}${s.totals ? 'Totals row ignored. ' : ''}${s.dupExisting ? s.dupExisting + ' already imported. ' : ''}${s.dupFile ? s.dupFile + ' repeated in the sheet. ' : ''}${s.countryFilled ? s.countryFilled + ' have a country; ' : ''}${s.countryGuessable ? s.countryGuessable + ' more will get a country from the phone code or e-mail ending. ' : ''}${s.knownInCrm ? `<b>${s.knownInCrm} already appear in the Marketing CRM</b> (same email, company or company e-mail domain). ` : ''}${s.existingCustomers ? s.existingCustomers + ' comments say "existing customer". ' : ''}${s.unmapped.length ? 'Columns not imported: ' + esc(s.unmapped.join(', ')) + '.' : ''}</div>${s.sample.length ? `<div class="note">e.g. ${s.sample.map(esc).join(' | ')}</div>` : ''}</div>`).join('') +
        `<div class="row"><label><input type="radio" name="impMode" value="skip" checked> Skip people already in the event (recommended)</label><label><input type="radio" name="impMode" value="update"> Update them with the sheet's values</label></div><div class="row" style="margin-top:10px"><button id="impGo">Import</button><span class="note">A backup of the prospects is taken first.</span></div>`;
      $('impGo').onclick = async () => {
        const sheets = [...out.querySelectorAll('[data-i]')].map(b => ({ index: r.sheets[+b.dataset.i].index, include: b.querySelector('.inc').checked, event: { Name: b.querySelector('.en').value.trim(), Type: b.querySelector('.et').value, 'Start Date': b.querySelector('.ed2').value, City: b.querySelector('.ec').value } }));
        if (!sheets.some(s => s.include)) return toast('Tick at least one sheet', 'warn'); if (sheets.some(s => s.include && !s.event.Name)) return toast('Every sheet needs an event name', 'warn');
        $('impGo').disabled = true; $('impGo').textContent = 'Importing…';
        try {
          const res = await api('/api/p/import/commit', 'POST', { importId: r.importId, sheets, mode: out.querySelector('[name=impMode]:checked').value });
          S.P = await api('/api/p/prospects'); S.by = new Map(S.P.map(p => [p.id, p])); S.E = await api('/api/p/events'); S.links = await api('/api/p/links');
          out.innerHTML = `<div class="banner a"><b class="ok">Import finished.</b> ${res.added.toLocaleString()} prospects added${res.updated ? ', ' + res.updated + ' updated' : ''}${res.skipped ? ', ' + res.skipped + ' skipped (already there)' : ''}${res.events ? ', ' + res.events + ' new event' + (res.events > 1 ? 's' : '') : ''}. ${res.perEvent.map(e => esc(e.event) + ': ' + e.added + ' added').join(' · ')}. <button class="lnk" id="goGrid">Open the prospects</button></div>`;
          $('goGrid').onclick = () => { S.f = {}; S.quick = ''; showTab('grid'); filtersChanged(); };
        } catch (e) { out.insertAdjacentHTML('beforeend', `<div class="err">${esc(e.message)}</div>`); $('impGo').disabled = false; $('impGo').textContent = 'Import'; }
      };
    } catch (e) { out.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
  };
  inp.onchange = () => go(inp.files[0]); ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); })); ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); })); dz.addEventListener('drop', e => go(e.dataTransfer.files[0]));
}

// ---------------------------------------------------------------- admin
const P_LISTS = ['Follow-up Owner', 'Captured By', 'Tool Make', 'Not Interested Reason', 'Event Type', 'Event Status'];
function renderPAdmin() {
  $('adm').innerHTML = `<div class="panel"><h3>Dropdown lists</h3><p class="mut" style="margin-top:0">Country, Sector (industry) and Customer Type are shared with the Marketing CRM: edit them there (Admin, Dropdown lists). The stages (New, Contacted, In conversation, Requirement identified, RFQ received …) are fixed because the ticks and reports depend on them.</p>
    <div class="row"><label>List <select id="lsName">${P_LISTS.map(n => `<option>${esc(n)}</option>`).join('')}</select></label></div><textarea id="lsText" class="big" style="margin-top:8px;min-height:240px"></textarea><div class="row" style="margin-top:8px"><button id="lsSave">Save list</button></div></div>
    <div class="panel"><h3>Check against the Marketing CRM</h3><p style="margin-top:0">Each prospect is checked for an earlier lead with the same email, company name or company e-mail domain, so existing customers are not called cold. This runs when people are added or imported; press the button after many new leads were added to the Marketing CRM.</p><button class="g" id="rcGo">Re-check everyone now</button> <span class="note" id="rcMsg"></span></div>
    <div id="askAdm"></div>
    <div id="logoAdm"></div>
    <div class="panel"><h3>People and roles</h3><p style="margin-top:0">Sign-ins are shared with the Marketing CRM (Admin, Users). The role <b>events</b> can add and follow up prospects and convert them to RFQs; <b>marketing</b> and <b>admin</b> can do the same; <b>sales</b> can log follow-ups; <b>viewer</b> is read-only.</p></div>`;
  const load = () => { $('lsText').value = (S.M.lists[$('lsName').value] || []).join('\n'); }; $('lsName').onchange = load; load();
  $('lsSave').onclick = async () => { try { const r = await api('/api/p/list', 'PUT', { name: $('lsName').value, values: $('lsText').value.split('\n') }); S.M = r.masters; load(); toast('List saved'); } catch (e) { toast(e.message, 'bad'); } };
  renderAskAdmin($('askAdm')); renderLogoAdmin($('logoAdm'));
  $('rcGo').onclick = async () => { $('rcMsg').textContent = 'Checking…'; try { const r = await api('/api/p/recheck', 'POST'); S.P = await api('/api/p/prospects'); S.by = new Map(S.P.map(p => [p.id, p])); $('rcMsg').textContent = r.changed + ' prospect(s) updated.'; } catch (e) { toast(e.message, 'bad'); } };
}
