// Toolbox — read-only Report Builder evidence payloads.
//
// Read-only. This module does not save the Customer File, does not sync,
// and does not edit Distress or Floor Survey.
//
// Contract for the report skeleton (issue #66): call assemble(record, deps).
// Consume pages in order. Do not read pins or floor points to draw a second
// figure. Distress levels stay one page each, in canvas order, with the
// continuous photograph sequence. Floor pages are stored renderings only.
// readingsRebuilt is always false. Keep separate epochs, levels, and stored
// area renderings as consecutive pages.
//
// Diagnostics capture pages are not produced here (issue #67). Page kinds
// this module emits: distress-level, floor-topo.

(function () {
  'use strict';

  var SOURCE_VERSION = 1;
  var DISTRESS_MEDIA_DB = 'pgg_photos_v1';
  var DISTRESS_MEDIA_STORE = 'photos';
  var NUMBERING_NOTE = 'Distress photograph numbers are one sequence across all levels. A pin number is the first photograph on that pin. Further photographs on the pin take the following numbers. Removing a photograph closes the gap. A level change does not restart the sequence.';
  var FLOOR_MISSING_NOTE = 'The finished Floor Survey rendering is not stored for this level. Readings were not redrawn here.';
  var LAYER_FIGURE_KEYS = ['recoveryPdfMediaId', 'figureMediaId', 'topoFigureMediaId', 'renderedFigureMediaId'];
  var AREA_FIGURE_KEYS = ['figureMediaId', 'recoveryPdfMediaId', 'renderedFigureMediaId', 'topoFigureMediaId'];

  function trim(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function displayName(record) {
    var api = window.ToolboxApp && window.ToolboxApp.customerIdentity;
    if (api && typeof api.displayName === 'function') return api.displayName(record);
    var name = ((record && record.firstName) || '') + ' ' + ((record && record.lastName) || '');
    return name.trim() || 'Customer File';
  }

  function displayAddress(record) {
    var api = window.ToolboxApp && window.ToolboxApp.customerIdentity;
    if (api && typeof api.displayAddress === 'function') {
      var shown = api.displayAddress(record);
      if (!shown || shown === 'No property address yet') return '';
      return shown;
    }
    var addr = trim(record && record.propertyAddress);
    if (!addr) return '';
    return addr.split('\n')[0].trim();
  }

  function dateOnly(value) {
    var text = trim(value);
    if (!text) return '';
    var day = text.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : text;
  }

  function identityFrom(record) {
    return {
      customerFileId: record && record.id || '',
      name: displayName(record || {}),
      address: displayAddress(record || {}),
      companyName: trim(record && record.companyName),
      createdAt: record && record.createdAt || '',
      updatedAt: record && record.updatedAt || '',
      fileDate: dateOnly(record && (record.updatedAt || record.createdAt)),
    };
  }

  function canvasesOf(record) {
    var list = record && record.planSetup && Array.isArray(record.planSetup.canvases)
      ? record.planSetup.canvases
      : [];
    return list.filter(function (canvas) { return canvas && canvas.id; });
  }

  function canvasOrder(canvases) {
    var order = {};
    canvases.forEach(function (canvas, index) { order[canvas.id] = index; });
    return order;
  }

  function photoRef(entry) {
    if (typeof entry === 'string') {
      if (entry.indexOf('data:') === 0) return { id: null, inline: entry };
      return { id: entry, inline: null };
    }
    if (entry && typeof entry === 'object') {
      var inline = typeof entry.dataUrl === 'string' ? entry.dataUrl : (typeof entry.inline === 'string' ? entry.inline : null);
      var id = typeof entry.id === 'string' ? entry.id : null;
      if (id && id.indexOf('data:') === 0) return { id: null, inline: id };
      return { id: id, inline: inline };
    }
    return { id: null, inline: null };
  }

  function assignPinNumbers(pins, mode, startNum) {
    var external = mode === 'external';
    var n = typeof startNum === 'number' && isFinite(startNum) ? startNum : 1;
    return (pins || []).map(function (pin) {
      var photoCount = pin && Array.isArray(pin.photos) ? pin.photos.length : 0;
      var take = external ? Math.max(1, (pin && pin.extPhotoCount) || 0) : Math.max(1, photoCount);
      var num = n;
      var photoNumbers = [];
      for (var i = 0; i < photoCount; i += 1) photoNumbers.push(num + i);
      n += take;
      return { num: num, end: num + take - 1, photoNumbers: photoNumbers };
    });
  }

  function observationText(pin) {
    var parts = [];
    ['description', 'comment', 'comments', 'notes'].forEach(function (key) {
      var value = pin && pin[key];
      if (typeof value === 'string' && trim(value)) parts.push(trim(value));
      else if (Array.isArray(value)) {
        value.forEach(function (item) {
          if (typeof item === 'string' && trim(item)) parts.push(trim(item));
        });
      }
    });
    var seen = {};
    return parts.filter(function (part) {
      if (seen[part]) return false;
      seen[part] = 1;
      return true;
    }).join('\n');
  }

  function pinPosition(pin, plan) {
    if (pin && typeof pin.xNormalized === 'number' && typeof pin.yNormalized === 'number') {
      return { x: pin.xNormalized, y: pin.yNormalized };
    }
    if (pin && plan && plan.width && plan.height && typeof pin.x === 'number' && typeof pin.y === 'number') {
      return { x: pin.x / plan.width, y: pin.y / plan.height };
    }
    return null;
  }

  function mediaKind(value) {
    if (typeof value !== 'string') return null;
    if (value.indexOf('data:application/pdf') === 0) return 'pdf';
    if (value.indexOf('data:image/') === 0) return 'image';
    return null;
  }

  async function resolveMedia(id, inline, getter) {
    if (inline && mediaKind(inline)) return inline;
    if (!id) return null;
    if (id.indexOf('data:') === 0) return mediaKind(id) ? id : null;
    if (typeof getter !== 'function') return null;
    try {
      var value = await getter(id);
      return typeof value === 'string' && mediaKind(value) ? value : null;
    } catch (err) {
      return null;
    }
  }

  // Distress Annotate stores ink as pin.photoStrokes[photoId], not in the
  // photo bytes. ZIP export composites those strokes; Report Builder must too
  // when rehydrating Pictures / Distress evidence (Tim, Nov 25, 2026).
  // Geometry and stroke kinds match distress-survey/survey.html.

  function wrapTextCtx(ctx, text, maxWidth) {
    var out = [];
    String(text || '').split('\n').forEach(function (para) {
      if (!para) { out.push(''); return; }
      var words = para.split(/\s+/);
      var line = '';
      words.forEach(function (w) {
        var test = line ? line + ' ' + w : w;
        if (ctx.measureText(test).width <= maxWidth) line = test;
        else {
          if (line) out.push(line);
          if (ctx.measureText(w).width > maxWidth) {
            var chunk = '';
            for (var ci = 0; ci < w.length; ci += 1) {
              var t2 = chunk + w.charAt(ci);
              if (ctx.measureText(t2).width <= maxWidth) chunk = t2;
              else { if (chunk) out.push(chunk); chunk = w.charAt(ci); }
            }
            line = chunk;
          } else line = w;
        }
      });
      if (line) out.push(line);
    });
    return out.length ? out : [''];
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function computeTextBox(ctx, d, W, H) {
    var baseSw = Math.max(W, H) * 0.005;
    var size = d.size || (d.thick === 3 ? 'lg' : 'sm');
    var tier = size === 'lg' ? { m: 7, min: 20 }
      : size === 'md' ? { m: 5, min: 14 }
      : { m: 3.6, min: 11 };
    var fontPx = Math.max(baseSw * tier.m, tier.min);
    var pad = Math.round(fontPx * 0.4);
    var border = Math.max(2, Math.round(fontPx * 0.08));
    var radius = Math.round(fontPx * 0.3);
    var defaultW = Math.max(W, H) * 0.3;
    var minW = fontPx * 4 + pad * 2;
    var maxW = W - d.x - 4;
    var boxW = Math.max(minW, Math.min(maxW, d.width || defaultW));
    ctx.save();
    ctx.font = '600 ' + fontPx + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    var lines = wrapTextCtx(ctx, d.text, boxW - pad * 2);
    ctx.restore();
    var boxH = (lines.length * 1.25 - 0.25) * fontPx + pad * 2;
    return { x: d.x, y: d.y, w: boxW, h: boxH, fontPx: fontPx, pad: pad, border: border, radius: radius, lines: lines };
  }

  function drawTextBoxOnCtx(ctx, d, W, H) {
    var tb = computeTextBox(ctx, d, W, H);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = tb.fontPx * 0.4;
    ctx.shadowOffsetY = tb.fontPx * 0.08;
    ctx.fillStyle = '#ffffff';
    roundRectPath(ctx, tb.x, tb.y, tb.w, tb.h, tb.radius);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = tb.border;
    ctx.strokeStyle = '#000000';
    roundRectPath(ctx, tb.x, tb.y, tb.w, tb.h, tb.radius);
    ctx.stroke();
    ctx.font = '600 ' + tb.fontPx + 'px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#000000';
    tb.lines.forEach(function (ln, i) {
      ctx.fillText(ln, tb.x + tb.pad, tb.y + tb.pad + i * tb.fontPx * 1.25);
    });
  }

  function drawStrokesOnCtx(ctx, strokes, W, H) {
    var baseSw = Math.max(W, H) * 0.005;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    (strokes || []).forEach(function (d) {
      if (!d) return;
      var mult = d.thick === 3 ? 2.4 : d.thick === 2 ? 1.5 : 0.9;
      ctx.lineWidth = baseSw * mult;
      ctx.strokeStyle = d.color || '#c14a2b';
      ctx.fillStyle = 'transparent';
      var kind = d.kind || 'path';
      if (kind === 'path') {
        if (!d.points || d.points.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(d.points[0][0], d.points[0][1]);
        for (var i = 1; i < d.points.length; i += 1) ctx.lineTo(d.points[i][0], d.points[i][1]);
        ctx.stroke();
      } else if (kind === 'rect') {
        var x = Math.min(d.x0, d.x1);
        var y = Math.min(d.y0, d.y1);
        ctx.strokeRect(x, y, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
      } else if (kind === 'circle') {
        var cx = (d.x0 + d.x1) / 2;
        var cy = (d.y0 + d.y1) / 2;
        var rx = Math.abs(d.x1 - d.x0) / 2;
        var ry = Math.abs(d.y1 - d.y0) / 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (kind === 'arrow') {
        var sw = ctx.lineWidth;
        ctx.beginPath();
        ctx.moveTo(d.x0, d.y0);
        ctx.lineTo(d.x1, d.y1);
        ctx.stroke();
        var ang = Math.atan2(d.y1 - d.y0, d.x1 - d.x0);
        var head = Math.max(sw * 4, baseSw * 3);
        var a1 = ang + Math.PI - 0.5;
        var a2 = ang + Math.PI + 0.5;
        ctx.beginPath();
        ctx.moveTo(d.x1, d.y1);
        ctx.lineTo(d.x1 + Math.cos(a1) * head, d.y1 + Math.sin(a1) * head);
        ctx.lineTo(d.x1 + Math.cos(a2) * head, d.y1 + Math.sin(a2) * head);
        ctx.closePath();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.fill();
      } else if (kind === 'text') {
        drawTextBoxOnCtx(ctx, d, W, H);
      }
    });
  }

  function strokesForPhoto(pin, photoId) {
    if (!pin || !photoId || typeof photoId !== 'string') return [];
    if (photoId.indexOf('ph_') !== 0) return [];
    var map = pin.photoStrokes;
    if (!map || typeof map !== 'object') return [];
    var list = map[photoId];
    return Array.isArray(list) ? list : [];
  }

  function compositePhotoWithStrokes(dataUrl, strokes) {
    return new Promise(function (resolve) {
      if (!dataUrl || !strokes || !strokes.length) {
        resolve(dataUrl);
        return;
      }
      if (typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve(dataUrl);
        return;
      }
      var img = new Image();
      img.onload = function () {
        try {
          var c = document.createElement('canvas');
          c.width = img.naturalWidth || img.width;
          c.height = img.naturalHeight || img.height;
          if (!c.width || !c.height) {
            resolve(dataUrl);
            return;
          }
          var ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          drawStrokesOnCtx(ctx, strokes, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.9));
        } catch (err) {
          resolve(dataUrl);
        }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  async function resolveDistressPhoto(pin, entry, deps) {
    var ref = photoRef(entry);
    var dataUrl = await resolveMedia(ref.id, ref.inline, deps.getDistressMedia);
    if (!dataUrl && ref.id) dataUrl = await resolveMedia(ref.id, null, deps.getMedia);
    if (!dataUrl) {
      return { id: ref.id, dataUrl: null, missing: true };
    }
    var strokes = strokesForPhoto(pin, ref.id);
    if (strokes.length) {
      dataUrl = await compositePhotoWithStrokes(dataUrl, strokes);
    }
    return { id: ref.id, dataUrl: dataUrl, missing: !dataUrl };
  }

  function layerFigure(layer) {
    if (!layer) return null;
    for (var i = 0; i < LAYER_FIGURE_KEYS.length; i += 1) {
      var id = layer[LAYER_FIGURE_KEYS[i]];
      if (typeof id === 'string' && trim(id)) {
        return { mediaId: trim(id), scope: 'canvas' };
      }
    }
    return null;
  }

  function areaFigure(area) {
    if (!area) return null;
    for (var i = 0; i < AREA_FIGURE_KEYS.length; i += 1) {
      var id = area[AREA_FIGURE_KEYS[i]];
      if (typeof id === 'string' && trim(id)) {
        return { mediaId: trim(id), scope: 'area', area: area };
      }
    }
    return null;
  }

  function layerHasOutput(layer) {
    if (!layer || typeof layer !== 'object') return false;
    if (layerFigure(layer)) return true;
    var areas = Array.isArray(layer.areas) ? layer.areas : [];
    if (areas.some(function (area) { return !!areaFigure(area); })) return true;
    if (Array.isArray(layer.points) && layer.points.length) return true;
    if (Array.isArray(layer.boundary) && layer.boundary.length) return true;
    if (areas.some(function (area) { return area && Array.isArray(area.polygon) && area.polygon.length; })) return true;
    if (Array.isArray(layer.notes) && layer.notes.length) return true;
    if (Array.isArray(layer.transitions) && layer.transitions.length) return true;
    if (Array.isArray(layer.exclusions) && layer.exclusions.length) return true;
    if (layer.scale || layer.bp1Gps || layer.planTransform) return true;
    return false;
  }

  function readingCount(layer) {
    return layer && Array.isArray(layer.points) ? layer.points.length : 0;
  }

  function areaNames(layer) {
    var areas = layer && Array.isArray(layer.areas) ? layer.areas : [];
    return areas.map(function (area) { return trim(area && area.name); }).filter(Boolean);
  }

  function levelsFromMap(byCanvasId, info, order) {
    var map = byCanvasId && typeof byCanvasId === 'object' && !Array.isArray(byCanvasId) ? byCanvasId : {};
    return Object.keys(map).filter(function (id) {
      return layerHasOutput(map[id]);
    }).sort(function (a, b) {
      var ao = order[a] == null ? 10000 : order[a];
      var bo = order[b] == null ? 10000 : order[b];
      if (ao !== bo) return ao - bo;
      return a < b ? -1 : a > b ? 1 : 0;
    }).map(function (id) {
      var canvas = info[id] || null;
      return {
        canvasId: id,
        name: (canvas && canvas.name) || trim(map[id] && map[id].name) || id,
        layer: map[id],
      };
    });
  }

  function collectEpochs(floor, info, order) {
    var epochs = [];
    ['epochs', 'sessions', 'surveys'].forEach(function (group) {
      var list = floor && floor[group];
      if (!Array.isArray(list)) return;
      list.forEach(function (entry, index) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
        var by = entry.byCanvasId && typeof entry.byCanvasId === 'object' ? entry.byCanvasId : null;
        var levels = by ? levelsFromMap(by, info, order) : [];
        if (!by && layerHasOutput(entry)) {
          var onlyId = entry.canvasId || entry.id || ('level-' + (index + 1));
          var canvas = info[onlyId] || null;
          levels = [{
            canvasId: onlyId,
            name: (canvas && canvas.name) || trim(entry.name) || onlyId,
            layer: entry,
          }];
        }
        if (!levels.length) return;
        epochs.push({
          id: entry.id || (group + '-' + (index + 1)),
          label: trim(entry.label) || trim(entry.name) || ('Survey ' + (index + 1)),
          surveyDate: dateOnly(entry.inspectionDate || entry.surveyDate),
          levels: levels,
        });
      });
    });
    var currentLevels = levelsFromMap(floor && floor.byCanvasId, info, order);
    if (currentLevels.length) {
      epochs.unshift({
        id: (floor && floor.id) || 'current',
        label: 'Current Floor Survey',
        surveyDate: dateOnly(floor && floor.inspectionDate),
        levels: currentLevels,
      });
    }
    return epochs;
  }

  /** A level's contour layer, through Plan Setup so one definition decides. */
  function contourLayerOf(canvas) {
    var api = window.ToolboxPlanSetup;
    if (api && typeof api.contourLayer === 'function') return api.contourLayer(canvas);
    var layer = canvas && canvas.contourLayer;
    return layer && typeof layer === 'object' && layer.id ? layer : null;
  }

  async function distressSlides(record, deps) {
    var distress = record && record.distress && typeof record.distress === 'object' ? record.distress : {};
    var pins = Array.isArray(distress.pins) ? distress.pins : [];
    if (!pins.length) {
      return { status: 'absent', numbering: NUMBERING_NOTE, slides: [] };
    }
    var canvases = canvasesOf(record);
    var order = canvasOrder(canvases);
    var info = {};
    canvases.forEach(function (canvas) { info[canvas.id] = canvas; });
    var numbers = assignPinNumbers(pins, distress.mode, distress.startNum);
    var groups = [];
    var groupIndex = {};

    function groupFor(pin) {
      var canvasId = pin && pin.canvasId ? pin.canvasId : '';
      var key = canvasId || 'unassigned';
      if (!groupIndex[key]) {
        var canvas = canvasId ? info[canvasId] : null;
        groupIndex[key] = {
          canvasId: canvasId || null,
          levelName: canvas ? (canvas.name || canvasId) : (canvasId || 'Unassigned level'),
          order: canvasId && order[canvasId] != null ? order[canvasId] : 10000,
          plan: canvas && canvas.plan ? canvas.plan : null,
          // The level's contour layer, if Floor Survey has written one. It is
          // drawn at the plan's own pixel extent and saved transparent, so it
          // lies over the plan with nothing to register.
          contour: contourLayerOf(canvas),
          pins: [],
        };
        groups.push(groupIndex[key]);
      }
      return groupIndex[key];
    }

    pins.forEach(function (pin, index) {
      groupFor(pin).pins.push({ pin: pin, numbering: numbers[index] });
    });
    groups.sort(function (a, b) {
      if (a.order !== b.order) return a.order - b.order;
      return a.levelName < b.levelName ? -1 : a.levelName > b.levelName ? 1 : 0;
    });

    var slides = [];
    for (var g = 0; g < groups.length; g += 1) {
      var group = groups[g];
      var plan = group.plan;
      var planUrl = await resolveMedia(plan && plan.id, null, deps.getMedia);
      var contour = group.contour;
      var contourUrl = contour ? await resolveMedia(contour.id, null, deps.getMedia) : null;
      var slidePins = [];
      for (var p = 0; p < group.pins.length; p += 1) {
        var item = group.pins[p];
        var pin = item.pin;
        var photos = [];
        var entries = Array.isArray(pin.photos) ? pin.photos : [];
        for (var i = 0; i < entries.length; i += 1) {
          var resolved = await resolveDistressPhoto(pin, entries[i], deps);
          photos.push({
            id: resolved.id,
            displayNumber: item.numbering.photoNumbers[i],
            dataUrl: resolved.dataUrl,
            missing: resolved.missing,
          });
        }
        slidePins.push({
          id: pin.id || null,
          number: item.numbering.num,
          numberEnd: item.numbering.end,
          photoNumbers: item.numbering.photoNumbers.slice(),
          position: pinPosition(pin, plan),
          location: trim(pin.location),
          category: trim(pin.category),
          text: observationText(pin),
          isExterior: !!pin.isExterior,
          photos: photos,
        });
      }
      slides.push({
        id: 'distress:' + (group.canvasId || 'unassigned'),
        kind: 'distress-level',
        title: 'Distress Survey — ' + group.levelName,
        sourceKey: 'distress',
        canvasId: group.canvasId,
        levelName: group.levelName,
        plan: {
          mediaId: plan && plan.id || null,
          width: plan && plan.width || null,
          height: plan && plan.height || null,
          dataUrl: planUrl,
          missing: !planUrl,
        },
        contour: contour && contourUrl ? {
          mediaId: contour.id,
          width: contour.width,
          height: contour.height,
          dataUrl: contourUrl,
          areaName: contour.areaName || '',
          surveyDate: contour.surveyDate || null,
        } : null,
        pins: slidePins,
      });
    }
    return { status: 'present', numbering: NUMBERING_NOTE, slides: slides };
  }

  async function floorSlides(record, deps) {
    var floor = record && record.floorSurvey && typeof record.floorSurvey === 'object' ? record.floorSurvey : null;
    var canvases = canvasesOf(record);
    var order = canvasOrder(canvases);
    var info = {};
    canvases.forEach(function (canvas) { info[canvas.id] = canvas; });
    var epochs = floor ? collectEpochs(floor, info, order) : [];
    var slides = [];
    var used = {};

    function pageId(base) {
      var id = base;
      var n = 2;
      while (used[id]) {
        id = base + ':' + n;
        n += 1;
      }
      used[id] = 1;
      return id;
    }

    for (var e = 0; e < epochs.length; e += 1) {
      var epoch = epochs[e];
      for (var l = 0; l < epoch.levels.length; l += 1) {
        var level = epoch.levels[l];
        var layer = level.layer || {};
        var outputs = [];
        var canvasFig = layerFigure(layer);
        if (canvasFig) outputs.push(canvasFig);
        var areas = Array.isArray(layer.areas) ? layer.areas : [];
        areas.forEach(function (area) {
          var fig = areaFigure(area);
          if (fig) outputs.push(fig);
        });
        if (!outputs.length) outputs.push(null);
        for (var o = 0; o < outputs.length; o += 1) {
          var output = outputs[o];
          var names = output && output.scope === 'area'
            ? [trim(output.area && output.area.name)].filter(Boolean)
            : areaNames(layer);
          var areaId = output && output.scope === 'area' ? (output.area.id || ('area-' + (o + 1))) : null;
          var areaName = output && output.scope === 'area' ? (trim(output.area.name) || 'Area') : '';
          var title = 'Floor Survey — ' + level.name;
          if (areaName) title += ' — ' + areaName;
          if (epochs.length > 1 && epoch.label && epoch.label !== 'Current Floor Survey') {
            title += ' — ' + epoch.label;
          }
          var dataUrl = output ? await resolveMedia(output.mediaId, null, deps.getMedia) : null;
          var baseId = 'floor:' + epoch.id + ':' + level.canvasId + (areaId ? ':' + areaId : '');
          slides.push({
            id: pageId(baseId),
            kind: 'floor-topo',
            title: title,
            sourceKey: 'floor',
            canvasId: level.canvasId,
            levelName: level.name,
            epochId: epoch.id,
            epochLabel: epoch.label,
            surveyDate: epoch.surveyDate || '',
            areaId: areaId,
            areaName: areaName,
            areaNames: names,
            readingCount: readingCount(layer),
            readingsRebuilt: false,
            figure: output && dataUrl ? {
              kind: 'stored-rendering',
              mediaId: output.mediaId,
              dataUrl: dataUrl,
              mime: mediaKind(dataUrl),
            } : {
              kind: 'unavailable',
              mediaId: output ? output.mediaId : null,
              dataUrl: null,
              mime: null,
            },
            note: output && dataUrl ? '' : FLOOR_MISSING_NOTE,
          });
        }
      }
    }
    return {
      status: slides.length ? 'present' : 'absent',
      slides: slides,
    };
  }

  function readDistressMedia(id) {
    return new Promise(function (resolve) {
      if (!id || !window.indexedDB) {
        resolve(null);
        return;
      }
      var openExisting = function () {
        var request;
        try {
          request = window.indexedDB.open(DISTRESS_MEDIA_DB);
        } catch (err) {
          resolve(null);
          return;
        }
        request.onerror = function () { resolve(null); };
        request.onsuccess = function () {
          var db = request.result;
          if (!db.objectStoreNames.contains(DISTRESS_MEDIA_STORE)) {
            db.close();
            resolve(null);
            return;
          }
          var tx = db.transaction(DISTRESS_MEDIA_STORE, 'readonly');
          var get = tx.objectStore(DISTRESS_MEDIA_STORE).get(id);
          get.onsuccess = function () {
            db.close();
            resolve(get.result || null);
          };
          get.onerror = function () {
            db.close();
            resolve(null);
          };
        };
      };
      if (typeof window.indexedDB.databases === 'function') {
        window.indexedDB.databases().then(function (list) {
          var exists = (list || []).some(function (entry) { return entry && entry.name === DISTRESS_MEDIA_DB; });
          if (!exists) resolve(null);
          else openExisting();
        }).catch(function () { openExisting(); });
        return;
      }
      openExisting();
    });
  }

  function defaultGetMedia(id) {
    if (!id || !window.ToolboxDB || typeof window.ToolboxDB.getMedia !== 'function') return Promise.resolve(null);
    return window.ToolboxDB.getMedia(id).catch(function () { return null; });
  }

  /**
   * Ordered Distress photographs for Pictures pages (no media bytes).
   * Uses the same continuous numbering as distressSlides.
   */
  function listDistressPhotos(record) {
    var distress = record && record.distress && typeof record.distress === 'object' ? record.distress : {};
    var pins = Array.isArray(distress.pins) ? distress.pins : [];
    if (!pins.length) return [];
    var numbers = assignPinNumbers(pins, distress.mode, distress.startNum);
    var photos = [];
    pins.forEach(function (pin, index) {
      var numbering = numbers[index];
      var seed = observationText(pin);
      var location = trim(pin && pin.location);
      var entries = Array.isArray(pin && pin.photos) ? pin.photos : [];
      entries.forEach(function (entry, photoIndex) {
        var ref = photoRef(entry);
        var displayNumber = numbering && numbering.photoNumbers
          ? numbering.photoNumbers[photoIndex]
          : null;
        if (displayNumber == null) return;
        var key = ref.id || ('photo-' + displayNumber);
        photos.push({
          key: String(key),
          id: ref.id,
          displayNumber: displayNumber,
          pinId: pin && pin.id ? String(pin.id) : null,
          pinNumber: numbering.num,
          seedText: seed,
          location: location,
          canvasId: pin && pin.canvasId ? String(pin.canvasId) : null,
        });
      });
    });
    return photos;
  }

  /**
   * Quick Capture photos that have full local bytes (tagged + downloaded).
   * These may be placed on Pictures pages; Cabinet-only thumbs are excluded.
   */
  function listLocalQuickCapturePhotos(record) {
    var distress = record && record.distress && typeof record.distress === 'object' ? record.distress : {};
    var quick = Array.isArray(distress.quickCapture) ? distress.quickCapture : [];
    // A photo added from the photo folders is just the next photograph in the
    // report (Tim, Dec 2, 2026: "it doesn't need to say quick capture"): it
    // carries the next number after the Distress photographs and no caption of
    // its own until one is typed.
    var last = 0;
    listDistressPhotos(record).forEach(function (photo) {
      var n = Number(photo && photo.displayNumber);
      if (isFinite(n) && n > last) last = n;
    });
    return quick.filter(function (item) {
      // Tag + download: only tagged photos with full local bytes go on reports.
      // Captured-on-device localFull without a tag must not auto-place.
      return item && item.id && item.localFull === true &&
        (item.tagged === true || item.reportTag === true);
    }).map(function (item, index) {
      return {
        key: 'qc:' + item.id,
        id: item.id,
        displayNumber: last + index + 1,
        pinId: null,
        pinNumber: null,
        seedText: trim(item.description),
        location: '',
        canvasId: null,
        quickCapture: true,
        folder: item.folder || '',
        label: '',
      };
    });
  }

  async function assemble(record, deps) {
    var options = Object.assign({
      getMedia: defaultGetMedia,
      getDistressMedia: readDistressMedia,
    }, deps || {});
    var identity = identityFrom(record || {});
    var distress = await distressSlides(record, options);
    var floor = await floorSlides(record, options);
    var pages = distress.slides.concat(floor.slides).map(function (slide) {
      slide.identity = identity;
      return slide;
    });
    return {
      sourceVersion: SOURCE_VERSION,
      identity: identity,
      distress: distress,
      floor: floor,
      pages: pages,
      photos: listDistressPhotos(record),
      quickCapturePhotos: listLocalQuickCapturePhotos(record),
    };
  }

  window.ToolboxReportEvidence = {
    SOURCE_VERSION: SOURCE_VERSION,
    NUMBERING_NOTE: NUMBERING_NOTE,
    FLOOR_MISSING_NOTE: FLOOR_MISSING_NOTE,
    listDistressPhotos: listDistressPhotos,
    listLocalQuickCapturePhotos: listLocalQuickCapturePhotos,
    readDistressMedia: readDistressMedia,
    compositePhotoWithStrokes: compositePhotoWithStrokes,
    assemble: assemble,
  };
})();
