/** One URL's reachability check, used by tests/links.test.ts. */

// 429 and the gateway errors are the host saying "not now", not "gone":
// github.com answered 112 cited URLs with 504 in one run (2026-11-09) while every one of them loaded in a browser.
const TRANSIENT = new Set([429, 502, 503, 504]);

// Exact URLs where getting no HTTP response at all says nothing about the page.
// Add one only after reading the page from another network.
// cyber.gov.au: on 2026-12-26 direct requests from the development host got no
// HTTP response, while a crawler on another network fetched this page's content.
const TRANSPORT_INCONCLUSIVE = new Set([
  "https://www.cyber.gov.au/business-government/protecting-devices-systems/hardening-systems-applications/system-hardening/hardening-microsoft-windows-11-workstations",
]);

export type Verdict = "reachable" | "limited" | "inconclusive" | "dead";

export async function checkUrl(
  url: string,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
  sleep: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<{ status: number; verdict: Verdict }> {
  let status = 0;
  let answered = false;
  for (const method of ["HEAD", "GET"] as const) {
    for (let attempt = 0; attempt < 3; attempt++) {
      let retryAfter = 0;
      try {
        const res = await request(url, {
          method,
          redirect: "follow",
          signal: AbortSignal.timeout(20000),
          headers: { "user-agent": "lexicanum-link-check" },
        });
        status = res.status;
        answered = true;
        retryAfter = Number(res.headers.get("retry-after")) || 0;
      } catch {
        status = 0;
      }
      if (!(TRANSIENT.has(status) || status === 0) || attempt === 2) break;
      // Honour Retry-After (capped), else back off 5 s, 10 s.
      const wait = Math.min(retryAfter || 5 * (attempt + 1), 30);
      await sleep(wait * 1000);
    }
    if (status < 400 && status !== 0) break;
  }
  // A host still throttling after retries is not evidence the page is gone.
  if (TRANSIENT.has(status)) return { status, verdict: "limited" };
  if (status !== 0 && status < 400) return { status, verdict: "reachable" };
  // Any HTTP answer, such as a 404 on HEAD before GET timed out, rules this out.
  if (!answered && TRANSPORT_INCONCLUSIVE.has(url)) return { status, verdict: "inconclusive" };
  return { status, verdict: "dead" };
}
