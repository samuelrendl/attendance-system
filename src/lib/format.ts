// How times and durations read on screen, shared by the Kiosk and the admin
// area. Formatting only: the Attendance module decides what the numbers are.

import { addDays, workplaceDay } from "@/attendance";

/** Minutes worked as hours and minutes, e.g. 465 → "7h 45m". */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours}h ${String(rest).padStart(2, "0")}m`;
}

/** A 24-hour clock time in the workplace time zone, e.g. "09:00". Never the browser's zone. */
export function formatTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(instant);
}

/** A workplace day (`YYYY-MM-DD`) as a column heading, e.g. "Mon 23 Nov". */
export function formatDay(day: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  })
    .format(calendarDate(day))
    .replace(",", "");
}

/** The week starting on this Monday (`YYYY-MM-DD`), e.g. "23–29 Nov 2026". */
export function formatWeek(monday: string): string {
  // Built by hand rather than with Intl's formatRange, whose spacing and month
  // abbreviations ("Sep" vs "Sept") differ between Node/ICU builds.
  const start = calendarParts(monday);
  const end = calendarParts(addDays(monday, 6));
  if (start.year !== end.year) {
    return `${start.day} ${start.month} ${start.year} – ${end.day} ${end.month} ${end.year}`;
  }
  if (start.month !== end.month) {
    return `${start.day} ${start.month} – ${end.day} ${end.month} ${end.year}`;
  }
  return `${start.day}–${end.day} ${end.month} ${end.year}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A workplace day ("YYYY-MM-DD") as its day number, short month and year. */
function calendarParts(day: string): { day: number; month: string; year: number } {
  const [year, month, date] = day.split("-").map(Number);
  return { day: date, month: MONTHS[month - 1], year };
}

/** A workplace day's date as midnight UTC, for formatting it as a calendar date with `timeZone: "UTC"`. */
function calendarDate(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/**
 * When something ends (e.g. a PIN lockout), as a 24-hour time rounded up to
 * the minute: one ending at 09:05:40 reads "09:06", so it is never still
 * going at the time shown.
 */
export function formatEndTime(instant: Date, timeZone: string): string {
  return formatTime(new Date(Math.ceil(instant.getTime() / 60_000) * 60_000), timeZone);
}

/** A day and time in the workplace time zone, e.g. "Mon 23 Nov, 17:30". */
export function formatDateTime(instant: Date, timeZone: string): string {
  return `${formatDay(workplaceDay(instant, timeZone))}, ${formatTime(instant, timeZone)}`;
}

/**
 * An instant as a `datetime-local` input's value in the workplace time zone,
 * e.g. "2026-11-23T17:30" (seconds left off). Read it back with
 * `workplaceDateTime` from the Attendance module.
 */
export function formatDateTimeInput(instant: Date, timeZone: string): string {
  return `${workplaceDay(instant, timeZone)}T${formatTime(instant, timeZone)}`;
}

