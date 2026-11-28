# Final review of attendance-v1 (67c88dc...04d6c40, tickets 06–12)

Two-axis review: Standards and Spec. Fix everything below in one pass. Decisions marked **Owner** were made by the owner on 2026-11-28.

## Must fix

### Spec
1. **Minutes: add up exact durations, round down once.** (Owner: "Sum seconds, round once".)
   - Spec line: "Durations are exact to the minute, with no rounding."
   - Today `entryMinutes` (`src/attendance/time-rules.ts:44-56`, `wholeMinutes` at `:173`) floors each Time entry, and cells, Totals and the Kiosk's hours today add up those floored values.
   - Change: hours today, cell hours, the weekly Total and the Timesheet total add exact durations (ms) and floor once at the end. Each Time entry still shows its own whole minutes.
   - Update the test that locks in the old behaviour (`src/attendance/register.test.ts:183-184`: two 29m40s entries must give 59, not 58). The Register and the Timesheet must still agree.
   - Update the spec's Domain rules → "Day and week" line to say this explicitly.
2. **Refuse Clock in or Clock out in the future in Corrections.** (Owner: "Refuse future times".)
   - Add a `CorrectionProblem` such as `in-the-future` to `changeTimes` and `addTimeEntry` when either time is after `now`, with a clear message in the forms.
   - Add tests, and add the rule to the spec's Domain rules → Corrections.
3. **Deactivated Employee rows** must count only non-voided Time entries (`src/attendance/register.ts:152`). Spec: "Deactivated Employees with at least one Time entry in the week". A week whose only entry is Voided gives no row. Add a test.

### Standards (hard violations)
4. `src/attendance/undo.test.ts:189-192` writes straight to the table to fake a Correction. Use the public `changeTimes` instead. (Spec "Testing Decisions": tests go through the public interface, never table shapes.)
5. **Voided/On site logic leaked into `src/app/`.**
   - `time-entry-list.tsx:99-104` and `time-entries/[timeEntryId]/page.tsx:79-85` decide that a Voided open entry is neither On site nor a Missed clock-out.
   - Make the module return the real state: give a Voided entry its own state (e.g. `voided`) in `entryState`, or wherever `register.ts` and `corrections.ts:301` derive it.
   - The pages then only render. (README "Layout": no domain rules in `src/app/`.)
6. `src/app/admin/register-view.ts:62-64` computes the cell's Corrected marker itself. Use the module's `hasCorrectedEntry` (`register.ts:194`), which is currently unused.

## Should fix (judgement calls)

7. **Duplicated code:**
   - one `field()` form helper instead of three copies (`time-entries/[timeEntryId]/actions.ts:90`, `time-entries/new/actions.ts:57`, `employees/actions.ts:94`). Decide on trimming once.
   - one copy of the "Enter a date and time." parse
   - share what `CorrectionForm` and `AddTimeEntryForm` have in common
   - one `?week` parser shared by `admin/page.tsx:56` and `timesheet/[employeeId]/page.tsx:50`
   - one `REFRESH_EVERY_MS`
8. **Repeated switch:** pick the Voided or Corrected marker in one place (`time-entry-list.tsx:47-48`, `[timeEntryId]/page.tsx:89-90`).
9. **Name:** rename `TimeEntryState` (`corrections.ts:74`) to `TimeEntrySnapshot`, so it isn't confused with `EntryState`.
10. **Unused:** remove `CorrectionMarker.madeAt` (`corrections.ts:96`) unless something reads it.
11. **Module boundary:** `src/lib/format.ts:4` should import from `@/attendance`, not `../attendance/time-rules`.
12. **Date math belongs in the module:**
    - `format.ts:37`: replace the hand-rolled "+6 days" with the module's week helpers.
    - "is today in this week" (`timesheet/[employeeId]/page.tsx:96`, `week-nav.tsx:19`) should come from the module.
13. **Copy duplicating a rule:** `needs-correction/page.tsx:21` hard-codes "more than 16 hours". Derive it from the module's constant.
14. **Data clump (optional):** `reason`, `admin` and `now` travel together through the three Correction inputs (`corrections.ts:16-41`). Bundle them if it doesn't churn every caller; otherwise skip and say so.

## Keep (reviewed, no change)
- the `no-change` and `employee-not-found` Correction failures
- a new PIN or reactivating clears the lockout (ticket 06's decision)
- the 30 s auto-refresh
- the setup-wizard time zone check
- the known deviations: 08 filters instead of typeahead; 11's Correction dialog is a page
