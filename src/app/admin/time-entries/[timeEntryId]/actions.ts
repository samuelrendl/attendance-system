"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/server/admin-session";
import { getServer } from "@/server/attendance";
import { field } from "../../form-data";
import { readTimes } from "../read-times";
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

  const times = readTimes(
    {
      clockIn: changed(values.clockIn, field(formData, "clockInWas")),
      clockOut: changed(values.clockOut, field(formData, "clockOutWas")),
    },
    workplaceTimeZone,
  );
  if (!times.ok) {
    return { values, errors: times.errors };
  }

  const result = await attendance.changeTimes({
    timeEntryId,
    ...times.times,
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

/** The submitted value, or undefined if it's the one the form started from. */
function changed(value: string, was: string): string | undefined {
  return value === was ? undefined : value;
}
