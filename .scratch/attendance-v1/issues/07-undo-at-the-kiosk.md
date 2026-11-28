# 07: Undo at the Kiosk

Part of: Spec: Attendance system v1 (`.scratch/attendance-v1/spec.md`)

**What to build:** The Kiosk confirmation offers an **Undo** button for 10 seconds, for accidental double taps.

- Undoing a Clock in removes the Time entry it created.
- Undoing a Clock out reopens the Time entry.

Undo isn't a Correction and leaves no history. It's accepted only within 10 seconds, only from the Kiosk that made the tap, and only if nothing has changed that Time entry since.

**Blocked by:** 05 (Clock in and out at the Kiosk)

**Status:** ready-for-agent

- [x] The confirmation shows Undo with a visible 10-second countdown, then returns to the name list
- [x] Undoing a Clock in leaves the Employee as if they never tapped (not On site, no Time entry)
- [x] Undoing a Clock out leaves the Employee On site with the same open Time entry
- [x] Undo after 10 seconds, from another Kiosk, or after the Time entry changed is refused
- [x] Attendance-module tests cover each of the above using `now`
- [x] The Playwright E2E from ticket 05 is extended: tap → Undo → the Employee is not On site

## Comments

**2026-11-27 (agent):** Implemented. Lint, typecheck, Vitest (10 new Undo tests in `src/attendance/undo.test.ts`, 115 in all) and the build pass. All 13 Playwright tests pass against the production build on a PGlite server, including the new "an Employee undoes an accidental Clock in" in `e2e/kiosk-tap.spec.ts`. I also broke each Undo rule in turn (Kiosk check, the window, its boundary, the version check, the later-entry check), and a test failed every time. Nothing left unverified, except that I didn't look at the countdown by eye: the E2E only checks that the `Undo 10s` button shows and that the Kiosk returns to the names by itself.

What later tickets need to know:

- **Migration 0004** adds three columns to `time_entry`:
  - `clock_in_kiosk_id` and `clock_out_kiosk_id`: the Kiosk that made each tap. They are null for Time entries no Kiosk made, so a Correction (tickets 11 and 12) leaves them null. There's no foreign key to `kiosk`, so tests can pass any UUID as a `kioskId`. Kiosks are never deleted, so nothing dangles.
  - `version`: starts at 1. Drizzle's `$onUpdate` adds 1 on **every** `update(timeEntry)` made through Drizzle, without the update having to set it.
- **`tap`** now stores `kioskId`, and both successes carry `undo: string`, an opaque handle made of the Time entry's id and the version the tap left.
- **`undo({ handle, kioskId, now })`** is in `src/attendance/undo.ts`. It returns one of:
  - `{ outcome: "undone", undid: "clock-in" | "clock-out", employee }`.
  - `{ outcome: "refused", reason }`, where `reason` is one of:
    - `"expired"`: more than `UNDO_WINDOW_MS` (10 s) after the tap. Exactly 10 s is still accepted.
    - `"other-kiosk"`.
    - `"changed"`: the version moved, the entry is gone, the handle is malformed, or a later Time entry exists (when undoing a Clock out).
  - Undoing a Clock in deletes the Time entry. Undoing a Clock out sets `clock_out` and `clock_out_kiosk_id` back to null. Neither is a Correction, and neither leaves history.
  - `undo` locks the Employee's row like `tap` does, so it is serialised with taps.
- **Tickets 11 and 12:** a Correction that updates a Time entry through Drizzle refuses any pending Undo of it automatically. Nothing to call, and a test already shows that a plain `db.update(timeEntry)` trips it. Raw SQL updates wouldn't bump `version`, so don't write those. When ticket 12 adds `voided_at`, voiding is an update too, so it bumps `version`. `undo`'s "later Time entry" check doesn't yet leave voided entries out, so filter them there along with the other queries.
- **Ticket 06:** my changes to `tap` are the `kioskId` in the insert and update, the `.returning` of `version`, and `undo` in the success result. The PIN and lockout part is untouched.
- **The Kiosk UI** (`src/app/kiosk/confirmation.tsx`):
  - The confirmation stays for the Undo window, counting down on the Undo button (`Undo 9s`), then returns to the names. Done keeps the focus.
  - After an Undo, it shows "Clock in undone" or "Clock out undone" with "<name> is not On site." or "<name> is still On site." for 3 s.
  - A refused Undo shows a plain message and hides the button.
  - The tap view carries `undo` and `undoForMs` from `src/app/kiosk/actions.ts`, and `undoAtKiosk(handle)` is the action. `kiosk-tap.tsx` is unchanged.
- The client countdown starts when the confirmation appears, slightly after the server's `now`. An Undo in the last fraction of a second can therefore be refused as "Too late to undo".
