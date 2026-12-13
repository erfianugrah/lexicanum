import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { inspectBuiltDocs } from "./lib/corpus";
import { parseMdx } from "./lib/mdx";

const docs = [
  parseMdx("guides/published.mdx", "---\ntitle: Published\n---\nPublished text."),
  parseMdx("reference/draft.md", "---\ntitle: Draft\ndraft: true\n---\nDraft text."),
];

let dist: string;

function writePage(path: string, html = "<html><body>Content</body></html>") {
  const file = join(dist, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), "lexicanum-built-docs-"));
  writePage("index.html");
  writePage("404.html");
  writePage("reference/old/index.html", '<meta http-equiv="refresh" content="0;url=/guides/published/">');
});

afterEach(() => rmSync(dist, { recursive: true }));

test("production count excludes drafts, the homepage, and redirect stubs", () => {
  writePage("guides/published/index.html");

  expect(inspectBuiltDocs(docs, dist)).toEqual({
    total: 3,
    expected: 1,
    actual: 1,
    missing: [],
    publishedDrafts: [],
  });
});

test("an extra page exceeds the published count", () => {
  writePage("guides/published/index.html");
  writePage("extra/index.html");

  expect(inspectBuiltDocs(docs, dist)).toMatchObject({ expected: 1, actual: 2 });
});

test("a missing published page falls below the published count", () => {
  expect(inspectBuiltDocs(docs, dist)).toMatchObject({
    expected: 1,
    actual: 0,
    missing: ["guides/published.mdx"],
  });
});

test("a published draft cannot mask a missing page even when the counts match", () => {
  writePage("reference/draft/index.html");

  expect(inspectBuiltDocs(docs, dist)).toMatchObject({
    expected: 1,
    actual: 1,
    missing: ["guides/published.mdx"],
    publishedDrafts: ["reference/draft.md"],
  });
});
