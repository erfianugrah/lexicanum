/**
 * Purge the Cloudflare zone cache after `wrangler deploy`.
 *
 * Why this exists: erfi.dev is a Workers Static Assets deploy, and the
 * assets platform serves HTML from a per-PoP cache with
 * `cf-cache-status: HIT` even though the HTML carries
 * `max-age=0, must-revalidate`. Most PoPs converge within a minute or
 * two of a deploy, but some hold yesterday's HTML far longer (observed:
 * 24+ minutes on 2026-08-17, when a reviewer read pre-deploy pages on
 * bare URLs while cache-busted URLs already served the new build).
 * Cloudflare's acceptance of a purge does not verify that the new content
 * is served at the edge.
 */

const ZONE_NAME = "erfi.dev";
const API_BASE = "https://api.cloudflare.com/client/v4";

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

class PurgeError extends Error {}

export async function runPurge(
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  request: Fetch = fetch,
  output: Pick<Console, "log" | "error"> = console,
): Promise<number> {
  const hostOnly = args.length === 1 && args[0] === "--host";
  const scope = hostOnly ? "host" : "zone";
  const token = env.CLOUDFLARE_API_TOKEN?.trim();
  const key = env.CLOUDFLARE_API_KEY?.trim();
  const email = env.CLOUDFLARE_EMAIL?.trim();
  const headers = new Headers({ "Content-Type": "application/json" });

  async function api(operation: string, path: string, init?: RequestInit): Promise<unknown> {
    let res: Response;
    try {
      res = await request(`${API_BASE}${path}`, { ...init, headers, redirect: "error" });
    } catch {
      throw new PurgeError(`${operation}: request failed`);
    }
    if (!res.ok) throw new PurgeError(`${operation}: HTTP ${res.status}`);

    let body: { success?: unknown; errors?: unknown; result?: unknown } | null;
    try {
      body = await res.json() as typeof body;
    } catch {
      throw new PurgeError(`${operation}: invalid JSON`);
    }
    const errors = body?.errors;
    if (body?.success !== true || (errors !== undefined && (!Array.isArray(errors) || errors.length > 0))) {
      throw new PurgeError(`${operation}: Cloudflare rejected the request`);
    }
    return body.result;
  }

  try {
    if (args.length !== 0 && !hostOnly) throw new PurgeError("usage: bun scripts/purge-cache.ts [--host]");
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    } else if (!hostOnly && key && email) {
      headers.set("X-Auth-Key", key);
      headers.set("X-Auth-Email", email);
    } else {
      throw new PurgeError(`${scope} cache purge: missing Cloudflare credentials`);
    }

    let zoneId: unknown = env.CLOUDFLARE_ZONE_ID;
    if (!hostOnly) {
      const zones = await api("zone lookup", `/zones?name=${ZONE_NAME}`);
      zoneId = Array.isArray(zones) ? zones[0]?.id : undefined;
    }
    if (typeof zoneId !== "string" || !/^[a-zA-Z0-9_-]+$/.test(zoneId)) {
      throw new PurgeError(hostOnly ? "host cache purge: missing or invalid zone ID" : "zone lookup: no valid zone ID returned");
    }

    await api(`${scope} cache purge`, `/zones/${zoneId}/purge_cache`, {
      method: "POST",
      body: JSON.stringify(hostOnly ? { hosts: [ZONE_NAME] } : { purge_everything: true }),
    });
    output.log(`purge-cache: Cloudflare accepted the ${scope} cache purge; verify published content at the edge`);
    return 0;
  } catch (error) {
    output.error(`purge-cache: ${error instanceof PurgeError ? error.message : `${scope} cache purge: unexpected failure`}`);
    return 1;
  }
}

if (import.meta.main) process.exitCode = await runPurge(process.argv.slice(2), process.env);
