// PitchLog — Season Coach Report engine (P3 item 4d; PR #25 CLI, PR #28 UMD)
//
// Reads ONE season CSV export (PSD-V2 + Stage8/D3/W2/P3 tails — the season
// CSV produced by the Season view export, src/season-csv.js) and renders a
// self-contained, print-ready HTML report for the coaching staff. The header
// check is prefix-tolerant: older, shorter exports still parse (tail columns
// arrived in eras) and their missing columns read as unavailable, never 0.
//
// TWO SURFACES, ONE IMPLEMENTATION (the single-implementation law):
//   - in-app: Season view → "Coach report" button (renderer.js) passes the
//     exported CSV STRING straight into parseSeasonCsv → aggregate →
//     renderReport, then saves + opens the file via file:exportReportHtml;
//   - CLI: scripts/season-report.js is a thin shim around main() (arg
//     parsing + default team only — zero report logic there).
//
// DESIGN LAWS (same house rules as the engines):
//   - The CSV is the ONLY input. No re-derivation from raw events, no second
//     implementation of any metric: every number in the report is either a
//     cell from the file, a SUM of additive count cells, or a tally of the
//     exported result strings.
//   - Percentages are NEVER averaged (spec §8.2: pooled rollups, never
//     averages). Per-player pass/duel success is shown exactly as exported;
//     team-level rates that would need unexported numerators are omitted.
//   - Null discipline (spec §7): an empty cell prints as '—', never 0.
//     A rate/share is computed only from fully exported additive counts
//     (e.g. third-of-pitch shares) and is labelled as a share of located
//     events.
//   - Zero dependencies: the repo's own src/season-csv.js column contract
//     (resolved via window.SeasonCsvEngine in the browser, require() in Node
//     — the player-season resolver pattern), so the report can never drift
//     from the exporter.
//   - Deterministic output: no timestamps, stable sort orders, byte-identical
//     reruns on the same input (pinned by the battery suite).
//
// UMD: window.SeasonReport in the renderer (loaded AFTER season-csv.js,
// BEFORE renderer.js), module.exports in Node (battery + CLI shim).
// =============================================================================

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SeasonReport = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Column contract: the exporter's own list (never a second copy of it).
  // Browser: window.SeasonCsvEngine (index.html loads it before this file).
  // Node: require. Unavailable → parseSeasonCsv fails loudly, never guesses.
  var SeasonCsv = (typeof window !== 'undefined' && window.SeasonCsvEngine && window.SeasonCsvEngine.COLUMNS)
    ? window.SeasonCsvEngine
    : (function () { try { return require('./season-csv.js'); } catch (e) { return null; } })();

  // ---------------------------------------------------------------------------
  // CSV parsing — inverse of SeasonCsv.csvEscape: quote iff the cell contains
  // a comma, double quote, or newline; internal double quotes doubled.
  // ---------------------------------------------------------------------------

  function parseCsvRow(line) {
    const cells = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; }
          else { inQuotes = false; }
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        cells.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur);
    return cells;
  }

  function parseSeasonCsv(text) {
    if (!SeasonCsv || !Array.isArray(SeasonCsv.COLUMNS)) {
      throw new Error('season-report: column contract unavailable — window.SeasonCsvEngine is not loaded');
    }
    if (typeof text !== 'string' || text.length === 0) {
      throw new Error('season-report: input is empty');
    }
    // The file-write layer prepends a UTF-8 BOM; the engine string never has one.
    let body = text;
    if (body.charCodeAt(0) === 0xFEFF) body = body.slice(1);
    const lines = body.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const header = parseCsvRow(lines[0]);
    const contract = SeasonCsv.COLUMNS;
    if (header.length > contract.length) {
      throw new Error('season-report: header has ' + header.length +
        ' columns, expected ' + contract.length + ' — is this a season CSV export?');
    }
    // P3 situation tails: prefix-tolerant — an older, shorter export still
    // parses (the tail columns arrived in eras); every shared column name
    // must still match exactly, and missing tail columns read as unavailable
    // (null → '—'), never 0.
    for (let i = 0; i < header.length; i++) {
      if (header[i] !== contract[i]) {
        throw new Error('season-report: header mismatch at column ' + (i + 1) +
          ' — got "' + header[i] + '", expected "' + contract[i] + '"');
      }
    }
    const idx = {};
    contract.forEach((name, i) => { idx[name] = i; });

    const matchRows = [];
    const summaryRows = [];
    for (let li = 1; li < lines.length; li++) {
      if (lines[li] === '') continue; // the exporter writes no trailing newline; tolerate one anyway
      const cells = parseCsvRow(lines[li]);
      if (cells.length !== header.length) {
        throw new Error('season-report: line ' + (li + 1) + ' has ' + cells.length +
          ' cells, expected ' + header.length + ' — file truncated or corrupted');
      }
      if (cells[idx.match_key] === 'SEASON_SUMMARY') summaryRows.push(cells);
      else matchRows.push(cells);
    }
    if (summaryRows.length === 0) {
      throw new Error('season-report: no SEASON_SUMMARY rows found — is this a season CSV export?');
    }
    return { idx, matchRows, summaryRows, columns: header.length };
  }

  // ---------------------------------------------------------------------------
  // Cell decoding — empty stays null (never 0), counts are integers,
  // percentages are floats exactly as exported.
  // ---------------------------------------------------------------------------

  function num(cells, i) {
    const s = cells[i];
    if (s === '' || s === undefined || s === null) return null;
    const v = Number(s);
    return isFinite(v) ? v : null;
  }

  function txt(cells, i) {
    const s = cells[i];
    return s === undefined || s === null ? '' : s;
  }

  // "W 2-1" / "D 1-1" / "L 0-2" — the exporter's result cell (empty when unknown).
  const RESULT_RE = /^([WDL]) (\d+)-(\d+)$/;

  // ---------------------------------------------------------------------------
  // Aggregation — sums of additive count columns; tallies of result strings;
  // stable, deterministic orderings everywhere.
  // ---------------------------------------------------------------------------

  const TEAM_SUM_COLUMNS = [
    'goals', 'shots', 'shots_on_target', 'chances', 'key_passes', 'crosses',
    'passes', 'presses', 'press_wins', 'interceptions', 'recoveries',
    'turnovers', 'duels', 'duels_won', 'duels_lost', 'fouls', 'yellow_cards',
    'red_cards', 'transitions_positive', 'transitions_negative',
    'positive_events', 'negative_events', 'events_total',
    'big_chances', 'own_goals', 'counter_presses',
    'passes_with_end_location', 'progressive_passes', 'switches_of_play',
    'final_third_entries', 'located_events', 'unlocated_events',
    'events_1h', 'events_2h', 'events_et1', 'events_et2',
    'state_winning', 'state_drawing', 'state_losing',
    // P3 situation tails (additive counts, summed over SEASON_SUMMARY rows)
    'shots_set_piece', 'goals_set_piece', 'shots_penalty', 'goals_penalty', 'situation_untagged',
    // DM-1b event-link tails (§8.6/§8.7 — additive linked counts only)
    'presses_linked', 'press_wins_linked',
    // DM-2b line-break tail (§10.4 — additive count only)
    'line_breaking_passes'
  ];

  const ZONE_COLUMNS = [
    'zone_dl', 'zone_dc', 'zone_dr', 'zone_ml', 'zone_mc', 'zone_mr',
    'zone_al', 'zone_ac', 'zone_ar'
  ];

  function aggregate(parsed) {
    const { idx, matchRows, summaryRows } = parsed;

    // ---- matches: dedupe by match_key (every player repeats the context) ----
    const byKey = {};
    matchRows.forEach((cells) => {
      const key = txt(cells, idx.match_key);
      if (!byKey[key]) byKey[key] = { key, players: 0 };
      byKey[key].players++;
    });
    Object.keys(byKey).forEach((key) => {
      // context cells are identical across a match's rows; take them from any
      const cells = matchRows.find((c) => txt(c, idx.match_key) === key);
      const m = byKey[key];
      m.date = txt(cells, idx.date);
      m.opponent = txt(cells, idx.opponent);
      m.competition = txt(cells, idx.competition);
      m.homeAway = txt(cells, idx.home_away);
      const r = txt(cells, idx.result).match(RESULT_RE);
      m.outcome = r ? r[1] : null;
      m.gf = r ? Number(r[2]) : null;
      m.ga = r ? Number(r[3]) : null;
    });
    const matches = Object.keys(byKey).map((k) => byKey[k])
      .sort((a, b) => (a.date + a.key) < (b.date + b.key) ? -1 : (a.date + a.key) > (b.date + b.key) ? 1 : 0);

    const known = matches.filter((m) => m.outcome !== null);
    const tally = {
      played: known.length,
      unknownResults: matches.length - known.length,
      w: known.filter((m) => m.outcome === 'W').length,
      d: known.filter((m) => m.outcome === 'D').length,
      l: known.filter((m) => m.outcome === 'L').length,
      gf: known.reduce((s, m) => s + m.gf, 0),
      ga: known.reduce((s, m) => s + m.ga, 0),
      cleanSheets: known.filter((m) => m.ga === 0).length,
    };
    tally.form = known.map((m) => m.outcome).join(' ');

    // ---- players: one record per SEASON_SUMMARY row ----
    const players = summaryRows.map((cells) => {
      const p = {
        id: txt(cells, idx.player_id),
        name: txt(cells, idx.player_name) || txt(cells, idx.player_id),
        number: txt(cells, idx.player_number),
        minutes: num(cells, idx.minutes),
        minutesQuality: txt(cells, idx.minutes_quality),
      };
      ['goals', 'shots', 'shots_on_target', 'chances', 'key_passes', 'passes',
        'pass_success_pct', 'presses', 'press_wins', 'interceptions',
        'recoveries', 'turnovers', 'fouls', 'yellow_cards', 'red_cards',
        'duels_won', 'duels_lost', 'duel_success_pct', 'big_chances',
        'own_goals', 'counter_presses', 'progressive_passes',
        'switches_of_play', 'final_third_entries',
        // P3 situation tails
        'shots_set_piece', 'goals_set_piece', 'shots_penalty', 'goals_penalty', 'situation_untagged',
        // DM-1b event-link tails
        'presses_linked', 'press_wins_linked',
        // DM-2b line-break tail (parsed per player; no squad column renders it)
        'line_breaking_passes']
        .forEach((c) => { p[c] = num(cells, idx[c]); });
      p.zones = {};
      ZONE_COLUMNS.forEach((c) => { p.zones[c] = num(cells, idx[c]) || 0; });
      p.zoneUnlocated = num(cells, idx.zone_unlocated) || 0;
      // participation (P4 — substitution tracking's last surface, plus an MP
      // correctness fix). The export contract leaves the participation cells
      // EMPTY on SEASON_SUMMARY rows (spec §8.2), so St/On/Off are tallied
      // here from the player's MATCH rows, where the engine's flags are
      // written as 'TRUE'/'FALSE'/'' (fmtBool). MP counts APPEARANCES ONLY
      // (started or subbed on): before this, MP counted every match row for
      // the player — including UNUSED_SUB rows for matches where they were
      // squad-listed but never entered — overstating matches played.
      const rows = matchRows.filter((c) => txt(c, idx.player_id) === p.id);
      p.starts = rows.filter((c) => txt(c, idx.started) === 'TRUE').length;
      p.subOns = rows.filter((c) => txt(c, idx.subbed_on) === 'TRUE').length;
      p.subOffs = rows.filter((c) => txt(c, idx.subbed_off) === 'TRUE').length;
      p.matchesPlayed = p.starts + p.subOns;
      return p;
    }).sort((a, b) => {
      const am = a.minutes === null ? -1 : a.minutes;
      const bm = b.minutes === null ? -1 : b.minutes;
      if (am !== bm) return bm - am;           // minutes desc (untracked last)
      const ag = a.goals === null ? 0 : a.goals;
      const bg = b.goals === null ? 0 : b.goals;
      if (ag !== bg) return bg - ag;           // goals desc
      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0); // stable id order
    });

    // ---- team sums: additive count columns only ----
    const team = { zones: {} };
    TEAM_SUM_COLUMNS.forEach((c) => {
      team[c] = summaryRows.reduce((s, cells) => {
        const v = num(cells, idx[c]);
        return s + (v === null ? 0 : v);
      }, 0);
    });
    ZONE_COLUMNS.forEach((c) => {
      team.zones[c] = summaryRows.reduce((s, cells) => s + (num(cells, idx[c]) || 0), 0);
    });
    team.zoneUnlocated = summaryRows.reduce((s, cells) => s + (num(cells, idx.zone_unlocated) || 0), 0);

    const seasonLabel = (function () {
      const dates = matches.map((m) => m.date).filter(Boolean).sort();
      if (dates.length === 0) return null;
      const y = Number(String(dates[0]).slice(0, 4));
      return isFinite(y) ? y + '/' + String((y + 1) % 100).padStart(2, '0') : null;
    })();

    // P3 situation tails: does THIS file carry the situation columns, and
    // how many columns does it have (the masthead reports the file's own
    // count, never a hardcoded era number).
    const hasSituation = typeof idx.shots_set_piece === 'number' &&
      idx.shots_set_piece < parsed.columns;
    // DM-1b (§8.7): does THIS file carry the linked columns? Same
    // prefix-tolerance pattern as hasSituation.
    const hasLinks = typeof idx.presses_linked === 'number' &&
      typeof idx.press_wins_linked === 'number' &&
      idx.press_wins_linked < parsed.columns;
    // DM-2b (§10.4): does THIS file carry the line-break column? Same
    // prefix-tolerance pattern as hasSituation / hasLinks.
    const hasLineBreaks = typeof idx.line_breaking_passes === 'number' &&
      idx.line_breaking_passes < parsed.columns;
    return { matches, tally, players, team, seasonLabel, columns: parsed.columns, hasSituation, hasLinks, hasLineBreaks };
  }

  // ---------------------------------------------------------------------------
  // Rendering — self-contained HTML, inline CSS only, no scripts, no external
  // references. '—' for every unavailable value (never 0).
  // ---------------------------------------------------------------------------

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function cell(v, suffix) {
    return v === null || v === undefined ? '—' : esc(String(v)) + (suffix || '');
  }

  function intCell(v) {
    return v === null || v === undefined ? '—' : esc(String(Math.round(v)));
  }

  function renderReport(data, meta) {
    const { matches, tally, players, team, seasonLabel, columns, hasSituation, hasLinks, hasLineBreaks } = data;
    const teamName = meta.team || 'MatchTag';
    const season = meta.season || seasonLabel || '—';

    // thirds: shares of LOCATED events (labelled as such)
    const locatedTotal = team.located_events || 0;
    const thirdDef = team.zones.zone_dl + team.zones.zone_dc + team.zones.zone_dr;
    const thirdMid = team.zones.zone_ml + team.zones.zone_mc + team.zones.zone_mr;
    const thirdAtt = team.zones.zone_al + team.zones.zone_ac + team.zones.zone_ar;
    const share = (v) => (locatedTotal > 0 ? Math.round((v / locatedTotal) * 100) : null);

    const halvesTotal = team.events_1h + team.events_2h;
    const stateTotal = team.state_winning + team.state_drawing + team.state_losing;

    const squadRows = players.map((p, i) => {
      const duelCell = (p.duels_won === null && p.duels_lost === null) ? '—'
        : intCell(p.duels_won) + '–' + intCell(p.duels_lost) +
          (p.duel_success_pct === null ? '' : ' (' + esc(String(p.duel_success_pct)) + '%)');
      return '<tr>' +
        '<td class="dim">' + intCell(i + 1) + '</td>' +
        '<td class="name">' + (p.number ? esc(p.number) + ' ' : '') + esc(p.name) + '</td>' +
        '<td>' + intCell(p.matchesPlayed) + '</td>' +
        '<td>' + intCell(p.starts) + '</td>' +
        '<td>' + intCell(p.subOns) + '</td>' +
        '<td>' + intCell(p.subOffs) + '</td>' +
        '<td>' + cell(p.minutes === null ? null : Math.round(p.minutes)) + '</td>' +
        '<td class="strong">' + intCell(p.goals) + '</td>' +
        '<td>' + intCell(p.shots) + '</td>' +
        '<td>' + intCell(p.shots_on_target) + '</td>' +
        '<td>' + intCell(p.key_passes) + '</td>' +
        '<td>' + cell(p.pass_success_pct, '%') + '</td>' +
        '<td>' + duelCell + '</td>' +
        '<td>' + intCell(p.yellow_cards) + '/' + intCell(p.red_cards) + '</td>' +
        '<td>' + intCell(p.big_chances) + '</td>' +
        '</tr>';
    }).join('');

    const workRows = players.map((p) =>
      '<tr>' +
      '<td class="name">' + (p.number ? esc(p.number) + ' ' : '') + esc(p.name) + '</td>' +
      '<td>' + intCell(p.press_wins) + '/' + intCell(p.presses) + '</td>' +
      '<td>' + intCell(p.interceptions) + '</td>' +
      '<td>' + intCell(p.recoveries) + '</td>' +
      '<td>' + intCell(p.turnovers) + '</td>' +
      '<td>' + intCell(p.progressive_passes) + '</td>' +
      '<td>' + intCell(p.switches_of_play) + '</td>' +
      '<td>' + intCell(p.final_third_entries) + '</td>' +
      '</tr>').join('');

    const matchRows = matches.map((m) => {
      const score = m.outcome === null ? '—' : esc(String(m.gf)) + '–' + esc(String(m.ga));
      const oc = m.outcome === null ? '' :
        ' <span class="chip chip-' + m.outcome.toLowerCase() + '">' + m.outcome + '</span>';
      return '<tr>' +
        '<td class="dim">' + esc(m.date || '—') + '</td>' +
        '<td class="name">' + esc(m.opponent || '—') + '</td>' +
        '<td>' + esc(m.competition || '—') + '</td>' +
        '<td>' + esc(m.homeAway || '—') + '</td>' +
        '<td class="strong">' + score + oc + '</td>' +
        '</tr>';
    }).join('');

    const bar = (label, v, cls) => {
      const s = share(v);
      return '<div class="bar-row"><span class="bar-label">' + esc(label) + '</span>' +
        '<span class="bar-track"><span class="bar ' + (cls || '') + '" style="width:' +
        (s === null ? 0 : Math.max(s, 1)) + '%"></span></span>' +
        '<span class="bar-val">' + intCell(v) + (s === null ? '' : ' · ' + s + '%') + '</span></div>';
    };

    const topScorer = players.filter((p) => (p.goals || 0) > 0)
      .sort((a, b) => (b.goals - a.goals) || ((b.minutes || 0) - (a.minutes || 0)))[0] || null;
    const topMinutes = players.find((p) => p.minutes !== null && p.minutes > 0) || null;
    const topCreator = players.filter((p) => (p.key_passes || 0) > 0)
      .sort((a, b) => (b.key_passes - a.key_passes))[0] || null;
    const discipline = players.filter((p) => ((p.yellow_cards || 0) + (p.red_cards || 0)) > 0)
      .sort((a, b) => ((b.yellow_cards || 0) + (b.red_cards || 0)) - ((a.yellow_cards || 0) + (a.red_cards || 0)))[0] || null;

    const card = (label, value) =>
      '<div class="stat"><div class="stat-label">' + esc(label) + '</div>' +
      '<div class="stat-value">' + value + '</div></div>';

    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' +
      '<meta charset="utf-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      '<title>' + esc(teamName) + ' — Season Report ' + esc(season) + '</title>\n' +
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
      // P4 print-fit: the squad table grew to 15 columns (MP St On Off Min …)
      // — at the default metrics that overflows the 186mm A4 sheet and the
      // print clips the LAST column's header. The compact profile tightens
      // typography and lets long headers wrap ("Key passes", "Big chances");
      // cells stay nowrap so numeric columns never break mid-value.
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
      '.notes code { font-size: 10px; background: #f4f9f6; padding: 1px 4px; border-radius: 3px; }\n' +
      '.unresulted { color: #943126; font-size: 10.5px; }\n' +
      '.section { page-break-inside: avoid; }\n' +
      '@media (max-width: 640px) { .stat { min-width: 72px; } body { padding: 8px; } }\n' +
      '@media print { body { padding: 0; } .sheet { max-width: none; } a { color: inherit; } }\n' +
      '</style>\n</head>\n<body>\n<div class="sheet">\n' +

      '<div class="masthead"><h1>' + esc(teamName) + ' — Season Report</h1>' +
      '<div class="sub">Season ' + esc(season) + ' · generated from the PitchLog season CSV export (PSD-V2, ' + intCell(columns === undefined || columns === null ? null : columns) + ' columns) · ' +
      esc(matches.length) + ' matches · ' + esc(players.length) + ' players</div></div>\n' +

      '<div class="chips">' +
      card('Matches', intCell(matches.length) + (tally.unknownResults > 0 ? ' <span class="dim">(' + tally.unknownResults + ' unscored)</span>' : '')) +
      card('Record', tally.played > 0 ? intCell(tally.w) + 'W · ' + intCell(tally.d) + 'D · ' + intCell(tally.l) + 'L' : '—') +
      card('Goals', tally.played > 0 ? intCell(tally.gf) + ' : ' + intCell(tally.ga) : '—') +
      card('Clean sheets', intCell(tally.played > 0 ? tally.cleanSheets : null)) +
      card('Player-minutes tracked', intCell(players.reduce((s, p) => s + (p.minutes === null ? 0 : p.minutes), 0)) + '′') +
      '</div>\n' +

      (tally.form ? '<div class="dim" style="font-size:11px;margin:6px 0 2px">Form (oldest → newest): <b>' + esc(tally.form) + '</b></div>' : '') +

      '<div class="section"><h2>Match results</h2><div class="tbl-wrap"><table>' +
      '<tr><th>Date</th><th>Opponent</th><th>Competition</th><th>H/A</th><th>Score</th></tr>' +
      (matchRows || '<tr><td colspan="5" class="dim">no matches in export</td></tr>') +
      '</table></div></div>\n' +

      '<div class="section"><h2>Squad — season output</h2><div class="tbl-wrap"><table class="tbl-compact">' +
      '<tr><th>#</th><th>Player</th><th>MP</th><th>St</th><th>On</th><th>Off</th><th>Min</th><th>G</th><th>Shots</th><th>SoT</th><th>Key passes</th><th>Pass %</th><th>Duels W–L</th><th>Y/R</th><th>Big chances</th></tr>' +
      squadRows + '</table></div>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">MP = appearances only (St starts + On substitute entries; unused-squad matches are not appearances). Off = times subbed off. Tallied from the export&#39;s per-match participation rows.</p></div>\n' +

      '<div class="section"><h2>Squad — work rate &amp; progression</h2><div class="tbl-wrap"><table>' +
      '<tr><th>Player</th><th>Press wins</th><th>Interceptions</th><th>Recoveries</th><th>Turnovers</th><th>Progressive passes</th><th>Switches</th><th>Final-third entries</th></tr>' +
      workRows + '</table></div></div>\n' +

      // P3 set-piece & penalty output (situation tails): sums of additive
      // counts; conversion computed from sums and labelled; untagged never
      // folded into open play; legacy exports (no situation columns) say so.
      (function () {
        const spS = team.shots_set_piece, spG = team.goals_set_piece;
        const penS = team.shots_penalty, penG = team.goals_penalty;
        const untag = team.situation_untagged;
        if (hasSituation === false) {
          return '<div class="section"><h2>Set-piece &amp; penalty output</h2>' +
            '<p class="dim" style="font-size:11px;margin:4px 0">No set-piece or penalty data: situation columns not in this export — re-export from the Season view to include them.</p></div>\n';
        }
        const conv = (spS > 0) ? Math.round((100 * spG) / spS) : null;
        const penTaken = penS + penG;
        const spPlayers = players.filter((p) =>
          ((p.shots_set_piece || 0) + (p.goals_set_piece || 0) +
           (p.shots_penalty || 0) + (p.goals_penalty || 0)) > 0);
        const spRows = spPlayers.map((p) =>
          '<tr><td class="name">' + (p.number ? esc(p.number) + ' ' : '') + esc(p.name) + '</td>' +
          '<td>' + intCell(p.shots_set_piece) + '</td>' +
          '<td>' + intCell(p.goals_set_piece) + '</td>' +
          '<td>' + intCell((p.shots_penalty === null && p.goals_penalty === null) ? null : (p.shots_penalty || 0) + (p.goals_penalty || 0)) + '</td>' +
          '<td>' + intCell(p.goals_penalty) + '</td></tr>').join('');
        return '<div class="section"><h2>Set-piece &amp; penalty output</h2>' +
          '<p class="dim" style="font-size:11px;margin:4px 0">From tagged situations: ' +
          intCell(spS) + ' set-piece shots · ' + intCell(spG) + ' goal' + (spG === 1 ? '' : 's') +
          ' (' + (conv === null ? '—' : conv + '%') + ' of set-piece shots) · ' +
          intCell(penTaken) + ' penalties taken, ' + intCell(penG) + ' scored · ' +
          intCell(untag) + ' without situation tagged — never folded into open play.</p>' +
          (spRows ? '<div class="tbl-wrap"><table><tr><th>Player</th><th>SP shots</th><th>SP goals</th><th>Pens taken</th><th>Pens scored</th></tr>' + spRows + '</table></div>' : '') +
          '</div>\n';
      })() +

      // DM-1b (PitchLog-DEFERRED-METRICS-v1.0 §8.7): the press &
      // counter-press LINKED section. Sums of the two additive linked
      // columns; the Press-success-linked ratio computed from those sums
      // and labelled with its universe; the judgment/measured pair
      // (counter_presses beside presses_linked — both surfaces, never
      // merged); the T8 tagged-loss context (the exported Turnovers sum,
      // labelled — never a denominator). The tagged-loss-denominated
      // ratios (Counter-press engagement / Regain-after-loss) are
      // DELIBERATELY OMITTED: the report's own law ("team-level rates that
      // would need unexported numerators are deliberately omitted")
      // applies — the exact own-team tagged-loss denominator is not
      // exported (player rows exclude unattributed own-team turnovers and
      // are not team-partitioned). Legacy exports without the columns
      // degrade exactly like the set-piece section.
      (function () {
        if (hasLinks === false) {
          return '<div class="section"><h2>Press &amp; counter-press — linked</h2>' +
            '<p class="dim" style="font-size:11px;margin:4px 0">No linked-press data: the linked columns are not in this export — re-export from the Season view to include them.</p></div>\n';
        }
        const pl = team.presses_linked, pwl = team.press_wins_linked;
        const succ = (pl > 0) ? Math.round((100 * pwl) / pl) : null;
        const unlinked = team.presses - pl;
        return '<div class="section"><h2>Press &amp; counter-press — linked</h2>' +
          '<p class="dim" style="font-size:11px;margin:4px 0">From stored event links (auto-filled at tagging; protocol T8 — tag every loss as Turnover): ' +
          intCell(pl) + ' linked presses · ' + intCell(pwl) + ' linked press wins · ' +
          intCell(unlinked) + ' presses not linked · ' + intCell(team.turnovers) + ' Turnovers by exported players (tagged-loss context, T8).</p>' +
          '<p class="dim" style="font-size:11px;margin:4px 0">Press success — linked: ' +
          (succ === null ? '—' : succ + '%') +
          ' (of presses linked to a tagged loss — sums of the linked columns; the tagged-universe Press win ratio stays in the work-rate table).' +
          ' Judgment — Context=Counter-press presses: ' + intCell(team.counter_presses) +
          ' · Measured — presses linked to a tagged loss: ' + intCell(pl) + ' (both surfaces, never merged).</p>' +
          '<p class="dim" style="font-size:11px;margin:4px 0">Counter-press engagement and regain-after-loss ratios are deliberately omitted: the exact own-team tagged-loss denominator is not exported (unattributed losses and team attribution are outside the per-player rows).</p>' +
          '</div>\n';
      })() +

      '<div class="section"><h2>Team event profile — where the tagged events happened</h2>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">Shares are of located tagged events (' + intCell(locatedTotal) + ' located · ' + intCell(team.unlocated_events) + ' unlocated in total).</p>' +
      bar('Defensive third', thirdDef) +
      bar('Middle third', thirdMid, 'mid') +
      bar('Attacking third', thirdAtt, 'att') +
      '<p class="dim" style="font-size:11px;margin:10px 0 2px">By half (events with a period): ' +
      intCell(halvesTotal > 0 ? team.events_1h : null) + ' first half · ' +
      intCell(halvesTotal > 0 ? team.events_2h : null) + ' second half' +
      (team.events_et1 + team.events_et2 > 0 ? ' · ' + intCell(team.events_et1 + team.events_et2) + ' extra time' : '') + '</p>' +
      '<p class="dim" style="font-size:11px;margin:4px 0">By score state' + (stateTotal > 0 ? ' (' + intCell(stateTotal) + ' events)' : '') + ': ' +
      intCell(stateTotal > 0 ? team.state_winning : null) + ' winning · ' +
      intCell(stateTotal > 0 ? team.state_drawing : null) + ' drawing · ' +
      intCell(stateTotal > 0 ? team.state_losing : null) + ' losing</p>' +
      // DM-2b (PitchLog-DEFERRED-METRICS-v1.0 §10.4 — PitchLog-OPPONENT-LINE-
      // v1.0): the team-level line-break line. The sum of the additive
      // per-player column — ATTRIBUTED breaking passes only (unattributed
      // passes are outside every player row, so the sum is labelled, never
      // presented as the team total); the §3.1 as-recorded sentence renders
      // wherever the metric surfaces; the coverage envelope lives in the
      // app's match analytics (the export carries counts only — the report's
      // own unexported-numerator law). NO squad-table column (the tbl-compact
      // print-fit ceiling). Legacy exports without the column degrade
      // exactly like the set-piece section.
      (function () {
        if (hasLineBreaks === false) {
          return '<p class="dim" style="font-size:11px;margin:4px 0">Line breaks — recorded opponent line: not in this export — record the opponent line in Match setup and re-export from the Season view to include the line_breaking_passes column.</p>\n';
        }
        return '<p class="dim" style="font-size:11px;margin:4px 0">Line breaks — recorded opponent line (measured): ' +
          intCell(team.line_breaking_passes) + ' line-breaking passes attributed to exported players — measured against the opponent\u2019s line depth as recorded for the whole period (not as it moved within the period; PitchLog-OPPONENT-LINE-v1.0). The coverage envelope (passes with both points · tagged events without both points · periods without a recorded line · started beyond the line) is stated in the app\u2019s match analytics — the export carries counts only; unattributed passes are not in this sum.</p>\n';
      })() +
      '</div>\n' +

      '<div class="section"><h2>Standouts</h2><div class="chips">' +
      card('Top scorer', topScorer ? esc(topScorer.name) + ' · ' + topScorer.goals : '—') +
      card('Most minutes', topMinutes ? esc(topMinutes.name) + ' · ' + Math.round(topMinutes.minutes) + '′' : '—') +
      card('Most key passes', topCreator ? esc(topCreator.name) + ' · ' + topCreator.key_passes : '—') +
      card('Discipline watch', discipline ? esc(discipline.name) + ' · ' +
        ((discipline.yellow_cards || 0) + 'Y ' + (discipline.red_cards || 0) + 'R') : '—') +
      '</div></div>\n' +

      '<div class="notes"><b>About this report.</b> Every number comes from the season CSV export: cells as exported, sums of additive counts, and W/D/L tallies of the exported result strings. ' +
      'Percentages are the exporter&#8217;s own pooled values and are never averaged across players; team-level rates that would need unexported numerators are deliberately omitted. ' +
      '&#8220;—&#8221; means the value was not available in the export — it is never shown as 0. ' +
      'Minutes are the tracked-minutes rollup (reliable + estimated seconds, quality-coded by the engine). ' +
      'Generated by the Season view coach report — no network, no dependencies; print to PDF from any browser (A4).</div>\n' +

      '</div>\n</body>\n</html>\n';
  }

  // ---------------------------------------------------------------------------
  // CLI entry — invoked by the thin shim (scripts/season-report.js). fs/path
  // are lazy: the renderer never calls main(), so the browser never touches
  // Node's modules.
  // ---------------------------------------------------------------------------

  function main(argv) {
    const fs = require('fs');
    const path = require('path');
    const args = (argv || []).slice(2);
    let input = null;
    let out = null;
    let team = 'MatchTag';
    let season = null;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--out') out = args[++i];
      else if (args[i] === '--team') team = args[++i];
      else if (args[i] === '--season') season = args[++i];
      else if (args[i] === '--help' || args[i] === '-h') {
        console.log('usage: node scripts/season-report.js <season.csv> [--out report.html] [--team "NAME"] [--season "YYYY/YY"]');
        return 0;
      } else if (!input) input = args[i];
    }
    if (!input) {
      console.error('season-report: no input CSV — usage: node scripts/season-report.js <season.csv> [--out report.html] [--team "NAME"] [--season "YYYY/YY"]');
      return 1;
    }
    let html;
    let data;
    try {
      const text = fs.readFileSync(input, 'utf8');
      data = aggregate(parseSeasonCsv(text));
      html = renderReport(data, { team: team, season: season });
    } catch (e) {
      console.error(String(e && e.message || e));
      return 1;
    }
    const outPath = out || path.join(path.dirname(input), 'season-report.html');
    fs.writeFileSync(outPath, html, 'utf8');
    console.log('SEASON REPORT: ' + data.matches.length + ' matches, ' + data.players.length +
      ' players (' + data.tally.w + 'W ' + data.tally.d + 'D ' + data.tally.l + 'L, ' +
      data.tally.gf + ':' + data.tally.ga + ') -> ' + outPath);
    return 0;
  }

  return { parseCsvRow, parseSeasonCsv, aggregate, renderReport, main };
});
