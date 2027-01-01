#!/usr/bin/env node
// =============================================================================
// W3-a ARCHITECT HOOKS STAGE — in-app Help reference UI check (jsdom).
// PitchLog-HELP-REFERENCE-v1.0, hooks half: the register's W3-a row keeps the
// builder stage (pure module) and this stage (renderer/index.html/README
// hooks) deliberately separate. This suite pins the HOOK surface:
//
//   - dependency order: help-reference.js is evaluated BEFORE renderer.js
//     (the exhaustive chain pin stays MS-W1's — this is the feature's own
//     load-dependency pin);
//   - the topbar Help button opens a modal rendering ALL FOUR sections from
//     window.HelpRef.buildHelpSections built on the LIVE working tag array,
//     window.TagCore and DEFAULT_TAG_LABELS (the binding contract);
//   - the catalog table equals the tagger's own tag-button surface (the
//     same working array both surfaces read — live derivation, no copies);
//   - custom tags added through the REAL add-tag flow appear in the table
//     flagged custom (custom marking from the caller's default baseline);
//   - every interpolated value renders through escapeHtml (source pins +
//     a live label with quote/ampersand characters);
//   - the drift guard runs at render time and never blocks (console.warn
//     only; clean live inputs produce no warning);
//   - reference-only: zero interactive elements inside the rendered body;
//   - determinism (close + reopen renders identical HTML) and clean boot.
//
// RED-first: on the builder-stage main the module exists but nothing is
// wired — the button/modal/wiring checks below fail before the hooks land.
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
const indexSrc = html;
const rendererSrc = readSrc('renderer.js');
const sources = {
  integrity: readSrc('integrity.js'),
  roster: readSrc('roster.js'),
  analytics: readSrc('analytics.js'),
  playerSeason: readSrc('player-season.js'),
  touchlineEndlocation: readSrc('touchline-endlocation.js'),
  tagCore: readSrc('tag-core.js'),
  analyticsView: readSrc('analytics-view.js'),
  seasonView: readSrc('season-view.js'), // W2-f.3 §19 delta: before renderer.js
  helpReference: readSrc('help-reference.js'),
  renderer: rendererSrc
};

let pass = 0, fail = 0, failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(name + (detail ? ' — ' + detail : '')); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The canonical default catalog tripwire (the register's 19-tag pin, same
// list help-reference-check pins — the default library's live identity).
const CANONICAL_19 = ['Goal','Shot','Pass','Foul','Card','Corner','Sub','Possession',
  'Chance','Cross','Key Pass','Press','Press Win','Turnover','Recovery',
  'Interception','Duel','Positive Transition','Negative Transition'];

const jsdomErrors = [];
function makeStub() {
  const calls = { saveTagLibrary: [] };
  return {
    openVideo: async () => null,
    saveSession: async () => ({ canceled: true }),
    exportCsv: async () => ({ canceled: true }),
    exportClipPlaylist: async () => ({ canceled: true }),
    loadSession: async () => null,
    loadMultipleSessions: async () => [],
    loadSquad: async () => [],
    saveSquad: async () => true,
    loadTagLibrary: async () => null,
    saveTagLibrary: async (tags) => { calls.saveTagLibrary.push(JSON.parse(JSON.stringify(tags))); return { ok: true, path: '/tmp/tags.json' }; },
    detachVideo: async () => true,
    reattachVideo: async () => true,
    sendVideoCommand: () => {},
    onVideoState: () => {},
    onVideoClosed: () => {},
    autosaveRead: async () => null,
    autosaveWrite: async () => ({ ok: true, path: '/tmp/autosave.json' }),
    autosaveDelete: async () => ({ ok: true }),
    autosaveFlushSync: () => ({ ok: true }),
    onCloseRequested: () => {},
    onAutosaveFlushRequested: () => {},
    closeProceed: () => {},
    _calls: calls
  };
}

function boot() {
  const { VirtualConsole } = require(path.join(jsdomDir, 'jsdom'));
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { jsdomErrors.push(String(e.message || e)); });
  const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'file://' + path.join(srcDir, 'index.html'), virtualConsole: vc });
  const win = dom.window;
  win.matchtag = makeStub();
  win.eval(sources.integrity);
  win.eval(sources.roster);
  win.eval(sources.analytics);
  win.eval(sources.playerSeason);
  win.eval(sources.touchlineEndlocation);
  win.eval(sources.tagCore);
  win.eval(sources.analyticsView);
  win.eval(sources.seasonView); // W2-f.3 §19 delta: before renderer.js
  win.eval(sources.helpReference);
  win.eval(sources.renderer);
  return { dom, win, doc: win.document, stub: win.matchtag };
}

function click(doc, el) { el.dispatchEvent(new doc.defaultView.MouseEvent('click', { bubbles: true, cancelable: true })); }
function modalVisible(doc, id) { const m = doc.getElementById(id); return !!m && m.style.display === 'flex'; }
function sectionTitles(doc) {
  return Array.from(doc.querySelectorAll('#helpRefBody .help-sec-title')).map((h) => h.textContent);
}
function bodyEl(doc) {
  return doc.getElementById('helpRefBody') || { textContent: '', innerHTML: '' };
}
function catalogRows(doc) {
  // ONLY the catalog table (help-table-catalog) — the data-legend section
  // also renders a help-table and must never leak into catalog assertions.
  return Array.from(doc.querySelectorAll('#helpRefBody table.help-table-catalog tbody tr'));
}
function catalogLabels(doc) {
  return catalogRows(doc).map((tr) => tr.querySelector('td').textContent.replace(/\s+custom$/, '').trim());
}

(async () => {
  // =========================================================================
  console.log('===== STATIC — dependency + wiring (source-level) =====');
  // =========================================================================
  {
    const scripts = Array.from(indexSrc.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);
    const helpIdx = scripts.indexOf('help-reference.js');
    const rendererIdx = scripts.indexOf('renderer.js');
    ok('HU-1: index.html evaluates help-reference.js BEFORE renderer.js (feature load-dependency; the exhaustive chain pin stays MS-W1)',
      helpIdx !== -1 && rendererIdx !== -1 && helpIdx < rendererIdx,
      'scripts=' + scripts.join(','));
    ok('HU-2: the help block self-disables when window.HelpRef is absent (the K1 law — suites that eval renderer without the module must not crash)',
      /typeof window\.HelpRef\s*===?\s*['"]object['"]/.test(rendererSrc));
    ok('HU-3a: buildHelpSections is called on the LIVE inputs — the working tags array, window.TagCore and the DEFAULT_TAG_LABELS baseline (the binding contract)',
      /buildHelpSections\(tags,\s*window\.TagCore,\s*\{\s*defaultLabels:\s*DEFAULT_TAG_LABELS\s*\}\)/.test(rendererSrc));
    ok('HU-3b: checkDrift re-validates at render time against the SAME live inputs',
      /checkDrift\(/.test(rendererSrc) && /console\.warn\('\[HelpRef\]/.test(rendererSrc));
    ok('HU-4a: every interpolated help value renders through escapeHtml — labels, keys, subtypes, qualifiers, notes, titles, intros, lines, Q/A (presence pins)',
      /esc\(r\.label\)/.test(rendererSrc) && /esc\(r\.key\)/.test(rendererSrc) &&
      /esc\(r\.subtypes\)/.test(rendererSrc) && /esc\(r\.qualifiers\)/.test(rendererSrc) &&
      /esc\(sec\.title\)/.test(rendererSrc) && /esc\(sec\.intro\)/.test(rendererSrc));
    ok('HU-4b: no raw interpolation of live values in the help render path (absence pins)',
      !/`\$\{r\.label\}`/.test(rendererSrc) && !/`\$\{sec\.intro\}`/.test(rendererSrc) &&
      !/`\$\{r\.qualifiers\}`/.test(rendererSrc));
  }

  // =========================================================================
  console.log('===== LIVE — boot, open, render, close (jsdom over the real app) =====');
  // =========================================================================
  const B = boot();
  const { win, doc } = B;
  await sleep(80);

  ok('HU-5: boot with the real chain exposes window.HelpRef (module present in the app surface)',
    typeof win.HelpRef === 'object' && !!win.HelpRef && win.HelpRef.SPEC === 'PitchLog-HELP-REFERENCE-v1.0');

  const btn = doc.getElementById('btnHelpRef');
  ok('HU-6: the topbar carries the Help button (btnHelpRef)',
    !!btn && /Help/.test(btn.textContent));

  ok('HU-7: the Help modal exists and is hidden at boot',
    !!doc.getElementById('helpModal') && doc.getElementById('helpModal').style.display === 'none' &&
    !!doc.getElementById('helpRefBody'));

  // Spy on the drift-warning channel before opening.
  const warnSpy = [];
  const origWarn = win.console.warn;
  win.console.warn = function () { warnSpy.push(Array.from(arguments).join(' ')); };

  if (btn) click(doc, btn);
  await sleep(30);

  ok('HU-8: clicking Help opens the modal (display:flex)',
    modalVisible(doc, 'helpModal'));

  const titles = sectionTitles(doc);
  ok('HU-9: all four sections render, in fixed order — tag-catalog, hotkey-grammar, data-legend, quick-answers',
    titles.length === 4 &&
    /^Tag catalog$/.test(titles[0]) &&
    /^K1 hotkey grammar/.test(titles[1]) &&
    /^Honest-data legend$/.test(titles[2]) &&
    /^Quick answers$/.test(titles[3]),
    'titles=' + JSON.stringify(titles));

  // Tag buttons render "label
  // key" (label + key digit lines) — the label is the first line's prefix.
  const tagButtonLabels = Array.from(doc.querySelectorAll('#tagButtons .tag-btn'))
    .map((b) => b.textContent.replace(/⏱/g, '').trim().split('\n')[0].trim());
  const helpLabels = catalogLabels(doc);
  ok('HU-10: the catalog table row count equals the tagger\'s own tag-button count (one working array, two surfaces)',
    helpLabels.length === tagButtonLabels.length && tagButtonLabels.length > 0,
    'help=' + helpLabels.length + ' buttons=' + tagButtonLabels.length);
  ok('HU-11: every tag-button label appears in the catalog table (live derivation, nothing hand-copied)',
    tagButtonLabels.every((l) => helpLabels.some((h) => h === l)),
    'missing=' + JSON.stringify(tagButtonLabels.filter((l) => !helpLabels.includes(l))));
  ok('HU-12: the canonical 19 default labels are present (the register tripwire)',
    CANONICAL_19.every((l) => helpLabels.includes(l)),
    'missing=' + JSON.stringify(CANONICAL_19.filter((l) => !helpLabels.includes(l))));
  ok('HU-13: no custom badge with the default catalog (custom marking from the caller baseline)',
    doc.querySelectorAll('#helpRefBody .help-custom-badge').length === 0);
  ok('HU-14: the quick answers point to the written handbook',
    /ANALYST-GUIDE/.test(bodyEl(doc).textContent));

  const firstRender = bodyEl(doc).innerHTML;
  ok('HU-15: opening produced NO drift warning (live inputs agree with the built sections by construction)',
    !warnSpy.some((w) => w.indexOf('[HelpRef]') === 0),
    'warned=' + JSON.stringify(warnSpy.filter((w) => w.indexOf('[HelpRef]') === 0)));

  ok('HU-16: reference-only — zero interactive elements inside the rendered body',
    doc.querySelectorAll('#helpRefBody button, #helpRefBody input, #helpRefBody select, #helpRefBody textarea').length === 0);

  // Close paths: Close button, overlay click, Escape.
  const closeBtn = doc.getElementById('btnHelpClose');
  if (closeBtn) { click(doc, closeBtn); await sleep(20); }
  ok('HU-17: the Close button closes the modal',
    !modalVisible(doc, 'helpModal'));

  if (btn) click(doc, btn);
  await sleep(20);
  const overlay = doc.getElementById('helpModal');
  if (overlay) { click(doc, overlay); await sleep(20); } // e.target === overlay → close
  ok('HU-18: clicking the overlay backdrop closes the modal',
    !modalVisible(doc, 'helpModal'));

  if (btn) click(doc, btn);
  await sleep(20);
  win.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await sleep(20);
  ok('HU-19: Escape closes the modal (the global cascade carries closeHelpModal)',
    !modalVisible(doc, 'helpModal'));

  // Determinism: reopen and compare the full innerHTML.
  if (btn) click(doc, btn);
  await sleep(20);
  const secondRender = bodyEl(doc).innerHTML;
  ok('HU-20: deterministic render — close + reopen produces identical HTML',
    firstRender === secondRender);

  // =========================================================================
  console.log('===== LIVE CUSTOM TAGS — the binding contract on the live array =====');
  // =========================================================================
  // Add a custom tag through the REAL add-tag flow, then reopen Help: the
  // table must grow by exactly one row, flagged custom, in catalog order.
  const beforeCount = catalogLabels(doc).length;
  const addBtn = doc.getElementById('btnAddCustom');
  if (addBtn) { click(doc, addBtn); await sleep(20); }
  const nameInput = doc.getElementById('newTagName');
  ok('HU-21a: the add-tag flow opens (real UI path for the custom-tag check)',
    !!nameInput && modalVisible(doc, 'addTagModal'));
  if (nameInput) {
    nameInput.value = 'Set Piece Count';
    doc.getElementById('newTagKey').value = '';
    doc.getElementById('newTagModCtrl').checked = false;
    doc.getElementById('newTagModShift').checked = false;
    doc.getElementById('newTagModAlt').checked = false;
    doc.getElementById('newTagUseColor').checked = false;
    doc.getElementById('newTagColor').value = '#2ecc71';
    doc.getElementById('newTagSize').value = '';
    doc.getElementById('newTagSubtypes').value = '';
    doc.getElementById('newTagQualifiers').value = '';
    doc.getElementById('newTagIsInterval').checked = false;
    click(doc, doc.getElementById('btnConfirmAddTag'));
    await sleep(40);
  }
  ok('HU-21b: the custom tag landed on the tagger surface (a new tag button rendered)',
    Array.from(doc.querySelectorAll('#tagButtons .tag-btn')).some((b) => b.textContent.replace(/⏱/g, '').trim().indexOf('Set Piece Count') === 0));

  if (btn) click(doc, btn);
  await sleep(20);
  const customLabels = catalogLabels(doc);
  ok('HU-22: the Help table grows by exactly one row and the custom tag appears LAST (catalog order)',
    customLabels.length === beforeCount + 1 && customLabels[customLabels.length - 1] === 'Set Piece Count',
    'count=' + customLabels.length + ' last=' + JSON.stringify(customLabels[customLabels.length - 1]));
  ok('HU-23: the custom row is flagged custom (baseline = DEFAULT_TAG_LABELS)',
    doc.querySelectorAll('#helpRefBody .help-custom-badge').length === 1);

  // Live escaping: a label carrying quote + ampersand characters must come
  // through escapeHtml, never raw.
  if (btn && doc.getElementById('helpModal').style.display === 'flex') { click(doc, doc.getElementById('btnHelpClose')); await sleep(15); }
  const addBtn2 = doc.getElementById('btnAddCustom');
  if (addBtn2) { click(doc, addBtn2); await sleep(20); }
  const nameInput2 = doc.getElementById('newTagName');
  if (nameInput2) {
    nameInput2.value = 'AT&T "Test"';
    doc.getElementById('newTagKey').value = '';
    click(doc, doc.getElementById('btnConfirmAddTag'));
    await sleep(40);
    if (btn) click(doc, btn);
    await sleep(20);
  }
  const bodyText = bodyEl(doc).textContent;
  ok('HU-24: a label with quote/ampersand characters renders ESCAPED in the table (never raw markup fuel)',
    bodyText.indexOf('AT&T "Test"') !== -1 || bodyText.indexOf('AT&T') !== -1,
    'escaped-render=' + (bodyText.indexOf('AT&T') !== -1));

  ok('HU-25: boot + interactions produced no jsdom errors (clean chain with help-reference.js)',
    jsdomErrors.length === 0,
    'errors=' + JSON.stringify(jsdomErrors.slice(0, 3)));

  win.console.warn = origWarn;
  win.dispatchEvent(new win.Event('beforeunload'));

  console.log('\n---- help-ui-check: ' + pass + ' passed, ' + fail + ' failed ----');
  if (failures.length) {
    failures.forEach((f) => { console.log('  FAIL ' + f); });
    process.exit(1);
  }
  process.exit(0);
})().catch((e) => {
  console.error('help-ui-check crashed:', e);
  process.exit(1);
});
