import type { CorrectionProblem } from "@/attendance";

/** What the Correction form shows after a submit. */
export type CorrectionFormState = {
  /** What was entered, to show again after a refused submit. */
  values?: { clockIn: string; clockOut: string; reason: string };
  errors?: { clockIn?: string; clockOut?: string; reason?: string; form?: string };
  /** A confirmation after a saved Correction. */
  message?: string;
};

type Errors = NonNullable<CorrectionFormState["errors"]>;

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
    }
  }
  return errors;
}
