// GridBot's walk-through: a day's line replayed turn by turn on a small board, each move animated as a
// player's would be, with the score as it stood after it and why it was made (js/wordbot.js botDaily,
// replayBot), and a last page with the score broken down as a result card does. Opened from the result card
// of a finished daily grid and from the GridBot row at the foot of the day's leaderboard.
import { openSheet, closeSheet, trapTab } from './sheet.js';
import { buildBoardSkeleton, tileIn, animateAction, animateMoves, removeGhosts, clearTileEffects, syncMarks, wait } from './board.js';
import { letterValue, slideMoves, isBoardFull, WILD, WILD_COST } from './words.js';
import { dayPossessive } from './daily.js';
import { play } from './sound.js';

const $ = (s) => document.querySelector(s);
const LOCK_STAGGER_MS = 60; // between the pops of a locked word's tiles, as in the game
const FLOAT_RISE = 2.2; // a word's points float this many of their own heights clear of the board's top edge

/**
 * The sheet. open(view) shows a line: { day, size, rec (the stored record), states (the board before step 1
 * and after each replayed step), steps (replayed, re-scored), tail (steps beyond what could be replayed,
 * expanded from the record; empty when the whole line replayed), broken (true when the rest of the record could
 * not even be read), final ({ state, rows } for the last page's breakdown, null when the line could not be
 * replayed to its end) }. A page is a step; a wild step takes two turns.
 */
export function initBotWalk() {
  const sheet = $('#w-botsheet');
  const boardEl = $('#w-bot-board');
  const wrapEl = $('.bot-boardwrap');
  let boardSize = 0;
  let view = null;
  let index = 1; // i shows the board after step i; pages() + 1 is the final page when there is one
  let animating = false;
  let animRun = 0;
  let anim = Promise.resolve(); // a swap, nudge or draw playing: its face writes land late, so a page change waits for them before repainting (a lock, slide or wild is cut at once)
  let pageSeq = 0;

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
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pages = () => view.steps.length + view.tail.length; // one page a step
  const lastPage = () => pages() + (view.final ? 1 : 0);
  const cost = (s) => (s.t === 'wild' ? WILD_COST : 1); // the turns a step took
  const turnsOf = (list) => list.reduce((n, s) => n + cost(s), 0);
  const totalTurns = () => turnsOf(view.steps) + turnsOf(view.tail);
  /** The turn(s) page i's step took: 'Turn 7', or 'Turns 7–8' for a wild. */
  function turnLabel(i) {
    const all = view.steps.concat(view.tail);
    const before = turnsOf(all.slice(0, i - 1));
    const c = cost(all[i - 1]);
    return c === 1 ? `Turn ${before + 1}` : `Turns ${before + 1}–${before + c}`;
  }

  function setFace(tile, ch) {
    const face = tile.firstElementChild;
    face.querySelector('.ch').textContent = ch === WILD ? '★' : ch;
    face.querySelector('.val').textContent = ch === WILD ? '' : String(letterValue(ch));
    face.classList.toggle('wild', ch === WILD);
  }

  /** A word's points rising from its middle tile, as in the game. */
  function floatAt(cell, text, cls = '') {
    const layer = $('#w-bot-float');
    const tr = tileEl(cell).getBoundingClientRect();
    const wr = wrapEl.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = `float ${cls}`.trim();
    el.textContent = text;
    layer.appendChild(el);
    const half = el.offsetWidth / 2;
    const x = Math.max(half, Math.min(wr.width - half, tr.left - wr.left + tr.width / 2));
    const y = Math.max(FLOAT_RISE * el.offsetHeight, tr.top - wr.top + tr.height / 2);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    setTimeout(() => el.remove(), 1300);
  }

  /** The cells a step touched: the word's, the slid line's, the two swapped, the nudged, drawn or wild one. */
  function markedCells(s) {
    const n = view.size;
    if (s.t === 'lock') return s.cells;
    const m = s.m;
    if (s.t === 'slide') return Array.from({ length: n }, (_, k) => (m.axis === 'row' ? m.index * n + k : k * n + m.index));
    if (s.t === 'swap') return [cellOf(m.r, m.c), cellOf(m.r2, m.c2)];
    if (s.t === 'nudge' || s.t === 'draw' || s.t === 'wild') return [cellOf(m.r, m.c)];
    return [];
  }

  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  /** What a step did, in a line, from the boards before and after it (null for a step beyond the replay). */
  function stepText(s, before, after) {
    if (s.t === 'lock') {
      const twistPts = (s.extras || []).reduce((a, x) => a + (x.pts || 0), 0);
      return `Locks ${s.w} for ${s.pts}${twistPts ? ` (${twistPts} from the twist)` : ''}`;
    }
    const m = s.m;
    if (s.t === 'slide') {
      const way = m.axis === 'row' ? (m.dir < 0 ? 'left' : 'right') : m.dir < 0 ? 'up' : 'down';
      return `Slides ${m.axis === 'row' ? 'row' : 'column'} ${m.index + 1} ${way}`;
    }
    if (s.t === 'swap') return before ? `Swaps ${before.board[cellOf(m.r, m.c)]} and ${before.board[cellOf(m.r2, m.c2)]}` : 'Swaps two tiles';
    if (s.t === 'nudge') {
      if (!before) return 'Nudges a tile';
      const from = before.board[cellOf(m.r, m.c)];
      const to = after ? after.board[cellOf(m.r, m.c)] : null;
      return `Nudges ${from}${to ? ` to ${to}` : m.delta > 0 ? ' up' : ' down'}`;
    }
    if (s.t === 'draw') {
      const tossed = s.tossed || (before ? before.board[cellOf(m.r, m.c)] : null);
      const drawn = s.drawn || (after ? after.board[cellOf(m.r, m.c)] : null);
      return tossed && drawn ? `Draws over ${tossed} and gets ${drawn}` : 'Draws a new letter';
    }
    if (s.t === 'wild') return before ? `Makes the locked ${before.board[cellOf(m.r, m.c)]} wild` : 'Makes a locked tile wild';
    return '';
  }

  /** Why: the word a move sets up (or heads for), what it passed over to do so; a lock is the best word there was. */
  function stepWhy(s, after) {
    if (s.t === 'lock') return 'The most valuable word it could lock.';
    const parts = [];
    if (s.t === 'draw') {
      parts.push(`The bag promised more than any move (${s.expected !== undefined ? `${s.expected} points on average` : 'on average'})`);
      const drawn = s.drawn || (after ? after.board[cellOf(s.m.r, s.m.c)] : null);
      if (s.setup) parts.push(`and the ${drawn || 'letter'} it got sets up ${s.setup} for ${s.setupPts}`);
      else parts.push(`but the ${drawn || 'letter'} it got sets nothing up`);
    } else if (s.t === 'wild') {
      if (s.setup) parts.push(`Sets up ${s.setup} for ${s.setupPts}, worth the two turns a wild costs`);
      else parts.push('A wild was the best use of two turns');
    } else if (s.setup) parts.push(s.twoMoves ? `Heads for ${s.setup} (${s.setupPts}), two moves away` : `Sets up ${s.setup} for ${s.setupPts}`);
    else parts.push('No word was within reach, and a turn has to go somewhere');
    if (s.instead) parts.push(`rather than locking ${s.instead} now for ${s.insteadPts}`);
    return `${parts.join(', ')}.`;
  }

  /** Whether the record's locks filled the board: the end of a line whose tail cannot be shown is read off the record, not the last board shown. */
  const recordFilled = () => new Set(view.rec.steps.filter((s) => Array.isArray(s) && s[0] === 'L' && Array.isArray(s[2])).flatMap((s) => s[2])).size >= view.size * view.size;
  /** The board's end as the game sounds it for a daily: a fanfare for a full board, else the closing thud. */
  const endSound = (st) => play(isBoardFull(st) || recordFilled() ? 'fanfare' : 'lock');

  /** Draw a board on the tiles (locked cells, the twist's badges and line as the game board has them, and a step's cells outlined). */
  function paint(st, marked = []) {
    removeGhosts(boardEl);
    st.board.forEach((ch, i) => {
      const t = tileEl(i);
      clearTileEffects(t);
      setFace(t, ch);
      t.classList.toggle('locked', st.locked.includes(i));
      t.classList.toggle('wild', ch === WILD);
      t.classList.toggle('demo-word', marked.includes(i));
      t.classList.remove('first-pick');
    });
    syncMarks(boardEl, st.perk || null, view.size); // the twist's marks over the grid, as the game board has them
  }

  /**
   * The sheet's height: the tallest of this day's pages (the words differ page to page, the final page has the
   * tally), never more than the screen allows. Every page of the day is then the same height, and no day's sheet
   * is taller than its pages need. Measured with the pages' words only (the board's height is the size's).
   */
  function fitSheet() {
    if (!view) return;
    const body = sheet.querySelector('.sheet-body');
    const stepEl = sheet.querySelector('.bot-step');
    const live = stepEl.getAttribute('aria-live');
    stepEl.setAttribute('aria-live', 'off'); // the pages measured are not read out
    const was = index;
    body.style.height = 'auto';
    let max = 0;
    try {
      for (let i = 1; i <= lastPage(); i++) {
        index = i;
        renderText();
        max = Math.max(max, body.offsetHeight);
      }
      index = was;
      renderText();
      body.style.height = `${Math.ceil(max)}px`; // the sheet's own max-height (92dvh) still caps it
    } finally {
      stepEl.setAttribute('aria-live', live); // whatever a page's rendering did
    }
  }

  function syncButtons() {
    const prev = $('#w-bot-prev');
    const off = index <= 1;
    if (off && document.activeElement === prev) $('#w-bot-next').focus(); // a disabled button drops the focus to the body
    prev.disabled = off;
    $('#w-bot-next').textContent = index >= lastPage() ? 'Done' : 'Next ▶';
    sheet.setAttribute('aria-busy', animating ? 'true' : 'false'); // the buttons stay enabled (and focused) while a step plays; a press meanwhile cuts to the next page
  }

  /** The words of page `index`: the turn, the score after its step, what the step did and why; on the final page the tally. The board is painted apart (showPage, animateStep). */
  function renderText() {
    const { states, steps: done, tail, rec, final } = view;
    const total = pages();
    const turns = totalTurns();
    const onFinal = !!final && index === total + 1;
    const replayed = onFinal || index <= done.length;
    $('#w-bot-board').hidden = !replayed;
    $('#w-bot-noboard').hidden = replayed;
    const text = $('#w-bot-text');
    const why = $('#w-bot-why');
    const end = $('#w-bot-end');
    const tally = $('#w-bot-tally');
    if (onFinal) {
      $('#w-bot-count').textContent = 'Final score';
      $('#w-bot-score').textContent = plural(turns, 'turn');
      text.hidden = why.hidden = true;
      end.hidden = true;
      tally.hidden = false;
      tally.innerHTML = '';
      for (const r of final.rows) {
        const el = document.createElement('div');
        el.className = `rs-tile${r.cls ? ` ${r.cls}` : ''}${r.value === 0 ? ' zero' : ''}`;
        el.innerHTML = `<b>${r.signed && r.value > 0 ? `+${r.value}` : r.value}</b><small>${r.label}</small>`;
        tally.appendChild(el);
      }
      const totalTile = document.createElement('div');
      totalTile.className = 'rs-tile total';
      totalTile.innerHTML = `<b>${rec.score}</b><small>Total</small>`;
      tally.appendChild(totalTile);
      return;
    }
    text.hidden = why.hidden = false;
    tally.hidden = true;
    const s = replayed ? done[index - 1] : tail[index - done.length - 1];
    $('#w-bot-count').textContent = `${turnLabel(index)} of ${turns}`;
    $('#w-bot-score').textContent = `Score ${s.score}`;
    text.textContent = stepText(s, replayed ? states[index - 1] : null, replayed ? states[index] : null);
    why.textContent = stepWhy(s, replayed ? states[index] : null);
    end.hidden = !!final || index !== total; // without a final page (the line could not be replayed to its end), the last turn carries the figure
    if (!end.hidden) end.textContent = view.broken ? `The rest of GridBot’s line could not be read. It finished on ${rec.score}.` : `Final score ${rec.score} in ${plural(turns, 'turn')}${rec.banked !== undefined ? `, ${rec.banked} of it banked` : ''}.`;
  }

  /**
   * Page `index`: its words at once, then its board. A replayed step plays from the board before it, Prev or
   * Next alike; the final page plays the board's end as the game sounds it. A step still playing is cut, and
   * its last touches (a face set mid-flip) are waited for before the board is painted again.
   */
  async function showPage() {
    const seq = ++pageSeq;
    $('#w-bot-float').replaceChildren(); // a word's points never outlive its page
    renderText();
    if (animating) {
      animRun++;
      animating = false;
    }
    syncButtons();
    await anim;
    if (seq !== pageSeq || !view || sheet.hidden) return; // another page was asked for meanwhile, or the sheet closed
    const { states, steps: done, final } = view;
    if (final && index === pages() + 1) {
      paint(final.state);
      endSound(final.state);
    } else if (index <= done.length) {
      paint(states[index - 1]); // the board before the step, then the step plays
      animateStep(index);
    } else if (!final && index === pages()) endSound(states[done.length]); // the last page of a line whose end could not be shown
  }

  /** Step i (from the board before it, already painted) as a player's move would look and sound, then the board as it left it. */
  async function animateStep(i) {
    const run = ++animRun;
    const alive = () => run === animRun && !!view && !sheet.hidden;
    const s = view.steps[i - 1];
    const before = view.states[i - 1];
    const after = view.states[i];
    animating = true;
    syncButtons();
    const motion = reduceMotion() ? 0 : 1;
    let played;
    if (s.t === 'lock') {
      play('lock');
      s.cells.forEach((c, k) => setTimeout(() => {
        if (alive()) tileEl(c).classList.add('lock-pop', 'locked');
      }, k * LOCK_STAGGER_MS * motion));
      floatAt(s.cells[Math.floor(s.cells.length / 2)], `${s.w} +${s.pts}`, 'good');
      played = wait(motion ? 420 + s.cells.length * LOCK_STAGGER_MS : 0);
    } else if (s.t === 'slide') {
      play('slide');
      played = animateMoves(boardEl, slideMoves(before, s.m)); // paint() clears the moving tiles and ghosts, so a cut needs no wait
    } else if (s.t === 'wild') {
      play('wild');
      const t = tileEl(cellOf(s.m.r, s.m.c));
      setFace(t, WILD);
      t.classList.add('wild-pop', 'wild');
      played = wait(motion ? 500 : 0);
    } else {
      play(s.t === 'nudge' ? (s.m.delta === -1 ? 'nudgeDown' : 'nudge') : s.t); // swap, draw
      played = animateAction(boardEl, s.m, before.board, after.board, setFace);
      anim = played;
    }
    await played;
    if (!alive()) return;
    animating = false;
    paint(after, markedCells(s));
    if (!view.final && i === pages()) endSound(after); // the last page of a line whose end could not be shown
    syncButtons();
  }

  function step(d) {
    if (!view) return;
    const next = index + d;
    if (next < 1) return;
    if (next > lastPage()) return close();
    index = next;
    showPage();
  }

  function open(v) {
    view = v;
    index = 1;
    ensureBoard(v.size);
    $('#w-bot-title').textContent = `${dayPossessive(v.day)} grid`;
    $('#w-bot-fam').textContent = `GridBot • ${v.rec.score} points`;
    $('#w-bot-noboard').textContent = 'The word list has changed since GridBot played this day, so the rest of its line cannot be shown on the board.';
    resetPage();
    openSheet(sheet);
    fitSheet();
    $('#w-bot-next').focus();
    showPage(); // straight into turn 1
  }

  /** The page's chrome as turn 1 finds it (the last visit may have left the final page's tally or the notice). */
  function resetPage() {
    $('#w-bot-float').replaceChildren();
    $('#w-bot-board').hidden = false;
    $('#w-bot-noboard').hidden = true;
    $('#w-bot-tally').hidden = true;
    $('#w-bot-end').hidden = true;
    $('#w-bot-text').hidden = $('#w-bot-why').hidden = false;
    $('#w-bot-count').textContent = view.steps.length ? `${turnLabel(1)} of ${totalTurns()}` : '';
    $('#w-bot-score').textContent = $('#w-bot-text').textContent = $('#w-bot-why').textContent = '';
  }

  function close() {
    if (sheet.hidden) return;
    animRun++;
    pageSeq++;
    animating = false;
    closeSheet(sheet);
    view = null;
  }

  $('#w-bot-close').addEventListener('click', close);
  $('#w-bot-prev').addEventListener('click', () => step(-1));
  $('#w-bot-next').addEventListener('click', () => step(1));
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) close();
  });
  window.addEventListener('resize', () => { // a turn of the phone: the day's pages measured again
    if (view && !sheet.hidden) fitSheet();
  });
  document.addEventListener('keydown', (e) => { // on the document: a tap on the sheet's text leaves the focus on the body
    if (sheet.hidden) return;
    if (e.key === 'Escape') return close();
    if (e.key === 'ArrowRight') return step(1);
    if (e.key === 'ArrowLeft') return step(-1);
    if (e.key === 'Tab') trapTab(e, sheet); // Tab alone; Enter and Space reach the focused button
  });

  return { open, close, isOpen: () => !sheet.hidden };
}
