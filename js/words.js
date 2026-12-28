// Word mode engine: letter bag, deal, actions with locked tiles, word finding and scoring.
// Pure functions, no DOM. The dictionary is a Map from upper-case word (3 to 6 letters) to its rank by
// everyday frequency (0 = most common), so a wild tile resolves to the word a player most likely means.
// Boards are 5x5 (20 turns, words of 3 to 5 letters) or 6x6 (25 turns, words of 3 to 6 letters);
// a state carries its size and every function reads the geometry from it. A challenge's rules ride on
// state.rules (see js/challenges.js): a turn count, which moves are allowed and what they cost, and which
// words count; the engine, the bot and the screen all read them from there.

import { mulberry32, rngNext, shuffle } from './rng.js';
import { gridOf, gridOfState, sizeOfBoard, MIN_WORD } from './grid.js';

export { MIN_WORD, gridOf, gridOfState };

export const WILD = '*';
/** Bump when data/words.txt changes: it is part of the fetch URL, so browsers never keep a stale list. */
export const DICT_VERSION = '2026-11-15-enable-full';
export const SIZES = [5, 6];
export const MAX_WORD = 6;
/** Turns per board size. WORD_TURNS is the 5x5 value, kept for callers that assume it. */
export const TURNS_BY_SIZE = { 5: 20, 6: 25 };
export const WORD_TURNS = TURNS_BY_SIZE[5];
export const LENGTH_BONUS = { 3: 0, 4: 5, 5: 15, 6: 30 };
/**
 * End-of-game coverage ladder by board size: +5 per locked tile over the last stretch of the board
 * (from the 20th of 25, from the 29th of 36), so the whole board earns +30 on 5x5 and +40 on 6x6.
 */
// The bonus climbs by 1, 3, 5, 7… per tile, so a count of n tiles past the first rung is worth n² (1, 4, 9, 16…):
// the last tiles are worth the most, and filling the board is worth +36 on 5x5 and +64 on 6x6.
export const COVERAGE_LADDER = {
  5: { 20: 1, 21: 4, 22: 9, 23: 16, 24: 25, 25: 36 },
  6: { 29: 1, 30: 4, 31: 9, 32: 16, 33: 25, 34: 36, 35: 49, 36: 64 },
};
/** The 5x5 ladder, kept under its old name. */
export const COVERAGE_BONUS = COVERAGE_LADDER[5];
/** Penalties were removed: the score is word points plus bonuses only. Kept at 0 so the hooks stay. */
export const COVERAGE_TARGET = 22;
export const SHORTFALL_PENALTY = 0;
/** A board allows this many wilds. */
export const MAX_WILDS = 1;

/** Turning a locked tile wild costs this many turns. */
export const WILD_COST = 2;
/** Locking every tile with turns to spare earns this much per unused turn. */
export const FULL_COVER_TURN_BONUS = 10;

export function sizeOf(state) {
  return state.size || sizeOfBoard(state.board);
}

/** Turns available on this board: 20 or 25 (or what a challenge's rules say), plus any turns a perk card added (which count like any other). */
export function turnLimit(state) {
  const base = state.rules && state.rules.turns ? state.rules.turns : TURNS_BY_SIZE[sizeOf(state)] || WORD_TURNS;
  return base + ((state.perk && state.perk.extraTurns) || 0);
}

export function coverageBonus(lockedCount, size = 5) {
  return (COVERAGE_LADDER[size] || {})[lockedCount] || 0;
}

/** The coverage bonus as it stands; Head Start (a perk) counts the ladder one tile earlier, never past the full board. */
export function coverageBonusFor(state) {
  const lift = state.perk && state.perk.headStart ? 1 : 0;
  return coverageBonus(Math.min(state.board.length, state.locked.length + lift), sizeOf(state));
}

export function shortfallPenalty(lockedCount) {
  return lockedCount < COVERAGE_TARGET ? (COVERAGE_TARGET - lockedCount) * SHORTFALL_PENALTY : 0;
}

export function isBoardFull(state) {
  return state.locked.length === state.board.length;
}

export function fullCoverTurnBonus(state) {
  return isBoardFull(state) ? Math.max(0, turnLimit(state) - state.turns) * FULL_COVER_TURN_BONUS : 0;
}

/** The score as it stands now, bonuses included (no penalties, so never negative). */
export function projectedScore(state) {
  return state.score + coverageBonusFor(state) + fullCoverTurnBonus(state) - shortfallPenalty(state.locked.length);
}

/** Final score: the projected score, never below 0. */
export function finalScore(state) {
  return Math.max(0, projectedScore(state));
}

/** Turns an action will consume: one, two for a wild, none for a slide or swap under a challenge's free-moves rule (a nudge still costs one: free nudges would make the letters dealt irrelevant). */
export function actionCost(action, state = null) {
  if (action.type === 'wild') return WILD_COST;
  if (state && state.rules && state.rules.freeMoves && (action.type === 'slide' || action.type === 'swap')) return 0;
  return 1;
}

/** Whether a letter leaving the board goes back into the bag: always, unless a challenge limits the bag to certain letters (state.rules.bagOnly) and this is not one of them. */
export function bagKeeps(state, ch) {
  const only = state.rules && state.rules.bagOnly;
  return !only || only.includes(ch);
}

const MOVE_NAMES = { slide: 'Slides', swap: 'Swaps', nudge: 'Nudges', draw: 'Draws', wild: 'Wilds' };

/** Why a challenge's rules refuse this kind of move, or '' when it is allowed (every move is, without rules). */
export function moveRefusal(state, type) {
  const allowed = state.rules && state.rules.moves;
  if (!allowed || allowed.includes(type)) return '';
  return `${MOVE_NAMES[type] || 'Moves like that'} are off in this challenge`;
}

/** Scrabble letter values. Wild tiles score 0. */
export const LETTER_VALUES = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3,
  N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10,
};

/** Scrabble letter distribution without the two blanks (98 tiles). */
export const LETTER_COUNTS = {
  A: 9, B: 2, C: 2, D: 4, E: 12, F: 2, G: 3, H: 2, I: 9, J: 1, K: 1, L: 4, M: 2,
  N: 6, O: 8, P: 2, Q: 1, R: 6, S: 4, T: 6, U: 4, V: 2, W: 2, X: 1, Y: 2, Z: 1,
};

export const LETTERS = Object.keys(LETTER_VALUES);

export function letterValue(ch) {
  return LETTER_VALUES[ch] || 0;
}

/** Deal size*size letters from the 98-tile bag (25 leaves 73, 36 leaves 62). bag is a count per letter. */
export function dealLetters(seed, size = 5) {
  const rng = mulberry32(seed);
  const tiles = [];
  for (const [ch, n] of Object.entries(LETTER_COUNTS)) for (let k = 0; k < n; k++) tiles.push(ch);
  shuffle(tiles, rng);
  const cells = size * size;
  const board = tiles.slice(0, cells);
  const bag = {};
  for (const ch of LETTERS) bag[ch] = 0;
  for (let i = cells; i < tiles.length; i++) bag[tiles[i]]++;
  return { board, bag };
}

export function bagTotal(bag) {
  return Object.values(bag).reduce((a, b) => a + b, 0);
}

/** A word-mode play state. locked: cells that cannot move; wild: locked cells turned wild. */
export function createWordState(board, bag, drawSeed = 0) {
  const full = {};
  for (const ch of LETTERS) full[ch] = bag[ch] || 0;
  return { size: sizeOfBoard(board), board: board.slice(), bag: full, rngState: drawSeed >>> 0, turns: 0, locked: [], words: [], score: 0, wilds: 0 };
}

export function isLocked(state, cell) {
  return state.locked.includes(cell);
}

/** The cells of a row or column that are free to slide (not locked), in reading order. */
export function lineCellsFree(state, axis, index) {
  return gridOfState(state).lineCells(axis, index).filter((c) => !isLocked(state, c));
}

/**
 * Throws when the action is illegal: moving a locked tile (slide, swap) or running out of turns.
 * Nudging a locked tile is allowed and changes its letter normally; { type: 'wild' } turns a locked
 * tile wild for WILD_COST turns.
 */
export function validateWordAction(state, action) {
  const g = gridOfState(state);
  const { inRange, idx } = g;
  const limit = turnLimit(state);
  const refused = moveRefusal(state, action.type);
  if (refused) throw new Error(refused);
  const cost = actionCost(action, state);
  if (state.turns + cost > limit) throw new Error(cost > 1 ? `That needs ${cost} turns` : 'No turns left');
  switch (action.type) {
    case 'slide': {
      if (action.axis !== 'row' && action.axis !== 'col') throw new Error('Slide axis must be row or col');
      if (!inRange(action.index)) throw new Error('Slide index out of range');
      if (action.dir !== 1 && action.dir !== -1) throw new Error('Slide dir must be +1 or -1');
      if (lineCellsFree(state, action.axis, action.index).length < 2) throw new Error('Nothing in that line can slide');
      return true;
    }
    case 'swap': {
      if (![action.r, action.c, action.r2, action.c2].every(inRange)) throw new Error('Swap cell out of range');
      const dr = Math.abs(action.r - action.r2);
      const dc = Math.abs(action.c - action.c2);
      const diagonals = !!(state.perk && state.perk.diagonalSwap); // the Corner Cutter card: corner-to-corner swaps too
      if (!(dr + dc === 1 || (diagonals && dr === 1 && dc === 1))) throw new Error(diagonals ? 'Swap cells must be neighbours' : 'Swap cells must be orthogonal neighbours');
      if (isLocked(state, idx(action.r, action.c)) || isLocked(state, idx(action.r2, action.c2))) throw new Error('Locked tiles cannot move');
      return true;
    }
    case 'nudge':
      if (!inRange(action.r) || !inRange(action.c)) throw new Error('Nudge cell out of range');
      if (action.delta !== 1 && action.delta !== -1) throw new Error('Nudge delta must be +1 or -1');
      return true;
    case 'draw': {
      if (!inRange(action.r) || !inRange(action.c)) throw new Error('Draw cell out of range');
      const letter = state.board[idx(action.r, action.c)];
      if (drawableCount(state.bag, letter) <= 0) throw new Error(bagTotal(state.bag) <= 0 ? 'Bag is empty' : `Only ${letter}s are left in the bag`);
      return true; // locked tiles may be drawn over: they stay locked, only the letter changes
    }
    case 'boggle':
      if (!(state.rules && state.rules.mamacita)) throw new Error('Boggle is a Mamacita mode move');
      if (bagTotal(state.bag) <= 0) throw new Error('The bag is empty');
      if (!state.board.some((_, i) => !isLocked(state, i))) throw new Error('Every tile is locked');
      return true;
    case 'wild':
      if (!inRange(action.r) || !inRange(action.c)) throw new Error('Wild cell out of range');
      if (!isLocked(state, idx(action.r, action.c))) throw new Error('Only a locked tile can be made wild');
      if (state.board[idx(action.r, action.c)] === WILD) throw new Error('That tile is already wild');
      if ((state.wilds || 0) >= MAX_WILDS) throw new Error(MAX_WILDS === 1 ? 'Only one wild per board' : `Only ${MAX_WILDS} wilds per board`);
      return true;
    default:
      throw new Error(`Unknown action type: ${action.type}`);
  }
}

/** How many letters a Draw on a tile holding `letter` can give: the bag less that letter (a draw never returns the letter it replaces). */
export function drawableCount(bag, letter) {
  return bagTotal(bag) - (bag[letter] || 0);
}

/** One letter drawn from a bag (counts per letter) with the engine's generator: { letter, state } or null when the bag is empty. The bag is not touched. */
export function drawFromBag(bag, rngState) {
  const total = bagTotal(bag);
  if (total <= 0) return null;
  const r = rngNext(rngState);
  let pick = Math.floor(r.value * total);
  for (const ch of LETTERS) {
    if (pick < bag[ch]) return { letter: ch, state: r.state };
    pick -= bag[ch];
  }
  return null;
}

export function nudgeLetter(ch, delta) {
  if (ch === WILD) return WILD;
  const i = LETTERS.indexOf(ch);
  return LETTERS[(i + delta + 26) % 26];
}

/** Apply one action; returns the new state (input untouched). */
export function applyWordAction(state, action) {
  validateWordAction(state, action);
  const { idx } = gridOfState(state);
  const next = { ...state, size: sizeOf(state), board: state.board.slice(), bag: { ...state.bag }, locked: state.locked.slice(), words: state.words.slice(), turns: state.turns + actionCost(action, state) };
  delete next.lastDraw;
  switch (action.type) {
    case 'slide': {
      for (const m of slideMoves(state, action)) next.board[m.to] = state.board[m.from];
      break;
    }
    case 'swap': {
      const a = idx(action.r, action.c);
      const b = idx(action.r2, action.c2);
      const t = next.board[a];
      next.board[a] = next.board[b];
      next.board[b] = t;
      break;
    }
    case 'nudge': {
      const cell = idx(action.r, action.c);
      next.board[cell] = nudgeLetter(next.board[cell], action.delta);
      break;
    }
    case 'wild': {
      next.board[idx(action.r, action.c)] = WILD;
      next.wilds = (next.wilds || 0) + 1;
      break;
    }
    case 'boggle': {
      // Mamacita mode: every unlocked tile is redrawn. The new letters come out first and the old ones go back
      // after, so none comes straight back, and as with a Draw no tile gets its own letter (a matching letter goes
      // back and another is drawn); with a small bag the last tiles keep their letters.
      const cells = state.board.map((_, i) => i).filter((i) => !isLocked(state, i));
      const drawn = [];
      for (const cell of cells) {
        if (bagTotal(next.bag) <= 0) break;
        const own = next.board[cell];
        if (drawableCount(next.bag, own) <= 0) continue;
        let d;
        do {
          d = drawFromBag(next.bag, next.rngState);
          next.rngState = d.state;
        } while (d.letter === own);
        next.bag[d.letter]--;
        drawn.push({ cell, letter: d.letter });
      }
      for (const { cell, letter } of drawn) {
        const old = next.board[cell];
        next.board[cell] = letter;
        if (old !== WILD && bagKeeps(state, old)) next.bag[old]++;
      }
      next.lastRedraw = drawn;
      break;
    }
    case 'draw': {
      const cell = idx(action.r, action.c);
      const tossed = next.board[cell];
      if (drawableCount(next.bag, tossed) <= 0) throw new Error(bagTotal(next.bag) <= 0 ? 'Bag is empty' : `Only ${tossed}s are left in the bag`);
      // A draw never gives back the letter it replaces: the same letter drawn goes back into the bag and another is
      // drawn (so a replay of a board whose draws all differed from their tiles comes out as it did).
      let drawn;
      do {
        const d = drawFromBag(next.bag, next.rngState);
        drawn = d.letter;
        next.rngState = d.state;
      } while (drawn === tossed);
      next.bag[drawn]--;
      next.board[cell] = drawn;
      if (tossed !== WILD && bagKeeps(state, tossed)) next.bag[tossed]++;
      next.lastDraw = { cell, drawn, tossed };
      break;
    }
    default:
      break;
  }
  return next;
}

/**
 * Where each unlocked tile of a line goes when it slides: locked tiles stay put and the others
 * shift one step along the unlocked positions, the last one wrapping to the first.
 * Returns [{ from, to, wrap }].
 */
export function slideMoves(state, action) {
  const free = lineCellsFree(state, action.axis, action.index);
  const n = free.length;
  const moves = [];
  for (let k = 0; k < n; k++) {
    const j = (k + action.dir + n) % n;
    moves.push({ from: free[k], to: free[j], wrap: action.dir === 1 ? k === n - 1 : k === 0 });
  }
  return moves;
}

/** Is one word the plural of the other (DOOR/DOORS, BOX/BOXES, CITY/CITIES)? */
export function isPluralPair(a, b) {
  if (a === b) return false;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (long === short + 'S') return true;
  if (long === short + 'ES') return true;
  if (short.endsWith('Y') && long === short.slice(0, -1) + 'IES') return true;
  return false;
}

/** The lemmas the dictionary records for a word (DOORS -> [DOOR]); none for a base form or an unlisted word. */
function lemmasOf(word, dict) {
  return (dict && dict.lemma && dict.lemma.get(word)) || [];
}

/**
 * Are two words the same word in different inflections (DOOR / DOORS, PLAY / PLAYED, FAST / FASTER)?
 * Decided only from the lemmas the word list carries, never guessed from spelling, so derived or
 * merely containing words (PLAY / PLAYER, CAR / CARROT, HER / HERRING) are different words.
 */
export function sameWordInflected(a, b, dict) {
  if (a === b) return true;
  const la = lemmasOf(a, dict);
  const lb = lemmasOf(b, dict);
  return la.includes(b) || lb.includes(a) || la.some((l) => lb.includes(l));
}

/**
 * Why a word cannot be locked given the words already locked, or '' when it can. Any listed word goes,
 * except an exact repeat, or an inflection of a word already locked on those same tiles (DOOR then DOORS
 * over the same DOOR): a word has to be a different word to be locked again on the tiles it already used.
 */
export function lockConflict(state, word, cells, dict = null) {
  const key = cellKey(cells);
  const mamacita = !!(state.rules && state.rules.mamacita); // practice mode's house rules: locked tiles are fair game for a new word, even the very same tiles
  for (const w of state.words) {
    if (w.word === word) return `${word} is already locked`;
    if (w.key === key && !mamacita && cells.every((c) => state.locked.includes(c))) return 'those tiles are already locked as a word'; // a tile freed by Unlock makes them a fresh word's tiles again
    if (!mamacita && w.cells.every((c) => cells.includes(c)) && sameWordInflected(word, w.word, dict)) return `${word} is just another form of ${w.word}`; // under the house rules a plural on the same tiles is fine (RUN then RAN over a freed tile is the same word too)
  }
  if (cells.every((c) => state.locked.includes(c)) && !mamacita) return 'a new word needs at least one unlocked tile';
  return wordRuleReason(state, word, cells);
}

/**
 * Why a challenge's word rules (state.rules.words) refuse a word on these cells (in the word's reading order),
 * or '' when it counts: minLen / exactLen, backward (read right to left or bottom to top), lines ('row',
 * 'col', 'diag' or 'edge': the whole word along one side of the board), through (a cell every word must
 * use), chain (after the first word, every word crosses a locked word), fresh (no locked tile at all) and
 * doubleLetter. Nothing without rules.
 */
export function wordRuleReason(state, word, cells) {
  const r = state.rules && state.rules.words;
  if (!r) return '';
  const g = gridOfState(state);
  const n = cells.length;
  const first = cells[0];
  const last = cells[n - 1];
  if (r.minLen && n < r.minLen) return `only words of ${r.minLen} letters or more count here`;
  if (r.exactLen && n !== r.exactLen) return `only ${r.exactLen}-letter words count here`;
  const dr = g.rowOf(last) - g.rowOf(first);
  const dc = g.colOf(last) - g.colOf(first);
  const kind = dr === 0 ? 'row' : dc === 0 ? 'col' : 'diag';
  // backwards: right to left along a row or a diagonal (up or down either way), bottom to top down a column
  if (r.backward && (kind === 'col' ? first < last : dc > 0)) return 'only backwards words count here: right to left, or bottom to top down a column';
  if (r.lines === 'diag' && kind !== 'diag') return 'only diagonal words count here';
  if (r.lines === 'row' && kind !== 'row') return 'only words along a row count here';
  if (r.lines === 'col' && kind !== 'col') return 'only words down a column count here';
  if (r.lines === 'edge') {
    const edge = g.size - 1;
    const along = (f) => cells.every((c) => f(c));
    if (!(along((c) => g.rowOf(c) === 0) || along((c) => g.rowOf(c) === edge) || along((c) => g.colOf(c) === 0) || along((c) => g.colOf(c) === edge))) return 'only words along the edge of the board count here';
  }
  if (r.through !== undefined && r.through !== null && !cells.includes(r.through)) return 'only words through the centre tile count here';
  if (r.chain && state.words.length && !cells.some((c) => state.locked.includes(c))) return 'every word after the first must cross a locked word here';
  if (r.fresh && cells.some((c) => state.locked.includes(c))) return 'a word may use no locked tile here';
  if (r.doubleLetter && !/([A-Z])\1/.test(word)) return 'only words with a double letter count here';
  return '';
}

function makeCandidate(state, word, orderedCells, dict) {
  const reason = lockConflict(state, word, orderedCells, dict);
  const extras = perkExtras(state, orderedCells);
  const base = scoreWord(state.board, orderedCells);
  return { word, cells: orderedCells, score: base + extrasTotal(extras), base, extras, key: cellKey(orderedCells), lockable: !reason, reason };
}

/**
 * The word running from one tapped tile to another, if the two are on a common row, column or
 * diagonal 3 to size cells apart. Returns a candidate, or { error } when the span or word is invalid.
 */
export function findWordAt(state, dict, first, last) {
  const { rowOf, colOf, idx } = gridOfState(state);
  if (first === last) return { error: 'Tap the first and last letter of a word.' };
  const dr = rowOf(last) - rowOf(first);
  const dc = colOf(last) - colOf(first);
  const len = Math.max(Math.abs(dr), Math.abs(dc)) + 1;
  if (!(dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))) return { error: 'Words run along a row, column or diagonal.' };
  if (len < MIN_WORD) return { error: 'Words need at least 3 letters.' };
  const sr = Math.sign(dr);
  const sc = Math.sign(dc);
  const cells = [];
  for (let k = 0; k < len; k++) cells.push(idx(rowOf(first) + sr * k, colOf(first) + sc * k));
  const pattern = cells.map((c) => state.board[c]).join('');
  const matches = matchesForPattern(pattern, dict);
  if (!matches.length) return { error: `${pattern.replace(/\*/g, '?')} is not in the word list.` };
  // a wild reads as the most common word that fits and can be locked (a rarer fit may count where the common one is
  // already locked, or is ruled out by a challenge); when none can, the most common word carries the reason
  const word = matches.find((m) => !lockConflict(state, m, cells, dict)) || matches[0];
  return makeCandidate(state, word, cells, dict);
}

/** Every line a word can lie on for a board size, in reading order: rows, columns, diagonals of 3 or more cells. */
export function wordLines(size = 5) {
  return gridOf(size).lines;
}

export function cellKey(cells) {
  return cells.slice().sort((a, b) => a - b).join(',');
}

/** Score for a word laid on these cells (wild tiles score 0) plus the length bonus. */
export function scoreWord(board, cells) {
  let s = 0;
  for (const c of cells) s += letterValue(board[c]);
  return s + (LENGTH_BONUS[cells.length] || 0);
}

/** Do these cells run along a diagonal? */
export function isDiagonal(cells, size) {
  if (cells.length < 2) return false;
  const { rowOf, colOf } = gridOf(size);
  return rowOf(cells[0]) !== rowOf(cells[1]) && colOf(cells[0]) !== colOf(cells[1]);
}

/** Stretch Bonus pays the length bonus one rung up: a 4-letter word gets the 5-letter bonus, and so on; a 6-letter word gets 45. */
export const STRETCH_BONUS = { 4: LENGTH_BONUS[5], 5: LENGTH_BONUS[6], 6: 45 };

export function extrasTotal(extras) {
  return extras.reduce((a, x) => a + x.pts, 0);
}

/** Heavy Hitters (a relic) doubles letters worth this much or more. */
export const HEAVY_MIN = 4;

/**
 * What the perk cards in play add to a word locked on these cells, as [{ card, pts }]: letter squares
 * and stickers on its cells, the bonuses waiting for the next (qualifying) word, and the board-wide
 * Crossroads, Open Field, Short Stack, Long Haul and Diagonal Dividend; and the relics (js/relics.js):
 * Heavy Hitters, the Double Word tile and the Bonus Line. Empty without perks.
 */
export function perkExtras(state, cells) {
  const p = state.perk;
  if (!p) return [];
  const out = [];
  const squares = {}; // by the card that laid the square (Power Pair or Triple Up)
  let stickers = 0;
  let letters = 0;
  let heavy = 0;
  for (const c of cells) {
    const v = letterValue(state.board[c]);
    letters += v;
    if (v >= HEAVY_MIN) heavy += v;
    const m = p.squares && p.squares[c];
    if (m) {
      const by = (p.squareCard && p.squareCard[c]) || 'squares';
      squares[by] = (squares[by] || 0) + v * (m - 1);
    }
    if (p.stickers && p.stickers[c]) stickers += p.stickers[c];
  }
  for (const [card, pts] of Object.entries(squares)) if (pts) out.push({ card, pts });
  if (stickers) out.push({ card: 'sticker', pts: stickers });
  const len = cells.length;
  if (p.double) out.push({ card: 'double-down', pts: letters });
  if (p.stretch && len >= 4) out.push({ card: 'stretch', pts: STRETCH_BONUS[len] - (LENGTH_BONUS[len] || 0) });
  const reuses = cells.some((c) => state.locked.includes(c));
  if (p.crossroads && reuses) out.push({ card: 'crossroads', pts: p.crossroadsPts || 2 }); // a challenge may pay more than the card
  if (p.openField && !reuses) out.push({ card: 'open-field', pts: p.openFieldPts || 4 });
  if (p.shortStack && len === 3) out.push({ card: 'short-stack', pts: p.shortStackPts || 3 }); // a challenge may pay more than the card
  if (p.longHaul && len === sizeOf(state)) out.push({ card: 'long-haul', pts: 8 });
  if (p.diagonal && isDiagonal(cells, sizeOf(state))) out.push({ card: 'diagonal', pts: 5 });
  if (p.heavy && heavy) out.push({ card: 'heavy', pts: heavy });
  if (p.doubleWord !== null && p.doubleWord !== undefined && cells.includes(Number(p.doubleWord))) out.push({ card: 'double-word', pts: letters });
  if (p.tripleWord !== null && p.tripleWord !== undefined && cells.includes(Number(p.tripleWord))) out.push({ card: 'triple-word', pts: letters * 2 }); // the daily Double Word twist's W×3 tile on 6×6
  if (p.bonusLine && cells.every((c) => (p.bonusLine.axis === 'row' ? gridOfState(state).rowOf(c) : gridOfState(state).colOf(c)) === p.bonusLine.index)) out.push({ card: 'bonus-line', pts: p.bonusLinePts || 10 });
  return out.filter((x) => x.pts > 0);
}

/** All dictionary words that can be read along a wildcard pattern (letters or WILD), most common first. */
function matchesForPattern(pattern, dict) {
  const wilds = [];
  for (let i = 0; i < pattern.length; i++) if (pattern[i] === WILD) wilds.push(i);
  if (wilds.length === 0) return dict.has(pattern) ? [pattern] : [];
  if (wilds.length > 2) return [];
  const out = [];
  const chars = pattern.split('');
  const rec = (k) => {
    if (k === wilds.length) {
      const w = chars.join('');
      if (dict.has(w)) out.push(w);
      return;
    }
    for (const ch of LETTERS) {
      chars[wilds[k]] = ch;
      rec(k + 1);
    }
  };
  rec(0);
  const rank = (w) => (dict instanceof Map ? dict.get(w) : 0);
  out.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  return out;
}

/**
 * Find every word of 3 to size letters readable forward or backward along any line.
 * Returns candidates { word, cells (in the word's reading order), score, key, lockable, reason }.
 * A candidate is lockable when at least one of its cells is not locked yet and no locked word
 * already occupies exactly those cells.
 */
export function findWords(state, dict) {
  const board = state.board;
  const seen = new Set();
  const out = [];
  for (const line of gridOfState(state).lines) {
    for (let start = 0; start < line.length; start++) {
      for (let len = MIN_WORD; start + len <= line.length; len++) {
        const cells = line.slice(start, start + len);
        for (const dir of [1, -1]) {
          const ordered = dir === 1 ? cells : cells.slice().reverse();
          const pattern = ordered.map((c) => board[c]).join('');
          for (const word of matchesForPattern(pattern, dict)) {
            const id = `${word}@${cellKey(cells)}`;
            if (seen.has(id)) continue;
            seen.add(id);
            out.push(makeCandidate(state, word, ordered, dict));
          }
        }
      }
    }
  }
  out.sort((a, b) => b.score - a.score || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0)); // code-point order: the same on every device
  return out;
}

/** Lock a candidate word: its tiles stop moving and its score is banked. Costs one turn. Returns the new state. */
export function lockWord(state, candidate) {
  if (!candidate.lockable) throw new Error(candidate.reason || 'Cannot lock this word');
  if (state.turns >= turnLimit(state)) throw new Error('No turns left');
  const next = { ...state, size: sizeOf(state), locked: state.locked.slice(), words: state.words.slice(), turns: state.turns + 1 };
  // perks are read from the state as it is now, not from a candidate found earlier
  const extras = perkExtras(state, candidate.cells);
  const base = scoreWord(state.board, candidate.cells);
  const score = base + extrasTotal(extras);
  for (const c of candidate.cells) if (!next.locked.includes(c)) next.locked.push(c);
  const entry = { word: candidate.word, cells: candidate.cells.slice(), key: candidate.key, score, letters: candidate.cells.map((c) => state.board[c]).join('') }; // the letters as scored (a wild as WILD): the word's card draws these, whatever its cells hold later
  if (extras.length) entry.extras = extras;
  if (state.perk) {
    // the square, sticker or word tile each cell paid with, for the card (a sticker laid on a freed cell later is not the word's)
    const p0 = state.perk;
    const marks = {};
    for (const c of candidate.cells) {
      const sq = p0.squares && p0.squares[c];
      const st = p0.stickers && p0.stickers[c];
      if (sq) marks[c] = `×${sq}`;
      else if (st) marks[c] = `+${st}`;
      else if (p0.doubleWord !== null && p0.doubleWord !== undefined && Number(p0.doubleWord) === c) marks[c] = 'W×2';
      else if (p0.tripleWord !== null && p0.tripleWord !== undefined && Number(p0.tripleWord) === c) marks[c] = 'W×3';
    }
    entry.marks = marks;
  }
  next.words.push(entry);
  next.score = state.score + score;
  if (state.perk) {
    const p = { ...state.perk, squares: { ...(state.perk.squares || {}) }, squareCard: { ...(state.perk.squareCard || {}) }, log: (state.perk.log || []).slice() };
    for (const c of candidate.cells) {
      delete p.squares[c]; // a square pays once; a sticker pays every word through its cell
      delete p.squareCard[c];
    }
    const len = candidate.cells.length;
    if (p.double) p.double = false; // the next lock, whatever its length
    if (p.stretch && len >= 4) p.stretch = false; // waits for a word long enough
    if (p.doubleWord !== null && p.doubleWord !== undefined && candidate.cells.includes(Number(p.doubleWord))) p.doubleWord = null; // the Double Word tile pays for one word
    if (p.tripleWord !== null && p.tripleWord !== undefined && candidate.cells.includes(Number(p.tripleWord))) p.tripleWord = null; // so does the Triple Word tile
    for (const x of extras) p.log.push({ card: x.card, pts: x.pts, word: candidate.word });
    next.perk = p;
    next.perkPoints = (state.perkPoints || 0) + extrasTotal(extras);
  }
  return next;
}

export function describeWordCells(cells, size = 5) {
  const { rowOf, colOf } = gridOf(size);
  const a = cells[0];
  const b = cells[cells.length - 1];
  const dr = Math.sign(rowOf(b) - rowOf(a));
  const dc = Math.sign(colOf(b) - colOf(a));
  let where;
  if (dr === 0) where = `row ${rowOf(a) + 1}`;
  else if (dc === 0) where = `column ${colOf(a) + 1}`;
  else where = 'diagonal';
  return `${where}, from row ${rowOf(a) + 1} col ${colOf(a) + 1}`;
}

/**
 * Parse the shipped word list (one upper-case word per line, most common first; an inflected word is
 * written WORD>LEMMA) into a Map from word to its rank, with dict.lemma mapping a word to its lemmas.
 * Map.has and Map.size work like the old Set's; iterate dict.keys() for the words.
 */
export function parseDictionary(text) {
  const dict = new Map();
  dict.lemma = new Map();
  dict.common = null; // the rank where the rare tier starts (a "#rare" line in the file); null until seen, then every word before it is common
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) {
      if (trimmed.toLowerCase() === '#rare' && dict.common === null) dict.common = dict.size;
      continue;
    }
    const [word, lemmaPart] = trimmed.toUpperCase().split('>');
    const w = (word || '').trim();
    if (w.length < MIN_WORD || w.length > MAX_WORD || !/^[A-Z]+$/.test(w) || dict.has(w)) continue;
    dict.set(w, dict.size);
    if (lemmaPart) dict.lemma.set(w, lemmaPart.split('/').map((l) => l.trim()).filter((l) => /^[A-Z]+$/.test(l)));
  }
  if (dict.common === null) dict.common = dict.size; // no rare tier: every word is common
  return dict;
}

/** Whether a word belongs to the dictionary's common tier (everyday words); rare Scrabble words are accepted from a player but not played by the bot. */
export function isCommonWord(dict, word) {
  const rank = dict.get(word);
  return rank !== undefined && (dict.common == null || rank < dict.common);
}

/** "GridLock 87 (QUIZ 25, TONE 9, ...)" */
export function wordShareLine(score, words, title = 'GridLock') {
  const parts = words.map((w) => `${w.word} ${w.score}`);
  return `${title} ${score} (${parts.length ? parts.join(', ') : 'no words'})`;
}
