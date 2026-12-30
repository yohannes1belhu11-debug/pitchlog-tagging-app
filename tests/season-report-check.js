#!/usr/bin/env node
// =============================================================================
// Season Coach Report check (P3 item 4d — scripts/season-report.js)
//
// The report script is a pure PRESENTATION layer over the season CSV export
// (src/season-csv.js, PSD-V2 + tails). This suite pins exactly that boundary:
//
//   - the parser is the inverse of SeasonCsvEngine.csvEscape (quoting,
//     BOM from the file-write layer, CRLF tolerance) and REJECTS files that
//     do not carry the exporter's exact column contract;
//   - the aggregator produces only SUMS of additive count cells, result
//     tallies, and the exporter's own pooled percentages — never averages,
//     never zero-filled nulls;
//   - the renderer is self-contained (no external references, no script),
//     prints '—' for every unavailable value, and is byte-identical on
//     rerun (determinism law);
//   - the CLI round-trips a REAL engine-produced CSV (computeSeason +
//     buildSeasonPlayerCsv — never a hand-written fake file) to HTML.
//
// Fixture: 3 matches with the real session schema (sub, red card, chain
// score, an opponent name containing a comma to exercise quoting).
// =============================================================================

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PSE = require(path.join(ROOT, 'src', 'player-season.js'));
const SeasonCsv = require(path.join(ROOT, 'src', 'season-csv.js'));
// PR #28: the implementation moved to src/season-report.js (UMD — the same
// module powers the in-app Season view button); scripts/season-report.js is
// a thin CLI shim over it. Both surfaces are pinned here.
const SR = require(path.join(ROOT, 'src', 'season-report.js'));

let pass = 0, fail = 0, failures = [];
function ok(label, cond, detail) {
  if (cond) { pass++; }
  else { fail++; failures.push(label + (detail ? ' — ' + detail : '')); }
}
function eq(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(label, a === e, 'actual=' + a + ' expected=' + e);
}

// ---------------------------------------------------------------------------
// Fixture builders — the session schema mirrors tests/player-season-tests.js
// (same fields, same helpers' semantics). 12 players, 3 matches.
// ---------------------------------------------------------------------------

const SQUAD = [
  { id: 'p1', number: '1', name: 'G. Tesfaye' },
  { id: 'p2', number: '2', name: 'B. Worku' },
  { id: 'p3', number: '3', name: 'A. Haile' },
  { id: 'p4', number: '4', name: 'T. Girma' },
  { id: 'p5', number: '5', name: 'K. Alemu' },
  { id: 'p6', number: '6', name: 'N. Desalegn' },
  { id: 'p7', number: '7', name: 'L. Mengistu' },
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p9', number: '9', name: 'S. Bekele' },
  { id: 'p10', number: '10', name: 'D. Bekele' },
  { id: 'p11', number: '11', name: 'R. Kebede' },
  { id: 'p12', number: '12', name: 'S. Chala' },
  { id: 'p13', number: '13', name: 'O. Tadesse' }
];

const XI_TEMPLATE = ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'CM', 'CM', 'RW', 'ST', 'LW'];
const XI_IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p8', 'p10', 'p11', 'p9', 'p7'];

function startingXI(replaceAt) {
  return XI_TEMPLATE.map((position, i) => ({
    position,
    playerId: (replaceAt && replaceAt[i]) || XI_IDS[i]
  }));
}

let eventSeq = 1;
function ev(spec) {
  const base = {
    id: eventSeq++,
    time: spec.time,
    videoTime: spec.time,
    matchTime: spec.time,
    matchSeconds: spec.time,
    officialMinute: Math.ceil(spec.time / 60),
    second: Math.floor(spec.time) % 60,
    period: spec.period || '1H',
    label: spec.label,
    subtype: spec.subtype ?? null,
    qualifiers: spec.qualifiers || {},
    location: spec.location ?? null,
    playerId: spec.playerId ?? null,
    playerOffId: spec.playerOffId ?? null,
    playerOnId: spec.playerOnId ?? null,
    side: spec.team === 'our' ? 'for' : (spec.team === 'opponent' ? 'against' : null),
    team: spec.team ?? null,
    sequenceId: null,
    scoreForBefore: spec.sfb ?? 0,
    scoreAgainstBefore: spec.sab ?? 0,
    scoreForAfter: spec.sfa ?? null,
    scoreAgainstAfter: spec.saa ?? null,
    isInterval: spec.isInterval === true,
    startTime: spec.startTime ?? null,
    endTime: spec.endTime ?? null
  };
  return Object.assign(base, spec.extra || {});
}

function goal(time, team, sfb, sab, sfa, saa, period, playerId) {
  return ev({ time, period: period || '1H', label: 'Goal', team, sfb, sab, sfa, saa, playerId: playerId || null });
}

function sub(time, offId, onId, team) {
  return ev({ time, period: '2H', label: 'Sub', playerOffId: offId, playerOnId: onId, team: team === undefined ? 'our' : team });
}

function clock(baseSeconds, scoreFor, scoreAgainst) {
  return {
    clockStartedAt: null, clockBaseSeconds: baseSeconds, clockRunning: false,
    period: 'FT', scoreFor: scoreFor, scoreAgainst: scoreAgainst, videoSyncOffset: 0,
    selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1
  };
}

// MATCH A — home, manual 2-1 W. p10 passes 4S/1U. p12 sub ON at 2700.
function matchA() {
  eventSeq = 100;
  const events = [];
  for (let i = 0; i < 6; i++) {
    events.push(ev({
      time: 60 + i * 150, label: 'Recovery', team: 'our', playerId: 'p8',
      location: i < 5 ? { x: 0.2 + (i % 3) * 0.25, y: 0.3 } : null
    }));
  }
  ['Successful', 'Successful', 'Successful', 'Successful', 'Unsuccessful'].forEach((o, i) => {
    events.push(ev({ time: 200 + i * 40, label: 'Pass', team: 'our', playerId: 'p10', qualifiers: { Outcome: o } }));
  });
  events.push(ev({ time: 500, label: 'Shot', team: 'our', playerId: 'p9', subtype: 'On target' }));
  events.push(ev({ time: 700, label: 'Key Pass', team: 'our', playerId: 'p10', location: { x: 0.85, y: 0.5 } }));
  events.push(goal(1800, 'our', 0, 0, 1, 0, '1H'));
  events.push(ev({ time: 2200, period: '2H', label: 'Press', team: 'our', playerId: 'p8' }));
  events.push(ev({ time: 2400, period: '2H', label: 'Card', subtype: 'Yellow', team: 'our', playerId: 'p5' }));
  events.push(sub(2700, 'p7', 'p12'));
  events.push(goal(3000, 'opponent', 1, 0, 1, 1, '2H'));
  events.push(ev({ time: 3300, period: '2H', label: 'Foul', team: 'our', playerId: 'p4' }));
  events.push(goal(4000, 'our', 1, 1, 2, 1, '2H'));
  events.push(ev({ time: 4300, period: '2H', label: 'Interception', team: 'our', playerId: 'p12', location: { x: 0.4, y: 0.6 } }));
  return {
    sourceFile: '/ra.json', __savedAt: '2026-08-16T20:00:00Z', __schemaVersion: 3,
    videoPath: null, tags: [], events, squad: SQUAD.map((p) => ({ ...p })),
    matchInfo: {
      competition: 'League', date: '2026-08-15', opponent: 'Riverside FC', venue: 'Bahirdar Stadium',
      homeAway: 'home', ourScore: '2', opponentScore: '1', formation: '4-3-3', startingXI: startingXI()
    },
    matchClock: clock(5400, 2, 1)
  };
}

// MATCH B — away, manual 0-2 L. p5 RED at 4500. p8 subbed OFF at 3600.
function matchB() {
  eventSeq = 1000;
  const events = [];
  for (let i = 0; i < 4; i++) {
    events.push(ev({
      time: 300 + i * 200, label: 'Recovery', team: 'our', playerId: 'p2',
      location: { x: 0.15, y: 0.2 + i * 0.15 }
    }));
  }
  events.push(ev({ time: 800, label: 'Turnover', team: 'our', playerId: 'p8', location: { x: 0.6, y: 0.5 } }));
  events.push(ev({ time: 1100, label: 'Duel', team: 'our', playerId: 'p3' }));
  events.push(goal(2000, 'opponent', 0, 0, 0, 1, '1H'));
  events.push(ev({ time: 2500, period: '2H', label: 'Shot', team: 'our', playerId: 'p9' }));
  events.push(sub(3600, 'p8', null));
  events.push(ev({ time: 4200, period: '2H', label: 'Foul', team: 'our', playerId: 'p5' }));
  events.push(ev({ time: 4500, period: '2H', label: 'Card', subtype: 'Red', team: 'our', playerId: 'p5' }));
  events.push(goal(4600, 'opponent', 0, 1, 0, 2, '2H'));
  return {
    sourceFile: '/rb.json', __savedAt: '2026-08-23T20:00:00Z', __schemaVersion: 3,
    videoPath: null, tags: [], events, squad: SQUAD.map((p) => ({ ...p })),
    matchInfo: {
      competition: 'League', date: '2026-08-22', opponent: 'Northport', venue: 'Northport Arena',
      homeAway: 'away', ourScore: '0', opponentScore: '2', formation: '4-3-3', startingXI: startingXI()
    },
    matchClock: clock(5400, 0, 2)
  };
}

// MATCH C — home, NO manual score → chain W 1-0. Opponent name WITH a comma
// (exercises csvEscape quoting on the match-context cells end to end).
function matchC() {
  eventSeq = 2000;
  const events = [];
  events.push(ev({ time: 500, label: 'Chance', team: 'our', playerId: 'p9' }));
  events.push(ev({ time: 1000, label: 'Key Pass', team: 'our', playerId: 'p10', location: { x: 0.8, y: 0.5 } }));
  for (let i = 0; i < 3; i++) {
    events.push(ev({ time: 1200 + i * 100, label: 'Pass', team: 'our', playerId: 'p10', qualifiers: { Outcome: 'Successful' } }));
  }
  events.push(sub(2700, 'p9', 'p12'));
  events.push(goal(4000, 'our', 0, 0, 1, 0, '2H'));
  events.push(ev({ time: 4500, period: '2H', label: 'Press Win', team: 'our', playerId: 'p12', location: { x: 0.55, y: 0.45 } }));
  return {
    sourceFile: '/rc.json', __savedAt: '2026-08-30T20:00:00Z', __schemaVersion: 3,
    videoPath: null, tags: [], events, squad: SQUAD.map((p) => ({ ...p })),
    matchInfo: {
      competition: 'League', date: '2026-08-29', opponent: 'Adama, City FC', venue: 'Bahirdar Stadium',
      homeAway: 'home', ourScore: '', opponentScore: '', formation: '4-3-3',
      startingXI: startingXI()
    },
    matchClock: clock(5400, 1, 0)
  };
}

// ===========================================================================
console.log('== Season coach report check — parser / aggregator / renderer / CLI ==\n');

// --- SRC-1: parseCsvRow is the inverse of csvEscape -------------------------
{
  const round = (cellText) => SR.parseCsvRow(SeasonCsv.csvEscape(cellText))[0];
  eq('SRC-1a plain round-trip', round('Riverside FC'), 'Riverside FC');
  eq('SRC-1b comma round-trip', round('Adama, City FC'), 'Adama, City FC');
  eq('SRC-1c quote round-trip', round('The "A" Team'), 'The "A" Team');
  eq('SRC-1d newline round-trip', round('line1\nline2'), 'line1\nline2');
  eq('SRC-1e row split', SR.parseCsvRow('a,"b,c",d'), ['a', 'b,c', 'd']);
}

// --- SRC-2: the real engine pipeline produces the CSV; parser accepts it ----
const SeasonCsvEngine = SeasonCsv; // naming parity with the browser surface
const PS = PSE.computeSeason([matchA(), matchB(), matchC()]);
const csvText = SeasonCsvEngine.buildSeasonPlayerCsv(PS);
ok('SRC-2a real export is non-empty', typeof csvText === 'string' && csvText.length > 1000, 'len=' + (csvText || '').length);
ok('SRC-2b export carries the contract header', csvText.split('\n')[0] === SeasonCsv.COLUMNS.join(','));

let parsed;
try {
  parsed = SR.parseSeasonCsv(csvText);
  ok('SRC-2c parse ok', true);
} catch (e) {
  ok('SRC-2c parse ok', false, String(e.message));
  parsed = { idx: {}, matchRows: [], summaryRows: [] };
}
ok('SRC-2d three matches', parsed.matchRows.length > 0 &&
  SR.aggregate(parsed).matches.length === 3, 'matches=' + SR.aggregate(parsed).matches.length);
ok('SRC-2e summary rows present', parsed.summaryRows.length > 0, 'rows=' + parsed.summaryRows.length);

// BOM + CRLF variants (the file-write layer prepends a BOM; Windows edits add CRLF)
ok('SRC-2f BOM tolerated', (() => { try { SR.parseSeasonCsv('\uFEFF' + csvText); return true; } catch (e) { return false; } })());
ok('SRC-2g CRLF tolerated', (() => { try { SR.parseSeasonCsv(csvText.replace(/\n/g, '\r\n')); return true; } catch (e) { return false; } })());

// rejection cases — clear errors, never silent garbage
const badHeader = 'a,b,c\n1,2,3';
ok('SRC-2h wrong header rejected', (() => { try { SR.parseSeasonCsv(badHeader); return false; } catch (e) { return /header/.test(e.message); } })());
ok('SRC-2i truncated row rejected', (() => {
  try { SR.parseSeasonCsv(SeasonCsv.COLUMNS.join(',') + '\n' + 'x,y'); return false; }
  catch (e) { return /truncated|cells/.test(e.message); }
})());
ok('SRC-2j no summary rows rejected', (() => {
  const onlyMatches = csvText.split('\n').filter((l) => l.indexOf('SEASON_SUMMARY') === -1).join('\n');
  try { SR.parseSeasonCsv(onlyMatches); return false; }
  catch (e) { return /SEASON_SUMMARY/.test(e.message); }
})());

// --- SRC-3: aggregation — sums, tallies, ordering ---------------------------
const data = SR.aggregate(parsed);
eq('SRC-3a match tally W/D/L', [data.tally.w, data.tally.d, data.tally.l], [2, 0, 1]);
eq('SRC-3b goals for/against', [data.tally.gf, data.tally.ga], [3, 3]);
eq('SRC-3c form string', data.tally.form, 'W L W');
eq('SRC-3d clean sheets', data.tally.cleanSheets, 1); // the 1-0 chain win
eq('SRC-3e unknown results', data.tally.unknownResults, 0);
ok('SRC-3f matches sorted by date', data.matches[0].date === '2026-08-15' &&
  data.matches[2].date === '2026-08-29', data.matches.map((m) => m.date).join(','));

// comma opponent survives the round trip into the aggregate
ok('SRC-3g quoted opponent name', data.matches.some((m) => m.opponent === 'Adama, City FC'),
  data.matches.map((m) => m.opponent).join(' | '));

// team sums must equal an INDEPENDENT parse of the goals column
const goalsIdx = SeasonCsv.COLUMNS.indexOf('goals');
const sumFromCsv = parsed.summaryRows.reduce((s, r) => {
  const v = Number(r[goalsIdx]);
  return s + (isFinite(v) ? v : 0);
}, 0);
eq('SRC-3h team goals sum matches the column', data.team.goals, sumFromCsv);
ok('SRC-3i shots sum is additive', data.team.shots >= data.team.shots_on_target,
  'shots=' + data.team.shots + ' sot=' + data.team.shots_on_target);

// minutes ordering: tracked players first (desc), null minutes last
const minutesList = data.players.map((p) => (p.minutes === null ? -1 : p.minutes));
const sorted = minutesList.slice().sort((a, b) => b - a);
ok('SRC-3j squad sorted minutes desc (nulls last)', JSON.stringify(minutesList) === JSON.stringify(sorted),
  minutesList.join(','));

// the pass machine (p10) pooled pass success must match the exporter's value:
// 4S/1U (match A) + 3S/0U (match C) = 7/8 = 87.5%
const p10 = data.players.find((p) => p.id === 'p10');
ok('SRC-3k exporter pooled pass % carried through', p10 && p10.pass_success_pct === 87.5,
  'p10 pass_success_pct=' + (p10 && p10.pass_success_pct));

// honest-data discipline, two surfaces: a never-played squad player (p13,
// listed in all three matches, never on the pitch) carries a MEASURED 0
// minutes — never a fabricated number — while a player with no pass events
// (p12) has pass_success_pct NULL → the report prints '—', never 0.
const p13 = data.players.find((p) => p.id === 'p13');
ok('SRC-3l never-played squad player: measured 0 minutes',
  p13 && p13.minutes === 0, 'p13 minutes=' + (p13 && p13.minutes));
ok('SRC-3m no-pass player: pass % null (never 0)',
  data.players.some((p) => p.minutes !== null && p.pass_success_pct === null),
  'pass % values: ' + data.players.map((p) => p.pass_success_pct).join(','));

// participation (P4 — substitution tracking surface + MP correctness fix):
// MP counts APPEARANCES ONLY. p13 is squad-listed in ALL THREE matches but
// never entered — under the old row-count MP it showed 3 matches "played".
// p12 is the bench case (sub on in A and C, never starts). p7 starts all
// three and is subbed off once (match A).
const p12r = data.players.find((p) => p.id === 'p12');
const p13r = data.players.find((p) => p.id === 'p13');
const p7r = data.players.find((p) => p.id === 'p7');
eq('SRC-3n never-played squad player: MP 0 (unused rows not counted)',
  p13r && [p13r.matchesPlayed, p13r.starts, p13r.subOns, p13r.subOffs],
  [0, 0, 0, 0]);
eq('SRC-3o bench player tallied from match rows (2 sub-ons, no starts)',
  p12r && [p12r.matchesPlayed, p12r.starts, p12r.subOns, p12r.subOffs],
  [2, 0, 2, 0]);
eq('SRC-3p starter subbed off once: starts 3, off 1, MP 3',
  p7r && [p7r.matchesPlayed, p7r.starts, p7r.subOns, p7r.subOffs],
  [3, 3, 0, 1]);
ok('SRC-3q invariant: MP = St + On for every player',
  data.players.every((p) => p.matchesPlayed === p.starts + p.subOns),
  data.players.map((p) => p.id + ':' + p.matchesPlayed + '=' + p.starts + '+' + p.subOns).join(' '));

// --- SRC-4: rendering — self-contained, honest, deterministic ----------------
const html1 = SR.renderReport(data, { team: 'Test FC', season: '2025/26' });
const html2 = SR.renderReport(data, { team: 'Test FC', season: '2025/26' });
eq('SRC-4a deterministic render', html1, html2);
ok('SRC-4b no NaN/undefined/Infinity', !/NaN|undefined|Infinity/.test(html1),
  (html1.match(/.{0,30}(NaN|undefined|Infinity).{0,30}/) || [''])[0]);
ok('SRC-4c no external references', !/https?:\/\/|src\s*=|<script|@import/.test(html1));
ok('SRC-4d em-dash for unavailable values', html1.indexOf('—') !== -1);
ok('SRC-4e Stage-8 tail rendered as — (never 0)',
  data.team.progressive_passes === 0 ? html1.indexOf('>—<') !== -1 : true,
  'team.progressive_passes=' + data.team.progressive_passes);
ok('SRC-4f comma opponent escaped in HTML', html1.indexOf('Adama, City FC') !== -1);
ok('SRC-4g tally rendered', html1.indexOf('2W · 0D · 1L') !== -1);
ok('SRC-4h team name rendered', html1.indexOf('Test FC — Season Report') !== -1);
ok('SRC-4i season label rendered', html1.indexOf('2025/26') !== -1);
ok('SRC-4j html document shape', html1.slice(0, 15) === '<!DOCTYPE html>' && /<\/html>\n$/.test(html1));
ok('SRC-4k viewport meta (responsive law)', html1.indexOf('name="viewport"') !== -1);
ok('SRC-4l squad table carries participation columns (MP St On Off before Min)',
  html1.indexOf('<th>MP</th><th>St</th><th>On</th><th>Off</th><th>Min</th>') !== -1);
ok('SRC-4m participation footnote (MP = appearances only)',
  html1.indexOf('MP = appearances only') !== -1 &&
  html1.indexOf('unused-squad matches are not appearances') !== -1);
ok('SRC-4n never-played player renders MP 0 (measured, not hidden)',
  /<td>0<\/td><td>0<\/td><td>0<\/td><td>0<\/td>/.test(html1));
ok('SRC-4o squad table is print-compact (15 columns fit the A4 sheet — P4 fix)',
  html1.indexOf('<table class="tbl-compact">') !== -1 &&
  html1.indexOf('.tbl-compact th { padding: 4px 4px; white-space: normal; }') !== -1);

// --- SRC-5: CLI round-trip on the real CSV ----------------------------------
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'season-report-check-'));
  const csvPath = path.join(dir, 'season.csv');
  const outPath = path.join(dir, 'report.html');
  fs.writeFileSync(csvPath, csvText, 'utf8');

  const res = spawnSync(process.execPath, ['scripts/season-report.js', csvPath, '--out', outPath,
    '--team', 'Test FC', '--season', '2025/26'], { cwd: ROOT, encoding: 'utf8' });
  ok('SRC-5a CLI exit 0', res.status === 0, 'exit=' + res.status + ' stderr=' + (res.stderr || '').slice(0, 200));
  ok('SRC-5b CLI summary line', /SEASON REPORT: 3 matches/.test(res.stdout || ''), (res.stdout || '').trim());
  ok('SRC-5c report written', fs.existsSync(outPath));
  if (fs.existsSync(outPath)) {
    eq('SRC-5d CLI output byte-identical to renderer', fs.readFileSync(outPath, 'utf8'), html1);
  }

  const badPath = path.join(dir, 'bad.csv');
  fs.writeFileSync(badPath, badHeader, 'utf8');
  const bad = spawnSync(process.execPath, ['scripts/season-report.js', badPath, '--out', path.join(dir, 'x.html')],
    { cwd: ROOT, encoding: 'utf8' });
  ok('SRC-5e bad input → exit 1 with message', bad.status === 1 && /header/.test(bad.stderr || ''), 'exit=' + bad.status);

  const noArgs = spawnSync(process.execPath, ['scripts/season-report.js'], { cwd: ROOT, encoding: 'utf8' });
  ok('SRC-5f no input → exit 1 with usage', noArgs.status === 1 && /usage/.test(noArgs.stderr || ''));

  // PR #28: the CLI default team label lives in the shim — no --team passed
  // must still produce the owner's label in the masthead.
  const defTeamPath = path.join(dir, 'report-default-team.html');
  const defTeam = spawnSync(process.execPath, ['scripts/season-report.js', csvPath, '--out', defTeamPath],
    { cwd: ROOT, encoding: 'utf8' });
  ok('SRC-5g shim default team label', defTeam.status === 0 && fs.existsSync(defTeamPath) &&
    fs.readFileSync(defTeamPath, 'utf8').indexOf('ETHIO ELECTRIC — Season Report') !== -1,
    'exit=' + defTeam.status);

  fs.rmSync(dir, { recursive: true, force: true });
}

// --- SRC-6: one implementation, two surfaces (PR #28) -------------------------
{
  ok('SRC-6a engine export surface',
    typeof SR.parseCsvRow === 'function' && typeof SR.parseSeasonCsv === 'function' &&
    typeof SR.aggregate === 'function' && typeof SR.renderReport === 'function' &&
    typeof SR.main === 'function');
  const shim = fs.readFileSync(path.join(ROOT, 'scripts', 'season-report.js'), 'utf8');
  ok('SRC-6b shim requires the engine', shim.indexOf('src/season-report.js') !== -1);
  ok('SRC-6c shim carries no report logic', shim.indexOf('function parseSeasonCsv') === -1 &&
    shim.indexOf('function aggregate') === -1 && shim.indexOf('function renderReport') === -1);
  ok('SRC-6d engine neutral default team', SR.renderReport(data, {}).indexOf('MatchTag — Season Report') !== -1);
}


// ---------------------------------------------------------------------------
// SRC-7 — prefix-tolerant header (P3 situation tails): an older, shorter
// export still parses; missing tail columns read as unavailable; longer or
// wrong files are still rejected; the file's own column count is reported.
// ---------------------------------------------------------------------------

(function () {
  const lines = csvText.split('\n');
  const h = lines[0].split(',');
  // PIN AMENDMENT (DM-2b, 2026-12-30 — the line-break tail column appends after
  // the event-link tails): the legacy fixture now drops EIGHT columns
  // (situation + event-link + line-break tails) to land on the 74-column
  // W2-d-era file — still strictly BEFORE the situation columns, which is
  // what SRC-7c pins.
  const cut = h.length - 8;
  // build the legacy (5-column-shorter) file through the REAL parser + escaper
  // — a naive split(',') would corrupt rows whose cells contain quoted commas.
  const legacy = [h.slice(0, cut).join(',')]
    .concat(lines.slice(1).map((l) => SR.parseCsvRow(l).slice(0, cut)
      .map((c) => SeasonCsv.csvEscape(c)).join(','))).join('\n');
  let lp = null;
  try { lp = SR.parseSeasonCsv(legacy); ok('SRC-7a legacy short header parses', true); }
  catch (e) { ok('SRC-7a legacy short header parses', false, e.message); }
  if (lp) {
    ok('SRC-7b file column count reported', lp.columns === cut, 'cols=' + lp.columns);
    ok('SRC-7c missing tail indexes beyond the file', lp.idx.shots_set_piece >= lp.columns);
    const d = SR.aggregate(lp);
    ok('SRC-7d hasSituation false on legacy file', d.hasSituation === false);
    const legacyHtml = SR.renderReport(d, {});
    ok('SRC-7e legacy report shows the not-in-export note', /situation columns not in this export/.test(legacyHtml));
    ok('SRC-7f masthead reports the file\u2019s own column count', legacyHtml.indexOf(cut + ' columns') !== -1);
  }
  ok('SRC-7g longer-than-contract header rejected', (() => {
    try { SR.parseSeasonCsv(h.concat(['extra']).join(',') + '\n' + lines[1]); return false; }
    catch (e) { return /columns/.test(e.message); }
  })());
  ok('SRC-7h row width must match the FILE header', (() => {
    try { SR.parseSeasonCsv([h.slice(0, cut).join(','), lines[1]].join('\n')); return false; }
    catch (e) { return /cells/.test(e.message); }
  })());
})();

// ---------------------------------------------------------------------------
// SRC-8 — set-piece & penalty output section (P3 situation tails): team sums
// of the additive columns, conversion computed from sums and labelled, the
// untagged caveat (never folded into open play), the per-player table.
// ---------------------------------------------------------------------------

(function () {
  const sitEv = (id, label, sit) => ({ id: 900 + id, time: id * 10, label, team: 'our', side: 'for',
    playerId: 'p8', subtype: null, qualifiers: sit ? { Situation: sit } : {} });
  const csvSP = SeasonCsvEngine.buildSeasonPlayerCsv(PS, { eventsByPlayer: { p8: [
    sitEv(1, 'Shot', 'Set piece'), sitEv(2, 'Shot', 'Set piece'), sitEv(3, 'Goal', 'Set piece'),
    sitEv(4, 'Shot', 'Penalty'), sitEv(5, 'Goal', 'Penalty'), sitEv(6, 'Shot', null)
  ] } });
  let dSP = null;
  try { dSP = SR.aggregate(SR.parseSeasonCsv(csvSP)); } catch (e) { dSP = null; }
  ok('SRC-8a situation export parses + hasSituation true', !!dSP && dSP.hasSituation === true);
  if (dSP) {
    eq('SRC-8b team situation sums', [dSP.team.shots_set_piece, dSP.team.goals_set_piece,
      dSP.team.shots_penalty, dSP.team.goals_penalty, dSP.team.situation_untagged], [2, 1, 1, 1, 1]);
    const htmlSP = SR.renderReport(dSP, {});
    ok('SRC-8c section heading present', htmlSP.indexOf('Set-piece &amp; penalty output') !== -1);
    ok('SRC-8d team line counts', /2 set-piece shots/.test(htmlSP) &&
      /1 goal \(50% of set-piece shots\)/.test(htmlSP) &&
      /2 penalties taken, 1 scored/.test(htmlSP));
    ok('SRC-8e untagged never folded into open play', /1 without situation tagged/.test(htmlSP));
    ok('SRC-8f per-player table row (8 M. Ahmed)', /8 M\. Ahmed/.test(htmlSP) && /SP shots/.test(htmlSP));
  }
})();

// --- summary -----------------------------------------------------------------
console.log('\nSEASON-REPORT CHECK: ' + pass + '/' + (pass + fail) + ' checks passed');
if (fail > 0) {
  console.log('FAILED:');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
