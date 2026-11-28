"use server";

import { revalidatePath } from "next/cache";
import { workplaceDateTime } from "@/attendance";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";
import { problemsToErrors, type CorrectionFormState, type VoidFormState } from "./correction-state";

/**
 * Changes a Time entry's times. The form sends each time as a `datetime-local`
 * value in the workplace time zone, with the value it started from
 * (`clockInWas`, `clockOutWas`): a time left as it was isn't sent on, so the
 * Kiosk's seconds aren't lost to the input's whole minutes. Every rule is the
 * Attendance module's.
 */
export async function correctTimes(
  timeEntryId: string,
  _previous: CorrectionFormState,
  formData: FormData,
): Promise<CorrectionFormState> {
  const admin = await requireAdmin();
  const { attendance, workplaceTimeZone } = getServer();
  const values = {
    clockIn: field(formData, "clockIn"),
    clockOut: field(formData, "clockOut"),
    reason: field(formData, "reason"),
  };

  const clockIn = readTime(values.clockIn, field(formData, "clockInWas"), workplaceTimeZone);
  const clockOut = readTime(values.clockOut, field(formData, "clockOutWas"), workplaceTimeZone);
  if (clockIn === "invalid" || clockOut === "invalid") {
    return {
      values,
      errors: {
        clockIn: clockIn === "invalid" ? "Enter a date and time." : undefined,
        clockOut: clockOut === "invalid" ? "Enter a date and time." : undefined,
      },
    };
  }

  const result = await attendance.changeTimes({
    timeEntryId,
    clockIn,
    clockOut,
    reason: values.reason,
    admin,
    now: new Date(),
  });
  if (!result.ok) {
    return { values, errors: problemsToErrors(result.problems) };
  }
  // The Register, the Timesheet and Needs correction all show this Time entry.
  revalidatePath("/admin", "layout");
  return { message: "Correction saved." };
}

/**
 * Voids a Time entry, with a reason. On success the page shows it Voided,
 * with the void in its history, and no form.
 */
export async function voidEntry(
  timeEntryId: string,
  _previous: VoidFormState,
  formData: FormData,
): Promise<VoidFormState> {
  const admin = await requireAdmin();
  const reason = field(formData, "reason");
  const result = await getServer().attendance.voidTimeEntry({
    timeEntryId,
    reason,
    admin,
    now: new Date(),
  });
  if (!result.ok) {
    return { reason, errors: problemsToErrors(result.problems) };
  }
  // The Register, the Timesheet and Needs correction all show this Time entry.
  revalidatePath("/admin", "layout");
  return {};
}

/** A submitted time: unchanged (undefined), a new instant, or not a date and time. */
function readTime(value: string, was: string, timeZone: string): Date | undefined | "invalid" {
  if (value === was) {
    return undefined;
  }
  return workplaceDateTime(value, timeZone) ?? "invalid";
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}
