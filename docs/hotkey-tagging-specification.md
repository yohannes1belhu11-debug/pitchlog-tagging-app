# Hotkey Tagging (K1) — Specification

> PitchLog-HOTKEY-TAGGING-v1.0 · K1 · 2026-12-25 · owner product call ("i want the tagging to have keyboard hot keys that i would assign", GO + season-linkage requirement)
> Engine: `src/hotkey-engine.js` (pure, `window.Hotkeys` / `module.exports`) · wiring: `src/renderer.js` · suites: `tests/hotkey-engine-tests.js`, `tests/hotkey-player-resolution-tests.js`, `tests/hotkey-ui-check.js`

## 1. The feature

Keyboard-only tagging: **player number → action key → attribute key(s)**. One sequence = one event, committed instantly. The owner's example: `12xw` = Player 12, Pressing (x), Successful (w).

The owner's season requirement: a typed number must resolve to the PLAYER (identity, not a bare string) — the event carries the roster `playerId`, so per-player analytics and season CSVs work unchanged for the whole season.

## 2. Two keyboard modes (one keyboard owner at a time)

The app already assigns digit keys 1–0 to the default tags (classic single-key tagging). K1 introduces a **mode toggle**; both modes are never live at once:

- **Classic mode (default, unchanged):** digits fire their tags immediately; letters fire tag shortcut keys; nothing new.
- **K1 mode:** digits accumulate the player number; letters are action/attribute keys; classic single-key tag dispatch is fully disabled (the K1 block consumes bare digits and bare letters before the classic dispatcher runs).
- Toggle: **F9** (global keydown branch) and the "⌨ Hotkeys" settings modal checkbox. Persisted in `localStorage` (`ethio-electric.hotkeyMode.v1`); OFF on first boot (zero behavior change until the owner opts in).
- Untouched in both modes: Escape (also cancels a half-typed K1 buffer), Ctrl/Cmd+Z undo, Space play/pause, arrow seeks, modifier shortcuts with Ctrl/Alt/Meta (K1 never consumes modified keys), inputs/SELECT/TEXTAREA guard (typing in any field never reaches K1).

## 3. Sequence grammar

1. **Digits** accumulate (0–9, up to 3 — squad numbers are ≤ 3 digits). First letter closes the number.
2. **Action key** — one letter per tag (assigned in the settings panel). Resolves the tag and the player:
   - digits present → `findOurPlayerByNumber()` resolves the number to a roster player; the resolved **displayName is shown live** in the buffer so the analyst sees who it is before commit. Unknown number → the sequence dies with `player-not-found` (red flash, nothing recorded). Two players with the same number → `player-ambiguous`.
   - no digits → the event attributes to the currently selected player (same as clicking a tag today).
   - tag with **no mapped attributes** → commits immediately (flat tags: `3x` = player 3 Pass — two keystrokes).
3. **Attribute keys** — one per option value, scoped to the pressed action's tag. Each press writes its value; pressing another key of the same group **replaces** (single-select, last-press wins). When **all of the tag's mapped groups are filled → auto-commit**. `Enter` commits early (skips optional attributes).
4. **Backspace** pops the last attribute, then the action (back to number collecting), then the last digit. **Escape** cancels the buffer. A 3-second idle timeout clears a stuck buffer (no event).
5. Unknown letter in a sequence → error flash, buffer kept (typo recovery). Digits after the action → error (attributes are letters).

Default mappings are deliberately minimal (fastest path first): actions p=Pass, s=Shot, g=Goal, f=Foul, c=Card, k=Corner, x=Press, d=Duel, h=Chance, r=Cross, y=Key Pass, j=Press Win, t=Turnover, e=Recovery, i=Interception, u=Positive Transition, n=Negative Transition; attributes only where they are universal: outcome words w/w+l (Won/Success/Successful vs Lost/Failure/Unsuccessful), Card subtypes y=Yellow r=Red, Chance Size b=Big e=Regular. Everything else (Foul Zone, Shot Body part/Situation, Press Context, Possession) is assignable in the panel but unmapped by default — so `12xw` commits exactly as the owner described.

## 4. What attributes write (one authority)

| Pseudo-group | Present when | Writes |
| --- | --- | --- |
| `Subtype` | tag has `subtypes` | `ev.subtype = <option>` |
| `Outcome` | label ∈ OUTCOME_APPLICABLE (Duel/Press/Turnover/Cross) | `ev.outcome = 'SUCCESS'/'FAILURE'` via reverse `OUTCOME_DISPLAY` lookup of the display word |
| any real qualifier group | tag has `qualifierGroups` | `ev.qualifiers[group] = <option>` (single-select) |

The **Pass `Outcome` qualifier** is NOT the R1 outcome: Pass ∉ OUTCOME_APPLICABLE, so its Outcome group writes `qualifiers['Outcome']` exactly as the detail panel does. The R1 outcome is a first-class field, never stored in qualifiers (tag-core law, unchanged).

Interval tags (Possession): the action key **starts/finishes the interval** exactly like a click; attribute keys for interval tags are not assignable (the event is only created at finish — the detail panel handles it there). Substitution tags are excluded from K1 entirely (an off/on pair is not a sequence).

## 5. Player resolution (the season linkage)

`Hotkeys.findOurPlayerByNumber(matchRoster, globalSquad, numStr)`:
1. normalize the number (`Roster.normalizeShirtNumber` semantics: finite number or digit string, else invalid);
2. scan `matchRoster.our` (canonical six-field entries): every entry with that shirtNumber — exactly one → found (`source: 'match-roster'`); two or more → `ambiguous`;
3. no roster entry with that number → scan the global squad (`{ id, number, name }`): exactly one → found (`source: 'global-squad'`); two or more → `ambiguous`; none → `not-found`;
4. the opponent side is never scanned (opponent ids are a separate namespace — roster.js law unchanged).

The commit writes `matchClock.selectedPlayerId = <resolved playerId>` around the `handleTagPress(tag)` call (previous selection restored after), so **every downstream system is unchanged**: event rows, detail panel, analytics, per-player season data, CSV exports all receive a normal attributed event. The whole-season benefit: the global squad (`squad.json`) persists across matches, and the matchday roster overlay (R3-A) wins when present — the same number always resolves to the same player identity.

## 6. Settings panel ("⌨ Hotkeys" button + F9)

- K1 mode ON/OFF (mirrors F9).
- One row per ACTIVE tag: the action key (single letter, A–Z).
- Per tag: one key input per option (real qualifier options, subtypes, R1 outcome display words). Interval tags and the Sub tag show no assignable options/action (excluded per §4).
- Validation on save (within a tag: action key + all its option keys distinct; letters only): duplicates rejected with a visible message, nothing saved. Cross-tag or cross-namespace repeats are allowed (position in the sequence disambiguates) — the law is per-tag uniqueness.
- Stored as `ethio-electric.hotkeyMap.v1` in localStorage; normalized against the CURRENT tag library at load (customized/deleted tags drop out silently; defaults fill gaps). "Reset to defaults" restores §3.

## 7. Buffer display

A pill under the tag grid, visible only in K1 mode: `12 · Abel → Pressing · w` — digits, live-resolved player name, action label, pressed attribute values, error text on red flash. Cleared on commit/cancel/timeout.

## 8. Compatibility pins

- K1 OFF: byte-identical behavior to 0.3.0 (the dispatcher branch is fully behind the mode flag; suites pin this).
- No schema change: events K1 commits are ordinary events (same fields as the click path — buildEventBase). Session ladder untouched.
- Reserved keys survive: Escape / Ctrl+Z / Space / arrows / modified keys; the INPUT-guard rule covers every text field.
- Autosave: `markAutosaveDirty()` fires on every K1 commit (same as click path).

## 9. Verification

- `tests/hotkey-engine-tests.js` — grammar oracles: digit accumulation/cap, action resolution, `12xw` commit, single-select replace + Enter, unknown key/attribute, Backspace ladders, Esc, player errors, no-digit pass-through, flat-tag 2-keystroke commit, determinism/purity.
- `tests/hotkey-player-resolution-tests.js` — roster-first resolution, ambiguity (roster and squad), squad fallback, opponent isolation, invalid numbers, normalizeShirtNumber reuse.
- `tests/hotkey-ui-check.js` — jsdom boots the real renderer: F9 toggle gates the dispatcher (classic restored when OFF), `12xw` lands a Press event attributed to the squad player with outcome SUCCESS, buffer shows the resolved name, autosave dirty flag set, settings panel save/load round-trip.
- Battery stays 100% green; version bump 0.3.0 → 0.4.0.
