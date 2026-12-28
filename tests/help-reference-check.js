// =============================================================================
// PitchLog / MatchTag — W3-a Analyst Help-Reference suite (spec: §5).
//
// docs/help-reference-specification.md (PitchLog-HELP-REFERENCE-v1.0)
// Module under test: src/help-reference.js — window.HelpRef / module.exports.
//
// RED-first discipline: this suite was written and run BEFORE the module
// existed (it failed on the missing module), then green once the module
// landed. House laws pinned here:
//   - UMD: loads under plain node require AND attaches window.HelpRef when
//     evaluated in a jsdom window; the source carries no DOM calls.
//   - CATALOG DERIVATION: every tag of the passed catalog appears in the
//     catalog section in catalog order with its exact key, subtypes,
//     qualifier groups and shape words — never a hand-copied list; an
//     empty catalog yields an honestly empty section; custom marking comes
//     from the caller's own default-label baseline (never a module-local
//     canonical list).
//   - TAGCORE CONSUMPTION: outcome notes are derived from the passed
//     TagCore vocabulary at runtime; a non-R1 label never gains an outcome
//     note.
//   - DRIFT CHECK: built sections re-validated against the live catalog +
//     TagCore — clean inputs give zero drift; every drifted mutation
//     (option rename, subtype add, tag remove/add, key change, R1 label
//     carrying an Outcome qualifier group, corrupted Outcome options,
//     edited outcome vocabulary) yields identifiable drift.
//   - CONTENT: the K1 grammar summary, the honest-data legend (including
//     the minutes quality states), and the quick answers carry their
//     pinned substance.
//   - DETERMINISM: two calls with the same inputs are JSON-equal.
//
// Run:  node tests/help-reference-check.js   (from the pitchlog root)
// =============================================================================

'use strict';

const path = require('path');
const fs = require('fs');

let HR = null;
try { HR = require(path.join(__dirname, '..', 'src', 'help-reference.js')); } catch (e) { HR = null; }

const TC = require(path.join(__dirname, '..', 'src', 'tag-core.js'));

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(name + (detail ? (' :: ' + detail) : '')); }
}
function eq(name, got, want) {
  ok(name, JSON.stringify(got) === JSON.stringify(want), 'got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want));
}

// ---------------------------------------------------------------- fixture --
// Every catalog shape variant the tagger can hold, in a deliberate order:
// keyed + multi groups (Goal), subtypes + two groups (Shot), end-point +
// Outcome/Pressure groups (Pass), subtypes only (Card), interval + group
// (Possession), substitution (Sub), keyless bare (Corner variant below has
// a key; Recovery is bare), R1 outcome label (Duel), and one custom tag
// outside the default baseline.
const FIXTURE_CATALOG = [
  { label: 'Goal', key: '1', qualifierGroups: [
    { name: 'Body part', options: ['Left foot', 'Right foot', 'Head'] },
    { name: 'Own goal', options: ['Yes'] },
    { name: 'Situation', options: ['Open play', 'Set piece', 'Penalty'] }
  ] },
  { label: 'Shot', key: '2', subtypes: ['On target', 'Off target', 'Blocked'], qualifierGroups: [
    { name: 'Body part', options: ['Left foot', 'Right foot', 'Head'] },
    { name: 'Situation', options: ['Open play', 'Set piece', 'Penalty'] }
  ] },
  { label: 'Pass', key: '3', endPoint: true, subtypes: ['Progressive', 'Lateral', 'Backward', 'Long'], qualifierGroups: [
    { name: 'Outcome', options: ['Successful', 'Unsuccessful'] },
    { name: 'Pressure', options: ['Under pressure', 'Free'] }
  ] },
  { label: 'Card', key: '5', subtypes: ['Yellow', 'Red'] },
  { label: 'Corner', key: '6' },
  { label: 'Sub', key: '7', substitution: true },
  { label: 'Possession', key: '8', interval: true, qualifierGroups: [
    { name: 'Ended by', options: ['Shot', 'Turnover', 'Foul won', 'Out of play'] }
  ] },
  { label: 'Duel', key: '0' },
  { label: 'Recovery', key: '' },
  { label: 'Press', key: '9', qualifierGroups: [
    { name: 'Context', options: ['Set press', 'Counter-press', 'Rest-defence'] }
  ] },
  { label: 'Tackle', key: '' }
];
// The caller's own default-label baseline (in the renderer this is
// DEFAULT_TAG_LABELS; here the fixture's canonical subset).
const FIXTURE_DEFAULTS = ['Goal', 'Shot', 'Pass', 'Card', 'Corner', 'Sub', 'Possession', 'Duel', 'Recovery', 'Press'];
const FIXTURE_OPTS = { defaultLabels: FIXTURE_DEFAULTS };

function fixtureSections() {
  return HR.buildHelpSections(FIXTURE_CATALOG, TC, FIXTURE_OPTS);
}

// ---------------------------------------------------------------- HR-A: module surface (RED gate) --
ok('HR-A1 module loads under plain node require', !!HR);
if (HR) {
  ok('HR-A2 SPEC id', HR.SPEC === 'PitchLog-HELP-REFERENCE-v1.0', 'got ' + HR.SPEC);
  ok('HR-A3 buildHelpSections is a function', typeof HR.buildHelpSections === 'function');
  ok('HR-A4 checkDrift is a function', typeof HR.checkDrift === 'function');
  ok('HR-A5 VERSION is a semver-ish string', /^\d+\.\d+\.\d+$/.test(String(HR.VERSION)), 'got ' + HR.VERSION);
} else {
  ok('HR-A2 SPEC id', false, 'module missing — RED state');
  ok('HR-A3 buildHelpSections is a function', false);
  ok('HR-A4 checkDrift is a function', false);
  ok('HR-A5 VERSION is a semver-ish string', false);
}

if (HR) {
  // -------------------------------------------------------------- HR-B: UMD + no-DOM guards --
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'help-reference.js'), 'utf8');
  ok('HR-B1 source carries no document access', src.indexOf('document.') === -1 && src.indexOf('createElement') === -1);
  ok('HR-B2 UMD wrapper present', /typeof module === 'object' && module\.exports/.test(src) && /\.HelpRef\s*=/.test(src));

  // jsdom window attach: eval the same source inside a fresh jsdom window.
  (function jsdomAttach() {
    let JSDOM = null;
    try {
      const jsdomDir = process.env.JSDOM_PATH
        ? path.resolve(process.env.JSDOM_PATH)
        : path.join(__dirname, '.jsdom-scratch', 'node_modules');
      JSDOM = require(path.join(jsdomDir, 'jsdom')).JSDOM;
    } catch (e) { JSDOM = null; }
    if (!JSDOM) { ok('HR-B3 window.HelpRef attaches under jsdom', false, 'jsdom not available'); return; }
    try {
      const dom = new JSDOM('<!doctype html><html><body></body></html>',
        { runScripts: 'dangerously', url: 'https://localhost/' });
      dom.window.eval(src);
      const w = dom.window.HelpRef;
      ok('HR-B3 window.HelpRef attaches under jsdom', !!w && typeof w.buildHelpSections === 'function' && typeof w.checkDrift === 'function');
      ok('HR-B4 window and require loads agree byte-for-byte',
        JSON.stringify(w.buildHelpSections(FIXTURE_CATALOG, TC, FIXTURE_OPTS)) === JSON.stringify(fixtureSections()));
      dom.window.close();
    } catch (e) {
      ok('HR-B3 window.HelpRef attaches under jsdom', false, String(e && e.message).slice(0, 120));
      ok('HR-B4 window and require loads agree byte-for-byte', false, 'attach failed');
    }
  })();

  // -------------------------------------------------------------- HR-C: section envelope --
  const S = fixtureSections();
  ok('HR-C1 meta carries the spec id', S.meta && S.meta.spec === 'PitchLog-HELP-REFERENCE-v1.0');
  ok('HR-C2 meta counts the catalog tags', S.meta && S.meta.tags === FIXTURE_CATALOG.length,
    'got ' + (S.meta && S.meta.tags) + ' want ' + FIXTURE_CATALOG.length);
  ok('HR-C3 meta counts exactly one custom tag', S.meta && S.meta.customTags === 1,
    'got ' + (S.meta && S.meta.customTags));
  eq('HR-C4 sections in fixed order', (S.sections || []).map(function (s) { return s.id; }),
    ['tag-catalog', 'hotkey-grammar', 'data-legend', 'quick-answers']);

  const cat = S.sections[0];
  ok('HR-C5 catalog section has the table headers',
    JSON.stringify(cat.headers) === JSON.stringify(['Tag', 'Key', 'Subtypes', 'Qualifier groups', 'Notes']),
    'got ' + JSON.stringify(cat.headers));

  // -------------------------------------------------------------- HR-D: catalog derivation oracles --
  const rows = cat.rows || [];
  eq('HR-D1 one row per catalog tag, in catalog order', rows.map(function (r) { return r.label; }),
    FIXTURE_CATALOG.map(function (t) { return t.label; }));
  const byLabel = {};
  rows.forEach(function (r) { byLabel[r.label] = r; });

  eq('HR-D2 Goal row exact', byLabel['Goal'], {
    label: 'Goal', key: '1', subtypes: '—',
    qualifiers: 'Body part (Left foot / Right foot / Head); Own goal (Yes); Situation (Open play / Set piece / Penalty)',
    notes: [], custom: false
  });
  eq('HR-D3 Shot row exact', byLabel['Shot'], {
    label: 'Shot', key: '2',
    subtypes: 'On target / Off target / Blocked',
    qualifiers: 'Body part (Left foot / Right foot / Head); Situation (Open play / Set piece / Penalty)',
    notes: [], custom: false
  });
  eq('HR-D4 Pass row exact (end-point note + canonical Outcome group)', byLabel['Pass'], {
    label: 'Pass', key: '3',
    subtypes: 'Progressive / Lateral / Backward / Long',
    qualifiers: 'Outcome (Successful / Unsuccessful); Pressure (Under pressure / Free)',
    notes: ['End point'], custom: false
  });
  eq('HR-D5 Card row exact (subtypes only)', byLabel['Card'], {
    label: 'Card', key: '5', subtypes: 'Yellow / Red', qualifiers: '—', notes: [], custom: false
  });
  eq('HR-D6 Corner row exact (key only)', byLabel['Corner'], {
    label: 'Corner', key: '6', subtypes: '—', qualifiers: '—', notes: [], custom: false
  });
  eq('HR-D7 Sub row exact (substitution shape word)', byLabel['Sub'], {
    label: 'Sub', key: '7', subtypes: '—', qualifiers: '—', notes: ['Substitution'], custom: false
  });
  eq('HR-D8 Possession row exact (interval shape word)', byLabel['Possession'], {
    label: 'Possession', key: '8', subtypes: '—',
    qualifiers: 'Ended by (Shot / Turnover / Foul won / Out of play)',
    notes: ['Interval'], custom: false
  });
  eq('HR-D9 keyless tag shows —', byLabel['Recovery'] && byLabel['Recovery'].key, '—');
  ok('HR-D10 Duel carries the TagCore-derived outcome note',
    byLabel['Duel'] && byLabel['Duel'].notes.indexOf('Outcome is a first-class field: Won / Lost') !== -1,
    'got ' + JSON.stringify(byLabel['Duel'] && byLabel['Duel'].notes));
  ok('HR-D11 Press carries its TagCore-derived outcome note',
    byLabel['Press'] && byLabel['Press'].notes.indexOf('Outcome is a first-class field: Success / Failure') !== -1,
    'got ' + JSON.stringify(byLabel['Press'] && byLabel['Press'].notes));
  ok('HR-D12 a non-R1 label never gains an outcome note',
    byLabel['Goal'].notes.every(function (n) { return String(n).indexOf('Outcome is a first-class field') === -1; }));
  ok('HR-D13 tag outside the caller baseline is marked custom', byLabel['Tackle'] && byLabel['Tackle'].custom === true);
  ok('HR-D14 baseline tags are not marked custom', rows.filter(function (r) { return r.custom; }).length === 1);

  // empty catalog honesty
  const empty = HR.buildHelpSections([], TC, FIXTURE_OPTS);
  const emptyCat = empty.sections[0];
  ok('HR-D15 empty catalog yields an honestly empty section', emptyCat.rows.length === 0 && empty.meta.tags === 0);

  // -------------------------------------------------------------- HR-E: determinism --
  ok('HR-E1 two calls deep-equal (JSON)', JSON.stringify(fixtureSections()) === JSON.stringify(fixtureSections()));

  // -------------------------------------------------------------- HR-F: drift check — clean --
  // checkDrift takes the SECTIONS array (the envelope's .sections), not the
  // whole envelope — same object the architect hook will re-validate.
  function fixSections() { return fixtureSections().sections; }
  eq('HR-F1 clean inputs give zero drift', HR.checkDrift(fixSections(), FIXTURE_CATALOG, TC, FIXTURE_OPTS), []);

  // -------------------------------------------------------------- HR-G: drift check — catalog mutations --
  function driftKinds(catalog, tagCore, opts) {
    return HR.checkDrift(fixSections(), catalog, tagCore || TC, opts || FIXTURE_OPTS);
  }
  function hasKind(list, prefix) {
    return list.some(function (d) { return String(d).indexOf(prefix) === 0; });
  }

  // option rename inside a qualifier group
  const renamedOptions = JSON.parse(JSON.stringify(FIXTURE_CATALOG));
  renamedOptions[2].qualifierGroups[0].options = ['Successful', 'Failed'];
  const d1 = driftKinds(renamedOptions);
  ok('HR-G1 renamed Outcome option yields drift', d1.length > 0, JSON.stringify(d1).slice(0, 120));
  ok('HR-G2 corrupted Outcome vocabulary is flagged as vocabulary drift',
    hasKind(d1, 'outcome-vocabulary'), JSON.stringify(d1).slice(0, 160));

  // corrupted non-outcome qualifier options
  const renamedContext = JSON.parse(JSON.stringify(FIXTURE_CATALOG));
  renamedContext[9].qualifierGroups[0].options = ['Set press', 'Counter-press', 'Rest defence'];
  const d2 = driftKinds(renamedContext);
  ok('HR-G3 renamed qualifier option yields drift', d2.length > 0);
  ok('HR-G4 qualifier change is flagged as catalog drift', hasKind(d2, 'catalog'), JSON.stringify(d2).slice(0, 160));

  // subtype added
  const subAdd = JSON.parse(JSON.stringify(FIXTURE_CATALOG));
  subAdd[3].subtypes = ['Yellow', 'Red', 'Second yellow'];
  ok('HR-G5 added subtype yields catalog drift', hasKind(driftKinds(subAdd), 'catalog'));

  // key change
  const keyChange = JSON.parse(JSON.stringify(FIXTURE_CATALOG));
  keyChange[4].key = 'q';
  ok('HR-G6 key change yields catalog drift', hasKind(driftKinds(keyChange), 'catalog'));

  // tag removed
  const removed = JSON.parse(JSON.stringify(FIXTURE_CATALOG));
  removed.splice(8, 1);
  const d5 = driftKinds(removed);
  ok('HR-G7 removed tag yields catalog-removed drift', hasKind(d5, 'catalog-removed'), JSON.stringify(d5).slice(0, 120));

  // tag added
  const added = JSON.parse(JSON.stringify(FIXTURE_CATALOG));
  added.push({ label: 'Foul', key: '4' });
  ok('HR-G8 added tag yields catalog-added drift', hasKind(driftKinds(added), 'catalog-added'));

  // -------------------------------------------------------------- HR-H: drift check — TagCore law mutations --
  // R1 label given an Outcome qualifier group (the R1 law: outcome is a
  // first-class field, never a qualifier).
  const r1Violation = JSON.parse(JSON.stringify(FIXTURE_CATALOG));
  r1Violation[7].qualifierGroups = [{ name: 'Outcome', options: ['Successful', 'Unsuccessful'] }];
  const d6 = driftKinds(r1Violation);
  ok('HR-H1 R1 label carrying an Outcome group is flagged', hasKind(d6, 'r1-law'), JSON.stringify(d6).slice(0, 160));

  // edited outcome vocabulary inside TagCore (stale sections must flag)
  const editedTC = {
    OUTCOME_APPLICABLE: TC.OUTCOME_APPLICABLE,
    OUTCOME_DISPLAY: Object.assign({}, TC.OUTCOME_DISPLAY, { Duel: { SUCCESS: 'Won', FAILURE: 'Defeat' } })
  };
  const d7 = driftKinds(FIXTURE_CATALOG, editedTC);
  ok('HR-H2 edited TagCore outcome vocabulary yields drift', d7.length > 0, JSON.stringify(d7).slice(0, 160));
  ok('HR-H3 outcome-note drift is tagged', hasKind(d7, 'outcome-note'), JSON.stringify(d7).slice(0, 160));

  // missing catalog section (sections tampered with)
  const stripped = fixSections().filter(function (s) { return s.id !== 'tag-catalog'; });
  ok('HR-H4 missing catalog section yields drift', hasKind(HR.checkDrift(stripped, FIXTURE_CATALOG, TC, FIXTURE_OPTS), 'catalog-section'));

  // -------------------------------------------------------------- HR-I: content pins --
  const grammar = (S.sections[1].lines || []).join('\n');
  ok('HR-I1 grammar pins the sequence shape', grammar.indexOf('digits') !== -1 && grammar.indexOf('action') !== -1 && grammar.indexOf('attributes') !== -1);
  ok('HR-I2 grammar pins the digit cap', /up to 3 digits/.test(grammar));
  ok('HR-I3 grammar pins single-select last-press-wins', /single-select/.test(grammar) && /last press wins/.test(grammar));
  ok('HR-I4 grammar pins auto-commit and Enter early commit', /commits by itself/.test(grammar) && /Enter commits early/.test(grammar));
  ok('HR-I5 grammar pins the Backspace ladder', /Backspace/.test(grammar) && /attribute, then action, then digit/.test(grammar));
  ok('HR-I6 grammar pins Esc and the 3-second idle cancel', /Esc cancels/.test(grammar) && /3-second idle timeout/.test(grammar));
  ok('HR-I7 grammar pins shirt-number lookup + plain-language errors', /shirt number/.test(grammar) && /plain language/.test(grammar));
  ok('HR-I8 grammar pins F9 toggle OFF by default', /F9/.test(grammar) && /OFF by default/.test(grammar));
  ok('HR-I9 grammar pins digits-stop-firing-tags while ON', /no longer fire tags/.test(grammar));
  ok('HR-I10 grammar pins Sub has no hotkey', /Sub has no hotkey/.test(grammar));

  const legend = (S.sections[2].rows || []).map(function (r) { return (r[0] || '') + ' ' + (r[1] || ''); }).join('\n');
  ok('HR-I11 legend pins [R] RECORDED', /\[R\]/.test(legend) && /RECORDED/.test(legend) && /counted directly from tagged events/.test(legend));
  ok('HR-I12 legend pins [D] DERIVED', /\[D\]/.test(legend) && /DERIVED/.test(legend) && /computed from recorded counts/.test(legend));
  ok('HR-I13 legend pins [U]/— UNAVAILABLE never a silent 0', /UNAVAILABLE/.test(legend) && /never a silent 0/.test(legend));
  ok('HR-I14 legend pins RELIABLE minutes', /RELIABLE/.test(legend) && /every participation boundary was explicit/.test(legend));
  ok('HR-I15 legend pins ESTIMATED minutes', /ESTIMATED/.test(legend) && /had to assume a boundary/.test(legend));
  ok('HR-I16 legend pins UNAVAILABLE minutes + per-90 law', /UNAVAILABLE/.test(legend) && /per-90 values use RELIABLE minutes only/.test(legend));

  const qa = (S.sections[3].items || []).map(function (it) { return (it.q || '') + ' ' + (it.a || ''); }).join('\n');
  ok('HR-I17 quick answer: sessions save as .json files you choose', /\.json files you choose/.test(qa) && /back them up/.test(qa));
  ok('HR-I18 quick answer: autosave + squad live in the app-data folder', /autosave\.json/.test(qa) && /squad\.json/.test(qa));
  ok('HR-I19 quick answer: season CSV export path', /Export CSV/.test(qa) && /79-column/.test(qa) && /export-data-dictionary/.test(qa));
  ok('HR-I20 quick answer: coach report path with Ctrl+P PDF step', /Coach report/.test(qa) && /Ctrl\+P/.test(qa));
  ok('HR-I21 quick answer: unsigned installer SmartScreen note', /unsigned/.test(qa) && /More info .*Run anyway/.test(qa));
  ok('HR-I22 quick answer: points to the written handbook', /ANALYST-GUIDE/.test(qa));
}

console.log('\n---- help-reference-check: ' + pass + ' passed, ' + fail + ' failed ----');
if (failures.length) {
  failures.forEach(function (f) { console.log('  FAIL ' + f); });
  process.exit(1);
}
process.exit(0);
