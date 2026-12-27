// Round and game flow plus localStorage persistence. No DOM access; ui.js renders this.

import { createState, applyAction, encodeAction, allGoalsHold, scoreBreakdown, gameScore, BID_MIN, BID_MAX, ROUNDS_PER_GAME } from './engine.js';
import { mulberry32, randomSeed, shuffle } from './rng.js';
import { dailySpec, dailyKey, shiftDay, DAILY_FIRST } from './daily.js';
import { queueResult, bestTwistScores } from './leaderboard.js';

export const STORAGE_KEY = 'gridbid.v1'; // kept through the rename so saved progress survives

/** The daily grids' generation: raised when every day's grid is redrawn, so the days played under the old grids open again (the scores stay in the history). */
export const DAILY_EPOCH = 2;
/** Bumped when the boards changed meaning (3: the score boards' second mode is Twist, not perk runs; 4: no level boards; 5: the twist bests rebuilt without a run's boards; 6: a day opened again by a reset posts again): a save from before has its perk-run and level posts and their cached rows dropped once, and its twist bests (and such days) posted again. */
export const LB_EPOCH = 6;

/**
 * A word game in progress is saved in a slot of its own kind, so a Single or Multi Round, a challenge and a
 * daily grid can all be in progress at once without one giving up another: wordGame (Single and Multi Round),
 * challengeGame, dailyGame.
 */
export const GAME_SLOTS = ['wordGame', 'challengeGame', 'dailyGame'];
export function gameSlot(mode) {
  return mode === 'challenge' ? 'challengeGame' : mode === 'daily' ? 'dailyGame' : mode === 'tutorial' ? 'tutorialGame' : 'wordGame'; // the tutorial's slot is never written: a guided game is not saved
}
export const HISTORY_LIMIT = 50;

export function defaultStore() {
  return {
    seen: [],
    gamesPlayed: 0,
    bestTotal: null,
    history: [],
    beatPar: [],
    settings: { numerals: false, practice: false, showWords: false, sound: true, gridBot: true }, // practice: Undo on, nothing counted; showWords: its word list; gridBot: the computer's line on each daily grid
    currentGame: null,
    word: { gamesPlayed: 0, best: null, history: [], dailyEpoch: DAILY_EPOCH },
    wordGame: null, // a Single or Multi Round in progress
    challengeGame: null, // a challenge in progress
    dailyGame: null, // a daily grid in progress
    leaderboard: { playerId: null, name: null, status: 'unasked', pending: [], removals: [], rename: null }, // who this device is on the leaderboard, and what still has to reach it
    lbCache: {}, // the last rows fetched of each leaderboard, so the sheet opens with them (js/leaderboard.js)
    lbEpoch: LB_EPOCH,
  };
}

export function loadStore(storage = globalThis.localStorage) {
  try {
    const raw = storage && storage.getItem(STORAGE_KEY);
    if (!raw) return defaultStore();
    const parsed = JSON.parse(raw);
    const store = { ...defaultStore(), ...parsed, settings: { ...defaultStore().settings, ...(parsed.settings || {}) }, word: { ...defaultStore().word, ...(parsed.word || {}) } };
    if (parsed.settings && parsed.settings.practice === undefined && parsed.settings.showWords) store.settings.practice = true; // the word list used to be practice mode itself
    if (((parsed.word && parsed.word.dailyEpoch) || 1) < DAILY_EPOCH) migrateDailies(store);
    if ((parsed.lbEpoch || 1) < LB_EPOCH) migrateScoreBoards(store); // its own marker: a save already on the daily epoch may still hold the old posts
    return store;
  } catch {
    return defaultStore();
  }
}

/**
 * The daily grids were redrawn (the twists): every day opens again on this device, the grid in progress goes,
 * the daily scores still to post, the cached daily boards and the per-board bests of the old daily grids go with it
 * (the server's rows are cleared too). The games stay in the history and the stats.
 */
export function migrateDailies(store, today = dailyKey()) {
  store.word.dailies = {};
  delete store.word.daily;
  delete store.word.gridBot; // GridBot's lines were for the old grids
  if (store.word.boards) for (let key = DAILY_FIRST, n = 0; key <= today && n < 20000; key = shiftDay(key, 1), n++) { // the per-board bests of the old grids: the seeds stay, the boards do not (the cap only guards a wild clock)
    const spec = dailySpec(key);
    delete store.word.boards[`${spec.seed}:${spec.drawSeed}`];
  }
  store.dailyGame = null;
  if (store.leaderboard && Array.isArray(store.leaderboard.pending)) store.leaderboard.pending = store.leaderboard.pending.filter((p) => !p || p.kind !== 'daily');
  for (const k of Object.keys(store.lbCache || {})) if (k.startsWith('daily:')) delete store.lbCache[k];
  store.word.dailyEpoch = DAILY_EPOCH;
  return store;
}

/**
 * The score boards' second mode changed meaning with the twists (perk runs before, boards played with a twist now,
 * kept per twist): a post to it without a twist id would land nowhere it belongs, and the cached rows of those boards
 * would open under the wrong label. Both go, once; the twist bests the stats keep are posted again, per twist. The
 * level boards went with the runs' public boards (17 Dec 2026): a level post and its cached rows go the same way. The
 * stored twist bests are rebuilt from the boards that may post (a build of 17 Dec let a Multi Round run carry a twist, and
 * its boards had set them): the history holds the last 200 boards and the twists are younger than that, so nothing is lost.
 */
export function migrateScoreBoards(store) {
  if (store.word) {
    const tb = {};
    for (const g of store.word.history || []) {
      if (!g || !g.twist || g.shared || g.mode === 'levels' || typeof g.score !== 'number') continue; // a board from a link and a run's board never post
      const k = `${g.size === 6 ? 6 : 5}:${g.twist}`;
      if (tb[k] == null || g.score > tb[k]) tb[k] = g.score;
    }
    store.word.twistBests = tb;
  }
  if (store.leaderboard && Array.isArray(store.leaderboard.pending)) {
    // every Twist post waiting goes (a perk run's score under the old meaning, a twisted daily's from before the board was
    // kept per twist, or a run's twisted board), as does a level post; the twist bests as rebuilt are queued again, one per size and twist
    store.leaderboard.pending = store.leaderboard.pending.filter((p) => !p || !(p.kind === 'level' || (p.kind === 'score' && p.perks)));
    if (store.leaderboard.status === 'named') {
      for (const [k, best] of Object.entries(bestTwistScores(store.word))) {
        const [size, twist] = k.split(':');
        queueResult(store.leaderboard.pending, { size: Number(size), kind: 'score', perks: true, twist, value: best });
      }
    }
  }
  if (store.word && store.word.dailyPosted) {
    // the build of 18 Dec kept a day opened again by a reset off its boards (`word.dailyPosted`, day → the first score): such a day
    // counts like any other now (its day's board, and a plain day the personal best and the Base board; a twisted day's twist best
    // was rebuilt above), the server keeping the greater score, so the days marked are queued once more and the marks go
    const named = store.leaderboard && Array.isArray(store.leaderboard.pending) && store.leaderboard.status === 'named';
    const recs = store.word.dailies || {};
    const raised = new Set();
    for (const day of Object.keys(store.word.dailyPosted)) {
      const r = recs[day];
      if (!r || typeof r.score !== 'number' || r.score < 0) continue; // an older build's abandoned day, or a day without a record, has nothing to post (a day given up is scored as it stands)
      const size = r.size === 6 ? 6 : 5;
      if (named) queueResult(store.leaderboard.pending, { kind: 'daily', day, size, value: r.score });
      if (dailySpec(day).twist) continue;
      const bk = size === 6 ? 'best6' : 'best';
      if (store.word[bk] == null || r.score > store.word[bk]) { store.word[bk] = r.score; raised.add(size); }
    }
    if (named) for (const size of raised) queueResult(store.leaderboard.pending, { size, kind: 'score', perks: false, value: store.word[size === 6 ? 'best6' : 'best'] });
    delete store.word.dailyPosted;
  }
  for (const k of Object.keys(store.lbCache || {})) if (/^score:\d+:perks(:|$)/.test(k) || k.startsWith('level:')) delete store.lbCache[k];
  store.lbEpoch = LB_EPOCH;
  return store;
}

export function saveStore(store, storage = globalThis.localStorage) {
  try {
    if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // storage full or unavailable: the game still plays
  }
}

/** Pick 5 puzzle ids not yet seen on this device, in random order. Resets the seen list when the bank runs low. */
export function pickPuzzleIds(bank, seen, rng = Math.random) {
  const seenSet = new Set(seen);
  let pool = bank.puzzles.filter((p) => !seenSet.has(p.id)).map((p) => p.id);
  if (pool.length < ROUNDS_PER_GAME) pool = bank.puzzles.map((p) => p.id);
  shuffle(pool, rng);
  return pool.slice(0, ROUNDS_PER_GAME);
}

export function findPuzzle(bank, id) {
  return bank.puzzles.find((p) => p.id === id);
}

export function newGame(bank, store) {
  const rng = mulberry32(randomSeed());
  const ids = pickPuzzleIds(bank, store.seen, rng);
  const rounds = ids.map((id) => {
    const p = findPuzzle(bank, id);
    const drawSeed = randomSeed();
    const state = createState(p.board, p.bag, drawSeed);
    return { puzzleId: id, drawSeed, bid: null, state, actions: [], status: 'bid', score: 0, breakdown: null };
  });
  return { startedAt: new Date().toISOString(), rounds, index: 0 };
}

export function currentRound(game) {
  return game.rounds[game.index];
}

export function lockBid(round, bid) {
  if (round.status !== 'bid') throw new Error('Bid already locked');
  if (!Number.isInteger(bid) || bid < BID_MIN || bid > BID_MAX) throw new Error('Bid out of range');
  round.bid = bid;
  round.status = 'play';
}

/**
 * Apply one action to the current round. Returns { state, solved, bust }.
 * The round ends solved when both goals hold, or bust when the turn counter reaches the bid unsolved.
 */
export function playAction(round, puzzle, action) {
  if (round.status !== 'play') throw new Error('Round is not in play');
  const state = applyAction(round.state, action);
  round.state = state;
  round.actions.push(encodeAction(action));
  const solved = allGoalsHold(state.board, puzzle.goals);
  let bust = false;
  if (solved) finishRound(round, puzzle, state.turns);
  else if (state.turns >= round.bid) {
    bust = true;
    finishRound(round, puzzle, state.turns + 1);
  }
  return { state, solved, bust };
}

export function giveUp(round, puzzle) {
  if (round.status !== 'play') throw new Error('Round is not in play');
  finishRound(round, puzzle, round.bid + 1);
}

function finishRound(round, puzzle, turns) {
  const b = scoreBreakdown(round.bid, puzzle.par, turns);
  round.status = b.bust ? 'bust' : 'solved';
  round.turns = b.bust ? null : turns;
  round.score = b.score;
  round.breakdown = b;
}

export function runningTotal(game) {
  return gameScore(game.rounds.map((r) => r.score || 0));
}

export function isGameOver(game) {
  return game.index >= game.rounds.length - 1 && currentRound(game).status !== 'bid' && currentRound(game).status !== 'play';
}

export function advanceRound(game) {
  if (game.index < game.rounds.length - 1) game.index++;
}

/** Summary stored in history and used for the share line. */
export function summarizeGame(game, bank) {
  const rounds = game.rounds.map((r) => {
    const p = findPuzzle(bank, r.puzzleId);
    return { puzzleId: r.puzzleId, drawSeed: r.drawSeed, bid: r.bid, par: p.par, turns: r.turns, score: r.score, bust: r.status === 'bust', actions: r.actions };
  });
  return { at: new Date().toISOString(), total: gameScore(rounds.map((r) => r.score)), rounds };
}

/** "GridLock 437 (8/8, 9/8, 7/7, bust, 10/10)" with bid/par per round. */
export function shareLine(summary, title = 'GridLock') {
  const parts = summary.rounds.map((r) => (r.bust ? 'bust' : `${r.bid}/${r.par}`));
  return `${title} ${summary.total} (${parts.join(', ')})`;
}

/** Record a finished game into the store (seen ids, counts, best, history, beat-par ids). */
export function recordGame(store, summary) {
  for (const r of summary.rounds) {
    if (!store.seen.includes(r.puzzleId)) store.seen.push(r.puzzleId);
    if (!r.bust && r.turns < r.par && !store.beatPar.includes(r.puzzleId)) store.beatPar.push(r.puzzleId);
  }
  store.gamesPlayed++;
  const isBest = store.bestTotal === null || summary.total > store.bestTotal;
  if (isBest) store.bestTotal = summary.total;
  store.history.unshift({ at: summary.at, total: summary.total, rounds: summary.rounds.map((r) => ({ puzzleId: r.puzzleId, drawSeed: r.drawSeed, bid: r.bid, par: r.par, turns: r.turns, score: r.score, bust: r.bust })) });
  store.history = store.history.slice(0, HISTORY_LIMIT);
  store.currentGame = null;
  return isBest;
}
