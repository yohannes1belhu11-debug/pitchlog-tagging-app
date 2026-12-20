# Own-Goal Flag Specification (W2-c — NC-14, schema v7)

Spec id: **PitchLog-OWN-GOAL-v1.0**. Status: architect stage, dispatched under the register row `W2-c` — the third
wave-2 increment, built entirely on the W2-a machinery
(PitchLog-SESSION-SCHEMA-v1.0): one taxonomy row, one migration step, and the
D3-pattern metric surfaces. The owner's "own-goal flag" pick from the wave-2
menu.

## 1. Problem

The metric specification (§NC-14) records that the goal representation is
team-only: an own goal is logged as a Goal event for the BENEFITING team per
protocol T3, so own goals cannot be separated from regular goals. The spec
deferred the fix as "an own-goal qualifier on Goal … trivial taxonomy
addition". This task schedules exactly that.

## 2. Product decision (architect default, vetoable)

- `Goal` gains the single-select qualifier group `Own goal: {Yes}`.
- A **single-option group** is deliberate: absence of the qualifier means the
  goal is a regular attributed goal — there is no third state to model, so a
  `No` option would only add tagging noise. Analysts click `Yes` only when the
  goal is an own goal; every pre-v7 goal simply stays unqualified (NOT the
  duel-style "unknown" bucket — see §4: T3 semantics are unchanged, so the
  unflagged goals are fully accounted for, not unknown).
- Score protocol **T3 is UNCHANGED**: only attributed Goal events change the
  score, own goals stay logged for the benefiting team. The flag is metadata
  that makes them distinguishable; it never alters scoring. The T3/NC-14
  entries get dated amendment notes, not rewrites.

## 3. Definitions

- **Own goal**: a Goal event whose `qualifiers['Own goal'] === 'Yes'`. Stored
  exactly like every other qualifier value (single-select chip group; never a
  new top-level event field).
- **Schema v7**: `__schemaVersion === 7` in every persisted payload. v6 → v7
  is additive-only on the embedded tag library (§4); events are never touched
  (a historical Goal event's qualifiers are not read or rewritten — the R1
  law carries through).

## 4. Migration law (v6 → v7)

Identical to the v5 → v6 law (PitchLog-SESSION-SCHEMA-v1.0 §4) with `Goal` in
place of `Chance`:

1. Tags only. Events NEVER touched.
2. Rule: every usable tag labelled exactly `Goal` whose `qualifierGroups`
   contain no group named `Own goal` gains
   `{ name: 'Own goal', options: ['Yes'] }` appended AFTER its existing groups
   (Goal already carries `Body part`; the new group lands last). Other labels
   — including `Chance` — are never modified by the v7 rule.
3. Preservation: unknown tag fields pass through verbatim; the input is never
   mutated (purity law).
4. Idempotence: re-running is a no-op; `null`/absent tags pass through.
5. Newer-than-current files still throw (`fileVersion > 7`).

## 5. Surfaces (all reuse the W2-a machinery — spec PitchLog-SESSION-SCHEMA-v1.0)

### 5.1 src/session-schema.js

- `SESSION_SCHEMA_VERSION` 6 → **7** (single authority; main.js's alias and
  the shim's stamping follow automatically — zero edits there).
- Private shared `applyGroup(tags, label, group)` extracted from the v6 rule;
  `upgradeTagsV6` becomes a thin wrapper delegating to it (PINNED BEHAVIOR
  UNCHANGED — the W2A suite must stay green without edits), and new
  `upgradeTagsV7(tags)` applies BOTH authorized rules in version order
  (Chance/Size, then Goal/Own goal) — idempotent, so a v6 library gains only
  the Goal group while a v5 library gains both.
- The ladder gains the v6 → v7 step calling `upgradeTagsV7`.

### 5.2 src/renderer.js

- Default `Goal` tag gains `Own goal: {Yes}` appended after `Body part`.
- `loadTagLibraryAtStartup` applies the taxonomy upgrade in sequence:
  `upgradeTagsV6(...)` then `upgradeTagsV7(...)` (both idempotent; the W2A
  suite's library-load pin stays valid verbatim, and the W2C suite pins the
  second call).

### 5.3 Metric surfaces (D3 pattern, mirrors W2-a)

- `src/analytics.js`: new pure export `countOwnGoals(events)` →
  `{ total: n, perPlayer: { [raw ev.playerId]: count } }` (single
  implementation; only Goal events with `qualifiers['Own goal'] === 'Yes'`;
  `isGoal` is NOT required — the qualifier is the source of truth). The team
  counters gain `ownGoals` beside `goals` (via `hasQual(r, 'Own goal', 'Yes')`
  inside the existing `r.isGoal` branch), and the envelope gains `ownGoals`.
- `src/analytics-view.js`: one row — `['Own goals', …]` — directly after the
  existing Goals row.
- `src/player-season.js`: `ownGoalsFor(session)` reuses
  `window.AnalyticsEngine.countOwnGoals` (`bigChancesFor` pattern);
  `ownGoals` joins `COUNT_KEYS` (season totals + averages flow automatically).
- `src/season-csv.js`: header gains `own_goals` (after `big_chances`); both
  row paths gain the cell (per-match `rec.metrics.ownGoals`; SEASON_SUMMARY
  `p.totals.ownGoals`) — 71 → 72 columns.

### 5.4 Docs

- `docs/export-data-dictionary.md` + `docs/player-season-data-specification.md`
  §8.2 gain the `own_goals` row/column (71 → 72).
- `docs/metric-specification.md`: dated amendment notes on NC-14 and T3
  (§2 — T3 semantics unchanged; NC-14 now computable).

## 6. Prohibitions

1. No event fields added; no scoring behavior changed (T3 untouched in code).
2. No second implementation of the count outside `analytics.js`.
3. `upgradeTagsV6` observable behavior must stay byte-identical (the W2A
   suite passes WITHOUT amendment — the shared `applyGroup` refactor is
   behavior-preserving).
4. No editor/UX beyond the existing qualifier chip machinery.

## 7. Acceptance

1. New suite `tests/own-goal-flag-tests.js` (W2C series): §4 laws on real
   fixtures (v6 → v7, v5 → v7 full walk, idempotence, purity, Chance
   untouched by the v7 rule, Goal group order), `countOwnGoals` oracles, and
   source pins for every §5 wiring point.
2. Full battery green (49 → 50 suites) before PR. The W2A suite must pass
   UNAMENDED (§6.3) — only its renderer library-load pin continues to hold
   verbatim because the call sequence keeps `upgradeTagsV6` present.
3. Pin deltas expected: season-csv width pins 71 → 72 (duel-metrics-tests CS1
   gains a legal state, r2a/r2b/season-csv-check/r2b D6/CX11 widths, PSD +
   dictionary docs) — the W2-a amendment pattern repeats mechanically.
4. Live-app QA (owner or delegated): Goal events offer the `Own goal: Yes`
   chip; an own goal surfaces in the analytics row and the `own_goals`
   column; score behavior unchanged.

## 8. Out of scope (deliberate)

- W2-b (Press `Context` group) — the last wave-2 row, next increment.
- Score-panel changes of any kind (T3 code untouched).
- Retroactive own-goal classification of historical goals (impossible by §4).
