import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
    collisions: [],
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

test("the Astro build gate reads quoted slugs and commented draft flags from source", () => {
  // Use the same parsed-doc input as the corpus build gate, including a
  // route override that differs from the source filename.
  const corpus = [
    parseMdx("reference/source.mdx", '---\ntitle: Published\nslug: "reference/published"\n---\nPublished text.'),
    parseMdx("reference/hidden.mdx", '---\ntitle: Hidden\nslug: "reference/not-published"\ndraft: true # unpublished\n---\nDraft text.'),
  ];
  writePage("reference/published/index.html");

  expect(inspectBuiltDocs(corpus, dist, redirects)).toMatchObject({
    total: 3,
    expected: 1,
    actual: 1,
    missing: [],
    publishedDrafts: [],
  });

  writePage("reference/not-published/index.html");
  expect(inspectBuiltDocs(corpus, dist, redirects)).toMatchObject({
    expected: 1,
    actual: 2,
    missing: [],
    publishedDrafts: ["reference/hidden.mdx"],
  });
});

// APFS on macOS treats the NFC and NFD spellings of a name as one file, so the
// two artifacts below cannot both exist there.
function foldsNormalization(): boolean {
  const dir = mkdtempSync(join(tmpdir(), "lexicanum-nfd-"));
  try {
    writeFileSync(join(dir, "e\u0301"), "");
    writeFileSync(join(dir, "\u00e9"), "");
    return readdirSync(dir).length === 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test.skipIf(foldsNormalization())("two raw output files sharing one canonical identity are counted and diagnosed", () => {
  // The same route spelled NFC and NFD: two physical artifacts on disk,
  // one canonical identity. The count keeps both; the collision names the
  // route so a stray artifact is visible instead of folded away.
  writePage("guides/published/index.html");
  writePage("reference/cafe\u0301/index.html"); // NFD: e + combining acute
  writePage("reference/caf\u00e9/index.html"); // NFC: precomposed e-acute

  const result = inspect();
  expect(result.total).toBe(5);
  expect(result.actual).toBe(3);
  expect(result.collisions).toHaveLength(1);
  expect(result.collisions[0].route).toBe("/reference/cafe\u0301".normalize());
  expect(result.collisions[0].paths).toHaveLength(2);
});

test("a redirect to an untrusted origin is never a same-origin target", () => {
  writePage("guides/published/index.html");
  // A userinfo host that reads like the site but is not: the target carries
  // a scheme, so it is never normalised into a same-origin route.
  writePage("reference/old/index.html",
    redirectHtml("/reference/old/", "https://erfi.dev@example.com/steal"));

  expect(inspect()).toMatchObject({
    expected: 1,
    // The off-site redirect artifact still counts as a physical page.
    actual: 2,
    missing: [],
    missingAliases: ["/reference/old/"],
  });
});

test("a backslash authority separator does not match a local route", () => {
  writePage("guides/published/index.html");
  writePage("reference/old/index.html", redirectHtml("/reference/old/", "/\\guides/published"));
  expect(inspect()).toMatchObject({ missingAliases: ["/reference/old/"] });
});

test("an encoded path separator does not make two routes equivalent", () => {
  writePage("guides/published/index.html");
  // %2F stays encoded: decoding it into a route boundary would equate two
  // different routes.
  writePage("reference/old/index.html", redirectHtml("/reference/old/", "/reference/deep%2Fpath"));

  expect(inspect({ "/reference/old/": "/reference/deep/path" })).toMatchObject({
    missingAliases: ["/reference/old/"],
  });
});
