# PitchLog — Worklog (durable copy)

> **Why this file exists:** the project worklog previously lived only in the
> sandbox workspace and was destroyed by every sandbox recycle (8+ so far).
> From 2026-12-03 it is committed to the repository — only what is on GitHub
> is durable. **Reconstruction notice:** entries below are rebuilt from the
> durable record (spec §10/§13 completion records, commit history, and the
> 2026-12-03 M3 gate verdict); the original prose was lost.
>
> **Rule going forward:** every milestone appends its entry IN THE SAME
> COMMIT as the milestone.

---

## 2026-12-15 — D1 follow-up: packet-C.7 cache round-trip CLOSED by post-merge CI runs (evidence recorded)

- The optional-outstanding C.7 item (cache round-trip verification) is closed —
  no manual re-run was needed: the two post-merge pushes to `main` exercised
  both cache paths on the SAME committed-lockfile key
  (`jsdom-scratch-Linux-e57b…`).
- Run 4 (49534787975, merge push `88097bf`): `Cache not found` (its job
  started ~2.5 min before run 3's save completed — a race, not a defect) →
  install step ran `npm ci`: "added 38 packages in 2s" (the scratch is 38
  packages / ~3 MB) → battery 42/42 GREEN → entry saved ("Cache saved with
  key: jsdom-scratch-Linux-e57b…").
- Run 5 (49536218069, records push `d637052`): `Cache hit` → 2.6 MB
  restored in ~1s → install step SKIPPED by the `cache-hit != 'true'`
  guard, exactly as designed → battery 42/42 GREEN (271s) → post step saved
  nothing ("Cache hit occurred on the primary key, not saving cache").
- Also captured from the run logs: GitHub flags the v4-pinned actions
  (checkout / setup-node / cache) as running on the deprecated Node 20
  runtime (forced to Node 24 platform-side). Benign today; an actions-major
  bump stays an optional future change, consistent with the register's
  earlier "optional bump later" note.
- Records-only commit; the PUSH-GATE re-proves the battery on main at push.

## 2026-12-15 — Stage 9 / D1 integrated: CI battery now runs on every PR and every push to main (PR #1, squash `88097bf`)

- First branch/PR integration under the single-builder model: builder delivered
  `feature/D1-ci-pipeline` (`920e1f1` → `bf18043` → `a655570`, gate-gated at each
  push); architect reviewed each state in clean worktrees — scope exactly the two
  owned files, packet C.1–C.8 verified, battery 42/42 GREEN (285–286s) per state —
  and issued APPROVED; owner squash-merged PR #1. Merged tree byte-identical to
  the reviewed head.
- CI runs the SAME `npm test` battery as the local PUSH-GATE on every pull
  request and every push to `main` (`docs/ci.md` = operating manual). Law:
  CI is advisory to the architect's review verdict; the owner merges.
- Two §19-style in-boundary deltas accepted with run-ID evidence: Node 20 → 24
  (jsdom 30.0.1 engines `^22.22.2 || ^24.15.0 || >=26`; CI run 49523042913) and
  `fetch-depth: 0` (`f2-f3-fix-check` reads git object `0732b35`; run
  49527050053). Final CI run 49529785673: 42/42 GREEN, 4m56s,
  cache-miss-first-run proven, scratch cache saved. The optional packet-C.7
  cache round-trip re-run remains open (non-blocking; exercised on every CI run).
- Post-merge verification: battery on merged main re-proven by this records
  commit's PUSH-GATE. Next builder task: D2 (touchline end-point) — holds for
  T-00 owner QA (§13/§16).

## 2026-12-14 — Stage 9 prep (T-A2): governance docs landed; T-A1 dedupe reviewed and verified lossless

- Landed into `docs/`: SYSTEM_ARCHITECTURE, REPOSITORY_STRUCTURE, API_CONTRACTS,
  DATABASE_SCHEMA, DEVELOPMENT_RULES, TESTING_STRATEGY, CHANGELOG,
  MULTI_AGENT_TASK_REGISTER — the governance set from the architect audit, issued
  under the approved wave plan.
- T-A1 review (48ac07e): the dedupe was verified against the pre-dedupe file — every
  removed block (bottom-block entries, old lines 660–1225) maps 1:1 to a surviving
  newest-first entry; zero unique content lost; the misplaced Stage 8 built entry
  correctly refiled at the top. No further repair needed.
- T-00 note: the independent battery verification is recorded in 48ac07e (42/42 GREEN,
  286s, incl. pass-endlocation-tests 62/62 and pass-endlocation-ui-check 55/55);
  Stage 8 owner QA (§13/§16) remains the close gate.
- Builder next: task D1 (CI pipeline) packet issued — independent, starts immediately.
  D2/D3 hold until T-00 owner QA closes Stage 8.

## 2026-12-08 — Stage 8 record repair: parallel-duplicate gate block, independent 42/42 verification, checkpoint tag filed

- THIRD parallel-build incident (cf. the M4-era discovery, the F1 re-land):
  a second builder assembled the full Phase C change set on 626e889 in
  parallel with the published build; its push was correctly BLOCKED by
  the PUSH-GATE (non-fast-forward; published history is authoritative,
  force-push forbidden). The duplicate was discarded; the published
  line (1f5019c) adopted.
- Independent verification on the adopted tree: full battery re-run —
  42/42 suites GREEN (286s), including pass-endlocation-tests 62/62 and
  pass-endlocation-ui-check 55/55.
- Record repairs (this commit + the tag): (1) the checkpoint tag
  pitchlog-pass-endlocation-v1 was recorded in the worklog at c00f166
  but never created/pushed — filed now at c00f166; (2) docs/worklog.md
  carried an accidental full duplicate of the entire file (header
  truncated "itchLog …") concatenated after the misplaced Stage 8
  built entry — deduplicated, and the Stage 8 built entry filed at the
  top per the newest-first convention.
- Owner QA remains the Stage 8 close gate (§13/§16).

## 2026-12-08 — Stage 8 built: pass end-location fields (Phases C+D) — owner QA next

- **Phase A** (`b7ffff8`): `src/pass-endlocation.js` UMD engine
  (`window.PassEndEngine`) — computePassEndMetrics: Progressive Passes
  (dx ≥ 0.25, side-aware, inclusive), Switches of Play (L↔R pair,
  side-agnostic), Final-Third Entries (via pass, side-aware); P4
  envelopes (den = total − noStart − invalid), P5 n/a at den 0, purity +
  determinism test-asserted; zone literals byte-copied from analytics.js
  (frozen file untouched). index.html tag placed between recent-form.js
  and season-csv.js per the §18 V1.1 ruling (RFU-2d left unmodified).
- **Phase B** (`626e889`): `tests/pass-endlocation-tests.js` — 62
  hand-computed oracles GREEN (RED demonstrated vs stub first);
  `tests/pass-endlocation-ui-check.js` authored RED as the Phase C work
  plan, held out as `.pending-phase-c` per the §19 sequencing ruling
  (PUSH-GATE blocks red pushes); spec §19 records the sequencing + the
  column-width pin inventory.
- **Phase C** (this commit): schema v5 (main.js — the ONLY authorized
  main.js delta: version, chain comment, v4→v5 normalize-or-null step);
  `buildEventBase` gains `endLocation: null` right after `location: null`;
  `normalizeTagFields` coerces endPoint (=== true only, presence-gated);
  defaults Pass/Key Pass/Cross gain `endPoint: true`;
  `newTagEndPoint` checkbox in the tag editor (add/edit/reactivate paths
  follow the interval pattern); detail-panel + floating-dock Start/End
  modes (Clear end, legend, hollow end dot, dashed segment, existing-data
  stays editable, Start is the default on panel open, touchline
  start-only); CSV tail-appends (match-events +3, full-analysis +5,
  season-events +3) with `locationZone` reused (no second mapping);
  Analytics-tab read-only "Pass End-Location (measured)" section (engine
  called exactly once, constants echoed from params, whole-match scope
  labeled); season-player +4 columns via window.PassEndEngine inside
  season-csv.js (eventsByPlayer sliced by the caller on the raw
  ev.playerId identity — never a second implementation). Dictionary +
  PSD §8.2 updated in the same commit.
- **§19 pre-existing-suite deltas** (all enumerated in spec §19, each
  commented at the check): script-chain (MS-W1, Phase A); CSV widths
  (matchday-sim S13 std 19→22 / full 36→41 / season 20→23 + CSV-STD-5
  exact header; r2a STD_HEADER/F4b/F9b/F9c; r2b STD20/F3/F4/F14/F16;
  r1 C20/C21/C-S5; season-csv-check SC-T2.2/2.3/2.6/4.2); schema-version
  pins (AS-S16; integrity-harness ×9 incl. the newer-version probe 5→6;
  roster-persistence ×6; r1 A1/A3/A10/A11/A12); payload-shape whitelist
  (f2-f3 F2-2c/2h gains endLocation:null).
- **Phase D** (same commit, time-boxed): README known-limits refreshed
  (stale v1 claims removed; touchline end-point limitation stated) +
  feature map; package.json 0.1.0 → 0.2.0; UI suite renamed into the
  battery (55/55 GREEN); engine smoke 34/34 (diagnostic, outside repo).
- One real defect found and fixed during integration: the season-csv
  Stage 8 tail was wired as a callable instead of the array it receives
  (`(peCells || …)` — caught by the r2a/r2b boots via a /tmp diagnostic
  harness, fixed, re-verified: season-player 67 cols × 6 rows, tail
  `passes_with_end_location,progressive_passes,switches_of_play,
  final_third_entries`).
- Commit + push per phase (A: `b7ffff8`, B: `626e889`; C+D landed as
  `3f9bdc7`+`99ef34f`, §19 test-delta rounds as `c00f166` — the gate
  caught the last three pins, all fixed as named, commented deltas and
  recorded in spec §19 items 9-10).
- **CHECKPOINT `pitchlog-pass-endlocation-v1` = `c00f166`** — origin/main,
  PUSH-GATE battery GREEN 42/42 at the push. Owner QA next per §13/§16;
  Stage 8 opens the measured-metrics era (NC-6/7/8 partial closure).

## 2026-12-08 — Stage 8 specified: pass end-location fields (NC-6/7/8) — spec V1.0, metric spec V6.0 cross-note; build order issued

- Feature selection: the owner picked **pass end-location fields (NC-6/7/8)**
  from the architect's grounded menu (1 tagging qualifiers · 2 end-location ·
  3 relatedEventId linkage · 4 multi-angle sync). Stage 8 opened.
- Ground truth (all verified at `868cc44`, clean tree): events already carry an
  optional start point `location {x,y}` (letterbox-mapped SVG clicks, panel +
  dock + touchline) with the zone DERIVED at analysis time from the fixed 3×3
  (`analytics.js` THIRDS/CHANNELS, T2 orientation, `'Unlocated'` bucket,
  min-sample 6); sessions are at schema v4 with unknown-key-preserving additive
  migration; tag objects carry optional metadata (color/size/mods/active) with
  `label` as the sole identity; exports are hardcoded column literals validated
  against `docs/export-data-dictionary.md` by the r2b suite; the detached
  window is video-only (all tagging through the one renderer path);
  `analytics.js` FROZEN.
- **Spec `docs/pass-endlocation-specification.md` (V1.0, APPROVED FOR BUILD):**
  one additive event field `endLocation` (schema v5 migration, v4→v5
  normalize-or-null, never inferred); one optional tag flag `endPoint` (defaults:
  Pass, Key Pass, Cross; tag-editor checkbox for custom tags; absent = old
  behavior); new UMD engine `src/pass-endlocation.js` (label-agnostic measured
  family over events with BOTH points: **Progressive Passes (measured)**
  dx ≥ 0.25 side-aware under T2 · **Switches of Play (measured)** L↔R channel
  pair · **Final-Third Entries (via pass)** third-crossing rule — P4
  envelopes + unattributed buckets on everything, P5 nulls, P7 no means/ratios
  in v1); UI is post-hoc on the existing event (detail-panel + dock Start/End
  mode; click path stays synchronous — autosave/undo/sequenceId untouched;
  touchline start-only in v1, stated honestly); CSV tail-append columns for
  match-events/full-analysis/season-events + 4 season-player columns,
  dictionary same-commit; Analytics-tab read-only section; README +
  version 0.2.0 housekeeping in Phase D.
- **Rulings:** the "two qualifier groups" recommendation (M-B5–B8 note) is
  superseded by measurement, NOT implemented — the §1.3 subtype axis is
  byte-untouched; line-breaks stay NOT-COMPUTABLE (no opponent structure);
  `analytics.js` untouched (new module, frozen-engine law); NC-6/7/8 status
  lifts at the implementation commit, not by the cross-note.
- **Metric spec V6.0 cross-note** applied (header note + §7 NC-8 inline clause)
  in the same commit. Battery plan: 40 → 42 (two new suites, RED-first);
  build phases A–D authorized; commit+push at every phase, persistent repo
  path only (loss forensics of 2026-12-08).

## 2026-12-08 — Stage 7 Round 2 CLOSED — owner re-QA PASS ("all good") on `187252d`

- The owner pulled `187252d` and re-ran QA on their real Electron machine:
  the verdict was **"all good"**. The §8 replay that had stalled at step 1
  on 2026-12-07 (YT embed error 153 on file://) now passes from step 1
  onward, and all three §11 extras passed: a local video opening,
  playing and SEEKING in the main window (the Range proof), the
  detach/reattach of a local video, and one M4 export sanity check.
- F1 is confirmed fixed in the field, not just in the battery. The
  loopback-origin design (spec §11 V1.1) is now the load-bearing fix for
  any future embed work; the §5.2 honest-error machinery was never at
  fault and required no change.
- Stage 7 (YouTube live source: watch + tag live) is CLOSED. Open items
  carried to the backlog: none from QA; the §11 waiver remains
  one-time/loss-driven per the 2026-12-08 ruling.

## 2026-12-08 — F1 re-landed (`187252d`) — gate review VERDICT: APPROVE; owner re-QA next

- **Loss forensic:** the builder reported the F1 build complete as commit
  `00361f8` (RED evidence + 40/40 battery + server smoke per its report),
  push blocked by a credential wipe. Forensics (2026-12-08): `00361f8`
  exists NOWHERE — not in any ref, reflog, dangling object, origin, or the
  /tmp workspace snapshot; no fix files anywhere on disk; the boot log
  shows a fresh sandbox (2026-12-08T13:15Z). The builder's working copy
  lived in a non-persistent location — the SECOND lost-build incident
  (cf. the M4-era parallel-build discovery).
- **Deviation ruling:** rather than re-relay another loss-prone
  round-trip, the ARCHITECT re-landed the fix directly in the persistent
  repo, from spec §11 + the builder's reported design (mediaUrlFor
  relative composition with the file:-document compat branch preserving
  the frozen VV-S3/VV15 assignment literals; a transient handoffUrl
  compose/restore at reattach so currentVideoUrl keeps its file: value
  for the detach handoff; the 153 mapping). Recorded as a ONE-TIME,
  loss-driven deviation from §10's builder-implements assignment; the
  §11 waiver scope was honored exactly (3 files, nothing else).
- **RED-first (reconstructed):** YTF1–YTF4 appended on the pristine
  `6fc0c53` tree → 122 passed / 4 failed, exactly YTF1–YTF4 (matching
  the builder's reported RED pattern), every pre-existing pin green.
- **GREEN:** workspace-ui-check 126/126 (122 → 126 per §11); full
  battery 40/40 suites (280s) — all frozen suites intact (VV-S3/VV15,
  integrity-harness stub-window flow, autosave, every WS scenario).
- **Functional smoke of the REAL server** (`scripts/f1-server-smoke.js`,
  diagnostic only, not committed): 21/21 — static 200/404/403(traversal
  refusal); /local-media 200/206×3 forms/416×2/404/400/405/HEAD with
  byte-exact Content-Range offsets; clean process exit (unref proof);
  the EADDRINUSE mechanism proven via once('error') and the shipped code
  demonstrably retried 8931→8932 with loadURL on the retried port (one
  double-require harness artifact documented in the smoke; unreachable
  in the single-require real app).
- **ONE commit `187252d`** on `6fc0c53`; PUSH-GATE battery GREEN at push
  (40/40, 280s); `origin/main == 187252d` verified. (The push needed the
  credential-helper re-set after the recycle wiped ~/.gitconfig — the
  established PAT flow, applied by the architect.)
- **Gate verdict: APPROVE.** §11 conformance: 127.0.0.1-only bind (no
  0.0.0.0 anywhere), ports 8931→8940 on EADDRINUSE with honest
  exhaustion failure, /local-media Range/206 + extension whitelist +
  is-file check, main-window loadURL from the listen callback, the
  detached window byte-untouched (YTF4), the whenReady block untouched
  (PM8 green), CSP/preload/IPC untouched, zero new IPC. Owner re-QA
  next: the full §8 list from step 1, PLUS a local video
  opening/playing/SEEKING in the main window (the Range proof),
  detach/reattach of a local video, and one M4 export sanity.

## 2026-12-07 — Stage 7 owner QA: F1 filed — YT embed fails on file:// (error 153); spec §11 fix issued

- Owner QA step 1 FAILED in real Electron: a valid pasted YouTube URL →
  `handleYouTubeError` fallback (an unmapped code). The §5.2 machinery
  worked exactly as designed (honest panel, transport reset, URL input
  reachable, no stranded mode) — QA paused at step 1; steps 2–8 pending
  the fix.
- Root cause (architect repro, `scripts/yt-repro/`, BOTH origins tested):
  the renderer loads from file:// → `location.origin` is "file://" → the
  IFrame API omits the `origin` param from the embed URL → YouTube refuses
  the session with **153** (undocumented sibling of 150). `playerVars`
  synthetics proven useless — `origin=null` → 153 after onReady;
  `origin=file://` → silent hang; `origin=https://www.youtube.com` →
  messages unreachable. A file:// page can never satisfy the embed's
  origin check AND receive the events: renderer-only fix IMPOSSIBLE
  (catch-22). The same repro over `http://127.0.0.1` passes onReady,
  duration, playback semantics with ZERO CSP violations.
- RULING: §3's "no main-process involvement" is FALSIFIED by reality;
  amended by spec §11 (QA FIX F1, V1.1): loopback http server in main.js
  (127.0.0.1 bind only, Range-capable `/local-media` with extension
  whitelist, `loadURL` for the MAIN window) + renderer video section
  composing the RELATIVE media URL + mapping 153; detached window stays
  file:// (§5.6); CSP unchanged; zero new IPC still holds. Fix waiver:
  main.js (server + load ONLY), renderer.js (media-URL + 153 ONLY), pins
  YTF1–YTF4 (122 → 126; YTF4 pins the detached window's loadFile as a
  regression guard).
- Build order issued to the builder: RED-first, ONE commit, PUSH-GATE →
  architect gate review → owner re-QA (the full §8 list + local-video
  seek/Range proof + detach/reattach + one M4 export sanity).

## 2026-12-07 — Stage 7 round 1 gate review (`364487e`) — VERDICT: APPROVE (one ruling recorded)

- Base verified: ONE commit `364487e` directly on the M4 close record
  `6c89ca5`; tree clean; GitHub still only `main` (the builder's
  `reproduction-archive` is local-only reference, re-created after its
  recycle).
- Waiver §9: EXACT — four files, +770/−6 (numstat): index.html 17+/1−
  (the §5.7 CSP line — EXACTLY `https://www.youtube.com` in `script-src` +
  `frame-src`, no other directive widened, no wildcard; the §5.1 URL
  affordance; `#youtubePlayerBox` hidden), renderer.js 331+/5− (video
  section + the two §5.4 tagging gates — see the ruling), styles.css
  88+/0− (pure append), workspace suite 334+/0− (pure append;
  pre-existing 112 pins untouched). preload, main.js, detached-video.*,
  engine, module, package.json untouched — zero new IPC by construction.
- RULING on the declared deviation: ACCEPTED. §5.4 textually mandates the
  mode-aware "a video source is loaded" gate (`getMatchSecondsFromVideo`),
  and the SAME "is the video actually usable" test lives inline at the two
  tagging gates — `buildEventTimestamps` and `finishInterval` — which the
  §9 anchor list (illustrative "≈") under-specified. The touch is exactly
  those sites; the local branch stays byte-identical (the TP-S9 literal
  `video.readyState >= 2` preserved INSIDE `finishInterval`), so every
  pre-existing suite passes UNMODIFIED. The alternative shapes both
  violate the spec: a shared helper would break TP-S9's source-level pin;
  leaving the gates local-only would break §5.4's "participates exactly
  like a local file". Note: `getMatchSecondsFromVideo` uses the small
  `videoSourceIsLoaded()` helper while the tagging gates inline the
  ternary — two shapes, one law; the difference is forced by TP-S9.
- Conformance §5.1–§5.9 reviewed line-by-line against the diff: parser
  pure (http(s) gate BEFORE URL construction — `javascript:`/`data:`
  never evaluated; host allowlist; exact 11-char ID; no network, no DOM);
  trio mode-dispatching with detached priority; guarded wrapper calls at
  EVERY site (the §15.6/§17.4 pattern); seekable-only seeks —
  live-without-DVR seek is a silent no-op and the scrub bar is disabled
  at duration 0 (§5.3/§5.5); §5.2 errors through the existing videoError
  panel (101/150 exact message, NO relink button, transport reset, mode →
  'none', URL input reachable via the yt-error-layout stacking) plus an
  honest offline failure for the API script; §5.6 detach disabled with
  the tooltip restored on teardown; §5.9 teardown-first local loading and
  the volume choice riding every source; §5.8 nothing blocks the
  VOD-after-live transition. Speed control is disabled in YouTube mode
  (no rate wiring in round 1) — honest state, within §4's out-of-scope.
- Independent runs on the build tree: workspace suite **122/122**;
  battery **40/40** (own run, 282s; plus the PUSH-GATE re-run at push).
- RED evidence: captured at the base `6c89ca5` pre-build — 112 passed /
  10 FAILED, exactly YT1–YT10, zero jsdom errors (commit body).
- Next: §8 owner QA (8 steps) → worklog close record → Stage 7 closes and
  the §9 waiver expires.

## 2026-12-07 — M4 owner QA 7/7 PASS — M4 CLOSED; Stage 5 closes WITH M4; Stage 7 build order issued

- Owner QA (§17.8, real Electron): ALL SEVEN CHECKS PASS — the button reads
  'Export PDF' and opens the save dialog with the sanitized suggested name;
  saving writes the PDF and opens it in the system viewer; white A4 with the
  §15.3 header line and all nine §13 sections, no browser URL/date stamps;
  an expanded sequence detail's §16.10 attribution block prints white and
  unsplit; cancel leaves no file, no error box, no stranded print-mode
  class; Ctrl+P with the dashboard open still yields the print-layout
  document; pagination sane (sequences start on a fresh page, no row
  splits). The §15.1 print-dialog defect that REOPENED Stage 5 is hereby
  RESOLVED.
- **M4 CLOSED** — build `006b4bf` (the builder's re-landed implementation,
  per the `0507e5d` resolution), gate review APPROVE (`4dbbc35`), owner QA
  this entry. Per the §17.7 closing law, **Stage 5 closes WITH M4**: the
  match-analysis era (§13–§17) is complete — built, gate-reviewed, QA'd,
  exported.
- Totals at the close commit: battery 40/40 suites; UI 114/114 (incl.
  MA-U19a–f); model 151/151; attribution 65/65. Engine anchor `1358cf50…`
  (1980L), module anchor `2cdaffc7…` (2151L). Backlog: F5 (index.html:573
  stale print-pathway comment — fix in a future index.html-touching
  milestone).
- **Stage 7 ACTIVATED** per the sequencing law
  (`docs/youtube-live-source-specification.md` V1.0, at `1c86cd6`): M4's
  §17.6 waiver has expired and the §9 waiver is now LIVE (index.html CSP
  line 36 + video-pane markup; renderer video section ONLY per the spec
  anchors; styles pure append; workspace-ui-check YT block). Build order
  issued to the owner's builder agent: round 1 = watch + tag live from ANY
  public YouTube URL (owner decisions §1 locked; tags align to the video;
  no latency countermeasures — §4 records what is out of scope), YT1–YT10
  appended RED-FIRST to `tests/workspace-ui-check.js` (112 → 122; battery
  stays 40 suites; the YouTube player is always a spy-stub in jsdom and
  every wrapper call site is guarded), ONE commit with the RED evidence in
  its body, PUSH-GATE, then architect gate review → owner QA (spec §8).

## 2026-12-06 — M4 gate review (`006b4bf`, re-landed on canonical main) — VERDICT: APPROVE

- The builder executed the `0507e5d` resolution exactly: reproduction work
  kept on a local-only branch (ls-remote confirms GitHub has only `main`),
  M4 cherry-picked as ONE commit `006b4bf` directly onto `0507e5d`; the
  docs sync and Stage 6 reproduction were discarded as builds (kept as
  evidence only).
- Waiver scope §17.6: EXACT — five files (preload +4, main +44, renderer
  +69, index.html one line, UI suite +144); styles.css, analytics.js,
  match-analysis.js, package.json and all docs untouched — engine anchor
  `1358cf50…` (1980L) and module anchor `2cdaffc7…` (2151L) verified
  unchanged.
- Conformance §17.1–17.5 reviewed line-by-line against the spec text:
  handler contract exact (PDF filter; fallback-sanitized defaultPath;
  canceled ⇒ `{ok:false, canceled:true}`; printToPDF A4, 0.4" margins,
  printBackground, displayHeaderFooter absent; fs.promises write;
  shell.openPath; exportCsv error convention); sanitizer fallback
  preserves legacy behavior for existing call sites; renderer diff
  confined to the print section (open-modal guard, §17.4 bridge guard,
  §15.3 header refresh, suggested-name composer from the §15.3 source
  fields — always non-empty, print-mode class held across the round-trip,
  button disabled/re-enabled in the finally, no renderer-side error UI);
  ZERO `window.print` call sites at HEAD; suite-hunk integrity: only
  MA-U17a/U17f rewritten in place, MA-U19a–f appended, MA-U17b/c/d/e/g
  untouched.
- Independent runs on the canonical tree: UI suite **114/114**; battery
  **40/40** (277s own run; plus the PUSH-GATE re-runs at push — three
  green runs on this tree).
- RED evidence: captured against the builder's own pre-build tree
  (106/114, base `5bf5bbb`) — transfers to the canonical base because the
  patched regions were verified byte-identical before the cherry-pick
  (recorded at `0507e5d`).
- Findings: **F5** (minor, backlog — not gate-blocking) index.html:573
  still describes the OLD §15 button pathway ("no IPC, no new dialog");
  the §17.6 waiver deliberately allowed only line 582, so the stale
  comment remains. Fix in a future index.html-touching milestone.
- Next: §17.8 owner QA (7 steps) → worklog close record → Stage 5 closes
  WITH M4 → Stage 7 (YouTube live, spec at `1c86cd6`) begins; its §9
  waiver activates at M4 close per the sequencing law.
- Postscript: the verdict-record push was initially blocked — the sandbox
  recycle wiped `~/.git-credentials` (the documented M2 failure class;
  confirmed store-absent; `gh` is not installed in the architect sandbox,
  so there is no PAT-free recovery path here). Fetch still works (public
  repo). The earlier 'token revoked by the rotation' hypothesis was too
  hasty — the store wipe alone explains the failure. `4dbbc35` (verdict
  record) and this postscript ride ONE gate push once a valid PAT is
  stored via the established method (`umask 077` → `~/.git-credentials`
  → `chmod 600`).

## 2026-12-04 — Parallel-build discovery: builder rebuilt Stage 6 + M4 on a stale clone; resolution issued

- The builder agent's environment was frozen at `995f37b` (cloned before the
  Stage 6 era; with credentials wiped it never re-fetched). Given the V6.0
  spec upload and "go", it treated the completion records as a build order
  and independently rebuilt: docs sync `096cd58`, Stage 6 `5bf5bbb`
  (analytics 1946→1983, module 2084→2183, its own 65-assertion suite
  27/17/21, RED 15/65→65/65, τ sensitivity = exactly the record's 9-pin
  set), M4 `721aa56` (waiver-exact 5 files, RED 106/114→114/114). Unpushed
  — its PAT was wiped; the push was blocked at the credential level.
- Gate verdict: the work is sound RED-first building and a genuine
  independent VALIDATION of the spec's reproducibility (same 65-assertion
  split and same 9-pin sensitivity set as the canonical `cc847fb` record)
  — but two of the three commits are REDUNDANT on the canonical line:
  Stage 6 is already built AND owner-QA'd 6/6 + closed (`cc847fb`,
  `43cf67e`), and the docs are already V6.0+ (the Stage 7 spec landed at
  `1c86cd6`). Pushing its 3 commits is impossible (non-fast-forward on a
  7-commit-stale base); force-pushing would erase the durable record and
  is forbidden.
- Verified applicability fact: the 5 §17 waiver files (preload, main,
  renderer, index.html, match-analysis-ui-check) are BYTE-IDENTICAL
  between `995f37b` and `1c86cd6` (empty diff checked), and the UI-suite
  baseline (108 checks) matches — so the builder's M4 commit `721aa56`
  applies cleanly onto current main.
- Resolution issued to the owner: land ONLY the M4 commit on current main.
  Path 1 (preferred): builder `git fetch origin` (public repo — no PAT
  needed), archive its work on a branch, `git reset --hard origin/main`,
  `git cherry-pick 721aa56` (RED evidence already carried in the commit
  body; base regions byte-identical so it transfers), verify 114/114 +
  battery 40/40, push through the gate with a fresh PAT. Path 2 (no PAT at
  hand): send `git show 721aa56` output to the architect for integration +
  gate + push. The Stage 6 reproduction and docs sync are kept as evidence
  ONLY and must never be merged (the builder's suite file collides by name
  with the canonical `tests/sequence-attribution-tests.js`).

## 2026-12-04 — Stage 7 specified: YouTube live source, round 1 (standalone spec V1.0)

- Owner product decisions locked (5): any public YouTube link; remote
  (tags align to the video shown — the 10–45 s stream delay is accepted);
  the same link reviews as VOD after the stream ends; local files remain
  a full second source; round 1 = watch + tag live only (DVR scrub UI,
  jump-to-event on live, detached-window YouTube, quality/latency tuning
  explicitly OUT — round-2 candidates).
- Spec authored: docs/youtube-live-source-specification.md (V1.0,
  standalone per the save-flow/spatial-heatmap pattern): official IFrame
  Player embed; a source-mode layer extending the renderer's existing
  getCurrentTime/getDuration/seekTo trio (renderer.js:1387–1402); CSP
  gains exactly `https://www.youtube.com` in script-src + frame-src
  (narrow amendment law, no wildcards); URL parser law (watch/youtu.be/
  live forms, 11-char ID, everything else rejected); embed-forbidden
  handling via the existing videoError panel; live seek guard (no-op on
  no-DVR streams); detach stays local-only; VOD-after-live honesty;
  clock/tagging semantics UNCHANGED (existing videoSyncOffset machinery).
- Zero main-process surface: no main.js/preload.js/IPC changes, no new
  files, no new dependencies.
- Pins YT1–YT10 appended to tests/workspace-ui-check.js; every existing
  suite must pass UNMODIFIED (video-seek-domain, video-volume,
  renderer-wiring, WS scenarios). RED-first; one-commit protocol;
  architect gate review → owner QA (spec §8).
- SEQUENCING LAW: implemented ONLY after M4 closes (waivers do not
  overlap). M4 remains the only open build order.

## 2026-12-04 — Print pathway escalated to defect: Stage 5 REOPENED, M4 opened (spec V6.0 §17)

- Owner corrected QA: 7/7 hands-on steps pass; the §15.1 dialog pathway is
  nonetheless escalated from accepted limitation to DEFECT by owner
  decision (no preview, no output control — not acceptable as the primary
  coach artifact path).
- Stage 5 (§16) REMAINS OPEN until M4 closes.
- M4 build order authored: spec V6.0 §17 — Export-PDF via main-process
  printToPDF (save dialog → system viewer = the preview); print CSS and
  the §15.7 Ctrl+P pathway unchanged; scoped waiver §17.6 lifts the
  protected-file law for exactly five files, expiring at M4 close.
- Division of labor (2026-12-03 directive) in effect: the owner's builder
  agent implements §17 in ONE commit with RED evidence; the architect
  gate-reviews; the owner QA's per §17.8.
- Docs-only commit; battery green at push.

## 2026-12-03 — Stage 6 owner QA: ALL SIX STEPS PASS — STAGE 6 CLOSED

- Owner hands-on QA: steps 1–6 PASS (block presence/absence rule; four
  §13.4-convention rows with engine counts incl. honest zeros; whole-match
  §13.4 team table unchanged; expand/collapse/switch one-block-at-a-time;
  Stage 5 detail behaviors intact; attribution block prints white, no
  page split).
- Print-dialog note (screenshot verified): the Windows system print dialog
  reports "This app doesn't support print preview". Diagnosis: expected
  Electron-on-Windows artifact — the renderer's guarded `window.print()`
  (renderer.js:5801, the Stage 4C §15.6 path) opened the native Windows
  GDI print dialog, whose preview pane is ALWAYS empty for calling apps;
  Chromium's thumbnail preview is simply not part of that dialog. It is
  NOT a defect in the app's print pathway or the print CSS — printing via
  the selected "Microsoft Print to PDF" proceeds normally and the
  ma-printing CSS applies to the output. Recorded as a known limitation,
  not a Stage 6 defect. Candidate follow-up (needs its own spec + owner
  approval; touches main.js/preload.js/renderer.js — all currently frozen
  surfaces): a Stage 7 `printToPDF`-based "Export PDF" action with a real
  preview.
- PROCESS (owner directive, effective from the next build item): division
  of labor — this agent owns the ARCHITECTURE + SPECIFICATIONS and the
  GATE REVIEW; implementation builds are executed by the owner's builder
  agent, then reviewed here before owner QA. Stages 4A–6 were built
  in-sandbox (on the record above); the split applies to all future
  build items, starting with any Stage 7.
- STAGE 6 CLOSED. Battery 40/40 at HEAD.

## 2026-12-03 — Stage 6 built: per-sequence transition attribution (M3)

- Build commit `cc847fb` (single commit — engine + module + styles + suite;
  the one-suite-file shape makes a split push carry a red suite, which the
  gate blocks). RED evidence pre-build: 22 pass / 35 fail — every failure
  the §16.10 surface, every pass an unchanged law.
- Engine (first sanctioned change since the freeze, scoped to §16.10 only):
  `sequenceAttribution` helper reusing `linkedCount` intra-sequence;
  `attribution` object on every A.sequences row with taus in params;
  1946 → 1980 lines; new anchor sha 1358cf50….
- Module: `sequenceAttributionModel` pass-through (never computes linkage);
  attribution block in the sequence detail (show rule: our PT/TO; §13.4
  labels; τ from engine params); 2084 → 2151 lines; new anchor sha
  2cdaffc7…. Styles +51 lines (screen + print laws). index.html and
  renderer.js UNCHANGED (§16.9 held).
- Suite: 65/65 (SA-E 27 / SA-M 17 / SA-U 21); oracle corrections during
  RED: whole-match den 3→4→5 (fixture grew PT@200 — the isolated
  τ-boundary probe that makes E2.1 load-bearing). Sensitivity demo (live):
  TAU_SHOT 10→15 fails exactly the 9 τ pins; byte-exact restore verified.
- Battery 40/40 at the build commit; pushed through PUSH-GATE. §10/§11
  completion records + this entry in the same docs commit.
- Remaining for Stage 6 close: owner hands-on QA (protocol to follow).

## 2026-12-03 — Stage 6 opened: M1 audit accepted, M2 spec V5.0 written

- Owner accepted the M1 scope ruling (intra-sequence only; exactly the §9.3
  four-relationship family; counts not ratios; engine-computed, module
  displays; index.html/renderer.js unchanged).
- M1 audit verified: `containsTransition` is label presence only
  (analytics.js:995-997); `linkedCount` (:736-752) implements metric spec
  §9.3 L(τ) verbatim (greedy backward, nearest preceding, linkage a
  function); τs declared TAU_SHOT=10 / TAU_TURNOVER=15 (:94-95) and exposed
  in params (:1932); sequences group ALL events by sequenceId (:980-985);
  module already joins engine rows into the detail (:877, :1708).
- M2 (this commit): dashboard spec → V5.0 (§1 Stage 6 clause; §10 SA-E/M/U
  test plan + FIXTURE LAW; §11 V5.0 addendum for new anchors; §12.13
  superseded; §13.8 one-exception clause; §16.2 freeze-lift scoped to
  §16.10; §16.9 rewritten for Stage 6; NEW §16.10 attribution law).
  metric-specification.md → §9.3 per-sequence application clause. Engine
  freeze lifted ONLY for the §16.10 surface — first sanctioned
  analytics.js change since the freeze.
- Next: M3 RED-first — `tests/sequence-attribution-tests.js` (SA-E/M/U),
  battery 39 → 40, then the engine surface + module display, gated push
  at every milestone.

## 2026-12-03 — Stage 5 owner QA: ALL SEVEN STEPS PASS — STAGE 5 CLOSED

- Owner executed the 7-step hands-on protocol in Electron on a real session
  (1 expand/close/switch · 2 seek walk · 3 path map · 4 open badge ·
  5 mixed-team rows · 6 print/PDF fidelity · 7 4B regression spot-checks):
  reported **all pass**.
- Known F1 pre-existing quirk (4B section-title drop after a filter change)
  was excluded from the regression bar by design — backlog candidate, not a
  Stage 5 defect.
- **Stage 5 (sequence exploration) is CLOSED** — owner QA was the final gate
  after the M3 code gate verdict (2026-12-03, APPROVE) and the first live
  PUSH-GATE exercise (272s, 39/39 suites GREEN).
- Carried into the backlog: F1 title fix, repo visibility decision (still
  publicly readable), optional PAT rescope (Contents read/write only).
- Environment note for future recoveries: a sandbox snapshot restore flipped
  every tracked file's mode bit to 755 (content untouched — `git diff`
  reported 0 insertions/0 deletions across 63 files). Neutralized with
  `git config core.filemode false` (clone-local); content verified against
  the module anchor sha. If status ever shows everything modified again
  after a recycle, check mode bits first.

## 2026-12-03 — Credentials restored; first live PUSH-GATE exercise (F3 partial)

- Owner supplied a rotated PAT (previous sandbox credentials died in recycle
  #8). Saved only in the remote URL of the local clone — never in a committed
  file, never echoed in output.
- Write access verified against the GitHub API before pushing (`push: true`;
  token in fact carries admin/maintain — broader than needed; a Contents
  read/write fine-grained token would suffice — owner may wish to rescope).
- Visibility re-probe: anonymous `ls-remote` on the repo still succeeds → the
  repository remains **publicly readable**. Visibility decision still open
  with the owner (recommendation on record: go Private).
- The recovery commits are then pushed through the freshly reconstructed
  `.git/hooks/pre-push` — the first live exercise of the gate (a completed
  push is itself the record that the battery ran green; the hook blocks red).

## 2026-12-03 — Stage 5 M3 independent gate review — VERDICT: APPROVE

- The coding agent's M3 report was treated as evidence and independently
  re-verified on a fresh clone at the pushed state:
  - State: HEAD = origin/main = `995f37b`, tree clean; module anchor sha256
    `8b9db18215ac3fbe88d200a25ad40b1ba3f5b90f9a092b9aff3142e92f23063c`,
    2084 lines.
  - Boundaries: `9525d63..995f37b` touches exactly 5 files; `index.html`,
    `renderer.js`, `analytics.js`, the protected files and `package.json`
    untouched (§16.9 held).
  - Suites (own runs): model **151/151**, UI **108/108**; battery **39/39
    GREEN** (272s).
  - RED-first re-verified by swapping the pre-A module back in: **141/151**
    with exactly the 10 MA-M16 failures (M16.1–9, M16.12; M16.10/11 vacuously
    green pre-implementation); pre-B styles swap: **107/108** with exactly
    MA-U18h (identical six-sub-pin signature). Byte-exact restores verified
    by sha both times.
  - Sensitivity re-verified: group-key prefix perturbation (ids/byId keys
    kept full) → **145/151**, exactly M16.1/2/3/5/6/7; open-badge law
    unaffected; restore sha pair verified.
  - Law-by-law §16.1–16.9 + §15.8: PASS. The path model's isGoal literal
    mirrors the engine's own rule (`analytics.js:229`) — a faithful copy
    where the engine cannot be called, not a second source of truth.
- Deviations adjudicated: **title-preserving toggle ACCEPTED** (basis
  confirmed: `reRenderSection` at `match-analysis.js:1920` replaces the whole
  section and the 4B call sites `:1939`/`:1946` pass title-less inner
  builders — pre-existing defect, logged as F1); badge timing ACCEPTED (the
  only reading coherent with §16.7); U18 RED scope moot after re-verification;
  play-order numbering ACCEPTED (pinned in M16.5/U18d).
- **M3 moves to analyst hands-on QA; Stage 5 closes on QA pass.**
- Findings: **F1** pre-existing 4B section-title drop (backlog candidate; do
  NOT fix inside Stage 5) · **F2** worklog was never committed → this file ·
  **F3** repository publicly readable + PAT rotation pending · **F4** PUSH-GATE
  hook lost in recycle → reconstructed as `scripts/push-gate.sh` (install
  documented in its header).

## 2026-12-03 — Sandbox recycle #8

- Workspace wiped again (repo clone, credentials, local worklog).
- Recovered by fresh public clone of
  `github.com/yohannes1belhu11-debug/pitchlog-tagging-app` at `995f37b`;
  all M3 claims re-verified on the clone.
- New finding: the repository is **publicly readable** (credential-less
  clone succeeded). Visibility decision + PAT rotation flagged to the owner.

## 2026-10-19 — Stage 5 M3 build (sequence exploration) — code complete

- Agent commits (each pushed through PUSH-GATE; agent-reported double battery
  run per push; the 2026-12-03 gate re-ran the battery independently):
  - `689948c` module + model suite (+317/−14 module, +252 tests; module
    1795 → 2084 lines)
  - `8fd931b` styles + UI suite (+194 pure append; +254 tests)
  - `995f37b` spec §10 completion record + §13.8 harmonization (+46/−4)
- RED-first: MA-M16 written red-first (141/151); MA-U18h red against the
  pre-B styles (107/108). Sensitivity demo: prefix matching breaks exactly
  the six derivation-exactness pins.
- New module anchor `8b9db182…f23063c` recorded in spec §10.
- Pending: analyst hands-on QA (expand/seek/path/badge/print on real
  sessions); print fidelity remains §12.8 manual territory.

## 2026-10-19 — Stage 5 M2 spec amendment V4.0 (`9525d63`)

- §16 laws (16.1–16.9), §15.8 path print rules, §12.11–12.13, MA-M16/MA-U18
  test plan + FIXTURE LAW; stale §14.8→§14.7 cross-reference corrected.
- Agent's M2 content review passed the gate with no discrepancies (8 hunks →
  directives A–H, one-to-one).

## 2026-10-19 (date reconstructed; precedes the M2 spec commit) — Stage 5 M1 tactical-sequences audit — accepted

- Ground truth (all OBSERVED-verified): sequences are analyst-tagged via
  `matchClock.activeSequenceId`; events are stamped with the sequence id at
  creation; `A.sequences` rows are pure aggregates with no event lists;
  per-sequence spatial works via the existing §14 filter; the active id
  survives save/load and is ignored by the engine.
- Scope ruling: Stage 5 is sequence **exploration** (expandable per-sequence
  detail) — NOT transition computation, AI, auto-derivation, or editing.

## 2026-10-15 — Stage 4C print-ready coach report — closed

- `532a27b` spec V3.0 → `d952566` build (print/PDF button, beforeprint/
  afterprint listeners, @media print laws, zero engine calls on the print
  path). Rejected during design: file bundle (would require protected files)
  and an HTML report (duplicate presentation layer).
- Owner QA passed.

## 2026-10-15 — Floating tactical board — closed

- `c563939` (header drag, free resize, position persistence) +
  `49c52f3` (full-window boundary fix, z-index 40 above panels/below modals,
  localStorage v:2 migration).
- Owner QA passed.

## 2026-10-08 — Stage 4B interactive filtering — closed

- `e8c1fe3` spec V2.0 → `9484d89` module → `bdc0219` wiring/styles/UI →
  `32530bd` totals. View-only filtering: metrics never recompute; honest
  banner; "Showing N of M"; X1 suppression made visible.
- Owner QA passed.

## 2026-10-08 — Workspace declutter (`f8c5d74`)

- Helper texts removed, Add New Tag moved to the top bar, dock half-frame
  height rule. The undo pill was confirmed functional by the owner and kept.

## 2026-10-07 — Stage 4A analysis dashboard — closed

- 10 cards, team/period tables, spatial heatmap, players, sequences. After
  recycle #6 wiped the first build entirely, it was recovered byte-exact from
  chat history using SHA-256 fingerprints; tests were rewritten as 108
  assertions; `f82c85e` recorded the final totals.
- The save-first policy (commit + push at every milestone, PUSH-GATE battery
  before every push) was adopted after that total loss.

## Earlier history (R1/R2 rounds, engine freeze, protected files)

- See the durable sources: spec completion records
  (`docs/match-analysis-dashboard-specification.md` §10) and the commit
  history. Engine `src/analytics.js` frozen (deterministic; `null ≠ 0`);
  `src/main.js`, `src/preload.js`, `src/roster.js` protected.

---

## 2026-12-17 — D2 integrated (PR #2); owner-QA chip-visibility finding fixed by the architect

- D2 (touchline end-point) merged: PR #2 squash `e565d88`; merged tree verified
  byte-identical to the reviewed branch tip `3132380` (builder stage 4 commits
  RED-first + architect stage 1 commit with the applied hooks, 2 measured §19
  deltas, WD7 refresh, spec V1.1 §15 rulings). CI green on every push.
- Owner QA (first touchline session) reported "no start and end point option".
  Root causes, in order of likelihood: stale local app copy (GitHub Pages is
  off — the app does not auto-update from the repo); the last-tagged event
  being a non-end-point tag (Goal — chips hidden by design); and one real
  defect: the patch nested the chips inside the located-subject branch, so
  pre-tap chips never showed on a fresh match (the dock shows them as soon as
  an end-capable event is last logged).
- Architect fix on main (this commit): `renderTouchlineAll` restructured to
  the dock law — click target resolved before the located-subject branch,
  readout text falls back to 'No location set', chips render whenever the
  target is end-capable (flag OR existing end). IP4's post-state pin
  strengthened to lock the structure (spec §15 ruling 5). Battery re-run
  before the gated push.

---

## 2026-12-17 — D2 re-QA: the missing chips were the instructions' order (plus a stale copy)

- Owner re-tested from a fresh ZIP via Electron (`npm start`) and still saw
  no Start/End option. Decode of the screenshots + a jsdom behavioral
  replica of their exact flow found: the merged code DOES render the chips
  pre-tap (after the ruling-5 fix), but the architect's own QA steps said
  "tap End point, then tap the pitch" — under the Stage 8 point law an
  end-first tap stores the end point but draws nothing until the start
  exists. The steps were corrected to start-first and the behavior is now
  pinned by a new behavioral suite (touchline-endlocation-qaflow-check.js,
  QF series — battery 43 → 44 suites).
- Also decoded: the Goal chip is always green (static styling, not state),
  the recent-events strip is newest-first, and a restored session ignores
  pitch taps until a new tag (session-scoped lastLoggedEventId) — all
  documented for the owner.
- GitHub Pages enablement was attempted via the API to kill the
  stale-copy class (ZIP downloads of a moving repo); the stored token
  lacks the Pages scope (403) — the owner enables it with one click
  (Settings → Pages → Deploy from a branch → main /root).

---

## 2026-12-17 — B1: the Pages deployment needed a browser-boot shim (the app was Electron-only)

- The owner enabled GitHub Pages; the live site serves main byte-identical,
  but a plain browser has no Electron preload — the boot crashed on the
  first `window.matchtag` call (reproduced live in a headless browser
  against the Pages origin). B1 delta: gated `src/browser-shim.js` + one
  script tag before renderer.js; in Electron it is a no-op, in a browser
  it stands in with real localStorage persistence (autosave, roster, tag
  library), real downloads for session save / CSV export, and no-ops for
  the video domain. New BB suite pins the surface and the zero-error boot
  (battery 45/45). Live re-verification of the owner's full QA flow on the
  Pages origin follows the push (Pages rebuild).
- Correction carried to the owner: the earlier copy-check command searched
  renderer.js for a marker string that only exists in test/docs files
  ("pre-tap chips") — the correct in-renderer marker is "ruling 5".


---

## 2026-12-17 — D3 (duel outcome metrics): builder + architect stages complete, awaiting owner merge

- The tagged Duel outcome data (schema v4 `outcome` field, detail panel) finally computes: `src/duel-metrics.js` (pure UMD, exact-string counting, exclusions with reasons, `successPct` null-denominator law) + season-player CSV **67 → 70** columns (`duels_won, duels_lost, duel_success_pct`) + player-season pooled aggregation (numerator/denominator pooled across matches first — never an average of per-match percentages).
- Builder RED-first evidence (`938ee33`), module green (`c658684`), architect hooks in one commit (`575df05`); battery 46/46 GREEN on the fully-hooked branch. The §19 trip set was found empirically (mock sweep), not predicted: player-season/telemetry suites did NOT trip; matchday MS-W1 and pass-endlocation CX11 did.
- PR open + merge = owner action (the stored PAT cannot create PRs: 403). After merge: tag duels and set Won/Lost in the event editor's OUTCOME section; the three columns appear in the next player×match CSV export.

- Integration (PR #3, squash `aa6d2c0`, owner-merged 2026-12-17): merged code files byte-identical to reviewed tip `575df05`; CI green ×2 on the merge push; live Pages app verified serving `duel-metrics.js` (MS-W1 chain position), the engine (`computeDuelMetrics`) and the 70-column CSV builder (`duel_success_pct`). Owner QA is the remaining gate. Tooling: owner-provided fine-grained PAT (Contents + PR write) installed in the origin remote only — future PRs can be opened by the architect end-to-end; merge authority stays with the owner.

- 2026-12-18 — Owner QA verdict on the D3 duel columns: "all good" (live Pages app). D3 CLOSED; the dispatched D-series (D1/D2/D3) is fully integrated. W2-f (renderer decomposition) unblocked; W2-a/b/c hold for the owner's product call. metric-specification NC-11 staleness remains flagged (owner's document).

- 2026-12-18 — W2-f increment 1 (renderer decomposition, quiet stage): analytics/spatial presentation builders → src/analytics-view.js (pure, state via parameters incl. the moved pitchMarkingsSvg); renderer 9052→8369; 33 suite-file §19 eval deltas (battery-driven, the pitch-markings delegate resolves at boot); MS-W1/RFU-2d order pins amended; new suite 124/124; battery 47/47 GREEN. PR #4 opened END-TO-END via the owner PAT (first pulls:write exercise) — owner merges. Remaining renderer mass queued for future increments.

- 2026-12-18 — W2-f increment 2 (renderer decomposition, quiet stage): tag/outcome domain core → src/tag-core.js (pure UMD; the R1 outcome vocabulary = the wave-2 anchor, tag model sanitizer with R2-E laws, clock shape, zone geometry, qualifiers parser); renderer 8369→8260; 12 same-name delegates; 29+3 suite-file §19 eval deltas; 3 source pins retargeted (r1 C-S1, TC-S7, W2F.1); MS-W1/RFU-2d amended; new suite 116/116; battery 48/48 GREEN. PR #5 opened end-to-end via the owner PAT — owner merges. Increment 1 (PR #4) INTEGRATED (a9dad36). W2-f remaining mass (recent-form/season builders) queued as a future increment; wave-2 features (W2-a/b/c) now build on a pinned domain core.

- 2026-12-18 — W2-f increment 2 INTEGRATED (PR #5 squash 7fc46e2, owner-merged): src/+tests/ byte-identical to tip 780e409; CI green ×2; live Pages verified on the /src/ path (tag-core.js deployed, renderer 14 window.TagCore refs, index loader present). Both decomposition increments on main; owner QA open. Live-URL note recorded: bare repo URL serves the GitHub 404 template (no root index.html) — canonical app URL is /pitchlog-tagging-app/src/.

- 2026-12-18 — W2-f CLOSED: architect QA PASS by owner delegation (owner skipped the manual round). Live headless-browser QA on the Pages app: boot clean, tag log, outcome chip, analytics duel rows (1/0/0, 100%), pitch zone mapping, qualifiers parse, event delete, tag delete confirm round-trip — 0 errors. Both decomposition increments closed (renderer 9052→8260; analytics-view.js + tag-core.js). Wave-2 (W2-a/b/c) unblocked pending the owner's product call.

- 2026-12-18 — W2-a architect stage complete (PR #6 open): schema v6 machinery — session ladder moved verbatim to src/session-schema.js (shim migrates+stamps: web gap closed), Chance gains Size:Big/Regular additively, big_chances across analytics/player-season/season-CSV. Battery 49/49 (new W2A suite, 48 checks); 17 suites tripped on discovery, ALL authorized pin amendments (v5→v6, 70→71 cols, chain, stamp), zero defects. W2-b/W2-c reduced to one-row taxonomy changes. Awaiting owner merge + QA.

- 2026-12-19 — W2-a CLOSED (PR #6 squash 2402830 merged by architect under delegation; byte-identical; live QA PASS: chips, analytics row, v6 stamping, exact v0→v6 ladder, recovery flow; zero errors). W2-c architect stage complete (PR #7 open): schema v7 — Goal gains Own goal:Yes via shared applyGroup (upgradeTagsV6 unamended behavior), countOwnGoals + analytics row + own_goals CSV (71→72), T3 unchanged. Battery 50/50; 14 mechanical pin amendments; zero defects. W2-b (Press Context) remains.

- 2026-12-20 — W2-c CLOSED (PR #7 squash aba2ac4 merged under delegation; byte-identical; live QA PASS: Own goal chip, analytics Goals 1/0 T3 + Own goals 1/0, exact idempotent v6→v7 ladder, autosave stamped v7, zero errors). W2-b architect stage complete (PR #8 open): schema v8 — Press gains Context:Set press/Counter-press/Rest-defence via shared applyGroup (upgradeTagsV6/V7 unamended behavior), countCounterPresses + analytics row + counter_presses CSV (72→73), NC-9 ratio deferred. Battery 51/51; TS-S3/T1e flat-law amendments carry Press beside Chance. Wave-2 fully dispatched (W2-b merge + QA remain).

- 2026-12-20 — W2-b CLOSED (PR #8 squash 31b8c0f merged under delegation; byte-identical; live QA PASS: Press Context chips ×3, Counter-press counted in analytics beside Presses, keyboard-9 instant log preserved, exact idempotent v7→v8 ladder, autosave stamped 8, zero errors). **Wave-2 fully closed** (W2-f, W2-a, W2-c, W2-b). Schema ladder at v8 (three additive taxonomy steps, one shared applyGroup); season export 73 columns. Remaining: W2-d/W2-e product decisions, W2-g owner-machine — nothing architect-side.

- 2026-12-20 — W2-d CLOSED (PR #9 squash 19ce721 merged under delegation; byte-identical; live QA PASS: zero-error boot, live 74-col export header ending minutes). Discovery: the PSD had already shipped the tiered minutes/per-90 model — the register row and NC-13 'not computable' rulings were stale; increment = export (CSV minutes, 74th col) + dated reconciliation notes, no duplicate engine, no schema bump. Record correction: W2-d/W2-e are NC-13 minutes and NC-15 numerical advantage (not 'video clips'/'opponent scouting' — clips shipped in R2-B). Battery 52/52.

- 2026-12-20 — W2-e CLOSED (PR #10 squash 8910b05 merged under delegation; byte-identical; live QA PASS: engine probe matches hand oracle exactly on the live module, both view rows render, zero-window null discipline verified). NC-15 advantage engine shipped (Red-card stream → timeline; envelope + two Level-2 rows; dated NC-15 note). Battery 53/53. Register fully dispatched: all architect-side rows CLOSED (W2-f, W2-a, W2-c, W2-b, W2-d, W2-e); W2-g (Windows installer) remains owner-machine.

- 2026-12-20 — W2-g IN PROGRESS: CI artifact path (release-win.yml on windows-latest builds the installer the owner would have built; artifact MatchTag-windows-installer). The workflow FILE cannot be committed by the architect PAT (no Workflows permission — push + Contents API both refuse) — delivered ready-to-paste (download/release-win.yml); the owner adds it via web UI or a workflow-scoped token. Probe caught + fixed the electron range defect (pinned 31.7.7); config validated through packing locally; battery 53/53. Owner steps: docs/W2-G-INSTALL-CHECKLIST.md; row closes on owner confirmation.

- 2026-12-20 — W2-g continued: workflow-file push retried (PAT still lacks the Workflows permission — same scope refusal); local NSIS installer attempted via user-space wine (Kron4ek 11.23): wow64 build cannot load 32-bit PEs, multilib build dies on the sandbox seccomp filter — wine route closed. Interim: portable zip of the packed app (MatchTag-0.2.0-win-portable.zip, 111 MB, app code identical to main, asar verified) delivered for the owner's app-surface smoke test; the NSIS installer + install smoke test still go through CI once release-win.yml lands (owner web-UI add — no token needed).

- 2026-12-20 — Release bookkeeping (post-wave-2): CHANGELOG gained the [0.3.0] section (qualifier era: v5→v6→v7→v8 big chances / own goals / press context; duel outcome split; minutes engine; renderer decomposition; web migration-gap fix; battery 42→53) — the changelog charter ('one section per stage, at integration') had fallen behind wave-2 integrations. package.json 0.2.0 → 0.3.0 (no suite pins on the version string — verified); README known-limits heading bumped to match. Register W2-g row now records the owner's portable-build app-surface QA PASS ('YES ALL WORK', 2026-12-20, 5-point checklist) — row stays formally open for the NSIS install test. Owner-QA'd portable build carried 0.2.0 metadata (version field lagged code); 0.3.0 marks the next build.

- 2026-12-20 — **P1 polish round (owner product call: "Polish/UX round").** Discovery pass with agent-browser on the live Pages build: boot clean (0 console / 0 page errors), Match analysis dashboard visual pass clean (score/cards/chronological list correct from scripted tags), keyboard tagging (1/2/3/4) + Undo enable all correct. REAL defect found: **break-clock** — Start at HT ran the clock with the label frozen at "Half-time" (startMatchClock had no period guard; the render rule disabled Start for FT only). Fix: Start disabled + handler-level no-op at HT/ET_HT/FT (dedicated Next Half buttons remain the only break exit; resume-after-pause and every legal transition still work — pinned in the new 46-check `tests/polish-clock-guard-tests.js`, black-box via the real DOM in jsdom). F5 backlog fixed in the same touch (index.html print-pathway comment now names exportMatchAnalysisPdf). F1 backlog closed as NOT REPRODUCIBLE post-decomposition (all 8 section titles render with filter + data; 9 sections inspected live). Battery 54/54 GREEN (290s, zero pin amendments); PR #14; merged + live-verified.

- 2026-12-20 — **P2 polish round (owner: "ALL 4" + sunlight theme + ETHIO ELECTRIC rename + EESC logo).** Assets from the attached logo (Pillow: header logo 88px, packaged icon.png 256, build/icon.png 512, build/icon.ico 16-256; white-rounded-tile icon variant for dark taskbars). Theme: :root 9-var palette → sunlight white/red (default), original values preserved as :root[data-theme="dark"] opt-in; pre-paint head script + persisted toggle in the top bar; 4 hardcoded dark surfaces → rgba overlays; semantic colors untouched (incl. the pinned #f39c12). Rename: title/header/dialogs/productName/shortcutName → ETHIO ELECTRIC (npm name + appId stay matchtag/com.eesc.matchtag); BrowserWindow backgroundColor → #ffffff; both windows' runtime icon → packaged src/assets/icon.png (build/ is not packaged — the old build/icon.ico reference silently pointed at a non-shipped file). Empty state: dashboard banner when header.totalEvents===0; season view already had one. Click feedback: handleTagPress(tag, sourceBtn) + flashTagFeedback (red ring pulse, .tag-flash) — button clicks pass the button; keyboard/touchline fall back to findTagButtonByLabel. Zip: electron-builder --dir with win.icon stripped for the Linux pack (rcedit→wine blocked; CI stamps the exe icon), README.txt at zip root, asar verified. Battery 54/54, zero pin amendments; PR #15; merged + live-verified.

- 2026-12-25 — **P2-a owner-support (SAC).** Owner's PC: "Smart App Control blocked it" on the 0.3.0 portable. SAC (Win11) has no Run-anyway — README rebuilt: SmartScreen path (More info → Run anyway) vs SAC path (Settings → Smart App Control settings → Off, permanent-until-reset caveat, code-signing as the long-term fix). Zip regenerated in place from the existing archive (no repack; 76 files before/after; `unzip -t` clean); standalone copy at download/ETHIO-ELECTRIC-README.txt. Checklist + register updated; template now lives at resources/portable-README.txt for future builds.

- 2026-12-25 — **P2 round OWNER-VERIFIED CLOSED.** Owner re-tested the ethio-electric-0.3.0 portable on their own PC after turning Smart App Control off per the P2-a README: "ok everything is fine" — sunlight white/red theme, ETHIO ELECTRIC rename, EESC logo, tag click feedback, empty states and the app running under SAC-off all confirmed by the owner. The 7-item round (4 polish items + theme + rename + logo) is now architect-implemented (PR #15), visual-regression-fixed (PR #16), SAC-docs-hardened (PR #17) and owner-verified. Open decision parked with the owner: CI code-signing (needs a purchased certificate) would satisfy Smart App Control without turning it off.

- 2026-12-25 — **Roadmap check + W2-g retest.** All register rows CLOSED except W2-g (owner-side). Retested whether the architect PAT can land .github/workflows/release-win.yml directly: push still rejected (GitHub requires the `workflow` scope for workflow files; normal pushes unaffected). download/release-win.yml refreshed with the brand-consistent artifact name (ethio-electric-windows-installer; the NSIS exe inside is already ETHIO ELECTRIC Setup 0.3.0.exe via productName). Owner path: web-UI add the file, then Actions → release-win → Run workflow; the push/PR path triggers also build the installer on future src/package changes automatically. Forward-options recorded as register row P3 (owner picks the next stage).

- 2026-12-25 — **K1 hotkey tagging implemented (owner GO + season-linkage requirement).** Sequence grammar [digits → action → attributes → commit] in a new pure module `src/hotkey-engine.js` (UMD, window.Hotkeys): digit cap 3, single-select attribute fill with last-press-wins, auto-commit when all mapped groups are filled, Enter early-commit, Backspace ladder, Esc/3s-idle cancel; player errors (not-found/ambiguous) kill the sequence with plain-language messages. Roster linkage: `findOurPlayerByNumber` scans matchRoster.our first (skipping match_opp_* ids defensively), global-squad fallback, ambiguity reported; `normalizeShirtNumber` exported from roster.js as the shared authority. Renderer: F9/⌨-modal mode toggle (OFF default, persisted), dispatcher gate (K1 owns bare digits/letters when ON; classic restored when OFF), commit bridge via handleTagPress + the detail-panel's exact field writes (R1 outcome canonical via reverse OUTCOME_DISPLAY; Pass Outcome stays a qualifier; Subtype writes ev.subtype), selectedPlayerId saved/restored around the commit. Suites: 63 grammar oracles + 17 linkage oracles + 33 functional jsdom checks. Bugs caught by the suites before any push: normalizeMap counted keyless tags as drops; the group iteration validated keys against the option-word list; F9 lived inside the mode gate (could never turn the mode ON). Pin amendments (all NAMED, this round): tag-core-tests.js W2F2.25 + big-chance-qualifiers-tests.js W2A-S4.5 (renderer window.TagCore references 14 → 17: the three K1 delegates) and matchday-squad-ui-check.js MS-W1 (script chain gains hotkey-engine.js in the standard slot: after match-analysis.js, before browser-shim.js). Battery path: first run 22/57 (K1 block crashed 35 suites that eval renderer without hotkey-engine.js — fixed by SELF-DISABLING init: the block wires nothing when window.Hotkeys is absent, real app always loads it via index.html); second run 54/57 (the three pins); third run pending 57/57.
- 2026-12-25 — **W2-g follow-up + K1 zip-build notes.** (1) K1's portable zip was rebuilt with a NEW local capability: electron-builder's rcedit-ia32 cannot start under the wow64 wine (no i386-on-x86_64-unix layer — matches the 2026-12-20 register finding), but winCodeSign's rcedit-x64 runs fine, so the 0.4.0 build uses signAndEditExecutable:false plus a manual rcedit-x64 stamp (EESC icon + 0.4.0.0 strings, verified in the binary); wine-11.23 was re-extracted from scripts/wine-dl (the recycled tree had lost lib/wine/x86_64-unix) with a fresh wineprefix2. (2) W2-g: the owner's root release-win.yml verified byte-identical to the refreshed version; workflow-path push retested (403 reconfirmed); register row updated with the one-step web-UI rename instruction. Battery untouched (docs-only commit).- 2026-12-26 — **W2-g: workflow live, real installer delivered.** Owner renamed release-win.yml into .github/workflows/ (95f2871); run #1 failed on the CI publish-default (GH_TOKEN demanded with no publish config); PR #22 set dist to `electron-builder --publish never` — the workflow's PR path-trigger smoke-tested the real windows build before merge (run #2 green), run #3 on main green; artifact delivered as download/ETHIO-ELECTRIC-Setup-0.4.0.exe. Row open for the owner's INSTALL smoke test.- 2026-12-26 — **W2-g CLOSED — owner install smoke test PASS.** The owner ran the CI-built download/ETHIO-ELECTRIC-Setup-0.4.0.exe through docs/W2-G-INSTALL-CHECKLIST.md and confirmed: "everything works well". Recorded verbatim in the register as the close evidence. The designed scope (Waves 0-2 + D1/D2 + P1/P2 polish + K1 hotkey tagging + W2-g installer) is now fully closed; what remains on the board is the P3 owner-product-call menu (code-signing certificate, deferred-metrics era, new analyst features). Docs-only commit; battery untouched.- 2026-12-26 — **P3 item 4d: season coach report DELIVERED (owner "continue" delegation).** With the register fully closed, the owner answered the P3 menu with "continue"; per the recorded delegation precedent the architect picked the one candidate deliverable end-to-end without owner-only inputs (the season PDF report for coaches) and recorded the call. scripts/season-report.js (zero-dep Node) turns the 74-column season CSV export into a self-contained print-ready HTML coach report — sums-only aggregation, percentages never averaged, '—' for unavailable values, deterministic output, header validated against the exporter's own COLUMNS contract. Battery 57 → 58 suites (tests/season-report-check.js, 45 checks over the real computeSeason → buildSeasonPlayerCsv → report pipeline; fixture includes a comma-opponent quoting round-trip, a red card, a chain-scored match, a never-played squad player, and the measured-0 vs null distinction). Sample report/HTML/CSV delivered in download/ via a synthetic 6-match season built through the real engines (fixture lesson recorded: Duel events carry the R1 outcome field 'SUCCESS'/'FAILURE', not an Outcome qualifier).- 2026-12-27 — **Owner real-use verdict on K1 hotkey tagging (verbatim: "it feels good").** The owner answered the standing real-match ask after the full delivery hand-off; the register's K1 row records the feedback as a dated post-close note (row stays CLOSED — the closing law was already satisfied by the GO + PR #20; this is confirmation in use, not new scope). No defects or follow-ups reported. Remaining open items are unchanged and owner-product-call only: code-signing certificate, deferred-metrics data capture, and the remaining P3 feature ideas.- 2026-12-27 — **P3 item 4d phase 2: in-app coach report DELIVERED (same "continue" delegation).** The season report stopped needing a terminal: Season view → "Coach report" button (+ optional team-name input, remembered) renders the same engine pipeline's output to a self-contained HTML file, saves it, and opens it in the default browser — Ctrl+P there is the PDF step (A4 print CSS baked in). Single-implementation law enforced by moving the engine to src/season-report.js as a UMD module with the CLI demoted to a thin shim (SRC-6 checks pin that the shim carries no report logic). The two season exports now share one pipeline helper; battery grew to 59 suites (50-check engine suite + new 22-check jsdom UI suite over the real index.html + renderer, including the load-order pin update and the CSV-export-still-works regression). Lesson recorded: jsdom gives opaque origins no localStorage — boot UI checks that touch persistence with an https origin; and jsdom suites must exit explicitly (renderer timers keep node alive).- 2026-12-27 — **P3 item "shot map on the board" DELIVERED (same "continue" delegation).** The Season view now plots every tagged shot and goal from the loaded sessions on two mini-pitches — ours and theirs, both attack → right under the T2 convention (our dots raw as tagged, the opponent pitch x-mirrored by the same law). It is a PLOT, not a statistic: no new metrics, tallies only; unlocated shots are counted and reported instead of dropped; identity stays raw per session. New pure UMD engine src/shot-map.js in the standard slot; battery grew to 61 suites (37 engine checks + 18 jsdom UI checks). Lesson recorded: when an analyst tags two sessions with identical event ids, the map correctly duplicates dots per session — test expectations must count SESSIONS × events, not just events; and legend circles must be excluded from pitch-dot selectors (scoped the selector to .sm-pitch).- 2026-12-28 — **P3 item "corner/set-piece tagging" DELIVERED (same "continue" delegation).** Recon found the capture was half-built already (Shot carried a Situation qualifier; Corner was a default tag) — the real gaps: GOALS could never carry a situation, and NO read-side view ever surfaced the qualifier. Delivered both halves: Goal gains the Situation group (metadata-only, W2-c own-goal law, schema stays v8, QUICK_TAGS unchanged) and the season shot map renders the tagged situation (yellow ring = set piece, P badge = penalty, honest 'without situation tagged' + corner tallies — tallies only, never rates). Lesson recorded: a law-comment sentence that spans // line breaks cannot be pinned by a contiguous regex — pin a single-line fragment; and `tail -4` on a failing suite HIDES earlier failure lines (SP-1b looked like a fresh regression when it had been failing all along) — read the full failure list before theorizing. Also: local sandbox recycled to a STALE snapshot mid-delegation — every PR on the remote survived, one `git fetch + reset --hard origin/main` restored full state; the remote-is-the-record discipline paid for itself. Housekeeping: orphaned remote branch docs/p2-owner-verified deleted (its content was already on main). Battery 62/62; PR #32.- 2026-12-28 — **P4 item "substitution tracking" closed on its last surface + an MP defect fixed (same "continue" delegation).** Recon: participation was captured, computed, exported and rendered everywhere except the coach report. The St/On/Off columns are tallied from the export's per-match participation rows (summary rows deliberately leave them empty by contract — aggregate where the data lives). The bigger find: MP counted every match row including UNUSED_SUB rows — a never-played squad player showed matches-played equal to matches-listed. MP = appearances only now, law in a footnote, measured zeros stay zeros. Lessons: (1) the visual/pipeline check caught what unit checks missed — the 15-column table clipped its last header in the A4 PDF ('BI'); the tbl-compact print-fit profile fixed it and SRC-4o pins it; (2) regenerate the SAMPLE artifacts after every report-engine change — they are deliverables that can silently rot. Battery 62/62; PR #34 + PR #35 (print-fit).- 2026-12-28 — **Wave 3 opened with two parallel lanes (owner: "continue but give the builder a task so both work simultaneously").** Builder lane: W3-a staged in the register (analyst help-reference pure UMD module + RED-first suite + spec doc; catalog derived from the live TagCore with a mandatory drift check; renderer hooks deliberately kept as a separate architect stage so the builder cannot trip script-chain pins) — PR #37, READY FOR ASSIGNMENT. Architect lane: the written handbook — docs/ANALYST-GUIDE.md (workflow-first, honest-data legend front and center), README head refreshed from the stale v1-skeleton list to the real 0.4.0 feature set, and download/ETHIO-ELECTRIC-Analyst-Guide.pdf + HTML source via the creative-flow pdf pipeline (pdf_qa PASS after two content fixes the QA caught: bare '—' table cells → 'none' — clearer anyway, an em-dash that wrapped to a line start — and a 22%→7% last-page tail fixed by tightening the leading until the content ended on the previous page). Lesson: a repo working tree shared with a background PR pipeline needs a /tmp/hold rescue before the pipeline's reset --hard — untracked files survive resets but tracked-file edits do not; rescue, clean the tree, restore after. Battery untouched (docs-only PRs); PR #37 + #38.- 2026-12-28 — **P3 "situation surfaces": the set-piece story reaches the CSV and the coach report.** The shot map was situation-aware since the set-piece era, but the export and the printed report were not — the coach could see set-piece shots in the app and then not in the printed sheet. Delivered: (1) src/shot-map.js exports computeSituationCounts — ONE implementation (the map’s isShotEvent + situationOf), consumed by the CSV tail and the report section; (2) the season CSV 74 → 79 columns (spec §8.2 amended: shots_set_piece, goals_set_piece, shots_penalty, goals_penalty, situation_untagged — season-pooled cells on every row, the Stage 8 precedent; untagged never folded into open play); (3) the coach report’s Set-piece & penalty output section + PREFIX-TOLERANT header validation (older shorter exports parse, missing tails read —, wrong/longer files still rejected, the masthead reports the file’s own column count). RED-first across three suites (SMT-13, SC-T15, SRC-7/8); named pin amendments SC-T2.2/2.3/2.6/4.2 (74 → 79) plus seven era pins (duel-metrics CS1 legal-states + the 79-column state; own-goal/press-context/minutes era-proof carries-regexes; r2a F9b/F9c and r2b F14 counts 74 → 79; pass-endlocation-ui CX11 dictionary ending). Two test-side lessons caught by the runs themselves: build a legacy-CSV fixture through the real parser + escaper (a naive split on commas corrupts quoted cells), and pin the EXACT not-in-export phrase (the first wording missed the pinned lowercase phrase and the battery caught it). Docs carried along: dictionary entries + widths, README + ANALYST-GUIDE 74 → 79, guide PDF regenerated (pdf_qa PASS, 9 pages), sample CSV + report sample regenerated through the real engines. Battery green before merge; PR #39.- 2026-12-28 — **W3-a builder stage: the analyst help-reference pure module DELIVERED (same "continue" delegation; the staged builder lane sat unclaimed — no remote branch — so the architect executed the staged scope end-to-end).** Delivered the staged trio: src/help-reference.js (UMD window.HelpRef — window in the renderer, module.exports in Node, the src/shot-map.js pattern; NO DOM, no metrics, no capture changes, deterministic), tests/help-reference-check.js (RED-first: it failed on the missing module, then green — 65 checks over UMD/no-DOM guards incl. a jsdom attach + window-vs-require byte-equality, catalog-derivation oracles over every shape variant in catalog order, TagCore-consumption oracles, drift oracles incl. deliberately drifted fixtures, content pins for grammar/legend/quick-answers, determinism) and docs/help-reference-specification.md. **One recorded correction to the staged spec:** the register said the catalog derives from window.TagCore — recon found TagCore owns the R1 outcome vocabulary (OUTCOME_APPLICABLE/OUTCOME_DISPLAY) + TAG_SIZES + the tag model but NOT the default catalog; the catalog's single source of truth is the renderer working array. The binding contract: the catalog section is derived at runtime from the PASSED live catalog (never hand-copied; empty in → honest empty), TagCore facts from the PASSED TagCore, custom marking from the CALLER's default-label baseline (opts.defaultLabels — DEFAULT_TAG_LABELS at hook time). checkDrift re-validates built sections against the live inputs: catalog-added/removed/changed/order + r1-law (an outcome-applicable label carrying an Outcome qualifier group) + outcome-vocabulary (an Outcome group without the canonical Successful/Unsuccessful pair) + outcome-note (stale vocabulary). Battery grew by EXACTLY one suite 62 → 63 GREEN; zero other suites amended; index.html untouched (no script-chain pin can trip by design — the staged acceptance held). Lessons: (1) jsdom 30 runs window.eval ONLY with runScripts:'dangerously' — without it eval silently escapes to Node's realm and the window attach oracle fails; (2) JSON-equality oracles are field-order sensitive — want fixtures normalized to the module's canonical field order. PR #40; both CI workflows green. NEXT: the architect hooks stage (renderer/index.html/README rendering window.HelpRef) remains deliberately separate.
- 2026-12-28 — **W3-a architect hooks stage: the Help reference goes live in the app (the register's NEXT note, same "continue" delegation).** The builder stage landed the pure module; this stage wires it into the surface the analyst actually sees: a topbar **Help** button + helpModal whose body renders window.HelpRef over the LIVE working tag array (buildHelpSections(tags, window.TagCore, {defaultLabels: DEFAULT_TAG_LABELS}) — the tagger's own array, custom tags included; a tag added through the real add-tag flow shows up in the table on the next open). checkDrift re-validates at render time, console.warn only, never blocks. Every interpolated value goes through escapeHtml — pinned at source level AND live (a custom label carrying quote/ampersand characters). The rendered body is reference-only: zero interactive elements. Close paths: Close button, overlay click, Escape in BOTH global cascade branches. index.html loads help-reference.js in the standard slot (after hotkey-engine.js, before browser-shim.js). The battery caught THREE more pins the wiring legitimately trips — all amended with dated delta notes, the NAMED record for the PR body: MS-W4 (both Escape cascades now carry closeHelpModal()), W2F2.25 + W2A-S4.5 mirror (window.TagCore references 17 → 20 — the Help block's two live TagCore inputs plus its comment). The Help block self-disables when window.HelpRef is absent (the K1 law). RED-first: tests/help-ui-check.js on unhooked main failed 12/28 (exit 1 — the 16 failures are exactly the hooks surface), green 28/28 after the wiring; battery 63 → 64 suites. Two suite-side lessons caught by the run itself: (1) the data-legend section also renders a `help-table`, so catalog assertions must scope to `help-table-catalog` — the first selector contaminated counts with legend rows (19 catalog + 6 legend read as 25); (2) tag buttons created through the add-tag flow render with LEADING whitespace in textContent — the label matcher must trim before the prefix test (the tag-library suite's matcher always did). Docs: README + ANALYST-GUIDE gained the in-app Help pointer. Branch feature/W3-a-help-hooks (RED suite → implementation → docs+register); architect-sandbox credentials were lost to a sandbox recycle (the D1-era PAT never persisted to disk by hygiene), so the round ships as a patch bundle + PR body in download/ — the D1 fallback precedent. W3-a is now closed end-to-end: pure module AND in-app surface.
- 2026-12-28 — **P3 item "opponent scout / return-fixture view" DELIVERED (same "continue" delegation — owner: "ok do the next step").** The Season view's shot map gains an opponent filter: the section-header select groups the loaded sessions by their recorded opponent name (trimmed matchInfo.opponent; unnamed sessions group honestly under "(no opponent)", never hidden); picking a club re-renders the two pitches from ONLY that opponent's matches and shows a results strip — match sessions, W/D/L, goals for/against. NEW pure UMD engine src/opponent-scout.js in the standard slot (after shot-map.js — its dependency — before match-analysis.js; MS-W1 chain pin amended, NAMED). One-implementation laws held: the map is ShotMapEngine.computeShotMap fed the FILTERED session list; the tallies are ShotMapEngine.computeSituationCounts over the filtered events; results and scores come from PS.matches[].result (MANUAL or CHAIN — the season engine's authority), never re-derived from raw events. Duplicate session loads plot their dots (per-session map law) but are never counted twice in results (PS matches are unique-match records); the strip states both counts when they differ — a defensive law only, since the renderer already refuses same-sourceFile loads. Honest degradation: PS absent → "no result data" (the map still renders); goals without a scored record → "Goals —". The renderer wiring self-disables when the engine is absent (the K1 law — select hidden, All-opponents map). The strip escapes every interpolated value (opponent names are user data); select options are built through the DOM API (safe by construction). RED-first: tests/opponent-scout-check.js failed 0/12 on the missing module (exit 1), green 45/45 after the engine — oracles over grouping/order/no-opponent naming, result + goal sums through the REAL computeSeason (manual + chain sources + the duplicate-exclusion case), one-implementation proofs (block map ≡ computeShotMap(filtered), JSON-deep-equal), determinism, no-mutation, PS-null degradation, strip escaping + content pins, UMD guards. tests/shot-map-ui-check.js extended 24 → 55 checks (filter wiring over the real index.html + renderer: options in first-appearance order, default All, filtered dots + strip content, vanished-selection reset on match removal, hostile-name escaping, engine-absent self-disabling boot). Battery 64 → 65 suites. Docs: README (feature bullet + battery count), ANALYST-GUIDE season-view section (+ PDF regenerated), docs/opponent-scout-specification.md (PitchLog-OPPONENT-SCOUT-v1.0), register P3 row.
- 2026-12-28 — **W3-a builder verification PASS recorded (owner relayed the builder's report).** The builder executed the dispatched verification pass on the persistent clone at `1269830` (the hooks landing commit): fresh jsdom scratch, battery 64/64 GREEN (303s) with both W3-a suites green (help-reference-check 65/65, help-ui-check 28/28), zero red, zero defects. Beyond the battery, the builder ran a REAL-ELECTRON probe (real Electron under Xvfb + CDP playwright, isolated XDG, harness kept outside the repo — the repo tree byte-untouched): 18/18 PASS — four Help sections in fixed order, 19 default catalog rows, live custom derivation through the real Add New Tag flow (row 20 flagged custom on reopen), all three close paths, the MS-W4 Escape cascade verified on the REAL reachable path, reference-only body (0 interactive elements), console fully clean (0 page errors, 0 [HelpRef] drift warnings). The builder's process finding is recorded as correct behavior, not a defect: while a tag-confirm is pending, its overlay covers the topbar — the Help button is unreachable by design; the cascade was verified via Escape instead. Architect baseline note: main has since moved to `eaaa5d1` (P3 opponent scout, PR #42) — that commit does not touch the Help surface or the Escape cascades, so the verification stands; the battery is now 65 suites. W3-a now has every close bar except the owner's 2-minute live QA (shortlist in the register row). Docs-only commit; battery untouched.

- 2026-12-29 — **Owner live QA PASS recorded for BOTH open shortlists (verbatim: "all good") — W3-a and the P3 opponent-scout surface both close.** Tested on the fresh build: the QA instructions were preceded by a verified-current check (Windows installer artifact from Actions run #21 @ eaaa5d1 — the opponent-scout commit — and the live Pages deployment @ 89e3e67; the locally delivered Setup-0.4.0.exe from Dec 26 predates both features and was explicitly excluded). W3-a (analyst Help reference) is now FULLY CLOSED end-to-end: pure module (89eafa2) + architect hooks (1269830) + builder verification PASS (battery 64/64 at 1269830 + real-Electron probe 18/18, recorded 89e3e67) + owner live QA. The P3 opponent-scout / return-fixture surface closes on the owner verdict; its automated evidence stands at battery 65/65 GREEN and CI green on main (battery run #111 @ 89e3e67; installer run #21 @ eaaa5d1); the dispatched builder verification pass stays optional and will be recorded if its report arrives. The board is now fully closed through W3-a + the opponent-scout item — every remaining register candidate is owner-product-call only: code-signing (certificate purchase), the deferred-metrics era (owner data-capture decisions), and the 4a/4b/4c feature ideas. Docs-only; no code or test changes.
- 2026-12-29 — **P3 builder verification report arrived and recorded + DEFERRED-METRICS ERA OPENED (owner pick, verbatim: "lets go with Deferred-metrics era").** The builder's opponent-scout verification pass — the one the register held as optional — landed: battery 65/65 GREEN (306s, fresh scratch, clean tree @ 89e3e67) + real-app probe 31/31 PASS (real Electron @ Xvfb, CDP playwright, 4 real v3 session files on disk; harness seam disclosed: a boot wrapper outside the repo stubs ONLY dialog.showOpenDialog then loads the app's real src/main.js — the real IPC, fs, migrateSessionData, renderer, PS core and both engines ran; 0 errors, 0 warnings; the blank-opponent no-result case matches a Node oracle over computeSeason). One pre-existing observation filed as the new polish row P5: the season modal's white background makes the shot-map pitch markings and sm-unknown dots white-on-white (styles.css 1159-1171) — present in the DOM, invisible to the eye. P3's evidence chain is now complete on every axis (RED-first build + CI green + battery 65/65 + builder real-app verification 31/31 + owner live QA). THE ERA: the owner picked the deferred-metrics era from the P3 menu; under the standing "choose yourself" delegation the architect pinned the data-capture decisions in docs/deferred-metrics-specification.md (PitchLog-DEFERRED-METRICS-v1.0) and opened rows DM-1/DM-2: (1) DM-1 — schema v9 optional event field relatedEventId with auto-fill-on-tag linking Press / Press Win / Recovery / Interception to the most recent own-team Turnover in the same period within the session link window (default 10s, 0 = off; unlink-only, never manually typed; the reader never re-derives links — the stored link is the truth, which is what separates this from the rejected read-side heuristic) — press-success ratio, counter-press engagement and regain-after-loss over the LINKED universe, tagged losses as the honest press-opportunity denominator (new protocol T8 exhaustive-loss-tagging, envelope-stated), NC-12's opponent-receipt denominator RE-AFFIRMED rejected, M-L2-C2 + the Context judgment count unchanged beside the new metrics; (2) DM-2 — the recorded opponent line (session object opponentLines, one lineX per period in the T2 point space, no second spatial methodology) making line-breaking passes MEASURED through the ONE pass classifier from pass-endlocation (location.x <= lineX < endLocation.x), counts only, envelope-stated coverage, ours-only v1, no squad-table column (print-fit ceiling). Staging: DM-1a pure model (builder) -> DM-1b hooks + surfaces (architect) -> DM-2a pure model (builder) -> DM-2b hooks + surfaces (architect). New spec doc is docs-only; no code or test changes yet.
- 2026-12-29 — **DM-1a BUILDER STAGE LANDED + INTEGRATED (battery 66/66 GREEN on main @ a583b03).** The builder delivered the event-linkage pure module exactly to the dispatch: RED-first 0/71 evidence, module, schema v9, chain slot, pin amendments. Its push failed on sandbox credentials (the standing W3-a fallback — bundle + PR body); the architect applied the three phase commits on a3e3e4c (git am re-stamps to 5a7c98f/45ccd21/a583b03, content byte-identical to the reviewed tip 99deff3) and re-verified everything independently: event-link-check 71/71 standalone, full battery 66/66 GREEN (306s) through the pre-push gate. Landed surface: src/event-link.js (pure UMD, no src dependencies — resolveAutoLink the ONLY capture-side offer for the four press-side labels, computePressLinks the ONLY read-side counter with exactly five sums and no ratios inside, dangling ids unlinked-never-crash), schema v9 (the event-linkage step: identity on tags + relatedEventId pass-through, never defaulted/validated/dropped, > 9 throws), and the ladder-version pin family across 12 suites moved to ride-the-constant style with the exact-value pin centralized in ELM-3.1 — the amendment class the dispatch authorized and the right one going into an era that will not bump again soon but might (v10 would have re-broken twelve literal-8 suites). All seven flagged interpretations RATIFIED, recorded in spec §7 with the two follow-through notes: the counter reads stored links team-agnostic, so the §2.2 writer law ("never fires for the opponent") is enforced at the DM-1b renderer call site (auto-fill offered only on our-team events); and linkWindowSec plumbing is DM-1b (a top-level option already survives the ladder via unknown-field preservation — no schema change). Process note: the snapshot-flip guard fired during landing — the working tree was found at a stale Dec-19 commit 45 behind origin (pre-DM-1a state, event-link.js correctly absent); restored to origin/main before the patch applied, no damage, the flip is now an expected hazard of this environment and every landing script keeps the guard. NEXT: DM-1b — the architect hooks stage.
- 2026-12-30 — **DM-1b, the deferred-metrics architect hooks stage: the press-link story is live end-to-end.** The capture path writes the only links (auto-fill on our Press/Press Win/Recovery/Interception within the session window — Match setup → Tagging options, default 10s, 0 off); the detail panel displays them and offers exactly one edit, Unlink; the analytics panel carries the three linked ratios with their universes and the judgment count beside; the season CSV grows 79 → 81 (presses_linked, press_wins_linked — season-pooled, computed per session through computePressLinksByPlayer, the new by-player projection of the one counter); the coach report gains the Press & counter-press — linked section and DELIBERATELY omits the tagged-loss-denominated ratios (unexported denominator — the report’s own law). RED-first 17/79 → 79/79; battery 66 → 67 GREEN; thirteen NAMED+dated pin amendments; docs: metric-spec T8 + M-L2-C3/C4/C5 + NC-9 amendment + NC-12 re-affirmation, dictionary 81, README, ANALYST-GUIDE, spec §8 rulings. Samples regenerated through the real engines. Lessons: (1) the by-player linked cells CANNOT come from the season-wide per-player slice — liveness resolves within one session because event ids restart per session (the cross-session id-collision oracle pins it; the export gained eventsBySession); (2) "losses with no press linked" is not derivable from the counter’s five pinned sums — honest omission beats a fabricated envelope figure; (3) the measured-zero law is per-tail: the situation cells read eventsByPlayer, the linked cells read eventsBySession — a suite pin that assumed one law for both tails was wrong and the run said so.

- 2026-12-30 — **DM-2a, the line-break pure module: BUILDER STAGE LANDED + INTEGRATED (battery 68/68 GREEN on main @ ff56b48, 311s).** The builder delivered exactly to the dispatch: RED-first 0/89 (exit 1) with the module absent, then 89/89 on the module — and the architect re-verified the RED state independently in a detached worktree at the RED commit (71a5a00): 0/89 exit 1 reproduced on this machine. Delivery route: the standing credential fallback (patch bundle + PR body via the owner relay), applied cleanly on 8c36871 as three phase commits (git am re-stamps 71a5a00 / fa7690d / ff56b48, byte-identical to the reviewed tip b829948); full battery through the push gate. Landed surface: src/line-break.js (pure UMD window.LineBreakEngine — computeLineBreaks the ONLY read-side counter, six fields: five disjoint count sums + the live-lines copy; counts only; start INCLUSIVE / end STRICT; raw x never clamped; K1 null only on the absent engine; lineBreaksByPlayer the by-player projection — bare int per player, rows for attributed measured passes only), the pointState export on src/pass-endlocation.js (the ONE classifier = the both-points measured universe, exactly the CSV passes_with_end_location universe; the one authorized touch; 62/62 unamended), the chain slot immediately after pass-endlocation.js (MS-W1 NAMED + dated), session-schema.js UNTOUCHED (v9 stays; opponentLines rides the top-level carry-through, pinned by ladder oracles on v8 AND v0 files). All six flagged interpretations RATIFIED into spec section 9 — most consequentially the by-player row universe (measured passes only: a measured 0 for a measured player, no row for a never-measurable one — prohibition 7 zero-fill ban applied at the player grain) and the raw undefined-key period lookup (the ELM-1.15 law taken literally). The two dispatch disambiguation rulings are recorded with them: the DISJOINT envelope reading (passes with both points = measured + noLine, derived at render — the overlapping reading would double-count) and the classifier referent (the engine pointState, never a label list). Process notes: the builder reported its sandbox tree found on a stale branch (restored losslessly per the rules of engagement — the snapshot-flip hazard now bites both agents); the architect landing script aborted once on a false format alarm (a suite prints "62 passed, 0 failed", not "checks passed") — the check was corrected in place and re-run to the same evidence. NEXT: DM-2b — the architect hooks stage.
- 2026-12-30 (later) — **DM-2b, the deferred-metrics architect hooks stage: the recorded-opponent-line story is live end-to-end — and the DEFERRED-METRICS ERA IS CLOSED (DM-1a/b + DM-2a/b, all on main; battery 69/69 GREEN, 313s @ 3d8c83a).** The capture path records the opponent line per period in Match setup (four 0–100 inputs, stored as x-fractions in the top-level session object opponentLines; blank = not recorded; out-of-range = not recorded and the input normalized — never clamped, never invented); the analytics panel carries the Line breaks — recorded opponent line (measured) section (counts only, the §3.1 as-recorded sentence, the recorded-lines disclosure, honest zero coverage); the season CSV grows 81 -> 82 (line_breaking_passes, computed per session with that session’s opponentLines through linesBySession parallel to eventsBySession); the coach report carries the team-level line labelled as passes attributed to exported players. RED-first 0/60 -> 60/60 (the CSV tail, the report line, the renderer wiring over the real index.html via jsdom); four phase commits (RED test, hooks, pins + dictionary, docs) + this record; every pin NAMED + dated. Lessons: (1) the measured-zero vs absent-universe cell law differs BY DESIGN between the two era tails — every press-side player has a link universe (DM-1b cells read 0), a line-break universe needs a measured pass first (never-measured players read EMPTY); the CSV closure had to implement that distinction through the season accumulation, and spec §10.3 records it; (2) the RED suite leaked three passes in the RED state (an engine-present check, a negative check that is vacuously true when the section is absent, an engine-absent check) — each was gated on the hooks so the RED run is an honest 0/N; (3) the DESIGNED Analyst Guide HTML lagged one era (it still said 79 columns and had no DM-1b auto-link text) — a docs refresh must cover the designed copies, not only the markdown; (4) the DM-1b sample generator was lost with a tree flip (untracked) — rebuilt from the K1 generator and the DM-1b link story was reproduced exactly (18 / 12 / 6), the line-break story added (48 breaking · 108 measured · 13 beyond · 240 missing a point); (5) the first battery after the hooks had 8 red suites — every one a mechanical width/payload/dictionary pin, no real regression; one pin needed a second look (SC-T15.3’s TAIL loop needed the new column’s EMPTY expectation) and one in-suite typo was caught by the run. Samples regenerated through the real engines and visually checked (the report’s team profile line, the guide’s two new pages). NEXT: owner live QA on the §6.3 shortlist; the P3 menu stays open (code-signing, the 4a/4b/4c features, P5).# PitchLog — Worklog (durable copy)

> **Why this file exists:** the project worklog previously lived only in the
> sandbox workspace and was destroyed by every sandbox recycle (8+ so far).
> From 2026-12-03 it is committed to the repository — only what is on GitHub
> is durable. **Reconstruction notice:** entries below are rebuilt from the
> durable record (spec §10/§13 completion records, commit history, and the
> 2026-12-03 M3 gate verdict); the original prose was lost.
>
> **Rule going forward:** every milestone appends its entry IN THE SAME
> COMMIT as the milestone.

---

## 2026-12-15 — D1 follow-up: packet-C.7 cache round-trip CLOSED by post-merge CI runs (evidence recorded)

- The optional-outstanding C.7 item (cache round-trip verification) is closed —
  no manual re-run was needed: the two post-merge pushes to `main` exercised
  both cache paths on the SAME committed-lockfile key
  (`jsdom-scratch-Linux-e57b…`).
- Run 4 (49534787975, merge push `88097bf`): `Cache not found` (its job
  started ~2.5 min before run 3's save completed — a race, not a defect) →
  install step ran `npm ci`: "added 38 packages in 2s" (the scratch is 38
  packages / ~3 MB) → battery 42/42 GREEN → entry saved ("Cache saved with
  key: jsdom-scratch-Linux-e57b…").
- Run 5 (49536218069, records push `d637052`): `Cache hit` → 2.6 MB
  restored in ~1s → install step SKIPPED by the `cache-hit != 'true'`
  guard, exactly as designed → battery 42/42 GREEN (271s) → post step saved
  nothing ("Cache hit occurred on the primary key, not saving cache").
- Also captured from the run logs: GitHub flags the v4-pinned actions
  (checkout / setup-node / cache) as running on the deprecated Node 20
  runtime (forced to Node 24 platform-side). Benign today; an actions-major
  bump stays an optional future change, consistent with the register's
  earlier "optional bump later" note.
- Records-only commit; the PUSH-GATE re-proves the battery on main at push.

## 2026-12-15 — Stage 9 / D1 integrated: CI battery now runs on every PR and every push to main (PR #1, squash `88097bf`)

- First branch/PR integration under the single-builder model: builder delivered
  `feature/D1-ci-pipeline` (`920e1f1` → `bf18043` → `a655570`, gate-gated at each
  push); architect reviewed each state in clean worktrees — scope exactly the two
  owned files, packet C.1–C.8 verified, battery 42/42 GREEN (285–286s) per state —
  and issued APPROVED; owner squash-merged PR #1. Merged tree byte-identical to
  the reviewed head.
- CI runs the SAME `npm test` battery as the local PUSH-GATE on every pull
  request and every push to `main` (`docs/ci.md` = operating manual). Law:
  CI is advisory to the architect's review verdict; the owner merges.
- Two §19-style in-boundary deltas accepted with run-ID evidence: Node 20 → 24
  (jsdom 30.0.1 engines `^22.22.2 || ^24.15.0 || >=26`; CI run 49523042913) and
  `fetch-depth: 0` (`f2-f3-fix-check` reads git object `0732b35`; run
  49527050053). Final CI run 49529785673: 42/42 GREEN, 4m56s,
  cache-miss-first-run proven, scratch cache saved. The optional packet-C.7
  cache round-trip re-run remains open (non-blocking; exercised on every CI run).
- Post-merge verification: battery on merged main re-proven by this records
  commit's PUSH-GATE. Next builder task: D2 (touchline end-point) — holds for
  T-00 owner QA (§13/§16).

## 2026-12-14 — Stage 9 prep (T-A2): governance docs landed; T-A1 dedupe reviewed and verified lossless

- Landed into `docs/`: SYSTEM_ARCHITECTURE, REPOSITORY_STRUCTURE, API_CONTRACTS,
  DATABASE_SCHEMA, DEVELOPMENT_RULES, TESTING_STRATEGY, CHANGELOG,
  MULTI_AGENT_TASK_REGISTER — the governance set from the architect audit, issued
  under the approved wave plan.
- T-A1 review (48ac07e): the dedupe was verified against the pre-dedupe file — every
  removed block (bottom-block entries, old lines 660–1225) maps 1:1 to a surviving
  newest-first entry; zero unique content lost; the misplaced Stage 8 built entry
  correctly refiled at the top. No further repair needed.
- T-00 note: the independent battery verification is recorded in 48ac07e (42/42 GREEN,
  286s, incl. pass-endlocation-tests 62/62 and pass-endlocation-ui-check 55/55);
  Stage 8 owner QA (§13/§16) remains the close gate.
- Builder next: task D1 (CI pipeline) packet issued — independent, starts immediately.
  D2/D3 hold until T-00 owner QA closes Stage 8.

## 2026-12-08 — Stage 8 record repair: parallel-duplicate gate block, independent 42/42 verification, checkpoint tag filed

- THIRD parallel-build incident (cf. the M4-era discovery, the F1 re-land):
  a second builder assembled the full Phase C change set on 626e889 in
  parallel with the published build; its push was correctly BLOCKED by
  the PUSH-GATE (non-fast-forward; published history is authoritative,
  force-push forbidden). The duplicate was discarded; the published
  line (1f5019c) adopted.
- Independent verification on the adopted tree: full battery re-run —
  42/42 suites GREEN (286s), including pass-endlocation-tests 62/62 and
  pass-endlocation-ui-check 55/55.
- Record repairs (this commit + the tag): (1) the checkpoint tag
  pitchlog-pass-endlocation-v1 was recorded in the worklog at c00f166
  but never created/pushed — filed now at c00f166; (2) docs/worklog.md
  carried an accidental full duplicate of the entire file (header
  truncated "itchLog …") concatenated after the misplaced Stage 8
  built entry — deduplicated, and the Stage 8 built entry filed at the
  top per the newest-first convention.
- Owner QA remains the Stage 8 close gate (§13/§16).

## 2026-12-08 — Stage 8 built: pass end-location fields (Phases C+D) — owner QA next

- **Phase A** (`b7ffff8`): `src/pass-endlocation.js` UMD engine
  (`window.PassEndEngine`) — computePassEndMetrics: Progressive Passes
  (dx ≥ 0.25, side-aware, inclusive), Switches of Play (L↔R pair,
  side-agnostic), Final-Third Entries (via pass, side-aware); P4
  envelopes (den = total − noStart − invalid), P5 n/a at den 0, purity +
  determinism test-asserted; zone literals byte-copied from analytics.js
  (frozen file untouched). index.html tag placed between recent-form.js
  and season-csv.js per the §18 V1.1 ruling (RFU-2d left unmodified).
- **Phase B** (`626e889`): `tests/pass-endlocation-tests.js` — 62
  hand-computed oracles GREEN (RED demonstrated vs stub first);
  `tests/pass-endlocation-ui-check.js` authored RED as the Phase C work
  plan, held out as `.pending-phase-c` per the §19 sequencing ruling
  (PUSH-GATE blocks red pushes); spec §19 records the sequencing + the
  column-width pin inventory.
- **Phase C** (this commit): schema v5 (main.js — the ONLY authorized
  main.js delta: version, chain comment, v4→v5 normalize-or-null step);
  `buildEventBase` gains `endLocation: null` right after `location: null`;
  `normalizeTagFields` coerces endPoint (=== true only, presence-gated);
  defaults Pass/Key Pass/Cross gain `endPoint: true`;
  `newTagEndPoint` checkbox in the tag editor (add/edit/reactivate paths
  follow the interval pattern); detail-panel + floating-dock Start/End
  modes (Clear end, legend, hollow end dot, dashed segment, existing-data
  stays editable, Start is the default on panel open, touchline
  start-only); CSV tail-appends (match-events +3, full-analysis +5,
  season-events +3) with `locationZone` reused (no second mapping);
  Analytics-tab read-only "Pass End-Location (measured)" section (engine
  called exactly once, constants echoed from params, whole-match scope
  labeled); season-player +4 columns via window.PassEndEngine inside
  season-csv.js (eventsByPlayer sliced by the caller on the raw
  ev.playerId identity — never a second implementation). Dictionary +
  PSD §8.2 updated in the same commit.
- **§19 pre-existing-suite deltas** (all enumerated in spec §19, each
  commented at the check): script-chain (MS-W1, Phase A); CSV widths
  (matchday-sim S13 std 19→22 / full 36→41 / season 20→23 + CSV-STD-5
  exact header; r2a STD_HEADER/F4b/F9b/F9c; r2b STD20/F3/F4/F14/F16;
  r1 C20/C21/C-S5; season-csv-check SC-T2.2/2.3/2.6/4.2); schema-version
  pins (AS-S16; integrity-harness ×9 incl. the newer-version probe 5→6;
  roster-persistence ×6; r1 A1/A3/A10/A11/A12); payload-shape whitelist
  (f2-f3 F2-2c/2h gains endLocation:null).
- **Phase D** (same commit, time-boxed): README known-limits refreshed
  (stale v1 claims removed; touchline end-point limitation stated) +
  feature map; package.json 0.1.0 → 0.2.0; UI suite renamed into the
  battery (55/55 GREEN); engine smoke 34/34 (diagnostic, outside repo).
- One real defect found and fixed during integration: the season-csv
  Stage 8 tail was wired as a callable instead of the array it receives
  (`(peCells || …)` — caught by the r2a/r2b boots via a /tmp diagnostic
  harness, fixed, re-verified: season-player 67 cols × 6 rows, tail
  `passes_with_end_location,progressive_passes,switches_of_play,
  final_third_entries`).
- Commit + push per phase (A: `b7ffff8`, B: `626e889`; C+D landed as
  `3f9bdc7`+`99ef34f`, §19 test-delta rounds as `c00f166` — the gate
  caught the last three pins, all fixed as named, commented deltas and
  recorded in spec §19 items 9-10).
- **CHECKPOINT `pitchlog-pass-endlocation-v1` = `c00f166`** — origin/main,
  PUSH-GATE battery GREEN 42/42 at the push. Owner QA next per §13/§16;
  Stage 8 opens the measured-metrics era (NC-6/7/8 partial closure).

## 2026-12-08 — Stage 8 specified: pass end-location fields (NC-6/7/8) — spec V1.0, metric spec V6.0 cross-note; build order issued

- Feature selection: the owner picked **pass end-location fields (NC-6/7/8)**
  from the architect's grounded menu (1 tagging qualifiers · 2 end-location ·
  3 relatedEventId linkage · 4 multi-angle sync). Stage 8 opened.
- Ground truth (all verified at `868cc44`, clean tree): events already carry an
  optional start point `location {x,y}` (letterbox-mapped SVG clicks, panel +
  dock + touchline) with the zone DERIVED at analysis time from the fixed 3×3
  (`analytics.js` THIRDS/CHANNELS, T2 orientation, `'Unlocated'` bucket,
  min-sample 6); sessions are at schema v4 with unknown-key-preserving additive
  migration; tag objects carry optional metadata (color/size/mods/active) with
  `label` as the sole identity; exports are hardcoded column literals validated
  against `docs/export-data-dictionary.md` by the r2b suite; the detached
  window is video-only (all tagging through the one renderer path);
  `analytics.js` FROZEN.
- **Spec `docs/pass-endlocation-specification.md` (V1.0, APPROVED FOR BUILD):**
  one additive event field `endLocation` (schema v5 migration, v4→v5
  normalize-or-null, never inferred); one optional tag flag `endPoint` (defaults:
  Pass, Key Pass, Cross; tag-editor checkbox for custom tags; absent = old
  behavior); new UMD engine `src/pass-endlocation.js` (label-agnostic measured
  family over events with BOTH points: **Progressive Passes (measured)**
  dx ≥ 0.25 side-aware under T2 · **Switches of Play (measured)** L↔R channel
  pair · **Final-Third Entries (via pass)** third-crossing rule — P4
  envelopes + unattributed buckets on everything, P5 nulls, P7 no means/ratios
  in v1); UI is post-hoc on the existing event (detail-panel + dock Start/End
  mode; click path stays synchronous — autosave/undo/sequenceId untouched;
  touchline start-only in v1, stated honestly); CSV tail-append columns for
  match-events/full-analysis/season-events + 4 season-player columns,
  dictionary same-commit; Analytics-tab read-only section; README +
  version 0.2.0 housekeeping in Phase D.
- **Rulings:** the "two qualifier groups" recommendation (M-B5–B8 note) is
  superseded by measurement, NOT implemented — the §1.3 subtype axis is
  byte-untouched; line-breaks stay NOT-COMPUTABLE (no opponent structure);
  `analytics.js` untouched (new module, frozen-engine law); NC-6/7/8 status
  lifts at the implementation commit, not by the cross-note.
- **Metric spec V6.0 cross-note** applied (header note + §7 NC-8 inline clause)
  in the same commit. Battery plan: 40 → 42 (two new suites, RED-first);
  build phases A–D authorized; commit+push at every phase, persistent repo
  path only (loss forensics of 2026-12-08).

## 2026-12-08 — Stage 7 Round 2 CLOSED — owner re-QA PASS ("all good") on `187252d`

- The owner pulled `187252d` and re-ran QA on their real Electron machine:
  the verdict was **"all good"**. The §8 replay that had stalled at step 1
  on 2026-12-07 (YT embed error 153 on file://) now passes from step 1
  onward, and all three §11 extras passed: a local video opening,
  playing and SEEKING in the main window (the Range proof), the
  detach/reattach of a local video, and one M4 export sanity check.
- F1 is confirmed fixed in the field, not just in the battery. The
  loopback-origin design (spec §11 V1.1) is now the load-bearing fix for
  any future embed work; the §5.2 honest-error machinery was never at
  fault and required no change.
- Stage 7 (YouTube live source: watch + tag live) is CLOSED. Open items
  carried to the backlog: none from QA; the §11 waiver remains
  one-time/loss-driven per the 2026-12-08 ruling.

## 2026-12-08 — F1 re-landed (`187252d`) — gate review VERDICT: APPROVE; owner re-QA next

- **Loss forensic:** the builder reported the F1 build complete as commit
  `00361f8` (RED evidence + 40/40 battery + server smoke per its report),
  push blocked by a credential wipe. Forensics (2026-12-08): `00361f8`
  exists NOWHERE — not in any ref, reflog, dangling object, origin, or the
  /tmp workspace snapshot; no fix files anywhere on disk; the boot log
  shows a fresh sandbox (2026-12-08T13:15Z). The builder's working copy
  lived in a non-persistent location — the SECOND lost-build incident
  (cf. the M4-era parallel-build discovery).
- **Deviation ruling:** rather than re-relay another loss-prone
  round-trip, the ARCHITECT re-landed the fix directly in the persistent
  repo, from spec §11 + the builder's reported design (mediaUrlFor
  relative composition with the file:-document compat branch preserving
  the frozen VV-S3/VV15 assignment literals; a transient handoffUrl
  compose/restore at reattach so currentVideoUrl keeps its file: value
  for the detach handoff; the 153 mapping). Recorded as a ONE-TIME,
  loss-driven deviation from §10's builder-implements assignment; the
  §11 waiver scope was honored exactly (3 files, nothing else).
- **RED-first (reconstructed):** YTF1–YTF4 appended on the pristine
  `6fc0c53` tree → 122 passed / 4 failed, exactly YTF1–YTF4 (matching
  the builder's reported RED pattern), every pre-existing pin green.
- **GREEN:** workspace-ui-check 126/126 (122 → 126 per §11); full
  battery 40/40 suites (280s) — all frozen suites intact (VV-S3/VV15,
  integrity-harness stub-window flow, autosave, every WS scenario).
- **Functional smoke of the REAL server** (`scripts/f1-server-smoke.js`,
  diagnostic only, not committed): 21/21 — static 200/404/403(traversal
  refusal); /local-media 200/206×3 forms/416×2/404/400/405/HEAD with
  byte-exact Content-Range offsets; clean process exit (unref proof);
  the EADDRINUSE mechanism proven via once('error') and the shipped code
  demonstrably retried 8931→8932 with loadURL on the retried port (one
  double-require harness artifact documented in the smoke; unreachable
  in the single-require real app).
- **ONE commit `187252d`** on `6fc0c53`; PUSH-GATE battery GREEN at push
  (40/40, 280s); `origin/main == 187252d` verified. (The push needed the
  credential-helper re-set after the recycle wiped ~/.gitconfig — the
  established PAT flow, applied by the architect.)
- **Gate verdict: APPROVE.** §11 conformance: 127.0.0.1-only bind (no
  0.0.0.0 anywhere), ports 8931→8940 on EADDRINUSE with honest
  exhaustion failure, /local-media Range/206 + extension whitelist +
  is-file check, main-window loadURL from the listen callback, the
  detached window byte-untouched (YTF4), the whenReady block untouched
  (PM8 green), CSP/preload/IPC untouched, zero new IPC. Owner re-QA
  next: the full §8 list from step 1, PLUS a local video
  opening/playing/SEEKING in the main window (the Range proof),
  detach/reattach of a local video, and one M4 export sanity.

## 2026-12-07 — Stage 7 owner QA: F1 filed — YT embed fails on file:// (error 153); spec §11 fix issued

- Owner QA step 1 FAILED in real Electron: a valid pasted YouTube URL →
  `handleYouTubeError` fallback (an unmapped code). The §5.2 machinery
  worked exactly as designed (honest panel, transport reset, URL input
  reachable, no stranded mode) — QA paused at step 1; steps 2–8 pending
  the fix.
- Root cause (architect repro, `scripts/yt-repro/`, BOTH origins tested):
  the renderer loads from file:// → `location.origin` is "file://" → the
  IFrame API omits the `origin` param from the embed URL → YouTube refuses
  the session with **153** (undocumented sibling of 150). `playerVars`
  synthetics proven useless — `origin=null` → 153 after onReady;
  `origin=file://` → silent hang; `origin=https://www.youtube.com` →
  messages unreachable. A file:// page can never satisfy the embed's
  origin check AND receive the events: renderer-only fix IMPOSSIBLE
  (catch-22). The same repro over `http://127.0.0.1` passes onReady,
  duration, playback semantics with ZERO CSP violations.
- RULING: §3's "no main-process involvement" is FALSIFIED by reality;
  amended by spec §11 (QA FIX F1, V1.1): loopback http server in main.js
  (127.0.0.1 bind only, Range-capable `/local-media` with extension
  whitelist, `loadURL` for the MAIN window) + renderer video section
  composing the RELATIVE media URL + mapping 153; detached window stays
  file:// (§5.6); CSP unchanged; zero new IPC still holds. Fix waiver:
  main.js (server + load ONLY), renderer.js (media-URL + 153 ONLY), pins
  YTF1–YTF4 (122 → 126; YTF4 pins the detached window's loadFile as a
  regression guard).
- Build order issued to the builder: RED-first, ONE commit, PUSH-GATE →
  architect gate review → owner re-QA (the full §8 list + local-video
  seek/Range proof + detach/reattach + one M4 export sanity).

## 2026-12-07 — Stage 7 round 1 gate review (`364487e`) — VERDICT: APPROVE (one ruling recorded)

- Base verified: ONE commit `364487e` directly on the M4 close record
  `6c89ca5`; tree clean; GitHub still only `main` (the builder's
  `reproduction-archive` is local-only reference, re-created after its
  recycle).
- Waiver §9: EXACT — four files, +770/−6 (numstat): index.html 17+/1−
  (the §5.7 CSP line — EXACTLY `https://www.youtube.com` in `script-src` +
  `frame-src`, no other directive widened, no wildcard; the §5.1 URL
  affordance; `#youtubePlayerBox` hidden), renderer.js 331+/5− (video
  section + the two §5.4 tagging gates — see the ruling), styles.css
  88+/0− (pure append), workspace suite 334+/0− (pure append;
  pre-existing 112 pins untouched). preload, main.js, detached-video.*,
  engine, module, package.json untouched — zero new IPC by construction.
- RULING on the declared deviation: ACCEPTED. §5.4 textually mandates the
  mode-aware "a video source is loaded" gate (`getMatchSecondsFromVideo`),
  and the SAME "is the video actually usable" test lives inline at the two
  tagging gates — `buildEventTimestamps` and `finishInterval` — which the
  §9 anchor list (illustrative "≈") under-specified. The touch is exactly
  those sites; the local branch stays byte-identical (the TP-S9 literal
  `video.readyState >= 2` preserved INSIDE `finishInterval`), so every
  pre-existing suite passes UNMODIFIED. The alternative shapes both
  violate the spec: a shared helper would break TP-S9's source-level pin;
  leaving the gates local-only would break §5.4's "participates exactly
  like a local file". Note: `getMatchSecondsFromVideo` uses the small
  `videoSourceIsLoaded()` helper while the tagging gates inline the
  ternary — two shapes, one law; the difference is forced by TP-S9.
- Conformance §5.1–§5.9 reviewed line-by-line against the diff: parser
  pure (http(s) gate BEFORE URL construction — `javascript:`/`data:`
  never evaluated; host allowlist; exact 11-char ID; no network, no DOM);
  trio mode-dispatching with detached priority; guarded wrapper calls at
  EVERY site (the §15.6/§17.4 pattern); seekable-only seeks —
  live-without-DVR seek is a silent no-op and the scrub bar is disabled
  at duration 0 (§5.3/§5.5); §5.2 errors through the existing videoError
  panel (101/150 exact message, NO relink button, transport reset, mode →
  'none', URL input reachable via the yt-error-layout stacking) plus an
  honest offline failure for the API script; §5.6 detach disabled with
  the tooltip restored on teardown; §5.9 teardown-first local loading and
  the volume choice riding every source; §5.8 nothing blocks the
  VOD-after-live transition. Speed control is disabled in YouTube mode
  (no rate wiring in round 1) — honest state, within §4's out-of-scope.
- Independent runs on the build tree: workspace suite **122/122**;
  battery **40/40** (own run, 282s; plus the PUSH-GATE re-run at push).
- RED evidence: captured at the base `6c89ca5` pre-build — 112 passed /
  10 FAILED, exactly YT1–YT10, zero jsdom errors (commit body).
- Next: §8 owner QA (8 steps) → worklog close record → Stage 7 closes and
  the §9 waiver expires.

## 2026-12-07 — M4 owner QA 7/7 PASS — M4 CLOSED; Stage 5 closes WITH M4; Stage 7 build order issued

- Owner QA (§17.8, real Electron): ALL SEVEN CHECKS PASS — the button reads
  'Export PDF' and opens the save dialog with the sanitized suggested name;
  saving writes the PDF and opens it in the system viewer; white A4 with the
  §15.3 header line and all nine §13 sections, no browser URL/date stamps;
  an expanded sequence detail's §16.10 attribution block prints white and
  unsplit; cancel leaves no file, no error box, no stranded print-mode
  class; Ctrl+P with the dashboard open still yields the print-layout
  document; pagination sane (sequences start on a fresh page, no row
  splits). The §15.1 print-dialog defect that REOPENED Stage 5 is hereby
  RESOLVED.
- **M4 CLOSED** — build `006b4bf` (the builder's re-landed implementation,
  per the `0507e5d` resolution), gate review APPROVE (`4dbbc35`), owner QA
  this entry. Per the §17.7 closing law, **Stage 5 closes WITH M4**: the
  match-analysis era (§13–§17) is complete — built, gate-reviewed, QA'd,
  exported.
- Totals at the close commit: battery 40/40 suites; UI 114/114 (incl.
  MA-U19a–f); model 151/151; attribution 65/65. Engine anchor `1358cf50…`
  (1980L), module anchor `2cdaffc7…` (2151L). Backlog: F5 (index.html:573
  stale print-pathway comment — fix in a future index.html-touching
  milestone).
- **Stage 7 ACTIVATED** per the sequencing law
  (`docs/youtube-live-source-specification.md` V1.0, at `1c86cd6`): M4's
  §17.6 waiver has expired and the §9 waiver is now LIVE (index.html CSP
  line 36 + video-pane markup; renderer video section ONLY per the spec
  anchors; styles pure append; workspace-ui-check YT block). Build order
  issued to the owner's builder agent: round 1 = watch + tag live from ANY
  public YouTube URL (owner decisions §1 locked; tags align to the video;
  no latency countermeasures — §4 records what is out of scope), YT1–YT10
  appended RED-FIRST to `tests/workspace-ui-check.js` (112 → 122; battery
  stays 40 suites; the YouTube player is always a spy-stub in jsdom and
  every wrapper call site is guarded), ONE commit with the RED evidence in
  its body, PUSH-GATE, then architect gate review → owner QA (spec §8).

## 2026-12-06 — M4 gate review (`006b4bf`, re-landed on canonical main) — VERDICT: APPROVE

- The builder executed the `0507e5d` resolution exactly: reproduction work
  kept on a local-only branch (ls-remote confirms GitHub has only `main`),
  M4 cherry-picked as ONE commit `006b4bf` directly onto `0507e5d`; the
  docs sync and Stage 6 reproduction were discarded as builds (kept as
  evidence only).
- Waiver scope §17.6: EXACT — five files (preload +4, main +44, renderer
  +69, index.html one line, UI suite +144); styles.css, analytics.js,
  match-analysis.js, package.json and all docs untouched — engine anchor
  `1358cf50…` (1980L) and module anchor `2cdaffc7…` (2151L) verified
  unchanged.
- Conformance §17.1–17.5 reviewed line-by-line against the spec text:
  handler contract exact (PDF filter; fallback-sanitized defaultPath;
  canceled ⇒ `{ok:false, canceled:true}`; printToPDF A4, 0.4" margins,
  printBackground, displayHeaderFooter absent; fs.promises write;
  shell.openPath; exportCsv error convention); sanitizer fallback
  preserves legacy behavior for existing call sites; renderer diff
  confined to the print section (open-modal guard, §17.4 bridge guard,
  §15.3 header refresh, suggested-name composer from the §15.3 source
  fields — always non-empty, print-mode class held across the round-trip,
  button disabled/re-enabled in the finally, no renderer-side error UI);
  ZERO `window.print` call sites at HEAD; suite-hunk integrity: only
  MA-U17a/U17f rewritten in place, MA-U19a–f appended, MA-U17b/c/d/e/g
  untouched.
- Independent runs on the canonical tree: UI suite **114/114**; battery
  **40/40** (277s own run; plus the PUSH-GATE re-runs at push — three
  green runs on this tree).
- RED evidence: captured against the builder's own pre-build tree
  (106/114, base `5bf5bbb`) — transfers to the canonical base because the
  patched regions were verified byte-identical before the cherry-pick
  (recorded at `0507e5d`).
- Findings: **F5** (minor, backlog — not gate-blocking) index.html:573
  still describes the OLD §15 button pathway ("no IPC, no new dialog");
  the §17.6 waiver deliberately allowed only line 582, so the stale
  comment remains. Fix in a future index.html-touching milestone.
- Next: §17.8 owner QA (7 steps) → worklog close record → Stage 5 closes
  WITH M4 → Stage 7 (YouTube live, spec at `1c86cd6`) begins; its §9
  waiver activates at M4 close per the sequencing law.
- Postscript: the verdict-record push was initially blocked — the sandbox
  recycle wiped `~/.git-credentials` (the documented M2 failure class;
  confirmed store-absent; `gh` is not installed in the architect sandbox,
  so there is no PAT-free recovery path here). Fetch still works (public
  repo). The earlier 'token revoked by the rotation' hypothesis was too
  hasty — the store wipe alone explains the failure. `4dbbc35` (verdict
  record) and this postscript ride ONE gate push once a valid PAT is
  stored via the established method (`umask 077` → `~/.git-credentials`
  → `chmod 600`).

## 2026-12-04 — Parallel-build discovery: builder rebuilt Stage 6 + M4 on a stale clone; resolution issued

- The builder agent's environment was frozen at `995f37b` (cloned before the
  Stage 6 era; with credentials wiped it never re-fetched). Given the V6.0
  spec upload and "go", it treated the completion records as a build order
  and independently rebuilt: docs sync `096cd58`, Stage 6 `5bf5bbb`
  (analytics 1946→1983, module 2084→2183, its own 65-assertion suite
  27/17/21, RED 15/65→65/65, τ sensitivity = exactly the record's 9-pin
  set), M4 `721aa56` (waiver-exact 5 files, RED 106/114→114/114). Unpushed
  — its PAT was wiped; the push was blocked at the credential level.
- Gate verdict: the work is sound RED-first building and a genuine
  independent VALIDATION of the spec's reproducibility (same 65-assertion
  split and same 9-pin sensitivity set as the canonical `cc847fb` record)
  — but two of the three commits are REDUNDANT on the canonical line:
  Stage 6 is already built AND owner-QA'd 6/6 + closed (`cc847fb`,
  `43cf67e`), and the docs are already V6.0+ (the Stage 7 spec landed at
  `1c86cd6`). Pushing its 3 commits is impossible (non-fast-forward on a
  7-commit-stale base); force-pushing would erase the durable record and
  is forbidden.
- Verified applicability fact: the 5 §17 waiver files (preload, main,
  renderer, index.html, match-analysis-ui-check) are BYTE-IDENTICAL
  between `995f37b` and `1c86cd6` (empty diff checked), and the UI-suite
  baseline (108 checks) matches — so the builder's M4 commit `721aa56`
  applies cleanly onto current main.
- Resolution issued to the owner: land ONLY the M4 commit on current main.
  Path 1 (preferred): builder `git fetch origin` (public repo — no PAT
  needed), archive its work on a branch, `git reset --hard origin/main`,
  `git cherry-pick 721aa56` (RED evidence already carried in the commit
  body; base regions byte-identical so it transfers), verify 114/114 +
  battery 40/40, push through the gate with a fresh PAT. Path 2 (no PAT at
  hand): send `git show 721aa56` output to the architect for integration +
  gate + push. The Stage 6 reproduction and docs sync are kept as evidence
  ONLY and must never be merged (the builder's suite file collides by name
  with the canonical `tests/sequence-attribution-tests.js`).

## 2026-12-04 — Stage 7 specified: YouTube live source, round 1 (standalone spec V1.0)

- Owner product decisions locked (5): any public YouTube link; remote
  (tags align to the video shown — the 10–45 s stream delay is accepted);
  the same link reviews as VOD after the stream ends; local files remain
  a full second source; round 1 = watch + tag live only (DVR scrub UI,
  jump-to-event on live, detached-window YouTube, quality/latency tuning
  explicitly OUT — round-2 candidates).
- Spec authored: docs/youtube-live-source-specification.md (V1.0,
  standalone per the save-flow/spatial-heatmap pattern): official IFrame
  Player embed; a source-mode layer extending the renderer's existing
  getCurrentTime/getDuration/seekTo trio (renderer.js:1387–1402); CSP
  gains exactly `https://www.youtube.com` in script-src + frame-src
  (narrow amendment law, no wildcards); URL parser law (watch/youtu.be/
  live forms, 11-char ID, everything else rejected); embed-forbidden
  handling via the existing videoError panel; live seek guard (no-op on
  no-DVR streams); detach stays local-only; VOD-after-live honesty;
  clock/tagging semantics UNCHANGED (existing videoSyncOffset machinery).
- Zero main-process surface: no main.js/preload.js/IPC changes, no new
  files, no new dependencies.
- Pins YT1–YT10 appended to tests/workspace-ui-check.js; every existing
  suite must pass UNMODIFIED (video-seek-domain, video-volume,
  renderer-wiring, WS scenarios). RED-first; one-commit protocol;
  architect gate review → owner QA (spec §8).
- SEQUENCING LAW: implemented ONLY after M4 closes (waivers do not
  overlap). M4 remains the only open build order.

## 2026-12-04 — Print pathway escalated to defect: Stage 5 REOPENED, M4 opened (spec V6.0 §17)

- Owner corrected QA: 7/7 hands-on steps pass; the §15.1 dialog pathway is
  nonetheless escalated from accepted limitation to DEFECT by owner
  decision (no preview, no output control — not acceptable as the primary
  coach artifact path).
- Stage 5 (§16) REMAINS OPEN until M4 closes.
- M4 build order authored: spec V6.0 §17 — Export-PDF via main-process
  printToPDF (save dialog → system viewer = the preview); print CSS and
  the §15.7 Ctrl+P pathway unchanged; scoped waiver §17.6 lifts the
  protected-file law for exactly five files, expiring at M4 close.
- Division of labor (2026-12-03 directive) in effect: the owner's builder
  agent implements §17 in ONE commit with RED evidence; the architect
  gate-reviews; the owner QA's per §17.8.
- Docs-only commit; battery green at push.

## 2026-12-03 — Stage 6 owner QA: ALL SIX STEPS PASS — STAGE 6 CLOSED

- Owner hands-on QA: steps 1–6 PASS (block presence/absence rule; four
  §13.4-convention rows with engine counts incl. honest zeros; whole-match
  §13.4 team table unchanged; expand/collapse/switch one-block-at-a-time;
  Stage 5 detail behaviors intact; attribution block prints white, no
  page split).
- Print-dialog note (screenshot verified): the Windows system print dialog
  reports "This app doesn't support print preview". Diagnosis: expected
  Electron-on-Windows artifact — the renderer's guarded `window.print()`
  (renderer.js:5801, the Stage 4C §15.6 path) opened the native Windows
  GDI print dialog, whose preview pane is ALWAYS empty for calling apps;
  Chromium's thumbnail preview is simply not part of that dialog. It is
  NOT a defect in the app's print pathway or the print CSS — printing via
  the selected "Microsoft Print to PDF" proceeds normally and the
  ma-printing CSS applies to the output. Recorded as a known limitation,
  not a Stage 6 defect. Candidate follow-up (needs its own spec + owner
  approval; touches main.js/preload.js/renderer.js — all currently frozen
  surfaces): a Stage 7 `printToPDF`-based "Export PDF" action with a real
  preview.
- PROCESS (owner directive, effective from the next build item): division
  of labor — this agent owns the ARCHITECTURE + SPECIFICATIONS and the
  GATE REVIEW; implementation builds are executed by the owner's builder
  agent, then reviewed here before owner QA. Stages 4A–6 were built
  in-sandbox (on the record above); the split applies to all future
  build items, starting with any Stage 7.
- STAGE 6 CLOSED. Battery 40/40 at HEAD.

## 2026-12-03 — Stage 6 built: per-sequence transition attribution (M3)

- Build commit `cc847fb` (single commit — engine + module + styles + suite;
  the one-suite-file shape makes a split push carry a red suite, which the
  gate blocks). RED evidence pre-build: 22 pass / 35 fail — every failure
  the §16.10 surface, every pass an unchanged law.
- Engine (first sanctioned change since the freeze, scoped to §16.10 only):
  `sequenceAttribution` helper reusing `linkedCount` intra-sequence;
  `attribution` object on every A.sequences row with taus in params;
  1946 → 1980 lines; new anchor sha 1358cf50….
- Module: `sequenceAttributionModel` pass-through (never computes linkage);
  attribution block in the sequence detail (show rule: our PT/TO; §13.4
  labels; τ from engine params); 2084 → 2151 lines; new anchor sha
  2cdaffc7…. Styles +51 lines (screen + print laws). index.html and
  renderer.js UNCHANGED (§16.9 held).
- Suite: 65/65 (SA-E 27 / SA-M 17 / SA-U 21); oracle corrections during
  RED: whole-match den 3→4→5 (fixture grew PT@200 — the isolated
  τ-boundary probe that makes E2.1 load-bearing). Sensitivity demo (live):
  TAU_SHOT 10→15 fails exactly the 9 τ pins; byte-exact restore verified.
- Battery 40/40 at the build commit; pushed through PUSH-GATE. §10/§11
  completion records + this entry in the same docs commit.
- Remaining for Stage 6 close: owner hands-on QA (protocol to follow).

## 2026-12-03 — Stage 6 opened: M1 audit accepted, M2 spec V5.0 written

- Owner accepted the M1 scope ruling (intra-sequence only; exactly the §9.3
  four-relationship family; counts not ratios; engine-computed, module
  displays; index.html/renderer.js unchanged).
- M1 audit verified: `containsTransition` is label presence only
  (analytics.js:995-997); `linkedCount` (:736-752) implements metric spec
  §9.3 L(τ) verbatim (greedy backward, nearest preceding, linkage a
  function); τs declared TAU_SHOT=10 / TAU_TURNOVER=15 (:94-95) and exposed
  in params (:1932); sequences group ALL events by sequenceId (:980-985);
  module already joins engine rows into the detail (:877, :1708).
- M2 (this commit): dashboard spec → V5.0 (§1 Stage 6 clause; §10 SA-E/M/U
  test plan + FIXTURE LAW; §11 V5.0 addendum for new anchors; §12.13
  superseded; §13.8 one-exception clause; §16.2 freeze-lift scoped to
  §16.10; §16.9 rewritten for Stage 6; NEW §16.10 attribution law).
  metric-specification.md → §9.3 per-sequence application clause. Engine
  freeze lifted ONLY for the §16.10 surface — first sanctioned
  analytics.js change since the freeze.
- Next: M3 RED-first — `tests/sequence-attribution-tests.js` (SA-E/M/U),
  battery 39 → 40, then the engine surface + module display, gated push
  at every milestone.

## 2026-12-03 — Stage 5 owner QA: ALL SEVEN STEPS PASS — STAGE 5 CLOSED

- Owner executed the 7-step hands-on protocol in Electron on a real session
  (1 expand/close/switch · 2 seek walk · 3 path map · 4 open badge ·
  5 mixed-team rows · 6 print/PDF fidelity · 7 4B regression spot-checks):
  reported **all pass**.
- Known F1 pre-existing quirk (4B section-title drop after a filter change)
  was excluded from the regression bar by design — backlog candidate, not a
  Stage 5 defect.
- **Stage 5 (sequence exploration) is CLOSED** — owner QA was the final gate
  after the M3 code gate verdict (2026-12-03, APPROVE) and the first live
  PUSH-GATE exercise (272s, 39/39 suites GREEN).
- Carried into the backlog: F1 title fix, repo visibility decision (still
  publicly readable), optional PAT rescope (Contents read/write only).
- Environment note for future recoveries: a sandbox snapshot restore flipped
  every tracked file's mode bit to 755 (content untouched — `git diff`
  reported 0 insertions/0 deletions across 63 files). Neutralized with
  `git config core.filemode false` (clone-local); content verified against
  the module anchor sha. If status ever shows everything modified again
  after a recycle, check mode bits first.

## 2026-12-03 — Credentials restored; first live PUSH-GATE exercise (F3 partial)

- Owner supplied a rotated PAT (previous sandbox credentials died in recycle
  #8). Saved only in the remote URL of the local clone — never in a committed
  file, never echoed in output.
- Write access verified against the GitHub API before pushing (`push: true`;
  token in fact carries admin/maintain — broader than needed; a Contents
  read/write fine-grained token would suffice — owner may wish to rescope).
- Visibility re-probe: anonymous `ls-remote` on the repo still succeeds → the
  repository remains **publicly readable**. Visibility decision still open
  with the owner (recommendation on record: go Private).
- The recovery commits are then pushed through the freshly reconstructed
  `.git/hooks/pre-push` — the first live exercise of the gate (a completed
  push is itself the record that the battery ran green; the hook blocks red).

## 2026-12-03 — Stage 5 M3 independent gate review — VERDICT: APPROVE

- The coding agent's M3 report was treated as evidence and independently
  re-verified on a fresh clone at the pushed state:
  - State: HEAD = origin/main = `995f37b`, tree clean; module anchor sha256
    `8b9db18215ac3fbe88d200a25ad40b1ba3f5b90f9a092b9aff3142e92f23063c`,
    2084 lines.
  - Boundaries: `9525d63..995f37b` touches exactly 5 files; `index.html`,
    `renderer.js`, `analytics.js`, the protected files and `package.json`
    untouched (§16.9 held).
  - Suites (own runs): model **151/151**, UI **108/108**; battery **39/39
    GREEN** (272s).
  - RED-first re-verified by swapping the pre-A module back in: **141/151**
    with exactly the 10 MA-M16 failures (M16.1–9, M16.12; M16.10/11 vacuously
    green pre-implementation); pre-B styles swap: **107/108** with exactly
    MA-U18h (identical six-sub-pin signature). Byte-exact restores verified
    by sha both times.
  - Sensitivity re-verified: group-key prefix perturbation (ids/byId keys
    kept full) → **145/151**, exactly M16.1/2/3/5/6/7; open-badge law
    unaffected; restore sha pair verified.
  - Law-by-law §16.1–16.9 + §15.8: PASS. The path model's isGoal literal
    mirrors the engine's own rule (`analytics.js:229`) — a faithful copy
    where the engine cannot be called, not a second source of truth.
- Deviations adjudicated: **title-preserving toggle ACCEPTED** (basis
  confirmed: `reRenderSection` at `match-analysis.js:1920` replaces the whole
  section and the 4B call sites `:1939`/`:1946` pass title-less inner
  builders — pre-existing defect, logged as F1); badge timing ACCEPTED (the
  only reading coherent with §16.7); U18 RED scope moot after re-verification;
  play-order numbering ACCEPTED (pinned in M16.5/U18d).
- **M3 moves to analyst hands-on QA; Stage 5 closes on QA pass.**
- Findings: **F1** pre-existing 4B section-title drop (backlog candidate; do
  NOT fix inside Stage 5) · **F2** worklog was never committed → this file ·
  **F3** repository publicly readable + PAT rotation pending · **F4** PUSH-GATE
  hook lost in recycle → reconstructed as `scripts/push-gate.sh` (install
  documented in its header).

## 2026-12-03 — Sandbox recycle #8

- Workspace wiped again (repo clone, credentials, local worklog).
- Recovered by fresh public clone of
  `github.com/yohannes1belhu11-debug/pitchlog-tagging-app` at `995f37b`;
  all M3 claims re-verified on the clone.
- New finding: the repository is **publicly readable** (credential-less
  clone succeeded). Visibility decision + PAT rotation flagged to the owner.

## 2026-10-19 — Stage 5 M3 build (sequence exploration) — code complete

- Agent commits (each pushed through PUSH-GATE; agent-reported double battery
  run per push; the 2026-12-03 gate re-ran the battery independently):
  - `689948c` module + model suite (+317/−14 module, +252 tests; module
    1795 → 2084 lines)
  - `8fd931b` styles + UI suite (+194 pure append; +254 tests)
  - `995f37b` spec §10 completion record + §13.8 harmonization (+46/−4)
- RED-first: MA-M16 written red-first (141/151); MA-U18h red against the
  pre-B styles (107/108). Sensitivity demo: prefix matching breaks exactly
  the six derivation-exactness pins.
- New module anchor `8b9db182…f23063c` recorded in spec §10.
- Pending: analyst hands-on QA (expand/seek/path/badge/print on real
  sessions); print fidelity remains §12.8 manual territory.

## 2026-10-19 — Stage 5 M2 spec amendment V4.0 (`9525d63`)

- §16 laws (16.1–16.9), §15.8 path print rules, §12.11–12.13, MA-M16/MA-U18
  test plan + FIXTURE LAW; stale §14.8→§14.7 cross-reference corrected.
- Agent's M2 content review passed the gate with no discrepancies (8 hunks →
  directives A–H, one-to-one).

## 2026-10-19 (date reconstructed; precedes the M2 spec commit) — Stage 5 M1 tactical-sequences audit — accepted

- Ground truth (all OBSERVED-verified): sequences are analyst-tagged via
  `matchClock.activeSequenceId`; events are stamped with the sequence id at
  creation; `A.sequences` rows are pure aggregates with no event lists;
  per-sequence spatial works via the existing §14 filter; the active id
  survives save/load and is ignored by the engine.
- Scope ruling: Stage 5 is sequence **exploration** (expandable per-sequence
  detail) — NOT transition computation, AI, auto-derivation, or editing.

## 2026-10-15 — Stage 4C print-ready coach report — closed

- `532a27b` spec V3.0 → `d952566` build (print/PDF button, beforeprint/
  afterprint listeners, @media print laws, zero engine calls on the print
  path). Rejected during design: file bundle (would require protected files)
  and an HTML report (duplicate presentation layer).
- Owner QA passed.

## 2026-10-15 — Floating tactical board — closed

- `c563939` (header drag, free resize, position persistence) +
  `49c52f3` (full-window boundary fix, z-index 40 above panels/below modals,
  localStorage v:2 migration).
- Owner QA passed.

## 2026-10-08 — Stage 4B interactive filtering — closed

- `e8c1fe3` spec V2.0 → `9484d89` module → `bdc0219` wiring/styles/UI →
  `32530bd` totals. View-only filtering: metrics never recompute; honest
  banner; "Showing N of M"; X1 suppression made visible.
- Owner QA passed.

## 2026-10-08 — Workspace declutter (`f8c5d74`)

- Helper texts removed, Add New Tag moved to the top bar, dock half-frame
  height rule. The undo pill was confirmed functional by the owner and kept.

## 2026-10-07 — Stage 4A analysis dashboard — closed

- 10 cards, team/period tables, spatial heatmap, players, sequences. After
  recycle #6 wiped the first build entirely, it was recovered byte-exact from
  chat history using SHA-256 fingerprints; tests were rewritten as 108
  assertions; `f82c85e` recorded the final totals.
- The save-first policy (commit + push at every milestone, PUSH-GATE battery
  before every push) was adopted after that total loss.

## Earlier history (R1/R2 rounds, engine freeze, protected files)

- See the durable sources: spec completion records
  (`docs/match-analysis-dashboard-specification.md` §10) and the commit
  history. Engine `src/analytics.js` frozen (deterministic; `null ≠ 0`);
  `src/main.js`, `src/preload.js`, `src/roster.js` protected.

---

## 2026-12-17 — D2 integrated (PR #2); owner-QA chip-visibility finding fixed by the architect

- D2 (touchline end-point) merged: PR #2 squash `e565d88`; merged tree verified
  byte-identical to the reviewed branch tip `3132380` (builder stage 4 commits
  RED-first + architect stage 1 commit with the applied hooks, 2 measured §19
  deltas, WD7 refresh, spec V1.1 §15 rulings). CI green on every push.
- Owner QA (first touchline session) reported "no start and end point option".
  Root causes, in order of likelihood: stale local app copy (GitHub Pages is
  off — the app does not auto-update from the repo); the last-tagged event
  being a non-end-point tag (Goal — chips hidden by design); and one real
  defect: the patch nested the chips inside the located-subject branch, so
  pre-tap chips never showed on a fresh match (the dock shows them as soon as
  an end-capable event is last logged).
- Architect fix on main (this commit): `renderTouchlineAll` restructured to
  the dock law — click target resolved before the located-subject branch,
  readout text falls back to 'No location set', chips render whenever the
  target is end-capable (flag OR existing end). IP4's post-state pin
  strengthened to lock the structure (spec §15 ruling 5). Battery re-run
  before the gated push.

---

## 2026-12-17 — D2 re-QA: the missing chips were the instructions' order (plus a stale copy)

- Owner re-tested from a fresh ZIP via Electron (`npm start`) and still saw
  no Start/End option. Decode of the screenshots + a jsdom behavioral
  replica of their exact flow found: the merged code DOES render the chips
  pre-tap (after the ruling-5 fix), but the architect's own QA steps said
  "tap End point, then tap the pitch" — under the Stage 8 point law an
  end-first tap stores the end point but draws nothing until the start
  exists. The steps were corrected to start-first and the behavior is now
  pinned by a new behavioral suite (touchline-endlocation-qaflow-check.js,
  QF series — battery 43 → 44 suites).
- Also decoded: the Goal chip is always green (static styling, not state),
  the recent-events strip is newest-first, and a restored session ignores
  pitch taps until a new tag (session-scoped lastLoggedEventId) — all
  documented for the owner.
- GitHub Pages enablement was attempted via the API to kill the
  stale-copy class (ZIP downloads of a moving repo); the stored token
  lacks the Pages scope (403) — the owner enables it with one click
  (Settings → Pages → Deploy from a branch → main /root).

---

## 2026-12-17 — B1: the Pages deployment needed a browser-boot shim (the app was Electron-only)

- The owner enabled GitHub Pages; the live site serves main byte-identical,
  but a plain browser has no Electron preload — the boot crashed on the
  first `window.matchtag` call (reproduced live in a headless browser
  against the Pages origin). B1 delta: gated `src/browser-shim.js` + one
  script tag before renderer.js; in Electron it is a no-op, in a browser
  it stands in with real localStorage persistence (autosave, roster, tag
  library), real downloads for session save / CSV export, and no-ops for
  the video domain. New BB suite pins the surface and the zero-error boot
  (battery 45/45). Live re-verification of the owner's full QA flow on the
  Pages origin follows the push (Pages rebuild).
- Correction carried to the owner: the earlier copy-check command searched
  renderer.js for a marker string that only exists in test/docs files
  ("pre-tap chips") — the correct in-renderer marker is "ruling 5".


---

## 2026-12-17 — D3 (duel outcome metrics): builder + architect stages complete, awaiting owner merge

- The tagged Duel outcome data (schema v4 `outcome` field, detail panel) finally computes: `src/duel-metrics.js` (pure UMD, exact-string counting, exclusions with reasons, `successPct` null-denominator law) + season-player CSV **67 → 70** columns (`duels_won, duels_lost, duel_success_pct`) + player-season pooled aggregation (numerator/denominator pooled across matches first — never an average of per-match percentages).
- Builder RED-first evidence (`938ee33`), module green (`c658684`), architect hooks in one commit (`575df05`); battery 46/46 GREEN on the fully-hooked branch. The §19 trip set was found empirically (mock sweep), not predicted: player-season/telemetry suites did NOT trip; matchday MS-W1 and pass-endlocation CX11 did.
- PR open + merge = owner action (the stored PAT cannot create PRs: 403). After merge: tag duels and set Won/Lost in the event editor's OUTCOME section; the three columns appear in the next player×match CSV export.

- Integration (PR #3, squash `aa6d2c0`, owner-merged 2026-12-17): merged code files byte-identical to reviewed tip `575df05`; CI green ×2 on the merge push; live Pages app verified serving `duel-metrics.js` (MS-W1 chain position), the engine (`computeDuelMetrics`) and the 70-column CSV builder (`duel_success_pct`). Owner QA is the remaining gate. Tooling: owner-provided fine-grained PAT (Contents + PR write) installed in the origin remote only — future PRs can be opened by the architect end-to-end; merge authority stays with the owner.

- 2026-12-18 — Owner QA verdict on the D3 duel columns: "all good" (live Pages app). D3 CLOSED; the dispatched D-series (D1/D2/D3) is fully integrated. W2-f (renderer decomposition) unblocked; W2-a/b/c hold for the owner's product call. metric-specification NC-11 staleness remains flagged (owner's document).

- 2026-12-18 — W2-f increment 1 (renderer decomposition, quiet stage): analytics/spatial presentation builders → src/analytics-view.js (pure, state via parameters incl. the moved pitchMarkingsSvg); renderer 9052→8369; 33 suite-file §19 eval deltas (battery-driven, the pitch-markings delegate resolves at boot); MS-W1/RFU-2d order pins amended; new suite 124/124; battery 47/47 GREEN. PR #4 opened END-TO-END via the owner PAT (first pulls:write exercise) — owner merges. Remaining renderer mass queued for future increments.

- 2026-12-18 — W2-f increment 2 (renderer decomposition, quiet stage): tag/outcome domain core → src/tag-core.js (pure UMD; the R1 outcome vocabulary = the wave-2 anchor, tag model sanitizer with R2-E laws, clock shape, zone geometry, qualifiers parser); renderer 8369→8260; 12 same-name delegates; 29+3 suite-file §19 eval deltas; 3 source pins retargeted (r1 C-S1, TC-S7, W2F.1); MS-W1/RFU-2d amended; new suite 116/116; battery 48/48 GREEN. PR #5 opened end-to-end via the owner PAT — owner merges. Increment 1 (PR #4) INTEGRATED (a9dad36). W2-f remaining mass (recent-form/season builders) queued as a future increment; wave-2 features (W2-a/b/c) now build on a pinned domain core.

- 2026-12-18 — W2-f increment 2 INTEGRATED (PR #5 squash 7fc46e2, owner-merged): src/+tests/ byte-identical to tip 780e409; CI green ×2; live Pages verified on the /src/ path (tag-core.js deployed, renderer 14 window.TagCore refs, index loader present). Both decomposition increments on main; owner QA open. Live-URL note recorded: bare repo URL serves the GitHub 404 template (no root index.html) — canonical app URL is /pitchlog-tagging-app/src/.

- 2026-12-18 — W2-f CLOSED: architect QA PASS by owner delegation (owner skipped the manual round). Live headless-browser QA on the Pages app: boot clean, tag log, outcome chip, analytics duel rows (1/0/0, 100%), pitch zone mapping, qualifiers parse, event delete, tag delete confirm round-trip — 0 errors. Both decomposition increments closed (renderer 9052→8260; analytics-view.js + tag-core.js). Wave-2 (W2-a/b/c) unblocked pending the owner's product call.

- 2026-12-18 — W2-a architect stage complete (PR #6 open): schema v6 machinery — session ladder moved verbatim to src/session-schema.js (shim migrates+stamps: web gap closed), Chance gains Size:Big/Regular additively, big_chances across analytics/player-season/season-CSV. Battery 49/49 (new W2A suite, 48 checks); 17 suites tripped on discovery, ALL authorized pin amendments (v5→v6, 70→71 cols, chain, stamp), zero defects. W2-b/W2-c reduced to one-row taxonomy changes. Awaiting owner merge + QA.

- 2026-12-19 — W2-a CLOSED (PR #6 squash 2402830 merged by architect under delegation; byte-identical; live QA PASS: chips, analytics row, v6 stamping, exact v0→v6 ladder, recovery flow; zero errors). W2-c architect stage complete (PR #7 open): schema v7 — Goal gains Own goal:Yes via shared applyGroup (upgradeTagsV6 unamended behavior), countOwnGoals + analytics row + own_goals CSV (71→72), T3 unchanged. Battery 50/50; 14 mechanical pin amendments; zero defects. W2-b (Press Context) remains.

- 2026-12-20 — W2-c CLOSED (PR #7 squash aba2ac4 merged under delegation; byte-identical; live QA PASS: Own goal chip, analytics Goals 1/0 T3 + Own goals 1/0, exact idempotent v6→v7 ladder, autosave stamped v7, zero errors). W2-b architect stage complete (PR #8 open): schema v8 — Press gains Context:Set press/Counter-press/Rest-defence via shared applyGroup (upgradeTagsV6/V7 unamended behavior), countCounterPresses + analytics row + counter_presses CSV (72→73), NC-9 ratio deferred. Battery 51/51; TS-S3/T1e flat-law amendments carry Press beside Chance. Wave-2 fully dispatched (W2-b merge + QA remain).

- 2026-12-20 — W2-b CLOSED (PR #8 squash 31b8c0f merged under delegation; byte-identical; live QA PASS: Press Context chips ×3, Counter-press counted in analytics beside Presses, keyboard-9 instant log preserved, exact idempotent v7→v8 ladder, autosave stamped 8, zero errors). **Wave-2 fully closed** (W2-f, W2-a, W2-c, W2-b). Schema ladder at v8 (three additive taxonomy steps, one shared applyGroup); season export 73 columns. Remaining: W2-d/W2-e product decisions, W2-g owner-machine — nothing architect-side.

- 2026-12-20 — W2-d CLOSED (PR #9 squash 19ce721 merged under delegation; byte-identical; live QA PASS: zero-error boot, live 74-col export header ending minutes). Discovery: the PSD had already shipped the tiered minutes/per-90 model — the register row and NC-13 'not computable' rulings were stale; increment = export (CSV minutes, 74th col) + dated reconciliation notes, no duplicate engine, no schema bump. Record correction: W2-d/W2-e are NC-13 minutes and NC-15 numerical advantage (not 'video clips'/'opponent scouting' — clips shipped in R2-B). Battery 52/52.

- 2026-12-20 — W2-e CLOSED (PR #10 squash 8910b05 merged under delegation; byte-identical; live QA PASS: engine probe matches hand oracle exactly on the live module, both view rows render, zero-window null discipline verified). NC-15 advantage engine shipped (Red-card stream → timeline; envelope + two Level-2 rows; dated NC-15 note). Battery 53/53. Register fully dispatched: all architect-side rows CLOSED (W2-f, W2-a, W2-c, W2-b, W2-d, W2-e); W2-g (Windows installer) remains owner-machine.

- 2026-12-20 — W2-g IN PROGRESS: CI artifact path (release-win.yml on windows-latest builds the installer the owner would have built; artifact MatchTag-windows-installer). The workflow FILE cannot be committed by the architect PAT (no Workflows permission — push + Contents API both refuse) — delivered ready-to-paste (download/release-win.yml); the owner adds it via web UI or a workflow-scoped token. Probe caught + fixed the electron range defect (pinned 31.7.7); config validated through packing locally; battery 53/53. Owner steps: docs/W2-G-INSTALL-CHECKLIST.md; row closes on owner confirmation.

- 2026-12-20 — W2-g continued: workflow-file push retried (PAT still lacks the Workflows permission — same scope refusal); local NSIS installer attempted via user-space wine (Kron4ek 11.23): wow64 build cannot load 32-bit PEs, multilib build dies on the sandbox seccomp filter — wine route closed. Interim: portable zip of the packed app (MatchTag-0.2.0-win-portable.zip, 111 MB, app code identical to main, asar verified) delivered for the owner's app-surface smoke test; the NSIS installer + install smoke test still go through CI once release-win.yml lands (owner web-UI add — no token needed).

- 2026-12-20 — Release bookkeeping (post-wave-2): CHANGELOG gained the [0.3.0] section (qualifier era: v5→v6→v7→v8 big chances / own goals / press context; duel outcome split; minutes engine; renderer decomposition; web migration-gap fix; battery 42→53) — the changelog charter ('one section per stage, at integration') had fallen behind wave-2 integrations. package.json 0.2.0 → 0.3.0 (no suite pins on the version string — verified); README known-limits heading bumped to match. Register W2-g row now records the owner's portable-build app-surface QA PASS ('YES ALL WORK', 2026-12-20, 5-point checklist) — row stays formally open for the NSIS install test. Owner-QA'd portable build carried 0.2.0 metadata (version field lagged code); 0.3.0 marks the next build.

- 2026-12-20 — **P1 polish round (owner product call: "Polish/UX round").** Discovery pass with agent-browser on the live Pages build: boot clean (0 console / 0 page errors), Match analysis dashboard visual pass clean (score/cards/chronological list correct from scripted tags), keyboard tagging (1/2/3/4) + Undo enable all correct. REAL defect found: **break-clock** — Start at HT ran the clock with the label frozen at "Half-time" (startMatchClock had no period guard; the render rule disabled Start for FT only). Fix: Start disabled + handler-level no-op at HT/ET_HT/FT (dedicated Next Half buttons remain the only break exit; resume-after-pause and every legal transition still work — pinned in the new 46-check `tests/polish-clock-guard-tests.js`, black-box via the real DOM in jsdom). F5 backlog fixed in the same touch (index.html print-pathway comment now names exportMatchAnalysisPdf). F1 backlog closed as NOT REPRODUCIBLE post-decomposition (all 8 section titles render with filter + data; 9 sections inspected live). Battery 54/54 GREEN (290s, zero pin amendments); PR #14; merged + live-verified.

- 2026-12-20 — **P2 polish round (owner: "ALL 4" + sunlight theme + ETHIO ELECTRIC rename + EESC logo).** Assets from the attached logo (Pillow: header logo 88px, packaged icon.png 256, build/icon.png 512, build/icon.ico 16-256; white-rounded-tile icon variant for dark taskbars). Theme: :root 9-var palette → sunlight white/red (default), original values preserved as :root[data-theme="dark"] opt-in; pre-paint head script + persisted toggle in the top bar; 4 hardcoded dark surfaces → rgba overlays; semantic colors untouched (incl. the pinned #f39c12). Rename: title/header/dialogs/productName/shortcutName → ETHIO ELECTRIC (npm name + appId stay matchtag/com.eesc.matchtag); BrowserWindow backgroundColor → #ffffff; both windows' runtime icon → packaged src/assets/icon.png (build/ is not packaged — the old build/icon.ico reference silently pointed at a non-shipped file). Empty state: dashboard banner when header.totalEvents===0; season view already had one. Click feedback: handleTagPress(tag, sourceBtn) + flashTagFeedback (red ring pulse, .tag-flash) — button clicks pass the button; keyboard/touchline fall back to findTagButtonByLabel. Zip: electron-builder --dir with win.icon stripped for the Linux pack (rcedit→wine blocked; CI stamps the exe icon), README.txt at zip root, asar verified. Battery 54/54, zero pin amendments; PR #15; merged + live-verified.

- 2026-12-25 — **P2-a owner-support (SAC).** Owner's PC: "Smart App Control blocked it" on the 0.3.0 portable. SAC (Win11) has no Run-anyway — README rebuilt: SmartScreen path (More info → Run anyway) vs SAC path (Settings → Smart App Control settings → Off, permanent-until-reset caveat, code-signing as the long-term fix). Zip regenerated in place from the existing archive (no repack; 76 files before/after; `unzip -t` clean); standalone copy at download/ETHIO-ELECTRIC-README.txt. Checklist + register updated; template now lives at resources/portable-README.txt for future builds.

- 2026-12-25 — **P2 round OWNER-VERIFIED CLOSED.** Owner re-tested the ethio-electric-0.3.0 portable on their own PC after turning Smart App Control off per the P2-a README: "ok everything is fine" — sunlight white/red theme, ETHIO ELECTRIC rename, EESC logo, tag click feedback, empty states and the app running under SAC-off all confirmed by the owner. The 7-item round (4 polish items + theme + rename + logo) is now architect-implemented (PR #15), visual-regression-fixed (PR #16), SAC-docs-hardened (PR #17) and owner-verified. Open decision parked with the owner: CI code-signing (needs a purchased certificate) would satisfy Smart App Control without turning it off.

- 2026-12-25 — **Roadmap check + W2-g retest.** All register rows CLOSED except W2-g (owner-side). Retested whether the architect PAT can land .github/workflows/release-win.yml directly: push still rejected (GitHub requires the `workflow` scope for workflow files; normal pushes unaffected). download/release-win.yml refreshed with the brand-consistent artifact name (ethio-electric-windows-installer; the NSIS exe inside is already ETHIO ELECTRIC Setup 0.3.0.exe via productName). Owner path: web-UI add the file, then Actions → release-win → Run workflow; the push/PR path triggers also build the installer on future src/package changes automatically. Forward-options recorded as register row P3 (owner picks the next stage).

- 2026-12-25 — **K1 hotkey tagging implemented (owner GO + season-linkage requirement).** Sequence grammar [digits → action → attributes → commit] in a new pure module `src/hotkey-engine.js` (UMD, window.Hotkeys): digit cap 3, single-select attribute fill with last-press-wins, auto-commit when all mapped groups are filled, Enter early-commit, Backspace ladder, Esc/3s-idle cancel; player errors (not-found/ambiguous) kill the sequence with plain-language messages. Roster linkage: `findOurPlayerByNumber` scans matchRoster.our first (skipping match_opp_* ids defensively), global-squad fallback, ambiguity reported; `normalizeShirtNumber` exported from roster.js as the shared authority. Renderer: F9/⌨-modal mode toggle (OFF default, persisted), dispatcher gate (K1 owns bare digits/letters when ON; classic restored when OFF), commit bridge via handleTagPress + the detail-panel's exact field writes (R1 outcome canonical via reverse OUTCOME_DISPLAY; Pass Outcome stays a qualifier; Subtype writes ev.subtype), selectedPlayerId saved/restored around the commit. Suites: 63 grammar oracles + 17 linkage oracles + 33 functional jsdom checks. Bugs caught by the suites before any push: normalizeMap counted keyless tags as drops; the group iteration validated keys against the option-word list; F9 lived inside the mode gate (could never turn the mode ON). Pin amendments (all NAMED, this round): tag-core-tests.js W2F2.25 + big-chance-qualifiers-tests.js W2A-S4.5 (renderer window.TagCore references 14 → 17: the three K1 delegates) and matchday-squad-ui-check.js MS-W1 (script chain gains hotkey-engine.js in the standard slot: after match-analysis.js, before browser-shim.js). Battery path: first run 22/57 (K1 block crashed 35 suites that eval renderer without hotkey-engine.js — fixed by SELF-DISABLING init: the block wires nothing when window.Hotkeys is absent, real app always loads it via index.html); second run 54/57 (the three pins); third run pending 57/57.
- 2026-12-25 — **W2-g follow-up + K1 zip-build notes.** (1) K1's portable zip was rebuilt with a NEW local capability: electron-builder's rcedit-ia32 cannot start under the wow64 wine (no i386-on-x86_64-unix layer — matches the 2026-12-20 register finding), but winCodeSign's rcedit-x64 runs fine, so the 0.4.0 build uses signAndEditExecutable:false plus a manual rcedit-x64 stamp (EESC icon + 0.4.0.0 strings, verified in the binary); wine-11.23 was re-extracted from scripts/wine-dl (the recycled tree had lost lib/wine/x86_64-unix) with a fresh wineprefix2. (2) W2-g: the owner's root release-win.yml verified byte-identical to the refreshed version; workflow-path push retested (403 reconfirmed); register row updated with the one-step web-UI rename instruction. Battery untouched (docs-only commit).- 2026-12-26 — **W2-g: workflow live, real installer delivered.** Owner renamed release-win.yml into .github/workflows/ (95f2871); run #1 failed on the CI publish-default (GH_TOKEN demanded with no publish config); PR #22 set dist to `electron-builder --publish never` — the workflow's PR path-trigger smoke-tested the real windows build before merge (run #2 green), run #3 on main green; artifact delivered as download/ETHIO-ELECTRIC-Setup-0.4.0.exe. Row open for the owner's INSTALL smoke test.- 2026-12-26 — **W2-g CLOSED — owner install smoke test PASS.** The owner ran the CI-built download/ETHIO-ELECTRIC-Setup-0.4.0.exe through docs/W2-G-INSTALL-CHECKLIST.md and confirmed: "everything works well". Recorded verbatim in the register as the close evidence. The designed scope (Waves 0-2 + D1/D2 + P1/P2 polish + K1 hotkey tagging + W2-g installer) is now fully closed; what remains on the board is the P3 owner-product-call menu (code-signing certificate, deferred-metrics era, new analyst features). Docs-only commit; battery untouched.- 2026-12-26 — **P3 item 4d: season coach report DELIVERED (owner "continue" delegation).** With the register fully closed, the owner answered the P3 menu with "continue"; per the recorded delegation precedent the architect picked the one candidate deliverable end-to-end without owner-only inputs (the season PDF report for coaches) and recorded the call. scripts/season-report.js (zero-dep Node) turns the 74-column season CSV export into a self-contained print-ready HTML coach report — sums-only aggregation, percentages never averaged, '—' for unavailable values, deterministic output, header validated against the exporter's own COLUMNS contract. Battery 57 → 58 suites (tests/season-report-check.js, 45 checks over the real computeSeason → buildSeasonPlayerCsv → report pipeline; fixture includes a comma-opponent quoting round-trip, a red card, a chain-scored match, a never-played squad player, and the measured-0 vs null distinction). Sample report/HTML/CSV delivered in download/ via a synthetic 6-match season built through the real engines (fixture lesson recorded: Duel events carry the R1 outcome field 'SUCCESS'/'FAILURE', not an Outcome qualifier).- 2026-12-27 — **Owner real-use verdict on K1 hotkey tagging (verbatim: "it feels good").** The owner answered the standing real-match ask after the full delivery hand-off; the register's K1 row records the feedback as a dated post-close note (row stays CLOSED — the closing law was already satisfied by the GO + PR #20; this is confirmation in use, not new scope). No defects or follow-ups reported. Remaining open items are unchanged and owner-product-call only: code-signing certificate, deferred-metrics data capture, and the remaining P3 feature ideas.- 2026-12-27 — **P3 item 4d phase 2: in-app coach report DELIVERED (same "continue" delegation).** The season report stopped needing a terminal: Season view → "Coach report" button (+ optional team-name input, remembered) renders the same engine pipeline's output to a self-contained HTML file, saves it, and opens it in the default browser — Ctrl+P there is the PDF step (A4 print CSS baked in). Single-implementation law enforced by moving the engine to src/season-report.js as a UMD module with the CLI demoted to a thin shim (SRC-6 checks pin that the shim carries no report logic). The two season exports now share one pipeline helper; battery grew to 59 suites (50-check engine suite + new 22-check jsdom UI suite over the real index.html + renderer, including the load-order pin update and the CSV-export-still-works regression). Lesson recorded: jsdom gives opaque origins no localStorage — boot UI checks that touch persistence with an https origin; and jsdom suites must exit explicitly (renderer timers keep node alive).- 2026-12-27 — **P3 item "shot map on the board" DELIVERED (same "continue" delegation).** The Season view now plots every tagged shot and goal from the loaded sessions on two mini-pitches — ours and theirs, both attack → right under the T2 convention (our dots raw as tagged, the opponent pitch x-mirrored by the same law). It is a PLOT, not a statistic: no new metrics, tallies only; unlocated shots are counted and reported instead of dropped; identity stays raw per session. New pure UMD engine src/shot-map.js in the standard slot; battery grew to 61 suites (37 engine checks + 18 jsdom UI checks). Lesson recorded: when an analyst tags two sessions with identical event ids, the map correctly duplicates dots per session — test expectations must count SESSIONS × events, not just events; and legend circles must be excluded from pitch-dot selectors (scoped the selector to .sm-pitch).- 2026-12-28 — **P3 item "corner/set-piece tagging" DELIVERED (same "continue" delegation).** Recon found the capture was half-built already (Shot carried a Situation qualifier; Corner was a default tag) — the real gaps: GOALS could never carry a situation, and NO read-side view ever surfaced the qualifier. Delivered both halves: Goal gains the Situation group (metadata-only, W2-c own-goal law, schema stays v8, QUICK_TAGS unchanged) and the season shot map renders the tagged situation (yellow ring = set piece, P badge = penalty, honest 'without situation tagged' + corner tallies — tallies only, never rates). Lesson recorded: a law-comment sentence that spans // line breaks cannot be pinned by a contiguous regex — pin a single-line fragment; and `tail -4` on a failing suite HIDES earlier failure lines (SP-1b looked like a fresh regression when it had been failing all along) — read the full failure list before theorizing. Also: local sandbox recycled to a STALE snapshot mid-delegation — every PR on the remote survived, one `git fetch + reset --hard origin/main` restored full state; the remote-is-the-record discipline paid for itself. Housekeeping: orphaned remote branch docs/p2-owner-verified deleted (its content was already on main). Battery 62/62; PR #32.- 2026-12-28 — **P4 item "substitution tracking" closed on its last surface + an MP defect fixed (same "continue" delegation).** Recon: participation was captured, computed, exported and rendered everywhere except the coach report. The St/On/Off columns are tallied from the export's per-match participation rows (summary rows deliberately leave them empty by contract — aggregate where the data lives). The bigger find: MP counted every match row including UNUSED_SUB rows — a never-played squad player showed matches-played equal to matches-listed. MP = appearances only now, law in a footnote, measured zeros stay zeros. Lessons: (1) the visual/pipeline check caught what unit checks missed — the 15-column table clipped its last header in the A4 PDF ('BI'); the tbl-compact print-fit profile fixed it and SRC-4o pins it; (2) regenerate the SAMPLE artifacts after every report-engine change — they are deliverables that can silently rot. Battery 62/62; PR #34 + PR #35 (print-fit).- 2026-12-28 — **Wave 3 opened with two parallel lanes (owner: "continue but give the builder a task so both work simultaneously").** Builder lane: W3-a staged in the register (analyst help-reference pure UMD module + RED-first suite + spec doc; catalog derived from the live TagCore with a mandatory drift check; renderer hooks deliberately kept as a separate architect stage so the builder cannot trip script-chain pins) — PR #37, READY FOR ASSIGNMENT. Architect lane: the written handbook — docs/ANALYST-GUIDE.md (workflow-first, honest-data legend front and center), README head refreshed from the stale v1-skeleton list to the real 0.4.0 feature set, and download/ETHIO-ELECTRIC-Analyst-Guide.pdf + HTML source via the creative-flow pdf pipeline (pdf_qa PASS after two content fixes the QA caught: bare '—' table cells → 'none' — clearer anyway, an em-dash that wrapped to a line start — and a 22%→7% last-page tail fixed by tightening the leading until the content ended on the previous page). Lesson: a repo working tree shared with a background PR pipeline needs a /tmp/hold rescue before the pipeline's reset --hard — untracked files survive resets but tracked-file edits do not; rescue, clean the tree, restore after. Battery untouched (docs-only PRs); PR #37 + #38.- 2026-12-28 — **P3 "situation surfaces": the set-piece story reaches the CSV and the coach report.** The shot map was situation-aware since the set-piece era, but the export and the printed report were not — the coach could see set-piece shots in the app and then not in the printed sheet. Delivered: (1) src/shot-map.js exports computeSituationCounts — ONE implementation (the map’s isShotEvent + situationOf), consumed by the CSV tail and the report section; (2) the season CSV 74 → 79 columns (spec §8.2 amended: shots_set_piece, goals_set_piece, shots_penalty, goals_penalty, situation_untagged — season-pooled cells on every row, the Stage 8 precedent; untagged never folded into open play); (3) the coach report’s Set-piece & penalty output section + PREFIX-TOLERANT header validation (older shorter exports parse, missing tails read —, wrong/longer files still rejected, the masthead reports the file’s own column count). RED-first across three suites (SMT-13, SC-T15, SRC-7/8); named pin amendments SC-T2.2/2.3/2.6/4.2 (74 → 79) plus seven era pins (duel-metrics CS1 legal-states + the 79-column state; own-goal/press-context/minutes era-proof carries-regexes; r2a F9b/F9c and r2b F14 counts 74 → 79; pass-endlocation-ui CX11 dictionary ending). Two test-side lessons caught by the runs themselves: build a legacy-CSV fixture through the real parser + escaper (a naive split on commas corrupts quoted cells), and pin the EXACT not-in-export phrase (the first wording missed the pinned lowercase phrase and the battery caught it). Docs carried along: dictionary entries + widths, README + ANALYST-GUIDE 74 → 79, guide PDF regenerated (pdf_qa PASS, 9 pages), sample CSV + report sample regenerated through the real engines. Battery green before merge; PR #39.- 2026-12-28 — **W3-a builder stage: the analyst help-reference pure module DELIVERED (same "continue" delegation; the staged builder lane sat unclaimed — no remote branch — so the architect executed the staged scope end-to-end).** Delivered the staged trio: src/help-reference.js (UMD window.HelpRef — window in the renderer, module.exports in Node, the src/shot-map.js pattern; NO DOM, no metrics, no capture changes, deterministic), tests/help-reference-check.js (RED-first: it failed on the missing module, then green — 65 checks over UMD/no-DOM guards incl. a jsdom attach + window-vs-require byte-equality, catalog-derivation oracles over every shape variant in catalog order, TagCore-consumption oracles, drift oracles incl. deliberately drifted fixtures, content pins for grammar/legend/quick-answers, determinism) and docs/help-reference-specification.md. **One recorded correction to the staged spec:** the register said the catalog derives from window.TagCore — recon found TagCore owns the R1 outcome vocabulary (OUTCOME_APPLICABLE/OUTCOME_DISPLAY) + TAG_SIZES + the tag model but NOT the default catalog; the catalog's single source of truth is the renderer working array. The binding contract: the catalog section is derived at runtime from the PASSED live catalog (never hand-copied; empty in → honest empty), TagCore facts from the PASSED TagCore, custom marking from the CALLER's default-label baseline (opts.defaultLabels — DEFAULT_TAG_LABELS at hook time). checkDrift re-validates built sections against the live inputs: catalog-added/removed/changed/order + r1-law (an outcome-applicable label carrying an Outcome qualifier group) + outcome-vocabulary (an Outcome group without the canonical Successful/Unsuccessful pair) + outcome-note (stale vocabulary). Battery grew by EXACTLY one suite 62 → 63 GREEN; zero other suites amended; index.html untouched (no script-chain pin can trip by design — the staged acceptance held). Lessons: (1) jsdom 30 runs window.eval ONLY with runScripts:'dangerously' — without it eval silently escapes to Node's realm and the window attach oracle fails; (2) JSON-equality oracles are field-order sensitive — want fixtures normalized to the module's canonical field order. PR #40; both CI workflows green. NEXT: the architect hooks stage (renderer/index.html/README rendering window.HelpRef) remains deliberately separate.
- 2026-12-28 — **W3-a architect hooks stage: the Help reference goes live in the app (the register's NEXT note, same "continue" delegation).** The builder stage landed the pure module; this stage wires it into the surface the analyst actually sees: a topbar **Help** button + helpModal whose body renders window.HelpRef over the LIVE working tag array (buildHelpSections(tags, window.TagCore, {defaultLabels: DEFAULT_TAG_LABELS}) — the tagger's own array, custom tags included; a tag added through the real add-tag flow shows up in the table on the next open). checkDrift re-validates at render time, console.warn only, never blocks. Every interpolated value goes through escapeHtml — pinned at source level AND live (a custom label carrying quote/ampersand characters). The rendered body is reference-only: zero interactive elements. Close paths: Close button, overlay click, Escape in BOTH global cascade branches. index.html loads help-reference.js in the standard slot (after hotkey-engine.js, before browser-shim.js). The battery caught THREE more pins the wiring legitimately trips — all amended with dated delta notes, the NAMED record for the PR body: MS-W4 (both Escape cascades now carry closeHelpModal()), W2F2.25 + W2A-S4.5 mirror (window.TagCore references 17 → 20 — the Help block's two live TagCore inputs plus its comment). The Help block self-disables when window.HelpRef is absent (the K1 law). RED-first: tests/help-ui-check.js on unhooked main failed 12/28 (exit 1 — the 16 failures are exactly the hooks surface), green 28/28 after the wiring; battery 63 → 64 suites. Two suite-side lessons caught by the run itself: (1) the data-legend section also renders a `help-table`, so catalog assertions must scope to `help-table-catalog` — the first selector contaminated counts with legend rows (19 catalog + 6 legend read as 25); (2) tag buttons created through the add-tag flow render with LEADING whitespace in textContent — the label matcher must trim before the prefix test (the tag-library suite's matcher always did). Docs: README + ANALYST-GUIDE gained the in-app Help pointer. Branch feature/W3-a-help-hooks (RED suite → implementation → docs+register); architect-sandbox credentials were lost to a sandbox recycle (the D1-era PAT never persisted to disk by hygiene), so the round ships as a patch bundle + PR body in download/ — the D1 fallback precedent. W3-a is now closed end-to-end: pure module AND in-app surface.
- 2026-12-28 — **P3 item "opponent scout / return-fixture view" DELIVERED (same "continue" delegation — owner: "ok do the next step").** The Season view's shot map gains an opponent filter: the section-header select groups the loaded sessions by their recorded opponent name (trimmed matchInfo.opponent; unnamed sessions group honestly under "(no opponent)", never hidden); picking a club re-renders the two pitches from ONLY that opponent's matches and shows a results strip — match sessions, W/D/L, goals for/against. NEW pure UMD engine src/opponent-scout.js in the standard slot (after shot-map.js — its dependency — before match-analysis.js; MS-W1 chain pin amended, NAMED). One-implementation laws held: the map is ShotMapEngine.computeShotMap fed the FILTERED session list; the tallies are ShotMapEngine.computeSituationCounts over the filtered events; results and scores come from PS.matches[].result (MANUAL or CHAIN — the season engine's authority), never re-derived from raw events. Duplicate session loads plot their dots (per-session map law) but are never counted twice in results (PS matches are unique-match records); the strip states both counts when they differ — a defensive law only, since the renderer already refuses same-sourceFile loads. Honest degradation: PS absent → "no result data" (the map still renders); goals without a scored record → "Goals —". The renderer wiring self-disables when the engine is absent (the K1 law — select hidden, All-opponents map). The strip escapes every interpolated value (opponent names are user data); select options are built through the DOM API (safe by construction). RED-first: tests/opponent-scout-check.js failed 0/12 on the missing module (exit 1), green 45/45 after the engine — oracles over grouping/order/no-opponent naming, result + goal sums through the REAL computeSeason (manual + chain sources + the duplicate-exclusion case), one-implementation proofs (block map ≡ computeShotMap(filtered), JSON-deep-equal), determinism, no-mutation, PS-null degradation, strip escaping + content pins, UMD guards. tests/shot-map-ui-check.js extended 24 → 55 checks (filter wiring over the real index.html + renderer: options in first-appearance order, default All, filtered dots + strip content, vanished-selection reset on match removal, hostile-name escaping, engine-absent self-disabling boot). Battery 64 → 65 suites. Docs: README (feature bullet + battery count), ANALYST-GUIDE season-view section (+ PDF regenerated), docs/opponent-scout-specification.md (PitchLog-OPPONENT-SCOUT-v1.0), register P3 row.
- 2026-12-28 — **W3-a builder verification PASS recorded (owner relayed the builder's report).** The builder executed the dispatched verification pass on the persistent clone at `1269830` (the hooks landing commit): fresh jsdom scratch, battery 64/64 GREEN (303s) with both W3-a suites green (help-reference-check 65/65, help-ui-check 28/28), zero red, zero defects. Beyond the battery, the builder ran a REAL-ELECTRON probe (real Electron under Xvfb + CDP playwright, isolated XDG, harness kept outside the repo — the repo tree byte-untouched): 18/18 PASS — four Help sections in fixed order, 19 default catalog rows, live custom derivation through the real Add New Tag flow (row 20 flagged custom on reopen), all three close paths, the MS-W4 Escape cascade verified on the REAL reachable path, reference-only body (0 interactive elements), console fully clean (0 page errors, 0 [HelpRef] drift warnings). The builder's process finding is recorded as correct behavior, not a defect: while a tag-confirm is pending, its overlay covers the topbar — the Help button is unreachable by design; the cascade was verified via Escape instead. Architect baseline note: main has since moved to `eaaa5d1` (P3 opponent scout, PR #42) — that commit does not touch the Help surface or the Escape cascades, so the verification stands; the battery is now 65 suites. W3-a now has every close bar except the owner's 2-minute live QA (shortlist in the register row). Docs-only commit; battery untouched.

- 2026-12-29 — **Owner live QA PASS recorded for BOTH open shortlists (verbatim: "all good") — W3-a and the P3 opponent-scout surface both close.** Tested on the fresh build: the QA instructions were preceded by a verified-current check (Windows installer artifact from Actions run #21 @ eaaa5d1 — the opponent-scout commit — and the live Pages deployment @ 89e3e67; the locally delivered Setup-0.4.0.exe from Dec 26 predates both features and was explicitly excluded). W3-a (analyst Help reference) is now FULLY CLOSED end-to-end: pure module (89eafa2) + architect hooks (1269830) + builder verification PASS (battery 64/64 at 1269830 + real-Electron probe 18/18, recorded 89e3e67) + owner live QA. The P3 opponent-scout / return-fixture surface closes on the owner verdict; its automated evidence stands at battery 65/65 GREEN and CI green on main (battery run #111 @ 89e3e67; installer run #21 @ eaaa5d1); the dispatched builder verification pass stays optional and will be recorded if its report arrives. The board is now fully closed through W3-a + the opponent-scout item — every remaining register candidate is owner-product-call only: code-signing (certificate purchase), the deferred-metrics era (owner data-capture decisions), and the 4a/4b/4c feature ideas. Docs-only; no code or test changes.
- 2026-12-29 — **P3 builder verification report arrived and recorded + DEFERRED-METRICS ERA OPENED (owner pick, verbatim: "lets go with Deferred-metrics era").** The builder's opponent-scout verification pass — the one the register held as optional — landed: battery 65/65 GREEN (306s, fresh scratch, clean tree @ 89e3e67) + real-app probe 31/31 PASS (real Electron @ Xvfb, CDP playwright, 4 real v3 session files on disk; harness seam disclosed: a boot wrapper outside the repo stubs ONLY dialog.showOpenDialog then loads the app's real src/main.js — the real IPC, fs, migrateSessionData, renderer, PS core and both engines ran; 0 errors, 0 warnings; the blank-opponent no-result case matches a Node oracle over computeSeason). One pre-existing observation filed as the new polish row P5: the season modal's white background makes the shot-map pitch markings and sm-unknown dots white-on-white (styles.css 1159-1171) — present in the DOM, invisible to the eye. P3's evidence chain is now complete on every axis (RED-first build + CI green + battery 65/65 + builder real-app verification 31/31 + owner live QA). THE ERA: the owner picked the deferred-metrics era from the P3 menu; under the standing "choose yourself" delegation the architect pinned the data-capture decisions in docs/deferred-metrics-specification.md (PitchLog-DEFERRED-METRICS-v1.0) and opened rows DM-1/DM-2: (1) DM-1 — schema v9 optional event field relatedEventId with auto-fill-on-tag linking Press / Press Win / Recovery / Interception to the most recent own-team Turnover in the same period within the session link window (default 10s, 0 = off; unlink-only, never manually typed; the reader never re-derives links — the stored link is the truth, which is what separates this from the rejected read-side heuristic) — press-success ratio, counter-press engagement and regain-after-loss over the LINKED universe, tagged losses as the honest press-opportunity denominator (new protocol T8 exhaustive-loss-tagging, envelope-stated), NC-12's opponent-receipt denominator RE-AFFIRMED rejected, M-L2-C2 + the Context judgment count unchanged beside the new metrics; (2) DM-2 — the recorded opponent line (session object opponentLines, one lineX per period in the T2 point space, no second spatial methodology) making line-breaking passes MEASURED through the ONE pass classifier from pass-endlocation (location.x <= lineX < endLocation.x), counts only, envelope-stated coverage, ours-only v1, no squad-table column (print-fit ceiling). Staging: DM-1a pure model (builder) -> DM-1b hooks + surfaces (architect) -> DM-2a pure model (builder) -> DM-2b hooks + surfaces (architect). New spec doc is docs-only; no code or test changes yet.
- 2026-12-29 — **DM-1a BUILDER STAGE LANDED + INTEGRATED (battery 66/66 GREEN on main @ a583b03).** The builder delivered the event-linkage pure module exactly to the dispatch: RED-first 0/71 evidence, module, schema v9, chain slot, pin amendments. Its push failed on sandbox credentials (the standing W3-a fallback — bundle + PR body); the architect applied the three phase commits on a3e3e4c (git am re-stamps to 5a7c98f/45ccd21/a583b03, content byte-identical to the reviewed tip 99deff3) and re-verified everything independently: event-link-check 71/71 standalone, full battery 66/66 GREEN (306s) through the pre-push gate. Landed surface: src/event-link.js (pure UMD, no src dependencies — resolveAutoLink the ONLY capture-side offer for the four press-side labels, computePressLinks the ONLY read-side counter with exactly five sums and no ratios inside, dangling ids unlinked-never-crash), schema v9 (the event-linkage step: identity on tags + relatedEventId pass-through, never defaulted/validated/dropped, > 9 throws), and the ladder-version pin family across 12 suites moved to ride-the-constant style with the exact-value pin centralized in ELM-3.1 — the amendment class the dispatch authorized and the right one going into an era that will not bump again soon but might (v10 would have re-broken twelve literal-8 suites). All seven flagged interpretations RATIFIED, recorded in spec §7 with the two follow-through notes: the counter reads stored links team-agnostic, so the §2.2 writer law ("never fires for the opponent") is enforced at the DM-1b renderer call site (auto-fill offered only on our-team events); and linkWindowSec plumbing is DM-1b (a top-level option already survives the ladder via unknown-field preservation — no schema change). Process note: the snapshot-flip guard fired during landing — the working tree was found at a stale Dec-19 commit 45 behind origin (pre-DM-1a state, event-link.js correctly absent); restored to origin/main before the patch applied, no damage, the flip is now an expected hazard of this environment and every landing script keeps the guard. NEXT: DM-1b — the architect hooks stage.
- 2026-12-30 — **DM-1b, the deferred-metrics architect hooks stage: the press-link story is live end-to-end.** The capture path writes the only links (auto-fill on our Press/Press Win/Recovery/Interception within the session window — Match setup → Tagging options, default 10s, 0 off); the detail panel displays them and offers exactly one edit, Unlink; the analytics panel carries the three linked ratios with their universes and the judgment count beside; the season CSV grows 79 → 81 (presses_linked, press_wins_linked — season-pooled, computed per session through computePressLinksByPlayer, the new by-player projection of the one counter); the coach report gains the Press & counter-press — linked section and DELIBERATELY omits the tagged-loss-denominated ratios (unexported denominator — the report’s own law). RED-first 17/79 → 79/79; battery 66 → 67 GREEN; thirteen NAMED+dated pin amendments; docs: metric-spec T8 + M-L2-C3/C4/C5 + NC-9 amendment + NC-12 re-affirmation, dictionary 81, README, ANALYST-GUIDE, spec §8 rulings. Samples regenerated through the real engines. Lessons: (1) the by-player linked cells CANNOT come from the season-wide per-player slice — liveness resolves within one session because event ids restart per session (the cross-session id-collision oracle pins it; the export gained eventsBySession); (2) "losses with no press linked" is not derivable from the counter’s five pinned sums — honest omission beats a fabricated envelope figure; (3) the measured-zero law is per-tail: the situation cells read eventsByPlayer, the linked cells read eventsBySession — a suite pin that assumed one law for both tails was wrong and the run said so.

- 2026-12-30 — **DM-2a, the line-break pure module: BUILDER STAGE LANDED + INTEGRATED (battery 68/68 GREEN on main @ ff56b48, 311s).** The builder delivered exactly to the dispatch: RED-first 0/89 (exit 1) with the module absent, then 89/89 on the module — and the architect re-verified the RED state independently in a detached worktree at the RED commit (71a5a00): 0/89 exit 1 reproduced on this machine. Delivery route: the standing credential fallback (patch bundle + PR body via the owner relay), applied cleanly on 8c36871 as three phase commits (git am re-stamps 71a5a00 / fa7690d / ff56b48, byte-identical to the reviewed tip b829948); full battery through the push gate. Landed surface: src/line-break.js (pure UMD window.LineBreakEngine — computeLineBreaks the ONLY read-side counter, six fields: five disjoint count sums + the live-lines copy; counts only; start INCLUSIVE / end STRICT; raw x never clamped; K1 null only on the absent engine; lineBreaksByPlayer the by-player projection — bare int per player, rows for attributed measured passes only), the pointState export on src/pass-endlocation.js (the ONE classifier = the both-points measured universe, exactly the CSV passes_with_end_location universe; the one authorized touch; 62/62 unamended), the chain slot immediately after pass-endlocation.js (MS-W1 NAMED + dated), session-schema.js UNTOUCHED (v9 stays; opponentLines rides the top-level carry-through, pinned by ladder oracles on v8 AND v0 files). All six flagged interpretations RATIFIED into spec section 9 — most consequentially the by-player row universe (measured passes only: a measured 0 for a measured player, no row for a never-measurable one — prohibition 7 zero-fill ban applied at the player grain) and the raw undefined-key period lookup (the ELM-1.15 law taken literally). The two dispatch disambiguation rulings are recorded with them: the DISJOINT envelope reading (passes with both points = measured + noLine, derived at render — the overlapping reading would double-count) and the classifier referent (the engine pointState, never a label list). Process notes: the builder reported its sandbox tree found on a stale branch (restored losslessly per the rules of engagement — the snapshot-flip hazard now bites both agents); the architect landing script aborted once on a false format alarm (a suite prints "62 passed, 0 failed", not "checks passed") — the check was corrected in place and re-run to the same evidence. NEXT: DM-2b — the architect hooks stage.
- 2026-12-30 (later) — **DM-2b, the deferred-metrics architect hooks stage: the recorded-opponent-line story is live end-to-end — and the DEFERRED-METRICS ERA IS CLOSED (DM-1a/b + DM-2a/b, all on main; battery 69/69 GREEN, 313s @ 3d8c83a).** The capture path records the opponent line per period in Match setup (four 0–100 inputs, stored as x-fractions in the top-level session object opponentLines; blank = not recorded; out-of-range = not recorded and the input normalized — never clamped, never invented); the analytics panel carries the Line breaks — recorded opponent line (measured) section (counts only, the §3.1 as-recorded sentence, the recorded-lines disclosure, honest zero coverage); the season CSV grows 81 -> 82 (line_breaking_passes, computed per session with that session’s opponentLines through linesBySession parallel to eventsBySession); the coach report carries the team-level line labelled as passes attributed to exported players. RED-first 0/60 -> 60/60 (the CSV tail, the report line, the renderer wiring over the real index.html via jsdom); four phase commits (RED test, hooks, pins + dictionary, docs) + this record; every pin NAMED + dated. Lessons: (1) the measured-zero vs absent-universe cell law differs BY DESIGN between the two era tails — every press-side player has a link universe (DM-1b cells read 0), a line-break universe needs a measured pass first (never-measured players read EMPTY); the CSV closure had to implement that distinction through the season accumulation, and spec §10.3 records it; (2) the RED suite leaked three passes in the RED state (an engine-present check, a negative check that is vacuously true when the section is absent, an engine-absent check) — each was gated on the hooks so the RED run is an honest 0/N; (3) the DESIGNED Analyst Guide HTML lagged one era (it still said 79 columns and had no DM-1b auto-link text) — a docs refresh must cover the designed copies, not only the markdown; (4) the DM-1b sample generator was lost with a tree flip (untracked) — rebuilt from the K1 generator and the DM-1b link story was reproduced exactly (18 / 12 / 6), the line-break story added (48 breaking · 108 measured · 13 beyond · 240 missing a point); (5) the first battery after the hooks had 8 red suites — every one a mechanical width/payload/dictionary pin, no real regression; one pin needed a second look (SC-T15.3’s TAIL loop needed the new column’s EMPTY expectation) and one in-suite typo was caught by the run. Samples regenerated through the real engines and visually checked (the report’s team profile line, the guide’s two new pages). NEXT: owner live QA on the §6.3 shortlist; the P3 menu stays open (code-signing, the 4a/4b/4c features, P5).
- 2026-12-30 (final) — **DM-2b wording amendment (spec §10.7, owner-approved):** the architect’s post-landing self-check flagged that the envelope label "passes missing a point" counts EVERY our-team event lacking both points (the label-agnostic universe ratified at DM-2a — in real data dominated by located non-pass events). The counting was correct; the label was the defect. Relabelled "tagged events without both points" on every display (analytics cell, coach report, NC-8 note, guide markdown + the designed HTML); the counter field name stays (the ratified module contract); LBU-W8.5 amended NAMED + dated; the report sample and the guide PDF regenerated; no counting, no number, no pin width changed anywhere.
- 2026-12-30 (era close) — **OWNER LIVE QA PASS — the DEFERRED-METRICS ERA is fully closed end-to-end (verdict verbatim: "done all good").** The verdict came on the wording-amendment build `7ae7773`, against the §6.3 shortlist exactly as the register asked it: the line inputs record; the analytics section + envelope render (with the §10.7 "tagged events without both points" label); the CSV column; the report line. With it, DM-1a (event-link module) + DM-1b (linkage hooks: the auto-link offer, the Unlink chip, the linked ratios with their universes, the T8 envelope) + DM-2a (line-break module) + DM-2b (opponent-line hooks) are all spec'd, landed, battery-pinned, sampled and owner-QA'd. Full battery re-run at the era-close record commit: **69/69 GREEN (315s)**. Register: both era rows closed (DM-2 carries the verdict; DM-1 closed with the era). NEXT: the P3 menu (code-signing, the 4a/4b/4c features, P5).
- 2026-12-31 — **CODE-SIGNING SCRAPPED + P5 DELIVERED (owner, verbatim: "scrap the code signing lets go to the next task").** The certificate item left the P3 menu permanently — the unsigned-installer reality stands (SmartScreen More info → Run anyway; the P2-a SAC-off path; the README stays the honest source). The "next task" under the same message was P5, the only concrete, proposed, awaiting-go item on the board: the season-modal white-on-white shot-map defect (pitch lines, area fills, goal frames and unknown-outcome dots were present in the DOM and tooltips but invisible on the modal's #ffffff panel). Design ruling recorded: the base sm-* whites are the OPT-IN DARK THEME's ink (correct on its #17181b panel) — so the re-tint is DOUBLY scoped, `:root:not([data-theme="dark"]) .modal-pitchmap` (the season modal is the shot map's only render surface): the dark theme keeps its whites byte-untouched (pinned SUI-P5a..d), the light modal gets visible ink — pitch lines #b7bbc2 (the house border neutral), area fills #e2e5e9, goal frames #c9ced4, unknown-outcome dots #7d8891 stroke over #f2f4f6 with the dashed identity riding the base rule. RED-first 59/63 (exactly the four re-tint checks red, exit 1) → 63/63; css-only, zero behavior change, no renderer/shot-map.js change; full battery 69/69 GREEN (314s). Process note (the snapshot-flip guard pattern, second firing): at the push the sandbox tree was found flipped to a stale pre-amendment state (local base 79d2d45, missing 7ae7773 + the era-close record 764686e — both safe on origin); the three P5 commits were rebased onto origin/main and the two docs conflicts resolved by hand (the era rows + worklog entries restored from origin, the P5 records re-applied on top; no damage). Owner eyeball check: Season view → Shot map in the fresh build. NEXT: the board is clear of concrete items — new features by owner product call (the documented grounded candidate: multi-angle video sync from the Stage 8 menu; other ideas welcome).

- 2026-12-31 (later) — **MULTI-ANGLE VIDEO SYNC DECLINED FOR NOW (owner, verbatim: "i dont want multi-angle video sync for now").** The last grounded candidate leaves the active board, and with it the Stage 8 architect menu is fully resolved: (1) tagging qualifiers — delivered; (2) pass end-location — delivered (Stage 8 itself); (3) relatedEventId linkage — delivered (the DM-1 era, closed on the owner's live QA); (4) multi-angle sync — declined for now. DEFERRED, NOT SCRAPPED — the deliberate contrast with code-signing's permanent exit: the candidate stays a documented future possibility, returnable by a future owner call, and the README known-limits line ("No multi-angle video sync") remains exactly the honest source, no doc changes needed. The board is now clear of every documented, grounded candidate: every designed stage closed (Waves 0–3 + P1/P2/P4/P5, owner-verified), every 4x feature idea delivered (season coach report + in-app button, shot map, set-piece tagging, substitution tracking, situation surfaces, opponent scout, help reference, handbook), the deferred-metrics era closed end-to-end on the owner's live QA, code-signing scrapped, multi-angle deferred. NEXT: a fresh owner product call — new feature ideas welcome; the architect presents a fresh grounded menu on request, or under the standing "continue" delegation picks the one deliverable with no owner-only inputs and records the call (the 4d precedent). Decision record only — docs-only commit; no code or test changes (the push gate re-runs the 69-suite battery).

- 2026-12-31 (later) — **FRESH MENU ANSWERED + ITEM 1 "PLAYER PROFILE DRILL-DOWN" DELIVERED (owner, verbatim: "continue in order").** The owner was presented the architect's fresh grounded menu (1 player profile / 2 match-day report / 3 data-quality panel / 4 one-click archive) and ordered the items taken IN ORDER — the standing "continue" delegation applied item by item, each call recorded in the register. ITEM 1 shipped end-to-end in one pass, RED-first twice over (both RED runs architect-verified as honest 0/N before anything landed): **the engine** (src/player-profile.js, pure UMD in the standard chain slot after opponent-scout.js) projects the Player & Season Core VERBATIM — the player record and the player's playerMatchRecords are object references, never recomputed — plus the player's OWN-team shot dots, summary and SVG through ShotMapEngine only (the team law excludes opponent events that reuse a playerId; unattributed shots stay the map's uncounted bucket; absent engine → shotMap null, honest). The card is reference-only and escaped throughout: identity with name variants DISCLOSED (never silently merged), participation + minutes with quality (unavailable → '—', never a guessed 0), the season output/work-rate table engine-verbatim, per-90 with its RELIABLE-minutes universe, the byLabel season tally (additive sums only, count desc then label asc), the match-by-match table (statuses in plain words, the '(no opponent)' honest bucket), the player's single-pitch shot map with the unlocated note, data quality. **The hooks**: the season table's player names become quiet profile buttons when the engine is present (absent → plain text, the K1 law — pinned by a self-disable boot); the profile modal (stacked over the season modal) opens from the SAME PS cache the view renders from — never a second computeSeason — and closes on the button, the backdrop, and Escape in BOTH cascade branches. NAMED pin amendments, both dated in-suite: MS-W1 (the chain) and MS-W4 (the cascades); no other suite touched. Two oracles were corrected by the runs themselves and recorded: (1) PS attributes byLabel by RAW playerId regardless of team — the hostile opponent event reusing a playerId is in the tally (attribution law) while the map excludes it (team law): the divergence is now an explicit oracle; (2) jsdom's innerHTML getter re-serializes &quot; in TEXT nodes back to the literal quote — the honest hostile-name oracle is the name rendering as INTACT text, not the entity string. Battery 69 → 71 suites, 71/71 GREEN (317s local; the push gate re-runs it). Docs: README (feature bullet + battery count), ANALYST-GUIDE (the profile paragraph), the designed guide HTML + PDF regenerated through the real pipeline (10 pages, 8 numbered body). No sample artifacts — an in-app read-only view, no export surface. Owner eyeball check: Season view → load match sessions → click a player name in the Player season data table → the card → Close / overlay / Escape. NEXT: fresh-menu item 2 under the same delegation — the match-day single-match report (the coach-report engine scoped to one match).

- 2026-12-31 (later) — **FRESH-MENU ITEM 2 "MATCH-DAY REPORT" DELIVERED (the coach-report engine scoped to a single match, PitchLog-MATCH-DAY-REPORT-v1.0).** The same standing "continue in order" delegation that delivered PP item 1 takes item 2. RED-first x2: tests/match-day-report-check.js 0/107 -> 107/107 (honest RED via dead-model defaults — every check runs; fixtures built through the REAL pipeline computeSeason([session]) -> buildSeasonPlayerCsv so the module is tested against true exporter output; oracles probed first, zero corrections on green) and tests/match-day-report-ui-check.js 0/20 -> 26/26 (honest-RED law: harness-error precondition, RED gates on the interactive checks, K1 gated on the hooked app; one harness bug fixed on green — the cancel stub never recorded). ENGINE (src/match-day-report.js, window.MatchDayReport, chain slot after season-report.js): buildMatchDay delegates to SeasonReport.parseSeasonCsv (ONE parser; prefix tolerance — the 74-column legacy file parses, missing tails null never 0), validates exactly-one-match (0 -> found:false; >1 -> throws listing keys, never a silent pick), and projects the file VERBATIM: context, one player record per MATCH row in file order (status words 1:1 with the raw-code fallback, sub on/off minutes, counts as cells), team = the coach-report law (additive sums over the SEASON_SUMMARY rows, percentages never averaged, era flags), dataQuality (minutes-quality mix, unlocated, x1, UNKNOWNs). renderMatchDayReport — the season-report skin, A4: line-up with status words, per-match output + work-rate (rates exactly as exported), period/score-state/zone-third bars, era-gated tails + legacy re-export notes, data-quality notes; byte-identical reruns. HOOKS: the computeSeasonExport CSV core extracted into buildSeasonCsvFrom(matches, label) (season behavior IDENTICAL — MD-5 parity pins the coach report still exporting the SEASON report); a Report button per loaded match row when the engine is present (K1: absent -> the row renders exactly as today); the click runs the SAME pipeline scoped to [m] — scoping at the source, never key-matching, look-alike sessions stay two buttons — then save-and-open via exportReportHtml (cancel silent, failures toast, success toasts with rows). NAMED: MS-W1 amended + dated (chain gains match-day-report.js after season-report.js, before event-link.js) — no other suite touched. Docs: README (Season bullet + battery 73), ANALYST-GUIDE (the Match-day report paragraph), designed guide HTML + PDF regenerated (10 pages, 8 numbered body). Battery 71 -> 73 suites, 73/73 GREEN (324s). Owner eyeball: Season view -> a match row's Report button -> the match-day report in the browser -> print to PDF. NEXT: fresh-menu item 3 by the same delegation — the data-quality panel.

- 2027-01-01 — **FRESH-MENU ITEM 3 "DATA-QUALITY PANEL" DELIVERED (one view of what's missing, PitchLog-DATA-QUALITY-PANEL-v1.0).** The same standing "continue in order" delegation that delivered PP item 1 and MD item 2 takes item 3. RED-first x2: tests/data-quality-check.js 0/42 -> 49/49 (dead-model defaults; six vacuous passes under the dead module caught during RED verification and gated on module presence — the honest-RED law) and tests/data-quality-ui-check.js 0/31 -> 31/31 (the missing-module boot loads nothing — the K1 case — harness-error precondition + RED gates on the interactive checks, the MD-3 pattern). ENGINE (src/data-quality.js, window.DataQualityEngine, chain slot after player-profile.js before match-analysis.js): computeDataQuality is a READ-ONLY projection over the SAME loaded seasonMatches every season section renders — one row per match: unlocated shots (ShotMapEngine.computeShotMap's own dots grouped per team; never a second classifier), unlinked presses (EventLink.computePressLinks verbatim — the read-side truth over the STORED relatedEventId, never re-derived), recorded lines (LineBreakEngine.computeLineBreaks' lines disclosure + the passesNoLineForPeriod tail; the counter's null IS the dimension's null). Per-engine K1: an absent engine nulls its dimension and the render emits the honest absent note — never zeros; a null dimension is EXCLUDED from its totals (unknown never summed as zero). renderDataQualityPanel: app-skin rows with the honest words (no shots tagged / all placed / no Press events tagged / all linked / not recorded — with the unmeasured-passes tally), the season totals strip, and the all-clean sentence when every dimension is present and clean; the ONE display conversion is the recorded-lines percentage (0.66 -> 66%, the DM-2b convention). HOOKS: the Data quality section after the shot map in index.html; renderSeasonDataQuality at the open / add-matches / remove-match re-render sites (K1: absent engine -> the honest one-line note, the rest of the view byte-identical); the quiet dq- styles. THE CAUGHT BUG (spec §5, fixed and pinned here): the add-matches loader never carried opponentLines from the loaded file into the match entry while the DM-2b export wiring reads m.opponentLines — the season line-break surfaces (CSV cells, coach report line, match-day report section) could never populate from loaded files; the live-session analytics always worked, and no earlier suite pinned the end-to-end carry-through. The loader now carries the file's opponentLines verbatim (absent -> null). Pinned three ways by DQU-4: the panel's lines cell, the captured season player CSV (p8's line_breaking_passes cell = 1 through the loader), and the match-day report's line-break section rendering the attributed count. NAMED: MS-W1 amended + dated in-suite (the chain gains data-quality.js after player-profile.js; matchday-squad-ui-check 86/86 after the amendment); no other suite touched — PUI-1b's pairwise pin is additive-safe, verified by the full battery. Two oracle corrections recorded: the hostile-name oracle reads INTACT text in textContent (jsdom decodes entities — the PP precedent), and the module's first green run caught its own NaN totals typo + the missing "all linked" clean state (fixed in the module, never in the suite). Docs: README (Season bullet + loader-fix note + battery 75), ANALYST-GUIDE (the Data quality panel paragraph), the designed guide HTML + PDF regenerated (10 pages, 8 numbered body — the new li fits, body page 7 verified; edition January 2027), spec doc. Battery 73 -> 75 suites, 75/75 GREEN (330s local; the push gate re-runs it). Owner eyeball: Season view -> load sessions -> the Data quality panel rows + totals -> remove a match -> the panel follows; record an opponent line in Match setup, save, re-load -> the lines cell shows percentages and the line-break CSV column populates. NEXT: fresh-menu item 4 by the same delegation — the one-click session archive.
- 2027-01-01 (later) — **FRESH-MENU ITEM 4 "ONE-CLICK SESSION ARCHIVE" DELIVERED (a dated backup of every loaded session file in one action, PitchLog-SESSION-ARCHIVE-v1.0).** The same standing "continue in order" delegation that delivered PP item 1, MD item 2 and DQ item 3 takes the final menu item. RED-first x2: tests/session-archive-check.js 0/72 -> 72/72 (dead-default checks; nine vacuous passes under the dead module — the DQ-observed class, silent-law and read-only/determinism checks passing when nothing runs — caught during RED verification and gated on module presence) and tests/session-archive-ui-check.js 0/32 -> 32/32 (every interactive check RED-gated on the button/module/renderer-hook presence; the K1 boots gated on the HOOKED app; one always-true check caught and removed during RED). THE MODULE (src/session-archive.js — pure UMD, ONE implementation TWO consumers, the session-schema.js precedent: window.SessionArchive in the renderer AND module.exports required by the ELECTRON MAIN PROCESS for the sessions:archive handler): collectSessionFiles — loaded order, raw never-trimmed paths, exact-string duplicate collapse, honest matchesWithoutFile, loud TypeError on a non-array; archiveFolderName — the LOCAL calendar date by law (never toISOString's UTC day; an archive made at 23:30 in Addis belongs to the Addis day), zero-padded, the attempt suffix, loud TypeErrors; planArchive — the manifest name reserved FIRST, case-insensitive name collisions (a case-sensitive plan could produce an uncopyable archive on Windows), the suffix before the LAST extension, dotfile and no-extension names, trailing separators not usable, OS-independent basenames (splits on BOTH / and \\ — the plan is identical on every OS), duplicates and unusable entries skipped WITH reasons; buildArchiveManifest — versioned shape, ISO archiveDate, verbatim pass-through; summarizeOutcome — the silent-cancel law, the all/partial/none counts-only sentences with the dir + first-reason fallbacks and the manifest-failure note. THE MAIN HANDLER (sessions:archive): the renderer sends only { files } (the sourceFile stamps main itself wrote on load — trust in origin, never in content; every entry still re-validated through the SAME planArchive); ONE directory picker (openDirectory + createDirectory — the clip-playlist precedent); the dated folder pitchlog-archive-YYYY-MM-DD with -2..-99 suffixes when today's exists; every file copied VERBATIM via fs.promises.copyFile (never re-serialized — the R2-C-2 .bak recoverability law: loadable by "Load session" with zero new read-path code); per-file failures never abort the batch, skipped entries pushed into failed (nothing silently dropped); the manifest written AFTER the copies; the folder opens in the file manager when at least one file copied (the exportReportHtml precedent); canceled -> { canceled: true }, silent by law. THE HOOKS: the Archive sessions button ships hidden FROM THE MARKUP in the Loaded matches header (plain-web K1, zero renderer code); updateArchiveSessionsButton at every renderSeasonMatchList site (open / add-matches / remove-match — visible only when matches are loaded AND the bridge function AND the module functions are present, pinned twice: the DQ-era stub boot without archiveSessions AND the module-absent sub-boot); runSessionArchive: gather -> archiveSessions({ files }) -> summarizeOutcome toast (cancel silent; a bridge throw toasts the original message; the defensive zero-file honesty). PRELOAD: archiveSessions -> sessions:archive. NAMED: MS-W1 amended + dated in-suite (the chain gains session-archive.js after data-quality.js, before match-analysis.js; 86/86 after the amendment); PUI-1b pairwise additive-safe, verified by the full battery. No new styles (the standard ghost button); no pre-existing gap caught this time — the feature is additive I/O over one pure module, and the sourceFile stamp was already wired end-to-end (the DQ carry-through class did not recur). Docs: README (Season bullet + battery 77), ANALYST-GUIDE (the Session archive paragraph + the backups table rows + the original-schema note), the designed guide HTML + PDF regenerated (11 pages — the new li fits: page 7 ends with the Session archive li intact, Section 7 opens page 8), spec doc. Battery 75 -> 77 suites, 77/77 GREEN (333s local; the push gate re-runs it). Owner eyeball: Season view -> load match sessions -> Archive sessions -> pick a parent folder -> the dated folder opens with verbatim copies + the manifest; remove a match -> the count follows. NEXT: the recorded fresh menu is exhausted (items 1-4 all delivered) — the next move is the owner's product call; the architect presents a fresh grounded menu on request.

- 2027-01-01 (final) — **OWNER LIVE QA ROUND: the four fresh-menu surfaces PASS (verbatim "all good"); the round's one observation filed and fixed as P6 — the end-point chips never appear on any surface.** The PP / MD / DQ / SA rows all close on the owner verdict; the fresh menu is fully closed on owner verdicts. The observation (verbatim: "when i tag the locations for actions such as shots or pass there is no start and end point just a dot") was DIAGNOSED BEFORE ANY CODE: Stage 8's v5 authorization covers both the event endLocation field (wired) and the tag-library endPoint capability flag (never wired into any migration) — a library saved before Stage 8 loads with flagless Pass/Cross/Key Pass on every path, so the Start/End chips never appear and every located event is a single dot; the reproduction proved both paths (the startup ladder chain and migrateSessionData). Shot/Goal staying one dot is BY DESIGN (the outcome subtype is a shot's end) — pinned so the fix never broadens. FIX: upgradeTagsV5 (the v5-era taxonomy step, the V6/V7/V8 law — absence gains the flag on exactly Pass/Key Pass/Cross, an explicit false survives, no other label touched; idempotent, pure) wired at the v4->v5 migration step + the three renderer sites where tags become the working set (startup chain innermost, session load, autosave recovery — the renderer sites unconditional-idempotent because the migration early-returns identity on current-version files, so intermediate-build files from old working sets also regain the flag). RED-first: the EP section of tests/pass-endlocation-ui-check.js — 57 passed / 28 failed on the pre-fix tree (no skips, dead-model defaults; the two standing-law pins EP16/EP19 pass by design; five vacuous dead-model passes caught during RED and gated on the live step, the SA-observed class), 85/85 after (63 -> 85 in-suite). ZERO PIN AMENDMENTS: the first wiring broke four static source pins (W2A-S4.4 / W2C-S5.2 / W2B-S5.2 / TS-S9) through a local alias — restructured to preserve the pinned byte shapes; all four suites green UNAMENDED. Full battery 77/77 GREEN (333s). Docs: the pass-endlocation spec §5 P6 amendment (the full law: absence-gains / explicit-false-survives / origin-only-by-design). Sandbox note: the session survived TWO mid-task sandbox recycles that reverted the local checkout under the uncommitted work (the P6 edits survived under /home/z/my-project; the fix was re-verified on the correct fd21edf base after the second re-sync — stash, ff-merge, stash-pop, all five affected suites + the full battery re-run green on the true tree).

- 2027-01-01 (later) — **PP-R DELIVERED — the player profile REPORT (the card as a shareable print-ready export, PitchLog-PLAYER-PROFILE-v1.1).** The board stood at "the owner's product call, the menu stays open" (the four fresh-menu surfaces closed on the owner's live QA + P6 fixed); the owner's "ok lets go to the next task" is the standing go-delegation, and under the 4d precedent (pick the ONE deliverable with no owner-only inputs, record the call) the architect picked the registered gap the PP row itself documents: "an in-app read-only view, no export surface" — while the owner's proven workflow, QA'd twice over on the coach and match-day reports, is export → open in the browser → print to PDF. RED-first x2 (both RED runs architect-verified honest before anything landed): **the engine R-section** (30 call-based failures — every check invokes renderPlayerProfileReport so the dead model fails honestly; two vacuous-pass candidates caught during RED verification and gated on module presence, the SA/DQ silent-law class; the oracles probed from the real PS first: totals 9 events / 5 shots by the attribution law, passSuccess null → the em-dash, the name resolving to the latest variant, PARTIAL + LOW_LOCATION_COVERAGE) and **the UI PUI-14..PUI-18c section** (17 failures — the markup/retention/guard source pins plus the RED-gated interactive export round). THE ENGINE: renderPlayerProfileReport(profile, meta) — THE CARD IN THE PRINT SKIN, never a second projection: the same profile model, the same cells, the same laws, in the match-day-report document skeleton (doctype, own style, A4 @page, no network, no timestamps — byte-identical reruns; found !== true renders '' and the caller toasts the reason, the MD law). Masthead (team label — the SAME input the coach and match-day reports read, default MatchTag — + identity + playerId + matches-in-record + the read-only-projection line), the variants disclosure (never merged), headline chips, participation, engine-verbatim season output & work-rate pairs, the per-90 universe sentence, the tagged-events tally, match-by-match, the player's shot map — the SVG embedded VERBATIM with the report's OWN sm-* print styles (the P5 light ink: lines #b7bbc2, fills #e2e5e9, goal frames #c9ced4, the dot palette, the ring, the badge — standalone dots, never translucent whites on white paper) — and the notes (data quality, the [R]/[D]/'—' legend). The no-<b> markup law makes the hostile-name oracle total, and it caught a real bug before commit: the identity label is pre-escaped and was being double-escaped — fixed. THE HOOKS: the Export report button in the profile modal; the retention law (the §14.8 precedent): openPlayerProfile retains the profile it just rendered and closePlayerProfileModal discards it — the export ships the card the modal is SHOWING, never recomputed, never stale; runPlayerProfileExport: the K1 + version-skew guards + the honest not-found toast, then the coach-report export pipeline (exportReportHtml save-and-open) with the coach-report toast conventions (cancel silent, failures toast the original message, success toasts the saved name + the print note). ZERO pin amendments — both suites extend in place, no suite-count change. Battery 77/77 GREEN (339s). Visual verification on the real document in headless Chromium (the string suites cannot see the P5 class): the computed ink renders the pitch and dots correctly (lines rgb(183,187,194), the green goal dot, the set-piece ring), the five sections + chips + no horizontal overflow, print-to-PDF paginates to 2 clean A4 pages. Docs: the spec → V1.1 (§1 scope note, §3a, §4a, the V1.1 acceptance), README (the profile bullet extended), ANALYST-GUIDE (the export sentences), the designed guide HTML + PDF regenerated (11 pages, 9 numbered body — the extended li fits on page 6; the guide render pipeline made offline-tolerant: external font requests aborted + domcontentloaded when Google Fonts is unreachable). Owner eyeball: Season view → load match sessions → click a player name → Export report → the report opens in the browser → print to PDF (A4). NEXT: the board returns to the owner's product call — the menu stays open.

- 2027-01-02 — **VERSION 0.5.0 RELEASE CUT (the post-K1 season-intelligence era consolidated; the standing go-delegation pick).** The board stood at "the owner's product call, the menu stays open" (the four fresh-menu surfaces closed on the owner's live QA "all good" + P6 + PP-R); the owner's "continue" is the standing go-delegation, and under the 4d precedent the ONE deliverable with no owner-only inputs is the release itself: twelve-plus owner-QA'd features sat on main since 0.4.0 shipped (2026-12-25) while the manifest still said 0.4.0 and the owner's INSTALLED exe was 0.4.0 — none of the era (in-app coach report, season shot map + opponent filter, situation tagging, Help reference, event linkage, recorded lines + line breaks, P5 ink, PP + PP-R, MD, DQ, SA, P6) was in the installed app. THE CUT (docs+manifest only, the 0.4.0-era records-commit class — no code, no schema, no suite changes; grep-verified that no test reads the app version): package.json 0.4.0 -> 0.5.0; CHANGELOG gains the [0.5.0] entry (Added/Changed/Fixed/Verification, release-facing — the K1-era format; header note updated); README v0.5.0 title + Known limits of v0.5.0 + two stale release-section lines corrected (the installer path said 'MatchTag Setup' — stale since the P2 rename; the icon note said the red "MT" tile — icon.ico became the EESC logo in P2); ANALYST-GUIDE era line -> "Version 0.5.0 era · January 2027" (the designed guide carries the edition line only, so the delivered 11-page January-2027 HTML/PDF stay current — no regeneration). PUSH-GATE: battery 77/77 GREEN re-run at the bump (339s-class). The push fires release-win.yml (package.json is in its path filter) -> the 0.5.0 NSIS artifact on windows-latest -> downloaded via the API, delivered as download/ETHIO-ELECTRIC-Setup-0.5.0.exe (the proven 0.4.0 delivery path; unsigned — SmartScreen More-info -> Run anyway stands, the code-signing P3 exit unchanged). Owner step (2 minutes): run the Setup exe against docs/W2-G-INSTALL-CHECKLIST.md. NEXT: the board returns to the owner's product call — the menu stays open; under the delegation nothing further is queued (the W2-f remaining renderer mass stays the documented future-increment option; new features are the owner's call).

- 2027-01-02 — **W2-f INCREMENT 3 — the season-view + Recent Form presentation builders extracted to src/season-view.js (register W2-f, the queued "recent-form/season builders" domain; the standing go-delegation pick under the 4d precedent — the owner's "ok lets go to the next task" after the 0.5.0 release, the call + rationale recorded in the register row).** THE EXTRACTION: ~754 lines of pure presentation builders moved VERBATIM out of renderer.js (9,571 → 8,817) into the pure UMD module src/season-view.js (window.SeasonView, 892 lines incl. header) — seasonMatchLabel, the season data builders (seasonQualityTag / seasonNum / seasonPct / buildSeasonDataHtml / p0minutesBasis), the Recent Form presentation vocabulary (RF_METRIC_LABELS, the six UI key sets, RF_PERIODS/RF_SCORE_STATES/RF_THIRDS), the rf* null-safe formatters (rfNum … rfExcludedMatchesSummary), the comparison row/table builders (rfComparisonRow/Rows/Table), and the four section builders (buildRecentFormSectionHtml / PlayerDetailHtml / TeamHtml / DqHtml). Purity by construction, the increment-1 law: FOUR named parameter-injection adaptations and nothing else — buildSeasonDataHtml(PS, profileAvailable) injects the renderer-side playerProfileAvailable() capability read; rfSelectedPlayerIdOf(RF, storedPlayerId) injects the selection state; buildRecentFormSectionHtml(RF, engineAvailable, storedPlayerId, rfError) injects the engine output, the RecentFormEngine capability check and the selection; escapeHtml is the analytics-view.js pure reimplementation copied verbatim (DOM-equivalence pinned in jsdom, drift alarm both directions). The module reads no renderer state, touches no DOM, never mutates its inputs; deterministic byte-identical reruns pinned. THE DELEGATES: renderer keeps FIVE thin same-name delegates (seasonMatchLabel, buildSeasonDataHtml, buildRecentFormSectionHtml, buildRecentFormPlayerDetailHtml, the state-reading rfSelectedPlayerIdOf wrapper) — call-time resolution, signatures unchanged, exactly five window.SeasonView references (pinned); renderSeasonStats keeps the single computeRecentForm call site (RFU-3 law); the RF UI block marker and state stay renderer-side (RFU-5 block-integrity class). THE CHAIN: season-view.js joins index.html after recent-form.js (the presented engine) and before pass-endlocation.js/renderer.js — the increment-1 presentation-module slot law; MS-W1 amended + dated; RFU-2d untouched by the slot choice (player-season.js stays chain index 7). RED-FIRST (b7f92dd): tests/season-view-check.js (202 checks) authored before the module — S0 surface contract, the escapeHtml 14-type DOM-equivalence battery, seasonMatchLabel parts oracles, 58 formatter oracles, the selection law, the comparison builders over engine-shaped objects, buildSeasonDataHtml + the four RF builders through the REAL computeSeason → computeRecentForm on a synthetic 3-match season (engine-verbatim figure probing, both capability modes, the injected-parameter laws, determinism, purity, hostile-name escaping), and the decomposition pins (the delegate set, the moved-bodies-gone law, the chain slot) — honest 3+199f on the pre-extraction tree (the 3 standing-law pins pass by design, the EP16/EP19 class; seven vacuous dead-model equality passes caught during RED verification and gated on module presence, the SA/DQ class); GREEN 202/202 after the extraction. §19 DELTAS: 43 suites that eval renderer.js now eval season-view.js first — 40 scripted (the P1 eval-chain pattern + the P2 boot-array suites: browser-boot, data-quality, shot-map, player-profile, session-archive, match-day-report, event-link, line-break, pass-endlocation) + 3 manual for the alternate load shapes (help-ui-check's sources object, f2-f3-fix-check's old/new dual renderer boot — the module is inert for the pre-W2-f.3 renderer which carries its own builders — and touchline-endlocation-qaflow-check's read() chain). Every other pre-existing pin unamended; recent-form-ui-check 124/124 with the full RFU block intact. DOCS: README battery 77 → 78; SYSTEM_ARCHITECTURE (§2 renderer size, §3 the season-view.js module-map entry, §6 the debt line — the quiet stage now three delivered increments, 9,570 → 8,817); REPOSITORY_STRUCTURE (sizes, the season-view.js entry, suite count). Battery 77 → 78 suites, 78/78 GREEN at e8be98c (338s). NEXT: the board returns to the owner's product call — the menu stays open (the remaining renderer mass stays the documented future-increment option; the W2-f row records the delivered-increment history).
- 2027-01-02 (later) — **TG DELIVERED — THE CONFIGURABLE TOUCHLINE GRID (any library tag in the one-thumb quick-tag grid, persisted per machine; PitchLog-TOUCHLINE-GRID-v1.0).** The owner's product call named the area ("Touchline functionality"); the architect grounded it (the current-surface audit + the honest gaps, each verified in code) and presented a five-option menu; the owner's explicit pick "Configurable touchline grid" is the recorded decision (the register TG row). The pre-TG grid was a hardcoded 16-label QUICK_TAGS array — the tag library's custom vocabulary was unreachable from the one-thumb view. RED-first x2, both honest runs architect-verified BEFORE anything landed: **the module suite** (2+87f: the 2 standing-law pins — the renderer QUICK_TAGS literal — pass by design, the EP16/EP19 class; six vacuous purity-scan candidates caught during RED verification and gated on module presence, the SA/DQ law) and **the UI suite** (9+39f: the 9 passing are the documented standing-law class — the default-equivalence boot + the K1/preservation boots gated on the hooked app, the DM-2b law; three vacuous-pass candidates caught and gated on the customize flow being live). THE MODULE (src/touchline-grid.js, pure UMD, chain slot after touchline-endlocation.js before duel-metrics.js — the sibling touchline module): DEFAULT_GRID (the shipped 16, frozen — BYTE-PINNED equal to the renderer's QUICK_TAGS, the D2 byte-equivalence precedent: the renderer literal stays VERBATIM as the K1 fallback, so SP-2a/TS-S7/CX-S10/TP-S1/S2 all pass UNAMENDED), STORAGE_KEY ('pitchlog-touchline-quick-tags', the K1-map naming precedent), isDefaultQuickTag (the AUTO-CREATE PRIVILEGE LAW: only the default 16 may be flat-auto-created on a touchline tap — the F1.4 recovery path; a configured custom label NEVER fabricates a definition, so a custom interval tag can never degrade to an instant event — the F1.4 corruption class extended to every non-default label), parseStoredGrid (the STORED-PREFERENCE LAW: raw localStorage string -> validated label list or null; absent/invalid-JSON/non-array/empty-after-normalization -> null = the default grid stands, never an empty unusable grid; strings only, trimmed, empties dropped, exact-string dedup first-wins, order preserved, hostile labels pass through VERBATIM — escaping is the renderer's display-side job, the module never sanitizes data away; no arbitrary cap — the grid scrolls). THE HOOKS: the Customize button ships hidden FROM THE MARKUP in the new tags-head row (the plain-web K1 law, the Archive-button precedent — updateTouchlineCustomizeButton reveals it only when window.TouchlineGrid is present; enter/exit Touchline Mode refresh the visibility); the editor grid (buildTouchlineGridEditor: INERT label cells — edit mode never fires a tag — each with a ✕ remove reusing the F2.3 tl-tag-cell/tl-tag-cancel visual grammar, plus the ＋ Add / ✓ Done / ↺ Reset action cells, tl-grid-action styling); the library picker (the F2.2 player-picker precedent: appended to the touchline overlay, DOM-API built so hostile tag labels can never inject markup, lists the session's ACTIVE tags in library order with in-grid 'selected' flags, tap toggles in/out, every action re-renders the picker so flags never go stale, the honest empty note when the working set has no tags); persistTouchlineGridList through the module key in try/catch (unavailable storage -> the choice stays session-local, the K1-map law); the auto-create privilege gate on BOTH sides (render skip + click gate — defense in depth); exitTouchlineMode clears the editor session + closes the picker before closeTouchlinePlayerPicker (the TC-S6 order preserved); the TG state declarations sit AFTER the enter/exit/toggle one-liners so TS-S13's painter fnBody slice never sees the grid vocabulary. MEASURED §19 DELTAS (the battery on the hooked tree tripped exactly two): MS-W1 NAMED + dated (the chain gains touchline-grid.js after touchline-endlocation.js, the matchday-squad-ui-check pin) and the TS-S13 trip resolved RENDERER-SIDE (the declarations moved — the suite untouched, the preferred resolution class); no other suite needed the module in its eval chain: every renderer dereference sits behind && guards, so every module-absent boot (the K1 case) runs the fallback path byte-identical to today — pinned by the UI suite's B4 K1 boot (the default 16, the hidden button, firing through the shared path). ONE UI ORACLE CORRECTED during the GREEN run, dated in-suite (the PP precedent): B3 expected a hostile configured label with NO definition to render a button — the LAW was right (no definition -> no button, hostility irrelevant, the no-fabrication law) and the hostile RENDER+fire proof moved to B6 where the tag EXISTS (a loaded session carrying a hostile-named tag: it renders as text, fires verbatim, the grid html carries no markup). The custom-interval probe (B6): a configured custom INTERVAL tag on a loaded session starts + finishes through the shared interval path (the ⏱ recording glyph + the F2.3 ✕ cancel work for it identically — pinned). SUITES: touchline-grid-check 2+87f -> 89/89; touchline-grid-ui-check 9+39f -> 50/50. Docs: README (the Touchline Mode bullet + battery 80), ANALYST-GUIDE (the Touchline Mode customization paragraph), the spec doc (docs/touchline-grid-specification.md — the full law record incl. the §5 no-reordering v1 boundary and the app-level-scope decision), REPOSITORY_STRUCTURE (sizes + the touchline-grid.js entry + the two suites), SYSTEM_ARCHITECTURE (§2 renderer size 8,817 -> 9,004; §6 the debt line gains the TG note — the round ADDED ~187 renderer lines for the editor/picker hooks, the pure law lives in the module). Battery 78 -> 80 suites, 80/80 GREEN (342s local; the push gate re-runs it). Owner eyeball check: enter Touchline Mode -> ⚙ Customize -> remove a tag with ✕ -> ＋ Add tag -> pick any library tag -> ✓ Done -> tap the new tag (the event logs with the tag's full definition — qualifier groups via the detail panel above the overlay); exit and re-enter — the grid remembers; ↺ Reset restores the shipped 16. NEXT: the board returns to the owner's product call — the menu stays open (the remaining grounded touchline options: video in the one-thumb view, locate-any-event + the post-reload pitch target, the wider cross-surface sync, the feed zone chips).
