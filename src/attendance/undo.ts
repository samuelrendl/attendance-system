import { and, eq, gt, isNull, ne } from "drizzle-orm";
import type { AttendanceDatabase } from "./index";
import { isUuid } from "./ids";
import { employee, timeEntry } from "./schema";
import type { TappedEmployee } from "./tap";

/** How long after a tap its Kiosk can Undo it. Exactly 10 seconds still can. */
export const UNDO_WINDOW_MS = 10_000;

export type UndoInput = {
  /** The `undo` handle the tap returned. */
  handle: string;
  /** The Kiosk asking to Undo (resolved from its device token). */
  kioskId: string;
  now: Date;
};

/**
 * What an Undo did. Exactly one of:
 *
 * - `undone`: the tap is reversed. Undoing a Clock in deleted the Time entry
 *   it created; undoing a Clock out reopened the Time entry.
 * - `refused`, with why, and nothing changed:
 *   - `expired`: more than 10 seconds after the tap.
 *   - `other-kiosk`: a different Kiosk made the tap.
 *   - `changed`: the Time entry changed since the tap (another tap, a
 *     Correction, an earlier Undo), or the handle is unknown.
 */
export type UndoResult =
  | { outcome: "undone"; undid: "clock-in" | "clock-out"; employee: TappedEmployee }
  | { outcome: "refused"; reason: "expired" | "other-kiosk" | "changed" };

/** The handle `tap` returns: the Time entry and the version the tap left it at. */
export function undoHandle({ id, version }: { id: string; version: number }) {
  return `${id}.${version}`;
}

function parseUndoHandle(handle: string) {
  const [id, version, ...rest] = handle.split(".");
  if (rest.length > 0 || !isUuid(id) || !/^[1-9][0-9]{0,9}$/.test(version ?? "")) {
    return null;
  }
  return { id, version: Number(version) };
}

const refused = (reason: "expired" | "other-kiosk" | "changed") =>
  ({ outcome: "refused", reason }) as const;

/** Undo at the Kiosk, for accidental taps. Not a Correction: it leaves no history. */
export function kioskUndo(db: AttendanceDatabase) {
  return {
    /**
     * Reverses a tap, if it was made at this Kiosk no more than 10 seconds
     * before `now` and nothing has changed its Time entry since.
     */
    async undo({ handle, kioskId, now }: UndoInput): Promise<UndoResult> {
      const tap = parseUndoHandle(handle);
      if (!tap) {
        return refused("changed");
      }
      return db.transaction(async (tx) => {
        const [owner] = await tx
          .select({ employeeId: timeEntry.employeeId })
          .from(timeEntry)
          .where(eq(timeEntry.id, tap.id));
        if (!owner) {
          return refused("changed");
        }
        // Hold the Employee's row, as `tap` does, so an Undo and a tap for the
        // same Employee happen one after the other.
        const [who] = await tx
          .select({ id: employee.id, name: employee.name })
          .from(employee)
          .where(eq(employee.id, owner.employeeId))
          .for("update");
        const [entry] = await tx
          .select({
            clockIn: timeEntry.clockIn,
            clockOut: timeEntry.clockOut,
            clockInKioskId: timeEntry.clockInKioskId,
            clockOutKioskId: timeEntry.clockOutKioskId,
            version: timeEntry.version,
          })
          .from(timeEntry)
          .where(eq(timeEntry.id, tap.id));
        if (!entry || entry.version !== tap.version) {
          return refused("changed");
        }

        // The version matches, so the entry is exactly as the tap left it:
        // its last time and Kiosk are the tap's.
        const undid = entry.clockOut ? "clock-out" : "clock-in";
        const tappedAt = entry.clockOut ?? entry.clockIn;
        const tappedKioskId = entry.clockOut ? entry.clockOutKioskId : entry.clockInKioskId;
        if (tappedKioskId !== kioskId) {
          return refused("other-kiosk");
        }
        if (now.getTime() - tappedAt.getTime() > UNDO_WINDOW_MS) {
          return refused("expired");
        }

        if (undid === "clock-in") {
          await tx.delete(timeEntry).where(eq(timeEntry.id, tap.id));
        } else {
          // Reopening is only safe while no later Time entry exists: it would
          // overlap it, or leave the Employee with two open Time entries. A
          // Voided one doesn't count.
          const [later] = await tx
            .select({ id: timeEntry.id })
            .from(timeEntry)
            .where(
              and(
                eq(timeEntry.employeeId, owner.employeeId),
                ne(timeEntry.id, tap.id),
                isNull(timeEntry.voidedAt),
                gt(timeEntry.clockIn, entry.clockIn),
              ),
            )
            .limit(1);
          if (later) {
            return refused("changed");
          }
          await tx
            .update(timeEntry)
            .set({ clockOut: null, clockOutKioskId: null })
            .where(eq(timeEntry.id, tap.id));
        }
        return { outcome: "undone", undid, employee: who } as const;
      });
    },
  };
}
