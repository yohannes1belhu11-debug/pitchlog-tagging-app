#!/usr/bin/env node
// =============================================================================
// PitchLog — Line-break check (DM-2a, deferred-metrics era stage 3).
// RED-first then green. Spec: docs/deferred-metrics-specification.md
// (PitchLog-DEFERRED-METRICS-v1.0 §3, module contract PitchLog-OPPONENT-LINE-
// v1.0; spec §6.1 acceptance: this suite fails on the missing module before
// the engine lands).
//
// Module under test: src/line-break.js — window.LineBreakEngine /
// module.exports (pure UMD over the REAL src/pass-endlocation.js — the ONE
// pass classifier is the engine's pointState, prohibition 4; loads in the
// MS-W1 chain immediately AFTER pass-endlocation.js, its only dependency —
// the DM-2a slot amendment).
//
//   LB-0  module surface + UMD guards + the absent-engine null law (K1).
//   LB-1  classifier reuse: the measured universe IS pointState's 'valid' on
//         BOTH points (missing vs invalid both → the missing-point tail; the
//         classifier comes from the real engine, never re-implemented).
//   LB-2  crossing table: the start boundary INCLUSIVE, the end boundary
//         STRICT; startBeyond; the derived remainder; raw x arithmetic
//         (out-of-range points never clamped; negative and >1 finite lines
//         are live and measured raw).
//   LB-3  line liveness: strictly finite numbers only (strings / null / NaN /
//         Infinity / arrays never coerced); a non-object opponentLines → the
//         honest zero-coverage envelope, NOT a null return; raw period
//         lookup (never invented, never normalized — the ELM-1.15 law
//         transposed); the lines copy carries ONLY live entries.
//   LB-4  team law: only team === 'our' in ANY tail; team verbatim (never
//         re-derived from the legacy side field, never normalized);
//         label-agnostic (nothing else qualifies or disqualifies).
//   LB-5  envelope partition: exactly the six fields; the disjoint tails sum
//         to the our-team total; the disclosure mapping ("passes with both
//         points" = measured + noLine, derived at render); the lines COPY.
//   LB-6  by-player projection: raw string playerId keys; measured-zero rows
//         (never absent); unmeasured players never zero-filled; breaking
//         passes without a playerId in the session totals only.
//   LB-7  the ladder (rides the constant — the exact-value pin is
//         centralized in event-link-check ELM-3.1): a v8 file carrying
//         opponentLines migrates to the current version verbatim (ET keys
//         included); same for a v0 file; never defaulted; idempotent; pure;
//         > current still throws; ladder + counter integration.
//   LB-8  PRE_MATCH: "can never carry a line" is a WRITER law (the DM-2b UI
//         never offers the input); the counter measures stored truth (the
//         §7.2 team-agnostic-counter pattern transposed).
//   LB-9  determinism, no-mutation, honest empty/absent envelopes.
//
// Run:  node tests/line-break-check.js   (from the repo root)
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');
const vm = require('vm');

const srcDir = path.join(__dirname, '..', 'src');
const SS = require(path.join(srcDir, 'session-schema.js'));

// The dependency first (the opponent-scout test pattern): the REAL engine.
const PE = require(path.join(srcDir, 'pass-endlocation.js'));

// The ONE classifier export — the authorized DM-2a touch on the engine:
// RED until pass-endlocation.js exports pointState.
const PS = (PE && typeof PE.pointState === 'function') ? PE.pointState : null;

// Test-first: the module may not exist yet — every module check then FAILS.
let LB = null;
try { LB = require(path.join(srcDir, 'line-break.js')); } catch (e) { LB = null; }
const HAS = !!LB; // RED-state guard: no check may pass on a missing module.

const moduleSrc = (() => {
  try { return fs.readFileSync(path.join(srcDir, 'line-break.js'), 'utf8'); }
  catch (e) { return ''; }
})();

let pass = 0, fail = 0, failures = [];
function section(name) { console.log('\n===== ' + name + ' ====='); }
function ok(name, cond, detail) {
  pass += cond ? 1 : 0;
  if (!cond) { fail++; failures.push(name + (detail ? ' — ' + detail : '')); }
  console.log('  ' + (cond ? 'PASS' : 'FAIL') + ': ' + name +
    (cond || detail === undefined ? '' : '  | ' + String(detail)));
}
function eq(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(name, a === e, 'actual=' + a + ' expected=' + e);
}
const clone = (x) => JSON.parse(JSON.stringify(x));
function deepFreeze(o) {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    Object.keys(o).forEach((k) => deepFreeze(o[k]));
  }
  return o;
}
function isDeepFrozen(o) {
  if (!o || typeof o !== 'object') return Object.isFrozen(o);
  return Object.isFrozen(o) && Object.keys(o).every((k) => isDeepFrozen(o[k]));
}

// ---------------------------------------------------------------------------
// Fixture builders — real-shaped events (buildEventBase / migration shape).
// loc/end are stored verbatim (never defaulted beyond null); team passes
// through RAW (null stays null; only an unspecified team defaults to 'our');
// side is derived here for fixture realism only — the counter never reads it.
// ---------------------------------------------------------------------------
function ev(spec) {
  return {
    id: spec.id,
    time: spec.ms, videoTime: spec.ms, matchTime: spec.ms,
    matchSeconds: spec.ms,
    officialMinute: Math.ceil(spec.ms / 60), second: Math.floor(spec.ms) % 60,
    period: spec.period || '1H',
    label: spec.label, subtype: null, qualifiers: {},
    location: spec.loc === undefined ? null : spec.loc,
    endLocation: spec.end === undefined ? null : spec.end,
    outcome: null,
    playerId: spec.pid === undefined ? null : spec.pid,
    playerOffId: null, playerOnId: null,
    side: spec.team === 'opponent' ? 'against' : 'for',
    team: spec.team === undefined ? 'our' : spec.team,
    sequenceId: null,
    scoreForBefore: 0, scoreAgainstBefore: 0,
    scoreForAfter: null, scoreAgainstAfter: null
  };
}
const pt = (x, y) => ({ x, y });

// Run guards: null on the missing module — every oracle then fails honestly.
const run = (evs, lines) => (HAS ? LB.computeLineBreaks(evs, lines) : null);
const byPlayer = (evs, lines) => (HAS ? LB.lineBreaksByPlayer(evs, lines) : null);

// A tiny shared fixture for the identity checks (both points valid, live 1H
// line 0.5: event 1 breaks it, event 2 ends at-or-behind → derived remainder).
const FIX_A = [
  ev({ id: 1, ms: 100, pid: 'p1', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }),
  ev({ id: 2, ms: 110, pid: 'p2', loc: pt(0.1, 0.5), end: pt(0.2, 0.5) })
];
const LINES_A = { '1H': 0.5 };

// The "wide" crossing fixture: valid points at x = ±1.5 cross ANY live line
// in [-1.5, 1.5) — the liveness oracle's measuring stick.
const wide = (id) => ev({ id, ms: 100, loc: pt(-1.5, 0.5), end: pt(1.5, 0.5) });

// The big partition fixture (LB-5/LB-6/LB-9): 9 our-team events across every
// tail + 3 invisible team-law events. opponentLines carries one dead value
// ('FT': '0.66') that must vanish from the disclosure.
const LINES = { '1H': 0.5, '2H': 0.4, 'ET1': 0.9, 'FT': '0.66' };
const FIX = [
  ev({ id: 1, ms: 100, pid: 'p1', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }),        // 1H: breaking
  ev({ id: 2, ms: 110, pid: 'p2', loc: pt(0.8, 0.5), end: pt(0.9, 0.5) }),          // 1H: startBeyond
  ev({ id: 3, ms: 120, pid: 'p1', loc: pt(0.1, 0.5), end: pt(0.3, 0.5) }),          // 1H: remainder
  ev({ id: 4, ms: 130, pid: 'p4', loc: null, end: pt(0.75, 0.5) }),                 // missing point
  ev({ id: 5, ms: 140, pid: 'p5', loc: pt(0.25, 0.5), end: { x: 'a', y: 0.5 } }),   // invalid point
  ev({ id: 6, ms: 150, pid: 'p6', period: 'ET2', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }), // no line recorded
  ev({ id: 7, ms: 160, pid: 'p7', period: 'FT', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }),  // dead line value
  ev({ id: 8, ms: 170, pid: 'p3', period: '2H', loc: pt(0.2, 0.5), end: pt(0.5, 0.5) }),   // 2H 0.4: breaking
  ev({ id: 9, ms: 180, pid: 'p1', period: '2H', loc: pt(0.2, 0.5), end: pt(0.35, 0.5) }), // 2H: remainder
  // invisible (the team law): never in any tail
  ev({ id: 20, ms: 200, team: 'opponent', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }),
  ev({ id: 21, ms: 210, team: null, loc: pt(0.25, 0.5), end: pt(0.75, 0.5) })
];
{ // side 'for' with NO team field — the legacy field must never be re-derived.
  const sideOnly = ev({ id: 22, ms: 220, loc: pt(0.25, 0.5), end: pt(0.75, 0.5) });
  delete sideOnly.team;
  FIX.push(sideOnly);
}

// ===========================================================================
section('LB-0 — module surface + UMD guards + the absent-engine null law (K1)');
// ===========================================================================
ok('LB-0.1 the module exists (RED-first: absent before the engine lands)', HAS);
ok('LB-0.2 computeLineBreaks exported as a function',
  HAS && typeof LB.computeLineBreaks === 'function');
ok('LB-0.3 lineBreaksByPlayer exported as a function',
  HAS && typeof LB.lineBreaksByPlayer === 'function');
ok('LB-0.4 module surface is exactly the two functions (no extra state)',
  HAS && JSON.stringify(Object.keys(LB).sort()) === '["computeLineBreaks","lineBreaksByPlayer"]');
ok('LB-0.5 no DOM access in the source (pure module: no document., no querySelector, no addEventListener)',
  moduleSrc.length > 0 &&
  moduleSrc.indexOf('document.') === -1 &&
  moduleSrc.indexOf('querySelector') === -1 &&
  moduleSrc.indexOf('addEventListener') === -1,
  'len=' + moduleSrc.length);
ok('LB-0.6 the ONLY src dependency is the pass-endlocation engine (require(\'./pass-endlocation.js\') exactly once)',
  moduleSrc.length > 0 &&
  moduleSrc.indexOf('require(\'./pass-endlocation.js\')') !== -1 &&
  (moduleSrc.match(/require\('\.\//g) || []).length === 1);
ok('LB-0.7 the real PassEndEngine exports pointState as a function (THE classifier — the one authorized DM-2a touch on that file; read-only reuse, zero behavior change)',
  PS !== null);
{
  // Browser-path attach WITH the dependency present (the real engine): run
  // the source in a fresh vm context that provides self with PassEndEngine
  // but NO module — the wrapper must attach LineBreakEngine onto self.
  let attached = null, ctxErr = null;
  try {
    const ctx = { self: { PassEndEngine: PE } };
    vm.runInNewContext(moduleSrc, ctx);
    attached = ctx.self ? ctx.self.LineBreakEngine : null;
  } catch (e) { ctxErr = e.message; }
  ok('LB-0.8 UMD browser path attaches self.LineBreakEngine (window.LineBreakEngine in the renderer)',
    !!attached && typeof attached === 'object' && !ctxErr, ctxErr || typeof attached);
  ok('LB-0.9 the attached surface carries both functions and behaves identically to module.exports',
    HAS && !!attached &&
    typeof attached.computeLineBreaks === 'function' &&
    typeof attached.lineBreaksByPlayer === 'function' &&
    JSON.stringify(attached.computeLineBreaks(FIX_A, LINES_A)) ===
    JSON.stringify(run(FIX_A, LINES_A)));
}
{
  // The absent-engine law (K1: honest absence, never zeros): the browser
  // path with NO PassEndEngine on self → both entry points return null on
  // ANY input, however measured it looks.
  let bare = null, ctxErr2 = null;
  try {
    const ctx = { self: {} };
    vm.runInNewContext(moduleSrc, ctx);
    bare = ctx.self ? ctx.self.LineBreakEngine : null;
  } catch (e) { ctxErr2 = e.message; }
  ok('LB-0.10 absent engine → computeLineBreaks returns null (honest absence, never zeros — the K1 law)',
    !!bare && bare.computeLineBreaks(clone(FIX_A), { '1H': 0.5 }) === null);
  ok('LB-0.11 absent engine → lineBreaksByPlayer returns null (the same null law)',
    !!bare && bare.lineBreaksByPlayer(clone(FIX_A), { '1H': 0.5 }) === null);
  ok('LB-0.12 absent engine: null holds even for empty/absent data shapes (absence is about the engine, not the data)',
    !!bare && bare.computeLineBreaks([], null) === null &&
    bare.lineBreaksByPlayer(null, undefined) === null);
}

// ===========================================================================
section('LB-1 — the ONE pass classifier (spec §3.3, prohibition 4)');
// ===========================================================================
{
  // The pointState boundary table (the engine's own contract): missing
  // (null/undefined) | invalid (present but wrong shape) | valid (finite
  // numeric x and y; in [0,1] NOT required).
  const PT_TABLE = [
    { p: null, want: 'missing' },
    { p: undefined, want: 'missing' },
    { p: { x: '0.5', y: 0.5 }, want: 'invalid' },   // non-numeric x
    { p: { x: 0.5 }, want: 'invalid' },             // missing y
    { p: { x: 0.5, y: NaN }, want: 'invalid' },     // non-finite y
    { p: { x: Infinity, y: 0.5 }, want: 'invalid' },// non-finite x
    { p: [0.5, 0.5], want: 'invalid' },             // array
    { p: 'point', want: 'invalid' },                // non-object
    { p: { x: 0.5, y: 0.5 }, want: 'valid' },
    { p: { x: 0, y: 1 }, want: 'valid' },
    { p: { x: 1.7, y: -0.3 }, want: 'valid' }       // out-of-range is STILL valid
  ];
  eq('LB-1.1 the exported pointState classifies the boundary table exactly (the engine is the authority)',
    PS ? PT_TABLE.map((r) => PS(r.p)) : null,
    PT_TABLE.map((r) => r.want));

  eq('LB-1.2 both points valid + a live line → the measured universe (breaking: 0.25 <= 0.5 < 0.75)',
    run([ev({ id: 1, ms: 100, loc: pt(0.25, 0.5), end: pt(0.75, 0.5) })], { '1H': 0.5 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  eq('LB-1.3 a missing start point → the missing-point tail (regardless of line coverage)',
    run([ev({ id: 1, ms: 100, loc: null, end: pt(0.75, 0.5) })], { '1H': 0.5 }),
    { passesMissingAPoint: 1, passesNoLineForPeriod: 0, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  eq('LB-1.4 a missing end point → the missing-point tail',
    run([ev({ id: 1, ms: 100, loc: pt(0.25, 0.5), end: null })], { '1H': 0.5 }),
    { passesMissingAPoint: 1, passesNoLineForPeriod: 0, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  eq('LB-1.5 an INVALID point (string x) lands in the same tail as a missing one (whatever the reason — one missing-point tail)',
    run([ev({ id: 1, ms: 100, loc: pt(0.25, 0.5), end: { x: 'a', y: 0.5 } })], { '1H': 0.5 }),
    { passesMissingAPoint: 1, passesNoLineForPeriod: 0, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  eq('LB-1.6 out-of-range but valid points stay measured (the famP precedent: point problems take precedence, range never does)',
    run([ev({ id: 1, ms: 100, loc: pt(1.7, -0.3), end: pt(1.9, 0.5) })], { '1H': 0.5 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 0, passesStartBeyondLine: 1, lines: { '1H': 0.5 } });
  eq('LB-1.7 the counter\'s measured universe IS pointState\'s valid, table-wide (8 missing/invalid → one tail; 3 valid → measured: 2 breaking, 1 beyond)',
    run(PT_TABLE.map((r, i) => ev({ id: i + 1, ms: 100, loc: r.p, end: pt(0.75, 0.5) })), { '1H': 0.5 }),
    { passesMissingAPoint: 8, passesNoLineForPeriod: 0, passesMeasured: 3,
      lineBreakingPasses: 2, passesStartBeyondLine: 1, lines: { '1H': 0.5 } });
  ok('LB-1.8 the module uses the ENGINE\'S pointState — never a second classifier (prohibition 4)',
    moduleSrc.length > 0 &&
    moduleSrc.indexOf('pointState') !== -1 &&
    moduleSrc.indexOf('function pointState') === -1);
  eq('LB-1.9 label-agnostic: a Tackle, a Cross, and a label-less crossing are ALL breaking passes (no label list inside — nothing else qualifies or disqualifies)',
    run([
      ev({ id: 1, ms: 100, label: 'Tackle', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }),
      ev({ id: 2, ms: 110, label: 'Cross', loc: pt(0.2, 0.5), end: pt(0.8, 0.5) }),
      ev({ id: 3, ms: 120, label: null, loc: pt(0.3, 0.5), end: pt(0.6, 0.5) })
    ], { '1H': 0.5 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 3,
      lineBreakingPasses: 3, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
}

// ===========================================================================
section('LB-2 — the crossing table (spec §3.3: start INCLUSIVE, end STRICT)');
// ===========================================================================
{
  const one = (loc, end, lineX) =>
    run([ev({ id: 1, ms: 100, loc: pt(loc, 0.5), end: pt(end, 0.5) })], { '1H': lineX });
  eq('LB-2.1 the start boundary is INCLUSIVE: location.x == lineX still breaks (0.5 -> 0.75 over 0.5)',
    one(0.5, 0.75, 0.5),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  eq('LB-2.2 the end boundary is STRICT: endLocation.x == lineX does NOT break (0.25 -> 0.5 over 0.5)',
    one(0.25, 0.5, 0.5),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  eq('LB-2.3 start beyond the line (0.75 -> 0.9 over 0.5): excluded from breaking, COUNTED as startBeyond',
    one(0.75, 0.9, 0.5),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 0, passesStartBeyondLine: 1, lines: { '1H': 0.5 } });
  eq('LB-2.4 both behind the line (0.1 -> 0.4 over 0.5): the derived remainder (no named sum inside)',
    one(0.1, 0.4, 0.5),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  eq('LB-2.5 start beyond stays beyond even when the pass comes BACK (0.9 -> 0.4: it did not cross what it was already past)',
    one(0.9, 0.4, 0.5),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 0, passesStartBeyondLine: 1, lines: { '1H': 0.5 } });
  eq('LB-2.6 start beyond with the end exactly AT the line (0.9 -> 0.5): beyond (the end boundary is strict)',
    one(0.9, 0.5, 0.5),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 0, passesStartBeyondLine: 1, lines: { '1H': 0.5 } });

  const mixed = run([
    ev({ id: 1, ms: 100, loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }),  // breaking
    ev({ id: 2, ms: 110, loc: pt(0.75, 0.5), end: pt(0.9, 0.5) }),    // beyond
    ev({ id: 3, ms: 120, loc: pt(0.1, 0.5), end: pt(0.4, 0.5) }),     // remainder
    ev({ id: 4, ms: 130, loc: pt(0.2, 0.5), end: pt(0.5, 0.5) })      // remainder (end at line)
  ], { '1H': 0.5 });
  eq('LB-2.7 the mixed table envelope (1 breaking, 1 beyond, 2 derived-remainder)', mixed,
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 4,
      lineBreakingPasses: 1, passesStartBeyondLine: 1, lines: { '1H': 0.5 } });
  ok('LB-2.8 partition law: lineBreakingPasses + passesStartBeyondLine <= passesMeasured',
    mixed && mixed.lineBreakingPasses + mixed.passesStartBeyondLine <= mixed.passesMeasured);
  ok('LB-2.9 the derived remainder is computed at render (measured − breaking − beyond = 2), never a named sum',
    mixed && mixed.passesMeasured - mixed.lineBreakingPasses - mixed.passesStartBeyondLine === 2);

  eq('LB-2.10 raw x arithmetic: an out-of-range END still crosses a >1 line (0.9 -> 1.25 over 1.2) — never clamped (a clamp would hide the crossing)',
    one(0.9, 1.25, 1.2),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': 1.2 } });
  eq('LB-2.11 raw x arithmetic: a negative line measures a negative start (-0.5 -> 0 over -0.25) — never clamped (a clamp would flip it to startBeyond)',
    one(-0.5, 0, -0.25),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': -0.25 } });
  eq('LB-2.12 line 0 is a plain live line at our goal line (0 -> 0.25 over 0: 0 <= 0, 0.25 > 0)',
    one(0, 0.25, 0),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': 0 } });
  eq('LB-2.13 line 1 at their goal line: an end exactly at 1 does NOT break (strict, 0.75 -> 1.0 over 1)',
    one(0.75, 1.0, 1),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 1 } });
}

// ===========================================================================
section('LB-3 — line liveness: strictly finite, never coerced (spec §3.1)');
// ===========================================================================
{
  const NOCOV = { passesMissingAPoint: 0, passesNoLineForPeriod: 1, passesMeasured: 0,
    lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: {} };
  eq('LB-3.1 a string line value ("0.66") is NOT a line — never parsed, never coerced',
    run([wide(1)], { '1H': '0.66' }), NOCOV);
  eq('LB-3.2 a null line value is NOT a line',
    run([wide(1)], { '1H': null }), NOCOV);
  eq('LB-3.3 NaN is NOT a line (the finite check — never coerced)',
    run([wide(1)], { '1H': NaN }), NOCOV);
  eq('LB-3.4 Infinity and -Infinity are NOT lines',
    run([wide(1)], { '1H': Infinity, '2H': -Infinity }), NOCOV);
  eq('LB-3.5 an array value is NOT a line',
    run([wide(1)], { '1H': [0.66] }), NOCOV);
  eq('LB-3.6 a negative finite line IS live (-0.25: the wide pass breaks it)',
    run([wide(1)], { '1H': -0.25 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': -0.25 } });
  eq('LB-3.7 a >1 finite line IS live (1.2)',
    run([wide(1)], { '1H': 1.2 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': 1.2 } });
  eq('LB-3.8 zero is a plain finite live line',
    run([wide(1)], { '1H': 0 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': 0 } });
  eq('LB-3.9 one is a plain finite live line (the wide pass 1.5 > 1 breaks it)',
    run([wide(1)], { '1H': 1 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': 1 } });

  eq('LB-3.10 an ABSENT opponentLines (null) → the honest zero-coverage envelope, NOT a null return (measurable → noLine; point-missing still lands in its tail)',
    run([wide(1), ev({ id: 2, ms: 110, loc: null, end: pt(0.75, 0.5) })], null),
    { passesMissingAPoint: 1, passesNoLineForPeriod: 1, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: {} });
  eq('LB-3.11 undefined and non-object opponentLines (42, "x", true) → the same zero-coverage envelope (never crash, never null)',
    [undefined, 42, 'x', true].map((v) => run([wide(1)], v)),
    [NOCOV, NOCOV, NOCOV, NOCOV]);
  eq('LB-3.12 an ARRAY top-level opponentLines never crashes and yields no coverage for string periods (raw lookup)',
    run([wide(1)], ['0.66']), NOCOV);

  {
    const noPeriod = wide(1);
    delete noPeriod.period; // the period is never invented
    eq('LB-3.13 a period-less event is never defaulted into a period (raw lookup finds no line at any real period key)',
      run([noPeriod], { '1H': 0.5 }),
      { passesMissingAPoint: 0, passesNoLineForPeriod: 1, passesMeasured: 0,
        lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
    const a = wide(2); delete a.period;
    const b = wide(3); delete b.period;
    eq('LB-3.14 two period-less events read the SAME raw key (the ELM-1.15 law): a hand-edited line at the literal "undefined" key measures both honestly (stored truth, never normalized)',
      run([a, b], { undefined: 0.5, '1H': 0.6 }),
      { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 2,
        lineBreakingPasses: 2, passesStartBeyondLine: 0, lines: { undefined: 0.5, '1H': 0.6 } });
  }

  eq('LB-3.15 the lines disclosure carries ONLY live entries (dead values dropped; the disclosure stands with zero events)',
    run([], { '1H': 0.5, '2H': 'nope', 'ET1': NaN, 'ET2': Infinity, 'ET3': [0.9], 'PRE_MATCH': null }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
}

// ===========================================================================
section('LB-4 — the team law: ours-only, verbatim, never re-derived (spec §3.3)');
// ===========================================================================
{
  const crossing = (spec) => ev(Object.assign(
    { ms: 100, loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }, spec));

  eq('LB-4.1 only team === "our" is counted: opponent and team-null crossings are invisible even while breaking',
    run([crossing({ id: 1, team: 'our' }), crossing({ id: 2, team: 'opponent' }),
         crossing({ id: 3, team: null })], { '1H': 0.5 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  eq('LB-4.2 team-null is invisible in EVERY tail (a team-null point-missing event counts nowhere)',
    run([
      ev({ id: 1, ms: 100, team: 'our', loc: null, end: pt(0.75, 0.5) }),
      ev({ id: 2, ms: 110, team: null, loc: null, end: pt(0.75, 0.5) })
    ], { '1H': 0.5 }),
    { passesMissingAPoint: 1, passesNoLineForPeriod: 0, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  {
    const sideOnly = crossing({ id: 3 });
    delete sideOnly.team; // side stays 'for' — the legacy field must never be re-derived
    eq('LB-4.3 an event with side "for" but NO team is NOT counted (team is never re-derived from side — the ladder mapped it once at v3)',
      run([sideOnly], { '1H': 0.5 }),
      { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 0,
        lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  }
  eq('LB-4.4 team is read verbatim, never normalized (team "Our" is not "our")',
    run([crossing({ id: 4, team: 'Our' })], { '1H': 0.5 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  {
    const flipped = crossing({ id: 5, team: 'our' });
    flipped.side = 'against'; // weird but stored: team is the ONLY team field read
    eq('LB-4.5 team "our" counts even when side says "against" (team verbatim regardless of side)',
      run([flipped], { '1H': 0.5 }),
      { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
        lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  }
  {
    const TM = [
      crossing({ id: 1, team: 'our' }),                                            // measured, breaking
      ev({ id: 2, ms: 110, team: 'our', loc: pt(0.8, 0.5), end: pt(0.9, 0.5) }),   // measured, beyond
      ev({ id: 3, ms: 120, team: 'our', loc: null, end: pt(0.75, 0.5) }),         // missing point
      ev({ id: 4, ms: 130, team: 'our', period: 'ET2', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }), // no line
      ev({ id: 5, ms: 140, team: 'our', period: 'FT', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }),  // dead value
      crossing({ id: 6, team: 'opponent' }),
      crossing({ id: 7, team: null })
    ];
    const r = run(TM, { '1H': 0.5, 'ET1': 0.9, 'FT': '0.66' });
    ok('LB-4.6 the disjoint partition sums to the our-team event count exactly (5; no event in two tails; invisible teams nowhere)',
      r && r.passesMissingAPoint + r.passesNoLineForPeriod + r.passesMeasured === 5,
      'sum=' + (r ? r.passesMissingAPoint + r.passesNoLineForPeriod + r.passesMeasured : 'n/a'));
  }
}

// ===========================================================================
section('LB-5 — the envelope partition (spec §3.3: disjoint, point problems first)');
// ===========================================================================
{
  const big = run(FIX, LINES);
  eq('LB-5.1 the envelope shape is exactly the six fields (no derived-remainder field, no ratios — counts only, prohibition 5)',
    big ? Object.keys(big).sort() : null,
    ['lineBreakingPasses', 'lines', 'passesMeasured', 'passesMissingAPoint',
     'passesNoLineForPeriod', 'passesStartBeyondLine']);
  eq('LB-5.2 the full fixture envelope (2 missing-point, 2 no-line, 5 measured, 2 breaking, 1 beyond; the dead FT string vanishes from the disclosure; the 3 team-law events invisible)',
    big,
    { passesMissingAPoint: 2, passesNoLineForPeriod: 2, passesMeasured: 5,
      lineBreakingPasses: 2, passesStartBeyondLine: 1,
      lines: { '1H': 0.5, '2H': 0.4, 'ET1': 0.9 } });
  ok('LB-5.3 the disjoint partition sums to the our-team total exactly (2 + 2 + 5 = 9)',
    big && big.passesMissingAPoint + big.passesNoLineForPeriod + big.passesMeasured === 9);
  ok('LB-5.4 partition law: breaking + startBeyond <= measured (2 + 1 <= 5)',
    big && big.lineBreakingPasses + big.passesStartBeyondLine <= big.passesMeasured);
  ok('LB-5.5 the derived remainder (measured − breaking − beyond = 2) is computed at render, never a named sum',
    big && big.passesMeasured - big.lineBreakingPasses - big.passesStartBeyondLine === 2);
  ok('LB-5.6 the disclosure mapping (disjoint reading): "passes with both points" = measured + noLine = 7 — the spec list read as overlapping would double-count',
    big && big.passesMeasured + big.passesNoLineForPeriod === 7);
  ok('LB-5.7 every count is a non-negative integer (no ratios, means, or averages of displacement anywhere inside — prohibition 5)',
    big && [big.passesMissingAPoint, big.passesNoLineForPeriod, big.passesMeasured,
            big.lineBreakingPasses, big.passesStartBeyondLine]
      .every((v) => Number.isInteger(v) && v >= 0));
  {
    const input = { '1H': 0.5 };
    const r1 = run([ev({ id: 1, ms: 100, loc: pt(0.25, 0.5), end: pt(0.75, 0.5) })], input);
    if (r1) r1.lines['2H'] = 0.9; // mutate the COPY
    const r2 = run([ev({ id: 1, ms: 100, loc: pt(0.25, 0.5), end: pt(0.75, 0.5) })], input);
    ok('LB-5.8 lines is a read-only COPY, never the input reference (mutating the output never leaks into the input or a re-run)',
      r1 && r2 && r1.lines !== input && !('2H' in input) && r2.lines['2H'] === undefined &&
      JSON.stringify(input) === '{"1H":0.5}');
  }
}

// ===========================================================================
section('LB-6 — the by-player projection (spec §4; the DM-1b §8.1 pattern)');
// ===========================================================================
{
  eq('LB-6.1 rows only for attributed MEASURED passes: p1 = 1 (breaking + remainder), p2 = 0 (startBeyond — a measured 0, never absent), p3 = 1; unmeasured players have no row (never zero-filled)',
    byPlayer(FIX, LINES), { p1: 1, p2: 0, p3: 1 });
  ok('LB-6.2 a bare integer per player (typeof number — the CSV column\'s shape)',
    HAS && Object.values(byPlayer(FIX, LINES))
      .every((v) => typeof v === 'number' && Number.isInteger(v)));
  eq('LB-6.3 raw string playerId keys (case matters, never normalized)',
    byPlayer([
      ev({ id: 1, ms: 100, pid: 'p1', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }),
      ev({ id: 2, ms: 110, pid: 'P1', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) })
    ], { '1H': 0.5 }),
    { p1: 1, P1: 1 });
  {
    const aug = FIX.concat([ev({ id: 10, ms: 500, loc: pt(0.25, 0.5), end: pt(0.75, 0.5) })]); // no playerId
    const sess = run(aug, LINES);
    const bp = byPlayer(aug, LINES);
    const sum = bp ? Object.values(bp).reduce((a, b) => a + b, 0) : -1;
    ok('LB-6.4 breaking passes without a playerId contribute to the session total only (by-player sum 2 < session total 3)',
      sess && bp && sess.lineBreakingPasses === 3 && sum === 2,
      'sum=' + sum + ' total=' + (sess && sess.lineBreakingPasses));
    ok('LB-6.5 per-player sums <= session total (the projection never exceeds its counter)',
      sess && sum <= sess.lineBreakingPasses);
  }
  {
    const allPid = [
      ev({ id: 1, ms: 100, pid: 'a', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }),
      ev({ id: 2, ms: 110, pid: 'b', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) }),
      ev({ id: 3, ms: 120, pid: 'a', loc: pt(0.8, 0.5), end: pt(0.9, 0.5) }) // startBeyond: a stays 1
    ];
    const s = run(allPid, { '1H': 0.5 });
    const b = byPlayer(allPid, { '1H': 0.5 });
    ok('LB-6.6 when every breaking pass carries a playerId the by-player total === lineBreakingPasses',
      s && b && s.lineBreakingPasses === 2 && b.a === 1 && b.b === 1 &&
      (b.a + b.b) === s.lineBreakingPasses);
  }
  eq('LB-6.7 a non-string playerId never creates a row (raw string keys only)',
    byPlayer([ev({ id: 1, ms: 100, pid: 7, loc: pt(0.25, 0.5), end: pt(0.75, 0.5) })], { '1H': 0.5 }), {});
  eq('LB-6.8 zero coverage → no rows (never zero-filled; an envelope, not an error)', byPlayer(FIX, null), {});
  eq('LB-6.9 non-array events → {} (never a crash)', byPlayer(null, { '1H': 0.5 }), {});
  ok('LB-6.10 deterministic: two calls deep-equal',
    HAS && JSON.stringify(byPlayer(clone(FIX), clone(LINES))) ===
    JSON.stringify(byPlayer(clone(FIX), clone(LINES))));
}

// ===========================================================================
section('LB-7 — the ladder: opponentLines rides the top-level carry-through (spec §3.1, §7.7)');
// ===========================================================================
{
  // RED-state guard: the whole section fails while the module is missing —
  // the ladder laws are re-proven FOR this stage's counter (the suite's
  // 0/N RED law). The version RIDES THE CONSTANT: the exact-value pin is
  // centralized in event-link-check ELM-3.1 (the ratified ride-the-constant
  // amendment class); this suite never names the number.
  const V = SS.SESSION_SCHEMA_VERSION;
  const migrate = SS.migrateSessionData;

  const OL = { '1H': 0.66, '2H': 0.71, 'ET1': 0.55, 'ET2': 0.6 };
  const v8 = {
    __schemaVersion: 8,
    tags: [
      { label: 'Chance', key: '', qualifierGroups: [{ name: 'Size', options: ['Big', 'Regular'] }] },
      { label: 'Goal', key: '1', qualifierGroups: [{ name: 'Own goal', options: ['Yes'] }] },
      { label: 'Press', key: '9', qualifierGroups: [{ name: 'Context', options: ['Set press', 'Counter-press', 'Rest-defence'] }] }
    ],
    events: [
      ev({ id: 1, ms: 100, pid: 'p1', period: '1H', loc: pt(0.25, 0.5), end: pt(0.9, 0.5) }),  // breaks 0.66
      ev({ id: 2, ms: 110, pid: 'p2', period: '1H', loc: pt(0.5, 0.5), end: pt(0.7, 0.5) })   // breaks 0.66
    ],
    squad: [], matchInfo: { opponent: 'X FC' }, matchClock: { period: 'FT' },
    opponentLines: OL
  };

  const out = migrate(clone(v8));
  ok('LB-7.1 a v8 file carrying opponentLines migrates to the CURRENT version with the object verbatim (deep-equal, ET keys included)',
    HAS && out && out.__schemaVersion === V &&
    JSON.stringify(out.opponentLines) === JSON.stringify(OL));
  {
    const clean = clone(v8);
    delete clean.opponentLines;
    const out2 = migrate(clean);
    ok('LB-7.2 never defaulted: a v8 file WITHOUT opponentLines gains no opponentLines key',
      HAS && out2 && !('opponentLines' in out2));
  }
  {
    // A v0 file: team is ABSENT and the ladder derives it from side 'for'
    // at v2 → v3 (the one legal mapping — the read side never re-derives).
    const v0 = {
      events: [{
        id: 1, time: 300, label: 'Pass', side: 'for', playerId: 'p1',
        location: pt(0.25, 0.5), endLocation: pt(0.75, 0.5), period: '1H'
      }],
      tags: [], squad: [], matchInfo: {}, opponentLines: OL
    };
    const out3 = migrate(clone(v0));
    ok('LB-7.3 a v0 file carrying opponentLines rides the coalescer top-level carry-through verbatim, and the ladder derives team from side once (v3) — the counter then reads team, never side',
      HAS && out3 && out3.__schemaVersion === V &&
      JSON.stringify(out3.opponentLines) === JSON.stringify(OL) &&
      out3.events[0].team === 'our');
  }
  {
    const out4 = migrate(clone(v8));
    ok('LB-7.4 idempotent on re-run: migrating the output again returns the same object (early-return identity)',
      HAS && migrate(out4) === out4);
  }
  {
    // Purity, the strong form: the FROZEN input goes through migrate itself
    // — any mutation attempt throws in strict mode.
    const frozen = deepFreeze(clone(v8));
    let outF = null, frozeErr = null;
    try { outF = migrate(frozen); } catch (e) { frozeErr = e.message; }
    ok('LB-7.5 purity: a deep-frozen v8 input passes through migrate intact (frozen, byte-identical, no throw)',
      HAS && !frozeErr && isDeepFrozen(frozen) &&
      JSON.stringify(frozen) === JSON.stringify(v8) && outF !== null,
      frozeErr || '');
  }
  {
    let refused = false;
    try { migrate({ __schemaVersion: V + 1, events: [], tags: [], squad: [] }); }
    catch (e) { refused = /newer version/.test(String(e.message)); }
    ok('LB-7.6 newer-than-current still throws (the refusal probe rides the constant: CURRENT + 1; SESSION_SCHEMA_VERSION is UNCHANGED by this stage)',
      HAS && refused);
  }
  {
    // Ladder + counter integration: the migrated file's events read back
    // through the counter exactly (stored truth, one pipeline).
    const out6 = migrate(clone(v8));
    eq('LB-7.7 the counter reads the migrated file exactly (both 1H passes break the recorded 0.66 line; the ET keys ride verbatim)',
      HAS ? LB.computeLineBreaks(out6.events, out6.opponentLines) : null,
      { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 2,
        lineBreakingPasses: 2, passesStartBeyondLine: 0,
        lines: { '1H': 0.66, '2H': 0.71, 'ET1': 0.55, 'ET2': 0.6 } });
  }
}

// ===========================================================================
section('LB-8 — PRE_MATCH: a writer law, not a counter law (spec §3.1, §7.2 pattern)');
// ===========================================================================
{
  // Spec §3.1: "PRE_MATCH can never carry a line" is a WRITER law — the
  // DM-2b capture UI never offers the input. The counter measures STORED
  // truth: a hand-edited PRE_MATCH line + a PRE_MATCH both-points event
  // measures honestly (the team-agnostic-counter pattern transposed).
  eq('LB-8.1 a PRE_MATCH event in a file with NO PRE_MATCH line → the honest no-line tail',
    run([ev({ id: 1, ms: 100, period: 'PRE_MATCH', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) })],
      { '1H': 0.5 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 1, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
  eq('LB-8.2 a hand-edited PRE_MATCH line measures a PRE_MATCH both-points event honestly (stored truth; the disclosure carries the line)',
    run([ev({ id: 1, ms: 100, period: 'PRE_MATCH', loc: pt(0.25, 0.5), end: pt(0.75, 0.5) })],
      { 'PRE_MATCH': 0.5, '1H': 0.5 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0,
      lines: { 'PRE_MATCH': 0.5, '1H': 0.5 } });
}

// ===========================================================================
section('LB-9 — determinism, purity, honest empty/absent envelopes');
// ===========================================================================
{
  const a = run(clone(FIX), clone(LINES));
  const b = run(clone(FIX), clone(LINES));
  ok('LB-9.1 deterministic: the same inputs give the same envelope twice (stateless, pure)',
    HAS && a && b && JSON.stringify(a) === JSON.stringify(b));
  {
    const frozenFix = deepFreeze(clone(FIX));
    const frozenLines = deepFreeze(clone(LINES));
    const before = JSON.stringify({ f: frozenFix, l: frozenLines });
    const r = run(frozenFix, frozenLines);
    ok('LB-9.2 no mutation: deep-frozen inputs pass through the counter intact (frozen, byte-identical)',
      HAS && r && isDeepFrozen(frozenFix) && isDeepFrozen(frozenLines) &&
      JSON.stringify({ f: frozenFix, l: frozenLines }) === before);
  }
  eq('LB-9.3 empty events + live lines → all-zero counts; the recorded-lines disclosure still shows (independent of events)',
    run([], { '1H': 0.6, '2H': 0.7 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.6, '2H': 0.7 } });
  eq('LB-9.4 empty events + ABSENT opponentLines → the honest zero-coverage envelope, NOT a null return (null is ONLY the absent-engine case)',
    run([], null),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: {} });
  {
    const ZC = { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 0,
      lineBreakingPasses: 0, passesStartBeyondLine: 0, lines: { '1H': 0.5 } };
    eq('LB-9.5 non-array events (null / undefined / 42 / "x") → zero counts, never a crash, never null (the line disclosure stands)',
      [null, undefined, 42, 'x'].map((v) => run(v, { '1H': 0.5 })),
      [ZC, ZC, ZC, ZC]);
  }
  eq('LB-9.6 the by-player projection over non-array events → {} (never a crash)',
    byPlayer(null, { '1H': 0.5 }), {});
  eq('LB-9.7 malformed event entries (null / "x" / 42) are skipped without a crash',
    run([null, 'x', 42, ev({ id: 1, ms: 100, loc: pt(0.25, 0.5), end: pt(0.75, 0.5) })], { '1H': 0.5 }),
    { passesMissingAPoint: 0, passesNoLineForPeriod: 0, passesMeasured: 1,
      lineBreakingPasses: 1, passesStartBeyondLine: 0, lines: { '1H': 0.5 } });
}

// ---------------------------------------------------------------------------
console.log('\nLINE-BREAK CHECK: ' + pass + '/' + (pass + fail) + ' checks passed');
if (fail > 0) {
  console.log('FAILED:');
  failures.forEach((f) => console.log('  - ' + f));
}
process.exit(fail > 0 ? 1 : 0);
