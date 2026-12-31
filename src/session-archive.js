// =============================================================================
// PitchLog — One-Click Session Archive engine (fresh-menu item 4, "session
// archive"). Spec: docs/session-archive-specification.md
// (PitchLog-SESSION-ARCHIVE-v1.0).
//
// ONE IMPLEMENTATION, TWO CONSUMERS (the session-schema.js precedent): the
// renderer loads this file as a browser global (window.SessionArchive) and
// calls collectSessionFiles + summarizeOutcome; the ELECTRON MAIN PROCESS
// requires the same module (module.exports) and calls planArchive +
// archiveFolderName + buildArchiveManifest — the naming and planning laws
// live exactly here, never re-implemented on either side.
//
// LAWS (binding):
//   - Bytes, not re-serialization: the archive copies each session file
//     verbatim (fs.promises.copyFile in main) — the module plans names,
//     it never touches files, never migrates, never re-stamps.
//   - Local date, never UTC: the dated folder label uses the machine's
//     LOCAL calendar date (getFullYear/getMonth/getDate) — an archive made
//     at 23:30 in Addis Ababa belongs to the Addis calendar day. The
//     manifest's archiveDate IS a UTC ISO timestamp (a record, not a label).
//   - Collision laws: target names collide case-INSENSITIVELY (a
//     case-sensitive plan could produce an uncopyable archive on Windows);
//     the suffix goes before the LAST extension ('match.json' →
//     'match-2.json'; 'README' → 'README-2'; a leading-dot-only name has
//     no extension and appends at the end). The manifest name is RESERVED
//     first — a session file claiming it gets suffixed, the manifest never
//     moves. Duplicate paths collapse by EXACT string (a case-folded
//     duplicate would false-positive on Linux, where 'a.json' and
//     'A.json' are different files).
//   - OS-independent basenames: computed by splitting on BOTH '/' and '\'
//     (Node's path module is not available in the browser; the plan must
//     be identical on every OS). A path whose basename is empty (trailing
//     separator) is not a usable file path.
//   - Loud programmer errors: a non-array input, a missing/invalid Date,
//     a non-integer attempt, or a non-segment manifestName throws a
//     TypeError (the buildMatchDay loud-error precedent). Honest data
//     handling for user data: unusable entries are skipped and REPORTED,
//     never silently dropped, never guessed.
//   - Read-only, stateless, pure: no clocks (now is always an injected
//     parameter), no randomness, no I/O, no DOM; inputs are never mutated;
//     two runs produce deep-equal output. The toast sentences are plain
//     data (rendered via textContent — no escaping concerns).
//
// UMD: window.SessionArchive in the renderer (loads AFTER data-quality.js
// and BEFORE match-analysis.js/renderer.js — the standard season-view
// projection slot), module.exports in Node (main requires it for the
// sessions:archive handler). Same wrapper as session-schema.js.
// =============================================================================

'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SessionArchive = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  var SPEC = 'PitchLog-SESSION-ARCHIVE-v1.0';

  // A usable file path is a string whose trim() is non-empty. The VALUE is
  // used raw — never trimmed (a trimmed guess is a different path).
  function isUsablePathString(p) {
    return typeof p === 'string' && p.trim() !== '';
  }

  // Basename: the substring after the LAST '/' or '\', whichever occurs
  // later — OS-independent (a Windows path planned on Linux yields the
  // same basename, and vice versa). No separators in the input means the
  // whole string is the name; a trailing separator means '' (not usable).
  function baseName(p) {
    var s = p.lastIndexOf('/');
    var b = p.lastIndexOf('\\');
    var cut = s > b ? s : b;
    return cut === -1 ? p : p.slice(cut + 1);
  }

  // Extension for suffixing: the last dot in the basename that is NOT the
  // first character ('match.session.json' → '.json'; '.hidden' → '';
  // 'README' → ''). A leading dot is part of the name, not an extension.
  function extOf(name) {
    var i = name.lastIndexOf('.');
    if (i <= 0) return '';
    return name.slice(i);
  }

  // The collision suffix goes BEFORE the extension.
  function suffixBeforeExt(name, n) {
    var ext = extOf(name);
    if (!ext) return name + '-' + n;
    return name.slice(0, name.length - ext.length) + '-' + n + ext;
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function isValidDate(d) {
    return !!(d && d instanceof Date && !isNaN(d.getTime()));
  }

  // ---------------------------------------------------------------------------
  // collectSessionFiles(matches) — the renderer's gather.
  //
  // matches = the Season view's loaded seasonMatches (each entry keeps the
  // sourceFile main stamped on load). Returns the usable source paths in
  // LOADED order (raw, never trimmed), exact-string duplicates collapsed
  // to the first occurrence, with honest counts. Non-object entries and
  // entries without a usable sourceFile count as matchesWithoutFile —
  // defensive honesty (the loader always stamps a sourceFile, so the
  // degenerate counts are never expected states).
  // ---------------------------------------------------------------------------
  function collectSessionFiles(matches) {
    if (!Array.isArray(matches)) {
      throw new TypeError('collectSessionFiles: matches must be an array');
    }
    var files = [];
    var seen = Object.create(null); // exact source path → true
    var duplicates = 0;
    var matchesWithoutFile = 0;
    for (var i = 0; i < matches.length; i++) {
      var m = matches[i];
      var f = (m && typeof m === 'object') ? m.sourceFile : undefined;
      if (!isUsablePathString(f)) {
        matchesWithoutFile++;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(seen, f)) {
        duplicates++;
        continue;
      }
      seen[f] = true;
      files.push(f);
    }
    return { files: files, duplicates: duplicates, matchesWithoutFile: matchesWithoutFile };
  }

  // ---------------------------------------------------------------------------
  // archiveFolderName(now, attempt) — the dated folder label.
  //
  // 'pitchlog-archive-' + LOCAL YYYY-MM-DD (zero-padded), plus '-' + attempt
  // when attempt > 1. LOCAL calendar date by law (never toISOString()'s UTC
  // day — spec §2.4). The on-disk collision loop (access until free) is
  // main's; attempt is bounded 1..99 there.
  // ---------------------------------------------------------------------------
  function archiveFolderName(now, attempt) {
    if (!isValidDate(now)) {
      throw new TypeError('archiveFolderName: now must be a Date');
    }
    if (!Number.isInteger(attempt) || attempt < 1) {
      throw new TypeError('archiveFolderName: attempt must be an integer >= 1');
    }
    var label = 'pitchlog-archive-' +
      now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
    return attempt > 1 ? label + '-' + attempt : label;
  }

  // ---------------------------------------------------------------------------
  // planArchive(files, opts) — the copy plan (main's authority; pure).
  //
  // files: array of source path strings (the renderer's collected list, or
  // main's re-validated payload — the SAME function both sides). The
  // manifest name is RESERVED first (default 'pitchlog-archive-manifest.json';
  // a custom one must be a single path segment). Returns:
  //   { manifestName, entries: [{ sourcePath, name }], skipped: [...] }
  // entries in input order; names collide case-insensitively with the
  // suffix before the extension; skipped entries carry their reason and
  // raw value ('not a usable file path' / 'duplicate path'). Deterministic;
  // the input array is never mutated.
  // ---------------------------------------------------------------------------
  function planArchive(files, opts) {
    if (!Array.isArray(files)) {
      throw new TypeError('planArchive: files must be an array');
    }
    var manifestName = (opts && opts.manifestName !== undefined)
      ? opts.manifestName
      : 'pitchlog-archive-manifest.json';
    if (!isUsablePathString(manifestName) || baseName(manifestName) !== manifestName) {
      throw new TypeError('planArchive: manifestName must be a single path segment');
    }

    var taken = Object.create(null); // lowercased target name → true
    var seen = Object.create(null); // exact source path → true
    var entries = [];
    var skipped = [];

    // The manifest name is reserved FIRST: a session file claiming it is
    // suffixed, the manifest never moves (spec §2.6).
    taken[manifestName.toLowerCase()] = true;

    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (!isUsablePathString(f)) {
        skipped.push({ value: f, reason: 'not a usable file path' });
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(seen, f)) {
        skipped.push({ sourcePath: f, reason: 'duplicate path' });
        continue;
      }
      seen[f] = true;

      var name = baseName(f);
      if (name === '') {
        // Trailing separator — no basename, no copy target.
        skipped.push({ value: f, reason: 'not a usable file path' });
        continue;
      }
      var target = name;
      var n = 2;
      while (Object.prototype.hasOwnProperty.call(taken, target.toLowerCase())) {
        target = suffixBeforeExt(name, n);
        n++;
      }
      taken[target.toLowerCase()] = true;
      entries.push({ sourcePath: f, name: target });
    }

    return { manifestName: manifestName, entries: entries, skipped: skipped };
  }

  // ---------------------------------------------------------------------------
  // buildArchiveManifest({ now, archived, failed }) — the folder's record.
  //
  // Pure data assembly; main serializes it and writes it AFTER the copies
  // (it records the outcome, including failures). archiveDate is a UTC ISO
  // timestamp (a machine-readable record, NOT the folder label — the label
  // stays local-date).
  // ---------------------------------------------------------------------------
  function buildArchiveManifest(input) {
    if (!input || typeof input !== 'object') {
      throw new TypeError('buildArchiveManifest: input must be an object');
    }
    if (!isValidDate(input.now)) {
      throw new TypeError('buildArchiveManifest: now must be a Date');
    }
    if (!Array.isArray(input.archived)) {
      throw new TypeError('buildArchiveManifest: archived must be an array');
    }
    if (!Array.isArray(input.failed)) {
      throw new TypeError('buildArchiveManifest: failed must be an array');
    }
    return {
      __manifestVersion: 1,
      archiveDate: input.now.toISOString(),
      fileCount: input.archived.length,
      files: input.archived,
      failed: input.failed
    };
  }

  // ---------------------------------------------------------------------------
  // summarizeOutcome(result) — the renderer's toast sentence.
  //
  // result is main's return: { canceled: true } (user canceled the
  // directory dialog — SILENT, the save-flow convention) or
  // { canceled: false, dir, archived, failed, manifestError? }. Counts
  // only — no percentages, no new metrics; plain data (the toast renders
  // via textContent).
  // ---------------------------------------------------------------------------
  function summarizeOutcome(result) {
    if (!result || typeof result !== 'object' || result.canceled) return null;

    var archived = Array.isArray(result.archived) ? result.archived : [];
    var failed = Array.isArray(result.failed) ? result.failed : [];
    if (archived.length === 0 && failed.length === 0) return null;

    var dir = (typeof result.dir === 'string' && result.dir.trim() !== '')
      ? result.dir
      : 'the archive folder';
    var total = archived.length + failed.length;

    var firstReason = 'unknown failure';
    if (failed.length > 0 && failed[0] && typeof failed[0].reason === 'string' &&
        failed[0].reason.trim() !== '') {
      firstReason = failed[0].reason;
    }

    var manifestNote = '';
    if (typeof result.manifestError === 'string' && result.manifestError.trim() !== '') {
      manifestNote = ' The archive manifest could not be written (' + result.manifestError + ').';
    }

    if (archived.length > 0 && failed.length === 0) {
      return 'Session archive: ' + archived.length +
        ' session file' + (archived.length === 1 ? '' : 's') +
        ' copied to ' + dir + '.' + manifestNote;
    }
    if (archived.length > 0) {
      return 'Session archive: ' + archived.length + ' of ' + total +
        ' session files copied to ' + dir + ' — ' + failed.length +
        ' could not be copied (first: ' + firstReason + ').' + manifestNote;
    }
    return 'Session archive: no session files were copied — ' + failed.length +
      ' could not be copied (first: ' + firstReason + ').' + manifestNote;
  }

  return {
    SPEC: SPEC,
    collectSessionFiles: collectSessionFiles,
    archiveFolderName: archiveFolderName,
    planArchive: planArchive,
    buildArchiveManifest: buildArchiveManifest,
    summarizeOutcome: summarizeOutcome
  };
}));
