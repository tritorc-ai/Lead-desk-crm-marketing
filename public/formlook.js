/* Lead and prospect forms in the Lead Desk look (shared by both workspaces).
   Runs after a form is built: the real inputs stay in place (and are what gets saved); this only adds friendlier controls
   that write into them: segmented choices, a star rating, chips for short multi-choice lists, points per answer, copy buttons. */
'use strict';
const FL_SEG = ['Visit Status', 'Whether Ongoing', 'Existing Customer', 'Priority', 'Possible Distributor', 'Project In Hand', 'Planned Shutdown', 'Buy Rent Service', 'Budget Status', 'Holds Stock'];
const FL_PTS = { 'Company Size': 'Company Size', 'Possible Distributor': 'Possible Distributor', 'Other Verticals': 'Other Verticals', 'Account Type': 'Account Type', 'Province / Region': 'Province / Region', 'Worth Doing Business With': 'Worth Doing Business With', 'Purchase Timeline': 'Purchase Timeline', 'Visit Status': 'Sales visit', 'Salesperson Rating': 'Salesperson rating' };
const flEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const flFire = el => { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const flDate = s => (CRM.isYmd(s) ? +s.slice(8) + ' ' + CRM.MON[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4) : '');

function flOptions(k, rec) { // the list behind a dropdown, in either workspace
  try { const f = FM[k]; if (!f) return []; return optionsFor.length > 1 ? optionsFor({ f, k }, rec) : optionsFor(f); } catch (e) { return []; }
}
// a <select> becomes a row of buttons; the select stays (hidden) and is what is saved
function flSegment(sel) {
  if (sel.dataset.fl) return; sel.dataset.fl = 1;
  const opts = [...sel.options].filter(o => o.value && o.value !== '__new__'), hasNotSet = opts.some(o => /^not set$/i.test(o.value));
  const items = (hasNotSet ? [] : [{ v: '', t: 'Not set' }]).concat(opts.map(o => ({ v: o.value, t: o.textContent })));
  const box = document.createElement('div'); box.className = 'sg flseg'; box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', sel.name);
  const draw = () => { box.innerHTML = items.map(i => `<button type="button" role="radio" data-v="${flEsc(i.v)}" aria-checked="${sel.value === i.v || (!sel.value && /^not set$/i.test(i.v))}" class="${sel.value === i.v || (!sel.value && /^not set$/i.test(i.v)) ? 'on' : ''}"${sel.disabled ? ' disabled' : ''}>${flEsc(i.t)}</button>`).join(''); };
  draw(); box.onclick = e => { const b = e.target.closest('button'); if (!b || sel.disabled) return; sel.value = b.dataset.v; draw(); flFire(sel); };
  sel.hidden = true; sel.after(box);
}
function flStars(sel) {
  if (sel.dataset.fl) return; sel.dataset.fl = 1;
  const box = document.createElement('div'); box.className = 'flstars'; box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', 'Salesperson rating');
  const draw = () => { const r = +sel.value || 0; box.innerHTML = [1, 2, 3, 4, 5].map(n => `<button type="button" role="radio" aria-checked="${r === n}" aria-label="${n} of 5" data-n="${n}" class="${n <= r ? 'on' : ''}"${sel.disabled ? ' disabled' : ''}>★</button>`).join('') + (r && !sel.disabled ? '<button type="button" class="clr" data-n="0">Clear</button>' : ''); };
  draw(); box.onclick = e => { const b = e.target.closest('button'); if (!b || sel.disabled) return; const n = +b.dataset.n; sel.value = n ? String(n) : ''; draw(); flFire(sel); };
  sel.hidden = true; sel.after(box);
}
function flChips(hidden, rec) { // short multi-choice lists: one chip per choice
  if (hidden.dataset.fl) return; const btn = hidden.parentNode.querySelector('.msb[data-ms]'); if (!btn) return;
  const base = flOptions(hidden.name, rec); if (!base.length || base.length > 12) return; hidden.dataset.fl = 1;
  // Rejected Reason: Junk shows only the junk reasons, Unqualified only the unqualified ones (any other disposition shows both)
  const frm = hidden.form, dispEl = () => (frm && frm.elements.Disposition) || null;
  const cur = () => { const de = dispEl(), d = de ? String(de.value || '').toLowerCase() : '', L = (typeof S !== 'undefined' && S.M && S.M.lists) || {}; if (hidden.name !== 'Rejected Reason') return base; if (/^junk/.test(d) && L['Junk Reason']) return L['Junk Reason']; if (/^unqual/.test(d) && L['Unqualified Reason']) return L['Unqualified Reason']; return base; };
  let opts = cur();
  const box = document.createElement('div'); box.className = 'flchips';
  const draw = () => { opts = cur(); const have = CRM.splitMulti(hidden.value); const all = opts.concat(have.filter(v => !opts.includes(v))); box.innerHTML = all.map(v => `<button type="button" aria-pressed="${have.includes(v)}" class="${have.includes(v) ? 'on' : ''}"${btn.disabled ? ' disabled' : ''}>${flEsc(v)}</button>`).join(''); };
  draw(); box.onclick = e => {
    const b = e.target.closest('button'); if (!b || btn.disabled) return; const v = b.textContent, have = CRM.splitMulti(hidden.value);
    hidden.value = CRM.joinMulti(have.includes(v) ? have.filter(x => x !== v) : have.concat(v)); btn.innerHTML = flEsc(hidden.value) || '<span class="mut">choose…</span>'; draw(); flFire(hidden);
  };
  hidden.addEventListener('input', () => draw()); // the same value can be shown in two places on the form: keep them in step
  // Order Lost: the panel beside Disposition shows the LOST reasons (saved in 'Lost reason'), not the rejected ones
  const lostEl = frm && frm.elements['Lost Disposition After Quotation'];
  if (hidden.name === 'Rejected Reason' && lostEl) {
    const isLost = () => { const de = dispEl(); return !!de && /lost/i.test(de.value || ''); };
    const lab = hidden.closest('label'), span = lab && lab.querySelector('span'), orig = span ? span.textContent : '';
    const box2 = document.createElement('div'); box2.className = 'flchips'; btn.after(box2);
    const lostOpts = () => (((typeof S !== 'undefined' && S.M && S.M.lists) || {})['Lost Reason']) || [];
    const lostBtn = () => lostEl.parentNode.querySelector('.msb[data-ms]');
    const draw2 = () => { const on = isLost(); box.hidden = on; box2.hidden = !on; if (span) span.textContent = on ? 'Lost Reason' : orig; if (!on) return; const have = CRM.splitMulti(lostEl.value), lo = lostOpts(), all = lo.concat(have.filter(v => !lo.includes(v))); box2.innerHTML = all.map(v => `<button type="button" aria-pressed="${have.includes(v)}" class="${have.includes(v) ? 'on' : ''}"${btn.disabled ? ' disabled' : ''}>${flEsc(v)}</button>`).join(''); };
    box2.onclick = e => { const b = e.target.closest('button'); if (!b || btn.disabled) return; const v = b.textContent, have = CRM.splitMulti(lostEl.value); lostEl.value = CRM.joinMulti(have.includes(v) ? have.filter(x => x !== v) : have.concat(v)); const lb = lostBtn(); if (lb) lb.innerHTML = flEsc(lostEl.value) || '<span class="mut">choose\u2026</span>'; flFire(lostEl); draw2(); };
    frm.addEventListener('change', e => { if (e.target && (e.target.name === 'Disposition' || e.target.name === 'Lost Disposition After Quotation')) draw2(); });
    lostEl.addEventListener('input', draw2); draw2();
  }
  if (hidden.name === 'Rejected Reason' && frm) frm.addEventListener('change', e => { // changing the disposition: drop reasons that belong to the other kind, show the right list
    if (!e.target || e.target.name !== 'Disposition') return; const o = cur();
    if (/^(junk|unqual)/i.test(e.target.value || '')) { const keep = CRM.splitMulti(hidden.value).filter(v => o.includes(v)); if (keep.length !== CRM.splitMulti(hidden.value).length) { hidden.value = CRM.joinMulti(keep); btn.innerHTML = flEsc(hidden.value) || '<span class="mut">choose\u2026</span>'; flFire(hidden); } }
    draw();
  });
  btn.hidden = true; btn.after(box);
}
function flCopy(form, k) {
  const el = form.elements[k]; if (!el || el.dataset.flc) return; el.dataset.flc = 1;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'flcopy'; b.textContent = 'Copy'; b.title = 'Copy ' + k;
  b.onclick = async () => { const v = el.value.trim(); if (!v) return; try { await navigator.clipboard.writeText(v); } catch (e) { const t = document.createElement('textarea'); t.value = v; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); } b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1400); };
  const w = document.createElement('div'); w.className = 'flinrow'; el.before(w); w.appendChild(el); w.appendChild(b);
}
function flPoints(form) { // "+20/20" beside each lead-quality answer, live
  const marks = {};
  Object.keys(FL_PTS).forEach(k => {
    const el = form.elements[k]; if (!el) return; const lab = el.closest('label'); if (!lab) return;
    lab.classList.add('flq'); const s = document.createElement('span'); s.className = 'flpts'; lab.appendChild(s); marks[k] = s;
  });
  const sec = form.querySelector('.sec.c'); if (sec) sec.classList.add('flqsec');
  const upd = () => {
    const t = {}; Object.keys(FL_PTS).forEach(k => { if (form.elements[k]) t[k] = form.elements[k].value; });
    const sc = CRM.score(t), by = {}; sc.parts.forEach(p => (by[p.label] = p));
    Object.entries(marks).forEach(([k, s]) => { const p = by[FL_PTS[k]]; if (!p) return; const set = !!String(t[k] || '').trim() && !/^not set$/i.test(t[k]); s.innerHTML = set ? `<b>+${p.pts}</b>/${p.max}` : `<b>–</b>/${p.max}`; s.classList.toggle('got', set && p.pts > 0); });
  };
  upd(); form.addEventListener('input', upd); form.addEventListener('change', upd);
}
function flTimeline(l) { // read-only summary at the top of the follow-up tab
  const box = (cls, lab, v) => `<div class="fltl-k ${cls}"><div>${lab}</div><b>${v}</b></div>`;
  const lq = l['Time to Send Quotation'], op = l['Days to Open'], days = n => (n === '' || n == null ? '—' : n + (+n === 1 ? ' day' : ' days'));
  const mi = window.brevoInfo ? brevoInfo(l) : null;
  const mail = !mi ? '' : mi.s === 'noemail' ? 'No e-mail address' : mi.ls ? (MAIL_LAB[mi.s] + ' · last sent ' + new Date(mi.ls).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })) : MAIL_LAB[mi.s];
  return `<div class="sec fltl"><h4>Timeline</h4><div class="fltl-g">
    <div><span>Enquiry received</span><b>${flEsc(flDate(l.Date)) || '—'}</b></div><div><span>Lead opened by sales</span><b>${flEsc(flDate(l['Lead Opened On'])) || '—'}</b></div>
    <div><span>Quotation sent</span><b>${flEsc(flDate(l['Quotation Sent Date'])) || '—'}</b></div><div><span>Next follow-up</span><b>${flEsc(flDate(l['Next Follow-up'])) || '—'}</b></div>
    ${mail ? `<div><span>E-mail (Brevo)</span><b>${flEsc(mail)}</b></div>` : ''}</div>
    <div class="fltl-ks">${box('k-lav', 'Lead → quote', days(lq))}${box('k-blue', 'Lead sent → opened', days(op))}</div></div>`;
}
// called by the lead form (kind 'lead') and the prospect form (kind 'prospect')
function formLook(d, rec, o) {
  o = o || {}; const form = d.querySelector('form#lf'); if (!form) return;
  d.classList.add('fl-drawer');
  // header: person as the title, role and company under it, round close button
  const hrow = d.querySelector('.dh .hrow'), h2 = hrow && hrow.querySelector('h2');
  if (h2 && !o.isNew) {
    const nm = rec.Name || rec['Company Name'] || h2.textContent, sub = [rec.Designation, rec.Name ? rec['Company Name'] : ''].filter(Boolean).join(' · ');
    const w = document.createElement('div'); w.className = 'flh'; h2.before(w); h2.textContent = nm; w.appendChild(h2);
    if (sub) { const s = document.createElement('div'); s.className = 'flsub'; s.title = sub; s.textContent = sub; w.appendChild(s); }
  }
  if (hrow && !hrow.querySelector('.flx')) { const x = document.createElement('button'); x.type = 'button'; x.className = 'flx'; x.setAttribute('aria-label', 'Close'); x.textContent = '×'; x.onclick = () => { const c = d.querySelector('#fCancel'); if (c) c.click(); else d.close(); }; hrow.appendChild(x); }
  d.querySelectorAll('.ftabs button').forEach(b => b.addEventListener('click', () => { const db = d.querySelector('.db'); if (db) db.scrollTop = 0; }));
  form.querySelectorAll('select').forEach(s => { if (FL_SEG.includes(s.name)) flSegment(s); });
  const rt = form.elements['Salesperson Rating']; if (rt && rt.tagName === 'SELECT') flStars(rt);
  form.querySelectorAll('input[type=hidden][name]').forEach(h => { if (FM[h.name] && FM[h.name].t === 'm') flChips(h, rec); });
  ['Email', 'Contact No'].forEach(k => flCopy(form, k));
  if (o.kind === 'lead') {
    flPoints(form);
    const pb = form.querySelector('[data-pane="B"]'); if (pb && !o.isNew && !pb.querySelector('.fltl')) pb.insertAdjacentHTML('afterbegin', flTimeline(rec));
    if (pb && !o.isNew && window.erpLinksHTML) erpLinksHTML(rec.id).then(h => { const t = pb.querySelector('.fltl'); if (h && t) t.insertAdjacentHTML('beforeend', h); });
  }
}
