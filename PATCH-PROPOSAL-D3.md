# PATCH-PROPOSAL — D3 · Duel Outcome Metrics (NC-11 completion)

> **For the ARCHITECT to apply.** Builder D3 (Stage 9) wrote and verified the
> module (`src/duel-metrics.js`), the suite (`tests/duel-metrics-tests.js`,
> 66/66 green pre-hook) and the spec (`docs/duel-metrics-specification.md`,
> PitchLog-DUEL-METRICS-SPEC-v1.0). This file proposes the INTEGRATION diffs —
> none of them are applied by D3 (all target files were read-only for D3).
> Provenance: repo `PATCH-PROPOSAL.md` is D2's historical proposal (PR #2) and
> is untouched; this is the D3 proposal under the name the dispatch assigned
> (`PATCH-PROPOSAL-D3.md`).
>
> **Same-commit law** (Stage 8 §9 / §19 precedent): the CSV columns, the doc
> deltas (§C) and the suite-pin deltas (§E) MUST land in the ONE architect
> commit that changes the builders — r2b's dictionary validation and
> season-csv-check's spec-list comparison fail otherwise.
> **No schema bump:** `CURRENT_SCHEMA_VERSION = 5` stands (the outcome field
> is schema v4 data; nothing migrates). `src/analytics.js` stays FROZEN.
> Zero new dependencies.

---

## A. `src/player-season.js` — duel outcome aggregation (via the engine)

**Reuse law** (Stage 8 §10 pattern — "REUSING window.PassEndEngine … never a
second implementation"): the aggregation is ONE `DuelMetrics.computeDuelMetrics`
call per session on the session's raw events; per-player rows come from the
engine's `players` array (same slice identity the PS core uses: raw
`ev.playerId`). analytics.js is frozen and carries no outcome metrics, so the
engine call is the only counting path. Engine absent → counters 0 and the
`duelSuccess` envelope denominator 0 → CSV cells EMPTY (null discipline).

### A.1 — COUNT_KEYS (season totals pool them automatically)

```diff
   var COUNT_KEYS = [
     'events', 'goals', 'shots', 'shotsOnTarget', 'chances', 'keyPasses',
     'crosses', 'passes', 'successfulPasses', 'unsuccessfulPasses',
     'passesUnknownOutcome', 'presses', 'pressWins', 'interceptions',
-    'recoveries', 'turnovers', 'duels', 'fouls', 'yellowCards', 'redCards',
+    'recoveries', 'turnovers', 'duels', 'duelsWon', 'duelsLost', 'fouls',
+    'yellowCards', 'redCards',
     'positiveEvents', 'negativeEvents', 'neutralEvents',
     'transitionsPositive', 'transitionsNegative', 'subOn', 'subOff'
   ];
```

### A.2 — engine resolver + per-session call (insert directly above
`function buildPlayerMatchRecords(ctx) {`, below the "Per-match record
builders" banner comment)

```diff
   // ---- Per-match record builders --------------------------------------------
 
+  // D3 (PitchLog-DUEL-METRICS-SPEC-v1.0 §6): duel outcome aggregation
+  // REUSES window.DuelMetrics — never a second implementation (Stage 8
+  // PassEndEngine pattern). One engine call per session on the raw session
+  // events; per-player rows keyed by the SAME identity the PS core uses
+  // (raw ev.playerId). Engine absent → null (cells empty downstream).
+  function duelMetricsFor(session) {
+    var DM = (typeof window !== 'undefined' && window.DuelMetrics &&
+      typeof window.DuelMetrics.computeDuelMetrics === 'function') ? window.DuelMetrics :
+      (function () { try { return require('./duel-metrics.js'); } catch (e) { return null; } })();
+    return DM ? DM.computeDuelMetrics(session.events || []) : null;
+  }
+
   function buildPlayerMatchRecords(ctx) {
```

### A.3 — ctx carries the engine result (the `var ctx = {` inside the
per-session loop, `matches.push(buildTeamMatchRecord(ctx))` scope)

```diff
+      var duelMetrics = duelMetricsFor(session);
       var ctx = {
-        session: session, A: A, markers: markers,
+        session: session, A: A, markers: markers, duelMetrics: duelMetrics,
```

### A.4 — per-record counters (inside the per-player record builder, directly
above `// metrics (engine-verbatim; …) var metrics = {`; `pid` is in scope)

```diff
+      // D3: duel outcome counters from the per-session engine call (exact
+      // string equality inside the engine; unattributed/unmeasured duels
+      // stay in the engine's exclusions — never guessed here).
+      var duelRow = null;
+      if (ctx.duelMetrics) {
+        for (var di = 0; di < ctx.duelMetrics.players.length; di++) {
+          if (ctx.duelMetrics.players[di].playerId === pid) { duelRow = ctx.duelMetrics.players[di]; break; }
+        }
+      }
+
       // metrics (engine-verbatim; envelope-derived pass outcomes; byLabel copy)
       var metrics = {
```

### A.5 — metrics fields (right after the existing `duels:` line)

```diff
         duels: m ? m.duels : 0,
+        duelsWon: duelRow ? duelRow.won : 0,
+        duelsLost: duelRow ? duelRow.lost : 0,
+        duelSuccess: ratioEnv(duelRow ? duelRow.won : 0, duelRow ? (duelRow.won + duelRow.lost) : 0),
         fouls: m ? m.fouls : 0,
```

(`duelSuccess` is the per-record envelope: `{ num: won, den: won + lost,
value: … | null }` — value null when the record has no outcome'd duel, P5.
`ratioEnv` is the existing helper used by `pressWinRatio`.)

### A.6 — pooled season percentage (the `percentages` block in the season
player rollup)

```diff
     var percentages = {
       passSuccess: sumEnvelopes(passEnvelopes),
+      duelSuccess: ratioEnv(totals.duelsWon, totals.duelsWon + totals.duelsLost),
       pressWinRatio: ratioEnv(totals.pressWins, totals.presses),
       locatedShare: ratioEnv(spatialLocated, spatialLocated + spatialUnlocated)
     };
```

Pooled numerator/denominator across matches FIRST — never an average of
per-match percentages (engine POOLED_PERCENTAGES protocol note; P-laws).

## B. `src/season-csv.js` — header 67 → 70, tail cells

### B.1 — COLUMNS (exact tail order: `…,duels_won,duels_lost,duel_success_pct`
appended AFTER the Stage 8 tail)

```diff
     'passes_with_end_location', 'progressive_passes', 'switches_of_play',
-    'final_third_entries'
+    'final_third_entries', 'duels_won', 'duels_lost', 'duel_success_pct'
   ];
```

### B.2 — `matchRowCells` (player×match rows; the D3 tail AFTER the Stage 8
`peCells` tail)

```diff
     // Stage 8 tail (64–67) — measured counts via window.PassEndEngine
     (peCells || ['', '', '', '']).forEach(function (c) { cells.push(c); });
+    // D3 tail (68–70) — duel outcome metrics from the PS record (null
+    // discipline: duel_success_pct EMPTY when successPct is null).
+    cells.push(fmtInt(rec.metrics ? rec.metrics.duelsWon : null));
+    cells.push(fmtInt(rec.metrics ? rec.metrics.duelsLost : null));
+    cells.push(fmt1(rec.metrics && rec.metrics.duelSuccess ? rec.metrics.duelSuccess.value : null));
     return cells;
   }
```

### B.3 — `summaryRowCells` (SEASON_SUMMARY rows: the season POOLED values)

```diff
     // Stage 8 tail (64–67) — SEASON POOLED measured counts for the player
     (peCells || ['', '', '', '']).forEach(function (c) { cells.push(c); });
+    // D3 tail (68–70) — SEASON POOLED duel outcome metrics
+    cells.push(fmtInt(p.totals ? p.totals.duelsWon : null));
+    cells.push(fmtInt(p.totals ? p.totals.duelsLost : null));
+    cells.push(fmt1(p.percentages && p.percentages.duelSuccess ? p.percentages.duelSuccess.value : null));
     return cells;
   }
```

Rendering conventions: counts are integers (`fmtInt`), the percentage is
1-decimal half-up (`fmt1`/`roundHalfUp1`, the `pass_success_pct` convention),
and every null renders EMPTY — never 0, never invented text
(docs/export-data-dictionary.md, General conventions: *"Unavailable values
(null / missing / non-applicable) are **empty cells — never `0`, never
invented text**. An empty numeric cell means "unknown/not applicable", not
zero."*).

## C. Doc deltas (SAME commit as A+B)

### C.1 — `docs/player-season-data-specification.md` §8.2 column list

The backticked "Columns (exact, ordered)" list gains the three names at the
tail (67 → 70):

```diff
-…, passes_with_end_location, progressive_passes, switches_of_play, final_third_entries`.
+…, passes_with_end_location, progressive_passes, switches_of_play, final_third_entries, duels_won, duels_lost, duel_success_pct`.
```

plus an implementation-status delta marker (D3 / Stage 9) noting the tail is
now seven columns and that season-csv-check SC-T2.2 reads THIS list.

### C.2 — `docs/export-data-dictionary.md`

Width table row 4: `63` → `70` (note: on main the table still says 63 while
the live width is 67 — a pre-existing drift; this commit repairs it to the
true 70).

Three new rows in the season-player block, immediately after
`final_third_entries` (exact objects, house schema):

```json
{ "name": "duels_won", "type": "int", "empty": "no tagged data / engine unavailable (never fabricated)", "notes": "D3 — Duel events with outcome SUCCESS for this player's slice; exact-string-equality counting" },
{ "name": "duels_lost", "type": "int", "empty": "no tagged data / engine unavailable (never fabricated)", "notes": "D3 — Duel events with outcome FAILURE for this player's slice" },
{ "name": "duel_success_pct", "type": "decimal", "empty": "no duel outcome data (successPct null — never a fabricated 0%)", "notes": "D3 — pooled %, 1 decimal — not an average of per-match %" }
```

## D. `src/index.html` — loader (one line; UMD order law)

```diff
   <script src="touchline-endlocation.js"></script>
+  <script src="duel-metrics.js"></script>
   <script src="season-csv.js"></script>
```

`window.DuelMetrics` must exist BEFORE `season-csv.js` (its fallback `require`
resolves only in Node) and before `renderer.js` (the export call site). No
other script moves.

## E. Provisional §19 delta list (EMPIRICAL)

Found by the **throwaway mock sweep**: a full /tmp copy of the tree (including
`.git`, so the `git show`-based freeze pins stay happy) with the §A–§D hooks
applied, docs (§C) applied and NOT applied, and the full battery run against
both states (`node scripts/run-tests.js`, 46 suites). The mock was never
committed (outside the repo, /tmp only). Mock-with-everything-applied final
count: **41/46 GREEN** — the five failing suites below are the complete,
empirically verified trip set (41 others — including player-season-tests /
player-season-ui-check, matchday-sim's S13 widths, r1-outcome-check,
autosave-safety-check, touchline-autosave-telemetry-check, integrity-harness,
browser-boot-check, renderer-wiring-check — are UNAFFECTED, verified by run,
not by reading). Suite-pin edits are one-line-class width/order bumps in the
same commit (Stage 8 §19 items 2–4 precedent):

1. **`tests/season-csv-check.js`** — four width pins 67 → 70:
   - SC-T2.2 "spec column count is 67" → 70 (trips only once the §C.1 PSD
     §8.2 list lands — the suite reads that list; SC-T2.4 auto-passes via the
     same commit, verified in the sweep);
   - SC-T2.3 "module COLUMNS count is 67" → 70;
   - SC-T2.6 "header field count is 67" → 70;
   - SC-T4.2 "every data row has 67 cells" → 70.
2. **`tests/r2a-export-check.js`** — two season-player width pins 67 → 70:
   - F9b (header is the exact PSD-V2 list + tail, contract intact) — keep the
     `SC.COLUMNS.join(',')` equality, bump `spHeaderCells.length === 67` → 70
     (mock evidence: `cols=70`);
   - F9c (every row 67 cells) → 70.
3. **`tests/r2b-data-quality-check.js`**:
   - F14 (season player export, header + well-formed rows) — the row-width
     part `parseCsvLine(l).length === 67` → 70; the header-equality part
     (`SC.COLUMNS.join(',')`) stays untouched (mock evidence: `header ok=true`,
     so ONLY the width literal changes);
   - D6 (dictionary season-player block == real export header) needs **no
     suite edit** — it validates the dictionary against the real builder, so
     it goes green the moment the §C.2 rows land in the same commit (mock
     evidence: D6 failed `dictCols=67` pre-doc, passed post-doc). Same for
     D2 (five valid JSON blocks) — keep the block JSON comma-clean (last row
     of the block carries no trailing comma).
4. **`tests/matchday-squad-ui-check.js`** — MS-W1 (script chain pin): the
   expected chain gains `duel-metrics.js` between `touchline-endlocation.js`
   and `season-csv.js`:
   `integrity → roster → analytics → player-season → recent-form →
   pass-endlocation → touchline-endlocation → **duel-metrics** → season-csv →
   match-analysis → browser-shim → renderer`.
5. **`tests/pass-endlocation-ui-check.js`** — CX11 (dictionary tail pin):
   `namesOf(byExport['season-player']).endsWith(',passes_with_end_location,progressive_passes,switches_of_play,final_third_entries')`
   → ends with the D3 tail instead:
   `…endsWith(',final_third_entries,duels_won,duels_lost,duel_success_pct')`.
   (Found in the docs-applied sweep round only — the pin compares the
   dictionary's season-player block against its hard-coded tail, so it trips
   exactly when the §C.2 rows land; CX10/CX9 class pins on the other exports
   are untouched.)

**Doc deltas that are part of the same law** (not suite edits):
`docs/export-data-dictionary.md` width row for season-player `63` → `70`
(repairs a pre-existing drift: main's table still says 63 while the live
width is 67) + the three §C.2 column rows;
`docs/player-season-data-specification.md` §8.2 list (§C.1) + its "final four
columns" prose ("final seven") + the §8 delta marker item 8 (currently "FOUR
tail columns … (67 total)" — becomes seven tail columns / 70 total). The
sweep also caught two mock-only hazards worth noting for the real edit: the
tail-column text appears TWICE in the PSD doc (the §8.2 list AND the §8
delta marker — patch the §8.2 "Columns (exact, ordered)" occurrence, then fix
the marker prose), and the season-player dictionary block is strict-JSON
parsed (D2) — the last row must not gain a trailing comma.

## F. Sequencing, verification, rollback

1. Apply §A–§D + §C + §E in ONE commit:
   `feat: Stage 9 — D3 duel outcome metrics: season CSV 67→70 (…,duels_won,duels_lost,duel_success_pct); player-season aggregation via DuelMetrics; dictionary+PSD §8.2; §19 pin deltas (spec PitchLog-DUEL-METRICS-SPEC-v1.0 §5/§6)`.
2. Verify: `npm run setup-tests && npm test` → `REGRESSION BATTERY: 46/46
   suites GREEN`; `node tests/duel-metrics-tests.js` flips to the post-hook
   branch (CS2/CS3 active, 68/68 checks, CS-NOTE gone).
3. Rollback: revert the commit — the CSV returns to 67 columns,
   `duel_metrics` aggregation disappears with it, and
   `src/duel-metrics.js`/its suite simply stop being called (the module is
   inert; the suite's CS section falls back to the pre-hook legal state and
   stays green).
4. The metric-specification owner note (NC-11/M-C6 staleness) is a docs-only
   follow-up NOT included here (owner's document).
