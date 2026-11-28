"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { workplaceDateTime } from "@/attendance";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";
import { problemsToErrors, type CorrectionFormState } from "../[timeEntryId]/correction-state";

/**
 * Adds a Time entry for an Employee. The form sends each time as a
 * `datetime-local` value in the workplace time zone. Every rule is the
 * Attendance module's. On success it opens the new Time entry, with the add
 * in its Correction history.
 */
export async function addEntry(
  employeeId: string,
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

  const clockIn = workplaceDateTime(values.clockIn, workplaceTimeZone);
  const clockOut = workplaceDateTime(values.clockOut, workplaceTimeZone);
  if (!clockIn || !clockOut) {
    return {
      values,
      errors: {
        clockIn: clockIn ? undefined : "Enter a date and time.",
        clockOut: clockOut ? undefined : "Enter a date and time.",
      },
    };
  }

  const result = await attendance.addTimeEntry({
    employeeId,
    clockIn,
    clockOut,
    reason: values.reason,
    admin,
    now: new Date(),
  });
  if (!result.ok) {
    return { values, errors: problemsToErrors(result.problems) };
  }
  // The Register and the Timesheet show the new Time entry.
  revalidatePath("/admin", "layout");
  redirect(`/admin/time-entries/${result.timeEntryId}`);
}

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}
