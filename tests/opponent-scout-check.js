#!/usr/bin/env node
// =============================================================================
// PitchLog — Opponent Scout engine check (P3 item "opponent scout / return-
// fixture view"). RED-first then green. Spec:
// docs/opponent-scout-specification.md (PitchLog-OPPONENT-SCOUT-v1.0).
//
// Engine under test: src/opponent-scout.js — window.OpponentScoutEngine /
// module.exports (loads AFTER shot-map.js — one-implementation law: the map
// and the situation tallies come from ShotMapEngine, results from the REAL
// Player & Season Core output).
// =============================================================================

'use strict';

const path = require('path');

const SME = require(path.join(__dirname, '..', 'src', 'shot-map.js'));
const PSE = require(path.join(__dirname, '..', 'src', 'player-season.js'));

// Test-first: the engine may not exist yet — every check then FAILS.
let OSE = null;
try { OSE = require(path.join(__dirname, '..', 'src', 'opponent-scout.js')); } catch (e) { OSE = null; }

let pass = 0, fail = 0, failures = [];
function ok(label, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(label + (detail ? ' — ' + detail : '')); }
}
function eq(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(label, a === e, 'actual=' + a + ' expected=' + e);
}
function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

// ---------------------------------------------------------------------------
// Fixture builders (conventions mirrored from tests/recent-form-tests.js)
// ---------------------------------------------------------------------------

const SQUAD = [
  { id: 'p1', number: '1', name: 'G. Tesfaye' },
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p9', number: '9', name: 'S. Bekele' }
];

const XI = [
  { position: 'GK', playerId: 'p1' },
  { position: 'ST', playerId: 'p8' },
  { position: 'RW', playerId: 'p9' }
];

let eventSeq = 1;
function ev(spec) {
  return {
    id: eventSeq++,
    time: spec.time, videoTime: spec.time, matchTime: spec.time, matchSeconds: spec.time,
    officialMinute: Math.ceil(spec.time / 60), second: Math.floor(spec.time) % 60,
    period: spec.period || '1H',
    label: spec.label, subtype: spec.subtype || null,
    qualifiers: spec.qualifiers || {},
    location: spec.location || null,
    playerId: spec.playerId || null, playerOffId: null, playerOnId: null,
    side: spec.team === 'our' ? 'for' : (spec.team === 'opponent' ? 'against' : null),
    team: spec.team || null, sequenceId: null,
    scoreForBefore: spec.sfb || 0, scoreAgainstBefore: spec.sab || 0,
    scoreForAfter: (spec.sfa === undefined ? null : spec.sfa),
    scoreAgainstAfter: (spec.saa === undefined ? null : spec.saa),
    isInterval: false, startTime: null, endTime: null, outcome: null
  };
}
function shot(time, team, playerId, subtype, location, situation) {
  return ev({ time, label: 'Shot', team, playerId, subtype, location,
    qualifiers: situation ? { Situation: situation } : {} });
}
function goalEv(time, team, playerId, sfb, sab, sfa, saa, location, situation) {
  const g = ev({ time, label: 'Goal', team, playerId, sfb, sab, sfa, saa, location,
    qualifiers: situation ? { Situation: situation } : {} });
  return g;
}
function ftClock() {
  return { clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false,
    period: 'FT', scoreFor: 0, scoreAgainst: 0, videoSyncOffset: 0,
    selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 };
}
function mkSession(opts) {
  // opts: { sourceFile, date, opponent, manual: [our, opp] | null, events }
  return {
    sourceFile: opts.sourceFile,
    __savedAt: opts.date + 'T20:00:00Z',
    __schemaVersion: 3,
    videoPath: null,
    tags: [],
    events: opts.events,
    squad: SQUAD,
    matchInfo: {
      competition: 'League', date: opts.date, opponent: opts.opponent, venue: 'V',
      homeAway: 'home',
      ourScore: opts.manual ? String(opts.manual[0]) : '',
      opponentScore: opts.manual ? String(opts.manual[1]) : '',
      formation: '4-3-3', startingXI: XI
    },
    matchClock: ftClock()
  };
}

// sA — vs 'Riverside FC' (padded name on purpose), manual 2–1, chain agrees 2–1.
const sA = mkSession({
  sourceFile: '/sc-a.json', date: '2026-09-05', opponent: '  Riverside FC  ', manual: [2, 1],
  events: [
    shot(600, 'our', 'p8', 'On target', { x: 0.85, y: 0.5 }, 'Open play'),
    goalEv(1200, 'our', 'p8', 0, 0, 1, 0, { x: 0.92, y: 0.48 }, 'Set piece'),
    goalEv(1800, 'our', 'p8', 1, 0, 2, 0, { x: 0.9, y: 0.55 }, 'Open play'),
    goalEv(2400, 'opponent', null, 2, 0, 2, 1, { x: 0.08, y: 0.52 }, 'Penalty')
  ]
});
// sB — vs 'Northport', manual 1–1, chain agrees 1–1.
const sB = mkSession({
  sourceFile: '/sc-b.json', date: '2026-09-12', opponent: 'Northport', manual: [1, 1],
  events: [
    shot(700, 'our', 'p9', 'Off target', { x: 0.72, y: 0.3 }, 'Set piece'),
    goalEv(1500, 'our', 'p9', 0, 0, 1, 0, { x: 0.88, y: 0.6 }, 'Open play'),
    goalEv(2100, 'opponent', null, 1, 0, 1, 1, { x: 0.1, y: 0.5 }, 'Open play')
  ]
});
// sC — vs 'Riverside FC' again, NO manual score: chain is the reference (2–1 W).
const sC = mkSession({
  sourceFile: '/sc-c.json', date: '2026-09-19', opponent: 'Riverside FC', manual: null,
  events: [
    shot(500, 'our', 'p8', 'Blocked', { x: 0.8, y: 0.4 }, 'Set piece'),
    goalEv(900, 'our', 'p8', 0, 0, 1, 0, { x: 0.93, y: 0.47 }, 'Penalty'),
    goalEv(1600, 'our', 'p8', 1, 0, 2, 0, { x: 0.91, y: 0.53 }, 'Open play'),
    goalEv(2500, 'opponent', null, 2, 0, 2, 1, { x: 0.07, y: 0.55 }, 'Open play')
  ]
});
// sD — no opponent named: groups as '(no opponent)'; manual 0–3, chain agrees.
const sD = mkSession({
  sourceFile: '/sc-d.json', date: '2026-09-26', opponent: '', manual: [0, 3],
  events: [
    shot(800, 'our', 'p9', null, null, 'Open play'),
    goalEv(1000, 'opponent', null, 0, 0, 0, 1, { x: 0.06, y: 0.5 }, 'Penalty'),
    goalEv(1700, 'opponent', null, 0, 1, 0, 2, { x: 0.09, y: 0.45 }, 'Open play'),
    goalEv(2600, 'opponent', null, 0, 2, 0, 3, { x: 0.05, y: 0.6 }, 'Open play')
  ]
});
// sE — DUPLICATE load of sA (same sourceFile): PS excludes it from results;
// the scout still plots its dots (per-session map law) and reports both counts.
const sE = deepClone(sA);
sE.__savedAt = '2026-09-05T21:00:00Z'; // re-saved later — still the same match file
const sE0 = deepClone(sA);

const SESSIONS = [sA, sB, sC, sD, sE];

// The REAL Player & Season Core over the same sessions.
const PS = PSE.computeSeason(SESSIONS);

// ---------------------------------------------------------------------------
// OSC-1 — UMD + presence
// ---------------------------------------------------------------------------
ok('OSC-1a module exports an object', !!OSE && typeof OSE === 'object');
ok('OSC-1b listOpponents exported', !!OSE && typeof OSE.listOpponents === 'function');
ok('OSC-1c computeOpponentBlock exported', !!OSE && typeof OSE.computeOpponentBlock === 'function');
ok('OSC-1d computeOpponentScout exported', !!OSE && typeof OSE.computeOpponentScout === 'function');
ok('OSC-1e renderScoutStripHtml exported', !!OSE && typeof OSE.renderScoutStripHtml === 'function');

// ---------------------------------------------------------------------------
// OSC-2 — listOpponents: grouping, trimming, order, no-opponent naming
// ---------------------------------------------------------------------------
if (OSE) {
  const list = OSE.listOpponents(SESSIONS);
  eq('OSC-2a first-appearance order with counts+indexes', list, [
    { name: 'Riverside FC', sessionCount: 3, sessionIndexes: [0, 2, 4] },
    { name: 'Northport', sessionCount: 1, sessionIndexes: [1] },
    { name: '(no opponent)', sessionCount: 1, sessionIndexes: [3] }
  ]);
  eq('OSC-2b empty array in, empty list out', OSE.listOpponents([]), []);
  eq('OSC-2c non-array in, empty list out', OSE.listOpponents(null), []);
  eq('OSC-2d empty matchInfo groups honestly', OSE.listOpponents([{ events: [] }]),
    [{ name: '(no opponent)', sessionCount: 1, sessionIndexes: [0] }]);
} else {
  ok('OSC-2 group/list checks (engine missing)', false);
}

// ---------------------------------------------------------------------------
// OSC-3 — computeOpponentScout blocks: results and goals through the REAL PS
// (manual source, chain source, and the duplicate-excluded honesty case)
// ---------------------------------------------------------------------------
if (OSE) {
  const scout = OSE.computeOpponentScout(SESSIONS, PS);
  ok('OSC-3a scout.opponents present', scout && Array.isArray(scout.opponents));
  const riv = scout.opponents[0];
  const nor = scout.opponents[1];
  const non = scout.opponents[2];
  eq('OSC-3b Riverside results (manual W + chain W; duplicate NOT double-counted)',
    riv.result, { W: 2, D: 0, L: 0, matched: 2, noResult: 0 });
  eq('OSC-3c Riverside goals summed from the unique records only',
    riv.goals, { for: 4, against: 2, withScore: 2 });
  eq('OSC-3d Northport results (manual D)', nor.result, { W: 0, D: 1, L: 0, matched: 1, noResult: 0 });
  eq('OSC-3e Northport goals', nor.goals, { for: 1, against: 1, withScore: 1 });
  eq('OSC-3f (no opponent) results (manual L)', non.result, { W: 0, D: 0, L: 1, matched: 1, noResult: 0 });
  eq('OSC-3g (no opponent) goals', non.goals, { for: 0, against: 3, withScore: 1 });
  eq('OSC-3h sessionCount reports the loaded sessions (duplicates included)',
    [riv.sessionCount, nor.sessionCount, non.sessionCount], [3, 1, 1]);
  // PS reality check: the duplicate really was excluded upstream (fixture honesty)
  eq('OSC-3i PS coverage confirms the duplicate exclusion (fixture self-check)',
    [PS.coverage.sessionsLoaded, PS.coverage.uniqueMatches, PS.coverage.duplicateSessionsExcluded],
    [5, 4, 1]);
} else {
  ok('OSC-3 scout/results checks (engine missing)', false);
}

// ---------------------------------------------------------------------------
// OSC-4 — ONE IMPLEMENTATION proofs (map + situations come from ShotMapEngine)
// ---------------------------------------------------------------------------
if (OSE) {
  const scout = OSE.computeOpponentScout(SESSIONS, PS);
  const riv = scout.opponents[0];
  eq('OSC-4a block map equals ShotMapEngine.computeShotMap over the filtered sessions',
    riv.shotMap, SME.computeShotMap([sA, sC, sE]));
  eq('OSC-4b block situations equals ShotMapEngine.computeSituationCounts over the filtered events',
    riv.situations, SME.computeSituationCounts([].concat(sA.events, sC.events, sE.events)));
  eq('OSC-4c direct computeOpponentBlock equals the scout block for the same group',
    OSE.computeOpponentBlock(SESSIONS, [0, 2, 4], PS), riv);
} else {
  ok('OSC-4 one-implementation checks (engine missing)', false);
}

// ---------------------------------------------------------------------------
// OSC-5 — determinism + read-only (no mutation of sessions or PS)
// ---------------------------------------------------------------------------
if (OSE) {
  const before = deepClone(SESSIONS);
  const psBefore = deepClone(PS);
  const a = JSON.stringify(OSE.computeOpponentScout(SESSIONS, PS));
  const b = JSON.stringify(OSE.computeOpponentScout(SESSIONS, PS));
  ok('OSC-5a deterministic output (two calls deep-equal)', a === b);
  eq('OSC-5b sessions not mutated', SESSIONS, before);
  eq('OSC-5c PS not mutated', PS, psBefore);
} else {
  ok('OSC-5 determinism/no-mutation checks (engine missing)', false);
}

// ---------------------------------------------------------------------------
// OSC-6 — PS == null honest degradation (map still works, results say so)
// ---------------------------------------------------------------------------
if (OSE) {
  const scout = OSE.computeOpponentScout(SESSIONS, null);
  const riv = scout.opponents[0];
  eq('OSC-6a result null when PS absent', riv.result, null);
  eq('OSC-6b goals null when PS absent', riv.goals, null);
  eq('OSC-6c map still computed through ShotMapEngine', riv.shotMap,
    SME.computeShotMap([sA, sC, sE]));
  eq('OSC-6d situations still computed through ShotMapEngine', riv.situations,
    SME.computeSituationCounts([].concat(sA.events, sC.events, sE.events)));
  const strip = OSE.renderScoutStripHtml(riv);
  ok('OSC-6e strip says no result data', strip.indexOf('no result data') !== -1, strip);
  ok('OSC-6f strip still names the opponent', strip.indexOf('vs Riverside FC') !== -1, strip);
  ok('OSC-6g strip still says Goals —', strip.indexOf('Goals —') !== -1, strip);
} else {
  ok('OSC-6 PS-null degradation checks (engine missing)', false);
}

// ---------------------------------------------------------------------------
// OSC-7 — renderScoutStripHtml: content pins + ESCAPING (names are user data)
// ---------------------------------------------------------------------------
if (OSE) {
  const scout = OSE.computeOpponentScout(SESSIONS, PS);
  const strip = OSE.renderScoutStripHtml(scout.opponents[0]);
  ok('OSC-7a strip contains vs + name', strip.indexOf('vs Riverside FC') !== -1, strip);
  ok('OSC-7b match-session count (sessions, duplicates included)',
    strip.indexOf('3 match sessions') !== -1, strip);
  ok('OSC-7c unique-match-record note when counts differ',
    strip.indexOf('2 unique match records') !== -1, strip);
  ok('OSC-7d W/D/L line', strip.indexOf('2W 0D 0L') !== -1, strip);
  ok('OSC-7e goals line', strip.indexOf('Goals 4–2') !== -1, strip);

  const plain = OSE.renderScoutStripHtml(scout.opponents[1]);
  ok('OSC-7f equal counts omit the unique-record note', plain.indexOf('unique match records') === -1, plain);
  ok('OSC-7g single session singular', plain.indexOf('1 match session') !== -1 ||
    plain.indexOf('match session') !== -1, plain);

  // Escaping: a hostile opponent name must never reach the HTML raw.
  const evil = mkSession({ sourceFile: '/evil.json', date: '2026-10-01',
    opponent: '<X>&"Co"', manual: [1, 0], events: [] });
  const evilList = OSE.listOpponents([evil]);
  const evilScout = OSE.computeOpponentScout([evil], PSE.computeSeason([evil]));
  const evilStrip = OSE.renderScoutStripHtml(evilScout.opponents[0]);
  ok('OSC-7h hostile name escaped (no raw <X>)', evilStrip.indexOf('<X>') === -1, evilStrip);
  ok('OSC-7i escaped entity present', evilStrip.indexOf('&lt;X&gt;') !== -1, evilStrip);
  ok('OSC-7j listOpponents keeps the raw name for grouping/selection identity',
    evilList[0].name === '<X>&"Co"', JSON.stringify(evilList));
} else {
  ok('OSC-7 strip/escaping checks (engine missing)', false);
}

// ---------------------------------------------------------------------------
// OSC-8 — no-opponent group block (the honest bucket)
// ---------------------------------------------------------------------------
if (OSE) {
  const scout = OSE.computeOpponentScout(SESSIONS, PS);
  const non = scout.opponents[2];
  eq('OSC-8a name', non.name, '(no opponent)');
  const strip = OSE.renderScoutStripHtml(non);
  ok('OSC-8b strip names the group honestly', strip.indexOf('vs (no opponent)') !== -1, strip);
  ok('OSC-8c W/D/L rendered', strip.indexOf('0W 0D 1L') !== -1, strip);
  ok('OSC-8d goals rendered', strip.indexOf('Goals 0–3') !== -1, strip);
} else {
  ok('OSC-8 no-opponent checks (engine missing)', false);
}

// ---------------------------------------------------------------------------
console.log('---- opponent-scout check: ' + pass + ' passed, ' + fail + ' failed ----');
if (fail > 0) {
  console.log(failures.join('\n'));
  process.exit(1);
}
process.exit(0);
