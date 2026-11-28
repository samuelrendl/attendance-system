"use client";

import { inputHints } from "@ui-sdk/core";
import { createParts, usePart, usePrimitive } from "@ui-sdk/react/primitive";
import { cn } from "cn";
import { useRef, useState } from "react";
import type { KioskEmployee } from "@/attendance";
import { Input } from "@/components/ui/input";
import { namePicker, type PickedEmployee } from "./name-picker";

export type { PickedEmployee };

const { Option } = createParts(namePicker, { option: "button" });

/**
 * The Kiosk's name step: a grid of active Employees to tap, filtered by
 * typing the first letters of a name. Built with UI SDK (ADR-0002).
 */
export function NameList({
  employees,
  onPick,
}: {
  employees: KioskEmployee[];
  onPick: (employee: PickedEmployee) => void;
}) {
  if (employees.length === 0) {
    return (
      <p className="text-muted-foreground">
        No Employees yet. The Admin adds them in the admin area.
      </p>
    );
  }

  return (
    <section aria-labelledby="pick-your-name" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="pick-your-name" className="text-lg text-muted-foreground">
          Tap your name
        </h2>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <StatusDot onSite /> On site
        </p>
      </div>
      <NamePicker employees={employees} onPick={onPick} />
    </section>
  );
}

function NamePicker({
  employees,
  onPick,
}: {
  employees: KioskEmployee[];
  onPick: (employee: PickedEmployee) => void;
}) {
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const picker = usePrimitive(namePicker, {
    employees,
    query,
    onPick,
    // A letter typed on a name: carry on typing in the search field.
    onType: (key) => {
      setQuery((typed) => typed + key);
      search.current?.focus();
    },
  });

  const names = usePart(
    picker,
    "root",
    {},
    {
      "aria-label": "Employees",
      className: "grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3",
      children: ({ shown }) =>
        shown.map((employee) => (
          <Option
            key={employee.id}
            value={employee.id}
            aria-label={employee.onSite ? `${employee.name}, on site` : employee.name}
            className="flex min-h-16 items-center gap-3 rounded-lg border bg-card px-4 py-3 text-left text-lg font-medium hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <StatusDot onSite={employee.onSite} />
            <span className="min-w-0 break-words">{employee.name}</span>
          </Option>
        )),
    },
    "div",
  );

  const noMatch = usePart(
    picker,
    "empty",
    {},
    { className: "text-muted-foreground", children: "No one matches. Check the spelling." },
    "p",
  );

  return (
    <>
      <Input
        ref={search}
        {...inputHints("search")}
        type="search"
        aria-label="Find your name"
        placeholder="Type the first letters of your name"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            picker.api.enter();
          }
        }}
        className="h-12 text-lg md:text-lg"
      />
      {names}
      {noMatch}
    </>
  );
}

/** Filled when the Employee is On site, an empty ring when not. */
function StatusDot({ onSite }: { onSite: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-3 shrink-0 rounded-full",
        onSite ? "bg-emerald-500" : "border-2 border-muted-foreground/40",
      )}
    />
  );
}
