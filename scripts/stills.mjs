// Draws both looks once for every part of the page and saves the pictures in public/stills
// (classic) and public/stills/night. Run `npm run build` first, and again after.
// `npm run stills -- night wide` redoes one set.
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { preview } from 'astro';
import { chromium } from 'playwright-core';

const sizes = { phone: [390, 844, 1.5], wide: [1440, 900, 1] };
const looks = { classic: ['board', 'public/stills', '#0b1e16'], night: ['night', 'public/stills/night', '#0d0806'] };
const wanted = process.argv.slice(2);
const pick = (all) => Object.entries(all).filter(([k]) => !wanted.some((w) => w in all) || wanted.includes(k));
const files = await readdir('dist/_astro');
const server = await preview({ server: { port: 4328 }, logLevel: 'error' });
try {
  for (const [look, [name, folder, ground]] of pick(looks)) {
    const chunk = files.find((f) => new RegExp(`^${name}\\..*\\.js$`).test(f));
    await mkdir(folder, { recursive: true });
    for (const [size, [width, height, deviceScaleFactor]] of pick(sizes)) {
      const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
      const body = `<style>body{background:${ground}}:root{--ground:${ground}}canvas{position:fixed;inset:0;width:100vw;height:100vh}</style><canvas></canvas>`;
      await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body }));
      await page.goto(`http://localhost:${server.port}/blank`);
      await page.evaluate(async ([src, look]) => {
        const scene = await import(src);
        const canvas = document.querySelector('canvas');
        const quiet = () => {};
        window.scene = look === 'night'
          ? await scene.createNight(canvas, quiet)
          : await scene.createBoard(canvas, { onHover: quiet, onPick: quiet, onStruggle: quiet });
        window.scene.setDark(true);
        await new Promise((r) => setTimeout(r, 500));
      }, [`/_astro/${chunk}`, look]);
      let total = 0;
      for (let i = 0; i <= 14; i++) {
        const data = await page.evaluate((n) => window.scene.capture(n), i);
        const file = Buffer.from(data.split(',')[1], 'base64');
        await writeFile(`${folder}/${size}-${i}.webp`, file);
        total += file.length;
      }
      console.log(`${look} ${size}: 15 pictures, ${Math.round(total / 1024)} KB`);
      await browser.close();
    }
  }
} finally {
  await server.stop();
}
