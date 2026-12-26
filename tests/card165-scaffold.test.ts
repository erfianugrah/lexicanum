import { expect, test } from "bun:test";
import { parseFrontmatter } from "@astrojs/markdown-remark";
import { parse } from "yaml";
import { renderScaffold } from "../scripts/new-doc";

const cases = [
  {
    title: "Service: \"start\" or 'stop' at C:\\new",
    description: "Task: configure \"this\" and 'that' in C:\\new # example",
  },
  { title: "true", description: "null" },
  { title: "null", description: "false" },
  { title: "Example", description: "" },
];

test.each(cases)("scaffold round trips $title / $description", ({ title, description }) => {
  const doc = renderScaffold("guide", "supabase", "migrations", title, description);
  const { frontmatter, rawFrontmatter, content } = parseFrontmatter(doc);
  const expected = {
    title,
    description: description || "TODO",
    category: "supabase",
    group: "migrations",
  };
  expect(parse(rawFrontmatter)).toMatchObject(expected);
  expect(frontmatter).toMatchObject(expected);
  expect(content).toContain("## Step 1: N");
  expect(content).toMatch(/^## File reference$/m);
});

test("reference scaffold omits group for an ungrouped category", () => {
  const doc = renderScaffold("reference", "networking", undefined, "Example", "Reference description");
  const { frontmatter, content } = parseFrontmatter(doc);
  expect(frontmatter).toMatchObject({ category: "networking" });
  expect(frontmatter).not.toHaveProperty("group");
  expect(content).toContain("## Decision guide");
});
