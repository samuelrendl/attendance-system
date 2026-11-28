# 09: The Register

Part of: Spec: Attendance system v1 (`.scratch/attendance-v1/spec.md`)

**What to build:** The **Register** becomes the Admin's landing page. It's a weekly grid with one row per Employee, one column per day from Monday to Sunday in the workplace time zone, and a Total column. Rows show all active Employees, plus Deactivated Employees who have a Time entry that week. Previous and next buttons move between weeks.

Each cell summarises that Employee's day:

- **The span** runs from the earliest Clock in to the latest Clock out, e.g. `09:00–17:30`. If the last Time entry is open, the end shows `–now` when the Employee is On site and a red `–?` when it's a Missed clock-out.
- **The hours** are those actually worked: completed Time entries' durations, plus `now − Clock in` for an On site entry. Gaps aren't counted, and a Missed clock-out adds nothing. Times are exact to the minute.
- **A marker** shows when there was more than one Time entry.

Clicking a cell expands the day's individual Time entries. All of this is computed by an Attendance-module Register query that takes the week and `now`.

**Blocked by:** 05 (Clock in and out at the Kiosk)

**Status:** ready-for-agent

- [x] After login, the Admin lands on the Register for the current week
- [x] Cells show the span and hours as described, with a marker for several entries
- [x] An On site Employee's cell shows `–now` and hours that count up to the present
- [x] A Missed clock-out shows a red `–?`, and its day's hours count only completed entries
- [x] The Total column sums each Employee's week
- [x] Clicking a cell shows that day's Time entries with their Clock in, Clock out and duration
- [x] Previous and next week work, and a Deactivated Employee appears only in weeks where they have Time entries
- [x] Attendance-module tests cover: two Time entries with a lunch gap (`09:00–17:30`, 7h 45m, marker); an On site cell; a Missed clock-out cell; an overnight Time entry counted on the Clock in day; week boundaries in the workplace time zone; weekly totals; Deactivated Employee rows

## Comments

**2026-11-27 (agent):** Implemented. Lint, typecheck, Vitest (14 Register tests in `src/attendance/register.test.ts`, 4 new week tests in `time-rules.test.ts`, 2 new formatting tests) and the build pass. After merging `attendance-v1` at `49a3521` (tickets 06, 07 and 08), all 17 Playwright tests, including the new `e2e/register.spec.ts`, pass twice in a row on one database with `--workers=1`. With parallel workers, the PGlite socket server fails Admin logins and Kiosk lookups at random. That also happens on the unchanged `attendance-v1`, so it isn't the Register. Docker wasn't running, so I couldn't try a real Postgres.

What later tickets need to know:

- **`register({ week?, now })`** (`src/attendance/register.ts`). `week` is any `YYYY-MM-DD` day of the week; leave it out for the week containing `now`. It returns `{ week: { days, previous, next }, today, rows }`.
  - Each row is `{ employee: { id, name, deactivated }, cells (7, Mon to Sun), totalMinutes }`. `totalMinutes` is the sum of the cells, and each cell's `minutes` is the sum of its entries' `entryMinutes`. **Ticket 10:** use `entryMinutes` per Time entry and the same week bounds, and the totals will agree.
  - A cell is `{ day, entries, span, minutes, severalEntries, hasMissedClockOut }`. `span` is null on a day without Time entries, otherwise `{ from, to: Date | "now" | "unknown" }`. Each entry is `{ id, clockIn, clockOut, state, minutes }`.
  - Rows: every active Employee, plus Deactivated Employees who have a Time entry belonging to that week, by name.
  - **Ticket 11:** add `hasCorrectedEntry` to the cell (and per entry) here. **Ticket 12:** filter voided Time entries in this query's `timeEntry` select, or keep them in `entries` for the detail but leave them out of `minutes`, `span` and `severalEntries`.
- **Week rules** in `time-rules.ts`: `weekStart(day)` (the Monday), `weekDays(day)`, and `isWorkplaceDay(value)` for checking a `?week=` parameter. Query a week as `clockIn >= startOfWorkplaceDay(monday) and clockIn < startOfWorkplaceDay(addDays(monday, 7))`.
- **Web layer.** `/admin` is now the Register (`?week=YYYY-MM-DD`), with **On site now** below it on the same page (`src/app/admin/on-site-now.tsx`, still `<ul aria-label="On site now">` under an `h2`). The nav link now reads "Register". The page polls with `router.refresh()` every 30 s (`src/components/auto-refresh.tsx`), so On site hours and On site now stay live.
  - `register-view.ts` formats a cell on the server (`cellView`), so the browser's time zone is never used.
  - `register-cell.tsx` is a client component: a base-ui Popover (`src/components/ui/popover.tsx`, new) whose content is `CellDetail`, which renders `TimeEntryList` (`time-entry-list.tsx`, one `TimeEntryItem` per Time entry). **Ticket 11:** add the Correction marker and the button that opens the Correction dialog in `TimeEntryItem`, and the cell marker in `RegisterCell`. The popover has `role="dialog"` in Playwright.
  - The Employee's name is plain text in the row header. **Ticket 10:** make it a link to the Timesheet with the same `week`.
- **E2E:** the Register shows every Employee's name, so on `/admin`, scope name checks to `getByRole("list", { name: "On site now" })`. I did that in both Kiosk tap tests, including ticket 07's Undo test. A Register row is `getByRole("row").filter({ has: getByRole("rowheader", { name }) })`.
