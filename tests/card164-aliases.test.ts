import { expect, test } from "bun:test";
import {
  copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync,
  unlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
type FixtureDocs = Record<string, string[] | { aliases: string[]; slug: string }>;

async function withFixture<T>(docs: FixtureDocs, run: (fixture: string) => Promise<T>) {
  const fixture = mkdtempSync(join(tmpdir(), "lexicanum-aliases-"));
  try {
    // Keep each frontmatter scan and its module cache isolated from the corpus.
    mkdirSync(join(fixture, "src/lib"), { recursive: true });
    copyFileSync(join(root, "src/lib/taxonomy.mjs"), join(fixture, "src/lib/taxonomy.mjs"));
    symlinkSync(join(root, "node_modules"), join(fixture, "node_modules"), "junction");
    for (const dir of ["guides", "reference"]) {
      mkdirSync(join(fixture, "src/content/docs", dir), { recursive: true });
    }
    writeFileSync(join(fixture, "src/content/docs/index.md"), "---\ntitle: Home\n---\n\nHomepage body.\n");
    for (const [id, input] of Object.entries(docs)) {
      const aliases = Array.isArray(input) ? input : input.aliases;
      const slug = Array.isArray(input) ? "" : `slug: ${JSON.stringify(input.slug)}\n`;
      writeFileSync(
        join(fixture, "src/content/docs", `${id}.md`),
        `---\ntitle: Example\ncategory: networking\n${slug}aliases: ${JSON.stringify(aliases)}\n---\n\nBody for ${id}.\n`,
      );
    }
    return await run(fixture);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
}

function redirectsFor(docs: FixtureDocs) {
  return withFixture(docs, async (fixture) => {
    const { buildRedirects }: typeof import("../src/lib/taxonomy.mjs") =
      await import(join(fixture, "src/lib/taxonomy.mjs"));
    return buildRedirects();
  });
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

const variedDocs: FixtureDocs = {
  "reference/index": [],
  "reference/Upper Case": [],
  ["reference/café".normalize("NFD")]: [],
  "reference/file": { slug: "custom/Published/index", aliases: [] },
};

test.each(["/reference", "/reference/upper-case/", "/reference/café", "/custom/Published", "/extra/.."])(
  "rejects %s when it matches a published page",
  async (alias) => {
    await expect(redirectsFor({ ...variedDocs, "guides/first": [alias] }))
      .rejects.toThrow(`guides/first: alias "${alias}" collides with a live doc`);
  },
);

test.each(["/unused/../café/", "/café".normalize("NFD")])(
  "rejects %s when its output route is already claimed",
  async (alias) => {
    await expect(redirectsFor({ "guides/first": ["/café"], "reference/second": [alias] }))
      .rejects.toThrow(`reference/second: alias "${alias}" is already claimed by /guides/first`);
  },
);

test.each(["//example.com/old", "/old/[part]", "/old?query", "/old#anchor", "/old%2Fpart", "/old\\part"])(
  "rejects unsupported alias %s",
  async (alias) => {
    await expect(redirectsFor({ "guides/first": [alias] }))
      .rejects.toThrow(`guides/first: alias "${alias}" must be a literal site path`);
  },
);

test("uses the published slug as destination and preserves available alias sources", async () => {
  await expect(redirectsFor({
    ...variedDocs,
    "reference/index": ["/reference/index", "/unused/../moved"],
    "reference/file": { slug: "custom/Published/index", aliases: ["/reference/file", "/Old/"] },
  })).resolves.toEqual({
    "/reference/index": "/reference",
    "/unused/../moved": "/reference",
    "/reference/file": "/custom/Published",
    "/Old/": "/custom/Published",
  });
});

function stageStarlight(fixture: string) {
  // Vite's Astro component metadata requires Starlight's real path inside the project.
  const modules = join(fixture, "node_modules");
  unlinkSync(modules);
  mkdirSync(join(modules, "@astrojs"), { recursive: true });
  for (const scope of ["", "@astrojs"]) {
    for (const name of readdirSync(join(root, "node_modules", scope))) {
      if (name.startsWith(".") || name === "@astrojs") continue;
      const source = join(root, "node_modules", scope, name);
      const target = join(modules, scope, name);
      if (scope === "@astrojs" && name === "starlight") {
        cpSync(source, target, { recursive: true, dereference: true });
      } else {
        symlinkSync(source, target, "junction");
      }
    }
  }
}

test("Astro generated live routes and compatible redirects agree with taxonomy", async () => {
  await withFixture({
    ...variedDocs,
    "reference/index": ["/old-section/", "/unused/../moved"],
    ["reference/café".normalize("NFD")]: ["/old-cafe"],
    "reference/file": { slug: "custom/Published/index", aliases: ["/reference/file"] },
  }, async (fixture) => {
    stageStarlight(fixture);
    writeFileSync(join(fixture, "package.json"), '{"type":"module","dependencies":{"astro":"*","@astrojs/starlight":"*"}}');
    writeFileSync(join(fixture, "src/content.config.ts"), `
      import { defineCollection } from 'astro:content';
      import { docsLoader } from '@astrojs/starlight/loaders';
      import { docsSchema } from '@astrojs/starlight/schema';
      export const collections = { docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }) };
    `);
    writeFileSync(join(fixture, "astro.config.mjs"), `
      import starlight from '@astrojs/starlight';
      import { buildRedirects, buildSidebar } from './src/lib/taxonomy.mjs';
      export default {
        redirects: buildRedirects(),
        integrations: [starlight({ title: 'Example', sidebar: buildSidebar(), expressiveCode: false, pagefind: false })],
      };
    `);
    const cwd = process.cwd();
    const saved = { NODE_ENV: process.env.NODE_ENV, ASTRO_TELEMETRY_DISABLED: process.env.ASTRO_TELEMETRY_DISABLED };
    process.env.ASTRO_TELEMETRY_DISABLED = "1";
    try {
      const { build } = await import("astro");
      // Keep Astro's intermediate prerender bundle inside the temporary project too.
      process.chdir(fixture);
      await build({ root: fixture, logLevel: "silent" });
    } finally {
      process.chdir(cwd);
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
    const html = (route: string) => readFileSync(join(fixture, "dist", route, "index.html"), "utf8");
    expect(html("")).toContain("Homepage body.");
    expect(html("reference")).toContain("Body for reference/index.");
    expect(html("reference/upper-case")).toContain("Body for reference/Upper Case.");
    expect(html("reference/café")).toContain("Body for reference/café.".normalize("NFD"));
    expect(html("custom/Published")).toContain("Body for reference/file.");
    expect(html("old-section")).toContain('http-equiv="refresh" content="0;url=/reference"');
    expect(html("moved")).toContain('http-equiv="refresh" content="0;url=/reference"');
    expect(html("old-cafe")).toContain('http-equiv="refresh" content="0;url=/reference/caf%C3%A9"');
    expect(html("reference/file")).toContain('http-equiv="refresh" content="0;url=/custom/Published"');
  });
}, 20000);
