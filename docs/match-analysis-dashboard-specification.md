# PitchLog — Match Analysis Dashboard Specification (V6)

**Status:** AUTHORITATIVE — V6.0. This document is the single build recipe for
Stage 4A (Match Analysis Dashboard) of the tagging app. It consolidates the
surviving architecture audit (worklog `STAGE4A-ARCHAUDIT-1`), the engine and
renderer contracts verified at this HEAD, and the corrective round that defined
the lost implementation's final state.

V1.1 amendment (review round): §13 dashboard section inventory added;
§1/§5/§6/§10 clarified.

V2.0 amendment: Stage 4B interactive filtering specified (§14); stage
boundary, §5, §6, §12, §13.3, §13.6, §10 updated. Covers Stage 4A
(implemented, closed) and Stage 4B (specified, pending implementation).

V3.0 amendment: Stage 4C print-ready coach report specified (§15); §1, §9,
§10, §12 updated; §13.3 cross-reference corrected. Covers Stage 4A
(implemented, closed), Stage 4B (implemented, closed), Stage 4C (specified,
pending implementation).

V4.0 amendment: Stage 5 sequence exploration specified (§16; §15.8 print
rules); §1, §10, §12, §13.8 updated; one stale §10 cross-reference
corrected. Covers Stages 4A/4B/4C (implemented, closed) and Stage 5
(specified, pending implementation).

V5.0 amendment: Stage 6 per-sequence transition attribution specified
(§16.10); §1, §10, §11, §12.13, §13.8, §16.2, §16.9 updated. The Stage 6
engine edit is the FIRST sanctioned change to `src/analytics.js` since the
engine freeze, scoped to the §16.10 attribution surface only. Covers
Stages 4A/4B/4C/5 (implemented, closed) and Stage 6 (specified, pending
implementation).

V6.0 amendment (M4, defect-fix): the §15.1 print-dialog pathway is
escalated to DEFECT by owner decision and replaced by the §17 Export-PDF
pathway (main-process printToPDF via the existing IPC conventions; save
dialog → PDF → system viewer = the preview). §15.1/§15.6 are superseded
for the button path only (§17.3); §15.2–§15.5, §15.7, §15.8 and the print
CSS are unchanged; the protected-file law is lifted ONLY by the scoped
§17.6 waiver, which expires at M4 close. Stage 5 REMAINS OPEN until M4
closes. Covers Stages 4A/4B/4C/5/6 (implemented, closed) and M4
(specified, pending builder implementation).

**Authority rule:** where any historical worklog note, review remark, or earlier
plan conflicts with this document, **this document wins**. Two known
supersessions are called out inline (§5 key-event seeking; §4 the ten-card set)
so future readers are not misled by the older notes.

**Baseline:** `main` @ `2c0748d6b3e597400f81ec9158ece0818d66b34e`. All line
numbers cited below were verified against this exact tree.

**Companion documents (normative where referenced):** `metric-specification.md`
(metric envelopes, P5 null-vs-zero, §12 determinism) and
`spatial-heatmap-specification.md` (SP-V rendering rules, §5.3 color scale,
§5.4 minimum-sample gate, §9 prohibitions).

---

## 1. Purpose & stage boundary

Stage 4A delivers the **Match Analysis Dashboard**: a dedicated, full-view,
**read-only analytical projection of the tagged match data** of the one
currently loaded session. It is the bridge from tagging to analysis — the
moment an analyst finishes (or pauses) tagging and wants to see the match as a
set of numbers and pitch pictures instead of a list of tags.

The dashboard is a **pure consumer** of the existing analytics engine. It
defines no metrics of its own. Every aggregate it renders comes from
`computeMatchAnalytics(session)` output; the only direct reads it makes of the
session are the raw event records behind the chronological key-event list
(§5), which is the app's own sanctioned event-list pathway.

**No schema change.** Stage 4A adds no fields, no tags, no qualifiers, no
event-taxonomy changes, no migration, no storage changes of any kind.

**Explicitly out of scope:**

- **Interactive filtering (Stage 4B) — IN SCOPE as of V2.0: view filtering
  only, per §14. Recomputation of aggregate metrics over filtered slices is
  NOT in scope (candidate for a later stage; requires engine work).**
- **Coach-ready print report (Stage 4C) — IN SCOPE as of V3.0: printing /
  PDF export of the open dashboard per §15. Explicitly OUT of scope: file
  bundles or new save channels (require protected-file IPC changes),
  self-contained HTML/email report files (would duplicate the dashboard's
  presentation layer), AI-generated narrative, and video/clip inclusion
  (served by the existing clip-playlist export).**
- **Stage 4C coach export — out of scope for 4A/4B; IN SCOPE as of V3.0
  limited to §15** — nothing in Stage 4A exports, prints, or formats
  for delivery.
- **Tactical sequence EXPLORATION (Stage 5) — IN SCOPE as of V4.0: the
  expandable per-sequence detail (event list, pitch path, open badge) per
  §16, including the static path diagram. Still OUT of scope: computed
  narrative text, AI interpretation, auto-derived (untagged) sequences,
  and sequence editing. (The V4.0 exclusion of per-sequence
  transition-linkage computation was superseded by V5.0 — see the Stage 6
  clause below.)**
- **Per-sequence transition ATTRIBUTION (Stage 6) — IN SCOPE as of V5.0:
  engine-computed per-sequence linkage counts per §16.10 (the metric
  spec §9.3 L(τ) family applied within the sequence grouping). OUT of
  scope: Negative-Transition linkage (a new construct — metric spec §9.2),
  Counterattack (§9.2, not computable), whole-match recomputation, and
  any module-side linkage computation (the module only displays engine
  values).**
- **Season-wide analytics** — one session at a time; no multi-match aggregation
  (this inherits spatial spec SP-H10).
- **AI** — no models, no predictions, no generated text.
- **Computer vision** — nothing reads the video pixels; the video is only ever
  seeked (§5).
- **New tagging schema** — §1 "no schema change" restated as a prohibition: if
  a dashboard need appears to require a schema change, that is a stop condition
  for Stage 4A, not an extension of it.

---

## 2. Architecture

One new module: **`src/match-analysis.js`**, a UMD module in the same style as
the app's other engine/report modules (`analytics.js`, `player-season.js`).

**Pure projection.** The module's exported entry point
(`renderAnalysis`) takes the host-injected context and returns/attaches
dashboard markup. It is a pure projection of `computeMatchAnalytics(session)`
output: given the same engine output and host, it produces the same markup. It
contains **no metric definitions** — adding a metric to the dashboard is a
spec change against `metric-specification.md` first, never a local formula.

**Host-API injection.** The renderer supplies everything environmental; the
module hard-codes nothing about the host:

- the **session snapshot** (§8 purity: a snapshot, never the live arrays), and
- the **host methods**:
  - `seekTo(time)` — the app's video seek pathway (renderer.js:1395);
  - `resolvePlayer(playerId)` — display-name resolution (§7);
  - `pitchMarkingsSvg()` — the single source of pitch markings markup
    (renderer.js:2643);
  - zone-line markup (`ZONE_LINES_SVG`, renderer.js:3931);
  - density ramp accessors (`DENSITY_FILLS`, renderer.js:3903; `densityStep`,
    renderer.js:3912).

The module must never read `window.*` globals of the renderer, never duplicate
a renderer constant, and never reach into the DOM outside the container it is
given. There is **never a second renderer**: pitch markings, zone lines, and
the density ramp exist once, in renderer.js, and enter the dashboard through
the host API.

**Renderer owns the chrome.** `renderer.js` owns opening and closing the
dashboard modal. The modal reuses the app's existing conventions exactly — the
`seasonModal` pattern (index.html:525–532): a `modal-overlay` div hidden with
`display:none`, the standard modal header with a title and a **Done** button,
closing on Done and on Escape.

**No new IPC.** `main.js` and `preload.js` are untouched; the dashboard is a
renderer-side projection only.

**No new dependencies.** No libraries, no npm additions, no build changes
(inherits spatial spec §9.4).

---

## 3. Pitch & spatial

**Shared canvas.** All pitch views in the app share one geometry: the
**700×450 viewBox** with normalized coordinates mapped as `x*700`, `y*450`
(renderer.js:2577, 2665, 3976). The dashboard uses the same. Nothing
dashboard-specific is invented here.

**Shared visuals via the host.** Zone lines, pitch markings, and the density
ramp all come from renderer.js's existing constants **via the host API**
(§2) — never a second copy, never a restyle. `DENSITY_FILLS` is the crimson
ramp on the `#14301b` pitch defined by spatial spec §5.3; `densityStep` is its
exact step algorithm.

**Grid.** The 3×3 grid is the engine's own: **thirds on x** (`ti`), **channels
on y** (`ci`), row-major cell index **`cells[ti*3+ci]`** (analytics.js:1195,
1205, 1223, 1243, 1248). The dashboard renders that grid; it never re-bins,
re-orients, or renames it (spatial spec §9.1).

**Minimum-sample gate.** The threshold is read from
**`A.spatial.params.minSampleForDensity`** — the engine constant
`MIN_SAMPLE_FOR_DENSITY = 6` (analytics.js:1098, wired into
`A.spatial.params` at :1408, exported at :1944). The dashboard **never
hard-codes 6**; it reads the param. Below threshold, a grid renders the **null
state with reason** (the spatial spec §5.4 pattern: pitch outline + grid lines
+ the "Insufficient located events …" message), **no fills, no printed
counts** — and the **numeric table still renders** for every grid, because the
table is counts, not a density claim.

**Color scale.** Per-grid **relative** scale: each grid's ramp is relative to
that grid's own busiest cell (spatial spec §5.3). Comparability across grids
is via printed numbers, not colors.

**Prohibitions** (inherited from spatial spec §9.5/§9.6, binding here): **no
KDE, no blur, no gradients, no video**. No smoothing or interpolation of any
kind; no overlays on video frames; the dashboard's pitch views never embed or
control video.

---

## 4. Key-event summary cards

The summary strip renders **exactly 10 cards**, in this order:

1. Goals
2. Shots
3. Chances
4. Crosses
5. Corners
6. Fouls
7. Yellow cards
8. Red cards
9. **Substitutions**
10. **Positive transitions**

Labels are sentence-case, matching the app's existing Analytics-tab rows
exactly — renderer.js:4437 `['Substitutions', …]` and :4451
`['Positive transitions', …]` are the precedents.

**Source — L1 envelopes only.** Every card's two numbers are read **only**
from `A.level1.team.{our,opponent}` envelopes, through `countOf`-guarded
reads: `envelope && typeof envelope.value === 'number' ? envelope.value : 0`.
The guard is defensive only — it is never a data-quality fork. The engine
guarantees the shape: `countEnv` (analytics.js:118–120) emits
`{ value, excluded }` where `value` is a counter initialized to 0 and only
ever incremented (analytics.js:424, 429, 452, 476), so **count envelopes are
always numeric — never null**. The ten fields (verified at :492–:523):
`goals`, `shots`, `chances`, `crosses`, `corners`, `fouls`, `yellowCards`,
`redCards`, `substitutions`, `positiveTransitions`.

**No combined "Cards" card.** Yellow and red are separate cards (7 and 8).
This is deliberate: the engine itself partitions them by subtype
(`countEnv(m.yellowCards, cardSubtypeEx)` / `countEnv(m.redCards, …)`,
analytics.js:502–503).

**Zero case.** A genuine count of zero renders a plain `0` — never "n/a",
never a dash, never null. Metric spec P5 (null ≠ zero) reserves null for
zero-denominator *ratios*; counts are always numbers, and zero is a real
count. Card format is `our · opponent`, so a scoreless, cardless, subless
match shows e.g. `0 · 0` on those cards.

> **Supersession note.** The pre-correction implementation carried 8 cards
> (no Substitutions / Positive transitions). This section supersedes that:
> the correct set is the 10 above. `KEY_COUNT_FIELDS` in the implementation
> must name exactly these ten envelope fields.

---

## 5. Chronological key events

The chronological list is built **from the raw session event list** — the
sanctioned pathway (the app's own event domain, not an engine derivative).
It renders one row per qualifying key event, in match order.

**Qualifying labels.** `KEY_EVENT_LABELS` — the module's qualifying-label
constant — is exactly the nine engine labels 'Goal', 'Shot', 'Chance', 'Cross',
'Corner', 'Foul', 'Card', 'Sub', 'Positive Transition' (analytics.js:61–63,
436–476). 'Card' is one list label feeding BOTH card classes 7 and 8 (the
yellow/red split happens in the engine envelopes), so nine labels map to ten
cards.

**Display labels.** A display map expands the terse tag labels for humans:

```text
'Sub' → 'Substitution'
```

**`'Positive Transition'` renders verbatim** (no expansion, no abbreviation).

**Sorting.** Sort a **copy** — the source session array is never reordered
(§8 purity). Canonical order is the app's own: `(time asc, id asc)`.

**Row attributes.** Each row carries `data-videotime` / `data-time`
attributes (the event's `videoTime` / `time`), preserving the seek inputs as
rendered data.

**Activation seeks.** Activating a row seeks the video:
`host.seekTo(ev.videoTime ?? ev.time)` — the video-time-first fallback
convention used by the app's event list (renderer.js:1395 is the seek
pathway). This is the corrective round's final behavior and **supersedes** the
architecture-audit-era note that key-event rows would stay read-only with
seeking deferred to Stage 4B. (The spatial §9.6 prohibition on seeking from
*spatial views* is untouched — the chronological list is not a spatial view;
zone cells in §3 views still never seek.)

**Never a metric.** The list's length is **never displayed as a metric**
anywhere on the dashboard (no "17 key events" counter card or caption).

**Filtered-list exception (V2.0).** While at least one list filter is active,
the list's filter bar renders exactly one status line, phrased exactly
'Showing N of M', where M is the unfiltered qualifying-row count and N the
filtered count. It is a view-state indicator, never a metric: it is rendered
only while a list filter is active, styled as filter-bar UI text, never as a
card or standalone number, and never summarized elsewhere. With no list filter
active the line is absent. The empty state distinguishes two cases: (1) no
filters active and no qualifying events — the existing enumeration message;
(2) filters active and zero matches — exactly 'No key events match the current
filters.' plus the filter bar's reset affordance.

**Empty state.** When no qualifying events exist, the empty state
**enumerates the classes** — it names the qualifying event labels (the
`KEY_EVENT_LABELS` set, in display form) so the analyst sees what would have
been listed, rather than a bare "no data".

---

## 6. Single-execution contract

**Per open (engine budget):** `computeMatchAnalytics(session)` runs exactly
once per dashboard open. `computeSpatialView(A, filters)` runs once for the
initial render, plus once per spatial-filter change during that same open.
Key-list filtering performs ZERO engine calls — it is a pure DOM projection
of the already-built model. The renderer retains the model, host, and
container for the LIFETIME OF ONE OPEN only (per-open working state, not a
cache); on close (Done or Escape) the retained state is discarded; every
open recomputes from the current snapshot. No module-level state survives a
modal open, a modal close, or a session switch — unchanged.

Both are computed in `renderAnalysis` — the single orchestration point — and
the results are **shared into** every consumer: `buildModel` receives them via
its `precomputed` parameter:

```text
buildModel(session, host, precomputed?)
```

`buildModel`'s own engine calls (computing `A` and the spatial view itself
when `precomputed` is absent) exist **only as fallbacks for direct/test
callers**. In the wired production path the parameter is always supplied, so a
full dashboard render never triggers a second engine pass.

---

## 7. Identity & resolution

**`playerId` is preserved verbatim end-to-end.** The dashboard never rekeys,
relabels, merges, or string-matches identities. All player-keyed structures
(id → name, id → row, id → grid) are keyed by the id alone.

**Names come from the single resolver chain:**

```text
host.resolvePlayer(playerId)
  → renderer.js resolveMatchdayPlayer (:620)
    → window.Roster.resolveMatchPlayer (roster.js — the R3-A authority)
```

This is the app's one resolver (match-roster overlay, then squad, then
opponent roster for `match_opp_*` ids). The dashboard creates **no second
resolver** and no name-normalization layer.

**No name-merging.** Two different ids never share a row, a card, or a table
cell, even if their display names coincide. "Unknown player" display for
unresolvable ids follows whatever the resolver chain returns — the dashboard
does not guess.

---

## 8. Interaction & safety rules

**No `.click()` on SVG — anywhere.** (The D2 regression: SVG elements in the
app's target environments do not expose `.click()`.) Programmatic activation
of zone cells goes through a shared activation function that both the pointer
path and the keyboard path call directly. This is law for every SVG surface
the dashboard renders.

**Zone-cell keyboard access.** Zone cells are keyboard-activable via
**Enter/Space**, implemented with **event delegation** on the container. The
handler calls `preventDefault()` and **must NOT call `stopPropagation()`**.

**Space propagation is accepted.** Because there is no `stopPropagation()`, a
Space keydown on a zone cell also reaches the app's global play/pause handler.
This is **accepted and identical to the existing Analytics tab** — documented
in §12, not to be "fixed" locally.

**Purity.** The session snapshot handed to the dashboard is **never mutated**
— not the event array (see §5 sort-a-copy), not event records, not metadata.
The dashboard is a read-only projection (spatial spec SP-H8's read-only rule,
applied stage-wide).

**Close paths.** Escape and Done both close the modal (the app-wide
convention; wiring in §9).

**No debug logging.** The module ships with zero `console.*` calls. Nothing
logs on open, render, seek, or close.

---

## 9. Files & wiring map

Four existing files change; two new test files join them in their milestone.
Protected files (`src/main.js`, `src/preload.js`, `src/roster.js`) and all
other engine modules (`analytics.js`, `player-season.js`, `recent-form.js`,
`season-csv.js`) are **untouched**.

**`src/index.html`** (+~33 lines):

- a **topbar button** in `topbar-actions` (the `btn`-class convention,
  index.html:55–67), opening the dashboard;
- the **modal shell** — `matchAnalysisModal` — reusing the existing
  overlay/header patterns (`modal-overlay`, `display:none`, header + Done
  button, per the seasonModal pattern at index.html:525–532);
- the **script tag** for `match-analysis.js`, placed **between
  `season-csv.js` and `renderer.js`** (index.html:659/660 — the module must
  load after the engine family but before the renderer that wires it).

**`src/renderer.js`** (net ~+88/−3):

- **4 element references** (open button, modal root, Done button, dashboard
  content container);
- `closeMatchAnalysisModal()` inserted in **BOTH** Escape branches — the
  focus-in-form branch (renderer.js:3496) and the focus-elsewhere branch
  (~:3507) — in both cases between `closeMatchdaySquadModal()` and
  `settleTagConfirm(false)`, matching the MS-W4 regex (below);
- the **snapshot builder** (the purity-preserving session copy of §8);
- the **host API** object (§2: seekTo, resolvePlayer, pitchMarkingsSvg,
  zone lines, density accessors);
- **open/close** functions;
- **2 listeners** (open button, Done button).

**`src/styles.css`** (pure append, ~+521 lines):

- only `ma-*` class rules appended; **no existing rule is edited or removed**;
- responsive breakpoints at **1500 / 1180 / 820 px** — targeting comfortable
  full-view use at 1920 / 1600 / 1366 desktop widths and graceful reflow
  below.

**`tests/matchday-squad-ui-check.js`** (+12/−3):

- **MS-W1**: the script-chain array gains `'match-analysis.js'` **between
  `'season-csv.js'` and `'renderer.js'`** (assertion at :318–319);
- **MS-W4**: the Escape-branch regex gains `closeMatchAnalysisModal()`
  **before `settleTagConfirm(false)`**, and the matched-branch count **stays
  `=== 2`** (assertion at :325–326);
- **nothing weakened or removed** — every other assertion in the suite stands
  unchanged, and the suite remains 86/86.

**Stage 4C (V3.0):** three files change, all renderer-side; no protected
file, no new file. `src/index.html`: the match-analysis modal header gains
the **Print / PDF** button (`btnPrintMatchAnalysis`, `btn btn-ghost`
styling, a `title` tooltip stating the contract) and the print-only header
element (`maPrintHeader`, §15.3). `src/renderer.js`: the print wiring
block — element refs, the guarded print function (§15.6), the
beforeprint/afterprint listeners (§15.7), print-header population at open
(§15.3) — lives in the Stage 4A wiring territory. `src/styles.css`: one
`@media print` block (§15.2/§15.5) plus the screen-only print-header rule.
No other file changes.

---

## 10. Test expectations

Two new suites (jsdom, the app's established harness pattern — boot the real
`index.html` + module chain with a stubbed `window.matchtag`):

**Model suite — `tests/match-analysis-model-check.js` — 101 assertions**,
sections `MA-M1..M11`. **MA-M11 is the corrective-round section: 18
assertions** covering, in order of importance:

- exactly-N-in / exactly-N-out aggregates (fixtures engineered so each count
  is unambiguous);
- **envelope-source proof** (card numbers equal the L1 envelope values, not
  recomputed event-list counts);
- the **10-card render** (count and order, §4);
- list rows / counts / order (§5);
- **seek inputs and rendered attributes** (`data-videotime`/`data-time`,
  `videoTime ?? time` fallback);
- the **zero case on both surfaces** (cards `0 · 0`; empty-state list).

**UI suite — `tests/match-analysis-ui-check.js` — 90 assertions**,
sections `MA-U1..U13`.

**Existing suite:** `tests/matchday-squad-ui-check.js` — **86/86** (its
current self-report at this HEAD; unchanged count after the §9 edits).

**Regression battery:** 37 suites → **38** after the model suite lands →
**39** after the UI suite lands (`scripts/run-tests.js` auto-discovers
`tests/*.js`).

**Fixtures:**

- a **base session** with **no `Sub` / `Positive Transition` events** (drives
  the zero/empty-state surfaces);
- an **oracle session** with **3 Substitutions (2 our + 1 opponent)** and
  **4 Positive Transitions (3 our + 1 opponent)**, **19 recovered events**,
  **17 key rows**, and seek values **240 / null→1350 fallback / 140** (one
  row with `videoTime: 240`; one row with `videoTime: null` exercising the
  `?? time` fallback to 1350; one row seeking to 140).

Model suite additionally gains section MA-M12 "Section inventory & sourcing"
— for EACH of §13.1, 13.4, 13.5, 13.7, 13.8, 13.9: the section renders for
the fixture session, and spot-checked displayed values equal the named engine
source (not recomputed locally). UI suite gains section-presence assertions
for every §13 section at the standard fixture boot. The 101/90 totals were
the lost implementation's; with MA-M12 and the UI presence checks the totals
grow — exact final totals are recorded in this §10 at completion of
Milestones 2 and 3 respectively. The battery path stays 37 → 38 → 39.

**M2 COMPLETION RECORD (model suite, rebuilt M2 round 2):**
`tests/match-analysis-model-check.js` = **108 assertions** — sections
`MA-M1..M12` with 12 / 7 / 6 / 6 / 7 / 8 / 10 / 5 / 6 / 8 / **18** / 14
assertions respectively, plus one suite-structural law check asserting that
MA-M11 emits exactly 18. MA-M12 (14 assertions) proves every
`L1_COUNT_ROWS` / `L2_DERIVED_ROWS` / `PLAYER_COLS` field real against the
engine envelopes (one wrong name FAILs) and carries the review-rider
exact-string RATIO pins: with a 3-pass fixture (2 successful, 1
unsuccessful) the team and player "Pass success" cells render exactly
`66.7%` — the engine's percentage envelope `{value: 66.7, num: 2, den: 3}`,
never the raw fraction — and the zero-denominator cell renders `n/a`
(metric spec P5). Verified at completion: 108/108 green; sensitivity demo
(sha-sealed module → ONE targeted ratio defect → 6 FAILs across MA-M6 and
MA-M12, the rider pins among them → byte-exact restore, sha-verified →
green); regression battery **38/38 suites** (37 → 38 as planned). Milestone
3 (UI suite) totals pending; the battery path to 39 is unchanged.

**M3 COMPLETION RECORD (UI suite, rebuilt Milestone 3):**
`tests/match-analysis-ui-check.js` = **77 assertions** — sections `MA-U1..U13`
with 6 / 5 / 6 / 4 / 5 / 8 / 5 / 9 / 3 / 4 / 3 / 8 / 11 assertions
respectively. The suite boots the real index.html + script chain
(match-analysis.js evaluated between the engine family and renderer.js) with
a stubbed `window.matchtag`, loads the §10 fixtures through the app's own
load pathway, and verifies the commit-A wiring end-to-end: the modal
mechanism with all three close paths (Done, Escape-elsewhere,
Escape-in-form); the 9-section §13 inventory in exact order; the §4 card
strip (keys, labels, envelope values); the 17-row chronological list with
the id tiebreak and `data-videotime`/`data-time`; end-to-end seeks through
the REAL host (video.currentTime = 240 / null→1350 fallback / 140 / 40);
REAL host provenance (pitch-outline markings, 4 an-zoneline lines, the
crimson DENSITY_FILLS ramp); the minimum-sample gate on both sides; shared
zone activation on the pointer and Enter paths; §12.1 Space propagation
asserted, not fixed (reaches window, preventDefault, the global play/pause
acts, and the zone toggles — both effects from one keydown); snapshot purity
by double-save byte comparison with zero autosave writes; the Analytics tab
preserved; per-open recompute across an oracle→base session switch;
empty-session rendering; and the §9 static wiring/CSS law (breakpoints
1500/1180/820, the ma-* vocabulary, base sentinels intact). Verified at
completion: 77/77 green; sensitivity demo (sha-sealed renderer.js → ONE
targeted wiring defect: host.seekTo as a no-op → exactly the four
end-to-end seek checks FAIL, 73/77 → byte-exact restore, sha-verified →
green); regression battery **39/39 suites** (38 → 39 as planned).

**Stage 4B (V2.0):** the EXISTING suites grow new sections — model suite
gains MA-M13 'engine filter preconditions' (pinning, via the engine directly,
the behaviors the module relies on: zero-result on a NON-EMPTY session → 1–2
zero grids + playerGrids [] + locatedShare null; player-filter overrides team
partition; player filter excludes Sub events and unattributed events; invalid
team value normalizes to '__all__'; grid id format
'grid:scope=…:partition=…'; filtered grid.events contain only matching
records), MA-M14 'key-list filtering' (predicate correctness per §14.7,
Showing N of M, both empty-state strings, D2-extension: filtering the list
leaves the cards byte-identical), MA-M15 'spatial re-filter re-render'
(single computeSpatialView per change, no computeMatchAnalytics re-run,
traces/dots respect filters, below-gate null state under filters,
byte-identical double re-render at unchanged filters). UI suite gains MA-U14
'filter controls + interactions' (both filter bars render; per-change
re-render of ONLY the affected section; reset affordances; controls at
'__all__' on every fresh open), MA-U15 'suppression + context stating' (state
control disabled + explanation when view.stateFilterSuppressed is truthy;
'filtered view' markers; active-filter summary; unattributed note), MA-U16
'purity under filtering' (session save payload byte-identical across filter
changes; zero autosave writes). Totals are recorded in this §10 at
completion. Battery remains 39 suites (no new files). Where the filter bars
add DOM inside existing sections, a minimal number of 4A assertions may be
UPDATED to preserve their pinned intent — every such change listed at
completion; nothing weakened. FIXTURE LAW: any fixture exercising the state
filter must carry complete scoreForAfter/scoreAgainstAfter goal chains (the
X1 suppression otherwise silently disables the filter).

**Stage 4B COMPLETION RECORD (M3).** Implemented per §14; verified at
completion. Model suite **139/139** (108 4A + 31 new: MA-M13 9 — engine-direct
pins, incl. sub-role-only player (§12.5) and the X1 suppression active-vs-
forced pair; MA-M14 12; MA-M15 10); UI suite **91/91** (77 4A + 14 new:
MA-U14 7 — including the §9-style filter-bar CSS law; MA-U15 3 — ENGINE PATH
WITH A VALID CHAIN, chosen over a doctored envelope: the oracle's intact 1–1
goal chain against a doctored manual score 2–1, a genuine engine X1 MISMATCH
(FIXTURE LAW satisfied by construction); MA-U16 4 — including the RED-FIRST
retention source pin: the renderAnalysis return retained as
`matchAnalysisModel`, assigned in `openMatchAnalysisModal`, nulled in
`closeMatchAnalysisModal`; both close paths — Done and both Escape branches —
funnel there). Matchday 86/86; battery **39/39** at every commit.

The pinned exact strings (tests pin them verbatim):

- Banner: `Spatial filters active — all other sections remain whole-match.`
- Suppression explanation: `Score state filtering unavailable (X1 reconciliation gate): the manual matchInfo score disagrees with the attributed goal chain. The effective score-state filter is All.`
- Unattributed note: `Unattributed events (no Us/Opponent attribution) are excluded from all spatial grids; there is no option to view them spatially.`
- Filtered-view suffix: ` (filtered view)` — appended to the insufficient-events message and the `max = N` line.
- Active-filter summary format: `Active filters: ` + the non-default values in bar order joined ` · ` (e.g. `Active filters: Team Us · Period 1H`).
- Period vocabulary ORDER LAW (pinned): distinct RAW `rec.period` values from `A.spatial` (located + unlocated), ordered by `Object.keys(A.level3.byPeriod)` (the engine's own canonical order) excluding `Non-play` (a bucket name — FORBIDDEN as a filter value) and `Unknown`; then every remaining value (including `Unknown` when present, and raw non-play periods such as `PRE_MATCH`/`HT`/`ET_HT`/`FT`) sorted alphabetically after it.

4A assertions updated (nothing weakened; pinned intent preserved): **M10.8**
— the key-events section children count `=== 2` → `=== 3` (title + the §14
filter bar, whose wrapper carries the status line, + the list; still NO
counter/metric element — the §5 never-a-metric law). No other 4A assertion
changed.

Sensitivity demos (both live, no git for perturbation/restore): A —
`listRowPeriod` comparing byPeriod bucket names (`Non-play`) for non-play
periods instead of RAW values → exactly MA-M14.5 red (138/139), byte-exact
restore, sha pair verified; B — the renderer discarding the renderAnalysis
return immediately (statement call, never retained) → exactly MA-U16c+U16d
red (89/91), byte-exact restore, sha pair verified.

**Stage 4C (V3.0):** UI suite gains section MA-U17 (7 assertions): (1) the
print button exists, is wired, and its handler calls a guarded
`window.print` (spy-stubbed in jsdom); (2) a synthetic beforeprint event
with the modal open adds the body print-mode class, and afterprint removes
it; (3) with the modal CLOSED, beforeprint does NOT add the class; (4)
static CSS pins: the `@media print` block exists, hides the pinned chrome
selectors, resets the modal to document flow with a white background, and
carries the §15.5 page-break/avoid rules; (5) the print header element
exists, is screen-hidden, is populated at open with the exact §15.3 line
for the fixture session (whole-match), and updates to the Active filters
form after a list filter change; (6) the button path and beforeprint path
share the same class toggle (source pin); (7) zero engine-call proof for
the print path (engine spies unchanged across a print invocation). Model
suite: NO changes. Battery remains 39 suites. Any 4A/4B assertion
mechanically invalidated (e.g., modal-header child counts) may be updated
ONLY to preserve pinned intent — listed at completion; nothing weakened.

**Stage 5 (V4.0):** model suite gains section MA-M16 (per-sequence
derivation: exact membership incl. a Possession interval and unsequenced
exclusions; canonical order; all-labels inclusion; open-badge truth from
matchClock.activeSequenceId; path model — normalized coordinates, 1-based
numbering in canonical order, located-only with the honest no-location
count; determinism; zero added engine calls at buildModel). UI suite gains
section MA-U18 (row click expands/closes the detail under the row; one open
at a time; detail rows seek through the REAL pathway; path SVG renders
numbered dots + polyline; 'Still open' badge shows for the open sequence;
mixed-team rows show per-event teams; §15.8 print-rule static pins; zero
engine calls across expansion). FIXTURE LAW: a sequence-rich fixture
covering — a 1-event sequence; an 'open' sequence (via
matchClock.activeSequenceId); a mixed-team sequence; a sequence containing
a Possession interval; unsequenced events outside all sequences. Battery
remains 39 suites. Any 4A/4B/4C assertion mechanically invalidated may be
updated ONLY to preserve pinned intent — listed at completion; nothing
weakened.

**Stage 5 COMPLETION RECORD (M3 round — module, styles, suites).**
Implemented per §16 in three commits; verified at completion.
`src/match-analysis.js` grows from 1795 lines (sha d55bae95…) to 2084
lines — NEW ANCHOR sha
8b9db18215ac3fbe88d200a25ad40b1ba3f5b90f9a092b9aff3142e92f23063c (commit
689948c, with the model suite); `src/styles.css` pure-append +194 lines
(detail + path screen rules, responsive mirrors of the §9 key-row
treatments, §15.8 print rules) (commit 8fd931b, with the UI suite).
`src/index.html` and `src/renderer.js` UNCHANGED — the §16.9 module-only
finding held. Model suite **151/151** (139 + 12 new: MA-M16 — derivation
exactness by exact sequenceId equality incl. the Possession interval and
unsequenced exclusions, with an engine eventCount cross-check; canonical
order with the t-tie id tiebreak; open-badge truth from
matchClock.activeSequenceId; path model — located-only, 1-based play-order
numbering (the unlocated interval keeps list position 2), normalized
x*700/y*450; degenerate 1-event all-unlocated path; determinism; purity
across build + expand/collapse; byte-identical Stage 4A render with no
detail open; zero added engine calls; hostile inputs). UI suite **108/108**
(98 + 10 new: MA-U18 — expand/close/switch directly beneath the row
through the REAL wiring; detail rows seek the REAL video element incl. the
ID-space case (an event id absent from the key-events list) and the
videoTime-null fallback; path SVG pins (shared 700×450 viewBox, polyline
points, numbered dots 1/3/4); the 'Still open' badge on the detail AND its
table row only while the open sequence's detail is open; mixed-team
per-event teams with the engine first-event team on the table row; §15.8
print-rule static pins; zero engine calls across expansion; purity —
save payload byte-identical, zero autosave writes). FIXTURE LAW satisfied:
the sequence-rich SEQ session covers a 1-event sequence, an open sequence
(via matchClock.activeSequenceId, preserved verbatim by the load pathway),
a mixed-team sequence, a sequence containing a Possession interval, and
unsequenced events outside all sequences. Sensitivity demo: the
sequenceId match perturbed from exact equality to prefix matching (first 5
chars) → exactly the six derivation-exactness pins FAIL (M16.1/2/3/5/6/7
— foreign events leak in); byte-exact restore, sha pair verified; 151/151
green again. 4A/4B/4C assertions updated: NONE (the sequences table
renders byte-identical with no detail open — M16.10 pins the byte-exact
restore). Battery **39/39 at every commit**. §13.8 harmonized in this
same docs commit: the stale V3-era 'no diagrams' clause reconciled with
§16.4's in-scope static path diagram (a module-side display, never engine
data).

**Stage 6 (V5.0):** NEW dedicated suite
`tests/sequence-attribution-tests.js` (RED-first; battery 39 → 40 —
`scripts/run-tests.js` auto-discovers it). Sections:
**SA-E** (engine semantics — attribution present on every row incl.
zero-transition sequences; intra-sequence only (a qualifying follow-up in
a DIFFERENT sequence within τ never links); τ boundary (Δt = 10s links,
10.5s does not; the 15s turnover family analog); period-crossing within
one sequence does not link; greedy-backward uniqueness (two follow-ups
after one transition → count 1); team rules (an opponent PT never counts;
our TO → opponent Shot counts, our TO → our Shot does not); no-sum law
(the §13.4 team-envelope numerators equal direct whole-match pair
counting — including cross-sequence pairs — and are ≥ the sum of
per-sequence counts); determinism; single engine pass (§6)).
**SA-M** (module — attribution passes through `buildSequenceDetailsModel`
with the always-present shape; the no-block rule (no our-PT/our-TO event
→ no attribution block); block content — four rows in the §13.4 label
convention with counts; τ read from the row params, never hardcoded;
purity; zero added engine calls).
**SA-U** (UI — the block renders in the detail iff the rule holds; exact
row labels; counts rendered as text; print CSS covers the block; zero
engine calls across expansion; save payload byte-identical).
**FIXTURE LAW:** a sequence with our PT → our Shot at Δt ≤ 10s (links);
the same sequence with a further Shot at Δt = 10.5s (does not link); a
qualifying Shot in ANOTHER sequence within τ of the PT (does not link —
the intra-sequence proof); a sequence with our TO → opponent Shot ≤ 15s
(links); a period-crossing PT → Shot pair inside one sequence (does not
link); a two-Shots-one-PT sequence (count 1); an opponent-PT-only
sequence (no block, model zeros); a zero-transition sequence (model
zeros, no block); an unsequenced PT → Shot pair (whole-match numerator
only, no attribution anywhere). Battery 39 → 40. Any 4A/4B/4C/5 assertion
mechanically invalidated may be updated ONLY to preserve pinned intent —
listed at completion; nothing weakened.

**Stage 6 COMPLETION RECORD (M3 build — engine + module + styles + suite,
one commit).** Implemented per §16.10 in a single build commit `cc847fb`
(the one-suite-file shape makes a split push carry a red suite, which the
gate blocks; RED evidence captured pre-build: 22 pass / 35 fail, every
failure the §16.10 surface, every pass an unchanged law). RED round
oracle corrections (mine, not the engine's): whole-match den 3 → 4 → 5 as
the fixture grew PT@200 (the isolated τ-boundary probe); E2.1's boundary
claim made load-bearing by the isolated pair (PT@200 → Shot@210.5, its
ONLY follow-up — invisible under A-set counting otherwise).
`src/analytics.js` 1946 → 1980 lines — NEW ANCHOR sha
1358cf507e60bbd18ef9f02ee933ec67690be96eec13d09ccf0d47456cc9c778
(attribution block construction `sequenceAttribution` :988, row-shape
addition `attribution:` :1041; `sequenceMetrics`/`linkedCount` semantics
otherwise untouched). `src/match-analysis.js` 2084 → 2151 lines — NEW
ANCHOR sha
2cdaffc7b223b1103207f1933494049344d4d097b0a083d86774d667db1df701
(`sequenceAttributionModel` :998, engine-rows third parameter :984,
attribution block markup :1790, `sequenceAttributionRow` :1813).
`src/styles.css` 3966 → 4017 lines (attribution screen rules + print
break-inside/ink laws). `src/index.html` and `src/renderer.js` UNCHANGED
— the §16.9 module-only finding held. Suite
`tests/sequence-attribution-tests.js` = **65 assertions, 65/65 green**
(SA-E 27 / SA-M 17 / SA-U 21 — incl. the whole-match and degenerate
laws), battery **40/40 at the build commit** (39 → 40 as planned). Sensitivity
demo (live): `TAU_SHOT` 10 → 15 → exactly the 9 τ-dependent pins FAIL
(E1.2, E2.1, E9.1, M2.2, M2.5, U2.2/3/4/6); byte-exact restore,
sha-verified, 65/65 green. 4A/4B/4C/5 assertions updated: NONE (the
sequences table renders byte-identical with no detail open; the
attribution block lives only inside the open detail).

---

## 11. Engine anchors (verified at `2c0748d6`)

Every anchor below was re-verified in the current tree before this document
was written. Cite these in tests and implementation comments.

| Anchor | Cited | Found (actual) | Status |
|---|---|---|---|
| `case 'Sub': m.substitutions++` | ~:452 | analytics.js **:452** | exact |
| `case 'Positive Transition': m.positiveTransitions++` | ~:476 | analytics.js **:476** | exact |
| `substitutions: countEnv(m.substitutions)` | ~:504 | analytics.js **:504** | exact |
| `positiveTransitions: countEnv(m.positiveTransitions)` | ~:523 | analytics.js **:523** | exact |
| `level1.team` wiring (`our`/`opponent`/`unattributed` envelopes) | ~:1647–1651 | analytics.js **:1646–1650** | match (±1) |
| `countEnv` (always-numeric `value`) | ~:118–120 | analytics.js **:118–120** | exact |
| `MIN_SAMPLE_FOR_DENSITY = 6` | — | analytics.js **:1098** (const), **:1408** (`params.minSampleForDensity`), **:1944** (export) | verified |
| `computeSpatialView(A, filters)` | — | analytics.js **:1429**; filters `{scope, team, period, state, sequence, player}` | verified |
| `computeMatchAnalytics(session)` | — | analytics.js **:1577** | verified |
| row-major `cells[ti*3+ci]` | — | analytics.js **:1195, 1205, 1223, 1243, 1248** | verified |
| count envelopes for all ten cards | — | analytics.js **:492–503, 504, 523** | verified |
| Label precedent `'Substitutions'` | ~:4445 | renderer.js **:4437** | drift −8, exists |
| Label precedent `'Positive transitions'` | ~:4459 | renderer.js **:4451** | drift −8, exists |
| `pitchMarkingsSvg` | — | renderer.js **:2643** | verified |
| `ZONE_LINES_SVG` | — | renderer.js **:3931** | verified |
| `DENSITY_FILLS` / `densityStep` | — | renderer.js **:3903 / :3912** | verified |
| `seekTo(time)` | — | renderer.js **:1395** | verified |
| `resolveMatchdayPlayer` → `Roster.resolveMatchPlayer` | — | renderer.js **:620–621** | verified |
| Escape branches (both) | — | renderer.js **:3496** and **~:3507** | verified |
| Script chain slots | — | index.html **:659** (season-csv.js) / **:660** (renderer.js) | verified |
| MS-W1 chain array | — | tests/matchday-squad-ui-check.js **:318–319** | verified |
| MS-W4 Escape regex (`count === 2`) | — | tests/matchday-squad-ui-check.js **:325–326** | verified |

Engine taxonomy cross-check (all real labels): `'Goal'`, `'Shot'`,
`'Chance'`, `'Cross'`, `'Corner'`, `'Foul'`, `'Card'`, `'Sub'`,
`'Positive Transition'` (analytics.js:61–63, 436–476).

**V5.0 (Stage 6) addendum:** the engine's first sanctioned change since
the freeze adds the §16.10 attribution surface inside `sequenceMetrics`
(A.sequences rows). New anchors (the attribution block construction, the
intra-sequence `linkedCount` reuse, the row-shape addition) are recorded
here at M3 completion, together with the new `src/analytics.js` and
`src/match-analysis.js` anchor shas; the table above remains verified
except where the completion record lists drift.

**V5.0 anchor additions (verified at build commit `cc847fb`):**
`sequenceAttribution` at analytics.js **:988**; `attribution:
sequenceAttribution(g.recs)` row addition at **:1041**; module
`sequenceAttributionModel` at match-analysis.js **:998**; the
engine-rows third parameter on `buildSequenceDetailsModel` at **:984**;
the `ma-seq-attribution` block markup at **:1790**;
`sequenceAttributionRow` at **:1813**. New anchor shas: analytics.js
`1358cf507e60bbd18ef9f02ee933ec67690be96eec13d09ccf0d47456cc9c778`
(1946 → 1980 lines), match-analysis.js
`2cdaffc7b223b1103207f1933494049344d4d097b0a083d86774d667db1df701`
(2084 → 2151 lines). Table drift: `sequenceMetrics` and `linkedCount`
function-head line numbers shift by the inserted block (+34 engine
lines); no listed anchor's CODE changed — all §11 table anchors remain
exact in semantics, and `tests/sequence-attribution-tests.js` pins them
behaviorally.

---

## 12. Accepted limitations (document, do not fix)

These are known, accepted behaviors of Stage 4A. They are **not** defects and
**must not** be "fixed" locally in the dashboard module:

1. **Space propagation.** A Space keydown on a dashboard zone cell reaches the
   global play/pause handler (because §8 forbids `stopPropagation`). Accepted:
   identical behavior to the existing Analytics tab.
2. **Shirt numbers.** The players table displays shirt numbers for players
   whose squad entries carry numeric numbers; no fallback invention for
   non-numeric or missing numbers.
3. **`.ma-card-our` / `.ma-trace-label` are used-but-unstyled.** The markup
   carries these class hooks and the stylesheet defines no rules for them.
   They exist for future stages; leaving them unstyled is deliberate.

12.4 Unattributed events are excluded from all spatial team grids (engine
semantics: team ∈ {our, opponent}); they appear in no grid and no option
exists to view them spatially — stated in one static note in the spatial
section, never 'fixed' with a pseudo-partition (that would be an engine
change).

12.5 A player filter excludes Sub events (SP records carry playerId null for
Subs) and unattributed events; players involved only via sub roles appear in
the dropdown yet yield a valid empty/below-gate grid.

12.6 The state filter is force-disabled by the engine under X1 MISMATCH; the
UI must surface this (disabled control + explanation), never filter silently.

12.7 Filtering never recomputes aggregate metrics — cards, team tables,
period tables, players, sequences remain whole-match under any filter; a
filtered spatial view must never be readable as recomputed statistics.

12.8 Print/PDF fidelity is manual-QA territory (jsdom cannot compute print
layout); the printed result is verified by the analyst printing from the
real app.

12.9 The PDF is produced by the operating system's print dialog (Save as
PDF destination) — PitchLog does not write PDF files itself.

12.10 Video/clips are never part of the printed report; the clip reel is a
separate existing export.

12.11 The 'Still open' badge is renderer/UI truth from the saved clock
state — the engine has no open/closed sequence concept.

12.12 The sequence path is a display of where play went — never a density
claim; the §3 min-sample gate governs only the spatial section's
fills/counts.

12.13 (SUPERSEDED BY V5.0 §16.10) The engine now computes per-sequence
transition-attribution counts inside `A.sequences` rows, with the τ values
declared in the row's params. The module displays these values and never
computes linkage itself; the whole-match §13.4 team table remains the
whole-match transition truth, and per-sequence counts never sum into it.
`containsTransition` / `withTransition` (label presence) are unchanged.

---

## 13. Dashboard section inventory (V1.1)

The Stage 4A constitution requires the dashboard to cover seven areas: match
header, team summary, team performance, period analysis, spatial analysis,
player analysis, key events. V1 specified spatial (§3) and key events (§4–§5).
This section inventories the remaining sections. All are engine-sourced
projections under the same laws as the rest of this document (§2 purity, §6
single-execution, no invented metrics, null ≠ zero per metric spec P5).

Section order below is now authoritative (the lost implementation's exact
order is unrecoverable):

13.1 Match header — source: session metadata + A.matchSummary. Content:
competition/opponent/date context, teams, final score, match state. Nothing
computed locally.

13.2 Key-event summary cards — §4.

13.3 Chronological key events — §5. List filtering (class/team/period) per
§14.7.

13.4 Team summary & performance — source: A.level1.team.{our,opponent} AND the
A.level2 team structures (the same envelopes the app's Analytics tab reads).
Content: the engine's team-level aggregates exactly as exposed (possession
tagging, outcomes, score-state, transitions). Count cells are numeric with
plain 0 allowed; ratio cells follow metric spec P5 — a null ratio renders as
not-applicable per the metric spec's rendering rule, never as 0.

13.5 Period analysis — source: A.level3.byPeriod and A.level3.byMinuteBin.
Content: per-period and per-minute-bin breakdowns exactly as the engine
exposes them (periods include 1H, HT, 2H, FT, ET1, ET_HT, ET2 where present).
No re-binning, no re-aggregation.

13.6 Spatial analysis — §3. Interactive filtering per §14; filter bar per
§14.2.

13.7 Player analysis — source: A.players.list, keyed by playerId (§7).
Content: per-player counts and ratios as the engine exposes them. Framing is
counts + ratios — no per-90, no physical or derived metrics. Shirt-number
display limitation per §12.2.

13.8 Sequences — source: A.sequences, rendered as the engine's sequence
list. The table is the engine data surface; the expandable per-sequence
detail (event list, pitch path with its static diagram, open badge) per
§16 is Stage 5 module-side display, never engine data — with ONE V5.0
exception: the per-sequence transition-attribution counts (§16.10) are
engine-computed inside the A.sequences rows and merely displayed by the
module. No narratives, no sequence editing (§1, §16.9).

13.9 Protocol notes — source: A.protocol.notes, rendered read-only.

13.10 Section-sourcing law: every value in §13.1–13.9 comes from the named
engine structure or session metadata. If a desired display value has no engine
source, that is a metric-spec change request — never a local formula (§2).

---

## 14. Stage 4B — Interactive filtering (V2.0)

14.1 SURFACES. Spatial section: a filter bar (top of section) with six
dropdowns — Scope, Team, Period, Score state, Sequence, Player — plus a Reset
button. Key-events section: a filter bar with three dropdowns — Class, Team,
Period — plus Reset. No other section gains controls. While any spatial filter
is non-default, the spatial section shows an active-filter summary line (the
chosen values, human-readable) and an active-filter banner is the ONLY
indication that other sections remain whole-match (text pinned at
implementation, recorded in §10).

14.2 FILTER STATE. Defaults '__all__' (list: no filter). State is per-open
only: every fresh open starts at defaults (consistent with §6); Reset in a
bar restores that bar's defaults and re-renders only that section. Filter
changes apply immediately (no Apply button).

14.3 VOCABULARIES (single sources of truth). scope: event labels present in
the session, canonical order first then sorted customs; team: fixed
'our'/'opponent' (display 'Us'/'Opponent'); period: distinct RAW rec.period
values from A.spatial records (located + unlocated), ordered by the engine's
canonical period order with unknown/extra values after ('Unknown' included
when present) — byPeriod bucket names (incl. 'Non-play') are FORBIDDEN as
filter values; state: fixed WINNING/DRAW/LOSING; sequence:
view.sequenceOptions; player: A.players.list ids (display via the existing
resolver chain). List Class dropdown: the nine qualifying labels in display
form, filtering on the raw label; list Team: All/Us/Opponent (team-null rows
visible only under All); list Period: the SAME vocabulary source as spatial
period, with row.event.period undefined mapped to 'Unknown'.

14.4 SEMANTICS (engine-truth, pinned by MA-M13). Filters are conjunctions.
Grid structure: player filter → one grid 'player:<pid>'; team filter → one
grid; otherwise the Us+Opponent pair; player overrides team. Every grid's
.events contains ONLY filtered located records — dots and zone-cell traces
are filter-correct automatically and MUST be tested as such. Zero-result →
normal structure with zero counts, locatedShare null → 'n/a' (P5), never 0.

14.5 STATE SUPPRESSION UI. Read view.stateFilterSuppressed on every render.
When truthy: the Score state control renders DISABLED with a visible
explanation naming the X1 reconciliation gate, and the effective filter is
'__all__'. Never silent. Never re-enable while suppressed.

14.6 CONTEXT STATING (SP-H7). Grid heads already state scope+partition —
unchanged. When spatial filters are non-default: the insufficient-events
message and the 'max = N' line each gain a ' (filtered view)' suffix, and the
section carries the one static unattributed note (12.4). The minimum-sample
gate evaluates per filtered grid exactly as in Stage 4A (below-gate → null
state, numeric table still renders).

14.7 LIST FILTERING (§14.8 merged here). List filters are module-side
predicates on row fields: label equality; team equality; period via
row.event.period (undefined → 'Unknown'). Filtering re-renders ONLY the
key-events section innerHTML from the retained model; row order (time asc,
id asc), row markup, and seek behavior of visible rows are IDENTICAL to
Stage 4A; zero engine calls; the D2 law extends — filtering the list never
changes the cards or any other section.

14.8 MODULE API. The module gains ONE new exported re-render entry point
(name at implementation, e.g. updateFilters) with the contract: given the
root element, the per-open model, the host, and new filter sets, it (a) runs
computeSpatialView(model.analytics, spatialFilters) — the ONLY engine call,
(b) updates the model's spatial view in place, (c) re-renders ONLY the
spatial and key-events section DOM, (d) preserves the §8 delegation
(listeners live on the root element and MUST NOT be re-attached), (e)
performs no other engine work, no mutation of A, and returns nothing the
renderer needs to retain beyond the model it already holds. renderAnalysis
signature and behavior are UNCHANGED (its returned model is now RETAINED by
the renderer for the open's lifetime and discarded on close — a small
renderer wiring change: retain on open, null on Done/Escape; the wiring
block remains confined to the Stage 4A block's territory).

14.9 INHERITED CONSTRAINTS. All §2/§3/§5/§8 laws bind unchanged: purity (no
mutation of session or A — filter changes included in purity tests), no
.click(), delegation-only keyboard access, no seek from spatial views, no
new dependencies, no engine changes, protected files untouched.
Determinism: with unchanged filters and data, a re-render is byte-identical.

---

## 15. Stage 4C — Print-ready coach report (V3.0)

The M1 export-surface audit established the ground truth this section is
built on: the renderer is sandboxed behind the matchtag IPC allowlist; the
only multi-file write precedent writes exactly two fixed names; any N-file
bundle or new save channel requires modifying `src/main.js` /
`src/preload.js` — protected files; no zip/ffmpeg capability exists; every
summary source is already exposed by the frozen engine; the dashboard model
is retained per-open. Reviewer ruling: Stage 4C is a **print-ready coach
report** — print/PDF of the OPEN dashboard — NOT a file bundle.

15.1 TRIGGERS. A "Print / PDF" button is added to the match-analysis modal
header (id `btnPrintMatchAnalysis`). Clicking it invokes `window.print()` —
nothing else: no IPC, no main/preload involvement, no new dialog. While the
dashboard modal is OPEN, the browser/Electron Ctrl+P path receives the same
treatment via beforeprint/afterprint listeners (15.7). When the modal is
closed, printing behavior of the app is NOT intercepted or restyled.

15.2 PRINT DOCUMENT LAW. When the dashboard modal is open and printing
occurs, the printed page contains ONLY: the print header (15.3) and the
dashboard content (the `#matchAnalysisContent` subtree, all nine §13
sections in their authoritative order). Hidden in print: the app chrome
(topbar, video pane and transport bar, tag panel, events panel, splitter,
scrollbars) and the modal's own buttons (Done, Print/PDF). The modal must
print as a normal document flow (not an overlay): static position, full
page width, WHITE page background with dark ink-friendly text (the dark app
theme is screen-only). The spatial density fills (inline crimson rgba
styles) print as-is — cell text remains the primary information per SP law.

15.3 PRINT HEADER. A print-only element inside the modal (id
`maPrintHeader`, screen `display:none`) carries exactly one line, populated
at every dashboard open by the renderer from the session snapshot:
'PitchLog coach report — <competition> · <date> · vs <opponent> · <score> ·
<filters note>' where <score> is the same chain score the dashboard header
shows and <filters note> is 'Active filters: <summary>' when any spatial or
list filter is active (the same human-readable summary format as §14) or
'Whole-match view' otherwise. The header is never visible in the app UI.

15.4 HONESTY. The printout is exactly what the open dashboard shows:
filtered list rows and the active-filter banner print as displayed;
aggregates remain whole-match per §12.7; ZERO engine calls are made by any
print path (the print uses the already-rendered DOM; no recomputation, no
rebuild).

15.5 PAGINATION. @media print laws: page-break-before between the team,
periods, spatial, players, and sequences sections (the header, cards, and
key-events may flow together on page 1); table rows and cards must not
split across pages (break-inside: avoid); the cards strip wraps; tables
print at readable size with borders.

15.6 CONSTRAINTS. No IPC. No new dependencies. No changes to
`src/main.js` / `src/preload.js` (protected). No changes to
`src/match-analysis.js` (sha frozen). No new on-disk format — the export
data dictionary is untouched (a printout is not a file PitchLog writes).
`window.print()` is invoked through a guard so jsdom harnesses (where print
may warn) never crash: the UI suite stubs it.

15.7 BEFOREPRINT/AFTERPRINT. The renderer adds window beforeprint /
afterprint listeners: on beforeprint, if the dashboard modal is open, a
body-level print-mode class is added (activating 15.2/15.5 CSS) and the
print header is refreshed; on afterprint the class is removed. The button
path applies the same class synchronously around `window.print()`. Both
paths share one implementation.

15.8 PATH PRINT RULES. The sequence path SVG prints ink-friendly: white
background, dark polyline and order numbers, team dot colors adapted per
the existing ma-grid-svg print pattern (dark-theme strokes flip,
crimson-family fills untouched), and break-inside: avoid on the path wrap.
Real print fidelity remains §12.8 manual-QA territory.

---

## 16. Stage 5 — Sequence exploration (V4.0)

The M1 tactical-sequences audit established the ground truth this section
is built on (all OBSERVED-verified): sequences are analyst-tagged via
`matchClock.activeSequenceId` (the renderer stamps events with the active
sequence id at creation — renderer.js:2390); events carry sequenceId
verbatim everywhere; A.sequences rows are aggregates with NO event lists;
per-sequence spatial works via the existing §14 filter, and the module
draws event dots regardless of the minimum-sample gate (dots are display;
density is the gated claim); `matchClock.activeSequenceId` is present in
the renderer's per-open snapshot, survives save/load, and is ignored by
the engine. Reviewer ruling: Stage 5 is **sequence exploration** — the
expandable per-sequence detail specified below — NOT narratives, AI
interpretation, auto-derived sequences, or sequence editing.

16.1 SURFACE & TRIGGERS. Clicking a sequences-table row
(`tr[data-sequence-id]`) toggles an in-section detail directly beneath that
row — the module's own in-section activation pattern (the §8 zone-trace
precedent). Exactly one detail open at a time; re-click closes; clicking
another row switches. No new modal, no renderer changes, no index.html
changes.

16.2 DERIVATION LAW. Per-sequence event lists are derived module-side in
`buildModel` from raw `session.events` (the §5 sanctioned pathway), by
exact sequenceId equality, ordered by the canonical (time asc, id asc).
The list includes ALL events carrying the sequenceId — every label,
including Possession intervals — NOT restricted to the nine key-event
labels. Zero added engine calls; A.sequences remains the source of the
table rows (§13.8). V5.0: the engine freeze is lifted ONLY for the §16.10
attribution surface (the first sanctioned `analytics.js` change since the
freeze); the event-list derivation itself stays module-side with zero
added engine calls.

16.3 DETAIL CONTENT. (a) Event rows in the existing key-row style: order
number (1-based), time, display label (via DISPLAY_LABELS), per-event team,
player text via the host resolver, and seek-on-activation through the
existing keyRowActivate pathway (`videoTime ?? time`). (b) The pitch path
per 16.4. (c) The open badge per 16.6.

16.4 PATH LAW. One SVG per open detail on the shared 700×450 viewBox with
normalized coordinates (`x*700`, `y*450`): located events drawn as numbered
dots (1-based, canonical order) connected by a polyline in order; dot
classes reuse the existing team dot conventions. Events without pitch
location are omitted from the path but remain in the list, and the detail
states the honest count (e.g. '2 of 5 events had no pitch location'). The
path is DISPLAY ONLY: no click/seek on dots or the line; no density fills;
the §3 minimum-sample gate does NOT apply here — the gate governs the
spatial section's density claims only (this is a map of where play went,
not a density claim).

16.5 MIXED-TEAM LAW. Per-event team is displayed per row; the
sequences-table row's team remains the engine's own first-event team
(unchanged). No new aggregate; no team-switch handling.

16.6 OPEN-SEQUENCE BADGE. Sourced from
`session.matchClock.activeSequenceId` (already present in the renderer's
per-open snapshot — a read; the audit verified it survives save/load and
that the engine ignores it): if the detail's sequenceId equals it, the
detail and its table row carry a visible 'Still open' marker. UI truth
only — never an engine field.

16.7 INTERACTION & SAFETY. All new interactivity rides the existing §8
root delegation (never re-attached); §14 filter behaviors and zone/trace
behaviors untouched; purity — the derivation never mutates session or A;
determinism — an identical session produces an identical detail.

16.8 PRINT. An expanded detail prints as part of the sequences section
(§15.5 break-inside laws extend to detail rows); the path SVG follows the
new §15.8 print rules.

16.9 CONSTRAINTS (V5.0). Engine changes are sanctioned ONLY for the
§16.10 attribution surface inside `sequenceMetrics`; no other engine
change. No MODULE-side linkage computation — the module renders engine
attribution values only. No sequence editing; no narratives; no AI; no
auto-derived sequences. `src/index.html` and `src/renderer.js` are
expected UNCHANGED in the Stage 6 build — if implementation concludes
otherwise: STOP and report.

16.10 PER-SEQUENCE TRANSITION ATTRIBUTION (V5.0 — Stage 6).

- **Engine surface.** Each `A.sequences` row gains
  `attribution: { ptToShot, ptToChance, ptToGoal, toToOpponentShotOrChance,
  params: { tauShot: TAU_SHOT, tauTurnover: TAU_TURNOVER } }` — present on
  EVERY row (including zero-transition sequences); counts are integers
  ≥ 0; a real zero is a real zero (no null case).
- **Semantics.** The metric spec §9.3 L(τ) rule applied INTRA-sequence:
  for each linked pair BOTH events carry the sequence's `sequenceId`.
  `ptTo*`: our `Positive Transition` linked to our `Shot` / `Chance` /
  `Goal`, same period, Δt ∈ (0, TAU_SHOT]; `toToOpponentShotOrChance`: our
  `Turnover` linked to an opponent `Shot`/`Chance`, same period, Δt ∈
  (0, TAU_TURNOVER]. Linkage reuses the `linkedCount` greedy-backward rule
  verbatim (each follow-up links to the nearest preceding qualifying
  transition); the count is the number of LINKED TRANSITION EVENTS —
  identical numerator semantics to the whole-match family.
- **No-sum law.** The counts are subsets of the §13.4 whole-match
  numerators; they never sum into any Level 1/2 metric, and the §13.4
  table's values are unchanged by Stage 6 (pinned by test).
- **Counts, not ratios.** Per-sequence values are counts of linked
  transitions; the sequence's own event list is the denominator context;
  no percentage is computed per sequence.
- **Display.** One attribution block in the §16.3 detail, shown ONLY when
  the sequence contains at least one `Positive Transition` or `Turnover`
  event of team `our` (the family's team predicate); rows reuse the §13.4
  label convention ('Positive Transition → Shot (≤10s)', …). A sequence
  with no such events renders NO attribution block (never a zeroed
  block).
- **Boundary.** Exactly the four relationships — no Negative-Transition
  linkage (metric spec §9.2), no Counterattack, no whole-match
  recomputation, no module-side linkage.
- **Print.** The attribution block prints as part of the detail (§15.5
  break-inside laws extend to it).

---

## 17. M4 — Export-PDF pathway (V6.0)

The 2026-12-04 owner QA escalated the §15.1 print-dialog pathway from
accepted limitation to DEFECT: the Windows GDI dialog the button opens
offers no preview ("This app doesn't support print preview" — owner
screenshot, worklog 2026-12-03/04) and no output control. Reviewer ruling:
M4 is a **defect-fix build order** — the coach's primary artifact is a
saved, shareable PDF honoring the exact §15 print document law — and
Stage 5 (§16) REMAINS OPEN until M4 closes. Per the 2026-12-03 division of
labor, the build is executed by the owner's builder agent against THIS
section, gate-reviewed by the architect, then owner QA'd.

17.1 DECISION. The button pathway is replaced by a main-process
`printToPDF` export: save dialog → PDF written to the chosen path → opened
in the system viewer (the viewer IS the preview). The §15 print CSS, the
§15.3 print header, the §15.7 beforeprint/afterprint Ctrl+P pathway, and
the shared toggle `setMatchAnalysisPrintMode` are reused VERBATIM — the
export path toggles the same class explicitly across the async round-trip.
`styles.css` is NOT touched; no new dependencies; `package.json` untouched.

17.2 WIRING CONTRACT (exact anchors).

- `src/preload.js` — inside the existing `matchtag` bridge, add exactly:
  `exportDashboardPdf: (payload) => ipcRenderer.invoke('file:exportDashboardPdf', payload)`
  with payload `{ suggestedName: string }`. Nothing else in preload
  changes.
- `src/main.js` — (a) add `shell` to the line-1 electron destructure;
  (b) generalize the R2-A sanitizer: `sanitizeCsvDefaultName(name, fallback)`
  gains an optional second argument (current behavior when absent —
  existing call sites untouched); (c) one new handler modeled on
  `file:exportCsv` (main.js:512):
  `ipcMain.handle('file:exportDashboardPdf', ...)` — `showSaveDialog` with
  `{ filters: [{ name: 'PDF', extensions: ['pdf'] }], defaultPath: the
  fallback-sanitized suggestedName }`; canceled ⇒ `{ ok: false,
  canceled: true }`; otherwise
  `await event.sender.printToPDF({ printBackground: true, pageSize: 'A4',
  margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 } })`
  (displayHeaderFooter stays FALSE — the §15.3 print header is the
  document header; no browser URL/date stamps); write via `fs.promises`;
  `shell.openPath(filePath)`; return `{ ok: true, filePath }`. Failures
  follow the exportCsv error convention
  (`dialog.showErrorBox('Export failed', ...)` + `{ ok: false }`).
- `src/renderer.js` — the print section ONLY (between the
  `MA_PRINT_BODY_CLASS` definition and the afterprint listener block):
  `printMatchAnalysis()` is REPLACED by `exportMatchAnalysisPdf()`:
  open-modal guard; bridge guard (§17.4); `refreshMatchAnalysisPrintHeader()`;
  a suggested-name composer built from the SAME mi/S source fields the
  §15.3 header uses ('PitchLog <competition> <date> vs <opponent>', empty
  fields skipped, ALWAYS non-empty — main-side sanitization is the second
  line of defense per R2-A); `setMatchAnalysisPrintMode(true)` →
  `await window.matchtag.exportDashboardPdf(...)` → `finally` removes the
  class; the button is disabled (re-enabled in the finally) across the
  round-trip — no double-invoke. Cancel and error results render no
  renderer-side error UI (main owns the error box). While the round-trip
  is in flight the open dashboard visibly shows the print layout —
  intentional feedback.
- `src/index.html` — line 582 ONLY: label 'Print / PDF' → 'Export PDF';
  tooltip rewritten to the export contract ("Writes a PDF of the open
  dashboard — exactly what is shown, filters included, aggregates
  whole-match — via a save dialog, then opens it. Layout identical to
  print."). Element id unchanged.

17.3 SUPERSESSIONS & INVARIANTS. §15.1 (button → window.print, no IPC) and
§15.6 (no IPC; protected main/preload) are SUPERSEDED for the button
pathway by this section — the renderer keeps ZERO `window.print` call
sites (Ctrl+P needs none), and the protected-file law is lifted ONLY by
the §17.6 waiver. §15.2–§15.5, §15.7, §15.8 are UNCHANGED and remain in
force: printToPDF renders print-media CSS, so the @media print laws apply
as-is; §15.4 honesty carries over — the export uses the already-rendered
DOM and the retained model, zero engine calls.

17.4 GUARD LAW (successor to §15.6's jsdom guard). The export handler
invokes the bridge through a guard: if `window.matchtag` is absent or
`exportDashboardPdf` is not a function, the click is a no-op — jsdom
harnesses never crash; the UI suite spy-stubs the bridge.

17.5 TEST EXPECTATIONS (suite `tests/match-analysis-ui-check.js`).

- Rewritten IN PLACE (same pin ids, sanctioned by this section):
  - **MA-U17a** → the modal header button (btn btn-ghost) is wired to
    `exportMatchAnalysisPdf`; with a spy bridge resolving `{ ok: true }` a
    click makes EXACTLY one bridge call; with no bridge a click does not
    crash.
  - **MA-U17f** → the source pin retargets: `exportMatchAnalysisPdf` and
    the beforeprint listener both call `setMatchAnalysisPrintMode` (the
    §15.7 sharing law is unchanged).
- New pins (appended; RED-FIRST — they must fail against the pre-build
  tree, evidence in the commit body):
  - **MA-U19a** — the button reads exactly 'Export PDF' with the §17.2
    tooltip contract, and the renderer print section contains NO
    `window.print` call site.
  - **MA-U19b** — happy path (spy bridge resolves `{ ok: true }`):
    `ma-printing` is ON at invoke time (the spy observes the body class
    synchronously), the payload carries a non-empty `suggestedName`
    string, the class is OFF after resolution, and the button is disabled
    at invoke time and re-enabled after.
  - **MA-U19c** — cancel path (`{ ok: false, canceled: true }`): class
    removed, button re-enabled, no thrown error.
  - **MA-U19d** — rejection path: the bridge rejects; the class is still
    removed (finally), the button re-enabled, and the rejection does not
    escape the handler.
  - **MA-U19e** — with the modal CLOSED, a click performs zero bridge
    calls (open-modal guard + §17.4).
  - **MA-U19f** — the suggested name is composed from the §15.3 source
    fields (competition/date/opponent present ⇒ contained in the string;
    all empty ⇒ still non-empty).
- **MA-U17b/c/d/e/g must pass UNMODIFIED** (beforeprint path, closed-modal
  law, static CSS pins, header law, zero-engine-calls law). If any of them
  fails against the built tree, the build is WRONG — do not edit these
  pins to make them pass.

17.6 WAIVER (scoped; expires when M4 closes). The builder agent MAY touch,
and may touch ONLY:
- `src/preload.js` — the one bridge method;
- `src/main.js` — the line-1 destructure, the sanitizer fallback argument,
  and the one new handler;
- `src/renderer.js` — the print section between the `MA_PRINT_BODY_CLASS`
  definition and the afterprint listener block;
- `src/index.html` — line 582 (the print button);
- `tests/match-analysis-ui-check.js` — the MA-U17a/U17f rewrites and the
  MA-U19a–f additions.
Everything else — `analytics.js`, `match-analysis.js`, `styles.css`,
`package.json`, every other suite, all docs — is FROZEN for M4. A gate
review that finds drift outside this allowlist FAILS the build.

17.7 BUILD ORDER & PROTOCOL. ONE commit (wiring + pins together — the
one-suite-file shape and the PUSH-GATE make a split push impossible); the
commit body carries the pre-build RED evidence; the architect runs the
independent gate review (spec conformance, waiver scope, battery); then
owner QA (17.8); then the worklog close record — Stage 5 closes WITH M4.

17.8 OWNER QA (M4 acceptance). (1) The button reads 'Export PDF'; clicking
opens a save dialog with the sanitized suggested name. (2) Saving writes
the PDF and opens it in the system viewer. (3) The PDF is white with the
§15.3 header line, all nine §13 sections, and no browser URL/date stamps;
with filters active the honesty laws hold (§15.4). (4) An expanded
sequence detail with transitions prints its §16.10 attribution block —
white, not split across pages (§15.5/§16.8). (5) Cancel: dashboard
unchanged, no error box, no stranded print-mode class, no file written.
(6) Ctrl+P with the dashboard open still yields the print-layout document
(§15.7; the no-preview dialog there is known and accepted — the button
path no longer uses it). (7) Pagination sanity: the sequences section
starts on a fresh page; no table row splits.

---

*End of specification. Implementation milestones follow this document in
order: module → tests → wiring → styles → battery green → commit and push at
every milestone.*
