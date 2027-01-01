(() => {
  'use strict';

  // ---------- State ----------

  // event: { id, time (seconds), label, subtype, qualifiers: { groupName: value } }
  let events = [];
  let currentVideoPath = null;
  let nextEventId = 1;

  // Stage 7 (round 1, spec §3/§9 of docs/youtube-live-source-specification.md):
  // the video SOURCE MODE. 'local' behaves byte-compatibly with the
  // pre-Stage-7 app (same element, same transport, same detach/volume/error
  // behavior); 'youtube' routes the time/seek/transport trio through the
  // guarded IFrame-API wrapper. Declared here, beside currentVideoPath, so
  // every reader is call-order-safe (the functions live in the video
  // section and hoist).
  let videoSourceMode = 'none';   // 'none' | 'local' | 'youtube'
  let ytPlayer = null;            // the IFrame Player API object (guarded)
  let ytPlayerReady = false;      // the player fired onReady
  let ytPlaying = false;          // last reported player state (glyph truth)
  let ytApiLoading = false;       // the API <script> is in flight
  let ytApiPending = [];          // callbacks queued while it loads

  // Each tag can optionally define:
  //  - subtypes: a single-select list shown as chips after logging (e.g. Progressive/Lateral/Backward)
  //  - qualifierGroups: any number of independent single-select chip groups (e.g. Outcome, Pressure)
  // Tags with neither behave exactly like a flat tag: one click, one instant log.
  let tags = [
    {
      label: 'Goal', key: '1',
      qualifierGroups: [
        { name: 'Body part', options: ['Left foot', 'Right foot', 'Head', 'Other'] },
        // W2-c (NC-14, schema v7 — PitchLog-OWN-GOAL-v1.0): single-option
        // group — absence means a regular attributed goal; `Yes` flags an
        // own goal. Protocol T3 scoring semantics UNCHANGED (own goals stay
        // logged for the benefiting team; the flag is metadata only).
        { name: 'Own goal', options: ['Yes'] },
        // P3 set-piece era (register P3, "corner/set-piece tagging"): Goal
        // gains the SAME Situation group the Shot tag already carries —
        // METADATA-ONLY, exactly the W2-c NC-14 own-goal law: protocol T3
        // scoring semantics UNCHANGED (the flag records only whether the
        // goal came from open play, a set piece, or a penalty; it never
        // touches the scoreboard, the score-state engine, or the minutes
        // ladder). Before this, a converted chance's situation was untaggable
        // — the Shot tag carried Situation but the Goal that followed never
        // could, so set-piece goals were invisible to every read-side view.
        { name: 'Situation', options: ['Open play', 'Set piece', 'Penalty'] }
      ]
    },
    {
      label: 'Shot', key: '2',
      subtypes: ['On target', 'Off target', 'Blocked'],
      qualifierGroups: [
        { name: 'Body part', options: ['Left foot', 'Right foot', 'Head'] },
        { name: 'Situation', options: ['Open play', 'Set piece', 'Penalty'] }
      ]
    },
    {
      label: 'Pass', key: '3',
      // Stage 8 (spec §5): Pass is end-point capable by default.
      endPoint: true,
      subtypes: ['Progressive', 'Lateral', 'Backward', 'Long'],
      qualifierGroups: [
        { name: 'Outcome', options: ['Successful', 'Unsuccessful'] },
        { name: 'Pressure', options: ['Under pressure', 'Free'] }
      ]
    },
    {
      label: 'Foul', key: '4',
      qualifierGroups: [
        { name: 'Zone', options: ['Defensive third', 'Middle third', 'Attacking third'] }
      ]
    },
    { label: 'Card', key: '5', subtypes: ['Yellow', 'Red'] },
    { label: 'Corner', key: '6' },
    { label: 'Sub', key: '7', substitution: true },
    {
      label: 'Possession', key: '8', interval: true,
      qualifierGroups: [
        { name: 'Ended by', options: ['Shot', 'Turnover', 'Foul won', 'Out of play'] }
      ]
    },
    // F1.5: the remaining analytics-canonical labels (metric-spec §1.2,
    // analytics.js TEAM_LABELS) now ship as DEFAULT tags. Before F1.5 they
    // existed only as touchline quick tags that auto-created flat tags on
    // first use — so a desktop-only analyst could never tag them (Press,
    // Duel, Turnover, Chance… metrics silently read zero unless custom tags
    // were hand-built). The metric specification defines every one of these
    // labels as a FLAT tag with no subtypes and no qualifier groups (§1.5
    // outcome table: "none — flat tags"), so each entry below is exactly
    // { label, key } — the same shape the touchline auto-create path
    // produced, now available from both UIs with zero behavioral delta.
    // Key assignments: the original 8 keep keys 1-8 (muscle memory, spec
    // §1.1 table); Press takes '9' and Duel takes '0' (the only free digit
    // keys, giving the two highest-frequency out-of-possession actions
    // keyboard parity with the core eight); the rest are keyless, like
    // user-created custom tags without a key.
    // W2-a (NC-5, schema v6 — PitchLog-SESSION-SCHEMA-v1.0): Chance is the
    // FIRST analytics-canonical label to leave the flat §1.5 shape — it
    // gains the single-select `Size: {Big, Regular}` group so big chances
    // are separable from chances created (metric-spec NC-5). The F1.5
    // "flat tags" law above predates the scheduled wave-2 taxonomy change;
    // historical events without a Size value stay UNKNOWN (the migration
    // and analytics never infer). W2-b (Press Context) and W2-c (Goal
    // own-goal) follow on the same machinery.
    {
      label: 'Chance', key: '',
      qualifierGroups: [
        { name: 'Size', options: ['Big', 'Regular'] }
      ]
    },
    { label: 'Cross', key: '', endPoint: true },
    { label: 'Key Pass', key: '', endPoint: true },
    {
      label: 'Press', key: '9',
      // W2-b (NC-9, schema v8 — PitchLog-PRESS-CONTEXT-v1.0): the three
      // standard pressing phases as a single-select group. Contexts are
      // countable classes (NC-9's success ratio stays deferred — no
      // opportunity denominator exists; spec §2).
      qualifierGroups: [
        { name: 'Context', options: ['Set press', 'Counter-press', 'Rest-defence'] }
      ]
    },
    { label: 'Press Win', key: '' },
    { label: 'Turnover', key: '' },
    { label: 'Recovery', key: '' },
    { label: 'Interception', key: '' },
    { label: 'Duel', key: '0' },
    { label: 'Positive Transition', key: '' },
    { label: 'Negative Transition', key: '' }
  ];

  // R2-E Phase 3 (persistent tag library): a PRISTINE deep copy of the
  // untouched default set, captured before anything can mutate or replace
  // the working array (in-place tag edits mutate the working objects — a
  // reference would leak those edits back into "defaults").
  // buildDefaultTags() hands out fresh deep clones: used at startup when
  // no library file exists yet, by "Restore default tags", and as the
  // comparison base for the restore-confirmation message. The literal
  // above stays the single source of truth for the default set.
  const DEFAULT_TAGS_PRISTINE = cloneTags(tags);
  function buildDefaultTags() { return cloneTags(DEFAULT_TAGS_PRISTINE); }

  // R2-E Phase 1 (tag customization foundation): the default labels are the
  // canonical analytical vocabulary — analytics.js buckets metrics by these
  // label strings (TEAM_LABELS / metric spec §1.2) and Touchline Mode's
  // QUICK_TAGS look tags up by them. Captured BEFORE any session load so
  // rename protection works no matter what a loaded session contains.
  const DEFAULT_TAG_LABELS = new Set(tags.map((t) => t.label));

  // R2-E Phase 3: the SESSION-START TAG BASELINE — replaces the Phase 1
  // pristine-default signature as the hasAutosavableWork() comparison
  // base. The baseline is recaptured whenever the working tag set is
  // (re)established: startup library load, manual session load, autosave
  // recovery, and restore-defaults. A customized LIBRARY therefore boots
  // clean (no phantom "autosavable work" from state that is already
  // durably persisted in tags.json), while any tag edit made during the
  // session still differs from the baseline and counts as autosavable
  // work exactly as before (in-place edits included — the Phase 1 goal).
  let tagsBaselineSignature = JSON.stringify(tags);
  let tagsBaselineLength = tags.length;

  function captureTagsBaseline() {
    tagsBaselineSignature = JSON.stringify(tags);
    tagsBaselineLength = tags.length;
  }

  // =========================================================================
  // W2-f INCREMENT 2 (renderer decomposition, quiet stage): the tag/outcome
  // domain core — outcome semantics (OUTCOME_APPLICABLE / OUTCOME_DISPLAY +
  // the three outcome helpers), the blank match-clock shape, the tag model
  // (TAG_SIZES / normalizeTagFields / isActiveTag / tagHasDetails), deep
  // clone, pitch zone geometry (PITCH_* / clamp01 / locationZone) and the
  // tag-modal qualifiers-text parser — moved verbatim to src/tag-core.js
  // (window.TagCore — pure: no renderer state, no DOM). Thin same-name
  // delegates keep every renderer call site unchanged.
  function cloneTag(tag) { return window.TagCore.cloneTag(tag); }
  function cloneTags(list) { return window.TagCore.cloneTags(list); }
  function outcomeApplies(label) { return window.TagCore.outcomeApplies(label); }
  function outcomeDisplayLabel(label, value) { return window.TagCore.outcomeDisplayLabel(label, value); }
  function outcomeCsvValue(ev) { return window.TagCore.outcomeCsvValue(ev); }
  function blankMatchClock() { return window.TagCore.blankMatchClock(); }
  function tagHasDetails(tag) { return window.TagCore.tagHasDetails(tag); }
  function normalizeTagFields(tag) { return window.TagCore.normalizeTagFields(tag); }
  function isActiveTag(tag) { return window.TagCore.isActiveTag(tag); }
  function clamp01(n) { return window.TagCore.clamp01(n); }
  function locationZone(x, y) { return window.TagCore.locationZone(x, y); }
  function parseQualifiersText(text) { return window.TagCore.parseQualifiersText(text); }

  // ---------- Match clock (independent of video) ----------
  // Timestamp-based: clockStartedAt (ms epoch), clockBaseSeconds, clockRunning.
  // The setInterval display timer ONLY refreshes the UI — never advances time.

  const PERIOD_LABELS = {
    'PRE_MATCH': 'Pre-match', '1H': '1st Half', 'HT': 'Half-time',
    '2H': '2nd Half', 'FT': 'Full-time', 'ET1': 'ET 1st Half',
    'ET_HT': 'ET Half-time', 'ET2': 'ET 2nd Half'
  };


  let matchClock = blankMatchClock();

  function getMatchSeconds() {
    if (!matchClock.clockRunning || matchClock.clockStartedAt === null) return matchClock.clockBaseSeconds;
    return matchClock.clockBaseSeconds + (Date.now() - matchClock.clockStartedAt) / 1000;
  }

  function getMatchSecondsFromVideo() {
    // §5.4 (Stage 7): the mode-aware "a video source is loaded" check — a
    // YouTube source participates exactly like a local file. For local
    // (attached or detached) the check and VALUES are identical to before.
    if (!videoSourceIsLoaded()) return null;
    return getCurrentTime() + matchClock.videoSyncOffset;
  }

  function getCurrentMatchSeconds() {
    if (matchClock.clockRunning) return getMatchSeconds();
    const fromVideo = getMatchSecondsFromVideo();
    if (fromVideo !== null && fromVideo > 0) return fromVideo;
    return matchClock.clockBaseSeconds;
  }

  function formatMatchClock(seconds, period) {
    if (!period || period === 'PRE_MATCH') return '00:00';
    const s = Math.max(0, Math.floor(seconds));
    const pad = (n) => String(n).padStart(2, '0');
    let boundary = 0;
    if (period === '1H' || period === 'HT') boundary = 45 * 60;
    else if (period === '2H' || period === 'FT') boundary = 90 * 60;
    else if (period === 'ET1' || period === 'ET_HT') boundary = 105 * 60;
    else if (period === 'ET2') boundary = 120 * 60;
    if (s > boundary && (period === '1H' || period === '2H' || period === 'ET1' || period === 'ET2')) {
      return `${Math.floor(boundary / 60)}+${s - boundary}`;
    }
    return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  }

  function formatOfficialMinute(seconds, period) {
    if (!period || period === 'PRE_MATCH') return 0;
    const s = Math.max(0, Math.floor(seconds));
    let boundary = 0;
    if (period === '1H' || period === 'HT') boundary = 45 * 60;
    else if (period === '2H' || period === 'FT') boundary = 90 * 60;
    else if (period === 'ET1' || period === 'ET_HT') boundary = 105 * 60;
    else if (period === 'ET2') boundary = 120 * 60;
    if (s > boundary && (period === '1H' || period === '2H' || period === 'ET1' || period === 'ET2')) {
      return Math.floor(boundary / 60) + Math.ceil((s - boundary) / 60);
    }
    return Math.ceil(s / 60);
  }

  function startMatchClock() {
    if (matchClock.clockRunning) return;
    // P1 polish round (register P1-a): Start never runs the clock during a
    // break (HT / ET_HT) or after full time — those states have their own
    // dedicated buttons (Start 2nd Half / Start Extra Time / Start ET 2nd
    // Half via startNextHalf); a running break clock inflates the match
    // timeline while the period label stays frozen (live-observed on the
    // Pages build 2026-12-20). Button-level rule mirrored in
    // renderMatchClock — FT was already guarded there; HT / ET_HT join it.
    if (matchClock.period === 'HT' || matchClock.period === 'ET_HT' || matchClock.period === 'FT') return;
    if (matchClock.period === 'PRE_MATCH') matchClock.period = '1H';
    matchClock.clockStartedAt = Date.now();
    matchClock.clockRunning = true;
    renderMatchClock(); markAutosaveDirty();
  }

  function pauseMatchClock() {
    if (!matchClock.clockRunning) return;
    matchClock.clockBaseSeconds = getMatchSeconds();
    matchClock.clockStartedAt = null;
    matchClock.clockRunning = false;
    renderMatchClock(); markAutosaveDirty();
  }

  function endHalf() {
    if (matchClock.clockRunning) {
      matchClock.clockBaseSeconds = getMatchSeconds();
      matchClock.clockStartedAt = null;
      matchClock.clockRunning = false;
    }
    if (matchClock.period === '1H') { matchClock.clockBaseSeconds = 45 * 60; matchClock.period = 'HT'; }
    else if (matchClock.period === '2H') { matchClock.clockBaseSeconds = 90 * 60; matchClock.period = 'FT'; }
    else if (matchClock.period === 'ET1') { matchClock.clockBaseSeconds = 105 * 60; matchClock.period = 'ET_HT'; }
    else if (matchClock.period === 'ET2') { matchClock.clockBaseSeconds = 120 * 60; matchClock.period = 'FT'; }
    renderMatchClock(); markAutosaveDirty();
  }

  function startNextHalf() {
    if (matchClock.period === 'HT') { matchClock.period = '2H'; matchClock.clockBaseSeconds = 45 * 60; }
    else if (matchClock.period === 'FT') { matchClock.period = 'ET1'; matchClock.clockBaseSeconds = 90 * 60; }
    else if (matchClock.period === 'ET_HT') { matchClock.period = 'ET2'; matchClock.clockBaseSeconds = 105 * 60; }
    else return;
    matchClock.clockStartedAt = Date.now();
    matchClock.clockRunning = true;
    renderMatchClock(); markAutosaveDirty();
  }

  let clockDisplayTimer = null;
  function startClockDisplayTimer() {
    if (clockDisplayTimer) return;
    clockDisplayTimer = setInterval(() => {
      if (matchClock.clockRunning) {
        renderMatchClock();
        if (touchlineMode) renderTouchlineAll();
      }
    }, 250);
  }

  function renderMatchClock() {
    const clockEl = document.getElementById('matchClockDisplay');
    const periodEl = document.getElementById('matchPeriodDisplay');
    if (clockEl) clockEl.textContent = formatMatchClock(getCurrentMatchSeconds(), matchClock.period);
    if (periodEl) periodEl.textContent = PERIOD_LABELS[matchClock.period] || matchClock.period;
    const btnStart = document.getElementById('btnClockStart');
    const btnPause = document.getElementById('btnClockPause');
    const btnEndHalf = document.getElementById('btnClockEndHalf');
    const btnNextHalf = document.getElementById('btnClockNextHalf');
    // P1 polish round (register P1-a): HT / ET_HT join FT on the Start
    // disable rule — during a break the big Start button must be inert
    // (the dedicated Next Half button is the only way out).
    if (btnStart) btnStart.disabled = matchClock.clockRunning || matchClock.period === 'FT'
      || matchClock.period === 'HT' || matchClock.period === 'ET_HT';
    if (btnPause) btnPause.disabled = !matchClock.clockRunning;
    if (btnEndHalf) btnEndHalf.disabled = matchClock.period === 'PRE_MATCH' || matchClock.period === 'HT' || matchClock.period === 'FT' || matchClock.period === 'ET_HT';
    if (btnNextHalf) {
      btnNextHalf.disabled = !(matchClock.period === 'HT' || matchClock.period === 'FT' || matchClock.period === 'ET_HT');
      if (matchClock.period === 'HT') btnNextHalf.textContent = 'Start 2nd Half';
      else if (matchClock.period === 'FT') btnNextHalf.textContent = 'Start Extra Time';
      else if (matchClock.period === 'ET_HT') btnNextHalf.textContent = 'Start ET 2nd Half';
      else btnNextHalf.textContent = 'Next Half';
    }
  }

  // ---------- Elements ----------

  const video = document.getElementById('video');
  const videoEmpty = document.getElementById('videoEmpty');
  const videoErrorMsg = document.getElementById('videoErrorMsg');
  const videoDetachedMsg = document.getElementById('videoDetachedMsg');
  const btnDetachVideo = document.getElementById('btnDetachVideo');
  const btnReattachVideo = document.getElementById('btnReattachVideo');
  const tally = document.getElementById('tally');

  const btnOpenVideo = document.getElementById('btnOpenVideo');
  const btnOpenVideoEmpty = document.getElementById('btnOpenVideoEmpty');
  const btnLoadSession = document.getElementById('btnLoadSession');
  const btnSaveSession = document.getElementById('btnSaveSession');
  const btnExportCsv = document.getElementById('btnExportCsv');
  const btnAddCustom = document.getElementById('btnAddCustom');

  const btnPlayPause = document.getElementById('btnPlayPause');
  const timecodeEl = document.getElementById('timecode');
  const durationEl = document.getElementById('duration');
  const scrub = document.getElementById('scrub');
  // Stage 3 F2: the timeline-strip element refs are GONE with the strip
  // itself. Event seeking still flows through the event-list rows, the
  // scrub bar, the arrow keys and the detail panel — all of which read
  // the event model directly.
  const speed = document.getElementById('speed');
  const volumeMuteBtn = document.getElementById('volumeMuteBtn');
  const volumeIcon = document.getElementById('volumeIcon');
  const videoVolumeSlider = document.getElementById('videoVolumeSlider');

  // ---------- Stage 3 workspace elements (F1 top bar / F4 splitter / F5 pitch dock) ----------

  const topbarEl = document.getElementById('topbar');
  const btnHideTopbar = document.getElementById('btnHideTopbar');
  const btnShowTopbar = document.getElementById('btnShowTopbar');

  const videoPaneEl = document.querySelector('.video-pane');
  const videoFrameEl = document.querySelector('.video-frame');
  const transportEl = document.querySelector('.video-pane .transport');
  const tagpanelEl = document.querySelector('.video-pane .tagpanel');
  const splitterEl = document.getElementById('videoTagSplitter');

  const pitchDockEl = document.getElementById('pitchDock');
  const pitchDockSvgEl = document.getElementById('pitchDockSvg');
  const pitchDockReadoutEl = document.getElementById('pitchDockReadout');
  const pitchDockLabelEl = document.getElementById('pitchDockLabel');
  const pitchDockGripEl = document.getElementById('pitchDockGrip');

  const tagButtonsEl = document.getElementById('tagButtons');
  const eventListEl = document.getElementById('eventList');
  const eventCountEl = document.getElementById('eventCount');
  const eventSearchInput = document.getElementById('eventSearchInput');
  const eventTypeFilter = document.getElementById('eventTypeFilter');
  const eventFilterCountEl = document.getElementById('eventFilterCount');
  const tabEvents = document.getElementById('tabEvents');
  const tabStats = document.getElementById('tabStats');
  const tabAnalytics = document.getElementById('tabAnalytics');
  const statsPanelEl = document.getElementById('statsPanel');
  const statsContentEl = document.getElementById('statsContent');
  const analyticsPanelEl = document.getElementById('analyticsPanel');
  const analyticsContentEl = document.getElementById('analyticsContent');
  const btnUndo = document.getElementById('btnUndo');

  const detailPanel = document.getElementById('detailPanel');

  const addTagModal = document.getElementById('addTagModal');
  const addTagModalTitle = document.getElementById('addTagModalTitle');
  const newTagName = document.getElementById('newTagName');
  const newTagKey = document.getElementById('newTagKey');
  const newTagModCtrl = document.getElementById('newTagModCtrl');
  const newTagModShift = document.getElementById('newTagModShift');
  const newTagModAlt = document.getElementById('newTagModAlt');
  const newTagSubtypes = document.getElementById('newTagSubtypes');
  const newTagQualifiers = document.getElementById('newTagQualifiers');
  const newTagIsInterval = document.getElementById('newTagIsInterval');
  // Stage 8 (spec §5): end-point capability checkbox in the tag editor.
  const newTagEndPoint = document.getElementById('newTagEndPoint');
  const newTagUseColor = document.getElementById('newTagUseColor');
  const newTagColor = document.getElementById('newTagColor');
  const newTagSize = document.getElementById('newTagSize');
  const addTagError = document.getElementById('addTagError');
  const btnCancelAddTag = document.getElementById('btnCancelAddTag');
  const btnConfirmAddTag = document.getElementById('btnConfirmAddTag');
  const btnDeleteTag = document.getElementById('btnDeleteTag');
  // R2-E Phase 2A (ruling R8): Clear button — resets key + all modifier
  // checkboxes to NONE (keyless) in the tag modal.
  const btnClearShortcut = document.getElementById('btnClearShortcut');

  // R2-E Phase 3: Restore-default-tags button (lives in the Add/Edit Tag
  // modal — the single tag-management surface; no parallel UI). Resets the
  // persistent global library (tags.json) after a strong confirmation.
  const btnRestoreDefaultTags = document.getElementById('btnRestoreDefaultTags');

  // R2-E Phase 1: the tag safety-confirmation modal (rename relink / delete).
  const tagConfirmModal = document.getElementById('tagConfirmModal');
  const tagConfirmText = document.getElementById('tagConfirmText');
  const btnTagConfirmYes = document.getElementById('btnTagConfirmYes');
  const btnTagConfirmNo = document.getElementById('btnTagConfirmNo');

  const btnExportClips = document.getElementById('btnExportClips');
  const clipExportModal = document.getElementById('clipExportModal');
  const clipPreRoll = document.getElementById('clipPreRoll');
  const clipPostRoll = document.getElementById('clipPostRoll');
  const btnCancelClipExport = document.getElementById('btnCancelClipExport');
  const btnConfirmClipExport = document.getElementById('btnConfirmClipExport');

  const btnManageSquad = document.getElementById('btnManageSquad');
  const squadModal = document.getElementById('squadModal');
  const squadListEl = document.getElementById('squadList');
  const squadBulkInput = document.getElementById('squadBulkInput');
  const btnAddSquadBulk = document.getElementById('btnAddSquadBulk');
  const btnCloseSquadModal = document.getElementById('btnCloseSquadModal');

  const btnMatchSetup = document.getElementById('btnMatchSetup');
  const matchSetupModal = document.getElementById('matchSetupModal');
  const matchSummaryEl = document.getElementById('matchSummary');
  const matchCompetition = document.getElementById('matchCompetition');
  const matchDate = document.getElementById('matchDate');
  const matchOpponent = document.getElementById('matchOpponent');
  const matchVenue = document.getElementById('matchVenue');
  const matchHomeAway = document.getElementById('matchHomeAway');
  const matchOurScore = document.getElementById('matchOurScore');
  const matchOpponentScore = document.getElementById('matchOpponentScore');
  const matchFormation = document.getElementById('matchFormation');
  const lineupSlotsEl = document.getElementById('lineupSlots');
  const btnCancelMatchSetup = document.getElementById('btnCancelMatchSetup');
  const btnSaveMatchSetup = document.getElementById('btnSaveMatchSetup');
  // DM-1b (§8.4): the auto-link window input in the Match setup modal
  // (Tagging options). A session OPTION, not matchInfo data.
  const matchLinkWindow = document.getElementById('matchLinkWindow');
  // DM-2b (§10.1): the recorded-opponent-line inputs (0–100 shown; the
  // stored value is the x-fraction). Resolved by id in syncLineInputs /
  // writeOpponentLinesFromInputs as well, so the lookups stay one law.
  const matchLine1H = document.getElementById('matchLine1H');
  const matchLine2H = document.getElementById('matchLine2H');
  const matchLineET1 = document.getElementById('matchLineET1');
  const matchLineET2 = document.getElementById('matchLineET2');

  // R3-B Stage 1 — Matchday squads modal (our-team panel).
  const btnMatchdaySquad = document.getElementById('btnMatchdaySquad');
  const matchdaySquadModal = document.getElementById('matchdaySquadModal');
  const matchdaySquadCountsEl = document.getElementById('matchdaySquadCounts');
  const matchdaySquadXiHintEl = document.getElementById('matchdaySquadXiHint');
  const matchdaySquadXiEl = document.getElementById('matchdaySquadXi');
  const matchdaySquadListEl = document.getElementById('matchdaySquadList');
  const matchdaySquadAddListEl = document.getElementById('matchdaySquadAddList');
  const btnAddAllMatchdaySquad = document.getElementById('btnAddAllMatchdaySquad');
  const btnCloseMatchdaySquad = document.getElementById('btnCloseMatchdaySquad');
  // R3-B Stage 2 — opponent panel (second zone of the SAME modal).
  const matchdaySquadOppCountsEl = document.getElementById('matchdaySquadOppCounts');
  const matchdaySquadOppListEl = document.getElementById('matchdaySquadOppList');
  const matchdaySquadOppNameEl = document.getElementById('matchdaySquadOppName');
  const matchdaySquadOppNumberEl = document.getElementById('matchdaySquadOppNumber');
  const btnAddMatchdaySquadOpp = document.getElementById('btnAddMatchdaySquadOpp');

  const btnPitchMap = document.getElementById('btnPitchMap');
  const pitchMapModal = document.getElementById('pitchMapModal');
  const pitchMapTagFilter = document.getElementById('pitchMapTagFilter');
  const pitchMapPlayerFilter = document.getElementById('pitchMapPlayerFilter');
  // SP-V6: the modal's team filter uses the v3 team semantics ('our' /
  // 'opponent' / unattributed) — the legacy `side` field stays untouched in
  // the data model; only the filter source field changed.
  const pitchMapTeamFilter = document.getElementById('pitchMapTeamFilter');
  const pitchMapZonesToggle = document.getElementById('pitchMapZonesToggle');
  const pitchMapSvg = document.getElementById('pitchMapSvg');
  const pitchMapLegend = document.getElementById('pitchMapLegend');
  const pitchMapCount = document.getElementById('pitchMapCount');
  const btnClosePitchMap = document.getElementById('btnClosePitchMap');

  const btnSeasonView = document.getElementById('btnSeasonView');
  const seasonModal = document.getElementById('seasonModal');
  const btnCloseSeasonModal = document.getElementById('btnCloseSeasonModal');
  const btnAddSeasonMatches = document.getElementById('btnAddSeasonMatches');
  const btnArchiveSessions = document.getElementById('btnArchiveSessions');
  const seasonMatchListEl = document.getElementById('seasonMatchList');
  const seasonStatsContentEl = document.getElementById('seasonStatsContent');
  const seasonShotMapEl = document.getElementById('seasonShotMap');
  const seasonShotMapOpponentSel = document.getElementById('seasonShotMapOpponent');
  const seasonShotMapSummaryEl = document.getElementById('seasonShotMapSummary');
  const seasonDataQualityEl = document.getElementById('seasonDataQuality');
  const btnExportSeasonCsv = document.getElementById('btnExportSeasonCsv');
  const btnExportSeasonPlayerCsv = document.getElementById('btnExportSeasonPlayerCsv');
  const btnExportSeasonCoachReport = document.getElementById('btnExportSeasonCoachReport');
  const seasonReportTeamNameInput = document.getElementById('seasonReportTeamName');

  // Recovery modal + autosave toast elements
  const recoveryModal = document.getElementById('recoveryModal');
  const recoveryDetails = document.getElementById('recoveryDetails');
  const btnRecoverAutosave = document.getElementById('btnRecoverAutosave');
  const btnDiscardRecovery = document.getElementById('btnDiscardRecovery');
  const autosaveToast = document.getElementById('autosaveToast');
  const autosaveToastText = document.getElementById('autosaveToastText');
  const autosaveToastClose = document.getElementById('autosaveToastClose');

  // Dirty-state indicator + unsaved-changes confirm modal
  const dirtyIndicator = document.getElementById('dirtyIndicator');
  const dirtyDot = dirtyIndicator ? dirtyIndicator.querySelector('.dirty-dot') : null;
  const dirtyLabel = dirtyIndicator ? dirtyIndicator.querySelector('.dirty-label') : null;
  const unsavedConfirmModal = document.getElementById('unsavedConfirmModal');
  const btnUnsavedSave = document.getElementById('btnUnsavedSave');
  const btnUnsavedDiscard = document.getElementById('btnUnsavedDiscard');
  const btnUnsavedCancel = document.getElementById('btnUnsavedCancel');

  // Load-session confirm modal (data-loss guard on btnLoadSession — see the
  // guard and modal wiring in the Session save/load section below).
  const loadConfirmModal = document.getElementById('loadConfirmModal');
  const btnLoadConfirmCancel = document.getElementById('btnLoadConfirmCancel');
  const btnLoadConfirmProceed = document.getElementById('btnLoadConfirmProceed');

  // ---------- Squad roster (persists across matches, separate from tags/events) ----------

  let squad = []; // { id, number, name }
  let nextPlayerId = 1;

  // generatePlayerId(): returns a `player_<n>` id guaranteed unique
  // against ALL existing squad ids — any format, including imported ids
  // outside the player_<digits> pattern — and advances nextPlayerId.
  // (Uniqueness no longer relies solely on the one-time numeric recompute
  // at startup; it is re-checked against the live squad at every add.)
  function generatePlayerId() {
    const result = window.Integrity.nextFreePlayerId(squad.map((p) => String(p.id)), nextPlayerId);
    nextPlayerId = result.next;
    return result.id;
  }

  // persistSquad(): writes the squad to disk via the main process and
  // surfaces failures via the autosave toast (reused for squad errors).
  async function persistSquad() {
    const ok = await window.matchtag.saveSquad(squad);
    if (!ok) {
      showAutosaveToast('Could not save the squad roster. Check disk space and file permissions.');
    }
    return ok;
  }

  function renderSquadList() {
    if (squad.length === 0) {
      squadListEl.innerHTML = '<div class="squad-empty-note">No players added yet — use the box below.</div>';
      return;
    }
    squadListEl.innerHTML = '';
    squad.forEach((p) => {
      const chip = document.createElement('div');
      chip.className = 'squad-chip';
      chip.innerHTML = `
        ${p.number ? `<span class="squad-number">${escapeHtml(p.number)}</span>` : ''}
        <span>${escapeHtml(p.name)}</span>
        <button class="squad-chip-remove" title="Remove">✕</button>
      `;
      chip.querySelector('.squad-chip-remove').addEventListener('click', async () => {
        squad = squad.filter((x) => x.id !== p.id);
        renderSquadList();
        await persistSquad();
        markAutosaveDirty();
      });
      squadListEl.appendChild(chip);
    });
  }

  function openSquadModal() {
    renderSquadList();
    squadBulkInput.value = '';
    squadModal.style.display = 'flex';
  }

  function closeSquadModal() {
    squadModal.style.display = 'none';
  }

  btnManageSquad.addEventListener('click', openSquadModal);
  btnCloseSquadModal.addEventListener('click', closeSquadModal);

  btnAddSquadBulk.addEventListener('click', async () => {
    const lines = squadBulkInput.value.split('\n').map((l) => l.trim()).filter(Boolean);
    lines.forEach((line) => {
      const commaIdx = line.indexOf(',');
      let number = '';
      let name = line;
      if (commaIdx !== -1) {
        number = line.slice(0, commaIdx).trim();
        name = line.slice(commaIdx + 1).trim();
      }
      if (!name) return;
      squad.push({ id: generatePlayerId(), number, name });
    });
    squadBulkInput.value = '';
    renderSquadList();
    await persistSquad();
    markAutosaveDirty();
  });

  // ---------- Match setup (metadata + formation/starting XI) ----------

  const FORMATIONS = {
    '4-4-2': ['GK', 'RB', 'CB', 'CB', 'LB', 'RM', 'CM', 'CM', 'LM', 'ST', 'ST'],
    '4-3-3': ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'CM', 'CM', 'RW', 'ST', 'LW'],
    '4-2-3-1': ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'CDM', 'CAM', 'RW', 'LW', 'ST'],
    '3-5-2': ['GK', 'CB', 'CB', 'CB', 'RWB', 'CM', 'CM', 'CM', 'LWB', 'ST', 'ST'],
    '3-4-3': ['GK', 'CB', 'CB', 'CB', 'RM', 'CM', 'CM', 'LM', 'RW', 'ST', 'LW'],
    '5-3-2': ['GK', 'RWB', 'CB', 'CB', 'CB', 'LWB', 'CM', 'CM', 'CM', 'ST', 'ST'],
    '4-1-4-1': ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'RM', 'CM', 'CM', 'LM', 'ST']
  };

  function blankMatchInfo() {
    return {
      competition: '', date: '', opponent: '', venue: '', homeAway: 'home',
      ourScore: '', opponentScore: '', formation: '', startingXI: []
    };
  }

  let matchInfo = blankMatchInfo();

  // ---------- Matchday roster (R3-A — data model only, NO UI) ----------
  //
  // The match-scoped two-team roster { our: […], opponent: […] } where every
  // entry is the canonical six-field player
  // { playerId, displayName, shirtNumber, position, role, status } with
  // status ∈ { starter, bench, on, substituted }. R3-A deliberately ships
  // the data model + persistence + this programmatic mutation path ONLY:
  //   - no roster UI (no selector redesign — the squad modal and detail
  //     chips are untouched);
  //   - no substitution transitions (statuses change only through the
  //     explicit mutators below; the Sub tag stays event-only);
  //   - opponent entries are strictly isolated from the GLOBAL squad
  //     (`squad` / squad.json): nothing here ever adds to `squad` or calls
  //     persistSquad(). Opponent ids live in the match_opp_* namespace,
  //     generated collision-safe against roster + squad + event ids.
  //   - startingXI stays exactly what it is (a formation-slot → playerId
  //     mapping on matchInfo); roster data never rewrites it, and roster
  //     entries are never manufactured from historical events.
  let matchRoster = window.Roster.emptyMatchRoster();

  // Collision-safe opponent-id generation against the FULL universe of ids
  // known to this session (roster both sides + global squad + every player
  // reference in the event log).
  function generateMatchOpponentId() {
    return window.Roster.generateOpponentId(
      window.Roster.collectPlayerIds({ matchRoster: matchRoster, squad: squad, events: events })
    );
  }

  // Matchday resolver (R3-A contract): our-team ids resolve through the
  // match roster overlay first, then the global squad; opponent
  // (match_opp_*) ids resolve through the opponent roster ONLY (never the
  // squad); anything else is null. Exposed read-only via
  // window.matchRosterApi.resolve.
  function resolveMatchdayPlayer(playerId) {
    return window.Roster.resolveMatchPlayer(playerId, matchRoster, squad);
  }

  // Mutations (programmatic path — the sanctioned R3-A way to change roster
  // data without UI). Every successful mutation marks the session dirty so
  // the debounced autosave picks the roster up (see hasAutosavableWork).
  // A no-op (nothing changed) does not dirty the session.
  function upsertMatchRosterPlayer(side, rawPlayer) {
    const player = window.Roster.upsertPlayer(matchRoster, side, rawPlayer, generateMatchOpponentId);
    if (player) markAutosaveDirty();
    return player;
  }

  function removeMatchRosterPlayer(side, playerId) {
    const removed = window.Roster.removePlayer(matchRoster, side, playerId);
    if (removed) markAutosaveDirty();
    return removed;
  }

  function setMatchRoster(rawRoster) {
    const next = window.Roster.normalizeMatchRoster(rawRoster);
    if (JSON.stringify(next) === JSON.stringify(matchRoster)) return false;
    matchRoster = next;
    markAutosaveDirty();
    return true;
  }

  // Read-only integration/test surface (NOT UI — no DOM). Gives harnesses
  // and future features the pure mutation path without any visual change.
  window.matchRosterApi = {
    get: () => window.Roster.normalizeMatchRoster(matchRoster),
    upsertPlayer: upsertMatchRosterPlayer,
    removePlayer: removeMatchRosterPlayer,
    setRoster: setMatchRoster,
    generateOpponentId: generateMatchOpponentId,
    resolve: resolveMatchdayPlayer,
    isSessionDirty: () => sessionDirty
  };

  function renderMatchSummary() {
    const parts = [];
    if (matchInfo.opponent) parts.push(`vs ${matchInfo.opponent}`);
    if (matchInfo.homeAway) {
      parts.push(matchInfo.homeAway === 'home' ? 'Home' : matchInfo.homeAway === 'away' ? 'Away' : 'Neutral');
    }
    if (matchInfo.ourScore !== '' && matchInfo.opponentScore !== '' && matchInfo.ourScore != null && matchInfo.opponentScore != null) {
      parts.push(`${matchInfo.ourScore}–${matchInfo.opponentScore}`);
    }
    if (matchInfo.date) parts.push(matchInfo.date);
    if (matchInfo.formation) parts.push(matchInfo.formation);
    matchSummaryEl.textContent = parts.join(' · ');
    renderScoreboard();
  }

  function renderScoreboard() {
    const scoreEl = document.getElementById('scoreboardDisplay');
    const stateEl = document.getElementById('scoreStateDisplay');
    if (scoreEl) scoreEl.textContent = `${matchClock.scoreFor} — ${matchClock.scoreAgainst}`;
    if (stateEl) {
      let state = 'draw';
      if (matchClock.scoreFor > matchClock.scoreAgainst) state = 'winning';
      else if (matchClock.scoreFor < matchClock.scoreAgainst) state = 'losing';
      stateEl.textContent = state.toUpperCase();
      stateEl.className = 'score-state ' + state;
    }
  }

  function renderLineupSlots(forceReset) {
    const formation = matchFormation.value;
    const positions = FORMATIONS[formation] || [];

    if (!positions.length) {
      lineupSlotsEl.innerHTML = '<div class="detail-empty-note">Choose a formation to set the starting XI.</div>';
      matchInfo.startingXI = [];
      return;
    }

    if (forceReset || matchInfo.startingXI.length !== positions.length) {
      matchInfo.startingXI = positions.map((pos) => ({ position: pos, playerId: '' }));
    }

    const squadOptions = squad.map((p) => {
      const label = p.number ? `${p.number} ${p.name}` : p.name;
      return `<option value="${escapeHtml(p.id)}">${escapeHtml(label)}</option>`;
    }).join('');

    lineupSlotsEl.innerHTML = matchInfo.startingXI.map((slot, i) => `
      <div class="lineup-slot">
        <span class="lineup-position">${escapeHtml(slot.position)}</span>
        <select class="lineup-player-select" data-slot-index="${i}">
          <option value="">— Select player —</option>
          ${squadOptions}
        </select>
      </div>
    `).join('');

    matchInfo.startingXI.forEach((slot, i) => {
      const sel = lineupSlotsEl.querySelector(`select[data-slot-index="${i}"]`);
      if (sel) sel.value = slot.playerId || '';
    });

    lineupSlotsEl.querySelectorAll('.lineup-player-select').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.slotIndex);
        matchInfo.startingXI[idx].playerId = sel.value;
        markAutosaveDirty();
      });
    });
  }

  function openMatchSetupModal() {
    matchCompetition.value = matchInfo.competition || '';
    matchDate.value = matchInfo.date || '';
    matchOpponent.value = matchInfo.opponent || '';
    matchVenue.value = matchInfo.venue || '';
    matchHomeAway.value = matchInfo.homeAway || 'home';
    matchOurScore.value = matchInfo.ourScore ?? '';
    matchOpponentScore.value = matchInfo.opponentScore ?? '';
    matchFormation.value = matchInfo.formation || '';
    // DM-1b (§8.4): the Tagging options section mirrors the session's
    // auto-link window (0 = disabled; the placeholder shows the default).
    if (matchLinkWindow) matchLinkWindow.value = String(linkWindowSec);
    // DM-2b (§10.1): mirror the recorded opponent lines into the inputs.
    syncLineInputs();
    renderLineupSlots(false);
    matchSetupModal.style.display = 'flex';
  }

  function closeMatchSetupModal() {
    matchSetupModal.style.display = 'none';
  }

  btnMatchSetup.addEventListener('click', openMatchSetupModal);
  btnCancelMatchSetup.addEventListener('click', closeMatchSetupModal);
  matchFormation.addEventListener('change', () => {
    renderLineupSlots(true);
    markAutosaveDirty();
  });

  btnSaveMatchSetup.addEventListener('click', () => {
    matchInfo.competition = matchCompetition.value.trim();
    matchInfo.date = matchDate.value;
    matchInfo.opponent = matchOpponent.value.trim();
    matchInfo.venue = matchVenue.value.trim();
    matchInfo.homeAway = matchHomeAway.value;
    matchInfo.ourScore = matchOurScore.value;
    matchInfo.opponentScore = matchOpponentScore.value;
    matchInfo.formation = matchFormation.value;
    // DM-1b (§8.4): the auto-link window saves with the match setup (a
    // session option read from its own input — never matchInfo data). A
    // finite number passes verbatim (negatives disable, like the module
    // law); an empty or non-numeric input falls back to the default 10 and
    // the field is normalized so the panel always shows the live value.
    if (matchLinkWindow) {
      const w = Number(matchLinkWindow.value);
      linkWindowSec = (matchLinkWindow.value.trim() !== '' && isFinite(w)) ? w : LINK_WINDOW_DEFAULT_SEC;
      matchLinkWindow.value = String(linkWindowSec);
    }
    // DM-2b (§10.1): the recorded opponent lines save with the match setup
    // (a top-level session object written from its own inputs — never
    // matchInfo data). Blank = not recorded; out-of-range/non-numeric = not
    // recorded AND the input cleared (never clamped, never invented).
    writeOpponentLinesFromInputs();
    renderMatchSummary();
    renderEventList(); // player labels may now show updated starting-XI positions
    closeMatchSetupModal();
    markAutosaveDirty();
  });

  // ---------- Matchday squads — our-team panel (R3-B Stage 1) ----------
  //
  // UI for the R3-A matchday roster, OUR side only (the opponent panel is
  // its own section below — R3-B Stage 2). All roster data flows
  // EXCLUSIVELY through
  // window.matchRosterApi mutators (upsertPlayer / removePlayer), so every
  // change marks the session dirty and rides the existing autosave/save
  // persistence — no new channels, no schema change, no new script file.
  //
  // Data contract (unchanged R3-A): each entry is the canonical six-field
  // { playerId, displayName, shirtNumber, position, role, status }. Because
  // the model's upsert REPLACES the whole entry, every edit here is a
  // read-merge-write of the current entry — fields are never lost. Statuses
  // are never assigned directly on a stored object; they are only carried
  // in the object handed to the mutator (the R3-W7 discipline: nothing
  // writes roster statuses from the event flow — the Sub tag stays
  // event-only).
  //
  // D1 (approved): matchInfo.startingXI (the formation-slot → playerId
  // mapping) and roster starter statuses are reconciled ONLY through
  // explicit user actions in this panel:
  //   - assigning a player to a slot promotes a 'bench' player to 'starter'
  //     (live 'on'/'substituted' statuses are never overwritten);
  //   - clearing or replacing a slot returns a displaced 'starter' to
  //     'bench';
  //   - promoting via the row control fills the player's first free slot
  //     (when a formation is set); demoting clears their slot.
  // NOTHING is derived automatically at load/save time — roster data never
  // rewrites startingXI and startingXI never manufactures roster entries
  // (the R3-16 invariants hold; the sync lives only in these handlers).
  //
  // D5 (approved): shirt numbers (and position/role/displayName) edited
  // here change ONLY the match-scoped roster entry — this panel never
  // calls persistSquad/saveSquad and never writes squad.json.
  //
  // D4/D6 (approved): validation is advisory — duplicate shirt numbers and
  // starter/XI counts are surfaced as hints; nothing blocks.

  function ourRosterEntries() {
    return matchRosterApi.get().our;
  }

  function findOurRosterEntry(playerId) {
    return ourRosterEntries().find((p) => p.playerId === playerId) || null;
  }

  // Display name for a roster row: the match overlay name, falling back to
  // the global-squad name (a squad player added with no overlay name must
  // never render an empty row).
  function ourRosterDisplayName(entry) {
    if (entry.displayName) return entry.displayName;
    const squadPlayer = squad.find((p) => p.id === entry.playerId);
    return squadPlayer && squadPlayer.name ? squadPlayer.name : '(unnamed player)';
  }

  function ourRosterRowLabel(entry) {
    const name = ourRosterDisplayName(entry);
    return entry.shirtNumber != null ? `#${entry.shirtNumber} ${name}` : name;
  }

  // ----- starting-XI slot helpers (D1 reconciliation) -----

  // The XI view for this panel: the current formation's slots. When the
  // stored startingXI length matches the formation, this IS the stored
  // mapping; on mismatch (legacy or hand-edited files) a fresh skeleton is
  // shown that PRESERVES any stored assignment whose slot position exists
  // in the formation — and it is materialized into matchInfo only on the
  // first user write. Merely OPENING the panel never rewrites the stored
  // mapping.
  function matchdayXiView() {
    const positions = FORMATIONS[matchInfo.formation] || [];
    if (!positions.length) return { formationSet: false, slots: [] };
    const stored = matchInfo.startingXI || [];
    if (stored.length === positions.length) return { formationSet: true, slots: stored };
    const byPosition = {};
    stored.forEach((s) => {
      if (s && s.playerId && s.position) byPosition[s.position] = s.playerId;
    });
    return {
      formationSet: true,
      slots: positions.map((pos) => ({ position: pos, playerId: byPosition[pos] || '' }))
    };
  }

  // Materialize the panel's XI view into matchInfo.startingXI (rebuilds a
  // stale mapping to the formation's slot list). Returns true when the
  // stored mapping actually changed. Fires only inside explicit user
  // actions (the write path then marks the session dirty).
  function materializeMatchdayXi() {
    const view = matchdayXiView();
    if (!view.formationSet || view.slots === matchInfo.startingXI) return false;
    matchInfo.startingXI = view.slots.map((s) => ({ position: s.position, playerId: s.playerId }));
    markAutosaveDirty();
    return true;
  }

  function matchdayXiSlotIndexOf(playerId) {
    return (matchInfo.startingXI || []).findIndex((s) => s.playerId === playerId);
  }

  function setMatchdayXiSlotPlayer(index, playerId) {
    materializeMatchdayXi();
    const slot = (matchInfo.startingXI || [])[index];
    if (!slot || slot.playerId === playerId) return;
    slot.playerId = playerId;
    markAutosaveDirty();
  }

  // D1: assign/clear one XI slot from the panel's slot editor.
  function assignPlayerToMatchdayXiSlot(index, playerId) {
    materializeMatchdayXi();
    const slot = (matchInfo.startingXI || [])[index];
    if (!slot) return;
    if (playerId) {
      // move semantics: the player's previous slot (if any) is emptied
      const prev = matchdayXiSlotIndexOf(playerId);
      if (prev !== -1 && prev !== index) setMatchdayXiSlotPlayer(prev, '');
      const displacedId = slot.playerId;
      setMatchdayXiSlotPlayer(index, playerId);
      // a bench player promoted into the XI becomes a starter; live
      // 'on'/'substituted' statuses are never overwritten
      const entry = findOurRosterEntry(playerId);
      if (entry && entry.status === 'bench') {
        matchRosterApi.upsertPlayer('our', Object.assign({}, entry, { status: 'starter' }));
      }
      if (displacedId && displacedId !== playerId) {
        const displaced = findOurRosterEntry(displacedId);
        if (displaced && displaced.status === 'starter') {
          matchRosterApi.upsertPlayer('our', Object.assign({}, displaced, { status: 'bench' }));
        }
      }
    } else {
      // clearing the slot: a displaced starter returns to the bench
      const displacedId = slot.playerId;
      setMatchdayXiSlotPlayer(index, '');
      if (displacedId) {
        const displaced = findOurRosterEntry(displacedId);
        if (displaced && displaced.status === 'starter') {
          matchRosterApi.upsertPlayer('our', Object.assign({}, displaced, { status: 'bench' }));
        }
      }
    }
  }

  // D1: explicit status change from a row's status control.
  function setOurRosterStatus(playerId, nextStatus) {
    const entry = findOurRosterEntry(playerId);
    if (!entry) return;
    matchRosterApi.upsertPlayer('our', Object.assign({}, entry, { status: nextStatus }));
    if (nextStatus === 'bench') {
      const slot = matchdayXiSlotIndexOf(playerId);
      if (slot !== -1) setMatchdayXiSlotPlayer(slot, '');
    } else if (nextStatus === 'starter') {
      if (matchdayXiSlotIndexOf(playerId) === -1) {
        materializeMatchdayXi();
        const free = (matchInfo.startingXI || []).findIndex((s) => !s.playerId);
        if (free !== -1) setMatchdayXiSlotPlayer(free, playerId);
        // no free slot or no formation: the starter stays unslotted — the
        // XI hint surfaces the gap (advisory only, D4/D6)
      }
    }
    // 'on' / 'substituted' are live match states: deliberate user writes
    // through the sanctioned mutator, with no automatic slot side-effects.
  }

  // Remove one player from OUR match squad. The global squad is untouched
  // (no persistSquad/saveSquad anywhere in this panel); a held XI slot is
  // released.
  function removeOurRosterPlayer(playerId) {
    const slot = matchdayXiSlotIndexOf(playerId);
    const removed = matchRosterApi.removePlayer('our', playerId);
    if (removed && slot !== -1) setMatchdayXiSlotPlayer(slot, '');
    return removed;
  }

  // Add one global-squad player to OUR match squad. D5: the entry starts
  // from the squad facts (name/number) but lives its own match-scoped life
  // afterwards — nothing here ever writes back to squad.json.
  function addSquadPlayerToMatchRoster(squadPlayer) {
    if (!squadPlayer || typeof squadPlayer.id !== 'string' || !squadPlayer.id) return null;
    // hostile/corrupt squad entry in the opponent namespace: the model
    // would reject it anyway — never offer it on the our-side path
    if (window.Roster.isOpponentId(squadPlayer.id)) return null;
    return matchRosterApi.upsertPlayer('our', {
      playerId: squadPlayer.id,
      displayName: typeof squadPlayer.name === 'string' ? squadPlayer.name : '',
      shirtNumber: squadPlayer.number, // normalized by the model ('10' → 10, junk → null)
      position: '',
      role: '',
      status: 'bench'
    });
  }

  function addAllRemainingSquadPlayersToMatchRoster() {
    const inRoster = new Set(ourRosterEntries().map((p) => p.playerId));
    squad.forEach((p) => {
      if (!inRoster.has(p.id)) addSquadPlayerToMatchRoster(p);
    });
    renderMatchdaySquadPanel();
  }

  // ----- panel rendering -----

  function renderMatchdaySquadCounts(our) {
    const starters = our.filter((p) => p.status === 'starter').length;
    const bench = our.filter((p) => p.status === 'bench').length;
    const onPitch = our.filter((p) => p.status === 'on').length;
    const substituted = our.filter((p) => p.status === 'substituted').length;
    let html = `<span>Starters <b>${starters}</b></span>` +
      `<span>Subs <b>${bench}</b></span>`;
    if (onPitch) html += `<span>On pitch <b>${onPitch}</b></span>`;
    if (substituted) html += `<span>Substituted <b>${substituted}</b></span>`;
    html += `<span>Match squad <b>${our.length}</b></span>`;
    // D4 (advisory): duplicate shirt numbers within OUR match squad
    const shirtCounts = {};
    our.forEach((p) => {
      if (p.shirtNumber != null) shirtCounts[p.shirtNumber] = (shirtCounts[p.shirtNumber] || 0) + 1;
    });
    const dupes = Object.keys(shirtCounts)
      .filter((n) => shirtCounts[n] > 1)
      .sort((a, b) => Number(a) - Number(b));
    if (dupes.length) {
      html += `<span class="mds-count-warn">⚠ Duplicate shirt numbers: ${escapeHtml(dupes.join(', '))}</span>`;
    }
    matchdaySquadCountsEl.innerHTML = html;
  }

  function nonRosterXiSlotOptionHtml(playerId) {
    // A slot may reference a player outside OUR match roster (a squad-only
    // player assigned through Match setup, or a legacy ref). Preserve the
    // stored value visibly instead of silently showing "— Empty —".
    const resolved = resolveMatchdayPlayer(playerId);
    let label = 'Unknown player';
    if (resolved) {
      const name = resolved.displayName || 'Player';
      label = resolved.shirtNumber != null ? `#${resolved.shirtNumber} ${name}` : name;
    }
    return `<option value="${escapeAttr(playerId)}">${escapeHtml(label)} (not in this match squad)</option>`;
  }

  function renderMatchdaySquadXi(our) {
    const view = matchdayXiView();
    if (!view.formationSet) {
      matchdaySquadXiHintEl.textContent = '';
      matchdaySquadXiEl.innerHTML = '<div class="detail-empty-note">No formation set — choose one in Match setup to map the starting XI.</div>';
      return view;
    }
    const filled = view.slots.filter((s) => s.playerId).length;
    matchdaySquadXiHintEl.textContent = `${matchInfo.formation} · ${filled}/${view.slots.length} filled`;
    const rosterOptions = ['<option value="">— Empty —</option>']
      .concat(our.map((entry) => `<option value="${escapeAttr(entry.playerId)}">${escapeHtml(ourRosterRowLabel(entry))}</option>`))
      .join('');
    const inRoster = new Set(our.map((p) => p.playerId));

    matchdaySquadXiEl.innerHTML =
      (our.length ? '' : '<div class="detail-empty-note">Add players below to fill the starting XI.</div>') +
      view.slots.map((slot, i) => {
        const preserved = slot.playerId && !inRoster.has(slot.playerId)
          ? nonRosterXiSlotOptionHtml(slot.playerId)
          : '';
        return `
          <div class="lineup-slot">
            <span class="lineup-position">${escapeHtml(slot.position)}</span>
            <select class="lineup-player-select" data-mds-xi-index="${i}">
              ${rosterOptions}${preserved}
            </select>
          </div>`;
      }).join('');

    view.slots.forEach((slot, i) => {
      const sel = matchdaySquadXiEl.querySelector(`select[data-mds-xi-index="${i}"]`);
      if (!sel) return;
      sel.value = slot.playerId || '';
      sel.addEventListener('change', () => {
        assignPlayerToMatchdayXiSlot(Number(sel.dataset.mdsXiIndex), sel.value);
        renderEventList(); // XI positions can surface in event-row labels
        renderMatchdaySquadPanel();
      });
    });
    return view;
  }

  function renderMatchdaySquadList(our, xiView) {
    if (!our.length) {
      matchdaySquadListEl.innerHTML = '<div class="detail-empty-note">No players in this match\'s squad yet — add some below.</div>';
      return;
    }
    const badgeSource = xiView.formationSet ? xiView.slots : [];
    matchdaySquadListEl.innerHTML = our.map((entry) => {
      const badge = badgeSource.find((s) => s.playerId === entry.playerId);
      return `
        <div class="matchday-squad-row" data-mds-player-id="${escapeAttr(entry.playerId)}">
          <input class="mds-shirt" type="text" inputmode="numeric" placeholder="#" value="${entry.shirtNumber != null ? escapeAttr(String(entry.shirtNumber)) : ''}" title="Shirt number (this match only)" />
          <span class="mds-name" title="${escapeAttr(ourRosterDisplayName(entry))}">${escapeHtml(ourRosterDisplayName(entry))}</span>
          <input class="mds-position" type="text" placeholder="Pos" value="${escapeAttr(entry.position || '')}" title="Position (this match only)" />
          <input class="mds-role" type="text" placeholder="Role" value="${escapeAttr(entry.role || '')}" title="Role, e.g. Captain (this match only)" />
          <select class="mds-status" title="Matchday status">
            <option value="starter"${entry.status === 'starter' ? ' selected' : ''}>Starter</option>
            <option value="bench"${entry.status === 'bench' ? ' selected' : ''}>Sub</option>
            <option value="on"${entry.status === 'on' ? ' selected' : ''}>On pitch</option>
            <option value="substituted"${entry.status === 'substituted' ? ' selected' : ''}>Substituted</option>
          </select>
          ${badge ? `<span class="mds-xi-badge" title="Starting XI slot">XI ${escapeHtml(badge.position)}</span>` : ''}
          <button class="mds-remove" title="Remove from this match's squad (the global squad is untouched)">✕</button>
        </div>`;
    }).join('');

    matchdaySquadListEl.querySelectorAll('.matchday-squad-row').forEach((row) => {
      const playerId = row.dataset.mdsPlayerId;
      const shirtInput = row.querySelector('.mds-shirt');
      const positionInput = row.querySelector('.mds-position');
      const roleInput = row.querySelector('.mds-role');
      const statusSelect = row.querySelector('.mds-status');
      const removeBtn = row.querySelector('.mds-remove');

      const updateEntryFields = (patch) => {
        const entry = findOurRosterEntry(playerId);
        if (!entry) return;
        matchRosterApi.upsertPlayer('our', Object.assign({}, entry, patch));
        renderMatchdaySquadPanel();
      };

      shirtInput.addEventListener('change', () => updateEntryFields({ shirtNumber: shirtInput.value.trim() }));
      positionInput.addEventListener('change', () => updateEntryFields({ position: positionInput.value.trim() }));
      roleInput.addEventListener('change', () => updateEntryFields({ role: roleInput.value.trim() }));
      statusSelect.addEventListener('change', () => {
        setOurRosterStatus(playerId, statusSelect.value);
        renderMatchdaySquadPanel();
      });
      removeBtn.addEventListener('click', () => {
        removeOurRosterPlayer(playerId);
        renderMatchdaySquadPanel();
      });
    });
  }

  function renderMatchdaySquadAddList(our) {
    if (!squad.length) {
      matchdaySquadAddListEl.innerHTML = '<div class="detail-empty-note">No players in your global squad — use "Manage squad" in the top bar to add some first.</div>';
      btnAddAllMatchdaySquad.disabled = true;
      return;
    }
    const inRoster = new Set(our.map((p) => p.playerId));
    // Squad entries in the opponent namespace are corrupt data — the model
    // would reject them on the our-side path, so they are never offered.
    const addable = squad.filter((p) => !inRoster.has(p.id) && !window.Roster.isOpponentId(p.id));
    if (!addable.length) {
      matchdaySquadAddListEl.innerHTML = '<div class="detail-empty-note">Every squad player is already in this match\'s squad.</div>';
      btnAddAllMatchdaySquad.disabled = true;
      return;
    }
    matchdaySquadAddListEl.innerHTML = addable.map((p) => `
      <div class="squad-chip matchday-add-chip" data-mds-add-id="${escapeAttr(p.id)}">
        ${p.number ? `<span class="squad-number">${escapeHtml(p.number)}</span>` : ''}
        <span>${escapeHtml(p.name)}</span>
        <button class="mds-add-btn" title="Add to this match's squad">+</button>
      </div>`).join('');
    matchdaySquadAddListEl.querySelectorAll('.mds-add-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const chip = btn.closest('.matchday-add-chip');
        const squadPlayer = chip ? squad.find((p) => p.id === chip.dataset.mdsAddId) : null;
        addSquadPlayerToMatchRoster(squadPlayer);
        renderMatchdaySquadPanel();
      });
    });
    btnAddAllMatchdaySquad.disabled = false;
  }

  function renderMatchdaySquadPanel() {
    const our = ourRosterEntries();
    renderMatchdaySquadCounts(our);
    const xiView = renderMatchdaySquadXi(our);
    renderMatchdaySquadList(our, xiView);
    renderMatchdaySquadAddList(our);
    renderMatchdaySquadOpponentPanel(); // R3-B Stage 2: the opponent zone rides the same refresh
  }

  function openMatchdaySquadModal() {
    renderMatchdaySquadPanel();
    matchdaySquadModal.style.display = 'flex';
  }

  function closeMatchdaySquadModal() {
    matchdaySquadModal.style.display = 'none';
    // Stage 3 F3: the matchday roster may have just changed (either side).
    // Refresh the team-aware desktop player list so it reflects the new
    // roster without a team switch. Pure re-render — no data is touched.
    renderPlayerSelector();
  }

  btnMatchdaySquad.addEventListener('click', openMatchdaySquadModal);
  btnCloseMatchdaySquad.addEventListener('click', closeMatchdaySquadModal);
  btnAddAllMatchdaySquad.addEventListener('click', addAllRemainingSquadPlayersToMatchRoster);

  // ---------- Matchday squads — opponent panel (R3-B Stage 2) ----------
  //
  // UI for the R3-A matchday roster, OPPONENT side — a second zone in the
  // same Matchday-squads modal. Same disciplines as the our-team panel:
  // every mutation flows EXCLUSIVELY through window.matchRosterApi with
  // side 'opponent' (upsertPlayer / removePlayer), so every change marks
  // the session dirty and rides the existing autosave/save persistence —
  // no new channels, no schema change, no new script file.
  //
  // Opponent isolation (unchanged R3-A guarantees, now UI-backed):
  //   - opponent entries NEVER touch the global squad: nothing here writes
  //     squad.json, and opponents are never resolved through the squad;
  //   - ids live in the match_opp_* namespace; new entries get a
  //     collision-safe id generated against the FULL universe (roster both
  //     sides + global squad + historical event refs), so an id freed by a
  //     removal is never reused while any event still references it — a
  //     historical reference can never silently re-point at an unrelated
  //     player;
  //   - this section never mutates the our side and never touches the
  //     formation slots: opponents have no starting XI here.
  //
  // Approved Stage 2 decisions (audit Q1–Q5):
  //   Q1 all four statuses (starter/bench/on/substituted) are exposed on
  //      every opponent row; every edit is a read-merge-write, so live
  //      'on'/'substituted' statuses are always preserved;
  //   Q2 duplicate shirt numbers within the OPPONENT squad surface an
  //      advisory in the counts zone (nothing blocks); duplicate names are
  //      simply allowed;
  //   Q4 Enter in either add-form field adds the player, and a successful
  //      add clears the form and returns focus to the name field (rapid
  //      sequential entry);
  //   Q5 removal is allowed even when historical events reference the
  //      player (matching the our-team panel); the removed id then
  //      resolves to null — never to an unrelated player.

  function opponentRosterEntries() {
    return matchRosterApi.get().opponent;
  }

  function findOpponentRosterEntry(playerId) {
    return opponentRosterEntries().find((p) => p.playerId === playerId) || null;
  }

  // Opponent rows have no global-squad fallback (isolation): the display
  // name is the match-scoped entry's own name only.
  function opponentRosterDisplayName(entry) {
    return entry.displayName || '(unnamed opponent)';
  }

  function renderMatchdaySquadOpponentCounts(opp) {
    const starters = opp.filter((p) => p.status === 'starter').length;
    const bench = opp.filter((p) => p.status === 'bench').length;
    const onPitch = opp.filter((p) => p.status === 'on').length;
    const substituted = opp.filter((p) => p.status === 'substituted').length;
    let html = `<span>Starters <b>${starters}</b></span>` +
      `<span>Subs <b>${bench}</b></span>`;
    if (onPitch) html += `<span>On pitch <b>${onPitch}</b></span>`;
    if (substituted) html += `<span>Substituted <b>${substituted}</b></span>`;
    html += `<span>Opponent squad <b>${opp.length}</b></span>`;
    // Q2 (advisory): duplicate shirt numbers within the OPPONENT squad
    // only — the same number on both sides is normal football.
    const shirtCounts = {};
    opp.forEach((p) => {
      if (p.shirtNumber != null) shirtCounts[p.shirtNumber] = (shirtCounts[p.shirtNumber] || 0) + 1;
    });
    const dupes = Object.keys(shirtCounts)
      .filter((n) => shirtCounts[n] > 1)
      .sort((a, b) => Number(a) - Number(b));
    if (dupes.length) {
      html += `<span class="mds-count-warn">⚠ Duplicate shirt numbers: ${escapeHtml(dupes.join(', '))}</span>`;
    }
    matchdaySquadOppCountsEl.innerHTML = html;
  }

  function renderMatchdaySquadOpponentList(opp) {
    if (!opp.length) {
      matchdaySquadOppListEl.innerHTML = '<div class="detail-empty-note">No opponent players yet — add them below (this match only).</div>';
      return;
    }
    matchdaySquadOppListEl.innerHTML = opp.map((entry) => `
      <div class="matchday-opp-row" data-mdo-player-id="${escapeAttr(entry.playerId)}">
        <input class="mds-shirt" type="text" inputmode="numeric" placeholder="#" value="${entry.shirtNumber != null ? escapeAttr(String(entry.shirtNumber)) : ''}" title="Shirt number (this match only)" />
        <span class="mds-name" title="${escapeAttr(opponentRosterDisplayName(entry))}">${escapeHtml(opponentRosterDisplayName(entry))}</span>
        <input class="mds-position" type="text" placeholder="Pos" value="${escapeAttr(entry.position || '')}" title="Position (this match only)" />
        <input class="mds-role" type="text" placeholder="Role" value="${escapeAttr(entry.role || '')}" title="Role, e.g. Captain (this match only)" />
        <select class="mds-status" title="Matchday status">
          <option value="starter"${entry.status === 'starter' ? ' selected' : ''}>Starter</option>
          <option value="bench"${entry.status === 'bench' ? ' selected' : ''}>Sub</option>
          <option value="on"${entry.status === 'on' ? ' selected' : ''}>On pitch</option>
          <option value="substituted"${entry.status === 'substituted' ? ' selected' : ''}>Substituted</option>
        </select>
        <button class="mds-remove" title="Remove from this match's opponent squad">✕</button>
      </div>`).join('');

    matchdaySquadOppListEl.querySelectorAll('.matchday-opp-row').forEach((row) => {
      const playerId = row.dataset.mdoPlayerId;
      const shirtInput = row.querySelector('.mds-shirt');
      const positionInput = row.querySelector('.mds-position');
      const roleInput = row.querySelector('.mds-role');
      const statusSelect = row.querySelector('.mds-status');
      const removeBtn = row.querySelector('.mds-remove');

      // Read-merge-write (Q1): the entry's other fields — including a live
      // 'on'/'substituted' status — are always preserved. Opponents have no
      // formation slots, so a status change is a plain merge (no D1-style
      // reconciliation, no side effects).
      const updateEntryFields = (patch) => {
        const entry = findOpponentRosterEntry(playerId);
        if (!entry) return;
        matchRosterApi.upsertPlayer('opponent', Object.assign({}, entry, patch));
        renderMatchdaySquadPanel();
      };

      shirtInput.addEventListener('change', () => updateEntryFields({ shirtNumber: shirtInput.value.trim() }));
      positionInput.addEventListener('change', () => updateEntryFields({ position: positionInput.value.trim() }));
      roleInput.addEventListener('change', () => updateEntryFields({ role: roleInput.value.trim() }));
      statusSelect.addEventListener('change', () => updateEntryFields({ status: statusSelect.value }));
      removeBtn.addEventListener('click', () => {
        // Q5: allowed even when historical events reference this player —
        // the freed id resolves to null and is never reused while an event
        // still holds it.
        matchRosterApi.removePlayer('opponent', playerId);
        renderMatchdaySquadPanel();
      });
    });
  }

  // Q4: the add form — Enter in either field (or the Add button) inserts a
  // new opponent; a successful add clears the form and returns focus to
  // the name field. An empty name is a no-op (the Add button is disabled
  // then, and Enter without a name does nothing).
  function addOpponentPlayerFromForm() {
    const name = matchdaySquadOppNameEl.value.trim();
    if (!name) return null;
    const player = matchRosterApi.upsertPlayer('opponent', {
      displayName: name,
      shirtNumber: matchdaySquadOppNumberEl.value.trim(), // normalized by the model ('10' → 10, junk → null)
      position: '',
      role: '',
      status: 'bench'
    });
    if (player) {
      matchdaySquadOppNameEl.value = '';
      matchdaySquadOppNumberEl.value = '';
      matchdaySquadOppNameEl.focus();
    }
    renderMatchdaySquadPanel();
    return player;
  }

  function syncMatchdayOpponentAddState() {
    btnAddMatchdaySquadOpp.disabled = !matchdaySquadOppNameEl.value.trim();
  }

  function renderMatchdaySquadOpponentPanel() {
    const opp = opponentRosterEntries();
    renderMatchdaySquadOpponentCounts(opp);
    renderMatchdaySquadOpponentList(opp);
    syncMatchdayOpponentAddState();
  }

  [matchdaySquadOppNameEl, matchdaySquadOppNumberEl].forEach((input) => {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addOpponentPlayerFromForm();
      }
    });
  });
  matchdaySquadOppNameEl.addEventListener('input', syncMatchdayOpponentAddState);
  btnAddMatchdaySquadOpp.addEventListener('click', addOpponentPlayerFromForm);

  // ---------- Time formatting ----------

  function formatTimecode(totalSeconds, withTenths) {
    const s = Math.max(0, totalSeconds || 0);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = Math.floor(s % 60);
    const pad = (n) => String(n).padStart(2, '0');
    let out = `${pad(h)}:${pad(m)}:${pad(sec)}`;
    if (withTenths) {
      const tenths = Math.floor((s % 1) * 10);
      out += `.${tenths}`;
    }
    return out;
  }

  // ---------- Video loading ----------

  let currentVideoUrl = null;
  let isDetached = false;
  let remoteState = { currentTime: 0, duration: 0, paused: true, playbackRate: 1 };

  async function openVideo() {
    const result = await window.matchtag.openVideo();
    if (!result) return;
    loadVideoFromPath(result.path, result.url);
  }

  // §11 (QA FIX F1): the main window is served from the loopback origin
  // (http://127.0.0.1:<port>), so local media load through the internal
  // /local-media route (Range-capable seeking). The URL is RELATIVE — the
  // bound port never needs to reach the renderer. file:-document contexts
  // (the detached-window pattern, jsdom boots) keep the historic URL.
  function mediaUrlFor(filePath, fileUrl) {
    const proto = window.location.protocol;
    if ((proto === 'http:' || proto === 'https:') && filePath) {
      return '/local-media?f=' + encodeURIComponent(filePath);
    }
    return fileUrl;
  }

  function loadVideoFromPath(filePath, fileUrl) {
    // §5.9 (Stage 7): local files remain a FULL second source — loading one
    // while a YouTube source is active tears the player down (no stranded
    // iframe, no stranded mode) and restores the exact local layout.
    exitYouTubeForLocalSource();
    if (videoFrameEl) videoFrameEl.classList.remove('yt-error-layout');
    currentVideoPath = filePath;
    currentVideoUrl = fileUrl;
    videoSourceMode = 'local';
    videoErrorMsg.style.display = 'none';
    videoDetachedMsg.style.display = 'none';
    // §11: compose the ELEMENT source through the loopback media route;
    // currentVideoUrl keeps the file: URL for the detach handoff.
    fileUrl = mediaUrlFor(filePath, fileUrl);
    video.src = fileUrl;
    videoEmpty.style.display = 'none';
    video.style.display = 'block';
    btnPlayPause.disabled = false;
    scrub.disabled = false;
    speed.disabled = false;
    btnDetachVideo.disabled = false;
    // Stamp the analyst's volume onto the new source and bring the volume
    // controls live with the rest of the transport.
    applyVolumeToVideo();
    setVolumeControlsEnabled(true);
    markAutosaveDirty();
  }

  // A single source of truth for "what time is it right now" and "how long is
  // the video", regardless of whether the video is playing locally or in the
  // detached window. Tagging, seeking, and the transport bar all go through
  // these instead of touching video.currentTime/video.duration directly.
  // Stage 7 (§5.3) adds the THIRD branch: the YouTube embed — the trio
  // dispatches on videoSourceMode, and every YouTube read goes through the
  // guarded wrapper (the §15.6/§17.4 pattern).
  function getCurrentTime() {
    if (isDetached) return remoteState.currentTime;
    if (isYouTubeMode()) return ytGetCurrentTime();
    return video.currentTime;
  }

  function getDuration() {
    if (isDetached) return remoteState.duration;
    if (isYouTubeMode()) return ytGetDuration();
    return video.duration;
  }

  function seekTo(time) {
    if (isDetached) {
      remoteState.currentTime = time; // optimistic, so the UI feels instant
      window.matchtag.sendVideoCommand({ type: 'seek', value: time });
    } else if (isYouTubeMode()) {
      // §5.3/§5.5: the wrapper seeks ONLY when the source reports seekable
      // (VOD or DVR — duration > 0). A live-without-DVR seek — scrub,
      // arrows, or an event row — is a SILENT no-op: never a crash, never a
      // wrapper call.
      ytWrapperSeek(time);
    } else {
      video.currentTime = time;
    }
  }

  // ---------- Stage 7 (round 1): YouTube live source (spec V1.0 §5) ---------

  function isYouTubeMode() { return videoSourceMode === 'youtube'; }

  // §15.6/§17.4 guard pattern: every wrapper call site checks the player
  // and the method BEFORE calling — jsdom harnesses (and offline boots)
  // never crash; in jsdom the player object is always a spy-stub.
  function ytWrapperCall(method, fallback) {
    if (!ytPlayer || typeof ytPlayer[method] !== 'function') return fallback;
    return ytPlayer[method]();
  }
  function ytGetCurrentTime() {
    const t = ytWrapperCall('getCurrentTime', 0);
    return (typeof t === 'number' && isFinite(t)) ? t : 0;
  }
  function ytGetDuration() {
    const d = ytWrapperCall('getDuration', 0);
    return (typeof d === 'number' && isFinite(d)) ? d : 0;
  }
  // §5.3: seekable := the source reports a duration (VOD or DVR-enabled);
  // a live stream without DVR reports 0.
  function ytIsSeekable() { return ytGetDuration() > 0; }
  function ytWrapperPlay() { if (ytPlayer && typeof ytPlayer.playVideo === 'function') ytPlayer.playVideo(); }
  function ytWrapperPause() { if (ytPlayer && typeof ytPlayer.pauseVideo === 'function') ytPlayer.pauseVideo(); }
  function ytWrapperSeek(time) {
    if (ytIsSeekable() && ytPlayer && typeof ytPlayer.seekTo === 'function') {
      ytPlayer.seekTo(time, true);
    }
    // otherwise: the silent no-op (§5.5)
  }
  function ytApplyVolume() {
    if (!ytPlayer) return;
    if (typeof ytPlayer.setVolume === 'function') {
      ytPlayer.setVolume(Math.round(volumeState.volume * 100));
    }
    if (volumeState.muted) {
      if (typeof ytPlayer.mute === 'function') ytPlayer.mute();
    } else if (typeof ytPlayer.unMute === 'function') {
      ytPlayer.unMute();
    }
  }

  // §5.4: the mode-aware "a video source is loaded" check — VALUES
  // identical to the local pathway (the gate the spec names).
  function videoSourceIsLoaded() {
    if (isYouTubeMode()) return ytPlayer !== null;
    return !!currentVideoPath;
  }
  // §5.1: a PURE renderer-side parser — no network calls, no DOM writes.
  // Accepts EXACTLY the three YouTube forms over plain http(s):
  // youtube.com/watch?v=ID (with or without extra params), youtu.be/ID,
  // youtube.com/live/ID. The ID must be exactly 11 chars of [A-Za-z0-9_-].
  // Everything else — other hosts, wrong length/charset, empty/whitespace,
  // any scheme-string that is not a plain http(s) YouTube URL (a
  // javascript:/data: string is just "invalid URL" — never evaluated) —
  // is rejected with null.
  function parseYouTubeUrl(input) {
    if (typeof input !== 'string') return null;
    const s = input.trim();
    if (!s) return null;
    if (!/^https?:\/\//i.test(s)) return null;
    let u;
    try { u = new URL(s); } catch (e) { return null; }
    const host = u.hostname.toLowerCase();
    const YT_ID = /^[A-Za-z0-9_-]{11}$/;
    let id = null;
    if (host === 'youtube.com' || host === 'www.youtube.com') {
      if (u.pathname === '/watch') {
        id = u.searchParams.get('v');
      } else {
        const m = u.pathname.match(/^\/live\/([^/?#]+)/);
        if (m) id = m[1];
      }
    } else if (host === 'youtu.be') {
      id = u.pathname.split('/')[1] || null;
    }
    return (id && YT_ID.test(id)) ? id : null;
  }

  // Stage 7 element refs (ids pinned by spec §7/§8 through the suite).
  const ytUrlInput = document.getElementById('ytUrlInput');
  const btnYtLoad = document.getElementById('btnYtLoad');
  const ytUrlError = document.getElementById('ytUrlError');
  const youtubePlayerBox = document.getElementById('youtubePlayerBox');

  function ytShowUrlError(message) {
    if (!ytUrlError) return;
    ytUrlError.textContent = message;
    ytUrlError.style.display = 'block';
  }

  // Tear the YouTube player down and clear its surface. The detach tooltip
  // is restored (§5.6) and the mode returns to 'none' (no stranded state —
  // §5.2/§5.9); the caller decides what the pane shows next.
  function teardownYouTubePlayer() {
    if (ytPlayer && typeof ytPlayer.destroy === 'function') {
      try { ytPlayer.destroy(); } catch (e) { /* guarded — never fatal */ }
    }
    ytPlayer = null;
    ytPlayerReady = false;
    ytPlaying = false;
    if (youtubePlayerBox) {
      youtubePlayerBox.style.display = 'none';
      youtubePlayerBox.textContent = '';   // drop the dead mount/iframe
    }
    btnDetachVideo.title = 'Open video in its own window';
    if (videoSourceMode === 'youtube') videoSourceMode = 'none';
  }

  function exitYouTubeForLocalSource() {
    if (videoSourceMode !== 'youtube') return;
    teardownYouTubePlayer();
  }

  function resetTransportForNoSource() {
    btnPlayPause.disabled = true;
    scrub.disabled = true;
    speed.disabled = true;
    btnDetachVideo.disabled = true;
    setVolumeControlsEnabled(false);
  }

  // §5.2: YouTube errors surface through the EXISTING videoError panel
  // pattern — a plain message, NO local-file relink button (a YouTube
  // source sets no currentVideoPath, so the existing showRelink rule stays
  // honest), transport reset to disabled, the URL input reachable (the
  // empty state returns), no stranded mode.
  function showYouTubeErrorPanel(message) {
    videoErrorMsg.innerHTML =
      '<p>' + escapeHtml(message) + '</p>' +
      '<p class="video-error-hint">Open a local video or paste another YouTube link below.</p>';
    videoErrorMsg.style.display = 'flex';
  }

  function handleYouTubeError(code) {
    const messages = {
      2: 'YouTube could not play this stream (invalid video parameter).',
      5: 'YouTube could not play this stream (playback error).',
      100: 'This YouTube video was removed or is private — pick another stream.',
      101: 'The owner of this video does not allow it to be embedded — pick another stream',
      150: 'The owner of this video does not allow it to be embedded — pick another stream',
      // §11 (QA FIX F1): 153 = the embed refusing the JS-API session (an
      // undocumented sibling of 150). The file:// build produced it; the
      // loopback origin removes the cause — this mapping is the honest
      // defense if it ever returns.
      153: 'YouTube refused playback of this stream — try another link.'
    };
    const message = messages[code] || 'The YouTube player reported an error — pick another stream.';
    teardownYouTubePlayer();          // mode -> 'none' (no stale state)
    video.style.display = 'none';
    resetTransportForNoSource();
    showYouTubeErrorPanel(message);
    // §5.2: the URL input remains reachable — the empty state returns; the
    // yt-error-layout class stacks the message above it (styles.css).
    videoEmpty.style.display = 'flex';
    if (videoFrameEl) videoFrameEl.classList.add('yt-error-layout');
  }

  // Load the IFrame API script on first use (CSP-amended script-src). When
  // window.YT is already present (real second load, or a test stub), the
  // callback runs immediately — no script tag.
  function ensureYouTubeApi(onReady) {
    if (window.YT && typeof window.YT.Player === 'function') { onReady(); return; }
    ytApiPending.push(onReady);
    if (ytApiLoading) return;
    ytApiLoading = true;
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      if (typeof prev === 'function') { try { prev(); } catch (e) { /* guarded */ } }
      ytApiLoading = false;
      const q = ytApiPending.splice(0);
      q.forEach(function (cb) { cb(); });
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = function () {
      // Honest failure (spec §6): no network, no YouTube. The empty state
      // returns so local files remain fully usable.
      ytApiLoading = false;
      ytApiPending = [];
      teardownYouTubePlayer();
      resetTransportForNoSource();
      showYouTubeErrorPanel('Could not load the YouTube player (no internet connection?). Local video files remain fully usable.');
      videoEmpty.style.display = 'flex';
      if (videoFrameEl) videoFrameEl.classList.add('yt-error-layout');
    };
    document.head.appendChild(script);
  }

  function buildYouTubePlayer(videoId) {
    if (!youtubePlayerBox) return;
    if (!window.YT || typeof window.YT.Player !== 'function') return;   // §17.4-pattern guard
    youtubePlayerBox.textContent = '';
    const mount = document.createElement('div');
    mount.className = 'yt-player-frame';
    youtubePlayerBox.appendChild(mount);
    ytPlayer = new window.YT.Player(mount, {
      videoId: videoId,
      width: '100%',
      height: '100%',
      playerVars: { playsinline: 1, rel: 0 },
      events: {
        onReady: function () {
          ytPlayerReady = true;
          btnPlayPause.disabled = false;
          speed.disabled = true;            // no YouTube rate wiring in round 1
          setVolumeControlsEnabled(true);
          applyVolumeToVideo();             // §5.9: the analyst's volume rides this source too
          ytSyncTransportFromState();
        },
        onStateChange: function (e) {
          const state = (e && typeof e.data === 'number') ? e.data : -1;
          ytPlaying = (state === 1);        // YT.PlayerState.PLAYING
          ytSyncTransportFromState();
        },
        onError: function (e) {
          handleYouTubeError(e && typeof e === 'object' ? e.data : undefined);
        }
      }
    });
  }

  // §5.3: player state events map onto the EXISTING behaviors — the
  // transport glyph and the tally 'live' class follow the player state
  // exactly as the local <video> events do; the scrub bar is disabled
  // while the source reports duration 0 (live without DVR) and functions
  // normally on VOD/DVR (the scrub max tracks the reported duration).
  function ytSyncTransportFromState() {
    btnPlayPause.textContent = ytPlaying ? '⏸' : '▶';
    if (ytPlaying) tally.classList.add('live');
    else tally.classList.remove('live');
    const d = ytGetDuration();
    const liveNow = d === 0;
    scrub.disabled = !ytPlayerReady || liveNow;
    durationEl.textContent = formatTimecode(d, false);
    timecodeEl.textContent = formatTimecode(ytGetCurrentTime(), true);
    if (!liveNow && d > 0) {
      scrub.max = String(Math.floor(d * 10));
    }
  }

  // §5.1: the URL intake — the Load button / Enter key. Valid URL: switch
  // the pane to YouTube mode and build the player. Invalid: a clear inline
  // message, nothing else (no network calls, no half-load).
  function loadYouTubeUrl() {
    if (!ytUrlInput) return;
    const videoId = parseYouTubeUrl(ytUrlInput.value);
    if (!videoId) {
      ytShowUrlError('Not a valid YouTube link. Paste a plain http(s) YouTube URL — youtube.com/watch?v=…, youtu.be/…, or youtube.com/live/…');
      return;
    }
    if (ytUrlError) { ytUrlError.style.display = 'none'; ytUrlError.textContent = ''; }
    teardownYouTubePlayer();          // any previous source (§5.9 switching)
    videoSourceMode = 'youtube';
    // The pane: the YouTube box hosts the embed; the local surfaces yield (§3).
    videoErrorMsg.style.display = 'none';
    videoDetachedMsg.style.display = 'none';
    if (videoFrameEl) videoFrameEl.classList.remove('yt-error-layout');
    videoEmpty.style.display = 'none';
    video.style.display = 'none';
    if (youtubePlayerBox) youtubePlayerBox.style.display = 'block';
    // Transport: disabled until the player reports ready (§5.3); the detach
    // control is local-only with its §5.6 tooltip note.
    btnPlayPause.disabled = true;
    scrub.disabled = true;
    speed.disabled = true;
    setVolumeControlsEnabled(false);
    btnDetachVideo.disabled = true;
    btnDetachVideo.title = 'Video detach currently supports local files';
    markAutosaveDirty();               // the same dirty-mark a local load makes (§5.4)
    ensureYouTubeApi(function () { buildYouTubePlayer(videoId); });
  }

  if (btnYtLoad) btnYtLoad.addEventListener('click', loadYouTubeUrl);
  if (ytUrlInput) ytUrlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loadYouTubeUrl();
  });

  // ---------- Stage 3 F2: timeline strip REMOVED ----------
  //
  // The visible timeline strip (markers + playhead + click-to-seek) was
  // removed from the primary tagging workspace by the Stage 3 redesign.
  // What deliberately REMAINS, because it reads the event model rather
  // than the strip:
  //   - event timestamps (buildEventTimestamps / buildEventBase)
  //   - event seeking: event-list row clicks (videoTime-first), the
  //     scrub bar, ArrowLeft/ArrowRight, and the detail panel's
  //     "use current playhead" controls
  //   - exports, sequences, autosave/recovery (all model-driven)
  // The strip's own marker/playhead rendering and its click-to-seek
  // listener are gone with the DOM node — no stale references remain.

  video.addEventListener('loadedmetadata', () => {
    // Every source that reaches metadata (fresh load, error relink,
    // reattach after the detached window closes) is re-stamped with the
    // analyst's volume — the choice survives source-change cycles.
    applyVolumeToVideo();
    scrub.max = Math.floor(video.duration * 10);
    durationEl.textContent = formatTimecode(video.duration, false);
  });

  video.addEventListener('timeupdate', () => {
    if (!scrubbing) {
      scrub.value = Math.floor(video.currentTime * 10);
    }
    timecodeEl.textContent = formatTimecode(video.currentTime, true);
  });

  video.addEventListener('play', () => tally.classList.add('live'));
  video.addEventListener('pause', () => tally.classList.remove('live'));

  video.addEventListener('error', () => {
    const err = video.error;
    const messages = {
      1: 'Loading was aborted.',
      2: 'A network or file-access error occurred while loading this video.',
      3: 'The video file could not be decoded (unsupported codec).',
      4: 'This video format is not supported.'
    };
    const message = err ? (messages[err.code] || 'Could not load this video.') : 'Could not load this video.';
    // Build the error UI: message text + a "Find video" button that lets the
    // analyst re-link to the video file if it was moved or renamed.
    const showRelink = !!currentVideoPath;
    videoErrorMsg.innerHTML = `
      <p>${escapeHtml(message)}</p>
      ${showRelink ? '<button id="btnRelinkVideo" class="btn btn-accent">Find video</button>' : ''}
      <p class="video-error-hint">The video file may have been moved or renamed. Click "Find video" to locate it — your tagged events will be preserved.</p>
    `;
    videoErrorMsg.style.display = 'flex';
    video.style.display = 'none';
    btnPlayPause.disabled = true;
    scrub.disabled = true;
    btnDetachVideo.disabled = true;
    setVolumeControlsEnabled(false);
    const btnRelink = document.getElementById('btnRelinkVideo');
    if (btnRelink) {
      btnRelink.addEventListener('click', relinkVideo);
    }
  });

  // relinkVideo(): let the analyst pick a new location for the video file
  // when the original path is missing or broken. Preserves all tagged events.
  async function relinkVideo() {
    const result = await window.matchtag.openVideo();
    if (!result) return;
    loadVideoFromPath(result.path, result.url);
  }

  // ---------- Detach / reattach video ----------

  btnDetachVideo.addEventListener('click', async () => {
    if (!currentVideoPath || isDetached) return;

    const state = {
      url: currentVideoUrl,
      currentTime: video.currentTime,
      paused: video.paused,
      playbackRate: video.playbackRate
    };
    const ok = await window.matchtag.detachVideo(state);
    if (!ok) return;

    remoteState = state;
    isDetached = true;
    btnDetachVideo.disabled = true;
    // While the video plays in its own window, the main-window volume
    // control has no element to drive (play/scrub/speed stay live because
    // they forward commands to the detached window) — disable it until
    // reattach.
    setVolumeControlsEnabled(false);

    video.pause();
    video.removeAttribute('src');
    video.load();
    video.style.display = 'none';
    videoDetachedMsg.style.display = 'flex';
  });

  btnReattachVideo.addEventListener('click', () => {
    window.matchtag.reattachVideo();
    // The actual UI reattachment happens in onVideoClosed below, which fires
    // once the detached window actually closes - the same path used whether
    // the user clicks this button or just closes that window directly.
  });

  function reattachLocally() {
    if (!isDetached) return;
    isDetached = false;
    btnDetachVideo.disabled = false;
    setVolumeControlsEnabled(true);

    const restoreState = remoteState;
    videoDetachedMsg.style.display = 'none';
    video.style.display = 'block';
    // §11 (QA FIX F1): compose the ELEMENT source through the loopback media
    // route in the http-served main window, while currentVideoUrl keeps its
    // file: value for the detach handoff (the detached window is file:// per
    // §5.6). Compose transiently; restore the handoff value right after.
    const handoffUrl = currentVideoUrl;
    currentVideoUrl = mediaUrlFor(currentVideoPath, handoffUrl);
    video.src = currentVideoUrl;
    // Re-stamp the volume immediately; the loadedmetadata listener fires
    // applyVolumeToVideo() again once the source is ready.
    applyVolumeToVideo();
    currentVideoUrl = handoffUrl;

    const applyRestoredState = () => {
      video.currentTime = restoreState.currentTime || 0;
      video.playbackRate = restoreState.playbackRate || 1;
      if (!restoreState.paused) video.play();
      video.removeEventListener('loadedmetadata', applyRestoredState);
    };
    video.addEventListener('loadedmetadata', applyRestoredState);
  }

  window.matchtag.onVideoState((state) => {
    remoteState = state;
    if (!isDetached) return;
    if (state.duration) {
      scrub.max = Math.floor(state.duration * 10);
      durationEl.textContent = formatTimecode(state.duration, false);
    }
    if (!scrubbing) scrub.value = Math.floor(state.currentTime * 10);
    timecodeEl.textContent = formatTimecode(state.currentTime, true);
    btnPlayPause.textContent = state.paused ? '▶' : '⏸';
    tally.classList.toggle('live', !state.paused);
  });

  window.matchtag.onVideoClosed(() => {
    reattachLocally();
  });

  // ---------- Transport controls ----------

  let scrubbing = false;

  btnPlayPause.addEventListener('click', () => {
    if (isDetached) {
      window.matchtag.sendVideoCommand({ type: remoteState.paused ? 'play' : 'pause' });
      return;
    }
    if (isYouTubeMode()) {
      // §5.3 (Stage 7): play/pause dispatches on mode — the wrapper's own
      // state events drive the glyph + tally, exactly as local.
      if (ytPlaying) ytWrapperPause();
      else ytWrapperPlay();
      return;
    }
    if (video.paused) {
      video.play();
      btnPlayPause.textContent = '⏸';
    } else {
      video.pause();
      btnPlayPause.textContent = '▶';
    }
  });

  scrub.addEventListener('input', () => {
    scrubbing = true;
    const t = Number(scrub.value) / 10;
    timecodeEl.textContent = formatTimecode(t, true);
  });

  scrub.addEventListener('change', () => {
    seekTo(Number(scrub.value) / 10);
    scrubbing = false;
  });

  speed.addEventListener('change', () => {
    const rate = Number(speed.value);
    if (isDetached) {
      window.matchtag.sendVideoCommand({ type: 'setRate', value: rate });
    } else {
      video.playbackRate = rate;
    }
  });

  // ---------- Volume control ----------
  // The analyst's volume choice lives in volumeState — not only on the
  // <video> element — so it survives every source cycle: a fresh open, an
  // error relink, and the detach/reattach round-trip all re-stamp it via
  // applyVolumeToVideo() (loadVideoFromPath, the loadedmetadata listener,
  // and reattachLocally). lastVolume remembers the last audible level so
  // unmuting restores the pre-muted volume instead of staying silent.
  const volumeState = { volume: 1, muted: false, lastVolume: 1 };

  function volumeIconFor(level, muted) {
    if (muted || level === 0) return '🔇';
    return level < 0.5 ? '🔉' : '🔊';
  }

  function setVolumeControlsEnabled(enabled) {
    volumeMuteBtn.disabled = !enabled;
    videoVolumeSlider.disabled = !enabled;
  }

  function applyVolumeToVideo() {
    video.volume = volumeState.volume;
    video.muted = volumeState.muted;
    // §5.9/§3 (Stage 7): the analyst's volume choice rides EVERY source
    // cycle — the YouTube player gets stamped through the guarded wrapper.
    if (isYouTubeMode()) ytApplyVolume();
  }

  function renderVolumeUI() {
    videoVolumeSlider.value = String(volumeState.volume);
    volumeIcon.textContent = volumeIconFor(volumeState.volume, volumeState.muted);
    const silent = volumeState.muted || volumeState.volume === 0;
    volumeMuteBtn.classList.toggle('muted', silent);
    volumeMuteBtn.title = silent ? 'Unmute' : 'Mute';
    volumeMuteBtn.setAttribute('aria-label', silent ? 'Unmute' : 'Mute');
  }

  videoVolumeSlider.addEventListener('input', () => {
    const v = Math.min(1, Math.max(0, Number(videoVolumeSlider.value)));
    if (!isFinite(v)) return;
    if (v > 0) {
      volumeState.lastVolume = v;
      // Moving the slider off zero always unmutes (standard player
      // behavior): the analyst asked for an audible level.
      volumeState.muted = false;
    }
    volumeState.volume = v;
    applyVolumeToVideo();
    renderVolumeUI();
  });

  volumeMuteBtn.addEventListener('click', () => {
    if (volumeState.muted) {
      volumeState.muted = false;
      // Unmute restores the pre-muted level. If the slider itself sits at
      // zero (muted, then dragged to 0), lastVolume is the level to return
      // to; if there was never an audible level, fall back to a small
      // default so unmuting is actually audible.
      if (volumeState.volume <= 0) {
        volumeState.volume = volumeState.lastVolume > 0 ? volumeState.lastVolume : 0.5;
      }
    } else {
      volumeState.muted = true;
      if (volumeState.volume > 0) volumeState.lastVolume = volumeState.volume;
    }
    applyVolumeToVideo();
    renderVolumeUI();
  });

  renderVolumeUI();

  // ---------- Tag buttons ----------

  let activeIntervals = {}; // tag.label -> { startTime }


  function isRecordingInterval(tag) {
    return Object.prototype.hasOwnProperty.call(activeIntervals, tag.label);
  }


  // =========================================================================
  // R2-E Phase 3: the persistent global tag library (tags.json)
  // =========================================================================
  //
  // tags.json is the PERSISTENT GLOBAL LIBRARY: the durable home of the
  // analyst's tag set, so tag configuration survives a normal app close +
  // reopen (the NAT-4 persistence defect — before Phase 3 every normal
  // close deleted the only carrier, the autosave, and startup rebuilt the
  // set from the hardcoded defaults).
  //
  // Architect rulings implemented here:
  //   1. Creating / editing / deleting / reactivating / configuring a tag
  //      persists to tags.json REGARDLESS of which session is currently
  //      loaded (no session-scope gate on persistence).
  //   2. A loaded session's embedded tag definitions remain AUTHORITATIVE
  //      for that session's historical data: loading a session replaces
  //      the WORKING set only; library changes never silently rewrite the
  //      loaded session's historical tag definitions/events.
  //   3. Session load and autosave recovery NEVER write tags.json.
  //   4. autosave.json keeps its strict crash-recovery role — its
  //      delete-on-normal-close behavior is untouched.
  //
  // Model:
  //   tags       the WORKING set (what the grid renders / dispatches).
  //              'global' scope at startup (== the library); 'session'
  //              scope after a manual load or a recovery restore.
  //   tagLibrary the library shadow (deep clones; never shares objects
  //              with the working set). Global-scope ops mirror the whole
  //              working set into it; session-scope ops upsert the single
  //              affected definition by label identity (no tag IDs — label
  //              is the existing identity of the whole tag system).


  // The library shadow. Materialized by loadTagLibraryAtStartup() — either
  // the file's set or the defaults. null only before the startup chain
  // resolves (op sites below defend against that microsecond window).
  let tagLibrary = null;

  // 'global'  = the working set IS the library (startup state).
  // 'session' = the working set belongs to a loaded session / recovered
  //             autosave (sticky for the rest of the app run — there is no
  //             "unload session" action; the next app start is global
  //             again).
  let tagsScope = 'global';

  // persistTagLibrary(): write the library shadow to tags.json via the
  // main process. Fire-and-forget by design (tag ops never block on disk
  // I/O; main serializes writes through its own queue); failures surface
  // through the reused autosave toast channel. A missing bridge method
  // (older preload / test stub) degrades to the pre-Phase-3 session-scoped
  // behavior instead of crashing the op.
  async function persistTagLibrary() {
    if (!Array.isArray(tagLibrary)) return;
    try {
      const result = await window.matchtag.saveTagLibrary(cloneTags(tagLibrary));
      if (result && result.ok === false) {
        showAutosaveToast('Could not save the tag library. Check disk space and file permissions.' +
          (result.error ? ' (' + result.error + ')' : ''));
      }
    } catch (e) {
      // Bridge method unavailable or IPC failure — the change still lives
      // in the working set and in any session file saved afterwards.
    }
  }

  // syncTagLibraryAfterOp(kind, matchLabel, tag): the ONE library-sync
  // point every tag-management op calls AFTER it succeeds.
  //   kind 'upsert'  explicit user ops (create / edit / delete /
  //                  reactivate): replace the library entry matched by
  //                  matchLabel (the PRE-edit label — renames relink), or
  //                  push when absent (a session-only tag edited during a
  //                  loaded session thereby joins the library).
  //   kind 'ensure'  implicit creation (Touchline auto-create): ADD the
  //                  definition only if the library lacks it — never
  //                  replace (a configured library tag must not be
  //                  flattened by a session that happens to lack the
  //                  definition).
  // In 'global' scope the whole working set is mirrored (the library IS
  // the working set — wholesale mirroring is robust against any mutation
  // path this function does not know about).
  function syncTagLibraryAfterOp(kind, matchLabel, tag) {
    if (tagsScope === 'global') {
      tagLibrary = cloneTags(tags);
    } else {
      if (!Array.isArray(tagLibrary)) tagLibrary = cloneTags(tags); // pre-startup defensive
      let idx = tagLibrary.findIndex((t) => t && t.label === matchLabel);
      if (idx === -1 && tag && typeof tag.label === 'string' && tag.label !== matchLabel) {
        // Rename relink in the library: an entry already holding the NEW
        // label is replaced rather than duplicated.
        idx = tagLibrary.findIndex((t) => t && t.label === tag.label);
      }
      if (kind === 'ensure') {
        if (idx === -1 && tag) tagLibrary.push(cloneTag(tag));
      } else if (idx >= 0 && tag) {
        tagLibrary[idx] = cloneTag(tag);
      } else if (tag) {
        tagLibrary.push(cloneTag(tag));
      }
    }
    persistTagLibrary();
  }

  // loadTagLibraryAtStartup(): startup step between loadSquad and
  // checkForRecoverableAutosave. Establishes the GLOBAL working set from
  // tags.json; never writes the file. Corrupt file → notice + defaults;
  // missing file → defaults (nothing written back until the first tag
  // change); IPC/bridge failure → defaults (graceful degradation).
  async function loadTagLibraryAtStartup() {
    let lib = null;
    try {
      lib = await window.matchtag.loadTagLibrary();
    } catch (e) {
      lib = null; // bridge missing (older preload) or IPC failure — keep defaults
    }
    if (lib && lib.corrupt) {
      // The main process preserved the unreadable file as
      // tags.json.corrupt for manual inspection (R2-C-3 philosophy).
      showAutosaveToast(
        'A saved tag library exists but couldn\u2019t be read — it was preserved for manual inspection at ' +
        (lib.path ? lib.path + '.corrupt' : 'an unknown location') +
        '. The default tags are being used.'
      );
    } else if (lib && Array.isArray(lib.tags)) {
      // The persistent library replaces the default working set (global
      // scope). Entries are filtered to usable definitions (an object
      // with a non-empty string label) and sanitized with the SAME
      // normalizer as session tags; shortcut fields load exactly as
      // stored (no silent mutation), unknown per-tag fields pass through.
      const sanitized = lib.tags
        .filter((t) => t && typeof t === 'object' && typeof t.label === 'string' && t.label)
        .map(normalizeTagFields);
      // W2-a (schema v6) + W2-c (schema v7): the loaded library then passes
      // through the ADDITIVE taxonomy upgrades IN ORDER — a pre-v6 library's
      // flat Chance gains `Size: {Big, Regular}` (PitchLog-SESSION-SCHEMA-
      // v1.0 §5.4) and its Goal gains `Own goal: {Yes}`
      // (PitchLog-OWN-GOAL-v1.0 §5.2); both idempotent, so an upgraded
      // library is untouched (persisted upgraded on the next tag op per the
      // standing R2-E rulings). Loaded SESSION libraries are authoritative
      // and get the groups through the migration ladder instead — no second
      // upgrade path here by design. Module missing → bridge-grade
      // degradation, never a crash.
      // P6 (2027-01-01): the chain gains the v5 endPoint-capability step
      // INNERMOST (version order) — a pre-Stage-8 persistent library's
      // Pass / Key Pass / Cross regain `endPoint: true` on load (the
      // spec §5 default the file never carried; an explicit false
      // survives as a deliberate opt-out). Absent module or step ->
      // exactly today's load (the K1 law).
      tags = (window.SessionSchema && typeof window.SessionSchema.upgradeTagsV6 === 'function')
        ? window.SessionSchema.upgradeTagsV8(window.SessionSchema.upgradeTagsV7(window.SessionSchema.upgradeTagsV6(
            typeof window.SessionSchema.upgradeTagsV5 === 'function' ? window.SessionSchema.upgradeTagsV5(sanitized) : sanitized)))
        : sanitized;
    }
    // Materialize the library shadow either way — it is the mirror target
    // for global-scope ops and the upsert base for session-scope ops.
    tagLibrary = cloneTags(tags);
    tagsScope = 'global';
    captureTagsBaseline();
    renderTagButtons();
    populateEventTypeFilter();
  }

  // describeLibraryDeltaAgainstDefaults(): counts what "Restore default
  // tags" would discard, measured against the PRISTINE default set — used
  // by the strong confirmation message.
  function describeLibraryDeltaAgainstDefaults() {
    const pristine = buildDefaultTags();
    const lib = Array.isArray(tagLibrary) ? tagLibrary : tags;
    const delta = { customized: 0, deactivated: 0, custom: [] };
    (lib || []).forEach((t) => {
      if (!t || typeof t.label !== 'string') return;
      if (DEFAULT_TAG_LABELS.has(t.label)) {
        const p = pristine.find((x) => x.label === t.label);
        if (!isActiveTag(t)) delta.deactivated++;
        else if (!p || JSON.stringify(t) !== JSON.stringify(p)) delta.customized++;
      } else {
        delta.custom.push(t.label);
      }
    });
    return delta;
  }

  // restoreDefaultTags(): the library-level reset ("Restore default
  // tags" in the Add/Edit Tag modal — the single tag-management surface).
  // Resets the LIBRARY to the pristine 19 defaults and persists it. In
  // 'global' scope the working set is reset with it (it IS the library);
  // in 'session' scope the loaded session's working set is left exactly
  // as it is (ruling 2: library changes never rewrite the session's
  // historical tag definitions). Saved session files are never touched.
  function restoreDefaultTags() {
    tagLibrary = buildDefaultTags();
    persistTagLibrary();
    if (tagsScope === 'global') {
      tags = buildDefaultTags();
      // Abort interval recordings whose tag definition no longer exists
      // (abort, never finish — deleting/resetting a tag must not log an
      // event); recordings for labels that survive the reset keep running.
      activeIntervals = Object.fromEntries(
        Object.entries(activeIntervals).filter(([label]) =>
          tags.some((t) => t.label === label && t.interval && isActiveTag(t)))
      );
      captureTagsBaseline();
      renderTagButtons();
      populateEventTypeFilter();
      closeAddTagModal();
      markAutosaveDirty();
      showAutosaveToast('Default tags restored.');
    } else {
      closeAddTagModal();
      showAutosaveToast('Default tags restored to the library. The current session keeps its own tags.');
    }
  }

  // Restore-defaults wiring — strong confirmation through the EXISTING
  // tagConfirmModal (same promise-driven pattern as rename relink and tag
  // deletion; no new modal, no parallel UI).
  if (btnRestoreDefaultTags) {
    btnRestoreDefaultTags.addEventListener('click', async () => {
      showAddTagError('');
      const delta = describeLibraryDeltaAgainstDefaults();
      const plural = (n) => (n === 1 ? '' : 's');
      const lines = [
        'Restore the DEFAULT tag library for the whole app?',
        '',
        'This discards, from the persistent tag library:',
        '- ' + delta.custom.length + ' custom tag' + plural(delta.custom.length) +
          (delta.custom.length ? ' (' + delta.custom.join(', ') + ')' : ''),
        '- ' + delta.customized + ' customized default tag' + plural(delta.customized) +
          ' (colour / size / shortcut / subtypes / qualifiers / interval)',
        '- ' + delta.deactivated + ' deactivated default tag' + plural(delta.deactivated) +
          ' (they become active again)',
        '',
        'Saved session files on disk are NOT modified.' +
          (tagsScope === 'session'
            ? ' The currently loaded session keeps its own tags — only the global library is reset.'
            : ' The current tag set is replaced with the pristine defaults.')
      ];
      const okRestore = await showTagConfirm(lines.join('\n'));
      if (!okRestore) return;
      restoreDefaultTags();
    });
  }

  // =========================================================================
  // R2-E Phase 2A: the shortcut identity system (spec v4.1 §5/§6/§7/§10/§15)
  // =========================================================================
  //
  // A tag's shortcut is the IDENTITY (normalized key character + exact
  // modifier set), derived from the stored key/mods fields — never stored
  // as a separate shape, never silently rewritten. NONE (empty or absent
  // key) is the explicit keyless identity: it dispatches nothing and
  // conflicts with nothing, including another NONE (§5). Malformed stored
  // shortcut fields are preserved as loaded and treated as inert (§6,
  // no-inference rule).

  // Canonical single-character form of a stored key. Identity comparison is
  // case-insensitive; the stored field itself is never rewritten.
  function parseStoredKeyChar(key) {
    if (typeof key !== 'string' || key.length !== 1) return null;
    return key.toLowerCase();
  }

  // Canonical modifier set of stored mods. Accepts case-insensitive
  // 'ctrl' / 'shift' / 'alt' tokens ('Ctrl' → ctrl, without rewriting the
  // stored field). Any other shape — a non-array, a non-string entry, or an
  // unknown token such as 'meta' (never storable per ruling R5) — is
  // MALFORMED: inert, preserved, diagnosed (no inference, §6).
  function parseStoredMods(mods) {
    if (mods === undefined || mods === null) return [];
    if (!Array.isArray(mods)) return null;
    const out = [];
    for (const m of mods) {
      if (typeof m !== 'string') return null;
      const t = m.toLowerCase();
      if (t !== 'ctrl' && t !== 'shift' && t !== 'alt') return null;
      if (!out.includes(t)) out.push(t);
    }
    return out;
  }

  // The identity of a stored tag's shortcut:
  //   { none: true }   keyless (NONE) — never dispatches, never conflicts
  //   { key, mods }    a valid identity (lowercase char + canonical set)
  //   { invalid: true }  malformed stored shortcut fields — inert + preserved
  function storedShortcutIdentity(tag) {
    if (!tag || typeof tag !== 'object') return { invalid: true };
    if (tag.key === undefined || tag.key === null || tag.key === '') return { none: true };
    const key = parseStoredKeyChar(tag.key);
    const mods = parseStoredMods(tag.mods);
    if (key === null || mods === null) return { invalid: true };
    return { key, mods };
  }

  // The identity of a keydown event. Ruling R5: Meta maps to Ctrl for
  // DISPATCH (and undo) only — Cmd+K fires a Ctrl+K tag; 'meta' is never
  // a storable modifier.
  function eventShortcutIdentity(e) {
    if (!e || typeof e.key !== 'string') return null;
    const mods = [];
    if (e.ctrlKey || e.metaKey) mods.push('ctrl');
    if (e.altKey) mods.push('alt');
    if (e.shiftKey) mods.push('shift');
    return { key: e.key.toLowerCase(), mods };
  }

  // Comparable identity key: character + lexically-sorted modifier set.
  function identityKey(key, mods) {
    return key + '|' + (mods || []).slice().sort().join('+');
  }

  function modsSetEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    return a.every((m) => b.includes(m));
  }

  // ---------- §7: reserved / protected shortcuts (two enforcement layers) ----------
  //
  // ONE set, TWO layers:
  //   Assignment layer — validateTagShortcut() REJECTS these identities
  //     when creating / editing / reactivating a tag (category diagnostic,
  //     §15 channel 1 inline + channel 3 console).
  //   Dispatch layer — the keydown dispatcher SKIPS these identities even
  //     when stored data contains one (a Phase 1 session or a hand-edited
  //     file), so the menu accelerator / app function always wins and a tag
  //     never double-fires (Case B).
  //
  // Evidence base (Stage 0 xdotool probe on THIS app, Linux / US layout —
  // recorded in the R2E-PHASE2A-STAGE0-PROBE worklog entry): every reserved
  // accelerator identity below was confirmed firing through Electron's
  // DEFAULT menu (this app registers no custom menu, main.js); the free
  // list (ctrl+x/c/v/a, ctrl+=, alt+f/e/v/h, f12) was confirmed NOT firing
  // any menu action. The numpad ctrl+'+' question is deliberately NOT
  // inferred here — that is the NAT-4 pre-delivery gate (AMD-1).
  const RESERVED_SHORTCUTS = new Map();
  function reserveShortcut(key, mods, why) {
    RESERVED_SHORTCUTS.set(identityKey(key, mods), why);
  }
  // Electron default-menu accelerators (Stage 0 xdotool-confirmed).
  reserveShortcut('r', ['ctrl'], 'menu accelerator: reload');
  reserveShortcut('r', ['ctrl', 'shift'], 'menu accelerator: force reload');
  reserveShortcut('i', ['ctrl', 'shift'], 'menu accelerator: developer tools');
  reserveShortcut('-', ['ctrl'], 'menu accelerator: zoom out');
  reserveShortcut('0', ['ctrl'], 'menu accelerator: reset zoom');
  // Zoom-in fires on Ctrl+Shift+'+' (key '+', code Equal on US layout).
  // Per the v4 keyboard-identification contract, Ctrl+Shift+= IS this
  // identity (Shift+'=' types '+') — it is NOT auto-converted to a separate
  // "Ctrl+Plus" identity, and the numpad ctrl+'+' variant is left to NAT-4.
  reserveShortcut('+', ['ctrl', 'shift'], 'menu accelerator: zoom in');
  reserveShortcut('w', ['ctrl'], 'menu accelerator: close window');
  reserveShortcut('f11', [], 'menu accelerator: toggle fullscreen');
  // In-app function keys. The app's own keydown branches handle these
  // modifier-agnostically (Space on e.code, Escape / arrows on e.key, undo
  // on the §13 guard), so EVERY modifier state of these keys is reserved —
  // a stored tag with one of these identities could never dispatch and
  // must not be assignable.
  const RESERVED_APP_KEYS = [
    [' ', 'app function: play/pause (Space)'],
    ['escape', 'app function: close overlays (Escape)'],
    ['arrowleft', 'app function: video seek (Left arrow)'],
    ['arrowright', 'app function: video seek (Right arrow)']
  ];
  const ALL_MOD_COMBOS = [
    [], ['ctrl'], ['alt'], ['shift'],
    ['ctrl', 'alt'], ['ctrl', 'shift'], ['alt', 'shift'],
    ['ctrl', 'alt', 'shift']
  ];
  for (const reservedAppKey of RESERVED_APP_KEYS) {
    for (const mods of ALL_MOD_COMBOS) reserveShortcut(reservedAppKey[0], mods, reservedAppKey[1]);
  }
  // Undo z-family (spec §13): the exact guard matches (Ctrl OR Meta) with
  // key 'z' case-insensitively and does NOT exclude Shift/Alt — so every
  // ctrl-superset of 'z' is an undo trigger and reserved.
  reserveShortcut('z', ['ctrl'], 'app function: undo (Ctrl/Cmd+Z)');
  reserveShortcut('z', ['ctrl', 'shift'], 'app function: undo (Ctrl/Cmd+Shift+Z — the §13 guard has no shift exclusion)');
  reserveShortcut('z', ['ctrl', 'alt'], 'app function: undo (Ctrl/Cmd+Alt+Z — the §13 guard has no alt exclusion)');
  reserveShortcut('z', ['ctrl', 'alt', 'shift'], 'app function: undo (Ctrl/Cmd+Alt+Shift+Z — the §13 guard has no shift/alt exclusion)');
  // Stage 3 F1: the top-bar toggle. Reserved in BOTH layers (assignment +
  // dispatch) so a tag can never claim Ctrl+Shift+B and the toggle can
  // never collide with a tag shortcut.
  reserveShortcut('b', ['ctrl', 'shift'], 'app function: toggle top bar (Ctrl+Shift+B — Stage 3 F1)');

  function reservedShortcutWhy(key, mods) {
    return RESERVED_SHORTCUTS.get(identityKey(key, mods)) || null;
  }

  // ---------- R4/R7: effective-form derived views ----------
  //
  // Every DISPLAYED shortcut is derived from the stored identity — there is
  // no separate stored display string (single source of truth). Modifier
  // order is fixed: Ctrl → Alt → Shift (ruling R7). NONE and malformed
  // identities display nothing. The key character is shown exactly as
  // stored (no case inference).
  function shortcutDisplayLabel(tag) {
    const stored = storedShortcutIdentity(tag);
    if (!stored || stored.none || stored.invalid) return '';
    const parts = [];
    if (stored.mods.includes('ctrl')) parts.push('Ctrl');
    if (stored.mods.includes('alt')) parts.push('Alt');
    if (stored.mods.includes('shift')) parts.push('Shift');
    parts.push(tag.key);
    return parts.join('+');
  }

  // The same derivation for a raw (key, mods) candidate — used in validator
  // diagnostics so messages name the effective form the user is choosing.
  function candidateShortcutLabel(key, mods) {
    const parts = [];
    if (mods.includes('ctrl')) parts.push('Ctrl');
    if (mods.includes('alt')) parts.push('Alt');
    if (mods.includes('shift')) parts.push('Shift');
    parts.push(key);
    return parts.join('+');
  }

  // ---------- §10 / AMD-2 clause R-1: the ONE shared shortcut validator ----------
  //
  // Every write path — create, edit, and soft-delete REACTIVATION —
  // validates through this single function. The validation order is fixed
  // (§10): identity validity (§6) FIRST, then reserved/protected (§7), then
  // duplicates (§10). NONE (empty key) is valid and conflicts with nothing.
  // Duplicate detection is NON-MUTATING (ruling R1): it reports, it never
  // reassigns anything by itself.
  //
  // Returns:
  //   { ok: true, identity|null, warn? }  valid (identity null = NONE);
  //                                        warn = { message } for the
  //                                        non-blocking duplicate-inactive
  //                                        notice
  //   { ok: false, category, message }     'invalid' | 'reserved' |
  //                                        'duplicate-active'
  function validateTagShortcut(key, mods, exceptTag) {
    // §6 — identity validity (no inference: a malformed candidate is
    // rejected outright, never coerced).
    if (key !== undefined && key !== null && key !== '' && parseStoredKeyChar(key) === null) {
      return { ok: false, category: 'invalid',
        message: 'That shortcut is not valid — use a single key character, or leave the key blank for a keyless tag.' };
    }
    const parsedMods = parseStoredMods(mods);
    if (parsedMods === null) {
      return { ok: false, category: 'invalid',
        message: 'Those modifiers are not valid — use only the Ctrl / Shift / Alt checkboxes.' };
    }
    // §5 — NONE: keyless. Conflicts with nothing (including another NONE).
    if (key === undefined || key === null || key === '') {
      return { ok: true, identity: null };
    }
    const parsedKey = parseStoredKeyChar(key);

    // §7 — reserved/protected (assignment layer).
    const why = reservedShortcutWhy(parsedKey, parsedMods);
    if (why) {
      return { ok: false, category: 'reserved',
        message: candidateShortcutLabel(key, parsedMods) + ' is reserved (' + why + ') — choose another key or modifier combination.' };
    }

    // §10 — duplicates. An ACTIVE tag holding the exact identity blocks;
    // an INACTIVE (soft-deleted) tag holding it is a non-mutating warning
    // (the inactive definition keeps its stored fields; reactivating it
    // later runs this same validator and will block if still taken).
    let warn = null;
    for (const t of tags) {
      if (t === exceptTag) continue;
      const sid = storedShortcutIdentity(t);
      if (!sid || sid.none || sid.invalid) continue;
      if (sid.key !== parsedKey || !modsSetEqual(sid.mods, parsedMods)) continue;
      if (isActiveTag(t)) {
        return { ok: false, category: 'duplicate-active',
          message: 'That shortcut (' + candidateShortcutLabel(key, parsedMods) + ') is already used by tag "' + t.label + '".' };
      }
      warn = { message: 'Note: the deleted tag "' + t.label + '" still stores ' +
        candidateShortcutLabel(key, parsedMods) + ' — reactivating it later will require revalidation.' };
    }
    return { ok: true, identity: { key: parsedKey, mods: parsedMods }, warn };
  }

  // §15 diagnostics, channel 3: structured console warnings (machine-
  // traceable), alongside the inline modal error (channel 1) and the
  // per-button warn-dot (channel 2).
  function warnShortcutDiagnostics(message) {
    console.warn('[PitchLog][shortcut] ' + message);
  }

  // T5b digit fallback (CREATE path only — AMD-2 prohibits it for
  // reactivation). Ruling R3: the scan skips reserved identities (no digit
  // combination is reserved today, but the rule is normative so the
  // fallback can never hand out a protected combo) and identities held by
  // ACTIVE tags. Returns '' (keyless) when no digit combination is free —
  // the documented T5b trade-off.
  function firstFreeDigitCombo(mods) {
    for (let i = 0; i <= 9; i++) {
      const d = String(i);
      if (reservedShortcutWhy(d, mods)) continue;
      const taken = tags.some((t) => {
        if (!isActiveTag(t)) return false;
        const sid = storedShortcutIdentity(t);
        return !!sid && !sid.none && !sid.invalid && sid.key === d && modsSetEqual(sid.mods, mods);
      });
      if (!taken) return d;
    }
    return '';
  }

  // R2-E Phase 2A (spec §6): UNIFIED shortcut matching. A tag matches an
  // event iff its stored identity is valid, non-NONE, and EXACTLY equals
  // the event identity — same key character (case-insensitive) AND the
  // same modifier set (a missing or extra modifier disqualifies). This
  // closes the Phase 1 legacy quirk where a mods-less tag fired on ANY
  // modifier state of its key (Ctrl+3 fired the plain '3' tag): the plain
  // '3' tag now requires the bare '3' press, exactly like every other
  // identity.
  function tagShortcutMatches(tag, e) {
    if (!isActiveTag(tag)) return false;
    const stored = storedShortcutIdentity(tag);
    if (!stored || stored.none || stored.invalid) return false;
    const ev = eventShortcutIdentity(e);
    if (!ev) return false;
    return stored.key === ev.key && modsSetEqual(stored.mods, ev.mods);
  }

  // R2-E Phase 2A (spec §15): grid-level shortcut diagnostics — the
  // warn-dot (channel 2) + console warnings (channel 3) for shortcut states
  // that exist in STORED data (loaded from a file; assignment-time conflicts
  // are blocked in the modal and never reach the grid). NON-MUTATING:
  // nothing is ever auto-fixed. Case B = a reserved identity in stored data;
  // Case A = duplicate identities among active tags (only possible in
  // externally edited data — the validator blocks both at assignment).
  function computeShortcutDiagnostics() {
    const issues = []; // { tag, kind: 'reserved'|'duplicate'|'malformed', message }
    const byIdentity = new Map();
    tags.forEach((tag) => {
      if (!isActiveTag(tag)) return;
      const sid = storedShortcutIdentity(tag);
      if (!sid || sid.none) return;
      if (sid.invalid) {
        issues.push({ tag, kind: 'malformed',
          message: 'tag "' + tag.label + '" has malformed stored shortcut fields — it will not fire on any key (edit the tag to fix them)' });
        return;
      }
      const label = shortcutDisplayLabel(tag);
      const why = RESERVED_SHORTCUTS.get(identityKey(sid.key, sid.mods));
      if (why) {
        issues.push({ tag, kind: 'reserved',
          message: 'tag "' + tag.label + '" holds the reserved shortcut ' + label + ' (' + why + ') — it will not dispatch; edit the tag to choose another key' });
      }
      const idk = identityKey(sid.key, sid.mods);
      if (!byIdentity.has(idk)) byIdentity.set(idk, []);
      byIdentity.get(idk).push({ tag, label });
    });
    byIdentity.forEach((holders) => {
      if (holders.length < 2) return;
      holders.forEach((h) => issues.push({ tag: h.tag, kind: 'duplicate',
        message: 'tag "' + h.tag.label + '" shares the shortcut ' + h.label + ' with another active tag — only the first definition fires; edit one of them' }));
    });
    return issues;
  }

  // §15 channel 3 spam guard: console warnings are emitted once per CHANGED
  // diagnostic set, so frequent re-renders (interval start/finish, CRUD)
  // do not repeat the same warnings.
  let lastShortcutDiagnosticsSignature = '';

  function renderTagButtons() {
    tagButtonsEl.innerHTML = '';
    const shortcutIssues = computeShortcutDiagnostics();
    const issueByTag = new Map();
    shortcutIssues.forEach((i) => { if (!issueByTag.has(i.tag)) issueByTag.set(i.tag, i); });
    const signature = shortcutIssues.map((i) => i.kind + ':' + i.tag.label).sort().join(';');
    if (shortcutIssues.length && signature !== lastShortcutDiagnosticsSignature) {
      shortcutIssues.forEach((i) => warnShortcutDiagnostics(i.message));
    }
    lastShortcutDiagnosticsSignature = shortcutIssues.length ? signature : '';
    tags.forEach((tag) => {
      // R2-E Phase 1: deleted (deactivated) tags leave the active grid.
      if (!isActiveTag(tag)) return;
      const recording = tag.interval && isRecordingInterval(tag);
      const btn = document.createElement('button');
      const sizeClass = tag.size === 's' ? ' tag-btn-s' : (tag.size === 'l' ? ' tag-btn-l' : '');
      btn.className = 'tag-btn' + sizeClass + (recording ? ' tag-btn-recording' : '');
      // R2-E Phase 1: per-tag custom colour, applied as CSS custom
      // properties (styles.css falls back to the pre-R2-E palette when
      // unset; the recording state's !important rules still win).
      if (tag.color && /^#[0-9a-fA-F]{6}$/.test(tag.color)) {
        btn.style.setProperty('--tag-color-bg', tag.color + '26');
        btn.style.setProperty('--tag-color-border', tag.color + '66');
        btn.style.setProperty('--tag-color-hover', tag.color + '2e');
        btn.style.setProperty('--tag-color-accent', tag.color);
      }
      // R2-E Phase 2A (R4/R7): the badge shows the DERIVED effective form
      // ("Ctrl+k", "Ctrl+Alt+Shift+K", …) — legacy single-key tags render
      // exactly their key character, so pre-Phase-2A grids are visually
      // unchanged. NONE and malformed identities render an empty badge.
      const badge = shortcutDisplayLabel(tag);
      // R2-E Phase 2A (§15 channel 2): the warn-dot flags stored-data
      // shortcut states (reserved / duplicate / malformed) — never rendered
      // for a clean shortcut, and it never changes anything by itself.
      const issue = issueByTag.get(tag) || null;
      btn.innerHTML = `
        <span>${escapeHtml(tag.label)}${tag.interval ? ' ⏱' : ''}</span>
        <span class="key"${badge ? ' title="' + escapeAttr(badge) + '"' : ''}>${escapeHtml(badge)}</span>
        ${recording ? '<span class="tag-recording-label">Recording…</span>' : ''}
        ${tagHasDetails(tag) ? '<span class="tag-detail-dot" title="Has extra detail options"></span>' : ''}
        ${issue ? '<span class="tag-warn-dot" role="img" aria-label="Shortcut warning: ' + escapeAttr(issue.message) + '" title="' + escapeAttr(issue.message) + '"></span>' : ''}
      `;
      btn.addEventListener('click', () => handleTagPress(tag, btn));
      // R2-E Phase 1: right-click opens this tag in the edit modal. A
      // visible per-button affordance is deliberately avoided — the grid is
      // hammered at match speed and an inline edit control would cause
      // accidental edits; contextmenu cannot fire while tagging.
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        openAddTagModal(tag);
      });
      tagButtonsEl.appendChild(btn);
    });
  }

  // (4) P2 polish round: click feedback — a brief red ring pulse on the
  // pressed tag button so a registration is visible at match speed even
  // with no video loaded. Keyboard and touchline presses fall back to the
  // matching grid button (found by label).
  function findTagButtonByLabel(label) {
    if (!tagButtonsEl) return null;
    const btns = tagButtonsEl.querySelectorAll('.tag-btn');
    for (const b of btns) {
      const span = b.querySelector('span');
      if (span && span.textContent === label) return b;
    }
    return null;
  }
  function flashTagFeedback(btn) {
    if (!btn) return;
    btn.classList.remove('tag-flash');
    void btn.offsetWidth; // restart the animation if one is mid-flight
    btn.classList.add('tag-flash');
    setTimeout(() => btn.classList.remove('tag-flash'), 650);
  }

  function handleTagPress(tag, sourceBtn) {
    // Tagging no longer requires a video. The match clock provides the timestamp.
    if (tag.interval) {
      if (isRecordingInterval(tag)) { finishInterval(tag); flashTagFeedback(sourceBtn); }
      else { startInterval(tag); } // start: the recording pulse already gives feedback
    } else {
      logEvent(tag);
      flashTagFeedback(sourceBtn || findTagButtonByLabel(tag.label));
    }
  }

  function startInterval(tag) {
    // Capture BOTH clocks at the START: the video clock (used when a video
    // is loaded — existing behavior) and the independent match clock (used
    // when no video is available, so interval events carry real match times
    // instead of 0 — F2 fix).
    activeIntervals[tag.label] = {
      startTime: getCurrentTime(),
      startMatchSeconds: getCurrentMatchSeconds(),
      startPeriod: matchClock.period
    };
    renderTagButtons();
  }

  // buildEventTimestamps(): creates the match-time fields for an event.
  // `anchor` (optional): { matchSeconds, period } captured at an earlier
  // moment — used by no-video interval events (F2) so their match-time
  // fields describe the interval START and stay mutually consistent with
  // the interval bounds (matchTime == startTime, matchSeconds ==
  // floor(startTime)) instead of mixing a zero video clock with the match
  // clock. When omitted (all instant events, and video-linked intervals),
  // behavior is exactly as before.
  function buildEventTimestamps(anchor) {
    // videoTime is null when no video is loaded OR when the video failed to load
    // (video.readyState === 0 means no data has loaded, which happens when the
    // video file is missing/corrupt). This prevents storing videoTime=0 for
    // events tagged while a broken video path is set.
    // §5.4 (Stage 7): the mode-aware "video actually usable" test — a
    // YouTube source participates exactly like a local file (wrapper time);
    // the local branch is byte-identically preserved.
    const videoLoaded = isYouTubeMode() ? ytPlayerReady : (currentVideoPath && video.readyState >= 2);
    const videoTime = videoLoaded ? getCurrentTime() : null;
    const matchSeconds = anchor ? anchor.matchSeconds : getCurrentMatchSeconds();
    const period = anchor ? anchor.period : matchClock.period;
    return {
      videoTime: videoTime,
      matchTime: matchSeconds,
      matchSeconds: Math.floor(matchSeconds),
      officialMinute: formatOfficialMinute(matchSeconds, period),
      second: Math.floor(matchSeconds) % 60,
      period: period
    };
  }

  // DM-1b (spec §2.2/§8.4 — PitchLog-DEFERRED-METRICS-v1.0): the session
  // auto-link window. linkWindowSec is a TOP-LEVEL session field (default
  // 10; 0 disables auto-fill entirely). Read policy (§8.4): a finite number
  // passes through verbatim (negatives disable, exactly like the module
  // law); absent or non-numeric falls back to the default. Carried by the
  // save and autosave payloads; a fresh session starts at the default.
  const LINK_WINDOW_DEFAULT_SEC = 10;
  let linkWindowSec = LINK_WINDOW_DEFAULT_SEC;
  function readLinkWindowSec(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : LINK_WINDOW_DEFAULT_SEC;
  }

  // DM-2b (spec §3.1/§10.1 — PitchLog-OPPONENT-LINE-v1.0): the recorded
  // opponent line. opponentLines is a TOP-LEVEL session object — at most
  // one x-fraction per period (the '1H'/'2H'/'ET1'/'ET2' keys; last write
  // wins); null = no coverage (the honest absent state, never an empty
  // object). The renderer is the object's WRITER: on restore it keeps the
  // LIVE entries only (finite numbers) — a dead stored value is neither
  // displayable nor measurable and is dropped at the next save (the ladder
  // itself never drops anything; this is the writer's sanitation, §10.1).
  // Carried by the save and autosave payloads; a fresh session has no lines.
  let opponentLines = null;
  function readOpponentLines(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
    const out = {};
    Object.keys(v).forEach((k) => {
      const x = v[k];
      if (typeof x === 'number' && isFinite(x)) out[k] = x;
    });
    return Object.keys(out).length ? out : null;
  }
  // The panel owns exactly these four period keys (the period model's
  // playing periods, extra time included). Other keys in the object (a
  // hand-edited exotic period) ride along untouched — the panel never
  // drops what it did not write.
  const LINE_PERIODS = [['matchLine1H', '1H'], ['matchLine2H', '2H'],
    ['matchLineET1', 'ET1'], ['matchLineET2', 'ET2']];
  function syncLineInputs() {
    LINE_PERIODS.forEach(([id, period]) => {
      const el = document.getElementById(id);
      if (!el) return;
      const x = opponentLines ? opponentLines[period] : undefined;
      el.value = (typeof x === 'number' && isFinite(x)) ? String(Math.round(x * 100)) : '';
    });
  }
  // Returns the next session object from the four inputs: blank → the period
  // is not recorded (its key removed); a finite 0–100 → the fraction; anything
  // else (out of range, non-numeric) → not recorded AND the input cleared so
  // the panel always shows the live state (the linkWindowSec normalization
  // precedent — never clamped, never invented). Empty → null (no coverage).
  function writeOpponentLinesFromInputs() {
    const next = Object.assign({}, opponentLines || {});
    LINE_PERIODS.forEach(([id, period]) => {
      const el = document.getElementById(id);
      if (!el) return;
      const raw = el.value.trim();
      const v = Number(raw);
      if (raw === '' || !isFinite(v) || v < 0 || v > 100) {
        delete next[period];
        el.value = '';
      } else {
        next[period] = v / 100;
      }
    });
    opponentLines = Object.keys(next).length ? next : null;
  }

  // buildEventBase(tag): creates the common event fields shared by instant
  // and interval events. Includes the v3 match-time fields plus the legacy
  // `time` field (aliased to matchTime) for backward compatibility.
  // `anchor` is only provided for no-video interval events (see F2 above).
  function buildEventBase(tag, anchor) {
    const ts = buildEventTimestamps(anchor);
    return {
      id: nextEventId++,
      time: ts.matchTime,          // legacy alias for matchTime
      videoTime: ts.videoTime,
      matchTime: ts.matchTime,
      matchSeconds: ts.matchSeconds,
      officialMinute: ts.officialMinute,
      second: ts.second,
      period: ts.period,
      label: tag.label,
      subtype: null,
      // R1: first-class outcome field. Every new event starts null (outcome
      // is optional and must never block event creation); the detail panel
      // exposes controls only for OUTCOME_APPLICABLE labels.
      outcome: null,
      qualifiers: {},
      // Stage 8 (spec §4): events gain one OPTIONAL end point, same shape as
      // location ({ x, y } or null), set AFTER creation on the existing event
      // (§6 — the tag click path stays synchronous); never inferred, at most
      // one per event.
      location: null,
      endLocation: null,
      playerId: matchClock.selectedPlayerId || null,
      playerOffId: null,
      playerOnId: null,
      side: matchClock.selectedTeam === 'our' ? 'for' : matchClock.selectedTeam === 'opponent' ? 'against' : null,
      team: matchClock.selectedTeam,
      sequenceId: matchClock.activeSequenceId || null,
      scoreForBefore: matchClock.scoreFor,
      scoreAgainstBefore: matchClock.scoreAgainst
    };
  }

  // DM-1b (spec §2.2 + §7.2 ratification): the ONLY writer of the optional
  // event field relatedEventId. Called at event creation, BEFORE the event
  // joins the session list (the resolver scans the existing list; the
  // draft is passed separately). The writer team gate is a CALL-SITE law:
  // the offer is made only on our-team drafts — the resolver itself is
  // draft-team-agnostic, so this gate is what keeps opponent-side links
  // from ever existing in honest data. window.EventLink absent (engine
  // missing) → capture self-disables (the K1 law); a null offer leaves the
  // field absent (never written as null).
  function applyEventAutoLink(event) {
    if (!window.EventLink || typeof window.EventLink.resolveAutoLink !== 'function') return;
    if (!event || event.team !== 'our') return;
    const id = window.EventLink.resolveAutoLink(events, event, linkWindowSec);
    if (id !== null && id !== undefined) event.relatedEventId = id;
  }

  function finishInterval(tag) {
    const active = activeIntervals[tag.label];
    if (!active) return;
    delete activeIntervals[tag.label];

    // F2 fix: decide which clock owns the interval bounds using the SAME
    // "is the video actually usable" test as buildEventTimestamps(), so the
    // two never disagree (both run in this synchronous block).
    // §5.4 (Stage 7): the mode-aware "video actually usable" test — a
    // YouTube source participates exactly like a local file (wrapper time);
    // the local branch is byte-identically preserved (same law as
    // buildEventTimestamps — the two never disagree).
    const videoLoaded = isYouTubeMode() ? ytPlayerReady : (currentVideoPath && video.readyState >= 2);
    let startTime, endTime, anchor = null;
    if (videoLoaded) {
      // Video linked (existing behavior, preserved): interval bounds are
      // video times, and the match-time fields describe the FINISH moment.
      const currentTime = getCurrentTime();
      startTime = Math.min(active.startTime, currentTime);
      endTime = Math.max(active.startTime, currentTime);
    } else {
      // No usable video: use the independent match clock for the interval
      // bounds (captured at START and FINISH), and anchor the event's
      // match-time fields to the START so the whole event is internally
      // consistent: time == matchTime == startTime, matchSeconds ==
      // floor(startTime), officialMinute/second derived from startTime.
      const endMatchSeconds = getCurrentMatchSeconds();
      startTime = Math.min(active.startMatchSeconds, endMatchSeconds);
      endTime = Math.max(active.startMatchSeconds, endMatchSeconds);
      anchor = { matchSeconds: startTime, period: active.startPeriod };
    }
    const event = Object.assign(buildEventBase(tag, anchor), {
      time: startTime, isInterval: true, startTime, endTime, matchTime: startTime
    });
    // DM-1b (§8.2): NO auto-link hook here — all four press-side labels
    // (Press / Press Win / Recovery / Interception) are instant tags; the
    // only interval tag is Possession. If a customized tag library ever
    // makes a press-side label an interval tag, the hook will not fire for
    // it (the v1 limit stated in the spec).
    events.push(event);
    events.sort((a, b) => a.time - b.time);
    lastLoggedEventId = event.id;
    updateUndoButton();
    renderTagButtons();
    renderEventList();
    openDetailPanel(tag, event);
    markAutosaveDirty();
  }

  function logEvent(tag) {
    const event = buildEventBase(tag);
    // DM-1b (§2.2): the auto-link offer — the only writer of
    // relatedEventId (the four press-side labels; our-team drafts only,
    // §7.2). Runs BEFORE the join so the resolver scans the prior events.
    applyEventAutoLink(event);
    // For goal events, update the live score
    if (tag.label === 'Goal' || tag.label === 'GOAL') {
      if (matchClock.selectedTeam === 'our') {
        event.scoreForBefore = matchClock.scoreFor;
        event.scoreAgainstBefore = matchClock.scoreAgainst;
        matchClock.scoreFor++;
        event.scoreForAfter = matchClock.scoreFor;
        event.scoreAgainstAfter = matchClock.scoreAgainst;
      } else if (matchClock.selectedTeam === 'opponent') {
        event.scoreForBefore = matchClock.scoreFor;
        event.scoreAgainstBefore = matchClock.scoreAgainst;
        matchClock.scoreAgainst++;
        event.scoreForAfter = matchClock.scoreFor;
        event.scoreAgainstAfter = matchClock.scoreAgainst;
      }
      renderScoreboard();
    }
    events.push(event);
    events.sort((a, b) => a.time - b.time);
    lastLoggedEventId = event.id;
    updateUndoButton();
    renderEventList();
    openDetailPanel(tag, event);
    markAutosaveDirty();
  }

  let lastLoggedEventId = null;

  // F3 fix — shared score-correction for goal removal (single system, used by
  // BOTH the undo button and the per-event delete button; NOT a second undo
  // system). Called AFTER the goal event has been removed from `events`.
  //
  // How it works (no blind subtraction):
  //   1. Restore the live score to the exact pre-goal state recorded on the
  //      removed event itself (scoreForBefore/scoreAgainstBefore were
  //      captured at tag time = "reliable previous state").
  //   2. Every remaining event that was logged AFTER the removed goal
  //      (event ids are assigned monotonically at log time, so id >
  //      removed.id means "logged later") carries score fields that include
  //      the removed goal's increment. Shift their stored
  //      scoreForBefore/scoreAgainstBefore (and After, on goals) by the
  //      removed goal's delta so the whole chain stays consistent.
  //   3. Re-apply the deltas of the remaining goals logged after the removed
  //      one ("derive the restored score from the remaining goal events") so
  //      the live score lands on the correct final value for mid-stream
  //      deletions too.
  // For the undo path the removed goal is by definition the most recently
  // logged event, so steps 2/3 find nothing and the result is exactly the
  // pre-goal match state. Own goals / penalties follow the existing goal
  // representation (team selection alone decides which side increments), so
  // no special cases are needed.
  function applyGoalRemovalScoreCorrection(removedEvent) {
    if (!removedEvent || typeof removedEvent !== 'object') return false;
    if (removedEvent.label !== 'Goal' && removedEvent.label !== 'GOAL') return false;
    // scoreForAfter/scoreAgainstAfter are only set by logEvent() when the
    // goal actually incremented the score. A goal tagged with no team
    // selected never changed the score, and removing it must not either.
    if (removedEvent.scoreForAfter == null || removedEvent.scoreAgainstAfter == null) return false;
    const beforeF = Number(removedEvent.scoreForBefore);
    const beforeA = Number(removedEvent.scoreAgainstBefore);
    const dF = Number(removedEvent.scoreForAfter) - beforeF;
    const dA = Number(removedEvent.scoreAgainstAfter) - beforeA;
    // Sanity gate: logEvent() always increments exactly one side by 1.
    // Anything else is not a score-changing goal in the current model —
    // leave the score untouched rather than corrupt it.
    if (!Number.isFinite(beforeF) || !Number.isFinite(beforeA)) return false;
    if (!((dF === 0 && dA === 1) || (dF === 1 && dA === 0))) return false;

    matchClock.scoreFor = beforeF;
    matchClock.scoreAgainst = beforeA;

    events.forEach((ev) => {
      if (!(ev && typeof ev === 'object') || ev.id == null || !(ev.id > removedEvent.id)) return;
      // This event was logged after the removed goal: its score fields
      // include the removed goal's increment.
      if (ev.scoreForBefore != null) ev.scoreForBefore -= dF;
      if (ev.scoreAgainstBefore != null) ev.scoreAgainstBefore -= dA;
      if (ev.scoreForAfter != null) ev.scoreForAfter -= dF;
      if (ev.scoreAgainstAfter != null) ev.scoreAgainstAfter -= dA;
      // If it is itself a score-changing goal, re-apply its own increment to
      // the live score so the final value reflects the remaining goals.
      if ((ev.label === 'Goal' || ev.label === 'GOAL') &&
          ev.scoreForAfter != null && ev.scoreAgainstAfter != null) {
        matchClock.scoreFor += Number(ev.scoreForAfter) - Number(ev.scoreForBefore);
        matchClock.scoreAgainst += Number(ev.scoreAgainstAfter) - Number(ev.scoreAgainstBefore);
      }
    });

    renderScoreboard();
    return true;
  }

  function updateUndoButton() {
    btnUndo.disabled = lastLoggedEventId == null || !events.some((e) => e.id === lastLoggedEventId);
  }

  function undoLastTag() {
    if (lastLoggedEventId == null) return;
    const undoneEvent = events.find((e) => e.id === lastLoggedEventId);
    if (activeDetailEvent && activeDetailEvent.id === lastLoggedEventId) closeDetailPanel();
    events = events.filter((e) => e.id !== lastLoggedEventId);
    lastLoggedEventId = null;

    // F3 fix: if the undone event was a goal that changed the live score,
    // restore the exact pre-goal match state (see
    // applyGoalRemovalScoreCorrection). For undo this is precise: the goal is
    // the most recently logged event, so no event was logged after it and
    // every remaining event's score fields were captured before the goal —
    // already consistent with the restored state.
    applyGoalRemovalScoreCorrection(undoneEvent);

    updateUndoButton();
    renderEventList();
    markAutosaveDirty();
  }

  btnUndo.addEventListener('click', undoLastTag);

  // ---------- Detail panel (subtypes, qualifiers & pitch location) ----------

  let activeDetailTag = null;
  let activeDetailEvent = null;


  // Stage 3 F6 — THE authoritative pitch click→coordinate mapping, shared
  // by every interactive pitch surface (detail-panel pitch and the pitch
  // dock). Events store normalized locations in [0,1]; rendering multiplies
  // them by the 700x450 viewBox (cx = x*700, cy = y*450), so a stored
  // location stays at the SAME proportional spot at every pitch size.
  //
  // This helper accounts for the SVG geometry exactly: under
  // preserveAspectRatio="xMidYMid meet" a viewBox of 0 0 700 450 letterboxes
  // inside the element box whenever the two aspect ratios differ, so the
  // click is mapped against the DRAWN CONTENT box (centred), not the raw
  // element rect. Clicks in the letterbox clamp to the nearest edge via
  // clamp01. There is exactly ONE such mapping in the app — no duplicate
  // coordinate math that can drift apart.
  //
  // (The Touchline Mode pitch keeps its own pre-Stage-3 handler untouched,
  // per the Stage 3 spec's Touchline-preservation requirement.)
  function pitchPointFromClick(svgEl, clientX, clientY) {
    const rect = svgEl.getBoundingClientRect();
    let vbW = 700, vbH = 450;
    const rawVb = svgEl.getAttribute ? svgEl.getAttribute('viewBox') : null;
    if (rawVb) {
      const parts = String(rawVb).trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts.every((n) => isFinite(n)) && parts[2] > 0 && parts[3] > 0) {
        vbW = parts[2]; vbH = parts[3];
      }
    }
    let contentW = rect.width, contentH = rect.height, offX = 0, offY = 0;
    if (rect.width > 0 && rect.height > 0) {
      const scale = Math.min(rect.width / vbW, rect.height / vbH);
      contentW = vbW * scale;
      contentH = vbH * scale;
      offX = (rect.width - contentW) / 2;
      offY = (rect.height - contentH) / 2;
    }
    return {
      x: clamp01(contentW > 0 ? (clientX - rect.left - offX) / contentW : 0),
      y: clamp01(contentH > 0 ? (clientY - rect.top - offY) / contentH : 0)
    };
  }

  function openDetailPanel(tag, event) {
    activeDetailTag = tag;
    activeDetailEvent = event;
    renderDetailPanel();
    detailPanel.style.display = 'block';
    // F1.1: in Touchline Mode the full-screen overlay (z-index 200) sits
    // above the detail panel's normal layer (z-index 20), so the detail UI
    // opened after a quick tag was unreachable. Raise the SAME panel above
    // the overlay while touchline is active (styles: .detail-panel
    // .touchline-detail). Desktop behavior is untouched: the class is only
    // applied here while touchlineMode is true, and closeDetailPanel() /
    // exitTouchlineMode() remove it.
    if (touchlineMode) detailPanel.classList.add('touchline-detail');
    // Stage 8 (§6): Start point is ALWAYS the default mode when the panel
    // opens — the end mode is a deliberate per-session choice.
    pitchPointMode = 'start';
    // Stage 3 F5: the dock's subject follows the detail panel — an open
    // located event becomes the dock's highlighted marker.
    renderPitchDock();
  }

  function closeDetailPanel() {
    detailPanel.style.display = 'none';
    // F1.1: remove the touchline layering class so a later desktop open
    // uses the normal layer (pure visibility change, no data impact).
    detailPanel.classList.remove('touchline-detail');
    activeDetailTag = null;
    activeDetailEvent = null;
    // Stage 3 F5: back to the latest-located-event subject.
    renderPitchDock();
  }

  // W2-f increment 1: the static pitch-markings SVG moved to
  // src/analytics-view.js (the spatial density grid embeds it). Same-name
  // delegate — call-time resolution; every renderer surface unchanged.
  function pitchMarkingsSvg() {
    return window.AnalyticsView.pitchMarkingsSvg();
  }

  // Stage 8 (spec §6): the pitch click mode — 'start' (today's behavior, the
  // default everywhere) or 'end'. Shared by the detail panel and the floating
  // dock; both surfaces render the toggle and mirror the mode. Reset to
  // 'start' whenever the detail panel opens.
  let pitchPointMode = 'start';

  function pitchSvgMarkup(ev, endCapable) {
    // §6: the end controls appear when the tag is end-point capable AND
    // whenever the event already carries an endLocation (existing data must
    // never become uneditable when the flag is absent).
    const showEndControls = !!endCapable || !!ev.endLocation;
    const marker = ev.location
      ? `<circle class="pitch-marker" cx="${ev.location.x * 700}" cy="${ev.location.y * 450}" r="8"/>`
      : '';
    // The connecting segment makes the measured displacement visible at a
    // glance (§6); drawn under the dots.
    const segment = (ev.location && ev.endLocation)
      ? `<line class="pitch-segment" x1="${(ev.location.x * 700).toFixed(1)}" y1="${(ev.location.y * 450).toFixed(1)}" x2="${(ev.endLocation.x * 700).toFixed(1)}" y2="${(ev.endLocation.y * 450).toFixed(1)}"/>`
      : '';
    const endMarker = ev.endLocation
      ? `<circle class="pitch-marker-end" cx="${(ev.endLocation.x * 700).toFixed(1)}" cy="${(ev.endLocation.y * 450).toFixed(1)}" r="7"/>`
      : '';
    const modeToggle = showEndControls
      ? `<span class="pitch-mode">
           <button type="button" class="chip pitch-mode-btn${pitchPointMode === 'start' ? ' selected' : ''}" id="pitchModeStart">Start point</button>
           <button type="button" class="chip pitch-mode-btn${pitchPointMode === 'end' ? ' selected' : ''}" id="pitchModeEnd">End point</button>
           ${ev.endLocation ? '<button type="button" class="chip pitch-clear-btn" id="clearEndLocation">Clear end</button>' : ''}
         </span>`
      : '';
    const legend = showEndControls
      ? `<span class="pitch-mode-legend">Click sets: ${pitchPointMode === 'end' ? 'End point' : 'Start point'}</span>`
      : '';
    return `
      <svg class="pitch-svg" id="pitchSvg" viewBox="0 0 700 450" preserveAspectRatio="xMidYMid meet">
        ${pitchMarkingsSvg()}
        ${segment}
        ${marker}
        ${endMarker}
      </svg>
      <div class="pitch-readout">
        ${ev.location
          ? `<span class="pitch-zone-text">${escapeHtml(locationZone(ev.location.x, ev.location.y))}</span>
             <button class="chip pitch-clear-btn" id="clearLocation">Clear</button>`
          : '<span class="pitch-zone-text placeholder">Click the pitch to set a location</span>'}
        ${ev.endLocation ? `<span class="pitch-zone-text">${escapeHtml(locationZone(ev.endLocation.x, ev.endLocation.y))} (end)</span>` : ''}
        ${modeToggle}
        ${legend}
      </div>
    `;
  }

  function playerChipLabel(p) {
    const starterEntry = (matchInfo.startingXI || []).find((s) => s.playerId === p.id);
    const posSuffix = starterEntry ? ` (${starterEntry.position})` : '';
    return (p.number ? `${p.number} ${p.name}` : p.name) + posSuffix;
  }

  // resolvePlayer(playerId): look up a player in the current squad by ID.
  // Returns the player object { id, number, name } or null if not found.
  // This is the core of the Phase 1E reference-by-ID change: events store
  // only the playerId string, and the renderer resolves it to the current
  // squad entry at display time. If the player was deleted from the squad,
  // this returns null and the caller shows "Unknown player".
  function resolvePlayer(playerId) {
    if (!playerId || typeof playerId !== 'string') return null;
    return squad.find((p) => p.id === playerId) || null;
  }

  function squadChipsMarkup(ev, kind, selectedField) {
    if (squad.length === 0) {
      return '<span class="detail-empty-note">No players added — use "Manage squad" in the top bar.</span>';
    }
    const starterIds = new Set((matchInfo.startingXI || []).map((s) => s.playerId).filter(Boolean));
    const starters = squad.filter((p) => starterIds.has(p.id));
    const bench = squad.filter((p) => !starterIds.has(p.id));
    // selectedField is now 'playerId', 'playerOffId', or 'playerOnId'
    // (a plain string, not a snapshot object)
    const selectedId = ev[selectedField];

    function chipsFor(list) {
      return list.map((p) => {
        const isSel = selectedId && selectedId === p.id ? ' selected' : '';
        return `<button class="chip${isSel}" data-kind="${kind}" data-player-id="${escapeHtml(p.id)}">${escapeHtml(playerChipLabel(p))}</button>`;
      }).join('');
    }

    let html = '';
    if (starters.length) {
      html += `<div class="detail-subgroup-label">Starting XI</div><div class="detail-chips">${chipsFor(starters)}</div>`;
    }
    if (bench.length) {
      html += `<div class="detail-subgroup-label">${starters.length ? 'Bench' : 'Squad'}</div><div class="detail-chips">${chipsFor(bench)}</div>`;
    }
    return html;
  }

  function playerSectionMarkup(ev) {
    return squadChipsMarkup(ev, 'player', 'playerId');
  }

  function sideSectionMarkup(ev) {
    const options = [
      { value: 'for', label: 'For' },
      { value: 'against', label: 'Against' },
      { value: 'neutral', label: 'Neutral' }
    ];
    const chips = options.map((o) => {
      const selected = ev.side === o.value ? ' selected' : '';
      return `<button class="chip${selected}" data-kind="side" data-value="${o.value}">${o.label}</button>`;
    }).join('');
    return `<div class="detail-chips">${chips}</div>`;
  }

  function timingControlsMarkup(ev) {
    return `
      <div class="timing-controls">
        <button class="btn btn-ghost timing-btn" data-nudge="-1">-1s</button>
        <button class="btn btn-ghost timing-btn" data-nudge="-0.1">-0.1s</button>
        <span class="timing-current">${formatTimecode(ev.time, true)}</span>
        <button class="btn btn-ghost timing-btn" data-nudge="0.1">+0.1s</button>
        <button class="btn btn-ghost timing-btn" data-nudge="1">+1s</button>
      </div>
      <button class="btn btn-ghost btn-set-playhead" id="setToPlayhead">Use current playhead position</button>
    `;
  }

  function intervalTimingControlsMarkup(ev) {
    const duration = (ev.endTime - ev.startTime).toFixed(1);
    return `
      <div class="timing-bound-label">Start</div>
      <div class="timing-controls">
        <button class="btn btn-ghost timing-btn" data-bound="start" data-nudge="-1">-1s</button>
        <button class="btn btn-ghost timing-btn" data-bound="start" data-nudge="-0.1">-0.1s</button>
        <span class="timing-current">${formatTimecode(ev.startTime, true)}</span>
        <button class="btn btn-ghost timing-btn" data-bound="start" data-nudge="0.1">+0.1s</button>
        <button class="btn btn-ghost timing-btn" data-bound="start" data-nudge="1">+1s</button>
      </div>
      <button class="btn btn-ghost btn-set-playhead" id="setStartPlayhead">Set start to current playhead</button>

      <div class="timing-bound-label">End</div>
      <div class="timing-controls">
        <button class="btn btn-ghost timing-btn" data-bound="end" data-nudge="-1">-1s</button>
        <button class="btn btn-ghost timing-btn" data-bound="end" data-nudge="-0.1">-0.1s</button>
        <span class="timing-current">${formatTimecode(ev.endTime, true)}</span>
        <button class="btn btn-ghost timing-btn" data-bound="end" data-nudge="0.1">+0.1s</button>
        <button class="btn btn-ghost timing-btn" data-bound="end" data-nudge="1">+1s</button>
      </div>
      <button class="btn btn-ghost btn-set-playhead" id="setEndPlayhead">Set end to current playhead</button>

      <div class="timing-duration">Duration: ${duration}s</div>
    `;
  }

  // ---------- Aggregate pitch map ----------

  const PITCH_MAP_PALETTE = ['#e8b93b', '#4f8fdb', '#e08a3c', '#3ba8a0', '#8a6fd1', '#d84b4b', '#6fcf6f', '#e07ec0'];

  function eventDotColor(ev) {
    if (ev.label === 'Card') {
      if (ev.subtype === 'Yellow') return '#e8c93b';
      if (ev.subtype === 'Red') return '#d84b4b';
    }
    const idx = tags.findIndex((t) => t.label === ev.label);
    return PITCH_MAP_PALETTE[(idx === -1 ? 0 : idx) % PITCH_MAP_PALETTE.length];
  }

  function eventDotLegendLabel(ev) {
    if (ev.label === 'Card' && (ev.subtype === 'Yellow' || ev.subtype === 'Red')) {
      return `${ev.subtype} card`;
    }
    return ev.label;
  }

  function populatePitchMapFilters() {
    // R2-E Phase 1: same active-tags-plus-history union as the event type
    // filter — deleted tags' historical events stay filterable on the map.
    const labels = [];
    const known = new Set();
    tags.forEach((t) => {
      if (isActiveTag(t) && !known.has(t.label)) { known.add(t.label); labels.push(t.label); }
    });
    events.forEach((ev) => {
      if (ev && typeof ev.label === 'string' && ev.label && !known.has(ev.label)) {
        known.add(ev.label);
        labels.push(ev.label);
      }
    });
    const tagOptions = ['<option value="__all__">All events</option>']
      .concat(labels.map((label) => `<option value="${escapeHtml(label)}">${escapeHtml(label)}</option>`));
    pitchMapTagFilter.innerHTML = tagOptions.join('');

    const playerOptions = [
      '<option value="__all__">All players</option>',
      '<option value="__none__">No player set</option>'
    ].concat(squad.map((p) => {
      const label = p.number ? `${p.number} ${p.name}` : p.name;
      return `<option value="${escapeHtml(p.id)}">${escapeHtml(label)}</option>`;
    }));
    pitchMapPlayerFilter.innerHTML = playerOptions.join('');
  }

  function renderPitchMap() {
    const tagFilterValue = pitchMapTagFilter.value || '__all__';
    const playerFilterValue = pitchMapPlayerFilter.value || '__all__';
    const teamFilterValue = pitchMapTeamFilter.value || '__all__';

    // Only events with a USABLE location are drawn (finite numeric x/y —
    // the same rule the analytics engine's validation applies: malformed
    // locations are dropped, out-of-range ones are kept).
    let filtered = events.filter((ev) => ev.location &&
      typeof ev.location.x === 'number' && isFinite(ev.location.x) &&
      typeof ev.location.y === 'number' && isFinite(ev.location.y));
    if (tagFilterValue !== '__all__') {
      filtered = filtered.filter((ev) => ev.label === tagFilterValue);
    }
    if (playerFilterValue === '__none__') {
      filtered = filtered.filter((ev) => !ev.playerId);
    } else if (playerFilterValue !== '__all__') {
      filtered = filtered.filter((ev) => ev.playerId === playerFilterValue);
    }
    if (teamFilterValue !== '__all__') {
      // v3 team semantics — matches the analytics layer's vocabulary.
      filtered = filtered.filter((ev) => teamFilterValue === 'unattributed' ? !ev.team : ev.team === teamFilterValue);
    }

    const dots = filtered.map((ev) => {
      const color = eventDotColor(ev);
      const cx = (ev.location.x * 700).toFixed(1);
      const cy = (ev.location.y * 450).toFixed(1);
      return `<circle class="pitch-map-dot" cx="${cx}" cy="${cy}" r="7" style="fill:${color};" />`;
    }).join('');

    // SP-V6: optional 3×3 zone overlay — grid LINES only (no shading, no
    // counts); reuses the spatial section's fixed zone-line markup.
    pitchMapSvg.innerHTML = pitchMarkingsSvg() + (pitchMapShowZones ? window.AnalyticsView.ZONE_LINES_SVG : '') + dots;

    const seen = new Map();
    filtered.forEach((ev) => {
      const label = eventDotLegendLabel(ev);
      if (!seen.has(label)) seen.set(label, eventDotColor(ev));
    });

    if (seen.size > 1) {
      pitchMapLegend.innerHTML = Array.from(seen.entries())
        .map(([label, color]) => `<span class="legend-item"><span class="legend-dot" style="background:${color};"></span>${escapeHtml(label)}</span>`)
        .join('');
      pitchMapLegend.style.display = 'flex';
    } else {
      pitchMapLegend.innerHTML = '';
      pitchMapLegend.style.display = 'none';
    }

    const totalLocated = events.filter((ev) => ev.location).length;
    pitchMapCount.textContent = totalLocated === 0
      ? 'No events have a location set yet — click the pitch in any tag\'s detail panel to add one.'
      : `Showing ${filtered.length} of ${totalLocated} located event${totalLocated === 1 ? '' : 's'}.`;
  }

  function openPitchMapModal() {
    populatePitchMapFilters();
    pitchMapTagFilter.value = '__all__';
    pitchMapPlayerFilter.value = '__all__';
    pitchMapTeamFilter.value = '__all__';
    renderPitchMap();
    pitchMapModal.style.display = 'flex';
  }

  function closePitchMapModal() {
    pitchMapModal.style.display = 'none';
  }

  btnPitchMap.addEventListener('click', openPitchMapModal);
  btnClosePitchMap.addEventListener('click', closePitchMapModal);
  pitchMapTagFilter.addEventListener('change', renderPitchMap);
  pitchMapPlayerFilter.addEventListener('change', renderPitchMap);
  pitchMapTeamFilter.addEventListener('change', renderPitchMap);

  // SP-V6 zone overlay toggle (lines only — never shading or counts).
  let pitchMapShowZones = false;
  if (pitchMapZonesToggle) {
    pitchMapZonesToggle.addEventListener('click', () => {
      pitchMapShowZones = !pitchMapShowZones;
      pitchMapZonesToggle.textContent = pitchMapShowZones ? '3×3 zones: on' : '3×3 zones: off';
      pitchMapZonesToggle.classList.toggle('zones-on', pitchMapShowZones);
      renderPitchMap();
    });
  }

  function renderDetailPanel() {
    const tag = activeDetailTag;
    const ev = activeDetailEvent;

    const headerTime = ev.isInterval
      ? `${formatTimecode(ev.startTime, true)} → ${formatTimecode(ev.endTime, true)}`
      : formatTimecode(ev.time, true);

    let html = `
      <div class="detail-panel-header">
        <span class="detail-panel-title">${escapeHtml(tag.label)} · ${headerTime}</span>
        <button id="detailPanelDone" class="btn btn-ghost detail-panel-close">Done</button>
      </div>
      <div class="detail-panel-body">
        <div class="detail-group">
          <span class="detail-group-label">${ev.isInterval ? 'Start / End' : 'Timestamp'}</span>
          ${ev.isInterval ? intervalTimingControlsMarkup(ev) : timingControlsMarkup(ev)}
        </div>
        <div class="detail-group">
          <span class="detail-group-label">Side</span>
          ${sideSectionMarkup(ev)}
        </div>
    `;

    if (tag.substitution) {
      html += `
        <div class="detail-group">
          <span class="detail-group-label">Player off</span>
          ${squadChipsMarkup(ev, 'playerOff', 'playerOffId')}
        </div>
        <div class="detail-group">
          <span class="detail-group-label">Player on</span>
          ${squadChipsMarkup(ev, 'playerOn', 'playerOnId')}
        </div>
      `;
    } else {
      html += `
        <div class="detail-group">
          <span class="detail-group-label">Player</span>
          ${playerSectionMarkup(ev)}
        </div>
      `;
    }

    if (tag.subtypes && tag.subtypes.length) {
      html += `<div class="detail-group"><span class="detail-group-label">Type</span><div class="detail-chips">`;
      tag.subtypes.forEach((opt) => {
        const selected = ev.subtype === opt ? ' selected' : '';
        html += `<button class="chip${selected}" data-kind="subtype" data-value="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`;
      });
      html += `</div></div>`;
    }

    // R1: first-class outcome controls — rendered ONLY for the applicable
    // labels (Duel / Press / Turnover / Cross). Pass and every other event
    // type get no outcome control here: Pass outcome keeps its existing
    // qualifier-group chips above, other events simply have no outcome UI.
    // The chips use the SAME detail-panel pattern as side/subtype (shared by
    // desktop and Touchline — F1.1 — no second detail system). Tapping the
    // already-selected chip clears the outcome back to null.
    if (outcomeApplies(ev.label)) {
      html += `<div class="detail-group"><span class="detail-group-label">Outcome</span><div class="detail-chips">`;
      ['SUCCESS', 'FAILURE'].forEach((value) => {
        const selected = ev.outcome === value ? ' selected' : '';
        const display = outcomeDisplayLabel(ev.label, value);
        html += `<button class="chip${selected}" data-kind="outcome" data-value="${value}">${escapeHtml(display)}</button>`;
      });
      html += `</div></div>`;
    }

    (tag.qualifierGroups || []).forEach((group) => {
      html += `<div class="detail-group"><span class="detail-group-label">${escapeHtml(group.name)}</span><div class="detail-chips">`;
      group.options.forEach((opt) => {
        const selected = ev.qualifiers[group.name] === opt ? ' selected' : '';
        html += `<button class="chip${selected}" data-kind="qualifier" data-group="${escapeHtml(group.name)}" data-value="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`;
      });
      html += `</div></div>`;
    });

    html += `<div class="detail-group"><span class="detail-group-label">Location</span>${pitchSvgMarkup(ev, tag.endPoint === true)}</div>`;

    // DM-1b (spec §8.3): the stored event link — display + unlink only
    // (prohibition 2: no manual entry anywhere). Rendered whenever the
    // event carries the optional relatedEventId, whatever its label; a
    // dangling id (target not in this session) shows honestly and still
    // offers unlink. The linked event's identity is display-only.
    if (ev.relatedEventId !== null && ev.relatedEventId !== undefined) {
      const linked = events.find((x) => x.id === ev.relatedEventId);
      let linkedText;
      if (linked) {
        const lp = linked.playerId ? resolvePlayer(linked.playerId) : null;
        linkedText = `${escapeHtml(linked.label)} · ${escapeHtml(formatTimecode(linked.time, true))}` +
          (lp ? ` · ${escapeHtml(playerChipLabel(lp))}` : '');
      } else {
        linkedText = `Linked event not found (id ${escapeHtml(String(ev.relatedEventId))})`;
      }
      html += `<div class="detail-group"><span class="detail-group-label">Linked to</span>` +
        `<div class="detail-chips"><span class="detail-link-summary">${linkedText}</span>` +
        `<button type="button" class="chip unlink-btn" id="unlinkEventLink">Unlink</button></div></div>`;
    }

    html += `</div>`;
    detailPanel.innerHTML = html;

    detailPanel.querySelectorAll('.chip:not(.pitch-clear-btn):not(.unlink-btn)').forEach((chip) => {
      chip.addEventListener('click', () => {
        const kind = chip.dataset.kind;
        if (kind === 'player' || kind === 'playerOff' || kind === 'playerOn') {
          // v2: store playerId (string) instead of a snapshot object.
          // The field name is kind + 'Id' (e.g. 'playerId', 'playerOffId', 'playerOnId').
          const playerId = chip.dataset.playerId;
          const fieldName = kind + 'Id';
          const alreadySelected = ev[fieldName] === playerId;
          ev[fieldName] = alreadySelected ? null : playerId;
        } else if (kind === 'side') {
          const value = chip.dataset.value;
          ev.side = (ev.side === value) ? null : value;
        } else if (kind === 'subtype') {
          const value = chip.dataset.value;
          ev.subtype = (ev.subtype === value) ? null : value;
        } else if (kind === 'outcome') {
          // R1: toggle-to-clear — tapping the already-selected chip clears
          // the outcome back to null (same semantics as side/subtype). Only
          // the canonical 'SUCCESS'/'FAILURE' values are ever written, and
          // the value NEVER lives in qualifiers{}.
          const value = chip.dataset.value;
          ev.outcome = (ev.outcome === value) ? null : value;
        } else {
          const value = chip.dataset.value;
          const group = chip.dataset.group;
          ev.qualifiers[group] = (ev.qualifiers[group] === value) ? null : value;
        }
        renderDetailPanel();
        renderEventList();
        markAutosaveDirty();
      });
    });

    detailPanel.querySelectorAll('.timing-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = parseFloat(btn.dataset.nudge);
        const bound = btn.dataset.bound;
        const max = isFinite(getDuration()) ? getDuration() : Infinity;

        if (ev.isInterval && bound === 'start') {
          ev.startTime = Math.min(ev.endTime, Math.max(0, ev.startTime + delta));
          ev.time = ev.startTime;
        } else if (ev.isInterval && bound === 'end') {
          ev.endTime = Math.max(ev.startTime, Math.min(max, ev.endTime + delta));
        } else {
          ev.time = Math.min(max, Math.max(0, ev.time + delta));
        }
        events.sort((a, b) => a.time - b.time);
        renderDetailPanel();
        renderEventList();
        markAutosaveDirty();
      });
    });

    const setPlayheadBtn = detailPanel.querySelector('#setToPlayhead');
    if (setPlayheadBtn) {
      setPlayheadBtn.addEventListener('click', () => {
        ev.time = getCurrentTime();
        events.sort((a, b) => a.time - b.time);
        renderDetailPanel();
        renderEventList();
        markAutosaveDirty();
      });
    }

    const setStartPlayheadBtn = detailPanel.querySelector('#setStartPlayhead');
    if (setStartPlayheadBtn) {
      setStartPlayheadBtn.addEventListener('click', () => {
        ev.startTime = Math.min(getCurrentTime(), ev.endTime);
        ev.time = ev.startTime;
        events.sort((a, b) => a.time - b.time);
        renderDetailPanel();
        renderEventList();
        markAutosaveDirty();
      });
    }

    const setEndPlayheadBtn = detailPanel.querySelector('#setEndPlayhead');
    if (setEndPlayheadBtn) {
      setEndPlayheadBtn.addEventListener('click', () => {
        ev.endTime = Math.max(getCurrentTime(), ev.startTime);
        renderDetailPanel();
        renderEventList();
        markAutosaveDirty();
      });
    }

    const pitchSvg = detailPanel.querySelector('#pitchSvg');
    if (pitchSvg) {
      pitchSvg.addEventListener('click', (e) => {
        // Stage 3 F6: the shared letterbox-aware mapping (identical values
        // to the previous rect-fraction math whenever the element box has
        // the 700:450 viewBox aspect, which is how .pitch-svg is sized).
        // Stage 8 (§6): the mode decides which point the click sets — the
        // click path stays synchronous either way.
        const pt = pitchPointFromClick(pitchSvg, e.clientX, e.clientY);
        if (pitchPointMode === 'end') ev.endLocation = pt; else ev.location = pt;
        renderDetailPanel();
        renderEventList();
        markAutosaveDirty();
      });
    }

    // Stage 8 (§6): Start/End mode toggle — mode state only (like selecting
    // a subtype chip: no data mutation, no autosave mark). Clear end IS a
    // data mutation and marks the autosave like every other mutation.
    const modeStartBtn = detailPanel.querySelector('#pitchModeStart');
    if (modeStartBtn) modeStartBtn.addEventListener('click', (e) => { e.stopPropagation(); pitchPointMode = 'start'; renderDetailPanel(); });
    const modeEndBtn = detailPanel.querySelector('#pitchModeEnd');
    if (modeEndBtn) modeEndBtn.addEventListener('click', (e) => { e.stopPropagation(); pitchPointMode = 'end'; renderDetailPanel(); });
    const clearEndBtn = detailPanel.querySelector('#clearEndLocation');
    if (clearEndBtn) clearEndBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      ev.endLocation = null;
      renderDetailPanel();
      renderEventList();
      markAutosaveDirty();
    });

    const clearBtn = detailPanel.querySelector('#clearLocation');
    if (clearBtn) {
      clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        ev.location = null;
        renderDetailPanel();
        renderEventList();
        markAutosaveDirty();
      });
    }

    // DM-1b (§8.3): unlink — the ONLY edit path for relatedEventId. The
    // removal is recorded as ABSENCE (delete, §2.1 "int | absent"); the
    // event keeps every other field. Marks the autosave like every data
    // mutation. Re-offering a link after unlink is deliberate v1 behavior:
    // the writer fires at event creation only, so an unlinked event stays
    // unlinked until a NEW event is tagged.
    const unlinkBtn = detailPanel.querySelector('#unlinkEventLink');
    if (unlinkBtn) {
      unlinkBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        delete ev.relatedEventId;
        renderDetailPanel();
        renderEventList();
        markAutosaveDirty();
      });
    }

    document.getElementById('detailPanelDone').addEventListener('click', closeDetailPanel);
  }

  // ---------- Add / edit custom tag (modal) ----------
  //
  // R2-E Phase 1 extends the existing Add flow into a dual-mode modal:
  // create (no argument — exactly the pre-R2-E flow, extended with the new
  // optional fields) and edit (a tag object, opened by right-clicking a tag
  // button). One modal, one confirm handler — no parallel tag-management
  // architecture.

  // null = create mode; a tag object reference = edit mode for that tag.
  let editingTag = null;

  function readModsFromModal() {
    const mods = [];
    if (newTagModCtrl.checked) mods.push('ctrl');
    if (newTagModShift.checked) mods.push('shift');
    if (newTagModAlt.checked) mods.push('alt');
    return mods;
  }

  function writeModsToModal(mods) {
    const m = Array.isArray(mods) ? mods : [];
    newTagModCtrl.checked = m.includes('ctrl');
    newTagModShift.checked = m.includes('shift');
    newTagModAlt.checked = m.includes('alt');
  }

  function readColorFromModal() {
    if (!newTagUseColor.checked) return '';
    return /^#[0-9a-fA-F]{6}$/.test(newTagColor.value) ? newTagColor.value.toLowerCase() : '';
  }

  function readSizeFromModal() {
    return (newTagSize.value === 's' || newTagSize.value === 'l') ? newTagSize.value : '';
  }

  function showAddTagError(msg) {
    if (!addTagError) return;
    addTagError.textContent = msg || '';
    addTagError.style.display = msg ? 'block' : 'none';
  }

  function openAddTagModal(tag) {
    editingTag = tag || null;
    if (tag) {
      // ---- Edit mode: prefill every field from the tag's live config ----
      addTagModalTitle.textContent = 'Edit tag';
      btnConfirmAddTag.textContent = 'Save changes';
      if (btnDeleteTag) btnDeleteTag.style.display = '';
      newTagName.value = tag.label;
      newTagKey.value = typeof tag.key === 'string' ? tag.key : '';
      writeModsToModal(tag.mods);
      newTagSubtypes.value = (Array.isArray(tag.subtypes) ? tag.subtypes : []).join(', ');
      newTagQualifiers.value = (Array.isArray(tag.qualifierGroups) ? tag.qualifierGroups : [])
        .map((g) => `${g.name}: ${(g.options || []).join(', ')}`)
        .join('\n');
      newTagIsInterval.checked = !!tag.interval;
      newTagEndPoint.checked = tag.endPoint === true;
      const hasColor = typeof tag.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(tag.color);
      newTagUseColor.checked = hasColor;
      newTagColor.value = hasColor ? tag.color : '#2ecc71';
      newTagColor.disabled = !hasColor;
      newTagSize.value = (tag.size === 's' || tag.size === 'l') ? tag.size : '';
    } else {
      // ---- Create mode: the pre-R2-E reset, plus the new fields ----
      addTagModalTitle.textContent = 'Add custom tag';
      btnConfirmAddTag.textContent = 'Add tag';
      if (btnDeleteTag) btnDeleteTag.style.display = 'none';
      newTagName.value = '';
      newTagKey.value = '';
      writeModsToModal([]);
      newTagSubtypes.value = '';
      newTagQualifiers.value = '';
      newTagIsInterval.checked = false;
      newTagEndPoint.checked = false;
      newTagUseColor.checked = false;
      newTagColor.value = '#2ecc71';
      newTagColor.disabled = true;
      newTagSize.value = '';
    }
    showAddTagError('');
    addTagModal.style.display = 'flex';
    newTagName.focus();
  }

  function closeAddTagModal() {
    editingTag = null;
    showAddTagError('');
    addTagModal.style.display = 'none';
  }


  btnAddCustom.addEventListener('click', () => openAddTagModal());
  btnCancelAddTag.addEventListener('click', closeAddTagModal);

  // Custom-colour checkbox gates the colour picker.
  if (newTagUseColor) {
    newTagUseColor.addEventListener('change', () => {
      newTagColor.disabled = !newTagUseColor.checked;
    });
  }

  // R2-E Phase 2A (ruling R8): Clear resets the whole shortcut — the key
  // input AND all three modifier checkboxes — to NONE (keyless). It only
  // touches the form; nothing is applied until Confirm.
  if (btnClearShortcut) {
    btnClearShortcut.addEventListener('click', () => {
      newTagKey.value = '';
      newTagModCtrl.checked = false;
      newTagModShift.checked = false;
      newTagModAlt.checked = false;
      newTagKey.focus();
    });
  }

  // ---------- R2-E Phase 1: tag safety-confirmation modal ----------
  // Promise-driven (same pattern as the unsaved-changes modal). Used for
  // rename relinking and tag deletion — both are irreversible-in-bulk
  // operations that must show the user exactly what will happen.
  let tagConfirmResolve = null;

  function showTagConfirm(message) {
    return new Promise((resolve) => {
      if (!tagConfirmModal) return resolve(false);
      tagConfirmText.textContent = message;
      tagConfirmModal.style.display = 'flex';
      tagConfirmResolve = resolve;
    });
  }

  function settleTagConfirm(result) {
    if (tagConfirmModal) tagConfirmModal.style.display = 'none';
    if (!tagConfirmResolve) return;
    const resolve = tagConfirmResolve;
    tagConfirmResolve = null;
    resolve(!!result);
  }

  if (btnTagConfirmYes) btnTagConfirmYes.addEventListener('click', () => settleTagConfirm(true));
  if (btnTagConfirmNo) btnTagConfirmNo.addEventListener('click', () => settleTagConfirm(false));

  // ---------- Confirm: create or edit ----------

  btnConfirmAddTag.addEventListener('click', async () => {
    const label = newTagName.value.trim();
    if (!label) return;
    showAddTagError('');

    const subtypes = newTagSubtypes.value.split(',').map((s) => s.trim()).filter(Boolean);
    const qualifierGroups = parseQualifiersText(newTagQualifiers.value);
    const mods = readModsFromModal();
    const color = readColorFromModal();
    const size = readSizeFromModal();

    if (editingTag) {
      await applyTagEdit(label, subtypes, qualifierGroups, mods, color, size);
    } else {
      applyTagCreate(label, subtypes, qualifierGroups, mods, color, size);
    }
  });

  function applyTagCreate(label, subtypes, qualifierGroups, mods, color, size) {
    // Duplicate ACTIVE label guard: every tag lookup is by label, so two
    // active definitions with the same label would corrupt find-by-label
    // (keydown key collisions, Touchline lookups, detail chips).
    if (tags.some((t) => isActiveTag(t) && t.label === label)) {
      showAddTagError(`A tag named "${label}" already exists.`);
      return;
    }

    const key = newTagKey.value.trim();
    // R2-E Phase 3: the definition this create ends up touching (the
    // reactivated inactive def OR the newly pushed one) — persisted to the
    // global library at the tail, regardless of scope.
    let librarySyncTag = null;

    // Reactivation (AMD-2 clause R-1): creating a tag whose label matches a
    // DELETED (inactive) tag reactivates that definition — through the SAME
    // shared validator as edit/save (§6 validity → §7 reserved → §10
    // duplicates). The T5b silent digit fallback is PROHIBITED here: the
    // SUBMITTED values are applied as-is (an empty key reactivates the tag
    // as keyless — NONE), and a blocked reactivation mutates NOTHING on the
    // stored inactive definition.
    const inactive = tags.find((t) => !isActiveTag(t) && t.label === label);
    let assignedKey = key;
    if (inactive) {
      const check = validateTagShortcut(key, mods, inactive);
      if (!check.ok) {
        showAddTagError(check.message);
        warnShortcutDiagnostics('reactivation of "' + label + '" blocked (' + check.category + '): ' + check.message);
        return;
      }
      if (check.warn) warnShortcutDiagnostics('reactivation of "' + label + '": ' + check.warn.message);
      inactive.active = true;
      inactive.key = assignedKey;
      if (subtypes.length) inactive.subtypes = subtypes; else delete inactive.subtypes;
      if (qualifierGroups.length) inactive.qualifierGroups = qualifierGroups; else delete inactive.qualifierGroups;
      if (newTagIsInterval.checked) inactive.interval = true; else delete inactive.interval;
      if (newTagEndPoint.checked) inactive.endPoint = true; else delete inactive.endPoint;
      if (mods.length) inactive.mods = mods; else delete inactive.mods;
      if (color) inactive.color = color; else delete inactive.color;
      if (size) inactive.size = size; else delete inactive.size;
      librarySyncTag = inactive;
    } else {
      // New definition. The shortcut candidate runs through the ONE shared
      // validator: 'invalid' and 'reserved' BLOCK (a reserved combo is
      // never silently reassigned around — the user must see why), while
      // the legacy T5b trade-off is preserved for the empty-key and
      // duplicate cases — silent fallback to the first free digit with the
      // chosen modifiers (R3: the scan skips reserved identities), keyless
      // when none is free.
      const check = validateTagShortcut(key, mods, null);
      if (!check.ok && check.category !== 'duplicate-active') {
        showAddTagError(check.message);
        warnShortcutDiagnostics('create of "' + label + '" blocked (' + check.category + '): ' + check.message);
        return;
      }
      if (check.warn) warnShortcutDiagnostics('create of "' + label + '": ' + check.warn.message);
      if (key === '' || (!check.ok && check.category === 'duplicate-active')) {
        assignedKey = firstFreeDigitCombo(mods);
      }
      const newTag = { label, key: assignedKey };
      if (subtypes.length) newTag.subtypes = subtypes;
      if (qualifierGroups.length) newTag.qualifierGroups = qualifierGroups;
      if (newTagIsInterval.checked) newTag.interval = true;
      if (newTagEndPoint.checked) newTag.endPoint = true;
      if (mods.length) newTag.mods = mods;
      if (color) newTag.color = color;
      if (size) newTag.size = size;
      tags.push(newTag);
      librarySyncTag = newTag;
    }
    // R2-E Phase 3: the create / reactivation persists to the GLOBAL
    // LIBRARY regardless of which session is loaded (ruling 1).
    syncTagLibraryAfterOp('upsert', label, librarySyncTag);
    renderTagButtons();
    populateEventTypeFilter();
    closeAddTagModal();
    markAutosaveDirty();
  }

  async function applyTagEdit(label, subtypes, qualifierGroups, mods, color, size) {
    const tag = editingTag;
    if (!tag) return;
    const oldLabel = tag.label;
    const labelChanged = label !== oldLabel;

    if (labelChanged) {
      // Canonical-label protection: the 19 default labels are the analytics
      // vocabulary (metric spec §1.2, analytics.js TEAM_LABELS) and the
      // Touchline QUICK_TAGS surface. Renaming one would silently detach
      // every metric that reads that label — blocked outright in Phase 1
      // rather than silently damaging the analytical contract. Custom tags
      // rename freely (with the controlled relink below).
      if (DEFAULT_TAG_LABELS.has(oldLabel)) {
        showAddTagError(`"${oldLabel}" is a canonical tag name used by analytics, exports, and Touchline Mode — it cannot be renamed.`);
        return;
      }
      if (tags.some((t) => t !== tag && t.label === label)) {
        showAddTagError(`A tag named "${label}" already exists.`);
        return;
      }
    }

    // R2-E Phase 2A: the shortcut candidate runs through the ONE shared
    // validator (same as create and reactivation — §6 validity → §7
    // reserved → §10 duplicates). Edit never silently reassigns; an empty
    // key means keyless (NONE), which conflicts with nothing.
    const key = newTagKey.value.trim();
    const shortcutCheck = validateTagShortcut(key, mods, tag);
    if (!shortcutCheck.ok) {
      showAddTagError(shortcutCheck.message);
      warnShortcutDiagnostics('edit of "' + oldLabel + '" blocked (' + shortcutCheck.category + '): ' + shortcutCheck.message);
      return;
    }
    if (shortcutCheck.warn) warnShortcutDiagnostics('edit of "' + label + '": ' + shortcutCheck.warn.message);

    // Controlled historical relink: show the affected-event count, then —
    // on confirmation — relabel every stored event from the old label to
    // the new one. Events are the substrate of analytics, filters, and CSV
    // exports; renaming the definition without relinking would orphan the
    // history (the "rename visually" shortcut is explicitly forbidden).
    if (labelChanged) {
      const affected = events.filter((ev) => ev.label === oldLabel);
      if (affected.length > 0) {
        const okRename = await showTagConfirm(
          `Rename "${oldLabel}" to "${label}"?\n\n` +
          `${affected.length} stored event${affected.length === 1 ? '' : 's'} use "${oldLabel}". ` +
          `All of them will be relinked to "${label}" so analytics, filtering, and exports stay consistent.`
        );
        if (!okRename) return;
        events.forEach((ev) => {
          if (ev.label === oldLabel) ev.label = label;
        });
        // A running interval for the renamed tag keeps recording — its
        // activeIntervals entry is keyed by label and must move with it.
        if (Object.prototype.hasOwnProperty.call(activeIntervals, oldLabel)) {
          activeIntervals[label] = activeIntervals[oldLabel];
          delete activeIntervals[oldLabel];
        }
      }
    }

    // Apply the edit. Only the fields the modal owns are written; unknown
    // or future properties (and `substitution`, which the modal does not
    // expose) are preserved untouched — editing never discards properties.
    tag.label = label;
    tag.key = key;
    if (subtypes.length) tag.subtypes = subtypes; else delete tag.subtypes;
    if (qualifierGroups.length) tag.qualifierGroups = qualifierGroups; else delete tag.qualifierGroups;
    if (newTagIsInterval.checked) tag.interval = true; else delete tag.interval;
    if (newTagEndPoint.checked) tag.endPoint = true; else delete tag.endPoint;
    if (mods.length) tag.mods = mods; else delete tag.mods;
    if (color) tag.color = color; else delete tag.color;
    if (size) tag.size = size; else delete tag.size;

    // R2-E Phase 3: the edit persists to the GLOBAL LIBRARY (matched by
    // the PRE-edit label so renames relink the library entry too),
    // regardless of which session is loaded (ruling 1).
    syncTagLibraryAfterOp('upsert', oldLabel, tag);

    renderTagButtons();
    populateEventTypeFilter();
    if (labelChanged) renderEventList();
    closeAddTagModal();
    markAutosaveDirty();
  }

  // ---------- Delete (soft) ----------

  if (btnDeleteTag) {
    btnDeleteTag.addEventListener('click', async () => {
      const tag = editingTag;
      if (!tag) return;
      showAddTagError('');

      const usedCount = events.filter((ev) => ev.label === tag.label).length;
      const msg = usedCount > 0
        ? `Delete "${tag.label}"?\n\n` +
          `It is used by ${usedCount} stored event${usedCount === 1 ? '' : 's'}. ` +
          `Those events are kept unchanged — they stay in the event list, analytics, filters, and CSV exports. ` +
          `The tag is only removed as an active tagging button (and can be re-created later under the same name).`
        : `Delete "${tag.label}"? No stored events use it.`;
      const okDelete = await showTagConfirm(msg);
      if (!okDelete) return;

      // Soft delete: the definition (label, key, subtypes, qualifier
      // groups, interval flag, colour, size) stays in the tags array and
      // therefore in every saved session, so historical sessions keep a
      // complete, interpretable tag definition. The tag disappears from
      // every ACTIVE surface: button grid, keyboard dispatch, type filter,
      // and the Touchline quick-tag grid (whose auto-create path is also
      // guarded so a deleted tag cannot be silently resurrected).
      tag.active = false;
      // An interval recording for a deleted tag is aborted, NOT finished —
      // deleting a tag must not log an event.
      if (Object.prototype.hasOwnProperty.call(activeIntervals, tag.label)) {
        delete activeIntervals[tag.label];
      }
      // R2-E Phase 3: the soft delete persists to the GLOBAL LIBRARY (the
      // definition stays, active:false — preserving both the library's
      // interpretability and the reactivation path), regardless of scope.
      syncTagLibraryAfterOp('upsert', tag.label, tag);
      renderTagButtons();
      populateEventTypeFilter();
      closeAddTagModal();
      markAutosaveDirty();
    });
  }

  // Keyboard shortcuts: number keys tag, spacebar toggles play/pause, Escape closes overlays.
  // =========================================================================
  // K1 — hotkey tagging (PitchLog-HOTKEY-TAGGING-v1.0). Spec:
  // docs/hotkey-tagging-specification.md. Engine: src/hotkey-engine.js
  // (window.Hotkeys, pure). This block owns: the mode toggle (F9 + the
  // modal checkbox + the header badge), the sequence buffer pill, the
  // settings modal, and the commit bridge into the ordinary event pipeline
  // (handleTagPress + the SAME detail-field writes the panel performs,
  // spec §4). K1 mode is OFF by default — zero behavior change until the
  // owner opts in (spec §2: one keyboard owner at a time).
  // =========================================================================
  const K1_STORAGE_KEY = 'ethio-electric.hotkeyMap.v1';
  const K1_MODE_KEY = 'ethio-electric.hotkeyMode.v1';
  const K1_IDLE_MS = 3000;

  // k1TagIndex(): the CURRENT tag library as the engine's normalization
  // authority (spec §6) — active flags, substitution/interval flags, real
  // qualifier-group names, subtypes, and the R1 outcome display words.
  function k1TagIndex() {
    const idx = {};
    tags.forEach((t) => {
      if (!t || typeof t !== 'object') return;
      const meta = {
        active: isActiveTag(t),
        substitution: t.substitution === true,
        interval: t.interval === true,
        groups: Array.isArray(t.qualifierGroups)
          ? t.qualifierGroups.map((g) => String((g && g.name) || '')).filter(Boolean)
          : [],
        subtypes: Array.isArray(t.subtypes) ? t.subtypes.map(String) : [],
        outcomeR1: outcomeApplies(t.label),
        outcomeWords: []
      };
      if (meta.outcomeR1) {
        const disp = window.TagCore.OUTCOME_DISPLAY[t.label];
        meta.outcomeWords = disp ? [disp.SUCCESS, disp.FAILURE] : [];
      }
      idx[t.label] = meta;
    });
    return idx;
  }

  function k1Normalize(raw) {
    return window.Hotkeys.normalizeMap(raw || window.Hotkeys.defaultMap(), k1TagIndex());
  }

  // The user's saved RAW map (null = defaults in effect). Normalization runs
  // on every load and save — customized/deleted tags drop out silently
  // (spec §6), and the shape is idempotent under re-normalization.
  // K1 is SELF-DISABLING: when the engine module is absent (suites that
  // predate K1 eval renderer.js without hotkey-engine.js) nothing is wired
  // and behavior is exactly 0.3.0 — hotkeyMode stays false and the engine
  // stub is an inert no-op. The REAL app always loads hotkey-engine.js
  // (index.html), so only test harnesses take this path.
  let k1StoredMap = null;
  let hotkeyMode = false;
  let hotkeyEngine = {
    feed: function () { return { type: 'noop' }; },
    commitNow: function () { return { type: 'noop' }; },
    backspace: function () { return { type: 'noop' }; },
    cancel: function () {},
    isActive: function () { return false; },
    state: function () { return { digits: '', action: null, attrs: [], player: null, error: null, ready: false }; }
  };

  if (typeof window.Hotkeys === 'object' && window.Hotkeys) {
    try { k1StoredMap = JSON.parse(localStorage.getItem(K1_STORAGE_KEY) || 'null'); } catch (err) { k1StoredMap = null; }
    if (!k1StoredMap || typeof k1StoredMap !== 'object') k1StoredMap = null;

    try { hotkeyMode = localStorage.getItem(K1_MODE_KEY) === 'on'; } catch (err) { hotkeyMode = false; }
    hotkeyEngine = window.Hotkeys.createEngine({ map: k1Normalize(k1StoredMap).map, resolvePlayer: k1ResolvePlayer });
  }

  // k1ResolvePlayer(numStr): the engine's injected lookup (spec §5) —
  // roster-first, squad fallback, opponent side never scanned.
  function k1ResolvePlayer(numStr) {
    const res = window.Hotkeys.findOurPlayerByNumber(matchRoster, squad, numStr);
    if (!res.found) return res.reason === 'ambiguous' ? { ambiguous: true } : null;
    return { playerId: res.playerId, displayName: res.displayName };
  }

  let k1IdleTimer = null;

  const K1_ERROR_TEXT = {
    'unknown-action': 'unknown action key (open ⌨ Hotkeys to assign)',
    'unknown-attribute': 'unknown attribute key for this action',
    'player-not-found': 'that shirt number is not in your squad',
    'player-ambiguous': 'two players share that shirt number',
    'digits-after-action': 'digits cannot follow the action key',
    'number-too-long': 'shirt numbers are at most 3 digits',
    'nothing-to-commit': 'nothing to commit yet',
    'invalid-key': 'not a usable key'
  };

  const k1BufferEl = document.getElementById('hotkeyBuffer');
  const k1BufferText = document.getElementById('hotkeyBufferText');

  function renderHotkeyBuffer() {
    if (!k1BufferEl || !k1BufferText) return;
    if (!hotkeyMode) { k1BufferEl.style.display = 'none'; k1BufferEl.classList.remove('k1-error'); return; }
    k1BufferEl.style.display = 'block';
    const st = hotkeyEngine.state();
    const bits = [];
    if (st.digits) {
      let name = '';
      if (st.action == null) {
        // live resolution so the analyst SEES who the number is (spec §3.2)
        const r = window.Hotkeys.findOurPlayerByNumber(matchRoster, squad, st.digits);
        name = r.found ? (' · ' + (r.displayName || 'player')) : (r.reason === 'ambiguous' ? ' · duplicate number' : '');
      } else if (st.player) {
        name = ' · ' + (st.player.displayName || 'player');
      }
      bits.push('#' + st.digits + name);
    }
    if (st.action) bits.push(st.action);
    st.attrs.forEach((a) => bits.push(a.option));
    let text = 'K1 ▸ ' + (bits.length ? bits.join(' ▸ ') : 'number, then action…');
    if (st.error) {
      k1BufferEl.classList.add('k1-error');
      text += '  — ' + (K1_ERROR_TEXT[st.error] || st.error);
    } else {
      k1BufferEl.classList.remove('k1-error');
    }
    k1BufferText.textContent = text;
  }

  function k1ArmIdle() {
    if (k1IdleTimer) clearTimeout(k1IdleTimer);
    k1IdleTimer = setTimeout(() => { hotkeyEngine.cancel(); renderHotkeyBuffer(); }, K1_IDLE_MS);
  }

  function syncHotkeyToggleUi() {
    const cb = document.getElementById('k1ModeToggle');
    if (cb) cb.checked = hotkeyMode;
    const badge = document.getElementById('k1ModeBadge');
    if (badge) badge.style.display = hotkeyMode ? 'inline-block' : 'none';
    renderHotkeyBuffer();
  }

  function k1SetMode(on) {
    if (typeof window.Hotkeys !== 'object' || !window.Hotkeys) return; // self-disabling (no engine — nothing to toggle)
    hotkeyMode = !!on;
    try { localStorage.setItem(K1_MODE_KEY, hotkeyMode ? 'on' : 'off'); } catch (err) { /* storage unavailable — mode stays session-local */ }
    if (!hotkeyMode) hotkeyEngine.cancel();
    syncHotkeyToggleUi();
  }
  function toggleHotkeyMode() { k1SetMode(!hotkeyMode); }

  // k1ApplyCommitted(c): bridge a committed sequence into the ordinary
  // pipeline — selectedPlayerId is set around handleTagPress (the SAME
  // entry point the mouse path uses, so goal handling / intervals / panel
  // behavior are all unchanged), then the sequence's attributes are written
  // exactly as the detail panel writes them (spec §4), and the panel/list
  // re-render + autosave dirty flag follow the click path.
  function k1ApplyCommitted(c) {
    if (!c || !c.action) return;
    const tag = tags.find((t) => isActiveTag(t) && t.label === c.action);
    if (!tag) return;
    const prevPlayer = matchClock.selectedPlayerId;
    if (c.player && c.player.playerId) matchClock.selectedPlayerId = c.player.playerId;
    handleTagPress(tag, findTagButtonByLabel(tag.label));
    if (!tag.interval) {
      const ev = events.find((x) => x.id === lastLoggedEventId);
      if (ev) {
        (c.attrs || []).forEach((a) => {
          if (a.group === window.Hotkeys.SUBTYPE_GROUP) {
            ev.subtype = a.option;
          } else if (a.group === window.Hotkeys.OUTCOME_GROUP && outcomeApplies(tag.label)) {
            // R1 canonical via reverse display lookup (spec §4) — the value
            // NEVER lives in qualifiers (tag-core law unchanged).
            const disp = window.TagCore.OUTCOME_DISPLAY[tag.label];
            if (disp && disp.SUCCESS === a.option) ev.outcome = 'SUCCESS';
            else if (disp && disp.FAILURE === a.option) ev.outcome = 'FAILURE';
          } else {
            ev.qualifiers[a.group] = a.option;
          }
        });
        renderDetailPanel();
        renderEventList();
        markAutosaveDirty();
      }
    }
    if (c.player && c.player.playerId) matchClock.selectedPlayerId = prevPlayer;
  }

  function k1Feed(ch) {
    k1ArmIdle();
    const res = hotkeyEngine.feed(ch);
    if (res.type === 'committed') k1ApplyCommitted(res.committed);
    renderHotkeyBuffer();
  }

  // ---------- K1 settings modal ----------
  let k1Draft = null; // the deep copy being edited ({actions, options} raw shape)

  function k1OptionKeyFor(draft, label, group, option) {
    const groups = (draft && draft.options && draft.options[label]) || {};
    const m = groups[group] || {};
    const keys = Object.keys(m);
    for (let i = 0; i < keys.length; i++) if (m[keys[i]] === option) return keys[i];
    return '';
  }

  function renderHotkeyMapRows() {
    const rowsEl = document.getElementById('hotkeyMapRows');
    if (!rowsEl || !k1Draft) return;
    const parts = [];
    tags.forEach((t) => {
      if (!t || !isActiveTag(t) || t.substitution === true) return;
      const label = t.label;
      const actionKey = (k1Draft.actions && k1Draft.actions[label]) || '';
      const optRows = [];
      const pushOpt = (group, option) => {
        const display = (group === window.Hotkeys.SUBTYPE_GROUP || group === window.Hotkeys.OUTCOME_GROUP)
          ? option
          : (group + ' · ' + option);
        optRows.push(
          '<div class="k1-opt"><span>' + escapeHtml(display) + '</span>' +
          '<input type="text" maxlength="1" data-k1-role="opt" data-k1-label="' + escapeHtml(label) + '" data-k1-group="' + escapeHtml(group) + '" data-k1-option="' + escapeHtml(option) + '" value="' + escapeHtml(k1OptionKeyFor(k1Draft, label, group, option)) + '" /></div>'
        );
      };
      if (Array.isArray(t.subtypes)) t.subtypes.forEach((s) => pushOpt(window.Hotkeys.SUBTYPE_GROUP, String(s)));
      if (outcomeApplies(label)) {
        const disp = window.TagCore.OUTCOME_DISPLAY[label];
        if (disp) { pushOpt(window.Hotkeys.OUTCOME_GROUP, disp.SUCCESS); pushOpt(window.Hotkeys.OUTCOME_GROUP, disp.FAILURE); }
      }
      if (t.interval !== true && Array.isArray(t.qualifierGroups)) {
        t.qualifierGroups.forEach((g) => {
          if (!g || !g.name || !Array.isArray(g.options)) return;
          g.options.forEach((o) => pushOpt(String(g.name), String(o)));
        });
      }
      parts.push(
        '<div class="k1-row">' +
        '<div class="k1-row-head"><b>' + escapeHtml(label) + '</b>' +
        (t.interval === true ? '<span class="k1-row-note">start/finish — no attributes</span>' : '') +
        '<span class="k1-key-label">action</span>' +
        '<input type="text" maxlength="1" data-k1-role="action" data-k1-label="' + escapeHtml(label) + '" value="' + escapeHtml(actionKey) + '" /></div>' +
        (optRows.length ? '<div class="k1-opts">' + optRows.join('') + '</div>' : '') +
        '</div>'
      );
    });
    rowsEl.innerHTML = parts.join('');
  }

  // k1CollectDraft(): defaults as the base, then overlay every non-empty
  // input (empty = unmapped — dropped at save with a visible count).
  function k1CollectDraft() {
    const draft = JSON.parse(JSON.stringify(window.Hotkeys.defaultMap()));
    document.querySelectorAll('#hotkeyMapRows [data-k1-role]').forEach((inp) => {
      const label = inp.dataset.k1Label;
      const v = (inp.value || '').trim().toLowerCase();
      if (!/^[a-z]$/.test(v)) return;
      if (inp.dataset.k1Role === 'action') {
        draft.actions[label] = v;
      } else {
        if (!draft.options[label]) draft.options[label] = {};
        if (!draft.options[label][inp.dataset.k1Group]) draft.options[label][inp.dataset.k1Group] = {};
        draft.options[label][inp.dataset.k1Group][v] = inp.dataset.k1Option;
      }
    });
    return draft;
  }

  function k1ShowMsg(text) {
    const el = document.getElementById('hotkeyMapMsg');
    if (!el) return;
    el.textContent = text;
    el.style.display = text ? 'block' : 'none';
  }

  function openHotkeyModal() {
    const base = k1StoredMap || window.Hotkeys.defaultMap();
    k1Draft = JSON.parse(JSON.stringify(base));
    renderHotkeyMapRows();
    k1ShowMsg('');
    syncHotkeyToggleUi();
    const modal = document.getElementById('hotkeyModal');
    if (modal) modal.style.display = 'flex';
  }
  function closeHotkeyModal() {
    const modal = document.getElementById('hotkeyModal');
    if (modal) modal.style.display = 'none';
    k1Draft = null;
  }

  function saveHotkeyMap() {
    const norm = k1Normalize(k1CollectDraft());
    if (norm.dropped > 0) {
      // spec §6: duplicates/invalid keys are REJECTED with a visible
      // message — nothing is saved until the owner fixes them.
      k1ShowMsg(norm.dropped + ' key assignment(s) were empty, invalid or duplicate — nothing saved. Keys must be single letters, unique within a tag.');
      return;
    }
    k1StoredMap = norm.map;
    hotkeyEngine = window.Hotkeys.createEngine({ map: norm.map, resolvePlayer: k1ResolvePlayer });
    try { localStorage.setItem(K1_STORAGE_KEY, JSON.stringify(norm.map)); } catch (err) { /* storage unavailable — map stays session-local */ }
    k1ShowMsg('');
    closeHotkeyModal();
    renderHotkeyBuffer();
  }

  function resetHotkeyMap() {
    k1StoredMap = null;
    hotkeyEngine = window.Hotkeys.createEngine({ map: k1Normalize(null).map, resolvePlayer: k1ResolvePlayer });
    try { localStorage.removeItem(K1_STORAGE_KEY); } catch (err) { /* as above */ }
    k1Draft = JSON.parse(JSON.stringify(window.Hotkeys.defaultMap()));
    renderHotkeyMapRows();
    k1ShowMsg('Defaults restored.');
    renderHotkeyBuffer();
  }

  if (typeof window.Hotkeys === 'object' && window.Hotkeys) {
    (function k1WireDom() {
      const btn = document.getElementById('btnHotkeys');
      if (btn) btn.addEventListener('click', openHotkeyModal);
      const cancelBtn = document.getElementById('btnHotkeyCancel');
      if (cancelBtn) cancelBtn.addEventListener('click', closeHotkeyModal);
      const saveBtn = document.getElementById('btnHotkeySave');
      if (saveBtn) saveBtn.addEventListener('click', saveHotkeyMap);
      const resetBtn = document.getElementById('btnHotkeyReset');
      if (resetBtn) resetBtn.addEventListener('click', resetHotkeyMap);
      const toggle = document.getElementById('k1ModeToggle');
      if (toggle) toggle.addEventListener('change', () => k1SetMode(toggle.checked));
      const overlay = document.getElementById('hotkeyModal');
      if (overlay) overlay.addEventListener('click', (e) => { if (e.target === overlay) closeHotkeyModal(); });
    })();

    syncHotkeyToggleUi();
  }

  // =========================================================================
  // (W3-a architect hooks stage — PitchLog-HELP-REFERENCE-v1.0): the in-app
  // Help reference. window.HelpRef (pure module, src/help-reference.js)
  // turns the LIVE working tag array + window.TagCore + the
  // DEFAULT_TAG_LABELS baseline into the four help sections; this block
  // only renders them into the Help modal. Read-only: no capture-path
  // changes, no metrics, no state. The body rebuilds from live data on
  // every open, so custom tags appear and nothing can go stale.
  // =========================================================================
  function renderHelpSections() {
    const esc = escapeHtml;
    const data = window.HelpRef.buildHelpSections(tags, window.TagCore, { defaultLabels: DEFAULT_TAG_LABELS });
    // The mandatory drift check — never blocks: a non-empty result means
    // the reference and the live inputs diverged, which the battery treats
    // as a defect. The reference still renders; the warning is the signal.
    const drift = window.HelpRef.checkDrift(data.sections, tags, window.TagCore, { defaultLabels: DEFAULT_TAG_LABELS });
    if (drift.length) console.warn('[HelpRef] drift detected:', drift.join(' | '));
    const parts = [];
    data.sections.forEach((sec) => {
      parts.push('<h4 class="help-sec-title">' + esc(sec.title) + '</h4>');
      if (sec.intro) parts.push('<p class="help-sec-intro">' + esc(sec.intro) + '</p>');
      if (sec.id === 'tag-catalog') {
        parts.push('<table class="help-table help-table-catalog"><thead><tr>' +
          sec.headers.map((h) => '<th>' + esc(h) + '</th>').join('') +
          '</tr></thead><tbody>');
        sec.rows.forEach((r) => {
          parts.push('<tr><td>' + esc(r.label) +
            (r.custom ? ' <span class="help-custom-badge">custom</span>' : '') +
            '</td><td>' + esc(r.key) + '</td><td>' + esc(r.subtypes) + '</td><td>' +
            esc(r.qualifiers) + '</td><td>' +
            r.notes.map((n) => esc(n)).join('<br>') + '</td></tr>');
        });
        parts.push('</tbody></table>');
      } else if (sec.id === 'hotkey-grammar') {
        parts.push('<ul class="help-lines">' +
          sec.lines.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>');
      } else if (sec.id === 'data-legend') {
        parts.push('<table class="help-table"><tbody>' + sec.rows.map((row) =>
          '<tr><td class="help-legend-code">' + esc(row[0]) + '</td><td>' + esc(row[1]) + '</td></tr>').join('') +
          '</tbody></table>');
      } else if (sec.id === 'quick-answers') {
        parts.push(sec.items.map((it) =>
          '<p class="help-qa"><b>' + esc(it.q) + '</b><br>' + esc(it.a) + '</p>').join(''));
      }
    });
    return parts.join('');
  }
  function openHelpModal() {
    const body = document.getElementById('helpRefBody');
    if (body) body.innerHTML = renderHelpSections();
    const modal = document.getElementById('helpModal');
    if (modal) modal.style.display = 'flex';
  }
  function closeHelpModal() {
    const modal = document.getElementById('helpModal');
    if (modal) modal.style.display = 'none';
  }
  if (typeof window.HelpRef === 'object' && window.HelpRef) {
    const btnHelpRef = document.getElementById('btnHelpRef');
    if (btnHelpRef) btnHelpRef.addEventListener('click', openHelpModal);
    const btnHelpClose = document.getElementById('btnHelpClose');
    if (btnHelpClose) btnHelpClose.addEventListener('click', closeHelpModal);
    const helpOverlay = document.getElementById('helpModal');
    if (helpOverlay) helpOverlay.addEventListener('click', (e) => { if (e.target === helpOverlay) closeHelpModal(); });
  }

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) {
      if (e.key === 'Escape') { hotkeyEngine.cancel(); renderHotkeyBuffer(); closeAddTagModal(); closeClipExportModal(); closeSquadModal(); closePitchMapModal(); closeMatchSetupModal(); closeSeasonModal(); closePlayerProfileModal(); closeMatchdaySquadModal(); closeMatchAnalysisModal(); closeHelpModal(); settleTagConfirm(false); }
      return;
    }

    if (e.key === 'Escape') {
      hotkeyEngine.cancel();
      renderHotkeyBuffer();
      closeDetailPanel();
      closeAddTagModal();
      closeClipExportModal();
      closeSquadModal();
      closePitchMapModal();
      closeMatchSetupModal();
      closeSeasonModal();
      closePlayerProfileModal();
      closeMatchdaySquadModal();
      closeMatchAnalysisModal();
      closeHelpModal();
      settleTagConfirm(false);
      return;
    }

    // R2-E Phase 2A (spec §13): the EXACT undo guard — modifier assertion
    // (Ctrl OR Meta) AND key assertion (a string 'z', compared case-
    // insensitively). The typeof guard protects against edge/synthetic
    // events whose key is not a string; the deliberate absence of a
    // Shift/Alt exclusion means Ctrl+Shift+Z (and Ctrl+Alt+Z) also land
    // here. Meta maps to Ctrl for undo per ruling R5 (dispatch + undo
    // only — 'meta' is never a storable modifier).
    if ((e.ctrlKey || e.metaKey) && typeof e.key === 'string' && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undoLastTag();
      return;
    }

    // Stage 3 F1: Ctrl+Shift+B toggles the top bar. The INPUT/SELECT/
    // TEXTAREA guard above has already returned, so typing in any tagging
    // input can never trigger it; the identity is also in the reserved
    // table (see RESERVED_SHORTCUTS), so no tag shortcut can claim or
    // dispatch on it.
    if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey &&
        (e.code === 'KeyB' || (typeof e.key === 'string' && e.key.toLowerCase() === 'b'))) {
      e.preventDefault();
      toggleTopbar();
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (!btnPlayPause.disabled) btnPlayPause.click();
      return;
    }

    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (!currentVideoPath) return;
      e.preventDefault();
      const step = e.shiftKey ? 1 : 5;
      const dir = e.key === 'ArrowLeft' ? -1 : 1;
      const max = isFinite(getDuration()) ? getDuration() : Infinity;
      seekTo(Math.min(max, Math.max(0, getCurrentTime() + dir * step)));
      return;
    }

    // K1 (spec §2): when hotkey mode is ON, this block owns bare digits and
    // bare letters (plus Enter/Backspace for the sequence); classic
    // single-key tag dispatch below is skipped entirely. Modified keys
    // (Ctrl/Alt/Meta) and every other key fall through untouched — undo,
    // play/pause, seeks and the top-bar toggle keep working. F9 toggles the
    // mode in BOTH states (it lives OUTSIDE the hotkeyMode gate so it can
    // switch the mode on as well as off).
    if (e.key === 'F9') { e.preventDefault(); toggleHotkeyMode(); return; }
    if (hotkeyMode) {
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (/^[0-9]$/.test(e.key)) { e.preventDefault(); k1Feed(e.key); return; }
        if (/^[a-zA-Z]$/.test(e.key)) { e.preventDefault(); k1Feed(e.key); return; }
        if (e.key === 'Enter') {
          e.preventDefault();
          const r = hotkeyEngine.commitNow();
          if (r.type === 'committed') k1ApplyCommitted(r.committed);
          renderHotkeyBuffer();
          return;
        }
        if (e.key === 'Backspace') { e.preventDefault(); hotkeyEngine.backspace(); renderHotkeyBuffer(); return; }
      }
    }

    // R2-E Phase 2A: unified shortcut dispatch (spec §6/§7/§10). Reserved
    // identities never dispatch — the §7 DISPATCH layer protects the menu
    // accelerator / app function even when stored data contains one (Case
    // B: a Phase 1 session or hand-edited file). Every tag — legacy
    // single-key or modifier combo — then dispatches on EXACT identity
    // match (tagShortcutMatches); duplicate identities in stored data
    // (Case A) are non-mutating first-match-wins.
    const evIdentity = eventShortcutIdentity(e);
    if (evIdentity && !reservedShortcutWhy(evIdentity.key, evIdentity.mods)) {
      const tag = tags.find((t) => isActiveTag(t) && tagShortcutMatches(t, e));
      if (tag) handleTagPress(tag);
    }
  });

  // ---------- Event list ----------

  function eventDetailText(ev) {
    const parts = [];
    const playerOffId = ev.playerOffId;
    const playerOnId = ev.playerOnId;
    const playerId = ev.playerId;

    if (playerOffId || playerOnId) {
      const offPlayer = resolvePlayer(playerOffId);
      const onPlayer = resolvePlayer(playerOnId);
      const off = offPlayer ? (offPlayer.number ? `#${offPlayer.number} ${offPlayer.name}` : offPlayer.name) : (playerOffId ? 'Unknown player' : '?');
      const on = onPlayer ? (onPlayer.number ? `#${onPlayer.number} ${onPlayer.name}` : onPlayer.name) : (playerOnId ? 'Unknown player' : '?');
      parts.push(`${off} → ${on}`);
    } else if (playerId) {
      const player = resolvePlayer(playerId);
      if (player) {
        parts.push(player.number ? `#${player.number} ${player.name}` : player.name);
      } else {
        parts.push('Unknown player');
      }
    }
    if (ev.subtype) parts.push(ev.subtype);
    // R1: show the event-appropriate outcome word (Won/Lost/…) for
    // applicable events so the outcome is visible (and searchable) in the
    // event list without opening the detail panel.
    if (ev.outcome && outcomeApplies(ev.label)) {
      const outcomeWord = outcomeDisplayLabel(ev.label, ev.outcome);
      if (outcomeWord) parts.push(outcomeWord);
    }
    Object.values(ev.qualifiers || {}).forEach((v) => { if (v) parts.push(v); });
    if (ev.location) parts.push(`📍 ${locationZone(ev.location.x, ev.location.y)}`);
    return parts.join(' · ');
  }

  // ---------- Event log filtering ----------

  let eventSearchTerm = '';
  let eventTypeFilterValue = '__all__';

  function populateEventTypeFilter() {
    const currentValue = eventTypeFilter.value || '__all__';
    // R2-E Phase 1: options come from ACTIVE tags, plus any label that
    // still exists on stored events (a deleted/deactivated tag's history
    // stays filterable — deleting a tag must not hide its events).
    const labels = [];
    const known = new Set();
    tags.forEach((t) => {
      if (isActiveTag(t) && !known.has(t.label)) { known.add(t.label); labels.push(t.label); }
    });
    events.forEach((ev) => {
      if (ev && typeof ev.label === 'string' && ev.label && !known.has(ev.label)) {
        known.add(ev.label);
        labels.push(ev.label);
      }
    });
    const options = ['<option value="__all__">All types</option>']
      .concat(labels.map((label) => `<option value="${escapeHtml(label)}">${escapeHtml(label)}</option>`));
    eventTypeFilter.innerHTML = options.join('');
    eventTypeFilter.value = currentValue;
    if (eventTypeFilter.value !== currentValue) {
      // the previously selected type no longer exists (e.g. after loading a
      // different session) - fall back to showing everything rather than a
      // filter silently pointing at nothing
      eventTypeFilter.value = '__all__';
      eventTypeFilterValue = '__all__';
    }
  }

  function matchesEventFilters(ev) {
    if (eventTypeFilterValue !== '__all__' && ev.label !== eventTypeFilterValue) return false;
    if (eventSearchTerm) {
      const haystack = [ev.label, eventDetailText(ev), ev.side || ''].join(' ').toLowerCase();
      if (!haystack.includes(eventSearchTerm.toLowerCase())) return false;
    }
    return true;
  }

  eventSearchInput.addEventListener('input', () => {
    eventSearchTerm = eventSearchInput.value;
    renderEventList();
  });

  eventTypeFilter.addEventListener('change', () => {
    eventTypeFilterValue = eventTypeFilter.value;
    renderEventList();
  });

  function renderEventList() {
    eventCountEl.textContent = String(events.length);
    // Stage 3 F5: the pitch dock rides the same refresh — it stays
    // synchronized with the event state (and the detail panel's subject)
    // on every event mutation.
    renderPitchDock();

    if (events.length === 0) {
      eventListEl.innerHTML = '<div class="event-empty">No events tagged yet. Load a video and tap a tag button to start.</div>';
      eventFilterCountEl.textContent = '';
      renderStatsPanel();
      return;
    }

    const filteredEvents = events.filter(matchesEventFilters);
    const filterActive = eventSearchTerm !== '' || eventTypeFilterValue !== '__all__';
    eventFilterCountEl.textContent = filterActive
      ? `Showing ${filteredEvents.length} of ${events.length}.`
      : '';

    if (filteredEvents.length === 0) {
      eventListEl.innerHTML = '<div class="event-empty">No events match your search or filter.</div>';
      renderStatsPanel();
      return;
    }

    eventListEl.innerHTML = '';
    filteredEvents.forEach((ev) => {
      const tagDef = tags.find((t) => t.label === ev.label) || { label: ev.label };
      const detailText = eventDetailText(ev);
      const timeDisplay = ev.isInterval
        ? `${formatTimecode(ev.startTime, true)} → ${formatTimecode(ev.endTime, true)}`
        : formatTimecode(ev.time, true);

      const row = document.createElement('div');
      row.className = 'event-row' + (ev.side ? ` event-row-${ev.side}` : '');
      row.innerHTML = `
        <span class="event-time">${timeDisplay}</span>
        <span class="event-label">
          ${escapeHtml(ev.label)}
          ${detailText ? `<span class="event-detail">${escapeHtml(detailText)}</span>` : ''}
        </span>
        <button class="event-edit" title="Edit details">✎</button>
        <button class="event-delete" title="Delete event">✕</button>
      `;
      row.addEventListener('click', (e) => {
        if (e.target.classList.contains('event-delete') || e.target.classList.contains('event-edit')) return;
        // F1.2: seek in the VIDEO-time domain, not the match-time domain.
        // ev.time is the legacy alias of matchTime (the independent match
        // clock) — feeding it to the video player sends the picture to the
        // wrong moment whenever the two clocks are not aligned (non-zero
        // video sync offset, or tagging with the match clock while the
        // video plays independently). ev.videoTime is the exact video
        // timestamp captured when the event was tagged; only events with
        // no video time (tagged without a usable video) fall back to
        // ev.time, preserving the previous behavior for those.
        seekTo(ev.videoTime != null ? ev.videoTime : ev.time);
      });
      row.querySelector('.event-edit').addEventListener('click', (e) => {
        e.stopPropagation();
        openDetailPanel(tagDef, ev);
      });
      row.querySelector('.event-delete').addEventListener('click', (e) => {
        e.stopPropagation();
        const deleted = ev;
        events = events.filter((x) => x.id !== ev.id);
        if (ev.id === lastLoggedEventId) lastLoggedEventId = null;
        // F3 fix: deleting a goal (possibly with events logged after it) must
        // also revert/correct the live score — same shared correction as undo.
        applyGoalRemovalScoreCorrection(deleted);
        updateUndoButton();
        renderEventList();
        markAutosaveDirty();
      });
      eventListEl.appendChild(row);
    });

    renderStatsPanel();
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // R2-E Phase 2A: attribute-safe escaping (escapeHtml does not escape
  // quotes, and badge/warn-dot titles are injected into HTML attributes
  // where a stored '"' key character could otherwise break out).
  function escapeAttr(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // ---------- Live stats ----------

  function computeStatsFor(eventsList) {
    const byType = new Map(); // label -> { count, subtypeCounts, qualifierCounts }
    const bySide = { for: 0, against: 0, neutral: 0 };
    const byPlayer = new Map(); // playerId -> { player, count }

    eventsList.forEach((ev) => {
      if (!byType.has(ev.label)) {
        byType.set(ev.label, { count: 0, subtypeCounts: new Map(), qualifierCounts: new Map() });
      }
      const typeStats = byType.get(ev.label);
      typeStats.count++;

      if (ev.subtype) {
        typeStats.subtypeCounts.set(ev.subtype, (typeStats.subtypeCounts.get(ev.subtype) || 0) + 1);
      }

      Object.entries(ev.qualifiers || {}).forEach(([group, value]) => {
        if (!value) return;
        if (!typeStats.qualifierCounts.has(group)) typeStats.qualifierCounts.set(group, new Map());
        const groupMap = typeStats.qualifierCounts.get(group);
        groupMap.set(value, (groupMap.get(value) || 0) + 1);
      });

      if (ev.side) bySide[ev.side] = (bySide[ev.side] || 0) + 1;

      // v2: events store playerId/playerOffId/playerOnId (strings), not
      // snapshot objects. Resolve to the current squad entry for display.
      // If the player doesn't exist in the squad, use a fallback object
      // so the stats still aggregate correctly by ID.
      const involvedIds = [ev.playerId, ev.playerOffId, ev.playerOnId].filter(Boolean);
      involvedIds.forEach((pid) => {
        if (!byPlayer.has(pid)) {
          const player = resolvePlayer(pid) || { id: pid, number: '', name: 'Unknown player' };
          byPlayer.set(pid, { player, count: 0 });
        }
        byPlayer.get(pid).count++;
      });
    });

    return { byType, bySide, byPlayer };
  }

  function computeStats() {
    return computeStatsFor(events);
  }

  function buildStatsHtml({ byType, bySide, byPlayer }) {
    let html = '';

    html += '<div class="stats-section-label">By type</div><div class="stats-type-list">';
    const orderedLabels = tags.map((t) => t.label).filter((label) => byType.has(label));
    const extraLabels = Array.from(byType.keys()).filter((label) => !orderedLabels.includes(label));
    [...orderedLabels, ...extraLabels].forEach((label) => {
      const stat = byType.get(label);
      html += `
        <div class="stats-type-row">
          <span>${escapeHtml(label)}</span>
          <span class="stats-type-count">${stat.count}</span>
        </div>
      `;
      if (stat.subtypeCounts.size > 0) {
        const parts = Array.from(stat.subtypeCounts.entries()).map(([k, v]) => `${escapeHtml(k)} ${v}`);
        html += `<div class="stats-breakdown-line">${parts.join(' · ')}</div>`;
      }
      stat.qualifierCounts.forEach((groupMap, groupName) => {
        const total = Array.from(groupMap.values()).reduce((a, b) => a + b, 0);
        const parts = Array.from(groupMap.entries()).map(([val, count]) => {
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          return `${escapeHtml(val)} ${count} (${pct}%)`;
        });
        html += `<div class="stats-breakdown-line"><span class="stats-breakdown-label">${escapeHtml(groupName)}:</span> ${parts.join(' · ')}</div>`;
      });
    });
    html += '</div>';

    const sideTotal = bySide.for + bySide.against + bySide.neutral;
    if (sideTotal > 0) {
      html += `
        <div class="stats-section-label">By side</div>
        <div class="stats-side-row">
          <span class="stats-side-chip stats-side-for">For ${bySide.for}</span>
          <span class="stats-side-chip stats-side-against">Against ${bySide.against}</span>
          <span class="stats-side-chip stats-side-neutral">Neutral ${bySide.neutral}</span>
        </div>
      `;
    }

    if (byPlayer.size > 0) {
      const sorted = Array.from(byPlayer.values()).sort((a, b) => b.count - a.count).slice(0, 8);
      html += '<div class="stats-section-label">Most involved players</div><div class="stats-player-list">';
      sorted.forEach(({ player, count }) => {
        const label = player.number ? `${player.number} ${player.name}` : player.name;
        html += `<div class="stats-player-row"><span>${escapeHtml(label)}</span><span class="stats-player-count">${count}</span></div>`;
      });
      html += '</div>';
    }

    return html;
  }

  function renderStatsPanel() {
    if (events.length === 0) {
      statsContentEl.innerHTML = '<div class="event-empty">No events tagged yet — stats will appear here once you start tagging.</div>';
      if (analyticsPanelEl.style.display !== 'none') renderAnalyticsPanel();
      return;
    }

    statsContentEl.innerHTML = buildStatsHtml(computeStats());
    if (analyticsPanelEl.style.display !== 'none') renderAnalyticsPanel();
  }

  // ---------- Match analytics (Analytics tab) ----------
  //
  // Renders the MATCH ANALYTICS OBJECT produced by src/analytics.js
  // (window.AnalyticsEngine.computeMatchAnalytics — a pure, deterministic
  // function of the current session). This is a READ-ONLY report: it never
  // mutates events, matchInfo, matchClock or squad, and it is recomputed
  // from scratch on every render (spec §12.6 idempotence).

  // ---------- Spatial section (SPATIAL & HEAT-MAP ENGINE V1) ----------
  //
  // Renders the spatial contract (A.spatial, src/analytics.js) through the
  // PURE view transform window.AnalyticsEngine.computeSpatialView(A, filters).
  // This layer ONLY renders — every count, share and duration comes from the
  // engine; no spatial statistic is computed in DOM code. Deterministic:
  // same session + same filters → byte-identical markup (no randomness, no
  // clock reads, fixed color steps). The section re-renders through the
  // existing renderStatsPanel → renderAnalyticsPanel live-refresh hook.
  //
  // Visualization rules (spec §5, SP-H): grid-based 3×3 counts only — NO
  // KDE, blur, interpolation, gradients, contours or smoothing. Color is
  // supplemental: the integer count is printed in every non-empty cell, full
  // numeric tables always accompany the visuals, and event dots mark the
  // ACTUAL recorded points. Below the minimum sample (6 located events,
  // display threshold only) no density surface is drawn at all.

  const spatialFilters = {
    scope: '__all__', team: '__all__', period: '__all__',
    state: '__all__', sequence: '__all__', player: '__all__'
  };
  let lastAnalytics = null;      // cached MATCH ANALYTICS OBJECT (spatial source)
  let lastSpatialView = null;    // cached view (cell traceability reads grid.events)
  const spatialTrace = { gridId: null, zoneKey: null };

  // =========================================================================
  // W2-f INCREMENT 1 (renderer decomposition, quiet stage): the analytics +
  // spatial PRESENTATION builders moved verbatim to src/analytics-view.js
  // (window.AnalyticsView — pure: squad/trace/outcome-display state enters
  // via parameters). Thin same-name delegates keep every renderer call site
  // (and the match-analysis snapshot model contract) behavior-identical.
  function buildAnalyticsHtml(A) {
    return window.AnalyticsView.buildAnalyticsHtml(A, window.TagCore.OUTCOME_DISPLAY);
  }

  function buildSpatialHtml(A, view) {
    return window.AnalyticsView.buildSpatialHtml(A, view, spatialSquadNameMap(), spatialTrace);
  }

  // Stays renderer-side: it reads the squad (renderer state).
  function spatialSquadNameMap() {
    const m = new Map();
    squad.forEach((p) => { m.set(p.id, p); });
    return m;
  }

  // Module-backed (the match-analysis snapshot passes the function object
  // through; identity contract unchanged).
  function densityStep(count, maxCount) {
    return window.AnalyticsView.densityStep(count, maxCount);
  }
  function renderSpatialSection() {
    const el = document.getElementById('anSpatial');
    if (!el) return;
    if (!lastAnalytics || !window.AnalyticsEngine || typeof window.AnalyticsEngine.computeSpatialView !== 'function') {
      el.innerHTML = '<div class="event-empty">Spatial engine not available (src/analytics.js).</div>';
      lastSpatialView = null;
      return;
    }
    let view = null;
    try {
      view = window.AnalyticsEngine.computeSpatialView(lastAnalytics, spatialFilters);
    } catch (err) {
      el.innerHTML = `<div class="event-empty">Spatial engine error: ${escapeHtml(String(err && err.message || err))}</div>`;
      lastSpatialView = null;
      return;
    }
    if (!view) {
      el.innerHTML = '<div class="event-empty">Spatial data unavailable.</div>';
      lastSpatialView = null;
      return;
    }
    lastSpatialView = view;
    el.innerHTML = buildSpatialHtml(lastAnalytics, view);
  }


  function renderAnalyticsPanel() {
    if (!window.AnalyticsEngine || typeof window.AnalyticsEngine.computeMatchAnalytics !== 'function') {
      analyticsContentEl.innerHTML = '<div class="event-empty">Analytics engine not loaded (src/analytics.js).</div>';
      return;
    }
    if (events.length === 0) {
      analyticsContentEl.innerHTML = '<div class="event-empty">No events tagged yet — the match analytics report will appear here once you start tagging.</div>';
      return;
    }
    let A;
    try {
      A = window.AnalyticsEngine.computeMatchAnalytics({
        events: events,
        matchInfo: matchInfo,
        matchClock: matchClock,
        squad: squad,
        tags: tags
      });
    } catch (err) {
      analyticsContentEl.innerHTML = `<div class="event-empty">Analytics engine error: ${escapeHtml(String(err && err.message || err))}</div>`;
      return;
    }
    analyticsContentEl.innerHTML = buildAnalyticsHtml(A) + buildPassEndSectionHtml() + buildPressLinkSectionHtml(A) + buildLineBreakSectionHtml();
    lastAnalytics = A;   // cached for the spatial section (filter re-renders)
    renderSpatialSection();
  }

  // ---------- Press & counter-press — linked section (DM-1b, spec §8.5) --
  //
  // The PassEnd pattern: an engine-derived block appended to the analytics
  // panel. Every count comes from window.EventLink.computePressLinks — the
  // ONE read-side counter (spec §2.3); the renderer never recomputes, never
  // re-derives links (prohibition 1). Ratios are derived HERE from the sums
  // on display (never stored, never averaged); every row names its universe
  // (P4); the T8 tagged-loss line shows the count every T8-denominated
  // ratio rests on (the T8 protocol, §2.4); the Context=Counter-press
  // JUDGMENT count (Level-1 team) sits beside the LINKED count — both
  // surfaces, never merged (§2.3). M-L2-C2 (Press win ratio, tagged
  // universe) stays in the Level-2 team table above, unchanged. These are
  // OUR-side metrics by construction: links exist only where the writer
  // offered them, and the writer never fires for the opponent side (§7.2)
  // — so there is no opponent column to render. Engine absent → the honest
  // note (the K1 law).
  function buildPressLinkSectionHtml(A) {
    if (!window.EventLink || typeof window.EventLink.computePressLinks !== 'function') {
      return '<div class="stats-section-label">Press &amp; counter-press — linked (measured)</div>' +
        '<div class="event-empty">Event-link engine not loaded (src/event-link.js).</div>';
    }
    const L = window.EventLink.computePressLinks(events);
    const pct = (num, den) => (den > 0 ? Math.round((100 * num) / den) + '%' : '—');
    const judgment = (A && A.level1 && A.level1.team && A.level1.team.our &&
      A.level1.team.our.counterPresses && typeof A.level1.team.our.counterPresses.value === 'number')
      ? A.level1.team.our.counterPresses.value : 0;
    let html = '<div class="stats-section-label">Press &amp; counter-press — linked (measured)</div>';
    html += '<div class="an-gates">' +
      `<div class="an-gate-row">Tagged losses (protocol T8): ${L.taggedLosses} — press-opportunity denominators are tagged losses; their completeness is a tagging-discipline claim, not a data implication</div>` +
      `<div class="an-gate-row">Judgment — Context=Counter-press presses: ${judgment} · Measured — linked presses: ${L.pressesLinked} (both surfaces, never merged)</div>` +
      '</div>';
    html += '<table class="an-table"><thead><tr><th>Metric</th><th>Us</th><th>Universe / envelope</th></tr></thead><tbody>';
    html += `<tr><td>Press success — linked (M-L2-C3)</td><td class="an-our">${pct(L.pressWinsLinked, L.pressesLinked)}</td>` +
      `<td>of presses linked to a tagged loss · linked presses ${L.pressesLinked} · linked wins ${L.pressWinsLinked} · unlinked presses ${L.pressesUnlinked}</td></tr>`;
    html += `<tr><td>Counter-press engagement — linked (M-L2-C4)</td><td class="an-our">${pct(L.pressesLinked, L.taggedLosses)}</td>` +
      `<td>of tagged losses · linked presses ${L.pressesLinked} · unlinked presses ${L.pressesUnlinked} · tagged losses ${L.taggedLosses}</td></tr>`;
    html += `<tr><td>Regain-after-loss — linked (M-L2-C5)</td><td class="an-our">${pct(L.regainEventsLinked, L.taggedLosses)}</td>` +
      `<td>of tagged losses · linked regain events ${L.regainEventsLinked} · tagged losses ${L.taggedLosses}</td></tr>`;
    html += '</tbody></table>';
    return html;
  }

  // ---------- Line breaks — recorded opponent line section (DM-2b, §10.2) ----
  //
  // The PassEnd/press pattern: an engine-derived block appended to the
  // analytics panel. Every count comes from window.LineBreakEngine.
  // computeLineBreaks over the WHOLE MATCH with the session's recorded
  // opponentLines — the ONE read-side counter (spec §3.3); the renderer
  // never recomputes a crossing. COUNTS ONLY (prohibition 5): no ratio is
  // derived anywhere in this block; "passes with both points" is the one
  // RENDER derivation (measured + no-line, the §9 disjoint reading). The
  // §3.1 sentence — the line AS RECORDED for the whole period, not as it
  // moved — renders wherever the metric surfaces (here, the coach report,
  // the dictionary). Ours-only by construction (v1: our passes against
  // their line). Scope is the whole match, labelled. No lines recorded →
  // the honest zero-coverage envelope, never hidden (P4). Engine absent →
  // the honest note (the K1 law).
  const LINE_PERIOD_LABELS = { '1H': '1st half', '2H': '2nd half', 'ET1': 'extra time 1', 'ET2': 'extra time 2' };
  function buildLineBreakSectionHtml() {
    const LABEL = 'Line breaks — recorded opponent line (measured)';
    if (!window.LineBreakEngine || typeof window.LineBreakEngine.computeLineBreaks !== 'function') {
      return `<div class="stats-section-label">${LABEL}</div>` +
        '<div class="event-empty">Line-break engine not loaded (src/line-break.js).</div>';
    }
    const L = window.LineBreakEngine.computeLineBreaks(events, opponentLines);
    const bothPoints = L.passesMeasured + L.passesNoLineForPeriod;
    const recorded = Object.keys(L.lines);
    const measuredAgainst = recorded.length === 0
      ? 'No opponent line recorded for any period — record it in Match setup (no coverage: every both-points pass counts as unmeasured)'
      : 'Measured against: ' + recorded.map((p) => `${escapeHtml(LINE_PERIOD_LABELS[p] || p)} ${Math.round(L.lines[p] * 100)}%`).join(' · ');
    let html = `<div class="stats-section-label">${LABEL}</div>`;
    html += '<div class="an-gates">' +
      '<div class="an-gate-row">Our passes against the opponent&#39;s line AS RECORDED for the whole period (not as it moved within the period) · whole-match scope · PitchLog-OPPONENT-LINE-v1.0</div>' +
      `<div class="an-gate-row">${measuredAgainst}</div>` +
      '</div>';
    html += '<table class="an-table"><thead><tr><th>Metric</th><th>Us</th><th>Universe / envelope</th></tr></thead><tbody>';
    html += `<tr><td>Line-breaking passes (measured)</td><td class="an-our">${L.lineBreakingPasses}</td>` +
      `<td>passes with both points ${bothPoints} (measured ${L.passesMeasured} + without a recorded line ${L.passesNoLineForPeriod}) · tagged events without both points ${L.passesMissingAPoint} (the measured universe is label-agnostic) · passes in periods without a recorded line ${L.passesNoLineForPeriod} · started beyond the line ${L.passesStartBeyondLine} (excluded, counted — they did not cross it)</td></tr>`;
    html += '</tbody></table>';
    return html;
  }

  // ---------- Pass End-Location section (Stage 8, spec §11) ----------
  //
  // Read-only render of window.PassEndEngine.computePassEndMetrics(events).
  // Scope is the WHOLE MATCH and is labeled as such ("use the CSVs for
  // filtered views" — no filter integration in v1). The renderer never
  // computes: every count, envelope and breakdown comes from the engine.
  // Every metric block carries its completeness envelope (P4) and renders
  // honest n/a at an empty universe (P5); names are the §8 honest forms.
  function buildPassEndSectionHtml() {
    if (!window.PassEndEngine || typeof window.PassEndEngine.computePassEndMetrics !== 'function') {
      return '<div class="stats-section-label">Pass End-Location (measured)</div>' +
        '<div class="event-empty">Pass end-location engine not loaded (src/pass-endlocation.js).</div>';
    }
    const R = window.PassEndEngine.computePassEndMetrics(events);
    const C = R.completeness;
    const completenessLine = (fam) => fam.den > 0
      ? `Measured on ${fam.num} of ${fam.den} tagged events (both a start and an end location)`
      : 'n/a — no tagged event carries both a start and an end location';
    let html = '<div class="stats-section-label">Pass End-Location (measured)</div>';
    html += '<div class="an-gates">' +
      '<div class="an-gate-row">Whole match — use the CSVs for filtered views</div>' +
      `<div class="an-gate-row">Both points tagged on ${C.bothLocated} of ${C.total} tagged events` +
      (C.share.value === null ? '' : ` (${C.share.value}% of tagged events)`) + '</div>' +
      `<div class="an-gate-row">Constants: dx ≥ ${R.params.progressiveMinDx} toward the target goal · ${escapeHtml(R.params.orientation)}</div>` +
      '</div>';
    const fams = [R.metrics.progressivePasses, R.metrics.switchesOfPlay, R.metrics.finalThirdEntries];
    fams.forEach((fam) => {
      html += `<div class="an-head"><div class="an-title">${escapeHtml(fam.name)}</div></div>`;
      html += '<div class="an-gates">' +
        `<div class="an-gate-row">${completenessLine(fam)}</div>` +
        `<div class="an-gate-row">${escapeHtml(fam.basis)}</div>` +
        '</div>';
      html += '<table class="an-table"><thead><tr><th>Metric</th><th>Count</th><th>Unattributed</th><th>Excluded</th></tr></thead><tbody>' +
        `<tr><td>${escapeHtml(fam.name)}</td>` +
        `<td>${fam.value === null ? 'n/a' : fam.num}</td>` +
        `<td>${fam.unattributed}</td>` +
        `<td>no start ${fam.excluded.noStart} · no end ${fam.excluded.noEnd} · out of range ${fam.excluded.outOfRange} · invalid ${fam.excluded.invalid}</td>` +
        '</tr></tbody></table>';
      html += '<table class="an-table an-team"><thead><tr><th></th><th class="an-our">Us</th><th class="an-opp">Opponent</th><th>Unattributed</th></tr></thead><tbody>' +
        `<tr><td>${escapeHtml(fam.name)}</td><td>${fam.perSide.for}</td><td>${fam.perSide.against}</td><td>${fam.perSide.unattributed}</td></tr>` +
        '</tbody></table>';
      if (fam.perLabel.length) {
        html += '<div class="an-table-scroll"><table class="an-table"><thead><tr><th>Label</th><th>Count</th><th>Both-points den</th></tr></thead><tbody>';
        fam.perLabel.forEach((row) => {
          html += `<tr><td>${escapeHtml(row.label)}</td><td>${row.num}</td><td>${row.den}</td></tr>`;
        });
        html += '</tbody></table></div>';
      }
    });
    return html;
  }

  function setEventsTab(tab) {
    // tab: 'events' | 'stats' | 'analytics'
    // Filter bar visibility is intentionally untouched (the pre-existing
    // events/stats switching never toggled it either).
    const active = { events: tab === 'events', stats: tab === 'stats', analytics: tab === 'analytics' };
    tabEvents.classList.toggle('active', active.events);
    tabStats.classList.toggle('active', active.stats);
    tabAnalytics.classList.toggle('active', active.analytics);
    eventListEl.style.display = active.events ? 'block' : 'none';
    statsPanelEl.style.display = active.stats ? 'block' : 'none';
    analyticsPanelEl.style.display = active.analytics ? 'block' : 'none';
    if (active.analytics) renderAnalyticsPanel();
  }

  tabEvents.addEventListener('click', () => setEventsTab('events'));
  tabStats.addEventListener('click', () => setEventsTab('stats'));
  tabAnalytics.addEventListener('click', () => setEventsTab('analytics'));

  // Spatial section interactions (event delegation on the analytics panel —
  // the section re-renders on every filter change / live refresh, so
  // per-element listeners would be lost; delegation survives re-renders).
  function spatialCellActivate(t) {
    const gridId = t.getAttribute('data-grid');
    const zoneKey = t.getAttribute('data-zone');
    if (!gridId || !zoneKey) return;
    if (spatialTrace.gridId === gridId && spatialTrace.zoneKey === zoneKey) {
      spatialTrace.gridId = null;   // clicking the open cell again closes it
      spatialTrace.zoneKey = null;
    } else {
      spatialTrace.gridId = gridId;
      spatialTrace.zoneKey = zoneKey;
    }
    renderSpatialSection();
  }

  analyticsContentEl.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || !t.getAttribute) return;
    const cls = t.getAttribute('class') || '';
    if (cls.indexOf('an-sp-filter') === -1) return;
    const key = t.getAttribute('data-filter');
    if (!key || !(key in spatialFilters)) return;
    spatialFilters[key] = t.value;
    spatialTrace.gridId = null;   // population changed — close the open trace
    spatialTrace.zoneKey = null;
    renderSpatialSection();
  });

  analyticsContentEl.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.getAttribute) return;
    const cls = t.getAttribute('class') || '';
    if (cls.indexOf('an-zcell') === -1) return;
    spatialCellActivate(t);
  });

  analyticsContentEl.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target;
    if (!t || !t.getAttribute) return;
    const cls = t.getAttribute('class') || '';
    if (cls.indexOf('an-zcell') === -1) return;
    e.preventDefault();
    spatialCellActivate(t);
  });

  // ---------- Season view (combine several saved sessions) ----------
  //
  // V1 migration point (Player & Season Data Engine): the season stats
  // section now consumes PlayerSeasonEngine.computeSeason() — the
  // deterministic player/season aggregation layer — instead of the legacy
  // combined-totals panel (computeStatsFor over the concatenated event
  // list). The legacy computation itself is untouched and still powers the
  // live Stats tab for the current session; it is no longer duplicated
  // here. Each loaded match keeps its OWN squad snapshot + matchClock +
  // __savedAt (needed by the engine: per-session identity resolution,
  // FT/minutes evidence, match identity) — the session files on disk are
  // never modified.

  let seasonMatches = []; // { id, sourceFile, savedAt, matchInfo, events, tags, squad, matchClock }
  // Opponent scout (register P3 "opponent scout"): the selected opponent
  // for the Season view shot-map filter ('' = All opponents). Persists
  // across re-renders while that opponent is still loaded; resets when not.
  let seasonShotMapOpponentFilter = '';
  // PS cache (opponent scout): the results strip consumes the SAME Player &
  // Season Core output the season view renders from. renderSeasonStats
  // already computes it per render — the cache shares it with the strip
  // instead of computing twice. Invalidated whenever the match list changes.
  let seasonPSCache = null;
  let nextSeasonMatchId = 1;

  function seasonMatchLabel(m) {
    const info = m.matchInfo;
    const parts = [];
    if (info && info.opponent) parts.push(`vs ${info.opponent}`);
    if (info && info.homeAway) {
      parts.push(info.homeAway === 'home' ? 'Home' : info.homeAway === 'away' ? 'Away' : 'Neutral');
    }
    if (info && info.ourScore !== '' && info.ourScore != null && info.opponentScore !== '' && info.opponentScore != null) {
      parts.push(`${info.ourScore}–${info.opponentScore}`);
    }
    if (info && info.date) parts.push(info.date);
    return parts.length ? parts.join(' · ') : '(Match with no details set)';
  }

  function renderSeasonMatchList() {
    seasonPSCache = null; // the match list changed — the PS cache is stale
    // SA (fresh-menu item 4): the Archive button's visibility follows the
    // match list AND the wiring (K1 — the update runs at every re-render
    // site: open, add-matches, remove-match).
    updateArchiveSessionsButton();
    if (seasonMatches.length === 0) {
      seasonMatchListEl.innerHTML = '<div class="detail-empty-note" style="padding:10px;">No matches loaded yet — click "+ Add match session(s)" and pick one or more saved .json sessions.</div>';
      return;
    }
    // MD (fresh-menu item 2, PitchLog-MATCH-DAY-REPORT-v1.0 §4): each row
    // gains a Report button WHEN the engine is present — the K1 law: absent
    // engine → the row renders exactly as today (plain label + count + ✕).
    const matchDayAvailable = !!(window.MatchDayReport &&
      typeof window.MatchDayReport.buildMatchDay === 'function' &&
      typeof window.MatchDayReport.renderMatchDayReport === 'function');
    seasonMatchListEl.innerHTML = seasonMatches.map((m) => `
      <div class="season-match-row" data-id="${m.id}">
        <span class="season-match-label">${escapeHtml(seasonMatchLabel(m))}</span>
        <span class="season-match-count">${m.events.length} event${m.events.length === 1 ? '' : 's'}</span>
        ${matchDayAvailable ? '<button class="season-match-report" title="Match-day report">Report</button>' : ''}
        <button class="season-match-remove" title="Remove">✕</button>
      </div>
    `).join('');

    if (matchDayAvailable) {
      seasonMatchListEl.querySelectorAll('.season-match-report').forEach((btn) => {
        btn.addEventListener('click', () => {
          const row = btn.closest('.season-match-row');
          const id = Number(row.dataset.id);
          const m = seasonMatches.find((s) => s.id === id);
          if (m) runMatchDayReport(m); // scoping at the source: [m], never key-matching
        });
      });
    }

    seasonMatchListEl.querySelectorAll('.season-match-remove').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = btn.closest('.season-match-row');
        const id = Number(row.dataset.id);
        seasonMatches = seasonMatches.filter((m) => m.id !== id);
        renderSeasonMatchList();
        renderSeasonStats();
        renderSeasonShotMap();
        renderSeasonDataQuality();
      });
    });
  }

  // renderSeasonStats(): renders the Player & Season Data Engine output.
  // The engine is a pure consumer of the Analytics Engine; all core season
  // statistics are computed in src/player-season.js, never in this DOM code.
  // Recent Form (Phase C): the same PS output is consumed ONCE by the Recent
  // Form Engine (window.RecentFormEngine.computeRecentForm) and rendered as
  // an additional read-only section — no Recent Form figure is recalculated
  // here, and neither PS nor RF is ever mutated.
  function renderSeasonStats() {
    seasonRecentForm = null;
    seasonPSCache = null;
    if (seasonMatches.length === 0) {
      seasonStatsContentEl.innerHTML = '<div class="event-empty">Load one or more match sessions above to see combined totals.</div>';
      return;
    }
    if (!window.PlayerSeasonEngine || typeof window.PlayerSeasonEngine.computeSeason !== 'function') {
      seasonStatsContentEl.innerHTML = '<div class="event-empty">Season engine not loaded (src/player-season.js).</div>';
      return;
    }
    let PS;
    try {
      PS = window.PlayerSeasonEngine.computeSeason(seasonMatches);
    } catch (err) {
      seasonStatsContentEl.innerHTML = `<div class="event-empty">Season engine error: ${escapeHtml(String(err && err.message || err))}</div>`;
      return;
    }
    seasonPSCache = PS; // the opponent-scout strip shares this PS (read-only)
    let rfError = null;
    if (window.RecentFormEngine && typeof window.RecentFormEngine.computeRecentForm === 'function') {
      try {
        seasonRecentForm = window.RecentFormEngine.computeRecentForm(PS, {});
      } catch (err) {
        seasonRecentForm = null;
        rfError = err;
      }
    }
    seasonStatsContentEl.innerHTML = buildSeasonDataHtml(PS) + buildRecentFormSectionHtml(rfError);
    wireRecentFormPlayerSelect();
    renderRecentFormPlayerDetail();
    wirePlayerProfileLinks();
  }

  // buildSeasonDataHtml(PS): minimal verification UI for the Player & Season
  // Data Engine output (task Part 28 — deliberately NOT a full player
  // intelligence dashboard). Renders only; every statistic comes from the
  // engine. Column tags: [R] RECORDED (counted directly from tagged events),
  // [D] DERIVED (computed from recorded counts), [U] UNAVAILABLE (shown with
  // reason). A legend is printed with every table.
  function seasonQualityTag(q) {
    if (q === 'RELIABLE') return '<span class="sn-qual sn-qual-reliable">reliable</span>';
    if (q === 'MIXED') return '<span class="sn-qual sn-qual-mixed">mixed</span>';
    if (q === 'ESTIMATED') return '<span class="sn-qual sn-qual-estimated">estimated</span>';
    return '<span class="sn-qual sn-qual-unavailable">unavailable</span>';
  }

  function seasonNum(v) {
    return (v === null || v === undefined) ? '—' : String(v);
  }

  function seasonPct(env) {
    if (!env || env.value === null || env.value === undefined) return '—';
    return `${env.value}%`;
  }

  function buildSeasonDataHtml(PS) {
    const cov = PS.coverage;
    const T = PS.teamSeason;

    let html = '';

    // --- Coverage header (task Part 22) ---
    html += `
      <div class="sn-section-label">Season data — ${cov.uniqueMatches} match${cov.uniqueMatches === 1 ? '' : 'es'} (recorded)</div>
      <div class="sn-coverage">
        Matches in database: ${cov.sessionsLoaded} · Unique: ${cov.uniqueMatches} · Complete records: ${cov.completeMatchRecords} · Partial records: ${cov.partialMatchRecords}
        ${cov.duplicateSessionsExcluded > 0 ? ` · Duplicate sessions excluded: ${cov.duplicateSessionsExcluded}` : ''}
      </div>
      <div class="sn-legend">
        <span class="sn-legend-item"><b>[R]</b> RECORDED — counted directly from tagged events</span>
        <span class="sn-legend-item"><b>[D]</b> DERIVED — computed from recorded counts (ratios, averages, per-90, minutes)</span>
        <span class="sn-legend-item"><b>[U]/—</b> UNAVAILABLE — insufficient data (reason shown)</span>
      </div>
    `;

    // --- TEAM SEASON DATA ---
    const gk = (n) => seasonNum(n);
    html += `
      <div class="sn-section-label">Team season data</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Matches [R]</th><th>W</th><th>D</th><th>L</th><th>Goals for [R]</th><th>Goals against [R]</th><th>No result</th><th>Result flagged (X1)</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>${T.matches}</td><td>${T.wins}</td><td>${T.draws}</td><td>${T.losses}</td>
            <td>${gk(T.goalsFor)}</td><td>${gk(T.goalsAgainst)}</td>
            <td>${gk(T.noResultMatches)}</td><td>${gk(T.resultFlaggedMatches)}</td>
          </tr>
        </tbody>
      </table>
      </div>
      <div class="sn-note">Match result (W/D/L) comes from the final score (manual entry when set, otherwise the attributed goal chain); score-state buckets below use each event's recorded score BEFORE the event. ${T.resultFlaggedMatches > 0 ? 'Some results are flagged: manual score disagrees with the goal chain (X1 MISMATCH) — shown, never silently resolved.' : ''}</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Tagged event totals [R]</th><th>Us</th><th>Opponent</th></tr>
        </thead>
        <tbody>
          ${[
            ['Events', T.totals.our.events, T.totals.opponent.events],
            ['Goals', T.totals.our.goals, T.totals.opponent.goals],
            ['Shots', T.totals.our.shots, T.totals.opponent.shots],
            ['Shots on target', T.totals.our.shotsOnTarget, T.totals.opponent.shotsOnTarget],
            ['Chances', T.totals.our.chances, T.totals.opponent.chances],
            ['Passes', T.totals.our.passes, T.totals.opponent.passes],
            ['Successful passes', T.totals.our.successfulPasses, T.totals.opponent.successfulPasses],
            ['Presses', T.totals.our.presses, T.totals.opponent.presses],
            ['Press wins', T.totals.our.pressWins, T.totals.opponent.pressWins],
            ['Recoveries', T.totals.our.recoveries, T.totals.opponent.recoveries],
            ['Interceptions', T.totals.our.interceptions, T.totals.opponent.interceptions],
            ['Turnovers', T.totals.our.turnovers, T.totals.opponent.turnovers],
            ['Duels', T.totals.our.duels, T.totals.opponent.duels],
            ['Fouls', T.totals.our.fouls, T.totals.opponent.fouls]
          ].map((row) => `<tr><td>${row[0]}</td><td>${gk(row[1])}</td><td>${gk(row[2])}</td></tr>`).join('')}
          <tr class="sn-row-derived"><td>Average per match [D]</td><td>${gk(T.averagesPerMatch.our.events)} events · ${gk(T.averagesPerMatch.our.goals)} goals</td><td>${gk(T.averagesPerMatch.opponent.events)} events · ${gk(T.averagesPerMatch.opponent.goals)} goals</td></tr>
          <tr class="sn-row-derived"><td>Pass success (pooled) [D]</td><td>${seasonPct(T.percentages.our.passSuccess)}</td><td>${seasonPct(T.percentages.opponent.passSuccess)}</td></tr>
          <tr class="sn-row-derived"><td>Press win ratio (pooled) [D]</td><td>${seasonPct(T.percentages.our.pressWinRatio)}</td><td>${seasonPct(T.percentages.opponent.pressWinRatio)}</td></tr>
          <tr class="sn-row-derived"><td>Tagged possession seconds [R]</td><td>${gk(Math.round(T.possession.ourSecondsExact * 10) / 10)}s (${T.possession.ourIntervals} intervals)</td><td>${gk(Math.round(T.possession.opponentSecondsExact * 10) / 10)}s (${T.possession.opponentIntervals} intervals)</td></tr>
          <tr class="sn-row-derived"><td>Tagged Possession Share — season [D]</td><td colspan="2">${T.possession.share && T.possession.share.value !== null && T.possession.share.value !== undefined ? `${T.possession.share.value}%` : '— (insufficient tagged possession data)'}</td></tr>
        </tbody>
      </table>
      </div>
      <div class="sn-note">${escapeHtml(T.possession.basis)}.</div>
      <div class="sn-note">Located tagged events [R]: Us ${T.spatial.located.our} located / ${T.spatial.unlocated.our} unlocated · Opponent ${T.spatial.located.opponent} located / ${T.spatial.unlocated.opponent} unlocated. ${escapeHtml(T.spatial.note)}.</div>
    `;

    // --- PLAYER SEASON DATA ---
    html += `
      <div class="sn-section-label">Player season data (tagged events)</div>
      <div class="sn-table-scroll sn-player-scroll">
      <table class="sn-table">
        <thead>
          <tr>
            <th>Player</th><th>Apps [R]</th><th>Starts [R]</th><th>Sub apps [R]</th><th>Unused [R]</th>
            <th>Minutes [D]</th><th>Minutes quality</th>
            <th>Goals [R]</th><th>Shots [R]</th><th>SoT [R]</th><th>Chances [R]</th><th>Key P [R]</th>
            <th>Passes [R]</th><th>Pass% [D]</th><th>Rec [R]</th><th>Int [R]</th><th>Press [R]</th><th>Press W [R]</th>
            <th>TO [R]</th><th>Rec/90 [D]</th><th>TO/90 [D]</th><th>Press W/90 [D]</th><th>Goals/90 [D]</th>
          </tr>
        </thead>
        <tbody>
    `;

    if (PS.playerOrder.length === 0) {
      html += '<tr><td colspan="24" class="sn-empty">No player records.</td></tr>';
    }
    PS.playerOrder.forEach((pid) => {
      const p = PS.players[pid];
      const mins = p.appearances > 0 || p.minutes.quality !== 'UNAVAILABLE'
        ? `${seasonNum(p.minutes.reliableMinutes + p.minutes.estimatedMinutes > 0 ? p.minutes.reliableMinutes + p.minutes.estimatedMinutes : null)}`
        : '—';
      const per90 = (k) => {
        const m = p.per90.metrics[k];
        if (!m || m.value === null) return '—';
        return String(m.value);
      };
      const nameLabel = escapeHtml(p.name) + (p.number ? ` (${escapeHtml(p.number)})` : '');
      // Player profile (fresh-menu item 1): with the engine present, the
      // name cell becomes the profile button (the K1 law — absent engine
      // renders the plain text, no dead click).
      const nameCell = playerProfileAvailable()
        ? `<button class="sn-player-link" data-player-id="${escapeHtml(p.playerId)}" title="Open this player's season profile">${nameLabel}</button>`
        : nameLabel;
      html += `
        <tr${p.dataQuality.status !== 'VALID' ? ' class="sn-row-partial"' : ''}>
          <td title="${escapeHtml(p.playerId)}${p.nameVariants.length > 1 ? ' · name varies between matches (flagged)' : ''}">${nameCell}</td>
          <td>${p.appearances}</td><td>${p.starts}</td><td>${p.substituteAppearances}</td><td>${p.unusedSubstitutions}</td>
          <td>${mins}</td><td>${seasonQualityTag(p.minutes.quality)}</td>
          <td>${p.totals.goals}</td><td>${p.totals.shots}</td><td>${p.totals.shotsOnTarget}</td><td>${p.totals.chances}</td><td>${p.totals.keyPasses}</td>
          <td>${p.totals.passes}</td><td>${seasonPct(p.percentages.passSuccess)}</td>
          <td>${p.totals.recoveries}</td><td>${p.totals.interceptions}</td><td>${p.totals.presses}</td><td>${p.totals.pressWins}</td>
          <td>${p.totals.turnovers}</td>
          <td>${per90('recoveries')}</td><td>${per90('turnovers')}</td><td>${per90('pressWins')}</td><td>${per90('goals')}</td>
        </tr>
      `;
    });
    html += `
        </tbody>
      </table>
      </div>
      <div class="sn-note">Minutes are ${escapeHtml(p0minutesBasis(PS))}</div>
      <div class="sn-note">Per-90 values [D] use reliable minutes only; totals and denominator cover the same matches (per-90 is null when no reliable minutes exist). Unused = squad-listed, never started, never substituted on — PitchLog has no bench list, so unused counts may include players outside the matchday squad. Unused substitutes are not appearances.</div>
    `;

    // --- Data quality / gates (task Part 23) ---
    const G = PS.gates;
    const gateLines = [];
    if (G.PSD_X1_duplicates.length) {
      gateLines.push(`Duplicate / identity warnings: ${G.PSD_X1_duplicates.length} (same saved match loaded more than once is excluded from totals; look-alike matches are flagged, never merged)`);
    }
    if (G.PSD_X2_startingXI.length) {
      gateLines.push(`Starting XI missing or incomplete: ${G.PSD_X2_startingXI.length} match(es) — participation "unknown" for non-starters; unused-substitute evidence degraded`);
    }
    if (G.PSD_X3_ftMarker.length) {
      gateLines.push(`No full-time marker: ${G.PSD_X3_ftMarker.length} match(es) — minutes fall back to last-known evidence (ESTIMATED, never per-90)`);
    }
    if (G.PSD_X7_x1Mismatch.length) {
      gateLines.push(`Score-chain inconsistency (X1 MISMATCH): ${G.PSD_X7_x1Mismatch.length} match(es) — result flagged; score-state partitions suppressed for those matches`);
    }
    if (G.PSD_X8_emptyMetadata.length) {
      gateLines.push(`Missing date/opponent metadata: ${G.PSD_X8_emptyMetadata.length} match(es)`);
    }
    if (G.PSD_X6_subAttributionNoise.length) {
      gateLines.push(`Substitution attribution noise: ${G.PSD_X6_subAttributionNoise.length} match(es) (opponent-team subs referencing our players, un-timed or duplicate sub markers)`);
    }
    if (PS.identityAudit.drift.length) {
      gateLines.push(`Player name drift: ${PS.identityAudit.drift.length} player(s) — same playerId with different names across matches (kept as ONE identity; flagged for review)`);
    }
    if (PS.identityAudit.possibleDuplicates.length) {
      gateLines.push(`Possible duplicate persons: ${PS.identityAudit.possibleDuplicates.length} name(s) shared by different playerIds (never merged)`);
    }

    html += `
      <div class="sn-section-label">Data quality</div>
      <div class="sn-gates">
        ${gateLines.length ? gateLines.map((l) => `<div class="sn-gate-line">⚠ ${escapeHtml(l)}</div>`).join('') : '<div class="sn-gate-ok">No data-quality warnings for the loaded matches.</div>'}
        <div class="sn-gate-summary">Minutes quality across player-match records: reliable ${PS.coverage.minutesReliableRecords} · estimated ${PS.coverage.minutesEstimatedRecords} · unavailable ${PS.coverage.minutesUnavailableRecords}${PS.coverage.gameStateSuppressedMatches > 0 ? ` · score-state suppressed matches: ${PS.coverage.gameStateSuppressedMatches}` : ''}</div>
      </div>
      <div class="sn-footer">
        Player &amp; Season Data Engine ${escapeHtml(PS.engine.version)} · spec ${escapeHtml(PS.spec)} · Analytics Engine ${escapeHtml(PS.engine.analyticsEngineVersion || '')} · deterministic — recomputing the same matches yields identical output.
      </div>
    `;

    return html;
  }

  function p0minutesBasis(PS) {
    return (PS.protocol && PS.protocol.minutesStandards && PS.protocol.minutesStandards.basis) || 'gated estimates from recorded participation boundaries; never official minutes.';
  }

  // ---------- Recent Form UI (Phase C — read-only engine output) ----------
  //
  // Minimal read-only integration of the Recent Form Engine V1
  // (src/recent-form.js → window.RecentFormEngine). The engine entry point
  // is invoked exactly once per season render inside renderSeasonStats()
  // above; every figure below comes from that engine output (RF object).
  // This block NEVER reads raw sessions or events, NEVER recomputes totals,
  // pooled percentages, per-90 values, differences or tolerances, and NEVER
  // mutates PS or RF. Null engine values are rendered as neutral labels (—,
  // or "N/A — insufficient reliable minutes" for per-90), never as zero.
  //
  // Terminology and presentation follow the engine/spec exactly:
  //   Recent Form · Recent Activity · Last 3 / Last 5 / Last 10 ·
  //   Season Baseline · Baseline Excluding Recent Window · Observed Change ·
  //   Difference · HIGHER / LOWER / WITHIN-TOLERANCE / INCONCLUSIVE ·
  //   Observed Variability · Sample Size · Reliable minutes.
  // No form scores, ratings, momentum or causal language — classifications
  // describe numbers, never players.

  let seasonRecentForm = null;   // latest Recent Form engine output (read-only)
  let rfSelectedPlayerId = null; // player selected for the Recent Form detail

  const RF_METRIC_LABELS = {
    events: 'Events', goals: 'Goals', shots: 'Shots', shotsOnTarget: 'Shots on target',
    chances: 'Chances', keyPasses: 'Key passes', crosses: 'Crosses', corners: 'Corners',
    passes: 'Passes', successfulPasses: 'Successful passes', unsuccessfulPasses: 'Unsuccessful passes',
    passesUnknownOutcome: 'Passes with unknown outcome', presses: 'Presses', pressWins: 'Press wins',
    interceptions: 'Interceptions', recoveries: 'Recoveries', turnovers: 'Turnovers',
    duels: 'Duels', fouls: 'Fouls', yellowCards: 'Yellow cards', redCards: 'Red cards',
    substitutions: 'Substitutions',
    positiveEvents: 'Positive events', negativeEvents: 'Negative events', neutralEvents: 'Neutral events',
    transitionsPositive: 'Positive transitions', transitionsNegative: 'Negative transitions',
    positiveTransitions: 'Positive transitions', negativeTransitions: 'Negative transitions',
    goalsFor: 'Goals for', goalsAgainst: 'Goals against',
    passSuccess: 'Pass success (pooled)', pressWinRatio: 'Press win ratio (pooled)', locatedShare: 'Located share'
  };

  // Display subsets (presentation choice only — every value is engine output).
  const RF_UI_COUNT_KEYS = [
    'events', 'goals', 'shots', 'shotsOnTarget', 'chances', 'keyPasses', 'crosses',
    'passes', 'successfulPasses', 'unsuccessfulPasses', 'presses', 'pressWins',
    'interceptions', 'recoveries', 'turnovers', 'duels', 'fouls', 'yellowCards', 'redCards'
  ];
  const RF_UI_PER90_KEYS = [
    'events', 'goals', 'shots', 'shotsOnTarget', 'chances', 'keyPasses', 'crosses',
    'passes', 'presses', 'pressWins', 'interceptions', 'recoveries', 'turnovers',
    'duels', 'fouls'
  ];
  const RF_UI_AVG_KEYS = ['events', 'goals', 'passes', 'recoveries', 'turnovers'];
  const RF_UI_TEAM_KEYS = [
    'events', 'goals', 'shots', 'shotsOnTarget', 'chances', 'crosses', 'corners',
    'passes', 'successfulPasses', 'unsuccessfulPasses', 'presses', 'pressWins',
    'interceptions', 'recoveries', 'turnovers', 'duels', 'fouls', 'yellowCards', 'redCards'
  ];
  const RF_UI_WW_KEYS = [
    'goalsFor', 'goalsAgainst', 'events', 'goals', 'shots', 'shotsOnTarget', 'chances',
    'passes', 'successfulPasses', 'presses', 'pressWins', 'interceptions', 'recoveries',
    'turnovers', 'duels', 'fouls'
  ];
  const RF_PERIODS = ['1H', '2H', 'ET1', 'ET2', 'Non-play', 'Unknown'];
  const RF_SCORE_STATES = ['WINNING', 'DRAW', 'LOSING'];
  const RF_THIRDS = ['Defensive third', 'Middle third', 'Attacking third'];

  // ---- null-safe formatters (engine values only; null is never 0) ----------

  function rfNum(v) {
    return (v === null || v === undefined) ? '—' : String(v);
  }

  function rfMinutesFromSeconds(sec) {
    if (sec === null || sec === undefined) return '—';
    return String(Math.round(sec / 60));
  }

  function rfPctEnv(env) {
    if (!env || env.value === null || env.value === undefined) return '—';
    return `${env.value}% (${rfNum(env.num)}/${rfNum(env.den)})`;
  }

  function rfPer90Cell(m) {
    if (!m || m.value === null || m.value === undefined) {
      return '<span class="rf-na">N/A — insufficient reliable minutes</span>';
    }
    return String(m.value);
  }

  function rfDiffCell(c) {
    if (!c || c.absoluteDifference === null || c.absoluteDifference === undefined) return '—';
    const d = c.absoluteDifference;
    return (d > 0 ? '+' : '') + String(d);
  }

  function rfPctDiffCell(c) {
    if (!c || c.percentageDifference === null || c.percentageDifference === undefined) return '—';
    return (c.percentageDifference > 0 ? '+' : '') + String(c.percentageDifference) + '%';
  }

  function rfClassCell(c) {
    if (!c || c.classification === null || c.classification === undefined) return '—';
    const cls = `<span class="rf-class">${escapeHtml(String(c.classification))}</span>`;
    return c.reason ? `${cls} <span class="rf-reason">(${escapeHtml(String(c.reason))})</span>` : cls;
  }

  function rfTolCell(c) {
    if (!c || c.tolerance === null || c.tolerance === undefined) return '—';
    const suffix = c.toleranceRule === 'FIXED_5PP' ? ' pp' : '';
    return '±' + String(c.tolerance) + suffix;
  }

  function rfSampleCell(c) {
    if (!c) return '—';
    return `${rfNum(c.recentSample)} / ${rfNum(c.baselineSample)}`;
  }

  function rfWindowKeys(RF) {
    const w = (RF.input && RF.input.optionsEcho && RF.input.optionsEcho.windows) || [3, 5, 10];
    return w.map((n) => String(n));
  }

  function rfWindowLabel(n) {
    return `Last ${n}`;
  }

  function rfSelectedPlayerIdOf(RF) {
    if (rfSelectedPlayerId && RF.playerOrder.indexOf(rfSelectedPlayerId) !== -1) return rfSelectedPlayerId;
    return RF.playerOrder[0] || null;
  }

  function rfReasonCounts(list) {
    const counts = {};
    (list || []).forEach((e) => {
      const r = (e && e.reason) || 'UNKNOWN';
      counts[r] = (counts[r] || 0) + 1;
    });
    return Object.keys(counts).sort().map((r) => `${r}${counts[r] > 1 ? ' ×' + counts[r] : ''}`).join(', ');
  }

  function rfExcludedRecordsSummary(win) {
    const s = rfReasonCounts(win.excludedRecords);
    return s || '—';
  }

  function rfExcludedMatchesSummary(win) {
    const s = rfReasonCounts(win.excludedMatches);
    return s || '—';
  }

  // ---- comparison row builders (engine comparison objects only) ------------

  function rfComparisonRow(label, c, kind) {
    let recentCell;
    let baselineCell;
    if (kind === 'pct') {
      recentCell = (c.recentValue === null || c.recentValue === undefined)
        ? '—' : `${c.recentValue}% (${rfNum(c.recentNum)}/${rfNum(c.recentDen)})`;
      baselineCell = (c.baselineValue === null || c.baselineValue === undefined)
        ? '—' : `${c.baselineValue}% (${rfNum(c.baselineNum)}/${rfNum(c.baselineDen)})`;
    } else if (kind === 'per90') {
      recentCell = (c.recentValue === null || c.recentValue === undefined)
        ? '<span class="rf-na">N/A — insufficient reliable minutes</span>' : String(c.recentValue);
      baselineCell = rfNum(c.baselineValue);
    } else {
      recentCell = rfNum(c.recentValue);
      baselineCell = rfNum(c.baselineValue);
    }
    return `<tr><td>${label}</td><td>${recentCell}</td><td>${baselineCell}</td><td>${rfDiffCell(c)}</td><td>${rfPctDiffCell(c)}</td><td>${rfClassCell(c)}</td><td>${rfSampleCell(c)}</td><td>${rfTolCell(c)}</td></tr>`;
  }

  function rfComparisonRows(compSet) {
    let rows = '';
    RF_UI_COUNT_KEYS.forEach((k) => { rows += rfComparisonRow(RF_METRIC_LABELS[k] || k, compSet.counts[k], 'count'); });
    ['passSuccess', 'pressWinRatio', 'locatedShare'].forEach((k) => { rows += rfComparisonRow(RF_METRIC_LABELS[k], compSet.percentages[k], 'pct'); });
    RF_UI_PER90_KEYS.forEach((k) => { rows += rfComparisonRow((RF_METRIC_LABELS[k] || k) + '/90', compSet.per90[k], 'per90'); });
    return rows;
  }

  function rfComparisonTable(compSet) {
    return `
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Metric</th><th>Recent</th><th>Baseline</th><th>Difference</th><th>% Difference</th><th>Classification</th><th>Sample Size (recent / baseline)</th><th>Tolerance</th></tr>
        </thead>
        <tbody>${compSet ? rfComparisonRows(compSet) : '<tr><td colspan="8" class="sn-empty">No comparison data.</td></tr>'}</tbody>
      </table>
      </div>
    `;
  }

  // ---- section skeleton -----------------------------------------------------

  function buildRecentFormSectionHtml(rfError) {
    let html = '';
    if (rfError) {
      return `
        <div id="rfSection" class="rf-section">
          <div class="sn-section-label">Recent Form</div>
          <div class="sn-note">Recent Form engine error: ${escapeHtml(String((rfError && rfError.message) || rfError))}</div>
        </div>`;
    }
    if (!window.RecentFormEngine || typeof window.RecentFormEngine.computeRecentForm !== 'function') {
      return `
        <div id="rfSection" class="rf-section">
          <div class="sn-section-label">Recent Form</div>
          <div class="sn-note">Recent Form engine not loaded (src/recent-form.js).</div>
        </div>`;
    }
    const RF = seasonRecentForm;
    if (!RF) {
      return `
        <div id="rfSection" class="rf-section">
          <div class="sn-section-label">Recent Form</div>
          <div class="sn-note">Recent Form engine output unavailable for the loaded matches.</div>
        </div>`;
    }
    const wk = rfWindowKeys(RF);
    const sel = rfSelectedPlayerIdOf(RF);

    html += `
      <div id="rfSection" class="rf-section">
      <div class="sn-section-label">Recent Form — recent activity windows</div>
      <div class="sn-note">Descriptive windows over each player's most recent appearances and the team's most recent completed matches. All figures come from the Recent Form engine output (read-only); windows use actual appearances and are never padded. Column tags: [R] recorded · [D] derived.</div>
      <div class="sn-coverage">Recent Form input: ${RF.input.orderedMatchCount} ordered match(es) · ${RF.input.completedMatchCount} completed · windows ${wk.join(' / ')} · selected window ${RF.input.selectedWindow}</div>
    `;

    if (!RF.playerOrder.length) {
      html += `<div class="sn-note">No player records — load matches with tagged player events to see player Recent Form.</div>`;
    } else {
      html += `
        <div class="rf-player-picker">
          <label for="rfPlayerSelect">Player</label>
          <select id="rfPlayerSelect" class="rf-player-select">
            ${RF.playerOrder.map((pid) => {
              const p = RF.players[pid];
              const label = escapeHtml(p.name) + (p.number ? ` (${escapeHtml(p.number)})` : '');
              return `<option value="${escapeHtml(pid)}"${pid === sel ? ' selected' : ''}>${label}</option>`;
            }).join('')}
          </select>
        </div>
        <div id="rfPlayerDetail"></div>
      `;
    }

    html += buildRecentFormTeamHtml(RF);
    html += buildRecentFormDqHtml(RF);
    html += `
      <div class="sn-footer">
        Recent Form Engine ${escapeHtml(RF.engine.version)} · spec ${escapeHtml(RF.engine.spec)} · consumes Player &amp; Season Data Engine ${escapeHtml(rfNum(RF.engine.psEngineVersion))} output · deterministic — this view renders engine output only; no figures are recalculated here.
      </div>
      </div>
    `;
    return html;
  }

  function wireRecentFormPlayerSelect() {
    const sel = seasonStatsContentEl.querySelector('#rfPlayerSelect');
    if (!sel) return;
    sel.addEventListener('change', () => {
      rfSelectedPlayerId = sel.value || null;
      renderRecentFormPlayerDetail();
    });
  }

  function renderRecentFormPlayerDetail() {
    const RF = seasonRecentForm;
    const el = seasonStatsContentEl.querySelector('#rfPlayerDetail');
    if (!RF || !el) return;
    const pid = rfSelectedPlayerIdOf(RF);
    if (!pid || !RF.players[pid]) {
      el.innerHTML = '<div class="sn-note">No player records.</div>';
      return;
    }
    el.innerHTML = buildRecentFormPlayerDetailHtml(RF, RF.players[pid]);
  }

  // ---- player detail (selected player; engine output verbatim) -------------

  function buildRecentFormPlayerDetailHtml(RF, PRF) {
    const wk = rfWindowKeys(RF);
    const selWin = String(RF.input.selectedWindow);
    const nameLabel = escapeHtml(PRF.name) + (PRF.number ? ` (${escapeHtml(PRF.number)})` : '');

    let html = `
      <div class="rf-note">Player: <b>${nameLabel}</b> — appearances in season: ${rfNum(PRF.appearancesTotal)} · match records in season: ${rfNum(PRF.recordsInSeason)} · data quality: ${escapeHtml(String(PRF.dataQuality.status))}${PRF.dataQuality.flags.length ? ' (' + PRF.dataQuality.flags.map(escapeHtml).join(', ') + ')' : ''}${PRF.dataQuality.unresolvedPlayerMatches ? ' · unresolved player-match references: ' + rfNum(PRF.dataQuality.unresolvedPlayerMatches) : ''}</div>
    `;

    // A. window sample sizes
    html += `
      <div class="rf-block-label">Window sample sizes</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Window</th><th>Sample Size (appearances)</th><th>Available appearances</th><th>Excluded records in window (reasons)</th></tr>
        </thead>
        <tbody>
          ${wk.map((n) => {
            const w = PRF.windows[n];
            const sample = w.included < w.requested ? `${w.included} of ${w.requested} requested` : String(w.included);
            return `<tr><td>${rfWindowLabel(n)}</td><td>${sample}</td><td>${rfNum(w.available)}</td><td>${rfExcludedRecordsSummary(w)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
      </div>
      <div class="sn-note">Windows slice the season's deterministic match order and are never padded — the true Sample Size is always shown. Excluded records are non-appearance player records (e.g. UNUSED_SUB) from the first window match onward.</div>
    `;

    // B + C. Recent Activity totals and per-appearance averages
    html += `
      <div class="rf-block-label">Recent Activity — tagged totals per window [R]</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Metric</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${RF_UI_COUNT_KEYS.map((k) => `<tr><td>${RF_METRIC_LABELS[k] || k}</td>${wk.map((n) => `<td>${rfNum(PRF.windows[n].totals[k])}</td>`).join('')}</tr>`).join('')}
          ${RF_UI_AVG_KEYS.map((k) => `<tr class="sn-row-derived"><td>${RF_METRIC_LABELS[k] || k} per appearance [D]</td>${wk.map((n) => `<td>${rfNum(PRF.windows[n].averagesPerAppearance[k])}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
      </div>
    `;

    // D. pooled percentages (engine value/num/den; never averaged in the UI)
    html += `
      <div class="rf-block-label">Pooled percentages [D]</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Percentage</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          <tr><td>Pass success (pooled)</td>${wk.map((n) => `<td>${rfPctEnv(PRF.windows[n].percentages.passSuccess)}</td>`).join('')}</tr>
          <tr><td>Press win ratio (pooled)</td>${wk.map((n) => `<td>${rfPctEnv(PRF.windows[n].percentages.pressWinRatio)}</td>`).join('')}</tr>
          <tr><td>Located share</td>${wk.map((n) => `<td>${rfPctEnv(PRF.windows[n].percentages.locatedShare)}</td>`).join('')}</tr>
        </tbody>
      </table>
      </div>
      <div class="sn-note">Pooled percentages sum the numerator and denominator across the window's appearances first (num/den shown); match percentages are never averaged.</div>
    `;

    // E. per-90 metrics with reliability disclosure (task Part 6)
    html += `
      <div class="rf-block-label">Per-90 metrics [D]</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Metric</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${RF_UI_PER90_KEYS.map((k) => `<tr><td>${(RF_METRIC_LABELS[k] || k)}/90</td>${wk.map((n) => `<td>${rfPer90Cell(PRF.windows[n].per90.metrics[k])}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
      </div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Per-90 reliability</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          <tr><td>Appearances in window</td>${wk.map((n) => `<td>${rfNum(PRF.windows[n].per90.appearancesInWindow)}</td>`).join('')}</tr>
          <tr><td>Appearances included in per-90</td>${wk.map((n) => `<td>${rfNum(PRF.windows[n].per90.appearancesIncludedInPer90)} of ${rfNum(PRF.windows[n].per90.appearancesInWindow)}</td>`).join('')}</tr>
          <tr><td>Reliable minutes</td>${wk.map((n) => `<td>${rfMinutesFromSeconds(PRF.windows[n].per90.reliableSeconds)} min (${rfNum(PRF.windows[n].per90.reliableSeconds)} s)</td>`).join('')}</tr>
          <tr><td>Minutes quality</td>${wk.map((n) => `<td>${seasonQualityTag(PRF.windows[n].per90.minutesQuality)}</td>`).join('')}</tr>
        </tbody>
      </table>
      </div>
      <div class="sn-note">${escapeHtml(String((PRF.windows[wk[0]] && PRF.windows[wk[0]].per90.basis) || 'Per-90 values use reliable minutes only; matches with estimated or unavailable minutes are excluded and reported.'))} A null per-90 value is shown as "N/A — insufficient reliable minutes", never as zero.</div>
    `;

    // F. period information
    html += `
      <div class="rf-block-label">Period information [R]</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Events per period</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${RF_PERIODS.map((p) => `<tr><td>${p}</td>${wk.map((n) => `<td>${rfNum((PRF.windows[n].periods[p] || {}).events)}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
      </div>
    `;

    // G. game-state information (suppression surfaced, never hidden)
    html += `<div class="rf-block-label">Game state [R]</div>`;
    const gsAllSuppressed = wk.every((n) => PRF.windows[n].gameState === null);
    if (gsAllSuppressed) {
      html += `<div class="sn-note">Game-state detail is unavailable — score-state partitions were suppressed for every appearance in every window (score-chain inconsistency, X1 MISMATCH).</div>`;
    } else {
      html += `
        <div class="sn-table-scroll">
        <table class="sn-table">
          <thead>
            <tr><th>Events per score state</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${RF_SCORE_STATES.map((s) => `<tr><td>${s}</td>${wk.map((n) => {
              const gs = PRF.windows[n].gameState;
              return `<td>${gs ? rfNum(gs[s].events) : '—'}</td>`;
            }).join('')}</tr>`).join('')}
          </tbody>
        </table>
        </div>
      `;
    }
    const gsSuppressedCounts = wk.filter((n) => (PRF.windows[n].gameStateSuppressedMatches || 0) > 0);
    if (gsSuppressedCounts.length) {
      html += `<div class="sn-note">Game state suppressed in some appearances (X1 MISMATCH — score-state partitions suppressed for those matches): ${gsSuppressedCounts.map((n) => `${rfWindowLabel(n)}: ${rfNum(PRF.windows[n].gameStateSuppressedMatches)}`).join(' · ')}.</div>`;
    }
    html += `<div class="sn-note">Score state uses each event's recorded score BEFORE the event (WINNING / DRAW / LOSING).</div>`;

    // H. spatial information
    html += `
      <div class="rf-block-label">Spatial — located tagged events [R]</div>
      <div class="sn-note">${wk.map((n) => {
        const sp = PRF.windows[n].spatial;
        return `${rfWindowLabel(n)}: ${rfNum(sp.located)} located / ${rfNum(sp.unlocated)} unlocated`;
      }).join(' · ')}.</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Located events per third</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${RF_THIRDS.map((t) => `<tr><td>${t}</td>${wk.map((n) => `<td>${rfNum(PRF.windows[n].spatial.thirds[t])}</td>`).join('')}</tr>`).join('')}
        </tbody>
      </table>
      </div>
    `;

    // J + K. Observed Change — comparisons for the selected window
    const cmpA = PRF.comparisons[selWin] && PRF.comparisons[selWin].vsBaselineA;
    html += `
      <div class="rf-block-label">Observed Change — ${rfWindowLabel(selWin)} vs Season Baseline [D]</div>
      <div class="sn-note">Season Baseline = the full-season record for this player. Differences, percentage differences, tolerances and classifications come from the engine; classifications (HIGHER / LOWER / WITHIN-TOLERANCE / INCONCLUSIVE) describe numbers, never players. Boundary is INCLUSIVE.</div>
      ${rfComparisonTable(cmpA)}
    `;

    html += `<div class="rf-block-label">Observed Change — ${rfWindowLabel(selWin)} vs Baseline Excluding Recent Window [D]</div>`;
    const cmpB = PRF.comparisons[selWin] && PRF.comparisons[selWin].vsBaselineB;
    if (!cmpB) {
      html += `<div class="sn-note">Baseline Excluding Recent Window is provided only for the selected window (Last ${RF.input.selectedWindow}).</div>`;
    } else {
      const probe = cmpB.counts.events || {};
      const suppression = (probe.reason === 'WHOLE_SEASON_IN_WINDOW' || probe.reason === 'NO_DATA') ? probe.reason : null;
      if (suppression === 'WHOLE_SEASON_IN_WINDOW') {
        html += `<div class="rf-suppressed">Baseline Excluding Recent Window: unavailable — WHOLE_SEASON_IN_WINDOW. The selected window covers the entire season, so no records remain outside it; the unavailable baseline is never replaced with a fabricated value. Every comparison returns INCONCLUSIVE.</div>`;
      } else if (suppression === 'NO_DATA') {
        html += `<div class="rf-suppressed">Baseline Excluding Recent Window: unavailable — NO_DATA (no player records outside the window). The unavailable baseline is never replaced with a fabricated value.</div>`;
      } else {
        html += `<div class="sn-note">Baseline Excluding Recent Window = the season with the selected window's matches removed (window + baseline reconciles to the season for additive metrics).</div>`;
      }
      html += rfComparisonTable(cmpB);
    }

    // L. Recent 5 vs Previous 5 (task Part 10)
    const r5p5 = PRF.recentVsPrevious5;
    html += `<div class="rf-block-label">Recent 5 vs Previous 5 [D]</div>`;
    if (r5p5.eligibility === 'COMPARISON' && r5p5.comparisons) {
      html += `
        <div class="sn-note">Eligibility: ${escapeHtml(String(r5p5.eligibility))} — Sample Size: Recent 5 = ${rfNum(r5p5.recent5 && r5p5.recent5.included)} appearances · Previous 5 = ${rfNum(r5p5.previous5 && r5p5.previous5.included)} appearances.</div>
        <div class="sn-table-scroll">
        <table class="sn-table">
          <thead>
            <tr><th>Metric</th><th>Recent 5</th><th>Previous 5</th><th>Difference</th><th>% Difference</th><th>Classification</th><th>Sample Size (recent / previous)</th><th>Tolerance</th></tr>
          </thead>
          <tbody>${rfComparisonRows(r5p5.comparisons)}</tbody>
        </table>
        </div>
      `;
    } else {
      html += `<div class="sn-note">INCONCLUSIVE — ${escapeHtml(String(r5p5.reason))}. Sample size: ${rfNum(r5p5.appearancesTotal)} appearances recorded — at least 10 valid appearances are required for the Recent 5 vs Previous 5 comparison. Previous 5 is not fabricated; the Recent 5 activity itself is shown in the window tables above.</div>`;
    }

    // M. Observed Variability (min / max / range / mean / median only)
    html += `
      <div class="rf-block-label">Observed Variability — ${rfWindowLabel(selWin)} [D]</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Metric</th><th>Min</th><th>Max</th><th>Range</th><th>Mean</th><th>Median</th><th>Sample Size (matches)</th></tr>
        </thead>
        <tbody>
          ${RF_UI_COUNT_KEYS.map((k) => {
            const v = PRF.variability[selWin][k];
            return `<tr><td>${RF_METRIC_LABELS[k] || k}</td><td>${rfNum(v.min)}</td><td>${rfNum(v.max)}</td><td>${rfNum(v.range)}</td><td>${rfNum(v.mean)}</td><td>${rfNum(v.median)}</td><td>${rfNum(v.matches)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
      </div>
      <div class="sn-note">Observed Variability lists min / max / range / mean / median only, over the appearances in the selected window.</div>
    `;

    // N. With / Without (observational; task Part 11)
    const ww = PRF.withWithout;
    html += `
      <div class="rf-block-label">With / Without — team record by tagged participation (observational) [D]</div>
      <div class="sn-note">WITH: ${rfNum(ww.with.matches)} completed matches (${rfNum(ww.with.wins)}W ${rfNum(ww.with.draws)}D ${rfNum(ww.with.losses)}L · goals for ${rfNum(ww.with.goalsFor)} · goals against ${rfNum(ww.with.goalsAgainst)}) · WITHOUT: ${rfNum(ww.without.matches)} completed matches (${rfNum(ww.without.wins)}W ${rfNum(ww.without.draws)}D ${rfNum(ww.without.losses)}L · goals for ${rfNum(ww.without.goalsFor)} · goals against ${rfNum(ww.without.goalsAgainst)})${ww.unresolved ? ' · UNRESOLVED participation matches: ' + rfNum(ww.unresolved) : ''}</div>
    `;
    if (ww.status === 'COMPARISON' && ww.comparisons) {
      html += `
        <div class="sn-note">Comparison basis: ${escapeHtml(String(ww.comparisonBasis))} — per-match averages for the WITH and WITHOUT groups (at least 3 completed matches required in both groups).</div>
        <div class="sn-table-scroll">
        <table class="sn-table">
          <thead>
            <tr><th>Team metric</th><th>WITH (per match)</th><th>WITHOUT (per match)</th><th>Difference</th><th>Classification</th><th>Tolerance</th></tr>
          </thead>
          <tbody>
            ${RF_UI_WW_KEYS.map((k) => {
              const c = ww.comparisons[k];
              if (!c) return '';
              return `<tr><td>${RF_METRIC_LABELS[k] || k}</td><td>${rfNum(c.withValue)}</td><td>${rfNum(c.withoutValue)}</td><td>${rfDiffCell(c)}</td><td>${rfClassCell(c)}</td><td>${rfTolCell(c)}</td></tr>`;
            }).join('')}
          </tbody>
        </table>
        </div>
      `;
    } else if (ww.status === 'INSUFFICIENT_SAMPLE') {
      html += `<div class="sn-note">INSUFFICIENT_SAMPLE — the comparison requires at least 3 completed matches in BOTH groups; the observed group sizes above are the actual sample sizes and are never replaced with fabricated values.</div>`;
    } else {
      html += `<div class="sn-note">UNRESOLVED — no completed matches with resolved participation information for this player.</div>`;
    }
    html += `<div class="sn-note">${escapeHtml(String(ww.standingNote))}</div>`;

    // I. data-quality flags for this player (task Part 13)
    html += `
      <div class="rf-block-label">Recent Form data quality — ${nameLabel}</div>
      <div class="sn-note">Player-level: ${escapeHtml(String(PRF.dataQuality.status))}${PRF.dataQuality.flags.length ? ' — flags: ' + PRF.dataQuality.flags.map(escapeHtml).join(', ') : ' — no flags'}.</div>
      <div class="sn-note">Window-level: ${wk.map((n) => {
        const w = PRF.windows[n].dataQuality;
        return `${rfWindowLabel(n)}: ${escapeHtml(String(w.status))}${w.flags.length ? ' (' + w.flags.map(escapeHtml).join(', ') + ')' : ''}`;
      }).join(' · ')}.</div>
      <div class="sn-note">Flags are propagated from the Player &amp; Season records; missing data is displayed as unavailable (— or N/A), never converted to zero.</div>
    `;

    return html;
  }

  // ---- team Recent Form (task Part 12) ---------------------------------------

  function buildRecentFormTeamHtml(RF) {
    const T = RF.team;
    const wk = rfWindowKeys(RF);

    let html = `
      <div class="rf-block-label">Team Recent Form — completed matches</div>
      <div class="sn-note">Team windows count COMPLETED matches only (records with a valid result, full-time marker and complete starting XI); incomplete or no-result matches inside a window are excluded with reasons. Completed matches: ${rfNum(T.completedMatchesTotal)} of ${rfNum(RF.input.orderedMatchCount)} ordered.</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Window</th><th>Sample Size (completed matches)</th><th>Available completed</th><th>Excluded matches in window (reasons)</th></tr>
        </thead>
        <tbody>
          ${wk.map((n) => {
            const w = T.windows[n];
            const sample = w.included < w.requested ? `${w.included} of ${w.requested} requested` : String(w.included);
            return `<tr><td>${rfWindowLabel(n)}</td><td>${sample}</td><td>${rfNum(w.available)}</td><td>${rfExcludedMatchesSummary(w)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
      </div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Window</th><th>W</th><th>D</th><th>L</th><th>Goals for</th><th>Goals against</th><th>No result</th><th>Result flagged (X1)</th></tr>
        </thead>
        <tbody>
          ${wk.map((n) => {
            const w = T.windows[n];
            return `<tr><td>${rfWindowLabel(n)}</td><td>${rfNum(w.results.wins)}</td><td>${rfNum(w.results.draws)}</td><td>${rfNum(w.results.losses)}</td><td>${rfNum(w.goalsFor)}</td><td>${rfNum(w.goalsAgainst)}</td><td>${rfNum(w.results.noResult)}</td><td>${rfNum(w.results.flaggedResults)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
      </div>
      <div class="sn-note">Match result (W/D/L) comes from the final score (manual entry when set, otherwise the attributed goal chain); flagged results are shown, never silently resolved.</div>
      <div class="sn-table-scroll">
      <table class="sn-table">
        <thead>
          <tr><th>Tagged activity [R] (Us / Opp)</th>${wk.map((n) => `<th>${rfWindowLabel(n)}</th>`).join('')}</tr>
        </thead>
        <tbody>
          ${RF_UI_TEAM_KEYS.map((k) => `<tr><td>${RF_METRIC_LABELS[k] || k}</td>${wk.map((n) => {
            const w = T.windows[n];
            return `<td>${rfNum(w.totals.our[k])} / ${rfNum(w.totals.opponent[k])}</td>`;
          }).join('')}</tr>`).join('')}
          <tr class="sn-row-derived"><td>Average events per match [D] (Us)</td>${wk.map((n) => `<td>${rfNum(T.windows[n].averagesPerMatch.our.events)}</td>`).join('')}</tr>
          <tr class="sn-row-derived"><td>Average goals per match [D] (Us)</td>${wk.map((n) => `<td>${rfNum(T.windows[n].averagesPerMatch.our.goals)}</td>`).join('')}</tr>
          <tr class="sn-row-derived"><td>Pass success (pooled) [D] (Us / Opp)</td>${wk.map((n) => `<td>${rfPctEnv(T.windows[n].percentages.our.passSuccess)} / ${rfPctEnv(T.windows[n].percentages.opponent.passSuccess)}</td>`).join('')}</tr>
          <tr class="sn-row-derived"><td>Press win ratio (pooled) [D] (Us / Opp)</td>${wk.map((n) => `<td>${rfPctEnv(T.windows[n].percentages.our.pressWinRatio)} / ${rfPctEnv(T.windows[n].percentages.opponent.pressWinRatio)}</td>`).join('')}</tr>
          <tr class="sn-row-derived"><td>Tagged Possession Share [D]</td>${wk.map((n) => {
            const s = T.windows[n].taggedPossessionShare;
            if (!s || s.value === null || s.value === undefined) {
              return `<td><span class="rf-na">— (${escapeHtml(String(s && s.reason || 'NO_TAGGED_POSSESSION_INTERVALS'))})</span></td>`;
            }
            return `<td>${s.value}% (${rfNum(s.num)}/${rfNum(s.den)} tagged seconds)</td>`;
          }).join('')}</tr>
        </tbody>
      </table>
      </div>
      <div class="sn-note">Tagged activity totals are counted from tagged events in each window's completed matches. Tagged Possession Share uses tagged possession intervals only — not an official match possession statistic (NC-1). ${escapeHtml(String((T.windows[wk[0]] || {}).taggedPossessionShare && T.windows[wk[0]].taggedPossessionShare.basis || 'tagged possession intervals'))}</div>
      <div class="rf-note">Team Recent Form data quality: ${escapeHtml(String(T.dataQuality.status))} — completed ${rfNum(T.dataQuality.matchesValid)} of ${rfNum(RF.input.orderedMatchCount)} ordered matches${T.dataQuality.flags.length ? ' · flags: ' + T.dataQuality.flags.map(escapeHtml).join(', ') : ' · no flags'}.</div>
    `;
    return html;
  }

  // ---- top-level Recent Form data quality (task Part 13) --------------------

  function buildRecentFormDqHtml(RF) {
    const dq = RF.dataQuality;
    return `
      <div class="rf-block-label">Recent Form data quality</div>
      <div class="sn-note">Status: ${escapeHtml(String(dq.status))} · Propagated flags: ${dq.propagatedFlags.length ? dq.propagatedFlags.map(escapeHtml).join(', ') : 'none — no data-quality flags propagated from the loaded matches'} · Structural flags: ${dq.structuralFlags.length ? dq.structuralFlags.map(escapeHtml).join(', ') : 'none'}.</div>
      <div class="sn-note">Structural flags (duplicate-session exclusions, identity drift, possible duplicate persons, inconsistent goal chain, missing substitution information, unreliable minutes, X1 suppression where surfaced) affect window reliability and are shown, never silently suppressed. Location-coverage flags are informational. Missing data is never converted to zero.</div>
    `;
  }

  btnSeasonView.addEventListener('click', () => {
    renderSeasonMatchList();
    renderSeasonStats();
    renderSeasonShotMap();
    renderSeasonDataQuality();
    seasonModal.style.display = 'flex';
  });

  // Opponent scout filter (register P3 "opponent scout"): changing the
  // select re-renders the shot map section only (the filter state survives
  // in seasonShotMapOpponentFilter; renderSeasonShotMapFilter keeps or
  // resets it when the match list changes).
  if (seasonShotMapOpponentSel) {
    seasonShotMapOpponentSel.addEventListener('change', () => {
      seasonShotMapOpponentFilter = seasonShotMapOpponentSel.value;
      renderSeasonShotMap();
    });
  }

  function closeSeasonModal() {
    seasonModal.style.display = 'none';
  }

  btnCloseSeasonModal.addEventListener('click', closeSeasonModal);

  // ---------- Player profile (fresh-menu item 1, "player profile drill-down") ----------
  // The profile modal is a READ-ONLY projection over the SAME Player &
  // Season Core output the season view renders from (the PS cache — no
  // second computeSeason where the cache is fresh) + the player's own-team
  // shot dots through the ShotMap engine. Reference-only body; every value
  // in the HTML comes from window.PlayerProfileEngine (escaped inside the
  // engine — names/opponents/dates are user data). Self-disabling wiring
  // (the K1 law): engine absent → the table renders plain names (see
  // buildSeasonDataHtml), nothing here runs.
  function playerProfileAvailable() {
    return !!(window.PlayerProfileEngine &&
      typeof window.PlayerProfileEngine.computePlayerProfile === 'function' &&
      typeof window.PlayerProfileEngine.renderPlayerProfileHtml === 'function');
  }

  function wirePlayerProfileLinks() {
    if (!seasonStatsContentEl) return;
    seasonStatsContentEl.querySelectorAll('.sn-player-link').forEach((btn) => {
      btn.addEventListener('click', () => {
        openPlayerProfile(btn.dataset.playerId || '');
      });
    });
  }

  // The profile the open modal is SHOWING — retained for the open's lifetime
  // and discarded on close (the §14.8 retention precedent). The export button
  // (PP-R) exports exactly this object: never recomputed, never stale.
  let playerProfileCurrent = null;

  function openPlayerProfile(playerId) {
    const body = document.getElementById('playerProfileBody');
    const modal = document.getElementById('playerProfileModal');
    if (!body || !modal) return;
    if (!playerProfileAvailable()) return; // the K1 law — never a dead click
    const PS = seasonPSCacheGet();
    if (!PS) {
      playerProfileCurrent = null;
      body.innerHTML = '<div class="event-empty">Season engine not loaded — no player records to show.</div>';
    } else {
      const profile = window.PlayerProfileEngine.computePlayerProfile(seasonMatches, PS, playerId);
      playerProfileCurrent = profile;
      body.innerHTML = window.PlayerProfileEngine.renderPlayerProfileHtml(profile);
    }
    modal.style.display = 'flex';
  }

  function closePlayerProfileModal() {
    const modal = document.getElementById('playerProfileModal');
    if (modal) modal.style.display = 'none';
    playerProfileCurrent = null; // retention law: discarded on close
  }

  const btnClosePlayerProfile = document.getElementById('btnClosePlayerProfile');
  if (btnClosePlayerProfile) btnClosePlayerProfile.addEventListener('click', closePlayerProfileModal);
  const playerProfileOverlay = document.getElementById('playerProfileModal');
  if (playerProfileOverlay) {
    playerProfileOverlay.addEventListener('click', (e) => {
      if (e.target === playerProfileOverlay) closePlayerProfileModal();
    });
  }

  // ---------- Player profile export (register PP-R) --------------------------
  // The SAME card the modal is showing, rendered as a self-contained
  // print-ready document through the coach-report export pipeline
  // (exportReportHtml save-and-open — main owns the dialog). The team label
  // comes from the SAME input the coach and match-day reports read (one label
  // for all report surfaces). Canceled save stays silent; failures toast with
  // the original message (the coach-report conventions).
  const btnExportPlayerProfile = document.getElementById('btnExportPlayerProfile');
  if (btnExportPlayerProfile) {
    btnExportPlayerProfile.addEventListener('click', async () => {
      if (!playerProfileAvailable()) return; // the K1 law — never a dead click
      if (typeof window.PlayerProfileEngine.renderPlayerProfileReport !== 'function') {
        return; // version-skew K1: an older module build — the card still shows
      }
      const profile = playerProfileCurrent;
      if (!profile || profile.found !== true) {
        showAutosaveToast('Player profile: no player record to export.');
        return;
      }
      let html;
      try {
        const teamLabel = (seasonReportTeamNameInput && seasonReportTeamNameInput.value)
          ? seasonReportTeamNameInput.value.trim() : '';
        html = window.PlayerProfileEngine.renderPlayerProfileReport(profile, { team: teamLabel || null });
      } catch (err) {
        console.error('Player profile export: report engine error', err);
        showAutosaveToast('Player profile failed: ' + (err && err.message ? err.message : 'report engine error') + '.');
        return;
      }
      let result = null;
      try {
        result = await window.matchtag.exportReportHtml(html, 'player-profile.html');
      } catch (err) {
        showAutosaveToast('Player profile failed: ' + (err && err.message ? err.message : String(err)) + '.');
        return;
      }
      if (!result || result.canceled) {
        if (result && result.error) showAutosaveToast('Player profile failed: ' + result.error + '.');
        return; // user canceled the save dialog — no feedback, no file
      }
      const savedName = result.filePath ? String(result.filePath).split(/[\\/]/).pop() : 'report';
      showAutosaveToast('Player profile saved: ' + savedName + ' — opened in your browser. Print to PDF from there (A4).');
    });
  }

  // ---------- Match Analysis Dashboard (Stage 4A wiring + §14.8 retention) ----------
  //
  // The dashboard module (src/match-analysis.js →
  // window.MatchAnalysisDashboard) is a pure projection of the Analytics
  // Engine; the renderer owns the chrome (spec §9). This block is the ONLY
  // renderer territory for the dashboard: element refs, snapshot, host API,
  // open/close, the two listeners — and, per spec §14.8 (V2.0), the per-open
  // RETENTION of the renderAnalysis model: retained for the open's lifetime,
  // discarded on close (both close paths — Done and both Escape branches —
  // funnel through closeMatchAnalysisModal). Nothing here recomputes a
  // metric — every value on the dashboard comes from computeMatchAnalytics
  // through the module.
  //
  // Stage 4C (§15, V3.0) adds the print wiring in the SAME territory:
  // print element refs, the guarded print function, the beforeprint /
  // afterprint listeners, and print-header population — the whole print
  // path is renderer-side DOM work with ZERO engine calls (§15.4).

  const btnMatchAnalysis = document.getElementById('btnMatchAnalysis');
  const matchAnalysisModal = document.getElementById('matchAnalysisModal');
  const btnCloseMatchAnalysis = document.getElementById('btnCloseMatchAnalysis');
  const matchAnalysisContent = document.getElementById('matchAnalysisContent');
  // §15: the Stage 4C print chrome — the Print / PDF button in the modal
  // header and the print-only header element (screen display:none).
  const btnPrintMatchAnalysis = document.getElementById('btnPrintMatchAnalysis');
  const maPrintHeader = document.getElementById('maPrintHeader');

  // §8 purity: the session handed to the module is a deep COPY of the live
  // tagging state (the same JSON round-trip the save path uses — session
  // data is JSON-safe). Module render/sort/zone activation can never touch
  // the live session, its events array, or its metadata.
  function matchAnalysisSnapshot() {
    return JSON.parse(JSON.stringify({
      videoPath: currentVideoPath,
      matchInfo: matchInfo,
      matchClock: matchClock,
      squad: squad,
      events: events
    }));
  }

  // §2 host API: everything environmental comes from the renderer, with
  // zero duplication — the existing seek pathway, the single matchday
  // resolver chain (R3-A), and the REAL pitch constants (markings, zone
  // lines, density ramp). The module consumes; it never redefines.
  function matchAnalysisHost() {
    return {
      seekTo: seekTo,
      resolvePlayer: resolveMatchdayPlayer,
      pitchMarkingsSvg: pitchMarkingsSvg,
      zoneLinesSvg: function () { return window.AnalyticsView.ZONE_LINES_SVG; },
      densityFills: function () { return window.AnalyticsView.DENSITY_FILLS; },
      densityStep: densityStep
    };
  }

  // Every open recomputes from the CURRENT snapshot (spec §6 — no
  // cross-open caching). A missing module degrades to an explicit notice,
  // same convention as the season view.
  //
  // §14.8 (V2.0): the returned model is RETAINED for the open's lifetime —
  // the module's own change/reset delegation and updateFilters operate on
  // it; the renderer discards it on every close path.
  let matchAnalysisModel = null;

  // ---------- Stage 4C print wiring (spec §15, V3.0; button pathway
  // replaced by M4 spec §17, V6.0) ----------
  //
  // Print/PDF of the OPEN dashboard only. The Ctrl+P pathway is
  // renderer-side DOM work (a body-level print-mode class that activates
  // the @media print laws — §15.2/§15.5, styles.css — plus a print-only
  // header line, §15.3). The BUTTON pathway is the M4 Export-PDF bridge:
  // save dialog → main-process printToPDF → PDF written → opened in the
  // system viewer (§17.1 — the viewer IS the preview; the old print-dialog
  // button path was escalated to DEFECT by owner decision). The export
  // toggles the SAME print-mode class explicitly across the async
  // round-trip (§17.1). ZERO engine calls anywhere in either path (§15.4)
  // — the output is the already-rendered DOM plus reads of the retained
  // per-open model. With the modal closed the app's printing is not
  // intercepted or restyled (§15.1).
  let matchAnalysisPrintSnapshot = null;
  const MA_PRINT_BODY_CLASS = 'ma-printing';

  // §15.3 metadata coercion (the module's textOf law, renderer-side twin:
  // strings pass, finite numbers stringify, everything else is empty).
  function maPrintText(v) {
    if (typeof v === 'string') return v;
    if (typeof v === 'number' && isFinite(v)) return String(v);
    return '';
  }

  // The §14 human-readable display label through the module's exported
  // DISPLAY_LABELS map — the single source, never a second copy.
  function maPrintDisplayLabel(label) {
    const map = (window.MatchAnalysisDashboard && window.MatchAnalysisDashboard.DISPLAY_LABELS) || {};
    return Object.prototype.hasOwnProperty.call(map, label) ? map[label] : label;
  }

  // §15.3: the filters note — 'Active filters: <summary>' in the same
  // human-readable format as §14 (bar order, non-default values only,
  // ' · ' joined; the spatial bar first, then the key-events bar) or
  // 'Whole-match view' when no filter is active. Pure reads of the
  // retained model — zero engine calls.
  function maPrintFiltersNote(model) {
    const f = model && model.spatialFilters;
    const L = model && model.listFilters;
    if (!f || !L) return 'Whole-match view';
    const parts = [];
    if (f.scope !== '__all__') parts.push('Scope ' + maPrintDisplayLabel(f.scope));
    if (f.team !== '__all__') parts.push('Team ' + (f.team === 'our' ? 'Us' : 'Opponent'));
    if (f.period !== '__all__') parts.push('Period ' + f.period);
    if (f.state !== '__all__') parts.push('Score state ' + f.state);
    if (f.sequence !== '__all__') parts.push('Sequence ' + f.sequence);
    if (f.player !== '__all__') {
      let label = 'Unknown player';
      const rows = model.players && model.players.rows;
      if (Array.isArray(rows)) {
        for (let i = 0; i < rows.length; i++) {
          if (rows[i] && rows[i].playerId === f.player) { label = rows[i].label; break; }
        }
      }
      parts.push('Player ' + label);
    }
    if (L.label !== '__all__') parts.push('Class ' + maPrintDisplayLabel(L.label));
    if (L.team !== '__all__') parts.push('Team ' + (L.team === 'our' ? 'Us' : 'Opponent'));
    if (L.period !== '__all__') parts.push('Period ' + L.period);
    if (!parts.length) return 'Whole-match view';
    return 'Active filters: ' + parts.join(' · ');
  }

  // §15.3: rebuild the print header line from the per-open snapshot + the
  // retained model. The metadata resolution mirrors the dashboard header
  // (§13.1: matchInfo first, engine matchSummary as fallback — a read of
  // retained data, never a recomputation) and <score> is the SAME chain
  // score the dashboard header shows (model.header.scoreText).
  function refreshMatchAnalysisPrintHeader() {
    if (!maPrintHeader) return;
    const model = matchAnalysisModel;
    if (!model) { maPrintHeader.textContent = ''; return; }
    const mi = (matchAnalysisPrintSnapshot && typeof matchAnalysisPrintSnapshot.matchInfo === 'object'
      && matchAnalysisPrintSnapshot.matchInfo) || {};
    const S = (model.analytics && model.analytics.matchSummary) || {};
    const competition = maPrintText(mi.competition) || maPrintText(S.competition);
    const date = maPrintText(mi.date) || maPrintText(S.date);
    const opponent = maPrintText(mi.opponent) || maPrintText(S.opponent);
    const score = (model.header && typeof model.header.scoreText === 'string')
      ? model.header.scoreText : '';
    maPrintHeader.textContent = 'PitchLog coach report — '
      + (competition || '—') + ' · ' + (date || '—')
      + ' · vs ' + (opponent || '—')
      + ' · ' + (score || '—')
      + ' · ' + maPrintFiltersNote(model);
  }

  // §15.7: the ONE shared print-mode toggle — the button path and the
  // beforeprint/afterprint path both funnel here (pinned by MA-U17f).
  function setMatchAnalysisPrintMode(on) {
    document.body.classList.toggle(MA_PRINT_BODY_CLASS, !!on);
  }

  function matchAnalysisModalIsOpen() {
    return matchAnalysisModal.style.display === 'flex';
  }

  // §17.2 (M4): the suggested file NAME — built from the SAME mi/S source
  // fields the §15.3 header uses ('PitchLog <competition> <date> vs
  // <opponent>', empty fields skipped, ALWAYS non-empty — main-side
  // sanitization is the second line of defense per R2-A). Pure reads of
  // the retained snapshot/model — zero engine calls (§15.4).
  function matchAnalysisPdfSuggestedName(snapshot, model) {
    const mi = (snapshot && typeof snapshot.matchInfo === 'object'
      && snapshot.matchInfo) || {};
    const S = (model && model.analytics && model.analytics.matchSummary) || {};
    const competition = maPrintText(mi.competition) || maPrintText(S.competition);
    const date = maPrintText(mi.date) || maPrintText(S.date);
    const opponent = maPrintText(mi.opponent) || maPrintText(S.opponent);
    const parts = ['PitchLog'];
    if (competition) parts.push(competition);
    if (date) parts.push(date);
    if (opponent) parts.push('vs ' + opponent);
    return parts.join(' ');
  }

  // §17.1/§17.2/§17.4 (M4): the button path — the Export-PDF round-trip.
  // Open-modal guard; bridge guard (a missing matchtag or a non-function
  // exportDashboardPdf is a silent no-op — jsdom harnesses never crash);
  // the §15.3 header refreshed; the shared print-mode class held ON across
  // the async round-trip so the printToPDF render sees the print layout
  // (while in flight the open dashboard visibly shows the print layout —
  // intentional feedback); the button disabled across the round-trip (no
  // double-invoke), re-enabled in the finally. Cancel/error results render
  // NO renderer-side error UI (main owns the error box, §17.2); a rejected
  // bridge never escapes the handler.
  async function exportMatchAnalysisPdf() {
    if (!matchAnalysisModalIsOpen()) return;
    if (!window.matchtag || typeof window.matchtag.exportDashboardPdf !== 'function') return;
    refreshMatchAnalysisPrintHeader();
    const suggestedName = matchAnalysisPdfSuggestedName(matchAnalysisPrintSnapshot, matchAnalysisModel);
    btnPrintMatchAnalysis.disabled = true;
    setMatchAnalysisPrintMode(true);
    try {
      await window.matchtag.exportDashboardPdf({ suggestedName: suggestedName });
    } catch (err) {
      // Main owns the error box (the exportCsv convention) — nothing to
      // render here; the finally below always restores the screen state.
    } finally {
      setMatchAnalysisPrintMode(false);
      btnPrintMatchAnalysis.disabled = false;
    }
  }

  function openMatchAnalysisModal() {
    if (!window.MatchAnalysisDashboard ||
        typeof window.MatchAnalysisDashboard.renderAnalysis !== 'function') {
      matchAnalysisContent.innerHTML =
        '<div class="event-empty">Match analysis module not loaded (src/match-analysis.js).</div>';
      matchAnalysisModel = null;
      matchAnalysisPrintSnapshot = null;
      matchAnalysisModal.style.display = 'flex';
      refreshMatchAnalysisPrintHeader();
      return;
    }
    matchAnalysisPrintSnapshot = matchAnalysisSnapshot();
    matchAnalysisModel = window.MatchAnalysisDashboard.renderAnalysis(
      matchAnalysisContent,
      matchAnalysisPrintSnapshot,
      matchAnalysisHost()
    ) || null;
    matchAnalysisModal.style.display = 'flex';
    // §15.3: the print header is populated at EVERY dashboard open.
    refreshMatchAnalysisPrintHeader();
  }

  function closeMatchAnalysisModal() {
    matchAnalysisModal.style.display = 'none';
    // §14.8: discard the retained per-open model — both close paths (the
    // Done listener and both Escape branches) funnel here.
    matchAnalysisModel = null;
    matchAnalysisPrintSnapshot = null;
  }

  btnMatchAnalysis.addEventListener('click', openMatchAnalysisModal);
  btnCloseMatchAnalysis.addEventListener('click', closeMatchAnalysisModal);
  btnPrintMatchAnalysis.addEventListener('click', exportMatchAnalysisPdf);

  // §15.7: the browser/Electron Ctrl+P path gets the same treatment while
  // the dashboard modal is open — beforeprint adds the print-mode class
  // (open modal only) and refreshes the print header; afterprint always
  // removes the class (removing an absent class is a no-op). With the
  // modal closed neither listener does anything: the app's printing is
  // never intercepted or restyled (§15.1).
  window.addEventListener('beforeprint', function () {
    if (!matchAnalysisModalIsOpen()) return;
    refreshMatchAnalysisPrintHeader();
    setMatchAnalysisPrintMode(true);
  });
  window.addEventListener('afterprint', function () {
    setMatchAnalysisPrintMode(false);
  });

  // §15.3: keep the print header current after every module filter
  // change/reset. The module re-renders sections through its own
  // root-element delegation (§14.8) — the renderer has no updateFilters
  // call sites of its own, so the content container's bubbled change/click
  // events are the renderer-side point of knowledge: by the time they
  // reach the container, the module's listener on .ma-root has already
  // applied the new filters to the retained model. Reads only — zero
  // engine calls (§15.4).
  matchAnalysisContent.addEventListener('change', refreshMatchAnalysisPrintHeader);
  matchAnalysisContent.addEventListener('click', function (e) {
    const t = e.target;
    if (t && typeof t.closest === 'function' && t.closest('.ma-filter-reset')) {
      refreshMatchAnalysisPrintHeader();
    }
  });

  btnAddSeasonMatches.addEventListener('click', async () => {
    const loaded = await window.matchtag.loadMultipleSessions();
    if (!Array.isArray(loaded) || loaded.length === 0) return;

    loaded.forEach((data) => {
      if (data.sourceFile && seasonMatches.some((m) => m.sourceFile === data.sourceFile)) return; // already loaded
      seasonMatches.push({
        id: nextSeasonMatchId++,
        sourceFile: data.sourceFile || null,
        savedAt: data.__savedAt || null,
        matchInfo: data.matchInfo || null,
        events: Array.isArray(data.events) ? data.events : [],
        tags: Array.isArray(data.tags) ? data.tags : [],
        squad: Array.isArray(data.squad) ? data.squad : [],
        matchClock: data.matchClock && typeof data.matchClock === 'object' ? data.matchClock : null,
        // DQ (fresh-menu item 3, spec §5 — the caught wiring gap): the file's
        // recorded opponent lines ride into the match entry VERBATIM (absent
        // → null; the counter degrades honestly on dead values). Before this
        // the loader dropped the field while the DM-2b export wiring read it —
        // the season line-break surfaces could never populate from files.
        opponentLines: data.opponentLines !== undefined ? data.opponentLines : null
      });
    });

    renderSeasonMatchList();
    renderSeasonStats();
    renderSeasonShotMap();
    renderSeasonDataQuality();
  });

  // ---------- One-click session archive (fresh-menu item 4, register SA,
  // docs/session-archive-specification.md — PitchLog-SESSION-ARCHIVE-v1.0) ----------
  // A dated backup of every loaded session file in one action. The laws:
  //   - ONE implementation — the gather + the outcome sentence come from
  //     window.SessionArchive (src/session-archive.js); the folder naming,
  //     the copy plan and the manifest are the SAME module required by
  //     main (never re-implemented on this side — the renderer never even
  //     sees a folder name).
  //   - K1 self-disabling: the button ships hidden from the markup and is
  //     revealed only while matches are loaded AND the wiring is present
  //     (the bridge function + the module functions); an absent bridge or
  //     module leaves the whole Season view byte-identical.
  //   - Honest words, counts only; a canceled directory dialog is SILENT
  //     (the save-flow convention); a bridge throw toasts the original
  //     message; the original session files are never modified.
  function sessionArchiveWiringAvailable() {
    if (!window.matchtag || typeof window.matchtag.archiveSessions !== 'function') return false;
    return !!(window.SessionArchive &&
      typeof window.SessionArchive.collectSessionFiles === 'function' &&
      typeof window.SessionArchive.summarizeOutcome === 'function');
  }

  function updateArchiveSessionsButton() {
    if (!btnArchiveSessions) return;
    btnArchiveSessions.hidden = !(seasonMatches.length > 0 && sessionArchiveWiringAvailable());
  }

  async function runSessionArchive() {
    if (!sessionArchiveWiringAvailable()) return; // the K1 law — never a dead click (the button is hidden anyway)
    let collected;
    try {
      collected = window.SessionArchive.collectSessionFiles(seasonMatches);
    } catch (err) {
      console.error('Session archive: gather error', err);
      showAutosaveToast('Session archive failed: ' + (err && err.message ? err.message : String(err)) + '.');
      return;
    }
    if (!collected || !Array.isArray(collected.files) || collected.files.length === 0) {
      // Defensive honesty (unreachable through the loader — main stamps
      // every loaded session's sourceFile): no file, no dialog.
      showAutosaveToast('Session archive: no loaded match has a session file to archive.');
      return;
    }
    let result = null;
    try {
      result = await window.matchtag.archiveSessions({ files: collected.files });
    } catch (err) {
      showAutosaveToast('Session archive failed: ' + (err && err.message ? err.message : String(err)) + '.');
      return;
    }
    const sentence = window.SessionArchive.summarizeOutcome(result);
    if (sentence) showAutosaveToast(sentence); // cancel stays silent by law
  }

  if (btnArchiveSessions) {
    btnArchiveSessions.addEventListener('click', runSessionArchive);
  }

  // ---------- R2-A: CSV export hygiene ----------
  // Deterministic per-export file names, toast feedback, and empty-export
  // guards for the four CSV exports (standard match, full-analysis match,
  // season event dump, season player×match). The CSV strings themselves are
  // untouched: the UTF-8 BOM is added by the main-process file writer, so
  // escaping, column order, and every value stay byte-identical.

  // Base names per export kind. Match exports reuse the session's match
  // metadata (date + opponent) so files are self-identifying; season exports
  // span many matches, so they stay plain — all four are always distinct.
  const CSV_EXPORT_BASENAMES = {
    'match-events': 'match-events',
    'match-events-full-analysis': 'match-events-full-analysis',
    'season-events': 'season-events',
    'season-player': 'season-player'
  };

  // Windows-unsafe characters (< > : " / \ | ? * and control chars) become
  // '_', runs collapse, edge dots/spaces (invalid on Windows) are trimmed,
  // and the segment is capped so metadata can never blow up the path
  // component. Unicode — including Amharic opponent names — is preserved:
  // only genuinely invalid characters are replaced.
  function sanitizeCsvNameSegment(str) {
    const cleaned = String(str)
      .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
      .replace(/_{2,}/g, '_')
      .replace(/^[\s._]+/, '')
      .replace(/[\s._]+$/, '');
    return cleaned.slice(0, 40);
  }

  function csvExportFilename(kind) {
    const base = CSV_EXPORT_BASENAMES[kind] || 'match-events';
    if (kind === 'season-events' || kind === 'season-player') return base + '.csv';
    let name = base;
    const date = matchInfo && matchInfo.date ? sanitizeCsvNameSegment(matchInfo.date) : '';
    if (date) name += '_' + date;
    const opponent = matchInfo && matchInfo.opponent ? sanitizeCsvNameSegment(matchInfo.opponent) : '';
    if (opponent) name += '_vs_' + opponent;
    return name + '.csv';
  }

  // ---------- R2-C-5: unsaved-export warning (save-flow spec Part F, F8) ----
  // Exports may be built from work that was never manually saved: they
  // serialize the in-memory session at click time, so a deliverable CSV can
  // exist while the session's "source of truth" file does not (risk B7 — a
  // provenance gap, not data loss). F8 rules that exports must NOT be
  // blocked, but after a successful RELEVANT data export, if meaningful
  // unsaved session changes exist, the analyst receives a clear
  // informational warning suggesting a manual save (the C.5/INC-5 shape).
  // The warning is pure post-success feedback: it never changes the
  // exported bytes, the suggested file name, the encoding, the BOM, or any
  // frozen R2-A / column contract.
  //
  // "Relevant" = the two current-match CSV kinds below (routed through
  // exportCsvFile): they serialize the CURRENT session's in-memory state.
  // The two season exports are NOT relevant: the season view re-serializes
  // already-SAVED session files loaded from disk (renderer.js:3889–3909),
  // so unsaved current-session changes cannot appear in them by
  // construction. The clip-playlist export is excluded from this warning
  // by the approved Q2 ruling — its success alert and written files stay
  // exactly as they were.
  const UNSAVED_WARNING_EXPORT_KINDS = new Set(['match-events', 'match-events-full-analysis']);
  const UNSAVED_EXPORT_WARNING = 'Exported from an unsaved session — save the session to keep the source data.';

  // F8's "meaningful unsaved session changes": the session is dirty AND has
  // work worth preserving — the same predicate the autosave machinery uses
  // to decide whether a write is worth landing. On every reachable
  // current-session export success the empty-export guards have already
  // guaranteed events exist, so this holds exactly when the session is
  // dirty; the explicit predicate keeps the warning honest about
  // "meaningful" even if those guards ever change.
  function unsavedExportWarningApplies() {
    return sessionDirty && hasAutosavableWork();
  }

  // Central export path for all four CSVs: suggested file name → IPC →
  // feedback through the existing toast. Success reports the saved file name
  // and the row count; a write failure (main already showed the native error
  // box) is toasted with the original error message; a plain user cancel
  // stays silent, exactly like before.
  async function exportCsvFile(kind, csv, rowCount) {
    let result = null;
    try {
      result = await window.matchtag.exportCsv(csv, csvExportFilename(kind));
    } catch (err) {
      showAutosaveToast('Export failed: ' + (err && err.message ? err.message : String(err)) + '.');
      return;
    }
    if (!result || result.canceled) {
      if (result && result.error) showAutosaveToast('Export failed: ' + result.error + '.');
      return; // user canceled the save dialog — no feedback, no file
    }
    const savedName = result.filePath ? String(result.filePath).split(/[\\/]/).pop() : 'CSV file';
    const rows = typeof rowCount === 'number' ? ' — ' + rowCount + (rowCount === 1 ? ' row' : ' rows') : '';
    let message = 'Exported ' + savedName + rows + '.';
    // R2-C-5 (F8): after a successful relevant export from a session with
    // meaningful unsaved changes, extend the success toast with the
    // unsaved-export warning — the file's source data still exists only in
    // memory. Strictly additive: the R2-A success message stays
    // byte-identical as the prefix.
    if (UNSAVED_WARNING_EXPORT_KINDS.has(kind) && unsavedExportWarningApplies()) {
      message += ' ' + UNSAVED_EXPORT_WARNING;
    }
    showAutosaveToast(message);
  }

  btnExportSeasonCsv.addEventListener('click', async () => {
    // R2-A: explicit empty-export feedback — a silent return left the analyst
    // with no idea why nothing happened; a header-only file would be worse.
    if (seasonMatches.length === 0) {
      showAutosaveToast('Nothing to export — no season matches are loaded. Add match sessions in the season view first.');
      return;
    }
    const totalSeasonEvents = seasonMatches.reduce((n, m) => n + (Array.isArray(m.events) ? m.events.length : 0), 0);
    if (totalSeasonEvents === 0) {
      showAutosaveToast('Nothing to export — the loaded season matches contain no events.');
      return;
    }

    const header = 'match,timecode,seconds,end_timecode,end_seconds,duration_seconds,label,side,player_number,player_name,player_off_number,player_off_name,player_on_number,player_on_name,subtype,qualifiers,location_zone,location_x,location_y,outcome,end_location_zone,end_location_x,end_location_y';
    const rows = [];

    seasonMatches.forEach((m) => {
      const matchLabel = seasonMatchLabel(m);
      // R2-B data-quality fix: player references in a loaded season match
      // must resolve against THAT match's own squad (m.squad), not the live
      // session squad. Squad ids are per-file (every squad has its own
      // player_1, player_2, …), so the live resolver silently blanked —
      // or, via same-id collisions, mis-attributed — player names/numbers
      // in this multi-match export whenever the two squads differed.
      // Unresolved ids stay empty cells, exactly like the standard export
      // (null discipline: never invented, never zero-filled). Column order,
      // escaping, and every other cell are untouched.
      const matchSquad = Array.isArray(m.squad) ? m.squad : [];
      const resolveMatchPlayer = (pid) =>
        matchSquad.find((p) => p && p.id === pid) || null;
      m.events.forEach((ev) => {
        const qualifiersStr = Object.entries(ev.qualifiers || {})
          .filter(([, v]) => v)
          .map(([k, v]) => `${k}: ${v}`)
          .join('; ');
        const zone = ev.location ? locationZone(ev.location.x, ev.location.y) : '';
        const x = ev.location ? ev.location.x.toFixed(3) : '';
        const y = ev.location ? ev.location.y.toFixed(3) : '';
        // Stage 8 (spec §9): end-location tail columns — same derivation and
        // cell format as the start columns; empty when not set.
        const endZone = ev.endLocation ? locationZone(ev.endLocation.x, ev.endLocation.y) : '';
        const endX = ev.endLocation ? ev.endLocation.x.toFixed(3) : '';
        const endY = ev.endLocation ? ev.endLocation.y.toFixed(3) : '';
        const endTime = ev.isInterval ? ev.endTime : ev.time;
        const duration = ev.isInterval ? (ev.endTime - ev.startTime) : 0;
        rows.push([
          csvEscape(matchLabel),
          formatTimecode(ev.time, true),
          ev.time.toFixed(1),
          formatTimecode(endTime, true),
          endTime.toFixed(1),
          duration.toFixed(1),
          csvEscape(ev.label),
          csvEscape(ev.side || ''),
          csvEscape((() => { const p = resolveMatchPlayer(ev.playerId); return p ? (p.number || '') : ''; })()),
          csvEscape((() => { const p = resolveMatchPlayer(ev.playerId); return p ? p.name : ''; })()),
          csvEscape((() => { const p = resolveMatchPlayer(ev.playerOffId); return p ? (p.number || '') : ''; })()),
          csvEscape((() => { const p = resolveMatchPlayer(ev.playerOffId); return p ? p.name : ''; })()),
          csvEscape((() => { const p = resolveMatchPlayer(ev.playerOnId); return p ? (p.number || '') : ''; })()),
          csvEscape((() => { const p = resolveMatchPlayer(ev.playerOnId); return p ? p.name : ''; })()),
          csvEscape(ev.subtype || ''),
          csvEscape(qualifiersStr),
          csvEscape(zone),
          x,
          y,
          // R1: first-class outcome as the final column (appended — every
          // pre-existing column keeps its position; '' for null/absent).
          csvEscape(outcomeCsvValue(ev)),
          // Stage 8: end-location tail columns (order frozen — appended only).
          csvEscape(endZone),
          endX,
          endY
        ].join(','));
      });
    });

    const csv = [header, ...rows].join('\n');
    await exportCsvFile('season-events', csv, totalSeasonEvents);
  });

  // ---------- Season player×match CSV export (PSD-V2, Phase E) ----------
  // Pure presentation export of the Player & Season Core output: one row per
  // player×match + one SEASON_SUMMARY row per player, exact 63-column PSD-V2
  // Season shot map (register P3 item "shot map on the board"): the
  // shot-map engine renders the loaded season sessions' tagged shots/goals
  // on two mini-pitches — ours and theirs, both attack → right under the T2
  // side convention (our dots raw, opponent dots mirrored in the engine).
  // READ-ONLY plot: events are never mutated, no new metrics (tallies only),
  // unlocated shots counted not plotted, identity resolved per session.
  // seasonPSCacheGet(): PS for the opponent-scout strip — the cache
  // (renderSeasonStats) when fresh, else one deterministic recompute (the
  // strip can render before stats ran, e.g. a filter change alone). Returns
  // null when the season engine is absent or fails — the strip then says
  // 'no result data' (honest), the map is unaffected.
  function seasonPSCacheGet() {
    if (seasonPSCache) return seasonPSCache;
    if (window.PlayerSeasonEngine && typeof window.PlayerSeasonEngine.computeSeason === 'function') {
      try {
        seasonPSCache = window.PlayerSeasonEngine.computeSeason(seasonMatches);
      } catch (err) {
        console.error('Season opponent scout: season engine error', err);
        seasonPSCache = null;
      }
    }
    return seasonPSCache;
  }

  // renderSeasonShotMapFilter(): (re)builds the opponent filter select from
  // the engine's grouping (one implementation — the engine owns grouping).
  // Options are built through the DOM API (textContent — safe by
  // construction for user-named opponents). Self-disabling (the K1 law):
  // engine absent or no matches → the select is cleared + hidden and the
  // filter state resets to All.
  function renderSeasonShotMapFilter() {
    if (!seasonShotMapOpponentSel) return;
    const hasEngine = !!(window.OpponentScoutEngine &&
      typeof window.OpponentScoutEngine.listOpponents === 'function' &&
      typeof window.OpponentScoutEngine.computeOpponentBlock === 'function' &&
      typeof window.OpponentScoutEngine.renderScoutStripHtml === 'function');
    if (!hasEngine || seasonMatches.length === 0) {
      seasonShotMapOpponentFilter = '';
      seasonShotMapOpponentSel.innerHTML = '';
      seasonShotMapOpponentSel.hidden = true;
      return;
    }
    const groups = window.OpponentScoutEngine.listOpponents(seasonMatches);
    if (!groups.some((g) => g.name === seasonShotMapOpponentFilter)) {
      seasonShotMapOpponentFilter = ''; // that opponent is no longer loaded
    }
    seasonShotMapOpponentSel.innerHTML = '';
    const all = document.createElement('option');
    all.value = '';
    all.textContent = 'All opponents (' + seasonMatches.length + ' match' + (seasonMatches.length === 1 ? '' : 'es') + ')';
    seasonShotMapOpponentSel.appendChild(all);
    groups.forEach((g) => {
      const opt = document.createElement('option');
      opt.value = g.name;
      opt.textContent = g.name + ' (' + g.sessionCount + ')';
      seasonShotMapOpponentSel.appendChild(opt);
    });
    seasonShotMapOpponentSel.value = seasonShotMapOpponentFilter;
    seasonShotMapOpponentSel.hidden = false;
  }

  function renderSeasonShotMap() {
    if (!seasonShotMapEl) return;
    renderSeasonShotMapFilter();
    if (seasonMatches.length === 0) {
      if (seasonShotMapSummaryEl) seasonShotMapSummaryEl.innerHTML = '';
      seasonShotMapEl.innerHTML = '<div class="event-empty">Load one or more match sessions above to see the shot map.</div>';
      return;
    }
    if (!window.ShotMapEngine || typeof window.ShotMapEngine.renderShotMapBlock !== 'function') return;
    try {
      if (seasonShotMapOpponentFilter === '') {
        if (seasonShotMapSummaryEl) seasonShotMapSummaryEl.innerHTML = '';
        seasonShotMapEl.innerHTML = window.ShotMapEngine.renderShotMapBlock(window.ShotMapEngine.computeShotMap(seasonMatches));
      } else {
        const groups = window.OpponentScoutEngine.listOpponents(seasonMatches);
        const group = groups.find((g) => g.name === seasonShotMapOpponentFilter);
        if (!group) { // vanished between renders — fall back to All, honestly
          seasonShotMapOpponentFilter = '';
          if (seasonShotMapOpponentSel) seasonShotMapOpponentSel.value = '';
          if (seasonShotMapSummaryEl) seasonShotMapSummaryEl.innerHTML = '';
          seasonShotMapEl.innerHTML = window.ShotMapEngine.renderShotMapBlock(window.ShotMapEngine.computeShotMap(seasonMatches));
          return;
        }
        const block = window.OpponentScoutEngine.computeOpponentBlock(seasonMatches, group.sessionIndexes, seasonPSCacheGet());
        if (seasonShotMapSummaryEl) seasonShotMapSummaryEl.innerHTML = window.OpponentScoutEngine.renderScoutStripHtml(block);
        seasonShotMapEl.innerHTML = block.shotMap
          ? window.ShotMapEngine.renderShotMapBlock(block.shotMap)
          : '<div class="event-empty">Shot map engine not loaded (src/shot-map.js).</div>';
      }
    } catch (err) {
      console.error('Season shot map: engine error', err);
      seasonShotMapEl.innerHTML = '<div class="event-empty">Shot map error: ' + escapeHtml(String(err && err.message || err)) + '</div>';
    }
  }

  // Data-quality panel (fresh-menu item 3, PitchLog-DATA-QUALITY-PANEL-v1.0):
  // one view of what's missing across the loaded matches — unlocated shots,
  // unlinked presses, unrecorded opponent lines. Every number is a tally of
  // an existing engine's output (window.DataQualityEngine — a projection,
  // never a second implementation); the panel reports, it never edits. The
  // K1 self-disabling law: engine absent → the honest one-line note, the
  // rest of the Season view renders exactly as today.
  function renderSeasonDataQuality() {
    if (!seasonDataQualityEl) return;
    const hasEngine = !!(window.DataQualityEngine &&
      typeof window.DataQualityEngine.computeDataQuality === 'function' &&
      typeof window.DataQualityEngine.renderDataQualityPanel === 'function');
    if (!hasEngine) {
      seasonDataQualityEl.innerHTML =
        '<div class="event-empty">Data-quality engine not loaded (src/data-quality.js).</div>';
      return;
    }
    if (seasonMatches.length === 0) {
      seasonDataQualityEl.innerHTML =
        '<div class="event-empty">Load one or more match sessions above to see the data-quality view.</div>';
      return;
    }
    try {
      const model = window.DataQualityEngine.computeDataQuality(seasonMatches);
      seasonDataQualityEl.innerHTML = window.DataQualityEngine.renderDataQualityPanel(model);
    } catch (err) {
      console.error('Season data quality: engine error', err);
      seasonDataQualityEl.innerHTML =
        '<div class="event-empty">Data-quality error: ' + escapeHtml(String(err && err.message || err)) + '</div>';
    }
  }

  // Shared season export pipeline (PR #28 — register P3 item 4d, phase 2;
  // MD (fresh-menu item 2) — the extraction): guards → PS → per-player raw
  // event slices → SeasonCsvEngine over the GIVEN sessions. ONE gathering
  // implementation feeding THREE surfaces — the player×match CSV button and
  // the coach report button (both over ALL loaded seasonMatches via
  // computeSeasonExport), and the match-day report (over the ONE clicked
  // session — scoping at the source, never key-matching; the clicked session
  // IS the match). The PS object is recomputed from the given matches (same
  // deterministic engine the season view renders from) and consumed
  // READ-ONLY; nothing is recomputed here and no engine is modified. Returns
  // { ok: true, csv, PS, rows } or { ok: false, toast?, silent? } — the
  // caller owns the feedback (same toast texts as before the refactor, via
  // the label).
  async function buildSeasonCsvFrom(matches, label) {
    if (!Array.isArray(matches) || matches.length === 0) {
      return { ok: false, toast: 'Nothing to export — no season matches are loaded. Add match sessions in the season view first.' };
    }
    if (!window.SeasonCsvEngine || typeof window.SeasonCsvEngine.buildSeasonPlayerCsv !== 'function') {
      return { ok: false, silent: true }; // engine-wiring guards stay silent — app defects, not analyst-actionable
    }
    if (!window.PlayerSeasonEngine || typeof window.PlayerSeasonEngine.computeSeason !== 'function') {
      return { ok: false, silent: true };
    }
    let PS;
    try {
      PS = window.PlayerSeasonEngine.computeSeason(matches);
    } catch (err) {
      console.error('Season export: season engine error', err);
      // R2-A: report the failure — the analyst previously got silence.
      return { ok: false, toast: label + ' failed: ' + (err && err.message ? err.message : 'season engine error') + '.' };
    }
    let csv;
    try {
      // Stage 8 (spec §10): per-player raw event slices for the measured
      // tail columns — grouped by the SAME identity the PS core uses (raw
      // ev.playerId; names resolve per session, never merged). The counts
      // themselves come from window.PassEndEngine inside the export module
      // (never a second implementation).
      const eventsByPlayer = {};
      matches.forEach((m) => {
        (Array.isArray(m.events) ? m.events : []).forEach((ev) => {
          const pid = (ev && typeof ev.playerId === 'string' && ev.playerId) ? ev.playerId : null;
          if (!pid) return;
          if (!eventsByPlayer[pid]) eventsByPlayer[pid] = [];
          eventsByPlayer[pid].push(ev);
        });
      });
      // DM-1b (spec §8.6): the linked tail columns need PER-SESSION raw
      // event arrays (liveness resolves within one session — event ids
      // restart every session, so the season-wide per-player slices above
      // would falsely resolve cross-session ids).
      const eventsBySession = matches.map((m) => (Array.isArray(m.events) ? m.events : []));
      // DM-2b (§10.3): the recorded opponent lines PER SESSION, parallel to
      // eventsBySession (same index = same session) — the line-break cells'
      // measurement reference. The map is passed through verbatim (the
      // counter degrades honestly on dead values); absent → null.
      const linesBySession = matches.map((m) => (m && m.opponentLines !== undefined ? m.opponentLines : null));
      csv = window.SeasonCsvEngine.buildSeasonPlayerCsv(PS, { eventsByPlayer, eventsBySession, linesBySession });
    } catch (err) {
      console.error('Season export: export module error', err);
      return { ok: false, toast: label + ' failed: ' + (err && err.message ? err.message : 'export module error') + '.' };
    }
    if (!csv) {
      return { ok: false, toast: label + ' failed: no CSV produced.' };
    }
    // R2-A: data rows = one player×match record each + one SEASON_SUMMARY
    // row per player — the toast row count matches the CSV's data rows.
    const summaryCount = Array.isArray(PS.playerOrder) ? PS.playerOrder.length : 0;
    const recordCount = Array.isArray(PS.playerMatchRecords) ? PS.playerMatchRecords.length : 0;
    const rows = recordCount + summaryCount;
    if (rows === 0) {
      return { ok: false, toast: 'Nothing to export — the loaded season matches contain no players.' };
    }
    return { ok: true, csv, PS, rows };
  }

  // The SEASON surface of the shared pipeline (PR #28 shape, unchanged
  // behavior): every loaded match session. The match-day report below calls
  // the same core with the ONE clicked session (the MD scoping law).
  async function computeSeasonExport(label) {
    return buildSeasonCsvFrom(seasonMatches, label);
  }

  // Season player CSV export (PSD-V2, Phase E): one row per player×match plus
  // one SEASON_SUMMARY row per player, exact column layout
  // (src/season-csv.js — window.SeasonCsvEngine) via the shared pipeline. The
  // legacy event-dump export above is intentionally untouched (PSD §12.3
  // default: add alongside, never replace).
  btnExportSeasonPlayerCsv.addEventListener('click', async () => {
    const R = await computeSeasonExport('Season player CSV export');
    if (!R.ok) {
      if (R.toast) showAutosaveToast(R.toast);
      return;
    }
    await exportCsvFile('season-player', R.csv, R.rows);
  });

  // Season coach report (register P3 item 4d, phase 2 — PR #28): the SAME
  // pipeline's CSV string rendered to a self-contained print-ready HTML
  // report by src/season-report.js (window.SeasonReport — parse → aggregate
  // → render; zero dependencies, deterministic), then saved via the
  // exportDashboardPdf convention (main owns the save dialog, writes the
  // file, and opens it — the default browser IS the preview). Team label
  // from the optional input (remembered in localStorage; empty → the
  // engine's neutral default). Canceled save stays silent; failures toast
  // with the original error message.
  if (btnExportSeasonCoachReport) {
    try {
      seasonReportTeamNameInput.value = localStorage.getItem('pitchlog-season-report-team') || '';
    } catch (e) { /* storage unavailable — the label simply starts empty */ }
    btnExportSeasonCoachReport.addEventListener('click', async () => {
      const teamLabel = (seasonReportTeamNameInput.value || '').trim();
      try { localStorage.setItem('pitchlog-season-report-team', teamLabel); } catch (e) { /* same */ }
      const R = await computeSeasonExport('Coach report');
      if (!R.ok) {
        if (R.toast) showAutosaveToast(R.toast);
        return;
      }
      if (!window.SeasonReport || typeof window.SeasonReport.renderReport !== 'function') return;
      let html;
      try {
        const parsed = window.SeasonReport.parseSeasonCsv(R.csv);
        html = window.SeasonReport.renderReport(window.SeasonReport.aggregate(parsed), {
          team: teamLabel || null,
          season: null // the engine derives the season label from the export dates
        });
      } catch (err) {
        console.error('Coach report: report engine error', err);
        showAutosaveToast('Coach report failed: ' + (err && err.message ? err.message : 'report engine error') + '.');
        return;
      }
      let result = null;
      try {
        result = await window.matchtag.exportReportHtml(html, 'season-coach-report.html');
      } catch (err) {
        showAutosaveToast('Coach report failed: ' + (err && err.message ? err.message : String(err)) + '.');
        return;
      }
      if (!result || result.canceled) {
        if (result && result.error) showAutosaveToast('Coach report failed: ' + result.error + '.');
        return; // user canceled the save dialog — no feedback, no file
      }
      const savedName = result.filePath ? String(result.filePath).split(/[\\/]/).pop() : 'report';
      showAutosaveToast('Coach report saved: ' + savedName + ' (' + R.rows + ' rows in) — opened in your browser. Print to PDF from there (A4).');
    });
  }

  // Match-day report (fresh-menu item 2, register MD — the coach-report
  // engine SCOPED TO ONE MATCH): each loaded match row's Report button runs
  // the SAME export pipeline over the ONE clicked session (scoping at the
  // source — the clicked session IS the match; never key-matching, never
  // look-alike merging), then MatchDayReport.buildMatchDay (which parses via
  // SeasonReport.parseSeasonCsv — one parser) → renderMatchDayReport → the
  // exportReportHtml save-and-open convention (main owns the dialog). The
  // team label comes from the SAME input the coach report reads — one label
  // for all report surfaces (the coach flow stays the persistence point).
  // Canceled save stays silent; failures toast with the original message
  // (the coach-report conventions). found:false toasts the engine's own
  // reason — an honest data state, never an empty report page.
  async function runMatchDayReport(m) {
    if (!window.MatchDayReport ||
        typeof window.MatchDayReport.buildMatchDay !== 'function' ||
        typeof window.MatchDayReport.renderMatchDayReport !== 'function') {
      return; // the K1 law — never a dead click (the button is absent anyway)
    }
    const R = await buildSeasonCsvFrom([m], 'Match report');
    if (!R.ok) {
      if (R.toast) showAutosaveToast(R.toast);
      return;
    }
    if (!window.SeasonReport || typeof window.SeasonReport.parseSeasonCsv !== 'function') {
      return; // engine-wiring guard stays silent — an app defect, not analyst-actionable
    }
    let html;
    try {
      const model = window.MatchDayReport.buildMatchDay(R.csv);
      if (!model || model.found !== true) {
        showAutosaveToast('Match report: ' + (model && model.reason ? model.reason : 'no match rows in the export') + '.');
        return;
      }
      const teamLabel = (seasonReportTeamNameInput && seasonReportTeamNameInput.value) ? seasonReportTeamNameInput.value.trim() : '';
      html = window.MatchDayReport.renderMatchDayReport(model, { team: teamLabel || null });
    } catch (err) {
      console.error('Match report: report engine error', err);
      showAutosaveToast('Match report failed: ' + (err && err.message ? err.message : 'report engine error') + '.');
      return;
    }
    let result = null;
    try {
      result = await window.matchtag.exportReportHtml(html, 'match-day-report.html');
    } catch (err) {
      showAutosaveToast('Match report failed: ' + (err && err.message ? err.message : String(err)) + '.');
      return;
    }
    if (!result || result.canceled) {
      if (result && result.error) showAutosaveToast('Match report failed: ' + result.error + '.');
      return; // user canceled the save dialog — no feedback, no file
    }
    const savedName = result.filePath ? String(result.filePath).split(/[\\/]/).pop() : 'report';
    showAutosaveToast('Match report saved: ' + savedName + ' (' + R.rows + ' rows in) — opened in your browser. Print to PDF from there (A4).');
  }

  // ---------- Session save / load ----------

  // saveSession(): writes the current session to a user-chosen JSON file.
  // Returns true if saved, false if the user canceled the save dialog.
  // On success, marks the session clean and clears the autosave so it
  // never clobbers the deliberately-saved file.
  async function saveSession() {
    // R3-A: the matchday roster rides in the session payload (optional
    // schema-v4 field — see src/roster.js). Main stamps __schemaVersion and
    // writes the payload opaquely, so the field persists without any
    // main-process change.
    const sessionData = { videoPath: currentVideoPath, tags, events, squad, matchInfo, matchClock, matchRoster, linkWindowSec, opponentLines };
    const result = await window.matchtag.saveSession(sessionData);
    if (!result || result.canceled) return false;
    // Manual save succeeded — the saved file is now the source of truth.
    // Clear the autosave so it never clobbers a deliberately-saved session.
    setClean();
    await clearAutosave();
    return true;
  }

  btnSaveSession.addEventListener('click', saveSession);

  // doLoadSession(): the actual load flow (file dialog via IPC, then state
  // replacement). Extracted from the btnLoadSession click handler so the
  // handler can guard it with the unsaved-changes confirmation below. The
  // flow itself is the pre-guard load behavior, preserved: parse and
  // restore events / matchInfo / matchClock (stopped on load) / video /
  // filters, then mark the session clean and clear the autosave (the
  // loaded file is the new source of truth). The squad-reconciliation
  // block in the middle is new with the guard change — see its comment.
  async function doLoadSession() {
    const data = await window.matchtag.loadSession();
    if (!data) return;

    tags = Array.isArray(data.tags) && data.tags.length
      ? data.tags.map(normalizeTagFields) // R2-E Phase 1: sanitize optional customization fields
      : tags;
    // P6 (2027-01-01): restore the Stage 8 `endPoint` capability flag an
    // embedded pre-Stage-8 library never carried (the v6/v7/v8 subsumption
    // law — additive, idempotent; an explicit false survives). The
    // migration early-returns on current-version files (the MG7 law), so
    // THIS site owns the restore for v5+ files whose library was carried
    // from an old working set. Absent module -> exactly today's load.
    if (window.SessionSchema && typeof window.SessionSchema.upgradeTagsV5 === 'function') {
      tags = window.SessionSchema.upgradeTagsV5(tags);
    }
    // R2-E Phase 3: the loaded session's embedded tag definitions are
    // AUTHORITATIVE for this session's historical data — the working set
    // is now session-scoped. The GLOBAL library (tags.json) is NOT
    // touched by a load (ruling 3); subsequent tag ops still persist to
    // it (ruling 1). The session's set becomes the autosave baseline.
    tagsScope = 'session';
    captureTagsBaseline();
    events = Array.isArray(data.events)
      ? data.events.map((ev) => ({
          ...ev,
          subtype: ev.subtype ?? null,
          qualifiers: ev.qualifiers ?? {},
          location: ev.location ?? null,
          playerId: ev.playerId ?? null,
          playerOffId: ev.playerOffId ?? null,
          playerOnId: ev.playerOnId ?? null,
          side: ev.side ?? null,
          isInterval: ev.isInterval ?? false
        }))
      : [];
    nextEventId = events.reduce((max, ev) => Math.max(max, ev.id + 1), 1);

    activeIntervals = {};

    // --- Squad reconciliation (manual load) -----------------------------
    // The session file embeds the squad it was saved with. The local squad
    // normally wins — it is auto-persisted on every change and at least as
    // up-to-date on this machine (same policy as autosave recovery, which
    // also never replaces the current squad). But a session saved on
    // another machine, or before a squad edit here, can reference players
    // the current squad no longer has — those events would silently
    // render as "Unknown player". When that happens, restore the missing
    // REFERENCED players from the embedded squad (strictly additive: no
    // local player is replaced or removed, unreferenced embedded players
    // are not merged), and warn about any references still unresolvable
    // afterwards, using the same integrity helper and toast channel as
    // the recovery path. Notices are shown at the END of the load (below)
    // because clearAutosave() hides the autosave toast.
    let restoredCount = 0;
    let stillMissing = null;
    const embeddedSquad = Array.isArray(data.squad) ? data.squad : [];
    if (embeddedSquad.length > 0) {
      const missing = window.Integrity.findMissingPlayerRefs(
        events,
        squad.map((p) => String(p.id))
      );
      if (missing.missingIds.length > 0) {
        const localIds = new Set(squad.map((p) => String(p.id)));
        const embeddedById = new Map();
        embeddedSquad.forEach((p) => {
          if (p && typeof p === 'object' && typeof p.id === 'string' && p.id) {
            embeddedById.set(String(p.id), { id: String(p.id), number: p.number || '', name: p.name || '' });
          }
        });
        missing.missingIds.forEach((pid) => {
          if (localIds.has(pid)) return;
          const player = embeddedById.get(pid);
          if (player) {
            squad.push(player);
            localIds.add(pid);
            restoredCount++;
          }
        });
        stillMissing = window.Integrity.findMissingPlayerRefs(
          events,
          squad.map((p) => String(p.id))
        );
      }
    }
    // ---------------------------------------------------------------------

    matchInfo = data.matchInfo && typeof data.matchInfo === 'object'
      ? { ...blankMatchInfo(), ...data.matchInfo }
      : blankMatchInfo();
    // R3-A: restore the matchday roster. Legacy v4 files (saved before
    // R3-A) have no matchRoster field — normalizeMatchRoster(undefined)
    // yields the canonical EMPTY roster, so they load exactly as before.
    // Entries are never manufactured from the loaded events (the
    // normalizer only reads raw.our / raw.opponent). The loaded file is
    // the new source of truth; doLoadSession ends with setClean().
    matchRoster = window.Roster.normalizeMatchRoster(data.matchRoster);
    // DM-1b (§8.4): restore the auto-link window (finite number verbatim;
    // absent or non-numeric → the default 10 — never coerced).
    linkWindowSec = readLinkWindowSec(data.linkWindowSec);
    // DM-2b (§10.1): restore the recorded opponent lines (live entries only;
    // absent/non-object → null = no coverage).
    opponentLines = readOpponentLines(data.opponentLines);
    renderMatchSummary();

    // Restore match clock (merged onto blank; stopped on load)
    if (data.matchClock && typeof data.matchClock === 'object') {
      matchClock = { ...blankMatchClock(), ...data.matchClock };
      matchClock.clockRunning = false;
      matchClock.clockStartedAt = null;
    } else {
      matchClock = blankMatchClock();
    }
    renderMatchClock();
    renderTeamSelector();
    renderPlayerSelector();
    renderSequenceControls();
    renderScoreboard();
    renderVideoOffset();

    if (data.videoPath && data.videoUrl) loadVideoFromPath(data.videoPath, data.videoUrl);

    lastLoggedEventId = null;
    updateUndoButton();

    eventSearchTerm = '';
    eventSearchInput.value = '';
    eventTypeFilterValue = '__all__';
    populateEventTypeFilter();

    renderTagButtons();
    renderEventList();

    // Manual load succeeded — the loaded file is now the source of truth.
    // Clear the autosave so it never clobbers a deliberately-loaded session.
    // (loadVideoFromPath above may have called markAutosaveDirty +
    // scheduleAutosave; setClean + clearAutosave cancel that pending
    // write and delete the autosave file.)
    setClean();
    await clearAutosave();

    // End-of-load notices, shown AFTER clearAutosave() (which hides the
    // autosave toast) so they stay visible. Restored players are persisted
    // here too — also after the autosave clear — so a persist failure
    // keeps its own toast from persistSquad().
    const notices = [];
    if (restoredCount > 0) {
      const persisted = await persistSquad();
      if (persisted) {
        notices.push(
          restoredCount + (restoredCount === 1 ? ' missing player was' : ' missing players were') +
          ' restored from the loaded session\u2019s squad.'
        );
      }
      // If persistSquad() failed it already showed its own error toast;
      // the still-missing warning below still applies.
    }
    if (stillMissing && stillMissing.affectedEvents > 0) {
      notices.push(
        stillMissing.affectedEvents + ' loaded ' + (stillMissing.affectedEvents === 1 ? 'event references' : 'events reference') +
        ' ' + (stillMissing.missingIds.length === 1 ? 'a player' : stillMissing.missingIds.length + ' players') +
        ' not currently in your squad.'
      );
    }
    if (notices.length > 0) showAutosaveToast(notices.join(' '));
  }

  // btnLoadSession — data-loss guard. Loading replaces the current tags,
  // events, match info and score AND clears the autosave safety net, so
  // clicking it while the session has unsaved changes must be an explicit,
  // confirmed choice instead of a silent destroy. Same predicate as the
  // safe-close guard (sessionDirty alone — deliberately conservative: a
  // dirty-but-trivial state still gets the prompt rather than a silent
  // replace).
  btnLoadSession.addEventListener('click', async () => {
    if (sessionDirty) {
      showLoadConfirmModal();
      return;
    }
    await doLoadSession();
  });

  // ---------- Load-session confirmation modal ----------

  function showLoadConfirmModal() {
    if (loadConfirmModal) loadConfirmModal.style.display = 'flex';
  }

  function hideLoadConfirmModal() {
    if (loadConfirmModal) loadConfirmModal.style.display = 'none';
  }

  // Cancel: keep the current session exactly as it is. The dirty flag, the
  // pending debounced autosave and the autosave file are all untouched —
  // the autosave safety net keeps protecting the unsaved work.
  if (btnLoadConfirmCancel) {
    btnLoadConfirmCancel.addEventListener('click', () => {
      hideLoadConfirmModal();
    });
  }

  // Proceed: the user explicitly accepted discarding the unsaved work —
  // run the load flow (same behavior as loading from a clean session).
  if (btnLoadConfirmProceed) {
    btnLoadConfirmProceed.addEventListener('click', async () => {
      hideLoadConfirmModal();
      await doLoadSession();
    });
  }

  // ---------- CSV export ----------

  btnExportCsv.addEventListener('click', async (e) => {
    // Shift+Click is owned exclusively by the full-analysis listener attached
    // further below; bail out here so exactly ONE export runs per click.
    // (Previously both listeners fired on Shift+Click, opening two save
    // dialogs / two exports.)
    if (e.shiftKey) return;
    // R2-A: empty-export guard — a header-only file is misleading; the
    // analyst gets an explicit "nothing to export" message instead.
    if (events.length === 0) {
      showAutosaveToast('Nothing to export — no tagged events in this match yet.');
      return;
    }
    const header = 'timecode,seconds,end_timecode,end_seconds,duration_seconds,label,side,player_number,player_name,player_off_number,player_off_name,player_on_number,player_on_name,subtype,qualifiers,location_zone,location_x,location_y,outcome,end_location_zone,end_location_x,end_location_y';
    const rows = events.map((ev) => {
      const qualifiersStr = Object.entries(ev.qualifiers || {})
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}: ${v}`)
        .join('; ');
      const zone = ev.location ? locationZone(ev.location.x, ev.location.y) : '';
      const x = ev.location ? ev.location.x.toFixed(3) : '';
      const y = ev.location ? ev.location.y.toFixed(3) : '';
      // Stage 8 (spec §9): end-location tail columns — same zone model and
      // same 3-decimal cell format as the start columns; empty when not set.
      const endZone = ev.endLocation ? locationZone(ev.endLocation.x, ev.endLocation.y) : '';
      const endX = ev.endLocation ? ev.endLocation.x.toFixed(3) : '';
      const endY = ev.endLocation ? ev.endLocation.y.toFixed(3) : '';
      const endTime = ev.isInterval ? ev.endTime : ev.time;
      const duration = ev.isInterval ? (ev.endTime - ev.startTime) : 0;
      return [
        formatTimecode(ev.time, true),
        ev.time.toFixed(1),
        formatTimecode(endTime, true),
        endTime.toFixed(1),
        duration.toFixed(1),
        csvEscape(ev.label),
        csvEscape(ev.side || ''),
        csvEscape((() => { const p = resolvePlayer(ev.playerId); return p ? (p.number || '') : ''; })()),
        csvEscape((() => { const p = resolvePlayer(ev.playerId); return p ? p.name : ''; })()),
        csvEscape((() => { const p = resolvePlayer(ev.playerOffId); return p ? (p.number || '') : ''; })()),
        csvEscape((() => { const p = resolvePlayer(ev.playerOffId); return p ? p.name : ''; })()),
        csvEscape((() => { const p = resolvePlayer(ev.playerOnId); return p ? (p.number || '') : ''; })()),
        csvEscape((() => { const p = resolvePlayer(ev.playerOnId); return p ? p.name : ''; })()),
        csvEscape(ev.subtype || ''),
        csvEscape(qualifiersStr),
        csvEscape(zone),
        x,
        y,
        // R1: first-class outcome as the final column (appended — every
        // pre-existing column keeps its position; '' for null/absent).
        csvEscape(outcomeCsvValue(ev)),
        // Stage 8: end-location tail columns (order frozen — appended only).
        csvEscape(endZone),
        endX,
        endY
      ].join(',');
    });
    const csv = [header, ...rows].join('\n');
    await exportCsvFile('match-events', csv, events.length);
  });

  function csvEscape(value) {
    const str = String(value);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  // ---------- Clip playlist export (ffmpeg script) ----------

  function sanitizeFilename(str) {
    const cleaned = str.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
    return cleaned || 'event';
  }

  function openClipExportModal() {
    // R2-B: explicit empty-guard feedback (closes the R2-A deferred item) —
    // a silent return left the analyst with no idea why nothing happened.
    // Same pattern and wording family as the four CSV export guards.
    if (!currentVideoPath) {
      showAutosaveToast('Nothing to export — no video is loaded. Open a match video first.');
      return;
    }
    if (events.length === 0) {
      showAutosaveToast('Nothing to export — no tagged events in this match yet.');
      return;
    }
    clipPreRoll.value = '5';
    clipPostRoll.value = '8';
    clipExportModal.style.display = 'flex';
  }

  function closeClipExportModal() {
    clipExportModal.style.display = 'none';
  }

  // R2-B: document the two-file output on the button itself (same pattern
  // as the CSV export buttons after R2-A).
  btnExportClips.title = 'Writes clip_playlist.csv (UTF-8 with BOM) and cut_clips.bat (an ffmpeg script) into a folder you choose. Full column reference: docs/export-data-dictionary.md';

  btnExportClips.addEventListener('click', openClipExportModal);
  btnCancelClipExport.addEventListener('click', closeClipExportModal);

  btnConfirmClipExport.addEventListener('click', async () => {
    const preRoll = Math.max(0, parseFloat(clipPreRoll.value) || 0);
    const postRoll = Math.max(0, parseFloat(clipPostRoll.value) || 0);
    const duration = (getDuration() && isFinite(getDuration())) ? getDuration() : null;

    const clips = events.map((ev, idx) => {
      const coreStart = ev.isInterval ? ev.startTime : ev.time;
      const coreEnd = ev.isInterval ? ev.endTime : ev.time;
      const start = Math.max(0, coreStart - preRoll);
      const rawEnd = coreEnd + postRoll;
      const end = duration != null ? Math.min(duration, rawEnd) : rawEnd;
      const fileName = `clip_${String(idx + 1).padStart(3, '0')}_${sanitizeFilename(ev.label)}.mp4`;
      return { index: idx + 1, label: ev.label, detail: eventDetailText(ev), start, end, fileName };
    });

    // CSV reference
    const csvHeader = 'clip,label,details,start_timecode,end_timecode,duration_seconds,filename';
    const csvRows = clips.map((c) => [
      c.index,
      csvEscape(c.label),
      csvEscape(c.detail),
      formatTimecode(c.start, true),
      formatTimecode(c.end, true),
      (c.end - c.start).toFixed(1),
      c.fileName
    ].join(','));
    const csv = [csvHeader, ...csvRows].join('\n');

    // Windows batch script: cuts each clip with ffmpeg, then merges them into one reel
    const lines = [];
    lines.push('@echo off');
    lines.push('chcp 65001 >nul');
    lines.push('REM Generated by MatchTag. Run this from inside the folder it was saved to.');
    lines.push('setlocal enabledelayedexpansion');
    lines.push('');
    lines.push('where ffmpeg >nul 2>nul');
    lines.push('if errorlevel 1 (');
    lines.push('  echo ffmpeg was not found on this computer.');
    lines.push('  echo Install it first: run "winget install ffmpeg" in Command Prompt, then try again.');
    lines.push('  pause');
    lines.push('  exit /b 1');
    lines.push(')');
    lines.push('');
    lines.push(`set "SOURCE=${currentVideoPath}"`);
    lines.push('mkdir clips 2>nul');
    lines.push('');

    clips.forEach((c) => {
      lines.push(`echo Cutting clip ${c.index} of ${clips.length}: ${c.label}...`);
      lines.push(`ffmpeg -y -ss ${c.start.toFixed(2)} -i "%SOURCE%" -t ${(c.end - c.start).toFixed(2)} -c:v libx264 -c:a aac "clips\\${c.fileName}"`);
      lines.push('');
    });

    lines.push('echo Building the combined clip list...');
    lines.push('(');
    clips.forEach((c) => {
      lines.push(`  echo file 'clips/${c.fileName}'`);
    });
    lines.push(') > concat_list.txt');
    lines.push('');
    lines.push('echo Merging into one highlight reel...');
    lines.push('ffmpeg -y -f concat -safe 0 -i concat_list.txt -c copy highlight_reel.mp4');
    lines.push('');
    lines.push('echo Done. See highlight_reel.mp4 and the clips folder.');
    lines.push('pause');

    const script = lines.join('\r\n');

    const result = await window.matchtag.exportClipPlaylist({ csv, script });
    closeClipExportModal();
    if (result && !result.canceled) {
      window.alert(`Saved clip_playlist.csv and cut_clips.bat to:\n${result.dir}\n\nDouble-click cut_clips.bat there to build the highlight reel.`);
    }
  });

  // ---------- Dirty state, autosave, recovery, and safe close ----------
  //
  // `sessionDirty` is the single source of truth for "the current session
  // has unsaved changes". It is set true by setDirty() (called from every
  // state mutation point) and false by setClean() (called after manual
  // save, manual load, or discarding recovery). The autosave timer, the
  // dirty indicator in the top bar, and the close-protection modal all
  // key off this one flag, so they can never drift out of sync.
  //
  // The autosave file at userData/autosave.json mirrors the working
  // session. It is written (debounced) after every state mutation and
  // flushed synchronously on window close. On startup, if the file
  // exists, a recovery modal offers to restore the work.
  //
  // The autosave is cleared after a successful manual save or load so it
  // never clobbers a deliberately-saved session.
  //
  // Design notes:
  //   - `sessionDirty` drives: the dirty indicator UI, the autosave
  //     schedule, and the close-protection modal.
  //   - The debounced write (AUTOSAVE_DEBOUNCE_MS = 1500ms) coalesces
  //     rapid tagging into a single disk write.
  //   - On window close, beforeunload fires a synchronous flush so the
  //     write completes before the renderer is torn down.
  //   - If a write fails, a non-blocking toast is shown; the previous
  //     valid autosave (if any) is left intact (atomic write = temp +
  //     rename).
  //   - Safe close: the main process intercepts the OS close event and
  //     sends 'close:requested' to the renderer. If sessionDirty is true,
  //     the renderer shows the unsaved-changes modal (Save / Don't save /
  //     Cancel). The renderer then either calls closeProceed() (Save or
  //     Don't save) or does nothing (Cancel = stay open).

  let sessionDirty = false;
  let autosaveTimer = null;
  let autosaveWriteInFlight = false;
  // F1.3: promise of the async autosave write that is currently in flight
  // (null when none). clearAutosave() drains it before sending the delete so
  // the delete can never land in main before a pending write settles.
  let autosaveWritePromise = null;
  // F1.3: session-replacement counter. Bumped by clearAutosave() — the
  // "autosave is being cleared because the session was saved/loaded/"
  // discarded" barrier. performAutosave() captures the epoch when it starts
  // a write; if the epoch changed by the time the write settles, the
  // completion belongs to an obsolete session and is discarded (no flags,
  // no toast, no reschedule).
  let autosaveEpoch = 0;
  let autosaveLastWriteFailed = false;
  let autosaveLastWriteError = '';
  let recoveryModalVisible = false;
  let pendingRecoveryData = null;
  let unsavedConfirmVisible = false;
  let pendingCloseResolution = null; // 'save' | 'discard' | null
  const AUTOSAVE_DEBOUNCE_MS = 1500;

  // ---------- Dirty-state indicator ----------

  function renderDirtyIndicator() {
    if (!dirtyIndicator) return;
    if (sessionDirty) {
      dirtyIndicator.classList.remove('dirty-clean');
      dirtyIndicator.classList.add('dirty-dirty');
      if (dirtyLabel) dirtyLabel.textContent = 'Unsaved';
      dirtyIndicator.title = 'You have unsaved changes. Save before closing to keep them.';
    } else {
      dirtyIndicator.classList.remove('dirty-dirty');
      dirtyIndicator.classList.add('dirty-clean');
      if (dirtyLabel) dirtyLabel.textContent = 'Saved';
      dirtyIndicator.title = 'No unsaved changes.';
    }
  }

  // ---------- F2.4: Touchline autosave telemetry (read-only binding) ----------
  // renderTouchlineSaveStatus() (see the Touchline Mode section below) has
  // existed since the original build but was never invoked — the header
  // status was decorative (previously deferred defect #8). F2.4 wires it to
  // the REAL autosave lifecycle as a pure observer:
  //   saving = sessionDirty — debounce armed or a write is in flight
  //            → "SAVING..." (pending: data not yet on disk)
  //   saved  = the debounced autosave write landed OK (data safely on disk)
  //            → "✓ SAVED". Also used when the session is clean / has no
  //            autosavable work (nothing pending, nothing at risk) and
  //            after a manual save / load / discard (new source of truth).
  //   error  = the last write failed (the toast already explains why)
  //            → "⚠ SAVE ERROR"
  // The debounce timer, write IPC, epoch guards, and failure toast are
  // untouched — this only OBSERVES lifecycle transitions and paints one
  // <span> in the Touchline header. The equality guard means rapid-fire
  // tagging (setDirty fires on every logged event) performs ZERO DOM work
  // after the first saving transition, and no Touchline grid is ever
  // rebuilt by telemetry: only the indicator's own text/class change.
  let touchlineSaveStatusState = 'saved'; // matches the static markup at boot

  function updateTouchlineSaveStatus(status) {
    if (touchlineSaveStatusState === status) return; // no DOM work unless changed
    touchlineSaveStatusState = status;
    renderTouchlineSaveStatus(status);
  }

  // setDirty(): mark the session as having unsaved changes. Called from
  // every state mutation point. Also schedules the debounced autosave.
  // Idempotent: calling it when already dirty just reschedules the
  // autosave (effectively resetting the debounce timer).
  function setDirty() {
    if (recoveryModalVisible) return; // don't touch state while recovery prompt is up
    if (unsavedConfirmVisible) return; // don't touch state while close-confirm is up
    const wasClean = !sessionDirty;
    sessionDirty = true;
    if (wasClean) renderDirtyIndicator();
    updateTouchlineSaveStatus('saving'); // F2.4 telemetry (no-op unless changed)
    scheduleAutosave();
  }

  // setClean(): mark the session as clean (no unsaved changes). Used
  // after manual save, manual load, or discarding recovery. Cancels any
  // pending debounced autosave and updates the indicator.
  function setClean() {
    const wasDirty = sessionDirty;
    sessionDirty = false;
    clearAutosaveTimer();
    if (wasDirty) renderDirtyIndicator();
    updateTouchlineSaveStatus('saved'); // F2.4: clean — nothing pending / at risk
  }

  // Build the data payload that gets written to autosave.json. Same shape
  // as a manual session save, plus a single __savedAt ISO timestamp so the
  // recovery modal can show when the work was last preserved.
  function buildAutosaveData() {
    return {
      __savedAt: new Date().toISOString(),
      videoPath: currentVideoPath,
      tags,
      events,
      squad,
      matchInfo,
      matchClock,
      // R3-A: the matchday roster is autosaved with the rest of the
      // session (and restored by the recovery path below).
      matchRoster,
      // DM-1b (§8.4): the auto-link window rides the autosave payload like
      // every other session-level state.
      linkWindowSec,
      // DM-2b (§10.1): the recorded opponent lines ride the autosave payload
      // like every other session-level state (null when none recorded).
      opponentLines
    };
  }

  // Decide whether the current state is worth autosaving. If everything is
  // empty/default, there's nothing to recover, so we skip the write and
  // instead clear any stale autosave from a previous session.
  function hasAutosavableWork() {
    if (events.length > 0) return true;
    if (currentVideoPath) return true;
    if (tags.length !== tagsBaselineLength) return true;
    // R2-E Phase 3: in-place customization (rename, shortcut/colour/size
    // edit, deactivate/reactivate) does not change the array length —
    // compare the serialized set against the SESSION-START BASELINE so
    // those edits count as autosavable work (the Phase 1 goal), while a
    // customized LIBRARY — already durably persisted in tags.json — boots
    // clean instead of counting as phantom work.
    if (JSON.stringify(tags) !== tagsBaselineSignature) return true;
    if (JSON.stringify(matchInfo) !== JSON.stringify(blankMatchInfo())) return true;
    // R3-A: a non-empty matchday roster is autosavable work on its own —
    // a roster mutation on an otherwise fresh session must actually reach
    // the autosave file (not be discarded as "dirty but no work").
    if (!window.Roster.isEmptyMatchRoster(matchRoster)) return true;
    // Check matchClock state — if the match has started, the clock is running,
    // the score has changed, a team/player is selected, a sequence is active,
    // or the video offset is non-zero, there IS autosavable work.
    if (matchClock) {
      if (matchClock.clockRunning) return true;
      if (matchClock.clockBaseSeconds > 0) return true;
      if (matchClock.period !== 'PRE_MATCH') return true;
      if (matchClock.scoreFor > 0 || matchClock.scoreAgainst > 0) return true;
      if (matchClock.selectedPlayerId) return true;
      if (matchClock.activeSequenceId) return true;
      if (matchClock.videoSyncOffset !== 0) return true;
    }
    return false;
  }

  function clearAutosaveTimer() {
    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
  }

  // Legacy aliases kept so the existing mutation hooks (which call
  // markAutosaveDirty / markAutosaveClean) continue to work. They now
  // delegate to the unified setDirty / setClean, so the dirty indicator
  // and close protection stay in sync with the autosave.
  function markAutosaveDirty() { setDirty(); }
  function markAutosaveClean() { setClean(); }

  // Schedule a debounced autosave. Multiple rapid mutations coalesce into
  // a single write to avoid hammering the disk during fast tagging.
  function scheduleAutosave() {
    clearAutosaveTimer();
    if (!sessionDirty) return;
    if (!hasAutosavableWork()) {
      // Dirty but no actual work — clear any stale autosave from a previous
      // session. Async delete; failure is non-fatal.
      // F1.3: routed through clearStaleAutosaveFile() so the delete drains
      // any in-flight async write first (never races it in main).
      // F2.4: dirty but nothing worth persisting — the autosave channel
      // holds nothing at risk, so the status reads saved rather than
      // getting stuck on "SAVING..." (no write is ever armed here).
      updateTouchlineSaveStatus('saved');
      clearStaleAutosaveFile();
      return;
    }
    autosaveTimer = setTimeout(performAutosave, AUTOSAVE_DEBOUNCE_MS);
  }

  // F1.3: delete the autosave file (stale-cleanup path used by
  // scheduleAutosave when dirty-but-no-work). Waits for any in-flight async
  // write to settle BEFORE sending the delete, so the write's rename can
  // never land after the delete in main (no resurrection of stale data).
  // Best-effort: failures are non-fatal, same as before.
  async function clearStaleAutosaveFile() {
    if (autosaveWritePromise) {
      try { await autosaveWritePromise; } catch (e) { /* settled with a failure — fine */ }
    }
    try { await window.matchtag.autosaveDelete(); } catch (e) { /* best effort */ }
  }

  // Actually write the autosave. Async. Updates the failure flag for the
  // toast notification. Never throws — write failures are surfaced via the
  // toast, not as exceptions.
  async function performAutosave() {
    autosaveTimer = null;
    const epochAtStart = autosaveEpoch;
    if (autosaveWriteInFlight) {
      // Another write is in progress; reschedule for later — unless the
      // autosave was cleared meanwhile (F1.3): a cleared session must not
      // re-arm a write of the dead session's state.
      if (epochAtStart !== autosaveEpoch) return;
      autosaveTimer = setTimeout(performAutosave, AUTOSAVE_DEBOUNCE_MS);
      return;
    }
    autosaveWriteInFlight = true;
    const data = buildAutosaveData();
    // F1.3: keep the write's promise so clearAutosave()/
    // clearStaleAutosaveFile() can drain it before deleting the file. The
    // inner catch normalizes a rejected IPC into a {ok:false} result, so
    // the drain never throws.
    const writePromise = (async () => {
      try {
        return await window.matchtag.autosaveWrite(data);
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    })();
    autosaveWritePromise = writePromise;
    const result = await writePromise;
    autosaveWriteInFlight = false;
    autosaveWritePromise = null;
    // F1.3: if the autosave was cleared while this write was in flight (the
    // session was saved, loaded, or discarded), the completion belongs to
    // the obsolete session: perform NO state effects (no failure toast for
    // a session the user already left, no flag changes, no reschedule).
    if (epochAtStart !== autosaveEpoch) return;
    if (result && result.ok) {
      updateTouchlineSaveStatus('saved'); // F2.4: disk I/O landed — data is safe
      if (autosaveLastWriteFailed) {
        autosaveLastWriteFailed = false;
        autosaveLastWriteError = '';
        hideAutosaveToast();
      }
    } else {
      updateTouchlineSaveStatus('error'); // F2.4: reflect the failure without crashing
      const err = (result && result.error) || 'Unknown error';
      if (!autosaveLastWriteFailed || err !== autosaveLastWriteError) {
        autosaveLastWriteFailed = true;
        autosaveLastWriteError = err;
        showAutosaveToast('Autosave failed: ' + err + '. Please save your work manually.');
      }
    }
  }

  // Clear the autosave entirely (after manual save or load). Cancels any
  // pending debounced write and deletes the autosave file.
  //
  // F1.3 race guards (write/delete race, stale-completion race):
  //   1. The epoch bump invalidates any in-flight async write: when it
  //      settles, performAutosave() sees a stale epoch and performs NO state
  //      effects (no failure toast for the session the user just left, no
  //      reschedule).
  //   2. The write drain waits for the in-flight write to settle BEFORE the
  //      delete is sent, so in main the delete is applied strictly after
  //      the write — the write's rename can never resurrect the autosave
  //      file after the delete removed it.
  async function clearAutosave() {
    autosaveEpoch++; // invalidate in-flight write completions (stale = no-op)
    clearAutosaveTimer();
    if (autosaveWritePromise) {
      try { await autosaveWritePromise; } catch (e) { /* normalized inside — never throws */ }
    }
    autosaveLastWriteFailed = false;
    autosaveLastWriteError = '';
    hideAutosaveToast();
    try {
      await window.matchtag.autosaveDelete();
    } catch (e) { /* best effort */ }
  }

  // Synchronous flush for the beforeunload handler. The renderer is about
  // to be torn down, so we cannot use async IPC here. If there's unsaved
  // work, write it; otherwise clear any stale autosave.
  //
  // This runs as a safety net for hard kills (power loss, kill -9). For
  // graceful closes via the OS close button, the main process intercepts
  // the close via the 'close' event and the renderer shows the unsaved-
  // changes modal instead — see the safe-close wiring below. beforeunload
  // still fires in both cases (the renderer is going down), so this
  // flush is the last line of defense.
  function flushAutosaveSync() {
    if (recoveryModalVisible) return; // don't touch autosave while recovery prompt is up
    clearAutosaveTimer();
    let result = null;
    if (sessionDirty && hasAutosavableWork()) {
      const data = buildAutosaveData();
      result = window.matchtag.autosaveFlushSync(data);
    } else {
      // No unsaved work — clear any stale autosave so it doesn't surface a
      // spurious recovery prompt next startup.
      result = window.matchtag.autosaveFlushSync(null);
    }
    // F1.3: the flush result was previously discarded — a close-time write
    // failure silently lost the analyst's unsaved work. Main now also shows
    // a native error dialog on flush failure (the renderer is being torn
    // down, so a toast is unreliable there); this in-renderer handling is
    // the belt: it records the failure state and shows the toast if the
    // window somehow stays alive. Both success and failure return values
    // from main are consumed; a stub returning undefined is tolerated.
    // F2.4 telemetry: if the window somehow survives this attempted close,
    // the Touchline header status reflects the flush outcome.
    if (result && result.ok) updateTouchlineSaveStatus('saved');
    if (result && result.ok === false) {
      updateTouchlineSaveStatus('error');
      const err = (result && result.error) || 'Unknown error';
      autosaveLastWriteFailed = true;
      autosaveLastWriteError = err;
      showAutosaveToast('Autosave on close failed: ' + err + '. Unsaved tagging work may be lost — please save your work manually.');
    }
  }

  function showAutosaveToast(message) {
    if (!autosaveToast || !autosaveToastText) return;
    autosaveToastText.textContent = message;
    autosaveToast.style.display = 'flex';
  }

  function hideAutosaveToast() {
    if (!autosaveToast) return;
    autosaveToast.style.display = 'none';
  }

  // ---------- Recovery check (on startup) ----------

  async function checkForRecoverableAutosave() {
    let autosave = null;
    try {
      autosave = await window.matchtag.autosaveRead();
    } catch (e) {
      return; // can't read, can't recover
    }
    // R2-C-3 (F5/B5): the main process reports a corrupt/unreadable
    // autosave as { corrupt: true, path } — the file exists but couldn't
    // be read and was left untouched on disk. This branch must run BEFORE
    // the recovery path below: a corrupt result is a plain marker object,
    // not a session, so it must never reach showRecoveryModal(). Surface a
    // one-line notice with the exact location for manual inspection and
    // stop here.
    if (autosave && autosave.corrupt) {
      showAutosaveToast(
        'An autosave file exists but couldn\u2019t be read — left in place for manual inspection: ' +
        (autosave.path || 'unknown location')
      );
      return;
    }
    if (!autosave) return; // no autosave, no recovery needed
    showRecoveryModal(autosave);
  }

  function showRecoveryModal(autosave) {
    pendingRecoveryData = autosave;

    // Format the saved-at timestamp
    let savedAtStr = 'unknown time';
    if (autosave.__savedAt) {
      try {
        const d = new Date(autosave.__savedAt);
        if (!isNaN(d.getTime())) {
          savedAtStr = d.toLocaleString();
        }
      } catch (e) { /* ignore */ }
    }

    // Format the video filename
    let videoStr = 'No video';
    if (autosave.videoPath) {
      const basename = autosave.videoPath.split(/[\\/]/).pop();
      videoStr = basename || autosave.videoPath;
      if (autosave.__videoExists === false) {
        videoStr += ' (file not found)';
      }
    }

    // Count events
    const eventCount = Array.isArray(autosave.events) ? autosave.events.length : 0;

    // Pre-recovery warning: cross-check the autosave's events against the
    // currently loaded squad (the local squad wins over the autosave's squad
    // snapshot, so references can go missing if the squad changed since the
    // autosave was written). Surfaced here so the analyst knows BEFORE
    // choosing whether to recover.
    const missingRefs = window.Integrity.findMissingPlayerRefs(
      autosave.events,
      squad.map((p) => String(p.id))
    );
    let missingPlayersRow = '';
    if (missingRefs.affectedEvents > 0) {
      missingPlayersRow = `
        <div class="detail-row">
          <span class="detail-label">⚠ Missing players:</span>
          <span class="detail-value">${missingRefs.affectedEvents} recovered ${missingRefs.affectedEvents === 1 ? 'event' : 'events'} reference${missingRefs.affectedEvents === 1 ? 's' : ''} ${missingRefs.missingIds.length === 1 ? 'a player' : missingRefs.missingIds.length + ' players'} not currently in your squad.</span>
        </div>
      `;
    }

    if (recoveryDetails) {
      recoveryDetails.innerHTML = `
        <div class="detail-row">
          <span class="detail-label">Last preserved:</span>
          <span class="detail-value">${escapeHtml(savedAtStr)}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Video:</span>
          <span class="detail-value">${escapeHtml(videoStr)}</span>
        </div>
        <div class="detail-row">
          <span class="detail-label">Events:</span>
          <span class="detail-value">${eventCount}</span>
        </div>
        ${missingPlayersRow}
      `;
    }

    recoveryModalVisible = true;
    recoveryModal.style.display = 'flex';
  }

  function closeRecoveryModal() {
    recoveryModal.style.display = 'none';
    recoveryModalVisible = false;
  }

  // Restore state from the autosave. Similar to loadSession, but:
  //   - We don't clear the autosave file (keep it as a safety net until
  //     the analyst makes a change that triggers a new autosave, or until
  //     they manually save).
  //   - We use the local squad (already loaded from squad.json on startup)
  //     rather than the autosave's squad snapshot, because the local
  //     squad.json is always at least as up-to-date (the squad is
  //     auto-persisted on every change).
  //   - Because the local squad may have changed since the autosave was
  //     written, we cross-check every player reference in the recovered
  //     events against the current squad and warn explicitly when events
  //     reference missing players (instead of silently showing "Unknown
  //     player" later). The current squad is never replaced; event ids and
  //     event data are preserved untouched.
  async function recoverFromAutosave(autosave) {
    // Restore tags (only if the autosave's tags array is non-empty;
    // otherwise keep the defaults, same as loadSession).
    if (Array.isArray(autosave.tags) && autosave.tags.length) {
      // R2-E Phase 1: sanitize the optional customization fields
      // (mods/color/size/active) of every restored tag.
      // P6 (2027-01-01): restore the Stage 8 `endPoint` capability flag a
      // pre-Stage-8 crashed session's tags never carried (idempotent; an
      // explicit false survives; absent module -> exactly today's load).
      const restoredTags = autosave.tags.map(normalizeTagFields);
      tags = (window.SessionSchema && typeof window.SessionSchema.upgradeTagsV5 === 'function')
        ? window.SessionSchema.upgradeTagsV5(restoredTags)
        : restoredTags;
    }
    // R2-E Phase 3: recovery restores the crashed session's own tags
    // (session scope) — the GLOBAL library is never overwritten by
    // recovery (ruling 3), and the recovered set becomes the autosave
    // baseline (the recovered work IS unsaved; edits during it count).
    tagsScope = 'session';
    captureTagsBaseline();

    // Restore events (defensive null-coalescing, same as loadSession).
    if (Array.isArray(autosave.events)) {
      events = autosave.events.map((ev) => ({
        ...ev,
        subtype: ev.subtype ?? null,
        qualifiers: ev.qualifiers ?? {},
        location: ev.location ?? null,
        playerId: ev.playerId ?? null,
        playerOffId: ev.playerOffId ?? null,
        playerOnId: ev.playerOnId ?? null,
        side: ev.side ?? null,
        isInterval: ev.isInterval ?? false
      }));
    } else {
      events = [];
    }
    nextEventId = events.reduce((max, ev) => Math.max(max, (ev.id || 0) + 1), 1);

    // Reconciliation check: recovered events may reference players that are
    // no longer in the current squad (the squad can change between the
    // autosave being written and the recovery). Detect it now and surface an
    // explicit warning — the events (and their ids) are restored untouched.
    const missingRefs = window.Integrity.findMissingPlayerRefs(
      events,
      squad.map((p) => String(p.id))
    );
    if (missingRefs.affectedEvents > 0) {
      showAutosaveToast(
        missingRefs.affectedEvents + ' recovered ' + (missingRefs.affectedEvents === 1 ? 'event' : 'events') +
        ' reference' + (missingRefs.affectedEvents === 1 ? 's' : '') +
        ' ' + (missingRefs.missingIds.length === 1 ? 'a player' : missingRefs.missingIds.length + ' players') +
        ' not currently in your squad.'
      );
    }

    activeIntervals = {};

    // Restore matchInfo (merged onto blank, same as loadSession).
    if (autosave.matchInfo && typeof autosave.matchInfo === 'object') {
      matchInfo = { ...blankMatchInfo(), ...autosave.matchInfo };
    } else {
      matchInfo = blankMatchInfo();
    }

    // R3-A: restore the matchday roster from the autosave. Same tolerance
    // as loadSession — an autosave written before R3-A has no matchRoster
    // field and recovers with an empty roster. The recovered work is
    // unsaved; markAutosaveDirty() at the end of this function covers the
    // restored roster like every other recovered state.
    matchRoster = window.Roster.normalizeMatchRoster(autosave.matchRoster);
    // DM-1b (§8.4): restore the auto-link window (same tolerance as the
    // manual load — absent/non-numeric → the default 10).
    linkWindowSec = readLinkWindowSec(autosave.linkWindowSec);
    // DM-2b (§10.1): restore the recorded opponent lines (same tolerance as
    // the manual load — live entries only; absent → null).
    opponentLines = readOpponentLines(autosave.opponentLines);

    // Restore video (if the path is still valid). loadVideoFromPath will
    // call markAutosaveDirty() + scheduleAutosave() — that's fine, because
    // the recovered work IS unsaved (dirty = true is correct).
    if (autosave.videoPath && autosave.videoUrl) {
      loadVideoFromPath(autosave.videoPath, autosave.videoUrl);
    }

    lastLoggedEventId = null;
    updateUndoButton();

    eventSearchTerm = '';
    eventSearchInput.value = '';
    eventTypeFilterValue = '__all__';
    populateEventTypeFilter();

    renderTagButtons();
    renderEventList();
    renderMatchSummary();

    // Restore match clock (merged onto blank; stopped on recovery)
    if (autosave.matchClock && typeof autosave.matchClock === 'object') {
      matchClock = { ...blankMatchClock(), ...autosave.matchClock };
      matchClock.clockRunning = false;
      matchClock.clockStartedAt = null;
    }
    renderMatchClock();
    renderTeamSelector();
    renderPlayerSelector();
    renderSequenceControls();
    renderScoreboard();
    renderVideoOffset();

    // The recovered work is unsaved — mark dirty so any subsequent change
    // triggers a fresh autosave, and so closing without saving preserves
    // the recovery file.
    markAutosaveDirty();
  }

  // Wire up the recovery modal buttons
  if (btnRecoverAutosave) {
    btnRecoverAutosave.addEventListener('click', async () => {
      const data = pendingRecoveryData;
      closeRecoveryModal();
      if (data) {
        await recoverFromAutosave(data);
        pendingRecoveryData = null;
      }
    });
  }

  if (btnDiscardRecovery) {
    btnDiscardRecovery.addEventListener('click', async () => {
      closeRecoveryModal();
      pendingRecoveryData = null;
      // Discard = delete the autosave file and start fresh.
      setClean();
      await clearAutosave();
    });
  }

  // Wire up the autosave toast close button
  if (autosaveToastClose) {
    autosaveToastClose.addEventListener('click', hideAutosaveToast);
  }

  // ---------- Safe-close protection ----------
  //
  // The main process intercepts the OS close (X button, Alt+F4, taskbar
  // close) and sends 'close:requested' to the renderer instead of closing
  // immediately. The renderer decides what to do:
  //
  //   - If the session is clean (sessionDirty === false), proceed with the
  //     close immediately. The beforeunload handler will still flush the
  //     autosave (which clears any stale autosave so it doesn't surface a
  //     spurious recovery prompt next startup).
  //
  //   - If the session is dirty, show the unsaved-changes modal with three
  //     choices:
  //       Save       → trigger the manual save flow, then proceed with close
  //       Don't save → discard unsaved work (clear the autosave so the
  //                    recovery modal doesn't show next startup), then
  //                    proceed with close
  //       Cancel     → do nothing; the window stays open
  //
  // The 'close:proceed' IPC tells the main process to set forceClose and
  // call close() again — this time the main's 'close' handler sees
  // forceClose and lets the close proceed (which fires beforeunload →
  // flushAutosaveSync → window tears down).

  function showUnsavedConfirmModal() {
    unsavedConfirmVisible = true;
    pendingCloseResolution = null;
    if (unsavedConfirmModal) unsavedConfirmModal.style.display = 'flex';
  }

  function hideUnsavedConfirmModal() {
    unsavedConfirmVisible = false;
    if (unsavedConfirmModal) unsavedConfirmModal.style.display = 'none';
  }

  // Called when the main process intercepts the OS close. Decides whether
  // to show the unsaved-changes modal or proceed immediately.
  function handleCloseRequested() {
    if (recoveryModalVisible) {
      // Recovery modal is up — block the close. The analyst must first
      // decide whether to recover or discard the autosaved work.
      return;
    }
    if (!sessionDirty) {
      // Clean — proceed immediately. The beforeunload handler will flush
      // the autosave (clearing any stale autosave so it doesn't surface
      // a spurious recovery prompt next startup).
      window.matchtag.closeProceed();
      return;
    }
    // Dirty — show the modal and let the user decide.
    showUnsavedConfirmModal();
  }

  if (btnUnsavedCancel) {
    btnUnsavedCancel.addEventListener('click', () => {
      // Cancel = stay open. Don't proceed with the close.
      hideUnsavedConfirmModal();
    });
  }

  if (btnUnsavedDiscard) {
    btnUnsavedDiscard.addEventListener('click', async () => {
      hideUnsavedConfirmModal();
      // Discard unsaved work: clear the dirty flag, delete the autosave
      // so the recovery modal doesn't show next startup, then proceed
      // with the close.
      setClean();
      await clearAutosave();
      window.matchtag.closeProceed();
    });
  }

  if (btnUnsavedSave) {
    btnUnsavedSave.addEventListener('click', async () => {
      hideUnsavedConfirmModal();
      // Save: trigger the manual save flow. If the user cancels the save
      // dialog, stay open (don't proceed with the close). If the save
      // succeeds, proceed with the close.
      const saved = await saveSession();
      if (saved) {
        window.matchtag.closeProceed();
      }
      // If saved === false (user canceled the save dialog), the window
      // stays open. The session is still dirty, so closing again will
      // re-prompt.
    });
  }

  // Wire up the main process's 'close:requested' message.
  window.matchtag.onCloseRequested(() => {
    handleCloseRequested();
  });

  // R2-C-4 (F4): wire up the main process's power-lifecycle flush request
  // ('autosave:flush-requested', forwarded from powerMonitor suspend/
  // shutdown in the main process). The callback runs the EXISTING
  // flushAutosaveSync — the exact beforeunload semantics: dirty + real
  // work → synchronous write; otherwise clear any stale autosave. Its
  // recovery-modal guard, debounce-timer clear, and failure toast all
  // apply unchanged (a flush failure during suspend surfaces through the
  // same existing toast/native-dialog path as a close-time failure).
  // Nothing else: no resume handling, no new UI, no debounce/epoch
  // changes — a power event that never arrives changes nothing.
  window.matchtag.onAutosaveFlushRequested(() => {
    flushAutosaveSync();
  });

  // Synchronous flush on window close. The sendSync IPC completes the
  // write before the renderer is torn down, so no work is lost on
  // graceful close. (For hard crashes, the last debounced autosave is
  // the safety net.)
  //
  // Note: when the user clicks "Save" or "Don't save" in the unsaved-
  // changes modal, the close proceeds via closeProceed() → main sets
  // forceClose → close event fires → beforeunload → this flush runs.
  // In the "Save" case the session is already clean (setClean was called
  // by saveSession), so the flush deletes any stale autosave. In the
  // "Don't save" case the session is also clean (setClean was called by
  // the discard handler), so the flush also deletes the autosave. In the
  // hard-kill case (no modal shown), the session is still dirty and the
  // flush writes the autosave so recovery is offered next startup.
  window.addEventListener('beforeunload', () => {
    flushAutosaveSync();
  });

  // ---------- Stage 3 workspace: hideable top bar (F1), video/tag ----------
  // ---------- splitter (F4), pitch dock (F5/F6)                          ----------
  //
  // All state in this section is WORKSPACE UI STATE ONLY: module-level
  // variables that reset on reload and are NEVER written into matchClock,
  // matchInfo, matchRoster, the session payload or the autosave payload
  // (buildAutosaveData / saveSession are untouched by this section).

  // ----- F1: hideable top bar -----

  let topbarHidden = false;

  function setTopbarHidden(hidden) {
    topbarHidden = hidden;
    document.body.classList.toggle('topbar-hidden', hidden);
    if (btnHideTopbar) btnHideTopbar.setAttribute('aria-expanded', String(!hidden));
    if (btnShowTopbar) btnShowTopbar.setAttribute('aria-expanded', String(!hidden));
    applyPitchDockHeightCap(); // D1: hiding/restoring the topbar resizes the video frame
    refreshPitchDockAfterLayoutChange(); // FLOATING WINDOW: re-clamp the user position into the window / follow the frame
  }

  function toggleTopbar() { setTopbarHidden(!topbarHidden); }

  if (btnHideTopbar) btnHideTopbar.addEventListener('click', () => setTopbarHidden(true));
  if (btnShowTopbar) btnShowTopbar.addEventListener('click', () => setTopbarHidden(false));

  // ----- F4: video/tag splitter -----

  const SPLIT_MIN_TAG_PX = 150;    // header + Add-tag button + one grid row
  const SPLIT_MIN_VIDEO_PX = 200;  // usable video strip + transport bar

  let splitterDragging = false;
  let splitterStartY = 0;
  let splitterStartTagHeight = 0;

  function currentTagpanelHeight() {
    if (tagpanelEl && tagpanelEl.style.height) {
      const explicit = parseFloat(tagpanelEl.style.height);
      if (isFinite(explicit) && explicit > 0) return explicit;
    }
    if (!tagpanelEl) return SPLIT_MIN_TAG_PX;
    const rect = tagpanelEl.getBoundingClientRect();
    if (rect && rect.height > 0) return rect.height;
    return tagpanelEl.offsetHeight || SPLIT_MIN_TAG_PX;
  }

  function tagpanelClampedHeight(requested) {
    if (!videoPaneEl || !tagpanelEl) return null;
    const paneH = videoPaneEl.clientHeight;
    if (!(paneH > 0)) return null; // no layout yet (e.g. jsdom) — refuse to size
    const transportH = transportEl ? (transportEl.offsetHeight || 0) : 0;
    const splitterH = splitterEl ? (splitterEl.offsetHeight || 0) : 0;
    const maxTag = Math.max(SPLIT_MIN_TAG_PX, paneH - transportH - splitterH - SPLIT_MIN_VIDEO_PX);
    return Math.round(Math.min(maxTag, Math.max(SPLIT_MIN_TAG_PX, requested)));
  }

  function updateSplitterAria() {
    if (!splitterEl || !videoPaneEl) return;
    const paneH = videoPaneEl.clientHeight;
    const tagH = currentTagpanelHeight();
    const pct = (paneH > 0 && tagH > 0) ? Math.round((tagH / paneH) * 100) : 0;
    splitterEl.setAttribute('aria-valuenow', String(pct));
  }

  function applyTagpanelHeight(requested) {
    const clamped = tagpanelClampedHeight(requested);
    if (clamped == null || !tagpanelEl) return false;
    tagpanelEl.style.height = clamped + 'px';
    tagpanelEl.style.flex = '0 0 ' + clamped + 'px';
    updateSplitterAria();
    applyPitchDockHeightCap(); // D1: the video frame resized under the splitter
    refreshPitchDockAfterLayoutChange(); // FLOATING WINDOW: re-clamp the user position into the window / follow the frame
    return true;
  }

  if (splitterEl) {
    splitterEl.addEventListener('pointerdown', (e) => {
      splitterDragging = true;
      splitterStartY = e.clientY;
      splitterStartTagHeight = currentTagpanelHeight();
      e.preventDefault();
      try { if (splitterEl.setPointerCapture) splitterEl.setPointerCapture(e.pointerId); } catch (err) { /* non-fatal */ }
    });
    splitterEl.addEventListener('keydown', (e) => {
      // ArrowUp moves the divider UP (tag area grows); ArrowDown moves it
      // DOWN (video grows). Shift = larger steps; Home/End = extremes.
      const step = e.shiftKey ? 72 : 24;
      let next = null;
      if (e.key === 'ArrowUp') next = currentTagpanelHeight() + step;
      else if (e.key === 'ArrowDown') next = currentTagpanelHeight() - step;
      else if (e.key === 'Home') next = SPLIT_MIN_TAG_PX;
      else if (e.key === 'End') next = Number.MAX_SAFE_INTEGER;
      if (next !== null) {
        e.preventDefault();
        applyTagpanelHeight(next);
      }
    });
  }

  window.addEventListener('pointermove', (e) => {
    if (!splitterDragging) return;
    // Dragging up (clientY decreases) grows the tag area.
    const delta = splitterStartY - e.clientY;
    applyTagpanelHeight(splitterStartTagHeight + delta);
  });
  window.addEventListener('pointerup', () => { splitterDragging = false; });
  window.addEventListener('pointercancel', () => { splitterDragging = false; });

  // ----- F5/F6: pitch dock -----

  const PITCH_DOCK_MIN_W = 140; // FLOATING DOCK: manual-resize floor (was 180)
  const PITCH_DOCK_BOOT_SMALL_W = 180; // boot/default small-window tier (F5/F6 law, unchanged)
  const PITCH_DOCK_FALLBACK_MAX_W = 420; // degenerate fallback when no window width exists at all (inert: jsdom has 1024, the app always has layout)
  let pitchDockWidth = 240; // refined at boot from the window size (init)
  let pitchDockManualWidth = false; // FLOATING DOCK: true once the USER sets a width (grip or a restored override)
  let pitchDockResizing = false;
  let pitchDockResizeStartX = 0;
  let pitchDockResizeStartW = 0;
  let pitchDockResizedByPointer = false;
  // FLOATING DOCK: header-drag state + the containment margin law + the
  // double-click-reset guard (a real drag suppresses the next dblclick).
  const PITCH_DOCK_DRAG_MARGIN_PX = 4;
  // FLOATING WINDOW: the dock's DEFAULT home margins — the same 12px the
  // CSS fallback anchor uses — applied to the video frame's bottom-right
  // corner when the home is computed in window coordinates.
  const PITCH_DOCK_ANCHOR_MARGIN_PX = 12;
  const PITCH_DOCK_STORAGE_KEY = 'pitchlog.pitchDock';
  // FLOATING WINDOW migration: v2 records carry WINDOW-relative
  // coordinates. Anything else (absent version, v1) is a pre-window
  // frame-relative record and is discarded on load.
  const PITCH_DOCK_STORAGE_VERSION = 2;
  let pitchDockDrag = null; // { startX, startY, origLeft, origTop, moved, distance }
  let pitchDockDragLastDistance = 0;
  // FLOATING WINDOW: true while the dock's position is a USER placement
  // (dragged or restored from storage) — such a dock re-clamps into the
  // window on layout changes; the DEFAULT home (false) keeps following
  // the video frame's rect instead (the old CSS-anchor behaviour).
  let pitchDockPositionOverridden = false;

  function latestLocatedEvent() {
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i] && events[i].location) return events[i];
    }
    return null;
  }

  function renderPitchDock() {
    if (!pitchDockSvgEl) return;
    // Synchronized with the event/detail-panel state: while the detail
    // panel is open on a located event, THAT event is the dock's subject;
    // otherwise the latest located event is (the touchline pitch's rule).
    const subject = (activeDetailEvent && activeDetailEvent.location) ? activeDetailEvent : latestLocatedEvent();
    // Stage 8 (§6): the dock mirrors the panel's Start/End mode for the
    // CLICK TARGET (lastLoggedEventId — the same receiver as the start
    // point). Capability follows the target's tag flag, or an end point the
    // target already carries (existing data stays editable).
    const target = events.find((x) => x.id === lastLoggedEventId);
    const targetTag = target ? tags.find((t) => isActiveTag(t) && t.label === target.label) : null;
    const endCapable = !!(targetTag && targetTag.endPoint === true) || !!(target && target.endLocation);
    let inner = pitchMarkingsSvg();
    let readout = 'No location set';
    if (subject && subject.location) {
      if (subject.endLocation) {
        inner += `<line class="pitch-segment" x1="${(subject.location.x * 700).toFixed(1)}" y1="${(subject.location.y * 450).toFixed(1)}" x2="${(subject.endLocation.x * 700).toFixed(1)}" y2="${(subject.endLocation.y * 450).toFixed(1)}"/>`;
      }
      inner += `<circle class="pitch-marker" cx="${(subject.location.x * 700).toFixed(1)}" cy="${(subject.location.y * 450).toFixed(1)}" r="8"/>`;
      if (subject.endLocation) {
        inner += `<circle class="pitch-marker-end" cx="${(subject.endLocation.x * 700).toFixed(1)}" cy="${(subject.endLocation.y * 450).toFixed(1)}" r="7"/>`;
      }
      readout = locationZone(subject.location.x, subject.location.y) +
        (subject.endLocation ? ` → ${locationZone(subject.endLocation.x, subject.endLocation.y)} (end)` : '');
    }
    pitchDockSvgEl.innerHTML = inner;
    if (pitchDockReadoutEl) {
      if (target && endCapable) {
        // Stage 8 (§6): mode toggle + legend + Clear end (target-scoped).
        pitchDockReadoutEl.innerHTML =
          `<span class="pitch-dock-readout-text">${escapeHtml(readout)}</span>` +
          `<span class="pitch-mode">` +
            `<button type="button" class="chip pitch-mode-btn${pitchPointMode === 'start' ? ' selected' : ''}" id="dockPitchModeStart">Start point</button>` +
            `<button type="button" class="chip pitch-mode-btn${pitchPointMode === 'end' ? ' selected' : ''}" id="dockPitchModeEnd">End point</button>` +
            (target.endLocation ? '<button type="button" class="chip pitch-clear-btn" id="dockClearEndLocation">Clear end</button>' : '') +
          `</span>` +
          `<span class="pitch-mode-legend">Click sets: ${pitchPointMode === 'end' ? 'End point' : 'Start point'}</span>`;
        const ds = pitchDockEl.querySelector('#dockPitchModeStart');
        const de = pitchDockEl.querySelector('#dockPitchModeEnd');
        const dc = pitchDockEl.querySelector('#dockClearEndLocation');
        if (ds) ds.addEventListener('click', (e) => { e.stopPropagation(); pitchPointMode = 'start'; renderPitchDock(); if (activeDetailEvent) renderDetailPanel(); });
        if (de) de.addEventListener('click', (e) => { e.stopPropagation(); pitchPointMode = 'end'; renderPitchDock(); if (activeDetailEvent) renderDetailPanel(); });
        if (dc) dc.addEventListener('click', (e) => {
          e.stopPropagation();
          target.endLocation = null;
          markAutosaveDirty();
          renderPitchDock();
          if (activeDetailEvent === target) renderDetailPanel();
          renderEventList();
        });
      } else {
        pitchDockReadoutEl.textContent = readout;
      }
    }
    if (pitchDockLabelEl) {
      pitchDockLabelEl.textContent = subject ? `Pitch — ${subject.label}` : 'Pitch — no location';
    }
  }

  // FLOATING WINDOW: the resize max is containment-bounded by the APP
  // WINDOW's width minus both side margins (was the video frame's width
  // minus 24). The dock may cover the tag bar, transport bar and events
  // panel — only the window's edges are off-limits.
  function pitchDockMaxWidth() {
    const ww = window.innerWidth || 0;
    if (ww > 0) {
      const avail = ww - 24; // dock side margins
      return avail >= PITCH_DOCK_MIN_W ? avail : PITCH_DOCK_MIN_W; // degenerate narrow window: floor
    }
    return PITCH_DOCK_FALLBACK_MAX_W; // inert degenerate fallback (no window width at all)
  }

  function clampPitchDockWidth(w) {
    return Math.round(Math.min(pitchDockMaxWidth(), Math.max(PITCH_DOCK_MIN_W, w)));
  }

  function applyPitchDockWidth(w) {
    pitchDockWidth = clampPitchDockWidth(w);
    if (pitchDockEl) pitchDockEl.style.width = pitchDockWidth + 'px';
    if (pitchDockGripEl) {
      pitchDockGripEl.setAttribute('aria-valuenow', String(pitchDockWidth));
      // FLOATING DOCK: keep the grip's aria bounds truthful now that the
      // min is 140 and the max is frame-relative (the HTML attributes are
      // the no-JS fallback; index.html itself stays untouched).
      pitchDockGripEl.setAttribute('aria-valuemin', String(PITCH_DOCK_MIN_W));
      pitchDockGripEl.setAttribute('aria-valuemax', String(Math.round(pitchDockMaxWidth())));
    }
    applyPitchDockHeightCap(); // D1: re-derive the height cap at every size change
  }

  // ----- D1 fix: frame-relative height cap for the pitch dock -----
  // The dock's DEFAULT home is the bottom of .video-frame (12px margins)
  // and it grows upward, so its total height (header + svg + readout)
  // must never exceed the frame's own height. FLOATING WINDOW: the cap
  // stays frame-based (stricter than the window), so a dock floating
  // anywhere in the window can never overflow the window either. In
  // extreme layouts (splitter at the
  // tag-area maximum shrinks the frame to its 200px floor while the dock
  // is widened) the natural dock height reached ~333px and its
  // top spilled over the frame, covering the matchday bar above the
  // video region (defect D1). The cap is published to CSS as the
  // --pitch-dock-max-h custom property, which styles.css min()'s with the
  // viewport-relative caps; under the cap the viewBox letterboxes and the
  // shared letterbox-aware pitchPointFromClick keeps coordinates exact.
  const PITCH_DOCK_BOTTOM_OFFSET_PX = 12; // mirrors .pitch-dock { bottom: 12px }
  const PITCH_DOCK_MIN_SVG_PX = 60; // last-resort floor: keeps the cap valid CSS in degenerate frames
  // DECLUTTER (workspace declutter, item 1): the dock's total height
  // (svg + chrome) never exceeds this share of the video frame's
  // height. The dock is bottom-anchored (right: 12px; bottom: 12px —
  // unchanged, pinned by workspace-ui-check), so a total above ~50%
  // would reach past the frame's vertical midline and cover the centre
  // of the video — the reported "floating centre-right over the match
  // action" at short video regions (e.g. 1366x768 layouts, where the
  // boot-width dock filled ~2/3 of the frame height). The share term
  // rides the existing D1 cap pathway (same custom property, same
  // re-derivation hooks: width changes, splitter, topbar toggle,
  // window resize) and only ever makes the cap STRICTER — D1 (never
  // overflow the frame) is untouched. Under the cap the pitch
  // letterboxes and the shared letterbox-aware click mapping stays
  // exact (WS-P18). Degenerate sub-200px frames can slightly exceed
  // half via the 60px floor; D1 still holds there.
  const PITCH_DOCK_MAX_FRAME_SHARE = 0.5;

  function applyPitchDockHeightCap() {
    if (!pitchDockSvgEl) return;
    const frameH = videoFrameEl ? (videoFrameEl.clientHeight || 0) : 0;
    const dockH = pitchDockEl ? (pitchDockEl.offsetHeight || 0) : 0;
    // NOTE: the svg is an SVGElement — offsetHeight is an HTMLElement API
    // and reads as undefined for it in Chromium (caught by Electron QA;
    // jsdom stubs hid it). clientHeight is the Element-level equivalent
    // that works for both HTML and SVG elements.
    const svgH = pitchDockSvgEl.clientHeight || 0;
    if (!(frameH > 0) || !(dockH > 0) || !(svgH > 0)) {
      // No real layout yet (e.g. jsdom) or the dock is not rendered: keep
      // the pure viewport-relative CSS caps.
      pitchDockSvgEl.style.removeProperty('--pitch-dock-max-h');
      return;
    }
    // Dock chrome = the dock's box minus the svg's box (padding, border,
    // header, readout, flex gaps), measured live so it tracks CSS tweaks;
    // +2px covers offsetHeight rounding so the top edge never bleeds.
    const chrome = dockH - svgH;
    const reserve = chrome + PITCH_DOCK_BOTTOM_OFFSET_PX + 2;
    // D1: the dock never overflows the frame's top edge.
    const d1Cap = frameH - reserve;
    // DECLUTTER share law (item 1): dock total (svg + chrome) stays at or
    // below half the frame — the top edge never passes the vertical
    // midline, so the dock hugs the bottom-right corner and cannot cover
    // the centre of the video.
    const shareCap = Math.floor(frameH * PITCH_DOCK_MAX_FRAME_SHARE) - chrome;
    // FLOATING DOCK: the share law is a BOOT/DEFAULT law — a user-sized
    // dock (grip or a restored width override) may exceed half the frame
    // within D1 containment; default-sized docks stay share-capped.
    let cap = d1Cap;
    if (!pitchDockManualWidth) cap = Math.min(cap, shareCap);
    cap = Math.max(PITCH_DOCK_MIN_SVG_PX, cap);
    pitchDockSvgEl.style.setProperty('--pitch-dock-max-h', Math.round(cap) + 'px');
  }

  // ----- FLOATING DOCK: position (drag), containment clamp, persistence -----
  // Renderer-local persistence only: one JSON key, no IPC, no main/preload
  // involvement, no session/autosave coupling. jsdom's file:// windows have
  // an opaque origin (localStorage THROWS there) — every access is guarded
  // so all harness boots keep working; the Electron app persists normally.
  function pitchDockStorage() {
    try { return window.localStorage; } catch (err) { return null; }
  }

  function applyPitchDockPosition(left, top) {
    if (!pitchDockEl) return;
    let x = Math.round(left);
    let y = Math.round(top);
    const ww = window.innerWidth || 0;
    const wh = window.innerHeight || 0;
    const dw = (pitchDockEl.offsetWidth || 0) || pitchDockWidth; // offsetWidth incl. borders; managed width as the no-layout fallback
    const dh = pitchDockEl.offsetHeight || 0;
    // FLOATING WINDOW: real-time containment — all four dock edges stay
    // inside the APP WINDOW (small fixed margin). The dock may float over
    // the tag bar, transport bar and events panel; only the window edges
    // stop it. Skipped per-axis when layout is unavailable (jsdom without
    // stubs) so nothing is pinned to a degenerate 0px box.
    if (ww > 0 && dw > 0) x = Math.max(PITCH_DOCK_DRAG_MARGIN_PX, Math.min(x, ww - dw - PITCH_DOCK_DRAG_MARGIN_PX));
    if (wh > 0 && dh > 0) y = Math.max(PITCH_DOCK_DRAG_MARGIN_PX, Math.min(y, wh - dh - PITCH_DOCK_DRAG_MARGIN_PX));
    pitchDockEl.style.left = x + 'px';
    pitchDockEl.style.top = y + 'px';
    pitchDockEl.style.right = 'auto'; // the CSS right/bottom anchor yields to the explicit position
    pitchDockEl.style.bottom = 'auto';
  }

  // FLOATING WINDOW: the dock's DEFAULT home — the familiar bottom-right
  // corner OF THE VIDEO FRAME (the pre-floating CSS-anchor position) —
  // recomputed from the frame's live rect in WINDOW coordinates. The dock
  // is position:fixed (true viewport coordinates: no ancestor of the dock
  // carries a transform/filter/perspective, so no reparenting is needed
  // and the detach/splitter/topbar wiring is untouched). While the
  // position is NOT user-overridden, every layout change recomputes this
  // home so the default dock keeps following the frame exactly like the
  // old CSS anchor did.
  function pitchDockFrameRect() {
    if (!videoFrameEl) return null;
    let rect = null;
    try { rect = videoFrameEl.getBoundingClientRect(); } catch (err) { rect = null; }
    if (!rect || !(rect.width > 0) || !(rect.height > 0)) return null; // no layout yet (e.g. jsdom)
    return rect;
  }

  function applyPitchDockDefaultPosition() {
    if (!pitchDockEl) return;
    const rect = pitchDockFrameRect();
    if (!rect) {
      // No measurable frame (no layout yet): the FIXED CSS fallback
      // anchor (window lower-right) governs until layout exists.
      pitchDockEl.style.left = '';
      pitchDockEl.style.top = '';
      pitchDockEl.style.right = '';
      pitchDockEl.style.bottom = '';
      return;
    }
    // The home position uses the dock's full box (offsetWidth includes
    // padding + borders), exactly like the old right/bottom CSS anchor.
    const dw = (pitchDockEl.offsetWidth || 0) || pitchDockWidth;
    const dh = pitchDockEl.offsetHeight || 0;
    applyPitchDockPosition(rect.right - PITCH_DOCK_ANCHOR_MARGIN_PX - dw, rect.bottom - PITCH_DOCK_ANCHOR_MARGIN_PX - dh);
  }

  function clampPitchDockIntoWindow() {
    if (!pitchDockEl) return;
    // Only explicitly positioned docks need the re-clamp (window resize,
    // splitter, topbar toggle); the default home is recomputed instead.
    if (pitchDockEl.style.left === '' || pitchDockEl.style.top === '') return;
    applyPitchDockPosition(parseFloat(pitchDockEl.style.left) || 0, parseFloat(pitchDockEl.style.top) || 0);
  }

  // FLOATING WINDOW layout-change hook (window resize, splitter drag,
  // topbar toggle): a USER-positioned dock re-enters the window; the
  // default home follows the video frame's new rect (the old CSS-anchor
  // behaviour, preserved).
  function refreshPitchDockAfterLayoutChange() {
    if (pitchDockPositionOverridden) clampPitchDockIntoWindow();
    else applyPitchDockDefaultPosition();
  }

  function pitchDockBootWidth() {
    return window.innerWidth >= 1500 && window.innerHeight >= 800 ? 240 :
      window.innerWidth >= 1200 ? 200 : PITCH_DOCK_BOOT_SMALL_W;
  }

  // Stored shape: { v: 2, left?: number, top?: number, width?: number } —
  // v2 coordinates are WINDOW-relative; only the overridden aspects are
  // stored. Validation: JSON parse guarded; a MISSING version or any v
  // other than 2 is a pre-window (frame-relative) record and is DISCARDED
  // silently — a one-time clean migration so a frame-relative value can
  // never jump the dock; structurally invalid values fall back to
  // defaults; structurally VALID v2 values are applied and re-clamped to
  // the CURRENT window geometry.
  function readPitchDockState() {
    const ls = pitchDockStorage();
    if (!ls) return null;
    let raw = null;
    try { raw = ls.getItem(PITCH_DOCK_STORAGE_KEY); } catch (err) { return null; }
    if (!raw) return null;
    let data = null;
    try { data = JSON.parse(raw); } catch (err) { return null; } // corrupt -> defaults
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    if (data.v !== PITCH_DOCK_STORAGE_VERSION) return null; // FLOATING WINDOW migration: unversioned/v1 frame-relative -> discard
    const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100000 ? v : null);
    const out = {};
    const left = num(data.left);
    const top = num(data.top);
    if (left !== null && top !== null) { out.left = left; out.top = top; } // position is a pair
    const width = num(data.width);
    if (width !== null) out.width = width;
    return (out.left !== undefined || out.width !== undefined) ? out : null;
  }

  function savePitchDockState() {
    const ls = pitchDockStorage();
    if (!ls || !pitchDockEl) return;
    const data = { v: PITCH_DOCK_STORAGE_VERSION }; // FLOATING WINDOW: every record carries its version
    // Only a USER-positioned dock persists its position — the computed
    // default home is never frozen into an override.
    if (pitchDockPositionOverridden && pitchDockEl.style.left !== '' && pitchDockEl.style.top !== '') {
      data.left = Math.round(parseFloat(pitchDockEl.style.left) || 0);
      data.top = Math.round(parseFloat(pitchDockEl.style.top) || 0);
    }
    if (pitchDockManualWidth) data.width = pitchDockWidth;
    if (data.left === undefined && data.width === undefined) return; // nothing overridden
    try { ls.setItem(PITCH_DOCK_STORAGE_KEY, JSON.stringify(data)); } catch (err) { /* non-fatal */ }
  }

  function clearPitchDockState() {
    const ls = pitchDockStorage();
    if (!ls) return;
    try { ls.removeItem(PITCH_DOCK_STORAGE_KEY); } catch (err) { /* non-fatal */ }
  }

  // Double-click on the header: snap back to the DEFAULT home (the
  // video frame's bottom-right corner, recomputed from the live frame
  // rect in window coordinates) + boot size; the stored override is
  // cleared.
  function resetPitchDock() {
    pitchDockManualWidth = false;
    pitchDockPositionOverridden = false;
    applyPitchDockWidth(pitchDockBootWidth()); // size first, so the home math sees the final box
    applyPitchDockDefaultPosition();
    clearPitchDockState();
  }

  if (pitchDockGripEl) {
    pitchDockGripEl.addEventListener('pointerdown', (e) => {
      pitchDockResizing = true;
      pitchDockResizeStartX = e.clientX;
      pitchDockResizeStartW = pitchDockWidth;
      pitchDockResizedByPointer = false;
      e.preventDefault();
      try { if (pitchDockGripEl.setPointerCapture) pitchDockGripEl.setPointerCapture(e.pointerId); } catch (err) { /* non-fatal */ }
    });
    pitchDockGripEl.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 60 : 20;
      let next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = pitchDockWidth + step;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = pitchDockWidth - step;
      else if (e.key === 'Home') next = PITCH_DOCK_MIN_W;
      else if (e.key === 'End') next = pitchDockMaxWidth(); // FLOATING DOCK: containment max (was the absolute 420)
      if (next !== null) {
        e.preventDefault();
        pitchDockManualWidth = true; // keyboard resize is a manual size choice
        applyPitchDockWidth(next);
        savePitchDockState(); // FLOATING DOCK: manual sizes persist
      }
    });
  }

  window.addEventListener('pointermove', (e) => {
    if (!pitchDockResizing) return;
    // Dragging right widens the dock; aspect ratio is preserved by the
    // SVG viewBox regardless of width.
    pitchDockManualWidth = true; // grip drag is a manual size choice
    pitchDockResizedByPointer = true;
    applyPitchDockWidth(pitchDockResizeStartW + (e.clientX - pitchDockResizeStartX));
  });
  window.addEventListener('pointerup', () => {
    if (pitchDockResizing && pitchDockResizedByPointer) savePitchDockState(); // FLOATING DOCK
    pitchDockResizing = false;
  });
  window.addEventListener('pointercancel', () => { pitchDockResizing = false; });

  // ----- FLOATING DOCK: header drag (mousedown -> window mousemove/up) -----
  // The header is the drag handle; the pitch SVG/zone cells (interactive
  // tagging targets) and the resize grip are NOT — the grip lives inside
  // the header but owns its own gesture, so its mousedown (and any other
  // interactive control's) is excluded via closest().
  const pitchDockHeaderEl = document.querySelector('.pitch-dock-header');
  const PITCH_DOCK_HEADER_INTERACTIVE = '.pitch-dock-grip, button, [role="separator"], a, input, select, textarea';
  if (pitchDockHeaderEl && pitchDockEl) {
    pitchDockHeaderEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return; // left button only
      if (e.target && e.target.closest && e.target.closest(PITCH_DOCK_HEADER_INTERACTIVE)) return;
      pitchDockDrag = {
        startX: e.clientX,
        startY: e.clientY,
        origLeft: pitchDockEl.offsetLeft, // layout-true in the app; stubbed in jsdom
        origTop: pitchDockEl.offsetTop,
        moved: false,
        distance: 0
      };
      pitchDockEl.classList.add('is-dragging');
      document.body.classList.add('pitch-dock-dragging'); // cursor + no-selection affordance
      e.preventDefault(); // no text selection during the drag
    });
    pitchDockHeaderEl.addEventListener('dblclick', (e) => {
      if (e.target && e.target.closest && e.target.closest(PITCH_DOCK_HEADER_INTERACTIVE)) return;
      // A drag that just ended with real movement is not a reset gesture.
      if (pitchDockDrag || pitchDockDragLastDistance > 3) return;
      resetPitchDock();
    });
  }
  window.addEventListener('mousemove', (e) => {
    if (!pitchDockDrag || !pitchDockEl) return;
    const dx = e.clientX - pitchDockDrag.startX;
    const dy = e.clientY - pitchDockDrag.startY;
    pitchDockDrag.moved = true;
    pitchDockDrag.distance = Math.abs(dx) + Math.abs(dy);
    pitchDockPositionOverridden = true; // FLOATING WINDOW: a real drag is a user placement
    applyPitchDockPosition(pitchDockDrag.origLeft + dx, pitchDockDrag.origTop + dy); // clamps in real time
  });
  window.addEventListener('mouseup', () => {
    if (!pitchDockDrag || !pitchDockEl) return;
    const d = pitchDockDrag;
    pitchDockDrag = null;
    pitchDockDragLastDistance = d.distance;
    pitchDockEl.classList.remove('is-dragging');
    document.body.classList.remove('pitch-dock-dragging');
    if (d.moved) savePitchDockState(); // FLOATING DOCK: the dragged position persists
  });

  if (pitchDockSvgEl) {
    pitchDockSvgEl.addEventListener('click', (e) => {
      // Same rule as the Touchline pitch: the click locates the most
      // recently logged event (whose detail panel is typically open).
      // Stage 8 (§6): the mode decides which point the click sets.
      const target = events.find((x) => x.id === lastLoggedEventId);
      if (!target) {
        if (pitchDockReadoutEl) pitchDockReadoutEl.textContent = 'Tag an event first';
        return;
      }
      const pt = pitchPointFromClick(pitchDockSvgEl, e.clientX, e.clientY);
      if (pitchPointMode === 'end') target.endLocation = pt; else target.location = pt;
      markAutosaveDirty();
      if (activeDetailEvent === target) renderDetailPanel();
      renderEventList();
    });
  }

  // Responsive re-clamping (F7): window resizes re-clamp both the splitter
  // position and the dock width so neither can create unusable regions or
  // overflow once the window shrinks. Purely presentational — no data.
  window.addEventListener('resize', () => {
    if (tagpanelEl && tagpanelEl.style.height) {
      applyTagpanelHeight(parseFloat(tagpanelEl.style.height));
    }
    applyPitchDockWidth(pitchDockWidth);
    refreshPitchDockAfterLayoutChange(); // FLOATING WINDOW: never stranded outside the window after a shrink
  });

  // ---------- Wire up match clock buttons ----------

  const btnClockStart = document.getElementById('btnClockStart');
  const btnClockPause = document.getElementById('btnClockPause');
  const btnClockEndHalf = document.getElementById('btnClockEndHalf');
  const btnClockNextHalf = document.getElementById('btnClockNextHalf');
  if (btnClockStart) btnClockStart.addEventListener('click', startMatchClock);
  if (btnClockPause) btnClockPause.addEventListener('click', pauseMatchClock);
  if (btnClockEndHalf) btnClockEndHalf.addEventListener('click', endHalf);
  if (btnClockNextHalf) btnClockNextHalf.addEventListener('click', startNextHalf);

  // ---------- Team selector, player selector, sequence, video sync, touchline, CSV ----------

  // ---------- Stage 3 F3: single-team analyst focus ----------
  //
  // ONE team selector drives everything (matchClock.selectedTeam — the
  // desktop buttons and the Touchline buttons share it, exactly as
  // before). What Stage 3 adds is team-aware player context in the
  // NORMAL workspace:
  //   - the desktop player list follows the selected team (our side:
  //     matchday-roster overlay + global squad; opponent side: the
  //     match_opp_* roster — the Stage 2 model, never the global squad);
  //   - switching team clears a player selection that does not belong to
  //     the newly selected team, so a stale cross-team selection can
  //     never attach a wrong-team player to a new event.
  // The Touchline Mode wiring is byte-identical to pre-Stage 3: its
  // buttons call the same shared selectTeam, and its own player list
  // (the global squad) is untouched — see renderTouchlineAll.

  function playerIdBelongsToTeam(playerId, team) {
    if (!playerId) return false;
    if (team === 'opponent') {
      return matchRoster.opponent.some((entry) => entry.playerId === playerId);
    }
    // 'our': the matchday-roster overlay first, then the global squad —
    // the same two sources the Stage 2 resolver (resolveMatchPlayer)
    // consults, so "belongs to our side" can never disagree with the
    // resolver.
    if (matchRoster.our.some((entry) => entry.playerId === playerId)) return true;
    return squad.some((p) => p.id === playerId);
  }

  function renderTeamSelector() {
    const btnOur = document.getElementById('btnTeamOur');
    const btnOpp = document.getElementById('btnTeamOpponent');
    if (btnOur) btnOur.classList.toggle('active', matchClock.selectedTeam === 'our');
    if (btnOpp) btnOpp.classList.toggle('active', matchClock.selectedTeam === 'opponent');
  }

  function renderPlayerSelector() {
    const sel = document.getElementById('selectedPlayerSelect');
    if (!sel) return;
    const current = matchClock.selectedPlayerId || '';
    const options = ['<option value="">— None —</option>'];
    if (matchClock.selectedTeam === 'opponent') {
      // Opponent context: ONLY the Stage 2 match_opp_* roster. Opponent
      // players never resolve through the global squad, so the list never
      // offers our players under the opponent team.
      const opp = matchRoster.opponent;
      if (opp.length === 0) {
        options.push('<option value="" disabled>No opponent squad yet — add players in Matchday squads</option>');
      } else {
        opp.forEach((entry) => {
          const label = entry.shirtNumber ? `${entry.shirtNumber} ${entry.displayName}` : entry.displayName;
          options.push(`<option value="${escapeHtml(entry.playerId)}">${escapeHtml(label)}</option>`);
        });
      }
    } else {
      // Our context: the matchday roster overlay first (match-scoped
      // names/numbers win), then global-squad players not already on the
      // match roster. Ids stay the player_* namespace either way.
      const onRoster = new Set();
      matchRoster.our.forEach((entry) => {
        onRoster.add(entry.playerId);
        const label = entry.shirtNumber ? `${entry.shirtNumber} ${entry.displayName}` : entry.displayName;
        options.push(`<option value="${escapeHtml(entry.playerId)}">${escapeHtml(label)}</option>`);
      });
      squad.forEach((p) => {
        if (onRoster.has(p.id)) return;
        options.push(`<option value="${escapeHtml(p.id)}">${escapeHtml(p.number ? `${p.number} ${p.name}` : p.name)}</option>`);
      });
    }
    sel.innerHTML = options.join('');
    sel.value = current;
  }

  function renderSequenceControls() {
    const btnStart = document.getElementById('btnStartSequence');
    const btnEnd = document.getElementById('btnEndSequence');
    const display = document.getElementById('activeSequenceDisplay');
    if (btnStart) btnStart.disabled = !!matchClock.activeSequenceId;
    if (btnEnd) btnEnd.disabled = !matchClock.activeSequenceId;
    if (display) display.textContent = matchClock.activeSequenceId || '';
  }

  // selectTeam(team, opts): the ONE shared team-selection core. The
  // Touchline Mode buttons call it exactly as before — plain
  // selectTeam(team) — which preserves the pinned pre-Stage-3 Touchline
  // semantics (a team flip RETAINS the player selection; see the S6
  // touchline ledger in tests/matchday-sim.js). The NORMAL workspace
  // buttons pass { reconcilePlayer: true }, the Stage 3 F3 semantics: a
  // player that does not belong to the newly selected team is cleared so
  // stale cross-team state can never attach a wrong-team player to a new
  // event. The differing retention semantics are therefore ISOLATED at
  // the two call sites, not forked into two selectors or hidden inside
  // the shared one.
  function selectTeam(team, opts) {
    const reconcilePlayer = !!(opts && opts.reconcilePlayer);
    if (matchClock.selectedTeam !== team) {
      matchClock.selectedTeam = team;
      if (reconcilePlayer && matchClock.selectedPlayerId && !playerIdBelongsToTeam(matchClock.selectedPlayerId, team)) {
        matchClock.selectedPlayerId = null;
      }
      renderPlayerSelector();
    }
    renderTeamSelector();
    markAutosaveDirty();
  }
  function selectPlayer(playerId) { matchClock.selectedPlayerId = playerId || null; markAutosaveDirty(); }
  function startSequence() {
    if (matchClock.activeSequenceId) return;
    matchClock.activeSequenceId = `SEQ-${String(matchClock.nextSequenceNumber++).padStart(3, '0')}`;
    renderSequenceControls(); markAutosaveDirty();
  }
  function endSequence() {
    if (!matchClock.activeSequenceId) return;
    matchClock.activeSequenceId = null;
    renderSequenceControls(); markAutosaveDirty();
  }

  // Wire up desktop controls — Stage 3 F3: the desktop (normal workspace)
  // buttons pass reconcilePlayer so player context follows the team.
  const btnTeamOur = document.getElementById('btnTeamOur');
  const btnTeamOpponent = document.getElementById('btnTeamOpponent');
  const selectedPlayerSelect = document.getElementById('selectedPlayerSelect');
  const btnStartSequence = document.getElementById('btnStartSequence');
  const btnEndSequence = document.getElementById('btnEndSequence');
  if (btnTeamOur) btnTeamOur.addEventListener('click', () => selectTeam('our', { reconcilePlayer: true }));
  if (btnTeamOpponent) btnTeamOpponent.addEventListener('click', () => selectTeam('opponent', { reconcilePlayer: true }));
  if (selectedPlayerSelect) selectedPlayerSelect.addEventListener('change', () => selectPlayer(selectedPlayerSelect.value));
  if (btnStartSequence) btnStartSequence.addEventListener('click', startSequence);
  if (btnEndSequence) btnEndSequence.addEventListener('click', endSequence);

  // ---------- Video sync offset UI ----------
  // Convention: matchTime = videoTime + videoSyncOffset
  const videoOffsetInput = document.getElementById('videoOffsetInput');
  function formatOffset(seconds) {
    const sign = seconds >= 0 ? '+' : '-';
    const abs = Math.abs(seconds);
    return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  }
  function parseOffset(str) {
    if (!str) return 0; str = str.trim();
    let sign = 1;
    if (str.startsWith('+')) str = str.slice(1);
    else if (str.startsWith('-')) { sign = -1; str = str.slice(1); }
    str = str.trim();
    if (str.includes(':')) { const parts = str.split(':'); const m = parseInt(parts[0], 10); const s = parseInt(parts[1], 10); if (!isNaN(m) && !isNaN(s)) return sign * (m * 60 + s); }
    const n = parseInt(str, 10); if (!isNaN(n)) return sign * n;
    return 0;
  }
  function renderVideoOffset() { if (videoOffsetInput) videoOffsetInput.value = formatOffset(matchClock.videoSyncOffset); }
  function setVideoOffset(seconds) { matchClock.videoSyncOffset = seconds; renderVideoOffset(); renderMatchClock(); markAutosaveDirty(); }
  function adjustVideoOffset(delta) { setVideoOffset(matchClock.videoSyncOffset + delta); }

  const btnOffsetMinus10 = document.getElementById('btnOffsetMinus10');
  const btnOffsetMinus1 = document.getElementById('btnOffsetMinus1');
  const btnOffsetPlus1 = document.getElementById('btnOffsetPlus1');
  const btnOffsetPlus10 = document.getElementById('btnOffsetPlus10');
  const btnSetOffset = document.getElementById('btnSetOffset');
  if (btnOffsetMinus10) btnOffsetMinus10.addEventListener('click', () => adjustVideoOffset(-10));
  if (btnOffsetMinus1) btnOffsetMinus1.addEventListener('click', () => adjustVideoOffset(-1));
  if (btnOffsetPlus1) btnOffsetPlus1.addEventListener('click', () => adjustVideoOffset(1));
  if (btnOffsetPlus10) btnOffsetPlus10.addEventListener('click', () => adjustVideoOffset(10));
  if (btnSetOffset) btnSetOffset.addEventListener('click', () => { if (videoOffsetInput) setVideoOffset(parseOffset(videoOffsetInput.value)); });
  if (videoOffsetInput) videoOffsetInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { setVideoOffset(parseOffset(videoOffsetInput.value)); videoOffsetInput.blur(); } });

  // ---------- Expanded CSV export ----------
  function buildFullAnalysisCsv() {
    const header = ['Match ID','Date','Competition','Home Team','Away Team','Opponent','Period','Official Minute','Second','Match Seconds','Match Time','Video Time','Team','Primary Player ID','Secondary Player ID','Category','Event','Label','Subtype','Outcome','Phase','Pitch Zone','X','Y','Third','Channel','Score For Before','Score Against Before','Score For After','Score Against After','Score State','Sequence ID','Note','Created At','Updated At','Event Outcome','End X','End Y','End Pitch Zone','End Third','End Channel'];
    const matchId = matchInfo.date ? `${matchInfo.date}_${(matchInfo.opponent || 'unknown').replace(/\s+/g, '_')}` : '';
    const homeTeam = matchInfo.homeAway === 'home' ? 'Us' : (matchInfo.opponent || '');
    const awayTeam = matchInfo.homeAway === 'away' ? 'Us' : (matchInfo.opponent || '');
    const rows = events.map((ev) => {
      const zone = ev.location ? locationZone(ev.location.x, ev.location.y) : '';
      const tp = zone.split(' · ');
      // Stage 8 (spec §9): end-location tail columns, mirroring the X/Y/
      // Zone/Third/Channel pattern (0–100 scale); empty when not set.
      const endZone = ev.endLocation ? locationZone(ev.endLocation.x, ev.endLocation.y) : '';
      const endTp = endZone.split(' · ');
      const sfb = ev.scoreForBefore ?? 0;
      const sab = ev.scoreAgainstBefore ?? 0;
      let scoreState = 'DRAW'; if (sfb > sab) scoreState = 'WINNING'; else if (sfb < sab) scoreState = 'LOSING';
      const qualStr = Object.entries(ev.qualifiers || {}).filter(([,v])=>v).map(([k,v])=>`${k}: ${v}`).join('; ');
      return [csvEscape(matchId),csvEscape(matchInfo.date||''),csvEscape(matchInfo.competition||''),csvEscape(homeTeam),csvEscape(awayTeam),csvEscape(matchInfo.opponent||''),csvEscape(ev.period||''),ev.officialMinute??'',ev.second??'',ev.matchSeconds??'',ev.matchTime!=null?ev.matchTime.toFixed(1):'',ev.videoTime!=null?ev.videoTime.toFixed(1):'',csvEscape(ev.team||''),csvEscape(ev.playerId||''),csvEscape(ev.playerOffId||''),csvEscape(ev.label||''),csvEscape(ev.label||''),csvEscape(ev.label||''),csvEscape(ev.subtype||''),csvEscape(qualStr),'',csvEscape(zone),ev.location?(ev.location.x*100).toFixed(1):'',ev.location?(ev.location.y*100).toFixed(1):'',csvEscape(tp[0]||''),csvEscape(tp[1]||''),sfb,sab,ev.scoreForAfter??'',ev.scoreAgainstAfter??'',csvEscape(scoreState),csvEscape(ev.sequenceId||''),'','','',csvEscape(outcomeCsvValue(ev)),ev.endLocation?(ev.endLocation.x*100).toFixed(1):'',ev.endLocation?(ev.endLocation.y*100).toFixed(1):'',csvEscape(endZone),csvEscape(endTp[0]||''),csvEscape(endTp[1]||'')].join(',');
    });
    return [header.join(','), ...rows].join('\n');
  }

  if (btnExportCsv) {
    btnExportCsv.title = 'Click: Standard CSV | Shift+Click: Full Analysis CSV — each export suggests its own file name (written UTF-8 with BOM)';
    btnExportCsv.addEventListener('click', (e) => {
      if (e.shiftKey) {
        // R2-A: same empty guard as the standard export (both listeners
        // share the same event list).
        if (events.length === 0) {
          showAutosaveToast('Nothing to export — no tagged events in this match yet.');
          return;
        }
        exportCsvFile('match-events-full-analysis', buildFullAnalysisCsv(), events.length);
      }
    });
  }

  // ---------- Save status for Touchline ----------
  // F2.4: now driven by updateTouchlineSaveStatus() above — a read-only
  // telemetry binding on the autosave lifecycle. This painter touches ONLY
  // this one element (never the quick-tag grid) and is idempotent per
  // status value thanks to the equality guard in the caller.
  function renderTouchlineSaveStatus(status) {
    const el = document.getElementById('touchlineSaveStatus');
    if (!el) return;
    if (status === 'saved') { el.textContent = '✓ SAVED'; el.className = 'save-status-saved'; }
    else if (status === 'saving') { el.textContent = 'SAVING...'; el.className = 'save-status-saving'; }
    else if (status === 'error') { el.textContent = '⚠ SAVE ERROR'; el.className = 'save-status-error'; }
  }

  // ---------- Touchline Mode ----------
  let touchlineMode = false;
  const touchlineOverlay = document.getElementById('touchlineOverlay');
  const btnTouchlineToggle = document.getElementById('btnTouchlineToggle');
  const btnExitTouchline = document.getElementById('btnExitTouchline');
  // F1.4: 'Possession' leads the touchline quick tags. It is the most
  // frequent courtside action and — as the only interval tag in the default
  // set — the substrate for every possession metric (Tagged Possession
  // Share, zone durations). Excluding it (the pre-F1.4 state) silently
  // zeroed those metrics for touchline-only matches. handleTagPress()
  // already implements the interval toggle (start → finish), so possession
  // tagging from touchline uses the exact same code path as the desktop
  // tag button; only the button entry point and its recording indicator
  // were missing.
  const QUICK_TAGS = ['Possession','Shot','Chance','Cross','Key Pass','Press','Press Win','Turnover','Recovery','Interception','Duel','Positive Transition','Negative Transition','Goal','Card','Sub'];

  // D2 (touchline-endlocation spec §5): entering Touchline Mode resets the
  // shared pitch-point mode to 'start' — the panel-open law, now on the
  // third surface (the panel, the dock, and the touchline pitch).
  function enterTouchlineMode() { touchlineMode = true; if (touchlineOverlay) touchlineOverlay.style.display = 'flex'; if (btnTouchlineToggle) btnTouchlineToggle.textContent = 'Desktop Mode'; pitchPointMode = 'start'; renderTouchlineQuickTags(); renderTouchlineAll(); }
  // F1.1: exiting Touchline Mode restores the detail panel's normal desktop
  // layering — the .touchline-detail class is touchline-only and is removed
  // here even if the panel is still open (it stays open, exactly as before,
  // now at its normal desktop position/layer).
  // F2.2: exiting also closes any open inline player-picker session (the
  // picker lives inside the overlay; the session id would otherwise freeze
  // the recent feed on the next touchline entry).
  function exitTouchlineMode() { touchlineMode = false; if (touchlineOverlay) touchlineOverlay.style.display = 'none'; if (btnTouchlineToggle) btnTouchlineToggle.textContent = 'Touchline Mode'; if (detailPanel) detailPanel.classList.remove('touchline-detail'); closeTouchlinePlayerPicker(); }
  function toggleTouchlineMode() { if (touchlineMode) exitTouchlineMode(); else enterTouchlineMode(); }

  // F2.3 — cancel (abort) an active interval directly from Touchline Mode.
  // An analyst who accidentally starts a possession interval needs an
  // instant "abort" that discards the in-progress state WITHOUT logging a
  // junk event. Deleting the activeIntervals entry IS the complete cleanup:
  // the interval state is in-memory only (the autosave payload contains
  // only completed events — see buildAutosaveData), so cancel performs NO
  // autosave write and leaves the undo stack untouched (lastLoggedEventId
  // only ever points at LOGGED events; nothing was logged here). The system
  // is immediately ready to tag again — startInterval simply writes a fresh
  // entry on the next tap. This mirrors the exact state-clearing idiom of
  // the load-session / autosave-recovery paths (activeIntervals = {} there,
  // a single-key delete here).
  function cancelTouchlineInterval(label) {
    if (!Object.prototype.hasOwnProperty.call(activeIntervals, label)) return; // already gone — no-op
    delete activeIntervals[label];
    renderTouchlineQuickTags(); // clear the recording state + this ✕ button
    renderTagButtons();         // keep the desktop grid mirror-consistent (F1.4 mirror rule)
  }

  function renderTouchlineQuickTags() {
    const c = document.getElementById('touchlineQuickTags'); if (!c) return; c.innerHTML = '';
    QUICK_TAGS.forEach((label) => {
      // R2-E Phase 1: a quick tag whose definition was DELETED (inactive)
      // renders no button — and (see the click guard below) can never be
      // auto-created back. Without this guard the F1.4 auto-create path
      // would resurrect a deleted tag as a fresh flat tag on first tap,
      // silently undoing the deletion and (for interval labels like
      // Possession) corrupting the interval semantics.
      const deletedDef = tags.find((t) => t.label === label && !isActiveTag(t));
      if (deletedDef) return;
      // F1.4: interval quick tags (Possession) must show their recording
      // state in Touchline Mode — the analyst needs to see that an interval
      // is running and which button stops it. Mirrors the desktop
      // .tag-btn-recording pattern (accent styling + ⏱ glyph), computed
      // from the LIVE tag definition and activeIntervals so an interval
      // started on the desktop button is reflected here too (e.g. after
      // exiting and re-entering Touchline Mode mid-recording).
      const tagDef = tags.find((t) => t.label === label && isActiveTag(t));
      const recording = !!(tagDef && tagDef.interval && isRecordingInterval(tagDef));
      const btn = document.createElement('button');
      btn.className = 'touchline-tag-btn' + (label === 'Goal' ? ' goal-tag' : '') + (recording ? ' recording' : '');
      btn.textContent = label + (recording ? ' ⏱' : '');
      btn.addEventListener('click', () => {
        let tag = tags.find((t) => t.label === label && isActiveTag(t));
        if (!tag) {
          // R2-E Phase 1: an inactive definition for this label means the
          // tag was deleted — never resurrect it via auto-create.
          if (tags.some((t) => t.label === label)) return;
          tag = { label: label, key: '' };
          // F1.4: a Possession quick tag that is auto-created because a
          // loaded session's tag array lacks the default definition must
          // stay an INTERVAL tag — as a flat tag it would log an instant
          // event instead of an interval and silently corrupt possession
          // duration metrics (interval bounds are the possession substrate).
          if (label === 'Possession') tag.interval = true;
          tags.push(tag); renderTagButtons(); populateEventTypeFilter();
          // R2-E Phase 3: an auto-created definition joins the GLOBAL
          // LIBRARY additively ('ensure') — an existing library entry for
          // the label is never replaced by the flat auto-created fallback.
          syncTagLibraryAfterOp('ensure', label, tag);
        }
        handleTagPress(tag);
        // F1.4: re-render the quick-tag grid ONLY for interval tags so the
        // recording state appears/clears immediately after the tap. Instant
        // tags skip the re-render (cheaper, keeps the grid stable); the
        // 250ms renderTouchlineAll timer must never rebuild this grid.
        if (tag.interval) renderTouchlineQuickTags();
        renderTouchlineAll();
      });
      // F2.3: a RECORDING quick-tag button is wrapped in a cell with a small
      // ✕ cancel button at its corner — the instant "abort" for an
      // accidentally-started interval. The ✕ is deliberately secondary to
      // the primary action (tapping the big button itself = finish/stop);
      // no confirmation modal — speed is critical, and an accidental cancel
      // is instantly recoverable (just start the interval again). The
      // wrapper keeps the button a direct grid-size participant, so the
      // 4×4 grid layout and all existing .touchline-tag-btn selectors are
      // unchanged; the ✕ carries its own class.
      if (recording) {
        const cell = document.createElement('div');
        cell.className = 'tl-tag-cell';
        const cancel = document.createElement('button');
        cancel.className = 'tl-tag-cancel';
        cancel.type = 'button';
        cancel.textContent = '✕';
        cancel.title = 'Cancel — discard this interval without logging an event';
        cancel.setAttribute('aria-label', 'Cancel ' + label + ' interval');
        cancel.addEventListener('click', (e) => { e.stopPropagation(); cancelTouchlineInterval(label); });
        cell.appendChild(btn);
        cell.appendChild(cancel);
        c.appendChild(cell);
      } else {
        c.appendChild(btn);
      }
    });
  }

  // ---------- F2.2: inline event correction from the Recent Events feed ----------
  // A live analyst who tags an event against the wrong team or player needs
  // a correction that is faster than leaving Touchline Mode. Every recent
  // card now carries a TEAM badge (tap = toggle our ↔ opponent, instant
  // visual flip) and a PLAYER button (tap = quick picker popover over the
  // feed). Corrections mutate the SAME `events` array through the SAME
  // dispatcher pattern as the detail-panel chips (field mutation →
  // renderEventList → markAutosaveDirty) — no parallel state, no schema
  // change, no new event kinds; analytics/exports/desktop read the same
  // model and therefore reflect the correction immediately.
  // While the player picker is open, renderTouchlineAll() SKIPS the recent
  // feed rebuild (freeze) so the popover and the analyst's scroll position
  // survive the 250ms clock tick; the freeze ends automatically on
  // selection, Done, event removal (undo/delete), or leaving Touchline Mode.
  let touchlineRecentEditEventId = null;

  function touchlineTeamBadgeState(team) {
    return team === 'our' ? 'our' : team === 'opponent' ? 'opp' : 'none';
  }
  function touchlineTeamBadgeText(state) {
    return state === 'our' ? 'US' : state === 'opp' ? 'OPP' : '—';
  }

  function touchlineRecentItemHtml(ev) {
    const p = resolvePlayer(ev.playerId);
    const playerLabel = p ? (p.number ? `#${p.number} ${p.name}` : p.name) : '— no player';
    const teamState = touchlineTeamBadgeState(ev.team);
    // Goal events keep a LOCKED team badge: a goal writes scoreFor/Against
    // snapshots + the live scoreboard at log time (F3 domain); flipping its
    // team inline, without the full score-correction cascade, would corrupt
    // score state. The safe correction path for a misattributed goal is
    // undo (which restores the exact pre-goal score) + re-tag, or the
    // desktop detail panel.
    const isGoal = ev.label === 'Goal' || ev.label === 'GOAL';
    const teamBtn = `<button class="tl-corr-team tl-corr-team-${teamState}${isGoal ? ' locked' : ''}" data-corr="team"${isGoal ? ' title="Goal team is fixed inline (score integrity) — undo + re-tag or use the panel" disabled' : ''}>${touchlineTeamBadgeText(teamState)}</button>`;
    return `<div class="touchline-recent-item" data-event-id="${ev.id}">`
      + `<div class="tl-row-top">${teamBtn}<span class="tl-time">${formatMatchClock(ev.matchTime || ev.time, ev.period)}</span></div>`
      + `<span class="tl-main">${escapeHtml(ev.label)}</span>`
      + `<button class="tl-corr-player" data-corr="player">${escapeHtml(playerLabel)}</button>`
      + `</div>`;
  }

  function applyTouchlineTeamCorrection(ev, btn) {
    if (!ev) return;
    if (ev.label === 'Goal' || ev.label === 'GOAL') return; // locked: score integrity (see touchlineRecentItemHtml)
    const next = ev.team === 'our' ? 'opponent' : 'our';
    ev.team = next;
    // Re-derive `side` with the exact creation-time rule from buildEventBase
    // so the two fields can never disagree (analytics partitions by `team`;
    // `side` tints the desktop event rows). Fine-grained side control
    // (for/against/neutral, panel-only) remains available in the detail panel.
    ev.side = next === 'our' ? 'for' : 'against';
    markAutosaveDirty();
    renderEventList();
    renderTouchlineAll();
    // Instant badge feedback even when the feed is frozen (picker session
    // open): update the tapped button in place as well.
    if (btn) {
      const state = touchlineTeamBadgeState(ev.team);
      btn.textContent = touchlineTeamBadgeText(state);
      btn.className = 'tl-corr-team tl-corr-team-' + state;
    }
  }

  function closeTouchlinePlayerPicker() {
    touchlineRecentEditEventId = null;
    const el = document.getElementById('touchlinePlayerPicker');
    if (el) el.remove();
  }

  function applyTouchlinePlayerCorrection(ev, playerId) {
    if (!ev) return;
    // Same toggle-to-clear semantics as the detail-panel player chips: tapping
    // the already-selected player (or the "None" button) clears the
    // attribution instead of re-selecting it. The field mutated is the exact
    // `playerId` string the tagging-time player selector writes (reference by
    // ID, Phase 1E) — squad membership is resolved at display time.
    ev.playerId = (playerId && ev.playerId !== playerId) ? playerId : null;
    markAutosaveDirty();
    renderEventList();
    closeTouchlinePlayerPicker();
    renderTouchlineAll();
  }

  function openTouchlinePlayerPicker(ev) {
    if (!ev) return;
    closeTouchlinePlayerPicker();
    touchlineRecentEditEventId = ev.id;
    const overlay = document.getElementById('touchlineOverlay');
    if (!overlay) { touchlineRecentEditEventId = null; return; }

    const picker = document.createElement('div');
    picker.id = 'touchlinePlayerPicker';
    picker.className = 'tl-player-picker';

    const p = resolvePlayer(ev.playerId);
    const head = document.createElement('div');
    head.className = 'tl-player-picker-head';
    const currentLabel = p ? (p.number ? `#${p.number} ${p.name}` : p.name) : 'none';
    head.innerHTML = `<span>Correct player · ${escapeHtml(ev.label)} · current: ${escapeHtml(currentLabel)}</span>`;
    const done = document.createElement('button');
    done.className = 'btn btn-ghost tl-player-picker-done';
    done.textContent = 'Done';
    done.addEventListener('click', () => { closeTouchlinePlayerPicker(); renderTouchlineAll(); });
    head.appendChild(done);
    picker.appendChild(head);

    const grid = document.createElement('div');
    grid.className = 'tl-player-picker-grid';
    if (squad.length === 0) {
      const note = document.createElement('div');
      note.className = 'detail-empty-note';
      note.textContent = 'No players added — use "Manage squad" in the top bar.';
      grid.appendChild(note);
    } else {
      const noneBtn = document.createElement('button');
      noneBtn.className = 'touchline-tag-btn' + (ev.playerId ? '' : ' selected');
      noneBtn.textContent = '— None —';
      noneBtn.addEventListener('click', () => applyTouchlinePlayerCorrection(ev, null));
      grid.appendChild(noneBtn);
      squad.forEach((pl) => {
        const b = document.createElement('button');
        b.className = 'touchline-tag-btn' + (ev.playerId === pl.id ? ' selected' : '');
        b.textContent = pl.number ? `#${pl.number} ${pl.name}` : pl.name;
        b.addEventListener('click', () => applyTouchlinePlayerCorrection(ev, pl.id));
        grid.appendChild(b);
      });
    }
    picker.appendChild(grid);
    overlay.appendChild(picker);
  }

  function wireTouchlineRecentItem(item) {
    const id = parseInt(item.dataset.eventId, 10);
    const ev = events.find((e) => e.id === id);
    if (!ev) return;
    const teamBtn = item.querySelector('[data-corr="team"]');
    if (teamBtn) teamBtn.addEventListener('click', (e) => { e.stopPropagation(); applyTouchlineTeamCorrection(ev, teamBtn); });
    const playerBtn = item.querySelector('[data-corr="player"]');
    if (playerBtn) playerBtn.addEventListener('click', (e) => { e.stopPropagation(); openTouchlinePlayerPicker(ev); });
    // Preserved pre-F2.2 behavior: tapping the card body seeks the video to
    // the event (video domain, F1.2) when a video is loaded; the correction
    // buttons above stop propagation so they never trigger a seek.
    item.addEventListener('click', () => { if (currentVideoPath && ev.videoTime !== null) seekTo(ev.videoTime); });
  }

  function renderTouchlineAll() {
    if (!touchlineMode) return;
    const seconds = getCurrentMatchSeconds();
    const tlClock = document.getElementById('touchlineClock');
    const tlPeriod = document.getElementById('touchlinePeriod');
    if (tlClock) tlClock.textContent = formatMatchClock(seconds, matchClock.period);
    if (tlPeriod) tlPeriod.textContent = PERIOD_LABELS[matchClock.period] || matchClock.period;
    const tlScore = document.getElementById('touchlineScore');
    if (tlScore) tlScore.textContent = `${matchClock.scoreFor} — ${matchClock.scoreAgainst}`;
    const tlState = document.getElementById('touchlineScoreState');
    if (tlState) { let s='draw',l='DRAW'; if(matchClock.scoreFor>matchClock.scoreAgainst){s='winning';l='WINNING';} else if(matchClock.scoreFor<matchClock.scoreAgainst){s='losing';l='LOSING';} tlState.textContent=l; tlState.className='touchline-score-state '+s; }
    const tlOur=document.getElementById('tlBtnTeamOur'), tlOpp=document.getElementById('tlBtnTeamOpp');
    if(tlOur)tlOur.classList.toggle('active',matchClock.selectedTeam==='our');
    if(tlOpp)tlOpp.classList.toggle('active',matchClock.selectedTeam==='opponent');
    const tlPS=document.getElementById('tlPlayerSelect');
    if(tlPS){const cur=matchClock.selectedPlayerId||'';tlPS.innerHTML=['<option value="">— None —</option>'].concat(squad.map(p=>`<option value="${escapeHtml(p.id)}">${escapeHtml(p.number?`${p.number} ${p.name}`:p.name)}</option>`)).join('');tlPS.value=cur;}
    const tlSS=document.getElementById('tlBtnStartSeq'),tlES=document.getElementById('tlBtnEndSeq'),tlAS=document.getElementById('tlActiveSeq');
    if(tlSS)tlSS.disabled=!!matchClock.activeSequenceId; if(tlES)tlES.disabled=!matchClock.activeSequenceId; if(tlAS)tlAS.textContent=matchClock.activeSequenceId||'';
    const tlBS=document.getElementById('tlBtnStart'),tlBP=document.getElementById('tlBtnPause'),tlBEH=document.getElementById('tlBtnEndHalf'),tlBNH=document.getElementById('tlBtnNextHalf');
    if(tlBS)tlBS.disabled=matchClock.clockRunning||matchClock.period==='FT'; if(tlBP)tlBP.disabled=!matchClock.clockRunning;
    if(tlBEH)tlBEH.disabled=matchClock.period==='PRE_MATCH'||matchClock.period==='HT'||matchClock.period==='FT'||matchClock.period==='ET_HT';
    if(tlBNH){tlBNH.disabled=!(matchClock.period==='HT'||matchClock.period==='FT'||matchClock.period==='ET_HT');if(matchClock.period==='HT')tlBNH.textContent='Start 2nd Half';else if(matchClock.period==='FT')tlBNH.textContent='Start Extra Time';else if(matchClock.period==='ET_HT')tlBNH.textContent='Start ET 2nd Half';else tlBNH.textContent='Next Half';}
    const tlBU=document.getElementById('tlBtnUndo');
    if(tlBU)tlBU.disabled=lastLoggedEventId==null||!events.some(e=>e.id===lastLoggedEventId);
    const tlR=document.getElementById('touchlineRecentEvents');
    if(tlR){
      // F2.2: while a player-picker session is open the feed rebuild is
      // FROZEN — the popover and the analyst's scroll position survive the
      // 250ms tick (new tags appear the moment the session ends). If the
      // event under correction vanished (undo/delete), the session ends
      // automatically here and the feed rebuilds.
      let editActive=false;
      if(touchlineRecentEditEventId!=null){
        if(events.some((e)=>e.id===touchlineRecentEditEventId)) editActive=true;
        else closeTouchlinePlayerPicker();
      }
      if(!editActive){
        const recent=events.slice(-10).reverse();
        tlR.innerHTML=recent.map(touchlineRecentItemHtml).join('');
        tlR.querySelectorAll('.touchline-recent-item').forEach(wireTouchlineRecentItem);
      }
    }
    const tlPitch=document.getElementById('touchlinePitchSvg'),tlReadout=document.getElementById('touchlinePitchReadout');
    // D2 (touchline-endlocation spec §4/§6/§7): the touchline pitch gains
    // the Stage 8 end-point layer — start dot + hollow end dot + dashed
    // segment via the module's geometry (the same classes the panel and
    // dock use; the segment draws under the dots), and the readout hosts
    // the shared Start/End chips + legend + Clear end whenever the CLICK
    // TARGET (lastLoggedEventId) is end-capable (flag OR existing end —
    // the dock's law, subject-independent: the chips show as soon as an
    // end-capable event is the last logged one, before any pitch tap —
    // §15 ruling 5, owner QA 2026-12-17). The subject rule (latest located
    // event) and the plain-text readout otherwise are unchanged.
    if(tlPitch){
      const tgt=events.find(x=>x.id===lastLoggedEventId);
      const tgtTag=tgt?tags.find(t=>isActiveTag(t)&&t.label===tgt.label):null;
      tlPitch.innerHTML=pitchMarkingsSvg();
      const last=[...events].reverse().find(e=>e.location);
      let zone='No location set';
      if(last&&last.location){
        const seg=last.endLocation?TouchlineEndLocation.segmentGeometry(last.location,last.endLocation):null;
        if(seg)tlPitch.innerHTML+=`<line class="${seg.className}" x1="${seg.x1}" y1="${seg.y1}" x2="${seg.x2}" y2="${seg.y2}"/>`;
        tlPitch.innerHTML+=`<circle class="pitch-marker" cx="${(last.location.x*700).toFixed(1)}" cy="${(last.location.y*450).toFixed(1)}" r="8"/>`;
        const ed=last.endLocation?TouchlineEndLocation.endDotGeometry(last.endLocation):null;
        if(ed)tlPitch.innerHTML+=`<circle class="${ed.className}" cx="${ed.cx}" cy="${ed.cy}" r="${ed.r}"/>`;
        zone=locationZone(last.location.x,last.location.y)+(last.endLocation?` → ${locationZone(last.endLocation.x,last.endLocation.y)} (end)`:'');
      }
      if(tlReadout){
        if(tgt&&TouchlineEndLocation.endCapable(tgtTag&&tgtTag.endPoint,tgt.endLocation)){
          tlReadout.innerHTML=`<span class="pitch-dock-readout-text">${escapeHtml(zone)}</span>`+
            `<span class="pitch-mode">`+
            `<button type="button" class="chip pitch-mode-btn${pitchPointMode==='start'?' selected':''}" id="tlPitchModeStart">Start point</button>`+
            `<button type="button" class="chip pitch-mode-btn${pitchPointMode==='end'?' selected':''}" id="tlPitchModeEnd">End point</button>`+
            (tgt.endLocation?`<button type="button" class="chip pitch-clear-btn" id="tlClearEndLocation">Clear end</button>`:'')+
            `</span>`+
            `<span class="pitch-mode-legend">${TouchlineEndLocation.legendText(pitchPointMode)}</span>`;
          const tms=tlReadout.querySelector('#tlPitchModeStart'),tme=tlReadout.querySelector('#tlPitchModeEnd'),tmc=tlReadout.querySelector('#tlClearEndLocation');
          if(tms)tms.addEventListener('click',(cl)=>{cl.stopPropagation();pitchPointMode='start';renderTouchlineAll();if(activeDetailEvent)renderDetailPanel();renderPitchDock();});
          if(tme)tme.addEventListener('click',(cl)=>{cl.stopPropagation();pitchPointMode='end';renderTouchlineAll();if(activeDetailEvent)renderDetailPanel();renderPitchDock();});
          if(tmc)tmc.addEventListener('click',(cl)=>{cl.stopPropagation();if(!tgt)return;tgt.endLocation=null;markAutosaveDirty();renderTouchlineAll();if(activeDetailEvent===tgt)renderDetailPanel();renderPitchDock();renderEventList();});
        } else {
          tlReadout.textContent=zone;
        }
      }
    }
  }

  if (btnTouchlineToggle) btnTouchlineToggle.addEventListener('click', toggleTouchlineMode);

  // (5) P2 polish round: theme toggle — sunlight (white & red) default,
  // legacy dark palette opt-in. The head inline script applies the persisted
  // choice before first paint; this keeps the label in sync and persists flips.
  const btnThemeToggle = document.getElementById('btnThemeToggle');
  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'sunlight';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('matchtag-theme', t); } catch (e) { /* private mode */ }
    if (btnThemeToggle) btnThemeToggle.innerHTML = t === 'dark' ? '&#9728; Sunlight' : '&#9790; Dark';
  }
  if (btnThemeToggle) btnThemeToggle.addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'sunlight' : 'dark');
  });
  {
    let saved = 'sunlight';
    try { saved = localStorage.getItem('matchtag-theme') || 'sunlight'; } catch (e) { /* private mode */ }
    applyTheme(saved);
  }
  if (btnExitTouchline) btnExitTouchline.addEventListener('click', exitTouchlineMode);
  const tlBtnStart=document.getElementById('tlBtnStart'),tlBtnPause=document.getElementById('tlBtnPause'),tlBtnEndHalf=document.getElementById('tlBtnEndHalf'),tlBtnNextHalf=document.getElementById('tlBtnNextHalf');
  if(tlBtnStart)tlBtnStart.addEventListener('click',()=>{startMatchClock();renderTouchlineAll();});
  if(tlBtnPause)tlBtnPause.addEventListener('click',()=>{pauseMatchClock();renderTouchlineAll();});
  if(tlBtnEndHalf)tlBtnEndHalf.addEventListener('click',()=>{endHalf();renderTouchlineAll();});
  if(tlBtnNextHalf)tlBtnNextHalf.addEventListener('click',()=>{startNextHalf();renderTouchlineAll();});
  const tlBtnTeamOur=document.getElementById('tlBtnTeamOur'),tlBtnTeamOpp=document.getElementById('tlBtnTeamOpp'),tlPlayerSelect=document.getElementById('tlPlayerSelect'),tlBtnStartSeq=document.getElementById('tlBtnStartSeq'),tlBtnEndSeq=document.getElementById('tlBtnEndSeq'),tlBtnUndo=document.getElementById('tlBtnUndo');
  if(tlBtnTeamOur)tlBtnTeamOur.addEventListener('click',()=>{selectTeam('our');renderTouchlineAll();});
  if(tlBtnTeamOpp)tlBtnTeamOpp.addEventListener('click',()=>{selectTeam('opponent');renderTouchlineAll();});
  if(tlPlayerSelect)tlPlayerSelect.addEventListener('change',()=>{selectPlayer(tlPlayerSelect.value);renderTouchlineAll();});
  if(tlBtnStartSeq)tlBtnStartSeq.addEventListener('click',()=>{startSequence();renderTouchlineAll();});
  if(tlBtnEndSeq)tlBtnEndSeq.addEventListener('click',()=>{endSequence();renderTouchlineAll();});
  if(tlBtnUndo)tlBtnUndo.addEventListener('click',()=>{undoLastTag();renderTouchlineAll();});
  const tlPitchSvg=document.getElementById('touchlinePitchSvg');
  // D2 (touchline-endlocation spec §3/§5): the click maps through the
  // module's letterbox-aware law (byte-equivalent to pitchPointFromClick on
  // this 700x450 viewBox — no second mapping methodology; corrects the raw
  // rect-fraction math on non-700:450 boxes), and the shared mode decides
  // which point it sets (the dock's routing law). Setting either point
  // marks the autosave; the detail panel refreshes when it is open on the
  // same event (F1.1: both surfaces can be visible at once).
  if(tlPitchSvg)tlPitchSvg.addEventListener('click',(e)=>{if(!lastLoggedEventId)return;const ev=events.find(x=>x.id===lastLoggedEventId);if(!ev)return;const rect=tlPitchSvg.getBoundingClientRect();const pt=TouchlineEndLocation.pointFromTouchlineClick(e.clientX,e.clientY,{left:rect.left,top:rect.top,width:rect.width,height:rect.height});if(pitchPointMode==='end')ev.endLocation=pt; else ev.location=pt;markAutosaveDirty();if(activeDetailEvent===ev)renderDetailPanel();renderTouchlineAll();});

  // ---------- Wire up open-video buttons ----------

  btnOpenVideo.addEventListener('click', openVideo);
  btnOpenVideoEmpty.addEventListener('click', openVideo);

  // ---------- Init ----------

  video.style.display = 'none';
  // Stage 3 F5/F6/F7 + FLOATING WINDOW: boot at the responsive default
  // width for the current window (smaller windows get a smaller dock),
  // unless a validated v:2 width override was restored from localStorage
  // — a restored width is a manual size (D1-only cap). A restored v:2
  // position (window-relative) is applied AFTER the size so the
  // containment clamp sees the final width; without a position override
  // the DEFAULT home — the video frame's bottom-right corner — is
  // computed from the frame's live rect in window coordinates.
  const pitchDockRestored = readPitchDockState();
  if (pitchDockRestored && Number.isFinite(pitchDockRestored.width)) {
    pitchDockManualWidth = true;
    applyPitchDockWidth(pitchDockRestored.width);
  } else {
    applyPitchDockWidth(pitchDockBootWidth());
  }
  if (pitchDockRestored && Number.isFinite(pitchDockRestored.left) && Number.isFinite(pitchDockRestored.top)) {
    pitchDockPositionOverridden = true; // a restored position is a user placement
    applyPitchDockPosition(pitchDockRestored.left, pitchDockRestored.top);
  } else {
    pitchDockPositionOverridden = false;
    applyPitchDockDefaultPosition(); // FLOATING WINDOW: the frame's bottom-right home, in window coordinates
  }
  renderPitchDock();
  renderTagButtons();
  populateEventTypeFilter();
  renderEventList();
  updateUndoButton();
  renderMatchSummary();
  renderDirtyIndicator();
  renderMatchClock();
  startClockDisplayTimer();
  renderTeamSelector();
  renderPlayerSelector();
  renderSequenceControls();
  renderScoreboard();
  renderVideoOffset();

  window.matchtag.loadSquad()
    .then((loaded) => {
      if (Array.isArray(loaded) && loaded.length) {
        squad = loaded;
        const maxId = squad.reduce((max, p) => {
          const num = parseInt(String(p.id).replace('player_', ''), 10);
          return isNaN(num) ? max : Math.max(max, num);
        }, 0);
        nextPlayerId = maxId + 1;
      }
      renderPlayerSelector();
    })
    .catch(() => {
      // no squad file yet - fine, start empty
    })
    .finally(() => {
      // Now that the squad is loaded (or we've decided to start empty),
      // load the persistent GLOBAL tag library, THEN check for a
      // recoverable autosave. Strict order (R2-E Phase 3): the library
      // establishes the global working set first; a recovery then
      // REPLACES it with the recovered session's own tags (session
      // scope). Neither step writes tags.json, and the recovery check
      // can never race the library load.
      loadTagLibraryAtStartup()
        .catch(() => { /* library load is best-effort — defaults already stand */ })
        .finally(() => {
          checkForRecoverableAutosave();
        });
    });
})();
