// Challenges: 5x5 boards with a twist, each passed by reaching a fixed target score, and a Marathon over them
// all (every challenge beaten, in as few plays as can be). The board is dealt afresh every time (from a seed the game draws, under the challenge's deal rule) and
// the draws are random too, so only the twist is fixed; there is no undo. A twist is one of: a perk card's effect on for the whole
// board (state.perk flags, squares, stickers), a deal rule (which letters the board and the bag hold, wild
// tiles, locked tiles), or a rule the engine enforces from state.rules (turns, the moves allowed and what
// they cost, which words count). Pure data and helpers, used by the game, the Challenges page and the
// calibration bot.

import { LETTERS, LETTER_COUNTS, LETTER_VALUES, WILD, createWordState, scoreWord, cellKey } from './words.js';
import { emptyPerk } from './perks.js';
import { mulberry32, shuffle } from './rng.js';
import { TARGETS } from './challenge-targets.js';

export const VOWELS = ['A', 'E', 'I', 'O', 'U'];
const CONSONANTS = LETTERS.filter((ch) => !VOWELS.includes(ch));
const ONE_POINT = LETTERS.filter((ch) => LETTER_VALUES[ch] === 1);

/**
 * The Marathon: every challenge beaten in one run. The tier is the number of plays it took: gold, silver or bronze
 * within these counts, a Completed ribbon for a run that took more. There is no limit: a run ends when every
 * challenge is beaten, or when it is given up.
 */
export const MARATHON = {
  tiers: [['gold', 75], ['silver', 100], ['bronze', 150]], // the tier a run that finished within this many plays earns
};
export const TIER_NAMES = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze', completed: 'Completed' };
export const TIER_RANK = { completed: 0, bronze: 1, silver: 2, gold: 3 };

/**
 * The catalogue. tag is the twist in a line (shown in the list and over the board), text says a little
 * more. rules go into state.rules, perk into state.perk, deal shapes the board and the bag. The target to pass comes
 * from challenge-targets.js.
 */
const LIST = [
  // a perk card's effect on for the whole board
  { id: 'slant-bonus', name: 'Diagonal Dividend', tag: 'Every diagonal word scores +5', text: 'Diagonal Dividend is on for the whole board: +5 for every word locked along a diagonal.', perk: { diagonal: true } },
  { id: 'corner-cutter', name: 'Corner Cutter', tag: 'Tiles swap with diagonal neighbours too', text: 'Corner Cutter is on for the whole board: drag a tile corner to corner as well as sideways.', perk: { diagonalSwap: true } },
  { id: 'open-field', name: 'Open Field', tag: '+5 for every word that uses no locked tile', text: 'Open Field is on for the whole board. Spreading out pays; so does the tile ladder, and the two pull against each other.', perk: { openField: true, openFieldPts: 5 } },
  { id: 'crossroads', name: 'Crossroads', tag: '+3 for every word that reuses a locked tile', text: 'Crossroads is on for the whole board: weave a crossword and every crossing pays.', perk: { crossroads: true, crossroadsPts: 3 } },
  { id: 'small-change', name: 'Short Stack', tag: '+5 for every 3-letter word', text: 'Short Stack is on for the whole board, paying +5 here: many quick words against a few long ones.', perk: { shortStack: true, shortStackPts: 5 } },
  { id: 'long-haul', name: 'Long Haul', tag: '+8 for every 5-letter word', text: 'Long Haul is on for the whole board: a word that spans a whole line pays +8 on top of its length bonus.', perk: { longHaul: true } },
  { id: 'clairvoyant', name: 'Clairvoyant', tag: 'The next draw is always known', text: 'Peek is on for the whole board: the bag panel shows the next letter in the bag, and the hold menu what each tile\'s Draw would bring (never its own letter).', perk: { peek: true } },
  { id: 'pick-of-three', name: 'Choice Draw', tag: 'Every draw offers three letters; keep one', text: 'Choice Draw is on for every Draw: three letters are shown and one stays. A draw still costs its turn.', perk: { choiceDraw: true }, rules: { choiceDraws: true } },
  { id: 'hot-spots', name: 'Hot Spots', tag: '+5 for every word through a marked tile', text: 'Four tiles carry a Gold Sticker from the start: every word through one of them scores +5, every time.', perk: { stickers: { 6: 5, 8: 5, 16: 5, 18: 5 } } },
  { id: 'premium-squares', name: 'Premium Squares', tag: '×3 corners and ×2 squares, each paying once', text: 'Letter squares are laid before play: ×3 in the corners, ×2 in the middle of each side and at the centre. Each pays once, when a word locks its tile.', perk: { squares: { 0: 3, 4: 3, 20: 3, 24: 3, 2: 2, 10: 2, 14: 2, 22: 2, 12: 2 } } },
  { id: 'three-jokers', name: 'Three Jokers', tag: 'Three wild tiles from the start; they score 0', text: 'Three tiles are wild before the first move. A wild fits any word and scores nothing, so the points must come from the letters around it.', deal: { wilds: [6, 13, 16] } }, // not three on one line: a pattern with three wilds reads as no word
  { id: 'blitz', name: 'Blitz', tag: '13 turns instead of 20', text: 'Thirteen turns. The tile ladder is out of reach, so every lock has to be worth it.', rules: { turns: 13 } },
  // the letters and the bag
  { id: 'drought', name: 'Drought', tag: 'No vowels are dealt; the bag has them', text: 'The board is dealt with no A, E, I, O or U. The bag is as usual, so the vowels have to be drawn in.', deal: { boardNot: VOWELS } },
  { id: 'dry-well', name: 'Dry Well', tag: 'The bag holds consonants only', text: 'A normal board, but every Draw brings a consonant.', deal: { bagOnly: CONSONANTS } },
  { id: 'vowel-flood', name: 'Vowel Flood', tag: 'The bag holds vowels only', text: 'A normal board, but every Draw brings an A, E, I, O or U.', deal: { bagOnly: VOWELS } },
  { id: 'heavy-metal', name: 'Heavy Metal', tag: 'The bag holds only letters worth 4 or more', text: 'Every Draw brings an F, H, V, W, Y, K, J, X, Q or Z. Big points, if you can place them.', deal: { bagSet: { F: 3, H: 3, V: 3, W: 3, Y: 3, K: 3, J: 2, X: 2, Q: 2, Z: 2 } } },
  { id: 'penny-tiles', name: 'Penny Tiles', tag: 'Only 1-point letters, on the board and in the bag', text: 'Nothing but A, E, I, O, U, L, N, S, T and R. The points come from word length and the tile ladder.', deal: { boardOnly: ONE_POINT, bagOnly: ONE_POINT } },
  { id: 'what-you-see', name: 'What You See', tag: 'The bag is empty: no draws', text: 'The 25 letters dealt are all you get. Slide, swap and nudge them into words.', deal: { bagEmpty: true } },
  { id: 'quandary', name: 'Quandary', tag: 'Three Qs on the board and no U anywhere', text: 'Three Qs, and not a U on the board or in the bag. QAT, QOPH, FAQIR and TRANQ are in the list.', deal: { qs: 3 } },
  { id: 'stamp', name: 'Stamp', tag: 'Every draw is an S', text: 'The bag holds nothing but S. Plurals everywhere, and a plural cannot be locked over the word it comes from.', deal: { bagSet: { S: 30 } } },
  // which words count
  { id: 'no-shorties', name: 'No Shorties', tag: 'Only words of 4 or more letters count', text: 'Three-letter words cannot be locked.', rules: { words: { minLen: 4 } } },
  { id: 'full-lines', name: 'Full Lines', tag: 'Only 5-letter words count', text: 'A word has to fill its whole row, column or diagonal.', rules: { words: { exactLen: 5 } } },
  { id: 'mirror', name: 'Mirror', tag: 'Only backwards words count', text: 'Words are read right to left along a row or a diagonal (up or down, either way), and bottom to top along a column.', rules: { words: { backward: true } } },
  { id: 'slant', name: 'Slant', tag: 'Only diagonal words count', text: 'Rows and columns do not count: only the diagonals.', rules: { words: { lines: 'diag' } } },
  { id: 'bullseye', name: 'Bullseye', tag: 'Every word must pass through the centre tile', text: 'Four lines cross the centre: its row, its column and the two long diagonals. Every word uses the centre tile.', rules: { words: { through: 12 } } },
  { id: 'chain-reaction', name: 'Chain Reaction', tag: 'After the first word, every word must cross a locked word', text: 'Like a crossword: every new word reuses at least one locked tile.', rules: { words: { chain: true } } },
  { id: 'fresh-tiles', name: 'Fresh Tiles', tag: 'A word may use no locked tile', text: 'No crossing and no reuse: every word is laid on fresh tiles only.', rules: { words: { fresh: true } } },
  { id: 'twins', name: 'Twins', tag: 'Only words with a double letter count', text: 'BALL, SEEN, TOOTH: a word needs the same letter twice in a row.', rules: { words: { doubleLetter: true } } },
  // the moves and the board
  { id: 'conveyor', name: 'Conveyor', tag: 'The only moves are slides, then Lock', text: 'Rows and columns slide; nothing else moves, and nothing is drawn.', rules: { moves: ['slide'] }, deal: { qNeedsU: true } },
  { id: 'boulders', name: 'Boulders', tag: 'Five tiles are locked from the start', text: 'Five tiles belong to no word and never move; words may still run through them. They count as locked tiles for the ladder.', deal: { boulders: [1, 8, 12, 16, 23] } },
  { id: 'build-around', name: 'Build Around', tag: 'WALTZ is locked across the middle, its points banked', text: 'The middle row starts as the locked word WALTZ, worth 32. Everything else is built through or around it.', deal: { lockedWord: { row: 2, word: 'WALTZ' } } },
];

/** The kinds of twist, in the order the page and the rulebook list them. */
export const GROUPS = [
  { id: 'bonus', name: 'Bonus points' },
  { id: 'letters', name: 'Letters and draws' },
  { id: 'words', name: 'Which words count' },
  { id: 'board', name: 'The board and the moves' },
];
const GROUP_OF = {
  'slant-bonus': 'bonus', 'open-field': 'bonus', crossroads: 'bonus', 'small-change': 'bonus', 'long-haul': 'bonus', 'hot-spots': 'bonus', 'premium-squares': 'bonus',
  clairvoyant: 'letters', 'pick-of-three': 'letters', drought: 'letters', 'dry-well': 'letters', 'vowel-flood': 'letters', 'heavy-metal': 'letters', 'penny-tiles': 'letters', 'what-you-see': 'letters', quandary: 'letters', stamp: 'letters',
  'no-shorties': 'words', 'full-lines': 'words', mirror: 'words', slant: 'words', bullseye: 'words', 'chain-reaction': 'words', 'fresh-tiles': 'words', twins: 'words',
  'corner-cutter': 'board', 'three-jokers': 'board', blitz: 'board', conveyor: 'board', boulders: 'board', 'build-around': 'board',
};
/** The catalogue in the page's order: by kind of twist, then as listed above. */
export const CHALLENGES = GROUPS.flatMap((g) => LIST.filter((c) => GROUP_OF[c.id] === g.id).map((c) => ({ size: 5, ...c, group: g.id, target: TARGETS[c.id] ?? null })));
export const CHALLENGE_BY_ID = Object.fromEntries(CHALLENGES.map((c) => [c.id, c]));

/** One weighted draw from a bag (counts per letter), with the generator; null when the bag is empty. Not the engine's draw. */
function takeFromBag(bag, rng, skip = []) {
  const pool = LETTERS.filter((ch) => bag[ch] > 0 && !skip.includes(ch));
  const total = pool.reduce((a, ch) => a + bag[ch], 0);
  if (!total) return null;
  let pick = Math.floor(rng() * total);
  for (const ch of pool) {
    if (pick < bag[ch]) {
      bag[ch]--;
      return ch;
    }
    pick -= bag[ch];
  }
  return null;
}

/**
 * The board and the bag a challenge starts from: dealt from a seed with the challenge's deal rule applied, plus
 * any tiles locked (and word banked) before play: { board, bag, locked, words, score }.
 */
export function dealChallenge(ch, seed) {
  const d = ch.deal || {};
  const size = ch.size || 5;
  const cells = size * size;
  const rng = mulberry32(seed >>> 0);
  const tiles = [];
  for (const [letter, n] of Object.entries(LETTER_COUNTS)) for (let k = 0; k < n; k++) tiles.push(letter);
  const fits = d.boardOnly ? (t) => d.boardOnly.includes(t) : d.boardNot ? (t) => !d.boardNot.includes(t) : () => true;
  let board;
  let rest;
  // qNeedsU: a board with a Q and no U is discarded and the tiles are dealt again (the same generator runs on, so a seed still deals one board); a few draws at most
  for (let draw = 0; ; draw++) {
    shuffle(tiles, rng);
    board = [];
    rest = [];
    for (const t of tiles) {
      if (board.length < cells && fits(t)) board.push(t);
      else rest.push(t);
    }
    if (board.length < cells) throw new Error(`${ch.id}: not enough tiles for the board`);
    if (!d.qNeedsU || !board.includes('Q') || board.includes('U') || draw >= 50) break;
  }
  const bag = {};
  for (const letter of LETTERS) bag[letter] = 0;
  for (const t of rest) bag[t]++;
  if (d.bagOnly) for (const letter of LETTERS) if (!d.bagOnly.includes(letter)) bag[letter] = 0;
  if (d.bagEmpty) for (const letter of LETTERS) bag[letter] = 0;
  if (d.bagSet) {
    for (const letter of LETTERS) bag[letter] = 0;
    Object.assign(bag, d.bagSet);
  }
  const giveBack = (cell) => {
    if (board[cell] !== WILD && !d.bagOnly && !d.bagEmpty && !d.bagSet) bag[board[cell]]++;
  };
  if (d.wilds) for (const cell of d.wilds) {
    giveBack(cell);
    board[cell] = WILD;
  }
  if (d.qs) {
    // that many Qs on the board (on cells the seed picks), and no U on the board or in the bag
    const have = board.filter((t) => t === 'Q').length;
    const spots = shuffle(board.map((_, i) => i).filter((i) => board[i] !== 'Q'), rng).slice(0, Math.max(0, d.qs - have));
    for (const cell of spots) {
      giveBack(cell);
      board[cell] = 'Q';
    }
    bag.U = 0;
    for (let i = 0; i < board.length; i++) if (board[i] === 'U') board[i] = takeFromBag(bag, rng, ['U', 'Q']) || 'E';
  }
  let locked = null;
  let words = null;
  let score = 0;
  if (d.lockedWord) {
    const { row, word } = d.lockedWord;
    const line = Array.from({ length: size }, (_, k) => row * size + k);
    line.forEach((cell, k) => {
      giveBack(cell);
      board[cell] = word[k];
      if (bag[word[k]] > 0) bag[word[k]]--;
    });
    locked = line.slice();
    score = scoreWord(board, line);
    words = [{ word, cells: line, key: cellKey(line), score }];
  }
  if (d.boulders) locked = (locked || []).concat(d.boulders.filter((c) => !(locked || []).includes(c)));
  return { board, bag, locked, words, score };
}

/** The play state a challenge starts from: a board and bag dealt from seed under its deal rule, its rules, its perk effects and anything locked before play. drawSeed decides the draws. */
export function challengeState(ch, seed, drawSeed = 0) {
  const { board, bag, locked, words, score } = dealChallenge(ch, seed);
  const state = createWordState(board, bag, drawSeed);
  if (locked) state.locked = locked.slice();
  if (words) state.words = words.map((w) => ({ ...w, cells: w.cells.slice() }));
  state.score = score;
  if (ch.rules) state.rules = JSON.parse(JSON.stringify(ch.rules));
  const d = ch.deal || {};
  if (d.bagOnly || d.bagSet) state.rules = { ...(state.rules || {}), bagOnly: (d.bagOnly || Object.keys(d.bagSet)).slice() }; // a letter the rule keeps out of the bag never goes back in when tossed
  if (ch.perk) {
    const p = ch.perk;
    state.perk = { ...emptyPerk(), ...p, squares: { ...(p.squares || {}) }, squareCard: {}, stickers: { ...(p.stickers || {}) }, log: [] };
  } else if (ch.rules && ch.rules.rotor) state.perk = emptyPerk(); // the rotation is a perk action; the engine wants a record to write into
  return state;
}

/** Whether a score passes a challenge (never while it has no target). */
export function passes(ch, score) {
  return ch.target != null && score >= ch.target;
}

/**
 * The device's challenge records, id → { best, plays, at, scores } (every score, oldest first, since 31 Dec 2026; a record
 * from before has none until its next play, when the game history fills them in; one from before pass/fail may carry a
 * trophy, unused now), from the word stats.
 */
export function challengeRecords(word) {
  return (word && word.challenges && typeof word.challenges === 'object' && word.challenges) || {};
}

/**
 * The scores a challenge's record covers: its own list, or for a record from before the list was kept, the challenge's
 * boards still in the game history (the last 200 boards; fewer than its plays once older ones have dropped off), oldest
 * first, plus its best when none of them scored it (its board has dropped off; a real play too, so one passed long ago never reads as never won).
 */
export function challengeScores(word, id) {
  const r = challengeRecords(word)[id];
  if (!r) return [];
  if (Array.isArray(r.scores)) return r.scores.filter(Number.isFinite);
  const hist = (word && Array.isArray(word.history) && word.history) || [];
  const scores = hist.filter((e) => e && e.challenge === id && Number.isFinite(e.score)).map((e) => e.score).reverse();
  if (Number.isFinite(r.best) && !scores.includes(r.best)) scores.push(r.best);
  return scores;
}

/**
 * A challenge's figures for its row on the page: { best, plays, avg, won } (the mean score and the share of plays that
 * reached the target, in whole numbers, over the scores the record covers; both null while that is a single play of
 * several, which says nothing; the share rounds to 1–99 unless every play or none passed, so it never gainsays the pass
 * mark), or null before the first play.
 */
export function challengeFigures(ch, word) {
  const r = challengeRecords(word)[ch.id];
  if (!r || r.best == null) return null;
  const plays = r.plays || 0;
  const scores = challengeScores(word, ch.id);
  const n = scores.length;
  const known = n >= 2 || (n > 0 && n >= plays);
  const wins = scores.filter((s) => passes(ch, s)).length;
  return {
    best: r.best,
    plays,
    avg: known ? Math.round(scores.reduce((a, s) => a + s, 0) / n) : null,
    won: known ? (wins === 0 ? 0 : wins === n ? 100 : Math.min(99, Math.max(1, Math.round((100 * wins) / n)))) : null,
  };
}

/** Whether the device has passed a challenge: its best score reaches the target, so a changed target re-reads every record. */
export function challengePassed(ch, recs) {
  const r = recs[ch.id];
  return !!r && r.best != null && passes(ch, r.best);
}

/** How many of the catalogue the device has passed: { passed, of }. */
export function passCount(word) {
  const recs = challengeRecords(word);
  return { passed: CHALLENGES.filter((c) => challengePassed(c, recs)).length, of: CHALLENGES.length };
}

// ---- the Marathon ----------------------------------------------------------------------------------------

/** The tier a marathon finished in `plays` plays earns: gold, silver or bronze within their counts, completed beyond. */
export function marathonTier(plays, m = MARATHON) {
  for (const [tier, within] of m.tiers) if (plays <= within) return tier;
  return 'completed';
}

/** The marathon in progress from the word stats, or null: { plays, beaten: { id: score }, attempts: { id: count }, startedAt }. */
export function marathonState(word) {
  const m = word && word.marathon;
  return m && typeof m === 'object' && m.beaten && typeof m.beaten === 'object' ? m : null;
}

/** How many of the catalogue a marathon has beaten (a challenge since dropped from the catalogue does not count). */
export function marathonBeaten(m) {
  return CHALLENGES.filter((c) => m.beaten[c.id] !== undefined).length;
}

/** The next challenge a marathon has not beaten, in catalogue order, or null. */
export function marathonNext(m) {
  const c = CHALLENGES.find((x) => m.beaten[x.id] === undefined);
  return c ? c.id : null;
}

/** Start a marathon in the word stats (any run in progress is dropped). */
export function startMarathon(word) {
  word.marathon = { plays: 0, beaten: {}, attempts: {}, startedAt: new Date().toISOString() };
  return word.marathon;
}

/** A marathon that ended: counted among the runs, and kept as the best when its tier (then its plays) beats the best so far. */
function closeMarathon(word, m, tier) {
  word.marathons = word.marathons && typeof word.marathons === 'object' ? word.marathons : { runs: 0, best: null, last: null };
  word.marathons.runs = (word.marathons.runs || 0) + 1;
  const result = { tier, plays: m.plays, beaten: marathonBeaten(m), of: CHALLENGES.length, at: new Date().toISOString() };
  const best = word.marathons.best;
  if (tier && (!best || TIER_RANK[tier] > TIER_RANK[best.tier] || (TIER_RANK[tier] === TIER_RANK[best.tier] && m.plays < best.plays))) word.marathons.best = result;
  word.marathons.last = result;
  word.marathon = null;
  return result;
}

/**
 * A marathon that has beaten every challenge now in the catalogue but is still open (a challenge it had left was
 * dropped in an update) is complete: it closes with its tier and the result is returned; otherwise null.
 */
export function settleMarathon(word) {
  const m = marathonState(word);
  if (!m || marathonBeaten(m) < CHALLENGES.length) return null;
  return closeMarathon(word, m, marathonTier(m.plays));
}

/** The marathon in progress is given up: it ends without a tier. */
export function endMarathon(word) {
  const m = marathonState(word);
  return m ? closeMarathon(word, m, null) : null;
}

/**
 * A play of a challenge under the marathon in progress (score null: a run given up before its end). The play
 * counts unless the challenge is beaten already; a pass beats it; the marathon ends when every challenge is
 * beaten, its tier from the plays used. Returns the standing, { counted, beaten, of, plays, done: null | 'complete', tier },
 * or null without a marathon.
 */
export function marathonPlay(word, ch, score) {
  const m = marathonState(word);
  if (!m || !CHALLENGE_BY_ID[ch.id]) return null;
  let counted = false;
  if (m.beaten[ch.id] === undefined) {
    counted = true;
    m.plays = (m.plays || 0) + 1;
    m.attempts = m.attempts && typeof m.attempts === 'object' ? m.attempts : {};
    m.attempts[ch.id] = (m.attempts[ch.id] || 0) + 1; // the page shows how many it took
    if (score != null && passes(ch, score)) m.beaten[ch.id] = score;
  }
  const s = { counted, beaten: marathonBeaten(m), of: CHALLENGES.length, plays: m.plays, done: null, tier: null };
  if (s.beaten >= s.of) {
    s.done = 'complete';
    s.tier = marathonTier(m.plays);
    closeMarathon(word, m, s.tier);
  }
  return s;
}
