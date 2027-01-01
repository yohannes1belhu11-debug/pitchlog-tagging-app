// =============================================================================
// PitchLog — Player Profile engine (fresh-menu item 1, "player profile
// drill-down"). Spec: docs/player-profile-specification.md
// (PitchLog-PLAYER-PROFILE-v1.0).
//
// ONE IMPLEMENTATION LAWS (binding):
//   - the Player & Season Core is the authority: every season number,
//     participation fact, minute, quality state and data-quality flag is read
//     from PS.players[playerId] / PS.playerMatchRecords VERBATIM (object
//     references — never copied, never recomputed here);
//   - the shot dots and the SVG come from ShotMapEngine.computeShotMap /
//     renderPitchSvg ONLY — filtered to the player (dot.team === 'our' &&
//     dot.playerId === playerId; opponent-team events are another person's
//     events; unattributed shots stay the map's uncounted bucket);
//   - the per-player shot summary counts the FILTERED dots (a projection of
//     the map's own output — the same bucket law: outcome buckets, unlocated
//     counted and reported, never dropped, never plotted at 0,0);
//   - read-only: sessions, PS, events and dots are never mutated;
//     deterministic output (no clocks, no randomness);
//   - honest data: minutes unavailable renders '—' (never a guessed 0); the
//     per-90 line states its universe (RELIABLE minutes only); a player PS
//     does not know renders the honest 'no player record' message; name
//     variants across matches are disclosed, never silently merged;
//   - tagged-event tallies are additive byLabel sums over the player's PS
//     per-match records (the coach-report law) — never a rate;
//   - user data (names, opponents, dates) is escaped on every interpolation.
//
// UMD: window.PlayerProfileEngine in the renderer (loads AFTER
// opponent-scout.js and BEFORE match-analysis.js), module.exports in Node
// (battery). ShotMapEngine absent → shotMap: null (honest; the rendered
// profile carries the absent-engine note).
// =============================================================================

(function (root, ShotMapEngine) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./shot-map.js'));
    return;
  }
  root.PlayerProfileEngine = factory(ShotMapEngine);
})(typeof self !== 'undefined' ? self : this,
  typeof self !== 'undefined' && self.ShotMapEngine ? self.ShotMapEngine : null);

function factory(ShotMapEngine) {
  'use strict';

  function str(v) { return (v === null || v === undefined) ? '' : String(v); }
  function isFinNum(n) { return typeof n === 'number' && isFinite(n); }

  // --- escaping (user data: names, opponents, dates) --------------------------
  function esc(s) {
    return str(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // '—' for unavailable — never a guessed 0 (spec §2 law 4).
  function num(v) {
    return (v === null || v === undefined) ? '—' : String(v);
  }

  // --- participation status words (PS statuses → plain language) --------------
  var STATUS_WORDS = {
    STARTED_FULL: 'Started (full)',
    STARTED: 'Started',
    STARTED_SENT_OFF: 'Started, sent off',
    STARTED_SUBBED_OFF: 'Started, subbed off',
    SUB_ON: 'Sub on',
    SUB_ON_SENT_OFF: 'Sub on, sent off',
    SUB_ON_SUBBED_OFF: 'Sub on, subbed off',
    UNUSED_SUB: 'Unused sub',
    UNKNOWN: 'Unknown',
    NOT_INVOLVED: 'Not involved'
  };
  function statusWord(s) {
    return Object.prototype.hasOwnProperty.call(STATUS_WORDS, str(s)) ? STATUS_WORDS[s] : str(s);
  }

  function qualityWord(q) {
    if (q === 'RELIABLE') return 'reliable';
    if (q === 'MIXED') return 'mixed';
    if (q === 'ESTIMATED') return 'estimated';
    return 'unavailable';
  }
  function qualityTag(q) {
    var cls = q === 'RELIABLE' ? 'sn-qual-reliable' : (q === 'MIXED' ? 'sn-qual-mixed' :
      (q === 'ESTIMATED' ? 'sn-qual-estimated' : 'sn-qual-unavailable'));
    return '<span class="sn-qual ' + cls + '">' + qualityWord(q) + '</span>';
  }

  var PER90_LABELS = {
    events: 'Events/90', goals: 'Goals/90', shots: 'Shots/90', shotsOnTarget: 'SoT/90',
    chances: 'Chances/90', keyPasses: 'Key P/90', crosses: 'Crosses/90', passes: 'Passes/90',
    presses: 'Press/90', pressWins: 'Press W/90', interceptions: 'Int/90',
    recoveries: 'Rec/90', turnovers: 'TO/90', duels: 'Duels/90', fouls: 'Fouls/90',
    transitionsPositive: 'Pos trans/90', transitionsNegative: 'Neg trans/90'
  };

  // --- the per-player shot summary (projection over the map's own dots) -------
  function countDots(dots) {
    var s = { shots: 0, goals: 0, onTarget: 0, offTarget: 0, blocked: 0, unknownOutcome: 0,
      unlocated: 0, setPieceShots: 0, setPieceGoals: 0, penaltyShots: 0, penaltyGoals: 0 };
    dots.forEach(function (d) {
      if (d.label === 'Goal') {
        s.goals++;
        if (d.situation === 'Set piece') s.setPieceGoals++;
        else if (d.situation === 'Penalty') s.penaltyGoals++;
      } else {
        s.shots++;
        if (d.situation === 'Set piece') s.setPieceShots++;
        else if (d.situation === 'Penalty') s.penaltyShots++;
        if (d.outcome === 'On target') s.onTarget++;
        else if (d.outcome === 'Off target') s.offTarget++;
        else if (d.outcome === 'Blocked') s.blocked++;
        else s.unknownOutcome++;
      }
      if (!d.located) s.unlocated++;
    });
    return s;
  }

  // --- computePlayerProfile ---------------------------------------------------
  // sessions: the loaded season sessions (for the shot dots — ShotMapEngine
  // only); PS: the Player & Season Core output the Season view renders from;
  // playerId: the raw PS key. Read-only; deterministic.
  function computePlayerProfile(sessions, PS, playerId) {
    if (!PS || typeof PS !== 'object') return { found: false };
    if (!PS.players || !PS.playerMatchRecords) return { found: false };
    var pid = str(playerId);
    if (!Object.prototype.hasOwnProperty.call(PS.players, pid)) return { found: false };
    var player = PS.players[pid];
    var matchRows = PS.playerMatchRecords.filter(function (r) {
      return r && r.playerId === pid;
    });

    var shotMap = null;
    if (ShotMapEngine && typeof ShotMapEngine.computeShotMap === 'function') {
      var map = ShotMapEngine.computeShotMap(sessions);
      var dots = (map && map.our && Array.isArray(map.our.dots) ? map.our.dots : [])
        .filter(function (d) { return d && d.playerId === pid; });
      shotMap = {
        dots: dots,
        summary: countDots(dots),
        svg: (typeof ShotMapEngine.renderPitchSvg === 'function')
          ? ShotMapEngine.renderPitchSvg(dots) : null
      };
    }

    return { found: true, playerId: pid, player: player, matchRows: matchRows, shotMap: shotMap };
  }

  // --- rendering ---------------------------------------------------------------
  // Reference-only, escaped, deterministic. Tallies and engine-verbatim values
  // only — every number comes from the PS objects passed in.
  function shotNote(summary) {
    var parts = [];
    parts.push(summary.shots + (summary.shots === 1 ? ' shot' : ' shots'));
    parts.push(summary.goals + (summary.goals === 1 ? ' goal' : ' goals'));
    if (summary.unlocated > 0) parts.push(summary.unlocated + ' not placed on the pitch yet');
    return parts.join(' · ');
  }

  function setPieceNote(summary) {
    var parts = [];
    if (summary.setPieceShots > 0 || summary.setPieceGoals > 0) {
      parts.push('set piece: ' + summary.setPieceShots + ' shots · ' + summary.setPieceGoals + ' goals');
    }
    if (summary.penaltyShots > 0 || summary.penaltyGoals > 0) {
      parts.push('penalty: ' + summary.penaltyShots + ' shots · ' + summary.penaltyGoals + ' goals');
    }
    return parts.join(' · ');
  }

  function minutesCell(minutes) {
    // The season-view law: no usable minutes → '—' (never a guessed 0).
    if (!minutes) return '—';
    var reliable = isFinNum(minutes.reliableMinutes) ? minutes.reliableMinutes : 0;
    var estimated = isFinNum(minutes.estimatedMinutes) ? minutes.estimatedMinutes : 0;
    if (reliable === 0 && estimated === 0) return '—';
    if (estimated > 0) return String(reliable) + ' + ' + String(estimated) + ' estimated';
    return String(reliable);
  }

  function matchMinutesCell(rec) {
    if (!rec.minutes || !isFinNum(rec.minutes.secondsExact)) return '—';
    var m = Math.round((rec.minutes.secondsExact / 60) * 10) / 10;
    return m > 0 ? String(m) : '—';
  }

  function pct(env) {
    if (!env || env.value === null || env.value === undefined) return '—';
    return String(env.value) + '%';
  }

  function tallySums(matchRows) {
    // Additive byLabel sums over the player's own PS per-match records (the
    // coach-report law: sums of additive counts only). Deterministic order:
    // count desc, label asc; zero labels never rendered.
    var sums = {};
    (matchRows || []).forEach(function (rec) {
      var by = rec && rec.metrics && rec.metrics.byLabel ? rec.metrics.byLabel : {};
      Object.keys(by).forEach(function (label) {
        var v = by[label];
        if (typeof v === 'number' && isFinite(v)) sums[label] = (sums[label] || 0) + v;
      });
    });
    return Object.keys(sums)
      .map(function (label) { return { label: label, count: sums[label] }; })
      .filter(function (e) { return e.count > 0; })
      .sort(function (a, b) {
        if (b.count !== a.count) return b.count - a.count;
        return a.label < b.label ? -1 : (a.label > b.label ? 1 : 0);
      });
  }

  function renderPlayerProfileHtml(profile) {
    if (!profile || typeof profile !== 'object' || profile.found !== true) {
      return '<div class="event-empty">No player record — this player has no season data in the loaded matches.</div>';
    }
    var p = profile.player;
    var rows = profile.matchRows || [];
    var html = '';

    // --- identity header -----------------------------------------------------
    var nameLabel = esc(p.name) + (p.number ? ' (' + esc(p.number) + ')' : '');
    html += '<div class="pp-identity">' +
      '<div class="pp-name">' + nameLabel + '</div>' +
      '<div class="pp-pid">playerId: ' + esc(profile.playerId) + '</div>';
    if (p.nameVariants && p.nameVariants.length > 1) {
      html += '<div class="pp-variants">Name varies between matches (flagged): ' +
        p.nameVariants.map(function (v) {
          return esc(v.name) + (v.number ? ' (' + esc(v.number) + ')' : '') +
            ' — ' + v.matchIndexes.length + ' match' + (v.matchIndexes.length === 1 ? '' : 'es');
        }).join(' · ') + '</div>';
    }
    html += '</div>';

    // --- participation --------------------------------------------------------
    var mins = minutesCell(p.minutes);
    html += '<div class="sn-section-label">Participation</div>' +
      '<table class="sn-table pp-participation"><tbody>' +
      '<tr><td>Apps</td><td>' + p.appearances + '</td><td>Starts</td><td>' + p.starts + '</td></tr>' +
      '<tr><td>Sub apps</td><td>' + p.substituteAppearances + '</td><td>Unused</td><td>' + p.unusedSubstitutions + '</td></tr>' +
      '<tr><td>Sent offs</td><td>' + (p.sentOffs || 0) + '</td><td>Sub on / off</td><td>' + (p.subOns || 0) + ' / ' + (p.subOffs || 0) + '</td></tr>' +
      '<tr><td>Minutes</td><td>' + mins + '</td><td>Quality</td><td>' + qualityTag(p.minutes ? p.minutes.quality : 'UNAVAILABLE') + '</td></tr>' +
      '</tbody></table>' +
      '<div class="sn-note">Minutes are ' + esc(p.minutes && p.minutes.basis ? p.minutes.basis : '') + '</div>' +
      '<div class="sn-note">Unused = squad-listed, never started, never substituted on — PitchLog has no bench list, so unused counts may include players outside the matchday squad. Unused substitutes are not appearances.</div>';

    // --- season output + work rate (engine-verbatim totals) -------------------
    var t = p.totals || {};
    function r(label, value, tag) {
      return '<tr><td>' + label + (tag ? ' ' + tag : '') + '</td><td>' + value + '</td></tr>';
    }
    html += '<div class="sn-section-label">Season output &amp; work rate</div>' +
      '<div class="sn-table-scroll"><table class="sn-table pp-season"><tbody>' +
      '<tr><td>Goals [R]</td><td>' + t.goals + '</td><td>Shots [R]</td><td>' + t.shots + '</td></tr>' +
      '<tr><td>Shots on target [R]</td><td>' + t.shotsOnTarget + '</td><td>Chances [R]</td><td>' + t.chances + '</td></tr>' +
      '<tr><td>Big chances [R]</td><td>' + t.bigChances + '</td><td>Key passes [R]</td><td>' + t.keyPasses + '</td></tr>' +
      '<tr><td>Crosses [R]</td><td>' + t.crosses + '</td><td>Own goals [R]</td><td>' + t.ownGoals + '</td></tr>' +
      '<tr><td>Passes [R]</td><td>' + t.passes + '</td><td>Successful / unsuccessful [R]</td><td>' + t.successfulPasses + ' / ' + t.unsuccessfulPasses + '</td></tr>' +
      '<tr><td>Pass success (pooled) [D]</td><td>' + pct(p.percentages && p.percentages.passSuccess) + '</td><td>Duel success (pooled) [D]</td><td>' + pct(p.percentages && p.percentages.duelSuccess) + '</td></tr>' +
      '<tr><td>Presses [R]</td><td>' + t.presses + '</td><td>Press wins [R]</td><td>' + t.pressWins + '</td></tr>' +
      '<tr><td>Counter-press (judgment) [R]</td><td>' + t.counterPresses + '</td><td>Recoveries [R]</td><td>' + t.recoveries + '</td></tr>' +
      '<tr><td>Interceptions [R]</td><td>' + t.interceptions + '</td><td>Turnovers [R]</td><td>' + t.turnovers + '</td></tr>' +
      '<tr><td>Duels won / lost [R]</td><td>' + t.duelsWon + ' / ' + t.duelsLost + '</td><td>Fouls [R]</td><td>' + t.fouls + '</td></tr>' +
      '<tr><td>Yellow cards [R]</td><td>' + t.yellowCards + '</td><td>Red cards [R]</td><td>' + t.redCards + '</td></tr>' +
      '<tr><td>Positive / negative events [R]</td><td>' + t.positiveEvents + ' / ' + t.negativeEvents + '</td><td>Transitions + / − [R]</td><td>' + t.transitionsPositive + ' / ' + t.transitionsNegative + '</td></tr>' +
      '</tbody></table></div>';

    // --- per-90 universe -------------------------------------------------------
    var per90 = p.per90 || { metrics: {} };
    var per90Parts = [];
    Object.keys(PER90_LABELS).forEach(function (k) {
      var m = per90.metrics && per90.metrics[k];
      if (m && m.value !== null && m.value !== undefined) {
        per90Parts.push(PER90_LABELS[k] + ' ' + m.value);
      }
    });
    html += '<div class="sn-note">Per-90 [D]: ' + (per90Parts.length ? esc(per90Parts.join(' · ')) : '—') +
      ' — RELIABLE minutes only (' + per90.matchesIncluded + ' of ' + per90.matchesInRecord +
      ' matches included). ' + esc(per90.basis || '') + '</div>';

    // --- tagged events (season) -------------------------------------------------
    var tally = tallySums(rows);
    html += '<div class="sn-section-label">Tagged events (season)</div>' +
      '<div class="pp-tally">' + (tally.length
        ? tally.map(function (e) { return esc(e.label) + ' × ' + e.count; }).join(' · ')
        : 'No tagged events.') + '</div>';

    // --- match by match ----------------------------------------------------------
    html += '<div class="sn-section-label">Match by match</div>' +
      '<div class="sn-table-scroll"><table class="sn-table pp-matches"><thead>' +
      '<tr><th>Date</th><th>Opponent</th><th>V</th><th>Status</th><th>Minutes</th><th>Quality</th><th>Events</th><th>Goals</th><th>Shots</th><th>Passes</th></tr>' +
      '</thead><tbody>';
    if (rows.length === 0) {
      html += '<tr><td colspan="10" class="sn-empty">No match records.</td></tr>';
    }
    rows.forEach(function (rec) {
      var opp = str(rec.opponent).replace(/^\s+|\s+$/g, '');
      var venue = rec.homeAway === 'home' ? 'H' : (rec.homeAway === 'away' ? 'A' : 'N');
      var mm = rec.metrics || {};
      html += '<tr class="pp-match-row">' +
        '<td>' + esc(rec.date || '—') + '</td>' +
        '<td>' + esc(opp === '' ? '(no opponent)' : opp) + '</td>' +
        '<td>' + venue + '</td>' +
        '<td>' + esc(statusWord(rec.participation && rec.participation.status)) + '</td>' +
        '<td>' + matchMinutesCell(rec) + '</td>' +
        '<td>' + qualityTag(rec.minutes ? rec.minutes.quality : 'UNAVAILABLE') + '</td>' +
        '<td>' + (mm.events || 0) + '</td><td>' + (mm.goals || 0) + '</td>' +
        '<td>' + (mm.shots || 0) + '</td><td>' + (mm.passes || 0) + '</td>' +
        '</tr>';
    });
    html += '</tbody></table></div>';

    // --- the player's shot map -----------------------------------------------------
    html += '<div class="sn-section-label">Shot map</div>';
    if (profile.shotMap && profile.shotMap.svg) {
      html += profile.shotMap.svg +
        '<div class="shot-map-note">' + esc(shotNote(profile.shotMap.summary)) + '</div>';
      var sp = setPieceNote(profile.shotMap.summary);
      if (sp) html += '<div class="shot-map-note shot-map-setpiece">' + esc(sp) + '</div>';
    } else {
      html += '<div class="event-empty">Shot map engine not loaded (src/shot-map.js).</div>';
    }

    // --- data quality ----------------------------------------------------------------
    var dq = p.dataQuality || { status: '—', flags: [] };
    html += '<div class="sn-note">Data quality: ' + esc(dq.status) +
      ' · Flags: ' + (dq.flags && dq.flags.length ? dq.flags.map(esc).join(', ') : 'none') + '</div>';

    return '<div class="pp-profile">' + html + '</div>';
  }

  // --- the PP-R report (spec V1.1 §3a) ----------------------------------------
  // THE CARD IN THE PRINT SKIN — never a second projection: the SAME profile
  // model, the SAME cells, the SAME laws, rendered as a self-contained
  // print-ready document (the match-day-report skeleton: doctype, own
  // <style>, A4 @page, no network, no timestamps — byte-identical reruns).
  // found !== true renders '' — the caller toasts the reason (the MD law).
  // The shot-map SVG is embedded VERBATIM; the report carries its OWN sm-*
  // print styles so the dots are standalone-visible (the P5 ink class: light
  // values — never translucent whites on white paper).
  function renderPlayerProfileReport(profile, meta) {
    if (!profile || typeof profile !== 'object' || profile.found !== true) return '';
    var m = meta || {};
    var teamName = m.team || 'MatchTag';
    var p = profile.player;
    var rows = profile.matchRows || [];
    var t = p.totals || {};
    var per90 = p.per90 || { metrics: {} };
    var dq = p.dataQuality || { status: '—', flags: [] };

    var card = function (label, value) {
      return '<div class="stat"><div class="stat-label">' + esc(label) + '</div>' +
        '<div class="stat-value">' + value + '</div></div>';
    };
    var pairRow = function (l1, v1, l2, v2) {
      return '<tr><td>' + l1 + '</td><td>' + v1 + '</td><td>' + l2 + '</td><td>' + v2 + '</td></tr>';
    };

    var nameLabel = esc(p.name) + (p.number ? ' (' + esc(p.number) + ')' : '');
    var mins = minutesCell(p.minutes);
    var minsWord = qualityWord(p.minutes ? p.minutes.quality : 'UNAVAILABLE');

    // --- chips (the headline row) --------------------------------------------
    var chips = '<div class="chips">' +
      card('Apps', num(p.appearances)) +
      card('Starts', num(p.starts)) +
      card('Minutes', esc(mins) + (mins === '—' ? '' : ' · ' + minsWord)) +
      card('Goals [R]', num(t.goals)) +
      card('Shots [R]', num(t.shots)) +
      '</div>\n';

    // --- the variants disclosure (never merged) --------------------------------
    var variantsLine = '';
    if (p.nameVariants && p.nameVariants.length > 1) {
      variantsLine = '<p class="dim" style="font-size:11px;margin:4px 0">Name varies between matches (flagged): ' +
        p.nameVariants.map(function (v) {
          return esc(v.name) + (v.number ? ' (' + esc(v.number) + ')' : '') +
            ' — ' + v.matchIndexes.length + ' match' + (v.matchIndexes.length === 1 ? '' : 'es');
        }).join(' · ') + '</p>\n';
    }

    // --- participation (the card's block, the report's table) -------------------
    var participation = '<div class="section"><h2>Participation</h2>' +
      '<div class="tbl-wrap"><table>' +
      pairRow('Apps', num(p.appearances), 'Starts', num(p.starts)) +
      pairRow('Sub apps', num(p.substituteAppearances), 'Unused', num(p.unusedSubstitutions)) +
      pairRow('Sent offs', num(p.sentOffs || 0), 'Sub on / off', num(p.subOns || 0) + ' / ' + num(p.subOffs || 0)) +
      pairRow('Minutes', esc(mins), 'Quality', minsWord) +
      '</table></div>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">Minutes are ' +
      esc(p.minutes && p.minutes.basis ? p.minutes.basis : '') + '</p>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">Unused = squad-listed, never started, never substituted on — PitchLog has no bench list, so unused counts may include players outside the matchday squad. Unused substitutes are not appearances.</p></div>\n';

    // --- season output + work rate (engine-verbatim totals) --------------------
    var totalsRows =
      pairRow('Goals [R]', num(t.goals), 'Shots [R]', num(t.shots)) +
      pairRow('Shots on target [R]', num(t.shotsOnTarget), 'Chances [R]', num(t.chances)) +
      pairRow('Big chances [R]', num(t.bigChances), 'Key passes [R]', num(t.keyPasses)) +
      pairRow('Crosses [R]', num(t.crosses), 'Own goals [R]', num(t.ownGoals)) +
      pairRow('Passes [R]', num(t.passes), 'Successful / unsuccessful [R]',
        num(t.successfulPasses) + ' / ' + num(t.unsuccessfulPasses)) +
      pairRow('Pass success (pooled) [D]', pct(p.percentages && p.percentages.passSuccess),
        'Duel success (pooled) [D]', pct(p.percentages && p.percentages.duelSuccess)) +
      pairRow('Presses [R]', num(t.presses), 'Press wins [R]', num(t.pressWins)) +
      pairRow('Counter-press (judgment) [R]', num(t.counterPresses), 'Recoveries [R]', num(t.recoveries)) +
      pairRow('Interceptions [R]', num(t.interceptions), 'Turnovers [R]', num(t.turnovers)) +
      pairRow('Duels won / lost [R]', num(t.duelsWon) + ' / ' + num(t.duelsLost), 'Fouls [R]', num(t.fouls)) +
      pairRow('Yellow cards [R]', num(t.yellowCards), 'Red cards [R]', num(t.redCards)) +
      pairRow('Positive / negative events [R]',
        num(t.positiveEvents) + ' / ' + num(t.negativeEvents),
        'Transitions + / − [R]', num(t.transitionsPositive) + ' / ' + num(t.transitionsNegative));
    var per90Parts = [];
    Object.keys(PER90_LABELS).forEach(function (k) {
      var mm = per90.metrics && per90.metrics[k];
      if (mm && mm.value !== null && mm.value !== undefined) {
        per90Parts.push(PER90_LABELS[k] + ' ' + mm.value);
      }
    });
    var totalsSection = '<div class="section"><h2>Season output &amp; work rate</h2>' +
      '<div class="tbl-wrap"><table class="tbl-compact">' + totalsRows + '</table></div>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">Per-90 [D]: ' +
      (per90Parts.length ? esc(per90Parts.join(' · ')) : '—') +
      ' — RELIABLE minutes only (' + num(per90.matchesIncluded) + ' of ' +
      num(per90.matchesInRecord) + ' matches included). ' + esc(per90.basis || '') + '</p></div>\n';

    // --- tagged events (season) -------------------------------------------------
    var tally = tallySums(rows);
    var tallySection = '<div class="section"><h2>Tagged events (season)</h2>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">' + (tally.length
        ? tally.map(function (e) { return esc(e.label) + ' × ' + e.count; }).join(' · ')
        : 'No tagged events.') + '</p></div>\n';

    // --- match by match -----------------------------------------------------------
    var matchRows = rows.map(function (rec) {
      var opp = str(rec.opponent).replace(/^\s+|\s+$/g, '');
      var venue = rec.homeAway === 'home' ? 'H' : (rec.homeAway === 'away' ? 'A' : 'N');
      var mm = rec.metrics || {};
      return '<tr>' +
        '<td>' + esc(rec.date || '—') + '</td>' +
        '<td>' + esc(opp === '' ? '(no opponent)' : opp) + '</td>' +
        '<td>' + venue + '</td>' +
        '<td>' + esc(statusWord(rec.participation && rec.participation.status)) + '</td>' +
        '<td>' + esc(matchMinutesCell(rec)) + '</td>' +
        '<td class="dim">' + qualityWord(rec.minutes ? rec.minutes.quality : 'UNAVAILABLE') + '</td>' +
        '<td>' + num(mm.events) + '</td><td>' + num(mm.goals) + '</td>' +
        '<td>' + num(mm.shots) + '</td><td>' + num(mm.passes) + '</td>' +
        '</tr>';
    }).join('');
    var matchesSection = '<div class="section"><h2>Match by match</h2>' +
      '<div class="tbl-wrap"><table class="tbl-compact">' +
      '<tr><th>Date</th><th>Opponent</th><th>V</th><th>Status</th><th>Min</th><th>Min quality</th><th>Events</th><th>Goals</th><th>Shots</th><th>Passes</th></tr>' +
      (matchRows || '<tr><td colspan="10" class="dim">no match records</td></tr>') +
      '</table></div></div>\n';

    // --- the player's shot map (SVG VERBATIM + the report's own print styles) ----
    var mapSection;
    if (profile.shotMap && profile.shotMap.svg) {
      mapSection = '<div class="section"><h2>Shot map</h2>' +
        '<div class="pitch-wrap">' + profile.shotMap.svg + '</div>' +
        '<p class="dim" style="font-size:11px;margin:4px 0">' +
        esc(shotNote(profile.shotMap.summary)) + '</p>';
      var sp = setPieceNote(profile.shotMap.summary);
      if (sp) mapSection += '<p class="dim" style="font-size:11px;margin:4px 0">' + esc(sp) + '</p>';
      mapSection += '</div>\n';
    } else {
      mapSection = '<div class="section"><h2>Shot map</h2>' +
        '<p class="dim" style="font-size:11px;margin:4px 0">Shot map engine not loaded (src/shot-map.js) — the tagged-shot counts above still stand.</p></div>\n';
    }

    // --- the notes (data quality + the legend + about) -----------------------------
    var notes = '<div class="notes">' +
      '<span class="nh">Data quality.</span> ' + esc(dq.status) + ' · Flags: ' +
      (dq.flags && dq.flags.length ? dq.flags.map(esc).join(', ') : 'none') + '.' +
      ' <span class="nh">Legend.</span> [R] = a recorded count · [D] = derived from recorded values (pooled by the season engine, never averaged across matches) · \u2014 means the value was not available — never a guessed zero.' +
      ' <span class="nh">About this report.</span> Every number is a read-only projection of the season engine\u2019s own output (the Player &amp; Season Core and the shot-map engine) — this report computes nothing new; the exported card is the same card the app shows, in a print layout.' +
      ' No network, no dependencies; print to PDF from any browser (A4).</div>\n';

    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' +
      '<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      '<title>' + esc(teamName) + ' — Player profile ' + nameLabel + '</title>\n' +
      '<style>\n' +
      '@page { size: A4; margin: 14mm 12mm; }\n' +
      '* { box-sizing: border-box; }\n' +
      'body { font-family: "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif; color: #17202a; margin: 0; padding: 16px; }\n' +
      '.sheet { max-width: 186mm; margin: 0 auto; }\n' +
      '.masthead { border-bottom: 3px solid #0b6b3a; padding-bottom: 10px; margin-bottom: 14px; }\n' +
      '.masthead h1 { margin: 0; font-size: 22px; letter-spacing: 0.5px; }\n' +
      '.masthead .sub { color: #5d6d7e; font-size: 12px; margin-top: 4px; }\n' +
      '.chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 6px; }\n' +
      '.stat { border: 1px solid #d5dbdb; border-radius: 6px; padding: 8px 12px; min-width: 96px; }\n' +
      '.stat-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #5d6d7e; }\n' +
      '.stat-value { font-size: 17px; font-weight: 700; color: #0b6b3a; margin-top: 2px; }\n' +
      'h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.8px; color: #0b6b3a; border-bottom: 1px solid #d5dbdb; padding-bottom: 4px; margin: 22px 0 8px; }\n' +
      '.tbl-wrap { overflow-x: auto; }\n' +
      'table { border-collapse: collapse; width: 100%; font-size: 11.5px; }\n' +
      'th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; color: #5d6d7e; border-bottom: 2px solid #aab7b8; padding: 5px 7px; white-space: nowrap; }\n' +
      'td { border-bottom: 1px solid #e5e8e8; padding: 5px 7px; white-space: nowrap; }\n' +
      '.tbl-compact { font-size: 10px; }\n' +
      '.tbl-compact th { padding: 4px 4px; white-space: normal; }\n' +
      '.tbl-compact td { padding: 4px 4px; }\n' +
      'td.dim, .dim { color: #7f8c8d; }\n' +
      'tr:nth-child(even) td { background: #f4f9f6; }\n' +
      '.section { page-break-inside: avoid; }\n' +
      '.pitch-wrap { text-align: center; margin: 8px 0; }\n' +
      '.pitch-wrap svg { width: 420px; max-width: 100%; height: auto; border: 1px solid #d5dbdb; border-radius: 6px; background: #ffffff; }\n' +
      '.sm-line { fill: none; stroke: #b7bbc2; stroke-width: 1.5; }\n' +
      '.sm-fill { fill: #e2e5e9; }\n' +
      '.sm-goal-frame { fill: #c9ced4; }\n' +
      '.sm-dot { stroke-width: 1.5; }\n' +
      '.sm-dot.sm-goal { fill: #2ecc71; stroke: #0b6b3a; }\n' +
      '.sm-dot.sm-ontarget { fill: rgba(46, 204, 113, 0.35); stroke: #2ecc71; }\n' +
      '.sm-dot.sm-offtarget { fill: rgba(236, 112, 99, 0.3); stroke: #ec7063; }\n' +
      '.sm-dot.sm-blocked { fill: rgba(149, 165, 166, 0.35); stroke: #95a5a6; }\n' +
      '.sm-dot.sm-unknown { fill: #f2f4f6; stroke: #7d8891; stroke-dasharray: 3 2; }\n' +
      '.sm-ring { fill: none; stroke: #f1c40f; stroke-width: 2; }\n' +
      '.sm-penalty-badge { fill: #17202a; font-size: 10px; font-weight: 700; paint-order: stroke; stroke: #ffffff; stroke-width: 2.5px; }\n' +
      '.notes { font-size: 10.5px; color: #5d6d7e; line-height: 1.5; margin-top: 18px; border-top: 1px solid #d5dbdb; padding-top: 8px; }\n' +
      '.notes .nh { font-weight: 700; color: #34495e; }\n' +
      '@media (max-width: 640px) { .stat { min-width: 72px; } body { padding: 8px; } }\n' +
      '@media print { body { padding: 0; } .sheet { max-width: none; } a { color: inherit; } }\n' +
      '</style>\n</head>\n<body>\n<div class="sheet">\n' +

      '<div class="masthead"><h1>' + esc(teamName) + ' — Player profile</h1>' +
      '<div class="sub">' + nameLabel + ' · playerId: ' + esc(profile.playerId) +
      ' · ' + rows.length + ' match' + (rows.length === 1 ? '' : 'es') + ' in record' +
      ' · a read-only projection of the season engine (every number projected, never recomputed)</div></div>\n' +
      variantsLine +
      chips +

      participation +
      totalsSection +
      tallySection +
      matchesSection +
      mapSection +
      notes +

      '</div>\n</body>\n</html>\n';
  }

  return {
    computePlayerProfile: computePlayerProfile,
    renderPlayerProfileHtml: renderPlayerProfileHtml,
    renderPlayerProfileReport: renderPlayerProfileReport
  };
}
