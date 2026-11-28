import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import type { Employee } from "@/attendance";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";
import { formatEndTime } from "@/lib/format";
import { AddEmployeeForm, ClearLockoutForm } from "./employee-forms";
import { EmployeeStatus } from "./employee-status";

export const metadata: Metadata = {
  title: "Employees · Attendance",
};

export default function EmployeesPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-6">
      <h1 className="font-heading text-2xl font-semibold">Employees</h1>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Employees />
      </Suspense>
    </main>
  );
}

async function Employees() {
  await connection();
  await requireAdmin();
  const { attendance, workplaceTimeZone } = getServer();
  const [employees, lockouts] = await Promise.all([
    attendance.listEmployees(),
    attendance.listLockouts(new Date()),
  ]);
  const lockedOutUntil = new Map(
    lockouts.map(({ employeeId, until }) => [employeeId, formatEndTime(until, workplaceTimeZone)]),
  );

  return (
    <>
      <section aria-labelledby="add-employee" className="flex flex-col gap-4">
        <h2 id="add-employee" className="font-heading text-lg font-medium">
          Add an Employee
        </h2>
        <AddEmployeeForm />
      </section>

      <section aria-labelledby="all-employees" className="flex flex-col gap-4">
        <h2 id="all-employees" className="font-heading text-lg font-medium">
          All Employees
        </h2>
        {employees.length === 0 ? (
          <p className="text-muted-foreground">No Employees yet.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {employees.map((employee) => (
              <EmployeeRow
                key={employee.id}
                employee={employee}
                lockedOutUntil={lockedOutUntil.get(employee.id) ?? null}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** One Employee in the list, with their lockout when the Kiosk is refusing them. */
function EmployeeRow({
  employee,
  lockedOutUntil,
}: {
  employee: Employee;
  /** When their PIN lockout ends, e.g. "09:05"; null when not locked out. */
  lockedOutUntil: string | null;
}) {
  return (
    <li>
      <Link
        href={`/admin/employees/${employee.id}`}
        className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
      >
        <span
          className={
            employee.deactivatedAt ? "font-medium text-muted-foreground" : "font-medium"
          }
        >
          {employee.name}
        </span>
        <EmployeeStatus deactivated={employee.deactivatedAt !== null} />
      </Link>
      {lockedOutUntil && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3">
          <p className="text-sm text-destructive">
            Locked out after too many wrong PINs, until{" "}
            <span className="tabular-nums">{lockedOutUntil}</span>
          </p>
          <ClearLockoutForm employeeId={employee.id} name={employee.name} />
        </div>
      )}
    </li>
  );
}
