# The PitchLog Analyst Guide

> The practical handbook for the analyst and coach using PitchLog on a
> matchday and across a season. It follows the real workflows in the order
> you live them: set up → tag → review → export → report. Every claim here
> matches the shipped app; where the app has a deliberate limit, this guide
> says so instead of working around it in prose.
>
> Version 0.5.0 era · January 2027 · ETHIO ELECTRIC

---

## 1. What PitchLog is (and is not)

PitchLog is a video tagging app for football analysts: you load a match
video, tag events as they happen (goals, shots, passes, presses, subs,
cards…), and the app turns those tags into deterministic tables — per
match, and accumulated across a season into a coach-ready report.

What it deliberately is **not**: there is no AI anywhere, no automatic
tracking, no multi-angle sync. Every metric is a hand-checkable count
with a completeness envelope. If a number is on screen, you can trace it
back to tagged events; if data is missing, the app prints `—` and tells
you why, rather than guessing a zero.

**The honest-data legend** (used in every table the app renders):

| Mark | Meaning |
| --- | --- |
| `[R]` | RECORDED — counted directly from tagged events |
| `[D]` | DERIVED — computed from recorded counts (ratios, per-90, minutes) |
| `[U]` or `—` | UNAVAILABLE — not enough data; the reason is shown, never a silent 0 |

## 2. Install

You have two ways to run the app on Windows:

- **The installer** (`ETHIO-ELECTRIC-Setup-<version>.exe`): double-click,
  Next through the wizard, get a Start-menu entry and a desktop shortcut.
  Windows will show a blue **SmartScreen** warning because the app is
  unsigned — click *More info* → *Run anyway*. That warning stays until a
  code-signing certificate is purchased (a known open item).
- **The portable zip** (when provided): unzip anywhere and run the exe
  inside — nothing is installed, nothing writes outside its folder and the
  system's app-data folder.

The app's own files live in the standard Windows app-data folder for the
app (`%APPDATA%\<app>`): the squad you manage and an autosave of the
session in progress. Match sessions you *save explicitly* are ordinary
`.json` files you choose the location of — put them in a folder you back
up. Everything else (CSV exports, coach reports) is written wherever you
choose in the save dialog.

For development mode (only if you're changing code): Node.js installed,
then `npm install` and `npm start` in the project folder.

## 3. Matchday — before kickoff

1. **Open video** — load the match video file you'll tag against.
2. **Manage squad** — your club's player list (names + shirt numbers).
   This is the master list; it persists between sessions. Bulk paste is
   available.
3. **Match setup** — competition, date, opponent, venue (home / away /
   neutral), your formation, the starting XI, and (optionally, at full
   time) the final score. The score you enter by hand is compared with
   the goals the tag chain produced; if they disagree the app flags it
   (X1) instead of silently trusting either side. **Opponent line
   (recorded)** — four optional inputs (1st half / 2nd half / extra
   time): how deep their last line sat, 0 = our goal line, 100 = their
   goal line. Record it before or after tagging, any time; blank = not
   recorded for that period. It is the reference the line-break count is
   measured against.
4. **Matchday squads** — pick who is actually in the matchday squad from
   your master list (ours) and add opponent players if you want to tag
   their side too. Only squad-listed players can be attached to events.
5. The **match clock** (Start / Pause / Next half / End half) timestamps
   everything you tag. Tagged events carry the match time, not the video
   position, so switching videos later doesn't corrupt your data.

## 4. Matchday — live tagging

### The desktop flow

- Click a **tag button** (the full catalog is in §8) — the event logs
  instantly at the current clock time.
- If the tag has **subtypes** (Shot: On target / Off target / Blocked…)
  or **qualifier groups** (Pass: Outcome, Pressure…), the detail panel
  opens them as chips after logging — pick what you know; anything you
  leave unset reads as UNKNOWN, never guessed.
- Tags with **end points** (Pass, Cross, Key Pass, the touchline family)
  can carry both a start and an end location on the little pitch —
  end-first entry is supported (the end stores and draws once a start
  exists).
- **Press, Press Win, Recovery and Interception auto-link** to the most
  recent tagged **Turnover** in the same half within the auto-link window
  (default 10 match seconds — change it in **Match setup → Tagging
  options**; 0 switches auto-linking off). The link is stored on the
  event and shows in its detail panel as a "Linked to" line — one tap on
  **Unlink** removes it (you can never type a link by hand). The press
  metrics that use links always say so: "of presses linked to a tagged
  loss". Tag every loss as Turnover (protocol T8) and the linked family
  is honest about exactly what was tagged.
- **Line breaks** are measured, not judged: a pass with BOTH locations
  tagged that crosses the opponent line you recorded for that period
  (start at-or-behind the line, end beyond it) counts once in the
  **Line breaks — recorded opponent line (measured)** analytics section.
  It compares with the line AS RECORDED for the whole period, not with how
  the line moved; tagged events without both points (the measured universe is
  label-agnostic), or passes in a period with no recorded line, are counted
  in the envelope, never guessed into the count.
  No line recorded → the section says so and points at Match setup.
- Every event lands in the **log** below the video: click a row to jump
  the video there, ✕ to delete it. Sub events ask for the player off and
  the player on — that pairing is what the minutes engine later reads.
- **Goal and Card** have their own subtypes; Goal carries Body part, Own
  goal (single option — absence means a regular goal; own goals still
  score for the benefiting team, the flag is metadata only) and Situation
  (Open play / Set piece / Penalty). Shot carries the same Situation
  group — that is what powers the set-piece view of the shot map.

### Touchline Mode

The **Touchline Mode** button flips the app into the one-thumb view:
large **quick tags** (Possession, Shot, Chance, Cross, Key Pass, Press,
Press Win, Turnover, Recovery, Interception, Duel, Positive Transition,
Negative Transition, Goal, Card, Sub), a floating pitch for locations,
and the same end-location chips. Exiting restores the desktop layout.

**The grid is yours:** tap **⚙ Customize** (top of the quick-tags
section) and the grid becomes an editor — remove any tag with its **✕**,
tap **＋ Add tag** to pick any tag from your library (custom tags
included — they keep their qualifier groups, and custom interval tags
run as intervals), **↺ Reset** restores the shipped sixteen, **✓ Done**
returns to tagging. The choice is remembered on this machine: leave and
re-enter, restart the app — your grid is still there. A tag you remove
from the library just disappears from the grid until it exists again;
nothing is ever fabricated. (If the Customize button is missing, the
grid module did not load — the default sixteen stand.)

### The in-app Help button

The topbar **Help** button opens the app's own reference: the full tag
catalog (every key, subtype and qualifier group — custom tags flagged),
the K1 hotkey grammar, the honest-data legend and quick answers (where
sessions save, how to export, how to print the coach report). It is
built live from the tag set the app is running right now — so if you add
your own tag and reopen Help, it is already in the table.

### K1 hotkey tagging (optional, OFF by default)

Press **F9** (or the ⌨ button) to switch keyboard tagging on. While ON,
the number keys type a player's shirt number instead of firing tags:

```
digits → action → attributes → Enter   (commit)
```

- **digits** — the shirt number (up to 3 digits) of the player the event
  is about; the number must match a matchday-squad player, ambiguity and
  not-found are reported in plain language.
- **action** — the letter/number mapped to the tag (the same keys shown
  on the desktop buttons, e.g. `1` Goal, `2` Shot, `9` Press, `0` Duel).
- **attributes** — one key per qualifier group (single-select, last
  press wins); the sequence auto-commits when every mapped group is
  filled.
- **Enter** commits early, **Backspace** steps back one attribute,
  **Esc** (or 3 s of inactivity) cancels.

While K1 is ON, digits no longer fire tags directly — that is the
trade-off. The Sub tag deliberately has no hotkey (an off/on pair is not
a sequence); tag subs from the panel.

## 5. After the match, same day

- **Analytics** (in the app) — the per-match tables: event profiles by
  team, the T-family tables, possession intervals, the measured engine
  sections (Pass End-Location, the linked press family, Line breaks against
  the recorded opponent line), and the honest-data footnotes. Numbers
  here are what the exports later carry.
- **Match analysis** — the dashboard view of one match: the score
  timeline, substitutions, cards, and the event sequences.
- **Minutes quality** — the app computes each player's minutes from the
  participation boundaries you tagged (subs, full-time): RELIABLE means
  every boundary was explicit; ESTIMATED means the engine had to assume
  a boundary; UNAVAILABLE means it refuses to guess. Per-90 values use
  reliable minutes only — matches with estimated minutes are excluded
  from the denominator and the app says so.
- **Save session** — a `.json` file with everything (video path, tags,
  events, match info). Autosave protects you mid-match; the explicit
  save is the file you keep.

## 6. The season workflow

**Season view** loads every saved session you point it at and combines
them:

- **Coverage** — how many matches are loaded, complete vs partial
  records, duplicates excluded.
- **Team season data** — W/D/L, goals, pooled percentages, tagged
  possession, and the event totals both teams.
- **Player season data** — Apps, Starts, Sub apps, Unused, Minutes (with
  quality), and the per-player totals + per-90s.
- **Recent form** — per-player recent-form detail.
- **Player profile** — click any player's name in the "Player season
  data" table to open their card: participation and minutes (with the
  quality tag), season output and work-rate totals, per-90 values with
  their universe (reliable minutes only), the tagged-events tally, a
  match-by-match table (opponent, status, minutes, the key counts), and
  their own shot map on one pitch. Everything on the card is read from
  the same season engine the table renders from — a projection, never a
  second computation; unavailable numbers show an em-dash, never a
  guessed zero. Close with the button, a click on the backdrop, or
  Escape. The card's **Export report** button saves that same card as a
  self-contained HTML file (player-profile.html) and opens it in your
  browser — print to PDF from there (A4). The masthead team label comes
  from the same input the coach report uses (fill it once, every report
  surface carries it), and the exported file is exactly the card you
  are looking at, including the shot map and the data-quality notes.
- **Shot map** — every tagged Shot and Goal on two mini-pitches, ours
  and theirs, both attacking right. Situation-aware: a yellow ring is a
  set-piece shot, a white **P** badge is a penalty; the tally line
  counts tagged set-piece shots/goals, penalties, corners — and shots
  *without* a tagged situation are reported as such, never folded into
  open play. The **opponent filter** in the section header is the
  return-fixture view: pick a club and both pitches plus a results
  strip (match sessions, W/D/L, goals for/against) re-scope to that
  opponent's loaded matches only. Results come from the same season
  engine that renders the season totals — a session whose opponent
  name was never filled in groups under "(no opponent)", never hidden.
  Switch back to "All opponents" for the full picture.
- **Export CSV** — the 82-column season export (per player per match
  plus a SEASON_SUMMARY row per player). The last five situation columns
  split shots and goals by tagged situation — set piece, penalty, and
  untagged — and untagged events are never folded into open play; the
  next two columns count **presses linked** and **press wins linked** to
  a tagged loss (the stored event links; protocol T8 — tag every loss as
  Turnover); the last column, `line_breaking_passes`, counts each player's
  passes that crossed the recorded opponent line (a player with no
  measurable pass against a recorded line has an EMPTY cell, never a
  guessed 0). Every column is
  documented in `docs/export-data-dictionary.md`.
- **Coach report** — one button renders the season report (the same
  engine the command line uses) into a self-contained HTML file and
  opens it in your browser; **Ctrl+P** there is the PDF step (the A4
  print layout is built in). The squad table reads: MP (appearances
  only — starts + sub entries, never unused-squad listings), St, On,
  Off, Min, and the output columns; a Set-piece & penalty output section
  sums the situation columns — set-piece shots and goals with a labelled
  conversion, penalties taken and scored, and the untagged caveat; a
  Press & counter-press — linked section sums the linked columns and
  states its universe (of presses linked to a tagged loss); the team
  event profile carries a Line breaks line — the sum of the per-player
  column, labelled as passes attributed to exported players, measured
  against the opponent's line as recorded for the whole period.
- **Match-day report** — every loaded match row carries a **Report**
  button: it renders THAT one match as a self-contained HTML match-day
  report (the same print-to-PDF step as the coach report). The report is
  scoped at the source — the export pipeline runs over the one session
  you clicked, never a filtered season — and its sections are: the
  line-up with participation status words and sub on/off minutes, the
  per-player output and work-rate tables for that match, the period and
  score-state splits, the zone thirds (shares of located events), the
  situation/link/line-break tails, and the data-quality notes
  (minutes-quality mix, unlocated events, incomplete records). The team
  label is the same one the coach report reads; unavailable numbers show
  an em-dash, never a guessed zero.
- **Data quality panel** — below the shot map, one view of what's missing
  across the loaded matches. Each loaded match gets a row with three
  cells: **Shots** (how many tagged shots and goals are not placed on the
  pitch yet, ours / theirs / unattributed), **Presses** (how many Press
  events carry a stored link that resolves to a tagged loss, and how many
  are unlinked), and **Lines** (which periods have a recorded opponent
  line, as percentages — or "not recorded", with how many passes could
  not be measured because of it). A season totals strip sums the gaps,
  or says the all-clean sentence when nothing is missing. The panel is
  read-only — it reports the gaps, it never edits events, links or
  lines. One fix that arrived with it: a loaded file's recorded opponent
  lines now reach the season view, so the line-break CSV columns and the
  report lines populate from the files themselves — record the lines in
  Match setup before saving, and re-export.
- **Session archive** — next to "+ Add match session(s)", the **Archive
  sessions** button copies every loaded session file into one dated
  backup folder in a single action. Pick a parent folder; the app creates
  `pitchlog-archive-YYYY-MM-DD` inside it (numbered `-2`, `-3` … when
  one already exists today), copies each session file **verbatim** — a
  byte-for-byte backup, never re-saved or migrated — and writes a small
  manifest (`pitchlog-archive-manifest.json`) mapping every archived
  file to where it came from (two same-named files from different
  folders archive as `match.json` and `match-2.json`; the manifest says
  which is which). The folder opens when the copy finishes, and the
  toast reports the count honestly — including any file that could not
  be copied. The original files are never modified; canceling the folder
  picker does nothing at all.

## 7. Data & backups

| Thing | Where | Notes |
| --- | --- | --- |
| Saved sessions | `.json` files you choose | the season is built from these — back them up (one click: Season view → **Archive sessions**) |
| Session archives | `pitchlog-archive-<date>/` folders you pick | verbatim copies + a manifest mapping each name to its source |
| Autosave + squad | app-data folder (`%APPDATA%\<app>`) | `autosave.json`, `squad.json` |
| Custom tags | tag libraries, saved with sessions | adding your own buttons is fine; canonical labels feed the metrics |
| CSV exports + reports | wherever you save them | re-generate any time from the sessions |

Sessions carry their schema version; the app migrates older files up the
ladder automatically when loading (and stamps the session), so archives
keep working as the app evolves. Archive copies deliberately keep the
ORIGINAL schema version of each file — a backup of the bytes as saved,
loadable by "Load session" in any later version.

## 8. Reference — the tag catalog

Nineteen canonical tags ship by default. Keys work on the keyboard in
classic mode (and in K1 as the action step). Subtypes are single-select;
qualifier groups are independent single-selects.

| Tag | Key | Subtypes | Qualifier groups |
| --- | --- | --- | --- |
| Goal | 1 | — | Body part; Own goal (Yes); Situation (Open play / Set piece / Penalty) |
| Shot | 2 | On target / Off target / Blocked | Body part; Situation |
| Pass | 3 | Progressive / Lateral / Backward / Long | Outcome; Pressure |
| Foul | 4 | — | Zone |
| Card | 5 | Yellow / Red | — |
| Corner | 6 | — | — |
| Sub | 7 | — | off-player / on-player pairing |
| Possession | 8 | — (interval) | Ended by |
| Chance | — | — | Size (Big / Regular) |
| Cross | — | — (end point) | — |
| Key Pass | — | — (end point) | — |
| Press | 9 | — | Context (Set press / Counter-press / Rest-defence) |
| Press Win | — | — | — |
| Turnover | — | — | — |
| Recovery | — | — | — |
| Interception | — | — | — |
| Duel | 0 | — | R1 outcome (Won / Lost) on the detail panel |
| Positive Transition | — | — | — |
| Negative Transition | — | — | — |

Custom tags: add your own buttons (optionally with single-digit
shortcuts). Canonical labels above are the ones the metrics and exports
read; custom tags are logged and exported, they just don't feed the
canonical metric families.

## 9. Known limits (by design, not bugs)

- No multi-angle video sync; no ball-tracking or positional data.
- Progressive Passes / Switches / Final-Third Entries are the MEASURED
  family over events carrying start AND end locations; they never
  replace the analyst-judgment subtype counts, and line-breaking passes
  are measured only against the opponent line you RECORD per period in
  Match setup — passes are compared with the line as recorded for the
  whole period, never with how it moved; passes in periods with no recorded
  line stay unmeasured (the envelope says so).
- Press success ratio is deferred until there is an honest opportunity
  denominator — the app will not divide by a guessed base.
- K1 hotkey mode is OFF by default; while ON, digit keys type player
  numbers (see §4). The Sub tag has no hotkey by design.
- The installer is unsigned: SmartScreen *More info → Run anyway* is the
  expected first-run path until code-signing lands.

## 10. If something looks wrong

- Errors print in the window where the app was started (or the browser
  console of the report file). When reporting a problem, that output
  plus the session file is what fixes it fastest.
- The automated test suite (`npm run setup-tests` once, then
  `npm test`) must end with every suite GREEN — a red suite names the
  script and the expectation that failed.
- A table cell showing `—` is not a bug: it means the data wasn't tagged,
  and the app refuses to invent it. The fix is more (or more complete)
  tagging, not a settings toggle.
