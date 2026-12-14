# DATABASE_SCHEMA.md — MatchTag v0.2.0 (file-based persistence)

> Landed in `docs/` under the approved wave plan (T-A2), 2026-12-14. **There is no SQL database and no server.** Persistence is JSON files written atomically by the main process, plus CSV exports. Verified at audit commit `1f5019c`. Column-level CSV truth: `docs/export-data-dictionary.md` (it wins on any wording conflict).

## 1. Files

| File | Where | Written by | Guard |
|---|---|---|---|
| Session `.json` | user-chosen path (`file:saveSession`) | atomic temp+rename; existing file backed up to `<name>.bak` first (fail-closed, R2-C-2/F3) | `migrateSessionData` on load |
| Autosave `.json` | `userData/` | `autosave:write` (async) + `autosave:flush-sync` (beforeunload) + power-event flush | read-guard on restore |
| `tags.json` | `userData/` | `tags:save` (atomic) | corrupt file preserved as `tags.json.corrupt`, app starts with defaults |
| `squad.json` | `userData/` | `squad:save` (atomic) | own version guard (`migrateSquadData`) |

## 2. Session document — schema **v5** (`CURRENT_SCHEMA_VERSION = 5`, main.js:347)

Top level (stamped at save): `__schemaVersion: 5`, `__savedAt: ISO-8601`, plus the renderer payload: video source info (local path or YouTube id/mode), `events[]`, `tags[]`, squad/selection state, match-clock state (`matchClock`: period, score `scoreFor`/`scoreAgainst`, `selectedTeam`, `selectedPlayerId`, `activeSequenceId`).

**Event record** (exact field set from `buildEventBase`, renderer.js:2727, + interval fields):

```
id            int     monotonically increasing
time          str     legacy alias of matchTime (kept for old files)
videoTime     float   media-time anchor
matchTime     str     "MM:SS" display
matchSeconds  int     canonical ordering key
officialMinute int    referee-time minute (added R1-era)
second        int     display second
period        str     match period
label         str     tag label (CANONICAL_19 or custom)
subtype       str|null  single-select axis (Pass: Progressive/Lateral/Backward/Long …)
outcome       str|null  SUCCESS|FAILURE — only for OUTCOME_APPLICABLE labels (Duel, Press, Turnover, Cross; R1 schema v4)
qualifiers    obj     keyed qualifier groups (situation etc.)
location      {x,y}|null   start point, pitch-normalized
endLocation   {x,y}|null   OPTIONAL end point (Stage 8, schema v5) — same shape as location, set AFTER
                           creation, never inferred, at most one per event
playerId      str|null    tagged player (player_<n>)
playerOffId / playerOnId  str|null   Sub pairing
side          str|null    for|against
team          str|null    our|opponent
sequenceId    str|null    analyst-manual SEQ grouping
scoreForBefore / scoreAgainstBefore  int   score state at tagging time
(+ interval tags carry start/end bounds resolved by finishInterval)
```

**Migration law:** `migrateSessionData` upgrades v0→v5 additively stepwise (v0: add `__schemaVersion`, ensure arrays; …; v4→v5: `endLocation: null` on every event); files with `__schemaVersion > 5` are REFUSED with an upgrade message; unknown keys survive load→save round-trips; non-conforming `endLocation` migrates to `null` (never dropped, never guessed).

## 3. Tags library document (`tags.json`)

`{ __schemaVersion, tags: [ { label, key, endPoint?: true, … } ] }` — canonical set: 19 labels in pinned order (8 original with keys 1–8/9/0 + 11 flat entries); exactly two flat entries carry the authorized `endPoint: true` (Pass-flag capability set: Key Pass, Cross — per Stage 8 §5); custom tags carry single-digit keys at most. Rich entries may carry `subtypes`, `qualifierGroups`, `interval`, `substitution`; the 11 flat entries stay bare (suite-pinned, TS-S3 with the §19 endPoint exception).

## 4. CSV export contracts (widths are suite-pinned)

| Export | Columns | Stage-8 tail |
|---|---|---|
| Standard match CSV | documented set | `,outcome,end_location_zone,end_location_x,end_location_y` |
| Full-analysis CSV | **41** | `…,End Pitch Zone,End Third,End Channel` |
| Season events CSV | **23** | same 3-column end-location tail |
| Season player CSV | **67** | `…,passes_with_end_location,progressive_passes,switches_of_play,final_third_entries` |

Values: zone strings use the pinned nine-zone fixture set (middle-dot separators, byte-exact per oracle suite); `end_location_*` echo the stored coordinates; missing data renders explicit empty/null markers — never invented values. The export dictionary rows are updated in the SAME commit as the code that changes a column (Stage 8 §9 law).

## 5. Change control

Any schema-relevant change (new event field, new CSV column, new library field) requires: a numbered spec document; a `CURRENT_SCHEMA_VERSION` bump ONLY if older files must migrate; §19-style enumeration of every suite pin the change trips; dictionary + docs updated in the same commit; one bump per stage, serialized by the architect (no two schema tasks in flight).
