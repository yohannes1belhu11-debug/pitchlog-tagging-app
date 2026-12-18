// PitchLog — DUEL OUTCOME METRICS ENGINE V1 (pure calculation)
// File: src/duel-metrics.js
// Spec: docs/duel-metrics-specification.md
//       (PitchLog-DUEL-METRICS-SPEC-v1.0 — Stage 9, NC-11 completion)
//
// ARCHITECTURE (spec §7):
//   TAGGED EVENTS (raw session events, read-only)
//   → DUEL METRICS ENGINE (this module — computeDuelMetrics(events, options))
//   → season-CSV consumer (Phase D hook; PATCH-PROPOSAL-D3.md — architect
//     applies) / any future UI consumer (NOT in this file).
//
// What it computes (spec §3 — D3 closes the metric-specification NC-11 gap:
// the R1 outcome DATA exists, the computed METRICS now exist here):
//   - WON / LOST: a tagged Duel event counts as won iff its outcome is the
//     exact string 'SUCCESS', lost iff the exact string 'FAILURE'
//     (src/renderer.js OUTCOME_APPLICABLE / OUTCOME_DISPLAY semantics —
//     Duel SUCCESS renders "Won", FAILURE renders "Lost"). Exact string
//     equality only; null/undefined/'' outcomes are noOutcome exclusions;
//     any other value is an invalidShape exclusion — nothing is guessed.
//   - SUCCESS %: successPct = 100 * won / withOutcome; null when
//     withOutcome === 0 (P5 — render nothing rather than a fake 0%).
//   - PER SIDE: the same block split by e.side — exact 'for' | 'against';
//     anything else (null, undefined, junk) lands in the 'unattributed'
//     block — duels tagged on the opponent's actions count separately,
//     never mixed into ours, and side is never imputed from team/label/
//     context (P10).
//   - PER PLAYER: rows keyed by playerId (only Duel events carrying a
//     non-empty string playerId), first-appearance order, pooling both
//     sides. A measured duel without an attributable player still counts
//     at aggregate/side level and is counted in exclusions.noPlayerId —
//     never silently dropped, never guessed.
//   - EXCLUSIONS (Stage 8 pattern): { noPlayerId, noOutcome, invalidShape }
//     — every excluded event counted with its reason.
//   - ENVELOPE: { measuredOn, tagged, inputEvents } so every rendered
//     number can print "Measured on N of M tagged duels" (measuredOn =
//     aggregate.withOutcome). inputEvents audits how many entries of the
//     input were outside the duel universe (non-objects and non-Duel
//     labels are not exclusions — they are simply not duels).
//
// Reconciliation law (spec §4, pinned by the suite):
//   tagged = withOutcome + exclusions.noOutcome + exclusions.invalidShape
//   exclusions.noPlayerId ≤ withOutcome
//
// Laws:
//   - NO INVENTED DATA (P10): only the event's own label/outcome/side/
//     playerId fields are read; nothing is imputed from team, qualifiers,
//     or context; non-Duel outcomes (Press/Turnover/Cross are also
//     OUTCOME_APPLICABLE) are NOT duels and are not counted anywhere here.
//   - NO ESTIMATES (P10/metric honesty): counts and the one exact ratio
//     only — no per-90 (NC-13), no extrapolation (NC-17).
//   - DETERMINISTIC + PURE (P1): no Date.now, no Math.random, no I/O, no
//     DOM; the input array and its events are never mutated; outputs share
//     no mutable reference with the input (primitives copied).
//   - OPTIONS are documented and defaulted ({ sides: ['for','against'] });
//     they control BLOCK EMISSION only — counting is identical under any
//     options; unrecognized side strings in the option are ignored (no
//     invented side classifications).
//   - SINGLE PASS: O(n + players) — one loop over events, one finalize
//     loop over the first-appearance player map.
//
// UMD: window.DuelMetrics in the renderer (loaded AFTER analytics.js,
// BEFORE renderer.js — hook is the architect's), module.exports in Node
// (tests). DOM-free; no dependencies.

/* global self */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DuelMetrics = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SPEC = 'PitchLog-DUEL-METRICS-SPEC-v1.0';
  var VERSION = '1.0.0';

  // ---- Fixed vocabulary (byte-pinned; the source is authority) ----------

  var DUEL_LABEL = 'Duel';                    // exact label equality (metric spec M-C6: E.label='Duel')
  var OUTCOME_VALUES = ['SUCCESS', 'FAILURE']; // exact string equality (R1 schema v4 outcome field)
  var SIDES = ['for', 'against'];             // exact side equality; anything else → unattributed
  var UNATTRIBUTED_KEY = 'unattributed';
  var DEFAULT_OPTIONS = { sides: SIDES.slice() };

  // ---- Block scaffolding --------------------------------------------------

  function newBlock() {
    return { tagged: 0, withOutcome: 0, won: 0, lost: 0, successPct: null };
  }

  // successPct = 100 * won / withOutcome (packet formula, exact expression
  // order); null when withOutcome === 0 (P5 — n/a, never a fabricated 0%).
  function finalize(block) {
    block.successPct = block.withOutcome > 0 ? 100 * block.won / block.withOutcome : null;
    return block;
  }

  function newPlayerRow(playerId) {
    return { playerId: playerId, tagged: 0, withOutcome: 0, won: 0, lost: 0, successPct: null };
  }

  // ---- The engine ----------------------------------------------------------
  //
  // computeDuelMetrics(events, options) → deterministic envelope (spec §3):
  //   spec, version, deterministic, params, aggregate, sides { for,
  //   against, unattributed }, players[], exclusions, envelope.

  function computeDuelMetrics(events, options) {
    var list = Array.isArray(events) ? events : [];
    var opts = (options !== null && typeof options === 'object') ? options : DEFAULT_OPTIONS;
    var requestedSides = Array.isArray(opts.sides) ? opts.sides : SIDES.slice();

    // Emitted side keys: recognized values ('for'/'against') present in the
    // request, in canonical order, always followed by 'unattributed'.
    // Counting is independent of this list (options control emission only).
    var emittedSides = SIDES.filter(function (s) {
      return requestedSides.indexOf(s) !== -1;
    }).concat([UNATTRIBUTED_KEY]);

    var aggregate = newBlock();
    var sideBlocks = {};
    SIDES.forEach(function (s) { sideBlocks[s] = newBlock(); });
    sideBlocks[UNATTRIBUTED_KEY] = newBlock();

    var exclusions = { noPlayerId: 0, noOutcome: 0, invalidShape: 0 };
    var playerMap = {}; // insertion order = first appearance (deterministic)
    var inputEvents = list.length;

    for (var i = 0; i < inputEvents; i++) {
      var e = list[i];
      // Non-object entries are outside the duel universe (audited via
      // envelope.inputEvents), never counted, never an exclusion.
      if (!e || typeof e !== 'object' || Array.isArray(e)) continue;
      if (e.label !== DUEL_LABEL) continue; // exact label equality; only duels

      aggregate.tagged++;
      var sideKey = SIDES.indexOf(e.side) !== -1 ? e.side : UNATTRIBUTED_KEY;
      var sideBlock = sideBlocks[sideKey];
      sideBlock.tagged++;

      var outcome = e.outcome;
      var measured = outcome === 'SUCCESS' || outcome === 'FAILURE';
      if (measured) {
        // Measured duel — exact string equality is the ONLY path in.
        aggregate.withOutcome++;
        sideBlock.withOutcome++;
        if (outcome === 'SUCCESS') { aggregate.won++; sideBlock.won++; }
        else { aggregate.lost++; sideBlock.lost++; }
      }

      // Player attribution: non-empty string playerId only (no coercion,
      // no guessing). Rows track EVERY duel carrying the playerId (measured
      // or not — invisible data would be dishonest data); won/lost only
      // accumulate on measured duels. A measured duel without an
      // attributable player stays in the aggregate and is counted in
      // exclusions.noPlayerId.
      var pid = e.playerId;
      if (typeof pid === 'string' && pid !== '') {
        var row = playerMap[pid];
        if (!row) { row = newPlayerRow(pid); playerMap[pid] = row; }
        row.tagged++;
        if (measured) {
          row.withOutcome++;
          if (outcome === 'SUCCESS') row.won++; else row.lost++;
        }
      } else if (measured) {
        exclusions.noPlayerId++;
      }

      if (!measured) {
        if (outcome === null || outcome === undefined || outcome === '') {
          // Absent-family outcome: counted, excluded with its reason.
          exclusions.noOutcome++;
        } else {
          // Unknown outcome strings / non-strings: invalidShape, never guessed.
          exclusions.invalidShape++;
        }
      }
    }

    // Per-player rows carry a player's duels REGARDLESS of outcome state
    // (a player whose duels were all unmeasured still appears, with
    // successPct null — invisible data would be dishonest data).
    var players = Object.keys(playerMap).map(function (pid) {
      return finalize(playerMap[pid]);
    });

    finalize(aggregate);
    emittedSides.forEach(function (s) { finalize(sideBlocks[s]); });
    var sidesOut = {};
    emittedSides.forEach(function (s) { sidesOut[s] = sideBlocks[s]; });

    return {
      spec: SPEC,
      version: VERSION,
      deterministic: true,
      params: {
        duelLabel: DUEL_LABEL,
        outcomeValues: OUTCOME_VALUES.slice(),
        sides: emittedSides.slice(0, emittedSides.length - 1) // recognized request echo (unattributed is implicit)
      },
      aggregate: aggregate,
      sides: sidesOut,
      players: players,
      exclusions: exclusions,
      envelope: {
        measuredOn: aggregate.withOutcome,
        tagged: aggregate.tagged,
        inputEvents: inputEvents
      }
    };
  }

  return {
    computeDuelMetrics: computeDuelMetrics,
    VERSION: VERSION,
    SPEC: SPEC
  };
});
