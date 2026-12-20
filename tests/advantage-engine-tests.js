// PitchLog — Advantage Engine tests (W2-e, NC-15). Node, pure-function
// style: ok()/eq() counters, explicit process.exit, hand-computed oracles
// ONLY.
//
// Module under test: src/advantage-engine.js — pure UMD (analytics.js
// pattern): computeAdvantageState(session) → { matchEnd, segments, final,
// secondsByState, audit }.
//
// Conventions (spec PitchLog-ADVANTAGE-ENGINE-v1.0 §2): dismissals = Red
// cards only; team size 11; advantage = our − opp (positive = we have
// more); our side deduped by playerId, opponent side per-event; cards
// without usable time/side audited, never guessed; zero-length window →
// final nulls + match-end-unresolved; Sub events not consumed (subs are 1:1).
//
// Pinned here (W2E series): engine laws on hand-computed fixtures, the
// audit flags, purity + determinism, and the §4 wiring pins (analytics
// envelope via call-time engine resolution, two Level-2 view rows with
// null guards, index.html script tag, NC-15 dated note, spec id, and the
// no-CSV-change pin).

'use strict';

const path = require('path');
const fs = require('fs');
const AE2 = require(path.join(__dirname, '..', 'src', 'advantage-engine.js'));

let pass = 0;
let fail = 0;
const failures = [];

function ok(name, cond, note) {
  if (cond) { pass++; }
  else { fail++; failures.push(name + (note !== undefined && note !== '' ? ' — ' + note : '')); }
}

function eq(name, actual, expected) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) { pass++; }
  else { fail++; failures.push(name + ' — got ' + a + ', want ' + e); }
}

function section(name) { console.log('\n---- ' + name + ' ----'); }

function finish() {
  console.log('\n---- advantage-engine tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) { failures.forEach((f) => console.log('  FAIL: ' + f)); }
  process.exit(fail ? 1 : 0);
}

const NEAR = (a, b) => Math.abs(a - b) < 1e-9;

function mkSession(opts) {
  opts = opts || {};
  return {
    __schemaVersion: 8, tags: [], squad: [],
    matchInfo: {}, matchClock: { clockBaseSeconds: opts.clock != null ? opts.clock : 0 },
    events: opts.events || []
  };
}
const ev = (id, time, label, extra) => Object.assign(
  { id, time, matchSeconds: time, label, subtype: null, playerId: null,
    side: null, qualifiers: {} }, extra || {});
const red = (id, t, side, pid) => ev(id, t, 'Card', { subtype: 'Red', side, playerId: pid || null });

// ---------------------------------------------------------------------------
section('S0 — module surface contract');
eq('W2E-S0.1 SPEC id', AE2.SPEC, 'PitchLog-ADVANTAGE-ENGINE-v1.0');
ok('W2E-S0.2 computeAdvantageState is a function', typeof AE2.computeAdvantageState === 'function');

// ---------------------------------------------------------------------------
section('S1 — timeline laws (hand-computed fixtures)');
ok('W2E-S1.1 no cards → 11 v 11 across the window (one level segment)',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 5400, events: [ev(1, 600, 'Pass')] }));
    return out.final.our === 11 && out.final.opp === 11 && out.final.advantage === 0 &&
      JSON.stringify(out.segments) === JSON.stringify([{ start: 0, end: 5400, our: 11, opp: 11, advantage: 0 }]) &&
      NEAR(out.secondsByState.level, 5400) && out.secondsByState.ourUp === 0 && out.audit.length === 0;
  })());
ok('W2E-S1.2 our red at 30:00 → 10 v 11 from then (hand oracle: level 1800s, oppUp 3600s — our red means the OPPONENT has the extra player)',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 5400, events: [red(1, 1800, 'for', 'p1')] }));
    return JSON.stringify(out.segments) === JSON.stringify([
      { start: 0, end: 1800, our: 11, opp: 11, advantage: 0 },
      { start: 1800, end: 5400, our: 10, opp: 11, advantage: -1 }]) &&
      out.final.our === 10 && out.final.opp === 11 && out.final.advantage === -1 &&
      NEAR(out.secondsByState.level, 1800) && NEAR(out.secondsByState.oppUp, 3600) &&
      out.secondsByState.ourUp === 0 && out.audit.length === 0;
  })());
ok('W2E-S1.3 one red each side → level state resumes (final 10 v 10)',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 5400, events: [
      red(1, 1800, 'for', 'p1'), red(2, 2700, 'against')] }));
    return JSON.stringify(out.segments) === JSON.stringify([
      { start: 0, end: 1800, our: 11, opp: 11, advantage: 0 },
      { start: 1800, end: 2700, our: 10, opp: 11, advantage: -1 },
      { start: 2700, end: 5400, our: 10, opp: 10, advantage: 0 }]) &&
      out.final.our === 10 && out.final.opp === 10 && out.final.advantage === 0 &&
      NEAR(out.secondsByState.level, 4500) && NEAR(out.secondsByState.oppUp, 900) &&
      out.secondsByState.ourUp === 0;
  })());
ok('W2E-S1.4 two opponent reds → 11 v 9 (level 2700, ourUp 2700)',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 5400, events: [
      red(1, 2700, 'against'), red(2, 4500, 'against')] }));
    return out.final.our === 11 && out.final.opp === 9 && out.final.advantage === 2 &&
      JSON.stringify(out.segments[2]) === JSON.stringify({ start: 4500, end: 5400, our: 11, opp: 9, advantage: 2 }) &&
      NEAR(out.secondsByState.level, 2700) && NEAR(out.secondsByState.ourUp, 2700);
  })());
ok('W2E-S1.5 our duplicate red (same playerId) → counted once + flagged',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 5400, events: [
      red(1, 1800, 'for', 'p1'), red(2, 3600, 'for', 'p1')] }));
    return out.final.our === 10 && out.final.opp === 11 &&
      NEAR(out.secondsByState.oppUp, 3600) && out.secondsByState.ourUp === 0 &&
      out.audit.some((a) => /duplicate-dismissal \(event 2\)/.test(a));
  })());
ok('W2E-S1.6 card without usable time → audited, never counted',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 5400, events: [
      ev(1, null, 'Card', { subtype: 'Red', side: 'for', playerId: 'p1' })] }));
    return out.final.our === 11 && out.audit.some((a) => /card-without-time \(event 1\)/.test(a));
  })());
ok('W2E-S1.7 card without side → audited, never counted (never guessed)',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 5400, events: [
      red(1, 1800, null, 'p1')] }));
    return out.final.our === 11 && out.final.opp === 11 &&
      out.audit.some((a) => /card-without-side \(event 1\)/.test(a));
  })());
ok('W2E-S1.8 card at/after the window end → flagged, no segment effect',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 5400, events: [red(1, 5400, 'for', 'p1')] }));
    return out.final.our === 11 && out.segments.length === 1 &&
      out.audit.some((a) => /card-at-or-after-match-end \(event 1\)/.test(a));
  })());
ok('W2E-S1.9 zero-length match (no clock, no events) → final nulls + match-end-unresolved',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 0 }));
    return out.matchEnd === 0 && out.final.our === null && out.final.advantage === null &&
      out.segments.length === 0 && out.audit.some((a) => /match-end-unresolved/.test(a));
  })());
ok('W2E-S1.10 simultaneous dismissals collapse into one boundary (segments stay tiled)',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 5400, events: [
      red(1, 2700, 'for', 'p1'), red(2, 2700, 'against')] }));
    return JSON.stringify(out.segments) === JSON.stringify([
      { start: 0, end: 2700, our: 11, opp: 11, advantage: 0 },
      { start: 2700, end: 5400, our: 10, opp: 10, advantage: 0 }]) &&
      out.audit.length === 0;
  })());
ok('W2E-S1.11 yellow cards never dismiss (spec §2.1)',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 5400, events: [
      ev(1, 1800, 'Card', { subtype: 'Yellow', side: 'for', playerId: 'p1' })] }));
    return out.final.our === 11 && out.audit.length === 0;
  })());
ok('W2E-S1.12 purity: input session deep-equals itself after the call',
  (() => {
    const s = mkSession({ clock: 5400, events: [red(1, 1800, 'for', 'p1'), red(2, 2700, 'against')] });
    const before = JSON.stringify(s);
    AE2.computeAdvantageState(s);
    return JSON.stringify(s) === before;
  })());
ok('W2E-S1.13 determinism: same input twice → deep-equal outputs',
  (() => {
    const mk = () => mkSession({ clock: 5400, events: [red(1, 1800, 'for', 'p1'), red(2, 2700, 'against')] });
    return JSON.stringify(AE2.computeAdvantageState(mk())) === JSON.stringify(AE2.computeAdvantageState(mk()));
  })());
ok('W2E-S1.14 clock fallback: window end = max event time when the clock is 0',
  (() => {
    const out = AE2.computeAdvantageState(mkSession({ clock: 0, events: [
      ev(1, 3000, 'Pass'), red(2, 1800, 'for', 'p1')] }));
    return out.matchEnd === 3000 && out.final.our === 10 &&
      NEAR(out.secondsByState.oppUp, 1200) && out.secondsByState.ourUp === 0;
  })());

// ---------------------------------------------------------------------------
section('S2 — §4 wiring pins (source checks)');

const srcDir = path.join(__dirname, '..', 'src');
const read = (f) => fs.readFileSync(path.join(srcDir, f), 'utf-8');
const anSrc = read('analytics.js');
const avSrc = read('analytics-view.js');
const htmlSrc = read('index.html');
const csvSrc = read('season-csv.js');
const docsDir = path.join(__dirname, '..', 'docs');

ok('W2E-S2.1 analytics resolves the engine at call time (window + require fallback, duelMetricsFor pattern)',
  /function resolveAdvantageEngine\(/.test(anSrc) &&
  /window\.AdvantageEngine/.test(anSrc) && /require\('\.\/advantage-engine\.js'\)/.test(anSrc));
ok('W2E-S2.2 the envelope carries advantage (spec + final + 1-dp minutesByState + audit), null when engine absent',
  /advantage: advantageBlock,/.test(anSrc) && /advantageBlock = null/.test(anSrc) &&
  /minutesByState:/.test(anSrc) && /spec: advEngine\.SPEC/.test(anSrc));
ok('W2E-S2.3 the view renders the two Level-2 rows with null guards (String() renderer makes pre-guarding mandatory)',
  avSrc.includes("'On pitch (final)'") && avSrc.includes("'Minutes with extra player'") &&
  /=== null \|\| .*=== undefined \? '' : String/.test(avSrc));
ok('W2E-S2.4 index.html loads advantage-engine.js (after analytics.js, before analytics-view.js)',
  htmlSrc.indexOf('analytics.js') !== -1 &&
  htmlSrc.indexOf('advantage-engine.js') > htmlSrc.indexOf('analytics.js') &&
  htmlSrc.indexOf('advantage-engine.js') < htmlSrc.indexOf('analytics-view.js'));
ok('W2E-S2.5 NO CSV change (state is view-level; width stays 74 ending minutes)',
  !csvSrc.includes("'advantage'") && csvSrc.includes("'counter_presses', 'minutes'"));
const metricSrc = fs.readFileSync(path.join(docsDir, 'metric-specification.md'), 'utf-8');
ok('W2E-S2.6 metric-specification carries the dated NC-15 amendment',
  /AMENDMENT \(W2-e, 2026-12-20 — PitchLog-ADVANTAGE-ENGINE-v1.0\)/.test(metricSrc));
const specSrc = fs.readFileSync(path.join(docsDir, 'advantage-engine-specification.md'), 'utf-8');
ok('W2E-S2.7 the W2-e spec file exists with its spec id',
  specSrc.includes('PitchLog-ADVANTAGE-ENGINE-v1.0'));

finish();
