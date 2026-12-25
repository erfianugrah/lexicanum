/**
 * Every label is laid out in Courier (src/lib/graphviz-mono-layout.mjs). The
 * page draws labels in Inconsolata; a chart laid out for Graphviz's default,
 * Times, gets boxes narrower than its text.
 */
import { describe, expect, test } from "bun:test";
import { Graphviz } from "@hpcc-js/wasm/graphviz";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import rehypeGraphvizMonoLayout from "../src/lib/graphviz-mono-layout.mjs";

const layout = (dot: string) => {
  const text = { type: "text", value: dot };
  const code = { type: "element", tagName: "code", properties: { className: ["language-dot"] }, children: [text] };
  rehypeGraphvizMonoLayout()({ type: "root", children: [code] });
  return text.value;
};
const fonts = (svg: string) => [...new Set([...svg.matchAll(/<text[^>]*font-family="([^",]*)/g)].map((m) => m[1]!))];
const graphviz = await Graphviz.load();

describe("graphviz-mono-layout", () => {
  test.each([
    ["no font named", 'digraph g {\n  a [label="one"];\n  a -> b [label="two"];\n  label="three";\n}'],
    ["one line", 'digraph { a -> b [label="two"] }'],
    ["the documented boilerplate", 'digraph {\n  fontname="Helvetica,Arial,sans-serif";\n  node [fontname="Helvetica,Arial,sans-serif"];\n  a -> b [label="two"];\n}'],
    ["an unquoted font, strict, a comment first", "// c\nstrict graph g {\n  node [fontname=Helvetica];\n  a -- b;\n}"],
  ])("%s", (_name, dot) => {
    expect(fonts(graphviz.dot(layout(dot)))).toEqual(["Courier"]);
  });

  test("every chart on the site", () => {
    const root = join(import.meta.dir, "../src/content/docs");
    const bad: string[] = [];
    let charts = 0;
    for (const file of readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /\.mdx?$/.test(f))) {
      for (const m of readFileSync(join(root, file), "utf8").matchAll(/^[ \t]*```(?:dot|graphviz)\b[^\n]*\n([\s\S]*?)^[ \t]*```/gm)) {
        charts++;
        const other = fonts(graphviz.dot(layout(m[1]!))).filter((f) => f !== "Courier");
        if (other.length) bad.push(`${file}: ${other.join(", ")}`);
      }
    }
    expect(charts).toBeGreaterThan(200);
    expect(bad).toEqual([]);
  }, 60_000);
});
