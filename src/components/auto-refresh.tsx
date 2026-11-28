"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** How often the admin pages that show live figures re-render. */
const REFRESH_EVERY_MS = 30_000;

/**
 * Re-renders the current page's Server Components every 30 seconds, so live
 * figures (an On site Employee's hours, On site now) keep up with the clock.
 * Client state, such as an open cell, is kept.
 */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), REFRESH_EVERY_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
