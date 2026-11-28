import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { isWorkplaceDay, workplaceDay } from "@/attendance";
import { formatDay } from "@/lib/format";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";
import { EmployeeStatus } from "../../employees/employee-status";
import { AddTimeEntryForm } from "./add-form";

export const metadata: Metadata = {
  title: "Add a Time entry · Attendance",
};

// Adds a Time entry for an Employee who didn't Clock in at all
// (`?employee=<id>&day=YYYY-MM-DD`; today without a day). A Register cell
// and the Timesheet link here.
export default function AddTimeEntryPage({ searchParams }: PageProps<"/admin/time-entries/new">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <AddTimeEntry searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** The times the form starts from on the chosen day, for the Admin to change. */
const START_TIMES = { clockIn: "09:00", clockOut: "17:00" };

async function AddTimeEntry({
  searchParams,
}: Pick<PageProps<"/admin/time-entries/new">, "searchParams">) {
  await connection();
  await requireAdmin();
  const { employee: employeeId, day: dayAskedFor } = await searchParams;
  const { attendance, workplaceTimeZone } = getServer();
  const employee =
    typeof employeeId === "string" ? await attendance.findEmployee(employeeId) : null;
  if (!employee) {
    notFound();
  }
  const day =
    typeof dayAskedFor === "string" && isWorkplaceDay(dayAskedFor)
      ? dayAskedFor
      : workplaceDay(new Date(), workplaceTimeZone);

  return (
    <>
      <nav aria-label="Back" className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        <Link href={`/admin?week=${day}`} className="underline-offset-4 hover:underline">
          ← Register for that week
        </Link>
        <Link
          href={`/admin/timesheet/${employee.id}?week=${day}`}
          className="underline-offset-4 hover:underline"
        >
          ← {employee.name}&apos;s Timesheet
        </Link>
      </nav>

      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold">Add a Time entry</h1>
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{employee.name}</span>
          {employee.deactivatedAt && <EmployeeStatus deactivated />}
          <span>{formatDay(day)}</span>
        </p>
        <p className="text-sm text-muted-foreground">
          For an Employee who didn&apos;t Clock in at all, such as one who forgot. Set the times
          they actually worked.
        </p>
      </div>

      <AddTimeEntryForm
        employeeId={employee.id}
        clockIn={`${day}T${START_TIMES.clockIn}`}
        clockOut={`${day}T${START_TIMES.clockOut}`}
      />
    </>
  );
}
