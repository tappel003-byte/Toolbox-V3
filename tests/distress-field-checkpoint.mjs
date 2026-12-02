/**
 * Distress deliberate Save → one replace-in-place field checkpoint.
 * Run: node tests/distress-field-checkpoint.mjs
 * Requires: Chrome, puppeteer-core, static server on :8765
 * Synthetic Customer File only. Does not exercise capture gestures.
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch {
  puppeteer = require('/tmp/node_modules/puppeteer-core');
}

const BASE = 'http://127.0.0.1:8765/index.html';
const FILE_ID = 'ds-checkpoint-synth';
const CANVAS_ID = 'canvas-ds-ckpt-1';
const PLAN_ID = 'plan-ds-ckpt-1';

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? ' — ' + detail : ''));
}

const browser = await puppeteer.launch({
  headless: 'new',
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1100, height: 800, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));

await page.goto(BASE, { waitUntil: 'networkidle0' });

const seeded = await page.evaluate(async (ids) => {
  const { FILE_ID, CANVAS_ID, PLAN_ID } = ids;
  const plan = document.createElement('canvas');
  plan.width = 400;
  plan.height = 300;
  const ctx = plan.getContext('2d');
  ctx.fillStyle = '#eee';
  ctx.fillRect(0, 0, 400, 300);
  const planUrl = plan.toDataURL('image/png');

  const db = await new Promise((res, rej) => {
    const req = indexedDB.open('toolbox', 2);
    req.onerror = () => rej(req.error);
    req.onsuccess = () => res(req.result);
  });
  await new Promise((res, rej) => {
    const tx = db.transaction(['customerFiles', 'media'], 'readwrite');
    tx.objectStore('customerFiles').clear();
    tx.objectStore('media').clear();
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });

  await window.ToolboxDB.putMedia(PLAN_ID, planUrl);
  const rec = window.ToolboxApp.blankCustomerFile(FILE_ID);
  window.ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.firstName = 'Checkpoint';
  rec.lastName = 'Fixture';
  rec.propertyAddress = '9 Save Lane';
  rec.planSetup.canvases = [{
    id: CANVAS_ID,
    name: 'Main',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    plan: { id: PLAN_ID, width: 400, height: 300 },
    rooms: [],
    frontDoorFacing: 'S',
    frontDoor: null,
  }];
  rec.planSetup.activeCanvasId = CANVAS_ID;
  window.ToolboxPlanSetup.ensurePlanSetup(rec);
  rec.distress = window.ToolboxPlanSetup.blankDistressSurvey(CANVAS_ID);
  rec.distress.pins = [{
    id: 'pin-1',
    num: 1,
    x: 40,
    y: 40,
    canvasId: CANVAS_ID,
    photos: ['ph_ckpt_one'],
    description: 'Hairline crack',
    location: 'Front entry',
  }];
  rec.distress.drawings = [{ id: 'draw-1', canvasId: CANVAS_ID, tool: 'freehand', points: [[10, 10], [20, 20]] }];
  rec.distress.nextNum = 2;
  await window.ToolboxDB.saveCustomerFile(rec);
  return {
    api: !!(window.ToolboxDistressCheckpoint && window.ToolboxDistressCheckpoint.persist),
    pinCount: rec.distress.pins.length,
  };
}, { FILE_ID, CANVAS_ID, PLAN_ID });

check('Checkpoint API is on the host', seeded.api, JSON.stringify(seeded));
check('Synthetic Distress survey seeded', seeded.pinCount === 1, JSON.stringify(seeded));

const first = await page.evaluate(async (fileId) => {
  const api = window.ToolboxDistressCheckpoint;
  const mediaId = await api.persist(fileId);
  const rec = await window.ToolboxDB.getCustomerFile(fileId);
  const snap = await api.readSnapshot(fileId);
  const keys = await new Promise((res, rej) => {
    const req = indexedDB.open('toolbox', 2);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('media', 'readonly');
      const r = tx.objectStore('media').getAllKeys();
      r.onsuccess = () => res(r.result.map(String));
      r.onerror = () => rej(r.error);
    };
    req.onerror = () => rej(req.error);
  });
  return {
    mediaId,
    pointer: rec.distress.fieldCheckpointMediaId,
    updatedAt: rec.distress.fieldCheckpointUpdatedAt || '',
    kind: snap && snap.kind,
    pinNum: snap && snap.survey && snap.survey.pins[0] && snap.survey.pins[0].num,
    photoRef: snap && snap.survey && snap.survey.pins[0] && snap.survey.pins[0].photos[0],
    hasPhotoBytes: !!(snap && snap.survey && snap.survey.pins[0] &&
      typeof snap.survey.pins[0].photos[0] === 'string' &&
      snap.survey.pins[0].photos[0].indexOf('data:') === 0),
    recoveryKeys: keys.filter((k) => k.indexOf('dsrec_') === 0),
    workingPins: (rec.distress.pins || []).map((p) => p.id),
  };
}, FILE_ID);

check('First Save writes a dsrec_ checkpoint',
  /^dsrec_/.test(first.mediaId) && first.pointer === first.mediaId,
  JSON.stringify({ mediaId: first.mediaId, pointer: first.pointer }));
check('Checkpoint snapshot is structured recovery JSON',
  first.kind === 'distress-field-checkpoint' && first.pinNum === 1 && first.photoRef === 'ph_ckpt_one',
  JSON.stringify(first));
check('Checkpoint references photo ids — does not embed photo bytes',
  first.photoRef === 'ph_ckpt_one' && first.hasPhotoBytes === false,
  JSON.stringify({ photoRef: first.photoRef, hasPhotoBytes: first.hasPhotoBytes }));
check('Working survey pins are unchanged by checkpoint write',
  first.workingPins.join(',') === 'pin-1',
  JSON.stringify(first.workingPins));
check('Exactly one checkpoint media object after first Save',
  first.recoveryKeys.length === 1 && first.recoveryKeys[0] === first.mediaId,
  JSON.stringify(first.recoveryKeys));

const second = await page.evaluate(async (fileId) => {
  const api = window.ToolboxDistressCheckpoint;
  const before = (await window.ToolboxDB.getCustomerFile(fileId)).distress.fieldCheckpointMediaId;
  // Mutate working survey, then Save again — replace in place.
  const rec = await window.ToolboxDB.getCustomerFile(fileId);
  rec.distress.pins.push({
    id: 'pin-2',
    num: 2,
    x: 80,
    y: 80,
    canvasId: 'canvas-ds-ckpt-1',
    photos: ['ph_ckpt_two'],
    description: 'Second pin',
  });
  rec.distress.nextNum = 3;
  await window.ToolboxDB.saveCustomerFile(rec);
  const mediaId = await api.persist(fileId);
  const after = await window.ToolboxDB.getCustomerFile(fileId);
  const snap = await api.readSnapshot(fileId);
  const keys = await new Promise((res, rej) => {
    const req = indexedDB.open('toolbox', 2);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('media', 'readonly');
      const r = tx.objectStore('media').getAllKeys();
      r.onsuccess = () => res(r.result.map(String));
      r.onerror = () => rej(r.error);
    };
    req.onerror = () => rej(req.error);
  });
  const previousStillThere = await window.ToolboxDB.getMedia(before);
  return {
    before,
    mediaId,
    pointer: after.distress.fieldCheckpointMediaId,
    pinCount: snap && snap.survey && snap.survey.pins.length,
    recoveryKeys: keys.filter((k) => k.indexOf('dsrec_') === 0),
    previousStillThere: previousStillThere != null && previousStillThere !== '',
    workingPinCount: (after.distress.pins || []).length,
  };
}, FILE_ID);

check('Second Save mints a new media id (immutable media / sync)',
  second.mediaId !== second.before && second.pointer === second.mediaId,
  JSON.stringify(second));
check('Previous checkpoint media is retired after successful replace',
  second.previousStillThere === false &&
    second.recoveryKeys.length === 1 &&
    second.recoveryKeys[0] === second.mediaId,
  JSON.stringify(second));
check('Replacement checkpoint holds the latest structured survey',
  second.pinCount === 2 && second.workingPinCount === 2,
  JSON.stringify(second));

const failure = await page.evaluate(async (fileId) => {
  const api = window.ToolboxDistressCheckpoint;
  const beforeRec = await window.ToolboxDB.getCustomerFile(fileId);
  const beforeId = beforeRec.distress.fieldCheckpointMediaId;
  const beforeUpdated = beforeRec.distress.fieldCheckpointUpdatedAt;
  const realSave = window.ToolboxDB.saveCustomerFile;
  window.ToolboxDB.saveCustomerFile = async function () {
    throw new Error('forced save failure');
  };
  let threw = false;
  try {
    await api.persist(fileId);
  } catch (err) {
    threw = /forced save failure/.test(String(err && err.message || err));
  }
  window.ToolboxDB.saveCustomerFile = realSave;
  const after = await window.ToolboxDB.getCustomerFile(fileId);
  const keys = await new Promise((res, rej) => {
    const req = indexedDB.open('toolbox', 2);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('media', 'readonly');
      const r = tx.objectStore('media').getAllKeys();
      r.onsuccess = () => res(r.result.map(String));
      r.onerror = () => rej(r.error);
    };
    req.onerror = () => rej(req.error);
  });
  return {
    threw,
    pointer: after.distress.fieldCheckpointMediaId,
    updatedAt: after.distress.fieldCheckpointUpdatedAt,
    beforeId,
    beforeUpdated,
    recoveryKeys: keys.filter((k) => k.indexOf('dsrec_') === 0),
  };
}, FILE_ID);

check('Failed record write leaves the previous checkpoint in place',
  failure.threw &&
    failure.pointer === failure.beforeId &&
    failure.updatedAt === failure.beforeUpdated &&
    failure.recoveryKeys.length === 1 &&
    failure.recoveryKeys[0] === failure.beforeId,
  JSON.stringify(failure));

const syncIds = await page.evaluate((fileId) => {
  // Re-read after failure path restored the prior pointer.
  return window.ToolboxDB.getCustomerFile(fileId).then((rec) => ({
    media: window.ToolboxSync.mediaIdsForComponent(rec, 'distress').sort(),
    photos: window.ToolboxSync.distressPhotoIds(rec).sort(),
    checkpoint: window.ToolboxSync.distressCheckpointMediaIds(rec),
  }));
}, FILE_ID);

check('Sync lists photos and checkpoint separately under distress',
  syncIds.photos.join(',') === 'ph_ckpt_one,ph_ckpt_two' &&
    syncIds.checkpoint.length === 1 &&
    syncIds.media.indexOf(syncIds.checkpoint[0]) !== -1 &&
    syncIds.media.indexOf('ph_ckpt_one') !== -1,
  JSON.stringify(syncIds));

await browser.close();

const failed = results.filter((r) => !r.ok);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
if (failed.length) process.exit(1);
