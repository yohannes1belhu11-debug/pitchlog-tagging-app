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
  `src/main.js`, `src/preload.js`, `src/roster.js` protected.---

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

itchLog — Worklog (durable copy)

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
