import { and, asc, gte, lt } from "drizzle-orm";
import { latestCorrections, type CorrectionMarker } from "./corrections";
import type { AttendanceDatabase } from "./index";
import { employee, timeEntry } from "./schema";
import {
  addDays,
  entryDay,
  entryMinutes,
  entryState,
  minutesWorked,
  startOfWorkplaceDay,
  weekDays,
  workplaceDay,
  type EntryState,
  type WorkplaceDay,
} from "./time-rules";

export type RegisterInput = {
  /** Any day of the week to show. Leave it out for the week containing `now`. */
  week?: WorkplaceDay;
  now: Date;
};

/** All Employees' Time entries for one week, one row per Employee and one cell per day. */
export type Register = {
  week: {
    /** Monday to Sunday, in the workplace time zone. */
    days: WorkplaceDay[];
    /** The Monday of the week before and after. */
    previous: WorkplaceDay;
    next: WorkplaceDay;
  };
  /** The workplace day `now` falls on (it may be outside this week). */
  today: WorkplaceDay;
  rows: RegisterRow[];
};

/**
 * One Employee's week: every active Employee has a row, and a Deactivated
 * Employee has one only in a week where they have a Time entry that isn't Voided.
 */
export type RegisterRow = {
  employee: { id: string; name: string; deactivated: boolean };
  /** Seven cells, Monday to Sunday. */
  cells: RegisterCell[];
  /**
   * The minutes worked in the week: the exact durations of its Time entries
   * that aren't Voided, added up and cut down to whole minutes once (see
   * `minutesWorked`), so it can be a minute or more above the sum of the cells.
   */
  totalMinutes: number;
};

/** One Employee's day in the Register. */
export type RegisterCell = {
  day: WorkplaceDay;
  /**
   * The day's Time entries, by Clock in, Voided ones included (marked
   * `voided`). A Time entry belongs to the day of its Clock in. Everything
   * else about the cell counts only the Time entries that aren't Voided.
   */
  entries: RegisterEntry[];
  /**
   * From the earliest Clock in to the latest Clock out, or null when there
   * are no Time entries that aren't Voided. When the day's last Time entry is still open, the
   * span ends `now` if the Employee is On site and `unknown` if it's a
   * Missed clock-out.
   */
  span: { from: Date; to: Date | "now" | "unknown" } | null;
  /**
   * The minutes actually worked: completed Time entries' durations, plus the
   * time since Clock in of an On site one. Gaps and Missed clock-outs count
   * nothing. The entries' exact durations, added up and cut down to whole
   * minutes once (see `minutesWorked`).
   */
  minutes: number;
  /** How many of the day's Time entries aren't Voided. */
  entryCount: number;
  /** More than one Time entry that day: the cell shows a marker. */
  severalEntries: boolean;
  /** One of the day's Time entries is a Missed clock-out. */
  hasMissedClockOut: boolean;
  /** One of the day's Time entries has been Corrected: the cell shows a marker. */
  hasCorrectedEntry: boolean;
};

/** A Time entry as the Register shows it in a cell's detail. */
export type RegisterEntry = {
  id: string;
  clockIn: Date;
  clockOut: Date | null;
  state: EntryState;
  /** The whole minutes it counts for at `now` (see `entryMinutes`); 0 once Voided. */
  minutes: number;
  /** Voided (its `state` is `voided`): it counts for nothing and can't be corrected again. */
  voided: boolean;
  /**
   * Its latest Correction, for the Corrected marker (for a Voided Time
   * entry, the void); null if it was never Corrected.
   */
  correction: CorrectionMarker | null;
};

/** The Register query of the Attendance module. */
export function registerQueries(db: AttendanceDatabase, timeZone: string) {
  return {
    /**
     * The Register for the week containing `week` (or `now`), with the hours
     * worked up to `now`.
     */
    async register(input: RegisterInput): Promise<Register> {
      const register = await everyEmployeesWeek(db, timeZone, input);
      return {
        ...register,
        rows: register.rows.filter(
          (row) => !row.employee.deactivated || row.cells.some((cell) => cell.entryCount > 0),
        ),
      };
    },
  };
}

/**
 * The Register's week with a row for every Employee, including Deactivated
 * ones without a Time entry that counts that week, which the Register leaves
 * out. The Timesheet reads its Employee's row from here, so it always agrees
 * with the Register and still shows a Deactivated Employee's week.
 */
export async function everyEmployeesWeek(
  db: AttendanceDatabase,
  timeZone: string,
  { week, now }: RegisterInput,
): Promise<Register> {
  const today = workplaceDay(now, timeZone);
  const days = weekDays(week ?? today);
  const from = startOfWorkplaceDay(days[0], timeZone);
  const until = startOfWorkplaceDay(addDays(days[0], 7), timeZone);

  const [employees, entries] = await Promise.all([
    db
      .select({ id: employee.id, name: employee.name, deactivatedAt: employee.deactivatedAt })
      .from(employee)
      .orderBy(asc(employee.name), asc(employee.id)),
    db
      .select({
        id: timeEntry.id,
        employeeId: timeEntry.employeeId,
        clockIn: timeEntry.clockIn,
        clockOut: timeEntry.clockOut,
        voidedAt: timeEntry.voidedAt,
      })
      .from(timeEntry)
      .where(and(gte(timeEntry.clockIn, from), lt(timeEntry.clockIn, until)))
      .orderBy(asc(timeEntry.clockIn), asc(timeEntry.id)),
  ]);

  const markers = await latestCorrections(
    db,
    entries.map((entry) => entry.id),
  );

  const rows = employees.map((e): RegisterRow => {
    const own = entries.filter((entry) => entry.employeeId === e.id);
    const cells = days.map((day) =>
      registerCell(
        day,
        own.filter((entry) => entryDay(entry, timeZone) === day),
        markers,
        now,
      ),
    );
    return {
      employee: { id: e.id, name: e.name, deactivated: e.deactivatedAt !== null },
      cells,
      totalMinutes: minutesWorked(own, now),
    };
  });

  return {
    week: { days, previous: addDays(days[0], -7), next: addDays(days[0], 7) },
    today,
    rows,
  };
}

/**
 * Summarises one Employee's Time entries for one day (given by Clock in,
 * earliest first). Voided ones are listed but count for nothing.
 */
function registerCell(
  day: WorkplaceDay,
  dayEntries: { id: string; clockIn: Date; clockOut: Date | null; voidedAt: Date | null }[],
  markers: Map<string, CorrectionMarker>,
  now: Date,
): RegisterCell {
  const entries = dayEntries.map(
    (entry): RegisterEntry => ({
      id: entry.id,
      clockIn: entry.clockIn,
      clockOut: entry.clockOut,
      state: entryState(entry, now),
      minutes: entryMinutes(entry, now),
      voided: entry.voidedAt !== null,
      correction: markers.get(entry.id) ?? null,
    }),
  );
  const counted = entries.filter((entry) => !entry.voided);
  return {
    day,
    entries,
    span: span(counted),
    minutes: minutesWorked(counted, now),
    entryCount: counted.length,
    severalEntries: counted.length > 1,
    hasMissedClockOut: counted.some((entry) => entry.state === "missed-clock-out"),
    hasCorrectedEntry: counted.some((entry) => entry.correction !== null),
  };
}

function span(entries: RegisterEntry[]): RegisterCell["span"] {
  if (entries.length === 0) {
    return null;
  }
  const from = entries[0].clockIn;
  const last = entries[entries.length - 1];
  switch (last.state) {
    case "on-site":
      return { from, to: "now" };
    case "missed-clock-out":
      return { from, to: "unknown" };
    case "voided":
      throw new Error("A Voided Time entry has no part in a cell's span");
    case "completed": {
      const latestClockOut = Math.max(
        ...entries.flatMap((entry) => (entry.clockOut ? [entry.clockOut.getTime()] : [])),
      );
      return { from, to: new Date(latestClockOut) };
    }
  }
}
