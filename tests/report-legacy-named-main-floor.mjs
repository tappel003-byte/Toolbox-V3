/**
 * Haddow (Tim, Dec 1, 2026): the Main Floor boundary is a REAL named area whose
 * id is the literal "legacy". Report helpers treated every "legacy" id as the
 * synthetic whole-level boundary, so the editor drew Main Floor while Print /
 * Present resolved it to Combined and drew all three boundaries under a Main
 * Floor title.
 *
 * Checks: the Main Floor sheet keeps scope=area / areaId=legacy, and its printed
 * figure is NOT the same picture as the Combined sheet's.
 *
 * Run: node tests/report-legacy-named-main-floor.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
const FILE = 'rb-legacy-named-main-floor';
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
await page.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1 });
await page.goto(BASE, { waitUntil: 'networkidle0' });

await page.evaluate(async (id) => {
  const c = document.createElement('canvas'); c.width = 1000; c.height = 750;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 750);
  await ToolboxDB.putMedia('plan-legacy-main', c.toDataURL('image/jpeg', 0.9));
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Ryan'; rec.lastName = 'Haddow';
  rec.planSetup.canvases = [{ id: 'cv-plan', name: 'Floor Plan', rooms: [], frontDoorFacing: 'E',
    frontDoor: null, plan: { id: 'plan-legacy-main', width: 1000, height: 750 } }];
  let n = 0; const pts = [];
  const add = (x0, y0, x1, y1, base) => {
    for (let i = 0; i < 6; i++) {
      pts.push({ id: 'p' + (n++), x: x0 + (x1 - x0) * ((i % 3) + 0.5) / 3,
        y: y0 + (y1 - y0) * (i < 3 ? 0.3 : 0.7), value: base + (i % 4) * 0.3 });
    }
  };
  add(40, 40, 520, 450, 0); add(520, 40, 960, 450, 1.5); add(40, 450, 960, 710, -1);
  rec.floorSurvey = { id: 'fs-legacy-main', inspectionDate: '2026-11-21', byCanvasId: { 'cv-plan': {
    canvasId: 'cv-plan', points: pts,
    boundary: [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }],
    areas: [
      { id: 'legacy', name: 'Main Floor', polygon: [{ x: 40, y: 40 }, { x: 520, y: 40 }, { x: 520, y: 450 }, { x: 40, y: 450 }] },
      { id: 'area-gar', name: '3 Car Garage', polygon: [{ x: 520, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 450 }, { x: 520, y: 450 }] },
      { id: 'area-patio', name: 'Covered Patio', polygon: [{ x: 40, y: 450 }, { x: 960, y: 450 }, { x: 960, y: 710 }, { x: 40, y: 710 }] },
    ] } } };
  await ToolboxDB.saveCustomerFile(rec);
}, FILE);

await page.goto(`${BASE}?v=legacy-main#/file/${FILE}/report`, { waitUntil: 'networkidle0' });
await page.waitForFunction(
  () => document.querySelector('.rb-shell')?.getAttribute('data-report-ready') === 'true',
  { timeout: 90000 },
);
await new Promise((r) => setTimeout(r, 2500));

await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
await page.click('#rb-print');
await page.waitForFunction(() => window.__printed > 0, { timeout: 60000 });

const out = await page.evaluate(async (id) => {
  const figs = [...document.querySelectorAll('.rb-print .rb-sheet')].map((s) => ({
    text: (s.innerText || '').replace(/\s+/g, ' '),
    src: ([...s.querySelectorAll('img')].find((i) => i.naturalWidth > 1500) || {}).src || '',
  })).filter((f) => f.src);
  const rec = await ToolboxDB.getCustomerFile(id);
  const main = (rec.reportBuilder.pages || []).find((p) => /::legacy$/.test(p.id));
  return {
    main: main ? { scope: main.meta.scope, areaId: main.meta.areaId } : null,
    mainSrc: (figs.find((f) => /Main Floor/.test(f.text) && !/Combined/.test(f.text)) || {}).src || '',
    combinedSrc: (figs.find((f) => /Combined/.test(f.text)) || {}).src || '',
  };
}, FILE);

check('Main Floor sheet keeps scope=area, areaId=legacy',
  out.main && out.main.scope === 'area' && out.main.areaId === 'legacy', JSON.stringify(out.main));
check('Main Floor and Combined both printed a figure', !!out.mainSrc && !!out.combinedSrc);
check('Main Floor prints its own figure, not the Combined picture',
  !!out.mainSrc && !!out.combinedSrc && out.mainSrc !== out.combinedSrc);

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
