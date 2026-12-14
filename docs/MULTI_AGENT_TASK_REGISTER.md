# MULTI_AGENT_TASK_REGISTER.md — live register

> Central tracking register (master-instruction phase 10). Statuses: NOT STARTED · READY FOR ASSIGNMENT · ASSIGNED · IN DEVELOPMENT · BLOCKED · READY FOR REVIEW · UNDER REVIEW · APPROVED · INTEGRATED · REJECTED. "INTEGRATED" = reviewed + merged + battery-verified on merged main. Updated by the architect only.

**Baseline:** `origin/main` = `65e2016` (T-A2 governance docs landed; gate GREEN 42/42, 286s) · battery 42/42 GREEN · no open critical defects.

**Model (2026-12-14):** owner adopted the **single-builder model** — no multi-agent waves. One builder works tasks sequentially in the order below; all branch/PR/gate/ownership laws unchanged.

| ID | Task | Developer | Branch | Files owned | Depends on | Status | Last update | Blockers | Tests | PR | Integration |
|---|---|---|---|---|---|---|---|---|---|---|---|
| T-00 | Stage 8 owner QA close (§13/§16) | Owner | n/a (main) | none (manual QA) | – | VERIFICATION IN — AWAITING OWNER QA | 2026-12-14 | owner QA verdict only | independent battery re-run 42/42 GREEN (286s; PE 62/62, UI 55/55) recorded at 48ac07e | n/a | closes Stage 8 when owner QA passes |
| T-A1 | Worklog dedupe (~585 duplicated lines) | Architect (parallel session) | main (docs-only, gated) | docs/worklog.md | – | **INTEGRATED** | 2026-12-14 | – | gate green at 48ac07e | n/a | commit `48ac07e`; reviewed lossless by architect (every removed block maps 1:1 to a surviving newest-first entry) |
| T-A2 | Land 8 governance docs into docs/ | Architect | main (docs-only, gated) | docs/*.md (new) | T-A1 | **INTEGRATED** | 2026-12-14 | – | gate GREEN 42/42 (286s) on landing push | n/a | commit `65e2016` (on origin) |
| D1 | CI pipeline (battery on PRs + main) | Builder (sole developer) | feature/D1-ci-pipeline | .github/workflows/ci.yml, docs/ci.md | none — starts immediately | ASSIGNED (packet issued 2026-12-14) | 2026-12-14 | – | new: workflow runs battery on PR | – | pending |
| D2 | Touchline end-point (lift documented descope) | Builder (sole — sequential, 2nd task) | feature/D2-touchline-endpoint | src/touchline-endlocation.js, tests/touchline-endlocation-check.js, docs/touchline-endlocation-specification.md | T-00 (owner QA) + D1 | READY FOR ASSIGNMENT (hold for T-00) | 2026-12-14 | T-00 | new suite RED→GREEN | – | pending |
| D3 | Duel outcome metrics (NC-11 completion) | Builder (sole — sequential, 3rd task) | feature/D3-duel-outcome-metrics | src/duel-metrics.js, tests/duel-metrics-tests.js, docs/duel-metrics-specification.md | D2 integrated | READY FOR ASSIGNMENT (hold for D2) | 2026-12-14 | D2 | new suite RED→GREEN | – | pending |
| W2-a | NC-5 big-chance qualifiers (schema v6) | TBD wave 2 | TBD | new qualifier-group machinery | owner product call; serialized | NOT STARTED | 2026-12-14 | wave-2 decision | – | – | – |
| W2-b | NC-9 counter-press context (schema v6) | TBD wave 2 | TBD | same machinery as W2-a | W2-a (serialized) | NOT STARTED | 2026-12-14 | W2-a | – | – | – |
| W2-c | NC-14 own-goal flag (schema v6) | TBD wave 2 | TBD | taxonomy + score protocol T3 note | W2-a (serialized) | NOT STARTED | 2026-12-14 | W2-a | – | – | – |
| W2-d | NC-13 minutes/per-90 model | TBD wave 2 | TBD | new engine + Sub/FT conventions | owner product call | NOT STARTED | 2026-12-14 | – | – | – | – |
| W2-e | NC-15 numerical-advantage state | TBD wave 2 | TBD | derived state engine | owner product call | NOT STARTED | 2026-12-14 | – | – | – | – |
| W2-f | renderer.js decomposition (quiet stage) | Architect | dedicated branch | renderer.js + extraction modules | D2/D3 integrated | NOT STARTED | 2026-12-14 | scheduling (blocks all renderer-touching work while open) | battery must stay 42+ green, zero behavior change | – | – |
| W2-g | Windows installer verification (`npm run dist`) | Owner (Windows machine) | n/a | release/ artifacts (never committed) | D1 (CI green first) | NOT STARTED | 2026-12-14 | owner action | manual install smoke test | – | – |

**Integration log (append-only, architect):**
- 2026-12-14 — Register established at audit baseline `1f5019c`. No tasks integrated yet under the new branch/PR model. Stage 8 code on main, gate green, owner QA outstanding.
- 2026-12-14 — Remote moved `1f5019c` → `48ac07e` (parallel architect session). Contents verified: (1) T-A1 worklog dedupe (−585/+19, docs-only) — reviewed lossless, T-A1 INTEGRATED; (2) third parallel-build incident recorded — a duplicate Phase C change set built on `626e889` was BLOCKED by the PUSH-GATE (non-fast-forward) and discarded; its hash appears in NO ref (this is the "b6c5d17" of the corrupted dispatch fragment — never part of history, no alignment action needed); (3) checkpoint tag filed at `c00f166`; (4) independent battery verification 42/42 GREEN (286s) recorded. Local main fast-forwarded cleanly.
- 2026-12-14 — T-A2 executed: 8 governance docs landed in `docs/` + worklog entry, commit `65e2016`, PUSH-GATE GREEN 42/42 (286s), on origin. D1 packet issued to the builder. "Stage 8 = persistence/marker CSV/JSON export" from the corrupted fragment is NOT real backlog: persistence and the four CSV exports shipped in the R2 era; sessions already save as JSON; no such spec, commit, or worklog entry exists. If a new marker-export requirement exists, it is a Stage 9 candidate requiring an owner decision + spec.
- 2026-12-14 — Owner adopted the single-builder model (no multi-agent waves; the parallel-rehearsal framing is dropped). Builder task order: **D1 → D2 → D3** (D2 still holds for T-00 owner QA). All governance laws unchanged: gate-hook-first, branch/PR, file ownership, no force-push, architect review before merge.
