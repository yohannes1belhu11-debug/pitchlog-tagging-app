// =============================================================================
// PitchLog — Event-linkage engine (DM-1a, deferred-metrics era stage 1).
// Spec: docs/deferred-metrics-specification.md (PitchLog-DEFERRED-METRICS-
// v1.0 §2, module contract PitchLog-EVENT-LINKAGE-v1.0).
//
// ONE IMPLEMENTATION LAWS (binding):
//   - resolveAutoLink is the ONLY capture-side offer (spec §2.2): for a draft
//     whose label is exactly Press, Press Win, Recovery, or Interception it
//     returns the id of the most recent event that is ALL of: label exactly
//     'Turnover'; team === 'our'; the same period; matchSeconds <= the
//     draft's; and draft.matchSeconds − turnover.matchSeconds <= windowSec
//     (the boundary is INCLUSIVE). Anything else returns null — including
//     windowSec <= 0 (0 disables auto-fill entirely, the §2.2 option law)
//     and a non-numeric window (never coerced, honest null).
//   - "Most recent" is BY MATCH SECONDS; equal seconds break to the LATER
//     ARRAY POSITION (the session's canonical order). Deterministic,
//     stateless, pure: no clocks, no randomness, no mutation, τ is measured
//     in match seconds only.
//   - computePressLinks is the READ-SIDE TRUTH (spec §2.3) and the ONLY
//     counter (analytics, season CSV, and the coach report consume it; no
//     second implementation anywhere). It NEVER re-derives links (spec
//     prohibition 1): it consumes the STORED relatedEventId only. A link is
//     live iff the id resolves, strictly (===, never coerced — a string id
//     is dangling), to an own-team Turnover in the same session; dangling
//     ids count as unlinked and never crash.
//   - The counter carries COUNTS ONLY — no ratios inside; consumers derive
//     every percentage from the sums on display (the §2.3 law). Its shape
//     is exactly the five fields; press-side events are counted by their
//     stored links regardless of their own team (the only writer —
//     auto-fill — never fires for the opponent side, §2.2).
//   - No manual relatedEventId entry exists in v1 (prohibition 2): the
//     resolver output is the only writer, and an auto-filled link may be
//     unlinked (removed) at the detail panel — recorded as absence.
//   - DM-1b (spec §8.1): computePressLinksByPlayer is the by-player
//     projection of the same counter (below) — the season CSV's linked
//     columns consume it per session; it never recomputes ratios and never
//     re-derives links.
//
// UMD: window.EventLink in the renderer (loads in the MS-W1 chain after
// season-report.js and before shot-map.js — DM-1a slot amendment; the
// module has NO src dependencies), module.exports in Node (battery). The
// module never touches the DOM, engines, or storage: events in, answer out.
// =============================================================================

(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.EventLink = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The four press-side labels the auto-fill offer fires for (spec §2.2).
  // Exact string equality — 'Press' never matches 'Press Win' and vice
  // versa; the loss label is exactly 'Turnover'.
  var PRESS_SIDE_LABELS = ['Press', 'Press Win', 'Recovery', 'Interception'];
  var LOSS_LABEL = 'Turnover';
  var OWN_TEAM = 'our';

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function labelOf(ev) {
    return (ev && typeof ev.label === 'string') ? ev.label : '';
  }
  function isOwnTurnover(ev) {
    return !!ev && labelOf(ev) === LOSS_LABEL && ev.team === OWN_TEAM;
  }

  // --- resolveAutoLink --------------------------------------------------------
  // events: the session's event list (read-only). draft: the event being
  // created (label/matchSeconds/period read). windowSec: the session's
  // linkWindowSec (default 10; 0 disables). Returns the candidate Turnover's
  // id, or null when no honest candidate exists.
  function resolveAutoLink(events, draft, windowSec) {
    if (!Array.isArray(events)) return null;
    if (!draft || typeof draft !== 'object') return null;
    if (!isNum(windowSec) || windowSec <= 0) return null;
    if (PRESS_SIDE_LABELS.indexOf(labelOf(draft)) === -1) return null;
    if (!isNum(draft.matchSeconds)) return null;

    // Same period: raw strict comparison — the resolver never invents a
    // period, and never links across one (protocol T1 semantics preserved).
    var period = draft.period;
    var best = null;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (!isOwnTurnover(ev)) continue;
      if (ev.period !== period) continue;
      if (!isNum(ev.matchSeconds)) continue;
      if (ev.matchSeconds > draft.matchSeconds) continue;
      if (draft.matchSeconds - ev.matchSeconds > windowSec) continue;
      // Most recent by match seconds; equal seconds → later array position
      // (the canonical session order) wins.
      if (best === null || ev.matchSeconds >= best.matchSeconds) best = ev;
    }
    return best === null ? null : best.id;
  }

  // --- computePressLinks ------------------------------------------------------
  // The read-side truth over one session's event list (read-only). Exactly
  // the five sums (spec §2.3); the press-success / counter-press-engagement /
  // regain-after-loss families are derived from these sums by consumers —
  // never recomputed here, never as ratios.
  function computePressLinks(events) {
    var out = {
      taggedLosses: 0,
      pressesLinked: 0,
      pressWinsLinked: 0,
      regainEventsLinked: 0,
      pressesUnlinked: 0
    };
    if (!Array.isArray(events)) return out;

    // Press opportunities (M-C5 restated): own-team Turnover events are the
    // tagged-loss denominator (protocol T8) — their completeness is a
    // tagging-discipline claim, never a data implication.
    var lossIds = [];
    for (var i = 0; i < events.length; i++) {
      if (isOwnTurnover(events[i])) lossIds.push(events[i].id);
    }
    out.taggedLosses = lossIds.length;

    // A stored link is live iff it resolves — strictly, never coerced — to
    // an own-team Turnover id in this session. Dangling ids are unlinked;
    // the reader never re-derives (prohibition 1).
    function isLive(ev) {
      var rid = ev.relatedEventId;
      if (rid === null || rid === undefined) return false;
      return lossIds.indexOf(rid) !== -1;
    }

    for (var j = 0; j < events.length; j++) {
      var e = events[j];
      if (!e || typeof e !== 'object') continue;
      var label = labelOf(e);
      if (label === 'Press') {
        if (isLive(e)) { out.pressesLinked += 1; } else { out.pressesUnlinked += 1; }
      } else if (label === 'Press Win') {
        if (isLive(e)) out.pressWinsLinked += 1;
      } else if (label === 'Recovery' || label === 'Interception') {
        // Regain events are ball-winning EVENTS, not possession episodes
        // (the §8.3 law extended): two linked events after one loss count
        // as two. Unlinked regains are the envelope, not this field.
        if (isLive(e)) out.regainEventsLinked += 1;
      }
    }
    return out;
  }

  // --- computePressLinksByPlayer --------------------------------------------
  // DM-1b (spec §8.1 — the architect hooks stage): the BY-PLAYER projection
  // of the SAME counter (shared liveness law, same module — not a second
  // implementation). Returns { [playerId]: { pressesLinked, pressWinsLinked } },
  // keyed by the raw string ev.playerId ONLY; press-side events without a
  // playerId contribute to the session totals only (computePressLinks),
  // never to a player row. Liveness resolves within THIS event list — the
  // caller must pass ONE session's events (event ids restart every session,
  // so a season-wide slice would falsely resolve cross-session ids). The
  // counter stays press-side team-agnostic (§7.2 — the writer gate is a
  // renderer call-site law); counts only, no ratios; pure, deterministic,
  // never mutates the input.
  function computePressLinksByPlayer(events) {
    var out = {};
    if (!Array.isArray(events)) return out;

    // Same live-target set as computePressLinks: own-team Turnover ids in
    // this list (strict id matching — a string id is dangling, §7.3).
    var lossIds = [];
    for (var i = 0; i < events.length; i++) {
      if (isOwnTurnover(events[i])) lossIds.push(events[i].id);
    }
    function isLive(ev) {
      var rid = ev.relatedEventId;
      if (rid === null || rid === undefined) return false;
      return lossIds.indexOf(rid) !== -1;
    }
    function row(pid) {
      if (!out[pid]) out[pid] = { pressesLinked: 0, pressWinsLinked: 0 };
      return out[pid];
    }

    for (var j = 0; j < events.length; j++) {
      var e = events[j];
      if (!e || typeof e !== 'object') continue;
      var label = labelOf(e);
      if (label !== 'Press' && label !== 'Press Win') continue;
      if (typeof e.playerId !== 'string' || !e.playerId) continue;
      // The row exists for EVERY attributed press-side event (a player with
      // presses but no live link is a measured 0, never an absent row); the
      // increment happens only when the stored link is live.
      var r = row(e.playerId);
      if (!isLive(e)) continue;
      if (label === 'Press') r.pressesLinked += 1;
      else r.pressWinsLinked += 1;
    }
    return out;
  }

  return {
    resolveAutoLink: resolveAutoLink,
    computePressLinks: computePressLinks,
    computePressLinksByPlayer: computePressLinksByPlayer
  };
}));
