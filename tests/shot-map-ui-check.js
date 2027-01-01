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
  'opponent-scout.js', 'tag-core.js', 'analytics-view.js', 'season-view.js', // W2-f.3 §19 delta: before renderer.js
  'renderer.js'];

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
async function boot(loadMultiple, omitSource) {
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
  const win = dom.window;
  win.matchtag = baseStub({
    loadMultipleSessions: async () => loadMultiple ? JSON.parse(JSON.stringify(loadMultiple)) : []
  });
  // omitSource: drop ONE source file (self-disabling checks — the renderer
  // must boot and render without that engine).
  sources.filter((f) => f !== omitSource).forEach((f) => win.eval(readSrc(f)));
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

  // ===========================================================================
  // Opponent scout (register P3 "opponent scout / return-fixture view"):
  // the shot map section gains an opponent filter + results strip.
  // ===========================================================================

  // --- OS-UI-1: wiring (script slot + elements) ---------------------------------------
  const posOS = html.indexOf('<script src="opponent-scout.js"></script>');
  const posMap2 = html.indexOf('<script src="shot-map.js"></script>');
  const posMA = html.indexOf('<script src="match-analysis.js"></script>');
  ok('OS-UI-1a opponent-scout.js tag exists', posOS !== -1);
  ok('OS-UI-1b loads AFTER shot-map.js, BEFORE match-analysis.js (dependency + slot law)',
    posOS !== -1 && posMap2 !== -1 && posMA !== -1 && posMap2 < posOS && posOS < posMA,
    'map=' + posMap2 + ' os=' + posOS + ' ma=' + posMA);
  ok('OS-UI-1c modal carries the filter select + summary strip',
    html.indexOf('id="seasonShotMapOpponent"') !== -1 &&
    html.indexOf('id="seasonShotMapSummary"') !== -1);

  // --- OS-UI-2/3/4/5/6: three sessions (Riverside ×2, Northport ×1) --------------------
  const m1b = matchSession('/ui-a2.json', '2025-09-27', 'Riverside FC');
  m1b.matchInfo.ourScore = '2'; // manual 2–1 (W) — PS MANUAL source is the authority
  const b3 = await boot([m1, m1b, m2]);
  clickOn(b3.win, b3.doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(b3.win, b3.doc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  const w3 = b3.win, d3 = b3.doc;

  ok('OS-UI-2a engine exposed on the window', typeof w3.OpponentScoutEngine === 'object' &&
    typeof w3.OpponentScoutEngine.renderScoutStripHtml === 'function');
  const sel = d3.getElementById('seasonShotMapOpponent');
  const strip = d3.getElementById('seasonShotMapSummary');
  ok('OS-UI-2b select visible with matches loaded', sel && !sel.hidden);
  const opts = sel ? Array.from(sel.options).map((o) => o.textContent) : [];
  ok('OS-UI-2c options: All + opponents in first-appearance order with counts',
    opts.length === 3 && opts[0] === 'All opponents (3 matches)' &&
    opts[1] === 'Riverside FC (2)' && opts[2] === 'Northport (1)', JSON.stringify(opts));
  ok('OS-UI-2d default All — strip empty, full map rendered', sel && sel.value === '' &&
    strip && strip.innerHTML === '' &&
    d3.querySelectorAll('.sm-pitch circle.sm-dot').length === 15);

  // filter to Riverside FC
  sel.value = 'Riverside FC';
  sel.dispatchEvent(new w3.Event('change', { bubbles: true }));
  await sleep(150);
  ok('OS-UI-3a strip names the opponent', strip.innerHTML.indexOf('vs Riverside FC') !== -1,
    strip.innerHTML);
  ok('OS-UI-3b strip carries match-session count', strip.textContent.indexOf('2 match sessions') !== -1);
  ok('OS-UI-3c strip carries W/D/L from the PS results (D + W)',
    strip.textContent.indexOf('1W 1D 0L') !== -1);
  ok('OS-UI-3d strip carries goals', strip.textContent.indexOf('Goals 3–2') !== -1);
  ok('OS-UI-3e map filtered to the selected opponent (dots 15 → 10)',
    d3.querySelectorAll('.sm-pitch circle.sm-dot').length === 10);
  ok('OS-UI-3f other opponent absent from the filtered map',
    d3.getElementById('seasonShotMap').innerHTML.indexOf('vs Northport') === -1);

  // filter to Northport
  sel.value = 'Northport';
  sel.dispatchEvent(new w3.Event('change', { bubbles: true }));
  await sleep(150);
  ok('OS-UI-4a strip single session', strip.textContent.indexOf('1 match session') !== -1);
  ok('OS-UI-4b strip W/D/L (manual 1–1 D)', strip.textContent.indexOf('0W 1D 0L') !== -1);
  ok('OS-UI-4c strip goals', strip.textContent.indexOf('Goals 1–1') !== -1);
  ok('OS-UI-4d no unique-record note when counts are equal',
    strip.textContent.indexOf('unique match records') === -1);
  ok('OS-UI-4e map filtered to one session (5 dots)',
    d3.querySelectorAll('.sm-pitch circle.sm-dot').length === 5);

  // back to All
  sel.value = '';
  sel.dispatchEvent(new w3.Event('change', { bubbles: true }));
  await sleep(150);
  ok('OS-UI-5a back to All clears the strip', strip.innerHTML === '');
  ok('OS-UI-5b back to All renders the full map',
    d3.querySelectorAll('.sm-pitch circle.sm-dot').length === 15);

  // remove the Northport match while Northport is selected → reset to All
  sel.value = 'Northport';
  sel.dispatchEvent(new w3.Event('change', { bubbles: true }));
  await sleep(150);
  const rows3 = d3.querySelectorAll('#seasonMatchList .season-match-remove');
  ok('OS-UI-6a three sessions listed', rows3.length === 3);
  rows3[2].dispatchEvent(new w3.MouseEvent('click', { bubbles: true, cancelable: true }));
  await sleep(250);
  ok('OS-UI-6b vanished selection resets to All', sel.value === '');
  ok('OS-UI-6c strip cleared on reset', strip.innerHTML === '');
  ok('OS-UI-6d map shows the remaining sessions (10 dots)',
    d3.querySelectorAll('.sm-pitch circle.sm-dot').length === 10);

  // --- OS-UI-7: escaping — opponent names are user data -------------------------------
  const mEvil = matchSession('/ui-evil.json', '2025-10-01', '<X>&"Co"');
  const b4 = await boot([mEvil]);
  clickOn(b4.win, b4.doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(b4.win, b4.doc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  const sel4 = b4.doc.getElementById('seasonShotMapOpponent');
  ok('OS-UI-7a option label carries the raw name (DOM API — safe by construction)',
    sel4.options.length === 2 && sel4.options[1].textContent.indexOf('<X>&"Co"') !== -1,
    sel4.options[1] && sel4.options[1].textContent);
  sel4.value = sel4.options[1].value;
  sel4.dispatchEvent(new b4.win.Event('change', { bubbles: true }));
  await sleep(150);
  const strip4 = b4.doc.getElementById('seasonShotMapSummary').innerHTML;
  ok('OS-UI-7b strip escapes the hostile name (no raw <X>)', strip4.indexOf('<X>') === -1, strip4);
  ok('OS-UI-7c escaped entity present', strip4.indexOf('&lt;X&gt;') !== -1, strip4);

  // --- OS-UI-8: self-disabling (the K1 law) — engine absent ----------------------------
  const b5 = await boot([m1, m2], 'opponent-scout.js');
  clickOn(b5.win, b5.doc.getElementById('btnSeasonView'));
  await sleep(50);
  clickOn(b5.win, b5.doc.getElementById('btnAddSeasonMatches'));
  await sleep(300);
  ok('OS-UI-8a engine really absent in this boot', typeof b5.win.OpponentScoutEngine === 'undefined');
  const sel5 = b5.doc.getElementById('seasonShotMapOpponent');
  ok('OS-UI-8b select stays hidden with the engine absent', sel5 && sel5.hidden);
  ok('OS-UI-8c map still renders All (no crash, no blank section)',
    b5.doc.querySelectorAll('.sm-pitch circle.sm-dot').length === 10);
  ok('OS-UI-8d strip stays empty with the engine absent',
    b5.doc.getElementById('seasonShotMapSummary').innerHTML === '');

  // --- SUI-P5: season-modal visibility (register P5 — the white-on-white defect) ------
  // The season modal is a WHITE surface in the default sunlight palette, but
  // the base sm-* markings were authored as translucent whites — correct ink
  // on the opt-in dark theme's #17181b panel, invisible on the modal's
  // #ffffff panel (lines, area fills, goal frames and the unknown-outcome
  // dots were present in the DOM and tooltips but invisible to the eye).
  // The fix is DOUBLY scoped: only inside the season modal (.modal-pitchmap,
  // the shot map's only render surface) and only in the non-dark theme.
  // The base rules stay byte-untouched (SUI-P5a..d pin them) so the dark
  // theme keeps its whites. jsdom computes no paint — the defect and the fix
  // are both authored in the stylesheet, so these are static CSS pins.
  const smCss = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf-8');
  const cssBlockOf = (sel) => {
    const i = smCss.indexOf(sel);
    if (i === -1) return null;
    const open = smCss.indexOf('{', i);
    return smCss.slice(open + 1, smCss.indexOf('}', open));
  };
  const LIGHT_SCOPE = ':root:not([data-theme="dark"]) .modal-pitchmap ';
  ok('SUI-P5a the base .sm-line rule keeps its white ink (the dark theme law — byte-untouched)',
    (cssBlockOf('\n.sm-line {') || '').indexOf('rgba(255, 255, 255, 0.25)') !== -1);
  ok('SUI-P5b the base .sm-fill rule keeps its white ink',
    (cssBlockOf('\n.sm-fill {') || '').indexOf('rgba(255, 255, 255, 0.4)') !== -1);
  ok('SUI-P5c the base .sm-goal-frame rule keeps its white ink',
    (cssBlockOf('\n.sm-goal-frame {') || '').indexOf('rgba(255, 255, 255, 0.35)') !== -1);
  const unknownBase = cssBlockOf('\n.sm-dot.sm-unknown {') || '';
  ok('SUI-P5d the base .sm-unknown dot keeps its white ink AND its dashed identity',
    unknownBase.indexOf('rgba(255, 255, 255, 0.15)') !== -1 &&
    unknownBase.indexOf('rgba(255, 255, 255, 0.6)') !== -1 &&
    unknownBase.indexOf('stroke-dasharray: 3 2') !== -1);
  const lineTint = cssBlockOf(LIGHT_SCOPE + '.sm-line');
  ok('SUI-P5e light-theme re-tint: modal pitch lines get visible ink (#b7bbc2, the house border neutral)',
    lineTint !== null && /stroke:\s*#b7bbc2/.test(lineTint));
  const fillTint = cssBlockOf(LIGHT_SCOPE + '.sm-fill');
  ok('SUI-P5f light-theme re-tint: modal area fills get visible ink (#e2e5e9)',
    fillTint !== null && /fill:\s*#e2e5e9/.test(fillTint));
  const frameTint = cssBlockOf(LIGHT_SCOPE + '.sm-goal-frame');
  ok('SUI-P5g light-theme re-tint: goal frames get visible ink (#c9ced4)',
    frameTint !== null && /fill:\s*#c9ced4/.test(frameTint));
  const unknownTint = cssBlockOf(LIGHT_SCOPE + '.sm-dot.sm-unknown');
  ok('SUI-P5h light-theme re-tint: unknown-outcome dots get a visible marker (#7d8891 stroke — the dashed identity rides the base rule)',
    unknownTint !== null && /stroke:\s*#7d8891/.test(unknownTint) &&
    /fill:\s*#f2f4f6/.test(unknownTint));

  // --- summary -----------------------------------------------------------------------
  console.log('\nSHOT-MAP UI CHECK: ' + pass + '/' + (pass + fail) + ' checks passed');
  if (fail > 0) {
    console.log('FAILED:');
    failures.forEach((f) => console.log('  - ' + f));
  }
  process.exit(fail > 0 ? 1 : 0);
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
