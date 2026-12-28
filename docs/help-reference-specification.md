# Analyst Help-Reference Specification (W3-a — wave-3 opener)

Spec id: **PitchLog-HELP-REFERENCE-v1.0**. Status: builder stage of the W3-a register row
("the app explains itself" era) — a PURE reference module. The renderer/index.html/README
hooks are a SEPARATE architect stage and are deliberately NOT in this scope.

## 1. Problem

The analyst-facing knowledge (the tag catalog, the K1 hotkey grammar, the honest-data
legend, the day-to-day quick answers) lives in `docs/ANALYST-GUIDE.md` and the README —
files the app does not ship. An analyst at the pitch cannot consult them. W3-a turns that
knowledge into structured data the app can render anywhere, in one pure module, with the
catalog part derived at runtime so it can never drift from what the tagger actually uses.

## 2. Scope and the single-source-of-truth correction (recorded, not silent)

The register staging note said the catalog is "derived from window.TagCore". Recon found
the catalog's actual home: the **renderer's working tag array** (the `tags` literal and its
user-editable library state in `src/renderer.js`) — `src/tag-core.js` owns the outcome
vocabulary (`OUTCOME_APPLICABLE` / `OUTCOME_DISPLAY`), the tag-button size registry
(`TAG_SIZES`) and the tag model helpers, but NOT the default catalog. Duplicating the
catalog into TagCore or into this module would create exactly the second source of truth
the house laws forbid, and the builder stage must not touch `renderer.js`.

The binding contract is therefore:

- `buildHelpSections(catalog, tagCore)` derives the **tag catalog section at runtime from
  the `catalog` argument** — the SAME array object the tagger uses (in the later architect
  hook: the renderer's live working array, custom tags included). The module NEVER
  hand-copies tag content; with an empty catalog the section is honestly empty.
- `tagCore` (the `window.TagCore` / `module.exports` object) is the second input. The
  module reads TagCore-owned facts at runtime (R1 outcome vocabulary) and surfaces them
  as row notes — never re-states them from memory.
- `checkDrift(sections, catalog, tagCore)` re-validates built sections against the LIVE
  inputs and returns every disagreement as a plain string. This is the mandatory drift
  check the register staged: built-then-changed data (a catalog edit, a future TagCore
  vocabulary amendment) yields non-empty drift, pinned by the suite with deliberately
  drifted fixtures.

## 3. Module surface

- File: `src/help-reference.js` — UMD exactly in the `src/shot-map.js` pattern:
  `window.HelpRef` in the renderer, `module.exports` in Node (battery).
- PURE: no DOM, no `document`, no renderer state, no capture-path changes, no new
  metrics, no I/O, deterministic (two calls with the same inputs deep-equal; no
  timestamps, no randomness).
- Exports:
  - `SPEC` (`PitchLog-HELP-REFERENCE-v1.0`), `VERSION` (`1.0.0`).
  - `buildHelpSections(catalog, tagCore)` → `{ meta, sections }`, `meta` carrying the spec
    id, version and the derived counts (`tags`, `customTags`); `sections` in fixed order:
    1. `tag-catalog` — one row per catalog tag IN CATALOG ORDER (never sorted): `label`,
       `key` (the keyboard key or `—`), `subtypes` (joined or `—`), `qualifiers` (each
       group as `Name (A / B / C)`, joined by `; `, or `—`), `notes` — the shape words
       (`End point`, `Interval`, `Substitution`) plus, for every R1 outcome-applicable
       label, the TagCore-derived outcome vocabulary note. A `custom` flag rides on any
       tag that is not one of the canonical defaults.
    2. `hotkey-grammar` — the K1 summary lines (grammar, digit cap, single-select
       last-press-wins, auto-commit on full groups, Enter early-commit, Backspace ladder,
       Esc / 3-second idle cancel, shirt-number lookup with plain-language not-found and
       ambiguity errors, F9 toggle OFF by default, digits-stop-firing-tags while ON, Sub
       has no hotkey), sourced from `docs/hotkey-tagging-specification.md`.
    3. `data-legend` — `[R]` RECORDED, `[D]` DERIVED, `[U]`/`—` UNAVAILABLE, the minutes
       quality states RELIABLE / ESTIMATED / UNAVAILABLE with one-line meanings (the
       player-season law: never official minutes; per-90 from RELIABLE minutes only).
    4. `quick-answers` — where sessions save (`.json` files you choose; the season is
       built from them — back them up), autosave + squad live in the app-data folder,
       the season CSV export (Season view → Export CSV, the 79-column contract documented
       in `docs/export-data-dictionary.md`), the coach report (Season view → Coach report
       → opens in the browser → Ctrl+P is the PDF step), and the unsigned-installer
       SmartScreen note (More info → Run anyway).
  - `checkDrift(sections, catalog, tagCore)` → string array (empty = clean):
    - catalog drift — labels added/removed/renamed; key, subtype or qualifier-group
      (name + options) changes; shape-word changes.
    - TagCore drift — the outcome note of an R1 label disagreeing with the live
      `OUTCOME_DISPLAY`; an R1 label carrying an `Outcome` qualifier group (the R1 law:
      outcome is a first-class field, never a qualifier); any `Outcome` qualifier group
      whose options are not exactly the canonical `Successful`/`Unsuccessful` pair the
      analytics reads.

## 4. House laws

- **Single source of truth**: catalog content is consumed from the passed catalog at
  runtime; TagCore vocabulary is consumed from the passed TagCore at runtime. The module
  owns only presentation formatting and the static reference text (grammar, legend,
  quick answers), which the suite pins line-by-line.
- **Reference-only**: no metrics are computed here, no capture behavior changes, no
  renderer/index.html/README edits in this stage — `index.html` does NOT load the module,
  so no script-chain pin can trip.
- **Honest presentation**: unavailable things render `—`, never 0; a custom tag is
  labelled as custom, never folded into the canonical list.
- **Battery law**: this stage grows the battery by EXACTLY ONE suite (62 → 63). No other
  suite is amended without a NAMED pin record in the PR body.

## 5. Suite contract (`tests/help-reference-check.js`)

RED-first, then green; `node tests/help-reference-check.js` from the repo root; ok()/eq()
counters with explicit process exit; hand-computed oracles only.

- UMD guards: loads under plain `require()` AND attaches `window.HelpRef` when evaluated
  under jsdom; source-level no-DOM guard.
- Catalog derivation oracles over a fixture carrying every shape variant (keyed, keyless,
  subtypes, multi qualifier groups, end-point, interval, substitution, custom): every tag
  present in catalog order with exact subtypes/groups/keys, `—` presentation, nothing
  extra, empty-catalog honesty.
- TagCore consumption oracles: outcome notes byte-equal to the passed `OUTCOME_DISPLAY`
  rendering; a non-R1 label never gains an outcome note.
- Drift oracles: clean fixture → `[]`; each drifted mutation (option rename, subtype add,
  tag remove/add, key change, R1 label given an `Outcome` group, `Outcome` options
  corrupted, outcome display edited) → non-empty, each tagged with an identifiable
  drift kind.
- Content pins: grammar lines, legend rows, quick-answer texts (pinned fragments only —
  the exact wording lives in the module, the pins lock the substance).
- Determinism: two `buildHelpSections` calls JSON-equal.
