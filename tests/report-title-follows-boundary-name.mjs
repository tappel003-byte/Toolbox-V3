/**
 * Calvert Figure 1 (Tim, Dec 2, 2026): the boundary was named "Main Floor" after
 * the report was assembled. The readings list picked the name up; the drawing
 * title in the title block still said "Floor Plan" (the level's name, stored
 * when the sheet was first assembled).
 *
 * A whole-level sheet over ONE boundary must show that boundary's name in the
 * title block, the sheet title, and the contents. Several boundaries stay
 * "Combined".
 *
 * Run: node tests/report-title-follows-boundary-name.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
const ID = 'rb-title-follows-name';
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
  await ToolboxDB.putMedia('plan-title-name', c.toDataURL('image/jpeg', 0.9));
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Cal'; rec.lastName = 'Vert';
  rec.planSetup.canvases = [{ id: 'cv1', name: 'Floor Plan', rooms: [], frontDoorFacing: 'E', frontDoor: null,
    plan: { id: 'plan-title-name', width: 1000, height: 750 } }];
  const pts = [];
  for (let i = 0; i < 9; i++) pts.push({ id: 'p' + i, x: 150 + (i % 3) * 250, y: 150 + Math.floor(i / 3) * 180, value: (i % 4) * 0.3, createdAt: 1 });
  // One boundary, still unnamed ("Boundary 1") when the report is first assembled.
  rec.floorSurvey = { id: 'fs-title-name', inspectionDate: '2026-11-21', byCanvasId: { cv1: { canvasId: 'cv1', points: pts,
    boundary: [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }],
    areas: [{ id: 'legacy', name: 'Boundary 1', polygon: [{ x: 40, y: 40 }, { x: 960, y: 40 }, { x: 960, y: 710 }, { x: 40, y: 710 }] }] } } };
  await ToolboxDB.saveCustomerFile(rec);
}, ID);

async function openReport(tag) {
  await page.goto(`${BASE}?v=${tag}#/file/${ID}/report`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(
    () => document.querySelector('.rb-shell')?.getAttribute('data-report-ready') === 'true',
    { timeout: 90000 },
  );
  await new Promise((r) => setTimeout(r, 2500));
  // Open the Floor Survey sheet (the report opens on the cover).
  await page.evaluate(() => {
    const thumb = [...document.querySelectorAll('.rb-thumb')].find((t) => /Floor\s*·/.test(t.innerText || ''));
    if (thumb) thumb.click();
  });
  await new Promise((r) => setTimeout(r, 1500));
}

await openReport('one');
const before = await page.evaluate(() => {
  const el = document.querySelector('.rb-sheet .rb-rail__title');
  return el ? el.innerText.replace(/\s+/g, ' ').trim() : null;
});
check('assembled with the level name while the boundary is unnamed', /Floor Plan/.test(before || ''), String(before));

// The boundary is named afterwards, in Floor Survey.
await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  rec.floorSurvey.byCanvasId.cv1.areas[0].name = 'Main Floor';
  await ToolboxDB.saveCustomerFile(rec);
}, ID);
await openReport('two');

const after = await page.evaluate(async (id) => {
  const el = document.querySelector('.rb-sheet .rb-rail__title');
  const rec = await ToolboxDB.getCustomerFile(id);
  const fig = (rec.reportBuilder.pages || []).find((p) => p.type === 'floor');
  return {
    rail: el ? el.innerText.replace(/\s+/g, ' ').trim() : null,
    stored: fig ? { title: fig.title, toc: fig.tocTitle, railLabel: fig.railLabel, scopeTitle: fig.meta.scopeTitle } : null,
  };
}, ID);
check('title block says Floor Level Survey / Main Floor', /Floor Level Survey\s+Main Floor/.test(after.rail || ''), String(after.rail));
check('sheet title, contents and rail label agree',
  !!after.stored && /Main Floor/.test(after.stored.title) && /Main Floor/.test(after.stored.toc) &&
  /Main Floor/.test(after.stored.railLabel) && after.stored.scopeTitle === 'Main Floor' &&
  !/Floor Plan/.test(after.stored.title), JSON.stringify(after.stored));

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
