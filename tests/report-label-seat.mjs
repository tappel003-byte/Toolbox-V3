/**
 * Report Builder: Point label seat works on a slide (Tim, Dec 2, 2026).
 *
 * The seat buttons did nothing in the report rail because the report's drawing
 * discards changes to the survey's readings -- and a label's seat used to be
 * written onto every reading. Now the seat belongs to the slide: it is saved
 * with the report, drawn on the slide and in the print, and the survey's
 * readings are never touched ("Report Builder only needs to worry about
 * Report Builder").
 *
 * Run: node tests/report-label-seat.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
const ID = 'rb-label-seat';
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
  await ToolboxDB.putMedia('plan-label-seat', c.toDataURL('image/jpeg', 0.9));
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Label'; rec.lastName = 'Seat';
  rec.planSetup.canvases = [{ id: 'cv1', name: 'Floor Plan', rooms: [], frontDoorFacing: 'E', frontDoor: null,
    plan: { id: 'plan-label-seat', width: 1000, height: 750 } }];
  const pts = [];
  for (let i = 0; i < 9; i++) pts.push({ id: 'p' + i, floorId: 'cv1', x: 150 + (i % 3) * 250, y: 150 + Math.floor(i / 3) * 180, value: (i % 4) * 0.3, createdAt: 1 });
  rec.floorSurvey = { id: 'fs-label-seat', inspectionDate: '2026-11-21', byCanvasId: { cv1: { canvasId: 'cv1', points: pts,
    boundary: [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }],
    areas: [{ id: 'a1', name: 'Main Floor', polygon: [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }] }] } } };
  await ToolboxDB.saveCustomerFile(rec);
}, ID);

await page.goto(`${BASE}?v=labelseat#/file/${ID}/report`, { waitUntil: 'networkidle0' });
await page.waitForFunction(
  () => document.querySelector('.rb-shell')?.getAttribute('data-report-ready') === 'true',
  { timeout: 90000 },
);
await new Promise((r) => setTimeout(r, 2500));
await page.evaluate(() => {
  const thumb = [...document.querySelectorAll('.rb-thumb')].find((t) => /Floor\s*·/.test(t.innerText || ''));
  if (thumb) thumb.click();
});
await page.waitForSelector('.rb-topo-live', { timeout: 30000 });
await new Promise((r) => setTimeout(r, 1500));

// Open the Topo task, then the Readings tab where the seat lives.
await page.evaluate(() => document.querySelector('[data-rb-floor-task="topo"]')?.click());
await new Promise((r) => setTimeout(r, 800));
await page.evaluate(() => {
  const tab = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Readings');
  tab?.click();
});
await new Promise((r) => setTimeout(r, 800));
const seatButton = (label) => page.evaluateHandle((l) =>
  [...document.querySelectorAll('[aria-label="Point label side"] button, [aria-label="Point label seat"] button')]
    .find((b) => b.textContent.trim() === l), label);

const hasSeatPanel = await page.evaluate(() => !!document.querySelector('[aria-label="Point label side"]'));
check('the Point label seat controls are in the rail', hasSeatPanel);

const savedSeat = () => page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const text = JSON.stringify(rec.reportBuilder || {});
  const m = /"labelSeat":(\{[^}]*\})/.exec(text);
  return m ? m[1] : null;
}, ID);
const surveyOffsets = () => page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const pts = rec.floorSurvey.byCanvasId.cv1.points;
  return pts.filter((p) => p.labelDx !== undefined || p.labelDy !== undefined).length;
}, ID);

await (await seatButton('Left')).asElement().click();
await new Promise((r) => setTimeout(r, 2200));
const left = await savedSeat();
check('Left is saved with the report slide', !!left && /"side":"left"/.test(left), String(left));
check("and the survey's readings were not touched", (await surveyOffsets()) === 0);

await (await seatButton('Top')).asElement().click();
await new Promise((r) => setTimeout(r, 2200));
const top = await savedSeat();
check('Top joins Left (side and height are both kept)', !!top && /"side":"left"/.test(top) && /"height":"top"/.test(top), String(top));

await (await seatButton('Center')).asElement().click();
await new Promise((r) => setTimeout(r, 2200));
const center = await savedSeat();
check('Center is saved', !!center && /"mode":"center"/.test(center), String(center));
check('still nothing written to the survey', (await surveyOffsets()) === 0);

// The picture changes: the same slide composed for print with and without a seat.
const composed = await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const api = window.ToolboxFloorSurvey;
  const base = { canvasId: 'cv1', epochId: 'fs-label-seat', scope: 'all', areaId: null };
  const plain = await api.composeReportTopoFigureForPage(rec, { ...base, settings: { showPoints: true, showLabels: true } }, async () => null);
  const seated = await api.composeReportTopoFigureForPage(rec, { ...base, settings: { showPoints: true, showLabels: true, labelSeat: { mode: 'center' }, labelGapSteps: 2 } }, async () => null);
  return { same: plain.dataUrl === seated.dataUrl };
}, ID);
check('the printed figure puts the labels where the seat says', composed.same === false);

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
