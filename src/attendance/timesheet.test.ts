import { describe, expect, test } from "vitest";
import type { Attendance } from "./index";
import { createTestAttendance } from "./testing";

// Europe/London is on GMT in November, so these UTC times are also local times.
const at = (isoLocal: string) => new Date(`${isoLocal}Z`);

const KIOSK_ID = "00000000-0000-4000-8000-000000000001";

async function addEmployee(attendance: Attendance, name: string, pin = "1234") {
  const added = await attendance.addEmployee({ name, pin });
  if (!added.ok) throw new Error(`Couldn't add ${name}: ${added.problems}`);
  return added.employee;
}

/** Taps an Employee at each of these times (UTC instants), in order. */
async function taps(attendance: Attendance, employeeId: string, ...times: Date[]) {
  for (const now of times) {
    const result = await attendance.tap({ employeeId, pin: "1234", kioskId: KIOSK_ID, now });
    if (result.outcome !== "clocked-in" && result.outcome !== "clocked-out") {
      throw new Error(`Tap at ${now.toISOString()} was ${result.outcome}`);
    }
  }
}

async function timesheetOf(attendance: Attendance, employeeId: string, week: string | undefined, now: Date) {
  const timesheet = await attendance.timesheet({ employeeId, week, now });
  if (!timesheet) throw new Error(`No Timesheet for ${employeeId}`);
  return timesheet;
}

const entriesOf = (timesheet: { days: { day: string; entries: { clockIn: Date; clockOut: Date | null; state: string; minutes: number }[] }[] }) =>
  timesheet.days.flatMap((d) =>
    d.entries.map((e) => [d.day, e.clockIn, e.clockOut, e.state, e.minutes]),
  );

describe("Timesheet", () => {
  test("lists every Time entry of the Employee's week with its day, and the week's total", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    const grace = await addEmployee(attendance, "Grace");
    await taps(
      attendance,
      ada.id,
      at("2026-11-23T09:00:00"),
      at("2026-11-23T12:30:00"),
      at("2026-11-23T13:15:00"),
      at("2026-11-23T17:30:00"),
      at("2026-11-26T08:00:00"),
      at("2026-11-26T11:20:00"),
    );
    await taps(attendance, grace.id, at("2026-11-24T09:00:00"), at("2026-11-24T17:00:00"));

    const timesheet = await timesheetOf(attendance, ada.id, "2026-11-25", at("2026-11-28T12:00:00"));

    expect(timesheet.employee).toEqual({ id: ada.id, name: "Ada", deactivated: false });
    expect(timesheet.days.map((d) => d.day)).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
    ]);
    expect(entriesOf(timesheet)).toEqual([
      ["2026-11-23", at("2026-11-23T09:00:00"), at("2026-11-23T12:30:00"), "completed", 210],
      ["2026-11-23", at("2026-11-23T13:15:00"), at("2026-11-23T17:30:00"), "completed", 255],
      ["2026-11-26", at("2026-11-26T08:00:00"), at("2026-11-26T11:20:00"), "completed", 200],
    ]);
    expect(timesheet.totalMinutes).toBe(210 + 255 + 200);
  });

  test("is the week containing now when no week is asked for, with the weeks before and after", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");

    const timesheet = await timesheetOf(attendance, ada.id, undefined, at("2026-11-29T23:59:00"));

    expect(timesheet.week.days[0]).toBe("2026-11-23");
    expect(timesheet.week.previous).toBe("2026-11-16");
    expect(timesheet.week.next).toBe("2026-11-30");
    expect(timesheet.today).toBe("2026-11-29");
  });

  test("shows an On site Time entry counting up to now and a Missed clock-out as nothing", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    await taps(
      attendance,
      ada.id,
      at("2026-11-23T09:00:00"), // left open: a Missed clock-out by Wednesday
      at("2026-11-25T09:00:00"),
      at("2026-11-25T10:00:00"),
      at("2026-11-25T11:00:00"), // On site
    );

    const timesheet = await timesheetOf(attendance, ada.id, undefined, at("2026-11-25T12:30:00"));

    expect(entriesOf(timesheet)).toEqual([
      ["2026-11-23", at("2026-11-23T09:00:00"), null, "missed-clock-out", 0],
      ["2026-11-25", at("2026-11-25T09:00:00"), at("2026-11-25T10:00:00"), "completed", 60],
      ["2026-11-25", at("2026-11-25T11:00:00"), null, "on-site", 90],
    ]);
    expect(timesheet.totalMinutes).toBe(150);
  });

  test("is null for an Employee who doesn't exist", async () => {
    const attendance = await createTestAttendance();
    const now = at("2026-11-25T12:00:00");

    expect(
      await attendance.timesheet({ employeeId: "00000000-0000-4000-8000-00000000abcd", now }),
    ).toBeNull();
    expect(await attendance.timesheet({ employeeId: "not-an-id", now })).toBeNull();
  });

  test("shows a Deactivated Employee's weeks, with or without Time entries", async () => {
    const attendance = await createTestAttendance();
    const grace = await addEmployee(attendance, "Grace");
    await taps(attendance, grace.id, at("2026-11-24T09:00:00"), at("2026-11-24T17:00:00"));
    await attendance.deactivateEmployee(grace.id, at("2026-11-27T12:00:00"));
    const now = at("2026-12-09T12:00:00");

    const withEntries = await timesheetOf(attendance, grace.id, "2026-11-23", now);
    const after = await timesheetOf(attendance, grace.id, "2026-11-30", now);

    expect(withEntries.employee).toEqual({ id: grace.id, name: "Grace", deactivated: true });
    expect(withEntries.totalMinutes).toBe(480);
    expect(after.employee.deactivated).toBe(true);
    expect(after.days.map((d) => [d.day, d.entries.length, d.minutes])).toEqual([
      ["2026-11-30", 0, 0],
      ["2026-12-01", 0, 0],
      ["2026-12-02", 0, 0],
      ["2026-12-03", 0, 0],
      ["2026-12-04", 0, 0],
      ["2026-12-05", 0, 0],
      ["2026-12-06", 0, 0],
    ]);
    expect(after.totalMinutes).toBe(0);
  });

  test("still lists a Deactivated Employee's Voided Time entry, in a week with no other", async () => {
    const attendance = await createTestAttendance();
    const grace = await addEmployee(attendance, "Grace");
    await taps(attendance, grace.id, at("2026-11-24T09:00:00"), at("2026-11-24T17:00:00"));
    const [bogus] = (await timesheetOf(attendance, grace.id, "2026-11-23", at("2026-11-24T18:00:00"))).days[1]
      .entries;
    await attendance.voidTimeEntry({
      timeEntryId: bogus.id,
      reason: "Tapped the wrong name",
      admin: { id: "admin-1", email: "admin@example.com" },
      now: at("2026-11-24T18:00:00"),
    });
    await attendance.deactivateEmployee(grace.id, at("2026-11-27T12:00:00"));

    const timesheet = await timesheetOf(attendance, grace.id, "2026-11-23", at("2026-12-09T12:00:00"));

    expect(timesheet.days[1].entries).toMatchObject([{ id: bogus.id, voided: true, minutes: 0 }]);
    expect(timesheet.totalMinutes).toBe(0);
  });
});

describe("Timesheet and Register agree", () => {
  test("on the days, Time entries and Total for the same Employee, week and now", async () => {
    // Pacific/Auckland is UTC+13 in November, so the week's edges aren't UTC midnight.
    const attendance = await createTestAttendance({ timeZone: "Pacific/Auckland" });
    const ada = await addEmployee(attendance, "Ada");
    const grace = await addEmployee(attendance, "Grace");
    await taps(
      attendance,
      ada.id,
      // Sunday 22 Nov 23:00 to 23:30 local: the week before.
      new Date("2026-11-22T10:00:00Z"),
      new Date("2026-11-22T10:30:00Z"),
      // Monday 23 Nov 00:30 to 01:00 local.
      new Date("2026-11-22T11:30:00Z"),
      new Date("2026-11-22T12:00:00Z"),
      // Tuesday 24 Nov 22:00 to Wednesday 06:15 local: overnight, on Tuesday.
      new Date("2026-11-24T09:00:00Z"),
      new Date("2026-11-24T17:15:00Z"),
      // Thursday 26 Nov 09:00 local, left open: a Missed clock-out by now.
      new Date("2026-11-25T20:00:00Z"),
      // Sunday 29 Nov 09:00 to 09:30:40 local, then 10:00 local and still On site.
      new Date("2026-11-28T20:00:00Z"),
      new Date("2026-11-28T20:30:40Z"),
      new Date("2026-11-28T21:00:00Z"),
    );
    await taps(attendance, grace.id, new Date("2026-11-24T20:00:00Z"), new Date("2026-11-25T04:00:00Z"));
    const now = new Date("2026-11-28T23:45:20Z"); // Sunday 29 Nov 12:45:20 local

    const register = await attendance.register({ week: "2026-11-25", now });
    const timesheet = await timesheetOf(attendance, ada.id, "2026-11-25", now);
    const row = register.rows.find((r) => r.employee.id === ada.id)!;

    // Sunday is 30m 40s plus 2h 45m 20s: exactly 3h 16m.
    expect(timesheet.days.map((d) => d.minutes)).toEqual([30, 495, 0, 0, 0, 0, 196]);
    expect(timesheet.totalMinutes).toBe(721);
    expect(timesheet.totalMinutes).toBe(row.totalMinutes);
    expect(timesheet.days).toEqual(row.cells);
    expect(timesheet.week).toEqual(register.week);
  });
});
