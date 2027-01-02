// GridLock UI: screens, action modes, animations, solution replay, help, share, stats.

import {
  SIZE, idx, rowOf, colOf, BID_MIN, BID_MAX, ROUNDS_PER_GAME,
  evalGoal, bestRegionCells, describeGoal, describeAction, decodeAction, applyBoardAction, deal,
} from './engine.js';
import { ANIM_MS, wait, neighbours, buildBoardSkeleton, tileIn, animateAction, clearTileEffects } from './board.js';
import { initWordMode } from './wordui.js';
import { parseShareLink } from './share.js';
import { randomSeed } from './rng.js';
import { initTutorial } from './tutorial.js';
import { initLeaderboard, bestReachedBySize, seedReached } from './leaderboard.js';
import { dailyKey, shiftDay, dailyRecords, dailyTarget, dayPlayed, dayPossessive, archiveMonths, calendarWeeks, dayState, dailySpec, dailyTwist, TWISTS, TWIST_BY_ID, pickTwist } from './daily.js';
import { gameSlot } from './game.js';
import { CHALLENGES, CHALLENGE_BY_ID, GROUPS, challengeRecords, challengePassed, challengeFigures, passCount, marathonState, marathonBeaten, marathonPlay, startMarathon, endMarathon, settleMarathon, MARATHON, TIER_NAMES } from './challenges.js';
import { openSheet, closeSheet, trapTab } from './sheet.js';
import { setSoundEnabled, setSoundStyle, audioState } from './sound.js';
import { turnLimit } from './words.js';
import { CARDS, CARD_BY_ID, FAMILIES, cardText, cardCost } from './perks.js';
import { RELICS, KINDS, KIND_ORDER, relicText } from './relics.js';
import {
  loadStore, saveStore, newGame, currentRound, lockBid, playAction, giveUp, runningTotal, isGameOver, advanceRound,
  summarizeGame, shareLine, recordGame, findPuzzle, defaultStore,
} from './game.js';

const $ = (sel) => document.querySelector(sel);
/** The number game is hidden for now; flip this to bring it back on the home screen. */
const SHOW_NUMBER_GAME = false;
const REPLAY_STEP_MS = 900;

const ui = {
  bank: null,
  store: loadStore(),
  game: null,
  mode: 'slide',
  selected: null, // cell index for swap/nudge/draw
  highlightGoal: null, // 0 | 1 | null
  animating: false,
  replaying: false,
  bidDraft: 8,
  replayBoard: null, // board shown while the reference solution plays
};

// ---------------------------------------------------------------------------
// Boot

async function boot() {
  buildBoardSkeleton($('#board'), makeDiceFace);
  wireEvents();
  $('#opt-numerals').checked = !!ui.store.settings.numerals;
  $('#opt-practice').checked = !!ui.store.settings.practice;
  $('#opt-show-words').checked = !!ui.store.settings.showWords;
  $('#opt-mamacita').checked = !!ui.store.settings.mamacita;
  if ('perks' in ui.store.settings || 'relics' in ui.store.settings) {
    // from before Gold / Relics: the old Relics toggle becomes the run setting; the Base / Advanced choice is gone (every run earns now)
    if (ui.store.settings.relics) ui.store.settings.run = 'relics';
    delete ui.store.settings.perks;
    delete ui.store.settings.relics;
    saveStore(ui.store);
  }
  syncPracticeSub();
  $(ui.store.settings.run === 'relics' ? '#opt-run-relics' : '#opt-run-gold').checked = true;
  $(ui.store.settings.freeMode === 'levels' ? '#opt-mode-levels' : '#opt-mode-free').checked = true;
  syncPerksSeg();
  if (ui.store.settings.freeTwist && ui.store.settings.freeTwist !== 'random' && !TWIST_BY_ID[ui.store.settings.freeTwist]) ui.store.settings.freeTwist = null; // a twist no longer in the catalogue
  syncTwistSeg();
  $('#opt-sound').checked = ui.store.settings.sound !== false;
  setSoundEnabled(ui.store.settings.sound !== false);
  $('#opt-gridbot').checked = ui.store.settings.gridBot !== false;
  if (THEME_ALIASES[ui.store.settings.theme]) ui.store.settings.theme = THEME_ALIASES[ui.store.settings.theme]; // a look renamed or replaced since the save
  applyTheme(ui.store.settings.theme);
  $('#opt-theme').value = THEMES.includes(ui.store.settings.theme) ? ui.store.settings.theme : 'system';
  $('#opt-theme').addEventListener('change', (e) => {
    ui.store.settings.theme = THEMES.includes(e.target.value) ? e.target.value : 'system';
    applyTheme(ui.store.settings.theme);
    saveStore(ui.store);
  });
  // Controls: how a line slides (Default flick; A arrow buttons round the board; B a tapped tile's arrows; C arrows at the right and the foot; D a tapped tile's line by the four-way pad; one step a press) and the hold menu's look (Default words; A, B and C tiles)
  $('#opt-slide').value = slideSetting();
  $('#opt-menu').value = menuSetting();
  syncControlNotes();
  $('#opt-slide').addEventListener('change', (e) => {
    ui.store.settings.slide = Object.hasOwn(SLIDE_NOTES, e.target.value) ? e.target.value : 'flick';
    saveStore(ui.store);
    syncControlNotes();
    if (ui.word) ui.word.syncControls();
  });
  $('#opt-menu').addEventListener('change', (e) => {
    ui.store.settings.tileMenu = Object.hasOwn(MENU_NOTES, e.target.value) ? e.target.value : 'words';
    saveStore(ui.store);
    syncControlNotes();
    if (ui.word) ui.word.syncControls();
  });
  $('#opt-size-6').checked = ui.store.settings.boardSize === 6;
  $('#opt-size-5').checked = ui.store.settings.boardSize !== 6;
  for (const r of document.querySelectorAll('input[name="opt-size"]')) {
    r.addEventListener('change', () => {
      ui.store.settings.boardSize = Number(document.querySelector('input[name="opt-size"]:checked').value);
      saveStore(ui.store);
      if (!ui.store.wordGame && ui.word && !relicsOn()) ui.word.prefetch(1, boardSize()); // level 1's board is chosen while the player decides
    });
  }
  $('#opt-sound').addEventListener('change', (e) => {
    ui.store.settings.sound = e.target.checked;
    setSoundEnabled(e.target.checked);
    saveStore(ui.store);
  });
  $('#opt-gridbot').addEventListener('change', (e) => {
    ui.store.settings.gridBot = e.target.checked;
    saveStore(ui.store);
    if (ui.word) ui.word.syncGridBot(); // a result card up shows or drops its line
  });
  $('#opt-practice').addEventListener('change', (e) => {
    ui.store.settings.practice = e.target.checked;
    if (e.target.checked && ui.store.wordGame && !ui.store.wordGame.practice && !ui.store.wordGame.practiceFixed && ui.store.wordGame.mode !== 'daily' && ui.store.wordGame.mode !== 'challenge') {
      ui.store.wordGame.practice = true; // the board in progress becomes practice, for good
      showHome(); // its button says so
    }
    syncPracticeSub();
    saveStore(ui.store);
  });
  $('#opt-show-words').addEventListener('change', (e) => {
    ui.store.settings.showWords = e.target.checked; // practice mode's word list; nothing else changes
    saveStore(ui.store);
  });
  $('#opt-mamacita').addEventListener('change', (e) => {
    ui.store.settings.mamacita = e.target.checked; // practice mode's house rules: words on locked tiles, and Boggle
    saveStore(ui.store);
  });
  // Free Play: the mode, then Base / Twists under Single Round or Gold / Relics under Multi Round; new runs only, a run in progress keeps its kind
  for (const r of document.querySelectorAll('input[name="opt-mode"]')) {
    r.addEventListener('change', () => {
      ui.store.settings.freeMode = document.querySelector('input[name="opt-mode"]:checked').value;
      saveStore(ui.store);
      syncPerksSeg();
    });
  }
  for (const r of document.querySelectorAll('input[name="opt-run"]')) {
    r.addEventListener('change', () => {
      ui.store.settings.run = document.querySelector('input[name="opt-run"]:checked').value === 'relics' ? 'relics' : 'gold';
      saveStore(ui.store);
    });
  }
  // Twists: Base, or one twist on every board (picked in the popup, or Random); closed without a choice, the switch goes back to Base
  for (const r of document.querySelectorAll('input[name="opt-twist"]')) {
    r.addEventListener('change', () => {
      if (r.value === 'twist') openFreeTwistPicker();
      else {
        ui.store.settings.freeTwist = null;
        saveStore(ui.store);
        syncTwistSeg();
      }
    });
  }
  $('#opt-twist-pick').addEventListener('click', () => {
    if ($('#opt-twist-on').checked) setTimeout(openFreeTwistPicker, 0); // chosen already: the label opens the picker again, once the label has given its radio the focus (a change of radio opens it on its own)
  });
  $('#twistpick-close').addEventListener('click', closeTwistPicker);
  $('#twistpick').addEventListener('click', (e) => {
    if (e.target === $('#twistpick')) closeTwistPicker();
  });
  // the rules list every perk card from the catalogue, so the two never drift apart
  const perkList = () => { $('#help-perk-cards').innerHTML = CARDS.map((c) => `<li><b>${escapeHtml(c.name)}</b> <span class="perk-cost">◆ ${cardCost(c, boardSize())}</span> · <small>${escapeHtml(FAMILIES[c.family])}</small><br>${escapeHtml(cardText(c, boardSize()))}</li>`).join(''); };
  perkList();
  // the relics by kind, with the level each enters the pool (a few texts name the board size, so the list follows it too)
  const relicList = () => { $('#help-relics').innerHTML = KIND_ORDER.map((k) => `<li class="help-group">${escapeHtml(KINDS[k])}</li>` + RELICS.filter((r) => r.kind === k).map((r) => `<li><b>${escapeHtml(r.name)}</b>${r.from > 1 ? ` <span class="relic-from">from level ${r.from}</span>` : ''}<br>${escapeHtml(relicText(r, boardSize()))}</li>`).join('')).join(''); };
  relicList();
  // the twists, each explained for the board size chosen
  const twistList = () => { $('#help-twists').innerHTML = TWISTS.map((t) => `<li><b>${escapeHtml(t.name)}</b> · ${escapeHtml(t.text(boardSize()))}</li>`).join(''); };
  twistList();
  for (const r of document.querySelectorAll('input[name="opt-size"]')) r.addEventListener('change', () => { perkList(); relicList(); twistList(); });
  $('#help-challenges').innerHTML = GROUPS.map((g) => `<li class="help-group">${g.name}</li>` + CHALLENGES.filter((c) => c.group === g.id).map((c) => `<li><b>${escapeHtml(c.name)}</b> · ${escapeHtml(c.tag)}${c.target != null ? ` <span class="perk-cost">Target: ${c.target}</span>` : ''}<br>${escapeHtml(c.text)}</li>`).join('')).join('');
  $('#help-marathon').textContent = marathonHelp();
  try {
    const res = await fetch('data/puzzles.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    ui.bank = await res.json();
  } catch (e) {
    showToast(`Could not load the puzzle bank (${e.message}).`, 6000);
    return;
  }
  // Drop a saved game whose puzzles no longer exist in this bank, or a saved challenge no longer in the catalogue.
  if (ui.store.currentGame && !ui.store.currentGame.rounds.every((r) => findPuzzle(ui.bank, r.puzzleId))) {
    ui.store.currentGame = null;
    saveStore(ui.store);
  }
  if (ui.store.wordGame && (ui.store.wordGame.mode === 'challenge' || ui.store.wordGame.mode === 'daily')) {
    // a save from the days of one slot for every kind of game: it moves to its kind's slot
    const g = ui.store.wordGame;
    ui.store.wordGame = null;
    if (!ui.store[gameSlot(g.mode)]) ui.store[gameSlot(g.mode)] = g;
    saveStore(ui.store);
  }
  if (ui.store.challengeGame && !CHALLENGE_BY_ID[ui.store.challengeGame.challenge]) {
    ui.store.challengeGame = null;
    saveStore(ui.store);
  }
  const settled = settleMarathon(ui.store.word); // a marathon whose last challenge left the catalogue is complete
  if (settled) {
    saveStore(ui.store);
    showToast(`Marathon complete: ${TIER_NAMES[settled.tier]} in ${settled.plays} ${settled.plays === 1 ? 'try' : 'tries'}`, 4500);
  }
  ui.tutorial = initTutorial();
  seedReached(ui.store.word); // the per-size top levels catch up with the history; the next save keeps it
  ui.leaderboard = initLeaderboard({
    store: ui.store, saveStore, showToast, boardSize, perksOn: () => false, levelBoards: false, replayDay, playDay: (day) => chooseMode('daily', day), dayPlayed: (day) => dayPlayed(dailyRecords(ui.store.word), day),
    gridBot: (day) => (ui.word ? ui.word.gridBot(day) : null), // GridBot's record for the day (computed when missing: the sheet is told when it lands)
    openBotWalk: (day) => ui.word && ui.word.openBotWalk(day),
  }); // Multi Round runs stay on the device: no level boards
  ui.word = initWordMode({ store: ui.store, saveStore, showScreen, showHome, showChallenges, showToast, openHelp, openTutorial: (size, opts) => ui.tutorial.open(size, opts), offerTutorial, dismissOffer, leaderboard: ui.leaderboard });
  showHome();
  // a link that names a grid (a shared board, a day's grid): read once, then the address is plain again
  const asked = parseShareLink(location.search, dailyKey());
  if (location.search) history.replaceState(null, '', location.pathname);
  if (asked) openShared(asked);
}

// ---------------------------------------------------------------------------
// Screens

function showScreen(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  window.scrollTo(0, 0);
}

/** Whether a new Multi Round would be a Relics run (Relics chosen, outside practice mode): its boards are dealt at random, so none is prepared ahead. */
function relicsOn() {
  const s = ui.store.settings;
  return s.run === 'relics' && !s.practice;
}

/** The third row of the Free Play sheet follows the mode: Base / Twists under Single Round, Gold / Relics under Multi Round (dimmed in practice mode, when a run plays plain; the note says so). */
function syncPerksSeg() {
  const single = document.querySelector('input[name="opt-mode"]:checked').value === 'free';
  const practice = !!ui.store.settings.practice;
  $('#opt-twist-seg').hidden = !single;
  $('#opt-run-seg').hidden = single;
  $('#opt-run-seg').classList.toggle('disabled', practice);
  for (const r of document.querySelectorAll('input[name="opt-run"]')) r.disabled = practice;
  $('#freeplay-perknote').hidden = single || !practice;
}

/** The Twists switch under Free Play: Base, or Twists with the sub-line naming the twist chosen (or Random) and inviting a change. */
function syncTwistSeg() {
  const pick = ui.store.settings.freeTwist || null;
  $(pick ? '#opt-twist-on' : '#opt-twist-base').checked = true;
  $('#opt-twist-sub').textContent = pick ? `${pick === 'random' ? 'Random' : TWIST_BY_ID[pick].name} · tap to change` : 'one twist on the board';
}

/** The twist picker over the Free Play sheet: Random, then the catalogue with each twist's rule for the board size chosen; the current choice marked. */
let picker = null; // the picker open now: what a choice and the closing do

/** The twist picker: `first` is the row above the twists ([id, name, tag]) and `chosen` the id outlined; `onChoose(id)` runs on a choice, then `onClose()` whenever the picker closes, chosen or not. */
function openTwistPicker({ title = 'Pick a twist', first, chosen = null, onChoose, onClose }) {
  const dlg = $('#twistpick');
  if (!dlg.hidden) return;
  const size = boardSize();
  picker = { onChoose, onClose };
  $('#twistpick-title').textContent = title;
  const row = ([id, name, tag]) => `<button type="button" class="tw-row${chosen === id ? ' chosen' : ''}" data-id="${id}" aria-pressed="${chosen === id}"><span class="tw-name">${escapeHtml(name)}</span>${tag ? `<span class="tw-tag">${escapeHtml(tag)}</span>` : ''}</button>`;
  const list = $('#twistpick-list');
  list.innerHTML = [first, ...TWISTS.map((t) => [t.id, t.name, t.tag(size, null)])].map(row).join('');
  for (const b of list.querySelectorAll('.tw-row')) b.addEventListener('click', () => {
    const p = picker;
    if (p && p.onChoose) p.onChoose(b.dataset.id);
    closeTwistPicker();
  });
  dlg.hidden = false;
  (list.querySelector('.tw-row.chosen') || list.querySelector('.tw-row')).focus();
}

/** The picker closed, with or without a choice: whoever opened it is told. */
function closeTwistPicker() {
  const dlg = $('#twistpick');
  if (dlg.hidden) return;
  dlg.hidden = true;
  const p = picker;
  picker = null;
  if (p && p.onClose) p.onClose();
}

/** The Free Play picker: Random, then the twists. A choice is saved as the Free Play setting; when the picker closes the switch follows the setting (back to Base when nothing was chosen) and takes the focus back. */
function openFreeTwistPicker() {
  openTwistPicker({
    first: ['random', 'Random', 'A different twist on every new board'],
    chosen: ui.store.settings.freeTwist || null,
    onChoose: (id) => {
      ui.store.settings.freeTwist = id === 'random' || TWIST_BY_ID[id] ? id : null;
      saveStore(ui.store);
    },
    onClose: () => {
      syncTwistSeg();
      if (!$('#freeplay').hidden) document.querySelector('input[name="opt-twist"]:checked').focus();
    },
  });
}

/** The Stats picker: All twists, then the twists; the choice filters the stats and is remembered for the next time Twist is chosen. */
function openStatsTwistPicker() {
  openTwistPicker({
    title: 'Which twist?',
    first: ['all', 'All twists', 'Every board played with a twist'],
    chosen: stats.twist === 'base' ? 'all' : stats.twist,
    onChoose: (id) => {
      stats.twist = TWIST_BY_ID[id] ? id : 'all';
      stats.lastTwist = stats.twist;
      renderStats();
    },
    onClose: () => {
      const r = $('#stats input[name="stats-twisted"][value="twist"]');
      if (r && !$('#stats').hidden) r.focus();
    },
  });
}

/** The twist a new Free Play board takes, from the Twists switch: the one chosen, or under Random one other than the last played; none under Base. */
function freeTwistOpts() {
  if (document.querySelector('input[name="opt-mode"]:checked').value !== 'free') return {}; // a Multi Round run has no twist: it has gold or relics
  const pick = ui.store.settings.freeTwist;
  if (pick === 'random') return { twist: pickTwist(ui.store.settings.lastFreeTwist || null), twistPick: 'random' };
  return pick && TWIST_BY_ID[pick] ? { twist: pick, twistPick: 'fixed' } : {};
}

/** Whether the saved game is a Single or Multi Round (the Free Play sheet continues it, or starts afresh over it without asking). */
function freePlaySaved() {
  const g = ui.store.wordGame;
  return !!(g && g.state && (g.mode === 'levels' || g.mode === 'free'));
}

/** The Free Play sheet: the switches as last set; with a Single or Multi Round in progress, a Continue beside Play (the home screen's button names the game). */
function openFreePlay() {
  const live = freePlaySaved();
  $('#btn-freeplay-continue').hidden = !live;
  $('#freeplay-foot').classList.toggle('two', live);
  syncPerksSeg();
  syncTwistSeg(); // the switch follows the setting (a reset clears it)
  openSheet($('#freeplay'));
}

/** The Free Play sheet closed, its twist picker with it. */
function closeFreePlay() {
  closeSheet($('#freeplay'));
  closeTwistPicker(); // after the sheet is gone, so the picker's close does not put the focus on a hidden radio
}

/** The word-list switch belongs to practice mode: shown only while practice mode is on. */
const SLIDE_NOTES = { flick: 'Flick a tile along its row or column', arrows: 'Arrow buttons round the board', tap: 'Tap a tile, then press its arrow', two: 'Arrows at the right and the foot of the board', hold: 'Hold a tile till it lights up to swap it or open its menu; move at once to slide', pad: 'Tap a tile, then the four-way pad' };
const MENU_NOTES = { words: 'Letters with the words', corner: 'Tiles, the arrow in the corner', beside: 'Tiles, the arrow beside the tile', inline: 'Tiles, the arrow beside the letter' };
/** The saved Slide controls / Tile menu choice, or the default for anything else (an unknown value, or a key inherited by every object). */
const slideSetting = () => (Object.hasOwn(SLIDE_NOTES, ui.store.settings.slide) ? ui.store.settings.slide : 'flick');
const menuSetting = () => (Object.hasOwn(MENU_NOTES, ui.store.settings.tileMenu) ? ui.store.settings.tileMenu : 'words');
function syncControlNotes() {
  $('#opt-slide-note').textContent = SLIDE_NOTES[$('#opt-slide').value] || '';
  $('#opt-menu-note').textContent = MENU_NOTES[$('#opt-menu').value] || '';
}

function syncPracticeSub() {
  const on = !!ui.store.settings.practice;
  $('#opt-show-words-row').hidden = !on;
  $('#opt-show-words').disabled = !on;
  $('#opt-mamacita-row').hidden = !on;
  $('#opt-mamacita').disabled = !on;
}

function showHome() {
  ui.game = null;
  if (ui.leaderboard) ui.leaderboard.prefetch(); // the boards the trophy button opens on, fetched ahead (at most once a minute)
  if (ui.word) ui.word.prefetchGridBot([dailyKey(), shiftDay(dailyKey(), -1)]); // and GridBot's lines for the played days among them, so its row is there at once
  $('#number-game-buttons').hidden = !SHOW_NUMBER_GAME;
  $('#opt-numerals-row').hidden = !SHOW_NUMBER_GAME;
  $('#btn-continue').hidden = !ui.store.currentGame;
  const s = ui.store;
  // each kind of game keeps its own slot, so a Single or Multi Round, a challenge and a daily grid can all be in
  // progress at once: every button with a game in progress is primary and says so under its name
  const saved = (slot) => (s[slot] && s[slot].state ? s[slot] : null);
  const fg = saved('wordGame');
  const cg = saved('challengeGame');
  const g = saved('dailyGame');
  const live = g ? 'daily' : null;
  $('#btn-daily').classList.toggle('btn-primary', !!g);
  $('#btn-challenges').classList.toggle('btn-primary', !!cg);
  $('#btn-freeplay').classList.toggle('btn-primary', !!fg);
  $('#freeplay-sub').textContent = fg ? `${MODE_NAMES[fg.mode]} • ${describeSaved(fg)}` : 'Multi Round or Single Round • 5×5 or 6×6'; // the home screen's lines all part with a bullet, as the Daily Grid line does
  const pc = passCount(s.word);
  const mar = marathonState(s.word);
  $('#challenges-sub').textContent = cg ? describeSaved(cg) : mar ? `Marathon • ${plural(marathonBeaten(mar), 'win')} • ${plural(mar.plays, 'try')}` : pc.passed ? `${pc.passed} of ${pc.of} passed` : `${pc.of} challenges • pass them all`;
  // the daily grid: today's until it is played (or given up), then yesterday's if that one was missed, then
  // it waits for tomorrow; a daily in progress (today's or yesterday's) carries on from the button
  const today = dailyKey();
  const yday = shiftDay(today, -1);
  const recs = dailyRecords(s.word);
  const target = dailyTarget(s.word, today);
  const inPlay = live === 'daily'; // a daily in progress, whatever its day, carries on from the button
  $('#btn-daily').disabled = false; // with today's and yesterday's done the button opens the archive
  let dailySub;
  if (inPlay) dailySub = `${g.daily === today ? '' : `${dayPossessive(g.daily)} grid • `}${describeSaved(g)}`;
  else if (dayPlayed(recs, today)) {
    const spec = target ? dailySpec(target) : null; // yesterday's grid still open: its twist (or the base game) and size
    const tw = spec && spec.twist ? dailyTwist(spec.key) : null;
    dailySub = `Today's Score: ${recs[today].score} points • ${spec ? `Yesterday: ${tw ? tw.name : 'Base Game'} • ${spec.size}×${spec.size}` : 'Archive'}`;
  }
  else {
    const spec = dailySpec(target || today); // the grid the button opens: its twist (or the base game) and its size
    const tw = spec.twist ? dailyTwist(spec.key) : null;
    dailySub = `${tw ? tw.name : 'Base Game'} • ${spec.size}×${spec.size}`;
  }
  $('#daily-sub').textContent = dailySub;
  showScreen('screen-home'); // the figures live on the Stats screen
  if (!fg && ui.word && !relicsOn()) ui.word.prefetch(1, boardSize()); // a new run's first board is chosen while the player is here (a Relics run deals at random)
}

const MODE_NAMES = { levels: 'Multi Round', free: 'Single Round', daily: 'Daily Grid', challenge: 'Challenge' };

// ---- the Daily Grid archive: a calendar of every day since the first grid --------------------------------
let archiveMonth = null; // 'YYYY-MM' on show

/** The Daily Grid button: the day on offer, the grid in progress, or (both today's and yesterday's done) the archive. */
function pressDaily() {
  const g = ui.store.dailyGame;
  if (g && g.state && g.mode === 'daily') return chooseMode('daily', g.daily);
  if (dailyTarget(ui.store.word)) return chooseMode('daily');
  openDailyArchive();
}

function openDailyArchive() {
  const months = archiveMonths();
  archiveMonth = months[months.length - 1];
  renderDailyArchive();
  openSheet($('#daily-archive'));
}

function renderDailyArchive() {
  const today = dailyKey();
  const months = archiveMonths(today);
  const i = months.indexOf(archiveMonth);
  const [y, m] = archiveMonth.split('-').map(Number);
  $('#archive-month').textContent = new Date(y, m - 1, 1, 12).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  $('#archive-prev').disabled = i <= 0;
  $('#archive-next').disabled = i < 0 || i >= months.length - 1;
  const recs = dailyRecords(ui.store.word);
  const g = ui.store.dailyGame;
  const live = g && g.state && g.mode === 'daily' ? g.daily : null;
  const grid = $('#archive-grid');
  grid.innerHTML = calendarWeeks(y, m).flat().map((key) => {
    if (!key) return '<span class="cal-day off"></span>';
    const state = dayState(recs, key, today, live);
    const day = Number(key.slice(-2));
    const r = recs[key];
    const sub = state === 'played' ? String(r.score) : state === 'open' ? 'play' : state === 'live' ? 'go on' : '';
    const tappable = state === 'open' || state === 'live' || state === 'played';
    const spec = state === 'future' || state === 'before' ? null : dailySpec(key); // the size and twist of a day that can be (or was) played
    const tw = spec && spec.twist ? dailyTwist(key) : null;
    const what = spec ? ` (${spec.size}×${spec.size}${tw ? `, ${tw.name}` : ''})` : '';
    const label = `${dayPossessive(key, today)} grid${what}: ${state === 'played' ? `${r.score} points` : state === 'open' ? 'open to play' : state === 'live' ? 'in progress' : state === 'future' ? 'not yet' : 'before the first grid'}`;
    const cls = `cal-day ${state}${key === today ? ' today' : ''}${tw ? ' twisted' : ''}`;
    const title = tw ? ` title="${spec.size}×${spec.size} · ${tw.name}"` : spec ? ` title="${spec.size}×${spec.size}"` : '';
    return tappable
      ? `<button type="button" class="${cls}" data-day="${key}" data-state="${state}" aria-label="${label}"${title}><b>${day}</b><small>${sub}</small></button>`
      : `<span class="${cls}" aria-label="${label}"${title}><b>${day}</b><small>${sub}</small></span>`;
  }).join('');
  ui.leaderboard.prefetchDays(Array.from(grid.querySelectorAll('button.cal-day[data-state="played"]'), (b) => b.dataset.day)); // their boards open at once from the calendar
  for (const b of grid.querySelectorAll('button.cal-day')) {
    b.addEventListener('click', () => {
      const day = b.dataset.day;
      if (b.dataset.state === 'played') return ui.leaderboard.openDaily(day); // that day's top ten, over the calendar
      closeSheet($('#daily-archive'));
      chooseMode('daily', day);
    });
  }
}

function stepArchive(dir) {
  const months = archiveMonths();
  const i = months.indexOf(archiveMonth) + dir;
  if (i < 0 || i >= months.length) return;
  archiveMonth = months[i];
  renderDailyArchive();
}

const CHALLENGES_INTRO = 'A twist on a fresh board every time: new letters, new draws, the same target. Reach it and the challenge is passed; play one as often as you like. No undo.';

/**
 * The Challenges page: the Marathon card, then every challenge by kind of twist, with its target and, outside a
 * marathon, the device's best, average, plays and share won (`challengeFigures`) and a mark for one passed; under a marathon, whether it is beaten (in how
 * many attempts, with what score; a beaten one cannot be played again) and the count at the top is the marathon's.
 */
function renderChallenges() {
  const word = ui.store.word;
  const recs = challengeRecords(word);
  const g = ui.store.challengeGame;
  const pc = passCount(word);
  const m = marathonState(word);
  const count = $('#ch-count');
  const wins = m ? marathonBeaten(m) : 0;
  count.textContent = `${m ? wins : pc.passed} / ${pc.of}`;
  count.title = m ? `${wins} of ${pc.of} beaten in this marathon` : `${pc.passed} of ${pc.of} passed`;
  count.setAttribute('aria-label', m ? 'Marathon wins' : 'Challenges passed');
  // under a marathon the page is the marathon's: its name at the top, its terms under it
  $('#screen-challenges h2').textContent = m ? 'Marathon' : 'Challenges';
  $('#screen-challenges .ch-intro').textContent = m ? `Beat every challenge in as few tries as you can: ${marathonTerms()}. A challenge run that ends or is given up counts as a try; one you have beaten is done for the run.` : CHALLENGES_INTRO;
  renderMarathonCard(m, word);
  const list = $('#ch-list');
  list.classList.toggle('marathon', !!m);
  const row = (c) => {
    const fig = challengeFigures(c, word); // best, plays, the average and the share won (the last two over the scores the record covers)
    const live = !!(g && g.state && g.mode === 'challenge' && g.challenge === c.id);
    const beaten = m ? m.beaten[c.id] !== undefined : challengePassed(c, recs);
    const attempts = m && m.attempts ? m.attempts[c.id] || 0 : 0;
    let meta;
    if (m) meta = live ? 'In progress' : beaten ? `Beaten in ${plural(attempts, 'try')} • scored ${m.beaten[c.id]}` : attempts ? `${plural(attempts, 'try')} so far` : '';
    else meta = live ? 'In progress' : fig ? [`Best ${fig.best}`, fig.avg != null ? `Avg ${fig.avg}` : '', plural(fig.plays, 'play'), fig.won != null ? `${fig.won}% won` : ''].filter(Boolean).map((part) => part.replace(/ /g, '\u00a0')).join(' •\u00a0') : 'Not played yet'; // each part holds together and a narrow screen wraps before a separator, which then leads the next line
    const locked = !!(m && beaten && !live); // beaten in this marathon: not played again until it ends
    const tag = locked ? 'div' : 'button';
    const aria = `${c.name}: ${c.tag}. Target ${c.target != null ? c.target : 'to come'}${meta ? `. ${meta}` : ''}${beaten ? (m ? '. Beaten' : '. Passed') : ''}`;
    return `<${tag}${locked ? ' aria-disabled="true"' : ' type="button"'} class="ch-row${live ? ' live' : ''}${beaten ? ' beaten' : ''}" data-id="${c.id}" aria-label="${escapeHtml(aria)}"><span class="ch-main"><span class="ch-name">${escapeHtml(c.name)}</span><span class="ch-tag">${escapeHtml(c.tag)}</span>${meta ? `<span class="ch-meta">${meta}</span>` : ''}</span><span class="ch-side" aria-hidden="true"><span class="ch-target"><small>Target</small><b>${c.target != null ? c.target : '–'}</b></span><span class="ch-done">✓</span></span></${tag}>`;
  };
  list.innerHTML = GROUPS.map((grp) => `<h3 class="ch-group">${grp.name}</h3>${CHALLENGES.filter((c) => c.group === grp.id).map(row).join('')}`).join('');
  for (const b of list.querySelectorAll('button.ch-row')) b.addEventListener('click', () => chooseMode('challenge', b.dataset.id));
}

const plural = (n, word) => `${n} ${n === 1 ? word : word === 'try' ? 'tries' : `${word}s`}`;

/** The marathon's terms in a line: the tiers by plays, and the ribbon beyond. */
function marathonTerms() {
  return `${MARATHON.tiers.map(([t, n], i) => `${TIER_NAMES[t]} within ${n}${i ? '' : ' tries'}`).join(', ')}, a Completed ribbon beyond`;
}

/** The rulebook's line on the Marathon, from the same figures the game uses. */
function marathonHelp() {
  return `Beat all ${CHALLENGES.length}: ${marathonTerms()}. A challenge run that ends or is given up counts as a try; one the marathon has beaten already does not.`;
}

/** The tracker under the marathon's figures: the tries along a line past the bronze count, the wins as the share of the challenges beaten within them, and a mark where each tier's count falls. */
function renderMarathonTrack(m) {
  const track = $('#ch-marathon-track');
  if (!m) {
    track.hidden = true;
    return;
  }
  const wins = marathonBeaten(m);
  const last = MARATHON.tiers[MARATHON.tiers.length - 1][1];
  const span = Math.max(last * 1.1, m.plays * 1.05); // the line runs a little past bronze, and past the tries once they go further
  const pct = (n) => `${Math.min(100, (n / span) * 100).toFixed(2)}%`;
  const triesPct = Math.min(100, (m.plays / span) * 100);
  const winsPct = triesPct * (CHALLENGES.length ? wins / CHALLENGES.length : 0); // the share of the challenges beaten, as a share of the tries bar
  track.hidden = false;
  track.innerHTML = `<div class="mar-fill attempts" style="width:${triesPct.toFixed(2)}%"></div><div class="mar-fill wins" style="width:${winsPct.toFixed(2)}%"></div>${MARATHON.tiers.map(([t, n]) => `<span class="mar-tick ${t}" style="left:${pct(n)}"><i>${TIER_NAMES[t]}</i><small>${n}</small></span>`).join('')}`;
  // from the bronze count on, and sooner if two neighbouring labels would touch, the labels keep the figures alone
  const ticks = Array.from(track.querySelectorAll('.mar-tick'));
  const width = track.getBoundingClientRect().width;
  const wide = (tick) => Math.max(...Array.from(tick.children, (c) => c.getBoundingClientRect().width)); // the name over the line or the figure under it, whichever is wider
  let tight = m.plays >= last;
  for (let i = 1; i < ticks.length; i++) {
    const gap = ((MARATHON.tiers[i][1] - MARATHON.tiers[i - 1][1]) / span) * (width || 320); // the page may not be laid out yet: a phone's card then
    const need = width ? (wide(ticks[i - 1]) + wide(ticks[i])) / 2 + 4 : 40;
    if (need > gap) tight = true;
  }
  track.classList.toggle('tight', tight);
  track.setAttribute('aria-label', `${plural(wins, 'win')} and ${plural(m.plays, 'try')}; ${marathonTerms()}`);
}

let marathonEndArmed = null; // the timer of an End press waiting for its second press

/** The card at the top of the Challenges page: the marathon in progress (and its End button), or a Start with the terms and the best so far. */
function renderMarathonCard(m, word) {
  const btn = $('#ch-marathon-btn');
  const text = $('#ch-marathon-text');
  $('#ch-marathon-label').hidden = !!m; // the page's title says it then
  if (m) {
    const beaten = marathonBeaten(m);
    text.textContent = `${plural(beaten, 'win')} • ${plural(m.plays, 'try')}`;
    btn.textContent = marathonEndArmed ? 'End it?' : 'End';
    btn.classList.remove('btn-primary');
    btn.setAttribute('aria-label', marathonEndArmed ? 'Press again to end the marathon' : 'End the marathon');
  } else {
    const best = word && word.marathons && word.marathons.best;
    const bronze = MARATHON.tiers[MARATHON.tiers.length - 1][1];
    text.textContent = `Race to beat all ${CHALLENGES.length} challenges! Can you finish within ${bronze} tries?${best ? ` Best so far: ${TIER_NAMES[best.tier]} in ${plural(best.plays, 'try')}.` : ''}`;
    btn.textContent = 'Start';
    btn.classList.add('btn-primary');
    btn.setAttribute('aria-label', 'Start a marathon');
  }
  renderMarathonTrack(m);
}

/** Start a marathon, or end the one in progress (two presses within a few seconds). */
function pressMarathon() {
  ui.store.word ||= { gamesPlayed: 0, best: null, history: [] };
  const word = ui.store.word;
  const m = marathonState(word);
  if (!m) {
    ui.store.challengeGame = null; // a challenge in progress from before the marathon is dropped, uncounted: the marathon starts clean
    startMarathon(word);
    saveStore(ui.store);
    renderChallenges();
    showToast(`Marathon started: beat all ${CHALLENGES.length} challenges in as few tries as you can`, 3500);
    return;
  }
  if (!marathonEndArmed) {
    marathonEndArmed = setTimeout(() => {
      marathonEndArmed = null;
      if (!$('#screen-challenges').hidden) renderChallenges();
    }, 3000);
    renderMarathonCard(m, word);
    return;
  }
  clearTimeout(marathonEndArmed);
  marathonEndArmed = null;
  endMarathon(word);
  saveStore(ui.store);
  renderChallenges();
  showToast('Marathon ended', 2500);
}

function showChallenges() {
  renderChallenges();
  showScreen('screen-challenges');
  renderMarathonTrack(marathonState(ui.store.word)); // measured now that the page is laid out
}

/** A saved challenge's name (the catalogue's, or the id for one no longer listed). */
function savedChallengeName(g) {
  const c = g && g.challenge ? CHALLENGE_BY_ID[g.challenge] : null;
  return c ? c.name : g && g.challenge ? String(g.challenge) : 'Challenge';
}

/** A saved game in a line: size, where it stands, the score, the gold, practice. */
function describeSaved(g) {
  const size = g.size || Math.round(Math.sqrt(g.state.board.length));
  const lim = turnLimit(g.state); // the engine's count: the size's, a challenge's own, plus any turns a card added
  const turn = Math.min((g.state.turns || 0) + 1, lim);
  const perks = g.perks && !g.perks.retry ? ` • ◆ ${g.perks.gold}` : g.relics ? ` • ✦ ${g.relics.kept.length} relic${g.relics.kept.length === 1 ? '' : 's'}` : '';
  const where = g.mode === 'levels' ? `Level ${g.level || 1} • ` : g.mode === 'challenge' ? `${savedChallengeName(g)} • ` : g.replay ? 'Replay • ' : '';
  const twist = g.mode !== 'daily' && g.twist && TWIST_BY_ID[g.twist] ? ` • ${TWIST_BY_ID[g.twist].name}` : ''; // a Free Play board's twist (a daily grid's is named with its day elsewhere)
  return `${size === 6 ? '6×6 • ' : ''}${where}turn ${turn} of ${lim} • ${g.state.score || 0} points${perks}${twist}${g.practice && g.mode !== 'daily' ? ' • practice' : ''}`; // parted with bullets, the home screen's separator
}

/** A day's grid played again, from its board in the archive: the same letters, draws and twist, counted for nothing (a Single or Multi Round in progress is asked about first, as for any new board). */
function replayDay(day) {
  closeSheet($('#daily-archive'));
  chooseMode('free', { replayDay: day });
}

/** Start a fresh game of a mode; the saved game, if any, is gone by now. The daily is today's grid, or yesterday's once today's is done; `beat` is a link's score to beat. */
function startMode(mode, id = null, beat = null) {
  ui.store[gameSlot(mode)] = null;
  if (mode === 'free' && id && id.replayDay) { // a day's grid again: dealt from the day's seeds, its twist laid where the day puts it
    const spec = dailySpec(id.replayDay);
    return ui.word.start(false, { mode: 'free', seed: spec.seed, drawSeed: spec.drawSeed, size: spec.size, replay: true, practice: false, twist: spec.twist || undefined, twistDay: id.replayDay }); // never practice, as the result card's replay of a daily
  }
  if (mode === 'free' && id && id.board) ui.word.start(false, { mode: 'free', board: id.board, drawSeed: id.drawSeed, size: id.size, shared: true, beat, twist: id.twist || undefined }); // a grid from a link, with the twist it was played under
  else if (mode === 'levels') ui.word.start(false, { mode: 'levels', level: 1, size: boardSize(), ...freeTwistOpts() });
  else if (mode === 'challenge') ui.word.start(false, { mode: 'challenge', challenge: id });
  else if (mode === 'daily') ui.word.start(false, { mode: 'daily', day: id || dailyTarget(ui.store.word) || dailyKey(), beat });
  else ui.word.start(false, { mode: 'free', size: boardSize(), ...freeTwistOpts() });
}

/** A link's request: a day's grid (played already: its leaderboard), or a grid as a free game; a bad link says so. */
function openShared(asked) {
  if (asked.error) return showToast(asked.error === 'day' ? 'That day\'s grid is not open' : asked.error === 'twist' ? 'That link names a twist this version does not know' : 'That link does not hold a grid', 3500);
  if (asked.daily) {
    if (dayPlayed(dailyRecords(ui.store.word), asked.daily)) {
      showToast(`You have played ${dayPossessive(asked.daily)} grid: here is its board`, 3500);
      return ui.leaderboard.openDaily(asked.daily);
    }
    return chooseMode('daily', asked.daily, asked.score);
  }
  return chooseMode('free', { board: asked.board, drawSeed: asked.drawSeed ?? randomSeed(), size: asked.size, twist: asked.twist || null }, asked.score);
}

/**
 * The saved game of a kind is given up for another of that kind. A daily grid given up is scored as it stands (the turns
 * left are passed): the day is played, its figure recorded and posted, and it cannot be started again. Returns the day
 * and score settled; null with nothing to announce (a daily untouched stays open to play, any other kind is dropped);
 * false when the daily could not be scored now (a board still being set up): its save is kept, nothing starts.
 */
async function giveUpSaved(mode) {
  const g = ui.store[gameSlot(mode)];
  if (g && g.mode === 'daily' && g.daily && g.state && ui.word) {
    const settled = await ui.word.settleSaved(mode);
    if (!settled) return false;
    return settled.score === null ? null : settled;
  }
  if (g && g.mode === 'daily' && g.daily && !dayPlayed(dailyRecords(ui.store.word), g.daily)) { // a save without a board to score (never from this build)
    ui.store.word ||= { gamesPlayed: 0, best: null, history: [] };
    ui.store.word.dailies ||= {};
    ui.store.word.dailies[g.daily] = { size: g.size, score: null, abandoned: true, at: new Date().toISOString() };
  }
  if (g && g.mode === 'challenge' && CHALLENGE_BY_ID[g.challenge] && ui.store.word) {
    marathonPlay(ui.store.word, CHALLENGE_BY_ID[g.challenge], null); // a run given up counts as a marathon play
  }
  ui.store[gameSlot(mode)] = null;
  saveStore(ui.store);
  return null;
}

let resumeChoice = null; // the mode (and challenge, or a link's score to beat) the player pressed while a game was saved

/**
 * A mode was chosen. Only a game of the same kind matters (a challenge and a Single Round can both be in
 * progress): with none saved the game starts; the daily grid in progress simply carries on when it is the
 * one asked for; otherwise a sheet offers to continue the saved game or to start the chosen one instead.
 */
function chooseMode(mode, id = null, beat = null) {
  const g = ui.store[gameSlot(mode)];
  if (mode === 'challenge') {
    const m = marathonState(ui.store.word);
    if (m && m.beaten[id] !== undefined) return showToast('Beaten in this marathon already', 2500);
  }
  if (!g || !g.state) return startMode(mode, id, beat);
  const wantDay = mode === 'daily' ? id || dailyTarget(ui.store.word) || dailyKey() : null;
  if (mode === 'daily' && g.mode === 'daily' && g.daily === wantDay) return ui.word.start(true, { mode, beat }); // the daily in progress is only ever continued (a link's score to beat comes along)
  const saved = g.mode === 'challenge' ? `${savedChallengeName(g)} challenge` : MODE_NAMES[g.mode] || 'Game';
  const dailySaved = g.mode === 'daily' && g.daily;
  resumeChoice = { mode, id, beat };
  $('#resume-title').textContent = `${saved} in progress`;
  // the day named as the home screen and the leaderboard name it; a daily given up is scored as it stands, the turns left passed
  const dayName = !dailySaved ? '' : dayPossessive(g.daily);
  $('#resume-detail').textContent = (dailySaved ? `${dayName} grid • ` : '') + describeSaved(g) + (dailySaved ? (g.state.turns ? '. Given up, it is scored as it stands: its turns left are passed.' : '. Nothing played yet, so it stays open to play later.') : '');
  $('#btn-resume-continue').textContent = `Continue ${saved}`;
  const chosen = mode === 'challenge' ? `the ${CHALLENGE_BY_ID[id] ? CHALLENGE_BY_ID[id].name : ''} challenge` : mode === 'daily' ? `${dayPossessive(wantDay)} grid` : mode === 'free' && id && id.replayDay ? `a replay of ${dayPossessive(id.replayDay)} grid` : MODE_NAMES[mode];
  const sameGame = mode === g.mode && (mode !== 'challenge' || g.challenge === id) && !(id && id.replayDay); // the game in progress itself: continue it, or start it over (a day's replay is another board, not the Single Round saved)
  $('#btn-resume-new').textContent = sameGame ? (mode === 'levels' ? 'Start a new run' : mode === 'daily' ? `Start ${dayPhrase(wantDay)} grid` : mode === 'challenge' ? 'Start over' : 'Start a new board') : `Start ${chosen} instead`;
  openSheet($('#resume'));
}

/** A day's possessive for mid-sentence: 'today's', 'yesterday's', 'Dec 20's'. */
const dayPhrase = (day) => {
  const who = dayPossessive(day);
  return /^(Today|Yesterday)/.test(who) ? who.toLowerCase() : who;
};

function closeResume() {
  closeSheet($('#resume'));
}

function startNewGame() {
  ui.game = newGame(ui.bank, ui.store);
  ui.store.currentGame = ui.game;
  saveStore(ui.store);
  showRound();
}

function continueGame() {
  ui.game = ui.store.currentGame;
  showRound();
}

function persist() {
  ui.store.currentGame = ui.game;
  saveStore(ui.store);
}

/** Light, dark, or follow the system (the default). */
const THEMES = ['system', 'light', 'dark', 'candy', 'neon', 'sky', 'chrome', 'ink'];
/** The looks with cues of their own (sound.js), each its own set. */
const SOUND_STYLES = { candy: 'candy', neon: 'neon', sky: 'sky', chrome: 'chrome', ink: 'ink' };
const THEME_FONTS = {
  candy: 'https://fonts.googleapis.com/css2?family=Fredoka:wght@400;600;700&display=swap',
  neon: 'https://fonts.googleapis.com/css2?family=Baloo+2:wght@500;700;800&display=swap',
  sky: 'https://fonts.googleapis.com/css2?family=Nunito:wght@500;700;800&display=swap',
  chrome: 'https://fonts.googleapis.com/css2?family=Exo+2:wght@400;600;700&display=swap',
  ink: 'https://fonts.googleapis.com/css2?family=Lora:wght@400;600;700&display=swap',
};
/** Names earlier builds saved for a look that was renamed or replaced. */
const THEME_ALIASES = { wild: 'candy', citrus: 'sky' };
function applyTheme(theme) {
  const root = document.documentElement;
  theme = THEME_ALIASES[theme] || theme;
  if (THEMES.includes(theme) && theme !== 'system') root.dataset.theme = theme;
  else delete root.dataset.theme;
  if (THEME_FONTS[theme] && !document.getElementById(`font-${theme}`)) {
    // a look's face comes from Google Fonts, fetched only when that look is chosen; without it the system font stands in
    const link = document.createElement('link');
    link.id = `font-${theme}`;
    link.rel = 'stylesheet';
    link.href = THEME_FONTS[theme];
    document.head.appendChild(link);
  }
  setSoundStyle(SOUND_STYLES[theme] || 'plain');
}

/** The board size chosen on the home screen (5 unless 6x6 is selected). */
function boardSize() {
  return ui.store.settings.boardSize === 6 ? 6 : 5;
}

function puzzleOf(round) {
  return findPuzzle(ui.bank, round.puzzleId);
}

// ---------------------------------------------------------------------------
// Round screen

function showRound() {
  const round = currentRound(ui.game);
  ui.selected = null;
  ui.highlightGoal = null;
  ui.replaying = false;
  ui.replayBoard = null;
  showScreen('screen-round');
  renderHud();
  renderGoals();
  renderBoard();
  renderBag();
  hideNudgePop();
  if (round.status === 'bid') {
    ui.bidDraft = 8;
    renderBid();
    $('#bid-panel').hidden = false;
    $('#action-panel').hidden = true;
    $('#result-panel').hidden = true;
    setBoardMode('inert');
  } else if (round.status === 'play') {
    $('#bid-panel').hidden = true;
    $('#action-panel').hidden = false;
    $('#result-panel').hidden = true;
    setMode(ui.mode || 'slide');
  } else {
    showResult();
  }
}

function renderHud() {
  const round = currentRound(ui.game);
  $('#hud-round').textContent = `${ui.game.index + 1} / ${ROUNDS_PER_GAME}`;
  const turns = round.state.turns;
  $('#hud-turn').textContent = round.bid === null ? `0 / –` : `${turns} / ${round.bid}`;
  $('#hud-score').textContent = String(runningTotal(ui.game));
}

function shownBoard() {
  return ui.replayBoard || currentRound(ui.game).state.board;
}

function renderGoals(board) {
  const round = currentRound(ui.game);
  const p = puzzleOf(round);
  const b = board || shownBoard();
  p.goals.forEach((g, i) => {
    const el = $(`#goal-${i}`);
    const holds = evalGoal(b, g);
    el.classList.toggle('holds', holds);
    el.classList.toggle('highlighted', ui.highlightGoal === i);
    el.querySelector('.goal-text').innerHTML = `${escapeHtml(describeGoal(g))} <small>${holds ? '· holds' : ''}</small>`;
    el.setAttribute('aria-pressed', ui.highlightGoal === i ? 'true' : 'false');
    el.setAttribute('aria-label', `${describeGoal(g)}, ${holds ? 'currently holds' : 'not yet'}`);
  });
}

function renderBid() {
  $('#bid-value').textContent = String(ui.bidDraft);
  $('#bid-minus').disabled = ui.bidDraft <= BID_MIN;
  $('#bid-plus').disabled = ui.bidDraft >= BID_MAX;
}

function tileEl(cell) {
  return tileIn($('#board'), cell);
}

function makeDiceFace() {
  const face = document.createElement('div');
  face.className = 'face';
  for (let k = 0; k < 9; k++) face.appendChild(Object.assign(document.createElement('span'), { className: 'pip' }));
  return face;
}

const applyDiceFace = (tile, value) => setFace(tile.firstElementChild, value);

function setFace(face, value) {
  face.dataset.v = String(value);
  face.classList.toggle('numeral', !!ui.store.settings.numerals);
  face.setAttribute('aria-label', String(value));
  if (ui.store.settings.numerals) {
    let n = face.querySelector('.num');
    if (!n) {
      n = document.createElement('span');
      n.className = 'num';
      face.appendChild(n);
    }
    n.textContent = String(value);
  } else {
    const n = face.querySelector('.num');
    if (n) n.remove();
  }
}

function renderBoard(board) {
  const round = currentRound(ui.game);
  const b = board || shownBoard();
  const p = puzzleOf(round);
  const regionCells = ui.highlightGoal === null ? null : new Set(bestRegionCells(b, p.goals[ui.highlightGoal]));
  for (let i = 0; i < b.length; i++) {
    const t = tileEl(i);
    setFace(t.firstElementChild, b[i]);
    clearTileEffects(t);
    t.classList.toggle('region', !!regionCells && regionCells.has(i));
    t.classList.toggle('selected', ui.selected === i);
    t.setAttribute('aria-label', `Row ${rowOf(i) + 1} column ${colOf(i) + 1}: ${b[i]}`);
  }
  renderTargets();
}

function renderTargets() {
  for (const t of document.querySelectorAll('#board .tile')) t.classList.remove('target');
  if (ui.mode === 'swap' && ui.selected !== null) {
    for (const n of neighbours(ui.selected)) tileEl(n).classList.add('target');
  }
}

function renderBag(bag) {
  const round = currentRound(ui.game);
  const counts = bag || round.state.bag;
  const el = $('#bag');
  el.innerHTML = '';
  counts.forEach((n, i) => {
    const chip = document.createElement('div');
    chip.className = `bag-chip${n === 0 ? ' empty' : ''}`;
    const face = document.createElement('div');
    face.className = 'face small';
    for (let k = 0; k < 9; k++) face.appendChild(Object.assign(document.createElement('span'), { className: 'pip' }));
    setFace(face, i + 1);
    const count = document.createElement('span');
    count.className = 'count';
    count.textContent = `×${n}`;
    chip.append(face, count);
    chip.setAttribute('aria-label', `${n} tile${n === 1 ? '' : 's'} of value ${i + 1} in the bag`);
    el.appendChild(chip);
  });
}

function setBoardMode(mode) {
  const board = $('#board');
  board.classList.toggle('mode-slide', mode === 'slide');
  for (const t of board.querySelectorAll('.tile')) t.classList.toggle('inert', mode === 'inert');
}

const MODE_HINTS = {
  slide: 'Tap an arrow to slide that row or column one step. The tile pushed off wraps around.',
  swap: 'Tap a tile, then one of its highlighted neighbours to swap them.',
  nudge: 'Tap a tile, then +1 or −1. 6 wraps to 1 and 1 wraps to 6.',
  draw: 'Tap a tile to replace it with a random tile from the bag. This cannot be undone.',
};

function setMode(mode) {
  ui.mode = mode;
  ui.selected = null;
  hideNudgePop();
  $('#draw-confirm').hidden = true;
  for (const b of document.querySelectorAll('#screen-round .mode')) {
    b.classList.toggle('active', b.dataset.mode === mode);
    b.setAttribute('aria-selected', b.dataset.mode === mode ? 'true' : 'false');
  }
  $('#mode-hint').textContent = MODE_HINTS[mode];
  setBoardMode(mode);
  renderBoard();
}

// ---------------------------------------------------------------------------
// Interaction

function onTileTap(cell) {
  const round = currentRound(ui.game);
  if (round.status !== 'play' || ui.animating || ui.replaying) return;
  if (ui.mode === 'slide') return;
  if (ui.mode === 'swap') {
    if (ui.selected !== null && neighbours(ui.selected).includes(cell)) {
      const a = ui.selected;
      ui.selected = null;
      doAction({ type: 'swap', r: rowOf(a), c: colOf(a), r2: rowOf(cell), c2: colOf(cell) });
      return;
    }
    ui.selected = cell;
    renderBoard();
    return;
  }
  if (ui.mode === 'nudge') {
    ui.selected = cell;
    renderBoard();
    showNudgePop(cell);
    return;
  }
  if (ui.mode === 'draw') {
    ui.selected = cell;
    renderBoard();
    $('#draw-confirm').hidden = false;
    $('#draw-confirm-text').textContent = `Replace the ${round.state.board[cell]} at row ${rowOf(cell) + 1}, column ${colOf(cell) + 1} with a random tile from the bag?`;
  }
}

function showNudgePop(cell) {
  const pop = $('#nudge-pop');
  const tile = tileEl(cell);
  const wrap = $('.board-wrap');
  const tr = tile.getBoundingClientRect();
  const wr = wrap.getBoundingClientRect();
  pop.hidden = false;
  const popW = pop.offsetWidth || 120;
  const popH = pop.offsetHeight || 48;
  let left = tr.left - wr.left + tr.width / 2;
  left = Math.max(popW / 2 + 4, Math.min(wr.width - popW / 2 - 4, left));
  let top = tr.top - wr.top - popH - 6;
  if (top < 0) top = tr.bottom - wr.top + 6;
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

function hideNudgePop() {
  $('#nudge-pop').hidden = true;
}

async function doAction(action) {
  const round = currentRound(ui.game);
  const puzzle = puzzleOf(round);
  if (round.status !== 'play' || ui.animating) return;
  const before = round.state.board.slice();
  let result;
  try {
    result = playAction(round, puzzle, action);
  } catch (e) {
    showToast(e.message);
    return;
  }
  persist();
  hideNudgePop();
  $('#draw-confirm').hidden = true;
  ui.selected = null;
  ui.animating = true;
  await animateAction($('#board'), action, before, result.state.board, applyDiceFace);
  ui.animating = false;
  renderBoard();
  renderBag();
  renderGoals();
  renderHud();
  if (action.type === 'draw' && result.state.lastDraw) {
    const d = result.state.lastDraw;
    showToast(`Drew a ${d.drawn}; the ${d.tossed} went into the bag.`);
  }
  if (result.solved || result.bust) {
    await wait(350);
    showResult();
  }
}

// ---------------------------------------------------------------------------
// Result and replay

function showResult() {
  const round = currentRound(ui.game);
  const p = puzzleOf(round);
  ui.selected = null;
  hideNudgePop();
  setBoardMode('inert');
  $('#bid-panel').hidden = true;
  $('#action-panel').hidden = true;
  $('#result-panel').hidden = false;
  $('#replay-bar').hidden = true;
  const b = round.breakdown;
  $('#result-title').textContent = b.bust ? 'Bust' : round.turns < p.par ? 'Solved: you beat par!' : 'Solved';
  $('#result-par').textContent = String(p.par);
  $('#result-bid').textContent = String(round.bid);
  $('#result-turns').textContent = round.turns === null ? `${round.state.turns}+` : String(round.turns);
  $('#result-score').textContent = String(round.score);
  $('#result-breakdown').textContent = b.bust
    ? `Bust scores 0. Par was ${p.par}; you had bid ${round.bid}.`
    : `Base ${b.base} + Bonus ${b.bonus} = ${b.score}.` + (round.bid > p.par ? ` Each turn bid above par cost 15.` : round.bid < p.par ? ` Bidding under par pays 25 per turn.` : ' You matched par exactly.');
  $('#btn-next').textContent = ui.game.index === ROUNDS_PER_GAME - 1 ? 'See results' : 'Next round';
  $('#btn-solution').disabled = false;
  $('#btn-solution').textContent = 'Show solution';
  renderBoard();
  renderBag();
  renderGoals();
  renderHud();
  persist();
}

async function replaySolution() {
  const round = currentRound(ui.game);
  const p = puzzleOf(round);
  if (ui.replaying) return;
  ui.replaying = true;
  ui.highlightGoal = null;
  const btn = $('#btn-solution');
  btn.disabled = true;
  const bar = $('#replay-bar');
  bar.hidden = false;
  const text = $('#replay-text');
  const board = p.board.slice();
  ui.replayBoard = board;
  renderBoard(board);
  renderGoals(board);
  text.textContent = `Reference solution (${p.par} turns). Starting from the dealt board…`;
  await wait(REPLAY_STEP_MS);
  const actions = p.solution.map(decodeAction);
  for (let k = 0; k < actions.length && ui.replaying; k++) {
    const a = actions[k];
    const before = board.slice();
    applyBoardAction(board, a);
    text.textContent = `${k + 1}/${actions.length}: ${describeAction(a)}`;
    ui.animating = true;
    await animateAction($('#board'), a, before, board, applyDiceFace);
    ui.animating = false;
    if (!ui.replaying) break; // the player moved on mid-replay
    renderBoard(board);
    renderGoals(board);
    await wait(REPLAY_STEP_MS - ANIM_MS);
  }
  if (ui.replaying) text.textContent = `Solution complete: both goals hold after ${p.par} turns. Your final board is shown again below.`;
  await wait(1200);
  ui.replayBoard = null;
  if (!ui.replaying) return;
  ui.replaying = false;
  renderBoard();
  renderGoals();
  btn.disabled = false;
  btn.textContent = 'Replay solution';
}

function nextRound() {
  ui.replaying = false;
  ui.replayBoard = null;
  if (isGameOver(ui.game)) {
    finishGame();
    return;
  }
  advanceRound(ui.game);
  persist();
  showRound();
}

// ---------------------------------------------------------------------------
// Game end, stats, share

function finishGame() {
  const summary = summarizeGame(ui.game, ui.bank);
  const isBest = recordGame(ui.store, summary);
  saveStore(ui.store);
  ui.game = null;
  const tbody = $('#end-table tbody');
  tbody.innerHTML = '';
  summary.rounds.forEach((r, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${i + 1}</td><td>${r.bid}</td><td>${r.par}</td><td>${r.bust ? 'bust' : r.turns}</td><td>${r.score}</td>`;
    tbody.appendChild(tr);
  });
  $('#end-total').textContent = String(summary.total);
  $('#end-best').textContent = isBest ? `New personal best!` : `Personal best: ${ui.store.bestTotal}`;
  $('#share-line').textContent = shareLine(summary);
  showScreen('screen-end');
}

async function copyShare() {
  const text = $('#share-line').textContent;
  try {
    if (navigator.share) {
      await navigator.share({ text });
      return;
    }
    await navigator.clipboard.writeText(text);
    showToast('Copied to clipboard.');
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('#share-line'));
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    showToast('Select and copy the text above.');
  }
}

// ---------------------------------------------------------------------------
// Stats: the finished boards, filtered by board size, by where they were played and by their twist

// the filter in force: kind is all, daily (the daily grids), single (Single Round boards) or multi (Multi Round runs; the challenges count under all
// alone); twist is 'base' (boards without a twist), 'all' (every twisted board) or a twist id; run is gold or relics, the Multi Round kind shown.
const stats = { size: 'all', kind: 'all', twist: 'base', lastTwist: 'all', run: 'gold', cardsSort: 'use', recentOpen: false, twistsOpen: false }; // lastTwist: the twist shown the last time Twist was chosen

/** The history entries the filter keeps: by size; by kind (every game, the daily grids, Single Round boards, Multi Round boards); then under Multi Round by what the run earned (Gold: perk runs, and the plain runs of old; Relics), elsewhere by twist. */
function statsEntries(filter = stats) {
  const hist = (ui.store.word && ui.store.word.history) || [];
  const kindOk = (g) => (filter.kind === 'daily' ? g.mode === 'daily' : filter.kind === 'single' ? g.mode === 'free' : filter.kind === 'multi' ? g.mode === 'levels' : g.mode !== 'levels'); // All games: everything but the runs, which Multi keeps apart
  const runOk = (g) => (filter.run === 'relics' ? !!g.relics : !g.relics);
  const twistOk = (g) => (filter.twist === 'base' ? !g.twist : filter.twist === 'all' ? !!g.twist : g.twist === filter.twist);
  return hist.filter((g) => (filter.size === 'all' || (g.size === 6 ? 6 : 5) === filter.size) && kindOk(g) && (filter.kind === 'multi' ? runOk(g) : twistOk(g)));
}

/** The twists the history and the stored bests know, in the catalogue's order: each with its best score and its games under the filter's size and kind (the twist filter aside). */
function twistRows(filter = stats) {
  const w = ui.store.word || {};
  const entries = statsEntries({ ...filter, twist: 'all' }).filter((g) => g.twist && g.mode !== 'challenge');
  const sizes = filter.size === 'all' ? [5, 6] : [filter.size];
  return TWISTS.map((t) => {
    const mine = entries.filter((g) => g.twist === t.id);
    let best = Math.max(0, ...mine.map((g) => g.score));
    if (filter.kind === 'all') for (const size of sizes) best = Math.max(best, (w.twistBests || {})[`${size}:${t.id}`] || 0); // the stored best outlives the history, and counts daily and free alike
    return { id: t.id, name: t.name, games: mine.length, best: best || null };
  }).filter((r) => r.games || r.best);
}

/** The runs among some entries: boards sharing a run id (older boards, without one, count as a run each). */
function runsOf(entries) {
  const runs = new Map();
  entries.forEach((g, i) => {
    const key = g.runId || `board${i}`;
    if (!runs.has(key)) runs.set(key, []);
    runs.get(key).push(g);
  });
  return Array.from(runs.values());
}

/** The figures for a set of boards; the stored bests and ladders (which outlive the history) join in where the filter can take them: under every game, or under Multi Round for its own run kind. */
function statsSummary(entries, filter) {
  const w = ui.store.word || {};
  const levels = entries.filter((g) => g.mode === 'levels');
  let top = Math.max(0, ...levels.map((g) => (g.passed ? g.level + 1 : g.level)));
  const sizes = filter.size === 'all' ? [5, 6] : [filter.size];
  const multi = filter.kind === 'multi';
  const everyBase = filter.kind === 'all' && filter.twist === 'base'; // every plain board outside the runs
  const ladders = multi ? (filter.run === 'relics' ? ['Relics'] : ['Perks', '']) : []; // only the runs have levels
  for (const size of sizes) for (const mode of ladders) top = Math.max(top, w[`bestReached${mode}${size}`] || 0);
  let best = Math.max(0, ...entries.map((g) => g.score));
  const join = (key) => { for (const size of sizes) best = Math.max(best, w[key === 'best' ? (size === 6 ? 'best6' : 'best') : `${key}${size}`] || 0); }; // a stored best per size (the plain best is best / best6)
  if (everyBase) join('best'); // the personal best: a plain board's
  if (multi && filter.run !== 'relics') join('bestPerks');
  if (multi && filter.run === 'relics') join('bestRelics');
  if (filter.kind === 'all' && filter.twist !== 'base') for (const size of sizes) for (const [k, v] of Object.entries(w.twistBests || {})) if (k.startsWith(`${size}:`) && (filter.twist === 'all' || k === `${size}:${filter.twist}`)) best = Math.max(best, v || 0); // a twist's stored best (daily or free alike)
  const words = entries.reduce((a, g) => a + g.words.length, 0);
  const bestWord = entries.flatMap((g) => g.words).sort((a, b) => b.score - a.score)[0] || null;
  const twisted = entries.filter((g) => g.twist && g.twistPts != null); // the boards whose twist points were kept (boards finished before they were have none)
  const perkBoards = entries.filter((g) => g.perks);
  const cardUses = perkBoards.reduce((a, g) => a + ((g.cards && g.cards.length) || 0), 0);
  return {
    games: entries.length,
    best: entries.length || best ? best : null,
    avg: entries.length ? Math.round(entries.reduce((a, g) => a + g.score, 0) / entries.length) : null,
    top: top || null,
    wordsPerGame: entries.length ? (words / entries.length).toFixed(1) : null,
    twistPts: twisted.length ? (twisted.reduce((a, g) => a + g.twistPts, 0) / twisted.length).toFixed(1) : null, // the points the twist itself earned, per board
    bestWord,
    perkRuns: runsOf(perkBoards).length,
    cardUses,
  };
}

/** Every card played in some perk boards: the share of runs it was played in and its average points per use. */
function cardRows(entries) {
  const perkBoards = entries.filter((g) => g.perks);
  const runs = runsOf(perkBoards);
  const rows = new Map();
  for (const run of runs) {
    const seen = new Set();
    for (const g of run) for (const c of g.cards || []) {
      const row = rows.get(c.id) || { id: c.id, runs: 0, uses: 0, pts: 0, paid: 0 };
      row.uses++;
      if (c.pts) { row.pts += c.pts; row.paid++; }
      if (!seen.has(c.id)) { seen.add(c.id); row.runs++; }
      rows.set(c.id, row);
    }
  }
  const out = Array.from(rows.values()).filter((r) => CARD_BY_ID[r.id]).map((r) => ({ ...r, name: CARD_BY_ID[r.id].name, share: runs.length ? r.runs / runs.length : 0, avg: r.paid ? r.pts / r.paid : null }));
  if (stats.cardsSort === 'pts') out.sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1) || b.share - a.share || (a.name < b.name ? -1 : 1));
  else out.sort((a, b) => b.share - a.share || (b.avg ?? -1) - (a.avg ?? -1) || (a.name < b.name ? -1 : 1));
  return { rows: out, runs: runs.length, boards: perkBoards.length };
}

const tile = (label, value) => `<div><span class="hud-label">${label}</span><span class="hud-value">${value ?? '–'}</span></div>`;
const seg = (name, value, options, label) => `<div class="seg seg-small" role="radiogroup" aria-label="${label}">${options.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}"${String(v) === String(value) ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>`;

/** The summary tiles: with levels in view (Multi Round, or every plain board) the top level reached, else the twist's points per game; under Gold runs, a Cards used tile that opens the popup (dimmed while no board shown played a card). */
function tilesHtml(sum, { top = false, cards = null } = {}) {
  return `<div class="stat-summary">
    ${tile('Games', sum.games)}
    ${tile('Best', sum.best)}
    ${tile('Average', sum.avg)}
    ${top ? tile('Top level', sum.top) : ''}
    ${tile('Words / game', sum.wordsPerGame)}
    ${top ? '' : tile('Twist / game', sum.twistPts == null ? null : `+${sum.twistPts}`)}
    <div><span class="hud-label">Best word</span><span class="hud-value small">${sum.bestWord ? `${escapeHtml(sum.bestWord.word)} ${sum.bestWord.score}` : '–'}</span></div>
    ${cards === null ? '' : `<button type="button" id="stats-cards-open" class="wide" aria-label="Show the cards used" ${cards ? '' : 'disabled'}><span class="hud-label">Cards used</span><span class="hud-value">${cards ? sum.cardUses : '–'}</span></button>`}
  </div>`;
}

/** The twists played, folded away like the recent boards: each with its best score and its games under the size and kind filters. */
function twistsHtml(rows) {
  const items = rows.map((r) => `<li><span>${escapeHtml(r.name)}</span><span>${r.best == null ? '–' : `best ${r.best}`} · ${r.games} game${r.games === 1 ? '' : 's'}</span></li>`).join('');
  return `<details class="stats-recent stats-twists"${stats.twistsOpen ? ' open' : ''}><summary><span>Twists</span><small>${rows.length ? `${rows.length} played` : 'none'}</small></summary>${items ? `<ul class="stat-list">${items}</ul>` : '<p class="stats-empty">No boards with a twist yet.</p>'}</details>`;
}

/** The recent boards, folded away until asked for, so the sheet opens at the same size whatever the filter. */
function recentHtml(entries) {
  const rows = entries.slice(0, 40)
    .map((g) => `<li><span>${g.size === 6 ? '6×6 · ' : ''}${g.perks ? '◆ ' : g.relics ? '✦ ' : ''}${g.twist && TWIST_BY_ID[g.twist] ? `${escapeHtml(TWIST_BY_ID[g.twist].name)} · ` : ''}${g.mode === 'levels' ? `L${g.level} ${g.passed ? '✓' : '✗'} ` : g.mode === 'daily' ? 'Daily ' : g.mode === 'challenge' ? `${CHALLENGE_BY_ID[g.challenge] ? CHALLENGE_BY_ID[g.challenge].name : 'Challenge'}${g.passed ? ' ✓' : g.trophy ? ` ${g.trophy.charAt(0).toUpperCase()}${g.trophy.slice(1)}` : ' ✗'} ` : ''}${g.score}${g.goal ? ` / ${g.goal}` : ''} · ${g.words.length ? g.words.map((x) => escapeHtml(x.word)).join(', ') : 'no words'}</span><span>${new Date(g.at).toLocaleDateString()}</span></li>`)
    .join('');
  return `<details class="stats-recent"${stats.recentOpen ? ' open' : ''}><summary><span>Recent games</span><small>${entries.length ? `${Math.min(entries.length, 40)} of ${entries.length}` : 'none'}</small></summary>${rows ? `<ul class="stat-list">${rows}</ul>` : '<p class="stats-empty">No boards match.</p>'}</details>`;
}

function renderStats() {
  const w = ui.store.word || { gamesPlayed: 0, best: null, history: [] };
  const body = $('#stats-body');
  if (!w.gamesPlayed) {
    body.innerHTML = '<p class="hint">No games finished yet.</p>';
    return;
  }
  // the filters: board size; where the boards were played (every game, the daily grids, Single Round, Multi Round); then, as under Free Play, Base
  // or Twist (which brings out the list of twists: every twist, or one of them), or under Multi Round what the run earned, Gold or Relics
  const kinds = [['all', 'All games'], ['daily', 'Daily'], ['single', 'Single'], ['multi', 'Multi']];
  if (!kinds.some(([v]) => v === stats.kind)) stats.kind = 'all';
  if (stats.twist !== 'base' && stats.twist !== 'all' && !TWIST_BY_ID[stats.twist]) stats.twist = 'base';
  // the filters are built once and stay through every re-render: a control keeps its place and its state, so the twist list does not open again after a choice
  if (!body.querySelector('.stats-filters')) {
    body.innerHTML = `<div class="stats-filters">${seg('stats-size', stats.size, [['all', 'All sizes'], [5, '5×5'], [6, '6×6']], 'Board size')}${seg('stats-twisted', stats.twist === 'base' ? 'base' : 'twist', [['base', 'Base'], ['twist', 'Twist']], 'Base game or boards with a twist')}${seg('stats-run', stats.run, [['gold', 'Gold'], ['relics', 'Relics']], 'Gold or Relics runs')}${seg('stats-kind', stats.kind, kinds, 'Kind of game')}</div><div id="stats-results"></div>`; // the sizes with Base / Twist (or Gold / Relics) beside them, the kind of game under
    for (const r of body.querySelectorAll('input[name="stats-size"]')) r.addEventListener('change', () => { stats.size = r.value === 'all' ? 'all' : Number(r.value); renderStats(); });
    for (const r of body.querySelectorAll('input[name="stats-kind"]')) r.addEventListener('change', () => { stats.kind = r.value; renderStats(); });
    for (const r of body.querySelectorAll('input[name="stats-twisted"]')) r.addEventListener('change', () => {
      stats.twist = r.value === 'base' ? 'base' : TWIST_BY_ID[stats.lastTwist] ? stats.lastTwist : 'all'; // Twist shows the twist chosen last (every twist at first)
      renderStats();
    });
    // a tap on Twist, chosen already or not, brings the list out (once the radio has its state); the label names the twist chosen
    body.querySelector('input[name="stats-twisted"][value="twist"]').closest('label').addEventListener('click', () => setTimeout(openStatsTwistPicker, 0));
    for (const r of body.querySelectorAll('input[name="stats-run"]')) r.addEventListener('change', () => { stats.run = r.value === 'relics' ? 'relics' : 'gold'; renderStats(); });
  }
  const multi = stats.kind === 'multi';
  body.querySelector('input[name="stats-twisted"]').closest('.seg').hidden = multi;
  body.querySelector('input[name="stats-run"]').closest('.seg').hidden = !multi;
  const entries = statsEntries();
  const sum = statsSummary(entries.filter((g) => g.mode !== 'challenge'), stats); // challenges keep their own records; they stay in the recent list
  const gold = multi && stats.run !== 'relics';
  let html = !multi && TWIST_BY_ID[stats.twist] ? `<p class="stats-scope">${escapeHtml(TWIST_BY_ID[stats.twist].name)} boards · tap Twist for another</p>` : ''; // the twist chosen is named here, not on the switch (a long name would push the switch off the size switch's row)
  html += tilesHtml(sum, { top: multi, cards: gold ? entries.some((g) => g.perks) : null });
  if (!multi && stats.twist === 'all') html += twistsHtml(twistRows()); // each twist's own figures, when every twist is on show
  html += recentHtml(entries);
  const results = body.querySelector('#stats-results');
  results.innerHTML = html;
  const cardsOpen = results.querySelector('#stats-cards-open');
  if (cardsOpen) cardsOpen.addEventListener('click', openStatsCards);
  const recent = results.querySelector('.stats-recent:not(.stats-twists)');
  recent.addEventListener('toggle', () => { stats.recentOpen = recent.open; });
  const twistList = results.querySelector('.stats-twists');
  if (twistList) twistList.addEventListener('toggle', () => { stats.twistsOpen = twistList.open; });
}

function showStats() {
  stats.recentOpen = false; // the lists are folded away each time the sheet opens
  stats.twistsOpen = false;
  renderStats();
  openSheet($('#stats'));
}

/** The popup: every card played in the boards on show. */
function openStatsCards() {
  renderStatsCards();
  $('#stats-cards').hidden = false;
  $('#stats-cards-close').focus();
}

function renderStatsCards() {
  const { rows, runs, boards } = cardRows(statsEntries());
  const size = stats.size === 'all' ? '' : ` on ${stats.size}×${stats.size}`;
  $('#stats-cards-sub').textContent = `${runs} run${runs === 1 ? '' : 's'} with cards${size} · ${boards} board${boards === 1 ? '' : 's'}`;
  const list = $('#stats-cards-list');
  if (!rows.length) {
    list.innerHTML = '<p class="stats-empty">No cards played yet.</p>';
    return;
  }
  list.innerHTML = rows
    .map((r) => `<div class="stats-card"><span class="name">${escapeHtml(r.name)}</span><span class="bar"><i style="width:${Math.round(100 * r.share)}%"></i></span><span class="use">${Math.round(100 * r.share)}% of runs · ${r.uses} use${r.uses === 1 ? '' : 's'}</span><span class="pts${r.avg === null ? ' none' : ''}">${r.avg === null ? '–' : `+${r.avg.toFixed(1)}`}<small>${r.avg === null ? 'no points' : 'per use'}</small></span></div>`)
    .join('');
}

function closeStatsCards() {
  $('#stats-cards').hidden = true;
}

/** The reset sheet: wipe the device, and choose whether the leaderboard name goes with it. */
function openReset() {
  const id = ui.leaderboard.identity();
  $('#reset-forget-row').hidden = id.status === 'unasked';
  $('#reset-forget').checked = false;
  $('#reset-dailies-row').hidden = !Object.keys(dailyRecords(ui.store.word)).length; // nothing to open again until a day has been played
  $('#reset-dailies').checked = true;
  $('#reset-forget-label').textContent = id.status === 'named' ? `Also forget my leaderboard name (${id.name})` : 'Ask me about the leaderboard again';
  $('#reset-forget-sub').textContent = id.status === 'named' ? 'Your entries come off the leaderboard and you’ll be asked for a name after your next game' : 'You chose to stay anonymous';
  closeSheet($('#stats'));
  openSheet($('#reset'));
}

function resetData() {
  const forget = $('#reset-forget').checked;
  const reopen = !$('#reset-dailies-row').hidden && $('#reset-dailies').checked; // the daily grids open again
  const live = ui.leaderboard.identity();
  const kept = forget ? ui.leaderboard.forgetIdentity() : { ...live, pending: live.pending.filter((e) => e && e.kind === 'daily') }; // a daily grid's post still waiting to go out stays with the name, so the day's first score reaches its board (the flush below sends it)
  const fresh = defaultStore();
  fresh.settings.tutorialSeen = true; // a player clearing their data already knows the game
  fresh.leaderboard = kept; // the name and player id stay, or only the removals still owed to the server
  if (ui.store.word && !reopen) { // the daily grids stay played, whatever becomes of the name: one try stays one try
    if (ui.store.word.dailies) fresh.word.dailies = ui.store.word.dailies;
    if (ui.store.word.daily) fresh.word.daily = ui.store.word.daily;
    if (ui.store.word.gridBot) fresh.word.gridBot = ui.store.word.gridBot; // GridBot's lines for those days stay with them
  } // with the switch on every day is open again and its next play counts like a first one, on the boards too: the server keeps each player's greater score, so a better try replaces the first and a worse one changes nothing
  for (const k of Object.keys(ui.store)) delete ui.store[k];
  Object.assign(ui.store, fresh);
  saveStore(ui.store);
  ui.leaderboard.flush();
  $('#opt-numerals').checked = false;
  $('#opt-practice').checked = false;
  $('#opt-show-words').checked = false;
  $('#opt-mamacita').checked = false;
  syncPracticeSub();
  $('#opt-run-gold').checked = true;
  $('#opt-mode-free').checked = true;
  syncPerksSeg();
  syncTwistSeg(); // Base again
  $('#opt-sound').checked = true;
  $('#opt-gridbot').checked = true;
  $('#opt-size-5').checked = true;
  $('#opt-theme').value = 'system';
  applyTheme('system');
  $('#opt-slide').value = 'flick';
  $('#opt-menu').value = 'words';
  syncControlNotes();
  if (ui.word) ui.word.syncControls();
  setSoundEnabled(true);
  closeSheet($('#reset'));
  showHome();
}

// ---------------------------------------------------------------------------
// Help and toast

function openHelp() {
  const fresh = !ui.store.settings.tutorialSeen; // a new player: every chapter closed, the tutorial's button the one to press (startTutorial spends the first game's offer)
  if (fresh) {
    for (const d of document.querySelectorAll('#help .chapter[open]')) d.open = false;
    $('#help .sheet-scroll').scrollTop = 0;
  }
  $('#btn-help-tutorial').classList.toggle('attn', fresh);
  $('#btn-help-tutorial').classList.toggle('btn-primary', fresh);
  $('#btn-help-done').classList.toggle('btn-primary', !fresh);
  openSheet($('#help'));
}

/** The guided first game (js/lesson.js): How to Play's button, and the offer before a new player's first board. */
function startTutorial() {
  ui.store.settings.tutorialSeen = true; // the offer is for the first game only
  saveStore(ui.store);
  ui.word.start(false, { mode: 'tutorial' });
}

let offerAnswer = null; // the first game's offer in progress: its callbacks, answered once
/** Before a new player's first board: Play the tutorial first, or Skip (✕ and a tap outside skip too). */
function offerTutorial(callbacks) {
  offerAnswer = callbacks;
  openSheet($('#tut-offer'));
  $('#tut-offer-play').focus(); // a dialog: the focus inside, Tab held (keydown below), Escape skips
}
function answerOffer(choice) {
  const cb = offerAnswer;
  offerAnswer = null;
  closeSheet($('#tut-offer'));
  if (!cb) return;
  setTimeout(() => (choice === 'play' ? cb.onPlay() : cb.onSkip()), 0); // after the key or tap that answered: the twist dialog it may open must not see the same Escape
}
/** The offer dropped without an answer (Home pressed under it): the game is left alone and How to Play keeps the tutorial. */
function dismissOffer() {
  if (!offerAnswer) return;
  offerAnswer = null;
  closeSheet($('#tut-offer'));
}

function closeHelp() {
  closeSheet($('#help'));
}

let toastTimer = null;
function showToast(msg, ms = 2200) {
  const t = $('#toast');
  t.textContent = '';
  t.hidden = false;
  requestAnimationFrame(() => { t.textContent = msg; }); // set once shown, so the status region announces it
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), ms);
}

/** A toast held back while a board is being set up or a sheet is open (the new board's twist dialog), so it neither covers nor is covered by it; given up after half a minute. */
function announceWhenClear(msg, tries = 120) {
  if (!(ui.word && ui.word.state.starting) && !document.querySelector('.sheet:not([hidden])')) return showToast(msg, 2600);
  if (tries > 0) setTimeout(() => announceWhenClear(msg, tries - 1), 250);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// ---------------------------------------------------------------------------
// Events

function wireEvents() {
  $('#btn-new-game').addEventListener('click', () => {
    if (ui.store.currentGame && !confirm('Abandon the game in progress and start a new one?')) return;
    startNewGame();
  });
  $('#btn-continue').addEventListener('click', continueGame);
  $('#btn-freeplay').addEventListener('click', openFreePlay);
  $('#btn-freeplay-close').addEventListener('click', closeFreePlay);
  $('#btn-freeplay-go').addEventListener('click', () => {
    closeFreePlay();
    const mode = document.querySelector('input[name="opt-mode"]:checked').value;
    startMode(mode); // Play starts afresh (over a Single or Multi Round in progress too: Continue sits beside it); a challenge or a daily in progress is untouched, in its own slot
  });
  $('#btn-freeplay-continue').addEventListener('click', () => {
    closeFreePlay();
    ui.word.start(true, { mode: 'free' });
  });
  $('#freeplay').addEventListener('click', (e) => {
    if (e.target === $('#freeplay')) closeFreePlay();
  });
  $('#btn-daily').addEventListener('click', pressDaily);
  $('#btn-archive-close').addEventListener('click', () => closeSheet($('#daily-archive')));
  $('#btn-archive-done').addEventListener('click', () => closeSheet($('#daily-archive')));
  $('#daily-archive').addEventListener('click', (e) => {
    if (e.target === $('#daily-archive')) closeSheet($('#daily-archive'));
  });
  $('#archive-prev').addEventListener('click', () => stepArchive(-1));
  $('#archive-next').addEventListener('click', () => stepArchive(1));
  $('#btn-resume-continue').addEventListener('click', () => {
    const choice = resumeChoice;
    closeResume();
    ui.word.start(true, { mode: choice ? choice.mode : 'free' });
  });
  $('#btn-resume-new').addEventListener('click', async () => {
    const choice = resumeChoice;
    closeResume();
    if (!choice) return;
    const settled = await giveUpSaved(choice.mode);
    if (settled === false) return showToast('That grid is still being set up: try again in a moment', 2600); // its save is kept
    if (settled) announceWhenClear(`${dayPossessive(settled.day)} grid finished on ${settled.score} points`);
    startMode(choice.mode, choice.id, choice.beat);
  });
  $('#btn-challenges').addEventListener('click', showChallenges);
  $('#ch-home').addEventListener('click', showHome);
  $('#ch-help').addEventListener('click', openHelp);
  $('#ch-marathon-btn').addEventListener('click', pressMarathon);
  $('#btn-resume-close').addEventListener('click', closeResume);
  $('#resume').addEventListener('click', (e) => {
    if (e.target === $('#resume')) closeResume();
  });
  $('#btn-help-home').addEventListener('click', openHelp);
  $('#btn-help-round').addEventListener('click', openHelp);
  $('#btn-help-close').addEventListener('click', closeHelp);
  $('#btn-help-done').addEventListener('click', closeHelp);
  $('#btn-help-tutorial').addEventListener('click', () => {
    closeHelp();
    startTutorial();
  });
  $('#btn-help-guide').addEventListener('click', () => { // the quick guide: the walk-through of every move (the ? on a board), for the game Play would start
    closeHelp();
    const saved = ui.store.wordGame; // the saved game's mode, if any, so page 1 names the right one
    const perks = saved ? !!(saved.perks && !saved.perks.retry) : ui.store.settings.freeMode === 'levels' && !relicsOn() && !ui.store.settings.practice; // the card page for a saved run with cards, or when Multi Round (Gold) is what Play would start
    const relics = saved ? !!saved.relics : ui.store.settings.freeMode === 'levels' && relicsOn();
    const slide = slideSetting(); // the Slide page describes the controls in use
    ui.tutorial.open(saved ? saved.size : boardSize(), saved
      ? { slide, mode: saved.mode, goal: saved.goal, perks, relics, twist: saved.twist || null, turns: turnLimit(saved.state), freeMoves: !!(saved.state.rules && saved.state.rules.freeMoves) }
      : { slide, mode: ui.store.settings.freeMode === 'levels' ? 'levels' : 'free', perks, relics }); // no saved game: the mode Play would start
  });
  $('#tut-offer-play').addEventListener('click', () => answerOffer('play'));
  $('#tut-offer-skip').addEventListener('click', () => answerOffer('skip'));
  $('#tut-offer-close').addEventListener('click', () => answerOffer('skip'));
  $('#tut-offer').addEventListener('click', (e) => {
    if (e.target === $('#tut-offer')) answerOffer('skip');
  });
  // the rules read as chapters: opening one closes the others, and its title snaps to the top of the sheet
  const chapters = document.querySelectorAll('#help .chapter');
  const chapterWrap = $('#help .chapters');
  for (const d of chapters) {
    d.addEventListener('toggle', () => {
      if (!d.open) {
        chapterWrap.style.paddingBottom = '';
        return;
      }
      for (const o of chapters) if (o !== d) o.open = false;
      requestAnimationFrame(() => {
        const sc = $('#help .sheet-scroll');
        // room under the last chapters, just enough for the opened title to reach the top
        let after = 0;
        let seen = false;
        for (const o of chapters) {
          if (o === d) seen = true;
          else if (seen) after += o.offsetHeight;
        }
        chapterWrap.style.paddingBottom = `${Math.max(0, sc.clientHeight - d.offsetHeight - after - 10)}px`;
        const top = d.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 10;
        const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        sc.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
      });
    });
  }
  $('#btn-settings').addEventListener('click', () => openSheet($('#settings')));
  $('#btn-settings-close').addEventListener('click', () => closeSheet($('#settings')));
  $('#btn-settings-done').addEventListener('click', () => closeSheet($('#settings')));
  $('#settings').addEventListener('click', (e) => {
    if (e.target === $('#settings')) closeSheet($('#settings'));
  });
  $('#btn-stats-close').addEventListener('click', () => closeSheet($('#stats')));
  $('#btn-stats-done').addEventListener('click', () => closeSheet($('#stats')));
  $('#stats').addEventListener('click', (e) => {
    if (e.target === $('#stats')) closeSheet($('#stats'));
  });
  $('#stats-cards-close').addEventListener('click', closeStatsCards);
  $('#stats-cards').addEventListener('click', (e) => {
    if (e.target === $('#stats-cards')) closeStatsCards();
  });
  for (const r of document.querySelectorAll('input[name="stats-cards-sort"]')) r.addEventListener('change', () => { stats.cardsSort = r.value; renderStatsCards(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') { // the dialogs hold the focus
      if (!$('#twistpick').hidden) trapTab(e, $('#twistpick'));
      else if (!$('#stats-cards').hidden) trapTab(e, $('#stats-cards'));
      else if (!$('#tut-offer').hidden) trapTab(e, $('#tut-offer'));
      return;
    }
    if (e.key === 'Escape' && !$('#tut-offer').hidden) {
      e.stopImmediatePropagation();
      answerOffer('skip');
      return;
    }
    if (e.key === 'Escape' && !$('#stats-cards').hidden) closeStatsCards();
    if (e.key === 'Escape' && !$('#twistpick').hidden) closeTwistPicker();
  });
  $('#help').addEventListener('click', (e) => {
    if (e.target === $('#help')) closeHelp();
  });
  $('#btn-stats').addEventListener('click', showStats);
  $('#btn-stats-reset').addEventListener('click', openReset);
  $('#btn-reset-confirm').addEventListener('click', resetData);
  // backing out of a reset returns to Stats, where the player came from
  const cancelReset = () => {
    closeSheet($('#reset'));
    showStats();
  };
  $('#btn-reset-cancel').addEventListener('click', cancelReset);
  $('#btn-reset-close').addEventListener('click', cancelReset);
  $('#reset').addEventListener('click', (e) => {
    if (e.target === $('#reset')) cancelReset();
  });
  $('#opt-numerals').addEventListener('change', (e) => {
    ui.store.settings.numerals = e.target.checked;
    saveStore(ui.store);
    if (ui.game) {
      renderBoard();
      renderBag();
    }
  });

  $('#bid-minus').addEventListener('click', () => {
    ui.bidDraft = Math.max(BID_MIN, ui.bidDraft - 1);
    renderBid();
  });
  $('#bid-plus').addEventListener('click', () => {
    ui.bidDraft = Math.min(BID_MAX, ui.bidDraft + 1);
    renderBid();
  });
  $('#btn-lock').addEventListener('click', () => {
    const round = currentRound(ui.game);
    lockBid(round, ui.bidDraft);
    persist();
    showRound();
  });

  for (const b of document.querySelectorAll('#screen-round .mode')) b.addEventListener('click', () => setMode(b.dataset.mode));

  $('#board').addEventListener('click', (e) => {
    const arrow = e.target.closest('.arrow');
    if (arrow) {
      const round = currentRound(ui.game);
      if (round.status !== 'play' || ui.mode !== 'slide' || ui.animating || ui.replaying) return;
      doAction({ type: 'slide', axis: arrow.dataset.axis, index: Number(arrow.dataset.index), dir: Number(arrow.dataset.dir) });
      return;
    }
    const tile = e.target.closest('.tile');
    if (tile) onTileTap(Number(tile.dataset.cell));
  });

  for (const b of document.querySelectorAll('#screen-round .nudge-btn')) {
    b.addEventListener('click', () => {
      if (ui.selected === null) return;
      const cell = ui.selected;
      doAction({ type: 'nudge', r: rowOf(cell), c: colOf(cell), delta: Number(b.dataset.delta) });
    });
  }
  $('#draw-cancel').addEventListener('click', () => {
    ui.selected = null;
    $('#draw-confirm').hidden = true;
    renderBoard();
  });
  $('#draw-ok').addEventListener('click', () => {
    if (ui.selected === null) return;
    const cell = ui.selected;
    doAction({ type: 'draw', r: rowOf(cell), c: colOf(cell) });
  });
  $('#btn-giveup').addEventListener('click', () => {
    const round = currentRound(ui.game);
    if (round.status !== 'play' || ui.animating) return;
    if (!confirm('Give up this round? It scores 0.')) return;
    giveUp(round, puzzleOf(round));
    persist();
    showResult();
  });

  for (const g of document.querySelectorAll('#screen-round .goal')) {
    g.addEventListener('click', () => {
      const i = Number(g.dataset.goal);
      ui.highlightGoal = ui.highlightGoal === i ? null : i;
      renderGoals();
      renderBoard();
    });
  }

  $('#btn-solution').addEventListener('click', replaySolution);
  $('#btn-next').addEventListener('click', nextRound);
  $('#btn-share').addEventListener('click', copyShare);
  $('#btn-play-again').addEventListener('click', startNewGame);
  $('#btn-home').addEventListener('click', showHome);

  window.addEventListener('resize', () => {
    if (!$('#nudge-pop').hidden && ui.selected !== null) showNudgePop(ui.selected);
  });
}

// Expose a little for debugging and tests in the console.
window.gridlock = { ui, deal, audioState, cardIds: () => CARDS.map((c) => c.id) };

boot();
