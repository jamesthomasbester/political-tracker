"use client";

import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { useEffect, useRef } from "react";

const MAX_ERRORS_PER_PAGE_LOAD = 5;
const SESSION_KEY = "pt-visit";

function optedOut() {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1" || nav.webdriver;
}

function send(event: Record<string, unknown>) {
  if (process.env.NODE_ENV !== "production" || optedOut()) return;
  navigator.sendBeacon("/api/telemetry", JSON.stringify(event));
}

const sendAtPage = (event: Record<string, unknown>) => send({ ...event, path: location.pathname });

/** A random ID for this browser tab. sessionStorage clears when the tab closes, so a returning visitor can't be recognised. */
function visitId() {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return undefined;
  }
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

/** Marked links report their own type and label; any other link off the site reports the site's name. */
function reportClick(event: MouseEvent) {
  if (event.type === "auxclick" && event.button !== 1) return;
  const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!link) return;
  const { track, trackLabel } = link.dataset;
  if (track) {
    sendAtPage({ kind: "click", type: track, label: trackLabel, sid: visitId() });
  } else if (/^https?:$/.test(link.protocol) && link.hostname !== location.hostname) {
    sendAtPage({ kind: "click", type: "outbound", label: link.hostname, sid: visitId() });
  }
}

// Defined outside the component: the callback's identity must not change, or vitals are reported twice.
function reportVital(metric: { name: string; value: number; rating: string }) {
  sendAtPage({ kind: "vital", name: metric.name, value: metric.value, rating: metric.rating });
}

/** Anonymous, cookieless measurement. A cookie would also split the CDN cache, whose key includes cookies. */
export function Telemetry() {
  const pathname = usePathname();
  const previous = useRef<string | null>(null);
  useReportWebVitals(reportVital);

  useEffect(() => {
    sendAtPage({
      kind: "view",
      from: previous.current ?? undefined,
      ref: previous.current === null ? externalReferrer() : undefined,
      sid: visitId(),
    });
    previous.current = pathname;
  }, [pathname]);

  useEffect(() => {
    let sent = 0;
    const report = (message: string) => {
      if (sent++ < MAX_ERRORS_PER_PAGE_LOAD) sendAtPage({ kind: "error", message });
    };
    const onError = (e: ErrorEvent) => report(e.message || "Unknown error");
    const onRejection = (e: PromiseRejectionEvent) => report(e.reason instanceof Error ? e.reason.message : "Unhandled rejection");
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    document.addEventListener("click", reportClick);
    document.addEventListener("auxclick", reportClick);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      document.removeEventListener("click", reportClick);
      document.removeEventListener("auxclick", reportClick);
    };
  }, []);

  return null;
}

/** Counts a page being opened under its real name, however the visitor got there, including from the CDN. */
export function TrackOpen({ type, label }: { type: "member" | "policy" | "bill" | "party" | "electorate" | "district" | "donor"; label: string }) {
  useEffect(() => {
    sendAtPage({ kind: "open", type, label, sid: visitId() });
  }, [type, label]);
  return null;
}

/** Reports a search, deliberately without the visit ID or the page. */
export function TrackSearch({ area, term, results }: { area: "home" | "votes" | "policies" | "interests" | "donors"; term: string; results?: number }) {
  useEffect(() => {
    if (term) send({ kind: "search", area, term, results });
  }, [area, term, results]);
  return null;
}
