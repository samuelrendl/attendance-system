import { Ban, PencilLine, type LucideIcon } from "lucide-react";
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
  return (
    <Marker icon={PencilLine} label="Corrected" title={`Corrected: ${reasons.join("; ")}`} compact={compact} />
  );
}

/** Marks a Voided Time entry, with the void's reason shown on hover and read out to screen readers. */
export function VoidedMarker({ reason }: { reason: string }) {
  return <Marker icon={Ban} label="Voided" title={`Voided: ${reason}`} />;
}

/**
 * A Time entry's marker: Voided with the void's reason once Voided,
 * otherwise Corrected with its latest Correction's reason, and none if it
 * was never Corrected (`reason` is null).
 */
export function EntryMarker({ voided, reason }: { voided: boolean; reason: string | null }) {
  if (voided) {
    return <VoidedMarker reason={reason ?? ""} />;
  }
  return reason === null ? null : <CorrectedMarker reasons={[reason]} />;
}

function Marker({
  icon: Icon,
  label,
  title,
  compact = false,
}: {
  icon: LucideIcon;
  label: string;
  title: string;
  compact?: boolean;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 rounded-full bg-secondary text-[0.65rem] font-medium text-secondary-foreground",
        compact ? "size-4 justify-center" : "px-1.5 py-0.5",
      )}
    >
      <Icon aria-hidden className="size-3" />
      {!compact && <span aria-hidden>{label}</span>}
      <span className="sr-only">, {title}</span>
    </span>
  );
}
