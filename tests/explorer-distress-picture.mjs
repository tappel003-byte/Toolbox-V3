/**
 * Distress Survey recovery picture — unit checks for the drawer.
 *
 * Run: node tests/explorer-distress-picture.mjs  (needs static server on 8765)
 *
 * Proves the plan+pins still is drawn from stored components without touching
 * Distress capture, and that pin placement follows the same coordinate rules
 * Report Builder already uses.
 */
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch {
  puppeteer = require('/tmp/node_modules/puppeteer-core');
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

const browser = await puppeteer.launch({
  headless: 'new',
  executablePath: '/usr/bin/google-chrome-stable',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.goto('http://127.0.0.1:8765/index.html', { waitUntil: 'networkidle0' });
await page.waitForFunction(() => window.ToolboxExplorerDistressPicture);

const out = await page.evaluate(async () => {
  const Pic = window.ToolboxExplorerDistressPicture;
  // Same 2x1 PNG the recovery-copy suite uses; drawn into the plan's stated size.
  const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAFUlEQVR42mP8z8DwnwEI' +
    'GJgYgIAJAAzOAv9Pu0FDAAAAAElFTkSuQmCC';
  const planBytes = Uint8Array.from(atob(PNG_B64), (c) => c.charCodeAt(0));

  const plans = {
    canvases: [
      { id: 'cv-main', name: 'Main Level', plan: { id: 'plan-main', width: 400, height: 300 } },
      { id: 'cv-base', name: 'Basement', plan: { id: 'plan-base', width: 400, height: 300 } },
    ],
  };
  const distress = {
    pins: [
      { id: 'a', num: 1, canvasId: 'cv-main', x: 100, y: 150, location: 'Hall' },
      { id: 'b', num: 3, canvasId: 'cv-main', x: 0.8, y: 0.2, location: 'Kitchen' },
      { id: 'c', num: 2, canvasId: 'cv-base', xNormalized: 0.5, yNormalized: 0.5 },
    ],
  };

  const levels = Pic.levelsWithPins(distress, plans);
  const pixel = Pic.pinXY({ x: 100, y: 150 }, 400, 300);
  const normalized = Pic.pinXY({ x: 0.8, y: 0.2 }, 400, 300);
  const explicit = Pic.pinXY({ xNormalized: 0.5, yNormalized: 0.5 }, 400, 300);

  const media = {
    'plan-main': { buffer: planBytes, contentType: 'image/png' },
    'plan-base': { buffer: planBytes, contentType: 'image/png' },
  };
  const drawn = await Pic.buildDistressSurveyPictures({
    distress: distress,
    plans: plans,
    loadMedia: async function (id) { return media[id] || null; },
  });

  const sizes = [];
  for (const picture of drawn.pictures) {
    const url = URL.createObjectURL(picture.blob);
    const size = await new Promise(function (resolve) {
      const img = new Image();
      img.onload = function () {
        resolve({ w: img.naturalWidth, h: img.naturalHeight, name: picture.fileName, bytes: picture.blob.size });
      };
      img.onerror = function () { resolve(null); };
      img.src = url;
    });
    URL.revokeObjectURL(url);
    sizes.push(size);
  }

  const empty = await Pic.buildDistressSurveyPictures({
    distress: { pins: [] },
    plans: plans,
    loadMedia: async function () { return null; },
  });

  return {
    levelCount: levels.length,
    mainPins: levels[0] && levels[0].pins.length,
    basePins: levels[1] && levels[1].pins.length,
    pixel: pixel,
    normalized: normalized,
    explicit: explicit,
    pictureCount: drawn.pictures.length,
    notes: drawn.notes,
    sizes: sizes,
    emptyCount: empty.pictures.length,
  };
});

check('levelsWithPins groups by canvas in plans order',
  out.levelCount === 2 && out.mainPins === 2 && out.basePins === 1,
  JSON.stringify(out));
check('pixel coordinates stay in plan space',
  out.pixel && out.pixel.x === 100 && out.pixel.y === 150, JSON.stringify(out.pixel));
check('0..1 pairs on a larger plan are treated as normalized',
  out.normalized && Math.abs(out.normalized.x - 320) < 0.01 &&
  Math.abs(out.normalized.y - 60) < 0.01, JSON.stringify(out.normalized));
check('xNormalized / yNormalized win when present',
  out.explicit && out.explicit.x === 200 && out.explicit.y === 150, JSON.stringify(out.explicit));
check('one picture per level that has pins and a plan',
  out.pictureCount === 2 && out.notes.length === 0, JSON.stringify(out));
check('pictures decode as PNGs scaled up from the plan',
  out.sizes.length === 2 &&
  out.sizes.every((s) => s && s.w >= 400 && s.h >= 300 && s.bytes > 0) &&
  out.sizes.some((s) => /Main Level/.test(s.name)) &&
  out.sizes.some((s) => /Basement/.test(s.name)),
  JSON.stringify(out.sizes));
check('no pins means no pictures and no false notes',
  out.emptyCount === 0, JSON.stringify(out));

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
