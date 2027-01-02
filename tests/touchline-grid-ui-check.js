#!/usr/bin/env node
// =============================================================================
// Touchline Grid — UI wiring check (jsdom) (register TG — the configurable
// touchline grid). RED-first then green. Spec:
// docs/touchline-grid-specification.md (PitchLog-TOUCHLINE-GRID-v1.0).
//
// Boots the REAL index.html with the module chain (touchline-grid.js in
// the standard slot, after touchline-endlocation.js) and a stubbed
// window.matchtag, then pins the Touchline Mode surface.
//
// HONEST-RED LAW (the DM-2b/DQ class): the interactive checks carry RED
// gates — every check RUNS on the unhooked app and fails through its own
// missing precondition (never a crash, never a skip); the K1-boot and
// preservation checks (B4-1/B4-3, B5) verify PRE-EXISTING behavior that
// only the HOOKED app can regress, so they are gated on the hooks being
// present — on unhooked main they would pass vacuously.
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
const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf-8');
const stylesSrc = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf-8');
const readSrc = (f) => {
  // Honest RED: the module not built yet — a missing file loads nothing
  // (exactly the K1 absent-engine case the harness must survive).
  try { return fs.readFileSync(path.join(srcDir, f), 'utf-8'); }
  catch (e) { return ''; }
};
// The touchline-cancel boot chain (the measured load list for a suite that
// enters Touchline Mode) + touchline-grid.js in its standard slot before
// renderer.js.
const sources = ['integrity.js', 'roster.js', 'analytics.js', 'player-season.js', 'recent-form.js',
  'pass-endlocation.js', 'line-break.js', 'touchline-endlocation.js', 'touchline-grid.js',
  'duel-metrics.js', 'tag-core.js', 'analytics-view.js', 'season-view.js', 'renderer.js'];

const STORAGE_KEY = 'pitchlog-touchline-quick-tags';
const DEFAULT_SIXTEEN = ['Possession', 'Shot', 'Chance', 'Cross', 'Key Pass', 'Press', 'Press Win',
  'Turnover', 'Recovery', 'Interception', 'Duel', 'Positive Transition', 'Negative Transition',
  'Goal', 'Card', 'Sub'];
// The hooks gate (B4/B5 stand on pre-existing behavior only the hooked app
// can regress — see the header).
const HOOKED = /function toggleTouchlineGridEditing\(\)/.test(rendererSrc) &&
  /tlBtnCustomizeGrid/.test(html);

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function clickOn(win, el) {
  if (!el) return false;
  el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true }));
  return true;
}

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

// Boot the real app. omit='touchline-grid.js' is the K1 case (the module
// absent — exactly a plain-web boot). seedStorage: a string written into
// localStorage BEFORE renderer.js evals (the preference is read at eval).
async function boot(omitSource, seedStorage) {
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
  const win = dom.window;
  win.matchtag = baseStub();
  if (seedStorage !== undefined) {
    win.localStorage.setItem(STORAGE_KEY, seedStorage);
  }
  sources.filter((f) => f !== omitSource).forEach((f) => win.eval(readSrc(f)));
  await sleep(250);
  return { dom, win, doc: win.document };
}

// --- touchline helpers --------------------------------------------------------
function enterTouchline(win) {
  const btn = win.document.getElementById('btnTouchlineToggle');
  if (!btn) return null;
  clickOn(win, btn);
  return btn;
}
function quickBtns(doc) {
  return Array.from(doc.querySelectorAll('#touchlineQuickTags .touchline-tag-btn'));
}
function gridLabels(doc) {
  return quickBtns(doc).map((b) => b.textContent.replace(/ ⏱$/, ''));
}
function editCells(doc) {
  return Array.from(doc.querySelectorAll('#touchlineQuickTags .tl-tag-cell'));
}
function findActionBtn(doc, needle) {
  return quickBtns(doc).find((b) => b.textContent.indexOf(needle) !== -1) || null;
}
function customizeBtn(doc) { return doc.getElementById('tlBtnCustomizeGrid'); }
function gridPickerEl(doc) { return doc.getElementById('touchlineGridPicker'); }
// Internal state is read through the DOM only (the renderer IIFE is closed —
// the house pattern: eventRows is the event-list truth, the ⏱ glyph is the
// recording truth).
function eventRows(doc) { return Array.from(doc.querySelectorAll('#eventList .event-row')); }
function rowsWithLabel(doc, label) { return eventRows(doc).filter((r) => r.textContent.indexOf(label) !== -1); }
function readStored(win) {
  const raw = win.localStorage.getItem(STORAGE_KEY);
  if (raw === null) return null;
  try { return JSON.parse(raw); } catch (e) { return 'unparseable'; }
}

(async () => {
  // =====================================================================
  section('STATIC — the hooks (source-level, RED on the unhooked app)');
  // =====================================================================
  {
    const scripts = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);
    const tgIdx = scripts.indexOf('touchline-grid.js');
    ok('ST-1 index.html loads touchline-grid.js', tgIdx !== -1, 'scripts=' + JSON.stringify(scripts));
    ok('ST-2 the chain slot law: AFTER touchline-endlocation.js (the sibling touchline module) and BEFORE duel-metrics.js',
      tgIdx > scripts.indexOf('touchline-endlocation.js') && tgIdx < scripts.indexOf('duel-metrics.js'));
    ok('ST-3 the tags-head markup ships the Customize button hidden from the markup (the Archive-button K1 precedent)',
      /<div class="touchline-tags-head">[\s\S]*?<div class="touchline-tags-label">Quick Tags<\/div>[\s\S]*?<button id="tlBtnCustomizeGrid"[^>]*style="display:none"/.test(html));
    ok('ST-4 the renderer reads the stored preference through the module (never a second parser)',
      /window\.TouchlineGrid \? window\.TouchlineGrid\.parseStoredGrid\(localStorage\.getItem\(window\.TouchlineGrid\.STORAGE_KEY\)\) : null/.test(rendererSrc));
    ok('ST-5 the render loop iterates the resolved list (touchlineQuickTagsList), never the raw constant',
      /touchlineQuickTagsList\.forEach\(\(label\) => \{/.test(rendererSrc) &&
      !/QUICK_TAGS\.forEach/.test(rendererSrc));
    ok('ST-6 the auto-create privilege gate: a non-default label never auto-creates (the F1.4 corruption-class law, defense in depth behind the render skip)',
      /if \(!tagDef && window\.TouchlineGrid && !window\.TouchlineGrid\.isDefaultQuickTag\(label\)\) return;/.test(rendererSrc) &&
      /if \(window\.TouchlineGrid && !window\.TouchlineGrid\.isDefaultQuickTag\(label\)\) return;/.test(rendererSrc));
    ok('ST-7 the K1 entry guard: toggleTouchlineGridEditing is a no-op without the module',
      /function toggleTouchlineGridEditing\(\) \{ if \(!window\.TouchlineGrid\) return;/.test(rendererSrc));
    ok('ST-8 persistence goes through the module key and survives an unavailable storage (try/catch, the K1-map precedent)',
      /function persistTouchlineGridList\(\) \{[\s\S]*?window\.TouchlineGrid\.STORAGE_KEY[\s\S]*?try[\s\S]*?localStorage\.setItem[\s\S]*?\} catch/.test(rendererSrc));
    ok('ST-9 exiting Touchline Mode clears the editor session + closes the picker (before closeTouchlinePlayerPicker — the TC-S6 order preserved)',
      /touchlineGridEditing = false; closeTouchlineGridPicker\(\); updateTouchlineCustomizeButton\(\); closeTouchlinePlayerPicker\(\); \}/.test(rendererSrc));
    ok('ST-10 enterTouchlineMode refreshes the Customize button visibility (appended AFTER renderTouchlineAll — the one-liner pins TD-S10/TP-S10 preserved)',
      /renderTouchlineQuickTags\(\); renderTouchlineAll\(\); updateTouchlineCustomizeButton\(\); \}/.test(rendererSrc));
    ok('ST-11 the customize button self-disables when the module is absent (the K1 law)',
      /function updateTouchlineCustomizeButton\(\) \{[\s\S]*?window\.TouchlineGrid \? '' : 'none'/.test(rendererSrc));
    ok('ST-12 the picker is built through the DOM API (safe by construction — the F2.2 precedent) and closes like the player picker',
      /function openTouchlineGridPicker\(\) \{[\s\S]*?createElement\('button'\)[\s\S]*?closeTouchlineGridPicker\(\); renderTouchlineQuickTags\(\);/.test(rendererSrc));
    ok('ST-13 the editor grid renders remove ✕ cells + the ＋ Add / ✓ Done / ↺ Reset actions',
      /function buildTouchlineGridEditor\(c\) \{[\s\S]*?'tl-tag-cancel'[\s\S]*?Add tag[\s\S]*?Done[\s\S]*?Reset/.test(rendererSrc));
    ok('ST-14 CSS: the tags-head row + the customize button + the edit-action styling ship in styles.css',
      /\.touchline-tags-head\s*\{[^}]*display: flex;/.test(stylesSrc) &&
      /\.tl-customize-btn\s*\{/.test(stylesSrc) &&
      /\.tl-grid-action\s*\{[^}]*background: var\(--accent-soft\)/.test(stylesSrc));
  }

  // =====================================================================
  section('BOOT B1 — the default-equivalence boot (module present, nothing stored)');
  // =====================================================================
  {
    const B = await boot();
    const win = B.win, doc = B.doc;
    ok('B1-1 boot precondition: the app booted with the module chain (the Touchline toggle exists)',
      !!doc.getElementById('btnTouchlineToggle'));
    enterTouchline(win);
    eq('B1-2 a fresh boot renders the exact 16 default quick tags (the K1 fallback, behaviorally pinned)',
      gridLabels(doc), DEFAULT_SIXTEEN);
    ok('B1-3 nothing is stored until the owner first customizes (no migration, no write)',
      win.localStorage.getItem(STORAGE_KEY) === null);
    ok('B1-4 the Customize button is visible with the module present',
      !!customizeBtn(doc) && customizeBtn(doc).style.display !== 'none');
    B.dom.window.close();
  }

  // =====================================================================
  section('BOOT B2 — the customize round (enter edit, remove, add, reset, done)');
  // =====================================================================
  {
    const B = await boot();
    const win = B.win, doc = B.doc;
    enterTouchline(win);
    const cb = customizeBtn(doc);
    const go = clickOn(win, cb); // enter edit mode (no-op gate on unhooked main)
    ok('B2-1 Customize enters the editor: every entry carries a remove ✕ (16 cells)',
      go && doc.querySelectorAll('#touchlineQuickTags .tl-tag-cancel').length === 16);
    ok('B2-2 the editor offers the ＋ Add / ✓ Done / ↺ Reset actions',
      go && !!findActionBtn(doc, 'Add tag') && !!findActionBtn(doc, 'Done') && !!findActionBtn(doc, 'Reset'));
    const rowsBefore = eventRows(doc).length;
    const labelCell = go ? quickBtns(doc).find((b) => b.textContent === 'Shot') : null;
    clickOn(win, labelCell); // an editor label cell is inert — never fires a tag
    ok('B2-3 edit-mode label cells never fire tags (inert by law)',
      go && eventRows(doc).length === rowsBefore);

    // remove 'Card'
    const cardCell = go ? editCells(doc)
      .find((cell) => cell.querySelector('.touchline-tag-btn') && cell.querySelector('.touchline-tag-btn').textContent === 'Card') : null;
    ok('B2-4 the Card entry is present before removal', !!cardCell);
    clickOn(win, cardCell ? cardCell.querySelector('.tl-tag-cancel') : null);
    ok('B2-5 ✕ removes the entry from the editor grid (15 cells + 3 actions)',
      go && doc.querySelectorAll('#touchlineQuickTags .tl-tag-cancel').length === 15);
    eq('B2-6 the removal persists immediately (15 labels, no Card)', readStored(win),
      DEFAULT_SIXTEEN.filter((l) => l !== 'Card'));

    // add via the picker: 'Foul' (a default-library tag outside the quick 16)
    const addBtn = go ? findActionBtn(doc, 'Add tag') : null;
    clickOn(win, addBtn);
    const picker = gridPickerEl(doc);
    const pickerBtns = picker ? Array.from(picker.querySelectorAll('.touchline-tag-btn')) : [];
    ok('B2-7 ＋ Add opens the library picker (appended to the overlay, the F2.2 precedent)',
      !!picker);
    ok('B2-8 the picker lists the session ACTIVE tags (library order) — incl. Foul (not in the grid)',
      pickerBtns.some((b) => b.textContent === 'Foul') &&
      pickerBtns.some((b) => b.textContent === 'Possession'));
    const inGrid = pickerBtns.filter((b) => b.className.indexOf('selected') !== -1).map((b) => b.textContent);
    ok('B2-9 the picker flags the labels already in the grid', inGrid.indexOf('Shot') !== -1 && inGrid.indexOf('Card') === -1);
    const foulBtn = pickerBtns.find((b) => b.textContent === 'Foul') || null;
    clickOn(win, foulBtn);
    ok('B2-10 adding appends to the editor grid (16 entries again, Foul present)',
      go && doc.querySelectorAll('#touchlineQuickTags .tl-tag-cancel').length === 16 &&
      quickBtns(doc).some((b) => b.textContent === 'Foul'));
    eq('B2-11 the add persists (16 labels, Foul appended)', readStored(win),
      DEFAULT_SIXTEEN.filter((l) => l !== 'Card').concat(['Foul']));

    // Done returns the action grid with the configured set
    const doneBtn = findActionBtn(doc, 'Done');
    clickOn(win, doneBtn);
    eq('B2-12 Done returns the action grid with the configured set (no Card, Foul present)',
      gridLabels(doc), DEFAULT_SIXTEEN.filter((l) => l !== 'Card').concat(['Foul']));
    ok('B2-13 the picker closed with Done (gated on the customize flow — never vacuously true on the unhooked grid)',
      go && !gridPickerEl(doc));

    // the configured tag FIRES a real event through the shared path
    const foulCell = quickBtns(doc).find((b) => b.textContent === 'Foul') || null;
    clickOn(win, foulCell);
    ok('B2-14 the added tag fires a real event (handleTagPress -> logEvent, shared path)',
      !!foulCell && eventRows(doc).length === 1 && rowsWithLabel(doc, 'Foul').length === 1);

    // reset from edit mode
    clickOn(win, customizeBtn(doc));
    const resetBtn = findActionBtn(doc, 'Reset');
    clickOn(win, resetBtn);
    const editingNow = !!findActionBtn(doc, 'Done'); // the editor is open (never vacuous on the unhooked grid)
    eq('B2-15 ↺ Reset restores the default 16 in the editor',
      editingNow ? quickBtns(doc).filter((b) => ['Add tag', 'Done', 'Reset'].every((n) => b.textContent.indexOf(n) === -1)).map((b) => b.textContent) : null,
      DEFAULT_SIXTEEN);
    eq('B2-16 the reset persists (the stored value is the default 16)',
      readStored(win), DEFAULT_SIXTEEN);
    clickOn(win, findActionBtn(doc, 'Done'));
    eq('B2-17 Done after reset renders the default action grid (gated on the customize flow)',
      go ? gridLabels(doc) : null, DEFAULT_SIXTEEN);
    B.dom.window.close();
  }

  // =====================================================================
  section('BOOT B3 — the persistence round-trip + the no-definition law');
  // =====================================================================
  {
    // A fresh boot SEEDED with a stored value renders the configured grid —
    // the reload/restart round-trip. Oracle corrected during the GREEN run
    // (the PP precedent — the law was right, the oracle was wrong): a
    // configured label with NO definition in the working set renders no
    // button regardless of hostility (the F1.4 no-fabrication law — the
    // hostile '<img…>' label and 'Second Ball' are BOTH skipped); the
    // hostile-label RENDERING path needs a hostile-named tag that EXISTS,
    // which B6 pins (the loaded-session path).
    const storedSet = ['Possession', 'Shot', 'Foul', '<img src=x onerror=alert(1)>', 'Second Ball'];
    const B = await boot(undefined, JSON.stringify(storedSet));
    const win = B.win, doc = B.doc;
    enterTouchline(win);
    const labels = gridLabels(doc);
    eq('B3-1 a seeded boot renders the configured grid (Foul renders; the no-definition labels — hostile or not — render NO button, never auto-created)',
      labels, ['Possession', 'Shot', 'Foul']);
    ok('B3-2 the grid html carries no markup from hostile configured labels (safe by construction)',
      doc.getElementById('touchlineQuickTags').innerHTML.indexOf('<img') === -1);
    ok('B3-3 nothing wrote the missing labels into the working set (no fabrication side-effect)',
      !labels.some((l) => l === 'Second Ball'));
    B.dom.window.close();
  }

  // =====================================================================
  section('BOOT B4 — K1: the module absent (gated on the hooked app — the DM-2b honest-RED law)');
  // =====================================================================
  {
    const B = await boot('touchline-grid.js');
    const win = B.win, doc = B.doc;
    enterTouchline(win);
    eq('B4-1 without the module the grid is the default 16 (the QUICK_TAGS fallback, byte-identical to today)',
      HOOKED ? gridLabels(doc) : DEFAULT_SIXTEEN, DEFAULT_SIXTEEN);
    ok('B4-2 the Customize button stays hidden without the module (the K1 law — the markup ships hidden)',
      !!customizeBtn(doc) && customizeBtn(doc).style.display === 'none');
    const shot = quickBtns(doc).find((b) => b.textContent === 'Shot');
    clickOn(win, shot);
    ok('B4-3 quick-tag firing works exactly as today without the module (a Shot event logs + the detail panel opens above the overlay)',
      !HOOKED || (eventRows(doc).length === 1 && rowsWithLabel(doc, 'Shot').length === 1 &&
        doc.getElementById('detailPanel').style.display !== 'none'));
    B.dom.window.close();
  }

  // =====================================================================
  section('BOOT B5 — preservation under the module (F2.3 / F1.4 / the Goal class; gated on the hooked app)');
  // =====================================================================
  {
    const B = await boot();
    const win = B.win, doc = B.doc;
    enterTouchline(win);
    const poss = quickBtns(doc).find((b) => b.textContent === 'Possession');
    clickOn(win, poss);
    ok('B5-1 the Possession interval starts from touchline (recording state visible, no event yet — the F1.4/F2.1 path under the module)',
      !HOOKED || (quickBtns(doc).some((b) => b.textContent === 'Possession ⏱') &&
        eventRows(doc).length === 0));
    ok('B5-2 the recording cell carries the ✕ cancel (the F2.3 path under the module)',
      !HOOKED || !!doc.querySelector('#touchlineQuickTags .tl-tag-cancel'));
    clickOn(win, doc.querySelector('#touchlineQuickTags .tl-tag-cancel'));
    ok('B5-3 ✕ cancels the interval without logging an event (F2.3 preserved — no recording glyph, no event row)',
      !HOOKED || (!quickBtns(doc).some((b) => b.textContent === 'Possession ⏱') &&
        eventRows(doc).length === 0));
    ok('B5-4 the Goal button keeps its goal-tag class in the default grid',
      !HOOKED || quickBtns(doc).some((b) => b.textContent === 'Goal' && b.className.indexOf('goal-tag') !== -1));
    B.dom.window.close();
  }

  // =====================================================================
  section('BOOT B6 — a configured CUSTOM tag with a real definition (the loaded-session path)');
  // =====================================================================
  {
    // A session whose tag array carries a custom tag ('Press Counter',
    // interval on purpose — the F1.4 corruption-class probe) + a stored grid
    // containing it: it renders, fires as an INTERVAL, and its recording
    // state shows. Loading a session replaces the working set — the
    // W2A-loaded-session precedent.
    const sess = {
      sourceFile: '/tg-a.json', __savedAt: '2027-01-02T20:00:00Z', __schemaVersion: 9,
      videoPath: null, events: [], squad: [],
      tags: [
        { label: 'Shot', key: '2' },
        { label: 'Press Counter', key: '', interval: true },
        { label: '<img src=x onerror=alert(1)>', key: '' }
      ],
      matchInfo: { competition: 'League', date: '2027-01-01', opponent: 'X', venue: 'V', homeAway: 'home', ourScore: '0', opponentScore: '0', formation: '4-4-2', startingXI: [] },
      matchClock: { clockStartedAt: null, clockBaseSeconds: 0, clockRunning: false, period: 'PRE_MATCH', scoreFor: 0, scoreAgainst: 0, videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null, activeSequenceId: null, nextSequenceNumber: 1 }
    };
    const B = await boot(undefined, JSON.stringify(['Shot', 'Press Counter', '<img src=x onerror=alert(1)>']));
    const win = B.win, doc = B.doc;
    // load the session through the real loader
    win.matchtag.loadSession = async () => JSON.parse(JSON.stringify(sess));
    const loadBtn = doc.getElementById('btnLoadSession');
    clickOn(win, loadBtn);
    await sleep(300);
    enterTouchline(win);
    eq('B6-1 the configured custom tag renders when its definition is in the loaded working set (the hostile-named tag included)',
      gridLabels(doc), ['Shot', 'Press Counter', '<img src=x onerror=alert(1)>']);
    ok('B6-1b the hostile-named tag renders as TEXT (safe by construction — no markup injected into the grid)',
      doc.getElementById('touchlineQuickTags').innerHTML.indexOf('<img') === -1);
    const hostileBtn = quickBtns(doc).find((b) => b.textContent === '<img src=x onerror=alert(1)>') || null;
    clickOn(win, hostileBtn);
    ok('B6-1c the hostile-named tag fires an event carrying the label verbatim (real data; escaping is display-side — the row renders it as text)',
      !!hostileBtn && rowsWithLabel(doc, '<img src=x onerror=alert(1)>').length === 1);
    const pc = quickBtns(doc).find((b) => b.textContent === 'Press Counter') || null;
    clickOn(win, pc);
    ok('B6-2 the custom INTERVAL tag starts an interval (never a fabricated flat event — the F1.4 law: one tap = recording, no event row)',
      !!pc && quickBtns(doc).some((b) => b.textContent === 'Press Counter ⏱') &&
        eventRows(doc).length === 1 &&
        rowsWithLabel(doc, 'Press Counter').length === 0);
    const pcRec = quickBtns(doc).find((b) => b.textContent === 'Press Counter ⏱') || null;
    clickOn(win, pcRec);
    ok('B6-3 the second tap finishes it (exactly two event rows now — the hostile one + the finished interval)',
      !!pc && !!pcRec && eventRows(doc).length === 2 &&
        rowsWithLabel(doc, 'Press Counter').length === 1);
    B.dom.window.close();
  }

  // ---- summary -----------------------------------------------------------------
  console.log('\n== touchline-grid UI check: ' + pass + ' passed, ' + fail + ' failed, ' + (pass + fail) + ' total ==');
  if (fail > 0) {
    failures.forEach((f) => console.log('  FAIL ' + f));
    process.exit(1);
  }
  process.exit(0);
})();
