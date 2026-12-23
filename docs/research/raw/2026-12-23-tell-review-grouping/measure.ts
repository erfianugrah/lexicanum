/**
 * How much does a tell-review verdict depend on the paragraphs that share its
 * request? Sends the same paragraphs alone and in groups, `REPS` times each.
 *   sx OPENROUTER_API_KEY=OPENROUTER_API_KEY -- bun docs/research/raw/2026-12-23-tell-review-grouping/measure.ts > result.json
 */
import { readFileSync } from "node:fs";
import { accept, changedLines, paragraphs, titles, touched, type Para } from "../../../../scripts/tell-review";
import { parseMdx } from "../../../../tests/lib/mdx";

const REPS = 2;
const PROMPT = readFileSync("scripts/tell-review-prompt.md", "utf8");
const git = (...a: string[]) => Bun.spawnSync(["git", ...a]).stdout.toString();

// The 30 paragraphs hand-labelled on 2026-11-19: P05, P11 and P15 hold a tell.
const sheet: Para[] = [...readFileSync("docs/research/2026-11-19-erfi-review-labels.md", "utf8")
  .matchAll(/^## P(\d+)\n\n([\s\S]*?)\n\nYour marks:/gm)].map((m) => ({ line: Number(m[1]), lines: [], text: m[2]!.replace(/\n/g, " ") }));

// The paragraphs of the push that CI run 23102 refused.
const F = "src/content/docs/reference/small-cluster-operations-gotchas.mdx";
const doc = parseMdx(F, git("show", `489393c8:${F}`));
const push = touched([...titles(doc), ...paragraphs(doc)].sort((a, b) => a.line - b.line),
  changedLines(git("diff", "-U0", "f941b3ff", "489393c8", "--", F)).get(F)!);

async function ask(group: Para[]) {
  const t0 = performance.now();
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", signal: AbortSignal.timeout(60_000),
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "google/gemini-4-argon", temperature: 0, seed: 7, max_tokens: 4000, response_format: { type: "json_object" },
        messages: [{ role: "system", content: PROMPT }, { role: "user", content: group.map((p) => `L${p.line}: ${p.text}`).join("\n\n") }] }),
    });
    const j: any = await res.json().catch(() => ({}));
    try {
      const flags = JSON.parse(String(j.choices[0].message.content).replace(/^\s*```(?:json)?/, "").replace(/```\s*$/, "")).flags as unknown[];
      return { ms: performance.now() - t0, cost: j.usage?.cost ?? 0, flags: flags.map((f) => accept(f, "x", group, [])).filter((f) => f !== null) };
    } catch {
      if (attempt === 2) return { ms: performance.now() - t0, cost: 0, flags: [], error: `HTTP ${res.status}` };
    }
  }
}

const jobs: { set: string; size: number; rep: number; g: Para[] }[] = [];
for (const [set, paras] of [["sheet", sheet], ["push", push]] as const)
  for (const size of [1, 10])
    for (let rep = 0; rep < REPS; rep++) for (let i = 0; i < paras.length; i += size) jobs.push({ set, size, rep, g: paras.slice(i, i + size) });
const out: any[] = [];
const queue = [...jobs];
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let j = queue.shift(); j; j = queue.shift()) out.push({ set: j.set, size: j.size, rep: j.rep, lines: j.g.map((p) => p.line), ...(await ask(j.g)) });
}));
const rows = [];
for (const set of ["sheet", "push"]) for (const size of [1, 10]) {
  const mine = out.filter((o) => o.set === set && o.size === size);
  const reps = Array.from({ length: REPS }, (_, rep) => [...new Set(mine.filter((o) => o.rep === rep).flatMap((o) => o.flags.map((f: any) => f.line)))].sort((a: any, b: any) => a - b));
  const ms = mine.map((o) => o.ms).sort((a, b) => a - b);
  rows.push({ set, size, calls: mine.length / REPS, errors: mine.filter((o) => o.error).length, flaggedPerRun: reps, usdPerRun: +(mine.reduce((a, o) => a + o.cost, 0) / REPS).toFixed(4), msMedian: Math.round(ms[ms.length >> 1]), msMax: Math.round(ms.at(-1)) });
}
const quotes = out.filter((o) => o.size === 1 && o.rep === 0).flatMap((o) => o.flags.map((f: any) => ({ set: o.set, line: f.line, kind: f.kind, quote: f.quote })));
console.log(JSON.stringify({ sheet: sheet.length, push: push.length, reps: REPS, rows, quotesAlone: quotes }, null, 1));
