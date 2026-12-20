// PitchLog — ANALYTICS VIEW (pure presentation builders for the Analytics tab)
// File: src/analytics-view.js
//
// W2-f renderer decomposition, INCREMENT 1 (architect quiet stage,
// 2026-12-18): the analytics + spatial HTML-string builders moved VERBATIM
// out of src/renderer.js (slices 4332-4729 / 4755-5054 at extraction time).
// PURE: every state input — the squad name map, the spatial-trace state,
// the R1 outcome display map — enters as a PARAMETER. The module reads no
// renderer state, touches no DOM, and is deterministic (same inputs ->
// byte-identical HTML; pinned by tests/analytics-view-tests.js).
//
// Consumers:
//   - renderer.js: thin same-name delegates (buildAnalyticsHtml /
//     buildSpatialHtml / densityStep) plus direct reads of DENSITY_FILLS /
//     ZONE_LINES_SVG in the pitch-map modal and the match-analysis snapshot
//     model. Delegates resolve window.AnalyticsView at CALL time, so eval
//     order only matters before the first analytics render — every suite
//     that evals renderer.js and renders the analytics tab loads this file
//     first (one-line "W2-f §19 delta" eval, battery-proven set).
//   - index.html: loaded after analytics.js (the frozen DATA engine) and
//     before renderer.js (MS-W1 chain pin amended in the same commit).
//
// escapeHtml here is a PURE reimplementation of the renderer's DOM version
// (div.textContent = str; return div.innerHTML escapes &, <, > — never
// quotes; null/undefined coerce to ''). Output equivalence against the DOM
// original is pinned in jsdom by the suite (drift alarm in both directions).
//
// UMD: window.AnalyticsView in the renderer, module.exports in Node (tests).
// DOM-free; zero dependencies; src/analytics.js stays FROZEN and untouched.

/* global self */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AnalyticsView = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SPEC = 'PitchLog-ANALYTICS-VIEW-v1.0';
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
  // preview, touchline) reach it through the same-name delegate.
  function pitchMarkingsSvg() {
    return `
      <rect x="4" y="4" width="692" height="442" class="pitch-outline" rx="3" />
      <line x1="350" y1="4" x2="350" y2="446" class="pitch-line" />
      <circle cx="350" cy="225" r="55" class="pitch-line" />
      <circle cx="350" cy="225" r="3" class="pitch-spot" />
      <rect x="4" y="115" width="110" height="220" class="pitch-line" />
      <rect x="4" y="170" width="45" height="110" class="pitch-line" />
      <circle cx="96" cy="225" r="3" class="pitch-spot" />
      <path d="M 114 180 A 55 55 0 0 1 114 270" class="pitch-line" />
      <rect x="586" y="115" width="110" height="220" class="pitch-line" />
      <rect x="651" y="170" width="45" height="110" class="pitch-line" />
      <circle cx="604" cy="225" r="3" class="pitch-spot" />
      <path d="M 586 180 A 55 55 0 0 0 586 270" class="pitch-line" />
    `;
  }

  // Fixed deterministic density scale (spec §5.3): four crimson steps keyed
  // to the share of the grid's OWN maximum cell (comparability across grids
  // is via the printed numbers, not the colors — stated in the legend).
  const DENSITY_FILLS = [
    null,
    'rgba(216, 30, 46, 0.22)',
    'rgba(216, 30, 46, 0.42)',
    'rgba(216, 30, 46, 0.62)',
    'rgba(216, 30, 46, 0.82)'
  ];
  const DENSITY_LEGEND = ['≤ 25% of max', '26–50% of max', '51–75% of max', '76–100% of max'];

  function densityStep(count, maxCount) {
    if (!(count > 0) || !(maxCount > 0)) return 0;
    const s = count / maxCount;
    if (s <= 0.25) return 1;
    if (s <= 0.50) return 2;
    if (s <= 0.75) return 3;
    return 4;
  }

  // Display-only rounding (half-up, 1 decimal) — the engine keeps full
  // precision everywhere internally (spec §12.3).
  function anRound1(x) {
    return Math.round((x + Number.EPSILON) * 10) / 10;
  }

  // 3×3 zone grid lines at the exact third boundaries of the 0..700 × 0..450
  // viewBox (aligned with floor(x*3) / floor(y*3) binning and with the dot
  // coordinates, which use the same full-viewBox mapping as the pitch-map
  // modal and the detail-panel marker).
  const ZONE_LINES_SVG = ''
    + '<line x1="233.33" y1="0" x2="233.33" y2="450" class="an-zoneline"/>'
    + '<line x1="466.67" y1="0" x2="466.67" y2="450" class="an-zoneline"/>'
    + '<line x1="0" y1="150" x2="700" y2="150" class="an-zoneline"/>'
    + '<line x1="0" y1="300" x2="700" y2="300" class="an-zoneline"/>';

  const SHORT_ZONE_KEYS = ['Def·L', 'Def·C', 'Def·R', 'Mid·L', 'Mid·C', 'Mid·R', 'Att·L', 'Att·C', 'Att·R'];


  function spatialPlayerName(resolver, pid) {
    const p = resolver.get(pid);
    if (!p) return 'Unknown player';
    return p.number ? `${p.number} ${p.name}` : p.name;
  }

  // One located-event dot: the ACTUAL recorded point (full display
  // precision, no aggregation). Team-coloured; goals get a white ring.
  function spatialDotMarkup(rec, resolver) {
    const color = rec.team === 'our' ? '#d81e2e' : (rec.team === 'opponent' ? '#c8cdd2' : '#e8b93b');
    const cx = (rec.x * 700).toFixed(1);
    const cy = (rec.y * 450).toFixed(1);
    const pname = rec.playerId ? spatialPlayerName(resolver, rec.playerId) : null;
    const title = rec.label + (rec.subtype ? ' · ' + rec.subtype : '')
      + ' · ' + rec.minuteBin
      + (pname ? ' · ' + pname : '')
      + (rec.sequenceId ? ' · ' + rec.sequenceId : '');
    return `<circle class="an-dot${rec.isGoal ? ' an-dot-goal' : ''}" cx="${cx}" cy="${cy}" r="5.5" fill="${color}"><title>${escapeHtml(title)}</title></circle>`;
  }

  // Density grid SVG (spec §5.2 draw order): cell rects (fills; clickable
  // for traceability) → zone lines → pitch markings → event dots → cell
  // counts. Cells with 0 events get no fill and no count. When
  // `opts.insufficient` is true (fewer than minSampleForDensity located
  // events) NO fills and NO counts are drawn — only markings, lines and the
  // actual dots; a message states the reason (never a manufactured surface).
  function buildSpatialGridSvg(g, opts) {
    const cells = g.cells;
    const resolver = opts.resolver;
    let maxCount = 0;
    cells.forEach((c) => { if (c.counts.events > maxCount) maxCount = c.counts.events; });
    let s = `<svg class="an-grid-svg" viewBox="0 0 700 450" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${escapeHtml(g.id)} — tagged event density (3×3)">`;
    for (let ti = 0; ti < 3; ti++) {
      for (let ci = 0; ci < 3; ci++) {
        const c = cells[ti * 3 + ci];
        const n = c.counts.events;
        const step = opts.insufficient ? 0 : densityStep(n, maxCount);
        const x = (ti * 700 / 3).toFixed(2);
        const y = (ci * 450 / 3).toFixed(2);
        const w = (700 / 3).toFixed(2);
        const h = (450 / 3).toFixed(2);
        const fill = step ? ` style="fill:${DENSITY_FILLS[step]};"` : '';
        const attrs = opts.clickable === false
          ? ''
          : ` data-grid="${escapeHtml(g.id)}" data-zone="${escapeHtml(c.zoneKey)}" tabindex="0" role="img" aria-label="${escapeHtml(c.zoneKey)}: ${n} tagged events"`;
        s += `<rect class="an-zcell" x="${x}" y="${y}" width="${w}" height="${h}"${fill}${attrs}/>`;
      }
    }
    s += ZONE_LINES_SVG;
    s += pitchMarkingsSvg();
    (g.events || []).forEach((rec) => { s += spatialDotMarkup(rec, resolver); });
    if (!opts.insufficient && opts.showCounts !== false) {
      for (let ti = 0; ti < 3; ti++) {
        for (let ci = 0; ci < 3; ci++) {
          const c = cells[ti * 3 + ci];
          if (c.counts.events === 0) continue;
          const cx = (ti * 700 / 3 + 700 / 6).toFixed(2);
          const cy = (ci * 450 / 3 + 450 / 6).toFixed(2);
          s += `<text class="an-zcount" x="${cx}" y="${cy}">${c.counts.events}</text>`;
        }
      }
    }
    s += '</svg>';
    return s;
  }

  function gridMaxCount(g) {
    let maxCount = 0;
    g.cells.forEach((c) => { if (c.counts.events > maxCount) maxCount = c.counts.events; });
    return maxCount;
  }

  // Traceability rows: the located events of one zone cell (read-only).
  function buildTraceRows(g, zoneKey, resolver) {
    const recs = (g.events || []).filter((r) => r.zoneKey === zoneKey);
    let html = `<div class="an-trace-title">${escapeHtml(zoneKey)} — ${recs.length} located event${recs.length === 1 ? '' : 's'}</div>`;
    recs.forEach((r) => {
      const pname = r.playerId ? spatialPlayerName(resolver, r.playerId) : null;
      const teamLabel = r.team === 'our' ? 'Us' : (r.team === 'opponent' ? 'Opponent' : '—');
      html += '<div class="an-trace-row">'
        + `<span class="an-trace-bin">${escapeHtml(r.minuteBin)}</span>`
        + `<span class="an-trace-label">${escapeHtml(r.label)}${r.subtype ? ' · ' + escapeHtml(r.subtype) : ''}</span>`
        + `<span class="an-trace-player">${escapeHtml(pname || '—')}</span>`
        + `<span class="an-trace-team">${teamLabel}</span>`
        + `<span class="an-trace-id">#${r.eventId}</span>`
        + '</div>';
    });
    return html;
  }

  function buildSpatialGridBlock(g, minSample, resolver, trace) {
    const insufficient = g.located < minSample;
    const share = g.locatedShare.value === null ? '—' : `${g.locatedShare.value}%`;
    let html = '<div class="an-grid-wrap">';
    html += `<div class="an-grid-head">${escapeHtml(g.scopeLabel)} — ${escapeHtml(g.partitionLabel)} · ${g.located}/${g.population} located events (${share})</div>`;
    html += buildSpatialGridSvg(g, { insufficient, resolver });
    if (insufficient) {
      html += `<div class="an-grid-insufficient">Insufficient tagged locations for spatial visualization. (${g.located} located event${g.located === 1 ? '' : 's'} in this view — see the table below)</div>`;
    } else {
      html += '<div class="an-sp-legend">'
        + DENSITY_FILLS.slice(1).map((fill, i) => `<span class="legend-item"><span class="legend-dot" style="background:${fill};"></span>${DENSITY_LEGEND[i]}</span>`).join('')
        + `<span class="an-sp-legend-max">max = ${gridMaxCount(g)} (busiest cell)</span>`
        + '</div>';
    }
    if (g.unlocated > 0) {
      const pct = g.population > 0 ? anRound1((g.unlocated / g.population) * 100) : null;
      html += `<div class="an-unloc-strip">Unlocated: ${g.unlocated}${pct !== null ? ` (${pct}% of selection)` : ''} — not shown on the pitch.</div>`;
    }
    html += `<div class="an-trace" data-trace-grid="${escapeHtml(g.id)}">`;
    if (trace.gridId === g.id && trace.zoneKey) {
      html += buildTraceRows(g, trace.zoneKey, resolver);
    } else {
      html += '<div class="an-trace-hint">Click a zone cell to list its located events.</div>';
    }
    html += '</div>';
    html += '</div>';
    return html;
  }

  function buildSpatialFilterBar(A, view) {
    const F = view.filters;
    const SP = A.spatial;
    const playerSet = F.player !== '__all__';
    const opt = (value, label, selected) => `<option value="${escapeHtml(value)}"${selected ? ' selected' : ''}>${escapeHtml(label)}</option>`;
    const wrap = (key, label, options, extra) =>
      `<label>${label} <select class="an-sp-filter" data-filter="${key}"${extra || ''}>${options.join('')}</select></label>`;

    const scopeOptions = [opt('__all__', 'All events', F.scope === '__all__')]
      .concat(SP.completeness.byLabel.map((row) => opt(row.label, row.label, F.scope === row.label)));
    const teamOptions = [opt('__all__', 'All teams (compare)', F.team === '__all__'),
      opt('our', 'Us', F.team === 'our'), opt('opponent', 'Opponent', F.team === 'opponent')];
    const periodOptions = [opt('__all__', 'All periods', F.period === '__all__')]
      .concat(['1H', '2H', 'ET1', 'ET2'].map((p) => opt(p, p, F.period === p)));
    const stateOptions = [opt('__all__', 'All states', F.state === '__all__'),
      opt('WINNING', 'Winning', F.state === 'WINNING'),
      opt('DRAW', 'Drawing', F.state === 'DRAW'),
      opt('LOSING', 'Losing', F.state === 'LOSING')];
    const seqOptions = [opt('__all__', 'All sequences', F.sequence === '__all__')]
      .concat(view.sequenceOptions.map((sq) => opt(sq, sq, F.sequence === sq)));
    const playerList = (A.players && Array.isArray(A.players.list)) ? A.players.list : [];
    const playerOptions = [opt('__all__', 'All players', F.player === '__all__')]
      .concat(playerList.map((p) => opt(p.playerId, p.number ? `${p.number} ${p.name}` : p.name, F.player === p.playerId)));

    let html = '<div class="an-sp-filters">';
    html += wrap('scope', 'Event', scopeOptions);
    html += wrap('team', 'Team', teamOptions,
      playerSet ? ' disabled title="A player selection overrides the team partition"' : '');
    html += wrap('period', 'Period', periodOptions);
    html += wrap('state', 'State', stateOptions,
      view.stateFilterSuppressed ? ' disabled title="Suppressed: score reconciliation MISMATCH (X1)"' : '');
    html += wrap('sequence', 'Sequence', seqOptions);
    html += wrap('player', 'Player', playerOptions);
    html += '</div>';
    return html;
  }

  const SP_TABLE_KEYS = ['events', 'goals', 'shots', 'chances', 'passes', 'turnovers'];
  const SP_TABLE_HEAD = ['Events', 'Goals', 'Shots', 'Chances', 'Passes', 'Turnovers'];

  function spatialCountsRow(label, counts) {
    return `<tr><td>${escapeHtml(label)}</td>` + SP_TABLE_KEYS.map((k) => `<td>${counts[k]}</td>`).join('') + '</tr>';
  }

  // Numeric tables (numbers-before-color, SP-H4): byZone (all 9 + Unlocated),
  // byThird / byChannel margins, and the full 19-key zone × metric matrix in
  // a horizontally scrollable container — all restricted to the current
  // selection, all values straight from the engine's view grids.
  function buildSpatialTables(A, view) {
    const T = view.tableGrid;
    let html = '';
    html += '<div class="stats-section-label">By zone (3×3 — current selection)</div>';
    html += '<table class="an-table"><thead><tr><th>Zone</th>' + SP_TABLE_HEAD.map((h) => `<th>${h}</th>`).join('') + '</tr></thead><tbody>';
    T.cells.forEach((c) => { html += spatialCountsRow(c.zoneKey, c.counts); });
    html += spatialCountsRow('Unlocated', T.unlocatedBucket.counts);
    html += '</tbody></table>';

    html += '<div class="stats-section-label">By third (3×3 margins — current selection)</div>';
    html += '<table class="an-table"><thead><tr><th>Third</th>' + SP_TABLE_HEAD.map((h) => `<th>${h}</th>`).join('') + '</tr></thead><tbody>';
    T.margins.byThird.forEach((m) => { html += spatialCountsRow(m.name, m.counts); });
    html += spatialCountsRow('Unlocated', T.unlocatedBucket.counts);
    html += '</tbody></table>';

    html += '<div class="stats-section-label">By channel (3×3 margins — current selection)</div>';
    html += '<table class="an-table"><thead><tr><th>Channel</th>' + SP_TABLE_HEAD.map((h) => `<th>${h}</th>`).join('') + '</tr></thead><tbody>';
    T.margins.byChannel.forEach((m) => { html += spatialCountsRow(m.name, m.counts); });
    html += spatialCountsRow('Unlocated', T.unlocatedBucket.counts);
    html += '</tbody></table>';

    const cellKeys = A.spatial.model.cellKeys;
    html += '<details class="an-fullmatrix"><summary>Full zone × metric table (all 19 bucket keys)</summary>';
    html += '<div class="an-table-scroll"><table class="an-table"><thead><tr><th>Metric</th>'
      + SHORT_ZONE_KEYS.map((z) => `<th>${z}</th>`).join('') + '<th>Unloc</th><th>Total</th></tr></thead><tbody>';
    cellKeys.forEach((k) => {
      let total = T.unlocatedBucket.counts[k];
      let row = `<tr><td>${escapeHtml(k)}</td>`;
      T.cells.forEach((c) => { row += `<td>${c.counts[k]}</td>`; total += c.counts[k]; });
      row += `<td>${T.unlocatedBucket.counts[k]}</td><td>${total}</td></tr>`;
      html += row;
    });
    html += '</tbody></table></div></details>';
    html += '<div class="an-poss-note">D/M/A = Defensive/Middle/Attacking third · L/C/R = Left/Central/Right channel · partition: all teams in the current selection.</div>';
    return html;
  }

  // Player spatial analysis: small multiples (top 12 by located count; the
  // located count is printed in every heading — numbers, not rates) plus the
  // full player × zone table.
  function buildSpatialPlayersHtml(view, minSample, resolver) {
    let html = '';
    html += '<div class="stats-section-label">Player spatial — Tagged Event Density (3×3, counts not rates)</div>';
    const PGS = view.playerGrids;
    if (PGS.length === 0) {
      html += '<div class="an-poss-note">No located player events in this selection.</div>';
      return html;
    }
    html += '<div class="an-player-grids">';
    PGS.slice(0, 12).forEach((g) => {
      html += `<div class="an-player-grid"><div class="an-player-head">${escapeHtml(g.partitionLabel)} · ${g.located} located</div>`;
      html += buildSpatialGridSvg(g, { insufficient: g.located < minSample, resolver, clickable: false, showCounts: false });
      html += '</div>';
    });
    html += '</div>';
    if (PGS.length > 12) html += `<div class="an-poss-note">Showing 12 of ${PGS.length} players — full counts in the table below.</div>`;
    html += '<div class="an-table-scroll"><table class="an-table"><thead><tr><th>Player</th>'
      + SHORT_ZONE_KEYS.map((z) => `<th>${z}</th>`).join('') + '<th>Unloc</th><th>Tot</th></tr></thead><tbody>';
    PGS.forEach((g) => {
      let tot = g.unlocatedBucket.counts.events;
      let row = `<tr><td>${escapeHtml(g.partitionLabel)}</td>`;
      g.cells.forEach((c) => { row += `<td>${c.counts.events}</td>`; tot += c.counts.events; });
      row += `<td>${g.unlocatedBucket.counts.events}</td><td>${tot}</td></tr>`;
      html += row;
    });
    html += '</tbody></table></div>';
    html += '<div class="an-poss-note">D/M/A = Defensive/Middle/Attacking third · L/C/R = Left/Central/Right channel. Sub events are not attributed to players spatially (playerOff/playerOn only).</div>';
    return html;
  }

  // Tagged Possession Duration by Zone (M-B10..13 × CT-ZONE under the full
  // M-L2-B4 constraint): UNROUNDED seconds summed by the engine; displayed
  // rounded to 1 decimal; NC-1 basis line always rendered; both team totals
  // reported; never "Possession %".
  function buildDurationGridSvg(P) {
    const cells = P.secondsExact.cells;
    let max = 0;
    cells.forEach((v) => { if (v > max) max = v; });
    let s = '<svg class="an-grid-svg" viewBox="0 0 700 450" preserveAspectRatio="xMidYMid meet" role="img" aria-label="tagged possession seconds by zone">';
    for (let ti = 0; ti < 3; ti++) {
      for (let ci = 0; ci < 3; ci++) {
        const v = cells[ti * 3 + ci];
        const step = densityStep(v, max);
        const x = (ti * 700 / 3).toFixed(2);
        const y = (ci * 450 / 3).toFixed(2);
        const w = (700 / 3).toFixed(2);
        const h = (450 / 3).toFixed(2);
        const fill = step ? ` style="fill:${DENSITY_FILLS[step]};"` : '';
        s += `<rect class="an-dcell" x="${x}" y="${y}" width="${w}" height="${h}"${fill}/>`;
      }
    }
    s += ZONE_LINES_SVG;
    s += pitchMarkingsSvg();
    for (let ti = 0; ti < 3; ti++) {
      for (let ci = 0; ci < 3; ci++) {
        const v = cells[ti * 3 + ci];
        if (!(v > 0)) continue;
        const cx = (ti * 700 / 3 + 700 / 6).toFixed(2);
        const cy = (ci * 450 / 3 + 450 / 6).toFixed(2);
        s += `<text class="an-dcount" x="${cx}" y="${cy}">${anRound1(v)}</text>`;
      }
    }
    s += '</svg>';
    return s;
  }

  function buildSpatialPossessionHtml(view, SP) {
    const D = view.possessionDurationByZone;
    let html = '';
    html += '<div class="stats-section-label">Tagged Possession Duration by Zone (recorded interval tags only)</div>';
    const hasIntervals = (D.our.locatedIntervals + D.our.unlocatedIntervals
      + D.opponent.locatedIntervals + D.opponent.unlocatedIntervals
      + D.unattributed.locatedIntervals + D.unattributed.unlocatedIntervals) > 0;
    if (!hasIntervals) {
      html += '<div class="an-poss-note">No tagged Possession intervals in this selection.</div>';
      return html;
    }
    html += `<div class="an-poss-note">${escapeHtml(D.basis)}.</div>`;
    html += `<div class="an-poss-limit">${escapeHtml(SP.limitations[1])}</div>`;
    [['our', 'Us'], ['opponent', 'Opponent']].forEach(([part, label]) => {
      const P = D[part];
      html += `<div class="an-grid-wrap"><div class="an-grid-head">${label} — tagged seconds by zone · ${P.locatedIntervals} located interval${P.locatedIntervals === 1 ? '' : 's'}</div>`;
      if (P.locatedIntervals > 0) {
        html += buildDurationGridSvg(P);
      } else {
        html += `<div class="an-grid-insufficient">No located Possession intervals for ${label.toLowerCase()} in this selection.</div>`;
      }
      html += `<div class="an-unloc-strip">Tagged total: ${anRound1(P.totalSecondsExact)}s${P.unlocatedIntervals > 0 ? ` · unlocated ${P.unlocatedIntervals} interval(s), ${anRound1(P.secondsExact.unlocated)}s not shown on the pitch` : ''}</div>`;
      html += '</div>';
    });
    const U = D.unattributed;
    if (U.locatedIntervals + U.unlocatedIntervals > 0) {
      html += `<div class="an-poss-note">Unattributed intervals: ${U.locatedIntervals + U.unlocatedIntervals} (${anRound1(U.totalSecondsExact)}s) — excluded from the team grids above.</div>`;
    }
    return html;
  }

  function buildSpatialHtml(A, view, resolver, trace) {
    const SP = A.spatial;
    const C = view.completeness;
    const minSample = SP.params.minSampleForDensity;
    let html = '';

    // Completeness (unlocated events are reported, never discarded) + the
    // standing limitation and orientation notes.
    const shareTxt = C.locatedShare.value === null ? '—' : `${C.locatedShare.value}%`;
    html += `<div class="an-sp-summary">Total tagged events: ${C.total} · Located: ${C.located} (${shareTxt}) · Unlocated: ${C.unlocated}</div>`;
    html += `<div class="an-poss-limit">${escapeHtml(SP.limitations[0])}</div>`;
    html += `<div class="an-poss-note">${escapeHtml(SP.limitations[2])}</div>`;
    if (C.outOfRange > 0) {
      html += `<div class="an-poss-note">${C.outOfRange} located event(s) have coordinates outside [0,1] — clamped into the nearest zone for binning and flagged (SP-X1).</div>`;
    }

    // Spatial gates (advisories — displayed, never silently resolved).
    const X1 = SP.gates['SP-X1'];
    const x1Warn = X1.labelsBelowShare.length > 0 || X1.locationOutOfRange > 0 || X1.invalidLocation > 0;
    const X2 = SP.gates['SP-X2'];
    html += '<div class="an-gates">';
    html += `<div class="an-gate-row">SP-X1 location completeness: <span class="${x1Warn ? 'an-flag-warn' : 'an-flag-ok'}">${C.located}/${C.total} located (${shareTxt})</span>`
      + (X1.labelsBelowShare.length ? ` <span class="an-excl">(${X1.labelsBelowShare.map((l) => `${escapeHtml(l.label)} ${l.share}%`).join(', ')} below 50%)</span>` : '')
      + (X1.locationOutOfRange ? ` <span class="an-excl">· out-of-range ${X1.locationOutOfRange}</span>` : '')
      + (X1.invalidLocation ? ` <span class="an-excl">· invalid ${X1.invalidLocation}</span>` : '')
      + '</div>';
    html += `<div class="an-gate-row">SP-X2 foul Zone-qualifier vs location disagreements: ${X2.foulZoneQualifierMismatches}${X2.foulZoneQualifierMismatches > 0 ? ' <span class="an-excl">(independent claims — spatial metrics use location; reported, not resolved)</span>' : ''}</div>`;
    html += '</div>';

    // Filter bar + suppression/honesty notes.
    html += buildSpatialFilterBar(A, view);
    if (view.stateFilterSuppressed) {
      html += '<div class="an-poss-note">Score-state filter suppressed: score reconciliation MISMATCH (X1).</div>';
    }
    html += '<div class="an-poss-note">Phase filter: not available — the event model has no phase field; use Event / Team / Period / Score state / Sequence / Player.</div>';

    // Density grids (Us + Opponent comparison, or the focused selection).
    view.grids.forEach((g) => { html += buildSpatialGridBlock(g, minSample, resolver, trace); });
    if (view.unattributedLocated > 0 && view.filters.team === '__all__' && view.filters.player === '__all__') {
      html += `<div class="an-poss-note">${view.unattributedLocated} located event(s) have no team attributed — included in the tables, not drawn as a team grid.</div>`;
    }

    // Numeric tables, player section, possession duration.
    html += buildSpatialTables(A, view);
    html += buildSpatialPlayersHtml(view, minSample, resolver);
    html += buildSpatialPossessionHtml(view, SP);
    return html;
  }


  function fmtEnv(env, suffix) {
    // Renders a metric result envelope { value, num?, den?, excluded? }.
    if (!env || env.value === null || env.value === undefined) return '—';
    let out = String(env.value);
    if (suffix) out += suffix;
    if (typeof env.num === 'number' && typeof env.den === 'number' && env.den > 0) {
      out += ` <span class="an-numden">(${env.num}/${env.den})</span>`;
    }
    const exKeys = env.excluded ? Object.keys(env.excluded).filter((k) => env.excluded[k] > 0) : [];
    if (exKeys.length) {
      out += ` <span class="an-excl">· excl. ${exKeys.map((k) => `${k} ${env.excluded[k]}`).join(', ')}</span>`;
    }
    return out;
  }

  function fmtPct(env) { return fmtEnv(env, '%'); }

  function fmtSecs(v) {
    if (v === null || v === undefined) return '—';
    if (typeof v === 'number') return `${v}s`;
    return String(v);
  }

  function anTeamRow(label, ourHtml, oppHtml) {
    return `<tr><td>${escapeHtml(label)}</td><td class="an-our">${ourHtml}</td><td class="an-opp">${oppHtml}</td></tr>`;
  }

  // R1: helper for the Level-1 outcome rows — renders one applicable
  // label's outcome summary pair (counts + success rate) as T1 table rows,
  // using the same anTeamRow/envelope access pattern as every other row.
  // Null rates render as an em dash (pct1 already returns null for a zero
  // denominator — no qualified outcomes => rate null, never 0).
  function outcomeTeamRows(OC, label, outcomeDisplay) {
    const o = OC.our[label], p = OC.opponent[label];
    const w = outcomeDisplay[label].SUCCESS.toLowerCase();
    const l = outcomeDisplay[label].FAILURE.toLowerCase();
    return [
      [`${label} outcome (${w} / ${l} / unknown)`,
        `${o.successCount.value} / ${o.failureCount.value} / ${o.unknownOutcomeCount.value}`,
        `${p.successCount.value} / ${p.failureCount.value} / ${p.unknownOutcomeCount.value}`],
      [`${label} success rate`,
        o.successRate.value === null ? '—' : o.successRate.value + '%',
        p.successRate.value === null ? '—' : p.successRate.value + '%']
    ];
  }

  function buildAnalyticsHtml(A, outcomeDisplay) {
    const S = A.matchSummary;
    const L1 = A.level1;
    const L2 = A.level2;
    let html = '';

    // --- Header: match + score reconciliation -----------------------------
    const metaParts = [];
    if (S.competition) metaParts.push(escapeHtml(S.competition));
    if (S.homeAway) metaParts.push(S.homeAway === 'home' ? 'Home' : S.homeAway === 'away' ? 'Away' : 'Neutral');
    if (S.opponent) metaParts.push(`vs ${escapeHtml(S.opponent)}`);
    if (S.date) metaParts.push(escapeHtml(S.date));
    if (S.formation) metaParts.push(escapeHtml(S.formation));
    html += `<div class="an-head">`;
    html += `<div class="an-title">Match analytics</div>`;
    html += `<div class="an-meta">${metaParts.length ? metaParts.join(' · ') : 'No match details set'}</div>`;
    const sc = S.score;
    html += `<div class="an-score">${sc.chain.for}–${sc.chain.against} <span class="an-numden">(goal chain, ${sc.chain.attributedGoals} attributed)</span></div>`;
    html += `</div>`;

    // --- Data quality gates (X-group) --------------------------------------
    const G = A.gates;
    const x1Cls = sc.reconciliation === 'MISMATCH' ? 'an-flag-bad' : (sc.reconciliation === 'MATCH' ? 'an-flag-ok' : 'an-flag-warn');
    const gateRows = [
      `X1 score reconciliation: <span class="${x1Cls}">${sc.reconciliation}</span>`
      + (sc.manual ? ` (manual ${sc.manual.for}–${sc.manual.against})` : ' (manual score not set)'),
      `X2 unattributed events: ${G.X2_unattributedEvents.total}`
      + (G.X2_unattributedEvents.total > 0 ? ` <span class="an-excl">(${Object.entries(G.X2_unattributedEvents.byLabel).map(([l, n]) => `${escapeHtml(l)} ${n}`).join(', ')})</span>` : ''),
      `X4 press consistency: ${G.X4_pressConsistency.our.flag || G.X4_pressConsistency.opponent.flag ? '<span class="an-flag-bad">FLAGGED (Press Wins &gt; Presses)</span>' : 'ok'}`,
      `X5 goal/shot co-tag: ${G.X5_goalShotCoTag.our.flag || G.X5_goalShotCoTag.opponent.flag ? '<span class="an-flag-bad">FLAGGED (Goals &gt; Shots)</span>' : 'ok'}`
    ];
    const x3bad = A.gates.X3_completeness.filter((c) => c.share !== null && c.share < 100);
    gateRows.push(`X3 completeness: ${x3bad.length === 0 ? 'all checked fields complete' : `${x3bad.length} field(s) incomplete`}`);
    const x6dup = G.X6_coTagAdvisory.sameLabel;
    gateRows.push(`X6 co-timing advisory: ${x6dup.length === 0 ? 'no same-label near-duplicates' : `<span class="an-flag-warn">${x6dup.map((d) => `${escapeHtml(d.label)} ×${d.count}`).join(', ')} within 5s — possible double-tags</span>`}`);
    const issues = A.validation.issues;
    gateRows.push(`Validation: ${issues.length === 0 ? 'clean' : `<span class="an-flag-warn">${issues.map((i) => `${escapeHtml(i.code)} ×${i.count}`).join(', ')}</span>`}`);
    html += '<div class="stats-section-label">Data quality gates</div>';
    html += `<div class="an-gates">${gateRows.map((g) => `<div class="an-gate-row">${g}</div>`).join('')}</div>`;

    // --- Match summary ------------------------------------------------------
    html += '<div class="stats-section-label">Match summary (tagged universe)</div>';
    html += '<table class="an-table"><tbody>';
    html += `<tr><td>Events used</td><td class="an-our">${S.totalEvents}</td><td class="an-opp">${S.inPlayEvents} in play · ${S.nonPlayEvents} non-play · ${S.unknownPeriodEvents} unknown period</td></tr>`;
    const stoppageTags = ['1H', '2H', 'ET1', 'ET2'].filter((p) => S.stoppageByPeriod[p]).map((p) => `${p}+`);
    html += `<tr><td>Stoppage events</td><td class="an-our">${S.stoppageEvents}</td><td class="an-opp">${stoppageTags.length ? escapeHtml(stoppageTags.join(', ')) : 'none flagged'}</td></tr>`;
    html += `<tr><td>Located events</td><td class="an-our">${S.locatedEvents}</td><td class="an-opp">${S.totalEvents - S.locatedEvents} unlocated</td></tr>`;
    html += `<tr><td>Periods played</td><td class="an-our">${S.periodsPlayed.length ? S.periodsPlayed.join(', ') : '—'}</td><td class="an-opp">nominal ${S.durationMinutes}′</td></tr>`;
    html += '</tbody></table>';

    // --- Team comparison (Level 1 + Level 2) -------------------------------
    html += '<div class="stats-section-label">Team comparison — Level 1 counts</div>';
    html += '<table class="an-table an-team"><thead><tr><th></th><th class="an-our">Us</th><th class="an-opp">Opponent</th></tr></thead><tbody>';
    const T1 = L1.team;
    const rows1 = [
      ['Goals', T1.our.goals.value, T1.opponent.goals.value],
      ['Own goals', T1.our.ownGoals.value, T1.opponent.ownGoals.value],
      ['Shots', T1.our.shots.value, T1.opponent.shots.value],
      ['Shots on target', T1.our.shotsOnTarget.value, T1.opponent.shotsOnTarget.value],
      ['Shots off target', T1.our.shotsOffTarget.value, T1.opponent.shotsOffTarget.value],
      ['Blocked shots', T1.our.shotsBlocked.value, T1.opponent.shotsBlocked.value],
      ['Shots unknown outcome', T1.our.shotsUnknownOutcome.value, T1.opponent.shotsUnknownOutcome.value],
      ['Chances', T1.our.chances.value, T1.opponent.chances.value],
      ['Big chances', T1.our.bigChances.value, T1.opponent.bigChances.value],
      ['Crosses', T1.our.crosses.value, T1.opponent.crosses.value],
      ['Corners', T1.our.corners.value, T1.opponent.corners.value],
      ['Fouls', T1.our.fouls.value, T1.opponent.fouls.value],
      ['Yellow cards', T1.our.yellowCards.value, T1.opponent.yellowCards.value],
      ['Red cards', T1.our.redCards.value, T1.opponent.redCards.value],
      ['Substitutions', T1.our.substitutions.value, T1.opponent.substitutions.value],
      ['Passes', T1.our.passes.value, T1.opponent.passes.value],
      ['Successful passes', T1.our.successfulPasses.value, T1.opponent.successfulPasses.value],
      ['Passes unknown outcome', T1.our.passesUnknownOutcome.value, T1.opponent.passesUnknownOutcome.value],
      ['Progressive / lateral / backward / long',
        `${T1.our.progressivePasses.value}/${T1.our.lateralPasses.value}/${T1.our.backwardPasses.value}/${T1.our.longPasses.value}`,
        `${T1.opponent.progressivePasses.value}/${T1.opponent.lateralPasses.value}/${T1.opponent.backwardPasses.value}/${T1.opponent.longPasses.value}`],
      ['Passes under pressure', T1.our.passesUnderPressure.value, T1.opponent.passesUnderPressure.value],
      ['Presses', T1.our.presses.value, T1.opponent.presses.value],
      ['Counter-presses', T1.our.counterPresses.value, T1.opponent.counterPresses.value],
      ['Press wins', T1.our.pressWins.value, T1.opponent.pressWins.value],
      ['Interceptions', T1.our.interceptions.value, T1.opponent.interceptions.value],
      ['Recoveries', T1.our.recoveries.value, T1.opponent.recoveries.value],
      ['Turnovers', T1.our.turnovers.value, T1.opponent.turnovers.value],
      ['Duels', T1.our.duels.value, T1.opponent.duels.value],
      ['Positive transitions', T1.our.positiveTransitions.value, T1.opponent.positiveTransitions.value],
      ['Negative transitions', T1.our.negativeTransitions.value, T1.opponent.negativeTransitions.value],
      ['All events', T1.our.events.value, T1.opponent.events.value]
    ];
    // R1: Level-1 outcome summaries — one counts row + one success-rate row
    // per applicable label, inserted directly after that label's existing
    // count row (exactly where comparable event summaries already appear).
    if (L1.outcomes) {
      const OC = L1.outcomes;
      const insertOutcomeAfter = (anchorLabel, label) => {
        const idx = rows1.findIndex((r) => r[0] === anchorLabel);
        if (idx === -1) return;
        rows1.splice(idx + 1, 0, ...outcomeTeamRows(OC, label, outcomeDisplay));
      };
      insertOutcomeAfter('Crosses', 'Cross');
      insertOutcomeAfter('Press wins', 'Press');
      insertOutcomeAfter('Turnovers', 'Turnover');
      insertOutcomeAfter('Duels', 'Duel');
    }
    rows1.forEach((r) => { html += anTeamRow(r[0], String(r[1]), String(r[2])); });
    if (T1.unattributed.events.value > 0) {
      html += `<tr class="an-unattr"><td>Unattributed (no team)</td><td colspan="2">${T1.unattributed.events.value} events — excluded from both columns above</td></tr>`;
    }
    html += '</tbody></table>';

    html += '<div class="stats-section-label">Team comparison — Level 2 derived</div>';
    html += '<table class="an-table an-team"><thead><tr><th></th><th class="an-our">Us</th><th class="an-opp">Opponent</th></tr></thead><tbody>';
    const D = L2.team;
    html += anTeamRow('Shot accuracy (on/(on+off))', fmtPct(D.our.shotAccuracy), fmtPct(D.opponent.shotAccuracy));
    html += anTeamRow('Shot conversion (goals/shots)', fmtPct(D.our.shotConversion), fmtPct(D.opponent.shotConversion));
    html += anTeamRow('Chance conversion (goals/chances)', fmtPct(D.our.chanceConversion), fmtPct(D.opponent.chanceConversion));
    html += anTeamRow('Pass success', fmtPct(D.our.passSuccess), fmtPct(D.opponent.passSuccess));
    html += anTeamRow('Pass success · under pressure', fmtPct(D.our.pressureSplitPassSuccess.underPressure), fmtPct(D.opponent.pressureSplitPassSuccess.underPressure));
    html += anTeamRow('Pass success · free', fmtPct(D.our.pressureSplitPassSuccess.free), fmtPct(D.opponent.pressureSplitPassSuccess.free));
    html += anTeamRow('Ball-winning events (rec+int)', String(D.our.ballWinningEvents.value), String(D.opponent.ballWinningEvents.value));
    html += anTeamRow('Press win ratio', fmtPct(D.our.pressWinRatio), fmtPct(D.opponent.pressWinRatio));
    const psO = D.our.passSubtypeProfile;
    const psP = D.opponent.passSubtypeProfile;
    html += anTeamRow('Pass subtype profile',
      Object.entries(psO.shares).map(([k, v]) => `${k} ${v === null ? '—' : v + '%'}`).join(' · ') + (psO.knownTotal ? '' : ' (no subtype-known passes)'),
      Object.entries(psP.shares).map(([k, v]) => `${k} ${v === null ? '—' : v + '%'}`).join(' · ') + (psP.knownTotal ? '' : ' (no subtype-known passes)'));
    html += anTeamRow('Per-90 (goals · shots · passes)',
      `${D.our.per90.goals.value} · ${D.our.per90.shots.value} · ${D.our.per90.passes.value}`,
      `${D.opponent.per90.goals.value} · ${D.opponent.per90.shots.value} · ${D.opponent.per90.passes.value}`);
    // W2-e (NC-15 — PitchLog-ADVANTAGE-ENGINE-v1.0): numerical-advantage state.
    // The rows1/rows2 renderer calls String() on every cell, so null fields
    // MUST be pre-guarded to '' — never "null" text, never fabricated.
    const ADVB = A.advantage;
    if (ADVB) {
      const advCell = (x) => (x === null || x === undefined ? '' : String(x));
      html += anTeamRow('On pitch (final)', advCell(ADVB.final.our), advCell(ADVB.final.opp));
      html += anTeamRow('Minutes with extra player', advCell(ADVB.minutesByState.ourUp), advCell(ADVB.minutesByState.oppUp));
    }
    html += '</tbody></table>';

    // --- TAGGED POSSESSION block (explicitly named, limitation shown) ------
    const PO = L1.possession.our;
    const PP = L1.possession.opponent;
    const PU = L1.possession.unattributed;
    const share = D.our.taggedPossessionShare;
    const oppShare = D.opponent.taggedPossessionShare;
    html += '<div class="stats-section-label">Tagged possession (recorded intervals only)</div>';
    html += `<div class="an-poss-note">${escapeHtml(share.basis)}.</div>`;
    html += '<table class="an-table an-team"><thead><tr><th></th><th class="an-our">Us</th><th class="an-opp">Opponent</th></tr></thead><tbody>';
    html += anTeamRow('Tagged possession intervals', String(PO.intervals.value), String(PP.intervals.value));
    html += anTeamRow('Tagged possession duration', fmtSecs(PO.totalDuration.value), fmtSecs(PP.totalDuration.value));
    html += anTeamRow('Mean interval duration', fmtEnv(PO.meanDuration, 's'), fmtEnv(PP.meanDuration, 's'));
    const erRow = (dist) => Object.entries(dist.buckets).filter(([, n]) => n > 0).map(([k, n]) => `${escapeHtml(k)} ${n}`).join(' · ')
      + (dist.unknown > 0 ? ` · unknown ${dist.unknown}` : '');
    html += anTeamRow('Ended by', erRow(PO.endReasons) || '—', erRow(PP.endReasons) || '—');
    html += anTeamRow('Tagged Possession Share',
      share.value === null ? `<span class="an-flag-warn">—</span>` : `<strong>${share.value}%</strong>`,
      oppShare.value === null ? `<span class="an-flag-warn">—</span>` : `<strong>${oppShare.value}%</strong>`);
    html += '</tbody></table>';
    if (PU.intervals.value > 0) {
      html += `<div class="an-poss-note">${PU.intervals.value} possession interval(s) (${fmtSecs(PU.totalDuration.value)}) have no team attributed and are excluded from the share.</div>`;
    }
    html += `<div class="an-poss-limit">${escapeHtml(share.limitation)}</div>`;

    // --- Score state --------------------------------------------------------
    const SS = L2.scoreState;
    html += '<div class="stats-section-label">Score state (goal-chain based)</div>';
    if (SS.changes.value === null) {
      html += `<div class="an-poss-limit">Not computed — ${escapeHtml(SS.durationReason || SS.changes.reason || 'insufficient goal data')}.</div>`;
    } else {
      html += '<table class="an-table"><tbody>';
      html += `<tr><td>State changes</td><td class="an-our">${SS.changes.value}</td></tr>`;
      ['WINNING', 'DRAW', 'LOSING'].forEach((k) => {
        html += `<tr><td>Time ${k.toLowerCase()}</td><td class="an-our">${fmtSecs(SS.durationSeconds[k])}</td></tr>`;
      });
      html += '</tbody></table>';
    }

    // --- Transitions (linkage, τ reported) ----------------------------------
    const TR = L2.transitions;
    html += '<div class="stats-section-label">Transitions &amp; linkage (τ reported)</div>';
    html += '<table class="an-table"><tbody>';
    html += `<tr><td>Positive Transition → Shot (≤${TR.transitionToShot.params.tau}s)</td><td class="an-our">${fmtPct(TR.transitionToShot)}</td></tr>`;
    html += `<tr><td>Positive Transition → Chance (≤${TR.transitionToChance.params.tau}s)</td><td class="an-our">${fmtPct(TR.transitionToChance)}</td></tr>`;
    html += `<tr><td>Positive Transition → Goal (≤${TR.transitionToGoal.params.tau}s)</td><td class="an-our">${fmtPct(TR.transitionToGoal)}</td></tr>`;
    html += `<tr><td>Turnover → opponent Shot/Chance (≤${TR.turnoversFollowedByOpponentShotOrChance.params.tau}s)</td><td class="an-our">${fmtPct(TR.turnoversFollowedByOpponentShotOrChance)}</td></tr>`;
    html += '</tbody></table>';

    // --- Level 3 contexts ----------------------------------------------------
    const L3 = A.level3;
    html += '<div class="stats-section-label">By period (Level 3)</div>';
    html += '<table class="an-table"><thead><tr><th>Period</th><th>Events</th><th>Goals</th><th>Shots</th><th>Chances</th><th>Passes</th><th>Turnovers</th></tr></thead><tbody>';
    Object.entries(L3.byPeriod).forEach(([p, b]) => {
      if (b.counts.events === 0) return;
      html += `<tr><td>${escapeHtml(p)}${b.stoppage.events > 0 ? ` <span class="an-excl">(+${b.stoppage.events} stoppage)</span>` : ''}</td><td>${b.counts.events}</td><td>${b.counts.goals}</td><td>${b.counts.shots}</td><td>${b.counts.chances}</td><td>${b.counts.passes}</td><td>${b.counts.turnovers}</td></tr>`;
    });
    html += '</tbody></table>';

    html += '<div class="stats-section-label">By minute bin (period + match seconds)</div>';
    html += '<table class="an-table"><thead><tr><th>Bin</th><th>Events</th><th>Goals</th><th>Shots</th><th>Chances</th><th>Passes</th><th>Turnovers</th></tr></thead><tbody>';
    Object.entries(L3.byMinuteBin).forEach(([bin, b]) => {
      if (b.events === 0) return;
      html += `<tr><td>${escapeHtml(bin)}</td><td>${b.events}</td><td>${b.goals}</td><td>${b.shots}</td><td>${b.chances}</td><td>${b.passes}</td><td>${b.turnovers}</td></tr>`;
    });
    html += '</tbody></table>';

    html += '<div class="stats-section-label">By third (3×3 model)</div>';
    html += '<table class="an-table"><thead><tr><th>Third</th><th>Events</th><th>Goals</th><th>Shots</th><th>Chances</th><th>Passes</th><th>Turnovers</th></tr></thead><tbody>';
    Object.entries(L3.byThird).forEach(([t, b]) => {
      if (b.events === 0) return;
      html += `<tr><td>${escapeHtml(t)}</td><td>${b.events}</td><td>${b.goals}</td><td>${b.shots}</td><td>${b.chances}</td><td>${b.passes}</td><td>${b.turnovers}</td></tr>`;
    });
    html += '</tbody></table>';

    if (L3.byState) {
      html += '<div class="stats-section-label">By score state (before event)</div>';
      html += '<table class="an-table"><thead><tr><th>State</th><th>Events</th><th>Goals</th><th>Shots</th><th>Chances</th><th>Passes</th><th>Turnovers</th></tr></thead><tbody>';
      Object.entries(L3.byState).forEach(([st, b]) => {
        if (b.events === 0) return;
        html += `<tr><td>${escapeHtml(st)}</td><td>${b.events}</td><td>${b.goals}</td><td>${b.shots}</td><td>${b.chances}</td><td>${b.passes}</td><td>${b.turnovers}</td></tr>`;
      });
      html += '</tbody></table>';
    } else {
      html += `<div class="an-poss-limit">Score-state context suppressed: ${escapeHtml(L3.stateSuppressedReason)}.</div>`;
    }

    // --- Spatial (SPATIAL & HEAT-MAP ENGINE V1) -----------------------------
    // Placeholder — filled by renderSpatialSection() immediately after this
    // HTML is mounted (and re-filled on every filter change / live refresh).
    html += '<div class="stats-section-label">Spatial — Tagged Event Density (3×3)</div>';
    html += '<div id="anSpatial"></div>';

    // --- Players -------------------------------------------------------------
    html += '<div class="stats-section-label">Players (counts + ratios, no per-90)</div>';
    const PL = A.players;
    if (PL.list.length === 0) {
      html += '<div class="an-poss-note">No player-attributed events.</div>';
    } else {
      html += `<div class="an-poss-note">${escapeHtml(PL.note)}</div>`;
      html += '<table class="an-table"><thead><tr><th>Player</th><th>Events</th><th>Goals</th><th>Shots</th><th>Passes</th><th>Pass&nbsp;%</th><th>Presses</th><th>Turnovers</th><th>+ / −</th></tr></thead><tbody>';
      PL.list.forEach((p) => {
        const label = p.number ? `${escapeHtml(p.number)} ${escapeHtml(p.name)}` : escapeHtml(p.name);
        html += `<tr><td>${label}${p.appearance ? '' : ' <span class="an-excl">(no appearance)</span>'}</td><td>${p.metrics.events}</td><td>${p.metrics.goals}</td><td>${p.metrics.shots}</td><td>${p.metrics.passes}</td><td>${p.metrics.passSuccess.value === null ? '—' : p.metrics.passSuccess.value + '%'}</td><td>${p.metrics.presses}</td><td>${p.metrics.turnovers}</td><td>${p.metrics.positiveEvents} / ${p.metrics.negativeEvents}</td></tr>`;
      });
      html += '</tbody></table>';
      if (PL.unattributed.events > 0) {
        html += `<div class="an-poss-note">${PL.unattributed.events} events have no player attributed${PL.unattributed.byLabel && Object.keys(PL.unattributed.byLabel).length ? ` (${Object.entries(PL.unattributed.byLabel).map(([l, n]) => `${escapeHtml(l)} ${n}`).join(', ')})` : ''}.</div>`;
      }
    }

    // --- Sequences ------------------------------------------------------------
    const SQ = A.sequences;
    if (SQ.total > 0) {
      html += '<div class="stats-section-label">Sequences (SEQ)</div>';
      html += '<table class="an-table"><tbody>';
      html += `<tr><td>Sequences</td><td class="an-our">${SQ.total}</td><td class="an-opp">${SQ.withTransition} contain a transition marker</td></tr>`;
      html += `<tr><td>Mean events / duration</td><td class="an-our">${SQ.meanEventCount === null ? '—' : SQ.meanEventCount}</td><td class="an-opp">${SQ.meanDurationSeconds === null ? '—' : SQ.meanDurationSeconds + 's'} <span class="an-excl">(${SQ.spanningCount} span periods, excluded from mean)</span></td></tr>`;
      html += '</tbody></table>';
    }

    // --- Protocol notes ---------------------------------------------------------
    html += '<div class="stats-section-label">Method notes</div>';
    html += `<div class="an-protocol">${A.protocol.notes.map((n) => `• ${escapeHtml(n)}`).join('<br>')}</div>`;
    html += `<div class="an-engine">${escapeHtml(A.spec)} · engine v${escapeHtml(A.engine.version)} · deterministic</div>`;

    return html;
  }

  return {
    SPEC: SPEC,
    VERSION: VERSION,
    escapeHtml: escapeHtml,
    pitchMarkingsSvg: pitchMarkingsSvg,
    densityStep: densityStep,
    anRound1: anRound1,
    spatialPlayerName: spatialPlayerName,
    spatialDotMarkup: spatialDotMarkup,
    buildSpatialGridSvg: buildSpatialGridSvg,
    gridMaxCount: gridMaxCount,
    buildTraceRows: buildTraceRows,
    buildSpatialGridBlock: buildSpatialGridBlock,
    buildSpatialFilterBar: buildSpatialFilterBar,
    spatialCountsRow: spatialCountsRow,
    buildSpatialTables: buildSpatialTables,
    buildSpatialPlayersHtml: buildSpatialPlayersHtml,
    buildDurationGridSvg: buildDurationGridSvg,
    buildSpatialPossessionHtml: buildSpatialPossessionHtml,
    buildSpatialHtml: buildSpatialHtml,
    fmtEnv: fmtEnv,
    fmtPct: fmtPct,
    fmtSecs: fmtSecs,
    anTeamRow: anTeamRow,
    outcomeTeamRows: outcomeTeamRows,
    buildAnalyticsHtml: buildAnalyticsHtml,
    DENSITY_FILLS: DENSITY_FILLS,
    DENSITY_LEGEND: DENSITY_LEGEND,
    ZONE_LINES_SVG: ZONE_LINES_SVG,
    SHORT_ZONE_KEYS: SHORT_ZONE_KEYS,
    SP_TABLE_KEYS: SP_TABLE_KEYS,
    SP_TABLE_HEAD: SP_TABLE_HEAD
  };
});
