"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { siteUrl } from "@/lib/env";
import { activate, syncSubscription, type ActivationResult } from "@/lib/membership";
import { safePath } from "@/lib/safe-path";
import { supabaseServer } from "@/lib/supabase/server";
import { getViewer, requireViewer } from "@/lib/viewer";

export type FormState = { error?: string; done?: string; email?: string; name?: string } | null;

const email = z.email("Enter a valid email address.").max(254);
const password = z.string().min(10, "Use at least 10 characters for your password.").max(72, "Use at most 72 characters for your password.");

export async function register(_: FormState, form: FormData): Promise<FormState> {
  const keep = { email: String(form.get("email") ?? ""), name: String(form.get("name") ?? "") };
  const parsed = z.object({ email, password, name: z.string().trim().min(1, "Enter your name.").max(80) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { ...keep, error: parsed.error.issues[0].message };
  const next = safePath(form.get("next"), "/activate");
  const db = await supabaseServer();
  const { data, error } = await db.auth.signUp({
    email: parsed.data.email, password: parsed.data.password,
    options: { data: { display_name: parsed.data.name }, emailRedirectTo: `${siteUrl()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error?.code === "user_already_exists") return { ...keep, error: "We couldn’t create that account. If you already have one, log in instead." };
  if (error?.code === "weak_password") return { ...keep, error: "That password is too easy to guess. Try a longer one." };
  if (error) return { ...keep, error: "We couldn’t create your account just now. Please try again in a minute." };
  if (!data.session) return { done: `We’ve sent a confirmation link to ${parsed.data.email}. Open it to finish signing up.` };
  revalidatePath("/", "layout");
  redirect(next);
}

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const mail = String(form.get("email") ?? "");
  const db = await supabaseServer();
  const { error } = await db.auth.signInWithPassword({ email: mail, password: String(form.get("password") ?? "") });
  if (error?.code === "email_not_confirmed") return { email: mail, error: "Please confirm your email first. Check your inbox for the link." };
  if (error?.status && error.status >= 500) return { email: mail, error: "We couldn’t log you in just now. Please try again in a minute." };
  if (error) return { email: mail, error: "That email and password don’t match." };
  revalidatePath("/", "layout");
  redirect(safePath(form.get("next"), "/recipes"));
}

export async function logout() {
  await (await supabaseServer()).auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}

export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await (await supabaseServer()).auth.resetPasswordForEmail(parsed.data, { redirectTo: `${siteUrl()}/auth/callback?next=/reset-password` });
  // Same answer either way, so this form cannot be used to find out who has an account.
  return { done: "If there is an account for that address, a reset link is on its way." };
}

export async function resetPassword(_: FormState, form: FormData): Promise<FormState> {
  const parsed = password.safeParse(form.get("password"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { error } = await (await supabaseServer()).auth.updateUser({ password: parsed.data });
  if (error?.code === "same_password") return { error: "Choose a password you haven’t used here before." };
  if (error) return { error: "That link has expired. Request a new one and try again." };
  redirect("/account");
}

const MESSAGES: Record<Exclude<ActivationResult, "ok">, string> = {
  malformed: "That doesn’t look like a full code. Copy the whole thing, including the dashes.",
  invalid: "That code isn’t valid or has already been used. Check for typos, or contact us with your Gumroad receipt.",
  inactive: "The subscription behind this code has ended. Restart it on Gumroad, then try again.",
  rate_limited: "Too many attempts. Please wait 15 minutes and try again.",
  already_member: "Your account already has an active membership, so we haven’t used this code.",
  unavailable: "We couldn’t reach Gumroad to check that code. It hasn’t been used. Please try again in a minute.",
};
export async function activateCode(_: FormState, form: FormData): Promise<FormState> {
  const viewer = await requireViewer("/activate");
  const h = await headers();
  // On Vercel this header is set by the platform and cannot be supplied by the visitor.
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "unknown";
  const result = await activate(viewer.id, ip, String(form.get("code") ?? "").slice(0, 200));
  if (result !== "ok") return { error: MESSAGES[result] };
  revalidatePath("/", "layout");
  redirect("/account?welcome=1");
}

export async function refreshMembership(): Promise<void> {
  const viewer = await getViewer();
  const stale = viewer?.memberships.filter((m) => m.gumroad_subscription_id && (!m.last_checked_at || Date.now() - Date.parse(m.last_checked_at) > 60_000)) ?? [];
  let failed = false;
  for (const m of stale.slice(0, 5)) await syncSubscription(m.gumroad_subscription_id!).catch(() => { failed = true; });
  revalidatePath("/", "layout");
  redirect(failed ? "/account?check=failed" : "/account?check=done");
}
