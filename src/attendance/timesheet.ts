import { isUuid } from "./ids";
import type { AttendanceDatabase } from "./index";
import { everyEmployeesWeek, type Register, type RegisterCell, type RegisterRow } from "./register";
import type { WorkplaceDay } from "./time-rules";

export type TimesheetInput = {
  employeeId: string;
  /** Any day of the week to show. Leave it out for the week containing `now`. */
  week?: WorkplaceDay;
  now: Date;
};

/**
 * One Employee's week: their row of the Register, opened in detail. It is
 * read from the same rows as the Register, so its days, Time entries and
 * total always agree with the Register for the same week and `now`.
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
  return {
    /**
     * An Employee's Timesheet for the week containing `week` (or `now`), with
     * the hours worked up to `now`. Null if there is no such Employee.
     */
    async timesheet({ employeeId, week, now }: TimesheetInput): Promise<Timesheet | null> {
      if (!isUuid(employeeId)) {
        return null;
      }
      // Every Employee has a row here, even a Deactivated one the Register
      // leaves out that week, so their Timesheet still shows the week.
      const register = await everyEmployeesWeek(db, timeZone, { week, now });
      const row = register.rows.find((r) => r.employee.id === employeeId);
      if (!row) {
        return null;
      }
      return {
        employee: row.employee,
        week: register.week,
        today: register.today,
        days: row.cells,
        totalMinutes: row.totalMinutes,
      };
    },
  };
}
