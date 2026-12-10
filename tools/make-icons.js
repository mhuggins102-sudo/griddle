#!/usr/bin/env node
// Renders the icon set from icons/icon.svg with Playwright's Chromium: node tools/make-icons.js
// The favicons and the manifest icons keep the tile's rounded corners on a clear background; the maskable icon and
// the Apple touch icon set the same rounded tile on the page's cream (the user's pick over an edge-to-edge tile).
// favicon.ico (16, 32 and 48) and a copy of the Apple icon go to the site root, where browsers and iOS look for
// them without a link. The letters in icon.svg are paths, outlined from DejaVu Sans Bold with fontTools
// (python3 -m pip install fonttools; SVGPathPen through a TransformPen scaled to the font size), so no browser
// draws them with a font of its own.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright'); // Playwright as the machine has it (a global install does)

const dir = new URL('../icons/', import.meta.url);
const root = new URL('../', import.meta.url);
const svg = readFileSync(new URL('icon.svg', dir), 'utf8').replace(/^(<svg[^>]*?) width="128" height="128"/, '$1'); // sized per icon below
const shapes = svg.replace(/<svg[^>]*>|<\/svg>/g, ''); // the tile's shapes, to set on a background
/** The rounded tile on the page's cream, inset so its corners show inside the launcher's own; `scale` leaves room for a round mask. */
const onCream = (scale) => { const inset = ((1 - scale) * 128) / 2; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="#f4efe6"/><g transform="translate(${inset} ${inset}) scale(${scale})">${shapes}</g></svg>`; };
const specs = [
  { file: 'favicon-16.png', size: 16, svg },
  { file: 'favicon-32.png', size: 32, svg },
  { file: 'favicon-48.png', size: 48, svg },
  { file: 'icon-192.png', size: 192, svg },
  { file: 'icon-512.png', size: 512, svg },
  { file: 'icon-512-maskable.png', size: 512, svg: onCream(0.8), opaque: true }, // within the round safe zone
  { file: 'apple-touch-icon.png', size: 180, svg: onCream(0.89), opaque: true, root: true },
];

/** An .ico of PNG-compressed pictures (every current browser, and Windows since Vista, read them): the header, an entry per picture, the pictures. */
function ico(pictures) {
  const head = Buffer.alloc(6);
  head.writeUInt16LE(0, 0); // reserved
  head.writeUInt16LE(1, 2); // an icon, not a cursor
  head.writeUInt16LE(pictures.length, 4);
  const entries = [];
  let offset = 6 + 16 * pictures.length;
  for (const { size, png } of pictures) {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2); // no palette
    e.writeUInt8(0, 3); // reserved
    e.writeUInt16LE(1, 4); // colour planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(e);
  }
  return Buffer.concat([head, ...entries, ...pictures.map((p) => p.png)]);
}

const browser = await chromium.launch();
const made = {};
for (const spec of specs) {
  const page = await browser.newPage({ viewport: { width: spec.size, height: spec.size }, deviceScaleFactor: 1 });
  const sized = spec.svg.replace(/<svg /, `<svg style="display:block" width="${spec.size}" height="${spec.size}" `); // a block: no baseline gap under the picture
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${sized}</body></html>`);
  const png = await page.screenshot({ omitBackground: !spec.opaque, clip: { x: 0, y: 0, width: spec.size, height: spec.size } });
  writeFileSync(new URL(spec.file, dir), png);
  if (spec.root) writeFileSync(new URL(spec.file, root), png);
  made[spec.file] = png;
  console.log(`${spec.file} ${png.length} bytes${spec.root ? ' (and at the root)' : ''}`);
  await page.close();
}
await browser.close();
const favicon = ico([16, 32, 48].map((size) => ({ size, png: made[`favicon-${size}.png`] })));
writeFileSync(new URL('favicon.ico', root), favicon);
console.log(`favicon.ico ${favicon.length} bytes (at the root)`);
