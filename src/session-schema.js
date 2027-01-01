// PitchLog / MatchTag — session schema versioning (W2-a machinery).
// =====================================================================
// The session migration ladder MOVED VERBATIM from src/main.js (spec
// PitchLog-SESSION-SCHEMA-v1.0 §5.1: no improvements while moving), plus
// the new additive v5→v6 step (Chance gains `Size: {Big, Regular}`).
//
// WHY A SHARED MODULE: the ladder used to live in the Electron main
// process ("the file-reading layer"), which left the WEB persistence
// paths unmigrated — browser-shim.js autosave reads and (pre-W2-a) session
// downloads carried no version stamp and no migration. Every persisted
// consumer now delegates here:
//   - Electron main (src/main.js) on session/autosave/multi-session load;
//   - browser shim (src/browser-shim.js) on localStorage autosave read,
//     and it stamps SESSION_SCHEMA_VERSION on every write/download.
// UMD: window.SessionSchema in the renderer, module.exports in Node
// (same wrapper as analytics.js). Pure: object transforms only, no I/O.
//
// Every persisted file (session JSON, squad JSON, autosave JSON, tag
// library JSON) carries a `__schemaVersion` field. Files saved by the
// original (pre-Phase-1C) app have no version field — those are treated
// as version 0 and migrated to the current version on load.

'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SessionSchema = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

var SPEC = 'PitchLog-SESSION-SCHEMA-v1.0';

// Shared additive taxonomy rule (W2-c refactor of the W2-a v6 rule —
// behavior-preserving, spec PitchLog-OWN-GOAL-v1.0 §6.3): append `group` to
// every tag labelled exactly `label` that lacks a group of that name. Pure:
// returns a new array; never mutates the input; non-object entries pass
// through untouched (the caller's filter/normalizer owns sanitation).
function applyGroup(tags, label, group) {
  if (!Array.isArray(tags)) return tags;
  return tags.map((t) => {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return t;
    if (t.label !== label) return t;
    const groups = Array.isArray(t.qualifierGroups) ? t.qualifierGroups : null;
    if (groups && groups.some((g) => g && g.name === group.name)) return t;
    const clone = Object.assign({}, t);
    clone.qualifierGroups = (groups ? groups.slice() : []).concat([group]);
    return clone;
  });
}

var SIZE_GROUP_W2A = { name: 'Size', options: ['Big', 'Regular'] };
var OG_GROUP_W2C = { name: 'Own goal', options: ['Yes'] };
var CTX_GROUP_W2B = { name: 'Context', options: ['Set press', 'Counter-press', 'Rest-defence'] };

// P6 (2027-01-01, owner live-QA report — "just a dot"): Stage 8 authorized
// BOTH sides of end-point tagging: the event `endLocation` field (wired in
// the v4→v5 step below) AND the tag-library capability flag (`endPoint:
// true` on Pass / Key Pass / Cross, PitchLog-PASS-ENDLOCATION-SPEC-v1.0
// §5) — but only the EVENT side was ever wired into the migration. Every
// tag library saved before Stage 8 therefore loads with flagless
// Pass/Key Pass/Cross tags: the Start/End chips never appear on any
// surface and every located event is "just a dot". This step restores the
// DEFAULT CAPABILITY FLAG exactly the way the v6/v7/v8 steps restore
// default qualifier groups: additive-only, label-scoped, idempotent.
//   - ABSENCE gains the flag (the pre-Stage-8 shape — the library predates
//     the key and could never have carried it);
//   - an explicit `endPoint: false` SURVIVES (a deliberate hand opt-out is
//     never overridden — the strongest distinction the stored shape allows,
//     since the editor's uncheck path deletes the key);
//   - any other label is untouched (Shot/Goal stay origin-only BY DESIGN —
//     the outcome subtype is a shot's end, never a pitch end point).
// Pure: returns a new array; never mutates the input; non-object entries
// pass through untouched (the caller's filter/normalizer owns sanitation).
var END_POINT_LABELS_V5 = ['Pass', 'Key Pass', 'Cross'];

function upgradeTagsV5(tags) {
  if (!Array.isArray(tags)) return tags;
  return tags.map((t) => {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return t;
    if (END_POINT_LABELS_V5.indexOf(t.label) === -1) return t;
    if ('endPoint' in t) return t; // explicit true stays; explicit false is a deliberate opt-out
    const clone = Object.assign({}, t);
    clone.endPoint = true;
    return clone;
  });
}

// W2-a v6 taxonomy step (spec §4): append the Size qualifier group to
// every Chance-labelled tag that lacks one. Thin wrapper over applyGroup —
// observable behavior byte-identical to the original inline rule (the W2A
// suite pins it and passes unamended).
function upgradeTagsV6(tags) {
  return applyGroup(tags, 'Chance', SIZE_GROUP_W2A);
}

// W2-c v7 taxonomy step (spec PitchLog-OWN-GOAL-v1.0 §4): applies BOTH
// authorized taxonomy rules in version order — Chance/Size (v6) then
// Goal/Own goal (v7). Idempotent subsumption: a v6 library gains only the
// Goal group, a v5 library gains both, an upgraded library is untouched.
function upgradeTagsV7(tags) {
  return applyGroup(applyGroup(tags, 'Chance', SIZE_GROUP_W2A), 'Goal', OG_GROUP_W2C);
}

// W2-b v8 taxonomy step (spec PitchLog-PRESS-CONTEXT-v1.0 §4): applies ALL
// authorized taxonomy rules in version order — Chance/Size (v6), Goal/Own
// goal (v7), Press/Context (v8). Idempotent subsumption chain: a v7 library
// gains only the Press group, older libraries gain everything they lack,
// an upgraded library is untouched.
function upgradeTagsV8(tags) {
  return applyGroup(applyGroup(applyGroup(tags, 'Chance', SIZE_GROUP_W2A), 'Goal', OG_GROUP_W2C), 'Press', CTX_GROUP_W2B);
}

// --- Schema versioning & migration ---
//
// Every persisted file (session JSON, squad JSON, autosave JSON, tag
// library JSON) carries a `__schemaVersion` field. Files saved by the original (pre-Phase-1C) app
// have no version field — those are treated as version 0 and migrated to
// the current version on load. This establishes the framework for all
// future schema changes: instead of silently breaking old files, the
// migration function transforms them into the current shape before the
// renderer ever sees them.
//
// Current schema version: 8
//   - v0 → v1: add __schemaVersion; ensure events/tags/squad are arrays;
//     normalize each event's optional fields with null defaults; ensure
//     matchInfo is an object. No structural changes to user-facing data.
//   - v1 → v2: convert event.player/playerOff/playerOn (snapshot objects
//     {id, number, name}) to event.playerId/playerOffId/playerOnId
//     (plain string references). This fixes the audit's R4 risk.
//   - v2 → v3: add match-time fields to every event (videoTime, matchTime,
//     matchSeconds, officialMinute, second, period) and add matchClock
//     object to the session. Also adds team, sequenceId, and score-before
//     fields to events. The legacy `time` field is preserved for backward
//     compatibility.
//   - v3 → v4 (R1): add the first-class `outcome` field to every event
//     (null default). Stored values are only 'SUCCESS' | 'FAILURE' | null
//     — never free-form strings, never in qualifiers{}. Migration NEVER
//     infers SUCCESS/FAILURE from historical data (a v3 Pass qualifier
//     'Outcome: Successful' stays a qualifier — untouched) and never
//     alters any other event field: it only adds outcome: null to events
//     that lack the field.
//   - v4 → v5 (Stage 8): add the optional `endLocation` field to every
//     event (null default). A stored value is accepted only if it is an
//     object with finite numeric `x` and `y`; anything else (wrong shape,
//     non-numeric, string-encoded, array) is migrated to `null`. Migration
//     NEVER infers an end location from `location`, qualifiers, or any
//     other field, and never alters any other event field.
//   - v5 → v6 (W2-a / NC-5): the DEFAULT Chance taxonomy gains the
//     qualifier group `Size: {Big, Regular}` in every embedded tag
//     library (see upgradeTagsV6 below). Tags only — events are never
//     touched and nothing is inferred from history.
//   - v6 → v7 (W2-c / NC-14): the DEFAULT Goal taxonomy gains the
//     qualifier group `Own goal: {Yes}` in every embedded tag library
//     (see upgradeTagsV7 below). Tags only — events are never touched;
//     protocol T3 semantics unchanged (the flag is metadata).
//   - v8 → v9 (DM-1a / PitchLog-EVENT-LINKAGE-v1.0): the event-linkage
//     step — the IDENTITY on tags. The only new data surface is the
//     OPTIONAL per-event field `relatedEventId` (int | absent, the id of
//     another event in the same session), and it is NEVER touched here:
//     no default is injected (a v9 event may simply lack the field),
//     nothing is validated or coerced (semantic validation is the read
//     side's job — dangling ids count as unlinked there), and nothing is
//     dropped: the v0→v1 coalescer's unknown-field preservation already
//     carries the field verbatim through every lower-version step. No
//     existing field, tag, or behavior changes (spec §2.1 additive-only).
//
// Migration runs in the main process (the file-reading layer) so the
// renderer always receives data at the current schema version and never
// has to worry about legacy formats.

const SESSION_SCHEMA_VERSION = 9;

// Migrate a session object (from file:loadSession, file:loadMultipleSessions,
// or autosave:read) to CURRENT_SCHEMA_VERSION. Returns the migrated object
// or throws if the file is from a newer schema version than this app supports.
function migrateSessionData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid session data: expected a JSON object.');
  }

  const fileVersion = (typeof data.__schemaVersion === 'number') ? data.__schemaVersion : 0;

  if (fileVersion > SESSION_SCHEMA_VERSION) {
    throw new Error(
      'This session was saved by a newer version of MatchTag ' +
      '(schema v' + fileVersion + '). This app supports up to v' +
      SESSION_SCHEMA_VERSION + '. Please update MatchTag to load it.'
    );
  }

  if (fileVersion === SESSION_SCHEMA_VERSION) {
    return data; // already current
  }

  // --- v0 → v1 migration ---
  let migrated = Object.assign({}, data);
  migrated.__schemaVersion = 1;

  // Ensure top-level arrays exist
  if (!Array.isArray(migrated.events)) migrated.events = [];
  if (!Array.isArray(migrated.tags)) migrated.tags = [];
  if (!Array.isArray(migrated.squad)) migrated.squad = [];

  // Ensure matchInfo is an object (the renderer merges it onto blankMatchInfo)
  if (!migrated.matchInfo || typeof migrated.matchInfo !== 'object' || Array.isArray(migrated.matchInfo)) {
    migrated.matchInfo = {};
  }

  // Normalize each event: ensure required fields and null-default optional fields.
  // This centralizes the defensive coalescing that the renderer previously did
  // inline, so loaded data is always well-formed regardless of file origin.
  migrated.events = migrated.events.map((ev) => {
    if (!ev || typeof ev !== 'object' || Array.isArray(ev)) {
      // Skip non-object entries (corrupt file); they'll be filtered below
      return null;
    }
    const normalized = {
      id: (typeof ev.id === 'number' && isFinite(ev.id)) ? ev.id : 0,
      time: (typeof ev.time === 'number' && isFinite(ev.time)) ? ev.time : 0,
      label: (typeof ev.label === 'string') ? ev.label : 'Unknown',
      subtype: ev.subtype ?? null,
      qualifiers: (ev.qualifiers && typeof ev.qualifiers === 'object' && !Array.isArray(ev.qualifiers)) ? ev.qualifiers : {},
      location: (ev.location && typeof ev.location === 'object' && !Array.isArray(ev.location) && typeof ev.location.x === 'number' && typeof ev.location.y === 'number') ? { x: ev.location.x, y: ev.location.y } : null,
      player: ev.player ?? null,
      playerOff: ev.playerOff ?? null,
      playerOn: ev.playerOn ?? null,
      side: ev.side ?? null,
      isInterval: ev.isInterval === true
    };
    if (normalized.isInterval) {
      normalized.startTime = (typeof ev.startTime === 'number' && isFinite(ev.startTime)) ? ev.startTime : normalized.time;
      normalized.endTime = (typeof ev.endTime === 'number' && isFinite(ev.endTime)) ? ev.endTime : normalized.time;
    }
    // Preserve any other fields the migration doesn't know about (forward-compat)
    Object.keys(ev).forEach((k) => {
      if (!(k in normalized)) normalized[k] = ev[k];
    });
    return normalized;
  }).filter(Boolean);

  // Normalize squad entries
  migrated.squad = migrated.squad.map((p) => {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    return {
      id: (typeof p.id === 'string') ? p.id : ('player_' + Math.random().toString(36).slice(2, 10)),
      number: (typeof p.number === 'string') ? p.number : String(p.number ?? ''),
      name: (typeof p.name === 'string') ? p.name : 'Unknown'
    };
  }).filter(Boolean);

  // --- v1 → v2 migration: convert player snapshots to playerId references ---
  //
  // v1 events stored player/playerOff/playerOn as snapshot objects:
  //   { id: 'player_3', number: '10', name: 'Abebe Bikila' }
  //
  // v2 events store playerId/playerOffId/playerOnId as plain strings:
  //   'player_3'
  //
  // The renderer resolves the ID to the current squad entry at display time,
  // so renaming a player in the squad now updates all past events. If the
  // player no longer exists in the squad, the renderer shows "Unknown player".
  //
  // This migration extracts the ID from the snapshot and drops the snapshot.
  // It handles: valid snapshots, null, missing fields, and corrupt entries.
  if (migrated.__schemaVersion < 2) {
    migrated.events = migrated.events.map((ev) => {
      const v2 = Object.assign({}, ev);

      // Convert player snapshot → playerId
      if ('playerId' in v2) {
        // Already has playerId (forward-compatible) — ensure it's a string or null
        v2.playerId = (typeof v2.playerId === 'string') ? v2.playerId : null;
      } else if (ev.player && typeof ev.player === 'object' && !Array.isArray(ev.player) && typeof ev.player.id === 'string') {
        v2.playerId = ev.player.id;
      } else {
        v2.playerId = null;
      }
      delete v2.player;

      // Convert playerOff snapshot → playerOffId
      if ('playerOffId' in v2) {
        v2.playerOffId = (typeof v2.playerOffId === 'string') ? v2.playerOffId : null;
      } else if (ev.playerOff && typeof ev.playerOff === 'object' && !Array.isArray(ev.playerOff) && typeof ev.playerOff.id === 'string') {
        v2.playerOffId = ev.playerOff.id;
      } else {
        v2.playerOffId = null;
      }
      delete v2.playerOff;

      // Convert playerOn snapshot → playerOnId
      if ('playerOnId' in v2) {
        v2.playerOnId = (typeof v2.playerOnId === 'string') ? v2.playerOnId : null;
      } else if (ev.playerOn && typeof ev.playerOn === 'object' && !Array.isArray(ev.playerOn) && typeof ev.playerOn.id === 'string') {
        v2.playerOnId = ev.playerOn.id;
      } else {
        v2.playerOnId = null;
      }
      delete v2.playerOn;

      return v2;
    });
    migrated.__schemaVersion = 2;
  }

  // --- v2 → v3 migration: add match-time fields to events + matchClock ---
  if (migrated.__schemaVersion < 3) {
    migrated.events = migrated.events.map((ev) => {
      const v3 = Object.assign({}, ev);
      const time = (typeof ev.time === 'number' && isFinite(ev.time)) ? ev.time : 0;
      if (!('videoTime' in v3)) v3.videoTime = null;
      if (!('matchTime' in v3)) v3.matchTime = time;
      if (!('matchSeconds' in v3)) v3.matchSeconds = Math.floor(time);
      if (!('officialMinute' in v3)) v3.officialMinute = Math.ceil(time / 60);
      if (!('second' in v3)) v3.second = Math.floor(time) % 60;
      if (!('period' in v3)) v3.period = '2H';
      // Team ownership is only assigned when the legacy `side` evidence
      // supports it: 'for' → 'our', 'against' → 'opponent'. A neutral,
      // unknown, or missing side yields team = null — the schema's explicit
      // "unknown" value (new events already carry team:null via the
      // defensive branch in buildEventBase, and every consumer — full-
      // analysis CSV `ev.team||''`, touchline `ev.team==='opponent'` —
      // treats null as unknown). The original legacy `side` value is
      // always preserved; migration never invents team ownership.
      if (!('team' in v3)) v3.team = ev.side === 'for' ? 'our' : (ev.side === 'against' ? 'opponent' : null);
      if (!('sequenceId' in v3)) v3.sequenceId = null;
      if (!('scoreForBefore' in v3)) v3.scoreForBefore = 0;
      if (!('scoreAgainstBefore' in v3)) v3.scoreAgainstBefore = 0;
      return v3;
    });
    if (!migrated.matchClock || typeof migrated.matchClock !== 'object') {
      migrated.matchClock = {
        clockStartedAt: null, clockBaseSeconds: 0, clockRunning: false,
        period: 'PRE_MATCH', scoreFor: 0, scoreAgainst: 0,
        videoSyncOffset: 0, selectedTeam: 'our', selectedPlayerId: null,
        activeSequenceId: null, nextSequenceNumber: 1
      };
    }
    migrated.__schemaVersion = 3;
  }

  // --- v3 → v4 migration: add the first-class outcome field (R1) ---
  //
  // Every event gains `outcome` with an explicit null default. The rule is
  // strictly additive: only events that lack the field get outcome: null;
  // nothing else on any event is read, derived, or rewritten. In particular
  // NO outcome is ever inferred from history — not from qualifiers (a v3
  // Pass's 'Outcome: Successful' qualifier remains exactly that qualifier),
  // not from labels, not from subtypes. A pre-existing outcome value on a
  // forward-edited file is carried through verbatim (same preserve-unknown-
  // fields philosophy as the v2/v3 steps); semantic validation of the
  // stored value ('SUCCESS' | 'FAILURE' | null) is the analytics layer's
  // data-quality job, not the migration's.
  if (migrated.__schemaVersion < 4) {
    migrated.events = migrated.events.map((ev) => {
      const v4 = Object.assign({}, ev);
      if (!('outcome' in v4)) v4.outcome = null;
      return v4;
    });
    migrated.__schemaVersion = 4;
  }

  // --- v4 → v5 migration (Stage 8): add the optional endLocation field ---
  //
  // Every event gains `endLocation` with an explicit null default. The
  // acceptance rule is strict (spec §4): a stored value is kept only if it
  // is an object (not an array) with finite numeric `x` and `y` — it is
  // re-stored as a plain { x, y } pair; ANYTHING else (wrong shape,
  // non-numeric, string-encoded, array, non-finite) is migrated to null.
  // Migration NEVER infers an end location from `location`, qualifiers, or
  // any other field, and never alters any other event field — unknown keys
  // are carried through verbatim (same preserve philosophy as every step).
  if (migrated.__schemaVersion < 5) {
    migrated.events = migrated.events.map((ev) => {
      if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return ev;
      const v5 = Object.assign({}, ev);
      const end = v5.endLocation;
      const valid = (end && typeof end === 'object' && !Array.isArray(end) &&
        typeof end.x === 'number' && isFinite(end.x) &&
        typeof end.y === 'number' && isFinite(end.y));
      v5.endLocation = valid ? { x: end.x, y: end.y } : null;
      return v5;
    });
    // P6: the TAG side of the same Stage 8 authorization — restores the
    // `endPoint` capability flag pre-v5 embedded libraries never carried
    // (see upgradeTagsV5 above for the full law). Additive, idempotent;
    // events untouched by this line (the map above owns them).
    migrated.tags = upgradeTagsV5(migrated.tags);
    migrated.__schemaVersion = 5;
  }


  // --- v5 → v6 migration (W2-a / NC-5): Chance gains the Size qualifier group ---
  //
  // Additive taxonomy change on the payload's EMBEDDED TAG LIBRARY ONLY:
  // every usable tag labelled exactly 'Chance' that has no 'Size' qualifier
  // group gains { name: 'Size', options: ['Big', 'Regular'] } (custom
  // Chance-labelled tags included — the analytics read label === 'Chance').
  // EVENTS ARE NEVER TOUCHED: no Size is injected into any event's
  // qualifiers, nothing is inferred from history (the R1 migration law
  // carries through), historical Chance events simply have no Size value —
  // the analytics "unknown" bucket. All other tag fields pass through
  // verbatim; the input is never mutated; re-running on a v6 payload is a
  // no-op (the early return above already guards that).
  if (migrated.__schemaVersion < 6) {
    migrated.tags = upgradeTagsV6(migrated.tags);
    migrated.__schemaVersion = 6;
  }

  // --- v6 → v7 migration (W2-c / NC-14): Goal gains the Own goal qualifier group ---
  //
  // Same law as the v6 step (PitchLog-OWN-GOAL-v1.0 §4): additive taxonomy
  // change on the EMBEDDED TAG LIBRARY ONLY. Every usable tag labelled
  // exactly 'Goal' that has no 'Own goal' group gains
  // { name: 'Own goal', options: ['Yes'] } appended after its existing
  // groups. EVENTS ARE NEVER TOUCHED; protocol T3 is unchanged — own goals
  // stay logged as goals for the benefiting team, the flag only makes them
  // distinguishable. Idempotent; purity-preserving.
  if (migrated.__schemaVersion < 7) {
    migrated.tags = upgradeTagsV7(migrated.tags);
    migrated.__schemaVersion = 7;
  }

  // --- v7 → v8 migration (W2-b / NC-9): Press gains the Context qualifier group ---
  //
  // Same law as the v6/v7 steps (PitchLog-PRESS-CONTEXT-v1.0 §4): additive
  // taxonomy change on the EMBEDDED TAG LIBRARY ONLY. Every usable tag
  // labelled exactly 'Press' that has no 'Context' group gains
  // { name: 'Context', options: ['Set press', 'Counter-press',
  // 'Rest-defence'] } appended after its existing groups. EVENTS ARE NEVER
  // TOUCHED: historical Press events simply have no Context value (the
  // analytics "unknown" bucket); NC-9's success-ratio stays deferred — the
  // contexts are countable classes, nothing more is inferred. Idempotent;
  // purity-preserving.
  if (migrated.__schemaVersion < 8) {
    migrated.tags = upgradeTagsV8(migrated.tags);
    migrated.__schemaVersion = 8;
  }

  // --- v8 → v9 migration (DM-1a / PitchLog-EVENT-LINKAGE-v1.0): the event-linkage step ---
  //
  // The IDENTITY on tags (no qualifier group is added this era) plus the
  // pass-through of the optional event field `relatedEventId` (int |
  // absent — spec §2.1 additive-only). The step touches NOTHING else:
  //   - never defaulted: an event without the field stays without it
  //     (contrast the outcome/endLocation steps that null-defaulted — the
  //     link is stored data, and absence IS the honest unlinked state);
  //   - never validated or coerced: a non-integer stored value passes
  //     through untouched (the read-side counter treats it as dangling);
  //   - never dropped: the v0→v1 coalescer's unknown-field preservation
  //     (Object.keys carry-through) already carries the field verbatim on
  //     every lower-version path, so this step only stamps the version.
  // Idempotent (the early return above guards already-current files);
  // purity-preserving; > 9 still throws (the standing ladder law).
  if (migrated.__schemaVersion < 9) {
    migrated.__schemaVersion = 9;
  }

  return migrated;
}
  return {
    SPEC: SPEC,
    SESSION_SCHEMA_VERSION: SESSION_SCHEMA_VERSION,
    migrateSessionData: migrateSessionData,
    upgradeTagsV5: upgradeTagsV5,
    upgradeTagsV6: upgradeTagsV6,
    upgradeTagsV7: upgradeTagsV7,
    upgradeTagsV8: upgradeTagsV8
  };
}));
