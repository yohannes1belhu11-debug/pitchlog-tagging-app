// PitchLog — Touchline End-Location check (task D2, spec §11).
//
// RED-FIRST: this suite is authored BEFORE src/touchline-endlocation.js
// exists; the module sections (M*) then fail with 'module missing' — the
// RED demonstration is recorded in the committing message (the Stage 8
// Phase A/B precedent). It enters the regression battery immediately as a
// battery member (unlike the Stage 8 UI suite, which sat outside as
// .pending-phase-c): D2's packet rules require ALL module checks GREEN and
// the INTEGRATION-POINT checks reported as EXPECTED-RED until the architect
// applies PATCH-PROPOSAL.md. To keep the PUSH-GATE green while the patch is
// pending, the integration checks are DUAL-STATE: each accepts exactly one
// of (pre-patch state | post-patch state) and REPORTS which one it sees
// ("EXPECTED-RED — integration pending" vs "GREEN — integration present").
// The suite FAILS only on module defects or DRIFT (neither state matches —
// i.e. an implementation landed that is not the proposed patch; that is the
// architect's rerun protection).
//
// Mechanics mirror the established suites (pass-endlocation-tests.js /
// pass-endlocation-ui-check.js): ok()/eq() counters, sections, explicit
// process.exit; module oracles are HAND-COMPUTED; static preservation pins
// are byte-precise regexes against today's committed sources.
//
// Run:  node tests/touchline-endlocation-check.js   (from the project root)

'use strict';

const fs = require('fs');
const path = require('path');

const srcDir = path.join(__dirname, '..', 'src');

// Test-first: the module may not exist yet — the M sections then FAIL.
let TL = null;
try { TL = require(path.join(srcDir, 'touchline-endlocation.js')); } catch (e) { TL = null; }

const html = fs.readFileSync(path.join(srcDir, 'index.html'), 'utf-8');
const rendererSrc = fs.readFileSync(path.join(srcDir, 'renderer.js'), 'utf-8');
const stylesSrc = fs.readFileSync(path.join(srcDir, 'styles.css'), 'utf-8');
const readmeSrc = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf-8');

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
function need(label) { if (!TL) { ok(label, false, 'module missing (src/touchline-endlocation.js)'); return false; } return true; }

// ---------------------------------------------------------------------------
section('M1 — module contract: identity, frame constants, API surface');
{
  ok('M1.1 module loads (RED-first: this is the RED line before the module exists)', !!TL, TL === null ? 'module missing' : 'loaded');
  if (TL) {
    eq('M1.2 SPEC id byte-exact', TL.SPEC, 'PitchLog-TOUCHLINE-ENDLOCATION-SPEC-v1.0');
    ok('M1.3 VERSION present', typeof TL.VERSION === 'string' && TL.VERSION.length > 0, String(TL.VERSION));
    eq('M1.4 the touchline frame is 700x450 (index.html viewBox pinned)', [TL.VIEWBOX_W, TL.VIEWBOX_H], [700, 450]);
    eq('M1.5 the frame constant matches the REAL index.html viewBox byte-for-byte',
      /<svg id="touchlinePitchSvg"[^>]*viewBox="0 0 700 450"/.test(html), true);
    eq('M1.6 MODES exactly [start, end]', TL.MODES, ['start', 'end']);
    ['pointFromClick', 'pointFromTouchlineClick', 'initialMode', 'isMode', 'nextMode',
     'endCapable', 'legendText', 'startDotGeometry', 'endDotGeometry', 'segmentGeometry']
      .forEach((k) => ok('M1.7 API export "' + k + '" is a function', typeof TL[k] === 'function', typeof TL[k]));
  }
}

// ---------------------------------------------------------------------------
section('M2 — mapping law (spec §3): letterbox-aware, hand-computed oracles');
{
  if (need('M2.0 module present')) {
  // Oracle math is computed by hand from the letterbox law:
  //   scale = min(rect.w/vbW, rect.h/vbH); content = vb*scale; off = (rect-content)/2
  //   norm = clamp01((client - rect.left - off) / content)
  // CA1 exact-aspect rect (700x450 at 0,0): identity mapping.
  eq('M2.1 exact-aspect rect: (140,270) → (0.2,0.6)',
    TL.pointFromTouchlineClick(140, 270, { left: 0, top: 0, width: 700, height: 450 }), { x: 0.2, y: 0.6 });
  // (further oracles hand-computed from the letterbox law below)
  // CA2 exact aspect, offset origin: rect at (50,25) → subtract rect.left/top.
  eq('M2.2 offset rect: (50+140, 25+270) → (0.2,0.6)',
    TL.pointFromTouchlineClick(190, 295, { left: 50, top: 25, width: 700, height: 450 }), { x: 0.2, y: 0.6 });
  // CA3 wide rect 1400x450: scale=1, content 700x450, offX=(1400-700)/2=350.
  eq('M2.3 wide rect letterboxes: click at content-left edge → x=0',
    TL.pointFromTouchlineClick(350, 225, { left: 0, top: 0, width: 1400, height: 450 }), { x: 0, y: 0.5 });
  eq('M2.4 wide rect: (350+140, 225) → (0.2,0.5)',
    TL.pointFromTouchlineClick(490, 225, { left: 0, top: 0, width: 1400, height: 450 }), { x: 0.2, y: 0.5 });
  // CA4 tall rect 700x900: scale=1, offY=(900-450)/2=225.
  eq('M2.5 tall rect letterboxes: (140, 225+270) → (0.2,0.6)',
    TL.pointFromTouchlineClick(140, 495, { left: 0, top: 0, width: 700, height: 900 }), { x: 0.2, y: 0.6 });
  // CA5 shrunk rect 350x225 (scale 0.5, content fills box).
  eq('M2.6 shrunk rect: (70, 112.5) → (0.2,0.5)',
    TL.pointFromTouchlineClick(70, 112.5, { left: 0, top: 0, width: 350, height: 225 }), { x: 0.2, y: 0.5 });
  // CA6 shrunk AND wide-letterboxed: 350x200 → scale=min(0.5, 0.4444)=0.4444;
  // contentW=311.11, offX=(350-311.11)/2=19.44; contentH=200 (fills).
  // x=(140-19.44)/311.11=0.3875; y=100/200=0.5.
  (function () {
    const g = TL.pointFromTouchlineClick(140, 100, { left: 0, top: 0, width: 350, height: 200 }) || {};
    const gx = typeof g.x === 'number' ? g.x : NaN;
    ok('M2.7 mixed letterbox (hand-computed 0.3875, 0.5)',
      Math.abs(gx - 0.3875) < 1e-12 && g.y === 0.5, JSON.stringify(g));
  })();
  // CA7 clamps: clicks outside the content clamp to [0,1].
  eq('M2.8 beyond right/bottom edges clamp to 1',
    TL.pointFromTouchlineClick(900, 900, { left: 0, top: 0, width: 700, height: 450 }), { x: 1, y: 1 });
  eq('M2.9 negative coords clamp to 0',
    TL.pointFromTouchlineClick(-50, -50, { left: 0, top: 0, width: 700, height: 450 }), { x: 0, y: 0 });
  // CA8 degenerate rect (jsdom before layout): zero-size box → {0,0}, never NaN.
  eq('M2.10 degenerate zero rect → (0,0) (no NaN, no throw)',
    TL.pointFromTouchlineClick(140, 270, { left: 0, top: 0, width: 0, height: 0 }), { x: 0, y: 0 });
  eq('M2.11 missing rect → (0,0)',
    TL.pointFromTouchlineClick(140, 270, null), { x: 0, y: 0 });
  // CA9 general pointFromClick honors explicit viewBox + falls back to 700x450.
  eq('M2.12 explicit vbW/vbH honored (350x200 frame)',
    TL.pointFromClick(175, 100, { left: 0, top: 0, width: 350, height: 200 }, 350, 200), { x: 0.5, y: 0.5 });
  eq('M2.13 garbage vb falls back to the 700x450 frame',
    TL.pointFromClick(140, 270, { left: 0, top: 0, width: 700, height: 450 }, 0, -5), { x: 0.2, y: 0.6 });
  // CA10 the touchline entry equals the general law on the fixed frame.
  eq('M2.14 pointFromTouchlineClick ≡ pointFromClick(…,700,450) on a letterboxed box',
    TL.pointFromTouchlineClick(490, 225, { left: 0, top: 0, width: 1400, height: 450 }),
    TL.pointFromClick(490, 225, { left: 0, top: 0, width: 1400, height: 450 }, 700, 450));
  }
}

// ---------------------------------------------------------------------------
section('M3 — mode state machine (spec §5)');
{
  if (need('M3.0 module present')) {
    eq('M3.1 initialMode is "start" (the panel-open law: end mode is a deliberate choice)',
      TL.initialMode(), 'start');
    eq('M3.2 isMode truth table', [TL.isMode('start'), TL.isMode('end'), TL.isMode(null), TL.isMode('both'), TL.isMode(7)],
      [true, true, false, false, false]);
    eq('M3.3 select-end switches to end', TL.nextMode('start', 'select-end'), 'end');
    eq('M3.4 select-start switches back', TL.nextMode('end', 'select-start'), 'start');
    eq('M3.5 select-start from start is a no-op stay', TL.nextMode('start', 'select-start'), 'start');
    eq('M3.6 reset returns to start (the open/enter law)', TL.nextMode('end', 'reset'), 'start');
    eq('M3.7 unknown action → safe default start', TL.nextMode('end', 'bogus'), 'start');
    eq('M3.8 unknown current + select-end still selects end (selection is absolute)',
      TL.nextMode('garbage', 'select-end'), 'end');
    eq('M3.9 unknown current + unknown action → start', TL.nextMode('garbage', 'bogus'), 'start');
  }
}

// ---------------------------------------------------------------------------
section('M4 — legend string (spec §7): byte-identical to the panel/dock legend');
{
  if (need('M4.0 module present')) {
    eq('M4.1 legendText(start) byte-exact', TL.legendText('start'), 'Click sets: Start point');
    eq('M4.2 legendText(end) byte-exact', TL.legendText('end'), 'Click sets: End point');
    eq('M4.3 legendText(garbage) → the safe default (start)', TL.legendText('nonsense'), 'Click sets: Start point');
  }
  // Byte-equivalence with the renderer's panel/dock legend template (GREEN
  // today; the PATCH-PROPOSAL keeps it — the touchline pitch joins it).
  ok('M4.4 the renderer legend template stays byte-identical ("Click sets: …")',
    /Click sets: \$\{pitchPointMode === 'end' \? 'End point' : 'Start point'\}/.test(rendererSrc));
}

// ---------------------------------------------------------------------------
section('M5 — geometry law (spec §4): dots + the dashed segment, 1-decimal exact');
{
  if (need('M5.0 module present')) {
    eq('M5.1 startDotGeometry {0.35,0.4} → cx 245, cy 180, r 8, pitch-marker',
      TL.startDotGeometry({ x: 0.35, y: 0.4 }), { cx: 245, cy: 180, r: 8, className: 'pitch-marker' });
    eq('M5.2 endDotGeometry {0.35,0.4} → cx 245, cy 180, r 7, pitch-marker-end (hollow, Stage 8 class)',
      TL.endDotGeometry({ x: 0.35, y: 0.4 }), { cx: 245, cy: 180, r: 7, className: 'pitch-marker-end' });
    eq('M5.3 segmentGeometry start→end coordinates on the 700x450 frame',
      TL.segmentGeometry({ x: 0.35, y: 0.4 }, { x: 0.8, y: 0.6 }),
      { x1: 245, y1: 180, x2: 560, y2: 270, className: 'pitch-segment' });
    eq('M5.4 rounding is exact at ONE decimal (mirrors the toFixed(1) idiom: 86.4192→86.4, 355.10535→355.1)',
      TL.endDotGeometry({ x: 0.123456, y: 0.789123 }), { cx: 86.4, cy: 355.1, r: 7, className: 'pitch-marker-end' });
    eq('M5.5 corner points map to the frame corners',
      TL.startDotGeometry({ x: 0, y: 0 }), { cx: 0, cy: 0, r: 8, className: 'pitch-marker' });
    eq('M5.6 far corner maps to (700,450)',
      TL.endDotGeometry({ x: 1, y: 1 }), { cx: 700, cy: 450, r: 7, className: 'pitch-marker-end' });
    eq('M5.7 missing point → null (renderers skip, never fabricate)',
      [TL.startDotGeometry(null), TL.endDotGeometry(undefined)], [null, null]);
    eq('M5.8 invalid point shapes → null',
      [TL.startDotGeometry('oops'), TL.endDotGeometry([1, 2]), TL.endDotGeometry({ x: NaN, y: 0.5 })],
      [null, null, null]);
    eq('M5.9 segment needs BOTH points (a half-drawn displacement is a lie)',
      [TL.segmentGeometry(null, { x: 1, y: 1 }), TL.segmentGeometry({ x: 0, y: 0 }, null), TL.segmentGeometry(null, null)],
      [null, null, null]);
    eq('M5.10 segment with an invalid end → null',
      TL.segmentGeometry({ x: 0.2, y: 0.2 }, 'oops'), null);
    // Geometry classes byte-match the Stage 8 CSS (GREEN today; patch reuses them).
    ok('M5.11 the three Stage 8 classes exist in styles.css (no new CSS is needed)',
      /\.pitch-marker-end\s*\{/.test(stylesSrc) && /\.pitch-segment\s*\{/.test(stylesSrc) && /\.pitch-mode-legend\s*\{/.test(stylesSrc));
  }
}

// ---------------------------------------------------------------------------
section('M6 — capability law (spec §6): flag OR existing data, never folded');
{
  if (need('M6.0 module present')) {
    eq('M6.1 flag true → capable (tag-level decision)', TL.endCapable(true, null), true);
    eq('M6.2 flag false + existing endLocation → capable (data never becomes uneditable)',
      TL.endCapable(false, { x: 0.5, y: 0.5 }), true);
    eq('M6.3 flag false + no end → not capable', TL.endCapable(false, null), false);
    eq('M6.4 only === true is truth (string/number coercion refused)',
      [TL.endCapable('yes', null), TL.endCapable(1, null)], [false, false]);
    eq('M6.5 flag governs even when the stored end is garbage (UI lets you re-set it)',
      TL.endCapable(true, 'garbage'), true);
    eq('M6.6 garbage end WITHOUT the flag → not capable (no pseudo-points)',
      TL.endCapable(false, 'garbage'), false);
  }
  // Byte-equivalence with the dock's inline law (GREEN today; preserved).
  ok('M6.7 the dock capability law stays inline and byte-same (endPoint === true OR existing endLocation)',
    /const endCapable = !!\(targetTag && targetTag\.endPoint === true\) \|\| !!\(target && target\.endLocation\);/.test(rendererSrc));
}

// ---------------------------------------------------------------------------
section('M7 — purity & determinism (spec §8 laws)');
{
  if (need('M7.0 module present')) {
    const rect = { left: 12, top: 34, width: 1400, height: 500 };
    const p1 = { x: 0.35, y: 0.4 }, p2 = { x: 0.8, y: 0.6 };
    const rectSnapshot = JSON.stringify(rect);
    const p1Snapshot = JSON.stringify(p1);
    const a = TL.pointFromTouchlineClick(490, 225, rect);
    const b = TL.pointFromTouchlineClick(490, 225, rect);
    const g1 = [TL.startDotGeometry(p1), TL.endDotGeometry(p2), TL.segmentGeometry(p1, p2), TL.legendText('end'), TL.nextMode('end', 'reset')];
    const g2 = [TL.startDotGeometry(p1), TL.endDotGeometry(p2), TL.segmentGeometry(p1, p2), TL.legendText('end'), TL.nextMode('end', 'reset')];
    eq('M7.1 determinism: double-run byte-identical (mapping + geometry + machine)',
      [JSON.stringify(a), JSON.stringify(g1)], [JSON.stringify(b), JSON.stringify(g2)]);
    eq('M7.2 inputs never mutated (rect + points byte-untouched)',
      [rectSnapshot, p1Snapshot], [JSON.stringify(rect), JSON.stringify(p1)]);
    const dot = TL.endDotGeometry(p2) || {};
    dot.cx = 999; dot.className = 'SMUGGLED';
    const dot2 = TL.endDotGeometry(p2) || {};
    eq('M7.3 outputs share no reference with inputs',
      [p2.x, p2.y, typeof dot2.cx === 'number' ? dot2.cx : null], [0.8, 0.6, 560]);
    ok('M7.4 module load leaves no DOM/global writes (Node: no document — pure by construction)',
      typeof document === 'undefined', 'unexpected DOM in the Node process');
  }
}

// ---------------------------------------------------------------------------
// PRESERVATION pins — GREEN today AND after PATCH-PROPOSAL.md is applied
// (the patch must not disturb any pinned Stage 8 law it builds upon).
// ---------------------------------------------------------------------------
section('P — preservation pins (green before AND after the architect applies the patch)');
{
  ok('P1 the shared letterbox mapping pitchPointFromClick stays (the ONE mapping methodology)',
    /function pitchPointFromClick\(svgEl, clientX, clientY\)/.test(rendererSrc) &&
      /const scale = Math\.min\(rect\.width \/ vbW, rect\.height \/ vbH\);/.test(rendererSrc));
  ok('P2 the detail panel Start/End mode machinery stays (chips + mode routing)',
    /pitchPointMode === 'end'\) ev\.endLocation = pt; else ev\.location = pt;/.test(rendererSrc));
  ok('P3 the dock Start/End mode machinery stays',
    /pitchPointMode === 'end'\) target\.endLocation = pt; else target\.location = pt;/.test(rendererSrc));
  ok('P4 the panel legend template stays (M4.4 re-pins it byte-exact)',
    /id="pitchModeStart"/.test(rendererSrc) && /id="pitchModeEnd"/.test(rendererSrc));
  ok('P5 the touchline pitch svg stays 700x450 in index.html',
    /<svg id="touchlinePitchSvg" class="pitch-svg touchline-pitch-svg" viewBox="0 0 700 450"><\/svg>/.test(html));
  ok('P6 renderTouchlineAll keeps its feed block (F2.2 freeze law — correction suites pin it)',
    /events\.slice\(-10\)\.reverse\(\)/.test(rendererSrc));
  // DM-1a pin amendment (2026-12-29, PitchLog-EVENT-LINKAGE-v1.0 §2.1): the
  // ladder moved v8 → v9 (D2 still added NO schema change; endLocation exists
  // since Stage 8); the literal left the assertion — it RIDES THE CONSTANT now
  // (the current-value pin lives in tests/event-link-check.js ELM-3.1).
  // NAMED and dated in-suite per the house law.
  ok('P7 schema rides the ladder constant (DM-1a amendment 2026-12-29: v9; the v5→v6 / v6→v7 / v7→v8 bumps are W2-a / W2-c / W2-b, PitchLog-SESSION-SCHEMA-v1.0 + PitchLog-OWN-GOAL-v1.0 + PitchLog-PRESS-CONTEXT-v1.0; ladder aliased from session-schema.js)',
    /const CURRENT_SCHEMA_VERSION = SessionSchema\.SESSION_SCHEMA_VERSION;/.test(fs.readFileSync(path.join(srcDir, 'main.js'), 'utf-8')) &&
    new RegExp('SESSION_SCHEMA_VERSION\\s*=\\s*' + require(path.join(srcDir, 'session-schema.js')).SESSION_SCHEMA_VERSION + ';').test(fs.readFileSync(path.join(srcDir, 'session-schema.js'), 'utf-8')));
}

// ---------------------------------------------------------------------------
// INTEGRATION POINTS — dual-state checks (packet: expected RED until the
// architect applies PATCH-PROPOSAL.md; the pre-state regex pins TODAY's
// committed source, the post-state regex pins the patch's exact bytes).
// Each check: exactly one state must hold. Drift (neither) FAILS the suite.
// ---------------------------------------------------------------------------
section('IP — integration points (EXPECTED-RED until PATCH-PROPOSAL.md is applied)');
let ipPending = 0, ipPresent = 0, ipDrift = 0;
function ipCheck(label, preState, postState) {
  if (postState) { ipPresent++; ok(label + ' — GREEN (integration present)', true); }
  else if (preState) { ipPending++; ok(label + ' — EXPECTED-RED (integration pending PATCH-PROPOSAL.md)', true); }
  else { ipDrift++; ok(label + ' — DRIFT (neither the pre-patch nor the proposed post-patch state matches)', false, 'suite/patch mismatch — see PATCH-PROPOSAL.md'); }
}
{
  // IP1 index.html loads the module (script tag after pass-endlocation.js, before renderer.js).
  const tag = '<script src="touchline-endlocation.js"></script>';
  ipCheck('IP1 index.html script tag for the module (after pass-endlocation.js, before renderer.js)',
    !html.includes(tag) && /<script src="pass-endlocation\.js"><\/script>[\s\S]*?<script src="renderer\.js"><\/script>/.test(html),
    html.includes(tag) && /<script src="pass-endlocation\.js"><\/script>[\s\S]*?<script src="touchline-endlocation\.js"><\/script>[\s\S]*?<script src="renderer\.js"><\/script>/.test(html));

  // IP2 the touchline pitch click routes through the module mapping + mode.
  ipCheck('IP2 touchline pitch click: module mapping (pointFromTouchlineClick) + mode routing',
    /if\(tlPitchSvg\)tlPitchSvg\.addEventListener\('click',\(e\)=>\{if\(!lastLoggedEventId\)return;[\s\S]{0,220}clamp01\(\(e\.clientX-rect\.left\)\/rect\.width\)/.test(rendererSrc),
    /tlPitchSvg\.addEventListener\('click',\(e\)=>\{[\s\S]{0,700}TouchlineEndLocation\.pointFromTouchlineClick\(/.test(rendererSrc) &&
      /if\(pitchPointMode==='end'\)ev\.endLocation=pt; else ev\.location=pt;/.test(rendererSrc));

  // IP3 the touchline pitch renders the end dot + dashed segment (module geometry).
  ipCheck('IP3 renderTouchlineAll draws the end dot + dashed segment via module geometry',
    /const tlPitch=document\.getElementById\('touchlinePitchSvg'\)[\s\S]{0,420}class="pitch-marker"[\s\S]{0,120}r="8"/.test(rendererSrc) &&
      !/TouchlineEndLocation\.(endDotGeometry|segmentGeometry)/.test(rendererSrc),
    /TouchlineEndLocation\.segmentGeometry\(/.test(rendererSrc) && /TouchlineEndLocation\.endDotGeometry\(/.test(rendererSrc));

  // IP4 the touchline readout hosts the Start/End chips + legend + Clear end.
  // Post-state also pins the §15 ruling 5 structure (owner QA 2026-12-17):
  // the click TARGET is resolved BEFORE the located-subject branch and the
  // readout text falls back to 'No location set' — i.e. the chips render
  // whenever the target is end-capable, even before any pitch tap (the
  // dock's law, subject-independent).
  ipCheck('IP4 touchline readout: mode chips (tlPitchModeStart/End) + module legend + Clear end (tlClearEndLocation)',
    !/tlPitchModeStart|tlPitchModeEnd|tlClearEndLocation/.test(rendererSrc),
    /id="tlPitchModeStart"/.test(rendererSrc) && /id="tlPitchModeEnd"/.test(rendererSrc) &&
      /id="tlClearEndLocation"/.test(rendererSrc) && /TouchlineEndLocation\.legendText\(/.test(rendererSrc) &&
      /const tgt=events\.find\(x=>x\.id===lastLoggedEventId\);[\s\S]{0,400}let zone='No location set';/.test(rendererSrc));

  // IP5 entering Touchline Mode resets the shared mode to 'start' (the panel-open law).
  const enterFn = (function () {
    const i = rendererSrc.indexOf('function enterTouchlineMode()');
    return i === -1 ? '' : rendererSrc.slice(i, i + 400);
  })();
  ipCheck('IP5 enterTouchlineMode resets the shared mode to start',
    !/pitchPointMode\s*=\s*'start'/.test(enterFn),
    /pitchPointMode\s*=\s*'start'/.test(enterFn));

  // IP6 the README known-limits bullet no longer claims the touchline pitch is start-only.
  ipCheck('IP6 README limitation lifted (the "stays start-only" clause replaced by the D2 wording)',
    /the\s+touchline\s+pitch\s+stays\s+start-only/.test(readmeSrc),
    !/the\s+touchline\s+pitch\s+stays\s+start-only/.test(readmeSrc) &&
      /End points are capturable on the detail-panel pitch, the floating\s+pitch dock, and the touchline pitch/.test(readmeSrc));
}
console.log('\n  integration points: ' + ipPending + ' EXPECTED-RED (pending patch), ' +
  ipPresent + ' GREEN (present), ' + ipDrift + ' DRIFT');

// ---------------------------------------------------------------------------
console.log('\n---- touchline-endlocation check: ' + pass + ' passed, ' + fail + ' failed ----');
if (fail) {
  console.log('FAILURES:');
  failures.forEach((f) => console.log('  ✗ ' + f));
}
process.exit(fail ? 1 : 0);
