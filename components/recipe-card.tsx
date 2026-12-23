import Image from "next/image";
import Link from "next/link";
import { duration } from "@/lib/format";
import type { Card } from "@/lib/search";
import { DIETS } from "@/lib/taxonomy";

// Only labels that add information: a vegan dish does not also need "vegetarian".
function headlineDiet(tags: string[]) {
  const key = (["vegan", "vegetarian", "high-protein", "gluten-free", "dairy-free"] as const).find((t) => tags.includes(t));
  return key && DIETS[key];
}

export function RecipeCard({ r, isMember, priority = false }: { r: Card; isMember: boolean; priority?: boolean }) {
  const diet = headlineDiet(r.dietary_tags);
  return (
    <article className="group relative">
      <div className="relative aspect-[4/3] overflow-hidden rounded-sm bg-mist">
        <Image src={r.image_url} alt={r.image_alt || r.title} fill preload={priority} sizes="(min-width:1024px) 300px, (min-width:640px) 45vw, 92vw"
          className="object-cover transition-transform duration-500 group-hover:scale-[1.04] motion-reduce:transform-none" />
        {!isMember && (
          <span className={`absolute bottom-0 left-0 px-2.5 py-1 text-sm font-semibold ${r.is_free ? "bg-gold text-ink" : "bg-ink text-white"}`}>
            {r.is_free ? "Free" : "Members"}
          </span>
        )}
      </div>
      <h3 className="mt-3 text-[1.2rem] leading-snug">
        <Link href={`/recipes/${r.slug}`} className="after:absolute after:inset-0 group-hover:underline decoration-gold decoration-2 underline-offset-4">{r.title}</Link>
      </h3>
      <p className="mt-1 text-[15px] text-ink-soft">{[r.cuisine, duration(r.total_minutes), diet].filter(Boolean).join(", ")}</p>
    </article>
  );
}
export const CardGrid = ({ children }: { children: React.ReactNode }) => (
  <div className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
);
