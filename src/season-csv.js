// PitchLog — Season Player CSV Export V1 (PSD-V2, Phase E)
//
// Pure PRESENTATION layer for the Player & Season Core output (PS):
// docs/player-season-data-specification.md §8.2 PSD-V2 — one row per
// player×match plus one SEASON_SUMMARY row per player, with the EXACT
// 63-column order/names fixed by the spec.
//
// Stage 8 (docs/pass-endlocation-specification.md §10): FOUR tail columns
// are appended after the spec's 63 (67 total) — passes_with_end_location,
// progressive_passes, switches_of_play, final_third_entries — computed by
// REUSING window.PassEndEngine.computePassEndMetrics on that player's raw
// event slice (never a second implementation). The slice is grouped by the
// SAME identity the PS core uses (raw ev.playerId — names resolve per
// session, never merged). Cells are pooled COUNTS with the engine's
// envelope semantics; percentages remain forbidden (spec §3.4). When the
// engine is unavailable the four cells are EMPTY — never 0-filled (null
// discipline); a player with a slice and no both-located events is an
// honest measured 0.
//
// P3 situation tail (register P3, set-piece surfaces — spec §8.2 list): FIVE
// tail columns appended after 'minutes' (79 total) — shots_set_piece,
// goals_set_piece, shots_penalty, goals_penalty, situation_untagged —
// computed by REUSING window.ShotMapEngine.computeSituationCounts on the
// player's raw slice (the same situation read the shot map draws from; never
// a second implementation). Cells are SEASON-POOLED counts on every row of
// the player, the Stage 8 precedent: the raw slice carries no match identity,
// so a per-match split would be fabricated. situation_untagged mixes Shot- and
// Goal-label events without a tagged Situation — never folded into open play
// (the map's unclassified law). Without the engine or the slice option the
// five cells are EMPTY — never 0-filled (null discipline); with a slice they
// are measured integers (0 is honest).
//
// DM-1b event-link tail (docs/deferred-metrics-specification.md §8.6):
// presses_linked, press_wins_linked appended after 'situation_untagged'
// (81 total) — computed by REUSING window.EventLink.computePressLinksByPlayer
// (the same counter's by-player projection, spec §8.1; never a second
// implementation). Liveness resolves within ONE session's event list (event
// ids restart every session), so these cells consume the SEPARATE
// options.eventsBySession array (one raw event array per session, any order —
// sums commute) — NOT eventsByPlayer, whose season-wide slices would falsely
// resolve cross-session ids. Season-pooled on every row (Stage 8 precedent);
// measured integers with the option + engine present (0 honest — a player
// with presses and no live link is a measured 0); EMPTY only when the engine
// or the option is genuinely unavailable (null discipline). ADDITIVE COUNTS
// ONLY — no ratios ever exported (§2.3).
//
// DM-2b line-break tail (docs/deferred-metrics-specification.md §10.3 —
// PitchLog-OPPONENT-LINE-v1.0): line_breaking_passes appended after the
// event-link tails (82 total) — computed by REUSING window.LineBreakEngine.
// lineBreaksByPlayer (the one counter's by-player projection; never a second
// implementation). Called ONCE PER SESSION with THAT session's recorded
// opponentLines (the map is session data), consumed through the SEPARATE
// options.linesBySession array PARALLEL to eventsBySession (same index = same
// session; a length mismatch disables the cells — alignment is never
// guessed). The DM-2a §9.1 row law survives the accumulation: a player never
// measured in any session has NO accumulated row → an EMPTY cell (the
// universe is absent — never zero-filled); a measured player with no breaking
// pass holds a measured 0. Season-pooled on every row (Stage 8 precedent);
// EMPTY cells when the engine or either option is unavailable (null
// discipline). ADDITIVE COUNTS ONLY — no ratios ever exported.
//
// Spec: docs/player-season-data-specification.md (PitchLog-PLAYER-SEASON-SPEC-v1.0-draft, §8.2/§8.4/§8.5)
//
// ARCHITECTURE (spec §8.2/§8.3):
//   - Consumes the PS output READ-ONLY (PS is the PlayerSeasonEngine
//     computeSeason result). No recomputation, no methodology, no engine
//     changes, no new dependencies, no server, no network.
//   - UMD: window.SeasonCsvEngine in the renderer (loaded AFTER
//     player-season.js and recent-form.js, BEFORE renderer.js),
//     module.exports in Node (tests).
//   - csvEscape is behavior-identical to the renderer's exporter (§8.2
//     "reuse the existing exporters verbatim"): quote a cell iff it contains
//     a comma, double quote, or newline; double internal double quotes.
//     Line endings LF, no trailing newline — the existing exporters'
//     conventions (join('\n')). Since R2-A the shared file-write layer in
//     main.js prepends the UTF-8 BOM when the CSV hits disk; this engine's
//     output STRING stays BOM-free (pinned by season-csv-check SC-T7.4), so
//     the exported file is BOM-marked without touching the string or its
//     semantics.
//   - Rendering conventions (§8.5 + approved presentation decisions):
//       counts → integers; minutes/percentages → 1 decimal half-up
//       (roundHalfUp1, same house helper); booleans → TRUE/FALSE;
//       unavailable values (null / missing denominator) → EMPTY cell,
//       NEVER 0 (null discipline — no silent zero-fill, spec §7/PSD-H);
//       minutes_reasons → engine reason codes joined with ';';
//       result → "W 2-1" / "D 1-1" / "L 0-2" (empty when no result);
//       state_suppressed → the engine's gameStateSuppressedReason or empty.
//   - SEASON_SUMMARY rows: sentinel match_key 'SEASON_SUMMARY'; the
//     per-match context columns (date/opponent/competition/home_away/
//     result/x1_status) and the per-match participation columns are empty;
//     participation_status carries 'SEASON_SUMMARY'; totals/percentages/
//     spatial/period/state cells come from PS.players[pid] (pooled season
//     rollups — never averages of percentages); minutes_est is the season
//     estimated-minutes rollup (reliable + estimated seconds / 60, 1
//     decimal) with the season minutes-quality code and reason rollup.
//   - Row order: player-major — players in PS.playerOrder (appearances
//     desc → totals.events desc → playerId asc, engine order); within a
//     player, match rows in season order (matchRecordIndexes), then that
//     player's SEASON_SUMMARY row.
//
// NOT in V1 here (spec RF-Q3 / PSD §8.2 scope): Recent Form blocks, legacy
// event-dump replacement, any CSV beyond the exact PSD-V2 column list.

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SeasonCsvEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SPEC = 'PitchLog-PLAYER-SEASON-SPEC-v1.0-draft-PSD-V2';

  // §8.2 — EXACT 63-column order and names (verbatim from the spec), plus
  // the four Stage 8 tail columns (docs/pass-endlocation-specification.md
  // §10) appended AFTER the spec list — never reordered, never renamed.
  var COLUMNS = [
    'match_key', 'date', 'opponent', 'competition', 'home_away', 'result',
    'x1_status',
    'player_id', 'player_name', 'player_number',
    'participation_status', 'started', 'subbed_on', 'subbed_on_min',
    'subbed_off', 'subbed_off_min', 'sent_off',
    'minutes_est', 'minutes_quality', 'minutes_reasons',
    'goals', 'shots', 'shots_on_target', 'chances', 'key_passes', 'crosses',
    'passes', 'pass_success_pct', 'presses', 'press_wins', 'interceptions',
    'recoveries', 'turnovers', 'duels', 'fouls', 'yellow_cards', 'red_cards',
    'transitions_positive', 'transitions_negative', 'positive_events',
    'negative_events', 'events_total',
    'located_events', 'unlocated_events', 'located_share_pct',
    'events_1h', 'events_2h', 'events_et1', 'events_et2',
    'state_winning', 'state_drawing', 'state_losing', 'state_suppressed',
    'zone_dl', 'zone_dc', 'zone_dr', 'zone_ml', 'zone_mc', 'zone_mr',
    'zone_al', 'zone_ac', 'zone_ar', 'zone_unlocated',
    'passes_with_end_location', 'progressive_passes', 'switches_of_play',
    'final_third_entries', 'duels_won', 'duels_lost', 'duel_success_pct',
    'big_chances', 'own_goals', 'counter_presses', 'minutes',
    'shots_set_piece', 'goals_set_piece', 'shots_penalty', 'goals_penalty',
    'situation_untagged',
    // DM-1b event-link tail (§8.6) — additive linked counts only
    'presses_linked', 'press_wins_linked',
    // DM-2b line-break tail (§10.3) — additive count only
    'line_breaking_passes'
  ];

  // csvEscape — behavior-identical to the renderer's exporter (verbatim).
  function csvEscape(value) {
    var str = String(value);
    if (str.indexOf(',') !== -1 || str.indexOf('"') !== -1 || str.indexOf('\n') !== -1) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  // House precision helper (spec §1.3 convention, same formula as the engines).
  function roundHalfUp1(x) { return Math.round((x + Number.EPSILON) * 10) / 10; }

  function fmt1(v) {
    if (v === null || v === undefined || typeof v !== 'number' || !isFinite(v)) return '';
    return roundHalfUp1(v).toFixed(1);
  }
  function fmtInt(v) {
    if (v === null || v === undefined || typeof v !== 'number' || !isFinite(v)) return '';
    return String(Math.round(v));
  }
  function fmtBool(v) {
    if (v === true) return 'TRUE';
    if (v === false) return 'FALSE';
    return '';
  }
  function str(v) { return (typeof v === 'string') ? v : (v === null || v === undefined ? '' : String(v)); }

  // Player count metric key per CSV column (engine metric names, §1.2).
  var METRIC_MAP = {
    goals: 'goals', shots: 'shots', shots_on_target: 'shotsOnTarget',
    chances: 'chances', key_passes: 'keyPasses', crosses: 'crosses',
    passes: 'passes', presses: 'presses', press_wins: 'pressWins',
    interceptions: 'interceptions', recoveries: 'recoveries',
    turnovers: 'turnovers', duels: 'duels', fouls: 'fouls',
    yellow_cards: 'yellowCards', red_cards: 'redCards',
    transitions_positive: 'transitionsPositive',
    transitions_negative: 'transitionsNegative',
    positive_events: 'positiveEvents', negative_events: 'negativeEvents',
    events_total: 'events'
  };

  // 3×3 zone key per CSV column (engine spatial zone names, §1.2).
  var ZONE_MAP = {
    zone_dl: 'Defensive third · Left channel',
    zone_dc: 'Defensive third · Central channel',
    zone_dr: 'Defensive third · Right channel',
    zone_ml: 'Middle third · Left channel',
    zone_mc: 'Middle third · Central channel',
    zone_mr: 'Middle third · Right channel',
    zone_al: 'Attacking third · Left channel',
    zone_ac: 'Attacking third · Central channel',
    zone_ar: 'Attacking third · Right channel'
  };
  var STATE_COLS = [
    ['state_winning', 'WINNING'], ['state_drawing', 'DRAW'], ['state_losing', 'LOSING']
  ];
  var PERIOD_COLS = [
    ['events_1h', '1H'], ['events_2h', '2H'], ['events_et1', 'ET1'], ['events_et2', 'ET2']
  ];

  function resultCell(r) {
    if (!r || r.outcome === null || r.scoreFor === null || r.scoreAgainst === null) return '';
    return r.outcome + ' ' + r.scoreFor + '-' + r.scoreAgainst;
  }

  function countCells(countsObj, passSuccessValue) {
    var out = [];
    Object.keys(METRIC_MAP).forEach(function (col) {
      // pass_success_pct is spliced in at its exact spec position between
      // 'passes' and 'presses' — handled by the caller's column assembly.
      if (col === 'passes') {
        out.push(fmtInt(countsObj ? countsObj[METRIC_MAP.passes] : null));
        out.push(fmt1(passSuccessValue));
      }
      if (col !== 'passes') out.push(fmtInt(countsObj ? countsObj[METRIC_MAP[col]] : null));
    });
    return out;
  }

  function spatialLocatedCells(spatial) {
    // located_events, unlocated_events, located_share_pct (columns 43–45).
    return [
      fmtInt(spatial ? spatial.located : null),
      fmtInt(spatial ? spatial.unlocated : null),
      fmt1(spatial && spatial.locatedShare ? spatial.locatedShare.value : null)
    ];
  }

  function zoneCells(spatial) {
    // zone_dl … zone_ar (9 grid zones) + zone_unlocated (columns 54–63).
    var out = [];
    Object.keys(ZONE_MAP).forEach(function (col) {
      out.push(fmtInt(spatial && spatial.zones ? (spatial.zones[ZONE_MAP[col]] || 0) : null));
    });
    out.push(fmtInt(spatial ? (spatial.unlocatedZone || 0) : null));
    return out;
  }

  function stateCells(stateObj, suppressedReason) {
    var out = [];
    STATE_COLS.forEach(function (pair) {
      out.push(fmtInt(stateObj && stateObj[pair[1]] ? stateObj[pair[1]].events : null));
    });
    out.push(str(suppressedReason || ''));
    return out;
  }

  function periodCells(periodsObj) {
    return PERIOD_COLS.map(function (pair) {
      return fmtInt(periodsObj && periodsObj[pair[1]] ? periodsObj[pair[1]].events : null);
    });
  }

  // One player×match row (cells in the exact §8.2 order + the Stage 8 tail;
  // not yet escaped). peCells is the Stage 8 four-cell closure for the row's
  // player (engine-derived; see buildSeasonPlayerCsv).
  function matchRowCells(rec, match, peCells, smCells, elCells, lbCells) {
    var r = match && match.result ? match.result : null;
    var cells = [];
    // match context (1–7)
    cells.push(str(rec.matchKey && rec.matchKey.label));
    cells.push(str(rec.date));
    cells.push(str(rec.opponent));
    cells.push(str(rec.competition));
    cells.push(str(rec.homeAway));
    cells.push(resultCell(r));
    cells.push(r ? str(r.x1Status) : '');
    // player identity (8–10)
    cells.push(str(rec.playerId));
    cells.push(str(rec.name));
    cells.push(str(rec.number));
    // participation (11–17)
    cells.push(str(rec.participation && rec.participation.status));
    cells.push(fmtBool(rec.participation && rec.participation.starter));
    cells.push(fmtBool(rec.participation && rec.participation.substitutedOn));
    cells.push(fmt1(rec.participation && rec.participation.substitutedOnSeconds != null
      ? rec.participation.substitutedOnSeconds / 60 : null));
    cells.push(fmtBool(rec.participation && rec.participation.substitutedOff));
    cells.push(fmt1(rec.participation && rec.participation.substitutedOffSeconds != null
      ? rec.participation.substitutedOffSeconds / 60 : null));
    cells.push(fmtBool(rec.participation && rec.participation.sentOff));
    // minutes (18–20)
    cells.push(fmt1(rec.minutes ? rec.minutes.value : null));
    cells.push(str(rec.minutes ? rec.minutes.quality : ''));
    cells.push(rec.minutes && rec.minutes.reasonCodes ? rec.minutes.reasonCodes.join(';') : '');
    // counts (21–42) — pass_success_pct spliced at its exact position
    var passValue = rec.metrics && rec.metrics.passSuccess ? rec.metrics.passSuccess.value : null;
    countCells(rec.metrics, passValue).forEach(function (c) { cells.push(c); });
    // located (43–45)
    spatialLocatedCells(rec.spatial).forEach(function (c) { cells.push(c); });
    // periods (46–49)
    periodCells(rec.periods).forEach(function (c) { cells.push(c); });
    // score states (50–53)
    stateCells(rec.gameState, rec.gameStateSuppressedReason).forEach(function (c) { cells.push(c); });
    // zones (54–63)
    zoneCells(rec.spatial).forEach(function (c) { cells.push(c); });
    // Stage 8 tail (64–67) — measured counts via window.PassEndEngine
    (peCells || ['', '', '', '']).forEach(function (c) { cells.push(c); });
    // D3 tail (68–70) — duel outcome metrics from the PS record (null
    // discipline: duel_success_pct EMPTY when successPct is null).
    cells.push(fmtInt(rec.metrics ? rec.metrics.duelsWon : null));
    cells.push(fmtInt(rec.metrics ? rec.metrics.duelsLost : null));
    cells.push(fmt1(rec.metrics && rec.metrics.duelSuccess ? rec.metrics.duelSuccess.value : null));
    // W2-a tail (71) — big chances from the PS record (null discipline:
    // engine absent → EMPTY cell; unknown Size never inferred).
    cells.push(fmtInt(rec.metrics ? rec.metrics.bigChances : null));
    // W2-c tail (72) — own goals from the PS record (same discipline).
    cells.push(fmtInt(rec.metrics ? rec.metrics.ownGoals : null));
    // W2-b tail (73) — counter-presses from the PS record (same discipline).
    cells.push(fmtInt(rec.metrics ? rec.metrics.counterPresses : null));
    // W2-d tail (74) — tracked minutes from the PS record (PSD computeMinutes,
    // 1-dp; UNAVAILABLE → empty, never fabricated — spec
    // PitchLog-MINUTES-EXPORT-v1.0 §2.1).
    cells.push(fmt1(rec.minutes && rec.minutes.value !== null ? rec.minutes.value : null));
    // P3 situation tail (75–79) — season-pooled situation counts via the
    // shot map's own counter (see buildSeasonPlayerCsv).
    (smCells || ['', '', '', '', '']).forEach(function (c) { cells.push(c); });
    // DM-1b event-link tail (80–81) — season-pooled linked counts via the
    // event-link counter's by-player projection (§8.6; see
    // buildSeasonPlayerCsv).
    (elCells || ['', '']).forEach(function (c) { cells.push(c); });
    (lbCells || ['']).forEach(function (c) { cells.push(c); }); // DM-2b tail
    return cells;
  }

  // One SEASON_SUMMARY row per player (cells in the exact §8.2 order + the
  // Stage 8 tail — the season POOLED counts from the player's full slice).
  function summaryRowCells(p, ps, peCells, smCells, elCells, lbCells) {
    var cells = [];
    // match context: sentinel + empty per-match context columns
    cells.push('SEASON_SUMMARY');
    cells.push(''); cells.push(''); cells.push(''); cells.push(''); cells.push(''); cells.push('');
    // player identity (season canonical name/number)
    cells.push(str(p.playerId));
    cells.push(str(p.name));
    cells.push(str(p.number));
    // participation: sentinel status + empty per-match cells
    cells.push('SEASON_SUMMARY');
    cells.push(''); cells.push(''); cells.push(''); cells.push(''); cells.push(''); cells.push('');
    // minutes: season rollup (reliable + estimated seconds), quality, reasons
    var totalSeconds = (p.minutes ? (p.minutes.reliableSeconds || 0) + (p.minutes.estimatedSeconds || 0) : 0);
    var hasMinutes = p.minutes && (totalSeconds > 0);
    cells.push(hasMinutes ? fmt1(totalSeconds / 60) : '');
    cells.push(str(p.minutes ? p.minutes.quality : ''));
    cells.push(p.minutes && p.minutes.reasonCodes ? p.minutes.reasonCodes.join(';') : '');
    // counts (season totals) — pooled pass success pct
    var passValue = p.percentages && p.percentages.passSuccess ? p.percentages.passSuccess.value : null;
    countCells(p.totals, passValue).forEach(function (c) { cells.push(c); });
    // located (season spatial rollup, 43–45)
    spatialLocatedCells(p.spatial).forEach(function (c) { cells.push(c); });
    // periods (season partitions, 46–49)
    periodCells(p.periods).forEach(function (c) { cells.push(c); });
    // score states — null (all matches suppressed) → derive the reason from
    // the player's match records (the engine's only suppression cause).
    var suppressedReason = '';
    if (p.gameState === null) {
      var idxs = p.matchRecordIndexes || [];
      for (var i = 0; i < idxs.length; i++) {
        var recs = (ps._recordsByMatch && ps._recordsByMatch[idxs[i]]) || [];
        for (var j = 0; j < recs.length; j++) {
          if (recs[j].playerId === p.playerId && recs[j].gameStateSuppressedReason) {
            suppressedReason = recs[j].gameStateSuppressedReason;
            break;
          }
        }
        if (suppressedReason) break;
      }
    }
    stateCells(p.gameState, suppressedReason).forEach(function (c) { cells.push(c); });
    // zones (season spatial rollup, 54–63)
    zoneCells(p.spatial).forEach(function (c) { cells.push(c); });
    // Stage 8 tail (64–67) — SEASON POOLED measured counts for the player
    (peCells || ['', '', '', '']).forEach(function (c) { cells.push(c); });
    // D3 tail (68–70) — SEASON POOLED duel outcome metrics
    cells.push(fmtInt(p.totals ? p.totals.duelsWon : null));
    cells.push(fmtInt(p.totals ? p.totals.duelsLost : null));
    cells.push(fmt1(p.percentages && p.percentages.duelSuccess ? p.percentages.duelSuccess.value : null));
    // W2-a tail (71) — SEASON POOLED big chances (COUNT_KEYS sum over the
    // player's records; null discipline as everywhere else).
    cells.push(fmtInt(p.totals ? p.totals.bigChances : null));
    // W2-c tail (72) — SEASON POOLED own goals (same discipline).
    cells.push(fmtInt(p.totals ? p.totals.ownGoals : null));
    // W2-b tail (73) — SEASON POOLED counter-presses (same discipline).
    cells.push(fmtInt(p.totals ? p.totals.counterPresses : null));
    // W2-d tail (74) — SEASON POOLED tracked minutes (reliable + estimated;
    // UNAVAILABLE matches contribute nothing — spec
    // PitchLog-MINUTES-EXPORT-v1.0 §2.2).
    cells.push(fmt1(p.minutes ? (p.minutes.reliableSeconds + p.minutes.estimatedSeconds) / 60 : null));
    // P3 situation tail (75–79) — SEASON POOLED situation counts (the same
    // per-player slice the map reads from; untagged never folded into open
    // play).
    (smCells || ['', '', '', '', '']).forEach(function (c) { cells.push(c); });
    // DM-1b event-link tail (80–81) — SEASON POOLED linked counts (the
    // per-session by-player accumulation; additive counts only).
    (elCells || ['', '']).forEach(function (c) { cells.push(c); });
    (lbCells || ['']).forEach(function (c) { cells.push(c); }); // DM-2b tail
    return cells;
  }

  // buildSeasonPlayerCsv(PS, options) → CSV string (LF, no BOM, no trailing
  // newline). Deterministic and side-effect-free: PS is consumed read-only.
  //
  // Stage 8 (§10): options.eventsByPlayer = { playerId: [raw events] } — the
  // CALLER's per-player slice, grouped by the same identity the PS core
  // uses. The four tail cells come from window.PassEndEngine (loaded after
  // player-season.js/recent-form.js and before renderer.js in the browser;
  // requireable in Node for the tests). Without the engine or the slice the
  // cells are EMPTY — never fabricated.
  function buildSeasonPlayerCsv(PS, options) {
    if (!PS || !Array.isArray(PS.playerMatchRecords) || !PS.players || !Array.isArray(PS.playerOrder)) {
      return '';
    }
    var matches = Array.isArray(PS.matches) ? PS.matches : [];
    var opts = options || {};
    var eventsByPlayer = opts.eventsByPlayer || null;
    // DM-1b (§8.6): the per-session raw event arrays — the linked cells'
    // liveness universe (event ids restart every session; the season-wide
    // eventsByPlayer slices would falsely resolve cross-session ids).
    var eventsBySession = Array.isArray(opts.eventsBySession) ? opts.eventsBySession : null;
    // DM-2b (§10.3): the per-session recorded opponent lines, PARALLEL to
    // eventsBySession (the line-break cells' measurement reference — the
    // lines map is session data, like the event ids).
    var linesBySession = Array.isArray(opts.linesBySession) ? opts.linesBySession : null;
    var PE = (typeof window !== 'undefined' && window.PassEndEngine && typeof window.PassEndEngine.computePassEndMetrics === 'function')
      ? window.PassEndEngine
      : (function () { try { return require('./pass-endlocation.js'); } catch (e) { return null; } })();

    // P3 situation tail: window.ShotMapEngine.computeSituationCounts — the
    // same situation read the shot map draws from (never a second
    // implementation). Season-pooled cells (Stage 8 precedent).
    var SM = (typeof window !== 'undefined' && window.ShotMapEngine && typeof window.ShotMapEngine.computeSituationCounts === 'function')
      ? window.ShotMapEngine
      : (function () { try { return require('./shot-map.js'); } catch (e) { return null; } })();

    // DM-1b event-link tail: window.EventLink.computePressLinksByPlayer —
    // the counter's by-player projection (the same liveness law; never a
    // second implementation). Called ONCE PER SESSION and accumulated per
    // player across sessions (season-pooled sums).
    var EL = (typeof window !== 'undefined' && window.EventLink && typeof window.EventLink.computePressLinksByPlayer === 'function')
      ? window.EventLink
      : (function () { try { return require('./event-link.js'); } catch (e) { return null; } })();

    var linkAccum = {};
    if (EL && eventsBySession) {
      eventsBySession.forEach(function (sessionEvents) {
        if (!Array.isArray(sessionEvents)) return;
        var byPlayer = EL.computePressLinksByPlayer(sessionEvents);
        Object.keys(byPlayer).forEach(function (pid) {
          if (!linkAccum[pid]) linkAccum[pid] = { pressesLinked: 0, pressWinsLinked: 0 };
          linkAccum[pid].pressesLinked += byPlayer[pid].pressesLinked;
          linkAccum[pid].pressWinsLinked += byPlayer[pid].pressWinsLinked;
        });
      });
    }

    // DM-1b two-cell closure for one player: measured integers whenever the
    // engine + the eventsBySession option are present (a player with no
    // accumulated row is a measured 0 — they have no live links); EMPTY
    // cells only when the engine or the option is genuinely unavailable
    // (null discipline — never 0-filled).
    function elCellsFor(pid) {
      if (!EL || !eventsBySession) return ['', ''];
      var a = linkAccum[pid] || { pressesLinked: 0, pressWinsLinked: 0 };
      return [fmtInt(a.pressesLinked), fmtInt(a.pressWinsLinked)];
    }

    // DM-2b line-break tail: window.LineBreakEngine.lineBreaksByPlayer — the
    // counter's by-player projection (the same classifier + liveness laws;
    // never a second implementation). Called ONCE PER SESSION with that
    // session's recorded opponentLines and accumulated per player. The §9.1
    // row law is preserved through the accumulation: a player never measured
    // in any session has no accumulated row → an EMPTY cell (absent universe,
    // never zero-filled); a measured player with no breaking pass holds a
    // measured 0.
    var LB = (typeof window !== 'undefined' && window.LineBreakEngine && typeof window.LineBreakEngine.lineBreaksByPlayer === 'function')
      ? window.LineBreakEngine
      : (function () { try { return require('./line-break.js'); } catch (e) { return null; } })();
    // The cells need the engine AND both per-session options aligned by index
    // (a length mismatch disables them — alignment is never guessed).
    var lbReady = !!(LB && eventsBySession && linesBySession &&
      linesBySession.length === eventsBySession.length);
    var lbAccum = {};
    if (lbReady) {
      eventsBySession.forEach(function (sessionEvents, i) {
        if (!Array.isArray(sessionEvents)) return;
        var byPlayer = LB.lineBreaksByPlayer(sessionEvents, linesBySession[i]);
        if (!byPlayer) return;
        Object.keys(byPlayer).forEach(function (pid) {
          if (!Object.prototype.hasOwnProperty.call(lbAccum, pid)) lbAccum[pid] = 0;
          lbAccum[pid] += byPlayer[pid];
        });
      });
    }
    function lbCellFor(pid) {
      if (!lbReady) return [''];
      if (!Object.prototype.hasOwnProperty.call(lbAccum, pid)) return [''];
      return [fmtInt(lbAccum[pid])];
    }

    // P3 five-cell closure for one player (empty only when the engine or the
    // slice option is genuinely unavailable — never 0-filled).
    function smCellsFor(pid) {
      if (!SM || !eventsByPlayer) return ['', '', '', '', ''];
      var c = SM.computeSituationCounts(eventsByPlayer[pid] || []);
      return [
        fmtInt(c.setPieceShots),
        fmtInt(c.setPieceGoals),
        fmtInt(c.penaltyShots),
        fmtInt(c.penaltyGoals),
        fmtInt(c.untaggedShots + c.untaggedGoals)
      ];
    }

    // Stage 8 four-cell closure for one player (engine-derived counts; empty
    // cells only when the engine or the slice is genuinely unavailable).
    function peCellsFor(pid) {
      if (!PE || !eventsByPlayer) return ['', '', '', ''];
      var R = PE.computePassEndMetrics(eventsByPlayer[pid] || []);
      return [
        fmtInt(R.completeness.bothLocated),
        fmtInt(R.metrics.progressivePasses.num),
        fmtInt(R.metrics.switchesOfPlay.num),
        fmtInt(R.metrics.finalThirdEntries.num)
      ];
    }

    // records grouped by matchIndex (lookup for match rows)
    var byMatch = {};
    PS.playerMatchRecords.forEach(function (rec) {
      if (!byMatch[rec.matchIndex]) byMatch[rec.matchIndex] = [];
      byMatch[rec.matchIndex].push(rec);
    });

    var rows = [];
    PS.playerOrder.forEach(function (pid) {
      var p = PS.players[pid];
      if (!p) return;
      var peCells = peCellsFor(pid);
      var smCells = smCellsFor(pid);
      var elCells = elCellsFor(pid);
      var lbCells = lbCellFor(pid);
      (p.matchRecordIndexes || []).forEach(function (mi) {
        var recs = byMatch[mi] || [];
        for (var i = 0; i < recs.length; i++) {
          if (recs[i].playerId === pid) {
            rows.push(matchRowCells(recs[i], matches[mi], peCells, smCells, elCells, lbCells).map(csvEscape).join(','));
            return;
          }
        }
      });
      rows.push(summaryRowCells(p, { _recordsByMatch: byMatch }, peCells, smCells, elCells, lbCells).map(csvEscape).join(','));
    });

    return [COLUMNS.join(',')].concat(rows).join('\n');
  }

  return {
    SPEC: SPEC,
    COLUMNS: COLUMNS,
    csvEscape: csvEscape,
    buildSeasonPlayerCsv: buildSeasonPlayerCsv
  };
});
