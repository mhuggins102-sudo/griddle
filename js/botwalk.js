// GridBot's walk-through: a day's line replayed step by step on a small board, with the score as it stood
// after each step and why the move was made (js/wordbot.js botDaily, replayBot). Opened from the result
// card of a daily grid and from the GridBot row at the foot of the day's leaderboard.
import { openSheet, closeSheet, trapTab } from './sheet.js';
import { buildBoardSkeleton, tileIn } from './board.js';
import { letterValue } from './words.js';
import { TWIST_BY_ID, dayPossessive } from './daily.js';

const $ = (s) => document.querySelector(s);

/**
 * The sheet. open(view) shows a line: { day, size, rec (the stored record), states (the board before step 0
 * and after each replayed step), steps (replayed, re-scored), tail (steps beyond what could be replayed,
 * expanded from the record; empty when the whole line replayed), startScore, cap (the vocabulary cap) }.
 */
export function initBotWalk() {
  const sheet = $('#w-botsheet');
  const boardEl = $('#w-bot-board');
  let boardSize = 0;
  let view = null;
  let index = 0; // 0 is the start; i shows the board after step i

  function makeLetterFace() {
    const face = document.createElement('div');
    face.className = 'face letter';
    face.innerHTML = '<span class="ch"></span><span class="val"></span>';
    return face;
  }
  function ensureBoard(n) {
    if (boardSize === n) return;
    boardSize = n;
    buildBoardSkeleton(boardEl, makeLetterFace, { arrows: false, size: n });
    boardEl.style.setProperty('--n', String(n));
    boardEl.dataset.size = String(n);
    for (const t of boardEl.querySelectorAll('.tile')) {
      t.tabIndex = -1;
      t.classList.add('inert');
    }
  }
  const tileEl = (cell) => tileIn(boardEl, cell);
  const cellOf = (r, c) => r * view.size + c;

  /** The cells a step touched: the word's, the slid line's, the two swapped, the nudged one. */
  function markedCells(s) {
    const n = view.size;
    if (s.t === 'lock') return s.cells;
    const m = s.m;
    if (s.t === 'slide') return Array.from({ length: n }, (_, k) => (m.axis === 'row' ? m.index * n + k : k * n + m.index));
    if (s.t === 'swap') return [cellOf(m.r, m.c), cellOf(m.r2, m.c2)];
    if (s.t === 'nudge') return [cellOf(m.r, m.c)];
    return [];
  }

  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const twistName = () => (view.rec.twist && TWIST_BY_ID[view.rec.twist] ? TWIST_BY_ID[view.rec.twist].name : null);

  /** What a step did, in a line, from the board before it (null for a step beyond the replay). */
  function stepText(s, before) {
    if (s.t === 'lock') {
      const twistPts = (s.extras || []).reduce((a, x) => a + (x.pts || 0), 0);
      return `Locks ${s.w} for ${s.pts}${twistPts ? ` (${twistPts} from the twist)` : ''}`;
    }
    const m = s.m;
    if (s.t === 'slide') {
      const way = m.axis === 'row' ? (m.dir < 0 ? 'left' : 'right') : m.dir < 0 ? 'up' : 'down';
      return `Slides ${m.axis === 'row' ? 'row' : 'column'} ${m.index + 1} ${way}`;
    }
    if (s.t === 'swap') {
      if (!before) return 'Swaps two tiles';
      return `Swaps ${before.board[cellOf(m.r, m.c)]} and ${before.board[cellOf(m.r2, m.c2)]}`;
    }
    if (s.t === 'nudge') {
      if (!before) return 'Nudges a tile';
      const from = before.board[cellOf(m.r, m.c)];
      const after = view.states[index] && index <= view.steps.length ? view.states[index].board[cellOf(m.r, m.c)] : null;
      return `Nudges ${from}${after ? ` to ${after}` : m.delta > 0 ? ' up' : ' down'}`;
    }
    return '';
  }

  /** Why: the word a move sets up (or heads for), what it passed over to do so; a lock is the best word there was. */
  function stepWhy(s) {
    if (s.t === 'lock') return 'The most valuable word it could lock.';
    const parts = [];
    if (s.setup) parts.push(s.twoMoves ? `Heads for ${s.setup} (${s.setupPts}), two moves away` : `Sets up ${s.setup} for ${s.setupPts}`);
    else parts.push('No word was within reach, and a turn has to go somewhere');
    if (s.instead) parts.push(`rather than locking ${s.instead} now for ${s.insteadPts}`);
    return `${parts.join(', ')}.`;
  }

  function render() {
    const { states, steps, tail, rec } = view;
    const total = steps.length + tail.length;
    const replayed = index <= steps.length;
    const st = states[Math.min(index, states.length - 1)];
    $('#w-bot-board').hidden = !replayed;
    $('#w-bot-noboard').hidden = replayed;
    if (replayed) {
      const step = index ? steps[index - 1] : null;
      const marked = step ? markedCells(step) : [];
      st.board.forEach((ch, i) => {
        const t = tileEl(i);
        t.querySelector('.ch').textContent = ch;
        t.querySelector('.val').textContent = String(letterValue(ch));
        t.classList.toggle('locked', st.locked.includes(i));
        t.classList.toggle('demo-word', marked.includes(i));
      });
    }
    $('#w-bot-count').textContent = index ? `Turn ${index} of ${total}` : 'The start';
    const score = index ? (replayed ? steps[index - 1].score : tail[index - steps.length - 1].score) : view.startScore;
    $('#w-bot-score').textContent = `Score ${score}`;
    const text = $('#w-bot-text');
    const why = $('#w-bot-why');
    if (!index) {
      const tw = twistName();
      text.textContent = `GridBot plays with everyday words only (the ${view.cap.toLocaleString()} most common) and never draws or goes wild.`;
      why.textContent = tw ? (rec.line === 'plain' ? `It played this board as if there were no twist: that line scored more than steering for ${tw}.` : `It steered for ${tw}.`) : 'Press Next to follow its line.';
    } else {
      const s = replayed ? steps[index - 1] : tail[index - steps.length - 1];
      text.textContent = stepText(s, replayed ? states[index - 1] : null);
      why.textContent = stepWhy(s);
    }
    const end = $('#w-bot-end');
    end.hidden = index !== total;
    if (index === total) end.textContent = `Final score ${rec.score} in ${plural(total, 'turn')}${rec.banked !== undefined ? `, ${rec.banked} of it banked` : ''}.`;
    $('#w-bot-prev').disabled = index === 0;
    $('#w-bot-next').textContent = index === total ? 'Done' : 'Next ▶';
  }

  function step(d) {
    if (!view) return;
    const total = view.steps.length + view.tail.length;
    const next = index + d;
    if (next < 0) return;
    if (next > total) return close();
    index = next;
    render();
  }

  function open(v) {
    view = v;
    index = 0;
    ensureBoard(v.size);
    $('#w-bot-title').textContent = `${dayPossessive(v.day)} grid`;
    $('#w-bot-fam').textContent = `GridBot · ${v.rec.score} points`;
    $('#w-bot-noboard').textContent = 'The word list has changed since GridBot played this day, so the rest of its line cannot be shown on the board.';
    render();
    openSheet(sheet);
    $('#w-bot-next').focus();
  }

  function close() {
    if (sheet.hidden) return;
    closeSheet(sheet);
    view = null;
  }

  $('#w-bot-close').addEventListener('click', close);
  $('#w-bot-prev').addEventListener('click', () => step(-1));
  $('#w-bot-next').addEventListener('click', () => step(1));
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) close();
  });
  sheet.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return close();
    if (e.key === 'ArrowRight') return step(1);
    if (e.key === 'ArrowLeft') return step(-1);
    trapTab(e, sheet);
  });

  return { open, close, isOpen: () => !sheet.hidden };
}
