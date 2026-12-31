# Data-Quality Panel — V1.0 Specification (fresh-menu item 3, "data-quality panel")

**Document ID:** `PitchLog-DATA-QUALITY-PANEL-v1.0`
**Engine:** `src/data-quality.js` — UMD (`window.DataQualityEngine` in the
renderer, loaded AFTER `player-profile.js` and BEFORE `match-analysis.js`;
`module.exports` in Node). Surface: Season view — a new **Data quality**
section between the Shot map section and the export actions, rendered from
the SAME loaded `seasonMatches` list every other season section renders from.

## 1. What this stage delivers (and what it deliberately is not)

The app already computes each of the three data-quality facts, each in its
own corner: the shot map counts unlocated shots per team; the event-link
counter knows which stored press links are dangling; the line-break counter
knows which loaded matches have no recorded opponent line. But the analyst
asking *"what's missing from my data?"* has to visit three surfaces and read
them one at a time. V1 delivers the one view:

- a **Data quality** section in the Season view: one row per loaded match,
  three dimension cells — **unlocated shots** (shot/goal events with no
  usable location), **unlinked presses** (Press events whose stored
  `relatedEventId` does not resolve to an own-team Turnover in that session),
  and **unrecorded opponent lines** (the match's recorded-lines disclosure);
- a season **totals strip** (N unlocated shots · M unlinked presses · K of L
  matches without a recorded line), with the honest all-clean sentence when
  nothing is missing;
- every number is a **tally an existing engine already computed** — this
  stage is a PROJECTION, not a new computation, not a new metric, not an
  export and not a capture flow.

It is NOT a fix-it surface: the panel reports gaps, it never edits events,
links, lines or sessions. And it deliberately does NOT add a fourth
dimension: passes missing a point (`passesMissingAPoint`) stay in the match
analytics where they already render — the menu named three dimensions, and
the scope holds at three.

## 2. House laws (binding)

1. **One implementation — every count comes from the existing engines.**
   - Unlocated shots: `ShotMapEngine.computeShotMap(sessions)` — the panel
     groups the map's own dots by `dot.matchKey` and counts `!dot.located`
     per team (our / opponent / unattributed). Never a second shot
     classifier; a match with zero shot events has no dots and renders
     "no shots tagged" (never a recomputed zero).
   - Unlinked presses: `EventLink.computePressLinks(events)` per session —
     the read-side truth over the STORED `relatedEventId` (never re-derived,
     the spec prohibition 1). The panel surfaces `pressesLinked` /
     `pressesUnlinked` / `taggedLosses` verbatim; COUNTS ONLY, no ratios.
   - Unrecorded lines: `LineBreakEngine.computeLineBreaks(events,
     opponentLines)` per session — the panel reads the counter's
     `lines` disclosure (the live period → lineX copy) and the
     `passesNoLineForPeriod` tail. Strict line liveness is the engine's law
     (strings, null, NaN, Infinity, arrays are dead); the panel never
     re-judges liveness.
2. **Per-engine honesty (the K1 law), dimension by dimension.** Each of the
   three engines is injected read-only at module load; an absent engine
   nulls its dimension (`shots: null` / `presses: null` / `lines: null`)
   and the render emits the honest one-line absent note for that dimension
   — never zeros, never a silently hidden column. `LineBreakEngine` also
   returns null when its own `PassEndEngine` dependency is absent — that
   null IS the absent case for the lines dimension. If `DataQualityEngine`
   itself is absent, the renderer renders the honest engine-absent note in
   the section and the rest of the Season view is byte-identical (the
   established self-disabling law).
3. **Read-only.** Sessions, events, dots and engine outputs are never
   mutated; `computeDataQuality` holds no state. Deterministic: two runs
   produce deep-equal output; no clocks, no randomness, byte-identical
   re-renders.
4. **Honest data.** Unavailable is not zero: an absent engine is '—' with
   the note; a match with no shot events says "no shots tagged"; a match
   with no Press events says "no Press events tagged"; a match whose lines
   disclosure is empty says "not recorded" (and, when the counter is
   available, how many of our passes could not be measured because of it —
   a tally, never a coverage percentage). No percentage is derived anywhere
   in this panel except the recorded-lines display, which reuses the
   DM-2b convention (x-fraction → whole percentages, e.g. 0.66 → 66%).
5. **Session identity.** Rows follow the loaded order (the Season view's
   match-list convention). The row label is `date vs opponent` — the same
   reading as the shot map's match label (a presentation string, not a
   metric; `shot-map.js` does not export its helper, so the convention is
   restated here, never a second computation of a number).
6. **Escaping.** Every user-derived value interpolated into HTML (opponent
   names, dates, file paths) goes through the engine's escaper.
7. **No new styles dependencies beyond the app skin.** The section uses the
   app's existing class conventions plus a small `season-data-quality`
   block in `styles.css`; the render is app-skin HTML (not the
   self-contained report skin — this is an in-app view, not an export).

## 3. The model — `computeDataQuality(sessions)`

```
{
  engines: { shotMap: bool, eventLink: bool, lineBreak: bool },
  matches: [ // loaded order, one row per session
    {
      key: string,            // sourceFile string, the map's matchKey law
      label: string,          // 'date vs opponent' (the map's convention)
      shots: null | {
        tagged: number,      // shot+goal events that session (all teams)
        unlocated: { our: number, opponent: number, unattributed: number }
      },
      presses: null | {
        taggedLosses: number, pressesLinked: number, pressesUnlinked: number
      },
      lines: null | {
        recorded: { [period]: xFraction },  // live entries only (the disclosure)
        count: number,                        // live entries, 0 = none recorded
        unmeasuredPasses: number             // passesNoLineForPeriod tail
      }
    }
  ],
  totals: {
    matches: number,
    unlocatedShots: { our, opponent, unattributed, total },
    presses: { linked, unlinked },
    lines: { withoutRecorded: number }   // matches with count === 0 (engine permitting)
  }
}
```

`sessions` is the SAME array the Season view renders from (each entry at
least `{ sourceFile, matchInfo, events, squad, opponentLines }`). Empty or
non-array input → `matches: []`, totals all zero, `engines` still reported.
A null dimension (engine absent) is excluded from that dimension's totals
— an unknown is never summed as a zero; the totals strip then says the
dimension's engine is absent.

## 4. The render — `renderDataQualityPanel(model)`

App-skin HTML: one `.dq-match-row` per match (label + the three cells), a
`.dq-totals` strip, and per-absent-engine notes. Cells follow the
non-zero-part convention (a zero team split part is omitted, never shown
as a noisy zero); a clean cell renders the quiet clean word (all placed /
all linked / the recorded lines). No NaN, no `undefined`, no Markdown.
`model.matches.length === 0` → the honest empty note (the Season view's
own wording pattern).

## 5. Renderer hooks (and the caught wiring gap)

- **index.html**: the section header + `<div id="seasonDataQuality">`
  after the Shot map section, before `.modal-actions`; the script tag in
  the chain slot of §1 (the MS-W1 chain pin is AMENDED, NAMED + dated
  in-suite per the house law).
- **renderer.js**: `renderSeasonDataQuality()` — engine absent → the
  honest note; no matches → the honest empty note; else compute + render.
  Called wherever the season sections re-render: the Season view open, the
  add-matches handler, and the per-match remove handler.
- **The caught bug (fixed here, pinned at two surfaces):** the
  add-matches loader (`loaded.forEach(...)`) never carried
  `opponentLines` from the loaded file into the match entry, while the
  DM-2b export wiring reads `m.opponentLines` — so the season CSV's
  `line_breaking_passes` cells, the coach report's line-break line and the
  match-day report's line-break section could never populate from loaded
  files (the live-session analytics always worked). The loader now carries
  the file's `opponentLines` verbatim (absent → null; the counter degrades
  honestly on dead values — the §10.3 law). Pinned by the UI suite at
  BOTH surfaces: the panel's lines cell (which reads the same field) and
  the captured season player CSV export (the line-break cell for a
  breaking player is non-empty).
- **styles.css**: the quiet `.season-data-quality` block.

## 6. Tests (RED-first, the standing discipline)

- `tests/data-quality-check.js` — the module suite: per-dimension oracles
  against the REAL engines (the one-implementation law: the panel's
  numbers equal `computeShotMap` / `computePressLinks` / `computeLineBreaks`
  output); identity; totals; the honest zero/empty states; determinism;
  read-only inputs; hostile-name escaping; UMD attach + per-engine K1
  absence under jsdom; render structure (rows, notes, no NaN/undefined).
- `tests/data-quality-ui-check.js` — the UI suite over the REAL
  index.html: the chain slot pin; the section markup; the empty state;
  mixed-gap fixtures rendering per-match rows + totals; **the loader
  carry-through pin** (panel lines cell + the captured export CSV cell);
  K1 boots (module absent → the honest note, nothing crashes; line-break.js
  absent → the per-dimension note); remove-a-match re-render; hostile
  escaping + determinism.

## 7. Register + docs

One register row (DQ) + one worklog entry, same commit as the module and
hooks. README: the Season view bullet extended + the battery count. The
analyst guide gains the Data-quality panel paragraph. The NEXT clause
points at fresh-menu item 4 — the one-click session archive — under the
same "continue in order" delegation.
