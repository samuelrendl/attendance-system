import { Input } from "@/components/ui/input";
import type { CorrectionFormState } from "./[timeEntryId]/correction-state";
import { Field, invalid } from "./form-field";

/**
 * The fields a Correction form that sets times has: Clock in and Clock out
 * (`datetime-local` values in the workplace time zone, e.g.
 * "2026-11-23T17:30"), then the reason. After a refused submit they show
 * what was entered and the errors.
 */
export function TimesFields({
  id,
  clockIn,
  clockOut,
  clockOutHint,
  clockOutRequired = true,
  state,
}: {
  /** A unique prefix for the fields' ids (from `useId`). */
  id: string;
  /** The times the form starts from. */
  clockIn: string;
  clockOut: string;
  clockOutHint?: string;
  clockOutRequired?: boolean;
  state: CorrectionFormState;
}) {
  const errors = state.errors ?? {};
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-clock-in`} label="Clock in" error={errors.clockIn}>
          <Input
            id={`${id}-clock-in`}
            name="clockIn"
            type="datetime-local"
            defaultValue={state.values?.clockIn ?? clockIn}
            required
            {...invalid(`${id}-clock-in`, errors.clockIn)}
          />
        </Field>
        <Field id={`${id}-clock-out`} label="Clock out" hint={clockOutHint} error={errors.clockOut}>
          <Input
            id={`${id}-clock-out`}
            name="clockOut"
            type="datetime-local"
            defaultValue={state.values?.clockOut ?? clockOut}
            required={clockOutRequired}
            {...invalid(`${id}-clock-out`, errors.clockOut)}
          />
        </Field>
      </div>
      <Field id={`${id}-reason`} label="Reason" error={errors.reason}>
        <Input
          id={`${id}-reason`}
          name="reason"
          autoComplete="off"
          defaultValue={state.values?.reason}
          required
          {...invalid(`${id}-reason`, errors.reason)}
        />
      </Field>
    </>
  );
}
