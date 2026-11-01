"use client";

import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { useEffect, useRef } from "react";

const MAX_ERRORS_PER_PAGE_LOAD = 5;

function optedOut() {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1";
}

function send(event: Record<string, unknown>) {
  if (process.env.NODE_ENV !== "production" || optedOut()) return;
  navigator.sendBeacon("/api/telemetry", JSON.stringify({ ...event, path: location.pathname }));
}

/** The referring site's name, only when the visitor came from another site. */
function externalReferrer() {
  try {
    const { hostname } = new URL(document.referrer);
    return hostname === location.hostname ? undefined : hostname;
  } catch {
    return undefined;
  }
}

// Defined outside the component: the callback's identity must not change, or vitals are reported twice.
function reportVital(metric: { name: string; value: number; rating: string }) {
  send({ kind: "vital", name: metric.name, value: metric.value, rating: metric.rating });
}

/** Anonymous, cookieless measurement. A cookie would also split the CDN cache, whose key includes cookies. */
export function Telemetry() {
  const pathname = usePathname();
  const firstView = useRef(true);
  useReportWebVitals(reportVital);

  useEffect(() => {
    send({ kind: "view", ref: firstView.current ? externalReferrer() : undefined });
    firstView.current = false;
  }, [pathname]);

  useEffect(() => {
    let sent = 0;
    const report = (message: string) => {
      if (sent++ < MAX_ERRORS_PER_PAGE_LOAD) send({ kind: "error", message });
    };
    const onError = (e: ErrorEvent) => report(e.message || "Unknown error");
    const onRejection = (e: PromiseRejectionEvent) => report(e.reason instanceof Error ? e.reason.message : "Unhandled rejection");
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
