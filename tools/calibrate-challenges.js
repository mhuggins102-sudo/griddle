#!/usr/bin/env node
// Challenge calibration: the challenge bot plays each challenge many times (a fresh board and fresh draws each time)
// and the score distribution suggests the target to pass. Prints a table; --save stores the distributions (every score) in
// data/challenge-calibration.json, leaving the targets alone; --write stores those and the targets in js/challenge-targets.js
// (replacing the hand-set ones);
// --report <path> writes the table as markdown (by group, with the challenge names and the current targets; a relative
// path is taken from the repository root), after a run or under --retarget from the stored distributions.
//   node tools/calibrate-challenges.js [--games 200] [--vocab 8000] [--id twins,stamp] [--save | --write] [--threads 4] [--report docs/reports/challenge-stats.md]
//   node tools/calibrate-challenges.js --retarget [--pass 0.6] [--write] [--report <path>]   (from the stored distributions, no play)
// Target: the bot's score at the --pass percentile (the 60th by default), rounded up to a
// multiple of 5 (a greedy bot that never misses a word outscores most people). --vocab caps the bot's vocabulary at the N most common words (a player may lock any listed
// word; the bot with the whole common tier knows some 20,000, far more than a person sees). --retarget
// re-derives the targets from the stored distributions with other percentiles, without playing again.
// The table also shows how far each twist moved the bot's play: the share of games reaching the current target, the
// points the twist's own bonus scored per game (perk twists only; the other twists have no bonus of their own), its
// draws per game, the share of games that scored exactly as a plain board on the same seeds would (perk twists only:
// the boards are the same), and the mean against plain play. A twist the bot never uses is one to adjust by hand.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { parseDictionary } from '../js/words.js';
import { CHALLENGES } from '../js/challenges.js';

const dictText = () => readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8');

if (!isMainThread) {
  const { ids, games, vocab } = workerData;
  const [{ challengeState, CHALLENGE_BY_ID }, { botPlayChallenge }, { mulberry32 }] = await Promise.all([import('../js/challenges.js'), import('../js/challengebot.js'), import('../js/rng.js')]);
  const dict = parseDictionary(dictText());
  if (vocab) dict.common = Math.min(dict.common, vocab); // the bot plays only the N most common words
  const playAll = (ch) => {
    const rng = mulberry32(12345); // the same seeds for every challenge, so plain play on the same boards compares
    const scores = [];
    let draws = 0;
    let perkPts = 0;
    for (let k = 0; k < games; k++) {
      const seed = Math.floor(rng() * 4294967296) >>> 0;
      const drawSeed = Math.floor(rng() * 4294967296) >>> 0;
      const start = challengeState(ch, seed, drawSeed);
      const r = botPlayChallenge(start, dict, drawSeed ^ 0x9e3779b9);
      scores.push(r.score);
      draws += r.log.filter((l) => l.startsWith('draw')).length;
      perkPts += (r.perkPts || 0) + (start.score || 0); // the twist's own points: its bonus effects, and a word banked before play (Build Around)
    }
    const own = !!(ch.perk || (ch.deal && ch.deal.lockedWord)); // the rest have nothing of their own to count
    return { scores, draws: draws / games, perkPts: own ? perkPts / games : null };
  };
  const plain = playAll({ id: 'plain', size: 5 }).scores; // no twist at all
  for (const id of ids) {
    const ch = CHALLENGE_BY_ID[id];
    const t0 = Date.now();
    const { scores, draws, perkPts } = playAll(ch);
    const sameBoards = !ch.deal; // a deal rule changes the letters; a perk or a rule leaves the plain board in place
    const same = sameBoards ? scores.filter((s, k) => s === plain[k]).length / games : null;
    const plainMean = plain.reduce((a, b) => a + b, 0) / plain.length;
    parentPort.postMessage({ id, scores, draws, perkPts, same, plainMean, ms: Date.now() - t0 });
  }
  parentPort.postMessage({ done: true });
} else {
  const args = process.argv.slice(2);
  const fail = (msg) => {
    console.error(msg);
    process.exit(1);
  };
  const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    if (i < 0) return def;
    const v = args[i + 1];
    if (v === undefined || v.startsWith('--')) fail(`--${name} needs a value`);
    return v;
  };
  const games = Number(opt('games', 200));
  if (!Number.isInteger(games) || games < 1) fail('--games must be a whole number of games, 1 or more');
  const only = opt('id', null);
  const write = args.includes('--write');
  const save = write || args.includes('--save'); // the distributions, without the targets
  const report = opt('report', null); // a markdown table at this path
  const retarget = args.includes('--retarget');
  const P_PASS = Number(opt('pass', 0.6));
  if (!(P_PASS > 0 && P_PASS < 1)) fail('--pass must be a fraction between 0 and 1, such as 0.6');
  const vocab = Number(opt('vocab', 0)) || 0;
  if (!Number.isInteger(vocab) || vocab < 0) fail('--vocab must be a whole number of words (0 for the whole list)');
  const threadsOpt = Number(opt('threads', cpus().length));
  if (!Number.isInteger(threadsOpt) || threadsOpt < 1) fail('--threads must be a whole number, 1 or more');
  const threads = Math.min(threadsOpt, 16);
  const wanted = only ? only.split(',').filter(Boolean) : null; // --id a,b,c
  if (wanted) {
    const unknown = wanted.filter((id) => !CHALLENGES.some((c) => c.id === id));
    if (unknown.length) fail(`unknown challenge id${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}`);
  }
  const list = CHALLENGES.filter((c) => !wanted || wanted.includes(c.id));
  if (!list.length) fail('no challenge to play');
  const shares = Array.from({ length: Math.min(threads, list.length) }, () => []);
  list.forEach((c, i) => shares[i % shares.length].push(c.id));
  const results = new Map();
  const t0 = Date.now();
  let prev = {};
  try {
    prev = JSON.parse(readFileSync(new URL('../data/challenge-calibration.json', import.meta.url), 'utf8'));
  } catch {
    // first run
  }
  if (retarget) {
    // the stored distributions stand in for a run (every score is kept; an entry without them is skipped)
    for (const c of list) {
      const d = prev[c.id];
      if (!d || !Array.isArray(d.scores) || !d.scores.every(Number.isFinite) || !d.scores.length) {
        console.error(`${c.id}: no stored distribution, skipped`);
        continue;
      }
      results.set(c.id, { id: c.id, scores: d.scores.slice(), draws: d.draws, perkPts: d.perkPts, vocab: d.vocab, at: d.at, same: d.same, plainMean: d.vsPlain === null || d.vsPlain === undefined ? undefined : d.mean - d.vsPlain, ms: 0 }); // the twist's effect is kept as recorded
    }
    if (!results.size) fail('no stored distribution for any of these challenges');
  } else await Promise.all(shares.map((ids) => new Promise((resolve, reject) => {
    const wk = new Worker(new URL(import.meta.url), { workerData: { ids, games, vocab } });
    wk.on('message', (m) => {
      if (m.done) return resolve();
      results.set(m.id, m);
      process.stderr.write(`${m.id} done (${(m.ms / games).toFixed(0)} ms/game)\n`);
    });
    wk.on('error', reject);
  })));
  // a quantile by nearest rank (the lowest score that a share p of the games sit at or below); the median of an even count is the mid-point of its two middle values
  const pct = (arr, p) => {
    const n = arr.length;
    if (!n) return null;
    if (p === 0.5 && n % 2 === 0) return (arr[n / 2 - 1] + arr[n / 2]) / 2;
    return arr[Math.min(n - 1, Math.max(0, Math.ceil(p * n - 1e-9) - 1))]; // the small allowance keeps 0.55 × 200 at rank 110, not 111
  };
  const up5 = (x) => Math.ceil(x / 5) * 5;
  const targets = {};
  const calibration = {};
  const pctLabel = `pass at p${Math.round(P_PASS * 100)}`;
  console.log(retarget ? `targets re-derived from the stored distributions (${pctLabel})\n` : `${games} games per challenge${vocab ? `, the bot's vocabulary capped at ${vocab} words` : ''}, ${((Date.now() - t0) / 1000).toFixed(0)} s (${pctLabel})\n`);
  const rows = []; // for the report: one per challenge, in catalogue order
  console.log('challenge'.padEnd(17) + 'mean'.padStart(6) + 'p25'.padStart(6) + 'p50'.padStart(6) + 'p75'.padStart(6) + 'p90'.padStart(6) + 'p95'.padStart(6) + 'p99'.padStart(6) + 'max'.padStart(6) + '   pass' + '  reach' + '  twist' + '   draws' + '  same%' + '  vs plain');
  const today = new Date().toISOString().slice(0, 10);
  for (const c of list) {
    const r = results.get(c.id);
    if (!r) continue;
    const s = r.scores.slice().sort((a, b) => a - b);
    const q = (p) => pct(s, p);
    const max = s[s.length - 1];
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    const pass = up5(q(P_PASS));
    const reachExact = c.target != null ? (100 * s.filter((x) => x >= c.target).length) / s.length : null; // the share of games reaching the current target
    const reach = reachExact === null ? null : Math.round(reachExact);
    const twistPts = r.perkPts === undefined || r.perkPts === null ? null : Math.round(r.perkPts * 10) / 10;
    rows.push({ c, mean, q, max, min: s[0], reach, reachExact, twistPts, draws: r.draws, vsPlain: r.plainMean === undefined ? null : mean - r.plainMean, games: s.length, vocab: r.vocab === undefined ? vocab || null : r.vocab, at: r.at || (retarget ? null : today) });
    targets[c.id] = pass;
    const twist = { draws: r.draws === undefined ? null : Math.round(r.draws * 100) / 100, same: r.same === undefined || r.same === null ? null : Math.round(r.same * 100) / 100, vsPlain: r.plainMean === undefined ? null : Math.round((mean - r.plainMean) * 10) / 10 };
    calibration[c.id] = { games: s.length, vocab: vocab || null, at: today, mean: Math.round(mean * 10) / 10, p25: pct(s, 0.25), p50: pct(s, 0.5), p75: pct(s, 0.75), p90: pct(s, 0.9), p95: pct(s, 0.95), p99: pct(s, 0.99), max, min: s[0], perkPts: twistPts, ...twist, scores: s };
    const fmt = (v, w, suffix = '') => (v === null || v === undefined ? '–'.padStart(w) : `${v}${suffix}`.padStart(w));
    console.log(c.id.padEnd(17) + mean.toFixed(0).padStart(6) + String(q(0.25)).padStart(6) + String(q(0.5)).padStart(6) + String(q(0.75)).padStart(6) + String(q(0.9)).padStart(6) + String(q(0.95)).padStart(6) + String(q(0.99)).padStart(6) + String(max).padStart(6) + `   ${String(pass).padStart(6)}` + fmt(reach, 7, '%') + fmt(twistPts, 7) + fmt(twist.draws, 8) + fmt(twist.same === null ? null : Math.round(twist.same * 100), 7, '%') + fmt(twist.vsPlain === null ? null : (twist.vsPlain > 0 ? '+' : '') + twist.vsPlain, 10));
  }
  if (write) {
    const existing = (await import('../js/challenge-targets.js')).TARGETS;
    const merged = { ...existing, ...targets };
    const body = Object.keys(merged).map((id) => `  '${id}': ${merged[id]},`).join('\n');
    writeFileSync(new URL('../js/challenge-targets.js', import.meta.url), `// The target score per challenge: a run that reaches it passes. Written by tools/calibrate-challenges.js from the\n// challenge bot's score distribution (its --pass percentile); edit by hand after play-testing.\nexport const TARGETS = {\n${body}\n};\n`);
  }
  const saved = save && !retarget; // under --retarget the distributions are what was read: nothing to store
  if (saved) writeFileSync(new URL('../data/challenge-calibration.json', import.meta.url), `${JSON.stringify({ ...prev, ...calibration })}\n`);
  if (save && retarget && !write) console.error('--save does nothing under --retarget: the distributions are the stored ones');
  if (write || saved) console.log(`\nwritten: ${[write ? 'js/challenge-targets.js' : '', saved ? 'data/challenge-calibration.json' : ''].filter(Boolean).join(', ')}`);
  if (report) {
    // the same figures as markdown: a table per group with the challenge names, for reading rather than calibrating
    const { GROUPS } = await import('../js/challenges.js');
    const day = new Date().toISOString().slice(0, 10);
    const cell = (v, suffix = '') => (v === null || v === undefined || Number.isNaN(v) ? '–' : `${v}${suffix}`);
    const signed = (v) => (v === null || v === undefined ? '–' : `${v > 0 ? '+' : ''}${Math.round(v)}`);
    const pPct = Math.round(P_PASS * 100);
    const vocabs = [...new Set(rows.map((r) => r.vocab || null))];
    const vocabText = vocabs.length > 1 ? ', vocabulary caps differing by challenge' : vocabs[0] ? `, the bot's vocabulary capped at the ${vocabs[0].toLocaleString('en-GB')} most common words` : ", the bot's whole vocabulary";
    const gamesText = [...new Set(rows.map((r) => r.games))].join(' / ');
    const dates = [...new Set(rows.map((r) => r.at).filter(Boolean))].sort();
    const playedText = dates.length ? ` played on ${dates.join(', ')}` : '';
    const lines = [
      '# Challenge statistics from the challenge bot',
      '',
      retarget
        ? `Drawn on ${day} by \`tools/calibrate-challenges.js --retarget\` from the stored distributions${playedText}: ${gamesText} games per challenge, a fresh board and fresh draws each game${vocabText}, the bot's usual spread of play (it takes one of its three best options a quarter of the time).`
        : `Run on ${day} by \`tools/calibrate-challenges.js\`: ${games} games per challenge, a fresh board and fresh draws each game${vocabText}, its usual spread of play (it takes one of its three best options a quarter of the time).`,
      '',
      `The bot is a greedy player that never misses a word it knows, so its scores run above a person's; the spread between challenges is the useful part. Columns: **Target** is the current pass mark and **Pass** the share of the bot's games that reached it; **Mean**, **P25**, **Median**, **P75**, **Min** and **Max** describe its final scores (words, the twist's points, the tile ladder, any turn bonus; the quartiles by nearest rank, the median of an even count the mid-point of its two middle values); **Twist pts** is what the twist itself scored per game: a bonus twist's bonus, or a word banked before play (Build Around's WALTZ); a rule or deal twist has nothing of its own to count, nor does a twist whose effect is a move or a view (Clairvoyant, Choice Draw, Corner Cutter); **vs plain** is the mean against plain play on the same seeds (for a deal twist the letters differ, so it is a guide); **Draws** is the bot's draws per game; **Suggested** is the tool's target at its --pass percentile, here p${pPct}: the score the bot reaches in about ${100 - pPct}% of its games (a little fewer once rounded up to fives).`,
      '',
    ];
    for (const grp of GROUPS) {
      const mine = rows.filter((r) => r.c.group === grp.id);
      if (!mine.length) continue;
      lines.push(`## ${grp.name}`, '', `| Challenge | Target | Pass | Mean | P25 | Median | P75 | Min | Max | Twist pts | vs plain | Draws | Suggested (p${pPct}) |`, '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
      for (const r of mine) lines.push(`| ${r.c.name} | ${cell(r.c.target)} | ${cell(r.reach, '%')} | ${Math.round(r.mean)} | ${cell(r.q(0.25))} | ${cell(r.q(0.5))} | ${cell(r.q(0.75))} | ${cell(r.min)} | ${cell(r.max)} | ${cell(r.twistPts === 0 ? null : r.twistPts)} | ${signed(r.vsPlain)} | ${r.draws === undefined || r.draws === null ? '–' : (Math.round(r.draws * 10) / 10)} | ${targets[r.c.id]} |`);
      lines.push('');
    }
    const all = rows.filter((r) => r.c.target != null && r.reachExact !== null);
    if (all.length) {
      const scope = all.length < CHALLENGES.length ? `the ${all.length} challenge${all.length === 1 ? '' : 's'} run` : 'every challenge';
      const byEase = all.slice().sort((a, b) => b.reachExact - a.reachExact || b.mean - a.mean); // the exact share decides, not the rounded one
      const avg = Math.round(all.reduce((a, r) => a + r.reachExact, 0) / all.length);
      const name = (r) => `${r.c.name} (${r.reach}%)`;
      lines.push('## Across the catalogue', '', `- Mean score over ${scope}: ${Math.round(all.reduce((a, r) => a + r.mean, 0) / all.length)}.`);
      if (all.length >= 6) lines.push(`- The bot reaches the target in ${avg}% of its games on average; easiest for it: ${byEase.slice(0, 3).map(name).join(', ')}; hardest: ${byEase.slice(-3).reverse().map(name).join(', ')}.`);
      else lines.push(`- The bot reaches the target in ${avg}% of its games on average, from easiest to hardest: ${byEase.map(name).join(', ')}.`);
      lines.push('');
    }
    const out = isAbsolute(report) ? report : resolve(fileURLToPath(new URL('..', import.meta.url)), report); // a relative path is taken from the repository root
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${lines.join('\n')}\n`);
    console.log(`\nreport written: ${out}`);
  }
}
