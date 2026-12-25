// PitchLog/MatchTag — K1: hotkey tagging engine (pure module).
//
// Loaded as a plain <script> before renderer.js (exposes window.Hotkeys)
// and via require() in the plain-Node harness (module.exports). Contains no
// DOM, no Electron references, no renderer state — the same pattern as
// tag-core.js / roster.js so both environments execute the exact same code.
//
// Spec: docs/hotkey-tagging-specification.md (PitchLog-HOTKEY-TAGGING-v1.0).
//
// The engine implements the SEQUENCE GRAMMAR ONLY:
//   [digits] actionKey [attributeKey...]  ->  commit
// It never touches events, the roster, or the DOM. The renderer:
//   - supplies the normalized key map + a player-lookup function,
//   - interprets engine results (handleTagPress, field writes, buffer UI),
//   - owns the mode toggle, idle timer, keyboard listener and storage.
//
// Laws pinned here (spec §3/§4/§5):
//   - digits accumulate while no action is set, capped at 3; digits after
//     the action are an error (attributes are letters).
//   - the action key resolves the tag AND the player (injected lookup);
//     unknown/ambiguous numbers kill the sequence with an error.
//   - a tag with no mapped options commits on the action key alone.
//   - attribute keys fill their group (single-select, last-press wins);
//     when ALL of the tag's mapped groups are filled the engine reports a
//     commit (Enter commits early via commitNow()).
//   - Backspace pops attribute -> action -> digit; Escape/cancel clears.
//   - Purity: results are plain objects; the map passed in is deep-copied;
//     two engines on the same inputs never interact.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Hotkeys = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SPEC = 'PitchLog-HOTKEY-TAGGING-v1.0';
  var VERSION = '1.0.0';

  var MAX_DIGITS = 3;
  var SUBTYPE_GROUP = 'Subtype';   // pseudo-group -> ev.subtype
  var OUTCOME_GROUP = 'Outcome';   // pseudo-group -> ev.outcome (R1, canonical)

  // ---------- map normalization ----------

  // normalizeMap(raw, tagIndex): coerce a stored/edited map to the canonical
  // engine shape. tagIndex describes the CURRENT tag library:
  //   { [label]: { active, substitution, interval, groups: [name...],
  //                subtypes: [word...], outcomeR1: bool } }
  // Laws (spec §4/§6):
  //   - labels missing from tagIndex or inactive / substitution tags drop
  //     out entirely (no action key).
  //   - keys are single letters a-z (case-folded); anything else is dropped.
  //   - pseudo-groups: 'Subtype' only when the tag has subtypes (each option
  //     must be one of them); 'Outcome' only when outcomeR1 (each option
  //     must be one of the two R1 display words — the renderer passes them
  //     in tagIndex.outcomeWords).
  //   - real groups must exist on the tag; options must exist in the group.
  //   - PER-TAG key uniqueness across the action key + every mapped option
  //     key (spec §6 law): a collision drops the LATER mapping (first wins).
  //   - interval tags keep their action key but drop every option group.
  // Returns { map: { actions: {label: key}, options: {label: {group: {key: option}}} },
  //           dropped: <count of dropped mappings> }.
  function normalizeMap(raw, tagIndex) {
    var actions = {};
    var options = {};
    var dropped = 0;
    if (!raw || typeof raw !== 'object') raw = {};
    var rawActions = (raw.actions && typeof raw.actions === 'object') ? raw.actions : {};
    var rawOptions = (raw.options && typeof raw.options === 'object') ? raw.options : {};

    function normKey(v) {
      return (typeof v === 'string' && /^[a-zA-Z]$/.test(v)) ? v.toLowerCase() : null;
    }

    Object.keys(tagIndex || {}).forEach(function (label) {
      var meta = tagIndex[label];
      if (!meta || !meta.active || meta.substitution) return; // not assignable

      var taken = {}; // per-tag key namespace (action + options)

      var actionKey = normKey(rawActions[label]);
      if (!actionKey) actionKey = null; // no action assigned is a LEGITIMATE state (keyless tag) — not a drop
      if (actionKey && !taken[actionKey]) taken[actionKey] = true;

      var tagOptions = {};
      var rawForTag = (rawOptions[label] && typeof rawOptions[label] === 'object') ? rawOptions[label] : {};

      function addGroup(groupName, allowed, present) {
        if (!present) { return; }
        var rawGroup = (rawForTag[groupName] && typeof rawForTag[groupName] === 'object') ? rawForTag[groupName] : {};
        var mapped = {};
        // rawGroup maps SHORTCUT KEY -> OPTION WORD; the option word is what
        // must be validated against `allowed` (the tag's real vocabulary),
        // and the key is what folds/uniquifies (per-tag namespace).
        Object.keys(rawGroup).forEach(function (rawKey) {
          var option = rawGroup[rawKey];
          if (allowed && allowed.indexOf(option) === -1) { dropped++; return; }
          var key = normKey(rawKey);
          if (!key) { dropped++; return; }
          if (taken[key]) { dropped++; return; }           // per-tag uniqueness
          if (mapped[key]) { dropped++; return; }          // two options, one key — first wins
          mapped[key] = option;
          taken[key] = true;
        });
        if (Object.keys(mapped).length > 0) tagOptions[groupName] = mapped;
      }

      // Pseudo-groups first (they use the same key namespace).
      var subtypes = Array.isArray(meta.subtypes) ? meta.subtypes : [];
      addGroup(SUBTYPE_GROUP, subtypes, subtypes.length > 0);

      var outcomeWords = Array.isArray(meta.outcomeWords) ? meta.outcomeWords : [];
      addGroup(OUTCOME_GROUP, outcomeWords, !!meta.outcomeR1);

      (Array.isArray(meta.groups) ? meta.groups : []).forEach(function (g) {
        addGroup(g, null, !meta.interval); // interval tags: action only (spec §4)
      });

      if (actionKey) actions[label] = actionKey;
      if (Object.keys(tagOptions).length > 0) options[label] = tagOptions;
    });

    return { map: { actions: actions, options: options }, dropped: dropped };
  }

  // defaultMap(): the built-in defaults (spec §3 — deliberately minimal so
  // the owner's example sequence commits in three keystrokes).
  function defaultMap() {
    return {
      actions: {
        'Pass': 'p', 'Shot': 's', 'Goal': 'g', 'Foul': 'f', 'Card': 'c',
        'Corner': 'k', 'Press': 'x', 'Duel': 'd', 'Chance': 'h', 'Cross': 'r',
        'Key Pass': 'y', 'Press Win': 'j', 'Turnover': 't', 'Recovery': 'e',
        'Interception': 'i', 'Positive Transition': 'u', 'Negative Transition': 'n'
      },
      options: {
        'Pass':   { 'Outcome': { 'w': 'Successful', 'l': 'Unsuccessful' } },
        'Duel':   { 'Outcome': { 'w': 'Won', 'l': 'Lost' } },
        'Press':  { 'Outcome': { 'w': 'Success', 'l': 'Failure' } },
        'Turnover': { 'Outcome': { 'w': 'Successful', 'l': 'Unsuccessful' } },
        'Cross':  { 'Outcome': { 'w': 'Successful', 'l': 'Unsuccessful' } },
        'Card':   { 'Subtype': { 'y': 'Yellow', 'r': 'Red' } },
        'Chance': { 'Size': { 'b': 'Big', 'e': 'Regular' } }
      }
    };
  }

  // ---------- player resolution (spec §5) ----------

  // findOurPlayerByNumber(matchRoster, globalSquad, numStr): resolve a typed
  // number to a player identity. Roster-first (R3-A overlay wins), global
  // squad fallback only when NO roster entry carries the number, ambiguity
  // is reported (never a silent first-match across stores). The opponent
  // side is never scanned (namespace isolation — roster.js law).
  // Returns { found: true, playerId, displayName, source } or
  //         { found: false, reason: 'invalid' | 'ambiguous' | 'not-found' }.
  function findOurPlayerByNumber(matchRoster, globalSquad, numStr) {
    var Roster = (typeof module === 'object' && module.exports)
      ? require('./roster.js')
      : (typeof window !== 'undefined' ? window.Roster : null);
    if (typeof numStr !== 'string' || !/^\d{1,3}$/.test(numStr)) {
      return { found: false, reason: 'invalid' };
    }
    var num = Roster ? Roster.normalizeShirtNumber(numStr) : Number(numStr);
    if (num == null || !Number.isFinite(num)) return { found: false, reason: 'invalid' };

    var roster = Roster ? Roster.normalizeMatchRoster(matchRoster) : { our: [], opponent: [] };
    var our = Array.isArray(roster.our) ? roster.our : [];
    // Namespace law (spec §5.4): the opponent side is never scanned. A
    // defensive filter also skips any match_opp_* id that a malformed
    // roster may carry inside `our` — opponent identities can never be
    // resolved through the our-side scan.
    var hits = our.filter(function (p) {
      return p && p.shirtNumber === num && !(Roster && Roster.isOpponentId(p.playerId));
    });
    if (hits.length > 1) return { found: false, reason: 'ambiguous' };
    if (hits.length === 1) {
      return {
        found: true,
        playerId: hits[0].playerId,
        displayName: hits[0].displayName,
        source: 'match-roster'
      };
    }

    var squad = Array.isArray(globalSquad) ? globalSquad : [];
    var squadHits = [];
    for (var i = 0; i < squad.length; i++) {
      var p = squad[i];
      if (!p || typeof p !== 'object') continue;
      var sn = Roster ? Roster.normalizeShirtNumber(p.number) : null;
      if (sn === num) squadHits.push(p);
    }
    if (squadHits.length > 1) return { found: false, reason: 'ambiguous' };
    if (squadHits.length === 1) {
      return {
        found: true,
        playerId: squadHits[0].id,
        displayName: typeof squadHits[0].name === 'string' ? squadHits[0].name : '',
        source: 'global-squad'
      };
    }
    return { found: false, reason: 'not-found' };
  }

  // ---------- engine ----------

  // createEngine({ map, resolvePlayer }): a fresh sequence buffer.
  //   map          canonical shape from normalizeMap (deep-copied here).
  //   resolvePlayer(numStr) -> { playerId, displayName } | null | { ambiguous: true }
  //                injected by the renderer; called ONLY when digits were
  //                typed (no-digit sequences attribute to the current
  //                selection — renderer-side pass-through, spec §3.2).
  function createEngine(opts) {
    var srcMap = (opts && opts.map) || { actions: {}, options: {} };
    var resolvePlayer = (opts && typeof opts.resolvePlayer === 'function') ? opts.resolvePlayer : null;

    var actions = {};
    var options = {};
    Object.keys(srcMap.actions || {}).forEach(function (k) { actions[k] = srcMap.actions[k]; });
    Object.keys(srcMap.options || {}).forEach(function (k) {
      options[k] = {};
      var groups = srcMap.options[k] || {};
      Object.keys(groups).forEach(function (g) {
        options[k][g] = {};
        Object.keys(groups[g]).forEach(function (key) { options[k][g] [key] = groups[g][key]; });
      });
    });

    var digits = '';
    var action = null;        // label string
    var attrs = [];           // [{ group, option }] in press order
    var player = null;        // { playerId, displayName } | null
    var error = null;         // last error code (survives until next feed)

    function mappedGroups(label) {
      return Object.keys(options[label] || {});
    }
    function filled(group) {
      for (var i = 0; i < attrs.length; i++) if (attrs[i].group === group) return attrs[i];
      return null;
    }
    function allFilled(label) {
      var groups = mappedGroups(label);
      for (var i = 0; i < groups.length; i++) if (!filled(groups[i])) return false;
      return true;
    }

    function snapshot() {
      return {
        digits: digits,
        action: action,
        attrs: attrs.map(function (a) { return { group: a.group, option: a.option }; }),
        player: player ? { playerId: player.playerId, displayName: player.displayName } : null,
        error: error,
        ready: action != null && allFilled(action)
      };
    }
    function result(type, extra) {
      return Object.assign({ type: type, state: snapshot() }, extra || {});
    }

    function reset() {
      digits = ''; action = null; attrs = []; player = null;
    }

    // doCommit(): shared by auto-commit and commitNow().
    function doCommit() {
      var label = action;
      var committed = {
        action: label,
        attrs: attrs.map(function (a) { return { group: a.group, option: a.option }; }),
        player: player ? { playerId: player.playerId, displayName: player.displayName } : null,
        digits: digits
      };
      reset();
      error = null;
      return result('committed', { committed: committed });
    }

    function feed(ch) {
      error = null;

      if (typeof ch !== 'string' || !/^[0-9a-zA-Z]$/.test(ch)) {
        error = 'invalid-key';
        return result('error');
      }

      // Digits: accumulate while no action is set (spec §3.1).
      if (/[0-9]/.test(ch)) {
        if (action != null) { error = 'digits-after-action'; return result('error'); }
        if (digits.length >= MAX_DIGITS) { error = 'number-too-long'; return result('error'); }
        digits += ch;
        return result('digit');
      }

      var key = ch.toLowerCase();

      // No action yet: this letter is the ACTION key.
      if (action == null) {
        var label = null;
        Object.keys(actions).forEach(function (l) { if (actions[l] === key) label = l; });
        if (!label) { error = 'unknown-action'; return result('error'); }

        action = label;

        if (digits.length > 0) {
          var r = resolvePlayer ? resolvePlayer(digits) : null;
          if (!r) { reset(); error = 'player-not-found'; return result('error'); }
          if (r && r.ambiguous) { reset(); error = 'player-ambiguous'; return result('error'); }
          player = { playerId: r.playerId, displayName: r.displayName };
        }

        if (mappedGroups(label).length === 0) return doCommit(); // flat tag
        return result('action');
      }

      // Action set: attribute key (spec §3.3).
      var group = null, option = null;
      var groups = options[action] || {};
      Object.keys(groups).forEach(function (g) {
        if (groups[g][key] != null) { group = g; option = groups[g][key]; }
      });
      if (!group) { error = 'unknown-attribute'; return result('error'); }

      // single-select: replace an existing fill of the same group (remove
      // it from the press order first), then append this press last.
      for (var i = attrs.length - 1; i >= 0; i--) {
        if (attrs[i].group === group) attrs.splice(i, 1);
      }
      attrs.push({ group: group, option: option });

      if (allFilled(action)) return doCommit();
      return result('attribute');
    }

    function commitNow() {
      if (action == null) { error = 'nothing-to-commit'; return result('error'); }
      return doCommit();
    }

    function backspace() {
      error = null;
      if (attrs.length > 0) { attrs.pop(); return result('backspace'); }
      if (action != null) {
        action = null;
        player = null;   // the number is back to collecting (re-resolves on the next action)
        return result('backspace');
      }
      if (digits.length > 0) { digits = digits.slice(0, -1); return result('backspace'); }
      return result('noop');
    }

    function cancel() {
      reset();
      error = null;
      return result('cancelled');
    }

    return {
      feed: feed,
      commitNow: commitNow,
      backspace: backspace,
      cancel: cancel,
      isActive: function () { return digits.length > 0 || action != null; },
      state: snapshot
    };
  }

  return {
    SPEC: SPEC,
    VERSION: VERSION,
    MAX_DIGITS: MAX_DIGITS,
    SUBTYPE_GROUP: SUBTYPE_GROUP,
    OUTCOME_GROUP: OUTCOME_GROUP,
    normalizeMap: normalizeMap,
    defaultMap: defaultMap,
    findOurPlayerByNumber: findOurPlayerByNumber,
    createEngine: createEngine
  };
});
