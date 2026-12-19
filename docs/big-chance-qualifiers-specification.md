# Big-Chance Qualifiers Specification (W2-a — NC-5, schema v6)

Status: architect stage, dispatched under the register row `W2-a` (serialized anchor of
wave-2; W2-b counter-press and W2-c own-goal reuse this machinery). Product decisions that
the register left as "owner product call" are made here as **architect defaults** and are
vetoable at PR review.

## 1. Problem

The metric specification (§NC-5) records that one flat `Chance` label covers both "big
chance" and "chance created"; the two notions cannot be separated, so big chances are
NOT COMPUTABLE (metric-specification.md §NC-5, §15 entry 4). The spec explicitly
deferred the fix as a taxonomy change ("trivially feasible … a new qualifier group"),
which this task now schedules.

The same machinery (a qualifier group on a DEFAULT tag + a save-migration that upgrades
old sessions) is the shared anchor for the remaining wave-2 rows:

- W2-b (NC-9): `Context: {Set press, Counter-press, Rest-defence}` group on `Press`
  (metric-specification.md §8.5 Option A).
- W2-c (NC-14): own-goal qualifier on `Goal` + score-protocol T3 note.

Each becomes a one-row taxonomy change plus a one-step migration once W2-a lands.

## 2. Product decision (architect default, vetoable)

- `Chance` gains the single-select qualifier group `Size: {Big, Regular}`.
- NC-5's alternative `Perspective: For/Against` group is **rejected as redundant**: every
  event already carries `team: 'our' | 'opponent' | null` from the tag panel's
  Our Team / Opponent toggle; a second perspective field would double-book the same fact.
  "Chances created" therefore stays the existing Chance count (per team / per player);
  "big chances" is the new `Size === 'Big'` subset.
- Only `Chance` is touched in this increment. `Shot` deliberately does NOT get the group:
  the metric spec defines big chances on the Chance construct (§NC-5), and Shot already
  carries `Situation` — grafting size onto both tags doubles the tagging burden with no
  metric gain. Revisit only if the owner asks.

## 3. Definitions

- **Size group**: `{ name: 'Size', options: ['Big', 'Regular'] }`, single-select, stored
  in `event.qualifiers.Size` exactly like every other qualifier group (never a new
  top-level event field — the outcome/endLocation fields are first-class for historical
  reasons; qualifiers are the sanctioned home for taxonomy).
- **Big chance**: a Chance event whose `qualifiers.Size === 'Big'`. Historical events
  (saved before this change) have no `Size` value — they are **unknown**, mirroring the
  duel-outcome "unknown" bucket; they count in the Chance columns but never in
  `big_chances`.
- **Schema v6**: `__schemaVersion === 6` in every persisted payload (session file,
  autosave payload, browser localStorage autosave, session downloads). v5 → v6 is
  additive-only: see §4.

## 4. Migration law (v5 → v6)

1. **Scope**: the payload's embedded `tags` array only. Events are NEVER touched (a
   historical Chance event's `qualifiers` are not read, rewritten, or inferred — same law
   as v3→v4's "never infers outcome from history").
2. **Rule**: for each usable tag (object with a non-empty string label) whose label is
   exactly `'Chance'` and whose `qualifierGroups` (if any) contain no group named
   `'Size'`, append `{ name: 'Size', options: ['Big', 'Regular'] }`. A custom tag the
   owner named `Chance` gets the group too — the analytics read `label === 'Chance'`, so
   consistency wins; other labels are never modified.
3. **Preservation**: every other field of every tag passes through verbatim (same
   preserve-unknown-fields philosophy as v1–v5). The input array/object is never mutated
   (purity law, per tag-core).
4. **Idempotence**: running the migration on a v6 payload is a no-op; a payload with no
   Chance tags passes through unchanged; `null`/absent `tags` passes through unchanged.
5. **Newer-than-current files still throw** (`fileVersion > 6`), unchanged from v5
   behavior.

## 5. Surfaces

### 5.1 New module `src/session-schema.js` (the machinery)

Pure UMD (`window.SessionSchema` in the renderer, `module.exports` in Node — same
wrapper as analytics.js), loaded in index.html immediately after `tag-core.js` and
before every consumer (browser-shim, renderer):

- `SESSION_SCHEMA_VERSION` (6).
- `migrateSessionData(data)` — the session migration ladder **moved verbatim from
  src/main.js** (v0→v1 … v4→v5 steps, byte-identical logic) plus the new v5→v6 step
  (§4). main.js keeps the file-reading layer and delegates; browser-shim.js calls it on
  the localStorage autosave path, closing the gap where web restores skipped every
  migration.
- `upgradeTagsV6(tags)` — the §4 taxonomy step as a standalone pure function (used by
  the ladder and by the renderer's global-library load).

### 5.2 src/main.js (delegation only)

- The ladder body moves out; `migrateSessionData` becomes a pass-through to the shared
  module. `CURRENT_SCHEMA_VERSION` becomes an alias of `SESSION_SCHEMA_VERSION` (the
  save handler keeps stamping it; the squad version check keeps working — its "reject
  newer" comparison is insensitive to 5→6).

### 5.3 src/browser-shim.js (web persistence closes the gap)

- `autosaveRead`: the parsed payload is passed through `SessionSchema.migrateSessionData`
  before returning (corrupted payload stays "absent" — the existing try/parse guard).
- `autosaveWrite` / `autosaveFlushSync` / `saveSession`: the payload is shallow-copied
  and stamped `__schemaVersion: SESSION_SCHEMA_VERSION` before persisting (the caller's
  object is never mutated — it holds live `tags`/`events` references). Session restore
  in the browser stays unavailable (`loadSession` → null), unchanged.

### 5.4 src/renderer.js (taxonomy + library upgrade)

- Default `Chance` tag gains the Size group (§2) — `DEFAULT_TAGS_PRISTINE` derives from
  the literal, so the pristine clone follows automatically.
- `loadTagLibraryAtStartup`: after the existing `normalizeTagFields` sanitization, the
  loaded library array is passed through `SessionSchema.upgradeTagsV6` — an existing
  machine's flat-Chance library is upgraded additively at boot (and persists upgraded on
  the next tag op per the standing R2-E rulings). Loaded SESSION libraries are
  authoritative by design and get the group through the v6 migration path instead; the
  belt-and-braces upgrade call there is unnecessary and is not added.

### 5.5 Metric surfaces (mirrors the D3 pattern, no second implementation)

- `src/analytics.js`: new pure export `countBigChances(events)` →
  `{ total: n, perPlayer: { [raw ev.playerId]: count } }` (deterministic; only Chance
  events with `qualifiers.Size === 'Big'`; player attribution = raw `ev.playerId`,
  the same identity the PS core uses). The T1 team aggregates gain `bigChances` beside
  the existing `chances`.
- `src/analytics-view.js`: one row — `['Big chances', T1.our.bigChances.value,
  T1.opponent.bigChances.value]` — directly after the existing Chances row.
- `src/player-season.js`: `bigChancesFor(session)` reuses `window.AnalyticsEngine.countBigChances`
  (one call per session, `duelMetricsFor` pattern — never a second implementation);
  records carry `metrics.bigChances` for the player (0 when unattributed/unknown).
- `src/season-csv.js`: header gains `big_chances` (after `duel_success_pct`); the cell
  reads `rec.metrics.bigChances` with the D3 null discipline (engine absent → empty cell).

## 6. Prohibitions

1. No event fields are added, no event data rewritten, no sizes inferred from history.
2. No second implementation of the count outside `analytics.js`.
3. No schema-version stamping outside the shared module's constant (single authority).
4. The ladder move must be verbatim: no "improvements" to v0–v5 steps while moving.
5. No editor/UX beyond what the existing qualifier chip machinery already renders (the
   Size group appears in the detail panel and custom-tag editor automatically).

## 7. Acceptance

1. New suite `tests/big-chance-qualifiers-tests.js` (W2A series): §4 laws unit-tested on
   real fixtures (v0 and v5 payloads → v6, idempotence, custom Chance, non-Chance
   untouched, events untouched, unknown-field preservation, newer-version throw);
   `countBigChances` determinism/attribution; source pins for every §5 wiring point.
2. Full battery green (48 → 49 suites) before PR.
3. MS-W1 chain pin (matchday-squad-ui-check.js) and the browser-boot BOOT_ORDER pin gain
   the one-line `session-schema` insertion, per the pass-endlocation-specification.md §
   pin-delta authorization pattern.
4. Live-app QA (owner or delegated): old session/autosave restores still boot; tagging a
   Chance offers Size chips; a Size=Big chance surfaces in the analytics row and
   `big_chances` column.

## 8. Out of scope (deliberate)

- W2-b Press Context and W2-c Goal own-goal groups (next increments — one row + one
  migration step each, on this machinery).
- Retroactive Size inference for historical Chance events (impossible by §4 law 1).
- metric-specification.md full rewrite (owner's own revision; only a dated NC-5/§1.5
  amendment note is added by this task).
