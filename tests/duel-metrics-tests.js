// PitchLog — Duel Outcome Metrics Engine V1 tests (spec §9). Node,
// pure-function style (no GUI), mirroring the conventions of the other
// suites (pass-endlocation-tests.js): ok()/eq() counters, explicit
// process.exit, hand-computed oracles ONLY (no snapshot tricks).
//
// Spec: docs/duel-metrics-specification.md (PitchLog-DUEL-METRICS-SPEC-v1.0)
// Engine under test: src/duel-metrics.js — window.DuelMetrics / module.exports.
//
// RED-first history: authored before the engine existed; Phase A ran this
// suite (a) with no module on disk and (b) against a minimal wrong-shape
// stub of the module surface — every compute-dependent check failed with
// its name shown (evidence in the Phase A commit message). Phase B
// implemented the engine to green. No pre-existing file was edited.
//
// Honest-metric laws pinned here (spec §5/§6):
//   - exact string equality: only outcome === 'SUCCESS' | 'FAILURE' counts;
//     null/undefined/'' → noOutcome exclusion; anything else → invalidShape.
//   - only label === 'Duel' (exact) is in the universe; Press/Turnover/Cross
//     outcomes are NOT duels.
//   - successPct = 100 * won / withOutcome; null when withOutcome === 0 (P5
//     — n/a, never a fabricated 0%); every successPct verified by an
//     independent recomputation path in this suite.
//   - side 'for'/'against' only on exact match; anything else →
//     unattributed — never guessed from team/label/context.
//   - purity (deep-compare before/after) + determinism (double-run
//     byte-identical).

'use strict';

const path = require('path');

// Test-first: the engine may not exist yet — every check then FAILS.
let DM = null;
try { DM = require(path.join(__dirname, '..', 'src', 'duel-metrics.js')); } catch (e) { DM = null; }

let pass = 0, fail = 0, failures = [];
function ok(label, cond, detail) {
  if (cond) { pass++; }
  else { fail++; failures.push(label + (detail ? ' — ' + detail : '')); }
}
function eq(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(label, a === e, 'actual=' + a + ' expected=' + e);
}
function section(name) { console.log('\n== ' + name + ' =='); }

// DM may be null (RED-first): fail the checks that need it instead of throwing.
function need(label) { if (!DM) { ok(label, false, 'engine module missing'); return false; } return true; }
function call(events, options) { return DM.computeDuelMetrics(events, options); }
const duel = (outcome, side, playerId) => ({ label: 'Duel', outcome, side, playerId });
// Stub-robust accessors: a wrong-shape module yields a clean CHECK FAILURE,
// never a crash (the RED evidence must show failure names, not stack traces).
function sblock(r, k) { return (r && r.sides && r.sides[k]) || {}; }
function prow(r, i) { return (r && r.players && r.players[i]) || {}; }

// ---------------------------------------------------------------------------
// S0 — module surface + honest zero structure on empty/degenerate input
// ---------------------------------------------------------------------------

section('S0 — surface, SPEC/VERSION, empty & degenerate input');
{
  ok('S0.1 duel-metrics module loads', !!DM, 'src/duel-metrics.js missing or not requireable');
  ok('S0.2 computeDuelMetrics is a function', DM && typeof DM.computeDuelMetrics === 'function');
  eq('S0.3 SPEC pinned byte-exact', DM ? DM.SPEC : null, 'PitchLog-DUEL-METRICS-SPEC-v1.0');
  ok('S0.4 VERSION is the pinned 1.0.0', DM && DM.VERSION === '1.0.0', 'got ' + (DM && DM.VERSION));
  eq('S0.5 module exports exactly the documented surface',
    DM ? Object.keys(DM).sort() : null,
    ['VERSION', 'SPEC', 'computeDuelMetrics'].sort());

  const E = DM ? call([]) : null;
  eq('S0.6 empty input → aggregate honest zeros + successPct null (P5)',
    E ? E.aggregate : null, { tagged: 0, withOutcome: 0, won: 0, lost: 0, successPct: null });
  eq('S0.7 empty input → exclusions all zero', E ? E.exclusions : null,
    { noPlayerId: 0, noOutcome: 0, invalidShape: 0 });
  eq('S0.8 empty input → envelope honest zeros', E ? E.envelope : null,
    { measuredOn: 0, tagged: 0, inputEvents: 0 });
  eq('S0.9 empty input → no player rows', E ? E.players : null, []);
  eq('S0.10 empty input → three side blocks, all null-pct honest zeros',
    E ? [sblock(E, 'for'), sblock(E, 'against'), sblock(E, 'unattributed')] : null,
    [{ tagged: 0, withOutcome: 0, won: 0, lost: 0, successPct: null },
     { tagged: 0, withOutcome: 0, won: 0, lost: 0, successPct: null },
     { tagged: 0, withOutcome: 0, won: 0, lost: 0, successPct: null }]);
  eq('S0.11 params echo (documented defaults)', E ? E.params : null,
    { duelLabel: 'Duel', outcomeValues: ['SUCCESS', 'FAILURE'], sides: ['for', 'against'] });
  ok('S0.12 deterministic flag asserted by the engine itself', E ? E.deterministic === true : false);

  const N = DM ? call(null) : null; // non-array input must not throw
  ok('S0.13 non-array input (null) does not throw', !!N);
  eq('S0.14 non-array input → same honest zero structure',
    N ? [N.aggregate.tagged, N.aggregate.withOutcome, N.envelope.inputEvents, N.players.length] : null,
    [0, 0, 0, 0]);
}

// ---------------------------------------------------------------------------
// TT — counting truth table: outcome × side × playerId (hand-computed E1..E10)
// ---------------------------------------------------------------------------

section('TT — truth table: outcome × side × playerId, exact strings only');
{
  if (!need('TT0 engine present')) { finish(); return; }
  const TT = [
    duel('SUCCESS', 'for', 'p1'),      // E1 measured win (for, p1)
    duel('FAILURE', 'for', 'p1'),      // E2 measured loss (for, p1)
    duel('SUCCESS', 'against', 'p2'),  // E3 measured win (against, p2)
    duel('FAILURE', 'against', null),  // E4 measured loss, NO playerId
    duel(null, 'for', 'p1'),           // E5 no outcome
    duel(undefined, 'against', 'p3'),  // E6 outcome absent (undefined)
    duel('', 'for', 'p3'),             // E7 outcome empty string → absent-family
    duel('WON', 'for', 'p1'),          // E8 unknown outcome string
    duel(3, 'against', 'p2'),          // E9 non-string outcome
    duel('success', 'for', 'p1')       // E10 wrong case → NOT 'SUCCESS'
  ];
  const r = call(TT);
  eq('TT1 aggregate: tagged 10, withOutcome 4 (E1–E4), won 2 (E1,E3), lost 2 (E2,E4), successPct 50',
    r.aggregate, { tagged: 10, withOutcome: 4, won: 2, lost: 2, successPct: 50 });
  eq('TT2 exclusions: noPlayerId 1 (E4), noOutcome 3 (E5,E6,E7), invalidShape 3 (E8,E9,E10)',
    r.exclusions, { noPlayerId: 1, noOutcome: 3, invalidShape: 3 });
  ok('TT3 reconciliation: tagged = withOutcome + noOutcome + invalidShape',
    r.aggregate.tagged === r.aggregate.withOutcome + r.exclusions.noOutcome + r.exclusions.invalidShape,
    '10 vs ' + (r.aggregate.withOutcome + r.exclusions.noOutcome + r.exclusions.invalidShape));
  ok('TT4 reconciliation: noPlayerId never exceeds withOutcome (it counts measured unattributed duels)',
    r.exclusions.noPlayerId <= r.aggregate.withOutcome);
  eq('TT5 side for: E1,E2,E5,E7,E8,E10 → tagged 6, withOutcome 2, won 1, lost 1, pct 50',
    sblock(r, 'for'), { tagged: 6, withOutcome: 2, won: 1, lost: 1, successPct: 50 });
  eq('TT6 side against: E3,E4,E6,E9 → tagged 4, withOutcome 2, won 1, lost 1, pct 50',
    sblock(r, 'against'), { tagged: 4, withOutcome: 2, won: 1, lost: 1, successPct: 50 });
  eq('TT7 no side-null duel in this batch → unattributed honest zeros',
    sblock(r, 'unattributed'), { tagged: 0, withOutcome: 0, won: 0, lost: 0, successPct: null });
  eq('TT8 players (first-appearance order p1,p2,p3) with per-player envelopes',
    r.players,
    [{ playerId: 'p1', tagged: 5, withOutcome: 2, won: 1, lost: 1, successPct: 50 },
     { playerId: 'p2', tagged: 2, withOutcome: 1, won: 1, lost: 0, successPct: 100 },
     { playerId: 'p3', tagged: 2, withOutcome: 0, won: 0, lost: 0, successPct: null }]);
  ok('TT9 E4 (measured, no playerId) counts at aggregate+side level AND in noPlayerId — never silently dropped',
    r.aggregate.lost === 2 && r.sides.against.lost === 1 && r.exclusions.noPlayerId === 1 &&
      !r.players.some((p) => p.playerId === null || p.playerId === undefined));
  ok('TT10 envelope: measuredOn = withOutcome 4, tagged 10, inputEvents 10',
    r.envelope.measuredOn === 4 && r.envelope.tagged === 10 && r.envelope.inputEvents === 10,
    JSON.stringify(r.envelope));
  // Independent recomputation of EVERY successPct in this batch (second path:
  // won * 100 / withOutcome — algebraically reordered, FP-identical for
  // these small integers; catches won/withOutcome*100-style engine bugs).
  ok('TT11 aggregate successPct recomputed independently: 2*100/4 === 50',
    r.aggregate.withOutcome > 0 && (r.aggregate.won * 100) / r.aggregate.withOutcome === r.aggregate.successPct);
  ok('TT12 every player successPct recomputed independently (this batch has 3 player rows)',
    r.players.length === 3 && r.players.every((p) => p.withOutcome === 0
      ? p.successPct === null
      : (p.won * 100) / p.withOutcome === p.successPct));
  ok('TT13 every side successPct recomputed independently',
    ['for', 'against', 'unattributed'].every((k) => {
      const b = r.sides && r.sides[k];
      return b ? (b.withOutcome === 0 ? b.successPct === null
        : (b.won * 100) / b.withOutcome === b.successPct) : false;
    }));
}

// ---------------------------------------------------------------------------
// ML — mixed-label discipline: only label === 'Duel' (exact) is in universe
// ---------------------------------------------------------------------------

section('ML — mixed-label input: Press/Turnover/Cross outcomes are NOT duels');
{
  if (!need('ML0 engine present')) { finish(); return; }
  const ML = [
    { label: 'Press', outcome: 'SUCCESS', side: 'for', playerId: 'p1' },
    { label: 'Turnover', outcome: 'FAILURE', side: 'against', playerId: 'p1' },
    { label: 'Cross', outcome: 'SUCCESS', side: 'for', playerId: 'p1' },
    { label: 'Duel', outcome: 'SUCCESS', side: 'for', playerId: 'p1' }
  ];
  const r = call(ML);
  eq('ML1 only the Duel event counts: tagged 1, withOutcome 1, won 1, lost 0, pct 100',
    r.aggregate, { tagged: 1, withOutcome: 1, won: 1, lost: 0, successPct: 100 });
  eq('ML2 all exclusions zero (non-duels are outside the universe, not exclusions)',
    r.exclusions, { noPlayerId: 0, noOutcome: 0, invalidShape: 0 });
  eq('ML3 inputEvents 4 — the skipped non-duels stay auditable',
    r.envelope, { measuredOn: 1, tagged: 1, inputEvents: 4 });
  eq('ML4 single player row p1', r.players,
    [{ playerId: 'p1', tagged: 1, withOutcome: 1, won: 1, lost: 0, successPct: 100 }]);

  const LC = call([duel('SUCCESS', 'for', 'p1')].map((e) => ({ ...e, label: 'duel' })));
  eq('ML5 lowercase "duel" is NOT a Duel (exact label equality): tagged 0, pct null',
    [LC.aggregate.tagged, LC.aggregate.withOutcome, LC.aggregate.successPct, LC.envelope.inputEvents],
    [0, 0, null, 1]);

  const JUNK = call([null, 42, 'event', duel('SUCCESS', 'for', 'p1')]);
  eq('ML6 non-object entries are outside the universe, never counted, no throw',
    [JUNK.aggregate.tagged, JUNK.aggregate.withOutcome, JUNK.envelope.inputEvents, JUNK.players.length],
    [1, 1, 4, 1]);
}

// ---------------------------------------------------------------------------
// SD — side discipline: exact 'for'/'against'; everything else unattributed
// ---------------------------------------------------------------------------

section('SD — side discipline: never mixed, never guessed');
{
  if (!need('SD0 engine present')) { finish(); return; }
  const SD = [
    duel('SUCCESS', null, 'p1'),        // S1 side-null
    duel('FAILURE', undefined, 'p1'),   // S2 side absent
    duel('SUCCESS', 'FOR', 'p2'),       // S3 uppercase — not 'for'
    duel('SUCCESS', 'ours', 'p2'),      // S4 junk side
    duel('SUCCESS', 'for', 'p3')        // S5 real 'for'
  ];
  const r = call(SD);
  eq('SD1 aggregate: tagged 5, withOutcome 5, won 4, lost 1, pct 80 (side-null duels still measured)',
    r.aggregate, { tagged: 5, withOutcome: 5, won: 4, lost: 1, successPct: 80 });
  eq('SD2 side for: only S5 → tagged 1, won 1, pct 100',
    sblock(r, 'for'), { tagged: 1, withOutcome: 1, won: 1, lost: 0, successPct: 100 });
  eq('SD3 side against: honest zeros', sblock(r, 'against'),
    { tagged: 0, withOutcome: 0, won: 0, lost: 0, successPct: null });
  eq('SD4 null/absent/junk sides → unattributed: tagged 4, won 3, lost 1, pct 75 (never folded into for)',
    sblock(r, 'unattributed'), { tagged: 4, withOutcome: 4, won: 3, lost: 1, successPct: 75 });
  ok('SD5 side reconciliation: per-side tagged/withOutcome/won/lost sum to the aggregate',
    ['tagged', 'withOutcome', 'won', 'lost'].every((k) => {
      const f = r.sides && r.sides.for, a = r.sides && r.sides.against, u = r.sides && r.sides.unattributed;
      return !!f && !!a && !!u && (f[k] + a[k] + u[k]) === r.aggregate[k];
    }));
  eq('SD6 players pool both sides (documented): p1 1w1l pct 50, p2 2w pct 100, p3 1w pct 100',
    r.players,
    [{ playerId: 'p1', tagged: 2, withOutcome: 2, won: 1, lost: 1, successPct: 50 },
     { playerId: 'p2', tagged: 2, withOutcome: 2, won: 2, lost: 0, successPct: 100 },
     { playerId: 'p3', tagged: 1, withOutcome: 1, won: 1, lost: 0, successPct: 100 }]);
  ok('SD7 envelope echoes the aggregate exactly',
    r.envelope.measuredOn === r.aggregate.withOutcome && r.envelope.tagged === r.aggregate.tagged);
}

// ---------------------------------------------------------------------------
// AG — successPct arithmetic: exact values, P5 null rule, honest zero
// ---------------------------------------------------------------------------

section('AG — successPct arithmetic (P5 null rule, honest zero)');
{
  if (!need('AG0 engine present')) { finish(); return; }
  const A = call([
    duel('SUCCESS', 'for', 'p1'),
    duel('SUCCESS', 'for', 'p2'),
    duel('SUCCESS', 'against', 'p3'),
    duel('FAILURE', 'for', 'p4')
  ]);
  eq('AG1 3 won of 4 withOutcome → successPct exactly 75',
    A.aggregate.successPct, 75);
  ok('AG1r independent recomputation: 3*100/4 === 75',
    (A.aggregate.won * 100) / A.aggregate.withOutcome === 75);
  ok('AG2 p4 with 1 lost duel → successPct 0 is a HONEST zero (withOutcome > 0)',
    !!A.players[3] && A.players[3].successPct === 0 && A.players[3].withOutcome === 1 && A.players[3].won === 0);

  const B = call([
    duel('SUCCESS', 'for', 'p1'),
    duel('SUCCESS', 'against', 'p1'),
    duel('FAILURE', 'for', 'p2'),
    duel('FAILURE', 'for', 'p2'),
    duel('FAILURE', 'against', 'p2'),
    duel('FAILURE', 'against', 'p3')
  ]);
  ok('AG3 2 won of 6 withOutcome → engine value equals the packet formula recomputed (2*100)/6',
    B.aggregate.successPct === (2 * 100) / 6,
    'engine=' + B.aggregate.successPct + ' recompute=' + (2 * 100) / 6);
  ok('AG3b …and is 1/3 of 100 within FP tolerance (≈33.333…)',
    Math.abs(B.aggregate.successPct - (100 / 3)) < 1e-9);

  const C = call([duel(null, 'for', 'p1'), duel(undefined, 'against', 'p2'), duel('', 'for', 'p2')]);
  eq('AG4 only unmeasured duels → withOutcome 0 → successPct null everywhere (P5: n/a, never fabricated 0%)',
    [C.aggregate.withOutcome, C.aggregate.successPct, sblock(C, 'for').successPct,
     sblock(C, 'against').successPct, prow(C, 0).successPct],
    [0, null, null, null, null]);
  eq('AG4b …but the duels stay visible: tagged 3, noOutcome 3, player rows carry tagged counts',
    [C.aggregate.tagged, C.exclusions.noOutcome, C.players.map((p) => p.tagged || null).join(',')],
    [3, 3, '1,2']);
  ok('AG4c …and the first player row exists with successPct null (P5 at player level)',
    !!C.players[0] && C.players[0].successPct === null);

  const D = call([duel('FAILURE', 'for', 'p1'), duel('FAILURE', 'for', 'p1')]);
  eq('AG5 0 won of 2 → successPct exactly 0 (genuine zero wins, not n/a)',
    [D.aggregate.won, D.aggregate.withOutcome, D.aggregate.successPct], [0, 2, 0]);
}

// ---------------------------------------------------------------------------
// NP — player attribution: wrong-shape/no playerId never guesses
// ---------------------------------------------------------------------------

section('NP — player attribution discipline');
{
  if (!need('NP0 engine present')) { finish(); return; }
  const NP = call([
    duel('SUCCESS', 'for', 5),              // numeric playerId — not a string
    duel('FAILURE', 'for', { id: 'p1' }),   // object playerId
    duel('SUCCESS', 'for', '')              // empty string = no attribution
  ]);
  ok('NP1 wrong-shape/no playerId: aggregate still measured (tagged 3, won 2, lost 1, pct 2*100/3)',
    NP.aggregate.won === 2 && NP.aggregate.lost === 1 && NP.aggregate.withOutcome === 3 &&
      NP.aggregate.successPct === (2 * 100) / 3,
    JSON.stringify(NP.aggregate));
  eq('NP2 …and every one is counted as noPlayerId (3), with NO invented player rows',
    [NP.exclusions.noPlayerId, NP.players.length], [3, 0]);
  ok('NP3 recomputation of the unattributed batch pct: 2*100/3',
    (NP.aggregate.won * 100) / NP.aggregate.withOutcome === NP.aggregate.successPct);

  const PO = call([
    duel('SUCCESS', 'for', 'p9'),
    duel('FAILURE', 'for', 'p5'),
    duel('SUCCESS', 'against', 'p1')
  ]);
  eq('NP4 rows appear in FIRST-APPEARANCE order (p9,p5,p1) — never sorted, never renumbered',
    PO.players.map((p) => p.playerId), ['p9', 'p5', 'p1']);
}

// ---------------------------------------------------------------------------
// PD — purity & determinism (spec §6)
// ---------------------------------------------------------------------------

section('PD — purity (deep-compare) & determinism (double-run)');
{
  if (!need('PD0 engine present')) { finish(); return; }
  const batch = [
    duel('SUCCESS', 'for', 'p1'),
    duel(null, 'for', 'p1'),
    duel('WON', 'against', 'p2'),
    duel('FAILURE', null, null),
    { label: 'Press', outcome: 'SUCCESS', side: 'for', playerId: 'p1' }
  ];
  const before = JSON.stringify(batch);
  const opts = { sides: ['for', 'against'] };
  const optsBefore = JSON.stringify(opts);
  const r1 = call(batch, opts);
  const after = JSON.stringify(batch);
  eq('PD1 input events never mutated (deep-compare before/after)', before, after);
  eq('PD2 options object never mutated', optsBefore, JSON.stringify(opts));
  const r2 = call(batch, opts);
  eq('PD3 determinism: double-run byte-identical', JSON.stringify(r1), JSON.stringify(r2));
  // no shared mutable references: mutating the output must not touch the input
  const r3 = call(batch, opts);
  r3.players.push({ playerId: 'SMUGGLED', tagged: 1, withOutcome: 1, won: 1, lost: 0, successPct: 100 });
  if (r3.aggregate) r3.aggregate.won = 999;
  if (r3.sides && r3.sides.for) r3.sides.for.won = 999;
  eq('PD4 output shares no reference with input', before, JSON.stringify(batch));
  eq('PD5 second fresh run unaffected by the mutated r3', JSON.stringify(call(batch, opts)), JSON.stringify(r2));
}

// ---------------------------------------------------------------------------
// OP — options: documented, defaulted; counting never depends on options
// ---------------------------------------------------------------------------

section('OP — options surface');
{
  if (!need('OP0 engine present')) { finish(); return; }
  const batch = [duel('SUCCESS', 'for', 'p1'), duel('FAILURE', 'against', 'p2'), duel('SUCCESS', null, 'p3')];
  const def = call(batch);
  eq('OP1 defaults: params.sides ["for","against"]', def.params.sides, ['for', 'against']);
  ok('OP2 defaults emit all three side blocks',
    ['for', 'against', 'unattributed'].every((k) => def.sides[k] && def.sides[k].tagged === 1));

  const noSides = call(batch, { sides: [] });
  eq('OP3 sides:[] → only the unattributed block is emitted (side-null duel still visible there)',
    Object.keys(noSides.sides), ['unattributed']);
  eq('OP4 options never change COUNTING: aggregate identical to the default run',
    noSides.aggregate, def.aggregate);
  eq('OP5 unrecognized options.sides values are ignored (no invented side blocks)',
    Object.keys(call(batch, { sides: ['for', 'both', 'against'] }).sides),
    ['for', 'against', 'unattributed']);
  eq('OP6 null options → defaults (same structure as the default run)',
    [call(batch, null).params.sides, Object.keys(call(batch, null).sides)],
    [['for', 'against'], ['for', 'against', 'unattributed']]);
}

// ---------------------------------------------------------------------------
// CS — season-player CSV header contract (state-aware §19-style pin)
//
// The packet asked for a static check that the header GAINS the three new
// tail columns IN ORDER — RED until the architect applies the hook. That
// literal wording collides with the push-gate law (any red suite blocks the
// push, and the battery on this branch must read 46/46 GREEN before the
// architect can even receive the proposal — ruled the same way in
// pass-endlocation-specification.md §19). Ruling: this suite pins BOTH legal
// states byte-exactly and hard-fails on any ILLEGAL state (wrong width,
// wrong names, wrong order, partial application). Pre-hook it records the
// pending delta; post-hook the exact tail order is enforced. The pending
// state is ALSO demonstrated RED in the Phase A evidence run (see below).
// ---------------------------------------------------------------------------

section('CS — season-player CSV header contract (67→70 tail order)');
{
  let SC = null;
  try { SC = require(path.join(__dirname, '..', 'src', 'season-csv.js')); } catch (e) { SC = null; }
  ok('CS0 season-csv module loads (read-only dependency)', !!SC);
  if (SC && Array.isArray(SC.COLUMNS)) {
    const SPEC63 = [
      'match_key', 'date', 'opponent', 'competition', 'home_away', 'result', 'x1_status',
      'player_id', 'player_name', 'player_number', 'participation_status', 'started', 'subbed_on',
      'subbed_on_min', 'subbed_off', 'subbed_off_min', 'sent_off', 'minutes_est', 'minutes_quality',
      'minutes_reasons', 'goals', 'shots', 'shots_on_target', 'chances', 'key_passes', 'crosses',
      'passes', 'pass_success_pct', 'presses', 'press_wins', 'interceptions', 'recoveries',
      'turnovers', 'duels', 'fouls', 'yellow_cards', 'red_cards', 'transitions_positive',
      'transitions_negative', 'positive_events', 'negative_events', 'events_total', 'located_events',
      'unlocated_events', 'located_share_pct', 'events_1h', 'events_2h', 'events_et1', 'events_et2',
      'state_winning', 'state_drawing', 'state_losing', 'state_suppressed', 'zone_dl', 'zone_dc',
      'zone_dr', 'zone_ml', 'zone_mc', 'zone_mr', 'zone_al', 'zone_ac', 'zone_ar', 'zone_unlocated'
    ];
    const STAGE8_TAIL = ['passes_with_end_location', 'progressive_passes', 'switches_of_play', 'final_third_entries'];
    const D3_TAIL = ['duels_won', 'duels_lost', 'duel_success_pct'];
    const W2A_TAIL = ['big_chances'];
    const W2C_TAIL = ['own_goals'];
    const W2B_TAIL = ['counter_presses'];
    const W2D_TAIL = ['minutes'];
    // P3-situation-tail amendment (register P3, situation surfaces): the 79-column state.
    const P3_TAIL = ['shots_set_piece', 'goals_set_piece', 'shots_penalty', 'goals_penalty', 'situation_untagged'];
    // PIN AMENDMENT (DM-1b, 2026-12-30 — PitchLog-DEFERRED-METRICS-v1.0 §8.6): the two event-link tail columns append after the P3 tail (79 → 81).
    const DM1B_TAIL = ['presses_linked', 'press_wins_linked'];
    // PIN AMENDMENT (DM-2b, 2026-12-30 — PitchLog-DEFERRED-METRICS-v1.0 §10.3): the line_breaking_passes tail column appends after the event-link tails (81 → 82).
    const DM2B_TAIL = ['line_breaking_passes'];
    const cols = SC.COLUMNS;
    const headOk = JSON.stringify(cols.slice(0, 63)) === JSON.stringify(SPEC63);
    const isPreHook = cols.length === 67 && headOk &&
      JSON.stringify(cols.slice(63)) === JSON.stringify(STAGE8_TAIL);
    const isPostHook = cols.length === 70 && headOk &&
      JSON.stringify(cols.slice(63, 67)) === JSON.stringify(STAGE8_TAIL) &&
      JSON.stringify(cols.slice(67)) === JSON.stringify(D3_TAIL);
    const isW2aHook = cols.length === 71 && headOk &&
      JSON.stringify(cols.slice(63, 67)) === JSON.stringify(STAGE8_TAIL) &&
      JSON.stringify(cols.slice(67, 70)) === JSON.stringify(D3_TAIL) &&
      JSON.stringify(cols.slice(70, 71)) === JSON.stringify(W2A_TAIL);
    const isW2cHook = cols.length === 72 && headOk &&
      JSON.stringify(cols.slice(63, 67)) === JSON.stringify(STAGE8_TAIL) &&
      JSON.stringify(cols.slice(67, 70)) === JSON.stringify(D3_TAIL) &&
      JSON.stringify(cols.slice(70, 72)) === JSON.stringify(W2A_TAIL.concat(W2C_TAIL));
    const isW2bHook = cols.length === 73 && headOk &&
      JSON.stringify(cols.slice(63, 67)) === JSON.stringify(STAGE8_TAIL) &&
      JSON.stringify(cols.slice(67, 70)) === JSON.stringify(D3_TAIL) &&
      JSON.stringify(cols.slice(70, 73)) === JSON.stringify(W2A_TAIL.concat(W2C_TAIL, W2B_TAIL));
    const isW2dHook = cols.length === 74 && headOk &&
      JSON.stringify(cols.slice(63, 67)) === JSON.stringify(STAGE8_TAIL) &&
      JSON.stringify(cols.slice(67, 70)) === JSON.stringify(D3_TAIL) &&
      JSON.stringify(cols.slice(70)) === JSON.stringify(W2A_TAIL.concat(W2C_TAIL, W2B_TAIL, W2D_TAIL));
    const isP3Hook = cols.length === 79 && headOk &&
      JSON.stringify(cols.slice(63, 67)) === JSON.stringify(STAGE8_TAIL) &&
      JSON.stringify(cols.slice(67, 70)) === JSON.stringify(D3_TAIL) &&
      JSON.stringify(cols.slice(70, 74)) === JSON.stringify(W2A_TAIL.concat(W2C_TAIL, W2B_TAIL, W2D_TAIL)) &&
      JSON.stringify(cols.slice(74)) === JSON.stringify(P3_TAIL);
    const isDM1bHook = cols.length === 81 && headOk &&
      JSON.stringify(cols.slice(63, 67)) === JSON.stringify(STAGE8_TAIL) &&
      JSON.stringify(cols.slice(67, 70)) === JSON.stringify(D3_TAIL) &&
      JSON.stringify(cols.slice(70, 74)) === JSON.stringify(W2A_TAIL.concat(W2C_TAIL, W2B_TAIL, W2D_TAIL)) &&
      JSON.stringify(cols.slice(74, 79)) === JSON.stringify(P3_TAIL) &&
      JSON.stringify(cols.slice(79)) === JSON.stringify(DM1B_TAIL);
    const isDM2bHook = cols.length === 82 && headOk &&
      JSON.stringify(cols.slice(63, 67)) === JSON.stringify(STAGE8_TAIL) &&
      JSON.stringify(cols.slice(67, 70)) === JSON.stringify(D3_TAIL) &&
      JSON.stringify(cols.slice(70, 74)) === JSON.stringify(W2A_TAIL.concat(W2C_TAIL, W2B_TAIL, W2D_TAIL)) &&
      JSON.stringify(cols.slice(74, 79)) === JSON.stringify(P3_TAIL) &&
      JSON.stringify(cols.slice(79, 81)) === JSON.stringify(DM1B_TAIL) &&
      JSON.stringify(cols.slice(81)) === JSON.stringify(DM2B_TAIL);
    ok('CS1 header is in a legal state: exact Stage 8 67-column state (pre-hook) OR the exact 70-column D3 state OR the exact 71-column W2-a state OR the exact 72-column W2-c state OR the exact 73-column W2-b state OR the exact 74-column W2-d state OR the exact 79-column P3 situation-tail state OR the exact 81-column DM-1b event-link state OR the exact 82-column DM-2b line-break state (2026-12-30 amendments)',
      isPreHook || isPostHook || isW2aHook || isW2cHook || isW2bHook || isW2dHook || isP3Hook || isDM1bHook || isDM2bHook,
      'width=' + cols.length + ' tail=' + JSON.stringify(cols.slice(-5)));
    if (isPreHook) {
      console.log('CS-NOTE: pre-hook state live (67 cols) — D3 CSV delta PENDING the architect hook ' +
        '(PATCH-PROPOSAL-D3.md §CSV delta: tail must become …,final_third_entries,' + D3_TAIL.join(',') + ').');
    }
    if (isPostHook || isW2aHook) {
      ok('CS2 post-hook: the three new columns sit at the tail IN ORDER, immediately after final_third_entries',
        cols[66] === 'final_third_entries' &&
          cols[67] === 'duels_won' && cols[68] === 'duels_lost' && cols[69] === 'duel_success_pct');
      ok('CS3 post-hook: no pre-existing column was renamed/reordered (first 63 + Stage 8 tail byte-exact)',
        headOk && JSON.stringify(cols.slice(63, 67)) === JSON.stringify(STAGE8_TAIL));
    }
  } else {
    ok('CS1 header state check (skipped — COLUMNS unavailable)', false);
  }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

function finish() {
  console.log('\n---- duel-metrics tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log('  ✗ ' + f));
  }
  process.exit(fail ? 1 : 0);
}
finish();
