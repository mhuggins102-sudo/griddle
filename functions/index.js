// A Cloudflare Pages Function for the page itself (Pages routes only "/" here; the other files are served as they
// are). A share link that carries a score ("?daily=2026-12-10&score=50", "?grid=…&draw=…&score=50") gets the
// Open Graph title and description of the page written for that score, so the link's preview in a messaging app
// reads "Can you beat my 50?" (iMessage shows a link's title and its site, never its description, so the question
// is the title). Any other request for the page passes through untouched. The pure parts are tested in
// test/functions.test.js; Cloudflare compiles this file on deploy, with nothing to install.

/** The day of a daily grid as the preview says it (10 Dec 2026), or the key as it came. */
function dayText(key) {
  const d = new Date(`${key}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? key : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** The title and description a share link's preview carries, or null for a visit that is not one (the page as it is). */
export function previewMeta(search) {
  const p = new URLSearchParams(search || '');
  const score = p.get('score');
  if (score === null || !/^\d{1,5}$/.test(score)) return null;
  const daily = p.get('daily');
  if (daily === null && p.get('grid') === null) return null;
  const day = daily !== null && /^\d{4}-\d{2}-\d{2}$/.test(daily) ? dayText(daily) : null;
  return {
    title: `Can you beat my ${Number(score)}?`,
    description: day ? `GridLock's Daily Grid for ${day}: the same board for everyone, one try.` : 'The same GridLock grid for you: play it and beat the score.',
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
  const res = await env.ASSETS.fetch(request);
  const meta = request.method === 'GET' ? previewMeta(new URL(request.url).search) : null;
  if (!meta || !res.ok || !/text\/html/i.test(res.headers.get('content-type') || '')) return res;
  const headers = new Headers(res.headers);
  for (const h of ['content-length', 'content-encoding', 'etag']) headers.delete(h); // the body is another
  return new Response(withPreview(await res.text(), meta), { status: res.status, statusText: res.statusText, headers });
}
