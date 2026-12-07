/**
 * Report Builder Pictures: a photograph can be taken off the report and added back (Tim, Dec 2, 2026).
 *  - a Distress photo stays removed when the report is reopened, stays in Distress, and Add back returns it
 *  - a Quick Capture photo is also un-ticked on the Customer File
 *
 * Run: node tests/report-pictures-remove-photo.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
const ID = 'rb-remove-photo';
const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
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
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.setViewport({ width: 1440, height: 960 });
await page.goto(BASE, { waitUntil: 'networkidle0' });
await page.evaluate(async ({ png, id }) => {
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Remove'; rec.lastName = 'Photo'; rec.propertyAddress = '1 Test Rd';
  const canvasId = rec.planSetup.canvases[0].id;
  await ToolboxDB.putMedia('plan-rm', png);
  rec.planSetup.canvases[0].plan = { id: 'plan-rm', width: 400, height: 300 };
  const pins = [];
  for (let i = 1; i <= 3; i += 1) {
    await ToolboxDB.putMedia('ph-rm-' + i, png);
    pins.push({ id: 'pin-' + i, num: i, x: 0.1 * i, y: 0.2, canvasId, location: 'Room ' + i, description: 'Observation ' + i, photos: [{ id: 'ph-rm-' + i }] });
  }
  rec.distress = { mode: 'internal', startNum: 1, nextNum: 4, activeCanvasId: canvasId, pins,
    quickCapture: [{ id: 'ph_qc_x', tagged: true, reportTag: true, localFull: true, description: '' }] };
  await ToolboxDB.saveCustomerFile(rec);
  await ToolboxDB.putMedia('ph_qc_x', png);
}, { png: TINY_PNG, id: ID });

async function openPictures() {
  await page.goto(`${BASE}?v=${Date.now()}#/file/${ID}/report`, { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.querySelectorAll('.rb-thumb[data-page-id^="pictures-"]').length >= 1, { timeout: 30000 });
  await page.evaluate(() => document.querySelector('.rb-thumb[data-page-id^="pictures-"]').click());
  await page.waitForFunction(() => !!document.querySelector('.rb-sheet:not(.rb-sheet--thumb) .rb-pictures-page__grid'), { timeout: 15000 });
  await wait(1200);
}
const cells = () => page.evaluate(() => [...document.querySelectorAll('.rb-sheet:not(.rb-sheet--thumb) .rb-pictures-page__cell')].map((c) => c.getAttribute('data-photo-key')));
const removes = () => page.evaluate(() => document.querySelectorAll('.rb-sheet:not(.rb-sheet--thumb) [data-rb-photo-remove]').length);

await openPictures();
let keys = await cells();
check('the Pictures sheet holds the three Distress photos and the Quick Capture one', keys.length === 4, JSON.stringify(keys));
check('every photo has a take-off button', (await removes()) === keys.length, String(await removes()));

// Take a Distress photo off.
const target = keys.find((k) => k.indexOf('qc:') !== 0);
await page.evaluate((k) => document.querySelector(`[data-rb-photo-remove="${k}"]`).click(), target);
await wait(1500);
keys = await cells();
check('the Distress photo is off the page', keys.length === 3 && keys.indexOf(target) < 0, JSON.stringify(keys));
const listed = await page.evaluate(() => (document.querySelector('.rb-pictures-page__removed summary') || {}).textContent || '');
check('Removed photos (1) appears', /Removed photos \(1\)/.test(listed), listed);

// Reopen: it stays off, and Distress still has it.
await wait(1500);
await openPictures();
keys = await cells();
check('reopening the report does not put it back', keys.length === 3 && keys.indexOf(target) < 0, JSON.stringify(keys));
const distressKept = await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  return rec.distress.pins.reduce((n, p) => n + (p.photos || []).length, 0);
}, ID);
check('Distress still has all three of its photographs', distressKept === 3, String(distressKept));

// Add it back. It goes on the end of the run; a full sheet flows onto another, so look across the run.
await page.evaluate(() => document.querySelector('.rb-pictures-page__removed summary').click());
await page.evaluate(() => document.querySelector('[data-rb-photo-restore]').click());
await wait(3000);
const run = await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const pics = (rec.reportBuilder.pages || []).filter((p) => p.type === 'pictures');
  return { keys: pics.flatMap((p) => p.meta.photoKeys || []), removed: pics.flatMap((p) => p.meta.removedPhotoKeys || []) };
}, ID);
check('Add back returns it to the run of Pictures sheets and clears the removed list',
  run.keys.indexOf(target) >= 0 && run.keys.length === 4 && run.removed.length === 0, JSON.stringify(run));

// Take the Quick Capture photo off: it is also un-ticked on the file.
await wait(1500);
await openPictures();
await page.evaluate(() => {
  const thumbs = [...document.querySelectorAll('.rb-thumb[data-page-id^="pictures-"]')];
  const holder = thumbs.find((t) => true);
  holder.click();
});
await wait(800);
// The Quick Capture photo is on whichever sheet holds it.
const qcSheet = await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const pic = (rec.reportBuilder.pages || []).find((p) => p.type === 'pictures' && (p.meta.photoKeys || []).indexOf('qc:ph_qc_x') >= 0);
  return pic ? pic.id : '';
}, ID);
await page.evaluate((pid) => document.querySelector(`.rb-thumb[data-page-id="${pid}"]`).click(), qcSheet);
await page.waitForFunction(() => !!document.querySelector('[data-rb-photo-remove="qc:ph_qc_x"]'), { timeout: 15000 });
await page.evaluate(() => document.querySelector('[data-rb-photo-remove="qc:ph_qc_x"]').click());
await wait(2500);
const tag = await page.evaluate(async (id) => (await ToolboxDB.getCustomerFile(id)).distress.quickCapture[0].tagged, ID);
check('a Quick Capture photo is un-ticked on the Customer File', tag === false, String(tag));
await wait(1200);
await page.goto(`${BASE}?v=${Date.now()}#/file/${ID}/report`, { waitUntil: 'networkidle0' });
await wait(2500);
const stillThere = await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  return (rec.reportBuilder.pages || []).some((p) => p.type === 'pictures' && (p.meta.photoKeys || []).indexOf('qc:ph_qc_x') >= 0);
}, ID);
check('and it stays off after reopening', !stillThere);

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
