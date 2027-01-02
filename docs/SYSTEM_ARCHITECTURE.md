# SYSTEM_ARCHITECTURE.md — MatchTag v0.2.0

> Landed in `docs/` under the approved wave plan (T-A2), 2026-12-14. Facts source-verified at audit commit `1f5019c`. Companion: API_CONTRACTS.md, DATABASE_SCHEMA.md.

## 1. System type

Single-user **desktop Electron application** (Electron 31, vanilla JavaScript, no UI framework, no build/transpile step). One main process, one renderer window, one optional detached video window. No server, no database service, no network API; the only network usage is the YouTube embed iframe inside the video panel (Stage 7). All persistence is files under the app's `userData/` directory or user-chosen paths.

## 2. Process and security model

| Process | Entry | Role | Security |
|---|---|---|---|
| Main | `src/main.js` (1,395 L) | window lifecycle, native dialogs, all file I/O (atomic writes + `.bak` backups), schema migrations, power-monitor + close interception, detached-video window management | default hardened |
| Renderer | `src/index.html` + `src/renderer.js` (9,004 L) | entire UI + tagging state machine + analytics-module orchestration + CSV rendering | `contextIsolation: true`, `nodeIntegration: false`; sole bridge = `window.matchtag` (`src/preload.js`) |
| Detached video | `src/detached-video.html/.js` + `detached-preload.js` | pop-out video playback, command/state sync with main | same hardened flags |

Law: the renderer never touches the filesystem directly; every write goes through one of the 16 `ipcMain.handle` endpoints (see API_CONTRACTS.md). This boundary is not to be widened without an owner-approved spec.

## 3. Module map (load order in `index.html`)

All modules are UMD-style IIFEs: a `window` global before `renderer.js` loads, and `module.exports` for the plain-Node test harness. Load order is a contract (later modules may read earlier ones):

1. `integrity.js` → `window.Integrity` — shared data-integrity helpers (e.g. collision-free player-id allocation); no DOM/Electron.
2. `roster.js` → squad roster model.
3. `analytics.js` (1,980 L) — **FROZEN** metric engine (hand-checkable counts + completeness envelopes; the no-fake-data law P10).
4. `player-season.js` — season aggregation for the season-player CSV/table.
5. `recent-form.js` — recent-form trend metrics.
6. `season-view.js` (892 L) — W2-f increment 3: the pure season-view + Recent Form presentation builders (`window.SeasonView`); the PS/RF engine outputs and the capability flags enter as parameters — the renderer keeps thin same-name delegates.
7. `pass-endlocation.js` (307 L) — Stage 8 measured pass end-location engine: exports `computePassEndMetrics(events)`, `zoneKeyFor(point)`, `thirdFor`, `channelFor`, `PROGRESSIVE_MIN_DX` (0.25), `VERSION`, `SPEC`. Pure functions; input never mutated.
8. `season-csv.js` — season CSV builders (23-col events, 67-col player).
9. `match-analysis.js` (2,151 L) — dashboard model (Stage 4A–4C + Stage 6 sequence attribution).
10. `renderer.js` — **last**; the orchestrator: tagging state machine (`buildEventBase`, intervals, match clock), all DOM wiring, detail panel/dock/touchline pitch interaction, autosave loop, export assembly.

## 4. Data flow

```
analyst input → renderer tagging state → event records (schema v5)
    ├─ autosave JSON  (userData, autosave:write / flush-sync on close/power)
    ├─ session files  (user-chosen, atomic write + .bak, __schemaVersion+__savedAt stamped)
    ├─ tags.json      (global tag library, corrupt-safe read)
    └─ squad.json     (roster)
event array → analytics/player-season/recent-form/pass-endlocation (read-only, pure)
          → CSV/PDF/playlist builders → IPC → main atomic file writers
```

## 5. Cross-cutting laws (binding on all development)

1. **Frozen engine:** `analytics.js` is byte-frozen; new metrics live in NEW modules that consume the event array.
2. **Honest metrics:** every rendered number is a deterministic count over tagged data with a completeness envelope; nothing is estimated, extrapolated, or faked (metric spec P10; NC registry records what is NOT computable).
3. **Additive migrations:** schema changes bump `CURRENT_SCHEMA_VERSION` and migrate older files forward; newer files are refused loudly; unknown keys survive round-trips. One bump per stage.
4. **Pinned tests are contracts:** any pre-existing-suite pin change requires a named, recorded §19-style ruling in the governing spec.
5. **Battery green before any ref update:** local PUSH-GATE hook + (from wave 1) CI on PRs.
6. **Renderer is the only DOM owner**; feature modules stay DOM-free so Node tests can run them.

## 6. Known architectural debt

- `renderer.js` monolith (9,004 L) — decomposition is the dedicated quiet stage, W2-f (register): increment 1 `analytics-view.js`, increment 2 `tag-core.js`, increment 3 `season-view.js` extracted verbatim with thin same-name delegates (9,570 L at 0.5.0 -> 8,817 L); the remaining mass stays a future-increment option; meanwhile the architect-applies-hooks law (DEVELOPMENT_RULES.md §4) keeps parallel work conflict-free. The TG round (register TG, 2027-01-02 — the configurable touchline grid) ADDED ~187 lines to the renderer (the grid editor + picker hooks; the pure law lives in `src/touchline-grid.js`), 8,817 -> 9,004 L.
- Local-only gating (PUSH-GATE is a clone-time hook) — closed by CI task D1.
- Mixed-vintage README header ("v1 skeleton" over v0.2.0 content) — cosmetic; fold into the next docs commit.
