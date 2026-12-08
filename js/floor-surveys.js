// Toolbox — several Floor Surveys on one Customer File (Tim, Dec 7, 2026).
//
// A Customer File is a job; a building can be surveyed again and again to see
// how the floor moves. One survey is the one being worked on and lives exactly
// where it always has (`floorSurvey.byCanvasId`, `.inspectionDate`), so Floor
// Survey, the report, sync and Explorer see no change. The others are kept
// beside it, whole, in `floorSurvey.otherSurveys`. Picking another one swaps it
// into the working place and parks the one that was there. Nothing is merged,
// copied back or recomputed: a survey is a set of layers and a date, and it only
// ever moves as a whole.
//
// Pure functions on a record, so they can be tested without a browser.

(function (root) {
  'use strict';

  var DAY = /^\d{4}-\d{2}-\d{2}$/;

  // What a new survey starts with, per level. The setup stays (the boundary, the
  // exclusions, the scale, the plan transform, the base-point GPS and the base
  // points themselves); everything that was measured in the last survey goes.
  var KEEP_LAYER_KEYS = ['canvasId', 'boundary', 'areas', 'scale', 'exclusions', 'planTransform', 'bp1Gps', 'createdAt'];
  var AREA_MEDIA_KEYS = ['recoveryPdfMediaId', 'recoveryPdfUpdatedAt', 'figureMediaId', 'topoFigureMediaId', 'renderedFigureMediaId'];

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function newSurveyId() {
    var bare = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    return 'survey-' + bare;
  }

  function isRealDate(value) {
    if (typeof value !== 'string' || !DAY.test(value)) return false;
    var year = Number(value.slice(0, 4));
    return year >= 1990 && year <= 2100;
  }

  function others(fs) {
    if (!Array.isArray(fs.otherSurveys)) fs.otherSurveys = [];
    return fs.otherSurveys;
  }

  /** The working survey's own id; older files have none until it is first asked for. */
  function workingId(fs) {
    if (typeof fs.surveyId !== 'string' || !fs.surveyId) fs.surveyId = newSurveyId();
    return fs.surveyId;
  }

  function pointCount(byCanvasId) {
    var n = 0;
    Object.keys(byCanvasId || {}).forEach(function (key) {
      var layer = byCanvasId[key];
      var points = layer && Array.isArray(layer.points) ? layer.points : [];
      n += points.filter(function (p) { return p && !p.isBasePoint; }).length;
    });
    return n;
  }

  /**
   * Every survey on the file, oldest first. A survey with no date goes last.
   * [{ surveyId, date, working, readings }]
   */
  function listSurveys(record) {
    var fs = record && record.floorSurvey;
    if (!fs || typeof fs !== 'object') return [];
    // Asking is not changing: no id is minted here, and nothing is added to the file.
    var list = [{
      surveyId: typeof fs.surveyId === 'string' && fs.surveyId ? fs.surveyId : 'working',
      date: typeof fs.inspectionDate === 'string' ? fs.inspectionDate : '',
      working: true,
      readings: pointCount(fs.byCanvasId),
    }];
    (Array.isArray(fs.otherSurveys) ? fs.otherSurveys : []).forEach(function (s) {
      if (!s || typeof s.surveyId !== 'string') return;
      list.push({
        surveyId: s.surveyId,
        date: typeof s.inspectionDate === 'string' ? s.inspectionDate : '',
        working: false,
        readings: pointCount(s.byCanvasId),
      });
    });
    list.sort(function (a, b) {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    });
    return list;
  }

  /** A level's layer as a new survey starts it: the setup, and the base points, with no readings. */
  function freshLayer(layer, now) {
    var next = {};
    KEEP_LAYER_KEYS.forEach(function (key) {
      if (layer[key] !== undefined) next[key] = clone(layer[key]);
    });
    if (Array.isArray(next.areas)) {
      next.areas.forEach(function (area) {
        if (area && typeof area === 'object') AREA_MEDIA_KEYS.forEach(function (key) { delete area[key]; });
      });
    }
    var points = Array.isArray(layer.points) ? layer.points : [];
    next.points = points
      .filter(function (p) { return p && p.isBasePoint && !p.isTransitionAnchor; })
      .map(clone);
    next.updatedAt = now;
    if (typeof next.createdAt !== 'number') next.createdAt = now;
    return next;
  }

  /**
   * A report's Floor sheets that say nothing about which survey they draw (blank,
   * "current", or the file's own id) mean "the survey being worked on". That is
   * about to stop being this one, so they are pinned to it by name: a report
   * written about the September survey keeps drawing September, and a new survey
   * does not quietly change what was already written.
   */
  function pinReportSheets(record, surveyId) {
    var doc = record && (record.reportBuilder || record.report);
    var fs = record && record.floorSurvey;
    if (!doc || !Array.isArray(doc.pages) || !fs || !surveyId) return false;
    var changed = false;
    function pin(target) {
      if (!target || typeof target !== 'object') return;
      var ep = target.epochId;
      if (ep == null || ep === '' || ep === 'current' || (fs.id != null && String(ep) === String(fs.id))) {
        target.epochId = surveyId;
        changed = true;
      }
    }
    doc.pages.forEach(function (page) {
      if (!page || page.type !== 'floor' || !page.meta || page.meta.reserved) return;
      pin(page.meta);
      if (Array.isArray(page.meta.views)) page.meta.views.forEach(pin);
    });
    if (changed) doc.updatedAt = new Date().toISOString();
    return changed;
  }

  /**
   * Start another survey: park the working one whole and begin a fresh one,
   * dated, on the same plan. Returns the new survey's id, or throws a plain
   * message.
   */
  function startSurvey(record, date) {
    var fs = record && record.floorSurvey;
    if (!fs || typeof fs !== 'object') throw new Error('This Customer File has no Floor Survey to start another from.');
    if (!isRealDate(date)) throw new Error('Pick the date of the new survey.');
    var already = listSurveys(record).some(function (s) { return s.date === date; });
    if (already) throw new Error('There is already a survey on that date.');
    var now = Date.now();
    var layers = fs.byCanvasId && typeof fs.byCanvasId === 'object' ? fs.byCanvasId : {};
    var parkedId = workingId(fs);
    var parked = {
      id: parkedId,
      surveyId: parkedId,
      inspectionDate: typeof fs.inspectionDate === 'string' ? fs.inspectionDate : '',
      surveyNotes: typeof fs.surveyNotes === 'string' ? fs.surveyNotes : '',
      byCanvasId: layers,
      parkedAt: new Date(now).toISOString(),
    };
    var fresh = {};
    Object.keys(layers).forEach(function (canvasId) {
      var layer = layers[canvasId];
      if (layer && typeof layer === 'object') fresh[canvasId] = freshLayer(layer, now);
    });
    pinReportSheets(record, parkedId);
    others(fs).push(parked);
    fs.byCanvasId = fresh;
    fs.surveyId = newSurveyId();
    fs.inspectionDate = date;
    fs.surveyNotes = '';
    fs.updatedAt = new Date(now).toISOString();
    return fs.surveyId;
  }

  /**
   * Make another survey the working one. The working one is parked in the slot
   * the other came out of, so nothing is lost and the order does not change.
   */
  function switchSurvey(record, surveyId) {
    var fs = record && record.floorSurvey;
    if (!fs || typeof fs !== 'object') throw new Error('This Customer File has no Floor Survey.');
    if (surveyId === 'working' || workingId(fs) === surveyId) return workingId(fs);
    var list = others(fs);
    var at = -1;
    list.forEach(function (s, i) { if (s && s.surveyId === surveyId) at = i; });
    if (at < 0) throw new Error('That survey is not on this Customer File.');
    var target = list[at];
    var outId = workingId(fs);
    var out = {
      id: outId,
      surveyId: outId,
      inspectionDate: typeof fs.inspectionDate === 'string' ? fs.inspectionDate : '',
      surveyNotes: typeof fs.surveyNotes === 'string' ? fs.surveyNotes : '',
      byCanvasId: fs.byCanvasId && typeof fs.byCanvasId === 'object' ? fs.byCanvasId : {},
      parkedAt: new Date().toISOString(),
    };
    pinReportSheets(record, outId);
    list[at] = out;
    fs.byCanvasId = target.byCanvasId && typeof target.byCanvasId === 'object' ? target.byCanvasId : {};
    fs.surveyId = target.surveyId;
    fs.inspectionDate = typeof target.inspectionDate === 'string' ? target.inspectionDate : '';
    fs.surveyNotes = typeof target.surveyNotes === 'string' ? target.surveyNotes : '';
    fs.updatedAt = new Date().toISOString();
    return fs.surveyId;
  }

  /** Every level layer of every survey on the file, working one first. */
  function allLayers(floorSurvey) {
    var out = [];
    function take(map) {
      if (!map || typeof map !== 'object') return;
      Object.keys(map).forEach(function (key) {
        if (map[key] && typeof map[key] === 'object') out.push(map[key]);
      });
    }
    if (!floorSurvey || typeof floorSurvey !== 'object') return out;
    take(floorSurvey.byCanvasId);
    (Array.isArray(floorSurvey.otherSurveys) ? floorSurvey.otherSurveys : []).forEach(function (s) {
      if (s) take(s.byCanvasId);
    });
    return out;
  }

  // ---- Reading another survey: the report and its drawings ----

  function isWorkingEpoch(fs, epochId) {
    var ep = epochId == null ? '' : String(epochId);
    if (!ep || ep === 'current') return true;
    if (fs.id != null && String(fs.id) === ep) return true;
    if (fs.surveyId != null && String(fs.surveyId) === ep) return true;
    return false;
  }

  function parkedFor(fs, epochId) {
    var ep = epochId == null ? '' : String(epochId);
    var list = Array.isArray(fs.otherSurveys) ? fs.otherSurveys : [];
    for (var i = 0; i < list.length; i += 1) {
      var s = list[i];
      if (s && (s.surveyId === ep || s.id === ep)) return s;
    }
    return null;
  }

  /**
   * The levels of one survey, by the id a report page carries (`epochId`):
   * blank, "current", the file's own id or the working survey's id mean the
   * survey being worked on; another survey's id means that one. null when the
   * id names nothing on the file.
   */
  function layersForEpoch(floorSurvey, epochId) {
    if (!floorSurvey || typeof floorSurvey !== 'object') return null;
    if (isWorkingEpoch(floorSurvey, epochId)) return floorSurvey.byCanvasId || null;
    var parked = parkedFor(floorSurvey, epochId);
    return parked && parked.byCanvasId ? parked.byCanvasId : null;
  }

  function layerForEpoch(floorSurvey, epochId, canvasId) {
    var layers = layersForEpoch(floorSurvey, epochId);
    return layers && canvasId ? (layers[canvasId] || null) : null;
  }

  /** The date of a parked survey; null for the working survey (the caller reads its own). */
  function parkedSurveyDate(floorSurvey, epochId) {
    if (!floorSurvey || isWorkingEpoch(floorSurvey, epochId)) return null;
    var parked = parkedFor(floorSurvey, epochId);
    return parked ? (typeof parked.inspectionDate === 'string' ? parked.inspectionDate : '') : null;
  }

  /**
   * The file as if one survey were the working one, for assembling that
   * survey's report sheets. A copy of the parts that differ; nothing is changed.
   */
  function epochRecord(record, surveyId, explicit) {
    var fs = record && record.floorSurvey;
    if (fs && isWorkingEpoch(fs, surveyId)) {
      // The working survey, with its own id as the survey's id so sheets made from it name it.
      if (!explicit || !fs.surveyId) return record;
      return Object.assign({}, record, { floorSurvey: Object.assign({}, fs, { id: fs.surveyId, otherSurveys: undefined }) });
    }
    if (!fs) return record;
    var parked = parkedFor(fs, surveyId);
    if (!parked) return null;
    var view = Object.assign({}, fs, {
      id: parked.surveyId || parked.id,
      surveyId: parked.surveyId || parked.id,
      inspectionDate: typeof parked.inspectionDate === 'string' ? parked.inspectionDate : '',
      byCanvasId: parked.byCanvasId || {},
    });
    delete view.otherSurveys;
    return Object.assign({}, record, { floorSurvey: view });
  }

  var api = {
    layersForEpoch: layersForEpoch,
    layerForEpoch: layerForEpoch,
    parkedSurveyDate: parkedSurveyDate,
    epochRecord: epochRecord,
    pinReportSheets: pinReportSheets,
    isWorkingEpoch: isWorkingEpoch,
    listSurveys: listSurveys,
    startSurvey: startSurvey,
    switchSurvey: switchSurvey,
    allLayers: allLayers,
    isRealDate: isRealDate,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ToolboxFloorSurveys = api;
})(typeof window !== 'undefined' ? window : globalThis);
