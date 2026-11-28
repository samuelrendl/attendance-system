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

async function cellOf(
  attendance: Attendance,
  employeeId: string,
  day: string,
  now: Date,
) {
  const register = await attendance.register({ week: day, now });
  const row = register.rows.find((r) => r.employee.id === employeeId);
  const cell = row?.cells.find((c) => c.day === day);
  if (!cell) throw new Error(`No cell for ${employeeId} on ${day}`);
  return cell;
}

describe("Register cell", () => {
  test("two Time entries with a lunch gap: the span, the hours worked and a marker for several entries", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    await taps(
      attendance,
      ada.id,
      at("2026-11-23T09:00:00"),
      at("2026-11-23T12:30:00"),
      at("2026-11-23T13:15:00"),
      at("2026-11-23T17:30:00"),
    );

    const cell = await cellOf(attendance, ada.id, "2026-11-23", at("2026-11-23T20:00:00"));

    expect(cell.span).toEqual({ from: at("2026-11-23T09:00:00"), to: at("2026-11-23T17:30:00") });
    expect(cell.minutes).toBe(7 * 60 + 45);
    expect(cell.entryCount).toBe(2);
    expect(cell.severalEntries).toBe(true);
    expect(cell.entries).toEqual([
      {
        id: expect.any(String),
        clockIn: at("2026-11-23T09:00:00"),
        clockOut: at("2026-11-23T12:30:00"),
        state: "completed",
        minutes: 3 * 60 + 30,
        voided: false,
        correction: null,
      },
      {
        id: expect.any(String),
        clockIn: at("2026-11-23T13:15:00"),
        clockOut: at("2026-11-23T17:30:00"),
        state: "completed",
        minutes: 4 * 60 + 15,
        voided: false,
        correction: null,
      },
    ]);
  });

  test("a single Time entry has no marker", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    await taps(attendance, ada.id, at("2026-11-24T08:00:00"), at("2026-11-24T16:00:00"));

    const cell = await cellOf(attendance, ada.id, "2026-11-24", at("2026-11-24T20:00:00"));

    expect(cell.span).toEqual({ from: at("2026-11-24T08:00:00"), to: at("2026-11-24T16:00:00") });
    expect(cell.minutes).toBe(8 * 60);
    expect(cell.severalEntries).toBe(false);
    expect(cell.hasMissedClockOut).toBe(false);
  });

  test("a day without Time entries is empty", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");

    const cell = await cellOf(attendance, ada.id, "2026-11-25", at("2026-11-25T12:00:00"));

    expect(cell).toEqual({
      day: "2026-11-25",
      entries: [],
      span: null,
      minutes: 0,
      entryCount: 0,
      severalEntries: false,
      hasMissedClockOut: false,
      hasCorrectedEntry: false,
    });
  });

  test("an On site Employee's span ends now, and their hours count up to now", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    await taps(
      attendance,
      ada.id,
      at("2026-11-23T08:30:00"),
      at("2026-11-23T12:00:00"),
      at("2026-11-23T12:45:00"),
    );

    const atTwo = await cellOf(attendance, ada.id, "2026-11-23", at("2026-11-23T14:00:30"));
    const atThree = await cellOf(attendance, ada.id, "2026-11-23", at("2026-11-23T15:00:30"));

    expect(atTwo.span).toEqual({ from: at("2026-11-23T08:30:00"), to: "now" });
    expect(atTwo.minutes).toBe(3 * 60 + 30 + 75);
    expect(atThree.minutes).toBe(3 * 60 + 30 + 135);
    expect(atTwo.entries.map((e) => e.state)).toEqual(["completed", "on-site"]);
    expect(atTwo.hasMissedClockOut).toBe(false);
  });

  test("a Missed clock-out's span ends unknown, and only completed Time entries count", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    await taps(
      attendance,
      ada.id,
      at("2026-11-23T08:00:00"),
      at("2026-11-23T12:00:00"),
      at("2026-11-23T13:00:00"),
    );

    const cell = await cellOf(attendance, ada.id, "2026-11-23", at("2026-11-24T09:00:00"));

    expect(cell.span).toEqual({ from: at("2026-11-23T08:00:00"), to: "unknown" });
    expect(cell.minutes).toBe(4 * 60);
    expect(cell.hasMissedClockOut).toBe(true);
    expect(cell.entries.map((e) => [e.state, e.minutes])).toEqual([
      ["completed", 240],
      ["missed-clock-out", 0],
    ]);
  });

  test("an overnight Time entry is counted on its Clock in day", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    await taps(attendance, ada.id, at("2026-11-24T22:00:00"), at("2026-11-25T06:15:00"));

    const now = at("2026-11-25T12:00:00");
    const tuesday = await cellOf(attendance, ada.id, "2026-11-24", now);
    const wednesday = await cellOf(attendance, ada.id, "2026-11-25", now);

    expect(tuesday.span).toEqual({ from: at("2026-11-24T22:00:00"), to: at("2026-11-25T06:15:00") });
    expect(tuesday.minutes).toBe(8 * 60 + 15);
    expect(wednesday.span).toBeNull();
    expect(wednesday.minutes).toBe(0);
  });

  test("hours add up the Time entries' exact durations and round down once", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    await taps(
      attendance,
      ada.id,
      at("2026-11-23T09:00:40"),
      at("2026-11-23T09:30:20"),
      at("2026-11-23T10:00:40"),
      at("2026-11-23T10:30:20"),
    );

    const cell = await cellOf(attendance, ada.id, "2026-11-23", at("2026-11-23T12:00:00"));

    // Each Time entry is 29m 40s: it shows 29 minutes, but the day is 59m 20s.
    expect(cell.entries.map((e) => e.minutes)).toEqual([29, 29]);
    expect(cell.minutes).toBe(59);
  });
});

describe("Register week", () => {
  test("runs Monday to Sunday around the day asked for, with the weeks before and after", async () => {
    const attendance = await createTestAttendance();

    const register = await attendance.register({ week: "2026-11-26", now: at("2026-12-02T12:00:00") });

    expect(register.week).toEqual({
      days: [
        "2026-11-23",
        "2026-11-24",
        "2026-11-25",
        "2026-11-26",
        "2026-11-27",
        "2026-11-28",
        "2026-11-29",
      ],
      previous: "2026-11-16",
      next: "2026-11-30",
    });
    expect(register.today).toBe("2026-12-02");
  });

  test("is the week containing now when no week is asked for", async () => {
    const attendance = await createTestAttendance();

    const register = await attendance.register({ now: at("2026-11-29T23:59:00") });

    expect(register.week.days[0]).toBe("2026-11-23");
    expect(register.today).toBe("2026-11-29");
  });

  test("starts and ends at midnight in the workplace time zone", async () => {
    // Pacific/Auckland is UTC+13 in November.
    const attendance = await createTestAttendance({ timeZone: "Pacific/Auckland" });
    const ada = await addEmployee(attendance, "Ada");
    await taps(
      attendance,
      ada.id,
      // Sunday 22 Nov 23:00 to 23:30 local: the week before.
      new Date("2026-11-22T10:00:00Z"),
      new Date("2026-11-22T10:30:00Z"),
      // Monday 23 Nov 00:30 to 01:00 local (still Sunday in UTC).
      new Date("2026-11-22T11:30:00Z"),
      new Date("2026-11-22T12:00:00Z"),
      // Sunday 29 Nov 23:00 to 23:45 local.
      new Date("2026-11-29T10:00:00Z"),
      new Date("2026-11-29T10:45:00Z"),
      // Monday 30 Nov 00:15 to 00:30 local: the week after.
      new Date("2026-11-29T11:15:00Z"),
      new Date("2026-11-29T11:30:00Z"),
    );

    const register = await attendance.register({
      week: "2026-11-23",
      now: new Date("2026-12-01T00:00:00Z"),
    });

    const [row] = register.rows;
    expect(row.cells.map((c) => c.minutes)).toEqual([30, 0, 0, 0, 0, 0, 45]);
    expect(row.totalMinutes).toBe(75);
  });
});

describe("Register rows", () => {
  test("the Total adds up the week's exact durations and rounds down once", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    await taps(
      attendance,
      ada.id,
      at("2026-11-23T09:00:00"),
      at("2026-11-23T09:30:30"),
      at("2026-11-24T09:00:00"),
      at("2026-11-24T09:30:30"),
    );

    const register = await attendance.register({ week: "2026-11-23", now: at("2026-11-25T12:00:00") });

    // Each day is 30m 30s: it shows 30 minutes, but the week is 61 minutes.
    const [row] = register.rows;
    expect(row.cells.map((c) => c.minutes)).toEqual([30, 30, 0, 0, 0, 0, 0]);
    expect(row.totalMinutes).toBe(61);
  });

  test("each Employee's Total sums their week", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    const grace = await addEmployee(attendance, "Grace");
    await taps(
      attendance,
      ada.id,
      at("2026-11-23T09:00:00"),
      at("2026-11-23T17:00:00"),
      at("2026-11-24T09:00:00"),
      at("2026-11-24T12:30:00"),
      at("2026-11-29T10:00:00"),
      at("2026-11-29T11:15:00"),
      // The next Monday is a different week.
      at("2026-11-30T09:00:00"),
      at("2026-11-30T17:00:00"),
    );
    await taps(attendance, grace.id, at("2026-11-25T07:00:00"), at("2026-11-25T15:30:00"));

    const register = await attendance.register({ week: "2026-11-23", now: at("2026-12-01T12:00:00") });

    expect(
      register.rows.map((r) => [r.employee.name, r.cells.map((c) => c.minutes), r.totalMinutes]),
    ).toEqual([
      ["Ada", [480, 210, 0, 0, 0, 0, 75], 765],
      ["Grace", [0, 0, 510, 0, 0, 0, 0], 510],
    ]);
  });

  test("a weekly Total counts an On site Employee up to now and a Missed clock-out as nothing", async () => {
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

    const register = await attendance.register({ now: at("2026-11-25T12:30:00") });

    expect(register.rows[0].totalMinutes).toBe(60 + 90);
  });

  test("lists every active Employee by name, even without Time entries", async () => {
    const attendance = await createTestAttendance();
    await addEmployee(attendance, "Grace");
    await addEmployee(attendance, "Ada");

    const register = await attendance.register({ now: at("2026-11-23T12:00:00") });

    expect(register.rows.map((r) => r.employee)).toEqual([
      { id: expect.any(String), name: "Ada", deactivated: false },
      { id: expect.any(String), name: "Grace", deactivated: false },
    ]);
    expect(register.rows[0].cells).toHaveLength(7);
    expect(register.rows[0].totalMinutes).toBe(0);
  });

  test("lists a Deactivated Employee only in weeks where they have a Time entry", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    const grace = await addEmployee(attendance, "Grace");
    await taps(attendance, grace.id, at("2026-11-24T09:00:00"), at("2026-11-24T17:00:00"));
    await attendance.deactivateEmployee(grace.id, at("2026-11-27T12:00:00"));

    const now = at("2026-12-09T12:00:00");
    const withEntries = await attendance.register({ week: "2026-11-23", now });
    const before = await attendance.register({ week: "2026-11-16", now });
    const after = await attendance.register({ week: "2026-11-30", now });

    expect(
      withEntries.rows.map((r) => [r.employee.name, r.employee.deactivated, r.totalMinutes]),
    ).toEqual([
      ["Ada", false, 0],
      ["Grace", true, 480],
    ]);
    expect(before.rows.map((r) => r.employee.id)).toEqual([ada.id]);
    expect(after.rows.map((r) => r.employee.id)).toEqual([ada.id]);
  });

  test("doesn't list a Deactivated Employee in a week whose only Time entry is Voided", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    const grace = await addEmployee(attendance, "Grace");
    await taps(attendance, grace.id, at("2026-11-24T09:00:00"), at("2026-11-24T17:00:00"));
    const [bogus] = (await cellOf(attendance, grace.id, "2026-11-24", at("2026-11-24T18:00:00"))).entries;
    const voided = await attendance.voidTimeEntry({
      timeEntryId: bogus.id,
      reason: "Tapped the wrong name",
      admin: { id: "admin-1", email: "admin@example.com" },
      now: at("2026-11-24T18:00:00"),
    });
    expect(voided).toEqual({ ok: true });
    await attendance.deactivateEmployee(grace.id, at("2026-11-27T12:00:00"));

    const register = await attendance.register({ week: "2026-11-23", now: at("2026-12-09T12:00:00") });

    expect(register.rows.map((r) => r.employee.id)).toEqual([ada.id]);
  });
});
