const $ = (s) => document.querySelector(s);
const strip = $('#strip');

// Inline icon set (stroke icons, inherit text colour).
const SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></symbol>
<symbol id="i-gauge" viewBox="0 0 24 24"><path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 18 4-6M7 18h.01M17 18h.01M12 8v.01"/></symbol>
<symbol id="i-truck" viewBox="0 0 24 24"><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/></symbol>
<symbol id="i-doc" viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/></symbol>
<symbol id="i-alert" viewBox="0 0 24 24"><path d="M12 3 2 20h20L12 3Z"/><path d="M12 10v4M12 17.5v.01"/></symbol>
<symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></symbol>
<symbol id="i-link" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></symbol>
<symbol id="i-users" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/></symbol>
<symbol id="i-road" viewBox="0 0 24 24"><path d="M8 3 4 21M16 3l4 18M12 4v3M12 10.5v3M12 17v3"/></symbol>
<symbol id="i-ext" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></symbol>
<symbol id="i-up" viewBox="0 0 24 24"><path d="M12 19V5M5 12l7-7 7 7"/></symbol>
<symbol id="i-layers" viewBox="0 0 24 24"><path d="m12 3 9 5-9 5-9-5 9-5ZM3 13l9 5 9-5"/></symbol>
</defs></svg>`;
document.body.insertAdjacentHTML('afterbegin', SPRITE);
function ic(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'i');
  s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', '#i-' + name);
  s.append(u);
  return s;
}
const SEC_ICON = { 'Signals': 'alert', 'Authority and insurance history': 'doc', 'Who owns this company?': 'users', 'California Motor Carrier Permit': 'road', 'Census record': 'truck', 'DotLookup risk check': 'gauge', 'Federal checks': 'doc' };
const healthP = fetch('/api/health').then((r) => r.json()).catch(() => null);
const LEVEL_ICON = { high: 'alert', medium: 'alert', low: 'info', clear: 'info' };

// Fade sections in as they scroll into view.
const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.08 }) : null;
function armReveal() {
  if (!io) return;
  document.documentElement.classList.add('rv');
  document.querySelectorAll('#out .sec, #out .verdict').forEach((el) => { el.classList.add('reveal'); io.observe(el); });
}

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return e;
}

const LEVELS = {
  high:   ['Needs review', 'At least one high-severity signal. These are trust signals, not fraud findings.'],
  medium: ['Check the details', 'Some signals worth a closer look before approving.'],
  low:    ['Minor notes', 'Only low-severity observations.'],
  clear:  ['No flags in FMCSA public data', 'That does not mean the carrier is safe. Verify insurance and identity independently.'],
};
const STATUS_WORD = { A: 'Active', I: 'Inactive', P: 'Pending' };

// Codes shown in the census record, expanded so a bare letter is never the whole story.
// Operation: FMCSA Company Census data dictionary (CARRIER_OPERATION: A Interstate,
// B Intrastate hazmat, C Intrastate non-hazmat). Safety rating: S Satisfactory,
// C Conditional, U Unsatisfactory.
const RATING_LABEL = { S: 'Satisfactory', C: 'Conditional', U: 'Unsatisfactory' };
const OPERATION_LABEL = { A: 'Interstate', B: 'Intrastate (hazmat)', C: 'Intrastate (non-hazmat)' };
function fmtPct(n) { return n == null ? null : Number(n).toFixed(2) + '%'; }
function oosText(rate, avg, insp) {
  if (rate == null) return null;
  let t = fmtPct(rate);
  if (avg != null) t += ` (national avg ${fmtPct(avg)})`;
  if (insp != null) t += ` · ${insp} inspections`;
  return t;
}
function fmtChecked(iso) {
  try { return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  catch { return iso; }
}

const SHARED_IDS = new Set(['shared-phone', 'shared-address', 'shared-email', 'shared-officer', 'same-name', 'shared-building']);
// A single shared-contact signal should not, on its own, drive "Needs review" for a large,
// active carrier: shared phones and addresses are common for related companies.
// Display only — the API level in d.level is unchanged.
function displayLevel(d) {
  const base = { level: d.level, title: LEVELS[d.level][0], blurb: LEVELS[d.level][1] };
  if (d.level !== 'high' || d.carrier.status !== 'A') return base;
  const highs = d.signals.filter((s) => s.severity === 'high');
  const large = (d.carrier.powerUnits || 0) >= 100 || (d.carrier.drivers || 0) >= 100;
  const allShared = d.signals.length > 0 && d.signals.every((s) => SHARED_IDS.has(s.id));
  if (highs.length === 1 && SHARED_IDS.has(highs[0].id) && allShared && large) {
    return { level: 'clear', title: 'Proceed — 1 note', blurb: 'The only flag is a shared contact detail, common for related companies — shown in amber rather than red. Review the shared-contact signals below before approving.' };
  }
  return base;
}

function carrierLine(e) {
  const bits = [e.name, e.dot ? h('span', { class: 'num' }, 'DOT ' + e.dot) : null, e.mc ? h('span', { class: 'num' }, e.mc) : null, e.location, STATUS_WORD[e.status] || e.status].filter(Boolean);
  return bits.flatMap((b, i) => (i ? [' \u00b7 ', b] : [b]));
}

function evidence(list) {
  const MAX = 8;
  const item = (e) => h('li', {}, h('button', { class: 'link', type: 'button', onclick: () => run(String(e.dot), 'dot') }, carrierLine(e)));
  if (list.length <= MAX) return h('ul', { class: 'ev' }, list.map(item));
  const rest = h('div', { class: 'ev-more', hidden: true }, h('ul', { class: 'ev' }, list.slice(MAX).map(item)));
  const btn = h('button', { class: 'link', type: 'button', onclick: () => {
    const open = rest.hidden;
    rest.hidden = !open;
    btn.textContent = open ? 'Show fewer carriers' : `Show all ${list.length} carriers`;
  } }, `Show all ${list.length} carriers`);
  return h('div', {}, h('ul', { class: 'ev' }, list.slice(0, MAX).map(item)), rest, h('p', { class: 'fine' }, btn));
}

function signal(s, softHigh) {
  // softHigh: the verdict was re-weighted to Proceed, so a high
  // shared-contact signal is displayed one step down, as Medium.
  const sev = softHigh && s.severity === 'high' && SHARED_IDS.has(s.id) ? 'medium' : s.severity;
  const sevWord = sev.charAt(0).toUpperCase() + sev.slice(1);
  return h('div', { class: 'sig' },
    h('h3', {}, h('span', { class: 'sev ' + sev }, sevWord), s.title),
    s.detail ? h('p', {}, s.detail) : null,
    s.evidence ? evidence(s.evidence) : null);
}

// Collapsible result section: the title and a one-line meta stay visible, the detail folds away.
function section(title, meta, open, ...kids) {
  const d = h('details', { class: 'sec' }, h('summary', {}, h('span', { class: 'sic' }, ic(SEC_ICON[title] || 'layers')), h('h3', {}, title), meta ? h('span', { class: 'meta' }, meta) : null), h('div', { class: 'body' }, kids));
  if (open) d.open = true;
  return d;
}

function row(label, value) {
  return value == null || value === '' ? null : [h('dt', {}, label), h('dd', {}, value)];
}

function money(n) { return n == null ? '' : '$' + Number(n).toLocaleString('en-US'); }

function renderHistory(hist) {
  if (!hist) return null;
  const a = hist.authority || {}, ins = hist.insurance || {};
  const partial = hist.errors && hist.errors.length;
  const cur = ins.current || [];
  const ul = (items) => items.length ? h('ul', { class: 'ev' }, items.map((t) => h('li', {}, t))) : null;
  const authEvents = (a.recent || []).slice(0, 8).map((e) => `${e.date} · ${e.kind}${e.docket ? ' · ' + e.docket : ''}`);
  const insEvents = (ins.events || []).slice(0, 8).map((e) => `${e.date} · ${e.kind} · ${e.type}${e.insurer ? ' · ' + e.insurer : ''}`);
  const dockets = (a.dockets || []).map((x) => [x.docket, x.type, x.status, x.changed ? 'since ' + x.changed : '', x.reason].filter(Boolean).join(' · '));
  const gaps = ['bipd', 'bond'].flatMap((k) => ((ins[k] && ins[k].gaps) || []).map((g) => `${k === 'bipd' ? 'Liability' : 'Bond'} filing gap ${g.from} to ${g.to} (${g.days} days)`));
  return section('Authority and insurance history', a.firstGranted ? 'since ' + a.firstGranted : '', true,
    h('dl', {},
      row('First authority granted', a.firstGranted),
      row('Last revocation', a.lastRevoked),
      row('Last reinstatement', a.lastReinstated),
      row('Revocation notices (24 mo)', a.notices24 || null)),
    dockets.length ? [h('h4', {}, 'Dockets (new registration system)'), ul(dockets)] : null,
    authEvents.length ? [h('h4', {}, 'Recent authority events'), ul(authEvents)] : null,
    cur.length ? [h('h4', {}, 'Insurance filings on record'),
      ul(cur.map((p) => [p.type, p.insurer, money(p.coverage), p.effective ? 'effective ' + p.effective : '', p.cancelsOn ? 'cancels ' + p.cancelsOn : ''].filter(Boolean).join(' · ')))] : null,
    gaps.length ? [h('h4', {}, 'Gaps between filings'), ul(gaps)] : null,
    insEvents.length ? [h('h4', {}, 'Recent insurance events'), ul(insEvents)] : null,
    h('p', { class: 'fine' },
      'Built from FMCSA licensing and insurance datasets. Dates are filing dates, not proof of actual coverage, and the current-policy data can be incomplete; the live FMCSA check above is authoritative. ',
      'Older insurance history covers cancellations from 2024 onward. ',
      partial ? `Some history sources failed to load (${hist.errors.join(', ')}).` : ''));
}

const SOS = {
  CA: 'https://bizfileonline.sos.ca.gov/search/business',
  FL: 'https://search.sunbiz.org/Inquiry/CorporationSearch/ByName',
  NY: 'https://apps.dos.ny.gov/publicInquiry/',
  DE: 'https://icis.corp.delaware.gov/ecorp/entitysearch/namesearch.aspx',
  TX: 'https://www.sos.state.tx.us/corp/sosda/index.shtml',
};

function renderOwnership(c) {
  const name = c.legalName;
  const st = c.state;
  const q = encodeURIComponent(name);
  const links = [];
  if (st && SOS[st]) links.push([`${st} Secretary of State business search`, SOS[st]]);
  else if (st) links.push([`${st} Secretary of State business search`, 'https://duckduckgo.com/?q=' + encodeURIComponent(`${st} secretary of state business entity search`)]);
  links.push(['OpenCorporates' + (st ? ` (${st})` : ''), `https://opencorporates.com/companies?q=${q}` + (st ? `&jurisdiction_code=us_${st.toLowerCase()}` : '')]);
  // FMCSA lists no owners, so this is a one-line pointer, not a whole section.
  const joined = [];
  links.forEach(([t, u], i) => {
    if (i) joined.push(' or ');
    joined.push(h('a', { href: u, target: '_blank', rel: 'noopener noreferrer' }, t));
  });
  return h('p', { class: 'fine own-line' }, 'No owner listed in FMCSA — check ', ...joined, '. The company may be registered in a different state than its FMCSA address; a name match is a lead, not proof.');
}

function ratingChip(r) {
  const bad = /^unsat/i.test(r), na = /^not appl/i.test(r) || !r;
  return h('span', { class: 'chip ' + (bad ? 'I' : '') , style: na ? 'opacity:.6' : '' }, r || '-');
}

function renderChp(chp, page) {
  const i = chp.inspections;
  const link = h('a', { href: page, target: '_blank', rel: 'noopener noreferrer' }, ['CHP Carrier Inspection Results ', ic('ext')]);
  const ids = [
    h('b', {}, 'CA ' + chp.ca), chp.status ? ' \xB7 ' + chp.status : '',
    chp.calT ? ' \xB7 Cal-T ' + chp.calT : '', chp.psc ? ' \xB7 PSC ' + chp.psc : '',
  ];
  const body = !i
    ? h('p', { class: 'fine' }, 'Inspection results did not load. Try again, or open the ', link, '.')
    : [
      h('p', { class: 'fine', style: 'margin:6px 0 2px' },
        i.terminalCount ? `${i.terminalCount} California terminal${i.terminalCount === 1 ? '' : 's'} \xB7 ${i.inspectionCount} inspection${i.inspectionCount === 1 ? '' : 's'}` +
          (i.lastInspection ? `, latest ${i.lastInspection}` : '') + (i.terminalUnsatisfactory ? ` \xB7 ${i.terminalUnsatisfactory} with an unsatisfactory terminal rating` : '')
          : 'No terminal inspections on file.'),
      i.csat.length ? h('p', { class: 'fine', style: 'margin:2px 0' }, 'Drug and alcohol testing (CSAT) audits: ',
        i.csat.slice(0, 3).map((r, k) => [k ? ', ' : '', r.date + ' ', ratingChip(r.rating)])) : null,
      i.terminals.map((t) => h('details', { style: 'margin-top:6px' },
        h('summary', {}, `Terminal ${t.id || ''} \xB7 ${t.location || ''}${t.status ? ' \xB7 ' + t.status : ''} (${t.inspectionCount})`),
        h('ul', { class: 'ev' }, t.inspections.map((r) => h('li', {}, r.date + ' \xB7 ' + (r.category || 'Inspection') + ' \xB7 terminal ', ratingChip(r.terminal),
          ' maintenance ', ratingChip(r.maintenance), ' equipment ', ratingChip(r.equipment), ' driver ', ratingChip(r.driver)))))),
      h('p', { class: 'fine' }, 'Source: ', link, '. Ratings come from CHP terminal inspections and are a lead to review, not a finding.'),
    ];
  return [h('p', { style: 'margin:4px 0 0' }, ids), body];
}

function renderCa(ca) {
  if (!ca) return null;
  const link = h('a', { href: ca.page, target: '_blank', rel: 'noopener noreferrer' }, ['DMV Active Motor Carriers list ', ic('ext')]);
  const permit = (p) => h('li', {}, [
    h('b', {}, 'CA ' + p.ca), ' \xB7 ', p.name, p.dba ? ' \xB7 DBA ' + p.dba : '', p.phone ? ' \xB7 ' + p.phone : '',
    p.phoneMatch === true ? ' (phone matches FMCSA)' : p.phoneMatch === false ? ' (phone differs from FMCSA)' : '',
    p.liabilityInsurer ? h('div', { class: 'fine', style: 'margin:2px 0 0' }, 'Liability: ' + p.liabilityInsurer + (p.workersCompInsurer ? ' \xB7 Workers comp: ' + p.workersCompInsurer : '')) : null,
  ]);
  return section('California Motor Carrier Permit', ca.chp ? 'CA ' + ca.chp.ca : ca.found ? 'permit found' : 'not found', false,
    ca.chp ? renderChp(ca.chp, ca.chpPage) : null,
    ca.available === false
      ? h('p', { class: 'fine', style: 'margin-top:4px' }, 'The DMV permit list did not respond, so this was not checked. Try again, or search the ', link, '.')
      : ca.found
        ? [h('ul', { class: 'ev' }, ca.permits.map(permit)),
           h('p', { class: 'fine' }, ca.chp ? 'Permit details from the DMV list of active permits, matched on the CA number.' : 'Matched on the exact legal name in the DMV list of active permits. A same-name match is not proof it is the same company; compare the phone and address.')]
        : ca.chp ? h('p', { class: 'fine', style: 'margin-top:4px' }, 'Not found in the DMV active permit list, so the permit may be inactive or expired. Check the ', link, '.')
        : h('p', { class: 'fine', style: 'margin-top:4px' }, (ca.chpDown ? 'The CHP inspection site did not respond. ' : 'Not found in the CHP inspection records. ') + 'No active permit found under this exact legal name. That does not mean there is none: the DMV may list the company under a slightly different name, and out-of-state or non-property carriers may not need one. Search the ', link, ' to check.'));
}

// ---- DotLookup risk check ----------------------------------------------------
const GRADE_CLASS = { A: 'ok', B: 'ok', C: 'med', D: 'high', F: 'high' };
function svgEl(tag, attrs) {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
function sparkline(trend) {
  if (trend.length < 2) return null;
  const W = 280, H = 64, P = 8;
  const sc = trend.map((t) => t.score);
  const lo = Math.min(...sc), span = Math.max(Math.max(...sc) - lo, 10);
  const pts = trend.map((t, i) => [P + (i * (W - 2 * P)) / (trend.length - 1), H - P - ((t.score - lo) / span) * (H - 2 * P)]);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'spark', role: 'img', 'aria-label': `Risk score over time: ${sc.join(', ')}` });
  svg.append(svgEl('polyline', { points: pts.map((p) => p.join(',')).join(' '), fill: 'none', stroke: 'currentColor', 'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  pts.forEach((p, i) => svg.append(svgEl('circle', { cx: p[0], cy: p[1], r: i === pts.length - 1 ? 4.5 : 3, fill: i === pts.length - 1 ? 'currentColor' : 'var(--bg)', stroke: 'currentColor', 'stroke-width': 2 })));
  return svg;
}
function pctLine(x, label) {
  if (!x) return null;
  return row(label, `${x.rate}%` + (x.national != null ? ` (national ${x.national}%)` : '') + ` \u00b7 ${x.oos} of ${x.total} inspections`);
}
function renderDl(dl) {
  if (!dl || !dl.available) return null;
  const r = dl.risk;
  const first = dl.trend[0], last = dl.trend[dl.trend.length - 1];
  const delta = dl.trend.length > 1 ? last.score - first.score : null;
  const dlNote = r ? [
    h('div', { class: 'dl-top' },
      h('div', { class: 'dl-grade ' + (GRADE_CLASS[r.grade] || 'low') }, r.grade || '?'),
      h('div', {}, h('b', {}, `Score ${r.score} of 100${r.tier ? ' \u00b7 ' + r.tier : ''}`),
        h('div', { class: 'fine', style: 'margin:2px 0 0' }, `${r.confidence ? 'Confidence: ' + r.confidence + '. ' : ''}DotLookup's own model, not an FMCSA rating.`))),
    r.components.length ? h('div', { class: 'dl-comps' }, r.components.map((c) => h('div', { class: 'dl-comp' },
      h('span', {}, c.name), h('div', { class: 'dl-bar' }, h('i', { style: `width:${Math.max(0, Math.min(100, c.score))}%` })), h('span', { class: 'dl-num' }, String(c.score)), h('span', { class: 'fine dl-w' }, `weight ${c.weight}%`)))) : null,
    dl.trend.length > 1 ? h('div', { class: 'dl-trend' }, sparkline(dl.trend),
      h('div', { class: 'fine', style: 'margin:0' }, `${first.date} to ${last.date}: ${first.score} \u2192 ${last.score}`,
        delta ? h('b', { class: delta < 0 ? 'dn' : 'up' }, ` (${delta > 0 ? '+' : '\u2212'}${Math.abs(delta)})`) : null)) : null,
    r.flags.length ? h('ul', { class: 'dl-flags' }, r.flags.map((f) => h('li', { class: f.severity }, ic(f.severity === 'critical' || f.severity === 'high' ? 'alert' : 'info'), f.message))) : null,
  ] : h('p', { class: 'fine', style: 'margin-top:0' }, 'DotLookup has no risk score for this carrier yet.');
  const i = dl.inspections, cr = dl.crashes;
  const hasSafety = i.driver || i.vehicle || i.hazmat || cr;
  return section('DotLookup risk check', r ? `${r.grade} \u00b7 ${r.score}/100` : '', true,
    dlNote,
    hasSafety ? [h('h4', {}, 'Roadside inspections (out-of-service rate)'), h('dl', {},
      pctLine(i.vehicle, 'Vehicle'), pctLine(i.driver, 'Driver'), pctLine(i.hazmat, 'Hazmat'),
      cr ? row('Crashes', `${cr.total} (${cr.fatal} fatal, ${cr.injury} injury, ${cr.towaway} tow-away)`) : null)] : null,
    dl.basics.length ? [h('h4', {}, 'Inspections with violations, by category'), h('ul', { class: 'ev' },
      dl.basics.map((b) => h('li', {}, `${b.name}: ${b.withViolations}`, b.measure != null ? h('span', { class: 'fine', style: 'margin:0' }, ` \u00b7 measure ${b.measure}`) : null)))] : null,
    dl.related.length ? [h('h4', {}, 'Related carriers found by DotLookup'), evidence(dl.related.map((x) => ({
      dot: x.dot, name: x.name + (x.match.length ? ` (same ${x.match.join(' and ')})` : ''), location: x.location, status: x.status ? x.status.charAt(0) + x.status.slice(1).toLowerCase() : '' })))] : null,
    h('p', { class: 'fine' }, 'Data from ', h('a', { href: 'https://dotlookup.dev', target: '_blank', rel: 'noopener noreferrer' }, 'DotLookup'),
      dl.updated ? `, scored ${dl.updated}` : '', '. Scores and flags are leads to review, not findings.'));
}

// Federal checks load after the main result so a slow SAM call never delays it.
function fedLeg(leg, clearText, hitText, items, listDate) {
  if (!leg.checked) return h('li', { class: 'med' }, ic('info'), 'Could not be checked right now.');
  const hit = leg.excluded || leg.potential;
  return [
    h('li', { class: hit ? 'high' : 'ok' }, ic(hit ? 'alert' : 'info'), hit ? hitText : clearText),
    hit && items.length ? h('li', { class: 'fed-detail' }, h('ul', { class: 'ev' }, items)) : null,
  ];
}
function fedBody(f) {
  const ex = f.exclusions, of = f.ofac;
  const exItems = (ex.matches || []).map((m) => h('li', {}, [m.name, m.classification && ` \u00b7 ${m.classification}`, m.agency && ` \u00b7 ${m.agency}`, m.type && ` \u00b7 ${m.type}`,
    m.since && ` \u00b7 since ${m.since}`, m.until && ` until ${m.until}`].filter(Boolean).join(''),
    m.url ? [' ', h('a', { href: m.url, target: '_blank', rel: 'noopener noreferrer' }, 'SAM record')] : null));
  const ofItems = (of.matches || []).map((m) => h('li', {}, [m.name, ` \u00b7 ${m.quality} match`, m.via && ` via ${m.via}`, m.list && ` \u00b7 ${m.list}`, m.programs && m.programs.length && ` \u00b7 ${m.programs.join(', ')}`].filter(Boolean).join('')));
  return [
    h('h4', {}, 'SAM.gov exclusions'),
    h('ul', { class: 'dl-flags' }, fedLeg(ex, 'No active exclusion found under this name.', `Possible active exclusion (${ex.count} record${ex.count === 1 ? '' : 's'}). Verify the company and UEI.`, exItems)),
    h('h4', {}, 'OFAC sanctions lists'),
    h('ul', { class: 'dl-flags' }, fedLeg(of, `No strong name match on the SDN or Consolidated lists${of.weak ? ` (${of.weak} weak partial-name matches ignored)` : ''}.`, 'Possible sanctions-list name match. Verify against OFAC\u2019s Sanctions List Search.', ofItems)),
    h('p', { class: 'fine' }, 'Name screens only: a match can be a different company, and no match is not a clearance. ',
      'Sources: ', h('a', { href: 'https://sam.gov', target: '_blank', rel: 'noopener noreferrer' }, 'SAM.gov'), ' exclusions and ',
      h('a', { href: 'https://sanctionssearch.ofac.treas.gov', target: '_blank', rel: 'noopener noreferrer' }, 'OFAC'),
      of.listDate ? `, lists published ${of.listDate}` : '', '.'),
  ];
}
function renderFederal(c) {
  const body = h('div', {}, h('p', { class: 'fine', style: 'margin-top:0' }, 'Checking SAM.gov exclusions and OFAC sanctions lists\u2026'));
  const sec = section('Federal checks', 'checking', true, body);
  sec.hidden = true;
  healthP.then((j) => (j && j.federal ? fetch('/api/federal?name=' + encodeURIComponent(c.legalName)).then((r) => (r.ok ? r.json() : null)) : null))
    .then((f) => {
      if (!f || !f.available || !sec.isConnected) return;
      body.replaceChildren(...[fedBody(f)].flat(2).filter(Boolean));
      const hit = (f.exclusions.checked && f.exclusions.excluded) || (f.ofac.checked && f.ofac.potential);
      sec.querySelector('.meta').textContent = hit ? 'possible match' : (f.exclusions.checked && f.ofac.checked ? 'no matches' : 'partly checked');
      sec.hidden = false;
    }).catch(() => {});
  return sec;
}

function renderCarrier(d) {
  const c = d.carrier;
  const disp = displayLevel(d);
  const title = disp.title, blurb = disp.blurb;
  const mcs = c.dockets.map((x) => x.prefix + x.number + (x.status && x.status !== 'A' ? ` (${x.statusLabel})` : ''));
  const live = d.live;
  fillStrip(c, disp.level, title);
  return [
    h('div', { class: 'verdict', id: 'verdict' },
    h('div', { class: 'head' },
      h('h2', {}, c.legalName),
      c.dbaName ? h('div', { class: 'dba' }, 'DBA ' + c.dbaName) : null,
      h('div', { class: 'ids' },
        h('span', { class: 'chip ' + c.status }, c.statusLabel),
        h('span', { class: 'chip num' }, 'DOT ' + c.dot),
        c.dockets.map((x) => h('span', { class: 'chip num ' + (x.status || '') }, x.prefix + x.number)))),
    h('div', { class: 'level ' + disp.level }, h('span', { class: 'lic' }, ic(LEVEL_ICON[disp.level])), h('b', {}, title), h('span', { class: 't' }, blurb))),
    h('div', { class: 'tools-row' }, h('button', { class: 'link', type: 'button', onclick: toggleAll }, ic('layers'), 'Expand or collapse all')),
    section('Signals', d.signals.length ? d.signals.length + (d.signals.length === 1 ? ' signal' : ' signals') : 'none', true,
      d.signals.length ? d.signals.map((s) => signal(s, disp.level === 'clear')) : h('p', { class: 'fine' }, 'No signals to report.')),
    renderDl(d.dotlookup),
    renderFederal(c),
    renderHistory(d.history),
    renderOwnership(c),
    renderCa(d.ca),
    section('Census record', c.powerUnits != null ? c.powerUnits + ' power units' : '', true,
      h('dl', {},
        row('Address', c.address),
        row('Phone', c.phone),
        row('Authority', mcs.join(', ')),
        row('Power units', c.powerUnits),
        row('Drivers', c.drivers),
        row('Last MCS-150 update', c.mcs150Date),
        row('Safety rating', c.safetyRating ? `${c.safetyRating} — ${RATING_LABEL[c.safetyRating] || 'Not rated'}${c.safetyRatingDate ? ` (${c.safetyRatingDate})` : ''}` : null),
        row('Operation', c.operation ? `${c.operation} — ${OPERATION_LABEL[c.operation] || c.operation}` : null),
        live ? row('Crashes (live FMCSA)', live.crashTotal) : null,
        live ? row('Vehicle OOS rate', oosText(live.vehicleOosRate, live.vehicleOosAvg, live.vehicleInsp)) : null,
        live ? row('Driver OOS rate', oosText(live.driverOosRate, live.driverOosAvg, live.driverInsp)) : null),
      h('p', { class: 'fine' }, 'Safety rating: S Satisfactory · C Conditional · U Unsatisfactory. Operation: A Interstate · B Intrastate (hazmat) · C Intrastate (non-hazmat).')),
    h('p', { class: 'fine' },
      'Source: FMCSA Company Census File, refreshed daily from a database about 24 hours old. ',
      d.meta && d.meta.generatedAt ? `Checked ${fmtChecked(d.meta.generatedAt)}. ` : '',
      d.meta.liveFmcsa === 'ok' ? 'Live FMCSA authority check included. ' : 'Live FMCSA authority check not included. ',
      d.meta.degraded ? 'FMCSA census data was unavailable, so this record comes from DotLookup and has no address, phone or officer cross-checks. ' : '',
      d.meta.crossRefErrors.length && !d.meta.degraded ? `Some cross-checks failed (${d.meta.crossRefErrors.join(', ')}); results may be incomplete. ` : '',
      'Registration data is self-reported and can lag reality. Dotty is not affiliated with FMCSA.'),
  ];
}

function renderList(d) {
  if (!d.matches.length && !d.dmv) return h('div', { class: 'list' }, `No carriers matched "${d.query}".`);
  const dmv = d.dmv && h('p', { style: 'margin:0 0 8px' }, h('b', {}, 'CA ' + d.dmv.ca), ' \xB7 ', d.dmv.name, d.dmv.dba ? ' \xB7 DBA ' + d.dmv.dba : '', d.dmv.phone ? ' \xB7 ' + d.dmv.phone : '');
  return h('div', { class: 'list' },
    dmv,
    h('p', { class: 'fine', style: d.dmv ? 'margin-top:0' : '' }, d.reverse === 'ca'
      ? (d.matches.length ? 'California permit found. These FMCSA records share its name or phone, pick one:' : 'California permit found, but no FMCSA record shares its name or phone.')
      : d.reverse
      ? `${d.total > 50 ? '50+' : d.total} carrier${d.total === 1 ? '' : 's'} on file with this ${d.reverse}${d.inactive ? ` (${d.inactive} inactive)` : ''}. Pick one:`
      : `${d.matches.length}${d.matches.length === 25 ? '+' : ''} matches. Pick one:`),
    h('ul', { class: 'matches' }, d.matches.map((m) =>
      h('li', {}, h('button', { class: 'link', type: 'button', onclick: () => run(String(m.dot), 'dot') }, carrierLine(m))))));
}

function errCard(msg, retry, q, type) {
  return h('div', { class: 'err' }, msg, retry ? [' ', h('button', { class: 'link', type: 'button', onclick: () => run(q, type) }, 'Retry'), ' \u00b7 ', h('button', { class: 'link', type: 'button', onclick: () => run('80806', 'dot') }, 'Try DOT 80806')] : null);
}

// Stepped loading state: the lookup takes seconds (census + live FMCSA + cross-checks),
// so show what is happening instead of a bare "Searching…".
let searchTimer = null;
function stopSearching() { if (searchTimer) { clearInterval(searchTimer); searchTimer = null; } }
function searchingEl() {
  const steps = ['Checking the FMCSA census', 'Running the live FMCSA authority check', 'Cross-checking shared phones, addresses and owners'];
  const lis = steps.map((s, i) => h('li', { class: i === 0 ? 'active' : '' }, s));
  const el = h('div', { class: 'searching' },
    h('div', { class: 'skel-bar' }),
    h('ol', { class: 'steps' }, lis),
    h('div', { class: 'skel-line' }), h('div', { class: 'skel-line short' }));
  let i = 0;
  searchTimer = setInterval(() => {
    i += 1;
    lis.forEach((li, k) => { li.className = k < i ? 'done' : k === i ? 'active' : ''; });
    if (i >= steps.length) stopSearching();
  }, 4000);
  return el;
}

async function run(q, type) {
  $('#q').value = q;
  $('#t').value = type || 'auto';
  const go = $('#go');
  go.disabled = true;
  const out = $('#out');
  stopSearching();
  out.replaceChildren(searchingEl());
  strip.replaceChildren();
  document.body.classList.remove('pinned');
  try {
    const res = await fetch('/api/lookup?q=' + encodeURIComponent(q) + '&type=' + encodeURIComponent(type || 'auto'));
    const d = await res.json();
    stopSearching();
    if (!res.ok) { out.replaceChildren(errCard(d.error || "The FMCSA lookup didn't return a result \u2014 the census check may be down. Try again, or try a DOT number directly.", true, q, type)); return; }
    out.replaceChildren(...[].concat(d.stale ? h('p', { class: 'fine', style: 'margin-top:0' }, 'Live data is temporarily unavailable. Showing the last saved result, which may be out of date.') : null, d.mode === 'list' ? renderList(d) : renderCarrier(d)).filter(Boolean));
    document.body.classList.add('has-out');
    armReveal();
    const u = new URL(location.href);
    u.searchParams.set('q', q);
    u.searchParams.set('type', type || 'auto');
    history.replaceState(null, '', u);
  } catch {
    stopSearching();
    out.replaceChildren(errCard("Couldn't reach Dotty \u2014 check your connection and retry.", true, q, type));
  } finally {
    go.disabled = false;
  }
}

$('#f').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#q').value.trim();
  if (q) run(q, $('#t').value);
});

const pageType = document.body.dataset.type || 'auto';
$('#t').value = pageType;

// Focus the search box on load only where there is a real keyboard: on touch
// devices autofocus pops the keyboard and zooms before the user asked.
if (matchMedia('(pointer: fine)').matches) $('#q').focus();

// On phones the long placeholder crowds the search box: shorten it there.
// Only the main search has the long placeholder; the DOT/MC pages are short already.
if ($('#q').placeholder.indexOf('DOT, MC, name') === 0) {
  const fullPh = $('#q').placeholder;
  const fitPlaceholder = () => { $('#q').placeholder = matchMedia('(max-width: 640px)').matches ? 'DOT, MC, or name' : fullPh; };
  fitPlaceholder();
  matchMedia('(max-width: 640px)').addEventListener('change', fitPlaceholder);
}

// The brand starts a clean session: clear the box, results and URL state.
function reset() {
  $('#q').value = '';
  $('#t').value = pageType;
  $('#out').replaceChildren();
  strip.replaceChildren();
  document.body.classList.remove('pinned', 'has-out');
  const u = new URL(location.href);
  u.search = '';
  history.replaceState(null, '', u);
  window.scrollTo(0, 0);
  $('#q').focus();
}
$('#brand').addEventListener('click', reset);

// Once the verdict scrolls out of view it condenses into the strip under the header.
let tick = false;
function updatePin() {
  tick = false;
  const v = document.getElementById('verdict');
  if (!v) { document.body.classList.remove('pinned'); return; }
  const bottom = v.getBoundingClientRect().bottom;
  const on = document.body.classList.contains('pinned');
  if (!on && bottom < 70) document.body.classList.add('pinned');
  else if (on && bottom > 110) document.body.classList.remove('pinned');
}
addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(updatePin); } }, { passive: true });
strip.addEventListener('click', () => { window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });

function fillStrip(c, level, title) {
  strip.replaceChildren(h('span', { class: 'lv ' + level, title }), h('b', {}, c.legalName),
    h('span', { class: 'chip ' + c.status }, c.statusLabel), h('span', { class: 'chip num' }, 'DOT ' + c.dot), h('span', { class: 'up' }, 'Back to top', ic('up')));
}
function toggleAll() {
  const all = [...document.querySelectorAll('#out details.sec')];
  const open = all.some((d) => !d.open);
  all.forEach((d) => { d.open = open; });
}
const init = new URL(location.href).searchParams;
if (init.get('q')) run(init.get('q'), init.get('type') || pageType);

// Bulk check link appears only when the Worker has a DotLookup key.
healthP.then((j) => { const a = document.getElementById('bulk-link'); if (j && j.bulk && a) a.hidden = false; });
