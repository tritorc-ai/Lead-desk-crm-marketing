/* PDF report builder - no libraries. Writes a landscape A4 PDF: cover, then per metric a chart page
   (pie, Pareto / map, trend - all vector) and a statistics page (tables). Text uses the built-in Helvetica font. */
(function () {
  'use strict';
  const PW = 841.89, PH = 595.28, MG = 30, CW = PW - 2 * MG;
  const WIN = { '\u20ac': 0x80, '\u2026': 0x85, '\u2018': 0x91, '\u2019': 0x92, '\u201c': 0x93, '\u201d': 0x94, '\u2022': 0x95, '\u2013': 0x96, '\u2014': 0x97 };
  const n = v => (Math.round(v * 100) / 100).toString();
  function sane(s) { // the standard PDF fonts only know Latin text: swap the few symbols we use, show anything else as "?"
    s = String(s == null ? '' : s).replace(/\u20b9(?=\d)/g, 'Rs. ').replace(/\u20b9/g, 'Rs.').replace(/\u2192/g, '->').replace(/[\u00a0\u2009\u202f]/g, ' ').replace(/[\r\n\t]+/g, ' ').replace(/[\u202a-\u202e]/g, '');
    let o = ''; for (const ch of s) { const c = ch.codePointAt(0); if ((c >= 32 && c < 127) || WIN[ch] || (c >= 160 && c <= 255)) o += ch; else if (c >= 32) o += '?'; } return o;
  }
  const hex = s => { let h = ''; for (const ch of s) { const c = ch.codePointAt(0); h += (c < 128 ? c : WIN[ch] || (c <= 255 ? c : 63)).toString(16).padStart(2, '0'); } return '<' + h + '>'; };
  let cv = null;
  const tw = (s, size, bold) => { cv = cv || document.createElement('canvas').getContext('2d'); cv.font = (bold ? 'bold ' : '') + "100px Arial, Helvetica, 'Liberation Sans', sans-serif"; return cv.measureText(s).width * size / 100; };
  function fit(s, w, size, bold) { s = sane(s); if (tw(s, size, bold) <= w) return s; while (s.length > 1 && tw(s + '\u2026', size, bold) > w) s = s.slice(0, -1); return s + '\u2026'; }
  function col(c) {
    if (!c || c === 'none' || c === 'transparent') return null; c = String(c).trim(); let m;
    if (c[0] === '#') { let h = c.slice(1); if (h.length === 3 || h.length === 4) h = [...h].map(x => x + x).join(''); const r = [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); if (h.length === 8) { const a = parseInt(h.slice(6), 16) / 255; return r.map(v => (v * a + 255 * (1 - a)) / 255); } return r.map(v => v / 255); }
    if ((m = /^rgba?\(([^)]+)\)/.exec(c))) return m[1].split(',').slice(0, 3).map(v => +v / 255);
    if (c === 'white') return [1, 1, 1]; if (c.startsWith('url(')) return [0.55, 0.66, 0.9]; return [0, 0, 0];
  }
  const mul = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3], A[4] * B[0] + A[5] * B[2] + B[4], A[4] * B[1] + A[5] * B[3] + B[5]];
  const TR = (x, y) => [1, 0, 0, 1, x, y], ROT = a => { const r = a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [c, s, -s, c, 0, 0]; };

  // SVG arc -> bezier curves (SVG spec, appendix F.6)
  function arc(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
    if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
    rx = Math.abs(rx); ry = Math.abs(ry); const p = phi * Math.PI / 180, cp = Math.cos(p), sp = Math.sin(p);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
    const lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry); if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
    const sg = fa === fs ? -1 : 1, num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    const k = sg * Math.sqrt(Math.max(0, num / den)), cxp = k * rx * y1p / ry, cyp = -k * ry * x1p / rx, cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
    const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
    let th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry), dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!fs && dth > 0) dth -= 2 * Math.PI; if (fs && dth < 0) dth += 2 * Math.PI;
    const segs = Math.max(1, Math.ceil(Math.abs(dth) / (Math.PI / 2 + 1e-6))), d = dth / segs, t = 4 / 3 * Math.tan(d / 4), out = [];
    for (let i = 0; i < segs; i++) {
      const a1 = th1 + i * d, a2 = a1 + d, c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2);
      const pt = (x, y) => [cp * rx * x - sp * ry * y + cx, sp * rx * x + cp * ry * y + cy];
      const e1 = pt(c1 - t * s1, s1 + t * c1), e2 = pt(c2 + t * s2, s2 - t * c2), e = pt(c2, s2); out.push([e1[0], e1[1], e2[0], e2[1], e[0], e[1]]);
    }
    return out;
  }

  class Doc {
    constructor() { this.pages = []; this.ops = null; this.foot = ''; }
    add() { this.ops = []; this.pages.push(this.ops); return this; }
    o(s) { this.ops.push(s); }
    fill(c) { const k = col(c); if (k) this.o(`${n(k[0])} ${n(k[1])} ${n(k[2])} rg`); return !!k; }
    stroke(c) { const k = col(c); if (k) this.o(`${n(k[0])} ${n(k[1])} ${n(k[2])} RG`); return !!k; }
    rect(x, y, w, h, o) { o = o || {}; const f = o.fill ? this.fill(o.fill) : false, s = o.stroke ? this.stroke(o.stroke) : false; if (!f && !s) return; this.o(`${o.lw || 0.5} w ${n(x)} ${n(y)} ${n(w)} ${n(h)} re ${f && s ? 'B' : f ? 'f' : 'S'}`); }
    line(x1, y1, x2, y2, c, lw, dash) { this.stroke(c || '#999'); this.o(`${lw || 0.5} w ${dash ? '[' + dash + '] 0 d' : ''} ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S ${dash ? '[] 0 d' : ''}`); }
    dot(x, y, r, c) { this.fill(c); const k = 0.5523 * r; this.o(`${n(x + r)} ${n(y)} m ${n(x + r)} ${n(y + k)} ${n(x + k)} ${n(y + r)} ${n(x)} ${n(y + r)} c ${n(x - k)} ${n(y + r)} ${n(x - r)} ${n(y + k)} ${n(x - r)} ${n(y)} c ${n(x - r)} ${n(y - k)} ${n(x - k)} ${n(y - r)} ${n(x)} ${n(y - r)} c ${n(x + k)} ${n(y - r)} ${n(x + r)} ${n(y - k)} ${n(x + r)} ${n(y)} c f`); }
    text(s, x, y, o) { // (x, y) = start of the baseline, y grows downwards
      o = o || {}; s = sane(s); if (!s) return; const size = o.size || 9, w = tw(s, size, o.bold), ax = o.anchor === 'middle' ? -w / 2 : o.anchor === 'end' ? -w : 0;
      const tm = mul(mul(mul([1, 0, 0, -1, 0, 0], TR(ax, 0)), o.m || [1, 0, 0, 1, 0, 0]), TR(x, y)); this.fill(o.color || '#1b2430');
      this.o(`BT /F${o.bold ? 2 : 1} ${size} Tf ${tm.map(n).join(' ')} Tm ${hex(s)} Tj ET`);
    }
    cell(s, x, y, c, rh, fs, bold) { const pd = 4, t = fit(s, c.w - 2 * pd, fs, bold); this.text(t, c.align === 'r' ? x + c.w - pd : x + pd, y + rh - 4, { size: fs, bold, anchor: c.align === 'r' ? 'end' : 'start' }); }
    // draw one of the report's SVG charts, scaled to fit the box; returns the drawn size
    svg(str, x, y, w, h) {
      const root = new DOMParser().parseFromString(str, 'image/svg+xml').documentElement, vb = root.getAttribute('viewBox').split(/\s+/).map(Number), sc = Math.min(w / vb[2], h / vb[3]);
      this.o(`q ${n(sc)} 0 0 ${n(sc)} ${n(x - vb[0] * sc)} ${n(y - vb[1] * sc)} cm ${vb[0]} ${vb[1]} ${vb[2]} ${vb[3]} re W n`); // clip to the chart area, like a browser does
      for (const el of root.querySelectorAll('*')) {
        const tag = el.localName, cls = el.getAttribute('class') || '';
        if (/\b(hd|gd|hit)\b/.test(cls) || !['rect', 'circle', 'line', 'polyline', 'path', 'text'].includes(tag)) continue;
        const a = k => el.getAttribute(k), fillA = a('fill'), strokeA = a('stroke'), lw = parseFloat(a('stroke-width') || 1);
        if (tag === 'text') {
          let m = [1, 0, 0, 1, 0, 0]; (a('transform') || '').replace(/(translate|rotate)\(([^)]*)\)/g, (_, k, v) => { const p = v.split(/[\s,]+/).map(Number); m = mul(k === 'translate' ? TR(p[0], p[1] || 0) : ROT(p[0]), m); });
          const size = parseFloat(a('font-size') || 10); this.text(el.textContent, parseFloat(a('x') || 0), parseFloat(a('y') || 0) + (a('dominant-baseline') === 'middle' ? size * 0.35 : 0), { size, bold: /^(700|bold)$/.test(a('font-weight') || ''), color: fillA || '#000', anchor: a('text-anchor') || 'start', m });
          continue;
        }
        const f = tag === 'line' || tag === 'polyline' ? (fillA ? col(fillA) : null) : fillA === null ? [0, 0, 0] : col(fillA), s = col(strokeA);
        if (!f && !s) continue;
        if (f) this.fill(tag === 'line' || fillA === null ? (fillA || '#000') : fillA); if (s) this.stroke(strokeA);
        const dash = a('stroke-dasharray'); this.o(`${lw} w 1 j ${dash ? '[' + dash.replace(/,/g, ' ') + '] 0 d' : ''}`);
        if (tag === 'rect') this.o(`${a('x') || 0} ${a('y') || 0} ${a('width')} ${a('height')} re`);
        else if (tag === 'circle') { const cx = +a('cx'), cy = +a('cy'), r = +a('r'), k = 0.5523 * r; this.o(`${n(cx + r)} ${n(cy)} m ${n(cx + r)} ${n(cy + k)} ${n(cx + k)} ${n(cy + r)} ${n(cx)} ${n(cy + r)} c ${n(cx - k)} ${n(cy + r)} ${n(cx - r)} ${n(cy + k)} ${n(cx - r)} ${n(cy)} c ${n(cx - r)} ${n(cy - k)} ${n(cx - k)} ${n(cy - r)} ${n(cx)} ${n(cy - r)} c ${n(cx + k)} ${n(cy - r)} ${n(cx + r)} ${n(cy - k)} ${n(cx + r)} ${n(cy)} c`); }
        else if (tag === 'line') this.o(`${a('x1')} ${a('y1')} m ${a('x2')} ${a('y2')} l`);
        else if (tag === 'polyline') this.o((a('points') || '').trim().split(/\s+/).map((p, i) => p.split(',').join(' ') + (i ? ' l' : ' m')).join(' '));
        else this.path(a('d') || '');
        this.o(f && s ? 'B' : f ? 'f' : 'S'); if (dash) this.o('[] 0 d');
      }
      this.o('Q'); return { w: vb[2] * sc, h: vb[3] * sc };
    }
    path(d) {
      const t = d.match(/[MLAZmlaz]|-?\d*\.?\d+(?:e-?\d+)?/g) || []; let i = 0, cx = 0, cy = 0, cmd = '';
      while (i < t.length) {
        if (/[A-Za-z]/.test(t[i])) cmd = t[i++];
        if (cmd === 'M' || cmd === 'L') { cx = +t[i++]; cy = +t[i++]; this.o(`${n(cx)} ${n(cy)} ${cmd === 'M' ? 'm' : 'l'}`); if (cmd === 'M') cmd = 'L'; }
        else if (cmd === 'A') { const rx = +t[i++], ry = +t[i++], ph = +t[i++], fa = +t[i++], fs = +t[i++], x = +t[i++], y = +t[i++]; arc(cx, cy, rx, ry, ph, fa, fs, x, y).forEach(c => this.o(c.map(n).join(' ') + ' c')); cx = x; cy = y; }
        else if (cmd === 'Z' || cmd === 'z') this.o('h'); else i++;
      }
    }
    finish(info) {
      const total = this.pages.length; let out = '%PDF-1.4\n', offs = [];
      const obj = s => { offs.push(out.length); out += (offs.length) + ' 0 obj\n' + s + '\nendobj\n'; };
      const esc = s => sane(s).replace(/[\\()]/g, '\\$&'), d = new Date(), z = v => String(v).padStart(2, '0');
      obj('<< /Type /Catalog /Pages 2 0 R >>');
      obj('<< /Type /Pages /Kids [' + this.pages.map((_, i) => 6 + 2 * i + ' 0 R').join(' ') + '] /Count ' + total + ' >>');
      obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      obj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      obj('<< /Title (' + esc(info.title) + ') /Creator (Marketing CRM) /Producer (Marketing CRM) /CreationDate (D:' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + ') >>');
      this.pages.forEach((ops, i) => {
        this.ops = ops; if (i > 0) { this.line(MG, PH - 24, PW - MG, PH - 24, '#d6dce5', 0.5); this.text(this.foot, MG, PH - 13, { size: 7.5, color: '#66758a' }); this.text('Page ' + (i + 1) + ' of ' + total, PW - MG, PH - 13, { size: 7.5, color: '#66758a', anchor: 'end' }); }
        const lg = window.CRMLOGO, logo = (x, y, w) => { const h = w * lg.h / lg.w; return 'q 0.831 0.141 0.153 rg ' + n(w) + ' 0 0 ' + n(-h) + ' ' + n(x) + ' ' + n(y + h) + ' cm /Lg Do Q'; };
        if (lg) { if (i === 0) { this.rect(PW - MG - 190, 20, 190, 46, { fill: '#ffffff' }); this.o(logo(PW - MG - 190 + 15, 20 + (46 - 160 * lg.h / lg.w) / 2, 160)); } else this.o(logo(PW - MG - 96, 21, 96)); }
        const body = 'q 1 0 0 -1 0 ' + n(PH) + ' cm\n' + ops.join('\n') + '\nQ';
        obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + n(PW) + ' ' + n(PH) + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>' + (lg ? ' /XObject << /Lg ' + (6 + 2 * total) + ' 0 R >>' : '') + ' >> /Contents ' + (7 + 2 * i) + ' 0 R >>');
        obj('<< /Length ' + body.length + ' >>\nstream\n' + body + '\nendstream');
      });
      if (window.CRMLOGO) { const lg = window.CRMLOGO; obj('<< /Type /XObject /Subtype /Image /Width ' + lg.w + ' /Height ' + lg.h + ' /ImageMask true /BitsPerComponent 1 /Filter /ASCIIHexDecode /Length ' + (lg.hex.length + 1) + ' >>\nstream\n' + lg.hex + '>\nendstream'); }
      const xr = out.length; out += 'xref\n0 ' + (offs.length + 1) + '\n0000000000 65535 f \n' + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
      out += 'trailer\n<< /Size ' + (offs.length + 1) + ' /Root 1 0 R /Info 5 0 R >>\nstartxref\n' + xr + '\n%%EOF';
      return new Blob([out], { type: 'application/pdf' });
    }
  }

  // ------------------------------------------------------------------ report layout
  const INK = '#1b2430', MUTED = '#66758a';
  function table(d, x, y, cols, head, rows, o) {
    o = o || {}; const rh = o.rh || 13.5, fs = o.fs || 8, W = cols.reduce((a, c) => a + c.w, 0);
    const split = (s, w) => { s = sane(s); if (tw(s, fs, true) <= w) return [s]; const mid = s.length / 2; let best = -1; for (let i = 0; i < s.length; i++) if (s[i] === ' ' && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i; return best < 0 ? [fit(s, w, fs, true)] : [fit(s.slice(0, best), w, fs, true), fit(s.slice(best + 1), w, fs, true)]; };
    const hl = head.map((h, i) => split(h, cols[i].w - 8)), hh = hl.some(a => a.length > 1) ? fs * 2 + 7 : rh;
    const hd = () => { d.rect(x, y, W, hh, { fill: '#e8edf3' }); let cx = x; cols.forEach((c, i) => { hl[i].forEach((t, k) => d.text(t, c.align === 'r' ? cx + c.w - 4 : cx + 4, y + (hl[i].length > 1 ? fs + 2 + k * (fs + 1.5) : rh - 4), { size: fs, bold: true, anchor: c.align === 'r' ? 'end' : 'start' })); cx += c.w; }); y += hh; };
    hd();
    rows.forEach((r, ri) => {
      if (y + rh > PH - 34) { d.add(); y = o.onPage ? o.onPage(d) : MG; hd(); }
      const cells = Array.isArray(r) ? r : r.cells, bold = !Array.isArray(r) && r.bold;
      if (bold) d.rect(x, y, W, rh, { fill: '#eef3f8' }); else if (ri % 2) d.rect(x, y, W, rh, { fill: '#f7f9fc' });
      let cx = x; cols.forEach((c, i) => { d.cell(cells[i] == null ? '' : cells[i], cx, y, c, rh, fs, bold); cx += c.w; }); y += rh;
    });
    d.line(x, y, x + W, y, '#c3ccd8', 0.5); return y;
  }
  function header(d, sec, mt, sub) {
    d.text(sec.name, MG, 40, { size: 8.5, color: MUTED }); d.text(mt.n + '. ' + mt.title + (sub ? ' - ' + sub : ''), MG, 57, { size: 15, bold: true });
    if (mt.basis && !sub) d.text(mt.basis, MG, 69, { size: 7.5, color: MUTED }); d.line(MG, 74, PW - MG, 74, '#2b6a93', 1.4);
  }
  function legend(d, x, y, items, w, rh) {
    items.slice(0, 14).forEach((it, i) => { const yy = y + i * (rh || 13); d.dot(x + 4, yy - 3, 3.6, it.color); d.text(fit(it.label, w - 92, 8), x + 12, yy, { size: 8 }); d.text(it.val + '  ' + it.pct, x + w, yy, { size: 8, anchor: 'end', color: MUTED }); });
  }
  function trendLegend(d, x, y, lg) {
    let cx = x, cy = y; lg.forEach(it => { const w = tw(sane(it.label), 8) + 24; if (cx + w > PW - MG) { cx = x; cy += 12; } if (it.dash) d.line(cx, cy - 3, cx + 12, cy - 3, it.color, 1.6, '3 2'); else d.line(cx, cy - 3, cx + 12, cy - 3, it.color, 2.2); d.text(it.label, cx + 16, cy, { size: 8 }); cx += w + 6; });
  }
  function cover(d, D) {
    d.add(); d.rect(0, 0, PW, 150, { fill: '#22313f' });
    d.text(D.app || 'Marketing CRM', MG, 56, { size: 12, color: '#9fb3c8' }); d.text(D.title, MG, 92, { size: 26, bold: true, color: '#ffffff' }); d.text(D.period, MG, 120, { size: 15, color: '#ffffff' });
    const rows = D.coverRows || [['Period', D.period], ['Trend grouped by', D.trendBy], ['Teams', D.teams], ['Company', D.entity], ['Other filters', D.filters || 'none'], ['Leads received in the period', String(D.leadCount.toLocaleString('en-IN'))], ['Prepared', D.generated + (D.user ? ' by ' + D.user : '')]];
    rows.forEach((r, i) => { d.text(r[0], MG, 186 + i * 18, { size: 9, color: MUTED }); d.text(fit(r[1], 600, 10), MG + 130, 186 + i * 18, { size: 10 }); });
    const KC = D.kpis.length > 8 ? 5 : 4, KW = KC === 5 ? 157 : 196; // nine headline numbers: five to a row, so they still fit above "Contents"
    D.kpis.forEach((k, i) => { const x = MG + (i % KC) * KW, y = 330 + Math.floor(i / KC) * 78; d.rect(x, y, KW - 12, 64, { fill: '#f4f7fa', stroke: '#d6dce5' }); d.text(k[0], x + 12, y + 33, { size: 20, bold: true }); d.text(k[1], x + 12, y + 51, { size: 9, color: MUTED }); });
    d.text('Contents', MG, 505, { size: 10, bold: true });
    d.text(fit(D.sections.map(s => s.name + ' (' + s.metrics.length + ')').join('   ·   '), CW, 9), MG, 520, { size: 9, color: INK });
    if (D.note) d.text(D.note, MG, 540, { size: 8, color: MUTED });
    else { d.text('Quotes are counted on the quotation-sent date and sales on the booking date; everything else on the lead date.', MG, 540, { size: 8, color: MUTED });
      d.text('Quote -> order: by value = value of orders won / value quoted (in rupees); by number = orders won / quotes sent; both within the period.', MG, 552, { size: 8, color: MUTED }); }
  }
  function chartPage(d, sec, m, D) {
    d.add(); header(d, sec, m);
    d.text(m.unit + ': ' + m.total + (m.avgLine ? '   |   average per period (line): ' + m.avgLine : '') + (m.goal ? '   |   goal per period: ' + m.goal : '') + '   |   ' + D.period, MG, 88, { size: 8.5, color: INK });
    let y = 96;
    if (m.empty) d.text('No data for this period and team selection', MG, 150, { size: 12, color: MUTED });
    if (m.pie) { d.svg(m.pie.svg, MG, y, 176, 176); legend(d, MG + 188, y + 12, m.pie.legend, 196, 13.2); }
    else if (m.bars) d.svg(m.bars, MG, y, m.pareto ? 400 : m.funnel ? 782 : 560, m.funnel ? 340 : 205);
    else if (m.geo) d.svg(m.geo, MG, y, 410, 160);
    if (m.pareto) d.svg(m.pareto, m.geo ? 450 : 424, y, m.geo ? 362 : 388, 205);
    if (m.rej) d.text(m.rej, MG, 296, { size: 8, color: INK });
    if (m.trend) {
      d.text(m.trend.title + '  (solid = value per period, dashed = average' + (m.goal ? ', dotted = goal' : '') + ')', MG, 316, { size: 9.5, bold: true });
      d.svg(m.trend.svg, MG, 324, CW, 196); trendLegend(d, MG, 536, m.trend.legend);
    }
  }
  function indiaPage(d, sec, m, D) {
    d.add(); header(d, sec, m, 'India by region and state');
    if (m.india.pie) { d.svg(m.india.pie.svg, MG, 96, 176, 176); legend(d, MG + 188, 108, m.india.pie.legend, 196, 13.2); }
    d.svg(m.india.pareto, 424, 96, 388, 205);
    d.text('The state is read from the Location text of each Indian lead (field "India state").', MG, 320, { size: 8, color: MUTED });
  }
  function tablePage(d, sec, m, D) { // a plain table page (funnel, event results)
    d.add(); header(d, sec, m, m.pie || m.pareto || m.bars ? 'details' : ''); const T = m.table, sum = T.widths.reduce((a, b) => a + b, 0), cols = T.widths.map((w, i) => ({ w: w / sum * CW, align: T.align && T.align[i] === 'r' ? 'r' : 'l' }));
    const rows = T.rows.map((r, i) => (T.boldLast && i === T.rows.length - 1 ? { cells: r, bold: true } : r)); table(d, MG, 90, cols, T.head, rows, { rh: 14, fs: T.head.length > 9 ? 7.2 : 8.5, onPage: dd => { dd.text(m.title + ' (continued)', MG, 50, { size: 11, bold: true }); return 62; } });
    if (!T.rows.length) d.text('No data for this period.', MG, 130, { size: 10, color: MUTED });
  }
  function statsPage(d, sec, m, D) {
    if (m.table) return tablePage(d, sec, m, D);
    d.add(); header(d, sec, m, 'statistics'); const avg = m.catHead.length === 3;
    d.text('By ' + m.catHead[0].toLowerCase() + ' - ' + D.period, MG, 92, { size: 9.5, bold: true });
    const cols = avg ? [{ w: 300 }, { w: 100, align: 'r' }, { w: 90, align: 'r' }] : [{ w: 300 }, { w: 100, align: 'r' }, { w: 80, align: 'r' }, { w: 90, align: 'r' }];
    let y = table(d, MG, 98, cols, m.catHead, m.catRows.slice(0, 14), { rh: 13 }); if (m.catRows.length > 14) { d.text('… and ' + (m.catRows.length - 14) + ' more categories (see the Excel download)', MG, y + 11, { size: 7.5, color: MUTED }); y += 12; }
    y += 20; d.text(m.trend.title + ' - ' + D.period, MG, y, { size: 9.5, bold: true }); y += 6;
    const nb = m.bucketHead.length - 2;
    if (nb <= 14) { const lw = 150, vw = Math.floor((CW - lw) / (nb + 1)); table(d, MG, y, [{ w: lw }, ...Array(nb + 1).fill(0).map(() => ({ w: vw, align: 'r' }))], m.bucketHead, m.bucketRows.map((r, i) => (i === m.bucketRows.length - 1 ? { cells: r, bold: true } : r)), { rh: 13, fs: nb > 9 ? 7 : 8 }); }
    else { // many periods: list the all-category total per period in side-by-side blocks
      const all = m.bucketRows[m.bucketRows.length - 1], per = 20, blocks = 5, bw = Math.floor(CW / blocks), room = Math.min(per * blocks, nb);
      for (let b = 0; b < blocks; b++) { const rows = []; for (let i = b * per; i < Math.min(room, (b + 1) * per); i++) rows.push([m.bucketHead[i + 1], all[i + 1]]); if (rows.length) table(d, MG + b * bw, y, [{ w: bw - 74 }, { w: 64, align: 'r' }], ['Period', 'All'], rows, { rh: 11.5, fs: 7.5 }); }
      if (nb > room) d.text('… ' + (nb - room) + ' more periods not shown (see the Excel download)', MG, PH - 40, { size: 7.5, color: MUTED });
    }
  }
  function ongoingPages(d, sec, D) {
    const cols = [{ w: 28 }, { w: 82 }, { w: 150 }, { w: 30 }, { w: 78 }, { w: 88 }, { w: 62 }, { w: 180 }, { w: 84, align: 'r' }], head = ['Sr', 'Lead No.', 'Name of company', 'Type', 'Country', 'Salesperson', 'Team', 'Requirement', 'Quote value'];
    d.add(); d.text(sec.name, MG, 40, { size: 8.5, color: MUTED }); d.text('Ongoing quotations (' + sec.ongoingTotal + ' open' + (sec.ongoing.length < sec.ongoingTotal ? ', largest ' + sec.ongoing.length + ' shown' : '') + ')', MG, 57, { size: 15, bold: true }); d.line(MG, 74, PW - MG, 74, '#2b6a93', 1.4);
    table(d, MG, 84, cols, head, sec.ongoing, { rh: 13.8, fs: 7.5, onPage: dd => { dd.text('Ongoing quotations (continued)', MG, 50, { size: 11, bold: true }); return 62; } });
  }
  window.CRMPDF = {
    build(D) {
      const d = new Doc(); d.foot = D.foot || ('Marketing CRM  |  ' + D.period + '  |  ' + D.teams + (D.entity ? '  |  ' + D.entity : ''));
      cover(d, D);
      D.sections.forEach(sec => { sec.metrics.forEach(m => { if (m.pie || m.pareto || m.bars || m.geo || m.trend || m.empty) chartPage(d, sec, m, D); if (m.india) indiaPage(d, sec, m, D); statsPage(d, sec, m, D); }); if (sec.ongoing) ongoingPages(d, sec, D); });
      return d.finish({ title: (D.app || 'Marketing CRM') + ' - ' + D.title + ' - ' + D.period });
    },
  };
})();
