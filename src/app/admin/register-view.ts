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
  /** The reason of its latest Correction, for the Corrected marker; null if never Corrected. */
  correctionReason: string | null;
};

/** One Register cell, ready to show. */
export type CellView = {
  /** What the cell is, e.g. "Ada, Mon 23 Nov". */
  label: string;
  /** "09:00" to "17:30", "now" or "?"; null on a day without Time entries. */
  span: { from: string; to: string; end: "clock-out" | "now" | "unknown" } | null;
  hours: string;
  entryCount: number;
  severalEntries: boolean;
  hasMissedClockOut: boolean;
  /** The reasons of the day's Corrected Time entries, for the cell's marker; empty if none. */
  correctionReasons: string[];
  entries: TimeEntryView[];
};

export function cellView(cell: RegisterCell, employeeName: string, timeZone: string): CellView {
  return {
    label: `${employeeName}, ${formatDay(cell.day)}`,
    span: cell.span && {
      from: formatTime(cell.span.from, timeZone),
      ...(cell.span.to === "now"
        ? { to: "now", end: "now" as const }
        : cell.span.to === "unknown"
          ? { to: "?", end: "unknown" as const }
          : { to: formatTime(cell.span.to, timeZone), end: "clock-out" as const }),
    },
    hours: formatDuration(cell.minutes),
    entryCount: cell.entries.length,
    severalEntries: cell.severalEntries,
    hasMissedClockOut: cell.hasMissedClockOut,
    correctionReasons: cell.entries.flatMap((entry) =>
      entry.correction ? [entry.correction.reason] : [],
    ),
    entries: cell.entries.map((entry) => ({
      id: entry.id,
      clockIn: formatTime(entry.clockIn, timeZone),
      clockOut: entry.clockOut && formatTime(entry.clockOut, timeZone),
      state: entry.state,
      duration: formatDuration(entry.minutes),
      correctionReason: entry.correction?.reason ?? null,
    })),
  };
}
