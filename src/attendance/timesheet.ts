import { eq } from "drizzle-orm";
import { isUuid } from "./ids";
import type { AttendanceDatabase } from "./index";
import { registerQueries, type Register, type RegisterCell, type RegisterRow } from "./register";
import { employee } from "./schema";
import type { WorkplaceDay } from "./time-rules";

export type TimesheetInput = {
  employeeId: string;
  /** Any day of the week to show. Leave it out for the week containing `now`. */
  week?: WorkplaceDay;
  now: Date;
};

/**
 * One Employee's week: their row of the Register, opened in detail. It is
 * read from the Register query itself, so its days, Time entries and total
 * always agree with the Register for the same week and `now`.
 */
export type Timesheet = {
  employee: RegisterRow["employee"];
  week: Register["week"];
  /** The workplace day `now` falls on (it may be outside this week). */
  today: WorkplaceDay;
  /**
   * Monday to Sunday, each with that day's Time entries by Clock in (a Time
   * entry belongs to the day of its Clock in) and the minutes worked.
   */
  days: RegisterCell[];
  /** The minutes worked in the week: the Register's Total (see `RegisterRow.totalMinutes`). */
  totalMinutes: number;
};

/** The Timesheet query of the Attendance module. */
export function timesheetQueries(db: AttendanceDatabase, timeZone: string) {
  const { register } = registerQueries(db, timeZone);

  return {
    /**
     * An Employee's Timesheet for the week containing `week` (or `now`), with
     * the hours worked up to `now`. Null if there is no such Employee.
     */
    async timesheet({ employeeId, week, now }: TimesheetInput): Promise<Timesheet | null> {
      if (!isUuid(employeeId)) {
        return null;
      }
      const [found] = await db
        .select({ id: employee.id, name: employee.name, deactivatedAt: employee.deactivatedAt })
        .from(employee)
        .where(eq(employee.id, employeeId));
      if (!found) {
        return null;
      }

      const weekRegister = await register({ week, now });
      const row = weekRegister.rows.find((r) => r.employee.id === employeeId);
      return {
        employee: { id: found.id, name: found.name, deactivated: found.deactivatedAt !== null },
        week: weekRegister.week,
        today: weekRegister.today,
        // A Deactivated Employee has no Register row in a week without Time
        // entries, but their Timesheet still shows that (empty) week.
        days: row?.cells ?? weekRegister.week.days.map(emptyDay),
        totalMinutes: row?.totalMinutes ?? 0,
      };
    },
  };
}

function emptyDay(day: WorkplaceDay): RegisterCell {
  return {
    day,
    entries: [],
    span: null,
    minutes: 0,
    entryCount: 0,
    severalEntries: false,
    hasMissedClockOut: false,
    hasCorrectedEntry: false,
  };
}
