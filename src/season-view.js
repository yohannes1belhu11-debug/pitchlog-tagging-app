// PitchLog — SEASON VIEW (pure presentation builders for the Season view)
// File: src/season-view.js
//
// W2-f renderer decomposition, INCREMENT 3 (architect quiet stage,
// register W2-f — the queued "recent-form/season builders" domain): the
// season-view + Recent Form HTML-string builders moved VERBATIM out of
// src/renderer.js (lines 5195-6113 at extraction time). PURE: every state
// input enters as a PARAMETER — the PS engine output and the profile
// capability flag (buildSeasonDataHtml), the RF engine output, the engine
// capability flag and the stored player selection
// (buildRecentFormSectionHtml / rfSelectedPlayerIdOf). The module reads no
// renderer state, touches no DOM, never mutates its inputs, and is
// deterministic (same inputs -> byte-identical HTML; pinned by
// tests/season-view-check.js).
//
// Consumers:
//   - renderer.js: thin same-name delegates (seasonMatchLabel /
//     buildSeasonDataHtml / buildRecentFormSectionHtml /
//     buildRecentFormPlayerDetailHtml / the state-reading
//     rfSelectedPlayerIdOf wrapper). Delegates resolve window.SeasonView at
//     CALL time, so eval order only matters before the first season-view
//     render — every suite that evals renderer.js and renders the season
//     view loads this file first (one-line "W2-f.3 §19 delta" eval,
//     battery-proven set).
//   - index.html: loaded after recent-form.js (the presented engine) and
//     before renderer.js (MS-W1 chain pin amended in the same commit).
//
// escapeHtml here is a PURE reimplementation of the renderer's DOM version
// (div.textContent = str; return div.innerHTML escapes &, <, > — never
// quotes; null/undefined coerce to ''). Output equivalence against the DOM
// original is pinned in jsdom by the suite (drift alarm in both
// directions). Copied verbatim from src/analytics-view.js (increment 1).
//
// UMD: window.SeasonView in the renderer, module.exports in Node (tests).
// DOM-free; zero dependencies; the engines stay FROZEN and untouched.

/* global self */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SeasonView = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SPEC = 'PitchLog-SEASON-VIEW-v1.0';
  var VERSION = '1.0.0';


  // Pure escapeHtml — output-equivalent to the renderer's DOM
  // implementation (see header note). Never escapes quotes; null/undefined
  // yield '' (DOM textContent = null/undefined creates no text node).
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // Static pitch-markings SVG (700×450 viewBox) — moved verbatim from the
  // renderer (W2-f increment 1): the spatial density grid embeds it, and the
  // renderer's other surfaces (detail panel, pitch-map modal, autosave

  function seasonMatchLabel(m) {
    const info = m.matchInfo;
    const parts = [];
    if (info && info.opponent) parts.push(`vs ${info.opponent}`);
    if (info && info.homeAway) {
      parts.push(info.homeAway === 'home' ? 'Home' : info.homeAway === 'away' ? 'Away' : 'Neutral');
    }
    if (info && info.ourScore !== '' && info.ourScore != null && info.opponentScore !== '' && info.opponentScore != null) {
      parts.push(`${info.ourScore}–${info.opponentScore}`);
    }
    if (info && info.date) parts.push(info.date);
    return parts.length ? parts.join(' · ') : '(Match with no details set)';
  }

  // buildSeasonDataHtml(PS): minimal verification UI for the Player & Season
  // Data Engine output (task Part 28 — deliberately NOT a full player
  // intelligence dashboard). Renders only; every statistic comes from the
  // engine. Column tags: [R] RECORDED (counted directly from tagged events),
  // [D] DERIVED (computed from recorded counts), [U] UNAVAILABLE (shown with
  // reason). A legend is printed with every table.
  function seasonQualityTag(q) {
    if (q === 'RELIABLE') return '<span class="sn-qual sn-qual-reliable">reliable</span>';
    if (q === 'MIXED') return '<span class="sn-qual sn-qual-mixed">mixed</span>';
    if (q === 'ESTIMATED') return '<span class="sn-qual sn-qual-estimated">estimated</span>';
    return '<span class="sn-qual sn-qual-unavailable">unavailable</span>';
  }

  function seasonNum(v) {
    return (v === null || v === undefined) ? '—' : String(v);
  }

  function seasonPct(env) {
    if (!env || env.value === null || env.value === undefined) return '—';
    return `${env.value}%`;
  }

  function buildSeasonDataHtml(PS, profileAvailable) {
    const cov = PS.coverage;
    const T = PS.teamSeason;

    let html = '';

    // --- Coverage header (task Part 22) ---
    html += `
      <div class="sn-section-label">Season data — ${cov.uniqueMatches} match${cov.uniqueMatches === 1 ? '' : 'es'} (recorded)</div>
      <div class="sn-coverage">
        Matches in database: ${cov.sessionsLoaded} · Unique: ${cov.uniqueMatches} · Complete records: ${cov.completeMatchRecords} · Partial records: ${cov.partialMatchRecords}
        ${cov.duplicateSessionsExcluded > 0 ? ` · Duplicate sessions excluded: ${cov.duplicateSessionsExcluded}` : ''}
      </div>
      <div class="sn-legend">
        <span class="sn-legend-item"><b>[R]</b> RECORDED — counted directly from tagged events</span>
        <span class="sn-legend-item"><b>[D]</b> DERIVED — computed from recorded counts (ratios, averages, per-90, minutes)</span>
        <span class="sn-legend-item"><b>[U]/—</b> UNAVAILABLE — insufficient data (reason shown)</span>
      </div>
    `;

    // --- TEAM SEASON DATA ---
    const gk = (n) => seasonNum(n);
    html += `
      <div class="sn-section-label">Team season data</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Matches [R]</th><th>W</th><th>D</th><th>L</th><th>Goals for [R]</th><th>Goals against [R]</th><th>No result</th><th>Result flagged (X1)</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>${T.matches}</td><td>${T.wins}</td><td>${T.draws}</td><td>${T.losses}</td>
            <td>${gk(T.goalsFor)}</td><td>${gk(T.goalsAgainst)}</td>
            <td>${gk(T.noResultMatches)}</td><td>${gk(T.resultFlaggedMatches)}</td>
          </tr>
        </tbody>
      </table>
      </div>
      <div class="sn-note">Match result (W/D/L) comes from the final score (manual entry when set, otherwise the attributed goal chain); score-state buckets below use each event's recorded score BEFORE the event. ${T.resultFlaggedMatches > 0 ? 'Some results are flagged: manual score disagrees with the goal chain (X1 MISMATCH) — shown, never silently resolved.' : ''}</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Tagged event totals [R]</th><th>Us</th><th>Opponent</th></tr>
        </thead>
        <tbody>
          ${[
            ['Events', T.totals.our.events, T.totals.opponent.events],
            ['Goals', T.totals.our.goals, T.totals.opponent.goals],
            ['Shots', T.totals.our.shots, T.totals.opponent.shots],
            ['Shots on target', T.totals.our.shotsOnTarget, T.totals.opponent.shotsOnTarget],
            ['Chances', T.totals.our.chances, T.totals.opponent.chances],
            ['Passes', T.totals.our.passes, T.totals.opponent.passes],
            ['Successful passes', T.totals.our.successfulPasses, T.totals.opponent.successfulPasses],
            ['Presses', T.totals.our.presses, T.totals.opponent.presses],
            ['Press wins', T.totals.our.pressWins, T.totals.opponent.pressWins],
            ['Recoveries', T.totals.our.recoveries, T.totals.opponent.recoveries],
            ['Interceptions', T.totals.our.interceptions, T.totals.opponent.interceptions],
            ['Turnovers', T.totals.our.turnovers, T.totals.opponent.turnovers],
            ['Duels', T.totals.our.duels, T.totals.opponent.duels],
            ['Fouls', T.totals.our.fouls, T.totals.opponent.fouls]
          ].map((row) => `<tr><td>${row[0]}</td><td>${gk(row[1])}</td><td>${gk(row[2])}</td></tr>`).join('')}
          <tr class="sn-row-derived"><td>Average per match [D]</td><td>${gk(T.averagesPerMatch.our.events)} events · ${gk(T.averagesPerMatch.our.goals)} goals</td><td>${gk(T.averagesPerMatch.opponent.events)} events · ${gk(T.averagesPerMatch.opponent.goals)} goals</td></tr>
          <tr class="sn-row-derived"><td>Pass success (pooled) [D]</td><td>${seasonPct(T.percentages.our.passSuccess)}</td><td>${seasonPct(T.percentages.opponent.passSuccess)}</td></tr>
          <tr class="sn-row-derived"><td>Press win ratio (pooled) [D]</td><td>${seasonPct(T.percentages.our.pressWinRatio)}</td><td>${seasonPct(T.percentages.opponent.pressWinRatio)}</td></tr>
          <tr class="sn-row-derived"><td>Tagged possession seconds [R]</td><td>${gk(Math.round(T.possession.ourSecondsExact * 10) / 10)}s (${T.possession.ourIntervals} intervals)</td><td>${gk(Math.round(T.possession.opponentSecondsExact * 10) / 10)}s (${T.possession.opponentIntervals} intervals)</td></tr>
          <tr class="sn-row-derived"><td>Tagged Possession Share — season [D]</td><td colspan="2">${T.possession.share && T.possession.share.value !== null && T.possession.share.value !== undefined ? `${T.possession.share.value}%` : '— (insufficient tagged possession data)'}</td></tr>
        </tbody>
      </table>
      </div>
      <div class="sn-note">${escapeHtml(T.possession.basis)}.</div>
      <div class="sn-note">Located tagged events [R]: Us ${T.spatial.located.our} located / ${T.spatial.unlocated.our} unlocated · Opponent ${T.spatial.located.opponent} located / ${T.spatial.unlocated.opponent} unlocated. ${escapeHtml(T.spatial.note)}.</div>
    `;

    // --- PLAYER SEASON DATA ---
    html += `
      <div class="sn-section-label">Player season data (tagged events)</div>
      <div class="sn-table-scroll sn-player-scroll">
      <table class="sn-table">
        <thead>
          <tr>
            <th>Player</th><th>Apps [R]</th><th>Starts [R]</th><th>Sub apps [R]</th><th>Unused [R]</th>
            <th>Minutes [D]</th><th>Minutes quality</th>
            <th>Goals [R]</th><th>Shots [R]</th><th>SoT [R]</th><th>Chances [R]</th><th>Key P [R]</th>
            <th>Passes [R]</th><th>Pass% [D]</th><th>Rec [R]</th><th>Int [R]</th><th>Press [R]</th><th>Press W [R]</th>
            <th>TO [R]</th><th>Rec/90 [D]</th><th>TO/90 [D]</th><th>Press W/90 [D]</th><th>Goals/90 [D]</th>
          </tr>
        </thead>
        <tbody>
    `;

    if (PS.playerOrder.length === 0) {
      html += '<tr><td colspan="24" class="sn-empty">No player records.</td></tr>';
    }
    PS.playerOrder.forEach((pid) => {
      const p = PS.players[pid];
      const mins = p.appearances > 0 || p.minutes.quality !== 'UNAVAILABLE'
        ? `${seasonNum(p.minutes.reliableMinutes + p.minutes.estimatedMinutes > 0 ? p.minutes.reliableMinutes + p.minutes.estimatedMinutes : null)}`
        : '—';
      const per90 = (k) => {
        const m = p.per90.metrics[k];
        if (!m || m.value === null) return '—';
        return String(m.value);
      };
      const nameLabel = escapeHtml(p.name) + (p.number ? ` (${escapeHtml(p.number)})` : '');
      // Player profile (fresh-menu item 1): with the engine present, the
      // name cell becomes the profile button (the K1 law — absent engine
      // renders the plain text, no dead click).
      const nameCell = profileAvailable
        ? `<button class="sn-player-link" data-player-id="${escapeHtml(p.playerId)}" title="Open this player's season profile">${nameLabel}</button>`
        : nameLabel;
      html += `
        <tr${p.dataQuality.status !== 'VALID' ? ' class="sn-row-partial"' : ''}>
          <td title="${escapeHtml(p.playerId)}${p.nameVariants.length > 1 ? ' · name varies between matches (flagged)' : ''}">${nameCell}</td>
          <td>${p.appearances}</td><td>${p.starts}</td><td>${p.substituteAppearances}</td><td>${p.unusedSubstitutions}</td>
          <td>${mins}</td><td>${seasonQualityTag(p.minutes.quality)}</td>
          <td>${p.totals.goals}</td><td>${p.totals.shots}</td><td>${p.totals.shotsOnTarget}</td><td>${p.totals.chances}</td><td>${p.totals.keyPasses}</td>
          <td>${p.totals.passes}</td><td>${seasonPct(p.percentages.passSuccess)}</td>
          <td>${p.totals.recoveries}</td><td>${p.totals.interceptions}</td><td>${p.totals.presses}</td><td>${p.totals.pressWins}</td>
          <td>${p.totals.turnovers}</td>
          <td>${per90('recoveries')}</td><td>${per90('turnovers')}</td><td>${per90('pressWins')}</td><td>${per90('goals')}</td>
        </tr>
      `;
    });
    html += `
        </tbody>
      </table>
      </div>
      <div class="sn-note">Minutes are ${escapeHtml(p0minutesBasis(PS))}</div>
      <div class="sn-note">Per-90 values [D] use reliable minutes only; totals and denominator cover the same matches (per-90 is null when no reliable minutes exist). Unused = squad-listed, never started, never substituted on — PitchLog has no bench list, so unused counts may include players outside the matchday squad. Unused substitutes are not appearances.</div>
    `;

    // --- Data quality / gates (task Part 23) ---
    const G = PS.gates;
    const gateLines = [];
    if (G.PSD_X1_duplicates.length) {
      gateLines.push(`Duplicate / identity warnings: ${G.PSD_X1_duplicates.length} (same saved match loaded more than once is excluded from totals; look-alike matches are flagged, never merged)`);
    }
    if (G.PSD_X2_startingXI.length) {
      gateLines.push(`Starting XI missing or incomplete: ${G.PSD_X2_startingXI.length} match(es) — participation "unknown" for non-starters; unused-substitute evidence degraded`);
    }
    if (G.PSD_X3_ftMarker.length) {
      gateLines.push(`No full-time marker: ${G.PSD_X3_ftMarker.length} match(es) — minutes fall back to last-known evidence (ESTIMATED, never per-90)`);
    }
    if (G.PSD_X7_x1Mismatch.length) {
      gateLines.push(`Score-chain inconsistency (X1 MISMATCH): ${G.PSD_X7_x1Mismatch.length} match(es) — result flagged; score-state partitions suppressed for those matches`);
    }
    if (G.PSD_X8_emptyMetadata.length) {
      gateLines.push(`Missing date/opponent metadata: ${G.PSD_X8_emptyMetadata.length} match(es)`);
    }
    if (G.PSD_X6_subAttributionNoise.length) {
      gateLines.push(`Substitution attribution noise: ${G.PSD_X6_subAttributionNoise.length} match(es) (opponent-team subs referencing our players, un-timed or duplicate sub markers)`);
    }
    if (PS.identityAudit.drift.length) {
      gateLines.push(`Player name drift: ${PS.identityAudit.drift.length} player(s) — same playerId with different names across matches (kept as ONE identity; flagged for review)`);
    }
    if (PS.identityAudit.possibleDuplicates.length) {
      gateLines.push(`Possible duplicate persons: ${PS.identityAudit.possibleDuplicates.length} name(s) shared by different playerIds (never merged)`);
    }

    html += `
      <div class="sn-section-label">Data quality</div>
      <div class="sn-gates">
        ${gateLines.length ? gateLines.map((l) => `<div class="sn-gate-line">⚠ ${escapeHtml(l)}</div>`).join('') : '<div class="sn-gate-ok">No data-quality warnings for the loaded matches.</div>'}
        <div class="sn-gate-summary">Minutes quality across player-match records: reliable ${PS.coverage.minutesReliableRecords} · estimated ${PS.coverage.minutesEstimatedRecords} · unavailable ${PS.coverage.minutesUnavailableRecords}${PS.coverage.gameStateSuppressedMatches > 0 ? ` · score-state suppressed matches: ${PS.coverage.gameStateSuppressedMatches}` : ''}</div>
      </div>
      <div class="sn-footer">
        Player &amp; Season Data Engine ${escapeHtml(PS.engine.version)} · spec ${escapeHtml(PS.spec)} · Analytics Engine ${escapeHtml(PS.engine.analyticsEngineVersion || '')} · deterministic — recomputing the same matches yields identical output.
      </div>
    `;

    return html;
  }

  function p0minutesBasis(PS) {
    return (PS.protocol && PS.protocol.minutesStandards && PS.protocol.minutesStandards.basis) || 'gated estimates from recorded participation boundaries; never official minutes.';
  }

  const RF_METRIC_LABELS = {
    events: 'Events', goals: 'Goals', shots: 'Shots', shotsOnTarget: 'Shots on target',
    chances: 'Chances', keyPasses: 'Key passes', crosses: 'Crosses', corners: 'Corners',
    passes: 'Passes', successfulPasses: 'Successful passes', unsuccessfulPasses: 'Unsuccessful passes',
    passesUnknownOutcome: 'Passes with unknown outcome', presses: 'Presses', pressWins: 'Press wins',
    interceptions: 'Interceptions', recoveries: 'Recoveries', turnovers: 'Turnovers',
    duels: 'Duels', fouls: 'Fouls', yellowCards: 'Yellow cards', redCards: 'Red cards',
    substitutions: 'Substitutions',
    positiveEvents: 'Positive events', negativeEvents: 'Negative events', neutralEvents: 'Neutral events',
    transitionsPositive: 'Positive transitions', transitionsNegative: 'Negative transitions',
    positiveTransitions: 'Positive transitions', negativeTransitions: 'Negative transitions',
    goalsFor: 'Goals for', goalsAgainst: 'Goals against',
    passSuccess: 'Pass success (pooled)', pressWinRatio: 'Press win ratio (pooled)', locatedShare: 'Located share'
  };

  // Display subsets (presentation choice only — every value is engine output).
  const RF_UI_COUNT_KEYS = [
    'events', 'goals', 'shots', 'shotsOnTarget', 'chances', 'keyPasses', 'crosses',
    'passes', 'successfulPasses', 'unsuccessfulPasses', 'presses', 'pressWins',
    'interceptions', 'recoveries', 'turnovers', 'duels', 'fouls', 'yellowCards', 'redCards'
  ];
  const RF_UI_PER90_KEYS = [
    'events', 'goals', 'shots', 'shotsOnTarget', 'chances', 'keyPasses', 'crosses',
    'passes', 'presses', 'pressWins', 'interceptions', 'recoveries', 'turnovers',
    'duels', 'fouls'
  ];
  const RF_UI_AVG_KEYS = ['events', 'goals', 'passes', 'recoveries', 'turnovers'];
  const RF_UI_TEAM_KEYS = [
    'events', 'goals', 'shots', 'shotsOnTarget', 'chances', 'crosses', 'corners',
    'passes', 'successfulPasses', 'unsuccessfulPasses', 'presses', 'pressWins',
    'interceptions', 'recoveries', 'turnovers', 'duels', 'fouls', 'yellowCards', 'redCards'
  ];
  const RF_UI_WW_KEYS = [
    'goalsFor', 'goalsAgainst', 'events', 'goals', 'shots', 'shotsOnTarget', 'chances',
    'passes', 'successfulPasses', 'presses', 'pressWins', 'interceptions', 'recoveries',
    'turnovers', 'duels', 'fouls'
  ];
  const RF_PERIODS = ['1H', '2H', 'ET1', 'ET2', 'Non-play', 'Unknown'];
  const RF_SCORE_STATES = ['WINNING', 'DRAW', 'LOSING'];
  const RF_THIRDS = ['Defensive third', 'Middle third', 'Attacking third'];

  // ---- null-safe formatters (engine values only; null is never 0) ----------

  function rfNum(v) {
    return (v === null || v === undefined) ? '—' : String(v);
  }

  function rfMinutesFromSeconds(sec) {
    if (sec === null || sec === undefined) return '—';
    return String(Math.round(sec / 60));
  }

  function rfPctEnv(env) {
    if (!env || env.value === null || env.value === undefined) return '—';
    return `${env.value}% (${rfNum(env.num)}/${rfNum(env.den)})`;
  }

  function rfPer90Cell(m) {
    if (!m || m.value === null || m.value === undefined) {
      return '<span class="rf-na">N/A — insufficient reliable minutes</span>';
    }
    return String(m.value);
  }

  function rfDiffCell(c) {
    if (!c || c.absoluteDifference === null || c.absoluteDifference === undefined) return '—';
    const d = c.absoluteDifference;
    return (d > 0 ? '+' : '') + String(d);
  }

  function rfPctDiffCell(c) {
    if (!c || c.percentageDifference === null || c.percentageDifference === undefined) return '—';
    return (c.percentageDifference > 0 ? '+' : '') + String(c.percentageDifference) + '%';
  }

  function rfClassCell(c) {
    if (!c || c.classification === null || c.classification === undefined) return '—';
    const cls = `<span class="rf-class">${escapeHtml(String(c.classification))}</span>`;
    return c.reason ? `${cls} <span class="rf-reason">(${escapeHtml(String(c.reason))})</span>` : cls;
  }

  function rfTolCell(c) {
    if (!c || c.tolerance === null || c.tolerance === undefined) return '—';
    const suffix = c.toleranceRule === 'FIXED_5PP' ? ' pp' : '';
    return '±' + String(c.tolerance) + suffix;
  }

  function rfSampleCell(c) {
    if (!c) return '—';
    return `${rfNum(c.recentSample)} / ${rfNum(c.baselineSample)}`;
  }

  function rfWindowKeys(RF) {
    const w = (RF.input && RF.input.optionsEcho && RF.input.optionsEcho.windows) || [3, 5, 10];
    return w.map((n) => String(n));
  }

  function rfWindowLabel(n) {
    return `Last ${n}`;
  }

  function rfSelectedPlayerIdOf(RF, storedPlayerId) {
    if (storedPlayerId && RF.playerOrder.indexOf(storedPlayerId) !== -1) return storedPlayerId;
    return RF.playerOrder[0] || null;
  }

  function rfReasonCounts(list) {
    const counts = {};
    (list || []).forEach((e) => {
      const r = (e && e.reason) || 'UNKNOWN';
      counts[r] = (counts[r] || 0) + 1;
    });
    return Object.keys(counts).sort().map((r) => `${r}${counts[r] > 1 ? ' ×' + counts[r] : ''}`).join(', ');
  }

  function rfExcludedRecordsSummary(win) {
    const s = rfReasonCounts(win.excludedRecords);
    return s || '—';
  }

  function rfExcludedMatchesSummary(win) {
    const s = rfReasonCounts(win.excludedMatches);
    return s || '—';
  }

  // ---- comparison row builders (engine comparison objects only) ------------

  function rfComparisonRow(label, c, kind) {
    let recentCell;
    let baselineCell;
    if (kind === 'pct') {
      recentCell = (c.recentValue === null || c.recentValue === undefined)
        ? '—' : `${c.recentValue}% (${rfNum(c.recentNum)}/${rfNum(c.recentDen)})`;
      baselineCell = (c.baselineValue === null || c.baselineValue === undefined)
        ? '—' : `${c.baselineValue}% (${rfNum(c.baselineNum)}/${rfNum(c.baselineDen)})`;
    } else if (kind === 'per90') {
      recentCell = (c.recentValue === null || c.recentValue === undefined)
        ? '<span class="rf-na">N/A — insufficient reliable minutes</span>' : String(c.recentValue);
      baselineCell = rfNum(c.baselineValue);
    } else {
      recentCell = rfNum(c.recentValue);
      baselineCell = rfNum(c.baselineValue);
    }
    return `<tr><td>${label}</td><td>${recentCell}</td><td>${baselineCell}</td><td>${rfDiffCell(c)}</td><td>${rfPctDiffCell(c)}</td><td>${rfClassCell(c)}</td><td>${rfSampleCell(c)}</td><td>${rfTolCell(c)}</td></tr>`;
  }

  function rfComparisonRows(compSet) {
    let rows = '';
    RF_UI_COUNT_KEYS.forEach((k) => { rows += rfComparisonRow(RF_METRIC_LABELS[k] || k, compSet.counts[k], 'count'); });
    ['passSuccess', 'pressWinRatio', 'locatedShare'].forEach((k) => { rows += rfComparisonRow(RF_METRIC_LABELS[k], compSet.percentages[k], 'pct'); });
    RF_UI_PER90_KEYS.forEach((k) => { rows += rfComparisonRow((RF_METRIC_LABELS[k] || k) + '/90', compSet.per90[k], 'per90'); });
    return rows;
  }

  function rfComparisonTable(compSet) {
    return `
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Metric</th><th>Recent</th><th>Baseline</th><th>Difference</th><th>% Difference</th><th>Classification</th><th>Sample Size (recent / baseline)</th><th>Tolerance</th></tr>
        </thead>
        <tbody>${compSet ? rfComparisonRows(compSet) : '<tr><td colspan="8" class="sn-empty">No comparison data.</td></tr>'}</tbody>
      </table>
      </div>
    `;
  }

  // ---- section skeleton -----------------------------------------------------

  function buildRecentFormSectionHtml(RF, engineAvailable, storedPlayerId, rfError) {
    let html = '';
    if (rfError) {
      return `
        <div id="rfSection" class="rf-section">
          <div class="sn-section-label">Recent Form</div>
          <div class="sn-note">Recent Form engine error: ${escapeHtml(String((rfError && rfError.message) || rfError))}</div>
        </div>`;
    }
    if (!engineAvailable) {
      return `
        <div id="rfSection" class="rf-section">
          <div class="sn-section-label">Recent Form</div>
          <div class="sn-note">Recent Form engine not loaded (src/recent-form.js).</div>
        </div>`;
    }
    if (!RF) {
      return `
        <div id="rfSection" class="rf-section">
          <div class="sn-section-label">Recent Form</div>
          <div class="sn-note">Recent Form engine output unavailable for the loaded matches.</div>
        </div>`;
    }
    const wk = rfWindowKeys(RF);
    const sel = rfSelectedPlayerIdOf(RF, storedPlayerId);

    html += `
      <div id="rfSection" class="rf-section">
      <div class="sn-section-label">Recent Form — recent activity windows</div>
      <div class="sn-note">Descriptive windows over each player's most recent appearances and the team's most recent completed matches. All figures come from the Recent Form engine output (read-only); windows use actual appearances and are never padded. Column tags: [R] recorded · [D] derived.</div>
      <div class="sn-coverage">Recent Form input: ${RF.input.orderedMatchCount} ordered match(es) · ${RF.input.completedMatchCount} completed · windows ${wk.join(' / ')} · selected window ${RF.input.selectedWindow}</div>
    `;

    if (!RF.playerOrder.length) {
      html += `<div class="sn-note">No player records — load matches with tagged player events to see player Recent Form.</div>`;
    } else {
      html += `
        <div class="rf-player-picker">
          <label for="rfPlayerSelect">Player</label>
          <select id="rfPlayerSelect" class="rf-player-select">
            ${RF.playerOrder.map((pid) => {
              const p = RF.players[pid];
              const label = escapeHtml(p.name) + (p.number ? ` (${escapeHtml(p.number)})` : '');
              return `<option value="${escapeHtml(pid)}"${pid === sel ? ' selected' : ''}>${label}</option>`;
            }).join('')}
          </select>
        </div>
        <div id="rfPlayerDetail"></div>
      `;
    }

    html += buildRecentFormTeamHtml(RF);
    html += buildRecentFormDqHtml(RF);
    html += `
      <div class="sn-footer">
        Recent Form Engine ${escapeHtml(RF.engine.version)} · spec ${escapeHtml(RF.engine.spec)} · consumes Player &amp; Season Data Engine ${escapeHtml(rfNum(RF.engine.psEngineVersion))} output · deterministic — this view renders engine output only; no figures are recalculated here.
      </div>
      </div>
    `;
    return html;
  }

  // ---- player detail (selected player; engine output verbatim) -------------

  function buildRecentFormPlayerDetailHtml(RF, PRF) {
    const wk = rfWindowKeys(RF);
    const selWin = String(RF.input.selectedWindow);
    const nameLabel = escapeHtml(PRF.name) + (PRF.number ? ` (${escapeHtml(PRF.number)})` : '');

    let html = `
      <div class="rf-note">Player: <b>${nameLabel}</b> — appearances in season: ${rfNum(PRF.appearancesTotal)} · match records in season: ${rfNum(PRF.recordsInSeason)} · data quality: ${escapeHtml(String(PRF.dataQuality.status))}${PRF.dataQuality.flags.length ? ' (' + PRF.dataQuality.flags.map(escapeHtml).join(', ') + ')' : ''}${PRF.dataQuality.unresolvedPlayerMatches ? ' · unresolved player-match references: ' + rfNum(PRF.dataQuality.unresolvedPlayerMatches) : ''}</div>
    `;

    // A. window sample sizes
    html += `
      <div class="rf-block-label">Window sample sizes</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Window</th><th>Sample Size (appearances)</th><th>Available appearances</th><th>Excluded records in window (reasons)</th></tr>
        </thead>
        <tbody>
          ${wk.map((n) => {
            const w = PRF.windows[n];
            const sample = w.included < w.requested ? `${w.included} of ${w.requested} requested` : String(w.included);
            return `<tr><td>${rfWindowLabel(n)}</td><td>${sample}</td><td>${rfNum(w.available)}</td><td>${rfExcludedRecordsSummary(w)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
      </div>
      <div class="sn-note">Windows slice the season's deterministic match order and are never padded — the true Sample Size is always shown. Excluded records are non-appearance player records (e.g. UNUSED_SUB) from the first window match onward.</div>
    `;

    // B + C. Recent Activity totals and per-appearance averages
    html += `
      <div class="rf-block-label">Recent Activity — tagged totals per window [R]</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Metric</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${RF_UI_COUNT_KEYS.map((k) => `<tr><td>${RF_METRIC_LABELS[k] || k}</td>${wk.map((n) => `<td>${rfNum(PRF.windows[n].totals[k])}</td>`).join('')}</tr>`).join('')}
          ${RF_UI_AVG_KEYS.map((k) => `<tr class="sn-row-derived"><td>${RF_METRIC_LABELS[k] || k} per appearance [D]</td>${wk.map((n) => `<td>${rfNum(PRF.windows[n].averagesPerAppearance[k])}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
      </div>
    `;

    // D. pooled percentages (engine value/num/den; never averaged in the UI)
    html += `
      <div class="rf-block-label">Pooled percentages [D]</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Percentage</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          <tr><td>Pass success (pooled)</td>${wk.map((n) => `<td>${rfPctEnv(PRF.windows[n].percentages.passSuccess)}</td>`).join('')}</tr>
          <tr><td>Press win ratio (pooled)</td>${wk.map((n) => `<td>${rfPctEnv(PRF.windows[n].percentages.pressWinRatio)}</td>`).join('')}</tr>
          <tr><td>Located share</td>${wk.map((n) => `<td>${rfPctEnv(PRF.windows[n].percentages.locatedShare)}</td>`).join('')}</tr>
        </tbody>
      </table>
      </div>
      <div class="sn-note">Pooled percentages sum the numerator and denominator across the window's appearances first (num/den shown); match percentages are never averaged.</div>
    `;

    // E. per-90 metrics with reliability disclosure (task Part 6)
    html += `
      <div class="rf-block-label">Per-90 metrics [D]</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Metric</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${RF_UI_PER90_KEYS.map((k) => `<tr><td>${(RF_METRIC_LABELS[k] || k)}/90</td>${wk.map((n) => `<td>${rfPer90Cell(PRF.windows[n].per90.metrics[k])}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
      </div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Per-90 reliability</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          <tr><td>Appearances in window</td>${wk.map((n) => `<td>${rfNum(PRF.windows[n].per90.appearancesInWindow)}</td>`).join('')}</tr>
          <tr><td>Appearances included in per-90</td>${wk.map((n) => `<td>${rfNum(PRF.windows[n].per90.appearancesIncludedInPer90)} of ${rfNum(PRF.windows[n].per90.appearancesInWindow)}</td>`).join('')}</tr>
          <tr><td>Reliable minutes</td>${wk.map((n) => `<td>${rfMinutesFromSeconds(PRF.windows[n].per90.reliableSeconds)} min (${rfNum(PRF.windows[n].per90.reliableSeconds)} s)</td>`).join('')}</tr>
          <tr><td>Minutes quality</td>${wk.map((n) => `<td>${seasonQualityTag(PRF.windows[n].per90.minutesQuality)}</td>`).join('')}</tr>
        </tbody>
      </table>
      </div>
      <div class="sn-note">${escapeHtml(String((PRF.windows[wk[0]] && PRF.windows[wk[0]].per90.basis) || 'Per-90 values use reliable minutes only; matches with estimated or unavailable minutes are excluded and reported.'))} A null per-90 value is shown as "N/A — insufficient reliable minutes", never as zero.</div>
    `;

    // F. period information
    html += `
      <div class="rf-block-label">Period information [R]</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Events per period</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${RF_PERIODS.map((p) => `<tr><td>${p}</td>${wk.map((n) => `<td>${rfNum((PRF.windows[n].periods[p] || {}).events)}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
      </div>
    `;

    // G. game-state information (suppression surfaced, never hidden)
    html += `<div class="rf-block-label">Game state [R]</div>`;
    const gsAllSuppressed = wk.every((n) => PRF.windows[n].gameState === null);
    if (gsAllSuppressed) {
      html += `<div class="sn-note">Game-state detail is unavailable — score-state partitions were suppressed for every appearance in every window (score-chain inconsistency, X1 MISMATCH).</div>`;
    } else {
      html += `
        <div class="sn-table-scroll">
        <table class="sn-table">
          <thead>
            <tr><th>Events per score state</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${RF_SCORE_STATES.map((s) => `<tr><td>${s}</td>${wk.map((n) => {
              const gs = PRF.windows[n].gameState;
              return `<td>${gs ? rfNum(gs[s].events) : '—'}</td>`;
            }).join('')}</tr>`).join('')}
          </tbody>
        </table>
        </div>
      `;
    }
    const gsSuppressedCounts = wk.filter((n) => (PRF.windows[n].gameStateSuppressedMatches || 0) > 0);
    if (gsSuppressedCounts.length) {
      html += `<div class="sn-note">Game state suppressed in some appearances (X1 MISMATCH — score-state partitions suppressed for those matches): ${gsSuppressedCounts.map((n) => `${rfWindowLabel(n)}: ${rfNum(PRF.windows[n].gameStateSuppressedMatches)}`).join(' · ')}.</div>`;
    }
    html += `<div class="sn-note">Score state uses each event's recorded score BEFORE the event (WINNING / DRAW / LOSING).</div>`;

    // H. spatial information
    html += `
      <div class="rf-block-label">Spatial — located tagged events [R]</div>
      <div class="sn-note">${wk.map((n) => {
        const sp = PRF.windows[n].spatial;
        return `${rfWindowLabel(n)}: ${rfNum(sp.located)} located / ${rfNum(sp.unlocated)} unlocated`;
      }).join(' · ')}.</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Located events per third</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${RF_THIRDS.map((t) => `<tr><td>${t}</td>${wk.map((n) => `<td>${rfNum(PRF.windows[n].spatial.thirds[t])}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
      </div>
    `;

    // J + K. Observed Change — comparisons for the selected window
    const cmpA = PRF.comparisons[selWin] && PRF.comparisons[selWin].vsBaselineA;
    html += `
      <div class="rf-block-label">Observed Change — ${rfWindowLabel(selWin)} vs Season Baseline [D]</div>
      <div class="sn-note">Season Baseline = the full-season record for this player. Differences, percentage differences, tolerances and classifications come from the engine; classifications (HIGHER / LOWER / WITHIN-TOLERANCE / INCONCLUSIVE) describe numbers, never players. Boundary is INCLUSIVE.</div>
      ${rfComparisonTable(cmpA)}
    `;

    html += `<div class="rf-block-label">Observed Change — ${rfWindowLabel(selWin)} vs Baseline Excluding Recent Window [D]</div>`;
    const cmpB = PRF.comparisons[selWin] && PRF.comparisons[selWin].vsBaselineB;
    if (!cmpB) {
      html += `<div class="sn-note">Baseline Excluding Recent Window is provided only for the selected window (Last ${RF.input.selectedWindow}).</div>`;
    } else {
      const probe = cmpB.counts.events || {};
      const suppression = (probe.reason === 'WHOLE_SEASON_IN_WINDOW' || probe.reason === 'NO_DATA') ? probe.reason : null;
      if (suppression === 'WHOLE_SEASON_IN_WINDOW') {
        html += `<div class="rf-suppressed">Baseline Excluding Recent Window: unavailable — WHOLE_SEASON_IN_WINDOW. The selected window covers the entire season, so no records remain outside it; the unavailable baseline is never replaced with a fabricated value. Every comparison returns INCONCLUSIVE.</div>`;
      } else if (suppression === 'NO_DATA') {
        html += `<div class="rf-suppressed">Baseline Excluding Recent Window: unavailable — NO_DATA (no player records outside the window). The unavailable baseline is never replaced with a fabricated value.</div>`;
      } else {
        html += `<div class="sn-note">Baseline Excluding Recent Window = the season with the selected window's matches removed (window + baseline reconciles to the season for additive metrics).</div>`;
      }
      html += rfComparisonTable(cmpB);
    }

    // L. Recent 5 vs Previous 5 (task Part 10)
    const r5p5 = PRF.recentVsPrevious5;
    html += `<div class="rf-block-label">Recent 5 vs Previous 5 [D]</div>`;
    if (r5p5.eligibility === 'COMPARISON' && r5p5.comparisons) {
      html += `
        <div class="sn-note">Eligibility: ${escapeHtml(String(r5p5.eligibility))} — Sample Size: Recent 5 = ${rfNum(r5p5.recent5 && r5p5.recent5.included)} appearances · Previous 5 = ${rfNum(r5p5.previous5 && r5p5.previous5.included)} appearances.</div>
        <div class="sn-table-scroll">
        <table class="sn-table">
          <thead>
            <tr><th>Metric</th><th>Recent 5</th><th>Previous 5</th><th>Difference</th><th>% Difference</th><th>Classification</th><th>Sample Size (recent / previous)</th><th>Tolerance</th></tr>
          </thead>
          <tbody>${rfComparisonRows(r5p5.comparisons)}</tbody>
        </table>
        </div>
      `;
    } else {
      html += `<div class="sn-note">INCONCLUSIVE — ${escapeHtml(String(r5p5.reason))}. Sample size: ${rfNum(r5p5.appearancesTotal)} appearances recorded — at least 10 valid appearances are required for the Recent 5 vs Previous 5 comparison. Previous 5 is not fabricated; the Recent 5 activity itself is shown in the window tables above.</div>`;
    }

    // M. Observed Variability (min / max / range / mean / median only)
    html += `
      <div class="rf-block-label">Observed Variability — ${rfWindowLabel(selWin)} [D]</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Metric</th><th>Min</th><th>Max</th><th>Range</th><th>Mean</th><th>Median</th><th>Sample Size (matches)</th></tr>
        </thead>
        <tbody>
          ${RF_UI_COUNT_KEYS.map((k) => {
            const v = PRF.variability[selWin][k];
            return `<tr><td>${RF_METRIC_LABELS[k] || k}</td><td>${rfNum(v.min)}</td><td>${rfNum(v.max)}</td><td>${rfNum(v.range)}</td><td>${rfNum(v.mean)}</td><td>${rfNum(v.median)}</td><td>${rfNum(v.matches)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
      </div>
      <div class="sn-note">Observed Variability lists min / max / range / mean / median only, over the appearances in the selected window.</div>
    `;

    // N. With / Without (observational; task Part 11)
    const ww = PRF.withWithout;
    html += `
      <div class="rf-block-label">With / Without — team record by tagged participation (observational) [D]</div>
      <div class="sn-note">WITH: ${rfNum(ww.with.matches)} completed matches (${rfNum(ww.with.wins)}W ${rfNum(ww.with.draws)}D ${rfNum(ww.with.losses)}L · goals for ${rfNum(ww.with.goalsFor)} · goals against ${rfNum(ww.with.goalsAgainst)}) · WITHOUT: ${rfNum(ww.without.matches)} completed matches (${rfNum(ww.without.wins)}W ${rfNum(ww.without.draws)}D ${rfNum(ww.without.losses)}L · goals for ${rfNum(ww.without.goalsFor)} · goals against ${rfNum(ww.without.goalsAgainst)})${ww.unresolved ? ' · UNRESOLVED participation matches: ' + rfNum(ww.unresolved) : ''}</div>
    `;
    if (ww.status === 'COMPARISON' && ww.comparisons) {
      html += `
        <div class="sn-note">Comparison basis: ${escapeHtml(String(ww.comparisonBasis))} — per-match averages for the WITH and WITHOUT groups (at least 3 completed matches required in both groups).</div>
        <div class="sn-table-scroll">
        <table class="sn-table">
          <thead>
            <tr><th>Team metric</th><th>WITH (per match)</th><th>WITHOUT (per match)</th><th>Difference</th><th>Classification</th><th>Tolerance</th></tr>
          </thead>
          <tbody>
            ${RF_UI_WW_KEYS.map((k) => {
              const c = ww.comparisons[k];
              if (!c) return '';
              return `<tr><td>${RF_METRIC_LABELS[k] || k}</td><td>${rfNum(c.withValue)}</td><td>${rfNum(c.withoutValue)}</td><td>${rfDiffCell(c)}</td><td>${rfClassCell(c)}</td><td>${rfTolCell(c)}</td></tr>`;
            }).join('')}
          </tbody>
        </table>
        </div>
      `;
    } else if (ww.status === 'INSUFFICIENT_SAMPLE') {
      html += `<div class="sn-note">INSUFFICIENT_SAMPLE — the comparison requires at least 3 completed matches in BOTH groups; the observed group sizes above are the actual sample sizes and are never replaced with fabricated values.</div>`;
    } else {
      html += `<div class="sn-note">UNRESOLVED — no completed matches with resolved participation information for this player.</div>`;
    }
    html += `<div class="sn-note">${escapeHtml(String(ww.standingNote))}</div>`;

    // I. data-quality flags for this player (task Part 13)
    html += `
      <div class="rf-block-label">Recent Form data quality — ${nameLabel}</div>
      <div class="sn-note">Player-level: ${escapeHtml(String(PRF.dataQuality.status))}${PRF.dataQuality.flags.length ? ' — flags: ' + PRF.dataQuality.flags.map(escapeHtml).join(', ') : ' — no flags'}.</div>
      <div class="sn-note">Window-level: ${wk.map((n) => {
        const w = PRF.windows[n].dataQuality;
        return `${rfWindowLabel(n)}: ${escapeHtml(String(w.status))}${w.flags.length ? ' (' + w.flags.map(escapeHtml).join(', ') + ')' : ''}`;
      }).join(' · ')}.</div>
      <div class="sn-note">Flags are propagated from the Player &amp; Season records; missing data is displayed as unavailable (— or N/A), never converted to zero.</div>
    `;

    return html;
  }

  // ---- team Recent Form (task Part 12) ---------------------------------------

  function buildRecentFormTeamHtml(RF) {
    const T = RF.team;
    const wk = rfWindowKeys(RF);

    let html = `
      <div class="rf-block-label">Team Recent Form — completed matches</div>
      <div class="sn-note">Team windows count COMPLETED matches only (records with a valid result, full-time marker and complete starting XI); incomplete or no-result matches inside a window are excluded with reasons. Completed matches: ${rfNum(T.completedMatchesTotal)} of ${rfNum(RF.input.orderedMatchCount)} ordered.</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Window</th><th>Sample Size (completed matches)</th><th>Available completed</th><th>Excluded matches in window (reasons)</th></tr>
        </thead>
        <tbody>
          ${wk.map((n) => {
            const w = T.windows[n];
            const sample = w.included < w.requested ? `${w.included} of ${w.requested} requested` : String(w.included);
            return `<tr><td>${rfWindowLabel(n)}</td><td>${sample}</td><td>${rfNum(w.available)}</td><td>${rfExcludedMatchesSummary(w)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
      </div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Window</th><th>W</th><th>D</th><th>L</th><th>Goals for</th><th>Goals against</th><th>No result</th><th>Result flagged (X1)</th></tr>
        </thead>
        <tbody>
          ${wk.map((n) => {
            const w = T.windows[n];
            return `<tr><td>${rfWindowLabel(n)}</td><td>${rfNum(w.results.wins)}</td><td>${rfNum(w.results.draws)}</td><td>${rfNum(w.results.losses)}</td><td>${rfNum(w.goalsFor)}</td><td>${rfNum(w.goalsAgainst)}</td><td>${rfNum(w.results.noResult)}</td><td>${rfNum(w.results.flaggedResults)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
      </div>
      <div class="sn-note">Match result (W/D/L) comes from the final score (manual entry when set, otherwise the attributed goal chain); flagged results are shown, never silently resolved.</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Tagged activity [R] (Us / Opp)</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${RF_UI_TEAM_KEYS.map((k) => `<tr><td>${RF_METRIC_LABELS[k] || k}</td>${wk.map((n) => {
            const w = T.windows[n];
            return `<td>${rfNum(w.totals.our[k])} / ${rfNum(w.totals.opponent[k])}</td>`;
          }).join('')}</tr>`).join('')}
          <tr class="sn-row-derived"><td>Average events per match [D] (Us)</td>${wk.map((n) => `<td>${rfNum(T.windows[n].averagesPerMatch.our.events)}</td>`).join('')}</tr>
          <tr class="sn-row-derived"><td>Average goals per match [D] (Us)</td>${wk.map((n) => `<td>${rfNum(T.windows[n].averagesPerMatch.our.goals)}</td>`).join('')}</tr>
          <tr class="sn-row-derived"><td>Pass success (pooled) [D] (Us / Opp)</td>${wk.map((n) => `<td>${rfPctEnv(T.windows[n].percentages.our.passSuccess)} / ${rfPctEnv(T.windows[n].percentages.opponent.passSuccess)}</td>`).join('')}</tr>
          <tr class="sn-row-derived"><td>Press win ratio (pooled) [D] (Us / Opp)</td>${wk.map((n) => `<td>${rfPctEnv(T.windows[n].percentages.our.pressWinRatio)} / ${rfPctEnv(T.windows[n].percentages.opponent.pressWinRatio)}</td>`).join('')}</tr>
          <tr class="sn-row-derived"><td>Tagged Possession Share [D]</td>${wk.map((n) => {
            const s = T.windows[n].taggedPossessionShare;
            if (!s || s.value === null || s.value === undefined) {
              return `<td><span class="rf-na">— (${escapeHtml(String(s && s.reason || 'NO_TAGGED_POSSESSION_INTERVALS'))})</span></td>`;
            }
            return `<td>${s.value}% (${rfNum(s.num)}/${rfNum(s.den)} tagged seconds)</td>`;
          }).join('')}</tr>
        </tbody>
      </table>
      </div>
      <div class="sn-note">Tagged activity totals are counted from tagged events in each window's completed matches. Tagged Possession Share uses tagged possession intervals only — not an official match possession statistic (NC-1). ${escapeHtml(String((T.windows[wk[0]] || {}).taggedPossessionShare && T.windows[wk[0]].taggedPossessionShare.basis || 'tagged possession intervals'))}</div>
      <div class="rf-note">Team Recent Form data quality: ${escapeHtml(String(T.dataQuality.status))} — completed ${rfNum(T.dataQuality.matchesValid)} of ${rfNum(RF.input.orderedMatchCount)} ordered matches${T.dataQuality.flags.length ? ' · flags: ' + T.dataQuality.flags.map(escapeHtml).join(', ') : ' · no flags'}.</div>
    `;
    return html;
  }

  // ---- top-level Recent Form data quality (task Part 13) --------------------

  function buildRecentFormDqHtml(RF) {
    const dq = RF.dataQuality;
    return `
      <div class="rf-block-label">Recent Form data quality</div>
      <div class="sn-note">Status: ${escapeHtml(String(dq.status))} · Propagated flags: ${dq.propagatedFlags.length ? dq.propagatedFlags.map(escapeHtml).join(', ') : 'none — no data-quality flags propagated from the loaded matches'} · Structural flags: ${dq.structuralFlags.length ? dq.structuralFlags.map(escapeHtml).join(', ') : 'none'}.</div>
      <div class="sn-note">Structural flags (duplicate-session exclusions, identity drift, possible duplicate persons, inconsistent goal chain, missing substitution information, unreliable minutes, X1 suppression where surfaced) affect window reliability and are shown, never silently suppressed. Location-coverage flags are informational. Missing data is never converted to zero.</div>
    `;
  }

  return {
    SPEC: SPEC,
    VERSION: VERSION,
    escapeHtml: escapeHtml,
    seasonMatchLabel: seasonMatchLabel,
    seasonQualityTag: seasonQualityTag,
    seasonNum: seasonNum,
    seasonPct: seasonPct,
    p0minutesBasis: p0minutesBasis,
    buildSeasonDataHtml: buildSeasonDataHtml,
    RF_METRIC_LABELS: RF_METRIC_LABELS,
    RF_UI_COUNT_KEYS: RF_UI_COUNT_KEYS,
    RF_UI_PER90_KEYS: RF_UI_PER90_KEYS,
    RF_UI_AVG_KEYS: RF_UI_AVG_KEYS,
    RF_UI_TEAM_KEYS: RF_UI_TEAM_KEYS,
    RF_UI_WW_KEYS: RF_UI_WW_KEYS,
    RF_PERIODS: RF_PERIODS,
    RF_SCORE_STATES: RF_SCORE_STATES,
    RF_THIRDS: RF_THIRDS,
    rfNum: rfNum,
    rfMinutesFromSeconds: rfMinutesFromSeconds,
    rfPctEnv: rfPctEnv,
    rfPer90Cell: rfPer90Cell,
    rfDiffCell: rfDiffCell,
    rfPctDiffCell: rfPctDiffCell,
    rfClassCell: rfClassCell,
    rfTolCell: rfTolCell,
    rfSampleCell: rfSampleCell,
    rfWindowKeys: rfWindowKeys,
    rfWindowLabel: rfWindowLabel,
    rfReasonCounts: rfReasonCounts,
    rfExcludedRecordsSummary: rfExcludedRecordsSummary,
    rfExcludedMatchesSummary: rfExcludedMatchesSummary,
    rfComparisonRow: rfComparisonRow,
    rfComparisonRows: rfComparisonRows,
    rfComparisonTable: rfComparisonTable,
    rfSelectedPlayerIdOf: rfSelectedPlayerIdOf,
    buildRecentFormSectionHtml: buildRecentFormSectionHtml,
    buildRecentFormPlayerDetailHtml: buildRecentFormPlayerDetailHtml,
    buildRecentFormTeamHtml: buildRecentFormTeamHtml,
    buildRecentFormDqHtml: buildRecentFormDqHtml
  };
});
