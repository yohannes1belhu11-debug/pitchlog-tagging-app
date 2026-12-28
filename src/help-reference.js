// =============================================================================
// PitchLog — Analyst Help-Reference (W3-a, register wave-3 opener: "the app
// explains itself" era).
//
// A PURE reference module: structured plain data the app can render anywhere.
// NO DOM, no renderer state, no capture-path changes, no new metrics, no I/O,
// deterministic (two calls with the same inputs are JSON-equal).
//
// Spec: docs/help-reference-specification.md (PitchLog-HELP-REFERENCE-v1.0).
//
// SINGLE SOURCE OF TRUTH (the binding law):
//   - The TAG CATALOG section is DERIVED AT RUNTIME from the `catalog`
//     argument — the SAME array object the tagger uses (in the architect
//     hook: the renderer's live working tag array, custom tags included).
//     This module NEVER hand-copies tag content; with an empty catalog the
//     section is honestly empty.
//   - TagCore-owned facts (the R1 outcome vocabulary) are read from the
//     `tagCore` argument at runtime and surfaced as row notes — never
//     re-stated from memory.
//   - Custom marking comes from the CALLER's own default-label baseline
//     (`opts.defaultLabels` — in the renderer: DEFAULT_TAG_LABELS); without
//     it no custom flag is claimed.
//   - checkDrift(sections, catalog, tagCore) re-validates built sections
//     against the LIVE inputs — the mandatory drift check: built-then-changed
//     data yields identifiable drift strings (empty array = clean).
//
// UMD: window.HelpRef in the renderer, module.exports in Node (battery).
// =============================================================================

/* global self */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HelpRef = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SPEC = 'PitchLog-HELP-REFERENCE-v1.0';
  var VERSION = '1.0.0';
  var DASH = '—';
  var OUTCOME_GROUP_NAME = 'Outcome';
  var CANONICAL_OUTCOME_OPTIONS = ['Successful', 'Unsuccessful'];
  var OUTCOME_NOTE_PREFIX = 'Outcome is a first-class field: ';

  function isNonEmptyString(v) {
    return typeof v === 'string' && v.length > 0;
  }

  // ---- presentation formatting (the only content this module owns) ----------

  function keyText(tag) {
    return isNonEmptyString(tag.key) ? tag.key : DASH;
  }

  function subtypesText(tag) {
    var st = Array.isArray(tag.subtypes) ? tag.subtypes : [];
    return st.length ? st.join(' / ') : DASH;
  }

  function qualifiersText(tag) {
    var gs = Array.isArray(tag.qualifierGroups) ? tag.qualifierGroups : [];
    if (!gs.length) return DASH;
    return gs.map(function (g) {
      return g.name + ' (' + (Array.isArray(g.options) ? g.options.join(' / ') : '') + ')';
    }).join('; ');
  }

  function shapeNotes(tag) {
    var notes = [];
    if (tag.endPoint === true) notes.push('End point');
    if (tag.interval === true) notes.push('Interval');
    if (tag.substitution === true) notes.push('Substitution');
    return notes;
  }

  function outcomeNote(tagCore, label) {
    var map = (tagCore && tagCore.OUTCOME_DISPLAY) ? tagCore.OUTCOME_DISPLAY[label] : null;
    if (!map) return null;
    return OUTCOME_NOTE_PREFIX + map.SUCCESS + ' / ' + map.FAILURE;
  }

  function normDefaultSet(defaultLabels) {
    if (Array.isArray(defaultLabels)) return new Set(defaultLabels);
    return (defaultLabels instanceof Set) ? defaultLabels : null;
  }

  // Derive the catalog rows from the LIVE catalog at runtime (never a
  // hand-copied list). Malformed entries (no object / no label string) cannot
  // be shown and are skipped honestly.
  function buildCatalogRows(catalog, tagCore, defaultSet) {
    var rows = [];
    var customCount = 0;
    (Array.isArray(catalog) ? catalog : []).forEach(function (t) {
      if (!t || !isNonEmptyString(t.label)) return;
      var notes = shapeNotes(t);
      var on = outcomeNote(tagCore, t.label);
      if (on) notes.push(on);
      var custom = defaultSet ? !defaultSet.has(t.label) : false;
      if (custom) customCount++;
      rows.push({
        label: t.label,
        key: keyText(t),
        subtypes: subtypesText(t),
        qualifiers: qualifiersText(t),
        notes: notes,
        custom: custom
      });
    });
    return { rows: rows, customTags: customCount };
  }

  // ---- static reference text (sourced from the shipped docs; pinned by the
  //      battery — the pins lock the substance, the wording lives here) ------

  var GRAMMAR_LINES = [
    'While K1 is OFF nothing changes. Press F9 (or the keyboard button) to switch keyboard tagging on — it is OFF by default.',
    'The sequence: digits → action → attributes → commit.',
    'Digits type the player\'s shirt number first — up to 3 digits; the player must be on the matchday squad.',
    'Not-found and shared (ambiguous) numbers are reported in plain language — nothing is logged.',
    'The first mapped key fires the action — the desktop button keys are the actions (1 Goal, 2 Shot, 9 Press, 0 Duel).',
    'One key per qualifier group fills the attributes — single-select, last press wins.',
    'When every mapped group is filled the sequence commits by itself; Enter commits early.',
    'Backspace steps back one step — attribute, then action, then digit. Esc cancels the buffer.',
    'A 3-second idle timeout clears a stuck buffer (no event is written).',
    'While K1 is ON the digit keys no longer fire tags directly — that is the trade-off.',
    'Sub has no hotkey — an off/on pair is not a sequence; tag subs from the panel.'
  ];

  var LEGEND_ROWS = [
    ['[R]', 'RECORDED — counted directly from tagged events.'],
    ['[D]', 'DERIVED — computed from recorded counts (ratios, per-90, minutes).'],
    ['[U] or —', 'UNAVAILABLE — not enough data; the reason is shown, never a silent 0.'],
    ['RELIABLE', 'Minutes where every participation boundary was explicit (subs, player-attributed red card, or the recorded full-time marker).'],
    ['ESTIMATED', 'Minutes where the engine had to assume a boundary from last-known evidence (display only).'],
    ['UNAVAILABLE', 'Minutes the engine refuses to guess — they read — and per-90 values use RELIABLE minutes only; estimated and unavailable matches are excluded and reported.']
  ];

  var QUICK_ANSWERS = [
    {
      q: 'Where do my sessions save?',
      a: 'Saved sessions are .json files you choose — the season view is built from them, so back them up. Autosave and your squad live in the app-data folder (autosave.json, squad.json).'
    },
    {
      q: 'How do I export the season CSV?',
      a: 'Season view → Export CSV. The 79-column export is per player per match plus a SEASON_SUMMARY row per player; every column is documented in docs/export-data-dictionary.md.'
    },
    {
      q: 'How do I generate the coach report?',
      a: 'Season view → Coach report. The report renders into a self-contained HTML file and opens in your browser — Ctrl+P there is the PDF step (the A4 print layout is built in).'
    },
    {
      q: 'The installer shows a security warning — is that expected?',
      a: 'Yes — the installer is unsigned: SmartScreen\'s "More info → Run anyway" is the expected first-run path until code-signing lands.'
    },
    {
      q: 'Where is the full handbook?',
      a: 'docs/ANALYST-GUIDE.md — the written workflow handbook this reference summarizes.'
    }
  ];

  // ---- public builders -------------------------------------------------------

  function buildHelpSections(catalog, tagCore, opts) {
    var defaultSet = normDefaultSet(opts && opts.defaultLabels);
    var derived = buildCatalogRows(catalog, tagCore, defaultSet);
    return {
      meta: {
        spec: SPEC,
        version: VERSION,
        tags: derived.rows.length,
        customTags: derived.customTags
      },
      sections: [
        {
          id: 'tag-catalog',
          title: 'Tag catalog',
          intro: 'Derived live from the tagger\'s own tag set — subtypes and qualifier groups are single-select; the Key column works on the keyboard and in K1 as the action step.',
          headers: ['Tag', 'Key', 'Subtypes', 'Qualifier groups', 'Notes'],
          rows: derived.rows
        },
        {
          id: 'hotkey-grammar',
          title: 'K1 hotkey grammar (optional, OFF by default)',
          lines: GRAMMAR_LINES
        },
        {
          id: 'data-legend',
          title: 'Honest-data legend',
          rows: LEGEND_ROWS
        },
        {
          id: 'quick-answers',
          title: 'Quick answers',
          items: QUICK_ANSWERS
        }
      ]
    };
  }

  // ---- the mandatory drift check ---------------------------------------------
  //
  // Re-validates built sections against the LIVE catalog + TagCore and
  // returns every disagreement as an identifiable string (empty = clean).
  // Kinds: catalog-section / catalog-added / catalog-removed / catalog-changed
  // / catalog-order / outcome-note / r1-law / outcome-vocabulary.

  function collectCatalogLaws(catalog, tagCore) {
    var drift = [];
    (Array.isArray(catalog) ? catalog : []).forEach(function (t) {
      if (!t || !isNonEmptyString(t.label)) return;
      var gs = Array.isArray(t.qualifierGroups) ? t.qualifierGroups : [];
      var isR1 = !!(tagCore && tagCore.OUTCOME_DISPLAY && tagCore.OUTCOME_DISPLAY[t.label]);
      gs.forEach(function (g) {
        if (!g || g.name !== OUTCOME_GROUP_NAME) return;
        if (isR1) {
          drift.push('r1-law: ' + t.label + ' carries an Outcome qualifier group (outcome is a first-class field, never a qualifier)');
        } else {
          var got = (Array.isArray(g.options) ? g.options : []).slice().sort();
          var want = CANONICAL_OUTCOME_OPTIONS.slice().sort();
          if (JSON.stringify(got) !== JSON.stringify(want)) {
            drift.push('outcome-vocabulary: ' + t.label + ' Outcome options are not the canonical Successful/Unsuccessful pair the analytics reads');
          }
        }
      });
    });
    return drift;
  }

  function checkDrift(sections, catalog, tagCore, opts) {
    if (!Array.isArray(sections)) return ['catalog-section: sections is not an array'];
    var catSection = null;
    for (var i = 0; i < sections.length; i++) {
      if (sections[i] && sections[i].id === 'tag-catalog') { catSection = sections[i]; break; }
    }
    if (!catSection) return ['catalog-section: the tag-catalog section is missing'];

    var defaultSet = normDefaultSet(opts && opts.defaultLabels);
    var built = buildCatalogRows(catalog, tagCore, defaultSet);

    var drift = [];
    var builtByLabel = {};
    built.rows.forEach(function (r) { builtByLabel[r.label] = r; });
    var sectionRows = Array.isArray(catSection.rows) ? catSection.rows : [];
    var sectionByLabel = {};
    sectionRows.forEach(function (r) { if (r && isNonEmptyString(r.label)) sectionByLabel[r.label] = r; });

    Object.keys(sectionByLabel).forEach(function (label) {
      if (!builtByLabel[label]) drift.push('catalog-removed: ' + label);
    });
    Object.keys(builtByLabel).forEach(function (label) {
      if (!sectionByLabel[label]) drift.push('catalog-added: ' + label);
    });

    function isOutcomeNote(n) {
      return String(n).indexOf(OUTCOME_NOTE_PREFIX) === 0;
    }

    Object.keys(builtByLabel).forEach(function (label) {
      var b = builtByLabel[label];
      var s = sectionByLabel[label];
      if (!s) return;
      if (b.key !== s.key) drift.push('catalog-changed: ' + label + ' (key)');
      if (b.subtypes !== s.subtypes) drift.push('catalog-changed: ' + label + ' (subtypes)');
      if (b.qualifiers !== s.qualifiers) drift.push('catalog-changed: ' + label + ' (qualifiers)');
      if (!!b.custom !== !!s.custom) drift.push('catalog-changed: ' + label + ' (custom)');

      var bShape = b.notes.filter(function (n) { return !isOutcomeNote(n); });
      var sShape = (Array.isArray(s.notes) ? s.notes : []).filter(function (n) { return !isOutcomeNote(n); });
      if (JSON.stringify(bShape) !== JSON.stringify(sShape)) {
        drift.push('catalog-changed: ' + label + ' (notes)');
      }
      var sOutcome = (Array.isArray(s.notes) ? s.notes : []).filter(isOutcomeNote)[0] || null;
      var bOutcome = outcomeNote(tagCore, label);
      if ((bOutcome || null) !== (sOutcome || null)) {
        drift.push('outcome-note: ' + label + ' outcome vocabulary disagrees with the live TagCore');
      }
    });

    var builtLabels = built.rows.map(function (r) { return r.label; });
    var sectionLabels = sectionRows.map(function (r) { return r && isNonEmptyString(r.label) ? r.label : null; });
    if (JSON.stringify(builtLabels) !== JSON.stringify(sectionLabels)) {
      var sameSet = builtLabels.length === sectionLabels.length &&
        builtLabels.slice().sort().join('|') === sectionLabels.slice().sort().join('|');
      if (sameSet) drift.push('catalog-order: rows no longer follow catalog order');
    }

    return drift.concat(collectCatalogLaws(catalog, tagCore));
  }

  return {
    SPEC: SPEC,
    VERSION: VERSION,
    buildHelpSections: buildHelpSections,
    checkDrift: checkDrift
  };
});
