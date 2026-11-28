import { describe, expect, test } from "vitest";
import type { Attendance } from "./index";
import { createTestAttendance } from "./testing";

// Europe/London is on GMT in November, so these UTC times are also local times.
const at = (isoLocal: string) => new Date(`${isoLocal}Z`);

const KIOSK_ID = "00000000-0000-4000-8000-000000000001";
const ADMIN = { id: "admin-1", email: "admin@example.com" };

async function addEmployee(attendance: Attendance, name = "Ada") {
  const added = await attendance.addEmployee({ name, pin: "1234" });
  if (!added.ok) throw new Error(`Couldn't add ${name}: ${added.problems}`);
  return added.employee;
}

/** Taps an Employee at each of these times, in order, and returns the Time entries the taps touched. */
async function taps(attendance: Attendance, employeeId: string, ...isoLocals: string[]) {
  const entryIds: string[] = [];
  for (const isoLocal of isoLocals) {
    const result = await attendance.tap({ employeeId, pin: "1234", kioskId: KIOSK_ID, now: at(isoLocal) });
    if (result.outcome !== "clocked-in" && result.outcome !== "clocked-out") {
      throw new Error(`Tap at ${isoLocal} was ${result.outcome}`);
    }
    if (!entryIds.includes(result.timeEntryId)) entryIds.push(result.timeEntryId);
  }
  return entryIds;
}

async function cellOf(attendance: Attendance, employeeId: string, day: string, now: Date) {
  const register = await attendance.register({ week: day, now });
  const row = register.rows.find((r) => r.employee.id === employeeId);
  const cell = row?.cells.find((c) => c.day === day);
  if (!cell) throw new Error(`No cell for ${employeeId} on ${day}`);
  return cell;
}

describe("Correcting a Time entry's times", () => {
  test("setting a Clock out on a Missed clock-out closes it, and the Register counts its hours", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [missed] = await taps(attendance, ada.id, "2026-11-23T09:00:00");
    const now = at("2026-11-24T10:00:00");
    expect(await cellOf(attendance, ada.id, "2026-11-23", now)).toMatchObject({
      hasMissedClockOut: true,
      minutes: 0,
    });

    const result = await attendance.changeTimes({
      timeEntryId: missed,
      clockOut: at("2026-11-23T17:30:00"),
      reason: "Forgot to clock out; left at 17:30",
      admin: ADMIN,
      now,
    });

    expect(result).toMatchObject({ ok: true });
    const cell = await cellOf(attendance, ada.id, "2026-11-23", now);
    expect(cell.span).toEqual({ from: at("2026-11-23T09:00:00"), to: at("2026-11-23T17:30:00") });
    expect(cell.minutes).toBe(8 * 60 + 30);
    expect(cell.hasMissedClockOut).toBe(false);
  });

  test("the Correction history shows each change: before, after, reason, Admin and time, oldest first", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [entry] = await taps(attendance, ada.id, "2026-11-23T09:05:00", "2026-11-23T17:00:00");

    await attendance.changeTimes({
      timeEntryId: entry,
      clockIn: at("2026-11-23T08:30:00"),
      reason: "  Opened up early  ",
      admin: ADMIN,
      now: at("2026-11-23T18:00:00"),
    });
    await attendance.changeTimes({
      timeEntryId: entry,
      clockIn: at("2026-11-23T08:45:00"),
      clockOut: at("2026-11-23T17:15:00"),
      reason: "Checked the CCTV",
      admin: ADMIN,
      now: at("2026-11-24T09:00:00"),
    });

    const detail = await attendance.correctionHistory({
      timeEntryId: entry,
      now: at("2026-11-24T10:00:00"),
    });

    expect(detail?.timeEntry).toEqual({
      id: entry,
      employee: { id: ada.id, name: "Ada" },
      clockIn: at("2026-11-23T08:45:00"),
      clockOut: at("2026-11-23T17:15:00"),
      state: "completed",
      minutes: 8 * 60 + 30,
      voided: false,
    });
    expect(detail?.corrections).toEqual([
      {
        id: expect.any(String),
        kind: "change",
        before: { clockIn: at("2026-11-23T09:05:00"), clockOut: at("2026-11-23T17:00:00"), voided: false },
        after: { clockIn: at("2026-11-23T08:30:00"), clockOut: at("2026-11-23T17:00:00"), voided: false },
        reason: "Opened up early",
        admin: ADMIN,
        madeAt: at("2026-11-23T18:00:00"),
      },
      {
        id: expect.any(String),
        kind: "change",
        before: { clockIn: at("2026-11-23T08:30:00"), clockOut: at("2026-11-23T17:00:00"), voided: false },
        after: { clockIn: at("2026-11-23T08:45:00"), clockOut: at("2026-11-23T17:15:00"), voided: false },
        reason: "Checked the CCTV",
        admin: ADMIN,
        madeAt: at("2026-11-24T09:00:00"),
      },
    ]);
  });

  test("a Time entry that was never corrected has an empty history, and an unknown one has none", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [entry] = await taps(attendance, ada.id, "2026-11-23T09:00:00");
    const now = at("2026-11-23T10:00:00");

    expect(await attendance.correctionHistory({ timeEntryId: entry, now })).toMatchObject({
      timeEntry: { state: "on-site", clockOut: null, minutes: 60 },
      corrections: [],
    });
    expect(
      await attendance.correctionHistory({ timeEntryId: "00000000-0000-4000-8000-0000000000ff", now }),
    ).toBeNull();
    expect(await attendance.correctionHistory({ timeEntryId: "not-a-uuid", now })).toBeNull();
  });
});

/** A Time entry's times and Correction history, to check that a refused Correction changed nothing. */
async function snapshot(attendance: Attendance, timeEntryId: string) {
  const detail = await attendance.correctionHistory({ timeEntryId, now: at("2026-11-30T00:00:00") });
  return { clockIn: detail?.timeEntry.clockIn, clockOut: detail?.timeEntry.clockOut, corrections: detail?.corrections };
}

describe("A Correction is refused, and changes nothing,", () => {
  test("without a reason", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [entry] = await taps(attendance, ada.id, "2026-11-23T09:00:00", "2026-11-23T17:00:00");
    const before = await snapshot(attendance, entry);

    for (const reason of ["", "  \n\t"]) {
      expect(
        await attendance.changeTimes({
          timeEntryId: entry,
          clockOut: at("2026-11-23T17:30:00"),
          reason,
          admin: ADMIN,
          now: at("2026-11-23T18:00:00"),
        }),
      ).toEqual({ ok: false, problems: ["reason-missing"] });
    }
    expect(await snapshot(attendance, entry)).toEqual(before);
  });

  test("when its Clock out isn't after its Clock in, whichever of the two it changes", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [entry] = await taps(attendance, ada.id, "2026-11-23T09:00:00", "2026-11-23T17:00:00");
    const before = await snapshot(attendance, entry);
    const correct = (times: { clockIn?: Date; clockOut?: Date }) =>
      attendance.changeTimes({
        timeEntryId: entry,
        ...times,
        reason: "Typo",
        admin: ADMIN,
        now: at("2026-11-23T18:00:00"),
      });
    const refused = { ok: false, problems: ["clock-out-not-after-clock-in"] };

    expect(await correct({ clockOut: at("2026-11-23T09:00:00") })).toEqual(refused);
    expect(await correct({ clockOut: at("2026-11-23T08:59:00") })).toEqual(refused);
    expect(await correct({ clockIn: at("2026-11-23T17:00:00") })).toEqual(refused);
    expect(
      await correct({ clockIn: at("2026-11-23T12:00:00"), clockOut: at("2026-11-23T11:00:00") }),
    ).toEqual(refused);
    expect(await snapshot(attendance, entry)).toEqual(before);
  });

  test("when its Clock in or Clock out would be in the future; up to now is fine", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [entry] = await taps(attendance, ada.id, "2026-11-23T09:00:00", "2026-11-23T17:00:00");
    const before = await snapshot(attendance, entry);
    const now = at("2026-11-23T18:00:00");
    const correct = (times: { clockIn?: Date; clockOut?: Date }) =>
      attendance.changeTimes({ timeEntryId: entry, ...times, reason: "Typo", admin: ADMIN, now });
    const refused = { ok: false, problems: ["in-the-future"] };

    expect(await correct({ clockOut: at("2026-11-23T18:00:01") })).toEqual(refused);
    expect(
      await correct({ clockIn: at("2026-11-23T18:30:00"), clockOut: at("2026-11-23T19:00:00") }),
    ).toEqual(refused);
    expect(await snapshot(attendance, entry)).toEqual(before);

    expect(await correct({ clockOut: now })).toEqual({ ok: true });
  });

  test("when an open Time entry's Clock in would be in the future", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [entry] = await taps(attendance, ada.id, "2026-11-23T09:00:00");

    expect(
      await attendance.changeTimes({
        timeEntryId: entry,
        clockIn: at("2026-11-23T10:30:00"),
        reason: "Typo",
        admin: ADMIN,
        now: at("2026-11-23T10:00:00"),
      }),
    ).toEqual({ ok: false, problems: ["in-the-future"] });
  });

  test("with every problem at once, when it has no reason and impossible times", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [entry] = await taps(attendance, ada.id, "2026-11-23T09:00:00", "2026-11-23T17:00:00");

    expect(
      await attendance.changeTimes({
        timeEntryId: entry,
        clockOut: at("2026-11-23T08:00:00"),
        reason: "",
        admin: ADMIN,
        now: at("2026-11-23T18:00:00"),
      }),
    ).toEqual({ ok: false, problems: ["reason-missing", "clock-out-not-after-clock-in"] });
  });

  test("when it would overlap another of the Employee's Time entries; touching is fine", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    const bob = await addEmployee(attendance, "Bob");
    const [morning, afternoon] = await taps(
      attendance,
      ada.id,
      "2026-11-23T09:00:00",
      "2026-11-23T12:00:00",
      "2026-11-23T13:00:00",
      "2026-11-23T17:00:00",
    );
    // Another Employee's Time entries never get in the way.
    await taps(attendance, bob.id, "2026-11-23T08:00:00", "2026-11-23T18:00:00");
    const before = await snapshot(attendance, morning);
    const correct = (timeEntryId: string, times: { clockIn?: Date; clockOut?: Date }) =>
      attendance.changeTimes({
        timeEntryId,
        ...times,
        reason: "Checked the rota",
        admin: ADMIN,
        now: at("2026-11-23T18:00:00"),
      });
    const overlap = { ok: false, problems: ["overlap"] };

    expect(await correct(morning, { clockOut: at("2026-11-23T13:30:00") })).toEqual(overlap);
    expect(await correct(afternoon, { clockIn: at("2026-11-23T11:59:00") })).toEqual(overlap);
    expect(
      await correct(morning, { clockIn: at("2026-11-23T12:30:00"), clockOut: at("2026-11-23T18:00:00") }),
    ).toEqual(overlap);
    expect(
      await correct(afternoon, { clockIn: at("2026-11-23T08:00:00"), clockOut: at("2026-11-23T18:00:00") }),
    ).toEqual(overlap);
    expect(await snapshot(attendance, morning)).toEqual(before);

    expect(await correct(morning, { clockOut: at("2026-11-23T13:00:00") })).toEqual({ ok: true });
  });

  test("when it would overlap the Employee's On site Time entry, which runs until now", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [morning] = await taps(
      attendance,
      ada.id,
      "2026-11-23T09:00:00",
      "2026-11-23T12:00:00",
      "2026-11-23T13:00:00",
    );
    const correct = (clockOut: string) =>
      attendance.changeTimes({
        timeEntryId: morning,
        clockOut: at(clockOut),
        reason: "Lunch was later",
        admin: ADMIN,
        now: at("2026-11-23T15:00:00"),
      });

    expect(await correct("2026-11-23T14:00:00")).toEqual({ ok: false, problems: ["overlap"] });
    expect(await correct("2026-11-23T12:45:00")).toEqual({ ok: true });
  });

  test("when closing a Missed clock-out would overlap a later Time entry, but not because of the Missed clock-out's unknown end", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [missed, tuesday] = await taps(
      attendance,
      ada.id,
      "2026-11-23T09:00:00",
      // A Missed clock-out by now, so this clocks in afresh.
      "2026-11-24T08:00:00",
      "2026-11-24T17:00:00",
    );
    const correct = (timeEntryId: string, times: { clockIn?: Date; clockOut?: Date }) =>
      attendance.changeTimes({
        timeEntryId,
        ...times,
        reason: "Fixed from the paper rota",
        admin: ADMIN,
        now: at("2026-11-24T18:00:00"),
      });

    expect(await correct(tuesday, { clockIn: at("2026-11-24T07:30:00") })).toEqual({ ok: true });
    expect(await correct(missed, { clockOut: at("2026-11-24T10:00:00") })).toEqual({
      ok: false,
      problems: ["overlap"],
    });
    expect(await correct(missed, { clockIn: at("2026-11-24T09:00:00") })).toEqual({
      ok: false,
      problems: ["overlap"],
    });
    expect(await correct(missed, { clockOut: at("2026-11-23T17:00:00") })).toEqual({ ok: true });
  });
});

describe("A Correction is refused for a Time entry that can't be corrected:", () => {
  test("an unknown Time entry", async () => {
    const attendance = await createTestAttendance();
    for (const timeEntryId of ["00000000-0000-4000-8000-0000000000ff", "not-a-uuid"]) {
      expect(
        await attendance.changeTimes({
          timeEntryId,
          clockOut: at("2026-11-23T17:00:00"),
          reason: "Left at five",
          admin: ADMIN,
          now: at("2026-11-23T18:00:00"),
        }),
      ).toEqual({ ok: false, problems: ["time-entry-not-found"] });
    }
  });

  test("a Voided Time entry, which can't be changed or voided again", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [entry] = await taps(attendance, ada.id, "2026-11-23T09:00:00", "2026-11-23T17:00:00");
    await attendance.voidTimeEntry({
      timeEntryId: entry,
      reason: "Tapped the wrong name",
      admin: ADMIN,
      now: at("2026-11-23T18:00:00"),
    });
    const before = await snapshot(attendance, entry);

    expect(
      await attendance.changeTimes({
        timeEntryId: entry,
        clockOut: at("2026-11-23T17:30:00"),
        reason: "Left later",
        admin: ADMIN,
        now: at("2026-11-23T19:00:00"),
      }),
    ).toEqual({ ok: false, problems: ["time-entry-voided"] });
    expect(
      await attendance.voidTimeEntry({
        timeEntryId: entry,
        reason: "Still wrong",
        admin: ADMIN,
        now: at("2026-11-23T19:00:00"),
      }),
    ).toEqual({ ok: false, problems: ["time-entry-voided"] });
    expect(await snapshot(attendance, entry)).toEqual(before);
  });

  test("new times that are its current ones", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [entry] = await taps(attendance, ada.id, "2026-11-23T09:00:00", "2026-11-23T17:00:00");

    for (const times of [
      {},
      { clockIn: at("2026-11-23T09:00:00") },
      { clockIn: at("2026-11-23T09:00:00"), clockOut: at("2026-11-23T17:00:00") },
    ]) {
      expect(
        await attendance.changeTimes({
          timeEntryId: entry,
          ...times,
          reason: "Just checking",
          admin: ADMIN,
          now: at("2026-11-23T18:00:00"),
        }),
      ).toEqual({ ok: false, problems: ["no-change"] });
    }
    expect((await snapshot(attendance, entry)).corrections).toEqual([]);
  });
});

test("a Correction refuses a pending Undo of the tap that made the Time entry", async () => {
  const attendance = await createTestAttendance();
  const ada = await addEmployee(attendance);
  const tapped = await attendance.tap({
    employeeId: ada.id,
    pin: "1234",
    kioskId: KIOSK_ID,
    now: at("2026-11-23T09:00:00"),
  });
  if (tapped.outcome !== "clocked-in") throw new Error(`Tap was ${tapped.outcome}`);
  await attendance.changeTimes({
    timeEntryId: tapped.timeEntryId,
    clockIn: at("2026-11-23T08:55:00"),
    reason: "Arrived before the Kiosk was on",
    admin: ADMIN,
    now: at("2026-11-23T09:00:03"),
  });

  expect(
    await attendance.undo({ handle: tapped.undo, kioskId: KIOSK_ID, now: at("2026-11-23T09:00:05") }),
  ).toEqual({ outcome: "refused", reason: "changed" });
  expect(await attendance.onSiteNow(at("2026-11-23T09:00:06"))).toMatchObject([
    { employeeId: ada.id, clockIn: at("2026-11-23T08:55:00") },
  ]);
});

describe("Corrected Time entries in the Register", () => {
  test("carry a marker with the latest Correction's reason, and so does their cell", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    const [morning, afternoon] = await taps(
      attendance,
      ada.id,
      "2026-11-23T09:00:00",
      "2026-11-23T12:00:00",
      "2026-11-23T13:00:00",
      "2026-11-23T17:00:00",
      "2026-11-24T09:00:00",
      "2026-11-24T17:00:00",
    );
    const correct = (timeEntryId: string, clockOut: string, reason: string, now: string) =>
      attendance.changeTimes({ timeEntryId, clockOut: at(clockOut), reason, admin: ADMIN, now: at(now) });
    await correct(afternoon, "2026-11-23T17:30:00", "Stayed to lock up", "2026-11-23T18:00:00");
    await correct(afternoon, "2026-11-23T17:45:00", "Checked the alarm log", "2026-11-23T19:00:00");

    const now = at("2026-11-24T18:00:00");
    const monday = await cellOf(attendance, ada.id, "2026-11-23", now);
    expect(monday.hasCorrectedEntry).toBe(true);
    expect(monday.entries.map((entry) => [entry.id, entry.correction])).toEqual([
      [morning, null],
      [afternoon, { reason: "Checked the alarm log", madeAt: at("2026-11-23T19:00:00") }],
    ]);
    expect(monday.minutes).toBe(3 * 60 + 4 * 60 + 45);

    const tuesday = await cellOf(attendance, ada.id, "2026-11-24", now);
    expect(tuesday.hasCorrectedEntry).toBe(false);
    expect(tuesday.entries[0].correction).toBeNull();
  });
});

describe("Needs correction", () => {
  test("lists every Missed clock-out, oldest first, and a corrected one leaves the list", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance, "Ada");
    const bob = await addEmployee(attendance, "Bob");
    const cy = await addEmployee(attendance, "Cy");
    const [adaMonday, adaTuesday] = await taps(
      attendance,
      ada.id,
      "2026-11-23T09:00:00",
      "2026-11-24T09:00:00",
    );
    const [bobMonday] = await taps(attendance, bob.id, "2026-11-23T10:00:00");
    // Completed, and On site: neither needs a Correction.
    await taps(attendance, cy.id, "2026-11-23T08:00:00", "2026-11-23T16:00:00", "2026-11-25T07:00:00");
    const now = at("2026-11-25T08:00:00");

    expect(await attendance.needsCorrection(now)).toEqual([
      {
        timeEntryId: adaMonday,
        employee: { id: ada.id, name: "Ada" },
        clockIn: at("2026-11-23T09:00:00"),
      },
      {
        timeEntryId: bobMonday,
        employee: { id: bob.id, name: "Bob" },
        clockIn: at("2026-11-23T10:00:00"),
      },
      {
        timeEntryId: adaTuesday,
        employee: { id: ada.id, name: "Ada" },
        clockIn: at("2026-11-24T09:00:00"),
      },
    ]);

    await attendance.changeTimes({
      timeEntryId: bobMonday,
      clockOut: at("2026-11-23T18:00:00"),
      reason: "Left at six",
      admin: ADMIN,
      now,
    });
    expect((await attendance.needsCorrection(now)).map((m) => m.timeEntryId)).toEqual([
      adaMonday,
      adaTuesday,
    ]);
  });

  test("an open Time entry joins the list once it has been open more than 16 hours", async () => {
    const attendance = await createTestAttendance();
    const ada = await addEmployee(attendance);
    await taps(attendance, ada.id, "2026-11-23T09:00:00");

    expect(await attendance.needsCorrection(at("2026-11-24T01:00:00"))).toEqual([]);
    expect(await attendance.needsCorrection(at("2026-11-24T01:00:01"))).toHaveLength(1);
  });
});

describe("Voiding a Time entry", () => {
  test("it stops counting in the Register, stays in its cell marked Voided, and its history shows the void", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const [morning, bogus] = await taps(
      attendance,
      tom.id,
      "2026-11-23T08:00:00",
      "2026-11-23T12:00:00",
      "2026-11-23T13:00:00",
      "2026-11-23T17:00:00",
    );
    const now = at("2026-11-23T18:00:00");

    const result = await attendance.voidTimeEntry({
      timeEntryId: bogus,
      reason: "  Tapped the wrong name  ",
      admin: ADMIN,
      now,
    });

    expect(result).toEqual({ ok: true });
    const cell = await cellOf(attendance, tom.id, "2026-11-23", now);
    expect(cell.entries.map((entry) => [entry.id, entry.voided, entry.minutes])).toEqual([
      [morning, false, 4 * 60],
      [bogus, true, 0],
    ]);
    expect(cell.minutes).toBe(4 * 60);
    expect(cell.span).toEqual({ from: at("2026-11-23T08:00:00"), to: at("2026-11-23T12:00:00") });
    expect(cell.entryCount).toBe(1);
    expect(cell.severalEntries).toBe(false);

    const detail = await attendance.correctionHistory({ timeEntryId: bogus, now });
    expect(detail?.timeEntry).toMatchObject({ voided: true, minutes: 0 });
    expect(detail?.corrections).toEqual([
      {
        id: expect.any(String),
        kind: "void",
        before: { clockIn: at("2026-11-23T13:00:00"), clockOut: at("2026-11-23T17:00:00"), voided: false },
        after: { clockIn: at("2026-11-23T13:00:00"), clockOut: at("2026-11-23T17:00:00"), voided: true },
        reason: "Tapped the wrong name",
        admin: ADMIN,
        madeAt: now,
      },
    ]);
  });

  test("is refused, and changes nothing, without a reason or for an unknown Time entry", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const [entry] = await taps(attendance, tom.id, "2026-11-23T17:00:00");
    const before = await snapshot(attendance, entry);
    const voidEntry = (timeEntryId: string, reason: string) =>
      attendance.voidTimeEntry({ timeEntryId, reason, admin: ADMIN, now: at("2026-11-23T18:00:00") });

    expect(await voidEntry(entry, "  ")).toEqual({ ok: false, problems: ["reason-missing"] });
    expect(await snapshot(attendance, entry)).toEqual(before);
    for (const unknown of ["00000000-0000-4000-8000-0000000000ff", "not-a-uuid"]) {
      expect(await voidEntry(unknown, "Bogus")).toEqual({ ok: false, problems: ["time-entry-not-found"] });
    }
  });
});

describe("Adding a Time entry", () => {
  test("for an Employee who forgot to Clock in: it counts in the Register, carries the marker, and its history shows the add", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const now = at("2026-11-24T09:00:00");

    const result = await attendance.addTimeEntry({
      employeeId: tom.id,
      clockIn: at("2026-11-23T08:00:00"),
      clockOut: at("2026-11-23T17:00:00"),
      reason: " Forgot to clock in ",
      admin: ADMIN,
      now,
    });

    if (!result.ok) throw new Error(`Add was refused: ${result.problems}`);
    const cell = await cellOf(attendance, tom.id, "2026-11-23", now);
    expect(cell.entries).toEqual([
      {
        id: result.timeEntryId,
        clockIn: at("2026-11-23T08:00:00"),
        clockOut: at("2026-11-23T17:00:00"),
        state: "completed",
        minutes: 9 * 60,
        voided: false,
        correction: { reason: "Forgot to clock in", madeAt: now },
      },
    ]);
    expect(cell.hasCorrectedEntry).toBe(true);

    const detail = await attendance.correctionHistory({ timeEntryId: result.timeEntryId, now });
    expect(detail?.corrections).toEqual([
      {
        id: expect.any(String),
        kind: "add",
        before: null,
        after: { clockIn: at("2026-11-23T08:00:00"), clockOut: at("2026-11-23T17:00:00"), voided: false },
        reason: "Forgot to clock in",
        admin: ADMIN,
        madeAt: now,
      },
    ]);
  });

  test("is refused, and adds nothing, when its Clock out isn't after its Clock in or it has no reason", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const add = (clockIn: string, clockOut: string, reason = "Forgot to clock in") =>
      attendance.addTimeEntry({
        employeeId: tom.id,
        clockIn: at(clockIn),
        clockOut: at(clockOut),
        reason,
        admin: ADMIN,
        now: at("2026-11-24T09:00:00"),
      });

    expect(await add("2026-11-23T08:00:00", "2026-11-23T08:00:00")).toEqual({
      ok: false,
      problems: ["clock-out-not-after-clock-in"],
    });
    expect(await add("2026-11-23T17:00:00", "2026-11-23T08:00:00", "")).toEqual({
      ok: false,
      problems: ["reason-missing", "clock-out-not-after-clock-in"],
    });
    expect(await add("2026-11-23T08:00:00", "2026-11-23T17:00:00", " ")).toEqual({
      ok: false,
      problems: ["reason-missing"],
    });
    expect((await cellOf(attendance, tom.id, "2026-11-23", at("2026-11-24T09:00:00"))).entries).toEqual([]);
  });

  test("is refused, and adds nothing, when its Clock in or Clock out is in the future; up to now is fine", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const now = at("2026-11-23T12:00:00");
    const add = (clockIn: string, clockOut: string) =>
      attendance.addTimeEntry({
        employeeId: tom.id,
        clockIn: at(clockIn),
        clockOut: at(clockOut),
        reason: "Forgot to clock in",
        admin: ADMIN,
        now,
      });

    // The form starts at 09:00 to 17:00, which is still to come at noon.
    expect(await add("2026-11-23T09:00:00", "2026-11-23T17:00:00")).toEqual({
      ok: false,
      problems: ["in-the-future"],
    });
    expect(await add("2026-11-23T13:00:00", "2026-11-23T14:00:00")).toEqual({
      ok: false,
      problems: ["in-the-future"],
    });
    expect((await cellOf(attendance, tom.id, "2026-11-23", now)).entries).toEqual([]);

    expect(await add("2026-11-23T09:00:00", "2026-11-23T12:00:00")).toMatchObject({ ok: true });
  });

  test("is refused when it would overlap another of the Employee's Time entries; touching, a Voided one and another Employee's are fine", async () => {
    const attendance = await createTestAttendance();
    const tom = await addEmployee(attendance, "Tom");
    const ada = await addEmployee(attendance, "Ada");
    const [, afternoon] = await taps(
      attendance,
      tom.id,
      "2026-11-23T08:00:00",
      "2026-11-23T12:00:00",
      "2026-11-23T14:00:00",
      "2026-11-23T17:00:00",
    );
    await taps(attendance, ada.id, "2026-11-23T12:00:00", "2026-11-23T13:00:00");
    const now = at("2026-11-23T18:00:00");
    const add = (clockIn: string, clockOut: string) =>
      attendance.addTimeEntry({
        employeeId: tom.id,
        clockIn: at(clockIn),
        clockOut: at(clockOut),
        reason: "Paper rota",
        admin: ADMIN,
        now,
      });
    const overlap = { ok: false, problems: ["overlap"] };

    expect(await add("2026-11-23T11:30:00", "2026-11-23T12:30:00")).toEqual(overlap);
    expect(await add("2026-11-23T13:00:00", "2026-11-23T14:30:00")).toEqual(overlap);
    expect(await add("2026-11-23T07:00:00", "2026-11-23T18:00:00")).toEqual(overlap);
    expect(await add("2026-11-23T08:00:00", "2026-11-23T09:00:00")).toEqual(overlap);
    expect(await add("2026-11-23T12:00:00", "2026-11-23T14:00:00")).toMatchObject({ ok: true });

    await attendance.voidTimeEntry({ timeEntryId: afternoon, reason: "Wasn't in", admin: ADMIN, now });
    expect(await add("2026-11-23T15:00:00", "2026-11-23T16:00:00")).toMatchObject({ ok: true });
  });

  test("can be for a Deactivated Employee, but not for an unknown one", async () => {
    const attendance = await createTestAttendance();
    const grace = await addEmployee(attendance, "Grace");
    await attendance.deactivateEmployee(grace.id, at("2026-11-25T09:00:00"));
    const add = (employeeId: string) =>
      attendance.addTimeEntry({
        employeeId,
        clockIn: at("2026-11-23T08:00:00"),
        clockOut: at("2026-11-23T17:00:00"),
        reason: "Her last week",
        admin: ADMIN,
        now: at("2026-11-26T09:00:00"),
      });

    expect(await add(grace.id)).toMatchObject({ ok: true });
    for (const unknown of ["00000000-0000-4000-8000-0000000000ff", "not-a-uuid"]) {
      expect(await add(unknown)).toEqual({ ok: false, problems: ["employee-not-found"] });
    }
  });
});
