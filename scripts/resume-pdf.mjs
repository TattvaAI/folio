// Renders resume/resume.html to a one-page A4 PDF with the installed Chrome.
// Any <mark> left in the HTML is an unfilled blank, so the file is named DRAFT.
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const dir = new URL('../resume/', import.meta.url);
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  await page.goto(new URL('resume.html', dir).href);
  const fontLoaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some((f) => f.family.includes('Literata') && f.status === 'loaded');
  });
  if (!fontLoaded) throw new Error('Literata did not load; run npm install first');

  const blanks = await page.locator('mark').allTextContents();
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true });
  const pages = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0;

  const name = `Shivansh-Bansal-Resume${blanks.length ? '-DRAFT' : ''}.pdf`;
  await writeFile(new URL(name, dir), pdf);
  if (!blanks.length) await writeFile(new URL(`../public/${name}`, dir), pdf); // the copy the site links to
  console.log(`resume/${name}: ${pages} page(s), ${blanks.length} blank(s) ${blanks.join(' ')}`);
  if (pages !== 1) process.exitCode = 1;
} finally {
  await browser.close();
}
