/**
 * Stage the source repository's HEAD tree on a review branch of a separate
 * public clone. Only the blobs of that tree are copied; nothing is fetched,
 * committed or pushed. Procedure: README.md, "Publish to the public mirror".
 *
 *   bun scripts/public-export.ts --dest DIR --denylist FILE [--branch NAME] [--dry-run]
 */
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

export type Entry = { mode: string; type: string; oid: string; path: string };

/** Parses `git ls-tree -r -z --full-tree <tree>`. Non-UTF-8 paths throw. */
export function parseLsTree(raw: Uint8Array): Entry[] {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(raw);
  return text
    .split("\0")
    .filter(Boolean)
    .map((record) => {
      const m = /^(\d{6}) (\w+) ([0-9a-f]{40,64})\t([\s\S]+)$/.exec(record);
      if (!m) throw new Error("unrecognised ls-tree record");
      return { mode: m[1]!, type: m[2]!, oid: m[3]!, path: m[4]! };
    });
}

/** Input for `git update-index -z --index-info`. */
export function indexInfo(entries: Entry[]): string {
  return entries.map((e) => `${e.mode} ${e.oid}\t${e.path}\0`).join("");
}

export function parseDenylist(text: string): string[] {
  const terms = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  if (terms.length === 0) throw new Error("denylist has no entries");
  return terms;
}

// ASCII-only folding: the haystack is bytes read as latin1, so the term is too.
const fold = (s: string) => s.replace(/[A-Z]+/g, (c) => c.toLowerCase());
const needle = (term: string) => fold(Buffer.from(term, "utf8").toString("latin1"));

/** 1-based number of the first denylist entry found in the bytes, or 0. */
export function deniedEntry(data: Uint8Array | string, terms: string[]): number {
  const hay = fold(Buffer.from(data).toString("latin1"));
  return terms.findIndex((t) => hay.includes(needle(t))) + 1;
}

function unsafePath(path: string): boolean {
  if (/[\x00-\x1f\x7f\\]/.test(path)) return true;
  return path.split("/").some((part) => ["", ".", "..", ".git", "git~1"].includes(part.toLowerCase()));
}

/**
 * Every problem in the tree. `read` returns a blob's bytes. Messages never
 * contain a denied value: a denied path is reported by position, not name.
 */
export function treeProblems(entries: Entry[], terms: string[], read: (e: Entry) => Uint8Array): string[] {
  if (entries.length === 0) return ["source tree is empty"];
  const problems: string[] = [];
  entries.forEach((e, i) => {
    const inPath = deniedEntry(e.path, terms);
    if (inPath) {
      problems.push(`tree entry ${i + 1}: path matches denylist entry ${inPath}`);
      return;
    }
    const name = JSON.stringify(e.path);
    if (unsafePath(e.path)) problems.push(`${name}: unsafe path`);
    else if (e.type !== "blob" || (e.mode !== "100644" && e.mode !== "100755"))
      problems.push(`${name}: mode ${e.mode} is not a regular file (symlinks and gitlinks are refused)`);
    else {
      const inBody = deniedEntry(read(e), terms);
      if (inBody) problems.push(`${name}: content matches denylist entry ${inBody}`);
    }
  });
  return problems;
}

export type CloneFacts = {
  /** All paths are realpaths. */
  commonDir: string;
  objectsDir: string;
  alternates: boolean;
  dirty: boolean;
  hiddenIndexEntries?: boolean;
};

export type DestinationFacts = CloneFacts & {
  branch: string;
  head: string;
  originMain: string;
  remotes: string[];
  hasSourceCommit: boolean;
  reviewBranchExists: boolean;
};

export function cloneProblems(source: CloneFacts, dest: DestinationFacts): string[] {
  const rules: [boolean, string][] = [
    [source.dirty, "source has uncommitted or untracked changes"],
    [dest.dirty, "destination has uncommitted or untracked changes"],
    [!!source.hiddenIndexEntries || !!dest.hiddenIndexEntries, "a repository has assume-unchanged or skip-worktree index entries"],
    [source.commonDir === dest.commonDir, "source and destination are the same repository"],
    [source.objectsDir === dest.objectsDir, "source and destination share an object store"],
    [source.alternates || dest.alternates, "a repository borrows objects through alternates"],
    [dest.hasSourceCommit, "destination contains the source commit, so it holds source history"],
    [dest.remotes.join() !== "origin", "destination must have exactly one remote, named origin"],
    [dest.branch !== "main", "destination must be on main"],
    [!dest.originMain || dest.head !== dest.originMain, "destination main is not at origin/main"],
    [dest.reviewBranchExists, "review branch already exists in destination"],
  ];
  return rules.filter(([failed]) => failed).map(([, message]) => message);
}

// Inherited GIT_DIR, GIT_INDEX_FILE and friends would redirect either repository.
const ENV: Record<string, string | undefined> = {
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_"))),
  GIT_NO_REPLACE_OBJECTS: "1",
  GIT_NO_LAZY_FETCH: "1",
};

type GitOptions = { input?: string | Uint8Array; index?: string };

function run(repo: string, args: string[], options: GitOptions = {}) {
  return Bun.spawnSync(["git", "-C", repo, "-c", "core.fsmonitor=false", ...args], {
    env: options.index ? { ...ENV, GIT_INDEX_FILE: options.index } : ENV,
    stdin: options.input === undefined ? "ignore" : Buffer.from(options.input),
  });
}

function bytes(repo: string, args: string[], options?: GitOptions): Buffer {
  const result = run(repo, args, options);
  if (result.exitCode !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr.toString().trim()}`);
  return result.stdout;
}

const git = (repo: string, args: string[], options?: GitOptions) => bytes(repo, args, options).toString().trim();

function cloneFacts(repo: string): CloneFacts {
  const dir = (flag: string[]) => realpathSync(resolve(repo, git(repo, ["rev-parse", ...flag])));
  const objectsDir = dir(["--git-path", "objects"]);
  return {
    commonDir: dir(["--git-common-dir"]),
    objectsDir,
    alternates: ["alternates", "http-alternates"].some((f) => existsSync(join(objectsDir, "info", f))),
    dirty: git(repo, ["status", "--porcelain", "--untracked-files=all"]) !== "",
    hiddenIndexEntries: bytes(repo, ["ls-files", "-v", "-z"]).toString().split("\0").some((entry) => /^[a-zS] /.test(entry)),
  };
}

function within(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function main() {
  const { values } = parseArgs({
    options: {
      source: { type: "string", default: "." },
      dest: { type: "string" },
      denylist: { type: "string" },
      branch: { type: "string", default: "review/public-export" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  if (!values.dest || !values.denylist) throw new Error("--dest and --denylist are required");

  const source = realpathSync(git(values.source, ["rev-parse", "--show-toplevel"]));
  const dest = realpathSync(git(values.dest, ["rev-parse", "--show-toplevel"]));
  const denylist = realpathSync(values.denylist);
  if (within(source, denylist) || within(dest, denylist)) throw new Error("denylist must be outside both repositories");
  const terms = parseDenylist(readFileSync(denylist, "utf8"));

  const ref = `refs/heads/${values.branch}`;
  git(dest, ["check-ref-format", ref]);
  const commit = git(source, ["rev-parse", "--verify", "HEAD^{commit}"]);
  const tree = git(source, ["rev-parse", "--verify", `${commit}^{tree}`]);
  const optional = (args: string[]) => {
    const result = run(dest, args);
    return result.exitCode === 0 ? result.stdout.toString().trim() : "";
  };
  const problems = cloneProblems(cloneFacts(source), {
    ...cloneFacts(dest),
    branch: optional(["symbolic-ref", "--short", "HEAD"]),
    head: optional(["rev-parse", "--verify", "HEAD"]),
    originMain: optional(["rev-parse", "--verify", "refs/remotes/origin/main"]),
    remotes: git(dest, ["remote"]).split("\n").filter(Boolean),
    hasSourceCommit: run(dest, ["cat-file", "-e", commit]).exitCode === 0,
    reviewBranchExists: run(dest, ["show-ref", "--verify", "--quiet", ref]).exitCode === 0,
  });
  if (problems.length) throw new Error(problems.join("\n"));

  const blobs = new Map<string, Buffer>();
  const read = (e: Entry) => {
    const data = blobs.get(e.oid) ?? bytes(source, ["cat-file", "blob", e.oid]);
    blobs.set(e.oid, data);
    return data;
  };
  const entries = parseLsTree(bytes(source, ["ls-tree", "-r", "-z", "--full-tree", tree]));
  const refused = treeProblems(entries, terms, read);
  if (refused.length) throw new Error(refused.join("\n"));
  if (git(dest, ["rev-parse", "HEAD^{tree}"]) === tree) {
    console.log("nothing to publish: destination main already has this tree");
    return;
  }
  if (values["dry-run"]) {
    console.log(`dry run passed: ${entries.length} files, tree ${tree}`);
    return;
  }

  for (const e of entries) {
    const written = git(dest, ["hash-object", "-w", "--no-filters", "--stdin"], { input: read(e) });
    if (written !== e.oid) throw new Error("copied blob has a different object id");
  }
  const scratch = mkdtempSync(join(tmpdir(), "public-export-"));
  try {
    const index = join(scratch, "index");
    git(dest, ["update-index", "-z", "--index-info"], { index, input: indexInfo(entries) });
    if (git(dest, ["write-tree"], { index }) !== tree) throw new Error("rebuilt tree differs from the source tree");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  git(dest, ["read-tree", "--dry-run", "-m", "-u", "HEAD", tree]);
  git(dest, ["switch", "--quiet", "-c", values.branch]);
  git(dest, ["read-tree", "-m", "-u", "HEAD", tree]);
  if (git(dest, ["write-tree"]) !== tree) throw new Error("staged tree differs from the source tree");
  console.log(`staged tree ${tree} on ${values.branch}; review, sign and push by hand (README.md)`);
}

if (import.meta.main) {
  try {
    main();
  } catch (error) {
    console.error(`public export refused:\n${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
