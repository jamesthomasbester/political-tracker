/**
 * Runs after each successful Amplify deployment, which clears the CDN cache. Loads the busiest
 * pages so the first visitors don't pay for rendering them, and logs whether the CDN then held
 * each one. Throwing marks the run as failed, which raises the alarm in site-stack.ts.
 */
const PATHS = ["/", "/statistics", "/donations", "/interests", "/policies", "/divisions", "/elections", "/elections/vic-2026", "/compare", "/about"];

// The CDN's cache key includes Accept, so a warmed copy only serves browsers that send the same value.
const ACCEPT = [
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7", // Chrome, Edge
  "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", // Firefox, Safari
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function load(url, accept) {
  const started = Date.now();
  try {
    const response = await fetch(url, { headers: { accept, "accept-encoding": "br, gzip" }, signal: AbortSignal.timeout(30_000) });
    await response.arrayBuffer();
    return { ok: response.ok, status: response.status, ms: Date.now() - started, cache: response.headers.get("x-cache") };
  } catch (error) {
    return { ok: false, status: String(error), ms: Date.now() - started, cache: null };
  }
}

export async function handler() {
  const site = process.env.SITE_URL;
  // Give the new deployment a moment to take over from the old one.
  await sleep(Number(process.env.DELAY_MS ?? 30_000));

  const failed = [];
  for (const path of PATHS) {
    for (const accept of ACCEPT) {
      const result = await load(site + path, accept);
      console.log(JSON.stringify({ path, ...result }));
      if (!result.ok) failed.push(path);
    }
  }
  if (failed.length) throw new Error(`Couldn't load: ${[...new Set(failed)].join(", ")}`);
}
