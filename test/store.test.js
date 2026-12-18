import test from 'node:test';
import assert from 'node:assert/strict';
import { loadStore, defaultStore, migrateDailies, migrateScoreBoards, DAILY_EPOCH, LB_EPOCH, STORAGE_KEY } from '../js/game.js';
import { dailySpec } from '../js/daily.js';

const storageOf = (obj) => ({ getItem: (k) => (k === STORAGE_KEY ? JSON.stringify(obj) : null), setItem() {} });

test('a fresh store is on the current daily epoch; an old save\'s daily days open again, its daily in progress, pending daily, perk-run score and level posts and the cached daily, perk score and level boards go, the rest stays', () => {
  assert.equal(defaultStore().word.dailyEpoch, DAILY_EPOCH);
  const old = {
    word: { gamesPlayed: 9, best: 120, history: [{ daily: '2026-11-20', score: 90 }], dailies: { '2026-11-20': { size: 5, score: 90, at: 'x' }, '2026-11-21': { size: 6, score: null, abandoned: true } }, daily: { day: '2026-11-20', size: 5, score: 90 }, bestLevel: 4 },
    dailyGame: { mode: 'daily', daily: '2026-11-22', state: {} },
    wordGame: { mode: 'levels', level: 3 },
    leaderboard: { playerId: 'p1', name: 'Ann', status: 'named', pending: [{ kind: 'daily', day: '2026-11-20', size: 5, value: 90 }, { kind: 'score', size: 5, perks: false, value: 140 }, { kind: 'score', size: 6, perks: true, value: 170 }, { kind: 'level', size: 5, perks: true, value: 9 }], removals: [], rename: null },
    lbCache: { 'daily:2026-11-20': { rows: [1] }, 'score:5:plain': { rows: [2] }, 'score:6:perks': { rows: [3] }, 'level:5:perks': { rows: [4] } },
  };
  const s = loadStore(storageOf(old));
  assert.deepEqual(s.word.dailies, {});
  assert.equal(s.word.daily, undefined);
  assert.equal(s.dailyGame, null);
  assert.equal(s.word.dailyEpoch, DAILY_EPOCH);
  assert.deepEqual(s.leaderboard.pending, [{ kind: 'score', size: 5, perks: false, value: 140 }]); // a perk run's score would read as a twisted daily's on the Twist board now; the level boards are gone
  assert.deepEqual(Object.keys(s.lbCache), ['score:5:plain']);
  // untouched: the history, the stats, the other games, the identity
  assert.equal(s.word.history.length, 1);
  assert.equal(s.word.gamesPlayed, 9);
  assert.equal(s.word.bestLevel, 4);
  assert.deepEqual(s.wordGame, { mode: 'levels', level: 3 });
  assert.equal(s.leaderboard.name, 'Ann');
  // a save already on the epoch keeps its days
  const done = { word: { dailyEpoch: DAILY_EPOCH, dailies: { '2026-12-01': { size: 6, score: 80 } } }, dailyGame: { mode: 'daily' } };
  const t = loadStore(storageOf(done));
  assert.deepEqual(t.word.dailies, { '2026-12-01': { size: 6, score: 80 } });
  assert.deepEqual(t.dailyGame, { mode: 'daily' });
  // a save with no word stats at all is migrated without losing anything
  const n = loadStore(storageOf({ gamesPlayed: 2 }));
  assert.equal(n.gamesPlayed, 2);
  assert.equal(n.word.dailyEpoch, DAILY_EPOCH);
  assert.deepEqual(n.word.dailies, {});
  // the helper on its own, with the parts missing
  const bare = migrateDailies({ word: {}, leaderboard: {}, lbCache: null });
  assert.deepEqual(bare.word.dailies, {});
  assert.equal(bare.word.dailyEpoch, DAILY_EPOCH);
  // the per-board bests of the old daily grids go (their seeds are the new grids' seeds); other boards' bests stay
  const d20 = dailySpec('2026-11-20');
  const d21 = dailySpec('2026-11-21');
  const withBoards = migrateDailies({ word: { boards: { [`${d20.seed}:${d20.drawSeed}`]: 80, [`${d21.seed}:${d21.drawSeed}`]: 70, '12345:6789': 50 } }, leaderboard: {}, lbCache: {} }, '2026-11-20');
  assert.deepEqual(withBoards.word.boards, { [`${d21.seed}:${d21.drawSeed}`]: 70, '12345:6789': 50 }, 'the days up to today are dropped, a later day and a free board stay');
});

test('a save already on the daily epoch but from before the Twist board was kept per twist drops its twistless Twist posts and caches once, posts the twist bests again, and keeps its days', () => {
  assert.equal(defaultStore().lbEpoch, LB_EPOCH);
  const old = {
    word: { gamesPlayed: 2, best: 100, history: [], dailies: { '2026-12-14': { size: 5, score: 58, at: 'x' } }, dailyEpoch: DAILY_EPOCH },
    leaderboard: { playerId: 'p1', name: 'Ann', status: 'named', pending: [{ kind: 'score', size: 6, perks: true, value: 170 }, { kind: 'daily', day: '2026-12-14', size: 5, value: 58 }, { kind: 'level', size: 6, perks: true, value: 7 }], removals: [], rename: null },
    lbCache: { 'score:6:perks': { rows: [1] }, 'score:5:perks:heavy': { rows: [5] }, 'daily:2026-12-14': { rows: [2] }, 'level:6:perks': { rows: [3] }, 'score:5:plain': { rows: [4] } },
  };
  const s = loadStore(storageOf(old));
  assert.deepEqual(s.word.dailies, { '2026-12-14': { size: 5, score: 58, at: 'x' } }, 'the daily migration does not run again');
  assert.deepEqual(s.leaderboard.pending, [{ kind: 'daily', day: '2026-12-14', size: 5, value: 58 }], 'a Twist post naming no twist goes, and so does a level post; no twist best, nothing to post again');
  assert.deepEqual(Object.keys(s.lbCache), ['daily:2026-12-14', 'score:5:plain'], 'the Twist boards without a twist and the level boards leave the cache');
  // a save that carried an older marker is migrated too, and gets the current one
  const older = loadStore(storageOf({ ...old, lbEpoch: 2 }));
  assert.equal(older.leaderboard.pending.length, 1);
  // a save on epoch 3 (the twists, but the level boards still fed) loses its level post too
  const three = loadStore(storageOf({ ...old, lbEpoch: 3 }));
  assert.deepEqual(three.leaderboard.pending.map((p) => p.kind), ['daily']);
  assert.equal(three.lbEpoch, LB_EPOCH);
  assert.equal(older.lbEpoch, LB_EPOCH);
  // a save on both epochs is left alone
  const done = loadStore(storageOf({ ...old, lbEpoch: LB_EPOCH }));
  assert.equal(done.leaderboard.pending.length, 3);
  assert.equal(Object.keys(done.lbCache).length, 5);
  // the twist bests are rebuilt from the boards that may post (a Free Play board and a daily grid with a twist, at their best per size and
  // twist), leaving out a run's board (the 17 Dec build let a run carry a twist), a board from a link and a stored best the history does not
  // support; every Twist post waiting goes and the rebuilt bests are queued again, one per size and twist; the plain post stays
  const twisted = migrateScoreBoards({
    word: {
      twistBests: { '6:heavy': 170, '5:sticker': 0, '5:long-haul': 300 },
      history: [
        { mode: 'free', size: 5, score: 90, twist: 'long-haul' }, { mode: 'daily', size: 5, score: 120, twist: 'long-haul', daily: '2026-12-14' }, { mode: 'daily', size: 6, score: 130, twist: 'heavy', daily: '2026-12-16' },
        { mode: 'levels', size: 5, level: 2, score: 300, twist: 'long-haul' }, { mode: 'free', size: 5, score: 200, twist: 'sticker', shared: true },
      ],
    },
    leaderboard: { status: 'named', pending: [{ kind: 'score', size: 6, perks: true, value: 150 }, { kind: 'score', size: 5, perks: false, value: 140 }, { kind: 'score', size: 5, perks: true, twist: 'long-haul', value: 300 }] },
    lbCache: {},
  });
  assert.deepEqual(twisted.word.twistBests, { '5:long-haul': 120, '6:heavy': 130 });
  assert.deepEqual(twisted.leaderboard.pending, [
    { kind: 'score', size: 5, perks: false, value: 140 },
    { size: 5, kind: 'score', perks: true, twist: 'long-haul', value: 120 },
    { size: 6, kind: 'score', perks: true, twist: 'heavy', value: 130 },
  ]);
  const anon = migrateScoreBoards({ word: { twistBests: { '6:heavy': 170 }, history: [{ mode: 'free', size: 6, score: 170, twist: 'heavy' }] }, leaderboard: { status: 'anonymous', pending: [{ kind: 'score', size: 6, perks: true, value: 150 }] }, lbCache: {} });
  assert.deepEqual(anon.leaderboard.pending, [], 'a player without a name posts nothing');
  assert.deepEqual(anon.word.twistBests, { '6:heavy': 170 }, 'the bests are rebuilt all the same');
  // the 18 Dec build's marks of days opened again by a reset: the days with a record are queued again (the server keeps the greater score) and the marks go
  const reopened = migrateScoreBoards({ word: { dailies: { '2026-12-12': { size: 6, score: 70, at: 'x' }, '2026-12-14': { size: 5, score: null, abandoned: true } }, dailyPosted: { '2026-12-12': 50, '2026-12-13': 70, '2026-12-14': 40 } }, leaderboard: { status: 'named', pending: [] }, lbCache: {} });
  assert.deepEqual(reopened.leaderboard.pending, [{ kind: 'daily', day: '2026-12-12', size: 6, value: 70 }], 'only a day with a score is posted again');
  assert.equal(reopened.word.dailyPosted, undefined);
  const reopenedAnon = migrateScoreBoards({ word: { dailies: { '2026-12-12': { size: 6, score: 70, at: 'x' } }, dailyPosted: { '2026-12-12': 50 } }, leaderboard: { status: 'anonymous', pending: [] }, lbCache: {} });
  assert.deepEqual([reopenedAnon.leaderboard.pending, reopenedAnon.word.dailyPosted], [[], undefined]);
  assert.equal(reopenedAnon.word.best6, undefined, 'a twisted day (12 Dec is Short Stack) leaves the personal best alone: its twist best is rebuilt from the history');
  // a plain day (13 Dec) played again under that build never raised the personal best nor reached the Base board: the migration does both
  const plainUp = migrateScoreBoards({ word: { best: 60, dailies: { '2026-12-13': { size: 5, score: 70, at: 'x' } }, dailyPosted: { '2026-12-13': 50 } }, leaderboard: { status: 'named', pending: [] }, lbCache: {} });
  assert.equal(plainUp.word.best, 70);
  assert.deepEqual(plainUp.leaderboard.pending, [{ kind: 'daily', day: '2026-12-13', size: 5, value: 70 }, { size: 5, kind: 'score', perks: false, value: 70 }]);
  const plainUnder = migrateScoreBoards({ word: { best: 90, dailies: { '2026-12-13': { size: 5, score: 70, at: 'x' } }, dailyPosted: { '2026-12-13': 50 } }, leaderboard: { status: 'named', pending: [] }, lbCache: {} });
  assert.equal(plainUnder.word.best, 90, 'a day under the personal best leaves it');
  assert.deepEqual(plainUnder.leaderboard.pending, [{ kind: 'daily', day: '2026-12-13', size: 5, value: 70 }]);
  // the helper alone, on a bare store
  const bare = migrateScoreBoards({ leaderboard: {}, lbCache: null });
  assert.equal(bare.lbEpoch, LB_EPOCH);
});
