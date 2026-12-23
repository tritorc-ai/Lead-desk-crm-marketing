/* Ask the Library: answers questions about who sells what and where, using only the Library data.
   It runs entirely in the browser (plain text matching, no AI service, nothing is sent anywhere). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LibAsk = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const STOP = new Set(('the a an is are was of in for to and or what which who whom where when how many much does do did can we our us it that this these those sold sell sells selling by from at on with me tell show list give all any please about ' +
    'team teams region regions country countries market markets product products service services item items sale sales available cover covers covered offer offers offering there their its has have not no only also each every mix range portfolio ' +
    'most least fewest top highest lowest biggest largest best popular common widely maximum minimum industry industries application applications sector sectors category categories categorie kind kinds type types use uses used anywhere everywhere somewhere anyone anything yet still currently doesnt dont doesn don isnt arent').split(' '));
  const ALIAS = [['united arab emirates', 'uae'], ['emirates', 'uae'], ['saudi arabia', 'ksa'], ['saudi', 'ksa'], ['united states', 'usa'], ['america', 'usa'], ['philippines', 'phillippines'], ['u s a', 'usa'], ['u a e', 'uae']];
  const lc = s => String(s == null ? '' : s).toLowerCase();
  const norm = s => ' ' + lc(s).replace(/&amp;/g, ' and ').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  const stem = w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
  const toks = s => norm(s).trim().split(' ').filter(Boolean).map(stem);
  const uniq = a => [...new Set(a)];
  const join = a => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const plural = (n, w) => n + ' ' + (n === 1 ? w : w === 'country' ? 'countries' : w + 's');

  function data(lib, kind) { return kind === 's' ? { cols: lib.scols, apps: lib.sapps, items: lib.services, label: 'service' } : { cols: lib.pcols, apps: lib.papps, items: lib.products, label: 'product' }; }
  const teamsOf = D => uniq(D.cols.map(c => c.team));
  const colsOf = (D, t) => D.cols.filter(c => c.team === t);
  const soldCols = (D, it) => { const s = new Set(it.c); return D.cols.filter(c => s.has(c.id)); };
  const display = it => it.name.trim() + (it.sku ? ' (' + it.sku + ')' : '');
  const isGen = n => /^across all industries$/i.test(String(n || '').trim());
  const short = t => t.replace(/ Team$/, '');

  function parse(D, q) {
    let nq = norm(q);
    ALIAS.forEach(([a, b]) => { nq = nq.split(' ' + a + ' ').join(' ' + b + ' '); });
    const teams = [], countries = [], inds = [];
    // longest names first so "UAE Exports" wins over "UAE"
    teamsOf(D).map(t => ({ t, k: norm(short(t)).trim() })).sort((a, b) => b.k.length - a.k.length).forEach(({ t, k }) => { if (nq.includes(' ' + k + ' ')) { teams.push(t); nq = nq.split(' ' + k + ' ').join(' '); } });
    uniq(D.cols.map(c => c.name)).map(n => ({ n, k: norm(n).trim() })).sort((a, b) => b.k.length - a.k.length).forEach(({ n, k }) => { if (k && nq.includes(' ' + k + ' ')) { countries.push(n); nq = nq.split(' ' + k + ' ').join(' '); } });
    uniq(D.apps.map(a => a.industry)).map(n => ({ n, k: norm(n).trim() })).sort((a, b) => b.k.length - a.k.length).forEach(({ n, k }) => { if (k && nq.includes(' ' + k + ' ')) { inds.push(n); nq = nq.split(' ' + k + ' ').join(' '); } });
    const rest = nq.trim().split(' ').filter(Boolean).map(stem).filter(w => w.length > 1 && !STOP.has(w) && !STOP.has(w + 's'));
    return { teams, countries, inds, rest };
  }

  function match(D, rest) {
    if (!rest.length) return null;
    const scored = D.items.map(it => { const h = new Set(toks(it.cat + ' ' + it.name + ' ' + (it.sku || ''))); return { it, s: rest.filter(w => h.has(w)).length / rest.length }; });
    const best = Math.max(0, ...scored.map(x => x.s));
    if (best < 0.5) return [];
    return scored.filter(x => x.s === best).map(x => x.it);
  }

  function byCat(items) { const m = new Map(); items.forEach(i => { if (!m.has(i.cat)) m.set(i.cat, []); m.get(i.cat).push(i); }); return m; }
  let ALL = false;
  function listItems(items, max) {
    if (ALL) max = 1e9;
    const out = []; let shown = 0;
    for (const [cat, list] of byCat(items)) {
      if (shown >= max) break;
      const names = uniq(list.map(display)), take = names.slice(0, Math.max(3, max - shown));
      shown += take.length; out.push('- **' + cat + '** (' + names.length + ')'); take.forEach(n => out.push('  - ' + n)); if (take.length < names.length) out.push('  - …and ' + (names.length - take.length) + ' more');
    }
    const left = items.length - shown; if (left > 0 && shown < items.length) out.push('Open the table below to see the rest.');
    return out;
  }
  function whereLines(D, it, teams, countries) {
    const s = soldCols(D, it), want = teams.length || countries.length;
    const use = s.filter(c => (!teams.length || teams.includes(c.team)) && (!countries.length || countries.includes(c.name)));
    if (!s.length) return '- **' + display(it) + '** is not marked as sold by any team yet (no country is ticked in the sheet).';
    if (want && !use.length) return '- **' + display(it) + '**: no, not there. It is sold by ' + join(uniq(s.map(c => short(c.team)))) + '.';
    const by = new Map(); use.forEach(c => { if (!by.has(c.team)) by.set(c.team, []); by.get(c.team).push(c.name); });
    return '- **' + display(it) + '**\n' + [...by].map(([t, cs]) => '  - ' + short(t) + ' team (' + cs.length + (cs.length === colsOf(D, t).length ? ', all its countries' : '') + '): ' + join(cs)).join('\n');
  }

  // ---- spelling help: a word that is not known is matched to the closest word the Library (or the question words below) knows
  const INTENT = 'most least fewest top highest lowest biggest largest best popular widely what which where who how many much sell sells sold selling team teams region regions country countries market markets product products service services industry industries application applications not anywhere everywhere cover covers show list tell give does doesnt dont have has middle east north south west europe asia africa america'.split(' ');
  function dist(a, b, lim) {
    if (Math.abs(a.length - b.length) > lim) return lim + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let min = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev[j - 2] + 1); // two letters swapped
        cur[j] = v; if (v < min) min = v;
      }
      if (min > lim) return lim + 1; prev = cur;
    }
    return prev[b.length];
  }
  const vocabCache = new WeakMap();
  function vocabFor(lib) {
    if (vocabCache.has(lib)) return vocabCache.get(lib);
    const v = new Map(); const add = s => norm(s).trim().split(' ').forEach(w => { if (w.length > 2 && !/\d/.test(w)) v.set(w, (v.get(w) || 0) + 1); });
    INTENT.forEach(w => v.set(w, 50)); STOP.forEach(w => { if (w.length > 2) v.set(w, 50); });
    [lib.products, lib.services].forEach(a => (a || []).forEach(i => { add(i.cat); add(i.name); }));
    [lib.pcols, lib.scols].forEach(a => (a || []).forEach(c => { add(c.name); add(c.team); }));
    [lib.papps, lib.sapps].forEach(a => (a || []).forEach(x => add(x.industry)));
    ALIAS.forEach(([a, b]) => { add(a); add(b); }); vocabCache.set(lib, v); return v;
  }
  function fixTypos(lib, q) {
    const v = vocabFor(lib), changed = [];
    q = String(q).replace(/([A-Za-z])[;:,`.]+(?=[A-Za-z])/g, '$1');
    const out = String(q).replace(/[A-Za-z]{3,}/g, w => {
      const l = w.toLowerCase(); if (v.has(l) || v.has(stem(l)) || v.has(l + 's')) return w;
      const lim = l.length >= 8 ? 2 : l.length >= 5 ? 2 : 1; let best = null, bd = lim + 1, bc = 0;
      v.forEach((c, k) => { if (Math.abs(k.length - l.length) > lim) return; const d = dist(l, k, lim); if (d < bd || (d === bd && d <= lim && (c > bc || (c === bc && best && k.length < best.length)))) { if (d <= lim && (d === 1 || k[0] === l[0])) { best = k; bd = d; bc = c; } } });
      if (best && bd <= lim) { changed.push([w, best]); return best; } return w;
    });
    return { q: out, changed };
  }
  // every answer is shown as points: a first line, then "- " points and "  - " sub-points
  function pointwise(text) {
    return String(text).split('\n').map((l, i) => (i === 0 && !/^\s*-/.test(l)) || /^\s*-/.test(l) || !l.trim() || /:\s*$/.test(l) ? l : '- ' + l).join('\n');
  }
  function answer(lib, kindHint, question, opt) {
    ALL = !!(opt && opt.all);
    const raw = String(question || '').trim(); if (!raw) return answerRaw(lib, kindHint, raw);
    const f = fixTypos(lib, raw);
    let txt = pointwise(answerRaw(lib, kindHint, f.q));
    if (f.changed.length) txt += '\n\n(I read "' + f.changed.map(c => c[0]).join('", "') + '" as "' + f.changed.map(c => c[1]).join('", "') + '".)';
    ALL = false; return txt;
  }
  const whereWords = P => (P.teams.length ? 'by the ' + join(P.teams.map(short)) + ' team' : '') + (P.teams.length && P.countries.length ? ' in ' : '') + (!P.teams.length && P.countries.length ? 'in ' : '') + (P.countries.length ? join(P.countries) : '');
  // open questions: "which product is sold by the most teams", "which team sells the most products", "which country has the most products" ...
  function ranking(D, ql, P) {
    const top = /\b(most|top|highest|largest|biggest|best|maximum|widest|widely|popular|common)\b/.test(ql), low = /\b(least|fewest|lowest|smallest|minimum|rarest|narrow)\b/.test(ql);
    if (!top && !low) return null;
    const dir = low ? 1 : -1, word = low ? 'fewest' : 'most', N = 10;
    const teams = teamsOf(D), what = /\b(which|what|who)\b/.test(ql);
    const sold = i => soldCols(D, i), nTeams = i => teams.filter(t => colsOf(D, t).some(c => i.c.includes(c.id))).length;
    const rows = (title, list, fmt) => { // list: [name, count, extra]
      const out = [title]; const best = list[0]; if (!best) return 'There is nothing to rank yet.';
      list.slice(0, N).forEach(r => { out.push('- **' + r[0] + '**'); out.push('  - ' + fmt(r)); });
      if (list.length > N) out.push('…' + (list.length - N) + ' more not shown.'); return out.join('\n');
    };
    const sortBy = (arr, fn, second) => arr.sort((x, y) => dir * (fn(x) - fn(y)) || (second ? -(second(x) - second(y)) : 0));
    if (/industr|sector|applic/.test(ql)) {
      const inds = uniq(D.apps.map(a => a.industry)).filter(n => !isGen(n)).map(n => { const ids = new Set(D.apps.filter(a => a.industry === n).map(a => a.id)); return [n, D.items.filter(i => i.a.some(x => ids.has(x))).length, D.apps.filter(a => a.industry === n && !/^General \(/.test(a.name)).length]; });
      const l = sortBy(low ? inds.filter(r => r[1] > 0) : inds, r => r[1], r => r[2]);
      return rows('Industries with the ' + word + ' ' + D.label + 's linked:', l, r => plural(r[1], D.label) + ' · ' + plural(r[2], 'application'));
    }
    if (/categor/.test(ql)) {
      const cats = [...byCat(D.items)].map(([c, l]) => [c, l.length, l.filter(i => i.c.length).length]);
      return rows('Categories with the ' + word + ' ' + D.label + 's:', sortBy(cats, r => r[1]), r => plural(r[1], D.label) + ' · ' + r[2] + ' sold by at least one team');
    }
    if (what && /\b(which|what) (is |are )?(the )?(team|teams)\b|\bteam (sells|covers|has)\b/.test(ql)) {
      const countries = /countr|region|market|cover/.test(ql) && !/product|service|sell/.test(ql);
      const l = teams.map(t => [t, countries ? colsOf(D, t).length : D.items.filter(i => colsOf(D, t).some(c => i.c.includes(c.id))).length, colsOf(D, t).length]);
      return rows('Teams by ' + (countries ? 'countries covered' : D.label + 's sold') + ' (' + word + ' first):', sortBy(l, r => r[1]), r => countries ? plural(r[1], 'country') : plural(r[1], D.label) + ' sold · covers ' + plural(r[2], 'country'));
    }
    if (what && /\b(which|what) (is |are )?(the )?(country|countries|market|markets|region)\b/.test(ql)) {
      const l = D.cols.map(c => [c.name === short(c.team) ? c.name : c.name + ' (' + short(c.team) + ')', D.items.filter(i => i.c.includes(c.id)).length]);
      return rows('Countries with the ' + word + ' ' + D.label + 's sold:', sortBy(low ? l.filter(r => r[1] > 0) : l, r => r[1]), r => plural(r[1], D.label) + ' sold');
    }
    // default: the products / services themselves - by number of teams (or countries when you ask about countries)
    const byCountries = /countr|market|region/.test(ql) && !/\bteams?\b/.test(ql);
    const l = D.items.map(i => [display(i), byCountries ? sold(i).length : nTeams(i), byCountries ? nTeams(i) : sold(i).length, i]);
    const base = low ? l.filter(r => r[1] > 0) : l;
    const sorted = sortBy(base, r => r[1], r => r[2]);
    if (!sorted.length) return 'Nothing is sold yet.';
    const topv = sorted[0][1], tie = sorted.filter(r => r[1] === topv).length;
    const head = (low ? 'Sold by the fewest ' : 'Sold by the most ') + (byCountries ? 'countries' : 'teams') + ' - ' + (byCountries ? plural(topv, 'country') : topv + ' of ' + teams.length + ' teams') + (tie > 1 ? ' (' + tie + ' ' + D.label + 's share this)' : '') + ':';
    return rows(head, sorted, r => (byCountries ? plural(r[1], 'country') + ' · ' + plural(r[2], 'team') : plural(r[1], 'team') + ' · ' + plural(r[2], 'country')) + ' · ' + r[3].cat) + (low ? '\n(Only ' + D.label + 's that at least one team sells are counted.)' : '');
  }
  function answerRaw(lib, kindHint, question) {
    const q = String(question || '').trim(); if (!q) return 'Type a question, for example: "Which team sells torque wrenches in Nigeria?"';
    const ql = lc(q);
    let kind = /\bservice/.test(ql) ? 's' : /\bproduct/.test(ql) ? 'p' : kindHint || 'p';
    let D = data(lib, kind), P = parse(D, q);
    if (!/\bservice|\bproduct/.test(ql)) { // if nothing in the question fits the current list, try the other one
      const other = kind === 'p' ? 's' : 'p', D2 = data(lib, other), P2 = parse(D2, q);
      const fit = (d, p) => (match(d, p.rest) || []).length || p.teams.length || p.countries.length || p.inds.length;
      if (!fit(D, P) && fit(D2, P2)) { kind = other; D = D2; P = P2; }
    }
    const note = kind === 's' ? '' : '', head = '';
    const notSold = /\b(?:doesn|don|isn|aren)\W?t\b|\bnot (?:sell|sold|selling|offer)|n.?t (?:sell|offer)|not sold|unsold|not assigned|nobody|no one|not selling|dont sell|doesnt sell|do not sell|does not sell|not selling|not offered|never sold|gaps?\b/.test(ql);
    const howMany = /how many|number of|count\b/.test(ql);
    const whichTeams = /which team|what team|who sells|who sell|teams sell|team sells/.test(ql);
    let items = match(D, P.rest);
    if (items && !items.length && (P.teams.length || P.countries.length)) items = null; // an unknown word should not block a team / country answer
    const out = [];
    const ranked = ranking(D, ql, P); if (ranked) return ranked;

    // industries
    if (P.inds.length && !P.rest.length && !P.teams.length && !P.countries.length) {
      P.inds.forEach(n => {
        const apps = D.apps.filter(a => a.industry === n && !/^General \(/.test(a.name)), ids = new Set(D.apps.filter(a => a.industry === n).map(a => a.id)), list = D.items.filter(i => i.a.some(a => ids.has(a)));
        out.push('**' + n + '**');
        if (apps.length) { out.push('- Applications listed (' + apps.length + '):'); (ALL ? apps : apps.slice(0, 40)).forEach(a => out.push('  - ' + a.name)); if (!ALL && apps.length > 40) out.push('  - …and ' + (apps.length - 40) + ' more'); } else out.push('- No specific applications listed.');
        out.push(list.length ? plural(list.length, D.label) + ' linked to this industry:' : '- No ' + D.label + ' is linked to ' + n + ' in the Library yet. An admin can link them on each ' + D.label + '.');
        if (list.length) out.push(...listItems(list, 25));
      });
      return out.join('\n');
    }
    if (/industr|application|sector/.test(ql) && items && items.length && !P.teams.length && !P.countries.length) {
      items.slice(0, 8).forEach(it => { const all = uniq(it.a.map(id => (D.apps.find(a => a.id === id) || {}).industry).filter(Boolean)), inds = all.filter(n => !isGen(n)); out.push('- **' + display(it) + '**: ' + (inds.length ? 'used in ' + join(inds) + (all.some(isGen) ? ', and for general use across all industries' : '') + '.' : all.length ? 'general use across all industries.' : 'no industry is linked in the Library yet.')); });
      return out.join('\n');
    }

    // not sold
    if (notSold) {
      let base = items || D.items;
      const list = P.teams.length ? base.filter(i => !colsOf(D, P.teams[0]).some(c => i.c.includes(c.id))) : P.countries.length ? base.filter(i => !soldCols(D, i).some(c => P.countries.includes(c.name))) : base.filter(i => !i.c.length);
      const where = P.teams.length ? 'by the ' + short(P.teams[0]) + ' team' : P.countries.length ? 'in ' + join(P.countries) : 'by any team';
      out.push(plural(list.length, D.label) + ' not sold ' + where + (list.length ? ':' : '.'));
      if (!P.teams.length && !P.countries.length && list.length) out.push('("Not sold" means no country is ticked for it in the sheet; it may simply not have been filled in.)');
      out.push(...listItems(list, 30)); return out.join('\n');
    }

    // a specific product / category
    if (items) {
      if (!items.length) return 'I could not find a ' + D.label + ' matching "' + P.rest.join(' ') + '" in the Library. Try fewer words, for example "torque wrench" or "tube expander". You can also ask: "What does the Domestic team sell?" or "Which products are not sold anywhere?"';
      if (howMany && items.length > 1 && !whichTeams) { const s = items.filter(i => i.c.length).length; return plural(items.length, D.label) + ' match "' + P.rest.join(' ') + '"; ' + s + ' of them are sold by at least one team.'; }
      if (items.length > 6) {
        const ok = i => soldCols(D, i).some(c => (!P.teams.length || P.teams.includes(c.team)) && (!P.countries.length || P.countries.includes(c.name))), yes = items.filter(ok);
        if (P.teams.length || P.countries.length) {
          out.push(yes.length ? yes.length + ' of the ' + items.length + ' "' + P.rest.join(' ') + '" ' + D.label + 's are sold ' + whereWords(P) + ':' : 'None of the ' + items.length + ' "' + P.rest.join(' ') + '" ' + D.label + 's is sold ' + whereWords(P) + '.');
          out.push(...listItems(yes, 20)); return out.join('\n');
        }
        out.push(plural(items.length, D.label) + ' match "' + P.rest.join(' ') + '". Which teams sell them, and where:');
        teamsOf(D).forEach(t => { const cs = colsOf(D, t).filter(c => items.some(i => i.c.includes(c.id))), n = items.filter(i => colsOf(D, t).some(c => i.c.includes(c.id))).length; out.push('- **' + short(t) + '**: ' + (n ? n + ' of ' + items.length + ' (' + join(cs.map(c => c.name)) + ')' : 'none')); });
        out.push('Ask about one by name to see exactly where it is sold.'); return out.join('\n');
      }
      const want = P.teams.length || P.countries.length;
      if (want) {
        const yes = items.filter(it => soldCols(D, it).some(c => (!P.teams.length || P.teams.includes(c.team)) && (!P.countries.length || P.countries.includes(c.name)))), no = items.filter(i => !yes.includes(i));
        out.push(yes.length ? 'Yes. ' + plural(yes.length, 'matching ' + D.label) + ' sold ' + whereWords(P) + ':' : 'No. None of the matching ' + D.label + 's is sold ' + whereWords(P) + '.');
        yes.forEach(it => out.push(whereLines(D, it, P.teams, P.countries)));
        if (no.length) { out.push('Not sold ' + whereWords(P) + ':'); uniq(no.map(display)).forEach(n => out.push('- ' + n)); }
        return out.join('\n');
      }
      items.forEach(it => out.push(whereLines(D, it, P.teams, P.countries))); return out.join('\n');
    }

    // a team and / or a country, no product named
    if (P.teams.length || P.countries.length) {
      const set = D.items.filter(i => soldCols(D, i).some(c => (!P.teams.length || P.teams.includes(c.team)) && (!P.countries.length || P.countries.includes(c.name))));
      const who = whereWords(P);
      if (/countr|region|market|cover/.test(ql) && P.teams.length && !P.countries.length && !/sell|product|service/.test(ql)) { P.teams.forEach(t => { out.push('**' + short(t) + ' team** covers ' + plural(colsOf(D, t).length, 'country') + ':'); colsOf(D, t).forEach(c => out.push('- ' + c.name)); }); return out.join('\n'); }
      if (P.countries.length && !P.teams.length) { const t = uniq(D.cols.filter(c => P.countries.includes(c.name)).map(c => short(c.team))); out.push(join(P.countries) + ' is handled by the ' + join(t) + ' team.'); }
      if (howMany) { out.push(plural(set.length, D.label) + ' sold ' + who + '.'); return out.join('\n'); }
      out.push(plural(set.length, D.label) + ' sold ' + who + (set.length ? ':' : '.')); out.push(...listItems(set, 30)); return out.join('\n');
    }

    // overview: which industries / categories do we have
    if (/industr|sector/.test(ql) && !P.inds.length && !P.rest.length) {
      const names = uniq(D.apps.map(a => a.industry)).filter(n => !isGen(n)), gen = D.apps.filter(a => isGen(a.industry)).length;
      out.push('The Library has ' + names.length + ' industries:');
      names.forEach(n => { const ap = D.apps.filter(a => a.industry === n && !/^General \(/.test(a.name)), ids = new Set(D.apps.filter(a => a.industry === n).map(a => a.id)); out.push('- **' + n + '**'); out.push('  - ' + plural(ap.length, 'application') + ' · ' + plural(D.items.filter(i => i.a.some(x => ids.has(x))).length, D.label) + ' linked'); });
      if (gen) out.push('(Plus ' + plural(gen, 'general application') + ' used across all industries - not counted as an industry.)');
      out.push('Ask about one, for example: "What do we sell to ' + names[0] + '?"'); return out.join('\n');
    }
    if (/categor|kinds? of|types? of/.test(ql) && !P.rest.length) {
      const cats = byCat(D.items); out.push('The Library has ' + cats.size + ' categories of ' + D.label + 's:');
      cats.forEach((list, c) => out.push('- **' + c + '** (' + list.length + ')')); return out.join('\n');
    }
    // overview questions
    if (/team|region|countr|market/.test(ql)) { out.push('The Library has ' + plural(teamsOf(D).length, 'team') + ':'); teamsOf(D).forEach(t => { out.push('- **' + short(t) + '** (' + plural(colsOf(D, t).length, 'country') + ')'); out.push('  - ' + join(colsOf(D, t).map(c => c.name))); }); return out.join('\n'); }
    if (howMany) return 'The Library has ' + plural(D.items.length, D.label) + ' in ' + plural(uniq(D.items.map(i => i.cat)).length, 'category') + ', sold by ' + plural(teamsOf(D).length, 'team') + '; ' + D.items.filter(i => !i.c.length).length + ' are not sold by any team yet.';
    return 'I did not understand that one. I answer from the Library only. Try:\n- What does the Domestic team sell in India?\n- Which team sells hydraulic torque wrenches in Nigeria?\n- Where is the tube expander sold?\n- What is sold in Oman?\n- Which products are not sold anywhere?\n- Which countries does the USA team cover?';
  }
  return { answer };
});
