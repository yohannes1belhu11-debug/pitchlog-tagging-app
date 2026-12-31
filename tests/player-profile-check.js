#!/usr/bin/env node
// =============================================================================
// PitchLog — Player Profile engine check (fresh-menu item 1, "player profile
// drill-down"). RED-first then green. Spec:
// docs/player-profile-specification.md (PitchLog-PLAYER-PROFILE-v1.0).
//
// Engine under test: src/player-profile.js — window.PlayerProfileEngine /
// module.exports (loads AFTER opponent-scout.js and BEFORE match-analysis.js;
// every season number comes from the REAL Player & Season Core output
// verbatim; the shot dots + SVG come from ShotMapEngine — one implementation).
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

const SME = require(path.join(__dirname, '..', 'src', 'shot-map.js'));
const PSE = require(path.join(__dirname, '..', 'src', 'player-season.js'));

// RED-first: the engine may not exist yet — every check then FAILS.
let PPE = null;
try { PPE = require(path.join(__dirname, '..', 'src', 'player-profile.js')); } catch (e) { PPE = null; }

const jsdomDir = process.env.JSDOM_PATH
  ? process.env.JSDOM_PATH
  : path.join(__dirname, '.jsdom-scratch', 'node_modules');
let JSDOM = null;
try { JSDOM = require(path.join(jsdomDir, 'jsdom')).JSDOM; } catch (e) { JSDOM = null; }

let pass = 0, fail = 0, failures = [];
function ok(label, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(label + (detail ? ' — ' + detail : '')); }
}
function eq(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(label, a === e, 'actual=' + a + ' expected=' + e);
}
function has(label, cond) { ok(label, !!cond); }
const PP = PPE || { computePlayerProfile: null, renderPlayerProfileHtml: null };

// ---------------------------------------------------------------------------
// Fixture builders (conventions mirrored from tests/opponent-scout-check.js)
// ---------------------------------------------------------------------------

const SQUAD_A = [
  { id: 'p1', number: '1', name: 'G. Tesfaye' },
  { id: 'p2', number: '2', name: '<b>&"X' },          // hostile name (user data)
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p9', number: '9', name: 'S. Bekele' }
];
const XI_A = [
  { position: 'GK', playerId: 'p1' },
  { position: 'ST', playerId: 'p8' },
  { position: 'LB', playerId: 'p2' }   // p9: squad-listed, subbed ON later (not XI)
];
const SQUAD_B = [
  { id: 'p1', number: '1', name: 'G. Tesfaye' },
  { id: 'p8', number: '8', name: 'M. Ahmed' },
  { id: 'p10', number: '10', name: 'B. Kebede' }         // never plays — UNUSED_SUB
];
const XI_B = [
  { position: 'GK', playerId: 'p1' },
  { position: 'ST', playerId: 'p8' }
];
const SQUAD_C = [
  { id: 'p1', number: '1', name: 'G. Tesfaye' },
  { id: 'p8', number: '8', name: 'Mohammed Ahmed' },     // name variant for p8
  { id: 'p9', number: '9', name: 'S. Bekele' }
];
const XI_C = [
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
    playerId: spec.playerId || null, playerOffId: spec.playerOffId || null, playerOnId: spec.playerOnId || null,
    side: spec.team === 'our' ? 'for' : (spec.team === 'opponent' ? 'against' : null),
    team: spec.team || null, sequenceId: null,
    scoreForBefore: spec.sfb || 0, scoreAgainstBefore: spec.sab || 0,
    scoreForAfter: (spec.sfa === undefined ? null : spec.sfa),
    scoreAgainstAfter: (spec.saa === undefined ? null : spec.saa),
    isInterval: false, startTime: null, endTime: null, outcome: null
  };
}
function shotEv(time, team, playerId, subtype, location, situation) {
  return ev({ time, label: 'Shot', team, playerId, subtype, location,
    qualifiers: situation ? { Situation: situation } : {} });
}
function goalEv(time, team, playerId, location, situation) {
  return ev({ time, label: 'Goal', team, playerId, location,
    qualifiers: situation ? { Situation: situation } : {} });
}
function subOnEv(time, onId, offId) {
  return ev({ time, label: 'Sub', team: 'our', playerOnId: onId, playerOffId: offId, playerId: null });
}
function ftClock() {
  return { clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false,
    period: 'FT', scoreFor: 0, scoreAgainst: 0, videoSyncOffset: 0,
    selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 };
}
function mkSession(opts) {
  // opts: { sourceFile, date, opponent, squad, xi, events }
  return {
    sourceFile: opts.sourceFile,
    __savedAt: opts.date + 'T20:00:00Z',
    __schemaVersion: 3,
    videoPath: null,
    tags: [],
    events: opts.events,
    squad: opts.squad,
    matchInfo: {
      competition: 'League', date: opts.date, opponent: opts.opponent, venue: 'V',
      homeAway: opts.homeAway || 'home', ourScore: '', opponentScore: '',
      formation: '4-3-3', startingXI: opts.xi
    },
    matchClock: ftClock()
  };
}

// Match A — p8: 2 shots + 1 goal (all located), one set-piece pair; p9 subbed
// ON at 2700s; an OPPONENT shot carrying playerId 'p8' (identity collision —
// must never reach p8's profile dots).
const matchA = mkSession({
  sourceFile: '/a.json', date: '2026-01-10', opponent: 'Riverside FC', homeAway: 'home',
  squad: SQUAD_A, xi: XI_A,
  events: [
    shotEv(600, 'our', 'p8', 'On target', { x: 0.85, y: 0.5 }, 'Open play'),
    shotEv(900, 'our', 'p8', 'Off target', { x: 0.7, y: 0.3 }, 'Set piece'),
    goalEv(1800, 'our', 'p8', { x: 0.92, y: 0.48 }, 'Set piece'),
    shotEv(2000, 'opponent', 'p8', 'On target', { x: 0.15, y: 0.5 }, 'Open play'),
    subOnEv(2700, 'p9', 'p2')
  ]
});

// Match B — p8: 1 UNLOCATED shot (unknown outcome); p10 squad-listed never
// plays (UNUSED_SUB, minutes UNAVAILABLE); 2 Passes for p8.
const matchB = mkSession({
  sourceFile: '/b.json', date: '2026-01-17', opponent: 'Northport', homeAway: 'away',
  squad: SQUAD_B, xi: XI_B,
  events: [
    shotEv(600, 'our', 'p8', null, null, null),
    ev({ time: 800, label: 'Pass', team: 'our', playerId: 'p8', subtype: 'Successful' }),
    ev({ time: 900, label: 'Pass', team: 'our', playerId: 'p8', subtype: 'Unsuccessful' })
  ]
});

// Match C — no opponent recorded ('' → '(no opponent)'); p8 name variant; one
// located open-play shot.
const matchC = mkSession({
  sourceFile: '/c.json', date: '2026-01-24', opponent: '', homeAway: 'home',
  squad: SQUAD_C, xi: XI_C,
  events: [
    shotEv(700, 'our', 'p8', 'Blocked', { x: 0.6, y: 0.4 }, 'Open play'),
    ev({ time: 750, label: 'Pass', team: 'our', playerId: 'p8', subtype: 'Successful' })
  ]
});

const SESSIONS = [matchA, matchB, matchC];

// The REAL season engine output (the authority the profile must project).
// Precondition (not a module check): a broken fixture aborts the harness —
// the RED verdict below is about the module, never the fixture.
let PS = null;
try { PS = PSE.computeSeason(SESSIONS); } catch (e) { PS = null; }
if (!PS || !PS.players || !PS.players.p8) {
  console.error('fixture broken: computeSeason did not produce a p8 record');
  process.exit(2);
}

// The profile under test.
let PROF = null, HTML = '';
try { PROF = PP.computePlayerProfile(SESSIONS, PS, 'p8'); } catch (e) { PROF = null; }
try { HTML = PP.renderPlayerProfileHtml(PROF); } catch (e) { HTML = ''; }

// =============================================================================
(async () => {
  console.log('== Player Profile — engine check ==\n');

  // --- E1: UMD / Node surface -----------------------------------------------
  has('E1a module loads under Node require', !!PPE);
  ok('E1b exports computePlayerProfile + renderPlayerProfileHtml',
    typeof PP.computePlayerProfile === 'function' && typeof PP.renderPlayerProfileHtml === 'function');

  // --- E4: found + verbatim reference laws (PS the authority) -----------------
  has('E4b profile found for a known player', !!PROF && PROF.found === true);
  ok('E4c player is the PS record VERBATIM (reference identity)',
    !!PROF && PROF.player === PS.players.p8);
  ok('E4d playerId echoed', !!PROF && PROF.playerId === 'p8');
  ok('E4e matchRows are the player\'s PS playerMatchRecords (reference identity)',
    !!PROF && PROF.matchRows.length === 3 &&
    PROF.matchRows[0] === PS.playerMatchRecords.filter((r) => r.playerId === 'p8')[0] &&
    PROF.matchRows[2] === PS.playerMatchRecords.filter((r) => r.playerId === 'p8')[2]);
  ok('E4f matchRows in season order (matchIndex ascending)',
    !!PROF && PROF.matchRows.map((r) => r.matchIndex).join(',') === '0,1,2');
  ok('E4g every matchRow belongs to the player',
    !!PROF && PROF.matchRows.every((r) => r.playerId === 'p8'));

  // --- E3: honest not-found ---------------------------------------------------
  const nf1 = PPE ? PP.computePlayerProfile(SESSIONS, PS, 'nope') : null;
  const nf2 = PPE ? PP.computePlayerProfile(SESSIONS, null, 'p8') : null;
  const nf3 = PPE ? PP.computePlayerProfile(SESSIONS, {}, 'p8') : null;
  eq('E3a unknown playerId → found:false', nf1 && nf1.found, false);
  eq('E3b null PS → found:false', nf2 && nf2.found, false);
  eq('E3c malformed PS → found:false', nf3 && nf3.found, false);
  ok('E3d found:false renders the honest message (never an empty shell)',
    typeof PP.renderPlayerProfileHtml === 'function' &&
    /no player record/i.test(PP.renderPlayerProfileHtml(nf1)));

  // --- E5: participation hand oracles (from the built events) -----------------
  ok('E5a p8 apps = 3 (starter × 3)',
    !!PROF && PROF.player.appearances === 3);
  ok('E5b p8 starts = 3', !!PROF && PROF.player.starts === 3);
  ok('E5c p8 sub apps = 0', !!PROF && PROF.player.substituteAppearances === 0);
  ok('E5d p8 minutes 270 reliable (3 × FT 90)',
    !!PROF && PROF.player.minutes.reliableMinutes === 270 &&
    PROF.player.minutes.quality === 'RELIABLE');

  // --- E6: the shot-dot filter law (one implementation — ShotMapEngine) -------
  const map = SME.computeShotMap(SESSIONS);
  const expectedDots = map.our.dots.filter((d) => d.playerId === 'p8');
  ok('E6a shotMap present (ShotMapEngine loaded)',
    !!PROF && !!PROF.shotMap && Array.isArray(PROF.shotMap.dots));
  ok('E6b dots = the map\'s our-team p8 dots (count oracle: 5 incl. 1 unlocated)',
    !!PROF && !!PROF.shotMap && PROF.shotMap.dots.length === expectedDots.length &&
    PROF.shotMap.dots.length === 5,
    'dots=' + (PROF && PROF.shotMap ? PROF.shotMap.dots.length : 'n/a'));
  ok('E6c every dot is our-team p8 (opponent collision shot excluded)',
    !!PROF && !!PROF.shotMap && PROF.shotMap.dots.every((d) => d.playerId === 'p8' && d.team === 'our'));
  ok('E6d dot identity: dots are the map\'s dot objects (field-equal, same order)',
    !!PROF && !!PROF.shotMap && JSON.stringify(PROF.shotMap.dots) === JSON.stringify(expectedDots));

  // --- E7/E8: SVG identity + summary projection oracles ----------------------
  ok('E7 svg is ShotMapEngine.renderPitchSvg over the filtered dots (byte-identical)',
    !!PROF && !!PROF.shotMap && PROF.shotMap.svg === SME.renderPitchSvg(expectedDots));
  const s = PROF && PROF.shotMap ? PROF.shotMap.summary : null;
  eq('E8a summary.shots = 4 (A2 + B1 + C1)', s && s.shots, 4);
  eq('E8b summary.goals = 1 (A)', s && s.goals, 1);
  eq('E8c summary.unlocated = 1 (B)', s && s.unlocated, 1);
  eq('E8d summary.onTarget = 1 (A)', s && s.onTarget, 1);
  eq('E8e summary.offTarget = 1 (A)', s && s.offTarget, 1);
  eq('E8f summary.blocked = 1 (C)', s && s.blocked, 1);
  eq('E8g summary.unknownOutcome = 1 (B)', s && s.unknownOutcome, 1);
  eq('E8h summary.setPieceShots = 1 (A)', s && s.setPieceShots, 1);
  eq('E8i summary.setPieceGoals = 1 (A)', s && s.setPieceGoals, 1);

  // --- E9/E10: rendered HTML laws ---------------------------------------------
  ok('E9a HTML: identity header carries the name + number',
    HTML.indexOf('M. Ahmed') !== -1 && HTML.indexOf('(8)') !== -1);
  ok('E9b HTML: name-variant disclosure (p8 varies in match C)',
    /name varies between matches/i.test(HTML) && HTML.indexOf('Mohammed Ahmed') !== -1);
  ok('E9c HTML: unlocated shots counted + reported (the map law)',
    /1 not placed on the pitch yet/.test(HTML));
  ok('E9d HTML: the per-90 universe sentence (RELIABLE minutes only)',
    /RELIABLE minutes only/i.test(HTML) && /matches included/i.test(HTML));
  ok('E9e HTML: the (no opponent) honest bucket in the match table',
    HTML.indexOf('(no opponent)') !== -1);
  ok('E9f HTML: match-by-match table has one row per matchRow',
    (HTML.match(/class="pp-match-row"/g) || []).length === 3);
  ok('E9g HTML: set-piece note present (1 set-piece shot + 1 goal)',
    /set piece/i.test(HTML));

  // hostile-name player (p2) — escaping oracle
  let PROF2 = null, HTML2 = '';
  try { PROF2 = PP.computePlayerProfile(SESSIONS, PS, 'p2'); HTML2 = PP.renderPlayerProfileHtml(PROF2); } catch (e) { /* RED */ }
  ok('E10a hostile name profile found', !!PROF2 && PROF2.found === true);
  ok('E10b hostile name escaped everywhere (&lt;b&gt; present, no raw <b> from it)',
    HTML2.indexOf('&lt;b&gt;') !== -1 && HTML2.indexOf('<b>') === -1);
  ok('E10c hostile quotes escaped (&quot; present)', HTML2.indexOf('&quot;') !== -1);
  ok('E10d no raw script injection surface from user data',
    !!PROF2 && HTML2.indexOf('<script') === -1);

  // --- E11: the '—' law (minutes unavailable) ---------------------------------
  let PROF10 = null, HTML10 = '';
  try { PROF10 = PP.computePlayerProfile(SESSIONS, PS, 'p10'); HTML10 = PP.renderPlayerProfileHtml(PROF10); } catch (e) { /* RED */ }
  ok('E11a unused-sub player found (UNUSED_SUB status word)',
    !!PROF10 && /unused sub/i.test(HTML10));
  ok('E11b minutes UNAVAILABLE render the em-dash (never a guessed 0)',
    !!PROF10 && PROF10.player.minutes.quality === 'UNAVAILABLE' &&
    /Minutes[\s\S]{0,300}—/.test(HTML10) &&
    /Minutes<\/td>\s*<td>—<\/td>/.test(HTML10));

  // --- E12: sub player statuses ------------------------------------------------
  let PROF9 = null, HTML9 = '';
  try { PROF9 = PP.computePlayerProfile(SESSIONS, PS, 'p9'); HTML9 = PP.renderPlayerProfileHtml(PROF9); } catch (e) { /* RED */ }
  ok('E12a p9 apps = 2 (1 sub + 1 start)', !!PROF9 && PROF9.player.appearances === 2);
  ok('E12b sub-on status word present (match A)', /sub on/i.test(HTML9));
  ok('E12c started status word present (match C)', /started/i.test(HTML9));

  // --- E13: tagged-events tally (byLabel sums, count desc then label asc) ------
  // p8 hand oracle: Shot × 5 (4 OUR shots + the hostile OPPONENT event that
  // reuses playerId 'p8' — PS attributes by raw playerId, team aside; the shot
  // MAP excludes it by the team law — the two laws are deliberately distinct),
  // Goal × 1, Pass × 3.
  const tallyHtml = (HTML.match(/class="pp-tally"[\s\S]*?<\/div>/) || [''])[0];
  ok('E13a tally section present', /pp-tally/.test(HTML));
  ok('E13b Shot × 5 rendered (4 ours + the PS-attributed collision event)',
    /Shot × 5/.test(tallyHtml));
  ok('E13c Goal × 1 rendered', /Goal × 1/.test(tallyHtml));
  ok('E13d Pass × 3 rendered', /Pass × 3/.test(tallyHtml));
  ok('E13e ordering: count desc (Shot 5 before Pass 3 before Goal 1)',
    /Shot × 5[\s\S]*Pass × 3[\s\S]*Goal × 1/.test(tallyHtml),
    'tally=' + tallyHtml.slice(0, 160));
  ok('E13f zero labels never rendered (no "× 0")',
    /pp-tally/.test(HTML) && !/× 0/.test(tallyHtml));

  // --- E15/E16: determinism + no mutation ---------------------------------------
  let PS2 = null, PROF_AGAIN = null;
  try {
    const before = JSON.stringify(SESSIONS);
    const psBefore = JSON.stringify(PS);
    PS2 = PSE.computeSeason(SESSIONS.map((m) => JSON.parse(JSON.stringify(m))));
    PROF_AGAIN = PP.computePlayerProfile(SESSIONS, PS, 'p8');
    ok('E15a determinism: two runs deep-equal (modulo PS identity)',
      JSON.stringify(PROF_AGAIN) === JSON.stringify(PROF));
    ok('E16a sessions never mutated', JSON.stringify(SESSIONS) === before);
    ok('E16b PS never mutated', JSON.stringify(PS) === psBefore);
  } catch (e) {
    ok('E15/E16 determinism + no-mutation (threw: ' + e.message + ')', false);
  }
  ok('E15b computeSeason itself deterministic across runs',
    !!PROF_AGAIN && !!PS2 &&
    JSON.stringify(PS2.players.p8) === JSON.stringify(PS.players.p8));

  // --- E18: data quality surfaced ------------------------------------------------
  ok('E18 data-quality status surfaced in the HTML', /data quality/i.test(HTML));

  // --- E2/E19: UMD browser attach + absent-ShotMapEngine honesty -----------------
  if (JSDOM) {
    let src = '';
    try { src = fs.readFileSync(path.join(__dirname, '..', 'src', 'player-profile.js'), 'utf-8'); }
    catch (e) { src = ''; /* RED: module absent — the attach checks below fail honestly */ }
    const bootDom = (withMap) => {
      const dom = new JSDOM('<!doctype html><html><body></body></html>',
        { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
      if (withMap) dom.window.eval(fs.readFileSync(path.join(__dirname, '..', 'src', 'shot-map.js'), 'utf-8'));
      dom.window.eval(src);
      return dom.window;
    };
    try {
      const w1 = bootDom(false); // ShotMapEngine ABSENT
      ok('E2a window.PlayerProfileEngine attaches under jsdom',
        typeof w1.PlayerProfileEngine === 'object' &&
        typeof w1.PlayerProfileEngine.computePlayerProfile === 'function');
      const pNoMap = w1.PlayerProfileEngine.computePlayerProfile(SESSIONS, PS, 'p8');
      ok('E2b absent ShotMapEngine → shotMap null (honest, no crash)',
        !!pNoMap && pNoMap.found === true && pNoMap.shotMap === null);
      ok('E2c absent map renders the honest engine-absent note',
        /not loaded/i.test(w1.PlayerProfileEngine.renderPlayerProfileHtml(pNoMap)));
      const w2 = bootDom(true); // ShotMapEngine PRESENT
      ok('E19 window-attach profile deep-equals the Node require profile',
        JSON.stringify(w2.PlayerProfileEngine.computePlayerProfile(SESSIONS, PS, 'p8')) ===
        JSON.stringify(PROF));
    } catch (e) {
      ok('E2/E19 jsdom UMD oracles (threw: ' + e.message + ')', false);
    }
  } else {
    ok('E2/E19 jsdom available for UMD oracles', false, 'jsdom scratch missing');
  }

  // ---------------------------------------------------------------------------
  console.log('\n---- player-profile-check: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail > 0) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log('  - ' + f));
    process.exit(1);
  }
  process.exit(0);
})();
