# File Cabinet — selective local sync foundation

## Purpose

Make Customer Files safely shareable through the Cloudflare File Cabinet while preserving local-first offline field capture. The active local device is the editing authority. The File Cabinet is the shared, transfer, and filed location and the device-loss mirror — not a second editor. Devices keep the local working Customer Files they need and may keep local safety copies of files they already hold. They do not keep a complete mirror of the entire Cabinet.

## Status

**Current milestone.** The File Cabinet sync foundation, including Check Out / Check In in this repository, is the sync work this document tracks. The Sept 24, 2026 working-authority and Save-checkpoint decisions below control it. This document update does not change application code.

Quiet online mirroring of the active working Customer File is **decided**. It is not later polish. Sync Now remains the manual confidence action and must answer truthfully. The mirror is not a second editor.

Report Builder and Diagnostics are **not wholly future work**. Report Builder evidence, the 11×17 slide sequence, Pictures pages, Pen Log, Floor Import/Lock, and the Mitchell title page have landed on `main`. A Diagnostics entry for Floor Survey 3D is in. Sync work must not redesign them.

The earlier Diagnostics / Report Builder pull requests #68, #69, and #70 were **closed without merging** — that capability reached `main` by later work, so those numbers are not a place to look for current state. Title-page work is #106 and #107.

**Authorized in parallel (Tim, Oct 1, 2026):** Report Builder first slice — auto-compose typical topo figure pages with fixed chrome (cover + TOC, empty Discussion slot, Combined then named-boundary Floor Level pages). See `DECISIONS.md` Report Builder. That slice is product-owner authorized and may ship independently of remaining File Cabinet sync polish.

**Authorized in parallel (Tim, Oct 1, 2026):** Report Builder second slice — autosave report state to the Customer File; came-from-Report-Builder jump return (top-bar Back to Report Builder + restore left page); Mitchell Pictures pages with editable report captions; reconcile new source pins/photos/figures on open. Picture Locations was out of that slice. See `DECISIONS.md` Report Builder.

**Authorized in parallel (Tim, Oct 1, 2026):** Report Builder Picture Locations / Pen Log — one native plan+schedule page per Distress level that has pins (“Picture/Damage Locations”), report-owned notes that do not edit Distress source, alongside the existing Pictures pages. See `DECISIONS.md` Report Builder.

**Authorized (Tim, Oct 2, 2026):** Report Builder third slice — Floor Survey **Import → place/resize → Lock layout** inherit; Distress **Put on report** for Pictures slides. See `VISION.md` §12 and `DECISIONS.md` Report Builder.

**Authorized (Tim, Oct 10, 2026): the contour layer.** A black-and-white contour of a level, written from Floor Survey and shown under the damage pins in Distress Survey, so the investigator can show an owner the pattern and where the damage groups while still at the property — `VISION.md` §11. A level gains a second layer; it does not gain a second level, and Distress capture, the photograph numbering and the drawings are untouched. This is a named capture-app change under the Oct 4, 2026 rule and both controls were placed by Tim. See `DECISIONS.md` "Layers and levels". It is not part of the File Cabinet sync foundation this document tracks; the layer's media simply obeys the same plans-component lifecycle as a plan image.

**Authorized (Tim, Oct 3, 2026): Report Builder formatting rebuild.** Rebuild Report Builder sheets from real finished reports, one page type at a time, until the live report reads as the professional deliverable. Keep the existing plumbing — `reportBuilder` autosave, page rail / order / duplicate / delete, jump-return to Distress and Floor, Distress Put on report, Floor Import → place/resize → Lock, evidence rehydration, Export for AI — and replace the formatting on top of it. Do not restore the removed fake compose toolbar and do not build a general-purpose design app. Do not redesign Distress, Floor Survey, Customer File, or sync as part of this slice. See `VISION.md` §12b / §12c and `DECISIONS.md` Report Builder.

The loop is **screenshot → match → Tim accepts on a live Customer File after merge, deploy, and hard refresh → next screenshot.** Acceptance is visual match against the screenshot Tim provided, judged side by side. **Do not ship "closer."** A page type is not recorded as done until Tim accepts it on a real Customer File; passing tests and local screenshots are not acceptance.

**Current page: title / cover.** Visual source of truth is the Mitchell title page (Jason Mitchell / 59 Lodge Trail). Structure is authorized and the boxes exist on `main` (#106, #107); what remains is visual fidelity.

**Authorized (Tim, Oct 2, 2026):** Report Builder formatting rebuild — keep plumbing; remove fake composition toolbar; rebuild sheet layouts from real report screenshots (talk-through → place pieces). See `VISION.md` §12 and `DECISIONS.md` Report Builder.

**Authorized (Tim, Oct 3, 2026):** Report Builder Mitchell title page — movable filled boxes, CONTENTS from slides, no separate Contents sheet, Discussion then figures, Google Maps link + optional overview image, Lock. See `VISION.md` §12 and `DECISIONS.md` Report Builder.

Post-release local-copy cleanup is **decided** and is a **later small slice**. Do not implement it here, and do not let it complicate normal capture, Save, Sync Now, or Check Out.

## Controlling model (KISS and Occam’s razor)

The active local device is the only editing/working authority for a Customer File being worked on. Cloudflare / File Cabinet is the shared, transfer, and filed location and the device-loss mirror. It is not the live editor.

Each Customer File is one job container. Customer Information, Plans/Canvases, Distress, Floor Survey, Diagnostics, and Report Builder are independently synchronizable components and obey the same lifecycle.

**Autosave** = ongoing local work, immediate, offline-capable.  
**Deliberate Save** (integrated Floor Survey or Distress Survey) = create or replace one protected field checkpoint for that survey. Replace in place. Write the new checkpoint successfully before retiring the previous one. Reference existing photos, plans, and other media. No Save 1/2/3 history. The checkpoint syncs as recovery material and is not auto-materialized as the working survey on Check Out. Floor Survey’s recovery PDF is the existing checkpoint. Distress follows the same principle without a change to protected capture flow.  
**Quiet online mirror** = when the working device is online, mirror the active Customer File to the File Cabinet for device-loss protection. Decided. Not a second editor.  
**Sync Now** = the manual confidence/safety action after poor signal. **“Sync complete.”** when changes upload. **“Everything is already synced.”** when nothing changed. Failures must not be reported as success. Does **not** download every remote Cabinet entry. Does **not** require local inventory == cloud inventory.  
**Check Out** = transfer exclusive editing authority to the receiving device. Other devices may keep complete local safety copies. Once they learn the file is checked out elsewhere, those copies are gray/read-only and cannot mutate or sync over it.  
**Check In** on the editing device = sync, verify the Cabinet copy, and release exclusive authority. Never cloud-delete. The foundation in this repository also removes that device’s own working copy. That removal is not Trash and does not delete another device’s safety copy.  
**File Explorer** = the server back door. Not an editor of survey data. It is where Take Over and Delete live (CHANGED by Tim, Oct 22, 2026).

Any device may create a Customer File locally with no network. First placement into the Cabinet still happens via Sync of that local file — there is no separate Place UI — and that Sync takes the lease on the file for the device that pushed it. Having a copy is not permission; holding the lease is. A job that is in the Cabinet always has exactly one working device.

If a proposed change cannot be explained clearly in 2–3 sentences, stop and simplify it before implementation. Do not add complexity unless it solves a real problem. When two designs protect the data and satisfy the workflow equally well, prefer fewer states, buttons, decisions, assumptions, dependencies, and failure modes. Complexity that is invisible to the investigator still carries a burden of proof if it makes the code fragile.

## Superseded assumption

Full-cabinet convergence (“every authorized device’s local Cabinet must match Cloudflare after Sync Now”) is **not** the product model. Cloud-only Customer Files are normal. Local-only drafts are normal until placed in the Cabinet.

“Quiet automatic sync is later polish” is **superseded**. Quiet mirroring of the active working file is decided. Sync Now remains the manual confidence action.

Reading “Cloudflare is the authoritative File Cabinet” as “the cloud is the live editing authority” is **superseded**. Editing authority is the active local device.

## Staged sequence

### Stage A — Foundations (largely done)
- Component revision plumbing
- Worker + private R2 + Cloudflare Access
- Sync API / client against IndexedDB
- Visible Sync Now + status

### Stage B/C — Component + media integrity (in progress / hardening)
- Customer, plans, distress, floor + required media
- Manufactured-shell protection, media completeness failures, purge tombstones

### Stage D — Trash / permanent delete safety
- Soft Trash as shared recoverable state
- Durable permanent-delete tombstones (no stale resurrection)

### Stage E — File Cabinet checkout (in the repository)
- Cabinet browse from lightweight indexes (no full CF download)
- Authenticated user + device checkout ownership
- Check Out / Sync while checked out
- Customer Files screen = on-device working area; File Cabinet is a dedicated `#/cabinet` browse/manage screen (closed card entry, search by name/address, Check Out returns to working area)
- Check In / Send to File Cabinet as a visible action on Customer Files working rows (sync/verify, release lease when checking in, remove that device’s own working copy — never cloud-delete). This does not delete another device’s local safety copy.
- Remove From This Device / Keep Local Copy / Archive as Revision — later small slice, not this stage
- Take Over (explicit recovery) — **AUTHORIZED and built (Tim, Oct 22, 2026)**. A device that is lost, broken, or wiped still names itself as the holder in the Cabinet, and the job was stuck for everybody. See `DECISIONS.md` "Take Over, and getting a job out of the Cabinet"
- Move to Trash from a File Cabinet row for a cloud-only job — **built (Tim, Oct 22, 2026)**. The Cabinet's existing Trash, reachable without checking the job out first

### Stage F — Decided safety behavior (not “later polish”)

These items are the settled rule. They are outside the checkout-foundation in-scope list. Do not treat them as optional, and do not invent a different lifecycle for them.

- Quiet mirroring of the active working Customer File while online (device-loss protection only; not a second editor)
- Sync Now truthful wording: “Sync complete.” / “Everything is already synced.” / failures are not success
- A local copy that learns it is checked out elsewhere is gray/read-only and cannot mutate or sync over that file
- One protected field checkpoint on deliberate Floor Survey or Distress Survey Save. Record the Distress principle here; do not change protected Distress capture inside a sync slice. **Distress checkpoint built as authorized parallel work** (easy win): deliberate Save → one `dsrec_*` replace-in-place snapshot; capture flow unchanged.

This branch implements the quiet online mirror, the Sync Now wording, and the gray/read-only foreign-checkout lock. Floor’s recovery PDF remains the Floor checkpoint; Distress’s deliberate-Save checkpoint is no longer an outstanding principle-only item.

### Later small slice — not this milestone
- After another device’s work is released and the File Cabinet copy is verified complete, the older device may offer Remove From This Device / Keep Local Copy / Archive as Revision
- Do not add that choice to ordinary capture, Save, Sync Now, or Check Out

## In scope (current checkout foundation slice)

- Stable deviceId persistence
- Verified Cloudflare Access JWT identity for checkout ownership
- Lightweight Cabinet browse + explicit Check Out materialize
- Atomic checkout acquire (R2 conditional put) + Sync ownership gate
- Check In / Send to File Cabinet using existing Sync write paths + local-only working-copy removal
- Preserve selective-local Sync Now / tombstone / shell-epoch protections

## Out of scope

- Post-release Remove From This Device / Keep Local Copy / Archive as Revision
- Take Over
- Explicit local-draft / Place-In-Cabinet product beyond Send to File Cabinet
- Redesigning Distress / Floor / Customer File capture, including building the Distress field checkpoint inside this sync foundation
- Building Report Builder or Diagnostics as part of this sync foundation. Both already have work on `main` and are not wholly future work; the Report Builder formatting rebuild is tracked as its own authorized slice
- SaaS tenancy, roles, invitations, billing, per-file ACLs
- Live collaboration, CRDTs, merge UIs
- D1/KV/DO/Queues/Firebase/Supabase unless Worker+R2 is proven insufficient

## Acceptance (owner-facing)

1. Device can create a Customer File offline, Save locally, and later Sync that local file into the File Cabinet without requiring other remote jobs to download.
2. Remote-only Cabinet entries do not auto-appear on the device after Sync Now, and do not make Sync fail merely by existing.
3. Media/component failures still fail Sync honestly for the affected local working file(s).
4. Permanent delete tombstones still prevent stale local resurrection.
5. Check Out foundation: browse cloud indexes → Check Out acquires user+device lease → materialize only that file → non-owner cannot push → owner can Sync while checked out.
6. Send to File Cabinet / Check In: verify remote write, release lease on Check In, remove the checking-in device’s own working copy only — the Cabinet copy survives. That Check In does not delete another device’s local safety copy.

Fred Keulen remains a real-world candidate after checkout is live — not for permanent-delete testing.
