/**
 * Runs after each successful deploy build, which clears the CDN cache. Loads the busiest pages so
 * the first visitors don't pay for rendering them, and logs whether the CDN then held each one.
 * Throwing marks the run as failed, which raises the alarm in site-stack.ts.
 */
const PATHS = ["/", "/statistics", "/donations", "/interests", "/policies", "/divisions", "/elections", "/elections/vic-2026", "/compare", "/about"];

// The CDN keeps a brotli and a gzip copy of each page; browsers almost all ask for brotli.
const ENCODINGS = ["br, gzip", "gzip"];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function load(url, encoding) {
  const started = Date.now();
  try {
    const response = await fetch(url, { headers: { accept: "text/html", "accept-encoding": encoding }, signal: AbortSignal.timeout(30_000) });
    await response.arrayBuffer();
    return { ok: response.ok, status: response.status, ms: Date.now() - started, cache: response.headers.get("x-cache") };
  } catch (error) {
    return { ok: false, status: String(error), ms: Date.now() - started, cache: null };
  }
}

export async function handler() {
  const site = process.env.SITE_URL;
  await sleep(Number(process.env.DELAY_MS ?? 0));

  const failed = [];
  for (const path of PATHS) {
    for (const encoding of ENCODINGS) {
      const result = await load(site + path, encoding);
      console.log(JSON.stringify({ path, encoding, ...result }));
      if (!result.ok) failed.push(path);
    }
  }
  if (failed.length) throw new Error(`Couldn't load: ${[...new Set(failed)].join(", ")}`);
}
