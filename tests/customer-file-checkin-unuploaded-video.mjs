/**
 * Check In must refuse while a Job Walk video exists only on this device.
 *
 * Videos upload only on the Job Walk button (Tim, Nov 9, 2026) and Check In
 * clears this device's copy after verifying the Cabinet. The verification only
 * looked at videos already marked uploaded, so a video that was never uploaded
 * was deleted with the working copy and nothing anywhere could bring it back.
 *
 * Run: node tests/customer-file-checkin-unuploaded-video.mjs  (static server on 8765)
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
await page.goto(BASE, { waitUntil: 'networkidle0' });

const out = await page.evaluate(async () => {
  const id = 'checkin-video-guard';
  const rec = ToolboxApp.blankCustomerFile(id);
  ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Video'; rec.lastName = 'Guard';
  rec.distress = Object.assign(rec.distress || {}, {
    jobWalk: { notes: [], videos: [{ id: 'vid_guard_1', ts: new Date().toISOString(), byteLength: 4 }] },
  });
  await ToolboxDB.saveCustomerFile(rec);
  // The clip's bytes sit in the Distress photo store, exactly as Job Walk puts them.
  await new Promise((resolve, reject) => {
    const open = indexedDB.open('pgg_photos_v1', 1);
    open.onupgradeneeded = () => { if (!open.result.objectStoreNames.contains('photos')) open.result.createObjectStore('photos'); };
    open.onsuccess = () => {
      const tx = open.result.transaction('photos', 'readwrite');
      tx.objectStore('photos').put(new Blob(['test'], { type: 'video/mp4' }), 'vid_guard_1');
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    open.onerror = () => reject(open.error);
  });
  let message = null;
  try { await ToolboxSync.checkInCustomerFile(id); } catch (err) { message = String(err && err.message || err); }
  const still = await ToolboxDB.getCustomerFile(id);
  return { message, stillLocal: !!still };
});

check('Check In refuses while a Job Walk video is only on this device',
  !!out.message && /Job Walk video/.test(out.message) && /Nothing on this device has been changed/.test(out.message),
  out.message || 'no error');
check('The local Customer File (and its video) is left in place', out.stillLocal === true);

await browser.close();
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
