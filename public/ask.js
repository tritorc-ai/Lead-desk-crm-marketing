/* Ask Claude: the side panel, the chat tab inside forms, "Assess with Claude" and the settings screen (shared by both workspaces). */
'use strict';
const ASK = { st: { can: false }, panelMsgs: [] };
const askLead = /\b(?:TT|OZ)\/\d{2}-\d{2}\/\d{4}\b|\bPR\/\d{2}-\d{2}\/\d{4}\b/g;
async function askLoadStatus() { try { ASK.st = await api('/api/ai/status'); } catch (e) { ASK.st = { can: false }; } return ASK.st; }
async function startAsk() {
  await askLoadStatus(); if (!ASK.st.can || $('askBtn')) return;
  const b = document.createElement('button'); b.id = 'askBtn'; b.className = 'fb ask'; b.title = 'Ask Claude about your leads, quotations and prospects'; b.innerHTML = '<span aria-hidden="true">✦</span> Ask Claude';
  const host = $('heroActs'), before = $('bell') || $('umBtn').closest('.usr') || $('umBtn'); if (host) host.prepend(b); else before.before(b); b.onclick = () => askToggle();
  const pn = document.createElement('aside'); pn.id = 'askPanel'; pn.hidden = true; pn.innerHTML = '<div class="akh"><b>Ask Claude</b><span class="grow"></span><button type="button" class="g" id="askNew">New chat</button><button type="button" class="g" id="askX">Close</button></div><div id="askBody"></div>'; document.body.appendChild(pn);
  $('askX').onclick = () => askToggle(false); $('askNew').onclick = () => { ASK.panelMsgs.length = 0; askDrawPanel(); };
}
function askToggle(on) { const p = $('askPanel'); if (!p) return; const show = on === undefined ? p.hidden : on; p.hidden = !show; if (show) askDrawPanel(); }
const ASK_PROMPTS_CRM = ['How are we doing this financial year?', 'Which quotations over ₹10 lakh have gone quiet?', 'Top 5 countries by leads this year', 'Where do we lose orders after quoting?', 'Which sources bring the most orders?'];
const ASK_PROMPTS_PROSPECTS = ['Which prospects need a follow-up today?', 'How is the funnel for each event?', 'Which event brought the most RFQs?'];
const ASK_PROMPTS_LEAD = ['Summarise this lead in three lines', 'What should we do next on this lead?', 'Draft a short message to the salesperson asking for an update', 'Draft a polite reply to the customer', 'Is this company already a customer? What do we know about it?'];
const ASK_PROMPTS_PROSPECT = ['Summarise this prospect in three lines', 'Draft a first follow-up email to this person', 'Is this company already in our CRM? What do we know about it?', 'Which of our products might they need?'];
function askDrawPanel() { askUI($('askBody'), { msgs: ASK.panelMsgs, context: () => null, prompts: /events\.html$/.test(location.pathname) ? ASK_PROMPTS_PROSPECTS : ASK_PROMPTS_CRM }); }

function askMd(text, refs) {
  const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(askLead, m => (refs && refs[m] ? `<a href="#" class="ref" data-kind="${refs[m].kind}" data-id="${refs[m].id}">${m}</a>` : m));
  let html = '', list = '';
  const close = () => { if (list) { html += `</${list}>`; list = ''; } };
  String(text).split('\n').forEach(line => {
    const li = /^\s*(?:([-*•])|(\d+[.)]))\s+(.*)$/.exec(line);
    if (li) { const t = li[1] ? 'ul' : 'ol'; if (list !== t) { close(); html += `<${t}>`; list = t; } html += `<li>${inl(li[3])}</li>`; }
    else if (!line.trim()) close(); else { close(); html += `<p>${inl(line)}</p>`; }
  });
  close(); return html;
}
function askOpenRef(kind, id) {
  const d = $('dlg'); if (d && d.open) { if (!confirm('Open it and close this form? (Anything you have not saved in this form will be lost.)')) return; d.close(); }
  const inCrm = !/events\.html$/.test(location.pathname); if ($('askPanel')) $('askPanel').hidden = true;
  if (kind === 'lead') { if (inCrm) { showTab('grid'); openForm(id); } else location.href = '/#l=' + id; }
  else if (!inCrm) { showTab('grid'); openForm(id); } else location.href = '/events.html#p=' + id;
}
// the chat itself; used by the side panel and by the "Ask Claude" tab of a form
function askUI(box, o) {
  const st = ASK.st;
  if (!st.configured) { box.innerHTML = `<div class="banner" style="margin:12px">Ask Claude is not set up yet. ${st.canConfigure ? 'Add the API key under <b>Admin, Ask Claude</b>' + (/events\.html$/.test(location.pathname) ? ' (in the Marketing CRM)' : '') + '. It takes two minutes.' : 'Ask a marketing or admin user to set it up.'}</div>`; return; }
  box.innerHTML = '<div class="ak-msgs"></div><div class="ak-prompts"></div><div class="ak-in"><textarea rows="2" placeholder="Ask about your leads, quotations or prospects…"></textarea><button type="button" class="ak-send">Ask</button></div><div class="note ak-foot"></div>';
  const msgs = box.querySelector('.ak-msgs'), ta = box.querySelector('textarea'), btn = box.querySelector('.ak-send'), pr = box.querySelector('.ak-prompts'), foot = box.querySelector('.ak-foot'); let busy = false;
  const draw = () => {
    msgs.innerHTML = o.msgs.map((m, i) => m.role === 'user' ? `<div class="ak-u">${esc(m.text)}</div>` : m.role === 'error' ? `<div class="ak-e">${esc(m.text)}</div>` : `<div class="ak-a">${askMd(m.text, m.refs)}${m.tools && m.tools.length ? `<div class="note">Looked at: ${esc(m.tools.join(', '))}</div>` : ''}<button type="button" class="lnk" data-copy="${i}">Copy</button></div>`).join('');
    msgs.scrollTop = msgs.scrollHeight; pr.hidden = o.msgs.length > 0; foot.textContent = 'Answers come from your CRM data; check important numbers. Phone numbers and e-mail addresses are not sent to Claude.' + (st.dailyLimit ? ' ' + (st.usedToday || 0) + ' of ' + st.dailyLimit + ' questions used today.' : '') + (st.teamDailyLimit ? ' Team: ' + (st.teamUsedToday || 0) + ' of ' + st.teamDailyLimit + ' used today.' : '');
  };
  pr.innerHTML = (o.prompts || []).map(p => `<button type="button" class="g">${esc(p)}</button>`).join('');
  const send = async text => {
    text = String(text || '').trim(); if (!text || busy) return; busy = true; btn.disabled = true; ta.value = ''; o.msgs.push({ role: 'user', text }); draw();
    const wait = document.createElement('div'); wait.className = 'ak-w'; msgs.appendChild(wait); msgs.scrollTop = msgs.scrollHeight; const t0 = Date.now(), tick = setInterval(() => (wait.textContent = 'Claude is working… ' + Math.round((Date.now() - t0) / 1000) + ' s'), 500); wait.textContent = 'Claude is working…';
    try {
      const r = await api('/api/ai/ask', 'POST', { messages: o.msgs.filter(m => m.role !== 'error').map(m => ({ role: m.role, content: m.text })), context: o.context ? o.context() : null });
      o.msgs.push({ role: 'assistant', text: r.answer, refs: r.refs, tools: r.tools }); st.usedToday = r.used; st.teamUsedToday = r.teamUsed;
    } catch (e) { if (e.message !== 'session') o.msgs.push({ role: 'error', text: e.message }); }
    clearInterval(tick); busy = false; btn.disabled = false; draw(); ta.focus();
  };
  btn.onclick = () => send(ta.value); ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(ta.value); } };
  pr.onclick = e => { const b = e.target.closest('button'); if (b) send(b.textContent); };
  msgs.onclick = async e => { const a = e.target.closest('a.ref'); if (a) { e.preventDefault(); return askOpenRef(a.dataset.kind, a.dataset.id); } const c = e.target.closest('[data-copy]'); if (c) { await copyText(o.msgs[+c.dataset.copy].text); toast('Copied'); } };
  draw();
}

// ---- "Assess with Claude": suggestions for the lead-quality answers; nothing is changed until the person applies them
function assessHTML() { return `<div class="sec c" id="asBox"><h4>Assess with Claude</h4><div class="mut">Claude looks at the company name, country, enquiry and what the CRM already knows about this company, and suggests the answers below. You decide what to apply, then save.</div><div class="mbtns" style="margin-top:10px"><button type="button" id="asGo">Assess with Claude</button><span class="note" id="asMsg"></span></div><div id="asOut"></div></div>`; }
function formSet(form, field, value) {
  const el = form.elements[field]; if (!el) return false; if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === value)) el.insertAdjacentHTML('beforeend', `<option value="${esc(value)}">${esc(value)}</option>`);
  el.value = value; const b = form.querySelector(`.msb[data-ms="${field.replace(/"/g, '\\"')}"]`); if (b) b.innerHTML = esc(value) || '<span class="mut">choose…</span>';
  el.dispatchEvent(new Event(el.tagName === 'SELECT' || el.type === 'hidden' ? 'change' : 'input', { bubbles: true })); return true;
}
// o: { kind, id, form, fields: [names read from the form for Claude] }
function assessWire(root, o) {
  const go = root.querySelector('#asGo'); if (!go) return; const out = root.querySelector('#asOut'), msg = root.querySelector('#asMsg');
  go.onclick = async () => {
    const f = {}; o.fields.forEach(k => { const el = o.form.elements[k]; if (el && el.value) f[k] = el.value; });
    if (!String(f['Company Name'] || '').trim()) return toast('Enter the company name first', 'warn');
    go.disabled = true; msg.textContent = 'Claude is looking at it…'; out.innerHTML = '';
    try {
      const r = await api('/api/ai/assess', 'POST', { kind: o.kind, id: o.id || '', fields: f }); ASK.st.usedToday = r.used; ASK.st.teamUsedToday = r.teamUsed; st.teamUsedToday = r.teamUsed; msg.textContent = '';
      const rows = Object.entries(r.suggestion); const cur = k => (o.form.elements[k] ? o.form.elements[k].value : '');
      out.innerHTML = `<div class="banner a" style="margin-top:10px"><b>${esc(r.summary || 'Claude’s view')}</b><br><span class="mut">Confidence: ${esc(r.confidence)}. ${r.confidence === 'low' ? 'Claude is not sure about this company, so treat these as a starting point.' : ''}</span></div>
        ${rows.length ? `<table class="tbl"><thead><tr><th></th><th>Answer</th><th>Currently</th><th>Claude suggests</th><th>Why</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><td><input type="checkbox" class="asck" data-k="${esc(k)}" ${cur(k) ? '' : 'checked'}></td><td><b>${esc(k)}</b></td><td>${esc(cur(k)) || '<span class="mut">empty</span>'}</td><td>${esc(v)}</td><td class="mut">${esc(r.reasons[k] || '')}</td></tr>`).join('')}</tbody></table><div class="mbtns" style="margin-top:10px"><button type="button" id="asApply">Apply the ticked answers</button><span class="note">Answers you have already filled in are not ticked.</span></div>` : '<div class="note">Claude had no suggestion to make.</div>'}`;
      const ap = out.querySelector('#asApply'); if (ap) ap.onclick = () => { let n = 0; out.querySelectorAll('.asck:checked').forEach(c => { if (formSet(o.form, c.dataset.k, r.suggestion[c.dataset.k])) n++; }); toast(n ? 'Applied ' + n + ' answer' + (n > 1 ? 's' : '') + '. Review them and press Save.' : 'Nothing was ticked'); };
    } catch (e) { msg.textContent = ''; out.innerHTML = `<div class="err" style="margin-top:8px">${esc(e.message)}</div>`; }
    go.disabled = false;
  };
}

// ---- the settings screen (Admin, Ask Claude)
async function renderAskAdmin(box) {
  const st = await askLoadStatus(), log = await api('/api/ai/log').catch(() => ({ rows: [], today: {} }));
  const env = st.source === 'environment';
  box.innerHTML = `<div class="panel"><h3>Ask Claude</h3>
    <p style="margin-top:0">Lets the team ask questions about leads, quotations and prospects in plain English, get a summary or a drafted message, and get suggested answers for the lead-quality questions. Claude can only <b>read</b>; it never changes anything.</p>
    <p class="${st.configured ? 'ok' : 'mut'}"><b>${st.configured ? 'Set up: key ' + esc(st.keyHint) + (env ? ' (from the server settings)' : ' (saved here)') : 'Not set up yet'}</b></p>
    ${env ? '' : `<div class="row"><label>API key <input type="password" id="akKey" size="46" placeholder="sk-ant-…" autocomplete="off"></label><button id="akSave">Save key</button>${st.configured ? '<button class="d" id="akClear">Remove the saved key</button>' : ''}</div>`}
    <div class="row" style="margin-top:12px"><label>Model <input id="akModel" list="akModels" value="${esc(st.model)}" size="26"></label><datalist id="akModels"><option>claude-sonnet-5-5</option><option>claude-opus-5-5</option><option>claude-haiku-5-5</option></datalist>
      <label>Questions per person per day <input type="number" id="akLimit" min="0" max="5000" value="${st.dailyLimit}" style="width:90px"></label><label title="All questions together, by everyone, per day. 0 means no team limit.">Questions for the whole team per day <input type="number" id="akTeam" min="0" max="5000" value="${st.teamDailyLimit}" style="width:90px"></label><label class="row"><input type="checkbox" id="akOn" ${st.enabled ? 'checked' : ''}> Switched on</label></div>
    <div class="row" style="margin-top:8px"><label class="row"><input type="checkbox" id="akContacts" ${st.includeContacts ? 'checked' : ''}> Also send phone numbers and e-mail addresses to Claude (leave off unless you really need it)</label></div>
    <div class="row" style="margin-top:12px"><button id="akSet">Save these settings</button><button class="g" id="akTest" ${st.configured ? '' : 'disabled'}>Test the connection</button><span id="akMsg" class="note"></span></div></div>
  <div class="panel"><h3>How to get the API key (about two minutes)</h3><ol style="margin:0;padding-left:20px;line-height:1.7">
    <li>Open <b>console.anthropic.com</b> and sign in (you can use the same e-mail as your Claude subscription; the Console is a separate account area).</li>
    <li>Under <b>Plans and billing</b>, add some credit. The API is paid by use and is billed separately from the Claude chat subscription.</li>
    <li>Under <b>API keys</b>, create a key, copy it, paste it above and press <b>Save key</b>, then <b>Test the connection</b>.</li></ol>
    <p class="note" style="margin-bottom:0">This computer needs internet access to reach Anthropic. If the test says the model is not known, type another model name from the list. <b>What is sent:</b> your question and the lead or prospect information Claude asks for (company names, countries, notes, requirement texts, values). E-mail addresses and phone numbers are removed unless you tick the box above. Check Anthropic's current terms for how API data is handled before you decide.</p></div>
  <div class="panel"><h3>Use and questions asked</h3><p class="note" style="margin-top:0">Team today: ${st.teamUsedToday || 0}${st.teamDailyLimit ? ' of ' + st.teamDailyLimit : ''} questions. By person: ${Object.entries(log.today).map(([u, n]) => esc(u) + ' ' + n).join(', ') || 'no questions yet'}. The last ${log.rows.length} are listed (newest first).</p>
    <div class="tscroll"><table class="tbl"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Question or company</th><th>Looked at</th><th class="num">Tokens in/out</th><th>Result</th></tr></thead><tbody>${log.rows.map(r => `<tr><td>${esc(new Date(r.at).toLocaleString())}</td><td>${esc(r.user)}</td><td>${esc(r.kind)}</td><td>${esc(r.q || '')}</td><td>${esc((r.tools || []).join(', '))}</td><td class="num">${r.in || ''}${r.out ? ' / ' + r.out : ''}</td><td>${r.ok ? '<span class="ok">ok</span>' : '<span class="bad">' + esc(r.error || 'failed') + '</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Nothing yet</td></tr>'}</tbody></table></div></div>`;
  const msg = t => ($('akMsg').textContent = t);
  const put = async body => { try { await api('/api/ai/settings', 'PUT', body); await askLoadStatus(); toast('Saved'); return true; } catch (e) { toast(e.message, 'bad'); return false; } };
  const s = $('akSave'); if (s) s.onclick = async () => { if (await put({ key: $('akKey').value })) renderAskAdmin(box); };
  const c = $('akClear'); if (c) c.onclick = async () => { if (confirm('Remove the saved API key? Ask Claude stops working until a key is added again.') && await put({ clearKey: true })) renderAskAdmin(box); };
  $('akSet').onclick = async () => { if (await put({ model: $('akModel').value, dailyLimit: $('akLimit').value, teamDailyLimit: $('akTeam').value, enabled: $('akOn').checked, includeContacts: $('akContacts').checked })) renderAskAdmin(box); };
  $('akTest').onclick = async () => { msg('Asking Claude to say OK…'); try { const r = await api('/api/ai/test', 'POST'); msg('Works: ' + r.model + ' answered "' + r.reply + '" in ' + (r.ms / 1000).toFixed(1) + ' s.'); $('akMsg').className = 'ok'; } catch (e) { $('akMsg').className = 'bad'; msg(e.message); } };
}
