/**
 * The social card colours each category square from HUES in src/lib/og-card.mjs,
 * a copy of the dark palette in house-starlight.css. The copy, and the wrap in
 * the kit components, stayed at 9 after the taxonomy reached 11 categories, so
 * the last two were drawn in the colours of the first two.
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { HUES } from "../src/lib/og-card.mjs";
import { TAXONOMY } from "../src/lib/taxonomy.mjs";

const css = readFileSync("src/styles/house-starlight.css", "utf8");
const values = [...css.matchAll(/--house-hue-(\d+): (#[0-9a-f]{6});/g)].map((m) => ({ n: Number(m[1]), hex: m[2] }));
// The palette is written twice, light first, then dark.
const dark = values.slice(values.length / 2);

test("the social card uses the dark category palette of the stylesheet", () => {
  expect(dark.map((v) => v.n)).toEqual(dark.map((_, i) => i + 1));
  expect(HUES).toEqual(dark.map((v) => v.hex));
});

test("every category has its own hue on the card, in the sidebar and on its pages", () => {
  expect(HUES.length).toBeGreaterThanOrEqual(TAXONOMY.length);
  for (const file of ["Sidebar", "PageTitle"]) {
    const wrap = readFileSync(`src/components/house/${file}.astro`, "utf8").match(/% (\d+)\) \+ 1/);
    expect(Number(wrap?.[1])).toBe(HUES.length);
  }
});
