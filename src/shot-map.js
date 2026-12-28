// =============================================================================
// PitchLog — Season Shot Map engine (register P3 item: "shot map on the board")
//
// Gathers every tagged SHOT and GOAL event from the loaded season sessions and
// renders them as dots on two mini-pitches — ours and theirs — BOTH with the
// attacking end to the right. Our dots plot the coordinates exactly as tagged
// (T2 side convention: side 'for' attacks with increasing x — pass-endlocation
// law); the opponent pitch mirrors x (x → 1 − x, the same T2 law from their
// side: side 'against' attacks with decreasing x), so their shots also read
// attack → right. Zero transformations on our side means the map always
// agrees with the tagging pitch the analyst drew on.
//
// DESIGN LAWS (house rules):
//   - READ-ONLY: events and sessions are never mutated; the map only walks.
//   - IDENTITY: raw ev.playerId only (season law — no cross-session merge);
//     the tooltip resolves number/name PER SESSION from that session's squad,
//     exactly like the season CSV's name columns.
//   - NO NEW METRICS: this is a plot, not a statistic. The notes are tallies
//     of gathered events (shots, goals, outcome buckets, unlocated) — no
//     rates, no derived percentages anywhere.
//   - UNLOCATED shots are counted and reported honestly ("N not placed"),
//     never dropped silently and never plotted at 0,0. Invalid point shapes
//     (the pointState 'invalid' contract from pass-endlocation) count as
//     unlocated too. Dots tagged outside [0,1] are clamped to the pitch edge
//     and still plotted (the location exists; the pitch clips it).
//   - OUTCOME: ev.subtype per the Shot tag catalog ('On target' | 'Off
//     target' | 'Blocked'); null → 'unknown outcome'. Goals are their own
//     label, always drawn as goals.
//   - DETERMINISTIC: stable sort (matchKey, time, id); fixed pitch geometry;
//     byte-identical reruns (pinned by the battery).
//
// UMD: window.ShotMapEngine in the renderer (loaded AFTER season-report.js,
// BEFORE renderer.js), module.exports in Node (battery + CLI-free).
// =============================================================================

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ShotMapEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // --- geometry: fixed mini-pitch, 105×68 proportions → 700×450 viewBox -------
  var W = 700, H = 450;
  // 16.5m box, 40.32m wide; 5.5m six-yard, 18.32m wide; 11m spot; 7.32m goal
  var BOX_X = 110, BOX_Y0 = 91.7, BOX_Y1 = 358.3;
  var SIX_X = 36.7, SIX_Y0 = 164.5, SIX_Y1 = 285.5;
  var SPOT_X = 73.3, GOAL_Y0 = 200.8, GOAL_Y1 = 249.2;
  var R_GOAL = 9, R_SHOT = 7;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function pitchMarkup() {
    return '<rect x="1" y="1" width="' + (W - 2) + '" height="' + (H - 2) + '" class="sm-line"/>' +
      '<line x1="' + (W / 2) + '" y1="1" x2="' + (W / 2) + '" y2="' + H + '" class="sm-line"/>' +
      '<circle cx="' + (W / 2) + '" cy="' + (H / 2) + '" r="60" class="sm-line"/>' +
      '<rect x="1" y="' + BOX_Y0 + '" width="' + BOX_X + '" height="' + (BOX_Y1 - BOX_Y0) + '" class="sm-line"/>' +
      '<rect x="1" y="' + SIX_Y0 + '" width="' + SIX_X + '" height="' + (SIX_Y1 - SIX_Y0) + '" class="sm-line"/>' +
      '<circle cx="' + SPOT_X + '" cy="' + (H / 2) + '" r="2.5" class="sm-fill"/>' +
      '<rect x="1" y="' + GOAL_Y0 + '" width="5" height="' + (GOAL_Y1 - GOAL_Y0) + '" class="sm-goal-frame"/>' +
      '<rect x="' + (W - 1 - BOX_X) + '" y="' + BOX_Y0 + '" width="' + BOX_X + '" height="' + (BOX_Y1 - BOX_Y0) + '" class="sm-line"/>' +
      '<rect x="' + (W - 1 - SIX_X) + '" y="' + SIX_Y0 + '" width="' + SIX_X + '" height="' + (SIX_Y1 - SIX_Y0) + '" class="sm-line"/>' +
      '<circle cx="' + (W - SPOT_X) + '" cy="' + (H / 2) + '" r="2.5" class="sm-fill"/>' +
      '<rect x="' + (W - 6) + '" y="' + GOAL_Y0 + '" width="5" height="' + (GOAL_Y1 - GOAL_Y0) + '" class="sm-goal-frame"/>';
  }

  function outcomeClass(dot) {
    if (dot.label === 'Goal') return 'sm-goal';
    if (dot.outcome === 'On target') return 'sm-ontarget';
    if (dot.outcome === 'Off target') return 'sm-offtarget';
    if (dot.outcome === 'Blocked') return 'sm-blocked';
    return 'sm-unknown';
  }

  function dotTitle(dot) {
    var who = (dot.number ? dot.number + ' ' : '') + (dot.name || 'player');
    var minute = dot.minute === null ? '—' : dot.minute + "'";
    var what = dot.label === 'Goal' ? 'Goal' : (dot.outcome || 'unknown outcome');
    // Set-piece situation (P3): appended only when tagged — never guessed.
    if (dot.situation) what += ' (' + dot.situation + ')';
    return who + ' · ' + minute + ' · ' + what + ' · ' + dot.match;
  }

  // clamp(v) → [0,1]; NaN/∞ can never reach here (invalid → unlocated earlier).
  function clamp01(v) {
    return v < 0 ? 0 : (v > 1 ? 1 : v);
  }

  function renderPitchSvg(dots) {
    var body = dots.map(function (d) {
      if (d.x === null || d.y === null) return ''; // unlocated — counted, never plotted
      var cx = clamp01(d.x) * W, cy = clamp01(d.y) * H;
      var rx = Math.round(cx * 10) / 10, ry = Math.round(cy * 10) / 10;
      var r = d.label === 'Goal' ? R_GOAL : R_SHOT;
      var mark = '<circle class="sm-dot ' + outcomeClass(d) + '" cx="' + rx +
        '" cy="' + ry + '" r="' + r + '"><title>' + esc(dotTitle(d)) + '</title></circle>';
      // Set-piece situation (P3): a ring around the dot; Penalty: a white
      // 'P' badge on top. Both are renders of TAGGED metadata — no derivation.
      if (d.situation === 'Set piece') {
        mark += '<circle class="sm-ring" cx="' + rx + '" cy="' + ry + '" r="' + (r + 4.5) +
          '"><title>' + esc(dotTitle(d)) + '</title></circle>';
      } else if (d.situation === 'Penalty') {
        mark += '<text class="sm-penalty-badge" x="' + rx + '" y="' + (ry + 3.2) +
          '" text-anchor="middle">P</text>';
      }
      return mark;
    }).join('');
    return '<svg class="sm-pitch" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="shot map pitch">' +
      pitchMarkup() + body + '</svg>';
  }

  // --- gathering ----------------------------------------------------------------

  function matchKeyOf(session) {
    return session && session.sourceFile ? String(session.sourceFile) : '(unsaved session)';
  }

  function matchLabelOf(session) {
    var mi = session && session.matchInfo ? session.matchInfo : {};
    var date = mi.date || 'unknown date';
    var opp = mi.opponent || 'unknown opponent';
    return date + ' vs ' + opp;
  }

  // Per-session identity resolution (season law): number/name come from THIS
  // session's squad only; an unknown playerId stays anonymous ('player').
  function resolvePlayer(session, playerId) {
    var squad = session && Array.isArray(session.squad) ? session.squad : [];
    for (var i = 0; i < squad.length; i++) {
      var p = squad[i];
      if (p && p.id === playerId) return { number: p.number || '', name: p.name || '' };
    }
    return { number: '', name: '' };
  }

  function isShotEvent(ev) {
    return !!ev && (ev.label === 'Shot' || ev.label === 'GOAL' ||
      ev.label === 'Goal' || ev.label === 'goal');
  }

  // Set-piece situation (P3): reads ev.qualifiers.Situation — present when
  // the analyst tagged the Situation chip (the Shot tag has carried it since
  // the start; the Goal tag gained the SAME group in the P3 set-piece era,
  // metadata-only under the W2-c own-goal law). Absent / wrong type /
  // non-canonical value → null ('unclassified'), counted honestly, never
  // guessed and never defaulted.
  function situationOf(ev) {
    var q = ev && ev.qualifiers ? ev.qualifiers : null;
    if (!q || typeof q.Situation !== 'string' || !q.Situation) return null;
    return (q.Situation === 'Open play' || q.Situation === 'Set piece' ||
      q.Situation === 'Penalty') ? q.Situation : null;
  }

  // P3 situation tail (register P3, set-piece surfaces): per-player
  // situation counts over a raw event slice — ONE implementation with the
  // map's own reads (isShotEvent + situationOf; the season CSV's situation
  // columns and the coach report's set-piece section consume exactly this
  // counter). Shots are Shot-label events, goals Goal-label (legacy
  // GOAL/goal spellings count as goals). Read-only; deterministic; untagged
  // counts both labels exactly like the map's 'unclassified' tally — never
  // folded into open play.
  function computeSituationCounts(events) {
    var c = { openPlayShots: 0, openPlayGoals: 0, setPieceShots: 0, setPieceGoals: 0,
      penaltyShots: 0, penaltyGoals: 0, untaggedShots: 0, untaggedGoals: 0 };
    (Array.isArray(events) ? events : []).forEach(function (ev) {
      if (!isShotEvent(ev)) return;
      var sit = situationOf(ev);
      var isGoal = ev.label === 'Goal' || ev.label === 'GOAL' || ev.label === 'goal';
      if (sit === 'Set piece') { if (isGoal) c.setPieceGoals++; else c.setPieceShots++; }
      else if (sit === 'Penalty') { if (isGoal) c.penaltyGoals++; else c.penaltyShots++; }
      else if (sit === 'Open play') { if (isGoal) c.openPlayGoals++; else c.openPlayShots++; }
      else { if (isGoal) c.untaggedGoals++; else c.untaggedShots++; }
    });
    return c;
  }

  function pointState(p) {
    if (p === null || p === undefined || typeof p !== 'object' || Array.isArray(p)) return 'missing';
    if (typeof p.x !== 'number' || !isFinite(p.x) || typeof p.y !== 'number' || !isFinite(p.y)) return 'invalid';
    return 'valid';
  }

  function teamOf(ev) {
    if (ev.team === 'our' || ev.side === 'for') return 'our';
    if (ev.team === 'opponent' || ev.side === 'against') return 'opponent';
    return null;
  }

  // computeShotMap(sessions) → { our: {dots, summary}, opponent: {dots,
  // summary}, unattributed } — read-only walk; dots sorted by (matchKey,
  // time, id); summary tallies gathered events only.
  function computeShotMap(sessions) {
    var out = {
      our: { dots: [], summary: emptySummary() },
      opponent: { dots: [], summary: emptySummary() },
      unattributed: []
    };
    (Array.isArray(sessions) ? sessions : []).forEach(function (session) {
      var events = session && Array.isArray(session.events) ? session.events : [];
      var key = matchKeyOf(session);
      var label = matchLabelOf(session);
      events.forEach(function (ev) {
        if (!isShotEvent(ev)) return;
        var team = teamOf(ev);
        var player = resolvePlayer(session, ev.playerId);
        var pt = pointState(ev.location);
        var dot = {
          x: pt === 'valid' ? ev.location.x : null,
          y: pt === 'valid' ? ev.location.y : null,
          located: pt === 'valid',
          label: ev.label === 'Goal' || ev.label === 'GOAL' || ev.label === 'goal' ? 'Goal' : 'Shot',
          outcome: (ev.label !== 'Goal' && ev.label !== 'GOAL' && ev.label !== 'goal')
            ? (typeof ev.subtype === 'string' && ev.subtype ? ev.subtype : null)
            : null,
          situation: situationOf(ev),
          playerId: ev.playerId || null,
          number: player.number,
          name: player.name,
          minute: (typeof ev.officialMinute === 'number' && isFinite(ev.officialMinute)) ? ev.officialMinute : null,
          time: typeof ev.time === 'number' ? ev.time : null,
          id: ev.id === undefined || ev.id === null ? '' : String(ev.id),
          match: label,
          matchKey: key,
          team: team
        };
        if (team === null) { out.unattributed.push(dot); return; }
        var bucket = out[team];
        bucket.dots.push(dot);
        var s = bucket.summary;
        if (dot.label === 'Goal') {
          s.goals++;
          if (dot.situation === 'Set piece') s.setPieceGoals++;
          else if (dot.situation === 'Penalty') s.penaltyGoals++;
          else if (dot.situation === null) s.unclassified++;
        } else {
          s.shots++;
          if (dot.situation === 'Set piece') s.setPieceShots++;
          else if (dot.situation === 'Penalty') s.penaltyShots++;
          else if (dot.situation === null) s.unclassified++;
        }
        if (!dot.located) s.unlocated++;
        if (dot.label === 'Shot') {
          if (dot.outcome === 'On target') s.onTarget++;
          else if (dot.outcome === 'Off target') s.offTarget++;
          else if (dot.outcome === 'Blocked') s.blocked++;
          else s.unknownOutcome++;
        }
      });
      // Corners (P3 set-piece tally): the flat Corner tag (default catalog
      // key '6') — a tally of tagged restart events, read-only, per team.
      events.forEach(function (ev) {
        if (ev && ev.label === 'Corner' && teamOf(ev) !== null) {
          out[teamOf(ev)].summary.corners++;
        }
      });
    });
    sortDots(out.our.dots);
    sortDots(out.opponent.dots);
    sortDots(out.unattributed);
    return out;
  }

  function sortDots(dots) {
    dots.sort(function (a, b) {
      if (a.matchKey !== b.matchKey) return a.matchKey < b.matchKey ? -1 : 1;
      var at = a.time === null ? -1 : a.time, bt = b.time === null ? -1 : b.time;
      if (at !== bt) return at - bt;
      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
    });
  }

  function emptySummary() {
    return { shots: 0, goals: 0, onTarget: 0, offTarget: 0, blocked: 0, unknownOutcome: 0,
      unlocated: 0, setPieceShots: 0, setPieceGoals: 0, penaltyShots: 0, penaltyGoals: 0,
      unclassified: 0, corners: 0 };
  }

  // --- rendering ------------------------------------------------------------------
  // Opponent dots mirror x (T2: their attacking direction is decreasing x);
  // our dots plot raw. Both pitches read attack → right.

  function mirroredDots(dots) {
    return dots.map(function (d) {
      return d.x === null ? d : { x: 1 - d.x, y: d.y, label: d.label, outcome: d.outcome,
        situation: d.situation, playerId: d.playerId, number: d.number, name: d.name, minute: d.minute,
        time: d.time, id: d.id, match: d.match, matchKey: d.matchKey, team: d.team };
    });
  }

  function summaryNote(summary) {
    var parts = [];
    parts.push(summary.shots + (summary.shots === 1 ? ' shot' : ' shots'));
    parts.push(summary.goals + (summary.goals === 1 ? ' goal' : ' goals'));
    if (summary.unlocated > 0) parts.push(summary.unlocated + ' not placed on the pitch yet');
    return parts.join(' · ');
  }

  // Set-piece tallies (P3): counts of TAGGED data only — no rates, no
  // derivation. Each part appears only when non-zero; shots/goals without a
  // tagged Situation are counted as 'without situation tagged', never folded
  // into open play.
  function setPieceNote(summary) {
    var parts = [];
    if (summary.setPieceShots > 0 || summary.setPieceGoals > 0) {
      parts.push('set piece: ' + summary.setPieceShots + ' shots · ' + summary.setPieceGoals + ' goals (ringed)');
    }
    if (summary.penaltyShots > 0 || summary.penaltyGoals > 0) {
      parts.push('penalty: ' + summary.penaltyShots + ' shots · ' + summary.penaltyGoals + ' goals (P)');
    }
    if (summary.corners > 0) parts.push(summary.corners + (summary.corners === 1 ? ' corner' : ' corners'));
    if (summary.unclassified > 0) parts.push(summary.unclassified + ' without situation tagged');
    return parts.join(' · ');
  }

  function legendSvg() {
    var mk = function (cls, label) {
      return '<span class="sm-legend-item"><svg class="sm-legend-dot" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">' +
        '<circle cx="8" cy="8" r="6" class="sm-dot ' + cls + '"/></svg>' + esc(label) + '</span>';
    };
    var ring = '<span class="sm-legend-item"><svg class="sm-legend-dot" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">' +
      '<circle cx="10" cy="10" r="5" class="sm-dot sm-ontarget"/><circle cx="10" cy="10" r="8.5" class="sm-ring"/></svg>' +
      esc('Set piece (ringed)') + '</span>';
    var pen = '<span class="sm-legend-item"><svg class="sm-legend-dot" viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">' +
      '<circle cx="10" cy="10" r="5" class="sm-dot sm-ontarget"/><text class="sm-penalty-badge" x="10" y="13.2" text-anchor="middle">P</text></svg>' +
      esc('Penalty') + '</span>';
    return mk('sm-goal', 'Goal') + mk('sm-ontarget', 'On target') +
      mk('sm-offtarget', 'Off target') + mk('sm-blocked', 'Blocked') +
      mk('sm-unknown', 'Unknown outcome') + ring + pen;
  }

  function renderShotMapBlock(map) {
    if (!map || !map.our || !map.opponent) return '';
    var card = function (title, dots, summary) {
      var sp = setPieceNote(summary);
      return '<div class="shot-map-card"><div class="shot-map-card-title">' + esc(title) + '</div>' +
        renderPitchSvg(dots) +
        '<div class="shot-map-note">' + esc(summaryNote(summary)) + '</div>' +
        (sp ? '<div class="shot-map-note shot-map-setpiece">' + esc(sp) + '</div>' : '') +
        '</div>';
    };
    return '<div class="shot-map-cards">' +
      card('Our shots (attack →)', map.our.dots, map.our.summary) +
      card('Opponent shots (attack →)', mirroredDots(map.opponent.dots), map.opponent.summary) +
      '</div>' +
      '<div class="shot-map-legend">' + legendSvg() + '</div>' +
      (map.unattributed.length > 0
        ? '<div class="shot-map-note">' + esc(map.unattributed.length + ' shot event(s) with no team side — not plotted (team attribution is required).') + '</div>'
        : '');
  }

  return {
    computeShotMap: computeShotMap,
    computeSituationCounts: computeSituationCounts,
    renderPitchSvg: renderPitchSvg,
    renderShotMapBlock: renderShotMapBlock,
    _internal: { pitchMarkup: pitchMarkup, mirroredDots: mirroredDots, sortDots: sortDots, pointState: pointState, clamp01: clamp01, situationOf: situationOf }
  };
});
