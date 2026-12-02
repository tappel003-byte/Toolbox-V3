/**
 * Distress Survey picture for the Explorer recovery copy.
 *
 * Floor Survey already ships a recovery PDF into the person-facing copy.
 * Distress has never had an equivalent visual — the README said so. Tim asked
 * for a picture of the survey first (plan with numbered pins), before a PDF:
 * readable by anyone, cheap, and replaceable later without changing where it
 * lives.
 *
 * This module draws that picture from what the Cabinet already holds when the
 * copy is taken — the same moment the readings CSV and pin list are made. It
 * does not change Distress capture, Save, or numbering. Nothing is written
 * back into storage.
 *
 * Visual shape follows Distress's own field export (`composeMapImage`): plan
 * at native size, optional contour layer under the pins, copper numbered
 * markers. Drawings stay out of this first slice so the picture stays the
 * plan+pins map Tim named.
 */
(function () {
  'use strict';

  var PIN_FRAC = 0.00875;
  var TARGET_LONG_SIDE = 2000;
  var MAX_SCALE = 3;

  function trim(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function loadImageFromBytes(bytes, contentType) {
    return new Promise(function (resolve, reject) {
      if (!bytes) {
        reject(new Error('No image bytes'));
        return;
      }
      var type = trim(contentType) || 'image/png';
      var blob = bytes instanceof Blob
        ? bytes
        : new Blob([bytes], { type: type });
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Image failed to load'));
      };
      img.src = url;
    });
  }

  function canvasToPngBlob(canvas) {
    return new Promise(function (resolve, reject) {
      if (!canvas || typeof canvas.toBlob !== 'function') {
        reject(new Error('Canvas PNG export unavailable'));
        return;
      }
      canvas.toBlob(function (blob) {
        if (blob && blob.size > 0) resolve(blob);
        else reject(new Error('PNG export was empty'));
      }, 'image/png');
    });
  }

  /**
   * Pin position on the plan, matching Report Builder's pinPosition rule and
   * the field app's pixel coordinates.
   *
   * Prefer explicit normalized fields. Otherwise treat x/y as plan pixels when
   * the plan size is known. A both-axes 0..1 pair on a larger plan is treated
   * as already-normalized (legacy / test fixtures).
   */
  function pinXY(pin, planW, planH) {
    if (!isObject(pin)) return null;
    if (typeof pin.xNormalized === 'number' && typeof pin.yNormalized === 'number') {
      return { x: pin.xNormalized * planW, y: pin.yNormalized * planH };
    }
    if (typeof pin.x !== 'number' || typeof pin.y !== 'number') return null;
    if (!(planW > 0) || !(planH > 0)) return null;
    if (pin.x >= 0 && pin.x <= 1 && pin.y >= 0 && pin.y <= 1 &&
        Math.max(planW, planH) > 2) {
      return { x: pin.x * planW, y: pin.y * planH };
    }
    return { x: pin.x, y: pin.y };
  }

  function safeLevelName(name) {
    return String(name || 'Level')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || 'Level';
  }

  /**
   * Group pins by level, in plans order, then any orphan canvasId.
   */
  function levelsWithPins(distress, plans) {
    const pins = isObject(distress) && Array.isArray(distress.pins)
      ? distress.pins.filter(isObject)
      : [];
    if (!pins.length) return [];

    const canvases = isObject(plans) && Array.isArray(plans.canvases)
      ? plans.canvases.filter(isObject)
      : [];
    const byId = Object.create(null);
    const order = [];

    canvases.forEach(function (canvas, i) {
      const id = trim(canvas.id);
      if (!id || byId[id]) return;
      byId[id] = {
        canvasId: id,
        name: trim(canvas.name) || ('Level ' + (i + 1)),
        planId: isObject(canvas.plan) ? trim(canvas.plan.id) : '',
        planWidth: isObject(canvas.plan) && typeof canvas.plan.width === 'number'
          ? canvas.plan.width : 0,
        planHeight: isObject(canvas.plan) && typeof canvas.plan.height === 'number'
          ? canvas.plan.height : 0,
        contourId: isObject(canvas.contourLayer)
          ? trim(canvas.contourLayer.id) : '',
        pins: [],
      };
      order.push(id);
    });

    pins.forEach(function (pin) {
      const id = trim(pin.canvasId) || 'unassigned';
      if (!byId[id]) {
        byId[id] = {
          canvasId: id,
          name: id === 'unassigned' ? 'Unassigned' : id,
          planId: '',
          planWidth: 0,
          planHeight: 0,
          contourId: '',
          pins: [],
        };
        order.push(id);
      }
      byId[id].pins.push(pin);
    });

    return order.map(function (id) { return byId[id]; })
      .filter(function (level) { return level.pins.length > 0; });
  }

  function renderScale(planW, planH) {
    const longSide = Math.max(planW, planH);
    const scale = Math.min(MAX_SCALE, Math.max(1, TARGET_LONG_SIDE / longSide));
    return {
      planW: planW,
      planH: planH,
      scale: scale,
      width: Math.max(1, Math.round(planW * scale)),
      height: Math.max(1, Math.round(planH * scale)),
    };
  }

  function drawPins(ctx, pins, planW, planH, scale) {
    const longSide = Math.max(planW, planH);
    const R = Math.max(3.5, longSide * PIN_FRAC);
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.font = '700 ' + (R * 1.05) + 'px -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const ordered = pins.slice().sort(function (a, b) {
      const an = typeof a.num === 'number' ? a.num : 0;
      const bn = typeof b.num === 'number' ? b.num : 0;
      return an - bn;
    });

    ordered.forEach(function (pin) {
      const at = pinXY(pin, planW, planH);
      if (!at) return;
      const exterior = !!pin.isExterior;
      ctx.beginPath();
      ctx.arc(at.x, at.y, R, 0, Math.PI * 2);
      ctx.fillStyle = exterior ? '#6b7280' : '#c14a2b';
      ctx.fill();
      ctx.lineWidth = R * 0.18;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      const label = pin.num == null ? '' : String(pin.num);
      if (label) ctx.fillText(label, at.x, at.y + R * 0.04);
    });
    ctx.restore();
  }

  /**
   * One level's plan+pins still.
   *
   * opts:
   *   level       from levelsWithPins
   *   planBytes   ArrayBuffer / Uint8Array / Blob of the plan image
   *   planType    content type
   *   contourBytes optional contour layer image
   *   contourType  content type
   *
   * Resolves to { blob, fileName, label, canvasId } or throws.
   */
  async function renderLevelPicture(opts) {
    const options = opts || {};
    const level = options.level;
    if (!level || !level.pins || !level.pins.length) {
      throw new Error('No pins on this level');
    }
    if (!options.planBytes) throw new Error('No plan image for ' + (level.name || 'level'));

    const planImg = await loadImageFromBytes(options.planBytes, options.planType);
    const planW = Math.max(1, Math.round(level.planWidth || planImg.naturalWidth || 1000));
    const planH = Math.max(1, Math.round(level.planHeight || planImg.naturalHeight || 750));
    const size = renderScale(planW, planH);

    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Recovery canvas unavailable');

    ctx.setTransform(size.scale, 0, 0, size.scale, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, planW, planH);
    ctx.drawImage(planImg, 0, 0, planW, planH);

    if (options.contourBytes) {
      try {
        const contourImg = await loadImageFromBytes(options.contourBytes, options.contourType);
        ctx.drawImage(contourImg, 0, 0, planW, planH);
      } catch (_) {
        // Contour is optional. The plan+pins picture still lands.
      }
    }

    drawPins(ctx, level.pins, planW, planH, size.scale);

    const blob = await canvasToPngBlob(canvas);
    const name = safeLevelName(level.name);
    return {
      blob: blob,
      canvasId: level.canvasId,
      label: 'Distress Survey picture — ' + name,
      fileName: 'Distress Survey picture — ' + name + '.png',
    };
  }

  /**
   * Build every level picture the recovery copy can draw.
   *
   * loadMedia(mediaId) -> Promise<{ buffer, contentType }>
   * Returns { pictures: [...], notes: [honest absence lines] }.
   */
  async function buildDistressSurveyPictures(opts) {
    const options = opts || {};
    const levels = levelsWithPins(options.distress, options.plans);
    const pictures = [];
    const notes = [];
    if (!levels.length) {
      return { pictures: pictures, notes: notes };
    }
    if (typeof options.loadMedia !== 'function') {
      notes.push('A picture of the Distress Survey (plan with numbered pins). ' +
        'The copy could not load plan images, so none were drawn.');
      return { pictures: pictures, notes: notes };
    }

    for (let i = 0; i < levels.length; i += 1) {
      const level = levels[i];
      if (!level.planId) {
        notes.push('A picture of the Distress Survey for ' +
          (level.name || 'a level') +
          '. No plan image is stored for that level, so none was drawn.');
        continue;
      }
      try {
        const plan = await options.loadMedia(level.planId);
        if (!plan || !plan.buffer) {
          notes.push('A picture of the Distress Survey for ' +
            (level.name || 'a level') +
            '. Its plan image is referenced but could not be read.');
          continue;
        }
        let contourBytes = null;
        let contourType = '';
        if (level.contourId) {
          try {
            const contour = await options.loadMedia(level.contourId);
            if (contour && contour.buffer) {
              contourBytes = contour.buffer;
              contourType = contour.contentType || '';
            }
          } catch (_) { /* optional */ }
        }
        const picture = await renderLevelPicture({
          level: level,
          planBytes: plan.buffer,
          planType: plan.contentType || 'image/png',
          contourBytes: contourBytes,
          contourType: contourType,
        });
        pictures.push(picture);
      } catch (_) {
        notes.push('A picture of the Distress Survey for ' +
          (level.name || 'a level') +
          '. It could not be drawn from the stored plan and pins.');
      }
    }

    return { pictures: pictures, notes: notes };
  }

  window.ToolboxExplorerDistressPicture = {
    levelsWithPins: levelsWithPins,
    pinXY: pinXY,
    renderLevelPicture: renderLevelPicture,
    buildDistressSurveyPictures: buildDistressSurveyPictures,
  };
})();
