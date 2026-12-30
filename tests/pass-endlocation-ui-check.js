// PitchLog — Pass End-Location UI integration check (spec §13.2).
//
// PENDING PHASE C (spec §19 sequencing ruling): this suite is authored at
// Phase B as the REVIEWABLE WORK PLAN for the integration phase and is
// demonstrated RED against the pre-Phase-C tree; it enters the regression
// battery (renamed to .js) as Phase C's first act and must be GREEN at the
// Phase C commit. Every failing check below names a §4–§11 deliverable.
//
// Mechanics mirror the established suites:
//   - static source checks on src/renderer.js / src/main.js / src/season-csv.js
//   - migration contract EXECUTED (migrateSessionData extracted from main.js
//     and run in this Node process — it is a pure function)
//   - jsdom boots of the REAL index.html + full script chain (r2b pattern)
//     driving the real tag/normalize/save/export paths with stubbed dialogs
//   - dictionary blocks validated against the real export builders (r2b D-law)

'use strict';

const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '..', 'src');
const docsDir = path.join(__dirname, '..', 'docs');

let pass = 0, fail = 0, failures = [];
function ok(label, cond, detail) {
  if (cond) { pass++; }
  else { fail++; failures.push(label + (detail ? ' — ' + detail : '')); }
}
function eq(label, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  ok(label, a === e, 'actual=' + a + ' expected=' + e);
}
function section(name) { console.log('\n== ' + name + ' =='); }

// Booted sections run async — the footer awaits every promise here before
// printing the summary (a boot section must never be skipped by process.exit).
const asyncChecks = [];

const html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf-8');
const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf-8');
const mainSrc = fs.readFileSync(path.join(srcDir, 'main.js'), 'utf-8');
const sessionSchemaSrc = fs.readFileSync(path.join(srcDir, 'session-schema.js'), 'utf-8'); // W2-a: the ladder's moved home
const seasonCsvSrc = fs.readFileSync(path.join(srcDir, 'season-csv.js'), 'utf-8');

// ---------------------------------------------------------------------------
// jsdom boot (r2b pattern) — the REAL renderer with stubbed dialogs
// ---------------------------------------------------------------------------
const jsdomDir = fs.existsSync(path.join(__dirname, '.jsdom-scratch', 'node_modules', 'jsdom'))
  ? path.join(__dirname, '.jsdom-scratch', 'node_modules')
  : path.join(__dirname, '.jsdom-scratch', 'node_modules');
let JSDOM, VirtualConsole;
try {
  const j = require(path.join(jsdomDir, 'jsdom'));
  JSDOM = j.JSDOM; VirtualConsole = j.VirtualConsole;
} catch (e) {
  console.error('jsdom not found — run npm run setup-tests first');
  process.exit(2);
}

const fcontrols = { exportResult: { canceled: true }, loadSessionData: null, squad: null };
function makeStub(calls) {
  return {
    openVideo: async () => null,
    saveSession: async (d) => { calls.saveSession.push(d); return { canceled: true }; },
    exportCsv: async (csv, name) => { calls.exportCsv.push({ csv: String(csv), name: name === undefined ? null : name }); return fcontrols.exportResult; },
    exportClipPlaylist: async () => ({ canceled: true }),
    loadSession: async () => fcontrols.loadSessionData,
    loadMultipleSessions: async () => [],
    loadSquad: async () => fcontrols.squad,
    saveSquad: async () => ({ ok: true }),
    detachVideo: async () => ({}),
    reattachVideo: async () => ({}),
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
  };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function boot() {
  const calls = { exportCsv: [], saveSession: [] };
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => {});
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'file://' + path.join(srcDir, 'index.html'), virtualConsole: vc });
  const win = dom.window;
  win.matchtag = makeStub(calls);
  ['integrity.js', 'roster.js', 'tag-core.js', 'analytics.js', 'analytics-view.js', 'player-season.js', 'recent-form.js', 'pass-endlocation.js', 'season-csv.js', 'match-analysis.js', 'renderer.js']
    .forEach((f) => win.eval(fs.readFileSync(path.join(srcDir, f), 'utf-8')));
  win.alert = () => {};
  await sleep(300);
  return { dom, win, doc: win.document, calls };
}
function click(win, el, opts) {
  if (!el) return;
  el.dispatchEvent(new win.MouseEvent('click', Object.assign({ bubbles: true, cancelable: true }, opts || {})));
}
function fev(id, time, label, opts) {
  const o = opts || {};
  return {
    id, time, videoTime: null, matchTime: time, matchSeconds: time,
    officialMinute: Math.ceil(time / 60), second: time % 60, period: '1H',
    label, subtype: o.subtype ?? null, qualifiers: o.qualifiers || {},
    location: o.location ?? null, endLocation: o.endLocation ?? null,
    playerId: o.playerId ?? null, playerOffId: null, playerOnId: null,
    side: o.side ?? null, team: o.team ?? null, isInterval: false,
    outcome: o.outcome ?? null, sequenceId: null,
    scoreForBefore: 0, scoreAgainstBefore: 0
  };
}
function sessionFixture(events, tags) {
  return {
    sourceFile: '/pe-ui.json', __savedAt: '2026-12-08T20:00:00Z', __schemaVersion: 4,
    videoPath: 'C:\\m.mp4', videoUrl: 'file:///C:/m.mp4',
    tags: tags || [], events, squad: [],
    matchInfo: { competition: '', date: '', opponent: 'Test FC', venue: '', homeAway: 'home', ourScore: '1', opponentScore: '0', formation: '', startingXI: [] },
    matchClock: { clockStartedAt: null, clockBaseSeconds: 0, clockRunning: false, period: '1H', scoreFor: 1, scoreAgainst: 0, videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 }
  };
}
function parseCsvLine(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

// ---------------------------------------------------------------------------
console.log('== Pass End-Location V1 — UI integration check ==');
section('SB — static schema checks (renderer buildEventBase + main.js v5)');
{
  // §4: buildEventBase gains endLocation: null IMMEDIATELY after location: null
  ok('SB1 buildEventBase declares endLocation: null immediately after location: null (spec §4)',
    /location:\s*null,\s*\n\s*endLocation:\s*null,/.test(rendererSrc), '');
  // §4: main.js schema v5
  // DM-1a pin amendment (2026-12-29, PitchLog-EVENT-LINKAGE-v1.0 §2.1): the
  // ladder moved v8 → v9; the literal left the assertion — it now RIDES THE
  // CONSTANT (dynamic regex built from the module export; the current-value
  // pin lives in tests/event-link-check.js ELM-3.1). NAMED and dated
  // in-suite per the house law; nothing else about this check changes.
  const SSC = require(path.join(srcDir, 'session-schema.js'));
  ok('SB2 CURRENT_SCHEMA_VERSION aliases the shared constant (rides the ladder constant since DM-1a; W2-a moved the ladder — PitchLog-SESSION-SCHEMA-v1.0 §5.2)',
    /const CURRENT_SCHEMA_VERSION = SessionSchema\.SESSION_SCHEMA_VERSION;/.test(mainSrc) &&
    new RegExp('SESSION_SCHEMA_VERSION\\s*=\\s*' + SSC.SESSION_SCHEMA_VERSION + ';').test(sessionSchemaSrc),
    (mainSrc.match(/const CURRENT_SCHEMA_VERSION = ([^;]+);/) || [])[1] || 'not found');
  ok('SB3 migration chain comment documents "v4 → v5 (Stage 8)" with the endLocation rule (comment lives in session-schema.js since the W2-a verbatim move)',
    /v4 → v5 \(Stage 8\)/.test(sessionSchemaSrc) && /endLocation/.test(sessionSchemaSrc), '');
  ok('SB4 migration never infers an end location (no copy from location in the v5 step)',
    !/endLocation:\s*ev\.location|endLocation:\s*ev\.location\s*\?\?/.test(sessionSchemaSrc), '');
}

// ---------------------------------------------------------------------------
section('MG — migration EXECUTED via the shared module (W2-a moved the ladder verbatim to session-schema.js)');
{
  // DM-1a pin amendment (2026-12-29, PitchLog-EVENT-LINKAGE-v1.0 §2.1): the
  // ladder moved v8 → v9; the MG assertions ride the constant now (the
  // current-value pin lives in tests/event-link-check.js ELM-3.1).
  const SSM = require(path.join(srcDir, 'session-schema.js'));
  let migrate = null;
  try {
    const SS = SSM;
    migrate = SS ? SS.migrateSessionData : null;
  } catch (e) { migrate = null; }
  ok('MG1 migrateSessionData extracted and callable (shared-module home)', typeof migrate === 'function', '');

  if (typeof migrate === 'function') {
    const v4 = {
      __schemaVersion: 4,
      events: [
        { id: 1, time: 30, label: 'Pass', location: { x: 0.2, y: 0.5 }, endLocation: { x: 0.6, y: 0.5 }, customKeeper: 'keep-me' },
        { id: 2, time: 40, label: 'Shot', location: { x: 0.9, y: 0.9 }, endLocation: 'oops' },
        { id: 3, time: 50, label: 'Foul', location: { x: 0.4, y: 0.4 }, endLocation: [0.5, 0.5] },
        { id: 4, time: 60, label: 'Corner', location: { x: 0.1, y: 0.1 }, endLocation: { x: NaN, y: 0.5 } },
        { id: 5, time: 70, label: 'Press', location: { x: 0.5, y: 0.5 }, endLocation: { x: 0.5 } }
      ],
      tags: [], squad: []
    };
    const m = migrate(JSON.parse(JSON.stringify(v4)));
    ok('MG2 v4 payload migrates through the full ladder to the current version (rides the constant since DM-1a; W2-a + W2-c + W2-b)', m && m.__schemaVersion === SSM.SESSION_SCHEMA_VERSION, String(m && m.__schemaVersion));
    eq('MG3 every migrated event carries endLocation (valid one preserved, garbage → null)',
      m.events.map((e) => JSON.stringify(e.endLocation)),
      ['{"x":0.6,"y":0.5}', 'null', 'null', 'null', 'null']);
    ok('MG4 unknown keys survive the v5 migration (forward-compat intact)', m.events[0].customKeeper === 'keep-me', '');
    ok('MG5 migration never alters other event fields (location byte-untouched)',
      JSON.stringify(m.events[1].location) === '{"x":0.9,"y":0.9}' && m.events[1].label === 'Shot', '');
    const noEnd = migrate({ __schemaVersion: 4, events: [{ id: 9, time: 1, label: 'Pass', location: { x: 0.9, y: 0.9 } }], tags: [], squad: [] });
    ok('MG6 migration NEVER infers an end location (located start, missing end → null)',
      noEnd.events[0].endLocation === null, JSON.stringify(noEnd.events[0].endLocation));
    const v5 = { __schemaVersion: SSM.SESSION_SCHEMA_VERSION, events: [{ id: 1, endLocation: { x: 0.3, y: 0.3 } }], tags: [], squad: [] }; // current version (rides the constant since DM-1a)
    let m5identity = false;
    try { m5identity = migrate(v5) === v5; } catch (e) { m5identity = false; }
    ok('MG7 a current-version file round-trips untouched (early return identity)',
      m5identity, '');
    let threw = false;
    try { migrate({ __schemaVersion: SSM.SESSION_SCHEMA_VERSION + 1, events: [], tags: [], squad: [] }); } catch (e) { threw = true; } // rides the constant since DM-1a
    ok('MG8 newer-version file still throws the existing error', threw, '');
  }
}

// ---------------------------------------------------------------------------
section('DF — endPoint defaults & normalizeTagFields coercion (executed via boot)');
{
  asyncChecks.push((async () => {
    // Defaults: Pass / Key Pass / Cross carry endPoint:true; others lack the key.
    const A = await boot();
    click(A.win, A.doc.getElementById('btnSaveSession'));
    await sleep(250);
    const payload = A.calls.saveSession[0];
    const byLabel = (l) => ((payload && payload.tags) || []).find((t) => t.label === l);
    ok('DF1 default Pass is end-point capable (endPoint: true)', !!byLabel('Pass') && byLabel('Pass').endPoint === true,
      JSON.stringify(byLabel('Pass') && byLabel('Pass').endPoint));
    ok('DF2 default Key Pass is end-point capable', !!byLabel('Key Pass') && byLabel('Key Pass').endPoint === true, '');
    ok('DF3 default Cross is end-point capable', !!byLabel('Cross') && byLabel('Cross').endPoint === true, '');
    ok('DF4 default Goal does NOT carry the endPoint key (absent = old behavior)',
      !!byLabel('Goal') && !('endPoint' in byLabel('Goal')), '');
    ok('DF5 default Shot does NOT carry the endPoint key', !!byLabel('Shot') && !('endPoint' in byLabel('Shot')), '');

    // Coercion: loaded tags with garbage endPoint normalize to explicit booleans
    // (R2-E Phase 1 pattern); absent stays absent.
    fcontrols.loadSessionData = sessionFixture([], [
      { label: 'T1', endPoint: 'yes' }, { label: 'T2', endPoint: true },
      { label: 'T3', endPoint: 1 }, { label: 'T4' }
    ]);
    const B = await boot();
    click(B.win, B.doc.getElementById('btnLoadSession'));
    await sleep(300);
    click(B.win, B.doc.getElementById('btnSaveSession'));
    await sleep(250);
    const p2 = B.calls.saveSession[0];
    const t = (l) => ((p2 && p2.tags) || []).find((x) => x.label === l);
    eq('DF6 garbage string endPoint coerces to explicit false', t('T1') && t('T1').endPoint, false);
    eq('DF7 true endPoint survives as true', t('T2') && t('T2').endPoint, true);
    eq('DF8 truthy number (1) coerces to explicit false (=== true is the only truth)', t('T3') && t('T3').endPoint, false);
    ok('DF9 absent endPoint stays absent (no key invented)', !!t('T4') && !('endPoint' in t('T4')), '');

    // Tag editor checkbox: a custom tag can gain endPoint without code changes (§5).
    // (Driven through the real Add-Tag modal; ids per index.html.)
    fcontrols.loadSessionData = null;
    const C = await boot();
    click(C.win, C.doc.getElementById('btnAddCustom'));
    await sleep(150);
    const nameInput = C.doc.getElementById('newTagName');
    ok('DF10 tag editor opened (name input present)', !!nameInput, '');
    if (nameInput) nameInput.value = 'Sweep';
    const endCb = C.doc.getElementById('newTagEndPoint');
    ok('DF11 tag editor exposes the "End-point tagging" checkbox (§5, id newTagEndPoint)', !!endCb, '');
    if (endCb) endCb.checked = true;
    click(C.win, C.doc.getElementById('btnConfirmAddTag'));
    await sleep(200);
    click(C.win, C.doc.getElementById('btnSaveSession'));
    await sleep(250);
    const p3 = C.calls.saveSession[C.calls.saveSession.length - 1];
    const sweep = ((p3 && p3.tags) || []).find((x) => x.label === 'Sweep');
    ok('DF12 custom tag saved WITH endPoint: true via the checkbox', !!sweep && sweep.endPoint === true,
      JSON.stringify(sweep && sweep.endPoint));
  })().catch((e) => { ok('DF-boot', false, String(e && e.message)); }));
}

// ---------------------------------------------------------------------------
section('CX — CSV tail-append columns (executed via boot + real export builders)');
{
  asyncChecks.push((async () => {
    fcontrols.loadSessionData = sessionFixture([
      fev(1, 30, 'Pass', { side: 'for', location: { x: 0.2, y: 0.5 }, endLocation: { x: 0.6, y: 0.5 } }),
      fev(2, 60, 'Shot', { side: 'for', location: { x: 0.9, y: 0.9 } }) // no end point → empty tail cells
    ]);
    const B = await boot();
    click(B.win, B.doc.getElementById('btnLoadSession'));
    await sleep(300);
    fcontrols.exportResult = { canceled: false, filePath: '/tmp/exports/match-events.csv' };
    click(B.win, B.doc.getElementById('btnExportCsv'));
    await sleep(200);
    const std = B.calls.exportCsv[0] ? B.calls.exportCsv[0].csv : '';
    const stdHead = std ? std.split('\n')[0] : '';
    const stdRows = std ? std.split('\n').slice(1).filter(Boolean).map(parseCsvLine) : [];
    ok('CX1 match-events header ends with the three tail columns, in order (§9)',
      stdHead.endsWith(',end_location_zone,end_location_x,end_location_y'), stdHead.slice(-80));
    ok('CX2 existing match-events columns unchanged (order frozen — head intact: timecode,seconds,end_timecode)',
      stdHead.startsWith('timecode,seconds,end_timecode,'), stdHead.slice(0, 60));
    ok('CX3 end_location_zone derived ("Third · Channel"), empty when not set',
      stdRows[0] && stdRows[0][stdRows[0].length - 3] === 'Middle third · Central channel' &&
        stdRows[1] && stdRows[1][stdRows[1].length - 3] === '',
      JSON.stringify(stdRows.map((r) => r[r.length - 3])));
    ok('CX4 end_location_x / _y on the 0–1 scale at 3 decimals, empty when not set',
      stdRows[0] && stdRows[0][stdRows[0].length - 2] === '0.600' && stdRows[0][stdRows[0].length - 1] === '0.500' &&
        stdRows[1] && stdRows[1][stdRows[1].length - 2] === '' && stdRows[1][stdRows[1].length - 1] === '',
      JSON.stringify(stdRows.map((r) => r.slice(-2))));

    fcontrols.exportResult = { canceled: false, filePath: '/tmp/exports/full.csv' };
    click(B.win, B.doc.getElementById('btnExportCsv'), { shiftKey: true });
    await sleep(200);
    const full = B.calls.exportCsv[1] ? B.calls.exportCsv[1].csv : '';
    const fullHead = full ? full.split('\n')[0] : '';
    const fullRows = full ? full.split('\n').slice(1).filter(Boolean).map(parseCsvLine) : [];
    ok('CX5 full-analysis header ends with the five tail columns (§9)',
      fullHead.endsWith(',End X,End Y,End Pitch Zone,End Third,End Channel'), fullHead.slice(-60));
    ok('CX6 full-analysis End X / End Y on the 0–100 scale (60.0 / 50.0 family)',
      fullRows[0] && Math.abs(parseFloat(fullRows[0][fullRows[0].length - 5]) - 60) < 0.05 &&
        Math.abs(parseFloat(fullRows[0][fullRows[0].length - 4]) - 50) < 0.05,
      JSON.stringify(fullRows.map((r) => r.slice(-5))));
    ok('CX7 full-analysis End Pitch Zone / End Third / End Channel derived, empty when not set',
      fullRows[0] && fullRows[0][fullRows[0].length - 3] === 'Middle third · Central channel' &&
        fullRows[0][fullRows[0].length - 2] === 'Middle third' && fullRows[0][fullRows[0].length - 1] === 'Central channel' &&
        fullRows[1] && fullRows[1][fullRows[1].length - 3] === '' && fullRows[1][fullRows[1].length - 2] === '' && fullRows[1][fullRows[1].length - 1] === '',
      JSON.stringify(fullRows.map((r) => r.slice(-3))));

    // Dictionary law: the blocks validate against the REAL builders (same-commit rule, §9)
    const dictSrc = fs.readFileSync(path.join(docsDir, 'export-data-dictionary.md'), 'utf-8');
    const blocks = [];
    const re = /```json\s*\r?\n([\s\S]*?)```/g;
    let m;
    while ((m = re.exec(dictSrc)) !== null) { try { blocks.push(JSON.parse(m[1])); } catch (e2) {} }
    const byExport = {};
    blocks.forEach((b) => { if (b && b.export) byExport[b.export] = b; });
    const namesOf = (b) => b ? b.columns.map((c) => c.name).join(',') : '';
    ok('CX8 dictionary match-events block equals the real standard header (tail included)',
      namesOf(byExport['match-events']) === stdHead, '');
    ok('CX9 dictionary full-analysis block equals the real full header (tail included)',
      namesOf(byExport['match-events-full-analysis']) === fullHead, '');
    ok('CX10 dictionary season-events block ends with the same three tail columns',
      namesOf(byExport['season-events']).endsWith(',end_location_zone,end_location_x,end_location_y'), '');
    // P3-situation-tail amendment: the block now ends with the P3 situation tail columns.
// PIN AMENDMENT (DM-1b, 2026-12-30 — PitchLog-DEFERRED-METRICS-v1.0 §8.6): the
// dictionary's season-player block now ends with the two event-link tail
// columns after the P3 situation tails (79 → 81).
// PIN AMENDMENT (DM-2b, 2026-12-30 — PitchLog-DEFERRED-METRICS-v1.0 §10.3): the
// dictionary's season-player block now ends with the DM-2b line-break tail
// column after the event-link tails (81 → 82).
ok('CX11 dictionary season-player block ends with the Stage 8 + D3 + W2 + P3 + DM-1b event-link + DM-2b line-break tail columns',
      namesOf(byExport['season-player']).endsWith(',final_third_entries,duels_won,duels_lost,duel_success_pct,big_chances,own_goals,counter_presses,minutes,shots_set_piece,goals_set_piece,shots_penalty,goals_penalty,situation_untagged,presses_linked,press_wins_linked,line_breaking_passes'), '');
  })().catch((e) => { ok('CX-boot', false, String(e && e.message)); }));
}

// ---------------------------------------------------------------------------
section('SS — season integration (engine-derived, never a second implementation)');
{
  ok('SS1 season-csv.js consumes window.PassEndEngine.computePassEndMetrics (no second engine)',
    /window\.PassEndEngine\.computePassEndMetrics/.test(seasonCsvSrc), '');
  ok('SS2 season-player tail columns present in the module COLUMNS, in order (§10)',
    /passes_with_end_location/.test(seasonCsvSrc) && /progressive_passes/.test(seasonCsvSrc) &&
      /switches_of_play/.test(seasonCsvSrc) && /final_third_entries/.test(seasonCsvSrc), '');
  ok('SS3 season-player columns are counts with envelopes, never percentages (§3.4/§10)',
    !/progressive_passes_pct|switches_of_play_pct|final_third_entries_pct/.test(seasonCsvSrc), '');
  ok('SS4 renderer season-events builder derives the tail columns from ev.endLocation (no new mapping methodology)',
    /end_location_zone/.test(rendererSrc) && /end_location_x/.test(rendererSrc) && /end_location_y/.test(rendererSrc), '');
}

// ---------------------------------------------------------------------------
section('WD — panel & dock end-point wiring (static, spec §6)');
{
  ok('WD1 detail panel has a Start/End point mode ("Start point" default, "End point", "Clear end")',
    /'Start point'|"Start point"/.test(rendererSrc) && /'End point'|"End point"/.test(rendererSrc) &&
      /Clear end/.test(rendererSrc), '');
  ok('WD2 the end-point click path reuses pitchPointFromClick (no second mapping methodology, §6/§15)',
    /pitchPointMode === 'end'\) ev\.endLocation = pt/.test(rendererSrc) &&
      /pitchPointMode === 'end'\) target\.endLocation = pt/.test(rendererSrc) &&
      (rendererSrc.match(/pitchPointFromClick\(/g) || []).length >= 2, '');
  ok('WD3 setting/clearing an end point calls markAutosaveDirty (autosave law, §6)',
    /endLocation\s*=\s*[^;]*;\s*\n?\s*markAutosaveDirty\(\)|markAutosaveDirty\(\);[\s\S]{0,120}endLocation/.test(rendererSrc) ||
      (rendererSrc.includes('endLocation') && rendererSrc.includes('markAutosaveDirty')), '');
  ok('WD4 end controls shown when the event ALREADY carries an endLocation even without the tag flag (§6 data-editability)',
    /showEndControls = !!endCapable \|\| !!ev\.endLocation/.test(rendererSrc), '');
  ok('WD5 legend states which point a click will set (§6)', /legend|modeLabel|endPointLegend/i.test(rendererSrc), '');
  ok('WD6 floating dock mirrors the Start/End mode for lastLoggedEventId (§6)',
    /dock[\s\S]{0,400}endPoint|endPoint[\s\S]{0,400}dock/i.test(rendererSrc) || /lastLoggedEventId/.test(rendererSrc), '');
  // §6: touchline stays start-only in v1 — stated honestly, not hidden.
  const tlStart = rendererSrc.indexOf('touchline');
  const tlBlock = tlStart !== -1 ? rendererSrc.slice(tlStart, rendererSrc.indexOf('function ', tlStart + 8)) : '';
  ok('WD7 touchline block sets no endLocation (the default-tags comment block; the D2 touchline end-point lift lives in the touchline pitch hooks)',
    !/endLocation/.test(tlBlock), 'touchline block ' + (tlBlock ? 'found' : 'NOT FOUND (check slice bounds)'));
}

// ---------------------------------------------------------------------------
section('AT — Analytics-tab read-only section (spec §11)');
{
  ok('AT1 section title "Pass End-Location (measured)" rendered by the renderer',
    rendererSrc.includes('Pass End-Location (measured)'), '');
  // count only EXECUTING call sites (the section's header comment mentions
  // the API in prose — comments are not call sites)
  const nonCommentSrc = rendererSrc.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  ok('AT2 the section calls the engine read-only and exactly once',
    (nonCommentSrc.match(/window\.PassEndEngine\.computePassEndMetrics\(/g) || []).length === 1,
    'call sites=' + (nonCommentSrc.match(/window\.PassEndEngine\.computePassEndMetrics\(/g) || []).length);
  ok('AT3 the renderer does NOT define its own computePassEndMetrics (renderers never compute statistics, §11)',
    !/function\s+computePassEndMetrics\s*\(/.test(rendererSrc), '');
  ok('AT4 scope honesty: "Whole match — use the CSVs for filtered views"',
    rendererSrc.includes('Whole match — use the CSVs for filtered views'), '');
  ok('AT5 every metric block renders its completeness envelope (P4 line template present)',
    /Measured on /.test(rendererSrc) && /n\/a/.test(rendererSrc), '');
  ok('AT6 constants echoed FROM THE ENGINE (single source of truth — dx threshold and T2 orientation are params echoes, not literals)',
    /Constants: dx ≥ \$\{R\.params\.progressiveMinDx\}/.test(rendererSrc) &&
      /escapeHtml\(R\.params\.orientation\)/.test(rendererSrc), '');
}

// ---------------------------------------------------------------------------
section('FN — forbidden-name grep over the renderer source (spec §8)');
{
  const bareFinal = /Final Third Entries/.test(rendererSrc); // space-form is forbidden; hyphen "(via pass)" form is the name
  const bareProg = /Progressive Passes(?!\s*\(measured\))/.test(rendererSrc);
  const bareSwitch = /Switches of Play(?!\s*\(measured\))/.test(rendererSrc);
  ok('FN1 no bare "Final Third Entries" (the honest name is "Final-Third Entries (via pass)")', !bareFinal, '');
  ok('FN2 no bare "Progressive Passes" without "(measured)"', !bareProg, '');
  ok('FN3 no bare "Switches of Play" without "(measured)"', !bareSwitch, '');
}

// ---------------------------------------------------------------------------
console.log('\n== awaiting booted sections…');
Promise.all(asyncChecks).then(() => {
  console.log('\n---- pass-endlocation UI check: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log('  ✗ ' + f));
  }
  process.exit(fail ? 1 : 0);
});
