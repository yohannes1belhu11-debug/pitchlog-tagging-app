#!/usr/bin/env node
// =============================================================================
// PitchLog — Match-day report engine check (fresh-menu item 2, "match-day
// report"). RED-first then green. Spec:
// docs/match-day-report-specification.md (PitchLog-MATCH-DAY-REPORT-v1.0).
//
// Engine under test: src/match-day-report.js — window.MatchDayReport /
// module.exports (loads AFTER season-report.js and BEFORE event-link.js; the
// parser is SeasonReport.parseSeasonCsv — one parser, never a second; every
// number is a file cell, an additive sum over the SEASON_SUMMARY rows, or a
// tally of exported strings — the coach-report law).
//
// The fixtures build REAL single-match CSVs through the authority pipeline
// (PlayerSeasonEngine.computeSeason([session]) → SeasonCsvEngine.
// buildSeasonPlayerCsv), so the module is tested against the true exporter
// output — never a hand-written CSV for the pipeline oracles.
// =============================================================================

'use strict';

const path = require('path');

const PSE = require(path.join(__dirname, '..', 'src', 'player-season.js'));
const SCE = require(path.join(__dirname, '..', 'src', 'season-csv.js'));
const SR = require(path.join(__dirname, '..', 'src', 'season-report.js'));

// RED-first: the engine may not exist yet — every check then FAILS.
let MDR = null;
try { MDR = require(path.join(__dirname, '..', 'src', 'match-day-report.js')); } catch (e) { MDR = null; }
const MD = MDR || { buildMatchDay: null, renderMatchDayReport: null };

let pass = 0, fail = 0, failures = [];
function ok(label, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(label + (detail ? ' — ' + detail : '')); }
}
function eq(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(label, a === e, 'actual=' + a + ' expected=' + e);
}

// ---------------------------------------------------------------------------
// Fixture builders (conventions mirrored from tests/season-report-ui-check.js)
// ---------------------------------------------------------------------------

const SQUAD = [
  { id: 'p1', number: '1', name: 'G. Tesfaye' },
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p9', number: '9', name: 'S. Bekele' },
  { id: 'p10', number: '10', name: 'D. Bekele' },
  { id: 'p12', number: '12', name: 'S. Chala' }
];
const XI_A = [
  { position: 'GK', playerId: 'p1' },
  { position: 'CM', playerId: 'p8' },
  { position: 'CM', playerId: 'p10' },
  { position: 'ST', playerId: 'p9' }
];

function mkEvent(id, time, period, label, team, playerId, extra) {
  return Object.assign({
    id, time, videoTime: time, matchTime: time, matchSeconds: time,
    officialMinute: Math.ceil(time / 60), second: Math.floor(time) % 60,
    period, label, subtype: null, qualifiers: {}, location: null,
    playerId: playerId || null, playerOffId: null, playerOnId: null,
    side: team === 'our' ? 'for' : (team === 'opponent' ? 'against' : null),
    team: team || null, sequenceId: null,
    scoreForBefore: 0, scoreAgainstBefore: 0,
    scoreForAfter: null, scoreAgainstAfter: null,
    isInterval: false, startTime: null, endTime: null, outcome: null
  }, extra || {});
}

// matchA: XI p1/p8/p10/p9; p12 sub ON for p8 at 62'; D 1-1; hostile opponent
// (user data — escaping is pinned); FT marker; a sub-minute oracle.
function matchA() {
  const events = [
    mkEvent(1, 100, '1H', 'Recovery', 'our', 'p8', { location: { x: 0.2, y: 0.4 } }),
    mkEvent(2, 300, '1H', 'Pass', 'our', 'p10', { qualifiers: { Outcome: 'Successful' }, location: { x: 0.5, y: 0.5 } }),
    mkEvent(3, 1800, '1H', 'Goal', 'our', 'p9', { location: { x: 0.85, y: 0.5 }, scoreForBefore: 0, scoreAgainstBefore: 0, scoreForAfter: 1, scoreAgainstAfter: 0 }),
    mkEvent(4, 3000, '2H', 'Goal', 'opponent', null, { scoreForBefore: 1, scoreAgainstBefore: 0, scoreForAfter: 1, scoreAgainstAfter: 1 }),
    mkEvent(5, 3720, '2H', 'Sub', 'our', 'p8', { playerOnId: 'p12', playerOffId: 'p8' }),
    mkEvent(6, 4000, '2H', 'Shot', 'our', 'p9', { subtype: 'On target', location: { x: 0.9, y: 0.55 } }),
    mkEvent(7, 5400, '2H', 'FT', null, null)
  ];
  return {
    sourceFile: '/m1.json', __savedAt: '2026-01-10T20:00:00Z', __schemaVersion: 3,
    videoPath: null, tags: [], events,
    squad: SQUAD.map((p) => Object.assign({}, p)),
    matchInfo: {
      competition: 'League', date: '2026-01-10', opponent: 'Riverside <FC> "A"', venue: 'V',
      homeAway: 'home', ourScore: '1', opponentScore: '1', formation: '4-3-3', startingXI: XI_A
    },
    matchClock: { clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false, period: 'FT', scoreFor: 1, scoreAgainst: 1, videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 }
  };
}

// matchC: the status-code coverage fixture — p8 SENT OFF (red at 70'), p12
// sub ON at 55' then OFF at 80' (SUB_ON_SUBBED_OFF), p10 squad-listed never
// entering (UNUSED_SUB), NO FT marker (starters read STARTED, not FULL).
function matchC() {
  const events = [
    mkEvent(1, 200, '1H', 'Pass', 'our', 'p9', { qualifiers: { Outcome: 'Successful' } }),
    mkEvent(2, 4200, '2H', 'Sub', 'our', 'p9', { playerOnId: 'p12', playerOffId: 'p9' }),
    mkEvent(3, 4800, '2H', 'Sub', 'our', 'p12', { playerOnId: 'p1', playerOffId: 'p12' }),
    mkEvent(4, 5000, '2H', 'Card', 'our', 'p8', { subtype: 'Red' })
  ];
  return {
    sourceFile: '/m2.json', __savedAt: '2026-01-31T20:00:00Z', __schemaVersion: 3,
    videoPath: null, tags: [], events,
    squad: SQUAD.map((p) => Object.assign({}, p)),
    matchInfo: {
      competition: 'Cup', date: '2026-01-31', opponent: 'City Rovers', venue: 'W',
      homeAway: 'away', ourScore: '0', opponentScore: '2', formation: '4-4-2',
      startingXI: [{ position: 'GK', playerId: 'p1' }, { position: 'CM', playerId: 'p8' }, { position: 'ST', playerId: 'p9' }]
    },
    matchClock: { clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false, period: '2H', scoreFor: 0, scoreAgainst: 2, videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 }
  };
}

// The authority pipeline: PS over the given sessions + the builder with the
// per-session tail opts — EXACTLY what the renderer's shared core does.
function buildCsv(sessions) {
  const PS = PSE.computeSeason(sessions);
  const eventsByPlayer = {};
  sessions.forEach((m) => (m.events || []).forEach((ev) => {
    const pid = ev.playerId;
    if (!pid) return;
    if (!eventsByPlayer[pid]) eventsByPlayer[pid] = [];
    eventsByPlayer[pid].push(ev);
  }));
  return SCE.buildSeasonPlayerCsv(PS, {
    eventsByPlayer,
    eventsBySession: sessions.map((m) => m.events || []),
    linesBySession: sessions.map(() => null)
  });
}

// Preconditions (not module checks): a broken fixture aborts the harness —
// the RED verdict below is about the module, never the fixture.
let CSV_A = '', CSV_C = '', CSV_2 = '', PARSED_A = null;
try {
  CSV_A = buildCsv([matchA()]);
  CSV_C = buildCsv([matchC()]);
  CSV_2 = buildCsv([matchA(), matchC()]);
  PARSED_A = SR.parseSeasonCsv(CSV_A);
} catch (e) {
  console.error('fixture broken: authority pipeline failed — ' + (e && e.message ? e.message : String(e)));
  process.exit(2);
}

// The additive-law oracle inputs: the file's own summary rows (the sums the
// model must reproduce — computed HERE from the real parser, independently
// of the module under test).
const AIDX = PARSED_A.idx;
function cellNum(cells, name) {
  const raw = cells[AIDX[name]];
  if (raw === undefined) return null;
  if (raw === '' || raw === null) return null;
  const v = Number(raw);
  return isFinite(v) ? v : null;
}
const SUM_COLS = ['events_total', 'goals', 'shots', 'passes', 'minutes_est',
  'events_1h', 'events_2h', 'events_et1', 'events_et2',
  'state_winning', 'state_drawing', 'state_losing',
  'located_events', 'unlocated_events', 'zone_dc', 'recoveries'];
const TEAM_ORACLE = {};
SUM_COLS.forEach((c) => {
  TEAM_ORACLE[c] = PARSED_A.summaryRows.reduce((s, cells) => {
    const v = cellNum(cells, c);
    return s + (v === null ? 0 : v);
  }, 0);
});

// The zero-match file (found:false contract): the real header + ONE real
// SEASON_SUMMARY row — parseSeasonCsv demands at least one summary row, and
// a natural pipeline route to zero MATCH rows does not exist, so this pins
// the engine contract on file-shaped input.
const CSV_0 = (function () {
  const lines = CSV_A.split('\n');
  const summaryLine = lines.slice(1).find((l) => l.split(',')[0] === 'SEASON_SUMMARY');
  return lines[0] + '\n' + summaryLine + '\n';
})();

// The edited-row file (status-word mapping contract): matchA with four
// participation_status cells replaced — the mapper is presentation, its
// table is pinned directly on file-shaped input.
const CSV_EDIT = (function () {
  const rows = CSV_A.split('\n').filter(Boolean).map((l) => SR.parseCsvRow(l));
  const statusCol = rows[0].indexOf('participation_status');
  const pidCol = rows[0].indexOf('player_id');
  const repl = { p8: 'WEIRD_CODE', p9: 'UNKNOWN', p10: 'NOT_INVOLVED', p1: 'STARTED' };
  rows.forEach((r, i) => {
    if (i === 0 || r[0] === 'SEASON_SUMMARY') return;
    if (Object.prototype.hasOwnProperty.call(repl, r[pidCol])) r[statusCol] = repl[r[pidCol]];
  });
  return rows.map((r) => r.map((c) => SCE.csvEscape(c)).join(',')).join('\n') + '\n';
})();

// The legacy 74-column file (prefix tolerance): every row sliced to the
// first 74 cells (through 'minutes' — the situation/linked/line-break tails
// absent), re-serialized with the exporter's own escaper.
const CSV_LEGACY = (function () {
  const rows = CSV_A.split('\n').filter(Boolean).map((l) => SR.parseCsvRow(l));
  return rows.map((r) => r.slice(0, 74).map((c) => SCE.csvEscape(c)).join(',')).join('\n') + '\n';
})();

// The model + HTML under test (null-safe on the missing module).
let MODEL = null, HTML = '', MODEL_C = null, HTML_C = '', LEGACY_MODEL = null, LEGACY_HTML = '';
function tryBuild(text) {
  try { return MD.buildMatchDay(text); } catch (e) { return { __thrown: e && e.message ? e.message : String(e) }; }
}
MODEL = tryBuild(CSV_A);
if (MODEL && MODEL.found) {
  try { HTML = MD.renderMatchDayReport(MODEL, { team: 'Test FC' }); } catch (e) { HTML = ''; }
}
MODEL_C = tryBuild(CSV_C);
if (MODEL_C && MODEL_C.found) {
  try { HTML_C = MD.renderMatchDayReport(MODEL_C, {}); } catch (e) { HTML_C = ''; }
}
LEGACY_MODEL = tryBuild(CSV_LEGACY);
if (LEGACY_MODEL && LEGACY_MODEL.found) {
  try { LEGACY_HTML = MD.renderMatchDayReport(LEGACY_MODEL, {}); } catch (e) { LEGACY_HTML = ''; }
}
const MODEL_EDIT = tryBuild(CSV_EDIT);

// Dead-model defaults (the honest-RED law): when the module is absent or
// its output malformed, every accessor below reads undefined and EVERY check
// runs and FAILS — no section skips itself silently on a RED run.
const MODEL_SAFE = (MODEL && MODEL.found) ? MODEL : null;
const MODEL_C_SAFE = (MODEL_C && MODEL_C.found) ? MODEL_C : null;
const LEGACY_SAFE = (LEGACY_MODEL && LEGACY_MODEL.found) ? LEGACY_MODEL : null;
const EDIT_SAFE = (MODEL_EDIT && MODEL_EDIT.found) ? MODEL_EDIT : null;
const M = MODEL_SAFE || { context: {}, players: [], team: {}, dataQuality: {} };
const MC = MODEL_C_SAFE || { context: {}, players: [], team: {}, dataQuality: {} };
const LM = LEGACY_SAFE || { context: {}, players: [], team: {}, dataQuality: {} };
const ME = EDIT_SAFE || { players: [] };

// =============================================================================
(async () => {
  console.log('== Match-day report — engine check ==\n');

  // --- M1: UMD / Node surface ----------------------------------------------
  ok('M1a module loads under Node require', !!MDR);
  ok('M1b exports buildMatchDay + renderMatchDayReport',
    typeof MD.buildMatchDay === 'function' && typeof MD.renderMatchDayReport === 'function');

  // --- M2: found / throw laws -----------------------------------------------
  ok('M2a single-match export → found', !!MODEL && MODEL.found === true);
  const zero = tryBuild(CSV_0);
  ok('M2b zero-match export → found:false with a reason',
    !!zero && zero.found === false && typeof zero.reason === 'string' && zero.reason.length > 0,
    'got ' + JSON.stringify(zero && zero.found));
  const two = tryBuild(CSV_2);
  ok('M2c two-match export → THROWS (never a silent pick)',
    !!MDR && !!two && !!two.__thrown, 'got ' + JSON.stringify(two && two.found));
  ok('M2d the throw lists BOTH match keys found in the file',
    !!MDR && !!two && !!two.__thrown &&
    two.__thrown.indexOf('2026-01-10_vs Riverside <FC> "A"') !== -1 &&
    two.__thrown.indexOf('2026-01-31_vs City Rovers') !== -1,
    'msg=' + JSON.stringify(two && two.__thrown));
  let emptyThrew = false;
  try { MD.buildMatchDay(''); } catch (e) { emptyThrew = true; }
  ok('M2e empty input → the delegated parser error passes through', !!MDR && emptyThrew);
  let garbageThrew = false;
  try { MD.buildMatchDay('not,a,season,csv'); } catch (e) { garbageThrew = true; }
  ok('M2f non-CSV input → the delegated parser error passes through', !!MDR && garbageThrew);

  // --- M3: context (the file's own cells) ------------------------------------
  {
    const c = M.context;
    eq('M3a matchKey is the file\'s own key (hostile name intact)',
      c.matchKey, '2026-01-10_vs Riverside <FC> "A"');
    eq('M3b date', c.date, '2026-01-10');
    eq('M3c opponent (hostile, user data)', c.opponent, 'Riverside <FC> "A"');
    eq('M3d competition', c.competition, 'League');
    eq('M3e homeAway', c.homeAway, 'home');
    eq('M3f outcome parsed from the result cell', c.outcome, 'D');
    eq('M3g goals for', c.gf, 1);
    eq('M3h goals against', c.ga, 1);
    eq('M3i x1Status', c.x1Status, 'MATCH');
    const c2 = MC.context;
    eq('M3j second fixture: outcome L', c2.outcome, 'L');
    eq('M3k second fixture: opponent', c2.opponent, 'City Rovers');
    eq('M3l second fixture: gf', c2.gf, 0);
    eq('M3m second fixture: ga', c2.ga, 2);
  }

  // --- M4: players are file rows, file order, cells verbatim ------------------
  {
    const ids = M.players.map((p) => p.id);
    eq('M4a player rows in FILE order (the exporter\'s, never re-sorted)',
      ids, ['p8', 'p9', 'p10', 'p12', 'p1']);
    eq('M4b player count = the file\'s match rows', M.players.length, 5);
    const p8 = M.players.find((p) => p.id === 'p8') || {};
    eq('M4c p8 status code (file cell)', p8.status, 'STARTED_SUBBED_OFF');
    eq('M4d p8 status word', p8.statusWord, 'Starting XI — subbed off');
    eq('M4e p8 started flag', p8.started, true);
    eq('M4f p8 subbedOff flag', p8.subbedOff, true);
    eq('M4g p8 subbedOffMin (file cell)', p8.subbedOffMin, 62);
    eq('M4h p8 minutesEst (file cell)', p8.minutesEst, 62);
    eq('M4i p8 minutesQuality (file cell)', p8.minutesQuality, 'RELIABLE');
    eq('M4j p8 eventsTotal (file cell)', p8.eventsTotal, 2);
    eq('M4k p8 pass rate: no passes → null (never a guessed 0 rate)', p8.passSuccessPct, null);
    const p10 = M.players.find((p) => p.id === 'p10') || {};
    eq('M4l p10 pass rate exactly as exported', p10.passSuccessPct, 100);
    const p12 = M.players.find((p) => p.id === 'p12') || {};
    eq('M4m p12 status code', p12.status, 'SUB_ON');
    eq('M4n p12 status word', p12.statusWord, 'Substitute on');
    eq('M4o p12 subbedOnMin (file cell)', p12.subbedOnMin, 62);
    eq('M4p p12 minutesEst (62\' → FT)', p12.minutesEst, 28);
    const p1 = M.players.find((p) => p.id === 'p1') || {};
    eq('M4q p1 status word (full match)', p1.statusWord, 'Starting XI — full match');
    ok('M4r name carried for every row',
      M.players.length === 5 && M.players.every((p) => typeof p.name === 'string' && p.name.length > 0));

    // the status-word table (presentation contract; the remaining codes
    // pinned on file-shaped input via the edited rows)
    const w = {};
    ME.players.forEach((p) => { w[p.id] = p.statusWord; });
    eq('M4s STARTED → "Starting XI"', w.p1, 'Starting XI');
    eq('M4t UNKNOWN → "Record incomplete"', w.p9, 'Record incomplete');
    eq('M4u NOT_INVOLVED → "Not involved"', w.p10, 'Not involved');
    eq('M4v unknown code → the raw code verbatim (never a guess)', w.p8, 'WEIRD_CODE');
    // natural codes from matchC (no FT marker, red card, sub on+off, unused)
    const wc = {};
    MC.players.forEach((p) => { wc[p.id] = p; });
    eq('M4w STARTED_SENT_OFF → "Starting XI — sent off"',
      wc.p8 && wc.p8.statusWord, 'Starting XI — sent off');
    eq('M4x SUB_ON_SUBBED_OFF → "Substitute on — subbed off"',
      wc.p12 && wc.p12.statusWord, 'Substitute on — subbed off');
    eq('M4y UNUSED_SUB → "Unused squad"', wc.p10 && wc.p10.statusWord, 'Unused squad');
    eq('M4z starter without an FT marker → "Starting XI" (not FULL)',
      wc.p1 && wc.p1.statusWord, 'Starting XI');
  }

  // --- M5: team totals — the additive law, no drift from the summary rows -----
  {
    SUM_COLS.forEach((c) => {
      eq('M5 ' + c + ': team sum = the summary-row sums (additive law)',
        M.team[c], TEAM_ORACLE[c]);
    });
    eq('M5a team events_total spot oracle', M.team.events_total, 6);
    eq('M5b team goals spot oracle', M.team.goals, 1);
    eq('M5c team minutes_est spot oracle', M.team.minutes_est, 360);
    eq('M5d team zone_dc spot oracle', M.team.zone_dc, 1);
    eq('M5e 82-column file: hasSituation true', M.team.hasSituation, true);
    eq('M5f 82-column file: hasLinks true', M.team.hasLinks, true);
    eq('M5g 82-column file: hasLineBreaks true', M.team.hasLineBreaks, true);
    eq('M5h columns echo the file', M.columns, 82);
  }

  // --- M6: prefix tolerance (the legacy 74-column file) -----------------------
  {
    eq('M6a legacy file parses (found)', LEGACY_MODEL && LEGACY_MODEL.found, true);
    eq('M6b columns echo 74', LM.columns, 74);
    eq('M6c hasSituation false (tail absent)', LM.team.hasSituation, false);
    eq('M6d hasLinks false', LM.team.hasLinks, false);
    eq('M6e hasLineBreaks false', LM.team.hasLineBreaks, false);
    const lp8 = LM.players.find((p) => p.id === 'p8') || {};
    eq('M6f core cells still read (minutes)', lp8.minutesEst, 62);
    eq('M6g missing tail reads null (never 0)', lp8.shotsSetPiece, null);
    ok('M6h legacy render carries the re-export note',
      LEGACY_HTML.indexOf('not in this export') !== -1, LEGACY_HTML.slice(0, 80));
  }

  // --- M7: data quality block -------------------------------------------------
  {
    const dq = M.dataQuality || {};
    eq('M7a minutes-quality mix: all four codes, matchA all RELIABLE',
      dq.minutesQualityMix, { RELIABLE: 5, ESTIMATED: 0, MIXED: 0, UNAVAILABLE: 0 });
    eq('M7b unlocated events total', dq.unlocatedEvents, TEAM_ORACLE.unlocated_events);
    eq('M7c x1 status carried', dq.x1Status, 'MATCH');
    eq('M7d no UNKNOWN-status players in matchA',
      M.players.length === 5 && M.players.filter((p) => p.status === 'UNKNOWN').length === 0, true);
    const dqc = (MC.dataQuality) || {};
    // no FT marker in matchC: the engine codes every playing row ESTIMATED
    // and the unused-squad row UNAVAILABLE (the file's own cells, tallied).
    eq('M7e matchC minutes-quality mix tallied from the file',
      dqc.minutesQualityMix, { RELIABLE: 0, ESTIMATED: 4, MIXED: 0, UNAVAILABLE: 1 });
  }

  // --- M8: determinism + purity ----------------------------------------------
  {
    const again = tryBuild(CSV_A);
    ok('M8a rebuild is deep-equal (purity, no state)',
      !!MODEL_SAFE && JSON.stringify(again) === JSON.stringify(MODEL_SAFE));
    let html2 = '';
    try { html2 = MD.renderMatchDayReport(again, { team: 'Test FC' }); } catch (e) { html2 = ''; }
    ok('M8b render byte-identical on rebuild', HTML !== '' && html2 === HTML);
    ok('M8c no timestamps: no 20xx-…T…:… clock in the HTML',
      HTML !== '' && !/20\d\d-\d\d-\d\dT\d\d:/.test(HTML));
  }

  // --- M9: rendering — self-contained, escaped, honest ------------------------
  {
    ok('M9a doctype first', HTML.slice(0, 15) === '<!DOCTYPE html>');
    ok('M9b team label in the masthead', HTML.indexOf('Test FC — Match-day report') !== -1);
    ok('M9c neutral default label without meta', HTML_C.indexOf('MatchTag — Match-day report') !== -1);
    ok('M9d hostile opponent escaped in the HTML',
      HTML.indexOf('Riverside &lt;FC&gt; &quot;A&quot;') !== -1);
    ok('M9e raw hostile text NEVER appears unescaped',
      HTML !== '' && HTML.indexOf('<FC>') === -1);
    ok('M9f result rendered with the outcome chip class', HTML.indexOf('chip-d') !== -1);
    ok('M9g the score rendered', HTML.indexOf('1 : 1') !== -1);
    ok('M9h every player name present (line-up table)',
      ['M. Ahmed', 'S. Bekele', 'D. Bekele', 'S. Chala', 'G. Tesfaye']
        .every((n) => HTML.indexOf(n) !== -1));
    ok('M9i the status words present', HTML.indexOf('Starting XI — subbed off') !== -1 &&
      HTML.indexOf('Substitute on') !== -1);
    ok('M9j unavailable renders as the em-dash, never 0',
      HTML.indexOf('—') !== -1);
    ok('M9k no NaN / undefined / Infinity', HTML !== '' && !/NaN|undefined|Infinity/.test(HTML));
    ok('M9l no external references / scripts',
      HTML !== '' && !/https?:\/\/|<script|@import/.test(HTML));
    ok('M9m period section present', HTML.indexOf('1H') !== -1 && HTML.indexOf('2H') !== -1);
    ok('M9n game-state section present',
      HTML.indexOf('Winning') !== -1 && HTML.indexOf('Drawing') !== -1 && HTML.indexOf('Losing') !== -1);
    ok('M9o zone section labelled as share of located events',
      HTML.indexOf('located events') !== -1);
    ok('M9p line-breaks line present (column in file)',
      HTML.indexOf('line-breaking passes') !== -1);
    ok('M9q the About footer present', HTML.indexOf('About this report') !== -1);
    ok('M9r matchC render: sent-off + unused words present',
      HTML_C.indexOf('Starting XI — sent off') !== -1 && HTML_C.indexOf('Unused squad') !== -1);
    ok('M9s matchC render: only ONE match in the masthead context (no season merge)',
      HTML_C.indexOf('City Rovers') !== -1 && HTML_C.indexOf('Riverside') === -1);
    let m9t = '__none__';
    try { m9t = MD.renderMatchDayReport(tryBuild(CSV_0), {}); } catch (e) { m9t = '__threw__'; }
    ok('M9t the found:false model renders empty (never a page)', m9t === '');
  }

  // --- report -----------------------------------------------------------------
  console.log('\n' + (pass + fail) + ' checks: ' + pass + ' pass, ' + fail + ' fail');
  if (fail > 0) {
    console.log('\nFAILED:');
    failures.forEach((f) => console.log('  ✗ ' + f));
    process.exit(1);
  }
  console.log('ALL GREEN');
  process.exit(0);
})().catch((e) => {
  console.error('suite crashed: ' + (e && e.stack ? e.stack : String(e)));
  process.exit(1);
});
