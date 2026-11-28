/**
 * The time rules every part of the Attendance module shares: when an open
 * Time entry becomes a Missed clock-out, which workplace day a Time entry
 * belongs to, and how many minutes were worked. The Kiosk tap, On site now,
 * the Register and the Timesheet all use these, so they always agree.
 *
 * All of them are pure: they take `now` and the workplace time zone as
 * arguments and never read the clock.
 */

/** The parts of a Time entry the time rules look at. Leave out `voidedAt` for one known not to be Voided. */
export type TimedEntry = { clockIn: Date; clockOut: Date | null; voidedAt?: Date | null };

/**
 * A Voided Time entry is `voided`, open or not, and counts for nothing.
 * Otherwise a Time entry is `completed` once it has a Clock out, and an open
 * one is `on-site` until it has been open more than 16 hours, then it is a
 * `missed-clock-out`.
 */
export type EntryState = "completed" | "on-site" | "missed-clock-out" | "voided";

/** An open Time entry becomes a Missed clock-out once it has been open more than this many hours. */
export const MISSED_CLOCK_OUT_AFTER_HOURS = 16;

const MISSED_CLOCK_OUT_AFTER_MS = MISSED_CLOCK_OUT_AFTER_HOURS * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * The earliest Clock in an open Time entry can have and still be On site at
 * `now`. An open entry that clocked in before this is a Missed clock-out.
 * For database queries: `clockOut is null and clockIn >= onSiteSince(now)`.
 */
export function onSiteSince(now: Date): Date {
  return new Date(now.getTime() - MISSED_CLOCK_OUT_AFTER_MS);
}

/** Whether a Time entry is Voided, completed, On site or a Missed clock-out at `now`. */
export function entryState(entry: TimedEntry, now: Date): EntryState {
  if (entry.voidedAt) {
    return "voided";
  }
  if (entry.clockOut) {
    return "completed";
  }
  return entry.clockIn < onSiteSince(now) ? "missed-clock-out" : "on-site";
}

/**
 * The whole minutes a Time entry counts for at `now`: its duration once
 * completed, the time since its Clock in while On site, and nothing for a
 * Missed clock-out or a Voided one. It is cut down to whole minutes (no rounding up).
 */
export function entryMinutes(entry: TimedEntry, now: Date): number {
  return minutesWorked([entry], now);
}

/**
 * The whole minutes worked across these Time entries at `now`: their exact
 * durations (see `entryMinutes`) added up, then cut down to whole minutes
 * once, so two entries of 29m 40s make 59 minutes. Gaps between them don't count.
 */
export function minutesWorked(entries: readonly TimedEntry[], now: Date): number {
  const totalMs = entries.reduce((total, entry) => total + durationMs(entry, now), 0);
  return Math.floor(totalMs / MINUTE_MS);
}

/**
 * A calendar day in the workplace time zone, as `YYYY-MM-DD`
 * (e.g. "2026-11-23"). Strings in this form sort and compare by date.
 */
export type WorkplaceDay = string;

/** The workplace day an instant falls on. A Time entry belongs to the workplace day of its Clock in. */
export function workplaceDay(instant: Date, timeZone: string): WorkplaceDay {
  const { year, month, day } = zonedParts(instant, timeZone);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** The workplace day a Time entry belongs to: the day of its Clock in, even if it ends after midnight. */
export function entryDay(entry: TimedEntry, timeZone: string): WorkplaceDay {
  return workplaceDay(entry.clockIn, timeZone);
}

/** The minutes worked at `now` in the Time entries that belong to `day`. */
export function minutesWorkedOn(
  day: WorkplaceDay,
  entries: readonly TimedEntry[],
  timeZone: string,
  now: Date,
): number {
  return minutesWorked(
    entries.filter((entry) => entryDay(entry, timeZone) === day),
    now,
  );
}

/** The day `days` calendar days after `day` (or before, if negative). */
export function addDays(day: WorkplaceDay, days: number): WorkplaceDay {
  const [year, month, date] = parseDay(day);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** Whether a value is a real calendar date written as `YYYY-MM-DD`, e.g. a week asked for in a URL. */
export function isWorkplaceDay(value: string): value is WorkplaceDay {
  const match = DAY_PATTERN.exec(value);
  if (!match) {
    return false;
  }
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const asUtc = new Date(Date.UTC(year, month - 1, date));
  return asUtc.getUTCMonth() === month - 1 && asUtc.getUTCDate() === date;
}

/**
 * The Monday that starts the week a day belongs to. Weeks run Monday to
 * Sunday in the workplace time zone, so a week runs from the start of its
 * Monday to the start of the next Monday (see `startOfWorkplaceDay`).
 */
export function weekStart(day: WorkplaceDay): WorkplaceDay {
  const [year, month, date] = parseDay(day);
  const daysSinceMonday = (new Date(Date.UTC(year, month - 1, date)).getUTCDay() + 6) % 7;
  return addDays(day, -daysSinceMonday);
}

/** Whether two days are in the same week (Monday to Sunday), e.g. whether today is in the week shown. */
export function sameWeek(a: WorkplaceDay, b: WorkplaceDay): boolean {
  return weekStart(a) === weekStart(b);
}

/** The seven days, Monday to Sunday, of the week a day belongs to. */
export function weekDays(day: WorkplaceDay): WorkplaceDay[] {
  const monday = weekStart(day);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/**
 * The first instant of a workplace day: midnight in the workplace time zone,
 * whatever its UTC offset that day. A day runs from its start to the next
 * day's start, so it can be 23 or 25 hours long around daylight-saving
 * changes. For database queries: `clockIn >= start(day) and clockIn < start(addDays(day, 1))`.
 */
export function startOfWorkplaceDay(day: WorkplaceDay, timeZone: string): Date {
  const [year, month, date] = parseDay(day);
  const midnightAsUtc = Date.UTC(year, month - 1, date);
  // Guess with the offset at UTC midnight, then correct once with the offset
  // at the guess, which is right unless the offset changes in between.
  let start = midnightAsUtc - offsetAt(midnightAsUtc, timeZone);
  start = midnightAsUtc - offsetAt(start, timeZone);
  // If midnight doesn't exist that day (a clock change at 00:00), the day
  // starts at the first instant that falls on it.
  while (workplaceDay(new Date(start), timeZone) < day) {
    start += MINUTE_MS;
  }
  return new Date(start);
}

/**
 * The instant a wall-clock date and time in the workplace time zone names,
 * written `YYYY-MM-DDTHH:MM` (as a `datetime-local` input gives it), or null
 * if the value isn't one. A time skipped when the clocks go forward reads as
 * the same time an hour later.
 */
export function workplaceDateTime(value: string, timeZone: string): Date | null {
  const match = DATE_TIME_PATTERN.exec(value);
  if (!match || !isWorkplaceDay(match[1])) {
    return null;
  }
  const [hour, minute] = [Number(match[2]), Number(match[3])];
  if (hour > 23 || minute > 59) {
    return null;
  }
  const [year, month, date] = parseDay(match[1]);
  const wallClockAsUtc = Date.UTC(year, month - 1, date, hour, minute);
  // As in startOfWorkplaceDay: guess with the offset at the wall-clock time
  // read as UTC, then correct once with the offset at the guess.
  const guess = wallClockAsUtc - offsetAt(wallClockAsUtc, timeZone);
  return new Date(wallClockAsUtc - offsetAt(guess, timeZone));
}

const DATE_TIME_PATTERN = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/;

/**
 * The times the Admin's form starts from when adding a Time entry on `day`:
 * 09:00–17:00, except today, when it ends at `now` (to the minute) so the
 * suggestion is never refused as in the future. Before 09:00 it starts an hour
 * earlier, but never before the day starts, so the Time entry stays on `day`.
 */
export function suggestedTimes(
  day: WorkplaceDay,
  now: Date,
  timeZone: string,
): { clockIn: Date; clockOut: Date } {
  const usualClockIn = workplaceDateTime(`${day}T09:00`, timeZone)!;
  if (day !== workplaceDay(now, timeZone)) {
    return { clockIn: usualClockIn, clockOut: workplaceDateTime(`${day}T17:00`, timeZone)! };
  }
  const clockOut = new Date(Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS);
  if (usualClockIn < clockOut) {
    return { clockIn: usualClockIn, clockOut };
  }
  const anHourBefore = clockOut.getTime() - 60 * MINUTE_MS;
  const dayStart = startOfWorkplaceDay(day, timeZone).getTime();
  return { clockIn: new Date(Math.max(anHourBefore, dayStart)), clockOut };
}

/** The exact time a Time entry counts for at `now`, in milliseconds (see `entryMinutes`). */
function durationMs(entry: TimedEntry, now: Date): number {
  switch (entryState(entry, now)) {
    case "completed":
      return elapsedMs(entry.clockIn, entry.clockOut!);
    case "on-site":
      return elapsedMs(entry.clockIn, now);
    case "missed-clock-out":
    case "voided":
      return 0;
  }
}

function elapsedMs(from: Date, to: Date): number {
  return Math.max(0, to.getTime() - from.getTime());
}

/** How far the time zone's wall clock is ahead of UTC at this instant, in milliseconds. */
function offsetAt(epochMs: number, timeZone: string): number {
  const { year, month, day, hour, minute, second } = zonedParts(new Date(epochMs), timeZone);
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  return wallClockAsUtc - Math.floor(epochMs / 1000) * 1000;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function zonedParts(instant: Date, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(timeZone, formatter);
  }
  const parts = Object.fromEntries(
    formatter.formatToParts(instant).map((part) => [part.type, Number(part.value)]),
  );
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDay(day: WorkplaceDay): [number, number, number] {
  const match = DAY_PATTERN.exec(day);
  if (!match) {
    throw new Error(`Not a workplace day (YYYY-MM-DD): "${day}"`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}
