// PitchLog — TAG CORE (pure tag/outcome domain model)
// File: src/tag-core.js
//
// W2-f renderer decomposition, INCREMENT 2 (architect quiet stage,
// 2026-12-18): the tag/outcome domain core moved VERBATIM out of
// src/renderer.js (six slices at extraction time). PURE: no renderer
// state, no DOM, no dependencies, deterministic.
//
// Contents:
//   - OUTCOME_APPLICABLE + OUTCOME_DISPLAY — the R1 outcome vocabulary
//     (THE wave-2 anchor: W2-a/b/c extend exactly these). Stored outcome
//     values are exactly 'SUCCESS' | 'FAILURE' | null; display labels are
//     event-appropriate; CSV values are '' for anything non-canonical.
//   - outcomeApplies / outcomeDisplayLabel / outcomeCsvValue.
//   - blankMatchClock — the canonical fresh match-clock shape.
//   - The tag model: TAG_SIZES, normalizeTagFields (in-place sanitizer;
//     the R2-E Phase 2A law — SHORTCUT fields are deliberately NOT
//     coerced: malformed stored values stay exactly as stored, inert at
//     the identity layer), isActiveTag, tagHasDetails.
//   - cloneTag / cloneTags (deep JSON clone).
//   - Pitch zone geometry: PITCH_THIRDS/PITCH_CHANNELS, clamp01,
//     locationZone (x,y in [0,1] → 'third · channel').
//   - parseQualifiersText — the tag-modal qualifiers textarea grammar
//     ("Name: option, option" per line; blank/invalid lines skipped).
//
// Consumers: renderer.js keeps thin SAME-NAME delegates (call-time
// resolution — signatures unchanged, so every call site and suite
// behavior is untouched); window.TagCore.OUTCOME_DISPLAY feeds the
// analytics-view delegate. Suites that eval renderer.js load this file
// first (one tagged "W2-f §19 delta" eval line, battery-proven set).
//
// UMD: window.TagCore in the renderer, module.exports in Node (tests).

/* global self */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.TagCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SPEC = 'PitchLog-TAG-CORE-v1.0';
  var VERSION = '1.0.0';

  // ---------- R1: universal outcome field (first-class event field) ----------
  //
  // `outcome` is a FIRST-CLASS event field — stored values are exactly
  // 'SUCCESS' | 'FAILURE' | null. It is never a free-form string and never
  // lives in qualifiers{}. It is applicable ONLY to the four labels below;
  // every other event type behaves exactly as before.
  //
  // Pass deliberately stays OUT of this registry: its existing
  // qualifier-based outcome mechanism (qualifiers['Outcome'] =
  // 'Successful'/'Unsuccessful', analytics hasQual 'Outcome') is a separate
  // system that R1 must not replace, migrate, reinterpret, or break.
  //
  // Display labels are event-appropriate (spec), but only the canonical
  // SUCCESS/FAILURE values are ever persisted.
  const OUTCOME_APPLICABLE = ['Duel', 'Press', 'Turnover', 'Cross'];
  const OUTCOME_DISPLAY = {
    Duel: { SUCCESS: 'Won', FAILURE: 'Lost' },
    Press: { SUCCESS: 'Success', FAILURE: 'Failure' },
    Turnover: { SUCCESS: 'Successful', FAILURE: 'Unsuccessful' },
    Cross: { SUCCESS: 'Successful', FAILURE: 'Unsuccessful' }
  };

  function outcomeApplies(label) {
    return Object.prototype.hasOwnProperty.call(OUTCOME_DISPLAY, label);
  }

  // Event-appropriate display label for a stored outcome value (null when
  // the label is not applicable or the value is not canonical).
  function outcomeDisplayLabel(label, value) {
    const map = OUTCOME_DISPLAY[label];
    return (map && (value === 'SUCCESS' || value === 'FAILURE')) ? map[value] : null;
  }

  // CSV representation of the stored outcome: the canonical value, or ''
  // for null/absent/non-canonical (empty — never invented, never 0).
  function outcomeCsvValue(ev) {
    return (ev.outcome === 'SUCCESS' || ev.outcome === 'FAILURE') ? ev.outcome : '';
  }

  function blankMatchClock() {
    return {
      clockStartedAt: null, clockBaseSeconds: 0, clockRunning: false,
      period: 'PRE_MATCH', scoreFor: 0, scoreAgainst: 0,
      videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null,
      activeSequenceId: null, nextSequenceNumber: 1
    };
  }

  // ---------- R2-E Phase 1: tag customization foundation helpers ----------
  //
  // Optional per-tag fields (all default-safe; absent = pre-R2-E behavior):
  //   color  — '#rrggbb' custom button colour (''/absent = default styling)
  //   size   — 's' | 'l' (absent/'' = default size)
  //   mods   — ['ctrl','shift','alt'] subset for the shortcut key
  //   active — false = soft-deleted (hidden from every active surface; the
  //            definition stays in the array so saved sessions remain
  //            interpretable and historical events keep their tag def)
  const TAG_SIZES = new Set(['s', 'm', 'l']);

  // Sanitize the optional customization fields of ONE tag object, in place.
  // Absent fields stay absent (a v4 session without R2-E fields loads
  // byte-compatibly).
  //
  // R2-E Phase 2A (spec §6, no-silent-mutation constraint): the SHORTCUT
  // fields (key, mods) are deliberately NOT coerced here. Malformed stored
  // values load exactly as they are stored: they are inert at the identity
  // layer (storedShortcutIdentity → invalid → the tag cannot fire on any
  // key), they are flagged by the warn-dot + console diagnostics (§15),
  // and they are rewritten only by an explicit user edit through the tag
  // modal. The appearance/lifecycle fields (color/size/active) keep the
  // Phase 1 safe coercion — they are not shortcut fields.
  function normalizeTagFields(tag) {
    if (!tag || typeof tag !== 'object') return tag;
    if ('color' in tag) {
      tag.color = (typeof tag.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(tag.color))
        ? tag.color.toLowerCase()
        : '';
    }
    if ('size' in tag) {
      // 'm' (medium) is the default size — normalized away to '' so files
      // stay minimal.
      tag.size = (typeof tag.size === 'string' && tag.size !== 'm' && TAG_SIZES.has(tag.size))
        ? tag.size
        : '';
    }
    if ('active' in tag) {
      tag.active = tag.active !== false ? true : false;
    }
    // Stage 8 (spec §5): the optional end-point capability flag coerces to an
    // explicit boolean — ONLY === true is true (truthy garbage like 'yes' or
    // 1 is false); absence stays absence (no key invented), same
    // presence-gated pattern as color/size/active above.
    if ('endPoint' in tag) {
      tag.endPoint = tag.endPoint === true;
    }
    return tag;
  }

  function isActiveTag(tag) {
    return !!tag && tag.active !== false;
  }

  function tagHasDetails(tag) {
    return Boolean((tag.subtypes && tag.subtypes.length) || (tag.qualifierGroups && tag.qualifierGroups.length) || tag.substitution);
  }

  function cloneTag(tag) { return tag == null ? tag : JSON.parse(JSON.stringify(tag)); }
  function cloneTags(list) { return Array.isArray(list) ? list.map(cloneTag) : []; }

  const PITCH_THIRDS = ['Defensive third', 'Middle third', 'Attacking third'];
  const PITCH_CHANNELS = ['Left channel', 'Central channel', 'Right channel'];

  function clamp01(n) {
    return Math.min(1, Math.max(0, n));
  }

  function locationZone(x, y) {
    const tIdx = Math.min(2, Math.floor(x * 3));
    const cIdx = Math.min(2, Math.floor(y * 3));
    return `${PITCH_THIRDS[tIdx]} · ${PITCH_CHANNELS[cIdx]}`;
  }

  function parseQualifiersText(text) {
    return text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const colonIndex = line.indexOf(':');
        if (colonIndex === -1) return null;
        const name = line.slice(0, colonIndex).trim();
        const options = line.slice(colonIndex + 1).split(',').map((s) => s.trim()).filter(Boolean);
        if (!name || options.length === 0) return null;
        return { name, options };
      })
      .filter(Boolean);
  }

  return {
    SPEC: SPEC,
    VERSION: VERSION,
    OUTCOME_APPLICABLE: OUTCOME_APPLICABLE,
    OUTCOME_DISPLAY: OUTCOME_DISPLAY,
    TAG_SIZES: TAG_SIZES,
    PITCH_THIRDS: PITCH_THIRDS,
    PITCH_CHANNELS: PITCH_CHANNELS,
    cloneTag: cloneTag,
    cloneTags: cloneTags,
    normalizeTagFields: normalizeTagFields,
    isActiveTag: isActiveTag,
    tagHasDetails: tagHasDetails,
    outcomeApplies: outcomeApplies,
    outcomeDisplayLabel: outcomeDisplayLabel,
    outcomeCsvValue: outcomeCsvValue,
    blankMatchClock: blankMatchClock,
    clamp01: clamp01,
    locationZone: locationZone,
    parseQualifiersText: parseQualifiersText
  };
});
