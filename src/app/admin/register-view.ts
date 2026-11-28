import type { EntryState, RegisterCell } from "@/attendance";
import { formatDay, formatDuration, formatTime } from "@/lib/format";

// The Register as it reads on screen: the Attendance module's numbers turned
// into text in the workplace time zone, on the server, so the browser's time
// zone is never used. Plain strings, so they can go to Client Components.

/** A Time entry in a cell's detail. */
export type TimeEntryView = {
  id: string;
  clockIn: string;
  /** "17:30", or null while the Time entry is open (see `state`). */
  clockOut: string | null;
  state: EntryState;
  duration: string;
  /** Voided: listed, but it counts for nothing and can't be corrected again. */
  voided: boolean;
  /**
   * The reason of its latest Correction, for the Corrected marker (or, once
   * Voided, the Voided marker); null if never Corrected.
   */
  correctionReason: string | null;
};

/** One Register cell, ready to show. */
export type CellView = {
  /** What the cell is, e.g. "Ada, Mon 23 Nov". */
  label: string;
  /** "09:00" to "17:30", "now" or "?"; null on a day without Time entries (or only Voided ones). */
  span: { from: string; to: string; end: "clock-out" | "now" | "unknown" } | null;
  hours: string;
  entryCount: number;
  severalEntries: boolean;
  hasMissedClockOut: boolean;
  /** One of the day's Time entries that count has been Corrected: the cell shows the Corrected marker. */
  hasCorrectedEntry: boolean;
  /** The reasons of those Corrected Time entries' latest Corrections, for the marker's title. */
  correctionReasons: string[];
  /** Every Time entry of the day, Voided ones included. */
  entries: TimeEntryView[];
  /** Where the Admin adds a Time entry for this Employee and day. */
  addTimeEntryHref: string;
};

export function cellView(
  cell: RegisterCell,
  employee: { id: string; name: string },
  timeZone: string,
): CellView {
  return {
    label: `${employee.name}, ${formatDay(cell.day)}`,
    span: cell.span && {
      from: formatTime(cell.span.from, timeZone),
      ...(cell.span.to === "now"
        ? { to: "now", end: "now" as const }
        : cell.span.to === "unknown"
          ? { to: "?", end: "unknown" as const }
          : { to: formatTime(cell.span.to, timeZone), end: "clock-out" as const }),
    },
    hours: formatDuration(cell.minutes),
    entryCount: cell.entryCount,
    severalEntries: cell.severalEntries,
    hasMissedClockOut: cell.hasMissedClockOut,
    hasCorrectedEntry: cell.hasCorrectedEntry,
    // A Voided Time entry's latest Correction is its void, which has its own marker.
    correctionReasons: cell.entries.flatMap((entry) =>
      entry.correction && entry.state !== "voided" ? [entry.correction.reason] : [],
    ),
    entries: cell.entries.map((entry) => ({
      id: entry.id,
      clockIn: formatTime(entry.clockIn, timeZone),
      clockOut: entry.clockOut && formatTime(entry.clockOut, timeZone),
      state: entry.state,
      duration: formatDuration(entry.minutes),
      voided: entry.voided,
      correctionReason: entry.correction?.reason ?? null,
    })),
    addTimeEntryHref: addTimeEntryHref(employee.id, cell.day),
  };
}

/** The page where the Admin adds a Time entry for an Employee, starting on a workplace day. */
export function addTimeEntryHref(employeeId: string, day: string): string {
  return `/admin/time-entries/new?${new URLSearchParams({ employee: employeeId, day })}`;
}
