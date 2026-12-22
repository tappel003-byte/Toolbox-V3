# Toolbox-V3 — Decision Log

Durable decisions already established in `VISION.md`, recorded here for quick reference. This log summarizes; `VISION.md` is the authoritative text if the two ever seem to disagree.

## Product identity

- **Toolbox** is the product name. "V3" is the repository/development-generation name only and must never become product branding.
- The **Customer File** is the central organizing object inside Toolbox — the cabinet metaphor's "file."

## Plan of Repair drawing surface (DECIDED Tim, Nov 10, 2026)

- Plan of Repair should work like PowerPoint for drawing: select, move, format, group, align, text.
- Rebuild the Plan of Repair **drawing surface** on a pinned, vendored **Fabric.js 5.3.0** (MIT) release in-repo (`js/vendor/fabric.min.js`) — not a CDN, and offline via `sw.js` `STATIC_SHELL`. Scope is Plan of Repair only; Report Builder and `js/report-overlay.js` are not changed.
- Existing Plan of Repair drawings convert automatically to the Fabric-backed format without loss. Keep the original overlay data until the converted drawing has saved successfully.

## ONLY Tim promotes (DECIDED Tim, Nov 1, 2026)

- **Only Tim** may put any build in front of live users (Cloudflare Promote / Production Active / 100% traffic).
- Cursor, `cursor[bot]`, Workers Builds auto-activate, and any agent action that makes Production Active without Tim clicking Promote are forbidden. A merge that auto-activates Production **is** promoting — do not do it.
- Workflow remains: build → merge when Tim asked into the agreed integration branch → **Tim promotes**. Do not change the landing branch midstream. After the asked-for merge, stop.
- Full hard list lives in `AGENTS.md` § “ONLY Tim promotes”.

## V3 vs. V2

- V3 is a clean rebuild, not a bolt-on to V2. V2 is evidence/reference only, not V3's architecture.
- Preserve proven *behavior*, not inherited *architecture* — what's protected is the field-tested interaction, not the system that produced it.
- Proven field behavior is presumed correct and carries a high burden of proof before it changes.
- The standalone repositories (`field-reporter-pro`, `floorplan-topo-maker`) remain untouched, permanent field fallbacks — not just historical reference.

## Shipping / branches (DECIDED Tim, Nov 1–6, 2026)

- **Integration branch:** `claude/milestone-1-customer-file-qv5ybf`. Ordinary feature PRs merge there. Not `main`.
- **Only Tim promotes** to live Production. Agents merge when asked; they never promote, never deploy Access, and never treat merge-to-`main` as a safe “merge only” step — Nov 5 confirmed bot merges to `main` can publish live.
- Bring-to-`main` happens only when Tim explicitly asks for promote-prep, after the work is on the integration branch.

## One layout record (CHANGED by Tim, Oct 22, 2026)

- A report holds **one** floor layout on `reportBuilder.floorLayout`: the topo frame, the contour legend, the H/L/Δ pill, the aerial, and the size each is drawn at. **Every** Floor Survey page draws that record. Moving a piece on any page moves it on all of them.
- A page does **not** keep a layout of its own. The old model had three places holding one answer — the page's copy, the book's copy, and a factory default — and whichever was found first won, so a page nobody had touched showed the factory position while the arranged page showed another.
- **Open seed order (DECIDED Tim, Nov 5, 2026).** Prefer saved `reportBuilder.floorLayout`. Consult a legacy slide `meta.layout` only when the book has no floorLayout yet (migration). Preferring the slide when both existed quietly overwrote arranged books on open/autosave. High/Low offsets stay on Floor Survey storage and are not part of this seed.
- There is **no Lock layout** control. Nothing to pin and nothing to release.
- What stays per page: the readings themselves, the contour/palette/mode view settings, and whether the aerial is shown.
- **One page may be placed on its own** (CHANGED by Tim, Oct 23, 2026). A Combined figure carries no contour legend and no H/L/Δ pill — those go in the rail — so its left column is free and the plan may want the middle of it. The control sits in the Floor Survey rail: *Place this slide on its own* / *Use the shared placement*. It is never automatic, the page says so while it is on its own, and it is reversible. A page on its own falls back to the **shared record**, never to the factory default — that default is what put an aerial in the corner of a page nobody had touched.

## The sheet is the paper (Oct 22, 2026)

- The report sheet is **11x17 landscape**, 1632 x 1056 CSS pixels at 96dpi, and is drawn at that size everywhere. The editor, the thumbnails, the flip chart and the printer only **zoom** it.
- It used to be resized to fill the window, so any style set in pixels took up a different share of the page on every screen, and the PDF could not agree with the editor. A pixel on the page is now a fixed size: 96 to the inch.
- Printing builds its deck at that same size and prints 1:1. Nothing is re-measured for paper.

## Customer File

- **Contact information + plan(s)/canvas(es) = Customer File.**
- The Customer File is one **job container**. Sub-files/components inside it: Customer Information, Plans/Canvases, Distress Survey, Floor Survey, Diagnostics, and Report Builder. All of them obey the same lifecycle. Media belongs to or is referenced by the appropriate component. Diagnostics and Report Builder integration is underway; they are not wholly future work and they are not a separate sync model.
- Plans belong to the Customer File. They are not owned by Distress Survey or Floor Survey.
- There is no fifth “Plan Setup” application and no Plan Setup gatekeeper in the product model.
- Rooms, room names/locations, plan images, orientation/front door, and related shared spatial setup are Customer File data.
- Applications pull what they need from the Customer File and add their own application-specific layers.
- Changing applications does not copy or recreate Customer File plans.
- **KISS and Occam’s razor:** If a change cannot be explained in 2–3 plain sentences, simplify before implementing. Do not add complexity unless it solves a real problem. When two designs protect the data and satisfy the workflow equally well, prefer fewer states, buttons, decisions, assumptions, dependencies, and failure modes. Complexity that is invisible to the investigator still carries a burden of proof if it makes the code fragile.
- **Integration rule: shared plumbing may change; proven capture behavior is protected.**
- A Customer File has a stable internal identity independent of editable contact fields. A new unnamed file may use **TBD** as its temporary human-readable identifier.

---

## Product-area boundaries

- Toolbox should be organized around recognizable workflow/product areas: shared/core foundation, Customer File, Distress Survey, Floor Survey, Diagnostics, and Report Builder.
- Shared functionality and data contracts belong in shared/core areas; workspace-specific behavior, wording, and implementation should remain within the workspace that owns them.
- This segmentation is both a maintainability and AI-context boundary. As the repository grows, implementation agents should always read the complete authority layer, then read the complete relevant product area and the shared interfaces/dependencies it uses. Unrelated workspace implementations should not be consumed or modified unless an actual dependency requires it.
- Organize for human legibility as well as machine efficiency: the product owner should be able to locate and change workspace-specific wording or behavior without searching through an undifferentiated application.
- These boundaries must not be used to duplicate shared data, create internal export/import choreography, or weaken the Customer File as the central organizing object.


## Application data ownership (containers)

Concrete Customer File record ownership for later app plug-in. Architecture is closed; this records the storage contract only.

- **Customer File** owns contact/job fields and shared canvases under transitional `record.planSetup.canvases[]` (stable `canvasId`, name, plan media ref + dimensions, rooms, orientation/front-door). Do not rename `planSetup` merely for cleanliness. Plan bytes stay in the media store by id.
- **Distress** owns `record.distress` (survey state, `startNum`/`nextNum`, `pins[]`). Each observation references a shared canvas via `pin.canvasId` only — no duplicated plan/rooms. Legacy `distress.surfaces` still migrate into Customer File canvases once.
- **Floor Survey** owns `record.floorSurvey` (`schemaVersion`, `byCanvasId`). Layers are keyed by the same Customer File `canvasId` and hold proven Floor Survey fields (boundary/areas, exclusions, transitions, notes, points, etc.) without plan bytes. The integrated UI is the proven floorplan-topo-maker application hosted in Toolbox; ProjectList / plan-upload / level-creation are bypassed because Customer File supplies those.
- Missing app containers on older records are created by tolerant `ensurePlanSetup` initialization (no IndexedDB version bump required for this contract).
- Canvas deletion is not product behavior yet. When added, use orphan detection (`findOrphanedCanvasRefs`) and do not silently destroy field observations.

---

## Distress Survey

- Distress Survey operates on the canvases/levels already established on the Customer File and adds Distress-specific data layers; it does not own or recreate plan/level setup.
- Multiple established canvases/levels may be switched within one continuous Distress Survey.
- Each observation retains its canvas/level identity for downstream use.
- **100% LOCKED:** photograph/pin numbering preserves the exact proven `field-reporter-pro` behavior across all canvases/levels. A pin's displayed number follows the continuous photograph sequence; multiple photographs consume a contiguous range; adding/deleting earlier photographs or deleting a pin recomputes and shifts subsequent numbers to close/open the sequence as the proven standalone does.
- Switching canvases/levels never restarts numbering.
- This numbering behavior is not open to reinterpretation, optimization, simplification, permanent per-pin numbering, or per-canvas numbering.
- Exact treatment of non-level areas such as Exterior, Patio, Roof Parapet, Rear Addition, and other unusual planes is **NOT YET DECIDED**.

---


## Floor Survey

- Floor Survey consumes the same canvases/levels already established on the Customer File; it does not own or recreate them.
- Floor Survey adds its own application-specific data/layers to each applicable established canvas/level.
- Topo Boundary and exclusions are Floor-Survey-specific setup associated with an established canvas/level, not shared Customer File plan data.
- Measurement points, topo data, and Survey Date belong to Floor Survey datasets.
- Survey Date is stored on that Customer File's `floorSurvey`. A second Customer File is a second record, including when both files are for the same property. Legacy bundles that reuse a source project id, floor id, or point id do not alias the two records: import mints new Customer File, canvas, plan, point, and Floor Survey ids. Editing one file's survey date writes only that file.
- Shared room information from the Customer File is available to Floor Survey so room context can be reused rather than entered again. The exact future mechanism for automatic spatial room membership is not yet decided.
- Multiple established levels may each have Floor Survey data. This is not a separate set of Floor-Survey-owned canvases.
- Floor Survey's proven multiple topo areas on the same physical plan remain a separate concept and must not be confused with established canvases/levels.
- The existing "three-dots → Edit" is presentation editing only; it must not silently change underlying measured data.

---

## Distress Edit

- Operates on the live source survey, not a flattened export. Source corrections happen upstream, in Distress itself.

## Cross-workspace data flow

- Normal internal workflow does not use export/import choreography between Toolbox workspaces — each workspace reads shared context from the Customer File and preserves its own authoritative source data.

## Report Builder

- Is PowerPoint-like and flexible — direct page composition, not a rigid generation form. Report Builder holds the book; setup often **starts in the source apps**.
- **Formatting rebuild — visual source of truth (DECIDED Tim, Oct 3, 2026).** Sheets are rebuilt from real finished reports one page type at a time. A screenshot of a real report page that Tim hands over is the visual source of truth for that page type; the Mitchell title page (Jason Mitchell / 59 Lodge Trail) is the source of truth for the title/cover. 1515 Los Nietos stays the structural build baseline and does not override a screenshot just handed over. **Acceptance is visual match judged side by side with the screenshot, not "has the same boxes."** Keep the plumbing (autosave, page rail/order, jump-return, Distress Put on report, Floor Import/place/Lock, evidence rehydrate, Export for AI); replace the formatting. Do not rebuild the removed fake Select/Text/Image/Line/Arrow/Shape toolbar and do not turn Report Builder into a general design app. Seed from the Customer File — never invent client or job data.
- **Does it look and feel like PowerPoint (DECIDED Tim, Oct 3, 2026).** The standing test for Report Builder *behavior*, alongside visual match to a screenshot for *layout*. Where a browser default and PowerPoint disagree, PowerPoint wins. The investigator is not asked to change how a report is written to suit the implementation.
- **Report text is rich text (DECIDED Tim, Oct 3, 2026).** Report-owned wording is stored as paragraphs carrying their own alignment / bullet / indent / direction, each holding runs that carry bold / italic / underline / size / font — which is exactly how a `.pptx` text box already stores the shipped decks (`<a:p>` with `<a:pPr>`, containing `<a:r>` with `<a:rPr sz="1300" b="1">`). Sizes are points. Plain strings are accepted and upgraded, so nothing saved earlier needs migrating. Raw browser HTML is **not** the stored form: the editing surface is contenteditable, but what it produces is read back into this model so a paste never puts foreign markup into the record. A later export back to `.pptx` is then a direct mapping.
- **Formatting toolbar (DECIDED Tim, Oct 3, 2026).** Always across the top of Report Builder, on every page including the title page — Pages left, canvas centre, Toolbox right, formatting above. Font family, font size with grow/shrink, bold, italic, underline, bullets, indent in/out, align left/centre/right, text direction. Deck-measured type sizes remain the **default** for a field; anything set here overrides it for that field and persists. Markdown pasted into a report field is parsed, so narrative returning from an AI collaborator arrives formatted instead of being reapplied by hand.
- **Free placement (DECIDED Tim, Oct 3, 2026).** A text box, circle, or picture may be added anywhere on any sheet to illustrate a point. It does not have to be fixed or registered. Distress Survey's proven `text` / `draw` / `pencil` / `eraser` tooling is the implementation to draw on rather than writing a second one.
- **The review loop (DECIDED Tim, Oct 3, 2026).** Screenshot → match → Tim accepts on a live Customer File after merge, deploy, and hard refresh → next screenshot. **Do not ship "closer."** No page type is done until Tim accepts it on a real Customer File. Code inspection, passing tests, and local screenshots are not acceptance. If the screenshot is unavailable or a visual detail would change the professional page, stop and ask; routine CSS and placement judgment is not that.
- **Title / cover page — Mitchell (DECIDED Tim, Oct 3, 2026).** Left column: "Prepared For:" sage label; client name sage, prominent; email sage, smaller; phone black, bold; "FLOOR LEVEL SURVEY" copper small caps letter-spaced; street huge bold black with no trailing comma; city/state/ZIP gray on one line beneath it (street over city hierarchy); short copper rule; "Survey Date:" sage label, the date, then "Corrected for Floor Differences" in gray. Right column: CONTENTS in a framed box (thin brown/tan border, slight tint) with a copper "CONTENTS" heading; the first line is always the Discussion line "Floor Level Survey Results - Discussion" and is **not** a figure; then figures in slide order as two columns, "Figure N" then the title. Never double-prefix a figure title ("Figure 3 Figure 3 — Pictures") and never use chevrons. Below CONTENTS sits the site aerial/overview image, sourced from a Google Maps link built from the property address plus optional paste/replace; an empty dashed "Site overview photo" hole is not the finished look. Pieces are movable/resizable boxes and Lock stores `reportBuilder.coverLayout`. Title text is editable and persists on the cover page (name, email, phone, street, city, dates, CONTENTS lines). There is no separate Contents sheet.
- **Book order (DECIDED Tim, Oct 3, 2026).** Cover → Discussion → Floor figures → Picture Locations → Pictures (Pictures via Put on report). Everything after Discussion is Figure N by slide order, and reordering renumbers. CONTENTS always lists Discussion first, even when an older saved book stored Discussion last.
- The 1515 Los Nietos report is the initial build baseline (structure, hierarchy, figures, presentation) — a baseline to reproduce first, not a permanent immutable template. Finished professional reports such as Cerros Colorados / Sierra Del Sol (multi-epoch Floor Level Survey) are additional format evidence for typical vs special pages; they do not replace 1515 as the first reproduction target.
- **Source-app staging → drop into template (DECIDED Tim, Oct 2, 2026).** Distress and Floor Survey use **Put on report** / setup actions (with existing jump-return) to drop slides into the Report Builder template for this Customer File. Multi-level Distress uses the app’s real level/canvas model: Picture Locations and Pictures staging run **per level that has work**, with continuous photo numbering across levels; “N photos → slides of 10” is the Pictures pack shape. This supersedes “the report must be fully auto-populated before the investigator sits down” as the mental model. Exact staging UI copy/controls are authorized per build slice.
- **Floor Survey figure pages — Import, place, Lock (DECIDED Tim, Oct 2, 2026).** This supersedes “burn legend + H/L/Δ into forever-fixed Mitchell coordinates on every auto-composed topo page” as the ongoing model. Slice 1’s fixed-slot compose remains shipped history; new Floor Survey report work follows this rule.
  1. Page opens with **Customer File / report chrome only** (figure # / title, date, corrected line, name/address, north / Front Door, brand, etc.) in typical places.
  2. **Import** (report page and/or Floor Survey add-to-report) brings in topo view (plan + contours + readings as one unit), contour legend, and H/L/Δ pill — not a field screenshot paste.
  3. Import uses **typical default positions**; investigator may move/resize those boxes (readable bounds). There is no Lock layout — see "One layout record" below.
  4. Locked layout + view framing **inherits** on following Floor Survey pages so level-on-level flip charts stay registered. Unlock only when changing the book layout.
  5. Cover, discussion slots, TOC from finished slide order, and other stable pieces stay template-friendly. Fuzzy PDF/JPEG paste of topo is not the path.
- **Build guardrails:** do not separate plan from its contours/readings; do not require a blank scatter of boxes after Import; do not turn Distress into a second permanent report-caption editor; do not build CRDT/live multi-user layout editing.
- **Book shape:** cover + identity; Discussion empty slot; Distress Picture Locations / Pictures (from staging, multi-level aware); Floor Survey slides (chrome → Import → Lock); investigator-owned specials. Counts need not be known ahead of time.
- **Special cases stay investigator-owned:** epoch divider banners, side-by-side epoch pages, narrative discussion, and which views enter the book. Automation must not force one book shape for every job.
- Field Topo may keep movable working chrome for capture. Those positions do not drive report layout. Deliverable Floor Survey presentation is Import → place/resize → Lock in Report Builder.
- Will support basic drawing/annotation on report content; the exact toolbar is not yet decided. The early Select/Text/Image/Line/Arrow/Shape “skeleton” ribbon was **removed** (Tim, Oct 2, 2026) — it was not real composition and must not return as placeholder chrome.
- Follows "protect the canvas" — compact pills and collapsible tools, not a permanent desktop-style ribbon.
- **Plumbing vs formatting (DECIDED Tim, Oct 2, 2026):** Keep Report Builder plumbing (autosave on `reportBuilder`, page rail/order, jump-return, Distress Put-on-report, Floor Import/Lock layout data, evidence rehydrate from source apps, Export for AI). Scrap/rebuild sheet formatting against real report screenshots rather than guessing a PowerPoint ribbon. Next page layouts are authorized by screenshot walkthrough (Chalmers / Mitchell / 1515 / similar), one page type at a time.
- Comes before Diagnostics in the **application** build order: an operational Toolbox (Customer File → Distress/Floor → Report Builder) should be possible before Diagnostics is required.
- Report Builder and Diagnostics are not wholly future work. Report Builder evidence, the 11×17 slide sequence, Pictures pages, Pen Log, Floor Import/Lock, and the Mitchell title page are on `main`; a Diagnostics entry for Floor Survey 3D is in. They obey the same Customer File lifecycle. Sync work must not redesign them or field capture. Pull requests #68, #69, and #70 were **closed without merging** and do not describe current state; title-page work is #106 / #107.
- **Mark report complete + completion date** is on the product list as a future closeout affordance. It is not authorized as part of the first topo figure-page implementation slice.
- **First implementation slice — AUTHORIZED (Tim, Oct 1, 2026).** Build and ship only this:
  1. Cover with Customer File identity + TOC.
  2. Discussion / Damage Summary as an editable empty slot (no invented narrative).
  3. One Floor Level topo figure page per boundary / epoch: each named boundary (e.g. Main, Kitchen / Living), then that level's Combined View last. Mitchell and 1515 Los Nietos are the proof targets. (Order corrected Oct 20–21, 2026 — see “Combined View”.)
  4. Fixed chrome on every topo figure page, Mitchell / 1515 visual slots: figure title/number and survey date top-left; residence / address / Front Door (with north cue) top-right; contour legend + H/L/Δ overlaid on the registered drawing frame; relative-readings box and brand strip at the bottom. Cover uses Prepared For + FLOOR LEVEL SURVEY identity with a CONTENTS box. Same slot positions on every related topo page.
  5. Recovery PDF may fall back when compose is unavailable; cut-and-paste field Topo screenshots are not the path.
  **Out of this slice:** Pen Log / drawing toolbar, picture pages polish, epoch divider banners, side-by-side epoch pages, mark-complete + date, Report Builder startup questionnaire, full PowerPoint-like flexibility beyond adapting these assembled pages.
- **Report edit ownership (decided Tim, Oct 1, 2026; staging clarified Oct 2, 2026):** Pin/placement moves are fixed in Distress Survey. Reading/measurement changes are fixed in Floor Survey. Source apps may **stage and drop** slides into the report (seeded from source text). **Deliverable wording after drop-in is edited in Report Builder** — captions, descriptions, discussion, labels under photos, and similar. Report text edits do **not** write back into Distress or Floor Survey. Jump links are for source fixes and return to the report, not a second forever-home for report prose.
- **Second implementation slice — AUTHORIZED (Tim, Oct 1, 2026).** Build and ship:
  1. **Autosave Report Builder to the Customer File** (`record.reportBuilder`) so page order, assembled structure, and report wording persist locally and sync as the report component. Do not store photo/plan binary evidence inside the report document — rehydrate those from Distress / Floor Survey on open. Autosave is immediate/offline-capable like other Customer File work. **Distress photo annotations apply on rehydrate (DECIDED Tim, Nov 25, 2026):** Annotate ink lives as `pin.photoStrokes[photoId]` beside the original bytes (same as Distress capture / ZIP export). Report Builder composites those strokes onto the photo when assembling evidence for Pictures and Distress sheets. It does not bake a second media id and does not leave the report on the unmarked capture. **Host jump-return must finish persist first:** "Back to Report Builder" awaits `hostPersistSurvey` before the iframe is torn down, the same way Back to Customer File already did — otherwise the strokes never reach the Customer File and the report keeps the unmarked capture.
  2. **Came-from-Report-Builder jump return** — **Back to Report Builder** sits in the same top bar as `‹ Customer File`, only when the investigator arrived from Report Builder (session origin). Return restores the report page they left. Not permanent capture chrome; not desktop detection.
  3. **Pictures pages with descriptions** — Mitchell-style fixed grid with real Distress photos; **Photo NN** + caption/description under each image; captions editable on the report sheet (report-owned text). Seed captions from Distress observation text. Picture Locations (plan + table) is **not** in this slice.
     - **Captions follow Distress until edited (Tim, Nov 25, 2026: "I fixed it directly in the DS app"):** each Pictures page remembers the pin wording a caption was copied from (`reportText.captionSeeds`). A caption still equal to that wording follows the pin when it is corrected in Distress; a caption typed in Report Builder is never overwritten. A report saved before seeds were kept starts following only the captions that match their pin at the time it is next opened; one that differs is treated as typed.
  4. **Reconcile on open** — when Distress/Floor gains new pins/photos/figures (e.g. Quick Capture pulled into Distress), reopen compares saved report pages to current source: keep existing report pages and wording; add pages/slots for new source items. Do not silently wipe investigator report text.
  **Out of that slice:** Picture Locations page, Pen Log / drawing toolbar, epoch divider banners, side-by-side epoch pages, mark-complete + date, Report Builder startup questionnaire.
- **Report Builder Picture Locations / Pen Log (authorized Tim, Oct 1, 2026):** Finish the native Pen Log page that was drafted in PR #91 and integrate it with current Report Builder on main. One page per Distress level with pins: plan, numbered pins, Photo / # / Location / Notes schedule, title “Figure N” + “Picture/Damage Locations”. Report notes persist on the report component (`reportBuilder.penLog.notes` and page `reportText.notes`) and do not write back to Distress. Drawing toolbar remains out of scope.
- **Third implementation slice — AUTHORIZED (Tim, Oct 2, 2026).** Build and ship the decided staging / Floor Survey model:
  1. **Floor Survey pages:** Customer File chrome first; **Import** loads topo view + contour legend + H/L/Δ as separate boxes at typical defaults; move/resize (readable bounds). Placement lives in one record on `reportBuilder.floorLayout` that every Floor Survey page reads — see "One layout record" below. No field pinch-zoom. Plan+contours+readings stay one topo unit.
  2. **Distress Put on report (Pictures):** From Distress (host), stage photographs onto Pictures slides (10 per page, multi-level aware via existing numbering) into `reportBuilder`, then open Report Builder (jump-return session). Deliverable caption edits stay on the report pages.
  **Out of this slice:** Full field Topo tool parity in Report Builder; Picture Locations staging button (Pen Log pages may already exist from prior auth); free-form distortion; CRDT/live collaboration.
- **Formatting rebuild — AUTHORIZED (Tim, Oct 2, 2026).** Keep plumbing; remove fake composition toolbar; rebuild sheet layouts from real report screenshots via talk-through placement. Do not reintroduce placeholder drawing tools. Page-type visual rebuilds are authorized when Tim supplies the screenshot for that page.
- **Title page — AUTHORIZED (Tim, Oct 3, 2026).** Mitchell title layout: filled movable boxes (Prepared For, identity/address, date/corrected, CONTENTS, site overview); Google Maps link from address; paste/replace overview image; Lock on `reportBuilder.coverLayout`. No separate Contents sheet. Assemble order: Cover → Discussion → Floor figures → Picture Locations; Pictures via Put on report. Figure numbers for every slide after Discussion follow page order.
- **Cover identity tracks Customer Information (DECIDED Tim, Nov 25, 2026).** Name, email, phone, and address on the title page re-read from the live Customer File every time Report Builder opens. They must not stay frozen on the first seed saved into `reportBuilder` cover `reportText`. Survey date, corrected note, and CONTENTS wording remain report-owned.

## Diagnostics

- Integration has started. Exact analytical tools/methods are not yet decided. Not a mandatory gate for every report.

## AI collaboration

- Will be model-agnostic — no permanent dependency on a single AI vendor. This is future architecture, not an early milestone.

## Open product questions / possibilities — NOT YET DECIDED

These notes preserve active product possibilities so they are not lost. They are **not implementation authorization or requirements**. Do not implement them unless the product owner explicitly decides and authorizes the relevant scope.

- **Quick Capture / Customer File photos:** Quick Capture may remain conveniently accessible from Distress Survey while the resulting photographs are stored with the Customer File. A possible workflow is to choose a subject such as Interior, Exterior, Grading & Drainage, or Other, with the resulting photo folder named from the subject plus the date the photographs were taken. Exact workflow, storage shape, and UI are not yet decided.
- **Report Builder startup questionnaire:** Automatic assembly from Customer File evidence and the fixed figure-page composition rule above are decided. Whether any remaining gateway questions appear only for sections Toolbox cannot infer, and the exact first-open UX, are not yet decided.
- **Report Builder first implementation slice:** Authorized Oct 1, 2026 — see the Report Builder section above. File Cabinet sync work must not redesign this slice.
- **AI-assisted reporting:** Future model-agnostic AI connectors may use structured Customer File and application information to help organize evidence, summarize material, ask targeted questions where professional context is missing, and assist with technical report drafting. Exact interaction and architecture are not yet decided.
- **File Explorer shows the pictures now (DECIDED and BUILT Tim, Oct 10, 2026).** The sections were right — Distress Survey, Quick Capture, Other photos — but every photograph was an identical text row: "Distress Survey photograph · Image · 115 KB", with Open and Download. Opening one dropped a preview at the foot of the page, so looking at the second meant scrolling down, back up, and down again. Tim: "These pictures should just be in a folder where you can see a thumbnail of all of them and then click on the pictures to make them bigger, not organized one at a time."
  - Anything the Cabinet stored as an image is now a tile on a contact sheet inside its section — photographs, floor plans, diagnostics figures. One rule, so nothing has to be remembered when a new kind of picture is added.
  - Tiles load as they are scrolled to, and each is drawn down to a small canvas with the original released at once: a hundred full-size photographs held open is how a phone runs out of memory.
  - Tapping one fills the screen, with arrows over the picture, Escape and the arrow keys, and Download for that file.
  - **Download all** per section, as one ZIP. Tim: "That gives us an opportunity, if I want to download a file I can download all the pictures or not." An unreadable object is skipped and counted rather than losing the rest.
  - **A caption says what makes a picture different from its neighbours.** "porch.jpg" earns its place; "Distress Survey photograph" under all eight does not, and the heading above already said it, so a caption identical across a whole sheet is dropped. One picture on its own always keeps its name.
  - **A downloaded Quick Capture is named for the day it was taken (DECIDED Tim, Oct 10, 2026).** Tim: "I want it as the date they were taken, not the date that I downloaded them to the computer." The shutter time is already stored on each capture; it was simply never used for a name. The ZIP is the group plus that day (`quick-capture-2026-03-02.zip`), or the span when a set covers more than one day so a folder never claims a date half its contents do not share. Each picture inside carries the time too (`2026-03-02_174512.jpg`).
  - **The capture time is read only when a download asks for it.** It lives in the distress component rather than on the stored object, and a missing object on the read-only explore route falls back to the working sync API — which is not something a back door should do on a page view. A download is a request the investigator made, so the join belongs there.
  - **A run of Quick Captures is a named set (DECIDED Tim, Oct 10, 2026).** Tim: "If I take a bunch of quick captures and I press Done, I should be able to at the start of the quick capture name the file that those go in; then if I do another quick capture later I can start another file." So the name is asked for at the start of a run and written onto every photograph taken in it. A later run starts a new set.
  - **It replaces a step rather than adding one.** Quick Capture already asked "Start Quick Capture?" before opening the camera; that question is now the name. Cancel still means no session. An empty name is not a reason to lose photographs, so a run left unnamed is filed under the day.
  - Downloads follow: one named set is the name of the ZIP (`exterior-2026-03-02.zip`), and each set is a folder inside when a download spans several. This answers the subject half of the Oct 4 note — the subject is typed when the run starts rather than picked from a list, because the investigator knows what they are about to photograph and a list would only be wrong in the field.
  - Still open: distress photographs carry no per-photo name from the server.
- **File Explorer is not usable as a way to find photographs (raised Tim, Oct 4, 2026).** "The way that they are shown in File Explorer is unusable. All of the Distress pictures need to be in a folder... right now we have all the Quick Capture pictures and it does nothing with them. Those need to live in a file where I can open them up and look at them... right now those pictures are useless unless we open the app, and there really is zero way to get back to the Quick Capture photos." Two separate problems: Distress photographs are not grouped into anything a person can browse, and Quick Capture photographs are a dead end — taken, stored, and then reachable only by reopening the application that took them. Not scoped or authorized; the folder shape overlaps the Quick Capture note above and the two should be settled together.
- **The topo control rail — settled Oct 21, 2026, for Report Builder; the field screen is not changed yet.** This is the Oct 6 item below, part-answered.
  - **Three tabs, named in the app's own words: Contours, Labels, Layers.** Tim: "I am leaning towards tabs, contours, labels, and layers — actually just build that." The panel used to force all three sections open at once and stack them, about a thousand pixels, with "Labels & layers" doing three unrelated jobs under one name — what is drawn, how the numbers read, and how big each piece is, interleaved.
  - **Each size sits under the piece it sizes.** Legend size under Legend, Stats pill size under High / low. Tim: "I'm okay with the resize on the legend and the pill being in the rail. That's fine... But it needs to be more accessible. It needs to be grouped together."
  - **The tabs are the first thing in the panel.** Tim: "Tabs occur at the top of a listing, not in the middle of it. Who in their right mind thinks a tab goes in the middle of the page?" Anything above a tab strip belongs to nothing, so nothing is above it.
  - **One Lock layout button, not three (DECIDED Tim, Oct 21, 2026).** Tim: "Lock layout is better, one button vs three, let's go back to that." It pins the framing and both pieces — where the colour scale and the readings sit and how big they are drawn — on every Floor Survey slide. Contours, palette and mode stay free per slide, which is the Oct 8 line "lock the picture, not the rendition" and the reason to lock first.
    - **What was broken was a missing button, not the idea.** Lock layout drew its button only on a sheet that had not been imported, and an imported sheet returns before that code runs, so it could never be pressed. Three locks answered that with two extra states. `VISION.md` §4 asks for the opposite: "prefer fewer states, buttons, decisions."
    - The three-lock arrangement built Oct 20 and the accordion fold under it are both retired. A report saved while they existed opens showing the state it was left in.
  - **Not settled: the field screen.** It still opens its three corner panels one at a time. The Oct 6 item asks for one rethink applied to both, and Tim's instinct was a floating pill for contours — which is what the field screen already does. Tim: "The two controllers should look almost exactly the same... but I've never been overly happy with how all of the controls in FS showed anyway." Bringing the two into line is still open, and the field screen is proven behaviour.
  - **Not settled: the Distress Survey rail,** which Tim says shows the same disorder more plainly. Counted Oct 20: six controls on the top bar, eight behind a "⋯" — including Put pictures on report, the step that feeds Report Builder — and seven drawing tools as bare emoji. Frequency of use had nothing to do with which got the good positions.

- **The topo control rail is cluttered and should be rethought for both screens (raised Tim, Oct 6, 2026).** Tim: "The rail is just very cluttered and I don't like it, it's not usable... I didn't like the one of the pills in Floor Survey anyway, so whatever we do we are probably doing it to both screens, Floor Survey and Report Builder." One rethink, applied to the field app and the report slide, not two separate layouts. An idea he floated: the colour contour controls, including reverse, could be a floating pill the investigator moves around the canvas rather than a panel pinned to the rail. Not scoped or authorized. Whatever is settled here is to be recorded before it is built, and the Report Builder side of it counts as a named capture-app-adjacent change under the Oct 4 rule.
- **Field Topo Control panel — three destinations with accordion (cut over Tim, Oct 24, 2026; GPT-024 / CURSOR-011).** No longer a trial. One floating **Control panel** with destinations **Contours**, **Readings**, and **Legend & H/L**. Contour palette/reverse live under Contours. Expandable sections (one open at a time); known-scroll inside an open section is allowed. Same render settings handlers/defaults. Native Contours / Palette / Labels & layers comparison corners **removed**. Chrome may still iterate. Report Builder rail parity is later. Data-side dot size/color stay on Data.
- **Field Control panel parents Contours / Readings only (Tim, Oct 26, 2026).** Misc dropped. Contours children stay Legend / Display / Colors / Lines. Readings children are Show (Points, Labels, Declutter), Format (size, weight, color, bg, Decimals), and High / Low (switch, Marker size, Stats pill size). Reset label & H/L positions is removed from the field panel UI; the underlying reset capability stays in code. Report Builder rail stays Contours / Readings / Legend & H/L.
- **Diagnostics is never a Control panel peer (DECIDED Tim, Oct 24, 2026).** Exclude-points diagnostics is a completely different control from Contours / Readings / Legend & H/L. It does not become a fourth Control panel door or live at Control panel level. Placement on the Topo screen is still open; until then it stays its own corner control.
- **A title block on the Floor Survey slide (raised Tim, Oct 8, 2026 — idea, not decided).** From the finished presentations: all four corners carry something. Upper left is Figure X and its description. Lower left is the Sandia Geo logo. One corner holds the north arrow; another holds the address, the homeowner's name, the date the survey was done and "corrected for flooring". Tim wants that last group gathered into one thing he calls the **title block** — address, homeowner or last name, residence, and the High/Low, "just like it kinda is now". It would use the blue and red pill rather than the yellow dot, which he thinks is the better call anyway.
  - **A button that moves it.** The title block sits in the lower right or the upper left depending on how the plan lies on the page, and one button click swaps it between them. The north arrow should move the same way.
  - **What stays put.** The logo is almost always lower left. Figure X and its description is always in the same place.
  - **What the finished deck actually does** (Mitchell Residence, 59 Lodge Trail — measured from the file, 17 x 11 in): upper left, "Figure N / Floor Level Survey — <level>" with "Survey Date" and "Corrected for Floor Differences" beneath it. Upper right, right-aligned, "Mitchell Residence / 59 Lodge Trail / Santa Fe, NM 87506", with the compass rose below it. Lower left, a Google aerial view of the house and the Sandia Geo logo under it. Lower right, a thin-ruled box holding the High and Low relative readings against yellow H and L keys, with a second ruled band under it for the Total Relative Elevation Difference. The per-boundary H/L/delta pills sit on the plan itself, next to each surface's colour legend.
  - So the title block is that lower-right box, carrying the identity lines that are presently spread across the other two corners, with the yellow keys replaced by the red and blue pills.
  - **Settled (Tim, Oct 10, 2026): the Google view belongs on the Floor Survey page too, and fills itself in.** Put it on the cover once and it appears on the Floor Survey pages automatically; if it is wrong on a given page, delete it there. Tim: "Once you put it in on the cover page it should automatically go in there, and then if it's not right you just delete it." This answers the Oct 8 question above ("I don't know if you need to do that anymore") the other way. Not yet built.
- **Features with an invisible prerequisite, and who other than Tim can find them (raised Tim, Oct 10, 2026).** On the contour layer: "What I'm afraid of is we are adding functionality which is tremendous — I really really really like it — but it almost feels like now it's inside information and only I'm gonna know how to use it. So we need to think through some of that, and maybe it's just when we are done."
  - The gap is not the control. The layers pill sits next to the level pill where it can be seen. What is invisible is the **prerequisite**: nothing in Distress says a contour is possible, and nothing in Floor Survey says one is wanted. The path runs between two applications and is not visible from either end, so Lee would never find it.
  - Worth running the UX pass as a specific question rather than a polish round: **for each thing built, can someone who did not build it find the path?** That is answerable per feature, and it catches anything else with the same shape.
  - **AUTHORIZED and built (Tim, Nov 29, 2026) — contour findability only.** Smallest cues, no redesign of capture or of Send placement:
    1. Floor Survey Contours → Display: when field Send is allowed but Mode is not B&W lines, a muted line says to switch Mode to B&W lines to send the contour under Distress pins. The Send button itself still appears only on B&W lines.
    2. Distress: when the level has no contour, the layers seat stays visible as a muted dashed “No contour yet” pill; opening it names `Floor Survey → Contours → Mode: B&W lines → Send to Distress Survey`. Once a contour exists, the working Plan / Plan + contour pill is unchanged.
  - Other findability items on `TODO.md` (rail editable, Check In / Send to File Cabinet, etc.) remain separate and are not authorized by this contour pass.
- **The contour on a Report Builder figure (shape proposed by Tim, Oct 10, 2026, not authorized).** A choice on the figure rail between Distress Survey pins and Distress Survey pins on the black-and-white contour — two named choices, matching the two states settled for the field. See the contour layer section above for what still needs deciding first.
- **Distress visual/menu cleanup:** Possible changes include removing the unused Clear all drawings command, reconsidering how Quick Capture is presented, and evaluating visual/chrome consistency with the other Toolbox applications. None of these changes is decided.

---

## Cloud, offline, sync, and access

- **Local-first:** local IndexedDB remains the working storage apps use. A Customer File actively being worked on has one editing/working authority: the active local device.
- **File Cabinet:** Cloudflare (Worker + private R2) is the shared, transfer, and filed location, and the device-loss mirror of the active working Customer File. It is not the live editing authority and not a second concurrent editor. Devices do **not** keep complete synchronized copies of the entire Cabinet. Cloud-only files are normal. Local-only drafts are normal until placed in the Cabinet. A device may keep a complete local safety copy of a file it already holds.
- **Quiet mirror (decided Sept 24, 2026):** when online, the active working Customer File is quietly mirrored to the File Cabinet for device-loss protection. This is not later polish. It does not replace Sync Now.
- **Autosave** = ongoing local work; immediate and offline-capable. It is not the field checkpoint and it is not cloud sync.
- **Field Save checkpoint (decided Sept 24, 2026):** a deliberate Save in integrated Floor Survey or Distress Survey creates or replaces **one** protected field checkpoint for that survey. Repeated Save replaces the prior checkpoint; do not create Save 1/2/3 histories. Write the replacement successfully before retiring the previous checkpoint. The checkpoint holds the structured information needed to reconstruct that survey, plus its recovery visual/PDF as applicable. Existing photos, plans, and other media are referenced, not duplicated. The checkpoint syncs to Cloudflare / File Explorer as recovery material. Check Out must not automatically download or materialize it as the normal working survey. Floor Survey’s recovery PDF is the existing checkpoint. Distress follows the same principle without a change to protected capture flow or to `field-reporter-pro`. **Built for Distress (authorized easy win):** deliberate Save writes one `dsrec_*` JSON snapshot on the distress component (`fieldCheckpointMediaId`); autosave does not; capture flow and pin numbering are untouched. A person-facing Distress survey PDF/picture for Explorer remains a separate slice.
- **Sync Now** = the manual confidence/safety action after poor signal. It updates cloud copies of this device’s **local working** Customer Files and required media. It must say **“Sync complete.”** when changes upload and **“Everything is already synced.”** when nothing changed. A failure must not be worded as success. Sync success is not local inventory == cloud inventory. Sync must **not** auto-materialize every remote-only Customer File.
- **Check Out** transfers exclusive editing authority to the receiving device (user + device). The checkout foundation is in the repository. Other devices may retain complete local safety copies; after they learn the file is checked out elsewhere those copies are gray/read-only and cannot mutate or sync over it. **File Explorer** is the server back door. It is not a second Customer File editor — it does not edit survey data, check a file out as ordinary work, or materialize a working copy. It is where the two back-door actions live: **Take Over** and **Delete** (CHANGED by Tim, Oct 22, 2026).
- **Check In** on the editing device syncs, verifies the Cabinet copy, and releases exclusive authority. It never cloud-deletes. The foundation in the repository also removes that device’s own working copy; that removal is not Trash and does not delete another device’s safety copy. Sync while checked out backs up without releasing.
- **Later local-copy cleanup (decided, not current work):** after another device’s work is released and the File Cabinet copy is verified complete, the older local device may offer Remove From This Device / Keep Local Copy / Archive as Revision. Do not implement it in ordinary work. Remove From This Device is local-only and is not Trash.
- **Component-level synchronization:** Customer Information, Plans/Canvases, Distress, Floor Survey, Diagnostics, and Report Builder sync independently and obey the same lifecycle. Component LWW remains defensive/recovery plumbing. Exclusive checkout prevents normal multi-writer editing.
- Plans and Distress photos must synchronize as **actual media**, not references alone.
- **Quick Capture photos and Job Walk video live in the File Cabinet, not on Check Out (DECIDED Tim, Nov 9, 2026).** Explicit exception to the line above for Quick Capture photographs (Distress Quick Capture and Job Walk photos in folder `"Job Walk"`) and Job Walk walk-around video clips. **Distress pin photos and plans are not part of this exception** — they still travel with the Customer File as real bytes; apps and reports depend on them.
  1. Videos upload only on a deliberate **Upload videos** button, never automatically (quiet mirror / Sync Now / Check Out). After upload they live in the File Cabinet and are viewable in File Explorer.
  2. Videos are **not** checked out with the Customer File. They stay with the file in the Cabinet / File Explorer and download only when specifically requested, never automatically.
  3. Quick Capture photos likewise do **not** go back and forth with Check Out / Check In. They remain viewable in File Explorer even while the file is checked out elsewhere, and download separately only when requested.
  4. Check Out brings a **small thumbnail** per Quick Capture photo (Worker explore thumbnail route / Images binding; fall back cleanly if the binding is absent) so the list browses offline. Tapping a thumbnail opens that photo in File Explorer without downloading full bytes.
  5. To use specific Quick Capture photos (e.g. in a report), Tim **tags** them and downloads only those at full size into the local Customer File.
  6. Distress pin photos and plans continue to sync as actual media with the Customer File.
  - **Open (safer defaults until Tim decides):** after a video uploads, **keep** the clip on the phone; Job Walk **audio** notes still travel with the file like typed notes (not treated like photos/video).
- After a Customer File is local on a device, that device must open and work on it offline without cloud dependency. A gray read-only copy may still be viewed offline; it must not mutate or sync over a checkout held elsewhere.
- Authentication may be required to Sync Now; it must **not** be required to open or use already-local Customer Files offline.
- **Starting access:** Cloudflare Access for Tim and Lee (small authorized set). No SaaS tenancy, roles, invitations, billing, or per-file ACL product.
- **Minimum cloud infrastructure:** Cloudflare Worker + private R2 unless implementation proves a concrete need for something else. Do not add D1, KV, Durable Objects, Queues, Firebase, Supabase, or similar without that proof.
- Preserve recoverable Customer File Trash and durable permanent-delete tombstones so stale copies cannot resurrect deleted files.
- **Delete follows the cabinet copy, not the checkout flag.** `checkedOutFromCabinet` records that this device checked the file out. It does not mean a file without that flag is local-only. If Delete finds a live File Cabinet index, it moves that server copy to File Cabinet Trash and removes the local working copy only after Trash is confirmed. A file is deleted on this device only after the cabinet positively reports that no index exists. If the cabinet cannot be reached, the local file stays and the delete remains pending, including a local file saved before any mirror marker existed. A checkout held on another device is refused. Permanent delete requires the server index to already be in File Cabinet Trash. A live index is refused before any tombstone or media write. Retry of a purge that already wrote its tombstone may finish.
- Do not redesign Distress capture, Floor Survey capture, or Customer File; do not build a Control Panel as part of this work.
- iPhone, iPad, installed PWA, and desktop browser are equal Toolbox devices.
- Continuous live deployment remains required during development so the product owner can inspect real progress on those devices.

### Superseded

- Full-cabinet convergence across devices after Sync Now (“Device B Sync receives Device A’s entire library automatically”) is **superseded** by the File Cabinet + selective local + exclusive checkout model.
- “Manual Sync Now is v1; quiet automatic sync is later polish only after manual sync is trusted” is **superseded**. Quiet mirroring of the active working Customer File is decided. Sync Now remains the manual confidence action and must use the truthful wording above.
- Reading “Cloudflare is the authoritative File Cabinet” as “the cloud is the live editing authority” is **superseded**. Editing authority is the active local device. The File Cabinet is the shared, transfer, and filed location and the device-loss mirror.

## Delivery to the client

- **The emailed deliverable is the PDF, not a link (DECIDED Tim, Oct 3, 2026).** `VISION.md` §16 already makes the PDF the durable closeout record; this settles how it reaches the client. A PDF is fixed at the moment it was sent, which matters when the question later becomes what the report said when the client relied on it — a link can show different content afterwards and introduces version ambiguity into exactly the document that must not have any. Clients also forward reports to contractors, engineers, insurers and attorneys; a PDF survives that, and a link behind Cloudflare Access (scoped to Tim and Lee) does not. Opening that up would mean share links, public access and expiry — the start of the SaaS product `VISION.md` §17 says Toolbox is not.
- A link may later earn its place for something a PDF carries badly, such as a very large photo set, or for Tim's own access from the field. That is an internal convenience. The PDF must never depend on a link working.
- **Toolbox does not send the email.** It produces the PDF and the investigator attaches it in their own mail client. Sending would mean a mail service, deliverability and bounce handling — a new external dependency for something already solved, and it keeps the sent record in the correspondence history where it belongs.
- **Engineer lookbook (DECIDED Tim, Nov 5, 2026; Share is link-only, same day).** Beside the PDF hardcopy, Report Builder may produce a read-only engineer lookbook: browse report sheets and open photographs full screen. **Share lookbook** creates a **30-day tokenized link** on the Sync Worker + R2 (`lookbooks/{token}/`). It does **not** download a ZIP — Tim: the share is the link; ZIP-as-share was rejected. **Save as PDF** inside the lookbook uses the browser print dialog. Not a Customer File editor, not checkout, not SaaS tenancy. Cloudflare Access on the Worker hostname must **path-bypass `lookbook/*`** so the public GET works; create/upload/finalize stay Access-gated. Creating Cloudflare Access bypass rules still requires Tim's ops action.

## Report Builder device intent and offline

- **Report Builder and Diagnostics are desktop/large-screen workspaces (DECIDED Tim, Oct 3, 2026).** "It is the intention for Report Builder to never really work outside of a desktop, or a large screen." Composing a 17 x 11 in deliverable means placing boxes precisely with a pointer across a wide canvas plus a tool rail; a phone cannot show the page and the rail at once without becoming a different product. Field capture stays mobile-first — this changes nothing about Floor Survey, Distress Survey or Customer File setup.
- **Report Builder and Diagnostics do not need offline capability (DECIDED Tim, Oct 3, 2026).** Report composition happens at a desk after the site visit, not in a crawlspace. Offline remains a core requirement everywhere capture happens.
- Consequence for implementers: do not add phone layouts, touch-target compromises, or offline fallbacks to Report Builder, and do not let any of those constrain its design.

## Floor Survey slides in Report Builder

- **The slide hosts the real Floor Survey topo view (DECIDED Tim, Oct 3, 2026).** Report Builder does not compose its own picture of a topo. It mounts the same component and the same canvas the investigator draws on, so there is one renderer and nothing to drift. "The code is right there."
- **The camera is the crop.** Scroll to zoom, drag to pan; the view set is the frame. No extent calculation, no margin setting, no crop tool. The camera is stored against fit rather than in pixels so the same framing holds from the screen to a 17 x 11 in page.
- **One camera for the whole book.** Every Floor Survey slide opens with it, so clicking through Combined, Main Level, Kitchen and Garage is a flip chart: the plan does not move. Because the plan raster has fixed image coordinates, data bleeding outside the walls cannot shift it.
- **Chrome is per slide and free to move.** The colour scale, the H/L/delta pill and the High and Low markers start from a shared default and are then nudged per page, because the high point sits somewhere different on each boundary. Per-box locking is deliberately not built yet; judge it after using the flip chart.
- **The page is laid out from the four shipped decks, measured** — not from invented numbers. Every block is a freely movable, resizable, removable box, the way PowerPoint treats them. The topo is the focus of the page and is sized accordingly.
- The decks carry **no north arrow or "front door" block** on a Floor Survey page; Toolbox had invented one.

## Capture app changes

- **The capture apps are no longer closed to change; each change is named and approved (DECIDED Tim, Oct 4, 2026).** `floor-survey/AGENTS.md` previously said "Do not modify this repository as part of Toolbox-V3 development." In Tim's words: "We said don't touch it because I didn't want the capture apps to change the functionality, but now we have to change the functionality because the ecosystem is evolving — so some changes are acceptable because that is the way they need to progress in order to get what we want."
- **What was being protected is proven field behavior, not the files.** The blanket ban was too blunt once Report Builder began hosting Floor Survey's own components, and the root rule ("integrated Toolbox copies may evolve") was too loose to be a gate. The replacement sits between them.
- **The rule.** Before changing anything an investigator would notice in a capture app — a gesture, a default, a visible size, a control's placement, how data is written — name the specific change and get approval. Record approved changes here. Plumbing that leaves field behavior identical does not need approval: an optional prop defaulting to current behavior, a shared function extracted, an existing component hosted somewhere new. "Identical" is a claim; show the diff.
- **Scope.** `floor-survey/` and `distress-survey/` inside Toolbox-V3 are the integrated copies and are in scope. The standalone repositories `field-reporter-pro` and `floorplan-topo-maker` are **not** — that protection was not lifted. Both integrated directories now carry an `AGENTS.md` stating this rule.

## Report Builder drawing tools

- **Report Builder adopts Distress Survey's drawing tools (DECIDED Tim, Oct 4, 2026).** Same tool set, same order, same grouping — pencil, rectangle, circle, arrow, text, eraser, then three weights, then five colours — laid out horizontally in Report Builder's formatting bar, with Distress's behavior: pick a tool, then draw where you point. Report Builder's current annotations insert a preset box at a fixed spot and are then dragged, which is a reimplementation of code that already existed and works.
- **This supersedes two earlier lines.** "Do not reintroduce placeholder drawing tools" (Oct 2, 2026) removed a fake Select/Text/Image/Line/Arrow/Shape skeleton ribbon that did nothing. That ban stands for placeholder chrome; these are the proven tools themselves, which is the opposite case. "Compact pills and collapsible tools, not a permanent desktop-style ribbon" is superseded for Report Builder by the Oct 3, 2026 decision that Report Builder is a desktop/large-screen workspace — the reasoning behind compact pills was mobile-first, and Tim's instruction was "horizontal on the rail that has enough space for all of that."
- **Match the output, not the buttons.** The five colours (`#c14a2b` `#111111` `#1d4ed8` `#16a34a` `#ea7317`) and the three weights must be identical to Distress, because a shape drawn on a report slide can sit on the page next to a photo circled in the field. If the reds differ, the report looks like two people made it. The icons are redrawn as SVGs in Report Builder's existing convention (24x24, 17px, `stroke-width: 1.7`) rather than pasting Distress's emoji glyphs: same family of apps, different screen.
- **Controls that change the document speak PowerPoint; controls that put ink on a drawing speak Distress.** That is the dividing line for this toolbar and for the ones after it.
- **Callout** (text with a leader line) and **highlight** (translucent shading over an area) are wanted and are a later pass. **Front/back ordering** was pinned, then accepted as a likely consequence of highlight — a highlight over a circle washes it out, under it does not.

## Layers and levels

- **Three words, and the hierarchy they describe (DECIDED Tim, Oct 10, 2026).** Tim: "In this case levels can have another layer, right — KISS hierarchy." Customer File → levels → layers.
  - A **level** is one storey of the building — the basement, the main floor, the second story. Each has its own plan image. In code today this is a Plan Setup *canvas*; it is what Distress's level pill switches between, what Floor Survey keys its readings to, and what the Customer File's "+ Add another level" makes.
  - A **layer** is something that sits on a level. The floor plan picture is the first layer. A black-and-white contour of that level is a second. An application's own data on that level — Floor Survey's readings, Distress's pins — is also a layer in the Vision's sense.
  - A **boundary** is a surface within one level — a sunken living room or a step-down addition on the same plan. In code this is a Floor Survey `TopoArea`, and the step between two of them is a *transition*, carrying the measured elevation difference.
  - **This corrects the Oct 8, 2026 entry, which had layer and level the other way round** and called the boundary a "level". `VISION.md` never stopped using the words above: §4 says "when multiple levels exist (for example Basement, Ground Level, Second Floor), each may have its own plan image"; §4 and §6 use "layer" for what an application adds to an established level; and §6 says Floor Survey's topo areas "must not be confused with the shared canvases/levels established in Plan Setup" — which is exactly what calling a boundary a level did. The Vision outranks this log, so this is a correction back to it rather than a change of direction.
  - Use these three words. The code's older names (canvas, area, boundary) mean the same things and are not worth a rename on their own, but nothing new should add a fourth word for any of them.
- **Report Builder tells the story in the order Tim sets it.** Slides already move with Earlier and Later on the rail, and that is what orders the levels in the report. Levels are assembled in the order they were added in Customer Setup, which is a starting point, not the finished sequence.
- **A level does not need to know what it is (DECIDED Tim, Oct 8, 2026).** Tim: "Hand ordering is fine." Nothing records that a level is a basement rather than a second story, and nothing should: it is the name the investigator typed, and the report's sequence is set by moving slides with Earlier and Later. No picked list of level types, no inferred ordering. (Recorded Oct 8 as "a layer does not need to know what it is"; the subject is the storey, which is now called a level.)

### The contour layer — DECIDED and BUILT Oct 10, 2026

Authorized by Tim after the design was talked through: "It might be best to start with the Distress Survey contour layer."

- **Why it is worth doing.** Tim: "The real bang for the buck is that I could show an owner in the field what the pattern looks like and where the damage groups, and pretty much tell the story right then." `VISION.md` §11 already asks for this — showing the owner the result at the property before leaving — so this is a Vision item that was never built, not a new direction.
- **It is a layer on a level, not another level.** The level keeps its identity, so the pins, the photograph numbering, the drawings, the front door and north are untouched. Only what is drawn underneath them changes. Tim: "It's not a new canvas, it's a new layer."
- **Alignment is free.** Distress and Floor Survey already read the same plan picture for a level and both measure in that picture's pixels, and pins are stored in those pixels. A contour drawn across the plan's full extent therefore lands pin-perfect with nothing to register.
- **A saved picture, not a live render.** Floor Survey already draws contours-only in black and white. One action there writes the result onto the level as a second layer, the same kind of media as the plan. Distress then chooses which layers to show — nothing to compute in a crawlspace, it syncs as bytes, and it works offline.
- **Saved transparent, so layers stack.** Plan, contour, or both. On white it could only replace, which is not a layer. Both together — contour lines over the real plan with the damage pins on top — may be the one that tells the story best.
- **A snapshot is acceptable because the survey is finished first.** Tim: "Once a floor survey is done we don't typically do more points." So no staleness machinery; at most a line saying when it was made and a way to remake it.
- **Diagnostics was considered and set aside.** It would have been cheaper — desktop, live render, no change to the capture app — but the value is in the field, in front of the owner, and Diagnostics is a desk workspace (`VISION.md` §13, and the Oct 3 device-intent decision).
- **The boundary on screen is the one that travels** (DECIDED Tim, Oct 10, 2026, on seeing it). Combined was chosen first and was wrong the moment it was looked at on a real job: a garage is sloped to drain, so its contours are the steepest thing on the drawing and say nothing about the house. Tim: "Two separate levels should not necessarily show the same thing, plus that's a garage, it's sloped for drainage." Pick the boundary in Floor Survey before sending and that is what the layer holds — the same what-you-see-is-what-you-send rule as the B&W gate, and no control of its own. All boundaries still sends all of them.
- The layer records which boundary it covers, the send says which one it sent, and Distress names it on the pill. Sending the wrong surface otherwise looks exactly like sending nothing, which is how the first version of this read.
- **The B&W lines are the honest view across surfaces.** Every contour sits on the same absolute grid of the chosen step, so tight lines mean steep in the same way everywhere. It is the colour fill that is not comparable between boundaries, because each one is re-ranged to its own high and low with its own legend.
- **The button appears only on B&W lines** (DECIDED Tim, Oct 10, 2026). Tim: "I wonder if the button only triggers when we do black-and-white contours." It does, which makes it what you see is what you send — there is no mode for the writer to override, so the picture that lands under the pins is the one on the screen. The single exception is the reading labels, which come off because the pins go where those would be.
- **Where the two controls sit** (DECIDED Tim, Oct 10, 2026). In Floor Survey, **Send to Distress Survey** under the Mode control in the Contours panel. In Distress, a **layers pill on the same row as the level pill**, in the same style, appearing only when that level has a contour. Both keep the working surface clear.
- **Plan, or Plan + contour (DECIDED Tim, Oct 10, 2026).** Two states, not three. The layer is saved transparent, which is what makes the second one possible at all. Contour on its own was built and then dropped on sight — Tim: "I honestly don't know if we need this view," then "I think we can get rid of contour only." Without the walls the pins float and a hall cannot be told from a bedroom, so Plan + contour did everything it did and more. The plan is now never hidden.
- **A fresh media id on every write.** Sync treats media as immutable — it skips the upload when the id is already in the Cabinet and skips the download when the id is already on the device — so replacing the bytes under a stable id would leave the Cabinet holding the first contour for ever. A new id propagates; the old one is retired only after the record is safely saved, which is the Save-checkpoint ordering.
- **Replacing a level's plan drops its contour,** which was drawn against the old plan and is therefore wrong rather than merely old. It goes with the front door and the rooms, for the same reason they do.
- **Which layers are showing is a view, not data.** It lives for the session like the zoom and is never written to the Customer File.
- **Accepted on a live job (Tim, Oct 10, 2026):** 15 Rabbitbrush, 52 pins over the house contours with the garage left out. "I couldn't be happier with this. This is excellent."
- **It is the usual Distress view in Report Builder (DECIDED Tim, Oct 16, 2026).** Tim: "I almost think this is most likely going to be the view in Report Builder more often than not, because it's very telling," and then yes to building it. A Picture Locations sheet draws the level's contour layer under the damage pins wherever the level has one: walls from the plan, contours over them, numbered pins on top. The two questions this was waiting on are answered the way the leaning pointed. **The choice is a rendition of the page**, kept on that sheet (`meta.showContour`) — the level keeps its layer, the sheet keeps the same plan, pins and numbers, and what Distress itself is showing is untouched, which is the independence already decided. **A page with a contour starts with it on**, because that is the view worth seeing first; the button in the Pen Log panel turns it off per sheet and appears only on a level that has a layer to offer.

**Found while tracing the media, not fixed here:** the Floor Survey recovery PDF uses a stable media id (`fsrec_<level>`) and overwrites its bytes on every Save. Because sync skips media whose id already exists at either end, the Cabinet keeps the *first* recovery PDF for a level for ever, and a device that has pulled one keeps that one. The field checkpoint is the thing meant to survive a lost device, so this is worth a decision. It is Floor Survey checkpoint behavior and was outside this slice.

---

## The figure rail

- **Every figure page carries a title rail down its right-hand edge (DECIDED Tim, Oct 8, 2026).** Tim: "This actually looks pretty sharp. We can do this for the picture pages, we can do this for the Distress Survey, everything but the discussion. These look more like figures now."
  - The rail is a full-height column at the right, separated from the drawing by a rule, holding in order: the residence and property address; **DRAWING TITLE** and the title itself; **SURVEY DATE** with the date and "Corrected for flooring differences"; **RELATIVE READINGS SUMMARY** with High, Low and Difference per level; the figure number; and the Sandia Geo mark at the foot.
  - It replaces the scattered corners: the upper-right address block, the floating logo and the separate lower-right readings box all collapse into it.
  - It is for figure pages — Floor Survey, Picture Locations, Pictures, Distress. **Not the discussion**, which is a page of prose.
  - **Narrow, left-aligned, and quiet (DECIDED Tim, Oct 8, 2026, by template).** The rail is about 12.5% of the sheet width and every line in it is left-aligned. Right-justification was discussed and then settled the other way by the template Tim issued: "This is your template. I accept nothing less than this." Tim: "The strip is too large for the page. It's not about us, it's about the customer." So: the residence is the largest thing in the rail and still modest, the drawing title next, and the date, "corrected for flooring differences" and the readings all small and quiet. Figure N sits at the foot at reading size and the Sandia Geo mark under it, small. Nothing in the rail may pull the eye off the drawing.
  - 9% was tried and is too narrow: the drawing title breaks into a column of single words. If it must go narrower, the lever is a shorter drawing title, not smaller type.
  - **Figure N stays in the upper left of the drawing area**; the drawing title there goes, because the rail carries it.
  - **The north arrow lives at the top of the rail, and stays rotatable (DECIDED Tim, Oct 8, 2026).** It is reference matter like everything else in the rail, and moving it there clears the last floating object off the drawing. Rotation stays because north is not always up.
  - **The north mark is variation F** (DECIDED Tim, Oct 8, 2026): a slim two-tone north point inside one open ring, with the N standing above it. Chosen over G, whose pointer breaks the ring, because that overhang sweeps outside the circle as the mark turns and needs clearance the rail has not got.
  - **Order in the rail, top to bottom:** compass rose with N above it, residence and address, drawing title, survey date and "corrected for flooring differences", relative readings per level, the drain/watch explanatory line when the figure has those readings (same wording as Field Topo’s under-map note), and the Sandia Geo mark alone at the foot.
  - **Figure N is in the rail, and nowhere else (DECIDED Tim, Oct 21, 2026).** Tim: it "does not need to be in the upper left-hand corner anymore now that we have the title block — the title block solved lots of problems." Nothing is left in the drawing's upper left; the rail carries the number once, above the mark.
    - This settles two bullets written the same day that said opposite things — one that Figure N is in the upper left and only there, one that it appears twice deliberately. Both are superseded by the line above.
    - On an imported sheet the upper-left number had already stopped drawing: that code only ran on a sheet before Import. So this removes a number from a placeholder and a contradiction from the record.
  - **The rail is set in a serif.** Tim first said "we use the font of this presentation", and the deck's sheets are Arial — but on seeing the rail in the report's own sans he said the fonts did not look good, and the template he then held up as "significantly better" is serif throughout. The serif is what makes the sheet read as a drawing rather than a web page, so the rail and the Figure N on the drawing both use it. The rest of the report is unchanged.
  - **The rail sits inside the page border.** Pinned to the sheet's own edges it painted over the frame's right-hand rule and took the sheet's rounded corner, so the border appeared to stop where the rail began.
  - **The aerial view of the house stays** on the drawing area. Tim: "I think it does look pretty sharp that way."
  - **The movable, lockable logo box retires on figure pages.** The mark is in the rail, so there is nothing to drag and nothing to lock.
  - **No overflow handling for the readings.** Tim: "I don't see five boundaries, this was not your typical. If we have to, we would just use different combinations." A page with more levels than the rail can list is a page that should be split, not a case to engineer around.
  - This supersedes the Oct 8 decision to drop the mark from Pictures pages: the mark lives in the rail, so it comes back on every figure page without taking space from the photographs.
  - Earlier the same day Tim had called a drawing-office title block "very mechanical". The rail is the same intent — a sheet that reads as an engineering firm's rather than a PowerPoint template's — without the gridded cells.
  - **Every line in the rail is the investigator's to change (DECIDED Tim, Oct 13, 2026).** Tim: "All text on the rail needs to be editable by the user." The rail is generated — the client and address from the Customer File, the date and the readings from the survey, the figure number from the slide's place in the book — and generated is right until the one time it is not. So every block takes his words when he writes any: the client, the address, the drawing title, the date and the line under it, each boundary's name, each reading's label and its number, the section headings and the figure number. The readings are included deliberately, on his call, and a reading he has written over no longer has to agree with the survey behind it. Nothing is stored until a block is typed over; emptying a block drops what was written and the generated line comes back, which is the way out and is the same gesture as the edit. A reading is keyed by its boundary, so a surface renamed in Floor Survey keeps the words written about it.

---

## Combined View

- **The combined sheet is a reference, and it comes last (DECIDED Tim, Oct 20–21, 2026).** Tim: "Combined view is confusing the way we have it — multiple legends, multiple high/low pills, just not usable. That's why there's Combined View and it's just showing the topos: no legend, no high/low/delta pills. That's why it's last: it's a reference, and it references what's before."
  - **Why it carries neither.** One boundary gets one colour scale and one H / L / delta. Put every boundary of a level on one sheet and that becomes a column of scales and a column of pills down the margin — and each one is re-ranged to its own high and low, so they cannot be read against each other anyway. A key that cannot be compared is worse than no key.
  - **So the sheet is the drawings.** Every boundary of the level, nothing else on it.
  - **And it is last, not first.** It is read after the boundary sheets, as the thing that puts them together — which is the opposite of leading the level, where it was the busiest drawing in the book and the first one seen.
  - **Named Combined View.** Tim first said "combined view for exhibit" and took the tail back the same day: "I don't think it sounds good... just combined view."
  - **This supersedes** `VISION.md` §12's "Floor Survey starting with Combined as Figure 1" and the Oct 1 slice line "Combined / All when useful, then each named boundary."

---

## Report Builder: Pictures pages

- **No logo on a Pictures page, and the photographs get the page (DECIDED Tim, Oct 8, 2026).** Tim: "Do we need the logo on that page? Keep the logo off and we can increase the size of the picture." The three-quarter rule earlier the same day came from the photographs crowding the Sandia Geo logo in the corner; with the logo off this page there is nothing to crowd, and the grid uses the whole area under the header. Every other sheet still carries the mark.
- **How many across is the choice; rows follow (DECIDED Tim, Oct 8, 2026 — SUPERSEDED by the two-row ceiling above).** 3, 4 or 5 across, picked on the rail, stored per page, 5 by default. Tim asked for pairs (3×1, 4×1, 4×2) and agreed to the simplification: "4×2 really doesn't make a difference", so rows are computed from how many pictures the page holds rather than chosen. One decision instead of two, and no chosen row count can leave a photograph without a cell. Fewer across widens each column and makes each picture bigger — as long as it does not push the page onto another row, which shares the same three-quarter block between more rows.

---

## Report Builder: rail previews

- **The rail shows the page, not a blank box (DECIDED Tim, Oct 8, 2026).** Tim: "Is there any way to put a preview on the slide? Right now they are just blank, I'd really like them to be a preview." Each thumbnail now renders its own page at sheet size and scales it down, so it is the page rather than a picture of one — it stays right when the page changes. Editor chrome (the lock bar, the Import toolbar, placement outlines, resize corners) is left out, the same set the print deck drops: a preview shows the deliverable.
- **A Floor Survey slide's drawing is a photograph.** That drawing is a live canvas belonging to the slide being looked at and there is only one of it, so a preview cannot mount its own. A small picture is taken while the investigator is on the slide; previews fill in as the deck is worked through and then stay. Rendering every level up front was the alternative and was rejected as too slow to open a report with many levels.

---

## Report Builder: Lock View

- **Lock View holds the framing (fixed Oct 8, 2026, found by Tim).** Tim: "I want to get the layout on the screen that I want and then lock it. The lock did not work, I was able to lock it and still move everything around." Lock saved its state and flipped its own label, but the live view was never told, so a locked slide still panned, zoomed, resized and let the chrome be dragged. It now freezes all of that and hides the corner grips. Settings are deliberately not frozen: turning contours off on a locked slide is the reason to lock it first.
- **Lock the picture, not the rendition (DECIDED Tim, Oct 8, 2026).** Tim: "Each Floor Survey slide has to have its own rendition. It needs to lock the picture but not the view." Two different things were one thing. The **picture** — where the plan sits, how big it is, how the building is framed — is the report's, shared by every Floor Survey slide, and that is what Lock View pins. The **rendition** — contours on or off, palette, labels, what is actually drawn inside that frame — belongs to the slide. So the move works as he described it: frame it once, lock it, duplicate the slide, and turn the contours off on the copy for a data-only page, or point it at another level. Duplicate already inserts the copy next and carries the settings with it. A slide that has not been given its own rendition reads the report's default; changing one slide never writes back to that default.
- **Levels land in the same place, whatever size their plan was exported at (DECIDED Tim, Oct 8, 2026).** Tim: "It's two levels of the same floor plan, so that's a ridiculous statement. If we have different zooms then the app is not working correctly." He is right. The stored view held the centre as raw image pixels, so the same camera put a different part of the building in the middle of the page on a level whose plan happened to be a different pixel size. The centre is now a fraction of the plan and the zoom was already a multiple of fit, so the framing is independent of how the plan was exported. Levels of one building flip with the plan nailed in place — which is the point of the flip chart.

---

## Customer File setup

- **Leaving the plans step can never be blocked (DECIDED Tim, Oct 6, 2026).** Tim, from the field: "There was no way for me to get out of that screen... I have to close it all the way out." Done and Back both waited for plan processing and room recognition to report finished. Neither reports when it never starts, so a recognition worker that could not load left both buttons visible and doing nothing, and the only way out was force-quitting the app. The wait is now capped: past the cap the busy state is cleared and the investigator leaves. In-flight work finishes if it can, and anything already written is already saved. A visible button that does nothing is worse than no button.

---

## Quick Capture

- **A run is a named set (DECIDED Tim, Oct 10, 2026).** See "File Explorer shows the pictures now" above for the naming and what it does to downloads.
- **The controls follow the part of the screen you can see (DECIDED Tim, Oct 10, 2026).** Tim, from the field: "When I pinched the zoom in I just know the buttons went away. Can you make the photo button just floating?"
  - The viewfinder is fixed to the page. A pinch on a phone does not move the page — it shrinks the window onto it and lets you pan around — so the bars stay where the page puts them, outside what is now visible, while the camera keeps filling the screen. The shutter was still there and still worked; it could not be seen.
  - The app already asks not to be zoomed (`user-scalable=no`), and iPhones deliberately ignore that for accessibility. So the answer is to live with the pinch, not to fight it.
  - The controls ride on one layer, and that layer is mapped onto the rectangle `visualViewport` reports as visible, scaled back down so the shutter stays the same size under a thumb. **At normal zoom nothing is applied at all**, so proven capture behaviour does not move for a fix aimed at the zoomed case.
  - **Done travels with the shutter.** Being able to shoot but not leave would be a worse trap than the one being fixed — see "Leaving the plans step can never be blocked", Oct 6.
- **Tapping anywhere to capture is deliberate, not a bug.** The viewfinder says "Tap anywhere to capture" until the first photograph is taken. Raised by Tim alongside the vanishing button and confirmed as working as designed.

---

## Distress Survey working surface

- **The stage behind the plan is white (DECIDED Tim, Oct 6, 2026).** Tim: "The background in Distress Survey is black, I would like to change that to white like Floor Survey." It was a dark grey, inherited from the standalone app; Floor Survey's working surface is white, and the two should not read as different products. A named change to the integrated capture app under the Oct 4 rule. Nothing else about Distress capture changes.

---

## Sizing of anything drawn on a plan

- **Two modes, one module (DECIDED Tim, Oct 4, 2026).** Toolbox had four different rules for sizing things drawn on a plan: screen-anchored (topo and field point labels and dots), raw image-space with no conversion at all (the High/Low markers), a browser-window tier (the stats pill base, 24/32/40 by `window.innerWidth`), and plan-proportional (all of Distress Survey). Tim: "they are tiny... for some reason we still have some formatting that doesn't look right between the different screen sizes. I would like to fix that issue once and for all."
- **The unit was not the mistake; the missing anchor was.** A size has to be anchored to something, and these were anchored to three different things — one to nothing at all. Distress already solved it: a fraction of the plan's long side, which is identical at any zoom, on any screen, and on paper.
- **Capture reading marks zoom with the plan (CHANGED Tim, Nov 1, 2026).** Reading labels and dots are plan-proportional — a fraction of the plan — so they shrink and grow with canvas zoom like everything else on the drawing. Tim: points were supposed to scale with the zoom, “just like everything else just like readings,” and size 6 was still not small on a fit overview while the label floor was stuck at 6. Label size floor is 2. Capture chrome that is not a reading mark — colour legend, H/L/Δ pill, High/Low markers — stays screen-anchored so those stay readable in the hand. This narrows the Oct 4 line below for reading marks only.
- **Capture chrome (legend / pill / High/Low) stays screen-anchored.** Zooming into a plan to place work and having that chrome stay readable is still proven for a device in your hand. It does not apply to the reading dots and labels themselves.
- **Presentation is plan-proportional**, and chrome **scales with the plan**: resize the topo on a slide and the pills and markers grow and shrink with it, the way resizing an image does. This applies to everything that produces a picture that leaves the device — report slides, Floor Survey export, and the recovery PDF.
- **The colour legend is the exception (DECIDED Tim, Oct 5, 2026).** Tim: "I don't want the legend to grow or shrink with the topo." The legend is a key to the drawing, not part of it, so on a page it holds one size however large the plan is drawn — the same size on every slide. The markers and the pill still scale with the plan, because they annotate points on it. In the capture app nothing changes.
- **The window-width tier is deleted.** It was the purest form of "the same file looks different depending on the screen."

---

- **The stats pill has no Auto: set it once and it stays (DECIDED Tim, Oct 15, 2026).** The pill's size used to be picked from `window.innerWidth` — 24, 32 or 40 — and when that tier was removed an "Auto" idea and a "Use Auto size for this screen" link survived it. By then the link only reset the size to a fixed 32, on any screen, under a label promising something about the screen. Tim: "I don't think I'll ever use that setting because it's always wrong. I think you just adjust it to the size that you want, it stays that size." So the link, the Auto label and the window listeners are gone. The size is the last one set, kept on this device and used by every job on it; 32 is only where it starts. Tim accepted per-device: "it can be for this device, although it would be nice to just change it one time and it stays one time" — which is what it does, since the size has never been stored per job.
- **Sizing ownership: capture vs report (DECIDED Tim, Oct 27, 2026).** Capture sizes (Floor Survey legend / labels / High-Low markers / stats pill, and Distress numbered pin size) start from screen-class defaults and stick **per Customer File on this device**. Report Builder sizes start once for the 11×17 sheet and live only in that Customer File’s report (`floorLayout` locks + view settings; Distress pins on `reportBuilder.penLog.pinScale`). Report paths — live slide, rail, compose/print, reopen — must not read capture size prefs (`stats-chip-size`, `stats-chip-size:<id>`, `dpp-size:<id>`, `fs-capture-sizes:<id>`, `ds-capture-sizes:<id>`, `topo.legend.v1`). Reading dots on a report use sheet defaults (`reportPointStyle`), not capture `dpp-size`. A `settingsOwnedByHost` Topo mount (live drawing or rail) sizes the pill from `floorLayout.pillLock` only and does not subscribe to capture pill events. Capture adjustments must not rewrite the report; report adjustments must not rewrite capture or another Customer File. Pinch/zoom drawing rules unchanged. Narrows the Oct 15 “every job on this device” pill rule for **report**; capture may still differ per file on one device.

- **Distress numbered pin size (DECIDED Tim, Oct 27, 2026; control placement CHANGED Tim, Nov 3, 2026).** “Pin” means the numbered photo/damage-location markers, not the drawing pen. Capture: labeled **Pin size** −/+ in the **Select a pin** window (below the heading, above the scrolling pin list; stays visible while the list scrolls). Not a floating panel on the canvas. Screen-class default once per Customer File on this device (`ds-capture-sizes:<id>.pinScale`); rotate/resize must not rewrite it; plan-proportional drawing and pinch/zoom math unchanged; hit target stays independent of visual scale so smaller pins remain usable. Changing size must not select or edit a pin or close the window. Report: labeled **Pin size** slider on the Pen Log / Picture Locations panel; stored only as `reportBuilder.penLog.pinScale` (default `1` = proven 11×17 diameter); missing field seeds only itself; never reads capture prefs for first paint, rail, reopen, Presentation, or print.

- **The pill is set to any size wanted, and the setting reaches all of them (DECIDED Tim, Oct 16, 2026).** The stepper stopped at 20px with the minus greyed out, and at 56px. Tim: "I do not need to be limited to change the pill size to the size that I want." The ends are now 8 and 120. The same setting now reaches every pill: the floating chip used to hold its type at 9px and its padding at 4px however small the pill was set, so a level set to 14 showed two pills on the drawing that had shrunk and a third that had not — "the sizing did not apply to all three pills in this scenario." One setting, one size, three pills.

- **The colour scale and the readings are pieces on the page, each moved alone (DECIDED Tim, Oct 17, 2026).** Tim: "putting the contour legend in the pill, one place, and being able to move the floor plan with contours separately... those need to be able to move just like they do on the FS page," and then, on seeing them joined: "those need to be movable separately — the high/low/delta pill, the contour legend, those are all movable." They were painted into the plan's own picture, so panning the plan carried them along and neither could be put where the sheet wanted it. A Floor Survey slide now draws the plan, the contours, the readings and the High and Low markers — the markers point at a spot on the floor, so they stay in the picture, travel with it, and are nudged on the drawing as they always were — while the colour scale and that boundary's H / L / Δ are **two boxes on the page**, one of each per boundary. Each is dragged on its own and neither moves when the other does. Sizes come from the controls that have always set them: Legend size for the scale, Stats pill size for the readings, both in the panel, which is how they behave on the Floor Survey screen; neither box carries corner handles, because two controls for one size is one too many. Neither shows an outline or a handle until it is pointed at.

- **The text box works the way PowerPoint's does (DECIDED Tim, Oct 17, 2026).** Tim: "we talked about the text box tool and the functionality was supposed to be almost exactly like PowerPoint... I know the text box is not correct." It was wrong five ways, each checked on the sheet rather than in the code: the button dropped a box at a fixed spot, with no outline and no caret, so on white paper nothing appeared to have happened; the writing surface was a thin strip across the top of the box, so clicking the middle of it did nothing; the border did not move it; and an empty box left behind stayed on the page invisibly for ever. Now the button arms the tool and the sheet takes a crosshair, the next click or drag says where the box goes and how wide it is, the caret is already in it, the whole inside is the writing surface, the border moves it and the words inside are for selecting, and an empty box is thrown away when it is left — as PowerPoint throws one away.

- **Font colour, numbering and justify (DECIDED Tim, Oct 17, 2026).** Measured against the Home ribbon, the bar was missing three things an investigator reaches for. The coloured dots on it had always been the *annotation* colour — the ink of a circle or an arrow — so there was no way to make a word red. There is now a font colour button in PowerPoint's own form, an A over a bar of the colour it paints, with the palette on the chevron beside it; a Numbering button beside Bullets; and Justify beside the three alignments. A run carries its colour and a paragraph knows whether it is bulleted or numbered, so both travel with the Customer File and both map straight to .pptx if the deck is ever exported. The text box icon was redrawn as well: a dashed box with a large A and a text cursor, because the old one read as the picture icon standing next to it.

- **Two rows is the ceiling, period (DECIDED Tim, Oct 20–21, 2026).** Tim: "no more than 2 rows ever... otherwise it's too much," and on seeing a single column offered two deep: "1x2 NO." Then: "Pictures were fixed after seeing layout issues. Two rows is max, period."
  - **Why a third row fails.** The rows share the block's height between them, and a picture is sized by whichever of its two dimensions runs out first — so a short row makes a NARROW picture as well as a short one, however wide its column is. Ten photographs two across is five rows, and they came out the size of postage stamps marooned in cells many times their size.
  - **One column is one picture given the whole sheet, and nothing else.** Two stacked down a single column is the strip thrown out before.
  - **What a page is offered:** ten → 5 × 2; eight → 4 × 2 or 5 × 2; six → 3 × 2, 4 × 2, 5 × 2; four → 2 × 2, 3 × 2, 4 × 1, 5 × 1; one → the whole sheet. A grid chosen by hand is kept. Ten photographs per page is unchanged.
  - **One row sits at the top of the sheet**, as tall as it needs to be. It used to take the whole height of the block, and because a picture sits at the foot of its cell so the captions along a row line up, two photographs ended up along the bottom edge under most of a page of white. Tim: "That doesn't even make sense at all."
  - This supersedes the Oct 8, 2026 entry below ("3, 4 or 5 across, 5 by default") and tightens the Oct 16 entry, which offered one across generally.

- **A Pictures page starts on the grid that fits it (DECIDED Tim, Oct 16, 2026 — superseded in part above).** Every page was laid out five across, so eleven photographs made a full page and then a page holding one picture a fifth of a row wide, marooned in the corner. Tim: "it just strands a photo, but we also have the functionality of changing the layout — so if we have 10 pictures per slide and we can change our grid to 5 by 2 or 4 by 2 or 4 by 1, 5 by 1, then it would probably look less improper." So a page opens on the grid that leaves the fewest empty cells, no more than two rows deep: one picture fills its sheet, four sit in a row of four, six go three and three, ten is still five across. The choice stays his — the rail now offers one across up to five, each named for the grid it makes of that page, and a grid chosen by hand is kept. How many photographs go on a page is unchanged at ten, and the rows still follow from the page rather than being picked separately, so no choice can leave a photograph with nowhere to go.

- **It is "Corrected for Flooring Differences" (DECIDED Tim, Oct 16, 2026).** The shipped decks say "Corrected for Floor Differences" and the figure rail has always said flooring. Tim, asked which is right: "proper English wins." Flooring is what is actually corrected for — the covering underfoot — and it is the word the app uses everywhere the investigator meets it: "Correct for flooring", "Flooring correction", "Active flooring corrections". The cover page now says it that way too; the rail already did. A cover built before this that still carries the old line word for word takes the new one, and a line someone has written over is left alone. This supersedes the wording quoted in the Oct 3 cover entry and in VISION.md, which was updated to match.

- **A tap on a pill does nothing (DECIDED Tim, Oct 16, 2026).** Tapping the High or the Low reading — on the floating chip or on a pill drawn on the plan — used to highlight that point on the drawing. Tim: "if you click the numbers on the high low pills it highlights the high or the low on the top, I don't think I want that." The pill is a readout and a thing to drag out of the way, not a control. Dragging is unchanged, and nothing else highlighted a point that way, so the highlight went with it.

## Readings are printed in tenths

- **Tenths of an inch is the standard, and always was (STATED Tim, Oct 8, 2026).** Tim: "These are inches in tenths, so .57 is stupid — it'll never be .57. It'll be .5, .6, .7. Tenths are the default by design; it's what we measure in." And on the record of it: "Tenths is always the default. It's not now — it always has been. You just didn't realize it."
- Not a change of direction. The app printing two places was a defect: it invented a digit the instrument never produced, so a floor read in tenths reported a difference of 1.57 in. Fixing it brought the app to the standard; it did not set one.
- **One decimal place everywhere a reading is drawn or printed:** point labels, the High/Low/difference pill, the colour legend, the figure rail, and the composed report figures.
- **Storage is unchanged.** A reading is kept exactly as it was typed; only the display rounds. Data entry and the recovery PDF still show the typed value, because that is where it is entered and what it exists to recover.
- Tim's remark that a partner occasionally reads a half tenth was background, not a requirement. Nothing was built for it.
- **A reading is shown the way it was taken: the hundredth appears only when it was typed (DECIDED Tim, Oct 15, 2026).** Shown that the plan reads 9.00 on Data while the chip beneath it reads 9.7, Tim first left it alone: "if someone wants to put in a 9.15 that's fine, it's not something I'll ever do, but functionality is OK, it doesn't cost us anything, it's already built that way." Looking at a whole Main Level of them the next day he settled it: "if we were only to show the tenths and not the hundredths this would really clean up... we can still show the hundredths, but only if they're typed in. If we don't have a hundredth typed in, then we don't show the zero."
  - So 9.30 prints as 9.3 and 9.15 prints as 9.15. One place is the floor: 9.00 prints as 9.0, not 9, because a measurement with no decimal reads as a count.
  - This is the rule on every surface that shows a reading **as entered** — the Data plan and its list, Review, the point detail, the keypad's repeat, the transition corrections, the recovery PDF. Where a reading is **presented** rather than entered it is still rounded to tenths, as above: Topo, the H/L/Δ pill, the colour legend, the figure rail and the report figures.
  - Storage is still untouched. A reading is kept exactly as it was typed; only the display changes.

---

## One job, two devices

- **Check Out brings the copy current (DECIDED Tim, Oct 10, 2026).** Checking out a job the device already held took the lease and handed back whatever was on that device, fetching nothing. Tim set a job up on his phone, synced it, surveyed on his iPad, checked that in, then checked out on the phone and was given yesterday's copy with the plans and none of the readings: "I checked out an empty copy and syncing them gave me my numbers, which also is not a good thing." It reconciles now — the ordinary component exchange, so newer local work is pushed rather than overwritten — and if it cannot be brought current the lease is released rather than held on a stale copy.
- **A copy knows, offline, that another device holds it.** The lock lived only in the device's localStorage and was only written while listing the Cabinet, so a device that had not listed since the lease was taken — or had no signal to list with — presented the job as ordinary and editable. The fact is now written onto the Customer File itself, so it survives a reload, cleared site data, and having no network at all.
- **Marking a copy is not an edit.** The customer component's revision falls back to the record's `updatedAt`, so stamping it carelessly would make the device that is *not* the authority look like it held the newest contact details. Nothing in the mark touches a timestamp.
- **Having a copy is not permission — holding the lease is (DECIDED Tim, Oct 10, 2026).** A job created on a device and synced up had never been through Check Out, so no lease existed for it, and the whole working-authority model only applies to a job that has one. That is how the phone and the iPad both ended up holding this job with nothing to refuse either of them. Tim: "It shouldn't have allowed me to open that file on my iPad mini regardless."
- **So a device that puts work into the Cabinet takes the lease on it.** After this there is one kind of local copy instead of two, and everything already built applies to it: the server refuses a second device, Check In releases and removes, and the held-elsewhere mark has something to report. A job created and synced now reads *Checked out to this device — Check in when finished*, which is what it is.
- **The claim never fails the sync.** The work reached the Cabinet, which is what Sync Now promised, and saying otherwise would be describing a success as a failure. If the claim itself fails the device simply is not the authority, and says so.
- This replaced a stopgap, not a principle: `MILESTONE.md` allowed first placement into the Cabinet by plain Sync "until an explicit Place/Check Out UI exists", and the test that asserted a first upload must *not* take a lease encoded that stopgap. Both now say the rule.
- **Sending a file to the Cabinet always gives up the lease (DECIDED Tim, Oct 19, 2026).** Tim: "Send the file should release everything so that someone else can work on it, period, regardless of where it was taken. If I took it on my phone originally and sent it up to the Cabinet, then I'm assuming something or some other device is going to work on it. So we should always give up any sort of lease." Putting a job back is handing it over; there is no such thing as filed-but-still-held.
- **Which makes Send and Check In one action.** Both now mean: put the work in the Cabinet, give up the lease, clear the device. The only thing left between them — whether a Cabinet copy already exists — is Toolbox's problem, not the investigator's. Two buttons that sound different, one of which silently refused a file that was checked out, is what sent Tim round in circles on Oct 19.
- **Nothing is released and nothing is removed until the Cabinet copy is verified complete.** If the upload is short a photograph the file stays on the device and says so. This is the existing Check In rule and it governs the merged action.

---

## The field checkpoint reaches the Cabinet every time

- **A Save mints a new checkpoint id (FIXED Oct 11, 2026).** The Floor Survey recovery PDF was stored under one stable name per level and overwritten on every Save. Sync treats media as immutable — it skips the upload when the id is already in the Cabinet and skips the download when the id is already on the device — so the Cabinet kept the **first** recovery PDF a level ever had, and every Save after that stayed on the device. Silently, in the one thing that exists to survive a lost device.
- **This is the Save-checkpoint rule, not a change to it.** One checkpoint per survey, replaced in place, the new one written successfully before the previous is retired, and no Save 1 / Save 2 / Save 3 history: the old object is deleted as soon as the record stops pointing at it. The only thing that changed is that the replacement has a name of its own, which is what makes it travel.
- The `fsrec_` prefix is kept, because the sync collector and the local cleanup both recognise checkpoints by it.
- Found while tracing media for the contour layer, which had the same shape and was built with a fresh id from the start.

---

## A picture the job can travel without

- **One report picture used to end a whole Check Out (FOUND in the field, Tim, Oct 21, 2026).** Tim checked 4925 Edwards Drive out three times on an iPad mini and got nothing each time: "I have checked out 4925 Edwards three times and it does not show up on my iPad. It doesn't even show that it's checked out." The row stopped at **report pictures 0 of 1** and went back to Check Out. The Cabinet held the report but not one of its pictures; the fetch failed; and a materialization that fails releases the lease behind it, so the job neither arrived nor looked like it had ever been asked for. The error the screen had to offer was "Not found".
- **Which pictures the job cannot travel without: plan images and Distress photographs.** A level with no plan picture, or a pin with no photograph, is not a job anybody can work. One of those missing still stops the exchange dead, still leaves nothing on the device, and still lets go of the lease.
- **Which it can: report pictures and Diagnostics figures.** They are desk-side composition material, and neither Report Builder nor Diagnostics is required to work offline at all (DECIDED Tim, Oct 3, 2026). Report Builder already held the right position on this in its own code — "a missing picture is not a failed report" — and the exchange did not. The job travels, the report travels with it, and the picture that did not travel is **named on the screen** instead of turning up as an empty frame days later.
- **Check In applies the same test from the other side.** A report picture this device still holds that did not reach the Cabinet is a failed upload with something real to lose, and it still keeps the job here, because Check In clears this device afterwards. A report picture that is in neither place is already gone; refusing to file the job will not bring it back and would strand the job on one device, so it is named and the job goes.
- **A refusal now says what it refused.** "The File Cabinet could not hand over a plan image this job needs, so the job was not brought onto this device. Nothing here was changed." Offline and sign-in keep their own wording.
- Sync Now's answers are untouched: "Sync complete." and "Everything is already synced." A picture that exists nowhere is nothing to upload, so neither sentence is made to carry a failure.
- **The back door could not answer the question the stall raised.** File Explorer lists every picture a Customer File refers to and marks the ones the Cabinet does not hold as **Not stored** — plans, Distress photographs, Quick Capture, Floor Survey recovery files, Diagnostics figures. Report pictures were the one kind it never looked for, so "is that picture actually in the Cabinet?" was the one question it could not be asked. Now the report's cover overview and its placed pictures are listed too, under Report Builder, stored or not stored like everything else. Both routes were missing it: the server listing and the client fallback for when that route is not deployed.

---

## Check Out holds, and this device knows who it is

Found by tracing Check In and Check Out end to end after a Check Out failed repeatedly in the field (Tim, Oct 22, 2026: "do another deep dive in check-in check out and make sure that it's working right, this is very key to this app obviously").

- **A foreign Check Out was only as durable as localStorage.** The mark on the Customer File itself exists because "a lease that lives only in the Cabinet cannot be read from a crawlspace" — it survives a reload, cleared site data, and no network. The screen honoured that mark. The route gate and the database guard asked a different question: this device's lock map in localStorage, which is only written while listing the Cabinet and which Safari clears from a site left alone for a week. A phone whose storage had been cleared would open Distress Survey on a job its iPad was holding, draw on it, and keep the writes. The copies now put the map back, before the first screen is drawn and again whenever a copy is read, so every gate asks the same question.
- **The map stays the live answer; a record handed to a save does not.** An in-memory copy can be a snapshot taken before the other device let go, and refusing on that would block work on a file nobody holds any more.
- **Taking the lease ends "somebody else has this" here.** Browsing the Cabinet does not rewrite the lock map, so a device still carrying a stale foreign lock for a job it was checking out would acquire the lease and then have its own save refused by its own guard — failing the Check Out and handing the lease straight back, with nothing on the device and no sign it had been checked out. Exactly the shape of the field failure. The lock goes the moment the lease is ours.
- **Writing the mark is the one save the lock must not refuse.** That save is the lock being applied, not work on a copy this device does not own.
- **The device id outlives localStorage now.** It decides which device holds a Check Out and lived in localStorage alone. A device that lost it could no longer check its own files in OR out: the Cabinet still named an id nothing answered to, Check In told the investigator to go and use the device already in his hands, and Check Out answered "checked out by another user or device". The job was stuck for every device with nothing wrong with the job. The id is mirrored into the database, where the Customer Files live, and the two are reconciled on start. **This is not Take Over** — a device that is genuinely lost or broken still needs that, and it is still not built.

---

## Take Over, and getting a job out of the Cabinet

**AUTHORIZED Tim, Oct 22, 2026:** "I think we should definitely do a turn takeover" — and, on the Cabinet: "there's a couple jobs in Explorer right now but have nothing and I can't delete them."

- **Take Over is explicit recovery, and it does not ask the holder.** The reason to use it is that the holder cannot answer: a device lost, broken, or wiped still names itself in the Cabinet, and the job was stuck for everybody, its owner included. It is behind a confirmation that says plainly what it costs: work the other device never synced stays on that device and can no longer be sent.
- **Take Over lives in File Explorer, and nowhere else (Tim, Oct 22, 2026: "take over should only work from explorer").** It was first built onto the File Cabinet row and that was wrong: the Cabinet is the ordinary run of work, and nothing there should let a job be pulled out from under the device holding it. The back door is where the things done *to* a job belong. The Cabinet row for a job held elsewhere stays gray and offers nothing.
- **Deleting a job is done from File Explorer (Tim, Oct 22, 2026: "you do not get to decide whether or not I can delete something from Explorer ... this is my app").** Delete is on every row, it is permanent, and it asks first with a confirmation that says it cannot be undone. The Cabinet keeps its own Move to Trash as the recoverable route; Explorer's Delete is the one that ends it.
- **The lease rides on the Explorer listing so the back door stays on its own read-only route.** Browsing must not reach past `explore/` to find out who holds a job, so the listing carries the bare facts of the lease — who, which device, when — and nothing else.
- **An ordinary Check Out still refuses.** Take Over is its own route on the Worker, not a flag on the acquire, so nothing can slip past the refusal that protects a live lease by accident. It is still one conditional write, so two devices cannot both win it, and the lease it writes records who it was taken from.
- **Everything after the lease changes hands is an ordinary Check Out.** There is no second path through materialization to keep in step with the first. The old device, if it ever comes back, learns on its next Cabinet listing that the job is held elsewhere and goes read-only — behaviour that already existed.
- **This supersedes "Take Over — not in this foundation slice"** in `MILESTONE.md`.
- **A cloud-only job can be moved to Trash from the Cabinet.** The capability existed and had no way in: the only route to Trash ran through a device's own working copy, so a job you did not want on the device — an empty one, a mistake — could not be deleted at all. Check Out first, then delete, and an empty job may not even check out.
- **It is the Trash the Cabinet already has, not a permanent delete.** Restore and Delete permanently both live in that Trash and the 120-day retention intent stands. The action is drawn only where the move is allowed — no copy on this device, no lease on it, not already trashed — so it never offers something that will be refused.
- **It sits behind the row's own ••• menu, not beside Check Out.** Two buttons on one row wrapped the address and the date on a phone; the working surface comes before the chrome. Same menu the Customer Files rows already use.
- **On-this-device ••• Delete gate (DECIDED Tim, Nov 7, 2026).** List ••• still centers on Check In. It also gatekeeps delete: if the file has **no** Distress pin locations with pictures and **no** Floor Survey points, **Delete** removes it locally from that menu. If it has either, the menu shows a short note that the file can only be deleted from Explorer because it has customer data. A floor plan alone is **not** that bar.
- **File Explorer stays read-only** and now says where deleting happens, so looking for it there is no longer a dead end.

---

## Connectivity, and what counts as proof of it

- **`navigator.onLine` is not a connectivity test (FOUND in the field, Tim, Oct 9, 2026).** It reports whether a network interface is up, not whether anything is reachable. Tim, on an iPad mini tethered to his phone: "The screen got extremely slow and locked up... my iPad does not have Wi-Fi, I was using my cell phone as a hotspot. My phone lost signal but it never lost the link to the iPad." The link stayed up, so the app never went to offline mode.
- **Only the false direction is reliable.** No interface means no network, so that stays as the cheap negative. The positive has to be proved by a request that is allowed to fail — a HEAD at the app's own origin with a three-second deadline, asked fresh each time, because it changes while you are standing in a crawlspace.
- **Every request gets a deadline.** Nothing in sync or the service worker had one, so on a link that accepts connections and never answers they waited for the operating system, each holding one of the handful of connections Safari allows to a host. That is the difference between an app that is offline and an app that is stuck.
- **A reload must always be able to fall back to the cache.** The service worker served navigations network-first with no timeout, so opening Toolbox during exactly that failure was the one thing that could not recover.
- Sync Now answers in three seconds when there is nothing there, rather than looking like it is working for forty-five.

---

## Two views of one level on a sheet

- **A Floor Survey sheet can carry the same level twice (DECIDED Tim, Oct 9, 2026).** Tim: "It's a long narrow house and our space allows — maybe I can just put another floor plan that shows the data points." One shows the contours, the other the readings, side by side on the paper the first one is not using.
- **The rail's controls drive whichever view is selected.** Tim: "Whichever view is highlighted, that's what the rail controls control." Each view keeps its own rendition; the camera stays the book's, so the pair is framed as one figure.
- **Selection is screen-only.** Which view is being driven is marked by brackets at its corners and never prints — the sheet is a presentation, not a selection surface.
- **The second view opens as a copy of the first, and nothing else.** Floor Survey already has the control that makes one of them readings-only — Colour fill / Cells / B&W lines / Points only — and it is already in this rail. Tim: "I don't want you to reinvent something, it's already in the code, it's already in the rail functions."
- **A mounted view does not re-fit when its frame resizes**, so going from one view to two left the first still fitted to the full-width frame it was born in, and the pair came out at two scales. Both are dropped and remounted when the count changes, and they now frame identically.
- **A picture's chrome scales with the picture, and the readings were the exception (FIXED Oct 10, 2026).** The symptom was recorded as the plan drawing at a quarter scale with the readings at full size. Measured, the plan was exactly right — fitted to its frame in both layouts — and the readings were the whole fault: they were screen-anchored, so halving the frame doubled their size *relative to the plan* and they swamped the drawing. Chrome's share of the plan went 2.8% at one view to 4.5% at two; it is now 2.67% and 2.42%.
- The Oct 4, 2026 rule already said presentation is plan-proportional and chrome scales with the plan. The H/L/Δ pill and the High and Low markers were converted then; the reading labels and their dots were missed. They now use the same helper on a report. Capture reading marks later moved onto plan-zoom sizing (Nov 1, 2026); capture legend / pill / High/Low chrome stays screen-anchored.
- At the default fit the two formulas land within about 5% of each other, so an existing one-view slide does not move. The difference only appears once the plan is resized — which is the case being fixed, and the same reasoning as the legend.
- The live slide and the composed figure now size labels by one rule instead of two approximations of it, so a composed figure matches the slide it came from by construction.

---

## Handles on the floorplan

- **90° corner pulls, not tiles (DECIDED Tim, Oct 9, 2026).** Tim: "I don't like the circles on the corners, I like the corner 90 degree pulls better for this, and only present when the floorplan surface is selected. The circles printed." A filled tile sits on the drawing and reads as part of it; two lines meeting at a right angle frame the corner and leave the drawing visible underneath.
- **Only while the surface is selected,** and never on paper.
- Outstanding: Tim is seeing round handles that print. Neither set in the code is round and both are suppressed in print, so there is a third thing not yet found. To be settled from a screenshot of the printed sheet.

---

## Writing on a report sheet

- **A text box grows with its text (DECIDED Tim, Oct 9, 2026).** Tim: "The text box is not like a PowerPoint text box, it's still some weird thing that we started with." It was a fixed rectangle with the text clipped to it, so past about the fourth line the writing was still there and invisible. Its stored height is the floor it starts at now, never a lid, and its grip sets the width — the measure the words wrap to — not the height.
- **The rail carries a note the investigator writes (DECIDED Tim, Oct 9, 2026).** Tim: "Put a text box on the picture rail that gives me access to basically all of the formatting controls." It is the same kind of field as the rest of the report's writing, so the formatting controls in the top rail work on it with nothing added. Available on every railed page, not only Pictures.
- The field shows where it is on hover and when the caret is in it, and is invisible otherwise; nothing of the field itself prints, only what was written. An empty box ruled onto every figure would be chrome on a page whose point is not having any.

---

## North on a report figure

- **The arrow is derived, not left at zero (DECIDED Tim, Oct 9, 2026).** Tim: "Get the arrow pointed in the correct direction, oriented for the floor plan. Distress Survey is right."
- **The arrow is Distress Survey's own (DECIDED Tim, Oct 9, 2026).** Tim: "I like the north arrow that is already in Distress Survey better than what we have. I liked the little colour in it too." Same geometry, same paper dial and ink stroke, and the same `--accent` red the pins are drawn in — so the two marks on a Toolbox drawing belong to each other. The whole instrument turns, the N with it, as it does there.
- **The rule comes from Distress Survey,** which already answers this: the front door's real-world facing is known, and the arrow turns so that facing lines up with the direction the front door lies in on the plan.
- **One correction to it.** Distress assumes the front of the building is drawn at the bottom of the plan. Tim: "I rarely place the floor plan where the FD is always one direction." Plan Setup already records where the front door was tapped, so that direction is measured rather than assumed. Where the plan *is* drawn front-down the measurement comes out the same and this reduces to exactly Distress's rule; where it is not, the report is right and the front-down assumption is not.
- **A hand turn still wins.** Turning the arrow on a sheet pins it for that sheet; untouched sheets follow the front door.
- Where the plan is not drawn front-down, Distress Survey's own on-screen arrow will differ from the report's. The report's is the correct one. Distress capture is not changed here.

---

## The rail on every figure page

- **Every figure page carries the rail (DECIDED Tim, Oct 9, 2026).** Tim: "Everything gets the rail — that's the whole point of that rail, isn't it?" Floor Survey, Picture/Damage Locations, Pictures, Diagnostics, and any page type added later. Each one's own heading, figure number and brand mark come off the sheet, because the rail already carries all three.
- **Three pages do not take it.** The cover, which is its own design and carries its own mark; Discussion, excluded from the start; and a reserved placeholder ("No Floor Survey is stored on this Customer File"), which is scaffolding, not a figure — given a rail it announced a drawing title and a survey date over an empty sheet. A placeholder keeps the corner mark and the page number.
- **One rule, not a list of page types,** so a page type added later gets the rail without anyone remembering to add it.
- **Pictures pages:** same rail — residence, address, drawing title, figure number and the mark.
- **The compass is only on drawings of the building** — Floor Survey and Picture/Damage Locations. A sheet of photographs is not oriented to anything.
- **Five across stays.** With the rail, five across gives a 2.52 × 3.36 in plate; without it, 2.95 × 3.93 in. The rail costs about half an inch each way. Four across with ten photographs does not make them bigger — it makes three rows and a smaller plate.
- Landscape photographs are limited by the column width, not by the plate's shape, so letterboxing them in a portrait plate leaves grey but does not shrink the picture. Making a landscape shot bigger means letting it span two columns — not decided, not built.

---

## Picture/Damage Locations page

- **The pre-printed form is gone (DECIDED Tim, Oct 9, 2026).** Tim: "That funky pre-lined template is no longer what I want. I never really wanted it that way — that's just how I had to make it for my boss at my day job, but this is my app, this is what I want." The page ruled a fixed number of empty rows down the sheet whether or not there were pins for them, and cut a long note off at one row's height.
- **Drop the pre-filled column, keep the room (DECIDED Tim, Oct 9, 2026).** The Location column was the room — picked from the room list in Distress, typed as a custom label, or guessed from the plan's room outlines when it was not set. The column goes; the room itself stays, run in bold at the head of its note: "Kitchen — stair-step crack, north wall." Present when the pin has a room, absent when it does not, never an empty field. It is not part of the note's text: the note is the investigator's to write and is stored, the room belongs to the pin. Columns are Photo, pin number, and the note.
- **Content sets the layout, not the other way round.** Tim: "Things need to just scale to fit properly. If the distress map needs to get smaller, if the notes need to get less wide, it can get more tall, and if we have to use more pages, so be it." A row is as tall as its own text; four lines take four lines.
- **Rules stay, empty rows do not.** Tim: "We can even put the lines down for the reader to read it easily, they just don't need to be a bunch of empty lines."
- **A short schedule sits centred** in its column rather than hanging from the top of a page it does not fill. Tim: "If there's only two pictures, the two lines need to be in the middle of the page."
- **A long one runs onto more sheets,** one column carried on, and each sheet repeats the same map — a reader looking up photograph 31 on the second sheet needs the plan as much as the one looking up photograph 3 on the first. A continuation sheet is the same figure continued, not a new figure, and is not a second line in the contents.
- **The rail is on this page too.** The map keeps its place; the page's own title, figure number, north arrow and mark are gone from the sheet because the rail already carries them. Tim: "Obviously we keep the new rail that we've been working on."
- **The sheet is a presentation, not a selection surface (DECIDED Tim, Oct 9, 2026).** Tim: "I do not want the cream. This is a presentation mode, not a selection mode." The selected row's highlight is gone from the page entirely; which pin is being worked on shows in the photograph panel beside the sheet. The ring on the selected marker stays on screen, because it is the only sign of which pin a drag will move, and never prints. No selection state is saved to the Customer File.
- The split is measured on a fixed reference sheet, not on the sheet as drawn, so a report does not repaginate when the window is resized.

---

## Survey date: always reachable, never silent (DECIDED Tim, Nov 12, 2026)

Tim: "Being able to add a survey date and making it very easy to do that is a very important thing... if we miss it in the field... I think I've probably missed it in the field numerous times... I'm working on a report and I need the date in it." The date could only be set on the Boundary & exclusions screen and was not shown again once a boundary existed, so it could not be added afterwards.

Capture-app changes named for approval (`floor-survey/AGENTS.md`) and approved by Tim in the same message:

- **⋯ → Survey date is the first item**, in every mode. It shows the saved date, or "not set" in amber, and opens a date field with a **Today** button. Any time, after the fact included.
- **An amber dot on ⋯** while the date is empty, so the way to set it is visible without opening anything.
- **One slim bar under the top bar — "Survey date not set" with a date field and Today — once the first point is down and the date is still empty.** It does not block capture and has no dismiss: it goes when a date is set. It is not shown before the first point (protect the canvas).
- **Nothing sets "today" silently.** Opening a survey never fills the date; Today is a tap. (Unchanged: `tests/floor-survey-date.mjs`, "Brand-new survey has NO silent today date".)
- **A date typed by hand is saved after typing pauses,** and half-typed years are ignored; a date picked from the calendar lands at once.
- Unchanged: the "Inspection date" control on Boundary & exclusions. It is the same value, `floorSurvey.inspectionDate`; the report title block reads it live.

Tests: `tests/survey-date-menu.mjs` (⋯ item, amber flag, bar, typed dates, change afterwards, Today, and the date appearing on the report sheet).

## Report Builder: Legend and H/L/Δ pill gestures (DECIDED Tim, Nov 12, 2026)

Tim: "When I click it, that opens up and I can't move it around. Sometimes you can't move it around, sometimes you can, sometimes that little plus or minus shows up." Cause: press-and-hold for the size − / + box cancelled the drag, so a slow mouse press opened the box instead of moving the piece, a plain click did nothing, and a zoomed slide switched dragging off.

- **Mouse and pen:** a drag moves the piece at once, a slow press included. A plain click (about 4 px of jitter allowed) opens the size − / + box; clicking the same piece again closes it.
- **Touch keeps press-and-hold** for the size box.
- **The Legend and the H/L/Δ pill move while the slide is zoomed.**

Tests: `tests/report-pill-gesture.mjs`.

---

## New Customer File saves only once it names the job; Personal or Business (DECIDED Tim, Nov 13, 2026)

Tim: "There's a lot of new customer files in this... there's no information in there." Tapping + New Customer File saved a blank file at once and the quiet mirror uploaded it 1.2 seconds later, so every abandoned tap left an empty entry in the File Cabinet.

- **A new file is not saved, and so not synced, until it has a name (first or last), a company, an address or a floor plan.** Phone is not required: a business, a walk-in or an address-only job may not have one. Until then the screen says "Not saved yet — add a name, company or address". Opening it and walking away, or Back / Done on it, leaves nothing. After the first save, autosave works as before.
- **Personal | Business switch on Customer & property.** One record, two views of the same fields. Personal is today's form. Business puts Company first, makes first / last name the contact person ("Contact first name", "Contact last name"), and adds Contact title / role, with the phone and email labelled as the contact's. A business has no home phone or spouse / partner fields in view. Switching only changes what is shown: nothing typed is ever cleared. Stored as `customerType: 'business'` (absent or '' is personal, which is every older file) and `contactTitle`.
- **A business is titled by its company** in the Customer Files list (contact person and title underneath), the File Cabinet and Explorer title, Job Walk / Initial Visit and Plan of Repair headers, the AI export, and the report (the report cover and rail read the company as written, not "<Word> Residence").
- The new fields travel in the `customer` component through sync. The Worker accepts them unchanged; its searchable text file (`sync-worker/src/job-text.js`) does not yet read the title (a Worker deploy, not made).

Tests: `tests/customer-type-and-new-file.mjs` (22), and a Business block in `tests/sync-client-through-worker.mjs`.

---

## Floor Survey H/L/Δ pill keeps its place on the plan (DECIDED Tim, Nov 13, 2026)

Tim: "If I move it to lower left corner basically it needs to pin. Its relation to the plan." A capture-app behavior change, named and approved.

- The pill's position is saved as a **share of the room it can move in** over the plan area (`{fx, fy}`, 0 to 1), not as screen pixels. A corner stays a corner and bottom-middle stays bottom-middle through portrait/landscape turns, on phone and tablet. Saved per level, as before.
- An old pixel position is converted once and re-saved in the new form. Tap-for-size and drag behavior are unchanged.
- The plan area is marked `data-plan-area` in `HostWorkspace.tsx` and the project route.

Test: `tests/pill-pin-rotation.mjs` (15, real mouse, 390x844 and 844x390).

---

## Explorer map: Satellite look, place search, smooth zoom (DECIDED Tim, Nov 13, 2026)

Tim: the Explorer map is for "I did a job in this area and I can't remember the job name." It was glitchy, bad on a phone, and zoomed on forever with no house to see. Desktop tool first, phone must look right.

- **Map | Satellite.** Map is the existing Geoapify street map. Satellite is Esri World Imagery with Esri place names over it. The choice is remembered on this device. Esri needs no key from us today (the public imagery service); an optional `esriApiKey` in `js/config.js` switches to the keyed service.
- **Search box** (top left of the map): a town or street, US only, leaning on New Mexico (Geoapify autocomplete, the key already in use). It moves the view and drops a marker. It never changes a job.
- **Zoom is continuous** for pinch and wheel (the tiles scale under the fingers; the sharper level loads in behind, so there is no blank flash). The + / − buttons and a double tap still step a whole level. Zoom stops at level 18.
- A lone pin carries its job's name from level 14 in (a label that would sit on another is left off).
- Unchanged: pins, clustering, year chips, the list under the map, how jobs get coordinates, the Worker.

Tests: `tests/explorer-map-places.mjs` (35, real mouse, keyboard and multi-touch), `tests/explorer-map-ui.mjs` (28, unchanged).

---

## Floor Survey: a reading can be tagged as a floor drain (DECIDED Tim, Nov 13, 2026)

Tim, on a four-level vet clinic: floor drains are cast low on purpose, so a reading taken at one skews the topo. "Show the number but don't topo."

- The Floor Survey keypad has a small **Reading ▾** menu in its upper-left. Its only special case is **Drain**. It starts on Reading every time the keypad opens, so a drain is picked for that one point and never has to be switched off. Tapping a saved point reopens the keypad on its own setting, so a drain can be fixed or turned back into an ordinary reading.
- A drain reading (`isDrain` on the point) keeps its number and value on the plan, labelled **Drain** under the number (capture plan, topo, report figure, recovery PDF). It is left out of the contours, the High / Low and the range: the capture pill, Review, the report figure, Diagnostics, the Explorer summary, and the 3D surface. Review and the readings CSV list it as "Drain".
- It is a per-point tag, not a zone. The drawn exclusion zones are unchanged and still work for areas.
- Unchanged: how readings are taken, numbered and renumbered, base points, transitions. Not offered on base points or transition anchors.
- The tag travels in the `floor` component like any other point field; no Worker change.

Test: `tests/floor-survey-drain.mjs` (19, real mouse and keyboard on a phone-size screen).

---

## H/L/Δ pill: kept as a distance from the corner; Data button stays upper-left (DECIDED Tim, Nov 14, 2026)

Tim, on a phone: he put the H/L/Δ pill beside the Data / Topo pill, turned the phone, and "it moved"; the Data (database) button jumped to the bottom-centre in landscape, on top of the pill. "The data stays put in the upper left."

- The pill's place is saved against the plan area as a **distance in pixels from the nearest side and the nearest top or bottom** (or from the middle, for a chip put in the middle). It replaces the share-of-width form of Nov 13, which slid the pill away from fixed controls when the screen got wider. A corner stays a corner, and beside the Data / Topo pill stays beside it. Positions saved by earlier builds are converted once.
- The Data button stays in the upper left in both orientations, under the top bar. In landscape its panel opens under it on the left (it opened bottom-right, above the old bottom-centre button).
- Unchanged: dragging, tap for the size − / +, the panel's contents, portrait behaviour.

Test: `tests/pill-pin-rotation.mjs` (25, real mouse, portrait and landscape).

---

## A drain reading is a ghost: parentheses, dashed box, a note under the map (DECIDED Tim, Nov 14, 2026)

Tim, looking at the first drain on a real job (VCA): the drain needed to stand out as "not a data point". He weighed a yellow box and an asterisk, then chose the opposite: make it step back. "What if I drop the reading or make them transparent? ... Drain stays noted."

- A drain reading is drawn as a **ghost**: no fill, a dashed outline, gray type, the number in **parentheses** like "(5.3)", and the small word **Drain** under it. On the capture plan, the topo screen, the report figure and the recovery sheet.
- **Where the explanatory line lives (CHANGED by Tim, Nov 2026).** Field Topo keeps **one line under the map** when a level has a drain/watch: "( ) Drain reading, not included in the topo". On a report figure (composed still and live Report Builder slide) that same wording sits in the **title-block rail**, not on the plan — Tim: best in the title block. Presentation compose leaves it off the PNG and returns it as `specialNote` for the rail.
- Unchanged: a drain is still left out of the contours, the High / Low and the range; the keypad menu; the number is still shown (not dropped).

Test: `tests/floor-survey-drain.mjs`.

---

## Watch readings, and an off-surface reading has no box (DECIDED Tim, Nov 14, 2026)

Tim, on slab curl: a slab that has curled up in one place is a real reading that should not be contoured (it would drag a bulge into the topo), and one worth watching over time. He also dropped the dashed box from the drain: "all of them do point the fact that [they are] not meant to be on there."

- The keypad menu is **Reading / Drain / Watch**. The word was chosen from many ("Watch", "Watch", "Flag", "Marker" were the finalists; Watch is short, neutral, and says "look at this again"). It lives in one place (`SPECIAL_LABELS` in `floor-survey/src/lib/special-points.ts`), so a change is a one-line edit.
- A Drain or a Watch reading is kept, numbered and shown, and is left out of the contours, the High / Low and the range (capture pill, Review, report figure, Diagnostics, Explorer summary, 3D). Saved on the point as `special: "drain" | "watch"`. A drain saved by the Nov 13 build (`isDrain`) reads as a drain.
- **No box.** The number is in parentheses, gray, with a thin white outline so it reads on any contour colour, and the kind word under it ("Drain", "Watch"). Capture plan, topo screen, report figure, recovery sheet.
- The explanatory line names only the kinds the level has: "( ) Drain readings, not included in the topo", "( ) Watch readings, ...", "( ) Drain and watch readings, ...". Field Topo draws it under the map; report figures put it in the title-block rail (see drain note location above).
- Kept so a later survey can find and compare the same spots; no comparison is built.
- The readings export has a `specialKind` column (replaces `isDrain`). No Worker change: the field travels in the `floor` component.

Test: `tests/floor-survey-drain.mjs`.

---

## Floor page `areaId: legacy` resolves to the named boundary, not always Combined (CHANGED Tim, Nov 25, 2026)

Saved reports used synthetic `areaId: "legacy"` for whole-level slides. Compose cannot find that id when the layer has named areas, so Print went blank. The Nov 24 remaps-to-Combined fix unblocked Print, but also turned **Main Floor** (and other named-boundary) pages into Combined while leaving their titles alone — Tim, on Haddow: "this is combined not main floor."

- When `areaId` is `legacy` (or a page was left as Combined with a named `scopeTitle`), match `scopeTitle` to a closed named area on that canvas and keep `scope: area` with that area's id.
- Only fall back to Combined when there is no name match (true whole-level legacy, or `scopeTitle` is Combined / Boundary N).
- Unchanged: Present/Print must still draw a still; blank "unavailable" slides stay a failure.

Tests: `tests/report-main-floor-not-combined.mjs`, `tests/report-print-legacy-stills.mjs`.

---

## Combined View source sticks (CHANGED Tim, Nov 25, 2026)

A Combined View page could keep `scopeTitle: Combined View` / `scope: all` while its sole `views[0]` sat on a named boundary (e.g. Main Floor). Tim had to pick Combined in View source every open; it did not stay.

- On open, a Combined View page with one view is healed back to `scope: all` / `areaId: null` on both meta and that view.
- Changing View source on a single-view sheet also writes page meta (and title/rail) so the choice survives reopen.
- Multi-view Combined sheets still keep per-view sources.

Test: `tests/report-combined-source-sticks.mjs`.

---

## Floor sheet source: editor and Print agree (CHANGED Tim, Nov 25, 2026)

Haddow Figure 1: started Combined, View source → Main Floor looked correct and Saved, reopen put View source back on Combined while the title still said Main Floor; Print/Present/Share drew Combined (all boundaries, no scale/pill) under that Main Floor title.

- Sheet identity prefers an explicit `meta.scope=area` + areaId, then a title/rail that names a boundary, then Combined `scopeTitle`. Sole view is synced to that identity on open.
- Print/Present compose uses page meta for sole-view sheets (not a drifted `views[0].scope=all`).
- Area compose failure fails closed — never retries as whole-level Combined under a boundary title.

Tests: `tests/report-main-floor-source-sticks.mjs`, plus neighbouring floor source suites.

---

## Floor sheet source: a named boundary can carry the id "legacy" (FIXED Tim, Dec 1, 2026)

Haddow Figure 1: View source showed Main Floor in the editor, and Print/PDF drew Combined (all three boundaries) under the Main Floor title. Cause: Floor Survey's first boundary keeps the id `legacy` even after the surveyor names it "Main Floor", and every Report Builder helper treated any `legacy` id as the synthetic whole-level boundary. The editor drew the area from its id; Print could not find it and fell back to Combined. Earlier fixes only repaired sheet identity, which was never the problem.

- Only an unnamed or "Boundary N" area with id `legacy` is synthetic. A named one is a real boundary and `legacy` resolves to it.
- Test: `tests/report-legacy-named-main-floor.mjs`.

---

## Floor Survey: Done opens a close-out sheet (DECIDED Tim, Dec 1, 2026)

Tim: "The first question is, are you done taking readings, yes or no? If it's no, then it goes back to taking readings. It means that someone pushed the button wrong." Done used to save and send the black-and-white contour straight away, and nothing said it did. A named change to the integrated capture app under the Oct 4 rule; the disk stays plain Save.

- Done opens a sheet. Question one: "Are you done taking readings?" **No** closes it and changes nothing.
- **Yes** shows the rest, as yes / no buttons, not toggles: **Save all readings** (the same save as the disk — readings and the recovery PDF — and a checkmark with the time once it really finished), **send the black-and-white contours to Distress Survey** (Yes by default), and when the level has more than one named boundary, **which one** (All boundaries, or one by name; a level that already carries a contour starts on its boundary). A missing survey date is flagged on the sheet.
- **Finish** saves, then sends only if the answer is Yes, and says what it did. A save that does not finish stops everything and says so.
- It closes out the level on screen. Each level gets its own Done.
- Tests: `tests/floor-survey-closeout.mjs`; `tests/floor-survey-recovery-pdf.mjs` updated to go through the sheet.

---

## Floor sheet title follows the boundary's name (FIXED Tim, Dec 2, 2026)

Calvert Figure 1: the boundary was named "Main Floor" after the report was assembled. The readings list showed it; the title block still said "Floor Level Survey / Floor Plan", because a whole-level sheet stored the level's name when it was assembled and never took the boundary's.

- A whole-level sheet over one boundary shows that boundary's live name in the title block. Several boundaries together stay "Combined".
- On open, the stored sheet title, contents line and rail label for such a sheet are brought up to the boundary's name too, but only when the stored name is the level's own generated one. A name that was typed over is left alone.
- Test: `tests/report-title-follows-boundary-name.mjs`.

---

## The cover's survey date follows Floor Survey (FIXED Tim, Dec 2, 2026)

Calvert cover: "Survey Date:" was blank although Floor Survey had 11/21/2026. The cover captured the date once, when the report was assembled, and never read it again; the figure sheets read it live, so they showed it and the cover did not.

- On every open the cover takes the date from the Customer File's Floor Survey, the same way name, email, phone and address already come from Customer Information.
- A date the investigator typed over on the cover is left alone. It is refreshed only while the cover still holds the date it was seeded with.
- Test: `tests/report-cover-live-survey-date.mjs`.

---

## Report Builder: zoomed in, you move around the canvas (DECIDED Tim, Dec 2, 2026)

Tim: "How do you know you're moving it to the right location if you can't see the whole thing? As soon as it's zoomed, you're just moving around the canvas." Zoomed in, a click-and-hold on the live Floor Survey drawing moved the plan inside its frame, so a second person trying to look around the sheet kept moving the topo.

- At **Fit** nothing changes: dragging the drawing moves the plan, and the wheel zooms it.
- **Zoomed past Fit:** dragging the drawing scrolls the sheet, the wheel scrolls it, and neither reaches the plan. The cursor is a hand. Pinch (ctrl + wheel) is left to the browser. Boxes on the sheet (legend, readings pill, aerial, text) keep their own drags.
- No button and no mode. Moving the plan inside its frame is a Fit-size action.
- Test: `tests/report-zoomed-drag-scrolls-canvas.mjs`.

---

## Floor Survey: contours no longer stair-step at the high and low (FIXED Tim, Dec 2, 2026)

Goebbel's Picture Locations sheet showed a blocky stair-step contour under the top wall. Nothing was wrong in the survey. The topo surface was flattened to exactly the highest and lowest readings; where the interpolation overshoots (near an edge, away from the readings) hundreds of cells held exactly the top value, and the contour at that level — a level whenever readings are in tenths — snapped to the centres of those flat cells. On that job 2,094 cells sat at exactly the high.

- The surface now keeps a margin beyond the measured range before it is bounded, so the line at the highest and lowest level crosses between cells like every other. Contour levels are still limited to the measured range, so no line, colour or legend value goes outside it.
- Only contours near an overshoot change; the rest of a drawing is unchanged. A named capture-app change under the Oct 4 rule.

---

## Report Builder: the Point label seat belongs to the slide (FIXED Tim, Dec 2, 2026)

The seat buttons (Left / Right, Top / Middle / Bottom, Center, Label gap) did nothing in the report rail. The seat was applied by writing a label position onto every reading, and the report's drawing is built to discard changes to readings — so the slide never moved. Worse, the same click was also saved straight onto the survey's readings in Floor Survey. Tim: "Report Builder only needs to worry about Report Builder. I do not need it written back to Floor Survey."

- In Report Builder the seat and gap are saved in the slide's own settings (`labelSeat`, `labelGapSteps`) and applied when the slide is drawn — in the editor, Presentation and the PDF. Nothing is written to the survey.
- A seat on a slide parks every label on that slide over whatever was nudged by hand in the field. A slide with no seat keeps the field's positions.
- The Floor Survey screen is unchanged: the seat still writes to the readings there.
- A report slide on which a seat button was pressed before this change may have changed Floor Survey's label positions for that level without showing it.
- Test: `tests/report-label-seat.mjs`.

---

## Customer Files rows show the floor survey date, and nothing else (DECIDED Tim, Dec 2, 2026)

Tim: "Sean Calvert says today's date and time. That is not when I did the floor level survey. That might be the last time that I adjusted it... I want the date on this screen to be when I did the floor survey. No other date."

- The date on a Customer Files row is the Floor Survey's survey date, as a plain date ("Nov 21, 2026"). It is not when the file was last saved, and carries no time.
- A job with no survey date shows no date.
- The list is still ordered by last change, which is a different thing from the date shown. The Customer File home card still says "Updated" with its own time; this decision is about the list.
- Test: `tests/customer-files-row-survey-date.mjs`.

---

## Report Builder: zoomed in, every slide is a canvas you move around (DECIDED Tim, Dec 2, 2026)

Tim, after the Floor Survey drawing started panning the sheet when zoomed: "I wanted that, I think, for all of the slides, not just the topo."

- Zoomed past **Fit**, a drag that starts on empty page scrolls the sheet on every slide: cover, Discussion, Pictures, Picture/Damage Locations, Floor. Same hand cursor.
- Anything that already owns a pointer keeps it: buttons and links, text being typed, the move and resize grips, pins, annotations, the compass, and the legend and readings pill. Drawing or text-box tools being armed also keep it.
- At Fit nothing changes. No button and no mode.
- Test: `tests/report-zoomed-drag-all-slides.mjs` (written; not yet run, see `SESSION_STATE.md`).

---

## Photo folders: look through, tick, it is on the report (DECIDED Tim, Dec 2, 2026)

Tim, on his Quick Capture photos: "I need to just be able to thumb through the pictures, tag them, and have them added to the report right away... it doesn't need to say quick capture."

- The folder is a plain grid of thumbnails with the name and a tick box. Tap a photo and it opens full size with arrows (and the arrow keys) through the whole folder. A photo that is only in the File Cabinet is shown straight from it; nothing is stored by looking.
- Ticking **Put on report** (on the tile or in the viewer) fetches the full-size photo from the Cabinet then and there, so the report has it without a separate Download tagged. Download tagged stays as the retry.
- On the report it is the next numbered photograph after the Distress ones ("Photo 20"), with no caption until one is typed. The words Quick Capture do not appear on the report.
- Unticking takes it off the report on next open, as before.
- Not run in a browser this session (the sandbox would not start a test server).

---

## Report Builder Pictures: a photograph can be taken off the report (DECIDED Tim, Dec 2, 2026)

Tim: "I don't want this picture from Quick Capture anymore, and I can't delete it." A Pictures page had a View button and a caption and nothing else.

- Every photograph on a Pictures sheet has a small ✕ in the editor (never printed). It takes the photo off the report and nothing else.
- A Distress photograph stays in Distress. The report remembers it as taken off (`meta.removedPhotoKeys` on the page), so opening the report does not put it back.
- A Quick Capture photograph is also un-ticked on the Customer File, so Photo folders agrees. Ticking it again puts it back.
- **Bringing one back:** a Distress photograph taken off the report is listed under **Removed photos (N)** at the foot of the Pictures sheet (editor only, never printed), each with **Add back**. It goes on the end of the run of Pictures sheets, which are re-cut to their current shape. A Quick Capture photograph comes back by ticking it in Photo folders.
- Share files: from Report Builder, a photograph taken off the report is not put back in the photos zip through the Distress list. From the Customer File the zip is the Distress photos plus every Quick Capture photo (Tim, Dec 2, 2026: "Add Quick Capture to Share files from the Customer File"); Quick Capture full-size bytes come from this device, else the File Cabinet, when the zip is built, and a photo that cannot be read is left out with a note. Share files from Report Builder is unchanged: it carries the photos on the report.
- Test: `tests/report-pictures-remove-photo.mjs` (written; not run, the sandbox would not start a test server).

---

## Report Builder: the Legend switch turns the colour scale on and off (FIXED Tim, Dec 2, 2026)

Tim, looking at a black-and-white contour slide with the colour scale on it: "I don't need that for black and white contours... just make sure the legend on off actually works. That's all."

- On a one-view Floor sheet the colour scale was drawn from the book's overlay record whatever the Legend switch said, so turning it off changed the rail and left the scale on the page. It is now drawn only when the view's Legend is on, in the editor, Present and the PDF.
- Nothing else changes: no rule ties the scale to the contour mode, and the switch's default is as it was. A one-view sheet that had passed through Add view / Remove view carries Legend off and now shows none, which is what its switch already said.
- Not run in a browser (the sandbox would not start a test server).

---

## Report Builder saves the report and nothing else, and saves when the page closes (FIXED Tim, Dec 4, 2026)

Tim, on an unfinished report: "if I don't finish a report and I close it and open it back up, I've lost that information... that needs fixed immediately."

- **Closing the page.** The report autosaves after a pause of about a second. Closing the tab, backgrounding the app or pressing Refresh inside that pause lost the edit, because only the Customer File editor had told the app to save on close. Report Builder now registers its save with the app (`registerFlush`), so the page being hidden or closed and the Refresh button write what is pending. Leaving by the browser's Back button or a link starts the write too.
- **Other parts of the file.** Report Builder held the whole Customer File from the moment it opened and wrote it all back, so Distress, the customer's details or a check-out mark that changed meanwhile were overwritten by the older copy. Before each save it now takes every part of the stored file except the report, and writes only the report. (Floor Survey and the plans were already handled this way.)
- A Quick Capture photo taken off the report with the ✕ writes its untick to the stored file before the report saves.
- Photo folders: if saving a tick fails (a copy another device holds is read-only) it now says so instead of doing nothing.
- Limit: a write started as the page closes is best effort, as it is for the Customer File editor. Not run in a browser (the sandbox would not start a test server); `tests/report-save-keeps-other-components.mjs` is written and has not run.

---

## Floor Survey: several surveys on one Customer File (DECIDED Tim, Dec 7, 2026)

Tim, on monitoring a building over time (Chalmers Ford: a paper survey from Feb 2025, another in Sept 2026): "I need to be able to track multiple floor level surveys over time... it doesn't need to be a form, it just needs to be an option." A named change to the integrated capture app under the Oct 4 rule; the diff is `floor-survey/src/components/chrome/AppTopBar.tsx`, `SurveyChips.tsx`, `floor-survey/src/host/HostWorkspace.tsx` and `floor-survey/src/lib/db.ts` (the built bundle is rebuilt).

- **⋯ → New survey**, right under Survey date. It asks for the date of the new survey and starts it: the same plan, boundary, areas, exclusions, scale and base points, with no readings. Readings, transitions, room notes, High/Low pin offsets and the recovery-PDF pointer belong to the survey that was measured and do not carry over. The survey being worked on is kept whole. Two surveys on one date are refused.
- **Date chips.** Once a file has two or more surveys, their dates show as chips on a thin strip under the top bar (so it fits a phone, and scrolls sideways when there are many). The filled one is the survey on screen; tapping another makes it the one being worked on. Nothing is drawn for a file with one survey. There is no second way to switch: the menu is not a list of surveys.
- **How it is stored.** The survey being worked on stays exactly where it always was (`floorSurvey.byCanvasId`, `inspectionDate`), so Floor Survey, the report, sync and Explorer see no change. The others are kept whole beside it in `floorSurvey.otherSurveys`; switching swaps one into the working place and parks the other in the slot it came from. Nothing is merged or recomputed. A reading is about 150 bytes, so a survey of a few hundred readings is tens of kilobytes. The logic is `js/floor-surveys.js`.
- **Reports are unchanged.** A report draws the survey being worked on. Parked surveys are not named `epochs` / `surveys`, so Report Builder does not add sheets for them on its own.
- **Media.** A parked survey keeps its recovery PDF: sync, Check In verification, local cleanup and Explorer now count every survey's recovery PDFs (`js/sync.js`, `js/db.js`, `sync-worker/src/index.js`, `sync-worker/src/explore.js`). The Worker half needs a deploy to list and purge a parked survey's PDF; nothing else depends on it.
- **Not built (later, in this order):** comparing two surveys from the real readings in Diagnostics → Epoch; side-by-side figures for each survey on the report.
- Tests: `tests/floor-surveys.mjs` (20, pure logic, including 200 random starts and switches losing no reading) and `tests/floor-surveys-ui.mjs` (12, real Chromium: the ⋯ item, a new survey, the chips, switching, phone width).

---

## Report Builder: the surveys on a file as date chips; a chip brings that survey's Floor sheets in (DECIDED Tim, Dec 8, 2026)

Tim: "Definitely needs to go into Report Builder... it's another chip that just opens up import old/new survey. As soon as there's a chip in Floor Survey, Report Builder knows to open up that same chip." And on where it lives: "prevalent, easy to see, easy to use."

- **The strip.** A thin strip directly under the formatting toolbar, labelled SURVEYS, with the same dates as Floor Survey's chips. Drawn only when the file has two or more surveys; one survey shows nothing. It is its own element (`data-rb-surveys`, `paintSurveyChips()`), so moving it is a change in one place.
- **A chip with a check** is a survey whose Floor sheets are in the report; tapping it goes to them. **A chip with a plus** is not in the report yet; tapping it brings that survey's Floor sheets in, under the matching level's existing sheets, titled with the survey's date (`Floor Level Survey — Main Floor — Mar 1, 2027`), with that survey's own date and readings in the rail and the drawing. Figure numbers follow slide order as always. Nothing is added until a chip is tapped, so a report written about one survey is not changed by another being started. Removing those sheets is the ordinary slide Remove; the chip goes back to a plus.
- **Each sheet names the survey it draws** (`epochId`, now also a survey's own id). A blank id, `current` or the file's own id mean "the survey being worked on". When the working survey is about to change (⋯ → New survey, or switching chips in Floor Survey), the report's Floor sheets that named no survey are **pinned to the survey that is leaving** (`pinReportSheets`), so a report written about September keeps drawing September and a new survey does not quietly change it. The report is marked changed so it syncs.
- **Side by side.** The View source choice on a view now lists every survey's levels and boundaries by date, so one sheet can show 2025 beside September.
- **How it is drawn.** The live drawing, the colour scales and the composed stills (Present and the PDF) read the survey a sheet names (`ReportTopoWorkspace` / `db.ts` take an `epochId`; `findLayer`, `findFloorLayerForOutput` and `namedClosedAreasForCanvas` resolve it through `ToolboxFloorSurveys.layerForEpoch`). A survey that is not on the file draws as empty, never as the wrong survey. Edits to a kept survey's High/Low pin offsets are saved into that survey.
- Report Builder is desktop-only and not offline (Oct 3 decision), so the strip has no phone layout.
- Tests: `tests/report-surveys-chips.mjs` (17, real Chromium: chips, import, pinning, persistence across reopen and across switching the working survey) and the logic checks in `tests/floor-surveys.mjs`.

---

## Distress Survey: repeated rooms named by where they sit, W.I.C found, rename at the top (Tim, Dec 22, 2026)

Tim: "What does bedroom one mean to a homeowner? ... northwest corner bedroom would work." and "WIC, walk-in closet, never gets identified." Three changes in `distress-survey/survey.html`, in the setup room scan and room picker only. Named capture-app changes under the Oct 4 rule. Pin numbering and the drawing toolbar are untouched.

1. **A room found more than once is named for where it sits** (`nameRepeatedRooms`, `_scanOrientation`): "Northwest Bedroom", "Southeast Bedroom". It uses the front-door facing already in the setup form, and the existing `_roomCardinal` / `_siblingPositionTag` the pin labels and exports already use. Position is measured from the middle of the rooms the scan found, not from the front door (the door sits at one edge, which would call every room "north"). Two rooms on one wall get a tag, "Northwest Bedroom (North)". If the facing is blank, numbers stay ("Bedroom 1"). The scan finds exactly the rooms it found before; only the names of repeated rooms change. Measured with the real label reader on the Chalmers plan and built plans: same room count, names read as places. A room found once keeps its plain name. Test: `tests/room-compass-names.mjs`.
2. **W.I.C is no longer dropped for low confidence.** The reader scores a small "W.I.C" at 45-60 where whole words score 90+; the scan only kept preset names at 58 (lines) / 66 (words), so most walk-in closets were discarded before they were matched. W.I.C alone now has a floor of 40. The pattern needs W, I and C in order, so noise does not match it. Measured on a plan with small W.I.C labels: old scan 1 of 4 found, new 4 of 4. Not changed: "WALK-IN CLOSET" printed in full is read as the two words WALK-IN and CLOSET and can also appear as a plain "Closet"; not verified on Tim's own plan.

3. **"Rename this room…" is at the top of the room picker.** Tim: "If I want to customize a room, I got to scroll all the way down to the bottom ... I definitely want that moved." In the picker that opens when a room on the plan is tapped, the type-a-name button was the last of about 50 buttons; it is now the first, under Cancel and Delete, and reads "✎ Rename this room…" when editing ("+ Other / new room…" when adding). Same behaviour, same save-to-list question; only its place changed. Checked at phone width (390 px): visible with no scrolling, nothing crowded.

---

## Distress Survey: three changes proposed from the PGG app — none adopted (Tim, Dec 22, 2026)

Tim approved three named changes to `distress-survey/survey.html`, ported from `tappel003-byte/pgg-photo-documentation` (`public/survey.html`, main). Tim, on the findings: "I don't want things that are or will be incomplete. I want something better not worse." Each was checked against this codebase and against real plans; none is in the code. Pin numbering and the drawing toolbar were never touched.

**1. Room detection (built, measured, NOT adopted).** The PGG clustering (`clusterOcrRoomCandidates`, `filterOcrRoomClusters`, `numberOcrRoomClusters` and helpers) was ported and its own test passed. The gate was: fewer false duplicates, and no real room lost. The real label reader was run locally on real and built plans, old scan against new:
- Chalmers Ford 1st floor, upright labels (about 9 offices, 2 storage, 3-4 halls, 2 foyers, 2 baths): old 17 rooms, new 14. The new scan lost a Foyer, an Office and a Hallway, all real.
- The same plan as scanned (rotated, handwritten): old 14, new 6. Nine offices became one.
- One BATHROOM label on a built plan: old "Bathroom 1 / Bathroom 2" (false), new "Bathroom" (correct).
- Two BEDROOM labels close together: old 3 bedrooms, new 1.
So the new scan removes false duplicates but folds real repeated rooms into one, and a plan with many same-named rooms is the common case. A room that is missing is worse than a room that is numbered twice, so it fails the gate. Reverted; `tests/ocr-room-merge.mjs` removed with it. `_roomDistNorm` and `_roomReachForCandidate` are never called in PGG either. If this is revisited, a version that only merges same-name labels whose boxes overlap, and leaves the numbering alone, is the thing to measure.

**2. Screen wake lock (not built, nothing to attach it to).** PGG holds the lock around its "Sync to office" upload (`runOfficeSyncUpload`). `distress-survey/survey.html` has no upload: its exports are the local ZIP and PDF, and nothing in `js/` uses the Wake Lock API. Toolbox's uploads (Sync Now, Check In, Share files) run in the host page (`js/sync.js`, `js/app.js`), outside the file named. If an iPhone sleeping is stalling those, that is a separate change in the host page.

**3. (There was no item 3 in the request.)**

**4. Named Quick Captures (not built).** Toolbox already asks for a name when Quick Capture starts and stores it on every entry, in `folder` (Oct 10 decision, "A run of Quick Captures is a named set"). `folder` is what `js/recovered-photos.js` (Photo folders downloads) and `sync-worker/src/job-text.js` (the Cabinet's searchable text) read, so it keeps that name. The one place the name is not used is the Distress ZIP, which puts every Quick Capture in one `quick-capture/` folder. PGG's layout (`<job>_<Name>_<date>/` beside the survey folder) would stop `js/customer-file-import.js` (the permanent standalone recovery import, ~lines 315-345) from finding those photos, because it reads `<base>/quick-capture/*` and `<base>/quick-capture/quick-capture.csv`. Nothing else reads the exported ZIP's layout (`js/explorer-archive.js`, `js/sync.js`, `js/ai-export.js` and the Explorer build their paths from the Customer File record). See `TODO.md` for the version that keeps the import working.

**`warmOcrAssets` (not ported).** It only means something in PGG because PGG vendors Tesseract under `/vendor/tesseract` (19 MB), loads the scan from there, and has a cache-first service-worker rule for that folder. Toolbox loads the reader from the jsdelivr CDN, so Read labels needs signal and a verbatim port would fetch files that do not exist. See `TODO.md`.

---

## Sandia Geo Drop Box: a 14-day download page for a job's files (DECIDED Tim, Nov 14, 2026)

Tim: send a client or an engineer a link instead of a big email, and have the copies go away on their own. The lookbook (a hosted re-drawing of the report) was incomplete, so the drop box never re-draws anything: it stores finished files as they are.

- **Report Builder → Share files.** The dialog takes the report PDF (made with Print / PDF and chosen here; the browser's print dialog does not hand the file back), a **zip of the photographs that are in the report** (built from the stored originals, numbered Photo-01, Photo-02, ...), and any **other files** added by hand (a floor plan, a drawing, a DWG). Create link, then Copy link / Copy message ("Your report is ready. Download it here: ... The link works until ..."), and Remove now.
- **The client's page** is plain and branded (Sandia Geo logo, the job, "Available until ..."), with a Download button for each file. No script, no sign-in.
- **14 days.** Then the link says it has expired and the files are deleted: when anyone asks for an expired link, and whenever a new drop is made (a few at a time). No scheduled task. "Remove now" deletes at once. A drop that was never finished runs out the same way.
- **Large files.** A file goes up in 8 MiB parts (R2 multipart), each retried, so one bigger than a single request can carry still arrives whole. A failed send takes the half-made drop down.
- **Drag and drop, and no report needed (added the same day).** The dialog has a "Drop files here, or click to choose" area, and dropping anywhere on the dialog works; a folder (an empty "file") is skipped with a note. It also opens from a **Share files** button on the Customer File page, so any files for a job can be sent without opening a report. A link holds up to 40 files; two files with one name are numbered (notes.txt, notes-2.txt) so neither replaces the other.
- **The Report PDF has its own drop area (Tim, Nov 14, 2026).** "Drop the report PDF here, or click to choose", one file: a second drop replaces it, a non-PDF is refused with a note, and an × takes it off. A drop on that area becomes the report; a drop on Other files, or elsewhere on the dialog, goes to Other files (a PDF is never guessed to be the report, since a CubiCasa plan is also a PDF).
- **Floor plans from the Customer File.** A choice with the level count adds one image per level (the plan image already stored in the file, byte for byte), each its own download ("Floor plan — Main Level"). The CubiCasa PDF / DWG versions are not stored in the file, so those are dropped in by hand. From the Customer File the photo choice is the Distress Survey's and starts off; from Report Builder it is the report's and starts on.
- **Originals are never touched.** A drop holds copies; nothing in it is the only copy of anything. Not built: the photographs as a click-to-enlarge grid (the zip is the delivery), and links inside the PDF.
- **Where it lives.** Same R2 bucket, same Worker, and the **same public path as the engineer lookbook (`lookbook/<token>/`)**, so the Cloudflare Access bypass that already exists covers it and Access did not change. The link therefore says "lookbook" in it; a `drop/` path would need an Access bypass added. Create, upload, finalize and remove stay Access-gated. A drop is told apart by `manifest.kind === 'drop'`; engineer lookbooks are unchanged.
- **The drop box is standalone (Nov 14, 2026).** The old lookbook client file (`js/report-lookbook.js`, the part that re-drew the report) is deleted with its test; the ~60 lines the drop box used (finding the report's photographs and loading their originals) now live in `js/drop-box.js`. The Worker still serves the drop box under `lookbook/<token>/` and keeps its lookbook routes; renaming that path to `drop/` was judged not worth it (it would need an Access rule and only changes a word in the link).
- **Share lookbook is gone from Report Builder (Tim, Nov 14, 2026, after the first real use: "this is just an easy way to get a file and all the pictures to my engineers and customers").** The button and its handler are removed. The lookbook module and Worker routes stay: the drop box reuses the module's photo collection and the lookbook's public path, and an existing lookbook link keeps working until it expires.
- **First real use worked (Tim, Nov 14, 2026).** The Worker tests use an R2 mock that follows R2's multipart contract; the first real upload on the live bucket went through.

Tests: `tests/drop-box-worker.mjs` (40), `tests/drop-box-ui.mjs` (58, the real buttons and dialog through the real Worker code), `tests/lookbook-worker.mjs` (22) unchanged.

---

## Plan of Repair: text inside shapes, and the Text Box tool places where you click (DECIDED Tim, Nov 17, 2026)

From an audit of Plan of Repair against PowerPoint: a shape could not hold text, and the Text button dropped a box at a fixed spot.

- **A closed shape takes text** (rectangle, rounded rectangle, circle, triangle), as in PowerPoint. Double-click it, or select it and press Enter or F2, or just start typing; right-click → Edit Text also works (it was greyed out for shapes). Esc or clicking away keeps the text. The text is centred in the shape (lower in a triangle), wraps to the shape's width, stays the same size when the shape is resized, turns with it when rotated, and is copied, pasted, undone and saved with it. A shape with no text is unchanged.
- **Stored as** `label: {text, fontSize, fontFamily, bold, italic, underline, strike, align, color}` on the shape overlay (`por-fabric.js`); the typing happens in a temporary text box over the shape and is not saved as a mark of its own. Default 18 px Calibri, black.
- **The Text button arms the tool** (it shows as on): click or drag on the sheet and a box appears there, with "Text" selected so the first keystroke replaces it. The tool puts itself down after one box unless Keep tool on is set. A box emptied and clicked away from is removed. (Before, the button dropped a box at a fixed bottom-left spot.)
- **Next items from the same audit (Nov 17, 2026):** the ribbon's font controls (bold, italic, underline, strike, size, grow/shrink, typeface, alignment, bullets, colour) now work on a *selected shape's* text, and on several shapes at once; the font colour changes the text, not the shape's outline or fill. A shape with no text yet says "Type some text in the shape first". **Ctrl (Cmd) + drag copies** a mark (the copy stays where it was picked up; a Ctrl+click without a drag leaves nothing). **Tab / Shift+Tab** select the next / previous mark, only when the sheet has the keyboard (Tab still walks the ribbon when a ribbon control has focus). **Ctrl+M** adds a slide.
- **Round A of the remaining audit gaps (Nov 17, 2026):** line spacing (1.0 / 1.15 / 1.5 / 2.0), text highlight colour, numbering, increase / decrease indent, and subscript / superscript now work on text boxes and on text inside shapes, and save with the drawing (`lineHeight`, `highlight`, `script` on the text overlay and on a shape's `label`; sub/superscript applies to the whole text). Undo / Redo moved from the Editing group to the top bar; New / Duplicate / Delete slide moved from under the slide panel into a ribbon Slides group (same ids). The slide right-click menu gains Move up / Move down.
- **Round B (Nov 17, 2026):** the shape gallery gains eight block shapes — diamond, pentagon, hexagon, star, block arrow, chevron, callout, cross. Each is its own mark kind (a Fabric polygon stretched to the dragged box), takes text, fill, outline, copy/paste and saves/reloads like a rectangle. The View tab is real: Grid, Rulers and Hand moved there from the Editing group (same ids); Home swaps back with the Home tab. File, Draw and Design stay hidden: everything they would hold is already on Home or in the gallery, so a tab of duplicates was not added.
- **Not done:** sub/superscript, numbering, indent, line spacing, highlight; the old note below about the ribbon controls on a selected shape is superseded by the line above.
- **Not done:** the ribbon's font controls on a *selected shape* (they work while typing in it, and on text boxes); sub/superscript, numbering, indent, line spacing.

Tests: `tests/por-shape-text.mjs` (23), `tests/por-format-shortcuts.mjs` (20), both with real mouse and keyboard; `tests/plan-of-repair.mjs` (108; two checks updated to place the text box by clicking).

---

## Closeout

- The final PDF is the durable closeout record.

## The File Cabinet is the repository, and File Explorer is how you look in it

Decided by Tim, Oct 18, 2026, after walking through the File Explorer he built
in PGG Photo Documentation.

- **The Cabinet holds every job, permanently.** Tim: "ours is potentially going
  to be the repository for all of our job files." Cloudflare storage is not
  expensive; until it becomes an issue everything lives there, with a copy
  downloaded to their own server as backup. Nothing is deleted to free space —
  that is the standalone staging screen's lifecycle, not this one's.
- **File Explorer looks and behaves like a real file explorer.** Tim: "Explorer
  needs to kind of look and feel like an actual Microsoft file explorer, that's
  the whole point of this." Folders you walk, files with real names, a
  breadcrumb back up, pictures as a sheet of thumbnails. Tim, on the one-card-
  per-photograph list it replaced: "How does this help anybody to look at one
  picture at a time?"
- **The whole file is visible in the drawer,** not just the pictures. Tim: "all
  the pieces and parts that make up a report, all of the actual good stuff
  needs to be visible — PDFs of a floor survey, PDF of the distress survey." If
  he wants pictures from 2022, or wants to read a readings file looking for
  half-inch cracks, he does it there.
- **A readings CSV lives in the Floor Survey folder.** Tim: "in the floor survey
  folder we should have a CSV file of the XY&Z points."
- **Two drawers: working and completed.** Tim: "File Cabinet has a folder that
  we're working on; when it's done it goes into another drawer, and in that
  drawer we need to be able to see the whole file." A couple of shipped and paid
  jobs sitting at the top of the working list is what prompted it.
- **Completed is marked at Check In.** Tim: "when we check a file back into the
  file cabinet there should be a checkmark showing completed, and then that goes
  up to Explorer."
- **Completed jobs are filed by year and month of the floor survey date.** Tim:
  "floor survey date is the one to go by; if there's no floor survey then
  distress survey is next; if there is neither, well then we're probably not
  using this app." So there is no third fallback to design for.
- **Search by first name, last name, address and city,** and it has to reach
  filed jobs as well as working ones.
- **Search reads a card catalogue, not the jobs.** Tim: "seems to me like we
  could learn something from a library... I think we just log first name, last
  name, address, all of those in a table of contents and that's our searchable."
  One card per job — first and last name, address, city, the field work date
  that decides where it is filed, whether it is completed, and where the file
  lives — kept as one small list the Cabinet updates, so finding a job is
  instant whether it holds fifty or five thousand. The catalogue is a
  convenience: where a card and its job disagree, the job wins and the card is
  rewritten.

Not decided here: when the PDFs and the CSV are built (at filing, or kept
current while a job is live), and whether a filed job can be brought back to a
device or is look-only from then on.

## Process

- Build one vertical slice at a time; the repository has one current milestone.

## A sent contour is redrawn on Save when the readings changed (Nov 17, 2026)

The contour layer is a picture made when Done (or Send) is pressed, so a drain marked, or a reading corrected, afterwards left Distress and the report's Picture Locations sheet showing the old surface -- drain rings in the contour while the Floor Level Survey sheet, which is drawn live, left them out (Tim, same job). Each layer now records a short signature of the readings that shape the surface (`surfaceSig`; drain and watch readings are off the surface so they are not in it). Save compares it and redraws a layer that no longer matches, keeping the same boundary. Save never creates a layer -- Done still decides when a level first gets one -- and a layer saved before this change has no signature, so its first Save redraws it.

## The report's title block names the company whenever one is filled in (Nov 17, 2026)

Tim: the company was filled in and the title block still read "RVT Residence" (the last word of "Javier Arguello, RVT"). The title block now uses the company as written for any file that has one, Business type or not; with no company it is still "<Last> Residence". Only the report's title block changed -- the Cabinet and file names still follow the file's type.

## The aerial view can sit in the title block, above the figure number (Nov 17, 2026)

Tim: put the Google (satellite) view in the title block, right above Figure 1. On a Floor Survey page the aerial's hover buttons now include "Title block"; pressed, the aerial leaves the drawing and sits in the title block above the figure number, and a small x there sends it back onto the drawing. It is the book's one layout setting (`layout.overview.rail`), like where the aerial sits, so every Floor Survey page follows it; the x that removes the aerial from one page still wins on that page. The buttons never print and never show on thumbnails. Only Floor Survey pages carry the aerial.

## Crop and Restore on the report's plan (Nov 17, 2026)

Tim: Floor Survey brings the whole plan in, white margin included, so no data is lost; once it is on the sheet he wants to crop the white away. Right-click the plan: **Crop** and **Restore**, beside Bring to front and Send to back. Crop frames the drawing (the plan image's inked area plus every reading and boundary, with a small margin) by setting the report's one camera, so every Floor Survey slide -- colour, readings only, black and white -- follows it, the way they already share placement. Restore sets the camera back to the whole plan. The plan image, the readings and the frame box are never changed.

## Crop and Restore on Picture/Damage Locations (Nov 23, 2026)

Tim: the same crop on the Picture Locations plan ("I need to be able to crop this picture as well. Very similar to what we did with the floor survey."). Right-click the plan: **Crop** and **Restore**, beside Bring to front and Send to back. Crop frames the plan ink plus the numbered pin marks by setting a camera for that Distress level (`reportBuilder.penLogCameras[canvasId]`); Restore puts the whole plan back. Unlike Floor Survey's one book camera, each Picture Locations level has its own plan, so the camera is per canvas. The plan image, pins, contour layer and the plan/schedule boxes are never rewritten — only the camera. Present and PDF read the same camera.

## Compare two surveys: relative movement with no held point (Nov 20, 2026)

Tim: wants to see what is moving between two floor level surveys of one floor without assuming which points are stable; the surveys he needs it for are PGG jobs, not his own Customer Files. So the first build is a back door that works on surveys Toolbox never held. A "Compare surveys" button on the Cabinet opens a dialog: two files (a PDF page or an image each), a box dragged around each legend with its top and bottom values, an automatic (or two-click) alignment, and the result.

How it reads: the printed reading labels on those PDFs are artwork, not text, so each map is read back from its own colours against its own legend (about one legend band, roughly 0.2 in, is the limit), the later is laid over the earlier, and the difference is taken wherever both have a reading. Nothing is held fixed: the zero is the median change (the crowd of points that agree), so unchanged ground reads neutral and the places that moved read plus or minus in inches, on a diverging scale with a neutral band (default 0.2 in). Optional: raw difference, smoothing, removal of an overall tilt. "Save picture" downloads a PNG. Nothing is written to any Customer File.

Why not the average of absolute pairwise changes: the change between points i and j is d_i - d_j (d = later minus earlier at a point), so the pairwise matrix holds nothing the subtractive does not; its absolute-value summary loses the sign (settlement against heave) and depends on where readings were taken. The signed, median-zeroed form keeps what is useful in it.

Not built yet: comparing two epochs of a Customer File's own readings (point-based, finer than a legend band), the tap-a-point view, and an Add-to-Report path from Diagnostics. The pdf.js library (Apache-2.0) is vendored under js/vendor/pdfjs/ and loaded only when a PDF is opened; it is published but not in the service-worker shell.

## Diagnostics opens on a page of tools (Nov 20, 2026)

Tim: clicking Diagnostics opens tiles, one per technique, the way a Customer File opens tiles, so each tool has its own whole screen instead of competing for space in one workspace. Four tiles: **3D** and **Epoch** are live, **Remove High/Low** and **Tilt & Deflection** are named and marked Coming. 3D is the existing Floor Survey 3D workspace, now at `#/file/:id/diagnostics/3d`; its back button reads "‹ Diagnostics" and returns to the tiles, and the tiles' own back returns to the Customer File. Epoch opens the Compare surveys tool (Nov 20 entry above). Further techniques (section/profile, slope, curvature, perimeter vs interior, criteria check, data coverage, cracks over the topo) are not scheduled; each would be its own tile and its own program.

## The 3D view is a white canvas with a settings list, in the manner of 3DField (Nov 20, 2026)

Tim showed 3DField (a Windows program, no longer sold) as the model: a white canvas and a list of settings pages down the left. The 3D tool in Diagnostics now has that shape. Always on screen: height exaggeration (the Z scale) and Show survey points. Pages: Format (surface, elevation colors, mesh lines, point size), View (Top / Front / Side / Angled, perspective), Lighting (brightness, direction, height), Contours (lines on the surface, interval, value labels, label size), Color scale (show, palette, reverse), Base (slab on or off, thickness, color), Axes (a box with height ticks in inches, and feet along the plan when the plan has a scale), Texture (the floor plan picture draped on the surface, with a strength slider), Map title. Add to Report and Export image carry the title and the chosen colors. The placeholder ribbon groups (View, Imaging, Plots, Epochs) are gone: the other techniques are tiles on the Diagnostics page. Not built from 3DField's list: Slices (cut-through sections), orthographic projection, XY aspect (it follows the plan). Texture is a try, a switch that can be turned off.

## 3D view: Z slider range and touch (Nov 21, 2026)

Tim, on the 3D view: it did not pinch-zoom or pan well, and the height slider was weighted too high -- he works in single digits for Z, and in the hundredths below 1, never in the twenties. The height exaggeration slider now runs 0.1x to 10x on a logarithmic scale (half its travel covers 0.1 to 1, half covers 1 to 10) and is shown to two decimals; its default is about 3x. The camera zooms toward the pointer or fingers, has distance limits, and takes two fingers as pinch plus pan; the page cannot take the pinch for itself. There are on-screen + / - / Fit buttons.
