#!/usr/bin/env node
// =============================================================================
// Touchline Grid — module check (register TG — "configurable touchline
// grid", the owner's pick from the 2027-01-02 grounded touchline menu).
// RED-first then green. Spec: docs/touchline-grid-specification.md
// (PitchLog-TOUCHLINE-GRID-v1.0).
//
// Pins the pure module laws (src/touchline-grid.js, window.TouchlineGrid):
//   - DEFAULT_GRID: the shipped 16 quick tags, exact order, frozen — and
//     BYTE-PINNED against the renderer's QUICK_TAGS literal (the D2
//     byte-equivalence precedent: the renderer constant is the K1 fallback
//     when the module is absent, so the two can never be allowed to drift);
//   - isDefaultQuickTag: the auto-create privilege law — ONLY the default
//     16 may be flat-auto-created by a touchline tap (the F1.4 corruption
//     class extended: a configured custom label never fabricates a
//     definition, so a custom interval tag can never degrade to an instant
//     event);
//   - parseStoredGrid: the stored-preference law — the raw localStorage
//     string in, the validated label list or null out (absent/invalid/
//     non-array/empty-after-normalization → null = the default grid
//     stands, never an empty unusable grid); strings only, trimmed,
//     empties dropped, exact-string dedup first-wins, order preserved,
//     hostile labels pass through VERBATIM (the renderer escapes, the
//     module never sanitizes data away);
//   - purity (the P1 class): no clock, no randomness, no I/O, no DOM;
//     deterministic; outputs share no reference with DEFAULT_GRID;
//   - the UMD law: window.TouchlineGrid in jsdom, module.exports in Node.
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

const srcDir = path.join(__dirname, '..', 'src');
let TG = null;
try { TG = require(path.join(srcDir, 'touchline-grid.js')); } catch (e) { TG = null; }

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

// The renderer source (for the QUICK_TAGS byte-equivalence pin).
const rendererPath = path.join(srcDir, 'renderer.js');
const rendererSrc = fs.existsSync(rendererPath) ? fs.readFileSync(rendererPath, 'utf-8') : '';
const QUICK_TAGS_ORACLE = ['Possession', 'Shot', 'Chance', 'Cross', 'Key Pass', 'Press', 'Press Win',
  'Turnover', 'Recovery', 'Interception', 'Duel', 'Positive Transition', 'Negative Transition',
  'Goal', 'Card', 'Sub'];

(async () => {
  // =====================================================================
  section('G0 — surface (UMD + exports)');
  // =====================================================================
  {
    ok('G0-1 the module loads from src/touchline-grid.js (require)', !!TG);
    ok('G0-2 SPEC is the exact spec id', !!TG && TG.SPEC === 'PitchLog-TOUCHLINE-GRID-v1.0');
    ok('G0-3 VERSION is a non-empty string', !!TG && typeof TG.VERSION === 'string' && TG.VERSION.length > 0);
    ok('G0-4 STORAGE_KEY is the exact localStorage key', !!TG && TG.STORAGE_KEY === 'pitchlog-touchline-quick-tags');
    ok('G0-5 DEFAULT_GRID is an array', !!TG && Array.isArray(TG.DEFAULT_GRID));
    ok('G0-6 isDefaultQuickTag is a function', !!TG && typeof TG.isDefaultQuickTag === 'function');
    ok('G0-7 parseStoredGrid is a function', !!TG && typeof TG.parseStoredGrid === 'function');
    ok('G0-8 the export surface is exactly the five names (no undeclared extras)',
      !!TG && JSON.stringify(Object.keys(TG).sort()) === JSON.stringify(
        ['DEFAULT_GRID', 'SPEC', 'STORAGE_KEY', 'VERSION', 'isDefaultQuickTag', 'parseStoredGrid'].sort()));
  }

  // =====================================================================
  section('G1 — DEFAULT_GRID law (the shipped 16, frozen)');
  // =====================================================================
  {
    eq('G1-1 DEFAULT_GRID is the exact 16 quick tags in order',
      TG ? TG.DEFAULT_GRID : null, QUICK_TAGS_ORACLE);
    ok('G1-2 DEFAULT_GRID is frozen (callers can never corrupt the module state)',
      !!TG && Object.isFrozen(TG.DEFAULT_GRID));
    ok('G1-3 DEFAULT_GRID has no duplicate entries',
      !!TG && TG.DEFAULT_GRID.length === Array.from(new Set(TG.DEFAULT_GRID)).length);
    ok('G1-4 every entry is a non-empty string',
      !!TG && TG.DEFAULT_GRID.every((l) => typeof l === 'string' && l.trim() === l && l.length > 0));
  }

  // =====================================================================
  section('G2 — the QUICK_TAGS byte-equivalence pin (the D2 precedent)');
  // =====================================================================
  {
    // The renderer's QUICK_TAGS literal is the K1 fallback (the grid when
    // the module is absent) — the module's DEFAULT_GRID must be byte-equal
    // or the two grids silently diverge. Drift alarms both directions.
    const m = rendererSrc.match(/const QUICK_TAGS = \[([^\]]*)\];/);
    ok('G2-1 the renderer still declares the QUICK_TAGS literal (the K1 fallback)',
      !!m, rendererSrc ? 'literal not found' : 'renderer.js not found');
    if (m) {
      const rendererList = m[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
      eq('G2-2 DEFAULT_GRID is byte-equal to the renderer QUICK_TAGS (drift alarm, both directions)',
        TG ? TG.DEFAULT_GRID : null, rendererList);
    }
    ok('G2-3 the renderer literal is the pinned 16 (the F2.1/TS-S7/CX-S10 set, unchanged)',
      /const QUICK_TAGS = \['Possession','Shot','Chance','Cross','Key Pass','Press','Press Win','Turnover','Recovery','Interception','Duel','Positive Transition','Negative Transition','Goal','Card','Sub'\];/.test(rendererSrc));
  }

  // =====================================================================
  section('G3 — isDefaultQuickTag (the auto-create privilege law)');
  // =====================================================================
  {
    QUICK_TAGS_ORACLE.forEach((label, i) => {
      ok('G3-' + (i + 1) + " isDefaultQuickTag('" + label + "') is true",
        !!TG && TG.isDefaultQuickTag(label) === true);
    });
    const negatives = ['Pass', 'Foul', 'Corner', 'Save', 'shot', 'Shot ', ' Shot', 'possession', '', 'Goal Card'];
    negatives.forEach((label, i) => {
      ok('G3-2' + (i + 1) + ' isDefaultQuickTag(' + JSON.stringify(label) + ') is false (strict exact-string)',
        !!TG && TG.isDefaultQuickTag(label) === false);
    });
    ok('G3-31 isDefaultQuickTag(null) is false', !!TG && TG.isDefaultQuickTag(null) === false);
    ok('G3-32 isDefaultQuickTag(undefined) is false', !!TG && TG.isDefaultQuickTag(undefined) === false);
    ok('G3-33 isDefaultQuickTag(42) is false (never coerced)', !!TG && TG.isDefaultQuickTag(42) === false);
    ok('G3-34 isDefaultQuickTag({}) is false', !!TG && TG.isDefaultQuickTag({}) === false);
    ok('G3-35 isDefaultQuickTag(true) is false', !!TG && TG.isDefaultQuickTag(true) === false);
    ok('G3-36 no-argument call is false', !!TG && TG.isDefaultQuickTag() === false);
  }

  // =====================================================================
  section('G4 — parseStoredGrid (the stored-preference law)');
  // =====================================================================
  {
    eq('G4-1 null (key absent) → null (the default grid stands)', TG ? TG.parseStoredGrid(null) : 'dead', null);
    eq('G4-2 undefined → null', TG ? TG.parseStoredGrid(undefined) : 'dead', null);
    eq('G4-3 empty string → null', TG ? TG.parseStoredGrid('') : 'dead', null);
    eq('G4-4 whitespace-only string → null', TG ? TG.parseStoredGrid('   ') : 'dead', null);
    eq('G4-5 invalid JSON → null (never a throw)', TG ? TG.parseStoredGrid('not json') : 'dead', null);
    eq('G4-6 broken JSON → null (never a throw)', TG ? TG.parseStoredGrid('["Shot"') : 'dead', null);
    eq('G4-7 valid JSON but a string → null (arrays only)', TG ? TG.parseStoredGrid('"text"') : 'dead', null);
    eq('G4-8 valid JSON but an object → null', TG ? TG.parseStoredGrid('{"a":1}') : 'dead', null);
    eq('G4-9 valid JSON but a number → null', TG ? TG.parseStoredGrid('42') : 'dead', null);
    eq('G4-10 valid JSON but true → null', TG ? TG.parseStoredGrid('true') : 'dead', null);
    eq('G4-11 the JSON literal null → null', TG ? TG.parseStoredGrid('null') : 'dead', null);
    eq('G4-12 empty array → null (an empty grid is unusable — default stands)', TG ? TG.parseStoredGrid('[]') : 'dead', null);
    eq('G4-13 only-empty-strings array → null', TG ? TG.parseStoredGrid('["","  "]') : 'dead', null);
    eq('G4-14 only-non-strings array → null', TG ? TG.parseStoredGrid('[null,42,{"a":1}]') : 'dead', null);
    eq('G4-15 single valid label → [label]', TG ? TG.parseStoredGrid('["Shot"]') : 'dead', ['Shot']);
    eq('G4-16 labels are trimmed', TG ? TG.parseStoredGrid('[" Shot ","Goal"]') : 'dead', ['Shot', 'Goal']);
    eq('G4-17 exact-string dedup, first occurrence wins', TG ? TG.parseStoredGrid('[" Shot ","Shot"]') : 'dead', ['Shot']);
    eq('G4-18 dedup is case-sensitive (shot ≠ Shot)', TG ? TG.parseStoredGrid('["Shot","shot","Shot"]') : 'dead', ['Shot', 'shot']);
    eq('G4-19 non-string entries dropped, valid ones kept', TG ? TG.parseStoredGrid('["Goal",null,"Card",42,"Sub"]') : 'dead', ['Goal', 'Card', 'Sub']);
    eq('G4-20 empty strings dropped mid-list', TG ? TG.parseStoredGrid('["  ","Goal",""]') : 'dead', ['Goal']);
    eq('G4-21 order is preserved (never re-sorted)', TG ? TG.parseStoredGrid('["Goal","Shot","Chance"]') : 'dead', ['Goal', 'Shot', 'Chance']);
    eq('G4-22 a hostile label passes through VERBATIM (escaping is the renderer\'s job — the module never sanitizes data away)',
      TG ? TG.parseStoredGrid('["<img src=x onerror=alert(1)>","Shot"]') : 'dead',
      ['<img src=x onerror=alert(1)>', 'Shot']);
    eq('G4-23 the default grid round-trips through its own storage form',
      TG ? TG.parseStoredGrid(JSON.stringify(TG.DEFAULT_GRID)) : 'dead', QUICK_TAGS_ORACLE);
    eq('G4-24 determinism — the same input twice is byte-identical',
      TG ? TG.parseStoredGrid('["Goal","Shot"]') : 'dead',
      TG ? TG.parseStoredGrid('["Goal","Shot"]') : 'dead-2');
    eq('G4-25 the output never shares a reference with DEFAULT_GRID (mutation safety)',
      !!TG && TG.parseStoredGrid(JSON.stringify(TG.DEFAULT_GRID)) !== TG.DEFAULT_GRID, true);
    ok('G4-26 a long configured list is preserved in full (no silent truncation — the grid scrolls)',
      !!TG && TG.parseStoredGrid(JSON.stringify(
        Array.from({ length: 40 }, (v, i) => 'Tag ' + (i + 1))
      )).length === 40);
  }

  // =====================================================================
  section('G5 — purity (the P1 class, source-level)');
  // =====================================================================
  {
    const modPath = path.join(srcDir, 'touchline-grid.js');
    const src = fs.existsSync(modPath) ? fs.readFileSync(modPath, 'utf-8') : '';
    // Comments are stripped before the purity scan: the header DOCUMENTS the
    // forbidden APIs by name (the law statement); only code can violate it.
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    ok('G5-1 the module source exists', src.length > 0);
    // G5-2..G5-7 are gated on module presence — the SA/DQ vacuous-pass law
    // (an empty file trivially contains no Date.now; the RED run must not
    // count that as a pass). G2-1/G2-3 are the standing-law class (the
    // renderer's QUICK_TAGS literal exists on unhooked main by design).
    ok('G5-2 no Date.now (no clock)', codeOnly.length > 0 && !/Date\.now/.test(codeOnly));
    ok('G5-3 no Math.random (no randomness)', codeOnly.length > 0 && !/Math\.random/.test(codeOnly));
    ok('G5-4 no localStorage (no I/O)', codeOnly.length > 0 && !/localStorage/.test(codeOnly));
    ok('G5-5 no document access (no DOM)', codeOnly.length > 0 && !/document\b/.test(codeOnly));
    ok('G5-6 no fetch/XHR (no network)', codeOnly.length > 0 && !/fetch|XMLHttpRequest/.test(codeOnly));
    ok('G5-7 no require() inside the module (the UMD factory is self-contained)',
      codeOnly.length > 0 && !/require\(/.test(codeOnly));
    ok('G5-8 UMD shape: module.exports in Node', codeOnly.length > 0 && /module\.exports = factory\(\)/.test(codeOnly));
    ok('G5-9 UMD shape: root.TouchlineGrid in the browser', codeOnly.length > 0 && /root\.TouchlineGrid = factory\(\)/.test(codeOnly));
    ok('G5-10 the module never mutates its inputs (parse takes an immutable string; DEFAULT_GRID is frozen)',
      !!TG && Object.isFrozen(TG.DEFAULT_GRID));
  }

  // =====================================================================
  section('G6 — the window side (jsdom, UMD dual-consumer law)');
  // =====================================================================
  {
    if (JSDOM) {
      const modPath = path.join(srcDir, 'touchline-grid.js');
      const modSrc = fs.existsSync(modPath) ? fs.readFileSync(modPath, 'utf-8') : '';
      const dom = new JSDOM('<!doctype html><html><body></body></html>',
        { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
      const win = dom.window;
      win.eval(modSrc);
      const w = win.TouchlineGrid;
      ok('G6-1 the module attaches window.TouchlineGrid', !!w);
      eq('G6-2 the window side carries the same SPEC', w ? w.SPEC : null, 'PitchLog-TOUCHLINE-GRID-v1.0');
      eq('G6-3 the window side carries the same STORAGE_KEY', w ? w.STORAGE_KEY : null, 'pitchlog-touchline-quick-tags');
      eq('G6-4 the window side DEFAULT_GRID is the same 16', w ? w.DEFAULT_GRID : null, QUICK_TAGS_ORACLE);
      ok('G6-5 the window side isDefaultQuickTag works', !!w && w.isDefaultQuickTag('Cross') === true && w.isDefaultQuickTag('Pass') === false);
      eq('G6-6 the window side parseStoredGrid works', w ? w.parseStoredGrid('["Shot"]') : null, ['Shot']);
      win.close();
    } else {
      ok('G6-1 the module attaches window.TouchlineGrid (jsdom available)', false, 'jsdom not found');
    }
  }

  // ---- summary -----------------------------------------------------------------
  console.log('\n== touchline-grid module check: ' + pass + ' passed, ' + fail + ' failed, ' + (pass + fail) + ' total ==');
  if (fail > 0) {
    failures.forEach((f) => console.log('  FAIL ' + f));
    process.exit(1);
  }
  process.exit(0);
})();
