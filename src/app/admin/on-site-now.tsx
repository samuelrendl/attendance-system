import { connection } from "next/server";
import { formatTime } from "@/lib/format";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";

/** Every Employee On site now, with their Clock in time: the fire roll-call. Render it inside `<Suspense>`. */
export async function OnSiteNow() {
  await connection();
  await requireAdmin();
  const { attendance, workplaceTimeZone } = getServer();
  const onSite = await attendance.onSiteNow(new Date());

  if (onSite.length === 0) {
    return <p className="text-muted-foreground">Nobody is on site.</p>;
  }

  return (
    <ul aria-label="On site now" className="divide-y rounded-lg border">
      {onSite.map((employee) => (
        <li
          key={employee.employeeId}
          className="flex items-center justify-between px-4 py-3"
        >
          <span className="font-medium">{employee.name}</span>
          <span className="text-muted-foreground tabular-nums">
            Clocked in {formatTime(employee.clockIn, workplaceTimeZone)}
          </span>
        </li>
      ))}
    </ul>
  );
}
