import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyWordAction, findWords, findWordAt, lockWord, parseDictionary, turnLimit, actionCost, moveRefusal, wordRuleReason, bagTotal, WILD, LETTER_COUNTS, LETTER_VALUES, finalScore, perkExtras,
} from '../js/words.js';
import {
  CHALLENGES, CHALLENGE_BY_ID, GROUPS, challengeState, dealChallenge, passes, challengePassed, challengeRecords, challengeFigures, challengeScores, passCount, marathonTier, marathonState, marathonPlay, marathonNext, startMarathon, endMarathon, settleMarathon, MARATHON, VOWELS,
} from '../js/challenges.js';
import { botPlayChallenge } from '../js/challengebot.js';
import { emptyPerk } from '../js/perks.js';

const dict = parseDictionary(readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8'));
const rows = (...r) => r.join('').split('');
const base = (rowsArr, extra = {}) => ({ size: 5, board: rows(...rowsArr), bag: { A: 2, E: 2, S: 2 }, rngState: 7, turns: 0, locked: [], words: [], score: 0, wilds: 0, ...extra });
const lockAt = (st, a, b) => lockWord(st, findWordAt(st, dict, a, b));

test('rules: a turn count of its own, free moves, a move allow-list', () => {
  const st = base(['CATXX', 'DOGXX', 'XXXXX', 'XXXXX', 'XXXXX'], { rules: { turns: 12 } });
  assert.equal(turnLimit(st), 12);
  assert.equal(turnLimit({ ...st, perk: { ...emptyPerk(), extraTurns: 2 } }), 14, 'extra turns still add');
  const free = base(['CATXX', 'DOGXX', 'XXXXX', 'XXXXX', 'XXXXX'], { rules: { turns: 8, freeMoves: true } });
  assert.equal(actionCost({ type: 'swap' }, free), 0);
  assert.equal(actionCost({ type: 'slide' }, free), 0);
  assert.equal(actionCost({ type: 'nudge' }, free), 1, 'a nudge still costs: free nudges would spell anything');
  assert.equal(actionCost({ type: 'draw' }, free), 1, 'a draw still spends a turn');
  assert.equal(actionCost({ type: 'wild' }, free), 2);
  assert.equal(actionCost({ type: 'swap' }, st), 1);
  assert.equal(actionCost({ type: 'swap' }), 1, 'without a state: the plain cost');
  const moved = applyWordAction(free, { type: 'swap', r: 0, c: 3, r2: 0, c2: 4 });
  assert.equal(moved.turns, 0, 'a free swap costs nothing');
  assert.equal(lockAt(moved, 0, 2).turns, 1, 'a lock still costs one');
  const dip = base(['CATXX', 'DOGXX', 'XXXXX', 'XXXXX', 'XXXXX'], { rules: { moves: ['draw'] } });
  assert.match(moveRefusal(dip, 'swap'), /Swaps are off/);
  assert.match(moveRefusal(dip, 'slide'), /Slides are off/);
  assert.match(moveRefusal(dip, 'nudge'), /Nudges are off/);
  assert.equal(moveRefusal(dip, 'draw'), '');
  assert.throws(() => applyWordAction(dip, { type: 'swap', r: 0, c: 3, r2: 0, c2: 4 }), /Swaps are off in this challenge/);
  assert.throws(() => applyWordAction(dip, { type: 'slide', axis: 'row', index: 4, dir: 1 }), /Slides are off/);
  assert.equal(applyWordAction(dip, { type: 'draw', r: 4, c: 4 }).turns, 1, 'a draw goes through');
  assert.equal(lockAt(dip, 0, 2).score, 5, 'locking is never a move');
  assert.equal(moveRefusal(base(['CATXX', 'DOGXX', 'XXXXX', 'XXXXX', 'XXXXX']), 'swap'), '', 'no rules: everything allowed');
  const rotor = base(['CATXX', 'DOGXX', 'XXXXX', 'XXXXX', 'XXXXX'], { rules: { moves: [], rotor: true } });
  for (const t of ['swap', 'slide', 'nudge', 'draw', 'wild']) assert.ok(moveRefusal(rotor, t), t);
});

test('word rules: length, direction, lines, the centre, chaining, fresh tiles, double letters', () => {
  // CAT / CATS along the top, TEEN down column 3 through the centre, PEN on the diagonal through the centre, STRAP along the bottom (PARTS backwards)
  const B = ['CATSX', 'XXEPX', 'XXEXX', 'XNNXX', 'STRAP'];
  const with_ = (words) => base(B, { rules: { words } });
  const find = (st, word) => findWords(st, dict).find((w) => w.word === word);
  const cat = (st) => find(st, 'CAT');
  // length
  assert.match(cat(with_({ minLen: 4 })).reason, /4 letters or more/);
  assert.equal(find(with_({ minLen: 4 }), 'CATS').lockable, true);
  assert.match(find(with_({ exactLen: 5 }), 'CATS').reason, /only 5-letter words/);
  assert.equal(find(with_({ exactLen: 5 }), 'STRAP').lockable, true);
  // backward: the bottom row STRAP read right to left is PARTS
  const mirror = with_({ backward: true });
  const parts = find(mirror, 'PARTS');
  assert.ok(parts && parts.lockable, 'PARTS read right to left counts');
  assert.deepEqual(parts.cells, [24, 23, 22, 21, 20]);
  assert.match(find(mirror, 'STRAP').reason, /backwards/);
  assert.match(cat(mirror).reason, /backwards/);
  // a diagonal counts read right to left whether it runs up or down; a column only bottom to top
  const mirrorRule = (cells) => wordRuleReason(mirror, 'XXX', cells);
  assert.equal(mirrorRule([4, 8, 12]), '', 'down and to the left counts');
  assert.equal(mirrorRule([12, 6, 0]), '', 'up and to the left counts');
  assert.match(mirrorRule([12, 8, 4]), /backwards/, 'up and to the right does not');
  assert.match(mirrorRule([0, 6, 12]), /backwards/, 'down and to the right does not');
  assert.equal(mirrorRule([13, 8, 3]), '', 'bottom to top down a column counts');
  assert.match(mirrorRule([3, 8, 13]), /backwards/, 'top to bottom does not');
  // lines
  assert.match(cat(with_({ lines: 'diag' })).reason, /diagonal/);
  assert.equal(find(with_({ lines: 'diag' }), 'PEN').lockable, true, 'a diagonal word counts');
  assert.equal(cat(with_({ lines: 'row' })).lockable, true);
  assert.match(find(with_({ lines: 'row' }), 'TEEN').reason, /along a row/);
  assert.equal(find(with_({ lines: 'col' }), 'TEEN').lockable, true);
  assert.match(cat(with_({ lines: 'col' })).reason, /down a column/);
  const edge = with_({ lines: 'edge' });
  assert.equal(cat(edge).lockable, true, 'the top row is an edge');
  assert.equal(find(edge, 'STRAP').lockable, true);
  assert.match(find(edge, 'TEEN').reason, /edge/);
  assert.match(find(edge, 'PEN').reason, /edge/);
  // through the centre (cell 12)
  const bull = with_({ through: 12 });
  assert.match(cat(bull).reason, /centre tile/);
  assert.equal(find(bull, 'TEEN').lockable, true, 'TEEN down column 3 uses the centre');
  assert.equal(find(bull, 'PEN').lockable, true);
  // chain: the first word is free, the next must cross a locked word
  const chain = with_({ chain: true });
  assert.equal(cat(chain).lockable, true);
  const afterCat = lockAt(chain, 0, 2);
  assert.match(find(afterCat, 'STRAP').reason, /cross a locked word/);
  assert.equal(find(afterCat, 'TEEN').lockable, true, 'TEEN reuses the T');
  assert.match(find(afterCat, 'CATS').reason, /another form of/, 'the ending rule still applies');
  // fresh: no locked tile at all
  const fresh = lockAt(with_({ fresh: true }), 0, 2);
  assert.match(find(fresh, 'TEEN').reason, /no locked tile/);
  assert.equal(find(fresh, 'STRAP').lockable, true);
  // double letters
  const twins = with_({ doubleLetter: true });
  assert.match(cat(twins).reason, /double letter/);
  assert.equal(find(twins, 'TEEN').lockable, true);
  assert.equal(wordRuleReason(base(B), 'CAT', [0, 1, 2]), '', 'no rules, no reason');
});

test('the catalogue: unique ids, every challenge deals a playable board under its own rule', () => {
  assert.equal(CHALLENGES.length, 31);
  assert.equal(new Set(CHALLENGES.map((c) => c.id)).size, 31);
  assert.deepEqual(CHALLENGES.map((c) => c.group), GROUPS.flatMap((grp) => CHALLENGES.filter((c) => c.group === grp.id).map(() => grp.id)), 'listed by kind, in the kinds\' order');
  for (const c of CHALLENGES) {
    assert.ok(c.name && c.tag && c.text, c.id);
    const st = challengeState(c, 7, 99);
    assert.equal(st.board.length, 25, c.id);
    assert.ok(Object.values(st.bag).every((n) => n >= 0), `${c.id}: bag counts`);
    assert.ok(st.board.every((t) => t === WILD || LETTER_VALUES[t]), `${c.id}: letters`);
    assert.equal(st.turns, 0);
    assert.ok(Number.isInteger(c.target) && c.target > 0, `${c.id}: a target to pass`);
    assert.ok(GROUPS.some((grp) => grp.id === c.group), `${c.id}: a kind of twist`);
    const same = challengeState(c, 7, 5);
    assert.deepEqual(same.board, st.board, `${c.id}: the same seed deals the same board`);
    assert.equal(same.rngState, 5, 'the draws follow the draw seed');
    assert.notDeepEqual(challengeState(c, 8, 5).board, st.board, `${c.id}: another seed deals another board`);
  }
  const words = (c) => findWords(challengeState(c, 3, 1), dict).filter((w) => w.lockable);
  // Mirror: right to left along a row or a diagonal (up or down), bottom to top along a column
  const leftward = (w) => { const f = w.cells[0]; const l = w.cells[w.cells.length - 1]; const dc = (l % 5) - (f % 5); return dc === 0 ? f > l : dc < 0; };
  assert.ok(words(CHALLENGE_BY_ID.mirror).length > 0 && words(CHALLENGE_BY_ID.mirror).every(leftward));
  assert.ok(words(CHALLENGE_BY_ID.slant).length > 0);
});

test('deals: vowels, bags, Qs, wilds, boulders and the locked word', () => {
  for (let seed = 1; seed <= 6; seed++) assert.ok(challengeState(CHALLENGE_BY_ID.drought, seed, 1).board.every((t) => !VOWELS.includes(t)), `drought seed ${seed}`);
  const drought = challengeState(CHALLENGE_BY_ID.drought, 1, 1);
  assert.ok(VOWELS.some((v) => drought.bag[v] > 0), 'the bag still has vowels');
  const dry = challengeState(CHALLENGE_BY_ID['dry-well'], 1, 1);
  assert.ok(VOWELS.every((v) => dry.bag[v] === 0) && bagTotal(dry.bag) > 20);
  const flood = challengeState(CHALLENGE_BY_ID['vowel-flood'], 1, 1);
  assert.ok(Object.entries(flood.bag).every(([ch, n]) => n === 0 || VOWELS.includes(ch)) && bagTotal(flood.bag) > 20);
  const heavy = challengeState(CHALLENGE_BY_ID['heavy-metal'], 1, 1);
  assert.ok(Object.entries(heavy.bag).every(([ch, n]) => n === 0 || LETTER_VALUES[ch] >= 4) && bagTotal(heavy.bag) === 26);
  const penny = challengeState(CHALLENGE_BY_ID['penny-tiles'], 1, 1);
  assert.ok(penny.board.every((t) => LETTER_VALUES[t] === 1) && Object.entries(penny.bag).every(([ch, n]) => n === 0 || LETTER_VALUES[ch] === 1));
  assert.equal(bagTotal(challengeState(CHALLENGE_BY_ID['what-you-see'], 1, 1).bag), 0);
  assert.throws(() => applyWordAction(challengeState(CHALLENGE_BY_ID['what-you-see'], 1, 1), { type: 'draw', r: 0, c: 0 }), /empty/);
  for (let seed = 1; seed <= 6; seed++) {
    const q = challengeState(CHALLENGE_BY_ID.quandary, seed, 1);
    assert.equal(q.board.filter((t) => t === 'Q').length, 3, `quandary seed ${seed}`);
    assert.ok(!q.board.includes('U') && q.bag.U === 0);
  }
  const stamp = challengeState(CHALLENGE_BY_ID.stamp, 1, 1);
  assert.equal(stamp.bag.S, 30);
  assert.equal(bagTotal(stamp.bag), 30);
  const stamped = applyWordAction(stamp, { type: 'draw', r: 0, c: 0 });
  assert.equal(stamped.board[0], 'S');
  assert.equal(bagTotal(stamped.bag), 29, 'the tossed letter does not join a bag of S');
  assert.ok(Object.entries(stamped.bag).every(([ch, n]) => n === 0 || ch === 'S'));
  let fl = flood;
  for (let k = 0; k < 6; k++) fl = applyWordAction(fl, { type: 'draw', r: 0, c: k % 5 });
  assert.ok(Object.entries(fl.bag).every(([ch, n]) => n === 0 || VOWELS.includes(ch)), 'Vowel Flood keeps consonants out of the bag');
  const blitz = challengeState(CHALLENGE_BY_ID.blitz, 1, 1);
  assert.equal(applyWordAction(blitz, { type: 'draw', r: 0, c: 0 }).bag[blitz.board[0]], blitz.bag[blitz.board[0]] + 1, 'without a bag rule the tossed letter goes back');
  const jokers = challengeState(CHALLENGE_BY_ID['three-jokers'], 1, 1);
  assert.deepEqual([6, 13, 16].map((c) => jokers.board[c]), [WILD, WILD, WILD]);
  assert.ok(findWords(jokers, dict).some((w) => w.cells.includes(6)), 'a word can read through a wild');
  assert.equal(jokers.wilds, 0, 'the player may still make one wild');
  const boulders = challengeState(CHALLENGE_BY_ID.boulders, 1, 1);
  assert.deepEqual(boulders.locked, [1, 8, 12, 16, 23]);
  assert.equal(boulders.words.length, 0);
  assert.throws(() => applyWordAction(boulders, { type: 'swap', r: 0, c: 0, r2: 0, c2: 1 }), /Locked/);
  const build = challengeState(CHALLENGE_BY_ID['build-around'], 1, 1);
  assert.deepEqual(build.board.slice(10, 15), ['W', 'A', 'L', 'T', 'Z']);
  assert.deepEqual(build.locked, [10, 11, 12, 13, 14]);
  assert.equal(build.score, 32);
  assert.equal(build.words[0].word, 'WALTZ');
  assert.equal(finalScore(build), 32);
  assert.ok(findWords(build, dict).every((w) => w.word !== 'WALTZ' || !w.lockable), 'the banked word cannot be locked again');
  const hot = challengeState(CHALLENGE_BY_ID['hot-spots'], 1, 1);
  assert.deepEqual(hot.perk.stickers, { 6: 5, 8: 5, 16: 5, 18: 5 });
  const prem = challengeState(CHALLENGE_BY_ID['premium-squares'], 1, 1);
  assert.equal(prem.perk.squares[0], 3);
  assert.equal(prem.perk.squares[12], 2);
  assert.equal(challengeState(CHALLENGE_BY_ID.clairvoyant, 1, 1).perk.peek, true);
  assert.equal(challengeState(CHALLENGE_BY_ID['pick-of-three'], 1, 1).perk.choiceDraw, true);
  assert.equal(turnLimit(challengeState(CHALLENGE_BY_ID.blitz, 1, 1)), 13);
  const dealt = dealChallenge(CHALLENGE_BY_ID.slant, 1);
  assert.equal(dealt.locked, null);
});

test('a wild read by tapping resolves to a word that can be locked, not merely the most common fit', () => {
  const st = base(['HEL*X', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX'], { rules: { words: { doubleLetter: true } } });
  const cand = findWordAt(st, dict, 0, 3);
  assert.equal(cand.word, 'HELL', 'HELP is more common but ruled out');
  assert.equal(cand.lockable, true);
  const plain = base(['HEL*X', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']);
  assert.equal(findWordAt(plain, dict, 0, 3).word, 'HELP', 'without rules the most common fit');
  const afterHelp = lockAt(plain, 0, 3);
  assert.equal(findWordAt(afterHelp, dict, 0, 3).lockable, false, 'the same tiles cannot be locked again as the same word');
});

test('Conveyor deals a Q only with a U on the board', () => {
  const plain = { id: 'plain', size: 5 };
  let redrawn = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const p = dealChallenge(plain, seed);
    const c = dealChallenge(CHALLENGE_BY_ID.conveyor, seed);
    assert.ok(!c.board.includes('Q') || c.board.includes('U'), `conveyor seed ${seed}: a Q without a U`);
    const counts = {};
    for (const t of c.board) counts[t] = (counts[t] || 0) + 1;
    for (const [t, n] of Object.entries(c.bag)) if (n) counts[t] = (counts[t] || 0) + n;
    assert.deepEqual(counts, LETTER_COUNTS, `conveyor seed ${seed}: the board and the bag hold every tile once`);
    if (p.board.includes('Q') && !p.board.includes('U')) {
      redrawn++;
      assert.notDeepEqual(c.board, p.board, `conveyor seed ${seed}: the deal with a Q and no U is dealt again`);
      assert.deepEqual(dealChallenge(CHALLENGE_BY_ID.blitz, seed).board, p.board, `seed ${seed}: a challenge without the rule keeps the board Conveyor discards`);
    } else assert.deepEqual(c.board, p.board, `conveyor seed ${seed}: any other deal stands`);
    assert.deepEqual(dealChallenge(CHALLENGE_BY_ID.conveyor, seed).board, c.board, 'a seed always deals the same board');
  }
  assert.ok(redrawn >= 10, `some deals are dealt again (${redrawn})`);
});

test('a record\'s figures: best, plays, the average and the share won over the scores it covers', () => {
  const twins = CHALLENGE_BY_ID.twins; // target 88
  const word = {
    challenges: { twins: { best: 120, plays: 4, scores: [60, 120, 90, 100] }, blitz: { best: 130, plays: 7 }, slant: { best: 50, plays: 2 } },
    history: [{ challenge: 'blitz', score: 130 }, { challenge: 'blitz', score: 70 }, { challenge: 'twins', score: 999 }, { mode: 'free', score: 5 }],
  };
  assert.deepEqual(challengeFigures(twins, word), { best: 120, plays: 4, avg: 93, won: 75 });
  assert.deepEqual(challengeScores(word, 'twins'), [60, 120, 90, 100], 'a record with scores never reads the history');
  // a record from before the scores were kept: the history's boards for it, oldest first; the plays stay the record's
  assert.deepEqual(challengeScores(word, 'blitz'), [70, 130]);
  assert.deepEqual(challengeFigures(CHALLENGE_BY_ID.blitz, word), { best: 130, plays: 7, avg: 100, won: 50 }); // blitz: target 100
  assert.deepEqual(challengeScores(word, 'slant'), [50], 'nothing in the history: the best alone');
  assert.deepEqual(challengeFigures(CHALLENGE_BY_ID.slant, word), { best: 50, plays: 2, avg: null, won: null }, 'one play of two says nothing: no average and no share');
  assert.deepEqual(challengeFigures(CHALLENGE_BY_ID.slant, { challenges: { slant: { best: 50, plays: 1 } } }), { best: 50, plays: 1, avg: 50, won: 0 }, 'the one play of one is the whole record');
  assert.equal(challengeFigures(CHALLENGE_BY_ID.mirror, word), null, 'not played yet');
  assert.equal(challengeFigures(twins, null), null);
  assert.deepEqual(challengeScores(null, 'twins'), []);
  // a record from before whose passing board has dropped off the history: its best joins the sample, so it never reads as never won
  const old = { challenges: { twins: { best: 180, plays: 12 } }, history: [{ challenge: 'twins', score: 60 }, { challenge: 'twins', score: 70 }, { challenge: 'twins', score: 50 }] };
  assert.deepEqual(challengeScores(old, 'twins'), [50, 70, 60, 180]);
  assert.deepEqual(challengeFigures(twins, old), { best: 180, plays: 12, avg: 90, won: 25 });
  assert.ok(challengePassed(twins, challengeRecords(old)));
  // the share won re-reads under a changed target, like passed
  assert.equal(challengeFigures({ id: 'twins', target: 100 }, word).won, 50);
  assert.equal(challengeFigures({ id: 'twins', target: null }, word).won, 0);
  // the rounded share never gainsays the pass mark: one pass in 250 reads 1%, one miss in 250 reads 99%
  const many = (passes) => ({ challenges: { x: { best: 100, plays: 250, scores: [...Array(passes).fill(100), ...Array(250 - passes).fill(50)] } } });
  assert.equal(challengeFigures({ id: 'x', target: 100 }, many(1)).won, 1);
  assert.equal(challengeFigures({ id: 'x', target: 100 }, many(249)).won, 99);
  assert.equal(challengeFigures({ id: 'x', target: 100 }, many(250)).won, 100);
  assert.equal(challengeFigures({ id: 'x', target: 100 }, many(0)).won, 0);
});

test('pass or fail: the target, the records, the count', () => {
  const ch = { id: 'x', target: 100 };
  assert.equal(passes(ch, 99), false);
  assert.equal(passes(ch, 100), true);
  assert.equal(passes({ id: 'y', target: null }, 500), false, 'no target yet: no pass');
  const recs = { x: { best: 120, plays: 2 }, z: { best: 10 } };
  assert.equal(challengePassed(ch, recs), true);
  assert.equal(challengePassed({ id: 'z', target: 50 }, recs), false);
  assert.equal(challengePassed({ id: 'none', target: 50 }, recs), false);
  // twins passes at 88, mirror needs 125, an old trophy means nothing, a record outside the catalogue does not count
  const word = { challenges: { twins: { best: 120, trophy: 'bronze' }, mirror: { best: 100, trophy: 'gold' }, nothing: { best: 999 } } };
  assert.deepEqual(passCount(word), { passed: 1, of: 31 });
  assert.deepEqual(passCount(null), { passed: 0, of: 31 });
});

test('Open Field pays +5 and Crossroads +3 under their challenges, more than the cards', () => {
  const open = challengeState(CHALLENGE_BY_ID['open-field'], 1, 1);
  assert.deepEqual(perkExtras(open, [0, 1, 2]), [{ card: 'open-field', pts: 5 }]);
  const cross = challengeState(CHALLENGE_BY_ID.crossroads, 1, 1);
  cross.locked = [0];
  assert.deepEqual(perkExtras(cross, [0, 1, 2]), [{ card: 'crossroads', pts: 3 }]);
  assert.deepEqual(perkExtras(challengeState(CHALLENGE_BY_ID['small-change'], 1, 1), [0, 1, 2]), [{ card: 'short-stack', pts: 5 }], 'Short Stack pays +5 for a 3-letter word');
});

test('the marathon: tiers by plays with no limit; plays counted, passes beaten, the run complete', () => {
  assert.equal(marathonTier(32), 'gold');
  assert.equal(marathonTier(75), 'gold');
  assert.equal(marathonTier(76), 'silver');
  assert.equal(marathonTier(100), 'silver');
  assert.equal(marathonTier(101), 'bronze');
  assert.equal(marathonTier(150), 'bronze');
  assert.equal(marathonTier(151), 'completed');
  assert.equal(marathonTier(1000), 'completed');
  const word = { challenges: {} };
  assert.equal(marathonState(word), null);
  assert.equal(marathonPlay(word, CHALLENGE_BY_ID.twins, 100), null, 'no marathon: nothing to count');
  startMarathon(word);
  assert.equal(marathonNext(marathonState(word)), CHALLENGES[0].id);
  let s = marathonPlay(word, CHALLENGE_BY_ID.twins, 10); // a fail
  assert.deepEqual(s, { counted: true, beaten: 0, of: 31, plays: 1, done: null, tier: null });
  s = marathonPlay(word, CHALLENGE_BY_ID.twins, null); // given up
  assert.equal(s.plays, 2);
  s = marathonPlay(word, CHALLENGE_BY_ID.twins, 100); // a pass
  assert.equal(s.beaten, 1);
  assert.equal(s.plays, 3);
  s = marathonPlay(word, CHALLENGE_BY_ID.twins, 200); // beaten already: not counted
  assert.equal(s.counted, false);
  assert.equal(s.plays, 3);
  assert.equal(marathonState(word).attempts.twins, 3, 'the attempts on each challenge are kept');
  assert.equal(marathonState(word).beaten.twins, 100, 'with the score that beat it');
  assert.equal(marathonPlay(word, { id: 'gone', target: 1 }, 5), null, 'a challenge outside the catalogue counts for nothing');
  for (const c of CHALLENGES) if (c.id !== 'twins') s = marathonPlay(word, c, c.target); // the rest in one play each
  assert.equal(s.done, 'complete');
  assert.equal(s.tier, 'gold');
  assert.equal(s.plays, 33);
  assert.equal(marathonState(word), null);
  assert.equal(word.marathons.best.tier, 'gold');
  assert.equal(word.marathons.runs, 1);
  // a long second run never runs out: it completes with the ribbon, and the best stays
  startMarathon(word);
  for (let i = 0; i < 120; i++) s = marathonPlay(word, CHALLENGE_BY_ID.twins, 0);
  assert.equal(s.done, null);
  assert.equal(s.plays, 120);
  for (const c of CHALLENGES) s = marathonPlay(word, c, c.target);
  assert.equal(s.done, 'complete');
  assert.equal(s.tier, 'completed');
  assert.equal(s.plays, 151);
  assert.equal(word.marathons.runs, 2);
  assert.equal(word.marathons.best.tier, 'gold');
  assert.equal(word.marathons.last.tier, 'completed');
  // a run whose one challenge left was dropped from the catalogue settles as complete, with its tier
  startMarathon(word);
  word.marathon.plays = 40;
  for (const c of CHALLENGES) word.marathon.beaten[c.id] = c.target;
  word.marathon.beaten.rotor = undefined; // never beaten; no longer listed
  assert.equal(settleMarathon({ challenges: {} }), null, 'no marathon: nothing to settle');
  const settled = settleMarathon(word);
  assert.equal(settled.tier, 'gold');
  assert.equal(settled.plays, 40);
  assert.equal(marathonState(word), null);
  assert.equal(word.marathons.last.tier, 'gold');
  startMarathon(word);
  assert.equal(settleMarathon(word), null, 'a run with challenges left stays open');
  // a run given up ends without a tier
  assert.equal(endMarathon(word).tier, null);
  assert.equal(word.marathons.runs, 4);
  assert.equal(endMarathon(word), null);
  // the ribbon ranks below a bronze; a faster run of the same tier replaces the best
  const w2 = { marathons: { runs: 0, best: { tier: 'bronze', plays: 140 } } };
  startMarathon(w2);
  w2.marathon.plays = 160;
  for (const c of CHALLENGES) s = marathonPlay(w2, c, c.target);
  assert.equal(s.tier, 'completed');
  assert.equal(w2.marathons.best.tier, 'bronze');
  startMarathon(w2);
  w2.marathon.plays = 100;
  for (const c of CHALLENGES) s = marathonPlay(w2, c, c.target);
  assert.equal(s.tier, 'bronze');
  assert.equal(w2.marathons.best.plays, 131);
});

test('the challenge bot keeps to each challenge\'s rules', () => {
  const play = (id, seed = 3) => botPlayChallenge(challengeState(typeof id === 'string' ? CHALLENGE_BY_ID[id] : id, seed, seed), dict, seed, { noise: 0 });
  const dip = play({ id: 'dip', size: 5, rules: { moves: ['draw'] } }); // the engine rules outlive the challenges that used them
  assert.ok(dip.log.every((l) => l.startsWith('lock') || l.startsWith('draw')), dip.log.join(' | '));
  assert.ok(dip.log.some((l) => l.startsWith('draw')), 'it draws');
  const belt = play('conveyor');
  assert.ok(belt.log.every((l) => l.startsWith('lock') || l.includes('"slide"')), belt.log.join(' | '));
  assert.equal(belt.perkPts, 0, 'a rule twist has no bonus of its own');
  const field = play('open-field');
  assert.ok(Number.isInteger(field.perkPts) && field.perkPts >= 5, `Open Field pays on fresh tiles: ${field.perkPts}`);
  const rotor = play({ id: 'rotor', size: 5, rules: { moves: [], rotor: true } }); // the block turn stays in the engine after the challenge went
  assert.ok(rotor.log.every((l) => l.startsWith('lock') || l.startsWith('rotate')), rotor.log.join(' | '));
  assert.ok(rotor.score > 0);
  const eight = play({ id: 'eight', size: 5, rules: { turns: 8, freeMoves: true } });
  assert.ok(eight.turnsUsed <= 8 && eight.words.length <= 8);
  const mirror = play('mirror');
  assert.ok(mirror.words.length > 0);
  const three = play('pick-of-three');
  assert.ok(three.log.every((l) => !l.startsWith('draw ')), 'every draw is a pick of three');
  const still = play('what-you-see');
  assert.ok(still.log.every((l) => !l.startsWith('draw')));
  for (const c of CHALLENGES) {
    const r = play(c.id, 11);
    assert.ok(r.score >= 0 && r.turnsUsed <= turnLimit(challengeState(c, 11, 11)), c.id);
  }
});
