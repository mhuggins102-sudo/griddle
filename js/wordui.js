// Word game UI: a 5x5 letter grid, 20 turns, lock words to bank points. Fits a portrait phone.
// Everything is played directly on the board with gestures:
//   drag a tile onto a neighbour  -> swap
//   flick a row or column         -> slide: a quick swipe, let go while the finger is still moving (a slow drag, a
//                                    finger that stops on the neighbour, or a tile held a beat before it moves, swaps;
//                                    Settings › Slide controls can swap the flick for arrow buttons, a four-way pad, or E:
//                                    a tile moved at once slides, one held till it lights up swaps or opens its menu)
//   press and hold a tile         -> menu: nudge down, nudge up, draw, wild (locked tiles); Settings › Tile menu
//                                    can show it as board tiles instead of words
//   tap the first and last letter -> lock the word between them
// Modes: levels (Multi Round: a fixed goal per board, pass to advance), free (Single Round: one board, no goal)
// and daily (the Daily Grid: one board a day, the same for everyone, one try). Practice mode (a setting) lists
// the words on the board and offers Undo; a practice board is not counted. The daily grid ignores it.

import { randomSeed } from './rng.js';
import { gameSlot } from './game.js';
import { dailyKey, dailySpec, shiftDay, isDailyKey, dayPossessive, applyDailyTwist, twistTag, TWIST_BY_ID, pickTwist, dailyRecords, dayPlayed } from './daily.js';
import { initBotWalk } from './botwalk.js';
import { CHALLENGE_BY_ID, challengeState, challengeScores, passes, marathonState, marathonPlay, marathonNext, TIER_NAMES } from './challenges.js';
import { openSheet, closeSheet, trapTab } from './sheet.js';
import { buildBoardSkeleton, tileIn, tileStep, animateAction, animateMoves, beginMoves, removeGhosts, clearTileEffects, syncMarks, twistLabel, wait, ANIM_MS } from './board.js';
import {
  CARD_BY_ID, FAMILIES, cardText, cardCost, emptyPerk, newPerkRun, beginLevel, goldForPass, playBlock, rotateBlocks,
  rotateRing, bigNudgeOptions, peekDraws, applyPerkAction, powerPairCells, perkSummary, perkLabel, shopOrder, shopBuyBlock, shopTake,
} from './perks.js';
import {
  DICT_VERSION, dealLetters, createWordState, applyWordAction, validateWordAction, findWords, findWordAt, lockWord, parseDictionary, bagTotal, drawableCount, letterValue,
  describeWordCells, wordShareLine, slideMoves, coverageBonusFor, finalScore, shortfallPenalty, nudgeLetter, lineCellsFree,
  turnLimit, gridOfState, WILD, LETTERS, COVERAGE_TARGET, WILD_COST, SIZES, fullCoverTurnBonus, isBoardFull, FULL_COVER_TURN_BONUS,
  COVERAGE_LADDER, MAX_WILDS, moveRefusal, LENGTH_BONUS, extrasTotal,
} from './words.js';
import { botPlay, botDaily, replayBot, expandSteps, goalFor, targetBotScore, closestToTarget, CANDIDATE_BOARDS, BOT_RECORD_VERSION } from './wordbot.js';
import {
  RELIC_BY_ID, KINDS, KIND_ORDER, newRelicRun, beginRelicLevel, relicGoal, ensureOffer, offerPending as relicOfferPending, pickRelic, unpickRelic, relicBlock, relicName, relicText,
  placementText, levelNotes, netCatches, timeBankAfterPass, changeableLetters,
} from './relics.js';
import { play } from './sound.js';
import { encodeBoard, decodeBoard, shareLink, bagForBoard, renderShareCard } from './share.js';
import { LESSON_BOARD, LESSON_DRAW_SEED, LESSON_SIZE, LESSON_STEPS, lessonPerk, lessonMatches, lessonLockMatches, lessonTapMatches, lessonOnCard } from './lesson.js';
import { cellKey } from './words.js';

const $ = (sel) => document.querySelector(sel);

/** Gesture tuning (CSS pixels, milliseconds, tile widths). */
const LONG_PRESS_MS = 420; // hold this long without moving to open the tile menu
const HOLD_MS = 250; // Slide controls E: a tile held still this long is taken in hand (it buzzes and changes colour); moved after that it swaps, let go it opens its menu; moved before that, its line slides
const HOLD_PULSE_MS = 20; // the buzz that marks the hold
const LINE_FOCUS_LINGER_MS = 1500; // a line held with two fingers stays lit this long after they lift
const TAP_SLOP = 8; // movement below this is a tap
const SWAP_TRAVEL = 0.4; // tiles: minimum travel towards a neighbour to drop onto it
const SWAP_CROSS = 0.7; // tiles: maximum sideways wobble for a drop
const DIAG_TRAVEL = 0.35; // tiles, each way: a corner-to-corner drag at least this far along and across drops onto the diagonal neighbour (Corner Cutter)
const DIAG_RATIO = 0.5; // the shorter leg of such a drag is at least this share of the longer: nearer the corner than the side
/**
 * Flick or drag? Speed decides, read over the whole movement rather than its last instant. A flick is
 * quick and usually longer than a tile; a drag is slow, and a slow drag is always a swap with the
 * neighbour in its direction, however far it goes. The boundary is a line in (distance, average
 * speed): the speed needed to count as a flick falls with distance, FLICK_SPEED_AT_ZERO minus
 * FLICK_SPEED_PER_TILE per tile, but never below FLICK_MIN_SPEED, all in tiles per second. With 24,
 * 16 and 4: half a tile needs 16 tiles/s, one tile 8, and anything longer at least 4, so a slow
 * crawl across two tiles is still a drag. While the finger is down the same numbers decide when the
 * drag is confirmed: once the movement averages under FLICK_MIN_SPEED it is slower than any flick could
 * be, whatever distance it goes on to cover, so the neighbour lights up and that release will swap.
 */
const FLICK_SPEED_AT_ZERO = 24;
const FLICK_SPEED_PER_TILE = 16;
const FLICK_MIN_SPEED = 4;
const FLICK_MIN_TRAVEL = 0.3; // tiles: anything shorter is a wobble, never a flick
// Two readings settle most flick-or-swap doubts before the average speed is asked: a finger that rested on the tile
// before it moved has grabbed it (a drag, however fast it goes), and the speed at which the finger lifts says whether
// it had stopped (a swap) or was still going (a flick). Speeds count a tile as at least SPEED_UNIT_PX wide, so a small
// board asks the same finger speed as a large one.
const GRAB_MS = 90; // ms resting on the tile before it moves: a grab
const RELEASE_WINDOW_MS = 70; // ms of samples the release speed is read over
const STOP_SPEED = 2; // tiles/s: lifted slower than this, the finger had stopped
const LIFT_SPEED = 8; // tiles/s: lifted faster than this, the finger was still moving
const SPEED_UNIT_PX = 64; // px: the least a tile counts for in a speed
const FLICK_HINT_ON = 1.2; // the flick hint lights at this multiple of the flick line and goes out under FLICK_HINT_OFF of it
const FLICK_HINT_OFF = 1.0; // the line itself: a lit line never swaps on a release the average decides
const REST_MS = RELEASE_WINDOW_MS + 30; // ms without a sample: the finger has stopped, and a lift now reads as a stop
const MIN_BOARD_PX = 230; // the board never shrinks below this under the result sheet (about 36px tiles on a 5x5)
const LESSON_BOARD_PX = 120; // the guided game's finished board under its result card, whose four figures (and the hand under them) must show
const MIN_SHEET_PX = 190; // the sheet keeps at least its head and foot; the middle scrolls
const PASS_PAUSE_MS = 900; // between the goal being reached and the result card, so the last word is seen landing

export function initWordMode(ctx) {
  const w = {
    dict: null,
    game: null, // { seed, drawSeed, size, state, mode: 'levels'|'free'|'daily', level, goal, botScore, history, replay, retry, practice, daily }
    first: null, // first letter tapped for a lock
    pending: null, // candidate chosen from the found-words list, awaiting Lock
    found: [],
    animating: false,
    over: false,
    showBag: false,
    transient: null, // { text, cls } shown in the strip for a moment
    transientTimer: null,
    gesture: null,
    finishTimer: null, // a deferred end-of-board finish, bound to the game it was scheduled for
    menuCell: null,
    pointerTs: 0,
    worker: null,
    workerJob: 0,
    botRuns: new Set(), // the days GridBot is playing right now
    botWalk: null, // GridBot's walk-through sheet (js/botwalk.js)
    resultDay: null, // the day a result card is about (a daily grid, or the day a replay plays again)
    resultTotal: null, // and its total, for the GridBot line
    preparing: null, // { level, size, promise } for the board being chosen in the background
    perk: null, // a card being targeted on the board: { id, picked: [cells] }
    preview: null, // a card's choice being shown on the board before it is locked in (openPreview)
    lineFocus: null, // { cells, pointers: Set, timer }: two fingers on the ends of a line, the rest of the board dimmed
  };
  const boardEl = $('#wboard');
  w.botWalk = initBotWalk();
  const frameEl = $('#w-frame'); // the arrow buttons round the board (Settings › Slide controls A to C); display: contents otherwise
  const wrapEl = frameEl.parentElement;

  function makeLetterFace() {
    const face = document.createElement('div');
    face.className = 'face letter';
    face.innerHTML = '<span class="ch"></span><span class="val"></span>';
    return face;
  }
  let boardSize = 0;
  /** Build the tile grid for a board size (once per size change). */
  function ensureBoard(size) {
    if (boardSize === size) return;
    boardSize = size;
    buildBoardSkeleton(boardEl, makeLetterFace, { arrows: false, size });
    boardEl.style.setProperty('--n', String(size));
    boardEl.dataset.size = String(size);
    buildFrame(size);
  }

  /** One arrow button at each end of every row and column, in four gutters round the board; shown only with Slide controls A to C (C hides two gutters). */
  function buildFrame(size) {
    for (const g of frameEl.querySelectorAll('.gutter')) g.remove();
    frameEl.classList.toggle('n6', size === 6); // the gutters share the board's padding and gap
    const gutter = (side, axis, dir) => {
      const d = document.createElement('div');
      d.className = `gutter ${side}`;
      const way = side === 'top' ? 'up' : side === 'bottom' ? 'down' : side;
      for (let i = 0; i < size; i++) {
        const cell = document.createElement('span');
        cell.className = 'acell';
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `arrow ${way}`;
        b.dataset.axis = axis;
        b.dataset.index = String(i);
        b.dataset.dir = String(dir);
        b.setAttribute('aria-label', `Slide ${axis === 'row' ? 'row' : 'column'} ${i + 1} ${way}`);
        cell.appendChild(b);
        d.appendChild(cell);
      }
      return d;
    };
    frameEl.prepend(gutter('top', 'col', -1));
    boardEl.before(gutter('left', 'row', -1));
    boardEl.after(gutter('right', 'row', 1));
    frameEl.append(gutter('bottom', 'col', 1));
  }
  ensureBoard(5);
  const grid = () => gridOfState(w.game.state);
  const limit = () => turnLimit(w.game.state);

  function setFace(tile, ch) {
    const face = tile.firstElementChild;
    face.querySelector('.ch').textContent = ch === WILD ? '★' : ch;
    face.querySelector('.val').textContent = ch === WILD ? '' : String(letterValue(ch));
    face.classList.toggle('wild', ch === WILD);
  }
  const tileEl = (cell) => tileIn(boardEl, cell);
  const practiceOption = () => !!(ctx.store.settings && ctx.store.settings.practice);
  const wordsOption = () => !!(ctx.store.settings && ctx.store.settings.showWords); // practice mode's word list
  const SLIDE_OPTIONS = ['flick', 'arrows', 'tap', 'two', 'pad', 'hold']; // Settings › Slide controls: Default (flick a tile), A (arrow buttons round the board), B (a tapped tile's arrows, one step a press), C (arrows at the right and the foot only), D (a tapped tile's row or column by a four-way pad between the board and the legend, one step a press), E (a tile moved at once slides its line; held till it lights up it swaps by a drag or opens its menu by a release)
  const slideOption = () => (ctx.store.settings && SLIDE_OPTIONS.includes(ctx.store.settings.slide) ? ctx.store.settings.slide : 'flick');
  const holdOn = () => slideOption() === 'hold'; // E: a tile held till it buzzes is in hand (a drag swaps, a release opens its menu); moved before the buzz, its line slides
  const arrowsOn = () => slideOption() !== 'flick' && !holdOn(); // the flick is off: a line moves by its arrows, and any movement of a tile onto a neighbour is a swap
  const sideBySideLayout = () => matchMedia('(orientation: landscape) and (min-width: 640px)').matches; // the landscape layout: the panel beside the board, where the result card docks
  const padOn = () => slideOption() === 'pad'; // D: no gutters, a four-way pad in the strip
  const frameWanted = () => arrowsOn() && !padOn() && !!w.game && (sideBySideLayout() || (!w.over && ($('#w-result').hidden || !$('#w-offer').hidden))); // the gutters show round a live board; under a result sheet that covers the board (a level passed, the board's end) their room goes back to the board, so a short phone still fits the whole board above the card; a relic offer lies over the board whole, and in landscape the card docks beside the board, so there the frame stays
  const MENU_OPTIONS = ['words', 'corner', 'beside', 'inline']; // Settings › Tile menu: Default (letters with words), A (tiles, the arrow in the corner), B (tiles, the arrow beside the tile), C (tiles, the arrow beside the letter)
  const menuOption = () => (ctx.store.settings && MENU_OPTIONS.includes(ctx.store.settings.tileMenu) ? ctx.store.settings.tileMenu : 'words');
  const NO_PRACTICE = new Set(['daily', 'challenge']); // the modes practice mode never touches: no undo, no word list
  /** Practice mode as it applies to the board in play: Undo is offered (and the words listed, if that switch is on). Never on the daily grid or a challenge. */
  const practiceLive = () => !!(w.game && w.game.practice && !NO_PRACTICE.has(w.game.mode) && practiceOption());
  /** Mamacita mode: practice mode's house rules (a word may lock on locked tiles alone; Boggle redraws every unlocked tile). */
  const mamacitaLive = () => practiceLive() && !!(ctx.store.settings && ctx.store.settings.mamacita);
  /** The guided first game (js/lesson.js): a fixed board, never saved, recorded or posted; its scripted steps refuse any other move. */
  const isLesson = () => !!(w.game && w.game.mode === 'tutorial');
  /** The lesson's step in play, or null outside a lesson (the last step, a page on the result card, stays in play). */
  const lessonStep = () => (isLesson() && w.game.lesson && w.game.lesson.step < LESSON_STEPS.length ? LESSON_STEPS[w.game.lesson.step] : null);
  const lessonOpts = () => ({ slide: slideOption(), tileMenu: menuOption() }); // the step's words follow the controls and the menu look in use
  /** A move other than the step's: refused, the reminder said in the strip (scrolled into view where it sits below the fold, as under D on a 320x568 phone), the card flashed, the step's tiles shaken. */
  function lessonRefuse(step) {
    if (step.cells.length) shakeCells(step.cells);
    play('buzz');
    say(step.short(lessonOpts()), 'bad', 2800); // the one-line reminder, under the board
    const msg = $('#w-msg');
    if (msg && msg.getBoundingClientRect().bottom > window.innerHeight) msg.scrollIntoView({ block: 'nearest' }); // the strip sits below the fold at 320x568 under D
    const card = $('#w-coach'); // and the card flashes, its height unchanged
    card.classList.remove('refused');
    void card.offsetWidth; // the animation restarts on a second refusal
    card.classList.add('refused');
    clearTimeout(w.refuseTimer);
    w.refuseTimer = setTimeout(() => card.classList.remove('refused'), 750); // past the animation (and with motion reduced, where it never ends)
  }
  /** The step asked for is done: on to the next, with the board as it stands now kept for Prev. */
  function lessonAdvance() {
    if (!isLesson() || !w.game.lesson) return;
    const L = w.game.lesson;
    L.history ||= [];
    L.history[L.step] = snapshotForUndo(w.game.state); // the state the step was shown on (a move's caller advances before it applies the move)
    L.step++;
    w.first = null; // a pick made on one step never carries into the next (B and D drop theirs after a step in any case)
    clearTransient(); // a refusal's reminder in the strip would outlive the step it named
    renderStrip();
  }
  /** Prev on the card: the step before, with the board as it stood when that step was shown; a finished board comes back into play. */
  function lessonBack() {
    const L = isLesson() && w.game.lesson;
    if (!L || L.step <= 0 || w.animating) return;
    cancelGesture();
    L.step--;
    const snap = (L.history || [])[L.step];
    if (snap) w.game.state = snap;
    L.history.length = L.step;
    w.game.history = []; // nothing to undo across a step taken back (a lesson has no Undo in any case)
    w.first = null;
    w.pending = null;
    w.perk = null;
    closeMenu();
    closeTilePop();
    closePreview();
    clearTransient();
    if (w.over && !lessonOnCard(L.step)) { // the board had been scored and the step is one of the board's: open again for its move
      w.over = false;
      w.share = null;
      w.lastBoard = null;
      w.resultDay = null;
      closeSheet($('#w-result'));
      $('#screen-word').classList.remove('sheet-up');
      $('#screen-word').classList.remove('over');
      $('#w-strip').hidden = false;
      $('#w-locked').hidden = false;
      fitBoardAbove(); // the board gets its size back
    }
    play('tap');
    renderAll();
  }
  /** A press off the board (the score, a word's chip, a figure of the result card) during a lesson: the step that asked for it is done. */
  function lessonTapped(target, index) {
    if (!lessonTapMatches(lessonStep(), target, index)) return;
    lessonAdvance();
    renderCoach(); // the card only: a full render would close the popup the press just opened
    const step = lessonStep(); // the next step's tiles ring now, under the popup
    document.querySelectorAll('#wboard .tile[data-cell]').forEach((t) => t.classList.toggle('coach-target', !!step && step.cells.includes(Number(t.dataset.cell))));
    placePop(); // the card's new words moved its anchor: the popup follows, so it does not cover the chip
  }

  // ---- the guided game's pointing hands: fixed over the screen at what a step asks the player to press (the turn count, the
  // score, the bag button, a word's chip), re-placed on scroll and resize, out of the way while a popup is up; the result card
  // gets one hand in the band under its figures (placeResultHand), moved on as each is pressed
  const FINGER_SVG = '<svg viewBox="0 0 24 28" aria-hidden="true"><path d="M10 2.2c0-1 .8-1.7 1.7-1.7s1.7.7 1.7 1.7v9.3h.9V9.6c0-1 .8-1.7 1.7-1.7s1.7.7 1.7 1.7v2.4h.9v-1.2c0-1 .8-1.7 1.7-1.7s1.7.7 1.7 1.7v8.4c0 3.9-3.1 7-7 7h-1.4c-2.3 0-4.4-1.1-5.7-3l-3.7-5.3c-.5-.8-.3-1.9.5-2.4.8-.5 1.8-.3 2.3.5L10 16.8V2.2z"/></svg>';
  let fingerAnchors = []; // () => the element each hand points at
  function setFingers(anchors) {
    fingerAnchors = anchors;
    placeFingers();
    clearTimeout(w.fingerTimer);
    if (anchors.length) w.fingerTimer = setTimeout(placeFingers, 350); // again once a new chip's slide-in (lwIn) has ended: its rect was mid-animation
  }
  function placeFingers() {
    const layer = $('#w-fingers');
    const blocked = !$('#w-tilepop').hidden;
    const els = blocked ? [] : fingerAnchors.map((f) => f()).filter((el) => el && el.isConnected);
    while (layer.children.length > els.length) layer.lastChild.remove();
    while (layer.children.length < els.length) {
      const d = document.createElement('div');
      d.className = 'finger';
      d.innerHTML = FINGER_SVG;
      layer.appendChild(d);
    }
    els.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const f = layer.children[i];
      f.hidden = r.width === 0 || r.bottom < 0 || r.top > window.innerHeight;
      f.style.left = `${Math.round(r.left + r.width / 2)}px`;
      f.style.top = `${Math.round(r.bottom - 6)}px`; // the fingertip over the anchor's lower edge
    });
  }
  /** What a step's hand points at (and what the focus goes to after Next). */
  function stepAnchor(step) {
    if (!step || !step.target) return null;
    if (step.target === 'turn') return $('#w-turn-item');
    if (step.target === 'score') return $('#w-score-item');
    if (step.target === 'bag') return $('#w-bag-btn');
    if (step.target === 'word') return $(`#w-locked .lw[data-i="${step.word}"]`);
    if (step.target === 'cell') return $(`#wboard .tile[data-cell="${step.cell}"]`); // a tile of the board (the ×2 square's page)
    if (step.target === 'figure') return $(`#w-tally .rs-tile[data-pop="${step.pop}"]`);
    return null;
  }
  /**
   * The result card's hand: one, under the figure the step names (in the tally's band below the tiles, so no tile
   * grows for it; the sheet is above the fixed layer, so the hand lives in the sheet). None on any other step.
   */
  function placeResultHand() {
    const tally = $('#w-tally');
    const step = lessonStep();
    const target = step && step.target === 'figure' && w.over ? stepAnchor(step) : null;
    let hand = tally.querySelector(':scope > .finger');
    if (!target) {
      if (hand) hand.remove();
      return;
    }
    if (!hand) {
      hand = document.createElement('div');
      hand.className = 'finger';
      hand.innerHTML = FINGER_SVG;
      tally.appendChild(hand);
    }
    hand.style.left = `${Math.round(target.offsetLeft + target.offsetWidth / 2)}px`;
    hand.style.top = `${Math.round(target.offsetTop + target.offsetHeight - 6)}px`; // the fingertip over the figure's lower edge
  }
  const isChallenge = () => !!(w.game && w.game.mode === 'challenge');
  const challenge = () => (isChallenge() && CHALLENGE_BY_ID[w.game.challenge]) || null; // the challenge in play, from the catalogue
  const rules = () => (w.game && w.game.state.rules) || null; // a challenge's rules, as the engine reads them
  /** Whether a Draw offers three letters: the Choice Draw card is armed, or the challenge makes every draw one. */
  const choiceDrawOn = (st) => !!(st && st.perk && (st.perk.choiceDraw || (st.rules && st.rules.choiceDraws)));
  /** Whether Undo has a move to take back: never past a draw (random) or past a card played (only Rewind takes a card back). */
  function undoable() {
    const g = w.game;
    if (!g || !g.history.length) return false;
    const top = g.history[g.history.length - 1];
    return !top.undoneDraw && !top.card;
  }
  const isLevels = () => w.game && w.game.mode === 'levels';
  const perks = () => (w.game && w.game.perks) || null; // the run's perk record (gold, deck, hand), or null
  const runKind = () => (ctx.store.settings && !ctx.store.settings.practice ? (ctx.store.settings.run === 'relics' ? 'relics' : 'gold') : null); // what a new Multi Round run earns (the Free Play switch): gold for perk cards, or relics; nothing in practice mode, when a run plays plain
  const perksEnabled = () => runKind() === 'gold';
  /** A run earning gold and shopping between levels (a retry carries a hand but earns nothing). */
  const perkRun = () => !!(w.game && w.game.perks && !w.game.perks.retry);
  const relics = () => (w.game && w.game.relics) || null; // the Relics run record (what is kept, what is used this level), or null
  const dailyTwist = () => (w.game && w.game.twist && TWIST_BY_ID[w.game.twist]) || null; // the board's twist (a daily grid's, or one chosen under Free Play), from the catalogue, or null
  const extrasName = () => (isLesson() || isChallenge() || dailyTwist() ? 'twists' : relics() ? 'relics' : 'cards'); // the result card's figure for the extra points (a challenge's rule and the lesson's ×2 square pay like a twist)
  const extrasNoun = () => extrasName().replace(/s$/, ''); // its singular, for the hints ("the twist points")
  const relicsEnabled = () => runKind() === 'relics';
  const nameOf = (id) => (CARD_BY_ID[id] && CARD_BY_ID[id].name) || (RELIC_BY_ID[id] && RELIC_BY_ID[id].name) || 'A card';
  const offerPending = () => relicOfferPending(relics()); // a passed level still waiting for its relic to be chosen
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  async function ensureDict() {
    if (w.dict) return true;
    try {
      const res = await fetch(`data/words.txt?v=${DICT_VERSION}`); // versioned: a changed list is never served stale
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      w.dict = parseDictionary(await res.text());
      return true;
    } catch (e) {
      ctx.showToast(`Could not load the word list (${e.message}).`, 6000);
      return false;
    }
  }

  function persist() {
    if (w.over || isLesson()) return; // a finished board has already been recorded and cleared from the store; the guided game is never saved
    ctx.store[gameSlot(w.game.mode)] = w.game; // each kind of game keeps its own slot
    ctx.saveStore(ctx.store);
  }

  // ---------------------------------------------------------------------------
  // The bot (web worker, main-thread fallback) and the board chosen for a level

  /** Play a board with the bot off the main thread; resolves its result, or null if the bot failed. */
  function runBot(seed, size) {
    const { board, bag } = dealLetters(seed, size);
    return workerJob({ board, bag }, () => botPlay(board, bag, w.dict));
  }

  /** GridBot's line for a day's grid (js/wordbot.js botDaily), off the main thread; null if it failed. */
  function runDailyBot(day) {
    return workerJob({ daily: day }, () => botDaily(day, w.dict));
  }

  /** A job for the bot worker: the message (an id is added) and the same work done inline, for a device without workers or a worker that failed. */
  function workerJob(message, work) {
    const inline = () => new Promise((resolve) => setTimeout(async () => { // let the screen paint first
      try {
        await ensureDict();
        resolve(work());
      } catch {
        resolve(null);
      }
    }, 0));
    if (typeof Worker === 'undefined') return inline();
    try {
      if (!w.worker) {
        w.worker = new Worker(new URL('./wordbot-worker.js', import.meta.url), { type: 'module' });
        w.pendingJobs = new Map();
        w.worker.onmessage = (e) => {
          const pending = w.pendingJobs.get(e.data.id);
          if (!pending) return;
          w.pendingJobs.delete(e.data.id);
          if (e.data.error) pending.inline().then(pending.resolve);
          else pending.resolve(e.data.result);
        };
        w.worker.onerror = () => {
          const jobs = Array.from(w.pendingJobs.values());
          w.pendingJobs = new Map();
          try {
            w.worker.terminate();
          } catch {
            // already gone
          }
          w.worker = null;
          w.botWorkerDown = true; // the prefetch stands down; on-demand runs fall back to the main thread
          for (const p of jobs) p.inline().then(p.resolve);
        };
      }
      const id = ++w.workerJob;
      return new Promise((resolve) => {
        w.pendingJobs.set(id, { resolve, inline });
        w.worker.postMessage({ id, ...message });
      });
    } catch {
      return inline();
    }
  }

  // ---------------------------------------------------------------------------
  // GridBot: the computer's line on each daily grid (Settings), computed once a day, kept per day

  const gridBotOn = () => !ctx.store.settings || ctx.store.settings.gridBot !== false;
  /** The stored record for a day, or null. A record, once kept, is never computed again while the engine's version matches: it is the line the player saw. */
  function gridBotRecord(day) {
    const rec = ctx.store.word.gridBot && ctx.store.word.gridBot[day];
    const wellFormed = rec && rec.v === BOT_RECORD_VERSION && typeof rec.score === 'number' && Array.isArray(rec.steps)
      && rec.steps.every((s) => Array.isArray(s) && typeof s[0] === 'string' && s[0].length === 1 && 'LSWNDX'.includes(s[0])); // every step a known kind
    return wellFormed ? rec : null; // an older engine's line, or a damaged one, is played again
  }
  /** The record for a day; with none, GridBot plays the day now (off the main thread) and the card and the sheet are refreshed when it lands. */
  function gridBot(day) {
    if (!isDailyKey(day) || !gridBotOn()) return null;
    const rec = gridBotRecord(day);
    if (!rec) ensureGridBot(day);
    return rec;
  }
  function ensureGridBot(day) {
    if (!isDailyKey(day) || !gridBotOn() || gridBotRecord(day) || w.botRuns.has(day)) return;
    w.botRuns.add(day);
    runDailyBot(day).then((rec) => {
      w.botRuns.delete(day);
      if (!rec || rec.key !== day || rec.v !== BOT_RECORD_VERSION || typeof rec.score !== 'number' || !Array.isArray(rec.steps)) return; // the card and the sheet are left as they are: another run would only fail the same way
      ctx.store.word.gridBot ||= {};
      if (!gridBotRecord(day)) { // an older engine's record, or none, gives way; a current one (none can have landed: botRuns holds the day) stays
        ctx.store.word.gridBot[day] = rec;
        ctx.saveStore(ctx.store);
      }
      syncGridBot();
      if (ctx.leaderboard && ctx.leaderboard.gridBotReady) ctx.leaderboard.gridBotReady(day);
    });
  }
  /** GridBot's records for the days the leaderboard opens on (today and yesterday), computed ahead for the days this device has played, so the row is there the moment the sheet opens. */
  function prefetchGridBot(days) {
    if (!gridBotOn() || typeof Worker === 'undefined' || w.botWorkerDown) return; // on the main thread the run would stall the home screen: those devices compute on demand, as before
    const recs = dailyRecords(ctx.store.word);
    for (const day of days) if (isDailyKey(day) && dayPlayed(recs, day)) ensureGridBot(day); // the worker takes them one after the other
  }
  /** The result card's GridBot line: the figure against the player's, a tap for the walk-through; 'playing' while the line is computed. */
  function syncGridBot() {
    const el = $('#w-result-bot');
    const day = w.resultDay;
    el.hidden = !day || !gridBotOn();
    if (el.hidden) return;
    const rec = gridBot(day);
    if (!rec) {
      el.disabled = true;
      el.innerHTML = `${BOT_GLYPH}GridBot is playing…`;
      el.removeAttribute('aria-label');
      return;
    }
    const mine = w.resultTotal;
    const diff = typeof mine === 'number' ? mine - rec.score : null;
    const verdict = diff === null ? '' : diff > 0 ? `you by ${diff}` : diff < 0 ? `${-diff} ahead of you` : 'a tie';
    el.disabled = false;
    el.innerHTML = `${BOT_GLYPH}GridBot${verdict ? `<small>${diff > 0 ? `you beat it by ${diff}` : verdict}</small>` : ''}<b>${rec.score}</b><span class="chev" aria-hidden="true">›</span>`;
    el.setAttribute('aria-label', `GridBot scored ${rec.score}${verdict ? diff > 0 ? `, you beat it by ${diff}` : diff < 0 ? `, ${-diff} ahead of you` : ', a tie' : ''}. Tap to walk through its line`);
  }
  const BOT_GLYPH = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="7" width="14" height="10" rx="3"/><circle cx="7.5" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="12.5" cy="12" r="1.3" fill="currentColor" stroke="none"/><path d="M10 7V4m-2 0h4"/></svg>';
  /** The walk-through of GridBot's line for a day: the record replayed on the day's board (as far as the word list still allows), then the sheet. */
  async function openBotWalk(day) {
    const rec = gridBotRecord(day);
    if (!rec) return;
    await ensureDict();
    const spec = dailySpec(day);
    const { board, bag } = dealLetters(spec.seed, spec.size);
    const start = applyDailyTwist(createWordState(board, bag, spec.drawSeed), spec);
    let replay = null;
    for (let n = rec.steps.length; n >= 0 && !replay; n--) { // the whole line, or the longest start of it the word list still replays
      try {
        replay = replayBot(start, rec.steps.slice(0, n), w.dict);
      } catch {
        replay = null;
      }
    }
    if (!replay) return;
    let tail = [];
    let broken = false; // the rest of the line cannot even be read (a record from a newer build, or a damaged store)
    try {
      tail = expandSteps(rec.steps.slice(replay.steps.length));
    } catch {
      tail = [];
      broken = true;
    }
    const last = replay.states[replay.states.length - 1];
    const whole = !broken && replay.steps.length === rec.steps.length; // the final page only for a line replayed to its end
    w.botWalk.open({ day, size: spec.size, rec, states: replay.states, steps: replay.steps, tail, broken, final: whole ? { state: last, rows: scoreRows(last, 'twists') } : null });
  }

  /** The bot's figures for a board: what the result card and the retry carry. */
  const botData = (result) => ({ botScore: result ? result.banked : 0, botFinal: result ? result.score : 0, botWords: result ? result.words.map((x) => x.word) : [] });

  /**
   * Choose a board for a level: the bot plays up to CANDIDATE_BOARDS fresh boards and the one whose banked
   * points come closest to the level's target is kept (a board within 3% of it is kept at once). Resolves
   * { seed, botScore, botFinal, botWords }.
   */
  async function prepareLevel(level, size, avoidSeed = null) {
    const target = targetBotScore(level, size);
    const results = [];
    for (let k = 0; k < CANDIDATE_BOARDS; k++) {
      const seed = randomSeed();
      if (seed === avoidSeed) continue;
      const r = await runBot(seed, size);
      if (!r) continue;
      results.push({ seed, banked: r.banked, result: r });
      if (Math.abs(r.banked - target) <= 0.03 * target) break;
    }
    const best = closestToTarget(results, target);
    if (!best) return { seed: randomSeed(), ...botData(null) }; // the bot failed everywhere: an unmeasured board, still playable
    return { seed: best.seed, ...botData(best.result) };
  }

  /** Start choosing a level's board in the background; the result waits in the store for start(). */
  function prefetch(level, size) {
    const ready = ctx.store.prepared;
    if (ready && ready.level === level && ready.size === size) return;
    if (w.preparing && w.preparing.level === level && w.preparing.size === size) return;
    const job = { level, size, promise: null };
    job.promise = ensureDict().then((ok) => (ok ? prepareLevel(level, size) : null)).then((prep) => {
      if (w.preparing === job) w.preparing = null;
      if (!prep) return null;
      ctx.store.prepared = { level, size, ...prep };
      ctx.saveStore(ctx.store);
      return prep;
    });
    w.preparing = job;
  }

  /** The board prepared for a level, from the store or the job in flight, or chosen now; the store slot is spent. */
  async function takePrepared(level, size) {
    const ready = ctx.store.prepared;
    if (ready && ready.level === level && ready.size === size) {
      ctx.store.prepared = null;
      return ready;
    }
    if (w.preparing && w.preparing.level === level && w.preparing.size === size) {
      ctx.showToast(`Dealing level ${level}…`, 1500);
      const prep = await w.preparing.promise;
      if (prep) {
        ctx.store.prepared = null;
        return prep;
      }
    }
    ctx.showToast(`Dealing level ${level}…`, 1500);
    return prepareLevel(level, size);
  }

  /** An old save without the bot's figures gets them in the background (the goal itself is fixed by the level). */
  function ensureBotData(game) {
    if (game.mode !== 'levels' || game.botScore !== null || game.retry || game.relics) return; // a Relics board is random: no bot figure to show
    runBot(game.seed, game.size).then((result) => {
      if (w.game !== game || game.botScore !== null) return;
      Object.assign(game, botData(result));
      persist();
    });
  }

  // ---------------------------------------------------------------------------
  // Start / resume

  /**
   * start(true) resumes the saved game. start(false, { mode: 'levels'|'free', level, seed, drawSeed, replay, note })
   * starts a new board; seed/drawSeed replay a known board; note is shown briefly under the board.
   */
  async function start(resume, opts = {}) {
    if (w.starting) return; // a second press while a board is being chosen
    w.starting = true;
    try {
      await startGame(resume, opts);
    } finally {
      w.starting = false;
    }
  }

  async function startGame(resume, opts) {
    if (!opts.settle && !(await ensureDict())) return; // a settle scores the save as it is: no word list needed, nothing fetched
    if (opts.mode === 'tutorial') opts = { ...opts, size: LESSON_SIZE, board: LESSON_BOARD.slice(), drawSeed: LESSON_DRAW_SEED, practice: false, twist: undefined, replay: false, retry: undefined, perks: undefined, relics: undefined }; // the guided first game: its own board and draws, no twist, never saved
    const slot = gameSlot(opts.mode || 'free'); // start(true, { mode }) resumes that kind of game; without a mode, a Single or Multi Round
    if (resume && ctx.store[slot]) {
      w.game = ctx.store[slot];
      if (w.game.mode === undefined) w.game.mode = 'free';
      if (w.game.botScore === undefined) w.game.botScore = null;
      if (w.game.goal === undefined) w.game.goal = null;
      if (w.game.history === undefined) w.game.history = w.game.prev && !w.game.undoUsed ? [w.game.prev] : []; // saves from the one-undo days
      if (w.game.retry === undefined) w.game.retry = null;
      if (w.game.size === undefined) w.game.size = w.game.state.size || Math.round(Math.sqrt(w.game.state.board.length));
      if (w.game.practice === undefined) w.game.practice = false;
      if (w.game.mode === 'levels' && w.game.goal === null) w.game.goal = goalFor(w.game.level, w.game.size); // a save from the bot-set days
      if (w.game.perks === undefined) w.game.perks = null;
      if (w.game.relics === undefined) w.game.relics = null;
      if (w.game.perks && !w.game.state.perk) w.game.state.perk = emptyPerk();
      if (w.game.daily === undefined) w.game.daily = null;
      if (w.game.twist === undefined) w.game.twist = null;
      if (w.game.twistPick === undefined) w.game.twistPick = null;
      if (w.game.ofDay === undefined) w.game.ofDay = null;
      if (w.game.challenge === undefined) w.game.challenge = null;
      const savedCh = w.game.mode === 'challenge' ? CHALLENGE_BY_ID[w.game.challenge] : null;
      if (savedCh) {
        // the figures a challenge's twist may change between versions follow the catalogue, as the rule line over the board does
        const st = w.game.state;
        let changed = false;
        if (savedCh.rules && savedCh.rules.turns && (!st.rules || st.rules.turns !== savedCh.rules.turns)) {
          st.rules = { ...(st.rules || {}), turns: savedCh.rules.turns };
          changed = true;
        }
        if (savedCh.perk && st.perk) for (const k of Object.keys(savedCh.perk).filter((key) => key.endsWith('Pts'))) if (savedCh.perk[k] && st.perk[k] !== savedCh.perk[k]) { // every per-word figure a twist pays
          st.perk[k] = savedCh.perk[k];
          changed = true;
        }
        if (changed) ctx.saveStore(ctx.store); // the save follows, so the next load needs no refresh
      }
      if (w.game.undoFloor > 0 && w.game.history[w.game.undoFloor - 1] && !w.game.history[w.game.undoFloor - 1].card) w.game.history[w.game.undoFloor - 1].card = 'played'; // a save from the undo-floor days: the card played there is a tag now
      delete w.game.undoFloor;
      if (w.game.pendingCard) {
        // a card bought and still being aimed (or Rewind's panel still open) when the page was left: its gold comes back and it returns to the shop
        const { id, paid } = w.game.pendingCard;
        w.game.pendingCard = null;
        refund(paid, id);
      }
      if (opts.settle) return; // settleSaved: the save is loaded and nothing is shown
      if (practiceOption() && !NO_PRACTICE.has(w.game.mode) && !w.game.practiceFixed) w.game.practice = true; // once played in practice mode, the board stays practice (a replay keeps the original's setting)
    } else {
      const daily = opts.mode === 'daily' ? dailySpec(isDailyKey(opts.day) ? opts.day : dailyKey()) : null; // a day's grid (today's unless told otherwise): the day decides its size, letters and draws
      const ch = opts.mode === 'challenge' ? CHALLENGE_BY_ID[opts.challenge] || null : null; // a challenge: a fresh board dealt under its rule, its effects; the draws are random
      if (opts.mode === 'challenge' && !ch) return;
      const size = daily ? daily.size : ch ? ch.size : SIZES.includes(opts.size) ? opts.size : 5;
      const level = opts.level || 1;
      const levelsMode = (opts.mode || 'free') === 'levels';
      // the board's twist: the day's on a daily grid; otherwise the one chosen under Free Play (Twists), carried on by a replay, a retry, a shared link or the next level of a run
      const twistId = daily ? daily.twist : !ch && TWIST_BY_ID[opts.twist] ? opts.twist : null;
      // Relics: a new run starts one when Relics is chosen under Multi Round; the next level carries the run on. Its boards are dealt at random. A twist and a run do not mix.
      let relicRun = null;
      if (opts.relics) relicRun = opts.relics;
      else if (levelsMode && !opts.retry && level === 1 && opts.seed === undefined && !twistId && relicsEnabled()) relicRun = newRelicRun(size);
      // a level's board is chosen to fit its goal; the choice is usually made ahead of time
      const prepared = levelsMode && !opts.retry && opts.seed === undefined && !relicRun ? await takePrepared(level, size) : null;
      const seed = daily ? daily.seed : prepared ? prepared.seed : (opts.seed ?? randomSeed());
      const drawSeed = daily ? daily.drawSeed : (opts.drawSeed ?? randomSeed());
      const twistKey = daily ? daily.key : opts.twistDay || String(drawSeed); // where a placed twist lands is hashed from this: the day of a daily grid (or of the daily a replay plays again), else the draw seed, the same on a replay, a retry and through a link
      let state;
      if (ch) state = challengeState(ch, seed, drawSeed);
      else {
        if (opts.board) state = createWordState(opts.board.slice(), bagForBoard(opts.board), drawSeed); // a board from a link or a replay: the bag is what dealing it would leave
        else {
          const { board, bag } = dealLetters(seed, size);
          state = createWordState(board, bag, drawSeed);
        }
        if (twistId) applyDailyTwist(state, { key: twistKey, size, twist: twistId }); // the twist: its flag on, its squares, stickers, tile or line laid where the key puts them (a replay lays them on the same cells)
      }
      // perk cards: a new run starts one when Gold is chosen under Multi Round (the default); the next level carries the run on; a
      // retry of a lost board gets the gold and the shop it had going in, but earns nothing
      let run = null;
      if (opts.perks) run = opts.perks;
      else if (levelsMode && !opts.retry && level === 1 && !twistId && perksEnabled() && !relicRun) run = newPerkRun(size);
      else if (opts.retry && opts.retry.perks) {
        const snap = opts.retry.perks;
        run = { gold: snap.gold, deck: (snap.deck || []).slice(), goldRush: false, gained: 0, levelStart: { gold: snap.gold, deck: (snap.deck || []).slice() }, retry: true };
      }
      if (run) {
        beginLevel(run);
        state.perk = emptyPerk();
      }
      if (relicRun) {
        state.perk = emptyPerk();
        beginRelicLevel(relicRun, state, level); // the passives go on, the placed relics land, the actives are fresh
      }
      // the twist is explained over the fresh board: on every daily grid, and on a Free Play board (or a run's first level) whose twist is not the one explained last; a replay or a retry needs none
      const explainTwist = !!twistId && (!!daily || (!opts.replay && !opts.retry && level === 1 && ctx.store.settings.twistShown !== twistId));
      if (twistId && !daily && !opts.replay && !opts.retry && level === 1) ctx.store.settings.lastFreeTwist = twistId; // Random under Free Play draws another one next time
      w.game = {
        seed,
        drawSeed,
        size,
        state,
        perks: run,
        relics: relicRun,
        netPass: false, // Safety Net let this board pass short of its goal
        runId: opts.runId || `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, // ties the levels of one run together in the stats
        startedAt: new Date().toISOString(),
        mode: opts.mode || 'free',
        level,
        goal: levelsMode ? (relicRun ? relicGoal(level, size) : goalFor(level, size)) : null,
        botScore: prepared ? prepared.botScore : null,
        botFinal: prepared ? prepared.botFinal : null,
        botWords: prepared ? prepared.botWords : null,
        history: [], // states to undo back to; emptied by a draw, since a draw cannot be undone
        replay: !!opts.replay,
        practice: opts.practice !== undefined ? !!opts.practice && practiceOption() : !daily && !ch && practiceOption(), // practice mode: Undo offered (and the words, if switched on); nothing saved to stats or the leaderboard; a replay keeps the original's setting
        practiceFixed: opts.practice !== undefined, // a replay's practice setting stays as the original's, even when the setting changes
        daily: daily ? daily.key : null, // the day a daily grid belongs to
        twist: twistId, // the board's twist (js/daily.js TWISTS): a daily grid's, or the one chosen under Free Play; explained once, then named over the board; a replay carries it too
        twistPick: opts.twistPick || null, // how a Free Play twist was chosen: 'fixed' (a new board keeps it) or 'random' (a new board draws another)
        twistSeen: !explainTwist, // the twist's explanation has been read (Play pressed)
        ofDay: !daily && opts.twistDay ? opts.twistDay : null, // a replay of a daily grid: its day, for the trophy on the result card and the share line
        challenge: ch ? ch.id : null, // the challenge this board plays
        retry: null, // a single-round replay of the board that ended a run: its goal stays on show
      };
      if (opts.retry) {
        // a retry plays like free play, with the lost level's goal shown for the challenge (and the hand a perk run had)
        w.game.retry = { level: opts.retry.level, goal: opts.retry.goal, perks: opts.retry.perks || null };
        w.game.level = opts.retry.level;
        w.game.goal = opts.retry.goal;
        w.game.botScore = opts.retry.botScore ?? 0;
      }
      if (opts.mode === 'tutorial') {
        state.perk = lessonPerk(); // the one ×2 square (LESSON_SQUARE: the P of row 4, paid by INPUT, after every kind of move has been shown)
        w.game.lesson = { step: 0, history: [] }; // the scripted step in play, and the state each earlier step was shown on (Prev)
      }
      w.over = false; // before the save: persist() skips a finished board
      persist();
    }
    w.over = false;
    w.first = null;
    w.pending = null;
    w.showBag = padOn() && !(w.game && w.game.bagOff) && !isLesson(); // under Slide controls D the bag's letters share the pad's row from the start (unless this board's player closed them; a lesson's card wants the room)
    cancelGesture();
    clearTimeout(w.finishTimer);
    w.finishTimer = null;
    clearTransient();
    closeMenu();
    w.perk = null;
    clearLineFocus();
    closePreview();
    closeCardDialog();
    hideTwistDialog();
    closeSheet($('#w-shop'));
    closeSheet($('#w-relics'));
    ctx.showScreen('screen-word');
    ensureBoard(w.game.size);
    syncControls();
    if (opts.shared && !resume) w.game.shared = true; // a board from a link: known to whoever shared it, so it is not posted to the leaderboard
    if (Number.isInteger(opts.beat) && (!resume || w.game.beat == null)) { // the sharer's score, the one the link asked the player to beat (a shared grid or a day's grid; a day's grid already under way takes it too)
      w.game.beat = opts.beat;
      persist();
    }
    if (!w.game.startBoard && w.game.state.turns === 0) {
      w.game.startBoard = encodeBoard(w.game.state.board); // the letters as dealt, for the share and a replay
      persist();
    }
    w.wordCount = w.game.state.words.length; // the bar animates only a word locked from here on
    if (w.game.mode === 'daily' && w.game.daily) ensureGridBot(w.game.daily); // GridBot plays the day too, off the main thread, once
    closeTilePop();
    closeSheet($('#w-result'));
    clearTimeout(w.passTimer);
    $('#screen-word').classList.remove('sheet-up');
    fitBoardAbove(); // the board gets its size back
    $('#screen-word').classList.remove('over');
    $('#w-locked').hidden = false;
    $('#w-strip').hidden = false;
    renderAll();
    // nothing is said under the board as it opens (the lines that stood in for the gesture legend, the mode, a replay,
    // practice, a level passed, a relic kept, went in Dec 2026: the rule line over the board names a twist and the result
    // card says what counted); said all the same: a link's score to beat, shown nowhere else (on a day's grid already under
    // way too), and the one note a caller still passes (a challenge restarted: the run given up counted as a try)
    if (Number.isInteger(opts.beat) && w.game.beat) say(`Score to beat: ${w.game.beat}`, '', 3500); // from a link that asked "Can you beat my N?"
    if (opts.note) say(opts.note, 'good', 3000);
    ensureBotData(w.game);
    const pk0 = w.game.state.perk;
    if (pk0 && choiceDrawOn(w.game.state) && pk0.choiceCell != null && canInteract()) openDraw3(pk0.choiceCell); // a Choice Draw left mid-choice: its three letters again, for the same tile
    if (isLevels() && !w.game.retry && !w.game.relics) prefetch(w.game.level + 1, w.game.size); // the next board is chosen while this one is played (Relics deals at random)
    // a board saved in its last moment (full, or a level run out of turns) is scored straight away
    const st = w.game.state;
    if (!goalReached() && (isBoardFull(st) || st.turns >= turnLimit(st) || (w.game.retry && finalScore(st) >= w.game.goal) || deadEnd(st))) finish(true); // any mode: a board saved with its last turn spent (or run dry under a challenge's rules) is scored on resume
    const twistToShow = !!dailyTwist() && !w.game.twistSeen && !w.over; // the twist explained once, over the fresh board (after the tutorial, when this is the first game)
    const runToShow = !resume && !opts.replay && !opts.retry && !w.over && isLevels() && w.game.level === 1 && !!((w.game.perks && !w.game.perks.retry) || w.game.relics); // a new run's first board: the kind of run explained the same way
    // the very first game on this device offers the guided tutorial first (Play drops this fresh board for the lesson's; Skip plays
    // it); the ? button has the walk-through any time
    const firstBoard = !resume && !isLesson() && !opts.replay && !opts.retry && !opts.perks && !opts.relics && w.game.level === 1; // a fresh board, not a run's next level or a board played again
    if (firstBoard && !ctx.store.settings.tutorialSeen && ctx.offerTutorial) {
      ctx.store.settings.tutorialSeen = true; // spent on sight: a reload with the offer up leaves it to How to Play
      ctx.saveStore(ctx.store);
      const game = w.game;
      ctx.offerTutorial({
        onPlay: () => {
          if (w.game === game && !w.over && game.state.turns === 0 && !game.shared && game.beat == null) ctx.store[gameSlot(game.mode)] = null; // untouched and dealt again on demand (a daily the same): nothing to keep; a board from a link stays, to continue after
          ctx.saveStore(ctx.store);
          start(false, { mode: 'tutorial' });
        },
        onSkip: () => {
          if (w.game !== game || w.over || $('#screen-word').hidden) return;
          if (twistToShow) openTwistDialog();
          else if (runToShow) openRunIntro();
        },
      });
    } else if (twistToShow) openTwistDialog();
    else if (runToShow) openRunIntro();
  }

  // ---------------------------------------------------------------------------
  // Rendering

  /** Mamacita mode rides on the state so the engine sees it (lockConflict, Boggle): on while the setting is, off otherwise. */
  function syncRules() {
    const g = w.game;
    if (!g) return;
    const on = mamacitaLive();
    const r = g.state.rules;
    if (on && !(r && r.mamacita)) g.state.rules = { ...(r || {}), mamacita: true };
    else if (!on && r && r.mamacita) {
      const rest = { ...r };
      delete rest.mamacita;
      g.state.rules = Object.keys(rest).length ? rest : undefined;
    }
  }

  function renderAll() {
    syncRules();
    if (tilePopAnchor && tilePopAnchor.closest('.topcard')) closeTilePop(); // the live breakdown under the HUD would be stale now (a keyboard move presses nothing)
    renderHud();
    renderRule();
    renderBoard();
    renderBag();
    renderWords();
    renderLocked();
    renderStrip();
    renderCoach();
  }

  /**
   * The guided game's card under the top bar: the step's words (for the controls in use) across the card, then Prev
   * and Next (seen on a page that only explains, and never on the last); no counter is shown, the step's number goes on
   * `data-step` for the probes. It stays up on the result card for the closing steps.
   */
  function renderCoach() {
    const card = $('#w-coach');
    const step = lessonStep();
    const show = !!step;
    card.hidden = !show;
    if (!show) {
      w.coachKey = null;
      w.coachFit = null;
      card.style.removeProperty('--coach-h');
      setFingers([]);
      placeResultHand();
      return;
    }
    fitCoach();
    const n = w.game.lesson.step;
    const html = step.text(lessonOpts(), w.game.state);
    const key = `${w.game.runId}:${n}:${html}`;
    if (w.coachKey !== key) { // written once per step, so the live region reads it once
      w.coachKey = key;
      card.dataset.step = String(n + 1); // the step's number, for the probes (the card shows no counter)
      $('#w-coach-text').innerHTML = html;
    }
    const prev = $('#w-coach-prev');
    const next = $('#w-coach-next');
    next.classList.toggle('ghost', step.kind !== 'note' || n === LESSON_STEPS.length - 1);
    if (n === 0 && document.activeElement === prev) (next.classList.contains('ghost') ? $('#w-coach') : next).focus({ preventScroll: true }); // a keyboard's Prev back to the first page: the focus stays on the card instead of dropping to the body as the button is disabled
    prev.disabled = n === 0;
    setFingers(step.target && step.target !== 'figure' ? [() => stepAnchor(step)] : []); // a figure's hand lives on the result card (placeResultHand)
    placeResultHand();
  }
  /**
   * The card's words keep the height of the lesson's tallest page at this width under these controls (every step's
   * words measured on the probe behind them), so the board does not move up and down as the steps change.
   */
  function fitCoach() {
    const card = $('#w-coach');
    const o = lessonOpts();
    const key = `${card.clientWidth}:${o.slide}:${o.tileMenu}`;
    if (w.coachFit === key) return;
    w.coachFit = key;
    const probe = $('#w-coach-probe');
    const st = w.game.state;
    let h = 0;
    for (const s of LESSON_STEPS) {
      probe.innerHTML = s.text(o, st);
      h = Math.max(h, probe.offsetHeight);
    }
    probe.innerHTML = '';
    card.style.setProperty('--coach-h', `${h}px`);
  }

  function renderHud() {
    const st = w.game.state;
    const lim = limit();
    // the turn in play; once play has stopped (goal reached, board full or otherwise about to be scored, board over)
    // the turns used, so the count never advances past the last move played
    const stopped = w.over || !!w.finishTimer || isBoardFull(st) || goalReached();
    $('#w-turn').textContent = `${stopped ? st.turns : Math.min(st.turns + 1, lim)}/${lim}`;
    $('#w-score').textContent = String(finalScore(st));
    const track = $('#w-turntrack');
    if (track.childElementCount !== lim) {
      track.innerHTML = '';
      for (let i = 0; i < lim; i++) track.appendChild(document.createElement('span'));
      track.style.gridTemplateColumns = `repeat(${lim}, 1fr)`;
    }
    const urgent = lim - st.turns <= 3 && !w.over;
    Array.from(track.children).forEach((seg, i) => {
      seg.classList.toggle('spent', i < st.turns);
      seg.classList.toggle('last', urgent && i >= st.turns);
    });
    const boggle = $('#w-boggle');
    boggle.hidden = w.over || !mamacitaLive(); // Boggle belongs to Mamacita mode (a lesson is never a practice board)
    $('#w-restart').hidden = w.over || !isChallenge(); // a challenge can be started over on a fresh board
    $('#w-help').hidden = isLesson(); // the walk-through is not offered inside the guided game (How to play has it as the quick guide)
    boggle.disabled = !canInteract() || bagTotal(st.bag) === 0 || st.locked.length === st.board.length;
    const undo = $('#w-undo');
    undo.hidden = w.over || !practiceLive(); // Undo belongs to practice mode (a lesson is never a practice board)
    $('#w-quit').setAttribute('aria-label', isLesson() ? 'Home (the tutorial is not saved)' : 'Home (the game is saved)');
    undo.disabled = !undoable() || goalReached(); // a level passed is settled: no taking the pass back
    undo.title = undoable() ? 'Undo the last move' : 'Nothing to undo (a draw or a card cannot be undone)';
    const bagBtn = $('#w-bag-btn');
    bagBtn.hidden = w.over;
    bagBtn.setAttribute('aria-pressed', w.showBag ? 'true' : 'false');
    // the shop button shows the gold itself; in Relics it shows how many relics are kept and opens their sheet
    const shopBtn = $('#w-hand');
    const run = perks();
    const rr = relics();
    shopBtn.hidden = (!run && !rr) || w.over;
    const hud = shopBtn.closest('.word-hud');
    hud.classList.toggle('run-bar', !!(run || rr)); // a run's bar is a little tighter on a phone (and stays so at the end, when the button hides)
    hud.classList.toggle('five-tools', Array.from(hud.querySelectorAll('.hud-tools > button')).filter((b) => !b.hidden).length >= 5); // Boggle and Undo together (a Mamacita practice board): the bar at its tightest, or the Home button is clipped on a 375px phone
    shopBtn.classList.toggle('relic-btn', !!rr);
    if (rr && !shopBtn.hidden) {
      $('#w-hand-goldface').innerHTML = `<i class="relic-glyph">✦</i> ${rr.kept.length}`; // the star drawn larger than the figure: the glyph is small for its size
      shopBtn.setAttribute('aria-label', `Relics: ${rr.kept.length} kept`);
    } else if (run && !shopBtn.hidden) {
      $('#w-hand-goldface').textContent = `◆ ${run.gold}`;
      shopBtn.setAttribute('aria-label', `Shop: ${run.gold} gold`);
    }
  }

  function renderBoard() {
    const pv = previewView(); // a card's choice on show: the board draws that state, its cells ringed
    const st = pv && pv.state ? pv.state : w.game.state;
    const { rowOf, colOf } = grid();
    const pendingCells = w.pending ? new Set(w.pending.cells) : null;
    const inert = !canInteract();
    const valid = w.perk && !w.preview ? perkValidCells() : null;
    const pk = st.perk || null;
    const hint = pv || w.perk ? null : hintWord(st); // Hint's word stays lit while nothing else is being chosen on the board
    const step = lessonStep(); // the lesson's step: its tiles ring
    removeGhosts(boardEl);
    for (let i = 0; i < st.board.length; i++) {
      const t = tileEl(i);
      clearTileEffects(t);
      t.classList.remove('dragging', 'drop-target', 'no-drop', 'shake');
      setFace(t, st.board[i]);
      const locked = st.locked.includes(i);
      t.classList.toggle('locked', locked);
      t.classList.toggle('wild', st.board[i] === WILD);
      t.classList.toggle('region', !!pendingCells && pendingCells.has(i));
      t.classList.toggle('first-pick', w.first === i);
      t.classList.toggle('inert', inert);
      const extra = twistLabel(pk, i, grid().size); // the twist's mark on the cell, named on the tile; drawn in the marks layer below
      t.classList.toggle('perk-ok', !!valid && valid.has(i));
      t.classList.toggle('perk-picked', !!w.perk && w.perk.picked.includes(i));
      t.classList.toggle('hinted', !!hint && hint.cells.includes(i));
      t.classList.toggle('coach-target', !!step && step.cells.includes(i));
      t.classList.toggle('preview-on', !!pv && !!pv.cells && pv.cells.includes(i));
      t.setAttribute('aria-label', `Row ${rowOf(i) + 1} column ${colOf(i) + 1}: ${st.board[i] === WILD ? 'wild' : st.board[i]}${locked ? ', locked' : ''}${extra}`);
    }
    syncMarks(boardEl, pk, grid().size); // the twist's marks over the grid: a sliding or dragged tile leaves them where the cell is
    for (const m of boardEl.querySelectorAll('.marks .mark[data-cell]')) { // a mark dims with its tile while a card is aimed
      const i = Number(m.dataset.cell);
      m.classList.toggle('perk-ok', !!valid && valid.has(i));
      m.classList.toggle('perk-picked', !!w.perk && w.perk.picked.includes(i));
    }
    boardEl.classList.toggle('frozen', goalReached() && !w.over);
    boardEl.classList.toggle('targeting', !!w.perk && !w.preview);
    boardEl.classList.toggle('previewing', !!w.preview);
    applyLineFocus();
    syncArrows();
    syncPad();
  }

  /** Settings › Slide controls and Tile menu, applied to the board: the arrow gutters, the legend's slide item and the menu's look. */
  function syncControls() {
    const opt = slideOption();
    frameEl.classList.toggle('on', frameWanted());
    frameEl.classList.toggle('tap', opt === 'tap');
    frameEl.classList.toggle('two', opt === 'two');
    $('#screen-word').classList.toggle('pad', opt === 'pad'); // the pad's row above the legend, and the board's room for it
    if (opt === 'pad' && w.game && !w.over && !w.showBag && !w.game.bagOff && !isLesson()) { // D chosen mid-game: the bag joins the pad's row (unless this board's player closed it; a lesson's card wants the room)
      w.showBag = true;
      renderBag();
      renderHud();
    }
    $('#w-legend-slide').innerHTML = opt === 'flick' ? 'Flick<small>slide</small>' : opt === 'pad' ? 'Pad<small>slide</small>' : opt === 'hold' ? 'Drag<small>slide</small>' : 'Arrows<small>slide</small>'; // one word: the row has no room for more at phone widths
    $('#w-legend-swap').innerHTML = opt === 'hold' ? 'Hold, drag<small>swap</small>' : 'Drag<small>swap</small>'; // under E the hold comes first
    $('#w-legend').classList.toggle('hold', opt === 'hold'); // E's two-word labels: a tighter legend so the four fit one row at phone widths
    $('#w-legend-hold').innerHTML = opt === 'hold' ? 'Hold, lift<small>nudge · draw</small>' : 'Hold<small>nudge · draw</small>';
    const menu = $('#w-tilemenu');
    menu.classList.toggle('tiles', menuOption() !== 'words');
    menu.classList.toggle('beside', menuOption() === 'beside');
    menu.classList.toggle('inline', menuOption() === 'inline');
    if (w.game && !$('#screen-word').hidden) {
        renderBoard();
      fitBoardAbove();
      positionMenu();
    }
  }

  /** The arrow buttons: pressable while the board is (and while a Long Flick is aimed), dimmed for a line that cannot slide; with Slide controls B only a tapped tile's row and column show theirs. */
  function syncArrows() {
    frameEl.classList.toggle('on', frameWanted());
    if (!frameEl.classList.contains('on')) return;
    const { rowOf, colOf } = grid();
    const tap = slideOption() === 'tap';
    const flickCard = !!w.perk && w.perk.id === 'long-flick';
    const inert = !canInteract() || (!!w.perk && !flickCard);
    const refused = !!moveRefusal(w.game.state, 'slide'); // a challenge whose rules leave slides out
    const need = flickCard ? 3 : 2; // a Long Flick wants three unlocked tiles in the line, a slide two
    for (const b of frameEl.querySelectorAll('.arrow')) {
      const axis = b.dataset.axis;
      const index = Number(b.dataset.index);
      let live = true;
      if (tap && !flickCard) live = w.first !== null && (axis === 'row' ? rowOf(w.first) : colOf(w.first)) === index;
      b.classList.toggle('live', live);
      b.classList.toggle('off', refused || lineCellsFree(w.game.state, axis, index).length < need);
      b.disabled = inert;
    }
  }

  /** An arrow at the end of a row or column (Slide controls A to D; the pad comes through here too): the line slides one step, one turn. */
  function onArrow(axis, index, dir) {
    if (!w.game || w.over) return;
    if (!$('#w-tilemenu').hidden) closeMenu();
    if (w.perk) {
      if (w.perk.id === 'long-flick') perkFlick(axis, index, dir);
      return;
    }
    if (w.preview) return; // a card's panel is up
    if (!canInteract()) return;
    const refusal = moveRefusal(w.game.state, 'slide');
    const keepPick = slideOption() === 'tap' || slideOption() === 'pad'; // B and D: the line is the picked tile's own, so a refusal leaves the pick where it is
    const giveWay = () => { // under A and C a tapped first letter or a pending lock gives way to the message
      if (w.pending) return setPending(null); // redraws the board, the strip and the practice list's chip
      if (w.first === null || keepPick) return;
      w.first = null;
      renderBoard();
    };
    if (refusal) {
      giveWay();
      play('buzz');
      say(refusal, 'bad');
      return;
    }
    if (!canSlideLine(axis, index)) {
      giveWay();
      shakeCells(grid().lineCells(axis, index));
      play('buzz');
      say('That line is locked in place', 'bad');
      return;
    }
    const action = { type: 'slide', axis, index, dir };
    if (slideOption() === 'tap' || slideOption() === 'pad') { // B and D: one step a press, and the tapped tile is let go with it (a tap picks it again for another)
      const control = document.activeElement && (document.activeElement.closest('#w-frame') || document.activeElement.closest('#w-dpad'));
      const moved = control && w.first !== null ? slideMoves(w.game.state, action).find((m) => m.from === w.first) : null; // the arrow or sector that has the keyboard's focus goes with the pick
      const to = control && w.first !== null ? (moved ? moved.to : w.first) : null; // a locked pick stays where it is
      w.pending = null;
      w.first = null;
      const done = doAction(action);
      if (to !== null) done.then(() => { // the focus follows the tile, so Enter can pick it again (the control it sat on is hidden or disabled now)
        const a = document.activeElement;
        if (!a || a === document.body || !a.isConnected || a.disabled || getComputedStyle(a).visibility === 'hidden') { const t = $(`#wboard .tile[data-cell="${to}"]`); if (t) t.focus({ preventScroll: true }); }
      });
      return done;
    }
    return doAction(action);
  }

  /** Slide controls D: the four-way pad between the board and the legend. Shown while D is on and the board live; its sectors work once a tile is tapped (its row and column); a sector is dimmed when its line cannot slide. */
  function syncPad() {
    const pad = $('#w-dpad');
    const on = padOn() && !!w.game && !w.over;
    pad.hidden = !on;
    if (!on) return;
    const { rowOf, colOf } = grid();
    const cell = w.first;
    pad.classList.toggle('idle', cell === null);
    const refused = !!moveRefusal(w.game.state, 'slide');
    const inert = !canInteract() || !!w.perk;
    for (const b of pad.querySelectorAll('.dp')) {
      const axis = b.dataset.axis;
      const usable = cell !== null;
      const off = usable && (refused || !canSlideLine(axis, axis === 'row' ? rowOf(cell) : colOf(cell)));
      b.classList.toggle('off', off);
      b.disabled = !usable || inert;
    }
  }

  /** A sector of the pad: the tapped tile's row or column takes one step, one turn, as a press of its arrow would under B. */
  function onPad(axis, dir) {
    if (!w.game || w.over || !padOn() || w.first === null) return;
    const { rowOf, colOf } = grid();
    onArrow(axis, axis === 'row' ? rowOf(w.first) : colOf(w.first), dir);
  }

  function renderBag() {
    const bag = w.game.state.bag;
    const el = $('#w-bag');
    el.hidden = !w.showBag || w.over;
    if (el.hidden) return;
    const st = w.game.state;
    const peek = st.perk && st.perk.peek ? peekDraws(st, choiceDrawOn(st) ? 3 : 1) : []; // the bag's own order (three with Choice Draw on)
    el.innerHTML = `<div class="bag-title">In the bag: ${bagTotal(bag)} letters${peek.length ? ` • next from the bag: ${peek.join(' ')}` : ''}</div>`; // a tile holding one of these skips it: the hold menu says what each tile would get
    for (const ch of LETTERS) {
      const chip = document.createElement('span');
      chip.className = `bag-letter${bag[ch] === 0 ? ' empty' : ''}`;
      chip.innerHTML = `${ch}<small>${bag[ch]}</small>`;
      chip.setAttribute('aria-label', `${bag[ch]} ${ch}`);
      el.appendChild(chip);
    }
  }

  function renderWords() {
    const st = w.game.state;
    w.found = findWords(st, w.dict);
    const wrap = $('#w-found-wrap');
    wrap.hidden = !practiceLive() || !wordsOption() || w.over || $('#screen-word').classList.contains('sheet-up'); // never under a result sheet
    const el = $('#w-found');
    el.innerHTML = '';
    if (wrap.hidden) return;
    const lockable = w.found.filter((c) => c.lockable);
    if (!lockable.length) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = 'No new words on the board yet.';
      el.appendChild(p);
    }
    for (const c of lockable.slice(0, 30)) {
      const b = document.createElement('button');
      b.className = `chip${w.pending && w.pending.key === c.key && w.pending.word === c.word ? ' active' : ''}`;
      b.innerHTML = `<span class="chip-word">${c.word}</span><span class="chip-score">${c.score}</span>`;
      b.setAttribute('aria-label', `${c.word} for ${c.score} points on ${describeWordCells(c.cells, grid().size)}`);
      b.addEventListener('click', () => {
        if (!canInteract() || w.perk) return;
        setPending(w.pending && w.pending.key === c.key && w.pending.word === c.word ? null : c);
      });
      el.appendChild(b);
    }
  }

  function renderLocked() {
    const st = w.game.state;
    const el = $('#w-locked');
    // newest first: a fresh word appears at the left and the earlier ones slide right
    const list = st.words.length
      ? `<span class="lw-list">${st.words.map((x, i) => `<button type="button" class="lw" data-i="${i}" aria-label="${x.word}, ${x.score} points; tap for its tiles, points and definition">${x.word}<b>${x.score}</b></button>`).reverse().join('')}</span>`
      : '<span class="lw-list"><span>No words locked yet</span></span>';
    el.innerHTML = list;
    const scroller = el.querySelector('.lw-list');
    if (scroller) scroller.scrollLeft = 0;
    const fresh = el.querySelector('.lw');
    if (fresh && st.words.length > (w.wordCount || 0) && w.wordCount !== undefined && scroller.animate) {
      fresh.classList.add('lw-new'); // the new word slides in from the left
      fresh.addEventListener('animationend', placeFingers, { once: true }); // a hand pointing at it takes its resting place
      if (getComputedStyle(scroller).flexDirection === 'column') {
        // a list: the earlier words bump down by one row
        const shift = fresh.offsetHeight + 4;
        for (const old of scroller.querySelectorAll('.lw:not(.lw-new)')) old.animate([{ transform: `translateY(-${shift}px)` }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
      } else {
        // a row: the earlier words bump right by the new one's width
        const shift = fresh.offsetWidth + 6;
        for (const old of scroller.querySelectorAll('.lw:not(.lw-new)')) old.animate([{ transform: `translateX(-${shift}px)` }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
      }
    }
    w.wordCount = st.words.length;
    renderGoalBar();
  }

  /** The twist written over the board for the whole of a challenge; gone once the board is over (the result card says what matters then). */
  function renderRule() {
    const ch = challenge();
    const line = $('#w-rule');
    const tw = dailyTwist();
    if (!ch && tw) {
      // a daily twist: named over the board for the whole grid, the Bonus Line's line and the figures as laid
      line.hidden = w.over;
      $('#w-rule-name').textContent = `${tw.name}:`;
      $('#w-rule-text').textContent = twistTag({ key: w.game.daily, size: w.game.size, twist: w.game.twist }, w.game.state);
      return;
    }
    if (!ch && relics()) {
      // Relics: the placed relics a player has to find on the board (a line, a tile) are named over it
      const notes = levelNotes(w.game.state);
      line.hidden = !notes.length || w.over;
      $('#w-rule-name').textContent = 'Relics:';
      $('#w-rule-text').textContent = notes.join(' • ');
      return;
    }
    line.hidden = !ch || w.over;
    if (!ch) return;
    $('#w-rule-name').textContent = `${ch.name}:`;
    $('#w-rule-text').textContent = ch.tag;
  }

  /** The bar in a challenge: the score against the target; reaching it lights the bar and says so once (play goes on for the best). */
  function renderChallengeBar(bar) {
    const g = w.game;
    const ch = challenge();
    const score = finalScore(g.state);
    const target = ch.target;
    const passed = passes(ch, score);
    const m = marathonState(ctx.store.word);
    const inMarathon = !!(m && m.beaten[ch.id] === undefined); // this run counts towards the marathon
    $('#w-goalbar-level').textContent = passed ? 'Passed' : inMarathon ? 'Marathon' : 'Challenge';
    $('#w-goalbar-text').textContent = target != null ? `${score} / ${target}` : String(score);
    const p = target ? score / target : 0;
    $('#w-goalbar-fill').style.setProperty('--p', String(Math.max(0, Math.min(1, p))));
    bar.classList.toggle('reached', passed);
    $('#w-advance').hidden = true;
    if (passed && !g.passSeen && !w.over) {
      // the target is reached mid-board: a flourish, and the board plays on for the best score
      g.passSeen = true;
      persist();
      bar.classList.add('celebrate');
      setTimeout(() => bar.classList.remove('celebrate'), 800);
      play('win');
      say('Target reached: the challenge is passed · play on for your best', 'good', 3000);
    }
    bar.setAttribute('aria-label', `${ch.name}: score ${score}${target != null ? ` of ${target}` : ''}${passed ? ', passed' : ''}${inMarathon ? `, marathon play ${m.plays + 1}` : ''}`);
  }

  function renderGoalBar() {
    const g = w.game;
    const bar = $('#w-goalbar');
    bar.hidden = !(g.mode === 'levels' || g.retry || challenge());
    if (bar.hidden) return;
    if (challenge()) return renderChallengeBar(bar);
    const score = finalScore(g.state);
    $('#w-goalbar-level').textContent = g.retry ? `Level ${g.level} • retry` : `Level ${g.level}`;
    if (g.goal === null) {
      $('#w-goalbar-text').textContent = 'Goal: computing…';
      $('#w-goalbar-fill').style.setProperty('--p', '0');
      bar.classList.remove('reached');
      $('#w-advance').hidden = true;
      return;
    }
    const reached = score >= g.goal || !!g.netPass; // Safety Net (a relic) lets a near miss pass
    $('#w-goalbar-text').textContent = `${score} / ${g.goal}`;
    $('#w-goalbar-fill').style.setProperty('--p', String(Math.max(0, Math.min(1, score / g.goal))));
    if (reached && !g.goalCelebrated && !w.over) {
      g.goalCelebrated = true;
      if (perkRun()) {
        // the level is passed: the turns to spare are banked as gold, once
        g.perks.gained = goldForPass(g.state, g.perks);
        g.perks.gold += g.perks.gained;
        $('#w-hand-goldface').textContent = `◆ ${g.perks.gold}`;
      }
      if (relics()) relicsBank(g); // Time Bank: the turns to spare carry on
      persist();
      bar.classList.add('celebrate');
      setTimeout(() => bar.classList.remove('celebrate'), 800);
      play('win');
      renderBoard(); // the goal may have landed from the worker mid-board: grey the tiles out now
      if (g.retry) finishSoon(1200); // a retry is won the moment the goal is reached: score it
    }
    bar.classList.toggle('reached', reached);
    $('#w-advance').hidden = true; // Next level lives in the result sheet now
    if (reached && !w.over && g.mode === 'levels') {
      // play stops here: drop any selection, a card being targeted and the menu; the result sheet offers the next level
      w.first = null;
      w.pending = null;
      closeMenu();
      dropTargeting(); // a card being aimed goes back (and its shop price with it)
      // a beat for the last word to land in the list before the result card appears
      clearTimeout(w.passTimer);
      w.passTimer = setTimeout(() => {
        if (w.game === g && !w.over && goalReached()) showPassed();
      }, PASS_PAUSE_MS);
    }
    bar.setAttribute('aria-label', `Level ${g.level}: score ${score} of goal ${g.goal}${reached ? ', goal reached' : ''}`);
  }

  /** The strip under the board: a legend, a transient message, or a pending action. */
  function renderStrip() {
    const legend = $('#w-legend');
    const msg = $('#w-msg');
    const act = $('#w-strip-action');
    const pv = $('#w-preview');
    const show = (el) => {
      legend.hidden = el !== legend;
      msg.hidden = el !== msg;
      act.hidden = el !== act;
      pv.hidden = el !== pv;
    };
    const message = (text, cls = '') => {
      msg.textContent = text;
      msg.className = `strip-msg ${cls}`.trim();
      show(msg);
    };
    const action = (text, primary, secondary) => {
      $('#w-strip-text').textContent = text;
      const p = $('#w-strip-primary');
      const s = $('#w-strip-secondary');
      p.textContent = primary.label;
      p.onclick = primary.fn;
      p.disabled = !!primary.disabled;
      s.hidden = !secondary;
      if (secondary) {
        s.textContent = secondary.label;
        s.onclick = secondary.fn;
        s.disabled = !!secondary.disabled;
      }
      show(act);
    };
    if (!w.game || w.over) return;
    const g = w.game;
    const st = g.state;
    if (goalReached()) return message(`Level ${g.level} passed! Press Next level to carry on.`, 'good');
    if (w.preview) {
      renderPreviewPanel(pv);
      return show(pv);
    }
    if (w.perk) {
      const t = perkPrompt();
      return action(t.text, t.primary, t.secondary);
    }
    if (w.pending) return action(`Lock ${w.pending.word} for ${w.pending.score}?`, { label: 'Lock', fn: () => commitLock(w.pending) }, { label: 'Cancel', fn: () => setPending(null) });
    if (w.transient) return message(w.transient.text, w.transient.cls); // over the pick's prompt too, for its 2.2 s
    if (w.first !== null && (slideOption() === 'tap' || slideOption() === 'pad')) return message(slideOption() === 'tap' ? 'Press an arrow, or tap the last letter' : 'Press the pad, or tap the last letter'); // one line at 320px; under the other controls a first tap says nothing (the legend stays)
    const hint = hintWord(w.game && w.game.state);
    if (hint) return message(`Hint: ${hint.word} for ${hint.score}`, 'good');
    show(legend);
  }

  function clearTransient() {
    clearTimeout(w.transientTimer);
    w.transientTimer = null;
    w.transient = null;
  }

  /** Show a short message under the board (cls: '', 'good', 'bad'). */
  function say(text, cls = '', ms = 2200) {
    clearTransient();
    w.transient = { text, cls };
    w.transientTimer = setTimeout(() => {
      w.transient = null;
      if (w.game) renderStrip();
    }, ms);
    renderStrip();
  }

  function setPending(candidate) {
    w.pending = candidate;
    w.first = null;
    closeMenu();
    renderBoard();
    renderStrip();
    if (practiceLive()) renderWords();
  }

  /** In a level run, play stops the moment the goal is reached; Next level is the only way on. */
  function goalReached() {
    const g = w.game;
    return !!g && g.mode === 'levels' && g.goal !== null && (finalScore(g.state) >= g.goal || !!g.netPass);
  }

  /** A Relics level is passed: Time Bank keeps the turns to spare (capped) for the next level. */
  function relicsBank(g) {
    const rr = g.relics;
    if (!rr) return;
    rr.bank = rr.kept.includes('time-bank') ? timeBankAfterPass(g.state) : 0;
  }

  function canInteract() {
    return !!w.game && !w.over && !w.animating && !w.preview && !goalReached() && w.game.state.turns < turnLimit(w.game.state);
  }

  // ---------------------------------------------------------------------------
  // Board feedback: floating labels, shakes

  /** How far the label's top edge rises above its anchor, in label heights (see the floatUp keyframes). */
  const FLOAT_RISE = 1.7;
  const FLOAT_MARGIN = 8;

  /** Pop a label over a tile, kept on screen: a wide label on an edge column or a top-row word would otherwise leave the viewport. */
  function floatAt(cell, text, cls = '') {
    const layer = $('#w-float');
    const tr = tileEl(cell).getBoundingClientRect();
    const wr = wrapEl.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = `float ${cls}`.trim();
    el.textContent = text;
    layer.appendChild(el);
    const half = el.offsetWidth / 2;
    const vw = document.documentElement.clientWidth;
    const x = Math.max(FLOAT_MARGIN + half, Math.min(vw - FLOAT_MARGIN - half, tr.left + tr.width / 2));
    const y = Math.max(FLOAT_MARGIN + FLOAT_RISE * el.offsetHeight, tr.top + tr.height / 2);
    el.style.left = `${x - wr.left}px`;
    el.style.top = `${y - wr.top}px`;
    setTimeout(() => el.remove(), 1300);
  }

  function shakeCells(cells) {
    if (reduceMotion()) return;
    for (const c of cells) {
      const t = tileEl(c);
      t.classList.remove('shake');
      void t.offsetWidth; // restart the animation
      t.classList.add('shake');
      setTimeout(() => t.classList.remove('shake'), 400);
    }
  }

  /** Cells from a to b when they share a row, column or diagonal; otherwise null. */
  function spanCells(a, b) {
    const { rowOf, colOf, idx } = grid();
    const dr = rowOf(b) - rowOf(a);
    const dc = colOf(b) - colOf(a);
    if (!(dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))) return null;
    const len = Math.max(Math.abs(dr), Math.abs(dc)) + 1;
    const cells = [];
    for (let k = 0; k < len; k++) cells.push(idx(rowOf(a) + Math.sign(dr) * k, colOf(a) + Math.sign(dc) * k));
    return cells;
  }

  // ---------------------------------------------------------------------------
  // Tap: lock a word between the first and last letter tapped

  function onTileTap(cell) {
    if (w.perk) return perkTap(cell);
    if (!canInteract()) return;
    if (!$('#w-tilemenu').hidden) closeMenu(); // a tap elsewhere dismisses the menu, like the backdrop
    if (w.pending) setPending(null);
    const st = w.game.state;
    if (w.first === null) {
      const step = lessonStep();
      if (step && (step.kind === 'note' || step.kind === 'tap')) { // a page, or a press off the board: no tile is the step's, so nothing to pick (the pointed-at tile of a page included)
        lessonRefuse(step);
        return;
      }
      w.first = cell;
      play('tap');
      renderBoard();
      renderStrip();
      return;
    }
    if (w.first === cell) {
      w.first = null;
      renderBoard();
      renderStrip();
      return;
    }
    const first = w.first;
    const cand = findWordAt(st, w.dict, first, cell);
    const step = lessonStep();
    if (cand.error) {
      const span = spanCells(first, cell);
      if (step && span && span.length >= 3) { // a lock tried during a lesson step (its word from the far end, or another line): the reminder, not "not in the word list"
        w.first = null;
        renderBoard();
        lessonRefuse(step);
        return;
      }
      if (span && span.length >= 3) {
        // in line but not a word: shake it off
        w.first = null;
        renderBoard();
        shakeCells(span);
        play('buzz');
        say(`${span.map((c) => (st.board[c] === WILD ? '?' : st.board[c])).join('')} is not in the word list`, 'bad');
      } else {
        // not in line (or too close): treat the tap as a new first letter
        w.first = cell;
        play('tap');
        renderBoard();
        renderStrip();
      }
      return;
    }
    if (step && !lessonLockMatches(step, cand)) { // another word during a step (one the engine would refuse too, a locked word again): the reminder
      w.first = null;
      renderBoard();
      lessonRefuse(step);
      return;
    }
    if (!cand.lockable) {
      w.first = null;
      renderBoard();
      shakeCells(cand.cells);
      play('buzz');
      say(`${cand.word}: ${cand.reason}`, 'bad', 2800);
      return;
    }
    w.first = null;
    commitLock(cand);
  }

  // ---------------------------------------------------------------------------
  // Pointer gestures: drag to swap, flick or long drag to slide, hold for the menu

  function neighbourIn(cell, axis, dir) {
    const { rowOf, colOf, idx, inRange } = grid();
    const r = rowOf(cell) + (axis === 'col' ? dir : 0);
    const c = colOf(cell) + (axis === 'row' ? dir : 0);
    if (!inRange(r) || !inRange(c)) return null;
    return idx(r, c);
  }

  /** The cell dr rows and dc columns from cell, or null off the board. */
  function neighbourAt(cell, dr, dc) {
    const { rowOf, colOf, idx, inRange } = grid();
    const r = rowOf(cell) + dr;
    const c = colOf(cell) + dc;
    if (!inRange(r) || !inRange(c)) return null;
    return idx(r, c);
  }

  const diagonalSwaps = () => !!(w.game && w.game.state.perk && w.game.state.perk.diagonalSwap); // the Corner Cutter card is in play

  /**
   * The neighbour a drag would drop the tile onto, as { cell, dr, dc } (its offset from the dragged cell), or null.
   * Along the dominant axis the drag must have travelled SWAP_TRAVEL without too much wobble. With Corner Cutter in
   * play, a drag that goes nearly as far across as along (DIAG_RATIO), at least DIAG_TRAVEL each way, takes the
   * corner instead; from an edge where that corner is off the board, the side neighbour as usual.
   */
  function dropTarget(g, geo) {
    const { dx, dy, axis, dir, travel, cross } = geo;
    if (diagonalSwaps()) {
      const ux = Math.abs(dx) / g.step;
      const uy = Math.abs(dy) / g.step;
      if (Math.min(ux, uy) >= DIAG_TRAVEL && Math.min(ux, uy) >= DIAG_RATIO * Math.max(ux, uy)) {
        const dr = Math.sign(dy);
        const dc = Math.sign(dx);
        const cell = neighbourAt(g.cell, dr, dc);
        if (cell !== null) return { cell, dr, dc };
      }
    }
    if (travel < SWAP_TRAVEL || cross >= SWAP_CROSS) return null;
    const cell = neighbourIn(g.cell, axis, dir);
    return cell === null ? null : { cell, dr: axis === 'col' ? dir : 0, dc: axis === 'row' ? dir : 0 };
  }

  function swapLegal(a, b) {
    const st = w.game.state;
    return !st.locked.includes(a) && !st.locked.includes(b);
  }

  function canSlideLine(axis, index) {
    return lineCellsFree(w.game.state, axis, index).length >= 2;
  }

  function onPointerDown(e) {
    if (w.gesture && performance.now() - w.gesture.t0 > 4000) cancelGesture(); // a release the board never heard
    if (w.lineFocus && w.lineFocus.pointers.size) return; // two fingers hold a line: nothing else starts meanwhile
    if (w.lineFocus) clearLineFocus(); // a lingering line gives way to the next gesture
    if (!e.isPrimary && e.button === 0 && w.gesture && w.gesture.mode !== 'perk' && w.gesture.mode !== 'menu') {
      // a second finger on a tile in line with the first finger's tile: the two hold that line in focus
      const tile = e.target.closest('.tile');
      const cells = tile ? spanBetween(w.gesture.cell, Number(tile.dataset.cell)) : null;
      const firstId = w.gesture.id;
      cancelGesture(); // a second finger is never a tap, a drag or a long press
      if (cells) {
        startLineFocus(cells, [firstId, e.pointerId]);
        try {
          boardEl.setPointerCapture(e.pointerId);
        } catch {
          // capture is best-effort
        }
        e.preventDefault();
      }
      return;
    }
    if (!e.isPrimary || e.button !== 0 || w.gesture) return;
    const tile = e.target.closest('.tile');
    if (tile && w.perk) return perkPointerDown(e, tile);
    if (!tile || !canInteract()) return;
    if (!$('#w-tilemenu').hidden) {
      closeMenu();
      return;
    }
    const cell = Number(tile.dataset.cell);
    const t = performance.now();
    w.gesture = {
      id: e.pointerId,
      cell,
      t0: t,
      x0: e.clientX,
      y0: e.clientY,
      x: e.clientX,
      y: e.clientY,
      samples: [{ t, x: e.clientX, y: e.clientY }],
      mode: 'press', // press | drag | line | menu
      step: tileStep(boardEl) || 60,
      axis: null,
      dir: 0,
      target: null,
      timer: holdOn() ? setTimeout(() => takeHold(cell), HOLD_MS) : setTimeout(() => openMenuFromGesture(cell), LONG_PRESS_MS), // under E the hold is the gesture's first half, not the menu
    };
    try {
      boardEl.setPointerCapture(e.pointerId);
    } catch {
      // capture is best-effort
    }
    e.preventDefault();
  }

  function pushSample(g, e) {
    const t = performance.now();
    g.samples.push({ t, x: e.clientX, y: e.clientY });
    if (g.samples.length > 8) g.samples.shift();
  }

  function geometry(g) {
    const dx = g.x - g.x0;
    const dy = g.y - g.y0;
    const axis = Math.abs(dx) >= Math.abs(dy) ? 'row' : 'col';
    const along = axis === 'row' ? dx : dy;
    const cross = axis === 'row' ? dy : dx;
    const { rowOf, colOf } = grid();
    return { dx, dy, axis, dir: along >= 0 ? 1 : -1, travel: Math.abs(along) / g.step, cross: Math.abs(cross) / g.step, index: axis === 'row' ? rowOf(g.cell) : colOf(g.cell) };
  }

  function onPointerMove(e) {
    const g = w.gesture;
    if (!g || e.pointerId !== g.id) return;
    g.x = e.clientX;
    g.y = e.clientY;
    pushSample(g, e);
    if (g.mode === 'menu' || g.mode === 'perk') return;
    if (!canInteract()) {
      cancelGesture(); // the board changed under the finger (goal reached, board scored)
      return;
    }
    const geo = geometry(g);
    const { dx, dy, travel } = geo;
    if (holdOn()) { // Slide controls E: before the buzz any movement slides the line; after it the tile is in hand and a movement is a drag
      if (g.mode === 'press' || g.mode === 'held') {
        if (Math.hypot(dx, dy) < TAP_SLOP) return;
        clearTimeout(g.timer);
        if (w.first !== null || w.pending) {
          w.first = null;
          w.pending = null;
          renderBoard();
          renderStrip();
        }
        if (g.mode === 'press') { // E: moved before the hold: its line slides
          g.mode = 'slide';
          g.lockedTile = w.game.state.locked.includes(g.cell); // a locked tile stays put: the line lights and slides around it
          if (!g.lockedTile) tileEl(g.cell).classList.add('dragging');
        } else {
          g.mode = 'drag';
          g.tDrag = performance.now();
          g.grab = true; // in hand: never a flick
          g.lockedTile = w.game.state.locked.includes(g.cell);
          const t = tileEl(g.cell);
          t.classList.remove('held');
          if (!g.lockedTile) t.classList.add('dragging');
        }
      }
      if (g.mode === 'slide') {
        slideHint(g, geo);
        return;
      }
    }
    if (g.mode === 'press') {
      if (Math.hypot(dx, dy) < TAP_SLOP) return;
      clearTimeout(g.timer);
      g.mode = 'drag';
      g.tDrag = performance.now(); // the movement starts here; time spent holding still before it does not count towards its speed
      g.grab = g.tDrag - g.t0 >= GRAB_MS; // but a finger that rested first has taken hold of the tile: this is a drag
      g.lockedTile = w.game.state.locked.includes(g.cell);
      if (w.first !== null || w.pending) {
        w.first = null;
        w.pending = null;
        renderBoard();
        renderStrip();
      }
      if (!g.lockedTile) tileEl(g.cell).classList.add('dragging');
    }
    armRest(g);
    if (g.lockedTile) { // a locked tile cannot be dragged anywhere; only a flick moves its line, and the line shows it forming
      flickHint(g, geo);
      return;
    }
    // The tile follows the finger. Once the movement is slower than any flick could be (its average
    // speed is under the flick floor, which no further distance can change) the intent is committed: the
    // neighbour in the direction of travel lights up and the release will swap however fast it ends.
    // Pausing over the neighbour lowers the average, so a hover confirms too. Coming back near the start
    // reopens the decision.
    tileEl(g.cell).style.transform = `translate(${dx}px, ${dy}px) scale(1.08)`;
    const drop = dropTarget(g, geo);
    if (!drop && travel < SWAP_TRAVEL) g.intent = null;
    else if (drop && (arrowsOn() || g.grab || tilesPerSecond(g, travel) < FLICK_MIN_SPEED)) g.intent = 'drag'; // with arrows for the lines, or a grabbed tile, a movement onto a neighbour is a swap however fast
    setDropTarget(g, g.intent === 'drag' ? drop : null);
    flickHint(g, geo);
  }

  /**
   * The line lights while the movement reads as a flick, so the player sees which gesture is forming; a pulse marks
   * the moment it does. Hysteresis keeps it from flickering at the line; the lit line follows the finger's dominant
   * axis; a line the release would refuse (locked in place, or a challenge without slides) never lights.
   */
  function flickHint(g, geo) {
    let on = false;
    if (!arrowsOn() && !g.grab && g.intent !== 'drag' && geo.travel >= FLICK_MIN_TRAVEL && canSlideLine(geo.axis, geo.index) && !moveRefusal(w.game.state, 'slide')) {
      const ratio = tilesPerSecond(g, geo.travel) / Math.max(FLICK_MIN_SPEED, FLICK_SPEED_AT_ZERO - FLICK_SPEED_PER_TILE * geo.travel);
      on = g.flickHint ? ratio >= FLICK_HINT_OFF : ratio >= FLICK_HINT_ON;
    }
    const line = `${geo.axis}:${geo.index}`;
    if (on === !!g.flickHint && (!on || line === g.hintLine)) return;
    const lit = !!g.flickHint;
    g.flickHint = on;
    g.hintLine = on ? line : null;
    clearFlickHint();
    if (!on) return;
    for (const c of grid().lineCells(geo.axis, geo.index)) tileEl(c).classList.add('flick-on');
    if (!lit) pulse(8); // the pulse marks the flick forming, not a change of line
  }

  /**
   * A finger that sends no sample for REST_MS has stopped, and its lift will read as a stop (releaseSpeed under
   * STOP_SPEED), so the reading is applied at once rather than at the lift: the hint goes out and, over a
   * neighbour, the swap is promised as a hover's sample would promise it.
   */
  function armRest(g) {
    clearTimeout(g.restTimer);
    g.restTimer = setTimeout(() => onRest(g), REST_MS);
  }

  function onRest(g) {
    if (w.gesture !== g || g.mode !== 'drag') return;
    if (g.flickHint) {
      g.flickHint = false;
      g.hintLine = null;
      clearFlickHint();
    }
    if (g.lockedTile) return;
    const drop = dropTarget(g, geometry(g));
    if (!drop) return;
    g.intent = 'drag';
    setDropTarget(g, drop);
  }

  function clearFlickHint() {
    for (const t of boardEl.querySelectorAll('.tile.flick-on')) t.classList.remove('flick-on');
  }

  /** A light haptic tap, where the device offers one. */
  function pulse(ms) {
    if (!navigator.vibrate) return;
    try {
      navigator.vibrate(ms);
    } catch {
      // optional
    }
  }

  /** Light the neighbour a drag sits over (drop: { cell, dr, dc } from dropTarget, or null) and slide it towards the dragged tile's place. */
  function setDropTarget(g, drop) {
    const cell = drop ? drop.cell : null;
    if (g.target === cell) return;
    if (g.target !== null) {
      const old = tileEl(g.target);
      old.classList.remove('drop-target', 'no-drop');
      old.style.transform = '';
    }
    g.target = cell;
    if (cell === null) return;
    const t = tileEl(cell);
    if (swapLegal(g.cell, cell)) {
      t.classList.add('drop-target');
      // the neighbour slips into the dragged tile's old place: a preview of the swap
      t.style.transform = `translate(${-drop.dc * g.step}px, ${-drop.dr * g.step}px)`;
    } else {
      t.classList.add('no-drop');
    }
  }

  /** A tile's width for a speed: the real one, but never under SPEED_UNIT_PX, so small tiles ask the same finger speed as large ones. */
  const speedUnit = (g) => Math.max(g.step, SPEED_UNIT_PX);

  /** Average speed of the movement so far, in tiles per second (speedUnit tiles), counted from the moment the finger started moving. */
  function tilesPerSecond(g, travel) {
    const ms = Math.max(1, performance.now() - (g.tDrag || g.t0));
    return ((travel * g.step) / speedUnit(g)) * (1000 / ms);
  }

  /**
   * The finger's speed as it lifted, in tiles per second over the last RELEASE_WINDOW_MS of samples (the release point
   * included), or null with nothing to read. A finger that rested before lifting leaves its last move sample old and
   * its speed near zero; one lifted mid-swipe has fresh samples well apart.
   */
  function releaseSpeed(g) {
    const s = g.samples;
    if (s.length < 2) return null;
    const last = s[s.length - 1];
    let i = s.length - 2;
    while (i > 0 && last.t - s[i - 1].t <= RELEASE_WINDOW_MS) i--;
    const from = s[i];
    const ms = Math.max(1, last.t - from.t);
    return (Math.hypot(last.x - from.x, last.y - from.y) / speedUnit(g)) * (1000 / ms);
  }

  /**
   * Was the movement a flick? A grabbed tile never is. The speed at release decides when it is clear (the finger had
   * stopped: no; it was still moving: yes); between the two, the whole movement's average against the distance line.
   */
  function wasFlick(g, travel) {
    if (g.grab || travel < FLICK_MIN_TRAVEL) return false;
    const rel = releaseSpeed(g);
    if (rel !== null && rel < STOP_SPEED) return false;
    if (rel !== null && rel >= LIFT_SPEED) return true;
    return isFlick(g, travel);
  }

  /** Was this movement a flick? Its average speed against the distance line above. */
  function isFlick(g, travel) {
    if (travel < FLICK_MIN_TRAVEL) return false;
    return tilesPerSecond(g, travel) >= Math.max(FLICK_MIN_SPEED, FLICK_SPEED_AT_ZERO - FLICK_SPEED_PER_TILE * travel);
  }

  /** The cells from a to b when they share a row, column or diagonal (at least two apart from nothing); otherwise null. */
  function spanBetween(a, b) {
    if (a === b) return null;
    const { rowOf, colOf, idx } = grid();
    const dr = rowOf(b) - rowOf(a);
    const dc = colOf(b) - colOf(a);
    if (!(dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))) return null;
    const len = Math.max(Math.abs(dr), Math.abs(dc)) + 1;
    const sr = Math.sign(dr);
    const sc = Math.sign(dc);
    const cells = [];
    for (let k = 0; k < len; k++) cells.push(idx(rowOf(a) + sr * k, colOf(a) + sc * k));
    return cells;
  }

  /** Two fingers on the ends of a line: it lights up and the rest of the board dims until both lift, and a moment after. */
  function startLineFocus(cells, pointerIds) {
    if (w.lineFocus) clearTimeout(w.lineFocus.timer);
    w.lineFocus = { cells, pointers: new Set(pointerIds), timer: null };
    applyLineFocus();
    play('tap');
  }

  function applyLineFocus() {
    const f = w.lineFocus;
    boardEl.classList.toggle('line-focus', !!f);
    for (const t of boardEl.querySelectorAll('.tile[data-cell], .marks .mark[data-cell]')) t.classList.toggle('line-on', !!f && f.cells.includes(Number(t.dataset.cell))); // the marks dim with their tiles
  }

  function lineFocusRelease(pointerId) {
    const f = w.lineFocus;
    if (!f) return;
    f.pointers.delete(pointerId);
    try {
      boardEl.releasePointerCapture(pointerId);
    } catch {
      // nothing captured
    }
    if (f.pointers.size) return;
    clearTimeout(f.timer);
    f.timer = setTimeout(clearLineFocus, LINE_FOCUS_LINGER_MS);
  }

  function clearLineFocus() {
    const f = w.lineFocus;
    if (!f) return;
    clearTimeout(f.timer);
    w.lineFocus = null;
    applyLineFocus();
  }

  /** Abandon a gesture in flight (the board changed under it, or the screen is leaving). */
  function cancelGesture() {
    const g = w.gesture;
    if (!g) return;
    w.gesture = null;
    clearTimeout(g.timer);
    clearTimeout(g.restTimer);
    try {
      boardEl.releasePointerCapture(g.id);
    } catch {
      // nothing captured
    }
    if (g.mode === 'drag' || g.mode === 'slide' || g.mode === 'held') snapBack(g);
  }

  function endGesture(e) {
    const g = w.gesture;
    if (!g || e.pointerId !== g.id) return null;
    w.gesture = null;
    clearTimeout(g.timer);
    clearTimeout(g.restTimer);
    try {
      boardEl.releasePointerCapture(e.pointerId);
    } catch {
      // nothing to release
    }
    w.pointerTs = performance.now();
    return g;
  }

  function snapBack(g) {
    const t = tileEl(g.cell);
    t.classList.remove('dragging', 'held');
    t.style.transform = '';
    setDropTarget(g, null);
    clearFlickHint();
  }

  function onPointerUp(e) {
    if (w.lineFocus && w.lineFocus.pointers.has(e.pointerId)) return lineFocusRelease(e.pointerId);
    const g = endGesture(e);
    if (!g || g.mode === 'menu') return;
    if (g.mode === 'perk') return perkPointerUp(g, e);
    clearFlickHint();
    if (!canInteract()) {
      snapBack(g);
      return;
    }
    if (g.mode === 'press') {
      onTileTap(g.cell);
      return;
    }
    if (g.mode === 'held') { // Slide controls E: held till the buzz and let go where it was: the tile's menu
      tileEl(g.cell).classList.remove('held');
      openMenu(g.cell);
      return;
    }
    g.x = e.clientX;
    g.y = e.clientY;
    pushSample(g, e);
    const geo = geometry(g);
    const { axis, dir, travel, index } = geo;
    if (g.mode === 'slide') { // E: moved before the buzz: the line slides one step the way the finger went, whatever its speed
      snapBack(g);
      if (travel < FLICK_MIN_TRAVEL) return; // a wobble
      if (!canSlideLine(axis, index)) {
        shakeCells(grid().lineCells(axis, index));
        play('buzz');
        say('That line is locked in place', 'bad');
        return;
      }
      doAction({ type: 'slide', axis, index, dir });
      return;
    }
    const t = tileEl(g.cell);
    if (!arrowsOn() && g.intent !== 'drag' && wasFlick(g, travel)) {
      if (canSlideLine(axis, index)) {
        setDropTarget(g, null);
        t.classList.remove('dragging');
        t.style.transform = '';
        doAction({ type: 'slide', axis, index, dir });
      } else {
        snapBack(g);
        shakeCells(grid().lineCells(axis, index));
        play('buzz');
        say('That line is locked in place', 'bad');
      }
      return;
    }
    const drop = dropTarget(g, geo);
    const target = drop ? drop.cell : null;
    if (target !== null && !g.lockedTile && swapLegal(g.cell, target)) {
      const { rowOf, colOf } = grid();
      t.classList.remove('dragging');
      doAction({ type: 'swap', r: rowOf(g.cell), c: colOf(g.cell), r2: rowOf(target), c2: colOf(target) });
      return;
    }
    snapBack(g);
    if (target !== null) {
      shakeCells([g.cell, target]);
      play('buzz');
      say('Locked tiles cannot be swapped', 'bad');
    } else if (g.held && travel < SWAP_TRAVEL) openMenu(g.cell); // E: held, moved a little and let go: as good as let go where it was
  }

  function onPointerCancel(e) {
    if (w.lineFocus && w.lineFocus.pointers.has(e.pointerId)) return lineFocusRelease(e.pointerId);
    const g = endGesture(e);
    if (!g || g.mode === 'menu' || g.mode === 'perk') return;
    snapBack(g);
  }

  // ---------------------------------------------------------------------------
  // Long-press menu: nudge down / nudge up / draw / wild

  /** Slide controls E, a tile moved before the buzz: the tile follows the finger along its dominant axis, up to a tile's width, and the line that will slide lights. */
  function slideHint(g, geo) {
    if (!g.lockedTile) {
      const along = Math.max(-g.step, Math.min(g.step, geo.axis === 'row' ? geo.dx : geo.dy));
      tileEl(g.cell).style.transform = geo.axis === 'row' ? `translate(${along}px, 0) scale(1.06)` : `translate(0, ${along}px) scale(1.06)`;
    }
    const ok = geo.travel >= FLICK_MIN_TRAVEL && canSlideLine(geo.axis, geo.index) && !moveRefusal(w.game.state, 'slide'); // lit only once a release would slide
    const line = ok ? `${geo.axis}:${geo.index}` : null;
    if (line === g.hintLine) return;
    g.hintLine = line;
    g.flickHint = !!line;
    clearFlickHint();
    if (line) for (const c of grid().lineCells(geo.axis, geo.index)) tileEl(c).classList.add('flick-on');
  }

  /** Slide controls E: the tile has been held still for HOLD_MS and is in hand. A buzz and a colour say so; moving it now swaps, letting go opens its menu. */
  function takeHold(cell) {
    const g = w.gesture;
    if (!g || g.cell !== cell || g.mode !== 'press' || !canInteract()) return;
    g.mode = 'held';
    g.grab = true;
    g.held = true; // let go short of a swap, it opens its menu
    tileEl(cell).classList.add('held');
    pulse(HOLD_PULSE_MS);
    play('tap');
  }

  function openMenuFromGesture(cell) {
    const g = w.gesture;
    if (!g || g.cell !== cell || g.mode !== 'press') return;
    // the gesture is over: the finger may lift over the menu backdrop, where the board never hears it
    w.gesture = null;
    try {
      boardEl.releasePointerCapture(g.id);
    } catch {
      // nothing captured
    }
    w.pointerTs = performance.now();
    openMenu(cell);
  }

  function openMenu(cell) {
    if (!canInteract() || w.perk) return;
    if (w.gesture && w.gesture.mode !== 'menu') cancelGesture(); // opened from the keyboard mid-drag
    const st = w.game.state;
    const ch = st.board[cell];
    const locked = st.locked.includes(cell);
    w.menuCell = cell;
    w.first = null;
    renderBoard();
    renderStrip();
    const menu = $('#w-tilemenu');
    const isWild = ch === WILD;
    const r = rules();
    const rotor = !!(r && r.rotor);
    // a challenge may rule moves out: those items go; the Rotor challenge has an item of its own
    const noNudge = isWild || !!moveRefusal(st, 'nudge');
    menu.querySelector('[data-act="nudge-down"]').hidden = noNudge;
    menu.querySelector('[data-act="nudge-up"]').hidden = noNudge;
    if (!isWild) {
      $('#tm-prev').textContent = nudgeLetter(ch, -1);
      $('#tm-next').textContent = nudgeLetter(ch, 1);
    }
    const draw = menu.querySelector('[data-act="draw"]');
    draw.hidden = !!moveRefusal(st, 'draw');
    draw.disabled = drawableCount(st.bag, ch) <= 0; // an empty bag, or one holding only this tile's letter
    const pk = st.perk;
    $('#tm-draw-sub').textContent = choiceDrawOn(st) ? (pk && pk.peek ? `Pick of 3 · ${peekDraws(st, 3, ch).join(' ') || '?'}` : 'Pick of 3') : pk && pk.peek ? `Draw · ${peekDraws(st, 1, ch)[0] || '?'}` : 'Draw'; // what this tile would get (never its own letter)
    menu.querySelector('[data-act="wild"]').hidden = !(locked && !isWild && st.turns + WILD_COST <= limit() && (st.wilds || 0) < MAX_WILDS && !moveRefusal(st, 'wild'));
    menuFaces(menu, isWild ? null : ch, st); // after the Draw sub-label: the tile look's note repeats it
    const rotate = menu.querySelector('[data-act="rotate"]');
    rotate.hidden = !rotor;
    rotate.disabled = rotor && !rotateBlocks(st).includes(cell);
    if (rotor && rotate.disabled) say('Rotor: hold the top-left tile of a 2×2 block of unlocked tiles', '', 2600);
    if (Array.from(menu.querySelectorAll('.tm-btn')).every((b) => b.hidden)) {
      w.menuCell = null;
      return say(challenge() ? `${challenge().name}: ${challenge().tag}` : 'Nothing to do with this tile', '', 2600);
    }
    menu.hidden = false;
    $('#w-menu-backdrop').hidden = false;
    tileEl(cell).classList.add('selected');
    positionMenu();
    play('tap');
    if (!holdOn()) pulse(12); // under E the hold itself buzzed a moment ago
  }

  /** The menu's tile look (Settings › Tile menu A to C): the nudge letters as tiles with their values, ? for Draw; the words go to the buttons' aria-labels, and what the Draw sub-label carries (Peek's letter, Pick of 3) to a note under the tiles. */
  function menuFaces(menu, ch, st) {
    const face = (act, text, val) => {
      const t = menu.querySelector(`[data-act="${act}"] .tm-tile`);
      t.querySelector('.ch').textContent = text;
      t.querySelector('.val').textContent = val;
    };
    if (ch) {
      const prev = nudgeLetter(ch, -1);
      const next = nudgeLetter(ch, 1);
      face('nudge-down', prev, String(letterValue(prev)));
      face('nudge-up', next, String(letterValue(next)));
      menu.querySelector('[data-act="nudge-down"]').setAttribute('aria-label', `Nudge to ${prev}, worth ${letterValue(prev)}`);
      menu.querySelector('[data-act="nudge-up"]').setAttribute('aria-label', `Nudge to ${next}, worth ${letterValue(next)}`);
    }
    const sub = $('#tm-draw-sub').textContent;
    face('draw', '?', choiceDrawOn(st) ? '×3' : '');
    menu.querySelector('[data-act="draw"]').setAttribute('aria-label', sub === 'Draw' ? 'Draw a letter from the bag' : sub.startsWith('Draw · ') ? `Draw, next letter ${sub.slice('Draw · '.length)}` : `Draw: ${sub}`); // Peek's letter, or Pick of 3
    const note = $('#tm-note');
    note.textContent = sub === 'Draw' ? '' : sub;
    note.hidden = !note.textContent;
    menu.classList.toggle('noted', !note.hidden);
  }

  function positionMenu() {
    const menu = $('#w-tilemenu');
    if (menu.hidden || w.menuCell === null) return;
    const tr = tileEl(w.menuCell).getBoundingClientRect();
    const wr = wrapEl.getBoundingClientRect();
    const mw = menu.offsetWidth || 200;
    const mh = menu.offsetHeight || 72;
    const cx = tr.left - wr.left + tr.width / 2;
    const left = Math.max(mw / 2 + 2, Math.min(wr.width - mw / 2 - 2, cx));
    let top = tr.top - wr.top - mh - 12;
    const below = top < 0;
    if (below) top = tr.bottom - wr.top + 12;
    menu.classList.toggle('below', below);
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.setProperty('--caret', `${Math.max(14, Math.min(mw - 14, cx - (left - mw / 2)))}px`);
  }

  function closeMenu() {
    const menu = $('#w-tilemenu');
    if (menu.hidden) return;
    w.pointerTs = performance.now(); // the release that follows is not a tap
    menu.hidden = true;
    $('#w-menu-backdrop').hidden = true;
    if (w.menuCell !== null) tileEl(w.menuCell).classList.remove('selected');
    w.menuCell = null;
  }

  function onMenuAction(act) {
    const cell = w.menuCell;
    closeMenu();
    if (cell === null) return;
    const { rowOf, colOf } = grid();
    const r = rowOf(cell);
    const c = colOf(cell);
    if (act === 'nudge-down') doAction({ type: 'nudge', r, c, delta: -1 });
    else if (act === 'nudge-up') doAction({ type: 'nudge', r, c, delta: 1 });
    else if (act === 'draw') {
      const st = w.game.state;
      const pk = st.perk;
      if (choiceDrawOn(st) && pk.choiceCell != null && pk.choiceCell !== cell) {
        say('Choice Draw: pick one of the three letters for the tile you chose', 'bad', 2800); // the choice is committed to that tile
        openDraw3(pk.choiceCell);
      } else if (choiceDrawOn(st)) openDraw3(cell); // Choice Draw is armed (or every draw is one): three letters, keep one
      else doAction({ type: 'draw', r, c });
    }
    else if (act === 'wild') doAction({ type: 'wild', r, c });
    else if (act === 'rotate') rotorTurn(cell);
  }

  /** The Rotor challenge's move: the 2×2 block whose top-left tile this is turns a quarter, half or three-quarter turn, previewed first. One turn. */
  function rotorTurn(cell) {
    const st = w.game.state;
    if (!rotateBlocks(st).includes(cell)) return say('Hold the top-left tile of a 2×2 block of unlocked tiles', 'bad');
    const n = grid().size;
    const block = [cell, cell + 1, cell + n, cell + n + 1];
    openPreview({
      id: 'rotor',
      title: 'Rotate',
      kind: 'steps',
      min: 1,
      max: 3,
      index: 1,
      wrap: true,
      labels: ['¼ turn', '½ turn', '¾ turn'],
      note: () => 'Clockwise · one turn',
      preview: (k) => ({ state: applyPerkAction(st, { type: 'rotate', cell, turns: k }), cells: block }),
      onLock: (k) => doRotorTurn({ type: 'rotate', cell, turns: k }),
      onCancel: () => {},
    });
  }

  async function doRotorTurn(action) {
    const g = w.game;
    const before = g.state;
    let next;
    try {
      next = applyPerkAction(before, action);
    } catch (e) {
      return say(e.message, 'bad');
    }
    g.history.push(snapshotForUndo(before));
    g.state = next;
    persist();
    w.first = null;
    w.pending = null;
    w.animating = true;
    await animatePerk(action, before, next);
    w.animating = false;
    renderAll();
    afterTurn(next, 0);
  }

  // ---------------------------------------------------------------------------
  // Actions

  function snapshotForUndo(state) {
    return JSON.parse(JSON.stringify(state));
  }

  /**
   * The snapshot a card's play leaves for Rewind: the state before it, tagged with the card (practice mode's Undo
   * stops at it), what was paid (refunded if Rewind takes it back) and, for a card that changed only what is in
   * play rather than the letters (record), that it does not count as a move for Fresh Deal.
   */
  function cardSnapshot(state, id, paid, record = false) {
    return Object.assign(snapshotForUndo(state), { card: id, bought: id, paid }, record ? { record: true } : {});
  }

  async function doAction(action) {
    if (!canInteract()) {
      renderBoard(); // drop any drag or preview visuals
      return;
    }
    syncRules();
    const step = lessonStep();
    if (step && !lessonMatches(step, action)) { // the lesson asks for one move at a time
      renderBoard();
      lessonRefuse(step);
      return;
    }
    const before = w.game.state;
    let next;
    try {
      next = applyWordAction(before, action);
    } catch (e) {
      renderBoard();
      say(e.message, 'bad');
      return;
    }
    if (step) lessonAdvance();
    // A draw (or a Boggle) is random, so Undo cannot go back past one; a perk run keeps the snapshot for Rewind and
    // a Relics run for Second Wind, which reroll the next draw when they take one back.
    const random = action.type === 'draw' || action.type === 'boggle';
    if (!random) w.game.history.push(snapshotForUndo(before));
    else if (perks() || relics()) w.game.history.push(Object.assign(snapshotForUndo(before), { undoneDraw: true }));
    else w.game.history = [];
    w.game.state = next;
    persist();
    w.first = null;
    w.pending = null;
    w.animating = true;
    play(action.type === 'nudge' ? (action.delta === -1 ? 'nudgeDown' : 'nudge') : action.type);
    if (action.type === 'slide') await animateMoves(boardEl, slideMoves(before, action));
    else if (action.type === 'boggle') await animateBoggle(next);
    else if (action.type === 'wild') {
      const t = tileEl(grid().idx(action.r, action.c));
      t.classList.add('wild-pop');
      setTimeout(() => setFace(t, WILD), 240);
      await new Promise((r) => setTimeout(r, 520));
    } else await animateAction(boardEl, action, before.board, next.board, setFace);
    w.animating = false;
    renderAll();
    if (action.type === 'draw' && next.lastDraw) {
      const d = next.lastDraw;
      floatAt(d.cell, `${d.tossed === WILD ? '★' : d.tossed} → ${d.drawn}`, 'neutral');
    }
    if (action.type === 'boggle') say(`Boggle! ${(next.lastRedraw || []).length} tiles redrawn`, 'good', 2200);
    afterTurn(next, 0);
  }

  /** Boggle's show: the tray rattles while every redrawn tile spins to its new letter. */
  async function animateBoggle(next) {
    if (reduceMotion()) return;
    const cells = (next.lastRedraw || []).map((x) => x.cell);
    boardEl.classList.add('boggling');
    for (const cell of cells) tileEl(cell).classList.add('spin');
    setTimeout(() => cells.forEach((cell) => setFace(tileEl(cell), next.board[cell])), 260);
    await wait(520);
    boardEl.classList.remove('boggling');
  }

  /** Mamacita mode's Boggle: every unlocked tile redrawn, for a turn. */
  function boggle() {
    if (!mamacitaLive() || !canInteract()) return;
    closeMenu();
    cancelGesture();
    doAction({ type: 'boggle' });
  }

  function commitLock(cand) {
    if (!cand || !canInteract()) return;
    const step = lessonStep();
    if (step && !lessonLockMatches(step, cand)) { // the lesson asks for one word at a time
      setPending(null);
      w.first = null;
      renderBoard();
      lessonRefuse(step);
      return;
    }
    let next;
    try {
      next = lockWord(w.game.state, cand);
    } catch (e) {
      setPending(null);
      say(e.message, 'bad');
      return;
    }
    if (step) lessonAdvance();
    w.game.history.push(snapshotForUndo(w.game.state));
    w.game.state = next;
    w.pending = null;
    w.first = null;
    persist();
    renderAll();
    play('lock');
    const motion = reduceMotion() ? 0 : 60;
    cand.cells.forEach((c, i) => setTimeout(() => tileEl(c).classList.add('lock-pop'), i * motion));
    floatAt(cand.cells[Math.floor(cand.cells.length / 2)], `${cand.word} +${cand.score}`, 'good');
    afterTurn(next, cand.cells.length * motion);
  }

  /** Finish the current board after a short pause for the animations; cancelled if the game changes. */
  function finishSoon(ms) {
    const game = w.game;
    w.animating = true;
    clearTimeout(w.finishTimer);
    w.finishTimer = setTimeout(() => {
      w.finishTimer = null;
      w.animating = false;
      if (w.game === game && !w.over) finish(true);
    }, ms);
    renderHud(); // the turn count holds at the move just played instead of advancing to a turn that never comes
  }

  /** Score a board whose end was still pending (used when leaving the screen inside that pause). */
  function flushFinish() {
    if (!w.finishTimer) return;
    clearTimeout(w.finishTimer);
    w.finishTimer = null;
    w.animating = false;
    if (w.game && !w.over) finish(true, true);
  }

  /** What happens once a turn is spent: the level bar takes over, the board fills, or the turns run out. */
  /**
   * Under a challenge that rules moves out (Rotor, Conveyor, Lucky Dip) the board can run dry with turns to spare:
   * nothing to lock, no block to turn, no line to slide, nothing to draw. Such a board is scored where it stands.
   */
  function deadEnd(st) {
    const r = st.rules;
    if (!r || !(r.moves || r.rotor)) return false;
    if (findWords(st, w.dict).some((c) => c.lockable)) return false;
    if (r.rotor && rotateBlocks(st).length) return false;
    for (const m of gridOfState(st).moves) {
      if (moveRefusal(st, m.type)) continue;
      try {
        validateWordAction(st, m);
        return false;
      } catch {
        // that one is closed
      }
    }
    if (!moveRefusal(st, 'draw') && st.board.some((ch) => drawableCount(st.bag, ch) > 0)) return false; // some tile can still draw another letter
    if (!moveRefusal(st, 'wild') && st.locked.some((c) => st.board[c] !== WILD) && (st.wilds || 0) < MAX_WILDS && st.turns + WILD_COST <= turnLimit(st)) return false;
    return true;
  }

  function afterTurn(next, delay) {
    if (goalReached()) return; // the level bar shows Next level
    if (next.turns < turnLimit(next) && !isBoardFull(next) && deadEnd(next)) {
      say('No move left: the board is scored as it stands', 'good', 4000);
      finishSoon(1600 + delay);
      return;
    }
    if (isBoardFull(next)) {
      const bonus = fullCoverTurnBonus(next);
      const spare = Math.max(0, turnLimit(next) - next.turns);
      say(bonus ? `Board complete with ${spare} turn${spare === 1 ? '' : 's'} to spare: +${bonus}!` : 'Board complete!', 'good', 4000);
      finishSoon(1600 + delay);
      return;
    }
    if (next.turns >= turnLimit(next)) finishSoon(500 + delay); // the last turn is spent: score the board
  }

  /** Practice mode's Undo: the last move or lock comes back, as far back as the last draw or card. */
  function undo() {
    const g = w.game;
    if (!g || w.over || w.animating || w.perk || goalReached() || !practiceLive() || !undoable()) return;
    cancelGesture();
    g.state = g.history.pop();
    persist();
    play('undo');
    w.first = null;
    w.pending = null;
    closeMenu();
    renderAll();
    say(undoable() ? 'Move undone' : 'Move undone · nothing further back', '', 1800);
  }

  // ---------------------------------------------------------------------------
  // Perk cards: the shop, playing a card, targeting on the board, the pickers

  /** A card is played (it left the deck when it was bought): it joins the board's record, the run is saved and the gold shown. */
  function spendCard(id) {
    const run = perks();
    const rr = relics();
    if (!run && rr) {
      // Relics: an active is used for the level
      if (id && RELIC_BY_ID[id]) rr.used[id] = true;
      persist();
      renderHud();
      return;
    }
    if (!run) return;
    run.played ||= [];
    if (id && !run.played.includes(id)) run.played.push(id);
    persist();
    renderHud();
  }

  /** Why a card in hand cannot be played right now, or '' when it can. */
  function cardBlock(id) {
    const run = perks();
    const rr = relics();
    const g = w.game;
    if ((!run && !rr) || !g) return 'No run in play';
    if (w.over) return 'The board is over';
    if (w.perk) return `${nameOf(w.perk.id)} is in play: finish or cancel it first`;
    if (run && id === 'gold-rush' && run.goldRush) return 'Already in play';
    if (goalReached()) return 'The goal is reached';
    if (w.animating) return 'Wait a moment';
    if (g.state.turns >= turnLimit(g.state)) return 'The turns are spent';
    const ctx2 = { historyLength: g.history.length, moves: g.history.filter((h) => !h.record).length };
    if (rr) return relicBlock(rr, id, g.state, ctx2);
    return playBlock(id, g.state, ctx2);
  }

  const costOf = (c) => cardCost(c, w.game ? w.game.size : 5);

  function cardHtml(c, cost, why, button) {
    return `<span class="mk-fam">${FAMILIES[c.family]}</span><span class="mk-name">${c.name}</span><span class="mk-cost">${cost}</span><p class="mk-text">${cardText(c, w.game ? w.game.size : 5)}</p><div class="mk-act"><span class="mk-why">${why}</span>${button}</div>`;
  }

  /** Play a card just bought: cards without a target resolve now; the others arm targeting on the board. */
  function playCard(id, opts = {}) {
    const c = CARD_BY_ID[id];
    const why = c || RELIC_BY_ID[id] ? cardBlock(id) : 'Unknown card';
    if (why) {
      refund(opts.paid, id);
      return say(why, 'bad');
    }
    const paid = opts.paid || 0;
    cancelGesture();
    closeMenu();
    w.first = null;
    w.pending = null;
    const g = w.game;
    const st = g.state;
    const flag = (key, value, note) => resolvePerk(id, { type: 'flag', key, value }, note, paid);
    switch (id) {
      case 'fresh-deal':
        return freshDeal();
      case 'choice-draw':
        return flag('choiceDraw', true, 'Choice Draw armed: your next Draw offers three letters');
      case 'power-pair':
        return resolvePerk(id, { type: 'squares', cells: powerPairCells(st) || [], card: 'power-pair' }, 'Power Pair: a Double and a Triple Letter square landed', paid);
      case 'double-down':
        return flag('double', true, 'Double Down: your next word scores its letters twice');
      case 'stretch':
        return flag('stretch', true, 'Stretch Bonus: your next word of 4 or more letters gets the bonus one rung up');
      case 'crossroads':
        return flag('crossroads', true, 'Crossroads: +2 for every word that reuses a locked tile');
      case 'diagonal':
        return flag('diagonal', true, 'Diagonal Dividend: +5 for every diagonal word');
      case 'open-field':
        return flag('openField', true, 'Open Field: +4 for every word that uses no locked tile');
      case 'short-stack':
        return flag('shortStack', true, 'Short Stack: +3 for every 3-letter word');
      case 'long-haul':
        return flag('longHaul', true, `Long Haul: +8 for every ${g.size}-letter word`);
      case 'head-start':
        return flag('headStart', true, 'Head Start: the tile ladder starts a tile early');
      case 'extra-turn':
        return resolvePerk(id, { type: 'turns', n: 1 }, 'One more turn this level', paid);
      case 'borrowed-time':
        return resolvePerk(id, { type: 'turns', n: 2 }, 'Two more turns this level', paid);
      case 'peek':
        return flag('peek', true, `Peek: next from the bag, ${peekDraws(st, 1)[0] || '?'}`);
      case 'rewind':
        return perkRewind(paid);
      case 'hint':
        return flag('hint', true, 'Hint: the best word you could lock is lit up for the rest of the level');
      case 'diagonal-swap':
        return flag('diagonalSwap', true, 'Corner Cutter: drag a tile corner to corner to swap with a diagonal neighbour');
      case 'gold-rush':
        g.history.push(cardSnapshot(st, id, paid, true)); // so Rewind can take the card back
        g.perks.goldRush = true;
        spendCard(id);
        return say('Gold Rush: this level’s spare turns pay double gold', 'good', 3000);
      // the relics of their own (js/relics.js)
      case 'mulligan':
        return mulligan();
      case 'second-wind':
        return secondWind();
      case 'letter-change':
        armCard(id, 0);
        openLetterChange();
        renderBoard();
        renderStrip();
        play('tap');
        return undefined;
      default:
        break;
    }
    // a card that needs a target: the board lights up the tiles it can take (cancelling refunds a shop price)
    armCard(id, paid);
    renderBoard();
    renderStrip();
    play('tap');
  }

  /** A bought card waits for its target (or, for Rewind, its step): aimed on the board, and remembered on the save so a reload refunds it. */
  function armCard(id, paid) {
    w.perk = { id, picked: [], paid, relic: !!relics() }; // a relic's action costs no turn
    w.game.pendingCard = { id, paid };
    persist();
  }

  /** The card being aimed resolved or was put back: nothing pending on the save. */
  function disarmCard() {
    w.perk = null;
    if (w.game && w.game.pendingCard) {
      w.game.pendingCard = null;
      persist();
    }
  }

  /** Resolve a card's board action on the spot: the state moves on, the card is spent, the board redraws. */
  function resolvePerk(id, action, note, paid = 0) {
    const g = w.game;
    let next;
    try {
      next = applyPerkAction(g.state, action, { free: !!relics() });
    } catch (e) {
      refund(paid, id);
      return say(e.message, 'bad');
    }
    g.history.push(cardSnapshot(g.state, id, paid, true)); // Rewind can take the card back; practice mode's Undo stops here
    g.state = next;
    spendCard(id);
    renderAll();
    if (action.type === 'squares') for (const { cell } of action.cells) tileEl(cell).classList.add('lock-pop');
    play('lock');
    if (note) say(note, 'good', 3200);
  }

  /** Apply a targeted card's action with its animation; the card is spent and targeting ends. opts: { card, keepCard, note }. */
  async function doPerkAction(action, opts = {}) {
    const g = w.game;
    const id = w.perk ? w.perk.id : opts.card;
    const before = g.state;
    const free = !!(w.perk && w.perk.relic); // an active relic: no turn
    let next;
    try {
      next = applyPerkAction(before, action, { free });
    } catch (e) {
      say(e.message, 'bad');
      return false;
    }
    // a redraw is random: Rewind may take it back, and then rerolls the bag's next letter
    const random = action.type === 'draw3' || action.type === 'exchange' || action.type === 'freshline';
    // (the card tag keeps practice mode's Undo from taking the card's move back; Rewind takes the move and the
    // purchase back together when the card was just bought for it)
    const record = next.turns === before.turns && !(free && next.board.join('') !== before.board.join('')); // a no-turn card (a square, a sticker, a lock) changed only what is in play, no move for Fresh Deal; a free relic that moved letters is a move
    g.history.push(Object.assign(w.perk ? cardSnapshot(before, id, w.perk.paid, record) : snapshotForUndo(before), random ? { undoneDraw: true } : {}, id ? { card: id } : {}));
    g.state = next;
    disarmCard();
    if (id && !opts.keepCard) spendCard(id);
    persist();
    w.first = null;
    w.pending = null;
    clearTargeting();
    w.animating = true;
    await animatePerk(action, before, next);
    w.animating = false;
    renderAll();
    if (next.lastDraw) floatAt(next.lastDraw.cell, `${next.lastDraw.tossed === WILD ? '★' : next.lastDraw.tossed} → ${next.lastDraw.drawn}`, 'neutral');
    if (opts.note) say(opts.note, 'good', 3000);
    afterTurn(next, 0);
    return true;
  }

  function clearTargeting() {
    boardEl.classList.remove('targeting');
    for (const t of boardEl.querySelectorAll('.tile, .marks .mark')) t.classList.remove('perk-ok', 'perk-picked');
  }

  async function animatePerk(action, before, next) {
    if (reduceMotion()) return;
    const { rowOf, colOf, idx } = grid();
    switch (action.type) {
      case 'pswap':
      case 'trade':
        play('swap');
        await animateAction(boardEl, { type: 'swap', r: rowOf(action.a), c: colOf(action.a), r2: rowOf(action.b), c2: colOf(action.b) }, before.board, next.board, setFace);
        return;
      case 'rotate': {
        // each tile slides straight to where the turn takes it
        const ring = rotateRing(grid(), action.cell);
        const step = tileStep(boardEl) || 60;
        const turns = action.turns || 1;
        ring.forEach((cell, k) => {
          const to = ring[(k + turns) % 4];
          const t = tileEl(cell);
          t.classList.add('moving');
          t.style.transform = `translate(${(colOf(to) - colOf(cell)) * step}px, ${(rowOf(to) - rowOf(cell)) * step}px)`;
        });
        play('swap');
        await wait(ANIM_MS + 60);
        return;
      }
      case 'setletter':
        play('nudge');
        await animateAction(boardEl, { type: 'nudge', r: rowOf(action.cell), c: colOf(action.cell), delta: 1 }, before.board, next.board, setFace);
        return;
      case 'draw3':
        play('draw');
        await animateAction(boardEl, { type: 'draw', r: rowOf(action.cell), c: colOf(action.cell) }, before.board, next.board, setFace);
        return;
      case 'exchange':
      case 'freshline':
      case 'letterchange': {
        const cells = action.type === 'letterchange' ? next.changed || [] : (next.lastRedraw || []).map((x) => x.cell);
        for (const cell of cells) tileEl(cell).classList.add('spin');
        setTimeout(() => cells.forEach((cell) => setFace(tileEl(cell), next.board[cell])), 170);
        play('draw');
        await wait(380);
        return;
      }
      case 'slideN': {
        // one slide animation per step, the faces catching up between them
        const one = { type: 'slide', axis: action.axis, index: action.index, dir: action.dir };
        let cur = before;
        for (let k = 0; k < action.steps; k++) {
          const after = { ...cur, board: cur.board.slice() };
          const moves = slideMoves(cur, one);
          for (const m of moves) after.board[m.to] = cur.board[m.from];
          play('slide');
          const reset = beginMoves(boardEl, moves);
          await wait(ANIM_MS + 30);
          if (k < action.steps - 1) {
            reset();
            for (const m of moves) setFace(tileEl(m.to), after.board[m.to]);
          }
          cur = after;
        }
        return;
      }
      case 'wildcard': {
        const t = tileEl(action.cell);
        t.classList.add('wild-pop');
        setTimeout(() => setFace(t, WILD), 240);
        play('wild');
        await wait(520);
        return;
      }
      case 'unlock':
      case 'locktile':
      case 'squares':
      case 'sticker': {
        const cells = action.type === 'squares' ? action.cells.map((x) => x.cell) : [action.cell];
        for (const cell of cells) tileEl(cell).classList.add('lock-pop');
        play('lock');
        await wait(300);
        return;
      }
      default:
    }
  }

  /** The cells a tap may pick for the card being targeted, at its current step. */
  function perkValidCells() {
    const pk = w.perk;
    const set = new Set();
    if (!pk || !w.game) return set;
    const st = w.game.state;
    const g = grid();
    const all = st.board.map((_, i) => i);
    const free = (i) => !st.locked.includes(i);
    const inLine = (a, b) => g.rowOf(a) === g.rowOf(b) || g.colOf(a) === g.colOf(b);
    const sq = (st.perk && st.perk.squares) || {};
    const stk = (st.perk && st.perk.stickers) || {};
    const add = (cells) => cells.forEach((i) => set.add(i));
    switch (pk.id) {
      case 'long-swap':
        if (!pk.picked.length) add(all.filter((a) => free(a) && all.some((b) => b !== a && free(b) && inLine(a, b))));
        else add([pk.picked[0], ...all.filter((b) => b !== pk.picked[0] && free(b) && inLine(pk.picked[0], b))]);
        break;
      case 'letter-trade':
        add(all);
        break;
      case 'rotate':
        add(rotateBlocks(st));
        break;
      case 'unlock':
        add(st.locked);
        break;
      case 'big-nudge':
      case 'wild-card':
        add(all.filter((i) => st.board[i] !== WILD));
        break;
      case 'pick-letter':
      case 'lock-tile':
        add(all.filter(free));
        break;
      case 'sticker':
        add(all.filter((i) => free(i) && !stk[i]));
        break;
      case 'triple-up':
        add(all.filter((i) => free(i) && st.board[i] !== WILD && !sq[i]));
        break;
      case 'exchange':
        if (pk.picked.length < 3) add(all.filter(free));
        add(pk.picked);
        break;
      case 'fresh-line':
        add(all.filter((i) => lineCellsFree(st, 'row', g.rowOf(i)).length || lineCellsFree(st, 'col', g.colOf(i)).length));
        break;
      case 'long-flick':
        add(all.filter((i) => lineCellsFree(st, 'row', g.rowOf(i)).length >= 3 || lineCellsFree(st, 'col', g.colOf(i)).length >= 3));
        break;
      default:
    }
    return set;
  }

  /** The strip while a card is being targeted: what to do, with Cancel (and Done for Exchange). */
  function perkPrompt() {
    const pk = w.perk;
    const cancel = { label: 'Cancel', fn: cancelPerk };
    const texts = {
      'long-swap': pk.picked.length ? 'Now tap the tile to swap with, in the same row or column' : 'Long Swap: tap the first tile',
      'letter-trade': pk.picked.length ? 'Now tap the tile to trade letters with' : 'Letter Trade: tap the first tile',
      rotate: 'Rotate: tap the top-left tile of a 2×2 block',
      unlock: 'Unlock: tap a locked tile',
      'big-nudge': 'Big Nudge: tap a tile',
      'pick-letter': 'Pick a Letter: tap an unlocked tile',
      'lock-tile': 'Lock: tap the tile to lock in place',
      'triple-up': 'Triple Up: tap an unlocked tile',
      sticker: 'Gold Sticker: tap an unlocked tile',
      'wild-card': 'Wild Card: tap any tile',
      exchange: `Exchange: tap up to three tiles (${pk.picked.length}/3)`,
      'fresh-line': 'Fresh Line: tap a tile in the row or column',
      'long-flick': arrowsOn() && !padOn() ? 'Long Flick: press an arrow at the end of a row or column' : `Long Flick: ${holdOn() ? 'move a tile along its row or column' : 'flick a row or column'}`,
      'letter-change': 'Letter Change: pick the letter to change',
    };
    if (pk.id === 'exchange') return { text: texts.exchange, primary: { label: 'Done', fn: finishExchange, disabled: !pk.picked.length }, secondary: cancel };
    return { text: texts[pk.id] || nameOf(pk.id), primary: cancel, secondary: null };
  }

  /** Put a card being targeted back in the hand, unspent (a shop price is refunded). */
  function cancelPerk() {
    if (!w.perk) return;
    const { paid, id } = w.perk;
    disarmCard();
    w.preview = null;
    if (w.game) {
      renderBoard();
      renderStrip();
    }
    if (paid) {
      refund(paid, id);
      say(`Card put back: ${paid} gold refunded`, '', 2200);
    }
  }

  /** Drop targeting without a word (play stopped under it); a shop price goes back. */
  function dropTargeting() {
    if (!w.perk) return;
    const { paid, id } = w.perk;
    disarmCard();
    w.preview = null;
    clearTargeting();
    refund(paid, id);
  }

  /** A shop purchase that came to nothing: the gold comes back and the card returns to the deck. */
  function refund(amount, id) {
    const run = perks();
    if (!run || (!amount && !id)) return;
    run.gold += amount || 0;
    if (id && !run.deck.includes(id)) run.deck.push(id);
    if (id && run.played) run.played = run.played.filter((x) => x !== id);
    persist();
    renderHud();
    renderGoalBar();
  }

  // ---- the shop: the whole catalogue, any time, each card played as it is bought ----------------------
  function openShop() {
    const run = perks();
    if (!run) return;
    closeMenu();
    cancelGesture();
    w.shopGroup = null; // by type starts with every family closed
    renderShop();
    openSheet($('#w-shop'));
  }

  const wideShop = () => matchMedia('(orientation: landscape) and (min-width: 640px)').matches;

  /**
   * The shop. In portrait the cards sit under family headings that open one at a time (the opened one
   * scrolls to the top), or in one list by price; on a wide screen they are always by price, four to a
   * row, and a tap on a card opens its dialog with the text and Buy. A card the gold cannot buy is only
   * dimmed; one the board cannot take says why; one bought earlier in the run is marked used.
   */
  function renderShop() {
    const run = perks();
    const g = w.game;
    if (!run || !g) return;
    $('#w-shop-gold').textContent = `◆ ${run.gold}`;
    $('#w-shop-sub').textContent = run.retry ? 'Retry: nothing is counted' : 'Each card is one use • plays at once';
    const list = $('#w-shop-cards');
    list.innerHTML = '';
    const wide = wideShop();
    const byType = !wide && w.shopSort !== 'price';
    list.classList.toggle('by-type', byType);
    const cardEl = (c) => {
      const { used, why, blocked } = shopState(c);
      const el = document.createElement('div');
      el.className = `mk-card${blocked ? ' cannot' : ''}${used ? ' bought' : ''}${wide ? ' tappable' : ''}`;
      if (wide) {
        // the card itself opens the dialog that holds the text and the Buy
        el.innerHTML = cardHtml(c, `◆ ${costOf(c)}`, used ? 'Used' : why, '');
        el.tabIndex = 0;
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', `${c.name}, ${costOf(c)} gold${used ? ', used' : why ? `, ${why}` : ''}`);
        el.addEventListener('click', () => openCardDialog(c));
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openCardDialog(c);
          }
        });
        return el;
      }
      el.innerHTML = cardHtml(c, `◆ ${costOf(c)}`, used ? 'Used' : why, `<button type="button" class="btn btn-primary btn-small mk-buy" ${blocked ? 'disabled' : ''}>Buy</button>`);
      el.querySelector('.mk-buy').addEventListener('click', () => shopBuy(c.id));
      return el;
    };
    if (!byType) {
      for (const c of shopOrder('price', g.size)) list.appendChild(cardEl(c));
      return;
    }
    const groups = new Map();
    for (const c of shopOrder('type', g.size)) {
      if (!groups.has(c.family)) groups.set(c.family, []);
      groups.get(c.family).push(c);
    }
    for (const [family, cards] of groups) {
      const d = document.createElement('details');
      d.className = 'shop-group';
      d.open = family === w.shopGroup;
      const left = cards.filter((c) => run.deck.includes(c.id)).length;
      d.innerHTML = `<summary><span>${FAMILIES[family]}</span><small>${left} of ${cards.length} left</small></summary><div class="mk-cards"></div>`;
      const box = d.querySelector('.mk-cards');
      for (const c of cards) box.appendChild(cardEl(c));
      d.addEventListener('toggle', () => {
        if (!d.open) {
          if (w.shopGroup === family) w.shopGroup = null;
          return;
        }
        w.shopGroup = family; // one group open at a time
        for (const o of list.querySelectorAll('.shop-group')) if (o !== d) o.open = false;
        // the heading snaps to the top of the list, so the family is read first and its cards follow
        requestAnimationFrame(() => {
          const sc = $('#w-shop .sheet-scroll');
          const top = d.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 10;
          sc.scrollTo({ top: Math.max(0, top), behavior: reduceMotion() ? 'auto' : 'smooth' });
        });
      });
      list.appendChild(d);
    }
  }

  /** Cards whose timing rule is plain enough that the shop only dims them, with no note. */
  const QUIET_REASONS = new Set(['fresh-deal', 'unlock', 'rewind']);

  /** Whether a shop card is used, blocked by the board (why, or '' when the card is only dimmed) or short of gold; blocked covers all three. */
  function shopState(c) {
    const run = perks();
    const used = !run.deck.includes(c.id);
    const block = used ? '' : cardBlock(c.id);
    const why = block && QUIET_REASONS.has(c.id) && !w.perk ? '' : block;
    return { used, why, blocked: used || !!block || run.gold < costOf(c) };
  }

  // ---- the card dialog (wide-screen shop) --------------------------------------------------------------
  let cardDialogReturn = null;
  function openCardDialog(c) {
    const run = perks();
    if (!run) return;
    const { used, why, blocked } = shopState(c);
    const cost = costOf(c);
    const dlg = $('#w-carddialog');
    $('#w-carddialog-fam').textContent = FAMILIES[c.family];
    $('#w-carddialog-title').textContent = c.name;
    $('#w-carddialog-text').textContent = cardText(c, w.game ? w.game.size : 5);
    $('#w-carddialog-why').textContent = used ? 'Used this run' : why || (run.gold < cost ? `${cost - run.gold} more gold needed` : '');
    const buy = $('#w-carddialog-buy');
    buy.textContent = `Buy · ◆ ${cost}`;
    buy.disabled = blocked;
    buy.onclick = () => {
      closeCardDialog();
      shopBuy(c.id);
    };
    cardDialogReturn = document.activeElement;
    dlg.hidden = false;
    (blocked ? $('#w-carddialog-close') : buy).focus();
  }

  function closeCardDialog() {
    const dlg = $('#w-carddialog');
    if (dlg.hidden) return;
    dlg.hidden = true;
    if (cardDialogReturn && cardDialogReturn.isConnected) cardDialogReturn.focus();
    cardDialogReturn = null;
  }

  // ---- the twist dialog: a daily grid's twist explained once, when the grid first opens ----------------
  function openTwistDialog() {
    const tw = dailyTwist();
    if (!tw) return;
    const dlg = $('#w-twist');
    const day = w.game.daily || w.game.ofDay;
    $('#w-twist-fam').textContent = day ? `${dayPossessive(day)} twist` : 'Free Play twist';
    $('#w-twist-title').textContent = tw.name;
    $('#w-twist-text').textContent = tw.text(w.game.size);
    $('#w-twist-where').textContent = twistWhere();
    openSheet(dlg);
    $('#w-twist-play').focus();
  }

  /** A new run's first board: the kind of run explained over it, in the sheet the twists use (Play, ✕ or a tap outside closes it). */
  function openRunIntro() {
    const g = w.game;
    const n = g.size;
    const relics = !!g.relics;
    $('#w-twist-fam').textContent = 'Multi Round';
    $('#w-twist-title').textContent = relics ? 'Relics run' : 'Gold run';
    $('#w-twist-text').textContent = relics
      ? `Beat a level and you are offered two relics: keep one (the other can still be taken instead until the next level starts), and it is yours for the rest of the run. A relic is always on, laid on random tiles each level, or an active you use once per level from the ✦ button in the header, at no turn cost. The goal climbs by a fixed step, ${relicGoal(1, n)} at level 1 and ${relicGoal(2, n) - relicGoal(1, n)} more each level; miss one and the run is over.`
      : `Every turn you have to spare when a level's goal is reached is one gold (◆). The ◆ button in the header opens the shop at any time: each card can be bought once per run and plays the moment you buy it. Reach the goal (${goalFor(1, n)} at level 1) to pass the level; run out of turns below it and the run ends.`;
    $('#w-twist-where').textContent = relics ? 'Stats keeps your top level and best score with relics.' : 'Stats keeps your top level and best score with gold.';
    openSheet($('#w-twist'));
    $('#w-twist-play').focus();
  }

  /** Where a placed twist landed, for the dialog: 'Row 3' for the line; the squares, stickers and tiles are badged on the board. */
  function twistWhere() {
    const p = w.game.state.perk;
    if (!p) return '';
    if (p.bonusLine) return `${p.bonusLine.axis === 'row' ? 'Row' : 'Column'} ${p.bonusLine.index + 1} is marked on the board.`;
    if (Object.keys(p.squares || {}).length || Object.keys(p.stickers || {}).length || p.doubleWord != null) return 'The marked tiles are badged on the board.';
    return '';
  }

  /** Play pressed (or Escape): the twist has been read; the board carries on. A Free Play twist read once is not explained again until another has been. */
  function closeTwistDialog() {
    if ($('#w-twist').hidden) return;
    hideTwistDialog();
    if (w.game && w.game.twist && !w.game.twistSeen) {
      w.game.twistSeen = true;
      if (w.game.mode !== 'daily' && !w.game.ofDay) ctx.store.settings.twistShown = w.game.twist;
      persist();
    }
  }

  /** The dialog taken down without being read: on leaving the board or starting another, it comes back with the grid. */
  function hideTwistDialog() {
    closeSheet($('#w-twist'));
  }

  /** Buy a card in the shop: the gold goes and the card leaves the deck for the run; it plays at once. */
  function shopBuy(id) {
    const run = perks();
    const c = CARD_BY_ID[id];
    if (!run || !c) return;
    if (w.preview) return ctx.showToast('Lock in the choice on the board first');
    const block = shopBuyBlock(run, id) || cardBlock(id);
    if (block) return ctx.showToast(block);
    shopTake(run, id);
    persist();
    play('lock');
    renderHud();
    closeSheet($('#w-shop'));
    playCard(id, { paid: costOf(c) });
  }

  function perkPointerDown(e, tile) {
    const t = performance.now();
    w.gesture = { id: e.pointerId, cell: Number(tile.dataset.cell), t0: t, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, samples: [{ t, x: e.clientX, y: e.clientY }], mode: 'perk', step: tileStep(boardEl) || 60, axis: null, dir: 0, target: null, timer: null };
    try {
      boardEl.setPointerCapture(e.pointerId);
    } catch {
      // capture is best-effort
    }
    e.preventDefault();
  }

  function perkPointerUp(g, e) {
    if (!w.perk) return;
    g.x = e.clientX;
    g.y = e.clientY;
    pushSample(g, e);
    const moved = Math.hypot(g.x - g.x0, g.y - g.y0);
    if (w.perk.id === 'long-flick') {
      const { axis, dir, travel, index } = geometry(g);
      if (travel >= FLICK_MIN_TRAVEL) return perkFlick(axis, index, dir);
      if (moved < TAP_SLOP) say(arrowsOn() && !padOn() ? 'Press an arrow at the end of a row or column' : holdOn() ? 'Move a tile along its row or column' : 'Flick a row or column, a quick swipe along the line', '');
      return;
    }
    if (moved < TAP_SLOP * 2) perkTap(g.cell);
  }

  /** A tap on the board while a card is being targeted. */
  function perkTap(cell) {
    const pk = w.perk;
    if (!pk || !canInteract()) return;
    const st = w.game.state;
    if (!perkValidCells().has(cell)) {
      shakeCells([cell]);
      play('buzz');
      return;
    }
    const { rowOf, colOf } = grid();
    switch (pk.id) {
      case 'long-swap':
      case 'letter-trade': {
        if (!pk.picked.length) {
          pk.picked = [cell];
          play('tap');
          renderBoard();
          renderStrip();
          return;
        }
        const a = pk.picked[0];
        if (a === cell) {
          pk.picked = [];
          renderBoard();
          renderStrip();
          return;
        }
        doPerkAction(pk.id === 'long-swap' ? { type: 'pswap', a, b: cell } : { type: 'trade', a, b: cell });
        return;
      }
      case 'rotate': {
        const n = grid().size;
        const block = [cell, cell + 1, cell + n, cell + n + 1];
        openPreview({
          id: 'rotate',
          title: 'Rotate',
          kind: 'steps',
          min: 1,
          max: 3,
          index: 1,
          wrap: true,
          labels: ['¼ turn', '½ turn', '¾ turn'],
          note: () => 'Clockwise · step through, then lock in',
          preview: (k) => ({ state: applyPerkAction(st, { type: 'rotate', cell, turns: k }), cells: block }),
          onLock: (k) => doPerkAction({ type: 'rotate', cell, turns: k }),
          onCancel: cancelPerk,
        });
        return;
      }
      case 'unlock':
        doPerkAction({ type: 'unlock', cell }, { note: 'Unlocked: the tile can move again' });
        return;
      case 'lock-tile':
        doPerkAction({ type: 'locktile', cell }, { note: 'Locked: the tile stays where it is' });
        return;
      case 'triple-up':
        doPerkAction({ type: 'squares', cells: [{ cell, mult: 3 }], card: 'triple-up' }, { note: 'Triple Letter: pays when a word locks that cell' });
        return;
      case 'sticker':
        doPerkAction({ type: 'sticker', cell }, { note: '+5 for every word that uses that cell' });
        return;
      case 'wild-card':
        doPerkAction({ type: 'wildcard', cell });
        return;
      case 'big-nudge': {
        const ch = st.board[cell];
        const options = bigNudgeOptions(ch);
        openPreview({
          id: 'big-nudge',
          title: `Big Nudge: ${ch} becomes…`,
          kind: 'chips',
          index: 0,
          options: options.map((l) => ({ label: l, small: String(letterValue(l)) })),
          note: () => 'Up to three letters either way',
          preview: (k) => ({ state: applyPerkAction(st, { type: 'setletter', cell, letter: options[k] }), cells: [cell] }),
          onLock: (k) => doPerkAction({ type: 'setletter', cell, letter: options[k] }),
          onCancel: cancelPerk,
        });
        return;
      }
      case 'pick-letter': {
        const old = st.board[cell];
        const options = LETTERS.map((l) => ({ label: l, small: String(st.bag[l]), disabled: !(st.bag[l] > 0) }));
        openPreview({
          id: 'pick-letter',
          title: 'Pick a Letter',
          kind: 'chips',
          index: Math.max(0, options.findIndex((o) => !o.disabled)),
          options,
          note: () => `From the bag; the ${old === WILD ? 'wild' : old} goes back in`,
          preview: (k) => ({ state: applyPerkAction(st, { type: 'setletter', cell, letter: LETTERS[k], fromBag: true }), cells: [cell] }),
          onLock: (k) => doPerkAction({ type: 'setletter', cell, letter: LETTERS[k], fromBag: true }),
          onCancel: cancelPerk,
        });
        return;
      }
      case 'exchange': {
        const i = pk.picked.indexOf(cell);
        if (i >= 0) pk.picked.splice(i, 1);
        else if (pk.picked.length < 3) pk.picked.push(cell);
        play('tap');
        renderBoard();
        renderStrip();
        return;
      }
      case 'fresh-line': {
        const r = rowOf(cell);
        const c = colOf(cell);
        const options = [];
        if (lineCellsFree(st, 'row', r).length) options.push({ label: `Row ${r + 1}`, axis: 'row', index: r });
        if (lineCellsFree(st, 'col', c).length) options.push({ label: `Column ${c + 1}`, axis: 'col', index: c });
        openPreview({
          id: 'fresh-line',
          title: 'Fresh Line',
          kind: 'chips',
          index: 0,
          options,
          note: () => 'Every unlocked tile in the line gets a new letter',
          preview: (k) => ({ cells: lineCellsFree(st, options[k].axis, options[k].index) }),
          onLock: (k) => doPerkAction({ type: 'freshline', axis: options[k].axis, index: options[k].index }),
          onCancel: cancelPerk,
        });
        return;
      }
      default:
    }
  }

  function finishExchange() {
    const pk = w.perk;
    if (!pk || pk.id !== 'exchange' || !pk.picked.length) return;
    doPerkAction({ type: 'exchange', cells: pk.picked.slice() });
  }

  /** Long Flick: the flicked line slides two steps or more; with room for more than two the player picks how far. */
  function perkFlick(axis, index, dir) {
    if (!w.perk || w.perk.id !== 'long-flick') return;
    const free = lineCellsFree(w.game.state, axis, index).length;
    if (free < 3) {
      shakeCells(grid().lineCells(axis, index));
      play('buzz');
      say('That line needs three unlocked tiles', 'bad');
      return;
    }
    const most = free - 1; // one more and the line is back where it started
    if (most === 2) return doPerkAction({ type: 'slideN', axis, index, dir, steps: 2 });
    const st = w.game.state;
    const labels = [];
    for (let n = 2; n <= most; n++) labels.push(`${n} steps`);
    openPreview({
      id: 'long-flick',
      title: 'Long Flick',
      kind: 'steps',
      min: 2,
      max: most,
      index: 2,
      labels,
      note: () => `How far the ${axis === 'row' ? 'row' : 'column'} slides · step through, then lock in`,
      preview: (k) => ({ state: applyPerkAction(st, { type: 'slideN', axis, index, dir, steps: k }), cells: grid().lineCells(axis, index) }),
      onLock: (k) => doPerkAction({ type: 'slideN', axis, index, dir, steps: k }),
      onCancel: cancelPerk,
    });
  }

  // ---- a card's choice, made on the board: the strip shows the option, the board previews it, Lock in commits ----

  /**
   * spec: { id, title, kind: 'steps' | 'chips', min, max, labels (steps), options [{ label, small, disabled }] (chips),
   * index, wrap, reverse (◀ goes up), prevLabel, nextLabel, note(k), preview(k) -> { state, cells } | null,
   * extra { label, fn, disabled(k) }, canLock(k), lockLabel, onLock(k), onCancel() }.
   */
  function openPreview(spec) {
    w.preview = { ...spec, k: spec.index };
    renderBoard();
    renderStrip();
  }

  function closePreview() {
    if (!w.preview) return;
    w.preview = null;
    if (w.game) {
      renderBoard();
      renderStrip();
    }
  }

  /** What the board shows for the current choice, or null when the choice cannot be shown. */
  function previewView() {
    const p = w.preview;
    if (!p) return null;
    try {
      return p.preview(p.k) || null;
    } catch {
      return null;
    }
  }

  function previewBounds(p) {
    return p.kind === 'chips' ? [0, p.options.length - 1] : [p.min, p.max];
  }

  function setPreviewIndex(k) {
    const p = w.preview;
    if (!p) return;
    const [lo, hi] = previewBounds(p);
    if (k < lo || k > hi || (p.kind === 'chips' && p.options[k].disabled)) return;
    if (k !== p.k) play('tap');
    p.k = k;
    renderBoard();
    renderStrip();
  }

  /** ◀ / ▶: the neighbouring choice (disabled chips skipped), wrapping round when the card says so. */
  function previewStep(dir) {
    const p = w.preview;
    if (!p) return;
    const [lo, hi] = previewBounds(p);
    const d = p.reverse ? -dir : dir;
    let k = p.k;
    for (let i = 0; i <= hi - lo; i++) {
      k += d;
      if (k > hi) {
        if (!p.wrap) return;
        k = lo;
      } else if (k < lo) {
        if (!p.wrap) return;
        k = hi;
      }
      if (p.kind !== 'chips' || !p.options[k].disabled) return setPreviewIndex(k);
    }
  }

  function lockPreview() {
    const p = w.preview;
    if (!p || (p.canLock && !p.canLock(p.k))) return;
    const k = p.k;
    w.preview = null;
    renderBoard(); // the real board again, so the card's own animation starts from it
    renderStrip();
    p.onLock(k);
  }

  function cancelPreview() {
    const p = w.preview;
    if (!p || p.noCancel) return; // some choices must be made (Choice Draw's three letters)
    w.preview = null;
    renderBoard();
    renderStrip();
    if (p.onCancel) p.onCancel();
  }

  /** The strip's choice panel for the preview in progress. */
  function renderPreviewPanel(panel) {
    const p = w.preview;
    const k = p.k;
    const [lo, hi] = previewBounds(p);
    $('#w-preview-title').textContent = p.title;
    $('#w-preview-note').textContent = p.note ? p.note(k) : '';
    const mid = $('#w-preview-chips');
    mid.innerHTML = '';
    if (p.kind === 'chips') {
      p.options.forEach((o, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `pv-chip${i === k ? ' on' : ''}`;
        b.disabled = !!o.disabled;
        b.innerHTML = o.small !== undefined ? `${o.label}<small>${o.small}</small>` : o.label;
        b.setAttribute('aria-pressed', i === k ? 'true' : 'false');
        b.addEventListener('click', () => setPreviewIndex(i));
        mid.appendChild(b);
      });
      const on = mid.querySelector('.pv-chip.on');
      if (on) requestAnimationFrame(() => on.scrollIntoView({ block: 'nearest', inline: 'center' }));
    } else {
      const lab = document.createElement('span');
      lab.className = 'pv-label';
      lab.textContent = p.labels ? p.labels[k - p.min] : String(k);
      mid.appendChild(lab);
    }
    const prev = $('#w-preview-prev');
    const next = $('#w-preview-next');
    const atLow = k <= lo;
    const atHigh = k >= hi;
    prev.disabled = !p.wrap && (p.reverse ? atHigh : atLow);
    next.disabled = !p.wrap && (p.reverse ? atLow : atHigh);
    prev.setAttribute('aria-label', p.prevLabel || 'Previous');
    next.setAttribute('aria-label', p.nextLabel || 'Next');
    const extra = $('#w-preview-extra');
    extra.hidden = !p.extra;
    if (p.extra) {
      extra.textContent = p.extra.label;
      extra.disabled = !!(p.extra.disabled && p.extra.disabled(k));
    }
    const lock = $('#w-preview-lock');
    lock.textContent = p.lockLabel || 'Lock in';
    lock.disabled = !!(p.canLock && !p.canLock(k));
    $('#w-preview-cancel').hidden = !!p.noCancel;
    panel.setAttribute('aria-label', `${p.title}: ${p.labels ? p.labels[k - p.min] : p.options[k].label}`);
  }

  /** Choice Draw is armed and Draw was chosen on a tile: the next three letters, keep one. */
  /** Choice Draw's three letters for a tile. Once shown, one of them must be taken for that tile: no cancel, and the tile is remembered on the saved game. */
  function openDraw3(cell) {
    const st = w.game.state;
    const old = st.board[cell];
    const options = peekDraws(st, 3, old); // none of them this tile's own letter
    if (!options.length) return say(bagTotal(st.bag) <= 0 ? 'The bag is empty' : `Only ${old}s are left in the bag`, 'bad');
    if (st.perk.choiceCell !== cell) {
      st.perk.choiceCell = cell;
      persist();
    }
    openPreview({
      id: 'choice-draw',
      title: 'Choice Draw',
      kind: 'chips',
      index: 0,
      options: options.map((l) => ({ label: l, small: String(letterValue(l)) })),
      note: () => `Keep one for this tile; the ${old === WILD ? 'wild' : old} goes back into the bag`,
      preview: (k) => ({ state: applyPerkAction(w.game.state, { type: 'draw3', cell, pick: k }), cells: [cell] }),
      onLock: (k) => doPerkAction({ type: 'draw3', cell, pick: k }, { keepCard: true }),
      noCancel: true,
    });
  }

  /** Fresh Deal: a new board chosen for the same goal, like the one it replaces. */
  async function freshDeal() {
    const g = w.game;
    const prevPerk = g.state.perk; // what cards laid before the first move; nothing in it is tied to the letters
    spendCard('fresh-deal');
    w.animating = true; // nothing moves while the bot chooses
    say('Fresh Deal: choosing a new board…', 'good', 6000);
    const prep = await prepareLevel(g.level, g.size, g.seed);
    w.animating = false;
    if (w.game !== g || w.over) return;
    const { board, bag } = dealLetters(prep.seed, g.size);
    g.seed = prep.seed;
    g.state = createWordState(board, bag, g.drawSeed);
    g.startBoard = encodeBoard(board); // the share and a replay follow the new deal
    g.state.perk = { ...(prevPerk || emptyPerk()), log: [] }; // cards played before the first move (extra turns, squares, flags) carry over to the new board
    g.history = [];
    Object.assign(g, { botScore: prep.botScore, botFinal: prep.botFinal, botWords: prep.botWords });
    showRedeal(g, 'Fresh Deal: a new board for the same goal');
  }

  /** Mulligan (a relic): before the first move, the letters are dealt afresh at random; the relics laid on the board stay on their cells. */
  function mulligan() {
    const g = w.game;
    const prev = g.state;
    const seed = randomSeed();
    const { board, bag } = dealLetters(seed, g.size);
    g.seed = seed;
    g.drawSeed = randomSeed(); // a fresh start: the draws are rolled anew as well
    g.state = createWordState(board, bag, g.drawSeed);
    if (prev.rules) g.state.rules = prev.rules;
    g.state.perk = { ...(prev.perk || emptyPerk()), log: [] };
    g.startBoard = encodeBoard(board);
    g.history = [];
    spendCard('mulligan');
    showRedeal(g, 'Mulligan: a new board');
  }

  /** A board redealt before the first move: the panels update now; the tiles spin and show their new letters halfway through, like a draw. */
  function showRedeal(g, note) {
    g.goalCelebrated = false;
    w.wordCount = 0;
    persist();
    play('draw');
    renderHud();
    renderRule();
    renderBag();
    renderWords();
    renderLocked();
    if (reduceMotion()) renderBoard();
    else {
      const tiles = Array.from(boardEl.querySelectorAll('.tile[data-cell]'));
      for (const t of tiles) t.classList.add('spin');
      setTimeout(() => tiles.forEach((t) => setFace(t, g.state.board[Number(t.dataset.cell)])), 170);
      setTimeout(() => {
        if (w.game === g) renderBoard();
      }, 420);
    }
    say(note, 'good', 3000);
  }

  /**
   * Second Wind (a relic): the last step comes back, a draw included (the bag's next letter is then rolled afresh,
   * as Rewind does). A relic used in that step is free to use again.
   */
  function secondWind() {
    const g = w.game;
    const rr = relics();
    if (!rr || !g.history.length) return say('Nothing to take back', 'bad');
    cancelGesture();
    const prev = g.history.pop();
    const wasDraw = !!prev.undoneDraw;
    const card = prev.card;
    for (const tag of ['undoneDraw', 'card', 'bought', 'paid', 'record']) delete prev[tag]; // the snapshot becomes the state again
    if (wasDraw) prev.rngState = randomSeed();
    if (prev.perk && prev.perk.choiceCell != null) prev.perk.choiceCell = null;
    g.state = prev;
    if (card && card !== 'second-wind' && rr.used[card]) delete rr.used[card];
    spendCard('second-wind');
    w.first = null;
    w.pending = null;
    closeMenu();
    renderAll();
    play('undo');
    say(`Second Wind: the last ${wasDraw ? 'draw' : 'move'} is taken back${wasDraw ? ' · the next letter is rolled afresh' : ''}${card && card !== 'second-wind' ? ` · ${nameOf(card)} is yours again` : ''}`, 'good', 3000);
  }

  /** Letter Change (a relic), first pick: which letter, among those on unlocked tiles. */
  function openLetterChange() {
    const st = w.game.state;
    const from = changeableLetters(st);
    if (!from.length) {
      cancelPerk();
      return say('No unlocked tile', 'bad');
    }
    const cellsOf = (l) => st.board.map((ch, i) => i).filter((i) => st.board[i] === l && !st.locked.includes(i));
    openPreview({
      id: 'letter-change',
      title: 'Letter Change: every…',
      kind: 'chips',
      index: 0,
      options: from.map((x) => ({ label: x.letter, small: String(x.count) })),
      note: () => 'Pick the letter to change (unlocked tiles only)',
      preview: (k) => ({ cells: cellsOf(from[k].letter) }),
      lockLabel: 'Next',
      onLock: (k) => openLetterChangeTo(from[k].letter),
      onCancel: cancelPerk,
    });
    return undefined;
  }

  /** Letter Change, second pick: what every one of them becomes; Back returns to the first pick. */
  function openLetterChangeTo(from) {
    const st = w.game.state;
    const options = LETTERS.filter((l) => l !== from).map((l) => ({ label: l, small: String(letterValue(l)) }));
    const cells = st.board.map((ch, i) => i).filter((i) => st.board[i] === from && !st.locked.includes(i));
    openPreview({
      id: 'letter-change',
      title: `Letter Change: every ${from} becomes…`,
      kind: 'chips',
      index: 0,
      options,
      note: () => `${cells.length} tile${cells.length === 1 ? '' : 's'} change${cells.length === 1 ? 's' : ''}`,
      preview: (k) => ({ state: applyPerkAction(st, { type: 'letterchange', from, to: options[k].label }, { free: true }), cells }),
      extra: { label: 'Back', fn: () => openLetterChange() },
      onLock: (k) => doPerkAction({ type: 'letterchange', from, to: options[k].label }),
      onCancel: cancelPerk,
    });
  }

  /** Rewind, bought as a card: the player steps back through the level's turns, cards played included, and locks in. */
  function perkRewind(paid = 0) {
    const g = w.game;
    const n = g.history.length;
    if (!n) return refund(paid, 'rewind'); // the shop dims the card when there is nothing to take back
    cancelGesture();
    armCard('rewind', paid); // while the panel is open the card is in play: Home, a pass or a reload put it back, refunded, like any targeted card
    const at = (k) => (k ? g.history[g.history.length - k] : g.state); // the board k steps back
    const cardsIn = (k) => g.history.slice(g.history.length - k).filter((h) => h.bought).length; // cards those steps would unplay
    openPreview({
      id: 'rewind',
      title: 'Rewind',
      kind: 'steps',
      min: 0,
      max: n,
      index: 1,
      reverse: true, // ◀ goes further back, ▶ comes forward again
      prevLabel: 'One step earlier',
      nextLabel: 'One step later',
      labels: Array.from({ length: n + 1 }, (_, k) => (k === 0 ? 'As it is now' : k === n ? 'Start of the level' : `${k} step${k === 1 ? '' : 's'} back`)),
      note: (k) => {
        const s = at(k);
        const cards = cardsIn(k);
        return `Turn ${Math.min(s.turns + 1, turnLimit(s))} of ${turnLimit(s)} • ${s.score} points${cards ? ` • ${cards} card${cards === 1 ? '' : 's'} back in the shop` : ''}`;
      },
      preview: (k) => ({ state: at(k) }),
      extra: { label: 'Start over', fn: () => setPreviewIndex(n), disabled: (k) => k === n },
      canLock: (k) => k > 0,
      onLock: (k) => rewindSteps(k),
      onCancel: cancelPerk,
    });
  }

  /**
   * Take back that many steps: the snapshots come off the history, newest first; a draw among them rerolls the
   * bag's next letter, and a card bought in them is unplayed (its gold comes back and it returns to the shop).
   */
  function rewindSteps(steps) {
    const g = w.game;
    let prev = null;
    let rerolled = false;
    const unplayed = [];
    for (let i = 0; i < steps && g.history.length; i++) {
      prev = g.history.pop();
      if (prev.undoneDraw) rerolled = true;
      if (prev.bought) unplayed.push({ id: prev.bought, paid: prev.paid });
    }
    if (!prev) return;
    for (const tag of ['undoneDraw', 'card', 'bought', 'paid', 'record']) delete prev[tag]; // the snapshot becomes the state again
    if (rerolled) prev.rngState = randomSeed(); // a draw was taken back: the next letter is rolled afresh, not simply dealt again
    if (prev.perk && prev.perk.choiceCell != null) prev.perk.choiceCell = null; // a Choice Draw taken back mid-choice: its letters are rerolled, so the tile is open again
    g.state = prev;
    disarmCard();
    spendCard('rewind');
    for (const h of unplayed) {
      if (h.id === 'gold-rush') g.perks.goldRush = false; // the one card whose effect lives outside the board state
      refund(h.paid !== undefined ? h.paid : costOf(CARD_BY_ID[h.id]), h.id);
    }
    w.first = null;
    w.pending = null;
    closeMenu();
    renderAll();
    play('undo');
    const n = unplayed.length;
    say(`${steps === 1 ? 'Rewind: the last step is taken back' : `Rewind: ${steps} steps taken back`}${n ? `, ${n} card${n === 1 ? '' : 's'} back in the shop` : ''}`, 'good', 2500);
  }

  /** The word a Hint in play lights up: the highest-scoring word that could be locked on this board, or null (no Hint, or nothing to lock). */
  let hintMemo = { st: null, best: null };
  function hintWord(st) {
    if (!st || !st.perk || !st.perk.hint || w.over || goalReached()) return null;
    if (hintMemo.st !== st) hintMemo = { st, best: findWords(st, w.dict).find((c) => c.lockable) || null }; // one search per board state
    return hintMemo.best;
  }

  // ---------------------------------------------------------------------------
  // End of game

  /** Pass the level now and go straight to the next board (available once the goal is reached). */
  function advanceEarly() {
    const g = w.game;
    if (!g || w.over || w.animating || g.mode !== 'levels' || g.goal === null || !goalReached()) return;
    if (offerPending()) return say('Choose a relic first', 'bad');
    const level = g.level;
    const score = finalScore(g.state);
    finish(true, true, true);
    startNextLevel(level + 1);
  }

  /** Start a level of the run that just finished a board; a perk run carries its gold and shop on, a Relics run its relics (the one just kept included; the offer sheet named it). */
  function startNextLevel(level) {
    const g = w.game;
    const run = g && g.perks && !g.perks.retry ? g.perks : null;
    const rr = g && g.relics ? g.relics : null;
    start(false, { mode: 'levels', level, size: g ? g.size : 5, perks: run, relics: rr || undefined, runId: g ? g.runId : undefined, twist: g ? g.twist : undefined, twistPick: g ? g.twistPick : undefined }); // the run's twist, if it has one, on every level
  }

  /**
   * A saved daily given up for another game is scored as it stands, its turns left passed: the day's record, the stats
   * and the leaderboard's post as finish() keeps them, nothing shown. Returns { day, score }; { day, score: null } for a
   * board untouched (no turn taken: the save is dropped and the day stays open, there is nothing to score); null when the
   * settle cannot run now (a board still being set up, or nothing to settle), the save kept.
   */
  async function settleSaved(mode) {
    const slot = gameSlot(mode);
    const g = ctx.store[slot];
    if (!g || !g.state || g.mode !== 'daily' || !g.daily) return null;
    if (w.starting) return null; // a start pending on this slot would deal the day again over a cleared slot
    if (!g.state.turns) { // opened and left at turn 1: nothing played, nothing to score, the day is still to play
      ctx.store[slot] = null;
      ctx.saveStore(ctx.store);
      return { day: g.daily, score: null };
    }
    await startGame(true, { mode, settle: true }); // the save becomes w.game with its usual defaults (the next start replaces it)
    if (w.game !== g) return null;
    w.over = false;
    finish(true, true);
    const rec = ctx.store.word && ctx.store.word.dailies && ctx.store.word.dailies[g.daily];
    return rec && typeof rec.score === 'number' ? { day: g.daily, score: rec.score } : null;
  }

  function finish(auto = false, silent = false, advance = false) {
    if (w.over) return;
    const g = w.game;
    const st = g.state;
    if (!auto && st.turns < turnLimit(st) && !isBoardFull(st)) return; // no ending early
    cancelGesture();
    const rr = g.relics || null;
    const net = !!(rr && g.mode === 'levels' && !advance && !g.netPass && finalScore(st) < g.goal && netCatches(rr, g.goal, finalScore(st))); // Safety Net: the miss is close enough
    if (((g.perks && !g.perks.retry) || rr) && g.mode === 'levels' && !advance && (finalScore(st) >= g.goal || g.netPass || net)) {
      // A perk run (or a Relics run) passed on its last move, or the goal landed late: the board waits for Next
      // level like a mid-board pass, so the run (gold, shop, relics) stays saved until the next level starts.
      if (net) {
        g.netPass = true;
        rr.netUsed = true;
      }
      w.pending = null;
      w.first = null;
      closeMenu();
      dropTargeting();
      if (!g.goalCelebrated) {
        g.goalCelebrated = true;
        if (g.perks) {
          g.perks.gained = goldForPass(st, g.perks);
          g.perks.gold += g.perks.gained;
        }
        if (rr) relicsBank(g);
      }
      persist();
      if (!silent) {
        renderAll(); // the bar lights up and the board freezes
        showPassed();
      }
      return;
    }
    w.over = true;
    const perkGame = !!(g.perks && !g.perks.retry); // a run with perk cards: its own best level and its own leaderboard boards
    const lesson = g.mode === 'tutorial'; // the guided first game: scored on its card, recorded nowhere, posted nowhere
    const relicGame = !!rr; // a Relics run: its own ladder and best in the stats, no leaderboard (no run has one), no retry
    const handSnap = perkGame ? { gold: g.perks.levelStart.gold, deck: (g.perks.levelStart.deck || g.perks.deck).slice() } : g.retry && g.retry.perks ? g.retry.perks : null;
    w.lastBoard = { seed: g.seed, drawSeed: g.drawSeed, size: g.size, startBoard: g.startBoard || null, challenge: g.challenge || null, practice: !!g.practice, daily: g.mode === 'daily' ? g.daily : g.ofDay || null, twist: g.twist || null, twistPick: g.twistPick || null, retry: g.mode === 'levels' && !relicGame ? { level: g.level, goal: g.goal, botScore: g.botScore, perks: handSnap } : g.retry ? { ...g.retry, botScore: g.botScore } : null };
    w.pending = null;
    w.first = null;
    closeMenu();
    clearTransient();
    const bonus = coverageBonusFor(st);
    const turnBonus = fullCoverTurnBonus(st);
    const penalty = shortfallPenalty(st.locked.length);
    const total = finalScore(st);
    const store = ctx.store;
    const bestKey = g.size === 6 ? 'best6' : 'best'; // a personal best per board size
    store.word ||= { gamesPlayed: 0, best: null, history: [] };
    store.word.boards ||= {};
    const boardKey = `${g.seed}:${g.drawSeed}`;
    const previousOnBoard = store.word.boards[boardKey];
    const beatBoard = previousOnBoard !== undefined && total > previousOnBoard;
    const ch = challenge(); // a challenge keeps its own record (best score, plays) and sets no personal best
    const chPassed = ch ? passes(ch, total) : false;
    let chRec = null;
    let chNewBest = false;
    let marathon = null; // the marathon's standing after this run, when one is in progress
    if (!g.practice && !perkGame && !ch && !relicGame && !lesson && (previousOnBoard === undefined || total > previousOnBoard)) store.word.boards[boardKey] = total;
    const passed = g.mode === 'levels' && (total >= g.goal || !!g.netPass);
    let isBest = false;
    let twistBest = false; // a twisted board's own best: per size and twist
    if (!g.replay && !g.practice && !lesson) {
      isBest = !perkGame && !relicGame && !ch && !g.twist && g.mode !== 'levels' && (store.word[bestKey] == null || total > store.word[bestKey]); // the personal best is the base game's: no cards, no relics, no twist, and no run (a run started in practice mode plays plain; Multi Round keeps its boards to itself)
      if (isBest) store.word[bestKey] = total;
      store.word.gamesPlayed++;
      if (ch) {
        store.word.challenges ||= {};
        const rec = store.word.challenges[ch.id] || { best: null, plays: 0 };
        if (!Array.isArray(rec.scores)) rec.scores = challengeScores(store.word, ch.id); // a record from before the scores were kept: the boards the history still holds (this one is not in it yet)
        rec.scores.push(total);
        rec.plays = (rec.plays || 0) + 1;
        rec.at = new Date().toISOString();
        chNewBest = rec.best == null || total > rec.best;
        if (chNewBest) rec.best = total;
        delete rec.trophy; // from before pass/fail: the best decides
        store.word.challenges[ch.id] = rec;
        chRec = rec;
        marathon = marathonPlay(store.word, ch, total); // the play counts towards a marathon in progress; a pass beats the challenge
      }
      if (g.mode === 'daily' && g.daily) {
        // the day's one try: kept per day (the last few days), and as the single field older code read
        const rec = { size: g.size, score: total, at: new Date().toISOString() };
        store.word.dailies ||= {};
        store.word.dailies[g.daily] = rec; // every day is kept: the archive shows them all
        store.word.daily = { day: g.daily, ...rec };
      }
      if (passed && !perkGame && !relicGame) store.word.bestLevel = Math.max(store.word.bestLevel || 0, g.level);
      if (perkGame) {
        const key = `bestPerks${g.size}`; // the best score with perk cards per size, for the stats; not a personal best
        store.word[key] = Math.max(store.word[key] || 0, total);
      }
      if (relicGame) {
        const key = `bestRelics${g.size}`; // the best score in a Relics run per size, for the stats; not a personal best
        store.word[key] = Math.max(store.word[key] || 0, total);
      }
      if (g.twist && g.mode !== 'levels') { // a run's board with a twist (an older build could start one) stays out of the twist figures: nothing of a run reaches a board
        const key = `bestTwist${g.size}`; // the best score with any twist, per size, for the stats; not a personal best
        store.word[key] = Math.max(store.word[key] || 0, total);
        if (!g.shared) { // a board from a link stays off the leaderboard, and these bests are what the boards get later
          store.word.twistBests ||= {}; // per size and twist: the Twist leaderboard's rows and the result card's line
          const tk = `${g.size}:${g.twist}`;
          twistBest = store.word.twistBests[tk] == null || total > store.word.twistBests[tk];
          store.word.twistBests[tk] = Math.max(store.word.twistBests[tk] || 0, total);
        }
      }
      if (g.mode === 'levels' && relicGame) {
        const key = `bestReachedRelics${g.size}`; // a Relics run's own ladder (its goals climb by a fixed step)
        store.word[key] = Math.max(store.word[key] || 0, passed ? g.level + 1 : g.level);
      } else if (g.mode === 'levels' && perkGame) {
        const key = `bestReachedPerks${g.size}`; // a perk run's own ladder, kept apart from the plain runs
        store.word[key] = Math.max(store.word[key] || 0, passed ? g.level + 1 : g.level);
      } else if (g.mode === 'levels') {
        store.word.bestReached = Math.max(store.word.bestReached || 0, g.level);
        const key = `bestReached${g.size}`; // per board size, for the stats and the leaderboard
        store.word[key] = Math.max(store.word[key] || 0, passed ? g.level + 1 : g.level);
      }
      const entry = {
        at: new Date().toISOString(), seed: g.seed, drawSeed: g.drawSeed, size: g.size, score: total, bonus, mode: g.mode, level: g.level, goal: g.goal, passed,
        words: st.words.map((x) => ({ word: x.word, score: x.score })),
      };
      if (g.runId) entry.runId = g.runId;
      if (g.daily) entry.daily = g.daily;
      if (g.twist) {
        entry.twist = g.twist; // the board's twist: the stats keep such boards out of the base game, the leaderboard puts them on the Twist board
        entry.twistPts = perkSummary(st).reduce((a, x) => a + x.pts, 0); // what the twist itself scored on this board (the stats average it per game)
      }
      if (g.shared) entry.shared = true; // a board from a link: in the stats, never on the leaderboard
      if (ch) {
        entry.challenge = ch.id;
        entry.passed = chPassed;
      }
      if (perkGame) {
        entry.perks = true;
        // the cards played on this board, with the points each earned (the scoring cards; the rest show none)
        const pts = {};
        for (const x of perkSummary(st)) pts[x.card] = x.pts;
        entry.cards = (g.perks.played || []).map((id) => (pts[id] ? { id, pts: pts[id] } : { id }));
      }
      if (relicGame) {
        entry.relics = true; // a Relics run's board: the stats keep it under Multi Round, Relics
        entry.relicPts = perkSummary(st).reduce((a, x) => a + x.pts, 0); // what the relics scored on this board
      }
      store.word.history.unshift(entry);
      store.word.history = store.word.history.slice(0, 200);
    }
    if (!lesson) store[gameSlot(g.mode)] = null;
    ctx.saveStore(store);
    // the leaderboard hears about every finished Single Round and daily grid; replays, retries and practice never
    // count, a Multi Round run stays on the device (its levels and scores are the stats' alone), a daily grid goes
    // to its day's board as well, and the name question waits for a board whose result is on screen
    if (ctx.leaderboard && !ch && g.mode !== 'levels' && !lesson) {
      ctx.leaderboard.afterBoard({
        size: g.size,
        score: total,
        twist: g.twist || null, // a board played with a twist scores on the Twist board, under its twist, not Base
        daily: g.mode === 'daily' ? g.daily : null, // an archive day joins its day's board like any other
        replay: !!g.replay || !!g.practice || !!g.shared, // a shared board is known in advance to whoever shared it; a day opened again by a reset posts like any other (the server keeps the greater score)
        prompt: !silent,
      });
      if (g.mode === 'daily' && !g.replay) ctx.leaderboard.prefetchDays([g.daily]); // the result card's trophy button opens that day's board at once
    }
    if (silent) return;

    $('#w-strip').hidden = true;
    $('#w-found-wrap').hidden = true;
    $('#w-bag').hidden = true;
    $('#screen-word').classList.add('over');

    const levelsRun = g.mode === 'levels';
    let title = 'Final score';
    let line;
    if (levelsRun && relicGame) {
      const n = rr.kept.length;
      title = passed ? `Level ${g.level} passed!` : 'Run over';
      const bestReached = Math.max(store.word[`bestReachedRelics${g.size}`] || 0, g.level); // per board size, like Stats
      line = passed ? `Goal ${g.goal} reached` : `Reached level ${g.level} • ${n} relic${n === 1 ? '' : 's'} kept • best with relics ${bestReached}`;
    } else if (levelsRun) {
      const bestReached = Math.max(store.word[perkGame ? `bestReachedPerks${g.size}` : `bestReached${g.size}`] || 0, g.level); // per board size, like Stats and the leaderboard
      title = passed ? `Level ${g.level} passed!` : 'Game over';
      line = passed ? `Goal ${g.goal} reached` : `Reached level ${g.level} • ${perkGame ? 'best with gold' : 'best level'} ${bestReached}`;
    } else if (g.retry) {
      const won = total >= g.goal;
      title = won ? 'Goal reached!' : 'Game over';
      line = `Level ${g.retry.level} retry • Goal ${g.goal} ${won ? 'reached' : 'missed'}`;
    } else if (g.replay) {
      const prev = previousOnBoard ?? (g.ofDay && store.word.dailies && typeof (store.word.dailies[g.ofDay] || {}).score === 'number' ? store.word.dailies[g.ofDay].score : undefined); // a day replayed from the archive after a reset of the per-board bests: the day's own score stands in
      line = `${prev === undefined ? 'Replay' : total > prev ? `Beat previous best (${prev})` : `Short of previous best (${prev})`} • (Not counted in stats)`;
    } else {
      const twisted = !!(g.twist && TWIST_BY_ID[g.twist]); // a board with a twist is measured against that twist's own best, not the personal best
      const best = twisted ? (store.word.twistBests || {})[`${g.size}:${g.twist}`] : store.word[bestKey];
      const what = twisted ? `${TWIST_BY_ID[g.twist].name} best` : 'personal best';
      line = (twisted ? twistBest : isBest) ? `New ${what}!` : best == null ? '' : total === best ? `Ties your ${what}` : `${what[0].toUpperCase()}${what.slice(1)}: ${best}`;
      if (g.mode === 'daily') title = 'Daily Grid';
    }
    if (g.practice) line = `${levelsRun ? (passed ? `Goal ${g.goal} reached` : `Reached level ${g.level}`) + ' • ' : ''}Practice board • not counted in stats`;
    if (lesson) { // the scoring explained once, at the end: the card's closing steps press each figure for its breakdown
      title = 'Tutorial done';
      line = 'Not counted';
    }
    let badge = null; // a challenge's standing beside the title: passed, or how far short; the marathon's tier when this run completes it
    w.nextChallenge = null;
    if (ch) {
      title = 'Challenge over';
      line = '';
      if (ch.target != null) badge = chPassed ? { mark: 'pass', won: true, text: 'Passed' } : { mark: 'pass', won: false, text: `${ch.target - total} short` };
      if (marathon && marathon.done === 'complete') {
        title = 'Marathon done!'; // short enough to stay on one line beside its badge on a 320px phone and in the wide layout's panel
        badge = { mark: marathon.tier, won: true, text: `${TIER_NAMES[marathon.tier]} • ${marathon.plays}\u00a0${marathon.plays === 1 ? 'try' : 'tries'}` }; // the count and its word stay on one line
        line = `${ch.name} passed`;
      } else if (marathon && marathon.counted && chPassed) {
        const m = marathonState(store.word);
        if (m) w.nextChallenge = marathonNext(m); // Next challenge carries the marathon on; the card itself says no more than Passed
      }
    }
    play(ch ? (chPassed ? 'fanfare' : 'lock') : levelsRun ? (passed ? 'fanfare' : 'fail') : isBoardFull(st) ? 'fanfare' : 'lock');
    w.share = sharePayload(g, total);
    const showNext = levelsRun && passed && !g.replay;
    w.nextLevel = passed ? g.level + 1 : 1;
    renderHud();
    renderRule();
    renderBoard();
    renderBag();
    renderLocked();
    showResult({
      title,
      line,
      rows: scoreRows(st),
      total,
      board: st,
      next: showNext,
      again: !showNext && g.mode !== 'daily', // the daily grid is one try
      againText: lesson ? 'Play again' : levelsRun || g.retry ? 'New run' : ch ? (w.nextChallenge ? 'Next challenge' : 'Play again') : 'New board',
      share: !lesson, // the lesson's board is nobody's to share
      lb: g.mode === 'daily' && !g.replay ? g.daily : g.ofDay || null, // the trophy: that day's leaderboard (a replay of the day opens it too, to compare; its score is not on it)
      replay: ch ? true : relicGame || lesson ? false : !(showNext || (g.retry && total >= g.goal)), // a lost board can be retried (never in Relics); a beaten retry cannot; a challenge's button goes to the list
      replayText: ch ? 'Challenges' : null,
      badge,
    });
    renderCoach(); // the lesson's closing steps: the card stays, its hand on the first figure
  }

  /**
   * The lines of a score breakdown: words, tiles, unused turns, any penalty. Each figure is labelled with its kind of
   * points alone (its popup has the count and the detail); `extras` names the extra points' figure (twists, cards or
   * relics; the bot walk-through passes 'twists').
   */
  function scoreRows(st, extras = extrasName()) {
    const bonus = coverageBonusFor(st);
    const turnBonus = fullCoverTurnBonus(st);
    const penalty = shortfallPenalty(st.locked.length);
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    const perkPts = st.perkPoints || 0;
    const rows = [
      { label: 'words', value: st.score - perkPts, pop: 'words' },
      { label: 'tiles', value: bonus, cls: bonus ? 'pos' : '', pop: 'tiles' },
    ];
    if (st.perk && (perkPts || (st.perk.log || []).length)) rows.splice(1, 0, { label: extras, value: perkPts, cls: 'pos perk', pop: 'perks' }); // a challenge's or a daily grid's twist pays like a card
    if (turnBonus) rows.push({ label: 'turns', value: turnBonus, cls: 'pos', pop: 'turns' });
    if (penalty) rows.push({ label: `${plural(COVERAGE_TARGET - st.locked.length, 'tile')} short`, value: -penalty, signed: true, cls: 'neg' });
    return rows;
  }

  /** The level goal is reached mid-board: play stops and the sheet offers the next level (the game stays saved until then). */
  function showPassed() {
    const g = w.game;
    const st = g.state;
    const sheet = $('#w-result');
    if (!sheet.hidden && sheet.dataset.state === 'passed') return;
    const total = finalScore(st);
    const left = Math.max(0, turnLimit(st) - st.turns);
    const gold = perkRun() ? ` • +${g.perks.gained} gold` : '';
    const rr = relics();
    const bank = rr && rr.kept.includes('time-bank') && rr.bank > 0 ? ` • ${rr.bank} turn${rr.bank === 1 ? '' : 's'} banked` : '';
    w.share = sharePayload(g, total);
    showResult({
      state: 'passed',
      title: `Level ${g.level} passed!`,
      line: `${g.netPass ? `Safety Net: ${total} of ${g.goal} counts as a pass` : `Goal ${g.goal} reached`}${left > 0 ? ` • ${left} turn${left === 1 ? '' : 's'} to spare` : ''}${gold}${bank}`,
      rows: scoreRows(st),
      total,
      board: st,
      next: true,
      again: false,
      replay: false,
    });
    if (rr) renderOffer(); // two relics to choose from, before Next level
    $('#w-found-wrap').hidden = true; // the word list would push the board under the sheet
  }

  // ---- Relics: the offer after a pass, and the sheet of relics kept -----------------------------------
  /** A relic as a card: its kind, name, the level it enters the pool, its text, and a status (or a button) at the right. */
  function relicCardHtml(r, status, button = '') {
    return `<span class="mk-fam">${KINDS[r.kind]}</span><span class="mk-name">${r.name}</span><span class="mk-cost relic-from">${r.from > 1 ? `Level ${r.from}+` : ''}</span><p class="mk-text">${relicText(r, w.game ? w.game.size : 5)}</p><div class="mk-act"><span class="mk-why">${status}</span>${button}</div>`;
  }

  /** The two relics offered for the level just passed (made once, so a reload shows the same two); a tap keeps one and the other is gone. */
  function renderOffer() {
    const box = $('#w-offer');
    const g = w.game;
    const rr = relics();
    const sheet = $('#w-result');
    if (!rr || !g || w.over || sheet.dataset.state !== 'passed') {
      box.hidden = true;
      sheet.classList.remove('offer-up');
      syncNextButton();
      return;
    }
    const before = JSON.stringify(rr.offer);
    const offer = ensureOffer(rr, g.level);
    if (JSON.stringify(rr.offer) !== before) persist();
    box.hidden = !offer.ids.length;
    sheet.classList.toggle('offer-up', !box.hidden); // with relics to choose the card is a bottom sheet like the others, not a floating card
    box.innerHTML = '';
    if (!box.hidden) {
      const h = document.createElement('h3');
      h.className = 'offer-title';
      h.textContent = offer.picked ? `${relicName(offer.picked)} joins your relics` : offer.ids.length > 1 ? 'Choose a relic to keep' : 'One relic left to take';
      box.appendChild(h);
      const row = document.createElement('div');
      row.className = 'offer-cards';
      for (const id of offer.ids) {
        const r = RELIC_BY_ID[id];
        const el = document.createElement('button');
        el.type = 'button';
        el.className = `mk-card relic-card offer-card${offer.picked === id ? ' chosen' : offer.picked ? ' passed' : ''}`;
        el.innerHTML = relicCardHtml(r, offer.picked === id ? 'Kept' : offer.picked ? 'Not taken' : 'Tap to keep');
        el.setAttribute('aria-label', `${r.name}: ${relicText(r, g.size)}${offer.picked === id ? ', kept' : offer.picked ? ', not taken' : ''}`);
        el.addEventListener('click', () => {
          if (w.game !== g || offer.picked === id) return;
          if (offer.picked) unpickRelic(rr); // a change of mind before Next level: the other relic instead
          try {
            pickRelic(rr, id);
          } catch (e) {
            return say(e.message, 'bad');
          }
          persist();
          play('lock');
          renderHud();
          renderOffer();
          return undefined;
        });
        row.appendChild(el);
      }
      box.appendChild(row);
    }
    syncNextButton();
    fitBoardAbove(); // with the offer shown the sheet lies over the board instead of shrinking it
  }

  /** Next level waits for the relic pick. */
  function syncNextButton() {
    const b = $('#w-next');
    const pending = offerPending() && !w.over;
    b.disabled = pending;
    b.textContent = pending ? 'Choose a relic first' : 'Next level';
  }

  function openRelics() {
    const rr = relics();
    if (!rr) return;
    closeMenu();
    cancelGesture();
    renderRelics();
    openSheet($('#w-relics'));
  }

  /** The relics kept, by kind: the actives with Use (dimmed with the reason when the board or the level refuses), the placed ones with where they landed, the passives as on. */
  function renderRelics() {
    const rr = relics();
    const g = w.game;
    if (!rr || !g) return;
    $('#w-relics-count').innerHTML = `<i class="relic-glyph">✦</i> ${rr.kept.length}`;
    $('#w-relics-sub').textContent = `Level ${g.level} • goal ${g.goal} • actives are free, once per level`;
    const list = $('#w-relics-cards');
    list.innerHTML = '';
    if (!rr.kept.length) {
      const p = document.createElement('p');
      p.className = 'mk-empty';
      p.textContent = 'No relics yet: beat this level and choose one of two.';
      list.appendChild(p);
      return;
    }
    const kept = rr.kept.map((id) => RELIC_BY_ID[id]).filter(Boolean).sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || rr.kept.indexOf(a.id) - rr.kept.indexOf(b.id));
    for (const r of kept) {
      const el = document.createElement('div');
      let status = '';
      let button = '';
      let used = false;
      if (r.kind === 'active') {
        const why = cardBlock(r.id);
        used = why === 'Used this level';
        status = used ? 'Used this level' : why;
        button = `<button type="button" class="btn btn-primary btn-small mk-use" aria-label="Use ${r.name}" ${why ? 'disabled' : ''}>Use</button>`;
      } else if (r.kind === 'placed') status = placementText(r.id, g.state);
      else if (r.id === 'safety-net') status = rr.netUsed ? 'Spent' : 'Ready';
      else if (r.id === 'time-bank') status = rr.banked > 0 ? `+${rr.banked} turn${rr.banked === 1 ? '' : 's'} this level` : 'On';
      else status = 'On';
      el.className = `mk-card relic-card${used ? ' used' : ''}`;
      el.innerHTML = relicCardHtml(r, status, button);
      const use = el.querySelector('.mk-use');
      if (use) use.addEventListener('click', () => useRelic(r.id));
      list.appendChild(el);
    }
  }

  /** Use an active relic: the sheet closes and the relic plays like its card, free of turns. */
  function useRelic(id) {
    if (w.preview) return ctx.showToast('Lock in the choice on the board first');
    const block = cardBlock(id);
    if (block) return ctx.showToast(block);
    closeSheet($('#w-relics'));
    playCard(id, { paid: 0 });
    return undefined;
  }

  /** Fill and open the result sheet. data: { state, title, line, rows, total, next, again, againText, replay }. */
  function showResult(data) {
    const sheet = $('#w-result');
    sheet.dataset.state = data.state || 'over';
    $('#w-result-title').textContent = data.title;
    const best = $('#w-result-best');
    best.innerHTML = '';
    if (data.badge) {
      // a challenge: the mark (passed or not, or a marathon's tier) and a few words, then any line under it
      const span = document.createElement('span');
      span.className = 'rs-line rs-badge';
      span.innerHTML = `<i class="medal ${data.badge.mark}${data.badge.won ? ' won' : ''}" aria-hidden="true"></i>`;
      span.appendChild(document.createTextNode(data.badge.text));
      best.appendChild(span);
    }
    if (data.line) String(data.line).split(' • ').forEach((part, i) => { // one part per line, each starting with a capital
      if (i) best.appendChild(Object.assign(document.createElement('span'), { className: 'sep', textContent: ' • ' }));
      best.appendChild(Object.assign(document.createElement('span'), { className: 'rs-line', textContent: part.charAt(0).toUpperCase() + part.slice(1) }));
    });
    $('#w-rs-headtotal').textContent = String(data.total);
    const tally = $('#w-tally');
    tally.innerHTML = '';
    tally.classList.toggle('handed', isLesson()); // the band under the tiles for the guided game's hand (placeResultHand)
    $('#w-result').classList.toggle('lesson', isLesson()); // its Play again and Home in one row
    closeTilePop();
    for (const r of data.rows) {
      const el = document.createElement(r.pop ? 'button' : 'div');
      el.className = `rs-tile${r.cls ? ` ${r.cls}` : ''}${r.value === 0 ? ' zero' : ''}`;
      el.innerHTML = `<b>${r.signed && r.value > 0 ? `+${r.value}` : r.value}</b><small>${r.label}</small>`;
      if (r.pop) {
        el.type = 'button';
        el.dataset.pop = r.pop; // the lesson's closing steps name a figure by its popup's kind
        const hint = r.pop === 'words' ? 'show the words and their points' : r.pop === 'perks' ? `show the ${extrasNoun()} points` : r.pop === 'turns' ? 'show how the spare turns pay' : 'show the tile bonus ladder';
        el.setAttribute('aria-label', `${r.label}: ${r.value}. Tap to ${hint}`); // the button's name would otherwise hide its figure
        el.addEventListener('click', () => {
          toggleTilePop(r.pop, el, data.board);
          lessonTapped('figure', r.pop); // the guided game: the figure the step asked for, pressed
        });
      }
      tally.appendChild(el);
    }
    const totalTile = document.createElement('div'); // the total as a tile in portrait; landscape shows it in the head instead
    totalTile.className = 'rs-tile total';
    totalTile.innerHTML = `<b>${data.total}</b><small>Total</small>`;
    tally.appendChild(totalTile);
    $('#w-next').hidden = !data.next;
    $('#w-next').disabled = false;
    $('#w-next').textContent = 'Next level';
    $('#w-offer').hidden = true; // showPassed fills it for a Relics run
    $('#w-result').classList.remove('offer-up');
    $('#w-again').hidden = !data.again;
    $('#w-again').textContent = data.againText || 'New board';
    $('#w-replay').hidden = !data.replay;
    $('#w-share').hidden = data.share === false;
    $('#w-result-lb').hidden = !data.lb;
    $('#w-replay').textContent = data.replayText || (data.lb ? 'Replay' : 'Replay board'); // four buttons share the row when the trophy is there
    w.resultDay = data.lb || null;
    w.resultTotal = data.total;
    syncGridBot();
    $('#screen-word').classList.add('sheet-up');
    openSheet(sheet);
    fitBoardAbove();
  }

  // ---- popups above the result tiles ----------------------------------------------------------------
  let tilePopAnchor = null;

  /** The words with their points (best first), the card points, how the spare turns pay, or the tile ladder with this board's row marked. */
  function tilePopHtml(kind, st) {
    if (kind === 'turns') {
      const left = Math.max(0, turnLimit(st) - st.turns);
      return `<div class="tp-row"><span>${FULL_COVER_TURN_BONUS} points per remaining turn</span></div><div class="tp-row"><span>${left} turn${left === 1 ? '' : 's'} × ${FULL_COVER_TURN_BONUS}</span><b>+${fullCoverTurnBonus(st)}</b></div>`;
    }
    if (kind === 'words') {
      if (!st.words.length) return '<div class="tp-empty">No words locked</div>';
      return st.words
        .slice()
        .sort((a, b) => b.score - a.score)
        .map((x) => `<div class="tp-row"><span>${x.word}${x.extras ? `<span class="tp-extra">${x.extras.map((e) => `+${e.pts} ${perkLabel(e.card)}`).join(' · ')}</span>` : ''}</span><b>${x.extras ? x.score - x.extras.reduce((a, e) => a + e.pts, 0) : x.score}</b></div>`)
        .join('');
    }
    if (kind === 'perks') {
      const lines = perkSummary(st);
      if (!lines.length) return `<div class="tp-empty">No ${extrasNoun()} points on this board</div>`;
      return lines.map((x) => `<div class="tp-row"><span>${x.label}</span><b>+${x.pts}</b></div>`).join('');
    }
    const ladder = COVERAGE_LADDER[st.size] || {};
    const steps = Object.keys(ladder).map(Number).sort((a, b) => a - b);
    const first = steps[0];
    const lift = st.perk && st.perk.headStart ? 1 : 0; // Head Start counts the ladder a tile early
    const mine = Math.min(st.board.length, st.locked.length + lift);
    const row = (label, bonus, me) => `<tr class="${me ? 'me' : ''}${bonus ? '' : ' zero'}"><td>${label}</td><td>${bonus}</td></tr>`;
    const note = lift ? `<div class="tp-row"><span>Head Start: ${st.locked.length} tiles count as ${mine}</span></div>` : '';
    const count = mine < first ? `<div class="tp-row"><span>${st.locked.length} of ${st.board.length} tiles locked</span></div>` : ''; // below the ladder no rung carries the count (the figure's label is its kind alone)
    return `${count}<table><tr><th>Tiles</th><th>Bonus</th></tr>${row(`≤ ${first - 1}`, 0, mine < first)}${steps.map((k) => row(`${k}${k === st.board.length ? ' (all)' : ''}`, ladder[k], mine === k)).join('')}</table>${note}`;
  }

  /** Open the popup directly above its tile, or close it if that tile's popup is already up. */
  function toggleTilePop(kind, anchor, st) {
    const pop = $('#w-tilepop');
    if (!pop.hidden && tilePopAnchor === anchor) {
      closeTilePop();
      return;
    }
    openPopAt(tilePopHtml(kind, st), anchor);
  }

  /** Show html in the popup, centred on an anchor element and kept on screen: above it, or under it (the HUD sits at the top of the screen). */
  function openPopAt(html, anchor, place = 'above') {
    const pop = $('#w-tilepop');
    pop.innerHTML = `<div class="tp-scroll">${html}</div>`; // the rows scroll inside, so the arrow outside the box is not clipped
    pop.hidden = false;
    tilePopAnchor = anchor;
    pop.classList.toggle('below', place === 'below');
    placePop();
    placeFingers(); // the hands wait while the popup is up
  }

  /** Fit the open popup to its anchor and the screen: on opening, and again whenever what it shows grows (a definition written in). */
  function placePop() {
    const pop = $('#w-tilepop');
    const anchor = tilePopAnchor;
    if (pop.hidden || !anchor) return;
    pop.style.left = '0px'; // measured from the screen's edge, so an earlier position cannot squeeze it narrower
    pop.style.top = '0px';
    const scroll = pop.querySelector('.tp-scroll');
    if (scroll) scroll.style.maxHeight = ''; // measured whole first
    const a = anchor.getBoundingClientRect();
    let p = pop.getBoundingClientRect();
    const below = pop.classList.contains('below');
    if (!below && scroll && p.height > a.top - 20) { // no room above its anchor (a result figure on a phone held sideways): the rows scroll inside and the box ends over the anchor instead of lying across it and the figures beside it
      const room = a.top - 20 - (p.height - scroll.getBoundingClientRect().height);
      if (room >= 60) {
        scroll.style.maxHeight = `${Math.floor(room)}px`;
        p = pop.getBoundingClientRect();
      }
    }
    // centred on its anchor, within the box the anchor sits in (the top container, a sheet); as wide as that box, centred on the box, so its edges line up with it
    const host = anchor.closest('.topcard, .sheet-body');
    const hb = host ? host.getBoundingClientRect() : { left: 0, right: window.innerWidth };
    const lo = Math.max(8, hb.left);
    const hi = Math.min(window.innerWidth - 8, hb.right);
    let left = p.width >= hi - lo - 1 ? (lo + hi) / 2 - p.width / 2 : Math.max(lo, Math.min(hi - p.width, a.left + a.width / 2 - p.width / 2));
    left = Math.max(8, Math.min(window.innerWidth - p.width - 8, left)); // and on the screen whatever the box
    const top = Math.max(8, below ? Math.min(window.innerHeight - p.height - 8, a.bottom + 12) : a.top - p.height - 12);
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
    pop.style.setProperty('--arrow-x', `${Math.round(Math.max(20, Math.min(p.width - 20, a.left + a.width / 2 - left)))}px`); // on the box, clear of its rounded corners, whatever is left of the anchor on the screen
    pop.classList.toggle('noarrow', below ? top < a.bottom : top + p.height > a.top); // pushed over its anchor: nothing for an arrow to point at
  }

  function closeTilePop() {
    const pop = $('#w-tilepop');
    const anchor = tilePopAnchor;
    if (anchor && anchor.isConnected && typeof anchor.focus === 'function' && pop.contains(document.activeElement)) anchor.focus({ preventScroll: true }); // the keyboard's place comes back to the chip that opened it
    pop.hidden = true;
    tilePopAnchor = null;
    placeFingers();
  }

  /**
   * Beside the board, the result card sits in the panel column under the word row; when there is no room
   * left there (a phone on its side) it takes the whole panel's place instead, so it shows whole.
   */
  function dockInPanel(body) {
    const col = $('.word-hud').getBoundingClientRect();
    const words = $('#w-locked').getBoundingClientRect();
    const bottom = window.innerHeight - 8;
    const coach = $('#w-coach');
    let top = words.bottom + 10 + (coach.classList.contains('docked') ? coach.getBoundingClientRect().height + 10 : 0); // a lesson's card moved under the board (dockCoach) still counts as the panel's, so the decision does not flip with it
    const whole = bottom - top < 300; // the card needs about 300px to show whole; short of that it takes the panel's place
    if (whole) top = col.top;
    Object.assign(body.style, { position: 'fixed', left: `${Math.round(col.left)}px`, width: `${Math.round(col.width)}px`, maxWidth: '', top: `${Math.round(top)}px`, maxHeight: `${Math.floor(bottom - top)}px` });
    return whole;
  }

  /**
   * With a relic offer up beside the board, the card takes the screen instead of the 300px panel (two relics and
   * the tally would not show in the panel without scrolling): the cards side by side, the foot in one row.
   */
  function spreadAcross(body) {
    const width = Math.min(window.innerWidth - 16, 820);
    Object.assign(body.style, { position: 'fixed', left: `${Math.round((window.innerWidth - width) / 2)}px`, width: `${width}px`, maxWidth: 'none', top: '8px', maxHeight: `${window.innerHeight - 16}px` });
  }

  function undock(body) {
    for (const k of ['position', 'left', 'width', 'maxWidth', 'top']) body.style[k] = '';
    $('#w-result').classList.remove('offer-wide');
    dockCoach(false);
  }

  /**
   * A lesson's card while the result card has taken the panel's place (a phone on its side): under the board, where the
   * strip was, so the closing steps' words and Prev stay in view; back in the panel otherwise.
   */
  function dockCoach(under) {
    const coach = $('#w-coach');
    const docked = !!under && !coach.hidden && isLesson();
    coach.classList.toggle('docked', docked);
    if (!docked) {
      for (const k of ['position', 'left', 'width', 'top', 'maxHeight']) coach.style[k] = '';
      return;
    }
    const framed = frameEl.classList.contains('on');
    const box = framed ? frameEl : boardEl;
    const col = wrapEl.getBoundingClientRect(); // the board's column, wider than the board: the words wrap less and the Prev / Next row keeps one line
    let b = box.getBoundingClientRect();
    Object.assign(coach.style, { position: 'fixed', left: `${Math.round(col.left)}px`, width: `${Math.round(col.width)}px`, top: `${Math.round(b.bottom + 10)}px`, maxHeight: '' });
    const need = coach.offsetHeight; // the card whole at that width
    const room = window.innerHeight - 8 - b.top - 10 - need; // for the board above it
    if (b.height > room) { // a short screen (740x360): the finished board gives up height so the card shows whole, down to the lesson's floor
      const extra = framed ? Math.max(0, frameEl.offsetHeight - boardEl.offsetHeight) : 0;
      const width = Math.max(LESSON_BOARD_PX, Math.floor(room) - extra);
      boardEl.style.maxWidth = framed ? '' : `${width}px`;
      frameEl.style.maxWidth = framed ? `${width + extra}px` : '';
      b = box.getBoundingClientRect();
      coach.style.top = `${Math.round(b.bottom + 10)}px`;
    }
    coach.style.maxHeight = `${Math.max(60, window.innerHeight - Math.round(b.bottom + 10) - 8)}px`;
  }

  /**
   * The board gives up height so the whole of it shows above the result sheet, down to MIN_BOARD_PX; past
   * that the sheet is capped instead and its middle scrolls, so the board never becomes unreadable.
   */
  function fitBoardAbove() {
    const sheet = $('#w-result');
    const body = sheet.querySelector('.sheet-body');
    const sideBySide = sideBySideLayout();
    frameEl.classList.toggle('on', frameWanted()); // the gutters go under the result sheet: their 60px would push the last row of tiles under it on a short phone
    const framed = frameEl.classList.contains('on'); // the arrow gutters are sized with the board
    if (sheet.hidden || sideBySide) { // beside its panel the board keeps its size and the card docks in the panel
      boardEl.style.maxWidth = '';
      frameEl.style.maxWidth = '';
      body.style.maxHeight = '';
      wrapEl.style.paddingTop = '';
      if (!sheet.hidden && sideBySide) {
        const wide = !$('#w-offer').hidden;
        sheet.classList.toggle('offer-wide', wide);
        if (wide) {
          spreadAcross(body);
          dockCoach(false);
        } else dockCoach(dockInPanel(body)); // a lesson's card goes under the board when the result card covers the panel
      } else undock(body);
      return;
    }
    undock(body);
    body.style.maxHeight = '';
    const top = wrapEl.getBoundingClientRect().top;
    const gap = 10;
    const inset = parseFloat(getComputedStyle(body).marginBottom) || 0; // the card floats above the bottom edge
    if (!$('#w-offer').hidden) { // a relic offer: the sheet lies over the frozen board whole, no scrolling, the board keeps its size
      boardEl.style.maxWidth = '';
      frameEl.style.maxWidth = '';
      wrapEl.style.paddingTop = '';
      body.style.maxHeight = `${Math.max(MIN_SHEET_PX, window.innerHeight - top - inset)}px`; // only a very short screen scrolls it
      return;
    }
    const extra = framed ? Math.max(0, frameEl.offsetHeight - boardEl.offsetHeight) : 0; // the gutters above and below the board (and beside it: the frame is square with it)
    const floor = isLesson() ? LESSON_BOARD_PX : MIN_BOARD_PX; // the lesson's card asks for its figures to be pressed: the finished board gives up more
    let room = window.innerHeight - body.getBoundingClientRect().height - inset - top - gap;
    if (room < floor + extra) {
      body.style.maxHeight = `${Math.max(MIN_SHEET_PX, window.innerHeight - top - floor - extra - gap - inset)}px`;
      room = window.innerHeight - body.getBoundingClientRect().height - inset - top - gap;
    }
    const width = Math.max(floor, Math.min(wrapEl.clientWidth, Math.floor(room)) - extra);
    boardEl.style.maxWidth = framed ? '' : `${width}px`;
    frameEl.style.maxWidth = framed ? `${width + extra}px` : '';
    // the board sits in the middle of the room left above the sheet instead of leaving a band under it
    wrapEl.style.paddingTop = room > width + extra ? `${Math.floor((room - width - extra) / 2)}px` : '';
  }

  /** The score as it stands, line by line, as the result card's tiles would show it: words, any card points, tiles, spare turns, any shortfall, the total. */
  function scorePopHtml(st) {
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    const perkPts = st.perkPoints || 0;
    const bonus = coverageBonusFor(st);
    const turnBonus = fullCoverTurnBonus(st);
    const penalty = shortfallPenalty(st.locked.length);
    const row = (label, value, cls = '') => `<div class="tp-row${cls ? ` ${cls}` : ''}"><span>${label}</span><b>${value}</b></div>`;
    let html = row(plural(st.words.length, 'word'), st.score - perkPts, 'plain');
    if (perkPts) html += row(isLesson() ? '×2 square' : extrasName(), `+${perkPts}`, 'perk'); // the lesson's line names the square its step explains
    html += row(plural(st.locked.length, 'tile'), bonus ? `+${bonus}` : 0, bonus ? '' : 'zero');
    if (turnBonus) html += row(plural(Math.max(0, turnLimit(st) - st.turns), 'turn'), `+${turnBonus}`);
    if (penalty) html += row(`${plural(COVERAGE_TARGET - st.locked.length, 'tile')} short`, `−${penalty}`, 'neg');
    return html + row('Total', finalScore(st), 'total');
  }

  // ---- a locked word's card: its tiles, its points, and its definition on request ------------------------
  const definitions = new Map(); // word → { meanings } or 'none', as looked up this page
  const DICT_API = 'https://api.dictionaryapi.dev/api/v2/entries/en/'; // the free dictionary API (a part of Wiktionary's entries)
  const WIKT_API = 'https://en.wiktionary.org/api/rest_v1/page/definition/'; // Wiktionary itself, for the words the first lacks (most of the word list's rare tier)
  const escapeText = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /**
   * The card: the word's tiles drawn as the grid draws them (the board's own markup and rules, so the look in play carries
   * over: locked, a wild as the letter it stands for, its square or sticker badge), the points line by line, the definition link.
   */
  function wordPopHtml(entry, st) {
    const cells = entry.cells || [];
    const pk = st.perk || null;
    const { rowOf, colOf } = gridOfState(st);
    // what the word was scored with, as lockWord recorded it; a word locked by an older build is read off the board as it is now
    const scored = typeof entry.letters === 'string' && entry.letters.length === cells.length ? [...entry.letters] : cells.map((c) => st.board[c]);
    const liveMark = (c) => {
      const sq = pk && pk.squares && pk.squares[c];
      const stick = pk && pk.stickers && pk.stickers[c];
      if (sq) return `×${sq}`;
      if (stick) return `+${stick}`;
      if (!!pk && pk.doubleWord !== null && pk.doubleWord !== undefined && Number(pk.doubleWord) === c) return 'W×2';
      if (!!pk && pk.tripleWord !== null && pk.tripleWord !== undefined && Number(pk.tripleWord) === c) return 'W×3';
      return '';
    };
    const tiles = cells.map((c, i) => {
      const wild = scored[i] === WILD;
      const letter = entry.word[i] || '';
      const mark = entry.marks ? entry.marks[c] || '' : liveMark(c);
      const badge = mark ? `<span class="pbadge ${mark.startsWith('×') ? `sq${mark.slice(1)}` : mark.startsWith('+') ? 'sticker' : 'dw'}" aria-hidden="true">${mark}</span>` : '';
      const bline = !!pk && !!pk.bonusLine && (pk.bonusLine.axis === 'row' ? rowOf(c) : colOf(c)) === pk.bonusLine.index;
      const locked = st.locked.includes(c); // as the grid shows it: a cell freed since (Unlock) is a plain tile again
      return `<span class="tile${locked ? ' locked' : ''}${wild ? ' wild' : ''}${bline ? ' bline' : ''}" role="img" aria-label="${wild ? `wild tile as ${letter}` : `${letter}, ${letterValue(letter)}`}"><span class="face letter${wild ? ' wild' : ''}"><span class="ch">${letter}</span><span class="val">${wild ? '★' : letterValue(letter)}</span></span>${badge}</span>`;
    }).join('');
    const extras = entry.extras || [];
    const bonus = LENGTH_BONUS[cells.length] || 0;
    const letters = entry.score - bonus - extrasTotal(extras); // what the letters themselves paid (a wild pays nothing)
    const row = (label, value, cls = '') => `<div class="tp-row${cls ? ` ${cls}` : ''}"><span>${label}</span><b>${value}</b></div>`;
    let html = `<div class="wp-tiles">${tiles}</div>`;
    html += row('Letters', letters, 'plain');
    if (bonus) html += row(`${cells.length}-letter bonus`, `+${bonus}`);
    for (const x of extras) html += row(perkLabel(x.card), `+${x.pts}`, 'perk');
    html += row('Total', entry.score, 'total');
    html += `<div class="wp-def" data-word="${escapeText(entry.word)}" tabindex="-1"><button type="button" class="wp-def-btn">Show definition</button></div>`; // folded on every open; a word looked up before comes back at once
    return html;
  }

  /** A locked word tapped on the words line: its card under the chip; a second tap closes it. */
  function showWordPop(chip, i) {
    if (!w.game) return;
    const entry = w.game.state.words[i];
    if (!entry) return;
    const pop = $('#w-tilepop');
    if (!pop.hidden && tilePopAnchor === chip) return closeTilePop();
    openPopAt(wordPopHtml(entry, w.game.state), chip, 'below');
    lessonTapped('word', i);
  }

  /** Show definition pressed: the word looked up (once a page), the first senses written into the card. */
  async function showDefinition(box) {
    const word = box.dataset.word;
    const hadFocus = box.contains(document.activeElement); // the link pressed from the keyboard: the focus stays on the card as the link goes
    box.innerHTML = '<span class="wp-def-note">Looking it up…</span>';
    if (hadFocus) box.focus({ preventScroll: true });
    placePop();
    let found = definitions.get(word);
    if (!found) {
      found = await lookUp(DICT_API, word, fromDictionaryApi);
      if (found === 'none') found = await lookUp(WIKT_API, word, fromWiktionary); // not in the first dictionary: Wiktionary has nearly every word on the list
      if (found !== 'error') definitions.set(word, found);
    }
    if (!box.isConnected) return; // the card closed meanwhile
    let html;
    try {
      html = definitionHtml(word, found);
    } catch {
      definitions.delete(word); // an entry the card cannot read is not kept
      html = definitionHtml(word, 'error');
    }
    box.innerHTML = html;
    placePop(); // taller now, maybe wider: kept on the screen
  }

  /** One dictionary asked for a word: its entry read by `parse` into { meanings }, 'none' when it has no page, 'error' when it could not be reached or read. */
  async function lookUp(api, word, parse) {
    try {
      const r = await fetch(`${api}${encodeURIComponent(word.toLowerCase())}`);
      if (r.status === 404) return 'none';
      if (!r.ok) return 'error';
      const meanings = parse(await r.json());
      return meanings.length ? { meanings } : 'none';
    } catch {
      return 'error';
    }
  }

  /** The free dictionary API's entries: a list of { meanings: [{ partOfSpeech, definitions: [{ definition }] }] }; only the shape the card reads is kept. */
  function fromDictionaryApi(data) {
    return Array.isArray(data) ? data.flatMap((d) => (d && Array.isArray(d.meanings) ? d.meanings : [])).filter((m) => m && typeof m === 'object' && Array.isArray(m.definitions)) : [];
  }

  /** Wiktionary's REST entry: { en: [{ partOfSpeech, definitions: [{ definition: html }] }] }; the English senses with their markup stripped (an inert parse: nothing loads or runs). */
  function fromWiktionary(data) {
    const en = data && Array.isArray(data.en) ? data.en : [];
    const text = (html) => {
      if (typeof html !== 'string') return '';
      return new DOMParser().parseFromString(html, 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
    };
    return en
      .filter((m) => m && typeof m === 'object' && Array.isArray(m.definitions))
      .map((m) => ({ partOfSpeech: typeof m.partOfSpeech === 'string' ? m.partOfSpeech.toLowerCase() : '', definitions: m.definitions.map((d) => ({ definition: text(d && d.definition) })).filter((d) => d.definition) }))
      .filter((m) => m.definitions.length);
  }

  /** The senses as the card shows them: up to three parts of speech, two definitions each; or why there are none. */
  function definitionHtml(word, found) {
    if (found === 'error') return '<span class="wp-def-note">The dictionary could not be reached</span><button type="button" class="wp-def-btn">Try again</button>';
    if (found === 'none' || !found || !found.meanings) return `<span class="wp-def-note">${escapeText(word)} is on the game's word list, but neither dictionary we look up has an entry for it</span>`;
    const parts = [];
    for (const m of found.meanings.slice(0, 3)) {
      const defs = (m.definitions || []).filter((d) => d && d.definition).slice(0, 2).map((d, n) => `<li><span class="wp-n" aria-hidden="true">${n + 1}.</span><span>${escapeText(d.definition)}</span></li>`).join('');
      if (defs) parts.push(`<p class="wp-pos">${escapeText(m.partOfSpeech || '')}</p><ol role="list">${defs}</ol>`); // numbered by the card: a browser's own markers hang outside the list, where the popup would clip them
    }
    return parts.join('') || `<span class="wp-def-note">${escapeText(word)} is on the game's word list, but neither dictionary we look up has an entry for it</span>`;
  }

  /** The score breakdown so far, in the result card's popup, under the score or the level bar that was tapped; a second tap closes it. */
  function showScorePop(anchor) {
    if (!w.game) return;
    const pop = $('#w-tilepop');
    if (!pop.hidden && tilePopAnchor === anchor) return closeTilePop();
    openPopAt(scorePopHtml(w.game.state), anchor, 'below');
    lessonTapped('score');
  }

  /** The letters a board started with: as recorded at its start, else dealt again from its seed (a save from before that record). */
  function startingBoard(g) {
    if (g.startBoard) return decodeBoard(g.startBoard) || g.state.board.slice();
    const ch = g.mode === 'challenge' ? CHALLENGE_BY_ID[g.challenge] : null;
    if (ch) return challengeState(ch, g.seed, g.drawSeed).board;
    return dealLetters(g.mode === 'daily' && g.daily ? dailySpec(g.daily).seed : g.seed, g.size).board;
  }

  /**
   * What the Share button sends: the starting grid, the score, the line under the name in the picture, and where the
   * link leads (the day of a daily grid, else the grid as a free game). `beat` is the score the link asks the reader
   * to beat: the score, when the reader will play the same game (a daily grid, or a plain Single Round board with no
   * cards and no practice); a challenge's twist, a hand of cards (a perk run, or the retry of its last board), practice's
   * undo, or a Multi Round level, which stops the moment its goal is reached, would make it a different game, so those
   * links carry no score and their preview is the site's own.
   */
  function sharePayload(g, total) {
    const ch = g.mode === 'challenge' ? CHALLENGE_BY_ID[g.challenge] : null;
    const sameGame = g.mode === 'daily' || (g.mode === 'free' && !g.practice && !g.perks && !g.retry && !g.ofDay); // a twisted daily's replay links to the day's grid, with no score to beat; a Free Play board's link carries its twist
    const dayKey = g.mode === 'daily' ? g.daily : g.ofDay; // the day of a daily grid, or of the daily a replay plays again
    const day = dayKey ? new Date(`${dayKey}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    const tw = g.twist && TWIST_BY_ID[g.twist] ? ` • ${TWIST_BY_ID[g.twist].name}` : '';
    const line = dayKey ? `Daily Grid • ${day}${tw}` : ch ? `${ch.name} challenge` : g.mode === 'levels' ? `${g.relics ? 'Relics • ' : ''}Level ${g.level} • ${g.size}×${g.size}${tw}` : `Free Play • ${g.size}×${g.size}${tw}`;
    return { score: total, beat: sameGame ? total : null, size: g.size, board: startingBoard(g), drawSeed: g.drawSeed, daily: g.mode === 'daily' && !g.replay ? g.daily : g.twist && g.ofDay ? g.ofDay : null, twist: !dayKey && g.twist ? g.twist : null, line }; // a twisted replay shares the day (its letters alone would not carry the twist); a Free Play board shares its twist
  }

  /** The look's colours for the share picture, read from the page so the card matches the look in use. */
  function shareColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (name) => cs.getPropertyValue(name).trim() || undefined;
    return { bg: v('--bg'), panel: v('--panel'), tray: v('--tray'), ink: v('--ink'), muted: v('--muted'), line: v('--line'), tile: v('--tile'), tileEdge: v('--tile-edge'), tileInk: v('--tile-ink'), tileVal: v('--tile-val'), wild: v('--wild'), wildEdge: v('--wild-edge'), accent: v('--accent') };
  }

  /**
   * Share: a picture of the starting grid with the score, and beside it the link that opens the same grid (a
   * daily grid by its day, anything else as a free game), where a press opens it; no line of text. The link carries
   * the score to beat, so its preview asks "Can you beat my N?" (functions/index.js writes that into the page's Open Graph
   * title; the page carries no Open Graph picture, so the link is a line under the picture, not a card). Without a
   * share sheet the picture and the link go to the clipboard, or the link alone.
   */
  async function copyShare() {
    const s = w.share;
    if (!s) return;
    const url = shareLink(location.href, { daily: s.daily, board: s.board, drawSeed: s.drawSeed, score: s.beat, twist: s.twist });
    let file = null;
    try {
      const blob = await renderShareCard({ board: s.board, size: s.size, score: s.score, line: s.line, host: location.host, colors: shareColors(), font: getComputedStyle(document.body).fontFamily });
      if (blob) file = new File([blob], 'gridlock.png', { type: 'image/png' });
    } catch {
      // the picture is a bonus
    }
    try {
      if (navigator.share) {
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], url }); // the link beside the picture, where a press opens it
        else await navigator.share({ url });
        return;
      }
      if (file && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': file, 'text/plain': new Blob([url], { type: 'text/plain' }) })]);
          ctx.showToast('Copied the picture and the link.');
          return;
        } catch {
          // a clipboard without pictures: the link alone
        }
      }
      await navigator.clipboard.writeText(url);
      ctx.showToast('Copied the link.');
    } catch (e) {
      if (e && e.name === 'AbortError') return; // the share sheet was closed
      ctx.showToast('Could not share; the result is in your history.');
    }
  }

  // ---------------------------------------------------------------------------
  // Events

  boardEl.addEventListener('pointerdown', onPointerDown);
  boardEl.addEventListener('pointermove', onPointerMove);
  boardEl.addEventListener('pointerup', onPointerUp);
  boardEl.addEventListener('pointercancel', onPointerCancel);
  boardEl.addEventListener('contextmenu', (e) => e.preventDefault());
  // iOS Safari and Android Chrome start a text selection or callout on a long press unless the touch
  // itself is cancelled; pointer events still arrive, and taps are handled in pointerup, so nothing is lost
  boardEl.addEventListener('touchstart', (e) => {
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  boardEl.addEventListener('selectstart', (e) => e.preventDefault());
  $('#screen-word').addEventListener('contextmenu', (e) => e.preventDefault());
  // a release that lands outside the board (the menu backdrop, the edge of the screen) still ends the gesture
  window.addEventListener('pointerup', (e) => {
    if ((w.gesture && e.pointerId === w.gesture.id) || (w.lineFocus && w.lineFocus.pointers.has(e.pointerId))) onPointerUp(e);
  });
  window.addEventListener('pointercancel', (e) => {
    if ((w.gesture && e.pointerId === w.gesture.id) || (w.lineFocus && w.lineFocus.pointers.has(e.pointerId))) onPointerCancel(e);
  });
  boardEl.addEventListener('click', (e) => {
    // keyboard activation only: pointer taps are handled in pointerup
    if (performance.now() - w.pointerTs < 600) return;
    if (!$('#w-tilemenu').hidden) return;
    const tile = e.target.closest('.tile');
    if (tile) onTileTap(Number(tile.dataset.cell));
  });
  boardEl.addEventListener('keydown', (e) => {
    // keyboard: Enter/Space taps (native click); M or the context-menu key opens the tile menu
    const tile = e.target.closest('.tile');
    if (!tile) return;
    if (e.key === 'm' || e.key === 'M' || e.key === 'ContextMenu') {
      e.preventDefault();
      if (!w.gesture) openMenu(Number(tile.dataset.cell));
    }
  });
  $('#w-menu-backdrop').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    closeMenu();
  });
  for (const b of document.querySelectorAll('#w-tilemenu .tm-btn')) b.addEventListener('click', () => onMenuAction(b.dataset.act));
  frameEl.addEventListener('click', (e) => {
    const b = e.target.closest('.arrow');
    if (b && frameEl.classList.contains('on')) onArrow(b.dataset.axis, Number(b.dataset.index), Number(b.dataset.dir));
  });
  $('#w-dpad').addEventListener('click', (e) => {
    const b = e.target.closest('.dp');
    if (b && !b.disabled) onPad(b.dataset.axis, Number(b.dataset.dir));
  });
  document.addEventListener('keydown', (e) => {
    if ($('#screen-word').hidden) return;
    if (e.key === 'Tab' && !$('#w-twist').hidden) { // the intro sheet holds the focus: its close and its Play
      trapTab(e, $('#w-twist'));
      return;
    }
    if (e.key !== 'Escape') return;
    if (!$('#w-tilepop').hidden) closeTilePop();
    else if (!$('#w-carddialog').hidden) closeCardDialog();
    else if (!$('#w-twist').hidden) closeTwistDialog();
    else if (w.preview) cancelPreview();
    else if (w.perk) cancelPerk();
    else if (!$('#w-tilemenu').hidden) closeMenu();
    else if (w.first !== null || w.pending) {
      w.first = null;
      w.pending = null;
      renderBoard();
      renderStrip();
    }
  });
  $('#w-goalbar').addEventListener('click', (e) => {
    if (e.target.closest('#w-advance')) return;
    showScorePop($('#w-goalbar'));
  });
  $('#w-advance').addEventListener('click', advanceEarly);
  $('#w-score-item').addEventListener('click', () => showScorePop($('#w-score-item')));
  $('#w-locked').addEventListener('click', (e) => {
    const chip = e.target.closest('.lw[data-i]');
    if (chip) showWordPop(chip, Number(chip.dataset.i));
  });
  $('#w-tilepop').addEventListener('click', (e) => {
    const btn = e.target.closest('.wp-def-btn');
    if (btn) showDefinition(btn.closest('.wp-def'));
  });
  $('#w-bag-btn').addEventListener('click', () => {
    w.showBag = !w.showBag;
    if (w.game && !w.over) { // the choice is the board's: a resume under D keeps the list as it was left
      w.game.bagOff = !w.showBag;
      persist();
    }
    renderHud();
    renderBag();
  });
  $('#w-undo').addEventListener('click', undo);
  $('#w-share').addEventListener('click', copyShare);
  $('#w-coach-prev').addEventListener('click', lessonBack); // the step before, the board as it was then
  $('#w-coach-next').addEventListener('click', () => { // a page that only explains: on to the next step
    const step = lessonStep();
    if (!step || step.kind !== 'note' || w.animating || w.game.lesson.step >= LESSON_STEPS.length - 1) return;
    lessonAdvance();
    play('tap');
    renderAll();
    const after = lessonStep(); // the focus follows: the new step's first tile, Next again on another note, else the card
    const target = after && after.kind === 'tap' ? stepAnchor(after) : after && after.kind !== 'note' && after.cells.length ? $(`#wboard .tile[data-cell="${after.cells[0]}"]`) : after && after.kind === 'note' ? $('#w-coach-next') : $('#w-coach');
    if (target) target.focus({ preventScroll: true });
  });
  $('#w-result-bot').addEventListener('click', () => {
    if (w.resultDay) openBotWalk(w.resultDay);
  });
  $('#w-result-lb').addEventListener('click', () => {
    if (w.resultDay && ctx.leaderboard) ctx.leaderboard.openDaily(w.resultDay); // over the result card; closing it returns there
  });
  $('#w-next').addEventListener('click', () => {
    if (offerPending() && !w.over) return say('Choose a relic first', 'bad');
    if (w.game && !w.over) advanceEarly(); // the goal was reached mid-board: score it and move on
    else startNextLevel(w.nextLevel || 1);
    return undefined;
  });
  $('#w-hand').addEventListener('click', () => (relics() ? openRelics() : openShop()));
  $('#w-relics-close').addEventListener('click', () => closeSheet($('#w-relics')));
  $('#w-relics').addEventListener('click', (e) => {
    if (e.target === $('#w-relics')) closeSheet($('#w-relics'));
  });
  $('#w-boggle').addEventListener('click', boggle);
  $('#w-shop-close').addEventListener('click', () => {
    closeCardDialog();
    closeSheet($('#w-shop'));
  });
  $('#w-shop').addEventListener('click', (e) => {
    if (e.target === $('#w-shop')) closeSheet($('#w-shop'));
  });
  w.shopSort = 'price';
  for (const r of document.querySelectorAll('input[name="shop-sort"]')) {
    r.addEventListener('change', () => {
      w.shopSort = document.querySelector('input[name="shop-sort"]:checked').value;
      w.shopGroup = null; // by type starts closed
      renderShop();
      $('#w-shop .sheet-scroll').scrollTop = 0;
    });
  }
  $('#w-carddialog-close').addEventListener('click', closeCardDialog);
  $('#w-twist-play').addEventListener('click', closeTwistDialog);
  $('#w-twist-close').addEventListener('click', closeTwistDialog);
  $('#w-twist').addEventListener('click', (e) => {
    if (e.target === $('#w-twist')) closeTwistDialog(); // a tap outside the sheet closes it, read
  });
  $('#w-carddialog').addEventListener('click', (e) => {
    if (e.target === $('#w-carddialog')) closeCardDialog();
  });
  $('#w-preview-prev').addEventListener('click', () => previewStep(-1));
  $('#w-preview-next').addEventListener('click', () => previewStep(1));
  $('#w-preview-extra').addEventListener('click', () => {
    if (w.preview && w.preview.extra) w.preview.extra.fn();
  });
  $('#w-preview-lock').addEventListener('click', lockPreview);
  $('#w-preview-cancel').addEventListener('click', cancelPreview);
  /** The card's place depends on the layout settling: place it now, next frame, and once more a moment later. */
  function refit() {
    closeTilePop();
    if ($('#w-result').hidden) return;
    fitBoardAbove();
    requestAnimationFrame(fitBoardAbove);
    clearTimeout(w.refitTimer);
    w.refitTimer = setTimeout(fitBoardAbove, 350);
  }
  window.addEventListener('resize', refit);
  window.addEventListener('resize', () => {
    if ($('#w-shop').hidden) return;
    closeCardDialog();
    renderShop();
  });
  window.addEventListener('orientationchange', refit);
  window.addEventListener('pageshow', refit);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refit();
  });
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (!$('#w-result').hidden) fitBoardAbove();
    });
    ro.observe($('.word-hud'));
    ro.observe($('#w-locked'));
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      const pop = $('#w-tilepop');
      if (pop.hidden || pop.contains(e.target) || (tilePopAnchor && tilePopAnchor.contains(e.target))) return;
      closeTilePop(); // a press anywhere else closes the popup and nothing more
    },
    true,
  );
  /** The twist of the next board after one played under Free Play: the same when it was picked, another at random under Random, none after a plain board or a daily grid's replay. */
  function nextTwist(g) {
    if (!g || !g.twist || g.mode === 'daily' || g.ofDay) return {};
    if (g.twistPick === 'random') return { twist: pickTwist(g.twist), twistPick: 'random' };
    return { twist: g.twist, twistPick: g.twistPick || 'fixed' };
  }
  $('#w-again').addEventListener('click', () => {
    const g = w.game;
    const size = g ? g.size : 5;
    const tw = nextTwist(g);
    if (g && g.mode === 'challenge') start(false, { mode: 'challenge', challenge: w.nextChallenge || g.challenge }); // under a marathon, the next challenge to beat
    else if (g && g.mode === 'tutorial') start(false, { mode: 'tutorial' }); // the lesson again, from the top
    else if (g && (g.mode === 'levels' || g.retry)) start(false, { mode: 'levels', level: 1, size }); // a run never carries a twist, whatever an older save had
    else start(false, { mode: 'free', size, ...tw });
  });
  $('#w-replay').addEventListener('click', () => {
    const b = w.lastBoard;
    if (b && b.challenge) {
      // after a challenge the button leads back to the list
      cancelGesture();
      closeTilePop();
      closeSheet($('#w-result'));
      if (w.over) w.game = null;
      return ctx.showChallenges();
    }
    if (b) start(false, { mode: 'free', seed: b.seed, drawSeed: b.drawSeed, size: b.size, board: b.startBoard ? decodeBoard(b.startBoard) : undefined, replay: true, retry: b.retry, practice: b.practice, twist: b.twist, twistDay: b.daily, twistPick: b.twistPick }); // under the conditions of the original: a daily's replay gets no undo or word list
  });
  $('#w-home').addEventListener('click', () => {
    cancelGesture();
    closeTilePop();
    closeSheet($('#w-result'));
    if (w.over) w.game = null; // a passed board waiting for Next level stays saved
    ctx.showHome();
  });
  /** The HUD's restart in a challenge: this run is given up for a fresh board of the same challenge; under a marathon the run counts as a try. */
  function restartChallenge() {
    const ch = challenge();
    if (!ch || w.over || w.animating) return;
    cancelGesture();
    closeMenu();
    cancelPerk();
    closePreview();
    closeCardDialog();
    closeTilePop();
    const st = marathonPlay(ctx.store.word, ch, null);
    ctx.store[gameSlot('challenge')] = null;
    ctx.saveStore(ctx.store);
    start(false, { mode: 'challenge', challenge: ch.id, note: st && st.counted ? 'The run given up counted as a try' : undefined }); // nothing is said for a plain restart
  }
  $('#w-restart').addEventListener('click', restartChallenge);
  $('#w-quit').addEventListener('click', () => {
    if (ctx.dismissOffer) ctx.dismissOffer(); // Home under the first game's offer (a screen reader's cursor can reach it): the offer goes, How to Play keeps the game
    cancelGesture();
    closeMenu();
    cancelPerk();
    closePreview();
    closeCardDialog();
    closeSheet($('#w-shop'));
    closeSheet($('#w-relics'));
    closeTilePop();
    closeSheet($('#w-result'));
    hideTwistDialog();
    flushFinish();
    ctx.showHome();
  });
  $('#w-help').addEventListener('click', () => {
    closeMenu();
    const g = w.game;
    ctx.openTutorial(g ? g.size : 5, g ? { slide: slideOption(), mode: g.mode, goal: g.goal, perks: !!(g.perks && !g.perks.retry), relics: !!g.relics, twist: g.twist || null, turns: turnLimit(g.state), freeMoves: !!(g.state.rules && g.state.rules.freeMoves) } : { slide: slideOption() }); // a retry keeps its shop but earns no gold
  });
  window.addEventListener('resize', positionMenu);
  window.addEventListener('resize', () => {
    if (isLesson() && w.game.lesson) renderCoach(); // the card's height is measured for the new width, the result card's hand re-placed
    placeFingers();
  });
  document.addEventListener('scroll', placeFingers, true); // the words row and the sheets scroll under the hands

  return { start, prefetch, state: w, render: renderAll, syncControls, gridBot, prefetchGridBot, openBotWalk, syncGridBot, settleSaved };
}
