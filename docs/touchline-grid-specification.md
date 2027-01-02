# PitchLog — Touchline Grid Specification (register TG)

**Spec id:** `PitchLog-TOUCHLINE-GRID-v1.0`
**Status:** DELIVERED (2027-01-02, architect under the owner's explicit pick — "Configurable touchline grid", item 1 of the grounded touchline menu presented the same day; RED-first ×2, both honest runs architect-verified)
**Task register:** `docs/MULTI_AGENT_TASK_REGISTER.md`, row TG
**Precedent spec:** `docs/touchline-endlocation-specification.md` (D2) — the sibling touchline module; this document follows its structure and reuses its laws where the surfaces mirror them

---

## 1. Problem statement

README v0.5.0, "Three capture surfaces":

> - Three capture surfaces: the desktop tag palette, **Touchline Mode**
>   (big quick tags + floating pitch, end-location chips), and **K1
>   hotkey tagging** …

The touchline quick-tag grid was a HARDCODED 16-label array (`QUICK_TAGS`,
renderer.js). The tag library supports custom tags — arbitrary labels,
qualifier groups, interval and substitution flags, end-point capability —
but none of that vocabulary could reach the one-thumb view. An analyst
who built a custom tag (their own words for their own team's actions)
had to leave Touchline Mode to fire it. TG lifts that: the grid becomes
CONFIGURABLE, and the choice persists as an app-level preference.

## 2. Owner decision record

- 2027-01-02 — the board stood at "the owner's product call — the menu
  stays open" (0.5.0 cut, W2-f.3 delivered). The owner's message
  **"Touchline functionality"** named the area; the architect grounded it
  (the current surface audit + the honest gaps, each verified in code) and
  presented a five-option menu. The owner's reply **"Configurable
  touchline grid"** is the explicit pick, recorded here and in the
  register.

## 3. The preference law (spec §3) — storage shape

- **Key:** `pitchlog-touchline-quick-tags` (the module's `STORAGE_KEY` —
  one name, no magic string in two places). The naming follows the
  `pitchlog-season-report-team` precedent.
- **Value:** a JSON array of label strings, in grid order — e.g.
  `["Possession","Shot","Foul"]`. **Absent key = the default 16.** No
  migration, no write until the owner first customizes.
- **Scope: app-level, not per-session** (the K1-map precedent — the
  preference belongs to the machine, not the match). Stored labels are
  matched against each session's working set BY LABEL: a configured label
  whose tag definition is absent from the loaded session's tag array
  renders no button on that session (never fabricated — see §6). It
  renders again the moment a session carries the definition.
- **Normalization (the module's `parseStoredGrid`, one parser):** only
  string entries survive; they are trimmed; empties drop; exact-string
  dedup, first occurrence wins; order is preserved (never re-sorted).
  A hand-edited or corrupt value that is absent, invalid JSON, non-array,
  or empty after normalization degrades to **null = not stored** — the
  default grid stands. An empty grid is never offered (the one-thumb
  view must always have tags). Hostile labels pass through VERBATIM —
  escaping is the renderer's display-side job; the module never
  sanitizes data away.
- **No cap** is imposed on the configured length: the grid scrolls
  (`.touchline-quick-tags` is `overflow-y: auto`), and the picker can
  only offer tags that exist. An arbitrary truncation would be invented
  policy.

## 4. The module (spec §4) — `src/touchline-grid.js`

UMD (`window.TouchlineGrid` / `module.exports`), modeled on
`touchline-endlocation.js`. Chain slot: **after `touchline-endlocation.js`
(the sibling touchline module), before `duel-metrics.js`** — the module
has no dependencies. Exports:

| Export | Kind | Law |
|---|---|---|
| `SPEC`, `VERSION` | string | spec id + module version |
| `STORAGE_KEY` | string | §3, the single key name |
| `DEFAULT_GRID` | frozen array | the shipped 16, exact order |
| `isDefaultQuickTag(label)` | fn → bool | §6, strict exact-string membership |
| `parseStoredGrid(raw)` | fn → list/null | §3, never throws |

Purity (P1-class): no clock, no randomness, no I/O, no DOM; inputs never
mutated; outputs share no mutable reference with `DEFAULT_GRID`;
deterministic (double-run byte-identical — suite-pinned).

**The QUICK_TAGS byte-equivalence pin (the D2 precedent).** The renderer
keeps its `QUICK_TAGS` literal VERBATIM — it is the K1 fallback (the grid
when the module is absent) and the pinned default of the F1.4-era
suites (SP-2a, TS-S7, CX-S10, TP-S1/S2). The module's `DEFAULT_GRID` is
byte-pinned equal to it by the suite — drift alarms in both directions.
The fallback is also pinned BEHAVIORALLY (the UI suite's K1 boot and
default-equivalence boot render the same 16).

## 5. The customize surface (spec §5)

All customization happens INSIDE Touchline Mode — the owner configures
where they tag.

- **The Customize button** ships hidden FROM THE MARKUP in the
  tags-head row (the plain-web K1 law, the Archive-button precedent):
  `updateTouchlineCustomizeButton()` reveals it only when
  `window.TouchlineGrid` is present. Enter/exit Touchline Mode refresh the
  visibility. Without the module the grid is the default 16 and the
  surface is byte-identical to today (pinned by the K1 boot).
- **The editor grid** (toggling Customize): every configured entry renders
  as an INERT label cell with a **✕ remove** (the F2.3
  `tl-tag-cell`/`tl-tag-cancel` classes, reused — the recording-cancel
  visual grammar); the label button never fires a tag in edit mode.
  Three action cells close the section out: **＋ Add tag** (opens the
  picker), **✓ Done** (returns the action grid), **↺ Reset** (restores
  the default 16). The editor shows the CONFIGURATION — every configured
  label, renderable or not, so a label whose tag is missing from the
  working set can still be removed.
- **The library picker** (the F2.2 player-picker precedent): a popover
  appended to the touchline overlay, built through the DOM API so a
  hostile tag label can never inject markup. It lists the session's
  ACTIVE tags in library order; labels already in the grid are flagged
  `selected`, and tapping any listed tag toggles it in or out of the
  grid. Every action re-renders the picker so the flags never go stale.
  Zero active tags → the honest empty note (the F2.2 pattern).
- **Persistence:** every mutation (add/remove/reset) writes through the
  module key immediately. An unavailable storage degrades to a
  session-local choice (try/catch, the K1-map law) — never a crash.
- **Session boundaries:** exiting Touchline Mode clears the editor
  session and closes the picker (before `closeTouchlinePlayerPicker()` —
  the TC-S6 order preserved). The preference itself survives exit,
  reload, and restart.
- **What is NOT offered in v1: reordering** (drag or move buttons). The
  grid order is: existing entries keep their order, new picks append.
  A future increment may add it; nothing here blocks it (the stored shape
  is an ordered list).

## 6. The auto-create privilege law (spec §6)

The pre-TG grid auto-created a flat `{ label, key: '' }` definition on
first tap when the loaded session's tag array lacked the label — the
F1.4 recovery path for the canonical 16 on old session files (with the
Possession-stays-interval guard and the deleted-tag
never-resurrect guard, both preserved VERBATIM).

That privilege is now **the default 16's alone** — enforced on BOTH
sides (defense in depth):

1. **Render skip:** a configured label that is not one of the default
   16 and has no ACTIVE definition in the working set renders NO button.
2. **Click gate:** even if a button were rendered, the auto-create branch
   returns early for non-default labels.

The reason is the F1.4 corruption class: fabricating a flat definition
would silently degrade a custom **interval** tag to an instant event and
drop its qualifier groups. A custom label joins the grid only through a
definition that already exists — picked from the picker (which lists
active tags only), or restored by a session that carries the tag. The
deleted-tag guard (an INACTIVE definition renders no button and can never
be resurrected) is unchanged for every label, default or custom.

## 7. What does NOT change (no-export increments, engine untouched)

- **Schema: none.** The preference lives in localStorage (app-level), not
  in session files. `CURRENT_SCHEMA_VERSION` stays 9.
- **Engine: none.** No metric, no analytics, no export reads the grid.
  The grid is a capture-surface concern only.
- **CSV / season / report surfaces: none.**
- **The F1.4/F2.1/F2.3 interval machinery: none.** A configured interval
  tag runs the shared `handleTagPress` → `startInterval`/`finishInterval`
  path with the recording glyph and the ✕ cancel — verified for a custom
  interval tag by the UI suite's B6 boot.
- **The F2.2 correction machinery, the feed, the clock, the autosave
  telemetry: none** (their suites all green, unamended).
- **The default experience: byte-identical.** A fresh install with no
  stored preference renders the exact 16, in the same order, with the
  same behaviors (pinned by the default-equivalence boot and the
  QUICK_TAGS literal pins).

## 8. Prohibitions

1. No second parser of the stored value — `parseStoredGrid` is the ONE
   law (the renderer calls it; the suites pin it).
2. No second copy of the default 16 that can drift — the module's
   `DEFAULT_GRID` and the renderer's `QUICK_TAGS` are byte-pinned equal.
3. No auto-create for non-default labels (§6) — in either direction
   (render and click).
4. No DOM, I/O, clock, or randomness in the module (§4 purity).
5. No sanitization of stored labels — they are data; display escapes.
6. No per-session persistence of the preference (the app-level scope is
   the recorded decision; a per-session scope would need a schema change
   and an owner call).
7. No reordering surface in v1 (§5) — the stored shape is ready for it.

## 9. Testing strategy (RED-first ×2)

- **`tests/touchline-grid-check.js`** (89 checks) — authored FIRST;
  honest RED **2 + 87f** (the two standing-law pins G2-1/G2-3 — the
  renderer's `QUICK_TAGS` literal exists on the pre-module tree by
  design, the EP16/EP19 class; six vacuous purity-scan candidates caught
  during RED verification and gated on module presence, the SA/DQ law;
  the jsdom attach needed `runScripts: 'dangerously'` — the SA-110
  precedent). GREEN 89/89 with the module.
- **`tests/touchline-grid-ui-check.js`** (50 checks) — authored before
  the hooks; honest RED **9 + 39f** (the nine passing are the documented
  standing-law class: the default-equivalence boot and the K1/preservation
  boots gated on the hooked app per the DM-2b law; three vacuous-pass
  candidates caught during RED verification and gated on the customize
  flow being live). GREEN 50/50 after the hooks. One oracle corrected
  during the GREEN run (the PP precedent — dated in-suite): B3's
  hostile-label oracle expected a no-definition label to render; the
  LAW was right (no definition → no button, regardless of hostility) and
  the hostile RENDER+fire proof moved to B6 where the tag EXISTS.
- **§19 deltas (measured, not predicted):** the battery run on the
  hooked tree tripped exactly two suites —
  1. `tests/matchday-squad-ui-check.js` **MS-W1** — the chain pin gains
     `touchline-grid.js` after `touchline-endlocation.js` (NAMED + dated
     in-suite, the house law).
  2. `tests/touchline-autosave-telemetry-check.js` **TS-S13** — the
     painter-purity slice window picked up the new grid state
     declarations sitting between the painter and the next function;
     resolved RENDERER-SIDE (the declarations moved below the
     enter/exit/toggle one-liners) — the suite is untouched, the
     preferred resolution class.
  No other suite needed the module in its eval chain: the renderer
  dereferences `window.TouchlineGrid` only behind `&&` guards, so every
  module-absent boot (the K1 case) runs the fallback path byte-identical
  to today.

## 10. Acceptance criteria (all verified)

1. Module suite 89/89 GREEN; UI suite 50/50 GREEN; honest RED evidence
   for both recorded in the commit history before any green landed.
2. Full battery **80/80 GREEN** (78 → 80 suites: the two TG suites).
3. The K1 law holds: without `touchline-grid.js` the grid is the default
   16, the Customize button stays hidden, and quick-tag firing is
   byte-identical (the UI suite's B4 boot).
4. A fresh install stores nothing until the owner first customizes; a
   stored preference survives reload/restart and renders the configured
   grid (B1/B3).
5. Owner eyeball check (manual, in the shipped app): enter Touchline
   Mode → **⚙ Customize** → remove a tag with ✕ → **＋ Add tag** → pick a
   tag from the library (it appends) → **✓ Done** → tap the new tag —
   the event logs with the tag's full definition (qualifier groups via
   the detail panel, intervals as intervals). Exit and re-enter — the
   grid remembers. **↺ Reset** restores the shipped 16.

## 11. References

- `src/touchline-grid.js` — the module; `src/renderer.js` (the TG hooks:
  the state init, the grid render loop, the editor, the picker, the
  persistence, the gates); `src/index.html` (the script tag + the
  tags-head markup); `src/styles.css` (the tags-head, tl-customize-btn,
  tl-grid-action rules).
- `tests/touchline-grid-check.js`, `tests/touchline-grid-ui-check.js` —
  the suites.
- `docs/MULTI_AGENT_TASK_REGISTER.md` — row TG (the decision record, the
  measured delta inventory, the owner eyeball shortlist).
