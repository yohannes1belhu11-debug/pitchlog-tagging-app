# PitchLog — Pass End-Location Specification (Stage 8)

**Document ID:** PitchLog-PASS-ENDLOCATION-SPEC-v1.0
**Status:** APPROVED FOR BUILD — owner decision 2026-12-08 ("let's go with 2" — Pass
end-location fields, NC-6/7/8, selected from the architect's Stage 8 candidate menu).
**Authority:** source code of the MatchTag application at commit `868cc44` (working
tree clean). Files inspected: `src/renderer.js`, `src/main.js`, `src/preload.js`,
`src/index.html`, `src/analytics.js`, `src/season-csv.js`, `src/integrity.js`,
`docs/metric-specification.md` (V5.0), `docs/export-data-dictionary.md`,
`docs/spatial-heatmap-specification.md`, `docs/save-flow-specification.md`,
`docs/match-analysis-dashboard-specification.md` (V6.0).
**Scope:** adds one optional event field (`endLocation`), one optional tag-capability
flag (`endPoint`), a new deterministic measured-metrics engine module, the session
schema v5 additive migration, CSV export tail columns, and an honest Analytics-tab
display. Does NOT change the tag taxonomy, the subtype axis, the qualifier system,
or any frozen/protected file.

---

## 1. Problem statement (the NC record, verbatim)

From `docs/metric-specification.md` §7:

> **NC-6 Final Third Entries.** Why: an entry is a boundary-crossing of the ball's
> position; PitchLog stores at most one optional point per event and no consecutive
> ball position. Needed: ball-position timeline or pass end-locations. Later:
> feasible with pass end-location fields (also unlocks NC-8/NC-9 partially).
>
> **NC-7 Switches of play.** Why: needs pass start and end positions with lateral
> displacement. Needed: pass end-location. Later: same as NC-6.
>
> **NC-8 Progressive distance / line-breaking passes.** Why: pass end location and
> opponent block positions are absent; the `Progressive` subtype is an analyst
> judgment, not a measured displacement. Needed: pass end-locations (progressive
> distance); opponent line data (line-breaks). Later: progressive distance feasible
> with end-locations; line-breaks additionally need opponent structure data (hard).

And the catalog limitation (metric spec, M-B5–B8 note): *"direction and range are
collapsed onto one exclusive axis — a long pass cannot also be counted progressive
(source structure, §1.3); 'progressive' is the analyst's judgment (no end-location
validation — NC-8)."*

**Stage 8 ruling on the "two qualifier groups" recommendation:** it is superseded,
not implemented. The measured family (§3) makes "long and progressive" representable
as measurement; the analyst `subtype` axis (metric spec §1.3) is left byte-untouched,
and the M-B5–B8 limitation note remains accurate for subtype-based metrics.

## 2. Owner decision record

- 2026-12-08 — the architect's menu offered: (1) tagging qualifiers, (2) pass
  end-location fields NC-6/7/8, (3) relatedEventId linkage, (4) multi-angle sync.
- The owner selected **(2)**. Stage 8 is opened. Phases A–D (§14) are authorized to
  proceed under the standing builder/architect workflow after this spec commit.

## 3. The measured family (definitions — the core of this spec)

**Universe (P2 honesty):** every metric below counts **tagged events that carry BOTH
a valid start `location` AND a valid `endLocation`**. The engine is label-agnostic:
it never filters by tag label. What the analyst chooses to locate is a tagging
behavior; what the engine computes is a property of located events. A per-label
breakdown table is always rendered alongside every count.

**Coordinate law (T2, reused verbatim):** x = 0 is our goal line, x = 1 the
opponent's; y = 0 is the Left channel edge. The same absolute frame applies to
opponent events. No new spatial methodology is invented (RF-N): the zone model is
the existing fixed 3×3 — `THIRDS = ['Defensive third', 'Middle third',
'Attacking third']`, `CHANNELS = ['Left channel', 'Central channel', 'Right
channel']`, zone key `THIRDS[ti] + ' · ' + CHANNELS[ci]` with
`ti = min(2, max(0, floor(x*3)))`, `ci = min(2, max(0, floor(y*3)))`, and the
explicit `'Unlocated'` bucket for missing points. `x` and `y` are fractions of
pitch length/width.

**Validity:** a point is valid iff it is an object with `x` and `y` both finite
numbers (they need not be inside [0,1]; out-of-range points are counted in the
envelope's `outOfRange` field and excluded from zone rules but INCLUDED in
displacement arithmetic — no silent clipping on stored data).

### 3.1 Progressive passes (measured) — unlocks NC-8 (distance half)

- `dx = endLocation.x − location.x` (raw values, no rounding before comparison).
- For events with `side === 'for'`: counts when `dx ≥ PROGRESSIVE_MIN_DX`
  (movement toward the opponent's goal).
- For events with `side === 'against'`: counts when `dx ≤ −PROGRESSIVE_MIN_DX`
  (movement toward our goal — their attacking direction under T2).
- `side === null` events are counted in a separate `unattributed` bucket; they are
  never silently folded into either side.
- `PROGRESSIVE_MIN_DX = 0.25` (a gain of at least 25% of pitch length toward the
  target goal). Boundary is inclusive (`≥`).
- Line-breaking passes remain NOT-COMPUTABLE (NC-8's second half): no opponent
  structure data exists and none is invented here.

### 3.2 Switches of play (measured) — unlocks NC-7

- `startChannel = CHANNELS[ci(location)]`, `endChannel = CHANNELS[ci(endLocation)]`.
- Counts when the start and end channels are exactly **Left and Right** (in either
  order). Left↔Central, Central↔Right, and Central↔Central are NOT switches.
- Side-agnostic; per-side breakdown still rendered (`for` / `against` /
  unattributed).

### 3.3 Final-third entries (via pass) — unlocks NC-6

- For `side === 'for'`: counts when the start third is NOT `Attacking third` and
  the end third IS `Attacking third`.
- For `side === 'against'`: counts when the start third is NOT `Defensive third`
  and the end third IS `Defensive third` (their final third, in the absolute frame).
- `side === null` events cannot be classified and land in `unattributed`.
- Honest naming (binding): the metric is rendered **exactly** as
  **"Final-Third Entries (via pass)"** — never the bare "Final Third Entries".
  Dribbles/carries are not tagged events; claiming them would violate P2/P10.
  This does not displace the existing honest substitute "Final-Third Tagged
  Events" (metric spec §11), which measures presence, not crossing; the two are
  different constructs (P3) and are never summed.

### 3.4 Completeness envelopes (P4 — on every output, no exceptions)

Every metric object carries: `{ value, num, den, excluded: { noStart, noEnd,
outOfRange, invalid }, unattributed }` where `den` = events with a valid start
point, `num` = the qualifying subset, and `excluded` counts the reasons the rest
were not candidates (missing start, missing end, out-of-range points, invalid
shapes). A rendered section MUST show the completeness line, e.g.:
`Measured on N of M tagged events (both a start and an end location)`. If `den`
is 0 the metric renders "n/a" (P5 — null, never 0).

**Prohibited derived statistics in v1:** no averages/means/medians of distance, no
percentages of displacement, no composite index, no per-match trend — counts and
their envelopes only (P7; keeps the oracle surface hand-checkable per P9).

## 4. Schema amendment — `endLocation` and schema v5

- `buildEventBase` (renderer.js) gains one field, immediately after
  `location: null`: **`endLocation: null`**. Same shape as `location`:
  `{ x: number, y: number }` or `null`. At most one end point per event; never a
  list; never free-form text.
- `CURRENT_SCHEMA_VERSION` (main.js): **4 → 5**. The migration chain comment gains:
  *v4 → v5 (Stage 8): add the optional `endLocation` field to every event (null
  default). A stored value is accepted only if it is an object with finite numeric
  `x` and `y`; anything else (wrong shape, non-numeric, string-encoded, array) is
  migrated to `null`. Migration NEVER infers an end location from `location`,
  qualifiers, or any other field, and never alters any other event field.*
- The v0→v1 unknown-key preservation (main.js "Preserve any other fields…") and
  the renderer's spread-load already keep unknown fields — v5 must not weaken
  either. Files from a NEWER schema version still throw the existing
  "saved by a newer version" error, unchanged.
- Old sessions (v0–v4) load unchanged: every migrated event simply has
  `endLocation: null` — every Stage 8 metric renders its envelope honestly on
  such data (num 0, den 0 → "n/a" with the completeness line).

## 5. Tag capability flag — `endPoint`

- Tag objects (the tag library) gain one optional boolean: **`endPoint: true`**
  marks a tag as end-point capable. Absent/false = exactly today's behavior
  (R2-E Phase 1 pattern: optional field, `normalizeTagFields` coerces to an
  explicit boolean; the shortcut fields `key`/`mods` remain excluded from any
  normalization and are never silently mutated).
- `label` remains the identity of the tag system — **no tag IDs** are introduced.
- Defaults gain `endPoint: true` on exactly: **Pass, Key Pass, Cross**.
  `DEFAULT_TAGS_PRISTINE` is re-derived from the amended defaults (one extra key
  per amended object; no structural change).
- The tag editor (Add/Edit New Tag) gains an "End-point tagging" checkbox that
  writes `endPoint` on the stored tag. Custom tags can therefore be end-point
  capable without touching code.
- **P6 amendment (2027-01-01, owner live-QA report — "just a dot"): loaded
  libraries regain the flag.** The v5 authorization above was wired for
  defaults and the tag editor only — a tag library *saved before Stage 8*
  (the persistent `tags.json`, a session's embedded library, or an autosave
  payload) loads without the flag on `Pass`/`Key Pass`/`Cross`, so the Start/End
  chips never appear and every located event is a single dot. The migration
  machinery therefore gains `upgradeTagsV5` (session-schema.js, the
  v5-era taxonomy step, one law with the v6/v7/v8 precedent): every tag
  labelled exactly **Pass, Key Pass, or Cross** whose `endPoint` key is
  **absent** gains `endPoint: true`. Absence is the only restored shape —
  an explicit `endPoint: false` survives (a deliberate hand opt-out is
  never overridden; the editor's uncheck path deletes the key, which is
  indistinguishable from never-had and is restored). Idempotent, pure,
  additive-only; no other label is touched (Shot/Goal stay origin-only by
  design — the outcome subtype is a shot's end). Wired at the v4→v5
  migration step and at the three renderer sites where tags become the
  working set (startup library load, session load, autosave recovery) —
  the renderer sites run it unconditionally-idempotently so v5+ files
  saved by intermediate builds from old working sets also regain the flag
  (the migration early-returns identity on current-version files, the
  MG7 law). Pinned by the EP section of `tests/pass-endlocation-ui-check.js`
  (RED-first: 28 honest failures on the pre-fix tree, the two standing-law
  pins EP16/EP19 excepted).

## 6. UI law — where the end point is set

**Principle: the tag click path stays synchronous.** The event is created exactly
as today (`handleTagPress` → `logEvent` → push, sort, `lastLoggedEventId`,
`openDetailPanel`, `markAutosaveDirty`). The end point is set AFTERWARDS on the
existing event, like the start location is today. No async step is inserted
between click and finalization; autosave, undo, interval toggling, and
`sequenceId` stamping paths are untouched.

- **Detail panel (primary surface):** when the panel's tag has `endPoint: true`,
  the pitch block gains an explicit mode: **"Start point"** (default — today's
  click-to-set behavior, unchanged) and **"End point"** (the next pitch click
  sets `endLocation` via the SAME letterbox-aware `pitchPointFromClick` mapping —
  no second mapping methodology), plus **"Clear end"** (sets `endLocation: null`).
  A small legend shows which point each click will set. If an event already
  carries an `endLocation`, the end controls are shown **even when the tag lacks
  the flag** (existing data must never become uneditable).
- **Rendering:** the panel pitch draws the start dot (existing style), the end
  dot (a visually distinct style, e.g. hollow), and a thin connecting segment —
  the segment makes the measured displacement visible at a glance.
- **Floating pitch dock:** gains the same Start/End mode toggle for
  `lastLoggedEventId`, mirroring its existing start-point rule ("Tag an event
  first" otherwise).
- **Touchline pitch:** unchanged in v1 (start-point only). This limitation is
  stated in the UI legend and in the README refresh — it is honest, not hidden.
- Autosave: setting/clearing an end point calls `markAutosaveDirty()` like every
  mutation. `hasAutosavableWork` needs no change (the event already exists).

## 7. Engine module — `src/pass-endlocation.js`

- New UMD module: `window.PassEndEngine` / Node `module.exports`. Script tag in
  `src/index.html` AFTER `analytics.js`, BEFORE `renderer.js`, with a comment in
  the established style.
- API: `computePassEndMetrics(events)` → the deterministic envelope described in
  §3: the three metric families, each with `excluded`/`unattributed`/`num`/`den`,
  a per-label breakdown for each family, per-side breakdowns, the global
  completeness figures (both-located share), and an echo of the constants and the
  T2 orientation string (mirroring `analytics.js`'s self-describing
  `params`/`orientation` pattern).
- **Purity:** the input events array is never mutated (asserted by deep-compare in
  the engine tests). **Determinism (P1):** same input → byte-identical output;
  double-run equality asserted in tests. No wall-clock, no iteration-order
  dependence (canonical label ordering: first-appearance order of the input, as
  the engine must not re-sort user data).
- **`src/analytics.js` is NOT modified** (frozen engine; the sanctioned-exception
  precedent exists but nothing here needs it). The zone literals inside
  `pass-endlocation.js` are a byte-identical copy of the analytics/render arrays,
  and a test pins all nine zone strings as fixtures.

## 8. Honest naming (binding on every rendered string)

- **"Progressive Passes (measured)"** — never bare "Progressive Passes" next to
  subtype counts without the word "measured"; the analyst-judgment subtype and
  this metric are different constructs and are never summed.
- **"Switches of Play (measured)"**.
- **"Final-Third Entries (via pass)"** — never the bare "Final Third Entries".
- Completeness line on every section (§3.4). "n/a" per P5. No causal or
  evaluative language anywhere in the rendered output.
- **Forbidden-name grep** (house pattern): the UI-check suite greps the rendered
  HTML for the forbidden bare forms and fails on any hit.

## 9. Export delta — tail-append only, dictionary same-commit

Column order in every existing CSV is frozen. New columns are appended after the
final existing column; nothing is reordered, renamed, or removed.

- **match-events** (after `outcome`): `end_location_zone` (`'Third · Channel'` or
  empty for unlocated/unset — derived, 3-decimal coordinate inputs), then
  `end_location_x` (0–1 scale, 3 decimals), `end_location_y` (0–1 scale,
  3 decimals).
- **match-events-full-analysis** (mirroring its X/Y/Zone/Third/Channel pattern,
  0–100 scale): `End X`, `End Y`, `End Pitch Zone`, `End Third`, `End Channel`.
- **season-events**: the same three tail columns as match-events
  (`end_location_zone`, `end_location_x`, `end_location_y`).
- **`docs/export-data-dictionary.md`** is updated IN THE SAME COMMIT as the
  builder change — the regression harness validates every dictionary block
  against the real export builders, so the document cannot drift from the
  implementation. Empty-cell semantics follow the dictionary's existing
  `empty:` convention ("unlocated events" / "when not set").

## 10. Season integration — `src/season-csv.js`

`season-player` appends four tail columns, computed by reusing
`window.PassEndEngine` (never a second implementation):
`passes_with_end_location` (completeness denominator), `progressive_passes`
(side-aware rule for that player's passes), `switches_of_play`,
`final_third_entries` (via pass). Pooling follows the engine's pooled-count
semantics; percentages remain forbidden in v1 (§3.4).

## 11. Display — Analytics tab

A new read-only section **"Pass End-Location (measured)"** in the Analytics tab
(renderer builds the HTML; the engine computes everything — renderers never
compute statistics). Scope is the whole match and is labeled as such ("Whole
match — use the CSVs for filtered views"). It renders: the three metric blocks
with envelopes and per-side/per-label tables, the global completeness line, and
the constants echo (`dx ≥ 0.25 …`, T2 orientation). No modification of the
Match-Analysis dashboard, the spatial section, or the PDF export (M4 artifact).

## 12. Compatibility summary

| Surface | Change | Risk containment |
| --- | --- | --- |
| Event objects | one additive field, null default | v0→v1 unknown-key preserve; spread-load |
| Session files | `__schemaVersion` 5, additive migration | newer-file throw unchanged; v0–v4 all load |
| Tag objects | one optional boolean flag | absent = old behavior; no tag IDs |
| Tag click path | unchanged (synchronous) | autosave/undo/sequence untouched |
| Existing CSVs | tail-append columns only | order frozen; dictionary same-commit |
| Frozen/protected files | `analytics.js` untouched; `main.js`/`preload.js`/`roster.js` touched ONLY where schema migration requires (main.js) | standing freeze law |
| Pre-existing test suites | unmodified | battery 40 → 42 |

## 13. Testing strategy (RED-first)

1. **`tests/pass-endlocation-tests.js`** — engine oracles, hand-computed, exact
   expected values:
   - the nine zone strings as pinned fixtures (byte-exact, middle dot);
   - `zoneKey` boundaries with safe inputs (e.g. x = 0.9/0.5/0.1);
   - progressive boundary: dx = 0.25 counts (inclusive), 0.2499 does not;
     `against`-side sign rule; unattributed bucket;
   - switch truth table: L→R yes, R→L yes, L→C no, C→C no;
   - final-third rule for both sides, incl. start == end third (no) and
     start Unlocated (excluded, counted in `excluded.noStart`);
   - out-of-range points: counted in `excluded.outOfRange`, included in
     displacement arithmetic, excluded from zone rules;
   - invalid shapes → `excluded.invalid` + migration-to-null contract;
   - purity (deep-compare before/after) and determinism (double-run).
2. **`tests/pass-endlocation-ui-check.js`** — jsdom/static, following the
   established harness patterns (stub `window.matchtag` where needed):
   - `normalizeTagFields` endpoint coercion (truthy/absent/garbage);
   - defaults: Pass/Key Pass/Cross carry `endPoint: true`, others absent;
   - `buildEventBase` contains `endLocation: null` (static source check);
   - migration v5: v4 payload round-trip; non-conforming endLocation → null;
     unknown keys still preserved; newer-version still throws;
   - CSV header literals end with the new tail columns, and the dictionary
     blocks validate against the builders (r2b pattern);
   - season-player tail columns present and engine-derived;
   - panel/dock mode wiring (static) + honest empty states;
   - forbidden-name grep clean (§8).
3. Both suites are written FIRST against a stub and shown failing RED with the
   expected failure names, then GREEN (house law).
4. **Battery:** all pre-existing suites pass unmodified; the battery goes
   **40 → 42**. PUSH-GATE runs before every push.

## 14. Build phases (milestones)

- **PHASE A — engine:** `src/pass-endlocation.js` + index.html script tag. No UI,
  no schema change. Battery still 40/40.
- **PHASE B — tests RED→GREEN:** the two new suites per §13.
- **PHASE C — integration:** schema v5 (main.js) + `buildEventBase`;
  `normalizeTagFields` + defaults + tag-editor checkbox; detail-panel and dock
  end-point modes; the three CSV tail-appends + dictionary same-commit;
  season-player columns; Analytics-tab section. Battery 42/42.
- **PHASE D — housekeeping + checkpoint:** README refresh (the stale
  "Known limits of this v1" list — auto-stats and pitch-zone claims are shipped
  reality; document the touchline end-point limitation) + `package.json`
  version 0.1.0 → 0.2.0; worklog entry in the same commit; checkpoint
  `pitchlog-pass-endlocation-v1`.
- Commit + push at EVERY phase (PUSH-GATE); work only in the persistent repo
  path — never in a non-persistent workspace (2026-12-08 loss forensics).

## 15. Prohibitions

No modification of `src/analytics.js` (frozen) or of any pre-existing test suite;
no second spatial methodology (zone literals, T2, and the letterbox mapping are
reused verbatim); no free-form coordinates, ball-position timeline, or positional
tracking; no line-breaking metrics (opponent structure data does not exist —
NC-8's second half stays NOT-COMPUTABLE); no subtype or qualifier taxonomy change;
no new tag IDs; no label-based filtering inside the engine; no means/averages/
ratios of displacement in v1; no composite indices (P7); no AI anywhere; no
silent zero-fill of missing points (envelopes only, P4); no bare metric names
(§8); no reorder/renaming of existing CSV columns; no session-metadata or T6
density field (separate candidate); no changes to the Match-Analysis dashboard,
the PDF export, the touchline pitch, or the detached window.

## 16. Acceptance criteria

1. All checks in `tests/pass-endlocation-tests.js` and
   `tests/pass-endlocation-ui-check.js` pass (hand-computed oracles, exact
   expected values).
2. All pre-existing suites pass **unmodified**; battery 42/42 at the final build
   commit; PUSH-GATE green at every push.
3. `src/analytics.js`, the subtype machinery, the qualifier system, and the
   taxonomy are byte-unchanged; the only authorized `main.js` delta is the
   schema-v5 migration + `CURRENT_SCHEMA_VERSION`.
4. Determinism: double-run byte-identical; purity: input never mutated
   (deep-compare asserted).
5. Every rendered metric shows its completeness envelope; forbidden-name grep
   clean.
6. A v4 session file loads, gains `endLocation: null` everywhere, and every
   Stage 8 metric renders honestly "n/a"-with-envelope on it; unknown keys
   survive a load→save round-trip.
7. `docs/export-data-dictionary.md`, the README, and this document's
   implementation status are updated in the same commits as the code they
   describe.
8. This document is the single source of truth for the pass end-location layer;
   the metric spec's V6.0 cross-note (§17) points here.

## 17. Metric-specification cross-note (applied with this commit)

`docs/metric-specification.md` gains a header note in the established pattern:

> **V6.0 note (2026-12-08):** §7 NC-6/NC-7/NC-8 gain the Stage 8 application
> clause (pass end-location fields — schema v5 `endLocation` — specified in
> `docs/pass-endlocation-specification.md`: measured progressive distance
> (dx ≥ 0.25 toward the target goal), switches of play by channel pair, and
> final-third entries via pass). The NOT-COMPUTABLE status of NC-6/7/8 lifts at
> that specification's implementation commit, not by this note; until then §7
> and Appendix A remain accurate. The §1.3 subtype axis is untouched — the
> M-B5–B8 limitation note stands for subtype-based metrics. No other section
> changes.

with the inline clause `**Stage 8 application (V6.0):** …` appended after the
NC-8 entry in §7.

## 18. Phase A amendment (V1.1, 2026-12-08) — script-chain pin delta

**Discovery.** At Phase A the §7 script tag (required by this spec) broke two
pre-existing load-order pins: `tests/matchday-squad-ui-check.js` MS-W1 pins
the ENTIRE `src/index.html` script chain by exact array equality, and
`tests/recent-form-ui-check.js` RFU-2d pins indices 0–3. Phase A's §14
assumption ("Battery still 40/40") was therefore **falsified by reality** —
no `index.html` position satisfies MS-W1, and only positions after index 3
satisfy RFU-2d. A full sweep of the battery found no other script-chain pins
(the remaining suites merely boot the real page, which the side-effect-free
module does not disturb).

**Ruling** (F1 precedent: a spec clause falsified by reality is amended, not
worked around):

1. **Placement** — the §7 tag goes between `recent-form.js` and
   `season-csv.js`: it satisfies §7 (after `analytics.js`, before
   `renderer.js`), leaves RFU-2d green UNMODIFIED (indices 0–3 intact), and
   puts the engine ahead of its Phase C consumer (`season-csv.js`
   season-player columns read `window.PassEndEngine`).
2. **MS-W1 one-line delta** — the expected chain array gains
   `'pass-endlocation.js'` between `recent-form.js` and `season-csv.js`, with
   the delta commented at the check. This is the ONLY pre-existing-suite
   delta authorized in Stage 8; the check's behavior is otherwise unchanged
   and no oracle is weakened (a structural inventory tracking an
   owner-authorized structural change).
3. §15's "no modification of any pre-existing test suite" and §16.2's
   "unmodified" are amended by this section to the extent of (2) exactly —
   every other prohibition stands byte-for-byte.

## 19. Phase B amendment (V1.1) — sequencing ruling + column-width pin deltas

**Sequencing.** §13.3's "both suites RED first" collides with the PUSH-GATE
law (a push with any red suite is blocked) and §13.4's battery rule: the UI
suite's subjects (§4–§11) do not exist until Phase C. Ruling, per the
recent-form precedent (Phase B = ENGINE subset): the engine suite is
RED-demonstrated against a stub and GREEN within Phase B (62/62); the UI
suite is authored IN FULL at Phase B as the reviewable work plan, demonstrated
RED against the pre-Phase-C tree (20 passed / 35 failed — every failure names
a §4–§11 deliverable), and enters the battery (renamed to
`tests/pass-endlocation-ui-check.js`) as Phase C's FIRST act. It is committed
at Phase B as `tests/pass-endlocation-ui-check.js.pending-phase-c` (the
runner's `.js` filter excludes it; the gate stays green).

**Column-width pin deltas** (discovered by the Phase B sweep — the §9/§10
tail-appends break hardcoded widths the same way §7's script tag broke
MS-W1; ALL of the following one-line deltas are authorized, in the same
commit as the columns they track):

1. `tests/r1-outcome-check.js` (full-analysis width 36 → 41; the
   `endsWith('Event Outcome')` tail pin → `endsWith('End Channel')`; the
   every-row width 36 → 41).
2. `tests/r2a-export-check.js` F4b (full-analysis 36 → 41, startsWith
   prefix pin KEPT), F9b + the row-width check (season-player 63 → 67),
   header-comment 63 → 67.
3. `tests/r2b-data-quality-check.js` F14 (season-player 63 → 67), F16
   (full-analysis 36 → 41, startsWith prefix pin KEPT).
4. `tests/season-csv-check.js` SC-T2.2/SC-T2.3/SC-T2.6/SC-T4.2 (spec +
   module + header + row counts 63 → 67; SC-T2.1/SC-T2.4/SC-T2.5/SC-T14.7
   stay green via the same-commit PSD §8.2 list update and the module
   COLUMNS update).
5. **Doc deltas required by the same law:** the season-player column list in
   `docs/player-season-data-specification.md` §8.2 gains the four Stage 8
   columns in order (plus the IMPLEMENTATION STATUS delta marker);
   `docs/export-data-dictionary.md` gains the tail columns for match-events,
   match-events-full-analysis, season-events, and season-player (r2b's
   D-law validates blocks against real builders, so these CANNOT drift).
6. **Schema-version pins** (discovered at the Phase C battery run — the
   Phase B sweep covered CSV widths but not version stamps):
   `tests/autosave-safety-check.js` AS-S16 (CURRENT_SCHEMA_VERSION 4 → 5);
   `tests/integrity-harness.js` — nine save/load/migration version pins
   (new-session stamp, overwrite stamp, R2-C-2 .bak recovery, FIX 3
   migration, autosave validity + read, loadSession migration, the
   R2-C-3 "newer than current" probe — moved 5 → 6 because v5 is now
   CURRENT — and the valid-autosave read) 4 → 5 with the same
   authorized-bump rule the R1 v4 stamp established;
   `tests/roster-persistence-main-check.js` — six version pins
   (R3-14d1, R3-13a2, R3-13a5, R3-13b2, R3-14a1, R3-14a4) 4 → 5;
   `tests/r1-outcome-check.js` A1/A3/A10/A11/A12 (same class: version
   pin, migration stamp, forward-version probe 5 → 6, chain target,
   idempotent-current-version).
7. **Payload-shape diff pins:** `tests/f2-f3-fix-check.js` F2-2c/F2-2h —
   the authorized-additive-field whitelist grows by `endLocation: null`
   (stripped beside `outcome: null` before the old-vs-new comparison, and
   pinned to be exactly the schema-v5 default).
8. **Header-tail/width pins round 2** (found by the Phase C battery):
   `tests/matchday-sim.js` — the three S13 audit widths (std 19 → 22,
   full 36 → 41, season-events 20 → 23) and the CSV-STD-5 exact-header
   pin (gains the tail); `tests/r2a-export-check.js` — the STD_HEADER
   constant (F3b) gains the tail; `tests/r2b-data-quality-check.js` —
   the STD20 constant + F3/F4 (season-events 20 → 23) and the F14/F16
   widths already listed above; `tests/r1-outcome-check.js` — C20/C21
   (outcome cell read by index 19 instead of `.pop()`, header tail pin)
   and C-S5 (the two event-level headers now end with the tail).
9. **Pins round 3** (found at the Phase C+D push gate — the pre-push
   battery caught the last three): `tests/tag-set-completeness-check.js`
   TS-S3 (the F1.5 flatness pin's exact-shape regex gains the authorized
   optional `, endPoint: true` on Cross/Key Pass — spec §5; the other
   nine entries stay bare and the no-rich-fields rule is untouched),
   TS-S14; `tests/tag-library-main-check.js` TL-M5f;
   `tests/touchline-autosave-telemetry-check.js` TS-S19 (both v4 → 5
   version pins, same authorized-bump rule).
10. No other pre-existing suite pins a CSV width, header tail, schema
   version, or event-payload shape (swept at Phase B, Phase C, and at the
   push gate; every battery failure was traced to a listed pin and fixed
   as a named, commented delta).

No other pre-existing suite pins a CSV width or header tail (swept:
grep for width/tail pins across `tests/`).

---

*End of `PitchLog-PASS-ENDLOCATION-SPEC-v1.0`.*
