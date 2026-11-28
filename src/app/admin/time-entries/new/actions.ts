"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";
import { field } from "../../form-data";
import { readTimes } from "../read-times";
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

  const times = readTimes({ clockIn: values.clockIn, clockOut: values.clockOut }, workplaceTimeZone);
  if (!times.ok) {
    return { values, errors: times.errors };
  }

  const result = await attendance.addTimeEntry({
    employeeId,
    ...times.times,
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
