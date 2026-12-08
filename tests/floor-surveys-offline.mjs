/**
 * Several Floor Surveys work with no signal (Tim, Dec 8, 2026: "make sure that it still
 * works in the field without signal").
 *
 * Installs the app with its real service worker, takes the browser offline, reloads
 * from the cache, and starts a new survey and switches between them.
 * Files are served to the page from disk (no server):  node tests/floor-surveys-offline.mjs
 */
import { createRequire } from 'module';
import { readFileSync, existsSync, statSync } from 'fs';
import { extname, join } from 'path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const ROOT = new URL('..', import.meta.url).pathname;
const ORIGIN = 'http://127.0.0.1:8765';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.map': 'application/json' };
const ID = 'fs-offline';
const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = '1';
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
let served = 0;
await context.route(`${ORIGIN}/**`, (route) => {
  const url = new URL(route.request().url());
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = join(ROOT, rel);
  if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) return route.fulfill({ status: 404, body: 'not found' });
  served += 1;
  return route.fulfill({ status: 200, contentType: TYPES[extname(file)] || 'application/octet-stream', body: readFileSync(file) });
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

// 1. Online: install the app, let the service worker cache the shell.
await page.goto(`${ORIGIN}/index.html`, { waitUntil: 'load' });
await page.waitForFunction(() => window.ToolboxDB && window.ToolboxApp && window.ToolboxFloorSurveys, null, { timeout: 30000 });
await page.waitForFunction(async () => {
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(reg && reg.active);
}, null, { timeout: 30000 });
await wait(4000);
const cached = await page.evaluate(async () => {
  const names = await caches.keys();
  const out = {};
  for (const n of names) out[n] = (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname);
  return out;
});
const shellName = Object.keys(cached).find((n) => /^toolbox-shell-/.test(n)) || '';
const cachedPaths = shellName ? cached[shellName] : [];
check('the service worker has cached the app shell', cachedPaths.length > 40, `${shellName} ${cachedPaths.length} files`);
check('the new survey module is in the cached shell', cachedPaths.includes('/js/floor-surveys.js'));
check('the Floor Survey bundle is in the cached shell', cachedPaths.includes('/js/floor-survey/floor-survey.js'));

await page.evaluate(async (id) => {
  const c = document.createElement('canvas'); c.width = 1000; c.height = 750;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 750); x.strokeRect(40, 40, 920, 670);
  await ToolboxDB.putMedia('plan-off', c.toDataURL('image/jpeg', 0.9));
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Off'; rec.lastName = 'Line'; rec.propertyAddress = '1 Test Rd';
  rec.planSetup.canvases = [{ id: 'cv1', name: '1st Floor', rooms: [], frontDoorFacing: 'E', frontDoor: null, plan: { id: 'plan-off', width: 1000, height: 750 } }];
  const square = [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }];
  const pts = [];
  for (let i = 0; i < 6; i++) pts.push({ id: 'p' + i, floorId: 'cv1', index: i + 1, x: 150 + (i % 3) * 250, y: 150 + Math.floor(i / 3) * 180, value: 9 + i * 0.1, createdAt: 1 });
  rec.floorSurvey = { id: 'fs-off-1', schemaVersion: 1, inspectionDate: '2026-09-11', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    byCanvasId: { cv1: { canvasId: 'cv1', createdAt: 1, updatedAt: 1, boundary: square, areas: [{ id: 'a1', name: 'Main Floor', polygon: square }], points: pts } } };
  await ToolboxDB.saveCustomerFile(rec);
}, ID);

// 2. No signal. Reload from the cache and open the survey.
await context.setOffline(true);
served = 0;
await page.goto(`${ORIGIN}/index.html#/file/${ID}/floor`, { waitUntil: 'load' });
check('offline, navigator reports no connection', (await page.evaluate(() => navigator.onLine)) === false);
await page.waitForSelector('button[aria-label="More"]', { timeout: 60000 });
await wait(1500);
check('the app reopens offline with the new module loaded', await page.evaluate(() => !!window.ToolboxFloorSurveys));
check('nothing was fetched from the network while offline', served === 0, `${served} requests reached the network`);

// 3. Offline: New survey, chips, switch.
await page.click('button[aria-label="More"]');
await page.getByRole('menuitem', { name: 'New survey' }).click();
await page.fill('#fs-new-survey-date', '2027-03-01');
await page.getByRole('button', { name: 'Start', exact: true }).click();
await wait(2500);
const state = async () => page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const fs = rec.floorSurvey;
  return { date: fs.inspectionDate, working: Object.values(fs.byCanvasId).flatMap((l) => l.points || []).length, parked: (fs.otherSurveys || []).map((s) => s.inspectionDate) };
}, ID);
let st = await state();
check('offline, a new survey is started and saved on this device', st.date === '2027-03-01' && st.working === 0 && st.parked[0] === '2026-09-11', JSON.stringify(st));
check('offline, the date chips appear', (await page.locator('[data-survey-chip]').count()) === 2);
await page.locator('[data-survey-chip="other"]').click();
await wait(2500);
st = await state();
check('offline, switching back brings the readings back', st.date === '2026-09-11' && st.working === 6, JSON.stringify(st));
check('offline, the new survey survives a reload', await (async () => {
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[data-survey-chip]', { timeout: 60000 });
  return (await page.locator('[data-survey-chip]').count()) === 2;
})());
check('no script errors while offline', errors.length === 0, errors.slice(0, 2).join(' | '));

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
