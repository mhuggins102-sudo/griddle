// The guided first game (js/lesson.js): its fixed board plays through every scripted step on the real engine with the
// shipped word list, from the first turn to a full board five turns early and on through the result card's figures;
// the draw comes out as the lesson says; the ×2 square and the tile bonus are earned before the score is pressed; the
// matching checks accept the step's move and nothing else; the words follow the controls in use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDictionary, createWordState, applyWordAction, findWordAt, lockWord, finalScore, turnLimit, isBoardFull, fullCoverTurnBonus, coverageBonusFor, isDiagonal, WILD } from '../js/words.js';
import { bagForBoard } from '../js/share.js';
import { LESSON_BOARD, LESSON_DRAW_SEED, LESSON_SIZE, LESSON_STEPS, LESSON_SQUARE, LESSON_TURNS, LESSON_FIGURES, lessonPerk, lessonMatches, lessonLockMatches, lessonTapMatches } from '../js/lesson.js';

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

test('the lesson plays the whole board on the engine: every step legal, every word found, every tile locked five turns early, then the card\'s figures', () => {
  let st = fresh();
  const words = [];
  const figures = [];
  assert.equal(LESSON_STEPS.length, 24);
  assert.match(LESSON_STEPS[0].text(opts, st), /20 turns.*every move uses one \(a wild, two\)/, 'the first page says how many turns there are and what a move costs');
  const start = fresh();
  for (const step of LESSON_STEPS) assert.ok(typeof step.text(opts, start) === 'string', 'every step\'s words read on the opening state (the card measures them all at once)');
  LESSON_STEPS.forEach((step, i) => {
    const text = step.text(opts, st);
    assert.ok(typeof text === 'string' && text.length > 20, 'every step has its words');
    assert.ok(text.replace(/<[^>]+>/g, '').length <= 200, `step ${i + 1} stays short (${text.length})`);
    assert.ok(step.short(opts).length > 5);
    assert.ok(Array.isArray(step.cells));
    if (step.target === 'figure') assert.ok(isBoardFull(st), 'the figures come once the board is full');
    else if (i > 0) assert.ok(!isBoardFull(st) || step.kind === 'note', 'nothing but the figures and the last page after the board is full');
    if (step.kind === 'move') {
      const a = actionFor(step);
      assert.ok(lessonMatches(step, a), `${step.move} matches its own action`);
      st = applyWordAction(st, a);
    } else if (step.kind === 'lock') {
      const cand = findWordAt(st, dict, step.cells[0], step.cells[step.cells.length - 1]);
      assert.ok(!cand.error && cand.lockable, `${step.word || step.cells}: ${cand.error || cand.reason}`);
      assert.equal(cand.word, step.word);
      assert.ok(lessonLockMatches(step, cand));
      st = lockWord(st, cand);
      words.push(cand.word);
      if (step.word !== 'SPEED') assert.ok(!isBoardFull(st), `the board is not full before the last lock (${step.word})`);
      else assert.ok(isBoardFull(st), 'SPEED fills the board');
    } else if (step.kind === 'tap') {
      assert.ok(lessonTapMatches(step, step.target, step.target === 'figure' ? step.pop : step.word));
      assert.ok(!lessonTapMatches(step, step.target === 'score' ? 'word' : 'score', 0), 'the other target');
      if (step.target === 'score') { // pressed once word points, the square's points and the tile bonus are all there
        assert.ok(st.score - st.perkPoints > 0 && st.perkPoints > 0 && coverageBonusFor(st) > 0, `score pressed with words ${st.score}, square ${st.perkPoints}, tiles ${coverageBonusFor(st)}`);
        assert.equal(st.locked.length, 21);
      }
      if (step.target === 'figure') {
        figures.push(step.pop);
        assert.ok(!lessonTapMatches(step, 'figure', 'nothing'), 'another figure');
      }
    } else {
      assert.equal(step.kind, 'note');
    }
  });
  assert.deepEqual(words, ['BREAD', 'ROUTE', 'DEN', 'RUN', 'BRATS', 'INPUT', 'BLIND', 'TONE', 'SPEED']);
  assert.deepEqual(figures, LESSON_FIGURES, 'the card\'s four figures, words first');
  assert.deepEqual(figures, ['words', 'perks', 'tiles', 'turns']);
  assert.equal(LESSON_STEPS[LESSON_STEPS.length - 1].kind, 'note', 'the last page only explains');
  assert.equal(LESSON_STEPS[LESSON_STEPS.length - 1].target, undefined);
  assert.equal(st.board[10], 'A', 'the draw seed turns the W into an A');
  assert.equal(st.board[6], WILD);
  assert.ok(isBoardFull(st), 'every tile locked');
  assert.equal(st.turns, LESSON_TURNS, 'fifteen of the twenty turns spent (the wild costs two)');
  assert.equal(turnLimit(st), 20);
  assert.equal(fullCoverTurnBonus(st), 50, 'five turns to spare pay +50');
  assert.ok(coverageBonusFor(st) > 0, 'the tile ladder pays for a full board');
  const inputWord = st.words.find((x) => x.word === 'INPUT');
  assert.equal(st.words[0].extras, undefined, 'BREAD lies on no square');
  assert.equal(inputWord.extras.length, 1, 'INPUT paid the ×2 square: its P sits on cell 17');
  assert.equal(inputWord.extras[0].card, 'lesson-square');
  assert.equal(LESSON_SQUARE, 17);
  assert.ok(inputWord.cells.includes(LESSON_SQUARE));
  assert.ok(LESSON_STEPS.findIndex((s) => s.word === 'INPUT') > LESSON_STEPS.findIndex((s) => s.move === 'wild'), 'the square pays after every kind of move has been shown');
  assert.equal(st.perkPoints, 3);
  assert.equal(st.perk.squares[LESSON_SQUARE], undefined, 'a square pays once');
  assert.equal(finalScore(st), 236);
  // the directions taught: a word read backwards along its row, a word corner to corner
  const input = st.words.find((x) => x.word === 'INPUT');
  assert.equal(input.cells[0], 19, 'INPUT is read from the right end of row 4');
  assert.equal(input.cells[4], 15);
  const blind = st.words.find((x) => x.word === 'BLIND');
  assert.ok(isDiagonal(blind.cells, LESSON_SIZE), 'BLIND lies on the diagonal');
  assert.deepEqual(blind.cells, [0, 6, 12, 18, 24]);
  const den = st.words.find((x) => x.word === 'DEN');
  assert.deepEqual(den.cells, [4, 9, 14], 'DEN runs down the last column');
  assert.equal(LESSON_STEPS[13].kind, 'note', 'the ×2 square has a page of its own before the word that takes it');
  assert.equal(LESSON_STEPS[13].target, 'cell');
  assert.equal(LESSON_STEPS[13].cell, LESSON_SQUARE, 'its hand points at the square');
  assert.deepEqual(LESSON_STEPS[13].cells, [LESSON_SQUARE], 'the square\'s tile rings');
  assert.match(LESSON_STEPS[13].text(opts, st), /×2 square/);
  assert.match(LESSON_STEPS[13].text(opts, st), /6 rather than 3/);
  assert.equal(LESSON_STEPS[14].word, 'INPUT');
  assert.match(LESSON_STEPS[14].text(opts, st), /backwards/i);
  assert.match(LESSON_STEPS[15].text(opts, st), /Diagonals/);
  assert.match(LESSON_STEPS[16].text(opts, st), /tap the score/i);
  assert.match(LESSON_STEPS[18].text(opts, st), /turn to spare pays \+10/);
  assert.match(LESSON_STEPS[8].text(opts, st), /never the same one/);
  assert.match(LESSON_STEPS[3].text(opts, st), /banked <b>23<\/b>/);
  assert.match(LESSON_STEPS[3].text(opts, fresh()), /banked <b>…<\/b>/, 'before the lock the words still read');
  assert.match(LESSON_STEPS[19].text(opts, st), /Tap the words figure/);
  assert.match(LESSON_STEPS[20].text(opts, st), /Tap the twists figure/);
  assert.match(LESSON_STEPS[22].text(opts, st), /\+10 for every turn to spare/);
  assert.doesNotMatch(LESSON_STEPS[23].text(opts, st), /the \? on the board/, 'the closing page does not send the player to a button the lesson hides');
});

test('the matching checks refuse any other move, word or press', () => {
  const [intro, slide, lockBread, tapWord, swap, , nudge, lockDen, draw, , wild, lockRun] = LESSON_STEPS;
  const tapScore = LESSON_STEPS[16];
  const tapWords = LESSON_STEPS[19];
  assert.equal(intro.kind, 'note');
  assert.ok(!lessonMatches(intro, { type: 'slide', axis: 'row', index: 0, dir: 1 }), 'a note waits for Next');
  assert.ok(!lessonMatches(slide, { type: 'slide', axis: 'row', index: 0, dir: -1 }), 'the other way');
  assert.ok(!lessonMatches(slide, { type: 'slide', axis: 'col', index: 0, dir: 1 }));
  assert.ok(!lessonMatches(slide, { type: 'swap', r: 0, c: 0, r2: 0, c2: 1 }));
  assert.ok(lessonMatches(swap, { type: 'swap', r: 1, c: 2, r2: 1, c2: 1 }), 'a swap matches from either tile');
  assert.ok(!lessonMatches(swap, { type: 'swap', r: 1, c: 2, r2: 1, c2: 3 }));
  assert.ok(!lessonMatches(nudge, { type: 'nudge', r: 2, c: 4, delta: -1 }), 'the other letter');
  assert.ok(!lessonMatches(draw, { type: 'draw', r: 2, c: 1 }));
  assert.ok(!lessonMatches(wild, { type: 'wild', r: 0, c: 1 }));
  assert.ok(lessonTapMatches(tapScore, 'score'));
  assert.ok(!lessonTapMatches(tapScore, 'word', 0));
  assert.ok(lessonTapMatches(tapWord, 'word', 0));
  assert.ok(!lessonTapMatches(tapWord, 'word', 1), 'another word\'s chip');
  assert.ok(!lessonTapMatches(slide, 'score'), 'a press during a move step');
  assert.ok(lessonTapMatches(tapWords, 'figure', 'words'));
  assert.ok(!lessonTapMatches(tapWords, 'figure', 'tiles'), 'another figure');
  assert.ok(!lessonTapMatches(tapWords, 'score'));
  let st = fresh();
  st = applyWordAction(st, { type: 'slide', axis: 'row', index: 0, dir: 1 });
  const bread = findWordAt(st, dict, 0, 4);
  assert.ok(lessonLockMatches(lockBread, bread));
  assert.ok(!lessonLockMatches(lockDen, bread), 'another step\'s word');
  assert.ok(!lessonLockMatches(lockBread, findWordAt(st, dict, 1, 3)), 'REA? no: a shorter word on the row');
  assert.ok(!lessonLockMatches(lockRun, { word: 'NOR', cells: [11, 6, 1] }), 'the right cells with another word');
  assert.ok(lessonLockMatches(lockRun, { word: 'RUN', cells: [1, 6, 11] }));
  assert.ok(!lessonLockMatches(tapScore, bread), 'a lock during a tap step');
});

test('the words follow the slide controls and the tile menu look', () => {
  const slide = LESSON_STEPS[1];
  const swap = LESSON_STEPS[4];
  const nudge = LESSON_STEPS[6];
  const draw = LESSON_STEPS[8];
  const wild = LESSON_STEPS[10];
  const st = fresh();
  assert.match(slide.text({ slide: 'flick' }, st), /flick/i);
  assert.match(slide.text({ slide: 'arrows' }, st), /▶/);
  assert.match(slide.text({ slide: 'tap' }, st), /Tap/);
  assert.match(slide.text({ slide: 'pad' }, st), /pad/);
  assert.match(slide.text({ slide: 'two' }, st), /arrow/);
  assert.match(slide.text({ slide: 'hold' }, st), /straight away, before it lights up/, 'E: moved at once, the line slides');
  assert.match(slide.short({ slide: 'hold' }), /straight away/);
  assert.match(swap.text({ slide: 'flick' }, st), /quick swipe/, 'the flick needs the swap told apart');
  assert.doesNotMatch(swap.text({ slide: 'arrows' }, st), /quick swipe/);
  assert.match(swap.text({ slide: 'hold' }, st), /Hold<\/b> the U until it lights up, then drag/);
  assert.match(swap.short({ slide: 'hold' }), /till it lights up/);
  assert.match(nudge.text({ slide: 'flick' }, st), /until its menu opens and choose/);
  assert.match(nudge.text({ slide: 'hold' }, st), /until it lights up, let go, and choose/);
  assert.match(draw.text({ slide: 'flick' }, st), /choose <b>Draw<\/b>/, 'the default look shows the words');
  assert.match(draw.text({ slide: 'flick', tileMenu: 'inline' }, st), /choose the <b>\?<\/b> tile/, 'C shows tiles too');
  assert.match(draw.text({ slide: 'flick', tileMenu: 'corner' }, st), /choose the <b>\?<\/b> tile/, 'A shows tiles alone');
  assert.match(draw.short({ slide: 'flick', tileMenu: 'beside' }), /choose the \? tile/);
  assert.match(wild.text({ slide: 'flick', tileMenu: 'beside' }, st), /choose the <b>★<\/b> tile/);
  assert.match(wild.short({ slide: 'flick' }), /choose Wild/);
  assert.match(wild.text({ slide: 'flick' }, st), /costs 2 turns/);
});
