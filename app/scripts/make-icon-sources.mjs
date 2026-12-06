// Draws the placeholder app icon and splash screen (tan/green field-notebook style) and saves
// them as the source images @capacitor/assets turns into every Android and iPhone size.
// Run: node scripts/make-icon-sources.mjs   (then: npx capacitor-assets generate)
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../assets/', import.meta.url));
const TAN = '#EFE6D2', INK = '#2B2A1E', GREEN = '#3E6B3A', GREEN2 = '#5E8A4F', RUST = '#9C3B2B', AMBER = '#C9862A';

// Flame over a strip of field, drawn in a 1024 box. `scale` shrinks it toward the centre
// (Android adaptive icons crop the outer third, so the foreground must stay small).
// Field strip running edge to edge along the bottom.
const field = `
    <path d="M0 790 Q260 700 512 760 T1024 750 L1024 1024 L0 1024 Z" fill="${GREEN2}"/>
    <path d="M0 850 Q300 780 560 830 T1024 820 L1024 1024 L0 1024 Z" fill="${GREEN}"/>`;
const art = (scale = 1) => `
  <g transform="translate(512 512) scale(${scale}) translate(-512 -512)">
    <path d="M512 170 C590 300 700 380 690 540 C682 670 600 750 512 750 C424 750 342 670 334 548
             C326 430 400 380 430 300 C450 360 470 390 500 405 C510 330 490 250 512 170 Z" fill="${RUST}"/>
    <path d="M512 400 C560 480 610 520 604 600 C598 680 560 720 512 720 C464 720 426 680 420 610
             C415 550 450 520 468 470 C480 510 494 530 510 540 C516 490 504 450 512 400 Z" fill="${AMBER}"/>
  </g>`;

const svg = (size, body, bg) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
  ${bg ? `<rect width="1024" height="1024" fill="${bg}"/>` : ''}${body}</svg>`;

const sources = {
  'icon-only.png': [1024, svg(1024, field + art(0.9), TAN)],
  // Android shaped icons: field on the background layer, flame alone (small) on the front.
  // 0.85 keeps the flame inside Android's safe circle (about 61% of the width) but readable.
  'icon-foreground.png': [1024, svg(1024, art(0.85), null)],
  'icon-background.png': [1024, svg(1024, field, TAN)],
  'splash.png': [2732, `<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732" viewBox="0 0 2732 2732">
     <rect width="2732" height="2732" fill="${TAN}"/>
     <g transform="translate(1366 1180) scale(0.75) translate(-512 -512)">${art(1)}</g>
     <text x="1366" y="1820" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700"
           font-size="150" fill="${INK}">Plan Your Burn</text></svg>`],
};
sources['splash-dark.png'] = sources['splash.png'];

await mkdir(out, { recursive: true });
const browser = await chromium.launch();
for (const [name, [size, markup]] of Object.entries(sources)) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${markup}</body></html>`);
  await page.screenshot({ path: out + name, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  await page.close();
  console.log('wrote assets/' + name, size + 'x' + size);
}
await browser.close();
