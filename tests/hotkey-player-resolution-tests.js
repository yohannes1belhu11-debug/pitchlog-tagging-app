// PitchLog / MatchTag — K1 player-resolution tests (spec §5).
// Node, pure-function style. Verifies the season-long owner requirement:
// a TYPED SHIRT NUMBER resolves to a PLAYER IDENTITY — roster-first (R3-A
// overlay wins), global-squad fallback, ambiguity reported (never a silent
// first-match across stores), opponent side NEVER scanned.
//
// Spec: docs/hotkey-tagging-specification.md (PitchLog-HOTKEY-TAGGING-v1.0)
// Under test: src/hotkey-engine.js findOurPlayerByNumber (with src/roster.js
// as the normalization authority — normalizeShirtNumber / normalizeMatchRoster
// semantics reused verbatim, never reimplemented).
//
// Run:  node tests/hotkey-player-resolution-tests.js   (from the pitchlog root)

'use strict';

const path = require('path');

let HK = null, R = null;
try { HK = require(path.join(__dirname, '..', 'src', 'hotkey-engine.js')); } catch (e) { HK = null; }
try { R = require(path.join(__dirname, '..', 'src', 'roster.js')); } catch (e) { R = null; }

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(name + (detail ? (' :: ' + detail) : '')); }
}
function eq(name, got, want) {
  ok(name, JSON.stringify(got) === JSON.stringify(want), 'got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want));
}

if (!HK || !R) { console.error('hotkey-player-resolution-tests: engine or roster failed to load'); process.exit(1); }

// ---- fixtures -------------------------------------------------------------
// Raw (non-canonical on purpose): shirtNumber as STRING on one entry — the
// roster's normalizeShirtNumber must make it resolve exactly like a number.
const RAW_ROSTER = {
  our: [
    { playerId: 'player_7', displayName: 'Abebe Bikila', shirtNumber: '7', position: 'FW', role: '', status: 'starter' },
    { playerId: 'player_10', displayName: 'Kebede', shirtNumber: 10, position: 'MF', role: '', status: 'on' }
  ],
  opponent: [
    { playerId: 'match_opp_1', displayName: 'OppKeeper', shirtNumber: 1, position: 'GK', role: '', status: 'starter' }
  ]
};
const roster = R.normalizeMatchRoster(RAW_ROSTER);

// Malformed-roster probe: an opponent id inside the our array (defensive —
// the namespace filter must keep it unresolvable, spec §5.4).
const RAW_MALFORMED = {
  our: [
    { playerId: 'player_7', displayName: 'Abebe Bikila', shirtNumber: 7, position: 'FW', role: '', status: 'starter' },
    { playerId: 'match_opp_9', displayName: 'StrayOpp', shirtNumber: 9, position: '', role: '', status: 'starter' }
  ],
  opponent: []
};

const SQUAD = [
  { id: 'player_9', number: '9', name: 'Abebe' },
  { id: 'player_6', number: 6, name: 'Tulu' }
];

console.log('== A. roster-first resolution ==');
{
  eq('A1 roster hit (number stored as STRING resolves like a number)', HK.findOurPlayerByNumber(roster, SQUAD, '7'),
    { found: true, playerId: 'player_7', displayName: 'Abebe Bikila', source: 'match-roster' });
  eq('A2 roster hit (numeric shirtNumber)', HK.findOurPlayerByNumber(roster, SQUAD, '10'),
    { found: true, playerId: 'player_10', displayName: 'Kebede', source: 'match-roster' });

  const deep = HK.findOurPlayerByNumber(RAW_ROSTER, SQUAD, '7'); // raw, non-normalized input
  ok('A3 raw roster input is normalized defensively (same answer)', deep.found === true && deep.playerId === 'player_7', '');
}

console.log('== B. squad fallback ==');
{
  eq('B1 number not on any roster entry falls back to the squad', HK.findOurPlayerByNumber(roster, SQUAD, '9'),
    { found: true, playerId: 'player_9', displayName: 'Abebe', source: 'global-squad' });
  eq('B2 squad number stored as a NUMBER resolves too', HK.findOurPlayerByNumber(roster, SQUAD, '6'),
    { found: true, playerId: 'player_6', displayName: 'Tulu', source: 'global-squad' });
  eq('B3 no squad at all -> not-found', HK.findOurPlayerByNumber(roster, [], '9'), { found: false, reason: 'not-found' });
}

console.log('== C. ambiguity is reported, never silently resolved ==');
{
  const dupRoster = R.normalizeMatchRoster({ our: [
    { playerId: 'a', displayName: 'First', shirtNumber: 8, position: '', role: '', status: 'on' },
    { playerId: 'b', displayName: 'Second', shirtNumber: '8', position: '', role: '', status: 'bench' }
  ], opponent: [] });
  eq('C1 two our-players with the same number -> ambiguous', HK.findOurPlayerByNumber(dupRoster, SQUAD, '8'), { found: false, reason: 'ambiguous' });

  const dupSquad = [
    { id: 'x1', number: '5', name: 'One' },
    { id: 'x2', number: 5, name: 'Two' }
  ];
  eq('C2 two squad players with the same number -> ambiguous', HK.findOurPlayerByNumber(roster, dupSquad, '5'), { found: false, reason: 'ambiguous' });
}

console.log('== D. namespace isolation (opponent never scanned) ==');
{
  // #1 exists ONLY on the opponent side of the roster: must be not-found —
  // hotkey tagging attributes to OUR players only (spec §5.4).
  eq('D1 opponent-only number is not-found', HK.findOurPlayerByNumber(roster, SQUAD, '1'), { found: false, reason: 'not-found' });
  // A malformed roster carrying an opponent id inside `our` must ALSO stay
  // unresolvable (the defensive namespace filter, spec §5.4):
  eq('D2 malformed-roster opponent id in our[] is not-found (squad has no #9-miss either)',
    HK.findOurPlayerByNumber(RAW_MALFORMED, [], '9'), { found: false, reason: 'not-found' });
  // Even when an OPPONENT number collides with a squad number, the squad
  // fallback only answers for numbers the roster does NOT carry at all:
  eq('D3 roster miss + squad hit wins regardless of opponent entries', HK.findOurPlayerByNumber(roster, SQUAD, '9').source, 'global-squad');
}

console.log('== E. invalid input ==');
{
  eq('E1 empty string', HK.findOurPlayerByNumber(roster, SQUAD, ''), { found: false, reason: 'invalid' });
  eq('E2 letters in the number', HK.findOurPlayerByNumber(roster, SQUAD, '12x'), { found: false, reason: 'invalid' });
  eq('E3 null input', HK.findOurPlayerByNumber(roster, SQUAD, null), { found: false, reason: 'invalid' });
  eq('E4 zero-padded number normalizes (007 -> 7)', HK.findOurPlayerByNumber(roster, SQUAD, '007'),
    { found: true, playerId: 'player_7', displayName: 'Abebe Bikila', source: 'match-roster' });
}

console.log('== F. purity ==');
{
  const beforeR = JSON.stringify(RAW_ROSTER);
  const beforeS = JSON.stringify(SQUAD);
  HK.findOurPlayerByNumber(RAW_ROSTER, SQUAD, '7');
  HK.findOurPlayerByNumber(RAW_ROSTER, SQUAD, '9');
  ok('F1 roster input never mutated', JSON.stringify(RAW_ROSTER) === beforeR, '');
  ok('F2 squad input never mutated', JSON.stringify(SQUAD) === beforeS, '');
}

// ---- Summary --------------------------------------------------------------
function finish() {
  console.log('\n---- hotkey-player-resolution tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log('  ✗ ' + f));
  }
  process.exit(fail ? 1 : 0);
}
finish();
