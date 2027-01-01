#!/usr/bin/env node
// =============================================================================
// PitchLog — Line-break UI wiring check (DM-2b, deferred-metrics era stage 4 —
// the architect hooks). Spec: docs/deferred-metrics-specification.md
// (PitchLog-DEFERRED-METRICS-v1.0 §3 = PitchLog-OPPONENT-LINE-v1.0, §9 the
// DM-2a ratification record, §10 the DM-2b implementation rulings).
//
// Three layers, one law each — RED-first: every check is gated on the NEW
// surface it pins, so the suite fails 0/N before the hooks land.
//
//   LBU-C  the season CSV tail column line_breaking_passes (81 → 82, §10.3):
//          season-pooled per player on every row (Stage 8 precedent) via
//          window.LineBreakEngine.lineBreaksByPlayer called ONCE PER SESSION
//          with that session's opponentLines (the linesBySession option,
//          parallel to eventsBySession); the §9.1 row law — a measured player
//          is a measured 0, a never-measured player is an EMPTY cell (never
//          zero-filled); null discipline when the engine or either option is
//          absent or the option lengths disagree; 82-cell rows everywhere.
//   LBU-R  the coach-report team line (§10.4): the team sum of the additive
//          column inside the team event profile section, the as-recorded
//          sentence (§3.1), the attributed label, the envelope note, NO
//          squad-table column (the tbl-compact print-fit ceiling), legacy
//          81-column degradation.
//   LBU-W  the renderer wiring over the REAL index.html + engine chain
//          (jsdom): the Match-setup inputs (0–100 shown, fractions stored;
//          blank = not recorded; out-of-range = absent + normalized), the
//          save/autosave/load/autosave-restore plumbing of the top-level
//          session object, the match-analytics section (counts + the
//          as-recorded sentence + the recorded-lines disclosure), and
//          engine-absent self-disabling (the K1 law).
//
// Run:  node tests/line-break-ui-check.js   (from the pitchlog root)
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

const srcDir = path.join(__dirname, '..', 'src');
const readSrc = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');

let pass = 0, fail = 0, failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; if (process.env.LBU_DEBUG) console.log('  PASS: ' + name); }
  else { fail++; failures.push(name + (detail ? ' — ' + detail : '')); }
}
function eq(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(name, a === e, 'actual=' + a + ' expected=' + e);
}

// ---------------------------------------------------------------------------
// Shared fixtures — real sessions through the REAL PS core (the ELU
// conventions), then the export + report engines.
// ---------------------------------------------------------------------------

const PSE = require(path.join(srcDir, 'player-season.js'));
const SC = require(path.join(srcDir, 'season-csv.js'));
const SR = require(path.join(srcDir, 'season-report.js'));

const SQUAD = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p8', 'p10', 'p11', 'p12', 'p13', 'p14']
  .map((id, i) => ({ id, number: String(i + 1), name: 'Player ' + id }));
const XI_TEMPLATE = ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'CM', 'CM', 'RW', 'ST', 'LW'];
const XI_IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p8', 'p10', 'p11', 'p12', 'p13'];

// A full-shaped our-team Pass event (buildEventBase / migration shape). endX
// null → no end point (the missing-point tail); locX null → no start point.
function lev(id, sec, pid, locX, endX, period) {
  return {
    id, time: sec, videoTime: sec, matchTime: sec, matchSeconds: sec,
    officialMinute: Math.ceil(sec / 60), second: Math.floor(sec) % 60,
    period: period || '1H', label: 'Pass', subtype: null, qualifiers: {},
    location: (locX === null || locX === undefined) ? null : { x: locX, y: 0.5 },
    endLocation: (endX === null || endX === undefined) ? null : { x: endX, y: 0.5 },
    playerId: pid === undefined ? null : pid, playerOffId: null, playerOnId: null,
    side: 'for', team: 'our',
    sequenceId: null, scoreForBefore: 0, scoreAgainstBefore: 0,
    scoreForAfter: null, scoreAgainstAfter: null, isInterval: false,
    startTime: null, endTime: null, outcome: null
  };
}

function mkSession(n, date, events, opponentLines) {
  const s = {
    sourceFile: '/dm2b-' + n + '.json',
    __savedAt: '2026-09-0' + n + 'T20:00:00Z',
    __schemaVersion: 9,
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
  if (opponentLines !== undefined) s.opponentLines = opponentLines;
  return s;
}

// Session A (1H line 0.5): p2 breaks; p3 starts beyond (measured 0); p4 has
// no end point (never measured); p5 passes in 2H (no 2H line — never
// measured); one UNATTRIBUTED breaking pass (session total only).
const sessionA = mkSession(1, '2026-08-01', [
  lev(1, 100, 'p2', 0.25, 0.75, '1H'),
  lev(2, 200, 'p3', 0.6, 0.9, '1H'),
  lev(3, 300, 'p4', 0.1, null, '1H'),
  lev(4, 400, 'p5', 0.3, 0.6, '2H'),
  lev(5, 500, undefined, 0.25, 0.75, '1H')
], { '1H': 0.5 });

// Session B (1H + 2H lines 0.4): p2 and p5 break in 2H; p4 still never
// measured (no end point).
const sessionB = mkSession(2, '2026-08-08', [
  lev(1, 100, 'p2', 0.3, 0.6, '2H'),
  lev(2, 200, 'p5', 0.3, 0.6, '2H'),
  lev(3, 300, 'p4', 0.1, null, '1H')
], { '1H': 0.4, '2H': 0.4 });

const SESSIONS = [sessionA, sessionB];
const PS = PSE.computeSeason(JSON.parse(JSON.stringify(SESSIONS)));

// ---------------------------------------------------------------------------
// Part 1 — LBU-C: the season CSV tail (81 → 82, §10.3)
// ---------------------------------------------------------------------------

const has82 = SC.COLUMNS.length === 82 && SC.COLUMNS[81] === 'line_breaking_passes';
ok('LBU-C1.1 COLUMNS count is 82 (81 + line_breaking_passes)',
  has82, 'got ' + SC.COLUMNS.length + ' tail ' + JSON.stringify(SC.COLUMNS.slice(79)));
eq('LBU-C1.2 tail column names + order exact',
  has82 ? SC.COLUMNS.slice(79) : null, ['presses_linked', 'press_wins_linked', 'line_breaking_passes']);

const OPTS = { eventsBySession: [sessionA.events, sessionB.events], linesBySession: [sessionA.opponentLines, sessionB.opponentLines] };
const CSV_WITH = has82 ? SC.buildSeasonPlayerCsv(PS, OPTS) : '';
const lines = CSV_WITH.split('\n');
ok('LBU-C2.1 header row has 82 cells', has82 && lines[0].split(',').length === 82, 'got ' + (lines[0] || '').split(',').length);
ok('LBU-C2.2 every data row has 82 cells',
  has82 && lines.slice(1).every((l) => l.split(',').length === 82),
  'row widths: ' + lines.slice(1).map((l) => l.split(',').length).join(','));

function lbCell(pid) {
  const rows = lines.slice(1).filter((l) => {
    const c = l.split(',');
    return c[0] === 'SEASON_SUMMARY' && c[7] === pid;
  });
  return rows.length === 1 ? rows[0].split(',')[81] : null;
}
eq('LBU-C3.1 p2 season cell 2 (A 1 + B 1 — season-pooled per player)', lbCell('p2'), '2');
eq('LBU-C3.2 p3 season cell 0 (startBeyond only — a measured 0 is honest, §9.1)', lbCell('p3'), '0');
eq('LBU-C3.3 p5 season cell 1 (measured only in B)', lbCell('p5'), '1');
eq('LBU-C3.4 p4 cell EMPTY (passes never measurable — the universe is absent, never zero-filled, §9.1/prohibition 7)', lbCell('p4'), '');
eq('LBU-C3.5 a squad player with no passes at all has an EMPTY cell (never measured)', lbCell('p14'), '');

// Match rows carry the same season-pooled cells (Stage 8 precedent).
(function () {
  const p2Match = lines.slice(1).filter((l) => {
    const c = l.split(',');
    return c[0] !== 'SEASON_SUMMARY' && c[7] === 'p2';
  });
  ok('LBU-C4.1 p2 has match rows', has82 && p2Match.length >= 1, 'got ' + p2Match.length);
  ok('LBU-C4.2 every p2 match row carries the season-pooled cell 2',
    has82 && p2Match.length >= 1 && p2Match.every((l) => l.split(',')[81] === '2'));
})();

// Null discipline: the cell is EMPTY unless the engine AND both options are
// present and aligned (never 0-filled — the null discipline).
function cellsWithout(opts, label) {
  const csv = has82 ? SC.buildSeasonPlayerCsv(PS, opts) : '';
  const row = csv.split('\n').slice(1).find((l) => {
    const c = l.split(',');
    return c[0] === 'SEASON_SUMMARY' && c[7] === 'p2';
  });
  const cell = row ? row.split(',')[81] : 'n/a';
  ok(label, has82 && cell === '', 'got "' + cell + '"');
}
cellsWithout(undefined, 'LBU-C5.1 no options → EMPTY cell');
cellsWithout({ eventsBySession: [sessionA.events, sessionB.events] }, 'LBU-C5.2 eventsBySession without linesBySession → EMPTY cell');
cellsWithout({ linesBySession: [sessionA.opponentLines, sessionB.opponentLines] }, 'LBU-C5.3 linesBySession without eventsBySession → EMPTY cell');
cellsWithout({ eventsBySession: [sessionA.events, sessionB.events], linesBySession: [sessionA.opponentLines] }, 'LBU-C5.4 option lengths disagree → EMPTY cells (alignment is never guessed)');
cellsWithout({ eventsBySession: [sessionA.events, sessionB.events], linesBySession: [null, null] }, 'LBU-C5.5 null lines in every session (nobody measurable anywhere) → EMPTY cells (absent universe — measured zeros only exist where a pass was measured, §9.1)');

// Determinism + immutability (the standing export laws).
const PS_SNAP = JSON.stringify(PS);
ok('LBU-C6.1 deterministic (byte-identical recompute)',
  has82 && CSV_WITH === SC.buildSeasonPlayerCsv(PS, OPTS));
ok('LBU-C6.2 PS consumed read-only (deep-unchanged)', has82 && JSON.stringify(PS) === PS_SNAP);

// The export feeds the report: aggregate over the REAL CSV text.
let agg = null;
if (has82) { try { agg = SR.aggregate(SR.parseSeasonCsv(CSV_WITH)); } catch (e) { agg = null; } }

// ---------------------------------------------------------------------------
// Part 2 — LBU-R: the coach-report team line (§10.4)
// ---------------------------------------------------------------------------

const hasLB = !!(agg && agg.hasLineBreaks === true);
ok('LBU-R1.1 hasLineBreaks flag true on the 82-column export', hasLB,
  'got ' + (agg && agg.hasLineBreaks));
ok('LBU-R1.2 team.line_breaking_passes summed over SEASON_SUMMARY rows (2 + 0 + 1 = 3)',
  hasLB && agg.team.line_breaking_passes === 3, 'got ' + (agg && agg.team.line_breaking_passes));
ok('LBU-R1.3 per-player cell parsed (p2 = 2)',
  hasLB && agg.players.find((p) => p.id === 'p2').line_breaking_passes === 2);

const html = hasLB ? SR.renderReport(agg, { team: 'TEST', season: '26/27' }) : '';
ok('LBU-R2.1 the team event profile section carries the line-break line',
  hasLB && html.indexOf('Line breaks — recorded opponent line') !== -1);
ok('LBU-R2.2 the team count renders (3 line-breaking passes)',
  hasLB && html.indexOf('3 line-breaking passes') !== -1);
ok('LBU-R2.3 the §3.1 as-recorded sentence renders wherever the metric surfaces',
  hasLB && /as recorded for the whole period/.test(html) && /not as it moved/.test(html));
ok('LBU-R2.4 the attributed label names the universe (exported players)',
  hasLB && /attributed to exported players/.test(html));
ok('LBU-R2.5 the envelope note points at the app (counts only in the export)',
  hasLB && /coverage envelope/.test(html) && /export carries counts only/.test(html));
ok('LBU-R2.6 NO squad-table column (the tbl-compact print-fit ceiling stands — no <th> names line breaks)',
  hasLB && !/<th>[^<]*[Ll]ine[- ]break/.test(html));
ok('LBU-R2.7 no ratio is rendered for line breaks (counts only, prohibition 5)',
  hasLB && !/[Ll]ine-breaking passes[^<]*%/.test(html));

// Legacy degradation: an 81-column export (pre-DM-2b) parses with the
// line-break line reading the not-in-export note while the press section
// still renders; a 74-column export degrades on every era tail.
(function () {
  if (!has82) { ['LBU-R3.1', 'LBU-R3.2', 'LBU-R3.3', 'LBU-R3.4', 'LBU-R4.1', 'LBU-R4.2'].forEach((id) => ok(id + ' (82-column export missing)', false)); return; }
  function cutTo(n) {
    const head = lines[0].split(',').slice(0, n).join(',');
    const rows = lines.slice(1).map((l) => SR.parseCsvRow(l).slice(0, n).map(SC.csvEscape).join(','));
    return [head].concat(rows).join('\n');
  }
  let p81 = null, p74 = null;
  try { p81 = SR.parseSeasonCsv(cutTo(81)); } catch (e) { p81 = null; }
  let d81 = null, h81 = '';
  try { d81 = SR.aggregate(p81); h81 = SR.renderReport(d81, {}); } catch (e) { d81 = null; h81 = ''; }
  ok('LBU-R3.1 an 81-column export parses (prefix tolerance)', !!p81 && p81.columns === 81);
  ok('LBU-R3.2 hasLineBreaks false and hasLinks true on the 81-column export',
    !!d81 && d81.hasLineBreaks === false && d81.hasLinks === true);
  ok('LBU-R3.3 the line-break line reads the not-in-export note (re-export hint)',
    /not in this export/.test(h81) && /re-export/.test(h81));
  ok('LBU-R3.4 the press section still renders on the 81-column export (no link to the line-break tail)',
    h81.indexOf('Press &amp; counter-press — linked') !== -1 && h81.indexOf('No linked-press data') === -1);
  try { p74 = SR.parseSeasonCsv(cutTo(74)); } catch (e) { p74 = null; }
  ok('LBU-R4.1 a 74-column export parses', !!p74 && p74.columns === 74);
  let d74 = null;
  try { d74 = SR.aggregate(p74); } catch (e) { d74 = null; }
  ok('LBU-R4.2 every era tail flag false on the 74-column export',
    !!d74 && d74.hasSituation === false && d74.hasLinks === false && d74.hasLineBreaks === false);
})();

// ---------------------------------------------------------------------------
// Part 3 — LBU-W: the renderer wiring over the REAL index.html (jsdom)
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
// The MS-W1 chain: line-break.js immediately after pass-endlocation.js (the
// DM-2a slot) — pinned here from the wiring side.
const sources = ['integrity.js', 'roster.js', 'analytics.js', 'player-season.js', 'recent-form.js',
  'pass-endlocation.js', 'line-break.js', 'duel-metrics.js', 'season-csv.js', 'season-report.js', 'event-link.js',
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
async function boot(loadData, omitSource, autosave) {
  savedPayload = null;
  const dom = new JSDOM(htmlDoc, { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
  const win = dom.window;
  win.matchtag = baseStub({
    loadSession: async () => loadData ? JSON.parse(JSON.stringify(loadData)) : null,
    saveSession: async (data) => { savedPayload = JSON.parse(JSON.stringify(data)); return { canceled: false, path: '/saved.json' }; },
    autosaveRead: async () => (autosave ? JSON.parse(JSON.stringify(autosave)) : null)
  });
  sources.filter((f) => f !== omitSource).forEach((f) => win.eval(readSrc(f)));
  await sleep(250);
  return { dom, win, doc: win.document };
}

async function captureSave(win, doc) {
  clickOn(win, doc.getElementById('btnSaveSession'));
  await sleep(80);
  return savedPayload;
}

const LINE_IDS = ['matchLine1H', 'matchLine2H', 'matchLineET1', 'matchLineET2'];
function lineInputs(doc) { return LINE_IDS.map((id) => doc.getElementById(id)); }
function openSetup(win, doc) { clickOn(win, doc.getElementById('btnMatchSetup')); }
function saveSetup(win, doc) { clickOn(win, doc.getElementById('btnSaveMatchSetup')); }

function loadData(events, opponentLines) {
  const d = {
    videoPath: null, tags: [], events, squad: [],
    matchInfo: { competition: '', date: '', opponent: '', venue: '', homeAway: 'home', ourScore: '', opponentScore: '', formation: '', startingXI: [] },
    matchClock: { clockStartedAt: null, clockBaseSeconds: 0, clockRunning: false, period: 'FT', scoreFor: 0, scoreAgainst: 0, videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 },
    matchRoster: { our: [], opponent: [] }
  };
  if (opponentLines !== undefined) d.opponentLines = opponentLines;
  return d;
}

async function uiChecks() {
  // --- W1: the Match-setup inputs (§10.1) --------------------------------------
  const B1 = await boot(null, null);
  const { win: w1, doc: d1 } = B1;
  const in1 = lineInputs(d1);
  const inputsOk = in1.every((i) => !!i);
  ok('LBU-W1.1 boot clean with the full chain; window.LineBreakEngine defined AND the capture inputs present (the DM-2b hooks)',
    !!w1.LineBreakEngine && typeof w1.LineBreakEngine.computeLineBreaks === 'function' && inputsOk);
  ok('LBU-W1.2 four period inputs exist (1st half / 2nd half / extra time 1 / 2)',
    inputsOk, 'missing: ' + LINE_IDS.filter((id, i) => !in1[i]).join(','));
  const html1 = d1.getElementById('matchSetupModal') ? d1.getElementById('matchSetupModal').innerHTML : '';
  ok('LBU-W1.3 the section label + hint render (0 = our goal, 100 = their goal; as recorded for the whole period)',
    /Opponent line/.test(html1) && /0 = our goal/.test(html1) && /100 = their goal/.test(html1) && /as recorded for the whole period/.test(html1));
  ok('LBU-W1.4 the inputs are 0–100 number inputs',
    inputsOk && in1.every((i) => i.type === 'number' && i.min === '0' && i.max === '100'));

  // --- W2: record two lines → fractions stored (66 → 0.66) --------------------
  if (inputsOk) {
    openSetup(w1, d1);
    d1.getElementById('matchLine1H').value = '66';
    d1.getElementById('matchLine2H').value = '71';
    saveSetup(w1, d1);
    const pl = await captureSave(w1, d1);
    eq('LBU-W2.1 the save payload carries opponentLines as fractions {1H: 0.66, 2H: 0.71}',
      pl && pl.opponentLines, { '1H': 0.66, '2H': 0.71 });
    openSetup(w1, d1);
    ok('LBU-W2.2 reopening mirrors the live state as percentages (66 / 71)',
      d1.getElementById('matchLine1H').value === '66' && d1.getElementById('matchLine2H').value === '71',
      JSON.stringify([d1.getElementById('matchLine1H').value, d1.getElementById('matchLine2H').value]));

    // --- W3: blank = not recorded (the period key is removed) ---------------
    d1.getElementById('matchLine1H').value = '';
    saveSetup(w1, d1);
    const pl3 = await captureSave(w1, d1);
    eq('LBU-W3.1 a blanked input removes the period (last write wins; 2H intact)',
      pl3 && pl3.opponentLines, { '2H': 0.71 });

    // --- W4: out-of-range = absent + the input normalized -------------------
    openSetup(w1, d1);
    d1.getElementById('matchLine2H').value = '150';
    saveSetup(w1, d1);
    const pl4 = await captureSave(w1, d1);
    ok('LBU-W4.1 an out-of-range value (150) records NO line (never clamped, never invented)',
      !!(pl4 && (pl4.opponentLines === null || pl4.opponentLines === undefined || !('2H' in pl4.opponentLines))),
      'got ' + JSON.stringify(pl4 && pl4.opponentLines));
    openSetup(w1, d1);
    ok('LBU-W4.2 the panel shows the live state (the input was cleared, not left at 150)',
      d1.getElementById('matchLine2H').value === '', 'got "' + d1.getElementById('matchLine2H').value + '"');

    // --- W5: every input blank → the object is ABSENT (null) ---------------
    d1.getElementById('matchLine1H').value = '';
    d1.getElementById('matchLine2H').value = '';
    saveSetup(w1, d1);
    const pl5 = await captureSave(w1, d1);
    ok('LBU-W5.1 with every input blank the payload carries opponentLines: null (no coverage — never an empty object)',
      !!(pl5 && pl5.opponentLines === null), 'got ' + JSON.stringify(pl5 && pl5.opponentLines));
  } else {
    ['LBU-W2.1', 'LBU-W2.2', 'LBU-W3.1', 'LBU-W4.1', 'LBU-W4.2', 'LBU-W5.1'].forEach((id) => ok(id + ' (inputs missing)', false));
  }
  B1.dom.window.close();

  // --- W6: the load path (doLoadSession) ---------------------------------------
  const evs6 = [lev(1, 100, 'p2', 0.25, 0.75, '1H'), lev(2, 200, 'p3', 0.6, 0.9, '1H'), lev(3, 300, 'p4', 0.1, null, '1H')];
  const B6 = await boot(loadData(evs6, { '1H': 0.6, '2H': 0.7, 'ET1': 0.55, 'FT': '0.66' }), null);
  const { win: w6, doc: d6 } = B6;
  clickOn(w6, d6.getElementById('btnLoadSession'));
  await sleep(200);
  const in6 = lineInputs(d6);
  const inputs6 = in6.every((i) => !!i);
  if (inputs6) {
    openSetup(w6, d6);
    ok('LBU-W6.1 loaded lines mirror into the inputs (60 / 70 / 55; ET2 blank)',
      d6.getElementById('matchLine1H').value === '60' && d6.getElementById('matchLine2H').value === '70' &&
      d6.getElementById('matchLineET1').value === '55' && d6.getElementById('matchLineET2').value === '',
      JSON.stringify(LINE_IDS.map((id) => d6.getElementById(id).value)));
    saveSetup(w6, d6);
    const pl6 = await captureSave(w6, d6);
    eq('LBU-W6.2 the re-saved object keeps the live lines and drops the dead FT string (the writer\u2019s sanitation; the ladder never dropped it)',
      pl6 && pl6.opponentLines, { '1H': 0.6, '2H': 0.7, 'ET1': 0.55 });
  } else {
    ['LBU-W6.1', 'LBU-W6.2'].forEach((id) => ok(id + ' (inputs missing)', false));
  }
  B6.dom.window.close();

  // --- W7: the autosave payload + the autosave restore path ------------------
  const autos = loadData(evs6, { '1H': 0.4, '2H': 0.45 });
  const B7 = await boot(null, null, autos);
  const { win: w7, doc: d7 } = B7;
  const rec7 = d7.getElementById('btnRecoverAutosave');
  if (rec7) {
    clickOn(w7, rec7);
    await sleep(200);
    const in7 = lineInputs(d7);
    if (in7.every((i) => !!i)) {
      openSetup(w7, d7);
      ok('LBU-W7.1 the autosave restore path recovers opponentLines (40 / 45)',
        d7.getElementById('matchLine1H').value === '40' && d7.getElementById('matchLine2H').value === '45',
        JSON.stringify(LINE_IDS.map((id) => d7.getElementById(id).value)));
    } else {
      ok('LBU-W7.1 the autosave restore path recovers opponentLines (40 / 45)', false, 'inputs missing');
    }
  } else {
    ok('LBU-W7.1 the autosave restore path recovers opponentLines (40 / 45)', false, 'no recovery button');
  }
  B7.dom.window.close();

  // --- W8: the analytics section over loaded events (§10.2) -----------------
  const B8 = await boot(loadData(evs6, { '1H': 0.5, '2H': 0.7 }), null);
  const { win: w8, doc: d8 } = B8;
  clickOn(w8, d8.getElementById('btnLoadSession'));
  await sleep(200);
  clickOn(w8, d8.getElementById('tabAnalytics'));
  await sleep(150);
  const an8 = d8.getElementById('analyticsContent').innerHTML;
  ok('LBU-W8.1 the section label renders (measured)',
    an8.indexOf('Line breaks — recorded opponent line (measured)') !== -1);
  ok('LBU-W8.2 the §3.1 as-recorded sentence renders (not as it moved within the period)',
    /AS RECORDED for the whole period/.test(an8) && /not as it moved within the period/.test(an8));
  ok('LBU-W8.3 the recorded-lines disclosure renders as percentages (1st half 50% · 2nd half 70%)',
    /Measured against: 1st half 50% · 2nd half 70%/.test(an8));
  ok('LBU-W8.4 the count row renders the breaking count (1) from the engine',
    an8.indexOf('Line-breaking passes (measured)') !== -1 && /an-our">1</.test(an8));
  // PIN AMENDMENT (DM-2b wording fix, 2026-12-30 — spec §10.7): the missing-point tail's
  // DISPLAY label is "tagged events without both points" (the counting and the module
  // field passesMissingAPoint unchanged — the label-agnostic universe law stands).
  ok('LBU-W8.5 the envelope renders the disjoint sums (both points 2 = measured 2 + no-line 0 · tagged events without both points 1 · started beyond 1)',
    /passes with both points 2/.test(an8) && /tagged events without both points 1/.test(an8) && /started beyond the line 1/.test(an8) && /without a recorded line 0/.test(an8));
  ok('LBU-W8.6 ours-only label renders (our passes against their line)',
    /Our passes against the opponent/.test(an8));
  ok('LBU-W8.7 no ratio is rendered for the line-break count (counts only, prohibition 5)',
    an8.indexOf('Line breaks — recorded opponent line (measured)') !== -1 && !/Line-breaking passes \(measured\)[^<]*<[^>]*>[^<]*%/.test(an8));
  B8.dom.window.close();

  // --- W9: zero coverage (no lines recorded) — honest, never hidden ----------
  const B9 = await boot(loadData(evs6), null);
  const { win: w9, doc: d9 } = B9;
  clickOn(w9, d9.getElementById('btnLoadSession'));
  await sleep(200);
  clickOn(w9, d9.getElementById('tabAnalytics'));
  await sleep(150);
  const an9 = d9.getElementById('analyticsContent').innerHTML;
  ok('LBU-W9.1 the section still renders with no lines (honest zero coverage, never hidden — P4)',
    an9.indexOf('Line breaks — recorded opponent line (measured)') !== -1);
  ok('LBU-W9.2 the no-coverage note points at Match setup',
    /No opponent line recorded/.test(an9) && /Match setup/.test(an9));
  ok('LBU-W9.3 the both-points passes land in the no-line tail (2) — never zero-filled into the count',
    /Line-breaking passes \(measured\)[^]*?an-our">0</.test(an9) && /without a recorded line 2/.test(an9));
  B9.dom.window.close();

  // --- W10: engine-absent self-disabling (the K1 law) ------------------------
  const B10 = await boot(loadData(evs6, { '1H': 0.5 }), 'line-break.js');
  const { win: w10, doc: d10 } = B10;
  const in10 = lineInputs(d10);
  ok('LBU-W10.1 boot survives without line-break.js (engine undefined; the renderer-owned capture inputs still present)',
    !w10.LineBreakEngine && in10.every((i) => !!i));
  clickOn(w10, d10.getElementById('btnLoadSession'));
  await sleep(200);
  clickOn(w10, d10.getElementById('tabAnalytics'));
  await sleep(150);
  const an10 = d10.getElementById('analyticsContent').innerHTML;
  ok('LBU-W10.2 the analytics section degrades honestly (engine-absent note)',
    an10.indexOf('line-break.js') !== -1 && an10.indexOf('not loaded') !== -1);
  if (in10.every((i) => !!i)) {
    openSetup(w10, d10);
    d10.getElementById('matchLine1H').value = '50';
    saveSetup(w10, d10);
    const pl10 = await captureSave(w10, d10);
    eq('LBU-W10.3 capture is renderer-owned and survives the absent engine (the line still records and persists)',
      pl10 && pl10.opponentLines, { '1H': 0.5 });
  } else {
    ok('LBU-W10.3 capture is renderer-owned and survives the absent engine', false, 'inputs missing');
  }
  B10.dom.window.close();
}

uiChecks().then(() => {
  console.log('LINE-BREAK-UI CHECK: ' + pass + '/' + (pass + fail) + ' checks passed');
  if (fail > 0) {
    console.log('FAILED CHECKS:');
    failures.forEach((f) => console.log('  ✗ ' + f));
    process.exit(1);
  }
  process.exit(0);   // the renderer's display interval keeps the loop alive — exit explicitly
}).catch((e) => {
  console.error('LINE-BREAK-UI CHECK: harness error — ' + (e && e.stack || e));
  process.exit(1);
});
