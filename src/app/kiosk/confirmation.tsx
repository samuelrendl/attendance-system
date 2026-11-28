"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { undoAtKiosk, type KioskUndoView } from "./actions";
import type { Tapped } from "./pin-step";

/** How long the confirmation stays after an Undo, before the name list. */
const UNDONE_SHOW_FOR_MS = 3_000;

type Undone = Extract<KioskUndoView, { outcome: "undone" }>;
type RefusedReason = Extract<KioskUndoView, { outcome: "refused" }>["reason"];

const refusedMessages: Record<RefusedReason | "not-a-kiosk", string> = {
  expired: "Too late to undo. Ask the Admin to correct it.",
  "other-kiosk": "Only the Kiosk you tapped at can undo it.",
  changed: "This can't be undone any more. Ask the Admin to correct it.",
  "not-a-kiosk": "This device is no longer a Kiosk.",
};

/**
 * Says what the tap did and offers Undo, with a countdown, for as long as the
 * tap can be undone. Then the Kiosk returns to the name list by itself.
 */
export function Confirmation({ tapped, onDone }: { tapped: Tapped; onDone: () => void }) {
  const router = useRouter();
  const [secondsLeft, setSecondsLeft] = useState(() => Math.ceil(tapped.undoForMs / 1000));
  const [undone, setUndone] = useState<Undone>();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  // The countdown. It holds still while an Undo is on its way.
  useEffect(() => {
    if (undone || pending) {
      return;
    }
    if (secondsLeft <= 0) {
      onDone();
      return;
    }
    const timer = setTimeout(() => setSecondsLeft((left) => left - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft, pending, undone, onDone]);

  useEffect(() => {
    if (!undone) {
      return;
    }
    const timer = setTimeout(onDone, UNDONE_SHOW_FOR_MS);
    return () => clearTimeout(timer);
  }, [undone, onDone]);

  function undo() {
    startTransition(async () => {
      let view: KioskUndoView;
      try {
        view = await undoAtKiosk(tapped.undo);
      } catch {
        setError("Something went wrong. Ask the Admin to correct it.");
        return;
      }
      switch (view.outcome) {
        case "undone":
          setUndone(view);
          return;
        case "refused":
          setError(refusedMessages[view.reason]);
          return;
        case "not-a-kiosk":
          setError(refusedMessages["not-a-kiosk"]);
          // The page re-renders as "This device is not a Kiosk".
          router.refresh();
          return;
      }
    });
  }

  if (undone) {
    return (
      <section
        role="status"
        aria-labelledby="tap-confirmation"
        className="flex flex-col items-center gap-3 rounded-lg border p-8 text-center"
      >
        <h2 id="tap-confirmation" className="font-heading text-3xl font-semibold">
          {undone.undid === "clock-in" ? "Clock in undone" : "Clock out undone"}
        </h2>
        <p className="text-lg">
          {undone.name} is {undone.undid === "clock-in" ? "not" : "still"} On site.
        </p>
        <Button type="button" variant="outline" size="lg" onClick={onDone} autoFocus>
          Done
        </Button>
      </section>
    );
  }

  return (
    <section
      role="status"
      aria-labelledby="tap-confirmation"
      className="flex flex-col items-center gap-3 rounded-lg border p-8 text-center"
    >
      <h2 id="tap-confirmation" className="font-heading text-3xl font-semibold">
        {tapped.outcome === "clocked-in" ? "Clocked in" : "Clocked out"}
      </h2>
      <p className="text-lg">
        {tapped.name} at <span className="tabular-nums">{tapped.time}</span>
      </p>
      <p className="text-muted-foreground">
        Worked today: <span className="tabular-nums">{tapped.hoursToday}</span>
      </p>
      <p aria-live="polite" className="min-h-5 text-sm text-destructive">
        {error}
      </p>
      <div className="flex gap-3">
        {/* Done has the focus, so a stray Enter never undoes the tap. */}
        <Button type="button" variant="outline" size="lg" onClick={onDone} autoFocus>
          Done
        </Button>
        {!error && (
          <Button type="button" variant="secondary" size="lg" onClick={undo} disabled={pending}>
            {pending ? (
              "Undoing…"
            ) : (
              <>
                Undo <span className="tabular-nums text-muted-foreground">{secondsLeft}s</span>
              </>
            )}
          </Button>
        )}
      </div>
      {error && (
        <p className="text-sm text-muted-foreground">
          Back to the names in <span className="tabular-nums">{secondsLeft}s</span>
        </p>
      )}
    </section>
  );
}
