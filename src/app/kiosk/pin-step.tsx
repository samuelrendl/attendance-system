"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { tapAtKiosk, type KioskTapView } from "./actions";
import type { PickedEmployee } from "./name-list";

/** A tap that clocked the Employee in or out. */
export type Tapped = Extract<KioskTapView, { outcome: "clocked-in" | "clocked-out" }>;

function isTapped(view: KioskTapView): view is Tapped {
  return view.outcome === "clocked-in" || view.outcome === "clocked-out";
}

/** What the PIN step says when a tap didn't clock the Employee in or out. */
function message(view: Exclude<KioskTapView, Tapped>): string {
  switch (view.outcome) {
    case "wrong-pin":
      return "Wrong PIN. Try again.";
    case "locked-out":
      return `Too many wrong PINs. You're locked out until ${view.until}.`;
    case "unknown-employee":
      return "You can't clock in or out here. Ask the Admin.";
    case "not-a-kiosk":
      return "This device is no longer a Kiosk.";
  }
}

/**
 * The PIN step for the Employee picked on the name step. It doesn't care how
 * they were picked. A wrong PIN stays here with a plain message.
 */
export function PinStep({
  employee,
  onTapped,
  onCancel,
  onNotAKiosk,
}: {
  employee: PickedEmployee;
  onTapped: (tapped: Tapped) => void;
  onCancel: () => void;
  onNotAKiosk: () => void;
}) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      let view: KioskTapView;
      try {
        view = await tapAtKiosk(employee.id, pin);
      } catch {
        // E.g. the app was redeployed under this tab: a reload fixes it.
        setError("Something went wrong. Try again, or reload the page.");
        return;
      }
      if (isTapped(view)) {
        onTapped(view);
        return;
      }
      setPin("");
      setError(message(view));
      input.current?.focus();
      if (view.outcome === "not-a-kiosk") {
        onNotAKiosk();
      }
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <h2 className="font-heading text-xl font-semibold">{employee.name}</h2>
      <div className="flex flex-col gap-2">
        <Label htmlFor="kiosk-pin">PIN</Label>
        <Input
          ref={input}
          id="kiosk-pin"
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          pattern="[0-9]{4}"
          required
          autoFocus
          value={pin}
          onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
          aria-invalid={error ? true : undefined}
          aria-describedby="kiosk-pin-error"
          className="h-12 max-w-40 text-center text-2xl tracking-[0.5em]"
        />
      </div>
      <p id="kiosk-pin-error" aria-live="polite" className="min-h-5 text-sm text-destructive">
        {error}
      </p>
      <div className="flex gap-3">
        <Button type="submit" size="lg" disabled={pending || pin.length !== 4}>
          {pending ? "Checking…" : "OK"}
        </Button>
        <Button type="button" size="lg" variant="outline" onClick={onCancel} disabled={pending}>
          Back
        </Button>
      </div>
    </form>
  );
}
