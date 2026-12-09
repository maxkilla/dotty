import test from 'node:test';
import assert from 'node:assert/strict';
import { federalName, normalizeFederal } from '../src/lib.js';
import worker from '../src/index.js';

test('federalName trims and bounds the name', () => {
  assert.equal(federalName('  ACME   TRUCKING  LLC '), 'ACME TRUCKING LLC');
  assert.equal(federalName('abc'), '');
  assert.equal(federalName('x'.repeat(121)), '');
  assert.equal(federalName(null), '');
});

test('normalizeFederal: clear, hit, and failed legs', () => {
  const clear = normalizeFederal({ excluded: false, matchCount: 0, records: [] }, { result: 'no_name_match', matchCount: 0, matches: [], snapshot: { publishedDate: '2026-12-01' } });
  assert.equal(clear.available, true);
  assert.equal(clear.exclusions.excluded, false);
  assert.equal(clear.ofac.potential, false);
  assert.equal(clear.ofac.listDate, '2026-12-01');

  const hit = normalizeFederal(
    { excluded: true, matchCount: 2, records: [{ name: 'ACME', isActive: true, excludingAgency: 'DOD' }, { name: 'OLD', isActive: false }] },
    { result: 'potential_matches', matchCount: 3, matches: [{ name: 'A', matchQuality: 'strong', programs: ['CUBA'] }, { name: 'B', matchQuality: 'weak' }] });
  assert.equal(hit.exclusions.matches.length, 1);
  assert.equal(hit.ofac.matches.length, 1);
  assert.equal(hit.ofac.potential, true);
  const weakOnly = normalizeFederal(null, { result: 'potential_matches', matchCount: 41, matches: [] });
  assert.equal(weakOnly.ofac.potential, false);
  assert.equal(weakOnly.ofac.weak, 41);

  const half = normalizeFederal(null, { result: 'no_name_match' });
  assert.equal(half.exclusions.checked, false);
  assert.equal(half.available, true);
  assert.equal(normalizeFederal(null, null).available, false);
});

const mkEnv = (fn) => ({ SAM_MCP_TOKEN: 't', SAM: { fetch: fn } });
const req = (q) => new Request('https://x.test/api/federal' + q);

test('/api/federal: 501 when not configured, 400 on bad name', async () => {
  assert.equal((await worker.fetch(req('?name=ACME+TRUCKING'), {}, { waitUntil() {} })).status, 501);
  assert.equal((await worker.fetch(req('?name=ab'), mkEnv(async () => new Response('{}')), { waitUntil() {} })).status, 400);
});

test('/api/federal calls both tools with the bearer token and never reports a failed leg as clear', async () => {
  const seen = [];
  const env = mkEnv(async (url, init) => {
    const b = JSON.parse(init.body);
    seen.push([b.name, init.headers.authorization]);
    if (b.name === 'ofac_screen_entity') return new Response('boom', { status: 500 });
    return new Response(JSON.stringify({ data: { excluded: false, matchCount: 0, records: [] } }));
  });
  const res = await worker.fetch(req('?name=ACME+TRUCKING+LLC'), env, { waitUntil() {} });
  const j = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(seen.map((s) => s[0]).sort(), ['ofac_screen_entity', 'sam_check_exclusions']);
  assert.ok(seen.every((s) => s[1] === 'Bearer t'));
  assert.equal(j.exclusions.checked, true);
  assert.equal(j.ofac.checked, false);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('/api/federal: 502 when both legs fail', async () => {
  const res = await worker.fetch(req('?name=ACME+TRUCKING'), mkEnv(async () => new Response('x', { status: 500 })), { waitUntil() {} });
  assert.equal(res.status, 502);
});

test('/api/health reports federal only with binding and token', async () => {
  const h = async (env) => (await (await worker.fetch(new Request('https://x.test/api/health'), env, {})).json()).federal;
  assert.equal(await h({}), false);
  assert.equal(await h(mkEnv(async () => new Response('{}'))), true);
});

import { soda } from '../src/index.js';
test('soda falls back to anonymous when Socrata rejects the app token', async () => {
  const real = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(Boolean(init.headers['X-App-Token']));
    return init.headers['X-App-Token'] ? new Response('{"message":"Invalid app_token specified"}', { status: 403 }) : new Response('[{"dot_number":"1"}]');
  };
  try {
    assert.deepEqual(await soda({ SOCRATA_APP_TOKEN: ' bad ' }, { $limit: '1' }), [{ dot_number: '1' }]);
    assert.deepEqual(calls, [true, false]);
    await soda({ SOCRATA_APP_TOKEN: 'bad' }, { $limit: '1' }); // remembered: no token sent again
    assert.equal(calls[calls.length - 1], false);
  } finally { globalThis.fetch = real; }
});

test('soda falls back when the token makes fetch throw (illegal header value)', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (init.headers['X-App-Token']) throw new TypeError('Invalid header value'); return new Response('[{"dot_number":"2"}]'); };
  try {
    // module flag may already be set by the earlier test, so only assert the call succeeds
    assert.deepEqual(await soda({ SOCRATA_APP_TOKEN: 'bad"token' }, { $limit: '1' }), [{ dot_number: '2' }]);
  } finally { globalThis.fetch = real; }
});

import { readFileSync } from 'node:fs';
test('lookup falls back to DotLookup when the FMCSA census is unavailable', async () => {
  const fx = readFileSync(new URL('./fixtures/dl-carrier.json', import.meta.url), 'utf8');
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('api.dotlookup.dev/v1/carriers/365109') && !u.includes('risk-history')) return new Response(fx);
    return new Response('nope', { status: u.includes('data.transportation.gov') ? 429 : 500 });
  };
  try {
    const res = await worker.fetch(new Request('https://x.test/api/lookup?q=365109&type=dot'), {}, { waitUntil() {} });
    const j = await res.json();
    assert.equal(res.status, 200);
    assert.equal(j.meta.degraded, true);
    assert.equal(j.carrier.dot, 365109);
    assert.equal(j.carrier.legalName, 'A & S METAL RECYCLING, INC.');
  } finally { globalThis.fetch = real; }
});
