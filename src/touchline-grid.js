// PitchLog — TOUCHLINE GRID V1 (pure law for the configurable quick-tag grid)
// File: src/touchline-grid.js
// Spec: docs/touchline-grid-specification.md
//       (PitchLog-TOUCHLINE-GRID-v1.0 — register TG)
//
// WHAT THIS LIFTS: the touchline quick-tag grid was a HARDCODED 16-label
// array (renderer.js QUICK_TAGS) — the owner's own tag vocabulary (custom
// tags, qualifier-grouped tags, interval tags) was unreachable from the
// one-thumb view. TG makes the grid CONFIGURABLE: any ACTIVE tag from the
// loaded session's working set can occupy it, chosen from inside Touchline
// Mode, persisted as an app-level preference (localStorage, the K1-map
// precedent). No schema, no engine, no export change (§ "what does not
// change").
//
// ARCHITECTURE (spec §4): this module is the PURE LAW the touchline-surface
// hooks consume:
//   1. DEFAULT_GRID — the shipped 16 quick tags, exact order, frozen. The
//      renderer keeps its QUICK_TAGS literal as the K1 fallback (the grid
//      when this module is absent); the suite byte-pins the two equal (the
//      D2 byte-equivalence precedent — they can never be allowed to drift).
//   2. STORAGE_KEY — the single localStorage key name (no magic string in
//      two places).
//   3. isDefaultQuickTag — the AUTO-CREATE PRIVILEGE LAW (spec §6): only
//      the default 16 may be flat-auto-created by a touchline tap when a
//      loaded session's tag array lacks their definitions (the F1.4
//      recovery path). A CONFIGURED label that is not one of the 16 NEVER
//      auto-creates: fabricating { label, key: '' } would degrade a custom
//      interval tag to an instant event and drop its qualifier groups (the
//      F1.4 corruption class). Such a label simply renders no button until
//      its tag definition exists in the working set.
//   4. parseStoredGrid — the STORED-PREFERENCE LAW (spec §5): the raw
//      localStorage string in, the validated label list or null out.
//      Absent key, invalid JSON, non-array JSON, or an empty-after-
//      normalization result all yield null — meaning "not stored": the
//      default grid stands (an empty grid is unusable; nothing silent).
//      Normalization keeps strings only, trims, drops empties, dedups
//      exact-string first-wins, preserves order, and passes hostile labels
//      through VERBATIM — escaping is the renderer's job; the module never
//      sanitizes data away.
//
// LAWS (P1-class, mirrored from touchline-endlocation.js): pure — no
// Date.now, no Math.random, no I/O, no DOM; inputs never mutated; outputs
// share no mutable reference with inputs (DEFAULT_GRID is frozen and never
// returned by reference); deterministic (same input -> byte-identical
// output, double-run pinned by the suite).
//
// UMD: window.TouchlineGrid in the renderer (script tag in src/index.html
// AFTER touchline-endlocation.js, BEFORE duel-metrics.js — the sibling
// touchline module slot), module.exports in Node (tests).

/* global self */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TouchlineGrid = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SPEC = 'PitchLog-TOUCHLINE-GRID-v1.0';
  var VERSION = '1.0.0';

  // The single localStorage key (the K1-map naming precedent). The stored
  // value is a JSON array of label strings, e.g. ["Possession","Shot"].
  // ABSENT (or invalid) = the default grid — no migration, no write until
  // the owner first customizes.
  var STORAGE_KEY = 'pitchlog-touchline-quick-tags';

  // The shipped grid (renderer.js QUICK_TAGS, byte-pinned equal by the
  // suite — the renderer literal is the K1 fallback when this module is
  // absent). Frozen: callers can never corrupt the module state.
  var DEFAULT_GRID = Object.freeze(['Possession', 'Shot', 'Chance', 'Cross', 'Key Pass', 'Press', 'Press Win',
    'Turnover', 'Recovery', 'Interception', 'Duel', 'Positive Transition', 'Negative Transition',
    'Goal', 'Card', 'Sub']);

  function isDefaultQuickTag(label) {
    return typeof label === 'string' && DEFAULT_GRID.indexOf(label) !== -1;
  }

  // The stored-preference law (spec §5). Every non-list outcome yields
  // null = "not stored": the caller falls back to DEFAULT_GRID (never to an
  // empty grid — the one-thumb view must always offer tags). Never throws:
  // a corrupt store degrades to the default, loudly recorded by the suite.
  function parseStoredGrid(raw) {
    if (typeof raw !== 'string') return null;
    if (raw.trim() === '') return null;
    var parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      return null; // invalid JSON — never a throw
    }
    if (!Array.isArray(parsed)) return null;
    var out = [];
    for (var i = 0; i < parsed.length; i++) {
      var entry = parsed[i];
      if (typeof entry !== 'string') continue; // numbers/objects/null dropped
      var label = entry.trim();
      if (label === '') continue; // whitespace-only dropped
      if (out.indexOf(label) !== -1) continue; // exact-string dedup, first wins
      out.push(label); // order preserved — never re-sorted
    }
    if (out.length === 0) return null; // empty after normalization = not stored
    return out;
  }

  return {
    SPEC: SPEC,
    VERSION: VERSION,
    STORAGE_KEY: STORAGE_KEY,
    DEFAULT_GRID: DEFAULT_GRID,
    isDefaultQuickTag: isDefaultQuickTag,
    parseStoredGrid: parseStoredGrid
  };
});
