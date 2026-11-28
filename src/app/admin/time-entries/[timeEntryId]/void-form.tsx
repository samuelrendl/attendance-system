"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, invalid } from "../form-field";
import { voidEntry } from "./actions";
import type { VoidFormState } from "./correction-state";

const initialState: VoidFormState = {};

/** Voids a Time entry that should never have existed, with a reason. */
export function VoidForm({ timeEntryId }: { timeEntryId: string }) {
  const [state, formAction, pending] = useActionState(voidEntry.bind(null, timeEntryId), initialState);
  const id = useId();
  const errors = state.errors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Field
        id={`${id}-reason`}
        label="Reason for voiding"
        hint="It stays in the history, but no longer counts, and can't be corrected again."
        error={errors.reason}
      >
        <Input
          id={`${id}-reason`}
          name="reason"
          autoComplete="off"
          defaultValue={state.reason}
          required
          {...invalid(`${id}-reason`, errors.reason)}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="destructive" disabled={pending}>
          {pending ? "Voiding…" : "Void Time entry"}
        </Button>
        <p aria-live="polite" className="text-sm text-destructive">
          {errors.form}
        </p>
      </div>
    </form>
  );
}
