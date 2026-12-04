/**
 * Report Builder writes only the report (Tim, Dec 4, 2026).
 *  1. A part of the Customer File changed elsewhere while the report is open is not
 *     overwritten by the report's autosave.
 *  2. An edit made just before the page is hidden is saved, not lost to the autosave pause.
 *
 * Run: node tests/report-save-keeps-other-components.mjs  (static server on 8765)
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try { puppeteer = require('puppeteer-core'); } catch { puppeteer = require('/tmp/node_modules/puppeteer-core'); }

const BASE = 'http://127.0.0.1:8765/index.html';
const ID = 'rb-save-scope';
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
await page.setViewport({ width: 1500, height: 950 });
await page.goto(BASE, { waitUntil: 'networkidle0' });
await page.evaluate(async (id) => {
  const rec = ToolboxApp.blankCustomerFile(id);
  rec.firstName = 'Save'; rec.lastName = 'Scope'; rec.propertyAddress = '1 Test Rd';
  await ToolboxDB.saveCustomerFile(rec);
}, ID);
await page.goto(`${BASE}?v=savescope#/file/${ID}/report`, { waitUntil: 'networkidle0' });
await page.waitForFunction(
  () => document.querySelector('.rb-shell')?.getAttribute('data-report-ready') === 'true',
  { timeout: 90000 },
);
await wait(2000);

// 1. Something else changes the stored Customer File while the report is open.
await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  rec.distress = Object.assign(rec.distress || {}, { startNum: 41 });
  rec.notes = 'changed elsewhere';
  await ToolboxDB.saveCustomerFile(rec);
}, ID);
// An edit in the report, then its autosave.
await page.evaluate(() => document.querySelector('[data-rb-rich], [data-rb-caption], .rb-shell')?.dispatchEvent(new Event('input', { bubbles: true })));
await page.evaluate(() => {
  const t = [...document.querySelectorAll('.rb-thumb')][1];
  if (t) t.click();
});
await wait(2500);
const kept = await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  return { startNum: rec.distress && rec.distress.startNum, notes: rec.notes };
}, ID);
check('the report autosave leaves a part changed elsewhere alone', kept.startNum === 41 && kept.notes === 'changed elsewhere', JSON.stringify(kept));

// 2. Hiding the page flushes a pending edit.
await page.evaluate(() => {
  const t = [...document.querySelectorAll('.rb-thumb')][0];
  if (t) t.click();
});
await page.evaluate(() => {
  window.dispatchEvent(new Event('pagehide'));
  document.dispatchEvent(new Event('visibilitychange'));
});
await wait(1200);
const active = await page.evaluate(async (id) => {
  const rec = await ToolboxDB.getCustomerFile(id);
  const doc = rec.reportBuilder || {};
  return doc.activePageId || '';
}, ID);
check('the report is written when the page is hidden', active !== '', active);

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
