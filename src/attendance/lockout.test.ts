import { describe, expect, test } from "vitest";
import type { Attendance } from "./index";
import { createTestAttendance } from "./testing";

// Europe/London is on GMT in November, so these UTC times are also local times.
const at = (isoLocal: string) => new Date(`${isoLocal}Z`);

const FRONT_DOOR = "00000000-0000-4000-8000-000000000001";
const BACK_DOOR = "00000000-0000-4000-8000-000000000002";

async function addEmployee(attendance: Attendance, name = "Ada", pin = "1234") {
  const added = await attendance.addEmployee({ name, pin });
  if (!added.ok) throw new Error(`Couldn't add ${name}: ${added.problems}`);
  return added.employee;
}

function tapper(attendance: Attendance, employeeId: string, pin = "1234", kioskId = FRONT_DOOR) {
  return (isoLocal: string, tappedPin = pin) =>
    attendance.tap({ employeeId, pin: tappedPin, kioskId, now: at(isoLocal) });
}

/** Taps with a wrong PIN once a second from `isoLocal`, `times` times, and returns the last result. */
async function wrongPins(tap: ReturnType<typeof tapper>, times: number, isoLocal: string) {
  const start = at(isoLocal).getTime();
  let last;
  for (let i = 0; i < times; i++) {
    last = await tap(new Date(start + i * 1000).toISOString().slice(0, -1), "0000");
  }
  return last;
}

describe("PIN lockout", () => {
  test("the 5th consecutive wrong PIN locks the Employee out for 5 minutes", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);

    expect(await wrongPins(tap, 4, "2026-11-23T09:00:00")).toMatchObject({ outcome: "wrong-pin" });
    expect(await tap("2026-11-23T09:00:10", "0000")).toEqual({
      outcome: "locked-out",
      employee: { id: ada.id, name: "Ada" },
      until: at("2026-11-23T09:05:10"),
    });
  });

  test("while locked out, even the right PIN is refused and records nothing", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    await wrongPins(tap, 5, "2026-11-23T09:00:00");

    expect(await tap("2026-11-23T09:04:59")).toEqual({
      outcome: "locked-out",
      employee: { id: ada.id, name: "Ada" },
      until: at("2026-11-23T09:05:04"),
    });
    expect(await attendance.onSiteNow(at("2026-11-23T09:05:00"))).toEqual([]);
  });

  test("ends by itself after 5 minutes, and the Employee can tap again", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    await wrongPins(tap, 5, "2026-11-23T09:00:00");

    expect(await tap("2026-11-23T09:05:04")).toMatchObject({ outcome: "clocked-in" });
  });

  test("after it ends, the Employee has 5 fresh attempts", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    await wrongPins(tap, 5, "2026-11-23T09:00:00");

    expect(await wrongPins(tap, 4, "2026-11-23T09:10:00")).toMatchObject({ outcome: "wrong-pin" });
    expect(await tap("2026-11-23T09:10:30", "0000")).toMatchObject({
      outcome: "locked-out",
      until: at("2026-11-23T09:15:30"),
    });
  });

  test("a right PIN before the 5th wrong one resets the count", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    await wrongPins(tap, 4, "2026-11-23T09:00:00");
    expect(await tap("2026-11-23T09:00:10")).toMatchObject({ outcome: "clocked-in" });

    expect(await wrongPins(tap, 4, "2026-11-23T12:00:00")).toMatchObject({ outcome: "wrong-pin" });
    expect(await tap("2026-11-23T12:00:10")).toMatchObject({ outcome: "clocked-out" });
  });

  test("applies at every Kiosk", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    await wrongPins(tapper(attendance, ada.id, "1234", FRONT_DOOR), 5, "2026-11-23T09:00:00");

    expect(await tapper(attendance, ada.id, "1234", BACK_DOOR)("2026-11-23T09:01:00")).toMatchObject({
      outcome: "locked-out",
      until: at("2026-11-23T09:05:04"),
    });
  });

  test("locks out only that Employee", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada", "1234");
    const grace = await addEmployee(attendance, "Grace", "1234");
    await wrongPins(tapper(attendance, ada.id), 5, "2026-11-23T09:00:00");

    expect(await tapper(attendance, grace.id)("2026-11-23T09:01:00")).toMatchObject({
      outcome: "clocked-in",
      employee: { name: "Grace" },
    });
  });

  test("wrong PINs for one Employee don't count towards another's lockout", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    const grace = await addEmployee(attendance, "Grace");
    await wrongPins(tapper(attendance, ada.id), 4, "2026-11-23T09:00:00");

    expect(await wrongPins(tapper(attendance, grace.id), 4, "2026-11-23T09:01:00")).toMatchObject({
      outcome: "wrong-pin",
    });
  });

  test("doesn't stop an Undo: Undo isn't a PIN attempt", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const clockIn = await tapper(attendance, ada.id, "1234", FRONT_DOOR)("2026-11-23T09:00:00");
    if (clockIn.outcome !== "clocked-in") throw new Error("Expected a Clock in");
    // Someone at the back door gets Ada locked out straight after.
    await wrongPins(tapper(attendance, ada.id, "1234", BACK_DOOR), 5, "2026-11-23T09:00:01");

    expect(
      await attendance.undo({ handle: clockIn.undo, kioskId: FRONT_DOOR, now: at("2026-11-23T09:00:08") }),
    ).toMatchObject({ outcome: "undone", undid: "clock-in" });
  });
});

describe("Lockouts in the admin area", () => {
  test("the Admin sees which Employees are locked out, and until when", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    await addEmployee(attendance, "Grace");
    await wrongPins(tapper(attendance, ada.id), 5, "2026-11-23T09:00:00");

    expect(await attendance.listLockouts(at("2026-11-23T09:01:00"))).toEqual([
      { employeeId: ada.id, until: at("2026-11-23T09:05:04") },
    ]);
  });

  test("an ended lockout isn't listed", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    await wrongPins(tapper(attendance, ada.id), 5, "2026-11-23T09:00:00");

    expect(await attendance.listLockouts(at("2026-11-23T09:05:04"))).toEqual([]);
  });

  test("the Admin clears a lockout, and the Employee can tap at once", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    await wrongPins(tap, 5, "2026-11-23T09:00:00");

    expect(await attendance.clearLockout(ada.id)).toEqual({ ok: true });

    expect(await attendance.listLockouts(at("2026-11-23T09:01:00"))).toEqual([]);
    expect(await tap("2026-11-23T09:01:00")).toMatchObject({ outcome: "clocked-in" });
  });

  test("clearing a lockout also gives back 5 fresh attempts", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const tap = tapper(attendance, ada.id);
    await wrongPins(tap, 4, "2026-11-23T09:00:00");

    await attendance.clearLockout(ada.id);

    expect(await wrongPins(tap, 4, "2026-11-23T09:01:00")).toMatchObject({ outcome: "wrong-pin" });
  });

  test("clearing the lockout of an Employee who doesn't exist is refused", async () => {
    const attendance = await createTestAttendance();

    expect(await attendance.clearLockout("00000000-0000-4000-8000-00000000abcd")).toEqual({
      ok: false,
      problems: ["employee-not-found"],
    });
    expect(await attendance.clearLockout("not-an-id")).toEqual({
      ok: false,
      problems: ["employee-not-found"],
    });
  });

  test("setting a new PIN ends a lockout, so the new PIN works at once", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada", "1234");
    await wrongPins(tapper(attendance, ada.id), 5, "2026-11-23T09:00:00");

    await attendance.setEmployeePin(ada.id, "5678");

    expect(await attendance.listLockouts(at("2026-11-23T09:01:00"))).toEqual([]);
    expect(await tapper(attendance, ada.id, "5678")("2026-11-23T09:01:00")).toMatchObject({
      outcome: "clocked-in",
    });
  });

  test("setting a new PIN forgets the wrong PINs so far", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada", "1234");
    await wrongPins(tapper(attendance, ada.id), 4, "2026-11-23T09:00:00");

    await attendance.setEmployeePin(ada.id, "5678");

    expect(await tapper(attendance, ada.id, "5678")("2026-11-23T09:01:00", "0000")).toMatchObject({
      outcome: "wrong-pin",
    });
  });

  test("a reactivated Employee starts with 5 fresh attempts", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    await wrongPins(tapper(attendance, ada.id), 4, "2026-11-23T09:00:00");
    await attendance.deactivateEmployee(ada.id, at("2026-11-23T10:00:00"));

    await attendance.reactivateEmployee(ada.id);

    expect(await tapper(attendance, ada.id)("2026-12-01T09:00:00", "0000")).toMatchObject({
      outcome: "wrong-pin",
    });
  });
});
