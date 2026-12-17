import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, queueResult, bestReachedBySize, bestPerkScore, localBests, listRows, seedReached, defaultIdentity, NAME_MAX, boardKey, pruneCache, CACHE_MAX, bestTwistScore, bestTwistScores } from '../js/leaderboard.js';
import { dailyKey, shiftDay } from '../js/daily.js';

test('cleanName trims, collapses spaces, strips control characters and caps the length', () => {
  assert.equal(cleanName('  Mia   Huggins '), 'Mia Huggins');
  assert.equal(cleanName('a\u0000b\tc'), 'abc'); // control characters, tabs included, are dropped (the server does the same)
  assert.equal(cleanName(''), null);
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName(null), null);
  assert.equal(cleanName('x'.repeat(40)).length, NAME_MAX);
  assert.equal(cleanName('abcdefghijklmno  pq'), 'abcdefghijklmno'); // the cut falls on a space, which is trimmed again
  // invisible characters go, every kind of space becomes one space
  assert.equal(cleanName('\u200b'), null);
  assert.equal(cleanName('A\u200dB\u0085C\u00adD\ufeff'), 'ABCD');
  assert.equal(cleanName('a\u00a0\u3000b\u2028c'), 'a b c');
  assert.equal(cleanName('\u202e evil'), 'evil');
  // the cut counts characters, not UTF-16 units: no half emoji at the end
  assert.equal(cleanName('😀'.repeat(20)), '😀'.repeat(NAME_MAX));
  assert.equal(cleanName('abcdefghijklmno😀x'), 'abcdefghijklmno😀');
});

test('seedReached brings the per-size counters up to what the history proves, and no further', () => {
  assert.equal(seedReached(undefined), false);
  const word = { bestReached5: 3, history: [{ mode: 'levels', size: 5, level: 6, passed: true }, { mode: 'levels', size: 6, level: 2, passed: false }] };
  assert.equal(seedReached(word), true);
  assert.deepEqual([word.bestReached5, word.bestReached6], [7, 2]);
  assert.equal(seedReached(word), false);
  const ahead = { bestReached5: 9, bestReached6: 0, history: [{ mode: 'levels', size: 5, level: 2, passed: false }] };
  assert.equal(seedReached(ahead), false);
  assert.equal(ahead.bestReached5, 9);
});

test('an old global top level is never attributed to a size', () => {
  // a veteran 5x5 player whose last run was a 6x6 loss: the old 12 is not given to 6x6 (or to 5x5)
  const old = { bestReached: 12, bestLevel: 11, best6: 50, history: [{ mode: 'levels', size: 6, level: 1, passed: false }] };
  assert.equal(seedReached(old), true);
  assert.deepEqual(bestReachedBySize(old), { 5: 0, 6: 1 });
  assert.deepEqual(localBests(old).filter((b) => b.kind === 'level'), [], 'the levels reached never leave the device');
  assert.deepEqual(defaultIdentity(), { playerId: null, name: null, status: 'unasked', pending: [], removals: [], rename: null });
});

test('localBests lists what the stats know, per size', () => {
  assert.deepEqual(localBests(undefined), []);
  assert.deepEqual(localBests({ best: 0 }), [{ size: 5, kind: 'score', perks: false, value: 0 }]);
  assert.deepEqual(localBests({ best: 140, best6: 210, bestReached5: 3, history: [{ mode: 'levels', size: 6, level: 2, passed: true }] }), [
    { size: 5, kind: 'score', perks: false, value: 140 },
    { size: 6, kind: 'score', perks: false, value: 210 },
  ]);
});

test('runs with perk cards have level boards of their own and post no score; a twisted daily grid scores on the Twist board', () => {
  const word = {
    best: 100, bestPerks5: 150, bestReached5: 2, bestReachedPerks6: 4,
    history: [
      { mode: 'levels', size: 5, level: 3, passed: false, perks: true, score: 170 }, // beats the stored perk best, and reaches level 3 with cards
      { mode: 'levels', size: 5, level: 7, passed: true, score: 90 }, // a plain run: level 8 reached, no perk figure moves
      { mode: 'levels', size: 6, level: 1, passed: false, perks: true, score: 60 },
    ],
  };
  assert.deepEqual(bestReachedBySize(word), { 5: 8, 6: 0 });
  assert.deepEqual(bestReachedBySize(word, true), { 5: 3, 6: 4 });
  word.history.push({ mode: 'levels', size: 5, level: 12, passed: true, relics: true, score: 300 }); // a Relics run climbs neither ladder
  assert.deepEqual(bestReachedBySize(word), { 5: 8, 6: 0 });
  assert.deepEqual(bestReachedBySize(word, true), { 5: 3, 6: 4 });
  word.history.pop();
  assert.equal(bestPerkScore(word, 5), 170);
  assert.equal(bestPerkScore(word, 6), 60);
  assert.equal(bestPerkScore({ best: 500 }, 5), null); // a plain best is not a perk best
  assert.equal(bestPerkScore({ bestPerks6: 0 }, 6), 0);
  assert.equal(bestTwistScore(word, 5), null, 'a perk score is not a twist score');
  word.history.push({ mode: 'daily', size: 6, score: 130, twist: 'heavy', daily: '2026-12-16' }, { mode: 'daily', size: 6, score: 90, daily: '2026-12-13' }, { mode: 'free', size: 6, score: 140, twist: 'heavy' }, { mode: 'levels', size: 5, level: 2, score: 300, twist: 'long-haul' }, { mode: 'daily', size: 6, score: 500, twist: 'heavy', daily: '2026-12-11', reopened: true }); // a twisted day, a plain one, a Free Play board, a level with a twist (an older build's run: never a twist best) and a day played again after a reset (its first score is on the board)
  word.history.push({ mode: 'free', size: 5, score: 200, twist: 'sticker', shared: true }); // a board from a link: in the stats, never on a board
  word.twistBests = { '5:long-haul': 75, '5:sticker': 50, '6:heavy': 120, '5:nonesuch': 999 }; // the stored bests: beaten by the history's Heavy Hitters board, above its Long Haul one; a twist the catalogue lacks is not posted
  assert.deepEqual(bestTwistScores(word), { '5:long-haul': 75, '5:sticker': 50, '6:heavy': 140 });
  assert.equal(bestTwistScore(word, 6), 140);
  assert.equal(bestTwistScore(word, 5), 75);
  assert.equal(bestTwistScore({ bestTwist5: 80, history: [] }, 5), 80, 'the older figure, with no twist named, still counts for the size');
  assert.deepEqual(localBests(word), [
    { size: 5, kind: 'score', perks: false, value: 100 },
    { size: 5, kind: 'score', perks: true, twist: 'long-haul', value: 75 },
    { size: 5, kind: 'score', perks: true, twist: 'sticker', value: 50 },
    { size: 6, kind: 'score', perks: true, twist: 'heavy', value: 140 },
  ]);
  // seeding brings both ladders up
  assert.equal(seedReached(word), true);
  assert.deepEqual([word.bestReached5, word.bestReachedPerks5, word.bestReachedPerks6], [8, 3, 4]);
  assert.equal(seedReached(word), false);
});

test('queueResult keeps one entry per board, the Twist board per twist, the perk level boards apart, and reads old entries as plain', () => {
  const pending = [{ size: 5, kind: 'score', value: 40 }]; // from before the perk boards: a plain entry
  assert.equal(queueResult(pending, { size: 5, kind: 'score', value: 30 }), false); // lower: nothing
  assert.equal(queueResult(pending, { size: 5, kind: 'score', perks: true, value: 30 }), false, 'a Twist score names its twist or goes nowhere');
  assert.equal(queueResult(pending, { size: 5, kind: 'score', perks: true, twist: 'nonesuch', value: 30 }), false);
  assert.equal(queueResult(pending, { size: 5, kind: 'score', perks: true, twist: 'heavy', value: 30 }), true); // another board
  assert.equal(queueResult(pending, { size: 5, kind: 'score', perks: true, twist: 'sticker', value: 20 }), true); // and another: each twist its own
  assert.equal(queueResult(pending, { size: 5, kind: 'score', perks: true, twist: 'heavy', value: 25 }), false); // lower on its twist
  assert.equal(queueResult(pending, { size: 5, kind: 'score', perks: true, twist: 'heavy', value: 45 }), true); // higher: replaces
  assert.equal(queueResult(pending, { size: 5, kind: 'score', value: 55 }), true); // higher: replaces the plain one
  assert.deepEqual(pending, [
    { size: 5, kind: 'score', perks: false, value: 55 },
    { size: 5, kind: 'score', perks: true, twist: 'heavy', value: 45 },
    { size: 5, kind: 'score', perks: true, twist: 'sticker', value: 20 },
  ]);
  assert.equal(queueResult(pending, { size: 5, kind: 'level', perks: true, twist: 'heavy', value: 2 }), true); // a level board knows no twist
  assert.equal(queueResult(pending, { size: 5, kind: 'level', perks: true, value: 2 }), false);
  assert.deepEqual(pending[3], { size: 5, kind: 'level', perks: true, value: 2 });
  assert.equal(queueResult(pending, null), false);
  assert.equal(queueResult(pending, { size: 5, kind: 'level', value: -1 }), false);
  assert.equal(pending.length, 4);
});

test('the daily grid has an outbox entry per day and a local best of its own', () => {
  const today = dailyKey();
  const yday = shiftDay(today, -1);
  const pending = [];
  assert.equal(queueResult(pending, { kind: 'daily', day: today, size: 6, value: 120 }), true);
  assert.equal(queueResult(pending, { kind: 'daily', day: today, size: 6, value: 100 }), false); // lower: nothing
  assert.equal(queueResult(pending, { kind: 'daily', day: today, size: 6, value: 130 }), true); // higher: replaces
  assert.equal(queueResult(pending, { kind: 'daily', day: yday, size: 5, value: 90 }), true); // another day
  assert.equal(queueResult(pending, { kind: 'daily', day: 'today', size: 5, value: 90 }), false); // not a day
  assert.equal(queueResult(pending, { size: 6, kind: 'score', value: 130 }), true); // the plain board is separate
  assert.deepEqual(pending, [
    { kind: 'daily', day: today, size: 6, value: 130 },
    { kind: 'daily', day: yday, size: 5, value: 90 },
    { size: 6, kind: 'score', perks: false, value: 130 },
  ]);
  assert.deepEqual(localBests({ best6: 130, daily: { day: today, size: 6, score: 130 } }), [
    { size: 6, kind: 'score', perks: false, value: 130 },
    { kind: 'daily', day: today, size: 6, value: 130 },
  ]);
  assert.deepEqual(localBests({ daily: { day: today, size: 6, score: null, abandoned: true } }), []); // a grid given up posts nothing
  assert.deepEqual(localBests({ dailies: { '2020-01-01': { size: 5, score: 50 } } }), []); // a day before the first grid is not offered
  assert.deepEqual(localBests({ dailies: { '2026-11-16': { size: 5, score: 50 } } }), [{ kind: 'daily', day: '2026-11-16', size: 5, value: 50 }]); // an archive day posts to its board
});

test('listRows puts a gap before a player row that sits outside the top 10', () => {
  const top = Array.from({ length: 10 }, (_, i) => ({ rank: i + 1, name: `p${i + 1}`, value: 100 - i, me: false }));
  assert.deepEqual(listRows(top), top);
  const mine = { rank: 37, name: 'me', value: 12, me: true };
  const rows = listRows([...top, mine]);
  assert.equal(rows.length, 12);
  assert.deepEqual(rows[10], { gap: true });
  assert.deepEqual(rows[11], mine);
  // eleventh place straight after tenth: no gap
  const rows11 = listRows([...top, { rank: 11, name: 'me', value: 12, me: true }]);
  assert.equal(rows11.length, 11);
  assert.deepEqual(listRows([]), []);
  assert.deepEqual(listRows(null), []);
});

test('boardKey names a board by day for the daily grid and by kind, size and perks otherwise (and by twist on the Twist board); an outbox entry keys the same way', () => {
  assert.equal(boardKey({ kind: 'daily', day: '2026-11-29' }), 'daily:2026-11-29');
  assert.equal(boardKey({ kind: 'score', size: 6, perks: true }), 'score:6:perks', 'the Twist board across every twist');
  assert.equal(boardKey({ kind: 'score', size: 6, perks: true, twist: 'long-haul' }), 'score:6:perks:long-haul', 'one twist\'s board');
  assert.equal(boardKey({ kind: 'score', size: 6, perks: false, twist: 'long-haul' }), 'score:6:plain', 'Base knows no twist');
  assert.equal(boardKey({ kind: 'level', size: 6, perks: true, twist: 'long-haul' }), 'level:6:perks');
  assert.equal(boardKey({ kind: 'level', size: 5 }), 'level:5:plain');
  assert.equal(boardKey({ kind: 'score', size: 5, perks: false, value: 120 }), boardKey({ kind: 'score', size: 5 }));
  assert.equal(boardKey({ kind: 'daily', day: '2026-11-20', size: 5, value: 90 }), 'daily:2026-11-20');
});

test('pruneCache keeps the newest boards and drops the rest', () => {
  const cache = {};
  for (let i = 0; i < CACHE_MAX + 3; i++) cache[`score:${i}:plain`] = { rows: [], at: 1000 + i, player: null };
  pruneCache(cache);
  assert.equal(Object.keys(cache).length, CACHE_MAX);
  assert.equal(cache['score:0:plain'], undefined);
  assert.equal(cache['score:2:plain'], undefined);
  assert.ok(cache[`score:${CACHE_MAX + 2}:plain`]);
  const small = { a: { rows: [], at: 1 } };
  assert.equal(pruneCache(small, 2), small);
  assert.deepEqual(Object.keys(small), ['a']);
  assert.deepEqual(pruneCache(null), null);
});
