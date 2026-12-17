import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { previewMeta, withPreview, onRequest } from '../functions/index.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('a share link with a score previews as "Can you beat my N?", with the grid it leads to', () => {
  const now = new Date('2026-12-10T23:30:00Z');
  assert.deepEqual(previewMeta('?daily=2026-12-10&score=50', now), { title: 'Can you beat my 50?', description: "GridLock's Daily Grid for 10 Dec 2026 with the Gold Sticker twist: the same board for everyone, one try." }); // Dec 10 2026 is a Gold Sticker day in the month plan
  assert.deepEqual(previewMeta('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&score=120'), { title: 'Can you beat my 120?', description: 'The same GridLock grid for you: play it and beat the score.' });
  assert.deepEqual(previewMeta('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&twist=long-haul&score=120'), { title: 'Can you beat my 120?', description: 'The same GridLock grid for you, with the Long Haul twist: play it and beat the score.' });
  assert.equal(previewMeta('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&twist=nonesuch&score=120'), null, 'a twist the game would turn away gets no promise');
  assert.equal(previewMeta('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&twist=constructor&score=120'), null, 'nor an object property that is no twist');
  assert.equal(previewMeta('?grid=QUIETPLAZAJO_ERZEBRAMANGO&score=3').title, 'Can you beat my 3?', 'a wild tile');
  assert.equal(previewMeta(`?grid=${'A'.repeat(36)}&score=3`).title, 'Can you beat my 3?', 'a 6x6 grid');
  assert.equal(previewMeta('?daily=2026-12-10&score=007', now).title, 'Can you beat my 7?');
  assert.equal(previewMeta('?daily=2026-12-11&score=9', now).title, 'Can you beat my 9?', 'the sharer\'s day may be a day ahead of the server\'s');
  assert.equal(previewMeta('?daily=2026-12-12&score=9', now), null, 'but no further: a day the game would turn away gets no promise');
  assert.equal(previewMeta('?daily=2030-01-01&score=50', now), null);
  assert.equal(previewMeta('?daily=2026-11-01&score=9', now), null, 'before the first grid');
  assert.equal(previewMeta('?daily=2026-13-45&score=9', now), null, 'a day that is not one');
  assert.equal(previewMeta('?daily=&score=5', now), null);
  assert.equal(previewMeta('?grid=ABC&score=50'), null, 'letters that are not a board');
  assert.equal(previewMeta('?grid=QUIETPLAZAJOKERZEBRAMANG0&score=50'), null);
  assert.equal(previewMeta('?daily=2026-12-10', now), null, 'no score: the page as it is');
  assert.equal(previewMeta('?score=50'), null, 'a score with no grid');
  assert.equal(previewMeta('?daily=2026-12-10&score=5x'), null);
  assert.equal(previewMeta('?daily=2026-12-10&score=123456'), null);
  assert.equal(previewMeta('?daily=2026-12-10&score='), null);
  assert.equal(previewMeta(''), null);
  assert.equal(previewMeta(undefined), null);
});

test('the preview is written into the page\'s Open Graph tags and nothing else', () => {
  assert.match(html, /<meta property="og:title" content="GridLock">/, 'the page carries the tags the function writes');
  assert.match(html, /<meta property="og:description" content="[^"]+">/);
  const out = withPreview(html, { title: 'Can you beat my 50?', description: 'A "quoted" <description> & more' });
  assert.match(out, /<meta property="og:title" content="Can you beat my 50\?">/);
  assert.match(out, /<meta property="og:description" content="A &quot;quoted&quot; &lt;description> &amp; more">/, 'attribute text is escaped');
  assert.match(out, /<title>GridLock<\/title>/, 'the tab\'s title is the site\'s');
  const strip = (s) => s.replace(/<meta property="og:(title|description)" content="[^"]*">/g, '');
  assert.equal(strip(out), strip(html), 'the rest of the page is untouched');
});

test('the function rewrites a GET for a scored link and passes everything else through as it came', async () => {
  const asset = () => new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'content-length': String(Buffer.byteLength(html)), etag: '"abc"', 'cache-control': 'public, max-age=0, must-revalidate' } });
  const env = { ASSETS: { fetch: async () => asset() } };
  const res = await onRequest({ request: new Request('https://example.test/?daily=2026-12-10&score=50'), env });
  const out = await res.text();
  assert.equal(res.status, 200);
  assert.match(out, /<meta property="og:title" content="Can you beat my 50\?">/);
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(res.headers.get('cache-control'), 'public, max-age=0, must-revalidate', 'the asset\'s caching stays');
  assert.equal(res.headers.get('content-length'), null, 'the length and the tag of the other body are dropped');
  assert.equal(res.headers.get('etag'), null);
  const plain = await onRequest({ request: new Request('https://example.test/'), env });
  assert.equal(await plain.text(), html, 'a plain visit: the page as it is');
  assert.equal(plain.headers.get('etag'), '"abc"');
  const noScore = await onRequest({ request: new Request('https://example.test/?daily=2026-12-10'), env });
  assert.equal(await noScore.text(), html);
  const head = await onRequest({ request: new Request('https://example.test/?daily=2026-12-10&score=50', { method: 'HEAD' }), env });
  assert.equal(head.headers.get('etag'), '"abc"', 'a HEAD passes through');
  const notFound = await onRequest({ request: new Request('https://example.test/?daily=2026-12-10&score=50'), env: { ASSETS: { fetch: async () => new Response('gone', { status: 404 }) } } });
  assert.equal(notFound.status, 404);
  assert.equal(await notFound.text(), 'gone');
  let calls = 0;
  const broken = { ASSETS: { fetch: async () => (++calls === 1 ? new Response('not really html', { status: 200, headers: { 'content-type': 'text/html' }, }) : asset()) } };
  const origText = Response.prototype.text;
  Response.prototype.text = async function () { if (calls === 1) throw new Error('boom'); return origText.call(this); };
  try {
    const rescued = await onRequest({ request: new Request('https://example.test/?daily=2026-12-10&score=50'), env: broken });
    assert.equal(await rescued.text(), html, 'whatever goes wrong in the rewrite, the page itself is served');
    assert.equal(calls, 2);
  } finally {
    Response.prototype.text = origText;
  }
});
