#!/usr/bin/env node
// =============================================================================
// PitchLog — Event linkage UI wiring check (DM-1b, deferred-metrics era
// stage 2 — the architect hooks). Spec:
// docs/deferred-metrics-specification.md (PitchLog-DEFERRED-METRICS-v1.0 §2,
// §8 — the DM-1b implementation rulings).
//
// Three layers, one law each:
//
//   ELU-P  the by-player projection computePressLinksByPlayer on
//          src/event-link.js (§8.1): per-player sums of live stored links,
//          session-scoped liveness, team-agnostic press side (§7.2), strict
//          ids (§7.3), no mutation, determinism — and consistency with the
//          session totals from computePressLinks (the ONLY counter, §2.3).
//   ELU-C  the season CSV tail columns presses_linked / press_wins_linked
//          (79 → 81, §8.6): per-session liveness via the eventsBySession
//          option (event ids restart every session — a season-wide slice
//          would falsely resolve cross-session ids), season-pooled cells on
//          every row (Stage 8 precedent), null discipline without the
//          option, 81-cell rows everywhere.
//          PIN AMENDMENT (DM-2b, 2026-12-30 — §10.3): the export grew to 82
//          columns (line_breaking_passes); this suite's linked-cell oracles
//          read the two cells at 79–81 and the width pins read 82.
//   ELU-R  the coach-report press section (§8.7): sums of the linked
//          columns, the Press-success-linked ratio from sums, the
//          judgment/measured pair (counter_presses beside presses_linked),
//          the T8 protocol note, the DELIBERATE OMISSION of the
//          tagged-loss-denominated ratios, and legacy 79-column degradation.
//   ELU-W  the renderer wiring over the REAL index.html + engine chain
//          (jsdom): auto-fill at event creation (the four labels, our-team
//          writer gate §7.2), detail-panel link display + unlink-only
//          (prohibition 2), linkWindowSec option UI + save/load/reset
//          (§8.4), the match-analytics section (§8.5), engine-absent
//          self-disabling (the K1 law).
//
// Run:  node tests/event-link-ui-check.js   (from the pitchlog root)
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

const srcDir = path.join(__dirname, '..', 'src');
const readSrc = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');

let pass = 0, fail = 0, failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(name + (detail ? ' — ' + detail : '')); }
}
function eq(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(name, a === e, 'actual=' + a + ' expected=' + e);
}

// ---------------------------------------------------------------------------
// Part 1 — ELU-P: computePressLinksByPlayer (the §8.1 by-player projection)
// ---------------------------------------------------------------------------

const EL = require(path.join(srcDir, 'event-link.js'));

ok('ELU-P1.1 EventLink exports computePressLinksByPlayer (§8.1)',
  typeof EL.computePressLinksByPlayer === 'function',
  'got ' + typeof EL.computePressLinksByPlayer);
ok('ELU-P1.2 computePressLinks + resolveAutoLink still exported (DM-1a surface untouched)',
  typeof EL.computePressLinks === 'function' && typeof EL.resolveAutoLink === 'function');

function pev(id, sec, label, playerId, relatedEventId, team, period) {
  return {
    id, time: sec, videoTime: sec, matchTime: sec, matchSeconds: sec,
    officialMinute: Math.ceil(sec / 60), second: Math.floor(sec) % 60,
    period: period || '1H', label, subtype: null, qualifiers: {},
    location: null, playerId: playerId || null, playerOffId: null, playerOnId: null,
    side: (team || 'our') === 'our' ? 'for' : 'against', team: team || 'our',
    sequenceId: null, scoreForBefore: 0, scoreAgainstBefore: 0,
    scoreForAfter: null, scoreAgainstAfter: null, isInterval: false,
    startTime: null, endTime: null, outcome: null,
    relatedEventId: relatedEventId === undefined ? undefined : relatedEventId
  };
}

// Fixture S1: p4 loses (id 7, our); p2 presses (live link) + wins (live);
// p5 presses unlinked; p8 regains with a live link (not in the by-player
// shape — regains are session-level only); one press win unattributed.
const S1 = [
  pev(7, 600, 'Turnover', 'p4'),
  pev(2, 605, 'Press', 'p2', 7),
  pev(3, 610, 'Press Win', 'p2', 7),
  pev(4, 700, 'Press', 'p5', null),
  pev(5, 715, 'Recovery', 'p8', 7),
  pev(6, 720, 'Press Win', null, 7)   // live but unattributed → no player row
];

if (typeof EL.computePressLinksByPlayer === 'function') {
  const BY = EL.computePressLinksByPlayer(S1);

  eq('ELU-P2.1 p2 {pressesLinked:1, pressWinsLinked:1}', BY.p2, { pressesLinked: 1, pressWinsLinked: 1 });
  eq('ELU-P2.2 p5 {pressesLinked:0, pressWinsLinked:0} (measured 0 is honest)', BY.p5, { pressesLinked: 0, pressWinsLinked: 0 });
  ok('ELU-P2.3 p8 has NO row (regains are session-level; the by-player shape is presses/press-wins only, §8.1)',
    !('p8' in BY), 'unexpected p8 row: ' + JSON.stringify(BY.p8));
  ok('ELU-P2.4 unattributed press win has no row', !(undefined in BY) && Object.keys(BY).indexOf(String(undefined)) === -1);

  ok('ELU-P3.1 every row has exactly the two fields (shape law §8.1)',
    Object.keys(BY).every((pid) => {
      const k = Object.keys(BY[pid]).sort().join(',');
      return k === 'pressWinsLinked,pressesLinked';   // 'W' sorts before 'e'
    }), JSON.stringify(BY));
  ok('ELU-P3.2 keys are raw string playerIds only',
    Object.keys(BY).every((pid) => typeof pid === 'string' && pid.length > 0));

  // Dangling + strict ids (§7.3) — team-agnostic press side (§7.2).
  const S2 = [
    pev(1, 100, 'Turnover', 'p4'),
    pev(2, 105, 'Press', 'p2', 99),        // dangling integer id → unlinked
    pev(3, 106, 'Press', 'p2', '1'),       // STRING id → dangling, never coerced
    pev(4, 110, 'Press', 'p3', 1),         // live → p3 row
    pev(5, 111, 'Press Win', 'p3', 1),     // live win
    pev(6, 120, 'Turnover', 'p9', null, 'opponent'), // OPPONENT loss — never a live target
    pev(7, 121, 'Press', 'p6', 6)          // link to the opponent turnover → not live
  ];
  const BY2 = EL.computePressLinksByPlayer(S2);
  eq('ELU-P4.1 dangling integer link → no count (p2)', BY2.p2, { pressesLinked: 0, pressWinsLinked: 0 });
  eq('ELU-P4.2 string id is dangling, never coerced (§7.3) — merged into p2', BY2.p2, { pressesLinked: 0, pressWinsLinked: 0 });
  eq('ELU-P4.3 live link counted (p3)', BY2.p3, { pressesLinked: 1, pressWinsLinked: 1 });
  eq('ELU-P4.4 opponent-team turnover is never a live target (p6)', BY2.p6, { pressesLinked: 0, pressWinsLinked: 0 });

  // Team-agnostic press side: an opponent-team press with a live link still
  // counts (the counter reads stored links; the WRITER gate is the
  // renderer's — §7.2).
  const S3 = [
    pev(1, 100, 'Turnover', 'p4'),
    pev(2, 105, 'Press', 'p2', 1, 'opponent')
  ];
  const BY3 = EL.computePressLinksByPlayer(S3);
  eq('ELU-P5.1 counter is press-side team-agnostic (§7.2 — the writer gate is DM-1b call-site law)', BY3.p2, { pressesLinked: 1, pressWinsLinked: 0 });

  // Purity, determinism, session-scoping.
  const S1clone = JSON.parse(JSON.stringify(S1));
  const BYa = EL.computePressLinksByPlayer(S1);
  ok('ELU-P6.1 input not mutated', JSON.stringify(S1) === JSON.stringify(S1clone));
  ok('ELU-P6.2 deterministic (deep-equal recompute)', JSON.stringify(BYa) === JSON.stringify(BY));
  eq('ELU-P6.3 non-array input → {}', EL.computePressLinksByPlayer(null), {});
  eq('ELU-P6.4 empty list → {}', EL.computePressLinksByPlayer([]), {});

  // Consistency with the ONLY counter: by-player sums ≤ session sums, and a
  // second session with the same ids does NOT leak into the first (event ids
  // restart every session — the §8.1 rationale).
  const sessA = [pev(7, 600, 'Turnover', 'p4'), pev(2, 605, 'Press', 'p2', 7)];
  const sessB = [pev(1, 300, 'Turnover', 'p4'), pev(2, 305, 'Press', 'p2', 7)]; // 7 dangles IN B
  const byA = EL.computePressLinksByPlayer(sessA);
  const byB = EL.computePressLinksByPlayer(sessB);
  eq('ELU-P7.1 liveness is per-call session-scoped (id 7 live in A)', byA.p2, { pressesLinked: 1, pressWinsLinked: 0 });
  eq('ELU-P7.2 id 7 dangles in B — no cross-session leak', byB.p2, { pressesLinked: 0, pressWinsLinked: 0 });
  const tA = EL.computePressLinks(sessA);
  ok('ELU-P7.3 by-player sums consistent with the session counter',
    byA.p2.pressesLinked <= tA.pressesLinked && byA.p2.pressWinsLinked <= tA.pressWinsLinked,
    JSON.stringify({ byA: byA.p2, tA: tA }));
} else {
  ['ELU-P2.1', 'ELU-P2.2', 'ELU-P2.3', 'ELU-P2.4', 'ELU-P3.1', 'ELU-P3.2', 'ELU-P4.1',
    'ELU-P4.2', 'ELU-P4.3', 'ELU-P4.4', 'ELU-P5.1', 'ELU-P6.1', 'ELU-P6.2', 'ELU-P6.3',
    'ELU-P6.4', 'ELU-P7.1', 'ELU-P7.2', 'ELU-P7.3'].forEach((id) => ok(id + ' (module surface missing)', false));
}

// ---------------------------------------------------------------------------
// Shared fixtures for ELU-C / ELU-R — real sessions through the REAL PS core
// (the season-csv-check conventions), then the export + report engines.
// ---------------------------------------------------------------------------

const PSE = require(path.join(srcDir, 'player-season.js'));
const SC = require(path.join(srcDir, 'season-csv.js'));
const SR = require(path.join(srcDir, 'season-report.js'));

const SQUAD = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p8', 'p9', 'p10', 'p11', 'p12', 'p13', 'p14']
  .map((id, i) => ({ id, number: String((i + 1) % 14 || 14), name: 'Player ' + id }));
const XI_TEMPLATE = ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'CM', 'CM', 'RW', 'ST', 'LW'];
const XI_IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p8', 'p10', 'p11', 'p9', 'p13'];

function mkSession(n, date, events) {
  return {
    sourceFile: '/dm1b-' + n + '.json',
    __savedAt: '2026-09-0' + n + 'T20:00:00Z',
    __schemaVersion: 3,
    videoPath: null,
    tags: [],
    events,
    squad: SQUAD,
    matchInfo: {
      competition: 'League', date, opponent: 'Opponent ' + n, venue: 'V',
      homeAway: 'home', ourScore: '1', opponentScore: '0',
      formation: '4-3-3', startingXI: XI_TEMPLATE.map((position, i) => ({ position, playerId: XI_IDS[i] }))
    },
    matchClock: {
      clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false,
      period: 'FT', scoreFor: 1, scoreAgainst: 0, videoSyncOffset: 0,
      selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1
    }
  };
}

// Session A: turnover id 7 (p4); p2 press + press win linked to 7; the p2
// press carries Context=Counter-press (the JUDGMENT half of the pair).
const sessionA = mkSession(1, '2026-08-01', [
  pev(7, 600, 'Turnover', 'p4'),
  Object.assign(pev(2, 605, 'Press', 'p2', 7), { qualifiers: { Context: 'Counter-press' } }),
  pev(3, 610, 'Press Win', 'p2', 7)
]);

// Session B: turnover id 1 (p4); p2 press linked to id 7 — DANGLING in B
// (the cross-session id-collision case); p8 press + press win linked to 1;
// p5 press unlinked (measured 0).
const sessionB = mkSession(2, '2026-08-08', [
  pev(1, 300, 'Turnover', 'p4'),
  pev(2, 305, 'Press', 'p2', 7),
  pev(4, 310, 'Press', 'p8', 1),
  pev(5, 315, 'Press Win', 'p8', 1),
  pev(6, 320, 'Press', 'p5', null)
]);

const SESSIONS = [sessionA, sessionB];
const PS = PSE.computeSeason(JSON.parse(JSON.stringify(SESSIONS)));

// ---------------------------------------------------------------------------
// Part 2 — ELU-C: the season CSV tail (79 → 81, §8.6)
// ---------------------------------------------------------------------------

ok('ELU-C1.1 COLUMNS count is 82 (79 + presses_linked + press_wins_linked + line_breaking_passes — DM-2b amendment, 2026-12-30)',
  SC.COLUMNS.length === 82, 'got ' + SC.COLUMNS.length);
eq('ELU-C1.2 tail column names + order exact (the two linked cells read at 79–81)',
  SC.COLUMNS.slice(79, 81), ['presses_linked', 'press_wins_linked']);

const CSV_WITH = SC.buildSeasonPlayerCsv(PS, { eventsBySession: [sessionA.events, sessionB.events] });
const lines = CSV_WITH.split('\n');
ok('ELU-C2.1 header row has 82 cells (DM-2b amendment, 2026-12-30)', lines[0].split(',').length === 82, 'got ' + lines[0].split(',').length);
ok('ELU-C2.2 every data row has 82 cells',
  lines.slice(1).every((l) => l.split(',').length === 82),
  'row widths: ' + lines.slice(1).map((l) => l.split(',').length).join(','));

function linkedCells(pid) {
  const rows = lines.slice(1).filter((l) => {
    const c = l.split(',');
    return c[0] === 'SEASON_SUMMARY' && c[7] === pid;
  });
  return rows.length === 1 ? rows[0].split(',').slice(79, 81) : null;
}
eq('ELU-C3.1 p2 season cells [1, 1] (A live; B dangling — per-session liveness §8.1)', linkedCells('p2'), ['1', '1']);
eq('ELU-C3.2 p8 season cells [1, 1] (B live)', linkedCells('p8'), ['1', '1']);
eq('ELU-C3.3 p5 season cells [0, 0] (unlinked press — measured 0 is honest)', linkedCells('p5'), ['0', '0']);
eq('ELU-C3.4 p4 season cells [0, 0] (no press-side events)', linkedCells('p4'), ['0', '0']);

// Match rows carry the same season-pooled cells (Stage 8 precedent).
(function () {
  const p2Match = lines.slice(1).filter((l) => {
    const c = l.split(',');
    return c[0] !== 'SEASON_SUMMARY' && c[7] === 'p2';
  });
  ok('ELU-C4.1 p2 has match rows', p2Match.length >= 1, 'got ' + p2Match.length);
  ok('ELU-C4.2 every p2 match row carries the season-pooled cells [1, 1]',
    p2Match.every((l) => l.split(',').slice(79, 81).join(',') === '1,1'));
})();

// Null discipline: without the option the two cells are EMPTY (never 0).
const CSV_NOOPT = SC.buildSeasonPlayerCsv(PS);
(function () {
  const p2Sum = CSV_NOOPT.split('\n').slice(1).filter((l) => {
    const c = l.split(',');
    return c[0] === 'SEASON_SUMMARY' && c[7] === 'p2';
  });
  ok('ELU-C5.1 without eventsBySession the two cells are EMPTY (null discipline)',
    p2Sum.length === 1 && p2Sum[0].split(',').slice(79, 81).join(',') === ',',
    'got ' + (p2Sum[0] ? p2Sum[0].split(',').slice(79, 81).join(',') : 'n/a'));
})();

// Determinism + immutability (the standing export laws).
const PS_SNAP = JSON.stringify(PS);
ok('ELU-C6.1 deterministic (byte-identical recompute)',
  CSV_WITH === SC.buildSeasonPlayerCsv(PS, { eventsBySession: [sessionA.events, sessionB.events] }));
ok('ELU-C6.2 PS consumed read-only (deep-unchanged)', JSON.stringify(PS) === PS_SNAP);

// The export feeds the report: aggregate over the REAL CSV text.
const agg = SR.aggregate(SR.parseSeasonCsv(CSV_WITH));

// ---------------------------------------------------------------------------
// Part 3 — ELU-R: the coach-report press section (§8.7)
// ---------------------------------------------------------------------------

ok('ELU-R1.1 team.presses_linked summed over SEASON_SUMMARY rows', agg.team.presses_linked === 2,
  'got ' + agg.team.presses_linked);
ok('ELU-R1.2 team.press_wins_linked summed', agg.team.press_wins_linked === 2,
  'got ' + agg.team.press_wins_linked);
ok('ELU-R1.3 per-player linked cells parsed (p2)', agg.players.find((p) => p.id === 'p2').presses_linked === 1);
ok('ELU-R1.4 hasLinks flag true on the 82-column export', agg.hasLinks === true);

const html = SR.renderReport(agg, { team: 'TEST', season: '26/27' });
ok('ELU-R2.1 the press section heading renders', html.indexOf('Press &amp; counter-press — linked') !== -1);
ok('ELU-R2.2 the T8 protocol note renders (tag every loss as Turnover + the T8 context count)',
  html.indexOf('protocol T8') !== -1 && html.indexOf('tagged-loss context') !== -1 && html.indexOf('Turnovers by exported players') !== -1);
ok('ELU-R2.3 Press success — linked computed from sums (2/2 → 100%)',
  /100%/.test(html), 'no 100% cell found');
ok('ELU-R2.4 the universe label names the linked universe',
  html.indexOf('of presses linked to a tagged loss') !== -1);
ok('ELU-R2.5 the judgment/measured pair both surface (counter_presses 1 beside presses_linked 2)',
  html.indexOf('counter-press') !== -1 && /Context=Counter-press/.test(html));
ok('ELU-R3.1 the tagged-loss-denominated ratios are DELIBERATELY OMITTED (§8.7 — unexported denominator: no percentage is ever computed for them)',
  !/(Counter-press engagement|Regain-after-loss)[^<]*%/.test(html));
ok('ELU-R3.2 the omission is stated (the report\u2019s own law)',
  /deliberately omitted/.test(html));

// Legacy 79-column export: drop the two tail cells from every line INCLUDING
// the header (an old file's header ends at situation_untagged).
const legacy = lines.map((l) => l.split(',').slice(0, 79).join(',')).join('\n');
const aggLegacy = SR.aggregate(SR.parseSeasonCsv(legacy));
ok('ELU-R4.1 legacy 79-column export parses (prefix tolerance)', aggLegacy.matches.length === 2);
ok('ELU-R4.2 hasLinks false on the legacy export', aggLegacy.hasLinks === false);
ok('ELU-R4.3 the section degrades honestly (re-export note, the set-piece pattern)',
  /re-export from the Season view/.test(SR.renderReport(aggLegacy, { team: 'TEST' })));

// ---------------------------------------------------------------------------
// Part 4 — ELU-W: renderer wiring over the real index.html (jsdom)
// ---------------------------------------------------------------------------

const jsdomDir = process.env.JSDOM_PATH
  ? process.env.JSDOM_PATH
  : path.join(__dirname, '.jsdom-scratch', 'node_modules');
let JSDOM;
try {
  JSDOM = require(path.join(jsdomDir, 'jsdom')).JSDOM;
} catch (e) {
  console.error('jsdom not found in ' + jsdomDir);
  console.error('Install it with:  cd tests/.jsdom-scratch && npm install jsdom');
  process.exit(2);
}

const htmlDoc = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf-8');
// The MS-W1 chain order: event-link.js AFTER season-report.js, BEFORE
// shot-map.js (the DM-1a slot amendment — pinned here again from the wiring
// side because this suite exercises the link surfaces end-to-end).
const sources = ['integrity.js', 'roster.js', 'analytics.js', 'player-season.js', 'recent-form.js',
  'pass-endlocation.js', 'duel-metrics.js', 'season-csv.js', 'season-report.js', 'event-link.js',
  'shot-map.js', 'opponent-scout.js', 'tag-core.js', 'analytics-view.js', 'season-view.js', // W2-f.3 §19 delta: before renderer.js
  'renderer.js'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function clickOn(win, el) { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })); }

function baseStub(overrides) {
  return Object.assign({
    openVideo: async () => null,
    saveSession: async () => ({ canceled: true }),
    exportCsv: async () => ({ canceled: true }),
    exportReportHtml: async () => ({ canceled: true }),
    exportClipPlaylist: async () => ({ canceled: true }),
    loadSession: async () => null,
    loadMultipleSessions: async () => [],
    loadSquad: async () => [],
    saveSquad: async () => true,
    detachVideo: async () => true,
    reattachVideo: async () => true,
    sendVideoCommand: () => {},
    onVideoState: () => {},
    onVideoClosed: () => {},
    autosaveRead: async () => null,
    autosaveWrite: async () => ({ ok: true }),
    autosaveDelete: async () => ({ ok: true }),
    autosaveFlushSync: () => ({ ok: true }),
    onCloseRequested: () => {},
    onAutosaveFlushRequested: () => {},
    closeProceed: () => {}
  }, overrides || {});
}

let savedPayload = null;
async function boot(loadData, omitSource) {
  savedPayload = null;
  const dom = new JSDOM(htmlDoc, { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
  const win = dom.window;
  win.matchtag = baseStub({
    loadSession: async () => loadData ? JSON.parse(JSON.stringify(loadData)) : null,
    saveSession: async (data) => { savedPayload = JSON.parse(JSON.stringify(data)); return { canceled: false, path: '/saved.json' }; }
  });
  sources.filter((f) => f !== omitSource).forEach((f) => win.eval(readSrc(f)));
  await sleep(250);
  return { dom, win, doc: win.document };
}

function tagButton(doc, label) {
  const btns = doc.querySelectorAll('#tagButtons .tag-btn');
  for (const b of btns) {
    const span = b.querySelector('span');
    if (span && span.textContent === label) return b;
  }
  return null;
}
function tagIt(win, doc, label) {
  const btn = tagButton(doc, label);
  if (!btn) throw new Error('tag button not found: ' + label);
  clickOn(win, btn);
}

// Deterministic timeline: Start then immediately Pause → clock frozen at a
// sub-second base; every tagged event gets matchSeconds 0 in 1H.
function freezeClockAt1H(win, doc) {
  clickOn(win, doc.getElementById('btnClockStart'));
  clickOn(win, doc.getElementById('btnClockPause'));
}
function eventsOf(label) {
  return (savedPayload && Array.isArray(savedPayload.events) ? savedPayload.events : []).filter((e) => e.label === label);
}
async function captureSave(win, doc) {
  clickOn(win, doc.getElementById('btnSaveSession'));
  await sleep(80);
  return savedPayload;
}

async function uiChecks() {
  // --- W1: boot + engine present ------------------------------------------
  const B1 = await boot(null, null);
  const { win: w1, doc: d1 } = B1;
  ok('ELU-W1.1 boot clean with the full chain; window.EventLink defined',
    !!w1.EventLink && typeof w1.EventLink.resolveAutoLink === 'function');

  // --- W2: the base case — auto-fill fires on our Press after a Turnover ---
  freezeClockAt1H(w1, d1);
  tagIt(w1, d1, 'Turnover');
  tagIt(w1, d1, 'Press');
  await captureSave(w1, d1);
  const to1 = eventsOf('Turnover')[0];
  const pr1 = eventsOf('Press')[0];
  ok('ELU-W2.1 the Press carries relatedEventId = the Turnover id (auto-fill §2.2)',
    !!(to1 && pr1 && pr1.relatedEventId === to1.id),
    JSON.stringify({ to: to1 && to1.id, pr: pr1 && pr1.relatedEventId }));
  ok('ELU-W2.2 the linked Turnover itself carries NO relatedEventId (losses are link targets, not sources)',
    !!(to1 && to1.relatedEventId === undefined));

  // --- W3: Press Win auto-links too (the four labels share one writer) ----
  tagIt(w1, d1, 'Press Win');
  await captureSave(w1, d1);
  const pw1 = eventsOf('Press Win')[0];
  ok('ELU-W3.1 Press Win auto-links (four labels, one writer §2.2)',
    !!(pw1 && pw1.relatedEventId === to1.id));

  // --- W4: the writer team gate (§7.2) --------------------------------------
  clickOn(w1, d1.getElementById('btnTeamOpponent'));
  tagIt(w1, d1, 'Press');
  await captureSave(w1, d1);
  const oppPress = eventsOf('Press').find((e) => e.team === 'opponent');
  ok('ELU-W4.1 an opponent-team Press is NEVER offered a link (call-site writer gate §7.2)',
    !!(oppPress && oppPress.relatedEventId === undefined),
    JSON.stringify(oppPress && oppPress.relatedEventId));
  clickOn(w1, d1.getElementById('btnTeamOur'));

  // --- W5: the period wall (same session, different period) ----------------
  clickOn(w1, d1.getElementById('btnClockEndHalf'));
  clickOn(w1, d1.getElementById('btnClockNextHalf'));   // 2H, base 45*60
  clickOn(w1, d1.getElementById('btnClockPause'));
  tagIt(w1, d1, 'Recovery');
  await captureSave(w1, d1);
  const rec2h = eventsOf('Recovery')[0];
  ok('ELU-W5.1 a 2H Recovery after a 1H loss is not linked (period wall §2.2)',
    !!(rec2h && rec2h.period === '2H' && rec2h.relatedEventId === undefined),
    JSON.stringify({ period: rec2h && rec2h.period, rid: rec2h && rec2h.relatedEventId }));

  B1.dom.window.close();

  // --- W6: linkWindowSec option UI — 0 disables via Match setup ------------
  const B6 = await boot(null, null);
  const { win: w6, doc: d6 } = B6;
  freezeClockAt1H(w6, d6);
  const setupBtn = d6.getElementById('btnMatchSetup');
  ok('ELU-W6.1 the Match setup modal opens', !!setupBtn, 'btnMatchSetup missing');
  clickOn(w6, setupBtn);
  const linkInput = d6.getElementById('matchLinkWindow');
  ok('ELU-W6.2 the auto-link window input exists (§8.4)', !!linkInput, 'matchLinkWindow missing');
  if (linkInput) {
    linkInput.value = '0';
    clickOn(w6, d6.getElementById('btnSaveMatchSetup'));
    tagIt(w6, d6, 'Turnover');
    tagIt(w6, d6, 'Press');
    await captureSave(w6, d6);
    const p = eventsOf('Press')[0];
    ok('ELU-W6.3 window 0 disables auto-fill entirely (§2.2 option law)',
      !!(p && p.relatedEventId === undefined), JSON.stringify(p && p.relatedEventId));
  } else {
    ok('ELU-W6.3 window 0 disables auto-fill entirely (§2.2 option law)', false, 'input missing');
  }
  B6.dom.window.close();

  // --- W7: loaded session option flows (absent → default 10) ---------------
  const B7 = await boot({
    videoPath: null, tags: [], events: [], squad: [],
    matchInfo: { competition: '', date: '', opponent: '', venue: '', homeAway: 'home', ourScore: '', opponentScore: '', formation: '', startingXI: [] },
    matchClock: { clockStartedAt: null, clockBaseSeconds: 0, clockRunning: false, period: 'PRE_MATCH', scoreFor: 0, scoreAgainst: 0, videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 },
    matchRoster: { our: [], opponent: [] }
  }, null);
  const { win: w7, doc: d7 } = B7;
  clickOn(w7, d7.getElementById('btnLoadSession'));
  await sleep(200);
  ok('ELU-W7.0 the session actually loaded (period display restored from the file)',
    (d7.getElementById('matchPeriodDisplay').textContent || '').indexOf('Pre-match') === 0,
    'got "' + d7.getElementById('matchPeriodDisplay').textContent + '"');
  freezeClockAt1H(w7, d7);
  tagIt(w7, d7, 'Turnover');
  tagIt(w7, d7, 'Interception');
  await captureSave(w7, d7);
  const to7 = eventsOf('Turnover')[0];
  const int7 = eventsOf('Interception')[0];
  ok('ELU-W7.1 a loaded session without linkWindowSec uses the default 10 (absent = default §2.2)',
    !!(to7 && int7 && int7.relatedEventId === to7.id),
    JSON.stringify({ to: to7 && to7.id, rid: int7 && int7.relatedEventId }));
  ok('ELU-W7.2 the save payload carries the session option (top-level §8.4)',
    savedPayload && typeof savedPayload.linkWindowSec === 'number' && savedPayload.linkWindowSec === 10,
    'got ' + (savedPayload && savedPayload.linkWindowSec));
  B7.dom.window.close();

  // --- W7b: loaded linkWindowSec 0 flows into the resolver ------------------
  const B7b = await boot({
    videoPath: null, tags: [], events: [], squad: [],
    linkWindowSec: 0,
    matchInfo: { competition: '', date: '', opponent: '', venue: '', homeAway: 'home', ourScore: '', opponentScore: '', formation: '', startingXI: [] },
    matchClock: { clockStartedAt: null, clockBaseSeconds: 0, clockRunning: false, period: 'PRE_MATCH', scoreFor: 0, scoreAgainst: 0, videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 },
    matchRoster: { our: [], opponent: [] }
  }, null);
  const { win: w7b, doc: d7b } = B7b;
  clickOn(w7b, d7b.getElementById('btnLoadSession'));
  await sleep(200);
  freezeClockAt1H(w7b, d7b);
  tagIt(w7b, d7b, 'Turnover');
  tagIt(w7b, d7b, 'Interception');
  await captureSave(w7b, d7b);
  const int7b = eventsOf('Interception')[0];
  ok('ELU-W7.3 a loaded linkWindowSec: 0 disables auto-fill (the option flows, §8.4)',
    !!(int7b && int7b.relatedEventId === undefined), JSON.stringify(int7b && int7b.relatedEventId));
  B7b.dom.window.close();

  // --- W8/W9/W10: the detail panel — display + unlink-only -----------------
  const B8 = await boot(null, null);
  const { win: w8, doc: d8 } = B8;
  freezeClockAt1H(w8, d8);
  tagIt(w8, d8, 'Turnover');
  tagIt(w8, d8, 'Press');
  const panel8 = d8.getElementById('detailPanel');
  const panelHtml = panel8 ? panel8.innerHTML : '';
  ok('ELU-W8.1 the detail panel shows the Linked to group',
    panelHtml.indexOf('Linked to') !== -1);
  ok('ELU-W8.2 the linked event\u2019s identity shows (label · timecode)',
    panelHtml.indexOf('Turnover ·') !== -1);
  const unlinkBtn = panel8 ? panel8.querySelector('#unlinkEventLink') : null;
  ok('ELU-W8.3 the Unlink chip renders', !!unlinkBtn);
  ok('ELU-W9.1 NO manual entry control exists for the link (prohibition 2)',
    !!unlinkBtn && panel8.querySelectorAll('input,select,textarea').length === 0,
    'inputs found: ' + panel8.querySelectorAll('input,select,textarea').length);
  if (unlinkBtn) {
    clickOn(w8, unlinkBtn);
    await sleep(30);
    await captureSave(w8, d8);
    const pr8 = eventsOf('Press')[0];
    ok('ELU-W9.2 Unlink removes the field (recorded as absence §2.1)',
      !!(pr8 && pr8.relatedEventId === undefined), JSON.stringify(pr8 && pr8.relatedEventId));
    ok('ELU-W9.3 the unlinked Press keeps every other field (label/team intact)',
      !!(pr8 && pr8.label === 'Press' && pr8.team === 'our'));
    ok('ELU-W9.4 the group disappears after unlink', panel8.innerHTML.indexOf('Linked to') === -1);
  } else {
    ['ELU-W9.2', 'ELU-W9.3', 'ELU-W9.4'].forEach((id) => ok(id + ' (no unlink button)', false));
  }
  B8.dom.window.close();

  // --- W11: dangling link display (honest, unlink offered) -----------------
  const B11 = await boot({
    videoPath: null, tags: [], squad: [],
    events: [pev(7, 600, 'Turnover', 'p4'), pev(2, 605, 'Press', 'p2', 999)],
    matchInfo: { competition: '', date: '', opponent: '', venue: '', homeAway: 'home', ourScore: '', opponentScore: '', formation: '', startingXI: [] },
    matchClock: { clockStartedAt: null, clockBaseSeconds: 0, clockRunning: false, period: 'FT', scoreFor: 0, scoreAgainst: 0, videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 3 },
    matchRoster: { our: [], opponent: [] }
  }, null);
  const { win: w11, doc: d11 } = B11;
  clickOn(w11, d11.getElementById('btnLoadSession'));
  await sleep(200);
  // Open the detail panel for the press via the event list's edit button.
  const eventRow = Array.from(d11.querySelectorAll('#eventList .event-row'))
    .find((el) => el.textContent.indexOf('Press') !== -1);
  if (eventRow) {
    clickOn(w11, eventRow.querySelector('.event-edit'));
    await sleep(30);
    const ph = d11.getElementById('detailPanel').innerHTML;
    ok('ELU-W11.1 a dangling link is displayed honestly (not found, stored id shown)',
      ph.indexOf('not found') !== -1 && ph.indexOf('999') !== -1);
    ok('ELU-W11.2 unlink is offered for a dangling link', !!d11.getElementById('unlinkEventLink'));
  } else {
    ok('ELU-W11.1 a dangling link is displayed honestly (event row not found)', false);
    ok('ELU-W11.2 unlink is offered for a dangling link', false);
  }
  B11.dom.window.close();

  // --- W12: the match-analytics press-links section (§8.5) ------------------
  const B12 = await boot(null, null);
  const { win: w12, doc: d12 } = B12;
  freezeClockAt1H(w12, d12);
  tagIt(w12, d12, 'Turnover');
  tagIt(w12, d12, 'Press');
  // Set Context=Counter-press on the press (the judgment half of the pair).
  const ctxChip = Array.from(d12.querySelectorAll('#detailPanel .chip'))
    .find((c) => c.dataset.kind === 'qualifier' && c.dataset.value === 'Counter-press');
  if (ctxChip) clickOn(w12, ctxChip);
  await sleep(30);
  const doneBtn = d12.getElementById('detailPanelDone');
  if (doneBtn) clickOn(w12, doneBtn);
  tagIt(w12, d12, 'Press Win');
  clickOn(w12, d12.getElementById('tabAnalytics'));
  await sleep(120);
  const anHtml = d12.getElementById('analyticsContent').innerHTML;
  ok('ELU-W12.1 the press-links section label renders (measured)',
    anHtml.indexOf('linked (measured)') !== -1);
  ok('ELU-W12.2 the T8 tagged-loss line renders with its count',
    anHtml.indexOf('Tagged losses') !== -1 && anHtml.indexOf('T8') !== -1);
  ok('ELU-W12.3 the universe label names the linked universe',
    anHtml.indexOf('of presses linked to a tagged loss') !== -1);
  ok('ELU-W12.4 the judgment count surfaces beside the linked count (never merged)',
    anHtml.indexOf('Context=Counter-press') !== -1 && anHtml.indexOf('linked presses') !== -1);
  ok('ELU-W12.5 the three linked metric rows render',
    anHtml.indexOf('Press success') !== -1 && anHtml.indexOf('Counter-press engagement') !== -1 && anHtml.indexOf('Regain-after-loss') !== -1);
  ok('ELU-W12.6 Press success — linked computed from the sums (1/1 → 100%)',
    /100%/.test(anHtml));
  ok('ELU-W12.7 the unlinked envelope count renders',
    anHtml.indexOf('unlinked') !== -1);
  B12.dom.window.close();

  // --- W13: engine-absent self-disabling (the K1 law) ----------------------
  const B13 = await boot(null, 'event-link.js');
  const { win: w13, doc: d13 } = B13;
  ok('ELU-W13.1 boot survives without event-link.js (window.EventLink undefined)', !w13.EventLink);
  freezeClockAt1H(w13, d13);
  tagIt(w13, d13, 'Turnover');
  tagIt(w13, d13, 'Press');
  await captureSave(w13, d13);
  const pr13 = eventsOf('Press')[0];
  ok('ELU-W13.2 capture self-disables without the engine (no link offered)',
    !!(pr13 && pr13.relatedEventId === undefined), JSON.stringify(pr13 && pr13.relatedEventId));
  clickOn(w13, d13.getElementById('tabAnalytics'));
  await sleep(120);
  const an13 = d13.getElementById('analyticsContent').innerHTML;
  ok('ELU-W13.3 the analytics section degrades honestly (engine-absent note)',
    an13.indexOf('event-link') !== -1 && an13.indexOf('not loaded') !== -1);
  B13.dom.window.close();
}

uiChecks().then(() => {
  console.log('EVENT-LINK-UI CHECK: ' + pass + '/' + (pass + fail) + ' checks passed');
  if (fail > 0) {
    console.log('FAILED CHECKS:');
    failures.forEach((f) => console.log('  ✗ ' + f));
    process.exit(1);
  }
  process.exit(0);   // the renderer's display interval keeps the loop alive — exit explicitly
}).catch((e) => {
  console.error('EVENT-LINK-UI CHECK: harness error — ' + (e && e.stack || e));
  process.exit(1);
});
