# Opponent Scout — V1.0 Specification (P3 item, "return-fixture view")

**Document ID:** `PitchLog-OPPONENT-SCOUT-v1.0`
**Engine:** `src/opponent-scout.js` — UMD (`window.OpponentScoutEngine` in the
renderer, loaded AFTER `shot-map.js` and BEFORE `renderer.js`; `module.exports`
in Node). Surface: Season view — the Shot map section gains an opponent filter
and a results strip.

## 1. What this stage delivers (and what it deliberately is not)

The Season view already plots every tagged shot/goal across ALL loaded matches.
For a coach preparing a return fixture, "everything we created vs THIS opponent"
is the scouting question. V1 delivers exactly that, read-only:

- an opponent filter (select) on the Shot map section — `All opponents`
  (default, today's behavior unchanged) or one entry per opponent played;
- a results strip for the selected opponent — match sessions, W/D/L,
  goals for/against — from the SAME result machinery the season engine owns;
- the two-pitch shot map and its situation tallies re-rendered from ONLY the
  selected opponent's match sessions.

It is NOT a new metric, NOT a new capture flow, and NOT a scouting database.
Every number is a tally or sum of already-recorded data (the honest-data laws
apply: unavailable → '—' / explicit note, never a guessed zero).

## 2. House laws (binding)

1. **One implementation.** The map is `ShotMapEngine.computeShotMap` fed the
   FILTERED session list — never a re-implementation. Situation tallies are
   `ShotMapEngine.computeSituationCounts` over the filtered events. Results and
   scores come from the Player & Season Core output (`PS.matches[].result`) —
   never re-derived from raw events.
2. **Read-only.** Sessions, `PS`, and events are never mutated. Deterministic:
   two calls with the same inputs produce deep-equal output; no clocks, no
   randomness.
3. **Grouping by name.** An opponent is `String(session.matchInfo.opponent)`
   trimmed; an empty/unset name groups as `(no opponent)` (honest — the analyst
   sees the group exists). First-appearance order.
4. **Honest results.** W/D/L and goals are summed from `PS.matches[]` records
   whose opponent matches the group (the PS result source — MANUAL or CHAIN —
   is the engine's authority). No PS (engine absent / null) → the strip shows
   `no result data`; goals with no scored record → `—`. Duplicated session
   loads are NOT counted twice in results: PS matches are unique-match records;
   the strip states both counts when they differ (n match sessions vs m unique
   match records).
5. **Escaping.** Every user-derived value interpolated into HTML goes through
   the engine's escaper (opponent names are user data).
6. **Self-disabling wiring (the K1 law).** If `window.OpponentScoutEngine` is
   absent, the Season view renders exactly as today (All-opponents map, no
   filter, no strip) — no crash, no blank section.

## 3. Engine API

- `listOpponents(sessions)` → `[{ name, sessionCount, sessionIndexes }]` in
  first-appearance order (pure grouping only — cheap enough for the select).
- `computeOpponentBlock(sessions, sessionIndexes, PS)` → one block:
  `{ name, sessionCount, sessionIndexes, result: {W, D, L, matched, noResult} | null,
  goals: {for, against, withScore} | null,
  shotMap | null, situations | null }` — map/situations computed via the
  ShotMap engine over the group's sessions/events; `PS == null` ⇒
  `result: null, goals: null`.
- `computeOpponentScout(sessions, PS)` → `{ opponents: [blocks in
  first-appearance order] }` — built from the two functions above (one
  implementation).
- `renderScoutStripHtml(block)` → escaped HTML for the strip (see §4).

## 4. The strip (rendered content)

`vs {name} · {n} match session(s)[ · {m} unique match record(s) when m ≠ n] ·
{W}W {D}D {L}L · Goals {gf}–{ga}` — with `no result data` replacing the W/D/L
span when `result` is null, and `Goals —` when `withScore` is 0. The map block
below it (rendered by `renderShotMapBlock`) already carries the situation
tallies; the strip never repeats them.

## 5. Suite contract

- `tests/opponent-scout-check.js` — RED-first, then green; plain Node.
  Oracles: grouping/order/no-opponent naming; result + goal sums through the
  REAL `computeSeason` (manual and chain sources); one-implementation proofs
  (block map ≡ `computeShotMap(filtered)`, situations ≡
  `computeSituationCounts(filtered events)`, JSON-deep-equal); determinism;
  no-mutation (sessions + PS deep-clone compare); PS-null degradation; strip
  escaping + content pins; UMD guards.
- `tests/shot-map-ui-check.js` extended: the filter wiring over the real
  index.html + renderer (select present, options in first-appearance order,
  default All, change re-renders the filtered map + strip, escaping, match
  removal resets a vanished selection).

## 6. Pin amendments (named record)

- `MS-W1` (matchday-squad-ui-check): the script chain gains `opponent-scout.js`
  after `shot-map.js`, before `match-analysis.js`. No other pin changes.

## 7. Docs carried

README feature list; `docs/ANALYST-GUIDE.md` Season view section (+ the PDF
deliverable regenerated); register P3 row dated note; worklog entry.
