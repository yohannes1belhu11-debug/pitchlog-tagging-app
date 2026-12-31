# One-Click Session Archive — V1.0 Specification (fresh-menu item 4, "session archive")

**Document ID:** `PitchLog-SESSION-ARCHIVE-v1.0`
**Module:** `src/session-archive.js` — UMD (`window.SessionArchive` in the
renderer, loaded AFTER `data-quality.js` and BEFORE `match-analysis.js`;
`module.exports` in Node — the SAME `session-schema.js` wrapper, because this
module is consumed by BOTH sides: the renderer (collect + summarize) and the
Electron main process (plan + folder naming + manifest). Surface: Season view —
one quiet **Archive sessions** button in the **Loaded matches** section
header, next to "+ Add match session(s)".

## 1. What this stage delivers (and what it deliberately is not)

The analyst's session files live wherever they were saved — different
folders, different drives, sometimes e-mailed copies. When the season ends
(or before an upgrade, or before a laptop travels), the ask is the recorded
fresh-menu item: **"one-click session archive — a dated backup of every
loaded session file in one action."** V1 delivers exactly that:

- one click on **Archive sessions** (visible whenever match sessions are
  loaded and the archive wiring is present) opens ONE directory picker;
- main creates a **dated archive folder** — `pitchlog-archive-YYYY-MM-DD`
  (the machine's LOCAL calendar date; `-2`, `-3` … when today's folder
  already exists) — inside the picked parent;
- every **loaded session file is copied verbatim** (`fs.promises.copyFile` —
  a byte-for-byte backup of the file as saved, NEVER a re-serialization: the
  copy is recoverable by "Load session" with zero new read-path code, the
  same recoverability law as the R2-C-2 `.bak`);
- a **manifest** (`pitchlog-archive-manifest.json`) written into the folder
  maps every archived file name to its source path (the collision-suffix
  law makes this necessary, not decorative: `match.json` from two folders
  archives as `match.json` + `match-2.json` — only the manifest says which
  is which), records the archive timestamp and the failures;
- the folder opens in the system file manager when at least one file was
  copied (the `exportReportHtml` artifact-opens precedent).

It is NOT a merge, a rename, a re-save or a re-format: the source files are
never modified, never moved, never re-serialized. It is NOT a zip (a plain
folder is openable everywhere, inspectable, and needs no dependency). It
does NOT archive the open tagging session (the menu says every loaded
SESSION FILE — the Season view's loaded matches; the live session keeps its
own Save flow). And it does NOT re-implement path logic on either side: one
module, two consumers.

## 2. House laws (binding)

1. **One implementation, two consumers.** `src/session-archive.js` is the
   ONLY place the archive's naming and planning laws live. The renderer
   calls `collectSessionFiles` + `summarizeOutcome`; the Electron main
   process `require`s the same module (the `session-schema.js` precedent)
   and calls `planArchive` + `archiveFolderName` + `buildArchiveManifest`.
   Main never re-implements a suffix rule; the renderer never sees a
   folder name.
2. **Bytes, not re-serialization.** The archive copies each session file
   with `fs.promises.copyFile` — the ORIGINAL saved bytes, at the ORIGINAL
   schema version, including files saved by older app versions (a backup
   that migrated while copying would not be a backup). No migration, no
   re-stamp, no reordering runs here.
3. **K1 self-disabling wiring.** The Archive button renders `hidden` from
   index.html itself and is revealed ONLY when the loaded-match list is
   non-empty AND the wiring is present (`window.matchtag.archiveSessions`
   is a function AND `window.SessionArchive` exposes the consumed
   functions). Absent bridge (plain web build) or absent module: the
   button stays hidden, the Season view is byte-identical, nothing else
   changes — the established self-disabling law, pinned by a sub-boot.
3a. **Never trust the renderer with a path.** The only paths the renderer
   sends are the `sourceFile` stamps main itself wrote on load (the R2-C-2
   `.bak`-style trust in origin, not in content): main still validates
   every entry through `planArchive` — non-usable entries (non-strings,
   empty, trailing-separator, duplicates) are skipped by the plan and
   reported as failures by the handler, never silently dropped. The
   archive FOLDER is always main's own creation (a directory picker, a
   module-computed dated name); the renderer never suggests a folder.
4. **Local date, not UTC.** The dated folder uses the machine's LOCAL
   calendar date (`getFullYear/getMonth/getDate`), never
   `toISOString()`'s UTC day — an archive made at 23:30 in Addis Ababa
   belongs to the Addis calendar day. The manifest's `archiveDate` IS a
   UTC ISO timestamp (a machine-readable record, not a folder label).
5. **Honest words, counts only.** The toast reports counts exactly:
   all-copied ("N session files copied to DIR"), partial ("N of M …
   copied — K could not be copied (first: REASON)"), none ("no session
   files were copied — …"), and appends the manifest-failure note when the
   manifest could not be written. A user-canceled dialog is SILENT (the
   save-flow convention). No percentages, no new metrics.
6. **Collision laws.** Target names collide case-INSENSITIVELY (a
   case-sensitive plan could produce an uncopyable archive on Windows);
   the suffix goes before the extension (`match.json` → `match-2.json`;
   `README` → `README-2`; a leading-dot-only name has no extension and
   appends at the end). The manifest name is RESERVED first — a session
   file literally named `pitchlog-archive-manifest.json` gets suffixed,
   the manifest never moves. Duplicates collapse by exact string (a
   case-folded duplicate would false-positive on Linux where `a.json` and
   `A.json` are different files).
7. **Basenames are OS-independent.** The module computes basenames by
   splitting on BOTH `/` and `\` (the module must yield the same plan on
   every OS; Node's `path` module is not available in the browser). A
   path whose basename is empty (trailing separator) is not a usable file
   path.
8. **Read-only, pure, deterministic.** The module holds no state, touches
   no DOM, does no I/O, reads no clocks (`now` is always an injected
   parameter; the module throws a `TypeError` on programmer errors — a
   missing or invalid `Date`, a non-array input — the `buildMatchDay`
   loud-error precedent). Two runs produce deep-equal output.

## 3. The module — `window.SessionArchive` / `module.exports`

### 3.1 `collectSessionFiles(matches)` — the renderer's gather

Input: the Season view's loaded `seasonMatches` array. Throws `TypeError`
if `matches` is not an array (programmer error — the caller owns it).

Returns `{ files, duplicates, matchesWithoutFile }`:

- `files` — the usable `sourceFile` strings, in LOADED order, raw
  (never trimmed — a trimmed guess is a different path), exact-string
  duplicates collapsed to the first occurrence;
- `duplicates` — how many entries repeated an already-collected path;
- `matchesWithoutFile` — how many entries had no usable source file
  (missing, null, non-string, empty or whitespace-only).

A usable `sourceFile` is a string whose `trim()` is non-empty. The
renderer's `seasonMatches` always carry one (the loader stamps it), so the
degenerate counts are defensive honesty, never expected states.

### 3.2 `archiveFolderName(now, attempt)` — the dated folder label

`'pitchlog-archive-' + YYYY-MM-DD` (LOCAL date parts, zero-padded), plus
`'-' + attempt` when `attempt > 1`. Throws `TypeError` unless `now` is a
valid `Date` and `attempt` is an integer ≥ 1. Pure string work — the
on-disk collision loop (`access` until free) is main's, bounded 1..99.

### 3.3 `planArchive(files, opts)` — the copy plan

`files`: array of source path strings (the renderer's collected list, or
main's re-validated payload — the SAME function both sides). `opts`
optional; `opts.manifestName` defaults to
`'pitchlog-archive-manifest.json'` and must be a single non-empty path
segment (no separators — `TypeError` otherwise).

Returns `{ manifestName, entries, skipped }`:

- `entries: [{ sourcePath, name }]` in input order — `name` is the
  basename with the collision suffix applied when an earlier entry (or
  the reserved manifest name) already took it case-insensitively;
- `skipped: [{ value?, sourcePath?, reason }]` — `'not a usable file
  path'` (non-string, empty/whitespace, or an empty basename) and
  `'duplicate path'` (an exact-string repeat).

The input array is never mutated; the plan is deterministic. The extension
for suffixing is the last dot in the basename that is not the first
character (`match.session.json` → `match.session-2.json`; `.hidden` →
`.hidden-2`).

### 3.4 `buildArchiveManifest({ now, archived, failed })` — the folder's record

`now`: valid Date (required). `archived`/`failed`: arrays (required — an
array of `{ sourcePath, name }` and of `{ sourcePath, reason }`; the
caller's shapes, passed through verbatim). Throws `TypeError` otherwise.

Returns `{ __manifestVersion: 1, archiveDate: now.toISOString(), fileCount:
archived.length, files: archived, failed }`. Pure data assembly — main
serializes it; the manifest is written AFTER the copies (it records the
outcome, including failures).

### 3.5 `summarizeOutcome(result)` — the toast sentence

`result` is main's return: `{ canceled: true }` (user canceled the
directory dialog — the silent-cancel law) or `{ canceled: false, dir,
archived, failed, manifestError? }`.

- non-object or canceled → `null` (the renderer stays silent);
- all copied → `'Session archive: N session file(s) copied to DIR.'`
  (a missing/unusable `dir` renders as `'the archive folder'`);
- partial → `'Session archive: N of M session files copied to DIR — K
  could not be copied (first: REASON).'` (N = archived, M = archived +
  failed, K = failed; the first failure's reason, `'unknown failure'`
  when absent);
- none copied → `'Session archive: no session files were copied — K could
  not be copied (first: REASON).'`;
- a non-empty `manifestError` appends `' The archive manifest could not
  be written (REASON).'` — the files exist, the record does not, and the
  analyst is told.

The toast renders via `textContent` — the sentence is plain data, never
markup.

## 4. The main-process handler — `sessions:archive`

Registered after `file:exportClipPlaylist` (the folder-dialog precedent).
Flow:

1. Validate the payload through the SAME module: `planArchive(payload
   .files)`. Empty plan (nothing usable — the renderer guards; defensive)
   → `{ canceled: true }` with NO dialog.
2. ONE directory picker: `dialog.showOpenDialog` with
   `['openDirectory', 'createDirectory']`, title "Choose where to save
   the session archive". Canceled → `{ canceled: true }` (silent).
3. The dated folder: `archiveFolderName(new Date(), attempt)` for attempt
   1..99, the first name whose joined path does not exist (`fs.promises
   .access`) wins; `mkdir` it (`recursive: false`). No free name or a
   failed mkdir → the exportCsv convention (error box + `{ canceled:
   true, error }`).
4. Copy every plan entry: `fs.promises.copyFile(sourcePath, join(archiveDir,
   name))`. `ENOENT` → `'source file not found'`; any other error → its
   native message. A per-file failure NEVER aborts the batch (the
   `loadMultipleSessions` skip law) and every failure is reported.
   `plan.skipped` entries are pushed into `failed` with the plan's own
   reason — nothing sent is silently dropped.
5. Write the manifest (the plan's reserved `manifestName`) after the
   copies; a write failure becomes `manifestError` on the result — the
   copied files stay.
6. Open the folder (`shell.openPath(archiveDir)`, best effort) when at
   least one file copied — the artifact-opens precedent.
7. Return `{ canceled: false, dir, archived, failed, manifestError? }`.

The renderer sends ONLY `{ files: [...] }` (an array of path strings) —
the `saveSession` payload convention. Main is covered by static pins in
the UI suite (the handler's presence, the `copyFile` bytes law, the
module `require`, the directory-dialog law) plus the module suite over
every law it consumes — the Electron main process cannot boot in jsdom.

## 5. Renderer hooks

- `index.html`: `<button id="btnArchiveSessions" class="btn btn-ghost"
  hidden …>Archive sessions</button>` in the **Loaded matches** section
  header, after "+ Add match session(s)" — hidden FROM THE MARKUP (a
  plain web boot shows nothing, no renderer code needed).
- `renderSeasonMatchList()` (already called at every season-view open /
  add / remove site) sets the button's `hidden` state: visible only when
  `seasonMatches.length > 0` AND the bridge function AND the module
  functions are present (the K1 gate — law 2.3).
- The click handler: K1 guards (no dead clicks), `collectSessionFiles`,
  the honest zero-file toast ("no loaded match has a session file to
  archive" — defensive, unreachable through the loader), then
  `window.matchtag.archiveSessions({ files })`. A bridge throw toasts
  `'Session archive failed: MESSAGE.'`. The outcome toast is
  `summarizeOutcome`'s sentence, shown when non-null.
- **No new styles** — the standard ghost button next to its sibling.

## 6. Tests (RED-first, the standing discipline)

- `tests/session-archive-check.js` (module suite): dead-default honest
  RED when the module is absent; the collect / folder-name / plan /
  manifest / summarize laws of §3, one oracle per law — local-date
  anti-UTC pin, case-insensitive collision, manifest reservation,
  exact-string duplicate collapse, OS-independent basenames (Windows
  paths planned on Linux), suffix-before-extension, determinism,
  read-only inputs, the `TypeError` contracts, and the jsdom
  `window.SessionArchive` UMD side.
- `tests/session-archive-ui-check.js` (UI suite): the script-slot law in
  index.html; static pins on preload.js (`archiveSessions` →
  `sessions:archive`) and main.js (the handler, `copyFile`, the module
  `require`, the directory dialog); K1 — with the DQ-era stub (no
  `archiveSessions` on the bridge) the button stays hidden and the
  Season view works; engine-present boot reveals it once matches are
  loaded; the payload law (exact loaded order, deduped); the cancel-silent
  law; the all/partial/none toast laws; the bridge-throw toast; remove-a-
  match updates the payload; remove-all re-hides the button; the K1
  sub-boot without the module (rows render, remove works, the rest of
  the view byte-identical).
- **NAMED PIN AMENDMENT:** MS-W1 in `tests/matchday-squad-ui-check.js` —
  the chain gains `session-archive.js` AFTER `data-quality.js` (the
  season-view projection family) and BEFORE `match-analysis.js` /
  `renderer.js` (whose Season view consumes `window.SessionArchive`).
  PUI-1b's pairwise order pin is additive-safe (scout < pp < ma is
  untouched); verified by the full battery.

## 7. Register + docs

Register row `SA` + worklog entry (same commit, the standing law); README
(Season view bullet + battery count) and ANALYST-GUIDE (the Archive
sessions paragraph in the Season view section) extended; the designed
guide regenerated if its Season-view bullet list changes. Battery 75 → 77
suites.
