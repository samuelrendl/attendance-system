# 12: Add and void Time entries

Part of: Spec: Attendance system v1 (`.scratch/attendance-v1/spec.md`)

**What to build:** Two more kinds of **Correction**, each with a required reason and full history:

- **Add** a Time entry, for an Employee who forgot to Clock in at all. Example: Tom actually worked 08:00–17:00.
- **Void** a Time entry that should never have existed. Example: Tom's bogus 17:00 Clock in.

A Voided Time entry no longer counts towards hours, On site, Missed clock-out or the Needs correction list. It stays visible, marked as voided, in the cell detail and the Timesheet, and it can't be corrected again. Added Time entries obey the same validation as other Corrections: Clock out after Clock in, and no overlaps.

**Blocked by:** 11 (Correct a Time entry's times)

**Status:** ready-for-agent

- [x] The Admin can add a Time entry for any Employee and day, with a reason, from the Register and the Timesheet
- [x] The Admin can void a Time entry with a reason
- [x] Voided Time entries are excluded from hours, On site and the Needs correction list, but are visible and marked in the detail views
- [x] A Voided Time entry can't be corrected again
- [x] Added Time entries are rejected if Clock out isn't after Clock in or if they would overlap
- [x] Both kinds appear in the Correction history
- [x] Attendance-module tests cover the Tom scenario end to end: void the 17:00 Clock in, add 08:00–17:00, and see the correct Register cell and total

## Comments

**2026-11-27 (agent):** Implemented. Lint, typecheck, Vitest (202 tests) and the build pass. All 23 Playwright tests pass on a PGlite server with `--workers=1` (Docker wasn't running), including the 2 new ones in `e2e/add-and-void.spec.ts`: void a bogus Clock in and add the real Time entry from a Register cell, and add from an empty cell and from the Timesheet. Before adding the filters, the new tests failed in each of the 5 places listed below.

What was built, and what the whole-branch review should know:

- **Module (`src/attendance/corrections.ts`):**
  - `addTimeEntry({ employeeId, clockIn, clockOut, reason, admin, now })` returns `{ ok: true, timeEntryId }` or `{ ok: false, problems }`. The Clock out is required. It refuses `employee-not-found` (new `CorrectionProblem`) on its own, then `reason-missing`/`clock-out-not-after-clock-in` or `overlap` through `correctionProblems`. A Deactivated Employee can have one added. The new Time entry has no Kiosk ids. Its `add` Correction is its history.
  - `voidTimeEntry({ timeEntryId, reason, admin, now })` returns `CorrectionResult`: `time-entry-not-found`/`time-entry-voided` (via `correctableTimeEntry`), then `reason-missing`. It sets `voidedAt = now`, and its `void` Correction keeps the times. Voiding bumps `version`, so a pending Undo is refused (tested).
  - Both hold the Employee's row. I pulled the lock out of `correctableTimeEntry` into `lockEmployee`.
- **Voided stops counting everywhere:** `register` (and so the Timesheet), `onSiteNow`, `tap` (the On site entry and `minutesToday`), `listKioskEmployees` and `undo`'s later-entry check now filter `voidedAt`. `src/attendance/voided.test.ts` has one test for each place, plus `needsCorrection`, and the Tom scenario end to end.
- **Register shape:** a cell's `entries` still include Voided ones, each with `voided: true` and `minutes: 0`. `span`, `minutes`, the new `entryCount`, `severalEntries`, `hasMissedClockOut` and `hasCorrectedEntry` count only the others. A Voided entry's `correction` is its void, for the Voided marker.
- **Web layer:**
  - Add page: `/admin/time-entries/new?employee=<id>&day=YYYY-MM-DD`. The form starts at 09:00–17:00 on that day. On success it redirects to the new Time entry's Correction page.
  - Entry points: an empty Register cell is a faint "+" link (`prefetch={false}`, named `Add a Time entry: <Employee>, <day>`). A cell's detail has an "Add a Time entry" button. So do the Timesheet (today if it's in the week, otherwise Monday) and the Correction page's nav.
  - Void: every row in `TimeEntryList` (cell detail and Timesheet) has a "Void" link to `/admin/time-entries/<id>#void`, the Correction page's new void form. A Voided row is struck through, shows `VoidedMarker` (`title="Voided: <reason>"`), and has only a "History" link. A cell whose entries are all Voided reads "Voided".
  - `Field`/`invalid` moved to `src/app/admin/time-entries/form-field.tsx`. Add reuses `CorrectionFormState` and `problemsToErrors`. Void has `VoidFormState`.
  - Fix: the Register cell's popover now closes when a link inside it is followed. Before, Activity kept the hidden Register mounted with the popover open, so it was still open on coming back. Clicking the cell then closed it, which made my E2E flaky.
- **E2E selector changes:** an Employee-name link in a Register row now needs `exact: true` (the Add links contain the name). The Correction page has two reason fields, so `getByLabel("Reason", { exact: true })`. The Timesheet row text ends `CorrectVoid`.
- Still open from ticket 11: a Correction (including an add) may set times in the future.

