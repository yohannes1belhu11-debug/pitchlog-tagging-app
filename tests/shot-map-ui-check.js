#!/usr/bin/env node
// =============================================================================
// Season Shot Map — UI wiring check (jsdom) (register P3 item "shot map on
// the board"). Boots the REAL index.html with the full engine chain (now
// including shot-map.js before renderer.js) and a stubbed window.matchtag,
// then pins the Season view surface:
//
//   - load order: shot-map.js sits AFTER season-report.js and BEFORE
//     renderer.js (same-slot law);
//   - the season modal carries the shot map section;
//   - loading sessions renders both pitches with the right dot counts,
//     tooltips (per-session identity), and the unlocated note;
//   - the empty state is actionable; rendering is deterministic.
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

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

const srcDir = path.join(__dirname, '..', 'src');
const html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf-8');
const readSrc = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');
const sources = ['integrity.js', 'roster.js', 'analytics.js', 'player-season.js', 'recent-form.js',
  'pass-endlocation.js', 'duel-metrics.js', 'season-csv.js', 'season-report.js', 'shot-map.js',
  'tag-core.js', 'analytics-view.js', 'renderer.js'];

let pass = 0, fail = 0, failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(name + (detail ? ' — ' + detail : '')); }
}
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

// https origin: opaque file:// origins get no localStorage in jsdom (same
// rationale as the season-report UI check). Nothing fetches resources.
async function boot(loadMultiple) {
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
  const win = dom.window;
  win.matchtag = baseStub({
    loadMultipleSessions: async () => loadMultiple ? JSON.parse(JSON.stringify(loadMultiple)) : []
  });
  sources.forEach((f) => win.eval(readSrc(f)));
  await sleep(250);
  return { dom, win, doc: win.document };
}

// ---- fixtures -----------------------------------------------------------------

function shot(id, time, minute, team, playerId, subtype, location, situation) {
  return { id, time, videoTime: time, matchTime: time, matchSeconds: time,
    officialMinute: minute, second: Math.floor(time) % 60, period: time < 2700 ? '1H' : '2H',
    label: 'Shot', subtype, qualifiers: situation ? { Situation: situation } : {}, location,
    playerId: playerId || null, playerOffId: null, playerOnId: null,
    side: team === 'our' ? 'for' : (team === 'opponent' ? 'against' : null),
    team, sequenceId: null, scoreForBefore: 0, scoreAgainstBefore: 0,
    scoreForAfter: null, scoreAgainstAfter: null, isInterval: false, startTime: null, endTime: null, outcome: null };
}

function goal(id, time, minute, team, playerId, location, situation) {
  const s = shot(id, time, minute, team, playerId, null, location, situation);
  s.label = 'Goal';
  return s;
}

function corner(id, time, team, location) {
  return { id, time, videoTime: time, matchTime: time, matchSeconds: time,
    officialMinute: Math.floor(time / 60), second: Math.floor(time) % 60, period: time < 2700 ? '1H' : '2H',
    label: 'Corner', subtype: null, qualifiers: {}, location: location || null,
    playerId: null, playerOffId: null, playerOnId: null,
    side: team === 'our' ? 'for' : 'against', team,
    sequenceId: null, scoreForBefore: 0, scoreAgainstBefore: 0,
    scoreForAfter: null, scoreAgainstAfter: null, isInterval: false, startTime: null, endTime: null, outcome: null };
}

function matchSession(sourceFile, date, opponent, extraEvents) {
  const events = [
    shot(1, 600, 10, 'our', 'p8', 'On target', { x: 0.85, y: 0.5 }, 'Open play'),
    shot(2, 900, 15, 'our', 'p8', 'Off target', { x: 0.7, y: 0.3 }, 'Set piece'),
    shot(3, 1200, 20, 'our', 'p9', null, null), // unlocated + unknown outcome + unclassified situation
    goal(4, 1800, 30, 'our', 'p8', { x: 0.92, y: 0.48 }, 'Set piece'),
    shot(5, 2100, 35, 'opponent', null, 'Blocked', { x: 0.15, y: 0.6 }, 'Penalty'),
    goal(6, 3000, 50, 'opponent', null, { x: 0.08, y: 0.52 }, 'Penalty'),
    corner(7, 700, 'our', { x: 0.9, y: 0.08 }),
    corner(8, 1300, 'our', null), // unlocated corner still tallies
    corner(9, 2200, 'opponent', { x: 0.1, y: 0.9 })
  ].concat(extraEvents || []);
  return {
    sourceFile,
    __savedAt: date + 'T20:00:00Z',
    __schemaVersion: 3,
    videoPath: null,
    tags: [],
    events,
    squad: [
      { id: 'p8', number: '8', name: 'M. Ahmed' },
      { id: 'p9', number: '9', name: 'S. Bekele' }
    ],
    matchInfo: {
      competition: 'League', date, opponent, venue: 'V', homeAway: 'home',
      ourScore: '1', opponentScore: '1', formation: '4-3-3', startingXI: []
    },
    matchClock: {
      clockStartedAt: null, clockBaseSeconds: 5400, clockRunning: false,
      period: 'FT', scoreFor: 1, scoreAgainst: 1, videoSyncOffset: 0,
      selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1
    }
  };
}

// =============================================================================
(async () => {
  console.log('== Season shot map — Season view UI wiring check ==\n');

  // --- SUI-1: script order (same-slot law) ------------------------------------
  const posReport = html.indexOf('<script src="season-report.js"></script>');
  const posMap = html.indexOf('<script src="shot-map.js"></script>');
  const posRenderer = html.indexOf('<script src="renderer.js"></script>');
  ok('SUI-1a shot-map.js tag exists', posMap !== -1);
  ok('SUI-1b after season-report.js, before renderer.js', posReport !== -1 && posRenderer !== -1 &&
    posReport < posMap && posMap < posRenderer,
    'report=' + posReport + ' map=' + posMap + ' renderer=' + posRenderer);
  ok('SUI-1c modal has the shot map section', html.indexOf('id="seasonShotMap"') !== -1);

  // --- SUI-2: happy path ---------------------------------------------------------
  const m1 = matchSession('/ui-a.json', '2025-09-13', 'Riverside FC');
  const m2 = matchSession('/ui-b.json', '2025-09-20', 'Northport');
  const { win, doc } = await boot([m1, m2]);

  ok('SUI-2a engine exposed', typeof win.ShotMapEngine === 'object' &&
    typeof win.ShotMapEngine.renderShotMapBlock === 'function');

  clickOn(win, doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(win, doc.getElementById('btnAddSeasonMatches'));
  await sleep(300);

  const section = doc.getElementById('seasonShotMap');
  ok('SUI-2b section rendered', section.innerHTML.length > 500, 'len=' + section.innerHTML.length);
  const cards = section.querySelectorAll('.shot-map-card');
  ok('SUI-2c two pitch cards', cards.length === 2);
  const dots = section.querySelectorAll('circle.sm-dot:not(.sm-legend-dot *)');
  // each svg carries its dots; legend dots live in .sm-legend-dot svg circles
  const pitchDots = Array.from(section.querySelectorAll('.sm-pitch circle.sm-dot'));
  ok('SUI-2d dot count = located events across both pitches (2 sessions × 5 located)', pitchDots.length === 10,
    'dots=' + pitchDots.length);
  ok('SUI-2e goal dots styled (2 goals × 2 sessions × 2 pitches, legend excluded)',
    section.querySelectorAll('.sm-pitch .sm-dot.sm-goal').length === 4);
  ok('SUI-2f card titles + T2 labels', section.textContent.indexOf('Our shots (attack →)') !== -1 &&
    section.textContent.indexOf('Opponent shots (attack →)') !== -1);
  ok('SUI-2g per-session identity in tooltips', section.innerHTML.indexOf('M. Ahmed') !== -1);
  ok('SUI-2h unlocated note shown', section.textContent.indexOf('not placed on the pitch yet') !== -1);
  ok('SUI-2i match labels in tooltips', section.innerHTML.indexOf('2025-09-13 vs Riverside FC') !== -1 &&
    section.innerHTML.indexOf('2025-09-20 vs Northport') !== -1);
  ok('SUI-2j no external references', !/https?:\/\/|@import|<script/i.test(section.innerHTML));
  ok('SUI-2k no NaN/undefined', !/NaN|undefined/.test(section.innerHTML));

  // determinism across re-renders (same sessions)
  const first = section.innerHTML;
  clickOn(win, doc.getElementById('btnSeasonView'));
  await sleep(50);
  ok('SUI-2l deterministic re-render', doc.getElementById('seasonShotMap').innerHTML === first);

  // --- SUI-5: set-piece situation (P3 era) --------------------------------------
  // per session: our = 1 set-piece shot (ring) + 1 set-piece goal (ring);
  // opp = 1 penalty shot (P) + 1 penalty goal (P); shot1 Open play = plain.
  ok('SUI-5a set-piece rings (2 per session on our pitch)', section.querySelectorAll('.sm-pitch .sm-ring').length === 4);
  ok('SUI-5b penalty P badges (2 per session on opp pitch)', section.querySelectorAll('.sm-pitch .sm-penalty-badge').length === 4);
  ok('SUI-5c open-play dots stay plain (10 dots − 4 ringed − 4 badged)',
    pitchDots.length === 10 && section.querySelectorAll('.sm-pitch .sm-ring').length === 4 &&
    section.querySelectorAll('.sm-pitch .sm-penalty-badge').length === 4);
  ok('SUI-5d set-piece tally lines', section.textContent.indexOf('set piece: 2 shots · 2 goals (ringed)') !== -1 &&
    section.textContent.indexOf('penalty: 2 shots · 2 goals (P)') !== -1 &&
    section.textContent.indexOf('4 corners') !== -1 &&
    section.textContent.indexOf('2 without situation tagged') !== -1);
  ok('SUI-5e tooltips carry situation', section.innerHTML.indexOf('On target (Open play)') !== -1 &&
    section.innerHTML.indexOf('Goal (Set piece)') !== -1);
  ok('SUI-5f legend carries set-piece markers', section.textContent.indexOf('Set piece (ringed)') !== -1 &&
    section.textContent.indexOf('Penalty') !== -1);

  // --- SUI-3: removing a session re-renders the map -------------------------------
  const removeBtn = section; // no-op reference guard
  const rows = doc.querySelectorAll('#seasonMatchList .season-match-remove');
  ok('SUI-3a two sessions listed', rows.length === 2);
  rows[0].dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  await sleep(200);
  const after = doc.getElementById('seasonShotMap').innerHTML;
  ok('SUI-3b map updates on removal', after !== first &&
    after.indexOf('2025-09-13 vs Riverside FC') === -1 &&
    after.indexOf('2025-09-20 vs Northport') !== -1);

  // --- SUI-4: empty state -----------------------------------------------------------
  const b2 = await boot([]);
  clickOn(b2.win, b2.doc.getElementById('btnSeasonView'));
  await sleep(100);
  ok('SUI-4a empty state actionable', /Load one or more match sessions above to see the shot map/.test(
    b2.doc.getElementById('seasonShotMap').textContent));

  // --- summary -----------------------------------------------------------------------
  console.log('\nSHOT-MAP UI CHECK: ' + pass + '/' + (pass + fail) + ' checks passed');
  if (fail > 0) {
    console.log('FAILED:');
    failures.forEach((f) => console.log('  - ' + f));
  }
  process.exit(fail > 0 ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
