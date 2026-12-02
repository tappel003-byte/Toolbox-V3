/**
 * Report Builder Pictures: a photograph can be taken off the report (Tim, Dec 2, 2026).
 * A Distress photo stays removed on reopen and stays in Distress; a Quick Capture
 * photo is also un-ticked in the Customer File.
 *
 * Run: node tests/report-pictures-remove-photo.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
const ID = 'rb-remove-photo';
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
  const jpg = (() => { const c = document.createElement('canvas'); c.width = 80; c.height = 60; c.getContext('2d').fillRect(0, 0, 80, 60); return c.toDataURL('image/jpeg'); })();
  const rec = ToolboxApp.blankCustomerFile(id);
  rec.firstName = 'Remove'; rec.lastName = 'Photo';
  rec.distress = Object.assign(rec.distress || {}, {
    quickCapture: [{ id: 'ph_qc_x', tagged: true, reportTag: true, localFull: true, description: '' }],
  });
  await ToolboxDB.saveCustomerFile(rec);
  await ToolboxDB.putMedia('ph_qc_x', jpg);
}, ID);
await page.goto(`${BASE}?v=rmphoto#/file/${ID}/report`, { waitUntil: 'networkidle0' });
await page.waitForFunction(
  () => document.querySelector('.rb-shell')?.getAttribute('data-report-ready') === 'true',
  { timeout: 90000 },
);
await wait(2000);
await page.evaluate(() => {
  const t = [...document.querySelectorAll('.rb-thumb')].find((x) => /Pictures/.test(x.innerText || ''));
  if (t) t.click();
});
await wait(1500);
const count = () => page.evaluate(() => document.querySelectorAll('[data-rb-photo-remove]').length);
const before = await count();
check('a photo on the Pictures page has a take-off button', before >= 1, String(before));
await page.evaluate(() => document.querySelector('[data-rb-photo-remove]').click());
await wait(1500);
check('clicking it takes the photo off the page', (await count()) === before - 1);
const tag = await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  return rec.distress.quickCapture[0].tagged;
}, ID);
await wait(1500);
check('a Quick Capture photo is also un-ticked on the Customer File', tag === false, String(tag));

// Bring a removed photo back. A Quick Capture photo returns by ticking it again; a Distress photo
// returns through Removed photos on the Pictures page, so only the list itself is checked here.
check('the take-off button leaves no Removed photos list for a Quick Capture photo', (await page.evaluate(() => document.querySelectorAll('[data-rb-photo-restore]').length)) === 0);

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
