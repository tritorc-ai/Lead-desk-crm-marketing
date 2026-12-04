/* Reminders: bell with a count, the list of what needs attention (with the context and a ready message for the salesperson),
   snooze, and desktop notifications. Shared by the Marketing CRM and the prospects workspace. */
'use strict';
const REM = { items: [], total: 0, hidden: 0, kind: '', first: true, base: document.title.replace(/^\(\d+\)\s*/, ''), panel: null, timer: 0 };
const REM_KINDS = { quote: 'Quotations to chase', followup: 'Follow-ups due', feedback: 'No feedback yet', opened: 'Not opened', visit: 'Visits', 'p-followup': 'Prospect follow-ups', 'p-new': 'Prospects not contacted', 'p-visit': 'Prospect visits', stale: 'Old backlog' };

function startReminders() {
  if ($('bell')) return; const um = $('umBtn'); if (!um) return;
  const b = document.createElement('button'); b.id = 'bell'; b.className = 'fb'; b.title = 'What needs attention today'; b.innerHTML = 'Reminders <span id="bellN" class="bn" hidden></span>';
  if ($('heroActs')) $('heroActs').appendChild(b); else (um.closest('.usr') || um).before(b); b.onclick = () => (S.pop && S.pop.el === REM.panel ? closePop() : popover(b, el => { REM.panel = el; el.className = 'pop rmpanel'; drawPanel(); }, () => { REM.panel = null; }));
  window.addEventListener('focus', pollReminders); clearInterval(REM.timer); REM.timer = setInterval(pollReminders, 60000); pollReminders();
}
async function pollReminders() {
  if (!S.user) return;
  try {
    const r = await api('/api/reminders'); REM.items = r.items; REM.total = r.total; REM.hidden = r.hidden; REM.cfg = r.cfg;
    const n = r.total, bn = $('bellN'); bn.hidden = !n; bn.textContent = n > 99 ? '99+' : n; $('bell').classList.toggle('on', n > 0); document.title = (n ? '(' + n + ') ' : '') + REM.base;
    if (REM.panel && S.pop && S.pop.el === REM.panel) drawPanel(); notifyDesktop(r.items); REM.first = false;
  } catch (e) { /* offline or signed out: try again next minute */ }
}
const dnOff = () => ls.get('crm_dn_off_' + (S.user ? S.user.id : '')) === '1';
const remNote = () => (typeof Notification === 'undefined' ? 'This browser cannot show desktop notifications.' : !window.isSecureContext ? 'Desktop notifications need a secure address (https, or the computer that runs the CRM). On this address the Reminders list and the number on the tab still work.' : Notification.permission === 'granted' ? (dnOff() ? 'Desktop notifications are switched off on this computer. The Reminders list and the number on the tab still work.' : 'Desktop notifications are on for this computer.') : Notification.permission === 'denied' ? 'Desktop notifications are blocked for this site in the browser settings (click the padlock next to the address, then Notifications, to allow them again).' : '');
function drawPanel() {
  const el = REM.panel; if (!el) return; const kinds = {}; REM.items.forEach(i => (kinds[i.kind] = (kinds[i.kind] || 0) + 1));
  const list = REM.items.filter(i => !REM.kind || i.kind === REM.kind), dnOk = typeof Notification !== 'undefined' && window.isSecureContext, perm = dnOk ? Notification.permission : '', canAsk = perm === 'default', canOff = perm === 'granted' && !dnOff(), canOn = perm === 'granted' && dnOff();
  el.innerHTML = `<div class="rmh"><b>Reminders</b><span class="mut">${REM.total ? REM.total + ' need attention' + (REM.total > REM.items.length ? ' (showing ' + REM.items.length + ')' : '') : 'nothing needs attention'}${REM.hidden ? ' · ' + REM.hidden + ' snoozed' : ''}</span><span class="grow"></span><button class="g" id="rmRef">Refresh</button></div>
    <div class="rmk"><button class="${REM.kind ? '' : 'on'}" data-kind="">All ${REM.total}</button>${Object.keys(kinds).map(k => `<button class="${REM.kind === k ? 'on' : ''}" data-kind="${k}">${esc(REM_KINDS[k] || k)} ${kinds[k]}</button>`).join('')}</div>
    <div class="rml">${list.map(i => `<div class="rm" data-k="${esc(i.key)}"><div class="rmt${i.overdue > 0 ? ' od' : ''}">${esc(i.title)}</div>${i.no ? `<div class="mut">${esc(i.no)}${i.who ? ' · ' + esc(i.who) : ''}</div>` : ''}${(i.ctx || []).map(x => `<div class="rmc">${esc(x)}</div>`).join('')}
      <div class="rma"><button data-a="open">Open</button>${i.msg ? `<button class="g" data-a="copy" title="Copies a message you can paste into WhatsApp or e-mail">Copy message to ${esc(String(i.who || 'salesperson').split(' ')[0])}</button>` : ''}<select data-a="snooze"><option value="">Snooze…</option><option value="1">1 day</option><option value="3">3 days</option><option value="7">1 week</option></select></div></div>`).join('') || '<div class="empty" style="padding:18px">All clear. Reminders appear here when a quotation has gone quiet, a follow-up date arrives, a lead is waiting for feedback, or a prospect has not been contacted.</div>'}</div>
    <div class="rmf"><span class="note">${esc(remNote())}</span>${canAsk || canOn ? '<button class="g" id="rmEnable">Turn on desktop notifications</button>' : ''}${canOff ? '<button class="g" id="rmDisable">Turn off desktop notifications</button>' : ''}${['admin', 'marketing'].includes(S.user.role) ? '<button class="g" id="rmRules">Rules…</button>' : ''}</div>`;
  el.querySelector('#rmRef').onclick = pollReminders; el.querySelectorAll('.rmk button').forEach(b => (b.onclick = () => { REM.kind = b.dataset.kind; drawPanel(); }));
  el.querySelector('.rml').onclick = async e => {
    const b = e.target.closest('button[data-a]'); if (!b) return; const it = REM.items.find(x => x.key === b.closest('.rm').dataset.k); if (!it) return;
    if (b.dataset.a === 'open') openReminder(it);
    else if (b.dataset.a === 'copy') { await copyText(it.msg); toast('Message copied. Paste it into WhatsApp or e-mail.'); }
  };
  el.querySelector('.rml').onchange = async e => { const s = e.target.closest('select[data-a=snooze]'); if (!s || !s.value) return; const k = s.closest('.rm').dataset.k; try { await api('/api/reminders/snooze', 'POST', { key: k, days: +s.value }); toast('Snoozed for ' + (s.value === '1' ? '1 day' : s.value === '7' ? '1 week' : s.value + ' days')); pollReminders(); } catch (er) { toast(er.message, 'bad'); } };
  const en = el.querySelector('#rmEnable'); if (en) en.onclick = async () => { ls.set('crm_dn_off_' + S.user.id, '0'); if (Notification.permission === 'default') await Notification.requestPermission(); drawPanel(); notifyDesktop(REM.items); toast('Desktop notifications are on'); };
  const dis = el.querySelector('#rmDisable'); if (dis) dis.onclick = () => { ls.set('crm_dn_off_' + S.user.id, '1'); drawPanel(); toast('Desktop notifications are off on this computer'); };
  const ru = el.querySelector('#rmRules'); if (ru) ru.onclick = () => { closePop(); openRules(); };
}
async function copyText(t) {
  try { if (navigator.clipboard && window.isSecureContext) return await navigator.clipboard.writeText(t); } catch (e) { /* fall back */ }
  const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;left:-999px'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch (e) { /* nothing more to try */ } ta.remove();
}
function openReminder(it) {
  closePop(); const inCrm = !/events\.html$/.test(location.pathname);
  if (it.stale) { // the summary of old backlog: open the sheet already filtered to those
    if (it.app === 'crm') { if (inCrm) { S.f = { quote: { Disposition: new Set(['Quotation Sent']) }, feedback: { Disposition: new Set(['Feedback Pending']) } }[it.skind] || {}; S.from = S.to = S.q = ''; showTab('grid'); filtersChanged(); } else location.href = '/'; }
    else if (!inCrm) { S.f = {}; S.quick = it.skind === 'p-followup' ? 'overdue' : 'visit'; S.from = S.to = S.q = ''; showTab('grid'); filtersChanged(); } else location.href = '/events.html#q=' + (it.skind === 'p-followup' ? 'overdue' : 'visit');
    return;
  }
  if (it.app === 'crm') { if (inCrm) { showTab('grid'); openForm(it.id); } else location.href = '/#l=' + it.id; }
  else if (it.id) { if (!inCrm) { showTab('grid'); openForm(it.id); } else location.href = '/events.html#p=' + it.id; }
  else if (!inCrm) { S.f = { Event: new Set([it.event]) }; S.quick = 'never'; S.from = S.to = S.q = ''; showTab('grid'); filtersChanged(); } else location.href = '/events.html#q=never&event=' + encodeURIComponent(it.event);
}
function notifyDesktop(items) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !window.isSecureContext || dnOff()) return;
  const k = 'crm_notified_' + S.user.id + '_' + today(); let seen = []; try { seen = JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { /* none yet */ }
  const fresh = items.filter(i => !seen.includes(i.key)), mark = a => { try { localStorage.setItem(k, JSON.stringify(seen.concat(a))); } catch (e) { /* storage blocked */ } };
  const show = (title, body, tag, it) => { const n = new Notification(title, { body, tag }); n.onclick = () => { window.focus(); n.close(); if (it) openReminder(it); else { const b = $('bell'); if (b) b.click(); } }; };
  if (!fresh.length) return;
  if (REM.first && !seen.includes('summary')) { show('Marketing CRM: ' + items.length + ' thing' + (items.length === 1 ? '' : 's') + ' need attention', items.slice(0, 3).map(i => i.title).join('\n'), 'summary'); mark(['summary', ...fresh.map(i => i.key)]); return; }
  if (!document.hidden) return; // while the page is in front the bell is enough; tell them once they look away
  fresh.slice(0, 3).forEach(i => show(i.title, (i.ctx || []).slice(0, 3).join('\n'), i.key, i)); if (fresh.length > 3) show('and ' + (fresh.length - 3) + ' more reminders', 'Open the CRM to see them.', 'more'); mark(fresh.map(i => i.key));
}
function openRules() {
  const d = $('dlg'), c = REM.cfg || {}; d.style.width = 'min(560px,96vw)'; d.classList.remove('fl-drawer', 'ev-drawer'); d.oncancel = null; delete d.dataset.dirty;
  d.innerHTML = `<div class="dh"><h2>Reminder rules</h2></div><div class="db"><p style="margin-top:0">These decide when a reminder appears. Leads that are won, lost or rejected never remind.</p><div class="fg">
    <label>Quotation sent: remind after (days)<input type="number" min="0" id="rlQ" value="${c.quoteDays}"></label><label>No feedback from salesperson: after (days)<input type="number" min="0" id="rlF" value="${c.feedbackDays}"></label>
    <label>Lead not opened by salesperson: after (days)<input type="number" min="0" id="rlO" value="${c.openedDays}"></label><label>Prospect not contacted: after (days)<input type="number" min="0" id="rlP" value="${c.prospectDays}"></label>
    <label>Ignore leads older than (days)<input type="number" min="1" id="rlW" value="${c.windowDays}"></label><label>Collapse into one "old backlog" line after (days overdue)<input type="number" min="1" id="rlT" value="${c.staleDays}"></label><label>"Not opened" applies to leads from<input type="date" id="rlS" value="${c.openedSince || ''}"></label></div>
    <div class="note" style="margin-top:8px">A lead with its own "Next follow-up" date reminds on that date instead of the quotation rule.</div><div class="err" id="rlErr"></div></div><div class="df"><button type="button" id="rlSave">Save</button><button type="button" class="g" id="rlX">Close</button></div>`;
  $('rlX').onclick = () => d.close(); $('rlSave').onclick = async () => { try { REM.cfg = await api('/api/reminders/settings', 'PUT', { quoteDays: $('rlQ').value, feedbackDays: $('rlF').value, openedDays: $('rlO').value, prospectDays: $('rlP').value, windowDays: $('rlW').value, staleDays: $('rlT').value, openedSince: $('rlS').value }); d.close(); toast('Rules saved'); pollReminders(); } catch (e) { $('rlErr').textContent = e.message; } };
  d.showModal();
}
