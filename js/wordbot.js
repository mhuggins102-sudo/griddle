// Word-mode bot: plays a board draw-free to set a goal score, and plays the Daily Grid as "GridBot", a
// line the player can replay step by step. Pure functions, runs in Node, in a Web Worker, or on the main
// thread. Works on any board size the engine supports.

import { gridOfState } from './grid.js';
import {
  dealLetters, createWordState, applyWordAction, findWords, lockWord, finalScore, isLocked, isBoardFull, turnLimit,
  isCommonWord, cellKey, DICT_VERSION } from './words.js';
import { dailySpec, applyDailyTwist } from './daily.js';

/**
 * The goal for a level is fixed by the level and the board size: 60, 70, 80… on 5x5 and 100, 115, 130… on
 * 6x6. The board is chosen to fit it: the bot plays a few candidate boards and the game keeps the one
 * whose banked word points (fill bonuses excluded) put the goal closest to the level's share of them,
 * 50% at level 1 and 5 points more per level, with no cap. So a level-1 board is one the bot scores
 * about twice the goal on, a level-11 board one the bot just reaches the goal on, and later levels ask
 * for more than the bot banks; the player's coverage and spare-turn bonuses are what carry a run on.
 */
export const GOAL_SCHEDULE = { 5: { start: 60, step: 10 }, 6: { start: 100, step: 15 } };
export const GOAL_START_PERCENT = 50;
export const GOAL_STEP_PERCENT = 5;
export const CANDIDATE_BOARDS = 6; // boards the bot tries for a level before the closest fit is kept
export function goalPercent(level) {
  return GOAL_START_PERCENT + GOAL_STEP_PERCENT * (level - 1);
}

/** The level goal for a board size. */
export function goalFor(level, size = 5) {
  const { start, step } = GOAL_SCHEDULE[size] || GOAL_SCHEDULE[5];
  return start + step * (Math.max(1, level) - 1);
}

/** The bot's banked points a level's board should have, so that the goal is the level's share of them. */
export function targetBotScore(level, size = 5) {
  return (goalFor(level, size) * 100) / goalPercent(level);
}

/** Of several bot results ({ banked, ... }), the one closest to the target, by banked points. */
export function closestToTarget(results, target) {
  let best = null;
  for (const r of results) if (r && (best === null || Math.abs(r.banked - target) < Math.abs(best.banked - target))) best = r;
  return best;
}

/** The daily bot's vocabulary: the 8000 most common words of the list (the goal bot plays the whole common tier). */
export const DAILY_WORD_RANK_CAP = 8000;

/**
 * Whether the bot may play a word: it must be in the dictionary's common tier (everyday words, so goals stay
 * fair) and, with a rank cap, among the `rankCap` most common words (rank < rankCap; 0 is the most common).
 */
export function wordAllowed(dict, word, rankCap = null) {
  if (!isCommonWord(dict, word)) return false;
  return rankCap === null || rankCap === undefined || dict.get(word) < rankCap;
}

function legal(state, g, move) {
  if (move.type === 'slide') return g.lineCells(move.axis, move.index).filter((c) => !isLocked(state, c)).length >= 2;
  if (move.type === 'swap') return !isLocked(state, g.idx(move.r, move.c)) && !isLocked(state, g.idx(move.r2, move.c2));
  return true; // nudge, including a locked tile (its letter changes)
}

/** How much the bot values each newly locked tile (it steers toward the full-board bonuses). */
const FRESH_TILE_VALUE = 4;

/** Value of locking a candidate now: its points plus credit for each newly locked tile. */
function lockValue(state, cand) {
  const fresh = cand.cells.filter((c) => !state.locked.includes(c)).length;
  return cand.score + fresh * FRESH_TILE_VALUE;
}

/** The most valuable word the bot may lock now (the first of equal value in findWords order). */
function bestLockable(state, dict, rankCap) {
  let best = null;
  let bestValue = -1;
  for (const cand of findWords(state, dict)) {
    if (!cand.lockable || !wordAllowed(dict, cand.word, rankCap)) continue; // the bot plays everyday words only, so goals stay fair
    const v = lockValue(state, cand);
    if (v > bestValue) {
      bestValue = v;
      best = cand;
    }
  }
  return { cand: best, value: bestValue };
}

/** The best move by the value of the best word it makes available (one ply); `cand` is that word. */
function bestMove(state, dict, g, rankCap) {
  let best = null;
  let bestCand = null;
  let bestValue = -1;
  for (const move of g.moves) {
    if (!legal(state, g, move)) continue;
    const next = applyWordAction(state, move);
    const { cand, value } = bestLockable(next, dict, rankCap);
    if (value > bestValue) {
      bestValue = value;
      best = move;
      bestCand = cand;
    }
  }
  return { move: best, value: bestValue, cand: bestCand };
}

/** Two plies: the first move of the best two-move sequence that makes a word available; `cand` is that word. */
function bestMove2(state, dict, g, rankCap, maxFirst = g.moves.length) {
  let best = null;
  let bestCand = null;
  let bestValue = -1;
  let tried = 0;
  for (const move of g.moves) {
    if (!legal(state, g, move)) continue;
    if (tried++ >= maxFirst) break;
    const next = applyWordAction(state, move);
    const r = bestMove(next, dict, g, rankCap);
    if (r.value > bestValue) {
      bestValue = r.value;
      best = move;
      bestCand = r.cand;
    }
  }
  return { move: best, value: bestValue, cand: bestCand };
}

/**
 * Play one board from a ready state (a daily twist's perk record on it is honoured: the words are scored
 * through it, so the bot steers for the twist's points). Returns
 * { score, banked, perkPoints, words, locked, turnsUsed, steps }, where steps records the line played:
 *   { t: 'lock', w, cells, pts, extras, score } — the word, its cells in reading order, the points it
 *     banked (twist points included, as `extras` [{ card, pts }]) and the final score after it;
 *   { t: 'slide'|'swap'|'nudge', m, score, setup, setupPts, instead, insteadPts, twoMoves } — the move m
 *     (as applyWordAction takes it), the final score after it, the word it sets up and that word's points
 *     (`setup`, null when the move set up nothing), the word the bot could have locked instead and its points
 *     (`instead`, null unless the move was chosen over an immediate lock), and twoMoves when the word needs a
 *     second move (the two-ply search found it).
 * Strategy: lock the most valuable available word; otherwise make the move that creates the most valuable
 * word (two plies when one is not enough). Never draws, never goes wild. Deterministic. opts.rankCap limits
 * the vocabulary to the most common words (see wordAllowed); opts.onProgress(state) is called after each step.
 */
export function botPlayState(state0, dict, opts = {}) {
  const rankCap = opts.rankCap === undefined ? null : opts.rankCap;
  const onProgress = opts.onProgress || null;
  let state = state0;
  const g = gridOfState(state);
  const limit = turnLimit(state);
  const steps = [];
  const moveStep = (move, after, setup, instead, twoMoves) => ({
    t: move.type, m: { ...move }, score: finalScore(after),
    setup: setup ? setup.word : null, setupPts: setup ? setup.score : 0,
    instead: instead ? instead.word : null, insteadPts: instead ? instead.score : 0,
    twoMoves });
  while (state.turns < limit) {
    if (isBoardFull(state)) break; // nothing left to lock: keep the unused turns
    const turnsLeft = limit - state.turns;
    const { cand, value } = bestLockable(state, dict, rankCap);
    if (cand) {
      // With turns to spare, see whether one move sets up a clearly better word first.
      let setup = null;
      if (turnsLeft >= 2) {
        const r = bestMove(state, dict, g, rankCap);
        if (r.value > value + 6) setup = r;
      }
      if (!setup) {
        state = lockWord(state, cand);
        steps.push({ t: 'lock', w: cand.word, cells: cand.cells.slice(), pts: cand.score, extras: (cand.extras || []).map((x) => ({ ...x })), score: finalScore(state) });
        if (onProgress) onProgress(state);
        continue;
      }
      state = applyWordAction(state, setup.move);
      steps.push(moveStep(setup.move, state, setup.cand, cand, false));
      if (onProgress) onProgress(state);
      continue;
    }
    if (turnsLeft < 2) break; // one turn left and nothing to lock: a move cannot score
    let r = bestMove(state, dict, g, rankCap);
    let twoMoves = false;
    if (r.value <= 0 && turnsLeft >= 3) {
      r = bestMove2(state, dict, g, rankCap);
      twoMoves = true;
    }
    if (!r.move) break;
    state = applyWordAction(state, r.move);
    steps.push(moveStep(r.move, state, r.cand, null, twoMoves));
    if (onProgress) onProgress(state);
  }
  return { score: finalScore(state), banked: state.score, perkPoints: state.perkPoints || 0, words: state.words.map((w) => ({ word: w.word, score: w.score })), locked: state.locked.length, turnsUsed: state.turns, steps };
}

/** The steps as the old one-line log read them: 'lock WORD pts' and 'move type'. */
function stepLog(steps) {
  return steps.map((s) => (s.t === 'lock' ? `lock ${s.w} ${s.pts}` : `move ${s.t}`));
}

/**
 * Play one board dealt plain (no twist, draw seed 0). Returns { score, banked, perkPoints, words, locked,
 * turnsUsed, steps, log }: botPlayState's result plus the one-line log. The goal bot: the whole common tier.
 */
export function botPlay(board, bag, dict, opts = {}) {
  const r = botPlayState(createWordState(board, bag, 0), dict, { onProgress: opts.onProgress || null });
  return { ...r, log: stepLog(r.steps) };
}

export function botPlaySeed(seed, dict, opts, size = 5) {
  const { board, bag } = dealLetters(seed, size);
  return botPlay(board, bag, dict, opts);
}

/** The five fields a move step carries after its score, in compact order. */
function compactTail(s) {
  return [s.setup === undefined ? null : s.setup, s.setupPts || 0, s.instead === undefined ? null : s.instead, s.insteadPts || 0, s.twoMoves ? 1 : 0];
}

/**
 * Steps as storable arrays (a few hundred bytes a day):
 *   ['L', word, cells, pts, score]
 *   ['S', 'r'|'c', index, dir, score, setup, setupPts, instead, insteadPts, twoMoves (1|0)]
 *   ['W', r, c, r2, c2, score, setup, setupPts, instead, insteadPts, twoMoves]
 *   ['N', r, c, delta, score, setup, setupPts, instead, insteadPts, twoMoves]
 * with null for a missing word. A lock's extras are not stored: replayBot finds them again.
 */
export function compactSteps(steps) {
  return steps.map((s) => {
    if (s.t === 'lock') return ['L', s.w, s.cells.slice(), s.pts, s.score];
    const m = s.m;
    if (s.t === 'slide') return ['S', m.axis === 'row' ? 'r' : 'c', m.index, m.dir, s.score, ...compactTail(s)];
    if (s.t === 'swap') return ['W', m.r, m.c, m.r2, m.c2, s.score, ...compactTail(s)];
    if (s.t === 'nudge') return ['N', m.r, m.c, m.delta, s.score, ...compactTail(s)];
    throw new Error(`unknown bot step ${s.t}`);
  });
}

function expandStep(c) {
  const tail = (i) => ({ setup: c[i] === undefined ? null : c[i], setupPts: c[i + 1] || 0, instead: c[i + 2] === undefined ? null : c[i + 2], insteadPts: c[i + 3] || 0, twoMoves: !!c[i + 4] });
  switch (c[0]) {
    case 'L': return { t: 'lock', w: c[1], cells: c[2].slice(), pts: c[3], score: c[4] };
    case 'S': return { t: 'slide', m: { type: 'slide', axis: c[1] === 'r' ? 'row' : 'col', index: c[2], dir: c[3] }, score: c[4], ...tail(5) };
    case 'W': return { t: 'swap', m: { type: 'swap', r: c[1], c: c[2], r2: c[3], c2: c[4] }, score: c[5], ...tail(6) };
    case 'N': return { t: 'nudge', m: { type: 'nudge', r: c[1], c: c[2], delta: c[3] }, score: c[4], ...tail(5) };
    default: throw new Error(`unknown compact bot step ${c && c[0]}`);
  }
}

/** The inverse of compactSteps (a lock comes back without its extras: replayBot supplies them). */
export function expandSteps(compact) {
  return compact.map(expandStep);
}

/**
 * Replay recorded steps (compact or expanded) from a start state: returns { states, steps } with
 * states[0] the start and states[i + 1] the state after step i, and the steps expanded and re-scored
 * as replayed (a lock's pts and extras from the word found again on the board, every step's score, and a
 * move's setupPts / insteadPts for the words it names, where they can be found). So the plain line
 * replayed on a twisted start carries the twist's scores. Locks are found again through findWords by
 * word and cells; throws when one is not there or cannot be locked.
 */
export function replayBot(state0, compact, dict) {
  const states = [state0];
  const steps = [];
  let state = state0;
  const pointsOf = (st, word) => {
    if (!word) return null;
    const c = findWords(st, dict).find((x) => x.word === word && x.lockable); // findWords is sorted by score: the best placing of the word
    return c ? c.score : null;
  };
  for (const raw of compact) {
    const s = Array.isArray(raw) ? expandStep(raw) : raw;
    if (s.t === 'lock') {
      const key = cellKey(s.cells);
      const cand = findWords(state, dict).find((c) => c.word === s.w && c.key === key);
      if (!cand) throw new Error(`${s.w} is not on those tiles`);
      if (!cand.lockable) throw new Error(cand.reason || `${s.w} cannot be locked`);
      state = lockWord(state, cand);
      steps.push({ ...s, cells: cand.cells.slice(), pts: cand.score, extras: (cand.extras || []).map((x) => ({ ...x })), score: finalScore(state) });
    } else {
      const insteadPts = pointsOf(state, s.instead);
      state = applyWordAction(state, s.m);
      const setupPts = s.twoMoves ? null : pointsOf(state, s.setup); // a two-move setup is not on the board yet
      steps.push({ ...s, m: { ...s.m }, score: finalScore(state), setupPts: setupPts === null ? s.setupPts : setupPts, insteadPts: insteadPts === null ? s.insteadPts : insteadPts });
    }
    states.push(state);
  }
  return { states, steps };
}

/**
 * GridBot's line for a day's grid, as stored and shared: { v: 1, dict, key, size, twist, score, banked,
 * perkPoints, line, steps }, steps compact (compactSteps) and dict the word list's version. The bot plays
 * the day's board with the DAILY_WORD_RANK_CAP vocabulary. On a twisted day it plays two lines: one aware
 * of the twist (the perk record on the board, so it steers for the twist's points) and one blind to it
 * (the plain board), which is then replayed on the twisted board and scored under the twist; the better
 * final score is kept, the twist-aware line on a tie. `line` says which: 'twist' for the line that saw the
 * board as dealt for the day (on a day without a twist the only line, so always 'twist' there), 'plain'
 * for the blind one. Deterministic: the same record every time for a key and a word list.
 */
export function botDaily(key, dict) {
  const spec = dailySpec(key);
  const { board, bag } = dealLetters(spec.seed, spec.size);
  const start = () => createWordState(board, bag, spec.drawSeed);
  const twisted = () => applyDailyTwist(start(), spec); // lays the twist on a fresh copy; a plain day comes back as is
  const opts = { rankCap: DAILY_WORD_RANK_CAP };
  const aware = botPlayState(twisted(), dict, opts);
  let best = { line: 'twist', score: aware.score, banked: aware.banked, perkPoints: aware.perkPoints, steps: compactSteps(aware.steps) };
  if (spec.twist) {
    const blind = botPlayState(start(), dict, opts);
    let replayed = null;
    try {
      replayed = replayBot(twisted(), blind.steps, dict);
    } catch (err) {
      replayed = null; // the blind line does not survive the twist: the aware line stands
    }
    if (replayed) {
      const end = replayed.states[replayed.states.length - 1];
      const score = finalScore(end);
      if (score > best.score) best = { line: 'plain', score, banked: end.score, perkPoints: end.perkPoints || 0, steps: compactSteps(replayed.steps) };
    }
  }
  return { v: 1, dict: DICT_VERSION, key, size: spec.size, twist: spec.twist || null, score: best.score, banked: best.banked, perkPoints: best.perkPoints, line: best.line, steps: best.steps };
}
