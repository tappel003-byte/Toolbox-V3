/**
 * Report Builder: zoomed past Fit, a drag on empty page moves around the canvas
 * on EVERY slide, not only the Floor Survey drawing (Tim, Dec 2, 2026).
 * Boxes, grips, buttons and typed text keep their own behaviour. At Fit nothing changes.
 *
 * Run: node tests/report-zoomed-drag-all-slides.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
const ID = 'rb-zoomed-all';
const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  headless: 'new',
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 950 });
await page.goto(BASE, { waitUntil: 'networkidle0' });
await page.evaluate(async (id) => {
  const rec = ToolboxApp.blankCustomerFile(id);
  rec.firstName = 'Zoom'; rec.lastName = 'All'; rec.propertyAddress = '1 Test Rd';
  await ToolboxDB.saveCustomerFile(rec);
}, ID);
await page.goto(`${BASE}?v=zoomall#/file/${ID}/report`, { waitUntil: 'networkidle0' });
await page.waitForFunction(
  () => document.querySelector('.rb-shell')?.getAttribute('data-report-ready') === 'true',
  { timeout: 90000 },
);
await wait(2000);

const scrollPos = () => page.evaluate(() => {
  const s = document.querySelector('.rb-stage');
  return { left: Math.round(s.scrollLeft), top: Math.round(s.scrollTop), zoomed: s.classList.contains('rb-stage--zoomed') };
});
async function zoomIn() {
  for (let i = 0; i < 4; i++) { await page.click('#rb-zoom-in'); await wait(200); }
  await wait(600);
  await page.evaluate(() => {
    const s = document.querySelector('.rb-stage');
    s.scrollLeft = Math.max(0, (s.scrollWidth - s.clientWidth) / 2);
    s.scrollTop = Math.max(0, (s.scrollHeight - s.clientHeight) / 2);
  });
  await wait(300);
}
// A spot on the sheet that is empty page: not inside a box, text, button or grip.
const emptySpot = () => page.evaluate(() => {
  const sheet = document.querySelector('.rb-sheet');
  const sr = sheet.getBoundingClientRect();
  const st = document.querySelector('.rb-stage').getBoundingClientRect();
  const owns = 'a, button, input, textarea, label, select, [contenteditable="true"], [data-rb-cover-box], [data-rb-penlog-box], [data-rb-floor-box], [data-rb-ov], [data-rb-brand-box]';
  for (let y = Math.max(sr.top, st.top) + 20; y < Math.min(sr.bottom, st.bottom) - 20; y += 23) {
    for (let x = Math.max(sr.left, st.left) + 20; x < Math.min(sr.right, st.right) - 20; x += 29) {
      const el = document.elementFromPoint(x, y);
      if (el && el.closest('.rb-sheet') && !el.closest(owns)) return { x, y };
    }
  }
  return null;
});
async function drag(spot, dx, dy) {
  await page.mouse.move(spot.x, spot.y);
  await page.mouse.down();
  await page.mouse.move(spot.x + dx / 2, spot.y + dy / 2, { steps: 4 });
  await page.mouse.move(spot.x + dx, spot.y + dy, { steps: 4 });
  await page.mouse.up();
  await wait(400);
}

const thumbs = await page.evaluate(() => [...document.querySelectorAll('.rb-thumb')].map((t) => (t.innerText || '').trim().replace(/\s+/g, ' ')));
console.log('slides:', JSON.stringify(thumbs));
check('the report has more than one kind of slide', thumbs.length >= 2, String(thumbs.length));

for (let i = 0; i < Math.min(thumbs.length, 3); i++) {
  await page.evaluate((n) => document.querySelectorAll('.rb-thumb')[n].click(), i);
  await wait(1500);
  // Each slide starts at Fit, whatever the last one did.
  if ((await scrollPos()).zoomed) { await page.click('#rb-zoom-level'); await wait(500); }
  const label = `slide ${i + 1} (${thumbs[i].slice(0, 20)})`;

  // At Fit, a drag on empty page does not scroll anything.
  const fitSpot = await emptySpot();
  if (fitSpot) {
    const before = await scrollPos();
    await drag(fitSpot, -80, -60);
    const after = await scrollPos();
    check(`${label}: at Fit, dragging empty page scrolls nothing`, !before.zoomed && before.left === after.left && before.top === after.top);
  }

  await zoomIn();
  const spot = await emptySpot();
  if (!spot) {
    // A sheet that is all text (Discussion) has nowhere empty to start from: typed text keeps the pointer.
    console.log(`SKIP  ${label}: no empty page to start a drag from`);
    await page.click('#rb-zoom-level');
    await wait(500);
    continue;
  }
  const b = await scrollPos();
  check(`${label}: stage is zoomed`, b.zoomed, JSON.stringify(b));
  await drag(spot, -120, -80);
  const a = await scrollPos();
  check(`${label}: zoomed, dragging empty page moves around the canvas`,
    a.left !== b.left || a.top !== b.top, `${JSON.stringify(b)} -> ${JSON.stringify(a)}`);

  // Back to Fit for the next slide.
  await page.click('#rb-zoom-level');
  await wait(500);
}

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
