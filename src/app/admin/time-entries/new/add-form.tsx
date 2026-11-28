"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CorrectionFormState } from "../[timeEntryId]/correction-state";
import { Field, invalid } from "../form-field";
import { addEntry } from "./actions";

const initialState: CorrectionFormState = {};

/**
 * Adds a Time entry for an Employee, with a reason. The times are
 * `datetime-local` values in the workplace time zone, e.g. "2026-11-23T08:00",
 * starting from the ones given.
 */
export function AddTimeEntryForm({
  employeeId,
  clockIn,
  clockOut,
}: {
  employeeId: string;
  clockIn: string;
  clockOut: string;
}) {
  const [state, formAction, pending] = useActionState(addEntry.bind(null, employeeId), initialState);
  const id = useId();
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-4">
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
        <Field id={`${id}-clock-out`} label="Clock out" error={errors.clockOut}>
          <Input
            id={`${id}-clock-out`}
            name="clockOut"
            type="datetime-local"
            defaultValue={state.values?.clockOut ?? clockOut}
            required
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
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add Time entry"}
        </Button>
        <p aria-live="polite" className="text-sm text-destructive">
          {errors.form}
        </p>
      </div>
    </form>
  );
}
