// PitchLog — Match-day report engine (fresh-menu item 2, "match-day report";
// PitchLog-MATCH-DAY-REPORT-v1.0 — docs/match-day-report-specification.md).
//
// The coach-report engine SCOPED TO ONE MATCH. The renderer builds the SAME
// season CSV export pipeline scoped to the ONE session the analyst clicked
// (computeSeason([m]) → buildSeasonPlayerCsv — scoping at the source, never
// key-matching), then this module turns that single-match export into a
// self-contained, print-ready HTML match-day report.
//
// DESIGN LAWS (the coach-report laws, verbatim — src/season-report.js):
//   - The CSV is the ONLY input. No re-derivation from raw events, no second
//     implementation of any metric: every number in the report is either a
//     cell from the file, a SUM of additive count cells (team totals sum the
//     SEASON_SUMMARY rows — for a single-match export: one per player, each
//     holding that player's match totals), or a tally of exported strings.
//   - ONE parser: SeasonReport.parseSeasonCsv (window.SeasonReport in the
//     browser, require in Node). Never a second CSV parser, never a second
//     column contract. Prefix tolerance inherited (older, shorter exports
//     parse; missing tail columns read as unavailable, never 0).
//   - Exactly-one-match validation, never a guess: 0 distinct match keys →
//     { found:false, reason } (an honest data state); more than 1 → THROWS
//     listing the keys (a wiring misuse fails loudly).
//   - Player rows are FILE rows: one record per MATCH row, in the exporter's
//     player-major order (never re-sorted). Participation status words map
//     the participation_status codes 1:1; unknown codes render verbatim.
//   - Percentages are NEVER averaged. Per-player pass/duel success shows
//     exactly as exported; team-level shares are computed only from additive
//     sums and labelled with their universe (zone thirds: share of located
//     events). Rates needing unexported numerators are omitted.
//   - Null discipline: an empty cell prints as '—', never 0. minutes_est
//     empty → '—' with the quality code; minutes_reasons listed as codes.
//   - Deterministic output: no timestamps, stable sort orders, byte-identical
//     reruns on the same input.
//   - Self-contained HTML: inline CSS only, no scripts, no external
//     references — the season-report skeleton and skin (A4 print-ready).
//
// UMD: window.MatchDayReport in the renderer (loaded AFTER season-report.js —
// it consumes that module's parser — and BEFORE event-link.js), module.exports
// in Node (battery suite).
// =============================================================================

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MatchDayReport = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The parser authority: SeasonReport.parseSeasonCsv (one parser, never a
  // second). Browser: window.SeasonReport (index.html loads it before this
  // file). Node: require. Unavailable → buildMatchDay fails loudly below.
  var SeasonReportRef = (typeof window !== 'undefined' && window.SeasonReport &&
    typeof window.SeasonReport.parseSeasonCsv === 'function')
    ? window.SeasonReport
    : (function () { try { return require('./season-report.js'); } catch (e) { return null; } })();

  var RESULT_RE = /^([WDL])\s+(\d+)-(\d+)$/;

  // The participation_status codes → the presentation words (spec §2 law 4).
  // The CODE is the data; the WORD is stable presentation. Unknown codes
  // render verbatim — never a guess.
  var STATUS_WORDS = {
    STARTED_FULL: 'Starting XI — full match',
    STARTED: 'Starting XI',
    STARTED_SUBBED_OFF: 'Starting XI — subbed off',
    STARTED_SENT_OFF: 'Starting XI — sent off',
    SUB_ON: 'Substitute on',
    SUB_ON_SUBBED_OFF: 'Substitute on — subbed off',
    SUB_ON_SENT_OFF: 'Substitute on — sent off',
    UNUSED_SUB: 'Unused squad',
    UNKNOWN: 'Record incomplete',
    NOT_INVOLVED: 'Not involved'
  };

  // Additive count columns summed into `team` (the coach-report law: sums of
  // additive cells over the SEASON_SUMMARY rows — flat snake_case keys, the
  // file's own column names, never renamed here).
  var TEAM_SUM_COLUMNS = [
    'goals', 'shots', 'shots_on_target', 'chances', 'key_passes', 'crosses',
    'passes', 'presses', 'press_wins', 'interceptions', 'recoveries',
    'turnovers', 'fouls', 'yellow_cards', 'red_cards',
    'transitions_positive', 'transitions_negative', 'positive_events',
    'negative_events', 'events_total', 'big_chances', 'own_goals',
    'counter_presses', 'passes_with_end_location', 'progressive_passes',
    'switches_of_play', 'final_third_entries',
    'located_events', 'unlocated_events',
    'events_1h', 'events_2h', 'events_et1', 'events_et2',
    'state_winning', 'state_drawing', 'state_losing',
    'minutes_est',
    // tails (era-gated by the has* flags; absent columns read null → sum 0)
    'shots_set_piece', 'goals_set_piece', 'shots_penalty', 'goals_penalty',
    'situation_untagged', 'presses_linked', 'press_wins_linked',
    'line_breaking_passes'
  ];
  var ZONE_COLUMNS = [
    'zone_dl', 'zone_dc', 'zone_dr', 'zone_ml', 'zone_mc', 'zone_mr',
    'zone_al', 'zone_ac', 'zone_ar'
  ];

  // ---- cell readers (null discipline: empty → null, never 0) ----------------

  function txt(cells, i) {
    var v = (i === null || i === undefined) ? undefined : cells[i];
    return (typeof v === 'string') ? v : '';
  }
  function num(cells, i) {
    var s = txt(cells, i);
    if (s === '') return null;
    var v = Number(s);
    return (typeof v === 'number' && isFinite(v)) ? v : null;
  }
  function bool(cells, i) {
    var s = txt(cells, i);
    if (s === 'TRUE') return true;
    if (s === 'FALSE') return false;
    return null; // '' → not recorded
  }

  // ---------------------------------------------------------------------------
  // buildMatchDay(csvText) → { found:false, reason } | the match-day model.
  // ---------------------------------------------------------------------------

  function buildMatchDay(text) {
    if (!SeasonReportRef || typeof SeasonReportRef.parseSeasonCsv !== 'function') {
      throw new Error('match-day: season-report parser unavailable — window.SeasonReport is not loaded');
    }
    var parsed = SeasonReportRef.parseSeasonCsv(text); // errors pass through
    var idx = parsed.idx;
    var matchRows = parsed.matchRows;
    var summaryRows = parsed.summaryRows;
    var columns = parsed.columns;

    function has(name) {
      return typeof idx[name] === 'number' && idx[name] < columns;
    }

    // ---- exactly-one-match validation (never a silent pick) ----------------
    var keys = [];
    matchRows.forEach(function (cells) {
      var k = txt(cells, idx.match_key);
      if (keys.indexOf(k) === -1) keys.push(k);
    });
    if (keys.length === 0) {
      return { found: false, reason: 'no match rows in the export — load a match session in the Season view and try again' };
    }
    if (keys.length > 1) {
      throw new Error('match-day: expected a single-match export, found ' +
        keys.length + ' matches — ' + keys.map(function (k) { return '"' + k + '"'; }).join(', ') +
        ' — scope the export to ONE session (the renderer builds it from [m])');
    }

    // ---- context: the match's own cells (identical across its rows) -------
    var row0 = matchRows[0];
    var r = txt(row0, idx.result).match(RESULT_RE);
    var context = {
      matchKey: keys[0],
      date: txt(row0, idx.date),
      opponent: txt(row0, idx.opponent),
      competition: txt(row0, idx.competition),
      homeAway: txt(row0, idx.home_away),
      outcome: r ? r[1] : null,
      gf: r ? Number(r[2]) : null,
      ga: r ? Number(r[3]) : null,
      x1Status: txt(row0, idx.x1_status) || null
    };

    // ---- players: one record per MATCH row, FILE order ---------------------
    var players = matchRows.map(function (cells) {
      var status = txt(cells, idx.participation_status);
      var p = {
        id: txt(cells, idx.player_id),
        name: txt(cells, idx.player_name) || txt(cells, idx.player_id),
        number: txt(cells, idx.player_number),
        status: status,
        statusWord: STATUS_WORDS[status] || status,
        started: bool(cells, idx.started),
        subbedOn: bool(cells, idx.subbed_on),
        subbedOnMin: num(cells, idx.subbed_on_min),
        subbedOff: bool(cells, idx.subbed_off),
        subbedOffMin: num(cells, idx.subbed_off_min),
        sentOff: bool(cells, idx.sent_off),
        minutesEst: num(cells, idx.minutes_est),
        minutesQuality: txt(cells, idx.minutes_quality) || null,
        minutesReasons: txt(cells, idx.minutes_reasons) || null
      };
      // output / work-rate / discipline counts (cells verbatim, null-aware)
      [['goals', 'goals'], ['shots', 'shots'], ['shotsOnTarget', 'shots_on_target'],
        ['chances', 'chances'], ['keyPasses', 'key_passes'], ['crosses', 'crosses'],
        ['passes', 'passes'], ['passSuccessPct', 'pass_success_pct'],
        ['presses', 'presses'], ['pressWins', 'press_wins'],
        ['interceptions', 'interceptions'], ['recoveries', 'recoveries'],
        ['turnovers', 'turnovers'], ['fouls', 'fouls'],
        ['yellowCards', 'yellow_cards'], ['redCards', 'red_cards'],
        ['transitionsPositive', 'transitions_positive'],
        ['transitionsNegative', 'transitions_negative'],
        ['positiveEvents', 'positive_events'], ['negativeEvents', 'negative_events'],
        ['eventsTotal', 'events_total'],
        ['locatedEvents', 'located_events'], ['unlocatedEvents', 'unlocated_events'],
        ['events1h', 'events_1h'], ['events2h', 'events_2h'],
        ['eventsEt1', 'events_et1'], ['eventsEt2', 'events_et2'],
        ['stateWinning', 'state_winning'], ['stateDrawing', 'state_drawing'],
        ['stateLosing', 'state_losing'],
        ['duelsWon', 'duels_won'], ['duelsLost', 'duels_lost'],
        ['duelSuccessPct', 'duel_success_pct'],
        ['bigChances', 'big_chances'], ['ownGoals', 'own_goals'],
        ['counterPresses', 'counter_presses'],
        ['progressivePasses', 'progressive_passes'],
        ['switchesOfPlay', 'switches_of_play'],
        ['finalThirdEntries', 'final_third_entries'],
        // tails (null when the file predates the column — the era flags say)
        ['shotsSetPiece', 'shots_set_piece'], ['goalsSetPiece', 'goals_set_piece'],
        ['shotsPenalty', 'shots_penalty'], ['goalsPenalty', 'goals_penalty'],
        ['situationUntagged', 'situation_untagged'],
        ['pressesLinked', 'presses_linked'], ['pressWinsLinked', 'press_wins_linked'],
        ['lineBreakingPasses', 'line_breaking_passes']
      ].forEach(function (pair) {
        p[pair[0]] = has(pair[1]) ? num(cells, idx[pair[1]]) : null;
      });
      p.stateSuppressed = txt(cells, idx.state_suppressed) || null;
      p.zones = {};
      ZONE_COLUMNS.forEach(function (c) {
        p.zones[c] = has(c) ? (num(cells, idx[c]) || 0) : 0;
      });
      p.zoneUnlocated = has('zone_unlocated') ? (num(cells, idx.zone_unlocated) || 0) : 0;
      return p;
    });

    // ---- team: the coach-report law — additive sums over the SUMMARY rows -
    var team = {};
    TEAM_SUM_COLUMNS.forEach(function (c) {
      team[c] = has(c)
        ? summaryRows.reduce(function (s, cells) {
            var v = num(cells, idx[c]);
            return s + (v === null ? 0 : v);
          }, 0)
        : null; // column absent from the file → unavailable, never 0
    });
    ZONE_COLUMNS.forEach(function (c) {
      team[c] = has(c)
        ? summaryRows.reduce(function (s, cells) { return s + (num(cells, idx[c]) || 0); }, 0)
        : null;
    });
    team.zone_unlocated = has('zone_unlocated')
      ? summaryRows.reduce(function (s, cells) { return s + (num(cells, idx.zone_unlocated) || 0); }, 0)
      : null;
    team.hasSituation = has('shots_set_piece');
    team.hasLinks = has('presses_linked') && has('press_wins_linked');
    team.hasLineBreaks = has('line_breaking_passes');

    // ---- data quality: the file's own states, tallied ----------------------
    var mix = { RELIABLE: 0, ESTIMATED: 0, MIXED: 0, UNAVAILABLE: 0 };
    players.forEach(function (p) {
      var q = p.minutesQuality;
      if (q) {
        if (!Object.prototype.hasOwnProperty.call(mix, q)) mix[q] = 0; // an unseen code — still the file's own
        mix[q]++;
      }
    });
    var suppressedCodes = [];
    players.forEach(function (p) {
      if (p.stateSuppressed && suppressedCodes.indexOf(p.stateSuppressed) === -1) {
        suppressedCodes.push(p.stateSuppressed);
      }
    });
    var dataQuality = {
      minutesQualityMix: mix,
      unlocatedEvents: team.unlocated_events,
      x1Status: context.x1Status,
      unknownStatusPlayers: players.filter(function (p) { return p.status === 'UNKNOWN'; })
        .map(function (p) { return p.name; }),
      stateSuppressedCodes: suppressedCodes
    };

    return {
      found: true,
      context: context,
      players: players,
      team: team,
      dataQuality: dataQuality,
      columns: columns
    };
  }

  // ---------------------------------------------------------------------------
  // Rendering — self-contained HTML, inline CSS only, no scripts, no external
  // references (the season-report skeleton and skin). '—' for every
  // unavailable value (never 0).
  // ---------------------------------------------------------------------------

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function cell(v, suffix) {
    return (v === null || v === undefined) ? '—' : esc(String(v)) + (suffix || '');
  }
  function intCell(v) {
    return (v === null || v === undefined) ? '—' : esc(String(Math.round(v)));
  }
  function min1(v) {
    return (v === null || v === undefined) ? '—' : esc(String(Math.round(v))) + '′';
  }

  function statusCell(p) {
    var s = esc(p.statusWord);
    if (p.subbedOnMin !== null && p.subbedOnMin !== undefined) s += ' · on ' + esc(String(Math.round(p.subbedOnMin))) + '′';
    if (p.subbedOffMin !== null && p.subbedOffMin !== undefined) s += ' · off ' + esc(String(Math.round(p.subbedOffMin))) + '′';
    return s;
  }

  function renderMatchDayReport(model, meta) {
    if (!model || model.found !== true) return ''; // the caller toasts the reason
    var m = meta || {};
    var teamName = m.team || 'MatchTag';
    var c = model.context;
    var team = model.team;
    var players = model.players;
    var dq = model.dataQuality;

    // playing rows (the appearance law: started or subbed on) — the output
    // and work-rate tables; the LINE-UP table shows every recorded row.
    var playing = players.filter(function (p) { return p.started === true || p.subbedOn === true; });

    var locatedTotal = team.located_events || 0;
    var thirdDef = (team.zone_dl || 0) + (team.zone_dc || 0) + (team.zone_dr || 0);
    var thirdMid = (team.zone_ml || 0) + (team.zone_mc || 0) + (team.zone_mr || 0);
    var thirdAtt = (team.zone_al || 0) + (team.zone_ac || 0) + (team.zone_ar || 0);
    var share = function (v) { return locatedTotal > 0 ? Math.round((v / locatedTotal) * 100) : null; };

    var periodTotal = (team.events_1h || 0) + (team.events_2h || 0) +
      (team.events_et1 || 0) + (team.events_et2 || 0);
    var stateTotal = (team.state_winning || 0) + (team.state_drawing || 0) + (team.state_losing || 0);

    var homeAway = c.homeAway === 'home' ? 'Home' : (c.homeAway === 'away' ? 'Away' : (c.homeAway || '—'));
    var score = c.outcome === null ? '—' : esc(String(c.gf)) + ' : ' + esc(String(c.ga));
    var outcomeChip = c.outcome === null ? '' :
      ' <span class="chip chip-' + c.outcome.toLowerCase() + '">' + c.outcome + '</span>';

    var card = function (label, value) {
      return '<div class="stat"><div class="stat-label">' + esc(label) + '</div>' +
        '<div class="stat-value">' + value + '</div></div>';
    };

    // ---- line-up & participation ---------------------------------------------
    var lineUpRows = players.map(function (p, i) {
      return '<tr>' +
        '<td class="dim">' + intCell(i + 1) + '</td>' +
        '<td class="name">' + (p.number ? esc(p.number) + ' ' : '') + esc(p.name) + '</td>' +
        '<td>' + statusCell(p) + '</td>' +
        '<td>' + min1(p.minutesEst) + '</td>' +
        '<td class="dim">' + cell(p.minutesQuality) + '</td>' +
        '</tr>';
    }).join('');

    // ---- player output (this match) ------------------------------------------
    var outputRows = playing.map(function (p) {
      var duelCell = (p.duelsWon === null && p.duelsLost === null) ? '—'
        : intCell(p.duelsWon) + '–' + intCell(p.duelsLost) +
          (p.duelSuccessPct === null ? '' : ' (' + esc(String(p.duelSuccessPct)) + '%)');
      return '<tr>' +
        '<td class="name">' + (p.number ? esc(p.number) + ' ' : '') + esc(p.name) + '</td>' +
        '<td>' + min1(p.minutesEst) + '</td>' +
        '<td class="strong">' + intCell(p.goals) + '</td>' +
        '<td>' + intCell(p.shots) + '</td>' +
        '<td>' + intCell(p.shotsOnTarget) + '</td>' +
        '<td>' + intCell(p.keyPasses) + '</td>' +
        '<td>' + cell(p.passSuccessPct, '%') + '</td>' +
        '<td>' + duelCell + '</td>' +
        '<td>' + intCell(p.yellowCards) + '/' + intCell(p.redCards) + '</td>' +
        '<td>' + intCell(p.bigChances) + '</td>' +
        '<td>' + intCell(p.eventsTotal) + '</td>' +
        '</tr>';
    }).join('');

    // ---- work rate & progression ----------------------------------------------
    var workRows = playing.map(function (p) {
      return '<tr>' +
        '<td class="name">' + (p.number ? esc(p.number) + ' ' : '') + esc(p.name) + '</td>' +
        '<td>' + intCell(p.pressWins) + '/' + intCell(p.presses) + '</td>' +
        '<td>' + intCell(p.interceptions) + '</td>' +
        '<td>' + intCell(p.recoveries) + '</td>' +
        '<td>' + intCell(p.turnovers) + '</td>' +
        '<td>' + intCell(p.progressivePasses) + '</td>' +
        '<td>' + intCell(p.switchesOfPlay) + '</td>' +
        '<td>' + intCell(p.finalThirdEntries) + '</td>' +
        '</tr>';
    }).join('');

    var bar = function (label, v, cls) {
      var s = share(v);
      return '<div class="bar-row"><span class="bar-label">' + esc(label) + '</span>' +
        '<span class="bar-track"><span class="bar ' + (cls || '') + '" style="width:' +
        (s === null ? 0 : Math.max(s, 1)) + '%"></span></span>' +
        '<span class="bar-val">' + intCell(v) + (s === null ? '' : ' · ' + s + '%') + '</span></div>';
    };
    var stateBar = function (label, v) {
      var s = stateTotal > 0 ? Math.round((v / stateTotal) * 100) : null;
      return '<div class="bar-row"><span class="bar-label">' + esc(label) + '</span>' +
        '<span class="bar-track"><span class="bar" style="width:' +
        (s === null ? 0 : Math.max(s, 1)) + '%"></span></span>' +
        '<span class="bar-val">' + intCell(v) + (s === null ? '' : ' · ' + s + '%') + '</span></div>';
    };

    // ---- tails (era-gated; legacy files degrade with the re-export note) ------
    var spS = team.shots_set_piece, spG = team.goals_set_piece;
    var penS = team.shots_penalty, penG = team.goals_penalty;
    var situationSection = (function () {
      if (team.hasSituation === false) {
        return '<p class="dim" style="font-size:11px;margin:4px 0">Set-piece &amp; penalties: not in this export — re-export from the Season view to include the situation columns.</p>\n';
      }
      var conv = spS > 0 ? Math.round((100 * spG) / spS) : null;
      var spPlayers = players.filter(function (p) {
        return ((p.shotsSetPiece || 0) + (p.goalsSetPiece || 0) +
          (p.shotsPenalty || 0) + (p.goalsPenalty || 0)) > 0;
      });
      var rows = spPlayers.map(function (p) {
        return '<tr><td class="name">' + (p.number ? esc(p.number) + ' ' : '') + esc(p.name) + '</td>' +
          '<td>' + intCell(p.shotsSetPiece) + '</td>' +
          '<td>' + intCell(p.goalsSetPiece) + '</td>' +
          '<td>' + intCell((p.shotsPenalty === null && p.goalsPenalty === null) ? null : (p.shotsPenalty || 0) + (p.goalsPenalty || 0)) + '</td>' +
          '<td>' + intCell(p.goalsPenalty) + '</td></tr>';
      }).join('');
      return '<p class="dim" style="font-size:11px;margin:4px 0">From tagged situations: ' +
        intCell(spS) + ' set-piece shots · ' + intCell(spG) + ' goal' + (spG === 1 ? '' : 's') +
        ' (' + (conv === null ? '—' : conv + '%') + ' of set-piece shots) · ' +
        intCell((penS === null ? 0 : penS) + (penG === null ? 0 : penG)) + ' penalties taken, ' +
        intCell(penG) + ' scored · ' + intCell(team.situation_untagged) +
        ' without situation tagged — never folded into open play.</p>' +
        (rows ? '<div class="tbl-wrap"><table><tr><th>Player</th><th>SP shots</th><th>SP goals</th><th>Pens taken</th><th>Pens scored</th></tr>' + rows + '</table></div>' : '');
    })();

    var linkedLine = (function () {
      if (team.hasLinks === false) {
        return '<p class="dim" style="font-size:11px;margin:4px 0">Linked presses: not in this export — re-export from the Season view to include the linked columns.</p>\n';
      }
      return '<p class="dim" style="font-size:11px;margin:4px 0">Press link-ups: ' +
        intCell(team.presses_linked) + ' presses linked to a dueling opponent event, ' +
        intCell(team.press_wins_linked) + ' of them won at the point of the press (the app&#39;s match analytics carries the full linked-cell breakdown; the export carries counts only).</p>\n';
    })();

    var lineBreakLine = (function () {
      if (team.hasLineBreaks === false) {
        return '<p class="dim" style="font-size:11px;margin:4px 0">Line breaks — recorded opponent line: not in this export — record the opponent line in Match setup and re-export from the Season view to include the line_breaking_passes column.</p>\n';
      }
      return '<p class="dim" style="font-size:11px;margin:4px 0">Line breaks — recorded opponent line (measured): ' +
        intCell(team.line_breaking_passes) + ' line-breaking passes attributed to exported players — measured against the opponent&#39;s line depth as recorded for the whole period (not as it moved within the period; PitchLog-OPPONENT-LINE-v1.0). The coverage envelope is stated in the app&#39;s match analytics; the export carries counts only.</p>\n';
    })();

    // ---- data-quality notes ----------------------------------------------------
    var mixParts = ['RELIABLE', 'ESTIMATED', 'MIXED', 'UNAVAILABLE'].concat(
      Object.keys(dq.minutesQualityMix).filter(function (k) {
        return ['RELIABLE', 'ESTIMATED', 'MIXED', 'UNAVAILABLE'].indexOf(k) === -1;
      }).sort()
    ).map(function (k) {
      return intCell(dq.minutesQualityMix[k]) + ' ' + esc(k.toLowerCase());
    }).join(' · ');
    var unknownLine = dq.unknownStatusPlayers.length > 0
      ? ' Squad rows with an incomplete participation record: ' + dq.unknownStatusPlayers.map(esc).join(', ') + '.'
      : '';
    var x1Line = (dq.x1Status && dq.x1Status !== 'MATCH')
      ? ' Record check: starting XI vs the recorded score chain reads ' + esc(dq.x1Status) + '.'
      : '';
    var suppressedLine = dq.stateSuppressedCodes.length > 0
      ? ' Score-state split suppressed (' + dq.stateSuppressedCodes.map(esc).join(', ') + ') — the score chain was incomplete for part of the match.'
      : '';

    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' +
      '<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      '<title>' + esc(teamName) + ' — Match-day report ' + esc(c.date || '—') + '</title>\n' +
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
      'td.name { font-weight: 600; }\n' +
      'td.dim, .dim { color: #7f8c8d; }\n' +
      'td.strong { font-weight: 700; }\n' +
      'tr:nth-child(even) td { background: #f4f9f6; }\n' +
      '.chip { display: inline-block; font-size: 9px; font-weight: 700; border-radius: 3px; padding: 1px 5px; margin-left: 5px; vertical-align: 1px; }\n' +
      '.chip-w { background: #e8f6ee; color: #0b6b3a; }\n.chip-d { background: #fef9e7; color: #b7950b; }\n.chip-l { background: #fdedec; color: #943126; }\n' +
      '.bar-row { display: flex; align-items: center; gap: 8px; margin: 6px 0; }\n' +
      '.bar-label { width: 130px; font-size: 11px; color: #34495e; }\n' +
      '.bar-track { flex: 1; background: #eaeded; border-radius: 4px; height: 12px; overflow: hidden; }\n' +
      '.bar { display: block; height: 100%; background: #0b6b3a; }\n.bar.mid { background: #117a65; }\n.bar.att { background: #148f77; }\n' +
      '.bar-val { width: 150px; font-size: 11px; color: #34495e; }\n' +
      '.notes { font-size: 10.5px; color: #5d6d7e; line-height: 1.5; margin-top: 18px; border-top: 1px solid #d5dbdb; padding-top: 8px; }\n' +
      '.section { page-break-inside: avoid; }\n' +
      '@media (max-width: 640px) { .stat { min-width: 72px; } body { padding: 8px; } }\n' +
      '@media print { body { padding: 0; } .sheet { max-width: none; } a { color: inherit; } }\n' +
      '</style>\n</head>\n<body>\n<div class="sheet">\n' +

      '<div class="masthead"><h1>' + esc(teamName) + ' — Match-day report</h1>' +
      '<div class="sub">' + esc(c.date || '—') + ' · ' + esc(homeAway) +
      ' · vs ' + esc(c.opponent || '—') + ' · ' + esc(c.competition || '—') +
      ' · generated from the single-match season CSV export (' + intCell(model.columns) + ' columns) · ' +
      intCell(players.length) + ' squad rows</div></div>\n' +

      '<div class="chips">' +
      card('Score', score + outcomeChip) +
      card('Player-minutes tracked', intCell(team.minutes_est) + '′') +
      card('Events', intCell(team.events_total)) +
      card('Unlocated', intCell(team.unlocated_events)) +
      '</div>\n' +

      '<div class="section"><h2>Line-up &amp; participation</h2><div class="tbl-wrap"><table>' +
      '<tr><th>#</th><th>Player</th><th>Status</th><th>Min</th><th>Min quality</th></tr>' +
      (lineUpRows || '<tr><td colspan="5" class="dim">no squad rows in export</td></tr>') +
      '</table></div>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">Status words map the exporter&#39;s participation codes; sub times are the recorded markers. "Unused squad" = squad-listed, never entered.</p></div>\n' +

      '<div class="section"><h2>Player output — this match</h2><div class="tbl-wrap"><table class="tbl-compact">' +
      '<tr><th>Player</th><th>Min</th><th>G</th><th>Shots</th><th>SoT</th><th>Key passes</th><th>Pass %</th><th>Duels W–L</th><th>Y/R</th><th>Big chances</th><th>Events</th></tr>' +
      (outputRows || '<tr><td colspan="11" class="dim">no appearing players in export</td></tr>') +
      '</table></div>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">Per-player pass % and duel % are the exporter&#39;s own pooled values, shown exactly as exported — never averaged.</p></div>\n' +

      '<div class="section"><h2>Work rate &amp; progression</h2><div class="tbl-wrap"><table>' +
      '<tr><th>Player</th><th>Press wins</th><th>Interceptions</th><th>Recoveries</th><th>Turnovers</th><th>Progressive passes</th><th>Switches</th><th>Final-third entries</th></tr>' +
      (workRows || '<tr><td colspan="8" class="dim">no appearing players in export</td></tr>') +
      '</table></div></div>\n' +

      '<div class="section"><h2>Match split</h2>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">By period' + (periodTotal > 0 ? ' (' + intCell(periodTotal) + ' events)' : '') + ': ' +
      '1H ' + intCell(team.events_1h) + ' · 2H ' + intCell(team.events_2h) +
      (team.events_et1 > 0 || team.events_et2 > 0
        ? ' · ET ' + intCell((team.events_et1 || 0) + (team.events_et2 || 0)) : '') +
      ' — non-play markers (substitutions and similar) sit outside the period buckets.</p>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">By score state' + (stateTotal > 0 ? ' (' + intCell(stateTotal) + ' events)' : '') + ':</p>' +
      stateBar('Winning', team.state_winning) +
      stateBar('Drawing', team.state_drawing) +
      stateBar('Losing', team.state_losing) +
      '</div>\n' +

      '<div class="section"><h2>Where the ball was</h2>' +
      bar('Defensive third', thirdDef, '') +
      bar('Middle third', thirdMid, 'mid') +
      bar('Attacking third', thirdAtt, 'att') +
      '<p class="dim" style="font-size:11px;margin:4px 0">Shares of the ' + intCell(locatedTotal) +
      ' located events (zones as exported; ' + intCell(team.unlocated_events) + ' unlocated, counted and reported, never plotted).</p></div>\n' +

      '<div class="section"><h2>Situations &amp; link-ups</h2>' +
      situationSection + linkedLine + lineBreakLine +
      '</div>\n' +

      '<div class="notes"><b>Data quality.</b> Minutes quality: ' + mixParts + '.' +
      unknownLine + x1Line + suppressedLine + ' ' +
      '<b>About this report.</b> Every number comes from the single-match season CSV export: cells as exported, sums of additive counts, and the exported participation and result strings. ' +
      'Percentages are the exporter&#39;s own pooled values and are never averaged across players; team-level rates that would need unexported numerators are deliberately omitted. ' +
      '&#8220;—&#8221; means the value was not available in the export — it is never shown as 0. ' +
      'Generated by the Season view match-day report — no network, no dependencies; print to PDF from any browser (A4).</div>\n' +

      '</div>\n</body>\n</html>\n';
  }

  return {
    buildMatchDay: buildMatchDay,
    renderMatchDayReport: renderMatchDayReport
  };
});
