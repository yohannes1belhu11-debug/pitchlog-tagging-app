# REPOSITORY_STRUCTURE.md — MatchTag v0.2.0

> Landed in `docs/` under the approved wave plan (T-A2), 2026-12-14. Verified at audit commit `1f5019c`.

```
pitchlog-tagging-app/
├── package.json              # matchtag v0.2.0; electron ^31, electron-builder ^24.13.3 (dev-only)
│                             #   scripts: start / dist / setup-tests / test
│                             #   "build" block: NSIS Windows target, appId com.eesc.matchtag, output release/
├── package-lock.json
├── .gitignore                # node_modules/, release/, tests/.jsdom-scratch/node_modules/
├── README.md                 # run + package instructions, feature list, "Known limits of v0.2.0"
├── build/
│   └── icon.ico              # installer/window icon
├── release/                  # electron-builder output (ignored) — NEVER committed
├── scripts/
│   ├── push-gate.sh          # pre-push hook: full battery blocks any red push (install: cp into .git/hooks)
│   ├── run-tests.js          # npm test — sequential battery over tests/*.js, non-zero exit on any red
│   └── setup-tests.js        # npm run setup-tests — installs the jsdom scratch env (one-time per clone)
├── src/
│   ├── main.js               # Electron main process: windows, IPC, file I/O, migrations
│   ├── preload.js            # contextBridge → window.matchtag (the only renderer↔main bridge)
│   ├── index.html            # renderer markup (1,111 L) + <script> load order (see SYSTEM_ARCHITECTURE §3)
│   ├── styles.css            # 4,831 L
│   ├── renderer.js           # 9,004 L orchestrator — tagging state machine + all DOM wiring
│   ├── analytics.js          # FROZEN metric engine (1,980 L)
│   ├── match-analysis.js     # dashboard + sequence attribution model (2,151 L)
│   ├── player-season.js      # season aggregation (1,633 L)
│   ├── recent-form.js        # recent-form trends (1,125 L)
│   ├── season-view.js        # W2-f.3 pure season-view/Recent-Form presentation builders (892 L)
│   ├── touchline-grid.js     # TG configurable quick-tag grid law — the stored preference, the auto-create privilege (117 L, pure)
│   ├── pass-endlocation.js   # Stage 8 measured engine (307 L, pure)
│   ├── season-csv.js         # season CSV builders (375 L)
│   ├── roster.js             # squad roster model (328 L)
│   ├── integrity.js          # shared integrity helpers, DOM-free (61 L)
│   ├── detached-video.js     # detached video window renderer (60 L)
│   ├── detached-preload.js   # its minimal bridge (7 L)
│   └── detached-video.html   # detached window markup
├── tests/                    # 80 suites, ~2,540 ok() assertions; run by npm test
│   ├── .jsdom-scratch/       # jsdom env; package.json + lock COMMITTED, node_modules ignored
│   ├── pass-endlocation-tests.js        # 62 hand-computed engine oracles (Stage 8)
│   ├── pass-endlocation-ui-check.js     # 55 static/jsdom UI checks (Stage 8)
│   ├── spatial-engine-tests.js / spatial-ui-check.js
│   ├── match-analysis-model-check.js / match-analysis-ui-check.js
│   ├── player-season-tests.js / player-season-ui-check.js
│   ├── recent-form-tests.js / recent-form-ui-check.js
│   ├── touchline-grid-check.js / touchline-grid-ui-check.js   # TG module law + customize surface (register TG)
│   ├── analytics-engine-tests.js / analytics-ui-check.js
│   ├── tag-library-main-check.js / tag-library-renderer-check.js / tag-set-completeness-check.js
│   ├── tag-controls-check.js / tag-size-render-check.js / tag-add-scroll-check.js
│   ├── shortcut-system-check.js / workspace-ui-check.js / renderer-wiring-check.js
│   ├── touchline-autosave-telemetry-check.js / touchline-cancel-check.js
│   ├── touchline-correction-check.js / touchline-detail-access-check.js / touchline-possession-check.js
│   ├── autosave-safety-check.js / load-session-guard-check.js / f2-f3-fix-check.js
│   ├── season-csv-check.js / r1-outcome-check.js / r2a-export-check.js / r2b-data-quality-check.js
│   ├── roster-model-check.js / roster-persistence-main-check.js / roster-renderer-check.js
│   ├── matchday-sim.js / matchday-squad-ui-check.js
│   ├── video-seek-domain-check.js / video-volume-check.js
│   ├── sequence-attribution-tests.js / integrity-harness.js
└── docs/
    ├── worklog.md                     # newest-first dev log (de-facto changelog; deduped at 48ac07e, 664 L)
    ├── metric-specification.md        # V6.0 — the metric law + NC-1..18 registry (§7)
    ├── pass-endlocation-specification.md  # Stage 8 spec V1.1 (§18/§19 amendments recorded)
    ├── save-flow-specification.md     # autosave/session/save-law spec
    ├── export-data-dictionary.md      # every CSV column of every export
    ├── export-readability-specification.md
    ├── match-analysis-dashboard-specification.md
    ├── player-season-data-specification.md
    ├── recent-form-trends-specification.md
    ├── spatial-heatmap-specification.md
    ├── youtube-live-source-specification.md
    ├── pitchlog-data-dictionary.csv
    └── (wave T-A2 additions) SYSTEM_ARCHITECTURE.md · REPOSITORY_STRUCTURE.md · API_CONTRACTS.md
        · DATABASE_SCHEMA.md · DEVELOPMENT_RULES.md · TESTING_STRATEGY.md
        · MULTI_AGENT_TASK_REGISTER.md · CHANGELOG.md
```

**Ownership preview (details in DEVELOPMENT_RULES.md §4):** `renderer.js`, `index.html`, `main.js`, `analytics.js`, `worklog.md`, `CHANGELOG.md` are architect-owned; builders own only the NEW files their packet names.
