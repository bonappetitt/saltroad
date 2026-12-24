"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { dietConflicts } from "@/lib/diet-check";
import { env, siteUrl } from "@/lib/env";
import { connectNotifications } from "@/lib/gumroad";
import { issueCode, syncSubscription } from "@/lib/membership";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { CUISINES, DIETS, MEALS, THEMES } from "@/lib/taxonomy";
import { requireAdmin } from "@/lib/viewer";

export type AdminState = { error?: string; codes?: string[]; note?: string } | null;

const minutes = z.coerce.number().int().min(0).max(20160);
const link = z.string().trim().refine((s) => s === "" || /^https:\/\//.test(s), "Links must start with https://");
const nutrient = z.string().trim().transform((s, ctx) => {
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) { ctx.addIssue({ code: "custom", message: "Nutrition values must be numbers." }); return z.NEVER; }
  return n;
});
const recipeSchema = z.object({
  title: z.string().trim().min(1, "Give the recipe a title.").max(140), description: z.string().trim().min(1, "Add a short description."),
  slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "The web address can only use lowercase letters, numbers and dashes."),
  cuisine: z.enum(CUISINES), region: z.string().trim().max(80), difficulty: z.enum(["easy", "medium", "advanced"]),
  prep_minutes: minutes, cook_minutes: minutes, rest_minutes: minutes, servings: z.coerce.number().int().min(1).max(100),
  image_url: z.string(), image_alt: z.string().trim().max(200), photo_credit: z.string().trim().max(120), photo_credit_url: link, photo_license: z.string().trim().max(60),
  ingredients: z.string().transform((s, ctx) => s.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const [amount, ...item] = l.split("|").map((x) => x.trim());
    if (!item.join("")) ctx.addIssue({ code: "custom", message: `Ingredient “${l}” needs an amount, a | and a name, like: 200 g | flour` });
    return { amount, item: item.join(" | ") };
  })).refine((a) => a.length > 0, "Add at least one ingredient."),
  steps: z.string().transform((s) => s.split("\n").map((l) => l.trim()).filter(Boolean)).refine((a) => a.length > 0, "Add at least one step."),
  notes: z.string().trim(), nutrition_source: z.string().trim(),
  calories: nutrient, protein_g: nutrient, carbs_g: nutrient, fat_g: nutrient, fibre_g: nutrient,
});
const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

export async function saveRecipe(id: string | null, _: AdminState, form: FormData): Promise<AdminState> {
  await requireAdmin();
  const parsed = recipeSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { ingredients, steps, notes, nutrition_source, calories, protein_g, carbs_g, fat_g, fibre_g, ...card } = parsed.data;
  const pick = (name: string, allowed: object) => form.getAll(name).map(String).filter((v) => v in allowed);
  const tags = new Set(pick("dietary_tags", DIETS));
  if (tags.has("vegan")) { tags.add("vegetarian"); tags.add("dairy-free"); }
  if (tags.has("vegetarian")) tags.add("pescatarian");

  const conflicts = dietConflicts([...tags], ingredients.map((i) => i.item));
  if (conflicts.length && !form.get("tags_checked")) return { error: `Check the dietary labels: ${conflicts.join("; ")}. If the labels are right, tick “I have checked the dietary labels” and save again.` };

  const nutrition = Object.fromEntries(Object.entries({ calories, protein_g, carbs_g, fat_g, fibre_g }).filter(([, v]) => v !== null));
  const hasNutrition = Object.keys(nutrition).length > 0;
  if (hasNutrition && nutrition_source.length < 4) return { error: "Say where the nutrition figures come from. They are only shown with a source." };

  const db = await supabaseServer(); // the admin's own session, so the database checks the role again
  const photo = form.get("photo");
  if (photo instanceof File && photo.size > 0) {
    const ext = PHOTO_TYPES[photo.type];
    if (!ext) return { error: "Photos must be JPEG, PNG, WebP or AVIF." };
    if (photo.size > 4_000_000) return { error: "That photo is over 4 MB. Please use a smaller one." };
    const path = `${randomUUID()}.${ext}`;
    const { error } = await db.storage.from("recipe-images").upload(path, photo, { contentType: photo.type, cacheControl: "31536000" });
    if (error) return { error: "The photo didn’t upload. Please try again." };
    card.image_url = db.storage.from("recipe-images").getPublicUrl(path).data.publicUrl;
  }
  if (!card.image_url) return { error: "Add a photo." };

  const { error } = await db.rpc("save_recipe", {
    p_id: id,
    p_card: { ...card, meal_types: pick("meal_types", MEALS), dietary_tags: [...tags], collections: pick("collections", THEMES), is_free: form.get("is_free") === "on", is_published: form.get("is_published") === "on" },
    p_details: { ingredients, steps, notes, nutrition: hasNutrition ? nutrition : null, nutrition_source: hasNutrition ? nutrition_source : null },
  });
  if (error?.code === "23505") return { error: "Another recipe already uses that web address. Choose a different one." };
  if (error) return { error: "The recipe didn’t save. Please try again." };
  revalidatePath("/", "layout");
  redirect("/admin/recipes?saved=1");
}

export async function deleteRecipe(id: string) {
  await requireAdmin();
  await (await supabaseServer()).from("recipes").delete().eq("id", id).throwOnError();
  revalidatePath("/", "layout");
  redirect("/admin/recipes?deleted=1");
}

export async function createCodes(_: AdminState, form: FormData): Promise<AdminState> {
  await requireAdmin();
  const parsed = z.object({ count: z.coerce.number().int().min(1).max(50), days: z.coerce.number().int().min(1).max(3650), note: z.string().trim().max(200) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "Create 1 to 50 codes at a time, for 1 to 3650 days." };
  const { count, days, note } = parsed.data;
  const { data } = await supabaseAdmin().from("memberships")
    .insert(Array.from({ length: count }, () => ({ source: "complimentary", grant_days: days, note }))).select("id").throwOnError();
  const codes = await Promise.all(data.map((m) => issueCode(m.id)));
  revalidatePath("/admin/codes");
  return { codes, note: `${days} days each, starting when the code is used.` };
}

export async function reissueCode(membershipId: string): Promise<AdminState> {
  await requireAdmin();
  const { data } = await supabaseAdmin().from("memberships").select("user_id").eq("id", membershipId).single().throwOnError();
  if (data.user_id) return { error: "Already activated." };
  const code = await issueCode(membershipId);
  revalidatePath("/admin/codes");
  return { codes: [code] };
}
export async function voidCode(codeId: string) {
  await requireAdmin();
  await supabaseAdmin().from("activation_codes").update({ status: "void" }).eq("id", codeId).eq("status", "available").throwOnError();
  revalidatePath("/admin/codes");
}
export async function setRevoked(membershipId: string, revoked: boolean) {
  await requireAdmin();
  await supabaseAdmin().from("memberships").update({ revoked_by_admin: revoked }).eq("id", membershipId).throwOnError();
  revalidatePath("/admin/members");
}
export async function recheck(subscriptionId: string): Promise<AdminState> {
  await requireAdmin();
  const ok = await syncSubscription(subscriptionId).catch(() => null);
  revalidatePath("/admin/members");
  return ok ? { note: "Up to date" } : { error: "Gumroad didn’t answer" };
}

export async function connectGumroad(): Promise<AdminState> {
  await requireAdmin();
  try {
    const { added, refused } = await connectNotifications(`${siteUrl()}/api/webhooks/gumroad?key=${encodeURIComponent(env("GUMROAD_WEBHOOK_KEY"))}`);
    if (refused.length) return { error: `Gumroad refused these notifications: ${refused.join(", ")}. Please try again.` };
    return { note: added ? "Connected. Gumroad will now tell this site about every sale, renewal, cancellation and refund." : "Already connected. Nothing needed changing." };
  } catch (e) {
    return { error: /HTTP 40[13]/.test((e as Error).message)
      ? "Gumroad didn’t accept the access token. Check that GUMROAD_ACCESS_TOKEN in Vercel is the full token and that its application can view sales."
      : "Gumroad didn’t answer. Please try again in a minute." };
  }
}
