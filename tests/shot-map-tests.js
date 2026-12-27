#!/usr/bin/env node
// =============================================================================
// PitchLog — Season Shot Map engine tests (register P3 item "shot map on the
// board"). Pure-engine suite: gathering, tallies, identity, T2 mirror,
// read-only laws, determinism, and the self-contained SVG block.
// =============================================================================

'use strict';

const path = require('path');
const SM = require(path.join(__dirname, '..', 'src', 'shot-map.js'));

let pass = 0, fail = 0, failures = [];
function ok(label, cond, detail) {
  if (cond) { pass++; }
  else { fail++; failures.push(label + (detail ? ' — ' + detail : '')); }
}
function eq(label, actual, expected) {
  ok(label, JSON.stringify(actual) === JSON.stringify(expected),
    'actual=' + JSON.stringify(actual) + ' expected=' + JSON.stringify(expected));
}

// --- fixtures -----------------------------------------------------------------

function session(sourceFile, date, opponent, events, squad) {
  return {
    sourceFile,
    matchInfo: { date, opponent },
    squad: squad || [
      { id: 'p8', number: '8', name: 'M. Ahmed' },
      { id: 'p9', number: '9', name: 'S. Bekele' }
    ],
    events
  };
}

function shot(id, time, minute, team, playerId, subtype, location, extra) {
  return Object.assign({
    id, time, officialMinute: minute, label: 'Shot', team, playerId,
    subtype: subtype || null, location: location === undefined ? { x: 0.5, y: 0.5 } : location
  }, extra || {});
}

function goal(id, time, minute, team, playerId, location, extra) {
  return Object.assign({
    id, time, officialMinute: minute, label: 'Goal', team, playerId,
    subtype: null, location: location === undefined ? { x: 0.9, y: 0.45 } : location
  }, extra || {});
}

// =============================================================================
console.log('== Season shot map engine tests ==\n');

// --- SMT-1: gathering + tallies ----------------------------------------------
{
  const sessions = [
    session('/a.json', '2025-09-13', 'Riverside FC', [
      shot(1, 600, 10, 'our', 'p8', 'On target', { x: 0.85, y: 0.5 }),
      shot(2, 900, 15, 'our', 'p8', 'Off target', { x: 0.7, y: 0.3 }),
      shot(3, 1200, 20, 'our', 'p9', 'Blocked', { x: 0.6, y: 0.6 }),
      shot(4, 1500, 25, 'our', 'p9', null, null),          // unknown outcome + unlocated
      goal(5, 1800, 30, 'our', 'p8', { x: 0.92, y: 0.48 }),
      shot(6, 2100, 35, 'opponent', null, 'On target', { x: 0.15, y: 0.5 }),
      goal(7, 2400, 40, 'opponent', null, { x: 0.08, y: 0.52 })
    ])
  ];
  const map = SM.computeShotMap(sessions);
  eq('SMT-1a our shots tally', map.our.summary.shots, 4);
  eq('SMT-1b our goals tally', map.our.summary.goals, 1);
  eq('SMT-1c our on-target tally', map.our.summary.onTarget, 1);
  eq('SMT-1d our off-target tally', map.our.summary.offTarget, 1);
  eq('SMT-1e our blocked tally', map.our.summary.blocked, 1);
  eq('SMT-1f unknown outcome tallied (never dropped)', map.our.summary.unknownOutcome, 1);
  eq('SMT-1g our unlocated tallied', map.our.summary.unlocated, 1);
  eq('SMT-1h our dot count = shots + goals', map.our.dots.length, 5);
  eq('SMT-1i opponent tallies', map.opponent.summary.shots, 1);
  eq('SMT-1j opponent goals tally', map.opponent.summary.goals, 1);
  eq('SMT-1k opponent dot count', map.opponent.dots.length, 2);
}

// --- SMT-2: identity per session (season law) ---------------------------------
{
  const sessions = [
    session('/a.json', '2025-09-13', 'Riverside FC', [
      shot(1, 600, 10, 'our', 'p8', 'On target', { x: 0.8, y: 0.5 })
    ]),
    session('/b.json', '2025-09-20', 'Northport', [
      shot(1, 600, 10, 'our', 'p8', 'On target', { x: 0.8, y: 0.5 })
    ], [{ id: 'p8', number: '8', name: 'Ahmed B (session B)' }]) // same id, different name
  ];
  const map = SM.computeShotMap(sessions);
  eq('SMT-2a raw playerId kept (never merged)', map.our.dots.every((d) => d.playerId === 'p8'), true);
  ok('SMT-2b per-session name resolution', map.our.dots[0].name === 'M. Ahmed' && map.our.dots[1].name === 'Ahmed B (session B)',
    JSON.stringify(map.our.dots.map((d) => d.name)));
  ok('SMT-2c unknown playerId stays anonymous', SM.computeShotMap([
    session('/c.json', '2025-09-27', 'Harbor', [shot(1, 60, 1, 'our', 'ghost', null, { x: 0.5, y: 0.5 })])
  ]).our.dots[0].name === '');
}

// --- SMT-3: T2 side convention + mirror ----------------------------------------
{
  const sessions = [session('/m.json', '2025-09-13', 'Riverside FC', [
    shot(1, 600, 10, 'opponent', null, 'On target', { x: 0.2, y: 0.6 }),
    shot(2, 900, 15, 'our', 'p8', 'On target', { x: 0.85, y: 0.5 })
  ])];
  const map = SM.computeShotMap(sessions);
  eq('SMT-3a our dot raw x', map.our.dots[0].x, 0.85);
  const mirrored = SM._internal.mirroredDots(map.opponent.dots);
  eq('SMT-3b opponent mirrored x (1 − x)', mirrored[0].x, 0.8);
  eq('SMT-3c opponent y untouched', mirrored[0].y, 0.6);
  const block = SM.renderShotMapBlock(map);
  ok('SMT-3d both pitches labeled attack →', block.indexOf('Our shots (attack →)') !== -1 &&
    block.indexOf('Opponent shots (attack →)') !== -1);
  // side field fallback: side 'for'/'against' without team
  const sideMap = SM.computeShotMap([session('/s.json', '2025-09-13', 'R', [
    Object.assign(shot(1, 600, 10, null, 'p8', 'On target', { x: 0.8, y: 0.5 }), { team: null, side: 'for' }),
    Object.assign(shot(2, 900, 15, null, null, 'Blocked', { x: 0.1, y: 0.4 }), { team: null, side: 'against' })
  ])]);
  eq('SMT-3e side field routes buckets', [sideMap.our.dots.length, sideMap.opponent.dots.length], [1, 1]);
}

// --- SMT-4: unlocated + invalid points (honest handling) -----------------------
{
  const sessions = [session('/u.json', '2025-09-13', 'R', [
    shot(1, 600, 10, 'our', 'p8', null, null),                       // missing
    shot(2, 900, 15, 'our', 'p8', null, 'not-a-point'),              // invalid shape
    shot(3, 1200, 20, 'our', 'p8', null, { x: NaN, y: 0.5 }),        // invalid (non-finite)
    shot(4, 1500, 25, 'our', 'p8', null, { x: 1.2, y: -0.1 }),       // out of range → clamped, plotted
    shot(5, 1800, 30, 'our', 'p8', null, { x: 0.5, y: 0.5 })         // valid
  ])];
  const map = SM.computeShotMap(sessions);
  eq('SMT-4a unlocated count (missing + invalid)', map.our.summary.unlocated, 3);
  eq('SMT-4b dots still all gathered', map.our.dots.length, 5);
  const plotted = map.our.dots.filter((d) => d.located);
  eq('SMT-4c exactly two plotted', plotted.length, 2);
  const svg = SM.renderShotMapBlock(map);
  ok('SMT-4d out-of-range clamped into the pitch', svg.indexOf('cx="700"') !== -1 && svg.indexOf('cy="0"') !== -1);
  ok('SMT-4e unlocated note shown', svg.indexOf('not placed on the pitch yet') !== -1);
}

// --- SMT-5: team attribution gap ------------------------------------------------
{
  const map = SM.computeShotMap([session('/n.json', '2025-09-13', 'R', [
    Object.assign(shot(1, 600, 10, null, null, null, { x: 0.5, y: 0.5 }), { team: null, side: null })
  ])]);
  eq('SMT-5a unattributed bucket', map.unattributed.length, 1);
  ok('SMT-5b unattributed note shown', SM.renderShotMapBlock(map).indexOf('no team side') !== -1);
}

// --- SMT-6: sort order + determinism ---------------------------------------------
{
  const sessions = [session('/d.json', '2025-09-13', 'R', [
    shot(3, 900, 15, 'our', 'p8', null, { x: 0.5, y: 0.5 }),
    shot(1, 600, 10, 'our', 'p8', null, { x: 0.5, y: 0.5 }),
    shot(2, 600, 10, 'our', 'p8', null, { x: 0.5, y: 0.5 })
  ])];
  const map = SM.computeShotMap(sessions);
  eq('SMT-6a stable sort by (time, id)', map.our.dots.map((d) => d.id), ['1', '2', '3']);
  const s1 = SM.renderShotMapBlock(SM.computeShotMap(sessions));
  const s2 = SM.renderShotMapBlock(SM.computeShotMap(sessions));
  ok('SMT-6b deterministic render', s1 === s2 && s1.length > 500);
}

// --- SMT-7: read-only law -----------------------------------------------------------
{
  const events = [shot(1, 600, 10, 'our', 'p8', 'On target', { x: 0.85, y: 0.5 })];
  const sessions = [session('/r.json', '2025-09-13', 'R', events)];
  const before = JSON.stringify(sessions);
  SM.computeShotMap(sessions);
  SM.renderShotMapBlock(SM.computeShotMap(sessions));
  eq('SMT-7a sessions untouched', JSON.stringify(sessions), before);
}

// --- SMT-8: GOAL label variant + empty input ------------------------------------------
{
  const map = SM.computeShotMap([session('/v.json', '2025-09-13', 'R', [
    Object.assign(goal(1, 600, 10, 'our', 'p8'), { label: 'GOAL' })
  ])]);
  eq('SMT-8a GOAL variant counts as goal', [map.our.summary.goals, map.our.summary.shots], [1, 0]);
  ok('SMT-8b goal never carries outcome bucket', map.our.summary.onTarget === 0 &&
    map.our.summary.unknownOutcome === 0);
  const empty = SM.computeShotMap([]);
  ok('SMT-8c empty input → empty map, renderable', empty.our.dots.length === 0 &&
    SM.renderShotMapBlock(empty).length > 0);
  ok('SMT-8d null sessions tolerated', SM.computeShotMap(null).our.dots.length === 0);
}

// --- SMT-9: self-contained SVG -----------------------------------------------------------
{
  const block = SM.renderShotMapBlock(SM.computeShotMap([session('/x.json', '2025-09-13', 'R', [
    shot(1, 600, 10, 'our', 'p8', 'On target', { x: 0.85, y: 0.5 })
  ])]));
  ok('SMT-9a no external references', !/https?:\/\/|@import|<script/i.test(block));
  ok('SMT-9b legend present with 5 buckets', (block.match(/sm-legend-item/g) || []).length === 5);
  ok('SMT-9c tooltips carry player/minute/match', block.indexOf('M. Ahmed') !== -1 &&
    block.indexOf("10'") !== -1 && block.indexOf('2025-09-13 vs R') !== -1);
  ok('SMT-9d svg titles escaped', SM.renderShotMapBlock(SM.computeShotMap([
    session('/y.json', '2025-09-13', 'R', [
      Object.assign(shot(1, 600, 10, 'our', 'p8', null, { x: 0.5, y: 0.5 }), { playerId: 'p8' })
    ], [{ id: 'p8', number: '8', name: '<b>&inj</b>' }])
  ])).indexOf('&lt;b&gt;&amp;inj&lt;/b&gt;') !== -1);
}

// --- summary ---------------------------------------------------------------------------------
console.log('\nSHOT-MAP TESTS: ' + pass + '/' + (pass + fail) + ' checks passed');
if (fail > 0) {
  console.log('FAILED:');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
