// Step-by-step tutorial: an intro (naming the board's twist when it has one), one page per move, two on
// scoring and a last page on the twists (on gold and the shop instead when a perk run is in play, on the
// relics in a Relics run), each with a worked example on a small board of the game's own size, animated with
// the game's tile animations and sounds. The move's result is outlined once it lands. Pure DOM; opened
// from the in-game help button.

import { ANIM_MS, wait, buildBoardSkeleton, tileIn, animateAction, beginMoves, removeGhosts, clearTileEffects } from './board.js';
import { createWordState, slideMoves, applyWordAction, letterValue, scoreWord, LENGTH_BONUS, COVERAGE_LADDER, TURNS_BY_SIZE, FULL_COVER_TURN_BONUS, WILD_COST } from './words.js';
import { GOAL_START_PERCENT, GOAL_STEP_PERCENT, GOAL_SCHEDULE } from './wordbot.js';
import { RELIC_GOALS } from './relics.js';
import { CARDS, cardCost } from './perks.js';
import { TWIST_BY_ID } from './daily.js';
import { play, unlockAudio } from './sound.js';
import { openSheet, closeSheet } from './sheet.js';

const $ = (sel) => document.querySelector(sel);

/** Worked examples per board size. The word appears on row 1 after the move; cells are its tiles. */
const EXAMPLES = {
  5: {
    slide: { rows: ['TNGKP', 'READB', 'LMSDH', 'OCTRY', 'UEBAN'], action: { type: 'slide', axis: 'row', index: 1, dir: 1 }, word: 'BREAD', cells: [5, 6, 7, 8, 9], note: 'READ with a B stuck on the end. Flick the row right: the B wraps round to the front and the row reads BREAD.' },
    swap: { rows: ['KPDRT', 'STAEK', 'MNLGO', 'HUCIY', 'DBAWS'], action: { type: 'swap', r: 1, c: 2, r2: 1, c2: 3 }, word: 'STEAK', cells: [5, 6, 7, 8, 9], note: 'STAEK is two letters out of order. Drag the A onto the E and they trade places: STEAK.' },
    nudge: { rows: ['MKTLP', 'PRIYE', 'SNDGO', 'CHWAT', 'LUIBR'], action: { type: 'nudge', r: 1, c: 3, delta: 1 }, word: 'PRIZE', cells: [5, 6, 7, 8, 9], note: 'PRIYE is one letter off. Hold the Y and nudge it up: Y becomes Z, worth 10 points, and the row reads PRIZE.' },
    draw: { rows: ['GNTSK', 'WOUSE', 'RLMDP', 'AICHY', 'TEONB'], action: { type: 'draw', r: 1, c: 0 }, drawn: 'H', word: 'HOUSE', cells: [5, 6, 7, 8, 9], note: 'WOUSE needs a different first letter. Hold the W and choose Draw: a random letter from the bag replaces it (the W goes back into the bag). This time the bag gave an H: HOUSE.' },
    lock: { rows: ['TNGKP', 'PLANT', 'LMSDH', 'OCTRY', 'UEBAN'], taps: [5, 9], word: 'PLANT', cells: [5, 6, 7, 8, 9], note: 'Tap the P, then the T. PLANT locks at once: its points are banked and its tiles turn green and never move again.' },
  },
  6: {
    slide: { rows: ['SKPTNL', 'ARROTC', 'DMUGEY', 'IBHWOA', 'NRTEKS', 'LDPMIU'], action: { type: 'slide', axis: 'row', index: 1, dir: 1 }, word: 'CARROT', cells: [6, 7, 8, 9, 10, 11], note: 'ARROTC is CARROT with its C at the wrong end. Flick the row right: the C wraps round to the front.' },
    swap: { rows: ['PLDSKM', 'HONIGN', 'TRWUAE', 'CYBOND', 'SIGEAK', 'MLTRUO'], action: { type: 'swap', r: 1, c: 4, r2: 1, c2: 5 }, word: 'HONING', cells: [6, 7, 8, 9, 10, 11], note: 'HONIGN has its last two letters swapped. Drag the G onto the N and they trade places: HONING.' },
    nudge: { rows: ['TKRMDS', 'PLAYES', 'NGOUIB', 'WHCDAT', 'EORLKY', 'ASNTMI'], action: { type: 'nudge', r: 1, c: 5, delta: -1 }, word: 'PLAYER', cells: [6, 7, 8, 9, 10, 11], note: 'PLAYES is one letter off. Hold the S and nudge it down: S becomes R and the row reads PLAYER.' },
    draw: { rows: ['MBTWKL', 'XARDEN', 'SOUIPC', 'TRYHNA', 'DEGLOS', 'KPAIRU'], action: { type: 'draw', r: 1, c: 0 }, drawn: 'G', word: 'GARDEN', cells: [6, 7, 8, 9, 10, 11], note: 'XARDEN needs a different first letter. Hold the X and choose Draw: a random letter from the bag replaces it (the X goes back into the bag). This time the bag gave a G: GARDEN.' },
    lock: { rows: ['SKPTNL', 'BASKET', 'DMUGEY', 'IBHWOA', 'NRTEKS', 'LDPMIU'], taps: [6, 11], word: 'BASKET', cells: [6, 7, 8, 9, 10, 11], note: 'Tap the B, then the T. BASKET locks at once: its points are banked and its tiles turn green and never move again.' },
  },
};

const rowsToBoard = (rows) => rows.join('').split('');

export function initTutorial() {
  const sheet = $('#tutorial');
  const boardEl = $('#tut-board');
  const wrapEl = boardEl.parentElement;
  let boardSize = 0;
  let pages = [];
  let index = 0;
  let runId = 0;
  let size = 5;

  function makeLetterFace() {
    const face = document.createElement('div');
    face.className = 'face letter';
    face.innerHTML = '<span class="ch"></span><span class="val"></span>';
    return face;
  }
  function setFace(tile, ch) {
    const face = tile.firstElementChild;
    face.querySelector('.ch').textContent = ch;
    face.querySelector('.val').textContent = String(letterValue(ch));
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

  /** Draw a board; locked cells go green; outlined cells get the "this is the word" ring. */
  function render(board, { locked = [], outline = [] } = {}) {
    removeGhosts(boardEl);
    $('#tut-float').innerHTML = '';
    board.forEach((ch, i) => {
      const t = tileEl(i);
      clearTileEffects(t);
      t.classList.remove('first-pick', 'demo-tap', 'demo-word', 'selected');
      setFace(t, ch);
      t.classList.toggle('locked', locked.includes(i));
      t.classList.toggle('demo-word', outline.includes(i));
    });
  }

  function outline(cells) {
    for (const c of cells) tileEl(c).classList.add('demo-word');
  }

  function floatAt(cell, text, cls = 'good') {
    const tr = tileEl(cell).getBoundingClientRect();
    const wr = wrapEl.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = `float ${cls}`;
    el.textContent = text;
    el.style.left = `${tr.left - wr.left + tr.width / 2}px`;
    el.style.top = `${tr.top - wr.top + tr.height / 2}px`;
    $('#tut-float').appendChild(el);
    setTimeout(() => el.remove(), 1300);
  }

  /** Play a page's move on the board, hold the result, and play it again until the page changes or the sheet closes. */
  async function runDemo(page) {
    const run = ++runId;
    const alive = () => run === runId && !sheet.hidden;
    render(rowsToBoard(page.rows), { locked: page.locked || [], outline: page.outline || [] });
    if (page.demo === 'gold') {
      // a level passed with turns to spare: the gold it earns floats up, again and again
      const cells = size * size;
      for (;;) {
        await wait(900);
        if (!alive()) return;
        play('lock');
        floatAt(Math.floor(cells / 2), `◆ +${page.gold}`, 'gold');
        await wait(2400);
        if (!alive()) return;
      }
    }
    if (!page.ex) return;
    for (let loop = 0; alive(); loop++) {
      if (loop > 0) render(rowsToBoard(page.rows)); // back to the starting board
      await wait(loop === 0 ? 900 : 1100);
      if (!alive()) return;
      await playMove(page, alive);
      if (!alive()) return;
      await wait(2400); // hold the result long enough to read the word
    }
  }

  /** One pass of a page's move; the board is left showing the result with the word outlined. */
  async function playMove(page, alive) {
    const ex = page.ex;
    const before = rowsToBoard(ex.rows);
    const state = createWordState(before, {});
    let after = before;
    if (page.demo === 'lock') {
      for (const cell of ex.taps) {
        const t = tileEl(cell);
        t.classList.add('first-pick', 'demo-tap');
        play('tap');
        await wait(650);
        if (!alive()) return;
      }
      for (const cell of ex.cells) tileEl(cell).classList.remove('first-pick');
      play('lock');
      ex.cells.forEach((c, i) => setTimeout(() => {
        if (alive()) tileEl(c).classList.add('lock-pop', 'locked');
      }, i * 60));
      floatAt(ex.cells[Math.floor(ex.cells.length / 2)], `${ex.word} +${scoreWord(before, ex.cells)}`);
      await wait(600 + ex.cells.length * 60);
      if (!alive()) return;
      render(before, { locked: ex.cells, outline: ex.cells });
      return;
    }
    // (the other moves fall through to the animation below)
    if (page.demo === 'slide') {
      play('slide');
      beginMoves(boardEl, slideMoves(state, ex.action));
      after = applyWordAction(state, ex.action).board;
      await wait(ANIM_MS + 80);
    } else if (page.demo === 'draw') {
      play('draw');
      after = before.slice();
      after[ex.action.r * size + ex.action.c] = ex.drawn;
      await animateAction(boardEl, ex.action, before, after, setFace);
    } else {
      play(page.demo === 'nudge' ? (ex.action.delta === -1 ? 'nudgeDown' : 'nudge') : page.demo);
      after = applyWordAction(state, ex.action).board;
      await animateAction(boardEl, ex.action, before, after, setFace);
    }
    if (!alive()) return;
    render(after);
    outline(ex.cells);
  }

  function ladderText(n) {
    const ladder = COVERAGE_LADDER[n];
    const keys = Object.keys(ladder).map(Number).sort((a, b) => a - b);
    return keys.map((k) => `${k}: +${ladder[k]}`).join(' · ');
  }

  function buildPages(n, opts) {
    const ex = EXAMPLES[n];
    const turns = opts.turns || TURNS_BY_SIZE[n]; // a challenge may have a count of its own
    const cells = n * n;
    const lockEx = ex.lock;
    const lockBoard = rowsToBoard(lockEx.rows);
    const wordPoints = scoreWord(lockBoard, lockEx.cells);
    const letters = lockEx.cells.map((c) => `${lockBoard[c]} ${letterValue(lockBoard[c])}`).join(' + ');
    const lettersSum = lockEx.cells.reduce((a, c) => a + letterValue(lockBoard[c]), 0);
    const firstRung = Math.min(...Object.keys(COVERAGE_LADDER[n]).map(Number));
    const manyLocked = Array.from({ length: cells }, (_, i) => i).filter((i) => i !== 0 && i !== cells - 1 && i !== Math.floor(cells / 2));
    const costs = CARDS.map((c) => cardCost(c, n));
    const perkPage = {
      title: 'Gold run',
      demo: 'gold',
      gold: 3,
      rows: lockEx.rows,
      locked: lockEx.cells,
      html: `<p>This is a <strong>Gold</strong> run: every turn you have to spare when a level's goal is reached is one <strong>gold</strong> (◆): pass with 3 turns left and you earn 3. The gold button in the header opens the <strong>shop</strong> while a board is in play.</p><p>Each card is bought once per run, for ${Math.min(...costs)} to ${Math.max(...costs)} gold, and plays at once (a cancelled card is refunded). Cards that make a move for you cost that turn; the rest cost none. Extra Turn and Borrowed Time add turns, Rewind takes any number of moves back, and card points are added up in the result card's perks tile.</p>`,
    };
    const relicPage = {
      title: 'Relics run',
      rows: lockEx.rows,
      locked: lockEx.cells,
      html: `<p>This is a <strong>Relics</strong> run. Beat a level and you are offered <strong>two relics</strong>: keep one, and it stays with you for the rest of the run. A relic is always on, laid on random tiles each level, or an <strong>active</strong> you use once per level from the ✦ button in the header, at no turn cost. Miss a goal and the run is over.</p><p>Each relic enters the pool from a certain level, so the stronger ones come later. Relic points are added up in the result card's perks tile. Stats keeps the top level reached with relics; no Multi Round run has a public leaderboard.</p>`,
    };
    const tw = (opts.twist && TWIST_BY_ID[opts.twist]) || null; // the board's own twist, named on the first page and the last
    const twistPage = {
      title: 'Twists',
      rows: lockEx.rows,
      locked: lockEx.cells,
      html: `<p>A <strong>twist</strong> is one extra rule on for the whole board: a bonus for certain words, or marked tiles and lines that pay when a word locks them. Its points go to the word that earns them. ${tw ? `This board's twist is <strong>${tw.name}</strong>: ${tw.text(n)}` : 'Most Daily Grids carry one, explained when the grid opens and named over the board.'}</p><p>Under Free Play, <strong>Twists</strong> lets you practise one on every board, or <strong>Random</strong> for a different twist each time. A board with a twist scores on the Twist leaderboard, under its twist, and keeps a best of its own in Stats.</p>`,
    };
    const goalLine = opts.mode === 'levels'
      ? `<p>This is <strong>Multi Round</strong>: reach the goal score and the level is passed at once${opts.goal ? ` (this board's goal is <strong>${opts.goal}</strong>)` : ''}. Run out of turns below it and the run ends.</p>`
      : opts.mode === 'daily'
        ? '<p>This is the <strong>Daily Grid</strong>: one board, the same for everyone today, and one try at it. Score as much as you can before the turns run out.</p>'
        : opts.mode === 'challenge'
          ? '<p>This is a <strong>Challenge</strong>: a board with a rule of its own, written over the board, passed by reaching its target score. Score as much as you can before the turns run out.</p>'
        : opts.mode === 'tutorial'
          ? '<p>This is the <strong>tutorial</strong>: a guided game that counts for nothing. The card over the board asks for one move at a time, through to a full board; its pointing hands show where the points are explained.</p>'
        : '<p>This is a <strong>Single Round</strong>: no goal, just score as much as you can before the turns run out.</p>';
    const twistLine = tw ? `<p>This board carries the <strong>${tw.name}</strong> twist: ${tw.text(n)} (more on the last page).</p>` : '';
    // how a line slides, as set under Settings › Slide controls
    const slideHow = opts.slide === 'hold'
      ? '<p><strong>Move</strong> a tile along its row or column straight away, before it lights up: the whole line moves one step that way, however slowly you go, and the tile pushed off the end wraps round to the start. A tile held still until it lights up (and buzzes, where the phone can) is in hand instead: drag it onto a neighbour to swap, or let go for its menu.</p>'
      : opts.slide === 'two'
      ? '<p><strong>Press the arrow</strong> at the right end of a row, or under a column. The whole line moves one step that way and the tile pushed off the end wraps round to the start, so a few presses bring it back the other way. Dragging a tile swaps instead.</p>'
      : opts.slide === 'pad'
        ? '<p><strong>Tap</strong> a tile, then <strong>press the pad</strong> between the board and the legend: left or right moves its row one step, up or down its column. Each press is one turn and lets the tile go; tap a tile again for another step. The tile pushed off the end wraps round to the start.</p>'
      : opts.slide === 'arrows'
      ? '<p><strong>Press an arrow</strong> at the end of a row or column. The whole line moves one step and the tile pushed off the end wraps round to the start. Dragging a tile swaps instead.</p>'
      : opts.slide === 'tap'
        ? '<p><strong>Tap</strong> a tile, then <strong>press an arrow</strong> at the end of its row or column: the line moves one step, one turn, and the arrows go until the next tap. The tile pushed off the end wraps round to the start.</p>'
        : '<p><strong>Flick</strong> a row or column: a quick swipe of any of its tiles, letting go while your finger is still moving. The whole line moves one step and the tile pushed off the end wraps round to the start. A slow drag swaps instead, as does a tile held a moment before it moves.</p>';
    return [
      {
        title: 'Turns and the goal',
        rows: ex.slide.rows,
        html: `<p>${opts.freeMoves ? 'Here swaps and slides cost <strong>no turn</strong>; a lock, a draw or a nudge costs one (Wild costs two)' : 'Every move costs <strong>one turn</strong> (Wild costs two)'}, and you get <strong>${turns} turns</strong> on this ${n}×${n} board. Words lock in to bank their points.</p>${goalLine}${twistLine}<p>Next: each of the five moves, with a board where it pays off.</p>`,
      },
      { title: 'Slide', demo: 'slide', rows: ex.slide.rows, ex: ex.slide, html: `${slideHow}<p>${ex.slide.note.replace('Flick the row right', opts.slide === 'arrows' || opts.slide === 'two' ? 'Press the arrow at the row\'s right end' : opts.slide === 'tap' ? 'Tap a tile in the row, then press its right arrow' : opts.slide === 'pad' ? 'Tap a tile in the row, then press the pad\'s right arrow' : opts.slide === 'hold' ? 'Drag a tile of the row to the right straight away' : 'Flick the row right')}</p>` },
      { title: 'Swap', demo: 'swap', rows: ex.swap.rows, ex: ex.swap, html: `<p>${opts.slide === 'hold' ? '<strong>Hold</strong> a tile until it lights up, then drag it onto one of its four neighbours and let go to swap them. Moved before it lights up, it would slide its line instead.' : '<strong>Drag</strong> a tile onto one of its four neighbours and let go to swap them. Rest your finger on the tile a moment first, or move at an easy pace: a quick swipe slides the line instead.'} Locked tiles cannot move.</p><p>${opts.slide === 'hold' ? ex.swap.note.replace(/Drag the (\w) onto the (\w)/, 'Hold the $1 until it lights up, then drag it onto the $2') : ex.swap.note}</p>` },
      { title: 'Nudge', demo: 'nudge', rows: ex.nudge.rows, ex: ex.nudge, html: `<p><strong>Hold</strong> a tile ${opts.slide === 'hold' ? 'until it lights up and let go ' : ''}for a menu, then pick the letter before or after it in the alphabet. A and Z wrap round, so an A is one nudge from a Z. The same menu on a <em>locked</em> tile offers <strong>Wild</strong>: for two turns, once per board, the tile reads as any letter but scores nothing.</p><p>${ex.nudge.note}</p>` },
      { title: 'Draw', demo: 'draw', rows: ex.draw.rows, ex: ex.draw, html: `<p><strong>Hold</strong> a tile ${opts.slide === 'hold' ? 'until it lights up, let go ' : ''}and choose <em>Draw</em> to swap it for a random letter from the bag, never the same one. The bag button in the header shows what is left. ${opts.relics ? 'Draw cannot be undone, except by the Second Wind relic.' : opts.perks ? 'Draw cannot be undone, except by the Rewind card.' : 'Draw cannot be undone, even in Practice mode.'}</p><p>${ex.draw.note}</p>` },
      { title: 'Lock', demo: 'lock', rows: lockEx.rows, ex: lockEx, html: `<p><strong>Tap</strong> the first letter of a word, then its last. Words run along rows, columns and diagonals, in either direction. Any word of 3 to ${n} letters from the word list can be locked, but each word only once.</p><p>${lockEx.note} Lines still slide around locked tiles, and a locked tile can still be nudged, drawn over, or made wild for ${WILD_COST} turns. New words may cross locked tiles as long as they add a fresh one.</p>` },
      {
        title: 'Word points',
        rows: lockEx.rows,
        locked: lockEx.cells,
        outline: lockEx.cells,
        html: `<p>A word banks its <strong>letter values</strong> plus a <strong>length bonus</strong>: +${LENGTH_BONUS[4]} for four letters, +${LENGTH_BONUS[5]} for five${n === 6 ? `, +${LENGTH_BONUS[6]} for six` : ''}; a three-letter word banks its letters alone.</p><p>${lockEx.word}: ${letters} = ${lettersSum}, plus ${LENGTH_BONUS[lockEx.cells.length]} for ${lockEx.cells.length} letters = <strong>${wordPoints}</strong>.</p><p>Values: A E I O U L N S T R 1 · D G 2 · B C M P 3 · F H V W Y 4 · K 5 · J X 8 · Q Z 10 · wild 0.</p>`,
      },
      {
        title: 'Filling the board',
        rows: lockEx.rows,
        locked: manyLocked,
        html: `<p>From the <strong>${firstRung}th locked tile</strong> the bonus climbs by 1, 3, 5, 7… per tile: the tiles past ${firstRung - 1}, squared (${ladderText(n)}). Lock all ${cells} with turns to spare and each spare turn adds +${FULL_COVER_TURN_BONUS}. The board here has ${manyLocked.length} locked: +${COVERAGE_LADDER[n][manyLocked.length] || 0}.</p>${opts.relics ? `<p>In Relics the goal is fixed by the level: ${RELIC_GOALS[n].start} at level 1 and ${RELIC_GOALS[n].step} more each level, with no ceiling, and every board is dealt at random (no bot picks it to fit). Your fill bonuses count toward the goal, so crossing words through locked tiles to cover the board is what carries a run, and the relics you keep stack up as the goal climbs.</p>` : `<p>In Multi Round the goal is fixed by the level: ${GOAL_SCHEDULE[n].start} at level 1 and ${GOAL_SCHEDULE[n].step} more each level, with no ceiling. Each board is chosen to fit its goal: a bot plays a few candidates and the one kept is the board whose word points come closest to making the goal ${GOAL_START_PERCENT}% of them at level 1 and ${GOAL_STEP_PERCENT} percentage points more each level. Your fill bonuses count toward the goal, so crossing words through locked tiles to cover the board is what carries a run.</p>`}`,
      },
      ...(opts.relics ? [relicPage] : opts.perks ? [perkPage] : [twistPage]), // the mode's own page, last: the twists, unless a perk or Relics run is in play
    ];
  }

  function show(i) {
    index = Math.max(0, Math.min(pages.length - 1, i));
    const page = pages[index];
    $('#tut-step').textContent = `${index + 1} of ${pages.length}`;
    $('#tut-title').textContent = page.title;
    $('#tut-text').innerHTML = page.html;
    $('#tut-back').disabled = index === 0;
    $('#tut-next').textContent = index === pages.length - 1 ? 'Done' : 'Next';
    const dots = $('#tut-dots');
    dots.innerHTML = '';
    pages.forEach((_, k) => {
      const d = document.createElement('span');
      if (k === index) d.classList.add('on');
      dots.appendChild(d);
    });
    runDemo(page);
  }

  /** Every page gets the height of the tallest page's text, so the sheet does not jump between pages. */
  function fixTextHeight() {
    const text = $('#tut-text');
    text.style.height = '';
    let max = 0;
    for (const p of pages) {
      text.innerHTML = p.html;
      max = Math.max(max, text.offsetHeight);
    }
    text.style.height = `${max}px`;
  }

  let onClose = null; // told when the tutorial closes (the twist dialog of a first daily waits for it)

  /** Open the tutorial for a board size; opts: { mode: 'levels'|'free'|'daily'|'challenge'|'tutorial', goal, perks, relics, twist, turns, freeMoves, onClose } from the game in play (perks or relics swaps the last page for that mode's; twist names the board's twist). */
  function open(n, opts = {}) {
    unlockAudio();
    onClose = typeof opts.onClose === 'function' ? opts.onClose : null;
    size = TURNS_BY_SIZE[n] ? n : 5;
    ensureBoard(size);
    pages = buildPages(size, opts);
    openSheet(sheet);
    fixTextHeight();
    show(0);
    $('#tut-next').focus();
  }

  function close() {
    runId++;
    closeSheet(sheet);
    const cb = onClose;
    onClose = null;
    if (cb) setTimeout(cb, 0); // after this event is done: the Escape that closed the tutorial must not reach what the callback opens
  }

  $('#tut-close').addEventListener('click', close);
  $('#tut-back').addEventListener('click', () => show(index - 1));
  $('#tut-next').addEventListener('click', () => (index === pages.length - 1 ? close() : show(index + 1)));
  window.addEventListener('resize', () => {
    if (!sheet.hidden) fixTextHeight();
  });
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) close();
  });
  document.addEventListener('keydown', (e) => {
    if (sheet.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowRight') show(index + 1);
    else if (e.key === 'ArrowLeft') show(index - 1);
  });

  return { open, close };
}
