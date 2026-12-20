# Minutes Export & NC-13 Reconciliation Specification (W2-d)

Spec id: **PitchLog-MINUTES-EXPORT-v1.0**. Status: architect stage under register row `W2-d` ("NC-13 minutes/per-90 model — new engine + Sub/FT conventions — owner product call").

## 1. Discovery that reshaped this increment

The register row predated the PSD work: **the minutes/per-90 model ALREADY EXISTS** inside `src/player-season.js` — `computeMinutes(ctx, participation, playerId)` derives tiered minutes (RELIABLE / ESTIMATED / UNAVAILABLE, with reason codes, on-pitch intervals and the `MINUTES_STANDARDS.basis` ruling) from Sub events, red cards (SENT_OFF off-markers) and the FT marker; `PER90_KEYS` + the season `minutes` and `per90` blocks already ship in the player-season JSON export. The metric specification's §1.7 ruling and the M-G1 limitation ("no minutes … per-90 not computable") are **stale relative to that implementation** — they predate the PSD.

Building the register row's "new engine" would have DUPLICATED this derivation. Per the house rule (one derivation per metric — the D3/W2-a/W2-b pattern), the honest increment is:

1. **Export the existing machinery** — the season CSV gains `minutes` (73 → 74 columns); the player-season JSON already carries the full tiered block.
2. **Reconcile the stale rulings** — dated NC-13 amendment notes in `metric-specification.md` (§1.7 ruling, M-G1 limitation, the NOT-CURRENTLY-COMPUTABLE list) recording that minutes are derived and exported, with the PSD's quality gating as the authority.
3. **No duplicate engine** — `src/minutes-engine.js` is explicitly NOT shipped; `computeMinutes` stays the single derivation inside `player-season.js`.

## 2. Product decision (architect defaults, vetoable)

1. **Per-match CSV cell**: the record's tracked `minutes.value` (1-dp, null when UNAVAILABLE — the existing null discipline; never fabricated).
2. **Season CSV cell**: pooled tracked minutes = (reliableSeconds + estimatedSeconds) / 60, 1-dp. UNAVAILABLE matches contribute nothing (they are untracked, not zero).
3. **Per-90 stays gated exactly as the PSD gates it** (RELIABLE seconds only) — this increment changes no derivation, adds no columns beyond `minutes`, and does not widen the per-90 key set.

## 3. Surfaces

- `src/season-csv.js`: header `minutes` (74th column); per-match row pushes `fmt1(rec.minutes.value)`; season row pushes `fmt1((p.minutes.reliableSeconds + p.minutes.estimatedSeconds) / 60)`.
- `docs/export-data-dictionary.md`: `minutes` row after `counter_presses`.
- `docs/player-season-data-specification.md` §8.2: columns list + a one-sentence provenance note (PSD computeMinutes).
- `docs/metric-specification.md`: three dated NC-13 amendment notes (§1.7, M-G1, the §7 list).

## 4. Prohibitions

1. No second minutes derivation anywhere; no refactor of `computeMinutes` inside this increment.
2. No schema bump (derived from existing fields; the ladder stays at v8).
3. No fabricated minutes: UNAVAILABLE → empty cell.

## 5. Acceptance

1. Rewritten `tests/minutes-engine-tests.js` (W2D series): discovery pins (the machinery exists and is unique), CSV pins (both row paths, 1-dp, null discipline), docs pins, spec id.
2. Full battery green (51 → 52 suites) with the mechanical CSV-width amendments (73 → 74).
3. Live QA: a session with subs → season export shows the `minutes` column with sensible values.
