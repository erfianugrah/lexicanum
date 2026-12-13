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

const published = "/guides/published";
const redirects = { "/reference/old/": published };
let dist: string;

// Captured from the static Astro build, with source and target paths parameterised.
function redirectHtml(from: string, to = published) {
  return `<!doctype html><title>Redirecting to: ${to}</title><meta http-equiv="refresh" content="0;url=${to}"><meta name="robots" content="noindex"><link rel="canonical" href="https://erfi.dev${to}"><body>\t<a href="${to}">Redirecting from <code>${from}</code> to <code>${to}</code></a></body>`;
}

function inspect(aliases: Readonly<Record<string, string>> = redirects) {
  return inspectBuiltDocs(docs, dist, aliases);
}

function writePage(path: string, html = "<html><body>Content</body></html>") {
  const file = join(dist, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), "lexicanum-built-docs-"));
  writePage("index.html");
  writePage("404.html");
  writePage("reference/old/index.html", redirectHtml("/reference/old/"));
});

afterEach(() => rmSync(dist, { recursive: true }));

test("production count excludes drafts, the homepage, and redirect stubs", () => {
  writePage("guides/published/index.html");

  expect(inspect()).toEqual({
    total: 3,
    expected: 1,
    actual: 1,
    missing: [],
    publishedDrafts: [],
    missingAliases: [],
  });
});

test("an extra page exceeds the published count", () => {
  writePage("guides/published/index.html");
  writePage("extra/index.html");

  expect(inspect()).toMatchObject({ expected: 1, actual: 2 });
});

test("a missing published page falls below the published count", () => {
  expect(inspect()).toMatchObject({
    expected: 1,
    actual: 0,
    missing: ["guides/published.mdx"],
  });
});

test("a published draft cannot mask a missing page even when the counts match", () => {
  writePage("reference/draft/index.html");

  expect(inspect()).toMatchObject({
    expected: 1,
    actual: 1,
    missing: ["guides/published.mdx"],
    publishedDrafts: ["reference/draft.md"],
  });
});

test("a declared redirect at a draft path is allowed", () => {
  writePage("guides/published/index.html");
  writePage("reference/draft/index.html", redirectHtml("/reference/draft/"));

  expect(inspect({ ...redirects, "/reference/draft/": published })).toMatchObject({
    expected: 1,
    actual: 1,
    missing: [],
    publishedDrafts: [],
    missingAliases: [],
  });
});

test("a real draft page at a declared alias still fails", () => {
  writePage("guides/published/index.html");
  writePage("reference/draft/index.html", `<!doctype html><html><body><!-- ${redirectHtml("/reference/draft/")} -->Draft</body></html>`);

  expect(inspect({ ...redirects, "/reference/draft/": published })).toMatchObject({
    expected: 1,
    actual: 2,
    publishedDrafts: ["reference/draft.md"],
    missingAliases: ["/reference/draft/"],
  });
});

test("a redirect at a published route leaves the published doc missing", () => {
  writePage("guides/published/index.html", redirectHtml("/guides/published/", "/guides/other"));

  expect(inspect({ ...redirects, "/guides/published/": "/guides/other" })).toMatchObject({
    expected: 1,
    actual: 0,
    missing: ["guides/published.mdx"],
    missingAliases: [],
  });
});

test("a doc whose source name emits a lower-case slug is found at its built route", () => {
  const spaced = [
    parseMdx("guides/published.mdx", "---\ntitle: Published\n---\nPublished text."),
    parseMdx("reference/Upper Case.mdx", "---\ntitle: Upper\n---\nUpper text."),
  ];
  writePage("guides/published/index.html");
  writePage("reference/upper-case/index.html");

  expect(inspectBuiltDocs(spaced, dist, redirects)).toMatchObject({
    expected: 2,
    actual: 2,
    missing: [],
    publishedDrafts: [],
    missingAliases: [],
  });
});

test("treats a percent-encoded redirect destination as URL-equivalent to the declared target", () => {
  const unicode = [
    parseMdx("guides/published.mdx", "---\ntitle: Published\n---\nPublished text."),
    parseMdx("reference/café.mdx", "---\ntitle: Cafe\n---\nCafe text."),
  ];
  writePage("guides/published/index.html");
  writePage("reference/café/index.html");
  // A built redirect page may percent-encode the Unicode target.
  writePage("reference/old/index.html", redirectHtml("/reference/old/", "/reference/caf%C3%A9"));

  expect(inspectBuiltDocs(unicode, dist, { ...redirects, "/reference/old/": "/reference/café" }))
    .toMatchObject({
      expected: 2,
      actual: 2,
      missing: [],
      publishedDrafts: [],
      missingAliases: [],
    });
});

test("only declared redirects to the expected target are exempt from the count", () => {
  writePage("guides/published/index.html");
  writePage("reference/old/index.html", redirectHtml("/reference/old/", "/guides/other"));
  writePage("reference/undeclared/index.html", redirectHtml("/reference/undeclared/"));

  expect(inspect()).toMatchObject({
    expected: 1,
    actual: 3,
    missingAliases: ["/reference/old/"],
  });
});
