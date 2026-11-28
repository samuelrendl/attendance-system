import { cn } from "cn";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { CorrectedMarker } from "./corrected-marker";
import type { TimeEntryView } from "./register-view";

/**
 * A Time entry in the list. With a `day` (e.g. "Mon 23 Nov"), the row starts
 * with the day it belongs to, for a list that spans a week (the Timesheet).
 */
export type TimeEntryListItem = TimeEntryView & { day?: string };

/**
 * Time entries, each with its Clock in, Clock out and duration, a marker
 * with the reason if it was Corrected, and a button to correct it: a day's
 * in a Register cell, a week's (with their days) on the Timesheet.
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
  return (
    <li className="flex items-center justify-between gap-3 px-2.5 py-2 tabular-nums">
      {entry.day && (
        <span className="w-24 shrink-0 font-medium">
          {entry.day}
          <span className="sr-only">, </span>
        </span>
      )}
      <span className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", entry.day && "mr-auto")}>
        <span>
          <span className="sr-only">Clock in </span>
          {entry.clockIn}
          {" – "}
          <ClockOut entry={entry} />
        </span>
        {entry.correctionReason !== null && <CorrectedMarker reasons={[entry.correctionReason]} />}
      </span>
      <span className="flex items-center gap-2">
        <span className="text-muted-foreground">
          <span className="sr-only">Duration </span>
          {entry.duration}
        </span>
        <Link
          href={`/admin/time-entries/${entry.id}`}
          aria-label={`Correct the Time entry from ${entry.day ? `${entry.day}, ` : ""}${entry.clockIn}`}
          className={buttonVariants({ variant: "outline", size: "xs" })}
        >
          Correct
        </Link>
      </span>
    </li>
  );
}

function ClockOut({ entry }: { entry: TimeEntryView }) {
  switch (entry.state) {
    case "completed":
      return (
        <>
          <span className="sr-only">Clock out </span>
          {entry.clockOut}
        </>
      );
    case "on-site":
      return <span className="font-medium">On site</span>;
    case "missed-clock-out":
      return <span className="font-medium text-destructive">Missed clock-out</span>;
  }
}
