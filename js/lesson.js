// The guided first game ("Play the tutorial" under How to Play, and offered before a new player's first
// board): a fixed 5x5 board and the scripted moves that teach every kind of move on it, one at a time,
// before the rest of the turns are the player's. Pure data and checks; js/wordui.js plays it on the real
// board with the real engine, refusing any move but the one asked for while a step is up.

import { LENGTH_BONUS, letterValue, FULL_COVER_TURN_BONUS, WILD_COST, WILD, cellKey, turnLimit } from './words.js';
import { emptyPerk } from './perks.js';

export const LESSON_SIZE = 5;
/** The board as dealt: row 1 is BREAD with its B at the wrong end, row 2 ROUTE with two letters swapped. */
export const LESSON_ROWS = ['READB', 'RUOTE', 'WNIEM', 'TSONE', 'SLAMP'];
export const LESSON_BOARD = LESSON_ROWS.join('').split('');
/** The draw seed: the first draw (the W of row 3) comes out as an A, which makes BRATS down column 1 for the free turns. */
export const LESSON_DRAW_SEED = 7;
/** The ×2 square: the top-left cell, under BREAD's B once row 1 has slid. */
export const LESSON_SQUARE = 0;

/** The board's twist record: one ×2 square, paying once like a daily's. */
export function lessonPerk() {
  return { ...emptyPerk(), squares: { [LESSON_SQUARE]: 2 }, squareCard: { [LESSON_SQUARE]: 'lesson-square' }, stickers: {}, log: [] };
}

const cell = (r, c) => r * LESSON_SIZE + c;
const row = (r) => Array.from({ length: LESSON_SIZE }, (_, c) => cell(r, c));

/** How row 1 slides one step right, as set under Settings › Slide controls (o.slide: flick, arrows (A), tap (B), two (C), pad (D)). */
function slideHow(o) {
  switch (o.slide) {
    case 'arrows': return 'press the <b>▶ arrow</b> at the right end of row 1';
    case 'tap': return '<b>tap</b> a tile in row 1, then press the <b>▶ arrow</b> at the row\'s right end';
    case 'two': return 'press the <b>arrow</b> at the right end of row 1';
    case 'pad': return '<b>tap</b> a tile in row 1, then press the <b>right arrow</b> of the pad under the board';
    default: return '<b>flick</b> row 1 to the right: a quick swipe across its tiles, letting go while your finger is still moving';
  }
}
const slideShort = (o) => (o.slide === 'arrows' || o.slide === 'two' ? 'Press the arrow at the right end of row 1 first' : o.slide === 'tap' ? 'Tap a tile in row 1, then its right arrow' : o.slide === 'pad' ? 'Tap a tile in row 1, then the pad\'s right arrow' : 'Flick row 1 to the right first');
/** The hold menu's items, as set under Settings › Tile menu (o.tileMenu): words beside the tiles by default and under C (inline); tiles alone under A (corner) and B (beside). */
const tileWords = (o) => !o.tileMenu || o.tileMenu === 'words' || o.tileMenu === 'inline';
const drawItem = (o) => (tileWords(o) ? '<b>Draw</b>' : 'the <b>?</b> tile');
const wildItem = (o) => (tileWords(o) ? '<b>Wild</b>' : 'the <b>★</b> tile');
const drawShort = (o) => (tileWords(o) ? 'Draw' : 'the ? tile');
const wildShort = (o) => (tileWords(o) ? 'Wild' : 'the ★ tile');
/** A swap is a drag onto a neighbour; under the default controls a quick swipe would slide the row instead. */
const dragNote = (o) => (o.slide === 'flick' ? ' Rest your finger on the U a moment first, or move at an easy pace: a quick swipe would slide the row.' : '');

/** The letters of a locked word with their values: B3 R1 E1 A1 D2. */
const letterSum = (word) => word.letters.split('').map((ch) => (ch === WILD ? '?0' : `${ch}${letterValue(ch)}`)).join(' ');

/**
 * The scripted steps, in order. A 'move' step waits for one engine action (lessonMatches), a 'lock' step for one
 * word on given cells (lessonLockMatches), a 'note' step for Next. text(o, state) is the card's words (HTML) for
 * the controls in use; short(o) the one-line reminder when another move is tried; cells light the tiles concerned.
 */
export const LESSON_STEPS = [
  {
    kind: 'move', move: 'slide', axis: 'row', index: 0, dir: 1, cells: row(0),
    text: (o) => `Row 1 reads READB: it is BREAD with its B at the wrong end. To slide the row, ${slideHow(o)}. The tile pushed off the end comes round to the front.`,
    short: slideShort,
  },
  {
    kind: 'lock', word: 'BREAD', cells: row(0),
    text: () => 'Now lock BREAD: <b>tap</b> its B, then its D. A word is locked by tapping its first letter, then its last; words run along rows, columns and diagonals.',
    short: () => 'Tap the B of BREAD, then its D',
  },
  {
    kind: 'note', cells: row(0),
    text: (o, st) => {
      const w = st.words[st.words.length - 1];
      const extra = (w.extras || []).reduce((a, x) => a + x.pts, 0);
      return `BREAD banked <b>${w.score}</b>: its letters (${letterSum(w)}) + ${LENGTH_BONUS[5]} for five letters${extra ? `, and the ×2 square doubled its B (+${extra})` : ''}. Locked tiles change colour, with a dot in the corner, and stay where they are.`;
    },
    short: () => 'Press Next to go on',
  },
  {
    kind: 'move', move: 'swap', cells: [cell(1, 1), cell(1, 2)],
    text: (o) => `Row 2 is ROUTE with two letters out of order. <b>Drag</b> the U onto the O and let go: a drag onto one of a tile's four neighbours swaps them.${dragNote(o)}`,
    short: () => 'Drag the U of row 2 onto the O first',
  },
  {
    kind: 'lock', word: 'ROUTE', cells: row(1),
    text: () => 'Lock ROUTE: <b>tap</b> its R, then its E.',
    short: () => 'Tap the R of ROUTE, then its E',
  },
  {
    kind: 'move', move: 'nudge', cell: cell(2, 4), delta: 1, cells: [cell(2, 4)],
    text: () => 'Row 3 ends with an M, and the column above it reads D, E. <b>Hold</b> the M until its menu opens and choose <b>N</b>, the letter after it: a nudge moves a letter one step along the alphabet (A and Z meet).',
    short: () => 'Hold the M at the end of row 3 and nudge it to N',
  },
  {
    kind: 'lock', word: 'DEN', cells: [cell(0, 4), cell(1, 4), cell(2, 4)],
    text: () => 'Now <b>tap</b> the D at the top right, then the N below it: DEN runs down the column, through two locked tiles. A word only needs one tile that is not locked yet.',
    short: () => 'Tap the D at the top right, then the N below it',
  },
  {
    kind: 'move', move: 'draw', cell: cell(2, 0), cells: [cell(2, 0)],
    text: (o) => `The W at the start of row 3 is hard to place. <b>Hold</b> it and choose ${drawItem(o)}: it goes back in the bag and a random letter takes its place. A draw cannot be undone.`,
    short: (o) => `Hold the W at the start of row 3 and choose ${drawShort(o)}`,
  },
  {
    kind: 'note', cells: [cell(2, 0)],
    text: (o, st) => `It drew ${st.lastDraw ? `${/^[AEIOU]/.test(st.lastDraw.drawn) ? 'an' : 'a'} <b>${st.lastDraw.drawn}</b>` : 'a new letter'}. The bag button in the top bar shows which letters are left to draw.`,
    short: () => 'Press Next to go on',
  },
  {
    kind: 'move', move: 'wild', cell: cell(1, 1), cells: [cell(1, 1)],
    text: (o) => `A locked tile can be made <b>wild</b>. <b>Hold</b> the O of ROUTE and choose ${wildItem(o)}: it costs ${WILD_COST} turns, and from then on the tile is a wild that stands for any letter, so new words can run through it (one wild per board).`,
    short: (o) => `Hold the O of ROUTE and choose ${wildShort(o)}`,
  },
  {
    kind: 'lock', word: 'RUN', cells: [cell(0, 1), cell(1, 1), cell(2, 1)],
    text: () => 'Now <b>tap</b> the R above the wild, then the N below it: R ? N reads as RUN. A wild scores no points of its own.',
    short: () => 'Tap the R above the wild, then the N below it',
  },
  {
    kind: 'note', cells: [],
    text: (o, st) => {
      const left = Math.max(0, turnLimit(st) - st.turns);
      return `That is every move. The <b>${left} turns</b> left are yours: lock as many words as you can. The board is scored when the turns run out, or at once when every tile is locked, when each spare turn pays +${FULL_COVER_TURN_BONUS}.`;
    },
    short: () => 'Press Next to go on',
  },
];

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
