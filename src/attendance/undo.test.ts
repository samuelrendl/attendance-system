import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { createAttendance, schema, type Attendance, type TapResult } from "./index";
import { createTestAttendance, createTestDatabase } from "./testing";

// Europe/London is on GMT in November, so these UTC times are also local times.
const at = (isoLocal: string) => new Date(`${isoLocal}Z`);

const FRONT_DOOR = "00000000-0000-4000-8000-000000000001";
const BACK_DOOR = "00000000-0000-4000-8000-000000000002";

async function addEmployee(attendance: Attendance, name = "Ada", pin = "1234") {
  const added = await attendance.addEmployee({ name, pin });
  if (!added.ok) throw new Error(`Couldn't add ${name}: ${added.problems}`);
  return added.employee;
}

function tapper(attendance: Attendance, employeeId: string, pin = "1234") {
  return (isoLocal: string, kioskId = FRONT_DOOR) =>
    attendance.tap({ employeeId, pin, kioskId, now: at(isoLocal) });
}

function undoHandle(result: TapResult) {
  if (result.outcome !== "clocked-in" && result.outcome !== "clocked-out") {
    throw new Error(`Expected a Clock in or Clock out, got ${result.outcome}`);
  }
  return result.undo;
}

describe("Undo at the Kiosk", () => {
  test("undoing a Clock in leaves the Employee as if they never tapped", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    await tap("2026-11-23T08:00:00");
    await tap("2026-11-23T09:00:00");
    const accidental = await tap("2026-11-23T09:00:02");

    const result = await attendance.undo({
      handle: undoHandle(accidental),
      kioskId: FRONT_DOOR,
      now: at("2026-11-23T09:00:05"),
    });

    expect(result).toEqual({
      outcome: "undone",
      undid: "clock-in",
      employee: { id: ada.id, name: "Ada" },
    });
    expect(await attendance.onSiteNow(at("2026-11-23T09:00:06"))).toEqual([]);
    // No Time entry is left behind: the next tap clocks in, and only the
    // morning's hour counts today.
    expect(await tap("2026-11-23T12:00:00")).toMatchObject({ outcome: "clocked-in" });
    expect(await tap("2026-11-23T13:00:00")).toMatchObject({
      outcome: "clocked-out",
      minutesToday: 2 * 60,
    });
  });

  test("undoing a Clock out leaves the Employee On site with the same open Time entry", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    const clockIn = await tap("2026-11-23T09:00:00", BACK_DOOR);
    const accidental = await tap("2026-11-23T17:00:00", FRONT_DOOR);

    const result = await attendance.undo({
      handle: undoHandle(accidental),
      kioskId: FRONT_DOOR,
      now: at("2026-11-23T17:00:04"),
    });

    expect(result).toEqual({
      outcome: "undone",
      undid: "clock-out",
      employee: { id: ada.id, name: "Ada" },
    });
    expect(await attendance.onSiteNow(at("2026-11-23T17:00:05"))).toEqual([
      { employeeId: ada.id, name: "Ada", clockIn: at("2026-11-23T09:00:00") },
    ]);
    const clockOut = await tap("2026-11-23T17:30:00");
    expect(clockOut).toMatchObject({ outcome: "clocked-out", minutesToday: 8 * 60 + 30 });
    expect(clockOut.outcome === "clocked-out" && clockOut.timeEntryId).toBe(
      clockIn.outcome === "clocked-in" && clockIn.timeEntryId,
    );
  });

  test("Undo is accepted exactly 10 seconds after the tap", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const accidental = await tapper(attendance, ada.id)("2026-11-23T09:00:00");

    expect(
      await attendance.undo({
        handle: undoHandle(accidental),
        kioskId: FRONT_DOOR,
        now: at("2026-11-23T09:00:10"),
      }),
    ).toMatchObject({ outcome: "undone", undid: "clock-in" });
  });

  test("Undo more than 10 seconds after the tap is refused and changes nothing", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const accidental = await tapper(attendance, ada.id)("2026-11-23T09:00:00");

    expect(
      await attendance.undo({
        handle: undoHandle(accidental),
        kioskId: FRONT_DOOR,
        now: at("2026-11-23T09:00:10.001"),
      }),
    ).toEqual({ outcome: "refused", reason: "expired" });
    expect(await attendance.onSiteNow(at("2026-11-23T09:00:11"))).toEqual([
      { employeeId: ada.id, name: "Ada", clockIn: at("2026-11-23T09:00:00") },
    ]);
  });

  test("Undo from another Kiosk is refused and changes nothing", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    await tap("2026-11-23T09:00:00", FRONT_DOOR);
    const accidental = await tap("2026-11-23T17:00:00", FRONT_DOOR);

    expect(
      await attendance.undo({
        handle: undoHandle(accidental),
        kioskId: BACK_DOOR,
        now: at("2026-11-23T17:00:03"),
      }),
    ).toEqual({ outcome: "refused", reason: "other-kiosk" });
    expect(await attendance.onSiteNow(at("2026-11-23T17:00:04"))).toEqual([]);
    // The Kiosk that made the tap still can.
    expect(
      await attendance.undo({
        handle: undoHandle(accidental),
        kioskId: FRONT_DOOR,
        now: at("2026-11-23T17:00:05"),
      }),
    ).toMatchObject({ outcome: "undone", undid: "clock-out" });
  });

  test("Undo of a Clock in is refused once another tap has clocked the Employee out", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    const clockIn = await tap("2026-11-23T09:00:00", FRONT_DOOR);
    await tap("2026-11-23T09:00:04", BACK_DOOR);

    expect(
      await attendance.undo({
        handle: undoHandle(clockIn),
        kioskId: FRONT_DOOR,
        now: at("2026-11-23T09:00:06"),
      }),
    ).toEqual({ outcome: "refused", reason: "changed" });
    // The Clock out stands.
    expect(await tap("2026-11-23T12:00:00")).toMatchObject({ outcome: "clocked-in" });
  });

  test("Undo of a Clock out is refused once the Employee has clocked in again", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    await tap("2026-11-23T09:00:00");
    const clockOut = await tap("2026-11-23T17:00:00");
    await tap("2026-11-23T17:00:03");

    expect(
      await attendance.undo({
        handle: undoHandle(clockOut),
        kioskId: FRONT_DOOR,
        now: at("2026-11-23T17:00:05"),
      }),
    ).toEqual({ outcome: "refused", reason: "changed" });
    expect(await attendance.onSiteNow(at("2026-11-23T17:00:06"))).toEqual([
      { employeeId: ada.id, name: "Ada", clockIn: at("2026-11-23T17:00:03") },
    ]);
  });

  test("Undo is refused once anything else has changed the Time entry", async () => {
    const db = await createTestDatabase();
    const attendance = createAttendance({ db, timeZone: "Europe/London" });
    const ada = await addEmployee(attendance);
    const clockIn = await tapper(attendance, ada.id)("2026-11-23T09:00:00");
    // Stands in for an Admin's Correction (tickets 11 and 12): any update to
    // the Time entry, even one that knows nothing about Undo.
    await db
      .update(schema.timeEntry)
      .set({ clockIn: at("2026-11-23T08:59:00") })
      .where(eq(schema.timeEntry.employeeId, ada.id));

    expect(
      await attendance.undo({
        handle: undoHandle(clockIn),
        kioskId: FRONT_DOOR,
        now: at("2026-11-23T09:00:05"),
      }),
    ).toEqual({ outcome: "refused", reason: "changed" });
  });

  test("a tap can be undone only once", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    await tap("2026-11-23T09:00:00");
    const clockOut = await tap("2026-11-23T17:00:00");
    const undoClockOut = () =>
      attendance.undo({
        handle: undoHandle(clockOut),
        kioskId: FRONT_DOOR,
        now: at("2026-11-23T17:00:02"),
      });
    expect(await undoClockOut()).toMatchObject({ outcome: "undone" });

    expect(await undoClockOut()).toEqual({ outcome: "refused", reason: "changed" });
    expect(await attendance.onSiteNow(at("2026-11-23T17:00:03"))).toHaveLength(1);
  });

  test("an unknown or malformed handle is refused", async () => {
    const attendance = await createTestAttendance();
    const undo = (handle: string) =>
      attendance.undo({ handle, kioskId: FRONT_DOOR, now: at("2026-11-23T09:00:00") });

    for (const handle of [
      "",
      "nonsense",
      "00000000-0000-4000-8000-0000000000ff.1",
      `${FRONT_DOOR}.x`,
    ]) {
      expect(await undo(handle)).toEqual({ outcome: "refused", reason: "changed" });
    }
  });
});
