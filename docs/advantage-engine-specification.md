# Numerical-Advantage Engine Specification (W2-e — NC-15)

Spec id: **PitchLog-ADVANTAGE-ENGINE-v1.0**. Status: architect stage under register row `W2-e` ("NC-15 numerical-advantage state — derived state engine — owner product call"). The owner's standing instruction ("lets do it") delegates the product call; the conventions below are the **architect defaults, vetoable at PR review**.

## 1. Problem

Metric specification §7 NC-15: "Numerical-advantage game state (10 vs 11). Why: score-state is the only game-state field; red cards don't feed any live state machine. Needed: red-card-to-state linkage. Later: feasible (derived from Card+Sub stream with caveats)." The Card stream already carries `subtype: 'Red'` and the team `side` — the linkage is a pure derivation.

## 2. Product decision (architect defaults, vetoable)

1. **Dismissals = Red cards only.** A second yellow must be tagged `Red` to dismiss (the app's existing Card convention — a second yellow is shown as red in practice); Yellow never dismisses. Documented caveat: a missed re-tag under-counts.
2. **Team size 11; `advantage = our − opp`** (positive = WE have more players on the pitch).
3. **Our side deduplicates by `playerId`** (a second Red to the same player is a data error → `duplicate-dismissal` audit flag, counted once). **Opponent side counts per event** — no opponent roster exists, so two reds are two players; the model cannot check on-pitch status, and the accepted caveat (a red shown to an already-substituted player over-counts) is documented in the spec and the metric note. This is exactly the "with caveats" the NC forecast.
4. **Cards without usable time or side are audited, never guessed** (`card-without-time` / `card-without-side`); a card at/after the window end is flagged and has no segment effect.
5. **Match window** = the PSD's end convention (`clockBaseSeconds` when > 0, else the max event `matchSeconds`/`time`; both absent → zero-length window, `match-end-unresolved`, final state null — never fabricated).
6. **Sub events are NOT consumed.** Normal substitutions are 1:1 and leave the count at 11; the advantage state needs only dismissals. (The NC's "Card+Sub stream" caveat referred to on-pitch verification, which the accepted caveats in 3. cover more honestly than a half-derivable interval model.)

## 3. Definitions

- **Segment**: a window `[start, end]` with constant on-pitch counts. Segments tile `[0, matchEnd]`.
- **secondsByState**: exact seconds at `advantage === 0` (level), `> 0` (ourUp), `< 0` (oppUp).

## 4. Surfaces

### 4.1 src/advantage-engine.js (NEW — pure UMD, analytics.js pattern)

- `computeAdvantageState(session)` → `{ matchEnd, segments, final: { our, opp, advantage }, secondsByState, audit }` (final nulls on a zero-length window).
- No schema change; no inputs beyond the existing Card stream and the clock.

### 4.2 src/analytics.js (envelope)

- `resolveAdvantageEngine()` (call-time window/require resolution — the duelMetricsFor pattern) consumed inside `computeMatchAnalytics`; the envelope gains `advantage: { spec, final, minutesByState: { level, ourUp, oppUp } (1-dp), audit }`, `null` when the engine is absent (cells empty downstream, never fabricated). Single implementation stays in the engine module.

### 4.3 src/analytics-view.js

- Two rows appended to the Level-2 team table: **'On pitch (final)'** (our, opp) and **'Minutes with extra player'** (ourUp, oppUp); empty-string cells when the field is null (the `String(r[1])` renderer makes pre-guarding mandatory).

### 4.4 Docs

- `docs/metric-specification.md`: dated NC-15 amendment note at the NC-15 entry (the accepted caveats of §2.3 restated).
- Spec file (this document). **No CSV change** (state is derived and view-level; the season export already carries redCards counts).

## 5. Prohibitions

1. No second advantage derivation outside the engine; no Sub-stream consumption in this increment.
2. No schema bump, no tagging duty, no CSV growth.
3. No fabricated state: unresolved windows/cards yield audit flags + empty cells.

## 6. Acceptance

1. New suite `tests/advantage-engine-tests.js` (W2E series, ~30 checks): segment/final/secondsByState hand oracles, audit flags, purity + determinism, envelope + view + index.html wiring pins, NC-15 note pin, no-CSV-change pin.
2. Full battery green (52 → 53 suites) with zero width-pin movement expected (this increment touches no CSV).
3. Live QA: tag a Red card for each side → the analytics view shows the final state and advantage minutes.
