/**
 * Report Builder: zoomed past Fit, dragging the drawing moves around the canvas
 * (Tim, Dec 2, 2026). At Fit the drawing still moves inside its frame.
 *
 * "How do you know you're moving it to the right location if you can't see the
 * whole thing? As soon as it's zoomed, you're just moving around the canvas."
 *
 * Run: node tests/report-zoomed-drag-scrolls-canvas.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
const ID = 'rb-zoomed-drag';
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
await page.setViewport({ width: 1500, height: 950 });
await page.goto(BASE, { waitUntil: 'networkidle0' });

await page.evaluate(async (id) => {
  const c = document.createElement('canvas'); c.width = 1000; c.height = 750;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 750); x.strokeRect(40, 40, 920, 670);
  await ToolboxDB.putMedia('plan-zoomed-drag', c.toDataURL('image/jpeg', 0.9));
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Zoom'; rec.lastName = 'Drag';
  rec.planSetup.canvases = [{ id: 'cv1', name: 'Floor Plan', rooms: [], frontDoorFacing: 'E', frontDoor: null,
    plan: { id: 'plan-zoomed-drag', width: 1000, height: 750 } }];
  const pts = [];
  for (let i = 0; i < 9; i++) pts.push({ id: 'p' + i, x: 150 + (i % 3) * 250, y: 150 + Math.floor(i / 3) * 180, value: (i % 4) * 0.3, createdAt: 1 });
  rec.floorSurvey = { id: 'fs-zoomed-drag', inspectionDate: '2026-11-21', byCanvasId: { cv1: { canvasId: 'cv1', points: pts,
    boundary: [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }],
    areas: [{ id: 'a1', name: 'Main Floor', polygon: [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }] }] } } };
  await ToolboxDB.saveCustomerFile(rec);
}, ID);

await page.goto(`${BASE}?v=zoomdrag#/file/${ID}/report`, { waitUntil: 'networkidle0' });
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
await new Promise((r) => setTimeout(r, 2000));

const camera = () => page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const cam = rec.reportBuilder && rec.reportBuilder.floorCamera;
  return cam ? JSON.stringify(cam) : 'none';
}, ID);

async function dragOnDrawing(dx, dy) {
  const box = await page.evaluate(() => {
    const r = document.querySelector('.rb-topo-live').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  await page.mouse.down();
  await page.mouse.move(box.x + dx / 2, box.y + dy / 2, { steps: 4 });
  await page.mouse.move(box.x + dx, box.y + dy, { steps: 4 });
  await page.mouse.up();
  await new Promise((r) => setTimeout(r, 1800));
}
const scrollPos = () => page.evaluate(() => {
  const s = document.querySelector('.rb-stage');
  return { left: Math.round(s.scrollLeft), top: Math.round(s.scrollTop), zoomed: s.classList.contains('rb-stage--zoomed') };
});

// At Fit the drawing moves inside its frame, as it always did.
const camFit0 = await camera();
await dragOnDrawing(-90, -60);
const camFit1 = await camera();
check('at Fit, dragging the drawing still moves the plan', camFit1 !== camFit0, `${camFit0} -> ${camFit1}`);

// Zoom in past Fit.
for (let i = 0; i < 4; i++) { await page.click('#rb-zoom-in'); await new Promise((r) => setTimeout(r, 200)); }
await new Promise((r) => setTimeout(r, 800));
const s0 = await scrollPos();
check('the stage is zoomed', s0.zoomed, JSON.stringify(s0));

// First centre the scroll so there is room to move either way.
await page.evaluate(() => {
  const s = document.querySelector('.rb-stage');
  s.scrollLeft = Math.max(0, (s.scrollWidth - s.clientWidth) / 2);
  s.scrollTop = Math.max(0, (s.scrollHeight - s.clientHeight) / 2);
});
await new Promise((r) => setTimeout(r, 300));
const camBefore = await camera();
const sBefore = await scrollPos();
await dragOnDrawing(-120, -80);
const sAfter = await scrollPos();
const camAfter = await camera();
check('zoomed, dragging the drawing moves around the canvas',
  sAfter.left !== sBefore.left || sAfter.top !== sBefore.top, `${JSON.stringify(sBefore)} -> ${JSON.stringify(sAfter)}`);
check('and the plan itself did not move', camAfter === camBefore, `${camBefore} -> ${camAfter}`);

// Wheel over the drawing scrolls the canvas and does not zoom the plan.
const wheelBox = await page.evaluate(() => {
  const r = document.querySelector('.rb-topo-live').getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await page.mouse.move(wheelBox.x, wheelBox.y);
const wBefore = await scrollPos();
await page.mouse.wheel({ deltaY: 200 });
await new Promise((r) => setTimeout(r, 1800));
const wAfter = await scrollPos();
check('the wheel over the drawing scrolls the canvas', wAfter.top !== wBefore.top, `${wBefore.top} -> ${wAfter.top}`);
check('and does not zoom the plan', (await camera()) === camBefore);

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
