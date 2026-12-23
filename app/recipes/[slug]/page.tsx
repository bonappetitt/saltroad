import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { duration } from "@/lib/format";
import { toQuery } from "@/lib/search";
import { supabaseServer } from "@/lib/supabase/server";
import { label } from "@/lib/taxonomy";
import { getViewer } from "@/lib/viewer";

type Details = {
  ingredients: { amount: string; item: string }[]; steps: string[]; notes: string;
  nutrition: Record<string, number> | null; nutrition_source: string | null;
};
const NUTRIENTS: [string, string, string][] = [["calories", "Energy", " kcal"], ["protein_g", "Protein", " g"], ["carbs_g", "Carbohydrate", " g"], ["fat_g", "Fat", " g"], ["fibre_g", "Fibre", " g"]];

const load = cache(async (slug: string) => {
  const db = await supabaseServer();
  const { data: r } = await db.from("recipes").select("*").eq("slug", slug).maybeSingle();
  if (!r) return null;
  // Comes back empty unless the database agrees this visitor may read it.
  const { data: d } = await db.from("recipe_details").select("ingredients, steps, notes, nutrition, nutrition_source").eq("recipe_id", r.id).maybeSingle();
  return { r, d: d as Details | null };
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const found = await load((await params).slug);
  if (!found) return {};
  const { r } = found;
  return { title: r.title, description: r.description, openGraph: { title: r.title, description: r.description, images: [r.image_url] } };
}

export default async function RecipePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [found, viewer] = await Promise.all([load(slug), getViewer()]);
  if (!found) notFound();
  const { r, d } = found;
  const facts = [["Prep", duration(r.prep_minutes)], ["Cook", r.cook_minutes ? duration(r.cook_minutes) : "None"],
    ...(r.rest_minutes ? [["Rest or chill", duration(r.rest_minutes)]] : []), ["Serves", String(r.servings)], ["Level", r.difficulty[0].toUpperCase() + r.difficulty.slice(1)]];

  return (
    <article>
      {r.is_free && d && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context": "https://schema.org", "@type": "Recipe", name: r.title, description: r.description, image: r.image_url, recipeCuisine: r.cuisine,
          prepTime: `PT${r.prep_minutes}M`, cookTime: `PT${r.cook_minutes}M`, totalTime: `PT${r.total_minutes}M`, recipeYield: `${r.servings} servings`,
          recipeIngredient: d.ingredients.map((i) => `${i.amount} ${i.item}`), recipeInstructions: d.steps.map((text) => ({ "@type": "HowToStep", text })),
        }).replace(/</g, "\\u003c") }} />
      )}
      <header className="bg-mist">
        <div className="wrap grid gap-8 py-8 lg:grid-cols-2 lg:items-center lg:gap-14 lg:py-12">
          <div className="lg:order-2">
            <div className="relative aspect-[4/3] overflow-hidden rounded-sm">
              <Image src={r.image_url} alt={r.image_alt || r.title} fill preload sizes="(min-width:1024px) 600px, 92vw" className="object-cover" />
            </div>
            {r.photo_credit && (
              <p className="mt-2 text-sm text-ink-soft">Photo: <a className="underline" href={r.photo_credit_url} rel="noopener nofollow">{r.photo_credit}</a>{r.photo_license === "CC BY 2.0" ? <>, <a className="underline" href="https://creativecommons.org/licenses/by/2.0/" rel="noopener nofollow license">CC BY 2.0</a>, resized</> : r.photo_license && `, ${r.photo_license}`}</p>
            )}
          </div>
          <div>
            <p><Link className="link" href={toQuery({ cuisine: [r.cuisine] })}>{r.cuisine}</Link>{r.region && <span className="text-ink-soft">, {r.region}</span>}</p>
            <h1 className="mt-3 text-[clamp(2.25rem,4.5vw,3.6rem)] font-extrabold">{r.title}</h1>
            <p className="mt-4 max-w-[55ch] text-lg">{r.description}</p>
            <dl className="mt-7 flex flex-wrap gap-x-8 gap-y-4">
              {facts.map(([k, v]) => <div key={k}><dt className="text-[15px] text-ink-soft">{k}</dt><dd className="font-display text-xl font-semibold tabular-nums">{v}</dd></div>)}
            </dl>
            <ul className="mt-6 flex flex-wrap gap-2">
              {r.dietary_tags.map((t: string) => <li key={t}><Link className="pill" href={toQuery({ diet: [t] })}>{label(t)}</Link></li>)}
              {r.collections.map((t: string) => <li key={t}><Link className="pill" href={toQuery({ theme: [t] })}>{label(t)}</Link></li>)}
            </ul>
          </div>
        </div>
      </header>

      {d ? (
        <div className="wrap grid gap-12 pt-12 lg:grid-cols-[360px_1fr] lg:gap-20">
          <section aria-labelledby="ing">
            <h2 id="ing" className="text-3xl">Ingredients</h2>
            <p className="mt-1 text-ink-soft">For {r.servings} {r.servings === 1 ? "serving" : "servings"}</p>
            <ul className="mt-4">
              {d.ingredients.map((i, n) => (
                <li key={n} className="grid grid-cols-[6.5rem_1fr] gap-3 border-b border-line py-2.5"><span className="font-semibold tabular-nums">{i.amount}</span><span>{i.item}</span></li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="method">
            <h2 id="method" className="text-3xl">Method</h2>
            <ol className="mt-5 space-y-7">
              {d.steps.map((s, n) => (
                <li key={n} className="grid grid-cols-[2.75rem_1fr] gap-3"><span aria-hidden className="font-display text-3xl leading-none font-bold text-gold-deep">{n + 1}</span><p className="max-w-[62ch] text-lg">{s}</p></li>
              ))}
            </ol>
            {d.notes && <div className="mt-10 max-w-[68ch] bg-mist p-5"><h3 className="text-xl">Good to know</h3><p className="mt-2 whitespace-pre-line">{d.notes}</p></div>}
            <div className="mt-10 max-w-[68ch]">
              <h3 className="text-xl">Nutrition per serving</h3>
              {d.nutrition ? (
                <>
                  <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-3">{NUTRIENTS.filter(([k]) => d.nutrition![k] != null).map(([k, name, unit]) => <div key={k}><dt className="text-[15px] text-ink-soft">{name}</dt><dd className="font-display text-xl font-semibold tabular-nums">{d.nutrition![k]}{unit}</dd></div>)}</dl>
                  <p className="mt-3 text-[15px] text-ink-soft">Source: {d.nutrition_source}</p>
                </>
              ) : <p className="mt-2 text-ink-soft">Not published for this recipe. We only show figures that have been verified against a named source.</p>}
            </div>
          </section>
        </div>
      ) : (
        <section className="wrap pt-14">
          <div className="max-w-2xl">
            <h2 className="text-3xl">This one is for members</h2>
            <p className="mt-3 text-lg">Join to see the full ingredient list and step-by-step method for {r.title}, along with every other recipe.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link className="btn-gold" href="/membership">See membership</Link>
              {viewer ? <Link className="btn-line" href="/activate">Enter a code</Link> : <Link className="btn-line" href={`/login?next=/recipes/${r.slug}`}>Log in</Link>}
            </div>
            <p className="mt-6"><Link className="link" href={toQuery({ free: true })}>Or cook something free tonight</Link></p>
          </div>
        </section>
      )}
    </article>
  );
}
