/**
 * Customer Files rows show the day the floor survey was done, and no other
 * date (Tim, Dec 2, 2026). The row used to show when the file was last saved
 * ("Dec 1 · 5:39 PM"), which is not when the survey was done.
 *
 * Run: node tests/customer-files-row-survey-date.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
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
await page.setViewport({ width: 1300, height: 900 });
await page.goto(BASE, { waitUntil: 'networkidle0' });

await page.evaluate(async () => {
  const prior = await ToolboxDB.getAllCustomerFiles();
  if (prior.length) await ToolboxDB.permanentlyDeleteCustomerFiles(prior);
  const make = async (id, first, surveyDate) => {
    const rec = ToolboxApp.blankCustomerFile(id);
    ToolboxPlanSetup.ensurePlanSetup(rec);
    rec.firstName = first; rec.lastName = 'Test';
    rec.propertyAddress = '1 Main St\nSanta Fe, NM 87501';
    // Last touched just now, which is NOT the survey date.
    rec.updatedAt = new Date().toISOString();
    if (surveyDate) {
      rec.floorSurvey = { id: 'fs-' + id, inspectionDate: surveyDate, byCanvasId: {} };
    }
    await ToolboxDB.saveCustomerFile(rec);
  };
  await make('row-dated', 'Dated', '2026-11-21');
  await make('row-undated', 'Undated', '');
});

await page.goto(`${BASE}?v=rowdate#/`, { waitUntil: 'networkidle0' });
await page.waitForSelector('.cabinet-row-shell', { timeout: 30000 });
await new Promise((r) => setTimeout(r, 800));

const rows = await page.evaluate(() => {
  const out = {};
  document.querySelectorAll('.cabinet-row-shell').forEach((shell) => {
    const id = shell.dataset.customerFileId;
    const meta = shell.querySelector('.cabinet-row__meta');
    out[id] = meta ? meta.innerText.replace(/\s+/g, ' ').trim() : null;
  });
  return out;
});
const today = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
check('a survey-dated job shows the survey date', /Nov 21, 2026/.test(rows['row-dated'] || ''), JSON.stringify(rows['row-dated']));
check('and not when it was last saved (no time, no today)',
  !/\d{1,2}:\d{2}/.test(rows['row-dated'] || '') && !(rows['row-dated'] || '').includes(today + ' ·'),
  JSON.stringify(rows['row-dated']));
check('a job with no survey date shows no date',
  !/\d{1,2}:\d{2}/.test(rows['row-undated'] || '') && !/20\d\d/.test(rows['row-undated'] || ''),
  JSON.stringify(rows['row-undated']));

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
