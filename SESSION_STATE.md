# Toolbox — Session State

**Living handoff.** Update this file when the working picture changes so Tim, Cursor, or Claude Code can open it and know where things are — without depending on one long chat’s memory.

This does **not** replace authority docs. Read order for rules and vision:

1. `VISION.md`
2. `AGENTS.md`
3. `MILESTONE.md`
4. `DECISIONS.md`
5. **This file** — current working picture

Last updated: **Dec 2, 2026** (America/Denver)  
Updated by: Claude — Dec 1–2 work read from the history and recorded below; Tim confirmed all built-and-unconfirmed work. Ball → Tim (promote).

---

## Ball (ask “who has the ball?”)

| Field | Value |
|-------|--------|
| **Has the ball** | **Tim** — tip `bd7c813` (shell **v537**) carries everything below. Promote for traffic. Not on `main`. |
| Integration tip | `bd7c813` — Customer Files rows show the floor survey date; toolbox-shell-v537 |
| Stage tip SHAs | Stage 1 `dcf590e` · Stage 2 `60298d8` · Stage 3 `b6318df` · Stage 4 `b151d54` · CC-fix `63584a9` · CC2 `ab7e903` · CC3 `5c4d240` · Chrome `14bd97e` · Chrome-layout `56787b2` · **Chrome-collapse** `e423a01` |
| Fabric | **5.3.0** MIT vendored at `js/vendor/fabric.min.js` (+ `STATIC_SHELL`) |
| Shell | `toolbox-shell-v548` |
| Not done | Do not merge to `main` unless Tim promotes. Do not deploy Sync Worker. **Do not strip POR or Report Builder controls or icons.** |

When an agent finishes its turn of work, it **must** update this table to name who has the ball next. Tim can ask “who has the ball?” anytime; the answer is this row.

---

## Review loop (Tim, Nov 9, 2026)

**ChatGPT is out — permanently for this work.** Do not use ChatGPT for this build.

| Role | Who |
|------|-----|
| Build | **Cursor** |
| Check | **Claude Code (CC)** |
| Decide and promote | **Tim** |

---

## Shipping

| Act | Who | Where |
|-----|-----|--------|
| Build | Implementer | Feature branch off integration |
| Merge | When Tim asks | **`claude/milestone-1-customer-file-qv5ybf`** |
| Promote / live Production | **Tim only** | Cloudflare |
| Sync Worker deploy | **Tim only** (or agent with `CLOUDFLARE_API_TOKEN`) | `npx wrangler@4 deploy --config sync-worker/wrangler.toml` |

Hard fact: merge to `main` can publish live. Do not merge to `main` unless Tim asks promote-prep.

---

## Dec 1–2, 2026 — what landed since Nov 27 (read from the history; Tim confirmed all of it Dec 2)

Claude workspace (`vigilant-mayer`, merged) — each is in `DECISIONS.md`:
- Print drew Combined under a Main Floor title: a named boundary can keep the id `legacy` (Haddow).
- Floor sheet title follows the boundary's live name; cover survey date follows Floor Survey (Calvert).
- Floor Survey **Done** opens a close-out sheet ("Are you done taking readings?").
- Zoomed past Fit, dragging the sheet scrolls it; contours stop stair-stepping at the high and low.
- Report Builder **Point label seat** is saved on the slide, never written back to Floor Survey.
- File Cabinet rows lead with the name, newest first; Customer Files rows show the survey date only.
- **Check In refuses** while a Job Walk video exists only on this device (`js/sync.js`).
Cursor (all merged): Distress field checkpoint, Distress picture in the Explorer copy, Floor→Distress contour
findability, Check In on Customer Files rows, no Open on Cabinet index / Trash records, iPhone top-bar and Explorer
left-edge fixes. `cursor/contour-findability-8aaa` is superseded by the `-0473` copy that merged.

Dec 2 (after the merge): zoomed pan now covers every slide (`js/report-builder.js`, shell v538). `tests/report-zoomed-drag-all-slides.mjs` is written and has **not been run**: the sandbox refused to start the local test server. Run it before relying on the change.

Dec 2: Photo folders rebuilt (clean grid, full-size viewer with arrows, **Put on report** tick fetches the full-size photo from the Cabinet and the photo lands on the report as the next numbered "Photo N", no Quick Capture wording). Shell v540 (adds a ✕ on each Pictures photo to take it off the report). **Not run in a browser**; `tests/qc-cabinet-media.mjs` was edited to the new UI and has not run either.

Dec 7: several Floor Surveys per Customer File (⋯ → New survey, date chips; shell v546). Run in real Chromium with `node tests/floor-surveys-ui.mjs` (files served to the page from disk, no server) and `node tests/floor-surveys.mjs`. **Worker source changed** (`index.js`, `explore.js`) and is **not deployed**: only needed to list/purge a parked survey's recovery PDF.

Dec 8: Report Builder shows the file's surveys as date chips under the toolbar; tapping a plus chip brings that survey's Floor sheets in (shell v547). Run with `node tests/report-surveys-chips.mjs`. Worker source is unchanged since Dec 7 (still not deployed).

Still failing on integration before this work: `report-floor-chrome-move`, `report-floor-flex-compose`,
`report-builder-pictures` (timeout). No test yet fails a shell change without a `CACHE_NAME` bump.

---

## Plan of Repair on Fabric.js (Nov 10–11, 2026)

Tim decided: rebuild Plan of Repair drawing on vendored Fabric.js 5.3.0 (MIT), PowerPoint-style. Scope: Plan of Repair only — Report Builder / `js/report-overlay.js` untouched.

Merged: `cursor/por-fabric-stages-2ac5` → integration (Nov 11).

| Stage | SHA | What |
|-------|-----|------|
| 1 | `dcf590e` | Fabric engine swap at parity |
| 2 | `60298d8` | Format/text |
| 3 | `b6318df` | Arrange / guides / zoom / selection pane |
| 4 | `b151d54` | Page thumbs, pictures, export |
| CC fix | `63584a9` | Real mouse draw; rect/circle no drift; arrowheads; bold flag; Print visible |
| CC2 | `ab7e903` | Absolute multi-select save; arrow pin; rich bold; Insert Text typing; arrowhead pixels |
| CC3 | `5c4d240` | Style save; undo/redo; Print first row; colour pop hit-testing |
| Chrome | `14bd97e` | PowerPoint look-and-feel pass |
| Chrome-layout | `56787b2` | Insert+Print pinned; app-view under app-bar |
| **Chrome-collapse** | `e423a01` | PPT ribbon group collapse; Editing+Insert+Print pinned; height fit; chip sync; reachability tests |

### CC recheck of chrome layout `e423a01` (Nov 11, 2026) — PASSES

Real mouse at 1280×800 and 1440×900: every ribbon and status-bar control reachable. `tests/plan-of-repair.mjs` green on that tip.

---

## Initial Visit (Nov 11, 2026)

Authorized by Tim: "do the thing we added to the to-do list today." Merged into integration this turn (`cursor/initial-visit-2ac5`).

- Same Customer File container with `status: 'visit'` (absent on ordinary files).
- Home `+ Initial Visit` → name/phone/address → visit card (`js/job-walk.js` UI renamed).
- Visits lists: device heading, File Cabinet group, File Explorer Visits folder.
- Make Customer File: MOVE same id; landing floor / distress / home from outcomes.
- Offline: SW mirrors `/` as well as `/index.html` (PWA `start_url`); shell `v461` after merge.
- Tests: `tests/initial-visit.mjs`.

**Offline root cause (Nov 10 Job Walk):** PWA `start_url` is `/`, but the shell only cached `/index.html`. Cold offline open of `/` waited on network-first navigate and had no `/` cache mirror, so the yard open failed even though `js/job-walk.js` was in `STATIC_SHELL`.

**CC found four small defects (cleared):** button order, phone on card, Visits heading gap, offline stub wording.

**IV panel order (Nov 11, Tim — done on tip):** Schedule → Visit Notes → Take Photos / Videos / record → Outcome + Make Customer File at bottom.

**Schedule reminder (Nov 11, Tim — done on tip):** Visits are also appointments. Create + visit card have Date and Time; Visits list shows calendar/clock for the scheduled slot (not `updatedAt`). Editable anytime on the visit. Initial Visit tile removed from TLS Customer File home — Visits live on Toolbox home only.

**Phone Visits schedule (Nov 11, Tim — on tip):** Schedule under the address in `.cabinet-row__main` (meta stays hidden on phone).

**CC-check fixes (Nov 11, Tim authorized — on tip `089869b` / shell v466):**
1. Home buttons at 390: **+ New Customer File** → **+ Initial Visit** → **Import**.
2. Visits list schedule visible on phone (main column).
3. Visit card shows phone (`tel:`) + address read-only above Schedule.
4. POR tall PPT-style ribbon + Fluent icons vendored (`icons/fluent`, `js/vendor/fluent-icons.js`); Font never collapses at 1280/1440; docked shapes gallery + Shape Fill/Outline/Effects; Fill + Transp. labelled. **Nothing stripped.** Remaining visual gaps listed in `/opt/cursor/artifacts/por-remaining-differences.md` on the agent run.

**POR / PowerPoint chrome + icons (Nov 11, Tim — on tip, needs CC eye):** Plan of Repair ribbon cool-gray Office look + Fluent/PPT-style icon glyphs (Fill drip, Outline bar, Arrange orange/tan). **No controls removed. Report Builder untouched.** Tim’s rule: match PowerPoint look/feel; **add** Shape Format capabilities he named; **never strip** existing icons or functionality. An earlier agent pass that narrowed/stripped from a “scope honesty” aside was wrong and was reverted — that must not happen again.

### Working agreement with Tim (Nov 11, 2026) — read before acting

1. Tim sees work only when it is on **`claude/milestone-1-customer-file-qv5ybf`** (Workers Builds → he promotes). Feature-branch-only work is invisible to him.
2. “I need you to…” / “go” / “merge it” = build or merge. Design talk (“I think…”, “understood”, “let’s talk”) = words only until he says go.
3. PowerPoint screenshots = **target look** and **capabilities to add**. They are not permission to delete Report Builder or POR controls.
4. Clear short orders beat long scope essays. If unsure, **stop and ask** — do not invent cuts.
5. ChatGPT is out. Cursor builds; Claude Code checks; Tim decides and promotes.

---

## Claude Code — pasteable check prompt (Nov 11, 2026)

```
Toolbox-V3 — Claude Code check (Tim, Nov 11, 2026)

Read VISION.md → AGENTS.md → MILESTONE.md → DECISIONS.md → SESSION_STATE.md.
Work from integration tip of claude/milestone-1-customer-file-qv5ybf (shell toolbox-shell-v465, tip f6510f5).
Do NOT merge to main. Do NOT deploy Sync Worker. Do NOT promote. Do NOT strip any Plan of Repair or Report Builder controls or icons.

What landed for Tim to look at (Cursor today):
1) Initial Visit as scheduling: date+time on create and visit card; Visits list shows calendar/clock for the scheduled slot (not updatedAt); editable on the visit; Initial Visit removed from TLS Customer File home. **Phone fix:** schedule is under the address in main (not meta), so iPhone Visits cards show date/time.
2) Initial Visit panel order: Schedule → Visit Notes → Take Photos / Videos → Outcome + Make Customer File at bottom.
3) Plan of Repair: PowerPoint-equivalent icon glyphs + cool-gray ribbon chrome. Same buttons/menus as before — visual match only. Report Builder not touched.

Earlier mistake (do not repeat): an agent treated Tim’s “honest about scope / maybe we don’t need all shapes” talk as license to strip or narrow POR/Report Builder. Tim corrected: he wants PowerPoint look AND those Shape Format capabilities added (Arrange forward/back, Selection Pane, rotate, text box, more shapes as needed). Never remove existing functionality.

Your job — CHECK, not redesign:
A) On a phone-width viewport, open an Initial Visit and confirm panel order and schedule date/time + Visits list reminder.
B) Open Plan of Repair on desktop and compare chrome/icons to Tim’s PowerPoint screenshots (Shape Format ribbon, context mini Style/Fill/Outline, Arrange). Say what matches and what still does not — specifically, without removing anything.
C) Run tests/initial-visit.mjs and tests/plan-of-repair.mjs; report pass/fail.
D) Update SESSION_STATE.md: Ball → Tim (or Cursor if a concrete fix is authorized). List exact findings. Commit on a branch off integration; Tim merges when he asks.

If Tim later authorizes icon/capability fixes from your findings: add or restyle only — never strip.
```

---

## Clear-red suites A (Nov 11, 2026)

Merged `cursor/clear-red-suites-2ac5` into integration this turn. Triage A clears: `tests/customer-file-trash.mjs` + `tests/customer-file-cross-record.mjs` (Floor Survey path). CC checked the A tip; remaining 16 red suites are still open (floor-survey / report-floor / report-highlow / sizing / sw-update-ready).

---

### Claude Code: Plan of Repair ribbon polish (Nov 12, 2026) — branch `claude/por-ribbon-polish-2ac5`

Look only; nothing removed. Fixes the five defects in the CC re-check of `089869b`:
1. Shape Fill / Outline / Effects no longer overlap: the mini-toolbar rule `.por-picker__btn--shape`
   (column, 36px) was also hitting the ribbon's labelled buttons. Now one row each, with a colour chip.
2. Shapes gallery is 6 columns x 2 rows, every shape visible inside its box, clear of Arrange.
3. At 1440 wide nothing collapses (Paragraph stays open). At 1366 only Paragraph collapses.
4. Collapsed groups at 1280 show icon + name + chevron instead of a bare word over an empty band.
5. Draw / Design / View / File tabs are still greyed placeholders: left for Tim to decide (hide or build).
Shell `v469`. `tests/plan-of-repair.mjs` 96/96 (3 new layout checks). Fluent icons ARE vendored
(`js/vendor/fluent-icons.js`); CC's earlier note that they were not was wrong.
Stale test, not mine: `tests/tls-workspace-smoke.mjs` still clicks the Job Walk tile that Initial Visit
removed from the TLS home; it fails on the integration tip.

### Claude Code: Plan of Repair draw fixes + Contour toggle (Nov 12, 2026) — branch `claude/por-draw-contour-2ac5`

Built at Tim's go ("go, continue building all three"). Branch = ribbon polish + integration tip `d485948` + this work; shell **v472**.
1. **Draw tools no longer swallow drags.** A shape tool armed (line, arrow, rect, rounded rect, oval, triangle)
   sets `canvas.skipTargetFind`, so a drag always draws and the selected shape's handles cannot grab it.
   20 dots 22 px apart now draw 20 of 20 (was 10); a square around the dot just drawn is created (was 0).
2. **Bare click drops a default shape** centred on the click: dot 1.4 %, square 4 %, rectangle 6x4 %, line/arrow 8 % of the sheet.
3. **Contour toggle** (ribbon, Insert group): floor plan stays the base; Contour on puts the level's contour under it,
   plan multiplied over it, same extent, marks on top, also in each detail view and in Print / PDF. Saved as
   `page.background.contourOn` on a floor-plan page. Disabled when the page is not a floor plan or the level has no contour.
   The Insert menu's Floor plan / Contour choices are unchanged.
`tests/plan-of-repair.mjs` was 105/105 at first build (9 new checks, real mouse). Ribbon still fits at 1440 with nothing collapsed
(icon buttons 32 -> 29 px, Contour button added). One suite fixture has a deliberately missing import, so Print asks to
confirm; the new print check accepts it.
Follow-up on the three loose ends (Tim: "fix the rest of those three issues"):
- **Tabs:** File / Draw / Design / View were greyed placeholders with nothing behind them. They are now hidden (still in the markup,
  `hidden`), so the tab row shows Home and Insert only. Build them out when there is something to put there (View could hold
  zoom / grid / rulers, File could hold Print / Save).
- **Arrow-key nudge:** checked with real keys and waited for the debounced autosave: 0.24 % (4 px) per press, 0.98 % (16 px) with
  Shift. It was my probe reading before the save landed, not a bug. Now a test.
- **`tests/tls-workspace-smoke.mjs`:** updated for Initial Visit (Job Walk no longer exists as a TLS tile). It now checks there is no
  Job Walk / Initial Visit tile on the TLS home, reaches the same capture screen by route, and checks it is titled Initial Visit. 35/35.
`tests/plan-of-repair.mjs` now **108/108**.

### Claude Code: H/L/Δ pill gestures + survey date (Nov 12, 2026) — same branch `claude/por-draw-contour-2ac5`

Tim: "go, fix the pill and add the survey date ... I'm working on a report and I need the date in it."
- **Pill / Legend (`js/report-builder.js`):** reproduced with a real mouse first (slow press opened the −/+ box and killed the drag; plain
  click did nothing; zoomed slide would not move it). Now: mouse/pen drag moves at once, a plain click opens the −/+ box and a second click
  closes it, touch keeps press-and-hold, and both move while zoomed. `tests/report-pill-gesture.mjs` 16/16 (was 9/16).
- **Survey date (Floor Survey source `floor-survey/src`, bundle rebuilt into `js/floor-survey/`):** ⋯ → **Survey date** is the first item in
  every mode (value or amber "not set", date field + Today); amber dot on ⋯ while empty; slim "Survey date not set" bar once the first point
  is down, until a date is set; nothing sets today silently; typed dates commit when typing pauses. The report title block reads it live
  (checked: "SURVEY DATE September 30, 2026"). `tests/survey-date-menu.mjs` 12/12. Recorded in `DECISIONS.md` as the capture-app rules require.
  A rebuild of the unmodified source reproduced the committed bundle byte for byte before I changed anything.
- **Not changed:** the "Inspection date" control on Boundary & exclusions; `tests/floor-survey-date.mjs` still 10/11 (its reopen check
  looks for that control on a screen that no longer shows it once a boundary exists; the new ⋯ item is the way in after the fact).
- **Next for Tim:** merge into integration when asked. Customer Files list ••• could also get a "Survey date" item (not built).

### Claude Code: Customer File editor saved into the wrong file (found Nov 12, fixed Nov 13, 2026)

Tim: opened Jim Thomas 294, then typed a new file's contact information; "VCA Town and Country Animal Hospital" appeared on a file that
carried the Thomas plan and 7 pins. Cause (reproduced with a real mouse, also on the week-old `main`): `renderFileEdit` added an `input`
listener to the shared `app-view` container and never removed it. An editor that had been left kept reading whichever Edit customer form
was on screen and saved it, with its own stale copy of the file, into its own record. Result: contact fields overwritten, and newer
pins / survey points reverted to the stale copy (12 pins -> 3, 6 survey points -> 0 in the test).
Fix (`js/app.js`): `render()` first winds up the view being left (`registerViewCleanup` / `runViewCleanup`); the editor saves what is
typed and not yet saved (the form is read synchronously, while it is still on screen), then is `disposed`: it removes its listener,
clears its timer, and `scheduleSave` / `flushSave` do nothing. The input handler also ignores any field that is not inside its own form.
Shell v475. `tests/edit-listener-isolation.mjs` **11/11** with the fix, **3/11** on the integration tip without it.
Known limit: a plan still being processed when the editor is left by browser Back (not the Back / Done buttons, which wait for it) is not
saved afterwards; a late save from a left editor is the bug itself. Not built: a screen to restore an earlier Cabinet version of a part.

### Claude Code: new-file save rule + Personal | Business (Nov 13, 2026) — branch `claude/customer-type-2ac5`

Tim: blank "New Customer File" entries were piling up in the Cabinet (tapping New saved a blank file, mirrored 1.2 s later); asked for
Personal | Business with a company, a contact person and a title. See `DECISIONS.md` ("New Customer File saves only once it names the job").
`js/app.js` (switch, save rule, `displayName` / `contactLine`, list row), `js/sync.js` (customer component fields, Cabinet title),
`js/ai-export.js`, `js/job-walk.js`, `js/plan-of-repair.js`, `js/report-source.js`, `js/report-builder.js` (`residenceTitle`), `css/styles.css`.
Shell v476. Tests: `customer-type-and-new-file` 22/22, `sync-client-through-worker` 54/54, `edit-listener-isolation` 11/11.
Not done: `sync-worker/src/job-text.js` does not read the contact title (needs a Worker deploy, which was not made).

### Claude Code: Floor Survey H/L/Δ pill pins to the plan (Nov 13, 2026) — branch `claude/pill-pin-2ac5`

Tim: the pill drifted when the phone/tablet turned. Position is now saved as a share of the plan area (`fx`,`fy`), so a corner stays a corner.
See `DECISIONS.md` ("Floor Survey H/L/Δ pill keeps its place"). `StatsChip.tsx`, `HostWorkspace.tsx`, `projects.$id.tsx`, rebuilt `js/floor-survey/*`.
Shell v477. Test: `pill-pin-rotation` 15/15. Worker source now reads the contact title in `job-text.js` (tests pass); **Worker still not deployed**
(pending with it: Visits support in `explore.js`). Tim promotes.

### Claude Code: Explorer map, Satellite + search (Nov 13, 2026) — branch `claude/explorer-map-2ac5` (NOT merged; Tim said build only)

`js/explorer-map.js`, `css/styles.css`, shell v478. See `DECISIONS.md` ("Explorer map: Satellite look, place search, smooth zoom").
Tests: `explorer-map-places` 35/35, `explorer-map-ui` 28/28. Not verified: real Esri tiles (this sandbox cannot reach Esri), so the first look at live imagery is Tim's.

### Claude Code: Floor Survey drain readings (Nov 13, 2026) — branch `claude/drain-point-2ac5`

Keypad "Reading ▾ / Drain" menu; drain points are shown but left out of contours, High / Low and range. See `DECISIONS.md` ("a reading can be tagged as a floor drain").
`NumericKeypad.tsx`, `FieldTab.tsx`, `lib/exclusions.ts`, `lib/topo.ts`, `TopoTab.tsx`, `js/diagnostics.js`, `js/explorer-summary.js`, rebuilt `js/floor-survey/*`. Shell v479. Test: `floor-survey-drain` 19/19. No Worker change.

### Claude Code: pill anchor + Data button (Nov 14, 2026) — branch `claude/pill-anchor-2ac5`

H/L/Δ pill saved as a distance from the nearest corner (so it stays beside the Data / Topo pill); Data button stays upper-left in landscape. See `DECISIONS.md`.
`StatsChip.tsx`, `DataPointsPanel.tsx`, rebuilt `js/floor-survey/*`. Shell v480. Test: `pill-pin-rotation` 25/25. No Worker change.

### Claude Code: drain readings drawn as ghosts (Nov 14, 2026) — branch `claude/drain-ghost-2ac5`

Drain reading = dashed no-fill box, gray, "(5.3)", "Drain" under it; one note line under the map. See `DECISIONS.md`.
`FieldTab.tsx`, `TopoTab.tsx`, `recovery-pdf.ts`, rebuilt `js/floor-survey/*`. Shell v481. Test: `floor-survey-drain` 26/26. No Worker change.

### Claude Code: Watch readings; no box on off-surface readings (Nov 14, 2026) — branch `claude/monitor-point-2ac5`

Keypad menu Reading / Drain / Watch (name chosen by Tim; one line in `SPECIAL_LABELS`, `lib/special-points.ts`). Off-surface readings drawn without a box, with a white-outlined gray number in parentheses and the kind word under it; the note under the map names the kinds present. See `DECISIONS.md`.
Shell v482. Test: `floor-survey-drain` 32/32. No Worker change.

### Claude Code: Sandia Geo Drop Box (Nov 14, 2026) — branch `claude/drop-box-2ac5` (NOT merged; Worker NOT yet deployed)

Report Builder → Share files → a 14-day link to a plain Sandia Geo download page (report PDF, a zip of the report's photographs, other files). New: `sync-worker/src/drop.js` + routes in `sync-worker/src/index.js`, `js/drop-box.js`, `js/sync.js` (drop* calls), `js/report-builder.js` and `js/app.js` (buttons). Also: drag-and-drop zone, "Share files" on the Customer File page (no report needed), floor plans from the Customer File. Shell v484. Tests: `drop-box-worker` 40/40, `drop-box-ui` 43/43. See `DECISIONS.md`.
**The Worker must be deployed with the client** (the new routes are what the dialog calls). Not tested against a real R2 bucket.

### Claude Code: Share lookbook button removed (Nov 14, 2026) — branch `claude/remove-share-lookbook-2ac5`

Tim, after the drop box worked on the first real use: "Let's get rid of share lookbook." Button and handler removed from `js/report-builder.js`; the module and Worker lookbook routes stay (the drop box uses them). Also: the Report PDF row of the drop box has its own drop area (`js/drop-box.js`). Shell v486. Test: `drop-box-ui` 56/56.

### Claude Code: drop box made standalone (Nov 14, 2026) — branch `claude/drop-box-standalone-2ac5`

`js/report-lookbook.js` and `tests/report-lookbook.mjs` deleted; the photo helpers moved into `js/drop-box.js`. Worker unchanged (still serves under `lookbook/<token>/`). Shell v487. Test: `drop-box-ui` 58/58.

### Claude Code: Plan of Repair shape text + Text Box tool (Nov 17, 2026) — branch `claude/por-shape-text-2ac5` (NOT merged)

Shapes take text (double-click / Enter / F2 / type); the Text button arms a tool and places the box where you click or drag. `js/por-fabric.js`, `js/plan-of-repair.js`. Shell v488. Tests: `por-shape-text` 23/23, `plan-of-repair` 108/108. See `DECISIONS.md`.

### Claude Code: 3D zoom/pan and Z slider range (Nov 21, 2026) — branch `claude/3d-zoom-slider-2ac5` (NOT merged)

Z slider 0.1-10x log scale (two decimals), zoom to cursor, limits, touch-action none, + / - / Fit buttons. `diagnostics-3d-controls` 28/28 (real two-finger pinch, pan, one-finger orbit, wheel, buttons; slider range by keyboard), `floor-survey-diagnostics` 31/31, `diagnostics-context` 14/14, `diagnostics-tiles` 11/11. Shell v499. Tested with synthetic touch events in headless Chrome, not on an iPad.

### Claude Code: 3D view on a white canvas with a settings list (Nov 20, 2026) — branch `claude/diagnostics-3d-2ac5` (NOT merged)

`floor-survey/src/components/ThreeDTab.tsx` rewritten around the 3DField layout; workspace made light, placeholder ribbon groups removed. `tests/diagnostics-3d-controls.mjs` 15/15; `floor-survey-diagnostics` 31/31 (ribbon checks updated). Bundle rebuilt. Shell v498. Slices, ortho, XY aspect not built.

### Claude Code: Diagnostics tile page (Nov 20, 2026) — branch `claude/diagnostics-tiles-2ac5` (NOT merged; built on the Compare branch)

`#/file/:id/diagnostics` is now four tiles (3D, Epoch live; Remove High/Low, Tilt & Deflection coming); 3D moved to `/diagnostics/3d`, Epoch opens Compare. `tests/diagnostics-tiles.mjs` 11/11; `floor-survey-diagnostics` 31/31 after updating its three back/label checks to the new flow; compare 15/15, publish 28/28, update 26/26, TLS smoke 36/36. Bundle rebuilt (3D back label). Shell v497. Merging this brings in the Compare branch too.

### Claude Code: Compare two surveys (Nov 20, 2026) — branch `claude/survey-compare-2ac5` (NOT merged)

Cabinet button -> dialog (Load / Legend / Align / Result). `js/survey-compare.js` (+ `css/survey-compare.css`, vendored pdf.js lazy-loaded), reads each survey picture from its own legend colours, auto-aligns walls, median-zero signed difference. `tests/survey-compare.mjs` 15/15 (synthetic bowl recovered: shift 0.27 of 0.3, core -0.57 of -0.8, edges 0.03); `pwa-publish` 28/28. Tried on Tim's two Rain Lily PDFs: runs end to end; result mostly within the 0.2 in neutral band with small cool patches at the core and a SE garage corner that may be a plan-geometry mismatch. Shell v496. Point-based Customer File epochs and tap-a-point not built.

### Claude Code: eleven out-of-date test suites brought in step (Nov 17, 2026) — branch `claude/tests-in-step-2ac5` (tests only; NOT merged)

Each suite was checking an older screen: Control panel regrouped Oct 30 (Legend under Display; High/Low + pill size under Accessories), Setup trimmed to Topo boundary / Excluded (Oct 30), the chip's tap-to-size HUD, shell names hard-coded in sw-update-ready, Nov 5 book-layout-wins rule, aerial named per job. No product code changed; every suite now passes: control-panel 27, correction-in-report 26, date 11, diagnostics 31, parity 21, topo-legend 35, report-highlow-output 19, sizing-ownership 11, sw-update-ready 26, floor-layout-migration 10. report-builder-skeleton failed once and passed 53/53 on rerun (flaky).

### Claude Code: Crop / Restore on the report's plan (Nov 17, 2026) — branch `claude/rb-crop-2ac5`

Right-click the plan -> Crop / Restore; sets the book's shared camera. `tests/report-plan-crop.mjs` 7/7; aerial 8/8 + 11/11, topo-figure-pages 28/28, rail-editable 9/9. Shell v495. Merged into integration at Tim's ask.

### Claude Code: aerial view in the title block (Nov 17, 2026) — branch `claude/title-block-map-2ac5` (NOT merged)

`layout.overview.rail` + rail `siteViewUrl`. `tests/report-aerial-title-block.mjs` 11/11; `report-aerial-resizable` 8/8, `report-rail-editable` 9/9, `report-topo-figure-pages` 28/28; `report-builder-skeleton` has one failure ("Unlock layout puts it back") identical on the unchanged baseline. Shell v494.

### Claude Code: title block names the company (Nov 17, 2026) — branch `claude/title-block-company-2ac5` (NOT merged; includes the stale-contour fix below)

`residenceTitle` uses `companyName` whenever filled, any file type. `customer-type-and-new-file` 23/23 (new case fails without the change). Shell v493.

### Claude Code: stale contour layer (drains in Picture Locations topo) (Nov 17, 2026) — branch `claude/drain-picture-topo-2ac5` (NOT merged)

Cause: the contour layer is a snapshot taken at Done/Send; drains marked afterwards were not in it. Fix: layer carries `surfaceSig`; Save redraws a mismatched layer (never creates one). `tests/contour-layer-refresh.mjs` 10/10; `contour-layer` 49/49; `floor-survey-drain` 32/32. Bundle rebuilt. Shell v492. Tim's job needs one Save in Floor Survey to refresh its existing layer.

### Claude Code: Plan of Repair round B — block shapes + View tab (Nov 17, 2026) — branch `claude/por-round-b-2ac5` (NOT merged)

Round A merged into integration at a540c2d (Tim asked). Round B built on it: eight block shapes in the gallery (3 rows of 7), View tab with Grid / Rulers / Hand. `por-round-b` 13/13, `plan-of-repair` 108/108 (grid/rulers/hand dropped from the Home visibility list; row proxy now the Select button), `por-round-a` 21/21, `por-shape-text` 23/23, `por-format-shortcuts` 20/20, `tls-workspace-smoke` 36/36. Shell v491. Waiting on Tim to say merge.

### Claude Code: Plan of Repair round A — line spacing, highlight, numbering/indent, sub/superscript, Slides group, Undo/Redo to top bar, slide Move up/down (Nov 17, 2026) — branch `claude/por-round-a-2ac5` (NOT merged)

Built on integration tip 4ae8b8d. `tests/por-round-a.mjs` 21/21; `plan-of-repair` 108/108 (Print-row check now measures against the grid button since Undo left that group); `por-shape-text` 23/23; `por-format-shortcuts` 20/20; `tls-workspace-smoke` 36/36. Ribbon still fits uncollapsed at 1440. Shell v490. Not merged; waiting on Tim. Round B (View/File/Draw tab panes, wider shape gallery) not started.

### Claude Code: Plan of Repair formatting on shape text + Ctrl+drag copy + Tab + Ctrl+M (Nov 17, 2026) — branch `claude/por-format-shortcuts-2ac5` (NOT merged)

Builds on the merged shape-text work. `js/plan-of-repair.js`. Shell v489. Tests: `por-format-shortcuts` 20/20, `por-shape-text` 23/23, `plan-of-repair` 108/108. See `DECISIONS.md`.

## Sync Worker deploy — done Nov 10, 2026

- Deployed by Claude Code with Tim's Cloudflare API token (saved as a network secret on Tim's Default cloud environment).
- Version `9f211d74-bc47-45c1-bda9-1904e884c214` from `claude/milestone-1-customer-file-qv5ybf` @ `08e154c`. Previous version `b7ddc1af-d896-4f2c-bf82-e1e11ca968b0` (rollback target).
- **Always deploy with `--config sync-worker/wrangler.toml`.**

---

## Outstanding — open only

1. **Claude Code re-check** of tip `v466` /  — IV phone order/schedule/contact + POR Fluent ribbon vs Tim’s screenshots (remaining diffs noted in agent artifacts).
2. **Initial Visit CC polish** — all four cleared (button order, phone on card, Visits heading gap, offline stub wording).
3. **POR Shape Format capabilities** — continue adding what Tim named from remaining diffs (never strip).
4. **Red suites** — 16 remaining (floor-survey / report-floor / report-highlow / sizing / sw-update-ready).
5. **Sync Worker** — Tim's browser check of `/health` + one Sync Now.
6. **App promote** — Tim only. Not `main` unless Tim asks promote-prep.
7. **Open against `main` (not merged):** #97 / #86 / #85 — leave until Tim asks promote-prep.

---

## How any new agent should start

1. Read `VISION.md` → `AGENTS.md` → `MILESTONE.md` → `DECISIONS.md` → **`SESSION_STATE.md`**.
2. Branch from `claude/milestone-1-customer-file-qv5ybf`.
3. PRs base = that branch. Merge there when Tim asks. Do not promote. Do not deploy Sync Worker without Tim’s go.
