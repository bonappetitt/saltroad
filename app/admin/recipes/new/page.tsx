import { RecipeForm } from "@/components/recipe-form";
import { requireAdmin } from "@/lib/viewer";
export default async function NewRecipe() { await requireAdmin(); return <><h1 className="mb-8 text-4xl">Add a recipe</h1><RecipeForm /></>; }
