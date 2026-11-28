import { PencilLine } from "lucide-react";
import { cn } from "cn";

/**
 * Marks Corrected Time entries (or a Register cell with one), with the
 * Corrections' reasons shown on hover and read out to screen readers.
 */
export function CorrectedMarker({
  reasons,
  compact = false,
}: {
  reasons: string[];
  /** Only the icon, for a Register cell. */
  compact?: boolean;
}) {
  const title = `Corrected: ${reasons.join("; ")}`;
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-secondary text-[0.65rem] font-medium text-secondary-foreground",
        compact ? "size-4 justify-center" : "px-1.5 py-0.5",
      )}
    >
      <PencilLine aria-hidden className="size-3" />
      {!compact && <span aria-hidden>Corrected</span>}
      <span className="sr-only">, {title}</span>
    </span>
  );
}
