// Opens the built site in Chrome and uses it. Run `npm run build` first.
// Pass a folder to also save full-page screenshots there.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { preview } from 'astro';
import { chromium } from 'playwright-core';

const shots = process.argv[2];
const server = await preview({ server: { port: 4329 }, logLevel: 'error' });
const base = `http://localhost:${server.port}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });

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
  const images = page.locator('img:visible'); // each width hides the other layout's images
  assert.ok((await images.count()) >= 3, `${width}px: client sites are shown`);
  for (const img of await images.all()) await img.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  const broken = await images.evaluateAll((all) => all.filter((i) => !i.naturalWidth).map((i) => i.src));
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

const phone = { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true };
const settle = (page, id) => page.waitForFunction((s) => Math.abs(document.querySelector(s).getBoundingClientRect().top) < 5, id);

/** Every project opens its own details in the drawer, and gets them back. */
async function drawers() {
  const { page, errors } = await open(390, phone);
  const drawer = page.locator('[data-drawer]');
  for (const id of await page.locator('[data-move]').evaluateAll((all) => all.map((s) => s.id))) {
    await page.evaluate((s) => document.getElementById(s).scrollIntoView({ behavior: 'instant' }), id);
    assert.equal(await page.locator(`#${id} [data-body]`).isVisible(), false, `${id}: details start hidden`);
    await page.locator(`#${id} [data-open]`).tap();
    assert.equal(await drawer.locator('h2').textContent(), await page.locator(`#${id} h2`).first().textContent());
    assert.equal(await drawer.locator('[data-body]').isVisible(), true, id);
    const wide = await drawer.evaluate((d) => d.querySelector('[data-inside]').scrollWidth - d.clientWidth);
    assert.ok(wide <= 0, `${id}: drawer is ${wide}px too wide`);
    for (const img of await drawer.locator('img').all()) {
      await img.scrollIntoViewIfNeeded();
      await img.evaluate((i) => i.decode()); // throws if it is broken
    }
    await drawer.locator('[data-close]').tap();
    await drawer.waitFor({ state: 'hidden' });
    assert.equal(await page.locator(`#${id} .sheet > [data-body]`).count(), 1, `${id}: details come back`);
  }
  assert.deepEqual(errors, []);
}

/** Swiping the top of the drawer down closes it, and a demo works inside it. */
async function swipe() {
  const { page } = await open(390, phone);
  const drawer = page.locator('[data-drawer]');
  await page.evaluate(() => document.querySelector('#automation').scrollIntoView({ behavior: 'instant' }));
  await page.locator('#automation [data-open]').tap();
  await drawer.locator('#comment').fill('love this colour');
  await drawer.locator('#comment').press('Enter');
  assert.equal(await drawer.locator('[data-answer]').isVisible(), false);
  await page.waitForTimeout(500);
  const grip = await drawer.locator('[data-grip]').boundingBox();
  const drag = async (distance) => {
    await page.mouse.move(150, grip.y + 20);
    await page.mouse.down();
    await page.mouse.move(150, grip.y + 20 + distance, { steps: 8 });
    await page.waitForTimeout(150);
    await page.mouse.up();
    await page.waitForTimeout(500);
  };
  await drag(40);
  assert.equal(await drawer.evaluate((d) => d.open), true, 'a small pull springs back');
  await drag(220);
  assert.equal(await drawer.evaluate((d) => d.open), false, 'a long pull closes it');
}

async function rail() {
  const { page } = await open(390, phone);
  await page.locator('[data-piece="3"]').tap();
  await settle(page, '#tempmaker');
  assert.equal(await page.locator('[data-piece][aria-current]').getAttribute('href'), '#tempmaker');
  await page.evaluate(() => document.querySelector('#story').scrollIntoView({ behavior: 'instant' }));
  await page.locator('[data-rail]').waitFor({ state: 'hidden' });
}

/** Devices that can't draw the board get pictures of it, and never download the 3D code. */
async function stills() {
  const context = await browser.newContext(phone);
  await context.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type.startsWith('webgl') ? null : real.call(this, type, ...rest);
    };
  });
  const page = await context.newPage();
  const loaded = [];
  page.on('response', (r) => loaded.push(r.url()));
  await page.goto(base, { waitUntil: 'networkidle' });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.board), 'stills');
  const shown = (n) => page.waitForFunction((i) => document.querySelector('.still.on')?.src.endsWith(`phone-${i}.webp`), n, { timeout: 8000 });
  await shown(0);
  await page.locator('[data-piece="2"]').tap();
  await shown(3);
  await page.evaluate(() => document.querySelector('#contact').scrollIntoView({ behavior: 'instant' }));
  await shown(8);
  assert.equal(loaded.some((u) => /\/board\./.test(u)), false, 'the 3D code stays on the server');
}

/** Losing the graphics chip halfway swaps to pictures instead of leaving a hole. */
async function lost() {
  const { page } = await open(390, phone);
  await page.waitForFunction(() => document.documentElement.dataset.board === 'ready');
  await page.evaluate(() => document.querySelector('#board').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await page.waitForFunction(() => document.querySelector('.still.on'));
  assert.equal(await page.evaluate(() => document.documentElement.dataset.board), 'stills');
}

async function clock() {
  const { page } = await open(1280);
  const side = () => page.evaluate(() => document.documentElement.dataset.side);
  assert.equal(await side(), 'black');
  await page.locator('[data-clock]').click();
  assert.equal(await side(), 'white');
  await page.reload();
  assert.equal(await side(), 'white', 'the side is remembered');
}

async function links() {
  const { page } = await open(1280);
  const resume = await page.request.get(`${base}/Shivansh-Bansal-Resume.pdf`);
  assert.equal(resume.status(), 200);
  const anchors = await page.locator('a[href^="#"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
  for (const id of anchors) assert.equal(await page.locator(id).count(), 1, id);
}

const alone = { board, lost }; // these need the graphics chip to themselves
const checks = { 'layout 360': () => layout(360), 'layout 768': () => layout(768), 'layout 1440': () => layout(1440), priceDemo, outboxDemo, formatDemo, stills, drawers, swipe, rail, clock, links };
try {
  const results = [];
  for (const run of Object.values(alone)) results.push(...(await Promise.allSettled([run()])));
  results.push(...(await Promise.allSettled(Object.values(checks).map((run) => run()))));
  const names = Object.keys({ ...alone, ...checks });
  results.forEach((r, i) => console.log(`${r.status === 'fulfilled' ? 'ok  ' : 'FAIL'} ${names[i]}${r.reason ? `\n     ${r.reason.message}` : ''}`));
  if (results.some((r) => r.status === 'rejected')) process.exitCode = 1;
} finally {
  await browser.close();
  await server.stop();
}
