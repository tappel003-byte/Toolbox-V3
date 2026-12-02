/**
 * Calvert (Tim, Dec 2, 2026): the cover's "Survey Date:" was blank although
 * Floor Survey had a date. The cover captured the date once, when the report
 * was assembled, and never read it again. It now reads the record on every
 * open -- unless the investigator typed a date over it.
 *
 * Also proves the email line fills from the Customer File when there is one.
 *
 * Run: node tests/report-cover-live-survey-date.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
const ID = 'rb-cover-live-date';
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
await page.setViewport({ width: 1600, height: 1000 });
await page.goto(BASE, { waitUntil: 'networkidle0' });

await page.evaluate(async (id) => {
  const c = document.createElement('canvas'); c.width = 1000; c.height = 750;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 750);
  await ToolboxDB.putMedia('plan-cover-date', c.toDataURL('image/jpeg', 0.9));
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Sean'; rec.lastName = 'Calvert';
  rec.email = 'sean@example.com'; rec.cellPhone = '505-555-0100';
  rec.propertyAddress = '95 Calle Mirador\nTaos County, NM 87557';
  rec.planSetup.canvases = [{ id: 'cv1', name: 'Floor Plan', rooms: [], frontDoorFacing: 'E', frontDoor: null,
    plan: { id: 'plan-cover-date', width: 1000, height: 750 } }];
  const pts = [];
  for (let i = 0; i < 9; i++) pts.push({ id: 'p' + i, x: 150 + (i % 3) * 250, y: 150 + Math.floor(i / 3) * 180, value: (i % 4) * 0.3, createdAt: 1 });
  // No survey date yet when the report is first assembled.
  rec.floorSurvey = { id: 'fs-cover-date', byCanvasId: { cv1: { canvasId: 'cv1', points: pts,
    boundary: [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }],
    areas: [{ id: 'a1', name: 'Main Floor', polygon: [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }] }] } } };
  await ToolboxDB.saveCustomerFile(rec);
}, ID);

async function openCover(tag) {
  await page.goto(`${BASE}?v=${tag}#/file/${ID}/report`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(
    () => document.querySelector('.rb-shell')?.getAttribute('data-report-ready') === 'true',
    { timeout: 90000 },
  );
  await new Promise((r) => setTimeout(r, 2500));
  return page.evaluate(() => {
    const t = (sel) => (document.querySelector(sel)?.innerText || '').trim();
    return { email: t('.rb-cover__email'), date: t('.rb-cover__date-value') };
  });
}
async function setDate(iso) {
  await page.evaluate(async (id, iso) => {
    const rec = await ToolboxDB.getCustomerFile(id);
    rec.floorSurvey.inspectionDate = iso;
    await ToolboxDB.saveCustomerFile(rec);
  }, ID, iso);
}

const first = await openCover('one');
check('email fills from the Customer File', first.email === 'sean@example.com', JSON.stringify(first));
check('no survey date yet, so the line is empty', first.date === '', JSON.stringify(first));

await setDate('2026-11-21');
const second = await openCover('two');
check('a date set in Floor Survey afterwards reaches the cover', second.date === '11/21/26', JSON.stringify(second));

await setDate('2026-11-27');
const third = await openCover('three');
check('and follows a later change while the cover still holds the seeded date', third.date === '11/27/26', JSON.stringify(third));

// The investigator types their own date over the cover; Floor Survey changes again.
await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const cover = rec.reportBuilder.pages.find((p) => p.type === 'cover');
  cover.reportText.surveyDate = 'Nov 20 and 21, 2026';
  await ToolboxDB.saveCustomerFile(rec);
}, ID);
await setDate('2026-12-01');
const fourth = await openCover('four');
check('a date typed on the cover is left alone', /Nov 20 and 21, 2026/.test(fourth.date), JSON.stringify(fourth));

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
