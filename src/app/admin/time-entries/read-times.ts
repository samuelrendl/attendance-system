import { workplaceDateTime } from "@/attendance";

type TimeField = "clockIn" | "clockOut";

/** What `readTimes` reads each time given as: a `Date`, or possibly none for one that may be left out. */
type ReadTimes<T> = { [K in keyof T]: undefined extends T[K] ? Date | undefined : Date };

/**
 * Reads a Correction form's Clock in and Clock out, `datetime-local` values
 * in the workplace time zone (e.g. "2026-11-23T17:30"). A time given as
 * `undefined` is left out. Either every time given is a date and time, or
 * the errors say which aren't.
 */
export function readTimes<T extends Partial<Record<TimeField, string | undefined>>>(
  times: T,
  timeZone: string,
): { ok: true; times: ReadTimes<T> } | { ok: false; errors: Partial<Record<TimeField, string>> } {
  const read: Partial<Record<TimeField, Date>> = {};
  const errors: Partial<Record<TimeField, string>> = {};
  for (const name of ["clockIn", "clockOut"] as const) {
    const value = times[name];
    if (value === undefined) {
      continue;
    }
    const instant = workplaceDateTime(value, timeZone);
    if (instant) {
      read[name] = instant;
    } else {
      errors[name] = "Enter a date and time.";
    }
  }
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, times: read as ReadTimes<T> };
}
