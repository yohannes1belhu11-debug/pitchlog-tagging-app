# Press Context Specification (W2-b — NC-9, schema v8)

Spec id: **PitchLog-PRESS-CONTEXT-v1.0**. Status: architect stage, dispatched under the register row `W2-b` — the last wave-2 increment, built entirely on the W2-a/W2-c machinery (PitchLog-SESSION-SCHEMA-v1.0, PitchLog-OWN-GOAL-v1.0): one taxonomy row, one migration step, D3-pattern metric surfaces.

## 1. Problem

Metric specification §NC-9 asks for counter-pressing success vs total press opportunities. The spec's "why" already established that the denominator (opponent possession receptions under pressable conditions) does not exist, and the accepted **Option A** was recorded in the register: give `Press` a `Context` qualifier so at least the pressing CONTEXT becomes taggable — above all, counter-presses become a countable class instead of being indistinguishable from any other press.

## 2. Product decision (architect default, vetoable)

- `Press` gains the single-select qualifier group `Context: {Set press, Counter-press, Rest-defence}` — the three standard pressing phases. Unlike the W2-c own-goal flag (single-option), analysts SHOULD classify each press, so the group carries all three options.
- **NC-9's ratio stays deferred**: with contexts taggable, the numerator (counter-presses) and a crude proxy denominator (total presses) both become countable, but the true opportunity denominator still does not exist — this spec adds NO ratio, per the original P10 rejection. Dated NC-9 amendment note says exactly this.
- No score-protocol impact (Press never touched scoring; T1 semantics unchanged: Press = pressing team).

## 3. Definitions

- **Counter-press**: a Press event whose `qualifiers['Context'] === 'Counter-press'`. Stored exactly like every other qualifier value (single-select chip group; never a new top-level event field).
- **Schema v8**: `__schemaVersion === 8`. v7 → v8 is additive-only on the embedded tag library (§4); events are never touched (historical Press events simply have no Context value — the analytics "unknown" bucket).

## 4. Migration law (v7 → v8)

Identical to the v6 → v7 law with `Press` in place of `Goal`: tags only; every usable tag labelled exactly `Press` whose `qualifierGroups` contain no group named `Context` gains `{ name: 'Context', options: ['Set press', 'Counter-press', 'Rest-defence'] }`; preservation of unknown fields; purity; idempotence; newer-than-current (`> 8`) still throws.

## 5. Surfaces (all reuse the established machinery)

### 5.1 src/session-schema.js

- `SESSION_SCHEMA_VERSION` 7 → **8** (single authority; main.js alias + shim stamping follow automatically — zero edits there).
- New `upgradeTagsV8(tags)` applying ALL authorized rules in version order (Chance/Size, Goal/Own goal, Press/Context) — idempotent subsumption chain; `upgradeTagsV7` behavior stays byte-identical (the W2C suite's laws pass unamended; only its ladder-version assertions ride the constant, as in W2-c).
- The ladder gains the v7 → v8 step calling `upgradeTagsV8`.

### 5.2 src/renderer.js

- Default `Press` tag gains the `Context` group (it is flat today — this becomes its first `qualifierGroups`).
- `loadTagLibraryAtStartup` applies the upgrade chain in sequence: `upgradeTagsV6(...)` → `upgradeTagsV7(...)` → `upgradeTagsV8(...)`.

### 5.3 Metric surfaces (D3 pattern, mirrors W2-a/W2-c)

- `src/analytics.js`: new pure export `countCounterPresses(events)` → `{ total, perPlayer }` (single implementation; only Press events with `Context === 'Counter-press'`). T1 gains `counterPresses` beside `presses` inside the existing `case 'Press'` branch (`hasQual(r, 'Context', 'Counter-press')`), and the envelope gains it.
- `src/analytics-view.js`: one row — `['Counter-presses', …]` — directly after the existing Presses row.
- `src/player-season.js`: `counterPressesFor(session)` reuses `window.AnalyticsEngine.countCounterPresses`; `counterPresses` joins `COUNT_KEYS`.
- `src/season-csv.js`: header gains `counter_presses` (after `own_goals`); both row paths gain the cell — 72 → 73 columns.

### 5.4 Docs

- `docs/export-data-dictionary.md` + `docs/player-season-data-specification.md` §8.2 gain the `counter_presses` row/column (72 → 73).
- `docs/metric-specification.md`: dated NC-9 amendment note (§2 — contexts taggable; ratio still deferred with the reason).

## 6. Prohibitions

1. No event fields added; no scoring or T1 team-semantics changes.
2. No second implementation of the count outside `analytics.js`.
3. `upgradeTagsV6`/`upgradeTagsV7` observable behavior must stay byte-identical (the W2A/W2C behavior laws pass UNAMENDED).
4. No editor/UX beyond the existing qualifier chip machinery; no ratio metric added.

## 7. Acceptance

1. New suite `tests/press-context-tests.js` (W2B series): §4 laws on real fixtures, `countCounterPresses` oracles, and source pins for every §5 wiring point.
2. Full battery green (50 → 51 suites). W2A/W2C behavior laws pass unamended; only ladder-version assertions and width pins amend.
3. Pin deltas expected: the mechanical repeat (v7→v8, 72→73 columns, refusal probes, ladder-home conditions, CS1 gains a legal 73-column state, CX11 endsWith +counter_presses).
4. Live-app QA (owner or delegated): a Press event offers the Context chips; a Counter-press surfaces in the analytics row and the `counter_presses` column.

## 8. Out of scope (deliberate)

- Press-success ratios of any kind (P10 rejection stands until opportunity segmentation exists).
- Score-protocol changes (none apply).
- Retroactive context classification of historical presses (impossible by §4).
