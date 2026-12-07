/**
 * The surveys on this Customer File, as dates, once there is more than one
 * (Tim, Dec 7, 2026: "as soon as there's two surveys with different dates, the
 * dates get pulled up as chips... so you know which one you're working on").
 * Tap a date to work on that survey. The one on screen is filled.
 *
 * Its own thin strip under the top bar, so it fits a phone: a long run of dates
 * scrolls sideways rather than squeezing the title. The left edge is kept clear of
 * the round Data button that floats at the upper left of the plan. Nothing is drawn for a file
 * with a single survey.
 */
import type { SurveyChip } from "@/lib/db";

function prettyDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Date not set";
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function SurveyChips({
  surveys,
  onPick,
  disabled,
}: {
  surveys: SurveyChip[];
  onPick: (surveyId: string) => void;
  disabled?: boolean;
}) {
  if (surveys.length < 2) return null;
  return (
    <div
      data-survey-chips
      role="tablist"
      aria-label="Surveys on this Customer File"
      className="flex items-center gap-1.5 pl-14 pr-2 h-7 border-b bg-background/70 overflow-x-auto whitespace-nowrap"
    >
      {surveys.map((s) => (
        <button
          key={s.surveyId}
          type="button"
          role="tab"
          aria-selected={s.working}
          data-survey-chip={s.working ? "working" : "other"}
          disabled={disabled}
          onClick={() => {
            if (!s.working) onPick(s.surveyId);
          }}
          className={
            "shrink-0 h-5 rounded-full border px-2.5 text-[11px] font-semibold leading-none disabled:opacity-60 " +
            (s.working
              ? "bg-primary text-primary-foreground border-primary"
              : "bg-background text-foreground hover:bg-accent")
          }
        >
          {prettyDate(s.date)}
        </button>
      ))}
    </div>
  );
}
