# PitchLog — YouTube Live Source Specification (V1.0)

**Status:** AUTHORITATIVE — V1.1 (2026-12-07: §11 QA-fix amendment F1). This document is the single build recipe for
**Stage 7 (round 1): YouTube live source — watch + tag live**. It is a
standalone feature spec (the save-flow / spatial-heatmap pattern), not a
match-analysis-dashboard amendment. The builder agent implements against
THIS document; the architect gate-reviews; the owner QA's. Line anchors
below were verified at `941a44f`; the builder re-verifies them at build
time (they may shift if M4 landed first).

**SEQUENCING LAW.** Stage 7 is specified now and implemented ONLY AFTER M4
(the Export-PDF build order, dashboard spec §17) is closed. Waivers do not
overlap: M4's §17.6 waiver expires at M4 close, and this document's §9
waiver activates then. M4 remains the only open build order until its
close record lands.

---

## 1. Owner decisions (ground truth, locked 2026-12-04)

1. **Source:** ANY public YouTube link — the analyst pastes a URL (own
   broadcast or a club/channel stream).
2. **Delay:** accepted — YouTube live runs 10–45+ s behind the real match;
   tags align to the VIDEO being watched, not the physical pitch clock.
   No latency countermeasures in round 1.
3. **After the stream ends:** the SAME link is reviewed as a normal video
   (YouTube's archive/VOD) — review the tagged match against the recording.
4. **Coexistence:** local video files remain a FULL second source; either
   can be loaded at any time.
5. **Round-1 scope:** watch + tag live ONLY. No DVR scrub UI, no
   jump-to-sequence on live, no detached-window YouTube, no quality/latency
   tuning, no multi-stream. Those are round-2 candidates, explicitly OUT.

## 2. Verified architecture facts (this spec is built on these)

- The match clock is a wall-clock accumulator: `getMatchSeconds()` =
  `clockBaseSeconds + (Date.now() - clockStartedAt)/1000`
  (renderer.js:176–179). Tags stamp the running clock; video time feeds
  `getMatchSecondsFromVideo()` = `getCurrentTime() +
  matchClock.videoSyncOffset` (renderer.js:181–184) and the paused-clock
  display path (renderer.js:186–191). `videoSyncOffset` persists in
  `matchClock` and survives save/load (pinned across suites).
- The video time/seek seam ALREADY EXISTS and is the contract to extend:
  `getCurrentTime()` / `getDuration()` / `seekTo(time)`
  (renderer.js:1387–1402, currently branching local vs detached). The file
  header comment at renderer.js:1383–1386 declares this trio the single
  source of truth — transport, tagging, seeks, and exports all route
  through it. Stage 7 adds a THIRD branch: the YouTube embed.
- Local-file loading: `openVideo` → `dialog:openVideo` (main.js:405) →
  `loadVideoFromPath(path, url)` (renderer.js:1364) sets `video.src`,
  enables transport, marks autosave dirty. Error handling uses the
  `videoError` message panel with a relink button (renderer.js:1437–1464).
- Detach is guarded by `!currentVideoPath || isDetached`
  (renderer.js:1477) — a YouTube source sets no `currentVideoPath`.
- CSP is a strict meta policy (index.html:36): `frame-src 'none'` blocks
  every iframe; `script-src 'self'` blocks third-party scripts. Round 1
  amends EXACTLY these two directives (§7.7).
- The renderer is sandboxed behind the matchtag IPC allowlist; Stage 7
  adds ZERO new IPC channels (§7.3).

## 3. Architecture (round 1)

The official YouTube **IFrame Player API** embed — the sanctioned method.
The renderer gains a small source-mode layer:

- `videoSourceMode` ∈ `'none' | 'local' | 'youtube'`.
- `'local'` behaves byte-compatibly with today: same element, same
  transport, same detach/volume/error behavior. Every existing video
  suite keeps passing unmodified (§8).
- `'youtube'`: the `<video>` element is hidden and a new container
  `#youtubePlayerBox` (16:9) hosts the API-created iframe. The
  getCurrentTime/getDuration/seekTo trio and the transport
  (play/pause, scrub, volume, keyboard arrows) dispatch on mode; the
  player's own built-in controls remain visible inside the iframe — both
  control surfaces drive the same player.
- No main-process involvement: the iframe loads directly from YouTube.
  Zero changes to `main.js`, `preload.js`, `detached-video.*`; zero new
  files; zero new npm dependencies (the API script loads from YouTube at
  runtime).

## 4. Out of scope for round 1 (recorded, not built)

DVR scrub UI on live streams; jump-to-event on a live-without-DVR stream;
YouTube in the detached window; stream quality/latency settings; multiple
simultaneous sources; chat/overlays; account/auth features. If
implementation concludes any of these is REQUIRED for round 1 to work:
STOP and report — do not widen the scope silently.

## 5. Laws

**5.1 URL INTAKE.** A URL affordance in the video pane empty state (input
+ Load button, new ids pinned in §8) accepts pasted YouTube links. A pure
renderer-side parser (`parseYouTubeUrl`) extracts the 11-character video
ID from: `youtube.com/watch?v=ID` (with or without extra params),
`youtu.be/ID`, `youtube.com/live/ID`. Valid ID charset: `[A-Za-z0-9_-]{11}`
bounded by non-ID characters. EVERYTHING else is rejected with a clear
message: other hosts, wrong length/charset, empty/whitespace input, and
any scheme-string that is not a plain http(s) YouTube URL (a
`javascript:`/`data:` string is just "invalid URL" — never evaluated).
The parser performs no network calls and never writes to the DOM.

**5.2 EMBED & ERROR HANDLING.** The player is created via the IFrame API
in `#youtubePlayerBox`. Embed-disabled videos (API error codes 101/150)
surface through the EXISTING `videoError` panel pattern: a plain message
("The owner of this video does not allow it to be embedded — pick another
stream"), the URL input remains reachable, transport controls reset to
disabled, and no stale mode is stranded (mode returns to `'none'`).
Playback errors (codes 2/5/100) use the same panel with their own honest
text. The local-file relink button is NOT shown for YouTube sources.

**5.3 ADAPTER LAW.** All video time/seek/transport reads and writes go
through the renderer.js:1387–1402 trio and the existing transport
listeners, now mode-dispatching. YouTube branch: `getCurrentTime()` →
`player.getCurrentTime()`; `getDuration()` → `player.getDuration()`
(returns 0 for a live stream without DVR); `seekTo(t)` →
`player.seekTo(t, true)` ONLY when the source reports seekable (VOD or
DVR-enabled), otherwise a no-op. Player state events map onto the EXISTING
behaviors: play/pause state drives the transport button glyph and the
tally 'live' class exactly as the local `<video>` events do today. The
scrub bar and its keyboard shortcuts are disabled while
`getDuration() === 0`; they function normally on VOD/DVR.

**5.4 CLOCK & TAGGING UNCHANGED.** Match-clock semantics, tagging,
period/stoppage handling, and `videoSyncOffset` persistence are UNTOUCHED.
The YouTube source participates exactly like a local file: with the clock
running, tags stamp the wall clock (the accepted delay reality — the
analyst tags what they see); with the clock paused, `getCurrentMatchSeconds()`
uses video time + offset; the offset input ("matchTime = videoTime +
offset") aligns the two in YouTube mode exactly as in local mode. The
`getMatchSecondsFromVideo()` gate changes from `!currentVideoPath` to a
mode-aware "a video source is loaded" check — its VALUES and persisting
behavior are identical. Zero new engine calls; session/A purity laws
unchanged.

**5.5 EVENT SEEK GUARD.** The seek pathway (`videoTime ?? time`, event
rows, dashboard key rows) routes through `seekTo` and therefore inherits
§5.3: on a live-without-DVR YouTube source a seek attempt is a silent
no-op (no crash, no wrapper call); on VOD/DVR it seeks as today.

**5.6 DETACH STAYS LOCAL-ONLY.** The detach control remains disabled while
a YouTube source is active (the existing `!currentVideoPath` guard plus a
tooltip note: video detach currently supports local files). The detached
window itself is untouched.

**5.7 CSP AMENDMENT (narrow).** index.html:36 gains EXACTLY
`https://www.youtube.com` in `script-src` (the IFrame API script) and in
`frame-src` (the created iframe) — replacing `frame-src 'none'`. No other
directive is widened, no wildcard is introduced, no other host is added.
If real-player QA proves the API additionally requires another directive
or origin (e.g. connect-src), the builder STOPS and reports; it does NOT
loosen the policy on its own.

**5.8 VOD-AFTER-LIVE HONESTY.** The parser accepts any valid video ID —
live or not. When a live stream ends, the same URL subsequently plays as
a normal video (YouTube serves the archive): seek/duration/scrub work,
event seek works. Round 1 builds nothing special for this transition; it
is owner manual-QA territory (§9) and must NOT be blocked by mode logic
(a `'youtube'` source that stops reporting `isLive` keeps working).

**5.9 LOCAL FILES UNCHANGED.** Local-file open, relink, detach/reattach,
volume persistence, error/relink flows, and every existing pin are
byte-compatibly preserved. Local remains a full second source: switching
local ↔ YouTube at any time resets the transport to that source's state
and never strands UI from the other mode.

## 6. Round-1 acceptance reality (owner-facing)

Tags align to the video being watched; YouTube's own delay (10–45+ s) is
inherent and accepted (§1.2). Some videos forbid embedding — the app tells
the analyst rather than showing a broken player (§5.2). Internet access is
required for any YouTube source; offline, local files remain fully usable.

## 7. Test expectations (suite `tests/workspace-ui-check.js`)

New scenario block **YT** with pins **YT1–YT10**, appended following the
suite's own scenario conventions. RED-FIRST: all ten fail against the
pre-build tree; evidence in the commit body. The YouTube player object is
always a spy-stub in jsdom (the §15.6/§17.4 guard pattern — every wrapper
call site is guarded so jsdom harnesses without YouTube never crash).

- **YT1** — parser matrix: accepts `watch?v=` (± extra params), `youtu.be/`,
  `/live/` forms and extracts the exact 11-char ID; rejects other hosts,
  wrong length/charset, empty/whitespace, and non-http(s) scheme strings.
- **YT2** — static CSP pins: the meta policy contains
  `https://www.youtube.com` inside BOTH `script-src` and `frame-src`, and
  contains no `*` and no host other than `www.youtube.com` in those two
  directives (guards against silent over-broadening).
- **YT3** — pane structure: empty state carries the URL input + Load
  button (ids exact); `#youtubePlayerBox` exists, hidden by default; the
  `<video>` element and all local-file affordances unchanged.
- **YT4** — mode switching: loading a stubbed YouTube source hides
  video/empty and shows the box; loading a local file restores the exact
  local layout; no stranded state either direction.
- **YT5** — transport routing: with the stub wrapper, play/pause routes to
  `playVideo`/`pauseVideo`; `seekTo` reaches the wrapper ONLY when
  seekable; with `getDuration() === 0` (live) the scrub bar is disabled
  and seek attempts never reach the wrapper.
- **YT6** — offset law: the offset input updates `matchClock.videoSyncOffset`
  in YouTube mode (spy) and the video-derived match time uses wrapper time
  + offset via the mode-aware gate (§5.4) — values identical to the local
  pathway.
- **YT7** — embed-forbidden: dispatching API error 101 through the
  guarded handler shows the §5.2 message in the existing `videoError`
  panel, resets transport to disabled, returns the URL input to reach, and
  leaves no stranded `'youtube'` mode.
- **YT8** — detach guard: with an active YouTube source the detach control
  is disabled (§5.6); with a local file it is enabled as today.
- **YT9** — event-seek guard: a key-row activate on a live-without-DVR
  YouTube source performs no wrapper seek and does not crash; on a VOD
  stub it seeks `videoTime ?? time` as today.
- **YT10** — purity & persistence: loading/switching sources never mutates
  `session`/`A`; a save after YouTube loading is byte-identical to a save
  after local loading with the same `matchClock` (offset survives; zero
  autosave writes beyond the existing dirty-mark).

**Existing suites must pass UNMODIFIED** — especially
`video-seek-domain-check.js`, `video-volume-check.js`,
`renderer-wiring-check.js`, and every WS scenario in
`workspace-ui-check.js`. If any fails against the built tree, the build is
WRONG — do not edit those pins to pass.

Not jsdom-pinnable (owner manual QA, §12.8 precedent): the real embed,
live latency behavior, the VOD transition, volume persistence across real
player sessions, and CSP behavior in a real window.

## 8. Owner QA (round-1 acceptance)

1. Empty pane shows the URL input; pasting a `watch?v=` URL loads and
   plays the stream inside the pane.
2. `youtu.be/ID` and `/live/ID` forms load the same stream.
3. A garbage URL shows a clear error and does not crash or half-load.
4. An embed-forbidden video shows the honest message; the app stays fully
   usable; a local file still opens afterwards.
5. Tagging while the stream plays: running-clock tags stamp the clock;
   with the clock paused, tags stamp video-time + offset (existing
   behavior, now on the YouTube source).
6. The offset input aligns match time to the stream (same mechanics as
   local files).
7. Transport: play/pause works from BOTH the app buttons and the player's
   own controls; on a live-without-DVR stream the scrub bar is disabled
   and arrow-key seeks are safe no-ops; event-row clicks do not crash.
8. After the stream ends, the SAME link reloads as a normal video: seek,
   scrub, and event seek all work; the tagged session's times line up
   with the recording; switching to a local file and back works; detach
   stays disabled throughout; the volume choice persists.

## 9. Waiver (scoped; activates at M4 close, expires at Stage 7 close)

The builder MAY touch, and may touch ONLY:
- `src/index.html` — the CSP meta line (36) and the video-pane markup for
  the URL affordance + `#youtubePlayerBox`;
- `src/renderer.js` — the video section ONLY: the source-mode layer, the
  parser, the guarded wrapper dispatch, and the §5.2 error handling
  (anchors: the loadVideoFromPath/openVideo block ≈1358–1381, the
  getCurrentTime/getDuration/seekTo trio ≈1387–1402, and the transport/
  error listeners they feed);
- `src/styles.css` — pure append (YouTube box aspect-ratio, mode
  visibility classes, responsive mirrors);
- `tests/workspace-ui-check.js` — the YT scenario + YT1–YT10 append.
Everything else — `main.js`, `preload.js`, `detached-video.*`,
`analytics.js`, `match-analysis.js`, `package.json`, every other suite,
all docs — is FROZEN. Zero new IPC channels. A gate review that finds
drift outside this allowlist FAILS the build.

## 10. Build order & protocol

ONE commit (wiring + pins together; the PUSH-GATE makes a split push
impossible); the commit body carries the pre-build RED evidence
(YT1–YT10 failing, all pre-existing suites green). The architect runs the
independent gate review (spec conformance, waiver scope, battery), then
owner QA (§8), then the worklog close record. Sequencing per the header
law: not before M4 is closed.

## 11. QA FIX F1 — the file:// origin defect (architect-issued 2026-12-07)

**Defect (owner QA, real Electron):** pasting a valid YouTube URL fires
`onError` with code **153** — the §5.2 fallback message renders. The §5.2
machinery worked exactly as designed (honest panel, transport reset, URL
input reachable, no stranded mode); the failure is structural, above the
app.

**Root cause (reproduced in the architect sandbox, both origins):** the
renderer loads via `loadFile` → `window.location.origin === "file://"`.
The IFrame API then OMITS the `origin` parameter from the embed URL (it
only emits real origins), and YouTube's embed refuses a JS-API session
without one — error **153** (an undocumented sibling of 150). Synthetic
origins via `playerVars` are proven useless: `origin=null` → onReady then
153; `origin=file://` → silent hang; `origin=https://www.youtube.com` →
the playback-origin check and the postMessage target can never both be
satisfied from a file:// page. **Catch-22: there is NO renderer-only
fix — the page must be served from a real origin.** The same repro over
`http://127.0.0.1` passes onReady, duration, and playback semantics with
ZERO CSP violations — that configuration is proven end-to-end.

**Sanctioned fix (amends §3's "no main-process involvement", falsified by
the file:// reality):** the main process serves the renderer from a
LOOPBACK http origin.
- `src/main.js`: `http.createServer` bound to **127.0.0.1 only** (never a
  routable interface), port 8931 with increment-on-EADDRINUSE up to 8940;
  static service of the app directory; route
  `/local-media?f=<encodeURIComponent(absolutePath)>` streams local video
  files with **HTTP Range support** (206/416 — seeking depends on it) and
  an extension whitelist (mp4|webm|mkv|mov|m4v|avi|ogv) plus an
  existence/is-file check; the MAIN window loads via
  `loadURL('http://127.0.0.1:<bound>/index.html')` instead of loadFile.
  The DETACHED window stays `loadFile` (file://) — it is local-only per
  §5.6 and MUST NOT change.
- `src/renderer.js` (video section ONLY): a small `mediaUrlFor(absPath)`
  composing the RELATIVE `/local-media?f=…` URL (relative — so the bound
  port never needs to reach the renderer); `video.src` at BOTH local-load
  sites (initial load + reattach) uses it; `currentVideoPath` /
  `currentVideoUrl` semantics unchanged (session save/load and the detach
  handoff keep the absolute path); `handleYouTubeError` maps **153** to
  its own honest §5.2 message ("YouTube refused playback of this
  stream — try another link").
- CSP: NO changes — under the new origin `'self'` IS the loopback server,
  so script/style/media/connect all resolve; the §5.7 YouTube directives
  stand unchanged.
- Security note (accepted residual): the loopback bind and the extension
  whitelist bound the media route; it serves only local files the app
  already obtained through the OS dialog. Single-user local tool.

**Waiver for the fix build (amends §9 for THIS fix only):**
- `src/main.js` — the SERVER + MAIN-WINDOW LOAD PATH ONLY. The IPC
  surface, menus, dialogs, the M4 export pathway, and the detached window
  are FROZEN.
- `src/renderer.js` — the media-URL composition + the 153 mapping ONLY.
- `tests/workspace-ui-check.js` — pins **YTF1–YTF4**, appended after
  YT10.
- Everything else stays frozen. Zero new IPC channels still holds.

**Pins (RED-first):** YTF1 — main.js source: the 127.0.0.1 bind, the
`/local-media` route with Range/206 handling, the extension whitelist,
and `loadURL('http://127.0.0.1` for the MAIN window (loadFile only for
the detached window); YTF2 — renderer source: the relative media-URL
composition feeding BOTH video.src sites; YTF3 — 153 mapped in
`handleYouTubeError`; YTF4 — REGRESSION pin: the detached window still
loads via loadFile (the fix must not touch it). Pre-fix, all four fail;
the commit body carries the evidence. Battery stays 40/40 suites
(workspace 122 → 126). ONE commit; architect gate review; then owner
re-QA: the full §8 list from step 1, PLUS a local video opening,
playing, and SEEKING in the main window (Range proof), detach/reattach of
a local video, and one M4 export sanity.
