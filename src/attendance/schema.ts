import { sql } from "drizzle-orm";
import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const employee = pgTable("employee", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  /** The 4-digit PIN as a slow password hash (see pin.ts). Never the PIN itself. */
  pinHash: text("pin_hash").notNull(),
  /** When the Employee was Deactivated; null while active. */
  deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
  /** Consecutive wrong PINs at the Kiosk (lockout, ticket 06). */
  wrongPinCount: integer("wrong_pin_count").notNull().default(0),
  /** The end of a PIN lockout (ticket 06); null when not locked out. */
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
});

export const timeEntry = pgTable("time_entry", {
  id: uuid("id").primaryKey().defaultRandom(),
  employeeId: uuid("employee_id")
    .notNull()
    .references(() => employee.id),
  clockIn: timestamp("clock_in", { withTimezone: true }).notNull(),
  clockOut: timestamp("clock_out", { withTimezone: true }),
  /**
   * When an Admin Voided the Time entry through a Correction; null while it
   * counts. A Voided Time entry is kept for history and can't be corrected again.
   */
  voidedAt: timestamp("voided_at", { withTimezone: true }),
  /** The Kiosk that made the Clock in; null for an entry no Kiosk made. */
  clockInKioskId: uuid("clock_in_kiosk_id"),
  /** The Kiosk that made the Clock out; null while open, or when no Kiosk made it. */
  clockOutKioskId: uuid("clock_out_kiosk_id"),
  /**
   * Goes up by one on every update made through Drizzle, without the update
   * having to set it. An Undo handle carries the version its tap left, so any
   * later change to the Time entry (another tap, a Correction) refuses the
   * Undo.
   */
  version: integer("version")
    .notNull()
    .default(1)
    .$onUpdate(() => sql`"version" + 1`),
});

/** The kinds of Correction: change a Time entry's times, add a Time entry, or void one. */
export const correctionKinds = ["change", "add", "void"] as const;

/**
 * A Correction an Admin made to a Time entry, with the Time entry's state
 * before and after it. A Time entry's Corrections are its Correction history.
 */
export const correction = pgTable(
  "correction",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    timeEntryId: uuid("time_entry_id")
      .notNull()
      .references(() => timeEntry.id),
    kind: text("kind", { enum: correctionKinds }).notNull(),
    /** The times before the Correction; null for an added Time entry, which didn't exist. */
    previousClockIn: timestamp("previous_clock_in", { withTimezone: true }),
    previousClockOut: timestamp("previous_clock_out", { withTimezone: true }),
    /** The times after it. A void keeps the times and Voids the Time entry. */
    newClockIn: timestamp("new_clock_in", { withTimezone: true }).notNull(),
    newClockOut: timestamp("new_clock_out", { withTimezone: true }),
    reason: text("reason").notNull(),
    /** The Admin who made it (Better Auth's user id), and their email at the time. */
    adminId: text("admin_id").notNull(),
    adminEmail: text("admin_email").notNull(),
    madeAt: timestamp("made_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("correction_time_entry_idx").on(table.timeEntryId, table.madeAt)],
);

/** A device the Admin has activated as a Kiosk. Only a hash of its device token is stored. */
export const kiosk = pgTable("kiosk", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  activatedAt: timestamp("activated_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});
