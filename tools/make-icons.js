#!/usr/bin/env node
// Renders the icon set in icons/ from icons/icon.svg with Playwright's Chromium: node tools/make-icons.js
// The favicon and the manifest icons keep the tile's rounded corners on a clear background; the maskable icon and
// the Apple touch icon set the same rounded tile on the page's cream (the user's pick over an edge-to-edge tile).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright'); // Playwright as the machine has it (a global install does)

const dir = new URL('../icons/', import.meta.url);
const svg = readFileSync(new URL('icon.svg', dir), 'utf8').replace(/^(<svg[^>]*?) width="128" height="128"/, '$1'); // sized per icon below
const shapes = svg.replace(/<svg[^>]*>|<\/svg>/g, ''); // the tile's shapes, to set on a background
/** The rounded tile on the page's cream, inset so its corners show inside the launcher's own; `scale` leaves room for a round mask. */
const onCream = (scale) => { const inset = ((1 - scale) * 128) / 2; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="#f4efe6"/><g transform="translate(${inset} ${inset}) scale(${scale})">${shapes}</g></svg>`; };
const specs = [
  { file: 'favicon-32.png', size: 32, svg },
  { file: 'icon-192.png', size: 192, svg },
  { file: 'icon-512.png', size: 512, svg },
  { file: 'icon-512-maskable.png', size: 512, svg: onCream(0.8), opaque: true }, // within the round safe zone
  { file: 'apple-touch-icon.png', size: 180, svg: onCream(0.89), opaque: true },
];

const browser = await chromium.launch();
for (const spec of specs) {
  const page = await browser.newPage({ viewport: { width: spec.size, height: spec.size }, deviceScaleFactor: 1 });
  const sized = spec.svg.replace(/<svg /, `<svg style="display:block" width="${spec.size}" height="${spec.size}" `); // a block: no baseline gap under the picture
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${sized}</body></html>`);
  const png = await page.screenshot({ omitBackground: !spec.opaque, clip: { x: 0, y: 0, width: spec.size, height: spec.size } });
  writeFileSync(new URL(spec.file, dir), png);
  console.log(`${spec.file} ${png.length} bytes`);
  await page.close();
}
await browser.close();
