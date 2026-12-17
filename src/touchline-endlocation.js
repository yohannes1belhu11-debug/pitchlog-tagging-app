// PitchLog — TOUCHLINE END-LOCATION HELPER V1 (pure calculation)
// File: src/touchline-endlocation.js
// Spec: docs/touchline-endlocation-specification.md
//       (PitchLog-TOUCHLINE-ENDLOCATION-SPEC-v1.0 — task D2)
//
// WHAT THIS LIFTS (spec §1): README v0.2.0 pinned the touchline pitch to
// start-only ("End points are capturable on the detail-panel pitch and the
// floating pitch dock only — the touchline pitch stays start-only"). D2
// lifts that descope. The change is UI-SIDE ONLY: the measured engine
// (pass-endlocation.js) is label-agnostic and ALREADY counts every event
// carrying both a start and an end point — the touchline pitch simply could
// not SET the second point. No engine, schema, export, or analytics change
// is needed (spec §9).
//
// ARCHITECTURE (spec §8): this module is the PURE LAW the touchline-surface
// hooks consume (the hooks land via PATCH-PROPOSAL.md, applied by the
// architect — the builder never edits renderer.js/index.html/README):
//   1. THE MAPPING (§3): client click → normalized [0,1] on the fixed
//      700x450 touchline viewBox, LETTERBOX-AWARE — byte-equivalent to the
//      renderer's shared pitchPointFromClick (Stage 8 §6: no second mapping
//      methodology; the equivalence is pinned by the suite). The pre-D2
//      touchline handler used raw rect fractions, which mis-map whenever
//      the element box is not 700:450 — corrected by this module (§3.3).
//   2. THE GEOMETRY (§4): start dot r=8 filled, hollow end dot r=7, dashed
//      connecting segment — the Stage 8 classes (pitch-marker /
//      pitch-marker-end / pitch-segment), values exact at one decimal.
//   3. THE MODE STATE MACHINE (§5): 'start' | 'end'; 'start' is the default
//      and resets on every surface open/enter (the panel-open law).
//   4. THE CAPABILITY LAW (§6): tag endPoint flag OR an already-carried
//      endLocation (the dock's law — existing data never becomes
//      uneditable).
//   5. THE LEGEND STRING (§7): byte-identical to the panel/dock legend.
//
// LAWS (P1-class, mirrored from pass-endlocation.js): pure — no Date.now,
// no Math.random, no I/O, no DOM; inputs never mutated; outputs share no
// mutable reference with inputs; deterministic (same input → byte-identical
// output, double-run pinned by the suite).
//
// UMD: window.TouchlineEndLocation in the renderer (script tag in
// src/index.html AFTER pass-endlocation.js, BEFORE renderer.js — the
// PATCH-PROPOSAL.md hook), module.exports in Node (tests).

/* global self */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TouchlineEndLocation = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SPEC = 'PitchLog-TOUCHLINE-ENDLOCATION-SPEC-v1.0';
  var VERSION = '1.0.0';

  // ---- The fixed frame (index.html: touchlinePitchSvg viewBox 0 0 700 450)
  var VIEWBOX_W = 700;
  var VIEWBOX_H = 450;

  // ---- Geometry constants (Stage 8 classes; renderer/styles.css is the
  // ---- style authority — this module only names them, never styles them)
  var START_DOT_R = 8;
  var END_DOT_R = 7;
  var START_DOT_CLASS = 'pitch-marker';
  var END_DOT_CLASS = 'pitch-marker-end';   // hollow end dot (Stage 8 §6)
  var SEGMENT_CLASS = 'pitch-segment';       // dashed (styles.css 5 4)

  var MODES = ['start', 'end'];

  function clamp01(n) {
    return Math.min(1, Math.max(0, n));
  }

  // Defensive number read: non-finite / non-number → 0 (a degenerate rect
  // then yields the {0,0} guard below — never NaN, never a throw).
  function num(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : 0;
  }

  // A point is valid iff it is a non-array object with finite numeric x/y
  // (the pass-endlocation §3 'valid' shape — in [0,1] is NOT required here;
  // the mapping clamps, the geometry renders what it is given).
  function isPoint(p) {
    return !!p && typeof p === 'object' && !Array.isArray(p) &&
      typeof p.x === 'number' && isFinite(p.x) &&
      typeof p.y === 'number' && isFinite(p.y);
  }

  // ---- §3 — THE MAPPING -------------------------------------------------
  //
  // pointFromClick(clientX, clientY, rect, vbW, vbH) → { x, y } normalized
  // to [0,1] on a vbW x vbH viewBox letterboxed inside rect
  // (preserveAspectRatio xMidYMid meet — the .pitch-svg default):
  //   scale   = min(rect.w / vbW, rect.h / vbH)
  //   content = vb * scale            (the drawn area)
  //   off     = (rect − content) / 2  (centered letterbox bars)
  //   norm    = clamp01((client − rect.left/top − off) / content)
  // Byte-equivalent to renderer pitchPointFromClick on well-formed inputs
  // (the suite pins the equivalence; the renderer parses the viewBox
  // attribute, this module receives it as numbers).
  function pointFromClick(clientX, clientY, rect, vbW, vbH) {
    var r = rect || {};
    var w = num(r.width), h = num(r.height);
    var vw = num(vbW) > 0 ? num(vbW) : VIEWBOX_W;
    var vh = num(vbH) > 0 ? num(vbH) : VIEWBOX_H;
    var contentW = w, contentH = h, offX = 0, offY = 0;
    if (w > 0 && h > 0) {
      var scale = Math.min(w / vw, h / vh);
      contentW = vw * scale;
      contentH = vh * scale;
      offX = (w - contentW) / 2;
      offY = (h - contentH) / 2;
    }
    return {
      x: clamp01(contentW > 0 ? (num(clientX) - num(r.left) - offX) / contentW : 0),
      y: clamp01(contentH > 0 ? (num(clientY) - num(r.top) - offY) / contentH : 0)
    };
  }

  // §3.4 — the touchline-pitch single entry: the fixed 700x450 frame.
  // This is the ONE mapping call the patched touchline click handler makes.
  function pointFromTouchlineClick(clientX, clientY, rect) {
    return pointFromClick(clientX, clientY, rect, VIEWBOX_W, VIEWBOX_H);
  }

  // ---- §5 — THE MODE STATE MACHINE --------------------------------------
  //
  // The shared pitch-point mode ('start' | 'end'; the panel and dock already
  // share the renderer's pitchPointMode variable — the touchline pitch
  // joins it, no second mode state). 'start' is ALWAYS the default and the
  // reset value: end mode is a deliberate per-session choice (the Stage 8
  // panel-open law). Selection actions are absolute (a chip tap sets its
  // mode regardless of the current one — mirroring the chips' direct
  // assignment); every unknown action/current resolves to the safe default.

  function initialMode() {
    return 'start';
  }

  function isMode(v) {
    return v === 'start' || v === 'end';
  }

  function nextMode(current, action) {
    if (action === 'select-end') return 'end';       // absolute selection
    return 'start';                                  // select-start | reset | unknown
  }

  // ---- §6 — THE CAPABILITY LAW -------------------------------------------
  //
  // The dock's law, stated purely: the end controls render when the TARGET
  // event's tag carries endPoint === true (only === true — the R2-E
  // coercion law refuses strings/numbers) OR the event already carries an
  // endLocation (existing data must never become uneditable when the flag
  // is absent). The click routing itself is NOT capability-gated (the dock
  // routes by mode alone) — capability gates the CONTROLS, not the data.

  function endCapable(tagEndPoint, endLocation) {
    return tagEndPoint === true || isPoint(endLocation);
  }

  // ---- §7 — THE LEGEND STRING ---------------------------------------------

  // Byte-identical to the panel/dock legend template
  // ("Click sets: ${pitchPointMode === 'end' ? 'End point' : 'Start point'}")
  // — one string, three surfaces, no drift possible.
  function legendText(mode) {
    return mode === 'end' ? 'Click sets: End point' : 'Click sets: Start point';
  }

  // ---- §4 — THE GEOMETRY ---------------------------------------------------
  //
  // Normalized [0,1] points → viewBox coordinates, values exact at ONE
  // decimal (the existing touchline marker template's toFixed(1) idiom).
  // Missing/invalid points → null (renderers skip; never a fabricated dot).

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function startDotGeometry(p) {
    if (!isPoint(p)) return null;
    return { cx: round1(p.x * VIEWBOX_W), cy: round1(p.y * VIEWBOX_H), r: START_DOT_R, className: START_DOT_CLASS };
  }

  function endDotGeometry(p) {
    if (!isPoint(p)) return null;
    return { cx: round1(p.x * VIEWBOX_W), cy: round1(p.y * VIEWBOX_H), r: END_DOT_R, className: END_DOT_CLASS };
  }

  function segmentGeometry(a, b) {
    if (!isPoint(a) || !isPoint(b)) return null; // a half-drawn displacement is a lie
    return {
      x1: round1(a.x * VIEWBOX_W), y1: round1(a.y * VIEWBOX_H),
      x2: round1(b.x * VIEWBOX_W), y2: round1(b.y * VIEWBOX_H),
      className: SEGMENT_CLASS
    };
  }

  return {
    SPEC: SPEC,
    VERSION: VERSION,
    VIEWBOX_W: VIEWBOX_W,
    VIEWBOX_H: VIEWBOX_H,
    MODES: MODES.slice(), // a copy — callers can never corrupt the module state
    pointFromClick: pointFromClick,
    pointFromTouchlineClick: pointFromTouchlineClick,
    initialMode: initialMode,
    isMode: isMode,
    nextMode: nextMode,
    endCapable: endCapable,
    legendText: legendText,
    startDotGeometry: startDotGeometry,
    endDotGeometry: endDotGeometry,
    segmentGeometry: segmentGeometry
  };
});
