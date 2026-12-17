import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyKey, shiftDay, dailySpec, isDailyKey, dailyRecords, dailyTarget } from '../js/daily.js';

test('dailyKey is the local calendar date, zero-padded', () => {
  assert.equal(dailyKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(dailyKey(new Date(2026, 10, 15, 0, 0)), '2026-11-15');
  assert.match(dailyKey(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(isDailyKey('2026-11-15'), true);
  assert.equal(isDailyKey('yesterday'), false);
  assert.equal(isDailyKey(null), false);
  assert.equal(isDailyKey('2026-13-05'), false, 'no thirteenth month');
  assert.equal(isDailyKey('2027-02-30'), false, 'no 30 Feb');
  assert.equal(isDailyKey('2028-02-29'), true, 'a leap day');
});

test('shiftDay crosses month and year ends', () => {
  assert.equal(shiftDay('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftDay('2024-03-01', -1), '2024-02-29');
  assert.equal(shiftDay('2026-01-01', -1), '2025-12-31');
  assert.equal(shiftDay('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDay('2026-11-15', 0), '2026-11-15');
});

test('dailySpec is deterministic, differs by day, and splits sizes about evenly', () => {
  const a = dailySpec('2026-11-15');
  assert.deepEqual(dailySpec('2026-11-15'), a);
  assert.ok([5, 6].includes(a.size));
  assert.ok(a.seed >= 0 && a.seed < 2 ** 32 && a.drawSeed >= 0 && a.drawSeed < 2 ** 32);
  const b = dailySpec('2026-11-16');
  assert.notEqual(a.seed, b.seed);
  assert.notEqual(a.drawSeed, b.drawSeed);
  let sixes = 0;
  let key = '2026-01-01';
  for (let i = 0; i < 365; i++) {
    if (dailySpec(key).size === 6) sixes++;
    key = shiftDay(key, 1);
  }
  assert.ok(sixes > 365 * 0.4 && sixes < 365 * 0.6, `${sixes} of 365 days are 6x6`);
});

test('dailyRecords merges the per-day map with the old single field; dailyTarget offers today, then yesterday, then nothing', () => {
  assert.deepEqual(dailyRecords(undefined), {});
  assert.deepEqual(dailyRecords({ daily: { day: '2026-11-14', size: 5, score: 50 } }), { '2026-11-14': { day: '2026-11-14', size: 5, score: 50 } });
  const word = { daily: { day: '2026-11-13', size: 5, score: 50 }, dailies: { '2026-11-15': { size: 6, score: 44 }, nope: { size: 5, score: 1 } } };
  assert.deepEqual(Object.keys(dailyRecords(word)).sort(), ['2026-11-13', '2026-11-15']);
  assert.equal(dailyTarget({}, '2026-11-15'), '2026-11-15'); // nothing played: today
  assert.equal(dailyTarget(word, '2026-11-15'), '2026-11-14'); // today done, yesterday missed: yesterday
  assert.equal(dailyTarget({ dailies: { '2026-11-15': { score: 1 }, '2026-11-14': { score: null, abandoned: true } } }, '2026-11-15'), '2026-11-14'); // today done, yesterday given up: yesterday is open again
  assert.equal(dailyTarget({ dailies: { '2026-11-15': { score: 1 }, '2026-11-14': { score: 0 } } }, '2026-11-15'), null); // both scored (a zero counts): wait
  assert.equal(dailyTarget({ dailies: { '2026-11-14': { score: 9 } } }, '2026-11-15'), '2026-11-15'); // yesterday done, today not: today
});

test('the archive: day names, the months it spans, a month as weeks, and each day\'s standing', async () => {
  const { DAILY_FIRST, dayLabel, dayPossessive, archiveMonths, calendarWeeks, dayState } = await import('../js/daily.js');
  assert.equal(DAILY_FIRST, '2026-11-15');
  assert.equal(dayLabel('2026-11-28', '2026-11-28'), 'Today');
  assert.equal(dayLabel('2026-11-27', '2026-11-28'), 'Yesterday');
  assert.match(dayLabel('2026-11-10', '2026-11-28'), /10/);
  assert.equal(dayPossessive('2026-11-28', '2026-11-28'), "Today's");
  assert.deepEqual(archiveMonths('2026-11-28'), ['2026-11']);
  assert.deepEqual(archiveMonths('2026-10-20'), ['2026-11'], 'a clock behind the first daily still has the first month to open');
  assert.deepEqual(archiveMonths('2027-01-05'), ['2026-11', '2026-12', '2027-01']);
  const nov = calendarWeeks(2026, 11);
  assert.equal(nov[0][0], '2026-11-01', 'November 2026 starts on a Sunday');
  assert.equal(nov.flat().filter(Boolean).length, 30);
  assert.ok(nov.every((row) => row.length === 7));
  const dec = calendarWeeks(2026, 12);
  assert.equal(dec[0][2], '2026-12-01', 'December 2026 starts on a Tuesday');
  assert.equal(dec.flat().filter(Boolean).length, 31);
  assert.equal(dec[dec.length - 1].filter(Boolean).length > 0, true);
  const recs = { '2026-11-20': { size: 5, score: 120 }, '2026-11-21': { size: 6, score: null, abandoned: true } };
  assert.equal(dayState(recs, '2026-11-29', '2026-11-28'), 'future');
  assert.equal(dayState(recs, '2026-11-14', '2026-11-28'), 'before');
  assert.equal(dayState(recs, '2026-11-15', '2026-11-28'), 'open');
  assert.equal(dayState(recs, '2026-11-20', '2026-11-28'), 'played');
  assert.equal(dayState(recs, '2026-11-21', '2026-11-28'), 'open', 'a grid given up is open again');
  assert.equal(dayState(recs, '2026-11-22', '2026-11-28', '2026-11-22'), 'live');
  assert.equal(dayState(recs, '2026-11-28', '2026-11-28'), 'open');
});
