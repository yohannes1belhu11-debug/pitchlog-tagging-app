// PitchLog — Season View (presentation module) check. Node, pure-function
// style, mirroring tests/analytics-view-tests.js (the W2-f increment-1
// suite) + the dead-model RED law of the fresh-menu era (match-day-report-
// check conventions): the module is loaded through a try/catch — when
// src/season-view.js is absent EVERY check fails honestly via call-based
// defaults, no section skips.
//
// Module under test: src/season-view.js — window.SeasonView /
// module.exports. W2-f renderer decomposition, INCREMENT 3 (quiet stage,
// register W2-f): the season-view + Recent Form presentation builders moved
// VERBATIM out of src/renderer.js; the PS/RF engine outputs and the
// capability flags enter as parameters (profileAvailable, engineAvailable,
// selectedPlayerId). Pinned here:
//   - module surface contract (SPEC/VERSION + every exported builder,
//     formatter and presentation dictionary);
//   - hand-computed oracles for the leaf helpers (seasonMatchLabel parts,
//     seasonNum/seasonPct/seasonQualityTag, p0minutesBasis fallback,
//     the rf* null-safe formatters, rfSelectedPlayerIdOf selection law);
//   - escapeHtml: the PURE reimplementation must be output-equivalent to
//     the renderer's DOM original (div.textContent → innerHTML, jsdom-run
//     in this suite) across a type battery — drift alarm in both
//     directions;
//   - comparison row/table builders over synthetic engine-shaped
//     comparison objects (count / pct / per90 kinds, null discipline);
//   - integration through the REAL engines (src/player-season.js via
//     module.exports → computeSeason; src/recent-form.js →
//     computeRecentForm): buildSeasonDataHtml + the four Recent Form
//     builders on a synthetic 3-match season — structural markers,
//     engine-verbatim figure probing, byte-identical double-run
//     (determinism), deep-compare purity of the engine outputs, and the
//     injected-parameter laws (profileAvailable both ways, engineAvailable
//     false → the not-loaded note, rfError → the error note, RF null → the
//     unavailable note);
//   - the decomposition itself: renderer.js keeps only the thin same-name
//     delegates (+ the state-reading selection wrapper); index.html loads
//     season-view.js after recent-form.js and before renderer.js.
//
// Run:  node tests/season-view-check.js   (from the pitchlog root)

'use strict';

const path = require('path');
const fs = require('fs');

// --- module under test (dead-model law: missing module → honest failures)
let SV = null;
try { SV = require(path.join(__dirname, '..', 'src', 'season-view.js')); } catch (e) { SV = null; }
const MD = SV || {};
function present(name) { return typeof MD[name] === 'function'; }
// call(): every module check goes through here so a dead model FAILS
// (never crashes, never vacuously passes).
function call(name, ...args) {
  if (!present(name)) return { __dead: true };
  try { return MD[name].apply(null, args); } catch (e) { return { __thrown: e && e.message ? e.message : String(e) }; }
}

// --- REAL engines (fixture authority — preconditions, not under test)
let PSE = null; let RFM = null;
try {
  PSE = require(path.join(__dirname, '..', 'src', 'player-season.js'));
  RFM = require(path.join(__dirname, '..', 'src', 'recent-form.js'));
} catch (e) {
  console.error('fixture broken: real engines failed to load — ' + (e && e.message ? e.message : String(e)));
  process.exit(2);
}

const rendererSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer.js'), 'utf-8');
const indexSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf-8');

let pass = 0; let fail = 0; const failures = [];
function ok(label, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(label + (detail ? ' — ' + detail : '')); }
}
function eq(label, actual, expected) {
  const a = JSON.stringify(actual); const e = JSON.stringify(expected);
  ok(label, a === e, 'actual=' + a + ' expected=' + e);
}
function section(name) { console.log('\n---- ' + name + ' ----'); }
function finish() {
  console.log('\n---- season-view check: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) { failures.forEach((f) => console.log('  FAIL: ' + f)); }
  process.exit(fail ? 1 : 0);
}

// ===========================================================================
section('S0 — module surface contract');
// ===========================================================================

eq('S0.1 SPEC', MD.SPEC || null, 'PitchLog-SEASON-VIEW-v1.0');
ok('S0.2 VERSION is a semver-style string', typeof MD.VERSION === 'string' && /^\d+\.\d+\.\d+$/.test(MD.VERSION), String(MD.VERSION));

const FN_EXPORTS = ['escapeHtml', 'seasonMatchLabel', 'seasonQualityTag', 'seasonNum',
  'seasonPct', 'p0minutesBasis', 'buildSeasonDataHtml',
  'rfNum', 'rfMinutesFromSeconds', 'rfPctEnv', 'rfPer90Cell', 'rfDiffCell',
  'rfPctDiffCell', 'rfClassCell', 'rfTolCell', 'rfSampleCell', 'rfWindowKeys',
  'rfWindowLabel', 'rfReasonCounts', 'rfExcludedRecordsSummary',
  'rfExcludedMatchesSummary', 'rfComparisonRow', 'rfComparisonRows',
  'rfComparisonTable', 'rfSelectedPlayerIdOf', 'buildRecentFormSectionHtml',
  'buildRecentFormPlayerDetailHtml', 'buildRecentFormTeamHtml', 'buildRecentFormDqHtml'];
FN_EXPORTS.forEach((n, i) => ok('S0.' + (3 + i) + ' export ' + n + ' is a function', present(n)));

const DICT_EXPORTS = ['RF_METRIC_LABELS', 'RF_UI_COUNT_KEYS', 'RF_UI_PER90_KEYS',
  'RF_UI_AVG_KEYS', 'RF_UI_TEAM_KEYS', 'RF_UI_WW_KEYS', 'RF_PERIODS',
  'RF_SCORE_STATES', 'RF_THIRDS'];
DICT_EXPORTS.forEach((n, i) => ok('S0.' + (3 + FN_EXPORTS.length + i) + ' export ' + n + ' is an array/object', MD[n] !== null && MD[n] !== undefined && typeof MD[n] === 'object', typeof MD[n]));
eq('S0.40 RF_PERIODS is the six-period vocabulary', MD.RF_PERIODS || null, ['1H', '2H', 'ET1', 'ET2', 'Non-play', 'Unknown']);
eq('S0.41 RF_SCORE_STATES is the three-state vocabulary', MD.RF_SCORE_STATES || null, ['WINNING', 'DRAW', 'LOSING']);
eq('S0.42 RF_THIRDS is the three-zone vocabulary', MD.RF_THIRDS || null, ['Defensive third', 'Middle third', 'Attacking third']);
ok('S0.43 RF_UI_COUNT_KEYS carries the 19 count metrics', Array.isArray(MD.RF_UI_COUNT_KEYS) && MD.RF_UI_COUNT_KEYS.length === 19, String(MD.RF_UI_COUNT_KEYS && MD.RF_UI_COUNT_KEYS.length));
ok('S0.44 RF_UI_PER90_KEYS carries the 15 per-90 metrics', Array.isArray(MD.RF_UI_PER90_KEYS) && MD.RF_UI_PER90_KEYS.length === 15, String(MD.RF_UI_PER90_KEYS && MD.RF_UI_PER90_KEYS.length));
eq('S0.45 RF_UI_AVG_KEYS is the five-average subset', MD.RF_UI_AVG_KEYS || null, ['events', 'goals', 'passes', 'recoveries', 'turnovers']);
ok('S0.46 RF_METRIC_LABELS maps the core keys', MD.RF_METRIC_LABELS && MD.RF_METRIC_LABELS.goals === 'Goals' && MD.RF_METRIC_LABELS.passSuccess === 'Pass success (pooled)', JSON.stringify(MD.RF_METRIC_LABELS && MD.RF_METRIC_LABELS.goals));

// ===========================================================================
section('ESC — pure escapeHtml, output-equivalent to the DOM original');
// ===========================================================================

const { JSDOM } = (() => {
  const jsdomDir = process.env.JSDOM_PATH
    ? process.env.JSDOM_PATH
    : path.join(__dirname, '.jsdom-scratch', 'node_modules');
  return require(path.join(jsdomDir, 'jsdom'));
})();
const escDom = new JSDOM('<!DOCTYPE html><body></body>');
function domEscape(v) {
  const div = escDom.window.document.createElement('div');
  div.textContent = v;
  return div.innerHTML;
}
// The renderer's DOM original (src/renderer.js escapeHtml) semantics:
// null/undefined → '', everything else via textContent → innerHTML
// (& < > escaped; quotes never).
const ESC_BATTERY = [
  ['plain', 'Season data'],
  ['amp', 'Goals & shots'],
  ['lt', 'a < b'],
  ['gt', 'x > y'],
  ['both', '<script>alert("z")</script>'],
  ['quote-not-escaped', 'say "hi" & \'bye\''],
  ['number', 42],
  ['zero', 0],
  ['negative', -7.5],
  ['null', null],
  ['undefined', undefined],
  ['empty', ''],
  ['unicode', 'Bete — Testafyé'],
  ['emoji-adjacent', 'goal ⚽ 90+2']
];
ESC_BATTERY.forEach(([name, val], i) => {
  const mine = call('escapeHtml', val);
  ok('ESC.' + (i + 1) + ' escapeHtml(' + name + ') matches the DOM original',
    typeof mine === 'string' && mine === domEscape(val), 'module=' + JSON.stringify(mine) + ' dom=' + JSON.stringify(domEscape(val)));
});

// ===========================================================================
section('LBL — seasonMatchLabel leaf oracles');
// ===========================================================================

eq('LBL.1 no details at all', call('seasonMatchLabel', { matchInfo: {} }), '(Match with no details set)');
eq('LBL.2 null matchInfo', call('seasonMatchLabel', { matchInfo: null }), '(Match with no details set)');
eq('LBL.3 opponent only', call('seasonMatchLabel', { matchInfo: { opponent: 'Riverside' } }), 'vs Riverside');
eq('LBL.4 home/away only (home)', call('seasonMatchLabel', { matchInfo: { homeAway: 'home' } }), 'Home');
eq('LBL.5 home/away only (neutral)', call('seasonMatchLabel', { matchInfo: { homeAway: 'n' } }), 'Neutral');
eq('LBL.6 score only', call('seasonMatchLabel', { matchInfo: { ourScore: '2', opponentScore: '1' } }), '2–1');
eq('LBL.7 empty-string scores never render', call('seasonMatchLabel', { matchInfo: { ourScore: '', opponentScore: '' } }), '(Match with no details set)');
eq('LBL.8 date only', call('seasonMatchLabel', { matchInfo: { date: '2026-09-12' } }), '2026-09-12');
eq('LBL.9 the full ordered join', call('seasonMatchLabel', { matchInfo: { opponent: 'Riverside', homeAway: 'away', ourScore: '0', opponentScore: '0', date: '2026-09-12' } }), 'vs Riverside · Away · 0–0 · 2026-09-12');
eq('LBL.10 partial score (one side) never renders the pair', call('seasonMatchLabel', { matchInfo: { ourScore: '3', opponentScore: null } }), '(Match with no details set)');

// ===========================================================================
section('FMT — season + rf formatter oracles (null is never 0)');
// ===========================================================================

eq('FMT.1 seasonNum(null)', call('seasonNum', null), '—');
eq('FMT.2 seasonNum(undefined)', call('seasonNum', undefined), '—');
eq('FMT.3 seasonNum(0) stays 0', call('seasonNum', 0), '0');
eq('FMT.4 seasonNum(17)', call('seasonNum', 17), '17');
eq('FMT.5 seasonPct(null env)', call('seasonPct', null), '—');
eq('FMT.6 seasonPct(null value)', call('seasonPct', { value: null }), '—');
eq('FMT.7 seasonPct(81)', call('seasonPct', { value: 81 }), '81%');
eq('FMT.8 seasonPct(0) stays 0%', call('seasonPct', { value: 0 }), '0%');
eq('FMT.9 seasonQualityTag RELIABLE', call('seasonQualityTag', 'RELIABLE'), '<span class="sn-qual sn-qual-reliable">reliable</span>');
eq('FMT.10 seasonQualityTag MIXED', call('seasonQualityTag', 'MIXED'), '<span class="sn-qual sn-qual-mixed">mixed</span>');
eq('FMT.11 seasonQualityTag ESTIMATED', call('seasonQualityTag', 'ESTIMATED'), '<span class="sn-qual sn-qual-estimated">estimated</span>');
eq('FMT.12 seasonQualityTag UNAVAILABLE (and anything else)', call('seasonQualityTag', 'UNAVAILABLE'), '<span class="sn-qual sn-qual-unavailable">unavailable</span>');
eq('FMT.13 p0minutesBasis uses the protocol basis when present', call('p0minutesBasis', { protocol: { minutesStandards: { basis: 'recorded participation boundaries' } } }), 'recorded participation boundaries');
eq('FMT.14 p0minutesBasis falls back to the gated-estimates sentence', call('p0minutesBasis', { protocol: null }), 'gated estimates from recorded participation boundaries; never official minutes.');

eq('FMT.20 rfNum(null)', call('rfNum', null), '—');
eq('FMT.21 rfNum(0) stays 0', call('rfNum', 0), '0');
eq('FMT.22 rfNum(9)', call('rfNum', 9), '9');
eq('FMT.23 rfMinutesFromSeconds(null)', call('rfMinutesFromSeconds', null), '—');
eq('FMT.24 rfMinutesFromSeconds(3600) rounds to 60', call('rfMinutesFromSeconds', 3600), '60');
eq('FMT.25 rfMinutesFromSeconds(5410) rounds to 90', call('rfMinutesFromSeconds', 5410), '90');
eq('FMT.26 rfPctEnv(null env)', call('rfPctEnv', null), '—');
eq('FMT.27 rfPctEnv(null value)', call('rfPctEnv', { value: null, num: 0, den: 5 }), '—');
eq('FMT.28 rfPctEnv full envelope', call('rfPctEnv', { value: 75, num: 15, den: 20 }), '75% (15/20)');
eq('FMT.29 rfPer90Cell(null metric)', call('rfPer90Cell', null), '<span class="rf-na">N/A — insufficient reliable minutes</span>');
eq('FMT.30 rfPer90Cell(null value)', call('rfPer90Cell', { value: null }), '<span class="rf-na">N/A — insufficient reliable minutes</span>');
eq('FMT.31 rfPer90Cell(2.5)', call('rfPer90Cell', { value: 2.5 }), '2.5');
eq('FMT.32 rfDiffCell(null)', call('rfDiffCell', null), '—');
eq('FMT.33 rfDiffCell(+3)', call('rfDiffCell', { absoluteDifference: 3 }), '+3');
eq('FMT.34 rfDiffCell(-3) keeps the minus', call('rfDiffCell', { absoluteDifference: -3 }), '-3');
eq('FMT.35 rfDiffCell(0) no sign', call('rfDiffCell', { absoluteDifference: 0 }), '0');
eq('FMT.36 rfPctDiffCell(+12 FIXED_5PP-independent)', call('rfPctDiffCell', { percentageDifference: 12 }), '+12%');
eq('FMT.37 rfPctDiffCell(-4)', call('rfPctDiffCell', { percentageDifference: -4 }), '-4%');
eq('FMT.38 rfPctDiffCell(null)', call('rfPctDiffCell', { percentageDifference: null }), '—');
eq('FMT.39 rfClassCell plain', call('rfClassCell', { classification: 'HIGHER' }), '<span class="rf-class">HIGHER</span>');
ok('FMT.40 rfClassCell with reason (escaped)', call('rfClassCell', { classification: 'WITHIN-TOLERANCE', reason: 'within ±5pp band' })
  === '<span class="rf-class">WITHIN-TOLERANCE</span> <span class="rf-reason">(within ±5pp band)</span>', String(call('rfClassCell', { classification: 'WITHIN-TOLERANCE', reason: 'within ±5pp band' })));
eq('FMT.41 rfClassCell null', call('rfClassCell', null), '—');
eq('FMT.42 rfTolCell plain (per-count tolerance, no suffix)', call('rfTolCell', { tolerance: 2 }), '±2');
eq('FMT.43 rfTolCell FIXED_5PP gains the pp suffix', call('rfTolCell', { tolerance: 5, toleranceRule: 'FIXED_5PP' }), '±5 pp');
eq('FMT.44 rfTolCell null', call('rfTolCell', null), '—');
eq('FMT.45 rfSampleCell', call('rfSampleCell', { recentSample: 5, baselineSample: 12 }), '5 / 12');
eq('FMT.46 rfSampleCell(null) — both dash', call('rfSampleCell', null), '—');
eq('FMT.47 rfSampleCell(null arms) dash each', call('rfSampleCell', { recentSample: null, baselineSample: null }), '— / —');
eq('FMT.48 rfWindowLabel', call('rfWindowLabel', '5'), 'Last 5');
eq('FMT.49 rfWindowKeys default when no echo', call('rfWindowKeys', { input: {} }), ['3', '5', '10']);
eq('FMT.50 rfWindowKeys echoes the engine options', call('rfWindowKeys', { input: { optionsEcho: { windows: [4, 9] } } }), ['4', '9']);
eq('FMT.51 rfReasonCounts sorts and multiplies', call('rfReasonCounts', [{ reason: 'B' }, { reason: 'A' }, { reason: 'B' }]), 'A, B ×2');
eq('FMT.52 rfReasonCounts null list is empty string', call('rfReasonCounts', null), '');
eq('FMT.53 rfReasonCounts UNKNOWN fallback', call('rfReasonCounts', [{}, { reason: 'X' }]), 'UNKNOWN, X');
eq('FMT.54 rfExcludedRecordsSummary empty → dash', call('rfExcludedRecordsSummary', { excludedRecords: [] }), '—');
eq('FMT.55 rfExcludedRecordsSummary reasons joined', call('rfExcludedRecordsSummary', { excludedRecords: [{ reason: 'UNUSED_SUB' }, { reason: 'UNUSED_SUB' }] }), 'UNUSED_SUB ×2');
eq('FMT.56 rfExcludedMatchesSummary empty → dash', call('rfExcludedMatchesSummary', { excludedMatches: [] }), '—');
eq('FMT.57 rfExcludedMatchesSummary reasons joined', call('rfExcludedMatchesSummary', { excludedMatches: [{ reason: 'NO_RESULT' }, { reason: 'X1' }] }), 'NO_RESULT, X1');

// ===========================================================================
section('RFSEL — rfSelectedPlayerIdOf(RF, storedPlayerId) selection law');
// ===========================================================================

const SEL_RF = { playerOrder: ['p1', 'p2', 'p3'] };
eq('RFSEL.1 stored valid selection wins', call('rfSelectedPlayerIdOf', SEL_RF, 'p2'), 'p2');
eq('RFSEL.2 stale stored selection falls back to first', call('rfSelectedPlayerIdOf', SEL_RF, 'gone'), 'p1');
eq('RFSEL.3 null stored selection falls back to first', call('rfSelectedPlayerIdOf', SEL_RF, null), 'p1');
eq('RFSEL.4 empty playerOrder yields null', call('rfSelectedPlayerIdOf', { playerOrder: [] }, 'p1'), null);
eq('RFSEL.5 null stored + empty order yields null', call('rfSelectedPlayerIdOf', { playerOrder: [] }, null), null);

// ===========================================================================
section('CMP — comparison row/table builders (engine comparison objects)');
// ===========================================================================

const CMP_COUNT = (MD.RF_UI_COUNT_KEYS || []);
const CMP_PER90 = (MD.RF_UI_PER90_KEYS || []);
function cmpObj(diff) {
  return Object.assign({ recentValue: 30, baselineValue: 90, absoluteDifference: -60,
    percentageDifference: -67, classification: 'LOWER', reason: 'beyond tolerance',
    tolerance: 2, recentSample: 3, baselineSample: 9, recentNum: 1, recentDen: 2,
    baselineNum: 3, baselineDen: 4 }, diff || {});
}
const CMP_A = {
  counts: {}, percentages: { passSuccess: cmpObj(), pressWinRatio: cmpObj(), locatedShare: cmpObj() }, per90: {}
};
CMP_COUNT.forEach((k) => { CMP_A.counts[k] = cmpObj(); });
CMP_PER90.forEach((k) => { CMP_A.per90[k] = cmpObj({ recentValue: 1.5, baselineValue: 2.5 }); });
const rowA = call('rfComparisonRow', 'Events', cmpObj(), 'count');
ok('CMP.1 count row shape (8 cells, LOWER + reason, -60, ±2, 3 / 9)',
  typeof rowA === 'string'
  && rowA.startsWith('<tr><td>Events</td>')
  && rowA.includes('>-60</td>')
  && rowA.includes('>-67%</td>')
  && rowA.includes('<span class="rf-class">LOWER</span>')
  && rowA.includes('(beyond tolerance)')
  && rowA.includes('>±2</td>')
  && rowA.includes('>3 / 9</td>')
  && (rowA.match(/<td>/g) || []).length === 8, String(rowA).slice(0, 120));
const pctC = { recentValue: 80, recentNum: 16, recentDen: 20, baselineValue: 70, baselineNum: 70, baselineDen: 100, absoluteDifference: 10, percentageDifference: 14, classification: 'WITHIN-TOLERANCE', tolerance: 5, toleranceRule: 'FIXED_5PP', recentSample: 3, baselineSample: 9 };
const rowPct = call('rfComparisonRow', 'Pass success', pctC, 'pct');
ok('CMP.2 pct row renders envelopes + FIXED_5PP suffix',
  typeof rowPct === 'string'
  && rowPct.includes('80% (16/20)</td>')
  && rowPct.includes('70% (70/100)</td>')
  && rowPct.includes('±5 pp</td>'), String(rowPct).slice(0, 160));
const per90C = { recentValue: null, baselineValue: 1.2, absoluteDifference: null, percentageDifference: null, classification: 'INCONCLUSIVE', reason: null, tolerance: null, recentSample: 3, baselineSample: 9 };
const rowP90 = call('rfComparisonRow', 'Goals/90', per90C, 'per90');
ok('CMP.3 per90 null renders the N/A label, baseline still shown',
  typeof rowP90 === 'string'
  && rowP90.includes('<span class="rf-na">N/A — insufficient reliable minutes</span>')
  && rowP90.includes('>1.2</td>')
  && rowP90.includes('INCONCLUSIVE'), String(rowP90).slice(0, 160));
const rowsAll = call('rfComparisonRows', CMP_A);
const rowsExpected = CMP_COUNT.length + 3 + CMP_PER90.length;
ok('CMP.4 rfComparisonRows walks count + pct + per90 key sets',
  typeof rowsAll === 'string' && rowsAll.includes('>Events</td>') && rowsAll.includes('>Passes</td>')
  && rowsAll.includes('>Pass success (pooled)</td>') && rowsAll.includes('>Recoveries/90</td>')
  && (rowsAll.match(/<tr>/g) || []).length === rowsExpected,
  'rows=' + (typeof rowsAll === 'string' && rowsAll.match(/<tr>/g) ? rowsAll.match(/<tr>/g).length + ' of ' + rowsExpected : 'dead'));
const tblEmpty = call('rfComparisonTable', null);
ok('CMP.5 rfComparisonTable(null) renders the no-data row',
  typeof tblEmpty === 'string' && tblEmpty.includes('No comparison data.'), String(tblEmpty).slice(0, 80));
const tbl = call('rfComparisonTable', CMP_A);
ok('CMP.6 rfComparisonTable carries the 8-column header',
  typeof tbl === 'string' && tbl.includes('<th>Metric</th>') && tbl.includes('<th>Sample Size (recent / baseline)</th>') && tbl.includes('<th>Tolerance</th>'), '');

// ===========================================================================
// Fixture — a synthetic 3-match season through the REAL engines
// ===========================================================================

const SQUAD = [
  { id: 'p1', number: '1', name: 'G. Tesfaye' },
  { id: 'p2', number: '2', name: 'B. Worku' },
  { id: 'p3', number: '3', name: 'A. Haile' },
  { id: 'p4', number: '4', name: 'T. Girma' },
  { id: 'p5', number: '5', name: 'K. Alemu' },
  { id: 'p6', number: '6', name: 'N. Desalegn' },
  { id: 'p7', number: '7', name: 'L. Mengistu' },
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p9', number: '9', name: 'S. Bekele' },
  { id: 'p10', number: '10', name: 'D. Bekele' },
  { id: 'p11', number: '11', name: 'R. Kebede' },
  { id: 'p12', number: '12', name: 'S. Chala' },
  { id: 'p13', number: '13', name: 'O. Tadesse' },
  { id: 'p14', number: '14', name: 'Y. Fikru' }
];
const XI_TEMPLATE = ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'CM', 'CM', 'RW', 'ST', 'LW'];
const XI_IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p8', 'p10', 'p11', 'p9', 'p7'];
function startingXI(replaceAt) {
  return XI_TEMPLATE.map((position, i) => ({
    position, playerId: (replaceAt && replaceAt[i]) || XI_IDS[i]
  }));
}
let eventSeq = 1;
function ev(spec) {
  const base = {
    id: eventSeq++, time: spec.time, videoTime: spec.time, matchTime: spec.time,
    matchSeconds: spec.time, officialMinute: Math.ceil(spec.time / 60),
    second: Math.floor(spec.time) % 60, period: spec.period || '1H',
    label: spec.label, subtype: spec.subtype ?? null, qualifiers: spec.qualifiers || {},
    location: spec.location ?? null, playerId: spec.playerId ?? null,
    playerOffId: spec.playerOffId ?? null, playerOnId: spec.playerOnId ?? null,
    side: spec.team === 'our' ? 'for' : (spec.team === 'opponent' ? 'against' : null),
    team: spec.team ?? null, sequenceId: null,
    scoreForBefore: spec.sfb ?? 0, scoreAgainstBefore: spec.sab ?? 0,
    scoreForAfter: spec.sfa ?? null, scoreAgainstAfter: spec.saa ?? null,
    isInterval: spec.isInterval === true, startTime: spec.startTime ?? null, endTime: spec.endTime ?? null
  };
  return Object.assign(base, spec.extra || {});
}
function goal(time, team, sfb, sab, sfa, saa, playerId, period) {
  return ev({ time, period: period || '1H', label: 'Goal', team, sfb, sab, sfa, saa, playerId: playerId || null });
}
function sub(time, offId, onId) {
  return ev({ time, period: '2H', label: 'Sub', playerOffId: offId, playerOnId: onId, team: 'our' });
}
function ftClock(baseSeconds) {
  return {
    clockStartedAt: null, clockBaseSeconds: baseSeconds, clockRunning: false,
    period: 'FT', scoreFor: 2, scoreAgainst: 1, videoSyncOffset: 0,
    selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1
  };
}
function mkSession(opts) {
  const squad = SQUAD.map((p) => (
    opts.nameOverride && opts.nameOverride[p.id] ? { ...p, name: opts.nameOverride[p.id] } : p
  ));
  return {
    sourceFile: opts.sourceFile || ('/f' + opts.n + '.json'),
    __savedAt: opts.savedAt || ('2026-09-' + String(opts.n).padStart(2, '0') + 'T20:00:00Z'),
    __schemaVersion: 3, videoPath: null, tags: [], events: opts.events, squad,
    matchInfo: {
      competition: 'League', date: opts.date, opponent: 'Opponent ' + opts.n, venue: 'V',
      homeAway: 'home', ourScore: opts.manual ? opts.manual[0] : '', opponentScore: opts.manual ? opts.manual[1] : '',
      formation: '4-3-3', startingXI: startingXI(opts.xiReplace || null)
    },
    matchClock: opts.clock || ftClock(5400)
  };
}

// Match 1 (2-1 W): p9 scores 2 (one head), opponent 1.
const M1_EVENTS = [
  goal(600, 'our', 0, 0, 1, 0, 'p9'),
  goal(1500, 'our', 1, 0, 2, 0, 'p9'),
  goal(2400, 'opponent', 2, 0, 2, 1, null),
  ev({ time: 700, label: 'Shot', team: 'our', playerId: 'p11', subtype: 'On target' }),
  ev({ time: 800, label: 'Pass', team: 'our', playerId: 'p8', subtype: 'Completed', location: { x: 0.4, y: 0.5, zone: 'M' } }),
  ev({ time: 900, label: 'Pass', team: 'our', playerId: 'p8', subtype: 'Completed', location: { x: 0.6, y: 0.5, zone: 'A' } }),
  ev({ time: 950, label: 'Pass', team: 'our', playerId: 'p8', subtype: 'Inaccurate', location: { x: 0.5, y: 0.6, zone: 'M' } }),
  sub(3000, 'p8', 'p13')
];
// Match 2 (0-0 D): nobody scores; p9 shoots twice.
const M2_EVENTS = [
  ev({ time: 1200, label: 'Shot', team: 'our', playerId: 'p9', subtype: 'Off target' }),
  ev({ time: 2600, label: 'Shot', team: 'our', playerId: 'p9', subtype: 'On target' }),
  ev({ time: 1500, label: 'Recovery', team: 'our', playerId: 'p5' })
];
// Match 3 (1-2 L): p9 scores; opponent 2; p9 also a Press.
const M3_EVENTS = [
  goal(2000, 'our', 0, 1, 1, 1, 'p9', '2H'),
  goal(1000, 'opponent', 0, 0, 0, 1, null),
  goal(2800, 'opponent', 1, 1, 1, 2, null, '2H'),
  ev({ time: 3000, label: 'Press', team: 'our', playerId: 'p9' })
];

const SESSIONS = [
  mkSession({ n: 1, date: '2026-09-05', events: M1_EVENTS, manual: [2, 1], savedAt: '2026-09-05T20:00:00Z' }),
  mkSession({ n: 2, date: '2026-09-12', events: M2_EVENTS, manual: [0, 0], clock: ftClock(5400) }),
  mkSession({ n: 3, date: '2026-09-19', events: M3_EVENTS, manual: [1, 2], savedAt: '2026-09-19T20:00:00Z' })
];

let PS = null; let RF = null;
try {
  PS = PSE.computeSeason(SESSIONS);
  RF = RFM.computeRecentForm(PS, {});
} catch (e) {
  console.error('fixture broken: real engine pipeline failed — ' + (e && e.message ? e.message : String(e)));
  process.exit(2);
}
function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

// ===========================================================================
section('PSD — buildSeasonDataHtml over the REAL computeSeason output');
// ===========================================================================

const PS1 = call('buildSeasonDataHtml', PS, true);
ok('PSD.1 renders a string', typeof PS1 === 'string' && PS1.length > 500, typeof PS1);
ok('PSD.2 coverage header carries the engine count', typeof PS1 === 'string' && PS1.includes('Season data — 3 matches (recorded)'), typeof PS1 === 'string' ? PS1.slice(0, 80) : 'dead');
ok('PSD.3 coverage line (3 loaded · 3 unique)', typeof PS1 === 'string' && PS1.includes('Matches in database: 3 · Unique: 3'), '');
ok('PSD.4 the [R]/[D]/[U] legend prints', typeof PS1 === 'string' && PS1.includes('<b>[R]</b> RECORDED') && PS1.includes('<b>[D]</b> DERIVED') && PS1.includes('<b>[U]/—</b>'), '');
ok('PSD.5 team season header', typeof PS1 === 'string' && PS1.includes('Team season data'), '');
const T = PS.teamSeason;
ok('PSD.6 team W/D/L engine-verbatim (1/1/1)', typeof PS1 === 'string'
  && PS1.includes('>' + T.matches + '</td>') && PS1.includes('>' + T.wins + '</td>')
  && PS1.includes('>' + T.draws + '</td>') && PS1.includes('>' + T.losses + '</td>')
  && T.matches === 3 && T.wins === 1 && T.draws === 1 && T.losses === 1, 'T=' + JSON.stringify({ m: T.matches, w: T.wins, d: T.draws, l: T.losses }));
ok('PSD.7 goals for/against engine-verbatim (3/3)', typeof PS1 === 'string' && PS1.includes('>' + T.goalsFor + '</td>') && PS1.includes('>' + T.goalsAgainst + '</td>') && T.goalsFor === 3 && T.goalsAgainst === 3, '');
ok('PSD.8 player season header', typeof PS1 === 'string' && PS1.includes('Player season data (tagged events)'), '');
const P9 = PS.players['p9'];
ok('PSD.9 p9 row: engine-verbatim goals + shots + apps', typeof PS1 === 'string'
  && PS1.includes('>' + P9.totals.goals + '</td>') && PS1.includes('>' + P9.totals.shots + '</td>')
  && PS1.includes('>' + P9.appearances + '</td>')
  && P9.totals.goals === 3 && P9.totals.shots === 2 && P9.appearances === 3, 'p9=' + JSON.stringify({ g: P9.totals.goals, s: P9.totals.shots, a: P9.appearances }));
ok('PSD.10 p9 name + number cell', typeof PS1 === 'string' && PS1.includes('S. Bekele (9)'), '');
ok('PSD.11 playerId title attribute (the identity disclosure)', typeof PS1 === 'string' && PS1.includes('title="p9"'), '');
ok('PSD.12 profileAvailable=true renders the profile button', typeof PS1 === 'string' && PS1.includes('class="sn-player-link"') && PS1.includes('data-player-id="p9"'), '');
const PS0 = call('buildSeasonDataHtml', PS, false);
ok('PSD.13 profileAvailable=false renders plain text (no dead click)', typeof PS0 === 'string' && !PS0.includes('sn-player-link') && PS0.includes('S. Bekele (9)'), '');
ok('PSD.14 both capability modes render identical totals', typeof PS0 === 'string' && PS0.includes('>' + P9.totals.goals + '</td>'), '');
ok('PSD.15 minutes basis sentence from the protocol', typeof PS1 === 'string' && PS1.includes('Minutes are ' + MD.p0minutesBasis(PS)), '');
ok('PSD.16 data-quality section prints', typeof PS1 === 'string' && PS1.includes('Data quality') && PS1.includes('Minutes quality across player-match records'), '');
ok('PSD.17 engine footer (version + spec + determinism claim)', typeof PS1 === 'string'
  && PS1.includes('Player &amp; Season Data Engine ' + PS.engine.version)
  && PS1.includes('spec ' + MD.escapeHtml(PS.spec)), '');
const PS_DET_1 = call('buildSeasonDataHtml', deepClone(PS), true);
ok('PSD.18 deterministic — byte-identical rerun', present('buildSeasonDataHtml') && PS_DET_1 === PS1, PS_DET_1 === PS1 ? '' : 'lengths ' + (PS_DET_1 || '').length + ' vs ' + (PS1 || '').length);
const PS_SNAPSHOT = deepClone(PS);
call('buildSeasonDataHtml', PS, true);
ok('PSD.19 purity — the PS object is never mutated', present('buildSeasonDataHtml') && JSON.stringify(PS) === JSON.stringify(PS_SNAPSHOT), '');
const hostileOut = call('buildSeasonDataHtml', (() => {
  const hostile = deepClone(PS);
  hostile.players[hostile.playerOrder[0]].name = '<b>&script</b>';
  return hostile;
})(), false);
ok('PSD.20 hostile name is escaped, never raw', typeof hostileOut === 'string' && hostileOut.includes('&lt;b&gt;&amp;script&lt;/b&gt;'), typeof hostileOut === 'string' ? '' : 'dead');

// ===========================================================================
section('RFD — the Recent Form builders over the REAL computeRecentForm output');
// ===========================================================================

const RF_SNAPSHOT = deepClone(RF);
const secFull = call('buildRecentFormSectionHtml', RF, true, null, null);
ok('RFD.1 renders a string', typeof secFull === 'string' && secFull.length > 500, typeof secFull);
ok('RFD.2 section header + windows note', typeof secFull === 'string' && secFull.includes('Recent Form — recent activity windows') && secFull.includes('windows use actual appearances and are never padded'), '');
ok('RFD.3 input coverage line engine-verbatim', typeof secFull === 'string' && secFull.includes('Recent Form input: ' + RF.input.orderedMatchCount + ' ordered match(es)'), '');
ok('RFD.4 the player picker renders (id + options)', typeof secFull === 'string' && secFull.includes('id="rfPlayerSelect"') && secFull.includes('id="rfPlayerDetail"'), '');
const FIRST_PID = RF.playerOrder[0];
ok('RFD.5 selected player marked in the options', typeof secFull === 'string' && secFull.includes(' value="' + FIRST_PID + '" selected'), typeof secFull === 'string' && secFull.includes('selected') ? 'first=' + FIRST_PID : 'no selected attr');
const staleSel = call('buildRecentFormSectionHtml', RF, true, 'gone-player', null);
ok('RFD.6 a stale stored selection falls back to the first player', typeof staleSel === 'string' && staleSel.includes(' value="' + FIRST_PID + '" selected'), typeof staleSel === 'string' ? '' : 'dead');
ok('RFD.7 team Recent Form block', typeof secFull === 'string' && secFull.includes('Team Recent Form — completed matches'), '');
ok('RFD.8 top-level data-quality block', typeof secFull === 'string' && secFull.includes('Recent Form data quality') && secFull.includes('Propagated flags'), '');
ok('RFD.9 engine footer (version + spec + consumed engine)', typeof secFull === 'string'
  && secFull.includes('Recent Form Engine ' + RF.engine.version) && secFull.includes('spec ' + RF.engine.spec)
  && secFull.includes('consumes Player &amp; Season Data Engine'), '');
const secNoEngine = call('buildRecentFormSectionHtml', RF, false, null, null);
ok('RFD.10 engineAvailable=false → the not-loaded note', typeof secNoEngine === 'string' && secNoEngine.includes('Recent Form engine not loaded (src/recent-form.js).') && !secNoEngine.includes('recent activity windows'), '');
const secErr = call('buildRecentFormSectionHtml', RF, true, null, new Error('boom: window overflow'));
ok('RFD.11 rfError → the engine-error note (message escaped)', typeof secErr === 'string' && secErr.includes('Recent Form engine error: boom: window overflow'), '');
const secNull = call('buildRecentFormSectionHtml', null, true, null, null);
ok('RFD.12 RF=null → the unavailable note (never throws)', typeof secNull === 'string' && secNull.includes('Recent Form engine output unavailable for the loaded matches.'), '');
const detAgain = call('buildRecentFormSectionHtml', deepClone(RF), true, null, null);
ok('RFD.13 deterministic — byte-identical rerun', present('buildRecentFormSectionHtml') && detAgain === secFull, '');
ok('RFD.14 purity — the RF object is never mutated', present('buildRecentFormSectionHtml') && JSON.stringify(RF) === JSON.stringify(RF_SNAPSHOT), '');

const selPid = MD.rfSelectedPlayerIdOf ? MD.rfSelectedPlayerIdOf(RF, null) : null;
const PRF = selPid ? RF.players[selPid] : null;
const detail = call('buildRecentFormPlayerDetailHtml', RF, PRF);
ok('RFD.20 player detail renders (identity line)', typeof detail === 'string' && detail.includes('appearances in season: ' + (PRF && PRF.appearancesTotal)), String(selPid));
ok('RFD.21 window sample-size block', typeof detail === 'string' && detail.includes('Window sample sizes') && detail.includes('Last 3'), '');
ok('RFD.22 Recent Activity totals block', typeof detail === 'string' && detail.includes('Recent Activity — tagged totals per window [R]'), '');
ok('RFD.23 pooled percentages block (num/den shown)', typeof detail === 'string' && detail.includes('Pooled percentages [D]') && (detail.match(/\(\d+\/\d+\)/g) || []).length >= 3, '');
const P90_BASIS = PRF && PRF.windows['3'] && PRF.windows['3'].per90 && PRF.windows['3'].per90.basis;
ok('RFD.24 per-90 + reliability blocks (engine basis verbatim or the fallback law)', typeof detail === 'string'
  && detail.includes('Per-90 metrics [D]') && detail.includes('Per-90 reliability')
  && (detail.includes(String(P90_BASIS)) || detail.includes('reliable minutes only')), String(P90_BASIS).slice(0, 60));
ok('RFD.25 period information block', typeof detail === 'string' && detail.includes('Period information [R]') && detail.includes('Non-play'), '');
ok('RFD.26 game-state block (suppression surfaced)', typeof detail === 'string' && detail.includes('Game state [R]') && detail.includes('WINNING'), '');
ok('RFD.27 spatial thirds block', typeof detail === 'string' && detail.includes('Located events per third') && detail.includes('Defensive third'), '');
ok('RFD.28 Observed Change vs Season Baseline table (selected window from the engine)', typeof detail === 'string' && detail.includes('Observed Change — Last ' + RF.input.selectedWindow + ' vs Season Baseline [D]') && detail.includes('Season Baseline = the full-season record'), '');
ok('RFD.29 Recent 5 vs Previous 5 block', typeof detail === 'string' && detail.includes('Recent 5 vs Previous 5 [D]') && (detail.includes('at least 10 valid appearances') || detail.includes('Eligibility: COMPARISON')), '');
ok('RFD.30 Observed Variability block', typeof detail === 'string' && detail.includes('Observed Variability') && detail.includes('min / max / range / mean / median only'), '');
ok('RFD.31 With / Without block', typeof detail === 'string' && detail.includes('With / Without — team record by tagged participation'), '');
ok('RFD.32 player data-quality flags block', typeof detail === 'string' && detail.includes('Recent Form data quality — '), '');
const detAgain2 = call('buildRecentFormPlayerDetailHtml', deepClone(RF), deepClone(PRF));
ok('RFD.33 deterministic — byte-identical rerun', present('buildRecentFormPlayerDetailHtml') && detAgain2 === detail, '');

const teamHtml = call('buildRecentFormTeamHtml', RF);
ok('RFD.40 team block renders (completed-matches law)', typeof teamHtml === 'string' && teamHtml.includes('Team windows count COMPLETED matches only'), '');
ok('RFD.41 team W/D/L per window engine-verbatim', typeof teamHtml === 'string' && teamHtml.includes('>' + RF.team.windows['3'].results.wins + '</td>'), '');
ok('RFD.42 tagged activity Us/Opp table', typeof teamHtml === 'string' && teamHtml.includes('Tagged activity [R] (Us / Opp)'), '');
ok('RFD.43 possession-share NC-1 sentence', typeof teamHtml === 'string' && teamHtml.includes('not an official match possession statistic'), '');
const teamAgain = call('buildRecentFormTeamHtml', deepClone(RF));
ok('RFD.44 deterministic rerun', present('buildRecentFormTeamHtml') && teamAgain === teamHtml, '');

const dqHtml = call('buildRecentFormDqHtml', RF);
ok('RFD.50 dq block renders status + flag sentences', typeof dqHtml === 'string' && dqHtml.includes('Status: ' + RF.dataQuality.status) && dqHtml.includes('Structural flags'), '');
ok('RFD.51 dq missing-data law sentence', typeof dqHtml === 'string' && dqHtml.includes('Missing data is never converted to zero.'), '');
const dqAgain = call('buildRecentFormDqHtml', deepClone(RF));
ok('RFD.52 deterministic rerun', present('buildRecentFormDqHtml') && dqAgain === dqHtml, '');

// ===========================================================================
section('W2F — decomposition pins (renderer delegates + chain slot)');
// ===========================================================================

ok('W2F.1 renderer delegates seasonMatchLabel to window.SeasonView',
  rendererSrc.includes('window.SeasonView.seasonMatchLabel(m)'), '');
ok('W2F.2 renderer delegates buildSeasonDataHtml (injects the capability flag)',
  /function buildSeasonDataHtml\(PS\)\s*\{[\s\S]*?window\.SeasonView\.buildSeasonDataHtml\(PS,\s*playerProfileAvailable\(\)\);\s*\}/.test(rendererSrc), '');
ok('W2F.3 renderer delegates buildRecentFormSectionHtml (injects RF + capability + selection)',
  rendererSrc.includes('window.SeasonView.buildRecentFormSectionHtml('), '');
ok('W2F.4 renderer delegates buildRecentFormPlayerDetailHtml',
  rendererSrc.includes('window.SeasonView.buildRecentFormPlayerDetailHtml('), '');
ok('W2F.5 renderer delegates the selection law (state-reading wrapper)',
  rendererSrc.includes('window.SeasonView.rfSelectedPlayerIdOf('), '');
const svRefs = (rendererSrc.match(/window\.SeasonView/g) || []).length;
ok('W2F.6 exactly five window.SeasonView references in renderer (the delegate set)',
  svRefs === 5, 'refs=' + svRefs);
ok('W2F.7 the moved builder bodies are gone from renderer (no second implementation)',
  !rendererSrc.includes('Recent Form — recent activity windows')
  && !rendererSrc.includes('function rfComparisonTable(')
  && !rendererSrc.includes('Player season data (tagged events)</div>'), '');
ok('W2F.8 the Recent Form UI block marker survives in renderer (RFU-5a block integrity)',
  rendererSrc.indexOf('Recent Form UI (Phase C') !== -1
  && rendererSrc.indexOf('btnSeasonView.addEventListener') > rendererSrc.indexOf('Recent Form UI (Phase C'), '');
ok('W2F.9 renderSeasonStats stays renderer-side (the single computeRecentForm call site)',
  rendererSrc.includes('function renderSeasonStats(')
  && (rendererSrc.match(/window\.RecentFormEngine\.computeRecentForm\(/g) || []).length === 1, '');

const chain = (indexSrc.match(/<script src="([^"]+)"><\/script>/g) || []).map((s) => s.replace(/<script src="|"><\/script>/g, ''));
ok('W2F.10 index.html lists exactly one season-view.js script', chain.filter((s) => s === 'season-view.js').length === 1, chain.join(','));
const idxSV = chain.indexOf('season-view.js');
ok('W2F.11 slot law: after recent-form.js (the presented engine), before renderer.js (the consumer)',
  idxSV > chain.indexOf('recent-form.js') && idxSV < chain.indexOf('renderer.js'), 'idx=' + idxSV);
ok('W2F.12 the player-season slot law is undisturbed (RFU-2d class)',
  chain.indexOf('player-season.js') === 7, chain.slice(0, 9).join(','));

finish();
