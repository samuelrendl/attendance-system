import { cn } from "cn";
import type { TimeEntryView } from "./register-view";

/**
 * A Time entry in the list. With a `day` (e.g. "Mon 23 Nov"), the row starts
 * with the day it belongs to, for a list that spans a week (the Timesheet).
 */
export type TimeEntryListItem = TimeEntryView & { day?: string };

/**
 * Time entries, each with its Clock in, Clock out and duration: a day's in
 * a Register cell, a week's (with their days) on the Timesheet.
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
      <span className={cn(entry.day && "mr-auto")}>
        <span className="sr-only">Clock in </span>
        {entry.clockIn}
        {" – "}
        <ClockOut entry={entry} />
      </span>
      <span className="text-muted-foreground">
        <span className="sr-only">Duration </span>
        {entry.duration}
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
