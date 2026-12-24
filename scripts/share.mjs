// Saves public/share.jpg, the picture other sites show with a link to this one.
// Run `npm run build` first, and again after. Rerun when the hero or the board changes.
import { preview } from 'astro';
import { chromium } from 'playwright-core';

const server = await preview({ server: { port: 4327 }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(`http://localhost:${server.port}/`);
  await page.waitForSelector('html[data-board="ready"]');
  await page.addStyleTag({ content: 'header, .index { visibility: hidden !important; }' });
  await page.waitForTimeout(2_500); // the pieces finish arriving
  await page.screenshot({ path: 'public/share.jpg', type: 'jpeg', quality: 86 });
  console.log('share.jpg saved');
} finally {
  await browser.close();
  await server.stop();
}
