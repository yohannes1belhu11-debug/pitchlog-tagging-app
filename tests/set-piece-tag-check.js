#!/usr/bin/env node
// =============================================================================
// PitchLog — Set-piece tagging catalog check (register P3, "corner/set-piece
// tagging" item). Pins the CAPTURE side of the P3 set-piece era:
//
//   - the Goal tag now carries the SAME Situation qualifier group the Shot
//     tag has had from the start (Open play / Set piece / Penalty) — so a
//     converted chance's situation is finally taggable;
//   - the addition is METADATA-ONLY under the W2-c NC-14 own-goal law:
//     protocol T3 scoring semantics unchanged, qualifiers are dynamic
//     session data (SESSION_SCHEMA_VERSION stays v8 — no bump), saved tag
//     libraries / session files on disk are never touched;
//   - the touchline QUICK_TAGS bar is deliberately UNCHANGED (16 entries —
//     no capture-workflow change in this era; Corner is already a default
//     catalog tag, key '6').
// The READ side (situation-aware shot map, rings/P badges, set-piece
// tallies) is pinned by shot-map-tests.js + shot-map-ui-check.js.
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

const rendererSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer.js'), 'utf-8');
const schemaSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'session-schema.js'), 'utf-8');
const SSCH = require(path.join(__dirname, '..', 'src', 'session-schema.js'));
const SM = require(path.join(__dirname, '..', 'src', 'shot-map.js'));

let pass = 0, fail = 0, failures = [];
function ok(label, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(label + (detail ? ' — ' + detail : '')); }
}

console.log('== Set-piece tagging catalog check ==\n');

// --- SP-1: the Goal tag gains the Situation group --------------------------------
const SITUATION_GROUP = /\{ name: 'Situation', options: \['Open play', 'Set piece', 'Penalty'\] \}/g;
const groups = rendererSrc.match(SITUATION_GROUP) || [];
ok('SP-1a Situation group present on BOTH Shot and Goal tags (found ' + groups.length + ')', groups.length >= 2);

const shotBlock = rendererSrc.match(/label: 'Shot', key: '2'[\s\S]{0,1400}?label: 'Possession'/);
ok('SP-1b Shot tag still carries its Situation group', !!shotBlock && /\{ name: 'Situation', options: \['Open play', 'Set piece', 'Penalty'\] \}/.test(shotBlock[0]));

const goalBlock = rendererSrc.match(/label: 'Goal', key: '1'[\s\S]{0,1700}?label: 'Shot', key: '2'/);
ok('SP-1c Goal tag carries the Situation group', !!goalBlock && /\{ name: 'Situation', options: \['Open play', 'Set piece', 'Penalty'\] \}/.test(goalBlock[0]));
ok('SP-1d Goal Situation is metadata-only under the W2-c own-goal law (comment pinned)',
  /exactly the W2-c NC-14 own-goal law/.test(goalBlock ? goalBlock[0] : ''));
ok('SP-1e Goal keeps Body part + Own goal groups (W2-c untouched)',
  !!goalBlock && /\{ name: 'Body part', options: \['Left foot', 'Right foot', 'Head', 'Other'\] \}/.test(goalBlock[0]) &&
  /\{ name: 'Own goal', options: \['Yes'\] \}/.test(goalBlock[0]));
ok('SP-1f protocol T3 scoring semantics UNCHANGED (law comment)',
  /records only whether the/.test(goalBlock ? goalBlock[0] : ''));

// --- SP-2: no capture-workflow side effects ---------------------------------------
ok('SP-2a QUICK_TAGS bar unchanged (16 entries — deliberate; no touchline change in this era)',
  /const QUICK_TAGS = \['Possession','Shot','Chance','Cross','Key Pass','Press','Press Win','Turnover','Recovery','Interception','Duel','Positive Transition','Negative Transition','Goal','Card','Sub'\];/.test(rendererSrc));
ok('SP-2b Corner stays a default flat tag (key 6, no subtypes)',
  /label: 'Corner', key: '6' \}/.test(rendererSrc));
// DM-1a pin amendment (2026-12-29, PitchLog-EVENT-LINKAGE-v1.0 §2.1): the
// ladder moved v8 → v9 (the set-piece stage itself still adds NO bump — the
// version pin rides the constant; the current-value pin lives in
// tests/event-link-check.js ELM-3.1). NAMED and dated in-suite per the
// house law.
ok('SP-2c schema version rides the ladder constant (set-piece qualifiers stay dynamic session data — no set-piece bump; DM-1a moved the ladder to v9)',
  new RegExp('SESSION_SCHEMA_VERSION\\s*=\\s*' + SSCH.SESSION_SCHEMA_VERSION).test(schemaSrc));

// --- SP-3: the engine law the catalog feeds ----------------------------------------
ok('SP-3a engine exposes situationOf (canonical values only, never guessed)',
  typeof SM._internal.situationOf === 'function' &&
  SM._internal.situationOf({ qualifiers: { Situation: 'Set piece' } }) === 'Set piece' &&
  SM._internal.situationOf({ qualifiers: { Situation: 'whatever' } }) === null);

// --- summary -----------------------------------------------------------------------
console.log('\nSET-PIECE TAG CHECK: ' + pass + '/' + (pass + fail) + ' checks passed');
if (fail > 0) {
  console.log('FAILED:');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
