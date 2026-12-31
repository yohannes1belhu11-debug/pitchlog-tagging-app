# Match-day Report — V1.0 Specification (fresh-menu item 2, "match-day report")

**Document ID:** `PitchLog-MATCH-DAY-REPORT-v1.0`
**Engine:** `src/match-day-report.js` — UMD (`window.MatchDayReport` in the
renderer, loaded AFTER `season-report.js` and BEFORE `event-link.js` —
dependency adjacency: it consumes the season report's CSV parser;
`module.exports` in Node). Surface: Season view — every loaded match row
gains a **Report** action that renders THAT one match as a self-contained,
print-ready HTML match-day report.

## 1. What this stage delivers (and what it deliberately is not)

The Season view loads any number of match sessions and renders their
COMBINED totals. The analyst asking "print me THIS match for the staff
meeting" today has to unload the others and re-run the season coach report,
or hand-filter a full-season report. V1 delivers the scoped report:

- a **Report** button on each loaded match row in the Season view;
- the click builds the SAME export pipeline scoped to that ONE session —
  `PlayerSeasonEngine.computeSeason([m])` → `SeasonCsvEngine.buildSeasonPlayerCsv`
  — then renders a match-day report from the resulting single-match CSV:
  masthead + result chips, the line-up with participation status and minutes,
  per-player output and work-rate tables for that match, period / game-state
  / zone splits, the set-piece + linked + line-break tails, and match-day
  data-quality notes;
- every number comes from the export file's own cells, additive sums of
  them, or tallies of exported strings — this stage is a PRESENTATION of the
  existing pipeline, not a new computation.

It is NOT a new metric, NOT a new capture flow, NOT a second CSV parser,
NOT a CLI, and NOT a re-derivation from raw events. Unavailable → '—',
never a guessed zero (the honest-data laws apply).

## 2. House laws (binding)

1. **Scoping at the source, never key-matching.** The single-match CSV is
   built by the SAME pipeline as the season export, scoped to `[m]` (the
   clicked session). The renderer never re-implements the PS match-label
   formula, never filters a full-season CSV by match_key, never merges
   look-alike sessions: the clicked session IS the match. Two loaded
   sessions with the same date + opponent (the PS look-alike audit case)
   stay two Report buttons — each scopes to its own session.
2. **One parser.** The engine parses through `SeasonReport.parseSeasonCsv`
   (`window.SeasonReport` in the browser, `require('./season-report.js')`
   in Node) — never a second CSV parser, never a second column contract.
   Prefix tolerance inherited: an older, shorter export still parses and its
   missing tail columns read as unavailable, never 0.
3. **Exactly-one-match validation, never a guess.** `buildMatchDay` counts
   the DISTINCT non-sentinel `match_key` values among the MATCH rows:
   **0 → `{ found: false, reason }`** (an honest data state — an export with
   no match rows renders nothing, and the caller toasts the reason);
   **more than 1 → THROWS** listing the keys found (a wiring misuse — the
   renderer scoped the pipeline to one session; multiple keys mean the
   contract is broken and the engine fails loudly rather than silently
   picking a match). A single-match export carries one distinct key and one
   SEASON_SUMMARY row per squad player.
4. **Player rows are file rows.** One player record per MATCH row, in FILE
   order (the exporter's player-major order — never re-sorted, never
   re-derived). Per-player counts, minutes and flags read from that row's
   cells verbatim. Status words map the `participation_status` codes 1:1
   (presentation wording, stable and deterministic — the CODE is the data):
   `STARTED_FULL` → "Starting XI — full match", `STARTED` → "Starting XI",
   `STARTED_SUBBED_OFF` → "Starting XI — subbed off", `STARTED_SENT_OFF` →
   "Starting XI — sent off", `SUB_ON` → "Substitute on", `SUB_ON_SUBBED_OFF`
   → "Substitute on — subbed off", `SUB_ON_SENT_OFF` → "Substitute on —
   sent off", `UNUSED_SUB` → "Unused squad", `UNKNOWN` → "Record incomplete",
   `NOT_INVOLVED` → "Not involved", anything else → the raw code verbatim.
   Sub on/off minutes read from the exported cells; sent-off from the flag.
5. **Team totals — the coach-report law verbatim.** Team-level numbers are
   sums of ADDITIVE count columns over the SEASON_SUMMARY rows (for a
   single-match export: one per player, each holding that player's match
   totals — so the sums are the match team totals). Percentages are NEVER
   averaged: per-player pass % / duel % show exactly as exported; team-level
   shares are computed only from additive sums and labelled with their
   universe (zone thirds: "share of located events"). Rates that would need
   unexported numerators are omitted (the season-report precedent).
6. **Null discipline.** An empty cell reads as null and renders as '—',
   never 0. Minutes: `minutes_est` empty → '—' with the quality code shown
   and `minutes_reasons` listed when present (codes, not interpreted).
7. **Escaping.** Every user-derived value interpolated into HTML (names,
   opponents, dates, competition, reasons, key names) goes through the
   engine's escaper.
8. **Determinism.** No timestamps, no randomness, stable orders everywhere
   (file row order; fixed label orders). Two runs over the same input are
   byte-identical.
9. **Self-disabling wiring (the K1 law).** `window.MatchDayReport` absent →
   the Season view renders exactly as today (no Report button on match
   rows, no handler, no crash). The season coach report and CSV export are
   untouched by the absence.
10. **Self-contained HTML.** Inline CSS only, no scripts, no external
    references, A4 print-ready — the season-report skeleton and skin
    conventions (`@page` A4, the same masthead/chips/table/bar classes).

## 3. Engine API

- `MatchDayReport.buildMatchDay(csvText)` → parses via
  `SeasonReport.parseSeasonCsv` (errors pass through), validates the
  exactly-one-match law, and returns
  `{ found: false, reason }`, or
  `{ found: true, context, players, team, tails, dataQuality, columns }`
  where:
  - `context` — `{ matchKey, date, opponent, competition, homeAway, outcome,
    gf, ga, x1Status }` (the result parsed from the `result` cell, "W 2-1"
    style; no result → `outcome: null`, `gf/ga: null`);
  - `players` — one record per MATCH row in file order: identity
    (`id`, `name`, `number`), participation (`status`, `statusWord`,
    `started`, `subbedOn`, `subbedOnMin`, `subbedOff`, `subbedOffMin`,
    `sentOff`), minutes (`minutesEst`, `minutesQuality`,
    `minutesReasons`), the output/work-rate/discipline counts, period and
    state splits, zones, and tails — each a file cell or null;
  - `team` — the additive sums over the SEASON_SUMMARY rows (law 5) with
    the era flags `hasSituation`, `hasLinks`, `hasLineBreaks`;
  - `dataQuality` — the match-day notes inputs: minutes-quality mix
    (counts per code), unlocated events total, per-player UNKNOWN statuses,
    the `x1_status` value, look-alike... (no — look-alikes cannot occur in
    a one-session export; the field carries only what the file says);
  - `columns` — the file's own column count (era detection, never a
    hardcoded number).
- `MatchDayReport.renderMatchDayReport(model, meta)` → the print-ready
  HTML string. `meta.team` — the team label (neutral default `MatchTag`,
  the season-report default); everything else comes from the model.

## 4. Renderer surface (the hooks stage)

- `index.html` loads `match-day-report.js` in the chain AFTER
  `season-report.js` and BEFORE `event-link.js` (MS-W1 amended NAMED +
  dated).
- `renderSeasonMatchList` gains the Report button on each row
  (`season-match-report`, visible only when `window.MatchDayReport` is
  present — the K1 law: absent engine → the row renders exactly as today);
  the per-row listener opens the flow for that row's session.
- The CSV-build core of `computeSeasonExport` is extracted into the shared
  `buildSeasonCsvFrom(matches, label)` (guards + PS compute + the tail
  opts + the builder — behavior IDENTICAL for the season surfaces);
  `computeSeasonExport` keeps its exact signature and behavior, and the
  match-day flow calls the shared core with `[m]`.
- Click flow: find the session by row `data-id` → `buildSeasonCsvFrom([m],
  'Match report')` → `SeasonReport.parseSeasonCsv` → `MatchDayReport.buildMatchDay`
  → `MatchDayReport.renderMatchDayReport(model, { team })` →
  `window.matchtag.exportReportHtml(html, 'match-day-report.html')` — the
  same save-and-open convention as the coach report (main owns the dialog).
  Success → toast `Match report saved: <file> (N rows in) — opened in your
  browser. Print to PDF from there (A4).`; cancel → silent; every failure →
  toast with the original message. The team label comes from the SAME input
  the coach report reads (one label for all report surfaces).
- The Season view's other buttons (remove, coach report, CSV export) are
  untouched in behavior; only the row template gains the button.

## 5. Report sections (the print surface)

1. **Masthead** — `<team> — Match-day report`; sub-line: `<date> · <H/A> ·
   vs <opponent> · <competition>` + the file's column count + the squad-row
   count.
2. **Chips** — Score (`gf : ga` + the outcome chip), Record (the outcome
   word + "match"), Player-minutes tracked (sum of `minutes_est` over
   playing rows), Events (team `events_total`), Unlocated (team
   `unlocated_events`).
3. **Line-up & participation** — every MATCH row (file order): #, Player,
   Status (the word + sub minutes when present), Min, Min quality.
4. **Player output — this match** — the season-report squad-table shape:
   Player, Min, G, Shots, SoT, Key passes, Pass % (as exported), Duels W–L
   (+ % as exported), Y/R, Big chances, Events.
5. **Work rate & progression** — Player, Press wins/Presses,
   Interceptions, Recoveries, Turnovers, Progressive passes, Switches,
   Final-third entries.
6. **Match split** — period bars (1H / 2H / ET1 / ET2, counts with shares
   of the period total) and game-state bars (Winning / Drawing / Losing,
   counts with shares of the state total; the `state_suppressed` reason
   note when the cell is non-empty).
7. **Where the ball was** — zone-third bars (Defensive / Middle /
   Attacking), counts + shares of LOCATED events (labelled), plus the
   unlocated count.
8. **Tails (era-gated)** — set-piece & penalties and the linked-press and
   line-break lines, each shown only when the file carries the columns
   (the hasSituation / hasLinks / hasLineBreaks flags); otherwise the
   standard "re-export from the Season view to include them" note.
9. **Data quality notes** — minutes-quality mix (per code counts), players
   with UNKNOWN status, the `x1_status` note when set, unlocated events,
   the '—' = unavailable law footer.

## 6. Test suites (RED-first, both architect-verified)

- `tests/match-day-report-check.js` — the ENGINE suite. RED-first: with
  `src/match-day-report.js` absent every check fails (0/N, exit 1). The
  fixtures build REAL single-match CSVs through the authority pipeline
  (`PlayerSeasonEngine.computeSeason([session])` →
  `SeasonCsvEngine.buildSeasonPlayerCsv`), so the module is tested against
  the true exporter output. Checks: UMD surface; found/throw laws (0-match
  export → found:false; 2-match export → throws listing keys); context
  parsing incl. hostile opponent; player rows file-order + cells verbatim;
  status-word mapping incl. the raw-code fallback; team additive sums
  (equal to the summary-row sums, never averages); period/state/zone sums;
  prefix tolerance (a truncated legacy header parses, missing tails read
  null); determinism (byte-identical reruns); no-mutation of the parsed
  arrays; rendering: '—' never 0, no NaN/undefined/Infinity, no external
  references, escaping.
- `tests/match-day-report-ui-check.js` — the UI suite (jsdom, boots the
  real `src/index.html` chain with `match-day-report.js` in its slot and a
  stubbed `window.matchtag`). Pins: the script slot law; the Report button
  on every loaded match row; the click → `exportReportHtml` once with the
  match-day HTML (single-match context, hostile values escaped, no NaN);
  the shared-pipeline refactor (the season coach report still exports the
  SEASON report — parity after the extraction); cancel → silent; the K1
  self-disable (without `match-day-report.js`: no Report button, no
  crash, coach report unaffected — gated on the hooked app per the DM-2b
  honest-RED law).

## 7. NAMED pin amendments

- `tests/matchday-squad-ui-check.js` **MS-W1** — the script chain gains
  `match-day-report.js` after `season-report.js`, before `event-link.js`;
  amended NAMED + dated in-suite (the PP precedent).
- The season-match-row structural assertions elsewhere in the battery
  (`.season-match-row` / `.season-match-remove` counts) are additive-safe —
  verified by the full battery run, no other amendments expected.

## 8. Out of scope (V1)

- A CLI shim (the season report keeps the only CLI; the in-app surface is
  the deliverable).
- PDF generation (the browser's print-to-PDF over the self-contained HTML,
  exactly like the season report).
- Match selection beyond the loaded rows, cross-match comparison, per-player
  match-day cards (the Player Profile is the per-player surface).
- Any new metric, capture flow, or column: the 82-column contract is frozen.
