// PitchLog — Big-Chance Qualifiers + session-schema machinery tests
// (W2-a, NC-5, schema v6). Node, pure-function style, mirroring the
// conventions of tag-core-tests.js / duel-metrics-tests.js: ok()/eq()
// counters, explicit process.exit, hand-computed oracles ONLY.
//
// Modules under test:
//   src/session-schema.js — window.SessionSchema / module.exports (NEW,
//     W2-a machinery): the session migration ladder MOVED VERBATIM from
//     src/main.js (v0→v1 … v4→v5, byte-identical logic) plus the new
//     additive v5→v6 step (Chance gains the `Size: {Big, Regular}`
//     qualifier group — tags only, events NEVER touched, idempotent,
//     purity-preserving), and countBigChances lives on the analytics
//     engine (window.AnalyticsEngine.countBigChances).
//
// Pinned here (W2A series):
//   - module surface contract (SPEC + SESSION_SCHEMA_VERSION = 6);
//   - upgradeTagsV6 laws: additive-only, Chance-only, existing groups
//     untouched, custom-Chance-with-Size untouched, unknown fields
//     preserved, no input mutation, idempotence, exact group shape;
//   - the full ladder on real fixtures: v0 → v6 (spot-checked fields
//     from every historical step), v5 → v6, already-v6 no-op,
//     newer-version throw, non-object throw, determinism double-run,
//     events.qualifiers never rewritten;
//   - AnalyticsEngine.countBigChances: total vs perPlayer attribution
//     (raw ev.playerId), non-Chance labels never counted, determinism;
//   - the §5 wiring pins: index.html order, renderer taxonomy +
//     library-load upgrade (+ the W2F2.25 window.TagCore 14-reference
//     law stays intact), shim migrate+stamp, main.js delegation (ladder
//     body gone), analytics T1 + analytics-view row + player-season
//     reuse + season-csv column, MS-W1 / BOOT_ORDER pin deltas.

'use strict';

const path = require('path');
const fs = require('fs');
const SS = require(path.join(__dirname, '..', 'src', 'session-schema.js'));
const AE = require(path.join(__dirname, '..', 'src', 'analytics.js'));

let pass = 0;
let fail = 0;
const failures = [];

function ok(name, cond, note) {
  if (cond) { pass++; }
  else {
    fail++;
    failures.push(name + (note !== undefined && note !== '' ? ' — ' + note : ''));
  }
}

function eq(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) { pass++; }
  else { fail++; failures.push(name + ' — got ' + a + ', want ' + e); }
}

function section(name) { console.log('\n---- ' + name + ' ----'); }

function finish() {
  console.log('\n---- big-chance-qualifiers tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) { failures.forEach((f) => console.log('  FAIL: ' + f)); }
  process.exit(fail ? 1 : 0);
}

const SIZE_GROUP = { name: 'Size', options: ['Big', 'Regular'] };

// ---------------------------------------------------------------------------
section('S0 — module surface contract');
ok('W2A-S0.1 SessionSchema.SPEC is the task spec id', SS.SPEC === 'PitchLog-SESSION-SCHEMA-v1.0');
// DM-1a amendment (2026-12-29, PitchLog-EVENT-LINKAGE-v1.0 §2.1): the ladder
// moved v8 → v9; the literal left this suite — the constant is checked
// against the W2-a floor and the current-value pin lives in
// tests/event-link-check.js ELM-3.1.
ok('W2A-S0.2 SESSION_SCHEMA_VERSION rides the ladder constant (DM-1a amendment 2026-12-29: v9; integer at least at the W2-a floor v8)',
  typeof SS.SESSION_SCHEMA_VERSION === 'number' && SS.SESSION_SCHEMA_VERSION >= 8,
  'V=' + SS.SESSION_SCHEMA_VERSION);
ok('W2A-S0.3 migrateSessionData is a function', typeof SS.migrateSessionData === 'function');
ok('W2A-S0.4 upgradeTagsV6 is a function', typeof SS.upgradeTagsV6 === 'function');

// ---------------------------------------------------------------------------
section('S1 — upgradeTagsV6: additive taxonomy laws');
ok('W2A-S1.1 flat default-shaped Chance gains exactly the Size group',
  (() => {
    const out = SS.upgradeTagsV6([{ label: 'Chance', key: '' }]);
    return out.length === 1 && Array.isArray(out[0].qualifierGroups) &&
      out[0].qualifierGroups.length === 1 &&
      out[0].qualifierGroups[0].name === 'Size' &&
      JSON.stringify(out[0].qualifierGroups[0].options) === '["Big","Regular"]';
  })());
eq('W2A-S1.2 the appended group is exactly SIZE_GROUP shape',
  SS.upgradeTagsV6([{ label: 'Chance', key: '' }])[0].qualifierGroups, [SIZE_GROUP]);
ok('W2A-S1.3 idempotent: double run deep-equals single run',
  (() => {
    const once = SS.upgradeTagsV6([{ label: 'Chance', key: '' }]);
    const twice = SS.upgradeTagsV6(once);
    return JSON.stringify(once) === JSON.stringify(twice);
  })());
ok('W2A-S1.4 Chance with existing groups: Size appended AFTER them, existing untouched',
  (() => {
    const tag = { label: 'Chance', key: '',
      qualifierGroups: [{ name: 'Zone', options: ['Left', 'Right'] }] };
    const out = SS.upgradeTagsV6([tag]);
    return out[0].qualifierGroups.length === 2 &&
      out[0].qualifierGroups[0].name === 'Zone' &&
      out[0].qualifierGroups[1].name === 'Size' &&
      JSON.stringify(out[0].qualifierGroups[0].options) === '["Left","Right"]';
  })());
ok('W2A-S1.5 Chance that already has Size: untouched (no duplicate)',
  (() => {
    const tag = { label: 'Chance', key: '', qualifierGroups: [SIZE_GROUP] };
    return JSON.stringify(SS.upgradeTagsV6([tag])) === JSON.stringify([tag]);
  })());
ok('W2A-S1.6 non-Chance labels never modified (flat + grouped + custom names)',
  (() => {
    const tags = [
      { label: 'Goal', key: '1', qualifierGroups: [{ name: 'Body part', options: ['Left foot', 'Right foot', 'Head', 'Other'] }] },
      { label: 'Press', key: '9' },
      { label: 'My custom Chance thing', key: '' }
    ];
    return JSON.stringify(SS.upgradeTagsV6(tags)) === JSON.stringify(tags);
  })());
ok('W2A-S1.7 label matching is exact and case-sensitive ("chance" untouched)',
  (() => {
    const tags = [{ label: 'chance', key: '' }];
    return JSON.stringify(SS.upgradeTagsV6(tags)) === JSON.stringify(tags);
  })());
ok('W2A-S1.8 unknown tag fields preserved verbatim',
  (() => {
    const tag = { label: 'Chance', key: '', colour: '#2ecc71', shortcut: { key: 'c', ctrl: true },
      subtypes: ['Half chance'], futureField: { deep: [1, 2] } };
    const out = SS.upgradeTagsV6([tag]);
    return out[0].colour === '#2ecc71' &&
      JSON.stringify(out[0].shortcut) === '{"key":"c","ctrl":true}' &&
      JSON.stringify(out[0].futureField) === '{"deep":[1,2]}' &&
      out[0].subtypes[0] === 'Half chance';
  })());
ok('W2A-S1.9 no input mutation (purity law — tag-core style)',
  (() => {
    const tag = { label: 'Chance', key: '' };
    const before = JSON.stringify([tag]);
    SS.upgradeTagsV6([tag]);
    return JSON.stringify([tag]) === before && tag.qualifierGroups === undefined;
  })());
eq('W2A-S1.10 null/absent tags pass through',
  SS.upgradeTagsV6(null), null);
eq('W2A-S1.11 empty array stays empty', SS.upgradeTagsV6([]), []);
ok('W2A-S1.12 non-object entries survive untouched (filter upstream owns sanitation)',
  (() => {
    const tags = [null, 'junk', { label: 'Chance', key: '' }];
    const out = SS.upgradeTagsV6(tags);
    return out[0] === null && out[1] === 'junk' &&
      Array.isArray(out[2].qualifierGroups) && out[2].qualifierGroups.length === 1;
  })());

// ---------------------------------------------------------------------------
section('S2 — migrateSessionData: the moved ladder + the v5→v6 step');
ok('W2A-S2.1 v5 payload with flat Chance walks the ladder to current, tag upgraded (rides the constant since DM-1a 2026-12-29, PitchLog-EVENT-LINKAGE-v1.0 §2.1)',
  (() => {
    const v5 = { __schemaVersion: 5, tags: [{ label: 'Chance', key: '' }],
      events: [], squad: [], matchInfo: {}, matchClock: { period: '2H' } };
    const out = SS.migrateSessionData(v5);
    return out.__schemaVersion === SS.SESSION_SCHEMA_VERSION &&
      out.tags[0].qualifierGroups.length === 1 &&
      out.tags[0].qualifierGroups[0].name === 'Size';
  })());
ok('W2A-S2.2 v0 payload walks the whole ladder: version, event defaults, clock, taxonomy',
  (() => {
    const v0 = {
      tags: [{ label: 'Chance', key: '' }],
      events: [{ id: 1, time: 90, label: 'Pass', side: 'for', player: { id: 'p1', number: '10', name: 'Abe' } }],
      squad: [{ id: 'p1', number: '10', name: 'Abe' }]
      // no matchInfo, no matchClock
    };
    const out = SS.migrateSessionData(v0);
    const ev = out.events[0];
    return out.__schemaVersion === SS.SESSION_SCHEMA_VERSION &&
      Array.isArray(out.events) && Array.isArray(out.squad) &&
      ev.playerId === 'p1' && ev.player === undefined &&
      ev.videoTime === null && ev.matchTime === 90 && ev.matchSeconds === 90 &&
      ev.officialMinute === 2 && ev.second === 30 && ev.period === '2H' &&
      ev.team === 'our' && ev.sequenceId === null &&
      ev.scoreForBefore === 0 && ev.scoreAgainstBefore === 0 &&
      ev.outcome === null && ev.endLocation === null &&
      out.matchClock && out.matchClock.period === 'PRE_MATCH' &&
      out.matchInfo && typeof out.matchInfo === 'object' &&
      out.tags[0].qualifierGroups[0].name === 'Size';
  })());
ok('W2A-S2.3 already-current payload returned without re-migration (no duplicate groups; rides the constant since DM-1a)',
  (() => {
    const cur = { __schemaVersion: SS.SESSION_SCHEMA_VERSION, tags: [{ label: 'Chance', key: '', qualifierGroups: [SIZE_GROUP] }],
      events: [], squad: [], matchInfo: {}, matchClock: {} };
    const out = SS.migrateSessionData(cur);
    return out === cur && out.tags[0].qualifierGroups.length === 1;
  })());
ok('W2A-S2.4 newer-than-current file throws (rides the constant since DM-1a: current + 1)',
  (() => {
    try { SS.migrateSessionData({ __schemaVersion: SS.SESSION_SCHEMA_VERSION + 1, tags: [], events: [] }); return false; }
    catch (e) { return /newer version/.test(e.message); }
  })());
ok('W2A-S2.5 non-object payload throws',
  (() => {
    let threw = 0;
    [null, 42, 'x', [1, 2]].forEach((bad) => {
      try { SS.migrateSessionData(bad); } catch (e) { threw++; }
    });
    return threw === 4;
  })());
ok('W2A-S2.6 events.qualifiers NEVER gain Size from the v6 step (no injection into events)',
  (() => {
    const v5 = { __schemaVersion: 5, tags: [{ label: 'Chance', key: '' }],
      events: [
        { id: 1, time: 10, label: 'Chance', qualifiers: {} },
        { id: 2, time: 20, label: 'Chance', qualifiers: { Zones: 'Left' } },
        { id: 3, time: 30, label: 'Pass', qualifiers: null }
      ], squad: [], matchInfo: {}, matchClock: {} };
    const out = SS.migrateSessionData(v5);
    // NOTE: the moved v0→v1 normalization (verbatim main.js law, preserved)
    // coalesces a null qualifiers to {} and re-stores object qualifiers
    // verbatim — pre-existing behavior, NOT a W2-a change. The v6 law under
    // test: no Size is ever injected into any event's qualifiers.
    return JSON.stringify(out.events[0].qualifiers) === '{}' &&
      JSON.stringify(out.events[1].qualifiers) === '{"Zones":"Left"}' &&
      JSON.stringify(out.events[2].qualifiers) === '{}' &&
      !('Size' in out.events[0].qualifiers) && !('Size' in out.events[1].qualifiers);
  })());
ok('W2A-S2.7 historical Chance events gain NO outcome/inference (R1 law holds through v6)',
  (() => {
    const v5 = { __schemaVersion: 5, tags: [], events: [
      { id: 1, time: 10, label: 'Chance', qualifiers: {} }], squad: [], matchInfo: {}, matchClock: {} };
    const out = SS.migrateSessionData(v5);
    return out.events[0].outcome === null;
  })());
ok('W2A-S2.8 payload without tags array survives (v5 → current; rides the constant since DM-1a)',
  (() => {
    const v5 = { __schemaVersion: 5, events: [], squad: [], matchInfo: {}, matchClock: {} };
    const out = SS.migrateSessionData(v5);
    return out.__schemaVersion === SS.SESSION_SCHEMA_VERSION;
  })());
ok('W2A-S2.9 determinism: same input twice → deep-equal outputs',
  (() => {
    const mk = () => ({ __schemaVersion: 5, tags: [{ label: 'Chance', key: '' }],
      events: [{ id: 1, time: 5, label: 'Chance', qualifiers: {} }], squad: [], matchInfo: {}, matchClock: {} });
    return JSON.stringify(SS.migrateSessionData(mk())) === JSON.stringify(SS.migrateSessionData(mk()));
  })());
ok('W2A-S2.10 the moved v0→v5 ladder is byte-faithful: legacy side="against" maps to team="opponent"',
  (() => {
    const out = SS.migrateSessionData({
      events: [{ id: 1, time: 1, label: 'Shot', side: 'against' }], tags: [], squad: [] });
    return out.events[0].team === 'opponent' && out.events[0].side === 'against';
  })());

// ---------------------------------------------------------------------------
section('S3 — AnalyticsEngine.countBigChances');
ok('W2A-S3.1 only Chance events with Size=Big count; total and perPlayer',
  (() => {
    const events = [
      { id: 1, label: 'Chance', qualifiers: { Size: 'Big' }, playerId: 'p1' },
      { id: 2, label: 'Chance', qualifiers: { Size: 'Regular' }, playerId: 'p1' },
      { id: 3, label: 'Chance', qualifiers: { Size: 'Big' }, playerId: 'p2' },
      { id: 4, label: 'Chance', qualifiers: null, playerId: 'p1' },
      { id: 5, label: 'Shot', qualifiers: { Size: 'Big' }, playerId: 'p1' },
      { id: 6, label: 'Chance', qualifiers: { Size: 'BIG' }, playerId: 'p1' }
    ];
    const out = AE.countBigChances(events);
    return out.total === 2 &&
      out.perPlayer.p1 === 1 && out.perPlayer.p2 === 1;
  })());
ok('W2A-S3.2 unattributed events count in total but not in perPlayer',
  (() => {
    const out = AE.countBigChances([
      { id: 1, label: 'Chance', qualifiers: { Size: 'Big' }, playerId: null },
      { id: 2, label: 'Chance', qualifiers: { Size: 'Big' } }
    ]);
    return out.total === 2 && Object.keys(out.perPlayer).length === 0;
  })());
eq('W2A-S3.3 empty/absent events → zero envelope',
  AE.countBigChances([]), { total: 0, perPlayer: {} });
eq('W2A-S3.4 null events → zero envelope',
  AE.countBigChances(null), { total: 0, perPlayer: {} });
ok('W2A-S3.5 determinism: double run deep-equal',
  (() => {
    const events = [{ id: 1, label: 'Chance', qualifiers: { Size: 'Big' }, playerId: 'p9' }];
    return JSON.stringify(AE.countBigChances(events)) === JSON.stringify(AE.countBigChances(events));
  })());
ok('W2A-S3.6 no input mutation (purity law)',
  (() => {
    const events = [{ id: 1, label: 'Chance', qualifiers: { Size: 'Big' }, playerId: 'p9' }];
    const before = JSON.stringify(events);
    AE.countBigChances(events);
    return JSON.stringify(events) === before;
  })());

// ---------------------------------------------------------------------------
section('S4 — §5 wiring pins (source checks)');

const srcDir = path.join(__dirname, '..', 'src');
const read = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');
const indexSrc = read('index.html');
const rendererSrc = read('renderer.js');
const shimSrc = read('browser-shim.js');
const mainSrc = read('main.js');
const aSrc = read('analytics.js');
const avSrc = read('analytics-view.js');
const psSrc = read('player-season.js');
const csvSrc = read('season-csv.js');

const idxTC = indexSrc.indexOf('src="tag-core.js"');
const idxSS = indexSrc.indexOf('src="session-schema.js"');
const idxAE2 = indexSrc.indexOf('src="analytics.js"');
const idxSH = indexSrc.indexOf('src="browser-shim.js"');
const idxRD = indexSrc.indexOf('src="renderer.js"');
ok('W2A-S4.1 index.html loads session-schema.js', idxSS !== -1);
ok('W2A-S4.2 order: tag-core.js < session-schema.js < analytics.js < browser-shim.js < renderer.js',
  idxTC !== -1 && idxTC < idxSS && idxSS < idxAE2 && idxAE2 < idxSH && idxSH < idxRD);

ok('W2A-S4.3 renderer default Chance carries the Size group',
  /label: 'Chance'[\s\S]{0,240}name: 'Size'[\s\S]{0,80}options: \['Big', 'Regular'\]/.test(rendererSrc));
ok('W2A-S4.4 renderer library load upgrades through SessionSchema',
  rendererSrc.includes('SessionSchema.upgradeTagsV6'));
// K1 delta (2026-12-25, register K1): 14 -> 17 — three new window.TagCore delegates
// from the K1 block (same amendment as tag-core-tests.js W2F2.25).
// W3-a hooks delta (2026-12-28, register W3-a): 17 -> 20 (mirror of W2F2.25) — the Help
// block adds 3 window.TagCore occurrences (buildHelpSections live input, checkDrift live
// input, and the block's own comment naming its inputs).
ok('W2A-S4.5 the W2F2.25 law holds: renderer still has exactly 20 window.TagCore references (K1 delta 14+3, W3-a hooks delta +3)',
  (rendererSrc.match(/window\.TagCore/g) || []).length === 20);

ok('W2A-S4.6 shim autosaveRead migrates through SessionSchema (b1Migrate helper)',
  /autosaveRead[\s\S]{0,120}b1Migrate/.test(shimSrc) &&
  /b1Migrate[\s\S]{0,300}migrateSessionData/.test(shimSrc));
ok('W2A-S4.7 shim stamps the version on write, flush and session download (b1Stamped)',
  ['autosaveWrite', 'autosaveFlushSync', 'saveSession'].every((fn) => {
    const i = shimSrc.indexOf(fn + ':');
    return i !== -1 && shimSrc.slice(i, i + 600).includes('b1Stamped');
  }) &&
  /function b1Stamped[\s\S]{0,500}SESSION_SCHEMA_VERSION/.test(shimSrc) &&
  /function b1Stamped[\s\S]{0,500}Object\.assign\(\{\}, d, \{ __schemaVersion: v \}\)/.test(shimSrc));

ok('W2A-S4.8 main.js delegates the ladder to the shared module',
  mainSrc.includes('session-schema.js') && mainSrc.includes('migrateSessionData'));
ok('W2A-S4.9 main.js no longer carries the ladder body (moved, not copied)',
  !mainSrc.includes('migrated.__schemaVersion = 2;') &&
  !mainSrc.includes('v1 → v2 migration: convert player snapshots'));
ok('W2A-S4.10 CURRENT_SCHEMA_VERSION aliases the shared constant',
  /CURRENT_SCHEMA_VERSION\s*=\s*SessionSchema\.SESSION_SCHEMA_VERSION/.test(mainSrc));

ok('W2A-S4.11 analytics engine exports countBigChances and aggregates T1 bigChances',
  aSrc.includes('countBigChances') && /bigChances/.test(aSrc));
ok('W2A-S4.12 analytics-view renders the Big chances row beside Chances',
  avSrc.includes("['Big chances'"));
ok('W2A-S4.13 player-season reuses AnalyticsEngine.countBigChances (never a second implementation)',
  psSrc.includes('countBigChances') && psSrc.includes('bigChances:'));
ok('W2A-S4.14 season-csv carries the big_chances column + record read',
  csvSrc.includes("'big_chances'") && csvSrc.includes('bigChances'));

const msw1 = fs.readFileSync(path.join(__dirname, 'matchday-squad-ui-check.js'), 'utf-8');
ok('W2A-S4.15 MS-W1 chain pin gained session-schema between tag-core and analytics',
  /tag-core → session-schema → analytics/.test(msw1));
const bootCheck = fs.readFileSync(path.join(__dirname, 'browser-boot-check.js'), 'utf-8');
ok('W2A-S4.16 BOOT_ORDER pin gained session-schema.js after tag-core.js',
  bootCheck.includes("'session-schema.js'") &&
  bootCheck.indexOf("'tag-core.js'") < bootCheck.indexOf("'session-schema.js'") &&
  bootCheck.indexOf("'session-schema.js'") < bootCheck.indexOf("'analytics.js'"));

finish();
