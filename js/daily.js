// The daily grid: one board a day, the same for everyone, 5x5 or 6x6 as the day decides. The day is the
// player's local calendar date (like most daily puzzles), written YYYY-MM-DD; everything about the board is
// hashed from that key, so no server is needed to agree on it. Pure helpers, used by the game, the home
// screen and the leaderboard.

import { hashString } from './rng.js';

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

/** A day's grid: its size (an even chance of 5 or 6), the seed its letters are dealt from and the seed its draws follow. */
export function dailySpec(key) {
  const size = (hashString(`gridlock-daily-size:${key}`) >>> 8) & 1 ? 6 : 5;
  return { key, size, seed: hashString(`gridlock-daily-board:${key}`), drawSeed: hashString(`gridlock-daily-draws:${key}`) };
}

/**
 * The days this device has played (or given up), as a map key → { size, score, abandoned, at }, from the
 * word stats: the dailies map, plus the single daily field older saves kept.
 */
export function dailyRecords(word) {
  const out = {};
  if (word && word.daily && isDailyKey(word.daily.day)) out[word.daily.day] = word.daily;
  if (word && word.dailies && typeof word.dailies === 'object') for (const [k, v] of Object.entries(word.dailies)) if (isDailyKey(k) && v) out[k] = v;
  return out;
}

/** Whether a day's grid has been played to a score (a grid given up has none, and stays open to play). */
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

/** True for a well-formed key. */
export function isDailyKey(key) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(key));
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
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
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
 * progress), 'played' (a score) or 'open' (still to play; a grid given up without a score is open again).
 */
export function dayState(recs, key, today = dailyKey(), live = null) {
  if (key > today) return 'future';
  if (key < DAILY_FIRST) return 'before';
  if (live && live === key) return 'live';
  return dayPlayed(recs, key) ? 'played' : 'open';
}
