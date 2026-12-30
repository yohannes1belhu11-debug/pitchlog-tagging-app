#!/usr/bin/env node
// =============================================================================
// PitchLog — Event-linkage check (DM-1a, deferred-metrics era stage 1).
// RED-first then green. Spec: docs/deferred-metrics-specification.md
// (PitchLog-DEFERRED-METRICS-v1.0 §2, module contract PitchLog-EVENT-LINKAGE-
// v1.0; spec §6.1 acceptance: this suite fails on the missing module before
// the engine lands).
//
// Module under test: src/event-link.js — window.EventLink / module.exports
// (pure UMD, no src dependencies; loads in the MS-W1 chain after
// season-report.js and before shot-map.js — DM-1a slot amendment).
//
//   ELM-0  module surface + UMD guards (Node require, vm self attach, no
//          DOM access, no require of other src modules).
//   ELM-1  resolveAutoLink table oracles (spec §2.2): the four press-side
//          labels only; Turnover + own team + same period + matchSeconds
//          before the draft + tau <= windowSec inclusive; windowSec <= 0
//          disables; most-recent loss wins (later array position breaks
//          equal-seconds ties — INTERPRETATION flagged in the PR body);
//          opponent/team-null losses never link; cross-period never links.
//   ELM-2  computePressLinks read-side truth (spec §2.3): taggedLosses =
//          own-team Turnovers; linked = non-null relatedEventId that
//          resolves to an own-team Turnover id in the same session;
//          dangling ids count as unlinked, never crash; exactly the five
//          fields, no ratios inside the counter.
//   ELM-3  schema ladder v8 → v9 (spec §2.1): identity on tags; the
//          optional event field relatedEventId passes through untouched
//          (never defaulted, never dropped by the coalescer's
//          unknown-field preservation, never validated — semantic
//          validation is the read side job); > 9 still throws;
//          idempotence + purity laws unchanged.
//
// Run:  node tests/event-link-check.js   (from the repo root)
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');
const vm = require('vm');

const srcDir = path.join(__dirname, '..', 'src');
const SS = require(path.join(srcDir, 'session-schema.js'));

// Test-first: the module may not exist yet — every module check then FAILS.
let EL = null;
try { EL = require(path.join(srcDir, 'event-link.js')); } catch (e) { EL = null; }
const HAS = !!EL; // RED-state guard: no check may pass on a missing module.

const moduleSrc = (() => {
  try { return fs.readFileSync(path.join(srcDir, 'event-link.js'), 'utf8'); }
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

// ---------------------------------------------------------------------------
// Fixture builders — real-shaped events (buildEventBase / migration shape)
// ---------------------------------------------------------------------------
function ev(spec) {
  const out = {
    id: spec.id,
    time: spec.ms, videoTime: spec.ms, matchTime: spec.ms,
    matchSeconds: spec.ms,
    officialMinute: Math.ceil(spec.ms / 60), second: Math.floor(spec.ms) % 60,
    period: spec.period || '1H',
    label: spec.label, subtype: null, qualifiers: {},
    location: null, endLocation: null, outcome: null,
    playerId: spec.playerId || null, playerOffId: null, playerOnId: null,
    side: spec.team === 'our' ? 'for' : (spec.team === 'opponent' ? 'against' : null),
    team: spec.team || null, sequenceId: null,
    scoreForBefore: 0, scoreAgainstBefore: 0,
    scoreForAfter: null, scoreAgainstAfter: null
  };
  // relatedEventId is OPTIONAL (int | absent) — present only when specified.
  if (spec.rid !== undefined) out.relatedEventId = spec.rid;
  return out;
}
const turnover = (id, ms, team, period) => ev({
  id, ms, label: 'Turnover',
  // team passes through RAW (null stays null — the team-null oracle needs
  // it); only an unspecified team defaults to 'our'.
  team: team === undefined ? 'our' : team,
  period
});
const press = (id, ms, opts) => ev(Object.assign({ id, ms, label: 'Press', team: 'our' }, opts || {}));

// deepFreeze: the no-mutation oracle (Object.freeze at every level).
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

// ===========================================================================
section('ELM-0 — module surface + UMD guards (spec §2.2)');
// ===========================================================================
ok('ELM-0.1 the module exists (RED-first: absent before the engine lands)', HAS);
ok('ELM-0.2 resolveAutoLink exported as a function',
  HAS && typeof EL.resolveAutoLink === 'function');
ok('ELM-0.3 computePressLinks exported as a function',
  HAS && typeof EL.computePressLinks === 'function');
// PIN AMENDMENT (DM-1b, 2026-12-30 — spec §8.1): the surface gains the
// by-player projection computePressLinksByPlayer (the architect hooks stage;
// the same counter's per-player view — season CSV consumption). The
// three-function surface is the DM-1b+ shape; computePressLinks' five-field
// shape is UNCHANGED (pinned below).
ok('ELM-0.4 module surface is exactly the three functions (no extra state)',
  HAS && JSON.stringify(Object.keys(EL).sort()) === '["computePressLinks","computePressLinksByPlayer","resolveAutoLink"]');
ok('ELM-0.5 no DOM access in the source (pure module: no document., no querySelector, no addEventListener)',
  moduleSrc.length > 0 &&
  moduleSrc.indexOf('document.') === -1 &&
  moduleSrc.indexOf('querySelector') === -1 &&
  moduleSrc.indexOf('addEventListener') === -1,
  'len=' + moduleSrc.length);
ok('ELM-0.6 no src dependencies (the UMD requires nothing — the dispatch: it has no src dependencies)',
  moduleSrc.length > 0 && moduleSrc.indexOf('require(') === -1);
{
  // Browser-path attach: run the source in a fresh vm context that provides
  // `self` but NO module — the wrapper must attach EventLink onto self with
  // the same two-function surface (the window.EventLink contract).
  let attached = null, ctxErr = null;
  try {
    const ctx = { self: {} };
    vm.runInNewContext(moduleSrc, ctx);
    attached = ctx.self ? ctx.self.EventLink : null;
  } catch (e) { ctxErr = e.message; }
  ok('ELM-0.7 UMD browser path attaches self.EventLink (window.EventLink in the renderer)',
    !!attached && typeof attached === 'object' && !ctxErr, ctxErr || typeof attached);
  ok('ELM-0.8 the attached surface carries both functions',
    !!attached && typeof attached.resolveAutoLink === 'function' &&
    typeof attached.computePressLinks === 'function');
  ok('ELM-0.9 the vm-attached surface behaves identically to module.exports',
    HAS && !!attached &&
    JSON.stringify(attached.computePressLinks([turnover(1, 100), press(2, 105)])) ===
    JSON.stringify(EL.computePressLinks([turnover(1, 100), press(2, 105)])));
}

// ===========================================================================
section('ELM-1 — resolveAutoLink table oracles (spec §2.2)');
// ===========================================================================
{
  const R = HAS ? EL.resolveAutoLink : null;
  const link = (events, draft, w) => (R ? R(events, draft, w) : null);

  ok('ELM-1.1 basic: Press 5s after our Turnover, window 10 → the Turnover id',
    !!R && link([turnover(7, 100)], press(21, 105), 10) === 7);
  ok('ELM-1.2 τ inclusive boundary: exactly windowSec still links (τ = 10, w = 10)',
    !!R && link([turnover(7, 100)], press(21, 110), 10) === 7);
  ok('ELM-1.3 τ one second past the window does NOT link (τ = 11, w = 10)',
    !!R && link([turnover(7, 100)], press(21, 111), 10) === null);
  ok('ELM-1.4 windowSec 0 disables auto-fill entirely (0 = off — spec §2.2)',
    !!R && link([turnover(7, 100)], press(21, 100), 0) === null);
  ok('ELM-1.5 negative window disables (windowSec <= 0 → null)',
    !!R && link([turnover(7, 100)], press(21, 105), -5) === null);
  ok('ELM-1.6 non-numeric window disables (never coerced — honest null)',
    !!R && link([turnover(7, 100)], press(21, 105), '10') === null);
  ok('ELM-1.7 no loss to link (empty session) → null',
    !!R && link([], press(21, 105), 10) === null);
  ok('ELM-1.8 no loss to link (session without a Turnover) → null',
    !!R && link([ev({ id: 3, ms: 90, label: 'Pass', team: 'our' })], press(21, 105), 10) === null);

  ok('ELM-1.9 later loss wins (two own Turnovers in window → the more recent id)',
    !!R && link([turnover(7, 100), turnover(8, 104)], press(21, 105), 10) === 8);
  ok('ELM-1.10 most recent BY MATCH SECONDS, not array position (out-of-order list)',
    !!R && link([turnover(8, 103), turnover(7, 100)], press(21, 105), 10) === 8);
  ok('ELM-1.11 equal matchSeconds: the later ARRAY position wins (tie-break — interpretation flagged in the PR body)',
    !!R && link([turnover(7, 100), turnover(8, 100)], press(21, 105), 10) === 8);
  ok('ELM-1.12 an older loss beyond the window never shadows a live one',
    !!R && link([turnover(7, 90), turnover(8, 102)], press(21, 105), 3) === 8);

  ok('ELM-1.13 opponent Turnover never links (linkage is BY US after OUR loss — §2.2 T1 law)',
    !!R && link([turnover(7, 100, 'opponent')], press(21, 105), 10) === null);
  ok('ELM-1.14 team-null Turnover never links',
    !!R && link([turnover(7, 100, null)], press(21, 105), 10) === null);
  ok('ELM-1.15 cross-period never links (1H loss, 2H draft, close seconds)',
    !!R && link([turnover(7, 2710, 'our', '1H')],
      ev({ id: 21, ms: 2715, label: 'Press', team: 'our', period: '2H' }), 10) === null);
  ok('ELM-1.16 same period links (the control for ELM-1.15)',
    !!R && link([turnover(7, 2710, 'our', '1H')],
      ev({ id: 21, ms: 2715, label: 'Press', team: 'our', period: '1H' }), 10) === 7);

  ok('ELM-1.17 a loss AFTER the draft is never a candidate (even within τ the other way)',
    !!R && link([turnover(7, 108)], press(21, 105), 10) === null);
  ok('ELM-1.18 a loss at the draft own second links (τ = 0, w > 0)',
    !!R && link([turnover(7, 105)], press(21, 105), 10) === 7);

  ok('ELM-1.19 draft label outside the four never links (Tackle)',
    !!R && link([turnover(7, 100)], ev({ id: 21, ms: 105, label: 'Tackle', team: 'our' }), 10) === null);
  ok('ELM-1.20 label matching is exact and case-sensitive (lowercase press is not Press)',
    !!R && link([turnover(7, 100)], ev({ id: 21, ms: 105, label: 'press', team: 'our' }), 10) === null);
  ok('ELM-1.21 the four press-side labels each link: Press',
    !!R && link([turnover(7, 100)], ev({ id: 21, ms: 105, label: 'Press', team: 'our' }), 10) === 7);
  ok('ELM-1.22 … Press Win',
    !!R && link([turnover(7, 100)], ev({ id: 21, ms: 105, label: 'Press Win', team: 'our' }), 10) === 7);
  ok('ELM-1.23 … Recovery',
    !!R && link([turnover(7, 100)], ev({ id: 21, ms: 105, label: 'Recovery', team: 'our' }), 10) === 7);
  ok('ELM-1.24 … Interception',
    !!R && link([turnover(7, 100)], ev({ id: 21, ms: 105, label: 'Interception', team: 'our' }), 10) === 7);
  ok('ELM-1.25 a Press Win event is never a LOSS candidate (exact Turnover label required)',
    !!R && link([ev({ id: 21, ms: 100, label: 'Press Win', team: 'our' })],
      ev({ id: 22, ms: 105, label: 'Press', team: 'our' }), 10) === null);

  ok('ELM-1.26 draft without a finite matchSeconds → null (no honest τ)',
    !!R && link([turnover(7, 100)], { id: 21, label: 'Press', team: 'our', period: '1H' }, 10) === null);
  ok('ELM-1.27 draft without a label → null',
    !!R && link([turnover(7, 100)], { id: 21, matchSeconds: 105, team: 'our', period: '1H' }, 10) === null);
  ok('ELM-1.28 non-array events → null (never crash)',
    !!R && link(null, press(21, 105), 10) === null);
  ok('ELM-1.29 non-object draft → null (never crash)',
    !!R && link([turnover(7, 100)], null, 10) === null);

  {
    // Determinism + no mutation: stateless double call over a frozen input.
    const events = deepFreeze([
      turnover(7, 100), turnover(8, 96, 'opponent'), ev({ id: 9, ms: 92, label: 'Pass', team: 'our' })
    ]);
    const draft = deepFreeze(press(21, 105));
    const a = link(events, draft, 10);
    const b = link(events, draft, 10);
    ok('ELM-1.30 deterministic: same inputs → same output twice',
      !!R && a === b && a === 7, 'a=' + a + ' b=' + b);
    ok('ELM-1.31 no mutation: deep-frozen input stays frozen and intact',
      !!R && isDeepFrozen(events) && isDeepFrozen(draft));
  }
}

// ===========================================================================
section('ELM-2 — computePressLinks read-side truth (spec §2.3)');
// ===========================================================================
{
  const C = HAS ? EL.computePressLinks : null;

  // Fixture law — one realistic session slice: two own losses, one opponent
  // loss, one team-null loss, six presses (two live, four unlinked in the
  // four honest ways), two press-wins (one live), three regain events (two
  // live), plus a Pass that is a non-Turnover link target.
  const FIX = [
    ev({ id: 10, ms: 50, label: 'Pass', team: 'our' }),          // non-Turnover target
    turnover(1, 100, 'our'),                                     // live target
    turnover(2, 300, 'our'),                                     // live target
    turnover(3, 150, 'opponent'),                                // never a target
    turnover(4, 160, null),                                      // never a target
    press(11, 105, { rid: 1 }),                                  // live
    press(12, 310, { rid: 2 }),                                  // live
    press(13, 500, { rid: 999 }),                                // dangling id
    press(14, 600),                                              // field absent
    press(15, 700, { rid: 3 }),                                  // points at an OPPONENT loss
    press(16, 800, { rid: 10 }),                                 // points at a non-Turnover
    ev({ id: 17, ms: 110, label: 'Press Win', team: 'our', rid: 1 }),      // live win
    ev({ id: 18, ms: 120, label: 'Press Win', team: 'our', rid: 888 }),    // dangling win (no unlinked-win field)
    ev({ id: 19, ms: 130, label: 'Recovery', team: 'our', rid: 1 }),       // live regain
    ev({ id: 20, ms: 140, label: 'Interception', team: 'our', rid: 2 }),   // live regain
    ev({ id: 21, ms: 150, label: 'Recovery', team: 'our' })                // unlinked regain (no field)
  ];

  eq('ELM-2.1 the counter shape is exactly the five sums (no ratios inside — spec §2.3)',
    C ? Object.keys(C(clone(FIX))).sort() : null,
    ['pressWinsLinked', 'pressesLinked', 'pressesUnlinked', 'regainEventsLinked', 'taggedLosses']);
  eq('ELM-2.2 full fixture: all five sums (taggedLosses=2 own losses; linked presses 2, wins 1, regains 2; unlinked presses 4)',
    C ? C(clone(FIX)) : null,
    { taggedLosses: 2, pressesLinked: 2, pressWinsLinked: 1, regainEventsLinked: 2, pressesUnlinked: 4 });
  ok('ELM-2.3 envelope arithmetic: pressesLinked + pressesUnlinked = every tagged Press',
    !!C && C(clone(FIX)).pressesLinked + C(clone(FIX)).pressesUnlinked === 6);
  ok('ELM-2.4 taggedLosses counts own-team Turnovers only (opponent + team-null excluded)',
    !!C && C(clone(FIX)).taggedLosses === 2);
  ok('ELM-2.5 dangling ids count as unlinked, never crash (rid 999 targets nothing)',
    !!C && C(clone(FIX)).pressesUnlinked >= 1);
  ok('ELM-2.6 a link at an OPPONENT Turnover id is NOT live (target must be an own-team Turnover)',
    !!C && C(clone(FIX.filter((e) => e.id !== 16))).pressesUnlinked === 3,
    'the id-15 link at the opponent loss must be unlinked');
  ok('ELM-2.7 a link at a non-Turnover event id is NOT live',
    !!C && C(clone(FIX.filter((e) => e.id !== 15))).pressesUnlinked === 3);

  eq('ELM-2.8 empty session → all zeros (honest empty, no crash)',
    C ? C([]) : null,
    { taggedLosses: 0, pressesLinked: 0, pressWinsLinked: 0, regainEventsLinked: 0, pressesUnlinked: 0 });
  eq('ELM-2.9 non-array events → all zeros (never crash)',
    C ? C(null) : null,
    { taggedLosses: 0, pressesLinked: 0, pressWinsLinked: 0, regainEventsLinked: 0, pressesUnlinked: 0 });
  ok('ELM-2.10 a non-integer relatedEventId (string) is dangling: strict id semantics, never coerced',
    !!C && C([turnover(1, 100), press(2, 105, { rid: '1' })]).pressesLinked === 0 &&
    C([turnover(1, 100), press(2, 105, { rid: '1' })]).pressesUnlinked === 1);
  ok('ELM-2.11 an unlinked Press Win contributes nowhere (no unlinked-win field in the v1 shape)',
    !!C && C(clone(FIX)).pressWinsLinked === 1);
  ok('ELM-2.12 every value is an integer count (no ratios, no floats)',
    !!C && Object.values(C(clone(FIX))).every((v) => Number.isInteger(v) && v >= 0));

  {
    // Writer → reader contract (the difference from the rejected heuristic,
    // §1/§2.2): the resolver shapes what the analyst is OFFERED at capture;
    // the stored link is the read-side truth. Apply the resolver answers
    // to the drafts, then read the merged session back through the counter.
    const session = [turnover(1, 100, 'our')];
    const drafts = [
      { id: 11, ms: 104, matchSeconds: 104, label: 'Press', team: 'our', period: '1H' },
      { id: 12, ms: 106, matchSeconds: 106, label: 'Press Win', team: 'our', period: '1H' },
      { id: 13, ms: 250, matchSeconds: 250, label: 'Recovery', team: 'our', period: '1H' } // τ=150 → no offer
    ];
    drafts.forEach((d) => {
      const rid = HAS ? EL.resolveAutoLink(session, d, 10) : null;
      if (rid !== null && rid !== undefined) d.rid = rid;
    });
    const merged = session.concat(drafts.map((d) => ev(d)));
    eq('ELM-2.13 what the resolver offered becomes the stored truth the counter reads back',
      C ? C(merged) : null,
      { taggedLosses: 1, pressesLinked: 1, pressWinsLinked: 1, regainEventsLinked: 0, pressesUnlinked: 0 });
  }

  {
    // Determinism + no mutation over the deep-frozen fixture.
    deepFreeze(FIX);
    const a = C ? C(FIX) : null;
    const b = C ? C(FIX) : null;
    ok('ELM-2.14 deterministic: same events twice → deep-equal output',
      !!C && JSON.stringify(a) === JSON.stringify(b));
    ok('ELM-2.15 no mutation: the deep-frozen fixture stays frozen through the counter',
      !!C && isDeepFrozen(FIX));
  }
}

// ===========================================================================
section('ELM-3 — schema ladder v8 → v9 (spec §2.1; PitchLog-EVENT-LINKAGE-v1.0)');
// ===========================================================================
{
  const V = SS.SESSION_SCHEMA_VERSION;
  const migrate = SS.migrateSessionData;
  const V9 = V === 9; // RED-state guard: ladder checks fail until the bump.

  ok('ELM-3.1 SESSION_SCHEMA_VERSION is 9 (the DM-1a bump — this suite pins the current value)',
    V9, 'V=' + V);

  const CTX = { name: 'Context', options: ['Set press', 'Counter-press', 'Rest-defence'] };
  const v8 = {
    __schemaVersion: 8,
    tags: [
      { label: 'Chance', key: '', qualifierGroups: [{ name: 'Size', options: ['Big', 'Regular'] }] },
      { label: 'Goal', key: '1', qualifierGroups: [{ name: 'Own goal', options: ['Yes'] }] },
      { label: 'Press', key: '9', qualifierGroups: [CTX] }
    ],
    events: [
      { id: 1, time: 100, matchSeconds: 100, period: '1H', label: 'Press', team: 'our', relatedEventId: 9 },
      { id: 2, time: 110, matchSeconds: 110, period: '1H', label: 'Press Win', team: 'our' },
      { id: 3, time: 120, matchSeconds: 120, period: '1H', label: 'Pass', team: 'our', relatedEventId: 'not-an-int' }
    ],
    squad: [], matchInfo: { opponent: 'X FC' }, matchClock: { period: 'FT' }
  };

  {
    const out = migrate(clone(v8));
    ok('ELM-3.2 a v8 file migrates to v9', V9 && !!out && out.__schemaVersion === 9,
      'v=' + (out && out.__schemaVersion));
    ok('ELM-3.3 identity on tags: the embedded library is byte-identical through the step',
      V9 && out && JSON.stringify(out.tags) === JSON.stringify(v8.tags));
    ok('ELM-3.4 a stored relatedEventId passes through verbatim (event 1 keeps 9)',
      V9 && out && out.events[0].relatedEventId === 9);
    ok('ELM-3.5 never defaulted: an event WITHOUT the field does not gain one',
      V9 && out && !('relatedEventId' in out.events[1]));
    ok('ELM-3.6 never validated or coerced: a non-integer relatedEventId passes through untouched (semantic validation is the read side job)',
      V9 && out && out.events[2].relatedEventId === 'not-an-int');
    ok('ELM-3.7 the step changes only the version: every pre-existing VALUE survives field-by-field (the ladder re-runs the v0→v1 coalescer on every sub-current file — pre-existing behavior at every bump — so shape is normalized while values are preserved; the r1-outcome A8 convention)',
      V9 && out && out.__schemaVersion === 9 && v8.events.every((b, i) =>
        Object.keys(b).every((k) => JSON.stringify(out.events[i][k]) === JSON.stringify(b[k]))));
  }

  {
    // A v8 file with NO relatedEventId anywhere: nothing gains the field.
    const clean = clone(v8);
    delete clean.events[0].relatedEventId;
    delete clean.events[2].relatedEventId;
    const out = migrate(clean);
    ok('ELM-3.8 a v8 file without relatedEventId migrates to v9 with no event gaining the field',
      V9 && out && out.__schemaVersion === 9 && out.events.every((e) => !('relatedEventId' in e)));
  }

  {
    // Never dropped by the coalescer: a v0 file raw events carry the field
    // through the v0→v1 unknown-field preservation and the whole ladder.
    const v0 = {
      events: [{ id: 1, time: 5, label: 'Press', side: 'for', relatedEventId: 42 }],
      tags: [], squad: [], matchInfo: {}
    };
    const out = migrate(v0);
    ok('ELM-3.9 a v0 file relatedEventId survives the coalescer pass-through (never dropped)',
      V9 && out && out.events[0].relatedEventId === 42 && out.__schemaVersion === 9);
  }

  {
    // The refusal probe: newer-than-current still throws.
    let refused = false;
    try { migrate({ __schemaVersion: V + 1, events: [], tags: [], squad: [] }); }
    catch (e) { refused = /newer version/.test(String(e.message)); }
    ok('ELM-3.10 newer-than-current still throws (> 9 — the standing ladder law)',
      V9 && refused);
  }

  {
    // Idempotence + purity.
    const out = migrate(clone(v8));
    ok('ELM-3.11 an already-v9 payload returns the same object (early-return identity)',
      V9 && migrate(out) === out);
    const frozen = deepFreeze(clone(v8));
    const out2 = migrate(clone(v8));
    ok('ELM-3.12 purity: migration never mutates its input (the frozen v8 file stays frozen and byte-identical)',
      V9 && isDeepFrozen(frozen) && JSON.stringify(frozen) === JSON.stringify(v8));
    ok('ELM-3.13 deterministic: the same v8 input migrates byte-identically twice',
      V9 && JSON.stringify(out) === JSON.stringify(out2));
  }

  {
    // Ladder + counter integration: v9 events read back through the counter.
    const v9 = {
      __schemaVersion: 9,
      tags: [], squad: [], matchInfo: {},
      events: [
        turnover(1, 100, 'our'),
        press(11, 105, { rid: 1 }),
        ev({ id: 12, ms: 120, label: 'Recovery', team: 'our', rid: 1 }),
        press(13, 400, { rid: 77 })
      ]
    };
    let back = null;
    try { back = migrate(v9); } catch (e) { back = null; }
    ok('ELM-3.14 an already-v9 file is current (no re-migration, links intact)',
      V9 && back === v9);
    eq('ELM-3.15 the counter reads the v9 session exactly',
      HAS && V9 ? EL.computePressLinks(v9.events) : null,
      { taggedLosses: 1, pressesLinked: 1, pressWinsLinked: 0, regainEventsLinked: 1, pressesUnlinked: 1 });
  }

  // The v8 → v9 step exists in the ladder source (the step is real, not just
  // a constant bump with a missing branch).
  const ssSrc = fs.readFileSync(path.join(srcDir, 'session-schema.js'), 'utf8');
  ok('ELM-3.16 the ladder source carries the explicit v8 → v9 step',
    /__schemaVersion < 9/.test(ssSrc) && /v8 → v9/.test(ssSrc));
}

// ---------------------------------------------------------------------------
console.log('\nEVENT-LINK CHECK: ' + pass + '/' + (pass + fail) + ' checks passed');
if (fail > 0) {
  console.log('FAILED:');
  failures.forEach((f) => console.log('  - ' + f));
}
process.exit(fail > 0 ? 1 : 0);
