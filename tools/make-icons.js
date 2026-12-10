#!/usr/bin/env node
// Renders the icon set in icons/ from icons/icon.svg with Playwright's Chromium: node tools/make-icons.js
// The favicon and the manifest icons keep the tile's rounded corners on a clear background; the maskable icon and
// the Apple touch icon sit the tile on the page's cream (iOS and launchers round the corners themselves).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright'); // Playwright as the machine has it (a global install does)

const dir = new URL('../icons/', import.meta.url);
const svg = readFileSync(new URL('icon.svg', dir), 'utf8');
const shapes = svg.replace(/<svg[^>]*>|<\/svg>/g, ''); // the tile's shapes, to place on other backgrounds
const framed = (body, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="${bg}"/>${body}</svg>`;
const specs = [
  { file: 'favicon-32.png', size: 32, svg },
  { file: 'icon-192.png', size: 192, svg },
  { file: 'icon-512.png', size: 512, svg },
  { file: 'icon-512-maskable.png', size: 512, svg: framed(`<g transform="translate(12.8 12.8) scale(0.8)">${shapes}</g>`, '#f4efe6'), opaque: true },
  { file: 'apple-touch-icon.png', size: 180, svg: framed(`<g transform="translate(7 7) scale(0.89)">${shapes}</g>`, '#f4efe6'), opaque: true },
];

const browser = await chromium.launch();
for (const spec of specs) {
  const page = await browser.newPage({ viewport: { width: spec.size, height: spec.size }, deviceScaleFactor: 1 });
  const sized = spec.svg.replace(/<svg /, `<svg width="${spec.size}" height="${spec.size}" `).replace(/ width="128" height="128"/, '');
  await page.setContent(`<!doctype html><html><body style="margin:0;background:transparent">${sized}</body></html>`);
  const png = await page.screenshot({ omitBackground: !spec.opaque, clip: { x: 0, y: 0, width: spec.size, height: spec.size } });
  writeFileSync(new URL(spec.file, dir), png);
  console.log(`${spec.file} ${png.length} bytes`);
  await page.close();
}
await browser.close();
