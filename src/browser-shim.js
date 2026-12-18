// PitchLog / MatchTag — browser-boot shim (B1 series).
// =====================================================================
// WHY THIS FILE EXISTS (architect delta, spec §15/§19, 2026-12-17):
// the app was Electron-only — every preload API lives on window.matchtag,
// installed by the Electron preload script before any page script runs.
// GitHub Pages deployment (the owner's always-fresh copy, closing the
// stale-ZIP class) serves the SAME files to a PLAIN browser, where the
// preload never runs: renderer.js's first preload call crashed at boot
// (renderer.js:1875, `window.matchtag.onVideoState` — reproduced live in a
// headless browser against the Pages origin). This shim installs
// browser-safe stand-ins for the full 23-method preload surface, GATED on
// the preload being absent:
//
//   Electron  → the preload defined window.matchtag first → this file is a
//               no-op (byte-zero behavior change; every battery suite that
//               injects its own stub also overrides the shim).
//   Browser   → the shim stands in: real persistence where localStorage
//               works, graceful degradation where only Electron can (video,
//               native file dialogs).
//
// Storage mapping (browser only):
//   autosave            → localStorage 'matchtag.browser.autosave'
//   squad (roster)      → localStorage 'matchtag.browser.squad'
//   global tag library  → localStorage 'matchtag.browser.tagLibrary'
// On origins where localStorage is unavailable (file:// — the jsdom
// harnesses), an in-memory Map keeps the boot alive with session-only
// persistence (the harness stubs replace the shim wholesale anyway).
//
// Honest scope: the video domain is ELECTRON-ONLY by design (Stage 4/D1:
// real frame capture lives in the main process) — openVideo resolves null
// and the video commands are no-ops, exactly like the battery stubs, so
// the renderer's own "video unavailable" paths activate. Native save/open
// dialogs do not exist in a browser: session save and CSV export produce
// real downloads instead, and session restore stays unavailable (data
// safety rests on the autosave, which IS real in the browser).
'use strict';

if (!window.matchtag) {
  // Storage backend: localStorage when the origin allows it, in-memory Map
  // otherwise (file:// / opaque origins). One probing round-trip decides.
  var B1mem = null;
  function b1Store() {
    if (B1mem) return B1mem;
    try {
      window.localStorage.setItem('matchtag.browser.probe', '1');
      window.localStorage.removeItem('matchtag.browser.probe');
      return window.localStorage;
    } catch (e) {
      B1mem = {
        _m: new Map(),
        getItem: function (k) { return B1mem._m.has(k) ? B1mem._m.get(k) : null; },
        setItem: function (k, v) { B1mem._m.set(k, String(v)); },
        removeItem: function (k) { B1mem._m.delete(k); }
      };
      return B1mem;
    }
  }
  function b1Read(key) {
    try {
      var raw = b1Store().getItem(key);
      return raw == null ? null : JSON.parse(raw);
    } catch (e) { return null; } // corrupted payload == absent payload
  }
  function b1Write(key, value) {
    try { b1Store().setItem(key, JSON.stringify(value)); } catch (e) { /* quota/unavailable — session-only */ }
  }

  // Real browser download (session save / CSV export). The Electron shapes
  // are preserved ({ canceled, filePath }) so the renderer's toasts keep
  // working; filePath names the download instead of a native-dialog path.
  function b1Download(name, mime, text) {
    try {
      var blob = new Blob([text], { type: mime });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    } catch (e) { /* downloads unavailable — nothing to clean up */ }
  }

  // W2-a (schema v6, spec PitchLog-SESSION-SCHEMA-v1.0 §5.3): the shared
  // migration authority now also covers the WEB persistence path — browser
  // payloads previously carried no __schemaVersion and NO migration ran on
  // restore, so every Electron ladder step was skipped here. b1Migrate runs
  // the full ladder on read; b1Stamped returns a SHALLOW COPY stamped with
  // the shared constant (the caller's object holds live tags/events
  // references and is NEVER mutated). SessionSchema missing (older boot
  // order) → degrade to the raw pass-through, never a crash.
  function b1Migrate(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return d;
    try {
      return (typeof window.SessionSchema === 'object' && window.SessionSchema &&
        typeof window.SessionSchema.migrateSessionData === 'function')
        ? window.SessionSchema.migrateSessionData(d) : d;
    } catch (e) { return d; }
  }
  function b1Stamped(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return d;
    var v = (typeof window.SessionSchema === 'object' && window.SessionSchema &&
      typeof window.SessionSchema.SESSION_SCHEMA_VERSION === 'number')
      ? window.SessionSchema.SESSION_SCHEMA_VERSION : null;
    return v === null ? d : Object.assign({}, d, { __schemaVersion: v });
  }

  window.matchtag = {
    // ---- autosave domain (REAL persistence in the browser) ----
    autosaveRead: async function () { return b1Migrate(b1Read('matchtag.browser.autosave')); },
    autosaveWrite: async function (d) { b1Write('matchtag.browser.autosave', b1Stamped(d)); return { ok: true }; },
    autosaveDelete: async function () { try { b1Store().removeItem('matchtag.browser.autosave'); } catch (e) {} return { ok: true }; },
    autosaveFlushSync: function (d) { b1Write('matchtag.browser.autosave', b1Stamped(d)); return { ok: true }; },

    // ---- roster + tag library (REAL persistence in the browser) ----
    loadSquad: async function () { var s = b1Read('matchtag.browser.squad'); return Array.isArray(s) ? s : []; },
    saveSquad: async function (squad) { b1Write('matchtag.browser.squad', squad); return true; },
    loadTagLibrary: async function () { return b1Read('matchtag.browser.tagLibrary'); }, // null → renderer keeps its defaults
    saveTagLibrary: async function (lib) { b1Write('matchtag.browser.tagLibrary', lib); return true; },

    // ---- session files: save = real download, restore = unavailable ----
    saveSession: async function (d) {
      var name = 'matchtag-session-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.json';
      // W2-a: browser-downloaded session files are stamped at the current
      // schema version — the Electron load path migrates them correctly
      // instead of re-walking the ladder from v0.
      b1Download(name, 'application/json', JSON.stringify(b1Stamped(d), null, 2));
      return { canceled: false, filePath: name + ' (browser download)' };
    },
    loadSession: async function () { return null; },        // no native open dialog in a browser
    loadMultipleSessions: async function () { return []; },  // no native multi-select in a browser

    // ---- exports ----
    exportCsv: async function (csv) {
      b1Download('matchtag-export.csv', 'text/csv', String(csv));
      return { canceled: false, filePath: 'matchtag-export.csv (browser download)' };
    },
    exportClipPlaylist: async function () { return { canceled: true }; },
    // exportDashboardPdf is deliberately ABSENT: the renderer guards its
    // existence (typeof check) and shows its own fallback path.

    // ---- video domain: ELECTRON-ONLY, graceful no-ops in the browser ----
    openVideo: async function () { return null; },
    detachVideo: async function () { return true; },
    reattachVideo: async function () { return true; },
    sendVideoCommand: function () {},
    onVideoState: function () {},
    onVideoClosed: function () {},

    // ---- window lifecycle: the main process owns these in Electron ----
    onCloseRequested: function () {},
    onAutosaveFlushRequested: function () {},
    closeProceed: function () {}
  };
}
