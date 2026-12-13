# Erfi's Lexicanum

[![Built with Starlight](https://astro.badg.es/v2/built-with-starlight/tiny.svg)](https://starlight.astro.build)

Notes, guides, and architecture references on the stuff I actually run - Supabase,
Cloudflare, k3s, home networking, self-hosting. Published at https://erfi.dev.
Built with [Astro](https://astro.build) + [Starlight](https://starlight.astro.build).

**AGENTS.md is the authoring contract** (doc types, skeletons, citation
convention, house style). Read it before adding or editing docs.

## Project structure

```
.
├── docs/                    # Project research and plans, outside the site corpus
├── public/                  # Static assets copied into the build
├── scripts/
│   ├── new-doc.ts           # `bun run new` doc scaffolder
│   ├── purge-cache.ts       # post-deploy Cloudflare zone cache purge
│   ├── tell-review.ts, tell-fix.ts       # prose-tells gate and its rewriter (AGENTS.md)
│   ├── abbrev-glossary.ts, abbrev-fix.ts # first-use abbreviation glossary + fixer
│   └── rentry-export.ts, ...            # export and one-off helpers
├── src/
│   ├── content/
│   │   └── docs/
│   │       ├── guides/      # Task-sequenced how-tos (Diataxis how-to)
│   │       └── reference/   # Explanation-led architecture docs
│   ├── components/
│   │   ├── TopicCards.astro # Homepage card grids
│   │   └── house/           # House components used by the site
│   ├── lib/
│   │   └── taxonomy.mjs     # TAXONOMY table + sidebar/redirect generators
│   ├── content.config.ts    # docs collection + taxonomy frontmatter schema
│   └── styles/custom.css
├── tests/                   # Doc checks + script unit tests; run inside `bun run build`
├── astro.config.mjs
├── package.json
└── wrangler.jsonc           # Cloudflare Workers static-asset deployment
```

## Navigation is frontmatter-driven

Run `bun run new` to start a draft, or write the file by hand. The scaffold
prompts for the document type, category, title and description. Check that
its frontmatter parses, especially if the description contains a colon, and
follow `AGENTS.md` for the full section layout. The sidebar, redirects and
homepage cards derive from frontmatter:

```yaml
---
title: ...
description: ...
author: Erfi Anugrah
category: supabase        # required; one of TAXONOMY in src/lib/taxonomy.mjs
group: tenancy            # required when the category has groups
featured: true            # optional: show on the homepage card grid
blurb: "..."              # optional: card text (defaults to description)
aliases:                  # optional: old published URLs, emitted as redirects
  - "/reference/old-slug"
---
```

- Published docs need a known `category`. A `group` is required only for a
  category that defines groups, and it must belong to that category.
- Sidebar entries carry a Guide/Reference badge stamped from the folder, so
  doc type is visible in the nav.
- To move a doc, rename the file, update internal links to the new path and
  add the old published URL to `aliases`. Use distinct routes for aliases;
  paths that differ only by a trailing slash can resolve to the same route.
- Adding a *category* is a deliberate edit to `TAXONOMY` in
  `src/lib/taxonomy.mjs`; the schema enums derive from it.
- The sidebar and redirects are computed at server start. A watcher requests
  a Vite restart on frontmatter edits; if navigation remains stale, stop and
  restart `bun dev`.

## Commands

| Command                  | Action                                          |
| :----------------------- | :---------------------------------------------- |
| `bun install`            | Install dependencies                            |
| `bun run new`            | Scaffold a new doc (frontmatter + skeleton)     |
| `bun dev`                | Dev server at `localhost:4321`                  |
| `bun run build`          | Test the corpus, build to `./dist/`, re-test the built output |
| `bun test`               | Run the doc checks without building             |
| `bun run verify:docs:links` | Opt-in external-link reachability check      |
| `bun run deploy`         | Deploy via Wrangler, then request a zone cache purge |

### Deploy and cache purge

This section supersedes the deployment description in `AGENTS.md`. In Forgejo,
`build-and-deploy` reports publication. After it succeeds, the dependent
`purge-cloudflare-cache` job requests a hostname purge for `erfi.dev`.
To purge the entire zone as well, enable `purge_zone` when manually dispatching
Build and Deploy. The host purge still runs if the requested zone purge fails.
Either purge failure fails the purge job without changing the publication result.

For a local deploy, `bun run deploy` runs the zone purge after Wrangler publishes
and exits nonzero if the purge fails or credentials are missing.

The script reports acceptance only after a successful HTTP (Hypertext Transfer
Protocol) status and a Cloudflare response with `success: true` and no errors.
Check the published content at its normal URL (Uniform Resource Locator) to
confirm what the edge serves; purge acceptance alone does not confirm propagation.

## Resources

- [Starlight documentation](https://starlight.astro.build/)
- [Astro documentation](https://docs.astro.build)
- [Diataxis](https://diataxis.fr/) - the guide/reference doc-type split
