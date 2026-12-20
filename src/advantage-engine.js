// PitchLog / MatchTag — Advantage Engine (W2-e, NC-15)
// =====================================================
// Implements docs/advantage-engine-specification.md
// (PitchLog-ADVANTAGE-ENGINE-v1.0): derives the numerical-advantage game
// state (10 vs 11) from the EXISTING Card stream — red cards feed a
// deterministic advantage timeline, exactly the "red-card-to-state linkage"
// NC-15 called for. No schema change, no tagging duty, no fabrication.
//
// Conventions (spec §2, architect defaults, vetoable):
//   - Dismissals = Red cards ONLY (a second yellow must be tagged Red — the
//     app's Card convention; Yellow never dismisses).
//   - Team size 11; advantage = our − opp (positive = WE have more players).
//   - Our side deduplicates by playerId (duplicate-dismissal audit flag,
//     counted once); opponent side counts per event (no opponent roster —
//     the accepted NC-15 caveat: a red to an already-off player over-counts,
//     documented, never silently guessed).
//   - Cards without usable time or side are audited (card-without-time /
//     card-without-side) and never counted; a card at/after the window end
//     (card-at-or-after-match-end) has no segment effect.
//   - Match window = the PSD end convention (clockBaseSeconds when > 0,
//     else the max event matchSeconds/time; both absent → zero-length
//     window, match-end-unresolved, final nulls).
//   - Sub events are NOT consumed: normal substitutions are 1:1 — the count
//     stays 11; the NC's "Card+Sub" caveat is covered by the documented
//     limitations above, more honestly than a half-derivable interval model.
//
// Determinism contract (metric-spec §12, inherited): pure functions — no
// wall-clock, no input mutation, same input → deep-equal output.
//
// Consumers: src/analytics.js (envelope block `advantage`, call-time
// window/require resolution — the duelMetricsFor pattern) and
// src/analytics-view.js (Level-2 rows 'On pitch (final)' +
// 'Minutes with extra player'). UMD: window.AdvantageEngine in the
// renderer, module.exports in Node (tests). Loaded by index.html BEFORE
// analytics-view.js.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AdvantageEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SPEC = 'PitchLog-ADVANTAGE-ENGINE-v1.0';
  var TEAM_SIZE = 11;

  function eventSeconds(e) {
    if (!e || typeof e !== 'object') return null;
    if (typeof e.matchSeconds === 'number' && isFinite(e.matchSeconds)) return e.matchSeconds;
    if (typeof e.time === 'number' && isFinite(e.time)) return e.time;
    return null;
  }

  function isId(v) {
    return typeof v === 'string' && v.length > 0;
  }

  // Returns { matchEnd, segments, final, secondsByState, audit }.
  // segments tile [0, matchEnd] with constant {our, opp, advantage};
  // secondsByState = exact seconds at advantage 0 / >0 (ourUp) / <0 (oppUp);
  // final = the state AT the window end (nulls on a zero-length window).
  function computeAdvantageState(session) {
    var audit = [];
    var segments = [];
    var secondsByState = { level: 0, ourUp: 0, oppUp: 0 };
    var zeroFinal = { our: null, opp: null, advantage: null };
    if (!session || typeof session !== 'object') {
      return { matchEnd: 0, segments: segments, final: zeroFinal, secondsByState: secondsByState, audit: ['session-unreadable'] };
    }

    // --- match window end (PSD end convention; spec §2.5) ---
    var clock = session.matchClock && typeof session.matchClock === 'object' ? session.matchClock : {};
    var matchEnd = 0;
    if (typeof clock.clockBaseSeconds === 'number' && isFinite(clock.clockBaseSeconds) && clock.clockBaseSeconds > 0) {
      matchEnd = clock.clockBaseSeconds;
    } else {
      var evs = Array.isArray(session.events) ? session.events : [];
      for (var i = 0; i < evs.length; i++) {
        var t0 = eventSeconds(evs[i]);
        if (t0 !== null && t0 > matchEnd) matchEnd = t0;
      }
      if (matchEnd <= 0) audit.push('match-end-unresolved');
    }

    // --- dismissals from the Card stream (spec §2.1–2.4) ---
    var dismissals = []; // { t, side, id }
    var ourReds = {};    // playerId → true (dedupe)
    var events = Array.isArray(session.events) ? session.events : [];
    for (var e = 0; e < events.length; e++) {
      var ev = events[e];
      if (!ev || typeof ev !== 'object' || ev.label !== 'Card' || ev.subtype !== 'Red') continue;
      var t = eventSeconds(ev);
      if (t === null) { audit.push('card-without-time (event ' + ev.id + ')'); continue; }
      if (ev.side === 'for') {
        var pid = isId(ev.playerId) ? ev.playerId : '(unknown)';
        if (ourReds[pid]) { audit.push('duplicate-dismissal (event ' + ev.id + ')'); continue; }
        ourReds[pid] = true;
        dismissals.push({ t: t, side: 'for', id: ev.id });
      } else if (ev.side === 'against') {
        // no opponent roster exists — each red is one dismissal (spec §2.3)
        dismissals.push({ t: t, side: 'against', id: ev.id });
      } else {
        audit.push('card-without-side (event ' + ev.id + ')');
      }
    }
    dismissals.sort(function (a, b) { return a.t - b.t || (a.id - b.id); });

    // --- timeline segments (spec §3) ---
    if (matchEnd > 0) {
      var ourOff = 0, oppOff = 0, prevT = 0;
      function pushSeg(end) {
        var our = TEAM_SIZE - ourOff, opp = TEAM_SIZE - oppOff;
        var adv = our - opp;
        segments.push({ start: prevT, end: end, our: our, opp: opp, advantage: adv });
        var dur = Math.max(0, end - prevT);
        if (adv === 0) secondsByState.level += dur;
        else if (adv > 0) secondsByState.ourUp += dur;
        else secondsByState.oppUp += dur;
      }
      for (var d = 0; d < dismissals.length; d++) {
        var dis = dismissals[d];
        if (dis.t >= matchEnd) { audit.push('card-at-or-after-match-end (event ' + dis.id + ')'); continue; }
        if (dis.t > prevT) pushSeg(dis.t);
        if (dis.side === 'for') ourOff++; else oppOff++;
        prevT = dis.t;
      }
      if (prevT < matchEnd) pushSeg(matchEnd);
      var final = { our: TEAM_SIZE - ourOff, opp: TEAM_SIZE - oppOff, advantage: (TEAM_SIZE - ourOff) - (TEAM_SIZE - oppOff) };
      return { matchEnd: matchEnd, segments: segments, final: final, secondsByState: secondsByState, audit: audit };
    }

    return { matchEnd: 0, segments: segments, final: zeroFinal, secondsByState: secondsByState, audit: audit };
  }

  return {
    SPEC: SPEC,
    computeAdvantageState: computeAdvantageState
  };
});
