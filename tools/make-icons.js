#!/usr/bin/env node
// Renders the icon set in icons/ from icons/icon.svg with Playwright's Chromium: node tools/make-icons.js
// The favicon and the manifest icons keep the tile's rounded corners on a clear background; the maskable icon and
// the Apple touch icon are the tile edge to edge (iOS and launchers cut their own corners, so the icon IS a tile).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright'); // Playwright as the machine has it (a global install does)

const dir = new URL('../icons/', import.meta.url);
const svg = readFileSync(new URL('icon.svg', dir), 'utf8').replace(/^(<svg[^>]*?) width="128" height="128"/, '$1'); // sized per icon below
const FONT = "'DejaVu Sans', 'Helvetica Neue', Helvetica, Arial, sans-serif";
/** The tile filling the whole square, its edge along the bottom: the launcher's own corners cut it like a tile. The value sits where the mask keeps it. */
const full = (vx, vy, vs) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="#b9ab8c"/><rect width="128" height="122" fill="#fbf6ea"/><rect x="1.5" y="1.5" width="125" height="119" fill="none" stroke="#d8ccb4" stroke-width="3"/><text x="62" y="92" font-family="${FONT}" font-size="80" font-weight="700" text-anchor="middle" fill="#1f2430">G</text><text x="${vx}" y="${vy}" font-family="${FONT}" font-size="${vs}" font-weight="700" text-anchor="end" fill="#4a5060">2</text></svg>`;
const specs = [
  { file: 'favicon-32.png', size: 32, svg },
  { file: 'icon-192.png', size: 192, svg },
  { file: 'icon-512.png', size: 512, svg },
  { file: 'icon-512-maskable.png', size: 512, svg: full(103, 99, 20), opaque: true }, // the value inside the round safe zone
  { file: 'apple-touch-icon.png', size: 180, svg: full(114, 108, 22), opaque: true },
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
