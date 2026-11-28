"use client";

import { cn } from "cn";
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
 * more than one Time entry. Clicking it shows the day's Time entries.
 */
export function RegisterCell({ cell }: { cell: CellView }) {
  if (!cell.span) {
    return <span className="sr-only">No Time entries</span>;
  }

  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          "flex w-full flex-col items-start gap-0.5 rounded-md px-2 py-1.5 text-left tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted",
          cell.hasMissedClockOut && "ring-1 ring-destructive/40",
        )}
      >
        <span className="sr-only">{cell.label}: </span>
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <Span span={cell.span} />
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
      <PopoverContent align="start">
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
    </>
  );
}
