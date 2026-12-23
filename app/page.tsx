import Image from "next/image";
import Link from "next/link";
import { CardGrid, RecipeCard } from "@/components/recipe-card";
import { SearchBar } from "@/components/search-bar";
import { toQuery, type Card } from "@/lib/search";
import { supabaseServer } from "@/lib/supabase/server";
import { DIETS, MEALS, THEMES, label } from "@/lib/taxonomy";
import { getViewer } from "@/lib/viewer";

const HERO = ["shakshuka", "jerk-chicken", "salmon-teriyaki", "margherita-pizza", "green-curry", "pavlova"];

export default async function Home() {
  const db = await supabaseServer();
  const [viewer, { data, error }] = await Promise.all([
    getViewer(),
    db.from("recipes").select("slug,title,description,cuisine,meal_types,dietary_tags,collections,difficulty,total_minutes,servings,image_url,image_alt,is_free")
      .eq("is_published", true).order("created_at", { ascending: false }).order("title").limit(1000),
  ]);
  if (error) throw new Error("Could not load recipes");
  const all = data as Card[];
  const isMember = Boolean(viewer?.isMember);
  const bySlug = new Map(all.map((r) => [r.slug, r]));
  const hero = [...HERO.map((s) => bySlug.get(s)).filter((r): r is Card => !!r), ...all].filter((r, i, a) => a.indexOf(r) === i).slice(0, 6);
  const cuisines = Map.groupBy(all, (r) => r.cuisine).entries().toArray().sort((a, b) => Number(a[0] === "International") - Number(b[0] === "International") || b[1].length - a[1].length || a[0].localeCompare(b[0]));

  // Give every collection its own photo instead of repeating the same dish.
  const used = new Set<string>();
  const themes = Object.keys(THEMES).flatMap((key) => {
    const list = all.filter((r) => r.collections.includes(key));
    const pick = list.find((r) => !used.has(r.slug)) ?? list[0];
    if (!pick) return [];
    used.add(pick.slug);
    return [{ key, count: list.length, pick }];
  });

  return (
    <>
      <section className="bg-ink text-white">
        <div className="grid lg:grid-cols-[1.05fr_1fr]">
          <div className="flex flex-col justify-center px-5 py-14 sm:px-8 lg:py-24 lg:pr-14 lg:pl-[max(2rem,calc((100vw-1280px)/2+2rem))]">
            <h1 className="text-[clamp(2.75rem,6vw,4.75rem)] font-extrabold">Dinner, from everywhere.</h1>
            <p className="mt-5 max-w-[46ch] text-lg text-[#e6d9e4]">
              {all.length} recipes from {cuisines.length} kitchens, from Kumasi to Kyoto. Search by what you have, how you eat, or how long you&rsquo;ve got.
            </p>
            <div className="mt-8 max-w-xl"><SearchBar big /></div>
            <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[#e6d9e4]">
              {["vegan under 30 minutes", "high-protein dinner", "coconut milk"].map((q) => (
                <Link key={q} className="py-1 underline decoration-gold underline-offset-4 hover:text-white" href={toQuery({ q })}>{q}</Link>
              ))}
            </p>
          </div>
          <div className="grid grid-cols-3 lg:grid-cols-2">
            {hero.map((r) => (
              <Link key={r.slug} href={`/recipes/${r.slug}`} className="group relative aspect-square overflow-hidden lg:aspect-[4/3]">
                <Image src={r.image_url} alt={r.title} fill preload sizes="(min-width:1024px) 25vw, 34vw" className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {!isMember && (
        <section className="wrap pt-20">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-4xl">Cook these free</h2>
              <p className="mt-2 text-ink-soft">The full recipe, no account needed.</p>
            </div>
            <Link className="link" href={toQuery({ free: true })}>See every free recipe</Link>
          </div>
          <CardGrid>{all.filter((r) => r.is_free).slice(0, 8).map((r) => <RecipeCard key={r.slug} r={r} isMember={isMember} />)}</CardGrid>
        </section>
      )}

      <section id="cuisines" className="wrap scroll-mt-6 pt-20">
        <h2 className="mb-8 text-4xl">Pick a kitchen</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {cuisines.map(([name, list]) => (
            <li key={name}>
              <Link href={toQuery({ cuisine: [name] })} className="group relative block aspect-[5/4] overflow-hidden rounded-sm bg-ink">
                <Image src={(list.find((r) => r.is_free && !hero.includes(r)) ?? list.find((r) => !hero.includes(r)) ?? list[0]).image_url} alt="" fill sizes="(min-width:1024px) 240px, 45vw" className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none" />
                <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-ink via-ink/80 to-transparent px-3 pt-12 pb-2.5 text-white">
                  <span className="font-display text-lg font-bold">{name}</span>
                  <span className="ml-2 text-[15px] tabular-nums text-[#e6d9e4]">{list.length}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section id="collections" className="mt-20 scroll-mt-6 bg-mist py-16">
        <div className="wrap">
          <h2 className="text-4xl">What does the day need?</h2>
          <ul className="mt-8 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {themes.map(({ key, count, pick }) => (
              <li key={key} className="border-b border-line">
                <Link href={toQuery({ theme: [key] })} className="group flex items-center gap-4 py-3">
                  <Image src={pick.image_url} alt="" width={160} height={120} className="h-[60px] w-20 rounded-sm object-cover" />
                  <span className="font-display text-xl font-semibold group-hover:underline decoration-gold decoration-2 underline-offset-4">{label(key)}</span>
                  <span className="ml-auto tabular-nums text-ink-soft">{count}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-12 grid gap-10 md:grid-cols-2">
            {[["By meal", MEALS, "meal"], ["By diet", DIETS, "diet"]].map(([title, tags, param]) => (
              <div key={title as string}>
                <h3 className="mb-4 text-xl">{title as string}</h3>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(tags).map(([k, v]) => <Link key={k} className="pill" href={toQuery({ [param as string]: [k] })}>{v}</Link>)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {!isMember && (
        <section className="wrap grid items-center gap-10 pt-20 lg:grid-cols-2">
          <div className="relative aspect-[4/3] overflow-hidden rounded-sm">
            <Image src="/recipes/burrito-bowl.webp" alt="A burrito bowl with rice, black beans, tomatoes and cheese" fill sizes="(min-width:1024px) 600px, 92vw" className="object-cover" />
          </div>
          <div>
            <h2 className="text-4xl">The other {all.filter((r) => !r.is_free).length} recipes are for members</h2>
            <p className="mt-4 max-w-[55ch] text-lg">Membership opens every ingredient list and method, plus everything we add. It renews monthly through Gumroad, and you can cancel whenever you like.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link className="btn-gold" href="/membership">See membership</Link>
              <Link className="btn-line" href="/activate">I have a code</Link>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
