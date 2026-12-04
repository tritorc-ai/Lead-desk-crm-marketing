/* Photos and company logos in the forms (shared by both workspaces).
   A picture is shrunk in the browser first (photos 1200 px, logos 600 px), then uploaded; it is shown by fetching it with the sign-in token. */
'use strict';
const PIC = { idx: { photos: {}, logos: {}, settings: { finder: true, auto: false } }, urls: new Map() };
async function picLoadIndex() { try { PIC.idx = await api('/api/media/index'); } catch (e) { /* offline: keep what we have */ } }
const picPhoto = (kind, id) => (id && PIC.idx.photos[kind + ':' + id]) || '';
const picLogo = company => { const k = CRMP.normCompany(company || ''); return k && PIC.idx.logos[k] ? PIC.idx.logos[k].file : ''; };
async function picURL(file) {
  if (PIC.urls.has(file)) return PIC.urls.get(file);
  const r = await fetch('/api/media/file/' + file, { headers: { 'x-token': S.tok } }); if (!r.ok) throw new Error('picture not found');
  const u = URL.createObjectURL(await r.blob()); PIC.urls.set(file, u); return u;
}
const picFinderOn = () => !PIC.idx.settings || PIC.idx.settings.finder !== false, picAutoOn = () => !!(PIC.idx.settings && PIC.idx.settings.auto && PIC.idx.settings.finder !== false);
function picHydrate(root) { root.querySelectorAll('img[data-pic]').forEach(async im => { try { im.src = await picURL(im.dataset.pic); im.hidden = false; } catch (e) { im.hidden = true; } }); }
async function picDecode(blob) { // SVG and icon files need the slower way
  if (!/svg/.test(blob.type)) { try { return await createImageBitmap(blob); } catch (e) { /* try the slower way */ } }
  const url = URL.createObjectURL(blob); try { const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('unreadable')); i.src = url; }); return { width: im.naturalWidth || 600, height: im.naturalHeight || 300, draw: im }; } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
}
async function picShrink(file, o) {
  let bmp; try { bmp = await picDecode(file); } catch (e) { throw new Error('This picture format cannot be read here. Please use a JPEG or PNG picture.'); }
  const sc = Math.min(1, o.max / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * sc)), h = Math.max(1, Math.round(bmp.height * sc));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'); if (!o.png) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); } g.drawImage(bmp.draw || bmp, 0, 0, w, h);
  const blob = await new Promise(r => cv.toBlob(r, o.png ? 'image/png' : 'image/jpeg', 0.86)); if (!blob) throw new Error('Could not prepare the picture');
  if (blob.size > 4 * 1024 * 1024) throw new Error('The picture is still very large after shrinking. Please choose a smaller one.'); return blob;
}
async function picSend(path, method, blob) {
  const r = await fetch(path, { method, headers: Object.assign({ 'x-token': S.tok }, blob ? { 'Content-Type': blob.type } : {}), body: blob || undefined }); const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'The picture could not be saved (' + r.status + ')'); return j;
}
const picInitials = (name, company) => { const t = String(name || company || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase(); return t || '?'; };
// small round picture and company logo at the top of a form
const picAvatarHTML = (kind, rec, company, name) => `<span class="av" id="picAv">${picAvInner(kind, rec, name, company)}</span>`;
const picAvInner = (kind, rec, name, company) => { const lg = picLogo(company); if (lg) return `<img class="avlogo" data-pic="${lg}" alt="" hidden>`; const f = picPhoto(kind, rec.id); return f ? `<img data-pic="${f}" alt="" hidden>` : esc(picInitials(name, company)); };
const picLogoHTML = company => `<span id="picHL">${picLogoInner(company)}</span>`;
const picLogoInner = company => { const f = picLogo(company); return f ? `<img class="clogo" data-pic="${f}" alt="" hidden>` : ''; };
function picHeadRefresh(root, kind, rec, company, name) { const a = root.querySelector('#picAv'), l = root.querySelector('#picHL'); if (a) a.innerHTML = picAvInner(kind, rec, name, company); if (l) l.innerHTML = picLogoInner(company); picHydrate(root); }
// the "Photo and company logo" section of a form
function picSectionHTML(kind, rec, o) {
  const pf = picPhoto(kind, rec.id), lf = picLogo(o.company), pl = o.photoLabel;
  return `<div class="sec a" id="picSec"><h4>${esc(pl)} and company logo</h4><div class="mrow">
    <div class="mtile"><div class="mlabel">${esc(pl)}</div><div class="mimg" id="picP">${pf ? `<img data-pic="${pf}" alt="${esc(pl)}" title="Click to see it full size" hidden>` : '<span class="mut">No picture yet</span>'}</div>
      <div class="mbtns"><button type="button" class="g" id="picPUp" ${o.canPhoto && rec.id ? '' : 'disabled'}>${pf ? 'Replace picture' : 'Add picture'}</button><button type="button" class="d" id="picPDel" ${pf && o.canPhoto ? '' : 'hidden'}>Remove</button></div>
      ${rec.id ? '' : '<div class="note">Save first, then you can add the picture.</div>'}</div>
    <div class="mtile"><div class="mlabel">Company logo</div><div class="mimg logo" id="picL">${lf ? `<img data-pic="${lf}" alt="Company logo" title="Click to see it full size" hidden>` : '<span class="mut">No logo yet</span>'}</div>
      <div class="mbtns"><button type="button" class="g" id="picLUp" ${o.canLogo ? '' : 'disabled'}>${lf ? 'Replace logo' : 'Add logo'}</button><button type="button" class="g" id="picLFind" ${o.canLogo && picFinderOn() ? '' : 'hidden'} title="Look for the logo on the web, from the company name">Find logo automatically</button><button type="button" class="d" id="picLDel" ${lf && o.canLogo ? '' : 'hidden'}>Remove</button></div><div id="picFind"></div>
      <div class="note">One logo per company: it shows on every lead and prospect from this company.${o.canLogo ? '' : ' Only admin, marketing and events users can change it.'}</div></div>
  </div><input type="file" id="picFile" accept="image/png,image/jpeg,image/webp" hidden></div>`;
}
function picBig(src) {
  let d = document.getElementById('picBig'); if (!d) { d = document.createElement('dialog'); d.id = 'picBig'; d.innerHTML = '<img alt=""><div class="note" style="text-align:center;padding:6px">Click anywhere to close</div>'; d.onclick = () => d.close(); document.body.appendChild(d); }
  d.querySelector('img').src = src; d.showModal();
}
// o: { canPhoto, canLogo, photoLabel, getCompany(), getName(), onChange() }
function picWire(root, kind, rec, o) {
  const q = id => root.querySelector('#' + id), inp = q('picFile'); if (!inp) return; let which = '';
  const redraw = () => {
    const pf = picPhoto(kind, rec.id), lf = picLogo(o.getCompany());
    q('picP').innerHTML = pf ? `<img data-pic="${pf}" alt="" title="Click to see it full size" hidden>` : '<span class="mut">No picture yet</span>'; q('picL').innerHTML = lf ? `<img data-pic="${lf}" alt="Company logo" title="Click to see it full size" hidden>` : '<span class="mut">No logo yet</span>';
    q('picLFind').hidden = !(o.canLogo && picFinderOn()); q('picPUp').textContent = pf ? 'Replace picture' : 'Add picture'; q('picPDel').hidden = !(pf && o.canPhoto); q('picLUp').textContent = lf ? 'Replace logo' : 'Add logo'; q('picLDel').hidden = !(lf && o.canLogo);
    picHydrate(root); picHeadRefresh(root, kind, rec, o.getCompany(), o.getName());
  };
  const run = async fn => { try { await fn(); await picLoadIndex(); redraw(); } catch (e) { toast(e.message, 'bad'); } };
  q('picPUp').onclick = () => { which = 'photo'; inp.value = ''; inp.click(); };
  q('picLUp').onclick = () => { if (!o.getCompany().trim()) return toast('Enter the company name first, then add the logo', 'warn'); which = 'logo'; inp.value = ''; inp.click(); };
  inp.onchange = () => { const f = inp.files[0]; if (!f) return; run(async () => { if (which === 'photo') await picSend(`/api/media/photo?kind=${kind}&id=${rec.id}`, 'POST', await picShrink(f, { max: 1200, png: false })); else await picSend('/api/media/logo?company=' + encodeURIComponent(o.getCompany().trim()), 'POST', await picShrink(f, { max: 600, png: true })); toast('Picture saved'); }); };
  q('picPDel').onclick = () => { if (confirm('Remove this picture?')) run(async () => { await picSend(`/api/media/photo?kind=${kind}&id=${rec.id}`, 'DELETE'); toast('Picture removed'); }); };
  q('picLDel').onclick = () => { if (confirm('Remove the logo of this company? It disappears from every lead and prospect of the company.')) run(async () => { await picSend('/api/media/logo?company=' + encodeURIComponent(o.getCompany().trim()), 'DELETE'); toast('Logo removed'); }); };
  const find = async auto => { // look the logo up from the company name; the person confirms one
    if (!o.canLogo || !picFinderOn()) return; const name = o.getCompany().trim(), box = q('picFind'); if (name.length < 3) { if (!auto) toast('Enter the company name first', 'warn'); return; }
    if (auto && (picLogo(name) || find.last === name)) return; find.last = name; box.innerHTML = '<div class="note">Looking for the logo of this company…</div>';
    try {
      const r = await api('/api/media/logo-search', 'POST', { company: name }); if (!r.candidates.length) { box.innerHTML = '<div class="note">No logo was found automatically. You can add one yourself with "Add logo".</div>'; return; }
      box.innerHTML = `<div class="note"><b>Is one of these the right logo?</b> Nothing is saved until you pick one. ${esc((r.notes || []).join(' '))}</div><div class="cands">${r.candidates.map((c, i) => `<div class="cand"><img src="${c.dataUrl}" alt=""><div class="note">${esc(c.label)}</div><button type="button" class="g" data-c="${i}">Use this logo</button></div>`).join('')}<button type="button" class="d" id="picNone">None of these</button></div>`;
      box.onclick = e => { if (e.target.id === 'picNone') { box.innerHTML = ''; return; } const b = e.target.closest('[data-c]'); if (b) run(async () => { const c = r.candidates[+b.dataset.c], blob = await (await fetch(c.dataUrl)).blob(); await picSend('/api/media/logo?company=' + encodeURIComponent(name), 'POST', await picShrink(blob, { max: 600, png: true })); box.innerHTML = ''; toast('Logo saved'); }); };
    } catch (e) { box.innerHTML = auto || e.message === 'session' ? '' : `<div class="err">${esc(e.message)}</div>`; }
  };
  q('picLFind').onclick = () => { find.last = ''; find(false); }; if (o.companyInput) o.companyInput.addEventListener('change', () => { if (picAutoOn()) find(true); }); // only when the option "suggest a logo while I type" is switched on
  root.addEventListener('click', e => { const im = e.target.closest && e.target.closest('.mimg img'); if (im && im.src) picBig(im.src); });
  picHydrate(root); picLoadIndex().then(redraw);
}

// ---- the logo finder is optional: Admin, Logo finder
async function renderLogoAdmin(box) {
  await picLoadIndex(); const st = PIC.idx.settings || { finder: true, auto: false };
  box.innerHTML = `<div class="panel"><h3>Logo finder</h3><p style="margin-top:0">In a lead or prospect form, <b>Find logo automatically</b> looks for the company's logo on the web from its name and shows you what it found; nothing is saved until you pick one.</p>
    <div class="row"><label class="row"><input type="checkbox" id="lgOn" ${st.finder ? 'checked' : ''}> Logo finder is available (the "Find logo automatically" button)</label></div>
    <div class="row" style="margin-top:8px"><label class="row"><input type="checkbox" id="lgAuto" ${st.auto ? 'checked' : ''}> Also suggest a logo by itself when a company name is typed in a form</label></div>
    <div class="row" style="margin-top:12px"><button id="lgSave">Save</button><span class="note" id="lgMsg"></span></div>
    <p class="note" style="margin-bottom:0"><b>What leaves this computer when it looks:</b> the company name goes to Wikidata (wikidata.org); the company's website address (from the e-mail addresses in your leads, or from Wikidata) is visited to read its icon, and a site-icon service (Google) is asked for the small icon. If no website address is known and Ask Claude is set up, the company name is also sent to Claude to guess the address. No customer names, e-mails or phone numbers are sent. The computer that runs the CRM needs internet access.</p></div>`;
  $('lgSave').onclick = async () => { try { PIC.idx.settings = await api('/api/media/logo-settings', 'PUT', { finder: $('lgOn').checked, auto: $('lgAuto').checked }); $('lgMsg').textContent = 'Saved.'; $('lgMsg').className = 'ok'; toast('Saved'); } catch (e) { toast(e.message, 'bad'); } };
}
