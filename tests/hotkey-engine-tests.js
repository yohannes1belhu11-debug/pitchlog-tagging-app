// PitchLog / MatchTag — K1 Hotkey Tagging ENGINE tests (spec §3/§4/§8).
// Node, pure-function style (no GUI), mirroring the conventions of the
// other suites: ok()/eq() counters, explicit process.exit, hand-computed
// oracles ONLY (no snapshot tricks).
//
// Spec: docs/hotkey-tagging-specification.md (PitchLog-HOTKEY-TAGGING-v1.0)
// Engine under test: src/hotkey-engine.js — window.Hotkeys / module.exports.
//
// Laws pinned here:
//   - GRAMMAR: digits accumulate while no action is set (cap 3); the first
//     mapped letter is the ACTION; further letters fill attribute groups
//     (single-select, last-press wins); all mapped groups filled -> commit;
//     Enter commits early; flat tags commit on the action key alone.
//   - ERRORS: unknown action/attribute, digits-after-action, number-too-long,
//     player-not-found / player-ambiguous (injected lookup), invalid key.
//     An error NEVER mutates the buffer beyond what the spec says (player
//     errors kill the sequence; key errors keep it).
//   - BACKSPACE ladder: attribute -> action -> digit; cancel clears all.
//   - NORMALIZATION: per-tag key uniqueness (action + all option keys, first
//     wins), letter-only keys, inactive/substitution labels dropped,
//     interval tags keep the action but drop every option group, unknown
//     groups/option words dropped, keys case-folded.
//   - PURITY: the map passed to createEngine is never mutated; two engines
//     on the same inputs never interact; same sequence -> same payload.
//
// Run:  node tests/hotkey-engine-tests.js   (from the pitchlog root)

'use strict';

const path = require('path');

let HK = null;
try { HK = require(path.join(__dirname, '..', 'src', 'hotkey-engine.js')); } catch (e) { HK = null; }

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, detail) {
  if (cond) { pass++; } else { fail++; failures.push(name + (detail ? (' :: ' + detail) : '')); }
}
function eq(name, got, want) {
  ok(name, JSON.stringify(got) === JSON.stringify(want), 'got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want));
}

if (!HK) { console.error('hotkey-engine-tests: src/hotkey-engine.js failed to load'); process.exit(1); }
ok('M0 module surface', typeof HK.createEngine === 'function' && typeof HK.normalizeMap === 'function' &&
  typeof HK.defaultMap === 'function' && typeof HK.findOurPlayerByNumber === 'function' &&
  HK.SPEC === 'PitchLog-HOTKEY-TAGGING-v1.0', HK.SPEC || '');

// ---- fixtures -------------------------------------------------------------
// Press-like R1 tag: action 'x', outcome words Success/Failure mapped to w/l.
const PRESS_IDX = {
  'Press': { active: true, substitution: false, interval: false, groups: [], subtypes: [], outcomeR1: true, outcomeWords: ['Success', 'Failure'] }
};
const PRESS_MAP = HK.normalizeMap(HK.defaultMap(), PRESS_IDX).map;
const PRESS_LOOKUP = () => ({ playerId: 'p12', displayName: 'Abebe' });

// Pass-like qualifier tag (Outcome is a QUALIFIER group — Pass is not
// OUTCOME_APPLICABLE): action 'x', Successful w / Unsuccessful l.
const PASS_IDX = {
  'Pass': { active: true, substitution: false, interval: false, groups: ['Outcome'], subtypes: [], outcomeR1: false, outcomeWords: [] }
};
const PASS_MAP = HK.normalizeMap(HK.defaultMap(), PASS_IDX).map;

// Two-group tag (Chance: Size Big/Regular) for the all-filled auto-commit law.
const CHANCE_IDX = {
  'Chance': { active: true, substitution: false, interval: false, groups: ['Size'], subtypes: [], outcomeR1: false, outcomeWords: [] }
};
const CHANCE_MAP = HK.normalizeMap(HK.defaultMap(), CHANCE_IDX).map;

// ---- A. normalizeMap -------------------------------------------------------
console.log('== A. normalizeMap ==');
{
  eq('A1 press map shape', PRESS_MAP, { actions: { 'Press': 'x' }, options: { 'Press': { 'Outcome': { w: 'Success', l: 'Failure' } } } });
  ok('A2 default map normalizes with zero drops for its own vocabulary',
    HK.normalizeMap(HK.defaultMap(), PRESS_IDX).dropped === 0, 'dropped=' + HK.normalizeMap(HK.defaultMap(), PRESS_IDX).dropped);

  const raw = { actions: { 'Press': 'X', 'Ghost': 'q', 'Sub': 'z' }, options: { 'Press': { 'Outcome': { W: 'Success', '5': 'Failure' } } } };
  const norm = HK.normalizeMap(raw, PRESS_IDX);
  // 'Ghost' and 'Sub' are not in the index (inactive/unknown + substitution):
  // labels outside the CURRENT library never enter the map (A3 pins the shape).
  // 'W' folds to 'w'; '5' is not a letter -> the one counted drop.
  eq('A3 fold + letter-only + label filtering', norm.map, { actions: { 'Press': 'x' }, options: { 'Press': { 'Outcome': { w: 'Success' } } } });
  ok('A4 dropped count counts every rejection', norm.dropped === 1, 'dropped=' + norm.dropped);

  const dup = HK.normalizeMap(
    { actions: { 'Press': 'w' }, options: { 'Press': { 'Outcome': { 'w': 'Success', 'l': 'Failure' } } } },
    PRESS_IDX);
  // action 'w' collides with option 'w' INSIDE the same tag: the option was mapped first
  // (addGroup runs before the action key is taken? — the action takes 'w' first, the option then loses)
  eq('A5 per-tag key uniqueness: action wins over later option key', dup.map,
    { actions: { 'Press': 'w' }, options: { 'Press': { 'Outcome': { l: 'Failure' } } } });

  const interval = HK.normalizeMap(
    { actions: { 'Possession': 'o' }, options: { 'Possession': { 'Ended by': { 's': 'Shot' } } } },
    { 'Possession': { active: true, substitution: false, interval: true, groups: ['Ended by'], subtypes: [], outcomeR1: false, outcomeWords: [] } });
  eq('A6 interval tag: action kept, option groups dropped', interval.map, { actions: { 'Possession': 'o' }, options: {} });

  const unknownOpt = HK.normalizeMap(
    { actions: { 'Press': 'x' }, options: { 'Press': { 'Outcome': { 'w': 'Won' } } } }, PRESS_IDX);
  eq('A7 option word outside the R1 display vocabulary is dropped (label leaves options entirely)',
    unknownOpt.map.options['Press'], undefined);
}

// ---- B. grammar: digits + action ------------------------------------------
console.log('== B. grammar: digits + action ==');
{
  const eng = HK.createEngine({ map: PRESS_MAP, resolvePlayer: PRESS_LOOKUP });
  ok('B1 fresh engine inactive', eng.isActive() === false, '');
  eq('B2 first digit', eng.feed('1').type, 'digit');
  eq('B3 second digit', eng.feed('2').type, 'digit');
  eq('B4 digits accumulate', eng.state().digits, '12');
  ok('B5 engine active mid-sequence', eng.isActive() === true, '');
  const act = eng.feed('x');
  eq('B6 action result', act.type, 'action');
  eq('B7 action label', act.state.action, 'Press');
  eq('B8 player resolved at action time', act.state.player, { playerId: 'p12', displayName: 'Abebe' });
  const attr = eng.feed('w');
  eq('B9 owner example 12xw: outcome fills -> all mapped groups filled -> committed', attr.type, 'committed');
  eq('B10 committed payload', attr.committed, {
    action: 'Press',
    attrs: [{ group: 'Outcome', option: 'Success' }],
    player: { playerId: 'p12', displayName: 'Abebe' },
    digits: '12'
  });
  eq('B11 buffer reset after commit', eng.state(), { digits: '', action: null, attrs: [], player: null, error: null, ready: false });

  const four = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP });
  ['1', '2', '3'].forEach((d) => four.feed(d));
  eq('B12 fourth digit errors', four.feed('4').type, 'error');
  eq('B13 number-too-long code', four.state().error, 'number-too-long');
  eq('B14 buffer keeps the valid 3 digits', four.state().digits, '123');
  eq('B15 digit after action errors', (four.feed('p'), four.feed('1')).type, 'error');
  eq('B16 digits-after-action code', four.state().error, 'digits-after-action');

  const unk = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP });
  unk.feed('9');
  eq('B17 unknown action key errors', unk.feed('z').type, 'error');
  eq('B18 unknown-action code', unk.state().error, 'unknown-action');
  eq('B19 buffer KEPT on action-key typo (typo recovery)', unk.state().digits, '9');

  const inv = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP });
  eq('B20 multi-char key rejected', inv.feed('zz').type, 'error');
  eq('B21 invalid-key code', inv.state().error, 'invalid-key');
}

// ---- C. grammar: attributes ----------------------------------------------
console.log('== C. grammar: attributes ==');
{
  // NOTE: Pass has exactly ONE mapped group in the default map, so 'xw'
  // auto-commits (pinned in B9). Replace + early-commit therefore use the
  // hand-built two-group Shot map (hand-computed, spec §3.3 laws):
  const T2X_IDX = { 'Shot': { active: true, substitution: false, interval: false, groups: ['Body part', 'Situation'], subtypes: [], outcomeR1: false, outcomeWords: [] } };
  const t2xMap = HK.normalizeMap(
    { actions: { 'Shot': 's' }, options: { 'Shot': { 'Body part': { 'l': 'Left foot', 'r': 'Right foot' }, 'Situation': { 'o': 'Open play' } } } }, T2X_IDX).map;
  eq('C0 two-group map built by hand', t2xMap.options['Shot'],
    { 'Body part': { l: 'Left foot', r: 'Right foot' }, 'Situation': { o: 'Open play' } });

  const eng = HK.createEngine({ map: t2xMap, resolvePlayer: PRESS_LOOKUP });
  eng.feed('s');
  eq('C1 first attribute fills', eng.feed('l').type, 'attribute');
  eq('C2 group filled', eng.state().attrs, [{ group: 'Body part', option: 'Left foot' }]);
  eq('C3 same-group different key REPLACES (single-select, last-press wins)', eng.feed('r').type, 'attribute');
  eq('C4 replaced value, still one fill for the group', eng.state().attrs, [{ group: 'Body part', option: 'Right foot' }]);
  const early = eng.commitNow();
  eq('C5 Enter commits early', early.type, 'committed');
  eq('C6 early-commit payload carries the final value', early.committed.attrs, [{ group: 'Body part', option: 'Right foot' }]);

  const none = HK.createEngine({ map: t2xMap, resolvePlayer: PRESS_LOOKUP });
  eq('C7 Enter with nothing typed is an error, not a crash', none.commitNow().type, 'error');
  eq('C8 nothing-to-commit code', none.state().error, 'nothing-to-commit');

  const aft = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP });
  ['p', 'w'].forEach((k) => aft.feed(k)); // Outcome filled -> all groups filled -> auto-committed
  eq('C9 attribute after auto-commit: buffer empty -> unknown-action', aft.feed('l').type, 'error');
  eq('C10 code', aft.state().error, 'unknown-action');

  const eng2 = HK.createEngine({ map: t2xMap, resolvePlayer: PRESS_LOOKUP });
  eng2.feed('s');
  eq('C11 first group filled -> no auto-commit yet', eng2.feed('l').type, 'attribute');
  ok('C12 not ready', eng2.state().ready === false, '');
  const c13 = eng2.feed('o');
  eq('C13 second group fills -> auto-commit', c13.type, 'committed');
  eq('C14 both fills in press order', c13.committed.attrs,
    [{ group: 'Body part', option: 'Left foot' }, { group: 'Situation', option: 'Open play' }]);

  const unkAttr = HK.createEngine({ map: t2xMap, resolvePlayer: PRESS_LOOKUP });
  unkAttr.feed('s');
  ok('C15 unmapped attribute key errors', unkAttr.feed('q').type === 'error', '');
  ok('C16 unknown-attribute code, buffer kept', unkAttr.state().error === 'unknown-attribute' && unkAttr.state().action === 'Shot', '');
}

// ---- D. flat tags + player lookup law ------------------------------------
console.log('== D. flat tags + player errors ==');
{
  const FLAT_IDX = { 'Corner': { active: true, substitution: false, interval: false, groups: [], subtypes: [], outcomeR1: false, outcomeWords: [] } };
  const flatMap = HK.normalizeMap({ actions: { 'Corner': 'k' }, options: {} }, FLAT_IDX).map;
  const eng = HK.createEngine({ map: flatMap, resolvePlayer: PRESS_LOOKUP });
  eng.feed('4');
  const c = eng.feed('k');
  eq('D1 flat tag commits on the action key alone', c.type, 'committed');
  eq('D2 payload has no attrs', c.committed.attrs, []);
  eq('D3 payload carries the resolved player', c.committed.player, { playerId: 'p12', displayName: 'Abebe' });

  let calls = 0;
  const spy = HK.createEngine({
    map: flatMap,
    resolvePlayer: (n) => { calls++; return { playerId: 'x', displayName: 'y' }; }
  });
  spy.feed('k'); // no digits -> the lookup must NOT be called (pass-through law)
  eq('D4 no-digit sequence never calls the lookup', calls, 0);
  eq('D5 payload player is null (renderer keeps the current selection)', spy.state().player, null);

  const nf = HK.createEngine({ map: PRESS_MAP, resolvePlayer: () => null });
  ['1', 'x'].forEach((k) => nf.feed(k));
  eq('D6 unknown number kills the sequence', nf.state(), { digits: '', action: null, attrs: [], player: null, error: 'player-not-found', ready: false });
  const am = HK.createEngine({ map: PRESS_MAP, resolvePlayer: () => ({ ambiguous: true }) });
  ['2', 'x'].forEach((k) => am.feed(k));
  eq('D7 duplicate number kills the sequence with its own code', am.state().error, 'player-ambiguous');
}

// ---- E. backspace ladder + cancel ---------------------------------------
console.log('== E. backspace + cancel ==');
{
  const eng = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP });
  ['1', '2', 'p', 'w'].forEach((k) => eng.feed(k)); // committed on 'w'
  ['1', '2', 'p', 'w'].forEach((k) => eng.feed(k)); // build again: committed again on 'w'
  eq('E1 sequences are repeatable', eng.isActive(), false);

  const e2 = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP });
  ['1', '2', 'x', 'l'].forEach((k) => e2.feed(k)); // action + one attr (no auto-commit: l replaced w? — w then l: l replaces w; one group -> filled -> committed!)
  // Outcome is the ONLY mapped group for Pass -> after the first attribute
  // press all groups are filled -> auto-commit. Backspace ladder therefore
  // uses a two-group engine (same hand-built map as C11/C14):
  const T2_IDX = { 'Shot': { active: true, substitution: false, interval: false, groups: ['Body part', 'Situation'], subtypes: [], outcomeR1: false, outcomeWords: [] } };
  const t2map = HK.normalizeMap(
    { actions: { 'Shot': 's' }, options: { 'Shot': { 'Body part': { 'l': 'Left foot' }, 'Situation': { 'o': 'Open play' } } } }, T2_IDX).map;
  const e3 = HK.createEngine({ map: t2map, resolvePlayer: PRESS_LOOKUP });
  ['1', '2', 's', 'l'].forEach((k) => e3.feed(k));
  eq('E2 mid-sequence: digits + action + one attr', e3.state().attrs.length, 1);
  eq('E3 backspace pops the attribute', e3.backspace().state.attrs, []);
  eq('E4 backspace pops the action (digits preserved)', e3.backspace().state, { digits: '12', action: null, attrs: [], player: null, error: null, ready: false });
  eq('E5 backspace pops the last digit', e3.backspace().state.digits, '1');
  e3.backspace();
  eq('E6 backspace on empty is a noop', e3.backspace().type, 'noop');
  e3.feed('3');
  eq('E7 cancel clears everything', e3.cancel().state, { digits: '', action: null, attrs: [], player: null, error: null, ready: false });
}

// ---- F. purity + determinism --------------------------------------------
console.log('== F. purity + determinism ==');
{
  const before = JSON.stringify(PASS_MAP);
  const eng = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP });
  ['1', '2', 'x', 'w'].forEach((k) => eng.feed(k));
  ok('F1 engine never mutates the map', JSON.stringify(PASS_MAP) === before, '');

  const a = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP });
  const b = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP });
  ['1', '2', 'p', 'w'].forEach((k) => a.feed(k));
  ok('F2 engines are independent (second engine untouched by the first)', b.isActive() === false && b.state().digits === '', '');

  const r1 = (() => { const e = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP }); ['1', '2', 'p', 'w'].forEach((k) => e.feed(k)); return e.state(); })();
  const r2 = (() => { const e = HK.createEngine({ map: PASS_MAP, resolvePlayer: PRESS_LOOKUP }); ['1', '2', 'p', 'w'].forEach((k) => e.feed(k)); return e.state(); })();
  eq('F3 determinism: identical sequences land in identical final state', r1, r2);
}

// ---------------------------------------------------------------------------
function finish() {
  console.log('\n---- hotkey-engine tests: ' + pass + ' passed, ' + fail + ' failed ----');
  if (fail) {
    console.log('FAILURES:');
    failures.forEach((f) => console.log('  ✗ ' + f));
  }
  process.exit(fail ? 1 : 0);
}
finish();
