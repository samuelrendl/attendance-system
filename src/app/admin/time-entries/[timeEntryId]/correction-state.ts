import type { CorrectionProblem } from "@/attendance";

/** What a Correction form that sets times (changing them, or adding a Time entry) shows after a submit. */
export type CorrectionFormState = {
  /** What was entered, to show again after a refused submit. */
  values?: { clockIn: string; clockOut: string; reason: string };
  errors?: { clockIn?: string; clockOut?: string; reason?: string; form?: string };
  /** A confirmation after a saved Correction. */
  message?: string;
};

type Errors = NonNullable<CorrectionFormState["errors"]>;

/** What the void form shows after a refused submit. A Voided Time entry has no form left to show. */
export type VoidFormState = {
  reason?: string;
  errors?: Pick<Errors, "reason" | "form">;
};

/** The Attendance module's reasons for refusing a Correction, as form messages. */
export function problemsToErrors(problems: CorrectionProblem[]): Errors {
  const errors: Errors = {};
  for (const problem of problems) {
    switch (problem) {
      case "reason-missing":
        errors.reason = "Give a reason for the Correction.";
        break;
      case "clock-out-not-after-clock-in":
        errors.clockOut = "The Clock out must be after the Clock in.";
        break;
      case "in-the-future":
        errors.form = "The Clock in and Clock out can't be in the future.";
        break;
      case "overlap":
        errors.form = "This would overlap another of the Employee's Time entries.";
        break;
      case "no-change":
        errors.form = "Change the Clock in or the Clock out first.";
        break;
      case "time-entry-not-found":
        errors.form = "This Time entry doesn't exist.";
        break;
      case "time-entry-voided":
        errors.form = "This Time entry is Voided, so it can't be corrected.";
        break;
      case "employee-not-found":
        errors.form = "This Employee doesn't exist.";
        break;
    }
  }
  return errors;
}
