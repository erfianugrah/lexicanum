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
│   ├── purge-cache.ts       # post-deploy Cloudflare host or zone cache purge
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

Run `bun run new` to scaffold a doc, or write the file by hand. The scaffold
prompts for the document type, category, group where required, title, slug and
description. The title and description are quoted YAML strings. The scaffold
is eligible for publication by default; add `draft: true` to keep it unpublished.
Follow `AGENTS.md` for the full section layout, including a File reference in
guides, and link to a new published doc from another page. The sidebar, redirects and
homepage cards derive from frontmatter:

```yaml
---
title: ...
description: ...
author: Erfi Anugrah
category: supabase        # required for published docs; from TAXONOMY
group: tenancy            # required when the category has groups
featured: true            # optional: show on the homepage card grid
blurb: "..."              # optional: card text (defaults to description)
aliases:                  # optional: old published URLs, emitted as redirects
  - "/reference/old-slug"
---
```

- Published docs need a known `category`. A `group` is required only for a
  category that defines groups, and it must belong to that category. Drafts
  do not need a category and their aliases are ignored.
- Sidebar entries carry a Guide/Reference badge stamped from the folder, so
  doc type is visible in the nav.
- To move a doc, rename the file, update internal links to the new route and
  add its old published path to `aliases`. Aliases are literal root-relative
  paths and redirect to the published doc's canonical route, including custom
  `slug:` destinations. An alias cannot share a canonical route with the
  homepage, a published doc or another alias. See `AGENTS.md` for the path
  and normalisation rules.
- Add categories in `TAXONOMY` in `src/lib/taxonomy.mjs`; the schema enums
  derive from it. Each category with published docs needs a featured page.
  If adding categories exceeds the hue palette, update it as described in
  `AGENTS.md`.
- The sidebar and redirects are computed at server start. A watcher requests
  a Vite restart on doc changes. Stop and restart `bun dev` to check changes
  to sidebar grouping or redirects.
- Press `?` in the article to list keyboard shortcuts. `g h` goes to the site
  root, using Astro's client-side `import.meta.env.BASE_URL` from the `base`
  configuration. The site uses `/`.

## Commands

| Command                  | Action                                          |
| :----------------------- | :---------------------------------------------- |
| `bun install`            | Install dependencies                            |
| `bun run new`            | Scaffold a new doc (frontmatter + skeleton)     |
| `bun dev`                | Dev server at `localhost:4321`                  |
| `bun run build`          | Type-check, test the corpus, build to `./dist/`, re-test the built output |
| `bun test`               | Run the doc checks without building             |
| `bun run verify:docs:links` | Opt-in external-link reachability check      |
| `bun run deploy`         | Deploy via Wrangler, then request a zone cache purge |

The identifier check needs the deployment's banned-term list. It reads
`BANNED_IDENTIFIERS`, then the file at `BANNED_IDENTIFIERS_FILE` or
`~/.config/lexicanum/banned-identifiers`. With no list the test fails.

### Deploy and cache purge

In Forgejo, `build-and-deploy` reports publication. After it succeeds, the
`purge-cloudflare-cache` job requests a hostname purge for `erfi.dev`.
To purge the entire zone as well, enable `purge_zone` when manually dispatching
Build and Deploy. The host purge still runs if the requested zone purge fails.
Either purge failure fails the purge job without changing the publication result.

For a local deploy, build first. `bun run deploy` publishes the existing
`dist/`, runs the zone purge and exits nonzero if the purge fails or
credentials are missing.

Purge script modes and environment variables:

- `bun scripts/purge-cache.ts --host` purges the `erfi.dev` hostname. It requires
  an explicit `CLOUDFLARE_ZONE_ID` and `CLOUDFLARE_API_TOKEN` (bearer token).
- `bun scripts/purge-cache.ts` purges the entire zone. It looks up the zone by
  name (`erfi.dev`) and ignores `CLOUDFLARE_ZONE_ID`. It uses
  `CLOUDFLARE_API_TOKEN` when set and nonblank; otherwise it requires both
  `CLOUDFLARE_API_KEY` and `CLOUDFLARE_EMAIL`. A rejected token request fails
  without retrying with the key and email.

The script reports acceptance only after a successful HTTP (Hypertext Transfer
Protocol) status and a Cloudflare response with `success: true` and no errors.
Check the published content at its normal URL (Uniform Resource Locator) to
confirm what the edge serves; purge acceptance alone does not confirm propagation.

## Publish to the public repository

The public `main` branch has its own history. Never push the development
`main` to it, and do not fetch the development repository into the public clone.
`scripts/public-export.ts` stages the development `HEAD` tree on a review branch
of a separate public clone, named `review/public-export` by default. It copies
the files of that one tree and does not commit or push.

Clone the public repository once, from its URL, not from a local directory.
Check that `origin` points to that public repository:

```sh
git clone https://git.example.com/owner/public-repo.git ../public-clone
```

Before each publication, with both trusted checkouts clean and idle:

```sh
git -C ../public-clone switch main
git -C ../public-clone pull --ff-only
bun scripts/public-export.ts --dest ../public-clone --denylist ~/path/to/denylist --dry-run
bun scripts/public-export.ts --dest ../public-clone --denylist ~/path/to/denylist
```

The denylist is a file outside both repositories with one term per line; lines
starting with `#` are comments. Terms are matched against every tracked path and
file, ignoring the case of ASCII (American Standard Code for Information
Interchange) letters. A missing or empty list, a match, a symlink, a submodule,
an unsafe path, a hidden index entry, an unclean checkout or a shared object
store stops the run before staging. The list checks literal strings, so review
for private context and identifying images as well.

Then inspect, sign and fast-forward by hand. Check the rendered text and
paths in `dist/` against the exclusion list as well as checking the staged
source. The source scan does not inspect what an image depicts.

```sh
cd ../public-clone
git diff --cached --stat
git diff --cached
# Build and inspect the new output before signing.
bun install --frozen-lockfile
BANNED_IDENTIFIERS_FILE=~/path/to/denylist bun run build
git commit -S
git verify-commit HEAD
git push origin HEAD:main
git switch main
git pull --ff-only
git branch -d review/public-export
```

If the remote rejects the fast-forward because `main` moved, keep the review
branch for comparison and prepare a fresh export from the new public `main`.

## Resources

- [Starlight documentation](https://starlight.astro.build/)
- [Astro documentation](https://docs.astro.build)
- [Diataxis](https://diataxis.fr/) - the guide/reference doc-type split
