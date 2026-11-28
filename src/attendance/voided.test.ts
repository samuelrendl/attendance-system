import { describe, expect, test } from "vitest";
import type { Attendance, TapResult } from "./index";
import { createTestAttendance } from "./testing";

// Every query that reads Time entries must leave Voided ones out. One test
// per place, so a new query that forgets to is caught.

// Europe/London is on GMT in November, so these UTC times are also local times.
const at = (isoLocal: string) => new Date(`${isoLocal}Z`);

const KIOSK_ID = "00000000-0000-4000-8000-000000000001";
const ADMIN = { id: "admin-1", email: "admin@example.com" };

async function addEmployee(attendance: Attendance, name: string) {
  const added = await attendance.addEmployee({ name, pin: "1234" });
  if (!added.ok) throw new Error(`Couldn't add ${name}: ${added.problems}`);
  return added.employee;
}

async function tap(attendance: Attendance, employeeId: string, isoLocal: string) {
  const result = await attendance.tap({ employeeId, pin: "1234", kioskId: KIOSK_ID, now: at(isoLocal) });
  if (result.outcome !== "clocked-in" && result.outcome !== "clocked-out") {
    throw new Error(`Tap at ${isoLocal} was ${result.outcome}`);
  }
  return result;
}

async function voidEntry(attendance: Attendance, timeEntryId: string, isoLocal: string) {
  const result = await attendance.voidTimeEntry({
    timeEntryId,
    reason: "Tapped the wrong name",
    admin: ADMIN,
    now: at(isoLocal),
  });
  if (!result.ok) throw new Error(`Void was refused: ${result.problems}`);
}

describe("A Voided Time entry", () => {
  test("is Voided, not On site or a Missed clock-out, in the Register and in its Correction history", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const bogus = await tap(attendance, tom.id, "2026-11-23T17:00:00");
    await voidEntry(attendance, bogus.timeEntryId, "2026-11-23T17:05:00");

    // Still open: within 16 hours it would be On site, after them a Missed clock-out.
    for (const now of [at("2026-11-23T17:10:00"), at("2026-11-25T09:00:00")]) {
      const register = await attendance.register({ week: "2026-11-23", now });
      const [monday] = register.rows.find((r) => r.employee.id === tom.id)!.cells;
      expect(monday.entries).toMatchObject([{ id: bogus.timeEntryId, state: "voided", minutes: 0 }]);
      expect(monday.hasMissedClockOut).toBe(false);

      const history = await attendance.correctionHistory({ timeEntryId: bogus.timeEntryId, now });
      expect(history?.timeEntry).toMatchObject({ state: "voided", minutes: 0 });
    }
  });

  test("doesn't make its Employee On site now", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const bogus = await tap(attendance, tom.id, "2026-11-23T17:00:00");

    await voidEntry(attendance, bogus.timeEntryId, "2026-11-23T17:05:00");

    expect(await attendance.onSiteNow(at("2026-11-23T17:10:00"))).toEqual([]);
  });

  test("doesn't show its Employee On site on the Kiosk", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const bogus = await tap(attendance, tom.id, "2026-11-23T17:00:00");

    await voidEntry(attendance, bogus.timeEntryId, "2026-11-23T17:05:00");

    expect(await attendance.listKioskEmployees(at("2026-11-23T17:10:00"))).toEqual([
      { id: tom.id, name: "Tom", onSite: false },
    ]);
  });

  test("isn't clocked out by the next tap, which clocks in afresh", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const bogus = await tap(attendance, tom.id, "2026-11-23T17:00:00");
    await voidEntry(attendance, bogus.timeEntryId, "2026-11-23T17:05:00");

    const next = await tap(attendance, tom.id, "2026-11-23T17:10:00");

    expect(next).toMatchObject({ outcome: "clocked-in", minutesToday: 0 });
    expect(next.timeEntryId).not.toBe(bogus.timeEntryId);
  });

  test("doesn't count towards the hours today a tap shows", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    await tap(attendance, tom.id, "2026-11-23T08:00:00");
    const morning = await tap(attendance, tom.id, "2026-11-23T12:00:00");
    await voidEntry(attendance, morning.timeEntryId, "2026-11-23T12:30:00");
    await tap(attendance, tom.id, "2026-11-23T13:00:00");

    expect(await tap(attendance, tom.id, "2026-11-23T14:00:00")).toMatchObject({
      outcome: "clocked-out",
      minutesToday: 60,
    });
  });

  test("doesn't stop an Undo of a Clock out by being a later Time entry", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    await tap(attendance, tom.id, "2026-11-23T09:00:00");
    const clockOut: TapResult = await tap(attendance, tom.id, "2026-11-23T17:00:00");
    if (clockOut.outcome !== "clocked-out") throw new Error(`Tap was ${clockOut.outcome}`);
    // Tom taps again by mistake, clocking in a later Time entry, and the Admin voids it.
    const later = await tap(attendance, tom.id, "2026-11-23T17:00:01");
    await voidEntry(attendance, later.timeEntryId, "2026-11-23T17:00:03");

    expect(
      await attendance.undo({ handle: clockOut.undo, kioskId: KIOSK_ID, now: at("2026-11-23T17:00:05") }),
    ).toMatchObject({ outcome: "undone", undid: "clock-out" });
  });

  test("can't be reopened by an Undo of the tap that made it: voiding refuses the Undo", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const bogus = await tap(attendance, tom.id, "2026-11-23T17:00:00");
    await voidEntry(attendance, bogus.timeEntryId, "2026-11-23T17:00:03");

    expect(
      await attendance.undo({ handle: bogus.undo, kioskId: KIOSK_ID, now: at("2026-11-23T17:00:05") }),
    ).toEqual({ outcome: "refused", reason: "changed" });
  });

  test("isn't a Missed clock-out waiting in Needs correction", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const bogus = await tap(attendance, tom.id, "2026-11-23T17:00:00");

    await voidEntry(attendance, bogus.timeEntryId, "2026-11-23T17:05:00");

    expect(await attendance.needsCorrection(at("2026-11-25T09:00:00"))).toEqual([]);
  });

  test("doesn't count in the Register cell's flags, though the cell still lists it", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const bogus = await tap(attendance, tom.id, "2026-11-23T17:00:00");
    await voidEntry(attendance, bogus.timeEntryId, "2026-11-23T17:05:00");

    const register = await attendance.register({ week: "2026-11-23", now: at("2026-11-25T09:00:00") });
    const monday = register.rows[0].cells[0];

    expect(monday).toMatchObject({
      span: null,
      minutes: 0,
      entryCount: 0,
      severalEntries: false,
      hasMissedClockOut: false,
      hasCorrectedEntry: false,
    });
    expect(monday.entries).toMatchObject([{ id: bogus.timeEntryId, voided: true, minutes: 0 }]);
  });
});

test("Tom's day: void the bogus 17:00 Clock in, add 08:00–17:00, and the Register cell and Timesheet total are right", async () => {
  const attendance = await createTestAttendance();
  const tom = await addEmployee(attendance, "Tom");
  // Tom forgot to Clock in at 08:00, and his tap on the way out at 17:00 clocked him in.
  const bogus = await tap(attendance, tom.id, "2026-11-23T17:00:00");
  // On Tuesday, Monday's open Time entry is a Missed clock-out by the time he arrives.
  await tap(attendance, tom.id, "2026-11-24T09:30:00");
  await tap(attendance, tom.id, "2026-11-24T17:00:00");
  // On Wednesday morning the Admin sees Monday's Missed clock-out.
  const now = at("2026-11-25T09:00:00");
  expect((await attendance.needsCorrection(now)).map((m) => m.timeEntryId)).toEqual([bogus.timeEntryId]);

  expect(
    await attendance.voidTimeEntry({
      timeEntryId: bogus.timeEntryId,
      reason: "Tapped on the way out; never clocked in",
      admin: ADMIN,
      now,
    }),
  ).toEqual({ ok: true });
  const added = await attendance.addTimeEntry({
    employeeId: tom.id,
    clockIn: at("2026-11-23T08:00:00"),
    clockOut: at("2026-11-23T17:00:00"),
    reason: "Forgot to clock in; worked 08:00–17:00",
    admin: ADMIN,
    now,
  });
  if (!added.ok) throw new Error(`Add was refused: ${added.problems}`);

  const register = await attendance.register({ week: "2026-11-23", now });
  const [row] = register.rows;
  const monday = row.cells[0];
  expect(monday).toMatchObject({
    day: "2026-11-23",
    span: { from: at("2026-11-23T08:00:00"), to: at("2026-11-23T17:00:00") },
    minutes: 9 * 60,
    entryCount: 1,
    severalEntries: false,
    hasMissedClockOut: false,
    hasCorrectedEntry: true,
  });
  expect(monday.entries.map((entry) => [entry.clockIn, entry.voided, entry.minutes, entry.correction?.reason])).toEqual([
    [at("2026-11-23T08:00:00"), false, 9 * 60, "Forgot to clock in; worked 08:00–17:00"],
    [at("2026-11-23T17:00:00"), true, 0, "Tapped on the way out; never clocked in"],
  ]);
  expect(row.totalMinutes).toBe(9 * 60 + 7 * 60 + 30);
  expect(await attendance.needsCorrection(now)).toEqual([]);

  const timesheet = await attendance.timesheet({ employeeId: tom.id, week: "2026-11-23", now });
  expect(timesheet?.totalMinutes).toBe(9 * 60 + 7 * 60 + 30);
  expect(timesheet?.days[0]).toEqual(monday);
});
