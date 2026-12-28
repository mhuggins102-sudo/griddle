import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CELLS, idx } from '../js/engine.js';
import {
  dealLetters, createWordState, applyWordAction, findWords, lockWord, scoreWord, nudgeLetter, wordLines, parseDictionary,
  bagTotal, LETTER_COUNTS, WILD, wordShareLine, slideMoves, isPluralPair, findWordAt, coverageBonus, finalScore, shortfallPenalty, WORD_TURNS, sameWordInflected,
  fullCoverTurnBonus, isBoardFull, projectedScore, turnLimit, TURNS_BY_SIZE, isCommonWord, drawableCount, validateWordAction,
} from '../js/words.js';

const dict = parseDictionary(readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8'));

function boardFrom(rows) {
  return rows.join('').split('');
}

test('dictionary: the whole of ENABLE (3 to 6 letters) plus modern words, the common tier first, rarities accepted but rare', () => {
  assert.ok(dict.size > 28000 && dict.size < 31000, String(dict.size));
  for (const w of dict.keys()) assert.ok(w.length >= 3 && w.length <= 6 && /^[A-Z]+$/.test(w));
  assert.ok(dict.has('CAT') && dict.has('QUIZ') && dict.has('TONE') && dict.has('LETTER'));
  assert.ok(dict.has('VAPE') && dict.has('SELFIE') && dict.has('EMOJI'), 'modern words');
  assert.ok(dict.has('ENMESH') && dict.has('EPEE') && dict.has('ABMHOS'), 'every ENABLE word is accepted');
  assert.ok(!dict.has('AA') && !dict.has('LETTERS'));
  assert.ok(dict.common > 19000 && dict.common < 23000, String(dict.common));
  assert.ok(isCommonWord(dict, 'CAT') && isCommonWord(dict, 'SELFIE') && !isCommonWord(dict, 'ABMHOS') && !isCommonWord(dict, 'ENMESH'), 'the common tier is the everyday list');
  assert.ok(dict.get('THE') < dict.get('CAT') && dict.get('CAT') < dict.get('QUIZ') && dict.get('QUIZ') < dict.get('ENMESH'), 'ranked by everyday frequency, rare words after');
  assert.equal(isCommonWord(dict, 'NOTAWORD'), false);
});

test('a "#rare" line splits the tiers; without one every word is common', () => {
  const two = parseDictionary('CAT\nDOG>DOG\n#rare\nZAX\n# a comment\nQOPH\n');
  assert.equal(two.size, 4);
  assert.equal(two.common, 2);
  assert.ok(isCommonWord(two, 'DOG') && !isCommonWord(two, 'ZAX') && !isCommonWord(two, 'QOPH'));
  const one = parseDictionary('CAT\nZAX\n');
  assert.equal(one.common, 2);
  assert.ok(isCommonWord(one, 'ZAX'));
});

test('deal: 25 letters plus a 73-tile bag, Scrabble distribution, deterministic; 6x6 deals 36 and leaves 62', () => {
  const { board, bag } = dealLetters(1);
  assert.equal(board.length, CELLS);
  assert.equal(bagTotal(bag), 98 - CELLS);
  const counts = {};
  for (const ch of board) counts[ch] = (counts[ch] || 0) + 1;
  for (const [ch, n] of Object.entries(LETTER_COUNTS)) assert.equal((counts[ch] || 0) + bag[ch], n, ch);
  assert.deepEqual(dealLetters(1), { board, bag });
  const six = dealLetters(1, 6);
  assert.equal(six.board.length, 36);
  assert.equal(bagTotal(six.bag), 62);
  assert.deepEqual(six.board.slice(0, 25), board, 'the first 25 letters of a 6x6 deal are the 5x5 deal of the same seed');
});

test('word lines: 5 rows, 5 columns, 10 diagonals of length 3 to 5', () => {
  const lines = wordLines();
  assert.equal(lines.length, 20);
  const lens = lines.slice(10).map((l) => l.length).sort().join('');
  assert.equal(lens, '3333444455');
  assert.deepEqual(lines[10], [idx(2, 0), idx(3, 1), idx(4, 2)]);
  assert.deepEqual(lines[12], [0, 6, 12, 18, 24]);
  assert.deepEqual(lines[17], [4, 8, 12, 16, 20]);
});

test('findWords reads forward and backward on rows, columns and diagonals, scores like Scrabble with length bonus', () => {
  const board = boardFrom(['CATXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']);
  const s = createWordState(board, {});
  const words = findWords(s, dict);
  const cat = words.find((w) => w.word === 'CAT');
  assert.ok(cat);
  assert.deepEqual(cat.cells, [0, 1, 2]);
  assert.equal(cat.score, 3 + 1 + 1);
  // backward: TAC is not a word, but reversed lines are tried: put "TAC" and expect CAT read backwards
  const back = createWordState(boardFrom(['TACXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']), {});
  const catBack = findWords(back, dict).find((w) => w.word === 'CAT');
  assert.ok(catBack);
  assert.deepEqual(catBack.cells, [2, 1, 0]);
  // column and diagonal
  const col = createWordState(boardFrom(['QXXXX', 'UXXXX', 'IXXXX', 'ZXXXX', 'XXXXX']), {});
  const quiz = findWords(col, dict).find((w) => w.word === 'QUIZ');
  assert.ok(quiz);
  assert.deepEqual(quiz.cells, [0, 5, 10, 15]);
  assert.equal(quiz.score, 10 + 1 + 1 + 10 + 5);
  const diag = createWordState(boardFrom(['XXXXT', 'XXXOX', 'XXNXX', 'XEXXX', 'XXXXX']), {});
  const tone = findWords(diag, dict).find((w) => w.word === 'TONE');
  assert.ok(tone, 'anti-diagonal word');
  assert.deepEqual(tone.cells, [4, 8, 12, 16]);
  const full = createWordState(boardFrom(['HOUSE', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']), {});
  const house = findWords(full, dict).find((w) => w.word === 'HOUSE');
  assert.equal(house.score, 4 + 1 + 1 + 1 + 1 + 15);
  // substrings count too: USE inside HOUSE
  assert.ok(findWords(full, dict).find((w) => w.word === 'USE'));
});

test('swap: orthogonal neighbours only, unless the Corner Cutter card is in play, which adds the corner neighbours', () => {
  const s0 = createWordState(boardFrom(['ABCDE', 'FGHIJ', 'KLMNO', 'PQRST', 'UVWXY']), { A: 1 }, 5);
  assert.equal(applyWordAction(s0, { type: 'swap', r: 1, c: 1, r2: 1, c2: 2 }).board[idx(1, 1)], 'H');
  assert.throws(() => applyWordAction(s0, { type: 'swap', r: 0, c: 0, r2: 1, c2: 1 }), /orthogonal/);
  const withDiag = { ...s0, perk: { diagonalSwap: true } };
  const d1 = applyWordAction(withDiag, { type: 'swap', r: 0, c: 0, r2: 1, c2: 1 });
  assert.equal(d1.board[idx(0, 0)], 'G');
  assert.equal(d1.board[idx(1, 1)], 'A');
  assert.equal(d1.turns, 1, 'a diagonal swap is a turn like any other');
  assert.equal(applyWordAction(withDiag, { type: 'swap', r: 2, c: 2, r2: 1, c2: 3 }).board[idx(1, 3)], 'M', 'up and to the right too');
  assert.equal(applyWordAction(withDiag, { type: 'swap', r: 1, c: 1, r2: 1, c2: 2 }).board[idx(1, 1)], 'H', 'orthogonal swaps still work');
  for (const bad of [
    { type: 'swap', r: 0, c: 0, r2: 2, c2: 2 }, // two steps along the diagonal
    { type: 'swap', r: 0, c: 0, r2: 1, c2: 2 }, // a knight's move
    { type: 'swap', r: 0, c: 0, r2: 0, c2: 2 },
  ]) assert.throws(() => applyWordAction(withDiag, bad), /neighbours/, JSON.stringify(bad));
  assert.throws(() => applyWordAction({ ...s0, perk: { diagonalSwap: false } }, { type: 'swap', r: 0, c: 0, r2: 1, c2: 1 }), /orthogonal/);
  assert.throws(() => applyWordAction({ ...withDiag, locked: [6] }, { type: 'swap', r: 0, c: 0, r2: 1, c2: 1 }), /Locked/, 'a locked corner neighbour stays put');
});

test('locking: tiles stop moving, same cells cannot be locked twice, nudge turns a locked tile wild', () => {
  const board = boardFrom(['CATXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']);
  let s = createWordState(board, { A: 1, B: 1 }, 5);
  const cat = findWords(s, dict).find((w) => w.word === 'CAT');
  s = lockWord(s, cat);
  assert.equal(s.score, 5);
  assert.equal(s.turns, 1, 'locking costs a turn');
  assert.deepEqual(s.locked, [0, 1, 2]);
  // locked tiles stay put; the other tiles in the line slide around them
  const slid = applyWordAction(s, { type: 'slide', axis: 'row', index: 0, dir: 1 });
  assert.deepEqual(slid.board.slice(0, 5), ['C', 'A', 'T', 'X', 'X']);
  assert.deepEqual(slideMoves(s, { type: 'slide', axis: 'row', index: 0, dir: 1 }), [{ from: 3, to: 4, wrap: false }, { from: 4, to: 3, wrap: true }]);
  const col = applyWordAction(s, { type: 'slide', axis: 'col', index: 1, dir: 1 });
  assert.equal(col.board[1], 'A', 'locked A stays');
  assert.throws(() => applyWordAction(s, { type: 'swap', r: 0, c: 2, r2: 0, c2: 3 }), /Locked/);
  // a locked tile can be drawn over: it stays locked, only its letter changes
  const drawn = applyWordAction(s, { type: 'draw', r: 0, c: 0 });
  assert.ok(drawn.locked.includes(0));
  assert.ok(drawn.board[0] === 'A' || drawn.board[0] === 'B', 'drawn from the bag');
  assert.equal(drawn.words.length, 1, 'the locked word stays banked');
  const ok = applyWordAction(s, { type: 'slide', axis: 'row', index: 1, dir: 1 });
  assert.equal(ok.turns, 2);
  // the same word cannot be locked again
  const again = findWords(s, dict).find((w) => w.word === 'CAT');
  assert.equal(again.lockable, false);
  assert.match(again.reason, /already locked/);
  assert.throws(() => lockWord(s, again));
  // nudging a locked tile changes its letter normally for one turn; making it wild costs two
  const nudged = applyWordAction(s, { type: 'nudge', r: 0, c: 1, delta: 1 });
  assert.equal(nudged.board[1], 'B');
  assert.equal(nudged.turns, s.turns + 1);
  assert.ok(nudged.locked.includes(1));
  const wild = applyWordAction(s, { type: 'wild', r: 0, c: 1 });
  assert.equal(wild.board[1], WILD);
  assert.equal(wild.turns, s.turns + 2);
  assert.equal(wild.locked.length, 3);
  assert.equal(wild.words.length, 1);
  assert.throws(() => applyWordAction(s, { type: 'wild', r: 0, c: 3 }), /locked/);
  assert.throws(() => applyWordAction(wild, { type: 'wild', r: 0, c: 1 }), /already wild/);
  assert.equal(wild.wilds, 1);
  assert.throws(() => applyWordAction(wild, { type: 'wild', r: 0, c: 0 }), /one wild per board/); // one per board
  assert.doesNotThrow(() => applyWordAction({ ...s, wilds: undefined }, { type: 'wild', r: 0, c: 1 })); // an old save without the counter
  const found = findWords(wild, dict);
  assert.ok(found.find((w) => w.word === 'COT'), 'wild reads as any letter');
  assert.equal(found.find((w) => w.word === 'COT').score, 3 + 0 + 1, 'wild scores 0');
  // a new word that reuses locked tiles plus a fresh one is lockable (but not the same word twice)
  const cross = createWordState(boardFrom(['CATXX', 'AXXXX', 'RXXXX', 'XXXXX', 'XXXXX']), {});
  let c = lockWord(cross, findWords(cross, dict).find((w) => w.word === 'CAT'));
  const down = findWords(c, dict).find((w) => w.word === 'CAR');
  assert.ok(down.lockable);
  c = lockWord(c, down);
  assert.equal(c.score, 10);
  assert.deepEqual(c.locked.slice().sort((a, b) => a - b), [0, 1, 2, 5, 10]);
});

test('nudge wraps Z to A and A to Z; draw keeps the bag size and never returns the tossed letter that turn', () => {
  assert.equal(nudgeLetter('Z', 1), 'A');
  assert.equal(nudgeLetter('A', -1), 'Z');
  assert.equal(nudgeLetter('M', 1), 'N');
  const board = new Array(CELLS).fill('Q');
  const bag = { A: 3, E: 2 };
  for (let seed = 0; seed < 200; seed++) {
    const s = createWordState(board, bag, seed);
    const n = applyWordAction(s, { type: 'draw', r: 1, c: 1 });
    assert.notEqual(n.board[idx(1, 1)], 'Q');
    assert.equal(bagTotal(n.bag), 5);
    assert.equal(n.bag.Q, 1);
    assert.equal(n.turns, 1);
  }
});

test('a draw never returns the letter it replaces: the match goes back and another is drawn, evenly; a bag of that letter alone refuses', () => {
  const board = new Array(CELLS).fill('Q');
  board[0] = 'Z';
  const counts = { A: 0, B: 0, Q: 0 };
  for (let seed = 0; seed < 3000; seed++) {
    const s = createWordState(board, { A: 2, B: 2, Q: 4 }, seed);
    const n = applyWordAction(s, { type: 'draw', r: 1, c: 1 });
    counts[n.board[idx(1, 1)]]++;
    assert.equal(bagTotal(n.bag), 8, 'the bag keeps its size');
    assert.equal(n.bag.Q, 5, 'the Q drawn went back, and the tile\'s Q joined it');
    assert.equal(n.lastDraw.tossed, 'Q');
  }
  assert.equal(counts.Q, 0, 'never the same letter');
  assert.ok(counts.A > 1300 && counts.B > 1300, `even over the other letters: ${JSON.stringify(counts)}`);
  // the tile's own letter does not count as drawable; another tile can still draw
  assert.equal(drawableCount({ A: 2, B: 2, Q: 4 }, 'Q'), 4);
  assert.equal(drawableCount({ A: 2, B: 2, Q: 4 }, 'Z'), 8);
  assert.equal(drawableCount({ Q: 4 }, 'Q'), 0);
  const only = createWordState(board, { Q: 3 }, 1);
  assert.throws(() => applyWordAction(only, { type: 'draw', r: 1, c: 1 }), /Only Qs are left in the bag/);
  assert.throws(() => validateWordAction(only, { type: 'draw', r: 1, c: 1 }), /Only Qs/);
  assert.equal(applyWordAction(only, { type: 'draw', r: 0, c: 0 }).board[0], 'Q', 'the Z may draw a Q');
  assert.throws(() => applyWordAction(createWordState(board, {}, 1), { type: 'draw', r: 1, c: 1 }), /Bag is empty/);
  // a draw whose letter differs from the tile's comes out as before the rule (the seed's first letter), so earlier boards replay as they did
  const open = createWordState(board, { A: 3, E: 2 }, 17);
  assert.equal(applyWordAction(open, { type: 'draw', r: 2, c: 2 }).rngState, applyWordAction({ ...open, board: open.board.map((ch, i) => (i === idx(2, 2) ? 'Z' : ch)) }, { type: 'draw', r: 2, c: 2 }).rngState, 'one draw from the generator when the first letter differs');
});

test('scoreWord and share line', () => {
  assert.equal(scoreWord(['Q', 'U', 'I', 'Z', WILD], [0, 1, 2, 3]), 10 + 1 + 1 + 10 + 5);
  assert.equal(wordShareLine(14, [{ word: 'CAT', score: 5 }, { word: 'TONE', score: 9 }]), 'GridLock 14 (CAT 5, TONE 9)');
  assert.equal(wordShareLine(0, []), 'GridLock 0 (no words)');
});

test('a dealt board usually has a few words available', () => {
  let total = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const { board, bag } = dealLetters(seed);
    total += findWords(createWordState(board, bag), dict).length;
  }
  assert.ok(total > 0);
});

test('slide around locked tiles: the tile before a locked last tile wraps; a fully locked line refuses', () => {
  const board = boardFrom(['ABCDE', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']);
  let s = createWordState(board, {});
  s.locked = [4];
  const right = applyWordAction(s, { type: 'slide', axis: 'row', index: 0, dir: 1 });
  assert.deepEqual(right.board.slice(0, 5), ['D', 'A', 'B', 'C', 'E']);
  const left = applyWordAction(s, { type: 'slide', axis: 'row', index: 0, dir: -1 });
  assert.deepEqual(left.board.slice(0, 5), ['B', 'C', 'D', 'A', 'E']);
  s.locked = [1, 3];
  const mid = applyWordAction(s, { type: 'slide', axis: 'row', index: 0, dir: 1 });
  assert.deepEqual(mid.board.slice(0, 5), ['E', 'B', 'A', 'D', 'C']);
  s.locked = [0, 1, 2, 3];
  assert.throws(() => applyWordAction(s, { type: 'slide', axis: 'row', index: 0, dir: 1 }), /Nothing/);
});

test('a locked word cannot be extended with an ending on the same tiles, but a different word may contain it', () => {
  assert.ok(isPluralPair('DOOR', 'DOORS'), 'the helper still exists');
  assert.deepEqual(dict.lemma.get('DOORS'), ['DOOR']);
  assert.ok(sameWordInflected('DOOR', 'DOORS', dict) && sameWordInflected('PLAYED', 'PLAY', dict) && sameWordInflected('FASTER', 'FAST', dict));
  assert.deepEqual(dict.lemma.get('VAPES'), ['VAPE'], 'modern words carry their own lemmas');
  assert.ok(sameWordInflected('VAPE', 'VAPES', dict) && sameWordInflected('VAPING', 'VAPE', dict) && sameWordInflected('EMOJIS', 'EMOJI', dict));
  assert.ok(!sameWordInflected('CAR', 'CARS', parseDictionary('CAR\nCARS')), 'nothing is guessed from spelling without a lemma');
  assert.ok(!sameWordInflected('LIVE', 'LIVER', dict) && !sameWordInflected('MAT', 'MATTER', dict) && !sameWordInflected('NUMB', 'NUMBER', dict) && !sameWordInflected('TOKE', 'TOKEN', dict), 'a headword in its own right is not an ending of a shorter word');
  assert.ok(sameWordInflected('LIVE', 'LIVES', dict) && sameWordInflected('LOCK', 'LOCKED', dict) && sameWordInflected('WORK', 'WORKS', dict), 'plain forms still are');
  assert.ok(!sameWordInflected('PLAY', 'PLAYER', dict) && !sameWordInflected('CAR', 'CARROT', dict) && !sameWordInflected('HER', 'HERRING', dict), 'derived and containing words are different words');
  const board = boardFrom(['DOORS', 'XXXXX', 'DOORS', 'XXXXX', 'XXXXX']);
  let s = createWordState(board, {});
  s = lockWord(s, findWords(s, dict).find((w) => w.word === 'DOOR' && w.cells[0] === 0));
  const same = findWords(s, dict).find((w) => w.word === 'DOORS' && w.cells[0] === 0);
  assert.equal(same.lockable, false, 'DOORS over the locked DOOR is refused');
  assert.match(same.reason, /another form of/);
  const elsewhere = findWords(s, dict).find((w) => w.word === 'DOORS' && w.cells[0] === 10);
  assert.ok(elsewhere.lockable, 'DOORS on other tiles is a fresh play');
  s = lockWord(s, elsewhere);
  const again = findWords(s, dict).find((w) => w.word === 'DOOR' && w.cells[0] === 0);
  assert.equal(again.lockable, false);
  assert.match(again.reason, /already locked/);
  // CAR then CARROT on the same tiles is allowed on a 6x6 board: a different word
  const six = createWordState('CARROTXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX'.split(''), {});
  let t = lockWord(six, findWords(six, dict).find((w) => w.word === 'CAR' && w.cells[0] === 0));
  const carrot = findWords(t, dict).find((w) => w.word === 'CARROT');
  assert.ok(carrot.lockable, 'CARROT may be built over CAR');
  t = lockWord(t, carrot);
  assert.equal(t.words.length, 2);
});

test('a wild resolves to the most common word that fits', () => {
  const small = parseDictionary('COT\nCAT\nCUT');
  assert.deepEqual([...small.keys()], ['COT', 'CAT', 'CUT']);
  const s = createWordState(boardFrom(['C*TXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']), {});
  assert.equal(findWordAt(s, small, 0, 2).word, 'COT', 'first in the list wins');
  const real = createWordState(boardFrom(['C*TXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']), {});
  const picked = findWordAt(real, dict, 0, 2).word;
  const best = ['CAT', 'COT', 'CUT'].sort((a, b) => dict.get(a) - dict.get(b))[0];
  assert.equal(picked, best, 'the shipped list picks its most common C?T');
});

test('findWordAt: first and last tap define the word, in either direction', () => {
  const board = boardFrom(['XTACX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']);
  const s = createWordState(board, {});
  const cat = findWordAt(s, dict, 3, 1);
  assert.equal(cat.word, 'CAT');
  assert.deepEqual(cat.cells, [3, 2, 1]);
  assert.ok(cat.lockable);
  assert.match(findWordAt(s, dict, 1, 3).error, /not in the word list/);
  assert.match(findWordAt(s, dict, 1, 2).error, /at least 3/);
  assert.match(findWordAt(s, dict, 0, 7).error, /row, column or diagonal/);
  assert.match(findWordAt(s, dict, 0, 0).error, /first and last/);
});

test('coverage ladder: the tiles past the 19th squared, +36 for all 25, nothing below 20; no penalties', () => {
  // the tiles past the 19th, squared
  assert.equal(coverageBonus(25), 36);
  assert.equal(coverageBonus(24), 25);
  assert.equal(coverageBonus(23), 16);
  assert.equal(coverageBonus(22), 9);
  assert.equal(coverageBonus(21), 4);
  assert.equal(coverageBonus(20), 1);
  assert.equal(coverageBonus(19), 0);
  assert.equal(shortfallPenalty(21), 0);
  assert.equal(shortfallPenalty(0), 0);
  const s = createWordState(new Array(CELLS).fill('A'), {});
  s.score = 30;
  s.locked = new Array(24).fill(0).map((_, i) => i);
  s.turns = WORD_TURNS;
  assert.equal(finalScore(s), 55); // 30 + 25 for 24 tiles
  s.locked = new Array(25).fill(0).map((_, i) => i);
  assert.equal(finalScore(s), 66); // 30 + 36 for all 25
  assert.ok(isBoardFull(s));
  // all 25 locked with turns to spare: +10 per unused turn
  s.turns = 14;
  assert.equal(fullCoverTurnBonus(s), 60);
  assert.equal(finalScore(s), 126); // 30 + 36 + 60
  s.locked = new Array(24).fill(0).map((_, i) => i);
  assert.equal(fullCoverTurnBonus(s), 0, 'only a full board earns the turn bonus');
  s.locked = new Array(3).fill(0).map((_, i) => i);
  assert.equal(projectedScore(s), 30, 'few tiles: just the word points');
  assert.equal(finalScore(s), 30);
});

test('turn limit: no action or lock once 20 turns are used; wild needs two turns', () => {
  const s = createWordState(boardFrom(['CATXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']), {});
  s.turns = WORD_TURNS;
  assert.throws(() => applyWordAction(s, { type: 'slide', axis: 'row', index: 1, dir: 1 }), /No turns/);
  assert.throws(() => lockWord(s, findWords(s, dict).find((w) => w.word === 'CAT')), /No turns/);
  const t = createWordState(boardFrom(['CATXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']), {});
  t.locked = [0, 1, 2];
  t.turns = WORD_TURNS - 1;
  assert.throws(() => applyWordAction(t, { type: 'wild', r: 0, c: 0 }), /2 turns/);
  assert.equal(applyWordAction(t, { type: 'nudge', r: 0, c: 0, delta: 1 }).turns, WORD_TURNS);
});

test('6x6: geometry, 25 turns, 6-letter words score +30, the coverage ladder runs from the 29th tile', () => {
  assert.equal(wordLines(6).length, 26, '6 rows, 6 columns, 7 diagonals each way');
  assert.deepEqual(wordLines(6)[15], [0, 7, 14, 21, 28, 35], 'the main diagonal');
  assert.equal(wordLines(6).filter((l) => l.length === 6).length, 14);
  const rows6 = (rs) => rs.join('').split('');
  const s = createWordState(rows6(['LETTER', 'XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX']), {});
  assert.equal(s.size, 6);
  assert.equal(turnLimit(s), 25);
  assert.equal(TURNS_BY_SIZE[5], WORD_TURNS);
  const letter = findWords(s, dict).find((w) => w.word === 'LETTER');
  assert.ok(letter, 'a 6-letter word is found on a 6x6 row');
  assert.deepEqual(letter.cells, [0, 1, 2, 3, 4, 5]);
  assert.equal(letter.score, 6 + 30);
  assert.equal(findWordAt(s, dict, 0, 5).word, 'LETTER');
  // the ladder: the tiles past the 28th, squared, +64 for all 36; nothing on 5x5-sized counts
  assert.equal(coverageBonus(36, 6), 64);
  assert.equal(coverageBonus(35, 6), 49);
  assert.equal(coverageBonus(29, 6), 1);
  assert.equal(coverageBonus(28, 6), 0);
  assert.equal(coverageBonus(25, 6), 0);
  const t = lockWord(s, letter);
  assert.equal(t.turns, 1);
  assert.equal(t.size, 6);
  // a 6x6 row slides with six cells, the locked tiles staying put
  const slid = applyWordAction(t, { type: 'slide', axis: 'row', index: 1, dir: 1 });
  assert.equal(slid.board.length, 36);
  assert.throws(() => applyWordAction(t, { type: 'slide', axis: 'row', index: 0, dir: 1 }), /Nothing/);
  assert.throws(() => applyWordAction(t, { type: 'swap', r: 0, c: 5, r2: 0, c2: 6 }), /out of range/);
  // the full board bonus and turn limit follow the size
  const full = createWordState(new Array(36).fill('A'), {});
  full.score = 10;
  full.locked = Array.from({ length: 36 }, (_, i) => i);
  full.turns = 20;
  assert.ok(isBoardFull(full));
  assert.equal(fullCoverTurnBonus(full), 50, '5 unused turns of 25');
  assert.equal(finalScore(full), 10 + 64 + 50); // the ladder tops out at +64 for all 36
  // a 5x5 state never sees 6-letter words even though the dictionary has them
  const five = createWordState(rows6(['LETTE', 'RXXXX', 'XXXXX', 'XXXXX', 'XXXXX']).slice(0, 25), {});
  assert.equal(five.size, 5);
  assert.ok(!findWords(five, dict).some((w) => w.word.length > 5));
});

test('Mamacita mode (practice): a word may lock on locked tiles alone, and Boggle redraws every unlocked tile for a turn', () => {
  const board = boardFrom(['CATSX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']);
  let s = createWordState(board, { E: 3, O: 2, N: 2, D: 1 }, 5);
  s = lockWord(s, findWords(s, dict).find((w) => w.word === 'CATS'));
  assert.equal(findWords(s, dict).find((w) => w.word === 'CAT').reason, 'a new word needs at least one unlocked tile');
  const m = { ...s, rules: { mamacita: true } };
  const cat = findWords(m, dict).find((w) => w.word === 'CAT');
  assert.equal(cat.lockable, true, 'CAT on the locked C A T counts under Mamacita mode');
  const locked = lockWord(m, cat);
  assert.equal(locked.score, s.score + 5);
  assert.equal(findWords(locked, dict).find((w) => w.word === 'CAT').reason, 'CAT is already locked', 'the repeat rule still holds');
  assert.equal(findWords(m, dict).find((w) => w.word === 'CATS').reason, 'CATS is already locked');
  // a different word on the very same tiles counts too (DOG then GOD), the ending rule still not
  let d = createWordState(boardFrom(['DOGXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']), { E: 3 }, 5);
  d = lockWord(d, findWords(d, dict).find((w) => w.word === 'DOG'));
  assert.equal(findWords(d, dict).find((w) => w.word === 'GOD').reason, 'those tiles are already locked as a word');
  const dm = { ...d, rules: { mamacita: true } };
  assert.equal(findWords(dm, dict).find((w) => w.word === 'GOD').lockable, true);
  // a tile freed by Unlock makes those tiles a fresh word's tiles again: GOD over the freed O counts, DOG itself stays a repeat
  const du = { ...d, locked: d.locked.filter((c) => c !== 1) };
  assert.equal(findWords(du, dict).find((w) => w.word === 'GOD').lockable, true, 'the same tiles with one unlocked take a different word');
  assert.equal(findWords(du, dict).find((w) => w.word === 'DOG').reason, 'DOG is already locked');
  // a same-length form of the locked word over the freed tile (RUN then RAN) is refused as a form, not as "with an ending"
  let r = createWordState(boardFrom(['RUNXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']), { E: 3 }, 5);
  r = lockWord(r, findWords(r, dict).find((w) => w.word === 'RUN'));
  const ru = { ...r, board: r.board.map((ch, i) => (i === 1 ? 'A' : ch)), locked: r.locked.filter((c) => c !== 1) };
  assert.equal(findWords(ru, dict).find((w) => w.word === 'RAN').reason, 'RAN is just another form of RUN');
  let p = createWordState(boardFrom(['PLAYS', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX']), { E: 3 }, 5);
  p = lockWord(p, findWords(p, dict).find((w) => w.word === 'PLAY'));
  assert.match(findWords(p, dict).find((w) => w.word === 'PLAYS').reason, /another form of/);
  assert.equal(findWords({ ...p, rules: { mamacita: true } }, dict).find((w) => w.word === 'PLAYS').lockable, true, 'under the house rules a plural over the same tiles counts');
  // Boggle
  assert.throws(() => applyWordAction(s, { type: 'boggle' }), /Mamacita/);
  const b = applyWordAction(m, { type: 'boggle' });
  assert.equal(b.turns, m.turns + 1, 'one turn');
  assert.deepEqual(b.board.slice(0, 4), ['C', 'A', 'T', 'S'], 'locked tiles keep their letters');
  assert.equal(b.lastRedraw.length, 8, 'the bag held eight letters: eight tiles redrawn');
  assert.ok(b.lastRedraw.every((x) => x.cell >= 4 && ['E', 'O', 'N', 'D'].includes(x.letter)));
  assert.equal(bagTotal(b.bag), 8, 'eight came out, eight went back');
  assert.equal(b.bag.X, 8, 'the Xs went back');
  assert.ok(b.board.slice(4).filter((ch) => ch === 'X').length === 13, 'the tiles the bag could not cover keep theirs');
  const big = { ...m, bag: Object.fromEntries(Object.keys(m.bag).map((k) => [k, k === 'E' ? 30 : 0])) };
  const all = applyWordAction(big, { type: 'boggle' });
  assert.equal(all.lastRedraw.length, 21);
  assert.ok(all.board.slice(4).every((ch) => ch === 'E'));
  // as with a Draw, no tile gets its own letter back: a board of As over a bag of As and Bs turns every redrawn tile to B
  const aBoard = { ...m, board: m.board.map((ch, i) => (i < 4 ? ch : 'A')), bag: Object.fromEntries(Object.keys(m.bag).map((k) => [k, k === 'A' ? 10 : k === 'B' ? 5 : 0])) };
  for (let seed = 0; seed < 100; seed++) {
    const r = applyWordAction({ ...aBoard, rngState: seed >>> 0 }, { type: 'boggle' });
    assert.ok(r.lastRedraw.every((x) => x.letter === 'B'), `seed ${seed}`);
    assert.equal(r.lastRedraw.length, 5, 'five Bs to draw: the other tiles keep their A');
    assert.equal(bagTotal(r.bag), 15);
  }
  assert.throws(() => applyWordAction({ ...m, bag: {} }, { type: 'boggle' }), /empty/);
  assert.throws(() => applyWordAction({ ...m, locked: m.board.map((_, i) => i) }, { type: 'boggle' }), /Every tile is locked/);
});
