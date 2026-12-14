# TESTING_STRATEGY.md — MatchTag v0.2.0

> Landed in `docs/` under the approved wave plan (T-A2), 2026-12-14. Verified at audit commit `1f5019c`.

## 1. The battery

`npm test` → `scripts/run-tests.js` runs every `tests/*.js` suite sequentially in plain Node from the repo root; one line per suite; non-zero exit if ANY suite fails; failed suites print their last 30 lines. Current size: **42 suites, ~2,540 `ok()` assertions, ~4.7 min wall time**. Environment: the jsdom scratch (`npm run setup-tests`; its `package.json` + lock are committed so any clone reproduces it). Tests do NOT need Electron — they exercise modules via `module.exports` and UI behavior via jsdom/static source checks.

## 2. Suite taxonomy

1. **Engine oracle suites** — hand-computed, exact expected values (`pass-endlocation-tests.js` 62 checks; `analytics-engine-tests.js`; `player-season-tests.js`; `recent-form-tests.js`; `spatial-engine-tests.js`; `sequence-attribution-tests.js`; `match-analysis-model-check.js`; `matchday-sim.js`). Every new computational module gets one of these FIRST (RED-first: written against a stub, shown failing with expected failure names, then implemented to green — house law since Stage 1).
2. **UI/static check suites** — jsdom + source-text assertions following the established harness patterns (`*-ui-check.js`, `tag-*`, `touchline-*`, `workspace-ui-check.js`, `renderer-wiring-check.js`, …). They pin markup ids, class hooks, script load order, and visible strings (honest-naming grep included). jsdom limitation acknowledged in-suite: no CSS layout/paint, no real IPC or disk — those stay owner-QA items.
3. **Process/contract suites** — `tag-library-main-check.js` (main-process behavior incl. schema-version pins), `roster-persistence-main-check.js`, `autosave-safety-check.js`, `load-session-guard-check.js`, `f2-f3-fix-check.js`, `r1/r2a/r2b` regression rounds, `integrity-harness.js`, `video-seek-domain-check.js`, `video-volume-check.js`.

## 3. Gates

- **PUSH-GATE** (local, mandatory): `scripts/push-gate.sh` as `.git/hooks/pre-push` — full battery before any non-deletion ref update; red = blocked. Install step after every fresh clone: `cp scripts/push-gate.sh .git/hooks/pre-push && chmod +x .git/hooks/pre-push`.
- **CI** (wave-1 task D1, pending approval): same battery on every PR + push to `main`; closes the "hook not installed" gap and makes the gate team-visible.
- **Owner QA**: manual, spec-driven acceptance lists (§16-style) after builder verification — the only place real Electron behavior (dialogs, paint, IPC, disk, YouTube embed) gets confirmed.

## 4. Rules for new tests

1. RED-first for new modules: suite authored against a stub, expected failures shown, then implementation. (Stage 8 Phase B is the canonical example.)
2. New suites are ADDITIVE; they never delete or weaken existing assertions. Pin changes go through the §19 ruling process only (DEVELOPMENT_RULES.md §6).
3. Determinism + purity are asserted, not assumed (deep-compare before/after; double-run byte-identical — Stage 8 pattern).
4. Every exported module API gets: happy path, boundary values, invalid-shape → explicit exclusion counting, and a migration round-trip check if it touches persisted data.
5. Suite naming: `tests/<feature>-tests.js` for engines, `tests/<feature>-ui-check.js` for UI/static.
6. A PR whose only test change weakens coverage is REJECTED. Test counts may grow per stage (40 → 42 in Stage 8); they may never shrink.

## 5. What the battery deliberately does NOT cover

Real paint/layout, native dialogs, actual file system effects, video decoding (stubbed), YouTube iframe internals, installer packaging. These are covered by owner QA checklists and the (pending) Windows-installer verification. This boundary is stated in-suite and must stay honest — it is why owner QA is a mandatory stage, not a formality.
