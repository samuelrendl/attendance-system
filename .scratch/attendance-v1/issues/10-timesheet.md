# 10: Timesheet

Part of: Spec: Attendance system v1 (`.scratch/attendance-v1/spec.md`)

**What to build:** Clicking an Employee's name in the Register opens their **Timesheet** for that week: every Time entry with its day, Clock in, Clock out and duration, plus the week's total. Previous and next buttons move between weeks. The totals must agree with the Register, so the Timesheet query reuses the same Attendance-module rules.

**Blocked by:** 09 (The Register)

**Status:** ready-for-agent

- [x] Clicking a name in the Register opens that Employee's Timesheet for the same week
- [x] Every Time entry in the week is listed with its day, Clock in, Clock out (or On site / Missed clock-out) and duration
- [x] The week's total matches that Employee's Register Total
- [x] Previous and next week work
- [x] Attendance-module tests cover the Timesheet query, including agreement with the Register

## Comments

**2026-11-27 (agent):** Implemented. Lint, typecheck, Vitest (6 new tests in `src/attendance/timesheet.test.ts`) and the build pass. All 18 Playwright tests, including the new `e2e/timesheet.spec.ts`, pass on PGlite with `--workers=1`. Docker wasn't running, so I couldn't try a real Postgres.

What later tickets need to know:

- **`timesheet({ employeeId, week?, now })`** (`src/attendance/timesheet.ts`) returns `{ employee: { id, name, deactivated }, week: { days, previous, next }, today, days, totalMinutes }`, or null for an unknown Employee or an id that isn't a UUID. `days` is seven `RegisterCell`s, Monday to Sunday, each with that day's Time entries.
  - **It is read from the Register query.** It calls `register({ week, now })` and takes that Employee's row, so the days, Time entries and Total are the Register's by construction. A Deactivated Employee with no Time entries that week has no Register row, so their Timesheet gets seven empty days and a Total of 0. The test "Timesheet and Register agree" checks `days` and `totalMinutes` against the Register row, in Pacific/Auckland, with an overnight Time entry, a Missed clock-out, an On site Time entry and entries on both edges of the week.
  - **Tickets 11 and 12:** change only `register.ts`. Whatever you add to a cell or entry there (`hasCorrectedEntry`, voided Time entries left out of `minutes`) reaches the Timesheet without touching `timesheet.ts`. It loads the whole week's Register to show one Employee, which is fine at this workplace's size.
- **Web layer.** `/admin/timesheet/[employeeId]?week=YYYY-MM-DD` (`src/app/admin/timesheet/[employeeId]/page.tsx`). It polls every 30 s like the Register and links "← Register" back to the same week. In the Register, the Employee's name in the row header is now a link to their Timesheet for the week shown (`?week=` is always that week's Monday). Both pages use the new `WeekNav` (`src/app/admin/week-nav.tsx`), taken out of the Register page.
- **How the Timesheet uses `TimeEntryList` (for ticket 11).** The Timesheet renders its Time entries with the Register's own `TimeEntryList` (`src/app/admin/time-entry-list.tsx`), not a copy. The only change there: the list takes `TimeEntryListItem = TimeEntryView & { day?: string }`, and `TimeEntryItem` shows the day first when `day` is set (`"Mon 23 Nov"`, with a screen-reader-only comma). The Register's cells don't set it. The Timesheet builds each entry with `cellView(day, employee.name, timeZone).entries` from `register-view.ts`, then adds `day: formatDay(...)`. So a field ticket 11 adds to `TimeEntryView` in `cellView`, and a button or marker it adds in `TimeEntryItem`, appear on the Timesheet with no change to the Timesheet page. If the Correction button needs more than the entry (for example the Employee), pass it as a `TimeEntryList` prop and set it in both places. The Timesheet page has `employee.id` and `employee.name` to hand.
- **Total** is a `<dl>` (`dt` Total, `dd` the duration) under the list, inside a `section` labelled `Time entries, <week>`.
- **E2E:** the Register visited before stays mounted and hidden under Activity, with its own "Total" heading, so `getByText("Total")` matches twice. Scope Timesheet checks to `getByRole("region", { name: /^Time entries, / })`, which skips hidden elements. A Timesheet's Time entry reads `Mon 23 Nov, Clock in 09:00 – Clock out 17:30Duration 8h 00m`.
