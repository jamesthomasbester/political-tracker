"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Feature } from "geojson";
import type { Map as MapLibreMap } from "maplibre-gl";

// OpenFreeMap: free OpenStreetMap vector tiles, no key or usage limits. Attribution comes with the style.
const STYLES = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
const ABS_ATTRIBUTION = '<a href="https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs-edition-3/jul2021-jun2026">Boundaries © ABS</a>';

type Outline = Feature & { bbox: [number, number, number, number]; properties: { name: string; area_sqkm: number } };

/** Follows the site's theme toggle, which falls back to the OS setting. */
function isDark() {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}

/**
 * An electorate's boundary on a street map. `src` is one of the outlines in
 * public/boundaries/, built by scripts/build_boundaries.py; `boundary` says which boundaries they are.
 */
export function ElectorateMap({ src, name, boundary }: { src: string; name: string; boundary: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let map: MapLibreMap | undefined;
    let cancelled = false;
    const cleanups: (() => void)[] = [];

    (async () => {
      try {
        const [maplibregl, outline] = await Promise.all([
          import("maplibre-gl"),
          fetch(src).then((r) => (r.ok ? (r.json() as Promise<Outline>) : Promise.reject(new Error(`${r.status} ${src}`)))),
        ]);
        if (cancelled || !container.current) return;
        setArea(outline.properties.area_sqkm);
        // MapLibre finds its worker next to its own file, which bundling moves; have the bundler emit it instead.
        maplibregl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

        let dark = isDark();
        const m = new maplibregl.Map({
          container: container.current,
          style: dark ? STYLES.dark : STYLES.light,
          bounds: outline.bbox,
          fitBoundsOptions: { padding: 24 },
          // Scrolling the page shouldn't zoom the map: zoom needs Ctrl/⌘ + scroll, pan needs two fingers.
          cooperativeGestures: true,
          attributionControl: { compact: true, customAttribution: ABS_ATTRIBUTION },
        });
        map = m;
        m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
        m.addControl(new maplibregl.FullscreenControl(), "top-right");

        // Re-added after every style load, so switching theme keeps the outline.
        m.on("style.load", () => {
          const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#285347";
          m.addSource("electorate", { type: "geojson", data: outline });
          m.addLayer({ id: "electorate-fill", type: "fill", source: "electorate", paint: { "fill-color": accent, "fill-opacity": 0.12 } });
          m.addLayer({
            id: "electorate-line",
            type: "line",
            source: "electorate",
            paint: { "line-color": accent, "line-width": 3 },
            layout: { "line-join": "round" },
          });
        });
        m.on("error", (e) => console.warn("Map:", e.error?.message));

        const restyle = () => {
          if (isDark() === dark) return;
          dark = !dark;
          m.setStyle(dark ? STYLES.dark : STYLES.light);
        };
        const observer = new MutationObserver(restyle);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
        const media = matchMedia("(prefers-color-scheme: dark)");
        media.addEventListener("change", restyle);
        cleanups.push(() => observer.disconnect(), () => media.removeEventListener("change", restyle));
      } catch (err) {
        // No WebGL, a blocked tile server or a missing outline: say so instead of showing a blank box.
        console.warn("Map unavailable:", err);
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      cleanups.forEach((f) => f());
      map?.remove();
    };
  }, [src]);

  return (
    <figure>
      {failed ? (
        <p className="rounded-md bg-surface-2 p-4 text-sm text-ink-2">The map couldn&apos;t be loaded in this browser.</p>
      ) : (
        <div
          ref={container}
          role="region"
          aria-label={`Map of the boundary of ${name}`}
          className="aspect-[4/3] w-full overflow-hidden rounded-md border border-line bg-surface-2"
        />
      )}
      <figcaption className="mt-2 text-xs text-ink-2">
        {area !== null && `Area: ${area.toLocaleString("en-AU", { maximumFractionDigits: area < 100 ? 1 : 0 })} km². `}
        {boundary} Map data ©{" "}
        <a className="link" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, tiles by{" "}
        <a className="link" href="https://openfreemap.org">OpenFreeMap</a>.
      </figcaption>
    </figure>
  );
}
