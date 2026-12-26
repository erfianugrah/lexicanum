import { describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyGlosses, type Flag, flagsFrom, main, tasksFor, withoutInserts } from "../scripts/jargon-review";
import { ModelError } from "../scripts/tell-review";

const flag = (line: number, term: string, gloss = "pause new writes"): Flag => ({ file: "a.mdx", line, term, gloss });
const review = (raw: string, terms: string[], only?: Set<number>) =>
  tasksFor("a.mdx", raw, only).flatMap((t) =>
    flagsFrom(
      terms.map((term) => ({ term, gloss: "pause new writes" })),
      t,
    ),
  );

describe("card139 jargon review", () => {
  test("flags the first use only", () => {
    const raw = "## Quiesce\n\nFirst we quiesce the primary.\n\nThen quiesce again.\n";
    expect(review(raw, ["quiesce"]).map((f) => f.line)).toEqual([3]);
  });

  test("an earlier gloss suppresses a later flag, a later one does not excuse the first use", () => {
    expect(review("We quiesce (pause new writes) first.\n\nThen quiesce again.\n", ["quiesce"])).toEqual([]);
    expect(review("We quiesce first.\n\nThen quiesce (pause new writes) again.\n", ["quiesce"]).map((f) => f.line)).toEqual([1]);
  });

  test("only first uses in changed paragraphs count, with preceding prose as context", () => {
    const raw = "We quiesce first.\n\nThen a hairpin route and quiesce.\n";
    const [task] = tasksFor("a.mdx", raw, new Set([3]));
    expect(task?.request).toContain("L1: We quiesce first.");
    expect(task?.request).toEndWith("Review lines: 3");
    expect(review(raw, ["quiesce", "hairpin"], new Set([3])).map((f) => f.term)).toEqual(["hairpin"]);
  });

  test("ignores code, abbreviations and terms that are not in the doc", () => {
    expect(review("Run `quiesce` with NAT here.\n", ["quiesce", "NAT", "split-horizon"])).toEqual([]);
  });

  test("jargon-ok clears only a quote found in that paragraph", () => {
    const raw = "We quiesce the primary.\n\n{/* jargon-ok: quiesce the primary */}\n";
    expect(review(raw, ["quiesce"])).toEqual([]);
    expect(review(raw.replace("quiesce the primary */", "quiesce the replica */"), ["quiesce"])).toHaveLength(1);
    expect(review("We quiesce the primary.\n\n```mdx\n{/* jargon-ok: quiesce the primary */}\n```\n", ["quiesce"])).toHaveLength(1);
    expect(review("We quiesce the primary.\n\n`{/* jargon-ok: quiesce the primary */}`\n", ["quiesce"])).toHaveLength(1);
  });

  test("apply only inserts, and removing the inserts recovers the original", () => {
    const raw = "---\ntitle: x\n---\n\nWe quiesce, then use a hairpin route.\r\n";
    const { text, inserts, skipped } = applyGlosses(raw, [flag(5, "quiesce"), flag(5, "hairpin route", "traffic that turns back")]);
    expect(text).toContain("We quiesce (pause new writes), then use a hairpin route (traffic that turns back).\r\n");
    expect(skipped).toEqual([]);
    expect(withoutInserts(text, inserts)).toBe(raw);
  });

  test.each([
    "We **quiesce** it.",
    "See [how to quiesce it](/guides/x).",
    "See [how to\nquiesce it](/guides/x).",
    'It says "please quiesce now" here.',
    "Run `a\nquiesce b` now.",
    "We quiesce and quiesce.",
    "The quiesce-based path.",
    "## quiesce",
    "| quiesce |",
    "```\nquiesce\n```",
  ])("apply leaves %p alone", (raw) => {
    const line = raw.split("\n").findIndex((l) => l.includes("quiesce")) + 1;
    expect(applyGlosses(raw, [flag(line, "quiesce")]).text).toBe(raw);
  });

  test.each(["x", "see (below) now", "uses {braces} here", "the NAT thing", "ends with stop."])("rejects the gloss %p", (gloss) => {
    expect(applyGlosses("We quiesce it.", [flag(1, "quiesce", gloss)]).skipped).toHaveLength(1);
  });

  test("overlapping terms are ambiguous", () => {
    expect(applyGlosses("A hairpin route here.", [flag(1, "hairpin"), flag(1, "hairpin route")]).inserts).toEqual([]);
  });

  test("file mode: review leaves the doc, apply edits it, a model failure writes nothing", async () => {
    const dir = mkdtempSync(join(tmpdir(), "jargon-"));
    const a = join(dir, "a.mdx");
    const b = join(dir, "b.mdx");
    for (const f of [a, b]) writeFileSync(f, "We quiesce it.\n");
    const ask = async () => [{ term: "quiesce", gloss: "pause new writes" }];
    let calls = 0;
    const failSecond = async () => {
      if (calls++) throw new ModelError("down");
      return ask();
    };

    expect(await main(["--apply", a, b], failSecond)).toBe(2);
    expect(await main([a], ask)).toBe(1);
    expect(readFileSync(a, "utf8")).toBe("We quiesce it.\n");
    expect(await main(["--apply", a], ask)).toBe(0);
    expect(readFileSync(a, "utf8")).toBe("We quiesce (pause new writes) it.\n");
    expect(await main(["--apply"], ask)).toBe(2);
    expect(await main([], ask)).toBe(2);
  });
});
