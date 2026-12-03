#!/usr/bin/env node
// PitchLog / MatchTag — Stage 6 PER-SEQUENCE TRANSITION ATTRIBUTION suite
// =============================================================================
// tests/sequence-attribution-tests.js — RED-first per dashboard spec §10
// (V5.0). Verifies the §16.10 attribution surface end-to-end:
//
//   SA-E  ENGINE semantics — attribution present on every A.sequences row
//         (incl. zero-transition sequences); intra-sequence linkage only;
//         τ boundary (10 links / 10.5 does not; 15s family analog);
//         period-crossing inside one sequence does not link; greedy-backward
//         set semantics (two Shots after one PT → count 1); team rules
//         (opponent PT never counts; our TO links only OPPONENT shots);
//         no-sum law (§13.4 whole-match numerators ≥ per-sequence sums,
//         cross-sequence pairs counted whole-match only); determinism;
//         input purity; unsequenced pairs appear in NO attribution.
//   SA-M  MODULE model — attribution passes through buildModel into
//         sequenceDetails.byId with the always-present shape; the show rule
//         (block iff the sequence contains an our-team PT or Turnover); τ
//         read from the engine row params (source never hardcodes the τ
//         strings); zero added engine calls across a full expand/switch/
//         collapse cycle; purity; determinism.
//   SA-U  MODULE UI — the attribution block renders in the open detail iff
//         the show rule holds; exactly four rows in the §13.4 label
//         convention with integer counts; collapsing removes the block;
//         exactly one block while switching; zero engine calls across
//         expansion; print CSS static pins (screen rule + break-inside).
//
// FIXTURE LAW (spec §10 Stage 6): SEQ-201 our PT@100 → our Shot@110 (Δt=10,
// links) + our Goal@105 (links) + our Shot@110.5 (Δt=10.5 — does NOT link);
// SEQ-202 our PT@300 with its qualifying Shot@305 in SEQ-203 (cross-sequence
// — whole-match links, per-sequence does not); SEQ-204 our TO@500 → opponent
// Shot@512 (Δt=12 ≤ 15, links); SEQ-205 our PT@2700(1H) → our Shot@2710(2H)
// inside ONE sequence (period-cross — does not link); SEQ-206 opponent
// PT@800 → opponent Shot@805 (opponent PT never counts); SEQ-207 Pass+Cross
// (zero-transition, attribution present, no block); SEQ-208 our TO@2000 →
// our Shot@2008 (our shot never counts for the TO family); unsequenced
// PT@1500 → Shot@1505 (whole-match numerator only, no attribution anywhere).
//
// Run:  node tests/sequence-attribution-tests.js   (from the repo root)
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

const srcDir = path.join(__dirname, '..', 'src');
const testsDir = __dirname;
const jsdomDir = path.join(testsDir, '.jsdom-scratch', 'node_modules');

let JSDOM = null;
try {
  JSDOM = require(path.join(jsdomDir, 'jsdom')).JSDOM;
} catch (e) {
  console.error('sequence-attribution-tests: jsdom not found at ' + jsdomDir +
    ' — run:  npm run setup-tests');
  process.exit(1);
}

const AE = require(path.join(srcDir, 'analytics.js'));       // the REAL engine
const MAD = require(path.join(srcDir, 'match-analysis.js')); // the REAL module

let passCount = 0;
let failCount = 0;
const failures = [];
function ok(name, cond, detail) {
  if (cond) { passCount++; }
  else { failCount++; failures.push(name + (detail !== undefined && detail !== '' ? ' — ' + detail : '')); }
}
function eq(name, actual, expected) {
  const same = actual === expected;
  ok(name, same, 'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
}

// ---------------------------------------------------------------------------
// FIXTURE — the §10 Stage 6 FIXTURE-LAW session (hand-computed oracle)
// ---------------------------------------------------------------------------
function saSession() {
  const events = [
    // SEQ-201 — the link case + τ boundary + greedy/set semantics
    { id: 1, time: 100, period: '1H', matchSeconds: 100, label: 'Positive Transition', team: 'our', sequenceId: 'SEQ-201' },
    { id: 2, time: 105, period: '1H', matchSeconds: 105, label: 'Goal', team: 'our', sequenceId: 'SEQ-201', scoreForBefore: 0, scoreAgainstBefore: 0, scoreForAfter: 1, scoreAgainstAfter: 0 },
    { id: 3, time: 110, period: '1H', matchSeconds: 110, label: 'Shot', team: 'our', subtype: 'On target', sequenceId: 'SEQ-201' },
    { id: 4, time: 110.5, period: '1H', matchSeconds: 110, label: 'Shot', team: 'our', subtype: 'Off target', sequenceId: 'SEQ-201' },
    // The ISOLATED τ boundary probe: PT@200 whose ONLY follow-up is at
    // Δt=10.5 — unlinked under τ=10 (a τ regression to 15 would link it and
    // flip ptToShot to 2 → E2.1 fails).
    { id: 19, time: 200, period: '1H', matchSeconds: 200, label: 'Positive Transition', team: 'our', sequenceId: 'SEQ-201' },
    { id: 20, time: 210.5, period: '1H', matchSeconds: 210, label: 'Shot', team: 'our', subtype: 'Off target', sequenceId: 'SEQ-201' },
    // SEQ-202 / SEQ-203 — the cross-sequence proof
    { id: 5, time: 300, period: '1H', matchSeconds: 300, label: 'Positive Transition', team: 'our', sequenceId: 'SEQ-202' },
    { id: 6, time: 305, period: '1H', matchSeconds: 305, label: 'Shot', team: 'our', subtype: 'On target', sequenceId: 'SEQ-203' },
    // SEQ-204 — the turnover positive link (Δt=12 ≤ 15)
    { id: 7, time: 500, period: '1H', matchSeconds: 500, label: 'Turnover', team: 'our', sequenceId: 'SEQ-204' },
    { id: 8, time: 512, period: '1H', matchSeconds: 512, label: 'Shot', team: 'opponent', subtype: 'On target', sequenceId: 'SEQ-204' },
    // SEQ-205 — period-crossing inside ONE sequence (1H PT → 2H Shot, Δt=10)
    { id: 9, time: 2700, period: '1H', matchSeconds: 2700, label: 'Positive Transition', team: 'our', sequenceId: 'SEQ-205' },
    { id: 10, time: 2710, period: '2H', matchSeconds: 2710, label: 'Shot', team: 'our', subtype: 'On target', sequenceId: 'SEQ-205' },
    // SEQ-206 — opponent PT + opponent Shot (opponent PT never counts)
    { id: 11, time: 800, period: '2H', matchSeconds: 800, label: 'Positive Transition', team: 'opponent', sequenceId: 'SEQ-206' },
    { id: 12, time: 805, period: '2H', matchSeconds: 805, label: 'Shot', team: 'opponent', subtype: 'On target', sequenceId: 'SEQ-206' },
    // SEQ-207 — zero-transition sequence (attribution present, no block)
    { id: 13, time: 90, period: '1H', matchSeconds: 90, label: 'Pass', team: 'our', sequenceId: 'SEQ-207' },
    { id: 14, time: 95, period: '1H', matchSeconds: 95, label: 'Cross', team: 'our', sequenceId: 'SEQ-207' },
    // SEQ-208 — our TO → OUR Shot (team predicate on B: never counts)
    { id: 15, time: 2000, period: '2H', matchSeconds: 2000, label: 'Turnover', team: 'our', sequenceId: 'SEQ-208' },
    { id: 16, time: 2008, period: '2H', matchSeconds: 2008, label: 'Shot', team: 'our', subtype: 'On target', sequenceId: 'SEQ-208' },
    // Unsequenced pair — whole-match numerator only, no attribution anywhere
    { id: 17, time: 1500, period: '2H', matchSeconds: 1500, label: 'Positive Transition', team: 'our' },
    { id: 18, time: 1505, period: '2H', matchSeconds: 1505, label: 'Shot', team: 'our', subtype: 'On target' }
  ];
  return {
    __schemaVersion: 3, __savedAt: '2026-12-03T12:00:00.000Z',
    videoPath: null, videoUrl: null,
    matchInfo: {
      competition: 'Attribution Probe Cup', homeAway: 'home', opponent: 'Tau Rovers',
      date: '2026-12-03', formation: '4-3-3', ourScore: 1, opponentScore: 0
    },
    matchClock: { period: '2H', scoreFor: 1, scoreAgainst: 0, nextSequenceNumber: 209, activeSequenceId: null },
    squad: [
      { id: 'player_1', name: 'Tau Tester One', number: '5' },
      { id: 'player_2', name: 'Tau Tester Two', number: '9' }
    ],
    events: events
  };
}

function attrOf(list, seqId) {
  for (let i = 0; i < list.length; i++) {
    if (list[i].sequenceId === seqId) return list[i].attribution || null;
  }
  return null;
}

// ===========================================================================
console.log('== SA-E. engine semantics (spec §16.10 / metric spec §9.3) ==');
{
  const sess = saSession();
  const before = JSON.stringify(sess);
  const A = AE.computeMatchAnalytics(sess);
  const list = (A.sequences && Array.isArray(A.sequences.list)) ? A.sequences.list : [];

  // E1 — row shape: attribution present on EVERY row, params declared
  ok('E1.1 attribution present on every sequences row (incl. zero-transition SEQ-207)',
    list.length === 8 && list.every((r) => r.attribution && typeof r.attribution === 'object'),
    'rows=' + list.length);
  eq('E1.2 params declare tauShot=10', list.every((r) => r.attribution && r.attribution.params && r.attribution.params.tauShot === 10), true);
  eq('E1.3 params declare tauTurnover=15', list.every((r) => r.attribution && r.attribution.params && r.attribution.params.tauTurnover === 15), true);
  eq('E1.4 counts are integers ≥ 0', list.every((r) => r.attribution &&
    ['ptToShot', 'ptToChance', 'ptToGoal', 'toToOpponentShotOrChance'].every((k) =>
      Number.isInteger(r.attribution[k]) && r.attribution[k] >= 0)), true);

  // E2 — SEQ-201: the τ boundary + greedy/set semantics. PT@100 links via
  // Shot@110 (Δt=10); the 10.5 shot and the isolated PT@200→Shot@210.5 pair
  // (Δt=10.5, its ONLY follow-up) stay unlinked under τ=10 → ptToShot=1.
  // A τ regression to 15 links PT@200 too → 2 → this pin FAILS.
  eq('E2.1 SEQ-201 ptToShot=1 (Δt=10 links; the isolated Δt=10.5 pair does not)', attrOf(list, 'SEQ-201') ? attrOf(list, 'SEQ-201').ptToShot : undefined, 1);
  eq('E2.2 SEQ-201 ptToGoal=1 (Goal@105, Δt=5)', attrOf(list, 'SEQ-201') ? attrOf(list, 'SEQ-201').ptToGoal : undefined, 1);
  eq('E2.3 SEQ-201 ptToChance=0 (no Chance in sequence)', attrOf(list, 'SEQ-201') ? attrOf(list, 'SEQ-201').ptToChance : undefined, 0);
  eq('E2.4 SEQ-201 toToOpponentShotOrChance=0 (no our Turnover)', attrOf(list, 'SEQ-201') ? attrOf(list, 'SEQ-201').toToOpponentShotOrChance : undefined, 0);

  // E3 — the intra-sequence proof: PT@300's qualifying Shot@305 lives in
  // SEQ-203 → whole-match links it, per-sequence does NOT.
  eq('E3.1 SEQ-202 all zeros (its follower is in ANOTHER sequence)', attrOf(list, 'SEQ-202') ? [attrOf(list, 'SEQ-202').ptToShot, attrOf(list, 'SEQ-202').ptToChance, attrOf(list, 'SEQ-202').ptToGoal, attrOf(list, 'SEQ-202').toToOpponentShotOrChance].join(',') : undefined, '0,0,0,0');
  eq('E3.2 SEQ-203 all zeros (no PT/TO of its own)', attrOf(list, 'SEQ-203') ? [attrOf(list, 'SEQ-203').ptToShot, attrOf(list, 'SEQ-203').ptToChance, attrOf(list, 'SEQ-203').ptToGoal, attrOf(list, 'SEQ-203').toToOpponentShotOrChance].join(',') : undefined, '0,0,0,0');

  // E4 — SEQ-204: the turnover positive link
  eq('E4.1 SEQ-204 toToOpponentShotOrChance=1 (our TO@500 → opp Shot@512, Δt=12 ≤ 15)', attrOf(list, 'SEQ-204') ? attrOf(list, 'SEQ-204').toToOpponentShotOrChance : undefined, 1);

  // E5 — SEQ-205: period-crossing inside one sequence does not link
  eq('E5.1 SEQ-205 ptToShot=0 (PT 1H → Shot 2H, same sequence, Δt=10)', attrOf(list, 'SEQ-205') ? attrOf(list, 'SEQ-205').ptToShot : undefined, 0);

  // E6 — SEQ-206: an opponent PT never counts (team predicate on A)
  eq('E6.1 SEQ-206 ptToShot=0 (opponent PT → opponent Shot never counts)', attrOf(list, 'SEQ-206') ? attrOf(list, 'SEQ-206').ptToShot : undefined, 0);

  // E7 — SEQ-207: zero-transition sequence carries a real zeroed attribution
  eq('E7.1 SEQ-207 attribution present and zeroed', attrOf(list, 'SEQ-207') ? [attrOf(list, 'SEQ-207').ptToShot, attrOf(list, 'SEQ-207').ptToChance, attrOf(list, 'SEQ-207').ptToGoal, attrOf(list, 'SEQ-207').toToOpponentShotOrChance].join(',') : undefined, '0,0,0,0');

  // E8 — SEQ-208: our TO → OUR Shot never counts (team predicate on B)
  eq('E8.1 SEQ-208 toToOpponentShotOrChance=0 (our Shot@2008 is not an opponent shot)', attrOf(list, 'SEQ-208') ? attrOf(list, 'SEQ-208').toToOpponentShotOrChance : undefined, 0);

  // E9 — whole-match envelopes (the §13.4 truth, unchanged by Stage 6)
  const TR = (A.level2 && A.level2.transitions) || {};
  eq('E9.1 whole-match transitionToShot num=3 (cross-sequence + unsequenced pairs count here)', TR.transitionToShot && TR.transitionToShot.num, 3);
  eq('E9.2 whole-match transitionToShot den=5 (our PTs @100/@200/@300/@2700/@1500 — the opponent PT@800 excluded)', TR.transitionToShot && TR.transitionToShot.den, 5);
  eq('E9.3 whole-match transitionToGoal num=1', TR.transitionToGoal && TR.transitionToGoal.num, 1);
  eq('E9.4 whole-match transitionToChance num=0', TR.transitionToChance && TR.transitionToChance.num, 0);
  eq('E9.5 whole-match turnoversFollowedByOpponentShotOrChance num=1, den=2', TR.turnoversFollowedByOpponentShotOrChance && [TR.turnoversFollowedByOpponentShotOrChance.num, TR.turnoversFollowedByOpponentShotOrChance.den].join(','), '1,2');

  // E10 — the no-sum law: per-sequence sums never exceed the whole-match nums
  const sums = { ptToShot: 0, ptToGoal: 0, toToOpponentShotOrChance: 0 };
  list.forEach((r) => {
    const a = r.attribution;
    if (!a) return; // guarded: pre-implementation rows carry no attribution
    sums.ptToShot += a.ptToShot;
    sums.ptToGoal += a.ptToGoal;
    sums.toToOpponentShotOrChance += a.toToOpponentShotOrChance;
  });
  ok('E10.1 no-sum: Σ per-seq ptToShot (1) ≤ whole-match num (3)', sums.ptToShot <= TR.transitionToShot.num, sums.ptToShot + '>' + TR.transitionToShot.num);
  ok('E10.2 no-sum: Σ per-seq ptToGoal (1) ≤ whole-match num (1)', sums.ptToGoal <= TR.transitionToGoal.num, '');
  ok('E10.3 no-sum: Σ per-seq toTo (1) ≤ whole-match num (1)', sums.toToOpponentShotOrChance <= TR.turnoversFollowedByOpponentShotOrChance.num, '');

  // E11 — unsequenced pair: in NO attribution (no row exists for it)
  eq('E11.1 exactly the 8 sequenced ids carry rows (unsequenced PT/Shot in none)', list.map((r) => r.sequenceId).join(','), 'SEQ-201,SEQ-202,SEQ-203,SEQ-204,SEQ-205,SEQ-206,SEQ-207,SEQ-208');

  // E12 — determinism
  const A2 = AE.computeMatchAnalytics(saSession());
  eq('E12.1 determinism: identical session → identical analytics JSON', JSON.stringify(A2), JSON.stringify(A));

  // E13 — input purity
  eq('E13.1 input purity: the session object is unchanged', JSON.stringify(sess), before);

  // E14 — degenerate: no sequences at all → no rows, no crash
  const AEmpty = AE.computeMatchAnalytics({ events: [{ id: 1, time: 10, label: 'Shot', team: 'our', period: '1H', matchSeconds: 10 }], matchInfo: null });
  eq('E14.1 unsequenced-only session → empty sequences list, no crash', AEmpty.sequences && AEmpty.sequences.list.length, 0);
}

// ===========================================================================
console.log('\n== SA-M. module model (buildModel → sequenceDetails) ==');
{
  // stubHost — mirrors the model suite's host (renderer constants)
  function stubHost(squadList) {
    const map = {};
    (squadList || []).forEach((p) => { map[p.id] = { displayName: p.name, shirtNumber: p.number }; });
    return {
      seekTo: function () {}, resolvePlayer: function (pid) { return map[pid] || null; },
      zoneLinesSvg: function () { return '<line x1="233.33" y1="0" x2="233.33" y2="450" class="an-zoneline"/>'; },
      pitchMarkingsSvg: function () { return '<rect x="4" y="4" width="692" height="442" class="pitch-outline" rx="3"/>'; },
      densityFills: function () { return [null, 'rgba(216,30,46,0.22)']; },
      densityStep: function () { return 1; }
    };
  }
  function renderSession(session, host) {
    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
    const doc = dom.window.document;
    const container = doc.createElement('div');
    doc.body.appendChild(container);
    const model = MAD.renderAnalysis(container, session, host);
    return { win: dom.window, doc: doc, root: container.firstElementChild, model: model };
  }

  const sess = saSession();
  const before = JSON.stringify(sess);

  // Engine spies around a full render + expand → switch → collapse cycle
  let engM = 0; let engS = 0;
  const OM = AE.computeMatchAnalytics; const OS = AE.computeSpatialView;
  AE.computeMatchAnalytics = function (x) { engM++; return OM(x); };
  AE.computeSpatialView = function (a, f) { engS++; return OS(a, f); };
  let R;
  try {
    R = renderSession(sess, stubHost(sess.squad));
    R.root.querySelector('tr[data-sequence-id="SEQ-201"]')
      .dispatchEvent(new R.win.MouseEvent('click', { bubbles: true, cancelable: true }));
    R.root.querySelector('tr[data-sequence-id="SEQ-204"]')
      .dispatchEvent(new R.win.MouseEvent('click', { bubbles: true, cancelable: true }));
    R.root.querySelector('tr[data-sequence-id="SEQ-204"]')
      .dispatchEvent(new R.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  } finally {
    AE.computeMatchAnalytics = OM; AE.computeSpatialView = OS;
  }

  const sd = R.model.sequenceDetails;
  ok('M1.1 sequenceDetails present with byId', !!sd && !!sd.byId, '');

  // M2 — attribution always present in the model, normalized
  ok('M2.1 every byId entry carries an attribution object',
    sd && sd.ids && sd.ids.every((id) => sd.byId[id] && sd.byId[id].attribution && typeof sd.byId[id].attribution === 'object'),
    sd && sd.ids ? sd.ids.join(',') : 'no ids');
  const at = (id) => (sd && sd.byId[id] && sd.byId[id].attribution) ? sd.byId[id].attribution : null;
  eq('M2.2 SEQ-201 model ptToShot=1 (engine value passed through)', at('SEQ-201') && at('SEQ-201').ptToShot, 1);
  eq('M2.3 SEQ-201 model ptToGoal=1', at('SEQ-201') && at('SEQ-201').ptToGoal, 1);
  eq('M2.4 SEQ-204 model toToOpponentShotOrChance=1', at('SEQ-204') && at('SEQ-204').toToOpponentShotOrChance, 1);
  eq('M2.5 model tauShot read from the engine row params (=10)', at('SEQ-201') && at('SEQ-201').tauShot, 10);
  eq('M2.6 model tauTurnover read from the engine row params (=15)', at('SEQ-201') && at('SEQ-201').tauTurnover, 15);

  // M3 — the show rule: block iff the sequence has an OUR PT or Turnover
  eq('M3.1 SEQ-201 show=true (has our PT)', at('SEQ-201') && at('SEQ-201').show, true);
  eq('M3.2 SEQ-208 show=true (has our TO — zeroed block is allowed)', at('SEQ-208') && at('SEQ-208').show, true);
  eq('M3.3 SEQ-206 show=false (opponent PT only)', at('SEQ-206') && at('SEQ-206').show, false);
  eq('M3.4 SEQ-207 show=false (no PT/TO at all)', at('SEQ-207') && at('SEQ-207').show, false);
  eq('M3.5 SEQ-208 counts all zero (our Shot never counts for the TO family)', at('SEQ-208') && [at('SEQ-208').ptToShot, at('SEQ-208').ptToChance, at('SEQ-208').ptToGoal, at('SEQ-208').toToOpponentShotOrChance].join(','), '0,0,0,0');

  // M4 — τ never hardcoded in the module source (labels built from values)
  const moduleSrc = fs.readFileSync(path.join(srcDir, 'match-analysis.js'), 'utf8');
  ok('M4.1 module source never hardcodes the τ strings (no "≤10s"/"≤15s" literals)',
    moduleSrc.indexOf('≤10s') === -1 && moduleSrc.indexOf('≤15s') === -1, '');

  // M5 — zero added engine calls across the cycle (§6 budget unchanged)
  eq('M5.1 engine calls across render + expand/switch/collapse: computeMatchAnalytics exactly 1', engM, 1);
  eq('M5.2 computeSpatialView exactly 1 (initial render only)', engS, 1);

  // M6 — purity: the session is byte-identical after the cycle
  eq('M6.1 purity: session JSON unchanged after render + cycle', JSON.stringify(sess), before);

  // M7 — determinism: two renders produce identical sequenceDetails
  const R2 = renderSession(saSession(), stubHost(sess.squad));
  eq('M7.1 determinism: sequenceDetails JSON identical across renders',
    JSON.stringify(R2.model.sequenceDetails), JSON.stringify(R.model.sequenceDetails));
}

// ===========================================================================
console.log('\n== SA-U. module UI (real markup, real wiring) ==');
{
  function stubHost(squadList) {
    const map = {};
    (squadList || []).forEach((p) => { map[p.id] = { displayName: p.name, shirtNumber: p.number }; });
    return {
      seekTo: function () {}, resolvePlayer: function (pid) { return map[pid] || null; },
      zoneLinesSvg: function () { return '<line x1="233.33" y1="0" x2="233.33" y2="450" class="an-zoneline"/>'; },
      pitchMarkingsSvg: function () { return '<rect x="4" y="4" width="692" height="442" class="pitch-outline" rx="3"/>'; },
      densityFills: function () { return [null, 'rgba(216,30,46,0.22)']; },
      densityStep: function () { return 1; }
    };
  }
  function renderSession(session, host) {
    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
    const doc = dom.window.document;
    const container = doc.createElement('div');
    doc.body.appendChild(container);
    MAD.renderAnalysis(container, session, host);
    return { win: dom.window, root: container.firstElementChild };
  }
  const clickRow = (R, seqId) => {
    R.root.querySelector('tr[data-sequence-id="' + seqId + '"]')
      .dispatchEvent(new R.win.MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  const attributionRows = (R) => Array.from(R.root.querySelectorAll('.ma-seq-detail .ma-seq-attribution .ma-seq-attribution-row'));

  let engM = 0; let engS = 0;
  const OM = AE.computeMatchAnalytics; const OS = AE.computeSpatialView;
  AE.computeMatchAnalytics = function (x) { engM++; return OM(x); };
  AE.computeSpatialView = function (a, f) { engS++; return OS(a, f); };
  let R;
  try {
    R = renderSession(saSession(), stubHost(saSession().squad));
    clickRow(R, 'SEQ-201');
  } finally {
    AE.computeMatchAnalytics = OM; AE.computeSpatialView = OS;
  }

  // U1 — the block renders in the open detail, inside the detail row
  const block = R.root.querySelector('tr.ma-seq-detail .ma-seq-detail-box .ma-seq-attribution');
  ok('U1.1 SEQ-201 detail contains the attribution block', !!block, '');
  eq('U1.2 exactly one attribution block in the whole render', R.root.querySelectorAll('.ma-seq-attribution').length, 1);

  // U2 — exactly four rows, §13.4 label convention, integer counts
  const rows = attributionRows(R);
  eq('U2.1 four attribution rows', rows.length, 4);
  if (rows.length === 4) {
    const label = (el) => (el.querySelector('.ma-seq-attribution-label') || {}).textContent || '';
    const count = (el) => (el.querySelector('.ma-seq-attribution-count') || {}).textContent || '';
    eq('U2.2 row 1 label (§13.4 convention, τ from engine params)', label(rows[0]), 'Positive Transition → Shot (≤10s)');
    eq('U2.3 row 1 count', count(rows[0]), '1');
    eq('U2.4 row 2 label', label(rows[1]), 'Positive Transition → Chance (≤10s)');
    eq('U2.5 row 2 count (real zero rendered)', count(rows[1]), '0');
    eq('U2.6 row 3 label', label(rows[2]), 'Positive Transition → Goal (≤10s)');
    eq('U2.7 row 3 count', count(rows[2]), '1');
    eq('U2.8 row 4 label (15s family)', label(rows[3]), 'Turnover → opponent Shot/Chance (≤15s)');
    eq('U2.9 row 4 count', count(rows[3]), '0');
  }

  // U3 — zero engine calls across the expansion
  eq('U3.1 zero added engine calls across expansion (1 computeMatchAnalytics)', engM, 1);
  eq('U3.2 zero added computeSpatialView calls', engS, 1);

  // U4 — switching: exactly one block, now in the other detail
  clickRow(R, 'SEQ-204');
  eq('U4.1 after switching to SEQ-204: still exactly one block', R.root.querySelectorAll('.ma-seq-attribution').length, 1);
  ok('U4.2 the block lives in SEQ-204\u2019s detail', !!R.root.querySelector('tr.ma-seq-detail .ma-seq-detail-box[data-sequence-id="SEQ-204"] .ma-seq-attribution'), '');

  // U5 — the no-block rule: SEQ-207 (no PT/TO) renders NO block
  clickRow(R, 'SEQ-207');
  eq('U5.1 SEQ-207 detail renders NO attribution block', R.root.querySelectorAll('.ma-seq-attribution').length, 0);

  // U6 — the zeroed-block rule: SEQ-208 (our TO) renders the block with 0s
  clickRow(R, 'SEQ-208');
  const b208 = R.root.querySelector('.ma-seq-detail .ma-seq-attribution');
  ok('U6.1 SEQ-208 detail renders the block (our TO present)', !!b208, '');
  const rows208 = attributionRows(R);
  eq('U6.2 all four counts render 0', rows208.length === 4 && rows208.map((el) => (el.querySelector('.ma-seq-attribution-count') || {}).textContent).join(','), '0,0,0,0');

  // U7 — collapsing removes the block
  clickRow(R, 'SEQ-208');
  eq('U7.1 collapse removes the block', R.root.querySelectorAll('.ma-seq-attribution').length, 0);

  // U8 — print CSS static pins (screen rule + print break-inside law)
  const css = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf8');
  ok('U8.1 screen rule exists for the attribution block', /\.ma-seq-attribution\s*\{/.test(css), '');
  ok('U8.2 print rule: the block is covered by break-inside avoid (§15.5 extension)',
    /@media print[^]*\.ma-seq-attribution[^]*break-inside:\s*avoid/.test(css), '');
}

// ---------------------------------------------------------------------------
console.log('\n---- sequence-attribution-tests: ' + passCount + ' passed, ' + failCount + ' failed ----');
if (failures.length) {
  console.log('FAILURES:');
  failures.forEach((f) => console.log('  ✗ ' + f));
  process.exitCode = 1;
}
