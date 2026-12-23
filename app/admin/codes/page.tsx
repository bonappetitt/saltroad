import Link from "next/link";
import { voidCode } from "@/app/admin/actions";
import { ConfirmButton, CreateCodes, Reissue } from "@/components/admin-forms";
import { Pager, pageOf, range } from "@/components/admin-pager";
import { day } from "@/lib/format";
import { supabaseServer } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/viewer";

const STATUS: Record<string, string> = { available: "Unused", redeemed: "Redeemed", void: "Cancelled" };
type Row = {
  id: string; code_hint: string; kind: string; status: string; created_at: string; redeemed_at: string | null; membership_id: string;
  profiles: { email: string } | null; memberships: { source: string; buyer_email: string | null; grant_days: number | null; note: string };
};

export default async function Codes({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await requireAdmin();
  const p = await searchParams, page = pageOf(p.page), status = p.status && p.status in STATUS ? p.status : undefined;
  let query = (await supabaseServer()).from("activation_codes")
    .select("id, code_hint, kind, status, created_at, redeemed_at, membership_id, profiles(email), memberships(source, buyer_email, grant_days, note)", { count: "exact" })
    .order("created_at", { ascending: false }).range(...range(page));
  if (status) query = query.eq("status", status);
  const { data, count } = await query.throwOnError();
  const rows = data as unknown as Row[];
  return (
    <>
      <h1 className="text-4xl">Activation codes</h1>
      <p className="mt-3 max-w-[70ch] text-ink-soft">Paying customers get a code automatically. Use this form for gifts, press or friends.</p>
      <div className="mt-6 max-w-3xl"><CreateCodes /></div>
      <nav aria-label="Filter codes" className="mt-12 flex flex-wrap gap-2">
        {[[undefined, "All"], ...Object.entries(STATUS)].map(([k, l]) => <Link key={l} className={`pill ${status === k ? "border-ink bg-mist" : ""}`} aria-current={status === k ? "page" : undefined} href={k ? `/admin/codes?status=${k}` : "/admin/codes"}>{l}</Link>)}
      </nav>
      <div className="mt-6 overflow-x-auto"><table className="table"><thead><tr><th>Ends in</th><th>Status</th><th>For</th><th>Redeemed by</th><th>Redeemed</th><th>Created</th><th>Actions</th></tr></thead><tbody>
        {rows.map((c) => (
          <tr key={c.id}><td className="font-semibold whitespace-nowrap">…{c.code_hint}{c.kind === "license_key" && <span className="font-normal text-ink-soft"> (Gumroad key)</span>}</td><td>{STATUS[c.status]}</td>
            <td>{c.memberships.source === "gumroad" ? c.memberships.buyer_email : `${c.memberships.grant_days} days free${c.memberships.note ? `, ${c.memberships.note}` : ""}`}</td>
            <td>{c.profiles?.email ?? "–"}</td><td className="whitespace-nowrap">{day(c.redeemed_at)}</td><td className="whitespace-nowrap">{day(c.created_at)}</td>
            <td>{c.status === "available" && <div className="flex gap-4"><Reissue membershipId={c.membership_id} /><ConfirmButton action={voidCode.bind(null, c.id)} ask="Cancel this code? It will stop working.">Cancel</ConfirmButton></div>}</td></tr>
        ))}
      </tbody></table></div>
      {!rows.length && <p className="mt-6">No codes here yet.</p>}
      <Pager page={page} total={count ?? 0} base="/admin/codes" params={{ status }} />
    </>
  );
}
