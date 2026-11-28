import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { entryDay, workplaceDay, type Correction, type TimeEntryState } from "@/attendance";
import { formatDateTime, formatDateTimeInput, formatDay, formatDuration, formatTime } from "@/lib/format";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";
import { CorrectedMarker, VoidedMarker } from "../../corrected-marker";
import { addTimeEntryHref } from "../../register-view";
import { CorrectionForm } from "./correction-form";
import { VoidForm } from "./void-form";

export const metadata: Metadata = {
  title: "Correct a Time entry · Attendance",
};

// The Correction dialog for one Time entry: what it is now, the forms to
// change its times or void it, and its Correction history. The Register's
// cell detail, the Timesheet and Needs correction link here (`#void` for
// the void form).
export default function TimeEntryPage({ params }: PageProps<"/admin/time-entries/[timeEntryId]">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <TimeEntry params={params} />
      </Suspense>
    </main>
  );
}

async function TimeEntry({
  params,
}: {
  params: PageProps<"/admin/time-entries/[timeEntryId]">["params"];
}) {
  await connection();
  await requireAdmin();
  const { timeEntryId } = await params;
  const { attendance, workplaceTimeZone: timeZone } = getServer();
  const detail = await attendance.correctionHistory({ timeEntryId, now: new Date() });
  if (!detail) {
    notFound();
  }
  const { timeEntry: entry, corrections } = detail;
  const day = entryDay(entry, timeZone);
  const latest = corrections.at(-1);

  return (
    <>
      <nav aria-label="Back" className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        <Link href={`/admin?week=${day}`} className="underline-offset-4 hover:underline">
          ← Register for that week
        </Link>
        <Link
          href={`/admin/timesheet/${entry.employee.id}?week=${day}`}
          className="underline-offset-4 hover:underline"
        >
          ← {entry.employee.name}&apos;s Timesheet
        </Link>
        <Link
          href={addTimeEntryHref(entry.employee.id, day)}
          className="underline-offset-4 hover:underline"
        >
          Add a Time entry for {entry.employee.name} that day
        </Link>
      </nav>

      <div className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold">Correct a Time entry</h1>
        <p className="flex flex-wrap items-center gap-2 tabular-nums">
          <span className="font-medium">{entry.employee.name}</span>
          <span>{formatDay(day)}</span>
          <span className={entry.voided ? "text-muted-foreground line-through" : undefined}>
            {formatTime(entry.clockIn, timeZone)} –{" "}
            {entry.clockOut ? (
              timeOnDay(entry.clockOut, day, timeZone)
            ) : entry.voided ? (
              "no Clock out"
            ) : entry.state === "on-site" ? (
              <span className="font-medium">On site</span>
            ) : (
              <span className="font-medium text-destructive">Missed clock-out</span>
            )}
          </span>
          <span className="text-muted-foreground">{formatDuration(entry.minutes)}</span>
          {latest &&
            (entry.voided ? (
              <VoidedMarker reason={latest.reason} />
            ) : (
              <CorrectedMarker reasons={[latest.reason]} />
            ))}
        </p>
      </div>

      {entry.voided ? (
        <p className="text-muted-foreground">
          This Time entry is Voided: it no longer counts, and it can&apos;t be corrected again.
        </p>
      ) : (
        <>
          <section aria-labelledby="correct" className="flex flex-col gap-4">
            <h2 id="correct" className="font-heading text-lg font-medium">
              Change the times
            </h2>
            <CorrectionForm
              timeEntryId={entry.id}
              clockIn={formatDateTimeInput(entry.clockIn, timeZone)}
              clockOut={entry.clockOut ? formatDateTimeInput(entry.clockOut, timeZone) : ""}
            />
          </section>

          <section id="void" aria-labelledby="void-heading" className="flex scroll-mt-6 flex-col gap-4">
            <h2 id="void-heading" className="font-heading text-lg font-medium">
              Void the Time entry
            </h2>
            <p className="text-sm text-muted-foreground">
              For a Time entry that should never have existed, such as a Clock in on the wrong name.
            </p>
            <VoidForm timeEntryId={entry.id} />
          </section>
        </>
      )}

      <section aria-labelledby="history" className="flex flex-col gap-4">
        <h2 id="history" className="font-heading text-lg font-medium">
          Correction history
        </h2>
        {corrections.length === 0 ? (
          <p className="text-muted-foreground">Not corrected yet.</p>
        ) : (
          <ol aria-labelledby="history" className="divide-y rounded-lg border">
            {corrections.map((correction) => (
              <CorrectionItem key={correction.id} correction={correction} day={day} timeZone={timeZone} />
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

const KIND_LABELS: Record<Correction["kind"], string> = {
  change: "Times changed",
  add: "Added",
  void: "Voided",
};

function CorrectionItem({
  correction,
  day,
  timeZone,
}: {
  correction: Correction;
  day: string;
  timeZone: string;
}) {
  return (
    <li className="flex flex-col gap-1 px-4 py-3 text-sm">
      <p className="flex flex-wrap justify-between gap-2">
        <span className="font-medium">{KIND_LABELS[correction.kind]}</span>
        <span className="text-muted-foreground tabular-nums">
          {formatDateTime(correction.madeAt, timeZone)} by {correction.admin.email}
        </span>
      </p>
      <p className="tabular-nums">
        <span className="text-muted-foreground">Before </span>
        {correction.before ? times(correction.before, day, timeZone) : "none"}
        <span className="text-muted-foreground"> · After </span>
        {times(correction.after, day, timeZone)}
      </p>
      <p>
        <span className="text-muted-foreground">Reason </span>
        {correction.reason}
      </p>
    </li>
  );
}

/** "09:00–17:30", "09:00–open", with the day when it isn't the Time entry's own day. */
function times(state: TimeEntryState, day: string, timeZone: string): string {
  const span = `${timeOnDay(state.clockIn, day, timeZone)}–${
    state.clockOut ? timeOnDay(state.clockOut, day, timeZone) : "open"
  }`;
  return state.voided ? `${span} (Voided)` : span;
}

/** "17:30" on the given workplace day, "Tue 24 Nov, 01:00" on any other. */
function timeOnDay(instant: Date, day: string, timeZone: string): string {
  return workplaceDay(instant, timeZone) === day
    ? formatTime(instant, timeZone)
    : formatDateTime(instant, timeZone);
}
