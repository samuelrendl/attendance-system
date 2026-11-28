import { sql } from "drizzle-orm";
import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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

/** A device the Admin has activated as a Kiosk. Only a hash of its device token is stored. */
export const kiosk = pgTable("kiosk", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  activatedAt: timestamp("activated_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});
