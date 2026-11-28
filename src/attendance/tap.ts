import { and, asc, desc, eq, gte, isNull, lt } from "drizzle-orm";
import type { AttendanceDatabase } from "./index";
import { isUuid } from "./ids";
import { verifyPin } from "./pin";
import { employee, timeEntry } from "./schema";
import { undoHandle } from "./undo";
import {
  addDays,
  minutesWorked,
  onSiteSince,
  startOfWorkplaceDay,
  workplaceDay,
} from "./time-rules";

export type TapInput = {
  employeeId: string;
  pin: string;
  /** The Kiosk the tap was made at (resolved from its device token). */
  kioskId: string;
  now: Date;
};

/** Who tapped, as the Kiosk shows them. */
export type TappedEmployee = { id: string; name: string };

/**
 * What a tap did. Exactly one of:
 *
 * - `clocked-in`: a new Time entry was started.
 * - `clocked-out`: the Employee's On site Time entry was closed.
 * - `wrong-pin`: nothing was recorded, and it counts towards a lockout.
 * - `locked-out`: the Employee is locked out at every Kiosk `until` then,
 *   after too many consecutive wrong PINs; nothing was recorded. While
 *   locked out, the PIN isn't checked.
 * - `unknown-employee`: no active Employee has this id (it doesn't exist, or
 *   they are Deactivated); nothing was recorded and the PIN wasn't checked.
 *
 * Both successes carry `minutesToday`: the minutes worked at `now` on the
 * workplace day the Time entry belongs to (its Clock in day), across all of
 * that day's Time entries. For an overnight Clock out, that is the day it
 * started.
 *
 * Both successes also carry `undo`, the handle that lets the same Kiosk
 * Undo the tap within 10 seconds (see `undo`).
 */
export type TapResult =
  | {
      outcome: "clocked-in" | "clocked-out";
      employee: TappedEmployee;
      /** The Time entry the tap started or closed. */
      timeEntryId: string;
      /** The Clock in or Clock out time: the tap's `now`. */
      at: Date;
      minutesToday: number;
      /** Undoes this tap: pass it to `undo`. Opaque to the Kiosk. */
      undo: string;
    }
  | { outcome: "wrong-pin"; employee: TappedEmployee }
  | { outcome: "locked-out"; employee: TappedEmployee; until: Date }
  | { outcome: "unknown-employee" };

export type TapOutcome = TapResult["outcome"];

/** This many consecutive wrong PINs lock an Employee out. */
const WRONG_PINS_BEFORE_LOCKOUT = 5;
/** How long a lockout lasts. */
const LOCKOUT_MINUTES = 5;

/** An active Employee as the Kiosk lists them. */
export type KioskEmployee = {
  id: string;
  name: string;
  /** Whether they are On site at `now` (an open Time entry that isn't a Missed clock-out). */
  onSite: boolean;
};

/** The Kiosk's commands and queries of the Attendance module. */
export function kioskTaps(db: AttendanceDatabase, timeZone: string) {
  return {
    /**
     * An Employee's tap at a Kiosk: their PIN is checked, then it toggles.
     * If they are On site, it clocks them out of that open Time entry.
     * Otherwise it clocks them in with a new Time entry, even if they have a
     * Missed clock-out, which is left for the Admin to correct.
     */
    async tap({ employeeId, pin, kioskId, now }: TapInput): Promise<TapResult> {
      if (!isUuid(employeeId)) {
        return { outcome: "unknown-employee" };
      }
      // One transaction per tap, holding the Employee's row, so two taps for
      // the same Employee (say, at two Kiosks) toggle one after the other.
      return db.transaction(async (tx) => {
        const [tapper] = await tx
          .select({
            id: employee.id,
            name: employee.name,
            pinHash: employee.pinHash,
            wrongPinCount: employee.wrongPinCount,
            lockedUntil: employee.lockedUntil,
          })
          .from(employee)
          .where(and(eq(employee.id, employeeId), isNull(employee.deactivatedAt)))
          .for("update");
        if (!tapper) {
          return { outcome: "unknown-employee" } as const;
        }
        const who = { id: tapper.id, name: tapper.name };
        if (tapper.lockedUntil && tapper.lockedUntil > now) {
          return { outcome: "locked-out", employee: who, until: tapper.lockedUntil } as const;
        }
        if (!(await verifyPin(pin, tapper.pinHash))) {
          const wrongPinCount = tapper.wrongPinCount + 1;
          if (wrongPinCount >= WRONG_PINS_BEFORE_LOCKOUT) {
            const until = new Date(now.getTime() + LOCKOUT_MINUTES * 60_000);
            await tx
              .update(employee)
              .set({ wrongPinCount: 0, lockedUntil: until })
              .where(eq(employee.id, employeeId));
            return { outcome: "locked-out", employee: who, until } as const;
          }
          await tx.update(employee).set({ wrongPinCount }).where(eq(employee.id, employeeId));
          return { outcome: "wrong-pin", employee: who } as const;
        }
        if (tapper.wrongPinCount > 0) {
          await tx.update(employee).set({ wrongPinCount: 0 }).where(eq(employee.id, employeeId));
        }

        const [onSiteEntry] = await tx
          .select({ id: timeEntry.id, clockIn: timeEntry.clockIn })
          .from(timeEntry)
          .where(
            and(
              eq(timeEntry.employeeId, employeeId),
              isNull(timeEntry.clockOut),
              isNull(timeEntry.voidedAt),
              gte(timeEntry.clockIn, onSiteSince(now)),
            ),
          )
          .orderBy(desc(timeEntry.clockIn))
          .limit(1);

        const [tapped] = onSiteEntry
          ? await tx
              .update(timeEntry)
              .set({ clockOut: now, clockOutKioskId: kioskId })
              .where(eq(timeEntry.id, onSiteEntry.id))
              .returning({ id: timeEntry.id, version: timeEntry.version })
          : await tx
              .insert(timeEntry)
              .values({ employeeId, clockIn: now, clockInKioskId: kioskId })
              .returning({ id: timeEntry.id, version: timeEntry.version });

        const day = workplaceDay(onSiteEntry?.clockIn ?? now, timeZone);
        const dayEntries = await tx
          .select({ clockIn: timeEntry.clockIn, clockOut: timeEntry.clockOut })
          .from(timeEntry)
          .where(
            and(
              eq(timeEntry.employeeId, employeeId),
              isNull(timeEntry.voidedAt),
              gte(timeEntry.clockIn, startOfWorkplaceDay(day, timeZone)),
              lt(timeEntry.clockIn, startOfWorkplaceDay(addDays(day, 1), timeZone)),
            ),
          );

        return {
          outcome: onSiteEntry ? "clocked-out" : "clocked-in",
          employee: who,
          timeEntryId: tapped.id,
          at: now,
          minutesToday: minutesWorked(dayEntries, now),
          undo: undoHandle(tapped),
        } as const;
      });
    },

    /** The Employees who can tap at the Kiosk: every active Employee, by name. */
    async listKioskEmployees(now: Date): Promise<KioskEmployee[]> {
      const active = await db
        .select({ id: employee.id, name: employee.name })
        .from(employee)
        .where(isNull(employee.deactivatedAt))
        .orderBy(asc(employee.name), asc(employee.id));
      const onSite = new Set(
        (
          await db
            .selectDistinct({ employeeId: timeEntry.employeeId })
            .from(timeEntry)
            .where(
              and(
                isNull(timeEntry.clockOut),
                isNull(timeEntry.voidedAt),
                gte(timeEntry.clockIn, onSiteSince(now)),
              ),
            )
        ).map((row) => row.employeeId),
      );
      return active.map((e) => ({ ...e, onSite: onSite.has(e.id) }));
    },
  };
}
