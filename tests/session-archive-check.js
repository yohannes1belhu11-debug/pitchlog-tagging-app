#!/usr/bin/env node
// =============================================================================
// One-Click Session Archive — module check (fresh-menu item 4, "session
// archive"). RED-first then green. Spec:
// docs/session-archive-specification.md (PitchLog-SESSION-ARCHIVE-v1.0).
//
// Pins the module laws over BOTH consumers (renderer: collect + summarize;
// Electron main, required like session-schema.js: plan + folder name +
// manifest):
//   - collectSessionFiles: loaded order, raw (never trimmed) paths,
//     exact-string duplicate collapse, honest matchesWithoutFile, loud
//     TypeError on a non-array;
//   - archiveFolderName: LOCAL calendar date (never toISOString's UTC day —
//     the anti-UTC pin), zero padding, attempt suffix, loud TypeErrors;
//   - planArchive: the manifest-name reservation, case-insensitive name
//     collisions (a case-sensitive plan could produce an uncopyable archive
//     on Windows), suffix before the extension, no-extension and dotfile
//     names, exact-string duplicate skip, not-usable skip (non-string,
//     empty, trailing separator), OS-independent basenames (Windows paths
//     planned on Linux), determinism, read-only input;
//   - buildArchiveManifest: shape, verbatim pass-through, determinism,
//     TypeErrors;
//   - summarizeOutcome: the silent-cancel law, the all / partial / none
//     sentences with counts only, the dir + reason fallbacks, the
//     manifestError note;
//   - the UMD law: window.SessionArchive in jsdom, module.exports in Node.
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

const srcDir = path.join(__dirname, '..', 'src');
let SA = null;
try { SA = require(path.join(srcDir, 'session-archive.js')); } catch (e) { SA = null; }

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
function throwsTypeError(name, fn) {
  let err = null;
  try { if (SA) fn(); } catch (e) { err = e; }
  ok(name, !!err && err instanceof TypeError,
    err ? ('threw ' + err.constructor.name + ': ' + err.message) : 'no throw');
  return err;
}

// ---- 1. Load + exports ---------------------------------------------------------

section('load + exports');

ok('SA-1 module loads from src/session-archive.js', !!SA,
  SA ? '' : 'module missing — the honest dead-default RED (every check below runs)');
ok('SA-2 exports collectSessionFiles', !!SA && typeof SA.collectSessionFiles === 'function');
ok('SA-3 exports archiveFolderName', !!SA && typeof SA.archiveFolderName === 'function');
ok('SA-4 exports planArchive', !!SA && typeof SA.planArchive === 'function');
ok('SA-5 exports buildArchiveManifest', !!SA && typeof SA.buildArchiveManifest === 'function');
ok('SA-6 exports summarizeOutcome', !!SA && typeof SA.summarizeOutcome === 'function');

// ---- 2. collectSessionFiles ---------------------------------------------------

section('collectSessionFiles');

throwsTypeError('SA-10 throws TypeError on a non-array (programmer error, the loud law)',
  () => SA.collectSessionFiles('nope'));
throwsTypeError('SA-11 throws TypeError on null',
  () => SA.collectSessionFiles(null));

function m(file) { return { id: 1, sourceFile: file, events: [] }; }

(function () {
  const r = SA ? SA.collectSessionFiles([m('/a/m1.json'), m('/b/m2.json'), m('/c/m3.json')]) : null;
  eq('SA-12 gathers source files in LOADED order',
    r && r.files, ['/a/m1.json', '/b/m2.json', '/c/m3.json']);
  eq('SA-13 zero duplicates, zero without file',
    r && [r.duplicates, r.matchesWithoutFile], [0, 0]);
})();

(function () {
  const r = SA ? SA.collectSessionFiles([
    m('/a/m1.json'), m('/b/m2.json'), m('/a/m1.json'), m('/a/m1.json')
  ]) : null;
  eq('SA-14 exact-string duplicates collapse to the first occurrence',
    r && r.files, ['/a/m1.json', '/b/m2.json']);
  eq('SA-15 duplicates counted', r && r.duplicates, 2);
})();

(function () {
  const r = SA ? SA.collectSessionFiles([
    m('/a/m1.json'), m(null), m(undefined), { id: 2, events: [] },
    m(42), m(''), m('   '), m('/b/m2.json')
  ]) : null;
  eq('SA-16 usable files gathered, degenerate entries excluded',
    r && r.files, ['/a/m1.json', '/b/m2.json']);
  eq('SA-17 matchesWithoutFile counts null/missing/non-string/empty/whitespace',
    r && r.matchesWithoutFile, 6);
})();

(function () {
  const r = SA ? SA.collectSessionFiles([m('/my matches/round 1.json')]) : null;
  eq('SA-18 internal spaces kept raw (never a trimmed guess)',
    r && r.files, ['/my matches/round 1.json']);
})();

(function () {
  const input = [m('/a/M.json')];
  const before = JSON.stringify(input);
  const r = SA ? SA.collectSessionFiles(input) : null;
  // Gated on module presence (the DQ honest-RED law): a dead module must not
  // earn vacuous passes for NOT running.
  ok('SA-19 read-only: the input array is not mutated',
    !!SA && JSON.stringify(input) === before);
  ok('SA-20 the gather returns a result object', !!r && typeof r === 'object');
})();

// ---- 3. archiveFolderName -----------------------------------------------------

section('archiveFolderName');

// Local-constructor + local-getter pairs are timezone-INDEPENDENT oracles:
// on every machine new Date(2027, 0, 1, 23, 59) is Jan 1 local, so the
// expected label is Jan 1 — while a toISOString() implementation would
// shift the day on every UTC+ machine (the anti-UTC law, spec §2.4).
eq('SA-30 LOCAL calendar date (never the UTC day)',
  SA ? SA.archiveFolderName(new Date(2027, 0, 1, 23, 59), 1) : null,
  'pitchlog-archive-2027-01-01');
eq('SA-31 zero-padded month and day',
  SA ? SA.archiveFolderName(new Date(2027, 10, 3), 1) : null,
  'pitchlog-archive-2027-11-03');
eq('SA-32 attempt 1 carries no suffix',
  SA ? SA.archiveFolderName(new Date(2027, 0, 5), 1) : null,
  'pitchlog-archive-2027-01-05');
eq('SA-33 attempt 2 suffixes the folder name',
  SA ? SA.archiveFolderName(new Date(2027, 0, 5), 2) : null,
  'pitchlog-archive-2027-01-05-2');
eq('SA-34 double-digit attempt',
  SA ? SA.archiveFolderName(new Date(2027, 0, 5), 10) : null,
  'pitchlog-archive-2027-01-05-10');

throwsTypeError('SA-35 throws TypeError when now is not a Date (string)',
  () => SA.archiveFolderName('2027-01-05', 1));
throwsTypeError('SA-36 throws TypeError when now is not a Date (number)',
  () => SA.archiveFolderName(Date.now(), 1));
throwsTypeError('SA-37 throws TypeError when now is missing',
  () => SA.archiveFolderName(undefined, 1));
throwsTypeError('SA-38 throws TypeError when attempt is 0',
  () => SA.archiveFolderName(new Date(2027, 0, 5), 0));
throwsTypeError('SA-39 throws TypeError when attempt is fractional',
  () => SA.archiveFolderName(new Date(2027, 0, 5), 1.5));
throwsTypeError('SA-40 throws TypeError when attempt is a string',
  () => SA.archiveFolderName(new Date(2027, 0, 5), '2'));

// ---- 4. planArchive -----------------------------------------------------------

section('planArchive');

(function () {
  const r = SA ? SA.planArchive(['/a/match.json', '/b/other.json']) : null;
  eq('SA-50 distinct basenames pass through verbatim',
    r && r.entries,
    [{ sourcePath: '/a/match.json', name: 'match.json' }, { sourcePath: '/b/other.json', name: 'other.json' }]);
  eq('SA-51 default manifest name',
    r && r.manifestName, 'pitchlog-archive-manifest.json');
  eq('SA-52 nothing skipped', r && r.skipped, []);
})();

(function () {
  const r = SA ? SA.planArchive(['/a/match.json', '/b/match.json', '/c/match.json']) : null;
  eq('SA-53 name collisions suffix -2, -3 in first-come order',
    r && r.entries.map((e) => e.name), ['match.json', 'match-2.json', 'match-3.json']);
})();

(function () {
  const r = SA ? SA.planArchive(['/a/Match.json', '/b/match.json']) : null;
  eq('SA-54 case-insensitive collision (the Windows copy law): the second entry is suffixed',
    r && r.entries.map((e) => e.name), ['Match.json', 'match-2.json']);
})();

(function () {
  const r = SA ? SA.planArchive(['/a/match.session.json', '/b/match.session.json']) : null;
  eq('SA-55 the suffix goes before the LAST extension (multi-dot names)',
    r && r.entries.map((e) => e.name), ['match.session.json', 'match.session-2.json']);
})();

(function () {
  const r = SA ? SA.planArchive(['/a/README', '/b/README']) : null;
  eq('SA-56 no-extension names append the suffix at the end',
    r && r.entries.map((e) => e.name), ['README', 'README-2']);
})();

(function () {
  const r = SA ? SA.planArchive(['/a/.hidden', '/b/.hidden']) : null;
  eq('SA-57 leading-dot-only names have no extension (dotfile law)',
    r && r.entries.map((e) => e.name), ['.hidden', '.hidden-2']);
})();

(function () {
  const r = SA ? SA.planArchive(['/a/match.json', '/a/match.json']) : null;
  eq('SA-58 exact-string duplicate path archived once',
    r && r.entries, [{ sourcePath: '/a/match.json', name: 'match.json' }]);
  eq('SA-59 the duplicate is reported with its reason',
    r && r.skipped, [{ sourcePath: '/a/match.json', reason: 'duplicate path' }]);
})();

(function () {
  const r = SA ? SA.planArchive([null, 42, '', '   ', '/a/b/', '/a/ok.json']) : null;
  eq('SA-60 not-usable entries skipped (non-string / empty / whitespace / trailing separator)',
    r && r.entries, [{ sourcePath: '/a/ok.json', name: 'ok.json' }]);
  eq('SA-61 each skip carries its reason and raw value',
    r && r.skipped, [
      { value: null, reason: 'not a usable file path' },
      { value: 42, reason: 'not a usable file path' },
      { value: '', reason: 'not a usable file path' },
      { value: '   ', reason: 'not a usable file path' },
      { value: '/a/b/', reason: 'not a usable file path' }
    ]);
})();

(function () {
  const r = SA ? SA.planArchive([
    'C:\\Users\\yohannes\\match-session.json',
    'D:\\backups\\match-session.json'
  ]) : null;
  eq('SA-62 OS-independent basenames: Windows paths planned on any OS',
    r && r.entries.map((e) => e.name), ['match-session.json', 'match-session-2.json']);
  eq('SA-63 the source paths ride along untouched',
    r && r.entries[0].sourcePath, 'C:\\Users\\yohannes\\match-session.json');
})();

(function () {
  const r = SA ? SA.planArchive(['/a/pitchlog-archive-manifest.json']) : null;
  eq('SA-64 the manifest name is RESERVED: a file claiming it is suffixed',
    r && r.entries.map((e) => e.name), ['pitchlog-archive-manifest-2.json']);
  eq('SA-65 the manifest itself keeps its name',
    r && r.manifestName, 'pitchlog-archive-manifest.json');
})();

(function () {
  const r = SA ? SA.planArchive(['/a/x.json'], { manifestName: 'readme-first.txt' }) : null;
  eq('SA-66 a custom manifest name is honored and reserved',
    r && [r.manifestName, r.entries.map((e) => e.name)], ['readme-first.txt', ['x.json']]);
})();

throwsTypeError('SA-67 throws TypeError when manifestName contains a separator',
  () => SA.planArchive(['/a/x.json'], { manifestName: 'a/b.txt' }));
throwsTypeError('SA-68 throws TypeError when manifestName is not a string',
  () => SA.planArchive(['/a/x.json'], { manifestName: 42 }));

(function () {
  const files = ['/a/match.json', '/b/match.json', null, '/a/match.json'];
  const snapshot = JSON.stringify(files);
  const r1 = SA ? SA.planArchive(files) : null;
  const r2 = SA ? SA.planArchive(files) : null;
  // Gated on module presence (the DQ honest-RED law — no vacuous RED passes).
  ok('SA-69 deterministic: two plans are deep-equal',
    !!SA && JSON.stringify(r1) === JSON.stringify(r2));
  ok('SA-70 read-only: the input array is not mutated',
    !!SA && JSON.stringify(files) === snapshot);
})();

// ---- 5. buildArchiveManifest ---------------------------------------------------

section('buildArchiveManifest');

(function () {
  const now = new Date(2027, 0, 1, 10, 30, 0);
  const archived = [
    { sourcePath: '/a/m1.json', name: 'm1.json' },
    { sourcePath: '/b/m2.json', name: 'm2-2.json' }
  ];
  const failed = [{ sourcePath: '/c/gone.json', reason: 'source file not found' }];
  const r = SA ? SA.buildArchiveManifest({ now, archived, failed }) : null;
  eq('SA-80 manifest shape: version, ISO archiveDate, fileCount, files, failed',
    r, {
      __manifestVersion: 1,
      archiveDate: now.toISOString(),
      fileCount: 2,
      files: archived,
      failed: failed
    });
})();

(function () {
  const now = new Date(2027, 0, 1, 10, 30, 0);
  const archived = [{ sourcePath: '/a/m1.json', name: 'm1.json' }];
  const r1 = SA ? SA.buildArchiveManifest({ now, archived, failed: [] }) : null;
  const r2 = SA ? SA.buildArchiveManifest({ now, archived, failed: [] }) : null;
  // Gated on module presence (the DQ honest-RED law — no vacuous RED passes).
  ok('SA-81 deterministic for the same now',
    !!SA && JSON.stringify(r1) === JSON.stringify(r2));
  eq('SA-82 failed is always part of the shape (honest, even when empty)',
    r1 && r1.failed, []);
})();

throwsTypeError('SA-83 throws TypeError when now is missing',
  () => SA.buildArchiveManifest({ archived: [], failed: [] }));
throwsTypeError('SA-84 throws TypeError when archived is not an array',
  () => SA.buildArchiveManifest({ now: new Date(), archived: 'x', failed: [] }));
throwsTypeError('SA-85 throws TypeError when failed is not an array',
  () => SA.buildArchiveManifest({ now: new Date(), archived: [], failed: null }));

// ---- 6. summarizeOutcome --------------------------------------------------------

section('summarizeOutcome');

// The silent laws are gated on module presence (the DQ honest-RED law): a
// dead module must not earn vacuous passes for staying quiet.
ok('SA-90 null result stays silent (the defensive law)',
  !!SA && SA.summarizeOutcome(null) === null);
ok('SA-91 undefined result stays silent',
  !!SA && SA.summarizeOutcome(undefined) === null);
ok('SA-92 a non-object result stays silent',
  !!SA && SA.summarizeOutcome('done') === null);
ok('SA-93 a canceled dialog is SILENT (the save-flow convention)',
  !!SA && SA.summarizeOutcome({ canceled: true }) === null);

(function () {
  const result = {
    canceled: false,
    dir: '/backups/pitchlog-archive-2027-01-01',
    archived: [
      { sourcePath: '/a/m1.json', name: 'm1.json' },
      { sourcePath: '/b/m2.json', name: 'm2.json' }
    ],
    failed: []
  };
  eq('SA-94 all-copied sentence (counts only)',
    SA ? SA.summarizeOutcome(result) : null,
    'Session archive: 2 session files copied to /backups/pitchlog-archive-2027-01-01.');
})();

(function () {
  const result = {
    canceled: false,
    dir: '/backups/pitchlog-archive-2027-01-01',
    archived: [{ sourcePath: '/a/m1.json', name: 'm1.json' }],
    failed: []
  };
  eq('SA-95 singular wording for one file',
    SA ? SA.summarizeOutcome(result) : null,
    'Session archive: 1 session file copied to /backups/pitchlog-archive-2027-01-01.');
})();

(function () {
  const result = {
    canceled: false,
    dir: '/backups/x',
    archived: [{ sourcePath: '/a/m1.json', name: 'm1.json' }],
    failed: [
      { sourcePath: '/c/gone.json', reason: 'source file not found' },
      { sourcePath: '/d/locked.json', reason: 'permission denied' }
    ]
  };
  eq('SA-96 partial sentence with the first failure reason',
    SA ? SA.summarizeOutcome(result) : null,
    'Session archive: 1 of 3 session files copied to /backups/x — 2 could not be copied (first: source file not found).');
})();

(function () {
  const result = {
    canceled: false,
    dir: '/backups/x',
    archived: [],
    failed: [{ sourcePath: '/c/gone.json', reason: 'source file not found' }]
  };
  eq('SA-97 none-copied sentence',
    SA ? SA.summarizeOutcome(result) : null,
    'Session archive: no session files were copied — 1 could not be copied (first: source file not found).');
})();

(function () {
  const result = {
    canceled: false,
    dir: '/backups/x',
    archived: [],
    failed: [{ sourcePath: '/c/gone.json' }]
  };
  eq('SA-98 a missing reason degrades to "unknown failure"',
    SA ? SA.summarizeOutcome(result) : null,
    'Session archive: no session files were copied — 1 could not be copied (first: unknown failure).');
})();

(function () {
  const result = {
    canceled: false,
    archived: [{ sourcePath: '/a/m1.json', name: 'm1.json' }],
    failed: []
  };
  eq('SA-99 a missing dir renders "the archive folder" (honest, never blank)',
    SA ? SA.summarizeOutcome(result) : null,
    'Session archive: 1 session file copied to the archive folder.');
})();

(function () {
  const result = {
    canceled: false,
    dir: '/backups/x',
    archived: [{ sourcePath: '/a/m1.json', name: 'm1.json' }],
    failed: [],
    manifestError: 'disk full'
  };
  eq('SA-100 the manifest-failure note is appended (files copied, record not)',
    SA ? SA.summarizeOutcome(result) : null,
    'Session archive: 1 session file copied to /backups/x. The archive manifest could not be written (disk full).');
})();

(function () {
  const result = {
    canceled: false,
    dir: '/backups/x',
    archived: [],
    failed: [{ sourcePath: '/c/gone.json', reason: 'source file not found' }],
    manifestError: 'disk full'
  };
  eq('SA-101 the manifest note rides the none-copied sentence too',
    SA ? SA.summarizeOutcome(result) : null,
    'Session archive: no session files were copied — 1 could not be copied (first: source file not found). The archive manifest could not be written (disk full).');
})();

ok('SA-102 empty arrays both (nothing happened) stay silent',
  !!SA && SA.summarizeOutcome({ canceled: false, archived: [], failed: [] }) === null);

(function () {
  const result = { canceled: false, dir: '/x', archived: [{ sourcePath: '/a', name: 'a' }] };
  eq('SA-103 missing failed array treated as empty (all-copied)',
    SA ? SA.summarizeOutcome(result) : null,
    'Session archive: 1 session file copied to /x.');
})();

// ---- 7. The UMD law ------------------------------------------------------------

section('UMD (window side)');

(async () => {
  if (JSDOM) {
    const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'dangerously', url: 'https://pitchlog.test/' });
    const win = dom.window;
    try {
      win.eval(fs.readFileSync(path.join(srcDir, 'session-archive.js'), 'utf-8'));
    } catch (e) { /* the honest RED: the file is absent on RED runs */ }
    const wsa = (win.SessionArchive && typeof win.SessionArchive === 'object')
      ? win.SessionArchive : null;
    ok('SA-110 the module attaches window.SessionArchive in the browser',
      !!wsa);
    ok('SA-111 the window side exposes the same five functions',
      !!wsa &&
      typeof wsa.collectSessionFiles === 'function' &&
      typeof wsa.archiveFolderName === 'function' &&
      typeof wsa.planArchive === 'function' &&
      typeof wsa.buildArchiveManifest === 'function' &&
      typeof wsa.summarizeOutcome === 'function');
    eq('SA-112 the window side plans with the same laws',
      (wsa && typeof wsa.planArchive === 'function')
        ? wsa.planArchive(['/a/m.json', '/b/m.json']).entries.map((e) => e.name)
        : null,
      ['m.json', 'm-2.json']);
    win.close();
  } else {
    ok('SA-110 the module attaches window.SessionArchive in the browser (jsdom available)', false, 'jsdom not found');
    ok('SA-111 the window side exposes the same five functions (jsdom available)', false, 'jsdom not found');
    eq('SA-112 the window side plans with the same laws (jsdom available)', null, ['m.json', 'm-2.json']);
  }

  // ---- summary ------------------------------------------------------------------
  console.log('\n== session-archive module check: ' + pass + ' passed, ' + fail + ' failed, ' + (pass + fail) + ' total ==');
  if (fail > 0) {
    failures.forEach((f) => console.log('  FAIL ' + f));
    process.exit(1);
  }
  process.exit(0);
})();
