import { describe, expect, test } from "bun:test";
import { checkUrl } from "./link-availability";

const EXACT =
  "https://www.cyber.gov.au/business-government/protecting-devices-systems/hardening-systems-applications/system-hardening/hardening-microsoft-windows-11-workstations";

/** Replays one outcome per request, repeating the last; 0 means no HTTP response. */
async function run(url: string, ...outcomes: number[]) {
  let requests = 0;
  const waits: number[] = [];
  const result = await checkUrl(
    url,
    async () => {
      const status = outcomes[Math.min(requests++, outcomes.length - 1)]!;
      if (status === 0) throw new Error("no response");
      return new Response(null, { status });
    },
    async (ms) => void waits.push(ms),
  );
  return { ...result, requests, waits };
}

describe("card208 link availability", () => {
  test("card208 exact URL with no response is inconclusive only after every retry", async () => {
    expect(await run(EXACT, 0)).toEqual({
      status: 0,
      verdict: "inconclusive",
      requests: 6,
      waits: [5000, 10000, 5000, 10000],
    });
  });

  test("card208 unrelated URLs with no response stay dead, same host and near matches included", async () => {
    for (const url of [`${EXACT}/publication`, `${EXACT}/`, "https://www.cyber.gov.au/", "https://example.com/"]) {
      expect((await run(url, 0)).verdict).toBe("dead");
    }
  });

  test("card208 a 404 on the exact URL is dead", async () => {
    expect((await run(EXACT, 404)).verdict).toBe("dead");
    // HEAD answered 404, then GET got nothing.
    expect((await run(EXACT, 404, 0)).verdict).toBe("dead");
    // HEAD got nothing, then GET answered 404.
    expect((await run(EXACT, 0, 0, 0, 404)).verdict).toBe("dead");
  });

  test("card208 a transient status stays limited", async () => {
    expect((await run(EXACT, 503)).verdict).toBe("limited");
    expect((await run("https://example.com/", 429)).verdict).toBe("limited");
  });

  test("card208 a response makes the URL reachable, including after a failed attempt", async () => {
    expect(await run(EXACT, 200)).toEqual({ status: 200, verdict: "reachable", requests: 1, waits: [] });
    expect((await run(EXACT, 0, 200)).verdict).toBe("reachable");
  });
});
