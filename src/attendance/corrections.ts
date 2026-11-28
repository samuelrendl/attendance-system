import { and, asc, desc, eq, inArray, isNull, lt, lte, ne } from "drizzle-orm";
import { isUuid } from "./ids";
import type { AttendanceDatabase } from "./index";
import { correction, employee, timeEntry } from "./schema";
import {
  entryMinutes,
  entryState,
  onSiteSince,
  type EntryState,
  type TimedEntry,
} from "./time-rules";

/** The Admin making a Correction, as `requireAdmin()` returns them. */
export type CorrectionAdmin = { id: string; email: string };

export type ChangeTimesInput = {
  timeEntryId: string;
  /** The new Clock in; leave it out to keep the current one. */
  clockIn?: Date;
  /** The new Clock out; leave it out to keep the current one (or to leave an open Time entry open). */
  clockOut?: Date;
  reason: string;
  admin: CorrectionAdmin;
  now: Date;
};

export type AddTimeEntryInput = {
  employeeId: string;
  clockIn: Date;
  clockOut: Date;
  reason: string;
  admin: CorrectionAdmin;
  now: Date;
};

export type VoidTimeEntryInput = {
  timeEntryId: string;
  reason: string;
  admin: CorrectionAdmin;
  now: Date;
};

/**
 * Why a Correction was refused; a refused Correction changes nothing.
 *
 * - `reason-missing`: every Correction needs a reason.
 * - `clock-out-not-after-clock-in`: the Clock out would be at or before the Clock in.
 * - `in-the-future`: the Clock in or the Clock out would be after `now`.
 * - `overlap`: the Time entry would overlap another of the Employee's
 *   non-voided Time entries.
 * - `no-change`: the new times are the Time entry's current ones.
 * - `time-entry-not-found`, `time-entry-voided`: there's no such Time entry,
 *   or it's Voided, so it can't be corrected again.
 * - `employee-not-found`: there's no such Employee to add a Time entry for.
 */
export type CorrectionProblem =
  | "reason-missing"
  | "clock-out-not-after-clock-in"
  | "in-the-future"
  | "overlap"
  | "no-change"
  | "time-entry-not-found"
  | "time-entry-voided"
  | "employee-not-found";

export type CorrectionResult = { ok: true } | { ok: false; problems: CorrectionProblem[] };

/** An added Time entry's id, or why it wasn't added. */
export type AddTimeEntryResult =
  | { ok: true; timeEntryId: string }
  | { ok: false; problems: CorrectionProblem[] };

export type CorrectionKind = (typeof correction.$inferSelect)["kind"];

/** A Time entry as it was on one side of a Correction (not its `EntryState`). */
export type TimeEntrySnapshot = { clockIn: Date; clockOut: Date | null; voided: boolean };

/** One Correction in a Time entry's history. */
export type Correction = {
  id: string;
  kind: CorrectionKind;
  /** The Time entry before the Correction; null when it added the Time entry. */
  before: TimeEntrySnapshot | null;
  after: TimeEntrySnapshot;
  reason: string;
  admin: CorrectionAdmin;
  madeAt: Date;
};

/** A Missed clock-out waiting for a Correction. */
export type MissedClockOut = {
  timeEntryId: string;
  employee: { id: string; name: string };
  clockIn: Date;
};

/** What a Corrected Time entry's marker shows: its latest Correction. */
export type CorrectionMarker = { reason: string; madeAt: Date };

/** A Time entry as the Correction dialog shows it, with its Correction history. */
export type CorrectionHistory = {
  timeEntry: {
    id: string;
    employee: { id: string; name: string };
    clockIn: Date;
    clockOut: Date | null;
    state: EntryState;
    /** The whole minutes it counts for at `now` (see `entryMinutes`); 0 once Voided. */
    minutes: number;
    voided: boolean;
  };
  /** Oldest first. */
  corrections: Correction[];
};

/** The Correction commands and queries of the Attendance module. */
export function corrections(db: AttendanceDatabase) {
  return {
    /**
     * Changes a Time entry's Clock in and/or Clock out. Setting the Clock out
     * of a Missed clock-out is how the Admin closes it.
     */
    async changeTimes(input: ChangeTimesInput): Promise<CorrectionResult> {
      const reason = input.reason.trim();
      return db.transaction(async (tx) => {
        const entry = await correctableTimeEntry(tx, input.timeEntryId);
        if ("problem" in entry) {
          return refused(entry.problem);
        }
        const clockIn = input.clockIn ?? entry.clockIn;
        const clockOut = input.clockOut ?? entry.clockOut;
        if (sameTime(clockIn, entry.clockIn) && sameTime(clockOut, entry.clockOut)) {
          return refused("no-change");
        }
        const problems = await correctionProblems(tx, {
          employeeId: entry.employeeId,
          timeEntryId: input.timeEntryId,
          reason,
          clockIn,
          clockOut,
          now: input.now,
        });
        if (problems.length > 0) {
          return refused(...problems);
        }
        await tx
          .update(timeEntry)
          .set({ clockIn, clockOut })
          .where(eq(timeEntry.id, input.timeEntryId));
        await tx.insert(correction).values({
          timeEntryId: input.timeEntryId,
          kind: "change",
          previousClockIn: entry.clockIn,
          previousClockOut: entry.clockOut,
          newClockIn: clockIn,
          newClockOut: clockOut,
          reason,
          adminId: input.admin.id,
          adminEmail: input.admin.email,
          madeAt: input.now,
        });
        return { ok: true } as const;
      });
    },

    /**
     * Adds a Time entry for an Employee who didn't Clock in at all, such as
     * one who forgot. Any Employee can have one added, Deactivated or not.
     */
    async addTimeEntry(input: AddTimeEntryInput): Promise<AddTimeEntryResult> {
      const reason = input.reason.trim();
      return db.transaction(async (tx) => {
        if (!(await lockEmployee(tx, input.employeeId))) {
          return refused("employee-not-found");
        }
        const problems = await correctionProblems(tx, {
          employeeId: input.employeeId,
          reason,
          clockIn: input.clockIn,
          clockOut: input.clockOut,
          now: input.now,
        });
        if (problems.length > 0) {
          return refused(...problems);
        }
        const [added] = await tx
          .insert(timeEntry)
          .values({ employeeId: input.employeeId, clockIn: input.clockIn, clockOut: input.clockOut })
          .returning({ id: timeEntry.id });
        await tx.insert(correction).values({
          timeEntryId: added.id,
          kind: "add",
          newClockIn: input.clockIn,
          newClockOut: input.clockOut,
          reason,
          adminId: input.admin.id,
          adminEmail: input.admin.email,
          madeAt: input.now,
        });
        return { ok: true, timeEntryId: added.id } as const;
      });
    },

    /**
     * Voids a Time entry that should never have existed, such as a Clock in
     * on the wrong name. It keeps its times and stays visible with its
     * history, but no longer counts anywhere, and can't be corrected again.
     */
    async voidTimeEntry(input: VoidTimeEntryInput): Promise<CorrectionResult> {
      const reason = input.reason.trim();
      return db.transaction(async (tx) => {
        const entry = await correctableTimeEntry(tx, input.timeEntryId);
        if ("problem" in entry) {
          return refused(entry.problem);
        }
        if (!reason) {
          return refused("reason-missing");
        }
        await tx
          .update(timeEntry)
          .set({ voidedAt: input.now })
          .where(eq(timeEntry.id, input.timeEntryId));
        await tx.insert(correction).values({
          timeEntryId: input.timeEntryId,
          kind: "void",
          previousClockIn: entry.clockIn,
          previousClockOut: entry.clockOut,
          newClockIn: entry.clockIn,
          newClockOut: entry.clockOut,
          reason,
          adminId: input.admin.id,
          adminEmail: input.admin.email,
          madeAt: input.now,
        });
        return { ok: true } as const;
      });
    },

    /** Every Missed clock-out at `now`, oldest first: the Time entries waiting for a Correction. */
    async needsCorrection(now: Date): Promise<MissedClockOut[]> {
      const rows = await db
        .select({
          timeEntryId: timeEntry.id,
          employeeId: employee.id,
          employeeName: employee.name,
          clockIn: timeEntry.clockIn,
        })
        .from(timeEntry)
        .innerJoin(employee, eq(timeEntry.employeeId, employee.id))
        .where(
          and(
            isNull(timeEntry.clockOut),
            isNull(timeEntry.voidedAt),
            lt(timeEntry.clockIn, onSiteSince(now)),
          ),
        )
        .orderBy(asc(timeEntry.clockIn), asc(timeEntry.id));
      return rows.map(({ timeEntryId, employeeId, employeeName, clockIn }) => ({
        timeEntryId,
        employee: { id: employeeId, name: employeeName },
        clockIn,
      }));
    },

    /** A Time entry with its Correction history, or null if there is no such Time entry. */
    async correctionHistory({
      timeEntryId,
      now,
    }: {
      timeEntryId: string;
      now: Date;
    }): Promise<CorrectionHistory | null> {
      if (!isUuid(timeEntryId)) {
        return null;
      }
      const [entry] = await db
        .select({
          id: timeEntry.id,
          employeeId: employee.id,
          employeeName: employee.name,
          clockIn: timeEntry.clockIn,
          clockOut: timeEntry.clockOut,
          voidedAt: timeEntry.voidedAt,
        })
        .from(timeEntry)
        .innerJoin(employee, eq(timeEntry.employeeId, employee.id))
        .where(eq(timeEntry.id, timeEntryId));
      if (!entry) {
        return null;
      }
      const rows = await db
        .select()
        .from(correction)
        .where(eq(correction.timeEntryId, timeEntryId))
        .orderBy(asc(correction.madeAt), asc(correction.id));
      const voided = entry.voidedAt !== null;
      return {
        timeEntry: {
          id: entry.id,
          employee: { id: entry.employeeId, name: entry.employeeName },
          clockIn: entry.clockIn,
          clockOut: entry.clockOut,
          state: entryState(entry, now),
          minutes: entryMinutes(entry, now),
          voided,
        },
        corrections: rows.map(toCorrection),
      };
    },
  };
}

/**
 * The latest Correction of each of these Time entries that has one, for the
 * Corrected marker. For the Register and the Timesheet.
 */
export async function latestCorrections(
  db: AttendanceDatabase,
  timeEntryIds: string[],
): Promise<Map<string, CorrectionMarker>> {
  const markers = new Map<string, CorrectionMarker>();
  if (timeEntryIds.length === 0) {
    return markers;
  }
  const rows = await db
    .selectDistinctOn([correction.timeEntryId], {
      timeEntryId: correction.timeEntryId,
      reason: correction.reason,
      madeAt: correction.madeAt,
    })
    .from(correction)
    .where(inArray(correction.timeEntryId, timeEntryIds))
    .orderBy(correction.timeEntryId, desc(correction.madeAt), desc(correction.id));
  for (const { timeEntryId, reason, madeAt } of rows) {
    markers.set(timeEntryId, { reason, madeAt });
  }
  return markers;
}

const refused = (...problems: CorrectionProblem[]) => ({ ok: false, problems }) as const;

/**
 * The Time entry a Correction changes or Voids, or why it can't be
 * corrected. It holds the Employee's row (see `lockEmployee`).
 */
async function correctableTimeEntry(
  tx: AttendanceDatabase,
  timeEntryId: string,
): Promise<
  | { employeeId: string; clockIn: Date; clockOut: Date | null }
  | { problem: "time-entry-not-found" | "time-entry-voided" }
> {
  if (!isUuid(timeEntryId)) {
    return { problem: "time-entry-not-found" };
  }
  const [owner] = await tx
    .select({ employeeId: timeEntry.employeeId })
    .from(timeEntry)
    .where(eq(timeEntry.id, timeEntryId));
  if (!owner) {
    return { problem: "time-entry-not-found" };
  }
  await lockEmployee(tx, owner.employeeId);
  // Read it again now that nothing else can change it.
  const [entry] = await tx
    .select({
      employeeId: timeEntry.employeeId,
      clockIn: timeEntry.clockIn,
      clockOut: timeEntry.clockOut,
      voidedAt: timeEntry.voidedAt,
    })
    .from(timeEntry)
    .where(eq(timeEntry.id, timeEntryId));
  if (!entry) {
    return { problem: "time-entry-not-found" };
  }
  if (entry.voidedAt) {
    return { problem: "time-entry-voided" };
  }
  return { employeeId: entry.employeeId, clockIn: entry.clockIn, clockOut: entry.clockOut };
}

/**
 * Holds an Employee's row until the transaction ends, as `tap` and `undo`
 * do, so a Correction and a tap for the same Employee happen one after the
 * other and the overlap check sees every Time entry as it is. False if
 * there's no such Employee.
 */
async function lockEmployee(tx: AttendanceDatabase, employeeId: string): Promise<boolean> {
  if (!isUuid(employeeId)) {
    return false;
  }
  const [locked] = await tx
    .select({ id: employee.id })
    .from(employee)
    .where(eq(employee.id, employeeId))
    .for("update");
  return locked !== undefined;
}

function sameTime(a: Date | null, b: Date | null): boolean {
  return a?.getTime() === b?.getTime();
}

/**
 * The rules a Correction checks of the Time entry it leaves behind (a
 * changed one, or an added one, without `timeEntryId`): a
 * reason, a Clock out after the Clock in, no time after `now`, and no
 * overlap with the Employee's other non-voided Time entries.
 */
async function correctionProblems(
  tx: AttendanceDatabase,
  entry: {
    employeeId: string;
    /** The Time entry being changed, which can't overlap itself. */
    timeEntryId?: string;
    reason: string;
    clockIn: Date;
    clockOut: Date | null;
    now: Date;
  },
): Promise<CorrectionProblem[]> {
  const problems: CorrectionProblem[] = [];
  if (!entry.reason) {
    problems.push("reason-missing");
  }
  const clockOutNotAfterClockIn = entry.clockOut !== null && entry.clockOut <= entry.clockIn;
  const inTheFuture = entry.clockIn > entry.now || (entry.clockOut !== null && entry.clockOut > entry.now);
  if (clockOutNotAfterClockIn) {
    problems.push("clock-out-not-after-clock-in");
  }
  if (inTheFuture) {
    problems.push("in-the-future");
  }
  if (!clockOutNotAfterClockIn && !inTheFuture && (await overlapsAnother(tx, entry))) {
    problems.push("overlap");
  }
  return problems;
}

/**
 * Whether a Time entry would overlap another of the Employee's non-voided
 * Time entries. A Time entry takes up the time from its Clock in to its
 * Clock out. Touching (one's Clock out is the next one's Clock in) isn't an
 * overlap. An open Time entry takes up the time until `now` while On site;
 * a Missed clock-out's end is unknown, so it takes up only its Clock in, and
 * closing it is checked once it has a Clock out.
 */
async function overlapsAnother(
  tx: AttendanceDatabase,
  entry: { employeeId: string; timeEntryId?: string; clockIn: Date; clockOut: Date | null; now: Date },
): Promise<boolean> {
  const mine = extent(entry, entry.now);
  const others = await tx
    .select({ clockIn: timeEntry.clockIn, clockOut: timeEntry.clockOut })
    .from(timeEntry)
    .where(
      and(
        eq(timeEntry.employeeId, entry.employeeId),
        isNull(timeEntry.voidedAt),
        entry.timeEntryId ? ne(timeEntry.id, entry.timeEntryId) : undefined,
        // Only Time entries that start no later than this one ends can overlap it.
        lte(timeEntry.clockIn, mine.to),
      ),
    );
  return others.some((other) => {
    const theirs = extent(other, entry.now);
    return (
      mine.from.getTime() === theirs.from.getTime() ||
      (mine.from < theirs.to && theirs.from < mine.to)
    );
  });
}

/** The time a Time entry takes up at `now`, for the overlap rule (see `overlapsAnother`). */
function extent(entry: TimedEntry, now: Date): { from: Date; to: Date } {
  switch (entryState(entry, now)) {
    case "completed":
      return { from: entry.clockIn, to: entry.clockOut! };
    case "on-site":
      return { from: entry.clockIn, to: now < entry.clockIn ? entry.clockIn : now };
    case "missed-clock-out":
      return { from: entry.clockIn, to: entry.clockIn };
    case "voided":
      throw new Error("A Voided Time entry takes up no time, so it can't overlap");
  }
}

function toCorrection(row: typeof correction.$inferSelect): Correction {
  return {
    id: row.id,
    kind: row.kind,
    // Only an unvoided Time entry can be corrected, so it is never Voided before.
    before:
      row.previousClockIn === null
        ? null
        : { clockIn: row.previousClockIn, clockOut: row.previousClockOut, voided: false },
    after: { clockIn: row.newClockIn, clockOut: row.newClockOut, voided: row.kind === "void" },
    reason: row.reason,
    admin: { id: row.adminId, email: row.adminEmail },
    madeAt: row.madeAt,
  };
}
