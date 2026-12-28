// =============================================================================
// PitchLog — Opponent Scout engine (P3 item "opponent scout / return-fixture
// view"). Spec: docs/opponent-scout-specification.md
// (PitchLog-OPPONENT-SCOUT-v1.0).
//
// ONE IMPLEMENTATION LAWS (binding):
//   - the two-pitch map is ShotMapEngine.computeShotMap over the FILTERED
//     session list — never a second map implementation;
//   - situation tallies are ShotMapEngine.computeSituationCounts over the
//     filtered events — never a second counter;
//   - results and scores come from the Player & Season Core output
//     (PS.matches[].result — MANUAL or CHAIN is the engine's authority) —
//     never re-derived from raw events here;
//   - read-only: sessions and PS are never mutated; deterministic output
//     (no clocks, no randomness);
//   - honest data: unavailable results say so; goals without a scored record
//     render '—'; duplicate session loads plot their dots (per-session map
//     law) but are NEVER counted twice in results (PS matches are unique
//     match records — the strip states both counts when they differ);
//   - opponent names are user data: every interpolation into HTML is escaped.
//
// UMD: window.OpponentScoutEngine in the renderer (loads AFTER shot-map.js
// and BEFORE renderer.js), module.exports in Node (battery). When
// ShotMapEngine is absent the map/situation fields are null (honest); when
// PS is absent result/goals are null — the caller renders the notes.
// =============================================================================

(function (root, ShotMapEngine) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./shot-map.js'));
    return;
  }
  root.OpponentScoutEngine = factory(ShotMapEngine);
})(typeof self !== 'undefined' ? self : this,
  typeof self !== 'undefined' && self.ShotMapEngine ? self.ShotMapEngine : null);

function factory(ShotMapEngine) {
  'use strict';

  var NO_OPPONENT = '(no opponent)';

  function arr(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return (v === null || v === undefined) ? '' : String(v); }
  function trim(s) { return str(s).replace(/^\s+|\s+$/g, ''); }
  function isFinNum(n) { return typeof n === 'number' && isFinite(n); }

  // Opponent key: the trimmed matchInfo.opponent; empty groups as
  // '(no opponent)' (honest — the analyst sees the group exists).
  function opponentKeyOf(session) {
    var mi = session && session.matchInfo ? session.matchInfo : {};
    var name = trim(mi.opponent);
    return name === '' ? NO_OPPONENT : name;
  }

  function groupEvents(groupSessions) {
    var out = [];
    groupSessions.forEach(function (s) {
      var events = s && Array.isArray(s.events) ? s.events : [];
      for (var i = 0; i < events.length; i++) out.push(events[i]);
    });
    return out;
  }

  // --- listOpponents ----------------------------------------------------------
  // Pure grouping (cheap: no map computation) — the caller builds the filter
  // select from this. First-appearance order, deterministic.
  function listOpponents(sessions) {
    var out = [], indexByKey = {};
    arr(sessions).forEach(function (session, i) {
      var key = opponentKeyOf(session);
      if (!Object.prototype.hasOwnProperty.call(indexByKey, key)) {
        indexByKey[key] = { name: key, sessionCount: 0, sessionIndexes: [] };
        out.push(indexByKey[key]);
      }
      indexByKey[key].sessionCount += 1;
      indexByKey[key].sessionIndexes.push(i);
    });
    return out;
  }

  // --- results / goals from PS (the season engine's authority) ----------------

  function psMatchResults(PS, name) {
    var result = { W: 0, D: 0, L: 0, matched: 0, noResult: 0 };
    var goals = { for: null, against: null, withScore: 0 };
    var matches = PS && Array.isArray(PS.matches) ? PS.matches : [];
    matches.forEach(function (m) {
      if (opponentKeyOf({ matchInfo: { opponent: m && m.opponent } }) !== name) return;
      result.matched += 1;
      var r = m && m.result ? m.result : null;
      var out = r ? r.outcome : null;
      if (out === 'W') result.W += 1;
      else if (out === 'D') result.D += 1;
      else if (out === 'L') result.L += 1;
      else result.noResult += 1;
      if (r && isFinNum(r.scoreFor) && isFinNum(r.scoreAgainst)) {
        if (goals.for === null) goals.for = 0;
        if (goals.against === null) goals.against = 0;
        goals.for += r.scoreFor;
        goals.against += r.scoreAgainst;
        goals.withScore += 1;
      }
    });
    return { result: result, goals: goals };
  }

  // --- computeOpponentBlock ---------------------------------------------------
  // ONE block for one opponent group. sessions/sessionIndexes identify the
  // group; PS (nullable) is the SAME PlayerSeasonEngine output the season
  // view renders from. Map + tallies via ShotMapEngine only.
  function computeOpponentBlock(sessions, sessionIndexes, PS) {
    var all = arr(sessions);
    var indexes = arr(sessionIndexes);
    var group = [];
    indexes.forEach(function (i) {
      if (i >= 0 && i < all.length) group.push(all[i]);
    });
    var name = group.length ? opponentKeyOf(group[0]) : NO_OPPONENT;
    var tally = psMatchResults(PS, name);

    return {
      name: name,
      sessionCount: group.length,
      sessionIndexes: indexes.slice(),
      result: PS ? tally.result : null,
      goals: PS ? (tally.goals.withScore > 0 ? tally.goals : { for: null, against: null, withScore: 0 }) : null,
      shotMap: ShotMapEngine && typeof ShotMapEngine.computeShotMap === 'function'
        ? ShotMapEngine.computeShotMap(group) : null,
      situations: ShotMapEngine && typeof ShotMapEngine.computeSituationCounts === 'function'
        ? ShotMapEngine.computeSituationCounts(groupEvents(group)) : null
    };
  }

  // --- computeOpponentScout ---------------------------------------------------
  function computeOpponentScout(sessions, PS) {
    var groups = listOpponents(sessions);
    return {
      opponents: groups.map(function (g) {
        return computeOpponentBlock(sessions, g.sessionIndexes, PS);
      })
    };
  }

  // --- renderScoutStripHtml --------------------------------------------------
  // Escaped, reference-only strip. The map block below carries the situation
  // tallies; the strip never repeats them.
  function esc(s) {
    return str(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function plural(n, word) { return n === 1 ? word : word + 's'; }

  function renderScoutStripHtml(block) {
    if (!block || typeof block !== 'object') return '';
    var facts = [];
    facts.push('<span class="scout-strip-name">vs ' + esc(block.name) + '</span>');
    facts.push('<span class="scout-strip-fact">' + block.sessionCount + ' ' +
      plural(block.sessionCount, 'match session') + '</span>');
    var matched = block.result ? block.result.matched : 0;
    if (matched > 0 && matched !== block.sessionCount) {
      facts.push('<span class="scout-strip-fact">' + matched + ' ' +
        plural(matched, 'unique match record') + '</span>');
    }
    if (block.result && matched > 0) {
      facts.push('<span class="scout-strip-fact">' +
        block.result.W + 'W ' + block.result.D + 'D ' + block.result.L + 'L</span>');
    } else {
      facts.push('<span class="scout-strip-fact">no result data</span>');
    }
    if (block.goals && block.goals.withScore > 0) {
      facts.push('<span class="scout-strip-fact">Goals ' + block.goals.for +
        '\u2013' + block.goals.against + '</span>');
    } else {
      facts.push('<span class="scout-strip-fact">Goals \u2014</span>');
    }
    return '<div class="scout-strip">' + facts.join('') + '</div>';
  }

  return {
    listOpponents: listOpponents,
    computeOpponentBlock: computeOpponentBlock,
    computeOpponentScout: computeOpponentScout,
    renderScoutStripHtml: renderScoutStripHtml
  };
}
