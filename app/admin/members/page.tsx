import { setRevoked } from "@/app/admin/actions";
import { ConfirmButton, Recheck } from "@/components/admin-forms";
import { Pager, pageOf, range } from "@/components/admin-pager";
import { day } from "@/lib/format";
import type { Membership } from "@/lib/membership";
import { supabaseServer } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/viewer";

function status(m?: Membership) {
  if (!m) return "No membership";
  if (m.revoked_by_admin) return "Paused by you";
  const over = !m.access_until || new Date(m.access_until) <= new Date();
  if (m.status === "refunded") return "Refunded";
  if (m.status === "ended" || over) return "Expired";
  return m.status === "cancelled" ? "Cancelled, access ending" : "Active";
}

export default async function Members({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireAdmin();
  const p = await searchParams, page = pageOf(p.page), q = (p.q ?? "").slice(0, 100);
  let query = (await supabaseServer()).from("profiles").select("id, email, display_name, role, created_at, memberships(*)", { count: "exact" })
    .order("created_at", { ascending: false }).order("access_until", { referencedTable: "memberships", ascending: false }).range(...range(page));
  if (q) query = query.ilike("email", `%${q.replace(/[%_\\]/g, "\\$&")}%`);
  const { data, count } = await query.throwOnError();
  return (
    <>
      <h1 className="text-4xl">Members</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">Pausing someone here blocks their access straight away, but does not stop Gumroad charging them. Cancel or refund the subscription on Gumroad as well.</p>
      <form className="mt-6 flex max-w-md gap-2"><input className="field" type="search" name="q" defaultValue={q} aria-label="Search by email" placeholder="Search by email" /><button className="btn-line">Search</button></form>
      <div className="mt-6 overflow-x-auto"><table className="table"><thead><tr><th>Email</th><th>Name</th><th>Status</th><th>Access until</th><th>Source</th><th>Joined</th><th>Actions</th></tr></thead><tbody>
        {data.map((u) => {
          const m = (u.memberships as Membership[])[0];
          return (
            <tr key={u.id}><td>{u.email}</td><td>{u.display_name}{u.role === "admin" && " (admin)"}</td><td>{status(m)}</td><td className="whitespace-nowrap">{day(m?.access_until ?? null)}</td>
              <td>{m ? (m.source === "gumroad" ? "Gumroad" : "Complimentary") : "–"}</td><td className="whitespace-nowrap">{day(u.created_at)}</td>
              <td>{m && <div className="flex gap-4">
                {m.revoked_by_admin ? <form action={setRevoked.bind(null, m.id, false)}><button className="link">Restore</button></form>
                  : <ConfirmButton action={setRevoked.bind(null, m.id, true)} ask={`Pause access for ${u.email}?`}>Pause</ConfirmButton>}
                {m.gumroad_subscription_id && <Recheck subscriptionId={m.gumroad_subscription_id} />}
              </div>}</td></tr>
          );
        })}
      </tbody></table></div>
      {!data.length && <p className="mt-6">No accounts match that email.</p>}
      <Pager page={page} total={count ?? 0} base="/admin/members" params={{ q }} />
    </>
  );
}
