/**
 * Several Floor Surveys: the real screens (Tim, Dec 7, 2026).
 * ⋯ → New survey, the date chips, switching, and that no reading is lost.
 *
 * Serves the repository to Chromium from disk, so no server is started:
 *   node tests/floor-surveys-ui.mjs
 */
import { createRequire } from 'module';
import { readFileSync, existsSync, statSync } from 'fs';
import { extname, join } from 'path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = new URL('..', import.meta.url).pathname;
const ORIGIN = 'http://127.0.0.1:8765';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
  '.map': 'application/json', '.woff2': 'font/woff2' };
const ID = 'fs-multi';
const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
await context.route(`${ORIGIN}/**`, (route) => {
  const url = new URL(route.request().url());
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = join(ROOT, rel);
  if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) return route.fulfill({ status: 404, body: 'not found' });
  return route.fulfill({ status: 200, contentType: TYPES[extname(file)] || 'application/octet-stream', body: readFileSync(file) });
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => window.ToolboxDB && window.ToolboxApp && window.ToolboxFloorSurveys, null, { timeout: 30000 });

await page.evaluate(async (id) => {
  const c = document.createElement('canvas'); c.width = 1000; c.height = 750;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 750); x.strokeRect(40, 40, 920, 670);
  await ToolboxDB.putMedia('plan-multi', c.toDataURL('image/jpeg', 0.9));
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Multi'; rec.lastName = 'Survey'; rec.propertyAddress = '1 Test Rd';
  rec.planSetup.canvases = [{ id: 'cv1', name: '1st Floor', rooms: [], frontDoorFacing: 'E', frontDoor: null,
    plan: { id: 'plan-multi', width: 1000, height: 750 } }];
  const square = [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }];
  const pts = [];
  for (let i = 0; i < 6; i++) pts.push({ id: 'p' + i, floorId: 'cv1', index: i + 1, x: 150 + (i % 3) * 250, y: 150 + Math.floor(i / 3) * 180, value: 9 + i * 0.1, createdAt: 1 });
  rec.floorSurvey = { id: 'fs-multi-1', schemaVersion: 1, inspectionDate: '2026-09-11', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    byCanvasId: { cv1: { canvasId: 'cv1', createdAt: 1, updatedAt: 1, boundary: square, areas: [{ id: 'a1', name: 'Main Floor', polygon: square }], points: pts } } };
  await ToolboxDB.saveCustomerFile(rec);
}, ID);

await page.goto(`${ORIGIN}/index.html#/file/${ID}/floor`, { waitUntil: 'load' });
await page.waitForSelector('button[aria-label="More"]', { timeout: 60000 });
await wait(1500);
check('with one survey there are no date chips', (await page.locator('[data-survey-chips]').count()) === 0);

// ⋯ → New survey
await page.click('button[aria-label="More"]');
const hasItem = await page.getByRole('menuitem', { name: 'New survey' }).count();
check('⋯ has New survey under Survey date', hasItem === 1);
await page.getByRole('menuitem', { name: 'New survey' }).click();
const start = page.getByRole('button', { name: 'Start', exact: true });
check('Start waits for a date', await start.isDisabled());
await page.fill('#fs-new-survey-date', '2027-03-01');
await start.click();
await wait(2500);

const state = async () => page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const fs = rec.floorSurvey;
  const all = [].concat(Object.values(fs.byCanvasId), ...(fs.otherSurveys || []).map((s) => Object.values(s.byCanvasId)));
  return {
    date: fs.inspectionDate,
    working: Object.values(fs.byCanvasId).flatMap((l) => l.points || []).map((p) => p.id),
    parked: (fs.otherSurveys || []).map((s) => s.inspectionDate),
    every: all.flatMap((l) => l.points || []).map((p) => p.id).sort(),
    boundary: (fs.byCanvasId.cv1.boundary || []).length,
    area: fs.byCanvasId.cv1.areas && fs.byCanvasId.cv1.areas[0] && fs.byCanvasId.cv1.areas[0].name,
  };
}, ID);
let st = await state();
check('the new survey is the working one, dated, with no readings and the boundary kept',
  st.date === '2027-03-01' && st.working.length === 0 && st.boundary === 4 && st.area === 'Main Floor', JSON.stringify(st));
check('the September survey is parked whole', st.parked.length === 1 && st.parked[0] === '2026-09-11' && st.every.length === 6, JSON.stringify(st));

const chips = await page.locator('[data-survey-chip]').allInnerTexts();
check('two date chips appear, the new one filled', chips.length === 2 && (await page.locator('[data-survey-chip="working"]').count()) === 1, JSON.stringify(chips));

// Switch back by tapping the other chip
await page.locator('[data-survey-chip="other"]').click();
await wait(2500);
st = await state();
check('tapping the other date makes it the working survey with its readings back', st.date === '2026-09-11' && st.working.length === 6 && st.parked[0] === '2027-03-01', JSON.stringify(st));
const working = await page.locator('[data-survey-chip="working"]').innerText();
check('the chip on screen is the one being worked on', /2026/.test(working), working);

const clear = await page.evaluate(() => [...document.querySelectorAll('[data-survey-chip]')].every((chip) => {
  const r = chip.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return hit && chip.contains(hit);
}));
check('no chip sits under the Data button or anything else (desktop)', clear);
await page.screenshot({ path: '/tmp/claude-0/floor-surveys-ui.png' });

// Phone width: the chips strip and the New survey panel still fit and nothing covers a chip.
await page.setViewportSize({ width: 390, height: 844 });
await wait(800);
const clearPhone = await page.evaluate(() => [...document.querySelectorAll('[data-survey-chip]')].every((chip) => {
  const r = chip.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return hit && chip.contains(hit) && r.right <= window.innerWidth;
}));
check('no chip is covered or off the screen at phone width', clearPhone);
await page.click('button[aria-label="More"]');
await page.getByRole('menuitem', { name: 'New survey' }).click();
await wait(300);
const panel = await page.evaluate(() => {
  const input = document.querySelector('#fs-new-survey-date');
  const r = input && input.getBoundingClientRect();
  const start = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Start');
  const sr = start && start.getBoundingClientRect();
  return !!(r && sr && r.left >= 0 && sr.right <= window.innerWidth);
});
check('the New survey panel fits inside a phone screen', panel);
await page.screenshot({ path: '/tmp/claude-0/floor-surveys-phone.png' });
check('no script errors on the page', errors.length === 0, errors.slice(0, 2).join(' | '));

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
