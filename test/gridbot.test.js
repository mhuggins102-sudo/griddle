// GridBot: the daily bot's engine half (js/wordbot.js): twist-aware play from a ready state, the recorded
// steps and their compact form, the replay, and botDaily's stored record. Days are pinned to the word list
// shipped (DICT_VERSION): a new list may move a word's rank and change a line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDictionary, dealLetters, createWordState, finalScore, isCommonWord, DICT_VERSION } from '../js/words.js';
import { dailySpec, applyDailyTwist, monthPlan, dailyKey } from '../js/daily.js';
import {
  botPlay, botPlayState, botDaily, replayBot, compactSteps, expandSteps, wordAllowed, DAILY_WORD_RANK_CAP,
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
const DIAGONAL_DAY = '2026-12-18'; // 5x5 Diagonal Dividend
const PREMIUM_DAY = '2026-11-20'; // 5x5 Premium Squares: the twist-blind line replayed under the twist scores more
const PLAIN_DAY = '2026-12-02'; // 5x5, no twist
const SIX_DAY = '2026-12-22'; // 6x6 Diagonal Dividend
assert.equal(dailySpec(DIAGONAL_DAY).twist, 'diagonal');
assert.equal(dailySpec(PREMIUM_DAY).twist, 'premium-squares');
assert.equal(dailySpec(PLAIN_DAY).twist, null);
assert.equal(dailySpec(SIX_DAY).size, 6);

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
  const rec = botDaily(DIAGONAL_DAY, dict);
  assert.equal(rec.line, 'twist');
  const steps = expandSteps(rec.steps);
  assert.deepEqual(compactSteps(steps), rec.steps);
  assert.equal(steps.length, rec.steps.length);
  for (const c of rec.steps) {
    assert.ok(['L', 'S', 'W', 'N'].includes(c[0]));
    if (c[0] === 'L') assert.equal(c.length, 5);
    if (c[0] === 'S') assert.equal(c.length, 10);
    if (c[0] === 'W') assert.equal(c.length, 11);
    if (c[0] === 'N') assert.equal(c.length, 10);
  }
  // the live steps compact to the stored ones, and expand to themselves bar a lock's extras (not stored)
  const live = botPlayState(twistedStart(DIAGONAL_DAY), dict, { rankCap: DAILY_WORD_RANK_CAP });
  assert.deepEqual(compactSteps(live.steps), rec.steps);
  const stripped = live.steps.map((s) => (s.t === 'lock' ? { t: s.t, w: s.w, cells: s.cells, pts: s.pts, score: s.score } : s));
  assert.deepEqual(expandSteps(compactSteps(live.steps)), stripped);
  // the replay: one state a step, the end state scores the record, and the steps come back scored as played, extras found again
  const { states, steps: replayed } = replayBot(twistedStart(DIAGONAL_DAY), rec.steps, dict);
  assert.equal(states.length, steps.length + 1);
  assert.equal(states[0].turns, 0);
  const end = states[states.length - 1];
  assert.equal(finalScore(end), rec.score);
  assert.equal(end.score, rec.banked);
  assert.equal(end.perkPoints, rec.perkPoints);
  assert.deepEqual(replayed, live.steps);
  for (let i = 0; i < replayed.length; i++) assert.equal(finalScore(states[i + 1]), replayed[i].score);
  // a lock that is not on the board throws
  const bad = rec.steps.map((c) => (c[0] === 'L' ? ['L', 'QZXJ', c[2], c[3], c[4]] : c));
  assert.throws(() => replayBot(twistedStart(DIAGONAL_DAY), bad, dict), /QZXJ/);
  // expanded steps replay the same as compact ones
  assert.deepEqual(replayBot(twistedStart(DIAGONAL_DAY), steps, dict).steps, replayed);
});

test('botDaily: the record, deterministic; a plain day plays the one line', () => {
  const a = botDaily(DIAGONAL_DAY, dict);
  const b = botDaily(DIAGONAL_DAY, dict);
  assert.deepEqual(a, b);
  assert.equal(a.v, 1);
  assert.equal(a.dict, DICT_VERSION);
  assert.equal(a.key, DIAGONAL_DAY);
  assert.equal(a.size, 5);
  assert.equal(a.twist, 'diagonal');
  assert.ok(['twist', 'plain'].includes(a.line));
  assert.ok(a.score > 0 && a.banked > 0 && a.perkPoints > 0);
  assert.ok(a.score >= a.banked);
  assert.equal(expandSteps(a.steps).at(-1).score, a.score);
  assert.deepEqual(Object.keys(a), ['v', 'dict', 'key', 'size', 'twist', 'score', 'banked', 'perkPoints', 'line', 'steps']);
  // the twist-aware line stands when it is at least as good: here it is the line
  const aware = botPlayState(twistedStart(DIAGONAL_DAY), dict, { rankCap: DAILY_WORD_RANK_CAP });
  assert.equal(a.score, aware.score);
  // a day without a twist: the only line, called 'twist' (the line that saw the board as dealt), twist null, no twist points
  const p = botDaily(PLAIN_DAY, dict);
  assert.equal(p.twist, null);
  assert.equal(p.line, 'twist');
  assert.equal(p.perkPoints, 0);
  assert.equal(p.size, 5);
  const plain = botPlayState(plainStart(PLAIN_DAY), dict, { rankCap: DAILY_WORD_RANK_CAP });
  assert.equal(p.score, plain.score);
  assert.deepEqual(p.steps, compactSteps(plain.steps));
  assert.ok(JSON.stringify(p).length < 2000, 'a few hundred bytes a day');
});

test('botDaily keeps the twist-blind line when it scores more under the twist, re-scored by the replay', () => {
  const rec = botDaily(PREMIUM_DAY, dict);
  assert.equal(rec.twist, 'premium-squares');
  assert.equal(rec.line, 'plain');
  const aware = botPlayState(twistedStart(PREMIUM_DAY), dict, { rankCap: DAILY_WORD_RANK_CAP });
  assert.ok(rec.score > aware.score, `${rec.score} > ${aware.score}`);
  // the stored line is the plain play, its scores the twisted board's
  const blind = botPlayState(plainStart(PREMIUM_DAY), dict, { rankCap: DAILY_WORD_RANK_CAP });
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
