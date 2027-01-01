#!/usr/bin/env node
// PitchLog / MatchTag — D2 QA-flow behavioral harness (QF series).
// =====================================================================
// Behavioral replica of the owner's Touchline QA flow (spec §12.4, as
// corrected by §15 ruling 5): the 2026-12-17 owner QA session proved that
// static source pins cannot protect a user-visible flow — the pre-tap
// chip defect (chips nested inside the located-subject branch) passed the
// static battery while breaking the first real QA session. This harness
// boots the app in jsdom and drives the actual DOM the way the owner
// does:
//
//   QF-A  fresh match → Touchline Mode → no chips; tag a Cross →
//         Start/End chips render BEFORE any pitch tap (the dock's law,
//         spec §6/§15 ruling 5), legend present, no Clear end yet
//   QF-B  point order independence: an END-first tap stores the end
//         point (Clear end appears) but draws nothing while no start
//         exists (the app-wide end-only law, same as the panel and dock);
//         setting the START afterwards makes the full render catch up —
//         dashed segment + 'Zone → Zone (end)' readout, data never lost
//   QF-H  hygiene: no jsdom errors during the whole flow
//
// HONEST SCOPE: jsdom does not compute CSS layout or paint. The visual
// dot/segment rendering is pinned by the module geometry (TouchlineEnd-
// Location.segmentGeometry/endDotGeometry) and verified visually in
// Electron; this harness pins the STATE FLOW and the readout behavior.
//
// Run:  node tests/touchline-endlocation-qaflow-check.js  (from project root)
'use strict';

const path = require('path');
const fs = require('fs');

const jsdomDir = process.env.JSDOM_PATH
  ? process.env.JSDOM_PATH
  : path.join(__dirname, '.jsdom-scratch', 'node_modules');

let JSDOM, VirtualConsole;
try {
  const j = require(path.join(jsdomDir, 'jsdom'));
  JSDOM = j.JSDOM;
  VirtualConsole = j.VirtualConsole;
} catch (e) {
  console.error('jsdom not found in ' + jsdomDir);
  process.exit(2);
}

const srcDir = path.join(__dirname, '..', 'src');
const read = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');

const results = [];
let SECTION = '(pre)';
function section(name) { SECTION = name; console.log('\n===== ' + name + ' ====='); }
function ok(name, cond) {
  results.push({ section: SECTION, name, pass: !!cond });
  console.log('  ' + (cond ? 'PASS' : 'FAIL') + ': ' + name);
}

const jsdomErrors = [];
const fakeNow = 1766000000000;

function boot() {
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { jsdomErrors.push(String(e.message || e)); });
  vc.on('error', (msg) => { jsdomErrors.push('console.error: ' + String(msg)); });
  const dom = new JSDOM(read('index.html'), { runScripts: 'dangerously', url: 'file://' + path.join(srcDir, 'index.html'), virtualConsole: vc });
  const win = dom.window;
  win.Date.now = () => fakeNow;
  // Touchline pitch geometry is stubbed like every pitch boot (the module
  // maps through getBoundingClientRect; jsdom reports 0s).
  const RECT = { left: 0, top: 0, right: 700, bottom: 450, width: 700, height: 450, x: 0, y: 0 };
  if (win.SVGElement) win.SVGElement.prototype.getBoundingClientRect = function () { return { ...RECT }; };
  else win.Element.prototype.getBoundingClientRect = function () { return { ...RECT }; };
  win.matchtag = {
    openVideo: async () => null,
    saveSession: async () => ({ canceled: true }),
    exportCsv: async () => ({ canceled: true }),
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
  };
  win.eval(read('integrity.js'));
  win.eval(read('roster.js'));
  win.eval(read('touchline-endlocation.js')); // D2 §19 delta: before renderer.js
  win.eval(read('tag-core.js')); // W2-f.2 §19 delta: before renderer.js
  win.eval(read('analytics-view.js')); // W2-f §19 delta: before renderer.js
  win.eval(read('season-view.js')); // W2-f.3 §19 delta: before renderer.js
  win.eval(read('renderer.js'));
  return { win, doc: win.document };
}

section('QF-A — fresh match: chips render pre-tap once an end-capable tag is last logged');
const { win, doc } = boot();
doc.getElementById('btnTouchlineToggle').click();
const readout = doc.getElementById('touchlinePitchReadout');
ok('QF-A1 touchline overlay opens with the quick-tag grid', doc.querySelectorAll('#touchlineQuickTags .touchline-tag-btn').length > 5);
ok('QF-A2 fresh match, nothing tagged: plain "No location set", no chips', readout.textContent === 'No location set' && !doc.getElementById('tlPitchModeEnd'));
const cross = [...doc.querySelectorAll('#touchlineQuickTags .touchline-tag-btn')].find((b) => b.textContent === 'Cross');
ok('QF-A3 Cross quick tag present (end-capable default)', !!cross);
cross.click();
ok('QF-A4 Start point chip renders PRE-TAP (the dock\'s law)', !!doc.getElementById('tlPitchModeStart'));
ok('QF-A5 End point chip renders PRE-TAP', !!doc.getElementById('tlPitchModeEnd'));
ok('QF-A6 legend present (module legendText)', !!doc.querySelector('#touchlinePitchReadout .pitch-mode-legend'));
ok('QF-A7 no Clear end chip yet (no end point set)', !doc.getElementById('tlClearEndLocation'));

section('QF-B — point order independence: end-first stores, start completes the render');
doc.getElementById('tlPitchModeEnd').click();
ok('QF-B1 End chip selected after the tap', doc.getElementById('tlPitchModeEnd').className.includes('selected'));
doc.getElementById('touchlinePitchSvg').dispatchEvent(new win.MouseEvent('click', { bubbles: true, clientX: 350, clientY: 225 }));
ok('QF-B2 end-first tap STORES the end point (Clear end appears)', !!doc.getElementById('tlClearEndLocation'));
ok('QF-B3 end-only data draws nothing yet ("No location set" readout)', readout.textContent.includes('No location set'));
doc.getElementById('tlPitchModeStart').click();
doc.getElementById('touchlinePitchSvg').dispatchEvent(new win.MouseEvent('click', { bubbles: true, clientX: 350, clientY: 225 }));
ok('QF-B4 start tap completes the render: (end) arrow readout', readout.textContent.includes('(end)'));
ok('QF-B5 Clear end survives (end point kept, not overwritten by the start tap)', !!doc.getElementById('tlClearEndLocation'));

section('QF-H — hygiene');
ok('QF-H1 no jsdom errors during the whole flow', jsdomErrors.length === 0);
if (jsdomErrors.length) console.log('  errors: ' + jsdomErrors.slice(0, 3).join(' | '));

const failed = results.filter((r) => !r.pass).length;
console.log('\n---- touchline end-location QA-flow check: ' + (results.length - failed) + ' passed, ' + failed + ' failed ----');
process.exit(failed === 0 ? 0 : 1);
