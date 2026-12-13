#!/usr/bin/env node
// Relics (experimental): how the word bot fares on random boards (no bot fitting), per size, against the Relics
// goal schedule (RELIC_GOALS). The bot keeps no relic, so these are the floor the goals are set against.
//   node tools/relic-sim.js [--seeds 40]
import { readFileSync } from 'node:fs';
import { parseDictionary } from '../js/words.js';
import { botPlaySeed } from '../js/wordbot.js';
import { RELIC_GOALS, relicGoal } from '../js/relics.js';

const args = process.argv.slice(2);
const i = args.indexOf('--seeds');
const N = i >= 0 ? Number(args[i + 1]) : 40;
const dict = parseDictionary(readFileSync(new URL('../data/words.txt', import.meta.url), 'utf8'));
const q = (xs, p) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * xs.length))];
const mean = (xs) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
for (const size of [5, 6]) {
  const finals = [];
  const banked = [];
  for (let k = 0; k < N; k++) {
    const r = botPlaySeed(1000 + k * 7919, dict, {}, size);
    finals.push(r.score);
    banked.push(r.banked);
  }
  console.log(`${size}x${size} over ${N} random boards: final mean ${mean(finals)} p10 ${q(finals, 0.1)} p50 ${q(finals, 0.5)} p90 ${q(finals, 0.9)} · banked words mean ${mean(banked)}`);
  const sched = RELIC_GOALS[size];
  const levelAt = (score) => 1 + Math.max(0, Math.floor((score - sched.start) / sched.step) + 1); // the first level the score misses
  console.log(`  goals: L1 ${relicGoal(1, size)} L3 ${relicGoal(3, size)} L5 ${relicGoal(5, size)} L8 ${relicGoal(8, size)} L10 ${relicGoal(10, size)} · the bot's median board, with no relics, clears goals up to level ${levelAt(q(finals, 0.5)) - 1}; its p10 board up to level ${levelAt(q(finals, 0.1)) - 1}`);
}
