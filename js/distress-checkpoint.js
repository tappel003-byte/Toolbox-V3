/**
 * Distress Survey — one protected field checkpoint on deliberate Save.
 *
 * Same rule as Floor Survey's recovery PDF (VISION / DECISIONS, Sept 24):
 * replace in place, write the new checkpoint successfully before retiring the
 * previous one, reference existing photos/plans/media (never duplicate bytes),
 * no Save 1/2/3 histories. The checkpoint syncs as recovery material. Check
 * Out must not promote it into the working survey — capture keeps reading
 * record.distress.pins / drawings / etc.
 *
 * Deliberate Save only. Autosave / hostPersistSurvey leave this alone.
 */
(function () {
  'use strict';

  var KIND = 'distress-field-checkpoint';
  var SCHEMA_VERSION = 1;
  var MEDIA_PREFIX = 'dsrec_';

  function isCheckpointMediaId(id) {
    return typeof id === 'string' &&
      id.indexOf(MEDIA_PREFIX) === 0 &&
      id.indexOf('/') === -1 &&
      id.indexOf('\\') === -1 &&
      id.indexOf('..') === -1;
  }

  function newCheckpointMediaId() {
    var bare = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    return MEDIA_PREFIX + bare;
  }

  function cloneJson(value) {
    return JSON.parse(JSON.stringify(value == null ? null : value));
  }

  /**
   * Structured snapshot needed to reconstruct the survey. Photo / plan media
   * stay as ids on pins and canvases — bytes are not copied into the blob.
   */
  function buildSnapshot(distress, meta) {
    var src = distress && typeof distress === 'object' ? distress : {};
    return {
      kind: KIND,
      schemaVersion: SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      customerFileId: (meta && meta.customerFileId) || null,
      survey: {
        id: src.id || null,
        activeCanvasId: src.activeCanvasId || null,
        startNum: typeof src.startNum === 'number' ? src.startNum : 1,
        nextNum: typeof src.nextNum === 'number' ? src.nextNum : 1,
        pins: Array.isArray(src.pins) ? cloneJson(src.pins) : [],
        drawings: Array.isArray(src.drawings) ? cloneJson(src.drawings) : [],
        quickCapture: Array.isArray(src.quickCapture) ? cloneJson(src.quickCapture) : [],
        inspectionDate: src.inspectionDate || src.surveyDate || null,
      },
    };
  }

  function snapshotToDataUrl(snapshot) {
    var json = JSON.stringify(snapshot);
    // Prefer base64 so putRemoteMedia / FileReader paths stay on data URLs.
    if (typeof btoa === 'function') {
      var bytes = unescape(encodeURIComponent(json));
      return 'data:application/json;base64,' + btoa(bytes);
    }
    return 'data:application/json,' + encodeURIComponent(json);
  }

  function mediaIdFromDistress(distress) {
    var id = distress && distress.fieldCheckpointMediaId;
    return isCheckpointMediaId(id) ? id : '';
  }

  /**
   * Create or replace the single Distress field checkpoint for this Customer File.
   * Caller must have already persisted the working survey (hostPersistSurvey).
   */
  async function persist(customerFileId) {
    if (!customerFileId) throw new Error('Customer File id required');
    if (!window.ToolboxDB || typeof window.ToolboxDB.getCustomerFile !== 'function') {
      throw new Error('Toolbox DB unavailable');
    }
    var record = await window.ToolboxDB.getCustomerFile(customerFileId);
    if (!record) throw new Error('Customer File not found');
    if (window.ToolboxPlanSetup && typeof window.ToolboxPlanSetup.ensurePlanSetup === 'function') {
      window.ToolboxPlanSetup.ensurePlanSetup(record);
    }
    if (!record.distress || typeof record.distress !== 'object') {
      record.distress = window.ToolboxPlanSetup && typeof window.ToolboxPlanSetup.blankDistressSurvey === 'function'
        ? window.ToolboxPlanSetup.blankDistressSurvey(null)
        : { pins: [], drawings: [], startNum: 1, nextNum: 1 };
    }

    var previousId = mediaIdFromDistress(record.distress);
    var mediaId = newCheckpointMediaId();
    var snapshot = buildSnapshot(record.distress, { customerFileId: customerFileId });
    var dataUrl = snapshotToDataUrl(snapshot);

    await window.ToolboxDB.putMedia(mediaId, dataUrl);
    try {
      record.distress.fieldCheckpointMediaId = mediaId;
      record.distress.fieldCheckpointUpdatedAt = snapshot.savedAt;
      // Pointer change is recovery metadata on the distress component; bump the
      // component clock so Sync carries the new reference without inventing a
      // second component.
      record.distress.updatedAt = snapshot.savedAt;
      record.updatedAt = snapshot.savedAt;
      await window.ToolboxDB.saveCustomerFile(record);
    } catch (err) {
      await window.ToolboxDB.deleteMedia(mediaId).catch(function () {});
      throw err;
    }
    if (previousId && previousId !== mediaId) {
      await window.ToolboxDB.deleteMedia(previousId).catch(function () {});
    }
    return mediaId;
  }

  /**
   * Read the stored checkpoint snapshot, if present. Never applies it to the
   * working survey — recovery / Explorer use only.
   */
  async function readSnapshot(customerFileId) {
    if (!customerFileId || !window.ToolboxDB) return null;
    var record = await window.ToolboxDB.getCustomerFile(customerFileId);
    if (!record || !record.distress) return null;
    var mediaId = mediaIdFromDistress(record.distress);
    if (!mediaId) return null;
    var dataUrl = await window.ToolboxDB.getMedia(mediaId);
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    var jsonText = null;
    var base64 = /^data:application\/json;base64,(.+)$/i.exec(dataUrl);
    if (base64) {
      try {
        jsonText = decodeURIComponent(escape(atob(base64[1])));
      } catch (_) {
        jsonText = atob(base64[1]);
      }
    } else {
      var plain = /^data:application\/json,(.+)$/i.exec(dataUrl);
      if (plain) jsonText = decodeURIComponent(plain[1]);
      else if (dataUrl.charAt(0) === '{') jsonText = dataUrl;
    }
    if (!jsonText) return null;
    try {
      var parsed = JSON.parse(jsonText);
      if (!parsed || parsed.kind !== KIND) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  window.ToolboxDistressCheckpoint = {
    KIND: KIND,
    MEDIA_PREFIX: MEDIA_PREFIX,
    isCheckpointMediaId: isCheckpointMediaId,
    newCheckpointMediaId: newCheckpointMediaId,
    buildSnapshot: buildSnapshot,
    mediaIdFromDistress: mediaIdFromDistress,
    persist: persist,
    readSnapshot: readSnapshot,
  };
})();
