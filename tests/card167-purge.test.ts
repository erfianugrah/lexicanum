import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { runPurge } from "../scripts/purge-cache";

const zoneId = "00000000000000000000000000000000";
const hostEnv = { CLOUDFLARE_API_TOKEN: "fixture-token", CLOUDFLARE_ZONE_ID: zoneId };
const legacyEnv = { CLOUDFLARE_API_KEY: "fixture-key", CLOUDFLARE_EMAIL: "cache@example.com" };
const api = "https://api.cloudflare.com/client/v4";
const purgeUrl = `${api}/zones/${zoneId}/purge_cache`;

async function attempt(args: readonly string[], env: NodeJS.ProcessEnv, ...responses: (Response | Error)[]) {
  const requests: { url: string; init: RequestInit }[] = [];
  const logs: string[] = [];
  const errors: string[] = [];
  const status = await runPurge(args, env, async (url, init) => {
    requests.push({ url, init });
    const response = responses.shift();
    if (!response || response instanceof Error) throw response ?? new Error("unexpected request");
    return response;
  }, {
    log: (message: string) => logs.push(message),
    error: (message: string) => errors.push(message),
  });
  return { status, requests, logs, errors };
}

const accepted = () => Response.json({ success: true });
const zoneFound = () => Response.json({ success: true, result: [{ id: zoneId }] });

test.each([
  ["HTTP failure even if the response claims success", () => Response.json({ success: true }, { status: 403, statusText: "fixture-token" }), "HTTP 403"],
  ["API rejection on HTTP 200", () => Response.json({ success: false, errors: [{ message: "fixture-token" }] }), "Cloudflare rejected"],
  ["nonempty errors on HTTP 200 with success:true", () => Response.json({ success: true, errors: [{ message: "fixture-token" }] }), "Cloudflare rejected"],
  ["malformed errors field", () => Response.json({ success: true, errors: "fixture-token" }), "Cloudflare rejected"],
  ["invalid JSON", () => new Response("fixture-token"), "invalid JSON"],
  ["missing API success flag", () => Response.json({}), "Cloudflare rejected"],
  ["network failure", () => new Error("fixture-token"), "request failed"],
] as const)("host purge fails safely: %s", async (_label, response, reason) => {
  const { status, requests, logs, errors } = await attempt(["--host"], hostEnv, response());
  expect(status).toBe(1);
  expect(requests.map(({ url }) => url)).toEqual([purgeUrl]);
  expect(logs).toEqual([]);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain(reason);
  expect(errors[0]).not.toContain("fixture-token");
  expect(errors[0]).not.toContain(zoneId);
});

test("accepted host purge sends only the existing host scope", async () => {
  const { status, requests, logs, errors } = await attempt(["--host"], hostEnv, Response.json({ success: true, errors: [] }));
  expect(status).toBe(0);
  expect(errors).toEqual([]);
  expect(requests).toHaveLength(1);
  const [{ url, init }] = requests;
  expect(url).toBe(purgeUrl);
  expect(init.method).toBe("POST");
  expect(JSON.parse(String(init.body))).toEqual({ hosts: ["erfi.dev"] });
  expect(new Headers(init.headers).get("Authorization")).toBe("Bearer fixture-token");
  expect(logs).toEqual([expect.stringContaining("accepted")]);
  expect(logs[0]).not.toContain(zoneId);
});

test("zone purge retains legacy auth, lookup and full-zone scope", async () => {
  const { status, requests, errors } = await attempt([], legacyEnv, zoneFound(), accepted());
  expect(status).toBe(0);
  expect(errors).toEqual([]);
  expect(requests.map(({ url }) => url)).toEqual([`${api}/zones?name=erfi.dev`, purgeUrl]);
  for (const { init } of requests) {
    expect(new Headers(init.headers).get("X-Auth-Key")).toBe("fixture-key");
    expect(new Headers(init.headers).get("X-Auth-Email")).toBe("cache@example.com");
  }
  expect(requests[1].init.method).toBe("POST");
  expect(JSON.parse(String(requests[1].init.body))).toEqual({ purge_everything: true });
});

test("zone lookup rejection stops before purge; zone purge rejection returns failure", async () => {
  const reject = () => Response.json({ success: false });
  const lookupFailure = await attempt([], hostEnv, reject());
  expect(lookupFailure.status).toBe(1);
  expect(lookupFailure.requests.map(({ url }) => url)).toEqual([`${api}/zones?name=erfi.dev`]);
  expect(lookupFailure.errors[0]).toContain("zone lookup");
  const purgeFailure = await attempt([], hostEnv, zoneFound(), reject());
  expect(purgeFailure.status).toBe(1);
  expect(purgeFailure.requests[1].url).toBe(purgeUrl);
  expect(purgeFailure.errors[0]).toContain("zone cache purge");
});

test.each([
  { label: "zone: missing credentials", args: [], env: {} },
  { label: "host: missing zone ID", args: ["--host"], env: { CLOUDFLARE_API_TOKEN: "fixture-token" } },
  { label: "host: invalid zone ID", args: ["--host"], env: { ...hostEnv, CLOUDFLARE_ZONE_ID: "../wrong" } },
  { label: "host: no fallback to legacy credentials", args: ["--host"], env: { ...legacyEnv, CLOUDFLARE_ZONE_ID: zoneId } },
  { label: "host: reject a broad purge argument", args: ["--host", "--purge-everything"], env: hostEnv },
])("refuses to send an unconfigured or unsafe purge ($label)", async ({ args, env }) => {
  const { status, requests, logs, errors } = await attempt(args, env);
  expect(status).toBe(1);
  expect(requests).toEqual([]);
  expect(logs).toEqual([]);
  expect(errors).toHaveLength(1);
});

test("Forgejo reports both purge results in a job separate from publication", () => {
  const { on, jobs } = parse(readFileSync(new URL("../.forgejo/workflows/deploy.yml", import.meta.url), "utf8"));
  expect(on.workflow_dispatch?.inputs?.purge_zone).toMatchObject({ type: "boolean", default: false });
  const commands = jobs["build-and-deploy"].steps.map((step: { run?: string }) => step.run ?? "");
  expect(commands.join("\n")).not.toContain("scripts/purge-cache.ts");

  const purge = jobs["purge-cloudflare-cache"];
  expect(purge.needs).toEqual(["build-and-deploy"]);
  expect(purge.if).toContain("needs.build-and-deploy.result == 'success'");
  const steps = purge.steps as { run?: string; id?: string; if?: string; "continue-on-error"?: boolean }[];
  const zone = steps.find((step) => step.run === "bun scripts/purge-cache.ts");
  const host = steps.find((step) => step.run === "bun scripts/purge-cache.ts --host");
  expect(zone).toBeDefined();
  expect(zone?.if).toBe("github.event_name == 'workflow_dispatch' && inputs.purge_zone == true");
  expect(host).toBeDefined();
  expect(steps.indexOf(host!)).toBeGreaterThan(steps.indexOf(zone!));
  expect(host?.if).toContain(`failure() && steps.${zone?.id}.outcome == 'failure'`);
  expect(host?.if).toMatch(/^success\(\) \|\| /);
  for (const item of [purge, zone, host]) expect(item["continue-on-error"]).not.toBe(true);
});
