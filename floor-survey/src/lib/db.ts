/**
 * Toolbox host persistence for Floor Survey.
 *
 * Customer File (toolbox IDB) is the job + plan identity.
 * Floor Survey–specific data lives on record.floorSurvey (byCanvasId[canvasId]).
 * Plan bytes are never stored here — hydrated from ToolboxDB media for render only.
 */
import type { Bp1Gps, Floor, ProjectMeta, SurveyPoint } from "./types";

declare global {
  interface Window {
    ToolboxDB: {
      getCustomerFile(id: string): Promise<any>;
      saveCustomerFile(record: any): Promise<any>;
      getMedia(id: string): Promise<string | null>;
      putMedia(id: string, value: string): Promise<string>;
      deleteMedia(id: string): Promise<boolean>;
    };
    ToolboxPlanSetup: {
      ensurePlanSetup(record: any): boolean;
      ensureFloorSurvey(record: any): boolean;
      ensureFloorSurveyCanvasRef(record: any, canvasId: string): boolean;
      canvasById(record: any, canvasId: string): any;
      contourLayer(canvas: any): any;
      setContourLayer(
        record: any,
        canvasId: string,
        layer: {
          id: string;
          width: number;
          height: number;
          createdAt?: string;
          surveyDate?: string | null;
          pointCount?: number;
          areaName?: string;
        },
      ): { canvas: any; retired: string | null } | null;
      clearContourLayer(record: any, canvasId: string): { canvas: any; retired: string | null } | null;
    };
    ToolboxFloorSurveys?: {
      listSurveys(record: any): Array<{ surveyId: string; date: string; working: boolean; readings: number }>;
      startSurvey(record: any, date: string): string;
      switchSurvey(record: any, surveyId: string): string;
      isWorkingEpoch(floorSurvey: any, epochId: string | null | undefined): boolean;
    };
    ToolboxPlanImage?: {
      newPlanId(): string;
    };
    ToolboxApp?: {
      customerIdentity?: {
        displayName(record: any): string;
        displayAddress(record: any): string;
      };
    };
  }
}

type FloorLayer = {
  canvasId: string;
  boundary: Array<{ x: number; y: number }>;
  areas?: Floor["areas"];
  scale?: Floor["scale"];
  createdAt: number;
  updatedAt: number;
  highPinDx?: number;
  highPinDy?: number;
  lowPinDx?: number;
  lowPinDy?: number;
  notes?: Floor["notes"];
  transitions?: Floor["transitions"];
  transitionGroupAverages?: Floor["transitionGroupAverages"];
  exclusions?: Floor["exclusions"];
  planTransform?: Floor["planTransform"];
  points: SurveyPoint[];
  /** GPS captured at BP1 establishment — for Report Builder later. */
  bp1Gps?: Bp1Gps;
  /**
   * One current field-evidence PDF for this canvas. Bytes live in Toolbox
   * media under this id; each successful Save overwrites those bytes.
   */
  recoveryPdfMediaId?: string;
  recoveryPdfUpdatedAt?: string;
};

type FloorSurveyRoot = {
  id: string;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
  byCanvasId: Record<string, FloorLayer>;
  inspectionDate?: string;
  surveyNotes?: string;
  customSurfaces?: string[];
  lastExportedAt?: number;
};

let activeCustomerFileId: string | null = null;

export function setHostCustomerFileId(id: string | null) {
  activeCustomerFileId = id;
}

export function getHostCustomerFileId() {
  return activeCustomerFileId;
}

function requireCfId(explicit?: string) {
  const id = explicit || activeCustomerFileId;
  if (!id) throw new Error("Floor Survey host: no Customer File id");
  return id;
}

async function loadRecord(cfId: string) {
  const record = await window.ToolboxDB.getCustomerFile(cfId);
  if (!record) throw new Error("Customer File not found");
  window.ToolboxPlanSetup.ensurePlanSetup(record);
  return record;
}

async function saveRecord(record: any) {
  record.updatedAt = new Date().toISOString();
  if (record.floorSurvey) {
    record.floorSurvey.updatedAt = record.updatedAt;
  }
  await window.ToolboxDB.saveCustomerFile(record);
  return record;
}

function displayName(record: any) {
  if (window.ToolboxApp?.customerIdentity?.displayName) {
    return window.ToolboxApp.customerIdentity.displayName(record);
  }
  const name = ((record.firstName || "") + " " + (record.lastName || "")).trim();
  return name || "Customer File";
}

function displayAddress(record: any) {
  if (window.ToolboxApp?.customerIdentity?.displayAddress) {
    return window.ToolboxApp.customerIdentity.displayAddress(record);
  }
  return (record.propertyAddress || "").trim();
}

/**
 * The survey a read or write is aimed at. Undefined / blank / the working
 * survey's id is the survey being worked on, exactly as before. Another
 * survey's id is that survey, kept beside the working one. An id that names
 * nothing gives null, so a slide never silently draws the wrong survey.
 */
function surveyMap(record: any, epochId?: string | null): Record<string, FloorLayer> | null {
  const fs = record.floorSurvey as FloorSurveyRoot & { otherSurveys?: any[] };
  const api = window.ToolboxFloorSurveys;
  if (!epochId || !api || api.isWorkingEpoch(fs, epochId)) return fs.byCanvasId;
  const hit = (fs.otherSurveys || []).find((s: any) => s && (s.surveyId === epochId || s.id === epochId));
  if (!hit) return null;
  if (!hit.byCanvasId || typeof hit.byCanvasId !== "object") hit.byCanvasId = {};
  return hit.byCanvasId;
}

function ensureLayer(record: any, canvasId: string, epochId?: string | null): FloorLayer {
  const working = !epochId || !window.ToolboxFloorSurveys || window.ToolboxFloorSurveys.isWorkingEpoch(record.floorSurvey, epochId);
  if (working) window.ToolboxPlanSetup.ensureFloorSurveyCanvasRef(record, canvasId);
  // A survey that is not on the file reads as an empty level and is never attached.
  const map = surveyMap(record, epochId) ?? {};
  const fs = { byCanvasId: map } as unknown as FloorSurveyRoot;
  let layer = fs.byCanvasId[canvasId];
  if (!layer || typeof layer !== "object") {
    const now = Date.now();
    layer = {
      canvasId,
      boundary: [],
      points: [],
      createdAt: now,
      updatedAt: now,
    };
    fs.byCanvasId[canvasId] = layer;
  }
  if (!Array.isArray(layer.boundary)) layer.boundary = [];
  if (!Array.isArray(layer.points)) layer.points = [];
  if (typeof layer.createdAt !== "number") layer.createdAt = Date.now();
  if (typeof layer.updatedAt !== "number") layer.updatedAt = Date.now();
  layer.canvasId = canvasId;
  return layer;
}

function layerToFloor(
  record: any,
  canvas: any,
  layer: FloorLayer,
  planDataUrl: string | undefined,
  order: number,
): Floor {
  const plan = canvas.plan;
  return {
    id: canvas.id,
    projectId: record.id,
    name: canvas.name || "Floor Plan",
    order,
    planDataUrl,
    planWidth: plan?.width,
    planHeight: plan?.height,
    boundary: Array.isArray(layer.boundary) ? layer.boundary : [],
    areas: layer.areas,
    scale: layer.scale,
    createdAt: layer.createdAt,
    updatedAt: layer.updatedAt,
    highPinDx: layer.highPinDx,
    highPinDy: layer.highPinDy,
    lowPinDx: layer.lowPinDx,
    lowPinDy: layer.lowPinDy,
    notes: layer.notes,
    transitions: layer.transitions,
    transitionGroupAverages: layer.transitionGroupAverages,
    exclusions: layer.exclusions,
    planTransform: layer.planTransform,
    bp1Gps: layer.bp1Gps,
  };
}

function persistFloorFields(layer: FloorLayer, floor: Floor) {
  layer.boundary = floor.boundary || [];
  layer.areas = floor.areas;
  layer.scale = floor.scale;
  layer.highPinDx = floor.highPinDx;
  layer.highPinDy = floor.highPinDy;
  layer.lowPinDx = floor.lowPinDx;
  layer.lowPinDy = floor.lowPinDy;
  layer.notes = floor.notes;
  layer.transitions = floor.transitions;
  layer.transitionGroupAverages = floor.transitionGroupAverages;
  layer.exclusions = floor.exclusions;
  layer.planTransform = floor.planTransform;
  layer.bp1Gps = floor.bp1Gps;
  layer.updatedAt = Date.now();
  // Never persist planDataUrl / dimensions — CF canvas owns the plan.
}

export function uid(prefix?: string) {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return prefix ? `${prefix}-${crypto.randomUUID()}` : crypto.randomUUID();
  }
  const bare = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  return prefix ? `${prefix}-${bare}` : bare;
}

// ---- Projects (Customer File as job identity) ----

export async function listProjects(): Promise<ProjectMeta[]> {
  // Host mode has no project list.
  return [];
}
export async function listTrashedProjects(): Promise<ProjectMeta[]> {
  return [];
}
export async function trashProject(_id: string) {}
export async function restoreProject(_id: string) {}
export async function deleteProject(_id: string) {}

export async function getProject(id: string): Promise<ProjectMeta | undefined> {
  const record = await loadRecord(id);
  const fs = record.floorSurvey as FloorSurveyRoot;
  return {
    id: record.id,
    name: displayName(record),
    address: displayAddress(record),
    client: "",
    inspector: "",
    inspectionDate: fs.inspectionDate || "",
    notes: fs.surveyNotes || "",
    createdAt: Date.parse(record.createdAt) || Date.now(),
    updatedAt: Date.parse(record.updatedAt) || Date.now(),
    lastExportedAt: fs.lastExportedAt,
    customSurfaces: fs.customSurfaces,
  };
}

export async function saveProject(p: ProjectMeta) {
  const record = await loadRecord(p.id);
  const fs = record.floorSurvey as FloorSurveyRoot;
  fs.inspectionDate = p.inspectionDate || "";
  fs.surveyNotes = p.notes || "";
  fs.customSurfaces = p.customSurfaces;
  if (p.lastExportedAt != null) fs.lastExportedAt = p.lastExportedAt;
  await saveRecord(record);
}

export async function markProjectExported(id: string) {
  const record = await loadRecord(id);
  (record.floorSurvey as FloorSurveyRoot).lastExportedAt = Date.now();
  await saveRecord(record);
}

// ---- Several surveys on one Customer File ----

export type SurveyChip = { surveyId: string; date: string; working: boolean; readings: number };

/** Every survey on this file, oldest first. One entry when there is only the working survey. */
export async function listSurveys(projectId: string): Promise<SurveyChip[]> {
  const record = await loadRecord(projectId);
  return window.ToolboxFloorSurveys ? window.ToolboxFloorSurveys.listSurveys(record) : [];
}

/** Start another survey, dated, on the same plan. The working survey is kept whole. */
export async function startSurvey(projectId: string, isoDate: string) {
  const api = window.ToolboxFloorSurveys;
  if (!api) throw new Error("Several surveys are not available in this build.");
  const record = await loadRecord(projectId);
  api.startSurvey(record, isoDate);
  await saveRecord(record);
}

/** Make another survey the working one. */
export async function switchSurvey(projectId: string, surveyId: string) {
  const api = window.ToolboxFloorSurveys;
  if (!api) throw new Error("Several surveys are not available in this build.");
  const record = await loadRecord(projectId);
  api.switchSurvey(record, surveyId);
  await saveRecord(record);
}

// ---- Floors (CF canvases) ----

export async function listFloors(projectId: string, epochId?: string | null): Promise<Floor[]> {
  const record = await loadRecord(projectId);
  const canvases = record.planSetup?.canvases || [];
  const floors: Floor[] = [];
  for (let i = 0; i < canvases.length; i++) {
    const canvas = canvases[i];
    if (!canvas?.id) continue;
    const layer = ensureLayer(record, canvas.id, epochId);
    let planDataUrl: string | undefined;
    if (canvas.plan?.id) {
      planDataUrl = (await window.ToolboxDB.getMedia(canvas.plan.id)) || undefined;
    }
    floors.push(layerToFloor(record, canvas, layer, planDataUrl, i));
  }
  // Do not saveRecord here — avoiding a read/modify/write clobber if Customer
  // File canvases change while Floor Survey is hydrating plan media.
  // Empty layers persist on the first saveFloor / savePoint.
  return floors;
}

/**
 * Reset label positions: the labels and the pins, in one write, and NOTHING
 * else.
 *
 * The reset clears the reading labels AND the High/Low pin offsets. Those were
 * two unawaited whole-Customer-File writes -- the label batch and a saveFloor
 * -- and the floor save loaded the record before the batch landed, so it wrote
 * the OLD points back over it.
 *
 * It must not go through persistFloorFields. That copies boundary, areas,
 * scale, notes, transitions, transitionGroupAverages, exclusions,
 * planTransform and bp1Gps off the in-memory floor, which is right when the
 * field app has just edited one of them and wrong for a button that only moves
 * chrome: a stale in-memory copy would be written over the stored transitions,
 * which are the correction data. An earlier version of this comment claimed
 * only the offsets were assigned while the code called persistFloorFields.
 * It did not, and the claim is the dangerous half.
 *
 * Six fields, named one at a time, on the freshly loaded record.
 */
export async function resetFloorPresentation(
  floor: Floor,
  pointIds: string[],
): Promise<Floor | null> {
  const cfId = floor.projectId || requireCfId();
  const record = await loadRecord(cfId);
  if (!window.ToolboxPlanSetup.canvasById(record, floor.id)) {
    console.warn("Floor Survey: refusing to save unknown canvas", floor.id);
    return null;
  }
  const layer = ensureLayer(record, floor.id);
  const ids = new Set(pointIds);
  layer.points = layer.points.map((p: SurveyPoint) =>
    (ids.has(p.id) ? { ...p, labelDx: undefined, labelDy: undefined } : p));
  layer.highPinDx = undefined;
  layer.highPinDy = undefined;
  layer.lowPinDx = undefined;
  layer.lowPinDy = undefined;
  layer.updatedAt = Date.now();
  await saveRecord(record);
  // Hand back the level as it NOW stands, so a host that persists on the
  // refresh writes what is already on disk rather than the copy it has been
  // holding. A host told `cleared` -- the in-memory floor with the offsets
  // taken off -- would write its own stale notes and transitions back over a
  // newer stored edit, which is how a manualDeltaOverride set after the
  // controls mounted disappeared on a label reset.
  const canvas = window.ToolboxPlanSetup.canvasById(record, floor.id);
  return layerToFloor(record, canvas, layer, floor.planDataUrl, floor.order ?? 0);
}

export async function saveFloor(f: Floor, epochId?: string | null) {
  const record = await loadRecord(f.projectId || requireCfId());
  if (!window.ToolboxPlanSetup.canvasById(record, f.id)) {
    // Do not create CF canvases from Floor Survey.
    console.warn("Floor Survey: refusing to save unknown canvas", f.id);
    return;
  }
  // A survey that is not on the file has nowhere to be saved to.
  if (epochId && surveyMap(record, epochId) === null) return;
  const layer = ensureLayer(record, f.id, epochId);
  persistFloorFields(layer, f);
  await saveRecord(record);
}

export async function deleteFloor(_id: string) {
  // Customer File owns canvases — Floor Survey must not delete levels.
  console.warn("Floor Survey host: canvas delete is owned by Customer File");
}

// ---- Points ----

export async function listPoints(floorId: string, epochId?: string | null): Promise<SurveyPoint[]> {
  const cfId = requireCfId();
  const record = await loadRecord(cfId);
  const layer = ensureLayer(record, floorId, epochId);
  return (layer.points || []).slice().sort((a, b) => a.index - b.index);
}

/**
 * Move a reading's LABEL. Never its reading.
 *
 * savePoint replaces the whole stored point, which is right when the Data tab
 * edits a measurement and wrong for anything that only moves chrome around.
 * The Topo tab is handed CORRECTED points -- that is what the topo shows --
 * so when its label handlers took a point out of the array they were given
 * and sent the whole thing to savePoint, the normalized value was written
 * back into storage as though it had been measured. Moving one label turned
 * a 8.7 inch reading into 10.0.
 *
 * Stored readings are raw. Only the two offsets are written here, straight
 * onto whatever is on disk, so the value and the transition association on
 * the stored point are the ones that come back.
 */
export async function savePointLabelOffset(
  floorId: string,
  id: string,
  labelDx: number | undefined,
  labelDy: number | undefined,
) {
  const cfId = requireCfId();
  const record = await loadRecord(cfId);
  const layer = ensureLayer(record, floorId);
  const idx = layer.points.findIndex((x: SurveyPoint) => x.id === id);
  if (idx < 0) return;
  const stored = layer.points[idx];
  layer.points[idx] = { ...stored, labelDx, labelDy };
  layer.updatedAt = Date.now();
  await saveRecord(record);
}

/**
 * The same, for several readings at once.
 *
 * Reset label positions clears every offset on the level. Called one reading
 * at a time, each call loads the whole Customer File, changes its own point
 * and writes the file back -- so the writes race each other and the last one
 * wins, leaving most of the offsets exactly where they were. One load, one
 * save.
 */
export async function savePointLabelOffsets(
  floorId: string,
  updates: { id: string; labelDx: number | undefined; labelDy: number | undefined }[],
) {
  if (!updates.length) return;
  const cfId = requireCfId();
  const record = await loadRecord(cfId);
  const layer = ensureLayer(record, floorId);
  let touched = false;
  updates.forEach((u) => {
    const idx = layer.points.findIndex((x: SurveyPoint) => x.id === u.id);
    if (idx < 0) return;
    layer.points[idx] = { ...layer.points[idx], labelDx: u.labelDx, labelDy: u.labelDy };
    touched = true;
  });
  if (!touched) return;
  layer.updatedAt = Date.now();
  await saveRecord(record);
}

export async function savePoint(p: SurveyPoint) {
  const cfId = requireCfId();
  const record = await loadRecord(cfId);
  const layer = ensureLayer(record, p.floorId);
  const idx = layer.points.findIndex((x) => x.id === p.id);
  if (idx >= 0) layer.points[idx] = p;
  else layer.points.push(p);
  layer.updatedAt = Date.now();
  await saveRecord(record);
}

/**
 * The first checkpoint id a canvas ever had.
 *
 * Kept because older Customer Files hold it, and because the host still
 * exports it. New Saves do not use it -- see below for why.
 */
export function recoveryPdfMediaIdFor(canvasId: string) {
  return `fsrec_${canvasId}`;
}

/**
 * A fresh id for each Save, still under the `fsrec_` prefix that the sync and
 * cleanup collectors recognise.
 */
function newRecoveryPdfMediaId(canvasId: string) {
  const bare = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `fsrec_${canvasId}_${bare}`;
}

/**
 * Store the recovery PDF for one Floor Survey canvas.
 *
 * **A new id on every Save, deliberately.** Sync treats media as immutable:
 * it skips the upload when the id already exists in the Cabinet, and skips
 * the download when the id already exists on the device. Under the old stable
 * id the bytes changed but the name did not, so the Cabinet kept the *first*
 * recovery PDF a canvas ever had and every later Save stayed on the device --
 * silently, and in the one thing that exists to survive a lost device.
 *
 * This is the Save-checkpoint rule rather than a change to it: one checkpoint
 * per survey, replaced in place, with the new one written successfully before
 * the previous is retired. No Save 1 / Save 2 / Save 3 history is kept; the
 * old object is deleted as soon as the record no longer points at it.
 */
export async function persistFloorSurveyRecoveryPdf(canvasId: string, dataUrl: string) {
  if (!dataUrl || !dataUrl.startsWith("data:application/pdf")) {
    throw new Error("Recovery PDF was not produced");
  }
  const record = await loadRecord(requireCfId());
  if (!window.ToolboxPlanSetup.canvasById(record, canvasId)) {
    throw new Error("Floor Survey canvas not found");
  }
  const layer = ensureLayer(record, canvasId);
  const previousId = typeof layer.recoveryPdfMediaId === "string" ? layer.recoveryPdfMediaId : "";
  const mediaId = newRecoveryPdfMediaId(canvasId);
  await window.ToolboxDB.putMedia(mediaId, dataUrl);
  try {
    layer.recoveryPdfMediaId = mediaId;
    layer.recoveryPdfUpdatedAt = new Date().toISOString();
    layer.updatedAt = Date.now();
    await saveRecord(record);
  } catch (err) {
    // The record still points at the old checkpoint, so the new bytes are
    // the ones with nothing referring to them.
    await window.ToolboxDB.deleteMedia(mediaId).catch(() => {});
    throw err;
  }
  // Only now is the previous checkpoint unreferenced.
  if (previousId && previousId !== mediaId) {
    await window.ToolboxDB.deleteMedia(previousId).catch(() => {});
  }
  return mediaId;
}

/**
 * Store the contour layer for one level, so Distress Survey can show the
 * damage pins on it.
 *
 * **A fresh media id every time, deliberately.** Sync treats media as
 * immutable: it skips the upload when the id already exists in the Cabinet,
 * and skips the download when the id already exists on the device. So
 * replacing the bytes under a stable id would leave the Cabinet holding the
 * first contour for ever and every other device holding whichever one it
 * happened to pull. A new id propagates; the old one is retired once the
 * record is safely saved.
 *
 * That ordering is the Save-checkpoint rule: write the new one successfully
 * before retiring the previous one, so a failure here leaves the level with
 * the layer it already had rather than with none.
 */
export async function persistContourLayer(
  canvasId: string,
  dataUrl: string,
  meta: { width: number; height: number; pointCount?: number; areaName?: string; surfaceSig?: string },
) {
  if (!dataUrl || !dataUrl.startsWith("data:image/")) {
    throw new Error("Contour layer was not produced");
  }
  const record = await loadRecord(requireCfId());
  const canvas = window.ToolboxPlanSetup.canvasById(record, canvasId);
  if (!canvas) throw new Error("Level not found on this Customer File");

  const mediaId = window.ToolboxPlanImage?.newPlanId
    ? window.ToolboxPlanImage.newPlanId()
    : `pl_ct_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

  await window.ToolboxDB.putMedia(mediaId, dataUrl);
  const applied = window.ToolboxPlanSetup.setContourLayer(record, canvasId, {
    id: mediaId,
    width: meta.width,
    height: meta.height,
    createdAt: new Date().toISOString(),
    // Provenance comes off the record we already hold, so the caller does not
    // have to carry the survey date around to write a layer.
    surveyDate: (record.floorSurvey && record.floorSurvey.inspectionDate) || null,
    pointCount: meta.pointCount ?? 0,
    areaName: meta.areaName || "",
    surfaceSig: meta.surfaceSig || "",
  });
  if (!applied) {
    await window.ToolboxDB.deleteMedia(mediaId);
    throw new Error("Contour layer could not be written to this level");
  }
  try {
    await saveRecord(record);
  } catch (err) {
    await window.ToolboxDB.deleteMedia(mediaId);
    throw err;
  }
  // Only now is the previous layer unreferenced.
  if (applied.retired) {
    await window.ToolboxDB.deleteMedia(applied.retired).catch(() => {});
  }
  return mediaId;
}

/** Take the contour layer off one level. The plan is untouched. */
export async function removeContourLayer(canvasId: string) {
  const record = await loadRecord(requireCfId());
  const applied = window.ToolboxPlanSetup.clearContourLayer(record, canvasId);
  if (!applied) return false;
  await saveRecord(record);
  if (applied.retired) {
    await window.ToolboxDB.deleteMedia(applied.retired).catch(() => {});
  }
  return true;
}

/** What is on this level now, so the rail can say when it was drawn. */
export async function readContourLayer(canvasId: string) {
  const record = await loadRecord(requireCfId());
  const canvas = window.ToolboxPlanSetup.canvasById(record, canvasId);
  return window.ToolboxPlanSetup.contourLayer(canvas) || null;
}

/** Persist GPS captured at BP1 / base station (field tap). Report Builder reads later. */
export async function saveBp1Gps(floorId: string, gps: Bp1Gps) {
  const cfId = requireCfId();
  const record = await loadRecord(cfId);
  const layer = ensureLayer(record, floorId);
  layer.bp1Gps = gps;
  layer.updatedAt = Date.now();
  await saveRecord(record);
}

export async function deletePoint(id: string) {
  const cfId = requireCfId();
  const record = await loadRecord(cfId);
  const fs = record.floorSurvey as FloorSurveyRoot;
  let changed = false;
  for (const canvasId of Object.keys(fs.byCanvasId || {})) {
    const layer = fs.byCanvasId[canvasId];
    if (!layer?.points) continue;
    const before = layer.points.length;
    layer.points = layer.points.filter((p) => p.id !== id);
    if (layer.points.length !== before) {
      layer.updatedAt = Date.now();
      changed = true;
    }
  }
  if (changed) await saveRecord(record);
}

/** Reassign sequential indexes (1..N) to points on a floor, ordered by current index. */
export async function reindexFloorPoints(floorId: string): Promise<SurveyPoint[]> {
  const cfId = requireCfId();
  const record = await loadRecord(cfId);
  const layer = ensureLayer(record, floorId);
  const all = (layer.points || []).slice().sort((a, b) => a.index - b.index);
  const updated: SurveyPoint[] = all.map((p, i) => ({ ...p, index: i + 1 }));
  layer.points = updated;
  layer.updatedAt = Date.now();
  await saveRecord(record);
  return updated;
}

export async function deletePointsForFloor(floorId: string) {
  const cfId = requireCfId();
  const record = await loadRecord(cfId);
  const layer = ensureLayer(record, floorId);
  layer.points = [];
  layer.updatedAt = Date.now();
  await saveRecord(record);
}
