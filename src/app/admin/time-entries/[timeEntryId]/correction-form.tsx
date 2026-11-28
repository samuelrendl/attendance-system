"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { correctTimes } from "./actions";
import type { CorrectionFormState } from "./correction-state";

const initialState: CorrectionFormState = {};

/**
 * Changes a Time entry's Clock in and/or Clock out, with a reason. The times
 * are `datetime-local` values in the workplace time zone, e.g.
 * "2026-11-23T17:30"; `clockOut` is empty while the Time entry is open.
 */
export function CorrectionForm({
  timeEntryId,
  clockIn,
  clockOut,
}: {
  timeEntryId: string;
  clockIn: string;
  clockOut: string;
}) {
  const [state, formAction, pending] = useActionState(
    correctTimes.bind(null, timeEntryId),
    initialState,
  );
  const id = useId();
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="clockInWas" value={clockIn} />
      <input type="hidden" name="clockOutWas" value={clockOut} />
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
        <Field
          id={`${id}-clock-out`}
          label="Clock out"
          hint={clockOut ? undefined : "Open: set a Clock out to close it."}
          error={errors.clockOut}
        >
          <Input
            id={`${id}-clock-out`}
            name="clockOut"
            type="datetime-local"
            defaultValue={state.values?.clockOut ?? clockOut}
            required={clockOut !== ""}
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
          {pending ? "Saving…" : "Save Correction"}
        </Button>
        <p aria-live="polite" className="text-sm">
          {errors.form ? (
            <span className="text-destructive">{errors.form}</span>
          ) : (
            <span className="text-muted-foreground">{state.message}</span>
          )}
        </p>
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && <p className="text-sm text-muted-foreground">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function invalid(id: string, error: string | undefined) {
  return error ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};
}
