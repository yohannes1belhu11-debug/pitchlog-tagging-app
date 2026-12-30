// =============================================================================
// PitchLog — Line-break engine (DM-2a, deferred-metrics era stage 3).
// Spec: docs/deferred-metrics-specification.md (PitchLog-DEFERRED-METRICS-
// v1.0 §3, module contract PitchLog-OPPONENT-LINE-v1.0).
//
// ONE IMPLEMENTATION LAWS (binding):
//   - The ONE pass classifier is the pass-endlocation engine's pointState
//     (prohibition 4): an event is a measured pass iff BOTH its points are
//     'valid' under the exported pointState — nothing else qualifies,
//     nothing else disqualifies (no label list lives inside this module;
//     the measured universe is exactly the season CSV's both-located
//     passes). The dependency is consumed read-only.
//   - computeLineBreaks is the READ-SIDE TRUTH and the ONLY line-break
//     counter (analytics, season CSV, and the coach report consume it at
//     DM-2b; no second implementation anywhere). COUNTS ONLY — no ratios,
//     means, or averages of displacement anywhere inside (prohibition 5);
//     the derived remainder (start behind, end at-or-behind the line) is
//     computed at render, never a named sum.
//   - Team law (v1, ours-only): only team === 'our' events are counted, in
//     ANY tail. Team is read verbatim, never re-derived from the legacy
//     side field (the ladder already did that mapping once at v3).
//   - Line liveness is strict, never coerced: a period's line is live iff
//     opponentLines[period] holds a FINITE number. Strings, null, NaN,
//     Infinity, and arrays are NOT lines (honest no-coverage). Raw key
//     lookup on ev.period — the period is never invented, never normalized
//     (two events both lacking a period read the same raw key).
//   - Envelope partition, disjoint, point problems first: every our-team
//     event lands in exactly ONE of missingAPoint (either point not
//     'valid'), noLineForPeriod (both points valid, no live line), or
//     measured (both points valid AND a live line). Inside measured:
//     lineBreakingPasses (location.x <= lineX — INCLUSIVE — AND
//     endLocation.x > lineX — STRICT) and passesStartBeyondLine
//     (location.x > lineX — excluded from breaking, counted: the pass did
//     not cross what it was already past). No zero-fill of missing
//     universes (prohibition 7): the envelope IS the disclosure.
//   - Raw x arithmetic (the famP precedent): out-of-range points are
//     measured with their raw stored x — never clamped, never rejected
//     (a second spatial methodology is forbidden). Negative and >1
//     finite line values are live lines under the same law; the counter
//     works in the STORED x-fraction space (UI percentages are DM-2b's
//     render business).
//   - Null is ONLY the absent-engine case (the K1 law): when PassEndEngine
//     is absent both entry points return null — honest absence, never
//     zeros. An absent opponentLines (null / undefined / non-object) or
//     empty events is the honest ZERO-COVERAGE envelope, never null.
//   - lineBreaksByPlayer (spec §4 — the DM-1b §8.1 pattern, spec'd
//     upfront): the by-player projection of the SAME counter, sharing
//     this module's classifier, liveness, and team laws (not a second
//     implementation). Keyed by the raw string ev.playerId ONLY. Rows
//     exist for every attributed MEASURED pass — a player with measured
//     passes but no breaking one is a measured 0, never an absent row;
//     a player with no measured passes has no row at all (their universe
//     is absent — never zero-filled). Breaking passes without a playerId
//     contribute to the session total only, never to a player row. A bare
//     integer per player (the one CSV column, line_breaking_passes, is
//     DM-2b's surface).
//   - Deterministic, stateless, pure: no clocks, no randomness, no I/O, no
//     DOM; the input is never mutated; outputs share no mutable reference
//     with the input (lines is a read-only COPY of the live period →
//     lineX entries).
//
// UMD: window.LineBreakEngine in the renderer (loads in the MS-W1 chain
// immediately AFTER pass-endlocation.js — its only dependency — and
// BEFORE touchline-endlocation.js — the DM-2a slot amendment),
// module.exports in Node (battery). Events and lines in, answer out.
// =============================================================================

(function (root, PassEndEngine) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./pass-endlocation.js'));
    return;
  }
  root.LineBreakEngine = factory(PassEndEngine);
}(typeof self !== 'undefined' ? self : this,
  typeof self !== 'undefined' && self.PassEndEngine ? self.PassEndEngine : null));

function factory(PassEndEngine) {
  'use strict';

  var OWN_TEAM = 'our';

  // A recorded line value is live iff it is a finite number — never a
  // string ('0.66'), never null/NaN/Infinity, never an array. Never
  // parsed, never coerced.
  function isLiveLine(v) {
    return typeof v === 'number' && isFinite(v);
  }

  // The opponentLines object, or null when absent (null / undefined /
  // non-object). An array is an object and stays raw: string-period lookups
  // on it find nothing (honest no-coverage), exactly like the raw key law.
  function linesOf(opponentLines) {
    return (opponentLines && typeof opponentLines === 'object')
      ? opponentLines : null;
  }

  // Raw key lookup on the event's period — the period is never invented,
  // never normalized. Returns the live lineX, or null when the period has
  // no live line (honest no-coverage).
  function liveLineAt(lines, period) {
    if (!lines) return null;
    var v = lines[period];
    return isLiveLine(v) ? v : null;
  }

  // The "recorded lines per period" disclosure: a read-only COPY of the
  // LIVE period → lineX entries (own keys, dead values dropped, values are
  // primitives). Never the input reference.
  function copyLiveLines(lines) {
    var out = {};
    if (!lines) return out;
    var keys = Object.keys(lines);
    for (var i = 0; i < keys.length; i++) {
      if (isLiveLine(lines[keys[i]])) out[keys[i]] = lines[keys[i]];
    }
    return out;
  }

  // --- computeLineBreaks ------------------------------------------------------
  // The one counter, the read-side truth over one session's event list
  // (read-only). Exactly the five count sums + the lines disclosure; the
  // spec's five envelope disclosures map as: "passes with both points" =
  // passesMeasured + passesNoLineForPeriod (derived at render — the
  // disjoint reading; the overlapping reading would double-count a
  // both-points pass in a no-line period); "missing a point" /
  // "no line for the period" / "start beyond the line" / "recorded lines
  // per period" are the sums directly.
  function computeLineBreaks(events, opponentLines) {
    if (!PassEndEngine) return null; // K1: absent engine, honest null
    var pointState = PassEndEngine.pointState; // the ONE classifier (prohibition 4)
    var lines = linesOf(opponentLines);
    var out = {
      passesMissingAPoint: 0,
      passesNoLineForPeriod: 0,
      passesMeasured: 0,
      lineBreakingPasses: 0,
      passesStartBeyondLine: 0,
      lines: copyLiveLines(lines)
    };
    var list = Array.isArray(events) ? events : [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || typeof e !== 'object') continue;
      // Team law: ours-only, verbatim — opponent and team-null events are
      // invisible to this counter in every tail.
      if (e.team !== OWN_TEAM) continue;
      // Point problems take precedence over line coverage (the engine's
      // own invalid > noStart > noEnd pattern): either point not 'valid'
      // — missing OR invalid, whatever the reason — lands here.
      if (pointState(e.location) !== 'valid' ||
          pointState(e.endLocation) !== 'valid') {
        out.passesMissingAPoint += 1;
        continue;
      }
      var lineX = liveLineAt(lines, e.period);
      if (lineX === null) {
        out.passesNoLineForPeriod += 1;
        continue;
      }
      out.passesMeasured += 1;
      if (e.location.x > lineX) {
        // Excluded from breaking, counted: the pass did not cross what it
        // was already past. Raw x — never clamped.
        out.passesStartBeyondLine += 1;
      } else if (e.endLocation.x > lineX) {
        // Start INCLUSIVE (location.x <= lineX holds here), end STRICT.
        out.lineBreakingPasses += 1;
      }
      // Else: the derived remainder (start behind, end at-or-behind the
      // line) — computed at render, never a named sum.
    }
    return out;
  }

  // --- lineBreaksByPlayer ----------------------------------------------------
  // The by-player projection of the SAME counter (shared laws above; not a
  // second implementation). Rows for attributed measured passes only;
  // value = the player's lineBreakingPasses (a measured 0 is honest; an
  // unmeasured player is absent, never zero-filled).
  function lineBreaksByPlayer(events, opponentLines) {
    if (!PassEndEngine) return null; // K1: same null law
    var pointState = PassEndEngine.pointState;
    var lines = linesOf(opponentLines);
    var out = {};
    var list = Array.isArray(events) ? events : [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || typeof e !== 'object') continue;
      if (e.team !== OWN_TEAM) continue;
      if (pointState(e.location) !== 'valid' ||
          pointState(e.endLocation) !== 'valid') continue; // not measured
      var lineX = liveLineAt(lines, e.period);
      if (lineX === null) continue; // not measured
      var pid = (typeof e.playerId === 'string' && e.playerId) ? e.playerId : null;
      if (pid === null) continue; // session totals only (computeLineBreaks)
      if (!Object.prototype.hasOwnProperty.call(out, pid)) out[pid] = 0;
      if (e.location.x > lineX) continue; // startBeyond: not breaking
      if (e.endLocation.x > lineX) out[pid] += 1; // start inclusive, end strict
    }
    return out;
  }

  return {
    computeLineBreaks: computeLineBreaks,
    lineBreaksByPlayer: lineBreaksByPlayer
  };
}
