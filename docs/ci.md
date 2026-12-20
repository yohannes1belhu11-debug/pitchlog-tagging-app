# ci.md — CI battery on every PR and push to main (task D1)

> Builder-owned doc (task D1, single-builder model). Workflow:
> `.github/workflows/ci.yml`. TESTING_STRATEGY.md §3 names this the CI
> gate; this doc is its operating manual.

## 1. What CI runs

The workflow **CI — regression battery** runs the FULL regression battery —
the same `npm test` (`scripts/run-tests.js`) the local PUSH-GATE runs — on
every **pull request** (any target branch), every **push to `main`**, and
manually via `workflow_dispatch`. Steps: check out → Node 24
(`actions/setup-node@v4`) → restore the jsdom scratch cache → `npm run
setup-tests` on a cache miss → `npm test` (must exit 0). Checkout is **full-history**
(`fetch-depth: 0`): the battery is not purely working-tree —
`tests/f2-f3-fix-check.js` reads the pre-F2/F3 renderer via
`git show 0732b35:src/renderer.js`, which a shallow clone cannot serve
(run 49527050053 went 41/42 on a depth-1 clone for exactly this reason;
this repository's history is small, so the full clone costs ~1 s). **Why Node 24:**
the jsdom 30.0.1 pinned in the committed scratch lockfile requires Node
`^22.22.2 || ^24.15.0 || >=26.0.0`; 24 is the major the battery is
verified on locally (v24.23.0). (The task packet's initial Node 20 was
disproved by the first CI run, 49523042913: jsdom fails to load on Node
20 and 32 suites exit 2 — npm had only warned EBADENGINE at install.)

Least-privilege `permissions: contents: read`; no secrets
(the repository is public and the battery needs none); job timeout 15 min
(local wall time ~5 min); superseded runs on the same ref are cancelled via
a `concurrency` group.

**The battery needs only Node and the jsdom scratch** — no root `npm ci`,
ever. `npm run setup-tests` installs from the committed
`tests/.jsdom-scratch` lockfile (jsdom only, 38 packages); Electron and
electron-builder are never downloaded. Verified for this task: the local
battery ran green in a workspace with NO root `node_modules` present.

## 2. Cache behavior

`actions/cache@v4` caches `tests/.jsdom-scratch/node_modules` keyed on
`runner.os` + the hash of `tests/.jsdom-scratch/package-lock.json`.
- **First run / cache miss** — the install step runs `npm run setup-tests`
  from scratch; a green miss run is the proof the battery needs nothing
  but the committed lockfile.
- **Cache hit** — the install step is skipped; the restored tree is exactly
  what `npm ci` produces from that lockfile (the key IS the lockfile
  hash), and `run-tests.js`'s own preflight still verifies jsdom presence
  before any suite runs.
- If a cached scratch is ever suspected corrupt, change the key prefix in
  a reviewed change — the next run re-installs from scratch.

Both paths are now proven in CI on the same committed-lockfile key
(`jsdom-scratch-Linux-e57b…`): run 49534787975 (merge push) MISSED (its job
started ~2.5 min before run 3's save completed — a race, not a defect), ran
`npm ci` — "added 38 packages in 2s" — went 42/42 GREEN and saved the entry;
run 49536218069 HIT ("Cache restored successfully", 2.6 MB), SKIPPED the
install step via the `cache-hit != 'true'` guard, went 42/42 GREEN (271s)
and saved nothing ("Cache hit occurred on the primary key, not saving
cache"). One benign platform warning observed in the logs: GitHub flags the
v4-pinned actions (checkout/setup-node/cache) as running on the deprecated
Node 20 runtime (forced to Node 24 platform-side) — an actions-major bump is
an optional future change, not urgent.

## 3. Relationship to the local PUSH-GATE

The PUSH-GATE (`scripts/push-gate.sh` → `.git/hooks/pre-push`) stays
MANDATORY on every clone (DEVELOPMENT_RULES.md §2). CI does not replace
it — it closes the "hook not installed / hook bypassed" gap and makes the
same gate team-visible. **CI is advisory to the architect's review
verdict; the owner merges.** A green CI run is NECESSARY, never
SUFFICIENT, for a merge — the owner-QA boundary stays where
TESTING_STRATEGY.md §5 draws it.

## 4. How to read a red run

Open the failed check on the PR (or the Actions tab): each suite prints one
`PASS tests/<suite>.js (Ns)` line and the summary reads
`REGRESSION BATTERY: 42/42 suites GREEN (Ns total)` — the count grows as
suites are added; `run-tests.js` auto-discovers `tests/*.js`, so landing a
new suite requires NO change to this workflow. A red suite prints its last
30 lines in the job log and fails the check — triage by the failing suite
name first, exactly as locally. If CI is red where local was green,
suspect runner-vs-local differences first (Node version, working
directory) and fix within the workflow file's boundaries — that is
exactly how run 49523042913 (Node 20) was diagnosed and fixed.

## 5. Deliberate non-goals (TESTING_STRATEGY.md §5)

No Electron install, no `npm run dist` packaging (owner task W2-g), no
real paint/layout, native dialogs, or video decoding. CI enforces exactly
what the battery enforces — nothing more.


## W2-g: Windows installer build (release-win.yml)

Workflow: `.github/workflows/release-win.yml` — **READY, not yet committed**:
the architect's PAT lacks the Workflows permission and GitHub refuses
workflow-file creation without it, so the file ships alongside this PR
(`download/release-win.yml`) for the owner to add with a workflow-scoped
credential or via the web UI (create `.github/workflows/release-win.yml`,
paste, commit). Register row W2-g asks the
owner to run `npm run dist` on a Windows machine and smoke-test the
`release/` artifacts; this workflow removes the BUILD half of that burden —
a **windows-latest** runner runs the SAME command (`npm ci` from the
committed lockfile, then `npm run dist` from the committed package.json
electron-builder config) and uploads the NSIS installer as the workflow
artifact `MatchTag-windows-installer` (30-day retention). The owner's
remaining manual step — download + install + smoke test — is documented in
`docs/W2-G-INSTALL-CHECKLIST.md`, and the row closes on the owner's
confirmation (the register's manual-install requirement stands).

Design law (same as ci.yml): CI is NOT a second implementation — the
committed config stays the single source of truth, and artifacts are NEVER
committed (D4: `release/` is gitignored; they live only in the workflow
run). Triggered on pushes/PRs touching the app or its build config and on
`workflow_dispatch` (so the owner can produce a fresh installer at any
time — once the file lands). Note: `electron` is pinned to the exact
lockfile-resolved version (31.7.7, this PR) — electron-builder cannot
resolve a range (defect caught by the local config probe before any CI
round-trip; config validated on Linux through packing).
