#!/usr/bin/env node
// =============================================================================
// Data-Quality Panel — module check (fresh-menu item 3, "data-quality panel").
// RED-first then green. Spec: docs/data-quality-panel-specification.md
// (PitchLog-DATA-QUALITY-PANEL-v1.0).
//
// Pins the PROJECTION laws over the REAL engines:
//   - unlocated shots: a grouping of ShotMapEngine.computeShotMap's own dots
//     by matchKey (never a second classifier; zero-shot matches say so);
//   - unlinked presses: EventLink.computePressLinks per session, verbatim
//     sums (never re-derived — the spec prohibition 1);
//   - unrecorded lines: LineBreakEngine.computeLineBreaks' lines disclosure
//     + passesNoLineForPeriod tail (strict liveness is the engine's law);
//   - per-engine K1 honesty (dimension null + the absent note);
//   - identity (loaded order, sourceFile key, 'date vs opponent' label);
//   - totals (unknown never summed as zero); determinism; read-only inputs;
//   - hostile-name escaping in the render; honest zero/empty states.
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

const srcDir = path.join(__dirname, '..', 'src');
let DQ = null;
try { DQ = require(path.join(srcDir, 'data-quality.js')); } catch (e) { DQ = null; }
const SM = require(path.join(srcDir, 'shot-map.js'));
const EL = require(path.join(srcDir, 'event-link.js'));
const LB = require(path.join(srcDir, 'line-break.js'));

const jsdomDir = process.env.JSDOM_PATH
  ? process.env.JSDOM_PATH
  : path.join(__dirname, '.jsdom-scratch', 'node_modules');
let JSDOM = null;
try { JSDOM = require(path.join(jsdomDir, 'jsdom')).JSDOM; } catch (e) { JSDOM = null; }

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(name + (detail ? ' — ' + detail : '')); }
}
function eq(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  ok(name, g === w, 'got ' + g + ' want ' + w);
}
function section(t) { console.log('\n---- ' + t + ' ----'); }

// --- fixtures ------------------------------------------------------------------

const SQUAD = [
  { id: 'p2', number: '9', name: 'S. Striker' },
  { id: 'p5', number: '8', name: 'M. Midfield' },
  { id: 'p14', number: '1', name: 'G. Keeper' }
];

function shot(id, team, playerId, location, label) {
  return { id, label: label || 'Shot', team, period: '1H', matchSeconds: 60 * id,
    playerId: playerId || null, location: location === undefined ? { x: 0.7, y: 0.5 } : location,
    time: 100 * id };
}

// Session A — gaps everywhere: 6 tagged shots (4 unlocated across all three
// team buckets), 1 linked + 2 unlinked presses, one live 1H line with one
// breaking pass and one 2H pass that cannot be measured (no 2H line).
const sessionA = {
  sourceFile: '/league/a.json',
  matchInfo: { date: '2026-08-01', opponent: 'Defenders <FC>', homeAway: 'home' },
  squad: SQUAD,
  opponentLines: { '1H': 0.5 },
  events: [
    shot(1, 'our', 'p2', { x: 0.7, y: 0.5 }),                    // located shot
    shot(2, 'our', 'p2', null),                                   // unlocated shot
    { id: 3, label: 'Goal', team: 'our', period: '1H', matchSeconds: 300, playerId: 'p5', location: { x: 'x' }, time: 300 }, // invalid shape → unlocated
    shot(4, 'opponent', null, undefined),                         // located opponent shot
    shot(5, 'opponent', null, null),                              // unlocated opponent shot
    shot(6, null, null, null),                                    // unattributed + unlocated
    { id: 't1', label: 'Turnover', team: 'our', period: '1H', matchSeconds: 100 },
    { id: 'e2', label: 'Press', team: 'our', period: '1H', matchSeconds: 105, playerId: 'p5', relatedEventId: 't1' },
    { id: 'e3', label: 'Press', team: 'our', period: '1H', matchSeconds: 200, playerId: 'p5', relatedEventId: 'nope' },
    { id: 'e4', label: 'Press', team: 'our', period: '1H', matchSeconds: 300, playerId: 'p2' },
    { id: 'e5', label: 'Pass', team: 'our', period: '1H', matchSeconds: 400, playerId: 'p2',
      location: { x: 0.25, y: 0.5 }, endLocation: { x: 0.75, y: 0.5 } },   // breaks the 1H line
    { id: 'e6', label: 'Pass', team: 'our', period: '2H', matchSeconds: 500, playerId: 'p5',
      location: { x: 0.3, y: 0.5 }, endLocation: { x: 0.6, y: 0.5 } }      // no 2H line → unmeasured
  ]
};

// Session B — no shots, no presses, dead lines only (string + null values):
// count 0 → "not recorded", and one our-pass that cannot be measured.
const sessionB = {
  sourceFile: '/league/b.json',
  matchInfo: { date: '2026-08-08', opponent: 'Rovers', homeAway: 'away' },
  squad: SQUAD,
  opponentLines: { '1H': '0.66', '2H': null },
  events: [
    { id: 'e1', label: 'Pass', team: 'our', period: '2H', matchSeconds: 100, playerId: 'p2',
      location: { x: 0.3, y: 0.5 }, endLocation: { x: 0.6, y: 0.5 } }
  ]
};

// Session C — legacy file (no opponentLines key at all): count 0, one clean
// located shot, zero press events.
const sessionC = {
  sourceFile: '/league/c.json',
  matchInfo: { date: '2026-08-15', opponent: 'Wanderers' },
  squad: SQUAD,
  events: [shot(1, 'our', 'p14', { x: 0.9, y: 0.1 })]
};

// Session D — a fully clean match: located shot, linked press, lines recorded.
const sessionD = {
  sourceFile: '/league/d.json',
  matchInfo: { date: '2026-08-22', opponent: 'United' },
  squad: SQUAD,
  opponentLines: { '1H': 0.6, '2H': 0.71 },
  events: [
    shot(1, 'our', 'p2', { x: 0.8, y: 0.5 }),
    { id: 't1', label: 'Turnover', team: 'our', period: '1H', matchSeconds: 100 },
    { id: 'e2', label: 'Press', team: 'our', period: '1H', matchSeconds: 104, playerId: 'p5', relatedEventId: 't1' }
  ]
};

const SESSIONS = [sessionA, sessionB, sessionC];

// --- dead-model defaults (the honest-RED law: every check runs) -----------------
// With the module absent, compute/render return null/'' and every oracle
// below fails honestly instead of crashing the harness.

const compute = (s) => {
  try { return DQ ? DQ.computeDataQuality(s) : null; } catch (e) { return null; }
};
const render = (m) => {
  try { return DQ ? DQ.renderDataQualityPanel(m) : ''; } catch (e) { return ''; }
};

section('DQC-0 module presence');
const hasModule = !!(DQ && typeof DQ.computeDataQuality === 'function' &&
  typeof DQ.renderDataQualityPanel === 'function');
ok('DQC-0a window.DataQualityEngine exposes computeDataQuality + renderDataQualityPanel',
  hasModule,
  DQ ? 'methods missing' : 'src/data-quality.js not loaded');

// The REAL engines' own outputs — the one-implementation oracles.
const MAP_A = SM.computeShotMap([sessionA]);
const PL_A = EL.computePressLinks(sessionA.events);
const PL_B = EL.computePressLinks(sessionB.events);
const LB_A = LB.computeLineBreaks(sessionA.events, sessionA.opponentLines);
const LB_B = LB.computeLineBreaks(sessionB.events, sessionB.opponentLines);

const MODEL = compute(SESSIONS);

section('DQC-1 engines + shape');
ok('DQC-1a engines flags true under the full chain',
  !!MODEL && MODEL.engines.shotMap === true && MODEL.engines.eventLink === true &&
  MODEL.engines.lineBreak === true);
ok('DQC-1b one match row per session, loaded order',
  !!MODEL && Array.isArray(MODEL.matches) && MODEL.matches.length === 3 &&
  MODEL.matches[0].key === '/league/a.json' && MODEL.matches[1].key === '/league/b.json' &&
  MODEL.matches[2].key === '/league/c.json');
eq('DQC-1c row label is the map convention (date vs opponent)',
  MODEL && MODEL.matches[0].label, '2026-08-01 vs Defenders <FC>');
eq('DQC-1d unknown date/opponent honest words (no matchInfo)',
  MODEL && compute([{ sourceFile: '/x.json', events: [] }]).matches[0].label,
  'unknown date vs unknown opponent');
eq('DQC-1e no sourceFile → the map\'s (unsaved session) key law',
  MODEL && compute([{ events: [], matchInfo: {} }]).matches[0].key,
  '(unsaved session)');

section('DQC-2 unlocated shots (computeShotMap projection)');
eq('DQC-2a A per-team unlocated equals the map\'s own dot grouping',
  MODEL && MODEL.matches[0].shots && MODEL.matches[0].shots.unlocated,
  { our: 2, opponent: 1, unattributed: 1 });
eq('DQC-2b A tagged count (all teams, dots basis)',
  MODEL && MODEL.matches[0].shots && MODEL.matches[0].shots.tagged, 6);
ok('DQC-2c cross-check: our unlocated equals the map summary for session A alone',
  MODEL && MODEL.matches[0].shots.unlocated.our === MAP_A.our.summary.unlocated &&
  MODEL.matches[0].shots.unlocated.opponent === MAP_A.opponent.summary.unlocated &&
  MODEL.matches[0].shots.unlocated.unattributed === MAP_A.unattributed.filter((d) => !d.located).length);
eq('DQC-2d B zero shots → tagged 0, all unlocated 0',
  MODEL && MODEL.matches[1].shots, { tagged: 0, unlocated: { our: 0, opponent: 0, unattributed: 0 } });
eq('DQC-2e C one located shot → tagged 1, unlocated zeros',
  MODEL && MODEL.matches[2].shots, { tagged: 1, unlocated: { our: 0, opponent: 0, unattributed: 0 } });

section('DQC-3 unlinked presses (computePressLinks verbatim)');
eq('DQC-3a A sums equal the counter',
  MODEL && MODEL.matches[0].presses,
  { taggedLosses: PL_A.taggedLosses, pressesLinked: PL_A.pressesLinked, pressesUnlinked: PL_A.pressesUnlinked });
ok('DQC-3b A oracle values (1 loss · 1 linked · 2 unlinked)',
  !!MODEL && MODEL.matches[0].presses.taggedLosses === 1 &&
  MODEL.matches[0].presses.pressesLinked === 1 && MODEL.matches[0].presses.pressesUnlinked === 2);
eq('DQC-3c B no press events → all zero',
  MODEL && MODEL.matches[1].presses,
  { taggedLosses: PL_B.taggedLosses, pressesLinked: PL_B.pressesLinked, pressesUnlinked: PL_B.pressesUnlinked });

section('DQC-4 recorded lines (computeLineBreaks disclosure)');
eq('DQC-4a A lines disclosure (live 1H only, dead none)',
  MODEL && MODEL.matches[0].lines && MODEL.matches[0].lines.recorded, { '1H': 0.5 });
eq('DQC-4b A count 1 + the unmeasured 2H pass tail',
  MODEL && MODEL.matches[0].lines && [MODEL.matches[0].lines.count, MODEL.matches[0].lines.unmeasuredPasses],
  [1, LB_A.passesNoLineForPeriod]);
ok('DQC-4c A unmeasured oracle is 1 (the engine\'s own tail)',
  !!MODEL && MODEL.matches[0].lines.unmeasuredPasses === 1);
eq('DQC-4d B dead values (string + null) → count 0, empty disclosure',
  MODEL && MODEL.matches[1].lines && MODEL.matches[1].lines.recorded, {});
ok('DQC-4e B count 0 + unmeasured 1 (cross-checked)',
  !!MODEL && MODEL.matches[1].lines.count === 0 &&
  MODEL.matches[1].lines.unmeasuredPasses === LB_B.passesNoLineForPeriod &&
  MODEL.matches[1].lines.unmeasuredPasses === 1);
eq('DQC-4f C legacy file (no opponentLines key) → same honest zero-coverage',
  MODEL && MODEL.matches[2].lines && [MODEL.matches[2].lines.count, MODEL.matches[2].lines.unmeasuredPasses],
  [0, 0]);

section('DQC-5 totals (unknown never summed as zero)');
eq('DQC-5a totals shape + values',
  MODEL && MODEL.totals, {
    matches: 3,
    unlocatedShots: { our: 2, opponent: 1, unattributed: 1, total: 4 },
    presses: { linked: 1, unlinked: 2 },
    lines: { withoutRecorded: 2 }
  });
eq('DQC-5b empty input → empty matches, zero totals, engines still reported',
  compute([]), {
    engines: { shotMap: true, eventLink: true, lineBreak: true },
    matches: [],
    totals: { matches: 0, unlocatedShots: { our: 0, opponent: 0, unattributed: 0, total: 0 },
      presses: { linked: 0, unlinked: 0 }, lines: { withoutRecorded: 0 } }
  });
ok('DQC-5c null input never crashes',
  hasModule && JSON.stringify(compute(null)) === JSON.stringify(compute([])));

section('DQC-6 render — honest cells + escaping');
const HTML = render(MODEL);
ok('DQC-6a one row per match', (HTML.match(/class="dq-match-row"/g) || []).length === 3);
ok('DQC-6b hostile opponent name escaped intact',
  HTML.indexOf('Defenders &lt;FC&gt;') !== -1 && HTML.indexOf('<FC>') === -1);
ok('DQC-6c A shots cell: 6 tagged · 4 not placed with the team split',
  /6 tagged/.test(HTML) && /4 not placed/.test(HTML) &&
  /ours 2/.test(HTML) && /theirs 1/.test(HTML) && /unattributed 1/.test(HTML));
ok('DQC-6d B shots cell: no shots tagged (never a recomputed zero)',
  /no shots tagged/.test(HTML));
ok('DQC-6e A presses cell: 3 Press events · 1 linked · 2 unlinked (counts only)',
  /3 Press events/.test(HTML) && /1 linked/.test(HTML) && /2 unlinked/.test(HTML));
ok('DQC-6f B/C presses cell: no Press events tagged',
  /no Press events tagged/.test(HTML));
ok('DQC-6g A lines cell: the recorded disclosure as percentages (1H 50%)',
  /1H 50%/.test(HTML));
ok('DQC-6h B lines cell: not recorded + the unmeasured tally',
  /not recorded/.test(HTML) && /could not be measured/.test(HTML));
ok('DQC-6i totals strip: 4 unlocated · 2 unlinked · 2 of 3 without a recorded line',
  /4 unlocated shots/.test(HTML) && /2 unlinked presses/.test(HTML) &&
  /2 of 3 matches without a recorded line/.test(HTML));
ok('DQC-6j no NaN/undefined anywhere', hasModule && !/NaN|undefined/.test(HTML));

section('DQC-7 render — the clean match + the all-clean sentence');
const CLEAN = compute([sessionD]);
const CHTML = render(CLEAN);
ok('DQC-7a clean cells: all placed / all linked / both periods recorded',
  /all placed/.test(CHTML) && /all linked/.test(CHTML) &&
  /1H 60%/.test(CHTML) && /2H 71%/.test(CHTML));
ok('DQC-7b the all-clean totals sentence renders (never a zero strip)',
  /No gaps found/.test(CHTML) && /every loaded match has a recorded opponent line/.test(CHTML));
const EMPTY = render(compute([]));
ok('DQC-7c empty input → the honest load note',
  EMPTY.indexOf('Load one or more match sessions') !== -1);
ok('DQC-7d empty render carries no row markup',
  hasModule && EMPTY.indexOf('dq-match-row') === -1);

section('DQC-8 determinism + read-only');
const SNAP = JSON.stringify(SESSIONS);
const AGAIN = compute(SESSIONS);
ok('DQC-8a deterministic (two runs deep-equal)',
  hasModule && JSON.stringify(AGAIN) === JSON.stringify(MODEL));
ok('DQC-8b sessions never mutated', hasModule && JSON.stringify(SESSIONS) === SNAP);
ok('DQC-8c byte-identical re-render', hasModule && render(AGAIN) === HTML);

section('DQC-9 UMD attach + per-engine K1 (jsdom)');
if (JSDOM) {
  let src = '';
  try { src = fs.readFileSync(path.join(srcDir, 'data-quality.js'), 'utf-8'); }
  catch (e) { src = ''; }
  const bootDom = (opts) => {
    const dom = new JSDOM('<!doctype html><html><body></body></html>',
      { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
    if (opts.shotMap) dom.window.eval(fs.readFileSync(path.join(srcDir, 'shot-map.js'), 'utf-8'));
    if (opts.eventLink) dom.window.eval(fs.readFileSync(path.join(srcDir, 'event-link.js'), 'utf-8'));
    if (opts.lineBreak) {
      dom.window.eval(fs.readFileSync(path.join(srcDir, 'pass-endlocation.js'), 'utf-8'));
      dom.window.eval(fs.readFileSync(path.join(srcDir, 'line-break.js'), 'utf-8'));
    }
    dom.window.eval(src);
    return dom.window;
  };
  try {
    const wAll = bootDom({ shotMap: true, eventLink: true, lineBreak: true });
    ok('DQC-9a window.DataQualityEngine attaches under jsdom',
      typeof wAll.DataQualityEngine === 'object' &&
      typeof wAll.DataQualityEngine.computeDataQuality === 'function');
    ok('DQC-9b window-attach model deep-equals the Node require model',
      JSON.stringify(wAll.DataQualityEngine.computeDataQuality(SESSIONS)) === JSON.stringify(MODEL));

    const wNoMap = bootDom({ eventLink: true, lineBreak: true });
    const mNoMap = wNoMap.DataQualityEngine.computeDataQuality(SESSIONS);
    ok('DQC-9c absent ShotMapEngine → shots null + engines.shotMap false (honest, no crash)',
      mNoMap.engines.shotMap === false && mNoMap.matches.every((m) => m.shots === null));
    const hNoMap = wNoMap.DataQualityEngine.renderDataQualityPanel(mNoMap);
    ok('DQC-9d the absent shot-map note renders (never zeros)',
      /shot-map\.js/.test(hNoMap) && /not loaded/.test(hNoMap) &&
      hNoMap.indexOf('not placed') === -1);

    const wNoLink = bootDom({ shotMap: true, lineBreak: true });
    const mNoLink = wNoLink.DataQualityEngine.computeDataQuality(SESSIONS);
    ok('DQC-9e absent EventLink → presses null (honest)',
      mNoLink.engines.eventLink === false && mNoLink.matches.every((m) => m.presses === null));
    ok('DQC-9f the absent event-link note renders',
      /event-link\.js/.test(wNoLink.DataQualityEngine.renderDataQualityPanel(mNoLink)) &&
      /not loaded/.test(wNoLink.DataQualityEngine.renderDataQualityPanel(mNoLink)));

    const wNoLB = bootDom({ shotMap: true, eventLink: true });
    const mNoLB = wNoLB.DataQualityEngine.computeDataQuality(SESSIONS);
    ok('DQC-9g absent LineBreakEngine → lines null (the same null law)',
      mNoLB.engines.lineBreak === false && mNoLB.matches.every((m) => m.lines === null));
    ok('DQC-9h the absent line-break note renders',
      /line-break\.js/.test(wNoLB.DataQualityEngine.renderDataQualityPanel(mNoLB)));

    ok('DQC-9i a null dimension is excluded from its totals (never summed as zero)',
      mNoMap.totals.unlocatedShots.total === 0 &&
      mNoMap.totals.unlocatedShots.our === 0 && mNoLink.totals.presses.unlinked === 0);
    wAll && wNoMap && wNoLink && wNoLB; // keep refs alive under strict mode
  } catch (e) {
    ok('DQC-9 jsdom UMD oracles (threw: ' + e.message + ')', false);
  }
} else {
  ok('DQC-9 jsdom available for UMD oracles', false, 'jsdom scratch missing');
}

console.log('\n---- data-quality-check: ' + pass + ' passed, ' + fail + ' failed ----');
if (fail > 0) {
  console.log('FAILURES:');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
process.exit(0);
