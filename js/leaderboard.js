// GridLock leaderboard: the score boards (5x5 and 6x6; Base for plain boards, Twist for boards played with a
// twist, kept per twist and read as one board or twist by twist), the level boards (with and without perk cards)
// and one board per day for the daily grid, each a top 10 kept in Supabase and read and written with plain fetch
// through the functions in supabase/schema.sql. The player is a random id made on the device plus a chosen name; results wait in
// an outbox until the player has a name and the network is there. A player who stays anonymous sends
// nothing. Replays never count.

import { SUPABASE_URL, SUPABASE_KEY } from './leaderboard-config.js';
import { openSheet, closeSheet, trapTab } from './sheet.js';
import { dailyKey, shiftDay, dailySpec, isDailyKey, dailyRecords, dayPossessive, dayLabel as dayName, dayPlayed, archiveMonths, calendarWeeks, DAILY_FIRST, TWISTS, TWIST_BY_ID } from './daily.js';

export const NAME_MAX = 16;
export const TOP_N = 10;
const PROMPT_DELAY_MS = 700; // the result shows first, then the question
const RPC_TIMEOUT_MS = 10000; // a stalled request is given up, and tried again later
export const CACHE_MAX = 64; // boards kept on the device so the sheet opens with its rows already there: the ten the switches reach, and archive days
const FRESH_MS = 60000; // a board fetched this recently is not prefetched again

/**
 * A name as the server keeps it: control and invisible characters (zero-width spaces, joiners, direction
 * marks, soft hyphens, the byte-order mark) dropped, every kind of whitespace collapsed to one space,
 * trimmed, at most NAME_MAX characters; null if nothing is left. clean_name in supabase/schema.sql does the same.
 */
export function cleanName(raw) {
  const s = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff]/g, '')
    .replace(/[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g, ' ')
    .trim();
  return Array.from(s).slice(0, NAME_MAX).join('').trim() || null; // counted in characters, as the server does
}

/**
 * The identity and outbox as stored under store.leaderboard. status: 'unasked' | 'named' | 'anonymous';
 * pending holds results waiting to go out; removals holds player ids whose rows still have to come down
 * (a player who went anonymous or was forgotten while the network was away); rename is a new name not yet
 * on every row.
 */
export function defaultIdentity() {
  return { playerId: null, name: null, status: 'unasked', pending: [], removals: [], rename: null };
}

/**
 * Put a result in the outbox, in place: one entry per board (size, kind, perks, and the twist on the Twist
 * board), the highest value wins. An entry from before the perk boards has no perks flag and belongs to the
 * plain boards; a Twist entry names its twist or goes nowhere. Returns true if anything changed.
 */
export function queueResult(pending, entry) {
  if (!entry || typeof entry.value !== 'number' || !(entry.value >= 0)) return false;
  if (entry.kind === 'daily') {
    if (!isDailyKey(entry.day)) return false;
    const fresh = { kind: 'daily', day: entry.day, size: entry.size, value: entry.value };
    const i = pending.findIndex((e) => e.kind === 'daily' && e.day === entry.day);
    if (i < 0) {
      pending.push(fresh);
      return true;
    }
    if (entry.value <= pending[i].value) return false;
    pending[i] = fresh;
    return true;
  }
  const perks = !!entry.perks;
  const twist = entry.kind === 'score' && perks ? entry.twist : null; // the Twist board keeps a row per twist
  if (entry.kind === 'score' && perks && !TWIST_BY_ID[twist]) return false;
  const fresh = { size: entry.size, kind: entry.kind, perks, value: entry.value };
  if (twist) fresh.twist = twist;
  const i = pending.findIndex((e) => e.size === entry.size && e.kind === entry.kind && !!e.perks === perks && (e.twist || null) === twist);
  if (i < 0) {
    pending.push(fresh);
    return true;
  }
  if (entry.value <= pending[i].value) return false;
  pending[i] = fresh;
  return true;
}

/**
 * Bring the per-size counters up to what the recent history proves. Stores from before the counters only
 * had a global top level across both sizes (bestReached, bestLevel); that figure cannot be told apart by
 * size, so it is neither shown per size nor posted to a board. Returns true if a counter moved.
 */
export function seedReached(word) {
  if (!word) return false;
  let moved = false;
  for (const perks of [false, true]) {
    const proven = bestReachedBySize(word, perks);
    for (const size of [5, 6]) {
      const key = reachedKey(size, perks);
      if ((word[key] || 0) < proven[size]) {
        word[key] = proven[size];
        moved = true;
      }
    }
  }
  return moved;
}

/** The stats field holding the highest level reached on one board size: bestReached5/6 for plain runs, bestReachedPerks5/6 for runs with perk cards. */
export function reachedKey(size, perks = false) {
  return `bestReached${perks ? 'Perks' : ''}${size}`;
}

/** The highest level reached per board size, from the per-size counters and the recent history; the plain runs and the perk runs each keep their own ladder (a Relics run's boards belong to neither: bestReachedRelics5/6 is kept at the finish). */
export function bestReachedBySize(word, perks = false) {
  const out = { 5: word?.[reachedKey(5, perks)] || 0, 6: word?.[reachedKey(6, perks)] || 0 };
  for (const g of word?.history || []) {
    if (g.mode !== 'levels' || g.relics || !!g.perks !== perks) continue;
    const size = g.size === 6 ? 6 : 5;
    out[size] = Math.max(out[size], g.passed ? g.level + 1 : g.level);
  }
  return out;
}

/** The best score of a board played with perk cards, per size: the stored figure (bestPerks5/6) or what the recent history shows; null when there is none. */
export function bestPerkScore(word, size) {
  let best = word?.[`bestPerks${size}`];
  if (!(best >= 0)) best = null;
  for (const g of word?.history || []) {
    if (!g.perks || (g.size === 6 ? 6 : 5) !== size || !(g.score >= 0)) continue;
    if (best == null || g.score > best) best = g.score;
  }
  return best;
}

/**
 * The best score per board size and twist, 'size:twist' → score (a daily grid's twist or one chosen under Free Play):
 * the stored figures (word.twistBests, kept at each finish) and what the recent history shows, so a best outlives the
 * history. Only twists the catalogue knows count. The keys come sorted.
 */
export function bestTwistScores(word) {
  const out = {};
  const take = (size, twist, score) => {
    if (!TWIST_BY_ID[twist] || typeof score !== 'number' || !(score >= 0)) return;
    const k = `${size === 6 ? 6 : 5}:${twist}`;
    if (out[k] == null || score > out[k]) out[k] = score;
  };
  for (const [k, v] of Object.entries(word?.twistBests || {})) {
    const [size, twist] = String(k).split(':');
    take(Number(size), twist, v);
  }
  for (const g of word?.history || []) if (g && g.twist && !g.shared && g.mode !== 'levels') take(g.size, g.twist, g.score); // a board from a link never posts, nor a run's board (an older build let a run carry a twist)
  return Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
}

/** The best score of a board played with any twist, per size: the stored figure (bestTwist5/6) or the best of the twists' own; null when there is none. */
export function bestTwistScore(word, size) {
  let best = word?.[`bestTwist${size}`];
  if (!(best >= 0)) best = null;
  for (const [k, v] of Object.entries(bestTwistScores(word))) {
    if (Number(k.split(':')[0]) !== size) continue;
    if (best == null || v > best) best = v;
  }
  return best;
}

/**
 * Everything the local stats know that belongs on a board: the best score per size (Base: plain boards and twistless
 * daily grids; Twist: a row per twist, daily grids and Free Play boards alike) and the highest level per size, with
 * and without perk cards (a perk run posts its levels, not its scores).
 */
export function localBests(word) {
  const out = [];
  if (word?.best != null) out.push({ size: 5, kind: 'score', perks: false, value: word.best });
  if (word?.best6 != null) out.push({ size: 6, kind: 'score', perks: false, value: word.best6 });
  for (const [k, best] of Object.entries(bestTwistScores(word))) {
    const [size, twist] = k.split(':');
    out.push({ size: Number(size), kind: 'score', perks: true, twist, value: best });
  }
  // the levels reached in Multi Round stay on the device: no level board
  // every daily grid played, back to the first (an archive day joins its day's board); a day given up is scored as it stands, an older build's abandoned record has no score
  const recs = dailyRecords(word);
  const floor = DAILY_FIRST;
  for (const day of Object.keys(recs).sort()) {
    const d = recs[day];
    if (day >= floor && typeof d.score === 'number' && d.score >= 0) out.push({ kind: 'daily', day, size: d.size === 6 ? 6 : 5, value: d.score });
  }
  return out;
}

/** The key of one board's rows in the cache: the day for a daily grid, else the kind, size and mode (and on the Twist board, the twist shown, when one is: the board of every twist has none). */
export function boardKey({ kind, size = 5, perks = false, day = null, twist = null }) {
  return kind === 'daily' ? `daily:${day}` : `${kind}:${size}:${perks ? 'perks' : 'plain'}${kind === 'score' && perks && twist ? `:${twist}` : ''}`;
}

/** Keep the newest `max` boards in a cache (an object of key → { rows, at, player }); the rest are dropped. Returns the cache. */
export function pruneCache(cache, max = CACHE_MAX) {
  const keys = Object.keys(cache || {});
  if (keys.length > max) for (const k of keys.sort((a, b) => (cache[b].at || 0) - (cache[a].at || 0)).slice(max)) delete cache[k];
  return cache;
}

/** The rows of one board as the sheet lists them: the top 10, then a gap marker and the player's own row if it sits further down. */
export function listRows(rows) {
  const out = [];
  let last = 0;
  for (const r of rows || []) {
    if (r.rank > TOP_N && r.rank > last + 1) out.push({ gap: true });
    out.push(r);
    last = r.rank;
  }
  return out;
}

function randomId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** The leaderboard sheet, the name sheet and the outbox. ctx: { store, saveStore, showToast, boardSize, perksOn, levelBoards }; levelBoards false hides the Top level boards (Multi Round runs stay on the device). */
export function initLeaderboard(ctx) {
  const $ = (sel) => document.querySelector(sel);
  const sheet = $('#leaderboard');
  const nameSheet = $('#lb-name');
  const configured = !!(SUPABASE_URL && SUPABASE_KEY);
  const base = String(SUPABASE_URL).replace(/\/+$/, '');
  const levelBoards = ctx.levelBoards !== false;
  const view = { size: 5, kind: 'daily', perks: false, twist: false, twistId: null, day: 'today', pickedDay: null, fixedDay: null, loadToken: 0 }; // twistId: one twist's rows on the Twist board (null: every twist); pickedDay: the day under Earlier; fixedDay: one day's grid alone, from the result card
  let pickMonth = null; // the month the day picker shows, 'YYYY-MM'
  /** The second mode of the kind on show: the level boards' Advanced (view.perks, from the perk cards setting), the score boards' Twist (view.twist, Base first). */
  const second = () => (view.kind === 'score' ? view.twist : view.perks);
  const inflight = new Map(); // one request per board (and player) at a time: a second asker shares it
  let generation = 0; // bumped when every board's rows become suspect (a rename, a removal): older requests are neither shared nor remembered
  let flushing = null;
  let promptTimer = null;

  function identity() {
    const s = ctx.store;
    if (!s.leaderboard || typeof s.leaderboard !== 'object') s.leaderboard = defaultIdentity();
    const id = s.leaderboard;
    if (!Array.isArray(id.pending)) id.pending = [];
    if (!Array.isArray(id.removals)) id.removals = [];
    if (typeof id.rename !== 'string') id.rename = null;
    if (!['unasked', 'named', 'anonymous'].includes(id.status)) id.status = 'unasked';
    if (id.status === 'named' && !id.playerId) id.playerId = randomId();
    return id;
  }

  async function rpc(name, args) {
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), RPC_TIMEOUT_MS) : null;
    try {
      const res = await fetch(`${base}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', Accept: 'application/json' }, // the public key travels in apikey only
        body: JSON.stringify(args),
        signal: ac ? ac.signal : undefined,
      });
      if (!res.ok) {
        const err = new Error(`${name}: HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Only a request the server examined and refused is final; a missing key, a missing grant, a stale schema cache or a rate limit is tried again. */
  function rejected(err) {
    return err.status === 400 || err.status === 422;
  }

  /**
   * Send what is waiting: removals first, then a pending rename, then results oldest first. An entry the
   * server refused (HTTP 400) is dropped; anything else (no network, a server error, a missing key or grant,
   * a rate limit) keeps it for next time. A daily or Twist entry kept that way does not hold up the plain entries
   * behind it (the daily functions, or the twist column, may not be on the server yet); the others of its kind wait
   * for the next pass. The identity is read afresh at every step, so a reset or a change of mind while a request is
   * in flight is honoured. Resolves to the number of requests that went through.
   */
  function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      let sent = 0;
      const stuck = new Set(); // the shapes of entry the server kept us waiting on this pass ('daily', 'twist'): the plain ones still go
      const shape = (x) => (x.kind === 'daily' ? 'daily' : x.twist ? 'twist' : 'plain');
      const changed = new Set(); // the boards whose rows the requests sent have changed: fetched afresh at the end
      if (!configured) return sent;
      for (;;) {
        const id = identity();
        if (id.removals.length) {
          const gone = id.removals[0];
          try {
            await rpc('remove_player', { p_player: gone });
            sent++;
            changed.add('*'); // rows went from every board
          } catch (err) {
            if (!rejected(err)) break;
          }
          const now = identity();
          const i = now.removals.indexOf(gone);
          if (i >= 0) now.removals.splice(i, 1);
          ctx.saveStore(ctx.store);
          continue;
        }
        if (id.status !== 'named') break;
        if (id.rename) {
          try {
            await rpc('rename_player', { p_player: id.playerId, p_name: id.rename });
            sent++;
            changed.add('*'); // the name on every board
          } catch (err) {
            if (!rejected(err)) break;
          }
          const now = identity();
          if (now === id && now.rename === id.rename) now.rename = null;
          ctx.saveStore(ctx.store);
          continue;
        }
        const e = id.pending.find((x) => !stuck.has(shape(x)));
        if (!e) break;
        try {
          if (e.kind === 'daily') await rpc('submit_daily', { p_player: id.playerId, p_name: id.name, p_day: e.day, p_size: e.size, p_value: e.value });
          else await rpc('submit_score', { p_player: id.playerId, p_name: id.name, p_size: e.size, p_kind: e.kind, p_perks: !!e.perks, p_value: e.value, ...(e.twist ? { p_twist: e.twist } : {}) }); // the twist named only on a Twist entry: a server from before the column still takes the rest
          sent++;
          changed.add(boardKey(e));
          if (e.twist) changed.add(boardKey({ ...e, twist: null })); // the board of every twist changed too
        } catch (err) {
          if (!rejected(err)) {
            if (shape(e) === 'plain') break;
            stuck.add(shape(e)); // the daily functions or the twist column may not be on the server yet: the plain entries behind it still go out
            continue;
          }
        }
        const now = identity();
        if (now !== id) continue; // the identity changed under the request: start over with the new one
        const i = now.pending.indexOf(e);
        if (i >= 0) now.pending.splice(i, 1);
        ctx.saveStore(ctx.store);
      }
      if (changed.has('*')) {
        ctx.store.lbCache = {}; // every board's rows are suspect: forget them and warm the usual ones again
        generation++;
        prefetch(defaultBoards(), { force: true });
      } else if (changed.size) prefetch([...changed], { force: true });
      return sent;
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  /**
   * A board just finished (a Single Round or a daily grid: a Multi Round run's boards are never scored here, they
   * stay on the device). score is its final score; twist is the id of the twist the board was played with (a daily
   * grid's or one chosen under Free Play), whose score goes to the Twist board (the perks flag of the score boards),
   * under that twist, instead of Base; daily is the day key of a daily grid, which goes to that day's board as well;
   * replay marks a replay or retry, which never counts. The first time, the player is asked for a name (prompt false
   * defers that question, for a board scored while leaving the screen); after that results go out.
   */
  function afterBoard({ size, score, twist = null, daily = null, replay = false, prompt = true }) {
    if (replay || !configured) return; // replays never count; without a project there is nothing to post to
    const id = identity();
    if (id.status === 'anonymous') return;
    let changed = queueResult(id.pending, { size, kind: 'score', perks: !!twist, twist: twist || undefined, value: score }); // Base, or the Twist board under the board's twist
    if (daily) changed = queueResult(id.pending, { kind: 'daily', day: daily, size, value: score }) || changed;
    if (changed) ctx.saveStore(ctx.store);
    if (id.status === 'unasked') {
      if (!prompt) return; // a board scored on the way out: the question waits for one whose result is on screen
      clearTimeout(promptTimer);
      promptTimer = setTimeout(() => {
        // the player may have moved on already (new board, home, the tutorial): then the next result asks
        const result = $('#w-result');
        const screen = $('#screen-word');
        if (!result || result.hidden || !screen || screen.hidden || document.querySelector('.sheet:not([hidden]):not(#w-result)')) return;
        openNameSheet();
      }, PROMPT_DELAY_MS);
    } else {
      flush();
    }
  }

  // ---- the name sheet -------------------------------------------------------------------------------

  function openNameSheet() {
    const id = identity();
    const named = id.status === 'named';
    $('#lb-name-title').textContent = named ? 'Your leaderboard name' : id.status === 'anonymous' ? 'Join the leaderboard' : 'Join the leaderboard?';
    $('#lb-name-input').value = named ? id.name : '';
    $('#lb-name-error').hidden = true;
    $('#btn-lb-anon').textContent = named ? 'Remove my name' : id.status === 'anonymous' ? 'Cancel' : 'Stay anonymous';
    $('#btn-lb-save').textContent = named ? 'Save' : 'Post my scores';
    openSheet(nameSheet);
    $('#lb-name-input').focus({ preventScroll: true }); // within the tap, so phones bring the keyboard up
  }

  function closeNameSheet() {
    closeSheet(nameSheet);
  }

  /** The player chose a name: new player or rename. Local bests go out so the boards show them straight away. */
  function saveName() {
    const name = cleanName($('#lb-name-input').value);
    if (!name) {
      const err = $('#lb-name-error');
      err.textContent = `Enter a name of up to ${NAME_MAX} characters`;
      err.hidden = false;
      return;
    }
    const id = identity();
    if (id.status === 'named' && id.name !== name) id.rename = name; // every row takes the new name, retried until it does
    if (!id.playerId) id.playerId = randomId();
    id.name = name;
    id.status = 'named';
    for (const b of localBests(ctx.store.word)) queueResult(id.pending, b);
    ctx.saveStore(ctx.store);
    closeNameSheet();
    flush().then(() => {
      if (sheet && !sheet.hidden) load();
    });
    renderFoot();
  }

  /** Stay (or go back to being) anonymous: nothing is sent, and a named player's rows are taken down. */
  function goAnonymous() {
    const id = identity();
    if (id.status === 'anonymous') {
      closeNameSheet();
      return;
    }
    if (id.status === 'named' && id.playerId) id.removals.push(id.playerId);
    id.status = 'anonymous';
    id.name = null;
    id.playerId = null; // a later join is a fresh player
    id.pending = [];
    ctx.saveStore(ctx.store);
    closeNameSheet();
    renderFoot();
    flush().then(() => {
      if (sheet && !sheet.hidden) load();
    });
  }

  // ---- the leaderboard sheet ------------------------------------------------------------------------

  function renderFoot() {
    const id = identity();
    const b = $('#btn-lb-name');
    b.hidden = !configured;
    if (id.status === 'named') {
      b.textContent = `✎ ${id.name}`;
      b.setAttribute('aria-label', `Playing as ${id.name}. Change your name`);
    } else {
      b.textContent = 'Join';
      b.setAttribute('aria-label', 'Join the leaderboard');
    }
  }

  // ---- the rows kept on the device ------------------------------------------------------------------
  // Every board fetched is remembered in the store (`lbCache`, key → { rows, at, player }), so the sheet opens
  // with the last rows seen and swaps in the fresh ones when they arrive instead of opening blank; the boards
  // the sheet opens on are fetched ahead from the home screen, and a board changed by a result just posted is
  // fetched afresh. The rows carry the player's own marks, so they are kept per player.

  /** The remembered rows of a board as fetched for this player, or null. */
  function cached(key, player) {
    const c = ctx.store.lbCache;
    const e = c && typeof c === 'object' ? c[key] : null;
    return e && Array.isArray(e.rows) && (e.player || null) === (player || null) ? e : null;
  }

  function remember(key, player, rows, started = 0) {
    if (!ctx.store.lbCache || typeof ctx.store.lbCache !== 'object') ctx.store.lbCache = {};
    const e = cached(key, player);
    if (e && e.at > started) return; // a request made later has landed already: its rows are the newer ones
    ctx.store.lbCache[key] = { rows: Array.isArray(rows) ? rows : [], at: Date.now(), player: player || null };
    pruneCache(ctx.store.lbCache);
    ctx.saveStore(ctx.store);
  }

  /** One board's rows from the server, remembered on arrival. A request already in flight for the board is shared, unless `fresh` asks for a new one (the board just changed). */
  function fetchBoard(key, player, { fresh = false } = {}) {
    const tag = `${key}|${player || ''}`;
    const gen = generation;
    const sharing = inflight.get(tag);
    if (!fresh && sharing && sharing.gen === gen) return sharing.p;
    const [kind, a, b, c] = key.split(':');
    const started = Date.now();
    const req = kind === 'daily' ? rpc('get_daily', { p_day: a, p_player: player }) : rpc('get_leaderboard', { p_size: Number(a), p_kind: kind, p_perks: b === 'perks', p_player: player, ...(c ? { p_twist: c } : {}) }); // one twist's board names it; the board of every twist, and the others, do not (a server from before the column still answers those)
    const p = req
      .then((rows) => {
        if (gen === generation) remember(key, player, rows, started); // rows read before a rename or removal are not kept
        return Array.isArray(rows) ? rows : [];
      })
      .finally(() => {
        const e = inflight.get(tag);
        if (e && e.p === p) inflight.delete(tag);
      });
    inflight.set(tag, { p, gen });
    return p;
  }

  /** The boards the sheet opens on, or reaches in one tap: today's and yesterday's daily grid, and the score and level boards of the size and perk setting chosen on the home screen. */
  function defaultBoards() {
    const size = ctx.boardSize && ctx.boardSize() === 6 ? 6 : 5;
    const perks = !!(ctx.perksOn && ctx.perksOn());
    const today = dailyKey();
    const out = [boardKey({ kind: 'daily', day: today }), boardKey({ kind: 'daily', day: shiftDay(today, -1) }), boardKey({ kind: 'score', size, perks: false })]; // the score board opens on Base
    if (levelBoards) out.push(boardKey({ kind: 'level', size, perks }));
    return out;
  }

  /** Every board the sheet's switches reach: the default ones first, then the other sizes and modes (the Twist board across every twist; one twist's rows are fetched when chosen). */
  function allBoards() {
    const out = defaultBoards();
    for (const kind of levelBoards ? ['score', 'level'] : ['score']) for (const size of [5, 6]) for (const perks of [false, true]) {
      const k = boardKey({ kind, size, perks });
      if (!out.includes(k)) out.push(k);
    }
    return out;
  }

  /**
   * Fetch boards ahead of the sheet, so it opens with their rows already there. A board fetched within the last
   * minute is left alone unless `force` says otherwise (a result just went out). A failure costs nothing: the
   * sheet loads the board as before when it is opened.
   */
  function prefetch(keys = defaultBoards(), { force = false } = {}) {
    if (!configured || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    const id = identity();
    const player = id.status === 'named' ? id.playerId : null;
    const now = Date.now();
    for (const key of keys) {
      const e = cached(key, player);
      if (!force && e && now - e.at < FRESH_MS) continue;
      fetchBoard(key, player, { fresh: force }).catch(() => {});
    }
  }

  /** The day the daily view shows, as a key: the result card's day, the one picked under Earlier, yesterday or today. */
  const viewDay = () => view.fixedDay || (view.day === 'earlier' && view.pickedDay ? view.pickedDay : view.day === 'yesterday' ? shiftDay(dailyKey(), -1) : dailyKey());
  /** "Today's", "Yesterday's" or the date, for a day key. */
  const dayLabel = (key) => dayPossessive(key);
  /** The twist shown on the Twist board, from the catalogue, or null for every twist. */
  const shownTwist = () => (view.kind === 'score' && view.twist && view.twistId && TWIST_BY_ID[view.twistId]) || null;

  function describe() {
    if (view.kind === 'daily') return `${dayLabel(viewDay())} daily grid`;
    const tw = shownTwist();
    return `${view.size}×${view.size} • ${tw ? tw.name.toLowerCase() : modeName().toLowerCase()} • ${view.kind === 'score' ? 'high scores' : 'top level'}`;
  }

  /** The second mode: Twist on the score boards (boards played with a twist), Advanced on the level boards (runs with perk cards); Base is the other. */
  const modeName = () => (second() ? (view.kind === 'score' ? 'Twist' : 'Advanced') : 'Base');

  /** The switches that apply: size and mode for the boards (the second mode named for the kind), the twist on the Twist board, the day for the daily grid (Earlier named for the day picked). */
  function syncControls() {
    const daily = view.kind === 'daily';
    $('#leaderboard .lb-size-seg').hidden = daily;
    $('#leaderboard .lb-perks-seg').hidden = daily;
    $('#leaderboard .lb-day-seg').hidden = !daily;
    $('#lb-perks-on').nextElementSibling.textContent = view.kind === 'score' ? 'Twist' : 'Advanced';
    $(`#lb-perks-${second() ? 'on' : 'off'}`).checked = true; // each kind keeps its own second mode
    $('#leaderboard .lb-perks-seg').setAttribute('aria-label', view.kind === 'score' ? 'Mode: Base (free play and twistless daily grids), Twist (boards played with a twist)' : 'Mode: Base without perk cards, Advanced with them');
    const twistSel = $('#lb-twist');
    twistSel.hidden = !(view.kind === 'score' && second());
    twistSel.value = shownTwist() ? view.twistId : '';
    $(`#lb-day-${['today', 'yesterday', 'earlier'].includes(view.day) ? view.day : 'today'}`).checked = true;
    $('#lb-day-earlier').nextElementSibling.textContent = view.pickedDay ? dayName(view.pickedDay) : 'Earlier';
  }

  // ---- the day picker: a calendar over the sheet, for an earlier day's daily grid ----------------------

  /** Open the calendar on the month of the day shown (or today's); the day shown is outlined. */
  function openDayPicker() {
    const dlg = $('#lb-daypick');
    if (!dlg.hidden) return;
    const months = archiveMonths();
    const want = (view.pickedDay || dailyKey()).slice(0, 7);
    pickMonth = months.includes(want) ? want : months[months.length - 1];
    renderDayPicker();
    dlg.hidden = false;
    const grid = $('#lb-daypick-grid');
    (grid.querySelector('.cal-day.picked') || grid.querySelector('.cal-day.today') || grid.querySelector('button.cal-day')).focus();
  }

  /** The month on show: every day from the first grid to today is a button (a day played shows its score, a twisted day its dot); the rest are dimmed. */
  function renderDayPicker() {
    const today = dailyKey();
    const months = archiveMonths(today);
    const i = months.indexOf(pickMonth);
    const [y, m] = pickMonth.split('-').map(Number);
    $('#lb-daypick-month').textContent = new Date(y, m - 1, 1, 12).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    $('#lb-daypick-prev').disabled = i <= 0;
    $('#lb-daypick-next').disabled = i < 0 || i >= months.length - 1;
    const recs = dailyRecords(ctx.store.word);
    const shown = viewDay();
    const grid = $('#lb-daypick-grid');
    grid.innerHTML = calendarWeeks(y, m).flat().map((key) => {
      if (!key) return '<span class="cal-day off"></span>';
      const day = Number(key.slice(-2));
      const out = key > today ? 'future' : key < DAILY_FIRST ? 'before' : null;
      const spec = out ? null : dailySpec(key);
      const tw = spec && spec.twist ? TWIST_BY_ID[spec.twist] : null;
      const played = !out && dayPlayed(recs, key);
      const what = spec ? ` (${spec.size}×${spec.size}${tw ? `, ${tw.name}` : ''})` : '';
      const label = `${dayPossessive(key, today)} grid${what}${played ? `: ${recs[key].score} points` : out === 'future' ? ': not yet' : out === 'before' ? ': before the first grid' : ''}`;
      const cls = `cal-day ${out || 'day'}${played ? ' played' : ''}${key === today ? ' today' : ''}${tw ? ' twisted' : ''}${key === shown ? ' picked' : ''}`;
      const title = spec ? ` title="${spec.size}×${spec.size}${tw ? ` • ${tw.name}` : ''}"` : '';
      return out
        ? `<span class="${cls}" aria-label="${label}"><b>${day}</b><small></small></span>`
        : `<button type="button" class="${cls}" data-day="${key}" aria-label="${label}" aria-pressed="${key === shown}"${title}><b>${day}</b><small>${played ? recs[key].score : ''}</small></button>`;
    }).join('');
    for (const b of grid.querySelectorAll('button.cal-day')) b.addEventListener('click', () => pickDay(b.dataset.day));
  }

  function stepPickMonth(dir) {
    const months = archiveMonths();
    const i = months.indexOf(pickMonth) + dir;
    if (i < 0 || i >= months.length) return;
    pickMonth = months[i];
    renderDayPicker();
  }

  /** A day chosen: the daily view shows its board, under Earlier (today's and yesterday's cells are their own switches). */
  function pickDay(key) {
    if (!isDailyKey(key)) return;
    const today = dailyKey();
    if (key === today) view.day = 'today';
    else if (key === shiftDay(today, -1)) view.day = 'yesterday';
    else {
      view.pickedDay = key;
      view.day = 'earlier';
    }
    closeDayPicker();
  }

  /** The picker closed, with or without a choice: without a day under Earlier, the switch goes back to Today; the board on show follows the switch. quiet: the sheet is closing too. */
  function closeDayPicker(quiet = false) {
    const dlg = $('#lb-daypick');
    if (dlg.hidden) return;
    dlg.hidden = true;
    if (view.day === 'earlier' && !view.pickedDay) view.day = 'today';
    syncControls();
    if (quiet || sheet.hidden) return;
    document.querySelector('input[name="lb-day"]:checked').focus();
    if (view.kind === 'daily' && boardKey({ kind: 'daily', day: viewDay() }) !== view.loadedKey) load(); // the day under the switch changed: a day picked, or Today again
  }

  /** Show the board the sheet is on: the rows it remembers at once, if any, then the server's when they arrive (no redraw when they are the same). */
  async function load() {
    const list = $('#lb-list');
    const status = $('#lb-status');
    if (!configured) {
      list.innerHTML = '';
      status.textContent = 'The leaderboard is not set up yet';
      return;
    }
    const token = ++view.loadToken;
    const dayKey = viewDay();
    const key = boardKey({ kind: view.kind, size: view.size, perks: second(), day: dayKey, twist: view.kind === 'score' ? view.twistId : null });
    view.loadedKey = key; // the board asked for last (a gated day too, so the day picker knows the sheet is on it)
    const locked = view.kind === 'daily' && !!ctx.dayPlayed && !ctx.dayPlayed(dayKey); // a day's list waits until this device has played the day
    showPlay(locked ? dayKey : null);
    if (locked) {
      shown = null;
      list.innerHTML = '';
      status.textContent = '';
      return;
    }
    const id = identity();
    const player = id.status === 'named' ? id.playerId : null;
    const had = cached(key, player);
    if (had) show(had.rows, id, dayKey);
    else {
      shown = null; // an emptied list shows nothing GridBot's record could join
      list.innerHTML = '';
      status.textContent = 'Loading…';
    }
    flush().then((sent) => {
      if (sent && token === view.loadToken && !sheet.hidden) load(); // the boards just changed: show it
    });
    let rows;
    try {
      rows = await fetchBoard(key, player);
    } catch {
      if (token !== view.loadToken) return;
      status.textContent = had ? 'Showing the last list loaded • couldn’t reach the leaderboard just now' : 'Couldn’t reach the leaderboard. Check your connection and try again';
      return;
    }
    if (token !== view.loadToken) return;
    if (!had || JSON.stringify(rows) !== JSON.stringify(had.rows)) show(rows, id, dayKey);
  }

  /** Render one board's rows and the line under them. */
  let shown = null; // what the list shows: { rows, id, dayKey }, so GridBot's record can be added when it lands
  const BOT_GLYPH = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="7" width="14" height="10" rx="3"/><circle cx="7.5" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="12.5" cy="12" r="1.3" fill="currentColor" stroke="none"/><path d="M10 7V4m-2 0h4"/></svg>';

  /** In place of an unplayed day's list: the invitation to play it (null hides it and shows the list again). */
  function showPlay(dayKey) {
    const panel = $('#lb-play');
    panel.hidden = !dayKey;
    $('#lb-list').hidden = !!dayKey;
    if (!dayKey) return;
    const who = dayPossessive(dayKey);
    $('#lb-play-text').textContent = `Play ${/^(Today|Yesterday)/.test(who) ? who.toLowerCase() : who} grid to see its leaderboard`;
    $('#lb-play-btn').onclick = () => {
      close();
      if (ctx.playDay) ctx.playDay(dayKey);
    };
  }

  /** Render one board's rows and the line under them. */
  function show(rows, id, dayKey) {
    const list = $('#lb-list');
    const status = $('#lb-status');
    shown = { rows, id, dayKey };
    list.innerHTML = '';
    for (const r of listRows(rows)) {
      const li = document.createElement('li');
      if (r.gap) {
        li.className = 'lb-gap';
        li.textContent = '…';
      } else {
        li.className = r.me ? 'me' : '';
        li.innerHTML = `<span class="lb-rank">${Number(r.rank)}</span><span class="lb-name"></span><span class="lb-value">${Number(r.value)}</span>`;
        li.querySelector('.lb-name').textContent = r.name;
      }
      list.appendChild(li);
    }
    const bot = view.kind === 'daily' && ctx.gridBot ? ctx.gridBot(dayKey) : null; // GridBot's line for the day, unranked, under the players
    if (bot && typeof bot.score === 'number') {
      const li = document.createElement('li');
      li.className = 'bot';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lb-botrow';
      b.innerHTML = `<span class="lb-rank">${BOT_GLYPH}</span><span class="lb-name">GridBot<small>unranked</small></span><span class="lb-value">${Number(bot.score)}</span>`;
      b.setAttribute('aria-label', `GridBot scored ${Number(bot.score)}, unranked. Tap to walk through its line`);
      b.addEventListener('click', () => ctx.openBotWalk && ctx.openBotWalk(dayKey));
      li.appendChild(b);
      list.appendChild(li);
    }
    if (view.kind === 'daily') {
      const spec = dailySpec(dayKey);
      const parts = [`${spec.size}×${spec.size}${spec.twist && TWIST_BY_ID[spec.twist] ? ` • ${TWIST_BY_ID[spec.twist].name}` : ''}`]; // the size and the twist; the day is in the title or the day row
      if (!rows || !rows.length) parts.push('no scores yet');
      else if (id.status !== 'named') parts.push('join to post your own');
      status.textContent = parts.join(' • ');
    } else if (!rows || !rows.length) status.textContent = `No ${shownTwist() ? shownTwist().name : modeName()} ${view.kind === 'score' ? 'scores' : 'levels'} on the ${view.size}×${view.size} board yet`;
    else if (id.status !== 'named') status.textContent = 'Join to post your own results';
    else status.textContent = '';
    list.setAttribute('aria-label', `Top ${TOP_N}, ${describe()}`);
  }

  function open() {
    view.fixedDay = null;
    view.kind = 'daily'; // from the home screen the sheet opens on today's daily grid
    view.day = 'today';
    view.pickedDay = null;
    if (ctx.boardSize) view.size = ctx.boardSize() === 6 ? 6 : 5; // the board chosen on the home screen
    if (ctx.perksOn) view.perks = !!ctx.perksOn(); // and the perk cards setting as it stands (the level boards' Advanced)
    view.twist = false; // the score boards open on Base, where a player's own plain scores go
    view.twistId = null; // and the Twist board on every twist
    $(`#lb-size-${view.size}`).checked = true;
    $(`#lb-kind-${view.kind}`).checked = true;
    $('#lb-title').textContent = 'Leaderboard';
    $('#leaderboard .lb-controls').hidden = false;
    showReplay(false);
    syncControls();
    renderFoot();
    openSheet(sheet);
    load();
    prefetch(allBoards()); // the other switches' boards, while this one is read
  }

  /** One day's daily grid alone, with no switches: from the result card of that grid. The next open from the home screen shows everything again. */
  function openDaily(day) {
    if (!isDailyKey(day)) return open();
    view.kind = 'daily';
    view.fixedDay = day;
    $('#lb-title').textContent = `${dayLabel(day)} Daily Grid`;
    $('#leaderboard .lb-controls').hidden = true;
    renderFoot();
    showReplay(!!(ctx.replayDay && ctx.dayPlayed && ctx.dayPlayed(day))); // a day played can be played again, for nothing
    openSheet(sheet);
    load();
  }

  function close() {
    closeDayPicker(true);
    closeSheet(sheet);
  }

  /** GridBot's record for a day has landed: the list shows it if it is that day's. */
  function gridBotReady(day) {
    if (sheet.hidden || !shown || view.kind !== 'daily' || shown.dayKey !== day) return;
    show(shown.rows, shown.id, shown.dayKey);
  }

  /** The Replay button in the foot, beside Join and Close, for a played day's board. */
  function showReplay(on) {
    $('#btn-lb-replay').hidden = !on;
    $('#leaderboard .sheet-foot').classList.toggle('three', on && !$('#btn-lb-name').hidden); // three columns only with Join (or the name) beside it
  }

  // ---- wiring ----------------------------------------------------------------------------------------

  if (!levelBoards) $('#lb-kind-level-row').hidden = true; // the Top level boards go with the perk cards
  const twistSel = $('#lb-twist');
  twistSel.innerHTML = `<option value="">All twists</option>${TWISTS.map((t) => `<option value="${t.id}">${t.name}</option>`).join('')}`;
  twistSel.addEventListener('change', () => {
    view.twistId = TWIST_BY_ID[twistSel.value] ? twistSel.value : null;
    load();
  });
  $('#btn-leaderboard').addEventListener('click', open);
  $('#btn-lb-close').addEventListener('click', close);
  $('#btn-lb-done').addEventListener('click', close);
  $('#btn-lb-replay').addEventListener('click', () => {
    const day = view.fixedDay;
    if (!day || !ctx.replayDay) return;
    close();
    ctx.replayDay(day);
  });
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) close();
  });
  $('#btn-lb-name').addEventListener('click', openNameSheet);
  for (const r of document.querySelectorAll('input[name="lb-size"]')) {
    r.addEventListener('change', () => {
      view.size = Number(document.querySelector('input[name="lb-size"]:checked').value);
      load();
    });
  }
  for (const r of document.querySelectorAll('input[name="lb-perks"]')) {
    r.addEventListener('change', () => {
      const on = document.querySelector('input[name="lb-perks"]:checked').value === 'on';
      if (view.kind === 'score') view.twist = on;
      else view.perks = on;
      syncControls(); // the twist select goes with the Twist board
      load();
    });
  }
  for (const r of document.querySelectorAll('input[name="lb-kind"]')) {
    r.addEventListener('change', () => {
      view.kind = document.querySelector('input[name="lb-kind"]:checked').value;
      syncControls();
      load();
    });
  }
  for (const r of document.querySelectorAll('input[name="lb-day"]')) {
    r.addEventListener('change', () => {
      const day = document.querySelector('input[name="lb-day"]:checked').value;
      view.day = ['yesterday', 'earlier'].includes(day) ? day : 'today';
      if (view.day === 'earlier') openDayPicker(); // a day from the calendar; closed without one, the switch goes back to Today
      else load();
    });
  }
  $('#lb-day-earlier-row').addEventListener('click', () => {
    if ($('#lb-day-earlier').checked) setTimeout(openDayPicker, 0); // a day chosen already: the label opens the calendar again, once the label has given its radio the focus
  });
  $('#lb-daypick-close').addEventListener('click', () => closeDayPicker());
  $('#lb-daypick').addEventListener('click', (e) => {
    if (e.target === $('#lb-daypick')) closeDayPicker();
  });
  $('#lb-daypick-prev').addEventListener('click', () => stepPickMonth(-1));
  $('#lb-daypick-next').addEventListener('click', () => stepPickMonth(1));
  document.addEventListener('keydown', (e) => {
    if ($('#lb-daypick').hidden) return;
    if (e.key === 'Tab') trapTab(e, $('#lb-daypick')); // the picker holds the focus
    else if (e.key === 'Escape') closeDayPicker();
  });
  $('#btn-lb-name-close').addEventListener('click', closeNameSheet);
  nameSheet.addEventListener('click', (e) => {
    if (e.target === nameSheet) closeNameSheet();
  });
  $('#btn-lb-save').addEventListener('click', saveName);
  $('#btn-lb-anon').addEventListener('click', goAnonymous);
  $('#lb-name-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      saveName();
    }
  });
  window.addEventListener('online', () => flush().finally(() => prefetch()));
  flush();

  return {
    open,
    openDaily,
    close,
    afterBoard,
    flush,
    prefetch,
    /** Warm the boards of these daily grids (the archive's played days, the day a result card shows). */
    prefetchDays(days) {
      prefetch((days || []).filter(isDailyKey).map((day) => boardKey({ kind: 'daily', day })));
    },
    identity,
    promptName: openNameSheet,
    configured,
    gridBotReady,
    /** Forget who this device is on the leaderboard; a named player's rows come down (retried until they do). */
    forgetIdentity() {
      const id = identity();
      const fresh = defaultIdentity();
      fresh.removals = id.removals.slice();
      if (id.status === 'named' && id.playerId) fresh.removals.push(id.playerId);
      ctx.store.leaderboard = fresh;
      return fresh;
    },
  };
}
