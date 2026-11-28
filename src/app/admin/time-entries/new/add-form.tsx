"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import type { CorrectionFormState } from "../[timeEntryId]/correction-state";
import { TimesFields } from "../times-fields";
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
      <TimesFields id={id} clockIn={clockIn} clockOut={clockOut} state={state} />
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
