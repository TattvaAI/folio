// Draws the board once for every part of the page and saves the pictures in public/stills.
// Run `npm run build` first, and again after. Rerun when the board changes.
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { preview } from 'astro';
import { chromium } from 'playwright-core';

const sizes = { phone: [390, 844, 1.5], wide: [1440, 900, 1] };
const chunk = (await readdir('dist/_astro')).find((f) => /^board\..*\.js$/.test(f));
const server = await preview({ server: { port: 4328 }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
try {
  await mkdir('public/stills', { recursive: true });
  for (const [name, [width, height, deviceScaleFactor]] of Object.entries(sizes)) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
    const body = '<style>:root{--ground:#0b1e16}canvas{position:fixed;inset:0;width:100vw;height:100vh}</style><canvas></canvas>';
    await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body }));
    await page.goto(`http://localhost:${server.port}/blank`);
    const pictures = await page.evaluate(async (src) => {
      const { createBoard } = await import(src);
      const board = createBoard(document.querySelector('canvas'), { onHover() {}, onPick() {}, onStruggle() {} });
      board.setDark(true);
      await new Promise((r) => setTimeout(r, 500));
      return Array.from({ length: 9 }, (_, i) => board.capture(i));
    }, `/_astro/${chunk}`);
    for (const [i, data] of pictures.entries()) {
      const file = Buffer.from(data.split(',')[1], 'base64');
      await writeFile(`public/stills/${name}-${i}.webp`, file);
      console.log(`${name}-${i}.webp ${Math.round(file.length / 1024)} KB`);
    }
  }
} finally {
  await browser.close();
  await server.stop();
}
