import Link from "next/link";
import { sameWeek } from "@/attendance";
import { buttonVariants } from "@/components/ui/button";
import { formatWeek } from "@/lib/format";

/**
 * The week shown, with Previous week and Next week links (and This week when
 * another week is shown). The links go to `path` with `?week=` set to that
 * week's Monday; This week goes to `path` without one.
 */
export function WeekNav({
  path,
  week,
  today,
}: {
  path: string;
  week: { days: string[]; previous: string; next: string };
  today: string;
}) {
  const isThisWeek = sameWeek(week.days[0], today);
  return (
    <nav aria-label="Weeks" className="flex flex-wrap items-center gap-2">
      <p className="mr-auto font-medium tabular-nums">{formatWeek(week.days[0])}</p>
      <Link
        href={`${path}?week=${week.previous}`}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        Previous week
      </Link>
      {!isThisWeek && (
        <Link href={path} className={buttonVariants({ variant: "outline", size: "sm" })}>
          This week
        </Link>
      )}
      <Link
        href={`${path}?week=${week.next}`}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        Next week
      </Link>
    </nav>
  );
}
