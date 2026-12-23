// Reads lead-ad leads (Facebook / Instagram instant forms) from Meta's Graph API.
// The Page access token comes only from the server's environment (META_PAGE_TOKEN) - it is never stored in the CRM data or the code.
const https = require('https');
const GRAPH = 'https://graph.facebook.com/v21.0';

function get(url, token) {
  return new Promise((ok, no) => {
    const req = https.get(url, { timeout: 25000, headers: { Authorization: 'Bearer ' + token } }, r => {
      let b = ''; r.on('data', c => (b += c));
      r.on('end', () => { let j; try { j = JSON.parse(b); } catch (e) { return no(new Error('Meta sent an answer the CRM could not read')); } if (j.error) return no(new Error('Meta says: ' + String(j.error.message || 'error').slice(0, 220))); ok(j); });
    });
    req.on('error', e => no(new Error('Could not reach Meta: ' + e.message)));
    req.on('timeout', () => req.destroy(new Error('Meta did not answer in time')));
  });
}
async function all(url, token, maxPages) {
  const out = []; for (let i = 0; i < maxPages && url; i++) { const j = await get(url, token); out.push(...(j.data || [])); url = (j.paging && j.paging.next) || ''; } return out;
}
// -> [{ id, created, platform, form, campaign, ad, fields: [[question, answer], ...] }]
async function fetchLeads({ token, pageId, since }) {
  const pid = pageId || (await get(GRAPH + '/me?fields=id', token)).id;
  const forms = await all(`${GRAPH}/${pid}/leadgen_forms?fields=id,name&limit=100`, token, 5), rows = [];
  const filt = since ? '&filtering=' + encodeURIComponent(JSON.stringify([{ field: 'time_created', operator: 'GREATER_THAN', value: since }])) : '';
  for (const f of forms) {
    const leads = await all(`${GRAPH}/${f.id}/leads?fields=id,created_time,field_data,ad_name,campaign_name,platform,is_organic&limit=100${filt}`, token, 60);
    leads.forEach(l => rows.push({ id: l.id, created: l.created_time, platform: l.platform || '', form: f.name || '', campaign: l.campaign_name || '', ad: l.ad_name || '', organic: !!l.is_organic, fields: (l.field_data || []).map(d => [d.name, (d.values || []).join(', ')]) }));
  }
  return rows;
}
module.exports = { fetchLeads };
