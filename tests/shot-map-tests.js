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
  ok('SMT-9b legend present with 7 buckets (5 outcome + set-piece ring + penalty)', (block.match(/sm-legend-item/g) || []).length === 7);
  ok('SMT-9c tooltips carry player/minute/match', block.indexOf('M. Ahmed') !== -1 &&
    block.indexOf("10'") !== -1 && block.indexOf('2025-09-13 vs R') !== -1);
  ok('SMT-9d svg titles escaped', SM.renderShotMapBlock(SM.computeShotMap([
    session('/y.json', '2025-09-13', 'R', [
      Object.assign(shot(1, 600, 10, 'our', 'p8', null, { x: 0.5, y: 0.5 }), { playerId: 'p8' })
    ], [{ id: 'p8', number: '8', name: '<b>&inj</b>' }])
  ])).indexOf('&lt;b&gt;&amp;inj&lt;/b&gt;') !== -1);
}

// --- SMT-10: set-piece situation extraction (P3 era) ---------------------------
{
  const so = SM._internal.situationOf;
  eq('SMT-10a Shot Situation qualifier', so({ qualifiers: { Situation: 'Set piece' } }), 'Set piece');
  eq('SMT-10b Goal Situation qualifier', so({ qualifiers: { Situation: 'Penalty' } }), 'Penalty');
  eq('SMT-10c Open play passes through', so({ qualifiers: { Situation: 'Open play' } }), 'Open play');
  eq('SMT-10d absent qualifiers → null', so({}), null);
  eq('SMT-10e non-string value → null', so({ qualifiers: { Situation: 42 } }), null);
  eq('SMT-10f empty string → null', so({ qualifiers: { Situation: '' } }), null);
  eq('SMT-10g non-canonical value → null (never guessed)', so({ qualifiers: { Situation: 'From a corner' } }), null);
  eq('SMT-10h null event tolerated', so(null), null);
}

// --- SMT-11: situation markers + set-piece tallies ------------------------------
{
  const mk = (id, team, label, sub, loc, sit) => ({
    id, time: id * 100, officialMinute: id, label, team,
    side: team === 'our' ? 'for' : 'against', playerId: null,
    subtype: sub || null, qualifiers: sit ? { Situation: sit } : {}, location: loc
  });
  const sessions = [session('/sp.json', '2025-09-13', 'R', [
    mk(1, 'our', 'Shot', 'On target', { x: 0.85, y: 0.5 }, 'Set piece'),
    mk(2, 'our', 'Goal', null, { x: 0.92, y: 0.48 }, 'Set piece'),
    mk(3, 'our', 'Shot', 'Off target', { x: 0.7, y: 0.3 }, 'Penalty'),
    mk(4, 'our', 'Shot', null, { x: 0.6, y: 0.6 }),                    // unclassified
    mk(5, 'our', 'Shot', null, { x: 0.55, y: 0.55 }, 'Open play'),    // plain dot
    { id: 6, time: 500, label: 'Corner', team: 'our', qualifiers: {} },
    { id: 7, time: 600, label: 'Corner', team: 'opponent', qualifiers: {} }
  ])];
  const map = SM.computeShotMap(sessions);
  const s = map.our.summary;
  eq('SMT-11a our set-piece tallies', [s.setPieceShots, s.setPieceGoals], [1, 1]);
  eq('SMT-11b our penalty tallies', [s.penaltyShots, s.penaltyGoals], [1, 0]);
  eq('SMT-11c our unclassified tallied (open play NOT unclassified)', s.unclassified, 1);
  eq('SMT-11d corners tallied per team', [map.our.summary.corners, map.opponent.summary.corners], [1, 1]);
  const ourSvg = SM.renderPitchSvg(map.our.dots);
  eq('SMT-11e set-piece dots ringed (shot + goal)', (ourSvg.match(/class="sm-ring"/g) || []).length, 2);
  eq('SMT-11f penalty dots badged', (ourSvg.match(/sm-penalty-badge/g) || []).length, 1);
  ok('SMT-11g open-play dot renders plain (no ring/badge)', ourSvg.indexOf('cx="385"') !== -1 &&
    (ourSvg.match(/class="sm-dot /g) || []).length === 5); // 5 dots; only 2 ringed + 1 badged
  const block = SM.renderShotMapBlock(map);
  ok('SMT-11h set-piece tally line', block.indexOf('set piece: 1 shots · 1 goals (ringed)') !== -1);
  ok('SMT-11i penalty tally line', block.indexOf('penalty: 1 shots · 0 goals (P)') !== -1);
  ok('SMT-11j corners in tally', block.indexOf('1 corner') !== -1);
  ok('SMT-11k unclassified note', block.indexOf('1 without situation tagged') !== -1);
  ok('SMT-11l legend carries set-piece markers', block.indexOf('Set piece (ringed)') !== -1 &&
    block.indexOf('Penalty') !== -1);
}

// --- SMT-12: situation determinism + read-only ------------------------------------
{
  const mk = (id, label, sit) => ({ id, time: id * 100, officialMinute: id, label, team: 'our',
    side: 'for', playerId: null, subtype: null, qualifiers: sit ? { Situation: sit } : {},
    location: { x: 0.5, y: 0.5 } });
  const sessions = [session('/sd.json', '2025-09-13', 'R', [
    mk(1, 'Shot', 'Set piece'), mk(2, 'Goal', 'Set piece'), mk(3, 'Shot', null)
  ])];
  const before = JSON.stringify(sessions);
  const a = SM.renderShotMapBlock(SM.computeShotMap(sessions));
  const b = SM.renderShotMapBlock(SM.computeShotMap(sessions));
  ok('SMT-12a deterministic with situations', a === b);
  eq('SMT-12b sessions untouched', JSON.stringify(sessions), before);
}


// --- SMT-13: per-player situation counts (P3 situation tail — ONE implementation
// with the map's own situation read; the CSV's situation columns and the coach
// report's set-piece section consume exactly this counter) --------------------

(function () {
  ok('SMT-13a computeSituationCounts exported', typeof SM.computeSituationCounts === 'function');
  if (typeof SM.computeSituationCounts !== 'function') return;
  const sitSlice = [
    { label: 'Shot', qualifiers: { Situation: 'Set piece' } },
    { label: 'Shot', qualifiers: { Situation: 'Penalty' } },
    { label: 'Goal', qualifiers: { Situation: 'Penalty' } },
    { label: 'Shot', qualifiers: { Situation: 'Open play' } },
    { label: 'Goal', qualifiers: { Situation: 'Open play' } },
    { label: 'Shot' },
    { label: 'Goal' },
    { label: 'GOAL' },                                        // legacy spelling
    { label: 'Goal', qualifiers: { Situation: 'Free kick' } }, // non-canonical → untagged
    { label: 'Goal', qualifiers: { Situation: 7 } },          // wrong type → untagged
    { label: 'Pass', qualifiers: { Situation: 'Set piece' } }, // not a shot event → ignored
    { label: 'Shot', qualifiers: {} }
  ];
  const c = SM.computeSituationCounts(sitSlice);
  eq('SMT-13b set-piece buckets', [c.setPieceShots, c.setPieceGoals, c.penaltyShots, c.penaltyGoals], [1, 0, 1, 1]);
  eq('SMT-13c open-play buckets', [c.openPlayShots, c.openPlayGoals], [1, 1]);
  eq('SMT-13d untagged buckets (incl. legacy + non-canonical)', [c.untaggedShots, c.untaggedGoals], [2, 4]);
  ok('SMT-13e determinism', JSON.stringify(SM.computeSituationCounts(sitSlice)) === JSON.stringify(c));
  const z = SM.computeSituationCounts([]);
  eq('SMT-13f empty slice → honest zeros',
    [z.setPieceShots, z.setPieceGoals, z.penaltyShots, z.penaltyGoals, z.openPlayShots, z.openPlayGoals, z.untaggedShots, z.untaggedGoals],
    [0, 0, 0, 0, 0, 0, 0, 0]);
  eq('SMT-13g non-array input → zeros', SM.computeSituationCounts(null), SM.computeSituationCounts([]));
  const before = JSON.stringify(sitSlice);
  SM.computeSituationCounts(sitSlice);
  ok('SMT-13h read-only (slice untouched)', JSON.stringify(sitSlice) === before);
})();

// --- summary ---------------------------------------------------------------------------------
console.log('\nSHOT-MAP TESTS: ' + pass + '/' + (pass + fail) + ' checks passed');
if (fail > 0) {
  console.log('FAILED:');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
