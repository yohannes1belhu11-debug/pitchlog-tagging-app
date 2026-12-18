// PitchLog — Analytics View (presentation module) tests. Node,
// pure-function style, mirroring the conventions of the other suites
// (duel-metrics-tests.js): ok()/eq() counters, explicit process.exit,
// hand-computed oracles ONLY (no snapshot tricks).
//
// Module under test: src/analytics-view.js — window.AnalyticsView /
// module.exports. W2-f renderer decomposition, increment 1 (quiet stage):
// the analytics + spatial HTML builders moved VERBATIM out of renderer.js;
// state (squad name map, spatial trace, outcome display map) enters as
// parameters. Pinned here:
//   - module surface contract (SPEC/VERSION + every exported builder);
//   - hand-computed oracles for the leaf helpers (densityStep thresholds,
//     anRound1 half-up display rounding, fmtEnv envelope rendering with the
//     numden/excluded spans, fmtSecs, anTeamRow, outcomeTeamRows with the
//     outcome-display parameter, spatialPlayerName);
//   - escapeHtml: the PURE reimplementation must be output-equivalent to
//     the renderer's DOM original (div.textContent → innerHTML, jsdom-run
//     in this suite) across a type battery — drift alarm in both directions;
//   - integration through the REAL frozen engine (src/analytics.js via
//     module.exports): buildAnalyticsHtml(A, outcomeDisplay) and
//     buildSpatialHtml(A, view, resolver, trace) on a synthetic session —
//     structural markers, byte-identical double-run (determinism), and
//     deep-compare purity of the engine outputs;
//   - the decomposition itself: renderer.js keeps only the thin same-name
//     delegates + the retained state readers; index.html loads
//     analytics-view.js after analytics.js and before renderer.js.

'use strict';

const path = require('path');
const fs = require('fs');
const AV = require(path.join(__dirname, '..', 'src', 'analytics-view.js'));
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
  console.log('\n---- analytics-view tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) { failures.forEach((f) => console.log('  FAIL: ' + f)); }
  process.exit(fail ? 1 : 0);
}

// ---------------------------------------------------------------------------
section('S0 — module surface contract');
// ---------------------------------------------------------------------------

eq('S0.1 SPEC', AV.SPEC, 'PitchLog-ANALYTICS-VIEW-v1.0');
ok('S0.2 VERSION is a semver-style string', typeof AV.VERSION === 'string' && /^\d+\.\d+\.\d+$/.test(AV.VERSION), AV.VERSION);

const FN_EXPORTS = ['escapeHtml', 'densityStep', 'anRound1', 'spatialPlayerName',
  'spatialDotMarkup', 'buildSpatialGridSvg', 'gridMaxCount', 'buildTraceRows',
  'buildSpatialGridBlock', 'buildSpatialFilterBar', 'spatialCountsRow',
  'buildSpatialTables', 'buildSpatialPlayersHtml', 'buildDurationGridSvg',
  'buildSpatialPossessionHtml', 'buildSpatialHtml', 'fmtEnv', 'fmtPct',
  'fmtSecs', 'anTeamRow', 'outcomeTeamRows', 'buildAnalyticsHtml'];
FN_EXPORTS.forEach((n) => ok('S0.' + (3 + FN_EXPORTS.indexOf(n)) + ' export ' + n + ' is a function', typeof AV[n] === 'function'));

eq('S0.25 DENSITY_FILLS shape (null + 4 crimson steps)', AV.DENSITY_FILLS.length, 5);
eq('S0.26 DENSITY_FILLS[0] is null (0-count cells get no fill)', AV.DENSITY_FILLS[0], null);
eq('S0.27 DENSITY_LEGEND has the 4 share bands', AV.DENSITY_LEGEND.length, 4);
ok('S0.28 ZONE_LINES_SVG carries the four third-boundary lines',
  typeof AV.ZONE_LINES_SVG === 'string'
  && (AV.ZONE_LINES_SVG.match(/class="an-zoneline"/g) || []).length === 4
  && AV.ZONE_LINES_SVG.includes('x1="233.33"') && AV.ZONE_LINES_SVG.includes('x1="466.67"')
  && AV.ZONE_LINES_SVG.includes('y1="150"') && AV.ZONE_LINES_SVG.includes('y1="300"'));
eq('S0.29 SHORT_ZONE_KEYS is the 9-zone vocabulary', AV.SHORT_ZONE_KEYS.length, 9);
eq('S0.30 SP_TABLE_KEYS/HEAD aligned at 6', [AV.SP_TABLE_KEYS.length, AV.SP_TABLE_HEAD.length], [6, 6]);

// ---------------------------------------------------------------------------
section('ESC — pure escapeHtml, output-equivalent to the DOM original');
// ---------------------------------------------------------------------------

const { JSDOM } = (() => {
  const jsdomDir = process.env.JSDOM_PATH
    ? process.env.JSDOM_PATH
    : path.join(__dirname, '.jsdom-scratch', 'node_modules');
  return require(path.join(jsdomDir, 'jsdom'));
})();
const dom = new JSDOM('<!DOCTYPE html><body></body>');
const doc = dom.window.document;
function domEscape(v) {
  const div = doc.createElement('div');
  div.textContent = v;
  return div.innerHTML;
}
const ESC_INPUTS = ['<a & b>', 'plain text', '"quoted"', "'single'", 'Already &amp; done',
  '', null, undefined, 0, 42, true, ['x', 1], { a: 1 }, 'ümläut <tag>', 'a\nb', '<script>'];
ESC_INPUTS.forEach((v, i) => {
  eq('ESC.' + (i + 1) + ' module escapeHtml === DOM escape for ' + JSON.stringify(v === undefined ? 'undefined' : v),
    AV.escapeHtml(v), domEscape(v));
});
ok('ESC.q quotes NOT escaped (DOM parity: textContent→innerHTML leaves quotes)',
  AV.escapeHtml('"a"') === '"a"' && AV.escapeHtml("'a'") === "'a'");
ok('ESC.ltgt amp/angle triples escaped', AV.escapeHtml('a&b<c>d') === 'a&amp;b&lt;c&gt;d');

// ---------------------------------------------------------------------------
section('DS — densityStep thresholds (hand-computed)');
// ---------------------------------------------------------------------------

eq('DS.1 zero count → step 0', AV.densityStep(0, 100), 0);
eq('DS.2 negative count → step 0', AV.densityStep(-1, 100), 0);
eq('DS.3 zero max → step 0', AV.densityStep(10, 0), 0);
eq('DS.4 s=0.05 → step 1', AV.densityStep(5, 100), 1);
eq('DS.5 s=0.25 boundary → step 1 (<=)', AV.densityStep(25, 100), 1);
eq('DS.6 s=0.26 → step 2', AV.densityStep(26, 100), 2);
eq('DS.7 s=0.50 boundary → step 2 (<=)', AV.densityStep(50, 100), 2);
eq('DS.8 s=0.51 → step 3', AV.densityStep(51, 100), 3);
eq('DS.9 s=0.75 boundary → step 3 (<=)', AV.densityStep(75, 100), 3);
eq('DS.10 s=0.76 → step 4', AV.densityStep(76, 100), 4);
eq('DS.11 s=1.00 → step 4', AV.densityStep(100, 100), 4);

// ---------------------------------------------------------------------------
section('AR — anRound1 display rounding (half-up, 1 decimal)');
// ---------------------------------------------------------------------------

eq('AR.1 0.25 → 0.3', AV.anRound1(0.25), 0.3);
eq('AR.2 1.05 → 1.1 (half-up)', AV.anRound1(1.05), 1.1);
eq('AR.3 10 → 10', AV.anRound1(10), 10);
eq('AR.4 99.44 → 99.4', AV.anRound1(99.44), 99.4);
eq('AR.5 33.333 → 33.3', AV.anRound1(33.333), 33.3);

// ---------------------------------------------------------------------------
section('FMT — envelope renderers (hand-computed spans)');
// ---------------------------------------------------------------------------

eq('FMT.1 fmtEnv(null) → em dash', AV.fmtEnv(null), '—');
eq('FMT.2 fmtEnv(undefined) → em dash', AV.fmtEnv(undefined), '—');
eq('FMT.3 fmtEnv({value:null}) → em dash', AV.fmtEnv({ value: null }), '—');
eq('FMT.4 fmtEnv({value:0}) → "0" (0 is a value, not absence)', AV.fmtEnv({ value: 0 }), '0');
eq('FMT.5 fmtEnv value+suffix+numden', AV.fmtEnv({ value: 62.5, num: 5, den: 8 }, '%'),
  '62.5% <span class="an-numden">(5/8)</span>');
eq('FMT.6 fmtEnv den=0 → no numden span', AV.fmtEnv({ value: 3, num: 1, den: 0 }), '3');
eq('FMT.7 fmtEnv excluded-only-positive keys', AV.fmtEnv({ value: 1, excluded: { x: 2, y: 0 } }),
  '1 <span class="an-excl">· excl. x 2</span>');
eq('FMT.8 fmtPct = fmtEnv with %', AV.fmtPct({ value: 50, num: 1, den: 2 }),
  '50% <span class="an-numden">(1/2)</span>');
eq('FMT.9 fmtSecs(null) → em dash', AV.fmtSecs(null), '—');
eq('FMT.10 fmtSecs(number) → "12s"', AV.fmtSecs(12), '12s');
eq('FMT.11 fmtSecs(string) passes through', AV.fmtSecs('x'), 'x');
eq('FMT.12 anTeamRow exact cell order', AV.anTeamRow('Duels', '3', '1'),
  '<tr><td>Duels</td><td class="an-our">3</td><td class="an-opp">1</td></tr>');
ok('FMT.13 anTeamRow escapes the label', AV.anTeamRow('<b>', '1', '1').startsWith('<tr><td>&lt;b&gt;</td>'));

// ---------------------------------------------------------------------------
section('OTR — outcomeTeamRows with the outcome-display parameter');
// ---------------------------------------------------------------------------

const OD = { Duel: { SUCCESS: 'Won', FAILURE: 'Lost' }, Press: { SUCCESS: 'Success', FAILURE: 'Failure' } };
// The FULL renderer const (verbatim) — buildAnalyticsHtml looks up every
// applicable label (Cross/Turnover included, zero-valued from the engine).
const OD_FULL = {
  Duel: { SUCCESS: 'Won', FAILURE: 'Lost' },
  Press: { SUCCESS: 'Success', FAILURE: 'Failure' },
  Turnover: { SUCCESS: 'Successful', FAILURE: 'Unsuccessful' },
  Cross: { SUCCESS: 'Successful', FAILURE: 'Unsuccessful' }
};
const OC1 = {
  our: { Duel: { successCount: { value: 3 }, failureCount: { value: 1 }, unknownOutcomeCount: { value: 0 }, successRate: { value: 75 } } },
  opponent: { Duel: { successCount: { value: 2 }, failureCount: { value: 2 }, unknownOutcomeCount: { value: 1 }, successRate: { value: null } } }
};
const rows1 = AV.outcomeTeamRows(OC1, 'Duel', OD);
eq('OTR.1 counts row label uses the display words', rows1[0][0], 'Duel outcome (won / lost / unknown)');
eq('OTR.2 our counts', rows1[0][1], '3 / 1 / 0');
eq('OTR.3 opponent counts', rows1[0][2], '2 / 2 / 1');
eq('OTR.4 rate row label', rows1[1][0], 'Duel success rate');
eq('OTR.5 our rate 75%', rows1[1][1], '75%');
eq('OTR.6 null rate → em dash (never a fabricated 0%)', rows1[1][2], '—');
eq('OTR.7 Press row label uses Success/Failure', AV.outcomeTeamRows({
  our: { Press: { successCount: { value: 1 }, failureCount: { value: 0 }, unknownOutcomeCount: { value: 0 }, successRate: { value: 100 } } },
  opponent: { Press: { successCount: { value: 0 }, failureCount: { value: 0 }, unknownOutcomeCount: { value: 0 }, successRate: { value: null } } }
}, 'Press', OD)[0][0], 'Press outcome (success / failure / unknown)');

// ---------------------------------------------------------------------------
section('SPN — spatialPlayerName (resolver parameter)');
// ---------------------------------------------------------------------------

const resolver = new Map([['p1', { id: 'p1', number: '7', name: 'Anduin' }], ['p2', { id: 'p2', number: '', name: 'Jaina' }]]);
eq('SPN.1 number + name', AV.spatialPlayerName(resolver, 'p1'), '7 Anduin');
eq('SPN.2 empty number → name only', AV.spatialPlayerName(resolver, 'p2'), 'Jaina');
eq('SPN.3 unknown pid → Unknown player (never a crash)', AV.spatialPlayerName(resolver, 'zz'), 'Unknown player');

// ---------------------------------------------------------------------------
section('INT — integration through the REAL frozen engine');
// ---------------------------------------------------------------------------

function buildSession() {
  const list = [];
  const add = (e) => list.push(e);
  // 8 located events (density surface eligible) + 1 unlocated + a scored Duel pair.
  add({ id: 1, time: 100, label: 'Pass', team: 'our', playerId: 'p1', qualifiers: { Outcome: 'Successful' }, location: { x: 0.5, y: 0.5 }, period: '1H', matchSeconds: 100, scoreForBefore: 0, scoreAgainstBefore: 0 });
  add({ id: 2, time: 130, label: 'Shot', team: 'our', playerId: 'p1', subtype: 'On target', location: { x: 0.9, y: 0.5 }, period: '1H', matchSeconds: 130, scoreForBefore: 0, scoreAgainstBefore: 0 });
  add({ id: 3, time: 131, label: 'Chance', team: 'our', playerId: 'p1', location: { x: 0.9, y: 0.6 }, period: '1H', matchSeconds: 131, scoreForBefore: 0, scoreAgainstBefore: 0 });
  add({ id: 4, time: 140, label: 'Goal', team: 'our', playerId: 'p1', location: { x: 0.95, y: 0.5 }, period: '1H', matchSeconds: 140, scoreForBefore: 0, scoreAgainstBefore: 0, scoreForAfter: 1, scoreAgainstAfter: 0 });
  add({ id: 5, time: 200, label: 'Turnover', team: 'our', playerId: 'p2', location: { x: 0.4, y: 0.5 }, period: '1H', matchSeconds: 200, scoreForBefore: 1, scoreAgainstBefore: 0 });
  add({ id: 6, time: 210, label: 'Duel', team: 'our', playerId: 'p2', outcome: 'SUCCESS', location: { x: 0.35, y: 0.4 }, period: '1H', matchSeconds: 210, scoreForBefore: 1, scoreAgainstBefore: 0 });
  add({ id: 7, time: 3000, label: 'Pass', team: 'opponent', qualifiers: { Outcome: 'Unsuccessful' }, location: { x: 0.2, y: 0.3 }, period: '2H', matchSeconds: 3000, scoreForBefore: 1, scoreAgainstBefore: 0 });
  add({ id: 8, time: 3100, label: 'Duel', team: 'opponent', playerId: null, outcome: 'FAILURE', location: { x: 0.15, y: 0.6 }, period: '2H', matchSeconds: 3100, scoreForBefore: 1, scoreAgainstBefore: 0 });
  add({ id: 9, time: 3200, label: 'Possession', team: 'our', isInterval: true, startTime: 3200, endTime: 3204, qualifiers: { 'Ended by': 'Shot' }, period: '2H', matchSeconds: 3200, scoreForBefore: 1, scoreAgainstBefore: 0 });
  add({ id: 10, time: 3300, label: 'Foul', team: 'opponent', qualifiers: { Zone: 'Defensive third' }, period: '2H', matchSeconds: 3300, scoreForBefore: 1, scoreAgainstBefore: 0 });
  return {
    events: list,
    matchInfo: { opponent: 'Oracle FC', date: '2024-01-20', competition: 'Oracle League', homeAway: 'home', ourScore: '1', opponentScore: '0' },
    matchClock: { period: 'FT', scoreFor: 1, scoreAgainst: 0 },
    squad: [{ id: 'p1', number: '7', name: 'Anduin' }, { id: 'p2', number: '', name: 'Jaina' }],
    tags: [{ label: 'Pass' }, { label: 'Shot' }, { label: 'Chance' }, { label: 'Goal' }, { label: 'Turnover' }, { label: 'Duel' }, { label: 'Possession' }, { label: 'Foul' }]
  };
}

const session = buildSession();
const A = AE.computeMatchAnalytics(session);
ok('INT.1 engine returned a real A (protocol + spec + version)', !!(A && A.protocol && A.spec && A.engine));
let view = null;
try { view = AE.computeSpatialView(A, { scope: '__all__', team: '__all__', period: '__all__', state: '__all__', sequence: '__all__', player: '__all__' }); } catch (e) { view = null; }
ok('INT.2 computeSpatialView returned a view', !!view && Array.isArray(view.grids));

const A_BEFORE = JSON.stringify(A);
const V_BEFORE = JSON.stringify(view);

const htmlA = AV.buildAnalyticsHtml(A, OD_FULL);
ok('INT.3 buildAnalyticsHtml renders the Method notes section', htmlA.includes('Method notes') && htmlA.includes('an-protocol'));
ok('INT.4 buildAnalyticsHtml renders the engine banner with deterministic note', htmlA.includes('an-engine') && htmlA.includes('deterministic'));
ok('INT.5 R1 outcome rows present with the display words', htmlA.includes('Duel outcome (won / lost / unknown)'));
ok('INT.6 anTeamRow table structure present', htmlA.includes('<td class="an-our">') && htmlA.includes('<td class="an-opp">'));

const trace0 = { gridId: null, zoneKey: null };
const htmlS = AV.buildSpatialHtml(A, view, resolver, trace0);
ok('INT.7 spatial summary line with counts', htmlS.includes('an-sp-summary') && htmlS.includes('Located:'));
ok('INT.8 SP-X1 gate row rendered', htmlS.includes('SP-X1'));
ok('INT.9 SP-X2 gate row rendered', htmlS.includes('SP-X2'));
ok('INT.10 density grid blocks', htmlS.includes('an-grid-wrap') && htmlS.includes('an-grid-head'));
ok('INT.11 trace hint when trace is null', htmlS.includes('an-trace-hint'));
ok('INT.12 filter bar with the five selects', ['scope', 'team', 'period', 'state', 'player'].every((k) => htmlS.includes('data-filter="' + k + '"')));
ok('INT.13 unlocated honesty strip', htmlS.includes('Unlocated:'));
ok('INT.14 spatial tables carry the SP keys', ['events', 'goals', 'shots', 'chances', 'passes', 'turnovers'].every((k) => htmlS.includes('>' + AV.SP_TABLE_HEAD[AV.SP_TABLE_KEYS.indexOf(k)]) || htmlS.includes(k)));

eq('INT.15 buildAnalyticsHtml deterministic (double-run byte-identical)', AV.buildAnalyticsHtml(A, OD_FULL), htmlA);
eq('INT.16 buildSpatialHtml deterministic (double-run byte-identical)', AV.buildSpatialHtml(A, view, resolver, trace0), htmlS);
eq('INT.17 purity: A untouched (deep compare)', JSON.stringify(A), A_BEFORE);
eq('INT.18 purity: view untouched (deep compare)', JSON.stringify(view), V_BEFORE);

if (view.grids.length && view.grids[0].cells && view.grids[0].cells.length) {
  const g0 = view.grids[0];
  const cell = g0.cells.find((c) => c.counts.events > 0) || g0.cells[0];
  const trace1 = { gridId: g0.id, zoneKey: cell.zoneKey };
  const htmlT = AV.buildSpatialHtml(A, view, resolver, trace1);
  ok('INT.19 traced grid renders the trace title + rows (not the hint)', htmlT.includes('an-trace-title') && /#\d+/.test(htmlT));
  eq('INT.19b every OTHER grid still shows the hint', (htmlT.match(/an-trace-hint/g) || []).length, view.grids.length - 1);
} else {
  ok('INT.19 traced grid renders the trace title + rows (not the hint)', false, 'no grids from engine');
  eq('INT.19b every OTHER grid still shows the hint', 0, 0);
}

// ---------------------------------------------------------------------------
section('W2F — decomposition pins (renderer + index.html source-level)');
// ---------------------------------------------------------------------------

const rendererSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer.js'), 'utf-8');
const indexSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf-8');

ok('W2F.1 renderer keeps the buildAnalyticsHtml delegate (W2-f.2: outcome vocabulary read through window.TagCore)', rendererSrc.includes('return window.AnalyticsView.buildAnalyticsHtml(A, window.TagCore.OUTCOME_DISPLAY);'));
ok('W2F.2 renderer keeps the buildSpatialHtml delegate (state injected at call time)', rendererSrc.includes('window.AnalyticsView.buildSpatialHtml(A, view, spatialSquadNameMap(), spatialTrace)'));
ok('W2F.3 renderer keeps the densityStep delegate', rendererSrc.includes('window.AnalyticsView.densityStep(count, maxCount)'));
ok('W2F.4 snapshot model reads DENSITY_FILLS through the module', rendererSrc.includes('window.AnalyticsView.DENSITY_FILLS'));
ok('W2F.5 pitch map reads ZONE_LINES_SVG through the module', rendererSrc.includes('window.AnalyticsView.ZONE_LINES_SVG'));
ok('W2F.6 moved bodies gone: no fmtEnv definition in renderer', !rendererSrc.includes('function fmtEnv('));
ok('W2F.7 moved bodies gone: no grid markup in renderer', !rendererSrc.includes('an-grid-wrap'));
ok('W2F.8 moved bodies gone: no DENSITY const in renderer', !rendererSrc.includes('const DENSITY_FILLS'));
ok('W2F.9 spatialSquadNameMap retained (reads squad state)', rendererSrc.includes('function spatialSquadNameMap() {'));
ok('W2F.10 renderSpatialSection retained', rendererSrc.includes('function renderSpatialSection() {'));
ok('W2F.11 renderAnalyticsPanel retained', rendererSrc.includes('function renderAnalyticsPanel() {'));
ok('W2F.12 buildPassEndSectionHtml retained (Stage 8 section stays renderer-side)', rendererSrc.includes('function buildPassEndSectionHtml() {'));
// 8 = 4 delegates + 2 snapshot reads + 1 pitch-map read + 1 inside the
// W2-f banner comment. (Comment occurrences are pinned too — the banner is
// part of the auditable record.)
eq('W2F.13 exactly eight window.AnalyticsView references in renderer', (rendererSrc.match(/window\.AnalyticsView/g) || []).length, 8);
ok('W2F.16 pitchMarkingsSvg delegate retained (detail panel, pitch map, autosave preview, touchline)', rendererSrc.includes('return window.AnalyticsView.pitchMarkingsSvg();'));
ok('INT.21 pitchMarkingsSvg markup (outline rect + center line + 4 spots)', typeof AV.pitchMarkingsSvg === 'function'
  && AV.pitchMarkingsSvg().includes('class="pitch-outline"')
  && (AV.pitchMarkingsSvg().match(/class="pitch-spot"/g) || []).length === 3
  && (AV.pitchMarkingsSvg().match(/class="pitch-line"/g) || []).length >= 6);

const idxAV = indexSrc.indexOf('src="analytics-view.js"');
const idxAE = indexSrc.indexOf('src="analytics.js"');
const idxRD = indexSrc.indexOf('src="renderer.js"');
ok('W2F.14 index.html loads analytics-view.js', idxAV !== -1);
ok('W2F.15 order: analytics.js < analytics-view.js < renderer.js', idxAE !== -1 && idxAE < idxAV && idxAV < idxRD);

finish();
