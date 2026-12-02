/**
 * Floor Survey: Done opens a close-out sheet (Tim, Dec 1, 2026).
 *
 * "Are you done taking readings?" No goes back to the readings and changes
 * nothing. Yes shows Save all, whether to send the black-and-white contours to
 * Distress Survey, and which boundary when a level has more than one. Finish
 * carries out the answers. Nothing is sent just because Done was pressed.
 *
 * Run: node tests/floor-survey-closeout.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
const ID = 'floor-closeout';
const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

const browser = await puppeteer.launch({
  headless: 'new',
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 900 });
await page.goto(BASE, { waitUntil: 'networkidle0' });

await page.evaluate(async (id) => {
  const c = document.createElement('canvas'); c.width = 1000; c.height = 750;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 750);
  await ToolboxDB.putMedia('plan-closeout', c.toDataURL('image/jpeg', 0.9));
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Close'; rec.lastName = 'Out';
  rec.planSetup.canvases = [{ id: 'cv1', name: 'Main Level', rooms: [], frontDoorFacing: 'E', frontDoor: null,
    plan: { id: 'plan-closeout', width: 1000, height: 750 } }];
  const pts = [];
  for (let i = 0; i < 9; i++) pts.push({ id: 'p' + i, x: 150 + (i % 3) * 250, y: 150 + Math.floor(i / 3) * 180, value: (i % 4) * 0.3, createdAt: 1 });
  rec.floorSurvey = { id: 'fs-closeout', byCanvasId: { cv1: { canvasId: 'cv1', points: pts,
    boundary: [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }],
    areas: [
      { id: 'm', name: 'Main House', polygon: [{ x: 40, y: 40 }, { x: 560, y: 40 }, { x: 560, y: 710 }, { x: 40, y: 710 }] },
      { id: 'g', name: 'Garage', polygon: [{ x: 560, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 560, y: 710 }] },
    ] } } };
  await ToolboxDB.saveCustomerFile(rec);
}, ID);

const contourArea = () => page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const layer = rec.planSetup.canvases[0].contourLayer;
  return layer && layer.areaName ? layer.areaName : null;
}, ID);
const sheetOpen = () => page.evaluate(() => !!document.querySelector('[data-floor-closeout]'));

await page.goto(`${BASE}?v=closeout#/file/${ID}/floor`, { waitUntil: 'networkidle0' });
await page.waitForSelector('[data-floor-done]', { timeout: 60000 });
await new Promise((r) => setTimeout(r, 1500));

await page.click('[data-floor-done]');
await page.waitForSelector('[data-floor-closeout]');
const asked = await page.evaluate(() => document.querySelector('[data-floor-closeout]').innerText);
check('Done asks "Are you done taking readings?" and sends nothing yet',
  /Are you done taking readings\?/.test(asked) && (await contourArea()) === null, asked.replace(/\s+/g, ' '));

await page.click('[data-closeout-no]');
await new Promise((r) => setTimeout(r, 300));
check('No goes back to the readings and changes nothing',
  !(await sheetOpen()) && (await contourArea()) === null);

await page.click('[data-floor-done]');
await page.waitForSelector('[data-closeout-yes]');
await page.click('[data-closeout-yes]');
await page.waitForSelector('[data-closeout-save-all]');
check('a level with two boundaries asks which one',
  await page.evaluate(() => !!document.querySelector('[data-closeout-boundaries]')));

await page.click('[data-closeout-save-all]');
await page.waitForSelector('[data-closeout-saved]', { timeout: 20000 });
const saved = await page.evaluate(() => document.querySelector('[data-closeout-saved]').innerText);
check('Save all shows a checkmark with the time, only after the save finished', /^✓ Saved\s+\S+/.test(saved), saved);

const garage = await page.evaluateHandle(() =>
  Array.from(document.querySelectorAll('[data-floor-closeout] button')).find((b) => b.textContent.trim() === 'Garage'));
await garage.asElement().click();
await page.click('[data-closeout-finish]');
await page.waitForFunction(() => !document.querySelector('[data-floor-closeout]'), { timeout: 30000 });
check('Finish with Yes sends only the chosen boundary', (await contourArea()) === 'Garage', String(await contourArea()));

await page.click('[data-floor-done]');
await page.waitForSelector('[data-closeout-yes]');
await page.click('[data-closeout-yes]');
await page.click('[data-closeout-send-no]');
check('answering No hides the boundary question',
  await page.evaluate(() => !document.querySelector('[data-closeout-boundaries]')));
await page.click('[data-closeout-finish]');
await page.waitForFunction(() => !document.querySelector('[data-floor-closeout]'), { timeout: 30000 });
check('Finish with No leaves the contour exactly as it was', (await contourArea()) === 'Garage');

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
