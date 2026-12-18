# Duel Outcome Metrics Specification (D3)

**PitchLog-DUEL-METRICS-SPEC-v1.0** — Stage 9, task D3 (NC-11 completion).
Module: `src/duel-metrics.js` (`window.DuelMetrics` / `module.exports`). Suite:
`tests/duel-metrics-tests.js`. Patch proposal for the architect:
`PATCH-PROPOSAL-D3.md` (repo root). Written by builder D3; the CSV hook, the
player-season aggregation hook and the suite-pin deltas are the architect's.

---

## 1. Problem

The metric specification records, verbatim (docs/metric-specification.md §7):

> **NC-11 Duel wins / duel losses / duel success %.** Why: `Duel` is a flat tag with no outcome. Needed: a subtype (`Won`/`Lost`) or outcome qualifier on Duel. Later: trivial taxonomy addition (recommended §14); not in this spec.

**R1 staleness note.** NC-11 predates the R1 round (schema v4). Its premise —
"no outcome field" — is now stale on the data half: the session schema carries
a first-class optional `outcome` field (`"SUCCESS" | "FAILURE" | null`), exposed
only for `OUTCOME_APPLICABLE = ['Duel', 'Press', 'Turnover', 'Cross']`
(`src/renderer.js`, `OUTCOME_APPLICABLE` symbol; the event-field contract is
`docs/DATABASE_SCHEMA.md` §2: "outcome — SUCCESS|FAILURE — only for
OUTCOME_APPLICABLE labels (Duel, Press, Turnover, Cross; R1 schema v4)").
What remains missing — and what this task delivers — is the computed METRICS:
nothing computed won/lost/success %, and no CSV column reported them. The
taxonomy half of NC-11 (a `Won`/`Lost` subtype or qualifier) is superseded by
the first-class outcome field: no taxonomy change is needed or made. The
metric specification's M-C6 limitation line ("**no outcome field — duel
wins/losses are NOT COMPUTABLE** (§7 NC-11); protocol T7 recommends tagging
the duel for the player engaged; team semantics per T1 (team of the tagged
player)") stays true about the *specification document* until the owner
revises it; this spec documents the delta and the owner's register records
the closure. Nothing here edits docs/metric-specification.md — that document
is not owned by D3.

House laws binding this module (docs/metric-specification.md):

- **P10 — No invented data:** only the event's own `label`, `outcome`, `side`
  and `playerId` fields are read; nothing is imputed from `team`, qualifiers,
  or context; no estimates, no extrapolation (NC-13 per-90 stays NOT
  COMPUTABLE and is not faked — §7).
- **P4 — Completeness reporting:** every optional-field metric ships with its
  completeness envelope (§4 here); missing data is an exclusion bucket, never
  a silent re-classification.
- **P5 — Null vs zero:** a ratio with denominator 0 is `null` (rendered
  "n/a"), never a fabricated `0%`. Zero is reserved for a genuine count of
  zero wins among measured duels.
- **P1 — Deterministic + pure; P9 — auditability:** every number below is
  recomputable by hand from the event list, and the suite does exactly that.

## 2. Definitions

**Universe.** An event is in the duel universe iff it is a plain object whose
`label` is the exact string `'Duel'` (metric spec M-C6: *Source Events:
`E.label='Duel'`*; definition quote: *"Duel events (contested situation
between players of opposite teams)"*). Exact string equality only — no
normalization, no lowercase folding. `Press`, `Turnover` and `Cross` events
also carry outcomes (they are OUTCOME_APPLICABLE) but they are **NOT duels**;
their outcomes are invisible to this engine (they belong to their own future
metric tasks). Non-object entries and non-Duel labels are outside the
universe; they are auditable via `envelope.inputEvents` and are never counted
as exclusions — an exclusion is a duel that could not be measured, not a
non-duel.

**Won / Lost semantics (whose success?).** A duel counts as **won** iff its
`outcome` is the exact string `'SUCCESS'`, **lost** iff the exact string
`'FAILURE'`. The semantics follow the tagging model: the analyst tags the
duel *for* the player engaged and marks whether that player's action
succeeded. This is exactly the persisted semantics of the R1 capture UI —
`OUTCOME_DISPLAY` (src/renderer.js) renders for Duel: `SUCCESS → 'Won'`,
`FAILURE → 'Lost'` — and only the canonical `SUCCESS`/`FAILURE` strings are
ever persisted. So: `won` = "the tagged player's duel succeeded", `lost` =
"the tagged player's duel failed", on either side. The per-side blocks keep
the two universes separate — duels tagged on the opponent's actions
(`side === 'against'`) count in `sides.against`, never mixed into ours —
while the aggregate pools both sides' SUCCESS/FAILURE counts verbatim.

**Protocol reference (T7-style, quoted).** The metric specification's
protocol discipline that this metric depends on, quoted from
docs/metric-specification.md §8.4 ("Tagging protocol T7 (pressing)"):

> For pressing metrics to be comparable, the operator commits to:
> 1. one `Press` event per press attempt by our player (team = our);
> 2. one `Press Win` event when the pressing situation is judged won (never instead of a Press, but alongside it — X4 flags violations);
> 3. `Recovery`/`Interception` tagged when possession is actually regained (independent of Press Win);
> 4. `Turnover` tagged with team = the team that lost the ball.

For duels the governing line is M-C6's limitation (quoted in §1):
*"protocol T7 recommends tagging the duel for the player engaged; team
semantics per T1 (team of the tagged player)."* The duel protocol this metric
assumes is therefore:

1. one `Duel` event per contested situation, tagged **for the player
   engaged** (`playerId` = that player);
2. the event's `outcome` marks whether *that player's* action succeeded
   (`SUCCESS`) or failed (`FAILURE`);
3. `side` follows the event's team semantics (T1): our player engaged →
   `for`, opponent player engaged → `against`;
4. like Press Win, a duel outcome is the **analyst's judgement**, not a
   proven fact — the engine counts judgements and never infers outcomes from
   anything else (P10, P8: protocol dependence documented, not hidden).

**Player attribution.** A duel is attributable to a player iff
`typeof e.playerId === 'string' && e.playerId !== ''`. No coercion, no
lookup, no guessing: a numeric, object, empty-string, null or absent
`playerId` is not an attribution. Per-player rows track every duel carrying
that playerId (measured or not) and accumulate won/lost only on measured
duels, pooling both sides (T7 point 1 makes a player's duels `for`-side in
disciplined data; the pooling is what the data honestly supports and is
reported as one envelope per player).

**Side discipline.** `side` is used verbatim only when it is the exact string
`'for'` or `'against'`; anything else (null, undefined, `'FOR'`, `'ours'`,
junk) lands in the `unattributed` block. Side is never derived from `team`
(the renderer maps `team` → `side` at tag time; re-deriving it here would be
a second classification rule and would guess).

## 3. Formulas

Module surface (`src/duel-metrics.js`, UMD — window global `DuelMetrics` +
`module.exports`; exports exactly `computeDuelMetrics`, `VERSION` `'1.0.0'`,
`SPEC` `'PitchLog-DUEL-METRICS-SPEC-v1.0'`):

```
computeDuelMetrics(events, options) → {
  spec, version, deterministic: true,
  params:   { duelLabel: 'Duel', outcomeValues: ['SUCCESS','FAILURE'], sides: [...] },
  aggregate: { tagged, withOutcome, won, lost, successPct },
  sides:     { for: block, against: block, unattributed: block },
  players:   [ { playerId, tagged, withOutcome, won, lost, successPct } ],
  exclusions:{ noPlayerId, noOutcome, invalidShape },
  envelope:  { measuredOn, tagged, inputEvents }
}
```

where a *block* is `{ tagged, withOutcome, won, lost, successPct }` and:

1. **Counts** (single pass, O(n + players)):
   - `tagged` = #{ events with `label === 'Duel'` } (exact).
   - A duel is *measured* iff `outcome === 'SUCCESS'` or `outcome === 'FAILURE'`
     (exact string equality — the only path into won/lost).
   - `won` = #{ measured duels with outcome `'SUCCESS'` };
     `lost` = #{ measured duels with outcome `'FAILURE'` }.
2. **Success percentage:**
   `successPct = 100 * won / withOutcome` — this exact expression, `null`
   when `withOutcome === 0` (P5). The engine returns the raw IEEE-754
   quotient; presentation layers apply the house 1-decimal half-up formatter
   (`roundHalfUp1`, the same convention as `pass_success_pct` in
   `src/season-csv.js`). Example: 2 won of 6 → `33.333333333333336` raw →
   `33.3` rendered. `0` is a genuine zero (zero wins among ≥1 measured
   duels); `null` is "not measurable" (no measured duels).
3. **Exclusions** (every excluded duel counted with its reason, never
   silently dropped, never guessed):
   - `noOutcome` — duel with `outcome` null, undefined or `''` (the
     absent-family; `''` is treated as absent because the schema type is
     `str|null` and no analyst gesture can produce a meaningful empty
     outcome).
   - `invalidShape` — duel with any other outcome value (unknown strings
     like `'WON'`, wrong case like `'success'`, numbers, objects): a shape
     violation, not an outcome.
   - `noPlayerId` — a *measured* duel whose `playerId` is not attributable
     (§2). It counts the duel at aggregate/side level AND as unattributed —
     team-level truth is not discarded just because player attribution is
     missing.
4. **Reconciliation law** (hand-checkable, pinned by the suite):
   `tagged = withOutcome + noOutcome + invalidShape` and
   `noPlayerId ≤ withOutcome`.
5. **Options** — documented and defaulted: `{ sides: ['for','against'] }`
   (default when options is null/absent). The option controls **block
   emission only**: `sides` emits the recognized request values in canonical
   order plus `unattributed` (always — side-null duels are never dropped or
   folded). Counting is byte-identical under any options; unrecognized
   strings in `options.sides` are ignored (no invented side classifications).
   `params.sides` echoes the effective recognized request.

## 4. Envelope law

`envelope = { measuredOn, tagged, inputEvents }` with
`measuredOn = aggregate.withOutcome` and `tagged = aggregate.tagged`.
Every rendered duel number must be able to print
**"Measured on N of M tagged duels"** (N = `measuredOn`, M = `tagged`) —
and season-player rows must be able to print it per player from the player
row's own `{ withOutcome, tagged }` pair. `inputEvents` (additive to the
packet minimum, documented here) is the number of entries in the input array,
so the non-duel remainder of the input stays auditable without being counted
anywhere else. Completeness discipline (P4): no duel is invisible — each one
is either measured (aggregate/side/player), excluded with a reason
(§3.3), or outside the universe by label (audited via `inputEvents`).

## 5. CSV delta (proposed — the architect applies)

The season-player CSV gains three tail columns: **67 → 70**, tail order
exactly `…,passes_with_end_location,progressive_passes,switches_of_play,final_third_entries,duels_won,duels_lost,duel_success_pct`
(appended AFTER the existing Stage 8 tail; no pre-existing column is renamed
or reordered). Semantics per player (player×match row: that match's slice;
SEASON_SUMMARY row: the season-pooled slice — never averages of per-match
percentages, per the engine's POOLED_PERCENTAGES law):

- `duels_won` — won, integer.
- `duels_lost` — lost, integer.
- `duel_success_pct` — successPct rendered with the house 1-decimal half-up
  formatter (`fmt1`/`roundHalfUp1`, the `pass_success_pct` convention), or
  **EMPTY** when the player has no outcome'd duel (successPct null).

Empty-value convention, quoted from docs/export-data-dictionary.md ("General
conventions"): *"Unavailable values (null / missing / non-applicable) are
**empty cells — never `0`, never invented text**. An empty numeric cell means
"unknown/not applicable", not zero."* This matches the packet's rendering
rule ("successPct only when the player has ≥1 outcome'd duel, else empty/null
marker consistent with the CSV's existing empty-value convention"). The three
cells are also EMPTY when the engine or the player's event slice is
unavailable (the Stage 8 `peCells` null-discipline pattern, never 0-filled).

Dictionary rows (drafted; architect applies — full JSON in
PATCH-PROPOSAL-D3.md §C):

```json
{ "name": "duels_won", "type": "int", "empty": "no tagged data / engine unavailable (never fabricated)", "notes": "D3 — Duel events with outcome SUCCESS for this player's slice; exact-string-equality counting" },
{ "name": "duels_lost", "type": "int", "empty": "no tagged data / engine unavailable (never fabricated)", "notes": "D3 — Duel events with outcome FAILURE for this player's slice" },
{ "name": "duel_success_pct", "type": "decimal", "empty": "no duel outcome data (successPct null — never a fabricated 0%)", "notes": "D3 — pooled %, 1 decimal — not an average of per-match %; measured on the slice's outcome'd duels" }
```

Width-table delta: the export table row for season-player must read 70 when
the hook lands (note: that table currently still says 63 on main even though
the live width is 67 — a pre-existing drift the architect should repair in
the same commit; the per-column JSON blocks are the validated truth and r2b's
D-law checks those against the real builders).

## 6. Integration points (exact anchors for the architect)

Anchors are by SYMBOL (the packet's line numbers may have drifted; verified
on main 5e0ae4b by grep — `OUTCOME_APPLICABLE` at src/renderer.js:146,
`buildEventBase` at src/renderer.js:2727, both current today):

1. **`src/player-season.js` — aggregation.**
   - The per-event counting switch containing `case 'Duel': bucket.duels++`
     (the `countBucket`-style switch over labels): add sibling counters
     `duelsWon` / `duelsLost` driven by `rec.outcome === 'SUCCESS'` /
     `rec.outcome === 'FAILURE'` on the SAME `case 'Duel'` arm — exact string
     equality, nothing else (an unknown outcome string must NOT silently
     count as either; the engine's exclusion discipline is the reference).
   - The per-match metrics assembly (`duels: m ? m.duels : 0` inside the
     playerMatchRecords construction): add `duelsWon`/`duelsLost` passthrough.
   - The season rollup `COUNT_KEYS` list (contains `'duels'`) and the
     `totals` accumulation: extend with `duelsWon`/`duelsLost`.
   - The pooled percentages block (`percentages = { passSuccess:
     sumEnvelopes(passEnvelopes), pressWinRatio: ratioEnv(totals.pressWins,
     totals.presses), … }`): add
     `duelSuccess: ratioEnv(totals.duelsWon, totals.duelsWon + totals.duelsLost)`
     — pooled numerator/denominator across matches first, never averaged
     per-match; null (rendered empty) when the denominator is 0 (P5).
   The exact proposed diff is PATCH-PROPOSAL-D3.md §A. Alternative
   (equally acceptable to this spec): the CSV layer computes the three cells
   directly from the slice via `window.DuelMetrics` (Stage 8 peCells
   pattern, §6.2), leaving player-season.js untouched — the architect picks
   ONE; this spec does not require both.
2. **`src/season-csv.js` — builder.**
   - The `COLUMNS` array: append `'duels_won', 'duels_lost', 'duel_success_pct'`
     after `'final_third_entries'` (67 → 70).
   - `matchRowCells` / `summaryRowCells`: the Stage 8 tail is currently
     `(peCells || ['','','',''])`; extend to a seven-cell tail
     (`peCells` + three duel cells, or a unified closure), EMPTY cells when
     the engine/slice is unavailable (null discipline, never 0-fill).
   - `buildSeasonPlayerCsv`: resolve the engine exactly like
     `window.PassEndEngine` is resolved today (window global first, then a
     `require('./duel-metrics.js')` fallback), and compute the three cells
     from the SAME per-player slice `eventsByPlayer[pid]` via
     `DuelMetrics.computeDuelMetrics(...)` — REUSE, never a second
     implementation (Stage 8 §10 law).
3. **`src/renderer.js` — loader + slice (one-line-class deltas).**
   - Add `<script src="duel-metrics.js">` in index.html AFTER analytics.js /
     player-season.js, BEFORE renderer.js (same UMD contract as
     pass-endlocation.js; the script-order suites pin relative order — see
     §8 delta list in PATCH-PROPOSAL-D3.md).
   - The season export call site that builds `eventsByPlayer` by
     `ev.playerId` and calls
     `window.SeasonCsvEngine.buildSeasonPlayerCsv(PS, { eventsByPlayer })`
     stays unchanged — the slice is already the same identity the PS core
     uses; no second grouping.
4. **Docs in the same commit** (Stage 8 §9 law — dictionary + docs travel
   with the code): the §5 rows in `docs/export-data-dictionary.md`, the
   season-player column list in `docs/player-season-data-specification.md`
   §8.2 (67 → 70 with an implementation-status delta marker; note the tail
   text appears twice in that document — the §8.2 list AND the §8 delta
   marker prose — both need the update), and the width row(s) it references.
5. **Suite-pin deltas** (§19 class — enumerated, found EMPIRICALLY by the
   /tmp mock sweep, and applied by the architect in the same commit):
   PATCH-PROPOSAL-D3.md §E lists them exactly: season-csv-check
   SC-T2.2/SC-T2.3/SC-T2.6/SC-T4.2 (67→70), r2a-export-check
   F9b/F9c (67→70), r2b-data-quality-check F14 (width 67→70),
   matchday-squad-ui-check MS-W1 (script chain gains duel-metrics.js),
   pass-endlocation-ui-check CX11 (dictionary season-player tail pin gains
   the D3 tail). The mock sweep verified every other suite unaffected
   (41/46 GREEN in the fully-hooked mock).

## 7. Prohibitions

- `src/analytics.js` is FROZEN — untouched, byte-for-byte.
- NO schema version change: `CURRENT_SCHEMA_VERSION = 5` stands (the outcome
  field is already schema v4/v5 data; nothing migrates).
- `OUTCOME_APPLICABLE` unchanged; outcome capture UI unchanged.
- Zero new dependencies (the engine is dependency-free; the battery and the
  push gate stay as-is).
- The engine never reads `team`, qualifiers, subtype, or context to infer an
  outcome or a side (P10); never averages per-match percentages (pooled
  percentages law); never produces per-90 or minutes-denominated rates
  (NC-13 not computable — not faked).
- No pre-existing test suite, doc or changelog file is edited by the builder
  D3; the suite-pin deltas enumerated in PATCH-PROPOSAL-D3.md §B are the
  architect's, applied in the same commit as the columns (Stage 8 §19
  precedent).

## 8. Acceptance

1. `tests/duel-metrics-tests.js` GREEN (66/66 checks) on the branch, all
   oracles hand-computed; every `successPct` asserted AND re-verified via an
   independent second formula path (`(won * 100) / withOutcome`) — including
   per-player and per-side blocks.
2. RED-first evidence in the phase A commit message: 15 named failures with
   no module on disk; 52 named failures against a minimal wrong-shape stub
   (stub lived in /tmp, never committed).
3. Full battery on the branch: `npm run setup-tests && npm test` →
   `REGRESSION BATTERY: 46/46 suites GREEN` (45 pre-existing + this suite;
   suites are auto-discovered from `tests/*.js`).
4. CSV header contract (suite section CS): the season-player header is in
   one of exactly TWO legal states — the pre-hook Stage 8 state (67 columns,
   tail `…,final_third_entries`) or the post-hook D3 state (70 columns,
   tail `…,final_third_entries,duels_won,duels_lost,duel_success_pct`) —
   byte-exact; any illegal state (wrong width, wrong names, wrong order,
   partial application) fails the suite. **Ruling (packet supersession):**
   the packet asked for this check to be "RED until the architect applies
   the hook"; literal RED would collide with the push-gate law (a red suite
   blocks the push, and the 46/46 GREEN battery is required on the builder's
   branch BEFORE the architect can receive the proposal) — the same collision
   already ruled in docs/pass-endlocation-specification.md §19. The RED
   demonstration is preserved in the phase A evidence (the CS-NOTE line logs
   the pending delta; the state check itself hard-pins both legal states).
5. Purity: deep-compare before/after on events AND options; double-run
   byte-identical; output shares no mutable reference with the input.
6. Performance: single pass over events, O(n + players); the suite's
   reconciliation checks (§3.4) run on every batch.

## 9. Out of scope (deliberate, owner decision)

- A dedicated Analytics-tab duels section: DEFERRED (owner decision per the
  packet); the engine and the CSV columns do not depend on it.
- Changes to the outcome capture UI (OUTCOME_APPLICABLE, OUTCOME_DISPLAY,
  outcome chips): none.
- Per-90 rates / minutes-denominated duel rates: NC-13 — NOT COMPUTABLE, not
  faked (P10).
- Metrics for the other OUTCOME_APPLICABLE labels (Press/Turnover/Cross
  success): separate tasks; their outcome data is intentionally invisible to
  this engine.
- Revising docs/metric-specification.md NC-11/M-C6 text: owner's document.
