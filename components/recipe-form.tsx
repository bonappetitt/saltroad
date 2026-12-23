"use client";
import { useState, useTransition } from "react";
import { saveRecipe, type AdminState } from "@/app/admin/actions";
import { CUISINES, DIETS, MEALS, THEMES } from "@/lib/taxonomy";

export type RecipeValues = Record<string, unknown> & { id: string };
const slugify = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function RecipeForm({ recipe }: { recipe?: RecipeValues }) {
  const [state, setState] = useState<AdminState>(null), [pending, start] = useTransition();
  const [slug, setSlug] = useState(String(recipe?.slug ?? ""));
  const v = (k: string, d = "") => (recipe?.[k] == null ? d : String(recipe[k]));
  const has = (k: string, t: string) => ((recipe?.[k] as string[]) ?? []).includes(t);
  const nut = (recipe?.nutrition as Record<string, number> | null) ?? {};
  const ingredients = ((recipe?.ingredients as { amount: string; item: string }[]) ?? []).map((i) => `${i.amount} | ${i.item}`).join("\n");

  // Submitted by hand rather than with <form action>, which would clear every field after an error.
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    start(async () => { const s = await saveRecipe(recipe?.id ?? null, null, data); setState(s); if (s?.error) window.scrollTo({ top: 0 }); });
  };
  const text = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="block"><span className="label">{label}</span><input className="field" name={name} defaultValue={v(name)} {...props} /></label>
  );
  const boxes = (legend: string, name: string, tags: Record<string, string>) => (
    <fieldset><legend className="label">{legend}</legend><div className="flex flex-wrap gap-x-5 gap-y-1">
      {Object.entries(tags).map(([k, l]) => <label key={k} className="flex min-h-9 items-center gap-2"><input type="checkbox" className="size-[18px] accent-ink" name={name} value={k} defaultChecked={has(name, k)} />{l}</label>)}
    </div></fieldset>
  );
  return (
    <form onSubmit={submit} className="max-w-3xl space-y-7">
      {state?.error && <p role="alert" className="border-l-4 border-bad bg-[#fbeeed] px-4 py-3 text-bad">{state.error}</p>}
      <label className="block"><span className="label">Title</span><input className="field" name="title" defaultValue={v("title")} required maxLength={140} onChange={(e) => { if (!recipe) setSlug(slugify(e.target.value)); }} /></label>
      <label className="block"><span className="label">Web address</span><input className="field" name="slug" value={slug} onChange={(e) => setSlug(e.target.value)} required /></label>
      <label className="block"><span className="label">Description</span><textarea className="field" name="description" rows={2} defaultValue={v("description")} required /></label>
      <div className="grid gap-5 sm:grid-cols-3">
        <label><span className="label">Cuisine</span><select className="field" name="cuisine" defaultValue={v("cuisine", "International")}>{CUISINES.map((c) => <option key={c}>{c}</option>)}</select></label>
        {text("region", "Region or country")}
        <label><span className="label">Level</span><select className="field" name="difficulty" defaultValue={v("difficulty", "easy")}><option value="easy">Easy</option><option value="medium">Medium</option><option value="advanced">Advanced</option></select></label>
      </div>
      <div className="grid grid-cols-2 gap-5 sm:grid-cols-4">
        {([["prep_minutes", "Prep (min)"], ["cook_minutes", "Cook (min)"], ["rest_minutes", "Rest (min)"], ["servings", "Serves"]] as const).map(([n, l]) => <div key={n}>{text(n, l, { type: "number", min: n === "servings" ? 1 : 0, required: true, defaultValue: v(n, n === "servings" ? "4" : "0") })}</div>)}
      </div>
      <label className="block"><span className="label">Ingredients, one per line: amount | ingredient</span><textarea className="field" name="ingredients" rows={9} defaultValue={ingredients} placeholder={"200 g | plain flour\n2 | eggs"} required /></label>
      <label className="block"><span className="label">Method, one step per line</span><textarea className="field" name="steps" rows={8} defaultValue={((recipe?.steps as string[]) ?? []).join("\n")} required /></label>
      <label className="block"><span className="label">Tips (optional)</span><textarea className="field" name="notes" rows={2} defaultValue={v("notes")} /></label>
      {boxes("Meals", "meal_types", MEALS)}
      {boxes("Dietary labels", "dietary_tags", DIETS)}
      <label className="flex items-center gap-2"><input type="checkbox" name="tags_checked" className="size-[18px] accent-ink" />I have checked the dietary labels against the ingredients</label>
      {boxes("Collections", "collections", THEMES)}
      <fieldset className="space-y-4"><legend className="label">Photo</legend>
        <input type="hidden" name="image_url" value={v("image_url")} />
        <label className="block"><span className="sr-only">Photo file</span><input className="field" type="file" name="photo" accept="image/jpeg,image/png,image/webp,image/avif" required={!recipe} /></label>
        <p className="text-[15px] text-ink-soft">{recipe ? "Leave empty to keep the current photo. " : ""}Landscape, at least 1200 px wide, under 4 MB.</p>
        {text("image_alt", "Describe the photo for people who can’t see it")}
        <div className="grid gap-5 sm:grid-cols-3">{text("photo_credit", "Photographer (if not you)")}{text("photo_credit_url", "Link to original", { type: "url" })}{text("photo_license", "Licence")}</div>
      </fieldset>
      <fieldset className="space-y-4"><legend className="label">Nutrition per serving (optional)</legend>
        <p className="text-[15px] text-ink-soft">Only add figures you have verified. They need a source, which is shown to readers.</p>
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-5">{([["calories", "kcal"], ["protein_g", "Protein g"], ["carbs_g", "Carbs g"], ["fat_g", "Fat g"], ["fibre_g", "Fibre g"]] as const).map(([n, l]) => <div key={n}>{text(n, l, { inputMode: "decimal", defaultValue: nut[n] ?? "" })}</div>)}</div>
        {text("nutrition_source", "Source", { placeholder: "Calculated from USDA FoodData Central, June 2026" })}
      </fieldset>
      <div className="flex flex-wrap gap-6">
        <label className="flex items-center gap-2"><input type="checkbox" name="is_free" className="size-[18px] accent-ink" defaultChecked={recipe?.is_free === true} />Free for everyone</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="is_published" className="size-[18px] accent-ink" defaultChecked={recipe ? recipe.is_published === true : true} />Published</label>
      </div>
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save recipe"}</button>
    </form>
  );
}
