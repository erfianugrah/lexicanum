/**
 * Where the corpus lives, and how to read it.
 *
 * Every test file had its own copy of these paths and its own dist-gating rule.
 * That is exactly the drift that let the old bash checks disagree with each other
 * about which files were in scope, so there is one definition here and the test
 * files ask for what they need.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { parse as parseYaml } from "yaml";
import { docRoute, docSlug, routeIdentity } from "../../src/lib/taxonomy.mjs";
import { parseMdx, type Doc } from "./mdx";

export const ROOT = new URL("../..", import.meta.url).pathname;
export const DOCS = join(ROOT, "src/content/docs");
export const DIST = join(ROOT, "dist");

/** The two collections that produce pages. */
export const COLLECTIONS = ["guides", "reference"] as const;

/**
 * Dist-dependent assertions must be gated on THIS, not on dist/ merely existing.
 * `bun run build` runs the suite twice, and in the first pass dist/ still holds the
 * previous build - grading it there either passes on stale HTML while the current
 * source is broken, or fails on a page the same command is about to create. Only
 * the post-build pass sets CHECK_BUILT.
 */
export const CHECK_BUILT = !!process.env.CHECK_BUILT && existsSync(DIST);

/** Every doc in the corpus, parsed once. */
export function collectDocs(): Doc[] {
  const out: Doc[] = [];
  for (const dir of COLLECTIONS) {
    const d = join(DOCS, dir);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d)) {
      if (!f.endsWith(".mdx") && !f.endsWith(".md")) continue;
      out.push(parseMdx(`${dir}/${f}`, readFileSync(join(d, f), "utf8")));
    }
  }
  return out;
}

/** Source text for a slug like "guides/foo", trying .mdx then .md. */
/**
 * Every built page, as DIST-relative paths ending in index.html.
 *
 * Deliberately a portable fs walk rather than shelling out. The first version
 * of the caller ran `rg --files dist`, which is fine on the dev box and dies on
 * the CI runner with `Executable not found in $PATH: "rg"` - ripgrep is not
 * part of the Actions image. A canary proved that check discriminated, but a
 * canary runs in the same environment as the check, so it cannot see a
 * toolchain assumption.
 *
 * The site homepage is "index.html" with no directory prefix; collectDocs()
 * does not return it, so callers comparing against the doc count must exclude
 * it.
 */
function builtPages(dist: string): string[] {
  if (!existsSync(dist)) return [];
  return (readdirSync(dist, { recursive: true }) as string[])
    .map(String)
    .filter((p) => p === "index.html" || p.endsWith(`${sep}index.html`));
}

export function readSource(slug: string): { path: string; text: string } | undefined {
  for (const ext of [".mdx", ".md"]) {
    const p = join(DOCS, `${slug}${ext}`);
    if (existsSync(p)) return { path: p, text: readFileSync(p, "utf8") };
  }
  return undefined;
}

/** Built page path for a slug or a doc path (extension optional). */
export function builtPath(slugOrDocPath: string, dist = DIST): string {
  return join(dist, `${slugOrDocPath.replace(/\.(mdx|md)$/, "")}/index.html`);
}

// Match the static Astro redirect header at the start of the artifact. A refresh
// string in a page's prose, code or comments does not identify a redirect.
const redirectHeader = /^<!doctype html>\s*<title>Redirecting to: ([^<]+)<\/title>\s*<meta http-equiv="refresh" content="\d+;url=\1">\s*<meta name="robots" content="noindex">/;

/**
 * A doc as the built-output comparison sees it: source path, draft flag and
 * the route the Astro build emits it at. `route` may be precomputed
 * (fixtureDoc); otherwise it derives from the frontmatter through the
 * taxonomy's own slug rules, the same derivation the site build uses.
 */
export interface BuiltDoc {
  path: string;
  isDraft: boolean;
  route?: string;
  frontmatter?: Record<string, unknown>;
}

/**
 * A fixture doc with its frontmatter parsed as real YAML: a quoted `slug:`
 * value is the string the quotes suggest, not a string that still carries
 * them. The route derives through the taxonomy's docSlug/docRoute, so a
 * fixture route and a real build route cannot drift apart.
 */
export function fixtureDoc(path: string, raw: string): BuiltDoc {
  const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!fm) throw new Error(`${path}: no frontmatter block`);
  const data = (parseYaml(fm[1]) ?? {}) as Record<string, unknown>;
  const id = path.replace(/\.(mdx|md)$/, "");
  return { path, isDraft: data.draft === true, route: docRoute(docSlug(id, data)) };
}

/** A built page's route: the homepage is "/", a doc page is its directory. */
function artifactRoute(path: string): string {
  return path === "index.html" ? "/" : routeIdentity(path.replace(/index\.html$/, ""));
}

/**
 * Two redirect destinations are the same when they are the same same-origin
 * route: a built page may percent-encode a Unicode target, so decode before
 * the routeIdentity comparison both sides go through. An encoded path
 * separator stays encoded - %2F must not decode into a route boundary - and
 * a target carrying a scheme or host is never normalised into a same-origin
 * route.
 */
function sameTarget(a: string, b: string): boolean {
  const routeOf = (value: string): string | undefined => {
    if (!value.startsWith("/") || value.startsWith("//")) return undefined;
    if (/%2f|%5c/i.test(value)) return undefined;
    try {
      return routeIdentity(decodeURIComponent(value));
    } catch {
      return undefined;
    }
  };
  const ra = routeOf(a);
  return ra !== undefined && ra === routeOf(b);
}

/** Compare production pages with published docs and declared redirects. */
export function inspectBuiltDocs(
  docs: readonly BuiltDoc[],
  dist = DIST,
  redirects: Readonly<Record<string, string>> = {},
) {
  // Count physical artifacts, not routes deduplicated by canonical identity:
  // two raw files that normalise to one route are a collision to diagnose,
  // not a page to fold away.
  const artifacts = builtPages(dist).map((path) => ({
    path,
    route: artifactRoute(path),
    target: redirectHeader.exec(readFileSync(join(dist, path), "utf8"))?.[1],
  }));
  const byRoute = new Map<string, (typeof artifacts)[number][]>();
  for (const artifact of artifacts) {
    const list = byRoute.get(artifact.route) ?? [];
    list.push(artifact);
    byRoute.set(artifact.route, list);
  }
  const collisions = [...byRoute.entries()]
    .filter(([, list]) => list.length > 1)
    .map(([route, list]) => ({ route, paths: list.map((a) => a.path) }));

  const validAliases = new Set<string>();
  const missingAliases: string[] = [];
  for (const [alias, target] of Object.entries(redirects)) {
    const route = routeIdentity(alias);
    const list = byRoute.get(route) ?? [];
    const valid = list.length > 0
      && list.every((a) => a.target !== undefined && sameTarget(a.target, target));
    if (valid) validAliases.add(route);
    else missingAliases.push(alias);
  }

  const missing: string[] = [];
  const publishedDrafts: string[] = [];
  for (const doc of docs) {
    const route = doc.route
      ?? docRoute(docSlug(doc.path.replace(/\.(mdx|md)$/, ""), doc.frontmatter ?? {}));
    const realPage = (byRoute.get(route) ?? []).some((a) => a.target === undefined);
    if (doc.isDraft && realPage) publishedDrafts.push(doc.path);
    if (!doc.isDraft && !realPage) missing.push(doc.path);
  }
  const expected = docs.filter((doc) => !doc.isDraft).length;
  const actual = artifacts.filter((a) => a.route !== "/" && !validAliases.has(a.route)).length;
  return { total: artifacts.length, expected, actual, missing, publishedDrafts, missingAliases, collisions };
}

/**
 * Built HTML for a slug, or undefined when it was not built. Returns undefined
 * unless CHECK_BUILT, so callers cannot accidentally read a stale build.
 */
export function readBuilt(slugOrDocPath: string): string | undefined {
  if (!CHECK_BUILT) return undefined;
  const p = builtPath(slugOrDocPath);
  return existsSync(p) ? readFileSync(p, "utf8") : undefined;
}
