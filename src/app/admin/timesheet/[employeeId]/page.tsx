import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { isWorkplaceDay, type Timesheet } from "@/attendance";
import { AutoRefresh } from "@/components/auto-refresh";
import { buttonVariants } from "@/components/ui/button";
import { formatDay, formatDuration, formatWeek } from "@/lib/format";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";
import { EmployeeStatus } from "../../employees/employee-status";
import { addTimeEntryHref, cellView } from "../../register-view";
import { TimeEntryList, type TimeEntryListItem } from "../../time-entry-list";
import { WeekNav } from "../../week-nav";

export const metadata: Metadata = {
  title: "Timesheet · Attendance",
};

/** How often the page re-renders, so an On site Time entry's duration and the total stay current. */
const REFRESH_EVERY_MS = 30_000;

// One Employee's Timesheet for a week (`?week=YYYY-MM-DD`, any day of it; the
// current week without one): their row of the Register, opened in detail.
export default function TimesheetPage({
  params,
  searchParams,
}: PageProps<"/admin/timesheet/[employeeId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <AutoRefresh everyMs={REFRESH_EVERY_MS} />
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <EmployeeTimesheet params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function EmployeeTimesheet({
  params,
  searchParams,
}: PageProps<"/admin/timesheet/[employeeId]">) {
  await connection();
  await requireAdmin();
  const [{ employeeId }, { week }] = await Promise.all([params, searchParams]);
  const { attendance, workplaceTimeZone } = getServer();
  const timesheet = await attendance.timesheet({
    employeeId,
    week: typeof week === "string" && isWorkplaceDay(week) ? week : undefined,
    now: new Date(),
  });
  if (!timesheet) {
    notFound();
  }
  const { employee } = timesheet;
  const monday = timesheet.week.days[0];
  const entries = entryList(timesheet, workplaceTimeZone);

  return (
    <>
      <Link
        href={`/admin?week=${monday}`}
        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        ← Register
      </Link>

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-heading text-2xl font-semibold">Timesheet: {employee.name}</h1>
        {employee.deactivated && <EmployeeStatus deactivated />}
      </div>

      <WeekNav
        path={`/admin/timesheet/${employee.id}`}
        week={timesheet.week}
        today={timesheet.today}
      />

      <section aria-label={`Time entries, ${formatWeek(monday)}`} className="flex flex-col gap-3">
        {entries.length === 0 ? (
          <p className="text-muted-foreground">No Time entries this week.</p>
        ) : (
          <TimeEntryList entries={entries} />
        )}
        <dl className="flex justify-between px-2.5 font-medium tabular-nums">
          <dt>Total</dt>
          <dd>{formatDuration(timesheet.totalMinutes)}</dd>
        </dl>
      </section>

      <Link
        // Today when it's in this week, otherwise the week's Monday.
        href={addTimeEntryHref(
          employee.id,
          timesheet.week.days.includes(timesheet.today) ? timesheet.today : monday,
        )}
        className={buttonVariants({ variant: "outline", className: "self-start" })}
      >
        Add a Time entry
      </Link>
    </>
  );
}

/**
 * The week's Time entries in order, each with its day, as the Register's cells
 * show them (`cellView`), so both pages read the same.
 */
function entryList(timesheet: Timesheet, timeZone: string): TimeEntryListItem[] {
  return timesheet.days.flatMap((day) =>
    cellView(day, timesheet.employee, timeZone).entries.map((entry) => ({
      ...entry,
      day: formatDay(day.day),
    })),
  );
}
