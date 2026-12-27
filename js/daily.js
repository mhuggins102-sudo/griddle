// The daily grid: one board a day, the same for everyone, 5x5 or 6x6 as the month's plan decides, most days
// with a twist (one of the perk effects on for the whole board). The day is the player's local calendar date
// (like most daily puzzles), written YYYY-MM-DD; the month's plan and everything about the board are hashed
// from those keys, so no server is needed to agree on them. Pure helpers, used by the game, the home screen
// and the leaderboard.

import { hashString, mulberry32, shuffle } from './rng.js';
import { emptyPerk } from './perks.js';
import { PREMIUM_SQUARES } from './relics.js';
import { WILD } from './words.js';

/** The key of a calendar day, local time: YYYY-MM-DD. */
export function dailyKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** The key some days before or after another (negative for earlier); safe across month ends and clock changes. */
export function shiftDay(key, days) {
  const [y, m, d] = String(key).split('-').map(Number);
  return dailyKey(new Date(y, m - 1, d + days, 12)); // noon, so a daylight-saving jump cannot move the date
}

/**
 * The twists a daily grid can carry, one at most: a perk effect on for the whole board. Each is explained when
 * the grid first opens (text, by board size) and summed up over the board while it is played (tag). The
 * placed ones (squares, stickers, the W×2 tile, the line) land where the day's hash puts them.
 */
export const TWISTS = [
  { id: 'diagonal', name: 'Diagonal Dividend', tag: () => '+5 for every word along a diagonal', text: () => 'Every word locked along a diagonal scores +5 on top of its letters.' },
  { id: 'open-field', name: 'Open Field', tag: () => '+5 for every word that uses no locked tile', text: () => 'Every word that uses no locked tile scores +5. Spreading out pays; so does the tile ladder, and the two pull against each other.' },
  { id: 'crossroads', name: 'Crossroads', tag: () => '+3 for every word that reuses a locked tile', text: () => 'Every word that reuses a locked tile scores +3: weave a crossword and every crossing pays.' },
  { id: 'short-stack', name: 'Short Stack', tag: () => '+5 for every 3-letter word', text: () => 'Every 3-letter word scores +5: many quick words against a few long ones.' },
  { id: 'long-haul', name: 'Long Haul', tag: (n) => `+8 for every ${n}-letter word`, text: (n) => `A word that spans a whole line (${n} letters) scores +8 on top of its length bonus.` },
  { id: 'power-pair', name: 'Power Pair', tag: (n) => (n === 6 ? 'Two ×2 and two ×3 squares, each paying once' : 'A ×2 and a ×3 square, each paying once'), text: (n) => `${n === 6 ? 'Four' : 'Two'} tiles carry letter squares: ${n === 6 ? 'two Double and two Triple Letter squares' : 'a Double and a Triple Letter square'}. Each pays once, when a word locks its cell.` },
  { id: 'premium-squares', name: 'Premium Squares', tag: () => '×3 corners and ×2 squares, each paying once', text: (n) => `Letter squares are laid before play: ×3 in the corners, ×2 ${n === 6 ? 'along the sides and in the middle' : 'in the middle of each side and at the centre'}. Each pays once, when a word locks its cell.` },
  { id: 'sticker', name: 'Gold Sticker', tag: (n) => `+5 for every word through ${n === 6 ? 'a marked tile' : 'the marked tile'}`, text: (n) => `${n === 6 ? 'Two tiles carry a Gold Sticker' : 'One tile carries a Gold Sticker'}: every word through ${n === 6 ? 'one of them' : 'it'} scores +5, every time.` },
  { id: 'bonus-line', name: 'Bonus Line', tag: (n, p) => `+10 for every word along ${p && p.bonusLine ? `${p.bonusLine.axis === 'row' ? 'row' : 'column'} ${p.bonusLine.index + 1}` : 'the marked line'}`, text: () => 'One row or column is marked: +10 for every word laid along it.' },
  { id: 'double-word', name: 'Double Word', tag: (n) => (n === 6 ? 'the first word through W×2 scores its letters twice, through W×3 three times' : 'W×2: the first word through it scores its letters twice'), text: (n) => (n === 6 ? 'One tile is marked W×2 and another W×3: the first word through each scores its letters twice, or three times.' : 'One tile is marked W×2: the first word through it scores its letters twice.') },
  { id: 'heavy', name: 'Heavy Hitters', tag: () => 'Letters worth 4 or more score double', text: () => 'Letters worth 4 or more (F H V W Y K J X Q Z) score double in every word.' },
];
export const TWIST_BY_ID = Object.assign(Object.create(null), Object.fromEntries(TWISTS.map((t) => [t.id, t]))); // no prototype: a link's or a save's twist id is looked up here, and 'constructor' is no twist

/** A twist at random for a Free Play board, never `exclude` (under Random, the one just played); rnd is for tests. */
export function pickTwist(exclude = null, rnd = Math.random) {
  const pool = TWISTS.filter((t) => t.id !== exclude);
  return pool[Math.max(0, Math.min(pool.length - 1, Math.floor(rnd() * pool.length)))].id;
}

/** The twists that lay something on the board (the rest are flags on for the whole board). */
const PLACED = new Set(['power-pair', 'premium-squares', 'sticker', 'bonus-line', 'double-word']);

const plans = new Map();

/**
 * A month's plan, 'YYYY-MM' → { day key → { size, twist } }: half the days 5×5 and half 6×6 (an odd day falls
 * either way), and of each size's days four in fifteen plain and the rest twisted, each twist once (a
 * fifteen-day half fits all eleven; a shorter one takes a shuffled subset). Hashed from the month, so every
 * device agrees; the days before the first daily have no plan.
 */
export function monthPlan(month) {
  if (plans.has(month)) return plans.get(month);
  const [y, m] = String(month).split('-').map(Number);
  const days = Number.isInteger(y) && m >= 1 && m <= 12 ? new Date(y, m, 0, 12).getDate() : 0; // no such month, no days
  const keys = [];
  for (let d = 1; d <= days; d++) {
    const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (key >= DAILY_FIRST) keys.push(key);
  }
  const rng = mulberry32(hashString(`gridlock-daily-month:${month}`));
  let sixes = Math.floor(keys.length / 2);
  if (keys.length % 2 && rng() < 0.5) sixes++;
  const sizes = shuffle(keys.map((_, i) => (i < sixes ? 6 : 5)), rng);
  const plan = {};
  for (const size of [5, 6]) {
    const mine = keys.filter((_, i) => sizes[i] === size);
    const base = Math.round((mine.length * 4) / 15);
    const twists = shuffle(TWISTS.map((t) => t.id), rng).slice(0, Math.max(0, mine.length - base));
    shuffle(mine, rng).forEach((key, i) => {
      plan[key] = { size, twist: i < twists.length ? twists[i] : null };
    });
  }
  plans.set(month, plan);
  return plan;
}

/**
 * A day's grid: its size and twist (from the month's plan; a day before the first daily gets an even chance of
 * either size and no twist), the seed its letters are dealt from and the seed its draws follow.
 */
export function dailySpec(key) {
  const planned = monthPlan(String(key).slice(0, 7))[key];
  const size = planned ? planned.size : (hashString(`gridlock-daily-size:${key}`) >>> 8) & 1 ? 6 : 5;
  return { key, size, twist: planned ? planned.twist : null, seed: hashString(`gridlock-daily-board:${key}`), drawSeed: hashString(`gridlock-daily-draws:${key}`) };
}

/** The twist of a day's grid from the catalogue, or null. */
export function dailyTwist(key) {
  const spec = dailySpec(key);
  return spec.twist ? TWIST_BY_ID[spec.twist] || null : null;
}

/**
 * A twist laid on a fresh board: the flags go on, the placed effects land where the key's hash puts them (a cell
 * takes one mark at most, never a wild tile). The key is the day for a daily grid and the draw seed for a Free
 * Play board, so a replay, a retry or a shared link lays the same twist on the same cells. Returns the board, its
 * perk record set.
 */
export function applyDailyTwist(state, spec) {
  const twist = spec && spec.twist ? TWIST_BY_ID[spec.twist] : null;
  if (!twist) return state;
  const size = spec.size;
  const p = { ...emptyPerk(), ...(state.perk || {}), squares: {}, squareCard: {}, stickers: {}, log: [] };
  switch (twist.id) {
    case 'diagonal': p.diagonal = true; break;
    case 'open-field': p.openField = true; p.openFieldPts = 5; break;
    case 'crossroads': p.crossroads = true; p.crossroadsPts = 3; break;
    case 'short-stack': p.shortStack = true; p.shortStackPts = 5; break;
    case 'long-haul': p.longHaul = true; break;
    case 'heavy': p.heavy = true; break;
    default: break;
  }
  if (PLACED.has(twist.id)) {
    const rng = mulberry32(hashString(`gridlock-daily-twist:${spec.key}`));
    const taken = new Set();
    const pick = (ok = () => true) => {
      const pool = state.board.map((_, i) => i).filter((i) => state.board[i] !== WILD && !taken.has(i) && ok(i));
      if (!pool.length) return null;
      const cell = pool[Math.floor(rng() * pool.length)];
      taken.add(cell);
      return cell;
    };
    const square = (mult, card) => {
      const c = pick();
      if (c === null) return;
      p.squares[c] = mult;
      p.squareCard[c] = card;
    };
    switch (twist.id) {
      case 'premium-squares':
        for (const [cell, mult] of Object.entries(PREMIUM_SQUARES[size] || PREMIUM_SQUARES[5])) {
          p.squares[cell] = mult;
          p.squareCard[cell] = 'premium-squares';
        }
        break;
      case 'power-pair':
        for (let k = 0; k < (size === 6 ? 2 : 1); k++) {
          square(2, 'power-pair');
          square(3, 'power-pair');
        }
        break;
      case 'sticker':
        for (let k = 0; k < (size === 6 ? 2 : 1); k++) {
          const c = pick();
          if (c !== null) p.stickers[c] = 5;
        }
        break;
      case 'double-word': {
        p.doubleWord = pick();
        const dw = p.doubleWord;
        const offLines = (c) => dw === null || !sameLine(c, dw, size); // no word can run through both tiles: the W×3 lands off the W×2's row, column and diagonals
        p.tripleWord = size === 6 ? pick(offLines) : null;
        break;
      }
      case 'bonus-line':
        p.bonusLine = { axis: rng() < 0.5 ? 'row' : 'col', index: Math.floor(rng() * size) };
        break;
      default:
        break;
    }
  }
  state.perk = p;
  return state;
}

/** Whether two cells share a row, a column or a diagonal (the lines a word can lie along). */
function sameLine(a, b, size) {
  const ra = Math.floor(a / size);
  const ca = a % size;
  const rb = Math.floor(b / size);
  const cb = b % size;
  return ra === rb || ca === cb || ra - ca === rb - cb || ra + ca === rb + cb;
}

/** The twist as the rule line over the board says it: '+10 for every word along row 3', and so on ('' with no twist). */
export function twistTag(spec, state) {
  const twist = spec && spec.twist ? TWIST_BY_ID[spec.twist] : null;
  return twist ? twist.tag(spec.size, state ? state.perk : null) : '';
}

/**
 * The days this device has played (a day given up is scored as it stands), as a map key → { size, score, at }, from the
 * word stats: the dailies map, plus the single daily field older saves kept.
 */
export function dailyRecords(word) {
  const out = {};
  if (word && word.daily && isDailyKey(word.daily.day)) out[word.daily.day] = word.daily;
  if (word && word.dailies && typeof word.dailies === 'object') for (const [k, v] of Object.entries(word.dailies)) if (isDailyKey(k) && v) out[k] = v;
  return out;
}

/** Whether a day's grid has been played to a score (a day given up is scored as it stands; only an older build's abandoned record, score null, is open again). */
export function dayPlayed(recs, key) {
  const r = recs[key];
  return !!r && typeof r.score === 'number';
}

/** The grid the Daily Grid button offers: today's if not yet played, else yesterday's if not yet played, else null (the archive then). */
export function dailyTarget(word, today = dailyKey()) {
  const recs = dailyRecords(word);
  if (!dayPlayed(recs, today)) return today;
  const yday = shiftDay(today, -1);
  if (!dayPlayed(recs, yday)) return yday;
  return null;
}

/** True for a well-formed key that names a real day (not 2026-13-05 or 2027-02-30). */
export function isDailyKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key))) return false;
  const [y, m, d] = String(key).split('-').map(Number);
  return dailyKey(new Date(y, m - 1, d, 12)) === key;
}

/** The first day there was a Daily Grid: the archive reaches back to it and no further. */
export const DAILY_FIRST = '2026-11-15';

/** A day as people say it: Today, Yesterday, or a short date such as "Nov 10". */
export function dayLabel(key, today = dailyKey()) {
  if (key === today) return 'Today';
  if (key === shiftDay(today, -1)) return 'Yesterday';
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, m - 1, d, 12).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** The same, possessive: "Today's", "Yesterday's", "Nov 10's". */
export function dayPossessive(key, today = dailyKey()) {
  return `${dayLabel(key, today)}'s`;
}

/** The months the archive spans, oldest first, as 'YYYY-MM': from the first daily's month to today's. */
export function archiveMonths(today = dailyKey()) {
  const out = [];
  let [y, m] = DAILY_FIRST.split('-').map(Number);
  const [ty, tm] = String(today).split('-').map(Number);
  do {
    // the first daily's month always (a clock behind it still has an archive to open), then each month up to today's
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  } while (y < ty || (y === ty && m <= tm));
  return out;
}

/** A month as a calendar, Sunday first: rows of seven day keys, null where the month has no day. */
export function calendarWeeks(year, month) {
  const first = new Date(year, month - 1, 1, 12);
  const days = new Date(year, month, 0, 12).getDate();
  const rows = [];
  let row = new Array(first.getDay()).fill(null);
  for (let d = 1; d <= days; d++) {
    row.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    if (row.length === 7) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length) rows.push(row.concat(new Array(7 - row.length).fill(null)));
  return rows;
}

/**
 * A day's standing in the archive: 'future' (not yet), 'before' (before the first daily), 'live' (the grid in
 * progress), 'played' (a score; a day given up is scored as it stands) or 'open' (still to play; an older build's abandoned record, without a score, is open again).
 */
export function dayState(recs, key, today = dailyKey(), live = null) {
  if (key > today) return 'future';
  if (key < DAILY_FIRST) return 'before';
  if (live && live === key) return 'live';
  return dayPlayed(recs, key) ? 'played' : 'open';
}
