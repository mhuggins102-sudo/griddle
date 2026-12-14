import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createWordState, lockWord, findWordAt, parseDictionary, perkExtras, turnLimit, LETTERS, letterValue, finalScore } from '../js/words.js';
import { CARD_BY_ID, emptyPerk, applyPerkAction, perkLabel, actionTurns } from '../js/perks.js';
import {
  RELICS, RELIC_BY_ID, KINDS, KIND_ORDER, RELIC_GOALS, PREMIUM_SQUARES, relicGoal, newRelicRun, relicPool, offerFor, ensureOffer, offerPending, pickRelic,
  timeBankAfterPass, netSaves, netCatches, beginRelicLevel, placementText, levelNotes, relicBlock, changeableLetters, relicText, relicName,
} from '../js/relics.js';

const dict = parseDictionary(readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8'));

function stateWith(rows, extra = {}) {
  const board = rows.join('').split('');
  const bag = {};
  for (const ch of LETTERS) bag[ch] = 2;
  const st = createWordState(board, bag, 7);
  st.perk = emptyPerk();
  return Object.assign(st, extra);
}
const lock = (st, first, last) => lockWord(st, findWordAt(st, dict, first, last));
/** A deterministic stand-in for Math.random: the values in turn, then 0. */
const seq = (...vals) => () => (vals.length ? vals.shift() : 0);

test('catalogue: 36 relics with unique ids, a known kind, a level gate, and a card behind every card-backed one', () => {
  assert.equal(RELICS.length, 36);
  assert.equal(new Set(RELICS.map((r) => r.id)).size, 36);
  for (const r of RELICS) {
    assert.ok(KINDS[r.kind], r.id);
    assert.ok(KIND_ORDER.includes(r.kind), r.id);
    assert.ok(Number.isInteger(r.from) && r.from >= 1, r.id);
    assert.ok(r.text.length > 10 && r.name, r.id);
    assert.equal(RELIC_BY_ID[r.id], r);
  }
  // the actives that play through a card share its id; this mode's own actives are known to relicBlock
  const own = ['mulligan', 'second-wind', 'letter-change'];
  for (const r of RELICS.filter((x) => x.kind === 'active')) assert.ok(CARD_BY_ID[r.id] || own.includes(r.id), r.id);
  // the pools by gate
  const byFrom = (n) => RELICS.filter((r) => r.from === n).length;
  assert.deepEqual([byFrom(1), byFrom(3), byFrom(5), byFrom(8)], [13, 13, 9, 1]);
  assert.equal(relicName('peek'), 'Peek');
  assert.equal(relicName('nope'), 'nope');
  assert.match(relicText(RELIC_BY_ID['long-haul'], 5), /5 letters/);
  assert.match(relicText(RELIC_BY_ID['long-haul'], 6), /6 letters/);
  assert.match(relicText(RELIC_BY_ID.stretch, 6), /\+45 for 6/);
  assert.doesNotMatch(relicText(RELIC_BY_ID.stretch, 5), /for 6/);
  // the scoring lines of the relics of their own have labels
  for (const id of ['heavy', 'double-word', 'bonus-line', 'premium-squares']) assert.notEqual(perkLabel(id), id);
});

test('goals: 80 and +10 a level on 5x5, 120 and +15 on 6x6', () => {
  assert.equal(relicGoal(1, 5), 80);
  assert.equal(relicGoal(2, 5), 90);
  assert.equal(relicGoal(5, 5), 120);
  assert.equal(relicGoal(1, 6), 120);
  assert.equal(relicGoal(3, 6), 150);
  assert.equal(relicGoal(0, 5), RELIC_GOALS[5].start); // a bad level reads as the first
  assert.equal(relicGoal(2, 7), 90); // an unknown size reads as 5x5
});

test('offers: from the pool of unkept relics in by that level, two distinct, kept once picked, the pool shrinking', () => {
  const run = newRelicRun(5);
  assert.deepEqual(run.kept, []);
  assert.equal(relicPool(run, 1).length, 13);
  assert.ok(relicPool(run, 1).every((r) => r.from <= 1));
  assert.equal(relicPool(run, 3).length, 26);
  assert.equal(relicPool(run, 8).length, 36);
  const ids = offerFor(run, 1, seq(0, 0.99));
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
  assert.ok(ids.every((id) => RELIC_BY_ID[id].from <= 1));
  // the offer is made once and kept on the run until a pick
  const offer = ensureOffer(run, 1, seq(0, 0.5));
  assert.deepEqual(ensureOffer(run, 1, seq(0.9, 0.9)), offer);
  assert.ok(offerPending(run));
  assert.throws(() => pickRelic(run, 'safety-net'), /not offered/);
  pickRelic(run, offer.ids[1]);
  assert.deepEqual(run.kept, [offer.ids[1]]);
  assert.equal(run.offer.picked, offer.ids[1]);
  assert.ok(!offerPending(run));
  assert.throws(() => pickRelic(run, offer.ids[0]), /not offered/); // one pick only
  // nothing kept is offered again, and the pool runs down to one, then none
  run.kept = RELICS.map((r) => r.id).filter((id) => id !== 'peek');
  run.offer = null;
  assert.deepEqual(offerFor(run, 8), ['peek']);
  run.kept.push('peek');
  assert.deepEqual(offerFor(run, 8), []);
  run.offer = null;
  assert.ok(!offerPending(run), 'an empty offer never waits'); // ensureOffer with nothing in the pool
  ensureOffer(run, 8);
  assert.ok(!offerPending(run));
  // a saved offer naming a relic the catalogue has since dropped loses that id, and waits only while a known one is left
  run.offer = { ids: ['peek', 'old-relic-id'], picked: null };
  assert.deepEqual(ensureOffer(run, 8).ids, ['peek']);
  assert.ok(offerPending(run));
  run.offer = { ids: ['old-relic-id'], picked: null };
  assert.ok(!offerPending(run), 'nothing known to pick never waits');
  assert.deepEqual(ensureOffer(run, 8).ids, []);
});

test('Time Bank keeps the turns to spare, capped at 3; Safety Net catches a miss of up to a tenth, once', () => {
  const st = stateWith(['ABCDE', 'FGHIJ', 'KLMNO', 'PQRST', 'UVWXY']);
  st.turns = 19;
  assert.equal(timeBankAfterPass(st), 1);
  st.turns = 12;
  assert.equal(timeBankAfterPass(st), 3);
  st.turns = 20;
  assert.equal(timeBankAfterPass(st), 0);
  assert.ok(netSaves(80, 72));
  assert.ok(netSaves(80, 79));
  assert.ok(!netSaves(80, 71));
  assert.ok(!netSaves(80, 80), 'a pass needs no net');
  assert.ok(netSaves(110, 99));
  assert.ok(!netSaves(110, 98));
  const run = newRelicRun(5);
  assert.ok(!netCatches(run, 80, 75), 'no net kept');
  run.kept.push('safety-net');
  assert.ok(netCatches(run, 80, 75));
  run.netUsed = true;
  assert.ok(!netCatches(run, 80, 75));
});

test('a level begins: the passives go on, the turns are added, the placed relics land on distinct free tiles, the actives are fresh', () => {
  const run = newRelicRun(5);
  run.kept = ['peek', 'choice-draw', 'extra-turn', 'time-bank', 'heavy', 'head-start', 'hint', 'diagonal-swap', 'short-stack', 'long-haul', 'diagonal', 'crossroads', 'open-field', 'premium-squares', 'power-pair', 'triple-up', 'sticker', 'double-word', 'bonus-line', 'lock-tile'];
  run.used = { 'lock-tile': true };
  run.offer = { ids: ['peek'], picked: 'peek' };
  run.bank = 5; // more than the cap, from a hand-edited save
  const st = stateWith(['ABCDE', 'FGHIJ', 'KLMNO', 'PQRST', 'UVWXY']);
  st.locked = [7]; // a tile locked before play (as a bot board might carry): never a placement
  beginRelicLevel(run, st, 3, seq(0.5, 0.5, 0.5, 0.5, 0.5, 0.2, 0.6));
  assert.equal(run.level, 3);
  assert.deepEqual(run.used, {});
  assert.equal(run.offer, null);
  assert.equal(run.banked, 3);
  assert.equal(run.bank, 0);
  const p = st.perk;
  for (const k of ['peek', 'choiceDraw', 'heavy', 'headStart', 'hint', 'diagonalSwap', 'shortStack', 'longHaul', 'diagonal', 'crossroads', 'openField']) assert.equal(p[k], true, k);
  assert.equal(st.rules.choiceDraws, true);
  assert.equal(p.extraTurns, 4);
  assert.equal(turnLimit(st), 24);
  // 9 premium squares, two for Power Pair, one for Triple Up: 12 squares on 12 cells, credited to their relics
  assert.equal(Object.keys(p.squares).length, 12);
  assert.equal(Object.values(p.squareCard).filter((c) => c === 'premium-squares').length, 9);
  assert.deepEqual(Object.values(p.squareCard).filter((c) => c === 'power-pair').length, 2);
  assert.deepEqual(Object.values(p.squareCard).filter((c) => c === 'triple-up').length, 1);
  for (const [cell, mult] of Object.entries(PREMIUM_SQUARES[5])) assert.equal(p.squares[cell], mult);
  const marked = [...Object.keys(p.squares), ...Object.keys(p.stickers), String(p.doubleWord)];
  assert.equal(new Set(marked).size, marked.length, 'one mark per cell');
  assert.ok(!marked.includes('7'), 'never a locked tile');
  assert.equal(Object.keys(p.stickers).length, 1);
  assert.equal(p.stickers[Object.keys(p.stickers)[0]], 5);
  assert.ok(Number.isInteger(p.doubleWord));
  assert.deepEqual(p.bonusLine, { axis: 'row', index: 3 });
  assert.deepEqual(p.log, []);
  // the sheet's words for where they landed
  assert.match(placementText('sticker', st), /\+5 at row \d, column \d/);
  assert.match(placementText('power-pair', st), /×2 at row .* · ×3 at row/);
  assert.match(placementText('triple-up', st), /×3 at row/);
  assert.equal(placementText('premium-squares', st), '9 squares still to pay');
  assert.match(placementText('double-word', st), /W×2 at row/);
  assert.equal(placementText('bonus-line', st), 'Row 4');
  assert.deepEqual(levelNotes(st), ['+10 for every word along row 4', 'W×2: the first word through it scores its letters twice']);
  // a run without those relics lays nothing
  const bare = stateWith(['ABCDE', 'FGHIJ', 'KLMNO', 'PQRST', 'UVWXY']);
  beginRelicLevel(newRelicRun(5), bare, 1);
  assert.deepEqual(bare.perk.squares, {});
  assert.equal(bare.perk.extraTurns, 0);
  assert.equal(bare.perk.doubleWord, null);
  assert.equal(bare.perk.bonusLine, null);
  assert.equal(bare.rules, undefined);
  assert.deepEqual(levelNotes(bare), []);
  // 6x6 premium layout: four ×3 corners and ten ×2 (two to a side, two in the middle)
  const six = stateWith(['ABCDEF', 'GHIJKL', 'MNOPQR', 'STUVWX', 'YZABCD', 'EFGHIJ']);
  const r6 = newRelicRun(6);
  r6.kept = ['premium-squares'];
  beginRelicLevel(r6, six, 1);
  assert.equal(Object.keys(six.perk.squares).length, 14);
  assert.equal(Object.values(six.perk.squares).filter((m) => m === 3).length, 4);
  assert.deepEqual(Object.keys(six.perk.squares).filter((c) => six.perk.squares[c] === 2).map(Number).sort((a, b) => a - b), [2, 3, 12, 14, 17, 18, 21, 23, 32, 33]);
  assert.equal(six.perk.squares[0], 3);
  assert.equal(six.perk.squares[35], 3);
});

test('scoring: Heavy Hitters doubles the heavy letters, the Double Word tile doubles the letters once, the Bonus Line pays +10 for a word along it', () => {
  // QUIZ across the top: Q 10, U 1, I 1, Z 10 = 22 + 5 for 4 letters
  const st = stateWith(['QUIZA', 'BCDEF', 'GHIJK', 'LMNOP', 'RSTUV']);
  const cells = [0, 1, 2, 3];
  assert.deepEqual(perkExtras(st, cells), []);
  st.perk.heavy = true;
  assert.deepEqual(perkExtras(st, cells), [{ card: 'heavy', pts: 20 }]);
  st.perk.heavy = false;
  st.perk.doubleWord = 2;
  assert.deepEqual(perkExtras(st, cells), [{ card: 'double-word', pts: 22 }]);
  assert.deepEqual(perkExtras(st, [5, 6, 7]), [], 'a word off the tile gets nothing');
  st.perk.doubleWord = null;
  st.perk.tripleWord = 3; // the daily twist's W×3 tile: the letters twice more
  assert.deepEqual(perkExtras(st, cells), [{ card: 'triple-word', pts: 44 }]);
  assert.equal(lock(st, 0, 3).perk.tripleWord, null, 'spent by the word through it');
  st.perk.tripleWord = 9;
  assert.equal(lock(st, 0, 3).perk.tripleWord, 9, 'a word that misses it leaves it waiting');
  st.perk.tripleWord = null;
  st.perk.bonusLine = { axis: 'row', index: 0 };
  assert.deepEqual(perkExtras(st, cells), [{ card: 'bonus-line', pts: 10 }]);
  assert.deepEqual(perkExtras(st, [0, 5, 10]), [], 'a word down a column crossing the row is not along it');
  st.perk.bonusLine = { axis: 'col', index: 0 };
  assert.deepEqual(perkExtras(st, [0, 5, 10]), [{ card: 'bonus-line', pts: 10 }]);
  // locked: the extras are banked and logged, the Double Word tile is spent, the line and Heavy Hitters stay
  st.perk.heavy = true;
  st.perk.doubleWord = 1;
  st.perk.bonusLine = { axis: 'row', index: 0 };
  const next = lock(st, 0, 3);
  assert.equal(next.words[0].word, 'QUIZ');
  assert.equal(next.words[0].score, 27 + 20 + 22 + 10);
  assert.equal(next.perkPoints, 52);
  assert.equal(next.perk.doubleWord, null);
  assert.equal(next.perk.heavy, true);
  assert.deepEqual(next.perk.bonusLine, { axis: 'row', index: 0 });
  assert.deepEqual(next.perk.log.map((x) => x.card), ['heavy', 'double-word', 'bonus-line']);
  assert.equal(finalScore(next), 79);
  // a word that misses the tile leaves it waiting
  const other = stateWith(['QUIZA', 'BCDEF', 'GHIJK', 'LMNOP', 'RSTUV'], { });
  other.perk.doubleWord = 24;
  const n2 = lock(other, 0, 3);
  assert.equal(n2.perk.doubleWord, 24);
  assert.equal(n2.words[0].score, 27);
});

test('Letter Change: every unlocked tile with the letter becomes the other, locked ones stay; a relic plays its action free of turns', () => {
  const st = stateWith(['BABBA', 'CDEFG', 'HIJKL', 'MNOPQ', 'RSTUV']);
  st.locked = [2];
  const next = applyPerkAction(st, { type: 'letterchange', from: 'B', to: 'T' });
  assert.equal(next.board.join(''), 'TABTACDEFGHIJKLMNOPQRSTUV');
  assert.deepEqual(next.changed, [0, 3]);
  assert.equal(next.turns, 1, 'a turn by itself');
  assert.deepEqual(next.bag, st.bag, 'the bag is untouched');
  const free = applyPerkAction(st, { type: 'letterchange', from: 'B', to: 'T' }, { free: true });
  assert.equal(free.turns, 0);
  assert.throws(() => applyPerkAction(st, { type: 'letterchange', from: 'Z', to: 'T' }), /No unlocked Z/);
  assert.throws(() => applyPerkAction(st, { type: 'letterchange', from: 'B', to: 'B' }), /different letter/);
  assert.throws(() => applyPerkAction(st, { type: 'letterchange', from: 'B', to: '*' }), /Not a letter/);
  assert.equal(actionTurns('letterchange'), 1);
  assert.equal(actionTurns('locktile'), 0);
  // free applies to any action: a swap for no turn, and even on the last turn
  st.turns = 20;
  assert.throws(() => applyPerkAction(st, { type: 'pswap', a: 0, b: 1 }), /No turns left/);
  assert.equal(applyPerkAction(st, { type: 'pswap', a: 0, b: 1 }, { free: true }).turns, 20);
  assert.deepEqual(changeableLetters(st), [{ letter: 'A', count: 2 }, { letter: 'B', count: 2 }, ...'CDEFGHIJKLMNOPQRSTUV'.split('').map((l) => ({ letter: l, count: 1 }))]);
});

test('relicBlock: used this level, the mode\'s own timing rules, and the card\'s own refusals for the rest', () => {
  const run = newRelicRun(5);
  const st = stateWith(['ABCDE', 'FGHIJ', 'KLMNO', 'PQRST', 'UVWXY']);
  assert.equal(relicBlock(run, 'peek', st), 'Always on');
  assert.equal(relicBlock(run, 'nope', st), 'Unknown relic');
  assert.equal(relicBlock(run, 'mulligan', st, { historyLength: 0 }), '');
  assert.equal(relicBlock(run, 'mulligan', st, { historyLength: 1, moves: 1 }), 'Only before the first move');
  assert.equal(relicBlock(run, 'mulligan', st, { historyLength: 1, moves: 0 }), '', 'a relic that moved no letter is no move');
  assert.equal(relicBlock(run, 'mulligan', { ...st, locked: [7] }, { historyLength: 1, moves: 0 }), 'Not once a tile is locked', 'as Fresh Deal: a redeal would drop the lock');
  assert.equal(relicBlock(run, 'second-wind', st, { historyLength: 0 }), 'Nothing to take back');
  assert.equal(relicBlock(run, 'second-wind', st, { historyLength: 2 }), '');
  assert.equal(relicBlock(run, 'letter-change', st), '');
  st.locked = st.board.map((_, i) => i);
  assert.equal(relicBlock(run, 'letter-change', st), 'No unlocked tile');
  assert.equal(relicBlock(run, 'lock-tile', st), 'No unlocked tile');
  st.locked = [];
  assert.equal(relicBlock(run, 'lock-tile', st), '');
  assert.equal(relicBlock(run, 'unlock', st), 'Nothing is locked yet');
  run.used['lock-tile'] = true;
  assert.equal(relicBlock(run, 'lock-tile', st), 'Used this level');
  assert.equal(relicBlock(run, 'double-down', st), '');
  st.perk.double = true;
  assert.equal(relicBlock(run, 'double-down', st), 'Already waiting for your next word');
});
