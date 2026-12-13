import { expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");

async function redirectsFor(docs: Record<string, string[]>) {
  const fixture = mkdtempSync(join(tmpdir(), "lexicanum-aliases-"));
  try {
    // Keep each frontmatter scan and its module cache isolated from the corpus.
    mkdirSync(join(fixture, "src/lib"), { recursive: true });
    copyFileSync(join(root, "src/lib/taxonomy.mjs"), join(fixture, "src/lib/taxonomy.mjs"));
    symlinkSync(join(root, "node_modules"), join(fixture, "node_modules"), "junction");
    for (const dir of ["guides", "reference"]) {
      mkdirSync(join(fixture, "src/content/docs", dir), { recursive: true });
    }
    writeFileSync(join(fixture, "src/content/docs/index.md"), "---\ntitle: Home\n---\n");
    for (const [slug, aliases] of Object.entries(docs)) {
      writeFileSync(
        join(fixture, "src/content/docs", `${slug}.md`),
        `---\ntitle: Example\ncategory: networking\naliases: ${JSON.stringify(aliases)}\n---\n`,
      );
    }
    const { buildRedirects }: typeof import("../src/lib/taxonomy.mjs") =
      await import(join(fixture, "src/lib/taxonomy.mjs"));
    return buildRedirects();
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
}

test.each(["/old", "/old/"])("rejects %s when /old is already claimed", async (alias) => {
  await expect(redirectsFor({ "guides/first": ["/old"], "reference/second": [alias] }))
    .rejects.toThrow(`reference/second: alias "${alias}" is already claimed by /guides/first`);
});

test("rejects two spellings of one route even for the same destination", async () => {
  await expect(redirectsFor({ "guides/first": ["/old", "/old/"] }))
    .rejects.toThrow('guides/first: alias "/old/" is already claimed by /guides/first');
});

test.each(["/reference/live", "/reference/live/", "/", "/reference//live//"])(
  "rejects %s when it matches a live route",
  async (alias) => {
    await expect(redirectsFor({ "guides/first": [alias], "reference/live": [] }))
      .rejects.toThrow(`guides/first: alias "${alias}" collides with a live doc`);
  },
);

test("preserves each non-conflicting alias's original spelling and destination", async () => {
  await expect(redirectsFor({
    "guides/first": ["/old", "/old-guide/"],
    "reference/second": ["/old-reference/"],
  })).resolves.toEqual({
    "/old": "/guides/first",
    "/old-guide/": "/guides/first",
    "/old-reference/": "/reference/second",
  });
});

test("still requires a leading slash", async () => {
  await expect(redirectsFor({ "guides/first": ["old"] }))
    .rejects.toThrow('guides/first: alias "old" must start with /');
});
