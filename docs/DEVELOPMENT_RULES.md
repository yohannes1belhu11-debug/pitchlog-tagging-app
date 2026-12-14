# DEVELOPMENT_RULES.md — law for every developer on this repository

> Landed in `docs/` under the approved wave plan (T-A2), 2026-12-14. Consolidates the house laws that governed Stages 1–8 (see worklog + each spec's prohibitions section) with the multi-agent ownership model. Binding from the moment the owner approves the wave plan.

## 1. Identity of the project

Protect-first: preserving existing verified functionality outranks any new feature. No task may weaken a guarantee the battery currently enforces. Stability is never traded for speed.

## 2. Source of truth

GitHub `main` is the single source of truth. Local-only state is ephemeral (two data-loss incidents on record). Push often; never leave work in a workspace-only state; work only in persistent repo paths. The gate (`scripts/push-gate.sh` → `.git/hooks/pre-push`) is installed on every clone before the first push — no exceptions.

## 3. Branching

`main` is integration-only. All work happens on `feature/<TASK-ID>-<slug>` branched from the latest `origin/main`. Builders never push `main`; no force-push; no branch deletion; merge order is the architect's call. PRs are opened on github.com and merged by the owner only after an architect verdict (APPROVE / REQUEST CHANGES / REJECT) is recorded in the task register.

## 4. File ownership (the anti-conflict law)

- **Architect-owned (nobody else writes):** `src/renderer.js`, `src/index.html`, `src/main.js`, `src/analytics.js` (frozen outright), `src/preload.js`, `docs/worklog.md`, `CHANGELOG.md`, `package.json`, and all pre-existing (pinned) test suites.
- **Builder-owned:** exactly the NEW files their packet names (module + suite + spec doc). Two builders never share a file.
- **Integration hooks:** where a builder's feature must touch a shared file, the packet contains an exact patch specification; the builder develops against stubs/mocks, proves the module green, and the architect applies the hook, runs the gate, and records the §19-style delta. Builders never edit shared files themselves — not even "small" edits.
- **Docs:** builders draft NEW spec docs; `worklog.md` entries and `CHANGELOG.md` are written by the architect at integration time (append-history files are conflict magnets); `docs/export-data-dictionary.md` rows may be drafted as a patch file in the PR and are applied by the architect.

## 5. Commit and PR discipline

Commit message format (house style): `type: Stage N — summary (spec §refs)` with `type ∈ feat|test|docs|fix`. One logical change per commit; commit+push per phase on multi-phase tasks. Every PR description states: task ID, files touched, spec sections implemented, test evidence (the exact battery line), §19 deltas required (or "none"). PRs that touch files outside the ownership grant are REJECTED on sight.

## 6. Test-pin change control (the §19 process)

Pre-existing suites are contracts. When a legitimate change trips a pin: enumerate every failing assertion, justify each as a named delta with its spec clause (Stage 8 §19 items 1–10 are the precedent), apply the minimal edit, record the ruling in the governing spec, and let the gate prove nothing else moved. Silent pin edits, weakened assertions, or deleted checks are REJECTED and reported to the owner.

## 7. Security and data protection

No secrets in the repo (there are none today — keep it that way); no `.env` with real credentials; no new runtime dependency without an architect-reviewed justification (the app currently has ZERO runtime dependencies — that is a feature); no widening the preload bridge; no `nodeIntegration`/`contextIsolation` changes; no destructive file operations outside `release/`; never alter save/autosave semantics (including the synchronous `autosave:flush-sync` close path) without an owner-approved spec; never deploy/publish — distribution is the owner's act.

## 8. Honesty law (project-defining)

Every metric is a deterministic, hand-checkable count over tagged data with a completeness envelope. Nothing is estimated, extrapolated, or invented (metric spec P10; the NC registry documents what is NOT computable and stays not-computable until a spec lifts it). A completion claim without test evidence is a false report. If information is missing, ask — never fill gaps with assumptions.

## 9. Reporting

Every task ends with the packet's completion report (what was implemented, files created/modified, dependencies introduced, tests + exact results, known limitations, outstanding issues, commit hash, PR link). A developer never reports DONE without the battery line that proves it.

## 10. Change proposals

Need a different architecture? Submit a proposal: existing decision → why insufficient → alternative → affected modules/developers → migration → security → testing. No developer changes a shared contract unilaterally. Decisions inside a packet's stated boundaries are the developer's own; everything else escalates to the architect; scope/budget/security/major-architecture escalate to the owner.
