# 06: PIN lockout

Part of: Spec: Attendance system v1 (`.scratch/attendance-v1/spec.md`)

**What to build:** After 5 consecutive wrong PINs, that Employee is locked out at every Kiosk for 5 minutes. While locked out, a tap doesn't check the PIN, and the Kiosk says they're locked out and until when. The lockout ends by itself.

A correct PIN resets the count of wrong attempts. In the admin area, the Admin can see that an Employee is locked out and clear the lockout early.

**Blocked by:** 05 (Clock in and out at the Kiosk)

**Status:** ready-for-agent

- [x] The 5th consecutive wrong PIN locks the Employee out for 5 minutes, and the Kiosk shows when the lockout ends
- [x] While locked out, even the correct PIN is refused
- [x] After 5 minutes, the Employee can tap again
- [x] A correct PIN before the 5th failure resets the count
- [x] The lockout applies to that Employee only, and at every Kiosk
- [x] The Admin can clear a lockout from the Employees screen
- [x] Attendance-module tests cover counting, locking, expiry with `now`, resetting and clearing by the Admin

## Comments

**2026-11-27 (agent):** Implemented. Lint, typecheck, Vitest (17 lockout tests in `src/attendance/lockout.test.ts`, 2 new `formatEndTime` tests) and the build pass. A new `e2e/pin-lockout.spec.ts` covers the whole flow: 5 wrong PINs, the right PIN refused, the Admin clears the lockout, then a Clock in. With `--workers=2` all 16 Playwright tests pass, on PGlite, after merging 07 and 08. At the default worker count, other specs sometimes fail with PGlite's "bind message supplies N parameters" error. That's the known socket-server flake. Docker wasn't running, so I couldn't rerun on a real Postgres.

Decisions and what later tickets need to know:

- **`tap`** returns `{ outcome: "locked-out"; employee; until: Date }`. It checks the lockout before `verifyPin`, inside the transaction that locks the Employee's row:
  - A locked-out tap doesn't check the PIN and doesn't extend the lockout.
  - The 5th consecutive wrong PIN returns `locked-out` with `until = now + 5 min`, and sets the count back to 0, so after the lockout ends the Employee has 5 fresh attempts.
  - A right PIN resets the count.
  - At exactly `until` the lockout is over.
  - `unknown-employee` (missing or Deactivated) is still checked first, and counts nothing.
- **Admin:** `listLockouts(now)` returns `{ employeeId, until }[]` for the Employees locked out at `now`. `clearLockout(employeeId)` clears the lockout and the count, and returns an `EmployeeResult`. The `Employee` type is unchanged.
- **Decision (ticket 03's open question):** `setEmployeePin` and `reactivateEmployee` also clear the lockout and the count.
  - A new PIN: wrong attempts at the old one shouldn't count against it, and an Employee who forgot their PIN can use the new one at once.
  - Reactivating: wrong PINs from before the Employee left shouldn't carry over.
  - Renaming and Deactivating leave the count alone.
- **Decision (Undo, ticket 07):** `undo` ignores a lockout and doesn't touch the count, because Undo isn't a PIN attempt. A test covers an Undo at the front door after the Employee was locked out at the back door within the 10 seconds.
- **Display:** `formatEndTime(instant, tz)` in `src/lib/format.ts` rounds up to the minute, so a lockout ending at 09:05:40 reads "until 09:06" and is never still running at the time shown. The Kiosk's PIN step says "Too many wrong PINs. You're locked out until 09:06." and stays on the PIN step.
  - In `src/app/kiosk/pin-step.tsx`, the message map became a `message(view)` switch, and an `isTapped` type guard replaced the inline outcome check.
- **Employees screen:** a locked-out row shows "Locked out after too many wrong PINs, until HH:MM" under the row's link, with a "Clear lockout" button (accessible name "Clear lockout for <name>"). The Employee detail page doesn't show lockouts.
