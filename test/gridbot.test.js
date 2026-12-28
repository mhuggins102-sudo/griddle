// GridBot: the daily bot's engine half (js/wordbot.js): twist-aware play from a ready state, the recorded
// steps and their compact form, the replay, and botDaily's stored record. Days are pinned to the word list
// shipped (DICT_VERSION): a new list may move a word's rank and change a line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDictionary, dealLetters, createWordState, findWords, lockWord, finalScore, isCommonWord, bagTotal, LETTERS, WILD, MAX_WILDS, WILD_COST, DICT_VERSION } from '../js/words.js';
import { dailySpec, applyDailyTwist, monthPlan, dailyKey } from '../js/daily.js';
import {
  botPlay, botPlayState, botDaily, replayBot, compactSteps, expandSteps, wordAllowed, drawExpectation, DAILY_WORD_RANK_CAP, BOT_RECORD_VERSION,
} from '../js/wordbot.js';

const dictText = readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8');
const dict = parseDictionary(dictText);

/** A day's board with its twist laid (a plain day comes back plain), fresh each call. */
function twistedStart(key) {
  const spec = dailySpec(key);
  const { board, bag } = dealLetters(spec.seed, spec.size);
  return applyDailyTwist(createWordState(board, bag, spec.drawSeed), spec);
}
const plainStart = (key) => {
  const spec = dailySpec(key);
  const { board, bag } = dealLetters(spec.seed, spec.size);
  return createWordState(board, bag, spec.drawSeed);
};

// Pinned days (see the month plan): a 5x5 with a scoring twist, a 5x5 where the blind line wins, a plain 5x5, a 6x6.
const DIAGONAL_DAY = '2026-12-18'; // 5x5 Diagonal Dividend: GridBot's blind line goes wild and wins under the twist
const PREMIUM_DAY = '2026-11-20'; // 5x5 Premium Squares: the twist-blind line replayed under the twist scores more
const PLAIN_DAY = '2026-12-02'; // 5x5, no twist
const SIX_DAY = '2026-12-22'; // 6x6 Diagonal Dividend: GridBot draws once
const WILD_DAY = '2026-11-29'; // 5x5 Long Haul: the twist-aware line stands, and goes wild
assert.equal(dailySpec(DIAGONAL_DAY).twist, 'diagonal');
assert.equal(dailySpec(PREMIUM_DAY).twist, 'premium-squares');
assert.equal(dailySpec(PLAIN_DAY).twist, null);
assert.equal(dailySpec(SIX_DAY).size, 6);
assert.equal(dailySpec(WILD_DAY).twist, 'long-haul');
/** GridBot's options: the daily vocabulary, draws and wilds on (what botDaily plays with). */
const GRIDBOT = { rankCap: DAILY_WORD_RANK_CAP, draws: true, wilds: true };

test('botPlay on a plain 5x5 board plays the same line as before GridBot (seed 123), and carries steps', () => {
  const { board, bag } = dealLetters(123, 5);
  const r = botPlay(board, bag, dict);
  assert.equal(r.score, 209);
  assert.equal(r.banked, 163);
  assert.equal(r.locked, 25);
  assert.equal(r.turnsUsed, 19);
  assert.deepEqual(r.words, [
    { word: 'FAKEY', score: 30 }, { word: 'TENTH', score: 23 }, { word: 'BONY', score: 14 }, { word: 'RAMP', score: 13 }, { word: 'HABU', score: 14 },
    { word: 'ROPY', score: 14 }, { word: 'PHOTO', score: 25 }, { word: 'HAED', score: 13 }, { word: 'FOP', score: 8 }, { word: 'TIE', score: 3 }, { word: 'AAH', score: 6 },
  ]);
  assert.deepEqual(r.log, ['move slide', 'lock FAKEY 30', 'move nudge', 'lock TENTH 23', 'lock BONY 14', 'move nudge', 'lock RAMP 13', 'move slide', 'lock HABU 14', 'move swap', 'lock ROPY 14', 'move nudge', 'move slide', 'lock PHOTO 25', 'lock HAED 13', 'lock FOP 8', 'lock TIE 3', 'move nudge', 'lock AAH 6']);
  // the same play through botPlayState on the same start state, plus the step record
  const s = botPlayState(createWordState(board, bag, 0), dict);
  assert.deepEqual({ ...r, log: undefined }, { ...s, log: undefined });
  assert.equal(r.perkPoints, 0);
  assert.equal(r.steps.length, r.log.length);
  assert.deepEqual(r.steps.filter((x) => x.t === 'lock').map((x) => x.w), r.words.map((w) => w.word));
  for (const x of r.steps) {
    if (x.t === 'lock') assert.deepEqual(x.extras, [], 'no twist, no extras');
    else assert.ok(x.setup && x.setupPts > 0 && typeof x.twoMoves === 'boolean', JSON.stringify(x));
  }
  assert.ok(r.steps.some((x) => x.t !== 'lock' && x.instead), 'a move chosen over an immediate lock names the word it passed over');
  assert.ok(r.words.some((w) => dict.get(w.word) >= DAILY_WORD_RANK_CAP), 'the goal bot, uncapped, plays past the daily cap (so the cap has teeth)');
  // draws and wilds are opt-in: off by default, and off is the same as unasked
  assert.ok(r.steps.every((x) => x.t !== 'draw' && x.t !== 'wild'), 'the goal bot never draws or goes wild');
  assert.deepEqual(botPlayState(createWordState(board, bag, 0), dict, { draws: false, wilds: false }), s);
});

test('botPlayState on a twisted day is deterministic, records every step, and the last step carries the final score', () => {
  const a = botPlayState(twistedStart(DIAGONAL_DAY), dict, { rankCap: DAILY_WORD_RANK_CAP });
  const b = botPlayState(twistedStart(DIAGONAL_DAY), dict, { rankCap: DAILY_WORD_RANK_CAP });
  assert.deepEqual(a, b);
  assert.ok(a.steps.length > 0);
  assert.equal(a.steps[a.steps.length - 1].score, a.score);
  assert.equal(a.steps.length, a.turnsUsed, 'one step a turn: no wilds');
  const locks = a.steps.filter((s) => s.t === 'lock');
  assert.equal(locks.reduce((n, s) => n + s.pts, 0), a.banked, 'the locks bank the points');
  assert.deepEqual(locks.map((s) => ({ word: s.w, score: s.pts })), a.words);
  let last = 0;
  for (const s of a.steps) {
    if (s.t === 'lock') assert.ok(s.score >= last, 'a lock never lowers the score');
    last = s.score;
  }
  // the perk record stays with the play: the twist's points are counted, and the diagonal words carry them
  assert.ok(a.perkPoints > 0, 'twist points scored');
  const withExtras = locks.filter((s) => s.extras.length);
  assert.ok(withExtras.length > 0, 'some lock carries the twist as extras');
  for (const s of withExtras) assert.deepEqual(s.extras, [{ card: 'diagonal', pts: 5 }]);
  assert.equal(withExtras.length * 5, a.perkPoints);
  // and a twist-blind play of the same letters is a different line
  const blind = botPlayState(plainStart(DIAGONAL_DAY), dict, { rankCap: DAILY_WORD_RANK_CAP });
  assert.equal(blind.perkPoints, 0);
  assert.notDeepEqual(blind.words, a.words);
});

test('wordAllowed: the common tier, and under a rank cap only the most common words; the daily bot never locks past the cap', () => {
  const tiny = parseDictionary('CAT\nDOG\nZAX\n');
  assert.deepEqual(['CAT', 'DOG', 'ZAX'].map((w) => tiny.get(w)), [0, 1, 2]);
  for (const w of ['CAT', 'DOG', 'ZAX']) assert.ok(wordAllowed(tiny, w), `${w} with no cap`);
  assert.equal(wordAllowed(tiny, 'CAT', 2), true);
  assert.equal(wordAllowed(tiny, 'DOG', 2), true);
  assert.equal(wordAllowed(tiny, 'ZAX', 2), false);
  assert.equal(wordAllowed(tiny, 'EMU', 2), false, 'not a word');
  const rare = parseDictionary('CAT\n#rare\nZAX\n');
  assert.equal(wordAllowed(rare, 'ZAX'), false, 'the rare tier is never allowed');
  assert.equal(wordAllowed(rare, 'ZAX', 100), false);
  assert.equal(wordAllowed(rare, 'CAT', 1), true);
  assert.equal(DAILY_WORD_RANK_CAP, 8000);
  assert.ok(DAILY_WORD_RANK_CAP < dict.common, 'the cap is tighter than the common tier');
  for (const key of [DIAGONAL_DAY, PLAIN_DAY]) {
    const r = botPlayState(twistedStart(key), dict, { rankCap: DAILY_WORD_RANK_CAP });
    assert.ok(r.words.length > 0);
    for (const s of r.steps) if (s.t === 'lock') assert.ok(isCommonWord(dict, s.w) && dict.get(s.w) < DAILY_WORD_RANK_CAP, `${key}: ${s.w} has rank ${dict.get(s.w)}`);
  }
});

test('compactSteps/expandSteps round trip, and replayBot on the twisted start reproduces the record', () => {
  const rec = botDaily(WILD_DAY, dict);
  assert.equal(rec.line, 'twist');
  const steps = expandSteps(rec.steps);
  assert.deepEqual(compactSteps(steps), rec.steps);
  assert.equal(steps.length, rec.steps.length);
  for (const c of rec.steps) {
    assert.ok(['L', 'S', 'W', 'N', 'D', 'X'].includes(c[0]));
    if (c[0] === 'L') assert.equal(c.length, 5);
    if (c[0] === 'S') assert.equal(c.length, 10);
    if (c[0] === 'W') assert.equal(c.length, 11);
    if (c[0] === 'N') assert.equal(c.length, 10);
    if (c[0] === 'D') assert.equal(c.length, 10);
    if (c[0] === 'X') assert.equal(c.length, 9);
  }
  assert.ok(rec.steps.some((c) => c[0] === 'X'), 'the day GridBot goes wild on');
  // the live steps compact to the stored ones, and expand to themselves bar a lock's extras and a draw's letters (not stored)
  const live = botPlayState(twistedStart(WILD_DAY), dict, GRIDBOT);
  assert.deepEqual(compactSteps(live.steps), rec.steps);
  const stripped = live.steps.map((s) => {
    if (s.t === 'lock') return { t: s.t, w: s.w, cells: s.cells, pts: s.pts, score: s.score };
    if (s.t === 'draw') return { ...s, drawn: undefined, tossed: undefined };
    return s;
  });
  assert.deepEqual(expandSteps(compactSteps(live.steps)).map((s) => (s.t === 'draw' ? { ...s, drawn: undefined, tossed: undefined } : s)), stripped);
  // the replay: one state a step, the end state scores the record, and the steps come back scored as played, extras found again
  const { states, steps: replayed } = replayBot(twistedStart(WILD_DAY), rec.steps, dict);
  assert.equal(states.length, steps.length + 1);
  assert.equal(states[0].turns, 0);
  const end = states[states.length - 1];
  assert.equal(finalScore(end), rec.score);
  assert.equal(end.score, rec.banked);
  assert.equal(end.perkPoints, rec.perkPoints);
  assert.deepEqual(replayed, live.steps);
  for (let i = 0; i < replayed.length; i++) assert.equal(finalScore(states[i + 1]), replayed[i].score);
  // the wild step spends two turns and leaves the tile wild
  const wi = replayed.findIndex((s) => s.t === 'wild');
  assert.ok(wi >= 0);
  assert.equal(states[wi + 1].turns, states[wi].turns + WILD_COST);
  assert.equal(states[wi + 1].wilds, 1);
  assert.equal(states[wi + 1].board[replayed[wi].m.r * 5 + replayed[wi].m.c], WILD);
  assert.equal(live.turnsUsed, live.steps.length + 1, 'one step a turn but the wild, which takes two');
  // a lock that is not on the board throws
  const bad = rec.steps.map((c) => (c[0] === 'L' ? ['L', 'QZXJ', c[2], c[3], c[4]] : c));
  assert.throws(() => replayBot(twistedStart(WILD_DAY), bad, dict), /QZXJ/);
  // expanded steps replay the same as compact ones
  assert.deepEqual(replayBot(twistedStart(WILD_DAY), steps, dict).steps, replayed);
});

test('botDaily: the record, deterministic; a plain day plays the one line', () => {
  const a = botDaily(WILD_DAY, dict);
  const b = botDaily(WILD_DAY, dict);
  assert.deepEqual(a, b);
  assert.equal(a.v, BOT_RECORD_VERSION);
  assert.equal(a.dict, DICT_VERSION);
  assert.equal(a.key, WILD_DAY);
  assert.equal(a.size, 5);
  assert.equal(a.twist, 'long-haul');
  assert.ok(['twist', 'plain'].includes(a.line));
  assert.ok(a.score > 0 && a.banked > 0 && a.perkPoints > 0);
  assert.ok(a.score >= a.banked);
  assert.equal(expandSteps(a.steps).at(-1).score, a.score);
  assert.deepEqual(Object.keys(a), ['v', 'dict', 'key', 'size', 'twist', 'score', 'banked', 'perkPoints', 'line', 'steps']);
  // the twist-aware line stands when it is at least as good: here it is the line
  const aware = botPlayState(twistedStart(WILD_DAY), dict, GRIDBOT);
  assert.equal(a.score, aware.score);
  assert.deepEqual(a.steps, compactSteps(aware.steps));
  // a day without a twist: the only line, called 'twist' (the line that saw the board as dealt), twist null, no twist points
  const p = botDaily(PLAIN_DAY, dict);
  assert.equal(p.twist, null);
  assert.equal(p.line, 'twist');
  assert.equal(p.perkPoints, 0);
  assert.equal(p.size, 5);
  const plain = botPlayState(plainStart(PLAIN_DAY), dict, GRIDBOT);
  assert.equal(p.score, plain.score);
  assert.deepEqual(p.steps, compactSteps(plain.steps));
  assert.ok(JSON.stringify(p).length < 2000, 'a few hundred bytes a day');
  // the Diagonal day: the blind line goes wild, and replayed under the twist beats the aware line
  const d = botDaily(DIAGONAL_DAY, dict);
  assert.equal(d.line, 'plain');
  assert.ok(d.steps.some((c) => c[0] === 'X'));
  assert.ok(d.score > botPlayState(twistedStart(DIAGONAL_DAY), dict, GRIDBOT).score);
  const blind = botPlayState(plainStart(DIAGONAL_DAY), dict, GRIDBOT);
  assert.deepEqual(d.steps, compactSteps(replayBot(twistedStart(DIAGONAL_DAY), blind.steps, dict).steps));
});

test('botDaily keeps the twist-blind line when it scores more under the twist, re-scored by the replay', () => {
  const rec = botDaily(PREMIUM_DAY, dict);
  assert.equal(rec.twist, 'premium-squares');
  assert.equal(rec.line, 'plain');
  const aware = botPlayState(twistedStart(PREMIUM_DAY), dict, GRIDBOT);
  assert.ok(rec.score > aware.score, `${rec.score} > ${aware.score}`);
  // the stored line is the plain play, its scores the twisted board's
  const blind = botPlayState(plainStart(PREMIUM_DAY), dict, GRIDBOT);
  const { states, steps } = replayBot(twistedStart(PREMIUM_DAY), blind.steps, dict);
  assert.deepEqual(compactSteps(steps), rec.steps);
  assert.deepEqual(steps.map((s) => s.t), blind.steps.map((s) => s.t));
  const end = states.at(-1);
  assert.equal(finalScore(end), rec.score);
  assert.equal(end.score, rec.banked);
  assert.equal(end.perkPoints, rec.perkPoints);
  assert.ok(rec.perkPoints > 0, 'the squares paid the blind line too');
  assert.ok(rec.banked > blind.banked, 'the same words bank more under the twist');
  assert.ok(steps.some((s) => s.t === 'lock' && s.extras.length && s.pts > blind.steps.find((b) => b.t === 'lock' && b.w === s.w).pts), 'a lock step carries the twist points');
  assert.ok(steps.every((s, i) => s.score >= blind.steps[i].score), 'every step scores at least what it did blind');
  // the replayed record stands on its own: the same end from the stored steps
  const again = replayBot(twistedStart(PREMIUM_DAY), rec.steps, dict);
  assert.equal(finalScore(again.states.at(-1)), rec.score);
  assert.deepEqual(again.steps, steps);
});

/** The bot's value of a lock as the engine has it: the word's points plus 4 for each tile it locks afresh. */
const lockValue = (state, cand) => cand.score + cand.cells.filter((c) => !state.locked.includes(c)).length * 4;

/** The expected value of a draw on a cell the long way: bestLockable (through findWords) of the board with every letter of the bag in turn. */
function bruteDrawExpectation(state, cell, rankCap = null) {
  const own = state.board[cell];
  const total = bagTotal(state.bag) - (state.bag[own] || 0); // a draw never returns the tile's own letter
  let sum = 0;
  for (const ch of LETTERS) {
    const n = state.bag[ch];
    if (!n || ch === own) continue;
    const probe = { ...state, board: state.board.slice() };
    probe.board[cell] = ch;
    let best = 0;
    for (const c of findWords(probe, dict)) if (c.lockable && wordAllowed(dict, c.word, rankCap)) best = Math.max(best, lockValue(probe, c));
    sum += n * best;
  }
  return sum / total;
}

test('draws: a draw is chosen when its expected value is clearly best, valued over the bag and recorded with what it drew', () => {
  // P?TS wants a vowel, the bag holds only vowels (PATS, PETS, PITS, POTS, PUTS all count), the rest of the board spells nothing worth more
  const board = ('PXTSC' + 'GKMLR' + 'QCSGK' + 'RMLQC' + 'KGRSM').split('');
  const start = createWordState(board, { A: 5, E: 5, I: 5, O: 5, U: 5 }, 7);
  assert.equal(findWords(start, dict).filter((c) => c.lockable).length, 0, 'nothing to lock as dealt');
  // the expectation is the brute force's, on every unlocked cell, with and without the daily cap
  for (let cell = 0; cell < 25; cell++) {
    assert.ok(Math.abs(drawExpectation(start, dict, cell) - bruteDrawExpectation(start, cell)) < 1e-9, `cell ${cell}`);
    assert.ok(Math.abs(drawExpectation(start, dict, cell, DAILY_WORD_RANK_CAP) - bruteDrawExpectation(start, cell, DAILY_WORD_RANK_CAP)) < 1e-9, `cell ${cell} capped`);
  }
  const e = drawExpectation(start, dict, 1);
  assert.equal(e, 27, 'P?TS: 3+1+1+1 letters, +5 for four letters, +4 a fresh tile, for every vowel');
  assert.equal(drawExpectation({ ...start, bag: {} }, dict, 1), 0, 'an empty bag draws nothing');
  // the tile's own letter is left out of the odds: an A on the cell draws from E, I, O and U alone
  const onA = { ...start, board: start.board.slice() };
  onA.board[1] = 'A';
  assert.ok(Math.abs(drawExpectation(onA, dict, 1) - bruteDrawExpectation(onA, 1)) < 1e-9);
  assert.equal(drawExpectation({ ...onA, bag: { A: 5 } }, dict, 1), 0, 'a bag of the tile\'s own letter alone draws nothing');
  assert.equal(drawExpectation({ ...onA, bag: { A: 5, E: 1 } }, dict, 1), drawExpectation({ ...onA, bag: { E: 1 } }, dict, 1), 'the As weigh nothing');
  const r = botPlayState(start, dict, { draws: true });
  const first = r.steps[0];
  assert.equal(first.t, 'draw');
  assert.deepEqual(first.m, { type: 'draw', r: 0, c: 1 });
  assert.equal(typeof first.expected, 'number');
  assert.equal(first.expected, 27);
  assert.equal(first.tossed, 'X');
  assert.ok('AEIOU'.includes(first.drawn), first.drawn);
  assert.equal(first.setup, `P${first.drawn}TS`, 'the word the outcome left available');
  assert.equal(first.setupPts, 11);
  assert.equal(first.instead, null);
  assert.equal(first.twoMoves, false);
  assert.equal(r.steps[1].t, 'lock');
  assert.equal(r.steps[1].w, first.setup);
  // the same draw off: no draw step at all, and a lower score here
  const off = botPlayState(start, dict);
  assert.ok(off.steps.every((x) => x.t !== 'draw'));
  assert.ok(r.score > off.score);
  // the replay finds the letters again from the state the draw leaves
  const { states, steps } = replayBot(start, compactSteps(r.steps), dict);
  assert.deepEqual(steps, r.steps);
  assert.deepEqual(states[1].lastDraw, { cell: 1, drawn: first.drawn, tossed: 'X' });
  assert.equal(states[1].turns, 1, 'a draw costs one turn');
  // a draw never beats a lock of at least its value: with PATS on the board the bot locks it rather than draw again
  const dealt = { ...start, board: start.board.slice() };
  dealt.board[1] = 'A';
  assert.equal(botPlayState(dealt, dict, { draws: true }).steps[0].t, 'lock');
});

test('wilds: a wild on a locked tile is chosen when the word it enables clearly outweighs its two turns', () => {
  // CAT locked across the middle row; column 2 reads K J T Z Z, so a wild on the T makes JAZZ (0+8+10+10, +5) while the best move makes KIT
  const board = ('QKKQK' + 'QKJKQ' + 'CATKQ' + 'QKZKQ' + 'KQZQK').split('');
  let start = createWordState(board, { E: 3 }, 1);
  start = lockWord(start, findWords(start, dict).find((c) => c.word === 'CAT'));
  assert.equal(start.turns, 1);
  assert.equal(findWords(start, dict).filter((c) => c.lockable).length, 0, 'nothing to lock once CAT is');
  const r = botPlayState(start, dict, { wilds: true });
  const first = r.steps[0];
  assert.deepEqual(first, { t: 'wild', m: { type: 'wild', r: 2, c: 2 }, score: first.score, setup: 'JAZZ', setupPts: 33, instead: null, insteadPts: 0, twoMoves: false });
  assert.equal(r.steps[1].t, 'lock');
  assert.equal(r.steps[1].w, 'JAZZ');
  assert.equal(r.steps[1].pts, 33);
  assert.equal(r.steps.filter((x) => x.t === 'wild').length, 1, `${MAX_WILDS} wild a board`);
  assert.equal(r.turnsUsed - start.turns, r.steps.length + WILD_COST - 1, 'the wild spends two turns, every other step one');
  // the replay: two turns spent, the tile wild, the word found through it
  const { states, steps } = replayBot(start, compactSteps(r.steps), dict);
  assert.deepEqual(steps, r.steps);
  assert.equal(states[1].turns, start.turns + WILD_COST);
  assert.equal(states[1].wilds, 1);
  assert.equal(states[1].board[12], WILD);
  assert.equal(states[2].words.at(-1).word, 'JAZZ');
  // wilds off: never a wild step
  assert.ok(botPlayState(start, dict).steps.every((x) => x.t !== 'wild'));
  assert.ok(botPlayState(start, dict, { draws: true }).steps.every((x) => x.t !== 'wild'));
  // with draws on too the wild still comes first (the bag's three Es set up nothing so good)
  assert.equal(botPlayState(start, dict, { draws: true, wilds: true }).steps[0].t, 'wild');
});

test('botDaily plays with draws and wilds on: deterministic, replayable on the pinned days, within the cap; a real draw replays with its letters', () => {
  for (const key of [DIAGONAL_DAY, PREMIUM_DAY, SIX_DAY, WILD_DAY]) {
    const rec = botDaily(key, dict);
    assert.deepEqual(botDaily(key, dict), rec, key);
    assert.deepEqual(Object.keys(rec), ['v', 'dict', 'key', 'size', 'twist', 'score', 'banked', 'perkPoints', 'line', 'steps']);
    const { states, steps } = replayBot(twistedStart(key), rec.steps, dict);
    const end = states.at(-1);
    assert.equal(finalScore(end), rec.score, `${key}: the replay scores the record`);
    assert.equal(end.score, rec.banked, key);
    assert.equal(end.perkPoints || 0, rec.perkPoints, key);
    assert.equal(steps.at(-1).score, rec.score, key);
    for (const c of rec.steps) if (c[0] === 'L') assert.ok(isCommonWord(dict, c[1]) && dict.get(c[1]) < DAILY_WORD_RANK_CAP, `${key}: ${c[1]} has rank ${dict.get(c[1])}`);
    assert.ok(end.wilds <= MAX_WILDS);
    // the draw-free engine, for comparison, never draws or goes wild
    const old = botDaily(key, dict, { draws: false, wilds: false });
    assert.ok(old.steps.every((c) => c[0] !== 'D' && c[0] !== 'X'), key);
    assert.ok(rec.score >= old.score, `${key}: ${rec.score} >= ${old.score}`);
  }
  // the 6x6 day draws once: the step comes back from the replay with the letters it drew and tossed
  const six = botDaily(SIX_DAY, dict);
  assert.equal(six.size, 6);
  const di = six.steps.findIndex((c) => c[0] === 'D');
  assert.ok(di >= 0, 'GridBot draws on the 6x6 day');
  assert.equal(six.steps[di].length, 10);
  assert.equal(typeof six.steps[di][9], 'number');
  const { states, steps } = replayBot(twistedStart(SIX_DAY), six.steps, dict);
  const draw = steps[di];
  assert.equal(draw.t, 'draw');
  assert.equal(draw.expected, six.steps[di][9]);
  assert.ok(/^[A-Z]$/.test(draw.drawn) && /^[A-Z]$/.test(draw.tossed), JSON.stringify(draw));
  assert.deepEqual(states[di + 1].lastDraw, { cell: draw.m.r * 6 + draw.m.c, drawn: draw.drawn, tossed: draw.tossed });
  assert.equal(states[di + 1].turns, states[di].turns + 1);
  assert.deepEqual(draw, botPlayState(twistedStart(SIX_DAY), dict, GRIDBOT).steps[di], 'the live step carries the same letters');
  // the daily twist touches neither the bag nor the draw seed, so a blind line's draws come out the same under the twist
  const spec = dailySpec(SIX_DAY);
  assert.deepEqual(twistedStart(SIX_DAY).bag, plainStart(SIX_DAY).bag);
  assert.equal(twistedStart(SIX_DAY).rngState, spec.drawSeed >>> 0);
  assert.equal(plainStart(SIX_DAY).rngState, spec.drawSeed >>> 0);
  // and the new engine beats the draw-free one on the wild day and the diagonal day
  for (const key of [WILD_DAY, DIAGONAL_DAY]) assert.ok(botDaily(key, dict).score > botDaily(key, dict, { draws: false, wilds: false }).score, key);
});

test('compact steps for a draw (D) and a wild (X) round trip; an unknown tag throws', () => {
  const steps = [
    { t: 'draw', m: { type: 'draw', r: 1, c: 2 }, score: 40, setup: 'ZEAL', setupPts: 18, instead: 'TOE', insteadPts: 3, twoMoves: false, expected: 12.3, drawn: 'E', tossed: 'Q' },
    { t: 'wild', m: { type: 'wild', r: 4, c: 0 }, score: 55, setup: 'QUIZ', setupPts: 17, instead: null, insteadPts: 0, twoMoves: false },
    { t: 'draw', m: { type: 'draw', r: 0, c: 0 }, score: 0, setup: null, setupPts: 0, instead: null, insteadPts: 0, twoMoves: false, expected: 0.4 },
  ];
  const compact = compactSteps(steps);
  assert.deepEqual(compact, [
    ['D', 1, 2, 40, 'ZEAL', 18, 'TOE', 3, 0, 12.3],
    ['X', 4, 0, 55, 'QUIZ', 17, null, 0, 0],
    ['D', 0, 0, 0, null, 0, null, 0, 0, 0.4],
  ]);
  const back = expandSteps(compact);
  const { drawn, tossed, ...stored } = steps[0]; // the letters are not stored
  assert.deepEqual(back[0], stored);
  assert.deepEqual(back[1], steps[1]);
  assert.deepEqual(back[2], steps[2]);
  assert.deepEqual(compactSteps(back), compact);
  assert.throws(() => expandSteps([['Q', 1, 2]]), /unknown compact bot step Q/);
  assert.throws(() => compactSteps([{ t: 'boggle', m: {} }]), /unknown bot step boggle/);
});

test('the month plan has twisted and plain days of both sizes for the bot (sanity of the pinned days)', () => {
  const plan = { ...monthPlan('2026-11'), ...monthPlan('2026-12') };
  assert.ok(Object.values(plan).some((d) => d.size === 6 && d.twist) && Object.values(plan).some((d) => d.size === 5 && !d.twist));
  assert.ok(dailyKey() >= '2026-11-15');
});

test('the worker answers a daily job with botDaily and a board job with botPlay, and reports an error', async () => {
  const posted = [];
  globalThis.self = { postMessage: (m) => posted.push(m) };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, text: async () => dictText });
  try {
    await import('../js/wordbot-worker.js');
    await globalThis.self.onmessage({ data: { id: 1, daily: PLAIN_DAY } });
    await globalThis.self.onmessage({ data: { id: 2, ...dealLetters(123, 5) } });
    await globalThis.self.onmessage({ data: { id: 3, board: null, bag: null } });
  } finally {
    globalThis.fetch = realFetch;
    delete globalThis.self;
  }
  assert.equal(posted.length, 3);
  assert.deepEqual(posted[0], { id: 1, result: botDaily(PLAIN_DAY, dict) });
  assert.equal(posted[1].id, 2);
  assert.equal(posted[1].result.score, 209);
  assert.deepEqual(posted[1].result.words.map((w) => w.word), ['FAKEY', 'TENTH', 'BONY', 'RAMP', 'HABU', 'ROPY', 'PHOTO', 'HAED', 'FOP', 'TIE', 'AAH']);
  assert.equal(posted[2].id, 3);
  assert.ok(typeof posted[2].error === 'string' && posted[2].error.length > 0);
});

test('timing: botDaily on a 5x5 and a 6x6 day (logged; a loose bound only)', (t) => {
  const time = (key) => {
    const t0 = performance.now();
    const r = botDaily(key, dict);
    return { ms: Math.round(performance.now() - t0), size: r.size, twist: r.twist, line: r.line, score: r.score, steps: r.steps.length };
  };
  const five = time(DIAGONAL_DAY);
  const six = time(SIX_DAY);
  t.diagnostic(`botDaily ${DIAGONAL_DAY} 5x5 ${five.twist} ${five.ms} ms (${five.line} ${five.score}, ${five.steps} steps); ${SIX_DAY} 6x6 ${six.twist} ${six.ms} ms (${six.line} ${six.score}, ${six.steps} steps)`);
  assert.equal(six.size, 6);
  assert.ok(five.ms < 20000 && six.ms < 60000);
});
