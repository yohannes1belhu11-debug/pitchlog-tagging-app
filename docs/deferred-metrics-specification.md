# Deferred-Metrics Era Specification (DM-1 + DM-2 — schema v9)

Spec id: **PitchLog-DEFERRED-METRICS-v1.0**. Status: era opened under the register rows `DM-1` / `DM-2` by the owner's pick from the P3 menu (owner, 2026-12-29, verbatim: "lets go with Deferred-metrics era"). The data-capture decisions below are the architect's, made under the owner's standing delegation ("choose yourself", 2026-12-29) — every decision is vetoable by the owner before its implementation stage starts; until a stage lands, the shipped product and its README known-limits are unchanged.

This era closes the two metric deferrals the project's own docs have carried since the metric specification was written:

- **DM-1 (PitchLog-EVENT-LINKAGE-v1.0):** the press-success ratio family — blocked because "the opportunity denominator … still does not exist, and per P10 a heuristic proxy would silently miss counter-presses after untagged losses while looking exact" (W2-b amendment note, NC-9).
- **DM-2 (PitchLog-OPPONENT-LINE-v1.0):** line-breaking passes — blocked because "line-breaks additionally need opponent structure data (hard)" (NC-8 second half; README known-limits).

## 1. The honest-denominator ruling (why these two designs and no others)

P10 (no fabricated precision) rules out the τ-second heuristic as a METRIC: "press within 10s of our Turnover" is complete only if every relevant loss is tagged, and a ratio computed from it would look exact while silently missing counter-presses after untagged losses. NC-12's true denominator (opponent receptions under pressable conditions) needs exhaustive opponent possession-receipt data — the metric spec's own ruling: "not realistically within manual event tagging." That rejection is RE-AFFIRMED, unchanged, forever for this product class (dated note in the metric spec at DM-1b).

What CAN be made honest is a smaller, labeled universe: a **structural link** between a press-side event and a **tagged** loss. The link is stored data (never re-derived at read time); every ratio states its universe ("of presses linked to a tagged loss"); everything outside the universe is excluded and counted in an envelope — never zero-filled. The same law governs DM-2: a **recorded** opponent line (analyst-stamped once per period) makes the crossing measurable against a stated reference instead of fabricating opponent positions.

## 2. DM-1 — event linkage (schema v9, part 1)

### 2.1 Data model

- Optional event field **`relatedEventId`** (integer; the `id` of another event in the SAME session; at most one per event). v8 → v9 is additive-only: existing events simply lack the field; no existing field, tag, or behavior changes.
- Schema ladder: `SESSION_SCHEMA_VERSION` 8 → **9**; the v8 → v9 step is the identity on tags (no qualifier group is added this era) plus pass-through coalescing of the two new optional fields (§2.1, §3.1). Preservation of unknown fields; purity; idempotence; newer-than-current (`> 9`) still throws — the standing ladder laws.
- **Auto-fill on tag** (capture UX, §2.2) is the ONLY writer; manual typing of `relatedEventId` is forbidden in v1 (no fabricated links). An auto-filled link may be **unlinked** (removed) in the detail panel — one click, recorded as absence.

### 2.2 The resolver (one implementation — `src/event-link.js`, new pure UMD)

`resolveAutoLink(events, draft, windowSec) → relatedEventId | null` — for a draft event with label **Press, Press Win, Recovery, or Interception**, scan the session's event list for the most recent event that is ALL of: label exactly `Turnover`; `team === 'our'`; same `period`; `matchSeconds <= draft.matchSeconds`; and `draft.matchSeconds − turnover.matchSeconds <= windowSec`. Return its `id`, else `null`. Deterministic; no state; no dependence on wall-clock time (τ is measured in match seconds).

- `linkWindowSec` is a session option (default **10**; **0 disables auto-fill** entirely). Stored in session data next to the other session options; absent = default.
- Linkage never fires for the opponent team's events (a counter-press is BY US after OUR loss — protocol T1 semantics preserved).
- The reader NEVER re-derives links: read side consumes the stored `relatedEventId` only. This is the difference between this spec and the rejected X6-style heuristic — the heuristic computed a different, unverifiable thing at read time; here τ only shapes what the analyst is offered at capture, and the stored link is the truth.

### 2.3 The metrics (tagged/linked universe + envelopes — one implementation, `computePressLinks(events)`)

All four are computed by the same pure counter in `src/event-link.js`, consumed by analytics, season CSV, and the coach report; no second implementation anywhere.

| Metric | Definition | Universe / envelope |
|---|---|---|
| Press opportunities (M-C5 restated) | count of own-team `Turnover` events | tagged losses; protocol T8 (below) |
| **Press success — linked** (M-L2-C3) | Press Wins with `relatedEventId` ÷ Presses with `relatedEventId` | linked universe; envelope: unlinked presses (no tagged loss in window / auto-fill off / unlinked by analyst), linked presses, linked wins |
| **Counter-press engagement — linked** (M-L2-C4) | Presses with `relatedEventId` ÷ own-team Turnovers | tagged losses; envelope: unlinked presses + unlinked losses (losses no press linked to) |
| **Regain-after-loss — linked** (M-L2-C5) | Recovery/Interception EVENTS with `relatedEventId` ÷ own-team Turnovers | labelled events, not possession episodes: two linked ball-winning events after one loss count as two (§8.3 law extended here); envelope carries the event counts |

- Existing M-L2-C2 (Press Win Ratio = Press Wins ÷ Press attempts, tagged universe) is UNCHANGED and shown beside these — each metric names its universe; none replaces another. The Context=Counter-press qualifier count stays beside the LINKED press count as the judgment/measured pair — both surfaces, never merged (the §8.3 independence law).
- Percentages are computed only from the sums on display; the CSV carries ADDITIVE COUNTS ONLY (`presses_linked`, `press_wins_linked` — 79 → 81 columns); ratios are derived at render time from sums (the §8.2 law; percentages never averaged, never exported as raw cells).

### 2.4 Protocol T8 (new — exhaustive loss tagging)

"Tag every loss of possession as Turnover (one tap — it is on QUICK_TAGS). Press-opportunity denominators are TAGGED losses; their completeness is a tagging-discipline claim, not a data implication. Every surface showing a T8-denominated ratio displays the tagged-loss count it rests on." T7 (press-win ratio protocol) is unchanged. The dated NC-9 amendment note (ratio no longer deferred for the linked universe; heuristic read-side derivation remains forbidden) and the NC-12 re-affirmation land in the metric spec at DM-1b.

## 3. DM-2 — the recorded opponent line (schema v9, part 2)

### 3.1 Data model

- New optional top-level session object **`opponentLines`**: `{ '1H': 0.66, '2H': 0.71, 'ET1': …, 'ET2': … }` — at most one recorded line per period (last write wins), values are x-fractions in the SAME point space as `location` / `endLocation` (0 = our goal line, 1 = opponent goal line, T2 attack → right). **No second spatial methodology** — the existing point space and T2 semantics are reused verbatim. Absent object / absent period = no coverage (honest degradation, the W2-b unknown-bucket pattern). `PRE_MATCH` can never carry a line.
- It is **session data, not an event**: no timestamp honesty is claimed; the record states "the opponent's defensive line depth as recorded for the whole period" — passes are measured against the line AS RECORDED, not as it moved within the period. That sentence appears wherever the metric surfaces.

### 3.2 Capture (v1 minimal — the pre-match/match-setup panel)

Two labeled inputs beside the opponent name: "Opponent line — 1st half" / "Opponent line — 2nd half" (x-fraction, shown as 0–100 with the hint "how deep their last line sat: 0 = our goal, 100 = their goal"). Editable any time; extra-time periods appear only if the period model carries them. No per-pass capture in v1 (that would be a different product decision — explicitly deferred).

### 3.3 The metric (measured — one classifier, one counter)

A pass **breaks the line** iff ALL of: the event is a pass under the ONE classifier reused from the pass-endlocation implementation (never a second classifier); `location` AND `endLocation` both present; `opponentLines[period]` exists; `location.x <= lineX` AND `endLocation.x > lineX`. Team: OUR passes against THEIR recorded line only in v1 (we record no line of our own) — team-partitioned display shows one team by construction, labelled as such.

Envelope per match (P4, on every output): passes with both points; passes missing a point (display label per §10.7: **tagged events without both points** — the label-agnostic universe); passes in a period without a recorded line; passes whose start was already beyond the line (excluded, counted — they did not cross it); recorded lines per period. **Counts only — no ratios, means, or averages of displacement in v1** (the standing pass-endlocation law). CSV: `line_breaking_passes` per player, season-pooled on every row (the Stage 8 precedent) — 81 → 82 columns. Coach report: team-level lines in the team event profile section + the envelope note; **NO new squad-table column** (the tbl-compact print-fit ceiling stands).

## 4. Staging (serialized builder; architect hooks follow — the W3-a pattern)

| Stage | Owner | Content |
|---|---|---|
| DM-1a | Builder | `src/event-link.js` pure module (resolver + counter) + schema v9 ladder + RED-first `tests/event-link-check.js` (session-option plumbing moved to DM-1b by the dispatch — ratification note 7 below) |
| DM-1b | Architect | Renderer auto-fill wiring at event creation (the four labels) + detail-panel link display/unlink + `linkWindowSec` option UI + analytics rows + CSV columns (79 → 81) + coach-report press section + dictionary/metric-spec/README/ANALYST-GUIDE notes + sample artifacts |
| DM-2a | Builder | `opponentLines` session object + the pure line-break counter (reusing the ONE pass classifier) + RED-first `tests/line-break-check.js` |
| DM-2b | Architect | Match-setup capture UI + analytics row + CSV column (81 → 82) + coach-report team lines + README known-limits rewording ("line-breaking passes are measured against the recorded opponent line; per-period capture, envelope-stated coverage") + docs + sample artifacts |

## 5. Prohibitions

1. No read-side derivation or re-derivation of links — the stored `relatedEventId` is the only truth (§2.2).
2. No manual `relatedEventId` entry in v1 (auto-fill + unlink only).
3. No NC-12 denominator (opponent receipts under pressable conditions) — re-affirmed rejected.
4. No second pass classifier for DM-2; no second spatial methodology — the T2 point space is reused.
5. No ratios/means/averages of displacement; counts only in v1.
6. No scoring-protocol changes (T1/T2/T3 semantics untouched); no tag-library qualifier changes this era.
7. No zero-fill of missing universes — envelopes only (P4); percentages label their universe (§2.3).
8. No per-match splits in the CSV (season-pooled, Stage 8 precedent); no squad-table column for DM-2.

## 6. Acceptance

1. DM-1a / DM-2a: RED-first suites failing on the missing module before the engine lands (oracles over the resolver table — same period, own-team only, τ boundary inclusive, window 0, no loss to link, later-loss-wins; counter oracles through real event fixtures, envelope arithmetic, determinism, no-mutation, UMD guards). Battery 65 → 66 → 67.
2. Pin deltas expected (all NAMED, dated in-suite): MS-W1 chain (event-link.js slot), ladder version assertions, CSV width 79 → 81 → 82, the standard era pins (duel CS1, minutes W2D-S2.2, r2a F9b/F9c, r2b F14, CX11).
3. DM-1b / DM-2b: live-app QA shortlist (auto-link offered on a Press after a Turnover; unlink works; ratio rows carry their universe; the line inputs record; the line-break row + envelope render).


## 7. DM-1a ratification record (2026-12-29 — builder stage landed, battery 66/66)

The builder flagged seven interpretations while landing DM-1a (branch tip `99deff3`, patch applied by the architect as `5a7c98f`/`45ccd21`/`a583b03` — `git am` re-stamps, content byte-identical). All seven are RATIFIED and binding:

1. **Tie-break (§2.2):** "most recent" is by `matchSeconds`; two losses at the same second break to the LATER ARRAY POSITION (the session's canonical order) — pinned ELM-1.11.
2. **The counter reads stored links team-agnostic (§2.3):** liveness is defined purely by target resolution (a live own-team-Turnover id); the counter does not filter press-side events by their own team. §2.2's "never fires for the opponent" is a WRITER law and is enforced at the DM-1b call site — the renderer offers auto-fill only on our-team events; the only writer therefore never creates an opponent-side link.
3. **Strict id semantics:** a stored `relatedEventId` that is not an integer (e.g. the string `'3'`) is dangling, never coerced.
4. **Same-period comparison is raw strict equality:** two events both lacking a `period` compare equal — the resolver never invents a period.
5. **Non-numeric `windowSec` disables** (null, never coerced) — identical to `windowSec <= 0`.
6. **The v8 → v9 "identity" is value-identity, not shape-identity:** every bump re-runs the v0 → v1 coalescer on sub-current files (pre-existing ladder behavior at every bump, W2-b included); the r1-outcome A8 field-wise preservation convention governs the oracle.
7. **`linkWindowSec` plumbing is DM-1b** (the dispatch overrode the staging table; the table above is corrected). A top-level `linkWindowSec` already survives the ladder through the existing unknown-field preservation — DM-1b needs NO schema change.

Also ratified: the ladder-version pin family moved to **ride-the-constant** style (the exact-value pin centralized in `tests/event-link-check.js` ELM-3.1; refusal probes at current + 1) — the amendment class the DM-1a dispatch authorized, and the right one: the literal-8 style would have re-broken twelve suites at v10.

## 8. DM-1b implementation rulings (2026-12-30 — architect hooks stage)

The architect's stage rulings under the standing delegation; all NAMED + dated in-suite where they amend pins.

1. **`computePressLinksByPlayer(events)`** is added to `src/event-link.js` (a pure addition — the by-player projection of the SAME counter, sharing the module's liveness law; not a second implementation). Shape: `{ [playerId]: { pressesLinked, pressWinsLinked } }`, keyed by the raw string `ev.playerId` only; press-side events without a playerId contribute to the session totals only, never to a player row. Rationale: liveness resolves within the SAME session's event list (event ids restart every session), so the season CSV's season-wide per-player slices cannot resolve links honestly — the counter is called once per session and accumulated per player.
2. **Capture hook placement:** all four press-side labels are INSTANT tags (Possession is the only interval tag), so the only writer call site is `logEvent` — after `buildEventBase`, before `events.push`. The writer team gate (§7.2) is enforced at this call site: auto-fill is never offered on an opponent-team draft. If a customized tag library ever makes a press-side label an interval tag, the hook will not fire for it — a v1 limit, stated here.
3. **Detail panel "Linked to" group:** rendered whenever the event carries `relatedEventId` (any label — the field is optional on all events); shows the linked event's identity (label · minute · period · player) or the stored id for a dangling link; ONE Unlink chip removes the field (recorded as absence); no manual entry control anywhere (prohibition 2). Dangling links count as unlinked everywhere downstream (§7.3).
4. **`linkWindowSec` session option:** top-level session field (§7.7 honored — no schema change); UI in the Match setup modal under "Tagging options"; read policy: a finite number passes through verbatim (negatives disable, exactly like the module law); absent or non-numeric → the default 10. Carried in the save and autosave payloads; reset to 10 on a new session.
5. **Match analytics section:** the press-links block follows the PassEnd section pattern (an engine-derived block appended to the analytics panel) — tagged losses (T8) with the count it rests on, the three linked ratios each labelled with its universe, and the Context=Counter-press JUDGMENT count (Level-1 team counter-presses) beside the LINKED press count — both surfaces, never merged (§2.3). M-L2-C2 stays in the Level-2 team table untouched. Envelope amendment: the counter's five sums are the whole display universe; "losses with no press linked" (§2.3's C4 envelope) is NOT derivable from the five pinned sums (two presses may link to one loss), and is therefore NEVER shown — no figure is fabricated (P4). The C4 envelope displays unlinked presses and the tagged-loss total.
6. **CSV:** `presses_linked`, `press_wins_linked` appended after `situation_untagged` (79 → 81), season-pooled per player on every row (Stage 8 precedent), via the new `eventsBySession` option (ruling 1); empty cells when the engine or option is absent (null discipline); no ratios exported.
7. **Coach report press section:** sums of the two linked columns + the Press-success-linked ratio computed from those sums; the Counter-press-engagement and Regain-after-loss ratios are DELIBERATELY OMITTED — the report's own standing law ("team-level rates that would need unexported numerators are deliberately omitted") applies: the exact own-team tagged-loss denominator is not exported (player rows exclude unattributed own-team turnovers and are not team-partitioned). The exported Turnovers sum is shown as labelled T8 context, never as a denominator; the judgment/measured pair (counter_presses beside presses_linked) and the T8 protocol note appear; legacy exports without the columns degrade exactly like the set-piece section.


## 9. DM-2a ratification record (2026-12-30 — builder stage landed, battery 68/68)

The builder flagged six interpretations while landing DM-2a (branch tip `b829948`; patch applied by the architect on `8c36871` — `git am` re-stamps `71a5a00`/`fa7690d`/`ff56b48`, content byte-identical; RED-first re-verified by the architect independently: 0/89, exit 1, in a detached worktree at the RED commit). All six are RATIFIED and binding:

1. **By-player row universe = attributed MEASURED passes** (LB-6.1): rows exist for players with at least one measured pass (both points valid + a live line); a measured player with no breaking pass holds an honest measured 0 (never an absent row); a player whose passes were all point-missing or in no-line periods has NO row (the universe is absent — never zero-filled, prohibition 7; the DM-2b CSV renders an empty cell, the null discipline). The alternative (a row for every attributed our-team pass event, whatever its tail) is rejected — it would display a 0 for a player who was never measurable.
2. **Raw JS key-lookup semantics for period-less events** (LB-3.13/3.14): "raw key lookup on `ev.period`, never invented, never normalized" holds literally — `obj[undefined] === obj['undefined']`, so a hand-edited line stored at that key measures period-less events honestly, and two period-less events read the SAME key (the ELM-1.15 law transposed).
3. **A top-level ARRAY `opponentLines` degrades by raw lookup** (LB-3.12), not by the absent-branch: arrays are `typeof 'object'`, so `['0.66']` with string-period events finds no line (zero coverage, never crash). The dispatch's "arrays → NOT a line" applies at the VALUE level; the top-level absent-branch stays null / undefined / non-object.
4. **The ladder section is RED-gated on the module's presence** (structural, LB-7): the ladder oracles (a v8 AND a v0 file carrying `opponentLines` migrate verbatim, ET keys included, never defaulted, idempotent, pure, refusal at CURRENT + 1 riding the constant) are gated behind the module so the suite holds the 0/N RED law; they pin §3.1/§7.7 behavior unchanged — `src/session-schema.js` is untouched (v9 stays, `> 9` throws).
5. **PRE_MATCH counter behavior** (LB-8, dispatch-instructed): "PRE_MATCH can never carry a line" is a WRITER law (the DM-2b capture UI never offers the input); the counter measures stored truth — a hand-edited PRE_MATCH line + a PRE_MATCH both-points event measures honestly, and the lines disclosure carries the live PRE_MATCH entry (the §7.2 team-agnostic-counter pattern transposed).
6. **The lines disclosure is event-independent** (LB-3.15/LB-9.3): with zero events the recorded-lines disclosure still shows the live entries (it discloses stored data, not event-derived data); dead values are dropped everywhere.

Also recorded (the dispatch's two disambiguation rulings, operative from DM-2a):

- **The envelope's DISJOINT reading:** the §3.3 disclosure list maps onto the counter's disjoint sums — "passes with both points" = `passesMeasured + passesNoLineForPeriod` (derived at render, never a named sum); the other four disclosures are the sums directly. The list read as overlapping disclosures would double-count a both-points pass in a no-line period.
- **The classifier referent:** "the ONE pass classifier reused from the pass-endlocation implementation" = the engine's `pointState` (the both-points measured universe — exactly the season CSV's `passes_with_end_location` universe), exported read-only as the one authorized touch on `src/pass-endlocation.js`; no label list anywhere in the counter (prohibition 4).
- **The module surface:** `computeLineBreaks(events, opponentLines)` (six fields: `passesMissingAPoint`, `passesNoLineForPeriod`, `passesMeasured`, `lineBreakingPasses`, `passesStartBeyondLine`, `lines` — the last a read-only copy of the live period → lineX entries) + `lineBreaksByPlayer(events, opponentLines)` (the by-player projection, the DM-1b §8.1 pattern spec'd upfront — called per session with that session's `opponentLines`, the map being session data: the eventsBySession precedent). `null` is ONLY the absent-engine case (the K1 law); absent lines are the honest zero-coverage envelope, never zero-filled.

## 10. DM-2b implementation rulings (2026-12-30 — architect hooks stage)

The architect's stage rulings under the standing delegation; all NAMED + dated in-suite where they amend pins.

1. **Capture UI (§3.2):** a dedicated "Opponent line (recorded)" section in the Match setup modal — four inputs, 1st half / 2nd half / Extra time 1 / Extra time 2 (the period model carries the extra-time periods, so they appear). Inputs are 0–100 (`type=number`, min 0, max 100, step 1); the stored value is the x-fraction `v / 100`. Save policy: a blank input removes the period's key (not recorded — last write wins); a value outside 0–100 or a non-numeric input records NOTHING for that period AND the input is cleared so the panel always shows the live state (never clamped, never invented — the linkWindowSec normalization precedent). Keys the panel does not own (a hand-edited exotic period) ride along untouched — the panel never drops what it did not write. An empty object becomes `null` (absent = no coverage, never an empty object). The renderer is the object's WRITER: on both restore paths it keeps the LIVE entries only (finite numbers) — a dead stored value is neither displayable nor measurable and is dropped at the next save (the ladder itself never drops anything — §7.7 / §9.4). Carried by the save and autosave payloads; a fresh session has no lines.
2. **Analytics section (§3.3):** "Line breaks — recorded opponent line (measured)" follows the PassEnd/press pattern — an engine-derived block appended to the analytics panel, whole-match scope labelled, OUR passes against their line. Every count comes from `computeLineBreaks(events, opponentLines)` — the renderer never recomputes a crossing; COUNTS ONLY (no ratio derived anywhere in the block); "passes with both points" is the one RENDER derivation (`passesMeasured + passesNoLineForPeriod`, the §9 disjoint reading). The §3.1 sentence (the line AS RECORDED for the whole period, not as it moved) renders in the block; the recorded-lines disclosure renders as percentages per period. No lines recorded → the honest zero-coverage envelope with the Match-setup pointer, never hidden (P4). Engine absent → the honest note (the K1 law); the capture inputs are renderer-owned and keep working.
3. **CSV (§3.3, 81 → 82):** `line_breaking_passes` appended after `press_wins_linked`, season-pooled on every row via `lineBreaksByPlayer` called ONCE PER SESSION with THAT session's `opponentLines` — consumed through the new `options.linesBySession` array PARALLEL to `eventsBySession` (same index = same session; a length mismatch disables the cells — alignment is never guessed). The §9.1 row law survives the accumulation: a player with at least one measured pass in any session is a measured integer (0 honest); a player never measurable has an EMPTY cell (absent universe — never zero-filled). The deliberate difference from the DM-1b linked cells (where every player with a slice is a measured 0) is the universe: a link universe exists for any press-side player, a line-break universe needs a measured pass first. EMPTY cells when the engine or either option is unavailable (null discipline). The renderer's export passes each session's `opponentLines` verbatim (the counter degrades honestly on dead values).
4. **Coach report:** the team-level line inside the "Team event profile" section — the sum of the additive per-player column, LABELLED "attributed to exported players" (unattributed breaking passes are outside every player row, so the sum is never presented as the team total — the report's own unexported-numerator law); the §3.1 as-recorded sentence renders with it; the coverage envelope is pointed at the app's match analytics (the export carries counts only — the per-match envelope is not exported). NO squad-table column (the tbl-compact print-fit ceiling). `hasLineBreaks` is prefix-tolerant; legacy exports without the column read the not-in-export note (re-export hint) exactly like the set-piece section.
5. **Pin amendments (all NAMED + dated 2026-12-30 in-suite):** SC-T2.2/2.3/2.6/4.2/15.1/15.2/15.3 (81 → 82 + the TAIL) and the NEW SC-T15.8 (EMPTY without linesBySession); r2a F9b/F9c; r2b F14/D6; duel CS1 (+ the 82-column legal state); ELU-C1.1/C1.2/C2.1/C2.2 + the linked-cell oracles read 79–81 + the R1.4 label; SRC-7 (the legacy cut −7 → −8 — still the 74-column file); roster R3-W2 + workspace WS-D2 (opponentLines is a legitimate session field in both payload builders); CX11 (the dictionary ending). Docs: export-data-dictionary (one entry, width 82), PSD §8.2 list + the DM-2b tail paragraph, README (feature bullet + known-limits rewording), ANALYST-GUIDE, the metric spec's NC-8 dated note.
6. **Samples:** the season export sample (82 columns, synthetic line-break counts through the real engines) and the coach-report sample regenerated and labelled as samples.
7. **The missing-point tail's display label (2026-12-30, post-QA wording amendment, owner-approved):** the counter's `passesMissingAPoint` tail counts EVERY our-team event lacking both points — the label-agnostic measured universe (§9.4; the DM-2a dispatch's "every our-team event lands in exactly one tail"), which in real data is dominated by located non-pass events (Recoveries, Presses, Shots — tags that never carry end points by design). The counting is unchanged and correct; the DISPLAY label is therefore **"tagged events without both points"** on every surface (the analytics envelope cell, the coach-report line, the metric spec's NC-8 note, the guide). The §3.3 item "passes missing a point" reads as that label; the module field name `passesMissingAPoint` stays (the ratified DM-2a contract, pinned by 89 checks).
