// The guided first game (js/lesson.js): its fixed board plays through every scripted step on the real engine with the
// shipped word list, the draw comes out as the lesson says, the matching checks accept the step's move and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDictionary, createWordState, applyWordAction, findWordAt, lockWord, finalScore, findWords, turnLimit, WILD } from '../js/words.js';
import { bagForBoard } from '../js/share.js';
import { LESSON_BOARD, LESSON_DRAW_SEED, LESSON_SIZE, LESSON_STEPS, LESSON_SQUARE, lessonPerk, lessonMatches, lessonLockMatches } from '../js/lesson.js';

const dict = parseDictionary(readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8'));
const opts = { slide: 'flick' };

function fresh() {
  const st = createWordState(LESSON_BOARD.slice(), bagForBoard(LESSON_BOARD), LESSON_DRAW_SEED);
  st.perk = lessonPerk();
  return st;
}

/** The action a move step asks for, as the UI would send it. */
function actionFor(step) {
  const r = Math.floor((step.cell ?? 0) / LESSON_SIZE);
  const c = (step.cell ?? 0) % LESSON_SIZE;
  switch (step.move) {
    case 'slide': return { type: 'slide', axis: step.axis, index: step.index, dir: step.dir };
    case 'swap': return { type: 'swap', r: Math.floor(step.cells[0] / LESSON_SIZE), c: step.cells[0] % LESSON_SIZE, r2: Math.floor(step.cells[1] / LESSON_SIZE), c2: step.cells[1] % LESSON_SIZE };
    case 'nudge': return { type: 'nudge', r, c, delta: step.delta };
    case 'draw': return { type: 'draw', r, c };
    case 'wild': return { type: 'wild', r, c };
    default: throw new Error(step.move);
  }
}

test('the lesson plays through on the engine: every step legal, every word found, the ×2 square paid once', () => {
  let st = fresh();
  const words = [];
  for (const step of LESSON_STEPS) {
    assert.ok(typeof step.text(opts, st) === 'string' && step.text(opts, st).length > 20, 'every step has its words');
    assert.ok(step.short(opts).length > 5);
    if (step.kind === 'move') {
      const a = actionFor(step);
      assert.ok(lessonMatches(step, a), `${step.move} matches its own action`);
      st = applyWordAction(st, a);
    } else if (step.kind === 'lock') {
      const cand = findWordAt(st, dict, step.cells[0], step.cells[step.cells.length - 1]);
      assert.ok(!cand.error && cand.lockable, `${step.word || step.cells}: ${cand.error || cand.reason}`);
      if (step.word) assert.equal(cand.word, step.word);
      assert.ok(lessonLockMatches(step, cand));
      st = lockWord(st, cand);
      words.push(cand.word);
    }
  }
  assert.deepEqual(words, ['BREAD', 'ROUTE', 'DEN', 'RUN']);
  assert.equal(st.board[10], 'A', 'the draw seed turns the W into an A');
  assert.equal(st.board[6], WILD);
  assert.equal(st.turns, 10, 'ten of the twenty turns spent (the wild costs two)');
  assert.equal(turnLimit(st), 20);
  assert.equal(st.words[0].extras.length, 1, 'BREAD paid the ×2 square');
  assert.equal(st.words[0].extras[0].card, 'lesson-square');
  assert.equal(st.perk.squares[LESSON_SQUARE], undefined, 'a square pays once');
  assert.ok(finalScore(st) > 40);
  const free = findWords(st, dict).filter((c) => c.lockable);
  assert.ok(free.length >= 10, `the free turns have words to find (${free.length})`);
  assert.ok(free.some((c) => c.word === 'BRATS'), 'the drawn A makes BRATS down the first column');
});

test('the matching checks refuse any other move or word', () => {
  const [slide, lockBread, note, swap, , nudge, lockDen, draw, , wild, lockRun] = LESSON_STEPS;
  assert.ok(!lessonMatches(slide, { type: 'slide', axis: 'row', index: 0, dir: -1 }), 'the other way');
  assert.ok(!lessonMatches(slide, { type: 'slide', axis: 'col', index: 0, dir: 1 }));
  assert.ok(!lessonMatches(slide, { type: 'swap', r: 0, c: 0, r2: 0, c2: 1 }));
  assert.ok(!lessonMatches(note, { type: 'slide', axis: 'row', index: 0, dir: 1 }), 'a note waits for Next');
  assert.ok(lessonMatches(swap, { type: 'swap', r: 1, c: 2, r2: 1, c2: 1 }), 'a swap matches from either tile');
  assert.ok(!lessonMatches(swap, { type: 'swap', r: 1, c: 2, r2: 1, c2: 3 }));
  assert.ok(!lessonMatches(nudge, { type: 'nudge', r: 2, c: 4, delta: -1 }), 'the other letter');
  assert.ok(!lessonMatches(draw, { type: 'draw', r: 2, c: 1 }));
  assert.ok(!lessonMatches(wild, { type: 'wild', r: 0, c: 1 }));
  let st = fresh();
  st = applyWordAction(st, { type: 'slide', axis: 'row', index: 0, dir: 1 });
  const bread = findWordAt(st, dict, 0, 4);
  assert.ok(lessonLockMatches(lockBread, bread));
  assert.ok(!lessonLockMatches(lockDen, bread), 'another step\'s word');
  assert.ok(!lessonLockMatches(lockBread, findWordAt(st, dict, 1, 3)), 'REA? no: a shorter word on the row');
  assert.ok(!lessonLockMatches(lockRun, { word: 'NOR', cells: [11, 6, 1] }), 'the right cells with another word');
  assert.ok(lessonLockMatches(lockRun, { word: 'RUN', cells: [1, 6, 11] }));
});

test('the words follow the slide controls', () => {
  const slide = LESSON_STEPS[0];
  const st = fresh();
  assert.match(slide.text({ slide: 'flick' }, st), /flick/i);
  assert.match(slide.text({ slide: 'arrows' }, st), /arrow/);
  assert.match(slide.text({ slide: 'tap' }, st), /tap/);
  assert.match(slide.text({ slide: 'pad' }, st), /pad/);
  assert.match(slide.text({ slide: 'two' }, st), /arrow/);
  assert.match(LESSON_STEPS[3].text({ slide: 'flick' }, st), /quick swipe/, 'the flick needs the swap told apart');
  assert.doesNotMatch(LESSON_STEPS[3].text({ slide: 'arrows' }, st), /quick swipe/);
  const draw = LESSON_STEPS[7];
  const wild = LESSON_STEPS[9];
  assert.match(draw.text({ slide: 'flick' }, st), /choose <b>Draw<\/b>/, 'the default look shows the words');
  assert.match(draw.text({ slide: 'flick', tileMenu: 'inline' }, st), /choose <b>Draw<\/b>/, 'C shows the words too');
  assert.match(draw.text({ slide: 'flick', tileMenu: 'corner' }, st), /choose the <b>\?<\/b> tile/, 'A shows tiles alone');
  assert.match(draw.short({ slide: 'flick', tileMenu: 'beside' }), /choose the \? tile/);
  assert.match(wild.text({ slide: 'flick', tileMenu: 'beside' }, st), /choose the <b>★<\/b> tile/);
  assert.match(wild.short({ slide: 'flick' }), /choose Wild/);
  assert.match(wild.text({ slide: 'flick' }, st), /costs 2 turns, and from then on/);
});
