#!/usr/bin/env node
// =============================================================================
// PitchLog — season coach report, CLI shim (PR #28).
//
// The implementation lives in src/season-report.js — ONE implementation, two
// surfaces: this CLI and the in-app Season view "Coach report" button (both
// feed the same parseSeasonCsv → aggregate → renderReport pipeline). This
// shim only adds command-line conveniences: arg passing and the command-line
// default team label.
//
//   node scripts/season-report.js <season.csv> [--out report.html]
//        [--team "ETHIO ELECTRIC"] [--season "2025/26"]
//
// Battery: tests/season-report-check.js (+ tests/season-report-ui-check.js
// for the in-app surface).
// =============================================================================

'use strict';

const engine = require('../src/season-report.js');

// Command-line default team label (the in-app button uses the season modal's
// team-name input instead). The engine's own neutral default is 'MatchTag'.
const args = process.argv.slice();
if (args.indexOf('--team') === -1 && args.indexOf('--help') === -1 && args.indexOf('-h') === -1) {
  args.push('--team', 'ETHIO ELECTRIC');
}

process.exit(engine.main(args));
