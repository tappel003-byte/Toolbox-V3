import { useEffect, useState } from "react";
import { isRealSurveyDate } from "./AppTopBar";

export interface CloseoutArea {
  id: string;
  name: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  levelName: string;
  /** ISO date the survey was taken ("" when never set). */
  surveyDate: string;
  onSetSurveyDate: (isoDate: string) => void | Promise<void>;
  /** Named boundaries on this level. More than one means the sheet asks which. */
  areas: CloseoutArea[];
  /** The boundary this level's contour already covers, if it has one. */
  heldAreaId: string | null;
  /** Save everything and refresh the recovery PDF. True when it all went through. */
  onSaveAll: () => Promise<boolean>;
  /** Carry out the answers. A refusal says why and keeps the sheet open. */
  onFinish: (answers: { send: boolean; areaId: string | null }) => Promise<{ ok: boolean; message: string }>;
}

function todayIso(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function clockTime(): string {
  return new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/**
 * Done opens this: the close-out for a level.
 *
 * Tim, Dec 1, 2026: "The first question is, are you done taking readings,
 * yes or no? If it's no, then it goes back to taking readings. It means that
 * someone pushed the button wrong." Then a few plain questions -- Save all,
 * send the black-and-white contours to Distress Survey, the survey date --
 * with yes / no buttons rather than toggles. "Closeouts are good when you're in
 * the field because you know things are done."
 *
 * Save all is the same save the disk does (readings and the recovery PDF). The
 * readings are already autosaved; what it really refreshes is the PDF, and it
 * shows the time it finished so the checkmark is true.
 */
export function CloseoutSheet({
  open,
  onClose,
  levelName,
  surveyDate,
  onSetSurveyDate,
  areas,
  heldAreaId,
  onSaveAll,
  onFinish,
}: Props) {
  const [step, setStep] = useState<"ask" | "close">("ask");
  const [send, setSend] = useState(true);
  const [areaChoice, setAreaChoice] = useState<string>("all");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep("ask");
    setSend(true);
    setSavedAt(null);
    setSavingAll(false);
    setFinishing(false);
    setProblem(null);
  }, [open]);

  // A level that already carries a contour keeps its boundary unless it is changed here.
  useEffect(() => {
    if (!open) return;
    setAreaChoice(heldAreaId && areas.some((a) => a.id === heldAreaId) ? heldAreaId : "all");
  }, [open, heldAreaId, areas]);

  if (!open) return null;

  const busy = savingAll || finishing;
  const choosing = send && areas.length > 1;

  async function saveAll() {
    if (busy) return;
    setSavingAll(true);
    setProblem(null);
    try {
      const ok = await onSaveAll();
      if (ok) setSavedAt(clockTime());
      else setProblem("Save did not finish. Nothing was marked done.");
    } finally {
      setSavingAll(false);
    }
  }

  async function finish() {
    if (busy) return;
    setFinishing(true);
    setProblem(null);
    try {
      const result = await onFinish({
        send,
        areaId: send && areaChoice !== "all" ? areaChoice : null,
      });
      if (result.ok) onClose();
      else setProblem(result.message);
    } finally {
      setFinishing(false);
    }
  }

  const pick = (on: boolean) =>
    "h-11 min-w-[5.5rem] rounded-md border px-4 text-sm font-semibold " +
    (on
      ? "border-emerald-700 bg-emerald-700 text-white"
      : "border-border bg-background text-foreground hover:bg-accent");

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/40 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Close out"
      data-floor-closeout
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border bg-background p-4 shadow-xl">
        {step === "ask" ? (
          <>
            <h2 className="text-base font-semibold">Are you done taking readings?</h2>
            <p className="mt-1 text-sm text-muted-foreground">{levelName}</p>
            <div className="mt-4 flex gap-2">
              <button type="button" className={pick(true)} onClick={() => setStep("close")} data-closeout-yes>
                Yes
              </button>
              <button type="button" className={pick(false)} onClick={onClose} data-closeout-no>
                No
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-base font-semibold">Close out</h2>
            <p className="mt-1 text-sm text-muted-foreground">{levelName}</p>

            {!surveyDate && (
              <div
                className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-amber-700/40 bg-amber-50 px-3 py-2 text-sm text-amber-950"
                data-closeout-date
              >
                <span className="font-semibold">Survey date not set</span>
                <input
                  type="date"
                  aria-label="Survey date"
                  className="h-9 rounded border bg-background px-2 text-sm"
                  defaultValue=""
                  onChange={(e) => {
                    if (isRealSurveyDate(e.target.value)) void onSetSurveyDate(e.target.value);
                  }}
                />
                <button
                  type="button"
                  className="h-9 rounded border border-amber-700/40 bg-white px-3 font-semibold hover:bg-amber-100"
                  onClick={() => void onSetSurveyDate(todayIso())}
                >
                  Today
                </button>
              </div>
            )}

            <div className="mt-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">Save all readings</div>
                <div className="text-xs text-muted-foreground">Also updates the recovery PDF</div>
              </div>
              <div className="flex items-center gap-2">
                {savedAt && (
                  <span className="text-sm font-semibold text-emerald-800" data-closeout-saved>
                    ✓ Saved {savedAt}
                  </span>
                )}
                <button
                  type="button"
                  className={pick(false)}
                  onClick={() => void saveAll()}
                  disabled={busy}
                  aria-busy={savingAll}
                  data-closeout-save-all
                >
                  {savingAll ? "Saving…" : "Save all"}
                </button>
              </div>
            </div>

            <div className="mt-4">
              <div className="text-sm font-semibold">Send the black-and-white contours to Distress Survey?</div>
              <div className="mt-2 flex gap-2">
                <button type="button" className={pick(send)} onClick={() => setSend(true)} data-closeout-send-yes>
                  Yes
                </button>
                <button type="button" className={pick(!send)} onClick={() => setSend(false)} data-closeout-send-no>
                  No
                </button>
              </div>
            </div>

            {choosing && (
              <div className="mt-3" data-closeout-boundaries>
                <div className="text-sm font-semibold">Which boundary?</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={pick(areaChoice === "all")}
                    onClick={() => setAreaChoice("all")}
                  >
                    All boundaries
                  </button>
                  {areas.map((area) => (
                    <button
                      key={area.id}
                      type="button"
                      className={pick(areaChoice === area.id)}
                      onClick={() => setAreaChoice(area.id)}
                    >
                      {area.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {problem && (
              <p className="mt-3 text-sm font-semibold text-red-700" role="alert" data-closeout-problem>
                {problem}
              </p>
            )}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                className="h-11 flex-1 rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
                onClick={() => void finish()}
                disabled={busy}
                aria-busy={finishing}
                data-closeout-finish
              >
                {finishing ? "Finishing…" : "Finish"}
              </button>
              <button type="button" className={pick(false)} onClick={onClose} disabled={busy}>
                Back
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
