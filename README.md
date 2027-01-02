# MatchTag (PitchLog) — ETHIO ELECTRIC edition, v0.5.0

A from-scratch Electron app for football tagging: load a match video, tag
events with timestamps as it plays, and turn the tags into per-match and
per-season analytics — deterministically, with no AI and no guessing.
(The working name across the specs is PitchLog; the installed product is
branded ETHIO ELECTRIC.)

**Start with `docs/ANALYST-GUIDE.md` — the practical handbook** covering
the full workflow: install, match setup, live tagging (desktop, touchline
and hotkey modes), post-match review, the season view, exports and the
coach report. The same reference also lives **inside the app**: the topbar
**Help** button shows the live tag catalog, the K1 hotkey grammar, the
honest-data legend and quick answers — built from the app's own current
tag set, so it always matches what you are tagging with.

## What this version can do

- Open a local video file and tag against it with the **match clock**
  (Start / Pause / Next half / End half) — events carry match time, so
  the video can change later without corrupting data
- **19 canonical tags** with subtypes and qualifier groups (Shot
  outcomes, Goal Body-part / Own-goal / Situation, Chance Big/Regular,
  Pass Outcome/Pressure, Press Context…), plus your own custom tag
  buttons
- Three capture surfaces: the desktop tag palette, **Touchline Mode**
  (big quick tags + floating pitch, end-location chips, and a
  **configurable quick-tag grid** — ⚙ Customize in Touchline Mode picks
  any tag from the library; the choice persists per machine), and **K1
  hotkey tagging** (digits → action → attributes → commit, roster-linked
  by shirt number; OFF by default, F9 toggles)
- An in-app **Help** reference (topbar button): the tag catalog (with keys,
  subtypes and qualifier groups, custom tags flagged), the K1 hotkey
  grammar, the honest-data legend and quick answers — derived live from
  the current tag set, never a hand-copied list
- Squad management, matchday squads, formations, starting XI; manual
  score with an X1 mismatch flag when it disagrees with the goal chain
- In-app **analytics** (per-match, honest-data legend `[R]/[D]/[U]`) and
  a **match analysis** dashboard (score timeline, subs, cards,
  sequences)
- **Season view**: combine saved sessions into season totals, player
  minutes with quality states, recent form, a situation-aware
  **shot map** (set-piece rings, penalty badges), an **opponent filter**
  on the shot map — pick a club and the pitches + a results strip
  (W/D/L, goals for/against) re-scope to that opponent's loaded matches
  (the return-fixture view), and a **player profile drill-down** — click a
  player's name in the season table for their card: participation and
  minutes with quality, season output and work-rate totals, per-90s with
  their universe, the tagged-events tally, a match-by-match table, and
  their own shot map (every number a projection of the season engine —
  read-only, tallies only) — and the card's **Export report** button saves
  that same card as a self-contained HTML file (the team label from the
  coach-report input; it opens in your browser — print to PDF from there,
  A4), and a per-match **match-day report** — every
  loaded match row carries a **Report** button that renders that one
  match as a self-contained HTML report (line-up with participation and
  sub minutes, per-player output for the match, period / score-state /
  zone splits, the situation tails, data-quality notes; scoped at the
  source over the one session, never a filtered season), and a
  **data-quality panel** — one view of what's missing across the loaded
  matches: unlocated shots, unlinked presses, and matches without a
  recorded opponent line, per match and as season totals (every count a
  projection of the shot-map / event-link / line-break engines —
  read-only, tallies only, never fixed here; a loaded file's recorded
  opponent lines now ride into the season view, so the line-break columns
  and report lines populate from the files themselves), and a one-click
  **session archive** — the **Archive sessions** button copies every
  loaded session file into one dated backup folder (verbatim copies, a
  manifest mapping each archived name to its source, the folder opens
  when done; the original files are never modified, never re-serialized)
- Exports: the 82-column **season CSV** (the last five columns split shots and
  goals by tagged situation — set piece, penalty, untagged; the next two
  count presses and press wins **linked to a tagged loss** — the event-link
  family; the last column counts **line-breaking passes** measured against the
  recorded opponent line; documented in `docs/export-data-dictionary.md`) and the one-click
  **coach report** (self-contained HTML, A4 print layout — Ctrl+P gives the
  PDF)
- A real Windows **installer** built by CI on every release (unsigned:
  SmartScreen → More info → Run anyway), plus a portable zip option
- An automated **regression battery** — 80 suites, every suite green
  before anything merges

## Requirements

You need **Node.js** installed once, on the machine you'll run this on.
Download the LTS installer from https://nodejs.org and run it — it installs
both `node` and `npm`. You only need to do this once, ever, not per project.

## Running it (development mode)

1. Unzip this folder somewhere, e.g. `C:\Projects\matchtag-electron`
2. Open Command Prompt (or PowerShell) in that folder
   - Easiest way: open the folder in File Explorer, click the address bar,
     type `cmd`, press Enter
3. Install dependencies (only needed once, or after this README changes):
   ```
   npm install
   ```
   This downloads Electron itself — it's a few hundred MB, so it'll take a
   minute depending on your connection.
4. Start the app:
   ```
   npm start
   ```

A window should open. If it doesn't, whatever error printed in the Command
Prompt is the thing to paste back to me — that's the "browser console"
equivalent for this kind of app.

## Packaging it as a real Windows .exe installer

Once you're happy with how it behaves in dev mode, this builds a proper
installer — the kind with a Setup wizard, a Start menu entry, and a desktop
shortcut, so you (or anyone else on the team) can install it without ever
touching Command Prompt:

```
npm run dist
```

First time you run this, it downloads Electron's Windows build and a code-
signing helper tool (a few hundred MB total), so it needs internet access
and can take a few minutes. The finished installer lands in:

```
release\ETHIO ELECTRIC Setup <version>.exe
```

Double-click that to install MatchTag like any other Windows program. The
app icon (the EESC logo tile in `build\icon.ico`) is baked in
automatically — you don't need to do anything extra for that.

Once it's installed this way, running `npm start` from the project folder
still works too — that's for when you're actively changing the code and
want to test quickly without rebuilding the installer each time.

## Running the automated tests (optional)

The project has an automated test suite in `tests/` (it grows as features
land — the runner prints the current count) that exercises the tagging,
analytics, and export logic without ever opening the app window.

If you want to run it, install the test helper once (needs internet the
first time; it downloads a small "jsdom" library into a separate
`tests/.jsdom-scratch/` folder — deliberately kept out of the app's own
dependencies, so testing never requires downloading Electron):

```
npm run setup-tests
```

Then run the whole suite:

```
npm test
```

You want to see every suite GREEN (no FAIL lines — the summary line shows
`N/N suites GREEN`). If anything fails, the output names the failing script
and shows what it expected — that's the part worth pasting back if you're
reporting a problem.

## Project structure

```
matchtag-electron/
├── package.json       — app manifest, scripts, build config
├── build/
│   └── icon.ico        — app icon, used for the .exe, installer, and taskbar
└── src/
    ├── main.js          — Electron's backend: window creation, file dialogs
    ├── preload.js       — safely exposes file operations to the UI
    ├── index.html       — the interface layout
    ├── styles.css       — visual design
    ├── renderer.js      — the tagging UI logic (buttons, log, views)
    └── …one focused module per engine — tag-core, hotkey-engine,
        analytics, match-analysis, player-season (minutes), season-csv,
        season-report, shot-map, touchline-endlocation… full map in
        docs/REPOSITORY_STRUCTURE.md
```

`main.js` is the only file that touches your file system directly — the
video player, buttons, and event log all live in `renderer.js` and talk to
`main.js` only through the narrow set of functions defined in `preload.js`.
That's the Electron-recommended way to keep the app secure, and it also
means: if you want to add a new file operation later (e.g. auto-saving),
that's the file to extend.

## Known limits of v0.5.0 (by design, not bugs)

- No multi-angle video sync
- End points are capturable on the detail-panel pitch, the floating
  pitch dock, and the touchline pitch (D2 — the same Start/End mode chips
  and legend on all three surfaces); no ball-position timeline, no
  positional tracking
- Progressive Passes / Switches / Final-Third Entries are the MEASURED
  family over events carrying both a start and an end location — they
  never replace the analyst-judgment subtype counts (metric spec §1.3),
  and line-breaking passes are measured ONLY against the opponent line you
  RECORD per period in Match setup (0 = our goal line, 100 = their goal
  line): passes are compared with the line as recorded for the whole
  period — never with how it actually moved — and passes in periods
  without a recorded line stay unmeasured (the envelope says so)
- Press links are stored data, auto-filled at tagging: Press / Press Win /
  Recovery / Interception link to the most recent tagged Turnover in the
  same half within the session's auto-link window (Match setup → Tagging
  options; default 10s, 0 disables). The linked press metrics name their
  universe ("of presses linked to a tagged loss") and never guess at
  untagged losses; a link can be unlinked in the event's detail panel but
  never typed by hand
- Line breaks are recorded-reference data: enter the opponent's line depth
  per half (and extra time) in Match setup — the stored x-fraction is the
  ONLY reference; the line-break count is a count of our passes that
  crossed it (both points tagged), never a ratio, and passes with no
  recorded line for their period are counted in the envelope, never guessed
- Custom tags support single-digit shortcut keys (0–9)
- K1 hotkey tagging is OFF by default (F9 or the ⌨ Hotkeys button). While
  K1 is ON, the digit keys 1–0 no longer fire tags directly (they type the
  player number instead); opponent tagging stays on the detail panel; the
  Sub tag has no hotkey (an off/on pair is not a sequence) and interval
  tags start/finish without attributes
- No AI anywhere: every metric is a deterministic, hand-checkable count
  with a completeness envelope
