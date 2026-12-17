// A Cloudflare Pages Function for the page itself (Pages routes only "/" here; the other files are served as they
// are). A share link that carries a score ("?daily=2026-12-10&score=50", "?grid=…&draw=…&score=50") gets the
// Open Graph title and description of the page written for that score, so the link's preview in a messaging app
// reads "Can you beat my 50?" (iMessage shows a link's title and its site, never its description, so the question
// is the title). Any other request for the page passes through untouched, as does one that fails here. The pure
// parts are tested in test/functions.test.js; Cloudflare compiles this file (and the game modules it imports) on
// deploy, with nothing to install.

import { decodeBoard } from '../js/share.js';
import { isDailyKey, DAILY_FIRST, dailyTwist, TWIST_BY_ID } from '../js/daily.js';

/** The day of a daily grid as the preview says it (10 Dec 2026), or the key as it came. */
function dayText(key) {
  const d = new Date(`${key}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? key : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** The day after the server's UTC day: the latest day a daily link can honestly name (the sharer's own day may be ahead of UTC). */
function lastDay(now) {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * The title and description a share link's preview carries, or null for a visit that is not one (the page as it is):
 * a link the game would turn away (a day before the first grid or after tomorrow, letters that are not a board) gets
 * no promise it cannot keep.
 */
export function previewMeta(search, now = new Date()) {
  const p = new URLSearchParams(search || '');
  const score = p.get('score');
  if (score === null || !/^\d{1,5}$/.test(score)) return null;
  const daily = p.get('daily');
  const twist = p.get('twist'); // a Free Play board's twist; one this version does not know gets no promise either
  if (daily !== null ? !(isDailyKey(daily) && daily >= DAILY_FIRST && daily <= lastDay(now)) : !decodeBoard(p.get('grid')) || (twist !== null && !TWIST_BY_ID[twist])) return null;
  const tw = daily === null && twist !== null ? TWIST_BY_ID[twist] : null;
  return {
    title: `Can you beat my ${Number(score)}?`,
    description: daily !== null ? `GridLock's Daily Grid for ${dayText(daily)}${dailyTwist(daily) ? ` with the ${dailyTwist(daily).name} twist` : ''}: the same board for everyone, one try.` : `The same GridLock grid for you${tw ? `, with the ${tw.name} twist` : ''}: play it and beat the score.`,
  };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The page with the preview written into its Open Graph tags (the tab's title stays the site's). */
export function withPreview(html, { title, description }) {
  return html
    .replace(/(<meta property="og:title" content=")[^"]*(")/, (m, a, b) => `${a}${esc(title)}${b}`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, (m, a, b) => `${a}${esc(description)}${b}`);
}

export async function onRequest({ request, env }) {
  try {
    const meta = request.method === 'GET' ? previewMeta(new URL(request.url).search) : null;
    const res = await env.ASSETS.fetch(request);
    if (!meta || !res.ok || !/text\/html/i.test(res.headers.get('content-type') || '')) return res;
    const headers = new Headers(res.headers);
    for (const h of ['content-length', 'content-encoding', 'etag']) headers.delete(h); // the body is another
    return new Response(withPreview(await res.text(), meta), { status: res.status, statusText: res.statusText, headers });
  } catch {
    return env.ASSETS.fetch(request); // whatever went wrong, the page itself
  }
}
