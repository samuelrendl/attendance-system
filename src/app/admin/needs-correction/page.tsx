import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { MISSED_CLOCK_OUT_AFTER_HOURS } from "@/attendance";
import { buttonVariants } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";

export const metadata: Metadata = {
  title: "Needs correction · Attendance",
};

// Every Missed clock-out, oldest first, each linking to its Correction dialog.
export default function NeedsCorrectionPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold">Needs correction</h1>
        <p className="text-sm text-muted-foreground">
          Missed clock-outs: Time entries left open more than {MISSED_CLOCK_OUT_AFTER_HOURS} hours. Set
          a Clock out to close one.
        </p>
      </div>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <MissedClockOuts />
      </Suspense>
    </main>
  );
}

async function MissedClockOuts() {
  await connection();
  await requireAdmin();
  const { attendance, workplaceTimeZone } = getServer();
  const missed = await attendance.needsCorrection(new Date());

  if (missed.length === 0) {
    return <p className="text-muted-foreground">Nothing needs a Correction.</p>;
  }

  return (
    <ul aria-label="Missed clock-outs" className="divide-y rounded-lg border">
      {missed.map((entry) => {
        const clockIn = formatDateTime(entry.clockIn, workplaceTimeZone);
        return (
          <li key={entry.timeEntryId} className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="flex flex-col">
              <span className="font-medium">{entry.employee.name}</span>
              <span className="text-sm text-muted-foreground tabular-nums">Clocked in {clockIn}</span>
            </span>
            <Link
              href={`/admin/time-entries/${entry.timeEntryId}`}
              aria-label={`Correct ${entry.employee.name}'s Missed clock-out from ${clockIn}`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Correct
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
