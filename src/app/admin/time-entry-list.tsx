import { cn } from "cn";
import Link from "next/link";
import type { EntryState } from "@/attendance";
import { buttonVariants } from "@/components/ui/button";
import { CorrectedMarker, VoidedMarker } from "./corrected-marker";
import type { TimeEntryView } from "./register-view";

/**
 * A Time entry in the list. With a `day` (e.g. "Mon 23 Nov"), the row starts
 * with the day it belongs to, for a list that spans a week (the Timesheet).
 */
export type TimeEntryListItem = TimeEntryView & { day?: string };

/**
 * Time entries, each with its Clock in, Clock out and duration, a marker
 * with the reason if it was Corrected, and buttons to correct or void it: a
 * day's in a Register cell, a week's (with their days) on the Timesheet. A
 * Voided Time entry is listed, marked, with only a link to its history.
 */
export function TimeEntryList({ entries }: { entries: TimeEntryListItem[] }) {
  return (
    <ul aria-label="Time entries" className="divide-y rounded-md border">
      {entries.map((entry) => (
        <TimeEntryItem key={entry.id} entry={entry} />
      ))}
    </ul>
  );
}

function TimeEntryItem({ entry }: { entry: TimeEntryListItem }) {
  const href = `/admin/time-entries/${entry.id}`;
  const from = `from ${entry.day ? `${entry.day}, ` : ""}${entry.clockIn}`;
  return (
    <li className="flex items-center justify-between gap-3 px-2.5 py-2 tabular-nums">
      {entry.day && (
        <span className={cn("w-24 shrink-0 font-medium", entry.voided && "text-muted-foreground")}>
          {entry.day}
          <span className="sr-only">, </span>
        </span>
      )}
      <span className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", entry.day && "mr-auto")}>
        <span className={cn("whitespace-nowrap", entry.voided && "text-muted-foreground line-through")}>
          <span className="sr-only">Clock in </span>
          {entry.clockIn}
          {" – "}
          <ClockOut entry={entry} />
        </span>
        {entry.voided ? (
          <VoidedMarker reason={entry.correctionReason ?? ""} />
        ) : (
          entry.correctionReason !== null && <CorrectedMarker reasons={[entry.correctionReason]} />
        )}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="whitespace-nowrap text-muted-foreground">
          <span className="sr-only">Duration </span>
          {entry.duration}
        </span>
        {entry.voided ? (
          <Link
            href={href}
            aria-label={`Correction history of the Voided Time entry ${from}`}
            className={buttonVariants({ variant: "outline", size: "xs" })}
          >
            History
          </Link>
        ) : (
          <>
            <Link
              href={href}
              aria-label={`Correct the Time entry ${from}`}
              className={buttonVariants({ variant: "outline", size: "xs" })}
            >
              Correct
            </Link>
            <Link
              href={`${href}#void`}
              aria-label={`Void the Time entry ${from}`}
              className={buttonVariants({ variant: "outline", size: "xs" })}
            >
              Void
            </Link>
          </>
        )}
      </span>
    </li>
  );
}

function ClockOut({ entry }: { entry: TimeEntryView }) {
  if (entry.clockOut) {
    return (
      <>
        <span className="sr-only">Clock out </span>
        {entry.clockOut}
      </>
    );
  }
  return <OpenClockOut state={entry.state} />;
}

/** What shows in place of an open Time entry's Clock out, by its state. */
export function OpenClockOut({ state }: { state: EntryState }) {
  switch (state) {
    case "on-site":
      return <span className="font-medium">On site</span>;
    case "missed-clock-out":
      return <span className="font-medium text-destructive">Missed clock-out</span>;
    case "voided":
    case "completed":
      return <span>no Clock out</span>;
  }
}
