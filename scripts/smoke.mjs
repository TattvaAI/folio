// Opens the built site in Chrome and uses it. Run `npm run build` first.
// Pass a folder to also save full-page screenshots there.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { preview } from 'astro';
import { chromium } from 'playwright-core';

const shots = process.argv[2];
const server = await preview({ server: { port: 4329 }, logLevel: 'error' });
const base = `http://localhost:${server.port}`;
const browser = await chromium.launch({ channel: 'chrome' });

async function open(width, options = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, ...options });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(base, { waitUntil: 'networkidle' });
  return { page, errors };
}

async function layout(width) {
  const { page, errors } = await open(width);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `${width}px: page is ${overflow}px too wide`);
  for (const img of await page.locator('img').all()) await img.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  const broken = await page.locator('img').evaluateAll((all) => all.filter((i) => !i.naturalWidth).map((i) => i.alt));
  assert.deepEqual(broken, [], `${width}px: broken images`);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  if (shots) await page.screenshot({ path: join(shots, `page-${width}.png`), fullPage: true });
  assert.deepEqual(errors, [], `${width}px: browser errors`);
}

async function priceDemo() {
  const { page } = await open(1280);
  const demo = page.locator('[data-price-demo]');
  const ask = async (text) => {
    await demo.locator('input').fill(text);
    await demo.locator('input').press('Enter');
    return demo.locator('[data-answer]').isVisible();
  };
  for (const text of ['Price?', 'kitne ka hai', 'pp', '💰', 'rate batao']) assert.equal(await ask(text), true, text);
  for (const text of ['love this colour', 'so happy today', 'celebrate', 'nice 🔥']) assert.equal(await ask(text), false, text);
  await demo.getByRole('button', { name: 'price pls' }).click();
  assert.equal(await demo.locator('[data-answer]').isVisible(), true);
  await ask('<img src=x onerror=alert(1)>');
  assert.equal(await demo.locator('[data-echo] img').count(), 0, 'comment must stay text');
}

async function outboxDemo() {
  const { page } = await open(1280);
  const demo = page.locator('[data-outbox-demo]');
  const send = async () => {
    await demo.locator('[data-run]').click();
    await page.waitForFunction(() => !document.querySelector('[data-run]').disabled, null, { timeout: 10_000 });
    return demo.locator('[data-result]').textContent();
  };
  assert.equal(await send(), 'Everyone got one email.');
  assert.equal(await demo.locator('.mark').count(), 6);
  await demo.locator('[data-leases]').uncheck();
  assert.match(await send(), /got the same email twice/);
}

async function formatDemo() {
  const { page } = await open(1280);
  const demo = page.locator('[data-format-demo]');
  await demo.locator('[data-pick="1"]').click();
  assert.match(await demo.locator('[data-result]').textContent(), /gets made next/);
  await demo.locator('[data-pick="100"]').click();
  const counts = (await demo.locator('[data-count]').allTextContents()).map((t) => Number(t.match(/Picked (\d+) of 101/)[1]));
  assert.equal(counts.reduce((a, b) => a + b), 101);
}

async function board() {
  const { page, errors } = await open(1280);
  await page.waitForFunction(() => document.documentElement.dataset.board, null, { timeout: 15_000 });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.board), 'ready');
  await page.locator('[data-piece="3"]').click();
  await page.waitForFunction(() => Math.abs(document.querySelector('#tempmaker').getBoundingClientRect().top) < 5);
  assert.deepEqual(errors, []);
}

async function clock() {
  const { page } = await open(1280, { colorScheme: 'light' });
  const side = () => page.evaluate(() => document.documentElement.dataset.side);
  assert.equal(await side(), 'white');
  await page.locator('[data-clock]').click();
  assert.equal(await side(), 'black');
  await page.reload();
  assert.equal(await side(), 'black', 'the side is remembered');
}

async function links() {
  const { page } = await open(1280);
  const resume = await page.request.get(`${base}/Shivansh-Bansal-Resume.pdf`);
  assert.equal(resume.status(), 200);
  const anchors = await page.locator('a[href^="#"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
  for (const id of anchors) assert.equal(await page.locator(id).count(), 1, id);
}

const checks = { 'layout 360': () => layout(360), 'layout 768': () => layout(768), 'layout 1440': () => layout(1440), priceDemo, outboxDemo, formatDemo, board, clock, links };
try {
  const results = await Promise.allSettled(Object.values(checks).map((run) => run()));
  results.forEach((r, i) => console.log(`${r.status === 'fulfilled' ? 'ok  ' : 'FAIL'} ${Object.keys(checks)[i]}${r.reason ? `\n     ${r.reason.message}` : ''}`));
  if (results.some((r) => r.status === 'rejected')) process.exitCode = 1;
} finally {
  await browser.close();
  await server.stop();
}
