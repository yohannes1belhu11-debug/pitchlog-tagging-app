// PitchLog — PASS END-LOCATION MEASURED-METRICS ENGINE V1 (pure calculation)
// File: src/pass-endlocation.js
// Spec: docs/pass-endlocation-specification.md
//       (PitchLog-PASS-ENDLOCATION-SPEC-v1.0 — Stage 8, NC-6/7/8)
//
// ARCHITECTURE (spec §7):
//   TAGGED EVENTS (raw session events, read-only)
//   → PASS END ENGINE (this module — computePassEndMetrics(events))
//   → UI / CSV / season consumers (Phases C+; NOT in this file)
//
// What it computes (spec §3 — the measured family, label-agnostic):
//   - PROGRESSIVE PASSES (measured): dx = end.x − start.x; side 'for' counts
//     dx ≥ +PROGRESSIVE_MIN_DX, side 'against' counts dx ≤ −PROGRESSIVE_MIN_DX
//     (their attacking direction under T2). Boundary inclusive. Side-null
//     events land in the family's `unattributed` bucket — never folded.
//   - SWITCHES OF PLAY (measured): start and end channels exactly Left and
//     Right (either order). Side-agnostic counting (§3.2); per-side breakdown
//     rendered alongside.
//   - FINAL-THIRD ENTRIES (via pass): side 'for' — start third ≠ Attacking
//     AND end third = Attacking; side 'against' — start ≠ Defensive AND end =
//     Defensive. Side-null → unattributed. Honest name is binding (§8).
//
// Classification contract (spec §3/§3.4 — one primary state per event per
// family; the zone literals are byte-identical copies of src/analytics.js):
//   pointState(p): 'missing' (null/undefined) | 'invalid' (present but wrong
//   shape: non-object, array, non-finite or non-numeric x/y) | 'valid'
//   (object with finite numeric x and y; in [0,1] is NOT required).
//   Per event, per family, in precedence order:
//     1. `invalid`   — either point present-but-invalid.
//     2. `noStart`   — start missing.
//     3. `noEnd`     — start valid, end missing.
//     4. `outOfRange`— both valid, any point outside [0,1]. DISQUALIFYING for
//        the zone-rule families (switches, final-third — zone rules need
//        in-range points); NOT disqualifying for the displacement family
//        (progressive — OOR points are included in dx arithmetic, spec §3).
//        `excluded.outOfRange` is therefore disjoint from num for the zone
//        families, and a visibility count over candidates (may overlap
//        num/unattributed) for progressive.
//     5. candidate   — both valid (and in-range for zone families); splits
//        into num / unattributed (side-null, side-required families) /
//        non-qualifying.
//   den = events with a valid start point = total − noStart − invalid.
//   num = the qualifying subset. value = num when den > 0, else null (P5 —
//   "n/a", never a fabricated 0).
//
// Laws:
//   - NO LABEL FILTERING (P2): the engine never reads the taxonomy; the
//     per-label breakdown is derived, first-appearance order of the input.
//   - NO DERIVED DISPLACEMENT STATISTICS (P7): counts and envelopes only —
//     no means, medians, percentages of displacement, no composite index.
//   - T2 ORIENTATION + fixed 3×3 reused verbatim (RF-N): no second spatial
//     methodology; zone literals byte-copied from src/analytics.js.
//   - DETERMINISTIC + PURE (P1): no Date.now, no Math.random, no I/O, no
//     DOM; the input array and its events/points are never mutated; outputs
//     share no mutable reference with the input (primitives copied).
//   - HONEST NAMING (§8): the family `name` strings are binding on every
//     rendered surface; bare forms are forbidden.
//
// UMD: window.PassEndEngine in the renderer (loaded AFTER analytics.js,
// BEFORE renderer.js), module.exports in Node (tests).

/* global self */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PassEndEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SPEC = 'PitchLog-PASS-ENDLOCATION-SPEC-v1.0';
  var VERSION = '1.0.0';

  // ---- Fixed vocabularies (byte-identical copies of src/analytics.js; ----
  // ---- the source is authority — pinned as fixtures in the tests)     ----

  var THIRDS = ['Defensive third', 'Middle third', 'Attacking third'];
  var CHANNELS = ['Left channel', 'Central channel', 'Right channel'];
  var UNLOCATED_KEY = 'Unlocated';
  var ORIENTATION = 'T2: x=0 our goal line, x=1 opponent goal line; y=0 Left channel edge';

  var PROGRESSIVE_MIN_DX = 0.25; // spec §3.1 — inclusive boundary

  var ZONE_KEYS = (function () {
    var out = [];
    THIRDS.forEach(function (t) {
      CHANNELS.forEach(function (c) { out.push(t + ' · ' + c); });
    });
    return out;
  })();

  // ---- Zone derivation (analytics.js semantics: clamp, 'Unlocated' on ----
  // ---- missing). Family computation range-checks BEFORE deriving.     ----

  function thirdIndexFor(point) {
    return Math.min(2, Math.max(0, Math.floor(point.x * 3)));
  }
  function channelIndexFor(point) {
    return Math.min(2, Math.max(0, Math.floor(point.y * 3)));
  }
  function zoneKeyFor(point) {
    if (!point) return UNLOCATED_KEY;
    return THIRDS[thirdIndexFor(point)] + ' · ' + CHANNELS[channelIndexFor(point)];
  }
  function thirdFor(point) {
    if (!point) return UNLOCATED_KEY;
    return THIRDS[thirdIndexFor(point)];
  }
  function channelFor(point) {
    if (!point) return UNLOCATED_KEY;
    return CHANNELS[channelIndexFor(point)];
  }

  // ---- Validity (spec §3) -----------------------------------------------

  function pointState(p) {
    if (p === null || p === undefined) return 'missing';
    if (typeof p !== 'object' || Array.isArray(p)) return 'invalid';
    if (typeof p.x !== 'number' || !isFinite(p.x)) return 'invalid';
    if (typeof p.y !== 'number' || !isFinite(p.y)) return 'invalid';
    return 'valid';
  }
  function inRange(p) {
    return p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  }

  function labelOf(e) {
    return (typeof e.label === 'string' && e.label) ? e.label : '(no label)';
  }

  // ---- Envelope scaffolding ----------------------------------------------

  function newFamily(key, name, basis, zoneRulesDisqualifyOor) {
    return {
      key: key,
      name: name,
      basis: basis,
      value: null,
      num: 0,
      den: 0,
      excluded: { noStart: 0, noEnd: 0, outOfRange: 0, invalid: 0 },
      unattributed: 0,
      perSide: { for: 0, against: 0, unattributed: 0 },
      perLabel: [], // { label, num, den } — first-appearance order
      _oorDisqualifies: zoneRulesDisqualifyOor
    };
  }

  function labelRow(fam, label) {
    for (var i = 0; i < fam.perLabel.length; i++) {
      if (fam.perLabel[i].label === label) return fam.perLabel[i];
    }
    var row = { label: label, num: 0, den: 0 };
    fam.perLabel.push(row);
    return row;
  }

  // ---- The engine --------------------------------------------------------
  //
  // computePassEndMetrics(events) → deterministic envelope (spec §3/§7):
  //   spec, version, params (constants echo), completeness (global,
  //   both-located share), metrics { progressivePasses, switchesOfPlay,
  //   finalThirdEntries }.

  function computePassEndMetrics(events) {
    var list = Array.isArray(events) ? events : [];
    var famP = newFamily('progressivePasses', 'Progressive Passes (measured)',
      'Measured displacement: dx ≥ 0.25 of pitch length toward the target goal ' +
      '(side-aware under T2); start and end point both tagged on the event.',
      false);
    var famS = newFamily('switchesOfPlay', 'Switches of Play (measured)',
      'Measured channel pair: start and end channels exactly Left and Right ' +
      '(either order); side-agnostic count, per-side breakdown rendered.',
      true);
    var famF = newFamily('finalThirdEntries', 'Final-Third Entries (via pass)',
      'Measured third-crossing via pass: start third ≠ target third and end ' +
      'third = target third (side-aware under T2). Dribbles/carries are not ' +
      'tagged events and are not claimed.',
      true);

    var total = list.length;
    var withStart = 0;
    var withEnd = 0;
    var bothLocated = 0;
    var bothOor = 0;

    for (var i = 0; i < total; i++) {
      var e = list[i] || {};
      var sState = pointState(e.location);
      var eState = pointState(e.endLocation);
      var label = labelOf(e);
      var side = e.side === 'for' || e.side === 'against' ? e.side : null;

      // ---- global completeness ----
      if (sState === 'valid') withStart++;
      if (eState === 'valid') withEnd++;
      if (sState === 'valid' && eState === 'valid') {
        bothLocated++;
        if (!inRange(e.location) || !inRange(e.endLocation)) bothOor++;
      }

      // ---- primary classification (precedence: invalid > noStart > noEnd) ----
      var cls;
      if (sState === 'invalid' || eState === 'invalid') cls = 'invalid';
      else if (sState === 'missing') cls = 'noStart';
      else if (eState === 'missing') cls = 'noEnd';
      else cls = 'candidate';

      var fams = [famP, famS, famF];
      for (var f = 0; f < fams.length; f++) {
        var fam = fams[f];
        if (cls === 'invalid') { fam.excluded.invalid++; continue; }
        if (cls === 'noStart') { fam.excluded.noStart++; continue; }
        // start is valid from here on → inside den
        var row = labelRow(fam, label);
        row.den++;
        fam.den++;
        if (cls === 'noEnd') { fam.excluded.noEnd++; continue; }
        // candidate: both points valid
        var oor = !inRange(e.location) || !inRange(e.endLocation);
        if (oor) fam.excluded.outOfRange++; // visibility in all families
        if (oor && fam._oorDisqualifies) continue; // zone families: out of rules

        if (fam === famP) {
          // displacement arithmetic includes out-of-range points (spec §3)
          var dx = e.endLocation.x - e.location.x;
          if (side === null) { fam.unattributed++; continue; }
          var qualifies = side === 'for' ? (dx >= PROGRESSIVE_MIN_DX)
                                        : (dx <= -PROGRESSIVE_MIN_DX);
          if (qualifies) { fam.num++; row.num++; fam.perSide[side]++; }
        } else if (fam === famS) {
          // side-agnostic channel pair (spec §3.2); OOR already excluded above
          var startCi = channelIndexFor(e.location);
          var endCi = channelIndexFor(e.endLocation);
          var pair = {};
          pair[startCi] = true; pair[endCi] = true;
          var isSwitch = pair[0] && pair[2] &&
            startCi !== endCi; // Left↔Right exactly, either order
          if (isSwitch) {
            fam.num++; row.num++;
            fam.perSide[side === null ? 'unattributed' : side]++;
          }
        } else {
          // final-third via pass (spec §3.3); side-required
          if (side === null) { fam.unattributed++; continue; }
          var startTi = thirdIndexFor(e.location);
          var endTi = thirdIndexFor(e.endLocation);
          var targetTi = side === 'for' ? 2 : 0; // Attacking / Defensive
          var startOk = startTi !== targetTi;
          var endOk = endTi === targetTi;
          if (startOk && endOk) { fam.num++; row.num++; fam.perSide[side]++; }
        }
      }
    }

    var fams2 = [famP, famS, famF];
    for (var k = 0; k < fams2.length; k++) {
      var fam2 = fams2[k];
      fam2.value = fam2.den > 0 ? fam2.num : null; // P5
      delete fam2._oorDisqualifies;
    }

    return {
      spec: SPEC,
      version: VERSION,
      deterministic: true,
      params: {
        progressiveMinDx: PROGRESSIVE_MIN_DX,
        thirds: THIRDS.slice(),
        channels: CHANNELS.slice(),
        zoneKeys: ZONE_KEYS.slice(),
        unlocatedKey: UNLOCATED_KEY,
        orientation: ORIENTATION
      },
      completeness: {
        total: total,
        withStart: withStart,
        withEnd: withEnd,
        bothLocated: bothLocated,
        outOfRangeBoth: bothOor,
        share: {
          value: total > 0 ? Math.round(((bothLocated / total) * 100 + Number.EPSILON) * 10) / 10 : null,
          num: bothLocated,
          den: total,
          unit: '% of tagged events with both a start and an end location'
        }
      },
      metrics: {
        progressivePasses: famP,
        switchesOfPlay: famS,
        finalThirdEntries: famF
      }
    };
  }

  return {
    computePassEndMetrics: computePassEndMetrics,
    zoneKeyFor: zoneKeyFor,
    thirdFor: thirdFor,
    channelFor: channelFor,
    // DM-2a (2026-12-30, PitchLog-DEFERRED-METRICS-v1.0 §3.3 / prohibition 4):
    // pointState exported for read-only reuse by src/line-break.js — the ONE
    // pass classifier (the both-points universe). Pure addition; zero
    // behavior change; the only authorized touch on this file this stage.
    pointState: pointState,
    PROGRESSIVE_MIN_DX: PROGRESSIVE_MIN_DX,
    VERSION: VERSION,
    SPEC: SPEC
  };
});
