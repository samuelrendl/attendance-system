import type { TimeEntryView } from "./register-view";

/** A day's Time entries, each with its Clock in, Clock out and duration. */
export function TimeEntryList({ entries }: { entries: TimeEntryView[] }) {
  return (
    <ul aria-label="Time entries" className="divide-y rounded-md border">
      {entries.map((entry) => (
        <TimeEntryItem key={entry.id} entry={entry} />
      ))}
    </ul>
  );
}

function TimeEntryItem({ entry }: { entry: TimeEntryView }) {
  return (
    <li className="flex items-center justify-between gap-3 px-2.5 py-2 tabular-nums">
      <span>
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
