/**
 * Structural checks over every doc in the corpus.
 *
 * Replaces the equivalent bash checks. The difference that matters is not the
 * language: it is that the parsing these assertions rest on is itself tested
 * (tests/lib/mdx.test.ts), so a check cannot quietly stop checking. Two did
 * exactly that - one matched its own declaration and passed for every doc, and
 * one reported "nothing to check" on a runner that lacked ripgrep.
 *
 * Runs as part of `bun run build`, so a structural defect fails the build rather
 * than being noticed on the published page.
 */
import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  headlessTableRuns,
  markerLines,
  mathRiskLines,
  mdxSyntaxError,
  mismatchedTableRows,
  smartPunctLines,
  splitTables,
} from "./lib/mdx";
import { join } from "node:path";
import { builtPath, CHECK_BUILT, collectDocs, DIST, inspectBuiltDocs } from "./lib/corpus";
import { buildRedirects, buildSidebar } from "../src/lib/taxonomy.mjs";

const docs = collectDocs();

test("the corpus is non-empty", () => {
  // Guards against the whole suite passing vacuously because a path changed.
  expect(docs.length).toBeGreaterThan(10);
});

/**
 * Docs exempted from the marker check. EMPTY, and that is the goal state - the
 * whole corpus passes.
 *
 * It was seeded with the ten pre-contract docs that failed, on the assumption
 * they would be cleared opportunistically. 139 of their 145 findings turned out
 * to be ` -- ` in prose, which SmartyPants renders as an en-dash, and which a
 * fence-and-code-span-aware pass fixes without touching a table separator or a
 * shell flag. The remaining six needed a sentence reworded each. Clearing them
 * was cheaper than carrying the list.
 *
 * The mechanism stays for the next doc that needs it. Add a path, and the two
 * guards below keep the entry honest: one fails when the doc is clean again,
 * the other when the path no longer exists.
 */
const MARKER_GRANDFATHERED = new Set<string>([]);

test("the whole corpus is held to the phrasing contract", () => {
  // The empty exemption set is the assertion. Written explicitly so that
  // repopulating the list is a visible decision rather than a quiet one.
  expect([...MARKER_GRANDFATHERED]).toEqual([]);
});

test("no grandfathered marker exemption is stale", () => {
  // A grandfather list that is never re-checked becomes a list of docs nobody
  // remembers exempting. Three rationales in the pin file had already gone
  // stale this way - a doc described as a draft that ships, a cross-link check
  // described as vacuous that discriminates. If a doc on this list is now
  // clean, the entry is the defect.
  const byPath = new Map(docs.map((d) => [d.path, d]));
  const stale = [...MARKER_GRANDFATHERED].filter((p) => {
    const doc = byPath.get(p);
    return doc && markerLines(doc).length === 0;
  });
  expect(stale).toEqual([]);
});

test("every grandfathered path still exists", () => {
  const paths = new Set(docs.map((d) => d.path));
  expect([...MARKER_GRANDFATHERED].filter((p) => !paths.has(p))).toEqual([]);
});

describe.each(docs.map((d) => [d.path, d] as const))("%s", (_path, doc) => {
  test("parses as MDX", () => {
    // The same parse astro build runs; a bare <word> in prose otherwise passes
    // every line check and fails the build.
    expect(mdxSyntaxError(doc.raw)).toBeNull();
  });

  test("no table renders as literal pipe text", () => {
    const splits = splitTables(doc).map(
      (s) => `rows ${s.first.startLine}-${s.first.endLine} then ${s.second.startLine}-${s.second.endLine}`,
    );
    expect(splits).toEqual([]);
  });

  test("no leading pipe run is headless", () => {
    // A pipe run without a delimiter row never renders as a table in GFM; it
    // is literal pipe text. The split check pairs a tail with the table before
    // it, but a run at the top of the doc has nothing to pair with.
    const headless = headlessTableRuns(doc).map((t) => `rows ${t.startLine}-${t.endLine}`);
    expect(headless).toEqual([]);
  });

  test("every table row matches its header column count", () => {
    // A delimiter row with the wrong column count makes remark-gfm render the
    // whole table as a literal pipe paragraph; an unescaped `|` inside a code
    // span in a body cell splits the cell and drops trailing columns.
    const bad = mismatchedTableRows(doc).map(
      (r) => `L${r.line}: ${r.cells} cells vs ${r.expected} in header at L${r.tableStart}`,
    );
    expect(bad).toEqual([]);
  });

  test("no smart punctuation outside code", () => {
    expect(smartPunctLines(doc).map((l) => `${l.n}: ${l.raw.trim().slice(0, 70)}`)).toEqual([]);
  });

  test("no unescaped dollar that could become math", () => {
    expect(mathRiskLines(doc).map((l) => `${l.n}: ${l.raw.trim().slice(0, 70)}`)).toEqual([]);
  });

  test.skipIf(MARKER_GRANDFATHERED.has(doc.path))("no machine-written phrasing in prose", () => {
    expect(markerLines(doc).map((h) => `${h.line.n}: ${h.name}: ${h.marker.trim()}`)).toEqual([]);
  });

  test("every footnote reference has a definition", () => {
    const missing = doc.footnoteRefs.filter((r) => !doc.footnoteDefs.includes(r));
    expect(missing).toEqual([]);
  });

  test("every footnote definition is referenced", () => {
    const orphans = doc.footnoteDefs.filter((d) => !doc.footnoteRefs.includes(d));
    expect(orphans).toEqual([]);
  });

  test("no duplicate footnote definitions", () => {
    const dupes = doc.footnoteDefs.filter((d, i) => doc.footnoteDefs.indexOf(d) !== i);
    expect(dupes).toEqual([]);
  });

  test("has a title and a description", () => {
    expect(doc.frontmatter.title ?? "").not.toBe("");
    expect(doc.frontmatter.description ?? "").not.toBe("");
  });

  test("blurb is only set on featured docs", () => {
    // blurb only does anything on the homepage card grid, which renders
    // featured docs. A blurb without `featured: true` is dead frontmatter -
    // the author meant one of the two.
    expect(doc.frontmatter.blurb && !doc.frontmatter.featured ? ["blurb without featured"] : []).toEqual([]);
  });

  test("every dot fence is transparent and uncoloured", () => {
    // House style: graphviz diagrams inherit the page theme instead of carrying
    // their own palette, which is what makes them legible in both colour modes.
    // Asserted corpus-wide rather than for a handful of named docs - all 51 dot
    // fences already comply, so a new coloured one is a new defect, not legacy.
    const bad: string[] = [];
    for (const f of doc.fences.filter((f) => f.lang.startsWith("dot"))) {
      const problems: string[] = [];
      if (!f.body.includes('bgcolor="transparent"')) problems.push("no bgcolor=transparent");
      const colour = f.body.match(/(?:fontcolor|fillcolor)=|color="#|style=filled/);
      if (colour) problems.push(`hardcoded colour: ${colour[0]}`);
      if (problems.length) bad.push(`line ${f.startLine}: ${problems.join(", ")}`);
    }
    expect(bad).toEqual([]);
  });
});

/**
 * Doc -> docs linking to it, from the test parser. The built "Linked from"
 * sections are rendered by src/lib/links.mjs, a separate extractor; the
 * built-output check below requires the two to agree.
 */
const slugOf = (d: { path: string }) => d.path.replace(/\.(mdx|md)$/, "");
const live = docs.filter((d) => !d.isDraft).map(slugOf);
const inbound = new Map<string, Set<string>>();
for (const d of docs) {
  if (d.isDraft) continue;
  for (const href of d.internalLinks) {
    const target = href.slice(1);
    if (target === slugOf(d) || !live.includes(target)) continue;
    if (!inbound.has(target)) inbound.set(target, new Set());
    inbound.get(target)!.add(slugOf(d));
  }
}
const noInboundBaseline: string[] = JSON.parse(
  readFileSync(join(import.meta.dir, "no-inbound-baseline.json"), "utf8"),
);

describe("cross-document", () => {
  const slugs = new Set(docs.map((d) => `/${d.path.replace(/\.(mdx|md)$/, "")}`));
  const drafts = new Set(
    docs.filter((d) => d.isDraft).map((d) => `/${d.path.replace(/\.(mdx|md)$/, "")}`),
  );

  test("every internal link points at a doc that exists", () => {
    const broken: string[] = [];
    for (const doc of docs) {
      for (const href of doc.internalLinks) {
        if (!slugs.has(href)) broken.push(`${doc.path} -> ${href}`);
      }
    }
    expect(broken).toEqual([]);
  });

  test("no published doc links to a draft", () => {
    // A draft does not build, so such a link 404s on the live site.
    const bad: string[] = [];
    for (const doc of docs) {
      if (doc.isDraft) continue;
      for (const href of doc.internalLinks) {
        if (drafts.has(href)) bad.push(`${doc.path} -> ${href} (draft)`);
      }
    }
    expect(bad).toEqual([]);
  });

  test("every category with docs has a featured doc", () => {
    // The homepage draws cards only for `featured: true` docs, so a category
    // without one shows a bare heading above its collapsed list.
    const published = docs.filter((d) => !d.isDraft);
    const categories = [...new Set(published.map((d) => d.frontmatter.category).filter(Boolean))];
    expect(categories.length).toBeGreaterThan(5);
    const bare = categories.filter(
      (c) => !published.some((d) => d.frontmatter.category === c && String(d.frontmatter.featured) === "true"),
    );
    expect(bare).toEqual([]);
  });

  test("every non-draft doc appears in the generated sidebar", () => {
    // The sidebar is derived from frontmatter (src/lib/taxonomy.mjs): a doc
    // missing a category, or carrying an unknown one, throws in the generator
    // and fails this import - which is the same failure the build would hit.
    // What remains to assert is coverage: every non-draft doc lands in the
    // output exactly once.
    type Entry = string | { slug?: string; items?: Entry[] };
    const flatten = (items: Entry[]): string[] =>
      items.flatMap((i) => {
        if (typeof i === "string") return [i];
        if (i.slug) return [i.slug];
        return flatten(i.items ?? []);
      });
    const listed = flatten(buildSidebar());
    expect(listed.length).toBeGreaterThan(10);
    const expected = docs
      .filter((d) => !d.isDraft)
      .map((d) => d.path.replace(/\.(mdx|md)$/, ""));
    expect(expected.filter((slug) => !listed.includes(slug))).toEqual([]);
    expect(listed.length).toBe(expected.length);
  });

  test("every doc is linked from another doc, or is in the baseline", () => {
    // AGENTS.md: a guide that rests on a reference doc links it, and the
    // reference doc links back. A doc nothing links to is reachable only from
    // the sidebar and search, and its page renders no "Linked from" section.
    // Ratcheted: docs that predate this check are frozen in the baseline; a
    // NEW doc with no inbound link fails.
    const unlinked = live.filter((slug) => !(inbound.get(slug)?.size));
    expect(unlinked.filter((slug) => !noInboundBaseline.includes(slug))).toEqual([]);
  });

  test("the no-inbound baseline holds no stale entries", () => {
    // The ratchet only tightens if fixed docs leave the baseline. An entry
    // that has gained an inbound link, or no longer exists, must be removed.
    const stale = noInboundBaseline.filter((slug) => !live.includes(slug) || inbound.get(slug)?.size);
    expect(stale).toEqual([]);
  });
});

// Dist-dependent assertions. See CHECK_BUILT in lib/corpus.ts for why they are
// gated on more than dist/ existing.
describe.skipIf(!CHECK_BUILT)("built output", () => {
  const pages = docs
    .filter((d) => !d.isDraft)
    .map((d) => ({
      doc: d,
      html: builtPath(d.path),
    }));

  let coverage: ReturnType<typeof inspectBuiltDocs>;
  beforeAll(() => {
    coverage = inspectBuiltDocs(docs, DIST, buildRedirects());
  });

  test("every non-draft doc produced a page", () => {
    expect(coverage.missing).toEqual([]);
  });

  test("no draft doc produced a page", () => {
    expect(coverage.publishedDrafts).toEqual([]);
  });

  test("every built page is a doc or a declared redirect", () => {
    // The homepage is outside the collection and guarantees that the walk
    // finds more pages than the published doc count.
    expect(coverage.total).toBeGreaterThan(coverage.expected);
    expect(coverage.actual).toBe(coverage.expected);
    // Physical artifacts are counted without deduplication, so two files
    // that normalise to one route would surface here as a collision.
    expect(coverage.collisions).toEqual([]);
  });

  test("every declared alias produced a redirect stub", () => {
    // The page count can still balance when an alias is missing.
    expect(coverage.missingAliases).toEqual([]);
  });

  test("the og card is generated at build time", () => {
    // dist/thumbnail.jpg is rendered by the ogCard integration
    // (src/lib/og-card.mjs) with doc counts measured from the corpus; a
    // missing or stub-sized file means the card silently stopped building
    // and social unfurls fall back to no image.
    const card = join(DIST, "thumbnail.jpg");
    expect(existsSync(card)).toBe(true);
    expect(statSync(card).size).toBeGreaterThan(10_000);
  });

  test("no page leaks an unrendered footnote marker", () => {
    // Scoped to the footnote shape and to text outside code, because "[^" is
    // regex character-class syntax: pages that show a pattern like [^"]* are not
    // leaking anything. A bare "[^" search reported every such page.
    const leaks: string[] = [];
    for (const p of pages) {
      if (!existsSync(p.html)) continue;
      const prose = readFileSync(p.html, "utf8")
        .replace(/<pre[\s\S]*?<\/pre>/g, "")
        .replace(/<code[\s\S]*?<\/code>/g, "")
        // expressive-code embeds the full source in the copy button's
        // data-code attribute; a regex class like [^0-9] there is not a
        // leaked footnote marker - it is never rendered as text.
        .replace(/data-code="[^"]*"/g, "");
      const found = prose.match(/\[\^[A-Za-z0-9-]+\]/g);
      if (found) leaks.push(`${p.doc.path}: ${found.slice(0, 3).join(" ")}`);
    }
    expect(leaks).toEqual([]);
  });

  test("every page lists exactly the docs that link to it", () => {
    // Two extractors, one per side: the page renders src/lib/links.mjs over
    // the content collection, this compares against the test parser over the
    // source files. A link one sees and the other misses fails here.
    const wrong: string[] = [];
    let sections = 0;
    for (const p of pages) {
      if (!existsSync(p.html)) continue;
      const html = readFileSync(p.html, "utf8");
      const section = html.match(/<section class="backlinks"[\s\S]*?<\/section>/)?.[0];
      if (section) sections++;
      const rendered = [...(section ?? "").matchAll(/href="\/((?:guides|reference)\/[a-z0-9-]+)\/"/g)]
        .map((m) => m[1]!)
        .sort();
      const expected = [...(inbound.get(slugOf(p.doc)) ?? [])].sort();
      if (rendered.join() !== expected.join()) {
        wrong.push(`${p.doc.path}: rendered [${rendered}] expected [${expected}]`);
      }
    }
    expect(wrong).toEqual([]);
    // Guards against both sides being empty: most of the corpus is linked.
    expect(sections).toBeGreaterThan(docs.length / 2);
  });

  test("every page's link graph holds exactly its inbound and outbound docs", () => {
    // Same two-extractor cross-check as the list, for the graph: node links
    // in the rendered SVG against the test parser's links in and out.
    const wrong: string[] = [];
    let graphs = 0;
    for (const p of pages) {
      if (!existsSync(p.html)) continue;
      const html = readFileSync(p.html, "utf8");
      const graph = html.match(/<details class="link-graph[\s\S]*?<\/details>/)?.[0];
      if (graph) graphs++;
      const rendered = [...new Set([...(graph ?? "").matchAll(/xlink:href="\/((?:guides|reference)\/[a-z0-9-]+)\/"/g)].map((m) => m[1]!))].sort();
      const self = slugOf(p.doc);
      const out = p.doc.internalLinks.map((h) => h.slice(1)).filter((t) => t !== self && live.includes(t));
      const expected = [...new Set([...(inbound.get(self) ?? []), ...out])].sort();
      if (rendered.join() !== expected.join()) {
        wrong.push(`${p.doc.path}: rendered [${rendered}] expected [${expected}]`);
      }
    }
    expect(wrong).toEqual([]);
    expect(graphs).toBeGreaterThan(docs.length / 2);
  });

  test("search does not index the link list or the link graph", () => {
    // Both repeat other pages' titles; indexed, every page matches searches
    // for its neighbours (138 of 155 fragments did, in the first deploy).
    // Pagefind fragments are gzip, prefixed "pagefind_dcd".
    const dir = join(DIST, "pagefind", "fragment");
    const files = readdirSync(dir);
    expect(files.length).toBeGreaterThan(docs.length / 2);
    const leaked = files.filter((f) => {
      const text = gunzipSync(readFileSync(join(dir, f))).toString("utf8");
      return text.includes("Linked from") || text.includes("Link graph:");
    });
    expect(leaked).toEqual([]);
  });

  test("only docs that opt in render KaTeX", () => {
    // Site-wide "zero KaTeX" would be wrong: one guide renders MTU arithmetic as
    // real LaTeX on purpose. The assertion is that nothing ELSE does.
    const unexpected: string[] = [];
    for (const p of pages) {
      if (!existsSync(p.html)) continue;
      const intentional = /prose-dollar:\s*math-intentional/.test(p.doc.raw);
      const hasKatex = readFileSync(p.html, "utf8").includes('class="katex');
      if (hasKatex && !intentional) unexpected.push(p.doc.path);
    }
    expect(unexpected).toEqual([]);
  });
});

/**
 * The skeleton in AGENTS.md "Skeletons" (lexicanum#180). Three new guides once shipped without
 * `author:` and the build passed; only a reader caught it. Every published doc names its author,
 * and every guide has the Verification, Gotchas and File reference sections.
 *
 * "Component Versions" is in the skeleton too but sits inside the architecture section in most
 * guides (72 of 88 had no heading of that name, 2026-12-18), so it is not checked by heading.
 *
 * GUIDE_SECTIONS_EXEMPT holds the guides that predate this check and miss a section. It only
 * shrinks: fix a guide, delete its line. A new guide cannot be added here.
 */
const GUIDE_SECTIONS: [string, RegExp][] = [
  ["Verification", /verif/],
  ["Gotchas", /gotcha/],
  ["File reference", /file (reference|structure)/],
];
const GUIDE_SECTIONS_EXEMPT = new Set([
  "guides/usb-port-power-switching-on-windows.mdx", // Verification, File reference
  "guides/supabase-logs-backend-cache-estimate.mdx", // File reference
  "guides/playback-rate-listening-test.mdx", // Verification
  "guides/swd-and-voltage-glitch-harness-m483.mdx", // Verification, File reference
  "guides/cortex-m-ram-copies-ghidra-replay.mdx", // Verification, File reference
  "guides/prove-replacement-firmware-in-simulation.mdx", // Verification, Gotchas, File reference
  "guides/mouse-sensor-register-tables-firmware.mdx", // Verification, File reference
  "guides/vyos-dot.mdx", // Gotchas, File reference
  "guides/openrouter-provider-audit.mdx", // File reference
  "guides/ch32v305-wch-linke-read-only-triage.mdx", // Verification, File reference
  "guides/windows-hardening.mdx", // Gotchas, File reference
  "guides/sca-firmware-key-cortex-m.mdx", // Verification, File reference
  "guides/radio-escape-hatch-without-swd.mdx", // File reference
  "guides/vaultwarden-multi-site.mdx", // File reference
  "guides/nrf52840-usb-flash-dump-without-debugger.mdx", // Verification, File reference
  "guides/supabase-management-api-logs-endpoint.mdx", // Verification, Gotchas, File reference
  "guides/supabase-shared-tenancy.mdx", // File reference
]);

function missingGuideSections(doc: (typeof docs)[number]): string[] {
  const heads = doc.lines
    .filter((l) => l.kind === "prose" && /^#{2,4} /.test(l.raw))
    .map((l) => l.raw.toLowerCase());
  return GUIDE_SECTIONS.filter(([, re]) => !heads.some((h) => re.test(h))).map(([name]) => name);
}

describe("skeleton", () => {
  const published = docs.filter((d) => !d.isDraft);

  test("every published doc names its author", () => {
    expect(published.filter((d) => !d.frontmatter.author).map((d) => d.path)).toEqual([]);
  });

  test("every guide has Verification, Gotchas and File reference sections", () => {
    const missing = published
      .filter((d) => d.path.startsWith("guides/") && !GUIDE_SECTIONS_EXEMPT.has(d.path))
      .map((d) => [d.path, missingGuideSections(d)] as const)
      .filter(([, m]) => m.length > 0)
      .map(([p, m]) => `${p}: ${m.join(", ")}`);
    expect(missing).toEqual([]);
  });

  test("the guide exemption list only holds guides that still miss a section", () => {
    const stale = [...GUIDE_SECTIONS_EXEMPT].filter((p) => {
      const d = docs.find((x) => x.path === p);
      return !d || missingGuideSections(d).length === 0;
    });
    expect(stale).toEqual([]);
  });
});
