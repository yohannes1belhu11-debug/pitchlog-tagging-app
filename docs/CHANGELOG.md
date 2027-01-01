# CHANGELOG.md — MatchTag

> Landed in `docs/` under the approved wave plan (T-A2), 2026-12-14. Release-facing summary; the detailed engineering log remains `docs/worklog.md` (architect-owned). Version scheme: 0.x per package.json (currently 0.5.0; the 0.5.0 release cut consolidates the post-K1 season-intelligence era — the K1 bump was 0.3.0 → 0.4.0).

## [0.5.0] — 2027-01-01 · the season-intelligence era: coach & match-day reports, event linkage, recorded lines, profiles, data quality, archive

**Added**
- **In-app coach report** (owner product call, 4d): the Season view's **Coach report** button renders the loaded season as a self-contained HTML report and opens it in your browser — squad output + work-rate tables with participation columns (MP, St, On, Off, Min — MP counts appearances only, never unused-squad listings), match results + form, the team event profile by thirds/halves/score-state, set-piece & penalty output, the linked press section, the line-breaks line, standouts and honest-data footnotes. A4 print layout built in — Ctrl+P in the browser is the PDF step.
- **Match-day report** (fresh-menu item 2, PitchLog-MATCH-DAY-REPORT-v1.0): every loaded match row in the Season view carries a **Report** button that renders THAT one match as a self-contained HTML report — the line-up with participation status words and sub on/off minutes, per-player output and work-rate for the match, period / score-state / zone splits, the situation/link/line-break tails and data-quality notes. Scoped at the source over the one session (never a filtered season); unavailable numbers show an em-dash, never a guessed zero.
- **Player profile drill-down** (fresh-menu item 1, PitchLog-PLAYER-PROFILE-v1.0): click a player's name in the Season view's player table for their card — identity with name variants disclosed, participation and minutes with quality, season output and work-rate totals, per-90s with their universe, the tagged-events tally, a match-by-match table, their own shot map, and data quality. Every number is a read-only projection of the season engine — tallies only. **Export report** saves the same card as a self-contained HTML file (0.5.0: PitchLog-PLAYER-PROFILE-v1.1) — it opens in your browser, print to PDF from there.
- **Season shot map** (owner product call): the Season view's two-pitch shot/goal placement (our side + opponent side) with set-piece rings and penalty badges, plus the **opponent filter** — pick a club and the pitches and the W/D/L results strip re-scope to that opponent's loaded matches (the return-fixture view).
- **Situation-aware tagging** (owner product call): `Goal` gains the **Situation** qualifier (Set piece / Penalty / Open play…) — situation columns in the season CSV, set-piece rings and penalty badges on the shot maps, situation tails in the coach and match-day reports.
- **In-app Help reference** (W3-a): the topbar **Help** button — the live tag catalog (with keys, subtypes and qualifier groups, custom tags flagged), the K1 hotkey grammar, the honest-data legend and quick answers — built from the app's own current tag set, so it always matches what you are tagging with.
- **Event linkage** (DM-1, PitchLog-EVENT-LINKAGE-v1.0; session schema v8 → v9): Press / Press Win / Recovery / Interception events auto-link to the most recent tagged Turnover in the same half within the session's auto-link window (Match setup → Tagging options; default 10s, 0 disables). The linked press metrics name their universe ("of presses linked to a tagged loss") and never guess at untagged losses; a link can be unlinked in the event's detail panel but never typed by hand.
- **Recorded opponent lines & line-breaking passes** (DM-2, PitchLog-OPPONENT-LINE-v1.0): record the opponent's line depth per period in Match setup (0 = our goal line, 100 = their goal line); the analytics **Line breaks — recorded opponent line (measured)** section counts our passes that crossed the recorded line (both points tagged), with the honest envelope for passes in periods without a recorded line. The line-break count is measured against the line AS RECORDED — never against how it actually moved.
- **Data-quality panel** (fresh-menu item 3): one view of what's missing across the loaded matches — unlocated shots, unlinked presses and matches without a recorded opponent line, per match and as season totals. Every count is a read-only projection of the shot-map / event-link / line-break engines; nothing is "fixed" here.
- **One-click session archive** (fresh-menu item 4, PitchLog-SESSION-ARCHIVE-v1.0): the **Archive sessions** button copies every loaded session file into one dated backup folder (`pitchlog-archive-YYYY-MM-DD`) — verbatim copies (never re-serialized, loadable by "Load session" with zero new read-path code), a manifest mapping each archived name to its source, and the folder opens when done. The original files are never modified.
- Season CSV export: **74 → 82 columns** — the situation split (set piece / penalty / untagged shots and goals), the event-link pair (presses and press wins linked to a tagged loss) and `line_breaking_passes`, all documented in `docs/export-data-dictionary.md`.

**Changed**
- Session schema v8 → **v9** (the `relatedEventId` event-link field); the migration ladder upgrades older session files automatically on load, so archives keep working.
- README known-limits and the analyst guide refreshed per feature; the designed guide HTML + PDF regenerated through the era (11 pages, edition January 2027).
- Regression battery 57 → **77 suites** (every feature landed RED-first: its tests were authored failing and verified honest before any code landed).

**Fixed**
- **P5 — season-modal shot map ink**: the shot map inside the season modal rendered white-on-white on the light (sunlight) theme — the base whites were the opt-in dark theme's ink. The light theme now re-tints lines, fills, goal frames and unknown-outcome dots; the dark theme is untouched.
- **P6 — end-point chips restored on legacy tag libraries**: tag libraries saved before Stage 8 loaded without the end-point capability flag, so no Start/End chips appeared and every located pass was a single dot. The flag is now restored on every load path (Pass / Key Pass / Cross gain it when absent; an explicit false survives; Shot / Goal stay one-dot by design — the outcome subtype is a shot's end).
- **Loaded files now carry recorded opponent lines into the season view** (caught by the data-quality panel's own suite): the line-break columns and report lines now populate from loaded session files, not only from the live session.
- **Coach report participation columns** (St / On / Off + MP) and the squad table's A4 print fit.

**Verification & docs**
- Owner live QA PASS on every surface of the era: the deferred-metrics shortlist ("done all good", 2026-12-30) and the four fresh-menu surfaces — player profile, match-day report, data-quality panel, session archive ("all good", 2027-01-01); the round's one observation (missing end-point chips) was filed and fixed as P6 the same day.
- Specs landed per feature: `event-linkage`, `deferred-metrics`, `player-profile` (+V1.1 export), `match-day-report`, `data-quality`, `session-archive`, the pass-endlocation §5 P6 amendment; export data dictionary at 82 columns.
- Windows installer built by the standing CI workflow on every release (unsigned — SmartScreen → More info → Run anyway; the warning stays until a code-signing certificate is purchased).

## [0.4.0] — 2026-12-25 · K1: keyboard hotkey tagging (number → action → attributes)

**Added**
- **K1 hotkey tagging** (owner product call, PR #20): a keyboard-only tagging mode — type the player NUMBER, then the ACTION key, then ATTRIBUTE key(s); one sequence = one event (e.g. `12xw` = #12 pressing, successful). New pure engine `src/hotkey-engine.js` (window.Hotkeys): the sequence grammar, per-tag key-map normalization against the current tag library, and the roster-first shirt-number resolver (`findOurPlayerByNumber` — matchday-roster overlay wins, global-squad fallback, ambiguity reported, the opponent side is never scanned).
- **Player-number ↔ player-ID linkage** (the owner's season requirement): a typed number resolves to the roster player IDENTITY — the committed event carries the resolved `playerId`, so per-player analytics, the player-season layer and the season CSVs consume it unchanged. Ambiguous numbers (two players, same shirt) are rejected with a visible message, never silently resolved. `normalizeShirtNumber` is now exported from roster.js (additive) as the shared number authority (spec §5 — reused verbatim, never reimplemented).
- **Mode toggle (spec §2 — one keyboard owner at a time)**: F9 or the ⌨ Hotkeys modal switches K1 ON/OFF (persisted in localStorage; OFF by default — zero behavior change until the owner opts in). In K1 mode digits mean player numbers and the classic single-key tag shortcuts are gated; Escape cancels the buffer, Backspace pops a level, Enter commits early, a 3s idle timeout clears a stuck buffer. Ctrl/Cmd+Z, Space, arrows and all modified shortcuts are untouched in both modes.
- **⌨ Hotkeys settings panel**: one action key per active tag (Sub excluded; interval tags start/finish without attributes), one attribute key per option (real qualifier groups, subtypes, R1 outcome display words), per-tag uniqueness validation with a visible rejection message, defaults that make `12xw` commit in three keystrokes, and "Reset to defaults". Stored at `ethio-electric.hotkeyMap.v1`.
- **Live sequence buffer pill** under the tag grid: `#12 · Abebe ▸ Press ▸ Success` — the resolved player name is shown BEFORE commit, errors flash red in plain language.
- 3 new suites: `hotkey-engine-tests.js` (63 grammar oracles), `hotkey-player-resolution-tests.js` (17 linkage oracles), `hotkey-ui-check.js` (33 functional jsdom checks) — battery 54 → **57 suites GREEN**.

**Changed**
- None. No schema change: K1 commits ordinary events through the SAME `handleTagPress` entry point as the mouse path (goal handling, intervals, detail panel, autosave all unchanged); the session ladder is untouched.

## [0.3.0] — 2026-12-20 · Wave 2: qualifier era (big chances, own goals, press context) + wave-2 metrics

**Added**
- **Big chances** (NC-5, PR #6): default `Chance` tag gains the `Size: {Big, Regular}` single-select qualifier (schema **v5 → v6**, additive; historical Size stays UNKNOWN, never counted). "Big chances" analytics row (total + per player), player-season record/totals, `big_chances` season-CSV column.
- **Own goal flag** (PR #7): `Goal` gains the vetoable single-option `Own goal:Yes` qualifier (schema **v6 → v7**, PitchLog-OWN-GOAL-v1.0). Own goals count on the conceding side: analytics Goals split (T3) + "Own goals" row, `own_goals` season-CSV column.
- **Press context** (W2-b, PR #8): `Press` ships with `Context: {Set press, Counter-press, Rest-defence}` (schema **v7 → v8**, PitchLog-PRESS-CONTEXT-v1.0). Counter-presses countable as a distinct class: analytics row + `counter_presses` season-CSV column. Press success ratio stays explicitly deferred (no honest opportunity denominator exists yet — metric spec NC entry).
- **Duel outcomes completed** (W2-d, PR #9): duel analytics gain the Won/Lost outcome split with success rate (per-player aggregation via the shared COUNT_KEYS machinery).
- **Minutes engine** (W2-e, PR #10): "On pitch (final)" and "Minutes with extra player" analytics rows — 11/11 with no red card, 10/11 after a Red, per-side — plus the trailing `minutes` season-CSV column (season export now 74 columns).
- **Windows deliverable** (W2-g prep, PRs #11/#12): electron-builder config validated end-to-end (packing verified on Linux), `electron` pinned to the exact lockfile-resolved 31.7.7, portable build delivered for QA, CI installer workflow ready (`release-win.yml`, owner web-UI add pending).
- **P2 polish round** (owner product call, PR #15): the app is renamed **ETHIO ELECTRIC** everywhere user-facing (window title, header brand, dialogs, installer productName + Start-menu/desktop shortcut) with the owner's EESC logo in the header, as favicon, and as the window/taskbar icon (`src/assets/icon.png` ships inside the package; the exe/installer icon is stamped by the CI workflow). **Sunlight theme** — a white & red high-contrast palette (EESC red `#b3121f`/`#d81e2e` on white) is now the default for direct-sunlight readability, with the legacy dark palette kept as a one-click opt-in (toggle in the top bar, persisted in localStorage, applied before first paint). The match-analysis dashboard gains a friendly empty state ("No events tagged yet…"), and every successful tag press gives visible click feedback (a red ring pulse on the pressed button — grid, keyboard and touchline presses). The portable zip ships with a README.txt at its root (which file to open + the expected SmartScreen note).

**Changed**
- Renderer decomposed into two pure modules: `src/tag-core.js` (domain core: taxonomy, qualifiers, events; pinned `window.TagCore`) and `src/analytics-view.js` (analytics/spatial presentation) — main renderer 9052 → 8260 lines (W2-f, PRs #4/#5).
- Session migration ladder moved verbatim to `src/session-schema.js` (`window.SessionSchema`) — ONE migration authority shared by the Electron path and the browser shim; ladder now v0 → v8.

**Fixed**
- Web-path migration gap: browser-shim autosave restores previously skipped every migration; the shim now migrates on read and stamps `__schemaVersion` on write/flush/download.
- **Break-clock guard** (polish round P1, live-observed defect): Start no longer runs the match clock during half-time / ET half-time (or after full time — now also enforced at the handler level, not just the button). The dedicated "Start 2nd Half / Start Extra Time" buttons are the only way out of a break; previously the big Start button at HT silently inflated the match timeline while the period label stayed frozen. New suite `polish-clock-guard-tests.js` (46 checks) — battery 53 → 54.

**Verification & docs**
- Battery 42 → **53 suites GREEN** (290s); CI battery (D1) runs the same gate on every PR and push to main; every PR merged with a byte-identity check against the reviewed tip.
- Owner live QA PASS on each feature (chips, analytics rows, old-session restore through the ladder, season columns); owner app-surface QA PASS on the wave as a whole via the portable build (2026-12-20, "YES ALL WORK": clock, Goal + Red card, On pitch (final) / Minutes with extra player rows, CSV `minutes` column, persistence).
- Specs landed: `big-chance-qualifiers-specification.md`, `own-goal-flag-specification.md`, `press-context-specification.md`, `minutes-engine-specification.md`, `recent-form-trends-specification.md`; metric spec amendments dated per feature; data dictionaries updated.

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
