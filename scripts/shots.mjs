// Captures the live client sites shown on the portfolio into src/assets/shots.
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const sites = {
  interncell: 'https://interncell.com',
  glassmax: 'https://glassmax.in',
  snorvet: 'https://snorvet.com',
  'vk-industries': 'https://vkindustrieskuk.web.app/',
};

const dir = new URL('../src/assets/shots/', import.meta.url);
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  await Promise.all(
    Object.entries(sites).map(async ([name, url]) => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5 });
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      await page.waitForTimeout(6_000); // let hero images and entrance animations settle
      const decline = page.getByRole('button', { name: 'Decline' }); // a cookie notice would cover the page
      if (await decline.isVisible()) await decline.click().then(() => page.waitForTimeout(800));
      await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, dir)) });
      console.log(`captured ${name}`);
    }),
  );
} finally {
  await browser.close();
}
