// Sharing a finished board: a link that opens the same grid (the day of a daily grid, else the letters and the draw
// seed as a free game, and the score, which the link's preview asks the reader to beat: functions/index.js), and a
// picture of the starting grid with the score for the share sheet. The pure parts (the letters in a link, the bag a
// board leaves, the link and its reading) are tested; the picture needs a canvas.

import { WILD, LETTERS, LETTER_COUNTS, LETTER_VALUES } from './words.js';
import { isDailyKey, DAILY_FIRST, TWIST_BY_ID } from './daily.js';

/** The starting letters as a string for a link: a wild tile as an underscore. */
export function encodeBoard(board) {
  return board.map((ch) => (ch === WILD ? '_' : ch)).join('');
}

/** The letters of a link back as a board (25 or 36 of A to Z and underscore), or null. */
export function decodeBoard(text) {
  const s = String(text || '').toUpperCase();
  if (!/^[A-Z_]+$/.test(s) || (s.length !== 25 && s.length !== 36)) return null;
  return s.split('').map((c) => (c === '_' ? WILD : c));
}

/** The bag a board leaves: the full set of tiles less the letters on the board (what dealing that board leaves). */
export function bagForBoard(board) {
  const bag = {};
  for (const ch of LETTERS) bag[ch] = LETTER_COUNTS[ch] || 0;
  for (const ch of board) if (bag[ch] > 0) bag[ch]--;
  return bag;
}

/** The link that opens this board again, on the page at `base`: the day of a daily grid, else the letters and the draw seed (and the twist a Free Play board carried); the score, for the link's preview. */
export function shareLink(base, { daily = null, board = null, drawSeed = 0, score = null, twist = null }) {
  const u = new URL(base);
  u.search = '';
  u.hash = '';
  if (daily && isDailyKey(daily)) u.searchParams.set('daily', daily);
  else {
    u.searchParams.set('grid', encodeBoard(board || []));
    u.searchParams.set('draw', (drawSeed >>> 0).toString(36)); // short, for a link drawn into a picture
    if (twist && TWIST_BY_ID[twist]) u.searchParams.set('twist', twist); // the same board under the same rule
  }
  if (Number.isInteger(score) && score >= 0) u.searchParams.set('score', String(score)); // the preview of the link asks "Can you beat my N?"
  return u.toString();
}

/** A link as a picture shows it: without its scheme. */
export function linkText(url) {
  return String(url).replace(/^https?:\/\//, '');
}

/**
 * What a link asks for: { daily }, { board, drawSeed, size, twist? }, { error: 'day' | 'grid' | 'twist' }, or null when it
 * asks nothing; a grid's request carries the sharer's `score` when the link holds one (the score to beat), and the
 * twist the board was played with (a twist this version does not know is an error: the board would be another game).
 */
export function parseShareLink(search, today = null) {
  const p = new URLSearchParams(search || '');
  const rawScore = p.get('score');
  const score = rawScore !== null && /^\d{1,5}$/.test(rawScore) ? Number(rawScore) : null;
  const scored = (asked) => (score === null ? asked : { ...asked, score });
  const daily = p.get('daily');
  if (daily !== null) return isDailyKey(daily) && daily >= DAILY_FIRST && (!today || daily <= today) ? scored({ daily }) : { error: 'day' };
  const grid = p.get('grid');
  if (grid !== null) {
    const board = decodeBoard(grid);
    if (!board) return { error: 'grid' };
    const raw = p.get('draw');
    const draw = raw !== null && /^[0-9a-z]+$/i.test(raw) ? parseInt(raw, 36) : NaN;
    const twist = p.get('twist');
    if (twist !== null && !TWIST_BY_ID[twist]) return { error: 'twist' };
    return scored({ board, drawSeed: Number.isFinite(draw) ? draw >>> 0 : null, size: board.length === 36 ? 6 : 5, ...(twist !== null ? { twist } : {}) });
  }
  return null;
}

const DEFAULTS = { bg: '#f4efe6', panel: '#fffdf8', tray: '#e9e2d4', ink: '#1f2430', muted: '#6b6f7a', line: '#d9d2c5', tile: '#fbf6ea', tileEdge: '#d8ccb4', tileInk: '#1f2430', tileVal: '#4a5060', wild: '#e3d8f7', wildEdge: '#a98de0', accent: '#2b5fd9' };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

/** One letter tile as the board draws it: a face on its edge, the letter, its value in the corner. */
function drawTile(ctx, x, y, s, letter, c, font) {
  const wild = letter === WILD;
  const r = s * 0.16;
  roundRect(ctx, x, y + s * 0.05, s, s, r);
  ctx.fillStyle = wild ? c.wildEdge : c.tileEdge;
  ctx.fill();
  roundRect(ctx, x, y, s, s, r);
  ctx.fillStyle = wild ? c.wild : c.tile;
  ctx.fill();
  ctx.lineWidth = Math.max(1, s * 0.02);
  ctx.strokeStyle = wild ? c.wildEdge : c.tileEdge;
  ctx.stroke();
  ctx.fillStyle = c.tileInk;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(s * 0.52)}px ${font}`;
  ctx.fillText(wild ? '★' : letter, x + s / 2, y + s * 0.5);
  if (!wild) {
    ctx.fillStyle = c.tileVal;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `800 ${Math.round(s * 0.17)}px ${font}`;
    ctx.fillText(String(LETTER_VALUES[letter] || 0), x + s * 0.9, y + s * 0.9);
  }
}

/**
 * A picture of the starting grid with the score, 1080 square, as a PNG blob: the name under a tile for an
 * icon, the line (the mode, the day), the grid as dealt, the score, and the site at the foot (the link itself
 * travels beside the picture, where a press can open it). Null where there is no canvas.
 */
export function renderShareCard({ board, size = 5, score = 0, title = 'GridLock', line = '', host = '', colors = {}, font = 'sans-serif' }) {
  if (typeof document === 'undefined') return Promise.resolve(null);
  const c = { ...DEFAULTS, ...Object.fromEntries(Object.entries(colors).filter(([, v]) => v)) };
  const W = 1080;
  const H = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);
  roundRect(ctx, 40, 40, W - 80, H - 80, 36);
  ctx.fillStyle = c.panel;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = c.line;
  ctx.stroke();
  drawTile(ctx, 84, 82, 112, 'G', c, font);
  ctx.fillStyle = c.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 72px ${font}`;
  ctx.fillText(title, 222, 150);
  ctx.fillStyle = c.muted;
  ctx.font = `600 34px ${font}`;
  ctx.fillText(line, 224, 198);
  const n = size;
  const gridSize = 640;
  const gap = n === 6 ? 10 : 12;
  const tile = (gridSize - gap * (n - 1)) / n;
  const left = (W - gridSize) / 2;
  const top = 250;
  roundRect(ctx, left - 24, top - 24, gridSize + 48, gridSize + 48, 28);
  ctx.fillStyle = c.tray;
  ctx.fill();
  for (let i = 0; i < n * n; i++) {
    const r = Math.floor(i / n);
    const col = i % n;
    drawTile(ctx, left + col * (tile + gap), top + r * (tile + gap), tile, board[i] || ' ', c, font);
  }
  ctx.fillStyle = c.ink;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 64px ${font}`;
  ctx.fillText(`Score ${score}`, 84, 996);
  ctx.fillStyle = c.muted;
  ctx.textAlign = 'right';
  ctx.font = `600 30px ${font}`;
  ctx.fillText(host, W - 84, 996);
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}
