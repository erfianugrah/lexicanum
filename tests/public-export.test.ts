import { describe, expect, test } from "bun:test";
import {
  cloneProblems,
  deniedEntry,
  indexInfo,
  parseDenylist,
  parseLsTree,
  treeProblems,
  type CloneFacts,
  type DestinationFacts,
  type Entry,
} from "../scripts/public-export";

// Captured from this repository with `git ls-tree -r -z --full-tree HEAD`.
const captured = [
  "100644 blob fef2cf401949a98d5752a012399221f1cd67b124\tREADME.md",
  "100755 blob d769f3092d4b51036bce482067786c5ea76615f5\tscripts/set-lab-pin.sh",
];
const oid = "a".repeat(40);
const file = (path: string, mode = "100644", type = "blob"): Entry => ({ mode, type, oid, path });
const body = (text: string) => () => Buffer.from(text);

describe("card210 public export", () => {
  test("card210 parses real ls-tree output and round-trips to index-info", () => {
    const entries = parseLsTree(Buffer.from(captured.join("\0") + "\0"));
    expect(entries.map((e) => [e.mode, e.path])).toEqual([
      ["100644", "README.md"],
      ["100755", "scripts/set-lab-pin.sh"],
    ]);
    expect(indexInfo(entries.slice(0, 1))).toBe(`100644 ${entries[0]!.oid}\tREADME.md\0`);
    expect(treeProblems(entries, ["absent"], body("ok"))).toEqual([]);
    expect(() => parseLsTree(Buffer.from("junk\0"))).toThrow();
  });

  test("card210 refuses symlinks, gitlinks and an empty tree", () => {
    const problems = treeProblems(
      [file("link", "120000"), file("sub", "160000", "commit")],
      ["absent"],
      body("ok"),
    );
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('"link"');
    expect(problems[1]).toContain('"sub"');
    expect(treeProblems([], ["x"], body(""))).not.toEqual([]);
  });

  test.each(["../a", "/a", "a//b", "a/./b", ".git/config", "a/.GIT/x", "a\\b", "a\nb"])(
    "card210 refuses unsafe path %j",
    (path) => {
      expect(treeProblems([file(path)], ["absent"], body("ok"))[0]).toContain("unsafe path");
    },
  );

  test("card210 refuses denied names in paths and contents without printing them", () => {
    const terms = ["Secret-Name"];
    const inPath = treeProblems([file("docs/secret-name.md")], terms, body("ok"));
    const inBody = treeProblems([file("gen/bindings.d.ts")], terms, body("\0x SECRET-NAME y"));
    expect(inPath).toEqual(["tree entry 1: path matches denylist entry 1"]);
    expect(inBody).toEqual(['"gen/bindings.d.ts": content matches denylist entry 1']);
    expect(deniedEntry("na\u00efve text", ["absent", "na\u00efve"])).toBe(2);
  });

  test("card210 requires a non-empty denylist", () => {
    expect(() => parseDenylist("# comment\n\n")).toThrow();
    expect(parseDenylist(" one \n# two\n")).toEqual(["one"]);
  });

  const source: CloneFacts = { commonDir: "/s/.git", objectsDir: "/s/.git/objects", alternates: false, dirty: false };
  const dest: DestinationFacts = {
    commonDir: "/d/.git",
    objectsDir: "/d/.git/objects",
    alternates: false,
    dirty: false,
    branch: "main",
    head: "1",
    originMain: "1",
    remotes: ["origin"],
    hasSourceCommit: false,
    reviewBranchExists: false,
  };

  test("card210 accepts a clean, separate destination", () => {
    expect(cloneProblems(source, dest)).toEqual([]);
  });

  test.each<Partial<DestinationFacts>>([
    { dirty: true },
    { hiddenIndexEntries: true },
    { commonDir: source.commonDir },
    { objectsDir: source.objectsDir },
    { alternates: true },
    { hasSourceCommit: true },
    { remotes: ["origin", "private"] },
    { branch: "topic" },
    { originMain: "2" },
    { originMain: "" },
    { reviewBranchExists: true },
  ])("card210 refuses destination %j", (change) => {
    expect(cloneProblems(source, { ...dest, ...change })).toHaveLength(1);
  });

  test("card210 refuses a dirty source", () => {
    expect(cloneProblems({ ...source, dirty: true }, dest)).toHaveLength(1);
  });
});
