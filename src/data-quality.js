// =============================================================================
// PitchLog — Data-Quality Panel engine (fresh-menu item 3, "data-quality
// panel"). Spec: docs/data-quality-panel-specification.md
// (PitchLog-DATA-QUALITY-PANEL-v1.0).
//
// ONE IMPLEMENTATION LAWS (binding):
//   - Unlocated shots are a PROJECTION of ShotMapEngine.computeShotMap: the
//     module groups the map's OWN dots (our + opponent + unattributed) per
//     session and counts !dot.located per team — never a second shot
//     classifier, never a recomputed zero (a match with no dots says
//     "no shots tagged").
//   - Unlinked presses are EventLink.computePressLinks(events) VERBATIM over
//     ONE session's events (the read-side truth over the STORED
//     relatedEventId — never re-derived, the spec prohibition 1); the module
//     surfaces taggedLosses / pressesLinked / pressesUnlinked as counts
//     only, never a ratio.
//   - Unrecorded lines are LineBreakEngine.computeLineBreaks' own output:
//     the `lines` disclosure (live period → lineX copy) plus the
//     passesNoLineForPeriod tail. Line liveness is the engine's strict law;
//     this module never re-judges it. The counter's null (absent
//     PassEndEngine, the K1 law) IS the dimension's null.
//   - Per-engine honesty: an absent engine nulls its dimension for every
//     match and the render emits the honest absent note — never zeros,
//     never a hidden column. A null dimension is EXCLUDED from its totals
//     (unknown is never summed as zero).
//   - Read-only: sessions, events and engine outputs are never mutated.
//     Deterministic, stateless, pure: no clocks, no randomness, no I/O, no
//     DOM; byte-identical re-renders.
//   - Tallies only — no new metrics, no rates, no coverage percentages. The
//     ONE display conversion is the recorded-lines percentage (0.66 → 66%,
//     the DM-2b convention), applied to the disclosure's stored fractions.
//   - The row label is 'date vs opponent' — the same reading as the shot
//     map's match label (a presentation string; shot-map.js does not export
//     its helper, so the CONVENTION is restated, never a second computation
//     of a number). The row key is the map's matchKey law (sourceFile, or
//     '(unsaved session)'). Rows follow the loaded order.
//   - User data (opponents, dates, file paths) is escaped on every
//     interpolation.
//
// UMD: window.DataQualityEngine in the renderer (loads AFTER player-profile.js
// and BEFORE match-analysis.js — its three dependencies all load before it),
// module.exports in Node (battery). Sessions in, answer out.
// =============================================================================

(function (root, ShotMapEngine, EventLink, LineBreakEngine) {
  'use strict';

  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./shot-map.js'),
      require('./event-link.js'),
      require('./line-break.js'));
    return;
  }
  root.DataQualityEngine = factory(ShotMapEngine, EventLink, LineBreakEngine);
}(typeof self !== 'undefined' ? self : this,
  typeof self !== 'undefined' && self.ShotMapEngine ? self.ShotMapEngine : null,
  typeof self !== 'undefined' && self.EventLink ? self.EventLink : null,
  typeof self !== 'undefined' && self.LineBreakEngine ? self.LineBreakEngine : null));

function factory(ShotMapEngine, EventLink, LineBreakEngine) {
  'use strict';

  var ABSENT_NOTES = {
    shotMap: 'Shot map engine not loaded (src/shot-map.js) — unlocated shots unknown.',
    eventLink: 'Event-link engine not loaded (src/event-link.js) — press links unknown.',
    lineBreak: 'Line-break engine not loaded (src/line-break.js) — recorded lines unknown.'
  };

  function hasEngine(e, fn) {
    return !!e && typeof e === 'object' && typeof e[fn] === 'function';
  }

  // --- escaping (user data: opponents, dates, file paths) ----------------------
  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // The map's matchKey law: the session's file, or the honest unsaved word.
  function keyOf(session) {
    return session && session.sourceFile ? String(session.sourceFile) : '(unsaved session)';
  }

  // The map's match-label convention (presentation only — never a metric).
  function labelOf(session) {
    var mi = session && session.matchInfo ? session.matchInfo : {};
    var date = mi.date || 'unknown date';
    var opp = mi.opponent || 'unknown opponent';
    return date + ' vs ' + opp;
  }

  // The one display conversion (DM-2b convention): stored x-fraction →
  // whole percentage, e.g. 0.66 → 66%.
  function pct(v) {
    return Math.round(v * 100) + '%';
  }

  // --- computeDataQuality -------------------------------------------------------
  // sessions: the SAME array the Season view renders from (read-only).
  // Exactly the spec §3 model; an absent engine nulls its dimension.
  function computeDataQuality(sessions) {
    var list = Array.isArray(sessions) ? sessions : [];
    var engines = {
      shotMap: hasEngine(ShotMapEngine, 'computeShotMap'),
      eventLink: hasEngine(EventLink, 'computePressLinks'),
      lineBreak: hasEngine(LineBreakEngine, 'computeLineBreaks')
    };

    var matches = list.map(function (session) {
      var events = session && Array.isArray(session.events) ? session.events : [];
      var row = { key: keyOf(session), label: labelOf(session) };

      // Unlocated shots — the map's own dots for THIS session (per-session
      // gathering; identity never crosses sessions).
      if (engines.shotMap) {
        var map = ShotMapEngine.computeShotMap([session]);
        var dots = map.our.dots.concat(map.opponent.dots).concat(map.unattributed);
        var unlocated = { our: 0, opponent: 0, unattributed: 0 };
        for (var i = 0; i < dots.length; i++) {
          if (dots[i].located) continue;
          if (dots[i].team === 'our') unlocated.our++;
          else if (dots[i].team === 'opponent') unlocated.opponent++;
          else unlocated.unattributed++;
        }
        row.shots = { tagged: dots.length, unlocated: unlocated };
      } else {
        row.shots = null;
      }

      // Unlinked presses — the one counter, verbatim sums (counts only).
      if (engines.eventLink) {
        var p = EventLink.computePressLinks(events);
        row.presses = {
          taggedLosses: p.taggedLosses,
          pressesLinked: p.pressesLinked,
          pressesUnlinked: p.pressesUnlinked
        };
      } else {
        row.presses = null;
      }

      // Recorded lines — the counter's disclosure + the no-line tail. The
      // counter's null (absent PassEndEngine) IS the dimension's null.
      if (engines.lineBreak) {
        var r = LineBreakEngine.computeLineBreaks(
          events, session && session.opponentLines !== undefined ? session.opponentLines : null);
        if (r === null) {
          row.lines = null;
        } else {
          var periods = Object.keys(r.lines);
          row.lines = {
            recorded: r.lines,           // the read-only copy (live entries only)
            count: periods.length,       // 0 = none recorded (honest)
            unmeasuredPasses: r.passesNoLineForPeriod
          };
        }
      } else {
        row.lines = null;
      }
      return row;
    });

    // Totals: a null dimension (engine absent) is EXCLUDED — unknown is
    // never summed as zero.
    var totals = {
      matches: list.length,
      unlocatedShots: { our: 0, opponent: 0, unattributed: 0, total: 0 },
      presses: { linked: 0, unlinked: 0 },
      lines: { withoutRecorded: 0 }
    };
    matches.forEach(function (m) {
      if (m.shots) {
        totals.unlocatedShots.our += m.shots.unlocated.our;
        totals.unlocatedShots.opponent += m.shots.unlocated.opponent;
        totals.unlocatedShots.unattributed += m.shots.unlocated.unattributed;
        totals.unlocatedShots.total += m.shots.unlocated.our +
          m.shots.unlocated.opponent + m.shots.unlocated.unattributed;
      }
      if (m.presses) {
        totals.presses.linked += m.presses.pressesLinked;
        totals.presses.unlinked += m.presses.pressesUnlinked;
      }
      if (m.lines && m.lines.count === 0) totals.lines.withoutRecorded++;
    });

    return { engines: engines, matches: matches, totals: totals };
  }

  // --- renderDataQualityPanel ----------------------------------------------------
  // App-skin HTML (styles.css classes; NOT the report skin — an in-app view).
  // Honest cells: fixed words for the zero/unavailable states; non-zero
  // team split parts only; counts only; the one percentage conversion for
  // the recorded-lines disclosure.
  function renderDataQualityPanel(model) {
    if (!model) return '';
    if (!Array.isArray(model.matches) || model.matches.length === 0) {
      return '<div class="event-empty">Load one or more match sessions above to see the data-quality view.</div>';
    }

    var absent = [];
    if (!model.engines.shotMap) absent.push(ABSENT_NOTES.shotMap);
    if (!model.engines.eventLink) absent.push(ABSENT_NOTES.eventLink);
    if (!model.engines.lineBreak) absent.push(ABSENT_NOTES.lineBreak);

    function shotsCell(m) {
      if (!m.shots) return '—';
      if (m.shots.tagged === 0) return 'no shots tagged';
      var u = m.shots.unlocated;
      var total = u.our + u.opponent + u.unattributed;
      if (total === 0) return m.shots.tagged + ' tagged · all placed';
      var parts = [];
      if (u.our > 0) parts.push('ours ' + u.our);
      if (u.opponent > 0) parts.push('theirs ' + u.opponent);
      if (u.unattributed > 0) parts.push('unattributed ' + u.unattributed);
      return m.shots.tagged + ' tagged · ' + total + ' not placed' +
        (parts.length ? ' (' + parts.join(' · ') + ')' : '');
    }

    function pressesCell(m) {
      if (!m.presses) return '—';
      var total = m.presses.pressesLinked + m.presses.pressesUnlinked;
      if (total === 0) return 'no Press events tagged';
      if (m.presses.pressesUnlinked === 0) return total + ' Press events · all linked';
      return total + ' Press events · ' + m.presses.pressesLinked +
        ' linked · ' + m.presses.pressesUnlinked + ' unlinked';
    }

    function linesCell(m) {
      if (!m.lines) return '—';
      if (m.lines.count === 0) {
        return 'not recorded' + (m.lines.unmeasuredPasses > 0
          ? ' — ' + m.lines.unmeasuredPasses +
            (m.lines.unmeasuredPasses === 1 ? ' pass' : ' passes') +
            ' could not be measured'
          : '');
      }
      var periods = Object.keys(m.lines.recorded);
      return 'recorded: ' + periods.map(function (p) {
        return p + ' ' + pct(m.lines.recorded[p]);
      }).join(' · ');
    }

    var html = '';
    if (absent.length) {
      html += '<div class="dq-note">' + absent.map(esc).join('<br>') + '</div>';
    }
    html += '<div class="dq-note">What is missing across the loaded matches — counts only, never fixed here.</div>';
    html += '<div class="dq-header-row"><span>Match</span><span>Shots</span><span>Presses</span><span>Lines</span></div>';
    model.matches.forEach(function (m) {
      html += '<div class="dq-match-row">' +
        '<span class="dq-match-label">' + esc(m.label) + '</span>' +
        '<span class="dq-cell dq-shots">' + esc(shotsCell(m)) + '</span>' +
        '<span class="dq-cell dq-presses">' + esc(pressesCell(m)) + '</span>' +
        '<span class="dq-cell dq-lines">' + esc(linesCell(m)) + '</span>' +
        '</div>';
    });

    // Totals strip: non-zero parts only; the all-clean sentence when every
    // dimension is present and clean; unknown dimensions stay with the
    // absent notes above, never a guessed zero.
    var t = model.totals;
    var parts = [];
    if (t.unlocatedShots.total > 0) parts.push(t.unlocatedShots.total +
      (t.unlocatedShots.total === 1 ? ' unlocated shot' : ' unlocated shots'));
    if (t.presses.unlinked > 0) parts.push(t.presses.unlinked +
      (t.presses.unlinked === 1 ? ' unlinked press' : ' unlinked presses'));
    if (t.lines.withoutRecorded > 0) parts.push(t.lines.withoutRecorded + ' of ' +
      t.matches + (t.matches === 1 ? ' match' : ' matches') + ' without a recorded line');
    if (parts.length > 0) {
      html += '<div class="dq-totals">Season totals: ' + esc(parts.join(' · ')) + '</div>';
    } else if (model.engines.shotMap && model.engines.eventLink && model.engines.lineBreak) {
      html += '<div class="dq-totals">No gaps found — every tagged shot is placed, every stored press link resolves, and every loaded match has a recorded opponent line.</div>';
    } else {
      html += '<div class="dq-totals">No gaps found in the present dimensions — see the absent-engine notes above.</div>';
    }
    return html;
  }

  return {
    computeDataQuality: computeDataQuality,
    renderDataQualityPanel: renderDataQualityPanel
  };
}
