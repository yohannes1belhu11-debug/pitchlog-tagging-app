// PitchLog — Own-Goal Flag + schema v7 tests (W2-c, NC-14). Node,
// pure-function style, mirroring the conventions of
// big-chance-qualifiers-tests.js: ok()/eq() counters, explicit
// process.exit, hand-computed oracles ONLY.
//
// Modules under test:
//   src/session-schema.js — SESSION_SCHEMA_VERSION 6 → 7 (W2-c): the
//     additive v6→v7 step (every Goal-labelled tag without an `Own goal`
//     group gains { name: 'Own goal', options: ['Yes'] }; events NEVER
//     touched; idempotent; pure). upgradeTagsV6 becomes a thin wrapper over
//     the shared applyGroup extractor — PINNED BEHAVIOR UNCHANGED (the W2A
//     suite passes unamended, spec PitchLog-OWN-GOAL-v1.0 §6.3).
//   src/analytics.js — window.AnalyticsEngine.countOwnGoals (the single
//     implementation) + T1 ownGoals beside goals.
//
// Pinned here (W2C series):
//   - module surface contract (SESSION_SCHEMA_VERSION = 7);
//   - upgradeTagsV7 laws: Goal group appended AFTER existing groups,
//     Chance untouched by the v7 rule, both rules idempotent, purity,
//     unknown fields preserved, non-object entries pass through;
//   - upgradeTagsV6 regression (byte-identical W2-a behavior);
//   - the ladder: v6→v7, v5→v7 full walk, already-v7 no-op, v8 throw,
//     determinism, events never touched;
//   - AnalyticsEngine.countOwnGoals: total vs perPlayer (raw ev.playerId),
//     non-Goal labels never counted, determinism;
//   - the §5 wiring pins: renderer Goal taxonomy + the two sequential
//     library-load upgrade calls, analytics T1/envelope/isGoal branch,
//     analytics-view row, player-season reuse + COUNT_KEYS, season-csv
//     both row paths, dictionary + PSD column docs, spec id.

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
  console.log('\n---- own-goal-flag tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) { failures.forEach((f) => console.log('  FAIL: ' + f)); }
  process.exit(fail ? 1 : 0);
}

const OG_GROUP = { name: 'Own goal', options: ['Yes'] };
const SIZE_GROUP = { name: 'Size', options: ['Big', 'Regular'] };

// ---------------------------------------------------------------------------
section('S0 — module surface contract');
ok('W2C-S0.1 SessionSchema.SPEC unchanged (the v7 step rides the W2-a spec id)',
  SS.SPEC === 'PitchLog-SESSION-SCHEMA-v1.0');
// DM-1a amendment (2026-12-29, PitchLog-EVENT-LINKAGE-v1.0 §2.1): the ladder
// moved v8 → v9; the literal left this suite — the constant is checked
// against the W2-c floor and the current-value pin lives in
// tests/event-link-check.js ELM-3.1.
ok('W2C-S0.2 SESSION_SCHEMA_VERSION rides the ladder constant (DM-1a amendment 2026-12-29: v9; integer at least at the W2-c floor v8)',
  typeof SS.SESSION_SCHEMA_VERSION === 'number' && SS.SESSION_SCHEMA_VERSION >= 8,
  'V=' + SS.SESSION_SCHEMA_VERSION);
ok('W2C-S0.3 upgradeTagsV7 is a function', typeof SS.upgradeTagsV7 === 'function');
ok('W2C-S0.4 upgradeTagsV6 is still exported (W2-a surface contract intact)',
  typeof SS.upgradeTagsV6 === 'function');
ok('W2C-S0.5 AnalyticsEngine.countOwnGoals is a function',
  typeof AE.countOwnGoals === 'function');

// ---------------------------------------------------------------------------
section('S1 — upgradeTagsV7: additive taxonomy laws');
ok('W2C-S1.1 default-shaped Goal gains exactly the Own goal group',
  (() => {
    const out = SS.upgradeTagsV7([{ label: 'Goal', key: '1' }]);
    return out[0].qualifierGroups.length === 1 &&
      JSON.stringify(out[0].qualifierGroups[0]) === JSON.stringify(OG_GROUP);
  })());
ok('W2C-S1.2 Goal with existing groups: Own goal appended AFTER them',
  (() => {
    const tag = { label: 'Goal', key: '1',
      qualifierGroups: [{ name: 'Body part', options: ['Left foot', 'Right foot', 'Head', 'Other'] }] };
    const out = SS.upgradeTagsV7([tag]);
    return out[0].qualifierGroups.length === 2 &&
      out[0].qualifierGroups[0].name === 'Body part' &&
      JSON.stringify(out[0].qualifierGroups[1]) === JSON.stringify(OG_GROUP);
  })());
ok('W2C-S1.3 Goal that already has Own goal: untouched (no duplicate)',
  (() => {
    const tag = { label: 'Goal', key: '1', qualifierGroups: [OG_GROUP] };
    return JSON.stringify(SS.upgradeTagsV7([tag])) === JSON.stringify([tag]);
  })());
ok('W2C-S1.4 the v7 rule never touches Chance or other labels',
  (() => {
    const tags = [
      { label: 'Chance', key: '', qualifierGroups: [SIZE_GROUP] },
      { label: 'Shot', key: '2', qualifierGroups: [{ name: 'Situation', options: ['Open play', 'Set piece', 'Penalty'] }] },
      { label: 'goal', key: '' }
    ];
    return JSON.stringify(SS.upgradeTagsV7(tags)) === JSON.stringify(tags);
  })());
ok('W2C-S1.5 idempotent: double run deep-equals single run (both rules)',
  (() => {
    const once = SS.upgradeTagsV7([
      { label: 'Goal', key: '1' },
      { label: 'Chance', key: '' },
      { label: 'Chance', key: '', qualifierGroups: [SIZE_GROUP] }
    ]);
    return JSON.stringify(SS.upgradeTagsV7(once)) === JSON.stringify(once);
  })());
ok('W2C-S1.6 v6 library gains only the Goal group through upgradeTagsV7 (idempotent subsumption)',
  (() => {
    const lib = [{ label: 'Chance', key: '', qualifierGroups: [SIZE_GROUP] }, { label: 'Goal', key: '1' }];
    const out = SS.upgradeTagsV7(lib);
    return JSON.stringify(out[0].qualifierGroups) === JSON.stringify([SIZE_GROUP]) &&
      JSON.stringify(out[1].qualifierGroups) === JSON.stringify([OG_GROUP]);
  })());
ok('W2C-S1.7 v5 library gains BOTH groups through upgradeTagsV7',
  (() => {
    const out = SS.upgradeTagsV7([{ label: 'Chance', key: '' }, { label: 'Goal', key: '1' }]);
    return JSON.stringify(out[0].qualifierGroups) === JSON.stringify([SIZE_GROUP]) &&
      JSON.stringify(out[1].qualifierGroups) === JSON.stringify([OG_GROUP]);
  })());
ok('W2C-S1.8 unknown tag fields preserved verbatim',
  (() => {
    const tag = { label: 'Goal', key: '1', colour: '#e74c3c', futureField: { a: [1] } };
    const out = SS.upgradeTagsV7([tag]);
    return out[0].colour === '#e74c3c' &&
      JSON.stringify(out[0].futureField) === '{"a":[1]}';
  })());
ok('W2C-S1.9 no input mutation (purity law)',
  (() => {
    const tag = { label: 'Goal', key: '1' };
    const before = JSON.stringify([tag]);
    SS.upgradeTagsV7([tag]);
    return JSON.stringify([tag]) === before && tag.qualifierGroups === undefined;
  })());
eq('W2C-S1.10 null/absent tags pass through', SS.upgradeTagsV7(null), null);
eq('W2C-S1.11 empty array stays empty', SS.upgradeTagsV7([]), []);
ok('W2C-S1.12 non-object entries survive untouched',
  (() => {
    const out = SS.upgradeTagsV7([null, 'junk', { label: 'Goal', key: '1' }]);
    return out[0] === null && out[1] === 'junk' && out[2].qualifierGroups.length === 1;
  })());

// ---------------------------------------------------------------------------
section('S2 — upgradeTagsV6 regression (W2-a behavior byte-identical)');
ok('W2C-S2.1 upgradeTagsV6 still upgrades Chance and NEVER Goal (v6 rule scoped to Chance)',
  (() => {
    const out = SS.upgradeTagsV6([{ label: 'Chance', key: '' }, { label: 'Goal', key: '1' }]);
    return JSON.stringify(out[0].qualifierGroups) === JSON.stringify([SIZE_GROUP]) &&
      out[1].qualifierGroups === undefined;
  })());
ok('W2C-S2.2 upgradeTagsV6 idempotence intact',
  (() => {
    const once = SS.upgradeTagsV6([{ label: 'Chance', key: '' }]);
    return JSON.stringify(SS.upgradeTagsV6(once)) === JSON.stringify(once);
  })());

// ---------------------------------------------------------------------------
section('S3 — migrateSessionData: the v6→v7 step');
ok('W2C-S3.1 v6 payload → v8, Goal upgraded, Chance Size untouched',
  (() => {
    const v6 = { __schemaVersion: 6,
      tags: [{ label: 'Chance', key: '', qualifierGroups: [SIZE_GROUP] }, { label: 'Goal', key: '1' }],
      events: [], squad: [], matchInfo: {}, matchClock: {} };
    const out = SS.migrateSessionData(v6);
    return out.__schemaVersion === SS.SESSION_SCHEMA_VERSION &&
      JSON.stringify(out.tags[0].qualifierGroups) === JSON.stringify([SIZE_GROUP]) &&
      JSON.stringify(out.tags[1].qualifierGroups) === JSON.stringify([OG_GROUP]);
  })());
ok('W2C-S3.2 v5 payload walks the full ladder to current (rides the constant since DM-1a)',
  (() => {
    const v5 = { __schemaVersion: 5, tags: [{ label: 'Chance', key: '' }, { label: 'Goal', key: '1' }],
      events: [], squad: [], matchInfo: {}, matchClock: {} };
    const out = SS.migrateSessionData(v5);
    return out.__schemaVersion === SS.SESSION_SCHEMA_VERSION &&
      JSON.stringify(out.tags[0].qualifierGroups) === JSON.stringify([SIZE_GROUP]) &&
      JSON.stringify(out.tags[1].qualifierGroups) === JSON.stringify([OG_GROUP]);
  })());
ok('W2C-S3.3 already-current payload returned as-is (no re-migration; rides the constant since DM-1a)',
  (() => {
    const cur = { __schemaVersion: SS.SESSION_SCHEMA_VERSION, tags: [{ label: 'Goal', key: '1', qualifierGroups: [OG_GROUP] }],
      events: [], squad: [], matchInfo: {}, matchClock: {} };
    return SS.migrateSessionData(cur) === cur;
  })());
ok('W2C-S3.4 newer-than-current file throws (rides the constant since DM-1a: current + 1)',
  (() => {
    try { SS.migrateSessionData({ __schemaVersion: SS.SESSION_SCHEMA_VERSION + 1, tags: [], events: [] }); return false; }
    catch (e) { return /newer version/.test(e.message); }
  })());
ok('W2C-S3.5 events.qualifiers NEVER gain Own goal from the v7 step',
  (() => {
    const v6 = { __schemaVersion: 6, tags: [{ label: 'Goal', key: '1' }],
      events: [
        { id: 1, time: 10, label: 'Goal', qualifiers: {} },
        { id: 2, time: 20, label: 'Goal', qualifiers: { 'Body part': 'Head' } }
      ], squad: [], matchInfo: {}, matchClock: {} };
    const out = SS.migrateSessionData(v6);
    return JSON.stringify(out.events[0].qualifiers) === '{}' &&
      JSON.stringify(out.events[1].qualifiers) === '{"Body part":"Head"}';
  })());
ok('W2C-S3.6 determinism: same input twice → deep-equal outputs',
  (() => {
    const mk = () => ({ __schemaVersion: 6, tags: [{ label: 'Goal', key: '1' }],
      events: [], squad: [], matchInfo: {}, matchClock: {} });
    return JSON.stringify(SS.migrateSessionData(mk())) === JSON.stringify(SS.migrateSessionData(mk()));
  })());
ok('W2C-S3.7 payload without tags survives (v6 → current; rides the constant since DM-1a)',
  (() => {
    const out = SS.migrateSessionData({ __schemaVersion: 6, events: [], squad: [], matchInfo: {}, matchClock: {} });
    return out.__schemaVersion === SS.SESSION_SCHEMA_VERSION;
  })());

// ---------------------------------------------------------------------------
section('S4 — AnalyticsEngine.countOwnGoals');
ok('W2C-S4.1 only Goal events with Own goal=Yes count; total and perPlayer',
  (() => {
    const events = [
      { id: 1, label: 'Goal', qualifiers: { 'Own goal': 'Yes' }, playerId: 'p1' },
      { id: 2, label: 'Goal', qualifiers: { 'Body part': 'Head' }, playerId: 'p1' },
      { id: 3, label: 'Goal', qualifiers: { 'Own goal': 'Yes', 'Body part': 'Left foot' }, playerId: 'p2' },
      { id: 4, label: 'Goal', qualifiers: null, playerId: 'p1' },
      { id: 5, label: 'Shot', qualifiers: { 'Own goal': 'Yes' }, playerId: 'p1' },
      { id: 6, label: 'Goal', qualifiers: { 'Own goal': 'yes' }, playerId: 'p1' }
    ];
    const out = AE.countOwnGoals(events);
    return out.total === 2 && out.perPlayer.p1 === 1 && out.perPlayer.p2 === 1;
  })());
ok('W2C-S4.2 unattributed events count in total but not in perPlayer',
  (() => {
    const out = AE.countOwnGoals([
      { id: 1, label: 'Goal', qualifiers: { 'Own goal': 'Yes' }, playerId: null },
      { id: 2, label: 'Goal', qualifiers: { 'Own goal': 'Yes' } }
    ]);
    return out.total === 2 && Object.keys(out.perPlayer).length === 0;
  })());
eq('W2C-S4.3 empty/absent events → zero envelope',
  AE.countOwnGoals([]), { total: 0, perPlayer: {} });
eq('W2C-S4.4 null events → zero envelope',
  AE.countOwnGoals(null), { total: 0, perPlayer: {} });
ok('W2C-S4.5 determinism + no input mutation',
  (() => {
    const events = [{ id: 1, label: 'Goal', qualifiers: { 'Own goal': 'Yes' }, playerId: 'p9' }];
    const before = JSON.stringify(events);
    const a = AE.countOwnGoals(events);
    const b = AE.countOwnGoals(events);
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

ok('W2C-S5.1 renderer default Goal carries the Own goal group after Body part',
  /label: 'Goal', key: '1'[\s\S]{0,200}name: 'Body part'[\s\S]{0,600}name: 'Own goal'[\s\S]{0,60}options: \['Yes'\]/.test(rendererSrc));
ok('W2C-S5.2 renderer library load applies BOTH upgrades in order (v6 nested inside v7)',
  /upgradeTagsV7\((window\.)?SessionSchema\.upgradeTagsV6\(/.test(rendererSrc));
ok('W2C-S5.3 session-schema shares one applyGroup extractor (no duplicated rule bodies)',
  /function applyGroup\(/.test(ssSrc) &&
  ssSrc.includes('upgradeTagsV6') && ssSrc.includes('upgradeTagsV7'));
ok('W2C-S5.4 the ladder has the v6→v7 step calling upgradeTagsV7',
  /__schemaVersion < 7[\s\S]{0,120}upgradeTagsV7/.test(ssSrc));

ok('W2C-S5.5 analytics engine exports countOwnGoals and aggregates T1 ownGoals',
  aSrc.includes('countOwnGoals') && /ownGoals/.test(aSrc));
ok('W2C-S5.6 own-goal counting rides the existing isGoal branch via hasQual',
  /if \(r\.isGoal\) \{[\s\S]{0,400}hasQual\(r, 'Own goal', 'Yes'\)/.test(aSrc));
ok('W2C-S5.7 analytics-view renders the Own goals row beside Goals',
  avSrc.includes("['Own goals'"));
ok('W2C-S5.8 player-season reuses AnalyticsEngine.countOwnGoals + COUNT_KEYS + record field',
  psSrc.includes('countOwnGoals') && psSrc.includes("ownGoalsFor") &&
  /'duelsWon', 'duelsLost', 'bigChances', 'ownGoals'(, 'counterPresses')?, 'fouls'/.test(psSrc) &&
  psSrc.includes('ownGoals:'));
ok('W2C-S5.9 season-csv carries the own_goals column on BOTH row paths',
  csvSrc.includes("'own_goals'") &&
  csvSrc.includes('rec.metrics.ownGoals') && csvSrc.includes('p.totals.ownGoals'));

const dictSrc = fs.readFileSync(path.join(docsDir, 'export-data-dictionary.md'), 'utf-8');
ok('W2C-S5.10 dictionary documents own_goals (after big_chances)',
  dictSrc.indexOf('"name": "big_chances"') !== -1 &&
  dictSrc.indexOf('"name": "big_chances"') < dictSrc.indexOf('"name": "own_goals"'));
const psdSrc = fs.readFileSync(path.join(docsDir, 'player-season-data-specification.md'), 'utf-8');
// P3-situation-tail amendment: later era tails may follow own_goals (era-proof regex).
ok('W2C-S5.11 PSD §8.2 column list carries big_chances, own_goals (later era tails may follow)',
  /Columns \(exact, ordered\): `[^`]*big_chances, own_goals(?:, [a-z_0-9]+)*`/.test(psdSrc));
const specSrc = fs.readFileSync(path.join(docsDir, 'own-goal-flag-specification.md'), 'utf-8');
ok('W2C-S5.12 the W2-c spec file exists with its spec id',
  specSrc.includes('PitchLog-OWN-GOAL-v1.0'));

finish();
