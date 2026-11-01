/**
 * Checks that the CDN and the server, with its database, both answer. Throwing marks the run as
 * failed, which raises the SiteDown alarm in site-stack.ts.
 */
const PATHS = ["/", "/api/health"];

export async function handler() {
  const problems = [];
  for (const path of PATHS) {
    const started = Date.now();
    try {
      const response = await fetch(process.env.SITE_URL + path, { signal: AbortSignal.timeout(20_000) });
      await response.arrayBuffer();
      console.log(JSON.stringify({ path, status: response.status, ms: Date.now() - started }));
      if (!response.ok) problems.push(`${path} returned ${response.status}`);
    } catch (error) {
      console.log(JSON.stringify({ path, error: String(error), ms: Date.now() - started }));
      problems.push(`${path}: ${error}`);
    }
  }
  if (problems.length) throw new Error(problems.join("; "));
}
