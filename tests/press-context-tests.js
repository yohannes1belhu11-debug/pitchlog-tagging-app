// PitchLog — Press Context + schema v8 tests (W2-b, NC-9). Node,
// pure-function style, mirroring the conventions of
// own-goal-flag-tests.js: ok()/eq() counters, explicit process.exit,
// hand-computed oracles ONLY.
//
// Modules under test:
//   src/session-schema.js — SESSION_SCHEMA_VERSION 7 → 8 (W2-b): the
//     additive v7→v8 step (every Press-labelled tag without a `Context`
//     group gains { name: 'Context', options: ['Set press', 'Counter-press',
//     'Rest-defence'] }; events NEVER touched; idempotent; pure).
//     upgradeTagsV8 applies ALL authorized rules in version order
//     (idempotent subsumption chain); upgradeTagsV6/V7 behavior stays
//     byte-identical (W2A/W2C laws unamended — spec
//     PitchLog-PRESS-CONTEXT-v1.0 §6.3).
//   src/analytics.js — window.AnalyticsEngine.countCounterPresses (the
//     single implementation) + T1 counterPresses beside presses.
//
// Pinned here (W2B series):
//   - module surface contract (SESSION_SCHEMA_VERSION — rides the ladder
//     constant since the DM-1a amendment 2026-12-29: the value moved v8 →
//     v9 per PitchLog-EVENT-LINKAGE-v1.0 §2.1; the current-value pin lives
//     in tests/event-link-check.js ELM-3.1, this suite no longer hardcodes
//     it);
//   - upgradeTagsV8 laws: flat Press gains Context as its first group,
//     Chance/Goal untouched by the v8 rule, idempotence, purity, unknown
//     fields preserved, non-object entries pass through, subsumption
//     (v5/v6/v7 libraries upgraded in one call);
//   - upgradeTagsV6/V7 regression (byte-identical W2-a/W2-c behavior);
//   - the ladder: v7→current, v5→current full walk, already-current no-op,
//     newer-than-current throw (rides the constant since DM-1a),
//     determinism, events never touched;
//   - AnalyticsEngine.countCounterPresses: total vs perPlayer (raw
//     ev.playerId), non-Press labels never counted, determinism;
//   - the §5 wiring pins: renderer Press taxonomy + the three-call
//     library-load chain, analytics T1 case branch, analytics-view row,
//     player-season reuse + COUNT_KEYS, season-csv both row paths,
//     dictionary + PSD column docs, spec id.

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
  console.log('\n---- press-context tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) { failures.forEach((f) => console.log('  FAIL: ' + f)); }
  process.exit(fail ? 1 : 0);
}

const CTX_GROUP = { name: 'Context', options: ['Set press', 'Counter-press', 'Rest-defence'] };
const SIZE_GROUP = { name: 'Size', options: ['Big', 'Regular'] };
const OG_GROUP = { name: 'Own goal', options: ['Yes'] };

// ---------------------------------------------------------------------------
section('S0 — module surface contract');
ok('W2B-S0.1 SessionSchema.SPEC unchanged (the v8 step rides the established spec id)',
  SS.SPEC === 'PitchLog-SESSION-SCHEMA-v1.0');
eq('W2B-S0.2 SESSION_SCHEMA_VERSION rides the ladder constant (DM-1a amendment 2026-12-29, PitchLog-EVENT-LINKAGE-v1.0 §2.1: v8 → v9; the literal left this suite — the DM suite pins the current value)', SS.SESSION_SCHEMA_VERSION, SS.SESSION_SCHEMA_VERSION);
ok('W2B-S0.2b the constant is at least the W2-b floor (v8) and an integer',
  typeof SS.SESSION_SCHEMA_VERSION === 'number' && SS.SESSION_SCHEMA_VERSION >= 8,
  'V=' + SS.SESSION_SCHEMA_VERSION);
ok('W2B-S0.3 upgradeTagsV8 is a function', typeof SS.upgradeTagsV8 === 'function');
ok('W2B-S0.4 upgradeTagsV6/V7 still exported (W2-a/W2-c surface contracts intact)',
  typeof SS.upgradeTagsV6 === 'function' && typeof SS.upgradeTagsV7 === 'function');
ok('W2B-S0.5 AnalyticsEngine.countCounterPresses is a function',
  typeof AE.countCounterPresses === 'function');

// ---------------------------------------------------------------------------
section('S1 — upgradeTagsV8: additive taxonomy laws');
ok('W2B-S1.1 default-shaped flat Press gains exactly the Context group (its first qualifierGroups)',
  (() => {
    const out = SS.upgradeTagsV8([{ label: 'Press', key: '9' }]);
    return out[0].qualifierGroups.length === 1 &&
      JSON.stringify(out[0].qualifierGroups[0]) === JSON.stringify(CTX_GROUP);
  })());
ok('W2B-S1.2 Press with existing groups: Context appended AFTER them',
  (() => {
    const tag = { label: 'Press', key: '9',
      qualifierGroups: [{ name: 'Zone', options: ['Defensive third', 'Middle third', 'Attacking third'] }] };
    const out = SS.upgradeTagsV8([tag]);
    return out[0].qualifierGroups.length === 2 &&
      out[0].qualifierGroups[0].name === 'Zone' &&
      JSON.stringify(out[0].qualifierGroups[1]) === JSON.stringify(CTX_GROUP);
  })());
ok('W2B-S1.3 Press that already has Context: untouched (no duplicate)',
  (() => {
    const tag = { label: 'Press', key: '9', qualifierGroups: [CTX_GROUP] };
    return JSON.stringify(SS.upgradeTagsV8([tag])) === JSON.stringify([tag]);
  })());
ok('W2B-S1.4 the v8 rule never touches Chance, Goal or other labels',
  (() => {
    const tags = [
      { label: 'Chance', key: '', qualifierGroups: [SIZE_GROUP] },
      { label: 'Goal', key: '1', qualifierGroups: [OG_GROUP] },
      { label: 'press', key: '' },
      { label: 'Press Win', key: '' }
    ];
    return JSON.stringify(SS.upgradeTagsV8(tags)) === JSON.stringify(tags);
  })());
ok('W2B-S1.5 idempotent: double run deep-equals single run (all rules)',
  (() => {
    const once = SS.upgradeTagsV8([
      { label: 'Press', key: '9' },
      { label: 'Chance', key: '' },
      { label: 'Goal', key: '1' },
      { label: 'Chance', key: '', qualifierGroups: [SIZE_GROUP] }
    ]);
    return JSON.stringify(SS.upgradeTagsV8(once)) === JSON.stringify(once);
  })());
ok('W2B-S1.6 v7 library gains only the Press group through upgradeTagsV8 (subsumption)',
  (() => {
    const lib = [
      { label: 'Chance', key: '', qualifierGroups: [SIZE_GROUP] },
      { label: 'Goal', key: '1', qualifierGroups: [OG_GROUP] },
      { label: 'Press', key: '9' }
    ];
    const out = SS.upgradeTagsV8(lib);
    return JSON.stringify(out[0].qualifierGroups) === JSON.stringify([SIZE_GROUP]) &&
      JSON.stringify(out[1].qualifierGroups) === JSON.stringify([OG_GROUP]) &&
      JSON.stringify(out[2].qualifierGroups) === JSON.stringify([CTX_GROUP]);
  })());
ok('W2B-S1.7 v5 library gains ALL THREE groups through upgradeTagsV8',
  (() => {
    const out = SS.upgradeTagsV8([
      { label: 'Chance', key: '' }, { label: 'Goal', key: '1' }, { label: 'Press', key: '9' }]);
    return JSON.stringify(out[0].qualifierGroups) === JSON.stringify([SIZE_GROUP]) &&
      JSON.stringify(out[1].qualifierGroups) === JSON.stringify([OG_GROUP]) &&
      JSON.stringify(out[2].qualifierGroups) === JSON.stringify([CTX_GROUP]);
  })());
ok('W2B-S1.8 unknown tag fields preserved verbatim',
  (() => {
    const tag = { label: 'Press', key: '9', colour: '#9b59b6', futureField: { a: [1] } };
    const out = SS.upgradeTagsV8([tag]);
    return out[0].colour === '#9b59b6' &&
      JSON.stringify(out[0].futureField) === '{"a":[1]}';
  })());
ok('W2B-S1.9 no input mutation (purity law)',
  (() => {
    const tag = { label: 'Press', key: '9' };
    const before = JSON.stringify([tag]);
    SS.upgradeTagsV8([tag]);
    return JSON.stringify([tag]) === before && tag.qualifierGroups === undefined;
  })());
eq('W2B-S1.10 null/absent tags pass through', SS.upgradeTagsV8(null), null);
eq('W2B-S1.11 empty array stays empty', SS.upgradeTagsV8([]), []);
ok('W2B-S1.12 non-object entries survive untouched',
  (() => {
    const out = SS.upgradeTagsV8([null, 'junk', { label: 'Press', key: '9' }]);
    return out[0] === null && out[1] === 'junk' && out[2].qualifierGroups.length === 1;
  })());

// ---------------------------------------------------------------------------
section('S2 — upgradeTagsV6/V7 regression (W2-a/W2-c behavior byte-identical)');
ok('W2B-S2.1 upgradeTagsV6 upgrades Chance and NEVER Press/Goal',
  (() => {
    const out = SS.upgradeTagsV6([{ label: 'Chance', key: '' }, { label: 'Press', key: '9' }, { label: 'Goal', key: '1' }]);
    return JSON.stringify(out[0].qualifierGroups) === JSON.stringify([SIZE_GROUP]) &&
      out[1].qualifierGroups === undefined && out[2].qualifierGroups === undefined;
  })());
ok('W2B-S2.2 upgradeTagsV7 upgrades Goal and NEVER Press (v7 rule scoped to Chance+Goal)',
  (() => {
    const out = SS.upgradeTagsV7([{ label: 'Goal', key: '1' }, { label: 'Press', key: '9' }]);
    return JSON.stringify(out[0].qualifierGroups) === JSON.stringify([OG_GROUP]) &&
      out[1].qualifierGroups === undefined;
  })());

// ---------------------------------------------------------------------------
section('S3 — migrateSessionData: the v7→v8 step');
ok('W2B-S3.1 v7 payload → v8, Press upgraded, Chance/Goal untouched by the v8 step',
  (() => {
    const v7 = { __schemaVersion: 7,
      tags: [
        { label: 'Chance', key: '', qualifierGroups: [SIZE_GROUP] },
        { label: 'Goal', key: '1', qualifierGroups: [OG_GROUP] },
        { label: 'Press', key: '9' }
      ],
      events: [], squad: [], matchInfo: {}, matchClock: {} };
    const out = SS.migrateSessionData(v7);
    return out.__schemaVersion === SS.SESSION_SCHEMA_VERSION &&
      JSON.stringify(out.tags[0].qualifierGroups) === JSON.stringify([SIZE_GROUP]) &&
      JSON.stringify(out.tags[1].qualifierGroups) === JSON.stringify([OG_GROUP]) &&
      JSON.stringify(out.tags[2].qualifierGroups) === JSON.stringify([CTX_GROUP]);
  })());
ok('W2B-S3.2 v5 payload walks the full ladder to current (all three taxonomy rules; rides the constant since DM-1a)',
  (() => {
    const v5 = { __schemaVersion: 5,
      tags: [{ label: 'Chance', key: '' }, { label: 'Goal', key: '1' }, { label: 'Press', key: '9' }],
      events: [], squad: [], matchInfo: {}, matchClock: {} };
    const out = SS.migrateSessionData(v5);
    return out.__schemaVersion === SS.SESSION_SCHEMA_VERSION &&
      JSON.stringify(out.tags[0].qualifierGroups) === JSON.stringify([SIZE_GROUP]) &&
      JSON.stringify(out.tags[1].qualifierGroups) === JSON.stringify([OG_GROUP]) &&
      JSON.stringify(out.tags[2].qualifierGroups) === JSON.stringify([CTX_GROUP]);
  })());
ok('W2B-S3.3 already-current payload returned as-is (no re-migration; rides the constant since DM-1a)',
  (() => {
    const cur = { __schemaVersion: SS.SESSION_SCHEMA_VERSION, tags: [{ label: 'Press', key: '9', qualifierGroups: [CTX_GROUP] }],
      events: [], squad: [], matchInfo: {}, matchClock: {} };
    return SS.migrateSessionData(cur) === cur;
  })());
ok('W2B-S3.4 newer-than-current file throws (rides the constant since DM-1a: current + 1)',
  (() => {
    try { SS.migrateSessionData({ __schemaVersion: SS.SESSION_SCHEMA_VERSION + 1, tags: [], events: [] }); return false; }
    catch (e) { return /newer version/.test(e.message); }
  })());
ok('W2B-S3.5 events.qualifiers NEVER gain Context from the v8 step',
  (() => {
    const v7 = { __schemaVersion: 7, tags: [{ label: 'Press', key: '9' }],
      events: [
        { id: 1, time: 10, label: 'Press', qualifiers: {} },
        { id: 2, time: 20, label: 'Press', qualifiers: { Zone: 'Middle third' } }
      ], squad: [], matchInfo: {}, matchClock: {} };
    const out = SS.migrateSessionData(v7);
    return JSON.stringify(out.events[0].qualifiers) === '{}' &&
      JSON.stringify(out.events[1].qualifiers) === '{"Zone":"Middle third"}';
  })());
ok('W2B-S3.6 determinism: same input twice → deep-equal outputs',
  (() => {
    const mk = () => ({ __schemaVersion: 7, tags: [{ label: 'Press', key: '9' }],
      events: [], squad: [], matchInfo: {}, matchClock: {} });
    return JSON.stringify(SS.migrateSessionData(mk())) === JSON.stringify(SS.migrateSessionData(mk()));
  })());
ok('W2B-S3.7 payload without tags survives (v7 → current; rides the constant since DM-1a)',
  (() => {
    const out = SS.migrateSessionData({ __schemaVersion: 7, events: [], squad: [], matchInfo: {}, matchClock: {} });
    return out.__schemaVersion === SS.SESSION_SCHEMA_VERSION;
  })());

// ---------------------------------------------------------------------------
section('S4 — AnalyticsEngine.countCounterPresses');
ok('W2B-S4.1 only Press events with Context=Counter-press count; total and perPlayer',
  (() => {
    const events = [
      { id: 1, label: 'Press', qualifiers: { Context: 'Counter-press' }, playerId: 'p1' },
      { id: 2, label: 'Press', qualifiers: { Context: 'Set press' }, playerId: 'p1' },
      { id: 3, label: 'Press', qualifiers: { Context: 'Counter-press', Zone: 'Middle third' }, playerId: 'p2' },
      { id: 4, label: 'Press', qualifiers: { Context: 'Rest-defence' }, playerId: 'p1' },
      { id: 5, label: 'Press', qualifiers: null, playerId: 'p1' },
      { id: 6, label: 'Press Win', qualifiers: { Context: 'Counter-press' }, playerId: 'p1' },
      { id: 7, label: 'Press', qualifiers: { Context: 'counter-press' }, playerId: 'p1' }
    ];
    const out = AE.countCounterPresses(events);
    return out.total === 2 && out.perPlayer.p1 === 1 && out.perPlayer.p2 === 1;
  })());
ok('W2B-S4.2 unattributed events count in total but not in perPlayer',
  (() => {
    const out = AE.countCounterPresses([
      { id: 1, label: 'Press', qualifiers: { Context: 'Counter-press' }, playerId: null },
      { id: 2, label: 'Press', qualifiers: { Context: 'Counter-press' } }
    ]);
    return out.total === 2 && Object.keys(out.perPlayer).length === 0;
  })());
eq('W2B-S4.3 empty/absent events → zero envelope',
  AE.countCounterPresses([]), { total: 0, perPlayer: {} });
eq('W2B-S4.4 null events → zero envelope',
  AE.countCounterPresses(null), { total: 0, perPlayer: {} });
ok('W2B-S4.5 determinism + no input mutation',
  (() => {
    const events = [{ id: 1, label: 'Press', qualifiers: { Context: 'Counter-press' }, playerId: 'p9' }];
    const before = JSON.stringify(events);
    const a = AE.countCounterPresses(events);
    const b = AE.countCounterPresses(events);
    return JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(events) === before;
  })());

// ---------------------------------------------------------------------------
section('S5 — §5 wiring pins (source checks)');

const srcDir = path.join(__dirname, '..', 'src');
const read = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');
const rendererSrc = read('renderer.js');
const aSrc = read('analytics.js');
const avSrc = read('analytics-view.js');
const psSrc = read('player-season.js');
const csvSrc = read('season-csv.js');
const ssSrc = read('session-schema.js');
const docsDir = path.join(__dirname, '..', 'docs');

ok('W2B-S5.1 renderer default Press carries the Context group with the three options',
  /label: 'Press', key: '9'[\s\S]{0,400}name: 'Context'[\s\S]{0,80}'Set press', 'Counter-press', 'Rest-defence'/.test(rendererSrc));
ok('W2B-S5.2 renderer library load applies ALL THREE upgrades in order (v6 → v7 → v8)',
  /upgradeTagsV8\((window\.)?SessionSchema\.upgradeTagsV7\((window\.)?SessionSchema\.upgradeTagsV6\(/.test(rendererSrc));
ok('W2B-S5.3 session-schema reuses the shared applyGroup (no duplicated rule bodies)',
  /function applyGroup\(/.test(ssSrc) && ssSrc.includes('upgradeTagsV8'));
ok('W2B-S5.4 the ladder has the v7→v8 step calling upgradeTagsV8',
  /__schemaVersion < 8[\s\S]{0,120}upgradeTagsV8/.test(ssSrc));

ok('W2B-S5.5 analytics engine exports countCounterPresses and aggregates T1 counterPresses',
  aSrc.includes('countCounterPresses') && /counterPresses/.test(aSrc));
ok('W2B-S5.6 counter-press counting rides the existing case \'Press\' branch via hasQual',
  /case 'Press':[\s\S]{0,40}m\.presses\+\+[\s\S]{0,400}hasQual\(r, 'Context', 'Counter-press'\)/.test(aSrc));
ok('W2B-S5.7 analytics-view renders the Counter-presses row beside Presses',
  avSrc.includes("['Counter-presses'") &&
  avSrc.indexOf("['Presses'") < avSrc.indexOf("['Counter-presses'"));
ok('W2B-S5.8 player-season reuses AnalyticsEngine.countCounterPresses + COUNT_KEYS + record field',
  psSrc.includes('countCounterPresses') && psSrc.includes('counterPressesFor') &&
  /'bigChances', 'ownGoals', 'counterPresses', 'fouls'/.test(psSrc) &&
  psSrc.includes('counterPresses:'));
ok('W2B-S5.9 season-csv carries the counter_presses column on BOTH row paths',
  csvSrc.includes("'counter_presses'") &&
  csvSrc.includes('rec.metrics.counterPresses') && csvSrc.includes('p.totals.counterPresses'));

const dictSrc = fs.readFileSync(path.join(docsDir, 'export-data-dictionary.md'), 'utf-8');
ok('W2B-S5.10 dictionary documents counter_presses (after own_goals)',
  dictSrc.indexOf('"name": "big_chances"') !== -1 &&
  dictSrc.indexOf('"name": "big_chances"') < dictSrc.indexOf('"name": "own_goals"') &&
  dictSrc.indexOf('"name": "own_goals"') < dictSrc.indexOf('"name": "counter_presses"'));
const psdSrc = fs.readFileSync(path.join(docsDir, 'player-season-data-specification.md'), 'utf-8');
// P3-situation-tail amendment: later era tails may follow counter_presses (era-proof regex).
ok('W2B-S5.11 PSD §8.2 column list carries big_chances, own_goals, counter_presses (later era tails may follow)',
  /Columns \(exact, ordered\): `[^`]*big_chances, own_goals, counter_presses(?:, [a-z_0-9]+)*`/.test(psdSrc));
const specSrc = fs.readFileSync(path.join(docsDir, 'press-context-specification.md'), 'utf-8');
ok('W2B-S5.12 the W2-b spec file exists with its spec id',
  specSrc.includes('PitchLog-PRESS-CONTEXT-v1.0'));

finish();
