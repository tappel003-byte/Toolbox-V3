/**
 * Repeated rooms from the room scan are named for where they sit on the plan
 * (Tim, Dec 22, 2026): "Northwest Bedroom", not "Bedroom 1".
 * Pure logic, no browser: node tests/room-compass-names.mjs
 * The functions are cut out of distress-survey/survey.html so the test follows the live page.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'distress-survey/survey.html'), 'utf8');
function cut(startMarker, endMarker) {
  const a = html.indexOf(startMarker);
  const b = html.indexOf(endMarker, a);
  if (a < 0 || b < 0) { console.error('FAIL: could not find', startMarker); process.exit(1); }
  return html.slice(a, b);
}
const compass = cut("const _DIRS = ['N'", 'function frontDoorToNorthRotation');
const roomCardinal = cut('function _roomCardinal(', 'function buildRoomLabels(');
const sibling = cut('function _siblingPositionTag(', 'function renderIntExtToggle(');
const naming = cut('// ---- Repeated rooms are named by where they sit on the plan', 'async function ocrScanRoomsForSetup');
const make = new Function('document', '_setupFrontDoor',
  `${compass}\n${roomCardinal}\n${sibling}\n${naming}\nreturn { nameRepeatedRooms, _scanOrientation };`);

let failed = 0;
function ok(cond, msg) { if (!cond) { failed++; console.error('FAIL:', msg); } else console.log('ok:', msg); }
const kept = (list) => list.map(([name, x, y]) => ({ name, x, y }));

// Front door facing south: the front of the house is drawn at the bottom, plan-up is north.
const south = { offset: 0 };
const { nameRepeatedRooms, _scanOrientation } = make(
  { getElementById: () => ({ value: 'S' }) }, { x: 0.5, y: 0.95 });

// 1) Four bedrooms in the four corners
let out = nameRepeatedRooms(kept([['Bedroom', 0.15, 0.15], ['Bedroom', 0.85, 0.15], ['Bedroom', 0.15, 0.75], ['Bedroom', 0.85, 0.75]]), south).map((r) => r.name);
ok(out.join('|') === 'Northwest Bedroom|Northeast Bedroom|Southwest Bedroom|Southeast Bedroom', 'corner bedrooms are named for their corner (' + out.join(', ') + ')');

// 2) A room that appears once keeps its name
out = nameRepeatedRooms(kept([['Kitchen', 0.5, 0.2], ['Bedroom', 0.1, 0.1], ['Bedroom', 0.9, 0.1]]), south).map((r) => r.name);
ok(out[0] === 'Kitchen', 'a room found once is not renamed (' + out[0] + ')');

// 3) The position follows the facing: same plan, front door facing north
const north = { offset: 180 };
out = nameRepeatedRooms(kept([['Bedroom', 0.15, 0.15], ['Bedroom', 0.85, 0.75]]), north).map((r) => r.name);
ok(out[0] === 'Southeast Bedroom' && out[1] === 'Northwest Bedroom', 'turning the facing turns the names (' + out.join(', ') + ')');

// 4) Facing not known: numbers, as before
out = nameRepeatedRooms(kept([['Bedroom', 0.15, 0.15], ['Bedroom', 0.85, 0.15]]), null).map((r) => r.name);
ok(out.join('|') === 'Bedroom 1|Bedroom 2', 'with no facing the numbers stay (' + out.join(', ') + ')');

// 4b) Three bedrooms along the top wall, one on the left side
out = nameRepeatedRooms(kept([['Bedroom', 0.15, 0.1], ['Bedroom', 0.5, 0.1], ['Bedroom', 0.85, 0.1], ['Bath', 0.5, 0.9]]), south).map((r) => r.name);
ok(out.slice(0, 3).join('|') === 'Northwest Bedroom|North Bedroom|Northeast Bedroom', 'three along the top are NW, N, NE (' + out.slice(0, 3).join(', ') + ')');

// 5) Never two rooms with one name
out = nameRepeatedRooms(kept([['Closet', 0.2, 0.3], ['Closet', 0.21, 0.31], ['Closet', 0.22, 0.3], ['Closet', 0.8, 0.3]]), south).map((r) => r.name);
ok(new Set(out).size === out.length, 'every repeated room ends with its own name (' + out.join(', ') + ')');

// 6) The count of rooms and their places are untouched
const input = kept([['Bedroom', 0.15, 0.15], ['Bedroom', 0.85, 0.15], ['Bath', 0.5, 0.5]]);
out = nameRepeatedRooms(input, south);
ok(out.length === 3 && out.every((r, i) => r.x === input[i].x && r.y === input[i].y), 'same rooms, same places; only the names change');

// 7) Orientation comes from the facing in the setup form; the door position does not matter
ok(_scanOrientation() && _scanOrientation().offset === 0, 'orientation is read from the setup form facing');
const blank = make({ getElementById: () => ({ value: '' }) }, null);
ok(blank._scanOrientation() === null, 'no facing in the form means no orientation');

console.log(failed ? `\n${failed} FAILED` : '\nAll compass-name checks passed.');
process.exit(failed ? 1 : 0);
