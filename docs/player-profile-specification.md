# Player Profile — V1.1 Specification (fresh-menu item 1, "player profile drill-down"; V1.1 = the PP-R export surface)

**Document ID:** `PitchLog-PLAYER-PROFILE-v1.1`
**Engine:** `src/player-profile.js` — UMD (`window.PlayerProfileEngine` in the
renderer, loaded AFTER `opponent-scout.js` and BEFORE `match-analysis.js`;
`module.exports` in Node). Surface: Season view — every player row in the
"Player season data" table becomes clickable and opens the player's season
profile in a modal.

## 1. What this stage delivers (and what it deliberately is not)

The Season view renders one row per player — season numbers, no drill-down.
The analyst asking "show me THIS player's season" has to read a wide table
cell by cell. V1 delivers the card, read-only:

- a click on a player row's name opens the **player profile modal**;
- the profile gathers what the app already computed: participation and
  minutes (with quality), season output and work-rate totals, per-90 values,
  the per-label tagged-event tally, a match-by-match participation table,
  and the player's own shot map (their located shots/goals on one pitch,
  the same SVG the season map renders);
- every number comes from an engine that already exists — this stage is a
  PROJECTION, not a new computation.

It is NOT a new metric, NOT a new capture flow, and NOT an export. Tallies
and engine-verbatim values only (the honest-data laws apply: unavailable →
'—' / explicit note, never a guessed zero).

**V1.1 (PP-R, 2027-01-01):** the "not an export" line above was the V1
deliberate scope; the registered PP row carried the matching note ("an
in-app read-only view, no export surface"). The owner's actual workflow —
proven twice over on the coach report and the match-day report — is
export → open in the browser → print to PDF and share. V1.1 adds exactly
that surface: the SAME card as a self-contained print-ready HTML document
(see §3a and §4a). Nothing else changes — the report is the card in the
print skin, never a second projection.

## 2. House laws (binding)

1. **One implementation — the Player & Season Core is the authority.** Every
   season number, participation fact, minute, quality state and data-quality
   flag in the profile is read from `PS.players[playerId]` (verbatim object
   reference — never copied, never recomputed) and the per-match rows are
   the `PS.playerMatchRecords` entries for that player (verbatim references,
   season order). The renderer feeds the SAME PS object the Season view
   renders from (the existing PS cache — no second `computeSeason` call
   where the cache is fresh).
2. **One shot map.** The profile's dots are `ShotMapEngine.computeShotMap`
   dots filtered to the player (`dot.team === 'our' && dot.playerId ===
   playerId` — opponent-team events are another person's events; shots with
   no team side are the map's unattributed bucket and stay uncounted here).
   The SVG is `ShotMapEngine.renderPitchSvg` over the filtered dots — never
   a second renderer. The per-player summary counts the FILTERED dots (a
   projection of the map's own output: shots, goals, outcome buckets,
   unlocated, set-piece/penalty); unlocated shots are counted and reported
   ("N not placed on the pitch yet"), never dropped, never plotted at 0,0.
   `ShotMapEngine` absent → `shotMap: null` (honest; the modal shows the
   absent-engine note).
3. **Read-only.** Sessions, `PS`, events and dots are never mutated.
   Deterministic: two runs produce deep-equal output; no clocks, no
   randomness.
4. **Honest data.** Minutes unavailable → '—' (never 0); the minutes quality
   (reliable / mixed / estimated / unavailable) and the PS basis sentences
   are shown; per-90 values state their universe (RELIABLE-minute matches
   only, matches included of matches in record); a player the PS does not
   know → `found: false`, the modal says so (never an empty shell); the
   identity law holds — name variants across matches are disclosed, not
   silently merged; `Unused` keeps its season-view meaning (squad-listed,
   never started, never substituted on).
5. **Tagged events are labelled.** The per-label tally is a count of TAGGED
   events summed from the PS per-match records (additive sums only, the
   coach-report law); it is never a rate and never mixes labels.
6. **Escaping.** Every user-derived value interpolated into HTML goes through
   the engine's escaper (names, opponents, dates are user data).
7. **Reference-only body.** The profile modal carries no interactive
   elements inside the body; it closes on the Close button, on an overlay
   click, and on Escape (both global cascade branches, like every modal).
8. **Self-disabling wiring (the K1 law).** If `window.PlayerProfileEngine`
   is absent, the Season view renders exactly as today (plain player names,
   no buttons, no modal) — no crash, no dead click.

## 3. Engine API

- `computePlayerProfile(sessions, PS, playerId)` →
  `{ found: false }` when `PS` is null/malformed or the player has no
  season record; otherwise
  `{ found: true, playerId, player, matchRows, shotMap }` where `player` is
  `PS.players[playerId]` (verbatim), `matchRows` are the player's
  `PS.playerMatchRecords` (verbatim, season order), and `shotMap` is
  `{ dots, summary, svg } | null` (law 2).
- `renderPlayerProfileHtml(profile)` → escaped, reference-only HTML for the
  modal body: identity header (name, number, playerId, name variants),
  participation block (apps / starts / sub apps / unused / sent offs / sub
  on-off, minutes with quality), season output + work-rate + discipline
  table (engine-verbatim `totals` and pooled percentages), per-90 line with
  its universe, tagged-events tally (count desc, label asc, non-zero only),
  match-by-match table (date, opponent, home/away, status word, minutes,
  quality, events, goals, shots, passes), the player's shot map (SVG +
  notes), and the data-quality status with flags.

## 3a. Engine API — the report renderer (V1.1, PP-R)

- `renderPlayerProfileReport(profile, meta)` → `''` when the profile is
  `null` / malformed / `found !== true` (the caller toasts the reason — the
  match-day-report law); otherwise a **self-contained print-ready HTML
  document** (the match-day-report skeleton: `<!DOCTYPE html>`, own
  `<style>`, `@page { size: A4 }`, no network, no scripts, no timestamps —
  byte-identical reruns).
- THE CARD IN THE PRINT SKIN — never a second projection: the same profile
  model, the same cells, the same laws, the same escaping. Sections:
  masthead (team label + player identity + playerId + matches-in-record +
  the read-only-projection line, the name-variant disclosure when it
  applies), headline chips (apps / starts / minutes with quality /
  goals [R] / shots [R]), participation, season output & work-rate pairs
  (engine-verbatim totals; pooled percentages [D] with the em-dash when the
  envelope is null), the per-90 line with its RELIABLE-minutes universe,
  the tagged-events tally, match-by-match, the player's shot map, and the
  notes (data quality, the [R]/[D]/'—' legend, the about).
- `meta.team` — the club label for the masthead and title; the caller reads
  it from the SAME input the coach and match-day reports read (one label
  for all report surfaces); default `MatchTag`.
- The shot-map SVG is embedded **verbatim** (byte-identical to the card's)
  and the report carries its **own `sm-*` print styles** — the P5 light ink
  (lines `#b7bbc2`, area fills `#e2e5e9`, goal frames `#c9ced4`, the
  outcome-dot palette, the set-piece ring, the penalty badge) so the dots
  are standalone-visible on white paper; never the app's translucent
  whites. An absent map engine renders the honest note, never a blank
  page.
- The report markup itself uses no `<b>` elements — so the hostile-name
  oracle ("no raw `<b>` from user data") is total over the document.

## 4. Renderer surface (the hooks stage)

- `index.html` loads `player-profile.js` in the standard engine slot (AFTER
  `opponent-scout.js`, BEFORE `match-analysis.js`; MS-W1 amended NAMED +
  dated) and carries the `playerProfileModal` (overlay / header / body /
  Close conventions, stacked after the season modal in the DOM).
- When the engine is present, each player row's name cell renders as a
  button (`sn-player-link`, `data-player-id`); the click opens the profile
  (computed from the SAME PS cache the view renders from). When absent, the
  name cell renders exactly as today (plain text — the K1 law).
- `closePlayerProfileModal()` joins BOTH Escape cascade branches (MS-W4
  amended NAMED + dated, the W3-a precedent).

## 4a. Renderer surface — the export (V1.1, PP-R)

- `index.html` carries the **Export report** button (`btnExportPlayerProfile`,
  `btn-ghost`, before Close) in the profile modal's actions row.
- **Retention law** (the §14.8 precedent): `openPlayerProfile` retains the
  profile it just rendered (`playerProfileCurrent`) and
  `closePlayerProfileModal` discards it — the export ships the card the
  modal is SHOWING, never recomputed, never stale; the not-found / no-PS
  states retain `null`.
- The click: `playerProfileAvailable()` guard (the K1 law) + a
  version-skew guard (`renderPlayerProfileReport` absent from an older
  module build → silent return — the card still shows) + `found !== true`
  toasts the honest reason; then `renderPlayerProfileReport(profile,
  { team })` with the label from the SAME input the coach and match-day
  reports read, then `exportReportHtml(html, 'player-profile.html')` —
  the coach-report save-and-open convention (main owns the dialog).
- Toast conventions (the coach report's): canceled save silent; failures
  toast with the original message; success toasts the saved file name and
  the print-to-PDF note.

## 5. Acceptance (RED-first, then green)

- `tests/player-profile-check.js` (engine): RED on the missing module
  (0/N, exit 1), then green — UMD guards (Node require + jsdom window
  attach), found/not-found, verbatim-reference oracles, season-order
  matchRows, shot-dot filter + summary oracles + `renderPitchSvg` identity,
  absent-`ShotMapEngine` → `shotMap: null`, escaping, '—' laws, per-90
  universe sentence, tally ordering, determinism, no-mutation.
- `tests/player-profile-ui-check.js` (hooks): RED on unhooked main (0/N,
  exit 1), then green — script slot, modal present, boot + season view +
  sessions loaded, name buttons render, click opens the modal with the
  profile sections, close paths (button, overlay, Escape), self-disable
  (module omitted → plain names, no crash), hostile-name escaping,
  determinism.
- Full battery green; `MS-W1` / `MS-W4` amended NAMED + dated in
  `tests/matchday-squad-ui-check.js` with in-suite delta notes.
- **V1.1 (PP-R):** the engine suite gains the R-section (33 checks —
  document skeleton, masthead + variants, participation, engine-verbatim
  totals with the attribution-law oracle, pooled-percentage em-dash, per-90
  universe, tally, match rows, the SVG verbatim + own print styles,
  hostile-name escaping, determinism, no-mutation, absent-map honesty) and
  the UI suite gains PUI-14..PUI-18c (19 checks — markup + retention +
  version-skew source pins, the export round with the team label, cancel
  silent, the error toast, the zero-IPC skew guard). Both RED-first, honest
  0/N on the pre-change tree (two vacuous-pass candidates caught during
  RED verification and gated on module presence — the SA/DQ law).
