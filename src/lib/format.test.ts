import { describe, expect, test } from "vitest";
import {
  formatDateTime,
  formatDateTimeInput,
  formatDay,
  formatDuration,
  formatEndTime,
  formatTime,
  formatWeek,
} from "./format";

describe("formatDuration", () => {
  test("shows hours and minutes", () => {
    expect(formatDuration(7 * 60 + 45)).toBe("7h 45m");
    expect(formatDuration(8 * 60 + 5)).toBe("8h 05m");
    expect(formatDuration(0)).toBe("0h 00m");
    expect(formatDuration(30 * 60)).toBe("30h 00m");
  });
});

describe("formatTime", () => {
  test("shows the 24-hour time in the workplace time zone", () => {
    const instant = new Date("2026-11-23T17:30:00Z");
    expect(formatTime(instant, "Europe/London")).toBe("17:30");
    expect(formatTime(instant, "Pacific/Auckland")).toBe("06:30");
  });
});

describe("formatDay", () => {
  test("shows a workplace day's weekday, date and month", () => {
    expect(formatDay("2026-11-23")).toBe("Mon 23 Nov");
    expect(formatDay("2026-11-29")).toBe("Sun 29 Nov");
  });
});

describe("formatWeek", () => {
  test("shows a week from its Monday to its Sunday", () => {
    expect(formatWeek("2026-11-23")).toBe("23–29 Nov 2026");
    expect(formatWeek("2026-11-30")).toBe("30 Nov – 6 Dec 2026");
    expect(formatWeek("2026-12-28")).toBe("28 Dec 2026 – 3 Jan 2027");
    expect(formatWeek("2026-08-31")).toBe("31 Aug – 6 Sep 2026");
  });
});

describe("formatEndTime", () => {
  test("rounds up to the next minute, so it isn't still going at the time shown", () => {
    expect(formatEndTime(new Date("2026-11-23T09:05:40Z"), "Europe/London")).toBe("09:06");
    expect(formatEndTime(new Date("2026-11-23T09:05:00.001Z"), "Europe/London")).toBe("09:06");
  });

  test("keeps a time that is already on the minute", () => {
    expect(formatEndTime(new Date("2026-11-23T09:05:00Z"), "Europe/London")).toBe("09:05");
  });
});

describe("formatDateTime", () => {
  test("shows the day and the 24-hour time in the workplace time zone", () => {
    const instant = new Date("2026-11-23T23:30:00Z");
    expect(formatDateTime(instant, "Europe/London")).toBe("Mon 23 Nov, 23:30");
    expect(formatDateTime(instant, "Pacific/Auckland")).toBe("Tue 24 Nov, 12:30");
  });
});

describe("formatDateTimeInput", () => {
  test("writes an instant as a datetime-local value in the workplace time zone", () => {
    expect(formatDateTimeInput(new Date("2026-11-23T17:30:45Z"), "Europe/London")).toBe("2026-11-23T17:30");
    expect(formatDateTimeInput(new Date("2026-07-01T08:05:00Z"), "Europe/London")).toBe("2026-07-01T09:05");
    expect(formatDateTimeInput(new Date("2026-11-23T23:30:00Z"), "Pacific/Auckland")).toBe("2026-11-24T12:30");
  });
});
