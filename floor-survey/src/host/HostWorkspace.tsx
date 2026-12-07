/**
 * Hosted Floor Survey workspace — proven ProjectWorkspace adapted for Toolbox.
 * No TanStack route; Customer File id is the project id; onBack returns to CF home.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  deletePoint,
  getProject,
  listFloors,
  listPoints,
  listSurveys,
  startSurvey,
  switchSurvey,
  type SurveyChip,
  persistFloorSurveyRecoveryPdf,
  savePoint,
  saveFloor,
  saveProject,
  setHostCustomerFileId,
} from "@/lib/db";
import { blobToDataUrl, recoveryCanvasToPdfBlob, renderRecoveryForSave } from "@/lib/recovery-pdf";
import type { Floor, ProjectMeta, RenderSettings, SurveyPoint } from "@/lib/types";
import { defaultRenderSettings } from "@/lib/types";
import { loadCaptureSizes, patchCaptureSizes } from "@/lib/capture-sizes";
import { SetupTab } from "@/components/tabs/SetupTab";
import { FieldTab } from "@/components/tabs/FieldTab";
import { ReviewTab } from "@/components/tabs/ReviewTab";
import { TopoTab } from "@/components/tabs/TopoTab";
import { AppTopBar, isRealSurveyDate } from "@/components/chrome/AppTopBar";
import { SurveyDateBar } from "@/components/chrome/SurveyDateBar";
import { SurveyChips } from "@/components/chrome/SurveyChips";
import { CloseoutSheet, type CloseoutArea } from "@/components/chrome/CloseoutSheet";
import { ModeToggle } from "@/components/chrome/ModeToggle";
import { DataPointsPanel } from "@/components/DataPointsPanel";
import { StatsChip } from "@/components/chrome/StatsChip";
import { AveragedCorrectionsChip } from "@/components/chrome/AveragedCorrectionsChip";
import { TransitionsSheet } from "@/components/TransitionsSheet";
import { useFloorHistory, useUndoRedoEvents, type FloorSnapshot } from "@/lib/useFloorHistory";
import { withCorrectedValues, migrateSurfaceName, transitionGroupKey } from "@/lib/transitions";
import { computeExclusionMap } from "@/lib/exclusions";
import { closedAreas, getAreas, pointsInAnyArea } from "@/lib/areas";

type Mode = "setup" | "field" | "review" | "topo";

export type HostWorkspaceProps = {
  customerFileId: string;
  onBack: () => void;
  onReturnToReport?: () => void;
};

export function HostWorkspace({ customerFileId, onBack, onReturnToReport }: HostWorkspaceProps) {
  const id = customerFileId;
  const [project, setProject] = useState<ProjectMeta | null>(null);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [activeFloorId, setActiveFloorId] = useState<string | null>(null);
  const [points, setPoints] = useState<SurveyPoint[]>([]);
  const [mode, setMode] = useState<Mode>("field");
  // Capture sizes: per Customer File on this device. Screen defaults when unset.
  // Never a Report Builder preference.
  const [settings, setSettings] = useState<RenderSettings>(() => {
    const sizes = loadCaptureSizes(id);
    return {
      ...defaultRenderSettings,
      pointLabelFontSize: sizes.pointLabelFontSize,
      highLowPinSize: sizes.highLowPinSize,
      legendScale: sizes.legendScale,
      legendX: sizes.legendX,
      legendY: sizes.legendY,
    };
  });
  useEffect(() => {
    patchCaptureSizes(id, {
      pointLabelFontSize: settings.pointLabelFontSize,
      highLowPinSize: settings.highLowPinSize,
      legendScale: settings.legendScale,
      legendX: settings.legendX,
      legendY: settings.legendY,
    });
  }, [
    id,
    settings.pointLabelFontSize,
    settings.highLowPinSize,
    settings.legendScale,
    settings.legendX,
    settings.legendY,
  ]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  // Several surveys on one file: the working one lives where it always has, the
  // others are kept beside it. A new survey or a switch bumps this so the
  // working survey is read again from the file.
  const [surveyEpoch, setSurveyEpoch] = useState(0);
  const [surveys, setSurveys] = useState<SurveyChip[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [topoExcludedIds, setTopoExcludedIds] = useState<Set<string>>(new Set());
  const [topoAreaId, setTopoAreaId] = useState<string | null>(null);
  /** Field Clean view — hide Data/Topo + H/L/Δ chip. Local session only. */
  const [topoCleanView, setTopoCleanView] = useState(false);
  /** Diagnostic points panel — opened from ⋯ on Topo only. */
  const [topoDiagOpen, setTopoDiagOpen] = useState(false);
  useEffect(() => {
    setTopoExcludedIds(new Set());
    setTopoAreaId(null);
  }, [activeFloorId]);
  useEffect(() => {
    if (mode !== "topo") {
      setTopoCleanView(false);
      setTopoDiagOpen(false);
    }
  }, [mode]);
  useEffect(() => {
    if (mode !== "topo") setTopoExcludedIds(new Set());
  }, [mode]);
  const [focusRequest, setFocusRequest] = useState<
    { x: number; y: number; nonce: number } | undefined
  >(undefined);
  const [pointSize, setPointSize] = useState<number>(() => loadCaptureSizes(id).pointSize);
  useEffect(() => {
    patchCaptureSizes(id, { pointSize });
  }, [pointSize, id]);
  const [pointColor, setPointColor] = useState<string>(() => {
    try {
      return localStorage.getItem(`dpp-color:${id}`) || "#dc2626";
    } catch {
      return "#dc2626";
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(`dpp-color:${id}`, pointColor);
    } catch {
      /* ignore */
    }
  }, [pointColor, id]);

  useEffect(() => {
    setHostCustomerFileId(id);
    (async () => {
      try {
        const p = await getProject(id);
        if (!p) {
          setMissing(true);
          setLoading(false);
          return;
        }
        setProject(p);
        const fs = await listFloors(id);
        const migrated = fs.map((f) => {
          let changed = false;
          let nextAreas = f.areas;
          if (nextAreas?.length) {
            const renamed = nextAreas.map((a) =>
              /^Area \d+$/.test(a.name)
                ? { ...a, name: a.name.replace(/^Area /, "Boundary ") }
                : a,
            );
            if (renamed.some((a, i) => a !== nextAreas![i])) {
              changed = true;
              nextAreas = renamed;
            }
          }
          if (!f.transitions?.length) {
            if (!changed) return f;
            const nf = { ...f, areas: nextAreas };
            void saveFloor(nf);
            return nf;
          }
          let nextT = f.transitions.map((t) => {
            const a2 = migrateSurfaceName(t.surfaceA);
            const b2 = migrateSurfaceName(t.surfaceB);
            if (a2 !== t.surfaceA || b2 !== t.surfaceB) {
              changed = true;
              return { ...t, surfaceA: a2, surfaceB: b2 };
            }
            return t;
          });
          let nextAvgs = f.transitionGroupAverages;
          if (nextAvgs && Object.keys(nextAvgs).length) {
            const rekeyed: Record<string, number> = {};
            for (const t of nextT) {
              const legacyPairKey = `${t.surfaceA}→${t.surfaceB}`;
              const v = nextAvgs[transitionGroupKey(t)] ?? nextAvgs[legacyPairKey];
              if (v !== undefined) rekeyed[transitionGroupKey(t)] = v;
            }
            const oldKeys = Object.keys(nextAvgs).sort().join("|");
            const newKeys = Object.keys(rekeyed).sort().join("|");
            if (oldKeys !== newKeys) {
              changed = true;
              nextAvgs = Object.keys(rekeyed).length ? rekeyed : undefined;
            }
          }
          if (nextAvgs) {
            const avgs = nextAvgs;
            nextT = nextT.map((t) => {
              const hasAvg = avgs[transitionGroupKey(t)] !== undefined;
              if (hasAvg && t.useGroupAverage === undefined) {
                changed = true;
                return { ...t, useGroupAverage: true };
              }
              return t;
            });
          }
          if (!changed) return f;
          const nf = { ...f, areas: nextAreas, transitions: nextT, transitionGroupAverages: nextAvgs };
          void saveFloor(nf);
          return nf;
        });
        setFloors(migrated);
        // Keep the level being looked at when another survey is swapped in.
        setActiveFloorId((prev) =>
          prev && migrated.some((f) => f.id === prev) ? prev : (migrated[0]?.id ?? null),
        );
        void listSurveys(id).then(setSurveys).catch(() => {});
        // CF supplies the plan. Equivalent proven point after Plan step:
        // Setup → Topo boundary, ready to draw. If a closed boundary already
        // exists (returning to an in-progress survey), open Field like proven.
        const hasPlan = migrated.some((f) => !!f.planDataUrl);
        const hasClosedBoundary = migrated.some((f) =>
          getAreas(f).some((a) => a.polygon.length >= 3),
        );
        if (!hasPlan || !hasClosedBoundary) setMode("setup");
        else setMode("field");
        setLoading(false);
      } catch (err) {
        console.error(err);
        setMissing(true);
        setLoading(false);
      }
    })();
    return () => setHostCustomerFileId(null);
  }, [id, surveyEpoch]);

  const activeFloor = useMemo(
    () => floors.find((f) => f.id === activeFloorId) ?? null,
    [floors, activeFloorId],
  );

  const history = useFloorHistory(activeFloorId);

  useEffect(() => {
    if (!activeFloor) return;
    (async () => {
      const pts = await listPoints(activeFloor.id);
      setPoints(pts);
      history.seed({ points: pts });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFloor?.id, surveyEpoch]);

  const applySnapshot = useCallback(
    async (snap: FloorSnapshot) => {
      if (!activeFloor) return;
      const nextIds = new Set(snap.points.map((p) => p.id));
      for (const p of points) {
        if (!nextIds.has(p.id)) await deletePoint(p.id);
      }
      for (const p of snap.points) await savePoint(p);
      setPoints(snap.points);
    },
    [activeFloor, points],
  );

  const undoActive = mode === "field" || mode === "review" || mode === "topo";
  const onUndo = useCallback(() => {
    if (!undoActive) return;
    const snap = history.undo();
    if (snap) void applySnapshot(snap);
  }, [undoActive, history, applySnapshot]);
  const onRedo = useCallback(() => {
    if (!undoActive) return;
    const snap = history.redo();
    if (snap) void applySnapshot(snap);
  }, [undoActive, history, applySnapshot]);
  useUndoRedoEvents(onUndo, onRedo);

  const correctedPoints = useMemo(
    () =>
      withCorrectedValues(
        points,
        activeFloor?.transitions,
        activeFloor?.transitionGroupAverages,
      ),
    [points, activeFloor?.transitions, activeFloor?.transitionGroupAverages],
  );

  const exclusionMap = useMemo(
    () => computeExclusionMap(correctedPoints, activeFloor?.exclusions),
    [correctedPoints, activeFloor?.exclusions],
  );
  const nonExcludedPoints = useMemo(
    () => correctedPoints.filter((p) => !exclusionMap.has(p.id)),
    [correctedPoints, exclusionMap],
  );
  const floorAreas = useMemo(
    () => (activeFloor ? closedAreas(activeFloor) : []),
    [activeFloor],
  );
  const statsPoints = useMemo(
    () => pointsInAnyArea(nonExcludedPoints, floorAreas),
    [nonExcludedPoints, floorAreas],
  );

  const [transitionsSheetOpen, setTransitionsSheetOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [saveTone, setSaveTone] = useState<"ok" | "err" | null>(null);
  const saveTimer = useRef<number | null>(null);
  const saveLock = useRef(false);
  const showSaveStatus = useCallback((text: string, tone: "ok" | "err") => {
    setSaveStatus(text);
    setSaveTone(tone);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      setSaveStatus(null);
      setSaveTone(null);
    }, 3200);
  }, []);
  const doneLock = useRef(false);
  const [doneBusy, setDoneBusy] = useState(false);
  const [closeoutOpen, setCloseoutOpen] = useState(false);
  // Whether the last Save went all the way through. The close-out sheet reads it
  // so it only shows a checkmark for a save that really finished.
  const lastSaveOk = useRef(false);
  const handleSave = useCallback(async () => {
    lastSaveOk.current = false;
    if (saveLock.current || !activeFloor) return;
    saveLock.current = true;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    setSaving(true);
    setSaveStatus(null);
    setSaveTone(null);
    try {
      await saveFloor(activeFloor);
      for (const point of points) await savePoint(point);
    } catch (err) {
      console.error(err);
      showSaveStatus("Save failed", "err");
      setSaving(false);
      saveLock.current = false;
      return;
    }
    try {
      const canvas = await renderRecoveryForSave({
        floor: activeFloor,
        points,
        viewport: null,
      });
      const dataUrl = await blobToDataUrl(recoveryCanvasToPdfBlob(canvas));
      await persistFloorSurveyRecoveryPdf(activeFloor.id, dataUrl);
    } catch (err) {
      console.error(err);
      showSaveStatus("Survey saved · Recovery PDF not updated", "err");
      setSaving(false);
      saveLock.current = false;
      return;
    }
    // A contour already sent from this level is a picture of the readings as
    // they were then. Marking a drain, or correcting a reading, after that
    // leaves Distress and the report's Picture sheets showing the old surface.
    // So Save redraws a layer that no longer matches -- never creates one;
    // Done still decides when a level first gets one.
    let redrawn = false;
    try {
      const [{ composeContourLayer, contourSurfaceSignature }, { persistContourLayer, readContourLayer }] =
        await Promise.all([import("@/lib/contour-layer"), import("@/lib/db")]);
      const held = await readContourLayer(activeFloor.id).catch(() => null);
      if (held && held.surfaceSig !== contourSurfaceSignature(points)) {
        const areas = Array.isArray(activeFloor.areas) ? activeFloor.areas : [];
        const keptArea = held.areaName ? areas.find((a) => a && a.name === held.areaName) : null;
        const drawn = await composeContourLayer({
          floor: activeFloor,
          points,
          settings,
          areaId: keptArea ? keptArea.id : null,
        });
        if (drawn) {
          await persistContourLayer(activeFloor.id, drawn.dataUrl, {
            areaName: drawn.areaName,
            width: drawn.extent.w,
            height: drawn.extent.h,
            pointCount: drawn.pointCount,
            surfaceSig: drawn.surfaceSig,
          });
          redrawn = true;
        }
      }
    } catch (err) {
      console.error(err);
    }
    showSaveStatus(
      redrawn ? "Saved · Recovery PDF updated · Contour redrawn." : "Saved · Recovery PDF updated.",
      "ok",
    );
    lastSaveOk.current = true;
    setSaving(false);
    saveLock.current = false;
  }, [activeFloor, points, settings, showSaveStatus]);

  /**
   * Done taking points.
   *
   * Tim: "When we drop our first point for survey it says is this your first
   * point, capture GPS etc. When we drop our last point there really is no
   * complete. If we had a complete -- I'm done taking points -- generate the
   * contour immediately, it could hit save... next to the Save button there
   * should be a pill of a button that says Done. I hit Done and it's done."
   *
   * So Done is Save plus the one thing the rest of Toolbox was waiting on:
   * the level's contour layer. It is filed on the LEVEL, and Distress Survey
   * and Report Builder both read the level -- so filing it is sending it to
   * both, and there is no second step to wire. Measured Oct 20: Report
   * Builder already draws it wherever a level has one.
   *
   * It is a button, not a state, and not a lock. Press it again tomorrow
   * after adding points and the contour is drawn again.
   *
   * Which boundary: whichever one the level already carries, so a deliberate
   * choice made in the Topo rail -- "that's a garage, it's sloped for
   * drainage" -- is not quietly replaced by a combined one. A level with no
   * layer yet gets all of its boundaries.
   */
  /**
   * Done opens the close-out sheet; nothing is saved or sent until it says so.
   * Finish carries out the answers: it saves (the same Save as the disk) and,
   * when asked, files the black-and-white contour on the level.
   */
  const handleDone = useCallback(() => {
    if (doneLock.current || !activeFloor) return;
    setCloseoutOpen(true);
  }, [activeFloor]);

  const closeoutAreas: CloseoutArea[] = useMemo(
    () =>
      (Array.isArray(activeFloor?.areas) ? activeFloor!.areas! : [])
        .filter((a) => a && a.id && a.name && a.id !== "legacy" && Array.isArray(a.polygon) && a.polygon.length >= 3)
        .map((a) => ({ id: a.id, name: a.name })),
    [activeFloor],
  );
  const [heldAreaId, setHeldAreaId] = useState<string | null>(null);
  useEffect(() => {
    if (!closeoutOpen || !activeFloor) return;
    let alive = true;
    import("@/lib/db")
      .then(({ readContourLayer }) => readContourLayer(activeFloor.id))
      .then((held) => {
        if (!alive) return;
        const hit = held && held.areaName
          ? closeoutAreas.find((a) => a.name === held.areaName)
          : null;
        setHeldAreaId(hit ? hit.id : null);
      })
      .catch(() => { if (alive) setHeldAreaId(null); });
    return () => { alive = false; };
  }, [closeoutOpen, activeFloor, closeoutAreas]);

  const handleCloseoutSaveAll = useCallback(async () => {
    await handleSave();
    return lastSaveOk.current;
  }, [handleSave]);

  const handleCloseoutFinish = useCallback(
    async ({ send, areaId }: { send: boolean; areaId: string | null }) => {
      if (doneLock.current || !activeFloor) return { ok: false, message: "Nothing to finish." };
      doneLock.current = true;
      setDoneBusy(true);
      try {
        await handleSave();
        if (!lastSaveOk.current) {
          return { ok: false, message: "Save did not finish, so nothing was marked done." };
        }
        if (!send) {
          showSaveStatus("Done · saved.", "ok");
          return { ok: true, message: "" };
        }
        const [{ composeContourLayer }, { persistContourLayer }] =
          await Promise.all([import("@/lib/contour-layer"), import("@/lib/db")]);
        const drawn = await composeContourLayer({
          floor: activeFloor,
          points,
          settings,
          areaId,
        });
        if (!drawn) {
          // Saying nothing here looks exactly like working.
          return {
            ok: false,
            message: "Saved, but there is no contour to send yet. This level needs a closed boundary with readings inside it.",
          };
        }
        await persistContourLayer(activeFloor.id, drawn.dataUrl, {
          areaName: drawn.areaName,
          width: drawn.extent.w,
          height: drawn.extent.h,
          pointCount: drawn.pointCount,
          surfaceSig: drawn.surfaceSig,
        });
        showSaveStatus(`Done · ${drawn.areaName} contour sent.`, "ok");
        return { ok: true, message: "" };
      } catch (err) {
        console.error(err);
        return { ok: false, message: "Saved, but the contour could not be drawn." };
      } finally {
        setDoneBusy(false);
        doneLock.current = false;
      }
    },
    [activeFloor, points, settings, handleSave, showSaveStatus],
  );
  const handleFloorChange = useCallback((f: Floor) => {
    setFloors((prev) => prev.map((p) => (p.id === f.id ? f : p)));
  }, []);
  const handleFloorAveragesChange = useCallback(
    async (f: Floor) => {
      await saveFloor(f);
      handleFloorChange(f);
    },
    [handleFloorChange],
  );

  /** The date the survey was taken: one place, any time (⋯ → Survey date, or the amber bar). */
  const handleSetSurveyDate = useCallback(
    async (isoDate: string) => {
      if (!project || !isRealSurveyDate(isoDate)) return;
      const next = { ...project, inspectionDate: isoDate };
      await saveProject(next);
      setProject(next);
      showSaveStatus("Survey date saved", "ok");
      void listSurveys(id).then(setSurveys).catch(() => {});
    },
    [project, showSaveStatus, id],
  );

  /** Another survey, dated, on this plan. The one being worked on is kept whole. */
  const handleStartSurvey = useCallback(
    async (isoDate: string) => {
      if (saveLock.current || doneLock.current) {
        showSaveStatus("Finish saving first", "err");
        return;
      }
      try {
        await startSurvey(id, isoDate);
        setSurveyEpoch((n) => n + 1);
        showSaveStatus("New survey started", "ok");
      } catch (err) {
        console.error(err);
        showSaveStatus(err instanceof Error ? err.message : "Could not start a new survey", "err");
      }
    },
    [id, showSaveStatus],
  );

  /** Work on another survey on this file. */
  const handleSwitchSurvey = useCallback(
    async (surveyId: string) => {
      if (saveLock.current || doneLock.current) {
        showSaveStatus("Finish saving first", "err");
        return;
      }
      try {
        await switchSurvey(id, surveyId);
        setSurveyEpoch((n) => n + 1);
      } catch (err) {
        console.error(err);
        showSaveStatus(err instanceof Error ? err.message : "Could not switch survey", "err");
      }
    },
    [id, showSaveStatus],
  );

  const handleAddCustomSurface = useCallback(async (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setProject((prev) => {
      if (!prev) return prev;
      const existing = prev.customSurfaces ?? [];
      if (existing.some((s) => s.toLowerCase() === clean.toLowerCase())) return prev;
      const next = { ...prev, customSurfaces: [...existing, clean] };
      void saveProject(next);
      return next;
    });
  }, []);

  if (loading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading Floor Survey…</div>;
  }
  if (missing || !project) {
    return (
      <div className="p-6">
        <p className="text-sm mb-3">Customer File not found.</p>
        <button type="button" className="text-primary underline" onClick={onBack}>
          Back to Customer File
        </button>
      </div>
    );
  }
  if (!activeFloor) {
    return (
      <div className="p-6 text-sm">
        No floor plans on this Customer File yet. Edit the Customer File to add a plan, then return
        here.
        <div className="mt-3">
          <button type="button" className="text-primary underline" onClick={onBack}>
            Back to Customer File
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground">
      <AppTopBar
        projectName={project.name}
        floorName={activeFloor.name}
        onBack={onBack}
        onReturnToReport={onReturnToReport}
        onOpenSetup={() => setMode("setup")}
        setupMenuLabel="Boundary & exclusions"
        onOpenReview={() => setMode("review")}
        surveyDate={project.inspectionDate || ""}
        onSetSurveyDate={handleSetSurveyDate}
        onStartSurvey={handleStartSurvey}
        onOpenTransitions={() => setTransitionsSheetOpen(true)}
        onOpenDiagnosticPoints={
          mode === "topo" ? () => setTopoDiagOpen(true) : undefined
        }
        undoEnabled={undoActive && history.canUndo}
        redoEnabled={undoActive && history.canRedo}
        onSave={handleSave}
        onDone={handleDone}
        doneBusy={doneBusy}
        saving={saving}
        saveStatus={saveStatus}
        saveTone={saveTone}
      />

      <CloseoutSheet
        open={closeoutOpen}
        onClose={() => setCloseoutOpen(false)}
        levelName={activeFloor.name || "This level"}
        surveyDate={project.inspectionDate || ""}
        onSetSurveyDate={handleSetSurveyDate}
        areas={closeoutAreas}
        heldAreaId={heldAreaId}
        onSaveAll={handleCloseoutSaveAll}
        onFinish={handleCloseoutFinish}
      />

      {/* The surveys on this file, once there are two or more: tap a date to work on that survey. */}
      <SurveyChips surveys={surveys} onPick={(sid) => void handleSwitchSurvey(sid)} disabled={saving || doneBusy} />

      {/* Survey date still empty once the first point is down: one slim line, until it is set. */}
      {!project.inspectionDate && points.length > 0 && (
        <SurveyDateBar onPick={(iso) => void handleSetSurveyDate(iso)} />
      )}

      {/* Customer File levels. A topo boundary is drawn inside one level and is not a level. */}
      {floors.length > 1 && (
        <div
          data-floor-selector
          className="flex items-center gap-2 px-2 h-7 text-xs border-b bg-background/70"
        >
          <span className="text-muted-foreground">Floor</span>
          <select
            value={activeFloor.id}
            onChange={(e) => setActiveFloorId(e.target.value)}
            className="rounded border px-1.5 py-0.5 text-xs bg-background max-w-[10rem] truncate"
          >
            {floors.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <main data-plan-area className="flex-1 min-h-0 overflow-hidden relative">
        {mode === "setup" && (
          <SetupTab
            project={project}
            floors={floors}
            activeFloor={activeFloor}
            onProjectChange={setProject}
            onFloorsChange={(fs) => {
              setFloors(fs);
              if (!fs.find((f) => f.id === activeFloorId)) setActiveFloorId(fs[0]?.id ?? null);
            }}
            onActiveFloorChange={setActiveFloorId}
            onStartSurveying={() => setMode("field")}
            initialTab={activeFloor.planDataUrl ? "areas" : "details"}
            planLocked
          />
        )}
        {mode === "field" && (
          <FieldTab
            projectId={project.id}
            customSurfaces={project.customSurfaces}
            onAddCustomSurface={handleAddCustomSurface}
            floor={activeFloor}
            points={points}
            onPointsChange={setPoints}
            onFloorChange={(f) => setFloors((prev) => prev.map((p) => (p.id === f.id ? f : p)))}
            selectedIds={selectedIds}
            setSelectedIds={setSelectedIds}
            pointSize={pointSize}
            pointColor={pointColor}
            labelFontSize={settings.pointLabelFontSize}
            focusRequest={focusRequest}
            onCommit={(snap) => history.commit(snap)}
          />
        )}
        {mode === "review" && (
          <ReviewTab
            floor={activeFloor}
            points={points}
            correctedById={new Map(correctedPoints.map((p) => [p.id, p.value]))}
            zoneLabelById={
              new Map(
                Array.from(exclusionMap.entries()).map(([id, z]) => [id, z.label ?? ""]),
              )
            }
            onPointsChange={setPoints}
            selectedIds={selectedIds}
            setSelectedIds={setSelectedIds}
            onClose={() => setMode("field")}
            onCommit={(pts) => history.commit({ points: pts })}
          />
        )}
        {mode === "topo" && (
          <TopoTab
            floor={activeFloor}
            points={correctedPoints}
            onPointsChange={(next) => {
              // TopoTab is handed CORRECTED points, so the array it hands
              // back carries normalized values. Only its label offsets are
              // news; the readings here are the raw ones this component
              // holds. Adopting the array wholesale would feed corrected
              // values into the next withCorrectedValues pass and correct
              // them twice.
              const by = new Map(next.map((q) => [q.id, q]));
              setPoints((prev) =>
                prev.map((q) => {
                  const n = by.get(q.id);
                  return n ? { ...q, labelDx: n.labelDx, labelDy: n.labelDy } : q;
                }),
              );
            }}
            onFloorChange={(f) => setFloors((prev) => prev.map((p) => (p.id === f.id ? f : p)))}
            settings={settings}
            onSettingsChange={setSettings}
            customerFileId={id}
            pointSize={pointSize}
            pointColor={pointColor}
            onPointSizeChange={setPointSize}
            onPointColorChange={setPointColor}
            excludedIds={topoExcludedIds}
            onExcludedIdsChange={setTopoExcludedIds}
            selectedAreaId={topoAreaId}
            onSelectedAreaIdChange={setTopoAreaId}
            allowContourLayer
            onCleanViewChange={setTopoCleanView}
            diagnosticOpen={topoDiagOpen}
            onDiagnosticOpenChange={setTopoDiagOpen}
          />
        )}
      </main>

      {(mode === "field" || mode === "topo") && !(mode === "topo" && topoCleanView) && (
        <>
          <ModeToggle
            mode={mode === "topo" ? "topo" : "data"}
            onChange={(m) => setMode(m === "topo" ? "topo" : "field")}
          />
          {/* Proven baseline: the floating H / L / Δ chip is on both Data and Topo.
              One chip for this level. Topo draws named canvas pills only when
              several boundaries are on the same level — not a second copy of
              this readout for a single surface. */}
          <StatsChip
            customerFileId={id}
            storageKey={`stats-chip-pos:${activeFloor.id}:solo`}
            decimals={settings.decimalPlaces}
            points={
              mode === "topo" && topoExcludedIds.size
                ? statsPoints.filter((p) => !topoExcludedIds.has(p.id))
                : statsPoints
            }
          />
        </>
      )}
      {mode === "field" && (
        <DataPointsPanel
          hasFloorSelector={floors.length > 1}
          projectId={project.id}
          points={points}
          correctedById={new Map(correctedPoints.map((p) => [p.id, p.value]))}
          floor={activeFloor}
          selectedIds={selectedIds}
          pointSize={pointSize}
          onPointSizeChange={setPointSize}
          pointColor={pointColor}
          onPointColorChange={setPointColor}
          labelFontSize={settings.pointLabelFontSize}
          onLabelFontSizeChange={(n) => setSettings((s) => ({ ...s, pointLabelFontSize: n }))}
          onPointsChange={setPoints}
          onCommit={(pts) => history.commit({ points: pts })}
          onSelect={(pid, additive) => {
            if (additive) {
              const next = new Set(selectedIds);
              if (next.has(pid)) next.delete(pid);
              else next.add(pid);
              setSelectedIds(next);
            } else {
              setSelectedIds(new Set([pid]));
              const p = points.find((pt) => pt.id === pid);
              if (p) setFocusRequest({ x: p.x, y: p.y, nonce: Date.now() });
            }
          }}
        />
      )}

      {(mode === "field" || mode === "topo") && (
        <AveragedCorrectionsChip
          floor={activeFloor}
          storageKey={`avg-chip:${activeFloor.id}:${mode}`}
          onManage={() => setTransitionsSheetOpen(true)}
        />
      )}
      <TransitionsSheet
        open={transitionsSheetOpen}
        floor={activeFloor}
        points={points}
        onClose={() => setTransitionsSheetOpen(false)}
        onFloorChange={handleFloorAveragesChange}
      />
    </div>
  );
}
