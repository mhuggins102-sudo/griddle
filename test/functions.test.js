import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { previewMeta, withPreview, onRequest } from '../functions/index.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('a share link with a score previews as "Can you beat my N?", with the grid it leads to', () => {
  assert.deepEqual(previewMeta('?daily=2026-12-10&score=50'), { title: 'Can you beat my 50?', description: "GridLock's Daily Grid for 10 Dec 2026: the same board for everyone, one try." });
  assert.deepEqual(previewMeta('?grid=QUIETPLAZAJOKERZEBRAMANGO&draw=5&score=120'), { title: 'Can you beat my 120?', description: 'The same GridLock grid for you: play it and beat the score.' });
  assert.equal(previewMeta('?daily=2026-12-10&score=007').title, 'Can you beat my 7?');
  assert.equal(previewMeta('?daily=2026-13-45&score=9').description, "GridLock's Daily Grid for 2026-13-45: the same board for everyone, one try.", 'a day that is not one is named as it came; the game says the link is bad');
  assert.equal(previewMeta('?daily=2026-12-10'), null, 'no score: the page as it is');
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
});
