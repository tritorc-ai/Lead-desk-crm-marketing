/* Look and feel helpers shared by both workspaces: status labels (chips) and the column-filter toggle. */
'use strict';
const CHIPS = {
  Disposition: v => (/won|^sale/i.test(v) ? 'green' : /lost/i.test(v) ? 'dark' : /quotation sent/i.test(v) ? 'blue' : /feedback pending|^new/i.test(v) ? 'amber' : 'grey'),
  'Lead Grade': v => ({ A: 'green', B: 'blue', C: 'amber', D: 'grey' }[v] || 'grey'),
  'ABC Lead Qualification': v => ({ A: 'green', B: 'blue', C: 'amber', D: 'grey' }[v] || 'grey'),
  Stage: v => ({ New: 'grey', Contacted: 'blue', 'In conversation': 'blue', 'Requirement identified': 'teal', 'RFQ received': 'green', 'Call later': 'amber' }[v] || 'grey'),
  Priority: v => ({ Hot: 'orange', Warm: 'amber', Cold: 'grey' }[v] || 'grey'),
  'Visit Status': v => ({ Done: 'green', Scheduled: 'blue', 'To plan': 'amber' }[v] || 'grey'),
};
CHIPS['Linked Status'] = CHIPS.Disposition;
const chipClass = (key, v) => (v && CHIPS[key] ? CHIPS[key](String(v)) : '');
const chipHTML = (key, v) => { const k = chipClass(key, v); return k ? `<span class="st st-${k}">${esc(v)}</span>` : esc(v); };

// the row of boxes under the column titles (type to filter one column) is hidden until asked for, like the filter in Google Sheets
const colFilterOn = () => ls.get('crm_colf') === '1' || Object.values(S.colF || {}).some(Boolean);
function applyColFilterVisibility() { const w = $('gwrap'), b = $('cfBtn'); if (w) w.classList.toggle('nofl', !colFilterOn()); if (b) b.classList.toggle('on', colFilterOn()); }
document.addEventListener('click', e => {
  if (!e.target.closest || !e.target.closest('#cfBtn')) return;
  ls.set('crm_colf', ls.get('crm_colf') === '1' ? '0' : '1'); if (ls.get('crm_colf') !== '1') { S.colF = {}; }
  S.rowMeasured = false; layoutGrid(); if (typeof refreshFilterUI === 'function') refreshFilterUI();
});
