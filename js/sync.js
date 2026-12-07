// Toolbox — Stage A cross-device sync client.
//
// Local IndexedDB remains the working store. Sync Now exchanges independent
// Customer File components (+ required media) with the Sync API. This module
// does not redesign capture apps or split local storage.

(function () {
  'use strict';

  const COMPONENTS = ['customer', 'plans', 'distress', 'floor', 'diagnostics', 'report', 'repair', 'trash'];
  const SHELL_GUARD_COMPONENTS = { customer: true, plans: true, distress: true, floor: true };
  // Epoch sentinel: truthy so ensurePlanSetup will not backfill with "now".
  // .001Z avoids Date.parse(.000Z) === 0 colliding with missing-revision behavior.
  const REMOTE_PULL_EPOCH = '1970-01-01T00:00:00.001Z';
  const DEVICE_ID_KEY = 'toolboxDeviceId';

  function syncApiBase() {
    const cfg = window.ToolboxConfig || {};
    return typeof cfg.syncApiBase === 'string' ? cfg.syncApiBase.replace(/\/$/, '') : '';
  }

  function trimStr(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function normalizeEmail(value) {
    return typeof value === 'string' ? value.trim().toLowerCase() : '';
  }

  /**
   * Stable opaque device id for this Toolbox installation / browser storage.
   * Created once; reused across sessions; not a device-management product.
   */
  function getDeviceId() {
    try {
      const existing = window.localStorage && window.localStorage.getItem(DEVICE_ID_KEY);
      if (existing && typeof existing === 'string' && existing.trim()) return existing.trim();
    } catch (_) {}

    let id = '';
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        id = window.crypto.randomUUID();
      }
    } catch (_) {}
    if (!id) {
      id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 12);
    }
    try {
      if (window.localStorage) window.localStorage.setItem(DEVICE_ID_KEY, id);
    } catch (_) {}
    return id;
  }

  /**
   * Make this installation's id outlive the storage that holds it.
   *
   * The id decides which device holds a Customer File's Check Out, and it
   * lived in localStorage alone. Safari clears a site's localStorage after
   * about a week unused, and a device that lost the id could no longer check
   * its own files in or out: the Cabinet still named an id nothing answered
   * to, Check In said to go and use the device that was already in hand, and
   * Check Out came back "checked out by another user or device". The job was
   * stuck for every device, with nothing wrong with the job.
   *
   * The id is mirrored into the database, which is where the Customer Files
   * themselves live and is not cleared alongside localStorage. On start the
   * two are reconciled: whichever still has it wins, and both end up holding
   * it. This is not Take Over -- a device that is genuinely lost or broken
   * still needs that, and it is not built -- it is the id staying put.
   */
  async function restoreDeviceId() {
    const db = window.ToolboxDB;
    if (!db || typeof db.getSetting !== 'function' || typeof db.putSetting !== 'function') {
      return getDeviceId();
    }
    let stored = '';
    try { stored = trimStr(await db.getSetting(DEVICE_ID_KEY)); } catch (_) { stored = ''; }

    let local = '';
    try {
      local = trimStr(window.localStorage && window.localStorage.getItem(DEVICE_ID_KEY));
    } catch (_) { local = ''; }

    if (local) {
      // The database is the copy that may be missing; localStorage is the one
      // in use, so it is not disturbed.
      if (stored !== local) {
        try { await db.putSetting(DEVICE_ID_KEY, local); } catch (_) {}
      }
      return local;
    }
    if (stored) {
      try {
        if (window.localStorage) window.localStorage.setItem(DEVICE_ID_KEY, stored);
      } catch (_) {}
      return stored;
    }
    // Neither has one: mint it the usual way and put it in both places.
    const minted = getDeviceId();
    try { await db.putSetting(DEVICE_ID_KEY, minted); } catch (_) {}
    return minted;
  }

  function displayNameFromRecord(record) {
    if (!record) return 'New Customer File';
    const name = [trimStr(record.firstName), trimStr(record.lastName)].filter(Boolean).join(' ');
    const company = trimStr(record.companyName);
    // A business is titled by its company (Tim, Nov 13, 2026); a company with no
    // contact name is still a real file.
    if (record.customerType === 'business' && company) return company;
    return name || company || 'New Customer File';
  }

  function checkoutOwnerMatches(checkout, email, deviceId) {
    if (!checkout) return false;
    return normalizeEmail(checkout.email) === normalizeEmail(email) &&
      trimStr(checkout.deviceId) === trimStr(deviceId);
  }

  const FOREIGN_LOCK_KEY = 'toolboxForeignCheckouts';
  const QUIET_SYNC_DELAY_MS = 1200;

  /**
   * Connectivity, and the fact that navigator.onLine cannot tell you about it.
   *
   * navigator.onLine reports whether this device has a network interface up,
   * not whether anything is reachable through it. Tethering breaks the
   * assumption completely: an iPad on a phone's hotspot keeps its Wi-Fi link
   * when the phone loses signal, so onLine stays true, the app never goes to
   * offline mode, and every request is made into a connection that accepts
   * packets and answers nothing.
   *
   * Tim, in the field on an iPad mini: "The screen got extremely slow and
   * locked up... my iPad does not have Wi-Fi, I was using my cell phone as a
   * hotspot. My phone lost signal but it never lost the link to the iPad."
   *
   * The false direction is only one way round. onLine === false is reliable --
   * no interface means no network -- so it stays as the cheap negative. What
   * needs proving is the positive, and the only proof is a request that is
   * allowed to fail.
   */
  const PROBE_TIMEOUT_MS = 3000;
  const REQUEST_TIMEOUT_MS = 45000;

  function offlineByInterface() {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
  }

  /**
   * Is anything actually reachable?
   *
   * A HEAD at the app's own origin. The service worker does not intercept it
   * -- its asset branch takes GET only and its navigation branch takes
   * navigations -- so this reaches the network or fails, and either way it is
   * over in three seconds. Nothing is cached about the answer: the point of
   * asking is that it changes while you are standing in a crawlspace.
   */
  async function hasConnectivity() {
    if (offlineByInterface()) return false;
    try {
      await fetchWithTimeout('/', { method: 'HEAD', cache: 'no-store' }, PROBE_TIMEOUT_MS);
      return true;
    } catch (_) {
      return false;
    }
  }

  /**
   * fetch with a deadline.
   *
   * Every request in this file went out with no timeout and no abort, so on a
   * dead-but-connected link they did not fail -- they waited for the operating
   * system to give up, holding a connection each. Safari allows about six to a
   * host, so the pool filled and anything that genuinely needed the network
   * queued behind requests that were never going to be answered.
   */
  function fetchWithTimeout(input, init, ms) {
    const limit = typeof ms === 'number' ? ms : REQUEST_TIMEOUT_MS;
    if (typeof AbortController !== 'function') return fetch(input, init);
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, limit);
    return fetch(input, Object.assign({}, init || {}, { signal: controller.signal }))
      .finally(function () { clearTimeout(timer); });
  }
  let quietSuspend = 0;
  let quietTimer = null;
  let syncQueue = Promise.resolve();
  const pendingQuiet = Object.create(null);

  function enqueueSyncWork(fn) {
    const run = syncQueue.then(fn, fn);
    syncQueue = run.then(function () { return null; }, function () { return null; });
    return run;
  }

  function readForeignLocks() {
    try {
      const raw = window.localStorage && window.localStorage.getItem(FOREIGN_LOCK_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeForeignLocks(map) {
    try {
      if (window.localStorage) window.localStorage.setItem(FOREIGN_LOCK_KEY, JSON.stringify(map || {}));
    } catch (_) {}
  }

  /**
   * A device label is reliable only when the checkout record already carries
   * one. Opaque device ids are not labels and must not be shown as identity.
   */
  function reliableDeviceLabel(checkout) {
    const label = trimStr(checkout && checkout.deviceLabel);
    if (!label) return '';
    if (label === trimStr(checkout && checkout.deviceId)) return '';
    if (label.length > 48) return '';
    if (/^[0-9a-f-]{16,}$/i.test(label)) return '';
    return label;
  }

  function hasActiveCheckoutLease(remoteOrCheckout) {
    const checkout = remoteOrCheckout && remoteOrCheckout.checkout
      ? remoteOrCheckout.checkout
      : remoteOrCheckout;
    return !!(checkout && trimStr(checkout.deviceId) && normalizeEmail(checkout.email));
  }

  function isForeignCheckout(checkout, deviceId) {
    if (!hasActiveCheckoutLease(checkout)) return false;
    return trimStr(checkout.deviceId) !== trimStr(deviceId);
  }

  function isCheckedOutElsewhere(id) {
    if (!id) return false;
    return !!readForeignLocks()[id];
  }

  /**
   * Put back into this device's lock map what the copies themselves know.
   *
   * The map lives in localStorage and is only written while listing the
   * Cabinet. iOS clears a site's storage after about a week unused, and a
   * phone in a crawlspace has no way to rebuild it -- which is the whole
   * reason the fact is written onto the Customer File as well, where it
   * "survives a reload, cleared site data, and having no network at all".
   *
   * The screen read the mark. The route gate and the database guard read the
   * map. So a phone whose storage had been cleared would open Distress
   * Survey on a job its iPad was holding, draw on it, and keep the writes.
   * The copies repair the map, so every one of those gates asks the same
   * question again.
   *
   * It only ever adds. A lock the Cabinet put there is the fresher answer
   * and is left alone, and clearing a lock stays the job of a Cabinet
   * listing or of taking the lease here.
   */
  function noteForeignMarks(records) {
    const list = Array.isArray(records) ? records : [records];
    const map = readForeignLocks();
    let changed = false;
    list.forEach(function (record) {
      const mark = record && record.heldByOtherDevice;
      if (!record || !record.id || !mark) return;
      if (map[record.id]) return;
      map[record.id] = {
        deviceId: trimStr(mark.deviceId),
        email: '',
        deviceLabel: trimStr(mark.deviceLabel),
        checkedAt: trimStr(mark.at),
      };
      changed = true;
    });
    if (changed) writeForeignLocks(map);
    return map;
  }

  /**
   * Every local copy, asked at once. Run before the first screen is drawn so
   * a deep link straight into a survey is answered correctly the first time,
   * not a moment later.
   */
  async function seedForeignLocksFromLocalCopies() {
    if (!window.ToolboxDB || typeof window.ToolboxDB.getAllCustomerFiles !== 'function') {
      return readForeignLocks();
    }
    try {
      return noteForeignMarks(await window.ToolboxDB.getAllCustomerFiles());
    } catch (_) {
      return readForeignLocks();
    }
  }

  /**
   * Taking the lease here ends "somebody else has this" here.
   *
   * The map is otherwise only rewritten by a Cabinet listing, and browsing
   * the Cabinet does not rewrite it -- so a device that still had a stale
   * foreign lock for a job it was now checking out would acquire the lease
   * and then have its own save refused by its own guard, failing the Check
   * Out and handing the lease straight back. The lock goes the moment the
   * lease is ours.
   */
  function clearForeignLock(id) {
    if (!id) return;
    const map = readForeignLocks();
    if (!map[id]) return;
    delete map[id];
    writeForeignLocks(map);
  }

  /**
   * Writing the mark onto a copy is the one save the lock must not refuse:
   * that save is the lock being applied, not work being done on a copy this
   * device does not own. The guard hands its unguarded save down for it.
   */
  let directSave = null;

  function useDirectSave(fn) {
    if (typeof fn === 'function') directSave = fn;
  }

  function saveWithoutLockCheck(record) {
    if (directSave) return directSave(record);
    return window.ToolboxDB.saveCustomerFile(record);
  }

  function foreignCheckoutLabel(id) {
    const lock = id ? readForeignLocks()[id] : null;
    if (!lock) return '';
    const label = reliableDeviceLabel(lock);
    return label ? ('Checked out on ' + label) : 'Checked out on another device';
  }

  function lockFromCheckout(checkout) {
    return {
      deviceId: trimStr(checkout.deviceId),
      email: normalizeEmail(checkout.email),
      deviceLabel: reliableDeviceLabel(checkout),
      checkedAt: new Date().toISOString(),
    };
  }

  /**
   * Replace the local lock map from a successful cabinet read.
   * Local records and media are not touched. A failed read must not call this.
   */
  function applyLocksFromRemoteIndexes(localRecords, remoteIndexes) {
    const deviceId = getDeviceId();
    const remoteById = {};
    (remoteIndexes || []).forEach(function (idx) {
      if (idx && idx.id) remoteById[idx.id] = idx;
    });
    const next = {};
    (localRecords || []).forEach(function (record) {
      if (!record || !record.id) return;
      const remote = remoteById[record.id];
      if (!remote || !isForeignCheckout(remote.checkout, deviceId)) return;
      next[record.id] = lockFromCheckout(remote.checkout);
    });
    writeForeignLocks(next);
    return next;
  }

  /**
   * Write "another device is working on this" onto the Customer File itself.
   *
   * The lock map lives in this device's localStorage and is only written
   * while listing the Cabinet, so a device that has not listed since the
   * lease was taken knows nothing -- and a device with no signal can never
   * find out. Tim's phone was holding a copy of a job his iPad was working
   * on and presented it as an ordinary job, because a lease that lives only
   * in the Cabinet cannot be read from a crawlspace.
   *
   * On the record, the fact travels with the copy: it survives a reload,
   * cleared site data, and having no network at all.
   *
   * It must not look like an edit. saveCustomerFile does not touch
   * updatedAt, and nothing here does either -- the customer component's
   * revision falls back to record.updatedAt, so bumping it would make the
   * device that is NOT the authority look like it held the newest contact
   * details.
   */
  async function persistForeignCheckoutMarks(localRecords, locks) {
    const map = locks || {};
    for (let i = 0; i < (localRecords || []).length; i++) {
      const record = localRecords[i];
      if (!record || !record.id) continue;
      const lock = map[record.id] || null;
      const had = record.heldByOtherDevice || null;
      const next = lock
        ? { deviceId: lock.deviceId || '', deviceLabel: lock.deviceLabel || '', at: lock.checkedAt || '' }
        : null;
      if (JSON.stringify(had) === JSON.stringify(next)) continue;
      if (next) record.heldByOtherDevice = next;
      else delete record.heldByOtherDevice;
      try {
        await saveWithoutLockCheck(record);
      } catch (_) {
        // A mark that cannot be written is not worth failing a sync over;
        // the localStorage map still has it for this session.
      }
    }
  }

  /**
   * Is this copy one that another device holds the lease on?
   *
   * Synchronous, because the screen asks while it is rendering. Checks the
   * copy in hand first -- that answer needs no network and no cache -- and
   * falls back to the lock map for a file the caller has not loaded.
   */
  function heldElsewhere(recordOrId) {
    if (!recordOrId) return false;
    if (typeof recordOrId === 'string') return isCheckedOutElsewhere(recordOrId);
    if (recordOrId.heldByOtherDevice) return true;
    return isCheckedOutElsewhere(recordOrId.id);
  }

  function heldElsewhereLabel(record) {
    const mark = record && record.heldByOtherDevice;
    if (mark) {
      return mark.deviceLabel
        ? ('Checked out on ' + mark.deviceLabel)
        : 'Checked out on another device';
    }
    return foreignCheckoutLabel(record && record.id);
  }

  async function refreshLocalCheckoutLocks() {
    const locks = readForeignLocks();
    if (!syncApiBase()) return { ok: false, reason: 'config', locks: locks };
    if (!(await hasConnectivity())) {
      return { ok: false, reason: 'offline', locks: locks };
    }
    try {
      const localRecords = await window.ToolboxDB.getAllCustomerFiles();
      const cabinet = await listRemoteCabinet();
      const next = applyLocksFromRemoteIndexes(localRecords, cabinet.files);
      await persistForeignCheckoutMarks(localRecords, next);
      try {
        await rememberMirrorsFromIndexes(localRecords, cabinet.files);
      } catch (_) {
        // The lock map is already current. A mirror stamp must not hide that.
      }
      return { ok: true, locks: next };
    } catch (err) {
      return {
        ok: false,
        reason: (err && err.code) || 'network',
        locks: readForeignLocks(),
      };
    }
  }

  function noteLocalSave(id) {
    if (quietSuspend > 0) return;
    if (typeof navigator !== 'undefined' && navigator.webdriver) return;
    if (!id || isCheckedOutElsewhere(id)) return;
    pendingQuiet[id] = true;
    if (quietTimer) clearTimeout(quietTimer);
    quietTimer = setTimeout(function () {
      quietTimer = null;
      flushQuietSync().catch(function () {});
    }, QUIET_SYNC_DELAY_MS);
  }

  function queueLocalSaveForQuietSync(id) {
    if (!id) return;
    pendingQuiet[id] = true;
  }

  function describeSyncSuccess(result) {
    if (result && result.uploaded) return 'Sync complete.';
    return 'Everything is already synced.';
  }

  function iso(value) {
    if (!value) return '';
    const t = Date.parse(value);
    return Number.isFinite(t) ? new Date(t).toISOString() : '';
  }

  function newerIso(a, b) {
    const ta = Date.parse(a || '') || 0;
    const tb = Date.parse(b || '') || 0;
    if (ta === tb) return 0;
    return ta > tb ? 1 : -1;
  }

  function pickCustomerFields(record) {
    const fields = {
      firstName: record.firstName || '',
      lastName: record.lastName || '',
      propertyAddress: record.propertyAddress || '',
      cellPhone: record.cellPhone || '',
      homePhone: record.homePhone || '',
      email: record.email || '',
      notes: record.notes || '',
      companyName: record.companyName || '',
      contactTitle: record.contactTitle || '',
      // '' is personal (and what every older file has); only a business says so.
      customerType: record.customerType === 'business' ? 'business' : '',
      spouseName: record.spouseName || '',
      spouseCellPhone: record.spouseCellPhone || '',
      spouseHomePhone: record.spouseHomePhone || '',
      spouseEmail: record.spouseEmail || '',
      mailingSameAsProperty: !!record.mailingSameAsProperty,
      mailingAddress: record.mailingAddress || '',
      propertyAddressLat: record.propertyAddressLat == null ? null : record.propertyAddressLat,
      propertyAddressLon: record.propertyAddressLon == null ? null : record.propertyAddressLon,
      customerUpdatedAt: record.customerUpdatedAt || record.updatedAt || '',
    };
    // Initial Visit mark (Tim, Nov 11, 2026). Absent on ordinary Customer Files.
    if (record && record.status === 'visit') fields.status = 'visit';
    else fields.status = '';
    return fields;
  }

  function applyCustomerFields(record, customer) {
    if (!customer || typeof customer !== 'object') return;
    Object.keys(pickCustomerFields({})).forEach(function (key) {
      if (key === 'customerUpdatedAt') return;
      if (Object.prototype.hasOwnProperty.call(customer, key)) {
        record[key] = customer[key];
      }
    });
    // Empty string clears a former visit mark after Make Customer File syncs.
    if (Object.prototype.hasOwnProperty.call(customer, 'status')) {
      if (customer.status === 'visit') record.status = 'visit';
      else delete record.status;
    }
    if (customer.customerUpdatedAt) record.customerUpdatedAt = customer.customerUpdatedAt;
  }

  function componentRevision(record, name) {
    if (!record) return '';
    if (window.ToolboxPlanSetup) window.ToolboxPlanSetup.ensurePlanSetup(record);
    switch (name) {
      case 'customer':
        return iso(record.customerUpdatedAt || record.updatedAt);
      case 'plans':
        return iso(record.planSetup && record.planSetup.updatedAt);
      case 'distress':
        return iso(record.distress && record.distress.updatedAt);
      case 'floor':
        return iso(record.floorSurvey && record.floorSurvey.updatedAt);
      case 'diagnostics':
        return iso(record.diagnostics && record.diagnostics.updatedAt);
      case 'report': {
        const report = record.reportBuilder || record.report;
        return iso(report && report.updatedAt);
      }
      case 'repair':
        return iso(record.planOfRepair && record.planOfRepair.updatedAt);
      case 'trash':
        return iso(record.trashUpdatedAt || record.deletedAt || '');
      default:
        return '';
    }
  }

  // Contact identifiers already stored on the Customer File. City and ZIP are
  // not separate columns — they live inside propertyAddress / mailingAddress.
  const CABINET_SEARCH_FIELDS = [
    'mailingAddress',
    'companyName',
    'spouseName',
    'email',
    'spouseEmail',
    'cellPhone',
    'homePhone',
    'spouseCellPhone',
    'spouseHomePhone',
  ];

  /**
   * A stored calendar/survey date. YYYY-MM-DD is the Floor Survey date input.
   * Full ISO is accepted only when the caller already knows the field is a
   * survey date. Revision clocks are never passed in.
   */
  function storedSurveyDate(value) {
    const text = trimStr(value);
    if (!text) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      const parts = text.split('-');
      const year = Number(parts[0]);
      const month = Number(parts[1]);
      const day = Number(parts[2]);
      const utc = Date.UTC(year, month - 1, day);
      const check = new Date(utc);
      if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
        return '';
      }
      return text;
    }
    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? text : '';
  }

  function surveyDateTime(value) {
    const text = storedSurveyDate(value);
    if (!text) return null;
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (day) return Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function mostRecentSurveyDate(values) {
    let best = '';
    let bestTime = -Infinity;
    (values || []).forEach(function (value) {
      const time = surveyDateTime(value);
      if (time == null || time < bestTime) return;
      bestTime = time;
      best = storedSurveyDate(value);
    });
    return best;
  }

  function floorSurveyDates(floor) {
    const dates = [];
    if (!floor || typeof floor !== 'object') return dates;
    const root = storedSurveyDate(floor.inspectionDate);
    if (root) dates.push(root);
    const layers = floor.byCanvasId && typeof floor.byCanvasId === 'object'
      ? Object.values(floor.byCanvasId)
      : [];
    layers.forEach(function (layer) {
      const date = storedSurveyDate(layer && layer.inspectionDate);
      if (date) dates.push(date);
    });
    return dates;
  }

  /**
   * Distress capture has no survey-date field today (createdAt/updatedAt are
   * system clocks). Use a date only when an actual inspection/survey field
   * is stored on the distress component.
   */
  function distressSurveyDate(distress) {
    if (!distress || typeof distress !== 'object') return '';
    return storedSurveyDate(distress.inspectionDate) || storedSurveyDate(distress.surveyDate) || '';
  }

  /**
   * Most recent Floor Survey inspection date, else a real Distress survey
   * date. Empty when neither exists — callers fall back to Customer File
   * createdAt and must not substitute sync/checkout/updatedAt clocks.
   */
  function fieldWorkSurveyDate(record) {
    if (!record) return '';
    const floor = mostRecentSurveyDate(floorSurveyDates(record.floorSurvey));
    if (floor) return floor;
    return distressSurveyDate(record.distress);
  }

  function buildIndex(record) {
    const index = {
      id: record.id,
      createdAt: record.createdAt || '',
      updatedAt: record.updatedAt || '',
      customerUpdatedAt: componentRevision(record, 'customer'),
      plansUpdatedAt: componentRevision(record, 'plans'),
      distressUpdatedAt: componentRevision(record, 'distress'),
      floorUpdatedAt: componentRevision(record, 'floor'),
      diagnosticsUpdatedAt: componentRevision(record, 'diagnostics'),
      reportUpdatedAt: componentRevision(record, 'report'),
      repairUpdatedAt: componentRevision(record, 'repair'),
      trashUpdatedAt: componentRevision(record, 'trash'),
      deletedAt: record.deletedAt || null,
      purgeAfter: record.purgeAfter || null,
      // Lightweight Cabinet browse fields (not a full component download).
      displayName: displayNameFromRecord(record),
      propertyAddress: trimStr(record.propertyAddress),
    };
    if (record.status === 'visit') index.status = 'visit';
    const surveyDate = fieldWorkSurveyDate(record);
    if (surveyDate) index.fieldWorkDate = surveyDate;
    // Where the property is, so File Explorer's map can place the job from
    // the index alone. Captured on the Customer File already; copied only
    // when it is a real place, never a 0,0 left by an empty field.
    const place = indexPlace(record);
    if (place) {
      index.propertyAddressLat = place.lat;
      index.propertyAddressLon = place.lon;
    }
    CABINET_SEARCH_FIELDS.forEach(function (key) {
      index[key] = trimStr(record[key]);
    });
    return index;
  }

  function indexPlace(record) {
    const lat = record && record.propertyAddressLat;
    const lon = record && record.propertyAddressLon;
    if (typeof lat !== 'number' || typeof lon !== 'number') return null;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    if (lat === 0 && lon === 0) return null;
    return { lat: lat, lon: lon };
  }

  // Every media id the plans component owns: each level's plan picture, plus
  // its contour layer where Floor Survey has written one. Both must travel as
  // bytes -- a layer the Cabinet does not hold is a layer the next device
  // cannot show.
  function canvasMediaIds(canvas) {
    const ids = [];
    if (canvas && canvas.plan && canvas.plan.id) ids.push(canvas.plan.id);
    const layer = canvas && canvas.contourLayer;
    if (layer && typeof layer.id === 'string' && layer.id) ids.push(layer.id);
    return ids;
  }

  function planMediaIds(record) {
    const canvases = record && record.planSetup && Array.isArray(record.planSetup.canvases)
      ? record.planSetup.canvases
      : [];
    const ids = [];
    canvases.forEach(function (c) {
      canvasMediaIds(c).forEach(function (id) { ids.push(id); });
    });
    return ids;
  }

  function collectDistressPhotoId(ids, id) {
    if (typeof id !== 'string') return;
    if (id.indexOf('ph_') === 0 || id.indexOf('vm_') === 0 || id.indexOf('vid_') === 0) {
      ids.push(id);
    }
  }

  function thumbMediaKey(id) {
    return 'thumb:' + id;
  }

  /**
   * Tim Nov 9, 2026: Quick Capture photos + Job Walk videos live in the File
   * Cabinet, not on Check Out. Pin photos and Job Walk audio still travel.
   */
  function quickCaptureMediaIds(recordOrDistress) {
    const distress = recordOrDistress && recordOrDistress.distress
      ? recordOrDistress.distress
      : (recordOrDistress || {});
    const quick = Array.isArray(distress.quickCapture) ? distress.quickCapture : [];
    const ids = [];
    quick.forEach(function (item) { collectDistressPhotoId(ids, item && item.id); });
    return Array.from(new Set(ids));
  }

  function jobWalkVideoMediaIds(recordOrDistress) {
    const distress = recordOrDistress && recordOrDistress.distress
      ? recordOrDistress.distress
      : (recordOrDistress || {});
    const walk = distress.jobWalk && typeof distress.jobWalk === 'object' ? distress.jobWalk : null;
    const videos = walk && Array.isArray(walk.videos) ? walk.videos : [];
    const ids = [];
    videos.forEach(function (clip) { collectDistressPhotoId(ids, clip && clip.id); });
    return Array.from(new Set(ids));
  }

  /** Pin photos + Job Walk audio — required on Check Out / Sync pull. */
  function travelDistressMediaIds(recordOrDistress) {
    const distress = recordOrDistress && recordOrDistress.distress
      ? recordOrDistress.distress
      : (recordOrDistress || {});
    const pins = Array.isArray(distress.pins) ? distress.pins : [];
    const ids = [];
    pins.forEach(function (pin) {
      const photos = pin && Array.isArray(pin.photos) ? pin.photos : [];
      photos.forEach(function (id) { collectDistressPhotoId(ids, id); });
    });
    const walk = distress.jobWalk && typeof distress.jobWalk === 'object' ? distress.jobWalk : null;
    const notes = walk && Array.isArray(walk.notes) ? walk.notes : [];
    notes.forEach(function (note) { collectDistressPhotoId(ids, note && note.audioId); });
    return Array.from(new Set(ids));
  }

  /**
  /**
   * All distress-store media ids (legacy name). Prefer travel / quick / video
   * helpers for sync direction.
   */
  function distressPhotoIds(record) {
    return Array.from(new Set(
      travelDistressMediaIds(record)
        .concat(quickCaptureMediaIds(record))
        .concat(jobWalkVideoMediaIds(record))
    ));
  }

  /** Push from capturing device: travel + Quick Capture. Videos upload only on button. */
  function distressMediaIdsForPush(record) {
    return Array.from(new Set(
      travelDistressMediaIds(record)
        .concat(quickCaptureMediaIds(record))
        .concat(distressCheckpointMediaIds(record))
    ));
  }

  /** Pull / Check Out required bytes: travel + field checkpoint. */
  function distressMediaIdsForPull(payloadOrRecord) {
    return Array.from(new Set(
      travelDistressMediaIds(payloadOrRecord)
        .concat(distressCheckpointMediaIds(payloadOrRecord))
    ));
  }

  /**
   * Distress deliberate-Save field checkpoint media (ToolboxDB, not photo IDB).
   * Prefix matches Floor's fsrec_ pattern: sync collectors + permanent-delete
   * tombstones recognise it; capture never reads it as the working survey.
   */
  function isDistressCheckpointMediaId(id) {
    if (window.ToolboxDistressCheckpoint &&
        typeof window.ToolboxDistressCheckpoint.isCheckpointMediaId === 'function') {
      return window.ToolboxDistressCheckpoint.isCheckpointMediaId(id);
    }
    return typeof id === 'string' &&
      id.indexOf('dsrec_') === 0 &&
      id.indexOf('/') === -1 &&
      id.indexOf('\\') === -1 &&
      id.indexOf('..') === -1;
  }

  function distressCheckpointMediaIds(source) {
    const distress = source && source.distress && typeof source.distress === 'object'
      ? source.distress
      : (source && typeof source === 'object' ? source : null);
    const id = distress && distress.fieldCheckpointMediaId;
    return isDistressCheckpointMediaId(id) ? [id] : [];
  }

  function distressMediaIds(record) {
    return Array.from(new Set(
      distressPhotoIds(record).concat(distressCheckpointMediaIds(record))
    ));
  }

  /** Photo bytes live in Distress IDB; checkpoint JSON lives in Toolbox media. */
  function mediaKindForId(mediaId, componentName) {
    if (isDistressCheckpointMediaId(mediaId)) return 'plan';
    if (componentName === 'distress') return 'distress';
    return 'plan';
  }

  function diagnosticsFigureMediaIds(source) {
    const raw = window.ToolboxDiagnostics && typeof window.ToolboxDiagnostics.figureMediaIds === 'function'
      ? window.ToolboxDiagnostics.figureMediaIds(source)
      : [];
    return raw.filter(function (id) {
      return typeof id === 'string' &&
        id.indexOf('dxfig_') === 0 &&
        id.indexOf('/') === -1 &&
        id.indexOf('\\') === -1 &&
        id.indexOf('..') === -1;
    });
  }

  function recoveryPdfIdsFromFloor(floor) {
    // Every survey on the file: the working one and the ones kept beside it.
    const maps = [floor && floor.byCanvasId && typeof floor.byCanvasId === 'object' ? floor.byCanvasId : {}];
    (floor && Array.isArray(floor.otherSurveys) ? floor.otherSurveys : []).forEach(function (s) {
      if (s && s.byCanvasId && typeof s.byCanvasId === 'object') maps.push(s.byCanvasId);
    });
    const ids = [];
    maps.forEach(function (layers) {
    Object.keys(layers).forEach(function (key) {
      const id = layers[key] && layers[key].recoveryPdfMediaId;
      if (typeof id !== 'string' || id.indexOf('fsrec_') !== 0) return;
      if (id.indexOf('/') !== -1 || id.indexOf('\\') !== -1 || id.indexOf('..') !== -1) return;
      ids.push(id);
    });
    });
    return Array.from(new Set(ids));
  }

  /**
   * The pictures a report carries of its own.
   *
   * The cover's aerial view of the property, and anything inserted onto a
   * sheet with the picture tool. They live on the Customer File like a plan
   * or a Distress photograph, and the report that prints them holds nothing
   * but their ids -- so a Cabinet copy without the bytes is a book of empty
   * frames. Nothing listed them, so nothing uploaded them: the report
   * component was the one component whose media list was empty.
   */
  function reportMediaIds(source) {
    const doc = source && typeof source === 'object'
      ? (source.reportBuilder || source.report || source)
      : null;
    if (!doc || typeof doc !== 'object') return [];
    const ids = [];
    const push = function (id) {
      if (typeof id === 'string' && id) ids.push(id);
    };
    push(doc.coverLayout && doc.coverLayout.overviewMediaId);
    const pages = Array.isArray(doc.pages) ? doc.pages : [];
    pages.forEach(function (page) {
      const meta = page && page.meta;
      push(meta && meta.coverLayout && meta.coverLayout.overviewMediaId);
      const overlays = meta && Array.isArray(meta.overlays) ? meta.overlays : [];
      overlays.forEach(function (overlay) { push(overlay && overlay.mediaId); });
    });
    return Array.from(new Set(ids));
  }

  function isRepairMediaId(id) {
    return typeof id === 'string' &&
      (id.indexOf('porimp_') === 0 || id.indexOf('porimg_') === 0);
  }

  function collectRepairOverlayMedia(overlays, ids) {
    (overlays || []).forEach(function (ov) {
      if (!ov) return;
      if (ov.kind === 'image' && isRepairMediaId(ov.mediaId)) ids.push(ov.mediaId);
      if (ov.kind === 'group' && Array.isArray(ov.members)) {
        collectRepairOverlayMedia(ov.members, ids);
      }
    });
  }

  function repairMediaIds(record) {
    const doc = record && record.planOfRepair;
    const pages = doc && Array.isArray(doc.pages) ? doc.pages : [];
    const ids = [];
    pages.forEach(function (page) {
      const bg = page && page.background;
      if (bg && bg.kind === 'import' && isRepairMediaId(bg.mediaId)) {
        ids.push(bg.mediaId);
      }
      collectRepairOverlayMedia(page && page.overlays, ids);
    });
    return Array.from(new Set(ids));
  }

  function mediaIdsForComponent(record, name) {
    if (name === 'plans') return planMediaIds(record);
    if (name === 'distress') return distressMediaIdsForPush(record);
    if (name === 'diagnostics') return diagnosticsFigureMediaIds(record);
    if (name === 'floor') return recoveryPdfIdsFromFloor(record && record.floorSurvey);
    if (name === 'report') return reportMediaIds(record);
    if (name === 'repair') return repairMediaIds(record);
    return [];
  }

  function extractComponent(record, name) {
    if (window.ToolboxPlanSetup) window.ToolboxPlanSetup.ensurePlanSetup(record);
    switch (name) {
      case 'customer':
        return pickCustomerFields(record);
      case 'plans':
        return record.planSetup || null;
      case 'distress':
        return record.distress || null;
      case 'floor':
        return record.floorSurvey || null;
      case 'diagnostics':
        return record.diagnostics || null;
      case 'report':
        return record.reportBuilder || record.report || null;
      case 'repair':
        return record.planOfRepair || null;
      case 'trash':
        return {
          trashUpdatedAt: record.trashUpdatedAt || '',
          deletedAt: record.deletedAt || null,
          purgeAfter: record.purgeAfter || null,
        };
      default:
        return null;
    }
  }

  function applyComponent(record, name, payload) {
    if (!payload) return;
    if (window.ToolboxPlanSetup) window.ToolboxPlanSetup.ensurePlanSetup(record);
    switch (name) {
      case 'customer':
        applyCustomerFields(record, payload);
        break;
      case 'plans':
        record.planSetup = payload;
        break;
      case 'distress':
        record.distress = payload;
        break;
      case 'floor':
        record.floorSurvey = payload;
        break;
      case 'diagnostics':
        record.diagnostics = payload;
        break;
      case 'report':
        record.reportBuilder = payload;
        break;
      case 'repair':
        record.planOfRepair = payload;
        break;
      case 'trash':
        record.trashUpdatedAt = payload.trashUpdatedAt || record.trashUpdatedAt || '';
        if (payload.deletedAt) record.deletedAt = payload.deletedAt;
        else delete record.deletedAt;
        if (payload.purgeAfter) record.purgeAfter = payload.purgeAfter;
        else delete record.purgeAfter;
        break;
      default:
        break;
    }
  }

  function chooseSide(localRev, remoteRev) {
    const cmp = newerIso(localRev, remoteRev);
    if (cmp > 0) return 'push';
    if (cmp < 0) return 'pull';
    if (!localRev && remoteRev) return 'pull';
    if (localRev && !remoteRev) return 'push';
    return 'skip';
  }

  /**
   * Narrow predicate: true only when a component matches Toolbox's manufactured
   * blank/default shell (blankCustomerFile / ensurePlanSetup). Uncertain or
   * partially edited state returns false — preservation wins.
   */
  function isDefaultCustomerShellFields(fields) {
    if (!fields || typeof fields !== 'object') return true;
    if (trimStr(fields.firstName) || trimStr(fields.lastName)) return false;
    if (trimStr(fields.propertyAddress) || trimStr(fields.mailingAddress)) return false;
    if (trimStr(fields.cellPhone) || trimStr(fields.homePhone) || trimStr(fields.email)) return false;
    if (trimStr(fields.notes) || trimStr(fields.companyName) || trimStr(fields.spouseName)) return false;
    if (trimStr(fields.contactTitle)) return false;
    if (trimStr(fields.spouseCellPhone) || trimStr(fields.spouseHomePhone) || trimStr(fields.spouseEmail)) return false;
    if (fields.mailingSameAsProperty) return false;
    if (fields.propertyAddressLat != null || fields.propertyAddressLon != null) return false;
    return true;
  }

  function isDefaultPlansShellPayload(planSetup) {
    if (!planSetup || typeof planSetup !== 'object') return true;
    if (planSetup.buildingType && planSetup.buildingType !== 'residential') return false;
    const canvases = Array.isArray(planSetup.canvases) ? planSetup.canvases : [];
    if (!canvases.length) return true;
    for (let i = 0; i < canvases.length; i++) {
      const c = canvases[i];
      if (!c || typeof c !== 'object') continue;
      if (c.plan && c.plan.id) return false;
      if (Array.isArray(c.rooms) && c.rooms.length) return false;
      if (c.frontDoor && typeof c.frontDoor.x === 'number' && typeof c.frontDoor.y === 'number') return false;
    }
    return true;
  }

  function isDefaultDistressShellPayload(distress) {
    if (!distress || typeof distress !== 'object') return true;
    if (Array.isArray(distress.pins) && distress.pins.length) return false;
    if (Array.isArray(distress.drawings) && distress.drawings.length) return false;
    if (Array.isArray(distress.quickCapture) && distress.quickCapture.length) return false;
    if (distress.photoSources && typeof distress.photoSources === 'object' && Object.keys(distress.photoSources).length) return false;
    // A field checkpoint is recovery material worth keeping — not an empty shell.
    if (isDistressCheckpointMediaId(distress.fieldCheckpointMediaId)) return false;
    // Numbering advanced with no pins/drawings is unusual — do not classify as shell.
    if (typeof distress.startNum === 'number' && distress.startNum !== 1) return false;
    if (typeof distress.nextNum === 'number' && distress.nextNum !== 1) return false;
    return true;
  }

  function floorLayerHasWork(layer) {
    if (!layer || typeof layer !== 'object') return false;
    return (
      (Array.isArray(layer.points) && layer.points.length > 0) ||
      (Array.isArray(layer.boundary) && layer.boundary.length > 0) ||
      (Array.isArray(layer.areas) && layer.areas.length > 0) ||
      (Array.isArray(layer.notes) && layer.notes.length > 0) ||
      (Array.isArray(layer.transitions) && layer.transitions.length > 0) ||
      (Array.isArray(layer.exclusions) && layer.exclusions.length > 0) ||
      (layer.transitionGroupAverages && Object.keys(layer.transitionGroupAverages).length > 0) ||
      !!layer.scale ||
      !!layer.bp1Gps ||
      !!layer.planTransform
    );
  }

  function isDefaultFloorShellPayload(floor) {
    if (!floor || typeof floor !== 'object') return true;
    if (trimStr(floor.inspectionDate) || trimStr(floor.surveyNotes)) return false;
    if (Array.isArray(floor.customSurfaces) && floor.customSurfaces.length) return false;
    if (floor.lastExportedAt) return false;
    const layers = floor.byCanvasId && typeof floor.byCanvasId === 'object'
      ? Object.values(floor.byCanvasId)
      : [];
    if (layers.some(floorLayerHasWork)) return false;
    return true;
  }

  function isMeaningfulComponentPayload(payload, name) {
    if (payload == null) return false;
    switch (name) {
      case 'customer':
        return !isDefaultCustomerShellFields(payload);
      case 'plans':
        return !isDefaultPlansShellPayload(payload);
      case 'distress':
        return !isDefaultDistressShellPayload(payload);
      case 'floor':
        return !isDefaultFloorShellPayload(payload);
      default:
        return false;
    }
  }

  function isDefaultShellComponent(record, name) {
    if (!record || !SHELL_GUARD_COMPONENTS[name]) return false;
    switch (name) {
      case 'customer':
        return isDefaultCustomerShellFields(record);
      case 'plans':
        return isDefaultPlansShellPayload(record.planSetup);
      case 'distress':
        return isDefaultDistressShellPayload(record.distress);
      case 'floor':
        return isDefaultFloorShellPayload(record.floorSurvey);
      default:
        return false;
    }
  }

  function mediaIdsFromPayload(payload, name) {
    if (!payload || typeof payload !== 'object') return [];
    if (name === 'plans') {
      const canvases = Array.isArray(payload.canvases) ? payload.canvases : [];
      const ids = [];
      canvases.forEach(function (c) {
        canvasMediaIds(c).forEach(function (id) { ids.push(id); });
      });
      return ids;
    }
    if (name === 'distress') {
      // Check Out / Sync pull: travel media + field checkpoint.
      // Quick Capture and videos stay in the Cabinet (Tim, Nov 9, 2026).
      return distressMediaIdsForPull(payload);
    }
    if (name === 'diagnostics') return diagnosticsFigureMediaIds(payload);
    if (name === 'floor') return recoveryPdfIdsFromFloor(payload);
    if (name === 'report') return reportMediaIds(payload);
    if (name === 'repair') {
      const pages = Array.isArray(payload.pages) ? payload.pages : [];
      const ids = [];
      pages.forEach(function (page) {
        const bg = page && page.background;
        if (bg && bg.kind === 'import' && isRepairMediaId(bg.mediaId)) {
          ids.push(bg.mediaId);
        }
        collectRepairOverlayMedia(page && page.overlays, ids);
      });
      return Array.from(new Set(ids));
    }
    return [];
  }

  function stampComponentRevision(record, name, revision) {
    const rev = iso(revision) || REMOTE_PULL_EPOCH;
    switch (name) {
      case 'customer':
        record.customerUpdatedAt = rev;
        break;
      case 'plans':
        if (!record.planSetup || typeof record.planSetup !== 'object') record.planSetup = {};
        record.planSetup.updatedAt = rev;
        break;
      case 'distress':
        if (!record.distress || typeof record.distress !== 'object') record.distress = {};
        record.distress.updatedAt = rev;
        break;
      case 'floor':
        if (!record.floorSurvey || typeof record.floorSurvey !== 'object') record.floorSurvey = {};
        record.floorSurvey.updatedAt = rev;
        break;
      default:
        break;
    }
  }

  function dataUrlToBytes(value) {
    if (typeof value !== 'string') return null;
    const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(value);
    if (!match) return null;
    const mime = match[1] || 'application/octet-stream';
    const isBase64 = !!match[2];
    const data = match[3] || '';
    let binary;
    if (isBase64) {
      binary = atob(data);
    } else {
      binary = decodeURIComponent(data);
    }
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return { bytes: bytes, contentType: mime, dataUrl: value };
  }

  function bytesToDataUrl(buffer, contentType) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return 'data:' + (contentType || 'application/octet-stream') + ';base64,' + btoa(binary);
  }

  async function openDistressPhotosDb() {
    return new Promise(function (resolve, reject) {
      const request = indexedDB.open('pgg_photos_v1', 1);
      request.onupgradeneeded = function () {
        if (!request.result.objectStoreNames.contains('photos')) {
          request.result.createObjectStore('photos');
        }
      };
      request.onerror = function () { reject(request.error); };
      request.onsuccess = function () { resolve(request.result); };
    });
  }

  async function getDistressPhoto(id) {
    const db = await openDistressPhotosDb();
    let value;
    try {
      value = await new Promise(function (resolve, reject) {
        const tx = db.transaction('photos', 'readonly');
        const req = tx.objectStore('photos').get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    } finally {
      db.close();
    }
    // Job Walk videos stay as Blobs (Tim Nov 9, 2026) — do not inflate to data URLs.
    if (value && typeof value !== 'string' && typeof Blob === 'function' && value instanceof Blob) {
      if (typeof id === 'string' && id.indexOf('vid_') === 0) return value;
      // Early TLS Job Walk builds stored photo/audio Blobs. Convert once so Sync
      // and viewers that require data URLs keep working for those devices.
      try {
        let dataUrl = null;
        if (typeof FileReader === 'function') {
          dataUrl = await blobToDataUrl(value);
        } else if (typeof value.arrayBuffer === 'function') {
          const buf = await value.arrayBuffer();
          dataUrl = bytesToDataUrl(new Uint8Array(buf), value.type || 'application/octet-stream');
        }
        if (typeof dataUrl === 'string' && dataUrl.indexOf('data:') === 0) {
          await putDistressPhoto(id, dataUrl);
          return dataUrl;
        }
      } catch (_) { /* leave the Blob; ensureRemoteMedia will still refuse it */ }
    }
    return value;
  }

  async function putDistressPhoto(id, value) {
    const db = await openDistressPhotosDb();
    try {
      await new Promise(function (resolve, reject) {
        const tx = db.transaction('photos', 'readwrite');
        tx.objectStore('photos').put(value, id);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    } finally {
      db.close();
    }
  }

  async function getLocalMedia(id, kind) {
    if (kind === 'distress') return getDistressPhoto(id);
    return window.ToolboxDB.getMedia(id);
  }

  async function putLocalMedia(id, value, kind) {
    if (kind === 'distress') return putDistressPhoto(id, value);
    return window.ToolboxDB.putMedia(id, value);
  }

  class SyncError extends Error {
    constructor(code, message) {
      super(message);
      this.name = 'SyncError';
      this.code = code;
    }
  }

  function looksLikeAccessChallenge(response) {
    if (!response) return true;
    if (response.type === 'opaqueredirect') return true;
    if (response.status === 401 || response.status === 403) return true;
    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location') || '';
      return /cloudflareaccess\.com|cdn-cgi\/access\/login/i.test(loc);
    }
    return false;
  }

  function needsSameTabAccessLogin() {
    try {
      if (window.navigator && window.navigator.standalone === true) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
    } catch (_) {}
    return /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  }

  function accessLoginUrl() {
    const base = syncApiBase();
    // Do NOT use /cdn-cgi/access/login on the Worker host — that path 404s blank.
    // Hit a protected page instead; Access intercepts, then returns here after sign-in.
    return base + '/auth-done';
  }

  function ensureAccessSession() {
    return new Promise(function (resolve, reject) {
      const loginUrl = accessLoginUrl();
      try { sessionStorage.setItem('toolboxPendingSync', '1'); } catch (_) {}

      // iPhone Safari + home-screen PWA: popups use a different cookie jar.
      // Full-page Access sign-in keeps session and Sync Now in one jar.
      if (needsSameTabAccessLogin()) {
        window.location.assign(loginUrl);
        return;
      }

      let popup = null;
      try {
        popup = window.open(loginUrl, 'toolbox-sync-access', 'width=520,height=720');
      } catch (_) {
        popup = null;
      }
      if (!popup) {
        window.location.assign(loginUrl);
        return;
      }
      const started = Date.now();
      const timer = setInterval(function () {
        if (popup.closed) {
          clearInterval(timer);
          resolve();
          return;
        }
        if (Date.now() - started > 180000) {
          clearInterval(timer);
          try { popup.close(); } catch (_) {}
          reject(new SyncError('auth', 'Sign in timed out.'));
        }
      }, 700);
    });
  }

  async function apiFetch(path, options) {
    const base = syncApiBase();
    if (!base) {
      throw new SyncError('config', 'Sync is not configured yet.');
    }
    if (offlineByInterface()) {
      throw new SyncError('offline', 'Offline — Sync Now needs a network connection.');
    }
    const opts = options || {};
    const headers = Object.assign({}, opts.headers || {});
    if (!headers['x-toolbox-device-id'] && !headers['X-Toolbox-Device-Id']) {
      headers['x-toolbox-device-id'] = getDeviceId();
    }
    const attempt = async function () {
      return fetchWithTimeout(base + path, Object.assign({}, opts, {
        headers: headers,
        credentials: 'include',
        redirect: 'manual',
      }), opts.timeoutMs);
    };

    let response;
    try {
      response = await attempt();
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new SyncError('offline', 'No answer from the network. Working offline.');
      }
      throw new SyncError('network', 'Network error during sync.');
    }

    if (looksLikeAccessChallenge(response)) {
      if (opts.skipAccessPrompt) {
        throw new SyncError('auth', 'Sign in required to sync.');
      }
      await ensureAccessSession();
      try {
        response = await attempt();
      } catch (err) {
        throw new SyncError('network', 'Network error during sync.');
      }
      if (looksLikeAccessChallenge(response)) {
        throw new SyncError('auth', 'Sign in required to sync.');
      }
    }

    // Follow same-origin redirects only after Access has allowed the request.
    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location');
      if (loc) {
        try {
          response = await fetchWithTimeout(new URL(loc, base).toString(), {
            method: opts.method || 'GET',
            headers: headers,
            body: opts.body,
            credentials: 'include',
            redirect: 'follow',
          });
        } catch (err) {
          throw new SyncError('network', 'Network error during sync.');
        }
      }
    }

    if (response.status === 401 || response.status === 403) {
      if (opts.allowForbidden) return response;
      let detail = '';
      try { detail = await response.clone().text(); } catch (_) {}
      if (response.status === 403 && /checked out/i.test(detail)) {
        throw new SyncError('checkout', detail || 'Customer File is checked out elsewhere.');
      }
      throw new SyncError('auth', 'Sign in required to sync.');
    }
    if (opts.allow404 && response.status === 404) {
      return response;
    }
    if (opts.allowConflict && response.status === 409) {
      return response;
    }
    if (!response.ok) {
      let detail = '';
      try { detail = await response.text(); } catch (_) {}
      throw new SyncError('sync', detail || ('Sync failed (' + response.status + ').'));
    }
    return response;
  }

  async function fetchAccessIdentity(options) {
    const response = await apiFetch('/me', options || {});
    const data = await response.json();
    return {
      email: normalizeEmail(data && data.email),
      sub: data && typeof data.sub === 'string' ? data.sub : '',
    };
  }

  async function probeAccessSession() {
    const response = await apiFetch('/health', { skipAccessPrompt: true, method: 'GET' }).catch(function (err) {
      if (err && err.code === 'auth') return null;
      throw err;
    });
    if (!response) return false;
    try {
      const data = await response.json();
      return !!(data && data.ok);
    } catch (_) {
      return false;
    }
  }

  async function listRemoteCabinet(options) {
    const response = await apiFetch('/files', options || {});
    const data = await response.json();
    return {
      files: Array.isArray(data.files) ? data.files : [],
      purged: Array.isArray(data.purged) ? data.purged : [],
    };
  }

  async function listRemoteIndexes() {
    const cabinet = await listRemoteCabinet();
    return cabinet.files;
  }

  async function getRemoteIndex(id) {
    const response = await apiFetch('/files/' + encodeURIComponent(id) + '/index', { allow404: true });
    if (response.status === 404) return null;
    return response.json();
  }

  async function putRemoteIndex(index) {
    await apiFetch('/files/' + encodeURIComponent(index.id) + '/index', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(index),
    });
  }

  /**
   * Explicit permanent delete. The Worker writes the purge tombstone, deletes
   * referenced media bytes, then removes cf/{id}/*. It refuses an active checkout.
   * Soft Trash / ordinary Sync / Check In / Send must never call this.
   */
  async function deleteRemoteCustomerFile(id) {
    if (!id) return;
    await apiFetch('/files/' + encodeURIComponent(id), {
      method: 'DELETE',
      allow404: true,
    });
  }

  async function acquireRemoteCheckout(id, options) {
    const deviceId = getDeviceId();
    const takeOver = !!(options && options.takeOver);
    const route = takeOver ? '/checkout/takeover' : '/checkout';
    const response = await apiFetch('/files/' + encodeURIComponent(id) + route, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-toolbox-device-id': deviceId,
      },
      body: JSON.stringify({ deviceId: deviceId }),
      allowConflict: true,
    });
    let data = null;
    try { data = await response.json(); } catch (_) { data = null; }
    if (response.status === 409) {
      const err = new SyncError('checkout', (data && data.message) || 'Customer File is checked out elsewhere.');
      err.checkout = data && data.checkout ? data.checkout : null;
      throw err;
    }
    if (!response.ok) {
      throw new SyncError('sync', (data && data.message) ||
        ((takeOver ? 'Take Over failed (' : 'Check Out failed (') + response.status + ').'));
    }
    clearForeignLock(id);
    return data;
  }

  async function releaseRemoteCheckout(id) {
    const deviceId = getDeviceId();
    const response = await apiFetch('/files/' + encodeURIComponent(id) + '/checkout/release', {
      method: 'POST',
      headers: { 'x-toolbox-device-id': deviceId },
      allowForbidden: true,
      allowConflict: true,
    });
    let data = null;
    try { data = await response.json(); } catch (_) { data = null; }
    if (!response.ok) {
      throw new SyncError(
        response.status === 403 ? 'checkout' : 'sync',
        (data && data.message) || ('Could not release checkout (' + response.status + ').'),
      );
    }
    return data;
  }

  /**
   * Explicit Check Out + materialize one cloud Customer File locally.
   * Acquire first; on materialization failure release the lease (same user+device).
   * Durable local marker checkedOutFromCabinet survives restart/offline so the
   * Customer Files ⋯ menu can offer Check In without a live Cabinet lookup.
   */
  async function checkOutCustomerFile(id, options) {
    if (!id) throw new SyncError('sync', 'Customer File id required.');
    const takeOver = !!(options && options.takeOver);
    const existingLocal = await window.ToolboxDB.getCustomerFile(id);
    if (existingLocal && !existingLocal.deletedAt) {
      // Already local: take the lease, then bring the copy current.
      //
      // This branch used to hand back whatever was on the device without
      // fetching anything -- "acquire ownership, but do not re-shell" -- and
      // re-shelling is indeed the wrong thing, but doing nothing is worse.
      // Tim set a job up on his phone, synced it, worked the survey on his
      // iPad, checked that in, and then checked out on the phone: he was
      // handed yesterday's copy with the plans and none of the readings,
      // and only a manual Sync afterwards brought them down. "I checked out
      // an empty copy and syncing them gave me my numbers, which also is not
      // a good thing."
      //
      // The reconcile is the ordinary component exchange, not a forced pull,
      // so local work that is newer than the Cabinet's is pushed rather than
      // overwritten. Check Out is an online operation by definition -- the
      // lease was just acquired over the network -- so there is no offline
      // case to protect here.
      const acquired = await acquireRemoteCheckout(id, { takeOver: takeOver });
      let current = existingLocal;
      let leftBehind = [];
      try {
        const remoteIndex = (acquired && acquired.index) || await getRemoteIndex(id);
        if (remoteIndex) {
          const exchanged = await syncOneRecord(existingLocal, remoteIndex);
          leftBehind = (exchanged && exchanged.missingMedia) || [];
          current = (await window.ToolboxDB.getCustomerFile(id)) || existingLocal;
        }
      } catch (err) {
        // The lease is held and the local copy is untouched; say so rather
        // than leaving the investigator believing this copy is current.
        try { await releaseRemoteCheckout(id); } catch (_) {}
        throw new SyncError(
          (err && err.code) || 'sync',
          'Checked out, but this copy could not be brought up to date. ' +
          'The lease was released so nothing is held on a stale copy.'
        );
      }
      const marked = await ensureCheckedOutFromCabinetMarker(current);
      return {
        ok: true,
        id: id,
        alreadyLocal: true,
        idempotent: !!(acquired && acquired.idempotent),
        checkout: acquired && acquired.checkout,
        record: marked,
        missingMedia: leftBehind,
        tookOver: takeOver,
      };
    }

    const acquired = await acquireRemoteCheckout(id, { takeOver: takeOver });
    const remote = (acquired && acquired.index) || await getRemoteIndex(id);
    if (!remote) {
      try { await releaseRemoteCheckout(id); } catch (_) {}
      throw new SyncError('sync', 'Checked out Customer File index missing.');
    }

    try {
      const shell = shellForRemotePull(id, remote);
      const synced = await syncOneRecord(shell, remote, {
        materializeOnly: true,
      });
      let saved = await window.ToolboxDB.getCustomerFile(id);
      if (!saved) {
        throw new SyncError('sync', 'Check Out materialization did not persist locally.');
      }
      // Required media integrity: plans/distress media must be present when referenced.
      const planIds = planMediaIds(saved);
      for (let i = 0; i < planIds.length; i++) {
        const media = await getLocalMedia(planIds[i], 'plan');
        if (media == null || media === '') {
          throw new SyncError('incomplete', 'Required plan media missing after Check Out.');
        }
      }
      const photoIds = distressMediaIdsForPull(saved);
      for (let i = 0; i < photoIds.length; i++) {
        const media = await getLocalMedia(photoIds[i], 'distress');
        if (media == null || media === '') {
          throw new SyncError('incomplete', 'Required Distress media missing after Check Out.');
        }
      }
      // Quick Capture: thumbnails only — full bytes stay in the Cabinet.
      await materializeQuickCaptureThumbs(saved);
      saved = await ensureCheckedOutFromCabinetMarker(saved);
      return {
        ok: true,
        id: id,
        alreadyLocal: false,
        idempotent: !!(acquired && acquired.idempotent),
        checkout: acquired && acquired.checkout,
        record: saved,
        missingMedia: (synced && synced.missingMedia) || [],
        tookOver: takeOver,
        sync: synced,
      };
    } catch (err) {
      // Do not leave an invisible ownership lease after failed materialization.
      try { await releaseRemoteCheckout(id); } catch (_) {}
      throw err;
    }
  }

  function isCheckedOutFromCabinet(record) {
    return !!(record && record.checkedOutFromCabinet === true);
  }

  async function ensureCheckedOutFromCabinetMarker(record) {
    if (!record || !record.id) return record;
    // Taking the lease clears any "someone else has this" mark on this
    // device's copy: the someone else is now us.
    const stale = !!record.heldByOtherDevice;
    if (record.checkedOutFromCabinet === true && !stale) return record;
    record.checkedOutFromCabinet = true;
    if (stale) {
      delete record.heldByOtherDevice;
      clearForeignLock(record.id);
    }
    await saveWithoutLockCheck(record);
    return record;
  }

  /**
   * After Sync write-back / first upload: confirm the Cabinet still holds this
   * Customer File index and required media. Fail closed — keep local.
   */
  /**
   * Is every one of these in the Cabinet? Asked of all of them at once.
   *
   * This was a loop that waited for each answer before asking the next
   * question: on a job with two hundred photographs, two hundred round trips
   * end to end with nothing else happening, which is most of the time Check
   * In spent "doing nothing". The question and the answer are unchanged, and
   * it still fails closed -- the first one missing stops the whole check.
   */
  async function verifyMediaPresent(ids, label, failure) {
    const list = (Array.isArray(ids) ? ids : []).filter(Boolean);
    if (!list.length) return;
    emitProgress({ stage: 'check', component: 'verify', label: label, done: 0, total: list.length });
    let missing = '';
    const checkOne = async function (mediaId) {
      if (missing) return;
      if (!(await remoteMediaExists(mediaId))) missing = mediaId;
    };
    checkOne.onDone = function (done, total) {
      emitProgress({ stage: 'check', component: 'verify', label: label, done: done, total: total });
    };
    await runWithLimit(list, CHECKS_AT_ONCE, checkOne);
    if (missing) throw new SyncError('incomplete', failure);
  }

  /**
   * The same question, asked about a picture the job can travel without.
   *
   * A report picture this device still holds and the Cabinet does not is a
   * failed upload, and Check In clears this device's copy afterwards -- so
   * that one stops Check In exactly as it did before, because there is
   * something real left to lose. A report picture that is in neither place
   * is already gone, and refusing to file the job will not bring it back;
   * refusing only strands the job on one device, which is the failure this
   * is here to prevent. That one is named, and the job goes.
   */
  async function verifyMediaOrSayWhatIsGone(ids, label, what, notes) {
    const list = (Array.isArray(ids) ? ids : []).filter(Boolean);
    if (!list.length) return;
    emitProgress({ stage: 'check', component: 'verify', label: label, done: 0, total: list.length });
    const gone = [];
    let heldHereOnly = '';
    const checkOne = async function (mediaId) {
      if (heldHereOnly) return;
      if (await remoteMediaExists(mediaId)) return;
      const local = await getLocalMedia(mediaId, 'plan');
      if (local != null && local !== '') {
        heldHereOnly = mediaId;
        return;
      }
      gone.push(mediaId);
    };
    checkOne.onDone = function (done, total) {
      emitProgress({ stage: 'check', component: 'verify', label: label, done: done, total: total });
    };
    await runWithLimit(list, CHECKS_AT_ONCE, checkOne);
    if (heldHereOnly) {
      throw new SyncError('incomplete',
        'Cabinet verification failed: a ' + what + ' on this device did not reach the Cabinet.');
    }
    if (Array.isArray(notes)) {
      gone.forEach(function (mediaId) { notes.push({ label: what, mediaId: mediaId }); });
    }
  }

  async function verifyRemoteCabinetCopy(record, notes) {
    if (!record || !record.id) {
      throw new SyncError('incomplete', 'Cannot verify Cabinet copy without a Customer File.');
    }
    const remote = await getRemoteIndex(record.id);
    if (!remote || remote.id !== record.id) {
      throw new SyncError('incomplete', 'Cabinet verification failed: remote index missing.');
    }
    await verifyMediaPresent(planMediaIds(record), 'Checking plans',
      'Cabinet verification failed: plan media missing remotely.');
    // Travel media + Quick Capture that this device still holds must be in the
    // Cabinet. Videos are verified only when already marked uploaded.
    await verifyMediaPresent(travelDistressMediaIds(record), 'Checking Distress photographs',
      'Cabinet verification failed: Distress media missing remotely.');
    await verifyMediaPresent(quickCaptureMediaIds(record), 'Checking Quick Capture photographs',
      'Cabinet verification failed: Quick Capture media missing remotely.');
    const uploadedVideos = (function () {
      const walk = record.distress && record.distress.jobWalk;
      const videos = walk && Array.isArray(walk.videos) ? walk.videos : [];
      return videos.filter(function (clip) {
        return clip && clip.id && clip.cabinetUploadedAt;
      }).map(function (clip) { return clip.id; });
    })();
    await verifyMediaPresent(uploadedVideos, 'Checking Job Walk videos',
      'Cabinet verification failed: uploaded Job Walk video missing remotely.');
    await verifyMediaPresent(distressCheckpointMediaIds(record), 'Checking Distress field checkpoint',
      'Cabinet verification failed: Distress field checkpoint missing remotely.');
    await verifyMediaPresent(recoveryPdfIdsFromFloor(record.floorSurvey),
      'Checking Floor Survey recovery',
      'Cabinet verification failed: Floor Survey recovery PDF missing remotely.');
    await verifyMediaOrSayWhatIsGone(diagnosticsFigureMediaIds(record),
      'Checking Diagnostics figures', 'Diagnostics figure', notes);
    // Check In clears the working copy off this device, so the report's own
    // pictures are checked with everything else first. A cover photo this
    // device still holds that did not reach the Cabinet keeps the job here.
    // One that exists in neither place is already gone and does not.
    await verifyMediaOrSayWhatIsGone(reportMediaIds(record),
      'Checking report pictures', 'report picture', notes);
    return remote;
  }

  async function removeLocalWorkingCopyOnly(record) {
    if (!record || !record.id) return;
    if (!window.ToolboxDB || typeof window.ToolboxDB.removeLocalWorkingCopy !== 'function') {
      throw new SyncError('sync', 'Local-only removal is unavailable.');
    }
    // Intentionally does NOT call deleteRemoteCustomerFile / removeCloudCopies.
    await window.ToolboxDB.removeLocalWorkingCopy([record]);
  }

  async function releaseCheckoutAndVerify(id) {
    const released = await releaseRemoteCheckout(id);
    const afterRelease = await getRemoteIndex(id);
    if (!afterRelease) {
      throw new SyncError('incomplete', 'Verification failed: Cabinet index missing after lease release.');
    }
    if (hasActiveCheckoutLease(afterRelease)) {
      throw new SyncError('incomplete', 'Verification failed: checkout lease still present.');
    }
    return { released: released, remote: afterRelease };
  }

  /**
   * Check In: put the work in the File Cabinet, give up the lease, clear this
   * device.
   *
   * There were two of these. Send to File Cabinet handled a file that had
   * never been checked out, Check In handled one that had, and each refused
   * the other's case -- so a file that was checked out was offered a Send
   * button that could only say "use Check In", and Tim went round in circles
   * on a real job: "I'm lost. I don't know exactly where I'm at."
   *
   * Tim settled both halves of it. First the rule: "Send the file should
   * release everything so that someone else can work on it, period,
   * regardless of where it was taken." Then the shape: "the only options we
   * need are to check it out and to check it in. Period." Which leaves one
   * action covering every local file:
   *
   *  - nothing in the Cabinet yet: upload it, then release the lease that
   *    upload takes, so it is not filed and held at the same time;
   *  - our own lease: write back, verify, release;
   *  - no lease on a copy that is already there: write back, verify;
   *  - somebody else's lease: refuse, and change nothing here.
   *
   * Nothing is released and nothing is removed from this device until the
   * Cabinet copy has been verified complete.
   */
  /**
   * Job Walk videos this device holds that the Cabinet does not have. Videos
   * upload only on the Job Walk button (Tim, Nov 9, 2026), and Check In clears
   * this device's copy afterwards -- so a video never uploaded would be deleted
   * with nothing anywhere to bring it back.
   */
  async function jobWalkVideosOnlyOnThisDevice(record) {
    const walk = record && record.distress && record.distress.jobWalk;
    const videos = walk && Array.isArray(walk.videos) ? walk.videos : [];
    const stranded = [];
    for (let i = 0; i < videos.length; i++) {
      const clip = videos[i];
      if (!clip || typeof clip.id !== 'string' || clip.cabinetUploadedAt) continue;
      const local = await getLocalMedia(clip.id, 'distress');
      if (local != null && local !== '') stranded.push(clip.id);
    }
    return stranded;
  }

  async function checkInCustomerFile(id) {
    if (!id) throw new SyncError('sync', 'Customer File id required.');
    const record = await window.ToolboxDB.getCustomerFile(id);
    if (!record || record.deletedAt) {
      throw new SyncError('sync', 'Customer File is not available on this device.');
    }
    const strandedVideos = await jobWalkVideosOnlyOnThisDevice(record);
    if (strandedVideos.length) {
      throw new SyncError('incomplete',
        (strandedVideos.length === 1
          ? '1 Job Walk video has'
          : strandedVideos.length + ' Job Walk videos have') +
        ' not been uploaded to the File Cabinet, and Check In removes this device\'s copy. ' +
        'Upload the video in Job Walk, then Check In again. Nothing on this device has been changed.');
    }
    if (record.cabinetTrashRequestedAt) {
      throw new SyncError('sync', 'This Customer File is waiting to move to File Cabinet Trash.');
    }
    if (window.ToolboxPlanSetup) window.ToolboxPlanSetup.ensurePlanSetup(record);

    let remote = await getRemoteIndex(id);

    // Somebody else is working on it. Say so and leave this device alone.
    if (remote && hasActiveCheckoutLease(remote)) {
      let identity = null;
      try {
        identity = await fetchAccessIdentity();
      } catch (_) {
        identity = null;
      }
      const deviceId = getDeviceId();
      if (!identity) {
        throw new SyncError('checkout',
          'Toolbox could not confirm your sign-in, so it will not write over the Cabinet copy. ' +
          'Reconnect and try Check In again. Nothing on this device has been changed.');
      }
      if (!checkoutOwnerMatches(remote.checkout, identity.email, deviceId)) {
        const err = new SyncError('checkout',
          'Another device holds the Check Out for this Customer File. Check it in from that ' +
          'device, or Check Out again here first. Nothing on this device has been changed.');
        err.checkout = remote.checkout;
        throw err;
      }
    }

    const firstUpload = !remote;
    const synced = await syncOneRecord(record, remote);
    if (synced && synced.checkoutBlocked) {
      throw new SyncError('checkout', synced.checkoutBlockedReason === 'identity'
        ? 'Toolbox could not confirm your sign-in, so it will not write over the Cabinet copy. Reconnect and try Check In again. Nothing on this device has been changed.'
        : 'Another device holds the Check Out for this Customer File. Check it in from that device, or Check Out again here first. Nothing on this device has been changed.');
    }

    // Proof before anything is given up or thrown away.
    const leftBehind = [];
    remote = await verifyRemoteCabinetCopy(record, leftBehind);

    // Putting work into the Cabinet takes the lease on it, so a first upload
    // arrives holding one. Filed means available, so it goes back.
    let released = null;
    if (hasActiveCheckoutLease(remote)) {
      const releaseResult = await releaseCheckoutAndVerify(id);
      released = releaseResult.released;
      remote = releaseResult.remote;
    }

    await removeLocalWorkingCopyOnly(record);
    const stillLocal = await window.ToolboxDB.getCustomerFile(id);
    if (stillLocal) {
      throw new SyncError('sync', 'Check In verified remotely, but local working copy could not be cleared.');
    }

    return {
      ok: true,
      id: id,
      action: 'check-in',
      path: firstUpload ? 'first-upload' : 'reconcile-existing',
      remote: remote,
      released: released,
      sync: synced,
      missingMedia: ((synced && synced.missingMedia) || []).concat(leftBehind),
    };
  }

  /**
   * The old name for the same thing, kept so nothing that still calls it
   * breaks. There is one action now, and it is Check In.
   */
  async function sendToFileCabinet(id) {
    return checkInCustomerFile(id);
  }

  /**
   * Lightweight Cabinet browse: remote indexes + local presence, no materialize.
   */
  async function browseCabinet(options) {
    const fetchOptions = options || {};
    const deviceId = getDeviceId();
    let identity = null;
    try {
      identity = await fetchAccessIdentity(fetchOptions);
    } catch (_) {
      identity = null;
    }
    const cabinet = await listRemoteCabinet(fetchOptions);
    const localRecords = await window.ToolboxDB.getAllCustomerFiles();
    const localById = {};
    (localRecords || []).forEach(function (record) {
      if (record && record.id) localById[record.id] = record;
    });

    const entries = (cabinet.files || []).map(function (index) {
      const local = localById[index.id] || null;
      const checkout = index.checkout || null;
      const ownedHere = !!(identity && checkout &&
        checkoutOwnerMatches(checkout, identity.email, deviceId));
      let presence = 'cloud-only';
      if (local && !local.deletedAt) presence = 'local';
      else if (local && local.deletedAt) presence = 'local-trash';

      let availability = 'available';
      if (checkout && trimStr(checkout.deviceId) && normalizeEmail(checkout.email)) {
        availability = ownedHere ? 'checked-out-here' : 'checked-out-elsewhere';
      }

      const entry = {
        id: index.id,
        displayName: trimStr(index.displayName) || (local ? displayNameFromRecord(local) : 'Customer File'),
        propertyAddress: trimStr(index.propertyAddress) || (local ? trimStr(local.propertyAddress) : ''),
        deletedAt: index.deletedAt || null,
        purgeAfter: index.purgeAfter || null,
        createdAt: trimStr(index.createdAt) || (local ? trimStr(local.createdAt) : ''),
        // Survey date only. createdAt is the display fallback, never updatedAt
        // or checkout.checkedOutAt.
        fieldWorkDate: (local && !local.deletedAt)
          ? (fieldWorkSurveyDate(local) || '')
          : trimStr(index.fieldWorkDate),
        checkout: checkout,
        presence: presence,
        availability: availability,
        local: !!local,
        status: (local && local.status === 'visit')
          ? 'visit'
          : (index.status === 'visit' ? 'visit' : ''),
      };
      CABINET_SEARCH_FIELDS.forEach(function (key) {
        const fromIndex = trimStr(index[key]);
        const fromLocal = local ? trimStr(local[key]) : '';
        if (fromIndex && fromLocal && fromIndex.toLowerCase() !== fromLocal.toLowerCase()) {
          entry[key] = fromIndex + '\n' + fromLocal;
        } else {
          entry[key] = fromIndex || fromLocal;
        }
      });
      const localName = local ? displayNameFromRecord(local) : '';
      const localAddress = local ? trimStr(local.propertyAddress) : '';
      if (localName && localName.toLowerCase() !== entry.displayName.toLowerCase()) {
        entry.displayNameSearch = entry.displayName + '\n' + localName;
      }
      if (localAddress && localAddress.toLowerCase() !== entry.propertyAddress.toLowerCase()) {
        entry.propertyAddressSearch = entry.propertyAddress + '\n' + localAddress;
      }
      return entry;
    });

    return {
      ok: true,
      deviceId: deviceId,
      identity: identity,
      entries: entries,
      purged: cabinet.purged || [],
    };
  }

  async function getRemoteComponent(id, name) {
    const response = await apiFetch(
      '/files/' + encodeURIComponent(id) + '/components/' + encodeURIComponent(name),
      { allow404: true },
    );
    if (response.status === 404) return null;
    return response.json();
  }

  async function putRemoteComponent(id, name, payload) {
    await apiFetch('/files/' + encodeURIComponent(id) + '/components/' + encodeURIComponent(name), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload == null ? null : payload),
    });
  }

  async function remoteMediaExists(mediaId) {
    const response = await apiFetch('/media/' + encodeURIComponent(mediaId) + '/exists');
    const data = await response.json();
    return !!data.exists;
  }

  /**
   * The same saving on the way up.
   *
   * dataUrlToBytes decodes the photograph into a string and then copies it
   * byte by byte into an array -- the same several-times-over cost as the
   * download had, paid on a phone after a day of shooting. The browser can
   * decode a data URL into a Blob in its own code, so it does.
   */
  async function dataUrlToBlob(dataUrl) {
    if (typeof fetch !== 'function' || typeof Blob !== 'function') return null;
    try {
      const response = await fetch(dataUrl);
      const blob = await response.blob();
      return blob && blob.size ? blob : null;
    } catch (_) {
      return null;
    }
  }

  async function putRemoteMedia(mediaId, value) {
    // Prefer streaming a Blob (Job Walk video) over a data URL.
    if (typeof Blob === 'function' && value instanceof Blob) {
      await apiFetch('/media/' + encodeURIComponent(mediaId), {
        method: 'PUT',
        headers: {
          'content-type': value.type || 'application/octet-stream',
          'x-toolbox-encoding': 'raw',
        },
        body: value,
      });
      return;
    }
    const dataUrl = value;
    const head = typeof dataUrl === 'string'
      ? /^data:([^;,]+)?(;base64)?,/.exec(dataUrl) : null;
    const blob = head ? await dataUrlToBlob(dataUrl) : null;
    const body = blob || (function () {
      const packed = dataUrlToBytes(dataUrl);
      if (!packed) throw new SyncError('sync', 'Unsupported media format for ' + mediaId);
      return packed;
    })();
    const contentType = blob
      ? (blob.type || (head && head[1]) || 'application/octet-stream')
      : body.contentType;
    await apiFetch('/media/' + encodeURIComponent(mediaId), {
      method: 'PUT',
      headers: {
        'content-type': contentType,
        'x-toolbox-encoding': 'raw',
      },
      body: blob || body.bytes,
    });
  }

  /**
   * Turn a response into a data URL without building the photograph twice in
   * script memory.
   *
   * The hand-written conversion below it reads the whole photograph into an
   * array, builds a second copy of it as a string -- two bytes of memory for
   * every byte of photograph, assembled in pieces -- and then base64s that
   * into a third copy a third larger again. A 4 MB photograph costs something
   * like 25 MB while it is being converted, and a Customer File with a couple
   * of hundred Quick Captures put Tim's desktop browser on the floor: "Aw,
   * Snap! Out of Memory."
   *
   * The browser can do the same job in its own code, from a Blob it already
   * holds, without any of those copies. That is all this does.
   */
  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(reader.error || new Error('media read failed')); };
      reader.readAsDataURL(blob);
    });
  }

  async function getRemoteMediaDataUrl(mediaId) {
    const response = await apiFetch('/media/' + encodeURIComponent(mediaId));
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    if (typeof FileReader === 'function' && typeof response.blob === 'function') {
      const blob = await response.blob();
      // The stored type wins when the response did not carry one, so a
      // photograph does not come back as a nameless stream of bytes.
      const typed = blob.type ? blob : new Blob([blob], { type: contentType });
      return blobToDataUrl(typed);
    }
    const buffer = await response.arrayBuffer();
    return bytesToDataUrl(buffer, contentType);
  }

  async function ensureRemoteMedia(mediaId, kind) {
    if (await remoteMediaExists(mediaId)) return;
    const local = await getLocalMedia(mediaId, kind);
    if (local == null) {
      throw new SyncError('sync', 'Missing local media required for sync: ' + mediaId);
    }
    if (typeof Blob === 'function' && local instanceof Blob) {
      await putRemoteMedia(mediaId, local);
      return;
    }
    const asDataUrl = typeof local === 'string' ? local : null;
    if (!asDataUrl) {
      throw new SyncError('sync', 'Media is not in a transferable form: ' + mediaId);
    }
    await putRemoteMedia(mediaId, asDataUrl);
  }

  async function getRemoteMediaBlob(mediaId) {
    const response = await apiFetch('/media/' + encodeURIComponent(mediaId));
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    const blob = await response.blob();
    return blob.type ? blob : new Blob([blob], { type: contentType });
  }

  /**
   * Store a few-KB JPEG (or original fallback) per Quick Capture so Check Out
   * lists browse offline without full photo bytes.
   */
  /**
   * Shrink a full/original image to a few-KB JPEG when the Worker has no
   * Images binding (x-toolbox-thumb: original) or returns a large body.
   */
  function shrinkImageBlobToThumb(blob, edge) {
    edge = edge || 320;
    if (!blob || typeof createImageBitmap !== 'function') {
      return blobToDataUrl(blob);
    }
    return createImageBitmap(blob).then(function (bitmap) {
      try {
        const w = bitmap.width || edge;
        const h = bitmap.height || edge;
        const scale = Math.min(1, edge / Math.max(w, h));
        const tw = Math.max(1, Math.round(w * scale));
        const th = Math.max(1, Math.round(h * scale));
        if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
          if (typeof bitmap.close === 'function') bitmap.close();
          return blobToDataUrl(blob);
        }
        const canvas = document.createElement('canvas');
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          if (typeof bitmap.close === 'function') bitmap.close();
          return blobToDataUrl(blob);
        }
        ctx.drawImage(bitmap, 0, 0, tw, th);
        if (typeof bitmap.close === 'function') bitmap.close();
        return canvas.toDataURL('image/jpeg', 0.72);
      } catch (_) {
        if (bitmap && typeof bitmap.close === 'function') bitmap.close();
        return blobToDataUrl(blob);
      }
    }).catch(function () {
      return blobToDataUrl(blob);
    });
  }

  async function storeQuickCaptureThumbnail(mediaId) {
    if (!mediaId) return false;
    try {
      const response = await exploreFetchThumb(mediaId, 320);
      if (!response || !response.ok) return false;
      const blob = await response.blob();
      if (!blob || !blob.size) return false;
      const thumbKind = (response.headers && response.headers.get('x-toolbox-thumb')) || '';
      // When Images is absent the Worker returns the original — shrink here.
      const dataUrl = (thumbKind === 'original' || blob.size > 80 * 1024)
        ? await shrinkImageBlobToThumb(blob, 320)
        : await blobToDataUrl(blob);
      if (typeof dataUrl !== 'string' || dataUrl.indexOf('data:') !== 0) return false;
      await putDistressPhoto(thumbMediaKey(mediaId), dataUrl);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function materializeQuickCaptureThumbs(record) {
    const ids = quickCaptureMediaIds(record);
    const missing = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const full = await getLocalMedia(id, 'distress');
      if (full != null && full !== '') continue;
      const ok = await storeQuickCaptureThumbnail(id);
      if (!ok) missing.push(id);
    }
    return missing;
  }

  /** Upload Job Walk videos that are still only on this device. */
  async function uploadJobWalkVideos(customerFileId) {
    const record = await window.ToolboxDB.getCustomerFile(customerFileId);
    if (!record) throw new SyncError('sync', 'Customer File missing.');
    const walk = record.distress && record.distress.jobWalk;
    const videos = walk && Array.isArray(walk.videos) ? walk.videos : [];
    let uploaded = 0;
    let waiting = 0;
    for (let i = 0; i < videos.length; i++) {
      const clip = videos[i];
      if (!clip || typeof clip.id !== 'string') continue;
      if (clip.cabinetUploadedAt) continue;
      waiting += 1;
      const local = await getLocalMedia(clip.id, 'distress');
      if (local == null) {
        throw new SyncError('sync', 'Video bytes missing locally: ' + clip.id);
      }
      await ensureRemoteMedia(clip.id, 'distress');
      clip.cabinetUploadedAt = new Date().toISOString();
      uploaded += 1;
    }
    if (uploaded) {
      const now = new Date().toISOString();
      if (record.distress) record.distress.updatedAt = now;
      if (walk) walk.updatedAt = now;
      record.updatedAt = now;
      await window.ToolboxDB.saveCustomerFile(record);
      // Push the stamped distress so Cabinet / Explorer see cabinetUploadedAt.
      try {
        const remote = await getRemoteIndex(record.id);
        await syncOneRecord(record, remote, {});
      } catch (err) {
        noteLocalSave(record.id);
        throw err;
      }
    }
    return { uploaded: uploaded, remaining: Math.max(0, waiting - uploaded), record: record };
  }

  /** Download full-size tagged Quick Capture photos into the local store. */
  async function downloadTaggedQuickCapture(customerFileId) {
    const record = await window.ToolboxDB.getCustomerFile(customerFileId);
    if (!record) throw new SyncError('sync', 'Customer File missing.');
    const quick = record.distress && Array.isArray(record.distress.quickCapture)
      ? record.distress.quickCapture
      : [];
    const tagged = quick.filter(function (item) {
      return item && item.id && (item.tagged === true || item.reportTag === true);
    });
    let downloaded = 0;
    for (let i = 0; i < tagged.length; i++) {
      const id = tagged[i].id;
      const local = await getLocalMedia(id, 'distress');
      if (typeof local === 'string' && local.indexOf('data:image/') === 0) {
        tagged[i].localFull = true;
        continue;
      }
      const dataUrl = await getRemoteMediaDataUrl(id);
      await putLocalMedia(id, dataUrl, 'distress');
      tagged[i].localFull = true;
      downloaded += 1;
    }
    if (downloaded) {
      const now = new Date().toISOString();
      if (record.distress) record.distress.updatedAt = now;
      record.updatedAt = now;
      await window.ToolboxDB.saveCustomerFile(record);
      noteLocalSave(record.id);
    }
    return { downloaded: downloaded, tagged: tagged.length, record: record };
  }

  async function downloadJobWalkVideo(customerFileId, videoId) {
    const record = await window.ToolboxDB.getCustomerFile(customerFileId);
    if (!record) throw new SyncError('sync', 'Customer File missing.');
    const blob = await getRemoteMediaBlob(videoId);
    await putLocalMedia(videoId, blob, 'distress');
    return { id: videoId, size: blob.size, type: blob.type };
  }

  /**
   * What a long operation is doing, while it does it.
   *
   * Check In and Check Out move every photograph on the job, one component
   * at a time, and said nothing at all until they finished or failed. Tim,
   * waiting on one: "there's no way to know that you're waiting on nothing to
   * happen." A listener is attached for the length of one operation and told
   * where it has got to.
   */
  var progressListeners = [];

  function onSyncProgress(fn) {
    if (typeof fn !== 'function') return function () {};
    progressListeners.push(fn);
    return function () {
      progressListeners = progressListeners.filter(function (item) { return item !== fn; });
    };
  }

  function emitProgress(info) {
    if (!progressListeners.length) return;
    progressListeners.slice().forEach(function (fn) {
      try { fn(info); } catch (_) { /* a listener must not break a sync */ }
    });
  }

  /** What a component is called when it is being reported on. */
  var COMPONENT_LABELS = {
    customer: 'customer details',
    plans: 'plans',
    distress: 'Distress photographs',
    floor: 'Floor Survey',
    diagnostics: 'Diagnostics',
    report: 'report pictures',
    repair: 'Plan of Repair',
    trash: 'trash record',
  };

  /**
   * Run a handful at a time, in order, with a fixed number in flight.
   *
   * One photograph at a time meant one round trip at a time: on a connection
   * that could carry the whole job in seconds, two hundred pictures is two
   * hundred waits with the line idle in between. A few at once fills it. The
   * limit stays small on purpose -- each one in flight is a photograph held
   * in memory, and memory is what put a desktop on the floor.
   */
  async function runWithLimit(items, limit, worker) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return;
    const width = Math.max(1, Math.min(limit || 1, list.length));
    let next = 0;
    let done = 0;
    const runners = [];
    for (let i = 0; i < width; i += 1) {
      runners.push((async function () {
        for (;;) {
          const at = next;
          next += 1;
          if (at >= list.length) return;
          await worker(list[at], at);
          done += 1;
          if (typeof worker.onDone === 'function') worker.onDone(done, list.length);
        }
      })());
    }
    await Promise.all(runners);
  }

  // How many photographs are in flight at once.
  //
  // One at a time meant one round trip at a time, and a round trip is mostly
  // waiting. Tim: "my download is 345 and up is 51 ... now takes forever,
  // that doesn't make sense to me." It does not: the line is idle between
  // pictures, so the speed of the line barely matters. Eight fills it without
  // holding much -- a Distress photograph is a few hundred kilobytes after
  // the survey downsizes it, so eight in flight is a handful of megabytes,
  // well clear of what put a desktop on the floor.
  var MEDIA_AT_ONCE = 8;

  /** Asking whether the Cabinet has something carries no photograph with it,
   *  so more of those can be in the air at once. */
  var CHECKS_AT_ONCE = 16;

  async function ensureLocalMedia(mediaId, kind) {
    const existing = await getLocalMedia(mediaId, kind);
    if (existing != null && existing !== '') return;
    const dataUrl = await getRemoteMediaDataUrl(mediaId);
    await putLocalMedia(mediaId, dataUrl, kind);
  }

  /**
   * Which components' pictures the job cannot travel without.
   *
   * A plan image and a Distress photograph are the survey itself: a level
   * with no plan picture, or a pin with no photograph, is not a job anybody
   * can work, so one of those missing still stops the exchange dead.
   *
   * A report picture and a Diagnostics figure are desk-side composition
   * material, and neither Report Builder nor Diagnostics is required to work
   * offline at all. One report picture the Cabinet could not hand over used
   * to end the whole Check Out: Tim checked one job out three times on an
   * iPad mini and watched it stop at "report pictures 0 of 1" each time --
   * no file on the device afterwards, and no sign it had ever been checked
   * out, because a materialization that fails releases the lease behind it.
   * Report Builder already holds the right position on this ("a missing
   * picture is not a failed report"); the exchange did not. The job travels
   * now, and the picture that did not travel with it is named instead of
   * taking the job down with it.
   */
  const PICTURES_THE_JOB_CAN_TRAVEL_WITHOUT = { report: true, diagnostics: true };

  /** One of them, by name, for a sentence about what did not arrive. */
  const MEDIA_NOUNS = {
    plans: 'plan image',
    distress: 'Distress photograph',
    floor: 'Floor Survey recovery file',
    diagnostics: 'Diagnostics figure',
    report: 'report picture',
  };

  /**
   * Why a picture the job cannot travel without stopped the exchange.
   *
   * A Check Out that could not fetch a plan image said "Not found", and
   * because a failed materialization lets go of the lease, the row went
   * straight back to Check Out -- three identical attempts and nothing to go
   * on. Offline and sign-in already say what they are and are left alone.
   */
  function requiredMediaFailure(err, name) {
    const code = err && err.code;
    if (code === 'offline' || code === 'auth' || code === 'network' || code === 'checkout') return err;
    return new SyncError('incomplete',
      'The File Cabinet could not hand over a ' + (MEDIA_NOUNS[name] || 'file') +
      ' this job needs, so the job was not brought onto this device. ' +
      'Nothing here was changed.');
  }

  function mediaOptional(component) {
    return !!PICTURES_THE_JOB_CAN_TRAVEL_WITHOUT[component];
  }

  /**
   * What the exchange could not move, in words, said at the time.
   *
   * An empty frame found three days later in front of a customer is the
   * thing this is here to prevent.
   */
  function describeMissingMedia(list) {
    const items = (Array.isArray(list) ? list : []).filter(Boolean);
    if (!items.length) return '';
    const counts = Object.create(null);
    const order = [];
    items.forEach(function (item) {
      const noun = (item && item.label) || 'picture';
      if (!(noun in counts)) {
        counts[noun] = 0;
        order.push(noun);
      }
      counts[noun] += 1;
    });
    const parts = order.map(function (noun) {
      const n = counts[noun];
      return n + ' ' + (n === 1 ? noun : noun + 's');
    });
    const joined = parts.length > 1
      ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1]
      : parts[0];
    return joined + ' ' + (items.length === 1 ? 'is' : 'are') + ' not in the File Cabinet, so ' +
      (items.length === 1 ? 'it' : 'they') + ' did not come with the job.';
  }

  async function pushComponent(record, name) {
    const payload = extractComponent(record, name);
    const mediaIds = mediaIdsForComponent(record, name);
    const label = COMPONENT_LABELS[name] || name;
    const optional = mediaOptional(name);
    const missing = [];
    if (mediaIds.length) emitProgress({ stage: 'up', component: name, label: label, done: 0, total: mediaIds.length });
    const pushOne = async function (mediaId) {
      try {
        await ensureRemoteMedia(mediaId, mediaKindForId(mediaId, name));
      } catch (err) {
        if (!optional) throw err;
        missing.push({
          component: name,
          label: isDistressCheckpointMediaId(mediaId)
            ? 'Distress field checkpoint'
            : (MEDIA_NOUNS[name] || label),
          mediaId: mediaId,
          where: 'up',
        });
      }
    };
    pushOne.onDone = function (done, total) {
      emitProgress({ stage: 'up', component: name, label: label, done: done, total: total });
    };
    await runWithLimit(mediaIds, MEDIA_AT_ONCE, pushOne);
    await putRemoteComponent(record.id, name, payload);
    return { missingMedia: missing };
  }

  async function pullComponent(record, name) {
    const payload = await getRemoteComponent(record.id, name);
    if (payload == null) return { pulled: false, mediaOk: true, missingMedia: [] };
    // Required media must be local before the component becomes authoritative.
    // Distress: photographs are the working survey; fieldCheckpointMediaId is
    // recovery material only. applyComponent assigns the component as-is —
    // nothing here copies checkpoint.survey into working pins/drawings.
    const mediaIds = mediaIdsFromPayload(payload, name);
    const label = COMPONENT_LABELS[name] || name;
    const optional = mediaOptional(name);
    const missing = [];
    if (mediaIds.length) emitProgress({ stage: 'down', component: name, label: label, done: 0, total: mediaIds.length });
    const pullOne = async function (mediaId) {
      try {
        await ensureLocalMedia(mediaId, mediaKindForId(mediaId, name));
      } catch (err) {
        if (!optional) throw requiredMediaFailure(err, name);
        missing.push({
          component: name,
          label: isDistressCheckpointMediaId(mediaId)
            ? 'Distress field checkpoint'
            : (MEDIA_NOUNS[name] || label),
          mediaId: mediaId,
          where: 'down',
        });
      }
    };
    pullOne.onDone = function (done, total) {
      emitProgress({ stage: 'down', component: name, label: label, done: done, total: total });
    };
    await runWithLimit(mediaIds, MEDIA_AT_ONCE, pullOne);
    applyComponent(record, name, payload);
    return { pulled: true, mediaOk: true, missingMedia: missing };
  }

  function indexRev(index, name) {
    if (!index) return '';
    switch (name) {
      case 'customer': return iso(index.customerUpdatedAt);
      case 'plans': return iso(index.plansUpdatedAt);
      case 'distress': return iso(index.distressUpdatedAt);
      case 'floor': return iso(index.floorUpdatedAt);
      case 'diagnostics': return iso(index.diagnosticsUpdatedAt);
      case 'report': return iso(index.reportUpdatedAt);
      case 'repair': return iso(index.repairUpdatedAt);
      case 'trash': return iso(index.trashUpdatedAt);
      default: return '';
    }
  }

  /**
   * LWW with narrow manufactured-shell guard for customer/plans/distress/floor.
   * Trash/diagnostics/report/repair stay pure clock comparison.
   */
  async function decideComponentAction(record, name, remote) {
    const localRev = componentRevision(record, name);
    const remoteRev = indexRev(remote, name);
    let decision = chooseSide(localRev, remoteRev);
    if (!SHELL_GUARD_COMPONENTS[name] || decision === 'skip' || !remote) {
      return decision;
    }

    const localIsShell = isDefaultShellComponent(record, name);

    if (decision === 'push' && localIsShell && remoteRev) {
      const remotePayload = await getRemoteComponent(record.id, name);
      if (isMeaningfulComponentPayload(remotePayload, name)) {
        return 'pull';
      }
      return decision;
    }

    if (decision === 'pull' && !localIsShell && remoteRev) {
      const remotePayload = await getRemoteComponent(record.id, name);
      if (remotePayload != null && !isMeaningfulComponentPayload(remotePayload, name) &&
          isMeaningfulComponentPayload(extractComponent(record, name), name)) {
        // Poisoned/default remote must not destroy meaningful older local data.
        return 'push';
      }
      return decision;
    }

    return decision;
  }

  async function syncOneRecord(record, remoteIndex, options) {
    options = options || {};
    const remote = remoteIndex || null;
    let changed = false;
    const componentResults = [];
    // Pictures the exchange could not move and did not stop for. Carried out
    // so the screen can name them rather than leave the investigator to find
    // an empty frame later.
    const missingMedia = [];

    // Ownership gate: once a Cabinet file has explicit checkout metadata,
    // only the owning user+device may push. Local data is preserved.
    let mayPush = !options.materializeOnly;
    let checkoutBlocked = false;
    // Why it was blocked, because the two reasons need different words and
    // different actions. A phone whose sign-in has lapsed cannot be told
    // apart from a file somebody else holds unless this is carried out:
    // both end up here, and "ownership blocked" sent the investigator
    // looking for a device that does not have his file.
    let checkoutBlockedReason = '';
    if (mayPush && remote && remote.checkout && trimStr(remote.checkout.deviceId) &&
        normalizeEmail(remote.checkout.email) && !options.bypassCheckoutPushGate) {
      let identity = null;
      try {
        identity = await fetchAccessIdentity();
      } catch (_) {
        identity = null;
      }
      const deviceId = getDeviceId();
      if (!identity) {
        mayPush = false;
        checkoutBlocked = true;
        checkoutBlockedReason = 'identity';
      } else if (!checkoutOwnerMatches(remote.checkout, identity.email, deviceId)) {
        mayPush = false;
        checkoutBlocked = true;
        checkoutBlockedReason = 'other-device';
      }
    }

    // Foreign checkout: keep the local safety copy intact. Do not push over
    // the owner and do not pull the owner's copy down onto this device.
    if (checkoutBlocked) {
      let uploadBlocked = false;
      for (let i = 0; i < COMPONENTS.length; i++) {
        const name = COMPONENTS[i];
        if ((name === 'diagnostics' || name === 'report' || name === 'repair') &&
            !componentRevision(record, name) && !indexRev(remote, name)) {
          componentResults.push({ name: name, action: 'skip' });
          continue;
        }
        const decision = await decideComponentAction(record, name, remote);
        if (decision === 'push') {
          uploadBlocked = true;
          componentResults.push({ name: name, action: 'blocked-checkout' });
        } else {
          componentResults.push({ name: name, action: 'preserved' });
        }
      }
      return {
        id: record.id,
        changed: false,
        preserved: true,
        components: componentResults,
        checkoutBlocked: true,
        checkoutBlockedReason: checkoutBlockedReason,
        uploadBlocked: uploadBlocked,
      };
    }

    for (let i = 0; i < COMPONENTS.length; i++) {
      const name = COMPONENTS[i];
      // Stage A recognizes future diagnostics/report/repair without inventing empty product data.
      if ((name === 'diagnostics' || name === 'report' || name === 'repair') &&
          !componentRevision(record, name) && !indexRev(remote, name)) {
        componentResults.push({ name: name, action: 'skip' });
        continue;
      }
      let decision = options.materializeOnly
        ? 'pull'
        : await decideComponentAction(record, name, remote);
      if (options.materializeOnly && decision === 'push') decision = 'skip';
      if (decision === 'push' && !mayPush) {
        componentResults.push({ name: name, action: 'blocked-checkout' });
        continue;
      }
      if (decision === 'push') {
        const pushed = await pushComponent(record, name);
        ((pushed && pushed.missingMedia) || []).forEach(function (item) { missingMedia.push(item); });
        changed = true;
        componentResults.push({ name: name, action: 'push' });
      } else if (decision === 'pull') {
        const pulled = await pullComponent(record, name);
        ((pulled && pulled.missingMedia) || []).forEach(function (item) { missingMedia.push(item); });
        if (pulled.pulled) changed = true;
        componentResults.push({ name: name, action: 'pull' });
      } else {
        componentResults.push({ name: name, action: 'skip' });
      }
    }

    const nextIndex = buildIndex(record);
    if ((changed || !remote) && mayPush && !options.materializeOnly) {
      await putRemoteIndex(nextIndex);
    }
    if (changed) {
      record.updatedAt = new Date().toISOString();
      await window.ToolboxDB.saveCustomerFile(record);
    }
    return {
      id: record.id,
      changed: changed,
      components: componentResults,
      checkoutBlocked: checkoutBlocked,
      missingMedia: missingMedia,
    };
  }

  /**
   * Empty local shell for a Customer File that exists only in the cloud.
   *
   * blankCustomerFile + ensurePlanSetup stamp "now" on every component clock.
   * componentRevision() also calls ensurePlanSetup, which backfills empty clocks
   * with "now" again — so a naive shell would beat older remote revisions and
   * push empty data over real work.
   *
   * Use an epoch sentinel (truthy, so ensurePlanSetup will not backfill) that
   * is older than any real cloud revision, forcing the first sync to pull.
   */
  function shellForRemotePull(id, remote) {
    const shell = window.ToolboxApp.blankCustomerFile(id);
    if (remote && remote.createdAt) shell.createdAt = remote.createdAt;
    if (remote && remote.deletedAt) shell.deletedAt = remote.deletedAt;
    if (remote && remote.purgeAfter) shell.purgeAfter = remote.purgeAfter;
    if (window.ToolboxPlanSetup) window.ToolboxPlanSetup.ensurePlanSetup(shell);
    shell.updatedAt = REMOTE_PULL_EPOCH;
    shell.customerUpdatedAt = REMOTE_PULL_EPOCH;
    shell.trashUpdatedAt = REMOTE_PULL_EPOCH;
    if (shell.planSetup) shell.planSetup.updatedAt = REMOTE_PULL_EPOCH;
    if (shell.distress) shell.distress.updatedAt = REMOTE_PULL_EPOCH;
    if (shell.floorSurvey) shell.floorSurvey.updatedAt = REMOTE_PULL_EPOCH;
    return shell;
  }

  function inventoryEntry(id, deletedAt) {
    return {
      id: id,
      trashed: !!deletedAt,
    };
  }

  /**
   * Selective-local inventory report (File Cabinet model).
   * Remote-only and local-only are NORMAL — they are not mismatches.
   * Only flags trash-state disagreement for IDs present on BOTH sides.
   */
  function compareInventories(localRecords, remoteFiles, purgedIds) {
    const localById = {};
    (localRecords || []).forEach(function (record) {
      if (!record || !record.id) return;
      if (purgedIds && purgedIds[record.id]) return;
      localById[record.id] = inventoryEntry(record.id, record.deletedAt);
    });
    const remoteById = {};
    (remoteFiles || []).forEach(function (idx) {
      if (!idx || !idx.id) return;
      if (purgedIds && purgedIds[idx.id]) return;
      remoteById[idx.id] = inventoryEntry(idx.id, idx.deletedAt);
    });

    const localOnly = [];
    const remoteOnly = [];
    const mismatches = [];

    Object.keys(localById).forEach(function (id) {
      const local = localById[id];
      const remote = remoteById[id];
      if (!remote) {
        localOnly.push(id);
        return;
      }
      if (local.trashed !== remote.trashed) {
        mismatches.push({ id: id, reason: 'trash-state-mismatch' });
      }
    });
    Object.keys(remoteById).forEach(function (id) {
      if (!localById[id]) remoteOnly.push(id);
    });

    return {
      // Selective local storage: unequal inventories are healthy.
      ok: mismatches.length === 0,
      mismatches: mismatches,
      localOnly: localOnly,
      remoteOnly: remoteOnly,
      localCount: Object.keys(localById).length,
      remoteCount: Object.keys(remoteById).length,
    };
  }

  async function retirePurgedLocal(record) {
    if (!record || !window.ToolboxDB || typeof window.ToolboxDB.permanentlyDeleteCustomerFiles !== 'function') {
      return;
    }
    await window.ToolboxDB.permanentlyDeleteCustomerFiles([record]);
  }

  /**
   * Sync Now — transition File Cabinet behavior.
   *
   * Processes this device's LOCAL working Customer Files only:
   * - retire locals that have a durable purge tombstone
   * - exchange components/media for each remaining local (LWW + shell guards)
   * - first-upload: local with no remote still pushes into the Cabinet
   *
   * Does NOT auto-materialize remote-only Cabinet entries.
   * Cloud-only files remaining remote is normal (future: Check Out).
   * Success = every local working file processed without component/media errors.
   * Does NOT mean local inventory equals cloud inventory.
   */
  async function syncNow(options) {
    quietSuspend++;
    try {
      return await syncNowBody(options);
    } finally {
      quietSuspend--;
    }
  }

  async function syncNowBody(options) {
    options = options || {};
    if (typeof options.beforeSync === 'function') {
      await options.beforeSync();
    }
    // Sync Now is the action taken when the investigator is not sure the
    // work is safe, so it has to answer, and answer truthfully. Three
    // seconds to find out there is nothing there beats forty-five spent
    // looking like it is working.
    if (syncApiBase() && !(await hasConnectivity())) {
      throw new SyncError('offline', 'Offline — Sync Now needs a network connection.');
    }
    const localRecords = await window.ToolboxDB.getAllCustomerFiles();
    localRecords.forEach(function (record) {
      if (window.ToolboxPlanSetup) window.ToolboxPlanSetup.ensurePlanSetup(record);
    });

    const cabinet = await listRemoteCabinet();
    const remoteIndexes = cabinet.files;
    applyLocksFromRemoteIndexes(localRecords, remoteIndexes);
    const purgedList = cabinet.purged || [];
    const purgedIds = {};
    purgedList.forEach(function (entry) {
      const id = entry && (entry.id || entry);
      if (id) purgedIds[id] = true;
    });

    const remoteById = {};
    remoteIndexes.forEach(function (idx) {
      if (idx && idx.id) remoteById[idx.id] = idx;
    });

    const results = [];
    const errors = [];
    let remoteOnlySkipped = 0;
    const localIdSet = {};
    localRecords.forEach(function (record) {
      if (record && record.id) localIdSet[record.id] = true;
    });

    for (let i = 0; i < localRecords.length; i++) {
      const record = localRecords[i];
      try {
        if (purgedIds[record.id]) {
          await retirePurgedLocal(record);
          delete pendingQuiet[record.id];
          results.push({ id: record.id, changed: true, retired: true, purged: true });
          continue;
        }
        if (record.cabinetTrashRequestedAt) {
          const done = await completePendingCabinetTrash(record);
          results.push({ id: record.id, changed: true, cabinetTrash: true, remote: done.remote });
          delete pendingQuiet[record.id];
          continue;
        }
        const hadRemote = !!remoteById[record.id];
        const one = await syncOneRecord(record, remoteById[record.id] || null);
        if (exchangeReachedCabinet(one, hadRemote)) await rememberCabinetMirror(record.id);
        const claimed = await claimWorkingLease(record, remoteById[record.id] || null, one);
        if (claimed) one.lease = claimed;
        results.push(one);
        delete pendingQuiet[record.id];
        if (one && one.checkoutBlocked && one.uploadBlocked) {
          errors.push({
            id: record.id,
            code: 'checkout',
            message: (foreignCheckoutLabel(record.id) || 'Checked out on another device') +
              '. Local changes were not uploaded.',
          });
        }
      } catch (err) {
        errors.push({
          id: record.id,
          code: err && err.code,
          message: (err && err.message) || String(err),
        });
      }
    }

    // File Cabinet model: remote-only entries stay remote until explicit Check Out.
    // Count them for diagnostics; do not materialize; do not fail Sync because of them.
    Object.keys(remoteById).forEach(function (id) {
      if (localIdSet[id]) return;
      if (purgedIds[id]) return;
      remoteOnlySkipped += 1;
      results.push({ id: id, skipped: true, remoteOnly: true });
    });

    const localAfter = await window.ToolboxDB.getAllCustomerFiles();
    const cabinetAfter = await listRemoteCabinet();
    const purgedAfter = {};
    (cabinetAfter.purged || []).forEach(function (entry) {
      const id = entry && (entry.id || entry);
      if (id) purgedAfter[id] = true;
    });
    const inventory = compareInventories(localAfter, cabinetAfter.files, purgedAfter);
    applyLocksFromRemoteIndexes(localAfter, cabinetAfter.files);

    const syncedAt = new Date().toISOString();
    if (errors.length) {
      const detail = errors.map(function (entry) {
        return entry && entry.message;
      }).filter(Boolean).join(' ') || 'component or media exchange failed';
      const err = new SyncError('incomplete', 'Sync incomplete: ' + detail);
      err.results = results;
      err.errors = errors;
      err.inventory = inventory;
      err.remoteOnlySkipped = remoteOnlySkipped;
      err.syncedAt = syncedAt;
      throw err;
    }

    // Trash-state disagreement on an ID present locally AND remotely is still a real problem.
    if (inventory.mismatches && inventory.mismatches.length) {
      const detail = inventory.mismatches.map(function (m) { return m.id + ':' + m.reason; }).join(', ');
      const err = new SyncError('incomplete', 'Sync incomplete: ' + detail);
      err.results = results;
      err.errors = errors;
      err.inventory = inventory;
      err.remoteOnlySkipped = remoteOnlySkipped;
      err.syncedAt = syncedAt;
      throw err;
    }

    const uploaded = results.some(function (result) {
      return (result.components || []).some(function (component) {
        return component.action === 'push';
      });
    });
    const success = {
      ok: true,
      uploaded: uploaded,
      syncedAt: syncedAt,
      results: results,
      inventory: inventory,
      remoteOnlySkipped: remoteOnlySkipped,
      // Explicit: success is working-set sync, not full-cabinet agreement.
      scope: 'local-working-set',
    };
    success.message = describeSyncSuccess(success);
    return success;
  }

  async function flushQuietSyncBody() {
    const ids = Object.keys(pendingQuiet);
    if (!ids.length) return { ok: true, skipped: 'idle', uploaded: false };
    if (!syncApiBase()) {
      return { ok: false, skipped: 'offline', pending: ids.slice() };
    }
    // Three seconds to find out, instead of forty-five spent discovering it
    // one hung request at a time.
    if (!(await hasConnectivity())) {
      return { ok: false, skipped: 'offline', pending: ids.slice() };
    }
    quietSuspend++;
    try {
      const localRecords = await window.ToolboxDB.getAllCustomerFiles();
      const cabinet = await listRemoteCabinet();
      applyLocksFromRemoteIndexes(localRecords, cabinet.files);
      const remoteById = {};
      (cabinet.files || []).forEach(function (idx) {
        if (idx && idx.id) remoteById[idx.id] = idx;
      });
      const byId = {};
      localRecords.forEach(function (record) {
        if (record && record.id) byId[record.id] = record;
      });
      let uploaded = false;
      let blocked = false;
      let blockedLabel = '';
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const record = byId[id];
        if (!record || record.deletedAt) {
          delete pendingQuiet[id];
          continue;
        }
        if (isCheckedOutElsewhere(id)) {
          blocked = true;
          blockedLabel = foreignCheckoutLabel(id) || blockedLabel;
          delete pendingQuiet[id];
          continue;
        }
        if (window.ToolboxPlanSetup) window.ToolboxPlanSetup.ensurePlanSetup(record);
        const hadRemote = !!remoteById[id];
        const result = await syncOneRecord(record, remoteById[id] || null);
        if (exchangeReachedCabinet(result, hadRemote)) await rememberCabinetMirror(id);
        await claimWorkingLease(record, remoteById[id] || null, result);
        if ((result.components || []).some(function (component) { return component.action === 'push'; })) {
          uploaded = true;
        }
        if (result && result.checkoutBlocked && result.uploadBlocked) {
          blocked = true;
          blockedLabel = foreignCheckoutLabel(id) || 'Checked out on another device';
        }
        delete pendingQuiet[id];
      }
      if (blocked) {
        return {
          ok: false,
          uploaded: uploaded,
          blocked: true,
          message: (blockedLabel || 'Checked out on another device') + '. Local changes were not uploaded.',
          pending: Object.keys(pendingQuiet),
        };
      }
      return {
        ok: true,
        uploaded: uploaded,
        message: uploaded ? 'Sync complete.' : 'Everything is already synced.',
        pending: Object.keys(pendingQuiet),
      };
    } catch (err) {
      return {
        ok: false,
        skipped: 'failed',
        message: (err && err.message) || 'Sync failed.',
        pending: Object.keys(pendingQuiet),
      };
    } finally {
      quietSuspend--;
    }
  }

  function flushQuietSync() {
    return enqueueSyncWork(flushQuietSyncBody);
  }

  /**
   * File Explorer reads. These never check out, write IndexedDB, or upload.
   *
   * The live Sync Worker serves GET /files. GET /explore/files is 404 with
   * body "Not found" until that Worker build is deployed. A 404 must fall
   * back to the cabinet routes already in the field, or the screen shows
   * "Not found" instead of the Customer Files that are stored.
   */
  function exploreCustomerIdSafe(id) {
    return typeof id === 'string' &&
      /^[A-Za-z0-9][A-Za-z0-9._-]{0,128}$/.test(id) &&
      id.indexOf('..') === -1;
  }

  function exploreMediaIdSafe(id) {
    return typeof id === 'string' &&
      /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/.test(id) &&
      id.indexOf('..') === -1;
  }

  function rowFromCabinetIndex(index) {
    if (!exploreCustomerIdSafe(index && index.id)) return null;
    const row = { id: index.id, key: 'cf/' + index.id + '/index.json' };
    const name = trimStr(index.displayName);
    const address = trimStr(index.propertyAddress);
    const survey = trimStr(index.fieldWorkDate);
    const created = trimStr(index.createdAt);
    if (name) row.displayName = name;
    if (address) row.propertyAddress = address;
    if (survey) row.fieldWorkDate = survey;
    if (created) row.createdAt = created;
    if (trimStr(index.deletedAt)) row.deletedAt = trimStr(index.deletedAt);
    if (index.status === 'visit') row.status = 'visit';
    const place = indexPlace(index);
    if (place) {
      row.propertyAddressLat = place.lat;
      row.propertyAddressLon = place.lon;
    }
    return row;
  }

  function compareKeys(a, b) {
    if (a.key < b.key) return -1;
    if (a.key > b.key) return 1;
    return 0;
  }

  function noteUnsafeMedia(notes, source) {
    const text = 'Referenced media id in ' + source + ' is not a single storage key and was not fetched.';
    if (notes.indexOf(text) === -1) notes.push(text);
  }

  const EXPLORE_COMPONENT = {
    customer: { purpose: 'customer', label: 'Customer information' },
    plans: { purpose: 'plans', label: 'Plans and canvases' },
    distress: { purpose: 'distress', label: 'Distress Survey' },
    floor: { purpose: 'floor', label: 'Floor Survey' },
    diagnostics: { purpose: 'diagnostics', label: 'Diagnostics' },
    report: { purpose: 'report', label: 'Report Builder' },
    repair: { purpose: 'repair', label: 'Plan of Repair' },
    trash: { purpose: 'technical', label: 'Trash record' },
  };

  function exploreConsiderMedia(refs, notes, source, id, purpose, label) {
    if (typeof id !== 'string' || !id) return;
    if (!exploreMediaIdSafe(id)) {
      noteUnsafeMedia(notes, source);
      return;
    }
    refs.push({ id: id, purpose: purpose, label: label });
  }

  function exploreCanvasNames(plans) {
    const names = Object.create(null);
    const canvases = plans && Array.isArray(plans.canvases) ? plans.canvases : [];
    canvases.forEach(function (canvas) {
      if (!canvas || typeof canvas.id !== 'string' || !trimStr(canvas.name)) return;
      names[canvas.id] = trimStr(canvas.name);
    });
    return names;
  }

  function exploreTakeFloorLayer(refs, notes, layer, canvasId, canvasNames) {
    if (!layer || typeof layer !== 'object' || Array.isArray(layer)) return;
    const level = (canvasId && canvasNames[canvasId]) || trimStr(layer.name);
    const suffix = level ? ' — ' + level : '';
    exploreConsiderMedia(refs, notes, 'floor.json', layer.recoveryPdfMediaId, 'floor-pdf', 'Floor Survey recovery PDF' + suffix);
    ['figureMediaId', 'topoFigureMediaId', 'renderedFigureMediaId'].forEach(function (key) {
      exploreConsiderMedia(refs, notes, 'floor.json', layer[key], 'floor-figure', 'Floor Survey figure' + suffix);
    });
    const areas = Array.isArray(layer.areas) ? layer.areas : [];
    areas.forEach(function (area) {
      if (!area || typeof area !== 'object') return;
      exploreConsiderMedia(refs, notes, 'floor.json', area.recoveryPdfMediaId, 'floor-pdf', 'Floor Survey recovery PDF' + suffix);
      ['figureMediaId', 'renderedFigureMediaId', 'topoFigureMediaId'].forEach(function (key) {
        exploreConsiderMedia(refs, notes, 'floor.json', area[key], 'floor-figure', 'Floor Survey figure' + suffix);
      });
    });
  }

  /**
   * Media cited by stored manifests. The cabinet component routes do not
   * list arbitrary keys under cf/{id}/, so this fallback cannot see an
   * object that is not a known component or a cited media id.
   */
  function exploreMediaRefs(payloads, notes) {
    const plans = payloads.plans;
    const distress = payloads.distress;
    const floor = payloads.floor;
    const diagnostics = payloads.diagnostics;
    const refs = [];
    const canvases = plans && Array.isArray(plans.canvases) ? plans.canvases : [];
    canvases.forEach(function (canvas) {
      const name = trimStr(canvas && canvas.name);
      exploreConsiderMedia(
        refs,
        notes,
        'plans.json',
        canvas && canvas.plan && canvas.plan.id,
        'plan',
        name ? 'Floor plan — ' + name : 'Floor plan image',
      );
      const layer = canvas && canvas.contourLayer;
      exploreConsiderMedia(
        refs,
        notes,
        'plans.json',
        layer && layer.id,
        'plan',
        name ? 'Contour layer — ' + name : 'Contour layer',
      );
    });
    const pins = distress && Array.isArray(distress.pins) ? distress.pins : [];
    pins.forEach(function (pin) {
      const photos = pin && Array.isArray(pin.photos) ? pin.photos : [];
      photos.forEach(function (id) {
        if (typeof id !== 'string' || id.indexOf('ph_') !== 0) return;
        exploreConsiderMedia(refs, notes, 'distress.json', id, 'distress-photo', 'Distress Survey photograph');
      });
    });
    const quick = distress && Array.isArray(distress.quickCapture) ? distress.quickCapture : [];
    quick.forEach(function (item) {
      if (!item || typeof item.id !== 'string' || item.id.indexOf('ph_') !== 0) return;
      const sourceName = trimStr(item.sourceName);
      exploreConsiderMedia(
        refs,
        notes,
        'distress.json',
        item.id,
        'quick-capture',
        sourceName ? 'Quick Capture photo — ' + sourceName : 'Quick Capture photo',
      );
    });
    const walk = distress && distress.jobWalk && typeof distress.jobWalk === 'object'
      ? distress.jobWalk
      : null;
    const walkNotes = walk && Array.isArray(walk.notes) ? walk.notes : [];
    walkNotes.forEach(function (note) {
      if (!note || typeof note.audioId !== 'string' || note.audioId.indexOf('vm_') !== 0) return;
      exploreConsiderMedia(refs, notes, 'distress.json', note.audioId, 'job-walk-audio', 'Job Walk audio note');
    });
    const walkVideos = walk && Array.isArray(walk.videos) ? walk.videos : [];
    walkVideos.forEach(function (clip) {
      if (!clip || typeof clip.id !== 'string' || clip.id.indexOf('vid_') !== 0) return;
      const sourceName = trimStr(clip.sourceName);
      exploreConsiderMedia(
        refs,
        notes,
        'distress.json',
        clip.id,
        'job-walk-video',
        sourceName ? 'Job Walk video — ' + sourceName : 'Job Walk video',
      );
    });
    exploreConsiderMedia(
      refs,
      notes,
      'distress.json',
      distress && distress.fieldCheckpointMediaId,
      'distress-checkpoint',
      'Distress Survey field checkpoint',
    );
    explorePushPhotoCollection(refs, notes, 'distress.json', distress && distress.unassignedPhotos, 'unassigned-photo', 'Unassigned photo');
    explorePushPhotoCollection(refs, notes, 'distress.json', distress && distress.generalPhotos, 'general-photo', 'General photo');
    // record.generalPhotos is not written by customer sync. Read it only
    // when the stored customer component actually contains the array.
    explorePushPhotoCollection(refs, notes, 'customer.json', payloads.customer && payloads.customer.generalPhotos, 'general-photo', 'General photo');
    const canvasNames = exploreCanvasNames(plans);
    if (floor && typeof floor === 'object') {
      const map = floor.byCanvasId;
      if (map && typeof map === 'object' && !Array.isArray(map)) {
        Object.keys(map).forEach(function (canvasId) {
          exploreTakeFloorLayer(refs, notes, map[canvasId], canvasId, canvasNames);
        });
      }
      ['epochs', 'sessions', 'surveys', 'otherSurveys'].forEach(function (group) {
        const list = floor[group];
        if (!Array.isArray(list)) return;
        list.forEach(function (entry) {
          if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
          const nested = entry.byCanvasId;
          if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
            Object.keys(nested).forEach(function (canvasId) {
              exploreTakeFloorLayer(refs, notes, nested[canvasId], canvasId, canvasNames);
            });
            return;
          }
          exploreTakeFloorLayer(refs, notes, entry, typeof entry.canvasId === 'string' ? entry.canvasId : '', canvasNames);
        });
      });
    }
    const figures = diagnostics && Array.isArray(diagnostics.figures) ? diagnostics.figures : [];
    figures.forEach(function (fig) {
      if (!fig || typeof fig !== 'object') return;
      const canvas = trimStr(fig.canvasName);
      exploreConsiderMedia(
        refs,
        notes,
        'diagnostics.json',
        fig.mediaId,
        'diagnostics-figure',
        canvas ? 'Diagnostics figure — ' + canvas : 'Diagnostics figure',
      );
    });
    // The report's own pictures. These were the one kind of referenced media
    // the back door never looked for, which is why "is that picture actually
    // in the Cabinet?" was the one question it could not answer.
    const report = payloads.report;
    exploreConsiderMedia(
      refs,
      notes,
      'report.json',
      report && report.coverLayout && report.coverLayout.overviewMediaId,
      'report-overview',
      'Report cover overview',
    );
    const reportPages = report && Array.isArray(report.pages) ? report.pages : [];
    reportPages.forEach(function (page) {
      const meta = page && page.meta;
      if (!meta || typeof meta !== 'object') return;
      exploreConsiderMedia(
        refs,
        notes,
        'report.json',
        meta.coverLayout && meta.coverLayout.overviewMediaId,
        'report-overview',
        'Report cover overview',
      );
      const title = trimStr(page && page.title);
      const overlays = Array.isArray(meta.overlays) ? meta.overlays : [];
      overlays.forEach(function (overlay) {
        if (!overlay || typeof overlay !== 'object') return;
        exploreConsiderMedia(
          refs,
          notes,
          'report.json',
          overlay.mediaId,
          'report-picture',
          title ? 'Report picture — ' + title : 'Report picture',
        );
      });
    });
    return exploreMergeRefs(refs);
  }

  function explorePhotoEntry(entry) {
    if (typeof entry === 'string') {
      if (entry.indexOf('ph_') !== 0) return null;
      return { id: entry, subject: '' };
    }
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string') return null;
    if (entry.id.indexOf('ph_') !== 0) return null;
    return { id: entry.id, subject: trimStr(entry.subject) || trimStr(entry.folder) };
  }

  function explorePushPhotoCollection(refs, notes, source, list, purpose, baseLabel) {
    if (!Array.isArray(list)) return;
    list.forEach(function (entry) {
      const photo = explorePhotoEntry(entry);
      if (!photo) return;
      exploreConsiderMedia(
        refs,
        notes,
        source,
        photo.id,
        purpose,
        photo.subject ? baseLabel + ' — ' + photo.subject : baseLabel,
      );
    });
  }

  function exploreMergeRefs(refs) {
    const rank = {
      'distress-photo': 1,
      'quick-capture': 2,
      'unassigned-photo': 3,
      'general-photo': 3,
      plan: 1,
      'floor-pdf': 1,
      'distress-checkpoint': 1,
      'floor-figure': 2,
      'diagnostics-figure': 1,
      'report-overview': 2,
      'report-picture': 3,
    };
    const map = Object.create(null);
    const order = [];
    refs.forEach(function (ref) {
      if (!ref || !ref.id) return;
      const prev = map[ref.id];
      if (!prev) {
        map[ref.id] = { id: ref.id, purpose: ref.purpose, label: ref.label, also: [] };
        order.push(ref.id);
        return;
      }
      if (prev.purpose === ref.purpose) {
        if (ref.label && ref.label.length > prev.label.length) prev.label = ref.label;
        return;
      }
      const prevRank = rank[prev.purpose] || 9;
      const nextRank = rank[ref.purpose] || 9;
      if (nextRank < prevRank) {
        prev.also.push(prev.purpose);
        prev.purpose = ref.purpose;
        prev.label = ref.label;
      } else if (prev.also.indexOf(ref.purpose) === -1) {
        prev.also.push(ref.purpose);
      }
    });
    return order.map(function (id) { return map[id]; });
  }

  async function listingFromCabinetIndexes() {
    const cabinet = await listRemoteCabinet();
    const files = [];
    (cabinet.files || []).forEach(function (index) {
      const row = rowFromCabinetIndex(index);
      if (row) files.push(row);
    });
    files.sort(compareKeys);
    return { files: files };
  }

  async function readCabinetComponent(id, name) {
    const response = await apiFetch(
      '/files/' + encodeURIComponent(id) + '/components/' + encodeURIComponent(name),
      { allow404: true },
    );
    if (response.status === 404) return { missing: true };
    try {
      return { payload: await response.json() };
    } catch (_) {
      return { unreadable: true };
    }
  }

  async function listingFromCabinetFile(id) {
    if (!exploreCustomerIdSafe(id)) throw new SyncError('sync', 'Not found');
    const index = await getRemoteIndex(id);
    if (!index) throw new SyncError('sync', 'Not found');
    const notes = [];
    const objects = [{
      key: 'cf/' + id + '/index.json',
      contentType: 'application/json',
      purpose: 'technical',
      label: 'Cabinet index',
    }];
    const payloads = {};
    for (let i = 0; i < COMPONENTS.length; i++) {
      const name = COMPONENTS[i];
      const read = await readCabinetComponent(id, name);
      if (read.missing) continue;
      const known = EXPLORE_COMPONENT[name] || { purpose: 'other', label: name + '.json' };
      objects.push({
        key: 'cf/' + id + '/' + name + '.json',
        contentType: 'application/json',
        purpose: known.purpose,
        label: known.label,
      });
      if (read.unreadable) {
        notes.push('cf/' + id + '/' + name + '.json could not be read; its media references are not listed.');
        continue;
      }
      payloads[name] = read.payload;
    }
    // Which of the job's pictures are actually in the Cabinet. Asked of all
    // of them at once: one question at a time meant a folder of two hundred
    // photographs took two hundred round trips before it would open.
    const mediaRefs = exploreMediaRefs(payloads, notes);
    const rows = new Array(mediaRefs.length);
    await runWithLimit(mediaRefs, CHECKS_AT_ONCE, async function (ref, at) {
      const key = 'media/' + ref.id;
      const exists = await remoteMediaExists(ref.id);
      const row = exists ? { key: key } : { key: key, missing: true };
      row.purpose = ref.purpose;
      row.label = ref.label;
      if (ref.also && ref.also.length) row.also = ref.also.slice();
      rows[at] = row;
    });
    for (let i = 0; i < rows.length; i++) {
      if (rows[i]) objects.push(rows[i]);
    }
    objects.sort(compareKeys);
    const body = {
      id: id,
      prefix: 'cf/' + id + '/',
      objects: objects,
      referenceNotes: notes,
    };
    const name = trimStr(index.displayName);
    const address = trimStr(index.propertyAddress);
    const survey = trimStr(index.fieldWorkDate);
    const created = trimStr(index.createdAt);
    if (name) body.displayName = name;
    if (address) body.propertyAddress = address;
    if (survey) body.fieldWorkDate = survey;
    if (created) body.createdAt = created;
    if (trimStr(index.deletedAt)) body.deletedAt = trimStr(index.deletedAt);
    return body;
  }

  async function fetchCabinetObject(id, key) {
    if (!exploreCustomerIdSafe(id)) throw new SyncError('sync', 'Not found');
    if (key === 'cf/' + id + '/index.json') {
      const response = await apiFetch('/files/' + encodeURIComponent(id) + '/index', { allow404: true });
      if (response.status === 404) throw new SyncError('sync', 'Not found');
      return response;
    }
    const prefix = 'cf/' + id + '/';
    if (typeof key === 'string' && key.indexOf(prefix) === 0) {
      const name = key.slice(prefix.length, -'.json'.length);
      if (key === prefix + name + '.json' && COMPONENTS.indexOf(name) !== -1) {
        const response = await apiFetch(
          '/files/' + encodeURIComponent(id) + '/components/' + encodeURIComponent(name),
          { allow404: true },
        );
        if (response.status === 404) throw new SyncError('sync', 'Not stored');
        return response;
      }
    }
    if (typeof key === 'string' && key.indexOf('media/') === 0) {
      const mediaId = key.slice('media/'.length);
      if (!exploreMediaIdSafe(mediaId)) throw new SyncError('sync', 'Not found');
      const response = await apiFetch('/media/' + encodeURIComponent(mediaId), { allow404: true });
      if (response.status === 404) throw new SyncError('sync', 'Not stored');
      return response;
    }
    throw new SyncError('sync', 'Not found');
  }

  async function archiveFromCabinet(id) {
    if (typeof JSZip !== 'function') throw new SyncError('sync', 'ZIP is unavailable.');
    const listing = await listingFromCabinetFile(id);
    const zip = new JSZip();
    const missing = [];
    const objects = listing.objects || [];
    for (let i = 0; i < objects.length; i++) {
      const entry = objects[i];
      if (!entry || !entry.key) continue;
      if (entry.missing) {
        missing.push(entry.key);
        continue;
      }
      const response = await fetchCabinetObject(id, entry.key);
      zip.file(entry.key, new Uint8Array(await response.arrayBuffer()));
    }
    zip.file('missing.txt', missing.length ? missing.join('\n') + '\n' : '');
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
    return new Response(blob, {
      status: 200,
      headers: {
        'content-type': 'application/zip',
        'content-disposition': 'attachment; filename="cf-' + id + '.zip"',
      },
    });
  }

  async function exploreListFiles() {
    const response = await apiFetch('/explore/files', { allow404: true });
    if (response.status !== 404) return response.json();
    return listingFromCabinetIndexes();
  }

  async function exploreListCustomerFile(id) {
    const response = await apiFetch('/explore/files/' + encodeURIComponent(id), { allow404: true });
    if (response.status !== 404) return response.json();
    return listingFromCabinetFile(id);
  }

  async function exploreFetchObject(id, key) {
    const response = await apiFetch(
      '/explore/files/' + encodeURIComponent(id) + '/object?key=' + encodeURIComponent(key),
      { allow404: true },
    );
    if (response.status !== 404) return response;
    return fetchCabinetObject(id, key);
  }

  /**
   * A tile-sized picture of a stored photograph, or null.
   *
   * The Worker shrinks it next to R2 (Cloudflare Images) and keeps the shrunk
   * copy in its cache, so a folder of photographs no longer pulls every
   * original to draw tiles. Null on any answer that is not a picture --
   * including a Worker that predates the route -- and the caller fetches the
   * original the way it always did. The answer may itself be the original
   * when the Worker has no Images binding; x-toolbox-thumb says which.
   */
  async function exploreFetchThumb(mediaId, edge) {
    if (!exploreMediaIdSafe(mediaId)) return null;
    let response;
    try {
      response = await apiFetch(
        '/explore/thumbs/' + encodeURIComponent(mediaId) + '?w=' + encodeURIComponent(edge || 320),
        { allow404: true, skipAccessPrompt: true },
      );
    } catch (_) {
      return null;
    }
    if (!response || !response.ok) return null;
    return response;
  }

  /**
   * Search every job's plain text on the server -- pin descriptions, picture
   * captions, the report's discussion, the customer -- and say which section
   * each hit came from. Null when the Worker predates the route; there is no
   * fallback, because reading every job from here is exactly what the text
   * exists to avoid.
   */
  async function exploreSearchText(query) {
    const response = await apiFetch('/explore/search?q=' + encodeURIComponent(query || ''), { allow404: true });
    if (response.status === 404) return null;
    return response.json();
  }

  /** One job's plain text, built from its components; null if unavailable. */
  async function exploreFetchJobText(id) {
    if (!exploreCustomerIdSafe(id)) return null;
    const response = await apiFetch('/explore/files/' + encodeURIComponent(id) + '/text', { allow404: true });
    if (response.status === 404) return null;
    return response;
    return response;
  }

  /**
   * Every job with where it is, for the map. The Worker places a job from
   * its index, and for a job whose index predates the coordinates it reads
   * the customer component -- read only, nothing rewritten. A Worker without
   * the route gives the ordinary listing, which carries coordinates only for
   * jobs synced since they were added to the index.
   */
  async function exploreMapJobs() {
    const response = await apiFetch('/explore/map', { allow404: true });
    if (response.status !== 404) return response.json();
    const listing = await exploreListFiles();
    const files = listing && Array.isArray(listing.files) ? listing.files : [];
    const jobs = files.map(function (row) {
        const job = {
          id: row.id,
          displayName: row.displayName || '',
          propertyAddress: row.propertyAddress || '',
          fieldWorkDate: row.fieldWorkDate || '',
          createdAt: row.createdAt || '',
        };
        if (row.deletedAt) job.deletedAt = row.deletedAt;
        if (typeof row.propertyAddressLat === 'number' && typeof row.propertyAddressLon === 'number') {
          job.lat = row.propertyAddressLat;
          job.lon = row.propertyAddressLon;
          job.from = 'index';
        }
        return job;
      });
    // The same order the Worker's route uses, through the back door's own
    // read route: the customer's picked address, then the Floor Survey base
    // point. Read only.
    const unplaced = jobs.filter(function (job) { return job.lat == null && exploreCustomerIdSafe(job.id); });
    await runWithLimit(unplaced, 4, async function (job) {
      try {
        const customer = await exploreReadComponent(job.id, 'customer');
        const picked = customer.ok ? indexPlace(customer.payload) : null;
        if (picked) {
          job.lat = picked.lat; job.lon = picked.lon; job.from = 'customer';
          return;
        }
        const floor = await exploreReadComponent(job.id, 'floor');
        const point = floor.ok ? basePointPlace(floor.payload) : null;
        if (point) {
          job.lat = point.lat; job.lon = point.lon; job.from = 'base-point';
        }
      } catch (_) {}
    });
    return { jobs: jobs };
  }

  /** Floor Survey's Base Point 1 GPS, latest capture across levels. */
  function basePointPlace(floor) {
    const layers = floor && floor.byCanvasId && typeof floor.byCanvasId === 'object' ? floor.byCanvasId : {};
    let best = null;
    let bestAt = -Infinity;
    Object.keys(layers).forEach(function (canvasId) {
      const gps = layers[canvasId] && layers[canvasId].bp1Gps;
      if (!gps) return;
      const place = indexPlace({ propertyAddressLat: gps.latitude, propertyAddressLon: gps.longitude });
      if (!place) return;
      const at = typeof gps.capturedAt === 'number' && Number.isFinite(gps.capturedAt) ? gps.capturedAt : 0;
      if (at >= bestAt) { best = place; bestAt = at; }
    });
    return best;
  }

  /**
   * Read one component for the back door, and ONLY through the back door.
   *
   * File Explorer reads the stored records to say what a job holds -- two
   * levels, 48 readings, surveyed Sep 29 -- rather than printing the record
   * at the investigator. That happens on a page view, which is exactly where
   * browsing must not quietly reach past the read-only explore route into
   * the working sync API the way exploreFetchObject's 404 fallback does.
   *
   * So this one does not fall back. A component the explore route cannot
   * serve is reported as unreadable and the screen says so, which is the
   * honest answer for a back door that is only supposed to look.
   *
   * ABSENT AND UNREADABLE ARE NOT THE SAME ANSWER, and this used to return
   * null for both. "No Floor Survey is stored for this job" and "the stored
   * Floor Survey could not be read" lead to opposite actions, and a recovery
   * copy that prints the first when the second is true is telling the reader
   * there was never anything to recover. So the result says which:
   *
   *   { ok: true, payload }             the component, decoded
   *   { ok: false, reason: 'absent' }   the Cabinet holds none
   *   { ok: false, reason: 'unreadable' } it holds one that will not decode
   */
  async function exploreReadComponent(id, name) {
    if (!exploreCustomerIdSafe(id)) return { ok: false, reason: 'absent' };
    const key = name === 'index'
      ? 'cf/' + id + '/index.json'
      : 'cf/' + id + '/' + name + '.json';
    const response = await apiFetch(
      '/explore/files/' + encodeURIComponent(id) + '/object?key=' + encodeURIComponent(key),
      { allow404: true },
    );
    if (response.status === 404) return { ok: false, reason: 'absent' };
    let payload;
    try {
      payload = await response.json();
    } catch (_) {
      return { ok: false, reason: 'unreadable' };
    }
    if (!payload || typeof payload !== 'object') {
      return { ok: false, reason: 'unreadable' };
    }
    return { ok: true, payload: payload };
  }

  async function exploreFetchArchive(id) {
    const response = await apiFetch('/explore/files/' + encodeURIComponent(id) + '/archive', { allow404: true });
    if (response.status !== 404) return response;
    return archiveFromCabinet(id);
  }

  function trashRetentionMs() {
    const days = window.ToolboxDB && Number(window.ToolboxDB.TRASH_RETENTION_DAYS);
    if (Number.isFinite(days) && days > 0) return days * 24 * 60 * 60 * 1000;
    return 120 * 24 * 60 * 60 * 1000;
  }

  function cabinetTrashPayload(trashed) {
    const stamp = new Date().toISOString();
    if (!trashed) {
      return { trashUpdatedAt: stamp, deletedAt: null, purgeAfter: null };
    }
    const purgeAfter = new Date(Date.now() + trashRetentionMs()).toISOString();
    return { trashUpdatedAt: stamp, deletedAt: stamp, purgeAfter: purgeAfter };
  }

  async function assertCanWriteCabinetTrash(remote, allowOwnLease) {
    if (!remote || !remote.id) {
      throw new SyncError('sync', 'That Customer File is not in the File Cabinet.');
    }
    if (!hasActiveCheckoutLease(remote)) return;
    if (!allowOwnLease) {
      throw new SyncError('checkout', 'This Customer File is checked out. Check it in before changing File Cabinet Trash.');
    }
    let identity = null;
    try {
      identity = await fetchAccessIdentity();
    } catch (_) {
      identity = null;
    }
    if (!identity || !checkoutOwnerMatches(remote.checkout, identity.email, getDeviceId())) {
      throw new SyncError('checkout', 'This Customer File is checked out on another device.');
    }
  }

  /**
   * Cloud trash/restore. Writes the trash component, then the index.
   * Does not download the Customer File and does not call DELETE.
   * purgeAfter is the date the file becomes eligible for cleanup. Nothing
   * deletes it automatically.
   * allowOwnLease lets the device that holds the checkout finish a delete
   * it already recorded. Any other lease is refused.
   */
  async function writeCabinetTrashState(id, trashed, options) {
    const allowOwnLease = !!(options && options.allowOwnLease);
    let remote = await getRemoteIndex(id);
    await assertCanWriteCabinetTrash(remote, allowOwnLease);
    const payload = cabinetTrashPayload(trashed);
    await putRemoteComponent(id, 'trash', payload);
    remote = await getRemoteIndex(id);
    await assertCanWriteCabinetTrash(remote, allowOwnLease);
    const next = Object.assign({}, remote, {
      deletedAt: payload.deletedAt,
      purgeAfter: payload.purgeAfter,
      trashUpdatedAt: payload.trashUpdatedAt,
    });
    await putRemoteIndex(next);
    const verified = await getRemoteIndex(id);
    const marked = !!(verified && verified.deletedAt);
    if (trashed && !marked) {
      throw new SyncError('incomplete', 'File Cabinet Trash was not saved. The file is still in the cabinet.');
    }
    if (!trashed && marked) {
      throw new SyncError('incomplete', 'File Cabinet restore was not saved.');
    }
    return verified;
  }

  /**
   * Move one unlocked cloud copy into File Cabinet Trash.
   * A copy still on this device is refused so the working file is not
   * discarded by a cabinet-only write.
   */
  async function trashCabinetCustomerFile(id) {
    const remote = await getRemoteIndex(id);
    await assertCanWriteCabinetTrash(remote, false);
    if (remote.deletedAt) return { ok: true, id: id, alreadyTrashed: true, remote: remote };

    const local = await window.ToolboxDB.getCustomerFile(id);
    if (local) {
      throw new SyncError(
        'checkout',
        'This Customer File is still on this device. Check it in or send it to the File Cabinet before deleting the cabinet copy.',
      );
    }

    const verified = await writeCabinetTrashState(id, true);
    return { ok: true, id: id, remote: verified, local: false };
  }

  /**
   * Having a copy is not permission. Holding the lease is.
   *
   * A Customer File created on a device and synced up had never been through
   * Check Out, so no lease existed for it -- and the whole working-authority
   * model only applies to files that have one. Tim set a job up on his
   * phone, synced it, and the iPad could then check it out with nothing to
   * refuse, because nothing was held. Neither device was wrong; the rule
   * simply did not reach the most common way a job starts.
   *
   * So a device that puts work into the Cabinet takes the lease on it. After
   * this there is one kind of local copy instead of two, and everything
   * already built applies to it: the server refuses a second device, Check
   * In releases and removes, and the held-elsewhere mark has something to
   * report.
   *
   * A failed claim never fails the sync -- the work is in the Cabinet, which
   * is what Sync Now promised -- but it is reported, because a device that
   * believes it is the authority and is not is the thing being fixed.
   */
  async function claimWorkingLease(record, remote, result) {
    if (!record || !record.id) return null;
    // Somebody already holds it: nothing to claim, and the push gate above
    // has already dealt with whether this device could write.
    if (remote && hasActiveCheckoutLease(remote)) return null;
    const pushed = ((result && result.components) || []).some(function (component) {
      return component && component.action === 'push';
    });
    if (!pushed) return null;
    try {
      const acquired = await acquireRemoteCheckout(record.id);
      await ensureCheckedOutFromCabinetMarker(record);
      return { ok: true, checkout: acquired && acquired.checkout };
    } catch (err) {
      // Another device claimed it between the push and here. Its copy is the
      // authority now; this one keeps its safety copy and stops pretending.
      return { ok: false, code: (err && err.code) || 'sync' };
    }
  }

  function exchangeReachedCabinet(result, hadRemote) {
    if (hadRemote) return true;
    if (!result) return false;
    if (result.checkoutBlocked) return true;
    return (result.components || []).some(function (component) {
      return component && (component.action === 'push' || component.action === 'pull');
    });
  }

  async function rememberCabinetMirror(id) {
    if (!id || !window.ToolboxDB || typeof window.ToolboxDB.noteCabinetMirror !== 'function') return;
    await window.ToolboxDB.noteCabinetMirror(id);
  }

  async function rememberMirrorsFromIndexes(localRecords, remoteIndexes) {
    const remoteIds = Object.create(null);
    (remoteIndexes || []).forEach(function (index) {
      if (index && index.id) remoteIds[index.id] = true;
    });
    const records = localRecords || [];
    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      if (!record || !record.id || !remoteIds[record.id]) continue;
      await rememberCabinetMirror(record.id);
    }
  }

  async function storeCabinetTrashIntent(record) {
    const fresh = await window.ToolboxDB.getCustomerFile(record && record.id);
    if (!fresh) throw new SyncError('sync', 'Customer File is not on this device.');
    if (!fresh.cabinetTrashRequestedAt) {
      fresh.cabinetTrashRequestedAt = new Date().toISOString();
      await window.ToolboxDB.saveCustomerFile(fresh);
    }
    return fresh;
  }

  async function remoteLeaseIsOwn(remote) {
    if (!hasActiveCheckoutLease(remote)) return false;
    let identity = null;
    try {
      identity = await fetchAccessIdentity();
    } catch (_) {
      identity = null;
    }
    if (!identity) return false;
    return checkoutOwnerMatches(remote.checkout, identity.email, getDeviceId());
  }

  /**
   * Decide local-only delete vs File Cabinet Trash from the live remote index.
   * Does not write intent and does not delete.
   * Offline, network, auth, and config failures are unknown. They are not a
   * no-remote result, including for records saved before cabinetMirroredAt
   * existed. Only a positive missing index may delete on this device.
   */
  async function resolveWorkingFileDelete(id) {
    const record = await window.ToolboxDB.getCustomerFile(id);
    if (!record || record.deletedAt) {
      throw new SyncError('sync', 'Customer File is not on this device.');
    }
    let remote = null;
    try {
      remote = await getRemoteIndex(id);
    } catch (err) {
      const code = err && err.code;
      if (code === 'config' || code === 'offline' || code === 'network' || code === 'auth') {
        return { action: 'pending-offline', id: id };
      }
      throw err;
    }
    if (!remote) return { action: 'local-only', id: id };
    if (hasActiveCheckoutLease(remote) && !(await remoteLeaseIsOwn(remote))) {
      return { action: 'foreign-checkout', id: id, remote: remote };
    }
    return { action: 'cabinet', id: id, remote: remote };
  }

  /**
   * Move a working Customer File that has a cabinet copy into File Cabinet Trash.
   * The local copy is removed only after deletedAt is confirmed. A foreign
   * checkout is refused without recording a trash intent. If the cabinet
   * cannot be reached, the intent is stored and the local file stays. That
   * includes a legacy local file with no mirror marker: unknown is not
   * evidence that no server copy exists.
   */
  async function moveWorkingFileToCabinetTrash(id) {
    const record = await window.ToolboxDB.getCustomerFile(id);
    if (!record || record.deletedAt) {
      throw new SyncError('sync', 'Customer File is not on this device.');
    }
    let remote = null;
    try {
      remote = await getRemoteIndex(id);
    } catch (err) {
      const code = err && err.code;
      if (code === 'offline' || code === 'network' || code === 'auth' || code === 'config') {
        await storeCabinetTrashIntent(record);
        throw new SyncError('incomplete', 'The File Cabinet could not be reached. This device\'s copy was kept.');
      }
      throw err;
    }
    if (!remote) return { ok: false, action: 'local-only', id: id };
    if (hasActiveCheckoutLease(remote) && !(await remoteLeaseIsOwn(remote))) {
      const err = new SyncError('checkout', 'This Customer File is checked out on another device.');
      err.checkout = remote.checkout;
      throw err;
    }
    if (remote.deletedAt) {
      if (hasActiveCheckoutLease(remote)) await releaseCheckoutAndVerify(id);
      const after = await getRemoteIndex(id);
      if (!after || !after.deletedAt || hasActiveCheckoutLease(after)) {
        throw new SyncError('incomplete', 'File Cabinet Trash was not confirmed. This device\'s copy was kept.');
      }
      await removeLocalWorkingCopyOnly(record);
      return { ok: true, id: id, remote: after, alreadyTrashed: true };
    }
    await storeCabinetTrashIntent(record);
    const pending = await window.ToolboxDB.getCustomerFile(id);
    return completePendingCabinetTrash(pending);
  }

  /**
   * Explicit delete of a checked-out Customer File.
   * Same path as any working file that has a cabinet copy: confirm Trash
   * on the server, release an own lease, then remove the local copy.
   */
  async function moveCheckedOutFileToCabinetTrash(id) {
    return moveWorkingFileToCabinetTrash(id);
  }

  async function completePendingCabinetTrash(source) {
    const id = source && source.id;
    const record = await window.ToolboxDB.getCustomerFile(id);
    if (!record || !record.cabinetTrashRequestedAt) {
      throw new SyncError('sync', 'No File Cabinet Trash request is recorded for this Customer File.');
    }
    let remote = await getRemoteIndex(id);
    if (!remote) {
      await removeLocalWorkingCopyOnly(record);
      const cleared = await window.ToolboxDB.getCustomerFile(id);
      if (cleared) {
        throw new SyncError('sync', 'The File Cabinet has no copy, but the local copy could not be cleared.');
      }
      return { ok: true, id: id, remote: null, action: 'local-only' };
    }
    await assertCanWriteCabinetTrash(remote, true);
    const synced = await syncOneRecord(record, remote);
    if (synced && synced.checkoutBlocked) {
      throw new SyncError('checkout', 'Could not save this Customer File to the File Cabinet. It stays on this device.');
    }
    const saved = await window.ToolboxDB.getCustomerFile(id);
    if (!saved) {
      throw new SyncError('sync', 'Customer File is no longer on this device.');
    }
    await verifyRemoteCabinetCopy(saved);
    const verified = await writeCabinetTrashState(id, true, { allowOwnLease: true });
    if (!verified || !verified.deletedAt) {
      throw new SyncError('incomplete', 'File Cabinet Trash was not confirmed. This device\'s copy was kept.');
    }
    if (hasActiveCheckoutLease(verified)) {
      await releaseCheckoutAndVerify(id);
    }
    const after = await getRemoteIndex(id);
    if (!after || !after.deletedAt || hasActiveCheckoutLease(after)) {
      throw new SyncError('incomplete', 'File Cabinet Trash was not confirmed. This device\'s copy was kept.');
    }
    await removeLocalWorkingCopyOnly(saved);
    const still = await window.ToolboxDB.getCustomerFile(id);
    if (still) {
      throw new SyncError('sync', 'File Cabinet Trash is confirmed, but the local copy could not be cleared.');
    }
    return { ok: true, id: id, remote: after, sync: synced };
  }

  /**
   * Permanently delete one Customer File that is already in File Cabinet Trash.
   * Age does not matter. An active checkout is refused. Referenced media is
   * deleted by the Worker with the file.
   */
  async function permanentlyDeleteCabinetCustomerFile(id) {
    const fresh = await getRemoteIndex(id);
    if (!fresh || !fresh.deletedAt) {
      throw new SyncError('sync', 'That Customer File is not in File Cabinet Trash.');
    }
    if (hasActiveCheckoutLease(fresh)) {
      throw new SyncError('checkout', 'This Customer File is checked out. It stays in Trash.');
    }
    await deleteRemoteCustomerFile(id);
    const local = await window.ToolboxDB.getCustomerFile(id);
    if (local && typeof window.ToolboxDB.removeLocalWorkingCopy === 'function') {
      await window.ToolboxDB.removeLocalWorkingCopy([local]);
    }
    return { ok: true, id: id };
  }

  /**
   * Destroy one cloud-only Customer File outright.
   *
   * Tim, on two dead jobs: "I want to delete I don't need them to go to a
   * trashcan." The Cabinet's own rule is that Trash is the boundary -- the
   * Worker refuses to purge a Customer File whose index is still live, and
   * that refusal is deliberate, so a wrong tap cannot destroy a job and its
   * photographs in one motion.
   *
   * So the guard is satisfied rather than removed: this walks the file
   * through Trash and out the other side as one action, under one
   * confirmation that says it cannot be undone. Both halves are verified,
   * and a file that reaches Trash but cannot be purged stays in Trash,
   * recoverable, rather than being reported as gone.
   */
  async function destroyCabinetCustomerFile(id) {
    const moved = await trashCabinetCustomerFile(id);
    const purged = await permanentlyDeleteCabinetCustomerFile(id);
    const after = await getRemoteIndex(id);
    if (after) {
      throw new SyncError('incomplete',
        'That Customer File is in File Cabinet Trash but was not destroyed. It can still be restored.');
    }
    return { ok: true, id: id, viaTrash: !(moved && moved.alreadyTrashed), purged: purged };
  }

  /**
   * Return one File Cabinet Trash item to the normal cabinet.
   * Does not Check Out and does not download the file.
   * A pending delete on this device is cancelled so Sync does not trash it again.
   */
  async function restoreCabinetCustomerFile(id) {
    const remote = await getRemoteIndex(id);
    await assertCanWriteCabinetTrash(remote, false);
    if (!remote.deletedAt) return { ok: true, id: id, alreadyActive: true, remote: remote };

    const local = await window.ToolboxDB.getCustomerFile(id);
    if (local && !local.deletedAt && !local.cabinetTrashRequestedAt) {
      throw new SyncError('checkout', 'This Customer File is still on this device.');
    }
    const verified = await writeCabinetTrashState(id, false);
    if (local && local.cabinetTrashRequestedAt) {
      delete local.cabinetTrashRequestedAt;
      delete local.deletedAt;
      delete local.purgeAfter;
      local.trashUpdatedAt = verified && verified.trashUpdatedAt;
      await window.ToolboxDB.saveCustomerFile(local);
    } else if (local && local.deletedAt && window.ToolboxDB.restoreCustomerFile) {
      await window.ToolboxDB.restoreCustomerFile(id);
    }
    return { ok: true, id: id, remote: verified, local: !!local };
  }

  /**
   * Permanent delete of cabinet indexes that are already in Trash.
   * Skips anything without deletedAt and anything with a checkout lease.
   * Removes a matching local row only after the cabinet delete succeeds.
   */
  async function emptyCabinetTrash() {
    const cabinet = await listRemoteCabinet();
    const deleted = [];
    const skipped = [];
    const files = cabinet.files || [];
    for (let i = 0; i < files.length; i++) {
      const listed = files[i];
      if (!listed || !listed.id || !listed.deletedAt) continue;
      const fresh = await getRemoteIndex(listed.id);
      if (!fresh || !fresh.deletedAt) {
        skipped.push({ id: listed.id, reason: 'not-trashed' });
        continue;
      }
      if (hasActiveCheckoutLease(fresh)) {
        skipped.push({ id: listed.id, reason: 'checkout' });
        continue;
      }
      await deleteRemoteCustomerFile(listed.id);
      deleted.push(listed.id);
      const local = await window.ToolboxDB.getCustomerFile(listed.id);
      if (local && typeof window.ToolboxDB.removeLocalWorkingCopy === 'function') {
        await window.ToolboxDB.removeLocalWorkingCopy([local]);
      }
    }
    return { ok: true, deleted: deleted, skipped: skipped };
  }

  /**
   * Local deletedAt rows that File Cabinet Trash does not already own.
   * browse === null means the cabinet list could not be read; keep every
   * local deleted row recoverable rather than hiding it.
   */
  function filterUnsyncedLocalTrash(records, browse) {
    const list = (records || []).filter(function (record) { return record && record.deletedAt; });
    if (!browse) return list;
    const owned = Object.create(null);
    (browse.entries || []).forEach(function (entry) {
      if (entry && entry.id && entry.deletedAt) owned[entry.id] = true;
    });
    (browse.purged || []).forEach(function (entry) {
      const id = entry && (entry.id || entry);
      if (typeof id === 'string' && id) owned[id] = true;
    });
    return list.filter(function (record) { return !owned[record.id]; });
  }

  async function probeCabinetForLocalTrash() {
    if (!syncApiBase()) return null;
    try {
      return await browseCabinet({ skipAccessPrompt: true });
    } catch (_) {
      return null;
    }
  }

  /**
   * Engineer lookbook share — Access-gated create/upload/finalize.
   * Public GET /lookbook/{token}/ is served without a JWT (Access path bypass).
   */
  async function createLookbook(meta) {
    const response = await apiFetch('/lookbook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(meta || {}),
    });
    return response.json();
  }

  async function uploadLookbookFile(token, relativePath, body, contentType) {
    const path = '/lookbook/' + encodeURIComponent(token) + '/files/' +
      String(relativePath || '').split('/').map(encodeURIComponent).join('/');
    const response = await apiFetch(path, {
      method: 'PUT',
      headers: {
        'content-type': contentType || 'application/octet-stream',
        'x-toolbox-encoding': 'raw',
      },
      body: body,
    });
    return response.json();
  }

  async function finalizeLookbook(token, payload) {
    const response = await apiFetch('/lookbook/' + encodeURIComponent(token) + '/finalize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload || {}),
    });
    return response.json();
  }

  /**
   * Sandia Geo Drop Box -- a 14-day download page for a job's files. Access-gated create, upload,
   * finalize and remove; the public page is served without sign-in under lookbook/{token}/.
   * A file goes up in fixed-size parts (R2 multipart) so one that is bigger than a single request
   * can carry still arrives whole. Each part is retried a few times before the whole send fails.
   */
  async function dropCreate(meta) {
    const body = Object.assign({}, meta || {}, { kind: 'drop' });
    const response = await apiFetch('/lookbook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.json();
  }

  async function dropUploadFile(token, name, blob, contentType, onProgress) {
    const base = '/lookbook/' + encodeURIComponent(token) + '/uploads/' + encodeURIComponent(name);
    const startRes = await apiFetch(base, {
      method: 'POST',
      headers: { 'content-type': contentType || blob.type || 'application/octet-stream' },
    });
    const started = await startRes.json();
    const partBytes = started.partBytes || 8 * 1024 * 1024;
    const total = blob.size;
    const parts = [];
    let sent = 0;
    for (let at = 0, n = 1; at < total; at += partBytes, n += 1) {
      const chunk = blob.slice(at, Math.min(total, at + partBytes));
      let part = null;
      for (let attempt = 1; attempt <= 3 && !part; attempt += 1) {
        try {
          const res = await apiFetch(base + '?uploadId=' + encodeURIComponent(started.uploadId) + '&part=' + n, {
            method: 'PUT',
            headers: { 'content-type': 'application/octet-stream' },
            body: chunk,
            timeoutMs: 180000,
          });
          part = await res.json();
        } catch (err) {
          if (attempt === 3 || (err && (err.code === 'auth' || err.code === 'config'))) throw err;
          await new Promise(function (resolve) { setTimeout(resolve, 600 * attempt); });
        }
      }
      parts.push({ partNumber: part.partNumber, etag: part.etag });
      sent += chunk.size;
      if (typeof onProgress === 'function') onProgress(sent, total);
    }
    if (!parts.length) throw new SyncError('input', 'The file is empty.');
    const doneRes = await apiFetch(base + '/complete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uploadId: started.uploadId, parts: parts }),
    });
    const done = await doneRes.json();
    return { name: started.name, bytes: done.bytes };
  }

  async function dropFinalize(token, payload) {
    const response = await apiFetch('/lookbook/' + encodeURIComponent(token) + '/finalize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload || {}),
    });
    return response.json();
  }

  async function dropRemove(token) {
    const response = await apiFetch('/lookbook/' + encodeURIComponent(token), { method: 'DELETE' });
    return response.json();
  }

  window.ToolboxSync = {
    COMPONENTS: COMPONENTS,
    REMOTE_PULL_EPOCH: REMOTE_PULL_EPOCH,
    syncApiBase: syncApiBase,
    getDeviceId: getDeviceId,
    componentRevision: componentRevision,
    buildIndex: buildIndex,
    extractComponent: extractComponent,
    applyComponent: applyComponent,
    chooseSide: chooseSide,
    isDefaultShellComponent: isDefaultShellComponent,
    isMeaningfulComponentPayload: isMeaningfulComponentPayload,
    mediaIdsForComponent: mediaIdsForComponent,
    planMediaIds: planMediaIds,
    distressPhotoIds: distressPhotoIds,
    travelDistressMediaIds: travelDistressMediaIds,
    quickCaptureMediaIds: quickCaptureMediaIds,
    jobWalkVideoMediaIds: jobWalkVideoMediaIds,
    distressMediaIdsForPush: distressMediaIdsForPush,
    distressMediaIdsForPull: distressMediaIdsForPull,
    thumbMediaKey: thumbMediaKey,
    uploadJobWalkVideos: function (id) {
      return enqueueSyncWork(function () { return uploadJobWalkVideos(id); });
    },
    downloadTaggedQuickCapture: function (id) {
      return enqueueSyncWork(function () { return downloadTaggedQuickCapture(id); });
    },
    /** Full-size bytes of one Cabinet photo for looking at, nothing stored. */
    fetchRemotePhoto: function (mediaId) { return getRemoteMediaDataUrl(mediaId); },
    downloadJobWalkVideo: function (customerFileId, videoId) {
      return enqueueSyncWork(function () { return downloadJobWalkVideo(customerFileId, videoId); });
    },
    storeQuickCaptureThumbnail: storeQuickCaptureThumbnail,
    materializeQuickCaptureThumbs: materializeQuickCaptureThumbs,
    distressCheckpointMediaIds: distressCheckpointMediaIds,
    reportMediaIds: reportMediaIds,
    SyncError: SyncError,
    syncNow: function (options) {
      return enqueueSyncWork(function () { return syncNow(options); });
    },
    syncNowMessage: describeSyncSuccess,
    flushQuietSync: flushQuietSync,
    noteLocalSave: noteLocalSave,
    refreshLocalCheckoutLocks: refreshLocalCheckoutLocks,
    heldElsewhere: heldElsewhere,
    heldElsewhereLabel: heldElsewhereLabel,
    isCheckedOutElsewhere: isCheckedOutElsewhere,
    foreignCheckoutLabel: foreignCheckoutLabel,
    browseCabinet: browseCabinet,
    checkOutCustomerFile: function (id) {
      return enqueueSyncWork(function () { return checkOutCustomerFile(id); });
    },
    /**
     * Explicit recovery: bring a job onto this device that another device
     * still names itself the holder of.
     *
     * The holder is not asked, because the reason to do this is that it
     * cannot answer -- lost, broken, or wiped. Everything after the lease
     * changes hands is an ordinary Check Out, so there is no second path
     * through materialization to keep in step with the first. The old
     * device, if it ever comes back, learns on its next Cabinet listing
     * that the job is held elsewhere and goes read-only, which is the
     * behaviour that already exists.
     */
    takeOverCustomerFile: function (id) {
      return enqueueSyncWork(function () {
        return checkOutCustomerFile(id, { takeOver: true });
      });
    },
    onSyncProgress: onSyncProgress,
    noteForeignMarks: noteForeignMarks,
    clearForeignLock: clearForeignLock,
    restoreDeviceId: restoreDeviceId,
    persistForeignCheckoutMarks: persistForeignCheckoutMarks,
    useDirectSave: useDirectSave,
    seedForeignLocksFromLocalCopies: seedForeignLocksFromLocalCopies,
    describeMissingMedia: describeMissingMedia,
    sendToFileCabinet: function (id) {
      return enqueueSyncWork(function () { return sendToFileCabinet(id); });
    },
    checkInCustomerFile: function (id) {
      return enqueueSyncWork(function () { return checkInCustomerFile(id); });
    },
    isCheckedOutFromCabinet: isCheckedOutFromCabinet,
    acquireRemoteCheckout: acquireRemoteCheckout,
    releaseRemoteCheckout: releaseRemoteCheckout,
    fetchAccessIdentity: fetchAccessIdentity,
    ensureAccessSession: ensureAccessSession,
    probeAccessSession: probeAccessSession,
    createLookbook: createLookbook,
    uploadLookbookFile: uploadLookbookFile,
    finalizeLookbook: finalizeLookbook,
    dropCreate: dropCreate,
    dropUploadFile: dropUploadFile,
    dropFinalize: dropFinalize,
    dropRemove: dropRemove,
    deleteRemoteCustomerFile: deleteRemoteCustomerFile,
    exploreListFiles: exploreListFiles,
    exploreListCustomerFile: exploreListCustomerFile,
    exploreFetchObject: exploreFetchObject,
    exploreFetchThumb: exploreFetchThumb,
    exploreSearchText: exploreSearchText,
    exploreFetchJobText: exploreFetchJobText,
    exploreMapJobs: exploreMapJobs,
    exploreReadComponent: exploreReadComponent,
    exploreFetchArchive: exploreFetchArchive,
    trashCabinetCustomerFile: trashCabinetCustomerFile,
    destroyCabinetCustomerFile: destroyCabinetCustomerFile,
    resolveWorkingFileDelete: function (id) {
      return enqueueSyncWork(function () { return resolveWorkingFileDelete(id); });
    },
    moveWorkingFileToCabinetTrash: function (id) {
      return enqueueSyncWork(function () { return moveWorkingFileToCabinetTrash(id); });
    },
    moveCheckedOutFileToCabinetTrash: function (id) {
      return enqueueSyncWork(function () { return moveCheckedOutFileToCabinetTrash(id); });
    },
    permanentlyDeleteCabinetCustomerFile: permanentlyDeleteCabinetCustomerFile,
    restoreCabinetCustomerFile: restoreCabinetCustomerFile,
    emptyCabinetTrash: emptyCabinetTrash,
    filterUnsyncedLocalTrash: filterUnsyncedLocalTrash,
    probeCabinetForLocalTrash: probeCabinetForLocalTrash,
    // test helpers
    _test: {
      pickCustomerFields: pickCustomerFields,
      newerIso: newerIso,
      dataUrlToBytes: dataUrlToBytes,
      bytesToDataUrl: bytesToDataUrl,
      putRemoteMedia: putRemoteMedia,
      getRemoteMediaDataUrl: getRemoteMediaDataUrl,
      putLocalMedia: putLocalMedia,
      shellForRemotePull: shellForRemotePull,
      decideComponentAction: decideComponentAction,
      compareInventories: compareInventories,
      mediaIdsFromPayload: mediaIdsFromPayload,
      distressMediaIdsForPush: distressMediaIdsForPush,
      distressMediaIdsForPull: distressMediaIdsForPull,
      travelDistressMediaIds: travelDistressMediaIds,
      quickCaptureMediaIds: quickCaptureMediaIds,
      jobWalkVideoMediaIds: jobWalkVideoMediaIds,
      stampComponentRevision: stampComponentRevision,
      isDefaultCustomerShellFields: isDefaultCustomerShellFields,
      isDefaultPlansShellPayload: isDefaultPlansShellPayload,
      isDefaultDistressShellPayload: isDefaultDistressShellPayload,
      isDefaultFloorShellPayload: isDefaultFloorShellPayload,
      checkoutOwnerMatches: checkoutOwnerMatches,
      reliableDeviceLabel: reliableDeviceLabel,
      queueLocalSaveForQuietSync: queueLocalSaveForQuietSync,
      readForeignLocks: readForeignLocks,
      displayNameFromRecord: displayNameFromRecord,
      fieldWorkSurveyDate: fieldWorkSurveyDate,
      CABINET_SEARCH_FIELDS: CABINET_SEARCH_FIELDS,
      syncOneRecord: syncOneRecord,
      uploadJobWalkVideos: uploadJobWalkVideos,
      downloadTaggedQuickCapture: downloadTaggedQuickCapture,
      downloadJobWalkVideo: downloadJobWalkVideo,
      materializeQuickCaptureThumbs: materializeQuickCaptureThumbs,
      thumbMediaKey: thumbMediaKey,
      ensureRemoteMedia: ensureRemoteMedia,
    },
  };
})();
