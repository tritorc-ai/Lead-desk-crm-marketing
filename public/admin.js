/* Import / Export tab and Admin tab (users, dropdown lists, products & services, clean-up, exchange rates, backup) */
'use strict';
(function () {
  const dayNum = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5;
  const serial = s => dayNum(s) - dayNum('1899-12-30');
  const stamp = () => new Date().toISOString().slice(0, 10);

  // ------------------------------------------------------------------ export
  function exportMatrix(allCols) {
    const rows = currentRows(), cols = (allCols ? S.cols : S.vis).filter(c => c.k !== 'FY' || true);
    const val = (l, c) => { const v = l[c.k]; if (v == null) return ''; if (c.t === 'b' || (c.f && c.f.t === 'b')) return v ? 'Yes' : ''; return v; };
    return { rows, cols, val };
  }
  async function exportLeads(fmt, allCols) {
    const { rows, cols, val } = exportMatrix(allCols);
    if (!rows.length) return toast('There are no leads to export with the current filters', 'warn');
    const head = cols.map(c => (c.k === 'Lead No' ? 'Lead No.' : c.k === 'Month' ? 'Month' : c.lab));
    if (fmt === 'csv') {
      const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const body = rows.map(l => cols.map(c => q(val(l, c))).join(','));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [head.map(q).join(','), ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      a.download = 'crm-leads-' + stamp() + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return toast(rows.length + ' leads exported');
    }
    try { await loadXLSX(); } catch (e) { return toast(e.message, 'bad'); }
    const aoa = [head, ...rows.map(l => cols.map(c => { const v = val(l, c); return c.t === 'd' || (c.f && c.f.t === 'd') ? v : v; }))];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    cols.forEach((c, ci) => {
      const isDate = c.t === 'd' || (c.f && c.f.t === 'd');
      if (isDate) rows.forEach((l, ri) => { const v = l[c.k]; if (v && /^\d{4}-\d\d-\d\d$/.test(v)) { const a = XLSX.utils.encode_cell({ r: ri + 1, c: ci }); ws[a] = { t: 'n', v: serial(v), z: 'dd-mmm-yyyy' }; } });
      if (c.k === 'Month') rows.forEach((l, ri) => { if (l.Month) { const a = XLSX.utils.encode_cell({ r: ri + 1, c: ci }); ws[a] = { t: 's', v: CRM.fmtMonth(l.Month) }; } });
    });
    ws['!cols'] = cols.map(c => ({ wch: Math.min(40, Math.max(10, String(c.lab).length + 2, c.k === 'Requirement' || c.k === 'Location' || c.k === 'Status/Statement' ? 40 : 12)) }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Leads'); XLSX.writeFile(wb, 'crm-leads-' + stamp() + '.xlsx');
    toast(rows.length.toLocaleString() + ' leads exported');
  }

  // ------------------------------------------------------------------ import (server reads the file; nothing is loaded from the internet)
  async function postFile(path, file) {
    const r = await fetch(path, { method: 'POST', headers: { 'x-token': S.tok, 'Content-Type': 'application/octet-stream' }, body: file });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Upload failed (' + r.status + ')'); return j;
  }
  function importHTML() {
    return `<div class="panel"><h3>Import from Excel</h3>
      <p class="mut" style="margin-top:0">Choose your marketing workbook (for example <i>Marketing_Activities.xlsx</i>). Every sheet that has a <b>Date</b> and <b>Name</b> heading is offered: Assigned Leads 2021 to 2026, OZAT Leads, Prospect List. You see a preview first and nothing is saved until you press Import.
      Leads already in the CRM are recognised, so importing the same file twice does not create copies. A backup is taken automatically before each import.</p>
      <div class="dz" id="dz">Drop the .xlsx file here, or <label style="color:var(--primary);text-decoration:underline;cursor:pointer">browse<input type="file" id="impF" accept=".xlsx,.xlsm,.xls" hidden></label></div>
      <div id="impS" style="margin-top:10px"></div></div>`;
  }
  function previewHTML(r) {
    const sh = r.sheets;
    return `<div class="tscroll" style="max-height:none"><table class="tbl"><thead><tr><th></th><th>Sheet</th><th>Entity</th><th class="num">Rows</th><th class="num">New</th><th class="num">Already in CRM</th><th class="num">Repeated in file</th><th class="num">Skipped</th><th>Notes</th></tr></thead><tbody>${sh.map((s, i) => `<tr data-i="${i}"><td><input type="checkbox" class="ck" ${s.newRows ? 'checked' : ''}></td><td><b>${esc(s.name)}</b></td><td><select>${CRM.ENTITIES.map(e => `<option ${e === s.entity ? 'selected' : ''}>${e}</option>`).join('')}</select></td><td class="num">${s.rows}</td><td class="num"><b>${s.newRows}</b></td><td class="num">${s.dup}</td><td class="num">${s.within}</td><td class="num">${s.skippedCount}</td>
      <td class="note">${s.amountsInINR ? 'Older sheet: amounts treated as rupees. ' : ''}${s.skippedCount ? `Unreadable dates (rows ${esc(s.skipped.map(x => x.row).join(', '))}${s.skippedCount > s.skipped.length ? '…' : ''}) - fix the date in Excel and import again. ` : ''}${s.unmapped.length ? 'Extra columns added to the lead table: ' + esc(s.unmapped.join(', ')) : ''}</td></tr>`).join('')}</tbody></table></div>
      ${r.tidiedTotal ? `<details style="margin-top:8px"><summary>${r.tidiedTotal.toLocaleString()} values will be tidied to the dropdown wording (for example “Lost Order” → “Order Lost”)</summary><table class="tbl" style="max-width:760px">${r.tidied.map(t => `<tr><td>${esc(t.change)}</td><td class="num">${t.rows}</td></tr>`).join('')}</table><div class="note">Top ${r.tidied.length} shown. Anything not listed in your dropdown lists is kept exactly as written.</div></details>` : ''}
      <div class="row" style="margin-top:12px"><label><input type="radio" name="impMode" value="skip" checked> Skip leads that are already in the CRM (recommended)</label><label><input type="radio" name="impMode" value="update"> Replace matching leads with the sheet's values</label></div>
      <div class="row" style="margin-top:10px"><button id="impGo">Import selected sheets</button><span class="note">You can still correct anything afterwards. Dated backups are kept in the <code>data/backups</code> folder.</span></div>`;
  }
  function wireImport() {
    const inp = $('impF'), dz = $('dz'), out = $('impS');
    const go = async f => {
      if (!f) return; out.innerHTML = '<div class="mut">Reading “' + esc(f.name) + '” - this takes a few seconds…</div>';
      try {
        const r = await postFile('/api/import/preview', f);
        out.innerHTML = previewHTML(r);
        $('impGo').onclick = async () => {
          const sheets = [...out.querySelectorAll('tbody tr[data-i]')].map(tr => ({ name: r.sheets[+tr.dataset.i].name, include: tr.querySelector('input').checked, entity: tr.querySelector('select').value }));
          if (!sheets.some(s => s.include)) return toast('Tick at least one sheet', 'warn');
          $('impGo').disabled = true; $('impGo').textContent = 'Importing…';
          try {
            const res = await api('/api/import/commit', 'POST', { importId: r.importId, sheets, mode: out.querySelector('[name=impMode]:checked').value });
            S.L = await api('/api/leads'); S.by = new Map(S.L.map(l => [l.id, l])); S.M = (await api('/api/me')).masters;
            out.innerHTML = `<div class="banner a"><b class="ok">Import finished.</b> ${res.added.toLocaleString()} leads added${res.updated ? ', ' + res.updated + ' updated' : ''}${res.skipped ? ', ' + res.skipped + ' skipped as already present' : ''}. The CRM now holds ${S.L.length.toLocaleString()} leads. <button class="lnk" id="goGrid">Open the Leads tab</button></div>`;
            $('goGrid').onclick = () => { S.f = {}; refreshFilterUI(); showTab('grid'); }; buildFilterBar();
          } catch (e) { out.insertAdjacentHTML('beforeend', `<div class="err">${esc(e.message)}</div>`); $('impGo').disabled = false; $('impGo').textContent = 'Import selected sheets'; }
        };
      } catch (e) { out.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    };
    inp.onchange = () => go(inp.files[0]);
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', e => go(e.dataTransfer.files[0]));
  }
  window.renderIO = function () {
    const n = currentRows().length;
    $('io').innerHTML = `<div class="panel"><h3>Export</h3><p class="mut" style="margin-top:0"><b>${n.toLocaleString()} leads</b> match the filters and sorting in the Leads tab. Change the filters there, then export.</p>
      <div class="row"><label>Columns <select id="exCols"><option value="vis">The columns I can see</option><option value="all">All columns</option></select></label><button id="exX">Download Excel (.xlsx)</button><button class="g" id="exC">Download CSV</button></div></div>
      ${['admin', 'marketing'].includes(S.user.role) ? importHTML() : '<div class="panel mut">Importing from Excel is done by the marketing team.</div>'}`;
    $('exX').onclick = () => exportLeads('xlsx', $('exCols').value === 'all'); $('exC').onclick = () => exportLeads('csv', $('exCols').value === 'all');
    if (['admin', 'marketing'].includes(S.user.role)) wireImport();
  };

  // ------------------------------------------------------------------ admin
  const A = { tab: 'users' }; Object.defineProperty(window, '__admTab', { set(v) { A.tab = v; } });
  const EDITABLE = ['Salesperson', 'Team Manager', 'Team', 'Created By', 'Source', 'Source Medium', 'Lead Type', 'ABC Lead Qualification', 'Disposition', 'Junk Reason', 'Unqualified Reason', 'Lost Reason', 'Product/Service', 'Industry Type', 'Customer Type', 'Govt / Non-Govt / Hybrid', 'Customer Lifetime Value', 'Country', 'Currency', 'Yes/No', 'Company Size', 'Possible Distributor', 'Other Verticals', 'Account Type', 'Worth Doing Business With', 'Visit Status', 'Purchase Timeline', 'Salesperson Rating', 'Expected Value Range'];
  const NOTES = { Disposition: 'Reports look for “Order Won”, “Order Lost”, “Rejected” and “Quotation Sent” by name. Rename them only if you also change how people use them.', 'Junk Reason': 'Marketing lead is not good (used to improve marketing).', 'Unqualified Reason': 'Lead is good but we cannot serve it (used to improve operations and planning).', 'Lost Reason': 'Only when a quotation was sent. The code before the dash (D, P, NR …) is kept in the data.' };
  const TABS = [['users', 'Users'], ['lists', 'Dropdown lists'], ['products', 'Products & services'], ['salesrec', 'Salesperson records'], ['emailtpl', 'Email templates'], ['clean', 'Clean-up values'], ['fx', 'Exchange rates'], ['backup', 'Backup'], ['ask', 'Ask Claude'], ['brevo', 'Brevo e-mail'], ['erp', 'ERPNext'], ['logos', 'Logo finder']];
  window.renderAdmin = function () {
    const TV = TABS.filter(t => t[0] !== 'users' || S.user.role === 'admin'); if (!TV.some(t => t[0] === A.tab)) A.tab = TV[0][0]; // only an admin sees the Users tab (logins and passwords)
    $('adm').innerHTML = `<div class="subtabs">${TV.map(t => `<button data-a="${t[0]}" class="${A.tab === t[0] ? 'on' : ''}">${t[1]}</button>`).join('')}</div><div id="admBody"></div>`;
    $('adm').querySelectorAll('[data-a]').forEach(b => (b.onclick = () => { A.tab = b.dataset.a; renderAdmin(); }));
    ({ users, lists, products, salesrec, emailtpl, clean, fx, backup, ask: () => renderAskAdmin($('admBody')), brevo: () => renderBrevoAdmin($('admBody')), erp: () => renderErpAdmin($('admBody')), logos: () => renderLogoAdmin($('admBody')) })[A.tab]();
  };
  const body = () => $('admBody');

  async function users() {
    const r = await api('/api/users'), roles = r.roles, sp = S.M.lists.Salesperson || [];
    body().innerHTML = `<div class="panel"><h3>Users</h3><p class="mut" style="margin-top:0">${Object.entries(roles).map(([k, v]) => `<b>${k}</b>: ${esc(v.replace(/^[A-Za-z]+ - /, ''))}`).join('<br>')}<br><br>For a <b>sales</b> user choose the salesperson name they are in the lead sheets. They can then change follow-up details only on their own leads.<br><b>Email</b>: anyone with an e-mail address here can also sign in with <b>Email me a sign-in code</b> on the sign-in screen: they type this address and get a 6-digit code by e-mail. Their user ID and password keep working too. Leave it empty for password only.</p>
      <table class="tbl"><thead><tr><th>User ID</th><th>Name</th><th>Email (sign-in code)</th><th>Role</th><th>Salesperson name (sales users)</th><th>Active</th><th></th></tr></thead><tbody>${r.users.map(u => `<tr data-id="${esc(u.id)}"><td><b>${esc(u.id)}</b></td><td><input value="${esc(u.name)}" data-f="name"></td><td><input type="email" value="${esc(u.email || '')}" data-f="email" placeholder="name@tritorc.com" style="min-width:220px"></td><td><select data-f="role">${Object.keys(roles).map(k => `<option ${k === u.role ? 'selected' : ''}>${k}</option>`).join('')}</select></td><td><select data-f="salesperson"><option value=""></option>${sp.map(x => `<option ${x === u.salesperson ? 'selected' : ''}>${esc(x)}</option>`).join('')}${u.salesperson && !sp.includes(u.salesperson) ? `<option selected>${esc(u.salesperson)}</option>` : ''}</select></td><td><input type="checkbox" class="ck" data-f="active" ${u.active ? 'checked' : ''}></td><td style="white-space:nowrap"><button data-do="save">Save</button> <button class="g" data-do="pw">Set password</button> <button class="d" data-do="del">Delete</button></td></tr>`).join('')}</tbody></table></div>
      <div class="panel"><h3>Add a user</h3><div class="row"><input id="nuId" placeholder="User ID (e.g. asha)"><input id="nuName" placeholder="Full name"><input id="nuEmail" type="email" placeholder="Email (optional, for sign-in codes)"><select id="nuRole">${Object.keys(roles).map(k => `<option>${k}</option>`).join('')}</select><select id="nuSp"><option value="">Salesperson name (sales only)</option>${sp.map(x => `<option>${esc(x)}</option>`).join('')}</select><input id="nuPw" type="text" placeholder="Temporary password (8+ characters)"><button id="nuAdd">Add user</button></div><div class="err" id="nuErr" role="alert"></div><div class="note">User ID: letters and numbers, no spaces. Temporary password: at least 8 characters. The person is asked to choose their own password the first time they sign in.</div></div>
      <div class="panel" id="smPanel"><h3>Sign-in code e-mail</h3><p class="mut" style="margin-top:0">How the 6-digit sign-in codes are sent. <b>Outlook (Microsoft 365)</b> is fastest for people with a company mailbox: the code goes from our own mailbox to theirs in a second or two. The mailbox <b>a.i@tritorc.com</b> and the server <b>smtp.office365.com</b>, port <b>587</b>, are filled in: type the mailbox password, press <b>Save</b>, then <b>Send me a test code e-mail</b>. When Outlook is not set up, or fails, the code goes through Brevo instead.</p>
        <div class="note" id="smState">Loading…</div>
        <div class="row" style="margin-top:10px"><input id="smHost" placeholder="Mail server" value="smtp.office365.com"><input id="smPort" type="number" value="587" style="width:90px"><input id="smUser" type="email" value="a.i@tritorc.com" placeholder="Mailbox, e.g. a.i@tritorc.com" style="min-width:260px"><input id="smPass" type="password" autocomplete="new-password" placeholder="Mailbox password"><input id="smName" value="TRITORC" placeholder="Sender name (TRITORC)"></div>
        <div class="row" style="margin-top:10px"><button id="smSave">Save</button><button class="g" id="smTest">Send me a test code e-mail</button><button class="g" id="smClear">Stop using Outlook</button></div>
        <div class="err" id="smErr" role="alert"></div></div>`;
    const smShow = s => {
      $('smState').innerHTML = (s.smtp ? 'Codes are sent through <b>Outlook SMTP</b> from <b>' + esc(s.user) + '</b>' + (s.brevo ? ', with Brevo as the fall-back.' : '.') : s.brevo ? 'Codes are sent through <b>Brevo</b> from ' + esc(s.brevoFrom) + '. Add an Outlook mailbox below for faster delivery.' : '<b>Not set up</b>: nobody can get a sign-in code yet.')
        + (s.last ? '<br>Last code e-mail: ' + esc(s.last.via) + (s.last.ok ? ', handed over in ' + (s.last.ms / 1000).toFixed(1) + ' s' : ' FAILED: ' + esc(s.last.error)) + (s.last.smtpError ? ' (Outlook failed first: ' + esc(s.last.smtpError) + ')' : '') + ', ' + new Date(s.last.when).toLocaleString() : '');
      if (s.smtp || s.user) { $('smHost').value = s.host; $('smPort').value = s.port; $('smUser').value = s.user; $('smName').value = s.fromName; }
      $('smPass').placeholder = s.hasPass ? 'Password saved - type only to change it' : 'Mailbox password'; $('smPass').value = '';
    };
    api('/api/users-mail').then(smShow).catch(e => { $('smState').textContent = e.message; });
    $('smSave').onclick = async () => {
      $('smErr').textContent = '';
      try { smShow(await api('/api/users-mail', 'PUT', { host: $('smHost').value, port: $('smPort').value, user: $('smUser').value, pass: $('smPass').value, fromName: $('smName').value })); toast('Saved. Now press "Send me a test code e-mail".'); }
      catch (e) { $('smErr').textContent = e.message; }
    };
    $('smTest').onclick = async () => {
      $('smErr').textContent = ''; const b = $('smTest'); b.disabled = true; b.textContent = 'Sending…';
      try { const r = await api('/api/users-mail/test', 'POST'); smShow(r.status); toast('Test sent to ' + r.to + ' through ' + r.via + ' in ' + (r.ms / 1000).toFixed(1) + ' s' + (r.smtpError ? ' (Outlook failed, Brevo used)' : '')); if (r.smtpError) $('smErr').textContent = r.smtpError; }
      catch (e) { $('smErr').textContent = e.message; }
      finally { b.disabled = false; b.textContent = 'Send me a test code e-mail'; }
    };
    $('smClear').onclick = async () => { if (!confirm('Stop sending codes through Outlook? (Brevo is used instead.)')) return; try { smShow(await api('/api/users-mail', 'PUT', { clear: true })); toast('Outlook sending removed'); } catch (e) { toast(e.message, 'bad'); } };
    body().onclick = async e => {
      const b = e.target.closest('[data-do]'); if (!b) return; const tr = b.closest('tr'), id = tr.dataset.id, g = f => tr.querySelector(`[data-f=${f}]`);
      try {
        if (b.dataset.do === 'save') { await api('/api/users/' + encodeURIComponent(id), 'PUT', { name: g('name').value, email: g('email').value, role: g('role').value, salesperson: g('salesperson').value, active: g('active').checked }); toast('Saved ' + id); }
        if (b.dataset.do === 'pw') { const pw = prompt('New temporary password for ' + id + ' (at least 8 characters). They must change it when they sign in.'); if (!pw) return; if (pw.length < 8) return toast('The password must be at least 8 characters (you typed ' + pw.length + ').', 'bad'); await api('/api/users/' + encodeURIComponent(id), 'PUT', { password: pw }); toast('Password set for ' + id); }
        if (b.dataset.do === 'del') { if (!confirm('Delete user ' + id + '?')) return; await api('/api/users/' + encodeURIComponent(id), 'DELETE'); toast('Deleted'); users(); }
      } catch (er) { toast(er.message, 'bad'); }
    };
    $('nuAdd').onclick = async () => {
      const err = $('nuErr'), id = $('nuId').value.trim().toLowerCase(), pw = $('nuPw').value; err.textContent = '';
      const problem = !id ? 'Type a User ID.' : !/^[a-z0-9._-]{2,30}$/.test(id) ? 'User ID: use 2 to 30 letters, numbers, dot, dash or underscore (no spaces).' : pw.length < 8 ? 'The temporary password must be at least 8 characters (you typed ' + pw.length + ').' : '';
      if (problem) { err.textContent = problem; $(pw.length < 8 && id ? 'nuPw' : 'nuId').focus(); return; }
      try { await api('/api/users', 'POST', { id, name: $('nuName').value, email: $('nuEmail').value, role: $('nuRole').value, salesperson: $('nuSp').value, password: pw }); toast('User ' + id + ' added'); users(); } catch (er) { err.textContent = er.message; toast(er.message, 'bad'); }
    };
  }

  function lists() {
    body().innerHTML = `<div class="panel"><h3>Dropdown lists</h3><p class="mut" style="margin-top:0">These are the choices people see in the lead form and the grid. One value per line. Old leads keep their old wording even if you remove a value here.</p>
      <div class="row"><label>List <select id="lsName">${EDITABLE.map(n => `<option>${esc(n)}</option>`).join('')}</select></label><span id="lsNote" class="note"></span></div>
      <textarea id="lsText" class="big" style="margin-top:8px;min-height:340px"></textarea><div class="row" style="margin-top:8px"><button id="lsSave">Save list</button><span class="note" id="lsCount"></span></div></div>`;
    const load = () => { const n = $('lsName').value; $('lsText').value = (S.M.lists[n] || []).join('\n'); $('lsNote').textContent = NOTES[n] || ''; $('lsCount').textContent = (S.M.lists[n] || []).length + ' values'; };
    $('lsName').onchange = load; load();
    $('lsSave').onclick = async () => {
      try { const r = await api('/api/masters/list', 'PUT', { name: $('lsName').value, values: $('lsText').value.split('\n') }); S.M = Object.assign({}, S.M, r.masters); load(); toast('List saved - dropdowns are updated'); } catch (e) { toast(e.message, 'bad'); }
    };
  }

  // Salesperson records: a sheet of team, name, e-mail, phone and region for everyone in sales. A person added here can also be chosen on leads,
  // and their phone / e-mail fill in on a lead (and in its e-mails) when that name is picked as the salesperson.
  function salesrec() {
    const src = () => (S.M.salespersons || []).map((r, i) => Object.assign({ _k: 'r' + i }, r));
    let R = src(), dirty = false, seq = 1000, activeInp = null;
    const COLS = [['g', 'Team / country', 'Choose or type a country'], ['name', 'Name', 'Full name'], ['desig', 'Designation', 'e.g. Sales Manager'], ['email', 'Email ID', 'name@tritorc.com'], ['phone', 'Contact no', 'e.g. +91 98765 43210'], ['regions', 'Regions / territory', 'e.g. Maharashtra']];
    const groupsNow = () => [...new Set(R.map(r => String(r.g || '').trim()).filter(Boolean))];
    // a small round profile picture (used on the Leaderboard cards); click it to add or change it
    const inits = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
    const photoCell = r => `<td class="spph"><label class="spav" title="Click to add or change the photo">${r.photo ? `<img src="${r.photo}" alt="">` : `<span>${esc(inits(r.name))}</span>`}<input type="file" accept="image/*" data-ph hidden></label>${r.photo ? `<button type="button" class="spx" data-rmph="${r._k}" title="Remove the photo" aria-label="Remove the photo">&times;</button>` : ''}</td>`;
    const shrink = file => new Promise((ok, no) => { // crop to a square and shrink to 160px so it stays small
      const fr = new FileReader(); fr.onerror = () => no(new Error('Could not read that picture')); fr.onload = () => { const im = new Image(); im.onerror = () => no(new Error('That file is not a picture')); im.onload = () => { const s = Math.min(im.width, im.height), c = document.createElement('canvas'); c.width = c.height = 160; c.getContext('2d').drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 160, 160); ok(c.toDataURL('image/jpeg', 0.82)); }; im.src = fr.result; }; fr.readAsDataURL(file);
    });
    const rowHTML = (r, i) => `<tr data-k="${r._k}"><td class="spsr">${i + 1}</td>${photoCell(r)}${COLS.map(c => `<td><input data-f="${c[0]}" value="${esc(r[c[0]] || '')}" placeholder="${esc(c[2])}" autocomplete="off"${c[0] === 'g' ? ' style="background-image:linear-gradient(45deg,transparent 50%,#6b7280 50%),linear-gradient(135deg,#6b7280 50%,transparent 50%);background-position:calc(100% - 16px) 55%,calc(100% - 11px) 55%;background-size:5px 5px,5px 5px;background-repeat:no-repeat;padding-right:28px"' : ''}></td>`).join('')}<td style="width:36px;text-align:center"><button type="button" data-del="${r._k}" title="Remove this row" aria-label="Remove this row" style="background:none;border:0;color:#6b7280;font-size:20px;line-height:1;cursor:pointer;padding:4px 8px;min-height:0">&times;</button></td></tr>`;
    const mark = () => { dirty = true; $('spSave').disabled = false; $('spDirty').textContent = 'Unsaved changes'; };
    const renumber = () => { body().querySelectorAll('#spTbl tbody tr').forEach((tr, i) => (tr.firstElementChild.textContent = i + 1)); applyFilter(); };
    const fillCountry = () => { // the filter lists every team / country in the sheet
      const s = $('spCountry'), keep = s.value || '__all'; s.innerHTML = '<option value="__all">All countries</option>' + groupsNow().map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('');
      s.value = [...s.options].some(o => o.value === keep) ? keep : '__all';
    };
    function applyFilter() {
      const q = ($('spFind').value || '').trim().toLowerCase(), c = $('spCountry').value; let shown = 0;
      body().querySelectorAll('#spTbl tbody tr').forEach(tr => {
        const r = R.find(x => x._k === tr.dataset.k) || {};
        const ok = (c === '__all' || String(r.g || '').trim() === c) && (!q || [r.g, r.name, r.desig, r.email, r.phone, r.regions].join(' ').toLowerCase().includes(q));
        tr.style.display = ok ? '' : 'none'; if (ok) shown++;
      });
      $('spCount').textContent = shown === R.length ? R.length + ' salespeople' : shown + ' of ' + R.length + ' salespeople';
    }
    const draw = () => {
      const old = document.getElementById('spMenu'); if (old) old.remove();
      body().innerHTML = `<div class="panel"><style>#spTbl thead th{background:#e6f4ea;color:#1f3d2b;position:sticky;top:0;z-index:1;white-space:nowrap}#spTbl td{padding:5px 6px}#spTbl td input{width:100%;min-width:120px;box-sizing:border-box}#spTbl .spsr{width:44px;text-align:center;color:#6b7280}#spTbl tbody tr.spnew td{background:#f3fbf5}#spMenu div:hover{background:#eef0ff}</style>
        <h3>Salesperson records</h3><p class="mut" style="margin-top:0">One row per salesperson: their team or country, name, email, phone and the regions they cover. The list starts with the company contact list. Edit any cell, or click <b>Add salesperson</b> for a new row, then <b>Save records</b>. For <b>Team / country</b>, pick one from the dropdown or type a new one. A salesperson added here also appears in the Salesperson dropdown on leads. When a lead's Salesperson matches a name here (spelled the same), their phone and email fill in on the lead and in its emails. Use commas for more than one email address.</p>
        <div class="row"><label>Team / country <select id="spCountry"></select></label><input id="spFind" placeholder="Search name, email, team or region…" style="min-width:320px"><span class="note" id="spCount"></span></div>
        <div class="tscroll" id="spScroll" style="max-height:560px;margin-top:10px"><table class="tbl" id="spTbl" style="min-width:1180px"><thead><tr><th>Sr</th><th>Photo</th>${COLS.map(c => `<th>${esc(c[1])}</th>`).join('')}<th></th></tr></thead><tbody>${R.map(rowHTML).join('')}</tbody></table></div>
        <div class="row" style="margin-top:10px"><button type="button" class="g" id="spAdd">+ Add salesperson</button></div>
        <div class="row" style="margin-top:12px"><button type="button" id="spSave" ${dirty ? '' : 'disabled'}>Save records</button><button type="button" class="g" id="spUndo">Undo changes</button><span class="note" id="spDirty">${dirty ? 'Unsaved changes' : ''}</span></div></div>`;
      fillCountry(); applyFilter();
      // the dropdown under a Team / country cell: every country in the sheet; typing narrows it, and anything typed is accepted
      const menu = document.createElement('div'); menu.id = 'spMenu'; menu.style.cssText = 'position:fixed;z-index:60;background:#fff;border:1px solid #d9dce3;border-radius:10px;box-shadow:0 8px 24px #10182826;max-height:260px;overflow:auto;padding:4px;display:none'; document.body.appendChild(menu);
      const hide = () => { menu.style.display = 'none'; activeInp = null; };
      const show = (inp, all) => {
        const q = all ? '' : inp.value.trim().toLowerCase(), opts = groupsNow().filter(g => !q || g.toLowerCase().includes(q)); activeInp = inp;
        if (!opts.length) { menu.style.display = 'none'; return; }
        menu.innerHTML = opts.map(g => `<div data-v="${esc(g)}" style="padding:7px 12px;border-radius:7px;cursor:pointer;font-size:14px">${esc(g)}</div>`).join('');
        const b = inp.getBoundingClientRect(); menu.style.left = b.left + 'px'; menu.style.top = b.bottom + 4 + 'px'; menu.style.minWidth = b.width + 'px'; menu.style.display = 'block';
      };
      menu.onmousedown = e => { e.preventDefault(); const d = e.target.closest('[data-v]'); if (d && activeInp) { const inp = activeInp; inp.value = d.dataset.v; inp.dispatchEvent(new Event('input', { bubbles: true })); hide(); } };
      const tb = $('spTbl').querySelector('tbody');
      tb.addEventListener('focusin', e => { if (e.target.dataset.f === 'g') show(e.target, true); else hide(); });
      tb.addEventListener('click', e => { if (e.target.dataset && e.target.dataset.f === 'g' && menu.style.display === 'none') show(e.target, true); });
      tb.addEventListener('focusout', e => { if (e.target.dataset.f === 'g') hide(); });
      tb.addEventListener('keydown', e => { if (e.key === 'Escape' || e.key === 'Tab') hide(); });
      $('spScroll').addEventListener('scroll', hide); window.addEventListener('resize', hide, { once: true });
      tb.addEventListener('input', e => {
        const tr = e.target.closest('tr'), f = e.target.dataset.f; if (!tr || !f) return; const r = R.find(x => x._k === tr.dataset.k); if (!r) return;
        r[f] = e.target.value; mark(); if (f === 'g') { show(e.target, false); fillCountry(); } applyFilter();
      });
      tb.addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; const r = R.find(x => x._k === b.dataset.del); if (!r) return; if ((r.name || r.email) && !confirm('Remove ' + (r.name || r.email) + ' from the salesperson records? (Leads that already have this salesperson are not changed.)')) return; R = R.filter(x => x !== r); b.closest('tr').remove(); fillCountry(); renumber(); mark(); });
      tb.addEventListener('change', async e => { // a picture was chosen for this row
        const inp = e.target.closest('input[data-ph]'); if (!inp || !inp.files[0]) return; const tr = inp.closest('tr'), r = R.find(x => x._k === tr.dataset.k); if (!r) return;
        try { r.photo = await shrink(inp.files[0]); tr.querySelector('.spph').outerHTML = photoCell(r); mark(); } catch (er) { toast(er.message, 'bad'); }
      });
      tb.addEventListener('click', e => { const b = e.target.closest('[data-rmph]'); if (!b) return; const r = R.find(x => x._k === b.dataset.rmph); if (!r) return; r.photo = ''; b.closest('.spph').outerHTML = photoCell(r); mark(); });
      $('spFind').oninput = applyFilter; $('spCountry').onchange = applyFilter;
      $('spAdd').onclick = () => {
        const c = $('spCountry').value; $('spFind').value = '';
        const r = { _k: 'n' + (seq++), g: c !== '__all' ? c : '', name: '', email: '', phone: '', regions: '', addToList: true }; R.push(r); // a new row starts in the country being viewed
        tb.insertAdjacentHTML('beforeend', rowHTML(r, R.length - 1)); const tr = tb.lastElementChild; tr.classList.add('spnew'); renumber(); mark();
        tr.querySelector('[data-f=g]').value ? tr.querySelector('[data-f=name]').focus() : tr.querySelector('[data-f=g]').focus(); tr.scrollIntoView({ block: 'center' });
      };
      $('spUndo').onclick = () => { if (dirty && !confirm('Throw away your unsaved changes?')) return; R = src(); dirty = false; draw(); };
      $('spSave').onclick = async () => {
        try { const r = await api('/api/masters/salespersons', 'PUT', { records: R.map(x => { const { _k, ...o } = x; return o; }) }); S.M = Object.assign({}, S.M, r.masters); R = src(); dirty = false; toast('Salesperson records saved'); draw(); } catch (e) { toast(e.message, 'bad'); }
      };
    };
    draw();
  }

  // Email templates: the types of email people can pick on a lead's Emails tab
  function emailtpl() {
    const E = window.EmailTpl, orig = () => JSON.parse(JSON.stringify(S.M.emailTemplates || [])), defaults = S.M.emailDefaults || [];
    let T = orig(), sel = 0, dirty = false, lastField = 'body', MC = null;
    // Send directly from Outlook: the company's Microsoft app registration (a public id, not a password)
    const drawMail = () => {
      const box = $('mcBox'); if (!box) return;
      if (!MC) { box.innerHTML = ''; api('/api/mailcfg').then(c => { MC = c; drawMail(); }).catch(() => {}); return; }
      const ok = !!MC.clientId, redir = location.origin + '/msal-redirect.html';
      box.innerHTML = `<div class="panel"><h3>Send directly from Outlook ` + (ok ? `<span class="note" style="color:#17724a;margin-left:8px">ON</span>` : `<span class="note" style="margin-left:8px">not set up yet</span>`) + `</h3>
        <p class="mut" style="margin-top:0">With this on, the <b>Send now</b> button on a lead's Emails tab sends the email straight from the <b>signed-in person's own Outlook mailbox</b> (it also appears in their Sent Items). Each person signs in to Microsoft once in a pop-up; the CRM never sees or stores a password. Set it up once:</p>
        <ol style="margin:6px 0 10px 18px;padding:0;font-size:13.5px;line-height:1.55">
          <li>Open <b>portal.azure.com</b> &rarr; <b>Microsoft Entra ID</b> &rarr; <b>App registrations</b> &rarr; <b>New registration</b>. Name it "Tritorc CRM mail", account type "this organizational directory only".</li>
          <li>Under <b>Redirect URI</b> choose <b>Single-page application (SPA)</b> and enter <code>` + esc(redir) + `</code> (add the same for any other address the CRM is opened from, for example <code>http://localhost:3000/msal-redirect.html</code>).</li>
          <li>Open <b>API permissions</b> &rarr; <b>Add a permission</b> &rarr; <b>Microsoft Graph</b> &rarr; <b>Delegated</b> &rarr; <b>Mail.Send</b>. If Microsoft asks, click <b>Grant admin consent</b>.</li>
          <li>On the app's <b>Overview</b> page copy the <b>Application (client) ID</b> and the <b>Directory (tenant) ID</b> into the boxes below.</li></ol>
        <div class="row"><label>Application (client) ID<input id="mcCid" value="` + esc(MC.clientId) + `" placeholder="11111111-2222-3333-4444-555555555555" style="width:340px"></label>
        <label>Directory (tenant) ID or company domain<input id="mcTid" value="` + esc(MC.tenantId) + `" placeholder="tritorc.com" style="width:340px"></label>
        <button type="button" id="mcSave">Save</button>` + (ok ? `<button type="button" class="g" id="mcOff">Turn off</button>` : '') + `</div></div>`;
      $('mcSave').onclick = async () => { try { MC = await api('/api/mailcfg', 'PUT', { clientId: $('mcCid').value.trim(), tenantId: $('mcTid').value.trim() }); toast(MC.clientId ? 'Direct sending from Outlook is on' : 'Direct sending is off'); drawMail(); } catch (e) { toast(e.message, 'bad'); } };
      if ($('mcOff')) $('mcOff').onclick = async () => { if (!confirm('Turn off sending from the CRM? The Send now button stops working; "Open in Outlook" still works.')) return; try { MC = await api('/api/mailcfg', 'PUT', { clientId: '', tenantId: '' }); drawMail(); } catch (e) { toast(e.message, 'bad'); } };
    };
    const TO = { customer: 'The customer (the lead\'s Email)', salesperson: 'The salesperson (the lead\'s Salesperson Email)', other: 'Someone else (type the address on the lead)' };
    const preview = () => {
      const t = T[sel], box = $('etPrev'); if (!box || !t) return;
      const v = Object.assign({}, E.SAMPLE), s = E.fill(t.subject, v), b = E.fill(t.body, v), unk = [...new Set([...s.unknown, ...b.unknown])];
      box.innerHTML = `<div class="note">SUBJECT</div><div style="font-weight:600;margin-bottom:8px">${esc(s.out)}</div><div class="note">MESSAGE</div><div style="white-space:pre-wrap;font-size:13.5px;line-height:1.5">${esc(b.out)}</div>${unk.length ? `<div class="err" style="margin-top:8px">Unknown tag: ${unk.map(k => '{{' + esc(k) + '}}').join(', ')}</div>` : ''}`;
    };
    const mark = () => { dirty = true; const b = $('etSave'); if (b) { b.disabled = false; b.textContent = 'Save changes'; } const n = $('etDirty'); if (n) n.textContent = 'Unsaved changes'; };
    const draw = () => {
      if (sel >= T.length) sel = Math.max(0, T.length - 1); const t = T[sel];
      body().innerHTML = '<div id="mcBox"></div>' + `<div class="panel"><h3>Email templates</h3><p class="mut" style="margin-top:0">These are the types of email people can choose on a lead's <b>Emails</b> tab. Write the wording once; the <b>{{tags}}</b> are filled in from each lead (for example <b>{{customer_name}}</b> or <b>{{salesperson_email}}</b>). Nothing is sent automatically: people review the email and send it from Outlook.</p>
        <div style="display:grid;grid-template-columns:240px minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start">
          <div><div id="etList" style="display:flex;flex-direction:column;gap:6px">${T.map((x, i) => `<button type="button" class="${i === sel ? '' : 'g'}" data-i="${i}" style="text-align:left;white-space:normal"><b data-nm="${i}">${esc(x.name || '(no name)')}</b><br><span style="font-size:12px;font-weight:400;opacity:.85">${esc(x.desc || '')}</span></button>`).join('')}</div><button type="button" id="etNew" style="margin-top:10px;width:100%">+ New email template</button></div>
          <div>${t ? `<label style="display:block">Name<input id="etName" value="${esc(t.name)}" style="width:100%"></label>
            <label style="display:block;margin-top:8px">Short description (shown under the picker)<input id="etDesc" value="${esc(t.desc)}" style="width:100%"></label>
            <label style="display:block;margin-top:8px">Goes to<select id="etTo" style="width:100%">${Object.keys(TO).map(k => `<option value="${k}" ${k === t.to ? 'selected' : ''}>${esc(TO[k])}</option>`).join('')}</select></label>
            <label style="display:block;margin-top:8px">Subject<input id="etSub" value="${esc(t.subject)}" style="width:100%"></label>
            <label style="display:block;margin-top:8px">Message<textarea id="etBody" rows="16" style="width:100%;font-family:ui-monospace,Consolas,monospace;font-size:13px">${esc(t.body)}</textarea></label>
            <div class="note" style="margin-top:8px">FILL IN AUTOMATICALLY - click a tag to put it where your cursor is</div>
            <div id="etChips" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${E.TAGS.map(g => `<button type="button" class="g" data-tag="${g[0]}" title="${esc(g[1])}" style="padding:3px 9px;font-size:12px">{{${g[0]}}}</button>`).join('')}</div>
            <div class="row" style="margin-top:12px"><button type="button" id="etSave" ${dirty ? '' : 'disabled'}>Save changes</button><button type="button" class="g" id="etUndo">Undo edits</button>${defaults.some(x => x.id === t.id) ? '<button type="button" class="g" id="etOrig">Original wording</button>' : ''}<button type="button" class="d" id="etDel">Delete</button><span class="note" id="etDirty">${dirty ? 'Unsaved changes' : ''}</span></div>` : '<p class="mut">No email templates yet. Click “New email template”.</p>'}</div>
          <div><div class="note" style="margin-bottom:6px">WHAT PEOPLE WILL SEE (with sample lead details)</div><div id="etPrev" style="border:1px solid var(--line);border-radius:10px;padding:14px;background:#fff"></div></div>
        </div></div>`;
      drawMail(); preview();
      $('etNew').onclick = () => { T.push({ id: 't' + Date.now().toString(36), name: 'New email', desc: '', to: 'customer', subject: '', body: 'Dear {{customer_name}},\n\n\n\nRegards,\nTeam Tritorc' }); sel = T.length - 1; mark(); draw(); };
      $('etList').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { sel = +b.dataset.i; draw(); } };
      if (!t) return;
      const bind = (id, k) => { $(id).addEventListener('input', () => { t[k] = $(id).value; mark(); preview(); if (k === 'name') { const n = body().querySelector(`[data-nm="${sel}"]`); if (n) n.textContent = t.name || '(no name)'; } }); $(id).addEventListener('focus', () => (lastField = k)); };
      bind('etName', 'name'); bind('etDesc', 'desc'); bind('etSub', 'subject'); bind('etBody', 'body'); $('etTo').onchange = () => { t.to = $('etTo').value; mark(); };
      $('etChips').onclick = e => {
        const b = e.target.closest('[data-tag]'); if (!b) return; const el = $(lastField === 'subject' ? 'etSub' : 'etBody'), tag = '{{' + b.dataset.tag + '}}', s = el.selectionStart == null ? el.value.length : el.selectionStart, en = el.selectionEnd == null ? s : el.selectionEnd;
        el.value = el.value.slice(0, s) + tag + el.value.slice(en); el.focus(); el.setSelectionRange(s + tag.length, s + tag.length); el.dispatchEvent(new Event('input'));
      };
      $('etUndo').onclick = () => { T = orig(); dirty = false; draw(); };
      if ($('etOrig')) $('etOrig').onclick = () => { const o = defaults.find(x => x.id === t.id); if (o && confirm('Put the original wording back in “' + t.name + '”? (Your edits to it are replaced. Click Save changes to keep that.)')) { T[sel] = JSON.parse(JSON.stringify(o)); mark(); draw(); } };
      $('etDel').onclick = () => { if (confirm('Delete the email template “' + t.name + '”? Emails already sent are not affected.')) { T.splice(sel, 1); mark(); draw(); } };
      $('etSave').onclick = async () => {
        if (T.some(x => !String(x.name || '').trim())) return toast('Every email template needs a name', 'warn');
        try { const r = await api('/api/masters/emailtemplates', 'PUT', { templates: T }); S.M = Object.assign({}, S.M, r.masters); T = orig(); dirty = false; toast('Email templates saved'); draw(); } catch (e) { toast(e.message, 'bad'); }
      };
    };
    draw();
  }

  function products() {
    const t = S.M.tree;
    body().innerHTML = `<div class="panel"><h3>Products & services</h3><p class="mut" style="margin-top:0">This drives the dependent dropdowns: <b>Main Category → Product Category → Product Name</b> for products, and <b>Main Category → Service Category</b> for services. One row per line, columns separated by a Tab (you can paste straight from Excel) or by “ | ”.</p>
      <div class="two"><div><b>Products</b> <span class="note">Main Category | Product Category | Product Name</span><textarea id="trP" class="big">${esc(t.products.map(r => r.join('\t')).join('\n'))}</textarea></div>
      <div><b>Services</b> <span class="note">Main Category | Service Category</span><textarea id="trS" class="big">${esc(t.services.map(r => r.join('\t')).join('\n'))}</textarea></div></div>
      <div class="row" style="margin-top:8px"><button id="trSave">Save products & services</button><span class="note">${t.products.length} product rows · ${t.services.length} service rows</span></div></div>`;
    const parse = (v, n) => v.split('\n').map(x => x.split(/\t|\s+\|\s+|\s+>\s+/).map(c => c.trim())).filter(r => r.filter(Boolean).length >= n);
    $('trSave').onclick = async () => {
      try { const r = await api('/api/masters/tree', 'PUT', { products: parse($('trP').value, 3), services: parse($('trS').value, 2) }); S.M = Object.assign({}, S.M, r.masters); toast('Saved - dropdowns are updated'); products(); } catch (e) { toast(e.message, 'bad'); }
    };
  }

  async function clean() {
    const fields = CRM.FIELDS.filter(f => ['s', 'm'].includes(f.t));
    body().innerHTML = `<div class="panel"><h3>Clean-up values</h3><p class="mut" style="margin-top:0">Old sheets spell the same thing in many ways (“O&G”, “Oil and Gas”, “Whatsapp Chat”, “WhatsApp Chat”). Pick a column, tick the spellings that mean the same thing and merge them into one. This changes every matching lead and a backup is taken first.</p>
      <div class="row"><label>Column <select id="cfField">${fields.map(f => `<option>${esc(f.k)}</option>`).join('')}</select></label><button class="g" id="cfLoad">Show values</button></div><div id="cfBody" style="margin-top:10px"></div></div>`;
    const load = async () => {
      const f = $('cfField').value; $('cfBody').innerHTML = '<span class="mut">Loading…</span>';
      const r = await api('/api/values?field=' + encodeURIComponent(f)), list = S.M.lists[CRM.FMAP[f].list] || [];
      $('cfBody').innerHTML = `<div class="tscroll" style="max-height:380px"><table class="tbl"><thead><tr><th></th><th>Value in the leads</th><th class="num">Leads</th><th>In the dropdown?</th></tr></thead><tbody>${r.values.map(v => `<tr><td><input type="checkbox" class="ck" value="${esc(v.value)}"></td><td>${esc(v.value)}</td><td class="num">${v.count}</td><td>${list.includes(v.value) ? '<span class="ok">yes</span>' : '<span class="mut">no (old wording)</span>'}</td></tr>`).join('')}</tbody></table></div>
        <div class="row" style="margin-top:10px">Merge ticked values into <input id="cfTo" list="cfDl" size="34" placeholder="the wording to keep"><datalist id="cfDl">${list.map(x => `<option value="${esc(x)}">`).join('')}</datalist><button id="cfGo">Merge</button><span class="note" id="cfMsg"></span></div>`;
      $('cfGo').onclick = async () => {
        const from = [...$('cfBody').querySelectorAll('tbody input:checked')].map(i => i.value), to = $('cfTo').value.trim();
        if (!from.length) return toast('Tick the values to merge', 'warn'); if (!to) return toast('Type the wording to keep', 'warn');
        if (!confirm('Change ' + from.length + ' value(s) to “' + to + '” on every matching lead?')) return;
        try { const res = await api('/api/rename', 'POST', { field: f, from, to }); S.M = Object.assign({}, S.M, res.masters); S.L = await api('/api/leads'); S.by = new Map(S.L.map(l => [l.id, l])); toast(res.changed + ' leads updated'); load(); } catch (e) { toast(e.message, 'bad'); }
      };
    };
    $('cfLoad').onclick = load; $('cfField').onchange = load; load();
  }

  async function fx() {
    const fb = (await api('/api/settings/fallback')).rates, miss = (await api('/api/fx/missing')).count;
    body().innerHTML = `<div class="panel"><h3>Exchange rates</h3><p class="mut" style="margin-top:0">When someone enters a quotation or order amount in a foreign currency, the CRM looks up the rate for the <b>quotation-sent date</b> (quotes) or <b>booking date</b> (orders), or today's rate if there is no date - the same as your Google Sheet. The rates come from free public sources over the internet and are saved so each date is looked up once. If no source can be reached, the <b>fallback rate</b> below is used and the form says so.</p>
      <div class="row"><b>Test a lookup</b><input id="fxC" value="USD" size="5"><input id="fxD" type="date"><button class="g" id="fxT">Look up</button><span id="fxR" class="note"></span></div></div>
      <div class="panel"><h3>Fallback rates (₹ for 1 unit)</h3><div class="row" id="fbRows">${Object.entries(fb).map(([c, v]) => `<label>${c}<input type="number" step="any" data-c="${c}" value="${v}" style="width:90px"></label>`).join('')}</div>
        <div class="row" style="margin-top:8px"><input id="fbNew" size="5" placeholder="Code, e.g. GBP"><button class="g" id="fbAdd">Add currency</button><button id="fbSave">Save fallback rates</button></div></div>
      <div class="panel"><h3>Missing rupee values</h3><p style="margin-top:0">${miss ? `<b>${miss}</b> lead(s) have a foreign-currency amount but no rupee value (the sheet had none).` : 'Every foreign-currency amount has a rupee value.'}</p>${miss ? '<button id="fxFill">Calculate them now</button>' : ''}<span id="fxFillMsg" class="note"></span></div>`;
    $('fxT').onclick = async () => { $('fxR').textContent = 'Looking up…'; try { const r = await api('/api/fx?cur=' + encodeURIComponent($('fxC').value.trim()) + ($('fxD').value ? '&date=' + $('fxD').value : '')); $('fxR').innerHTML = r.rate ? `<b>1 ${esc(r.cur)} = ₹${r.rate}</b> · source: <b>${esc(r.src)}</b>${r.asof ? ' · ' + esc(r.asof) : ''}${r.src === 'fallback' ? ' <span class="bad">(live sources could not be reached from the server)</span>' : ''}` : '<span class="bad">No rate found</span>'; } catch (e) { $('fxR').textContent = e.message; } };
    $('fbAdd').onclick = () => { const c = $('fbNew').value.trim().toUpperCase(); if (/^[A-Z]{3}$/.test(c)) { $('fbRows').insertAdjacentHTML('beforeend', `<label>${c}<input type="number" step="any" data-c="${c}" style="width:90px"></label>`); $('fbNew').value = ''; } };
    $('fbSave').onclick = async () => { const rates = {}; $('fbRows').querySelectorAll('input').forEach(i => { if (i.value) rates[i.dataset.c] = +i.value; }); try { await api('/api/settings/fallback', 'PUT', { rates }); toast('Fallback rates saved'); } catch (e) { toast(e.message, 'bad'); } };
    if ($('fxFill')) $('fxFill').onclick = async () => { $('fxFillMsg').textContent = ' Working…'; try { const r = await api('/api/fx/backfill', 'POST'); S.L = await api('/api/leads'); S.by = new Map(S.L.map(l => [l.id, l])); $('fxFillMsg').textContent = ' ' + r.done + ' calculated' + (r.left ? ', ' + r.left + ' left - press again' : '') + '.'; } catch (e) { toast(e.message, 'bad'); } };
  }

  async function backup() {
    const r = await api('/api/backups'), kb = n => (n / 1048576 >= 1 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB');
    body().innerHTML = `<div class="panel"><h3>Where your data is</h3><p style="margin-top:0">This CRM is using the data folder<br><code>${esc(r.dataDir)}</code><br><b>${r.leads.toLocaleString()} leads</b> and ${r.users} user(s) · program version ${esc(r.version)}.<br>If this is not the folder you expect, you started the CRM from a different place (for example a newly unzipped copy): close it and start the copy that holds your data.</p>
      <button id="bkGo">Download a backup of all leads now</button></div>
      <div class="panel"><h3>Restore from a backup</h3><p class="mut" style="margin-top:0">Copies are made once a day, before every import or clean-up, and before every program update. Restoring replaces <b>all current leads</b> with the ones in the chosen copy. Today's leads are kept as a new copy first, so a restore can be undone the same way. Users and settings are not changed.</p>
      <div class="tscroll" style="max-height:420px"><table class="tbl"><thead><tr><th>Saved</th><th>Kind</th><th class="num">Leads</th><th class="num">Size</th><th></th></tr></thead><tbody>${r.backups.map(b => `<tr data-n="${esc(b.name)}"><td>${esc(new Date(b.when).toLocaleString())}</td><td>${esc(b.kind)}</td><td class="num">${b.leads.toLocaleString()}</td><td class="num">${kb(b.size)}</td><td><button class="g" data-restore>Restore</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No backups yet</td></tr>'}</tbody></table></div>
      <p class="note">Event and webinar prospects have their own daily copies in the same folder (<code>prospects-…json</code> and <code>events-…json</code>, newest 30 each, plus one before every sheet import). To restore them, stop the CRM and copy the file over <code>data\\prospects.json</code> or <code>data\\events.json</code>.</p><p class="note">To restore the leads by hand instead: stop the CRM, copy a file from <code>data\backups</code> over <code>data\leads.json</code> (rename it to leads.json) and start the CRM again.</p></div>`;
    $('bkGo').onclick = async () => {
      const x = await fetch('/api/backup', { headers: { 'x-token': S.tok } }); if (!x.ok) return toast('Backup failed', 'bad');
      const a = document.createElement('a'); a.href = URL.createObjectURL(await x.blob()); a.download = 'crm-backup-' + stamp() + '.json'; a.click(); toast('Backup downloaded');
    };
    body().onclick = async e => {
      const b = e.target.closest('[data-restore]'); if (!b) return; const tr = b.closest('tr'), n = tr.dataset.n, cnt = tr.children[2].textContent;
      if (!confirm('Replace the ' + r.leads.toLocaleString() + ' leads now in the CRM with the ' + cnt + ' leads in this copy?\n\nSaved: ' + tr.children[0].textContent + '\n\nToday\'s leads are kept as a new copy first.')) return;
      b.disabled = true; b.textContent = 'Restoring…';
      try { const x = await api('/api/backups/restore', 'POST', { name: n }); S.L = await api('/api/leads'); S.by = new Map(S.L.map(l => [l.id, l])); toast('Restored ' + x.restored.toLocaleString() + ' leads (there were ' + x.previous.toLocaleString() + ')'); buildFilterBar(); backup(); }
      catch (er) { toast(er.message, 'bad'); b.disabled = false; b.textContent = 'Restore'; }
    };
  }
})();
