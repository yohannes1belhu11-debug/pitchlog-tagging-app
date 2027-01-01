// PitchLog / MatchTag — K1 hotkey tagging UI wiring check (functional, jsdom).
// Companion to tests/hotkey-engine-tests.js (pure grammar) and
// tests/hotkey-player-resolution-tests.js (season linkage). Boots the REAL
// index.html + integrity.js + roster.js + analytics.js + player-season.js +
// tag-core.js + analytics-view.js + hotkey-engine.js + renderer.js into
// jsdom with a stubbed window.matchtag (preload bridge) and verifies:
//
//   UI-1  default state: K1 OFF — classic digit tagging intact ('3' -> Pass),
//         buffer pill hidden, badge hidden.
//   UI-2  F9 turns K1 ON: buffer pill + badge visible; digits accumulate
//         WITHOUT creating an event; classic dispatch is gated (spec §2).
//   UI-3  the owner's season sequence: squad #9 resolves to a PLAYER —
//         '9 x w' commits a Press event attributed to that player with the
//         R1 outcome (event row shows name + outcome word); autosave fires.
//   UI-4  Escape cancels the buffer; no event created.
//   UI-5  settings modal round-trip: rows render from the map; reassigning
//         the Press action key persists and the NEW key works immediately.
//   UI-6  F9 turns K1 OFF: classic tagging restored, pill + badge hidden.
//
// jsdom is NOT a project dependency: it lives only in the git-ignored
// tests/.jsdom-scratch folder.
//
// Run:  node tests/hotkey-ui-check.js   (from the pitchlog root)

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
const integritySrc = fs.readFileSync(path.join(srcDir, 'integrity.js'), 'utf-8');
const rosterSrc = fs.readFileSync(path.join(srcDir, 'roster.js'), 'utf-8');
const analyticsSrc = fs.readFileSync(path.join(srcDir, 'analytics.js'), 'utf-8');
const playerSeasonSrc = fs.readFileSync(path.join(srcDir, 'player-season.js'), 'utf-8');
const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf-8');
const analyticsViewSrc = fs.readFileSync(path.join(srcDir, 'analytics-view.js'), 'utf-8'); // W2-f §19 delta
const seasonViewSrc = fs.readFileSync(path.join(srcDir, 'season-view.js'), 'utf-8'); // W2-f.3 §19 delta: before renderer.js
const tagCoreSrc = fs.readFileSync(path.join(srcDir, 'tag-core.js'), 'utf-8'); // W2-f.2 §19 delta
const hotkeySrc = fs.readFileSync(path.join(srcDir, 'hotkey-engine.js'), 'utf-8'); // K1 §9: before renderer.js

const results = [];
function ok(name, cond, detail) {
  results.push({ name, pass: !!cond, detail: detail || '' });
  if (!cond) process.exitCode = 1;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function baseStub(overrides) {
  return Object.assign({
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
  }, overrides || {});
}

const SQUAD = [
  { id: 'player_9', number: '9', name: 'Abebe' },
  { id: 'player_10', number: '10', name: 'Kebede' }
];

async function boot() {
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'file://' + path.join(srcDir, 'index.html') });
  const win = dom.window;
  const autosaveWrites = [];
  win.matchtag = baseStub({
    autosaveRead: async () => null,
    loadSquad: async () => JSON.parse(JSON.stringify(SQUAD)),
    autosaveWrite: async (data) => { autosaveWrites.push(JSON.parse(JSON.stringify(data || {}))); return { ok: true }; }
  });
  win.eval(integritySrc);
  win.eval(rosterSrc);
  win.eval(analyticsSrc);
  win.eval(playerSeasonSrc);
  win.eval(tagCoreSrc); // W2-f.2 §19 delta: before renderer.js
  win.eval(analyticsViewSrc); // W2-f §19 delta: before renderer.js
  win.eval(hotkeySrc); // K1 §9: before renderer.js
  win.eval(seasonViewSrc); // W2-f.3 §19 delta: before renderer.js
  win.eval(rendererSrc);
  await sleep(250); // squad load + autosave recovery check
  return { dom, win, doc: win.document, autosaveWrites };
}

function key(win, k, extra) {
  win.dispatchEvent(new win.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, extra || {})));
}
function click(win, el) {
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
}
function eventCount(doc) {
  const el = doc.getElementById('eventCount');
  return el ? parseInt(el.textContent, 10) || 0 : -1;
}
function lastEventRowText(doc) {
  const rows = doc.querySelectorAll('#eventList .event-row');
  const last = rows[rows.length - 1];
  return last ? last.textContent : '';
}

(async () => {
  // =========================================================================
  // UI-1 — default OFF: classic tagging intact
  // =========================================================================
  console.log('== UI-1. default OFF: classic digit tagging intact ==');
  let ctx;
  {
    ctx = await boot();
    const { win, doc } = ctx;
    const buf = doc.getElementById('hotkeyBuffer');
    const badge = doc.getElementById('k1ModeBadge');
    ok('U1a buffer pill exists', !!buf, '');
    ok('U1b badge exists', !!badge, '');
    ok('U1c buffer hidden while K1 is OFF', buf.style.display === 'none', 'display=' + buf.style.display);
    ok('U1d badge hidden while K1 is OFF', badge.style.display === 'none', 'display=' + badge.style.display);
    key(win, '3'); // classic digit shortcut: Pass
    await sleep(30);
    ok('U1e classic digit dispatch works with K1 OFF (Pass logged)', eventCount(doc) === 1,
      'count=' + eventCount(doc));
    ok('U1f the logged event is a Pass', /Pass/.test(lastEventRowText(doc)), lastEventRowText(doc).slice(0, 80));
    // clean slate for the next blocks
    key(win, 'z', { ctrlKey: true }); // Ctrl+Z undo (both modes)
    await sleep(30);
    ok('U1g undo still works (0 events again)', eventCount(doc) === 0, 'count=' + eventCount(doc));
  }

  // =========================================================================
  // UI-2 — F9 ON: K1 owns the digits, nothing fires until a sequence completes
  // =========================================================================
  console.log('== UI-2. F9 ON: digits accumulate, classic dispatch gated ==');
  {
    const { win, doc } = ctx;
    key(win, 'F9');
    await sleep(20);
    const buf = doc.getElementById('hotkeyBuffer');
    const badge = doc.getElementById('k1ModeBadge');
    ok('U2a F9 shows the buffer pill', buf.style.display === 'block', 'display=' + buf.style.display);
    ok('U2b F9 shows the badge', badge.style.display === 'inline-block', 'display=' + badge.style.display);
    key(win, '3'); // in K1 mode this is a NUMBER, not the Pass shortcut
    await sleep(20);
    ok('U2c digit does NOT create an event in K1 mode', eventCount(doc) === 0, 'count=' + eventCount(doc));
    ok('U2d buffer shows the accumulated number', /#3/.test(doc.getElementById('hotkeyBufferText').textContent),
      doc.getElementById('hotkeyBufferText').textContent);
  }

  // =========================================================================
  // UI-3 — the owner's season sequence: number -> action -> attribute
  // =========================================================================
  console.log('== UI-3. 9 x w commits a Press attributed to squad #9 (Abebe) ==');
  {
    const { win, doc, autosaveWrites } = ctx;
    key(win, 'Escape'); // clear the U2 buffer first
    await sleep(20);
    key(win, '9');
    await sleep(20);
    ok('U3a live resolution shows the player name in the buffer', /Abebe/.test(doc.getElementById('hotkeyBufferText').textContent),
      doc.getElementById('hotkeyBufferText').textContent);
    key(win, 'x'); // Press (default action key)
    await sleep(20);
    ok('U3b buffer shows the action', /Press/.test(doc.getElementById('hotkeyBufferText').textContent),
      doc.getElementById('hotkeyBufferText').textContent);
    key(win, 'w'); // Success -> all mapped groups filled -> commit
    await sleep(30);
    ok('U3c exactly one new event', eventCount(doc) === 1, 'count=' + eventCount(doc));
    const row = lastEventRowText(doc);
    ok('U3d the event row shows Press', /Press/.test(row), row.slice(0, 120));
    ok('U3e the event row shows the R1 outcome word (Success)', /Success/.test(row), row.slice(0, 120));
    ok('U3f THE SEASON LINKAGE: the event row shows the resolved player name (Abebe)', /Abebe/.test(row), row.slice(0, 120));
    // autosave: the commit path marks dirty; the debounced write fires at 1500ms
    await sleep(2200);
    ok('U3g autosave fired after the K1 commit', autosaveWrites.length > 0, 'writes=' + autosaveWrites.length);
    key(win, 'z', { ctrlKey: true });
    await sleep(30);
    ok('U3h undo works on a K1-committed event', eventCount(doc) === 0, 'count=' + eventCount(doc));
  }

  // =========================================================================
  // UI-4 — Escape cancels the buffer
  // =========================================================================
  console.log('== UI-4. Escape cancels ==');
  {
    const { win, doc } = ctx;
    key(win, '1');
    await sleep(20);
    ok('U4a buffer active with the digit', /#1/.test(doc.getElementById('hotkeyBufferText').textContent), '');
    key(win, 'Escape');
    await sleep(20);
    ok('U4b buffer cleared', /number, then action/.test(doc.getElementById('hotkeyBufferText').textContent),
      doc.getElementById('hotkeyBufferText').textContent);
    ok('U4c no event created by the cancelled sequence', eventCount(doc) === 0, 'count=' + eventCount(doc));
  }

  // =========================================================================
  // UI-5 — settings modal round-trip (reassign Press action key)
  // =========================================================================
  console.log('== UI-5. settings modal: reassign Press action key -> new key works ==');
  {
    const { win, doc } = ctx;
    click(win, doc.getElementById('btnHotkeys'));
    await sleep(20);
    ok('U5a modal opens', doc.getElementById('hotkeyModal').style.display === 'flex', '');
    const rows = doc.querySelectorAll('#hotkeyMapRows .k1-row');
    ok('U5b rows rendered for active tags', rows.length >= 15, 'rows=' + rows.length);
    const pressInput = doc.querySelector('#hotkeyMapRows input[data-k1-role="action"][data-k1-label="Press"]');
    ok('U5c Press action input shows the default key', pressInput && pressInput.value === 'x', 'value=' + (pressInput && pressInput.value));
    pressInput.value = 'q';
    click(win, doc.getElementById('btnHotkeySave'));
    await sleep(20);
    ok('U5d modal closes on save', doc.getElementById('hotkeyModal').style.display === 'none', '');
    key(win, '9');
    await sleep(20);
    key(win, 'q'); // the NEW action key
    await sleep(20);
    ok('U5e buffer shows Press via the new key', /Press/.test(doc.getElementById('hotkeyBufferText').textContent),
      doc.getElementById('hotkeyBufferText').textContent);
    key(win, 'w');
    await sleep(30);
    ok('U5f the reassigned key commits the same event', eventCount(doc) === 1 && /Press/.test(lastEventRowText(doc)),
      lastEventRowText(doc).slice(0, 120));
    key(win, 'z', { ctrlKey: true });
    await sleep(30);
  }

  // =========================================================================
  // UI-6 — F9 OFF: classic restored, pill + badge hidden, mode persisted
  // =========================================================================
  console.log('== UI-6. F9 OFF: classic restored + persistence ==');
  {
    const { win, doc } = ctx;
    key(win, 'F9');
    await sleep(20);
    ok('U6a buffer hidden again', doc.getElementById('hotkeyBuffer').style.display === 'none', '');
    ok('U6b badge hidden again', doc.getElementById('k1ModeBadge').style.display === 'none', '');
    // jsdom on a file:// origin has an opaque origin (localStorage throws) —
    // the renderer guards every localStorage touch with try/catch, so this
    // suite checks persistence only when the environment allows it.
    let modeStored = null;
    try { modeStored = win.localStorage.getItem('ethio-electric.hotkeyMode.v1'); } catch (e) { modeStored = 'opaque-origin'; }
    ok('U6c mode persisted OFF in localStorage', modeStored === 'off' || modeStored === 'opaque-origin', 'stored=' + modeStored);
    key(win, '3');
    await sleep(30);
    ok('U6d classic digit dispatch restored (Pass logged)', eventCount(doc) === 1 && /Pass/.test(lastEventRowText(doc)),
      'count=' + eventCount(doc));
    key(win, 'z', { ctrlKey: true });
    await sleep(30);
    ok('U6e clean finish (0 events)', eventCount(doc) === 0, 'count=' + eventCount(doc));
  }

  // -------------------------------------------------------------------------
  const pass = results.filter((r) => r.pass).length;
  const fail = results.length - pass;
  console.log('\n---- hotkey-ui-check: ' + pass + ' passed, ' + fail + ' failed ----');
  results.filter((r) => !r.pass).forEach((r) => console.log('  ✗ ' + r.name + (r.detail ? (' :: ' + r.detail) : '')));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('hotkey-ui-check crashed:', e && e.stack || e); process.exit(1); });
