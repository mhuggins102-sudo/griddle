import test from 'node:test';
import assert from 'node:assert/strict';
import { TWISTS, TWIST_BY_ID, monthPlan, dailySpec, dailyTwist, applyDailyTwist, twistTag, shiftDay, DAILY_FIRST, pickTwist } from '../js/daily.js';
import { createWordState, dealLetters, perkExtras, lockWord, findWordAt, parseDictionary } from '../js/words.js';
import { PREMIUM_SQUARES } from '../js/relics.js';
import { readFileSync } from 'node:fs';

const dict = parseDictionary(readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8'));

const count = (plan, pred) => Object.values(plan).filter(pred).length;
const byTwist = (plan, size) => Object.values(plan).filter((d) => d.size === size && d.twist).map((d) => d.twist);

test('the catalogue has no prototype: an object property name is no twist', () => {
  for (const k of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) assert.equal(TWIST_BY_ID[k], undefined, k);
  assert.equal(TWIST_BY_ID['long-haul'].name, 'Long Haul');
});

test('the catalogue: eleven twists, each with a name, a tag and a text by board size', () => {
  assert.equal(TWISTS.length, 11);
  assert.deepEqual(TWISTS.map((t) => t.id).sort(), ['bonus-line', 'crossroads', 'diagonal', 'double-word', 'heavy', 'long-haul', 'open-field', 'power-pair', 'premium-squares', 'short-stack', 'sticker']);
  for (const t of TWISTS) for (const n of [5, 6]) {
    assert.ok(t.name && t.tag(n) && t.text(n), t.id);
    assert.ok(t.text(n).endsWith('.'), `${t.id} text ends in a full stop`);
  }
  assert.equal(TWIST_BY_ID.heavy.name, 'Heavy Hitters');
  assert.equal(TWIST_BY_ID['long-haul'].tag(6), '+8 for every 6-letter word');
});

test('the month plan: half the days each size, four in fifteen of each size plain, every twist once a size (a short month takes a subset), the same on every device', () => {
  // the first month: 16 days from the 15th
  const nov = monthPlan('2026-11');
  assert.equal(Object.keys(nov).length, 16);
  assert.ok(!nov['2026-11-14'] && nov[DAILY_FIRST]);
  assert.equal(count(nov, (d) => d.size === 5), 8);
  assert.equal(count(nov, (d) => d.size === 6), 8);
  for (const size of [5, 6]) {
    const twists = byTwist(nov, size);
    assert.equal(twists.length, 6, `${size}x${size}: six twisted days of eight`);
    assert.equal(new Set(twists).size, 6, 'each a different twist');
  }
  // a full month of 31: 15 and 16; 11 twists each, so 4 and 5 plain days
  const dec = monthPlan('2026-12');
  assert.equal(Object.keys(dec).length, 31);
  const fives = count(dec, (d) => d.size === 5);
  assert.ok(fives === 15 || fives === 16, `${fives} 5x5 days`);
  for (const size of [5, 6]) {
    const twists = byTwist(dec, size);
    assert.equal(twists.length, 11, `${size}x${size}: every twist once`);
    assert.deepEqual([...twists].sort(), TWISTS.map((t) => t.id).sort());
  }
  // February: 14 and 14; round(14 * 4 / 15) = 4 plain, 10 twists each
  const feb = monthPlan('2027-02');
  assert.equal(Object.keys(feb).length, 28);
  assert.equal(count(feb, (d) => d.size === 6), 14);
  for (const size of [5, 6]) assert.equal(new Set(byTwist(feb, size)).size, 10, `${size}x${size}: ten different twists`);
  // deterministic (pinned days, since the memo would hand back the same object), and not the same every month
  assert.deepEqual([dec['2026-12-01'], dec['2026-12-03'], dec['2026-12-31']].map((d) => `${d.size}:${d.twist}`), ['6:null', '5:short-stack', '6:open-field']);
  assert.equal(`${monthPlan('2027-01')['2027-01-01'].size}:${monthPlan('2027-01')['2027-01-01'].twist}`, '5:diagonal');
  assert.notDeepEqual(Object.values(monthPlan('2027-01')).map((d) => `${d.size}${d.twist}`), Object.values(dec).map((d) => `${d.size}${d.twist}`));
  // a month before the first daily has no plan; nor does a month that does not exist
  assert.deepEqual(monthPlan('2026-10'), {});
  assert.deepEqual(monthPlan('2026-13'), {});
  assert.deepEqual(monthPlan('2026-00'), {});
  assert.equal(dailySpec('2026-13-05').twist, null);
});

test('dailySpec follows the plan: size and twist from the month, letters and draws still from the day; a day before the first daily has no twist', () => {
  const a = dailySpec('2026-12-14');
  assert.equal(a.size, monthPlan('2026-12')['2026-12-14'].size);
  assert.equal(a.twist, monthPlan('2026-12')['2026-12-14'].twist);
  assert.deepEqual(dailySpec('2026-12-14'), a);
  assert.ok(a.seed >= 0 && a.seed < 2 ** 32 && a.drawSeed >= 0 && a.drawSeed < 2 ** 32);
  assert.notEqual(a.seed, dailySpec('2026-12-15').seed);
  const old = dailySpec('2026-10-01');
  assert.equal(old.twist, null);
  assert.ok([5, 6].includes(old.size));
  const tw = dailyTwist('2026-12-14');
  assert.equal(tw, a.twist ? TWIST_BY_ID[a.twist] : null);
  assert.equal(dailyTwist('2026-12-14').id, 'long-haul', 'Dec 14 2026 is a Long Haul day in the plan');
  assert.equal(dailyTwist('2026-10-01'), null);
  // across a whole month, every day with a twist names one from the catalogue
  let key = '2026-12-01';
  for (let i = 0; i < 31; i++) {
    const s = dailySpec(key);
    assert.ok(s.twist === null || TWIST_BY_ID[s.twist], key);
    key = shiftDay(key, 1);
  }
});

/** A board dealt as the day's, with the twist forced to `twist` for the test. */
function boardWith(key, size, twist) {
  const spec = { ...dailySpec(key), size, twist };
  const { board, bag } = dealLetters(spec.seed, size);
  const state = createWordState(board, bag, spec.drawSeed);
  applyDailyTwist(state, spec);
  return { spec, state };
}

test('the twists land on the board: flags with their daily figures, and the placed ones hashed from the day on distinct tiles', () => {
  const { state: plain } = boardWith('2026-12-01', 5, null);
  assert.equal(plain.perk, undefined, 'no twist, no perk record');
  const flags = {
    diagonal: (p) => p.diagonal === true,
    'open-field': (p) => p.openField === true && p.openFieldPts === 5,
    crossroads: (p) => p.crossroads === true && p.crossroadsPts === 3,
    'short-stack': (p) => p.shortStack === true && p.shortStackPts === 5,
    'long-haul': (p) => p.longHaul === true,
    heavy: (p) => p.heavy === true,
  };
  for (const [id, ok] of Object.entries(flags)) {
    const { state } = boardWith('2026-12-01', 5, id);
    assert.ok(ok(state.perk), id);
    assert.deepEqual(state.perk.squares, {});
    assert.equal(state.perk.doubleWord, null);
    assert.equal(state.perk.bonusLine, null);
  }
  for (const size of [5, 6]) {
    const n = size === 6 ? 2 : 1;
    const pp = boardWith('2026-12-02', size, 'power-pair').state.perk;
    assert.equal(Object.values(pp.squares).filter((m) => m === 2).length, n);
    assert.equal(Object.values(pp.squares).filter((m) => m === 3).length, n);
    assert.ok(Object.values(pp.squareCard).every((c) => c === 'power-pair'));
    const ps = boardWith('2026-12-02', size, 'premium-squares').state.perk;
    assert.deepEqual(ps.squares, Object.fromEntries(Object.entries(PREMIUM_SQUARES[size])));
    const st = boardWith('2026-12-02', size, 'sticker').state.perk;
    assert.equal(Object.keys(st.stickers).length, n);
    assert.ok(Object.values(st.stickers).every((v) => v === 5));
    const dw = boardWith('2026-12-02', size, 'double-word').state.perk;
    assert.ok(Number.isInteger(dw.doubleWord) && dw.doubleWord >= 0 && dw.doubleWord < size * size);
    if (size === 6) assert.ok(Number.isInteger(dw.tripleWord) && dw.tripleWord !== dw.doubleWord, 'a W×3 tile too, elsewhere');
    if (size === 6) for (let i = 1; i <= 40; i++) { // never on the W×2's row, column or diagonals: no word runs through both
      const q = boardWith(`2027-01-${String(i % 28 + 1).padStart(2, '0')}`, 6, 'double-word').state.perk;
      const [ra, ca, rb, cb] = [Math.floor(q.doubleWord / 6), q.doubleWord % 6, Math.floor(q.tripleWord / 6), q.tripleWord % 6];
      assert.ok(ra !== rb && ca !== cb && ra - ca !== rb - cb && ra + ca !== rb + cb, `${q.doubleWord} and ${q.tripleWord} share a line`);
    }
    else assert.equal(dw.tripleWord, null);
    const bl = boardWith('2026-12-02', size, 'bonus-line').state.perk;
    assert.ok(['row', 'col'].includes(bl.axis = bl.bonusLine.axis) && bl.bonusLine.index >= 0 && bl.bonusLine.index < size);
  }
  // the same day lands the same way; another day differently (over a few days at least one differs)
  const a = boardWith('2026-12-03', 6, 'power-pair').state.perk.squares;
  assert.deepEqual(boardWith('2026-12-03', 6, 'power-pair').state.perk.squares, a);
  const others = ['2026-12-04', '2026-12-05', '2026-12-06'].map((k) => JSON.stringify(boardWith(k, 6, 'power-pair').state.perk.squares));
  assert.ok(others.some((o) => o !== JSON.stringify(a)));
});

test('the rule line names the twist: the figures by size, the Bonus Line its line', () => {
  const { spec, state } = boardWith('2026-12-07', 6, 'bonus-line');
  const { axis, index } = state.perk.bonusLine;
  assert.equal(twistTag(spec, state), `+10 for every word along ${axis === 'row' ? 'row' : 'column'} ${index + 1}`);
  assert.equal(twistTag({ ...spec, twist: 'long-haul' }, state), '+8 for every 6-letter word');
  assert.equal(twistTag({ ...spec, twist: 'double-word' }, state), 'the first word through W×2 scores its letters twice, through W×3 three times');
  assert.equal(twistTag({ ...spec, size: 5, twist: 'double-word' }, state), 'W×2: the first word through it scores its letters twice');
  assert.equal(twistTag({ ...spec, twist: null }, state), '');
});

test('pickTwist draws a twist from the catalogue, never the one excluded; a Free Play twist lays the same board from the same key', () => {
  const ids = TWISTS.map((t) => t.id);
  for (let i = 0; i < 40; i++) assert.ok(ids.includes(pickTwist()));
  for (let i = 0; i < 40; i++) assert.notEqual(pickTwist('heavy'), 'heavy');
  assert.equal(pickTwist(null, () => 0), ids[0]);
  assert.equal(pickTwist(null, () => 0.999999), ids[ids.length - 1]);
  assert.equal(pickTwist(ids[0], () => 0), ids[1], 'the pool closes over the one excluded');
  assert.equal(pickTwist('nonesuch', () => 1), ids[ids.length - 1], 'a value at the edge still lands in the pool');
  // a Free Play board's twist is laid from its draw seed as a key, so a replay or a shared link lays it on the same cells
  const board = 'QUIZABCDEFGHIJKLMNOPRSTUV'.split('');
  const lay = (key) => applyDailyTwist(createWordState(board.slice(), { A: 1 }, 77), { key, size: 5, twist: 'sticker' }).perk.stickers;
  assert.deepEqual(lay('77'), lay('77'));
  assert.equal(Object.keys(lay('77')).length, 1);
  const cells = new Set(['77', '78', '79', '80', '81', '82'].map((k) => Object.keys(lay(k))[0]));
  assert.ok(cells.size > 1, 'another key lands the sticker elsewhere');
});

test('a twisted daily scores through the engine: Heavy Hitters doubles the heavy letters, a Gold Sticker pays every word through it', () => {
  const spec = { ...dailySpec('2026-12-08'), size: 5, twist: 'heavy' };
  const state = createWordState('QUIZABCDEFGHIJKLMNOPRSTUV'.split(''), { A: 1 }, spec.drawSeed);
  applyDailyTwist(state, spec);
  assert.deepEqual(perkExtras(state, [0, 1, 2, 3]), [{ card: 'heavy', pts: 20 }]);
  const next = lockWord(state, findWordAt(state, dict, 0, 3));
  assert.equal(next.perkPoints, 20);
  assert.deepEqual(next.perk.log, [{ card: 'heavy', pts: 20, word: 'QUIZ' }]);
  const sticky = createWordState('QUIZABCDEFGHIJKLMNOPRSTUV'.split(''), { A: 1 }, spec.drawSeed);
  sticky.perk = { stickers: { 1: 5 } };
  assert.deepEqual(perkExtras(sticky, [0, 1, 2, 3]), [{ card: 'sticker', pts: 5 }]);
});
