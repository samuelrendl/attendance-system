import { isWorkplaceDay, type WorkplaceDay } from "@/attendance";

/**
 * A workplace day asked for in the URL (`?week=YYYY-MM-DD`, `?day=…`), or
 * undefined if there's none or it isn't a real date.
 */
export function dayParam(value: string | string[] | undefined): WorkplaceDay | undefined {
  return typeof value === "string" && isWorkplaceDay(value) ? value : undefined;
}
