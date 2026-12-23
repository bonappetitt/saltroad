"use client";
import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { duration } from "@/lib/format";
import type { Filters } from "@/lib/search";
import { CUISINES, DIETS, MEALS, THEMES, TIMES } from "@/lib/taxonomy";

/** A plain GET form, so it still works before JavaScript loads. With it, each change applies at once. */
export function FilterPanel({ f }: { f: Filters }) {
  const form = useRef<HTMLFormElement>(null), router = useRouter();
  const [pending, start] = useTransition();
  const apply = () => {
    const p = new URLSearchParams();
    new FormData(form.current!).forEach((v, k) => { if (v) p.append(k, String(v)); });
    start(() => router.push(`/recipes?${p}`, { scroll: false }));
  };
  const group = (title: string, name: "meal" | "diet" | "theme" | "cuisine", options: [string, string][], open: boolean) => (
    <details open={open || f[name].length > 0} className="border-t border-line py-3">
      <summary className="font-display text-lg font-semibold">{title}</summary>
      <div className="mt-2">
        {options.map(([value, text]) => (
          <label key={value} className="flex min-h-9 items-center gap-2.5">
            <input type="checkbox" name={name} value={value} defaultChecked={f[name].includes(value)} className="size-[18px] accent-ink" />{text}
          </label>
        ))}
      </div>
    </details>
  );
  return (
    <form ref={form} action="/recipes" onChange={apply} aria-label="Filter recipes" className={pending ? "opacity-60 transition-opacity" : ""}>
      <input type="hidden" name="q" value={f.q} />
      <div className="grid grid-cols-2 gap-3 pb-4 lg:grid-cols-1">
        <label><span className="label">Ready within</span>
          <select name="time" defaultValue={f.time ?? ""} className="field">
            <option value="">Any time</option>{TIMES.map((t) => <option key={t} value={t}>{duration(t)}</option>)}
          </select></label>
        <label><span className="label">Sort by</span>
          <select name="sort" defaultValue={f.sort === "relevance" ? "" : f.sort} className="field">
            <option value="">Best match</option><option value="quickest">Quickest</option><option value="newest">Newest</option>
          </select></label>
        <label className="flex min-h-9 items-center gap-2.5"><input type="checkbox" name="free" value="1" defaultChecked={f.free} className="size-[18px] accent-ink" />Free recipes only</label>
      </div>
      {group("Meal", "meal", Object.entries(MEALS), true)}
      {group("Diet", "diet", Object.entries(DIETS), true)}
      {group("Cuisine", "cuisine", CUISINES.map((c) => [c, c]), false)}
      {group("Occasion", "theme", Object.entries(THEMES), false)}
      <noscript><button className="btn mt-4">Apply filters</button></noscript>
    </form>
  );
}
