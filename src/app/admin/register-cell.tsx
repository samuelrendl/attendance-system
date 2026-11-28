"use client";

import { cn } from "cn";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CorrectedMarker } from "./corrected-marker";
import type { CellView } from "./register-view";
import { TimeEntryList } from "./time-entry-list";

/**
 * One Register cell: the day's span and hours, with a marker when there was
 * more than one Time entry. Clicking it shows the day's Time entries. A day
 * without any is a link to add one.
 */
export function RegisterCell({ cell }: { cell: CellView }) {
  if (cell.entries.length === 0) {
    return (
      <Link
        href={cell.addTimeEntryHref}
        // Most cells are empty: don't prefetch a page for each of them.
        prefetch={false}
        aria-label={`Add a Time entry: ${cell.label}`}
        title="Add a Time entry"
        className="flex h-full min-h-10 w-full items-center justify-center rounded-md text-muted-foreground/40 outline-none hover:bg-muted hover:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Plus aria-hidden className="size-3.5" />
      </Link>
    );
  }
  return <CellPopover cell={cell} />;
}

function CellPopover({ cell }: { cell: CellView }) {
  // Hidden pages stay mounted (Activity), so close the detail when one of its
  // links is followed, or it would still be open on coming back.
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          "flex w-full flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-left tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted",
          cell.hasMissedClockOut && "ring-1 ring-destructive/40",
        )}
      >
        <span className="sr-only">{cell.label}: </span>
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          {cell.span ? (
            <Span span={cell.span} />
          ) : (
            // Every Time entry that day is Voided.
            <span className="text-muted-foreground">Voided</span>
          )}
          {cell.severalEntries && (
            <span
              title={`${cell.entryCount} Time entries`}
              className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-secondary px-1 text-[0.65rem] font-medium text-secondary-foreground"
            >
              <span aria-hidden>{cell.entryCount}</span>
              <span className="sr-only">, {cell.entryCount} Time entries</span>
            </span>
          )}
          {cell.correctionReasons.length > 0 && (
            <CorrectedMarker reasons={cell.correctionReasons} compact />
          )}
        </span>
        <span className="text-xs text-muted-foreground">
          <span className="sr-only">, worked </span>
          {cell.hours}
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a")) {
            setOpen(false);
          }
        }}
      >
        <CellDetail cell={cell} />
      </PopoverContent>
    </Popover>
  );
}

/** "09:00–17:30", "09:00–now", or "09:00–?" in red for a Missed clock-out. */
function Span({ span }: { span: NonNullable<CellView["span"]> }) {
  return (
    <span>
      {span.from}–
      {span.end === "unknown" ? (
        <span className="font-semibold text-destructive">
          <span aria-hidden>?</span>
          <span className="sr-only">? (Missed clock-out)</span>
        </span>
      ) : (
        span.to
      )}
    </span>
  );
}

/** What a cell expands into: that day's Time entries. */
export function CellDetail({ cell }: { cell: CellView }) {
  return (
    <>
      <PopoverHeader>
        <PopoverTitle>{cell.label}</PopoverTitle>
        <p className="text-muted-foreground tabular-nums">Worked {cell.hours}</p>
      </PopoverHeader>
      <TimeEntryList entries={cell.entries} />
      <Link
        href={cell.addTimeEntryHref}
        className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}
      >
        Add a Time entry
      </Link>
    </>
  );
}
