import { expect, test } from "vitest";
import { readFilters, searchArgs, type Card } from "@/lib/search";
import { anon } from "./helpers";

const find = async (p: Record<string, string | string[]>) => {
  const { data, error } = await anon().rpc("search_recipes", { ...searchArgs(readFilters(p)), lim: 60 });
  if (error) throw error;
  return data as Card[];
};
const slugs = async (p: Record<string, string | string[]>) => (await find(p)).map((r) => r.slug);

test("by name, with accents, plurals, partial words and typos", async () => {
  expect((await slugs({ q: "creme brulee" }))[0]).toBe("creme-brulee");
  expect((await slugs({ q: "bánh mì" }))[0]).toBe("banh-mi");
  expect((await slugs({ q: "pancake" }))[0]).toBe("buttermilk-pancakes");
  expect((await slugs({ q: "shaksh" }))[0]).toBe("shakshuka");
  expect(await slugs({ q: "spagetti" })).toContain("carbonara");
  expect(await slugs({ q: "guacamol" })).toContain("guacamole");
});
test("by ingredient", async () => {
  expect(await slugs({ q: "chickpeas" })).toEqual(expect.arrayContaining(["chana-masala", "hummus"]));
  expect(await slugs({ q: "coconut milk" })).toEqual(expect.arrayContaining(["green-curry", "mango-sticky-rice", "laksa"]));
});
test("by cuisine, meal, diet, collection and time in plain words", async () => {
  const thai = await find({ q: "thai dinner" });
  expect(thai.length).toBeGreaterThan(1);
  expect(thai.slice(0, 2).every((r) => r.cuisine === "Thai")).toBe(true);
  const fast = await find({ q: "vegan under 30 minutes" });
  expect(fast.length).toBeGreaterThan(3);
  expect(fast.every((r) => r.dietary_tags.includes("vegan") && r.total_minutes <= 30)).toBe(true);
  expect((await find({ q: "smoothies" })).filter((r) => r.meal_types.includes("smoothie")).length).toBe(3);
  expect((await find({ q: "meal prep" })).every((r) => r.collections.includes("meal-prep"))).toBe(true);
});
test("search terms and filters combine", async () => {
  const r = await find({ q: "chicken", diet: ["high-protein", "gluten-free"], time: "60" });
  expect(r.map((x) => x.slug)).toContain("chicken-asparagus");
  expect(r.map((x) => x.slug)).not.toContain("enchiladas-suizas"); // 65 minutes
  expect(r.every((x) => ["high-protein", "gluten-free"].every((d) => x.dietary_tags.includes(d)) && x.total_minutes <= 60)).toBe(true);
  const two = await find({ cuisine: ["Thai", "Korean"], sort: "quickest" });
  expect(new Set(two.map((x) => x.cuisine))).toEqual(new Set(["Thai", "Korean"]));
  expect(two.map((x) => x.total_minutes)).toEqual(two.map((x) => x.total_minutes).toSorted((a, b) => a - b));
});
test("nothing found, and hostile input, are both harmless", async () => {
  expect(await find({ q: "xylophone quasar" })).toEqual([]);
  for (const q of ["'; drop table recipes;--", "a & | ! ( :*", "%", "the and of", "\\"]) await find({ q });
  expect((await find({})).length).toBe(60);
});
test("every filter leads somewhere", async () => {
  const { MEALS, DIETS, THEMES, CUISINES } = await import("@/lib/taxonomy");
  for (const [k, vs] of [["meal", Object.keys(MEALS)], ["diet", Object.keys(DIETS)], ["theme", Object.keys(THEMES)], ["cuisine", CUISINES]] as const)
    for (const v of vs) expect((await find({ [k]: v })).length, `${k}=${v}`).toBeGreaterThan(0);
});
