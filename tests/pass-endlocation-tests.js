// PitchLog — Pass End-Location Engine V1 tests (spec §13.1). Node,
// pure-function style (no GUI), mirroring the conventions of the other
// suites: ok()/eq() counters, explicit process.exit.
//
// Spec: docs/pass-endlocation-specification.md (PitchLog-PASS-ENDLOCATION-SPEC-v1.0)
// Engine under test: src/pass-endlocation.js — window.PassEndEngine / module.exports.
//
// Oracles are HAND-COMPUTED with FP-exact coordinates where a boundary is
// exercised (dx = 0.5 − 0.25 is exactly 0.25 in IEEE-754; 0.35 − 0.1 is NOT —
// the raw-comparison law, spec §3.1, is why the boundary fixture must be dyadic).

'use strict';

const path = require('path');

// Test-first: the engine may not exist yet — every check then FAILS.
let PE = null;
try { PE = require(path.join(__dirname, '..', 'src', 'pass-endlocation.js')); } catch (e) { PE = null; }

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

const ev = (label, side, loc, end) => ({ label, side, location: loc, endLocation: end });
// PE may be null (RED-first): fail the checks that need it instead of throwing.
function need(label) { if (!PE) { ok(label, false, 'engine module missing'); return false; } return true; }
function fam(r, k) { return r.metrics[k]; }

// ---------------------------------------------------------------------------
// ZF — pinned fixtures: the nine zone strings (byte-exact, middle dot) and
// the zone helpers on SAFE inputs (spec §13.1; analytics.js is the authority)
// ---------------------------------------------------------------------------

section('ZF — pinned zone fixtures & helper boundaries');
{
  const expectedZones = [
    'Defensive third · Left channel', 'Defensive third · Central channel', 'Defensive third · Right channel',
    'Middle third · Left channel', 'Middle third · Central channel', 'Middle third · Right channel',
    'Attacking third · Left channel', 'Attacking third · Central channel', 'Attacking third · Right channel'
  ];
  eq('ZF1 params.zoneKeys pinned byte-exact (nine, middle dot)',
    PE ? PE.computePassEndMetrics([]).params.zoneKeys : null, expectedZones);
  eq('ZF2 thirds pinned', PE ? PE.computePassEndMetrics([]).params.thirds : null,
    ['Defensive third', 'Middle third', 'Attacking third']);
  eq('ZF3 channels pinned', PE ? PE.computePassEndMetrics([]).params.channels : null,
    ['Left channel', 'Central channel', 'Right channel']);
  eq('ZF4 orientation echo byte-exact (T2)',
    PE ? PE.computePassEndMetrics([]).params.orientation : null,
    'T2: x=0 our goal line, x=1 opponent goal line; y=0 Left channel edge');
  eq('ZF5 constant echo dx ≥ 0.25', PE ? PE.computePassEndMetrics([]).params.progressiveMinDx : null, 0.25);
  // safe-input helper boundaries: x = 0.1 / 0.5 / 0.9 across the three thirds,
  // y = 0.1 / 0.5 / 0.9 across the three channels
  eq('ZF6 zoneKeyFor thirds grid (x sweep, central y)',
    PE ? [PE.zoneKeyFor({ x: 0.1, y: 0.5 }), PE.zoneKeyFor({ x: 0.5, y: 0.5 }), PE.zoneKeyFor({ x: 0.9, y: 0.5 })] : null,
    ['Defensive third · Central channel', 'Middle third · Central channel', 'Attacking third · Central channel']);
  eq('ZF7 zoneKeyFor channels grid (y sweep, middle x)',
    PE ? [PE.zoneKeyFor({ x: 0.5, y: 0.1 }), PE.zoneKeyFor({ x: 0.5, y: 0.5 }), PE.zoneKeyFor({ x: 0.5, y: 0.9 })] : null,
    ['Middle third · Left channel', 'Middle third · Central channel', 'Middle third · Right channel']);
  eq('ZF8 zoneKeyFor corners', PE ? [PE.zoneKeyFor({ x: 0, y: 0 }), PE.zoneKeyFor({ x: 1, y: 1 })] : null,
    ['Defensive third · Left channel', 'Attacking third · Right channel']);
  eq('ZF9 zoneKeyFor missing point → Unlocated', PE ? PE.zoneKeyFor(null) : null, 'Unlocated');
  eq('ZF10 thirdFor/channelFor',
    PE ? [PE.thirdFor({ x: 0.9, y: 0.1 }), PE.channelFor({ x: 0.9, y: 0.1 })] : null,
    ['Attacking third', 'Left channel']);
}

// ---------------------------------------------------------------------------
// PM — progressive passes (measured): boundary, sign rule, unattributed
// ---------------------------------------------------------------------------

section('PM — progressive boundary & side rules');
{
  if (!need('PM0 engine present')) { finish(); return; }
  let r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 })]);
  eq('PM1 dx=0.40 for → num 1, den 1, value 1', [fam(r, 'progressivePasses').num, fam(r, 'progressivePasses').den, fam(r, 'progressivePasses').value], [1, 1, 1]);
  eq('PM2 perSide.for', fam(r, 'progressivePasses').perSide.for, 1);

  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.25, y: 0.5 }, { x: 0.5, y: 0.5 })]);
  eq('PM3 dx=0.25 exactly (FP-exact pair) counts — inclusive boundary', fam(r, 'progressivePasses').num, 1);

  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.25, y: 0.5 }, { x: 0.4999, y: 0.5 })]);
  eq('PM4 dx=0.2499 does not count; value 0 is an honest zero (den > 0)',
    [fam(r, 'progressivePasses').num, fam(r, 'progressivePasses').value], [0, 0]);

  r = PE.computePassEndMetrics([ev('Pass', 'against', { x: 0.8, y: 0.5 }, { x: 0.5, y: 0.5 })]);
  eq('PM5 against dx=−0.30 counts (their attacking direction under T2)', fam(r, 'progressivePasses').num, 1);

  r = PE.computePassEndMetrics([ev('Pass', 'against', { x: 0.5, y: 0.5 }, { x: 0.8, y: 0.5 })]);
  eq('PM6 against dx=+0.30 (toward OUR goal) does not count', fam(r, 'progressivePasses').num, 0);

  r = PE.computePassEndMetrics([ev('Pass', null, { x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 })]);
  eq('PM7 side-null → unattributed bucket, never folded; num 0, value 0',
    [fam(r, 'progressivePasses').num, fam(r, 'progressivePasses').unattributed, fam(r, 'progressivePasses').perSide.unattributed], [0, 1, 0]);

  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.9, y: 0.5 }, { x: 0.1, y: 0.5 })]);
  eq('PM8 backward pass (dx=−0.80 for) is a non-qualifying candidate, not excluded',
    [fam(r, 'progressivePasses').num, fam(r, 'progressivePasses').den, fam(r, 'progressivePasses').excluded.noEnd], [0, 1, 0]);
}

// ---------------------------------------------------------------------------
// SW — switches of play (measured): truth table
// ---------------------------------------------------------------------------

section('SW — switch truth table (L↔R exactly, either order)');
{
  if (!need('SW0 engine present')) { finish(); return; }
  let r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.9 })]);
  eq('SW1 L→R counts, perSide.for', [fam(r, 'switchesOfPlay').num, fam(r, 'switchesOfPlay').perSide.for], [1, 1]);
  r = PE.computePassEndMetrics([ev('Pass', 'against', { x: 0.5, y: 0.9 }, { x: 0.5, y: 0.1 })]);
  eq('SW2 R→L counts, perSide.against', [fam(r, 'switchesOfPlay').num, fam(r, 'switchesOfPlay').perSide.against], [1, 1]);
  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.5 })]);
  eq('SW3 L→C is NOT a switch', fam(r, 'switchesOfPlay').num, 0);
  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.5, y: 0.5 }, { x: 0.2, y: 0.5 })]);
  eq('SW4 C→C is NOT a switch', fam(r, 'switchesOfPlay').num, 0);
  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.5, y: 0.4 }, { x: 0.5, y: 0.6 })]);
  eq('SW5 L→L is NOT a switch', fam(r, 'switchesOfPlay').num, 0);
  r = PE.computePassEndMetrics([ev('Pass', null, { x: 0.5, y: 0.05 }, { x: 0.5, y: 0.95 })]);
  eq('SW6 side-agnostic count: side-null switch counts, breakdown shows it',
    [fam(r, 'switchesOfPlay').num, fam(r, 'switchesOfPlay').perSide.unattributed], [1, 1]);
}

// ---------------------------------------------------------------------------
// FT — final-third entries (via pass): both sides + honest name
// ---------------------------------------------------------------------------

section('FT — final-third rule, both sides, honest naming');
{
  if (!need('FT0 engine present')) { finish(); return; }
  let r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.4, y: 0.5 }, { x: 0.9, y: 0.5 })]);
  eq('FT1 for: Middle→Attacking counts', [fam(r, 'finalThirdEntries').num, fam(r, 'finalThirdEntries').perSide.for], [1, 1]);
  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.9, y: 0.5 }, { x: 0.95, y: 0.5 })]);
  eq('FT2 for: start already Attacking (start == end third) does NOT count',
    [fam(r, 'finalThirdEntries').num, fam(r, 'finalThirdEntries').den], [0, 1]);
  r = PE.computePassEndMetrics([ev('Pass', 'against', { x: 0.9, y: 0.5 }, { x: 0.1, y: 0.5 })]);
  eq('FT3 against: Attacking→Defensive counts', fam(r, 'finalThirdEntries').num, 1);
  r = PE.computePassEndMetrics([ev('Pass', 'against', { x: 0.1, y: 0.5 }, { x: 0.05, y: 0.5 })]);
  eq('FT4 against: start already Defensive does NOT count', fam(r, 'finalThirdEntries').num, 0);
  r = PE.computePassEndMetrics([ev('Pass', null, { x: 0.4, y: 0.5 }, { x: 0.9, y: 0.5 })]);
  eq('FT5 side-null → unattributed, num 0', [fam(r, 'finalThirdEntries').num, fam(r, 'finalThirdEntries').unattributed], [0, 1]);
  eq('FT6 honest names byte-exact (§8)', [fam(r, 'progressivePasses').name, fam(r, 'switchesOfPlay').name, fam(r, 'finalThirdEntries').name],
    ['Progressive Passes (measured)', 'Switches of Play (measured)', 'Final-Third Entries (via pass)']);
  eq('FT7 no bare family keys slip through', Object.keys(r.metrics), ['progressivePasses', 'switchesOfPlay', 'finalThirdEntries']);
}

// ---------------------------------------------------------------------------
// OOR — out-of-range: in displacement arithmetic, out of zone rules
// ---------------------------------------------------------------------------

section('OOR — out-of-range handling (spec §3 validity)');
{
  if (!need('OOR0 engine present')) { finish(); return; }
  let r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.5, y: 0.5 }, { x: 1.5, y: 0.5 })]);
  eq('OOR1 end OOR: progressive still counts (arithmetic includes OOR) + visibility',
    [fam(r, 'progressivePasses').num, fam(r, 'progressivePasses').excluded.outOfRange], [1, 1]);
  eq('OOR2 end OOR blocks the switch rule', [fam(r, 'switchesOfPlay').num, fam(r, 'switchesOfPlay').excluded.outOfRange], [0, 1]);
  eq('OOR3 end OOR blocks the final-third rule', [fam(r, 'finalThirdEntries').num, fam(r, 'finalThirdEntries').excluded.outOfRange], [0, 1]);
  eq('OOR4 OOR event is still in den (valid start point)', fam(r, 'progressivePasses').den, 1);
  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 1.2, y: 0.5 }, { x: 0.1, y: 0.5 })]);
  eq('OOR5 START OOR: no zone rule (start channel/third underivable), no progressive (dx=−1.1 for)',
    [fam(r, 'switchesOfPlay').num, fam(r, 'finalThirdEntries').num, fam(r, 'progressivePasses').num, fam(r, 'progressivePasses').excluded.outOfRange], [0, 0, 0, 1]);
  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.5, y: 0.5 }, { x: 0.5, y: 1.4 })]);
  eq('OOR6 OOR y is caught too (not just x)',
    [fam(r, 'switchesOfPlay').num, fam(r, 'switchesOfPlay').excluded.outOfRange], [0, 1]);
}

// ---------------------------------------------------------------------------
// MS — missing & invalid shapes → excluded buckets; P5 n/a
// ---------------------------------------------------------------------------

section('MS — missing/invalid classification & P5');
{
  if (!need('MS0 engine present')) { finish(); return; }
  let r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.5, y: 0.5 }, null)]);
  eq('MS1 noEnd: in den, not a candidate', [fam(r, 'progressivePasses').den, fam(r, 'progressivePasses').excluded.noEnd, fam(r, 'progressivePasses').num], [1, 1, 0]);
  r = PE.computePassEndMetrics([ev('Pass', 'for', null, { x: 0.5, y: 0.5 })]);
  eq('MS2 noStart: den 0 → value null (P5 n/a, never fabricated 0)',
    [fam(r, 'progressivePasses').den, fam(r, 'progressivePasses').value, fam(r, 'progressivePasses').excluded.noStart], [0, null, 1]);
  eq('MS3 completeness share honest 0 on a 1-event universe with no both-located event (n/a only at total 0)',
    r.completeness.share.value, 0);
  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.5, y: 0.5 }, 'oops')]);
  eq('MS4 string end → invalid (all families)', [fam(r, 'progressivePasses').excluded.invalid, fam(r, 'switchesOfPlay').excluded.invalid, fam(r, 'finalThirdEntries').excluded.invalid], [1, 1, 1]);
  r = PE.computePassEndMetrics([ev('Pass', 'for', [0.1, 0.2], { x: 0.5, y: 0.5 })]);
  eq('MS5 array start → invalid (spec §4 shape law)', fam(r, 'progressivePasses').excluded.invalid, 1);
  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: NaN, y: 0.5 }, { x: 0.5, y: 0.5 })]);
  eq('MS6 non-finite x → invalid', fam(r, 'progressivePasses').excluded.invalid, 1);
  r = PE.computePassEndMetrics([ev('Pass', 'for', { x: 0.5 }, { x: 0.5, y: 0.5 })]);
  eq('MS7 partial point (y missing) → invalid', fam(r, 'progressivePasses').excluded.invalid, 1);
  r = PE.computePassEndMetrics([ev('Pass', 'for', 'oops', null)]);
  eq('MS8 invalid beats noStart (precedence: invalid > noStart)', fam(r, 'progressivePasses').excluded.invalid, 1);
}

// ---------------------------------------------------------------------------
// RC — reconciliation batch 1: eight fully classified events, every number
// hand-computed (E1..E8)
// ---------------------------------------------------------------------------

section('RC1 — eight-event reconciliation (all families)');
{
  if (!need('RC0 engine present')) { finish(); return; }
  const batch = [
    ev('Pass', 'for', { x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 }),    // E1 progressive
    ev('Pass', 'for', { x: 0.25, y: 0.5 }, { x: 0.5, y: 0.5 }),   // E2 boundary inclusive
    ev('Pass', 'for', { x: 0.25, y: 0.5 }, { x: 0.4999, y: 0.5 }),// E3 near-miss
    ev('Pass', 'against', { x: 0.8, y: 0.5 }, { x: 0.5, y: 0.5 }),// E4 against progressive
    ev('Pass', null, { x: 0.2, y: 0.5 }, { x: 0.8, y: 0.5 }),     // E5 side-null (prog+FT unattributed)
    ev('Cross', 'for', { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.9 }),   // E6 switch (for)
    ev('Shot', null, { x: 0.4, y: 0.5 }, { x: 0.9, y: 0.5 }),     // E7 side-null (FT unattributed)
    ev('Pass', 'for', { x: 0.9, y: 0.5 }, { x: 0.1, y: 0.5 })     // E8 backward, start Attacking
  ];
  const r = PE.computePassEndMetrics(batch);
  eq('RC1 progressive: den 8, num 3 (E1,E2,E4), unattributed 2 (E5,E7), value 3',
    [fam(r, 'progressivePasses').den, fam(r, 'progressivePasses').num, fam(r, 'progressivePasses').unattributed, fam(r, 'progressivePasses').value], [8, 3, 2, 3]);
  eq('RC2 progressive perSide: for 2 (E1,E2), against 1 (E4), unattributed 0 (side-null never qualify)',
    [fam(r, 'progressivePasses').perSide.for, fam(r, 'progressivePasses').perSide.against, fam(r, 'progressivePasses').perSide.unattributed], [2, 1, 0]);
  eq('RC3 progressive perLabel: Pass den 6 num 3; Cross 1/0; Shot 1/0; first-appearance order',
    fam(r, 'progressivePasses').perLabel,
    [{ label: 'Pass', num: 3, den: 6 }, { label: 'Cross', num: 0, den: 1 }, { label: 'Shot', num: 0, den: 1 }]);
  eq('RC4 switches: den 8, num 1 (E6 only), family unattributed 0, perSide.for 1',
    [fam(r, 'switchesOfPlay').den, fam(r, 'switchesOfPlay').num, fam(r, 'switchesOfPlay').unattributed, fam(r, 'switchesOfPlay').perSide.for], [8, 1, 0, 1]);
  eq('RC5 final-third: den 8, num 0, unattributed 2 (E5,E7), value 0 (honest zero)',
    [fam(r, 'finalThirdEntries').den, fam(r, 'finalThirdEntries').num, fam(r, 'finalThirdEntries').unattributed, fam(r, 'finalThirdEntries').value], [8, 0, 2, 0]);
  eq('RC6 completeness: total 8, withStart 8, withEnd 8, both 8, share 100',
    [r.completeness.total, r.completeness.withStart, r.completeness.withEnd, r.completeness.bothLocated, r.completeness.share.value], [8, 8, 8, 8, 100]);
  eq('RC7 den reconciliation: den = total − noStart − invalid (per family)',
    [8 - fam(r, 'progressivePasses').excluded.noStart - fam(r, 'progressivePasses').excluded.invalid,
     8 - fam(r, 'switchesOfPlay').excluded.noStart - fam(r, 'switchesOfPlay').excluded.invalid,
     8 - fam(r, 'finalThirdEntries').excluded.noStart - fam(r, 'finalThirdEntries').excluded.invalid],
    [fam(r, 'progressivePasses').den, fam(r, 'switchesOfPlay').den, fam(r, 'finalThirdEntries').den]);
}

// ---------------------------------------------------------------------------
// RC2 — reconciliation batch 2: excluded buckets (missing/invalid/OOR mixed)
// ---------------------------------------------------------------------------

section('RC2 — excluded-bucket reconciliation (all families)');
{
  if (!need('RC2.0 engine present')) { finish(); return; }
  const batch = [
    ev('Pass', 'for', { x: 0.5, y: 0.5 }, { x: 1.5, y: 0.5 }), // F1 OOR end → progressive num
    ev('Pass', 'for', { x: 0.5, y: 0.5 }, null),               // F2 noEnd
    ev('Pass', 'for', null, { x: 0.5, y: 0.5 }),               // F3 noStart
    ev('Pass', 'for', { x: 0.5, y: 0.5 }, 'oops'),             // F4 invalid end
    ev('Pass', 'for', 'oops', null),                           // F5 invalid start (beats noStart)
    ev('Pass', 'for', { x: 0.5, y: 0.5 }, { x: 0.5, y: NaN }), // F6 invalid end (non-finite)
    ev('Pass', 'for', { x: 1.2, y: 0.5 }, { x: 0.1, y: 0.5 }), // F7 OOR start → near-miss in prog
    ev('Pass', null, { x: 0.5, y: 0.05 }, { x: 0.5, y: 0.95 }) // F8 side-null switch
  ];
  const r = PE.computePassEndMetrics(batch);
  eq('RC2.1 progressive: den 4 (F1,F2,F7,F8), num 1 (F1), unattributed 1 (F8), noEnd 1 (F2)',
    [fam(r, 'progressivePasses').den, fam(r, 'progressivePasses').num, fam(r, 'progressivePasses').unattributed, fam(r, 'progressivePasses').excluded.noEnd], [4, 1, 1, 1]);
  eq('RC2.2 progressive excluded: noStart 1 (F3), invalid 3 (F4,F5,F6), outOfRange 2 (F1,F7 visibility)',
    [fam(r, 'progressivePasses').excluded.noStart, fam(r, 'progressivePasses').excluded.invalid, fam(r, 'progressivePasses').excluded.outOfRange], [1, 3, 2]);
  eq('RC2.3 switches: OOR disqualifies (F1,F7), so num 1 (F8 side-null) + outOfRange 2',
    [fam(r, 'switchesOfPlay').num, fam(r, 'switchesOfPlay').perSide.unattributed, fam(r, 'switchesOfPlay').excluded.outOfRange], [1, 1, 2]);
  eq('RC2.4 final-third: num 0, unattributed 1 (F8), outOfRange 2, noEnd 1',
    [fam(r, 'finalThirdEntries').num, fam(r, 'finalThirdEntries').unattributed, fam(r, 'finalThirdEntries').excluded.outOfRange, fam(r, 'finalThirdEntries').excluded.noEnd], [0, 1, 2, 1]);
  eq('RC2.5 completeness: total 8, withStart 6 (F4 and F6 have VALID starts; their ends are the invalid part), withEnd 4, both 3, outOfRangeBoth 2, share 37.5',
    [r.completeness.total, r.completeness.withStart, r.completeness.withEnd, r.completeness.bothLocated, r.completeness.outOfRangeBoth, r.completeness.share.value],
    [8, 6, 4, 3, 2, 37.5]);
  eq('RC2.6 den = total − noStart − invalid holds with invalid end (F4/F6 out of den)',
    8 - fam(r, 'switchesOfPlay').excluded.noStart - fam(r, 'switchesOfPlay').excluded.invalid, fam(r, 'switchesOfPlay').den);
}

// ---------------------------------------------------------------------------
// PD — purity & determinism (spec §7)
// ---------------------------------------------------------------------------

section('PD — purity (deep-compare) & determinism (double-run)');
{
  if (!need('PD0 engine present')) { finish(); return; }
  const batch = [
    ev('Pass', 'for', { x: 0.2, y: 0.5 }, { x: 0.6, y: 0.5 }),
    ev('Pass', 'for', { x: 0.2, y: 0.5 }, null),
    ev('Cross', null, { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.9 }),
    ev('Shot', 'against', { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.1 }),
    ev('Pass', 'for', { x: 0.5, y: 0.5 }, 'garbage')
  ];
  const before = JSON.stringify(batch);
  const r1 = PE.computePassEndMetrics(batch);
  const after = JSON.stringify(batch);
  eq('PD1 input events never mutated (deep-compare before/after)', before, after);
  const r2 = PE.computePassEndMetrics(batch);
  eq('PD2 determinism: double-run byte-identical', JSON.stringify(r1), JSON.stringify(r2));
  eq('PD3 non-array input → honest empty envelope (no throw)',
    [PE.computePassEndMetrics(null).completeness.total, PE.computePassEndMetrics(null).metrics.progressivePasses.value], [0, null]);
  // no shared mutable references: mutating the output must not touch the input
  const r3 = PE.computePassEndMetrics(batch);
  r3.metrics.progressivePasses.perLabel.push({ label: 'SMUGGLED', num: 1, den: 1 });
  eq('PD4 output shares no reference with input', before, JSON.stringify(batch));
}

function finish() {
  console.log('\n---- pass-endlocation tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log('  ✗ ' + f));
  }
  process.exit(fail ? 1 : 0);
}
finish();
