# CHANGELOG.md — MatchTag

> Landed in `docs/` under the approved wave plan (T-A2), 2026-12-14. Release-facing summary; the detailed engineering log remains `docs/worklog.md` (architect-owned). Version scheme: 0.x per package.json (currently 0.2.0; Stage 8 Phase D bumped 0.1.0 → 0.2.0).

## [0.2.0] — 2026-12-08 · Stage 8: pass end-location (measured metrics era)

**Added**
- Optional event field `endLocation {x,y}` (schema **v4 → v5**, additive migration; newer files refused; unknown keys preserved).
- End-point tagging UX on the detail-panel pitch and the floating pitch dock: Start/End mode chips, "Click sets:" legend, hollow end dot + dashed segment, Clear end; any tag can opt in via the "End-point tagging" editor checkbox (`endPoint` capability flag; default for Pass-family tags per spec §5).
- `pass-endlocation.js` measured engine (pure): progressive passes (dx ≥ 0.25 toward target goal under T2 orientation), switches of play (channel-pair), final-third entries via pass — each with completeness envelopes (`Measured on N of M`) and explicit exclusion accounting (`noStart/outOfRange/invalid`).
- Analytics-tab section "Pass End-Location (measured)" with whole-match scope, constants echo, per-side and per-label tables, honest n/a on partial data.
- CSV tails: standard match (+4 cols), full-analysis 41 cols, season events 23 cols, season player 67 cols; `export-data-dictionary.md` updated in the same commits.
- 2 new suites: `pass-endlocation-tests.js` (62 hand-computed oracles), `pass-endlocation-ui-check.js` (55 checks) — battery 40 → **42**.

**Fixed**
- §19 pin rounds 1–3b: 11 pre-existing suites updated as named, recorded deltas (header-tail, CSV-width, schema-version pins; TS-S3 flatness pin gained the authorized `endPoint` exception). Engine, frozen analytics, and taxonomy untouched.

**Docs**
- `pass-endlocation-specification.md` V1.1 (§18/§19 amendments); metric spec V6.0 cross-note; README v0.2.0 known-limits refresh; checkpoint `pitchlog-pass-endlocation-v1` = `c00f166`.

## [0.1.0] — 2026-12-08 · Stages 1–7 baseline

- v1 skeleton: local video playback, one-click/keyboard tagging, custom tags, event log, session save/load (atomic + `.bak`), CSV export.
- R1: first-class `outcome` field (schema v4; Duel/Press/Turnover/Cross). R2 rounds: export naming/sanitization, data-quality checks, persistent global tag library, autosave hardening (atomic writes, recovery, sync flush, power events, safe-close), squad roster + matchday squad, integrity helpers.
- Stage 4A–4C: match-analysis dashboard, interactive filtering, floating tactical board, print-ready coach report (M4 printToPDF after the print-defect fix).
- Stage 5/6: tactical sequences audit + per-sequence transition attribution (M3).
- Stage 7: YouTube live source (loopback http origin fix F1 after the error-153 QA finding), detached video window.
- Battery grew to 40 suites; PUSH-GATE (pre-push full battery) instituted after the recycle-loss incidents.

<!-- Future entries: one section per stage, written by the architect at integration. -->
