// Web Worker: plays a board with the word bot off the main thread and posts the result. Two jobs:
// { id, board, bag } plays a plain board (botPlay); { id, daily: 'YYYY-MM-DD' } plays GridBot's line for
// that day's grid (botDaily). Either answers { id, result } or { id, error }.
import { parseDictionary, DICT_VERSION } from './words.js';
import { botPlay, botDaily } from './wordbot.js';

let dictPromise = null;
function dict() {
  if (!dictPromise) {
    dictPromise = fetch(new URL(`../data/words.txt?v=${DICT_VERSION}`, import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.text();
      })
      .then(parseDictionary);
    dictPromise.catch(() => {
      dictPromise = null; // try again on the next job instead of failing forever
    });
  }
  return dictPromise;
}

self.onmessage = async (e) => {
  const { id, board, bag, daily } = e.data;
  try {
    const d = await dict();
    const result = daily ? botDaily(daily, d) : botPlay(board, bag, d);
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message ? err.message : err) });
  }
};
