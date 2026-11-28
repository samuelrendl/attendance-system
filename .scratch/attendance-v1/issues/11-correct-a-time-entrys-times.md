# 11: Correct a Time entry's times

Part of: Spec: Attendance system v1 (`.scratch/attendance-v1/spec.md`)

**What to build:** From a Register cell's Time entries, and from the Timesheet, the Admin can open a **Correction** dialog for a Time entry. There they change its Clock in and/or Clock out, and they must give a reason. Closing a Missed clock-out works the same way, by setting its Clock out.

A Correction is rejected if:
- its Clock out isn't after its Clock in
- it would make that Employee's non-voided Time entries overlap
- the reason is empty

Every Correction records the Admin, the time, the reason and the state before and after. The Admin can view a Time entry's Correction history. Corrected Time entries carry a marker in the Register and the Timesheet, with the reason shown on hover.

This ticket also adds a **Needs correction** list in the admin area: every Missed clock-out, oldest first, each one linking to its Correction dialog.

**Blocked by:** 09 (The Register)

**Status:** ready-for-agent

- [x] The Admin can change a Time entry's Clock in and/or Clock out, with a reason, from the Register cell detail and the Timesheet
- [x] Setting a Clock out on a Missed clock-out closes it, and the Register's hours update
- [x] Each validation failure shows a clear message and changes nothing
- [x] The Correction history shows each change: before, after, reason, Admin and time
- [x] Corrected Time entries show a marker with the reason on hover
- [x] The Needs correction list shows Missed clock-outs oldest first, and a corrected one leaves the list
- [x] Attendance-module tests cover each rule above
- [x] Playwright E2E: Admin login → Register → open a cell → correct a Time entry with a reason → the marker appears

## Comments

**2026-11-27 (agent):** Implemented. Lint, typecheck, Vitest (16 tests in `src/attendance/corrections.test.ts`, 3 `workplaceDateTime` tests in `time-rules.test.ts`, 2 formatting tests; 187 in all) and the build pass. After merging `attendance-v1` at `72014c0` (ticket 10), all 21 Playwright tests pass on a PGlite server with `--workers=1` (Docker wasn't running), including the 3 in `e2e/corrections.spec.ts`: correcting from the Register, from the Timesheet, and the Needs correction nav link. I broke two overlap rules (touching, and a Missed clock-out's unknown end) in turn, and a test failed each time. Not E2E-tested: Needs correction with a real Missed clock-out, because the server clock can't be moved forward 16 hours. The module tests cover it.

What later tickets need to know:

- **Migration 0005** adds `time_entry.voided_at` (nothing sets it yet) and the `correction` table: `time_entry_id` (FK), `kind` (`change` | `add` | `void`), `previous_clock_in/out` (null for `add`), `new_clock_in` (not null), `new_clock_out`, `reason`, `admin_id` and `admin_email` (no FK to Better Auth's `user`, so tests can pass any Admin), and `made_at`. A `void` row keeps the times; its kind says the entry is Voided after it.
- **`changeTimes({ timeEntryId, clockIn?, clockOut?, reason, admin, now })`** in `src/attendance/corrections.ts` returns `{ ok: true }` or `{ ok: false, problems }`. A time left out is kept. There's no way to clear a Clock out.
  - Problems: `time-entry-not-found`, `time-entry-voided`, `no-change` (each returned alone, first), then `reason-missing` and `clock-out-not-after-clock-in` together, or `overlap`.
  - Overlap: a completed entry takes up Clock in to Clock out, and touching is fine. An On site entry runs until `now`. A Missed clock-out takes up only its Clock in instant, so it doesn't block corrections to later entries. Voided entries are ignored.
  - It holds the Employee's row like `tap`/`undo`, and updates through Drizzle, so a pending Undo is refused afterwards (tested).
  - **Ticket 12:** reuse `correctableTimeEntry` (lock, not-found, voided) and `correctionProblems` (reason, Clock out, overlap; leave out `timeEntryId` for an added entry) for `add` and `void`. Filter `voidedAt` in `register`, `onSiteNow`, `tap`, `listKioskEmployees`, and the "later Time entry" check in `undo`. `needsCorrection` and the overlap check filter it already.
  - Decision to revisit: a Correction may set a time in the future. Nothing refuses that yet.
- **Queries:**
  - `correctionHistory({ timeEntryId, now })` returns `{ timeEntry: { id, employee, clockIn, clockOut, state, minutes, voided }, corrections }`, oldest first, or null. Each Correction is `{ id, kind, before, after, reason, admin: { id, email }, madeAt }`, where `before`/`after` are `{ clockIn, clockOut, voided }` and `before` is null for `add`.
  - `needsCorrection(now)` returns every Missed clock-out, oldest first: `{ timeEntryId, employee, clockIn }`.
  - The Register's cells carry `hasCorrectedEntry`, and each entry carries `correction: { reason, madeAt } | null`, its latest Correction (`latestCorrections` in `corrections.ts`). The Timesheet gets these through `register()`.
- **`workplaceDateTime("YYYY-MM-DDTHH:MM", timeZone)`** in `time-rules.ts` reads a `datetime-local` value in the workplace time zone. `formatDateTimeInput` and `formatDateTime` are in `src/lib/format.ts`.
- **Web layer:**
  - The "Correction dialog" is a page, `/admin/time-entries/[timeEntryId]`: the entry, the form (Clock in, Clock out, Reason), the Correction history (`<ol>` named "Correction history"), and links back to the Register week and the Timesheet. I made it a page so Needs correction and the Timesheet can link to it.
  - The form sends `clockInWas`/`clockOutWas`, and `correctTimes` (`actions.ts` there) passes on only the times that changed, so a Kiosk time's seconds aren't truncated. A success calls `revalidatePath("/admin", "layout")`.
  - `TimeEntryItem` has a "Correct" link (named `Correct the Time entry from [<day>, ]HH:MM`) and `CorrectedMarker` (`src/app/admin/corrected-marker.tsx`, `title="Corrected: <reason>"`). The Register cell shows a compact marker with every corrected entry's reason.
  - `/admin/needs-correction` is in the nav.
  - **Ticket 12:** the history already labels `add` ("Added") and `void` ("Voided"), and shows "(Voided)" and "none" for those states.
- **E2E:** the Correct link adds "Correct" to a Time entry row's text. I updated `e2e/timesheet.spec.ts`'s exact-text regex for it.
