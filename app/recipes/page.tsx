import type { Metadata } from "next";
import Link from "next/link";
import { FilterPanel } from "@/components/filters";
import { RecipeCard } from "@/components/recipe-card";
import { SearchBar } from "@/components/search-bar";
import { duration } from "@/lib/format";
import { PAGE_SIZE, readFilters, searchArgs, toQuery, understand, type Card } from "@/lib/search";
import { supabaseServer } from "@/lib/supabase/server";
import { label } from "@/lib/taxonomy";
import { getViewer } from "@/lib/viewer";

export const metadata: Metadata = { title: "Recipes" };

export default async function Recipes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const f = readFilters(await searchParams);
  const db = await supabaseServer();
  const [viewer, { data, error }] = await Promise.all([getViewer(), db.rpc("search_recipes", searchArgs(f))]);
  if (error) throw new Error("Search failed");
  const cards = data as (Card & { total_count: number })[];
  const total = cards[0]?.total_count ?? 0, pages = Math.ceil(total / PAGE_SIZE);
  const { maxMinutes, diets } = understand(f.q);

  const chips = [
    ...(["cuisine", "meal", "diet", "theme"] as const).flatMap((k) => f[k].map((v) => ({ text: label(v), href: toQuery({ ...f, page: 1, [k]: f[k].filter((x) => x !== v) }) }))),
    ...(f.time ? [{ text: `Within ${duration(f.time)}`, href: toQuery({ ...f, page: 1, time: null }) }] : []),
    ...(f.free ? [{ text: "Free only", href: toQuery({ ...f, page: 1, free: false }) }] : []),
  ];
  const single = !f.q && chips.length === 1 && (f.cuisine[0] ?? (f.meal[0] || f.diet[0] || f.theme[0]));
  const heading = f.q ? `Results for “${f.q}”` : single ? `${label(single)}${f.cuisine.length || f.diet.length ? " recipes" : ""}` : "All recipes";
  const read = [...diets.map((d) => label(d).toLowerCase()), ...(maxMinutes ? [`ready within ${duration(maxMinutes)}`] : [])];

  return (
    <div className="wrap pt-8">
      <SearchBar q={f.q} key={f.q} big />
      <div className="mt-8 grid gap-10 lg:grid-cols-[240px_1fr]">
        <aside>
          <details className="lg:hidden rounded-sm border border-ink px-4 py-2.5 [&[open]>summary]:mb-4">
            <summary className="font-semibold">Filters{chips.length ? ` (${chips.length} on)` : ""}</summary>
            <FilterPanel f={f} key={toQuery(f)} />
          </details>
          <div className="hidden lg:block"><FilterPanel f={f} key={toQuery(f)} /></div>
        </aside>
        <section aria-labelledby="results">
          <h1 id="results" className="text-4xl">{heading}</h1>
          <p className="mt-2 text-ink-soft" role="status">
            {total} {total === 1 ? "recipe" : "recipes"}{read.length > 0 && `, showing only ${read.join(" and ")}`}
          </p>
          {chips.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-2">
              {chips.map((c) => <li key={c.text}><Link href={c.href} scroll={false} className="pill border-ink bg-mist" aria-label={`Remove filter: ${c.text}`}>{c.text}<span aria-hidden className="ml-2 text-lg leading-none">×</span></Link></li>)}
              {chips.length > 1 && <li><Link href={toQuery({ q: f.q })} className="pill border-transparent underline">Clear all</Link></li>}
            </ul>
          )}
          {total === 0 ? (
            <div className="mt-10 max-w-lg">
              <p className="text-lg">Nothing matches all of that together. Try removing a filter, or searching for a single ingredient.</p>
              <Link className="btn mt-6" href="/recipes">Show all recipes</Link>
            </div>
          ) : (
            <div className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
              {cards.map((r, i) => <RecipeCard key={r.slug} r={r} isMember={Boolean(viewer?.isMember)} priority={i < 3} />)}
            </div>
          )}
          {pages > 1 && (
            <nav aria-label="Pages" className="mt-14 flex items-center justify-between border-t border-line pt-6">
              {f.page > 1 ? <Link className="btn-line" href={toQuery({ ...f, page: f.page - 1 })}>Previous</Link> : <span />}
              <span className="tabular-nums text-ink-soft">Page {f.page} of {pages}</span>
              {f.page < pages ? <Link className="btn-line" href={toQuery({ ...f, page: f.page + 1 })}>Next</Link> : <span />}
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
