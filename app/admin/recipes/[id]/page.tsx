import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteRecipe } from "@/app/admin/actions";
import { ConfirmButton } from "@/components/admin-forms";
import { RecipeForm } from "@/components/recipe-form";
import { supabaseServer } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/viewer";

export default async function EditRecipe({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const { data } = await (await supabaseServer()).from("recipes").select("*, recipe_details(*)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const { recipe_details, ...card } = data;
  return (
    <>
      <h1 className="text-4xl">Edit recipe</h1>
      <p className="mt-2 mb-8"><Link className="link" href={`/recipes/${card.slug}`}>View on the site</Link></p>
      <RecipeForm recipe={{ ...recipe_details, ...card }} />
      <div className="mt-14 border-t border-line pt-6"><ConfirmButton action={deleteRecipe.bind(null, id)} ask={`Delete “${card.title}”? This can’t be undone.`}>Delete this recipe</ConfirmButton></div>
    </>
  );
}
