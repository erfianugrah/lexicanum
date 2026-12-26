# AGENTS.md - lexicanum docs

Astro + Starlight docs site (MDX). This file is the authoring system: doc types,
skeletons, the citation convention, and house style. Follow it for every new doc
and every edit. Build with `bun run build`; dev with `bun dev` (localhost:4321).
The local deploy command, `bun run deploy`, runs `wrangler deploy` followed
by a full-zone cache purge (`scripts/purge-cache.ts`). The Workers assets
platform serves HTML from a per-PoP cache (`cf-cache-status: HIT` even on
`max-age=0, must-revalidate` HTML), and without the purge some PoPs serve the
previous deploy for tens of minutes (observed 2026-08-17). If credentials are
missing or the purge fails, the command exits nonzero after Wrangler has
published. See [Deploy and cache purge](README.md#deploy-and-cache-purge) for
purge script environment variables.

Pushing to main starts `.forgejo/workflows/deploy.yml` (Forgejo Actions).
The house and prose-tells gates and the build + test gate must pass before
`wrangler-action` deploys. On main or manual dispatch, the separate
`purge-cloudflare-cache` job runs after `build-and-deploy` succeeds and purges
only the `erfi.dev` hostname by default. To also request a full-zone purge,
enable `purge_zone` on manual dispatch. The hostname purge still runs if the
zone purge fails. If either purge fails, the purge job fails and
`build-and-deploy` remains successful.

Both purge modes require a successful HTTP status and a Cloudflare response
with `success: true` and no errors. Check the published content at its normal
URL to verify what the edge serves; purge acceptance alone does not confirm
propagation. There is no separate release step. Use the local command when CI
is bypassed or broken. PRs get the gates only.

## Pipeline facts (load-bearing)

- `package.json` `overrides` pins `better-sqlite3` to 13.0.3 (2026-10-06). The
  graphviz render cache (`@beoe/sqlitecache`) asks for `^11.9.1`; on a Node
  v26.10.0 Mac its install script exited 1 and `node-gyp rebuild` failed, so
  no binding existed and `astro build` died loading the config. 13.x ships prebuilds for
  darwin/linux/win32 in the package and supports Node >=22 (CI runs 22). Drop
  the override once `@beoe/sqlitecache` depends on 13 itself.
- `gfm: true` in `astro.config.mjs` -> GFM footnotes render. The citation system
  is built on them.
- `remark-math` + `rehype-katex` are ON. An unmatched `$` in prose stays
  literal, but a pair of unescaped dollars can turn the text between them
  into a formula. Always escape literal prose dollars as `\$` (e.g. `~\$10/mo`),
  including single dollars: `mathRiskLines()` in `tests/lib/mdx.ts` flags each
  prose line with any unescaped dollar. Three places are exempt and must not
  be escaped (verified against built output 2026-08-03): YAML frontmatter,
  where `\$` would emit a literal backslash into `og:description`; fenced code,
  including fences indented inside list items; and inline `` `code` `` spans.
  A doc that uses math deliberately opts out of the check with
  `{/* prose-dollar: math-intentional */}` on its own line, as in
  `guides/magic-wan-interop` for MTU/MSS arithmetic. The test looks for the
  marker in raw document text; it does not require comment syntax or a line
  boundary. The marker name outlived the `prose-dollar.sh` that read it.
- The social card (`og:image`, `dist/thumbnail.jpg`) is rendered at build time
  by `src/lib/og-card.mjs` (satori + sharp), called from the `ogCard`
  integration in `astro.config.mjs` on `astro:build:done`; doc counts on it
  are measured from `src/content/docs`, so adding docs needs no card edit.
  `dist/thumbnail.jpg` is not committed (it is build output under `dist/`, which is gitignored); there is nothing to regenerate by
  hand. Not run in dev.
- Favicon: `brand/icon.svg` (open book, red ribbon; house icon grammar) is
  the source; `house icon build` writes `public/brand/` (favicon.svg/.ico,
  PNGs). Edit the source and rebuild, never the PNGs - `house check` fails a
  stale build. `public/ea_favicon.png` is only the social card's mark.
- A custom rehype pass (`rehypeFootnoteLabelToReferences`) renames the GFM
  "Footnotes" heading to a visible **References** section. Do not rename it back.
- Look and frame are the house tech frame, from the `house`
  CLI's Starlight kit. CSS stack: `src/styles/house.css` (house tokens as
  plain CSS plus the vendored house block - never edit the block, run
  `house sync`), `src/styles/house-starlight.css` (palette -> `--sl-*`,
  Starlight element styling, plus the generic kit rules: Newsreader serif
  prose, fluid 18 -> 20px at line height 1.6, category-hue wayfinding via `data-hue` attributes
  mapped to `--house-hue-1` through `--house-hue-11` from
  `src/house.categories.mjs`, the `house-kicker` page breadcrumb, and the
  full article-body clarity rules), and `src/styles/custom.css`
  (lexicanum-only: layout widths, homepage, diagrams, print, references).
  Components under `src/components/house/` (Header, SiteTitle, ThemeSelect,
  Footer, PageTitle, Sidebar, DiagramExpand) use the generic kit
  conventions. `Header.astro` loads `Keys.astro` for keyboard navigation;
  `motions.ts` handles the key sequences. `g h` uses Astro's client-side
  `import.meta.env.BASE_URL`, set from the Astro `base` configuration. The
  site uses `/`. Run `scripts/ci/keys.py` against a served build for its
  browser checks; the file's docstring gives the command.
  DiagramExpand, loaded from `src/components/Head.astro`,
  makes a Graphviz diagram rendered below its intrinsic size zoom in
  place (click, ctrl+wheel or the ZOOM button; no overlay;
  `docs/research/2026-11-12-diagram-expand.md`). `src/lib/code-glue.mjs`
  (kit rehype plugin, last in `rehypePlugins`) wraps inline code and the
  characters touching it in `span.house-glue` (nowrap), because inline
  code is an inline block and a browser may break a line on either side
  of one, leaving a ")" alone on the next line. Kit source
  and install steps: `house assets cat starlight/README.md`. Fonts: Overpass
  Mono for titles, nav and labels, Inconsolata for code, tables and data
  (@fontsource); no sans face, no social links, ea only as the footer
  signature. Gate: `house check .`; preview URLs in `.house.json`. CI
  runs it twice before build-and-deploy, which needs both jobs:
  `house-gate` (`--static`) and `house-rendered`, which builds
  the site in the Playwright image (`mcr.microsoft.com/playwright`, its
  Chromium as `HOUSE_CHROME`; act-22.04 has no Chromium and its libraries
  come only from apt) and runs `scripts/ci/house-rendered.sh dist`:
  serves dist on 127.0.0.1:23161, runs `optical-light`, `optical-dark` and
  `live` on the `.house.json` pages, and runs `type` and `layout` on every
  sitemap page in 4 parallel shards (about 1.8 min on the dev box; layout
  alone was 48 s). The script requires `PASS` for each expected step in its
  report; it ignores intentionally skipped steps. House itself can exit 0
  with `SKIP` when a URL is unreachable. The same script ran locally after
  `bun run build` in about 50 s on the dev box (2026-11-10), against 205 s for
  one unsharded `house check --sitemap`.
  Tools the image lacks (bun, jq) come from GitHub releases via
  `scripts/ci/playwright-tools.sh`; `bun install --ignore-scripts` there
  skips better-sqlite3's implicit node-gyp build (no make in the image;
  13.x loads its bundled prebuild). The rendered `type`
  step (house v0.1.21) holds running text to <= 100 characters per line
  (80 until v0.1.25, 90 until v0.1.28) and APCA Lc 90 at Newsreader
  18px. Body text is full ink (was 78%, Lc 69.9
  in dark). Layout (kit 0.1.25, tuned to 0.1.28, chosen by side-by-side preview
  2026-11-10): two widths, fluid by screen size - running text on a
  centred reading column (~79 characters at 1280px to ~95 at 2560px,
  body 18 -> 20px, line height 1.6, one empty line between paragraphs),
  tables, code, diagrams and card grids fill the content column (60-72rem).
  At viewport widths of 72rem and up, the right sidebar uses a preset fluid
  width (`--toc-width: clamp(15rem, 12.5vw, 20rem)`). Every
  Markdown table is wrapped in `div.table-scroll` by `rehypeTableScroll`
  in `astro.config.mjs`, so a table whose words cannot fit scrolls
  instead of widening the page. Evidence:
  `docs/research/2026-11-10-typography.md`,
  `docs/research/2026-11-10-layout.md`; public write-up
  `reference/docs-reading-column-and-wide-tables`. Run before a CSS
  change, on a built `dist/`: `bash scripts/ci/house-rendered.sh`, the
  CI job's own sweep (house v0.1.27 layout step: every page at
  390/1280/1920/2560px), plus
  screenshots at those widths, before showing anyone; the full procedure
  is house-ui `core.md` "Changing layout or type". The homepage is one
  column with one left edge (owner 2026-11-10; kit 0.1.28 had regressed
  it): `index.mdx` wraps its body in `div.lex-home` so the kit's
  direct-child rules miss it, marked `data-house-layout="one-edge"` from
  house v0.1.29 (opted out with `data-house-allow="type layout"` before),
  and any kit change that targets direct children of
  `.sl-markdown-content` is checked on `/` by name.
- `src/styles/custom.css` holds site-specific rules only (layout widths,
  diagrams, print, references); it styles `.footnotes` dense (small type,
  tight leading).
- Navigation is frontmatter-driven. Each published doc declares a `category:`
  from `TAXONOMY` in `src/lib/taxonomy.mjs` and a `group:` if the category
  defines groups. Optional fields include `featured: true` and `blurb:`
  (homepage card) and `aliases:` (old published routes). Drafts do not need a
  category and their aliases are ignored. The sidebar and redirects are
  generated at config-load (`src/lib/taxonomy.mjs`);
  `src/components/TopicCards.astro` builds the homepage card grids from the
  docs collection when the homepage renders. The `docsSchema` enums derive
  from `TAXONOMY`. Each category with published docs needs at least one
  featured page (`tests/docs.test.ts`). If a new category exceeds the palette
  size, extend the house hue palette, the social-card `HUES` list and the hue
  wrap in `Sidebar.astro` and `PageTitle.astro` (`tests/og-card.test.ts`).
  To move a doc, rename the file, update internal links and add its old path
  to `aliases:`. Each alias redirects to that published doc's canonical route,
  including when the doc sets `slug:`. Use literal root-relative paths with a
  single leading `/`. Route parameters, backslashes, percent escapes, queries,
  fragments and control characters are rejected. The generator rejects
  collisions with `/`, any published doc route (including the alias's own
  destination), or another alias. It compares routes after normalising repeated
  and trailing slashes, dot segments and Unicode.
  Use `bun run new` for starter frontmatter and headings. It quotes the title
  and description as YAML strings and omits `draft: true`; add it explicitly
  to withhold the doc from publication. Follow the section layout below.
  Sidebar entries carry a Guide/Reference badge stamped from the folder.
  Order within a group is guides first, then optional `sidebar.order`, then
  title. The sidebar and redirects are computed at server start. A watcher
  in `astro.config.mjs` requests a Vite restart on doc changes, but the Vite
  restart does not reload Astro's configuration. Stop and restart `bun dev`
  to check changes to sidebar grouping or redirects.
- A doc page shows a "Linked from" list when it has inbound doc links and
  a collapsed link graph when it has inbound or outbound doc links (docs in,
  the page, docs out; inline SVG rendered at build time with `@hpcc-js/wasm`).
  The `MarkdownContent` override (`src/components/MarkdownContent.astro` over
  `src/lib/links.mjs`) omits each block when it has no links to show. Both
  carry `data-pagefind-ignore`: indexed, every page matched searches for its
  neighbours' titles. A link counts when it is a `](/guides/...)` or
  `](/reference/...)` link outside fences and MDX comments, with or without a
  `#fragment`. A new doc must be linked from at least one other doc:
  `tests/docs.test.ts` fails otherwise, except for the docs frozen in
  `tests/no-inbound-baseline.json` (4 on 2026-10-21, 3 on 2026-11-05, 2 on
  2026-11-18). Link one of those and remove it from the baseline in the same
  commit - a stale entry fails too.

## Public surface

Source is also published to a public GitHub repository. The public branch
has separate history; publish reviewed source changes from a clean public
clone. Keep direct mirroring of private refs disabled. Treat every page and
tracked file as public.
Write so an outside reader gets the technique but no thread to private work:
no card references (`name#123`), private commit hashes (use the date), local
paths, LAN-only or login-app hostnames (use `example.com` placeholders), or
names of private tools that have no page of their own (use a role:
`<forgejo-cli>`, "the router CLI"). Reverse-engineering pages name the chip,
not the product: no vendor or model names, USB VID/PID, vendor firmware
versions, or vendor command and marker bytes. Renaming a page for this reason
drops its old slug instead of adding it to `aliases:`, since the redirect page
would publish the old name. History was rewritten on 2026-11-24 for the same
reason; do not reintroduce removed literals from an old clone.

## Worktrees

Agent and writer worktrees live under `.worktrees/` (gitignored, excluded in
`tsconfig.json`). A worktree gets `node_modules` as a symlink to the main
checkout's (`ln -sfn ~/lexicanum/node_modules node_modules`): the ignore entry is
`node_modules` without a trailing slash so the symlink is never committed (one was,
from a Mac, until 2026-12-02), and `bun add` / `bun remove` through the symlink
changes the main checkout. If `astro build` in a worktree fails with "Tsconfig not
found astro/tsconfigs/strict", run `bun install --frozen-lockfile` in the main
checkout. Details: the `git-worktrees` skill.

## Two traps in this repo

- **Do not assert "zero KaTeX spans" site-wide.** `guides/magic-wan-interop` renders
  MTU/MSS arithmetic as real LaTeX on purpose. Math checks are per-doc, and a doc that
  means it opts out with `{/* prose-dollar: math-intentional */}`.
- **A `dist/` path can exist with no source file.** Docs declare `aliases:`
  frontmatter for their old URLs, and Astro emits a redirect stub page at each.
  Do not infer that a doc exists from a built directory, and do not treat an
  unmatched one as a stale artifact.
- **MDX can read a bare `<` in prose as the start of a JSX tag.**
  `Micro <-> Small` fails on the unexpected `-`; a bare `<ref>` fails because
  the opening tag has no closing tag. Write the words, or put the literal in
  backticks. `bun test` catches both before `astro build` does: the "parses as
  MDX" test runs `@mdx-js/mdx` with GFM and math on every doc.

## Doc taxonomy

Two types, matching the two folders.

**Reference** (`reference/`) = explanation-led architecture doc. Understanding- and
decision-oriented: it explains how a system works, compares options, and ends with
a "which do I pick". It is NOT austere Diataxis reference - recommendations, TL;DRs,
and measured-vs-asserted notes are wanted. Dense with tables and diagrams. Still
true in 6 months regardless of the reader's setup.

**Guide** (`guides/`) = Diataxis how-to. Task-sequenced, reproducible, follow
top-to-bottom and it works. Assumes a competent reader. Minimal tangents; link out
for concepts rather than explaining them inline.

Test: "how does X work / which do I pick?" -> reference. "how do I do X, step by
step?" -> guide.

**When the system a doc describes is retired or replaced** (convention set
2026-10-04): keep the doc, do not delete or move it - its URL is linked from
elsewhere and its lessons usually still hold. Add a `<Aside type="caution"
title="Historical since YYYY-MM-DD">` (or "Superseded on ..." / "Out of date
since ..." when the system still exists in another form) directly after the
frontmatter, stating what replaced it, which parts still hold, and a link to
the replacement doc once one exists. Remove `featured`/`blurb` so the homepage
does not lead with it. If it was the category's only featured page, feature
another published page in that category. A renamed tool (sbshift -> pgmig)
is renamed in prose, with a one-time "named X until DATE" gloss; a heading
whose slug changes keeps its old slug as an explicit `<a id="old-slug"></a>`
under the new heading and adds it to `anchors` in `tests/lib/pins.ts`. A dated measurement table
is not rewritten when the numbers move on: add a dated re-check row or a
note beside it.

Pair across types. Task and concept are intertwingled for the reader even
though the folders split them: a guide that rests on a reference doc links it
from the lede, and the reference doc links back. Name the relationship
("covered in X", "the implementation of this decision") - never a bare "see
also" list.

## Skeletons

Reference:
```
frontmatter (title sentence-case, rich description, author, category, group if
  the category has groups, featured+blurb if it belongs on the homepage,
  aliases on rename)
Lede (1-2 sentences: what this is, who it's for)
Provenance note - if it has measurements (rig / region / date; measured vs asserted)
TL;DR bullets
Topology / architecture diagram (```dot fences via @beoe/rehype-graphviz)
Early decision/payoff table ("which do I pick")
Body sections (concept-ordered; tables over prose; Asides for gotchas)
Reading-the-numbers / what-generalises - if measured
Decision guide (closing diagram)
Reproducing / Evidence table (tested vs design-only) - if measured
Modules - if lab-backed (see Modules section)
References  (auto-rendered from footnotes; see Citations)
```

Guide:
```
frontmatter (same fields as reference: title, description, author, category,
  group if the category has groups, featured+blurb if homepage-worthy,
  aliases on rename)
Lede (what you'll build + prerequisites)
Constants preamble - if measurement-heavy: the fixed facts every later claim
  depends on (hardware/IDs, physics, event IDs, GUIDs, expected numbers),
  as tables, before any steps (see 10gbe-link-tuning)
Architecture overview + Component Versions + diagram
Part 1..N / Step 1..N (sequential, each independently verifiable)
Verification
Gotchas and Lessons Learned
File Reference / File Structure
Modules - if lab-backed (see Modules section)
References - only if the guide makes attributable factual claims (usually optional)
```

`tests/docs.test.ts` "skeleton" enforces part of this in the build: every published doc has
`author`, and every guide has Verification, Gotchas and File reference headings (the guides that
predate the check are listed in `GUIDE_SECTIONS_EXEMPT`, which only shrinks).

Patterns already established in the repo, reuse them: measurement-provenance +
measured-vs-asserted separation; per-topic TL;DR; early "which to pick" table;
"Reading the numbers"; closing decision-guide diagram; "Reproducing" section;
evidence tables with a "How it was checked" column + a tested-vs-design-only split;
named "Gotchas and Lessons Learned"; "File Reference" map; inline cross-links to
the related older docs (and/or a closing "Related docs" list).

The canonical exemplar is `reference/cloudflare-supabase-architecture.mdx`.

## Citations (IEEE-numbered via footnotes)

Not APA. APA author-date collapses to `(Cloudflare, n.d.-a..-z)` when a doc cites
many pages from one vendor. Use IEEE-style numbered citations, which map onto GFM
footnotes and render numbered by first appearance.

**Reference docs**: every external factual claim gets an inline citation at the
claim, and a References list renders at the bottom. Mechanism:

- Inline, at the claim: `Hyperdrive caches deterministic reads[^hd-cache].`
- Definition (put all defs in one block near the end of the doc):
  `[^hd-cache]: Cloudflare, "Query caching," Cloudflare Docs. https://developers.cloudflare.com/hyperdrive/configuration/query-caching/`
- Entry format: `Vendor, "Page title," Site Name. https://full-url`
- Use mnemonic slugs (`cf-hyperdrive-cache`, `sb-auth-jwts`), not numbers - GFM
  numbers them automatically by appearance.
- A footnote DEFINITION with no matching inline `[^slug]` does NOT render. Every
  reference must be cited inline at least once.
- Do NOT keep a separate "Sources" section. The References list IS the sources.
- Links in an evidence / "How it was checked" table stay INLINE, even in a reference
  doc. There the link IS the evidence rather than prose-flow attribution, and
  footnoting it puts the proof one hop away from the claim it supports.
  `reference/supabase-multi-tenant-placement` is the case that established this.

**Guides**: keep links inline in the step where they're used (flow beats
attribution in a how-to). Add a References footnote list only if the guide is
reference-heavy and makes standalone factual claims (e.g. `magic-wan-interop`).

**Modules** (lab-backed pages, added 2026-09-14). A page that cites supabase-lab
module ids ends with a `## Modules` table - `Module | Experiment | Test |
Artifact` - listing every id the page cites, with the test file that produced it
and the published `out/<date>/` artifact, or `none published` where the
experiment has none. It exists because module ids collide across experiments:
`S01` is both `security-lockdown` and `sfp-platforms`, `D01` is both
`compute-disk` and `platform-downtime`, `L01` is both `iap-lockdown` and
`rate-limits`.

- When a page cites one id in two senses, it gets two rows, one per experiment
  (e.g. `supabase-compute-disk`).
- Evidence-column ids stay inline-linked as above; the table is for the ids a
  page cites only in prose.
- An id recorded only in an experiment's RUNLOG rather than as a module (a
  manual drill, a finding without a test) links to that RUNLOG and says so -
  `W14`, `T11` and `G12` are of that kind.
- The section goes before `## Related docs` / `## See also`, which stay last,
  and before the footnote definitions.
- Do not add one for a single borrowed module - link it inline in the prose that
  already attributes it (`reference/caching` is the case that established this).

Claims need proof: cite inline to a source that actually says it, mark it measured
(method in Reading-the-numbers), or mark it undocumented. Hedged inference is not a
fourth option, and no legal-conclusion verdicts. Never hand-write a `## References`
heading; the rehype pass drops a manual heading when it also generates the
Footnotes/References section, avoiding duplicate h2s. Check with a count of
`<h2[^>]*>References` in `dist`, not `grep -c`.

Cite the source path when answering from docs.erfi.io in chat, too.

## House style

- **Voice: plain and subtractive.** State the fact with its number; never an
  adjective doing a number's job. No slogan contrasts ("measurements instead of
  folklore"), no rating your own points ("the big win", "the nasty one", "the
  trap that bites last", "lock it in"), no "not X, it's Y" constructions.
  Order steps so the important one is first; don't announce which matters. Dry
  wit is fine sparingly and in passing ("learned the hard way") - never a bit
  you build up to. When a step has a measured delta, give the delta and the
  command that reproduces it; that IS the persuasion.
- **Explain every abbreviation the first time each doc uses it** (owner,
  2026-11-24). No site-wide list of "well-known" terms: API, HTTP, URL and CPU
  are expanded once per doc like any other. Write `ABBR (expansion)`, or
  `expansion (ABBR)`, or `ABBR, short for ...`, at the first use in a paragraph
  or list item (headings and table cells are not a first use; a term only in
  tables is explained at its first cell). A term only seen inside a compound
  (`SHA-256`, `AES-GCM`) is explained after the whole compound:
  `AES-GCM (Advanced Encryption Standard; Galois/Counter Mode)`. Not
  abbreviations, so exempt: a unit after a number, identifiers with two or more
  digits (`ES256`, module ids), HTTP methods, SQL keywords, capitals for
  emphasis, all-caps file names, TL;DR, numbered Roman numerals, and the
  hand-reviewed `words` list in `data/abbreviations.json` (brands, names). A
  deliberate exception (a register or model name) goes in frontmatter
  `abbreviations-ok: [TERM]`. Enforced by `tests/abbreviations.test.ts` (rules
  in `tests/lib/abbrev.ts`). To fix a doc, add the term to
  `data/abbreviations.json` (or a per-doc override when it means something else
  there) and run `bun run abbrev:fix <doc>`. Document edits are insertion-only:
  the fixer adds ` (expansion)`. It can also insert the same expansion into a
  matching `mustContain` or source-matching `htmlContains` string in
  `tests/lib/pins.ts` if the insertion changed the pinned text. Review both
  diffs. `bun run abbrev:glossary` drafts entries for new
  terms with a model (`ABBREV_MODEL`, default `google/gemini-4-argon`, via
  OpenRouter: `sx OPENROUTER_API_KEY=OPENROUTER_API_KEY -- ...`); review them
  by hand before running the fixer. It skips terms already in the file, so
  hand fixes survive; `--redo` asks about every unexplained term again,
  `--max N` caps how many terms pass 1 asks about.
- **Explain jargon the first time each doc uses it.** Terms that are not
  abbreviations but that a competent general technical reader may not know are
  judged by a model: `bun run check:jargon` (`scripts/jargon-review.ts`, prompt
  in `scripts/jargon-review-prompt.md`), run in the `prose-tells` CI job on
  first uses in changed paragraphs. Its arguments, exit codes and key match
  `check:tells`; `JARGON_MODEL` picks the model. Clear a wrong flag with
  `{/* jargon-ok: <quote> */}`, quoting the term from that paragraph.
  `bun run jargon:apply <docs>` passes `--apply` to the script. It inserts
  `term (gloss)` at an unambiguous plain-prose occurrence and lists the rest.
  Read the diff for meaning and re-run `bun test`. Both commands send the
  selected Markdown prose to the configured review model; use them on public
  source only. The check covers new edits; earlier prose has not been audited
  across the corpus.
- **One name for one thing.** Do not mix an abbreviation with its expansion in
  the same doc (config/configuration, database/db, auth/authentication). Pick
  the form the doc already uses most and hold it; introducing a third form is
  worse than either. The `prose-terms` loop sensor in `.pi/harness.json` targets
  only `reference/postgres-entity-graphs.mdx`. Its `.prose-lint.json` term
  sets report rotation when two or more variants each appear at least twice
  after masking frontmatter, code and link targets. With `--no-max --no-counters`,
  only an increase in the overall prose score of more than 0.01 over a matching
  `.prose-terms-baseline.json` entry fails. The score includes nominalisations
  as well as rotation. The baseline has no entry for the configured path, so
  the sensor currently reports findings without a score gate. Terms of art
  that only look like synonyms are deliberately absent from the config:
  `client` is a client library, not a person, and in the tenancy docs a
  customer has users, so collapsing those would make the prose wrong.
- **Never delete a measured number to shorten a sentence.** Any figure,
  backticked identifier or URL in the committed revision must survive the edit.
  The `prose-facts` loop sensor also targets only `reference/postgres-entity-graphs.mdx`.
  It compares the working file with `HEAD` after stripping frontmatter and
  masking fenced code. It fails if any distinct number, backticked span or
  HTTP(S) URL matched by the extractor disappears. It does not check how often
  or where a value appears. `--no-max` switches off the score ceiling; the
  sentence-length counters still run. Neither loop sensor runs in `bun run build`.
  If a number genuinely no longer applies, drop it in its own commit with the
  reason - not as a side effect of tightening prose.
- **Spelling: British -ise** (normalise, organise, optimise). The corpus
  convention, same as email/reply writing. Post-contract docs were
  normalised 2026-08-28; pre-contract docs still carry American -ize in
  places - normalise those opportunistically when touching a section, do
  not bulk-rewrite for style alone. Product/API terms are exempt:
  Supabase's "organization", OAuth's "authorize", the `Authorization`
  header, HTTP's "Unauthorized", product names like Vectorize stay
  verbatim.
- **Headings: sentence case.** Capitalize only the first word and proper nouns /
  product names / acronyms. Keep: Cloudflare, Supabase, Hyperdrive, Postgres,
  Traefik, Vaultwarden, Grafana, Prometheus, Docker, Nix, Go, VyOS, KEDA, etc.;
  all-caps acronyms (RLS, DNS, TLS, API, JWT, WAF); camelCase / product phrases
  (PostgREST, WebSocket, Cache Rules, Data API, Edge Functions, Docker Compose).
  Lowercase generic nouns (Overview -> overview, Configuration -> configuration).
- **Titles and headings name the subject.** A title is what a reader would
  search for: the system, the task or the question ("Supabase Edge Function
  limits", "Migrating a NAS with migctl", "Why UCI SSIDs disappear from a
  Flint 2 after reboot"). A colon is fine when the second half is scope
  ("Supabase Storage large objects: multipart, ranges and TUS"). Never a
  verdict, slogan or tease after the subject: "A PCB as code, and proving its
  checks work", "checked before the vendor checks it", "the glitch-oracle
  trap", "one ceiling at a time", "who owns the mount" were all retitled on
  2026-11-18. Drop "measured" from a title; the provenance
  note says it. `check:tells` reviews a changed title or heading too.
- **Backticks mark what a reader would type, grep or match**: commands,
  paths, identifiers, register names, literal values such as `0x2ba01477`.
  A count, duration, size or rate in running text stays plain (8,651
  trials, 13.70 s, 128 KB, 200 kHz). Every backticked span renders as a
  boxed chip, and a paragraph of chips is hard to read (the M483 page had
  70 boxed numbers). Tables follow the same rule. An HTTP status, SQLSTATE,
  IP, version or hash is a literal value and stays boxed.
  `bun scripts/unbox-numbers.ts <docs>` strips the safe cases.
- **ASCII punctuation only** in prose/headings/commits. No em/en dashes (use `-`),
  no smart quotes, no ellipsis char. The `ascii-punctuation-guard` enforces this.
- Arrows in prose: `->` (renders literally; SmartyPants leaves it alone).
- Never ` -- ` in prose (SmartyPants turns it into an em dash). Use ` - `.
- Literal `$` -> `\$` (see Pipeline facts).
- Diagrams: use `dot` fences for Graphviz diagrams. The site renders those as
  SVG; Mermaid fences display as code. `custom.css` maps black text and strokes
  to `currentColor` and gives nodes and clusters neutral fills when the dot
  source has no colours and opts out of the graph background. Every `dot` fence
  must start with the house boilerplate (copy from `reference/caching.mdx`):
  ```
  digraph {
    rankdir=LR; bgcolor="transparent"; nodesep=0.3; ranksep=0.7;
    fontname="Helvetica,Arial,sans-serif";
    node [fontname="Helvetica,Arial,sans-serif", fontsize=11, shape=box];
    edge [fontname="Helvetica,Arial,sans-serif", fontsize=9];
  ```
  Keep the boilerplate as is: at build, `src/lib/graphviz-mono-layout.mjs`
  (from the house kit, registered before rehype-graphviz) rewrites every
  fontname to Courier so Graphviz sizes boxes for a monospace face, and
  house-starlight.css renders the labels in Inconsolata (0.5em advance vs
  Courier's 0.6em, so they fit; the house has no sans face).
  Without `bgcolor="transparent"` Graphviz emits a white graph polygon and the
  diagram renders as a white card with low-contrast text in dark mode. Never set
  color/fill/fontcolor attributes on individual nodes or edges.
- **Every `dot` decision diagram gets a text fallback** directly under it: a
  numbered list or a table saying the same thing. Reviewers, search indexers
  and anything fetching the page as text get the node labels run together
  (`"deploys are breaking"1. the error string2. deploys in flight...`), which
  turns the most useful section into noise. Learned on
  `reference/supabase-edge-function-limits` (2026-09-02).

## Conformance

Docs written before 2026-07 predate parts of this contract: several guides
lack a Verification or Gotchas section, and older prose contains em/en-dashes
and other non-ASCII punctuation (the ASCII rule and its guard are newer).
Do not treat the oldest docs as exemplars - the exemplars are
`reference/cloudflare-supabase-architecture.mdx` and
`guides/10gbe-link-tuning.mdx`. The reverse also holds: docs written
since the AI-assisted era began are not a style source either - pattern-match
the two named exemplars only, regardless of a doc's age. A corpus-wide sweep
(2026-08-28) removed the known AI prose tells (decorative bold on labels,
importance-announcing, colon-headline stamps, negative parallelism) from the
post-contract docs and normalised their prose spelling to British -ise; the
regex-able subset of those tells gates the build via `LLM_MARKERS` in
`tests/lib/mdx.ts`, and `REJECTED_MARKERS` there records the candidates
rejected because the author's own pre-contract writing uses them. Tells the
regex cannot see (announce-before-stating sentences, aphorisms, self-grading,
negative parallelism, participle tails, rhythm triplets, metaphors) are a CI
gate since 2026-11-18: the `prose-tells` job runs
`bun run check:tells --changed <base>` (`scripts/tell-review.ts`, prompt in
`scripts/tell-review-prompt.md`, gemini-4-argon via OpenRouter, repo secret
`OPENROUTER_API_KEY`). In `src/content/docs`, it selects recognised paragraphs,
titles, headings and homepage blurbs that overlap at least one new-side line
of `git diff -U0`. Deletion-only hunks supply no lines to review. An accepted
flag blocks `build-and-deploy`. Run it before pushing:
`sx OPENROUTER_API_KEY=OPENROUTER_API_KEY -- bun run check:tells --changed`.
The local default is the configured upstream, or `HEAD` without one. The diff
includes tracked working-tree edits. CI passes the PR base SHA or the commit
before the push, falling back to `HEAD~1` if that base is missing or invalid.
A local run against `HEAD` once missed an unpushed commit that then failed CI.
Each doc is cut into fixed groups of ten paragraphs and every group holding an
edit is sent whole; only flags on edited paragraphs count. The verdict depends
on the neighbours in the request, so grouping by diff made local and CI runs
disagree (`docs/research/2026-12-23-tell-review-grouping.md`). The model can
still change its answer between days: a paragraph that passed once can draw a
flag on its next review. Reword a real flag; clear a wrong one for that doc with
`{/* tells-ok: <quote> */}` (does not render). The checker drops flags whose
quote does not match eligible text or matches a clearance. A review error,
including an unreachable model, fails the job (exit 2). The 2026-11-18 corpus
sweep is in `docs/research/raw/2026-11-18-tell-sweep/`. For flagged body paragraphs, use
`sx OPENROUTER_API_KEY=OPENROUTER_API_KEY -- bun scripts/tell-fix.ts <docs>`.
The fixer neither rewrites nor counts title, heading or blurb flags as skipped.
Edit those by hand and re-run `check:tells`. The rewrite model (`TELL_FIX_MODEL`, default
`moonshotai/kimi-k3.1-pro`) is separate from the re-review model (`TELL_MODEL`). A non-empty
rewrite must keep each matched number, code span, URL, link target and footnote
reference the same number of times and add none. At least 60% of the original
words must still occur in the rewrite. Every rewrite must preserve any `mustContain` pin
it touches in `tests/lib/pins.ts` and pass re-review. The guard allows an empty
rewrite when the original body has at most 25 words and no matched fact tokens,
provided it preserves those pins. These checks do not verify meaning: on
2026-11-18 a reviewer model reading the word diff sent back 31 of 211 and 14 of
77 rewrites (merged lists, lost qualifiers and provenance), so always read the
diff, or have another model read it, before committing. Agent workers editing
freely did worse (facts lost in 5 of 74 docs, real tells cleared with tells-ok).
`erfi-review --changed` is a free advisory pre-check: it exits 0 even with flags
unless `--strict` is set, and exits 3 if no reviewer answers. It missed most
of the tells the CI gate catches. New docs must conform fully. When
making a substantial edit to an older doc, bring the touched sections into
conformance (heading case, ASCII punctuation, section skeleton); a wholesale
rewrite just for style is not required.

Cross-reference the corpus: before drafting a new doc, grep `src/content/docs`
for the systems it touches and read the matches (often the older human-written
docs), then link them inline or in a closing "Related docs" list. The build
verifies that links resolve and that some other doc links TO a new doc; it does
not verify that the new doc links out to the docs it depends on - that check is
on the author.

A doc's first-commit date does not show whether it is the author's own
writing. `guides/magic-wan-interop.mdx` is entirely the author's, including
its MTU and MSS block that reads like tool output: a 2026-09-23 prose pass
rewrote it on that guess and the edits were reverted. Edit it for content and
syntax only, and ask the author before a style pass on any doc older than
2026-07.

## Verify before done

Run `bun run build` and confirm exit 0. It runs `tsc --noEmit`, the source
suite, `astro build`, then the suite again with `CHECK_BUILT=1`. The build
command does not trigger House's rendered checks or the model-based prose
review; those run in separate CI jobs. External reachability runs on its own
schedule or by opt-in. Check the output for:
- `tsc --noEmit` passes. It is the first step of `build` since 2026-10-30
  (`typescript` is a devDependency, so CI runs the same compiler); before that
  typecheck sat outside the gate and five errors accumulated unnoticed.
  `src/types/hpcc-wasm-graphviz.d.ts` stands in for types the `@hpcc-js/wasm`
  package references but does not install.
- The built-page checks pass. `tests/docs.test.ts` requires a page for each
  non-draft doc and checks each published alias for a redirect stub to its
  configured target. The draft-page check fails only if a draft route has
  a real HTML page; a valid redirect for a published alias can occupy that
  route. The aggregate check excludes the homepage and matching alias stubs
  and compares the
  remaining `index.html` files with the non-draft source count. The comparison
  counts physical artifacts without deduplication: two files that normalise
  to one canonical route surface as a collision, not a folded page. Redirect
  generation and these built-route checks honour custom `slug:` values. The
  separate source link and sidebar coverage tests still derive their expected
  paths from filenames.
  The count used to be maintained by hand: it read "37 docs plus two redirect
  stubs" when the corpus was 36 docs and three stubs, and only summed correctly
  by accident.
- Both `bun test` passes are green. The old verification scripts were absorbed
  into `tests/` or found to be vacuous. `scripts/` includes `new-doc.ts`, the
  scaffolder; `rentry-export.ts`, which turns a doc into rentry.co markdown for
  an off-site copy; `pasteriser-export.ts`, which prepares a multi-page
  pasteriser.io paste with footnotes, page links and dot fences retained for
  `pasteriser publish <outdir>`; and `set-lab-pin.sh <sha>`, which replaces
  `PINHASH` in docs and pins with a real supabase-lab commit and checks each URL
  returns 200. The build unit-tests the pure logic of `scripts/tell-review.ts`
  in `tests/tell-review.test.ts`; the CI prose-tells job makes the model calls.
  - `tests/docs.test.ts` - corpus-wide structure: split tables, footnote balance,
    smart punctuation, math-risk dollars, internal links, draft links, dot-fence
    style, built-page assertions, and the taxonomy checks (every doc in the
    generated sidebar, every alias emitting a redirect stub, no dead blurb),
    the inbound-link ratchet, built-page checks that each "Linked from" list
    and link graph match the links the test parser derives from source, and
    that neither reaches the search index. `tests/site-links.test.ts` unit-
    tests `src/lib/links.mjs`, including a real Graphviz render, and
    `tests/code-glue.test.ts` unit-tests the kit's `src/lib/code-glue.mjs`.
  - `tests/anchors.test.ts` (built pass only) - scans built guide and reference
    pages from the rendered body marker onward for same-page and root-relative
    fragment links without query strings. It decodes the fragment and checks
    for an `id` on the built target. It skips generated footnote fragments and
    missing target pages. Keep the old slug with an explicit
    `<a id="old-slug"></a>` (see the renames rule above) or fix the linking doc.
  - `tests/pins.test.ts` - per-doc pins: corrections that must not regress, claims
    that must not creep back, required sections, and the anchors other docs link to.
    Adding a pin is a row in the table in `tests/lib/pins.ts`, which `scripts/tell-fix.ts` also reads.
    Canary a new pin before trusting it: for `mustContain` / `mustNotContain`, `sd` the string
    back and confirm the expected count fails, then revert. For `anchors`, rename the heading so
    the SLUG differs and rebuild (a rename that slugifies the same is a no-op canary).
    Restore the file from a backup copy afterwards, never `git checkout <file>`: it destroys
    uncommitted edits in the same file.
  - `tests/identifiers.test.ts` - banned identifiers, read from a CI secret or a
    local file outside the repo. A match under `src/` reports the file and up
    to the first six characters of the term, followed by `...`. An absent list
    fails; the bash version reported PASS for weeks with the list unset.
  - `tests/links.test.ts` - external reachability for Markdown link targets,
    enabled by `bun run verify:docs:links` locally and in the weekly link-check
    workflow. `bun run build` does not enable it: someone else's 503 is not a
    defect here.
  - `tests/harness.test.ts` - checks about the checks, and it stops at two: every
    `verify:*` / `check:*` script is invoked by `build` or by a workflow (a check
    nobody runs is an intention, and intentions do not fail), and no test spawns a
    subprocess (the dist walk that shelled out to `rg` worked here and died on the
    runner). Both classes had already bitten. Do not grow this file into a harness
    that verifies itself more than the corpus.
  - The parser they share is unit-tested in `tests/lib/mdx.test.ts` against the real
    defects that produced it - add a case there when you fix a new one. The phrasing
    rules live in `LLM_MARKERS` in `tests/lib/mdx.ts`. Each row carries the line it must flag
    and, where a near-collision exists, the line it must not; the suite iterates the
    table, so a rule cannot be added without its cases and deleting a rule deletes
    them rather than leaving a passing test that guards nothing.
- For a doc you edited with citations: every `[^slug]` resolves outside code,
  and the References list has one item per distinct cited slug.
- Check for KaTeX from stray `$` on the edited page. To count inline and display
  formulas, use `rg -o 'class="katex"' dist/.../index.html | wc -l`. `grep -c`
  counts matching lines, which can hold more than one formula.
- Casing-only heading edits do not change anchors (slugs are lowercased), so
  internal `#anchor` links stay valid.

## Docs that publish measured numbers

Cite the method in prose: an evidence table with a "How it was checked" column that
splits measured from documented-but-not-tested. That split is the contract with the
reader, and it is maintained by hand.

Five rules that review passes on 2026-09-02 and 2026-09-03 kept re-deriving, now fixed:

- **Quote numbers by paste, not recall.** The lab renders a run artifact as
  tables (`pvlab --facts run.json --only EF08`) and publishes a redacted copy
  under `experiments/<name>/out/<date>/`. Every retyped figure that day was
  wrong somewhere (12,022 for a recorded 12,019; a per-second rate in the wrong
  unit; a 15 s pass band quoted as the measurement). Copy from the facts table.
- **Name the side, the key and the project on every measured row** when the
  doc has more than one of them (managed vs self-hosted GoTrue; PostgREST vs
  GoTrue as verifier; ES256 vs legacy HS256 signing key vs API key; project 1
  of 4). A reader must not reconstruct which one a number belongs to.
- **A docs-vs-runtime table row states whether the disagreement has been
  filed upstream**, or the table carries one line saying none has. That is what
  tells a reader whether to expect the docs to change.
- **Evidence links pin to a commit** (`/tree/<sha>/...`, never `/tree/main/`)
  and point at the published `out/` artifact where one exists, so module ids in
  the evidence table stay resolvable after the lab moves on.
- **Every lab-backed page ends in practices.** A "What to do about it"
  section (or the page's older equivalent), as a `Practice | Evidence | Module`
  table. `tests/pins.test.ts` asserts heading presence for the fixed
  `practicePages` list, including each listed exception. Add new lab-backed
  pages to that list. The Practice cell is the imperative alone, under 90
  characters. Do not drop an API path or an identifier to hit that. Everything that justifies it (figures,
  error codes, reasoning) goes in Evidence; Module names the module id that
  measured the claim. A page with a leading axis column keeps it, and the table
  is four columns, as `supabase-edge-function-limits` does with "Ceiling or
  failure". A row whose figure has no lab record says so in the cell.
  The 2026-09-03 pass over 34 pages found that
  most defects were attribution, not prose: a module cited for something it
  did not measure, or a figure that exists only in this corpus.

The `lab-writeup` skill carries the full pre-publish checklist (ambiguity
classes, provenance, sweeps) and the reviewer brief. Three of its regex-able
rows gate the build via `LLM_MARKERS` (`undated-earlier-run`,
`pass-band-as-measurement`, `unsourced-reported-to`).

An earlier attempt mapped published claims to ids in a private lab ledger and
vendored a public status snapshot. CI checked the snapshot against expected
statuses in the doc frontmatter, with both inputs supplied by the author. The
freshness check that compared the snapshot with the ledger was local-only and
skipped when the private ledger was absent. The check for whether published
text still appears in the doc needed neither the ledger nor the snapshot. The
provenance machinery was removed. Keep the evidence check manual: for evidence
in a private lab, the author vouches for the claim and records how it was checked
in the evidence table.

## Loop run history

Moved from the dotfiles `self-correcting-loop` skill (2026-12-03, dotfiles#780): the skill keeps the generic rule, the evidence lives here.

2026-08-08: a task said "unify the four primitives these two migration guides share"; the second guide shared none, and every sensor written from that sentence was satisfiable only by fabricating the agreement. Premise sensors (kind: premise) exist because of this run.
