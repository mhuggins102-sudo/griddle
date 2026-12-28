// Perk cards (an experimental levels mode): the card catalogue, the shop that sells them for gold at any
// time, and the one-use actions the cards play on a board. Pure functions over the word state and the
// run's perk record; the UI chooses targets, shows the pickers and plays the few cards that act on the
// game rather than the board (Fresh Deal, Rewind, Gold Rush).
//
// Gold is the turns to spare when a level's goal is reached (Gold Rush doubles it). Each card can be
// bought once per run and costs 3 to 12 gold (about 6 on average; a few cost less on 6x6, where the
// simulation found them worth less), plays the moment it is bought, and any number may be played in a
// level. A card that enhances a turn still costs that turn; only the Tempo cards lengthen the game.
// Board effects live in state.perk so the engine scores them and undo snapshots carry them.

import { rngNext } from './rng.js';
import { LETTERS, WILD, bagTotal, bagKeeps, isLocked, lineCellsFree, slideMoves, turnLimit, gridOfState, sizeOf } from './words.js';

export const FAMILIES = { board: 'Board', letters: 'Letters', power: 'Power tiles', scoring: 'Scoring', tempo: 'Tempo', info: 'Information', economy: 'Economy' };

/**
 * The deck. target tells the UI what the card needs: none (plays at once), tile, pair (two tiles),
 * block (the top-left tile of a 2×2 block, then how far to turn it), multi (up to three tiles, then
 * Done), line (a tile, then row or column), flick (a flick on a line). turn is the turns the card's
 * action costs. cost is the 5x5 price; cost6, where given, the 6x6 price.
 */
export const CARDS = [
  // board
  { id: 'fresh-deal', name: 'Fresh Deal', cost: 3, family: 'board', target: 'none', turn: 0, text: 'Before your first move: a new board, chosen for the same goal.' },
  { id: 'long-swap', name: 'Long Swap', cost: 5, family: 'board', target: 'pair', turn: 1, text: 'Swap two unlocked tiles in the same row or column, any distance apart. One turn.' },
  { id: 'rotate', name: 'Rotate', cost: 5, family: 'board', target: 'block', turn: 1, text: 'Turn a 2×2 block of unlocked tiles a quarter, half or three-quarter turn. One turn.' },
  { id: 'unlock', name: 'Unlock', cost: 3, family: 'board', target: 'tile', turn: 0, text: 'Free a locked tile so it can move again. Its word keeps its points, but the tile counts for the tile bonus only once it is locked again. No turn.' },
  { id: 'long-flick', name: 'Long Flick', cost: 5, family: 'board', target: 'flick', turn: 1, text: 'Flick a row or column and choose how far it slides, two steps or more. One turn.' },
  { id: 'letter-trade', name: 'Letter Trade', cost: 7, cost6: 6, family: 'board', target: 'pair', turn: 1, text: 'Swap the letters of any two tiles, locked or not. Locks stay where they are. One turn.' },
  { id: 'fresh-line', name: 'Fresh Line', cost: 4, family: 'board', target: 'line', turn: 1, text: 'Redraw every unlocked tile in one row or column from the bag. One turn.' },
  { id: 'lock-tile', name: 'Lock', cost: 5, family: 'board', target: 'tile', turn: 0, text: 'Lock one tile where it stands. It counts for the tile bonus like any locked tile. No turn.' },
  { id: 'diagonal-swap', name: 'Corner Cutter', cost: 5, family: 'board', target: 'none', turn: 0, text: 'For the rest of this level, a tile can also swap with a diagonal neighbour: drag it corner to corner.' },
  // letters
  { id: 'big-nudge', name: 'Big Nudge', cost: 6, family: 'letters', target: 'tile', turn: 1, text: 'Nudge one tile up to three letters either way. One turn.' },
  { id: 'pick-letter', name: 'Pick a Letter', cost: 7, cost6: 5, family: 'letters', target: 'tile', turn: 1, text: 'Set an unlocked tile to any letter left in the bag. The old letter goes back. One turn.' },
  { id: 'choice-draw', name: 'Choice Draw', cost: 4, family: 'letters', target: 'none', turn: 0, text: 'Your next Draw offers three letters; keep one. The draw costs its usual turn.' },
  { id: 'exchange', name: 'Exchange', cost: 4, family: 'letters', target: 'multi', turn: 1, text: 'Toss up to three unlocked tiles and draw replacements. One turn for all of them.' },
  // power tiles
  { id: 'power-pair', name: 'Power Pair', cost: 5, family: 'power', target: 'none', turn: 0, text: 'Two random unlocked tiles get a Double and a Triple Letter square. Each pays once, when a word locks its cell.' },
  { id: 'triple-up', name: 'Triple Up', cost: 8, family: 'power', target: 'tile', turn: 0, text: 'Pick an unlocked tile: a Triple Letter square. Pays once, when a word locks its cell.' },
  { id: 'sticker', name: 'Gold Sticker', cost: 8, family: 'power', target: 'tile', turn: 0, text: 'Pick an unlocked tile: +5 for every word that uses that cell.' },
  { id: 'wild-card', name: 'Wild Card', cost: 9, family: 'power', target: 'tile', turn: 1, text: 'Pick any tile, locked or not: it is wild for the rest of the board. One turn.' },
  // scoring
  { id: 'head-start', name: 'Head Start', cost: 3, family: 'scoring', target: 'none', turn: 0, text: 'The tile bonus ladder starts one tile earlier on this board.' },
  { id: 'double-down', name: 'Double Down', cost: 7, family: 'scoring', target: 'none', turn: 0, text: 'Your next locked word scores its letter values twice.' },
  { id: 'stretch', name: 'Stretch Bonus', cost: 7, family: 'scoring', target: 'none', turn: 0, text: 'Your next word of 4+ letters gets the length bonus one rung up: +15 for 4 letters, +30 for 5, +45 for 6.' },
  { id: 'crossroads', name: 'Crossroads', cost: 6, family: 'scoring', target: 'none', turn: 0, text: 'Every word that reuses a locked tile scores +2, for the rest of this board.' },
  { id: 'diagonal', name: 'Diagonal Dividend', cost: 6, family: 'scoring', target: 'none', turn: 0, text: 'Every diagonal word scores +5, for the rest of this board.' },
  { id: 'open-field', name: 'Open Field', cost: 7, family: 'scoring', target: 'none', turn: 0, text: 'Every word that uses no locked tile scores +4, for the rest of this board.' },
  { id: 'short-stack', name: 'Short Stack', cost: 4, family: 'scoring', target: 'none', turn: 0, text: 'Every 3-letter word scores +3, for the rest of this board.' },
  { id: 'long-haul', name: 'Long Haul', cost: 8, cost6: 5, family: 'scoring', target: 'none', turn: 0, text: 'Every word that spans the whole board (6 letters) scores +8, for the rest of this board.' },
  // tempo
  { id: 'extra-turn', name: 'Extra Turn', cost: 8, family: 'tempo', target: 'none', turn: 0, text: 'One more turn this level. It counts for gold and the full-board bonus like any other.' },
  { id: 'borrowed-time', name: 'Borrowed Time', cost: 12, family: 'tempo', target: 'none', turn: 0, text: 'Two more turns this level. They count for gold and the full-board bonus like any other.' },
  { id: 'rewind', name: 'Rewind', cost: 6, family: 'tempo', target: 'none', turn: 0, text: 'Take back as many turns as you would like.' },
  // information
  { id: 'peek', name: 'Peek', cost: 3, family: 'info', target: 'none', turn: 0, text: 'For the rest of this level, see which letter the bag will give before you Draw.' },
  { id: 'hint', name: 'Hint', cost: 4, family: 'info', target: 'none', turn: 0, text: 'For the rest of this level, the highest-scoring word you could lock is lit up on the board.' },
  // economy
  { id: 'gold-rush', name: 'Gold Rush', cost: 5, family: 'economy', target: 'none', turn: 0, text: 'This level’s spare turns pay double gold.' },
];

export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));

/** A card's price on a board size. */
export function cardCost(card, size = 5) {
  const c = typeof card === 'string' ? CARD_BY_ID[card] : card;
  if (!c) return 0;
  return size === 6 && c.cost6 !== undefined ? c.cost6 : c.cost;
}

/** A card's text for a board size: the 6-letter words only a 6×6 board can hold are left out on 5×5. */
export function cardText(card, size = 5) {
  if (size === 6) return card.text;
  if (card.id === 'stretch') return 'Your next word of 4+ letters gets the length bonus one rung up: +15 for 4 letters, +30 for 5.';
  if (card.id === 'long-haul') return 'Every word that spans the whole board (5 letters) scores +8, for the rest of this board.';
  return card.text;
}

/** How a scoring line is labelled on the result card and in the words popup. */
export function perkLabel(card) {
  if (card === 'squares') return 'Letter squares';
  if (RELIC_LABELS[card]) return RELIC_LABELS[card];
  return CARD_BY_ID[card] ? CARD_BY_ID[card].name : card;
}

/** The scoring lines that belong to Relics (js/relics.js) or a daily twist (js/daily.js) rather than to a card. */
const RELIC_LABELS = { heavy: 'Heavy Hitters', 'double-word': 'Double Word', 'triple-word': 'Triple Word', 'bonus-line': 'Bonus Line', 'premium-squares': 'Premium Squares', 'lesson-square': '×2 square' };

/** The empty per-board perk record (state.perk). */
export function emptyPerk() {
  return { squares: {}, squareCard: {}, stickers: {}, double: false, stretch: false, crossroads: false, diagonal: false, openField: false, shortStack: false, longHaul: false, headStart: false, extraTurns: 0, choiceDraw: false, peek: false, hint: false, diagonalSwap: false, doubleWord: null, tripleWord: null, bonusLine: null, log: [] };
}

/** A new run's perk record: no gold, every card still on sale (the deck is what has not been bought); prices follow the board size. */
export function newPerkRun(size = 5) {
  const deck = CARDS.map((c) => c.id);
  return { size, gold: 0, deck, played: [], goldRush: false, gained: 0, levelStart: { gold: 0, deck: deck.slice() } };
}

/** A level begins: the gold and the cards still on sale are remembered for a retry of this board. */
export function beginLevel(perks) {
  perks.goldRush = false;
  perks.gained = 0;
  perks.played = []; // the cards played on this board, for the stats
  perks.levelStart = { gold: perks.gold, deck: perks.deck.slice() };
}

/** Gold for passing a level: the turns to spare (turns a card added count too), doubled by Gold Rush. */
export function goldForPass(state, perks) {
  const spare = Math.max(0, turnLimit(state) - state.turns);
  return perks && perks.goldRush ? spare * 2 : spare;
}

/** The catalogue as the shop lists it: by price (for the board size) then name, either across the board or within each family (families in catalogue order). */
export function shopOrder(sort = 'type', size = 5) {
  const byPrice = (a, b) => cardCost(a, size) - cardCost(b, size) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const cards = CARDS.slice();
  if (sort === 'price') return cards.sort(byPrice);
  const families = Object.keys(FAMILIES);
  return cards.sort((a, b) => families.indexOf(a.family) - families.indexOf(b.family) || byPrice(a, b));
}

/** Why a card cannot be bought in the shop, or '' when it can: already bought this run, or short of gold. */
export function shopBuyBlock(perks, id) {
  const c = CARD_BY_ID[id];
  if (!c) return 'Unknown card';
  if (!perks.deck.includes(id)) return 'Used';
  const cost = cardCost(c, perks.size);
  if (perks.gold < cost) return `Needs ${cost - perks.gold} more gold`;
  return '';
}

/** Buy a card in the shop: gold goes down and the card leaves the deck for good; the caller plays it at once. */
export function shopTake(perks, id) {
  const block = shopBuyBlock(perks, id);
  if (block) throw new Error(block);
  perks.gold -= cardCost(id, perks.size);
  perks.deck = perks.deck.filter((x) => x !== id);
}

// ---------------------------------------------------------------------------
// Playability

const PLUS = (n) => `${n} turn${n === 1 ? '' : 's'}`;

/**
 * Why a card cannot be played now, or '' when it can. ctx: { historyLength } for Fresh Deal and Rewind (whose
 * reason the shop uses to dim the card, without a note).
 * "Play has stopped" is checked by the caller, which knows the game.
 */
export function playBlock(id, state, ctx = {}) {
  const c = CARD_BY_ID[id];
  if (!c) return 'Unknown card';
  const p = state.perk || emptyPerk();
  const g = gridOfState(state);
  const free = state.board.map((_, i) => i).filter((i) => !isLocked(state, i));
  const turnsLeft = turnLimit(state) - state.turns;
  if (c.turn > turnsLeft) return `Needs ${PLUS(c.turn)} left`;
  switch (id) {
    case 'fresh-deal': {
      // a card that only changed what is in play (a flag, squares, turns) is no move: it carries over to the new board
      const moves = ctx.moves !== undefined ? ctx.moves : ctx.historyLength;
      return state.turns === 0 && state.words.length === 0 && !state.locked.length && !(moves > 0) ? '' : 'Only before the first move';
    }
    case 'long-swap': {
      const ok = free.some((a) => free.some((b) => b !== a && (g.rowOf(a) === g.rowOf(b) || g.colOf(a) === g.colOf(b))));
      return ok ? '' : 'Needs two unlocked tiles in a line';
    }
    case 'rotate':
      return rotateBlocks(state).length ? '' : 'No 2×2 block of unlocked tiles';
    case 'unlock':
      return state.locked.length ? '' : 'Nothing is locked yet';
    case 'long-flick':
      return ['row', 'col'].some((axis) => Array.from({ length: g.size }, (_, i) => i).some((i) => lineCellsFree(state, axis, i).length >= 3)) ? '' : 'No line with three unlocked tiles';
    case 'letter-trade':
      return state.board.length >= 2 ? '' : 'Needs two tiles';
    case 'fresh-line':
      return bagTotal(state.bag) > 0 && free.length ? '' : 'The bag is empty';
    case 'lock-tile':
      return free.length ? '' : 'No unlocked tile';
    case 'diagonal-swap':
      return p.diagonalSwap ? 'Already in play' : '';
    case 'big-nudge':
      return state.board.some((ch) => ch !== WILD) ? '' : 'Every tile is wild';
    case 'pick-letter':
      return free.length && bagTotal(state.bag) > 0 ? '' : free.length ? 'The bag is empty' : 'No unlocked tile';
    case 'choice-draw':
      return p.choiceDraw ? 'Already armed' : bagTotal(state.bag) > 0 ? '' : 'The bag is empty';
    case 'exchange':
      return free.length && bagTotal(state.bag) > 0 ? '' : free.length ? 'The bag is empty' : 'No unlocked tile';
    case 'power-pair':
      return free.filter((i) => state.board[i] !== WILD && !p.squares[i]).length >= 2 ? '' : 'Needs two unlocked tiles';
    case 'triple-up':
      return free.some((i) => state.board[i] !== WILD && !p.squares[i]) ? '' : 'No unlocked tile to power up';
    case 'sticker':
      return free.some((i) => !p.stickers[i]) ? '' : 'No unlocked tile left';
    case 'wild-card':
      return state.board.some((ch) => ch !== WILD) ? '' : 'Every tile is wild';
    case 'double-down':
      return p.double ? 'Already waiting for your next word' : '';
    case 'stretch':
      return p.stretch ? 'Already waiting for your next word' : '';
    case 'long-haul':
      return p.longHaul ? 'Already in play' : '';
    case 'head-start':
      return p.headStart ? 'Already in play' : '';
    case 'crossroads':
      return p.crossroads ? 'Already in play' : '';
    case 'diagonal':
      return p.diagonal ? 'Already in play' : '';
    case 'open-field':
      return p.openField ? 'Already in play' : '';
    case 'short-stack':
      return p.shortStack ? 'Already in play' : '';
    case 'extra-turn':
    case 'borrowed-time':
      return turnsLeft > 0 ? '' : 'The turns are spent';
    case 'rewind':
      return ctx.historyLength > 0 ? '' : 'Nothing to take back';
    case 'peek':
      return p.peek ? 'Already in play' : bagTotal(state.bag) > 0 ? '' : 'The bag is empty';
    case 'hint':
      return p.hint ? 'Already in play' : '';
    case 'gold-rush':
      return '';
    default:
      return '';
  }
}

/** The cells of the 2×2 block whose top-left tile is cell, clockwise from it. */
export function rotateRing(g, cell) {
  const r = g.rowOf(cell);
  const c = g.colOf(cell);
  return [g.idx(r, c), g.idx(r, c + 1), g.idx(r + 1, c + 1), g.idx(r + 1, c)];
}

/** The top-left cells of every 2×2 block whose four tiles are unlocked. */
export function rotateBlocks(state) {
  const g = gridOfState(state);
  const out = [];
  for (let r = 0; r + 1 < g.size; r++) {
    for (let c = 0; c + 1 < g.size; c++) {
      const cells = [g.idx(r, c), g.idx(r, c + 1), g.idx(r + 1, c + 1), g.idx(r + 1, c)];
      if (cells.every((i) => !isLocked(state, i))) out.push(g.idx(r, c));
    }
  }
  return out;
}

/** The letters a tile can become with Big Nudge: one to three steps either way, wrapping like a nudge. */
export function bigNudgeOptions(ch) {
  const i = LETTERS.indexOf(ch);
  if (i < 0) return [];
  const out = [];
  for (const d of [-3, -2, -1, 1, 2, 3]) out.push(LETTERS[(i + d + 26) % 26]);
  return out;
}

// ---------------------------------------------------------------------------
// Draws, exactly as the engine draws (so Peek is exact)

function drawOne(bag, rngState) {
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

/**
 * The next n letters the bag would give for a tile holding `avoid`, in order, and the generator's state after them,
 * without touching the state. As the engine draws: a letter matching the tile goes back into the bag and another is
 * drawn (a draw never returns the letter it replaces), so with `avoid` null the letters are the bag's plain order.
 */
export function drawLetters(state, n = 1, avoid = null) {
  const bag = { ...state.bag };
  let rs = state.rngState >>> 0;
  const letters = [];
  for (let k = 0; k < n; k++) {
    if (bagTotal(bag) - (avoid == null ? 0 : bag[avoid] || 0) <= 0) break; // nothing (else) left to draw
    let d;
    do {
      d = drawOne(bag, rs);
      rs = d.state;
    } while (d.letter === avoid);
    bag[d.letter]--;
    letters.push(d.letter);
  }
  return { letters, rngState: rs };
}

/** The next n letters the bag would give (for a tile holding `avoid`: see drawLetters), in order, without touching the state. */
export function peekDraws(state, n = 1, avoid = null) {
  return drawLetters(state, n, avoid).letters;
}

// ---------------------------------------------------------------------------
// Board actions

const ACTION_COST = { pswap: 1, rotate: 1, setletter: 1, draw3: 1, unlock: 0, locktile: 0, exchange: 1, freshline: 1, slideN: 1, trade: 1, wildcard: 1, letterchange: 1, squares: 0, sticker: 0, flag: 0, turns: 0 };

/** The turns an action costs by itself (a relic plays it free). */
export function actionTurns(type) {
  return ACTION_COST[type] || 0;
}

/**
 * Apply a perk action; returns the new state (input untouched). Throws on an illegal target.
 *   { type: 'pswap', a, b }              swap two unlocked tiles (Long Swap; the UI keeps them in a line), one turn
 *   { type: 'rotate', cell, turns }      turn the 2×2 block whose top-left tile is cell clockwise by turns (1 to 3) quarter turns, one turn
 *   { type: 'setletter', cell, letter, fromBag }   Big Nudge (fromBag false) or Pick a Letter (fromBag true), one turn
 *   { type: 'draw3', cell, pick }        Choice Draw: the next three letters are drawn, pick (0..2) stays, one turn
 *   { type: 'unlock', cell }             no turn
 *   { type: 'locktile', cell }           an unlocked tile is locked where it stands, no turn
 *   { type: 'exchange', cells }          up to three unlocked tiles redrawn, one turn
 *   { type: 'freshline', axis, index }   every unlocked tile in the line redrawn, one turn
 *   { type: 'slideN', axis, index, dir, steps }   the line slides steps (2 or more) steps, one turn
 *   { type: 'trade', a, b }              the letters of any two tiles change places, one turn
 *   { type: 'wildcard', cell }           one turn
 *   { type: 'letterchange', from, to }   every unlocked tile reading `from` becomes `to` (Letter Change, a relic), one turn
 *   { type: 'squares', cells: [{ cell, mult }], card }   card: the card laying them, credited when they pay
 *   { type: 'sticker', cell }            +5 for every word through the cell
 *   { type: 'flag', key, value }         double | stretch | crossroads | diagonal | openField | shortStack | longHaul | headStart | choiceDraw | peek | hint | diagonalSwap
 *   { type: 'turns', n }                 extra turns
 * opts.free: the action costs no turn (an active relic).
 */
export function applyPerkAction(state, action, opts = {}) {
  const g = gridOfState(state);
  const p = state.perk || emptyPerk();
  const base = ACTION_COST[action.type];
  if (base === undefined) throw new Error(`Unknown perk action: ${action.type}`);
  const cost = opts.free ? 0 : base;
  if (state.turns + cost > turnLimit(state)) throw new Error('No turns left');
  const next = {
    ...state,
    size: sizeOf(state),
    board: state.board.slice(),
    bag: { ...state.bag },
    locked: state.locked.slice(),
    words: state.words.slice(),
    turns: state.turns + cost,
    perk: { ...p, squares: { ...(p.squares || {}) }, stickers: { ...(p.stickers || {}) }, log: (p.log || []).slice() },
  };
  delete next.lastDraw;
  const inRange = (cell) => Number.isInteger(cell) && cell >= 0 && cell < state.board.length;
  const needFree = (cell) => {
    if (!inRange(cell)) throw new Error('Tile out of range');
    if (isLocked(state, cell)) throw new Error('That tile is locked');
  };
  // draw letters first, give the old ones back after: a tossed letter never comes straight back, and as with a Draw
  // no tile gets its own letter (a matching letter goes back and another is drawn; a tile whose letter is all the
  // bag holds keeps it)
  const redraw = (cells) => {
    const drawn = [];
    for (const cell of cells) {
      if (bagTotal(next.bag) <= 0) break;
      const own = next.board[cell];
      if (bagTotal(next.bag) - (next.bag[own] || 0) <= 0) continue;
      let d;
      do {
        d = drawOne(next.bag, next.rngState);
        next.rngState = d.state;
      } while (d.letter === own);
      next.bag[d.letter]--;
      drawn.push({ cell, letter: d.letter });
    }
    if (!drawn.length) throw new Error('The bag is empty');
    for (const { cell, letter } of drawn) {
      const old = next.board[cell];
      next.board[cell] = letter;
      if (old !== WILD && bagKeeps(state, old)) next.bag[old]++;
    }
    return drawn;
  };
  switch (action.type) {
    case 'pswap': {
      needFree(action.a);
      needFree(action.b);
      if (action.a === action.b) throw new Error('Pick two different tiles');
      [next.board[action.a], next.board[action.b]] = [state.board[action.b], state.board[action.a]];
      break;
    }
    case 'rotate': {
      if (!rotateBlocks(state).includes(action.cell)) throw new Error('That block has a locked tile');
      const turns = action.turns === undefined ? 1 : action.turns;
      if (![1, 2, 3].includes(turns)) throw new Error('A quarter, half or three-quarter turn');
      const ring = rotateRing(g, action.cell); // clockwise: top-left, top-right, bottom-right, bottom-left
      ring.forEach((cell, k) => {
        next.board[ring[(k + turns) % 4]] = state.board[cell];
      });
      break;
    }
    case 'setletter': {
      if (!inRange(action.cell)) throw new Error('Tile out of range');
      if (!LETTERS.includes(action.letter)) throw new Error('Not a letter');
      const old = state.board[action.cell];
      if (action.fromBag) {
        needFree(action.cell);
        if (!(next.bag[action.letter] > 0)) throw new Error(`No ${action.letter} left in the bag`);
        next.bag[action.letter]--;
        if (old !== WILD && bagKeeps(state, old)) next.bag[old]++;
      } else if (old === WILD) throw new Error('A wild tile cannot be nudged');
      else if (!bigNudgeOptions(old).includes(action.letter)) throw new Error('Up to three letters away');
      next.board[action.cell] = action.letter;
      break;
    }
    case 'draw3': {
      if (!inRange(action.cell)) throw new Error('Tile out of range');
      const old = state.board[action.cell];
      const { letters: options, rngState } = drawLetters(state, 3, old); // none of the three is the tile's own letter
      if (!options.length) throw new Error(bagTotal(state.bag) <= 0 ? 'The bag is empty' : `Only ${old}s are left in the bag`);
      if (!(action.pick >= 0 && action.pick < options.length)) throw new Error('Pick one of the letters');
      // the three leave the bag in order (so the draw seed moves on past them), two go back, the old letter goes back
      next.rngState = rngState;
      for (const ch of options) next.bag[ch]--;
      options.forEach((ch, k) => {
        if (k !== action.pick) next.bag[ch]++;
      });
      next.board[action.cell] = options[action.pick];
      if (old !== WILD && bagKeeps(state, old)) next.bag[old]++;
      next.lastDraw = { cell: action.cell, drawn: options[action.pick], tossed: old, options };
      next.perk.choiceDraw = false;
      next.perk.choiceCell = null; // the tile the three letters were shown for: chosen now
      break;
    }
    case 'unlock': {
      if (!inRange(action.cell)) throw new Error('Tile out of range');
      if (!isLocked(state, action.cell)) throw new Error('That tile is not locked');
      next.locked = next.locked.filter((c) => c !== action.cell);
      break;
    }
    case 'locktile': {
      needFree(action.cell);
      next.locked.push(action.cell);
      break;
    }
    case 'exchange': {
      const cells = Array.from(new Set(action.cells || []));
      if (!cells.length || cells.length > 3) throw new Error('Pick one to three tiles');
      for (const c of cells) needFree(c);
      next.lastRedraw = redraw(cells);
      break;
    }
    case 'freshline': {
      if (!g.inRange(action.index) || (action.axis !== 'row' && action.axis !== 'col')) throw new Error('Pick a row or column');
      const cells = lineCellsFree(state, action.axis, action.index);
      if (!cells.length) throw new Error('That line is locked in place');
      next.lastRedraw = redraw(cells);
      break;
    }
    case 'slideN': {
      if (!g.inRange(action.index) || (action.axis !== 'row' && action.axis !== 'col') || Math.abs(action.dir) !== 1) throw new Error('Pick a line to flick');
      const free = lineCellsFree(state, action.axis, action.index).length;
      const steps = action.steps;
      if (!(Number.isInteger(steps) && steps >= 2)) throw new Error('Two steps or more');
      if (free < steps + 1) throw new Error(`Needs ${steps + 1} unlocked tiles in the line`);
      const one = { type: 'slide', axis: action.axis, index: action.index, dir: action.dir };
      let cur = { ...state, board: state.board.slice() };
      for (let k = 0; k < steps; k++) {
        const after = { ...cur, board: cur.board.slice() };
        for (const m of slideMoves(cur, one)) after.board[m.to] = cur.board[m.from];
        cur = after;
      }
      next.board = cur.board;
      break;
    }
    case 'trade': {
      if (!inRange(action.a) || !inRange(action.b)) throw new Error('Tile out of range');
      if (action.a === action.b) throw new Error('Pick two different tiles');
      [next.board[action.a], next.board[action.b]] = [state.board[action.b], state.board[action.a]];
      break;
    }
    case 'wildcard': {
      if (!inRange(action.cell)) throw new Error('Tile out of range');
      if (state.board[action.cell] === WILD) throw new Error('That tile is already wild');
      next.board[action.cell] = WILD;
      delete next.perk.squares[action.cell]; // a wild scores 0: nothing to multiply
      break;
    }
    case 'letterchange': {
      if (!LETTERS.includes(action.from) || !LETTERS.includes(action.to)) throw new Error('Not a letter');
      if (action.from === action.to) throw new Error('Pick a different letter');
      const cells = state.board.map((ch, i) => i).filter((i) => state.board[i] === action.from && !isLocked(state, i));
      if (!cells.length) throw new Error(`No unlocked ${action.from} on the board`);
      for (const c of cells) next.board[c] = action.to;
      next.changed = cells; // for the animation
      break;
    }
    case 'squares': {
      next.perk.squareCard = { ...(p.squareCard || {}) };
      for (const { cell, mult } of action.cells || []) {
        needFree(cell);
        if (state.board[cell] === WILD) throw new Error('A wild tile scores 0');
        if (mult !== 2 && mult !== 3) throw new Error('Double or triple');
        next.perk.squares[cell] = mult;
        if (action.card) next.perk.squareCard[cell] = action.card; // so the points are credited to the card that laid it
      }
      break;
    }
    case 'sticker': {
      needFree(action.cell);
      next.perk.stickers[action.cell] = (next.perk.stickers[action.cell] || 0) + 5;
      break;
    }
    case 'flag': {
      if (!['double', 'stretch', 'crossroads', 'diagonal', 'openField', 'shortStack', 'longHaul', 'headStart', 'choiceDraw', 'peek', 'hint', 'diagonalSwap', 'heavy'].includes(action.key)) throw new Error('Unknown perk flag');
      next.perk[action.key] = action.value;
      break;
    }
    case 'turns': {
      if (!(action.n >= 1)) throw new Error('How many turns?');
      next.perk.extraTurns = (p.extraTurns || 0) + action.n;
      break;
    }
    default:
      break;
  }
  return next;
}

/** Two random unlocked, unpowered, non-wild cells for Power Pair: the first doubles, the second triples. */
export function powerPairCells(state, rand = Math.random) {
  const p = state.perk || emptyPerk();
  const pool = state.board.map((_, i) => i).filter((i) => !isLocked(state, i) && state.board[i] !== WILD && !p.squares[i]);
  if (pool.length < 2) return null;
  const a = pool.splice(Math.floor(rand() * pool.length), 1)[0];
  const b = pool.splice(Math.floor(rand() * pool.length), 1)[0];
  return [{ cell: a, mult: 2 }, { cell: b, mult: 3 }];
}

/** The lines of a perk-run result: every card that paid, summed per card, newest last. */
export function perkSummary(state) {
  const log = (state.perk && state.perk.log) || [];
  const byCard = new Map();
  for (const x of log) byCard.set(x.card, (byCard.get(x.card) || 0) + x.pts);
  return Array.from(byCard, ([card, pts]) => ({ card, label: perkLabel(card), pts }));
}
