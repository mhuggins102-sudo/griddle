// Relics (an experimental levels mode): beat a level and choose one of two relics to keep for the rest of the
// run. A relic is always on (a passive), laid on the board each level (placed), used once per level and free
// of turns (an active), or about the run itself. The boards are dealt at random (no bot fitting) and the goal
// climbs by a fixed step. Pure data and helpers over the word state and the run record; the UI plays the
// actives through the perk card flows (js/perks.js), whose ids the card-backed relics share.
//
// The run record (game.relics): { kept: [id], used: { id: true } for this level, offer: { ids, picked } | null
// after a pass, bank: turns Time Bank carries into the next level, netUsed: Safety Net spent, level }.

import { emptyPerk, CARD_BY_ID, playBlock } from './perks.js';
import { WILD, LETTERS, isLocked, sizeOf, turnLimit, gridOfState } from './words.js';

export const KINDS = { active: 'Once per level · free', placed: 'Placed each level', passive: 'Always on', run: 'The run' };
/** The kinds in the order the relics sheet lists them. */
export const KIND_ORDER = ['active', 'placed', 'passive', 'run'];

/** The goal per board size: the first level's, and the step each level adds. */
export const RELIC_GOALS = { 5: { start: 80, step: 10 }, 6: { start: 120, step: 15 } };
/** Time Bank carries at most this many turns into the next level. */
export const TIME_BANK_CAP = 3;
/** Safety Net passes a level missed by at most this share of its goal. */
export const SAFETY_NET_SHARE = 0.1;
/** Bonus Line pays this much for every word laid along its line. */
export const BONUS_LINE_PTS = 10;

/**
 * The catalogue. from is the first level a relic can be offered at (the offer comes when that level is beaten).
 * A relic with a card plays through that perk card's flow; the rest are this mode's own.
 */
export const RELICS = [
  // from level 1
  { id: 'peek', name: 'Peek', kind: 'passive', from: 1, text: 'See which letter the bag will give before you Draw. With Choice Draw, all three.' },
  { id: 'lock-tile', name: 'Lock', kind: 'active', from: 1, text: 'Lock one tile where it stands. It counts for the tile bonus like any locked tile.' },
  { id: 'unlock', name: 'Unlock', kind: 'active', from: 1, text: 'Free a locked tile so it can move again. Its word keeps its points.' },
  { id: 'diagonal-swap', name: 'Corner Cutter', kind: 'passive', from: 1, text: 'A tile can also swap with a diagonal neighbour: drag it corner to corner.' },
  { id: 'short-stack', name: 'Short Stack', kind: 'passive', from: 1, text: 'Every 3-letter word scores +3.' },
  { id: 'head-start', name: 'Head Start', kind: 'passive', from: 1, text: 'The tile bonus ladder starts one tile earlier on every board.' },
  { id: 'fresh-line', name: 'Fresh Line', kind: 'active', from: 1, text: 'Redraw every unlocked tile in one row or column from the bag.' },
  { id: 'exchange', name: 'Exchange', kind: 'active', from: 1, text: 'Toss up to three unlocked tiles and draw replacements.' },
  { id: 'big-nudge', name: 'Big Nudge', kind: 'active', from: 1, text: 'Nudge one tile up to three letters either way.' },
  { id: 'long-swap', name: 'Long Swap', kind: 'active', from: 1, text: 'Swap two unlocked tiles in the same row or column, any distance apart.' },
  { id: 'rotate', name: 'Rotate', kind: 'active', from: 1, text: 'Turn a 2×2 block of unlocked tiles a quarter, half or three-quarter turn.' },
  { id: 'long-flick', name: 'Long Flick', kind: 'active', from: 1, text: 'Flick a row or column and choose how far it slides, two steps or more.' },
  { id: 'mulligan', name: 'Mulligan', kind: 'active', from: 1, text: 'Before your first move: a new random board. Relics already laid stay where they are.' },
  // from level 3
  { id: 'choice-draw', name: 'Choice Draw', kind: 'passive', from: 3, text: 'Every Draw offers three letters; keep one. A draw still costs its turn.' },
  { id: 'pick-letter', name: 'Pick a Letter', kind: 'active', from: 3, text: 'Set an unlocked tile to any letter left in the bag. The old letter goes back.' },
  { id: 'letter-trade', name: 'Letter Trade', kind: 'active', from: 3, text: 'Swap the letters of any two tiles, locked or not. Locks stay where they are.' },
  { id: 'sticker', name: 'Gold Sticker', kind: 'placed', from: 3, text: 'A random unlocked tile gets a Gold Sticker: +5 for every word that uses that cell.' },
  { id: 'power-pair', name: 'Power Pair', kind: 'placed', from: 3, text: 'Two random tiles get a Double and a Triple Letter square. Each pays once, when a word locks its cell.' },
  { id: 'diagonal', name: 'Diagonal Dividend', kind: 'passive', from: 3, text: 'Every diagonal word scores +5.' },
  { id: 'crossroads', name: 'Crossroads', kind: 'passive', from: 3, text: 'Every word that reuses a locked tile scores +2.' },
  { id: 'open-field', name: 'Open Field', kind: 'passive', from: 3, text: 'Every word that uses no locked tile scores +4.' },
  { id: 'long-haul', name: 'Long Haul', kind: 'passive', from: 3, text: 'Every word that spans the whole board scores +8.' },
  { id: 'letter-change', name: 'Letter Change', kind: 'active', from: 3, text: 'Every unlocked tile with one letter becomes another letter of your choice: all the B’s to T’s, say.' },
  { id: 'second-wind', name: 'Second Wind', kind: 'active', from: 3, text: 'Take back your last move, a draw included (the next letter is then rolled afresh).' },
  { id: 'time-bank', name: 'Time Bank', kind: 'passive', from: 3, text: `Turns to spare when a level is passed carry into the next level, up to ${TIME_BANK_CAP}.` },
  { id: 'bonus-line', name: 'Bonus Line', kind: 'placed', from: 3, text: `A random row or column is marked: +${BONUS_LINE_PTS} for every word laid along it.` },
  // from level 5
  { id: 'extra-turn', name: 'Extra Turn', kind: 'passive', from: 5, text: 'Every level has one more turn.' },
  { id: 'triple-up', name: 'Triple Up', kind: 'placed', from: 5, text: 'A random tile gets a Triple Letter square. Pays once, when a word locks its cell.' },
  { id: 'premium-squares', name: 'Premium Squares', kind: 'placed', from: 5, text: 'Letter squares are laid before play: ×3 in the corners, ×2 on the sides and in the middle. Each pays once.' },
  { id: 'wild-card', name: 'Wild Card', kind: 'active', from: 5, text: 'Pick any tile, locked or not: it is wild for the rest of the board.' },
  { id: 'double-word', name: 'Double Word', kind: 'placed', from: 5, text: 'A random tile is marked W×2: the first word through it scores its letters twice.' },
  { id: 'heavy', name: 'Heavy Hitters', kind: 'passive', from: 5, text: 'Letters worth 4 or more (F H V W Y K J X Q Z) score double.' },
  { id: 'stretch', name: 'Stretch Bonus', kind: 'active', from: 5, text: 'Your next word of 4+ letters gets the length bonus one rung up.' },
  { id: 'double-down', name: 'Double Down', kind: 'active', from: 5, text: 'Your next locked word scores its letter values twice.' },
  { id: 'hint', name: 'Hint', kind: 'passive', from: 5, text: 'The highest-scoring word you could lock is lit up on the board.' },
  // from level 8
  { id: 'safety-net', name: 'Safety Net', kind: 'run', from: 8, text: `Once per run: a level missed by up to ${Math.round(SAFETY_NET_SHARE * 100)}% of its goal still passes.` },
];

export const RELIC_BY_ID = Object.fromEntries(RELICS.map((r) => [r.id, r]));

/** The passive flags a relic sets on state.perk every level. */
const PASSIVE_FLAGS = { peek: 'peek', hint: 'hint', 'diagonal-swap': 'diagonalSwap', 'head-start': 'headStart', 'short-stack': 'shortStack', 'long-haul': 'longHaul', diagonal: 'diagonal', crossroads: 'crossroads', 'open-field': 'openField', heavy: 'heavy', 'choice-draw': 'choiceDraw' };

/**
 * Premium Squares by board size: ×3 in the corners, ×2 on the sides and in the middle. The 6×6 has no centre tile,
 * so two squares sit at the middle of each side and two in the middle: ten ×2, keeping it as rich as the 5×5.
 */
export const PREMIUM_SQUARES = {
  5: { 0: 3, 4: 3, 20: 3, 24: 3, 2: 2, 10: 2, 14: 2, 22: 2, 12: 2 },
  6: { 0: 3, 5: 3, 30: 3, 35: 3, 2: 2, 3: 2, 32: 2, 33: 2, 12: 2, 18: 2, 17: 2, 23: 2, 14: 2, 21: 2 },
};

export function relicName(id) {
  return RELIC_BY_ID[id] ? RELIC_BY_ID[id].name : id;
}

/** A relic's text on a board size: the whole-board word is 5 letters on 5×5. */
export function relicText(r, size = 5) {
  if (r.id === 'long-haul') return `Every word that spans the whole board (${size} letters) scores +8.`;
  if (r.id === 'stretch') return size === 6 ? 'Your next word of 4+ letters gets the length bonus one rung up: +15 for 4 letters, +30 for 5, +45 for 6.' : 'Your next word of 4+ letters gets the length bonus one rung up: +15 for 4 letters, +30 for 5.';
  return r.text;
}

/** The goal for a level: 80 and +10 a level on 5×5, 120 and +15 on 6×6. */
export function relicGoal(level, size = 5) {
  const s = RELIC_GOALS[size] || RELIC_GOALS[5];
  return s.start + s.step * (Math.max(1, level) - 1);
}

/** A new run: nothing kept yet. */
export function newRelicRun(size = 5) {
  return { size, kept: [], used: {}, offer: null, bank: 0, netUsed: false, level: 1 };
}

/** The relics that could be offered after beating a level: not kept, and in the pool by then. */
export function relicPool(run, level) {
  return RELICS.filter((r) => !run.kept.includes(r.id) && r.from <= level);
}

/** Two relics (one, or none, when the pool runs short) for a beaten level, no repeats. */
export function offerFor(run, level, rand = Math.random) {
  const pool = relicPool(run, level);
  const out = [];
  while (pool.length && out.length < 2) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0].id);
  return out;
}

/**
 * The offer waiting after a pass, made once (so a reload shows the same two); none when the pool is empty. A saved
 * offer drops any relic the catalogue no longer has (the mode is experimental, so ids will come and go).
 */
export function ensureOffer(run, level, rand = Math.random) {
  if (!run.offer) run.offer = { ids: offerFor(run, level, rand), picked: null };
  else if (run.offer.ids.some((id) => !RELIC_BY_ID[id])) run.offer.ids = run.offer.ids.filter((id) => RELIC_BY_ID[id]);
  return run.offer;
}

/** Whether a pass is still waiting for its pick: an offer with relics in it and none chosen. */
export function offerPending(run) {
  return !!(run && run.offer && run.offer.ids.some((id) => RELIC_BY_ID[id]) && !run.offer.picked);
}

/** Keep one of the offered relics (the other is gone); throws when it was not offered. */
export function pickRelic(run, id) {
  if (!run.offer || !run.offer.ids.includes(id) || run.offer.picked) throw new Error('That relic was not offered');
  if (!run.kept.includes(id)) run.kept.push(id);
  run.offer.picked = id;
}

/** Take the pick back while the pass is still on its result card: the relic leaves the kept ones and the offer stands open again (nothing of it has played yet: a level starts on the relics it finds kept). */
export function unpickRelic(run) {
  if (!run.offer || !run.offer.picked) return;
  const i = run.kept.indexOf(run.offer.picked);
  if (i >= 0) run.kept.splice(i, 1);
  run.offer.picked = null;
}

/** Turns Time Bank carries out of a passed level: the turns to spare, capped. */
export function timeBankAfterPass(state) {
  return Math.min(TIME_BANK_CAP, Math.max(0, turnLimit(state) - state.turns));
}

/** Whether Safety Net saves a miss: short of the goal by at most its share. */
export function netSaves(goal, score) {
  return score < goal && score >= goal - Math.floor(goal * SAFETY_NET_SHARE);
}

/** Whether the run's Safety Net is there to catch this miss. */
export function netCatches(run, goal, score) {
  return !!(run && run.kept.includes('safety-net') && !run.netUsed && netSaves(goal, score));
}

/**
 * A level begins on a fresh state: the actives are unused, any offer is spent, the passives go on, the turns
 * (Extra Turn, the bank) are added and the placed relics land on random unlocked tiles that hold nothing yet.
 * rand is for the placements (tests pass their own).
 */
export function beginRelicLevel(run, state, level, rand = Math.random) {
  run.level = level;
  run.used = {};
  run.offer = null;
  const has = (id) => run.kept.includes(id);
  const p = { ...emptyPerk(), ...(state.perk || {}), squares: {}, squareCard: {}, stickers: {}, log: [] };
  for (const [id, flag] of Object.entries(PASSIVE_FLAGS)) if (has(id)) p[flag] = true;
  if (has('choice-draw')) state.rules = { ...(state.rules || {}), choiceDraws: true };
  run.banked = has('time-bank') ? Math.min(TIME_BANK_CAP, run.bank || 0) : 0; // what the bank adds to this level, for the note
  run.bank = 0;
  p.extraTurns = (has('extra-turn') ? 1 : 0) + run.banked;
  // placements: a cell takes one mark at most
  const size = sizeOf(state);
  const taken = new Set();
  const pick = () => {
    const pool = state.board.map((_, i) => i).filter((i) => !isLocked(state, i) && state.board[i] !== WILD && !taken.has(i));
    if (!pool.length) return null;
    const cell = pool[Math.floor(rand() * pool.length)];
    taken.add(cell);
    return cell;
  };
  if (has('premium-squares')) {
    for (const [cell, mult] of Object.entries(PREMIUM_SQUARES[size] || PREMIUM_SQUARES[5])) {
      p.squares[cell] = mult;
      p.squareCard[cell] = 'premium-squares';
      taken.add(Number(cell));
    }
  }
  if (has('power-pair')) {
    const a = pick();
    const b = pick();
    if (a !== null) {
      p.squares[a] = 2;
      p.squareCard[a] = 'power-pair';
    }
    if (b !== null) {
      p.squares[b] = 3;
      p.squareCard[b] = 'power-pair';
    }
  }
  if (has('triple-up')) {
    const c = pick();
    if (c !== null) {
      p.squares[c] = 3;
      p.squareCard[c] = 'triple-up';
    }
  }
  if (has('sticker')) {
    const c = pick();
    if (c !== null) p.stickers[c] = 5;
  }
  p.doubleWord = has('double-word') ? pick() : null;
  p.bonusLine = has('bonus-line') ? { axis: rand() < 0.5 ? 'row' : 'col', index: Math.floor(rand() * size) } : null;
  state.perk = p;
  return state;
}

/** Where a placed relic landed this level, in words, for the relics sheet ('' for one that found no tile). */
export function placementText(id, state) {
  const p = state.perk || {};
  const g = gridOfState(state);
  const at = (cell) => `row ${g.rowOf(Number(cell)) + 1}, column ${g.colOf(Number(cell)) + 1}`;
  const by = (card, mult) => Object.keys(p.squares || {}).filter((c) => (p.squareCard || {})[c] === card && (mult === undefined || p.squares[c] === mult));
  switch (id) {
    case 'sticker': {
      const cells = Object.keys(p.stickers || {});
      return cells.length ? `+5 at ${at(cells[0])}` : 'No tile free for it';
    }
    case 'power-pair': {
      const two = by('power-pair', 2);
      const three = by('power-pair', 3);
      const parts = [];
      if (two.length) parts.push(`×2 at ${at(two[0])}`);
      if (three.length) parts.push(`×3 at ${at(three[0])}`);
      return parts.length ? parts.join(' · ') : 'Both squares have paid';
    }
    case 'triple-up': {
      const cells = by('triple-up');
      return cells.length ? `×3 at ${at(cells[0])}` : 'Its square has paid';
    }
    case 'premium-squares': {
      const n = by('premium-squares').length;
      return n ? `${n} square${n === 1 ? '' : 's'} still to pay` : 'Every square has paid';
    }
    case 'double-word':
      return p.doubleWord !== null && p.doubleWord !== undefined ? `W×2 at ${at(p.doubleWord)}` : 'Paid this level';
    case 'bonus-line':
      return p.bonusLine ? `${p.bonusLine.axis === 'row' ? 'Row' : 'Column'} ${p.bonusLine.index + 1}` : '';
    default:
      return '';
  }
}

/** The notes written over the board for the placed relics a player has to find: Bonus Line's line and Double Word's tile. */
export function levelNotes(state) {
  const p = state.perk;
  if (!p) return [];
  const out = [];
  if (p.bonusLine) out.push(`+${BONUS_LINE_PTS} for every word along ${p.bonusLine.axis === 'row' ? 'row' : 'column'} ${p.bonusLine.index + 1}`);
  if (p.doubleWord !== null && p.doubleWord !== undefined) out.push('W×2: the first word through it scores its letters twice');
  return out;
}

export const isRelicActive = (id) => !!RELIC_BY_ID[id] && RELIC_BY_ID[id].kind === 'active';

/**
 * Why an active relic cannot be used now, or '' when it can. ctx: { historyLength, moves } as for the cards.
 * Used this level, the board's own refusals (through the card's playBlock for the card-backed ones), and this
 * mode's own: Mulligan before the first move, Second Wind with a move to take back, Letter Change with an
 * unlocked letter to change.
 */
export function relicBlock(run, id, state, ctx = {}) {
  const r = RELIC_BY_ID[id];
  if (!r) return 'Unknown relic';
  if (r.kind !== 'active') return 'Always on';
  if (run && run.used && run.used[id]) return 'Used this level';
  switch (id) {
    case 'mulligan': { // as Fresh Deal: a redeal would drop a lock, so a locked tile rules it out too
      const moves = ctx.moves !== undefined ? ctx.moves : ctx.historyLength;
      if (state.locked.length) return 'Not once a tile is locked';
      return state.turns === 0 && state.words.length === 0 && !(moves > 0) ? '' : 'Only before the first move';
    }
    case 'second-wind':
      return ctx.historyLength > 0 ? '' : 'Nothing to take back';
    case 'letter-change':
      return state.board.some((ch, i) => ch !== WILD && !isLocked(state, i)) ? '' : 'No unlocked tile';
    default:
      return CARD_BY_ID[id] ? playBlock(id, state, ctx) : '';
  }
}

/** The letters on unlocked tiles with how many of each, for Letter Change's first pick. */
export function changeableLetters(state) {
  const counts = {};
  state.board.forEach((ch, i) => {
    if (ch !== WILD && !isLocked(state, i)) counts[ch] = (counts[ch] || 0) + 1;
  });
  return LETTERS.filter((l) => counts[l]).map((l) => ({ letter: l, count: counts[l] }));
}
