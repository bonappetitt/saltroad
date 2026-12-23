import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
// These tests create and delete accounts, so refuse to touch anything but a local stack.
if (!/\/\/(localhost|127\.0\.0\.1)/.test(url)) throw new Error("Integration tests only run against a local Supabase");

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const anon = () => createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, opts);
export const service = createClient(url, process.env.SUPABASE_SECRET_KEY!, opts);

const created: string[] = [];
export type TestUser = { id: string; email: string; password: string; db: SupabaseClient };

export async function makeUser(meta: Record<string, unknown> = {}): Promise<TestUser> {
  const email = `t-${randomUUID()}@example.com`, password = randomBytes(12).toString("hex");
  const db = anon();
  const { data, error } = await db.auth.signUp({ email, password, options: { data: meta } });
  if (error) throw error;
  created.push(data.user!.id);
  return { id: data.user!.id, email, password, db };
}
export async function makeAdmin() {
  const u = await makeUser();
  await service.from("profiles").update({ role: "admin" }).eq("id", u.id).throwOnError();
  return u;
}
export const inDays = (n: number) => new Date(Date.now() + n * 864e5).toISOString();
export const subId = () => `sub_${randomUUID()}`;

export async function membership(fields: Record<string, unknown> = {}) {
  const { data } = await service.from("memberships")
    .insert({ source: "gumroad", gumroad_subscription_id: subId(), access_until: inDays(30), ...fields })
    .select().single().throwOnError();
  return data as { id: string; gumroad_subscription_id: string };
}
export async function cleanUp() {
  await Promise.all(created.splice(0).map(async (id) => {
    await service.from("memberships").delete().eq("user_id", id);
    await service.from("activation_attempts").delete().eq("user_id", id);
    await service.auth.admin.deleteUser(id);
  }));
}
