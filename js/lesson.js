// The guided first game ("Tutorial" under How to Play, and offered before a new player's first
// board): a fixed 5x5 board and the scripted moves that play it from the first turn to the last, teaching
// every kind of move, a word in each direction, where the points are shown, and at the end each figure of
// the result card. Pure data and checks; js/wordui.js plays it on the real board with the real engine,
// refusing any move but the one asked for, and keeps a snapshot per step so Prev can take a step back.

import { WILD_COST, FULL_COVER_TURN_BONUS, cellKey } from './words.js';
import { emptyPerk } from './perks.js';

export const LESSON_SIZE = 5;
/**
 * The board as dealt. Row 1 is BREAD with its B at the wrong end (the slide), row 2 ROUTE with two letters swapped
 * (the swap), row 3's M becomes N (the nudge) for DEN down the last column and its W is drawn for an A (BRATS down the
 * first), ROUTE's O goes wild for RUN and then BLIND corner to corner, row 4 reads TUPNI (INPUT backwards), TONE runs
 * down column 4 and SPEED along the last row: every tile locked in fifteen of the twenty turns.
 */
export const LESSON_ROWS = ['READB', 'RUOTE', 'WNIOM', 'TUPNI', 'SPEED'];
export const LESSON_BOARD = LESSON_ROWS.join('').split('');
/** The draw seed: the first draw (the W of row 3) comes out as an A. */
export const LESSON_DRAW_SEED = 7;
/** The ×2 square: under the P of row 4, first locked by INPUT (after every kind of move has been shown). */
export const LESSON_SQUARE = 17;
/** The turns the script spends, of the twenty: the last lock fills the board with five to spare. */
export const LESSON_TURNS = 15;
/** The result card's figures, in the order the closing steps press them. */
export const LESSON_FIGURES = ['words', 'perks', 'tiles', 'turns'];

/** The board's twist record: one ×2 square, paying once like a daily's. */
export function lessonPerk() {
  return { ...emptyPerk(), squares: { [LESSON_SQUARE]: 2 }, squareCard: { [LESSON_SQUARE]: 'lesson-square' }, stickers: {}, log: [] };
}

/** A locked word's score, for the card's words (the word may not be locked yet when the card's height is measured). */
const banked = (st, word) => {
  const w = (st && st.words || []).find((x) => x.word === word);
  return w ? w.score : '…';
};

const cell = (r, c) => r * LESSON_SIZE + c;
const row = (r) => Array.from({ length: LESSON_SIZE }, (_, c) => cell(r, c)); // a lock step's cells run in reading order (the first tap first)
const col = (c) => Array.from({ length: LESSON_SIZE }, (_, r) => cell(r, c));

// ---- the words for the controls in use (o.slide: flick, arrows (A), tap (B), two (C), pad (D), hold (E); o.tileMenu: words, corner (A), beside (B), inline (C))

/** How row 1 slides one step right, a sentence. */
function slideHow(o) {
  switch (o.slide) {
    case 'arrows': return 'Press the <b>▶</b> at its right end';
    case 'tap': return '<b>Tap</b> one of its tiles, then the <b>▶</b> at its right end';
    case 'two': return 'Press the <b>arrow</b> at its right end';
    case 'pad': return '<b>Tap</b> one of its tiles, then the pad\'s <b>right arrow</b>';
    case 'hold': return '<b>Drag</b> one of its tiles to the right straight away, before it lights up';
    default: return '<b>Flick</b> it to the right (a quick swipe along the row)';
  }
}
const slideShort = (o) => (o.slide === 'arrows' || o.slide === 'two' ? 'Press the arrow at the right end of row 1 first' : o.slide === 'tap' ? 'Tap a tile in row 1, then its right arrow' : o.slide === 'pad' ? 'Tap a tile in row 1, then the pad\'s right arrow' : o.slide === 'hold' ? 'Drag a tile of row 1 to the right straight away' : 'Flick row 1 to the right first');
/** How the U is dragged onto the O: under the default controls a quick swipe would slide the row; under E the tile is held first (it lights up, and buzzes where the device can). */
const swapHow = (o) => (o.slide === 'hold' ? '<b>Hold</b> the U until it lights up, then drag it onto the O.' : o.slide === 'flick' ? '<b>Rest</b> a finger on the U, then drag it onto the O (a quick swipe would slide the row).' : '<b>Drag</b> the U onto the O.');
const swapShort = (o) => (o.slide === 'hold' ? 'Hold the U of row 2 till it lights up, then drag it onto the O' : o.slide === 'flick' ? 'Rest on the U of row 2 a moment, then drag it onto the O' : 'Drag the U of row 2 onto the O');
/** How a tile's menu opens: a long press, or under E a hold until the tile lights up and a release. */
const menuHow = (o, what) => (o.slide === 'hold' ? `<b>Hold</b> ${what} until it lights up, let go, and choose` : `<b>Hold</b> ${what} until its menu opens and choose`);
/** The hold menu's items as the Tile menu look shows them: words by default; tiles alone (? for Draw, ★ for Wild) under A, B and C. */
const tileWords = (o) => !o.tileMenu || o.tileMenu === 'words';
const drawItem = (o) => (tileWords(o) ? '<b>Draw</b>' : 'the <b>?</b> tile');
const wildItem = (o) => (tileWords(o) ? '<b>Wild</b>' : 'the <b>★</b> tile');
const drawShort = (o) => (tileWords(o) ? 'Draw' : 'the ? tile');
const wildShort = (o) => (tileWords(o) ? 'Wild' : 'the ★ tile');

/**
 * The scripted steps, in order. Kinds: 'move' waits for one engine action (lessonMatches); 'lock' for one word on
 * given cells (lessonLockMatches); 'tap' for a press on something off the board (target: 'score' the top bar's score,
 * 'word' a chip in the words row, word its index; 'figure' one of the result card's figures, pop its kind); 'note' for
 * Next. text(o, state) is the card's words (HTML) for the controls in use, written to read on any state (the card is
 * measured against every step's words at once); short(o) the one-line reminder when another move is tried; cells
 * light the tiles concerned; a target (on a tap or a note) gets a pointing hand ('turn' and 'bag' are the top bar's
 * turn count and bag button). The steps after the last lock run on the result card, which stays up through them.
 */
export const LESSON_STEPS = [
  {
    kind: 'note', cells: [], target: 'turn',
    text: () => 'You have <b>20 turns</b>; every move uses one (a wild, two). Lock words to score: the board ends when the turns run out, or sooner once every tile is locked.',
    short: () => 'Press Next to begin',
  },
  {
    kind: 'move', move: 'slide', axis: 'row', index: 0, dir: 1, cells: row(0),
    text: (o) => `Row 1 is BREAD with its B at the wrong end. ${slideHow(o)}: the tile pushed off comes round to the front.`,
    short: slideShort,
  },
  {
    kind: 'lock', word: 'BREAD', cells: row(0),
    text: () => 'Lock BREAD: <b>tap</b> its B, then its D. A word is locked by tapping its first letter, then its last.',
    short: () => 'Tap the B of BREAD, then its D',
  },
  {
    kind: 'tap', target: 'word', word: 0, cells: [],
    text: (o, st) => `BREAD banked <b>${banked(st, 'BREAD')}</b> and its tiles are locked in place. Every locked word has a card of its own: <b>tap BREAD</b> just below.`,
    short: () => 'Tap BREAD just below this card',
  },
  {
    kind: 'move', move: 'swap', cells: [cell(1, 1), cell(1, 2)],
    text: (o) => `Row 2 is ROUTE with two letters swapped. ${swapHow(o)} A drag onto a neighbour swaps the two.`,
    short: swapShort,
  },
  {
    kind: 'lock', word: 'ROUTE', cells: row(1),
    text: () => 'Lock ROUTE: <b>tap</b> its R, then its E.',
    short: () => 'Tap the R of ROUTE, then its E',
  },
  {
    kind: 'move', move: 'nudge', cell: cell(2, 4), delta: 1, cells: [cell(2, 4)],
    text: (o) => `${menuHow(o, 'the M at the end of row 3')} <b>N</b>: a nudge moves a letter one step along the alphabet.`,
    short: () => 'Hold the M at the end of row 3 and nudge it to N',
  },
  {
    kind: 'lock', word: 'DEN', cells: [cell(0, 4), cell(1, 4), cell(2, 4)],
    text: () => 'DEN now runs down the right column. <b>Tap</b> the D, then the N: a word needs just one tile that is not locked yet.',
    short: () => 'Tap the D at the top right, then the N below it',
  },
  {
    kind: 'move', move: 'draw', cell: cell(2, 0), cells: [cell(2, 0)],
    text: (o) => `The W is hard to place. ${menuHow(o, 'it')} ${drawItem(o)}: a random letter from the bag takes its place, never the same one.`,
    short: (o) => `Hold the W at the start of row 3 and choose ${drawShort(o)}`,
  },
  {
    kind: 'note', cells: [cell(2, 0)], target: 'bag',
    text: (o, st) => `It drew ${st.lastDraw ? `${/^[AEIOU]/.test(st.lastDraw.drawn) ? 'an' : 'a'} <b>${st.lastDraw.drawn}</b>` : 'a new letter'}. The bag button at the top lists the letters left to draw.`,
    short: () => 'Press Next to go on',
  },
  {
    kind: 'move', move: 'wild', cell: cell(1, 1), cells: [cell(1, 1)],
    text: (o) => `${menuHow(o, 'the O of ROUTE')} ${wildItem(o)}. It costs ${WILD_COST} turns; the tile then stands for any letter.`,
    short: (o) => `Hold the O of ROUTE and choose ${wildShort(o)}`,
  },
  {
    kind: 'lock', word: 'RUN', cells: [cell(0, 1), cell(1, 1), cell(2, 1)],
    text: () => '<b>Tap</b> the R above the wild, then the N below it: R ★ N reads RUN.',
    short: () => 'Tap the R above the wild, then the N below it',
  },
  {
    kind: 'lock', word: 'BRATS', cells: col(0),
    text: () => 'The left column now reads BRATS. <b>Tap</b> the B at the top, then the S at the bottom.',
    short: () => 'Tap the B at the top left, then the S below it',
  },
  {
    kind: 'note', cells: [LESSON_SQUARE], target: 'cell', cell: LESSON_SQUARE, // the ×2 square explained before the word that takes it, a hand on the tile
    text: () => 'The P in row 4 sits on a <b>×2 square</b>: the first word locked through it scores that letter double, so the P is worth 6 rather than 3.',
    short: () => 'Press Next to go on',
  },
  {
    kind: 'lock', word: 'INPUT', cells: row(3).slice().reverse(), // in reading order: the I at the right end first
    text: () => 'Row 4 reads TUPNI; backwards, INPUT. <b>Tap</b> the I at its right end, then the T at its left: words read either way, and the P pays double.',
    short: () => 'Tap the I at the right end of row 4, then the T at its left',
  },
  {
    kind: 'lock', word: 'BLIND', cells: [cell(0, 0), cell(1, 1), cell(2, 2), cell(3, 3), cell(4, 4)],
    text: () => 'Diagonals count too. <b>Tap</b> the B at the top left, then the D at the bottom right: with the wild as an L it reads BLIND.',
    short: () => 'Tap the B at the top left, then the D at the bottom right',
  },
  {
    kind: 'tap', target: 'score', cells: [],
    text: () => 'Word points, the ×2 square and, from 20 locked tiles up, a tile bonus: <b>tap the score</b> at the top (any time) to see how it adds up.',
    short: () => 'Tap the score at the top of the screen',
  },
  {
    kind: 'lock', word: 'TONE', cells: [cell(1, 3), cell(2, 3), cell(3, 3), cell(4, 3)],
    text: () => '<b>Tap</b> the T of ROUTE, then the E below it in the last row: TONE.',
    short: () => 'Tap the T of ROUTE, then the E below it in row 5',
  },
  {
    kind: 'lock', word: 'SPEED', cells: row(4),
    text: () => `Last row: <b>tap</b> the S, then the D for SPEED. Every tile locked ends the board, and each turn to spare pays +${FULL_COVER_TURN_BONUS}.`,
    short: () => 'Tap the S of row 5, then its D',
  },
  // the result card: its figures one at a time, each pressed for its breakdown
  {
    kind: 'tap', target: 'figure', pop: 'words', cells: [],
    text: () => 'Every tile is locked: the board is done, and the card shows how the score adds up. <b>Tap the words figure</b> for each word\'s points.',
    short: () => 'Tap the words figure on the card',
  },
  {
    kind: 'tap', target: 'figure', pop: 'perks', cells: [],
    text: () => '<b>Tap the twists figure</b>: the twist points. A Daily Grid\'s twist and a board\'s ×2 squares pay here.',
    short: () => 'Tap the twists figure on the card',
  },
  {
    kind: 'tap', target: 'figure', pop: 'tiles', cells: [],
    text: () => '<b>Tap the tiles figure</b>: the tile bonus climbs from 20 locked tiles (+1) to all 25 (+36).',
    short: () => 'Tap the tiles figure on the card',
  },
  {
    kind: 'tap', target: 'figure', pop: 'turns', cells: [],
    text: () => `<b>Tap the turns figure</b>: a full board pays +${FULL_COVER_TURN_BONUS} for every turn to spare, here five.`,
    short: () => 'Tap the turns figure on the card',
  },
  {
    kind: 'note', cells: [],
    text: () => 'That is the whole game. Play again, or go Home for the Daily Grid and Free Play; How to play has the rules, and the ? on a board a quick guide to every move.',
    short: () => 'The tutorial is done',
  },
];

/** Whether step `i` runs on the result card (the figures and the closing page) rather than on the board in play. */
export function lessonOnCard(i) {
  return i >= LESSON_STEPS.findIndex((s) => s.target === 'figure');
}

/** Whether an engine action is the one a 'move' step asks for. */
export function lessonMatches(step, action) {
  if (!step || step.kind !== 'move' || !action) return false;
  const at = (r, c) => cell(r, c);
  switch (step.move) {
    case 'slide': return action.type === 'slide' && action.axis === step.axis && action.index === step.index && action.dir === step.dir;
    case 'swap': {
      if (action.type !== 'swap') return false;
      const a = at(action.r, action.c);
      const b = at(action.r2, action.c2);
      return (a === step.cells[0] && b === step.cells[1]) || (a === step.cells[1] && b === step.cells[0]);
    }
    case 'nudge': return action.type === 'nudge' && at(action.r, action.c) === step.cell && action.delta === step.delta;
    case 'draw': return action.type === 'draw' && at(action.r, action.c) === step.cell;
    case 'wild': return action.type === 'wild' && at(action.r, action.c) === step.cell;
    default: return false;
  }
}

/** Whether a word candidate is the lock a 'lock' step asks for (the word named, or any word on the cells). */
export function lessonLockMatches(step, cand) {
  if (!step || step.kind !== 'lock' || !cand || !cand.cells) return false;
  return cellKey(cand.cells) === cellKey(step.cells) && (!step.word || cand.word === step.word);
}

/** Whether a press off the board (the score, a word's chip, a result figure: index the chip's index or the figure's pop kind) is the one a 'tap' step asks for. */
export function lessonTapMatches(step, target, index) {
  if (!step || step.kind !== 'tap') return false;
  return step.target === target && (target !== 'word' || step.word === index) && (target !== 'figure' || step.pop === index);
}
