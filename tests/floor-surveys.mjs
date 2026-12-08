/**
 * Several Floor Surveys on one Customer File (Tim, Dec 7, 2026).
 * Pure logic, no browser: node tests/floor-surveys.mjs
 */
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const S = require('../js/floor-surveys.js');

const results = [];
function check(name, ok, detail = '') {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
const clone = (v) => JSON.parse(JSON.stringify(v));

function record() {
  const pt = (id, extra = {}) => ({ id, floorId: 'cv1', index: 1, x: 10, y: 20, value: 9.3, createdAt: 1, ...extra });
  return {
    id: 'cf1',
    floorSurvey: {
      id: 'floorSurvey-1', schemaVersion: 1, inspectionDate: '2026-09-11', surveyNotes: 'sept notes',
      customSurfaces: ['Tile'],
      byCanvasId: {
        cv1: {
          canvasId: 'cv1', createdAt: 5, updatedAt: 6,
          boundary: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }],
          areas: [{ id: 'a1', name: 'Main Floor', polygon: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], recoveryPdfMediaId: 'fsrec_cv1_a' }],
          exclusions: [{ id: 'x1', polygon: [] }],
          scale: { a: { x: 0, y: 0 }, b: { x: 1, y: 1 }, lengthInches: 10 },
          bp1Gps: { lat: 1, lng: 2 },
          highPinDx: 4, notes: [{ id: 'n1' }],
          transitions: [{ id: 't1' }], transitionGroupAverages: { k: 0.2 },
          recoveryPdfMediaId: 'fsrec_cv1_sept', recoveryPdfUpdatedAt: 'x',
          points: [pt('bp1', { isBasePoint: true, label: 'BP1' }), pt('p1'), pt('p2'), pt('anchor', { isTransitionAnchor: true, transitionId: 't1' })],
        },
        cv2: { canvasId: 'cv2', boundary: [], points: [pt('q1', { floorId: 'cv2' })], createdAt: 5, updatedAt: 6 },
      },
    },
  };
}
const ids = (rec) => S.allLayers(rec.floorSurvey).flatMap((l) => (l.points || []).map((p) => p.id)).sort();

// One survey: nothing changes about the record.
let r = record();
const before = clone(r);
const list0 = S.listSurveys(r);
check('a file with one survey lists one, the working one', list0.length === 1 && list0[0].working && list0[0].date === '2026-09-11', JSON.stringify(list0));
check('listing does not change the record at all', JSON.stringify(r) === JSON.stringify(before));

// Start a new survey.
r = record();
const septIds = ids(r);
const newId = S.startSurvey(r, '2027-03-01');
const fs = r.floorSurvey;
check('the new survey is the working one, dated', fs.surveyId === newId && fs.inspectionDate === '2027-03-01');
check('the old survey is parked whole', fs.otherSurveys.length === 1 && fs.otherSurveys[0].inspectionDate === '2026-09-11' &&
  JSON.stringify(fs.otherSurveys[0].byCanvasId) === JSON.stringify(record().floorSurvey.byCanvasId));
const l1 = fs.byCanvasId.cv1;
check('boundary, areas, exclusions, scale and base-point GPS carry over',
  JSON.stringify(l1.boundary) === JSON.stringify(record().floorSurvey.byCanvasId.cv1.boundary) &&
  l1.areas[0].name === 'Main Floor' && l1.exclusions.length === 1 && l1.scale.lengthInches === 10 && l1.bp1Gps.lat === 1);
check('only the base point is kept as a point', l1.points.length === 1 && l1.points[0].id === 'bp1', JSON.stringify(l1.points.map((p) => p.id)));
check('what was measured does not carry over',
  l1.transitions === undefined && l1.transitionGroupAverages === undefined && l1.notes === undefined &&
  l1.highPinDx === undefined && l1.recoveryPdfMediaId === undefined && l1.areas[0].recoveryPdfMediaId === undefined);
check('a level with no setup starts empty', fs.byCanvasId.cv2.points.length === 0);
check('the new survey is a separate copy, so editing it cannot touch the parked one',
  (() => { fs.byCanvasId.cv1.boundary.push({ x: 9, y: 9 }); fs.byCanvasId.cv1.points[0].value = 1; return fs.otherSurveys[0].byCanvasId.cv1.boundary.length === 3 && fs.otherSurveys[0].byCanvasId.cv1.points[0].value === 9.3; })());
check('survey notes start empty and shared surface names stay', fs.surveyNotes === '' && fs.customSurfaces[0] === 'Tile');
check('the file-level id is unchanged', fs.id === 'floorSurvey-1');

// Refusals.
let msg = '';
try { S.startSurvey(r, '2027-03-01'); } catch (e) { msg = e.message; }
check('a second survey on the same date is refused', /already a survey/.test(msg), msg);
msg = '';
try { S.startSurvey(r, ''); } catch (e) { msg = e.message; }
check('a survey needs a date', /date/.test(msg), msg);

// Listing and switching.
const list = S.listSurveys(r);
check('two surveys list oldest first, one working', list.length === 2 && list[0].date === '2026-09-11' && list[1].working && list[1].date === '2027-03-01', JSON.stringify(list));
const septId = list[0].surveyId;
S.switchSurvey(r, septId);
check('switching makes the other survey the working one', r.floorSurvey.surveyId === septId && r.floorSurvey.inspectionDate === '2026-09-11' && r.floorSurvey.surveyNotes === 'sept notes');
check('switching puts back exactly what was parked', JSON.stringify(r.floorSurvey.byCanvasId.cv1.points.map((p) => p.id)) === JSON.stringify(['bp1', 'p1', 'p2', 'anchor']) && r.floorSurvey.byCanvasId.cv1.recoveryPdfMediaId === 'fsrec_cv1_sept');
check('the one swapped out is parked in the same place', r.floorSurvey.otherSurveys.length === 1 && r.floorSurvey.otherSurveys[0].inspectionDate === '2027-03-01');
msg = '';
try { S.switchSurvey(r, 'nope'); } catch (e) { msg = e.message; }
check('switching to a survey that is not there is refused', /not on this/.test(msg), msg);

// Nothing is ever lost: random starts and switches keep every point.
r = record();
const all = ids(r);
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let day = 1;
let intact = true;
for (let i = 0; i < 200; i += 1) {
  if (rnd() < 0.3 && r.floorSurvey.otherSurveys !== undefined && r.floorSurvey.otherSurveys.length < 6) {
    try { S.startSurvey(r, `2027-${String((day % 12) + 1).padStart(2, '0')}-${String((day % 27) + 1).padStart(2, '0')}`); day += 1; } catch { /* same date */ }
  } else if (rnd() < 0.2 && !r.floorSurvey.otherSurveys) {
    S.startSurvey(r, '2027-01-02');
  } else {
    const l = S.listSurveys(r);
    S.switchSurvey(r, l[Math.floor(rnd() * l.length)].surveyId);
  }
  // Every original reading is still somewhere on the file.
  const have = new Set(ids(r));
  if (!all.every((id) => have.has(id))) { intact = false; break; }
}
check('after 200 random starts and switches every original reading is still on the file', intact);
check('there is still exactly one working survey', S.listSurveys(r).filter((s) => s.working).length === 1);

// Reading a survey by the id a report page carries.
r = record();
const septWorking = (() => { S.listSurveys(r); return r.floorSurvey; })();
S.startSurvey(r, '2027-03-01'); // Sept is parked, March is working
const fsr = r.floorSurvey;
const septId2 = fsr.otherSurveys[0].surveyId;
check('a parked survey is read by its id', S.layerForEpoch(fsr, septId2, 'cv1').points.length === 4);
check('blank, current and the file id mean the working survey',
  S.layerForEpoch(fsr, '', 'cv1').points.length === 1 && S.layerForEpoch(fsr, 'current', 'cv1').points.length === 1 &&
  S.layerForEpoch(fsr, fsr.id, 'cv1').points.length === 1 && S.layerForEpoch(fsr, fsr.surveyId, 'cv1').points.length === 1);
check('an id that names nothing reads nothing', S.layerForEpoch(fsr, 'nope', 'cv1') === null);
check('the date of a parked survey is its own; the working survey answers null', S.parkedSurveyDate(fsr, septId2) === '2026-09-11' && S.parkedSurveyDate(fsr, '') === null);
const pseudo = S.epochRecord(r, septId2);
check('a survey can be viewed as the working one without changing the file',
  pseudo.floorSurvey.byCanvasId.cv1.points.length === 4 && pseudo.floorSurvey.inspectionDate === '2026-09-11' &&
  !pseudo.floorSurvey.otherSurveys && fsr.otherSurveys.length === 1 && fsr.inspectionDate === '2027-03-01');
// A page that named a survey keeps finding it after that survey is swapped in and out.
const marchId = fsr.surveyId;
S.switchSurvey(r, septId2);
check('a page naming the survey that was working still finds it once it is parked',
  S.layerForEpoch(r.floorSurvey, marchId, 'cv1').points.length === 1 && S.layerForEpoch(r.floorSurvey, septId2, 'cv1').points.length === 4);

// A report's Floor sheets that say nothing about their survey are pinned to the survey that is leaving.
r = record();
r.reportBuilder = { updatedAt: '2026-01-01T00:00:00.000Z', pages: [
  { id: 'floor-a', type: 'floor', meta: { canvasId: 'cv1', epochId: 'floorSurvey-1', views: [{ id: 'v0', epochId: 'floorSurvey-1' }, { id: 'v1' }] } },
  { id: 'floor-b', type: 'floor', meta: { canvasId: 'cv2' } },
  { id: 'floor-c', type: 'floor', meta: { canvasId: 'cv1', epochId: 'survey-elsewhere' } },
  { id: 'floor-res', type: 'floor', meta: { reserved: true } },
  { id: 'cover', type: 'cover', meta: {} },
] };
const parkedPin = S.startSurvey(r, '2027-03-01') && r.floorSurvey.otherSurveys[0].surveyId;
const pg = (id) => r.reportBuilder.pages.find((p) => p.id === id);
check('starting a survey pins the sheets that named no survey to the one being parked',
  pg('floor-a').meta.epochId === parkedPin && pg('floor-a').meta.views[0].epochId === parkedPin && pg('floor-a').meta.views[1].epochId === parkedPin && pg('floor-b').meta.epochId === parkedPin);
check('a sheet that already names another survey is left alone', pg('floor-c').meta.epochId === 'survey-elsewhere');
check('the reserved placeholder and other pages are untouched', pg('floor-res').meta.epochId === undefined && pg('cover').meta.epochId === undefined);
check('the report is marked changed so it syncs', r.reportBuilder.updatedAt !== '2026-01-01T00:00:00.000Z');
check('the sheets keep drawing the survey they were written about, whichever is working',
  S.layerForEpoch(r.floorSurvey, pg('floor-a').meta.epochId, 'cv1').points.length === 4);

const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (failed) process.exit(1);
