import { cn } from "cn";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { isWorkplaceDay } from "@/attendance";
import { AutoRefresh } from "@/components/auto-refresh";
import { buttonVariants } from "@/components/ui/button";
import { formatDay, formatDuration, formatWeek } from "@/lib/format";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";
import { EmployeeStatus } from "./employees/employee-status";
import { OnSiteNow } from "./on-site-now";
import { RegisterCell } from "./register-cell";
import { cellView } from "./register-view";

export const metadata: Metadata = {
  title: "Register · Attendance",
};

/** How often the page re-renders, so an On site Employee's hours and On site now stay current. */
const REFRESH_EVERY_MS = 30_000;

// The Admin's landing page: the Register for a week (`?week=YYYY-MM-DD`, any
// day of it; the current week without one), then who is On site now.
export default function RegisterPage({ searchParams }: PageProps<"/admin">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 p-6">
      <AutoRefresh everyMs={REFRESH_EVERY_MS} />
      <section aria-labelledby="register" className="flex flex-col gap-4">
        <h1 id="register" className="font-heading text-2xl font-semibold">
          Register
        </h1>
        <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
          <Register searchParams={searchParams} />
        </Suspense>
      </section>
      <section aria-labelledby="on-site-now" className="flex flex-col gap-4">
        <h2 id="on-site-now" className="font-heading text-lg font-medium">
          On site now
        </h2>
        <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
          <OnSiteNow />
        </Suspense>
      </section>
    </main>
  );
}

async function Register({ searchParams }: Pick<PageProps<"/admin">, "searchParams">) {
  await connection();
  await requireAdmin();
  const { week } = await searchParams;
  const { attendance, workplaceTimeZone } = getServer();
  const register = await attendance.register({
    week: typeof week === "string" && isWorkplaceDay(week) ? week : undefined,
    now: new Date(),
  });
  const { days, previous, next } = register.week;
  const isThisWeek = days.includes(register.today);

  return (
    <>
      <nav aria-label="Weeks" className="flex flex-wrap items-center gap-2">
        <p className="mr-auto font-medium tabular-nums">{formatWeek(days[0])}</p>
        <Link
          href={`/admin?week=${previous}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Previous week
        </Link>
        {!isThisWeek && (
          <Link href="/admin" className={buttonVariants({ variant: "outline", size: "sm" })}>
            This week
          </Link>
        )}
        <Link
          href={`/admin?week=${next}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Next week
        </Link>
      </nav>

      {register.rows.length === 0 ? (
        <p className="text-muted-foreground">No Employees yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Register for {formatWeek(days[0])}</caption>
            <thead className="border-b bg-muted/40 text-left">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Employee
                </th>
                {days.map((day) => (
                  <th
                    key={day}
                    scope="col"
                    aria-current={day === register.today ? "date" : undefined}
                    className={cn(
                      "px-2 py-2 font-medium whitespace-nowrap",
                      day === register.today && "bg-muted",
                    )}
                  >
                    {formatDay(day)}
                  </th>
                ))}
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {register.rows.map((row) => (
                <tr key={row.employee.id}>
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={cn(row.employee.deactivated && "text-muted-foreground")}>
                        {row.employee.name}
                      </span>
                      {row.employee.deactivated && <EmployeeStatus deactivated />}
                    </span>
                  </th>
                  {row.cells.map((cell) => (
                    <td
                      key={cell.day}
                      className={cn("p-1 align-top", cell.day === register.today && "bg-muted/40")}
                    >
                      <RegisterCell cell={cellView(cell, row.employee.name, workplaceTimeZone)} />
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right font-medium tabular-nums whitespace-nowrap">
                    {formatDuration(row.totalMinutes)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
