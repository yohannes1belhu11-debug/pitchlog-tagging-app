# API_CONTRACTS.md — MatchTag v0.2.0

> Landed in `docs/` under the approved wave plan (T-A2), 2026-12-14. There is **no HTTP API** — the application's contracts are (1) the renderer↔main IPC bridge, (2) the `window.matchtag` preload surface, (3) inter-module globals, (4) CSV export shapes (in DATABASE_SCHEMA.md). All names below are source-verified (`src/main.js`, `src/preload.js`) at audit commit `1f5019c`.

## 1. IPC contracts (main-process handlers)

Every contract is invoke-style unless marked send/sendSync. Argument and result shapes are exactly what the current handlers implement; changing any of these requires an owner-approved spec + preload/main/renderer triple update + battery delta.

| Channel | Kind | Payload → Result | Law |
|---|---|---|---|
| `dialog:openVideo` | invoke | – → file path / canceled | local file picker |
| `file:saveSession` | invoke | sessionData → `{canceled, filePath?, error?}` | stamps `__schemaVersion`+`__savedAt`; `.bak` backup first (fail-closed); atomic temp+rename |
| `file:loadSession` | invoke | – → parsed+migrated session / null | runs `migrateSessionData`; newer-version files REFUSED |
| `file:loadMultipleSessions` | invoke | – → array | multi-session merge source |
| `file:exportCsv` | invoke | `(csvString, defaultName)` → `{canceled, filePath?}` | defaultName sanitized by main (R2-A) |
| `file:exportDashboardPdf` | invoke | `{suggestedName}` → written+opened PDF (printToPDF, M4) | dashboard print pathway |
| `file:exportClipPlaylist` | invoke | `{csv, script}` → files | clip list for video review |
| `squad:load` / `squad:save` | invoke | – → squad / squad → `{ok…}` | `squad.json`, atomic, own migration guard |
| `tags:load` | invoke | – → `null` \| `{tags}` \| `{corrupt:true, path}` | corrupt library preserved as `tags.json.corrupt` |
| `tags:save` | invoke | tags → `{ok, path?, error?}` | `tags.json`, atomic |
| `autosave:read` / `autosave:write` / `autosave:delete` | invoke | – / data / – | autosave JSON in userData |
| `autosave:flush-sync` | **sendSync** | data → written | used in beforeunload; must stay synchronous — FROZEN behavior |
| `video:detach` / `video:reattach` | invoke | state / – | second-window lifecycle |
| `video:command` | **send** | cmd | renderer→main video control |
| `close:proceed` | **send** | – | renderer's answer to the safe-close flow |

Main→renderer pushes: `detach-video:state`, `detach-video:closed`, `autosave:flush-requested` (powerMonitor suspend/shutdown), `close:requested` (safe-close interception).

## 2. `window.matchtag` preload surface (renderer's ONLY power)

`openVideo · saveSession · exportCsv · exportDashboardPdf · exportClipPlaylist · loadSession · loadMultipleSessions · loadSquad · saveSquad · loadTagLibrary · saveTagLibrary · detachVideo · reattachVideo · sendVideoCommand · onVideoState · onVideoClosed · autosaveRead · autosaveWrite · autosaveDelete · autosaveFlushSync · onAutosaveFlushRequested · onCloseRequested · closeProceed`

Law: the trigger set grows; existing signatures never change (see the F4 comment in preload.js for the ruling pattern).

## 3. Module globals (script-order contract)

| Global | Defined by | Key exports | Purity |
|---|---|---|---|
| `Integrity` | integrity.js | `nextFreePlayerId(ids, start)` → `{id, next}` | pure, DOM-free |
| `Analytics` (frozen) | analytics.js | metric functions + envelope metadata | read-only over events |
| `PassEndLocation` | pass-endlocation.js | `computePassEndMetrics(events)`, `zoneKeyFor(point)`, `thirdFor`, `channelFor`, `PROGRESSIVE_MIN_DX=0.25`, `VERSION`, `SPEC` | pure; never mutates input; deterministic (double-run byte-identical, suite-pinned) |
| PlayerSeason / RecentForm / MatchAnalysis / SeasonCsv / Roster | their modules | aggregation + CSV/model builders | read-only aggregation |

New feature modules MUST follow the same UMD pattern (window global + `module.exports`), stay DOM-free, and be loadable before `renderer.js`. This is what makes builder code testable in plain Node.

## 4. Renderer-internal contracts (pins, not invitations)

`buildEventBase(tag, anchor)` field set — see DATABASE_SCHEMA.md §2. `OUTCOME_APPLICABLE = ['Duel','Press','Turnover','Cross']` (renderer.js:146) — the R1 outcome gate; extending it is a taxonomy decision (owner-approved, serialized). `CANONICAL_19` label order is suite-pinned. `QUICK_TAGS` order is suite-pinned. The §19 ruling process (DEVELOPMENT_RULES.md §6) applies to every one of these.

## 5. Compatibility rules for new modules

1. Consume the event array read-only; never normalize or repair data at module scope (migration belongs to `main.js` only).
2. Return plain JSON-safe values; include an `excluded`/completeness summary where inputs can be partial (Stage 8 pattern: `excluded.noStart/outOfRange/invalid`).
3. Declare `VERSION` and `SPEC` (spec document reference) like `pass-endlocation.js` does.
4. Unknown/garbage input → explicit `excluded.invalid` counting, never an exception, never an invented value.
