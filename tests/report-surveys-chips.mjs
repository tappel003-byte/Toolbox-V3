/**
 * Report Builder: the surveys on a file as date chips; a chip brings that survey's Floor sheets in
 * (Tim, Dec 8, 2026). Real Chromium, files served from disk (no server):
 *   node tests/report-surveys-chips.mjs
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
const ID = 'rb-surveys';
const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1500, height: 950 }, serviceWorkers: 'block' });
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
  await ToolboxDB.putMedia('plan-rbs', c.toDataURL('image/jpeg', 0.9));
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Report'; rec.lastName = 'Surveys'; rec.propertyAddress = '1 Test Rd';
  rec.planSetup.canvases = [{ id: 'cv1', name: '1st Floor', rooms: [], frontDoorFacing: 'E', frontDoor: null, plan: { id: 'plan-rbs', width: 1000, height: 750 } }];
  const square = [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }];
  const pts = [];
  for (let i = 0; i < 6; i++) pts.push({ id: 'p' + i, floorId: 'cv1', index: i + 1, x: 150 + (i % 3) * 250, y: 150 + Math.floor(i / 3) * 180, value: 9 + i * 0.1, createdAt: 1 });
  rec.floorSurvey = { id: 'fs-rbs-1', schemaVersion: 1, inspectionDate: '2026-09-11', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    byCanvasId: { cv1: { canvasId: 'cv1', createdAt: 1, updatedAt: 1, boundary: square, areas: [{ id: 'a1', name: 'Main Floor', polygon: square }], points: pts } } };
  await ToolboxDB.saveCustomerFile(rec);
}, ID);

async function openReport() {
  await page.goto(`${ORIGIN}/index.html?v=${Date.now()}#/file/${ID}/report`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('.rb-shell')?.getAttribute('data-report-ready') === 'true', { timeout: 90000 });
  await wait(2500);
}
const floorThumbs = () => page.evaluate(() => [...document.querySelectorAll('.rb-thumb')]
  .filter((t) => /^floor-/.test(t.getAttribute('data-page-id') || '') && !/reserved/.test(t.getAttribute('data-page-id') || ''))
  .map((t) => ({ id: t.getAttribute('data-page-id'), text: t.innerText.replace(/\s+/g, ' ').trim() })));
const pillText = async () => page.evaluate(() => {
  const pill = document.querySelector('.rb-sheet:not(.rb-sheet--thumb) [data-rb-floor-kind="pill"]');
  return pill ? pill.innerText.replace(/\s+/g, ' ').trim() : '';
});
async function showPage(id) {
  await page.evaluate((pid) => document.querySelector(`.rb-thumb[data-page-id="${pid}"]`).click(), id);
  await wait(3000);
}

// 1. A report with one survey: no chips, and the Floor sheet draws September.
await openReport();
check('with one survey there is no chip strip', (await page.locator('[data-rb-surveys]:not([hidden])').count()) === 0);
let thumbs = await floorThumbs();
check('the report has its Floor sheet', thumbs.length >= 1, JSON.stringify(thumbs));
await showPage(thumbs[0].id);
check('the Floor sheet draws September (H 9.5)', /9\.5/.test(await pillText()), await pillText());

// 2. Another survey is started (Floor Survey's own logic), with different readings.
await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  ToolboxFloorSurveys.startSurvey(rec, '2027-03-01');
  const layer = rec.floorSurvey.byCanvasId.cv1;
  for (let i = 0; i < 6; i++) layer.points.push({ id: 'm' + i, floorId: 'cv1', index: i + 1, x: 150 + (i % 3) * 250, y: 150 + Math.floor(i / 3) * 180, value: 7 + i * 0.1, createdAt: 2 });
  rec.updatedAt = new Date().toISOString();
  await ToolboxDB.saveCustomerFile(rec);
}, ID);

await openReport();
const chips = await page.locator('[data-rb-survey-chip]').allInnerTexts();
check('two date chips appear in Report Builder', chips.length === 2, JSON.stringify(chips));
check('September is in the report (check); March is not (plus)', /✓.*Sep 11, 2026/.test(chips[0]) && /\+.*Mar 1, 2027/.test(chips[1]), JSON.stringify(chips));
thumbs = await floorThumbs();
check('starting a survey did not add or remove report sheets', thumbs.length === 1, JSON.stringify(thumbs));
await showPage(thumbs[0].id);
check('the existing Floor sheet still draws September, not the new survey', /9\.5/.test(await pillText()), await pillText());

// 3. Tap March: its Floor sheet comes in under the level.
await page.locator('[data-rb-survey-chip]', { hasText: 'Mar 1, 2027' }).click();
await wait(5000);
thumbs = await floorThumbs();
check('tapping the chip adds that survey\'s Floor sheet', thumbs.length === 2, JSON.stringify(thumbs));
check('the new sheet is titled with its date and sits after the level\'s existing sheet',
  /Mar 1, 2027/.test(thumbs[1].text) && !/Mar 1, 2027/.test(thumbs[0].text), JSON.stringify(thumbs));
const active = await page.evaluate(() => document.querySelector('.rb-sheet:not(.rb-sheet--thumb)').getAttribute('data-page-id'));
check('the new sheet is the one on screen', active === thumbs[1].id, active);
check('the new sheet draws March (H 7.5)', /7\.5/.test(await pillText()), await pillText());
const chipsAfter = await page.locator('[data-rb-survey-chip]').allInnerTexts();
check('both chips now show as in the report', chipsAfter.every((t) => /✓/.test(t)), JSON.stringify(chipsAfter));

// 4. It persists; September's sheet still draws September.
await wait(2000);
await openReport();
thumbs = await floorThumbs();
check('after reopening, both surveys\' sheets are there', thumbs.length === 2, JSON.stringify(thumbs));
await showPage(thumbs[0].id);
const sept = await pillText();
await showPage(thumbs[1].id);
const mar = await pillText();
check('after reopening, each sheet still draws its own survey', /9\.5/.test(sept) && /7\.5/.test(mar), `${sept} | ${mar}`);

// 5. Tapping a chip that is in the report goes to its sheets.
await showPage(thumbs[0].id);
await page.locator('[data-rb-survey-chip]', { hasText: 'Mar 1, 2027' }).click();
await wait(1500);
const jumped = await page.evaluate(() => document.querySelector('.rb-sheet:not(.rb-sheet--thumb)').getAttribute('data-page-id'));
check('tapping a chip that is in the report goes to its sheet', jumped === thumbs[1].id, jumped);

// 6. Switching the working survey in Floor Survey does not change what either sheet draws.
await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const sept = ToolboxFloorSurveys.listSurveys(rec).find((s) => !s.working);
  ToolboxFloorSurveys.switchSurvey(rec, sept.surveyId);
  rec.updatedAt = new Date().toISOString();
  await ToolboxDB.saveCustomerFile(rec);
}, ID);
await openReport();
thumbs = await floorThumbs();
await showPage(thumbs[0].id);
const sept2 = await pillText();
await showPage(thumbs[1].id);
const mar2 = await pillText();
check('switching the working survey leaves each sheet on its own survey', /9\.5/.test(sept2) && /7\.5/.test(mar2), `${sept2} | ${mar2}`);

check('no script errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
