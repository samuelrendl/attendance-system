// Fills an empty local database with fake data for trying the app out:
// 10 Employees (one Deactivated), a Kiosk, four weeks of Time entries, a few
// Employees On site now, a Missed clock-out, and some Corrections.
//
//   pnpm db:seed
//
// Development only: it lives outside scripts/*.ts, so `pnpm build` doesn't
// bundle it into the production image. It refuses to run if any Employee
// exists, so it never mixes fake data into real data.
import { existsSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  addDays,
  createAttendance,
  schema,
  startOfWorkplaceDay,
  workplaceDay,
  type WorkplaceDay,
} from "../../src/attendance";
import { authSchema, createAdminAuth } from "../../src/auth";
import { readConfig } from "../../src/server/config";

const WEEKS = 4;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

type FakeEmployee = {
  name: string;
  pin: string;
  /** Usual Clock in, in minutes after midnight. */
  start: number;
  /** Usual length of a day, in minutes. */
  length: number;
  /** Days of the week worked (0 = Sunday). */
  days: number[];
  /** Clocks out and back in for lunch. */
  lunchOut?: boolean;
};

const weekdays = [1, 2, 3, 4, 5];

const employees: FakeEmployee[] = [
  { name: "Alice Turner", pin: "1111", start: 8 * 60, length: 8.5 * 60, days: weekdays },
  { name: "Ben Okafor", pin: "2222", start: 7 * 60 + 30, length: 9 * 60, days: weekdays, lunchOut: true },
  { name: "Chloe Martin", pin: "3333", start: 9 * 60, length: 8 * 60, days: weekdays },
  { name: "Daniel Kowalski", pin: "4444", start: 8 * 60 + 30, length: 8 * 60, days: weekdays, lunchOut: true },
  { name: "Emma Shah", pin: "5555", start: 10 * 60, length: 5 * 60, days: [1, 3, 5] },
  { name: "Finn O'Brien", pin: "6666", start: 7 * 60, length: 8 * 60, days: [2, 3, 4, 5, 6] },
  { name: "Grace Liu", pin: "7777", start: 8 * 60 + 45, length: 7.5 * 60, days: weekdays },
  { name: "Harry Evans", pin: "8888", start: 12 * 60, length: 6 * 60, days: [4, 5, 6] },
  { name: "Isla Novak", pin: "9999", start: 8 * 60, length: 8 * 60, days: weekdays, lunchOut: true },
  { name: "Jack Price", pin: "0000", start: 9 * 60, length: 8 * 60, days: weekdays },
];

/** Jack left two weeks ago: Deactivated, with his earlier Time entries kept. */
const DEACTIVATED = "Jack Price";
/** Forgot to Clock out on a recent weekday: a Missed clock-out. */
const MISSED_CLOCK_OUT = "Daniel Kowalski";
/** Clocked in a little while ago, whatever the day: On site now. */
const ON_SITE_NOW: Record<string, number> = {
  "Alice Turner": 2 * HOUR + 15 * MINUTE,
  "Finn O'Brien": 1 * HOUR + 40 * MINUTE,
  "Grace Liu": 35 * MINUTE,
};

async function main() {
  if (existsSync(".env")) {
    process.loadEnvFile(".env");
  }
  const config = readConfig();
  const timeZone = config.workplaceTimeZone;
  const pool = new Pool({ connectionString: config.databaseUrl });
  try {
    const db = drizzle({ client: pool, schema });
    const attendance = createAttendance({ db, timeZone });

    if ((await attendance.listEmployees()).length > 0) {
      console.error("The database already has Employees; not adding fake data to it.");
      process.exitCode = 1;
      return;
    }

    const now = new Date();
    const today = workplaceDay(now, timeZone);
    const firstDay = addDays(today, -7 * WEEKS);
    const random = seededRandom(42);
    const jitter = (minutes: number) => Math.round((random() * 2 - 1) * minutes);
    const at = (day: WorkplaceDay, minutes: number) =>
      new Date(startOfWorkplaceDay(day, timeZone).getTime() + minutes * MINUTE);

    // The Admin, as on the app's first start, so the seed can make Corrections.
    const adminAuth = createAdminAuth({ db, secret: config.authSecret, baseURL: config.authUrl });
    await adminAuth.ensureAdmin(config.admin);
    const [adminUser] = await db
      .select({ id: authSchema.user.id, email: authSchema.user.email })
      .from(authSchema.user)
      .limit(1);

    const activated = await attendance.activateKiosk({
      name: "Front entrance",
      now: at(firstDay, 6 * 60),
    });
    if (!activated.ok) throw new Error("Couldn't activate the Kiosk");
    const kioskId = activated.kiosk.id;

    const ids = new Map<string, string>();
    for (const { name, pin } of employees) {
      const added = await attendance.addEmployee({ name, pin });
      if (!added.ok) throw new Error(`Couldn't add ${name}: ${added.problems.join(", ")}`);
      ids.set(name, added.employee.id);
    }
    const deactivatedOn = addDays(today, -14);
    // The latest weekday at least two days ago, so it's well past 16 hours.
    let missedOn = addDays(today, -2);
    while (!weekdays.includes(dayOfWeek(missedOn))) missedOn = addDays(missedOn, -1);

    type Entry = typeof schema.timeEntry.$inferInsert;
    const entries: Entry[] = [];
    /** Days an Employee was off sick: a gap the Admin fills in later. */
    const absences: { name: string; day: WorkplaceDay }[] = [];

    for (const person of employees) {
      const employeeId = ids.get(person.name)!;
      for (let day = firstDay; day < today; day = addDays(day, 1)) {
        if (!person.days.includes(dayOfWeek(day))) continue;
        if (person.name === DEACTIVATED && day >= deactivatedOn) continue;
        const missed = person.name === MISSED_CLOCK_OUT && day === missedOn;
        if (!missed && random() < 0.07) {
          absences.push({ name: person.name, day });
          continue;
        }
        const start = person.start + jitter(15);
        const end = start + person.length + jitter(25);
        const kiosk = { clockInKioskId: kioskId, clockOutKioskId: kioskId };

        if (missed) {
          entries.push({ employeeId, clockIn: at(day, start), clockInKioskId: kioskId });
        } else if (person.lunchOut) {
          const lunch = 12 * 60 + jitter(20);
          const back = lunch + 30 + Math.round(random() * 15);
          entries.push({ employeeId, clockIn: at(day, start), clockOut: at(day, lunch), ...kiosk });
          entries.push({ employeeId, clockIn: at(day, back), clockOut: at(day, end), ...kiosk });
        } else {
          entries.push({ employeeId, clockIn: at(day, start), clockOut: at(day, end), ...kiosk });
        }
      }
    }
    for (const [name, ago] of Object.entries(ON_SITE_NOW)) {
      entries.push({
        employeeId: ids.get(name)!,
        clockIn: new Date(now.getTime() - ago),
        clockInKioskId: kioskId,
      });
    }

    const inserted = await db
      .insert(schema.timeEntry)
      .values(entries)
      .returning({
        id: schema.timeEntry.id,
        employeeId: schema.timeEntry.employeeId,
        clockIn: schema.timeEntry.clockIn,
        clockOut: schema.timeEntry.clockOut,
      });

    await attendance.deactivateEmployee(ids.get(DEACTIVATED)!, at(deactivatedOn, 9 * 60));

    // A few Corrections, all from last week.
    let corrections = 0;
    if (adminUser) {
      const admin = { id: adminUser.id, email: adminUser.email };
      const lastWeek = (entry: (typeof inserted)[number]) =>
        entry.clockOut !== null &&
        entry.clockIn >= at(addDays(today, -10), 0) &&
        entry.clockIn < at(addDays(today, -3), 0);
      const of = (name: string) => (entry: (typeof inserted)[number]) =>
        entry.employeeId === ids.get(name) && lastWeek(entry);

      const late = inserted.find(of("Chloe Martin"));
      if (late?.clockOut) {
        const changed = await attendance.changeTimes({
          timeEntryId: late.id,
          clockOut: new Date(late.clockOut.getTime() + 45 * MINUTE),
          reason: "Stayed late for the stock-take and forgot to Clock out at the Kiosk.",
          admin,
          now: new Date(late.clockOut.getTime() + 20 * HOUR),
        });
        if (changed.ok) corrections++;
      }

      const mistaken = inserted.find(of("Emma Shah"));
      if (mistaken?.clockOut) {
        const voided = await attendance.voidTimeEntry({
          timeEntryId: mistaken.id,
          reason: "Ben tapped Emma's name by mistake; Emma wasn't in that day.",
          admin,
          now: new Date(mistaken.clockOut.getTime() + 2 * HOUR),
        });
        if (voided.ok) corrections++;
      }

      const offline = absences.find(
        ({ name, day }) =>
          name !== DEACTIVATED &&
          !employees.find((e) => e.name === name)?.lunchOut &&
          day >= addDays(today, -10) &&
          day < addDays(today, -3),
      );
      if (offline) {
        const person = employees.find((e) => e.name === offline.name)!;
        const added = await attendance.addTimeEntry({
          employeeId: ids.get(person.name)!,
          clockIn: at(offline.day, person.start),
          clockOut: at(offline.day, person.start + person.length),
          reason: "The Kiosk was offline that morning; times from the paper sheet.",
          admin,
          now: at(addDays(offline.day, 1), 10 * 60),
        });
        if (added.ok) corrections++;
      }
    }

    console.log(`Added fake data from ${firstDay} to ${today} (${timeZone}):`);
    console.log(`  ${employees.length} Employees (${DEACTIVATED} Deactivated)`);
    console.log(`  1 Kiosk, "${activated.kiosk.name}" (activate a device from the admin area to use it)`);
    console.log(`  ${inserted.length} Time entries, ${Object.keys(ON_SITE_NOW).length} On site now, 1 Missed clock-out`);
    console.log(
      adminUser
        ? `  ${corrections} Corrections by ${adminUser.email}`
        : "  No Corrections (no Admin to make them)",
    );
    console.log("\nPINs:");
    for (const { name, pin } of employees) {
      console.log(`  ${pin}  ${name}${name === DEACTIVATED ? " (Deactivated)" : ""}`);
    }
  } finally {
    await pool.end();
  }
}

/** The day of the week of a workplace day, 0 = Sunday. */
function dayOfWeek(day: WorkplaceDay): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** A small deterministic PRNG (mulberry32), so every seed looks the same. */
function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

await main();
