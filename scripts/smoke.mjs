// Opens the built site in Chrome and uses it. Run `npm run build` first.
// Night match is at /, the classic green board at /classic.
// Pass a folder to also save full-page screenshots there.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { preview } from 'astro';
import { chromium } from 'playwright-core';

const shots = process.argv[2] || undefined;
const server = await preview({ server: { port: 4329 }, logLevel: 'error' });
const base = `http://localhost:${server.port}`;
let browser;
const launch = () => chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });

async function open(path, width, options = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, ...options });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.goto(base + path, { waitUntil: 'networkidle' });
  return { page, errors };
}

async function layout(path, width) {
  const { page, errors } = await open(path, width);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 0, `${width}px: page is ${overflow}px too wide`);
  const images = page.locator('img:visible:not(.still)'); // each width hides the other layout's images
  assert.ok((await images.count()) >= 3, `${width}px: client sites are shown`);
  for (const img of await images.all()) await img.scrollIntoViewIfNeeded();
  await page.waitForLoadState('networkidle');
  const broken = await images.evaluateAll((all) => all.filter((i) => !i.naturalWidth).map((i) => i.src));
  assert.deepEqual(broken, [], `${width}px: broken images ${broken.join(' ')}`);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  if (shots) await page.screenshot({ path: join(shots, `page${path.replace('/', '-')}-${width}.png`), fullPage: true });
  assert.deepEqual(errors, [], `${width}px: browser errors`);
}

async function priceDemo() {
  const { page } = await open('/classic', 1280);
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
  const { page } = await open('/classic', 1280);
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
  const { page } = await open('/classic', 1280);
  const demo = page.locator('[data-format-demo]');
  await demo.locator('[data-pick="1"]').click();
  assert.match(await demo.locator('[data-result]').textContent(), /gets made next/);
  await demo.locator('[data-pick="100"]').click();
  const counts = (await demo.locator('[data-count]').allTextContents()).map((t) => Number(t.match(/Picked (\d+) of 101/)[1]));
  assert.equal(counts.reduce((a, b) => a + b), 101);
}

async function textDemo() {
  const { page, errors } = await open('/classic', 1280);
  const demo = page.locator('[data-text-demo]');
  const frame = () => demo.locator('canvas').evaluate((c) => c.toDataURL());
  await demo.scrollIntoViewIfNeeded();
  await demo.locator('[data-clean]').click();
  const input = demo.locator('input');
  await input.waitFor({ timeout: 15_000 });
  assert.match(await demo.locator('[data-result]').textContent(), /^[\d,]+ pixels painted over/);
  await input.fill('');
  const bare = await frame();
  await input.fill('Hello there');
  assert.notEqual(await frame(), bare, 'typing draws on the frame');
  await input.fill('');
  assert.equal(await frame(), bare, 'and leaves nothing behind');
  await demo.locator('[data-again]').click();
  assert.equal(await demo.locator('[data-clean]').isEnabled(), true);
  assert.equal(await input.isVisible(), false);
  assert.notEqual(await frame(), bare, 'the first line is back');
  assert.deepEqual(errors, []);
}

async function modelChart() {
  const { page } = await open('/classic', 1280);
  const chart = page.locator('[data-model-chart]');
  const cells = chart.locator('[data-count]');
  assert.equal(await cells.count(), 16);
  await cells.nth(1).click();
  assert.match(await chart.locator('[data-readout]').textContent(), /tier 1 listings were called tier 2\.$/);
  await page.mouse.move(2, 2);
  assert.match(await chart.locator('[data-readout]').textContent(), /one tier out 92%/);
}

async function board(path) {
  const { page, errors } = await open(path, 1280);
  await page.waitForFunction(() => document.documentElement.dataset.board, null, { timeout: 15_000 });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.board), 'ready');
  await page.locator('[data-piece="3"]:visible').first().click();
  await page.waitForFunction(() => Math.abs(document.querySelector('#tempmaker').getBoundingClientRect().top) < 5);
  assert.deepEqual(errors, []);
}

const phone = { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true };
const settle = (page, id) => page.waitForFunction((s) => Math.abs(document.querySelector(s).getBoundingClientRect().top) < 5, id);

/** Every project opens its own details in the drawer, and gets them back. */
async function drawers(path) {
  const { page, errors } = await open(path, 390, phone);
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
async function swipe(path) {
  const { page } = await open(path, 390, phone);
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

async function rail(path) {
  const { page } = await open(path, 390, phone);
  const strip = path === '/' ? '[data-index]' : '[data-rail]';
  await page.locator(`${strip} [data-piece="3"]`).tap();
  await settle(page, '#tempmaker');
  assert.equal(await page.locator(`${strip} [data-piece][aria-current]`).getAttribute('href'), '#tempmaker');
  await page.evaluate(() => document.querySelector('#story').scrollIntoView({ behavior: 'instant' }));
  await page.locator(strip).waitFor({ state: 'hidden' });
}

const toEnd = (page) => page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));

/** Devices that can't draw the board get pictures of it, and never download the 3D code. */
async function stills(path) {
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
  await page.goto(base + path, { waitUntil: 'networkidle' });
  assert.equal(await page.evaluate(() => document.documentElement.dataset.board), 'stills');
  const shown = (n) => page.waitForFunction((i) => document.querySelector('.still.on')?.src.endsWith(i), `${path === '/' ? '/stills/night' : '/stills'}/phone-${n}.webp`, { timeout: 8000 });
  await shown(0);
  await page.locator('[data-piece="2"]:visible').first().tap();
  await shown(3);
  await page.evaluate(() => document.querySelector('#story').scrollIntoView({ behavior: 'instant' }));
  await shown(7);
  await toEnd(page);
  await shown(14);
  assert.equal(loaded.some((u) => /\/(board|night)\.[^/]*js$/.test(u)), false, 'the 3D code stays on the server');
}

/** Losing the graphics chip halfway swaps to pictures instead of leaving a hole. */
async function lost(path) {
  const { page } = await open(path, 390, phone);
  await page.waitForFunction(() => document.documentElement.dataset.board === 'ready');
  await page.evaluate(() => document.querySelector('.stage canvas, #board').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await page.waitForFunction(() => document.querySelector('.still.on'));
  assert.equal(await page.evaluate(() => document.documentElement.dataset.board), 'stills');
}

async function clock() {
  const { page } = await open('/classic', 1280);
  const side = () => page.evaluate(() => document.documentElement.dataset.side);
  assert.equal(await side(), 'black');
  await page.locator('[data-clock]').click();
  assert.equal(await side(), 'white');
  await page.reload();
  assert.equal(await side(), 'white', 'the side is remembered');
}

async function links(path) {
  const { page } = await open(path, 1280);
  const resume = await page.request.get(`${base}/Shivansh-Bansal-Resume.pdf`);
  assert.equal(resume.status(), 200);
  const anchors = await page.locator('a[href^="#"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
  for (const id of anchors) assert.equal(await page.locator(id).count(), 1, id);
}

/** Nothing about sound is downloaded before the button is pressed. Then the first capture is heard, once. */
async function sound() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const asked = [], errors = [];
  page.on('request', (r) => /\/sound[./]/.test(new URL(r.url()).pathname) && asked.push(r.url()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.played = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...rest) {
      window.played.push(this.buffer.duration);
      window.ctx = this.context;
      return start.apply(this, rest);
    };
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.documentElement.dataset.board === 'ready');
  const button = page.locator('[data-sound]');
  const go = (id) => page.evaluate((s) => document.querySelector(s).scrollIntoView({ behavior: 'instant' }), id);
  const long = (n) => page.evaluate((least) => window.played.filter((d) => d > least && d < 5).length, n);
  await go('#interncell');
  await page.waitForTimeout(1800);
  await go('.hero');
  await page.waitForTimeout(1500);
  assert.deepEqual(asked, [], 'silent, with nothing downloaded, until asked');
  await button.click();
  await page.waitForFunction(() => window.ctx?.state === 'running');
  assert.equal(await button.textContent(), 'Turn sound off');
  assert.equal(await long(0.5), 0, 'no capture yet');
  await go('#interncell');
  await page.waitForTimeout(2200);
  assert.equal(await long(0.5), 2, 'one strike and one fall');
  await button.click();
  await page.waitForFunction(() => window.ctx.state === 'suspended');
  assert.equal(await button.textContent(), 'Turn sound on');
  assert.deepEqual(errors, []);
}

/** The opening plays at the top, ends by itself, and gives way to a scroll or a direct link. */
async function opening() {
  const state = (page) => page.evaluate(() => document.documentElement.dataset.opening);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(base, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.documentElement.dataset.opening === 'lit');
  await page.waitForFunction(() => !document.documentElement.dataset.opening, null, { timeout: 5000 });
  assert.equal(await page.locator('h1').evaluate((h) => getComputedStyle(h).opacity), '1');
  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => document.documentElement.dataset.opening === 'lit');
  await page.mouse.wheel(0, 200);
  await page.waitForFunction(() => !document.documentElement.dataset.opening, null, { timeout: 600 });
  const direct = await browser.newPage();
  await direct.goto(`${base}/#story`);
  assert.equal(await state(direct), undefined, 'a direct link skips it');
  const calm = await browser.newPage({ reducedMotion: 'reduce' });
  await calm.goto(base);
  assert.equal(await state(calm), undefined, 'reduced motion skips it');
}

const both = (name, run) => Object.fromEntries(['/', '/classic'].map((path) => [`${name} ${path}`, () => run(path)]));
const alone = { ...both('board', board), ...both('lost', lost), sound, opening }; // these need the graphics chip to themselves
const checks = {
  ...both('layout 360', (p) => layout(p, 360)), ...both('layout 768', (p) => layout(p, 768)), ...both('layout 1440', (p) => layout(p, 1440)),
  priceDemo, outboxDemo, formatDemo, textDemo, modelChart, clock,
  ...both('stills', stills), ...both('drawers', drawers), ...both('swipe', swipe), ...both('rail', rail), ...both('links', links),
};
// One browser per check: every open page holds a whole 3D board, and one check must not
// take the rest down with it. Pass a word to run only the checks whose names contain it.
const only = process.argv[3];
try {
  for (const [name, run] of Object.entries({ ...alone, ...checks })) {
    if (only && !name.includes(only)) continue;
    browser = await launch();
    try {
      await run();
      console.log(`ok   ${name}`);
    } catch (e) {
      console.log(`FAIL ${name}\n     ${e.message.split('\n').slice(0, 4).join('\n     ')}`);
      process.exitCode = 1;
    }
    await browser.close().catch(() => {});
  }
} finally {
  await server.stop();
}
