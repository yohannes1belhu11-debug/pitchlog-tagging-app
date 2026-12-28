// PitchLog — Minutes export & NC-13 reconciliation tests (W2-d).
// Node, pure-function style: ok()/eq() counters, explicit process.exit.
//
// Spec PitchLog-MINUTES-EXPORT-v1.0 (docs/minutes-engine-specification.md):
// the register row W2-d predated the PSD — the minutes/per-90 model ALREADY
// EXISTS in src/player-season.js (computeMinutes: RELIABLE / ESTIMATED /
// UNAVAILABLE quality tiers, reason codes, onPitchIntervals,
// MINUTES_STANDARDS.basis; PER90_KEYS; season minutes + per90 blocks).
// The W2-d increment therefore:
//   1. EXPORTS the existing machinery — season CSV gains `minutes`
//      (73 → 74 columns; per-match rec.minutes.value via fmt1; season
//      pooled (reliableSeconds + estimatedSeconds) / 60 via fmt1);
//   2. RECONCILES the stale metric-specification rulings with dated NC-13
//      amendment notes (§1.7 ruling, M-G1 limitation, §7 list);
//   3. ships NO duplicate engine — src/minutes-engine.js must NOT exist;
//      computeMinutes stays the single derivation in player-season.js.

'use strict';

const path = require('path');
const fs = require('fs');

let pass = 0;
let fail = 0;
const failures = [];

function ok(name, cond, note) {
  if (cond) { pass++; }
  else { fail++; failures.push(name + (note !== undefined && note !== '' ? ' — ' + note : '')); }
}

function section(name) { console.log('\n---- ' + name + ' ----'); }

function finish() {
  console.log('\n---- minutes-engine tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) { failures.forEach((f) => console.log('  FAIL: ' + f)); }
  process.exit(fail ? 1 : 0);
}

const srcDir = path.join(__dirname, '..', 'src');
const docsDir = path.join(__dirname, '..', 'docs');
const read = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');
const psSrc = read('player-season.js');
const csvSrc = read('season-csv.js');
const avSrc = read('analytics-view.js');
const aeSrc = read('analytics.js');

// ---------------------------------------------------------------------------
section('S0 — discovery pins: the machinery exists and is UNIQUE');
ok('W2D-S0.1 player-season ships computeMinutes with the three quality tiers',
  /function computeMinutes\(/.test(psSrc) &&
  /\? 'ESTIMATED' : 'RELIABLE'/.test(psSrc) &&
  /quality: 'UNAVAILABLE'/.test(psSrc));
ok('W2D-S0.2 the derivation carries reason codes + intervals + MINUTES_STANDARDS basis',
  /reasonCodes:/.test(psSrc) && /onPitchIntervals:/.test(psSrc) &&
  /MINUTES_STANDARDS\.basis/.test(psSrc));
ok('W2D-S0.3 per-90 machinery exists (PER90_KEYS + season per90 block keyed on reliable seconds)',
  /var PER90_KEYS/.test(psSrc) && /per90: \{/.test(psSrc) &&
  /reliableSeconds > 0/.test(psSrc));
ok('W2D-S0.4 the season block carries the tiered minutes summary (reliable+estimated+unavailable)',
  psSrc.includes('reliableMinutes:') && psSrc.includes('estimatedMinutes:') &&
  psSrc.includes('unavailableMatches:'));
ok('W2D-S0.5 NO duplicate engine: src/minutes-engine.js does not exist',
  !fs.existsSync(path.join(srcDir, 'minutes-engine.js')));
ok('W2D-S0.6 computeMinutes is CALLED only in player-season.js (one derivation; comment mentions excluded)',
  !/computeMinutes\(/.test(csvSrc) && !/computeMinutes\(/.test(avSrc) && !/computeMinutes\(/.test(aeSrc));

// ---------------------------------------------------------------------------
section('S1 — §3 CSV export pins (both row paths, 1-dp, null discipline)');
ok('W2D-S1.1 header gains minutes as the 74th column (after counter_presses)',
  csvSrc.includes("'counter_presses', 'minutes'"));
ok('W2D-S1.2 per-match row pushes rec.minutes.value through fmt1 (null when UNAVAILABLE)',
  /rec\.minutes && rec\.minutes\.value !== null [\s\S]{0,20}\? fmt1\(rec\.minutes\.value\) : ''|fmt1\(rec\.minutes/.test(csvSrc));
ok('W2D-S1.3 season row pushes the pooled reliable+estimated minutes through fmt1',
  /fmt1\(p\.minutes \? \(p\.minutes\.reliableSeconds \+ p\.minutes\.estimatedSeconds\) \/ 60 : null\)/.test(csvSrc));
ok('W2D-S1.4 UNAVAILABLE contributes nothing (no fabrication): the per-match cell reads only .value',
  !/rec\.minutes\.secondsExact/.test(csvSrc));

// ---------------------------------------------------------------------------
section('S2 — docs reconciliation pins');
const dictSrc = fs.readFileSync(path.join(docsDir, 'export-data-dictionary.md'), 'utf-8');
ok('W2D-S2.1 dictionary documents minutes (after counter_presses, provenance = PSD computeMinutes)',
  dictSrc.indexOf('"name": "counter_presses"') !== -1 &&
  dictSrc.indexOf('"name": "counter_presses"') < dictSrc.indexOf('"name": "minutes"') &&
  /computeMinutes/.test(dictSrc));
const psdSrc = fs.readFileSync(path.join(docsDir, 'player-season-data-specification.md'), 'utf-8');
// P3-situation-tail amendment: later era tails may follow minutes (era-proof regex).
ok('W2D-S2.2 PSD §8.2 column list carries counter_presses, minutes (later era tails may follow)',
  /Columns \(exact, ordered\): `[^`]*counter_presses, minutes(?:, [a-z_0-9]+)*`/.test(psdSrc));
const metricSrc = fs.readFileSync(path.join(docsDir, 'metric-specification.md'), 'utf-8');
ok('W2D-S2.3 metric-specification carries the dated NC-13 amendments (all three sites)',
  (metricSrc.match(/AMENDMENT \(W2-d, 2026-12-20/g) || []).length === 3);
ok('W2D-S2.4 the amendments reconcile the stale ruling without rewriting it (the original lines stand)',
  metricSrc.includes('There is no minutes-played tracking, no on-pitch intervals, and no automatic substitution-derived playing time.') &&
  /no minutes \(NC-13\) → \*\*not\*\* a denominator for per-90/.test(metricSrc));

// ---------------------------------------------------------------------------
section('S3 — spec pin');
const specSrc = fs.readFileSync(path.join(docsDir, 'minutes-engine-specification.md'), 'utf-8');
ok('W2D-S3.1 the W2-d spec file exists with its spec id',
  specSrc.includes('PitchLog-MINUTES-EXPORT-v1.0'));

finish();
