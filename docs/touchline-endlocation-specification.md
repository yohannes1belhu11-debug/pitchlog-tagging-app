# PitchLog — Touchline End-Location Specification (Task D2)

**Spec id:** `PitchLog-TOUCHLINE-ENDLOCATION-SPEC-v1.1`
**Status:** hooks + §19 deltas APPLIED by the architect (2026-12-17, byte-exact per PATCH-PROPOSAL.md; rulings in §15); battery 43/43 GREEN on the patched branch; awaiting owner merge + manual QA (§12.4)
**Task register:** `docs/MULTI_AGENT_TASK_REGISTER.md`, row D2 (Touchline end-point — lift documented descope)
**Precedent spec:** `docs/pass-endlocation-specification.md` (Stage 8) — this document follows its structure and reuses its laws where the surfaces mirror them

---

## 1. Problem statement (the documented descope, verbatim)

README v0.2.0, "Known limits of v0.2.0 (by design, not bugs)":

> - End points are capturable on the detail-panel pitch and the floating
>   pitch dock only — the touchline pitch stays start-only (stated in its
>   legend); no ball-position timeline, no positional tracking

Stage 8 spec §6, final bullet:

> - **Touchline pitch:** unchanged in v1 (start-point only). This limitation is
>   stated in the UI legend and in the README refresh — it is honest, not hidden.

The consequence: every event tagged from Touchline Mode (quick tags include
`Cross` and `Key Pass` — both `endPoint: true` by default since Stage 8) could
never receive its end point from the touchline surface. The measured families
(`pass-endlocation.js`) are label-agnostic and count every event that carries
BOTH points — so touchline-tagged passes were silently invisible to
Progressive Passes / Switches / Final-Third Entries unless the analyst later
opened the desktop detail panel or dock to add the end point. D2 lifts the
capture limitation: the touchline pitch gains the same end-point capability
the detail panel and floating dock already have.

## 2. Owner decision record

- T-00 (Stage 8 owner QA) closed with the verdict "QA passed" (2026-12-15,
  register). Stage 8 complete on `main` = `b92c4ad`'s ancestry; D2 unblocked.
- Packet `DEV-D2-TOUCHLINE-ENDPOINT.md` dispatched to the builder
  (register, integration log 2026-12-15): branch `feature/D2-touchline-endpoint`,
  the 4 permitted new files only, RED-first suite, integration-point checks
  expected-RED until the architect applies the hooks, `PATCH-PROPOSAL.md` for
  renderer.js + index.html (+ README ¶), §19 delta enumeration.
- Two-stage model (register row D2): builder PR (this branch) → architect
  applies the hook patches + §19 deltas → owner merges.

## 3. The mapping law (spec §3) — 700x450 → normalized

### 3.1 The frame

The touchline pitch is `<svg id="touchlinePitchSvg" … viewBox="0 0 700 450">`
(index.html). All geometry in this document lives on that fixed frame;
`W = 700`, `H = 450`. The module exports them as `VIEWBOX_W` / `VIEWBOX_H` and
the suite pins them byte-for-byte against the index.html attribute.

### 3.2 The letterbox law

The svg letterboxes (`preserveAspectRatio` default `xMidYMid meet`). Given the
element rect `{left, top, width, height}` and a click `(clientX, clientY)`:

```
scale    = min(rect.width / W, rect.height / H)
contentW = W * scale          contentH = H * scale
offX     = (rect.width  − contentW) / 2
offY     = (rect.height − contentH) / 2
x        = clamp01((clientX − rect.left − offX) / contentW)
y        = clamp01((clientY − rect.top  − offY) / contentH)
```

Degenerate boxes (`width`/`height` ≤ 0, or a missing rect — jsdom before
layout) yield `{x: 0, y: 0}` — never NaN, never a throw. Clicks outside the
content clamp to `[0, 1]`.

### 3.3 The correction (why this changes existing behavior)

The pre-D2 touchline handler mapped clicks by RAW rect fractions
(`clamp01((clientX − rect.left)/rect.width)`), ignoring the letterbox bars.
That is only correct when the element box is exactly 700:450. On any other
box (the touchline overlay is responsive) the touchline pitch silently
mis-located events relative to the other two surfaces. D2 routes the
touchline click through the SAME letterbox law the detail panel and dock use
(Stage 8 §6: "no second mapping methodology"). The two formulations are
byte-equivalent whenever the box aspect equals the viewBox aspect.

### 3.4 The single entry

`pointFromTouchlineClick(clientX, clientY, rect)` is the one mapping call the
patched touchline click handler makes — `pointFromClick` with the fixed frame.
`pointFromClick(…, vbW, vbH)` (the general law, explicit frame) exists for
the suite's equivalence oracles. Byte-equivalence with the renderer's
`pitchPointFromClick` is preserved by suite pins P1 (its letterbox math stays)
and M2 (the module's oracles are hand-computed from the same law).

## 4. The geometry law (spec §4) — dots + the dashed segment

On the 700x450 frame, from normalized points (values exact at ONE decimal —
the existing touchline marker template's `toFixed(1)` idiom):

| Element | Law | Class (styles.css authority) |
|---|---|---|
| Start dot | `cx = round1(x·700)`, `cy = round1(y·450)`, `r = 8` | `pitch-marker` (filled) |
| End dot | `cx = round1(x·700)`, `cy = round1(y·450)`, `r = 7` | `pitch-marker-end` (hollow, Stage 8) |
| Connecting segment | `x1,y1 = start`, `x2,y2 = end` | `pitch-segment` (dashed: dasharray 5 4) |

The segment is drawn UNDER the dots (the panel's drawing order), making the
measured displacement visible at a glance. Missing or invalid points render
NOTHING (null returns) — a half-drawn displacement is a lie. The module
provides `startDotGeometry`, `endDotGeometry`, `segmentGeometry`; the classes
are the Stage 8 set — **no new CSS** (styles.css is outside D2's file set).

## 5. The mode state machine (spec §5)

Modes: `'start' | 'end'`. Laws (all mirror the existing surfaces exactly):

- **Default and reset value: `'start'`.** The end mode is a deliberate
  per-session choice (Stage 8 §6, the panel-open law). D2 adds: entering
  Touchline Mode resets to `'start'` (the patched `enterTouchlineMode`).
- **One shared mode.** The panel and dock already share the renderer's
  `pitchPointMode`; the touchline pitch JOINS that variable — no second mode
  state, and all three surfaces' legends agree.
- **Selection is absolute.** A chip tap sets its mode regardless of the
  current one (the chips assign directly).
- **Unknown input → the safe default.** `nextMode(current, action)` returns
  `'end'` only for `select-end`; everything else (including `reset`, garbage
  actions, garbage currents) resolves to `'start'`.

Module API: `initialMode()`, `isMode(v)`, `nextMode(current, action)`,
`MODES`. The renderer keeps its direct assignment idiom (mirroring the
dock's chips); the module is the pure law, pinned by the suite.

## 6. The capability law (spec §6)

The end controls on the touchline pitch render when the CLICK TARGET (the
`lastLoggedEventId` event — the same receiver as the start point) is
end-point capable:

```
endCapable = (targetTag && targetTag.endPoint === true) || target.endLocation
```

- `=== true` only (the R2-E coercion law: `'yes'`, `1` are not truth).
- An already-carried `endLocation` keeps the controls visible even without
  the flag — existing data must never become uneditable (Stage 8 §6).
- Capability gates the CONTROLS, not the data: the click routing follows the
  mode alone (the dock's exact semantics — an end-mode click sets
  `endLocation` even for a non-capable target; the controls simply do not
  offer the mode).

The touchline quick tags `Cross` and `Key Pass` carry `endPoint: true` in
the default tag set (Stage 8), so the capability is reachable from
Touchline Mode without any tag-library change.

## 7. The UI integration law (spec §7) — the hooks (PATCH-PROPOSAL.md)

All hooks land as `PATCH-PROPOSAL.md` unified diffs, applied by the
ARCHITECT on this branch (the builder never edits renderer.js / index.html /
README — D2's file-ownership law). Precise anchors in PATCH-PROPOSAL.md:

1. **Script tag** (index.html): `touchline-endlocation.js` loads AFTER
   `pass-endlocation.js` and BEFORE `renderer.js` (the module has no
   dependencies; the position mirrors the Stage 8 §18 precedent).
2. **Mode chips + legend + Clear end** (renderer.js, `renderTouchlineAll`):
   the touchline pitch readout hosts the same chips as the dock
   (`Start point` / `End point` + `Clear end` when an end exists), the
   legend via `TouchlineEndLocation.legendText(pitchPointMode)`
   (byte-identical to the other surfaces), shown when the target is
   end-capable (§6); otherwise the plain zone readout (today's behavior).
3. **Click routing** (renderer.js, the `touchlinePitchSvg` listener): the
   module mapping (§3.4) + `if (pitchPointMode === 'end')
   ev.endLocation = pt; else ev.location = pt;` (the dock's routing line).
   Setting either point marks the autosave dirty (the autosave law); the
   detail panel re-renders when it is open on the same event (the F1.1
   layering means both surfaces can be visible at once).
4. **End dot + dashed segment** (renderer.js, `renderTouchlineAll`): module
   geometry (§4), Stage 8 classes, segment under the dots. The subject rule
   is UNCHANGED (the latest located event).
5. **Readout text** (renderer.js): the start zone, plus
   `→ <end zone> (end)` when an end exists (the dock's readout law).
6. **Mode reset on entry** (renderer.js, `enterTouchlineMode`):
   `pitchPointMode = 'start';` (§5).
7. **README paragraph** (README.md): the known-limits bullet is rewritten —
   the touchline pitch joins the end-point-capable surfaces; nothing else
   in the list changes.

The suite's IP1–IP6 checks pin every hook's exact bytes: each is
EXPECTED-RED until the patch is applied, GREEN after, and DRIFT (neither)
fails the suite — the architect's rerun protection.

## 8. The module (spec §8) — `src/touchline-endlocation.js`

UMD (`window.TouchlineEndLocation` / `module.exports`), modeled on
`pass-endlocation.js`. Exports:

| Export | Kind | Law |
|---|---|---|
| `SPEC`, `VERSION` | string | spec id + module version |
| `VIEWBOX_W`, `VIEWBOX_H` | 700, 450 | the frame (§3.1), suite-pinned vs index.html |
| `MODES` | `['start','end']` copy | §5 |
| `pointFromClick(clientX, clientY, rect, vbW, vbH)` | fn → `{x,y}` | §3.2 letterbox law |
| `pointFromTouchlineClick(clientX, clientY, rect)` | fn → `{x,y}` | §3.4 the single entry |
| `initialMode()`, `isMode(v)`, `nextMode(current, action)` | fn | §5 |
| `endCapable(tagEndPoint, endLocation)` | fn → bool | §6 |
| `legendText(mode)` | fn → string | §7 byte-identical legend |
| `startDotGeometry(p)`, `endDotGeometry(p)` | fn → geometry/null | §4 |
| `segmentGeometry(a, b)` | fn → geometry/null | §4 |

Purity (P1-class): no `Date.now`, no `Math.random`, no I/O, no DOM; inputs
never mutated; outputs share no mutable reference with inputs; deterministic
(double-run byte-identical — suite-pinned).

## 9. What does NOT change (no-export increments, engine untouched)

- **Schema: none.** `endLocation` exists since v5 (Stage 8). `CURRENT_SCHEMA_VERSION`
  stays 5. Touchline events already flow through the same events array, autosave,
  session save/load, and CSV exports.
- **Engine: none.** `pass-endlocation.js` is untouched — it is label-agnostic
  and already counts every event with both points. The moment a touchline-tagged
  Cross carries its end point, it enters the measured families. No second
  engine, no derived statistics, no taxonomy read.
- **CSV / season / analytics: none.** The exports already carry the
  end-location tail columns (Stage 8 §9/§10); touchline events were already
  exported — only now they can carry end data.
- **styles.css: none.** The Stage 8 classes cover every new element.
- **Tag library: none.** `Cross` / `Key Pass` already carry `endPoint: true`.
- **Touchline preservation:** the feed block, correction machinery, cancel
  machinery, interval machinery, autosave telemetry, and the quick-tag grid
  are untouched (suite pins P6 + the existing touchline suites stay green).

## 10. Prohibitions

1. The builder does not modify `renderer.js`, `index.html`, `README.md`,
   `styles.css`, or any existing suite — hooks are PATCH-PROPOSAL.md content
   only, applied by the architect.
2. No second mapping methodology (§3.3) — the letterbox law is the one law;
   the module restates it purely, byte-equivalence suite-pinned.
3. No engine/schema/export changes (§9).
4. No DOM, I/O, wall clock, or randomness in the module (§8).
5. No fabricated geometry — missing points render nothing (§4).
6. No new CSS classes (§4); the Stage 8 set is complete.
7. The builder never merges; the PR waits for architect review + patch
   application + owner merge (the two-stage D2 model).
8. No existing suite is edited to make D2 pass; every existing-suite change
   the integration requires is a §19 delta proposal (§13 below) — architect
   ruled, architect applied.

## 11. Testing strategy (RED-first, dual-class)

`tests/touchline-endlocation-check.js` — authored FIRST; RED demonstrated
twice before the module existed (missing-module run: 15 passed / 7 failed,
all guards; stub-module run: 35 passed / 43 failed, every failure naming its
expected API value — the Stage 8 "expected names" pattern; neither run is in
the battery history — the suite turned GREEN with the module in the same
push). Sections:

- **M1–M7 module checks** — hard assertions (the M-class): hand-computed
  mapping oracles (exact-aspect, offset, wide/tall letterbox, shrunk, mixed,
  clamps, degenerate, fallback, equivalence), state-machine truth table,
  byte-exact legend strings, geometry oracles + rounding + null guards,
  capability truth table, purity/determinism.
- **P1–P7 preservation pins** — GREEN before AND after the patch: the shared
  letterbox mapping stays, the panel/dock mode machinery stays, the legend
  template stays, the touchline svg stays 700x450, the feed block stays,
  schema stays v5.
- **IP1–IP6 integration points** — DUAL-STATE (packet law: expected RED
  until the architect applies PATCH-PROPOSAL.md): each check accepts exactly
  one of (pre-patch state | proposed post-patch state), reports
  `EXPECTED-RED (integration pending PATCH-PROPOSAL.md)` vs
  `GREEN (integration present)`, and FAILS on drift. This keeps the
  PUSH-GATE green while the patch is pending and protects the architect's
  post-application rerun (an implementation that is not the proposed patch
  fails the suite).

Battery: the suite is a live battery member (43rd); exit 0 required for the
gate — satisfied by design (module checks green, integration points
reported, not fatal, while pending).

## 12. Acceptance criteria

1. `npm test` on the builder branch: **43/43 suites GREEN** (42 pre-existing
   untouched + this suite), with IP1–IP6 reported EXPECTED-RED.
2. All 42 pre-existing suites byte-untouched (git diff scope = exactly the
   4 new files).
3. After the architect applies PATCH-PROPOSAL.md (+ its §19 deltas): the
   battery GREEN again, IP1–IP6 flipped GREEN, zero DRIFT.
4. Owner QA (manual, shipped app): from Touchline Mode, tag a quick tag
   carrying `endPoint: true` (e.g. `Cross`), switch the pitch mode to
   End point, tap the pitch — the end dot + dashed segment render, the
   readout shows `zone → zone (end)`, Clear end works, autosave saves,
   and the event counts in the measured families (Analytics tab / CSVs).

## 13. §19 delta inventory (expected, verified by the PATCH-PROPOSAL scratch run)

Predicted by the packet: "3 touchline suites + README ¶". Verified against a
disposable scratch tree with the patch applied (the real trip list, with
battery evidence, is in PATCH-PROPOSAL.md §Delta inventory — that list is
authoritative for the architect):

1. `tests/matchday-squad-ui-check.js` MS-W1 — the pinned 9-entry script-chain
   array gains `touchline-endlocation.js` at its position (the Stage 8 §18
   precedent, one line).
2. Boot suites whose jsdom eval chain excludes the module AND whose boots
   execute the patched touchline code (pitch clicks / located subjects /
   end-capable targets): each gains one `win.eval(touchlineEndlocationSrc)`
   line (verified list in PATCH-PROPOSAL.md).
3. `README.md` ¶ — part of the patch itself (§7.7).
4. WD7's title in `tests/pass-endlocation-ui-check.js` ("touchline block
   sets no endLocation (start-only in v1…)") — the ASSERTION stays green
   (its slice is the top-of-file default-tags block, which the patch never
   touches) but the TITLE's "start-only in v1" wording becomes stale; a
   one-line title/comment refresh is proposed (non-blocking, cosmetic —
   architect's call).

## 14. References

- `docs/pass-endlocation-specification.md` — Stage 8 (endLocation, schema v5,
  endPoint flag, the panel/dock surfaces this spec mirrors; §18 script-chain
  precedent; §19 delta mechanism).
- `docs/MULTI_AGENT_TASK_REGISTER.md` — D2 row (files owned, two-stage model).
- `PATCH-PROPOSAL.md` — the architect-applied hooks + the authoritative
  §19 delta inventory + the application protocol.
- `tests/touchline-endlocation-check.js` — the D2 suite (M/P/IP sections).

## 15. V1.1 amendment (2026-12-17) — architect application ruling

The architect applied PATCH-PROPOSAL.md byte-exact as proposed (all five
hooks, both §19 deltas, and the WD7 title refresh — ruling: **ACCEPTED**,
assertion unchanged) and independently verified on the patched branch:
`REGRESSION BATTERY: 43/43 suites GREEN (284s)`, D2 suite 78/78, integration
points `0 EXPECTED-RED, 6 GREEN (present), 0 DRIFT` — the proposed-post-patch
state matched exactly, no drift.

Rulings recorded:

1. **Letterbox correction (§3.3): APPROVED as a bug fix.** The pre-D2 raw
   rect-fraction mapping mis-mapped clicks whenever the touchline element box
   was not 700:450; the module's letterbox law restores the ONE-mapping
   methodology (byte-equivalent to `pitchPointFromClick` on all boxes).
2. **Cross-surface refresh scope: NOT extended.** The patch syncs
   touchline→outward (touchline chip/Clear taps re-render the panel and
   dock); panel/dock chip taps do NOT re-render the touchline pitch, so
   those surfaces can show a stale legend/dot until the next touchline
   re-render. Ruled PRE-EXISTING behavior-class, not a D2 regression: the
   Stage 8 panel↔dock pair has the identical one-directional sync (panel
   chip taps at renderer.js:3512–3515 do not re-render the dock either), the
   full-screen touchline overlay (z-index 200) covers the dock while
   Touchline Mode is open, and every data-touching path (click, Clear)
   refreshes all relevant surfaces. Any wider sync is a separate,
   product-level change.
3. **§19 deltas (MS-W1 script chain; matchday-sim boot chain): CONFIRMED** —
   the measured inventory in PATCH-PROPOSAL §2 supersedes the packet's
   "3 touchline suites" prediction, exactly as the packet's own
   tripped-suite instruction requires. All five `touchline-*` suites stayed
   green with no delta (their boots never dereference the module).
4. **WD7 title refresh: ACCEPTED** (cosmetic, one title string; the pinned
   assertion and its slice are untouched).
5. **Owner QA finding 2026-12-17 — chip visibility: FIXED (dock-law
   conformance).** Owner QA reported "no start and end point option" on the
   touchline pitch. Root cause found in the applied patch (not the module):
   the chips branch was nested inside the located-subject branch, so on a
   fresh match the chips appeared only AFTER the first pitch tap — unlike
   the dock, which shows them as soon as an end-capable event is the last
   logged one. Ruled a §6 conformance defect (the spec's own "dock's law"
   wording is subject-independent; §12.4's QA flow requires pre-tap chips).
   Fix: `renderTouchlineAll` now resolves the click target before the
   located-subject branch and falls the readout text back to 'No location
   set'; chips render whenever the target is end-capable. IP4's post-state
   pin strengthened accordingly (architect amendment). Two QA notes stand
   (both by-design, documented): only Pass / Cross / Key Pass carry end
   points (Goal, Card, etc. show no chips), and after a page reload the
   pitch stays click-inert until a new event is tagged (pre-existing
   Stage-3 behavior, `lastLoggedEventId` is session-scoped).
   **Addendum (same QA session, second finding): the end-first order.** The
   architect's own QA instructions to the owner ("tap End point, then tap
   the pitch") were wrong for a fresh match: under the app-wide point law
   (shared by the panel and the dock since Stage 8) a pitch tap in End
   mode writes ONLY `endLocation`; with no start point the event is not a
   located subject, so nothing draws (no end dot, no dashed segment, the
   readout stays 'No location set'). The data is stored and the full
   render catches up the moment the start point is tapped (QF-B2–QF-B5).
   Ruled BY-DESIGN (data-safe; an end-first tap must never fabricate a
   start) and now pinned behaviorally by tests/touchline-endlocation-
   qaflow-check.js (QF series, 13 checks). The owner-facing QA flow is:
   tag a Cross → tap the pitch (start) → tap 'End point' → tap the pitch
   again (end).
