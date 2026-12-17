import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeBoard, decodeBoard, bagForBoard, shareLink, linkText, parseShareLink } from '../js/share.js';
import { dealLetters, WILD } from '../js/words.js';

test('a board goes into a link as letters and comes back, a wild as an underscore', () => {
  const board = 'QUIETPLAZAJOKERZEBRAMANGO'.split('');
  board[12] = WILD;
  const text = encodeBoard(board);
  assert.equal(text, 'QUIETPLAZAJO_ERZEBRAMANGO');
  assert.deepEqual(decodeBoard(text), board);
  assert.deepEqual(decodeBoard(text.toLowerCase()), board, 'case does not matter');
  assert.equal(decodeBoard('QUIET'), null, 'too short');
  assert.equal(decodeBoard('QUIETPLAZAJOKERZEBRAMANG0'), null, 'a digit is not a letter');
  assert.equal(decodeBoard('A'.repeat(36)).length, 36, 'a 6x6 board');
});

test('the bag a board leaves is what dealing that board left', () => {
  for (const seed of [1, 7, 99]) for (const size of [5, 6]) {
    const { board, bag } = dealLetters(seed, size);
    assert.deepEqual(bagForBoard(board), bag, `seed ${seed}, ${size}x${size}`);
  }
  const bag = bagForBoard(['Z', 'Z', 'Z', WILD]); // more Zs than the set holds, and a wild: the count stops at nothing
  assert.equal(bag.Z, 0);
  assert.equal(bag.E, 12);
});

test('a share link names the day of a daily grid, else the letters and the draw seed, and reads back', () => {
  const base = 'https://example.test/play/?old=1#x';
  const board = 'QUIETPLAZAJOKERZEBRAMANGO'.split('');
  assert.equal(shareLink(base, { daily: '2026-11-29', board, drawSeed: 5 }), 'https://example.test/play/?daily=2026-11-29');
  assert.equal(shareLink(base, { board, drawSeed: 4000000000 }), `https://example.test/play/?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=${(4000000000).toString(36)}`, 'the draw seed in base 36, short enough to draw into a picture');
  assert.equal(linkText('https://example.test/play/?daily=2026-11-29'), 'example.test/play/?daily=2026-11-29');
  assert.equal(shareLink(base, { daily: 'not-a-day', board, drawSeed: 5 }), 'https://example.test/play/?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5', 'a bad day falls back to the grid');
  assert.equal(shareLink(base, { daily: '2026-11-29', board, drawSeed: 5, score: 50 }), 'https://example.test/play/?daily=2026-11-29&score=50', 'the score rides along, for the link\'s preview');
  assert.equal(shareLink(base, { board, drawSeed: 5, score: 0 }), 'https://example.test/play/?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&score=0');
  assert.equal(shareLink(base, { board, drawSeed: 5, score: -1 }), 'https://example.test/play/?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5', 'a score that is not one is left out');
  assert.equal(shareLink(base, { board, drawSeed: 5, score: '50' }), 'https://example.test/play/?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5');
  assert.equal(shareLink(base, { board, drawSeed: 5, score: 50, twist: 'long-haul' }), 'https://example.test/play/?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&twist=long-haul&score=50', 'a Free Play board\'s twist rides along');
  assert.equal(shareLink(base, { board, drawSeed: 5, twist: 'nonesuch' }), 'https://example.test/play/?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5', 'a twist the catalogue lacks is left out');
  assert.equal(shareLink(base, { daily: '2026-11-29', board, drawSeed: 5, twist: 'long-haul' }), 'https://example.test/play/?daily=2026-11-29', 'a day carries its own twist');
  assert.deepEqual(parseShareLink('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&twist=long-haul&score=50'), { board, drawSeed: 5, size: 5, twist: 'long-haul', score: 50 });
  assert.deepEqual(parseShareLink('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&twist=nonesuch'), { error: 'twist' }, 'a twist this version does not know would make another game');
  for (const bad of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) assert.deepEqual(parseShareLink(`?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&twist=${bad}`), { error: 'twist' }, `${bad} is no twist`);
  assert.equal(shareLink(base, { board, drawSeed: 5, twist: 'constructor' }), 'https://example.test/play/?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5', 'nor on the way out');
  assert.deepEqual(parseShareLink('?daily=2026-11-29', '2026-12-10'), { daily: '2026-11-29' });
  assert.deepEqual(parseShareLink('?daily=2030-01-01', '2026-12-10'), { error: 'day' }, 'a day to come');
  assert.deepEqual(parseShareLink('?daily=2026-11-01', '2026-12-10'), { error: 'day' }, 'before the first grid');
  assert.deepEqual(parseShareLink('?daily=yesterday', '2026-12-10'), { error: 'day' });
  assert.deepEqual(parseShareLink('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5'), { board, drawSeed: 5, size: 5 });
  assert.deepEqual(parseShareLink(`?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=${(4000000000).toString(36)}`), { board, drawSeed: 4000000000, size: 5 });
  assert.deepEqual(parseShareLink('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=-x'), { board, drawSeed: null, size: 5 }, 'a draw seed that is not one: the game picks one');
  assert.deepEqual(parseShareLink('?grid=' + 'A'.repeat(36)), { board: 'A'.repeat(36).split(''), drawSeed: null, size: 6 }, 'no draw seed: the game picks one');
  assert.deepEqual(parseShareLink('?grid=ABC'), { error: 'grid' });
  assert.deepEqual(parseShareLink('?daily=2026-11-29&score=50', '2026-12-10'), { daily: '2026-11-29', score: 50 }, 'the sharer\'s score comes along');
  assert.deepEqual(parseShareLink('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&score=120'), { board, drawSeed: 5, size: 5, score: 120 });
  assert.deepEqual(parseShareLink('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&score=lots'), { board, drawSeed: 5, size: 5 }, 'a score that is not one is left out');
  assert.deepEqual(parseShareLink('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&score=123456'), { board, drawSeed: 5, size: 5 });
  assert.deepEqual(parseShareLink('?grid=ABC&score=50'), { error: 'grid' });
  assert.deepEqual(parseShareLink('?daily=2030-01-01&score=50', '2026-12-10'), { error: 'day' });
  assert.equal(parseShareLink('?score=50'), null, 'a score alone asks nothing');
  assert.equal(parseShareLink(''), null);
  assert.equal(parseShareLink('?utm=1'), null);
});
