import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { Membership } from "@/lib/membership";
import { supabaseServer } from "@/lib/supabase/server";

export type Viewer = { id: string; email: string; name: string; isAdmin: boolean; isMember: boolean; memberships: Membership[] };

/** Who is asking, confirmed with Supabase Auth rather than read from the cookie. Runs once per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const db = await supabaseServer();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return null;
  const [{ data: profile }, { data: memberships }] = await Promise.all([
    db.from("profiles").select("display_name, role").eq("id", user.id).single(),
    db.from("memberships").select("*").eq("user_id", user.id).order("access_until", { ascending: false }),
  ]);
  const rows = (memberships ?? []) as Membership[];
  return {
    id: user.id, email: user.email ?? "", name: profile?.display_name ?? "", isAdmin: profile?.role === "admin", memberships: rows,
    isMember: rows.some((m) => !m.revoked_by_admin && ["active", "cancelled"].includes(m.status) && !!m.access_until && new Date(m.access_until) > new Date()),
  };
});
export async function requireViewer(next: string) {
  return (await getViewer()) ?? redirect(`/login?next=${encodeURIComponent(next)}`);
}
/** Call at the top of every admin page and every admin action. */
export async function requireAdmin() {
  const v = await getViewer();
  if (!v?.isAdmin) notFound();
  return v;
}
