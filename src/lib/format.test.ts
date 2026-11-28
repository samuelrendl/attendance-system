import { describe, expect, test } from "vitest";
import { formatDay, formatDuration, formatEndTime, formatTime, formatWeek } from "./format";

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
