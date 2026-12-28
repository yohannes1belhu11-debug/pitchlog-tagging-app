// PitchLog — Tag Core (domain model module) tests. Node, pure-function
// style, mirroring the conventions of the other suites
// (analytics-view-tests.js): ok()/eq() counters, explicit process.exit,
// hand-computed oracles ONLY (no snapshot tricks).
//
// Module under test: src/tag-core.js — window.TagCore / module.exports.
// W2-f renderer decomposition, increment 2 (quiet stage): the tag/outcome
// domain core moved VERBATIM out of renderer.js. Pinned here:
//   - module surface contract (SPEC/VERSION + every export);
//   - the R1 outcome vocabulary EXACTLY (OUTCOME_APPLICABLE order and the
//     four OUTCOME_DISPLAY label pairs — THE wave-2 anchor: W2-a/b/c
//     extend these; exact-string counting laws);
//   - hand-computed oracles: outcomeApplies / outcomeDisplayLabel /
//     outcomeCsvValue (empty string, never invented values), blankMatchClock
//     shape + freshness, the tag model (normalizeTagFields in-place
//     coercion incl. the R2-E Phase 2A law — SHORTCUT fields are NEVER
//     coerced — and the v4 byte-compat law: absent optional fields stay
//     absent), isActiveTag / tagHasDetails, cloneTag/cloneTags deep
//     independence, clamp01/locationZone zone math at the exact third
//     boundaries, parseQualifiersText grammar (blank/junk lines skipped);
//   - purity + determinism double-runs;
//   - the decomposition itself: renderer.js keeps only thin same-name
//     delegates + the single window.TagCore.OUTCOME_DISPLAY read; index.html
//     loads tag-core.js after roster.js and before renderer.js.

'use strict';

const path = require('path');
const fs = require('fs');
const TC = require(path.join(__dirname, '..', 'src', 'tag-core.js'));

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
  console.log('\n---- tag-core tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) { failures.forEach((f) => console.log('  FAIL: ' + f)); }
  process.exit(fail ? 1 : 0);
}

// ---------------------------------------------------------------------------
section('S0 — module surface contract');
// ---------------------------------------------------------------------------

eq('S0.1 SPEC', TC.SPEC, 'PitchLog-TAG-CORE-v1.0');
ok('S0.2 VERSION is a semver-style string', typeof TC.VERSION === 'string' && /^\d+\.\d+\.\d+$/.test(TC.VERSION), TC.VERSION);

const FN_EXPORTS = ['cloneTag', 'cloneTags', 'normalizeTagFields', 'isActiveTag',
  'tagHasDetails', 'outcomeApplies', 'outcomeDisplayLabel', 'outcomeCsvValue',
  'blankMatchClock', 'clamp01', 'locationZone', 'parseQualifiersText'];
FN_EXPORTS.forEach((n) => ok('S0.' + (3 + FN_EXPORTS.indexOf(n)) + ' export ' + n + ' is a function', typeof TC[n] === 'function'));

eq('S0.15 OUTCOME_APPLICABLE is the exact R1 label list', TC.OUTCOME_APPLICABLE, ['Duel', 'Press', 'Turnover', 'Cross']);
eq('S0.16 OUTCOME_DISPLAY exact vocabulary', TC.OUTCOME_DISPLAY, {
  Duel: { SUCCESS: 'Won', FAILURE: 'Lost' },
  Press: { SUCCESS: 'Success', FAILURE: 'Failure' },
  Turnover: { SUCCESS: 'Successful', FAILURE: 'Unsuccessful' },
  Cross: { SUCCESS: 'Successful', FAILURE: 'Unsuccessful' }
});
eq('S0.17 TAG_SIZES is the s/m/l set', [...TC.TAG_SIZES].sort(), ['l', 'm', 's']);
eq('S0.18 PITCH_THIRDS exact', TC.PITCH_THIRDS, ['Defensive third', 'Middle third', 'Attacking third']);
eq('S0.19 PITCH_CHANNELS exact', TC.PITCH_CHANNELS, ['Left channel', 'Central channel', 'Right channel']);

// ---------------------------------------------------------------------------
section('OUT — outcome semantics (exact-string laws)');
// ---------------------------------------------------------------------------

eq('OUT.1 Duel applies', TC.outcomeApplies('Duel'), true);
eq('OUT.2 Press applies', TC.outcomeApplies('Press'), true);
eq('OUT.3 Shot does not apply', TC.outcomeApplies('Shot'), false);
eq('OUT.4 undefined does not apply', TC.outcomeApplies(undefined), false);

eq('OUT.5 Duel SUCCESS → Won', TC.outcomeDisplayLabel('Duel', 'SUCCESS'), 'Won');
eq('OUT.6 Duel FAILURE → Lost', TC.outcomeDisplayLabel('Duel', 'FAILURE'), 'Lost');
eq('OUT.7 Press SUCCESS → Success', TC.outcomeDisplayLabel('Press', 'SUCCESS'), 'Success');
eq('OUT.8 Turnover FAILURE → Unsuccessful', TC.outcomeDisplayLabel('Turnover', 'FAILURE'), 'Unsuccessful');
eq('OUT.9 Cross SUCCESS → Successful', TC.outcomeDisplayLabel('Cross', 'SUCCESS'), 'Successful');
eq('OUT.10 null value → null', TC.outcomeDisplayLabel('Duel', null), null);
eq('OUT.11 non-canonical value → null (exact string)', TC.outcomeDisplayLabel('Duel', 'success'), null);
eq('OUT.12 inapplicable label → null', TC.outcomeDisplayLabel('Shot', 'SUCCESS'), null);

eq('OUT.13 csv SUCCESS', TC.outcomeCsvValue({ outcome: 'SUCCESS' }), 'SUCCESS');
eq('OUT.14 csv FAILURE', TC.outcomeCsvValue({ outcome: 'FAILURE' }), 'FAILURE');
eq('OUT.15 csv null → empty string', TC.outcomeCsvValue({ outcome: null }), '');
eq('OUT.16 csv absent → empty string', TC.outcomeCsvValue({}), '');
eq('OUT.17 csv non-canonical → empty string (never invented)', TC.outcomeCsvValue({ outcome: 'WON' }), '');

// ---------------------------------------------------------------------------
section('CLK — blankMatchClock shape + freshness');
// ---------------------------------------------------------------------------

const c1 = TC.blankMatchClock();
eq('CLK.1 period starts PRE_MATCH', c1.period, 'PRE_MATCH');
eq('CLK.2 clock not running, zero base', [c1.clockRunning, c1.clockBaseSeconds, c1.clockStartedAt], [false, 0, null]);
eq('CLK.3 scores zero, our side selected, sequence ready', [c1.scoreFor, c1.scoreAgainst, c1.selectedTeam, c1.nextSequenceNumber], [0, 0, 'our', 1]);
eq('CLK.4 video offset and selection nulls', [c1.videoSyncOffset, c1.selectedPlayerId, c1.activeSequenceId], [0, null, null]);
ok('CLK.5 two calls yield distinct objects (freshness)', TC.blankMatchClock() !== TC.blankMatchClock());
const c2 = TC.blankMatchClock();
c2.scoreFor = 9;
eq('CLK.6 mutating one instance leaves a fresh call clean', TC.blankMatchClock().scoreFor, 0);

// ---------------------------------------------------------------------------
section('TAG — the tag model (normalize / active / details / clone)');
// ---------------------------------------------------------------------------

const t1 = { label: 'Pass', color: '#AABBCC', size: 'm', endPoint: 1, key: 42, mods: ['garbage'] };
const t1_before = JSON.stringify(t1);
const t1_ret = TC.normalizeTagFields(t1);
eq('TAG.1 color coerced to lowercase hex', t1.color, '#aabbcc');
eq('TAG.2 size m normalized away (default)', t1.size, '');
eq('TAG.3 endPoint coerced by ===true only (1 → false)', t1.endPoint, false);
eq('TAG.4 SHORTCUT fields NOT coerced (R2-E Phase 2A law)', [t1.key, t1.mods], [42, ['garbage']]);
ok('TAG.5 normalization is in-place (returns the same object)', t1_ret === t1);

const t2 = { label: 'Shot', size: 's' };
TC.normalizeTagFields(t2);
eq('TAG.6 kept size s survives', t2.size, 's');
ok('TAG.7 absent optional fields stay absent (v4 byte-compat law)',
  !('color' in t2) && !('active' in t2) && !('endPoint' in t2));
const t3 = { label: 'Foul', color: 'not-a-color' };
TC.normalizeTagFields(t3);
eq('TAG.8 invalid color coerced to empty string', t3.color, '');
const t4 = { label: 'Goal', size: 'xxl' };
TC.normalizeTagFields(t4);
eq('TAG.9 garbage size coerced to empty string', t4.size, '');
const t5 = { label: 'Sub', active: false, endPoint: 'yes' };
TC.normalizeTagFields(t5);
eq('TAG.10 active false stays false; truthy garbage endPoint → false', [t5.active, t5.endPoint], [false, false]);
const t6 = { label: 'Save', active: 'no' };
TC.normalizeTagFields(t6);
eq('TAG.11 active !== false → true (legacy truthy)', t6.active, true);
ok('TAG.12 null passthrough', TC.normalizeTagFields(null) === null);
ok('TAG.13 undefined passthrough', TC.normalizeTagFields(undefined) === undefined);

eq('TAG.14 isActiveTag: no flag → true', TC.isActiveTag({ label: 'Pass' }), true);
eq('TAG.15 isActiveTag: active:false → false', TC.isActiveTag({ active: false }), false);
eq('TAG.16 isActiveTag: truthy garbage → true', TC.isActiveTag({ active: 'x' }), true);
eq('TAG.17 isActiveTag: null → false', TC.isActiveTag(null), false);
eq('TAG.18 isActiveTag: undefined → false', TC.isActiveTag(undefined), false);

eq('TAG.19 tagHasDetails: subtypes → true', TC.tagHasDetails({ subtypes: ['Low'] }), true);
eq('TAG.20 tagHasDetails: empty subtypes → false', TC.tagHasDetails({ subtypes: [] }), false);
eq('TAG.21 tagHasDetails: qualifierGroups → true', TC.tagHasDetails({ qualifierGroups: [{ name: 'Zone', options: [] }] }), true);
eq('TAG.22 tagHasDetails: substitution → true', TC.tagHasDetails({ substitution: {} }), true);
eq('TAG.23 tagHasDetails: bare tag → false', TC.tagHasDetails({ label: 'Pass' }), false);

const deep = { a: { b: [1, 2] } };
const cloned = TC.cloneTag(deep);
cloned.a.b.push(3);
eq('TAG.24 cloneTag deep independence', deep.a.b.length, 2);
eq('TAG.25 cloneTag(null) passthrough', TC.cloneTag(null), null);
eq('TAG.26 cloneTags non-array → []', TC.cloneTags('x'), []);
const list = [{ n: 1 }, { n: 2 }];
const clonedList = TC.cloneTags(list);
ok('TAG.27 cloneTags maps to fresh objects', clonedList[0] !== list[0] && clonedList[1].n === 2);

// ---------------------------------------------------------------------------
section('GEO — pitch zone geometry (exact third boundaries)');
// ---------------------------------------------------------------------------

eq('GEO.1 clamp01(-1) → 0', TC.clamp01(-1), 0);
eq('GEO.2 clamp01(0) → 0', TC.clamp01(0), 0);
eq('GEO.3 clamp01(0.5) → 0.5', TC.clamp01(0.5), 0.5);
eq('GEO.4 clamp01(1) → 1', TC.clamp01(1), 1);
eq('GEO.5 clamp01(2) → 1', TC.clamp01(2), 1);

eq('GEO.6 origin → Defensive · Left', TC.locationZone(0, 0), 'Defensive third · Left channel');
eq('GEO.7 center → Middle · Central', TC.locationZone(0.5, 0.5), 'Middle third · Central channel');
eq('GEO.8 top-right corner → Attacking · Right', TC.locationZone(1, 1), 'Attacking third · Right channel');
eq('GEO.9 x=0.95 → Attacking third', TC.locationZone(0.95, 0.05).split(' · ')[0], 'Attacking third');
eq('GEO.10 x boundary 0.66 still Middle (floor(1.98)=1)', TC.locationZone(0.66, 0.5), 'Middle third · Central channel');
eq('GEO.11 x boundary 0.67 flips Attacking (floor(2.01)=2)', TC.locationZone(0.67, 0.99), 'Attacking third · Right channel');
eq('GEO.12 y=0.05 → Left channel', TC.locationZone(0.5, 0.05).split(' · ')[1], 'Left channel');

// ---------------------------------------------------------------------------
section('QLA — parseQualifiersText grammar');
// ---------------------------------------------------------------------------

eq('QLA.1 multi-group text', TC.parseQualifiersText('Body part: Right foot, Left foot\n\nNonsense line\nPressure: Under pressure'),
  [{ name: 'Body part', options: ['Right foot', 'Left foot'] }, { name: 'Pressure', options: ['Under pressure'] }]);
eq('QLA.2 empty text → []', TC.parseQualifiersText(''), []);
eq('QLA.3 line without colon skipped', TC.parseQualifiersText('no colon here'), []);
eq('QLA.4 name-only line skipped (no options)', TC.parseQualifiersText('JustAName:'), []);
eq('QLA.5 whitespace trimmed on both sides', TC.parseQualifiersText('  Zone :  Attacking ,  Middle  ')[0],
  { name: 'Zone', options: ['Attacking', 'Middle'] });
eq('QLA.6 empty options filtered out', TC.parseQualifiersText('Zone: , ,Real')[0].options, ['Real']);
eq('QLA.7 deterministic double-run', TC.parseQualifiersText('A: 1,2\nB: 3'), TC.parseQualifiersText('A: 1,2\nB: 3'));

// ---------------------------------------------------------------------------
section('W2F2 — decomposition pins (renderer + index.html source-level)');
// ---------------------------------------------------------------------------

const rendererSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer.js'), 'utf-8');
const indexSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf-8');

const DELEGATES = ['cloneTag', 'cloneTags', 'outcomeApplies', 'outcomeDisplayLabel', 'outcomeCsvValue',
  'blankMatchClock', 'tagHasDetails', 'normalizeTagFields', 'isActiveTag', 'clamp01', 'locationZone',
  'parseQualifiersText'];
DELEGATES.forEach((n, i) => ok('W2F2.' + (i + 1) + ' renderer keeps the ' + n + ' delegate',
  rendererSrc.includes('return window.TagCore.' + n + '(')));

ok('W2F2.13 analytics delegate reads the outcome vocabulary through the module',
  rendererSrc.includes('window.AnalyticsView.buildAnalyticsHtml(A, window.TagCore.OUTCOME_DISPLAY)'));
for (const marker of ['const OUTCOME_DISPLAY = {', 'const OUTCOME_APPLICABLE', 'const TAG_SIZES',
  'const PITCH_THIRDS',
  'function normalizeTagFields(tag) {\n    if (!tag',
  'function parseQualifiersText(text) {\n    return text',
  'function locationZone(x, y) {\n    const tIdx',
  'function blankMatchClock() {\n    return {',
  'function cloneTags(list) { return Array.isArray']) {
  ok('W2F2 body gone: ' + JSON.stringify(marker.slice(0, 34)), !rendererSrc.includes(marker));
}
ok('W2F2.22 isRecordingInterval retained (reads activeIntervals state)', rendererSrc.includes('function isRecordingInterval(tag) {'));
ok('W2F2.23 DEFAULT_TAGS_PRISTINE retained (boot-time state snapshot)', rendererSrc.includes('const DEFAULT_TAGS_PRISTINE'));
ok('W2F2.24 matchAnalysis buildEventBase retained (stateful, renderer-owned)', rendererSrc.includes('function buildEventBase(tag, anchor) {'));
// K1 delta (2026-12-25, register K1): 14 -> 17 — the K1 block adds exactly three
// window.TagCore delegates (k1TagIndex outcome words, k1ApplyCommitted canonical
// lookup, renderHotkeyMapRows outcome words). Named pin amendment, recorded in the
// register K1 row + worklog.
// W3-a hooks delta (2026-12-28, register W3-a): 17 -> 20 — the Help block adds 3
// window.TagCore occurrences (buildHelpSections live input, checkDrift live input, and
// the block's own comment naming its inputs). The Help reference consumes TagCore
// facts at runtime through exactly the same window.TagCore surface as every other law.
eq('W2F2.25 exactly twenty window.TagCore references in renderer (K1 delta 14+3, W3-a hooks delta +3)', (rendererSrc.match(/window\.TagCore/g) || []).length, 20);

const idxTC = indexSrc.indexOf('src="tag-core.js"');
const idxRO = indexSrc.indexOf('src="roster.js"');
const idxAE = indexSrc.indexOf('src="analytics.js"');
const idxAV = indexSrc.indexOf('src="analytics-view.js"');
const idxRD = indexSrc.indexOf('src="renderer.js"');
ok('W2F2.26 index.html loads tag-core.js', idxTC !== -1);
ok('W2F2.27 order: roster.js < tag-core.js < analytics.js < analytics-view.js < renderer.js',
  idxRO !== -1 && idxRO < idxTC && idxTC < idxAE && idxAE < idxAV && idxAV < idxRD);

finish();
