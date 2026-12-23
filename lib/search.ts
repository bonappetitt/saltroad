import { CUISINES, DIETS, MEALS, THEMES, TIMES } from "@/lib/taxonomy";

export type Filters = {
  q: string; cuisine: string[]; meal: string[]; diet: string[]; theme: string[];
  time: number | null; free: boolean; sort: "relevance" | "quickest" | "newest"; page: number;
};
export type Card = {
  slug: string; title: string; description: string; cuisine: string; meal_types: string[]; dietary_tags: string[];
  collections: string[]; difficulty: string; total_minutes: number; servings: number; image_url: string;
  image_alt: string; is_free: boolean;
};
export const PAGE_SIZE = 24;

type Params = Record<string, string | string[] | undefined>;

/** Unknown values are dropped, so a hand-edited URL cannot cause anything surprising. */
export function readFilters(p: Params): Filters {
  const many = (key: string, allowed: readonly string[]) => [...new Set([p[key] ?? []].flat())].filter((v) => allowed.includes(v));
  const one = (key: string) => [p[key] ?? ""].flat()[0] ?? "";
  const time = Number(one("time"));
  const sort = one("sort");
  return {
    q: one("q").slice(0, 120).trim(),
    cuisine: many("cuisine", CUISINES), meal: many("meal", Object.keys(MEALS)),
    diet: many("diet", Object.keys(DIETS)), theme: many("theme", Object.keys(THEMES)),
    time: (TIMES as readonly number[]).includes(time) ? time : null,
    free: one("free") === "1",
    sort: sort === "quickest" || sort === "newest" ? sort : "relevance",
    page: Math.min(Math.max(1, Math.floor(Number(one("page"))) || 1), 500),
  };
}

export function toQuery(f: Partial<Filters>): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  for (const k of ["cuisine", "meal", "diet", "theme"] as const) f[k]?.forEach((v) => p.append(k, v));
  if (f.time) p.set("time", String(f.time));
  if (f.free) p.set("free", "1");
  if (f.sort && f.sort !== "relevance") p.set("sort", f.sort);
  if (f.page && f.page > 1) p.set("page", String(f.page));
  const s = p.toString();
  return s ? `/recipes?${s}` : "/recipes";
}

/** Pulls the parts with a precise meaning out of free text: "vegan noodles under 30 minutes". */
export function understand(q: string): { text: string; maxMinutes: number | null; diets: string[] } {
  let text = ` ${q.toLowerCase()} `, maxMinutes: number | null = null;
  const diets: string[] = [];
  text = text.replace(
    /(?:\b(?:under|within|in|below|max|maximum|up to|less than)\s+|<\s*)?\b(\d{1,3})[\s-]*(minutes?|mins?|hours?|hrs?)\b(?:\s+or\s+(?:less|under))?/g,
    (_, n, unit) => {
      const m = Number(n) * (unit.startsWith("h") ? 60 : 1);
      maxMinutes = maxMinutes === null ? m : Math.min(maxMinutes, m);
      return " ";
    });
  const phrases: [RegExp, string][] = [
    [/\b(?:dairy|lactose)[\s-]free\b|\b(?:no|without) dairy\b/g, "dairy-free"],
    [/\bgluten[\s-]free\b|\b(?:no|without) gluten\b/g, "gluten-free"],
    [/\bhigh[\s-]protein\b/g, "high-protein"], [/\blow(?:er)?[\s-]fat\b/g, "lower-fat"],
    [/\bvegan\b/g, "vegan"], [/\bvegetarian\b|\bmeat[\s-]?less\b/g, "vegetarian"], [/\bpescatarian\b/g, "pescatarian"],
  ];
  for (const [re, tag] of phrases) if (re.test(text)) { diets.push(tag); text = text.replace(re, " "); }
  // Words people add that say nothing about the dish. "Meal" stays when it is part of "meal prep".
  text = text.replace(/\b(?:recipes?|dish(?:es)?|foods?|ideas?|cuisine|cooking|meals?(?![\s-]prep))\b/g, " ");
  return { text: text.replace(/\s+/g, " ").trim(), maxMinutes, diets };
}

export function searchArgs(f: Filters) {
  const u = understand(f.q);
  const limits = [f.time, u.maxMinutes].filter((n): n is number => n !== null);
  return {
    q: u.text, cuisines: f.cuisine, meals: f.meal, diets: [...new Set([...f.diet, ...u.diets])], themes: f.theme,
    max_minutes: limits.length ? Math.min(...limits) : null, free_only: f.free, sort: f.sort,
    lim: PAGE_SIZE, off: (f.page - 1) * PAGE_SIZE,
  };
}
